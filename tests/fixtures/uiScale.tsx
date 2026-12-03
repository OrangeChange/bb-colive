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
function App(){const[scene,setScene]=useState(createDefaultSceneSettings);return <RoomInsightsProvider><div style={{width:420,height:850}}><SettingsPanel sceneSettings={scene} setSceneSettings={setScene}
 displayOpen={false} displayLocked={false} giftOpen={false} giftLocked={false}
 onToggleDisplay={noop} onToggleDisplayLock={noop} onToggleGift={noop} onToggleGiftLock={noop}
 onResetWindowLayout={noop} onResetDisplayWindowLayout={noop} onResetGiftWindowLayout={noop} onResetAllWindowLayout={noop}
 diagnosticStatus={null} diagnosticMarkers={[]} onMarkDiagnosticIssue={noop} onExportDiagnosticBundle={noop}
 onDiagnosticExportStateChange={noop} onOpenDiagnosticDirectory={noop}/></div></RoomInsightsProvider>}
createRoot(document.getElementById('root')!).render(<App/>);
