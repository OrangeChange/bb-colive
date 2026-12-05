import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
import { translationEventKey } from "./model.ts";

export interface ConversationReference {
  eventId: string;
  eventKey: string;
  speaker: string;
  name?: string;
  text: string;
  hint: "reply_candidate" | "same_speaker" | "shared_words" | "recent";
  repetitions: number;
  seconds_before: number;
}
export interface TranslationConversation {
  speaker?: string;
  replying_to?: string;
  references: ConversationReference[];
}
interface Entry {
  key: string;
  id: string;
  roomId: number;
  ts: number;
  received: number;
  uid?: string;
  name?: string;
  text: string;
}
const WINDOW_MS = 90_000;
const common = new Set(
  "这个 那个 可以 不是 就是 这么 什么 他们 我们 你们 好像 觉得 可能 哈哈 真的 一下 一个 怎么 这样 那样 的话 还是 但是 因为 所以 不用 没有 不会 this that the and for you with have".split(
    " ",
  ),
);
function words(text: string) {
  const result = new Set<string>();
  for (const part of text
    .toLowerCase()
    .match(/[\p{Script=Han}]+|[a-z0-9_]{2,}/gu) ?? []) {
    const tokens = /^[a-z0-9_]+$/.test(part)
      ? [part]
      : Array.from({ length: part.length - 1 }, (_, index) =>
          part.slice(index, index + 2),
        );
    for (const token of tokens) if (!common.has(token)) result.add(token);
  }
  return result;
}
/** 仅保存短期原文；关联提示是候选依据，不保存模型推断的话题。 */
export function createRecentConversation(now: () => number = Date.now) {
  let entries: Entry[] = [];
  const prune = () => {
    entries = entries.filter((entry) => now() - entry.received <= WINDOW_MS);
  };
  return {
    record(event: DanmakuEvent) {
      prune();
      if (
        ![MsgType.Danmu, MsgType.SuperChat].includes(event.msgType) ||
        event.emoticon ||
        event.scDeleteIds?.length ||
        event.recallTarget ||
        event.danmuDeleted ||
        event.scDeleted
      )
        return;
      const text = (event.sc?.message ?? event.text ?? "").trim();
      if (!text || text.length > 1000 || now() - event.ts > WINDOW_MS) return;
      const key = translationEventKey(event);
      if (entries.some((entry) => entry.key === key)) return;
      entries.push({
        key,
        id: event.id,
        roomId: event.roomId,
        ts: event.ts,
        received: now(),
        uid:
          event.user?.uid && event.user.uid !== "0"
            ? event.user.uid
            : undefined,
        name: event.user?.uname,
        text,
      });
      if (entries.length > 80) {
        const seen = new Set<string>();
        let duplicate = -1;
        for (let index = entries.length - 1; index >= 0; index--) {
          const textKey = `${entries[index].roomId}:${entries[index].text}`;
          if (seen.has(textKey)) {
            duplicate = index;
            break;
          }
          seen.add(textKey);
        }
        entries.splice(duplicate < 0 ? 0 : duplicate, 1);
      }
    },
    select(event: DanmakuEvent): TranslationConversation | undefined {
      prune();
      if (![MsgType.Danmu, MsgType.SuperChat].includes(event.msgType)) return;
      const key = translationEventKey(event);
      const currentIndex = entries.findIndex(entry => entry.key === key);
      const prior = entries
        .filter(
          (entry, index) =>
            entry.roomId === event.roomId &&
            entry.key !== key &&
            (currentIndex >= 0 ? index < currentIndex && entry.ts <= event.ts : entry.ts < event.ts) &&
            event.ts - entry.ts <= WINDOW_MS,
        )
        .reverse();
      const currentWords = words(event.sc?.message ?? event.text ?? "");
      const reply = event.replyTo?.uid;
      const uid = event.user?.uid;
      const candidates: {
        entry: Entry;
        hint: ConversationReference["hint"];
      }[] = [];
      const add = (
        list: Entry[],
        hint: ConversationReference["hint"],
        count: number,
      ) => {
        let added = 0;
        for (const entry of list) {
          if (added >= count) break;
          if (candidates.some((item) => item.entry.text === entry.text))
            continue;
          candidates.push({ entry, hint });
          added++;
        }
      };
      if (reply && reply !== "0")
        add(
          prior.filter((entry) => entry.uid === reply),
          "reply_candidate",
          1,
        );
      add(
        prior.filter((entry) =>
          [...words(entry.text)].some((word) => currentWords.has(word)),
        ),
        "shared_words",
        2,
      );
      if (uid && uid !== "0")
        add(
          prior.filter((entry) => entry.uid === uid),
          "same_speaker",
          1,
        );
      const selected = candidates.slice(0, 4);
      const recentTexts = new Set(selected.map((item) => item.entry.text));
      for (const entry of prior) {
        if (selected.length >= 8) break;
        if (event.ts - entry.ts > 20_000 || recentTexts.has(entry.text))
          continue;
        selected.push({ entry, hint: "recent" });
        recentTexts.add(entry.text);
      }
      let remaining = 800;
      const bounded = selected
        .filter(({ entry }) => {
          if (entry.text.length > remaining) return false;
          remaining -= entry.text.length;
          return true;
        })
        .sort((a, b) => a.entry.ts - b.entry.ts);
      if (!bounded.length) return;
      const speakers = new Map<string, string>();
      const speaker = (id: string) => {
        if (!speakers.has(id)) speakers.set(id, `speaker${speakers.size + 1}`);
        return speakers.get(id)!;
      };
      const currentSpeaker = uid && uid !== "0" ? speaker(uid) : undefined;
      const replyingTo = reply && reply !== "0" ? speaker(reply) : undefined;
      return {
        speaker: currentSpeaker,
        replying_to: replyingTo,
        references: bounded.map(({ entry, hint }) => ({
          eventId: entry.id,
          eventKey: entry.key,
          speaker: speaker(entry.uid ?? entry.key),
          name: entry.name,
          text: entry.text,
          hint,
          repetitions: prior.filter((other) => other.text === entry.text)
            .length,
          seconds_before: Math.round((event.ts - entry.ts) / 1000),
        })),
      };
    },
    removeIds(roomId: number, ids: string[]) {
      entries = entries.filter(
        (entry) => entry.roomId !== roomId || !ids.includes(entry.id),
      );
    },
    clear() {
      entries = [];
    },
  };
}
