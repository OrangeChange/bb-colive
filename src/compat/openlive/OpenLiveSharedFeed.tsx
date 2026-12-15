import { BlcNicknameContext, BlcSharedBoundary, blcRowElement, prepareBlcSharedTheme } from '../blivechat/BlivechatSharedFeed';
import { useContext } from 'react';
import { sharedFeedPositionTokens } from '../laplace/sharedFeedCss';
import { resolvePublishedOpenLiveRender, type PublishedOpenLiveTarget } from './runtime';
import { composeOpenLiveThemeCss } from './css';
import { projectOpenLiveEvent } from './projection';
import { OpenLiveProjectionView } from './components';
import type { CompatibleEventRenderWithRoot, CompatibleEventRenderContext } from '../CompatibleEventRenderer';
import type { DanmakuEvent } from '../../protocol/types';
import { projectCompatibleDisplayNames } from '../compatibleDisplayNames';
import sourceDocumentCss from '../../../public/openlive/renderer.css?raw';
import { measureBlcSharedRow } from '../blivechat/sharedFeedLayout';

export function createOpenLiveSharedFeed(target: PublishedOpenLiveTarget, roomId: number | null): CompatibleEventRenderWithRoot {
  const published = resolvePublishedOpenLiveRender(target, { target: target.context.target, targetId: target.context.targetId, roomId, placement: 'main' });
  const appearance = target.context.target === "obs" ? published.listSurface?.appearanceCss : "";
  const { theme, preparation } = prepareBlcSharedTheme(`@layer default{${sourceDocumentCss}}\n${composeOpenLiveThemeCss(target.document)}\n${appearance ?? ''}`);
  function SourceEvent({event, context}: {event: DanmakuEvent; context: CompatibleEventRenderContext}) {
    const nicknames = useContext(BlcNicknameContext);
    const record = projectCompatibleDisplayNames(projectOpenLiveEvent(event, { roomId: roomId ?? event.roomId, generation: 0 }, 1, event.ts), event, nicknames, false);
    if (!record) return null;
    const position = context.listPosition;
    return blcRowElement(OpenLiveProjectionView({ record, placement: 'main', showGiftInfo: target.document.settings.showGiftInfo !== false, showTimestamp: published.rootProps?.showTimestamp, maskUsername: published.listSurface?.maskUsername, enableBilibiliVideoLinks: context.enableBilibiliVideoLinks }), position ? sharedFeedPositionTokens(theme.positions, position.index, position.count) : undefined, context.eventId, event);
  }
  const render = ((event, context) => <SourceEvent event={event} context={context} />) as CompatibleEventRenderWithRoot;
  render.eventDecision = event => event.scDeleted === true ? 'omit' : published.eventDecision?.(event) ?? 'render';
  render.measureRow = measureBlcSharedRow;
  render.rootProps = { rendererMode: 'openlive-shared-feed', placement: 'main' };
  render.feedBoundary = ({ children, userNicknames, padding, scale, nativeOnly }) => <BlcSharedBoundary showTimestamp={published.rootProps?.showTimestamp} nativeOnly={nativeOnly} theme={theme} preparation={preparation} mode="blivechat-open" padding={padding} userNicknames={userNicknames} scale={scale}>{children}</BlcSharedBoundary>;
  return render;
}
