import type { DebugTestConfig, DebugIssue } from "./debugModel.ts";
import type { RoomEmoticonPackage } from "../protocol/danmakuSendingModel.ts";

export async function prepareDebugMediaResources(
  config: DebugTestConfig,
  ids: readonly string[],
  load: () => Promise<readonly RoomEmoticonPackage[]>,
) {
  const next = structuredClone(config);
  const issues: DebugIssue[] = [];
  const events = next.events.filter((event) => ids.includes(event.id) && ["emoticon", "mixedText"].includes(event.type));
  if (!events.length) return { config: next, issues };
  let packages: readonly RoomEmoticonPackage[];
  try { packages = await load(); }
  catch {
    return { config: next, issues: events.map((event) => ({ key: "debugPanel.mediaLoadFailed", eventId: event.id })) };
  }
  const catalog = packages.flatMap((pack) => pack.emoticons);
  const normalize = (url: string) => url.replace(/^http:/, "https:");
  for (const event of events) {
    const media = event.data.media ?? [];
    const matched = media.map((item) => {
      const official = catalog.find((entry) => item.unique ? entry.unique === item.unique : normalize(entry.url) === normalize(item.url));
      return official && official.textual === (event.type === "mixedText")
        ? { ...item, unique: official.unique, name: event.type === "mixedText" ? (event.data.emoteToken && media.length === 1 && !item.unique ? event.data.emoteToken : item.name) : official.text, url: official.url, width: official.width, height: official.height, textual: official.textual }
        : undefined;
    });
    if (!media.length || matched.some((item) => !item)) issues.push({ key: "debugPanel.mediaMismatch", eventId: event.id });
    else event.data.media = matched.filter((item) => item !== undefined);
  }
  return { config: next, issues };
}
