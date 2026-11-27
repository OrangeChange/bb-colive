import { createLaplaceSharedFeed } from './laplace/LaplaceSharedFeed';
import { laplaceThemeRuntime } from './laplace/runtime';
import { createBlivechatSharedFeed } from './blivechat/BlivechatSharedFeed';
import { blivechatThemeRuntime } from './blivechat/runtime';
import { createOpenLiveSharedFeed } from './openlive/OpenLiveSharedFeed';
import { openLiveThemeRuntime } from './openlive/runtime';
import type { CompatibleEventSurfaceContext } from './CompatibleEventRenderer';

export function resolveLaplaceLiveRender(context: CompatibleEventSurfaceContext) {
  const current = laplaceThemeRuntime.resolve(context);
  if (!current || context.target !== 'live' || context.placement !== 'main') return current;
  const published = laplaceThemeRuntime.snapshot(context.targetId);
  return published ? createLaplaceSharedFeed(published, context.roomId) : current;
}

export function resolveBlivechatLiveRender(context: CompatibleEventSurfaceContext) {
  const current = blivechatThemeRuntime.resolve(context);
  if (!current || context.target !== 'live' || context.placement !== 'main') return current;
  const published = blivechatThemeRuntime.snapshot(context.targetId);
  return published ? createBlivechatSharedFeed(published, context.roomId) : current;
}

export function resolveOpenLiveLiveRender(context: CompatibleEventSurfaceContext) {
  const current = openLiveThemeRuntime.resolve(context);
  if (!current || context.target !== 'live' || context.placement !== 'main') return current;
  const published = openLiveThemeRuntime.snapshot(context.targetId);
  return published ? createOpenLiveSharedFeed(published, context.roomId) : current;
}
