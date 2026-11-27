import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {OPENLIVE_SOURCE_CSS} from '../src/compat/openlive/source.ts';
import {attachConnection} from './validate-live-functions.mjs';
import {validateBlcThemeOperations} from './blc-theme-matrix.mjs';

async function sourceInventory(page){
  const frames=await Promise.all((await page.locator('.blivechat-source-document').elementHandles()).map(h=>h.contentFrame()));
  assert.equal(frames.length,5);
  return Promise.all(frames.map(frame=>frame.evaluate(()=>{
    const measure=node=>{const s=getComputedStyle(node),r=node.getBoundingClientRect();return{tag:node.tagName,width:r.width,height:r.height,css:Object.fromEntries(['color','backgroundColor','fontFamily','fontSize','fontWeight','lineHeight','padding','margin','borderRadius','boxShadow','display','boxSizing','whiteSpace'].map(k=>[k,s[k]]))};};
    return [...document.querySelectorAll('yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer,.blc-native-fallback .event')].slice(-10).map((card,index)=>({id:card.closest('[data-compatible-event-id],[data-event-id]')?.getAttribute('data-compatible-event-id')??card.closest('[data-event-id]')?.getAttribute('data-event-id')??String(index),text:card.textContent,card:measure(card),inner:[...card.querySelectorAll('#content,#message,#author-name,#author-photo,.username,.message')].map(measure)}));
  })));
}

async function inventory(page){return page.evaluate(()=>[...document.querySelectorAll('[data-blc-shared-feed]')].map(host=>{
  const rows=[];const walk=root=>{for(const row of root.querySelectorAll('.event-row-slot[data-index]')){
    const card=row.querySelector('.blc-source-slot > *, .event');if(!card)continue;
    const measure=node=>{const s=getComputedStyle(node),r=node.getBoundingClientRect();return{tag:node.tagName,width:r.width,height:r.height,css:Object.fromEntries(['color','backgroundColor','fontFamily','fontSize','fontWeight','lineHeight','padding','margin','borderRadius','boxShadow','display','boxSizing','whiteSpace'].map(k=>[k,s[k]]))};};
    rows.push({id:row.dataset.eventId,text:card.textContent,card:measure(card),inner:[...card.querySelectorAll('#content,#message,#author-name,#author-photo,.username,.message')].map(measure)});
  }for(const node of root.querySelectorAll('*'))if(node.shadowRoot)walk(node.shadowRoot);};walk(host.shadowRoot);return rows.slice(-10);
}));}

function differences(before,after){
  const result=[];for(let region=0;region<before.length;region++)for(const row of before[region]){
    const other=after[region].find(r=>r.id===row.id);if(!other){result.push({region,id:row.id,property:'row',after:'missing'});continue;}
    if(row.text!==other.text)result.push({region,id:row.id,property:'text'});
    for(const [i,a]of[row.card,...row.inner].entries()){const b=[other.card,...other.inner][i];if(!b){result.push({region,id:row.id,node:i,property:'node'});continue;}for(const key of ['width','height'])if(Math.abs(a[key]-b[key])>1)result.push({region,id:row.id,node:i,property:key,before:a[key],after:b[key]});for(const key of Object.keys(a.css))if(a.css[key]!==b.css[key])result.push({region,id:row.id,node:i,property:key,before:a.css[key],after:b.css[key]});}
  }return result;
}

export async function validateDistributionMenu({launch,save,pause,output}){
  const instance=await launch(),{page}=instance,result={errors:[],cases:[]};let original;
  page.on('pageerror',e=>result.errors.push(e.message));
  try{
    await page.waitForFunction(()=>window.laplaceWorkbench&&window.laplaceWorkbench.phase()!=='restoring');await attachConnection(instance);
    await page.evaluate(()=>acceptanceConnection.getState().disconnect());await page.evaluate(()=>laplaceWorkbench.prepare(1000,'blivechat-open'));
    const collapse=page.getByRole('button',{name:'收起功能面板',exact:true});if(await collapse.isVisible())await collapse.click();await page.getByRole('radio',{name:'布局：多区',exact:true}).click();
    original=await page.evaluate(()=>__TAURI_INTERNALS__.invoke('read_theme_document',{themeId:'isolation-blivechat-open-default'}));
    const old=JSON.parse(await fs.readFile(new URL(process.env.DISTRIBUTION_BASELINE==='delivery'?'../.superpowers/distribution-menu-delivery-before.json':'../.superpowers/distribution-menu-before-state.json',import.meta.url),'utf8'));
    const current=await page.evaluate(()=>__TAURI_INTERNALS__.invoke('read_theme_document',{themeId:'blivechat-open-default'}));
    const probe=process.env.DISTRIBUTION_PROBE==='1';
    const variants=probe?[{name:'stored',css:old.baseCss,settings:old.settings},{name:'source-none',css:OPENLIVE_SOURCE_CSS,settings:old.settings},{name:'source-default',css:OPENLIVE_SOURCE_CSS,settings:{...old.settings,skin:'default'}}]:[{name:'stored-before',css:old.baseCss,settings:old.settings},{name:'distributed-after',css:current.styles.baseCss,settings:current.settings}];
    for(const variant of variants){
      await page.evaluate(async({original,variant})=>{const document=structuredClone(original),latest=await __TAURI_INTERNALS__.invoke('read_theme_document',{themeId:original.themeId});document.revision=latest.revision+1;document.settings=variant.settings;document.styles={...document.styles,baseCss:variant.css};await __TAURI_INTERNALS__.invoke('write_theme_document',{document});await laplaceWorkbench.applyBlcTheme('blivechat-open','default');},{original,variant});
      if(variant.name==='distributed-after')await page.evaluate(()=>laplaceWorkbench.applyBuiltinOpenLiveTheme());
      await pause(1800);for(let i=0;i<3;i++){await page.locator('[data-blc-shared-feed]').evaluateAll(hosts=>{const walk=root=>{for(const area of root.querySelectorAll('.event-area'))area.scrollTop=area.scrollHeight;for(const n of root.querySelectorAll('*'))if(n.shadowRoot)walk(n.shadowRoot);};for(const h of hosts)walk(h.shadowRoot);});await pause(200);}
      const styles=await inventory(page);assert(styles.some(rows=>rows.length));result.cases.push({name:variant.name,skin:variant.settings.skin,styles});
      await page.screenshot({path:fileURLToPath(new URL(`default-${variant.name}.png`,output))});
      if(!probe){await page.evaluate(()=>laplaceWorkbench.reference(true));await pause(1700);result.cases.at(-1).sourceStyles=await sourceInventory(page);assert(result.cases.at(-1).sourceStyles.some(rows=>rows.length));await page.evaluate(()=>laplaceWorkbench.reference(false));await pause(1000);}
    }
    result.parity=result.cases.slice(1).map(c=>({name:c.name,differences:differences(result.cases[0].styles,c.styles)}));
    if(!probe){
      assert.deepEqual(result.parity[0].differences,[],'同步默认分发不改变现有计算样式和尺寸');assert.equal(current.styles.baseCss,OPENLIVE_SOURCE_CSS,'默认分发与来源一致');
      result.sourceParity=differences(result.cases[0].sourceStyles,result.cases[1].sourceStyles);assert.deepEqual(result.sourceParity,[],'原来源页面的实际样式保持一致');
      if(process.env.DISTRIBUTION_STYLE_ONLY==='1'){console.log(JSON.stringify({parity:result.parity.map(c=>({name:c.name,count:c.differences.length})),sourceParity:result.sourceParity.length,errors:result.errors}));return;}
      const hosts=page.locator('[data-blc-shared-feed]');const anchor=target=>target.evaluate(area=>{const bounds=area.getBoundingClientRect(),row=[...area.querySelectorAll('.event-row-slot')].find(r=>r.getBoundingClientRect().bottom>bounds.top+2);return{id:row.dataset.eventId,offset:row.getBoundingClientRect().top-bounds.top};});
      result.operations=await validateBlcThemeOperations({page,hosts,anchor,pause});
      await page.getByRole('button',{name:'打开设置',exact:true}).click();await pause(400);
      const trigger=page.locator('.settings-section-navigator'),resizer=page.locator('.right-workbench-resizer');const width=Number(await resizer.getAttribute('aria-valuenow')),min=Number(await resizer.getAttribute('aria-valuemin'));let steps=0;
      result.menus=[];
      try{
        for(const view of [{width:1400,height:1000},{width:1100,height:800}]){
          await page.setViewportSize(view);
          if(view.width===1100)for(let i=0;i<3&&Number(await resizer.getAttribute('aria-valuenow'))-min>=8;i++){await resizer.press('ArrowRight');steps++;await pause(150);}
          for(const category of ['通用设置','语音与播报','关于']){
            await trigger.click();await page.getByRole('option',{name:category,exact:true}).click();await trigger.click();const menu=page.getByRole('listbox',{name:'设置分类',exact:true});
            const a=await trigger.boundingBox(),b=await menu.boundingBox();assert(Math.abs(a.x-b.x)<1,'设置菜单与触发器左对齐');assert(b.x>=0&&b.x+b.width<=view.width+1&&b.y+b.height<=view.height+1,'设置菜单完整位于视口内');
            assert(await menu.getByRole('option').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)),'分类文字完整显示');
            assert(await menu.evaluate(node=>{const r=node.getBoundingClientRect();return [r.left+5,r.right-5].every(x=>node.contains(document.elementFromPoint(x,r.top+15)));}),'菜单两侧未被工作台裁剪或遮挡');
            result.menus.push({view,category,workbenchWidth:Number(await resizer.getAttribute('aria-valuenow')),leftDifference:b.x-a.x,menuWidth:b.width});if(category==='关于')await page.screenshot({path:fileURLToPath(new URL(`menu-${view.width}.png`,output))});await page.keyboard.press('Escape');assert.equal(await menu.count(),0);
          }
        }
      }finally{await page.setViewportSize({width:1400,height:1000});await pause(200);for(let i=0;i<steps;i++)await resizer.press('ArrowLeft');assert.equal(Number(await resizer.getAttribute('aria-valuenow')),width);}
      assert.deepEqual(result.errors,[]);
    }
    console.log(JSON.stringify({parity:result.parity.map(c=>({name:c.name,count:c.differences.length,samples:c.differences.slice(0,8)})),errors:result.errors}));
  }catch(error){result.failure=error.stack;await page.screenshot({path:fileURLToPath(new URL('distribution-menu-failure.png',output))}).catch(()=>{});throw error;}finally{
    if(original)await page.evaluate(async document=>{const latest=await __TAURI_INTERNALS__.invoke('read_theme_document',{themeId:document.themeId});document.revision=latest.revision+1;await __TAURI_INTERNALS__.invoke('write_theme_document',{document});},original).catch(()=>{});
    await save('distribution-menu.json',result);await instance.close();
  }
}
