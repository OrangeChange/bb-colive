import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { sqliteAdapter } from "./helpers/archiveAcceptance.mjs";
import { ARCHIVE_SCHEMA_STATEMENTS } from "../src/archive/archiveSchema.ts";
import { ArchiveRepository } from "../src/archive/archiveRepository.ts";
import { matchReplays, collectReplays } from "../src/archive/replayMetadata.ts";

const replay = (startTime, title) => ({
  id: String(startTime), liveKey: String(startTime), roomId: 1, title,
  startTime, endTime: startTime + 200, coverUrl: "https://i0.hdslb.com/" + title + ".jpg",
});
const a = replay(1000, "读书"), b = replay(2000, "聊天");
const row = { roomId: 1, title: b.title, latest: b.title, start: 1000000, end: 1200050, cover: b.coverUrl };
test("冲突、重名场次、跨房、改名和空封面保守处理", () => {
  for (const pair of [
    [[row], [a,a]], [[row,row], [a]], [[row], [{...a,roomId:2}]],
    [[{...row,latest:"改名"}],[a]], [[{...row,liveKey:"other"}],[a]],
    [[{...row,end:2000000}],[a]], [[row],[{...a,title:""}]],
  ]) assert.equal(matchReplays(...pair).changes.length,0);
  const byKey = matchReplays([{...row,start:null,liveKey:a.liveKey}],[{...a,coverUrl:""}]);
  assert.equal(byKey.changes[0].cover,b.coverUrl);
});

test("历史分页异常中止，账号切换停止", async () => {
  await assert.rejects(collectReplays(1, async () => ({total:2,items:[a]}),()=>true));
  await assert.rejects(collectReplays(1, async () => ({total:1,items:[]}),()=>true));
  let current=true;
  assert.equal(await collectReplays(1,async()=>{current=false;return {items:[a]};},()=>current),undefined);
});

test("登录校正失败可重试、成功只做一次，后续复用列表并防旧快照覆盖", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(()=>db.close());
  for(const sql of ARCHIVE_SCHEMA_STATEMENTS) db.exec(sql);
  const repository = new ArchiveRepository(sqliteAdapter(db));
  db.exec("INSERT INTO archive_owner VALUES ('owner',1,'uid','name',NULL,100,200)");
  const insert=db.prepare(`INSERT INTO archive_session
    (session_id,owner_id,room_id,started_at,ended_at,status,quality,source_live_started_at,
      title,latest_title,cover_url,event_count,paid_total,favorite_count,created_at,updated_at)
    VALUES (?,'owner',1,?,?,?,'complete',?,?,?,?,7,12.5,1,100,200)`);
  function seed(item,other,status="ended"){
    insert.run(item.id,item.startTime*1000,item.endTime*1000,status,item.startTime*1000,other.title,other.title,other.coverUrl);
  }
  seed(a,b);seed(b,a);seed(replay(3000,"直播中"),a,"active");
  const session={mid:"1",cookie:"private"};
  const markers=new Map(),logs=[];
  let fail=true, requests=0, notified=0;
  const api={getOwnRoomId:async()=>1,getReplays:async page=>{
    requests++;
    if(fail && page===2)throw Error("private");
    return {total:2,items:[page===1?a:b]};
  }};
  const ports={
    "../stores/session":{useSession:{getState:()=>({session})}},
    "../liveControl/api":{createLiveControlApi:()=>api},
    "./archiveDiagnostics.ts":{recordArchiveDiagnostic:(...args)=>logs.push(args)},
    "./archiveRuntime.ts":{getArchiveRepository:async()=>repository,notifyArchiveRevision:()=>notified++},
    "./replayMetadata.ts":{matchReplays,collectReplays},
  };
  const code=ts.transpileModule(readFileSync("src/archive/replaySync.ts","utf8"),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const exports={};
  new Function("exports","require","localStorage",code)(exports,k=>ports[k],{
    getItem:k=>markers.get(k),setItem:(k,v)=>markers.set(k,v)});
  const sync=exports.syncReplayMetadata;
  const read=()=>db.prepare("SELECT title,latest_title,cover_url,event_count,paid_total,favorite_count FROM archive_session ORDER BY started_at").all().map(Object.values);
  const expected=x=>[x.title,x.title,x.coverUrl,7,12.5,1];
  await sync(session);
  assert.equal(markers.size,0);
  assert.deepEqual(read(),[expected(b),expected(a),expected(a)]);
  fail=false;
  await sync(session);await sync(session);
  assert.equal(requests,4);
  assert.equal(markers.size,1);
  assert.equal(notified,1);
  assert.deepEqual(read(),[expected(a),expected(b),expected(a)]);
  const next=replay(4000,"新场");
  seed(next,b);
  const stale=matchReplays(await repository.replayCandidates(1),[next]).changes;
  await sync(session,{items:[next]});
  await sync(session,{items:[next]});
  assert.equal(await repository.correctReplayMetadata(stale),0);
  assert.equal(notified,2);
  assert.equal(requests,4);
  assert.deepEqual(read().at(-1),expected(next));
  assert.doesNotMatch(JSON.stringify(logs),/private|读书|聊天|hdslb/);
});
