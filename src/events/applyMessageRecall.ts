import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
/** 撤回只更新同房间的原消息，不改变正文、时间或渲染身份。 */
export function applyMessageRecall<T extends DanmakuEvent>(
  events: T[],
  control: DanmakuEvent,
): T[] {
  if (control.msgType !== MsgType.Recall || !control.recallTarget)
    return events;
  return events.map((row) =>
    row.roomId === control.roomId &&
    row.msgType === MsgType.Danmu &&
    row.id === control.recallTarget &&
    !row.danmuDeleted
      ? { ...row, danmuDeleted: true }
      : row,
  );
}
