import { isLlm, llmService } from "./llmModels.ts";
import type { TranslationProvider, TranslationSettings } from "./model.ts";

interface ApiResources {
  console?: string;
  docs: string;
  pricing?: string;
}

const resources: Partial<Record<TranslationProvider, ApiResources>> = {
  mymemory: {
    docs: "https://mymemory.translated.net/doc/spec.php",
    pricing: "https://mymemory.translated.net/doc/usagelimits.php",
  },
  libretranslate: { docs: "https://docs.libretranslate.com/" },
  deepl: {
    console: "https://www.deepl.com/your-account/keys",
    docs: "https://developers.deepl.com/docs",
    pricing: "https://support.deepl.com/hc/en-us/articles/360021200939-DeepL-API-plans",
  },
  google: {
    console: "https://console.cloud.google.com/apis/credentials",
    docs: "https://cloud.google.com/translate/docs",
    pricing: "https://cloud.google.com/translate/pricing",
  },
  microsoft: {
    console: "https://portal.azure.com/",
    docs: "https://learn.microsoft.com/azure/ai-services/translator/",
    pricing: "https://azure.microsoft.com/pricing/details/translator/",
  },
  baidu: {
    console: "https://api.fanyi.baidu.com/manage/developer",
    docs: "https://api.fanyi.baidu.com/doc/11",
    pricing: "https://api.fanyi.baidu.com/product/11",
  },
  youdao: {
    console: "https://ai.youdao.com/console/",
    docs: "https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html",
    pricing: "https://ai.youdao.com/DOCSIRMA/html/trans/price/wbfy/index.html",
  },
  caiyun: {
    console: "https://platform.caiyunapp.com/",
    docs: "https://docs.caiyunapp.com/lingocloud-api/index.html",
    pricing: "https://docs.caiyunapp.com/lingocloud-api/index.html#申请访问令牌",
  },
  openai: {
    console: "https://platform.openai.com/api-keys",
    docs: "https://developers.openai.com/api/docs",
    pricing: "https://openai.com/api/pricing/",
  },
  gemini: {
    console: "https://aistudio.google.com/apikey",
    docs: "https://ai.google.dev/gemini-api/docs",
    pricing: "https://ai.google.dev/gemini-api/docs/pricing",
  },
  claude: {
    console: "https://platform.claude.com/settings/keys",
    docs: "https://platform.claude.com/docs/en/api/overview",
    pricing: "https://platform.claude.com/docs/en/about-claude/pricing",
  },
};

export function translationServiceResources(settings: Pick<TranslationSettings, "provider"> & Partial<Pick<TranslationSettings, "endpoint" | "options">>): ApiResources | undefined {
  if (isLlm(settings.provider) && !llmService({ ...settings, endpoint: settings.endpoint ?? "" }).official) return undefined;
  if (settings.provider === "google" && settings.options?.edition === "advanced")
    return { ...resources.google!, console: "https://console.cloud.google.com/iam-admin/serviceaccounts" };
  if (settings.provider === "libretranslate" && settings.endpoint?.replace(/\/+$/, "") === "https://libretranslate.com")
    return { ...resources.libretranslate!, console: "https://portal.libretranslate.com/" };
  return resources[settings.provider];
}
