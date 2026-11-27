import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { blcThemeCases, applyBlcThemeCase, assertCustomThemeCase, validateBlcThemeOperations } from './blc-theme-matrix.mjs';

export async function validateBlcWorkbench({ launch, sample, save, output, pause }) {
  process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = '1';
  const instance = await launch(), { page } = instance;
  const mode = process.env.LAPLACE_BLC_MODE || 'blivechat';
  const reference = process.env.LAPLACE_BLC_REFERENCE === '1';
  const matrix = process.env.LAPLACE_BLC_THEME_MATRIX === '1';
  const result = { mode, reference, errors: [], themes: [], parityErrors: [], caseErrors: [], resourceFailures: [] };
  page.on('requestfailed', request => result.resourceFailures.push({ url: request.url(), error: request.failure()?.errorText }));
  page.on('pageerror', error => result.errors.push(error.message));
  const name = `blc-${mode}-${reference ? 'reference' : 'shared'}`;
  try {
    await page.waitForFunction(() => window.laplaceWorkbench && window.laplaceWorkbench.phase() !== 'restoring');
    console.log(JSON.stringify({mode,phase:'prepare-zero'}));
    if (reference) await page.evaluate(() => window.laplaceWorkbench.reference(true));
    await page.evaluate(mode => window.laplaceWorkbench.prepare(0, mode), mode);
    console.log(JSON.stringify({mode,phase:'prepare-events'}));
    const collapse = page.getByRole('button', { name: '收起功能面板', exact: true });
    if (await collapse.isVisible()) await collapse.click();
    await page.getByRole('radio', { name: '布局：多区', exact: true }).click();
    await page.evaluate(({mode,count}) => window.laplaceWorkbench.prepare(count, mode), {mode,count:Number(process.env.LAPLACE_BLC_COUNT || 10000)});
    console.log(JSON.stringify({mode,phase:'prepared'}));
    await pause(process.env.LAPLACE_BLC_MEMORY_ONLY === '1' ? 15000 : 2500);
    const hosts = page.locator('[data-blc-shared-feed]');
    assert.equal(await hosts.count(), reference ? 0 : 5);
    if (reference) assert.equal(await page.locator('.blivechat-source-document').count(), 5);
    if(!matrix)result.memory = await sample(instance, 'live-stable');
    if (!reference) result.geometry = await hosts.evaluateAll(all => all.map(host => {
      const area = (host.shadowRoot.querySelector('.blc-shared-native-partition')?.shadowRoot ?? host.shadowRoot).querySelector('.event-area');
      const parents = []; for (let node=area;node;node=node.parentElement) { const css=getComputedStyle(node); parents.push({id:node.id,tag:node.tagName,cls:node.className,height:node.getBoundingClientRect().height,cssHeight:css.height,min:css.minHeight,display:css.display,flex:css.flex}); }
      return { parents, count: area.querySelectorAll('.event-row-slot').length, clientHeight: area.clientHeight, scrollHeight: area.scrollHeight, hostHeight: host.clientHeight, rows: [...area.querySelectorAll('.event-row-slot')].slice(0,3).map(row => ({ height: row.getBoundingClientRect().height, style: row.getAttribute('style'), child: row.querySelector('.blc-source-slot > *')?.getBoundingClientRect().height })) };
    }));
    if (!reference) assert(result.geometry.every(item => item.clientHeight <= item.hostHeight + 1), '虚拟列表视口高度必须限制在分区内');
    if (process.env.LAPLACE_BLC_MEMORY_ONLY === '1') return;
    assert(!reference, '功能验收使用共享版本');
    const area = page.locator('.event-area').first();
    const anchor = (target=area) => target.evaluate(area => {
      const rows=[...area.querySelectorAll('.event-row-slot')], bounds = area.getBoundingClientRect();
      const row = rows.find(row => row.getBoundingClientRect().bottom > bounds.top + 2);
      return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - bounds.top };
    });
    const inventory = async () => {
      const read = (region = -1) => {
        const host = region >= 0 ? document.querySelectorAll('[data-blc-shared-feed]')[region] : null;
        const boundary = host?.shadowRoot;
        const scope = boundary?.querySelector('.blc-shared-native-partition')?.shadowRoot ?? boundary ?? document;
        const viewportBottom = host ? boundary.querySelector('.blc-viewport').getBoundingClientRect().bottom : innerHeight;
        let roots = [...scope.querySelectorAll('yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer')].filter(node => !node.closest('yt-live-chat-ticker-renderer'));
        if(!roots.length) {
          roots=[...scope.querySelectorAll('[data-compatible-fallback-id],.blc-shared-native-fallback')].flatMap(slot=>[...slot.shadowRoot?.querySelectorAll('.event') ?? []]);
          if(!roots.length) roots=[...scope.querySelectorAll('.event')];
        }
        return roots.slice(-10).map(node => {
          const css = getComputedStyle(node), bounds = node.getBoundingClientRect();
          const message=node.querySelector('#message'),content=node.querySelector('#content');
          const audit={messageColor:message?getComputedStyle(message).color:null,messageFontSize:message?getComputedStyle(message).fontSize:null,beforeContent:content?getComputedStyle(content,'::before').content:null,outlineWidth:css.outlineWidth,outlineStyle:css.outlineStyle,outlineColor:css.outlineColor};
          return { audit,tag: node.tagName, text: node.classList.contains('event') ? node.textContent.replace(/\s+/g,' ').trim() : ['#author-name','#message','#purchase-amount','#header-subtext','#medal-name','#medal-level'].flatMap(selector => [...node.querySelectorAll(selector)].map(part => part.textContent.trim()).filter(Boolean)).join('|'), color: css.color, background: css.backgroundColor, font: css.fontFamily, fontSize: css.fontSize, padding: css.padding, top: bounds.top, bottom: bounds.bottom, margin: css.margin, radius: css.borderRadius, width: bounds.width, height: bounds.height, bottomGap: viewportBottom - bounds.bottom,
            inner: [...node.querySelectorAll(node.classList.contains('event') ? 'img,.username-text' : '#card,#content,#header,#image-and-message')].map(part => { const rect=part.getBoundingClientRect(), style=getComputedStyle(part); return {id:part.id,width:rect.width,height:rect.height,padding:style.padding,box:style.boxSizing}; }) };
        });
      };
      if (page.frames().some(frame => /\/(blivechat|openlive)\/renderer.html/.test(frame.url()))) {
        const ordered = await Promise.all((await page.locator('.blivechat-source-document').elementHandles()).map(handle => handle.contentFrame()));
        return Promise.all(ordered.map(frame => frame.evaluate(read)));
      }
      return Promise.all(Array.from({length:await hosts.count()},(_,index)=>page.evaluate(read,index)));
    };
    const themeNames = process.env.LAPLACE_BLC_THEME ? [process.env.LAPLACE_BLC_THEME] : mode === 'blivechat' ? ['default', 'classic', 'wechat'] : ['default', 'classic', 'wechat', 'bubble', 'candy', 'bride-light', 'bride-dark'];
    const scenarios=matrix?blcThemeCases(mode):themeNames.map(name=>({name,base:name}));
    for (const scenario of scenarios) {
      const theme=scenario.name;
      if(matrix)await page.evaluate(mode=>window.laplaceWorkbench.prepare(10000,mode),mode);
      await applyBlcThemeCase(page,mode,scenario); await pause(1800);
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-blc-shared-feed]')].every(host=>host.shadowRoot?.querySelector('.blc-viewport') && [...host.shadowRoot.querySelectorAll('.blc-source-slot > *')].every(card=>card.getAnimations().every(animation=>animation.effect?.getTiming().iterations===Infinity || ['finished','idle'].includes(animation.playState)))));
      for (let settle=0;settle<3;settle++) { await page.locator('.event-area').evaluateAll(areas=>areas.forEach(area=>{area.scrollTop=area.scrollHeight;})); await pause(250); }
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-blc-shared-feed]')].every(host=>[...host.shadowRoot.querySelectorAll('.blc-source-slot > *')].every(card=>card.getAnimations().every(animation=>animation.effect?.getTiming().iterations===Infinity || ['finished','idle'].includes(animation.playState)))));
      await page.locator('.event-area').evaluateAll(areas=>areas.forEach(area=>{area.scrollTop=area.scrollHeight;})); await pause(100);
      const shared = await inventory();
      try{assertCustomThemeCase(scenario,shared);}catch(error){result.caseErrors.push({theme,path:'shared',message:error.message});}
      const sharedViewport=matrix?await hosts.nth(1).locator('.event-area').first().evaluate(area=>({width:area.getBoundingClientRect().width,clientWidth:area.clientWidth,offsetWidth:area.offsetWidth,scrollbar:getComputedStyle(area).scrollbarWidth,policy:getComputedStyle(area).getPropertyValue('--blc-source-scrollbar-width')})):undefined;
      if(matrix && mode==='blivechat')assert.equal(sharedViewport.scrollbar,sharedViewport.policy.trim()||'thin','原生分区沿用原版主题滚动条策略');
      assert(shared.some(group => group.length > 0), `${theme} 应呈现来源事件`);
      await hosts.first().screenshot({ path: fileURLToPath(new URL(`${name}-${theme}.png`, output)) });
      if(theme==='candy') await page.screenshot({path:fileURLToPath(new URL(`${name}-${theme}-all.png`,output))});
      await page.evaluate(() => window.laplaceWorkbench.reference(true)); await pause(2200);
      await page.locator('.blivechat-source-document').evaluateAll(frames=>frames.forEach(frame=>frame.contentWindow.postMessage({type:frame.src.includes('/openlive/')?'bb-openlive':'bb-blivechat',command:'scroll-latest',data:{}},location.origin))); await pause(500);
      const sourceFrames=await Promise.all((await page.locator('.blivechat-source-document').elementHandles()).map(handle=>handle.contentFrame()));
      await Promise.all(sourceFrames.map(frame=>frame.waitForFunction(()=>[...document.querySelectorAll('yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer')].every(card=>card.getAnimations().every(animation=>animation.effect?.getTiming().iterations===Infinity || ['finished','idle'].includes(animation.playState))))));
      const original = await inventory();
      try{assertCustomThemeCase(scenario,original);}catch(error){result.caseErrors.push({theme,path:'source',message:error.message});}
      const originalViewport=matrix?await sourceFrames[1].evaluate(()=>{const area=document.querySelector('#item-scroller');return{width:area.getBoundingClientRect().width,clientWidth:area.clientWidth,offsetWidth:area.offsetWidth,scrollbar:getComputedStyle(area).scrollbarWidth,webkitScrollbar:getComputedStyle(area,'::-webkit-scrollbar').width};}):undefined;
      await page.locator('.event-area').first().screenshot({ path: fileURLToPath(new URL(`${name}-${theme}-reference.png`, output)) });
      if(theme==='candy') await page.screenshot({path:fileURLToPath(new URL(`${name}-${theme}-reference-all.png`,output))});
      result.themes.push({ theme, shared, original,sharedViewport,originalViewport });
      for (let region = 0; region < shared.length; region++) {
        if (!shared[region].length && !original[region].length) continue;
        const sharedLast = shared[region].at(-1), originalLast = original[region].at(-1);
        assert(sharedLast && originalLast, `${theme} 区域 ${region} 应呈现相同事件`);
        for(let offset=1;offset<=Math.min(shared[region].length,original[region].length);offset++) {
          const actual=shared[region].at(-offset), expected=original[region].at(-offset);
          for (const key of ['tag', 'text', 'color', 'background', 'font', 'fontSize', 'padding', 'radius']) if (actual[key] !== expected[key]) result.parityErrors.push({ theme, region, offset, key, shared: actual[key], original: expected[key] });
          if(scenario.css)for(const key of Object.keys(actual.audit))if(actual.audit[key]!==expected.audit[key])result.parityErrors.push({theme,region,offset,key:`audit.${key}`,shared:actual.audit[key],original:expected.audit[key]});
          for(const key of ['width','height',...(offset===1?['bottomGap']:[])]) if(Math.abs(actual[key]-expected[key])>1) result.parityErrors.push({theme,region,offset,key,shared:actual[key],original:expected[key]});
          for(const [index,inner] of actual.inner.entries()) {
            const other=expected.inner[index];
            for(const key of ['width','height']) if(!other || Math.abs(inner[key]-other[key])>1) result.parityErrors.push({theme,region,offset,key:`${inner.id}.${key}`,shared:inner[key],original:other?.[key]});
            for(const key of ['padding','box']) if(inner[key]!==other?.[key]) result.parityErrors.push({theme,region,offset,key:`${inner.id}.${key}`,shared:inner[key],original:other?.[key]});
          }
        }
        if (shared[region].length > 1 && original[region].length > 1) {
          const sharedGap=sharedLast.top-shared[region].at(-2).bottom, originalGap=originalLast.top-original[region].at(-2).bottom;
          if (Math.abs(sharedGap-originalGap) > 1) result.parityErrors.push({theme,region,key:'rowGap',shared:sharedGap,original:originalGap});
        }
      }
      console.log(JSON.stringify({mode,theme,parityErrors:result.parityErrors.length}));
      await page.evaluate(() => window.laplaceWorkbench.reference(false)); await pause(1200);
      if(matrix){try{result.themes.at(-1).operations=await validateBlcThemeOperations({page,hosts,anchor,pause});}catch(error){result.caseErrors.push({theme,path:'operations',message:error.message});}await page.screenshot({path:fileURLToPath(new URL(`${name}-${theme}-operations.png`,output))});await save(`${name}-progress.json`,result);console.log(JSON.stringify({mode,theme,operations:result.themes.at(-1).operations?'passed':'failed'}));}
    }
    if(matrix){assert.deepEqual(result.errors,[]);assert.deepEqual(result.caseErrors,[]);assert.deepEqual(result.parityErrors,[]);return;}
    if (process.env.LAPLACE_BLC_THEME_ONLY === '1') { assert.deepEqual(result.parityErrors, []); return; }
    await page.evaluate(mode => window.laplaceWorkbench.applyBlcTheme(mode, 'default'), mode); await pause(1000);
    await area.hover(); await page.mouse.wheel(0, -700); await pause(650);
    result.before = await anchor();
    const interaction=hosts.nth(1).locator('.event-area').first();
    assert.equal(await hosts.nth(1).getAttribute('data-blc-native-partition'), 'true', '纯原生互动分区使用分区级隔离');
    assert.equal(await interaction.locator('.blc-shared-native-fallback').count(), 0, '纯原生分区不创建逐行隔离根');
    result.interactionGeometry=await interaction.evaluate(area=>{const rows=[...area.querySelectorAll('.event-row-slot')];return{count:Number(rows[0].dataset.listCount),mounted:rows.length,minHeight:Math.min(...rows.map(row=>row.getBoundingClientRect().height)),scrollHeight:area.scrollHeight};});
    assert(result.interactionGeometry.scrollHeight>=result.interactionGeometry.count*result.interactionGeometry.minHeight-1,'互动区保留完整历史的滚动范围');
    assert(result.interactionGeometry.mounted<60,'互动区仅挂载可视范围及预读行');
    const interactionTop=await interaction.evaluate(area=>area.scrollTop);
    await interaction.hover(); await page.mouse.wheel(0,-200); await pause(500);
    assert((await interaction.evaluate(area=>area.scrollTop))<interactionTop,'原生互动区支持滚轮阅读');
    result.interactionBefore=await anchor(interaction);
    await page.evaluate(() => window.laplaceWorkbench.append(100)); await pause(650);
    result.after = await anchor();
    result.interactionAfter=await anchor(interaction);
    assert.equal(result.interactionAfter.id,result.interactionBefore.id,'追加事件保持原生互动区的阅读锚点');
    assert(Math.abs(result.interactionAfter.offset-result.interactionBefore.offset)<1,'原生互动区阅读锚点偏差小于1px');
    assert.equal(result.before.id, result.after.id, '追加事件保持阅读锚点');
    assert(Math.abs(result.before.offset - result.after.offset) < 1, '阅读锚点偏差小于1px');
    const vertical = page.locator('[role=separator][aria-orientation=vertical]').first();
    const beforeWidth = (await hosts.first().boundingBox()).width;
    await vertical.focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await pause(700);
    let afterWidth = (await hosts.first().boundingBox()).width;
    if(Math.abs(afterWidth-beforeWidth)<0.1) {
      await vertical.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await pause(700);
      afterWidth=(await hosts.first().boundingBox()).width;
    }
    assert.notEqual(beforeWidth, afterWidth, '左右分区宽度应更新');
    const horizontal = page.locator('[role=separator][aria-orientation=horizontal]').first();
    const beforeHeight=(await hosts.first().boundingBox()).height;
    await horizontal.focus(); await page.keyboard.press('ArrowDown'); await pause(500);
    let afterHeight=(await hosts.first().boundingBox()).height;
    if(Math.abs(afterHeight-beforeHeight)<0.1) { await horizontal.focus(); await page.keyboard.press('ArrowUp'); await pause(500); afterHeight=(await hosts.first().boundingBox()).height; }
    assert.notEqual(beforeHeight,afterHeight,'上下分区高度应更新');
    result.partition = { beforeWidth, afterWidth, hostCount: await hosts.count(), horizontal: await horizontal.getAttribute('aria-valuenow') };
    result.afterResize=await anchor();
    assert.equal(result.afterResize.id,result.after.id,'调整分区后保持阅读锚点');
    assert(Math.abs(result.afterResize.offset-result.after.offset)<1,'调整分区后阅读锚点偏差小于1px');
    result.interactionAfterResize=await anchor(interaction);
    assert.equal(result.interactionAfterResize.id,result.interactionAfter.id,'调整分区后保持原生互动区阅读锚点');
    assert(Math.abs(result.interactionAfterResize.offset-result.interactionAfter.offset)<1,'原生互动区调整分区后的锚点偏差小于1px');
    assert.equal(await hosts.count(), 5);
    const count = await area.locator('.event-row-slot').count();
    assert(count > 0 && count < 200, '一万条事件只挂载可见虚拟行');
    result.mountedRows = count;
    result.scales = [];
    for (const scale of [1, 1.25, 1.5]) {
      await page.evaluate(({mode, scale}) => window.laplaceWorkbench.setBlcScale(mode, scale), { mode, scale }); await pause(700);
      const geometry = await hosts.first().evaluate(host => {
        const viewport = host.shadowRoot.querySelector('.blc-viewport'), area = host.shadowRoot.querySelector('.event-area');
        const rect = area.getBoundingClientRect(), outer = host.getBoundingClientRect();
        return { scale: Number(viewport.dataset.feedCoordinateScale), left: rect.left, right: rect.right, hostLeft: outer.left, hostRight: outer.right, width: rect.width, height: rect.height };
      });
      assert.equal(geometry.scale, scale);
      assert(geometry.width > 0 && geometry.height > 0 && geometry.left >= geometry.hostLeft - 1 && geometry.right <= geometry.hostRight + 1, '缩放后列表保留在分区内');
      const nativeGeometry=await interaction.evaluate(area=>{const row=area.querySelector('.event');return{scale:Number(area.closest('[data-feed-coordinate-scale]').dataset.feedCoordinateScale),height:row.getBoundingClientRect().height,fontSize:getComputedStyle(row).fontSize,avatarWidth:row.querySelector('img').getBoundingClientRect().width,viewport:area.getBoundingClientRect().height,clientHeight:area.clientHeight};});
      assert.equal(nativeGeometry.scale,scale,'原生分区保留外层缩放坐标');
      assert.equal(nativeGeometry.fontSize,'14px','原生行缩放后保留逻辑字号，行高随换行调整');
      assert(Math.abs(nativeGeometry.avatarWidth/scale-24)<1,'原生头像仅应用一次外层缩放');
      assert(Math.abs(nativeGeometry.viewport/scale-nativeGeometry.clientHeight)<1,'原生分区视口按同一坐标系测量');
      geometry.native=nativeGeometry;
      result.scales.push(geometry);
    }
    await page.evaluate(mode => window.laplaceWorkbench.setBlcScale(mode, 1), mode); await pause(500);
    const toggle = page.locator('[data-scene-toolbar]').getByRole('button', { name: '弹幕', exact: true });
    const beforeHide = await anchor();
    result.toggles = [];
    for (let cycle = 0; cycle < 5; cycle++) {
      await toggle.click(); await pause(200); assert.equal(await hosts.count(), 4);
      await toggle.click(); await pause(350); assert.equal(await hosts.count(), 5);
      assert((await page.locator('head style[data-blc-shared-fonts]').count()) <= 1, '分区重新挂载不累积字体声明');
      if (cycle === 0 || cycle === 4) result.toggles.push(await sample(instance, `toggle-${cycle + 1}`));
    }
    result.afterHide = await anchor();
    assert.equal(result.afterHide.id, beforeHide.id, '重新显示恢复阅读位置');
    assert(await hosts.evaluateAll(all => all.every(host => {
      const peer=all.find(item=>item.hasAttribute('data-blc-native-partition')===host.hasAttribute('data-blc-native-partition'));
      return host.shadowRoot.adoptedStyleSheets.every((sheet,index)=>sheet===peer.shadowRoot.adoptedStyleSheets[index]);
    })), '相同渲染路径的分区共享样式表');
    const nativeToggle=page.locator('[data-scene-toolbar]').getByRole('button',{name:'互动',exact:true});
    result.nativeBeforeHide=await anchor(interaction);
    await nativeToggle.click(); await pause(250); assert.equal(await page.locator('[data-blc-native-partition]').count(),0);
    await nativeToggle.click(); await pause(600);
    result.nativeAfterHide=await anchor(interaction);
    assert.equal(result.nativeAfterHide.id,result.nativeBeforeHide.id,'原生分区隐藏恢复后保持阅读事件');
    assert(Math.abs(result.nativeAfterHide.offset-result.nativeBeforeHide.offset)<1,'原生分区隐藏恢复后的锚点偏差小于1px');
    if(mode==='blivechat-open') {
      await interaction.hover(); await page.mouse.wheel(0,240); await pause(600);
      assert(await interaction.evaluate(area=>area.scrollTop>0 && area.scrollTop<area.scrollHeight-area.clientHeight-1),'混排切换验收应从历史阅读位置开始');
      const before=await anchor(interaction);
      await page.evaluate(()=>window.laplaceWorkbench.setInteractionLike(true)); await pause(800);
      assert.equal(await hosts.nth(1).getAttribute('data-blc-native-partition'),null,'出现来源点赞事件后使用混排路径');
      assert((await interaction.locator('.blc-shared-native-fallback').count())>0,'混排保持逐行原生隔离');
      const mixed=await anchor(interaction);
      assert.equal(mixed.id,before.id,'纯原生切换混排后保持阅读事件');
      assert(Math.abs(mixed.offset-before.offset)<1,'纯原生切换混排后的锚点偏差小于1px');
      await page.evaluate(()=>window.laplaceWorkbench.setInteractionLike(false)); await pause(800);
      assert.equal(await hosts.nth(1).getAttribute('data-blc-native-partition'),'true');
      const restored=await anchor(interaction);
      assert.equal(restored.id,before.id,'混排恢复纯原生后保持阅读事件');
      assert(Math.abs(restored.offset-before.offset)<1,'混排恢复纯原生后的锚点偏差小于1px');
      result.nativeMixedSwitch={before,mixed,restored};
    }
    await page.screenshot({ path: fileURLToPath(new URL(`${name}-final.png`, output)) });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.parityErrors, [], '来源样式与文字应保持一致');
  } catch (error) { result.failure = error.stack; throw error; }
  finally { await save(`${name}.json`, result); await instance.close(); }
}
