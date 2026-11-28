import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('侧边按需显示单个榜单并可返回控制台，三个状态共用同一壳层', async () => {
  const source = `import React,{useState,useRef} from 'react';import{createRoot}from'react-dom/client';
    import{RightWorkbench}from'./src/components/RightWorkbench';import{InsightsContext}from'./src/hooks/roomInsightsContext';
    window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:'main'}},invoke:async()=>false,transformCallback:()=>0,unregisterCallback(){}};
    const query={data:{anchorUid:'1',users:[{uid:'1',name:'榜单用户',rank:1,score:3}]},isError:false,isPending:false,isFetching:false};
    function App(){const[dockedRank,setDockedRank]=useState(null);window.selectRank=setDockedRank;const rankUserFilter=useRef();
      const state={roomId:1,enabled:false,dockedRank,setDockedRank,open(){},rankUserFilter,overview:query,contribution:query,guardFirst:query,guardRest:query,guardUsers:query.data.users,guardSort:'intimacy',setGuardSort(){},hasMoreGuards:false,loadingMore:false};
      return <InsightsContext.Provider value={state}><RightWorkbench active expanded onToggle={()=>{}} sceneColumnRef={{current:null}}/></InsightsContext.Provider>}
    createRoot(document.getElementById('root')).render(<App/>);`;
  const output=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,outfile:'shell.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'settings-panel-fixture',setup(b){b.onResolve({filter:/^\.\/SettingsPanel$/},()=>({path:'settings',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"import React,{useState}from'react';export function SettingsPanel(){const[n,setN]=useState(0);return React.createElement('button',{onClick:()=>setN(n+1)},'设置状态'+n)}",resolveDir:process.cwd()}));}}],logLevel:'silent'});
  const js=output.outputFiles.find(f=>f.path.endsWith('.js')).text;
  const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?js:'<div id="root"></div><script src="/app.js"></script>');});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage();page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const header=page.locator('.settings-panel-header');
    await header.getByRole('heading',{name:'功能控制台',exact:true}).waitFor();
    assert.equal(await header.getByRole('tab').count(),0);
    assert.equal(await header.getByRole('button').count(),0);
    for(const [kind,label,other] of [['contribution','观众榜','大航海'],['guard','大航海','观众榜']]) {
      await page.evaluate(kind=>window.selectRank(kind),kind);
      await header.getByRole('heading',{name:label,exact:true}).waitFor();
      assert.ok(!(await header.innerText()).includes(other));
      assert.equal(await page.locator('.settings-panel-frame').count(),1);
      assert.equal(await page.locator('section[role="region"] .settings-panel-scroll').count(),1);
      assert.equal(await page.locator('section[role="region"] .settings-panel-scrollbar').count(),1);
      await header.getByRole('button',{name:'返回功能控制台',exact:true}).click();
      await header.getByRole('heading',{name:'功能控制台',exact:true}).waitFor();
      assert.equal(await header.getByRole('button').count(),0);
      assert.equal(await page.locator('section[role="region"]').count(),0);
    }
    await page.getByRole('button',{name:'打开设置',exact:true}).click();
    await page.getByRole('button',{name:'设置状态0',exact:true}).click();
    await page.evaluate(()=>window.selectRank('guard'));
    await header.getByRole('heading',{name:'大航海',exact:true}).waitFor();
    const settingsButton = page.getByRole('button',{name:'打开设置',exact:true});
    assert.equal(await settingsButton.count(),1);
    assert.equal(await settingsButton.getAttribute('aria-pressed'),'false');
    await settingsButton.click();
    await page.getByRole('button',{name:'设置状态1',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'退出设置并收起工作台',exact:true}).getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>window.selectRank('guard'));
    await page.evaluate(()=>window.selectRank(null));
    await page.getByRole('button',{name:'设置状态1',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
  } finally {await browser.close();await new Promise(r=>server.close(r));}
});
