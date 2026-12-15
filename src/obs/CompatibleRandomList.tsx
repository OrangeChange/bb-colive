import { useMemo } from "react";
import { createBlivechatSharedFeed } from "../compat/blivechat/BlivechatSharedFeed";
import { createOpenLiveSharedFeed } from "../compat/openlive/OpenLiveSharedFeed";
import { createLaplaceSharedFeed } from "../compat/laplace/LaplaceSharedFeed";
import { CompatibleEventRenderer } from "../compat/CompatibleEventRenderer";
import { RandomEventList } from "../components/RandomEventList";
import { EventRowSlot } from "../components/EventRowSlot";
import { isPriorityEvent } from "../events/randomEventQueue";
import type { ThemeDocument } from "../themes/themeTypes";
import type { DanmakuEvent, RoomGuardProfile } from "../protocol/types";
import type { EventArrangement } from "../events/eventArrangement";
import type { EventDisplayPreferences } from "../eventDisplaySettings";
import { TranslationOutputContext } from "../translation/context";
import { EVENT_TRANSITION_CSS } from "../../public/eventTransitions.mjs";

export function CompatibleRandomList({ document, roomId, scale, layout, display, events, userNicknames, roomGuardProfile, preview, playing, speed }: {
  document: ThemeDocument; roomId: number | null; scale: number; layout: EventArrangement;
  display: EventDisplayPreferences; events: DanmakuEvent[]; userNicknames?: Record<string, string>;
  roomGuardProfile?: RoomGuardProfile; preview?: "static" | "design" | "simulation"; playing?: boolean; speed?: number;
}) {
  const render = useMemo(() => {
    const create = document.mode === "laplace" ? createLaplaceSharedFeed
      : document.mode === "blivechat" ? createBlivechatSharedFeed : createOpenLiveSharedFeed;
    return create({ document, context: { target: "obs", targetId: document.themeId, roomId: String(roomId ?? ""), displayScale: scale } }, roomId);
  }, [document, roomId, scale]);
  const Boundary = render.feedBoundary!;
  const rows = events.filter(event => render.eventDecision?.(event) === "render");
  return <TranslationOutputContext.Provider value="obs">
    <Boundary padding={0} scale={scale} tailIds={rows.slice(-7).map(e => e.reactKey ?? e.id)}
      userNicknames={userNicknames} roomGuardProfile={roomGuardProfile}>
      <style>{EVENT_TRANSITION_CSS + ".laplace-list-viewport,#items{padding:0!important}"}</style>
      <RandomEventList layout={layout} displayScale={scale} display={display} font={Number(document.settings.baseFontSize) || 16}
        preview={preview} playing={playing} speed={speed} className="event-area obs">
        {rows.map((event, index) => <EventRowSlot key={event.reactKey ?? event.id} className="event-row-slot"
          data-event-id={event.reactKey ?? event.id} data-event-paid={isPriorityEvent(event) ? "" : undefined}
          data-event-received-at={(event as DanmakuEvent & {receivedAt?: number}).receivedAt} showEventSpacing={false}>
          <CompatibleEventRenderer event={event} render={render} listIndex={index} listCount={rows.length} fallback={null} />
        </EventRowSlot>)}
      </RandomEventList>
    </Boundary>
  </TranslationOutputContext.Provider>;
}
