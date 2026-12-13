import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EventList } from "../../src/components/EventList";
import { ObsOutputView } from "../../src/obs/ObsOutputView";
import { StylePreviewContent } from "../../src/components/StylePreviewContent";
import "../../src/compat/laplace/register";
import "../../src/compat/blivechat/register";
import "../../src/compat/openlive/register";
import { createFeedScrollSession } from "../../src/events/feedScroll";
import { DEFAULT_STICKY_EVENT_SETTINGS } from "../../src/windows/stickyEventModel";
import { createDefaultEventStyleSettings } from "../../src/eventStyleSettings";
import { DEFAULT_EVENT_DISPLAY_PREFERENCES as display } from "../../src/eventDisplaySettings";
import { createCustomThemeDocument } from "../../src/themes/themeTypes";
import { createLaplaceSharedFeed } from "../../src/compat/laplace/LaplaceSharedFeed";
import { createOpenLiveSharedFeed } from "../../src/compat/openlive/OpenLiveSharedFeed";
import { createBlivechatSharedFeed } from "../../src/compat/blivechat/BlivechatSharedFeed";
import { DEFAULT_LAPLACE_SETTINGS } from "../../src/compat/laplace/settings";
import { DEFAULT_OPENLIVE_SETTINGS } from "../../src/compat/openlive/settings";
import { DEFAULT_BLIVECHAT_SETTINGS } from "../../src/compat/blivechat/settings";
import { resolvePublishedLaplaceRender } from "../../src/compat/laplace/runtime";
import { resolvePublishedBlivechatRender } from "../../src/compat/blivechat/runtime";
import { resolvePublishedOpenLiveRender } from "../../src/compat/openlive/runtime";
import "../../src/shadcn.css";
import "../../src/App.css";
import "../../src/components/nativeThemeEditor.css";
import { createBuiltinNativeTheme } from "../../src/themes/nativeBuiltinThemes";
import { projectNativeTheme } from "../../src/themes/nativeThemeProjection";
const native = projectNativeTheme(createBuiltinNativeTheme("native-default"));
import "../../src/eventStyle.css";
import "../../src/obs/obs.css";

const params = new URLSearchParams(location.search);
const mode = params.get("mode"),
  target = params.get("target"),
  direction = params.get("direction") ?? "bottom";
const client = new QueryClient(),
  root = createRoot(document.querySelector("#root"));
const events = [],
  session = createFeedScrollSession(0),
  settings = createDefaultEventStyleSettings(),
  offscreen = new Set();
const context = { target, targetId: target, roomId: 1, placement: "main", displayScale: 1 };
const options = {
  laplace: [createLaplaceSharedFeed, resolvePublishedLaplaceRender, DEFAULT_LAPLACE_SETTINGS],
  blivechat: [createBlivechatSharedFeed, resolvePublishedBlivechatRender, DEFAULT_BLIVECHAT_SETTINGS],
  "blivechat-open": [createOpenLiveSharedFeed, resolvePublishedOpenLiveRender, DEFAULT_OPENLIVE_SETTINGS],
}[mode];
const theme = options && {
  ...createCustomThemeDocument({ mode, themeId: mode, version: "1", author: "", name: mode }),
  settings: options[2],
};
const published = { document: theme, context: { ...context, roomId: "1" } };
const renderer = options && (target === "live" ? options[0](published, 1) : options[1](published, context));
const snapshot = {
  mode,
  settings,
  display,
  displayPreferences: display,
  eventFontSize: 16,
  roomId: 1,
  css: "",
  displayScale: 1,
};
let seq = 0;
window.add = (count, scale = 1) => {
  for (let i = 0; i < count; i++) {
    const id = String(++seq);
    events.push({
      id,
      reactKey: id,
      roomId: 1,
      ts: Date.now(),
      msgType: 0,
      text: "流畅度测试 " + id,
      user: { uid: id, uname: "观众", guardLevel: 0 },
    });
  }
  const common = {
    events: [...events],
    scrollDirection: direction,
    eventStyleSettings: settings,
    displayScale: scale,
    displayPreferences: display,
  };
  const records =
    target === "preview" && renderer
      ? events.map((ev, i) => ({ ...renderer.listSurface.project(ev, i + 1), sequence: i + 1 }))
      : [];
  const state = {
    scheme: "light",
    displayScale: scale,
    kind: theme ? "compatible" : "native",
    frame: {
      restart: 0,
      epoch: 1,
      presentation: mode.startsWith("blivechat")
        ? {
            messages: events.map((ev) => ({
              id: ev.id,
              type: 0,
              authorType: 0,
              privilegeType: 0,
              authorName: ev.user.uname,
              content: ev.text,
              contentParts: [{ type: 0, text: ev.text }],
              time: new Date(ev.ts).toISOString(),
              addTime: new Date(ev.ts).toISOString(),
              avatarUrl: "/media/noface.gif",
            })),
            paidMessages: [],
          }
        : undefined,
      records,
      events: records,
      now: Date.now(),
    },
    content: {
      ...common,
      document: theme,
      mode: "all",
      context: "live",
      previewMotion: "simulation",
      previewMode: "simulation",
      eventFontSize: 16,
      windowEventFontSize: 16,
      displayPreferences: native.display,
      previewCss: native.css,
      eventStyleSettings: native.settings,
      previewPlaying: true,
      previewSpeed: 1,
      previewRestartKey: 0,
      displayAll: true,
      previewTarget: "live",
      previewScheme: "light",
      previewBackground: "transparent",
      width: 480,
    },
  };
  const content =
    target === "live" ? (
      <EventList
        {...common}
        liveLayout
        feedKey="live"
        viewKey="live"
        visibleIndices={events.map((_, i) => i)}
        feedSession={session}
        compatibleEventRender={renderer}
      />
    ) : target === "preview" ? (
      <StylePreviewContent state={state} />
    ) : (
      <ObsOutputView
        {...common}
        stickyCards={[]}
        snapshot={scale === 1 ? snapshot : { ...snapshot, displayScale: scale }}
        stickyEvents={DEFAULT_STICKY_EVENT_SETTINGS}
        softwareDisplay={display}
        compatibleMainRender={renderer}
        offscreen={offscreen}
      />
    );
  root.render(
    <QueryClientProvider client={client}>
      <div style={{ height: "100vh", position: "relative" }}>{content}</div>
    </QueryClientProvider>,
  );
  return seq;
};
window.add(25);
