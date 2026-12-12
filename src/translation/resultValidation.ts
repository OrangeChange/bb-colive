import { stripUnexpectedTranslationTokens, toSimplified } from "./model.ts";
import { Converter } from "opencc-js";
import { detectAll } from "tinyld";
import type { TranslationResult } from "./model.ts";

export const translationLanguageName = (language: string) =>
  ({
    "zh-CN": "Simplified Chinese",
    "zh-TW": "Traditional Chinese",
    en: "English",
    ja: "Japanese",
    ko: "Korean",
    auto: "the detected source language",
  })[language] ?? language;
export const isTranslationResultError = (code: string) =>
  code === "resultLanguage" || code === "resultUntranslated";
let traditional: ReturnType<typeof Converter> | undefined;
const clean = (text: string) =>
  text.replace(/__KEEP_\d+__|https?:\/\/\S+|@[\p{L}\p{N}_-]+/gu, "").trim();

/** 只拒绝有明确语种证据的结果，短词、专名和共用汉字保持可用。 */
export function translationResultIssue(
  source: string,
  result: string,
  target: string,
): string | undefined {
  const text = clean(result),
    input = clean(source);
  const han = (text.match(/\p{Script=Han}/gu) ?? []).length;
  const kana = (text.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) ?? [])
    .length;
  const hangul = (text.match(/\p{Script=Hangul}/gu) ?? []).length;
  const cyrillic = (text.match(/\p{Script=Cyrillic}/gu) ?? []).length;
  const latin = (text.match(/\p{Script=Latin}/gu) ?? []).length;
  const letters = han + kana + hangul + cyrillic + latin;
  if (letters < 8) return;
  if (
    (target === "zh-CN" || target === "zh-TW") &&
    han >= 10 &&
    !kana &&
    !hangul
  ) {
    const converted = target === "zh-CN" ? toSimplified(text)
      : (traditional ??= Converter({ from: "cn", to: "t" }))(text);
    const chars = [...text],
      translated = [...converted];
    if (chars.filter((char, index) => char !== translated[index]).length >= 3)
      return "resultLanguage";
  }
  if (cyrillic >= 8 && cyrillic > letters * 0.65) return "resultLanguage";
  if (target !== "ja" && kana >= 3 && han + kana > letters * 0.65)
    return "resultLanguage";
  if (target !== "ko" && hangul >= 6 && hangul > letters * 0.65)
    return "resultLanguage";
  if ((target === "en" || target === "ko") && han >= 10 && han > letters * 0.8)
    return "resultLanguage";
  if (target === "ja" && !kana && han >= 10 && han > letters * 0.8) {
    const chinese = /欢迎大家|歡迎大家|咱们|你们|我们|[吗这们]|[吗這們]/u.test(
      text,
    );
    if (chinese)
      return input === text ? "resultUntranslated" : "resultLanguage";
  }
  if (latin >= 25 && latin > letters * 0.85 && text.split(/\s+/).length >= 6) {
    const detected = detectAll(text)[0];
    // 句法词区分完整语句与英文作品名、礼物名。
    const sentence =
      /\b(i|you|we|they|is|are|was|were|will|can|have|has|to|for|this|that|thank)\b/gi;
    const grammar = (text.match(sentence) ?? []).length;
    const otherGrammar = (
      text.match(
        /\b(le|la|les|de|des|est|vous|pour|une|der|die|das|und|ist|ein|que|los|las|una)\b/gi,
      ) ?? []
    ).length;
    const foreign =
      detected &&
      detected.lang !== "en" &&
      detected.accuracy >= 0.3 &&
      otherGrammar >= 2 &&
      /[.!?。！？]/u.test(text);
    if ((target !== "en" && detected?.lang === "en" && grammar >= 2) || foreign)
      return input === text ? "resultUntranslated" : "resultLanguage";
  }
}
const checked = new WeakMap<TranslationResult, boolean>();
export function validTranslationResult(
  result: TranslationResult | undefined,
  names: string[] = [],
) {
  if (!result || !result.text) return undefined;
  const original = result;
  const text = stripUnexpectedTranslationTokens(result.source, result.text);
  if (!text) return undefined;
  if (text !== result.text) result = {...result, text};
  const ignored = names.filter(
    (name) =>
      name && result.source.includes(name) && result.text.includes(name),
  );
  if (ignored.length) {
    const strip = (value: string) =>
      ignored.reduce((text, name) => text.split(name).join(""), value);
    return translationResultIssue(
      strip(result.source),
      strip(result.text),
      result.target,
    )
      ? undefined
      : result;
  }
  let valid = checked.get(original);
  if (valid === undefined) {
    valid = !translationResultIssue(result.source, result.text, result.target);
    checked.set(original, valid);
  }
  return valid ? result : undefined;
}
