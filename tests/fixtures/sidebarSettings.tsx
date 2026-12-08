import {Sidebar} from '../../src/components/Sidebar';
import type {SettingsOpenRequest,SettingsSectionId} from '../../src/components/settingsNavigation';
import {setUiLanguage} from '../../src/i18n';
import {useVoiceSettings} from '../../src/voice/voiceSettings';
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {mockIPC,mockWindows} from '@tauri-apps/api/mocks';
import {SettingsPanel} from '../../src/components/SettingsPanel.tsx';
import {createDefaultSceneSettings} from '../../src/components/sceneSettings.ts';
import {RoomInsightsProvider} from '../../src/hooks/useRoomInsights.tsx';
import {useGeneralSettings} from '../../src/generalSettings.ts';
import '../../src/shadcn.css';
mockWindows('main');mockIPC(async command=>command==='plugin:store|load'?1:command==='plugin:store|get'?[null,false]:command==='plugin:app|version'?'1.6.0':null,{shouldMockEvents:true});
useGeneralSettings.getState().setUiScale(1);
const changes:number[]=[];
useGeneralSettings.subscribe((state,previous)=>{if(state.uiScale!==previous.uiScale)changes.push(state.uiScale)});
Object.assign(window,{uiScaleTest:{store:useGeneralSettings,changes}});
const noop=()=>{};
const requests:any[]=[],clicks:any[]=[];
function App(){const[scene,setScene]=useState(createDefaultSceneSettings),[request,setRequest]=useState<SettingsOpenRequest|null>(null);const open=(sectionId:SettingsSectionId)=>{requests.push(sectionId);setRequest({requestId:requests.length,sectionId})};Object.assign(window,{sidebarSettingsTest:{requests,clicks,setUiLanguage,voice:useVoiceSettings,open}});return <RoomInsightsProvider><div style={{display:'flex',width:'100%',height:850}}><Sidebar onSelectMainView={value=>clicks.push(value)} onOpenSettings={open} onToggleDisplay={()=>clicks.push('display')} onToggleGift={()=>clicks.push('gift')}/><div style={{position:'relative',height:850,width:540,minWidth:0}}><SettingsPanel request={request} sceneSettings={scene} setSceneSettings={setScene}
 displayOpen={false} displayLocked={false} giftOpen={false} giftLocked={false}
 onToggleDisplay={noop} onToggleDisplayLock={noop} onToggleGift={noop} onToggleGiftLock={noop}
 onResetWindowLayout={noop} onResetDisplayWindowLayout={noop} onResetGiftWindowLayout={noop} onResetAllWindowLayout={noop}
 diagnosticStatus={null} diagnosticMarkers={[]} onMarkDiagnosticIssue={noop} onExportDiagnosticBundle={noop}
 onDiagnosticExportStateChange={noop} onOpenDiagnosticDirectory={noop}/></div></div></RoomInsightsProvider>}
createRoot(document.getElementById('root')!).render(<App/>);
