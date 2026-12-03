import {createDefaultDebugLibrary,loadDebugLibrary} from '../src/debug/debugLibrary.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveDebugContent,formatDebugContentTemplate,parseDebugContentTemplate} from '../src/debug/debugContent.ts';
import {completeDebugEventData} from '../src/debug/debugEventDefaults.ts';
import {createDebugEventConfig} from '../src/debug/debugModel.ts';
import {validateDebugEvent} from '../src/debug/debugRunValidation.ts';
const sets=()=>[{id:'a',name:'称呼',weight:100,order:'random',messages:['你好','晚上好'],translations:['hello','evening']},{id:'b',name:'对象',weight:100,order:'random',messages:['主播','大家'],translations:['host','all']}];
const ref=(id,name)=>({kind:'set',setId:id,name});
const text=value=>({kind:'text',text:value});
test('旧组合转换为原顺序引用，正文、SC译文、随机次数和顺序游标不变',()=>{
 for(const order of ['random','sequential']){
  const old={contentMode:'compose',contentSets:sets().map(s=>({...s,order}))};
  const next=completeDebugEventData('sc',old);
  assert.deepEqual(next.contentTemplate,[ref('a','称呼'),ref('b','对象')]);assert.equal(old.contentTemplate,undefined);
  const a=new Map(),b=new Map();
  for(let i=0;i<4;i++){
   const tape=[i&1?.9:0,i&2?.9:0];let left=0,right=0;
   const result=resolveDebugContent(next,'e',a,()=>tape[left++]);
   assert.deepEqual(result,resolveDebugContent(old,'e',b,()=>tape[right++]));assert.equal(left,right);
   assert.deepEqual(result,order==='random'?{text:(i&1?'晚上好':'你好')+(i&2?'大家':'主播'),translation:(i&1?'evening':'hello')+(i&2?'all':'host')}:{text:i%2?'晚上好大家':'你好主播',translation:i%2?'eveningall':'hellohost'});
  }
 }
});
test('模板按引用顺序拼接标点，重复引用复用一次抽取，未引用集合不参与',()=>{
 const d={contentMode:'compose',contentSets:[...sets(),{id:'unused',name:'未用',messages:[],weight:100,order:'random'}],contentTemplate:[text('【'),ref('b','对象'),text('】/'),ref('a','称呼'),text('/'),ref('b','对象')]};
 let draws=0;const result=resolveDebugContent(d,'e',new Map(),()=>draws++?.9:0);
 assert.deepEqual(result,{text:'【主播】/晚上好/主播',translation:'【host】/evening/host'});assert.equal(draws,2);
 assert.deepEqual(validateDebugEvent({...createDebugEventConfig('chat','模板'),data:d}),[]);
});
test('内容集改名不影响绑定，删除引用集明确阻止，模板空白也不能发送',()=>{
 const d={contentMode:'compose',contentSets:sets().map(s=>({...s,name:s.name+'新'})),contentTemplate:[ref('b','对象')]};
 assert.equal(resolveDebugContent(d,'e',new Map(),()=>0).text,'主播');
 const event={...createDebugEventConfig('chat','模板'),data:{...d,contentSets:d.contentSets.filter(s=>s.id!=='b')}};
 assert.equal(validateDebugEvent(event)[0]?.key,'debugPanel.templateMissingSet');
 assert.equal(validateDebugEvent({...event,data:{...d,contentTemplate:[text('  ')]}})[0]?.key,'debugPanel.issue.contentRequired');
});

test('模板编辑支持插入、标点和重复引用，名字重复仍分别绑定，候选中的括号不递归展开',()=>{
 const data={contentMode:'compose',contentSets:sets().map(s=>({...s,name:'同名'}))};
 const formatted=formatDebugContentTemplate(data);assert.equal(formatted,'{同名}{同名 (2)}');
 data.contentTemplate=parseDebugContentTemplate('【{同名 (2)}】{同名}/{同名 (2)}',data);
 assert.deepEqual(data.contentTemplate.filter(p=>p.kind==='set').map(p=>p.setId),['b','a','b']);
 assert.equal(formatDebugContentTemplate(data),'【{同名 (2)}】{同名}/{同名 (2)}');
 data.contentSets[1].messages=['{同名}'];assert.equal(resolveDebugContent(data,'e',new Map(),()=>0).text,'【{同名}】你好/{同名}');
 data.contentTemplate=parseDebugContentTemplate('{不存在}',data);assert.equal(validateDebugEvent({...createDebugEventConfig('chat','缺失'),data})[0]?.params.name,'不存在');
});
test('随机内容集忽略模板，纯文本模板不自动生成SC译文',()=>{
 const data={contentMode:'sets',contentSets:sets(),contentTemplate:[text('固定文本')]};
 assert.equal(resolveDebugContent(data,'e',new Map(),()=>0).text,'你好');
 assert.deepEqual(resolveDebugContent({...data,contentMode:'compose'},'e',new Map(),()=>0),{text:'固定文本'});
});

test('删除重名集合后只改标点仍保留失效引用，不改绑到剩余集合',()=>{
 const original={contentMode:'compose',contentSets:sets().map(s=>({...s,name:'同名'})),contentTemplate:[ref('a','同名'),ref('b','同名')]};
 const data={...original,contentSets:original.contentSets.filter(s=>s.id!=='a')};
 const edited={...data,contentTemplate:parseDebugContentTemplate(formatDebugContentTemplate(data)+'！',data)};
 assert.deepEqual(edited.contentTemplate.filter(p=>p.kind==='set').map(p=>p.setId),['a','b']);
 assert.equal(validateDebugEvent({...createDebugEventConfig('chat','缺失'),data:edited})[0]?.key,'debugPanel.templateMissingSet');
});

test('读取已保存的旧组合会持久化模板，保留配置与发送安排，重复读取不再改写',()=>{
 const library=createDefaultDebugLibrary(),config=library.configs[0],event=config.events[0];event.data={contentMode:'compose',contentSets:sets()};
 const data=new Map([['bb-colive-debug-configs',JSON.stringify({items:library.configs,selectedId:config.id})],['bb-colive-debug-presets',JSON.stringify({items:library.presets,selectedId:library.selectedPresetId})]]);
 let writes=0;const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>{writes++;data.set(key,value)}};
 const first=loadDebugLibrary(storage),converted=first.configs.find(c=>c.id===config.id).events.find(e=>e.id===event.id);
 assert.deepEqual(converted.data.contentTemplate,[ref('a','称呼'),ref('b','对象')]);assert.deepEqual(converted.data.contentSets,event.data.contentSets);assert.deepEqual(first.configs[0].groups,config.groups);assert.deepEqual(first.presets,library.presets);assert.equal(writes,2);
 loadDebugLibrary(storage);assert.equal(writes,2);
});
