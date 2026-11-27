/** 逐条渲染时只使用当前事件中身份一致的资源。 */
export function sharedFeedMedia(url: string, event: Record<string, any>): string | undefined {
  const avatar = url.match(/^https:\/\/workers\.laplace\.cn\/bilibili\/avatar\/(\d+)(?:\?|$)/);
  if (avatar && !/[?&]isRoom=1(?:&|$)/.test(url)) {
    const user = [event, event.reply, event.receiver].find(user => user && String(user.uid) === avatar[1]);
    return user?.avatar || user?.face || undefined;
  }
  const gift = url.match(/^https:\/\/workers\.laplace\.cn\/bilibili\/room-gift-config\/([^?]+)\?[^#]*\bgift=([^&#]+)/);
  if (gift && gift[1] === String(event.origin) && gift[2] === String(event.giftId)) return event.giftIcon || undefined;
}
