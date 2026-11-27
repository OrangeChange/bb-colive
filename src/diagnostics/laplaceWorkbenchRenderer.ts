import { createLaplaceSharedFeed } from '../compat/laplace/LaplaceSharedFeed';
import { laplaceThemeRuntime } from '../compat/laplace/runtime';
import type { CompatibleEventSurfaceContext } from '../compat/CompatibleEventRenderer';

export function resolveIsolatedLaplaceMain(context: CompatibleEventSurfaceContext) {
  const current = laplaceThemeRuntime.resolve(context);
  if (!current || context.target !== 'live' || context.placement !== 'main') return current;
  const published = laplaceThemeRuntime.snapshot(context.targetId);
  return published ? createLaplaceSharedFeed(published, context.roomId) : current;
}
