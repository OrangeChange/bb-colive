import { projectBlivechatEvent } from './projection.ts';
import type { DanmakuEvent } from '../../protocol/types.ts';

const currencyFormats = [2, 1, 0].map(minimumFractionDigits => new Intl.NumberFormat('zh-CN', { minimumFractionDigits }));

/** 与来源运行时的普通会员消息一致；开通数量等原始事实不变。 */
export function projectBlivechatSharedEvent(event: DanmakuEvent, roomId: number | null) {
  const projection = projectBlivechatEvent(event, { roomId: roomId ?? event.roomId, generation: 0 }, 1, event.ts);
  if (projection && (projection.kind === 'gift' || projection.kind === 'superchat') && !projection.priceText) {
    const price=projection.price ?? 0;
    return { ...projection, priceText:`CN¥${currencyFormats[price < 10 ? 0 : price < 100 ? 1 : 2].format(price)}` };
  }
  if (projection?.kind === 'text' && Number(event.danmuRepeatCount ?? 0) > 1) return { ...projection, contentParts: [...(projection.contentParts ?? []), { type: 'text' as const, text: ` ×${event.danmuRepeatCount}` }] };
  return projection?.kind === 'membership' ? { ...projection, membershipTitle: '新会员' } : projection;
}
