import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('顶部榜单保留悬停预览，点击互斥进入侧边，再点退出，外部点击不退出侧边', async () => {
  const source = `import React,{useState} from 'react';import{createRoot}from'react-dom/client';
    import{RoomRankings,RoomRankingContent}from'./src/components/RoomRankings';import{InsightsContext}from'./src/hooks/roomInsightsContext';
    const query={isError:false,isPending:false,isFetching:false,data:{anchorUid:'1',users:[{uid:'7',name:'榜单用户',rank:1,score:12,accompany:30}]}};
    function App(){const[openRank,open]=useState(null),[dockedRank,setDockedRank]=useState(null),[unused,setUnused]=useState(null);const rankUserFilter=React.useRef();
      return <InsightsContext.Provider value={{roomId:1,enabled:false,overview:query,contribution:query,guardFirst:query,guardRest:query,guardUsers:query.data.users,guardSort:'intimacy',setGuardSort:()=>{},openRank,open,dismiss:owner=>open(current=>current===owner?null:current),dockedRank,setDockedRank,rankUserFilter,refreshRank:()=>{},hasMoreGuards:false,loadingMore:false}}>
        <RoomRankings/><div hidden><RoomRankings/></div><button id="outside">空白区域</button><aside style={{height:500,display:'flex'}}><div hidden={!!dockedRank}>原工作台内容</div><div id="rank-target" style={{display:dockedRank?'flex':'none',flex:1,minHeight:0}}>{dockedRank&&<RoomRankingContent kind={dockedRank} workbench/>}</div></aside>
      </InsightsContext.Provider>};createRoot(document.getElementById('root')).render(<App/>);`;
  const output = await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,outfile:'rank.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
  const server = http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?output.outputFiles[0].text:'<div id="root"></div><script src="/app.js"></script>');});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage();page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const viewer=page.getByRole('button',{name:'观众榜',exact:false}).first();
    const guard=page.getByRole('button',{name:'大航海',exact:false}).first();
    await viewer.hover();await page.getByRole('dialog').waitFor();
    await viewer.click();await page.locator('#rank-target .settings-panel-scroll').waitFor();
    assert.equal(await page.getByRole('dialog').count(),0);
    assert.equal(await page.locator('#rank-target .settings-panel-scroll').count(),1);
    await page.locator('#outside').click();assert.equal(await page.locator('#rank-target .settings-panel-scroll').count(),1);
    await guard.click();assert.equal(await page.locator('#rank-target .settings-panel-scroll').count(),1);
    assert.match(await page.locator('#rank-target').innerText(),/陪伴|亲密/);
    await guard.click();assert.equal(await page.locator('#rank-target .settings-panel-scroll').count(),0);
    assert.equal(await page.getByText('原工作台内容',{exact:true}).isVisible(),true);
    await viewer.focus();await page.keyboard.press('Enter');await page.locator('#rank-target .settings-panel-scroll').waitFor();
    await page.keyboard.press('Enter');assert.equal(await page.locator('#rank-target .settings-panel-scroll').count(),0);
    assert.equal(await page.locator('#rank-target .settings-panel-scrollbar').count(),0);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
});
