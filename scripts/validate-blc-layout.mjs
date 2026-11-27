import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export async function validateBlcLayout({ launch, save, output, pause }) {
  process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = '1';
  const instance = await launch(), { page } = instance;
  const mode = process.env.LAPLACE_BLC_MODE || 'blivechat-open';
  const theme = process.env.LAPLACE_BLC_THEME || 'candy';
  const region=Number(process.env.LAPLACE_BLC_REGION || 0);
  const result = {mode, theme,region};
  const read = (region=0) => {
    const scope = document.querySelectorAll('[data-blc-shared-feed]')[region]?.shadowRoot ?? document;
    const area = scope.querySelector('.event-area') ?? scope.querySelector('#item-scroller');
    const roots = [...scope.querySelectorAll('yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer')].filter(node => !node.closest('yt-live-chat-ticker-renderer'));
    const last = roots.at(-1), rect = area.getBoundingClientRect();
    const describe = node => {
      const r=node.getBoundingClientRect(), s=getComputedStyle(node);
      return {tag:node.tagName,id:node.id,cls:node.className,style:node.getAttribute('style'),index:node.dataset.index,text:node.textContent,rect:{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom},css:Object.fromEntries(['display','boxSizing','width','maxWidth','minWidth','height','padding','margin','font','lineHeight','whiteSpace','flex','gap','position','bottom','transform','overflow','scrollbarGutter'].map(key=>[key,s[key]])),children:[...node.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent)};
    };
    const ancestors=[]; for(let n=last;n;n=n.parentElement) ancestors.push(describe(n));
    const edge=last.getBoundingClientRect().bottom;
    return {dpr:devicePixelRatio,innerWidth,scrollbar:getComputedStyle(area,'::-webkit-scrollbar').width,offsetWidth:area.offsetWidth,clientWidth:area.clientWidth,scrollTop:area.scrollTop,scrollHeight:area.scrollHeight,clientHeight:area.clientHeight,bottomGap:rect.bottom-edge,area:describe(area),ancestors,nodes:[last,...last.querySelectorAll('*')].map(describe),cards:roots.slice(-10).map(node=>({id:node.dataset.id,root:describe(node),inner:[...node.querySelectorAll('#card,#content,#image-and-message,#header')].map(describe)})),overflow:[...area.querySelectorAll('*')].filter(n=>n.getBoundingClientRect().bottom>edge+2).map(describe).slice(-25),rows:[...scope.querySelectorAll('.event-row-slot')].slice(-10).map(describe)};
  };
  try {
    await page.waitForFunction(()=>window.laplaceWorkbench && window.laplaceWorkbench.phase()!=='restoring');
    await page.evaluate(mode=>window.laplaceWorkbench.prepare(0,mode),mode);
    const collapse=page.getByRole('button',{name:'收起功能面板',exact:true}); if(await collapse.isVisible()) await collapse.click();
    await page.getByRole('radio',{name:'布局：多区',exact:true}).click();
    await page.evaluate(mode=>window.laplaceWorkbench.prepare(10000,mode),mode); await pause(2000);
    await page.evaluate(({mode,theme})=>window.laplaceWorkbench.applyBlcTheme(mode,theme),{mode,theme}); await pause(2000);
    result.sharedInitial=await page.evaluate(read,region);
    for(let i=0;i<5;i++){await page.locator('.event-area').first().evaluate(area=>{area.scrollTop=area.scrollHeight;});await pause(400);}
    result.shared=await page.evaluate(read,region);
    result.animations=await page.locator('[data-blc-shared-feed]').first().evaluate(host=>[...host.shadowRoot.querySelectorAll('.blc-source-slot > *')].slice(-3).map(n=>({animation:getComputedStyle(n).animation,transform:getComputedStyle(n).transform,animations:n.getAnimations().map(a=>({name:a.animationName,state:a.playState,current:a.currentTime,keyframes:a.effect.getKeyframes()}))})));
    if(theme==='candy') assert(result.animations.every(item=>item.animations.some(animation=>animation.name==='fadeInUp' && animation.state==='finished')), '保留来源入场动画');
    result.sharedChildren=await page.locator('.event-area').first().evaluate(area=>[area,...area.children].map(n=>({cls:n.className,style:n.getAttribute('style'),rect:n.getBoundingClientRect().toJSON(),before:getComputedStyle(n,'::before').cssText,after:getComputedStyle(n,'::after').cssText})));
    await page.locator('[data-blc-shared-feed]').first().screenshot({path:fileURLToPath(new URL('layout-shared.png',output))});
    await page.evaluate(()=>window.laplaceWorkbench.reference(true));await pause(2200);
    const frame=await (await page.locator('.blivechat-source-document').nth(region).elementHandle()).contentFrame();
    await page.locator('.blivechat-source-document').first().evaluate(frame=>frame.contentWindow.postMessage({type:frame.src.includes('/openlive/')?'bb-openlive':'bb-blivechat',command:'scroll-latest',data:{}},location.origin));await pause(800);
    result.reference=await frame.evaluate(read);
    await page.locator('.event-area').first().screenshot({path:fileURLToPath(new URL('layout-reference.png',output))});
    console.log(JSON.stringify({sharedGap:result.shared.bottomGap,initialGap:result.sharedInitial.bottomGap,referenceGap:result.reference.bottomGap}));
    assert(region!==0 || Math.abs(result.shared.bottomGap) < 1, '动画结束并滚到底后，虚拟列表尾部不能保留动画产生的滚动空白');
    for (const [index, card] of result.shared.cards.entries()) {
      const expected=result.reference.cards[index];
      for(const inner of card.inner) {
        const other=expected.inner.find(node=>node.id===inner.id);
        assert(Math.abs(inner.rect.width-other.rect.width)<1, `${inner.id} 内部宽度应与来源一致：${inner.rect.width}/${other.rect.width}`);
      }
    }
  } finally {await save('blc-layout.json',result);await instance.close();}
}
