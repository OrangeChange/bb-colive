import {
  translateText,
  type TranslationTransport,
} from "../translation/providers.ts";
import type { TranslationSettings } from "../translation/model.ts";
import {
  encodeTemplate,
  decodeGeneratedTemplate,
} from "./localizedTemplates.ts";
import type { VoiceLanguage, VoiceTemplate } from "./voiceTypes.ts";

export async function generateVoiceTemplate(
  source: VoiceTemplate,
  language: VoiceLanguage,
  settings: TranslationSettings,
  transport: TranslationTransport,
): Promise<VoiceTemplate> {
  if (language === "zh-CN") return source.map((segment) => ({ ...segment }));
  const { text, tokens } = encodeTemplate(source);
  if (!text.replace(/__FIELD_\d+__/g, "").trim())
    return source.map((segment) => ({ ...segment }));
  const translated = await translateText(
    text,
    language,
    { ...settings, source: "zh-CN" },
    transport,
    tokens,
    "voice-template",
  );
  return decodeGeneratedTemplate(translated, source);
}
