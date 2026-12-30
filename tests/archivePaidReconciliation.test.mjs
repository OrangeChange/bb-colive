import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {sqliteAdapter} from './helpers/archiveAcceptance.mjs';

function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE archive_session(session_id TEXT PRIMARY KEY,paid_total REAL,updated_at INTEGER);CREATE TABLE archive_event(event_key TEXT PRIMARY KEY,session_id TEXT,ordinal INTEGER,payload_json TEXT,primary_category TEXT,UNIQUE(session_id,ordinal));INSERT INTO archive_session VALUES('paid',99,0),('empty',99,0),('chat',99,0)`);
 const insert=db.prepare('INSERT INTO archive_event VALUES(?,?,?,?,?)');let ordinal=0;const add=(payload,session='paid')=>insert.run(session+':'+ordinal,session,++ordinal,JSON.stringify({...payload,raw:'unneeded'.repeat(512)}),'danmu');
 for(let i=0;i<498;i++)add({msgType:1,gift:{isFree:true,totalRmb:100}});
 add({msgType:1,comboId:'combo',gift:{totalRmb:0.5}});add({msgType:1,comboId:'combo',isComboUpdate:true,gift:{totalRmb:1.75}});add({msgType:1,comboId:'combo',gift:{totalRmb:0.5}});
 add({msgType:1,gift:{blindGiftName:'盲盒',blindPriceRmb:2.5,count:2}});add({msgType:2,sc:{price:0.75}});add({msgType:3,guard:{priceRmb:3.2}});add({msgType:9,guard:{priceRmb:7}});add({msgType:1,gift:{isFree:false,totalRmb:1.25}});add({msgType:0,text:'hello'},'chat');insert.run('invalid','paid',++ordinal,'{invalid','gift');return{db,adapter:sqliteAdapter(db)};
}

test('轻量分页跨页保留连击、盲盒、免费礼物和空场次口径',async()=>{
 const {calculateArchivePaidTotals}=await import('../src/archive/archivePaidReconciliation.ts');const{db,adapter}=fixture();const pages=[];const select=adapter.select.bind(adapter);adapter.select=async(sql,values)=>{const rows=await select(sql,values);if(rows.some(r=>'payloadJson'in r))pages.push(rows);return rows};
 try{const totals=await calculateArchivePaidTotals(adapter);assert.deepEqual(totals.map(r=>[r.sessionId,r.total]),[['chat',0],['empty',0],['paid',18.95]]);assert.ok(pages.length>=2);assert.ok(pages.every(p=>p.length<=500));assert.ok(pages.every(p=>Buffer.byteLength(JSON.stringify(p))<200000));assert.ok(pages.every(p=>p.every(r=>!r.payloadJson.includes('unneeded'))));assert.deepEqual((await calculateArchivePaidTotals(adapter,['paid'])).map(r=>r.sessionId),['paid']);}finally{db.close()}
});

test('旧 V2 礼物仅在事件 ID 中保留批次时，档案重算仍能识别汇总', async () => {
  const {calculateArchivePaidTotals} = await import('../src/archive/archivePaidReconciliation.ts');
  const {db, adapter} = fixture();
  try {
    const insert = db.prepare("INSERT INTO archive_event VALUES(?,'empty',?,?,'gift')");
    insert.run('send', 1, JSON.stringify({msgType:1, id:'gift-v2:batch:gift:combo_id:1:2:42:1793459532.1000', gift:{totalRmb:5}}));
    insert.run('final', 2, JSON.stringify({msgType:1, comboId:'gift:combo_id:1:2:42:1793459532.0988', isComboUpdate:true, gift:{totalRmb:10}}));
    assert.equal((await calculateArchivePaidTotals(adapter, ['empty']))[0].total, 10);
  } finally { db.close() }
});

test('分页快照排除新追加事件，回写不会覆盖实时收益',async()=>{
 const {ArchiveRepository}=await import('../src/archive/archiveRepository.ts');const{db,adapter}=fixture();let interleaved=false;const select=adapter.select.bind(adapter);adapter.select=async(sql,values)=>{const rows=await select(sql,values);if(!interleaved&&rows.some(r=>'payloadJson'in r)){interleaved=true;db.exec(`INSERT INTO archive_event VALUES('live','paid',10000,'{"msgType":1,"gift":{"totalRmb":100}}','gift');UPDATE archive_session SET paid_total=100,updated_at=1 WHERE session_id='paid'`)}return rows};
 try{await new ArchiveRepository(adapter).recomputePaidTotals(['paid']);assert.equal(db.prepare(`SELECT paid_total FROM archive_session WHERE session_id='paid'`).get().paid_total,100);}finally{db.close()}
});
