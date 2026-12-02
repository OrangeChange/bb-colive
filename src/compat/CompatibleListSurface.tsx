import {projectEventFields,eventCopy,eventTranslationMarkerKey} from '../translation/eventFields.ts';
import {MsgType} from '../protocol/types.ts';
import { translationDisplay } from '../translation/model.ts';
import { findTranslation } from '../translation/store.ts';
import { useTranslationOutput } from "../translation/context.ts";
import { useTranslation, translatedPresentation } from "../translation/store.ts";
import type { OverlayRect } from "../components/eventOverlayGeometry";
import { FanMedalProfile } from "../components/FanMedalProfile";
import { stableCompatibleEventId } from "./compatibleLiveBridge";
import type { FanMedalInfo } from "../protocol/types";
import { forwardRef, useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import { BlivechatSourceSurface, type BlivechatSourceControl } from "./blivechat/BlivechatSourceSurface.tsx";
import { LaplaceProductSurface } from "./laplace/LaplaceProductSurface.tsx";

import { compatibleRowBounds, observeCompatibleRows, observeCompatibleMedals, type CompatibleRowBounds } from "./compatibleRowInteraction.ts";
import type { RoomGuardProfile } from '../protocol/types.ts';
import { useVoiceSettings } from '../voice/voiceSettings.ts';
import { projectCompatibleDisplayNames } from './compatibleDisplayNames.ts';
type CompatibleListSurfaceProps = Omit<React.ComponentProps<typeof BlivechatSourceSurface>, "renderMode"> & { roomGuardProfile?: RoomGuardProfile; rate?: number; renderMode?: "dashboard" | "obs" | "output"; onRowHover?: (row: CompatibleRowBounds | null) => void; interactionEventId?: string | null; persistentEventIds?: readonly string[]; onPersistentRows?: (rows: CompatibleRowBounds[]) => void; locatedEventId?: string | null; onLocatedRow?: (row: CompatibleRowBounds | null) => void };
export interface CompatibleRateWindow { seen: Set<string>; arrivals: number[] }
export function advanceCompatibleRateWindow(state: CompatibleRateWindow, eventIds: readonly string[], now: number): CompatibleRateWindow {
  const current = new Set(eventIds);
  const seen = new Set([...state.seen].filter(id => current.has(id)));
  const arrivals = state.arrivals.filter(value => value > now - 1000);
  for (const id of eventIds) if (!seen.has(id)) { seen.add(id); arrivals.push(now); }
  return { seen, arrivals };
}

export function useCompatibleEventRate(eventIds: readonly string[]): number {
  const windowState = useRef<CompatibleRateWindow>({ seen: new Set(eventIds), arrivals: [] });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [rate, setRate] = useState(0);
  useEffect(() => {
    const refresh = () => {
      const now = Date.now();
      windowState.current = advanceCompatibleRateWindow(windowState.current, eventIds, now);
      setRate(windowState.current.arrivals.length);
      const oldest = windowState.current.arrivals[0];
      if (oldest !== undefined) timer.current = setTimeout(refresh, Math.max(1, oldest + 1000 - now));
    };
    if (timer.current) clearTimeout(timer.current);
    refresh();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [eventIds]);
  return rate;
}

export const CompatibleListSurface = forwardRef<BlivechatSourceControl, CompatibleListSurfaceProps>(function CompatibleListSurface(props, ref) {
  const translation = useTranslation();
  const translationOutput = useTranslationOutput();
  const localNicknames = useVoiceSettings(state => state.userNicknames);
  const nicknames = props.userNicknames ?? localNicknames;
  const descriptor = useMemo(() => ({ ...props.descriptor, config: { ...props.descriptor.config, ...(props.descriptor.renderer !== 'laplace' ? { hostTranslationOnly: translationDisplay(translation.settings, translationOutput).mode === 'translated' } : {}) }, project(event: Parameters<typeof props.descriptor.project>[0], sequence: number) {
    const record = props.descriptor.project(props.descriptor.renderer === 'laplace' ? translatedPresentation(event, translationOutput) : event, sequence) as { method?: string; payload?: Record<string, unknown> } | null;
    if(record?.payload && [MsgType.Gift,MsgType.GuardBuy].includes(event.msgType) && props.descriptor.renderer!=='laplace') {
      const projected=projectEventFields(event,translation,translationOutput);
      const copy=(text:string)=>eventCopy(text,translation,translationOutput,event);
      const active=translationDisplay(translation.settings,translationOutput).mode!=='original' && (translation.settings.enabled || projected!==event || Boolean(translation.results[eventTranslationMarkerKey(event,translation.settings.target,translation.settings)]));
      const guard=event.guard;
      record.payload={...record.payload,hostFields:!active?{}:event.msgType===MsgType.Gift?{giftName:projected.gift?.name,description:copy('送出')}:{title:[copy(guard?.action ?? '开通'),copy(guard?.level===3?'总督':guard?.level===2?'提督':'舰长'),`×${guard?.count ?? 1}`,copy(guard?.unit ?? '月')].join(' ')}};
    }
    const result = findTranslation(event, translationOutput);
    const translated = record?.payload && result && translationDisplay(translation.settings, translationOutput).mode !== 'original'
      ? { ...record, payload: { ...record.payload, translation: result.text } } : record;
    return projectCompatibleDisplayNames(translated, event, nicknames, props.descriptor.maskUsername === true);
  } }), [props.descriptor, nicknames, translation.settings, translation.results, translationOutput]);
  const eventIds = useMemo(() => props.events.map(event => event.reactKey ?? event.id), [props.events]);
  const measuredRate = useCompatibleEventRate(eventIds);
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props); latest.current = props;
  const [hoveredRow, setHoveredRow] = useState<CompatibleRowBounds | null>(null);
  const [interactionRow, setInteractionRow] = useState<CompatibleRowBounds | null>(null);
  const [lastHighlight, setLastHighlight] = useState<CompatibleRowBounds | null>(null);
  const persistentKey = JSON.stringify(props.persistentEventIds ?? []);
  const [medalProfile, setMedalProfile] = useState<{medal: FanMedalInfo; anchor: {left: number; top: number; width: number; height: number}; getAnchorRect: () => OverlayRect | null} | null>(null);
  useEffect(() => {
    if (props.renderMode !== 'dashboard' || !props.onRowHover) return;
    const root = container.current;
    let stop = () => {};
    const bind = () => {
      stop(); setMedalProfile(null);
      const frame = root?.querySelector('iframe');
      if (frame) stop = observeCompatibleMedals(frame, (id, anchor, getAnchorRect) => {
        const medal = latest.current.events.find(event => stableCompatibleEventId(event) === id)?.user?.medal;
        if (medal) setMedalProfile({medal, anchor, getAnchorRect});
      });
    };
    bind(); root?.addEventListener('load', bind, true);
    return () => { stop(); root?.removeEventListener('load', bind, true); };
  }, [props.renderMode, Boolean(props.onRowHover), props.descriptor.renderer, props.descriptor.protocol]);

  useLayoutEffect(() => {
    if (!props.onRowHover && !props.onLocatedRow) return;
    let stop = () => {}, frameId = 0, locatedKey = "", interactionKey = "", persistentBoundsKey = "";
    const bind = () => {
      stop(); setHoveredRow(null); setInteractionRow(null);
      latest.current.onRowHover?.(null);
      const frame = container.current?.querySelector("iframe");
      if (frame?.contentDocument) stop = observeCompatibleRows(frame, row => {
        setHoveredRow(row);
        if (row) setLastHighlight(row);
        if (!latest.current.interactionEventId) latest.current.onRowHover?.(row);
      });
    };
    const loaded = (event: Event) => { if ((event.target as Element)?.tagName === "IFRAME") bind(); };
    const refresh = () => {
      const frame = container.current?.querySelector("iframe"), id = latest.current.locatedEventId;
      if (frame && id) {
        const row = [...(frame.contentDocument?.querySelectorAll<HTMLElement>("[data-compatible-event-id],[data-event-id]") ?? [])].find(node => (node.dataset.compatibleEventId ?? node.dataset.eventId) === id);
        const bounds = row ? compatibleRowBounds(frame, row) : null, key = JSON.stringify(bounds);
        if (key !== locatedKey) { locatedKey = key; latest.current.onLocatedRow?.(bounds); }
      }
      const interactionId = latest.current.interactionEventId;
      if (frame && interactionId) {
        const row = [...(frame.contentDocument?.querySelectorAll<HTMLElement>("[data-compatible-event-id],[data-event-id]") ?? [])].find(node => (node.dataset.compatibleEventId ?? node.dataset.eventId) === interactionId);
        const bounds = row ? compatibleRowBounds(frame, row) : null, key = JSON.stringify(bounds);
        if (key !== interactionKey) {
          interactionKey = key; setInteractionRow(bounds);
          if (bounds) setLastHighlight(bounds);
          latest.current.onRowHover?.(bounds);
        }
      }
      const persistentIds = new Set(latest.current.persistentEventIds);
      if (latest.current.onPersistentRows) {
        const rows = frame && persistentIds.size ? [...(frame.contentDocument?.querySelectorAll<HTMLElement>("[data-compatible-event-id],[data-event-id]") ?? [])].filter(row => persistentIds.has(row.dataset.compatibleEventId ?? row.dataset.eventId ?? '')).map(row => compatibleRowBounds(frame, row)).filter((row): row is CompatibleRowBounds => row !== null) : [];
        const key = JSON.stringify(rows);
        if (key !== persistentBoundsKey) { persistentBoundsKey = key; latest.current.onPersistentRows(rows); }
      }
      if (latest.current.locatedEventId || interactionId || persistentIds.size) frameId = requestAnimationFrame(refresh);
    };
    bind(); refresh(); container.current?.addEventListener("load", loaded, true);
    const root = container.current;
    return () => { stop(); cancelAnimationFrame(frameId); root?.removeEventListener("load", loaded, true); };
  }, [props.descriptor.renderer, props.descriptor.protocol, Boolean(props.onRowHover), Boolean(props.onLocatedRow), props.locatedEventId, props.interactionEventId, persistentKey]);
  const { roomGuardProfile: _roomProfile, rate, renderMode, onRowHover: _hover, interactionEventId: _interaction, persistentEventIds: _persistentIds, onPersistentRows: _persistentRows, locatedEventId: _located, onLocatedRow: _locatedRow, ...blivechatProps } = props;
  const rendererIdentity = props.descriptor.renderer ?? props.descriptor.protocol;
  const activeHighlight = props.interactionEventId ? interactionRow : hoveredRow;
  const highlight = activeHighlight ?? lastHighlight;
  const rootBounds = container.current?.getBoundingClientRect();
  const scaleX = rootBounds && container.current?.clientWidth ? rootBounds.width / container.current.clientWidth : 1;
  const scaleY = rootBounds && container.current?.clientHeight ? rootBounds.height / container.current.clientHeight : 1;
  return <div ref={container} className={`theme-surface${props.onRowHover ? " compatible-interactive-surface" : ""}`} style={{ width: "100%", height: "100%" }}>
    {props.onRowHover && highlight && rootBounds && <div aria-hidden="true" className="compatible-event-row-highlight" data-active={Boolean(activeHighlight)} style={{left:(highlight.left-rootBounds.left)/scaleX,top:(highlight.top-rootBounds.top)/scaleY,width:highlight.width/scaleX,height:highlight.height/scaleY}} />}
    {props.descriptor.renderer === "laplace"
    ? <LaplaceProductSurface key={rendererIdentity} ref={ref} {...props} descriptor={descriptor} rate={rate ?? measuredRate} renderMode={renderMode === "dashboard" ? "dashboard" : "obs"} />
    : <BlivechatSourceSurface key={rendererIdentity} ref={ref} {...blivechatProps} descriptor={descriptor} renderMode={renderMode === "dashboard" ? "dashboard" : "output"} />}{medalProfile && <FanMedalProfile key={`${medalProfile.medal.anchorUid}:${medalProfile.anchor.top}`} medal={medalProfile.medal} anchor={medalProfile.anchor} getAnchorRect={medalProfile.getAnchorRect} onClose={() => setMedalProfile(null)} />}</div>;
});
