import assert from 'node:assert/strict';

const typography = `:root{--audit-case:typography;--audit-ink:rgb(31,80,112)}
yt-live-chat-text-message-renderer #message{color:var(--audit-ink)!important;font-size:19px!important;letter-spacing:0.3px!important;white-space:normal!important;overflow-wrap:anywhere!important}
yt-live-chat-text-message-renderer #content{background:rgb(231,242,248)!important;padding:9px 13px!important;border-radius:17px!important}`;
const structure = `:root{--audit-case:structure}
#items.yt-live-chat-item-list-renderer{padding:7px 0 11px!important}
yt-live-chat-text-message-renderer:nth-last-child(2){outline:3px solid rgb(114,59,142)!important}
yt-live-chat-text-message-renderer #content::before{content:"自定义样式";display:inline-block;padding:2px 5px;margin-right:6px;color:rgb(114,59,142);font-size:11px}`;

export function blcThemeCases(mode) {
  const names = mode === 'blivechat' ? ['classic','wechat'] : ['classic','wechat','bubble','candy','bride-light','bride-dark'];
  const requested=process.env.LAPLACE_BLC_MATRIX_CASES?.split(',');
  return [...names.map(name=>({name,base:name})),{name:'custom-typography',base:'default',css:typography},{name:'custom-structure',base:'default',css:structure}].filter(item=>!requested||requested.includes(item.name));
}

export async function applyBlcThemeCase(page,mode,scenario) {
  await page.evaluate(({mode,base})=>window.laplaceWorkbench.applyBlcTheme(mode,base),{mode,base:scenario.base});
  if(!scenario.css)return;
  await page.evaluate(async({mode,base,css})=>{
    const invoke=window.__TAURI_INTERNALS__.invoke;
    const original=await invoke('read_theme_document',{themeId:`isolation-${mode}-${base}`});
    const document=structuredClone(original);document.styles.customCss=css;document.revision=original.revision+1;
    try {
      await invoke('write_theme_document',{document});
      await window.laplaceWorkbench.applyBlcTheme(mode,base);
    } finally {original.revision=document.revision+1;await invoke('write_theme_document',{document:original});}
  },{mode,base:scenario.base,css:scenario.css});
}

export function assertCustomThemeCase(scenario,groups) {
  if(!scenario.css)return;
  const messages=groups[0].filter(row=>row.tag==='YT-LIVE-CHAT-TEXT-MESSAGE-RENDERER');
  assert(messages.length>1,'自定义样式覆盖实际弹幕');
  if(scenario.name==='custom-typography') {
    assert(messages.every(row=>row.audit.messageColor==='rgb(31, 80, 112)' && row.audit.messageFontSize==='19px'),'自定义字体和颜色已实际生效');
  } else {
    assert(messages.every(row=>row.audit.beforeContent==='"自定义样式"'),'自定义伪元素已实际生效');
    assert(messages.some(row=>row.audit.outlineStyle==='solid' && row.audit.outlineColor==='rgb(114, 59, 142)'),'倒数第二行位置选择器已实际生效');
  }
}

export async function validateBlcThemeOperations({page,hosts,anchor,pause}) {
  const areas=[hosts.nth(0).locator('.event-area').first(),hosts.nth(1).locator('.event-area').first()];
  const result={};
  for(const area of areas) {
    await area.evaluate(area=>{area.scrollTop=area.scrollHeight;});await pause(200);
    const bottom=await area.evaluate(area=>area.scrollTop);
    await area.hover();await page.mouse.wheel(0,-500);await pause(500);
    assert((await area.evaluate(area=>area.scrollTop))<bottom,'滚轮能够阅读历史');
  }
  const anchors=()=>Promise.all(areas.map(area=>anchor(area)));
  const same=(before,after,label)=>before.forEach((row,index)=>{
    assert.equal(after[index].id,row.id,`${label}保持阅读事件（区域${index}）`);
    assert(Math.abs(after[index].offset-row.offset)<1,`${label}保持阅读偏移（区域${index}）`);
  });
  result.before=await anchors();
  await page.evaluate(()=>window.laplaceWorkbench.append(100));await pause(700);
  result.afterAppend=await anchors();same(result.before,result.afterAppend,'追加消息');
  const vertical=page.locator('[role=separator][aria-orientation=vertical]').first();
  const beforeWidth=(await hosts.first().boundingBox()).width;
  await vertical.focus();await page.keyboard.press('ArrowRight');await pause(700);
  if(Math.abs((await hosts.first().boundingBox()).width-beforeWidth)<1){await page.keyboard.press('ArrowLeft');await pause(700);}
  assert(Math.abs((await hosts.first().boundingBox()).width-beforeWidth)>1,'分区宽度实际变化');
  const horizontal=page.locator('[role=separator][aria-orientation=horizontal]').first();
  const beforeHeight=(await hosts.first().boundingBox()).height;
  await horizontal.focus();await page.keyboard.press('ArrowDown');await pause(700);
  if(Math.abs((await hosts.first().boundingBox()).height-beforeHeight)<1){await page.keyboard.press('ArrowUp');await pause(700);}
  assert(Math.abs((await hosts.first().boundingBox()).height-beforeHeight)>1,'分区高度实际变化');
  result.afterResize=await anchors();same(result.afterAppend,result.afterResize,'分区宽高调整');
  result.hidden=[];
  for(const [index,label]of [[0,'弹幕'],[1,'互动']]) {
    const before=await anchor(areas[index]);
    const button=page.locator('[data-scene-toolbar]').getByRole('button',{name:label,exact:true});
    await button.click();await pause(250);assert.equal(await hosts.count(),4);
    await button.click();await pause(700);assert.equal(await hosts.count(),5);
    const after=await anchor(areas[index]);same([before],[after],`${label}隐藏恢复`);
    result.hidden.push({label,before,after});
  }
  assert.equal(await page.locator('[data-blc-native-partition]').count(),1,'互动区保持分区级原生隔离');
  assert.equal(await areas[1].locator('.blc-shared-native-fallback').count(),0);
  return result;
}

export async function validateBlcScrollbar({launch,save,pause}) {
  const instance=await launch(),{page}=instance;
  const result={};
  try {
    await page.waitForFunction(()=>window.laplaceWorkbench && window.laplaceWorkbench.phase()!=='restoring');
    await page.evaluate(()=>window.laplaceWorkbench.prepare(0,'blivechat'));
    const collapse=page.getByRole('button',{name:'收起功能面板',exact:true});if(await collapse.isVisible())await collapse.click();
    await page.getByRole('radio',{name:'布局：多区',exact:true}).click();
    await page.evaluate(()=>window.laplaceWorkbench.prepare(10000,'blivechat'));
    await page.evaluate(()=>window.laplaceWorkbench.applyBlcTheme('blivechat','classic'));await pause(1600);
    result.shared=await page.locator('[data-blc-shared-feed]').nth(1).locator('.event-area').first().evaluate(area=>({width:area.getBoundingClientRect().width,clientWidth:area.clientWidth,offsetWidth:area.offsetWidth,scrollbar:getComputedStyle(area).scrollbarWidth,policy:getComputedStyle(area).getPropertyValue('--blc-source-scrollbar-width'),rowWidth:area.querySelector('.event').getBoundingClientRect().width}));
    await page.evaluate(()=>window.laplaceWorkbench.reference(true));await pause(2000);
    const frame=await(await page.locator('.blivechat-source-document').nth(1).elementHandle()).contentFrame();
    result.source=await frame.evaluate(()=>{const area=document.querySelector('#item-scroller'),slot=document.querySelector('[data-compatible-fallback-id]');return{width:area.getBoundingClientRect().width,clientWidth:area.clientWidth,offsetWidth:area.offsetWidth,scrollbar:getComputedStyle(area).scrollbarWidth,overflow:getComputedStyle(area).overflowY,rowWidth:slot.shadowRoot.querySelector('.event').getBoundingClientRect().width};});
    await page.evaluate(async()=>{window.laplaceWorkbench.reference(false);await window.laplaceWorkbench.applyBlcTheme('blivechat','default');});
    console.log(JSON.stringify(result));
  } finally {await save('original-scrollbar.json',result);await instance.close();}
}
