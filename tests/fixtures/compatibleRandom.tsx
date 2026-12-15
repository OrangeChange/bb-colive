import "../../src/App.css";
import "../../src/compat/laplace/register";
import "../../src/compat/blivechat/register";
import "../../src/compat/openlive/register";
import "../../src/components/nativeThemeEditor.css";
import "../../src/obs/obs.css";
import { createRoot } from "react-dom/client";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { createCompatibleThemeModeAdapter } from "../../src/themes/themeModeAdapters";
import { createObsSnapshot } from "../../src/obs/createObsSnapshot";
import { ObsStateView } from "../../src/obs/ObsStateView";
import { EditorSamplePreview } from "../../src/preview/EditorSamplePreview";
import { obsSampleEvents } from "../../src/obs/obsSamples";
import { DEFAULT_EVENT_WINDOW_PREFERENCES as preferences } from "../../src/windows/eventWindowPreferences";
import { defaultArrangement } from "../../src/events/eventArrangement";

import { getPreview } from "../../src/preview/stylePreviewSession";
import { getOriginalSamples } from "../../src/compat/laplace/renderer/samples";
import { createBlivechatFixedPreviewRecords } from "../../src/compat/blivechat/previewRecords.mjs";

Object.assign(window, { checkSource(mode: "laplace" | "blivechat" | "blivechat-open") {
  const events = getPreview()?.frame?.nativeEvents ?? [];
  if (!events.length) return false;
  if (mode === "laplace") {
    const samples = getOriginalSamples("static");
    return events.every(event => event.laplace?.event && samples.some(sample =>
      sample.type === event.laplace?.event?.type && sample.message === event.laplace?.event?.message));
  }
  const samples = createBlivechatFixedPreviewRecords(mode).map(record => record.payload ?? record.data);
  return events.every(event => samples.some(sample => sample.authorName === event.user?.uname && sample.content === event.text));
}});

mockWindows("main");
mockIPC(() => null);
const root = createRoot(document.getElementById("root")!);
const events = obsSampleEvents("混合流").map(event => ({ ...event, roomId: 1 }));
const themes = new Map();
Object.assign(window, { show({mode, scale=1, preview=false, random=true, playing=true, motion="static", speed=1, restart=0, kinds=[], custom=false}) {
  if (!themes.has(mode)) themes.set(mode, createCompatibleThemeModeAdapter(mode).createBuiltinTheme());
  const theme = themes.get(mode);
  const arrangement = { ...defaultArrangement, mode: random ? "random" : "list", animation: "lift", limit: 6, seconds: 4, ...(custom ? {reserve:"custom", region:{x:0,y:0,width:55,height:100}} : {}) };
  const snapshot = createObsSnapshot(theme, "obs-test", "1", scale, preferences.stickyEvents);
  const state = {type:"state" as const, identity:"test", sequence:1, scheme:"light" as const,
    connection:{roomId:1,status:"connected" as const}, roomUpdates:[], snapshot, events, sticky:[], preferences, arrangement};
  root.render(<div style={{width:1280,height:720}}>{preview
    ? <EditorSamplePreview document={theme} width={1280} canvasSize={{width:1280,height:720}} roomId={1}
        arrangement={arrangement} displayScale={scale} displayAll previewEventKinds={kinds} kind="all" scheme="light" motion={motion}
        playing={playing} speed={speed} restart={restart} background="transparent" />
    : <ObsStateView state={state} />}</div>);
  return state;
}});
