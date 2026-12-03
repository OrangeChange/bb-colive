/** 本地保留身份；0000 只作为用户入口，不请求平台。 */
export const DEBUG_ROOM_ID = 9_000_000_000_000;
export const isDebugInput = (input: string) => input.trim() === "0000";
export const isDebugRoom = (roomId: unknown) =>
  Number(roomId) === DEBUG_ROOM_ID;
export const debugRoomInput = (input: string) =>
  isDebugInput(input) || isDebugRoom(input);

export function parseDebugResourceRoom(input: string): string | undefined {
  const value = input.trim();
  const id = /^\d+$/.test(value) ? value : value.match(/^(?:https?:\/\/)?(?:m\.)?live\.bilibili\.com\/(?:h5\/)?(\d+)\/?(?:[?#].*)?$/i)?.[1];
  return id && Number(id) > 0 && !isDebugRoom(id) ? id : undefined;
}
