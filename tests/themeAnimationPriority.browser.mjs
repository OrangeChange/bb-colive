import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

test('公共入场处理在主题有限动画存在时让位，循环装饰和退场不占用入场',async()=>{
 const b=await chromium.launch({headless:true});
 try{
  const p=await b.newPage();await p.route('http://motion.test/eventTransitions.mjs',r=>r.fulfill({contentType:'text/javascript',body:readFileSync('public/eventTransitions.mjs','utf8')}));
  await p.route('http://motion.test/',r=>r.fulfill({contentType:'text/html',body:`<style>@keyframes entry{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}@keyframes ambient{from{opacity:.8}to{opacity:1}}@keyframes exit{from{opacity:1}to{opacity:0}}.entry{animation:entry 3s both}.loop{animation:ambient 3s infinite}.exit{animation:exit 3s both}</style><main></main>`}));await p.goto('http://motion.test/');
  for(const kind of ['entry','loop','exit','none'])for(const prefer of [false,true]){
   const result=await p.evaluate(async({kind,prefer})=>{
    const m=await import('/eventTransitions.mjs'),row=document.createElement('div');row.className=kind;row.textContent='事件';document.querySelector('main').append(row);m.applyEventTransition(row,{preset:'slide',durationMs:300,preferThemeAnimation:prefer});
    const entry=row.dataset.eventMotion;m.applyEventTransition(row,{preset:'slide',durationMs:300,preferThemeAnimation:prefer},true);return{entry,exit:row.dataset.eventMotion,sourceAnimations:row.getAnimations().filter(a=>a instanceof CSSAnimation).length};
   },{kind,prefer});
   assert.equal(result.entry,kind==='entry'&&prefer?'none':'slide',`${kind}/${prefer}`);assert.equal(result.exit,'slide');if(kind!=='none')assert(result.sourceAnimations>0);
  }
  const native=await p.evaluate(async()=>{
   const m=await import('/eventTransitions.mjs');const style=document.createElement('style');style.textContent='.native{opacity:1;transition:opacity .4s}@starting-style{.native{opacity:0}}.native.removed{opacity:0}';document.head.append(style);
   const row=document.createElement('div');row.className='native';row.innerHTML='<span class="entry">原生主题</span>';document.querySelector('main').append(row);
   const before=row.getAnimations().filter(a=>a instanceof CSSTransition).length;m.prioritizeNativeThemeEntry(row);
   const after=row.getAnimations().filter(a=>a instanceof CSSTransition).length,theme=row.getAnimations({subtree:true}).filter(a=>a instanceof CSSAnimation).length;
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));row.classList.add('removed');const exit=row.getAnimations().filter(a=>a instanceof CSSTransition).length;return{before,after,theme,exit};
  });
  assert(native.before>0);assert.equal(native.after,0);assert(native.theme>0);assert(native.exit>0);
 }finally{await b.close();}
});
