import type {
  TranslationSettings,
  TranslationReasoningCapability,
} from "./model.ts";
import type { TranslationHttpRequest } from "./providers.ts";
export const LLM_SERVICES = {
  openai: { endpoint: "https://api.openai.com/v1", model: "gpt-6-luna" },
  gemini: {
    endpoint: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-3.6-flash",
  },
  claude: {
    endpoint: "https://api.anthropic.com/v1",
    model: "claude-haiku-5-5",
  },
} as const;
export type LlmProvider = keyof typeof LLM_SERVICES;
export type LlmModel = {
  id: string;
  name: string;
  reasoning?: TranslationReasoningCapability;
  supportedParameters?: string[];
};
export function isLlm(provider: string): provider is LlmProvider {
  return provider in LLM_SERVICES;
}
export function llmService(
  settings: Pick<TranslationSettings, "provider" | "endpoint" | "options">,
) {
  const service = isLlm(settings.provider)
    ? LLM_SERVICES[settings.provider]
    : undefined;
  const endpoint = settings.endpoint.trim().replace(/\/+$/, "");
  const official =
    !!service &&
    settings.options?.apiSource !== "custom" &&
    (!endpoint || endpoint === service.endpoint);
  return { official, endpoint: official ? service!.endpoint : endpoint };
}
export function llmModel(settings: TranslationSettings) {
  return (
    settings.model.trim() ||
    (llmService(settings).official && isLlm(settings.provider)
      ? LLM_SERVICES[settings.provider].model
      : "")
  );
}
const lists = new Map<string, { models?: LlmModel[] }>();
const cacheKey = (settings: TranslationSettings) =>
  JSON.stringify([settings.provider, llmService(settings).endpoint]);
export function cachedLlmModels(settings: TranslationSettings) {
  return lists.get(cacheKey(settings))?.models;
}
export function clearLlmModels(settings: TranslationSettings) {
  for (const key of lists.keys())
    if (JSON.parse(key)[0] === settings.provider) lists.delete(key);
}
const nonText =
  /(?:embedding|embed-|imagen|image|nano-banana|dall-e|whisper|tts|transcrib|realtime|audio|lyria|veo-|robotics|computer-use|deep-research|antigravity|moderation)/i;
export async function loadLlmModels(
  settings: TranslationSettings,
  transport: (request: TranslationHttpRequest) => Promise<unknown>,
  refresh = false,
): Promise<LlmModel[]> {
  if (!isLlm(settings.provider)) throw Error("configure");
  const { endpoint } = llmService(settings);
  if (!endpoint) throw Error("configure");
  const cached = cachedLlmModels(settings);
  if (cached && !refresh) return cached;
  const entry = { models: cached };
  lists.set(cacheKey(settings), entry);
  const rows = new Map<string, LlmModel>();
  const cursors = new Set<string>();
  let cursor = "";
  do {
    const url = new URL(`${endpoint}/models`);
    if (settings.provider === "gemini") {
      url.searchParams.set("pageSize", "1000");
      if (cursor) url.searchParams.set("pageToken", cursor);
    } else if (settings.provider === "claude") {
      url.searchParams.set("limit", "1000");
      if (cursor) url.searchParams.set("after_id", cursor);
    } else if (cursor) url.searchParams.set("after", cursor);
    const value = (await transport({
      provider: settings.provider,
      method: "GET",
      url: url.toString(),
      options: settings.options,
    })) as any;
    const models = settings.provider === "gemini" ? value?.models : value?.data;
    if (!Array.isArray(models)) throw Error("modelsUnavailable");
    for (const model of models) {
      const id =
        settings.provider === "gemini"
          ? model.name?.replace(/^models\//, "")
          : model.id;
      if (
        typeof id !== "string" ||
        !id ||
        nonText.test(id) ||
        model.lifecycle === "retired"
      )
        continue;
      if (
        settings.provider === "gemini" &&
        (!Array.isArray(model.supportedGenerationMethods) ||
          !model.supportedGenerationMethods.includes("generateContent"))
      )
        continue;
      const name = model.displayName ?? model.display_name ?? id;
      const reasoning = model.reasoning;
      rows.set(id, {
        id,
        name: typeof name === "string" ? name : id,
        ...(reasoning && typeof reasoning === "object"
          ? {
              reasoning: {
                ...(reasoning.supported_efforts === null
                  ? { supportedEfforts: null }
                  : Array.isArray(reasoning.supported_efforts)
                    ? {
                        supportedEfforts: reasoning.supported_efforts.filter(
                          (v: unknown) => typeof v === "string",
                        ),
                      }
                    : {}),
                ...(typeof reasoning.mandatory === "boolean"
                  ? { mandatory: reasoning.mandatory }
                  : {}),
              },
            }
          : {}),
        ...(Array.isArray(model.supported_parameters)
          ? {
              supportedParameters: model.supported_parameters.filter(
                (v: unknown) => typeof v === "string",
              ),
            }
          : {}),
      });
    }
    cursor =
      settings.provider === "gemini"
        ? (value.nextPageToken ?? "")
        : value.has_more
          ? (value.last_id ?? models[models.length - 1]?.id)
          : "";
    if (value.has_more && !cursor) throw Error("modelsUnavailable");
    if (cursor && cursors.has(cursor)) throw Error("modelsUnavailable");
    if (cursor) cursors.add(cursor);
  } while (cursor);
  const result = [...rows.values()];
  if (lists.get(cacheKey(settings)) === entry) entry.models = result;
  return result;
}
