import type { CompatibleEventRenderWithRoot } from '../CompatibleEventRenderer';
import type { DanmakuEvent } from '../../protocol/types';

/** 只合并现场共享列表中完全由原生回退组成的分区。 */
export function isBlcNativePartition(
  render: CompatibleEventRenderWithRoot | undefined,
  events: readonly DanmakuEvent[],
  indices: readonly number[],
  liveLayout: boolean,
): boolean {
  if (!liveLayout || !['blivechat-shared-feed', 'openlive-shared-feed'].includes(render?.rootProps?.rendererMode ?? '')) return false;
  let hasFallback = false;
  for (const index of indices) {
    const decision = render?.eventDecision?.(events[index]);
    if (decision === 'omit') continue;
    if (decision !== 'fallback') return false;
    hasFallback = true;
  }
  return hasFallback;
}
