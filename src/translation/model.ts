import { MsgType, type DanmakuEvent } from '../protocol/types.ts';

export type TranslationProvider = 'mymemory' | 'libretranslate' | 'gemini' | 'openai';
export type TranslationMode = 'original' | 'bilingual' | 'translated';
export type TranslationOutput = 'main' | 'display' | 'gift' | 'gift-only' | 'superchat' | 'guard' | 'obs' | 'review';
export interface TranslationDisplay { language: string; mode: TranslationMode }
export interface TranslationSettings {
  enabled: boolean;
  provider: TranslationProvider;
  source: string;
  target: string;
  endpoint: string;
  model: string;
  glossary: string;
  prompt: string;
  outputs: Partial<Record<TranslationOutput, TranslationDisplay>>;
  speech: 'original' | 'translated';
}
export const DEFAULT_TRANSLATION_SETTINGS: TranslationSettings = {
  enabled: false, provider: 'mymemory', source: 'auto', target: 'zh-CN',
  endpoint: '', model: '', glossary: '', prompt: '', outputs: {}, speech: 'original',
};
export interface TranslationResult {
  key: string; eventKey: string; source: string; target: string; text: string; createdAt: number;
}
export const TRANSLATION_LANGUAGES = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'ru', 'pt'] as const;
export function translationEventKey(event: DanmakuEvent): string {
  return JSON.stringify([event.roomId, event.id, event.ts]);
}
export function translationText(event: DanmakuEvent): string {
  if (event.danmuDeleted || event.scDeleted || event.emoticon) return '';
  if (event.msgType === MsgType.SuperChat) return (event.sc?.message ?? event.text ?? '').trim();
  if (event.msgType !== MsgType.Danmu) return '';
  const text = event.text?.trim() ?? '';
  let words = text;
  for (const token of Object.keys(event.emotes ?? {})) words = words.split(token).join('');
  return /[\p{L}\p{N}]/u.test(words) ? text : '';
}
export function translationConfigKey(settings: TranslationSettings): string {
  return JSON.stringify([settings.provider, settings.source, settings.endpoint, settings.model, settings.glossary, settings.prompt]);
}
export function translationKey(event: DanmakuEvent, target: string, settings: TranslationSettings): string {
  return JSON.stringify([translationEventKey(event), translationText(event), target, translationConfigKey(settings)]);
}
export function translationDisplay(settings: TranslationSettings, output: TranslationOutput): TranslationDisplay {
  return settings.outputs[output] ?? { language: settings.target, mode: 'bilingual' };
}
/** 短弹幕按文字系统判断；同属拉丁字母的语言交由服务识别。 */
export function detectTranslationLanguage(text: string): string | undefined {
  if (/[\u3040-\u30ff]/u.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/u.test(text)) return 'ko';
  if (/[\u4e00-\u9fff]/u.test(text)) return 'zh-CN';
  if (/[\u0400-\u04ff]/u.test(text)) return 'ru';
  return undefined;
}
export function sameTranslationLanguage(a: string, b: string): boolean {
  return a === b; // 简繁中文可相互转换。
}
export function protectTranslationTokens(text: string, emotes: string[] = []) {
  const values: string[] = [];
  const escaped = emotes.filter(Boolean).sort((a,b) => b.length-a.length).map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp([...escaped, 'https?:\\/\\/[^\\s]+', '@[^\\s@]+', '\\p{Extended_Pictographic}(?:[\\uFE0F\\u200D]\\p{Extended_Pictographic}?)*'].join('|'), 'gu');
  const protectedText = text.replace(pattern, value => { values.push(value); return `__KEEP_${values.length - 1}__`; });
  return { text: protectedText, restore(value: string) {
    for (let index = 0; index < values.length; index++) {
      const token = `__KEEP_${index}__`;
      if (!value.includes(token)) throw new Error('tokens');
      value = value.split(token).join(values[index]);
    }
    return value;
  } };
}
