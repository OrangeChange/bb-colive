import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {tmpdir} from 'node:os';
let server,createLiveControlApi,setUiLanguage,ac,calls=[],diagnosticRecords=[];
test.before(async()=>{
 globalThis.__lcDiagnostic=(...r)=>diagnosticRecords.push(r);
 server=await createServer({configFile:false,ssr:{noExternal:['@tauri-apps/plugin-http']},root:process.cwd(),cacheDir:tmpdir()+'/live-control-api-tests',server:{middlewareMode:true,watch:null},optimizeDeps:{noDiscovery:true,include:[]},plugins:[{name:'mock-http',enforce:'pre',resolveId(id){if(id.endsWith('/diagnostics/operationDiagnostics'))return '\0mock-diagnostics';if(id==='@tauri-apps/plugin-http')return '\0mock-http'},load(id){if(id==='\0mock-diagnostics')return 'export const recordOperation=(...args)=>globalThis.__lcDiagnostic(...args)';if(id==='\0mock-http')return 'export const fetch=(...args)=>globalThis.__liveControlFetch(...args)'}}]});
 ({createLiveControlApi}=await server.ssrLoadModule('/src/liveControl/api.ts'));
 ({setUiLanguage}=await server.ssrLoadModule('/src/i18n/index.ts'));
 ({ac}=await server.ssrLoadModule('/src/liveControl/apiMessages.ts'));
});
test.after(async()=>{await server?.close();delete globalThis.__liveControlFetch});
function mock(responses){calls=[];globalThis.__liveControlFetch=async(url,options={})=>{calls.push({url,options});const key=Object.keys(responses).find(k=>url.includes(k));assert.ok(key,'Unexpected request '+url);return {ok:true,status:200,json:async()=>({code:0,data:responses[key]})}};return createLiveControlApi({mid:'4261481',cookie:'SESSDATA=test;bili_jct=csrf-test'})}
test('历史校正只读本人房间和回放列表，不请求投稿权限',async()=>{
 const api=mock({'room/GetInfo':{uid:4261481,room_id:645306},'AnchorGetReplayList':{pagination:{total:1},replay_info:[{room_id:645306,replay_id:1,live_key:'1',start_time:100,end_time:200,live_info:{title:'当场'}}]}});
 assert.equal(await api.getOwnRoomId(),645306);
 assert.equal((await api.getReplays(1,true)).items[0].title,'当场');
 assert.equal(calls.length,2);
 assert.ok(calls.every(c=>c.options.method==='GET'));
});
test('历史封面使用平台原图和ID，直接更新而不下载或上传',async()=>{
 const api=mock({'GetCoverHistory':{cover_history:[{cover_id:122210826,cover_url:'https://i0.hdslb.com/bfs/live/a.jpg',score:43,use_status:0},{cover_id:122210827,cover_url:'https://i0.hdslb.com/bfs/live/b.jpg',score:51,use_status:1}]},'room/GetInfo':{room_id:645306,uid:4261481},'UpdatePreLiveInfo':{}});
 assert.deepEqual(await api.getCoverHistory(),[{id:'122210826',url:'https://i0.hdslb.com/bfs/live/a.jpg'},{id:'122210827',url:'https://i0.hdslb.com/bfs/live/b.jpg'}]);
 const historyRequest=new URL(calls[0].url);assert.equal(historyRequest.pathname,'/xlive/app-blink/v1/preLive/GetCoverHistory');assert.equal(historyRequest.searchParams.get('platform'),'web');assert.equal(historyRequest.searchParams.get('build'),'1');
 await api.setRoomInfo({coverUrl:'https://i0.hdslb.com/bfs/live/a.jpg'});
 assert.equal(calls.filter(c=>c.options.method==='POST').length,1);
 assert.equal(new URLSearchParams(calls.at(-1).options.body).get('cover'),'https://i0.hdslb.com/bfs/live/a.jpg');
});
test('整场不可投稿不抹掉已开放的片段投稿资格，失败回放不伪装可下载',async()=>{
 const api=mock({'AnchorGetReplayList':{can_upload:false,archive_flag:false,can_edit:1,pagination:{total:1},replay_info:[{replay_id:7,live_key:'747650821508421818',room_id:645306,start_time:100,end_time:200,live_info:{title:'标题'},video_info:{replay_status:-2,download_url:'not-a-url'},alarm_info:{message:'录像生成失败',is_ban_publish:false}}]},'GetUserRight':{is_replay_edit_open:true}});
 const page=await api.getReplays(1);assert.equal(page.items[0].liveKey,'747650821508421818');assert.equal(page.items[0].canDownload,false);assert.equal(page.canPublish,true);assert.equal((await api.getReplayPublishOptions(page.items[0])).allowed,true);
});
test('完整分区保留父区及字符串ID',async()=>{const api=mock({'GetAreaListForLive':{area_v1_info:[{id:11,name:'知识',list:[{id:'376',name:'法律·心理',parent_id:'11'}]}]}});assert.deepEqual(await api.getAreas(),[{id:376,parentId:11,name:'法律·心理',parentName:'知识'}])});
test('开播只发送一次签名请求并解析RTMP，不自动绕过验证',async()=>{const api=mock({'room/GetInfo':{room_id:645306},'Room/startLive':{rtmp:{addr:'rtmp://host/live/',code:'?stream=secret'}}});assert.deepEqual(await api.startLive(376),{server:'rtmp://host/live/',key:'?stream=secret',protocol:'rtmp'});let body=new URLSearchParams(calls.at(-1).options.body);assert.equal(body.get('platform'),'pc_link');assert.match(body.get('sign'),/^[a-f0-9]{32}$/);assert.equal(body.get('area_v2'),'376')});
test('完整rtmp字段优先于不完整protocols条目',async()=>{
 const api=mock({'room/GetInfo':{room_id:645306},'Room/startLive':{rtmp:{addr:'rtmp://host/live/',code:'?stream=secret'},protocols:[{protocol:'rtmp'},{protocol:'srt',addr:'srt://host',code:'other'}]}});
 assert.deepEqual(await api.startLive(376),{server:'rtmp://host/live/',key:'?stream=secret',protocol:'rtmp'});
 assert.equal(calls.filter(c=>c.url.includes('startLive')).length,1);
});
test('rtmp缺少地址时从protocols选择第一条完整RTMP',async()=>{
 const api=mock({'room/GetInfo':{room_id:645306},'Room/startLive':{rtmp:{addr:'',code:''},protocols:[{protocol:'rtmp',addr:'rtmp://empty'},{protocol:'rtmp',addr:'rtmp://valid/live/',code:'valid-key'}]}});
 assert.deepEqual(await api.startLive(376),{server:'rtmp://valid/live/',key:'valid-key',protocol:'rtmp'});
});
test('平台验证链接保留在错误中，禁止自动重发开播',async()=>{
 const api=mock({'room/GetInfo':{room_id:645306}});const original=globalThis.__liveControlFetch;
 globalThis.__liveControlFetch=async(url,options)=>{if(!url.includes('startLive'))return original(url,options);calls.push({url,options});return {ok:true,json:async()=>({code:60024,message:'请验证',data:{face_auth_url:'https://live.bilibili.com/verify',qr:'verification-image'}})}};
 await assert.rejects(api.startLive(376),error=>error.code===60024&&error.verificationUrl==='https://live.bilibili.com/verify'&&error.qrCode==='verification-image');assert.equal(calls.filter(c=>c.url.includes('startLive')).length,1);
});
test('未开放片段权限时拒绝投稿且不发送投稿请求',async()=>{
 const api=mock({'AnchorGetReplayList':{can_edit:1,replay_info:[{replay_id:7,live_key:'key',start_time:100,end_time:200,video_info:{replay_status:10}}]},'GetUserRight':{is_replay_edit_open:false}});
 await api.getReplays(1);await assert.rejects(api.publishReplay({liveKey:'key',title:'片段',startTime:100,endTime:150,description:'',tags:[]}),/未开放/);assert.equal(calls.some(c=>c.url.includes('AnchorPublishVideoSlice')),false);
});
test('合成下载轮询先查任务，完成才取真实下载链接',async()=>{
 const responses={'AnchorGetReplayList':{can_edit:1,replay_info:[{replay_id:7,live_key:'key',start_time:100,end_time:200,video_info:{replay_status:10}}]},'GetUserRight':{is_replay_edit_open:true},'AnchorVideoDownload':{record:{status:8}},'GetAnchorVideoUidRecord':{list:[{record_id:7,status:8,current_time:15,merge_time:10,estimated_time:20}]}};
 const api=mock(responses);await api.getReplays(1);assert.equal((await api.prepareReplayDownload('key')).status,'pending');assert.equal((await api.prepareReplayDownload('key')).progress,50);assert.equal(calls.filter(c=>c.url.includes('AnchorVideoDownload')).length,1);
 responses.GetAnchorVideoUidRecord={list:[{record_id:7,status:10}]};responses.AnchorVideoDownload={record:{status:10},download_url_list:['https://example.test/replay.mp4']};assert.deepEqual(await api.prepareReplayDownload('key'),{status:'ready',url:'https://example.test/replay.mp4'});
});
test('API错误随界面语言变化，平台中文错误不泄漏到英文和日文',async()=>{
 const api=mock({});
 try {
  for(const language of ['en','ja','zh-Hant']){
   setUiLanguage(language);
   await assert.rejects(api.prepareReplayDownload('missing'),error=>error.message===ac('refreshReplays'));
   globalThis.__liveControlFetch=async()=>({ok:true,json:async()=>({code:60024,message:'中文平台错误',data:{face_auth_url:'https://live.bilibili.com/verify'}})});
   await assert.rejects(api.startLive(376),error=>error.message===ac('verification')&&error.verificationUrl==='https://live.bilibili.com/verify');
  }
 }finally{setUiLanguage('zh-CN')}
});

test('平台返回多个下载分段时保留完整顺序，不改为失败',async()=>{
 const responses={'AnchorGetReplayList':{can_edit:1,replay_info:[{replay_id:7,live_key:'key',start_time:100,end_time:200,video_info:{replay_status:10}}]},'GetUserRight':{is_replay_edit_open:true},'AnchorVideoDownload':{record:{status:10},download_url_list:['https://example.test/part1.mp4','https://example.test/part2.mp4']}};
 const api=mock(responses);await api.getReplays(1);assert.deepEqual(await api.prepareReplayDownload('key'),{status:'ready',urls:['https://example.test/part1.mp4','https://example.test/part2.mp4']});
});

test('整场投稿使用独立权限和原回放编号，不借用片段接口',async()=>{
 const responses={'AnchorGetReplayList':{archive_flag:true,can_edit:0,replay_info:[{replay_id:7,live_key:'whole-key',start_time:100,end_time:200,video_info:{replay_status:30},alarm_info:{}}]},'GetUserRight':{is_replay_edit_open:false},'AnchorVideoPublish':{record:{status:8}}};
 const api=mock(responses),page=await api.getReplays(1);assert.equal(page.items[0].canPublishWhole,true);assert.equal(page.items[0].canPublish,false);
 assert.equal(await api.publishWholeReplay(page.items[0]),'preparing');const call=calls.find(c=>c.url.includes('AnchorVideoPublish'));const body=new URLSearchParams(call.options.body);assert.equal(body.get('record_id'),'7');assert.equal(body.get('live_key'),'whole-key');assert.equal(body.get('dynamic'),'0');assert.equal(calls.some(c=>c.url.includes('AnchorPublishVideoSlice')),false);
 await api.publishWholeReplay(page.items[0],true);assert.equal(new URLSearchParams(calls.at(-1).options.body).get('dynamic'),'1');
 responses.AnchorGetReplayList.archive_flag=false;await assert.rejects(api.publishWholeReplay(page.items[0]),/整场/);
});

test('整场已投稿或审核禁止时不再次发送，片段权限保持独立',async()=>{
 const responses={'AnchorGetReplayList':{archive_flag:true,can_edit:1,replay_info:[{replay_id:7,live_key:'whole-key',start_time:100,end_time:200,video_info:{replay_status:10},alarm_info:{}}]},'GetUserRight':{is_replay_edit_open:true}};
 const api=mock(responses);let page=await api.getReplays(1);assert.equal(page.items[0].canPublishWhole,false);assert.match(page.items[0].wholePublishReason,/已投稿/);assert.equal(page.items[0].canPublish,true);await assert.rejects(api.publishWholeReplay(page.items[0]),/已投稿/);assert.equal(calls.some(c=>c.url.includes('AnchorVideoPublish')),false);
 responses.AnchorGetReplayList.replay_info[0].video_info.replay_status=30;responses.AnchorGetReplayList.replay_info[0].video_info.is_archive=3;page=await api.getReplays(1);assert.equal(page.items[0].canPublishWhole,false);await assert.rejects(api.publishWholeReplay(page.items[0]),/整场/);
 responses.AnchorGetReplayList.replay_info[0].video_info.replay_status=30;responses.AnchorGetReplayList.replay_info[0].alarm_info.is_ban_publish=true;page=await api.getReplays(1);assert.equal(page.items[0].canPublishWhole,false);assert.equal(page.items[0].canPublish,false);
});

test('HTTP失败记录实际状态码并关联请求，不带地址和凭据',async()=>{
 diagnosticRecords=[];globalThis.__liveControlFetch=async()=>({ok:false,status:403});
 const api=createLiveControlApi({mid:'1',cookie:'SESSDATA=private;bili_jct=private'});
 await assert.rejects(api.getAreas());const end=diagnosticRecords.at(-1);assert.equal(end[2],'failure');assert.equal(end[3].httpStatus,403);assert.equal(end[3].requestId,diagnosticRecords[0][3].requestId);assert.ok(!JSON.stringify(diagnosticRecords).includes('private'));
});

test('multi-cover retains permission, identity and independent audit state',async()=>{
 const api=mock({'GetInfo':{room_id:645306,uid:4261481},'PreLive':{title:'标题',cover:{url:'https://i0.hdslb.com/main.jpg',auditStatus:1},audit_info:{audit_title_status:1,audit_title_reason:'审核中'},multi_cover:{has_permission:true,tips:'平台说明',covers:[{cover_id:78,url:'https://i0.hdslb.com/extra.jpg',audit_status:0,audit_reason:'待审核'}]}},'getRoomNews':{content:''}});
 const room=await api.getRoom();assert.equal(room.multiCover.hasPermission,true);assert.deepEqual(room.multiCover.covers,[{id:'78',url:'https://i0.hdslb.com/extra.jpg',status:0,reason:'待审核'}]);assert.equal(room.titleAuditStatus,0);
})
test('extra cover writes use dedicated endpoints and require returned cover ID',async()=>{
 const responses={'GetInfo':{room_id:645306,uid:4261481},'AddMultiCover':{cover_id:79},'ReplaceMultiCover':{cover_id:78},'DeleteMultiCover':{}};const api=mock(responses);
 await api.setMultiCover('https://i0.hdslb.com/extra.jpg');assert.match(calls.at(-1).url,/AddMultiCover/);assert.equal(new URLSearchParams(calls.at(-1).options.body).get('cover_url'),'https://i0.hdslb.com/extra.jpg');
 await api.setMultiCover('https://i0.hdslb.com/new.jpg','78');assert.match(calls.at(-1).url,/ReplaceMultiCover/);assert.equal(new URLSearchParams(calls.at(-1).options.body).get('cover_id'),'78');assert(!calls.some(c=>c.url.includes('UpdatePreLiveInfo')));responses.AddMultiCover={};await assert.rejects(api.setMultiCover('https://i0.hdslb.com/extra.jpg'));
})
test('room management reads separate lists with platform pagination and limits',async()=>{
 const api=mock({'GetInfo':{room_id:645306,uid:4261481},'get_by_anchor':{data:[{uid:7,uname:'房管',admin_level:2}],page:{total_page:3,total_count:23}},'GetSilentUserList':{data:[{tuid:8,tname:'观众',block_end_time:'2030-01-01',type:1}],total_page:2},'GetBlackList':{data:[{uid:9,name:'黑名单'}],total:11,pn:1,ps:10},'GetShieldKeywordList':{keyword_list:[{keyword:'测试'}],max_limit:20}});
 const admins=await api.getRoomManagement('admins',2);assert.equal(admins.items[0].uid,'7');assert.equal(admins.items[0].adminLevel,2);assert.equal(admins.pages,3);
 const muted=await api.getRoomManagement('muted',2);assert.equal(muted.items[0].uid,'8');assert.equal(new URLSearchParams(calls.at(-1).options.body).get('ps'),'2');
 const blocked=await api.getRoomManagement('blocked',1);assert.equal(blocked.pages,2);assert.equal(blocked.items[0].uid,'9');const keywords=await api.getRoomManagement('keywords',1);assert.equal(keywords.limit,20);assert.equal(keywords.items[0].keyword,'测试');
})

test('moderation writes keep mute, blacklist, moderator and keyword operations distinct',async()=>{
 const api=mock({'GetInfo':{room_id:645306,uid:4261481},'appoint':{},'dismiss':{},'AddSilentUser':{},'DelSilentUser':{},'AddBlack':{},'DelBlack':{},'AddShieldKeyword':{},'DelShieldKeyword':{}});
 const change={roomId:645306,uid:'77',action:'add'};await api.changeRoomManagement({...change,kind:'admins'});assert.equal(new URLSearchParams(calls.at(-1).options.body).get('admin'),'77');
 await api.changeRoomManagement({...change,kind:'muted',hours:0});let form=new URLSearchParams(calls.at(-1).options.body);assert.equal(form.get('type'),'2');assert.equal(form.get('hour'),'0');
 await api.changeRoomManagement({...change,kind:'muted',hours:24});form=new URLSearchParams(calls.at(-1).options.body);assert.equal(form.get('type'),'1');assert.equal(form.get('hour'),'24');
 await api.changeRoomManagement({...change,kind:'blocked'});assert.match(calls.at(-1).url,/xbanned\/banned\/AddBlack/);form=new URLSearchParams(calls.at(-1).options.body);assert.equal(form.get('anchor_id'),'4261481');assert.equal(form.get('tuid'),'77');
 for(const kind of ['admins','muted','blocked'])await api.changeRoomManagement({...change,kind,action:'remove'});
 await api.changeRoomManagement({roomId:645306,kind:'keywords',action:'replace',keyword:'新词',previousKeyword:'原词'});assert.match(calls.at(-2).url,/AddShieldKeyword/);assert.match(calls.at(-1).url,/DelShieldKeyword/);
 const before=calls.length;await assert.rejects(api.changeRoomManagement({...change,roomId:999,kind:'blocked'}));await assert.rejects(api.changeRoomManagement({...change,uid:'4261481',kind:'admins'}));await assert.rejects(api.changeRoomManagement({roomId:645306,kind:'keywords',action:'add',keyword:' '}));assert.equal(calls.length,before);
})
test('platform submission state is not inferred from a successful local click',async()=>{
 const responses={'AnchorGetReplayList':{replay_info:[{replay_id:1,live_key:'one',video_info:{replay_status:8,is_archive:1}},{replay_id:2,live_key:'two',video_info:{replay_status:10,is_archive:2}},{replay_id:3,live_key:'three',video_info:{replay_status:30,is_archive:3},alarm_info:{message:'投稿失败原因'}},{replay_id:4,live_key:'four',video_info:{replay_status:99}}]},'GetUserRight':{}};const api=mock(responses),page=await api.getReplays(1);assert.deepEqual(page.items.map(r=>r.publishStatus),['processing','submitted','failed',undefined]);assert.equal(page.items[0].recordStatus,'processing');assert.equal(page.items[3].recordStatus,'unknown');assert.equal(page.items[2].publishReason,'投稿失败原因');
})

test('slice submission status comes from the separate platform list',async()=>{const api=mock({'AnchorGetVideoSliceList':{total:4,list:[{id:1,av_title:'处理',av_status:1},{id:2,av_title:'提交',av_status:2},{id:3,av_title:'失败',av_status:3,alert_tag_message:'平台原因'},{id:4,av_status:99}]}});const page=await api.getSubmissions(2);assert.deepEqual(page.items.map(v=>v.status),['processing','submitted','failed','unknown']);assert.equal(page.items[2].reason,'平台原因');assert.match(calls[0].url,/page=2/)});
test('title review and cover review use their own platform status codes',async()=>{const responses={'GetInfo':{room_id:645306,uid:4261481,lock_status_v2:1,lock_reason:'平台原因',lock_time:'2030-01-01'},'PreLive':{cover:{url:'x',auditStatus:0},audit_info:{audit_title_status:3,audit_title_reason:'标题原因'}},'getRoomNews':{content:''}};const api=mock(responses);let room=await api.getRoom();assert.equal(room.coverStatus,0);assert.equal(room.titleAuditStatus,-1);assert.equal(room.titleAuditReason,'标题原因');assert.equal(room.restriction.reason,'平台原因');responses.PreLive.audit_info.audit_title_status=2;room=await api.getRoom();assert.equal(room.titleAuditStatus,1)});

test('an in-progress whole submission cannot be submitted again',async()=>{const api=mock({'AnchorGetReplayList':{archive_flag:true,replay_info:[{replay_id:1,live_key:'pending',start_time:1,end_time:100,video_info:{replay_status:30,is_archive:1}}]},'GetUserRight':{}});const page=await api.getReplays(1);assert.equal(page.items[0].publishStatus,'processing');assert.equal(page.items[0].canPublishWhole,false);await assert.rejects(api.publishWholeReplay(page.items[0]));assert(!calls.some(x=>x.url.endsWith('/AnchorVideoPublish')))});

test('blocked keywords are one complete list regardless of count',async()=>{
 const api=mock({'room/GetInfo':{room_id:645306},'GetShieldKeywordList':{keyword_list:Array.from({length:25},(_,i)=>({keyword:'word'+i})),max_limit:1000}});
 const result=await api.getRoomManagement('keywords');assert.equal(result.pages,1);assert.equal(result.items.length,25);
});

test('global mute reads the platform state and sends distinct room-wide actions',async()=>{
 const api=mock({'room/GetInfo':{room_id:645306},'GetRoomSilent':{type:'wealth',level:20,minute:0,second:-1},'RoomSilent':{}});
 assert.deepEqual(await api.getGlobalMute(),{roomId:645306,type:'wealth',level:20,minute:0,seconds:-1});
 await api.setGlobalMute({roomId:645306,type:'wealth',level:20,minute:0});let body=new URLSearchParams(calls.at(-1).options.body);assert.equal(body.get('type'),'wealth');assert.equal(body.get('level'),'20');assert.equal(body.get('minute'),'0');
 await api.setGlobalMute({roomId:645306,type:'off',level:1,minute:0});body=new URLSearchParams(calls.at(-1).options.body);assert.equal(body.get('type'),'off');
 await assert.rejects(()=>api.setGlobalMute({roomId:9,type:'all',level:1,minute:0}));
});

test('黑名单查询携带主播身份参数',async()=>{const api=mock({'GetInfo':{room_id:645306,uid:4261481},'GetBlackList':{data:[]}});await api.getRoomManagement('blocked');const url=new URL(calls.at(-1).url);assert.equal(url.searchParams.get('anchor_id'),'4261481')});


test('封面上传记录最终校验失败且不泄漏图片和文件名',async()=>{
 diagnosticRecords=[];const api=mock({'web/image':{}});
 await assert.rejects(api.uploadCover([1,2,3],'image/jpeg','private-cover.jpg'));
 const records=diagnosticRecords.filter(r=>r[1]==='cover-upload');
 assert.deepEqual(records.map(r=>r[2]),['started','failure']);
 assert.equal(records[0][3].requestId,records[1][3].requestId);
 assert.equal(JSON.stringify(records).includes('private-cover'),false);
});

test('管理请求沿用已确认房间并携带操作和事件关联',async()=>{
 diagnosticRecords=[];mock({'AddBlack':{}});
 const api=createLiveControlApi({mid:'4261481',cookie:'bili_jct=private-csrf'},{requestId:'operation-17',eventId:'event-17',roomId:645306});
 await api.changeRoomManagement({roomId:645306,kind:'blocked',action:'add',uid:'77'});
 assert.equal(calls.length,1);
 const records=diagnosticRecords.filter(r=>r[1]==='AddBlack');assert.deepEqual(records.map(r=>r[2]),['started','success']);
 assert(records.every(r=>r[3].roomId===645306&&r[3].batchId==='operation-17'&&r[3].eventId==='event-17'));
 assert(!JSON.stringify(records).includes('private-csrf'));
});

test('关联操作使用同一API缓存，后续房间刷新和回放请求保留父编号',async()=>{
 diagnosticRecords=[];const api=mock({'room/GetInfo':{room_id:645306,uid:4261481},'PreLive':{},'getRoomNews':{},'AnchorGetReplayList':{replay_info:[{replay_id:7,live_key:'same',room_id:645306,start_time:1,end_time:2,video_info:{replay_status:2}}]},'GetUserRight':{is_replay_edit_open:true},'AnchorVideoDownload':{record:{status:-1}}});
 const scoped=api.withDiagnostics({requestId:'parent-operation',eventId:'same-event'});await scoped.getRoom();await scoped.getReplays(1);
 assert(diagnosticRecords.every(r=>r[3].batchId==='parent-operation'&&r[3].eventId==='same-event'));
 // The replay fetched in the scoped operation remains available to the original API.
 const before=calls.length;assert.equal((await api.prepareReplayDownload('same')).status,'failed');assert.equal(calls.length,before+1);
});

test('两种开播验证响应均识别备用字段，不把验证凭据写入诊断',async()=>{
 for(const code of [60024,0]){
  const api=mock({'room/GetInfo':{room_id:645306}});
  const original=globalThis.__liveControlFetch;
  const link='https://live.bilibili.com/verify?key=private-test';
  let attempts=0;
  globalThis.__liveControlFetch=async(url,options)=>{
   if(!url.includes('startLive'))return original(url,options);
   attempts++;
   return {ok:true,json:async()=>({code,data:{need_face_auth:1,qr:' ',qrcode:'private-qr',link}})};
  };
  await assert.rejects(api.startLive(376),e=>e.code===60024&&e.verificationUrl===link&&e.qrCode==='private-qr');
  assert.equal(attempts,1);
  assert.doesNotMatch(JSON.stringify(diagnosticRecords),/private-test|private-qr/);
 }
});

test('60043 仅在开播时使用登录账号生成验证二维码，保留平台入口',async()=>{
 const api=mock({'room/GetInfo':{room_id:645306}});
 const original=globalThis.__liveControlFetch;
 let data=null,code=60043;
 diagnosticRecords=[];
 globalThis.__liveControlFetch=async(url,options)=>url.includes('room/GetInfo')?original(url,options)
   :{ok:true,json:async()=>({code,data})};
 const expected='https://www.bilibili.com/blackboard/live/face-auth-middle.html?source_event=400&mid=4261481';
 await assert.rejects(api.startLive(376),e=>e.code===60043&&e.qrCode===expected&&e.message===ac('verification'));
 await assert.rejects(api.stopLive(),e=>!e.qrCode);
 const invalid=createLiveControlApi({mid:'0',cookie:'bili_jct=test'});
 await assert.rejects(invalid.startLive(376),e=>e.code===60043&&!e.qrCode);
 data={face_auth_url:'https://live.bilibili.com/verify'};
 await assert.rejects(api.startLive(376),e=>e.qrCode===data.face_auth_url);
 data={qr:'platform-qr',...data};code='60043';
 await assert.rejects(api.startLive(376),e=>e.code===60043&&e.qrCode===data.qr);
 code=60024;data=null;
 await assert.rejects(api.startLive(376),e=>e.code===60024&&!e.qrCode);
 assert.doesNotMatch(JSON.stringify(diagnosticRecords),/face-auth-middle|platform-qr|4261481/);
});
