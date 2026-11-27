import { createBlivechatSharedFeed } from '../compat/blivechat/BlivechatSharedFeed';
import { blivechatThemeRuntime } from '../compat/blivechat/runtime';
import type { CompatibleEventSurfaceContext } from '../compat/CompatibleEventRenderer';
import { createOpenLiveSharedFeed } from '../compat/openlive/OpenLiveSharedFeed';
import { openLiveThemeRuntime } from '../compat/openlive/runtime';

export function resolveIsolatedBlivechatMain(context: CompatibleEventSurfaceContext) {
  const current = blivechatThemeRuntime.resolve(context);
  if (!current || context.target !== 'live' || context.placement !== 'main') return current;
  const published = blivechatThemeRuntime.snapshot(context.targetId);
  return published ? createBlivechatSharedFeed(published, context.roomId) : current;
}

export function resolveIsolatedOpenLiveMain(context: CompatibleEventSurfaceContext) {
  const current = openLiveThemeRuntime.resolve(context);
  if (!current || context.target !== 'live' || context.placement !== 'main') return current;
  const published = openLiveThemeRuntime.snapshot(context.targetId);
  return published ? createOpenLiveSharedFeed(published, context.roomId) : current;
}
