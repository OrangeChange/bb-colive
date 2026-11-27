import { MsgType } from '../../protocol/eventTypeCodes.ts';
import type { DanmakuEvent } from '../../protocol/types.ts';

const canonicalTypes = new Set<number>([
  MsgType.Danmu, MsgType.Interact, MsgType.RedPocketStart, MsgType.RedPocketWinner,
  MsgType.AnchorLotStart, MsgType.AnchorLotAward, MsgType.RoomBlock, MsgType.RoomSilent,
  MsgType.RoomChange, MsgType.LiveStart, MsgType.LiveEnd, MsgType.Warning, MsgType.RoomLock, MsgType.CutOff,
]);

/** 判断可投影性只读取事件种类；完整载荷留到实际呈现时生成。 */
export function canProjectLaplaceEvent(event: DanmakuEvent, roomId: number): boolean {
  if (event.roomId !== roomId || event.isComboUpdate) return false;
  const source = event.laplace;
  if (source?.sourceCommand === 'COMBO_SEND' || source && !source.event && !source.deleteIds) return false;
  if (event.msgType === MsgType.ScDeleted || source?.deleteIds) return true;
  if (source?.event) return source.event.type !== 'notice';
  return canonicalTypes.has(event.msgType) || Boolean(event.gift)
    || event.msgType === MsgType.SuperChat && Boolean(event.sc)
    || event.msgType === MsgType.GuardBuy && Boolean(event.guard);
}
