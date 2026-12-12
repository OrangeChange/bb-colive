import { useUiLanguage } from "../i18n/react.ts";
import { uiText } from "../i18n/index.ts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { emit, listen } from "@tauri-apps/api/event";
import type { NativeObsConfiguration } from "./nativeObsConfigurations.ts";
import type { ThemeDocument } from "../themes/themeTypes.ts";
import type { ObsWireState, ObsMessage } from "./obsProtocol.ts";
import type { StylePreviewDraft } from "../preview/stylePreviewState.ts";
import { EditorSamplePreview } from "../preview/EditorSamplePreview.tsx";
import { usePreviewCanvas } from "../preview/usePreviewCanvas.ts";
import { useStylePreviewPublisher } from "../preview/useStylePreviewPublisher.ts";
import { StylePreviewContent } from "../components/StylePreviewContent.tsx";
import { StylePreviewActions } from "../components/StylePreviewActions.tsx";
import { StylePreviewToolbar, type StylePreviewScheme, type StylePreviewMotion } from "../components/StylePreviewToolbar.tsx";
import { OBS_SAMPLE_KINDS } from "./obsSamples.ts";
import { SettingsChoiceControl } from "../components/SettingsChoiceControl";
import { ThemeNumberInput } from "../components/ThemeNumberInput";
import "./obs.css";

const landscape = { width: 1280, height: 720 };
const portrait = { width: 720, height: 1280 };
type CanvasSize = typeof landscape;
type Ratio = "16:9" | "9:16" | "custom";

function RealtimePreview({state,width,scheme,background,canvasSize}:{canvasSize?:CanvasSize;state:ObsWireState;width:number;scheme:StylePreviewScheme;background:string}) {
  useUiLanguage();
 const canvas=usePreviewCanvas(width,scheme,canvasSize);
 const shared=useMemo<StylePreviewDraft>(()=>({kind:'obs',content:state,previewBackground:background,...canvas.geometry,frame:{epoch:0,cursor:state.events.length}}),[state,background,canvas.geometry]);
 useStylePreviewPublisher(shared);
 return <div ref={canvas.ref} className="native-theme-preview"><StylePreviewContent state={{...shared,ownerId:'local',revision:0}} /></div>;
}
export function ObsManagementPreview({configuration,saved,displayScale,loadDocument,geometry,previewHeaderTarget}:{
 configuration:NativeObsConfiguration;saved?:NativeObsConfiguration;displayScale:number;
 loadDocument:(id:string)=>Promise<ThemeDocument>;
 geometry?:import('../components/nativePreviewGeometry.ts').NativePreviewGeometry|null;
 previewHeaderTarget?:HTMLElement|null;
}) {
  useUiLanguage();
 const [document,setDocument]=useState<ThemeDocument>();
 const [error,setError]=useState('');
 const [eventKinds,setEventKinds]=useState<string[]>([]);
 const kind=document?.mode==='native'?OBS_SAMPLE_KINDS[0]:'all';
 const displayAll=true;
 const [realtime,setRealtime]=useState(false);
 const [live,setLive]=useState<ObsWireState>();
 const [scheme,setScheme]=useState<StylePreviewScheme>('light');
 const [motion,setMotion]=useState<StylePreviewMotion>('static');
 const [width,setWidth]=useState(400);
 const [background,setBackground]=useState('transparent');
 const [playing,setPlaying]=useState(true);
 const [speed,setSpeed]=useState(1);
 const [restart,setRestart]=useState(0);
 const random = realtime ? live?.arrangement?.mode === "random" && (!live.snapshot.mode || live.snapshot.mode === "native")
   : document?.mode === "native" && configuration.arrangement?.mode === "random";
 const [ratio, setRatio] = useState<Ratio>("16:9");
 const [custom, setCustom] = useState(landscape);
 const [sampleTools, setSampleTools] = useState<HTMLDivElement | null>(null);
 const stage = useRef<HTMLDivElement>(null);
 const [scale, setScale] = useState(1);
 const size = !random ? undefined : ratio === "custom" ? custom : ratio === "16:9" ? landscape : portrait;
 useLayoutEffect(() => {
   if (!size) return;
   const node = stage.current!;
   const fit = () => setScale(Math.min(node.clientWidth / size.width, node.clientHeight / size.height));
   fit();
   const observer = new ResizeObserver(fit);
   observer.observe(node);
   return () => observer.disconnect();
 }, [size]);
 const options = OBS_SAMPLE_KINDS.map((value, index) => ({
   value, label: uiText(index ? "nativeThemeEditor.eventOptions" + (index + 1) : "obsManagementPreview.ObsManagementPreview.kind"),
 }));
 useEffect(()=>{let active=true;setDocument(undefined);setError('');void loadDocument(configuration.themeId).then(value=>{if(active)setDocument(value)}).catch(()=>{if(active)setError(uiText("obsManagementPreview.ObsManagementPreview"))});return()=>{active=false}},[configuration.themeId,loadDocument]);
 useEffect(()=>{
  if(!realtime||!saved)return;
  const clientId=`preview:${crypto.randomUUID()}`;let active=true;let stop:(()=>void)|undefined;
  void listen<{clientId:string;message:ObsMessage}>('obs:state',event=>{
   if(event.payload.clientId!==clientId)return;
   const message=event.payload.message;
   if(message.type==='state'){setLive(message);setError('')}
   else if(message.type==='status')setError(message.message);
  }).then(unlisten=>{if(!active){unlisten();return}stop=unlisten;void emit('obs:subscribe',{clientId,query:{room:saved.roomId,theme:saved.themeId,config:saved.id}})});
  return()=>{active=false;stop?.();void emit('obs:unsubscribe',clientId);setLive(undefined)};
 },[realtime,saved?.id,saved?.roomId,saved?.themeId]);
 const previewWidth=geometry?.width??width;
 return <div className="obs-management-preview">
  {previewHeaderTarget&&createPortal(<StylePreviewActions realtime={realtime} onRealtimeChange={()=>setRealtime(value=>!value)} realtimeDisabled={!saved}/>,previewHeaderTarget)}
  <StylePreviewToolbar
   eventValues={eventKinds} eventDisabled={realtime} eventOptions={options} onEventsChange={setEventKinds}
   scheme={scheme} onSchemeChange={setScheme} motion={realtime?'static':motion} supportedMotions={realtime?['static']:['static','design','dynamic']} onMotionChange={value=>{setMotion(value);setRestart(n=>n+1);if(value==='dynamic')setPlaying(true)}}
   playing={playing} onPlayingChange={()=>setPlaying(value=>!value)} onRestart={()=>{setRestart(n=>n+1);setPlaying(true)}}
   speed={speed} onSpeedChange={setSpeed}
   width={previewWidth} onWidthChange={value=>{const next=Math.max(160,Math.min(1920,Math.round(value)));if(geometry)geometry.resizeBy(next-previewWidth);else setWidth(next);}} background={background} onBackgroundChange={setBackground}/>
  {size && <div className="obs-canvas-tools">
    <div>
      <span>{uiText("arrangement.ratio")}</span>
      <SettingsChoiceControl label={uiText("arrangement.ratio")} value={ratio} onChange={setRatio}
        options={[{value:"16:9", label:"16:9"}, {value:"9:16", label:"9:16"}, {value:"custom", label:uiText("arrangement.custom")}]} />
    </div>
    {ratio === "custom" && <div>
      <ThemeNumberInput label={uiText("arrangement.width")} min={160} max={7680} value={custom.width} onChange={width => setCustom({ ...custom, width: Math.round(width) })} />
      ×
      <ThemeNumberInput label={uiText("arrangement.height")} min={160} max={7680} value={custom.height} onChange={height => setCustom({ ...custom, height: Math.round(height) })} />
      px
    </div>}
    {!realtime && motion === "dynamic" && <div ref={setSampleTools} />}
  </div>}
  {(error||(realtime&&live?.connection.message))&&<p className="obs-preview-status" role="status">{error||live?.connection.message}</p>}
  <div ref={stage} className={`native-preview-stage obs-preview-scroll${size ? " is-scaled" : ""}${background === "transparent" ? " is-checkerboard" : ""} is-${scheme}`}><div className="native-preview-canvas obs-preview-canvas" style={{...size, transform: size ? `translate(-50%, -50%) scale(${scale})` : undefined, backgroundColor:background === "transparent" ? undefined : background}}>
   {realtime?(live&&<RealtimePreview canvasSize={size} state={live} width={previewWidth} scheme={scheme} background={background}/>):document&&<EditorSamplePreview canvasSize={size} sampleTools={sampleTools} arrangement={configuration.arrangement} key={configuration.id+':'+document.themeId} document={document} roomId={Number(configuration.roomId)||null} kind={kind} previewEventKinds={eventKinds} motion={motion} playing={playing} speed={speed} restart={restart} displayAll={displayAll} scheme={scheme} background={background} width={previewWidth} displayScale={displayScale}/>}
  </div></div>
 </div>;
}
