import {createRoot} from 'react-dom/client';
import {useRef,useState} from 'react';
import {EventContextMenu} from '../../src/components/EventContextMenu';
import type {EventShortcutAction} from '../../src/events/eventInteractionPolicy';
import '../../src/shadcn.css';
function App(){
 const area=useRef<HTMLDivElement>(null),[state,setState]=useState({actions:['translate','copy','context'] as EventShortcutAction[],scope:'live' as 'live'|'review',user:true,text:true,context:true,profile:true});
 Object.assign(window,{setShortcutCase:setState});
 const record=(action:string)=>((window as any).shortcutCalls??=[]).push(action);
 const event={id:'example',roomId:1,type:0,ts:Date.now(),text:state.text?'测试正文':'',...(state.user?{user:{uid:1,uname:'测试观众',guardLevel:0,wealthLevel:0}}:{})};
 return <div ref={area} className="event-area" style={{width:600,height:400,padding:20}}><div className="event-row-with-menu" style={{position:'relative',width:500,height:80}}>{event.text}<EventContextMenu event={event} eventAreaRef={area} scope={state.scope} shortcutActions={state.actions} handlers={{regionKey:'example',onSpeakEvent:()=>record('speak'),isFavorite:()=>false,onToggleFavorite:()=>record('favorite'),...(state.context?{onViewContext:()=>record('context')} :{}),...(state.profile?{onOpenUser:()=>record('profile')} :{})}}/></div></div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
