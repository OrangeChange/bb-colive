import '../../src/App.css';
import '../../src/shadcn.css';
import '../../src/components/themeWorkspace.css';
import '../../src/liveControl/ui/liveControl.css';
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {setUiLanguage} from '../../src/i18n';
import {RoomManagementSection} from '../../src/liveControl/ui/RoomManagementSection';
import {EventContextMenu} from '../../src/components/EventContextMenu';
import {useLiveControlStore} from '../../src/liveControl/controller';
import {useSession} from '../../src/stores/session';
import {getNativeEventSample} from './nativeEventSamples';
const calls:any[]=[],writes:any[]=[];let failNext=false;let globalMute={roomId:645306,type:'off',level:1,minute:0,seconds:0};
const list={admins:Array.from({length:15},(_,i)=>({uid:String(77+i),name:'观众'+i,adminLevel:1})),muted:[{uid:'79',name:'禁言观众',expires:'2030-01-01 12:00',operator:'主播'}],blocked:[{uid:'80',name:'黑名单观众'}],keywords:Array.from({length:15},(_,i)=>({name:'屏蔽词'+i,keyword:'屏蔽词'+i}))};
useSession.setState({session:{mid:'4261481',cookie:'fixture'} as any});
useLiveControlStore.setState({room:{roomId:645306,uid:'4261481'} as any,loadGlobalMute:async()=>globalMute as any,changeGlobalMute:async c=>{writes.push({...c,global:true});globalMute={...c,seconds:c.type==='off'?0:-1};return true},loadManagement:async(kind,page=1)=>{calls.push({kind,page});await new Promise(r=>setTimeout(r,10));if(failNext&&page===2){failNext=false;throw Error('列表加载失败')}const rows=list[kind];return{roomId:645306,kind,page,pages:kind==='keywords'?1:Math.max(1,Math.ceil(rows.length/10)),items:kind==='keywords'?rows:rows.slice((page-1)*10,page*10),total:rows.length}},changeManagement:async c=>{writes.push(c);if(c.kind==='keywords'){if(c.action==='replace')list.keywords=list.keywords.map(x=>x.keyword===c.previousKeyword?{name:c.keyword!,keyword:c.keyword!}:x);else if(c.action==='remove')list.keywords=list.keywords.filter(x=>x.keyword!==c.keyword);else list.keywords.push({name:c.keyword!,keyword:c.keyword!})}else if(c.action==='remove')list[c.kind]=list[c.kind].filter(x=>x.uid!==c.uid) as any;return true}});
function Fixture(){const [mode,setMode]=useState('list');(window as any).managementFixture={calls,writes,setMode,setUiLanguage,failNext:()=>failNext=true};const ev={...getNativeEventSample('text'),id:mode==='debug'?'debug-fixture':'fixture',roomId:mode==='foreign'?2:645306,user:{uid:mode==='self'?'4261481':mode==='blocked'?'80':'77',uname:'测试观众'}};return <><button onClick={()=>setMode('list')}>名单</button><button onClick={()=>setMode('menu')}>菜单</button><div className="lc-panel" style={{width:'100%',maxWidth:900}}>{mode==='list'?<div className="lc-content" data-radix-scroll-area-viewport style={{height:420,flex:'none',overflow:'auto'}}><div className="lc-page"><RoomManagementSection active/></div></div>:<div className="event-row-with-menu" style={{height:500}}><EventContextMenu event={ev} scope={mode==='review'?'review':'live'} shortcutActions={[]} handlers={{regionKey:'fixture',onSpeakEvent(){},isFavorite:()=>false,onToggleFavorite(){},onOpenUser(){},onReplyUser(){}}}/></div>}</div></>}
createRoot(document.getElementById('root')!).render(<Fixture/>);
