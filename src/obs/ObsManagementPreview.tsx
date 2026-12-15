import { blivechatExternalHtmlUrlOf } from "../compat/blivechat/externalHtmlBridge";
import { useUiLanguage } from "../i18n/react.ts";
import { uiText } from "../i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { Camera, ImagePlus, SquareDashedMousePointer, X } from "lucide-react";
import { UiSelect } from "../components/ui/Select.tsx";
import { Button } from "../components/shadcn/button";
import { ObsCanvas } from "./ObsCanvas.tsx";
import { setPreviewImage } from "../windows/nativeStylePreviewBridge.ts";
import { obsRequest } from "../liveControl/desktop.ts";
import type { EventArrangement } from "../events/eventArrangement.ts";
import { ThemeNumberInput } from "../components/ThemeNumberInput";
import "./obs.css";

const landscape = { width: 1280, height: 720 };
const portrait = { width: 720, height: 1280 };
type CanvasSize = typeof landscape;
type Ratio = "16:9" | "9:16" | "custom";

function RealtimePreview({state,width,scheme,background,canvasSize,reference}:{reference:boolean;canvasSize?:CanvasSize;state:ObsWireState;width:number;scheme:StylePreviewScheme;background:string}) {
  useUiLanguage();
 const canvas=usePreviewCanvas(width,scheme,canvasSize);
 const shared=useMemo<StylePreviewDraft>(()=>({kind:'obs',content:state,previewBackground:background,...canvas.geometry,frame:{epoch:0,cursor:state.events.length}}),[state,background,canvas.geometry]);
 useStylePreviewPublisher(shared);
 return <div ref={canvas.ref} className="native-theme-preview"><StylePreviewContent transparent={reference} state={{...shared,ownerId:'local',revision:0}} /></div>;
}
export function ObsManagementPreview({configuration,saved,displayScale,loadDocument,geometry,previewHeaderTarget,onArrangementChange}:{
 onArrangementChange:(value: EventArrangement) => void;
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
 const random = realtime ? live?.arrangement?.mode === "random"
   : document && !blivechatExternalHtmlUrlOf(document) && configuration.arrangement?.mode === "random";
 const [ratio, setRatio] = useState<Ratio>("16:9");
 const [custom, setCustom] = useState(landscape);
 const size = !random ? undefined : ratio === "custom" ? custom : ratio === "16:9" ? landscape : portrait;
 const [image, setImage] = useState("");
 const [capturing, setCapturing] = useState(false);
 const [editing, setEditing] = useState(false);
 const file = useRef<HTMLInputElement>(null);
 const layout = realtime ? live?.arrangement : configuration.arrangement;
 const region = layout?.reserve === "custom" && editing && !realtime ? layout.region : undefined;
 useEffect(() => {
   if (!random || layout?.reserve !== "custom" || realtime) setEditing(false);
   else setEditing(true);
 }, [random, layout?.reserve, realtime]);
 useEffect(() => {
   setPreviewImage(random ? image : "", !!region);
 }, [random, image, !!region]);
 useEffect(() => () => setPreviewImage("", false), []);
 async function setReference(src: string) {
   const preview = new Image();
   preview.src = src;
   await preview.decode();
   setImage(src);
   setError("");
 }
 function readReference(input: HTMLInputElement) {
   const selected = input.files?.[0];
   if (!selected) return;
   const reader = new FileReader();
   const failed = () => setError(uiText("arrangement.readError"));
   reader.onerror = failed;
   reader.onload = () => void setReference(String(reader.result)).catch(failed);
   reader.readAsDataURL(selected);
   input.value = "";
 }
 async function capture() {
   setCapturing(true);
   try {
     const scene = await obsRequest<{currentProgramSceneName: string}>("GetCurrentProgramScene");
     const shot = await obsRequest<{imageData: string}>("GetSourceScreenshot", {
       sourceName: scene.currentProgramSceneName, imageFormat: "jpg",
     });
     await setReference(shot.imageData);
   } catch {
     setError(uiText("arrangement.captureError"));
   } finally {
     setCapturing(false);
   }
 }
 const labels = [
   uiText("obsManagementPreview.ObsManagementPreview.kind"), uiText("nativeThemeEditor.eventOptions2"),
   uiText("nativeThemeEditor.eventOptions3"), uiText("nativeThemeEditor.eventOptions4"),
   uiText("nativeThemeEditor.eventOptions5"), uiText("nativeThemeEditor.eventOptions6"),
   uiText("nativeThemeEditor.eventOptions7"), uiText("nativeThemeEditor.eventOptions8"),
 ];
 const options = OBS_SAMPLE_KINDS.map((value, index) => ({ value, label: labels[index] }));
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
 const content = realtime
   ? live && <RealtimePreview canvasSize={size} reference={!!(size && image)} state={live} width={previewWidth} scheme={scheme} background={background} />
   : document && <EditorSamplePreview canvasSize={size} reference={!!(size && image)} arrangement={random ? configuration.arrangement : undefined}
       key={configuration.id + ":" + document.themeId} document={document} roomId={Number(configuration.roomId) || null}
       kind={kind} previewEventKinds={eventKinds} motion={motion} playing={playing} speed={speed} restart={restart}
       displayAll={displayAll} scheme={scheme} background={background} width={previewWidth} displayScale={displayScale} />;
 return <div className="obs-management-preview">
  {previewHeaderTarget&&createPortal(<StylePreviewActions realtime={realtime} onRealtimeChange={()=>setRealtime(value=>!value)} realtimeDisabled={!saved}/>,previewHeaderTarget)}
  <StylePreviewToolbar
   eventValues={eventKinds} eventDisabled={realtime} eventOptions={options} onEventsChange={setEventKinds}
   scheme={scheme} onSchemeChange={setScheme} motion={realtime?'static':motion} supportedMotions={realtime?['static']:['static','design','dynamic']} onMotionChange={value=>{setMotion(value);setRestart(n=>n+1);if(value==='dynamic')setPlaying(true)}}
   playing={playing} onPlayingChange={()=>setPlaying(value=>!value)} onRestart={()=>{setRestart(n=>n+1);setPlaying(true)}}
   speed={speed} onSpeedChange={setSpeed}
   width={previewWidth} onWidthChange={value=>{const next=Math.max(160,Math.min(1920,Math.round(value)));if(geometry)geometry.resizeBy(next-previewWidth);else setWidth(next);}} background={background} onBackgroundChange={value => { setBackground(value); setImage(""); }}>
    {size && <div className="native-preview-toolbar-row obs-canvas-tools">
      <span>{uiText("arrangement.ratio")}</span>
      <UiSelect ariaLabel={uiText("arrangement.ratio")} size="compact" value={ratio} onValueChange={value => setRatio(value as Ratio)}
        options={[{value:"16:9", label:"16:9"}, {value:"9:16", label:"9:16"}, {value:"custom", label:uiText("arrangement.custom")}]} />
      <input hidden ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={event => readReference(event.currentTarget)} />
      <div className="obs-reference-tools">
        <Button type="button" variant="ghost" className="preview-icon-button" aria-label={uiText("arrangement.image")} title={uiText("arrangement.image")} onClick={() => file.current?.click()}><ImagePlus size={16}/></Button>
        <Button type="button" variant="ghost" className="preview-icon-button" aria-label={uiText("arrangement.capture")} title={uiText("arrangement.capture")} disabled={capturing} onClick={capture}><Camera size={16}/></Button>
        {image && <Button type="button" variant="ghost" className="preview-icon-button" aria-label={uiText("arrangement.clear")} title={uiText("arrangement.clear")} onClick={() => { setImage(""); setError(""); }}><X size={16}/></Button>}
        {!realtime && layout && <Button type="button" variant="ghost" className={"preview-icon-button" + (region ? " is-active" : "")} aria-label={uiText("arrangement.edit")} title={uiText("arrangement.edit")} aria-pressed={!!region}
          onClick={() => {
            if (layout.reserve !== "custom") onArrangementChange({ ...layout, reserve: "custom" });
            else setEditing(!editing);
          }}><SquareDashedMousePointer size={16}/></Button>}
      </div>
    </div>}
    {size && ratio === "custom" && <div className="native-preview-toolbar-row obs-canvas-tools">
      <ThemeNumberInput label={uiText("arrangement.width")} min={160} max={7680} value={custom.width} onChange={width => setCustom({ ...custom, width: Math.round(width) })} />
      ×
      <ThemeNumberInput label={uiText("arrangement.height")} min={160} max={7680} value={custom.height} onChange={height => setCustom({ ...custom, height: Math.round(height) })} />
      px
    </div>}
  </StylePreviewToolbar>
  {(error||(realtime&&live?.connection.message))&&<p className="obs-preview-status" role="status">{error||live?.connection.message}</p>}
  {size ? <ObsCanvas size={size} reference={image} region={region}
    onRegionChange={rect => layout && onArrangementChange({ ...layout, region: rect })}>{content}</ObsCanvas> :
    <div className={`native-preview-stage obs-preview-scroll${background === "transparent" ? " is-checkerboard" : ""} is-${scheme}`}>
      <div className="native-preview-canvas obs-preview-canvas" style={{backgroundColor:background === "transparent" ? undefined : background}}>{content}</div>
    </div>}
 </div>;
}
