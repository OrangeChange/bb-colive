import { CompatibleRandomList } from "./CompatibleRandomList";
import {compileNativeWidthQueries} from "../themes/nativeWidthQueries";
import {useNativeWidths} from "../components/useNativeWidths";
import { TranslationOutputContext } from "../translation/context.ts";
import { scopeThemeCss } from "../themes/themeCssScope.ts";
import { useCompatibleFeedNode, useLocalFeedReading, useOutputFonts, type LocalFeedReadingState } from "../events/useLocalFeedReading.ts";
import { AnimatePresence } from "motion/react";
import { EventRowSlot } from "../components/EventRowSlot.tsx";
import { useMemo, useRef, useState } from "react";
import { getFeedStackAlignment, scrollSticky } from "../events/feedScroll.ts";
import type { DanmakuEvent } from "../protocol/types.ts";
import type { ObsThemeSnapshot } from "./nativeObsTheme.ts";
import type { EventDisplayPreferences } from "../eventDisplaySettings.ts";
import type {
  StickyEventCard as StickyCard,
  StickyEventSettings,
} from "../windows/stickyEventModel.ts";
import { EventRow } from "../components/EventRow.tsx";
import { StickyEventCard } from "../components/StickyEventCard.tsx";
import { createEventAreaConfigCss } from "../eventAreaStyleConfig.ts";
import {
  CompatibleEventRenderer,
  compatibleExternalHtmlOf,
  compatibleListSurfaceOf,
  planCompatibleListPresentation,
  type CompatibleEventRender,
  type CompatibleExternalHtmlDescriptor,
} from "../compat/CompatibleEventRenderer.tsx";
import { CompatibleListSurface as BlivechatSourceSurface } from "../compat/CompatibleListSurface.tsx";
import { BlivechatExternalHtmlTarget } from "../compat/blivechat/BlivechatExternalHtmlTarget.tsx";
import { resolveEventDisplayPreferences, getEventAnimationExitDuration } from "../eventDisplaySettings.ts";
import { RandomEventList } from "../components/RandomEventList.tsx";
import { isPriorityEvent } from "../events/randomEventQueue.ts";
import { outputDisplay, type EventArrangement } from "../events/eventArrangement.ts";
const noop = () => {};
export function ObsOutputView({
  arrangement, sample,
  roomGuardProfile,
  events,
  removingEventIds = new Set<string>(),
  offscreen,
  userNicknames,
  snapshot,
  stickyCards,
  stickyEvents,
  scrollDirection,
  contentAlignment,
  softwareDisplay,
  compatibleMainRender,
  compatibleStickyRender,
  pendingExternalHtml,
  onCandidateReady = noop,
  onCandidateFailure,
  onActiveFailure,
  now = Date.now(),
}: {
  arrangement?: EventArrangement;
  sample?: boolean;
  removingEventIds?: ReadonlySet<string>;
  offscreen?: Set<string>;
  userNicknames?: Record<string, string>;
  roomGuardProfile?: import("../protocol/types.ts").RoomGuardProfile;
  events: DanmakuEvent[];
  snapshot: ObsThemeSnapshot;
  stickyCards: StickyCard[];
  stickyEvents: StickyEventSettings;
  scrollDirection: "top" | "bottom";
  contentAlignment?: "top" | "bottom";
  softwareDisplay: EventDisplayPreferences;
  compatibleMainRender?: CompatibleEventRender;
  compatibleStickyRender?: CompatibleEventRender;
  pendingExternalHtml?: CompatibleExternalHtmlDescriptor;
  onCandidateReady?: () => void;
  onCandidateFailure?: (message: string) => void;
  onActiveFailure?: (message: string) => void;
  now?: number;
}) {
  useNativeWidths("obs");
  const css = "css" in snapshot ? snapshot.css : "";
  const nativeCss = useMemo(() => scopeThemeCss(compileNativeWidthQueries(css), ".theme-surface"), [css]);
  const [listNode, setListNode] = useState<HTMLDivElement | null>(null);
  const reading = useRef<LocalFeedReadingState | null>(null);
  const native = snapshot.mode === undefined || snapshot.mode === "native";
  const sourceScrollNode = useCompatibleFeedNode(listNode, !native);
  useOutputFonts(listNode, native ? snapshot.settings.fontFamily : undefined);
  useLocalFeedReading(listNode, scrollDirection, native, undefined, undefined, reading, offscreen);
  useLocalFeedReading(sourceScrollNode, scrollDirection, !native, undefined, events.map(event => event.reactKey ?? event.id), reading);
  const random = native && arrangement?.mode === "random";
  const effectiveDisplay = useMemo(() => outputDisplay(resolveEventDisplayPreferences(
    "displayPreferences" in snapshot ? snapshot.displayPreferences : snapshot.display,
    softwareDisplay,
  ), native ? arrangement : undefined), [snapshot, softwareDisplay, native, arrangement]);

  if (
    snapshot.mode === "blivechat" ||
    snapshot.mode === "blivechat-open" ||
    snapshot.mode === "laplace"
  ) {
    if (arrangement?.mode === "random" && !pendingExternalHtml && !compatibleExternalHtmlOf(compatibleMainRender)) {
      return <CompatibleRandomList document={snapshot.document} roomId={snapshot.roomId} scale={snapshot.displayScale}
        layout={arrangement} display={softwareDisplay} events={events} userNicknames={userNicknames}
        roomGuardProfile={roomGuardProfile} preview={sample ? "static" : undefined} />;
    }
    const cards = stickyCards;
    const listSurface = compatibleListSurfaceOf(compatibleMainRender);
    const sourcePlan = planCompatibleListPresentation(
      compatibleMainRender,
      events,
      stickyEvents.obsEnabled,
    );
    const sticky = sourcePlan.renderSoftwareSticky && (
      <div
          className="sticky-area"
          onWheel={scrollSticky}
          data-style-api="1"
          data-event-style-scope="obs"
          data-position={stickyEvents.position}
        >
          <AnimatePresence>{cards.map((card) => (
            <StickyEventCard
              key={card.event.reactKey ?? card.event.id}
              card={card}
              now={now}
              display={effectiveDisplay}
              eventStyleSettings={snapshot.settings}
              compatibleEventRender={compatibleStickyRender}
            />
          ))}</AnimatePresence>
      </div>
    );
    const rows = listSurface ? (
      <BlivechatSourceSurface
        roomGuardProfile={roomGuardProfile} userNicknames={userNicknames}
        descriptor={listSurface}
        initialScrollState={reading.current?.direction === scrollDirection ? { followingLatest: reading.current.following, scrollTop: reading.current.scrollTop, anchorId: reading.current.anchorId, anchorOffset: reading.current.offset } : undefined}
        events={scrollDirection === "top" ? [...events].reverse() : events}
        removingEventIds={removingEventIds}
        scale={snapshot.displayScale}
        tickerEnabled={sourcePlan.sourceTickerEnabled}
        stickyItems={cards.map((card) => ({
          event: card.event,
          startedAt: card.startedAt,
          expiresAt: card.expiresAt,
        }))}
        tickerPosition={stickyEvents.position}
        direction={scrollDirection} contentAlignment={contentAlignment}
        animation={{
          preferThemeAnimation: softwareDisplay.preferThemeAnimation,
          preset: softwareDisplay.eventAnimationPreset,
          durationMs: getEventAnimationExitDuration(
            softwareDisplay.eventAnimationPreset,
            softwareDisplay.eventAnimationDurationMs,
          ),
        }}

      />
    ) : (
      events.map((event) => (
        <CompatibleEventRenderer
          key={event.reactKey ?? event.id}
          event={event}
          render={compatibleMainRender}
          fallback={null}
        />
      ))
    );
    const activeExternalHtml = compatibleExternalHtmlOf(compatibleMainRender);
    return (
      <div
        data-style-api="1"
        className="theme-surface theme-target-obs obs-native-root event-area obs"
        data-event-style-scope="obs"
        style={{
          zoom: listSurface ? 1 : snapshot.displayScale,
        }}
      >
        {stickyEvents.position === "top" && sticky}
        <div ref={setListNode} className={`event-list feed-event-list-align-${getFeedStackAlignment(scrollDirection, contentAlignment)}`} data-direction={scrollDirection} data-content-alignment={contentAlignment}>
          {activeExternalHtml || pendingExternalHtml ? (
            <BlivechatExternalHtmlTarget
              active={activeExternalHtml}
              candidate={pendingExternalHtml}
              events={events}
              fallback={activeExternalHtml ? null : rows}
              onCandidateReady={onCandidateReady}
              onCandidateFailure={onCandidateFailure}
              onActiveFailure={onActiveFailure}
            />
          ) : (
            rows
          )}
        </div>
        {stickyEvents.position === "bottom" && sticky}
      </div>
    );
  }
  const areaCss = createEventAreaConfigCss("obs", {
    settings: snapshot.settings,
    layout: "live",
    fontSize: snapshot.eventFontSize,
    padding: effectiveDisplay.eventPadding,
    spacing: effectiveDisplay.eventSpacing,
  });
  const sticky = !random && (
    <div
        className="sticky-area"
        onWheel={scrollSticky}
        data-style-api="1"
        data-event-style-scope="obs"
        data-position={stickyEvents.position}
      >
        <AnimatePresence>{stickyCards.map((card) => (
          <StickyEventCard
            key={card.event.reactKey ?? card.event.id}
            card={card}
            now={now}
            display={effectiveDisplay}
            eventStyleSettings={snapshot.settings}
            compatibleEventRender={compatibleStickyRender}
          />
        ))}</AnimatePresence>
    </div>
  );
  const nativeRows = (
    !random && scrollDirection === "top" ? [...events].reverse() : events
  ).map((event, index) => (
    <EventRowSlot
      key={event.reactKey ?? event.id}
      className={`event-row-slot ${removingEventIds.has(event.reactKey ?? event.id) ? "display-window-event-removing" : ""}`}
      data-event-id={event.reactKey ?? event.id} data-event-paid={random && isPriorityEvent(event) ? "" : undefined}
      data-event-received-at={(event as DanmakuEvent & { receivedAt?: number }).receivedAt}
      showEventSpacing={!random && index < events.length - 1}
    >
      <CompatibleEventRenderer
        event={event}
        render={compatibleMainRender}
        fallback={
          <EventRow
            userNicknames={userNicknames}
            ev={event}
            liveLayout
            showTime={snapshot.display.showTimestamp}
            maskUsername={snapshot.display.maskUsername}
            eventStyleSettings={snapshot.settings}
            displayPreferences={effectiveDisplay}
            eventFontSize={snapshot.eventFontSize}
          />
        }
      />
    </EventRowSlot>
  ));
  return (<TranslationOutputContext.Provider value="obs">
    <div
      data-style-api="1"
        className="theme-surface theme-target-obs obs-native-root event-area obs"
      data-event-style-scope="obs"
      style={{
        zoom: snapshot.displayScale,
      }}
    >
      <style>{areaCss}</style>
      <style>{nativeCss}</style>
      {stickyEvents.position === "top" && sticky}
      {random ? <RandomEventList layout={arrangement} displayScale={snapshot.displayScale} display={softwareDisplay} font={snapshot.eventFontSize} preview={sample ? "static" : undefined}>{nativeRows}</RandomEventList> :
      <div ref={setListNode} className={`event-list feed-event-list-align-${getFeedStackAlignment(scrollDirection, contentAlignment)}`} data-direction={scrollDirection} data-content-alignment={contentAlignment}>
        {pendingExternalHtml ? (
          <BlivechatExternalHtmlTarget
            candidate={pendingExternalHtml}
            events={events}
            fallback={<>{nativeRows}</>}
            onCandidateReady={onCandidateReady}
            onCandidateFailure={onCandidateFailure}
            onActiveFailure={onActiveFailure}
          />
        ) : (
          <>{nativeRows}</>
        )}
      </div>}
      {stickyEvents.position === "bottom" && sticky}
    </div>
  </TranslationOutputContext.Provider>);
}
