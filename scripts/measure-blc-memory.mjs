import assert from 'node:assert/strict';

export async function measureBlcMemory({ launch, sample, save, pause }) {
  const instance=await launch(), {page,cdp}=instance;
  const mode=process.env.LAPLACE_BLC_MODE || 'blivechat';
  const variant=process.env.BLC_MEMORY_VARIANT || 'new';
  const result={browser:instance.version,protocol:'single-start-fixed-layout-v4',mode,variant,errors:[],round:Number(process.env.BLC_MEMORY_ROUND || 1)};
  page.on('pageerror',error=>result.errors.push(error.message));
  try {
    await page.waitForFunction(()=>window.laplaceWorkbench && window.laplaceWorkbench.phase()!=='restoring');
    result.initialEvents=await page.evaluate(()=>window.laplaceWorkbench.events());
    await page.evaluate(mode=>window.laplaceWorkbench.prepare(0,mode),mode);
    const collapse=page.getByRole('button',{name:'收起功能面板',exact:true});if(await collapse.isVisible())await collapse.click();
    await page.getByRole('radio',{name:'布局：多区',exact:true}).click();
    const scene=await page.evaluate(()=>JSON.parse(localStorage.getItem('bb-colive.scene-settings.v1')));
    if(Math.abs(scene.leftRatio-.28)>.0001){const separator=page.locator('[role=separator][aria-orientation=vertical]').first();await separator.focus();await page.keyboard.press('Home');}
    for(const [index,fraction] of [[0,.79],[1,1/3],[2,2/3]]) {
      const current=index===0?scene.leftBoundaries[0]:scene.rightBoundaries[index-1];
      if(Math.abs(current-fraction)<.0001)continue;
      const separator=page.locator('[role=separator][aria-orientation=horizontal]').nth(index),box=await separator.boundingBox();
      const parent=await separator.evaluate(node=>node.parentElement.getBoundingClientRect().toJSON());
      await page.mouse.move(box.x+20,box.y+box.height/2);await page.mouse.down();await page.mouse.move(parent.x+20,parent.y+parent.height*fraction);await page.mouse.up();
    }
    if(variant==='source') await page.evaluate(()=>window.laplaceWorkbench.reference(true));
    result.startupEvents=await page.evaluate(()=>window.laplaceWorkbench.events());
    if(variant==='without-native') {
      const prototype=await cdp.send('Runtime.evaluate',{expression:'Object.prototype'});
      const objects=await cdp.send('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId});
      const patched=await cdp.send('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`function(){let count=0;for(const object of this){const jsx=Object.getOwnPropertyDescriptor(object,'jsx'),jsxs=Object.getOwnPropertyDescriptor(object,'jsxs'),fragment=Object.getOwnPropertyDescriptor(object,'Fragment');if(typeof jsx?.value!=="function"||typeof jsxs?.value!=="function"||fragment?.value!==Symbol.for("react.fragment")||!jsx.writable||!jsxs.writable)continue;const cache=new WeakMap();for(const key of ["jsx","jsxs"]){const original=object[key];object[key]=function(type,props,...rest){if(typeof type==="function"){let match=cache.get(type);if(match===undefined){match=type.toString().includes('className:"blc-shared-native-fallback"');cache.set(type,match);}if(match)return props.children;}return original(type,props,...rest);};}count++;}return count;}`,returnByValue:true});
      result.jsxRuntimes=patched.result.value;assert(result.jsxRuntimes>0,'必须覆盖现有React回退组件调用');
      await cdp.send('Runtime.releaseObject',{objectId:objects.objects.objectId});
      await cdp.send('Runtime.releaseObject',{objectId:prototype.result.objectId});
    }
    if(variant==='inherit-native-vars') await page.evaluate(()=>{
      const descriptor=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'style'),cache=new WeakMap();
      Object.defineProperty(HTMLElement.prototype,'style',{...descriptor,get(){const style=descriptor.get.call(this);if(!this.classList.contains('blc-shared-native-fallback'))return style;let proxy=cache.get(style);if(!proxy){proxy=new Proxy(style,{get(target,key){if(key==='setProperty')return(name,value,priority)=>{if(!name.startsWith('--'))target.setProperty(name,value,priority);};const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;},set(target,key,value){return Reflect.set(target,key,value,target);}});cache.set(style,proxy);}return proxy;}});
    });
    if(variant==='shared-native-css') await page.evaluate(variant=>{
      const append=Element.prototype.append,after=Element.prototype.after,cache=new Map();
      const collect=(container,nodes)=>{
        for(const node of nodes) {
          if(!(node instanceof HTMLStyleElement)) throw Error('诊断仅支持已加载的本地样式');
          if(variant==='shared-native-css') {
            const root=container.getRootNode(),css=node.textContent;
            if(!(root instanceof ShadowRoot)) throw Error('必须保留真实的原生回退隔离');
            let sheet=cache.get(css);if(!sheet){sheet=new CSSStyleSheet();sheet.replaceSync(css);cache.set(css,sheet);}
            root.adoptedStyleSheets=[...root.adoptedStyleSheets,sheet];
          }
          node.textContent='';
        }
      };
      Element.prototype.append=function(...nodes){if(this.hasAttribute('data-blivechat-fallback-styles'))collect(this,nodes);else append.apply(this,nodes);};
      Element.prototype.after=function(...nodes){if(this.hasAttribute('data-blivechat-fallback-styles'))collect(this,nodes);else after.apply(this,nodes);};
    },variant);
    await page.evaluate(mode=>window.laplaceWorkbench.prepare(10000,mode),mode);
    console.log(JSON.stringify({mode,variant,round:result.round,phase:'settling'}));
    if(variant==='login-font') await page.evaluate(()=>document.fonts.load('400 20px "TsangerYuMo"','BB CoLive'));
    await pause(15000);
    const hosts=page.locator('[data-blc-shared-feed]');
    assert.equal(await hosts.count(),variant==='source'?0:5);
    result.memory=await sample(instance,'15s-stable');
    result.scene=await page.evaluate(()=>JSON.parse(localStorage.getItem('bb-colive.scene-settings.v1')));
    result.layout=await hosts.evaluateAll(hosts=>hosts.map(host=>{const rect=host.getBoundingClientRect(),area=(host.shadowRoot.querySelector('.blc-shared-native-partition')?.shadowRoot ?? host.shadowRoot).querySelector('.event-area');return {width:rect.width,height:rect.height,clientHeight:area.clientHeight,rows:area.querySelectorAll('.event-row-slot').length};}));
    if(result.layout.length) assert(Math.abs(result.layout[0].height-620)<1,'恢复历史采样的分区高度');
    result.styles=await page.evaluate(()=>{
      const hosts=[...document.querySelectorAll('[data-blc-shared-feed]')],nativeHosts=hosts.flatMap(host=>[...host.shadowRoot.querySelectorAll('.blc-shared-native-fallback')]),roots=nativeHosts.filter(host=>host.shadowRoot);
      const nativePartitions=hosts.filter(host=>host.hasAttribute('data-blc-native-partition'));
      const unique=new Set(),sheets=[],adopted=new Set();
      let chars=0,styleNodes=0,variables=0,variableChars=0;const variableSizes=new Map();
      for(const host of roots) {
        variables+=host.style.length;for(let i=0;i<host.style.length;i++){const name=host.style.item(i),size=host.style.getPropertyValue(name).length;variableChars+=size;variableSizes.set(name,size);}
        for(const node of host.shadowRoot.querySelectorAll('style')){styleNodes++;const text=node.textContent;chars+=text.length;unique.add(text);}
        for(const sheet of host.shadowRoot.adoptedStyleSheets)adopted.add(sheet);
        sheets.push({adopted:host.shadowRoot.adoptedStyleSheets.length,count:host.shadowRoot.styleSheets.length,rules:[...host.shadowRoot.styleSheets].reduce((n,sheet)=>n+sheet.cssRules.length,0)});
      }
      const regionRoot=hosts[1]?.shadowRoot;
      const area=regionRoot?.querySelector('.blc-shared-native-partition')?.shadowRoot?.querySelector('.event-area') ?? regionRoot?.querySelector('.event-area');
      const row=roots[0]?.shadowRoot.querySelector('.event') ?? area?.querySelector('.event');
      return {nativePartitions:nativePartitions.length,partitionStyleNodes:nativePartitions.reduce((n,host)=>n+host.shadowRoot.querySelector('.blc-shared-native-partition').shadowRoot.querySelectorAll('style').length,0),nativeHosts:nativeHosts.length,nativeRoots:roots.length,styleNodes,cssChars:chars,uniqueCssChars:[...unique].reduce((n,text)=>n+text.length,0),uniqueStyles:unique.size,uniqueAdopted:adopted.size,variables,variableChars,largestVariables:[...variableSizes].sort((a,b)=>b[1]-a[1]).slice(0,5),sheets,fonts:[...document.fonts].filter(face=>face.status==='loaded').map(face=>({family:face.family,weight:face.weight})),nativeRow:row?{font:getComputedStyle(row).font,color:getComputedStyle(row).color,background:getComputedStyle(row).backgroundColor,padding:getComputedStyle(row).padding,radius:getComputedStyle(row).borderRadius,height:row.getBoundingClientRect().height,usernameWidth:row.querySelector('.username-text')?.getBoundingClientRect().width,avatarWidth:row.querySelector('img')?.getBoundingClientRect().width}:null};
    });
    assert.equal(result.styles.nativeRoots>0,['new','shared-native-css','inherit-native-vars','login-font'].includes(variant),'只在当前隔离版本存在原生回退隔离');
    if(variant==='partition')assert.equal(result.styles.nativePartitions,1,'纯原生互动分区只建立一个分区隔离根');
    assert.deepEqual(result.errors,[]);
    console.log(JSON.stringify({mode,variant,round:result.round,ws:result.memory.privateWorkingSet/1048576,commit:result.memory.privateBytes/1048576,heap:result.memory.heap.usedSize/1048576,nativeRoots:result.styles.nativeRoots}));
  } catch(error){result.failure=error.stack;throw error;}
  finally{await save(`memory-${mode}-${variant}-r${result.round}.json`,result);await instance.close();}
}
