export interface TranslationUsage {
  provider: string;
  model: string;
  responses: number;
  inputReportedResponses: number;
  cacheReportedResponses: number;
  cacheHitResponses: number;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteInputTokens: number;
  reasoningReportedResponses: number;
  reasoningTokens: number;
  lastReasoningState?: string;
  lastReasoningLevel?: string;
}

const totals = new Map<string, TranslationUsage>();
const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** 仅统计平台返回用量，不保存正文、上下文或凭据。 */
export function recordTranslationUsage(
  provider: string,
  model: string,
  response: any,
  reasoning?: { state: string; level?: string },
) {
  if (!["gemini", "openai", "claude"].includes(provider)) return;
  const key = JSON.stringify([provider, model]);
  const row = totals.get(key) ?? {
    provider,
    model,
    responses: 0,
    inputReportedResponses: 0,
    cacheReportedResponses: 0,
    cacheHitResponses: 0,
    inputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteInputTokens: 0,
    reasoningReportedResponses: 0,
    reasoningTokens: 0,
  };
  row.responses++;
  row.lastReasoningState = reasoning?.state;
  row.lastReasoningLevel = reasoning?.level;
  const usage =
    provider === "gemini" ? response?.usageMetadata : response?.usage;
  const read =
    provider === "gemini"
      ? usage?.cachedContentTokenCount
      : provider === "claude"
        ? usage?.cache_read_input_tokens
        : usage?.prompt_tokens_details?.cached_tokens;
  const write =
    provider === "claude" ? usage?.cache_creation_input_tokens : undefined;
  const input =
    provider === "gemini"
      ? usage?.promptTokenCount
      : provider === "claude"
        ? usage?.input_tokens
        : usage?.prompt_tokens;
  const thoughts =
    provider === "gemini"
      ? usage?.thoughtsTokenCount
      : provider === "openai"
        ? usage?.completion_tokens_details?.reasoning_tokens
        : undefined;
  if (count(thoughts)) {
    row.reasoningReportedResponses++;
    row.reasoningTokens += thoughts;
  }
  if (count(input)) {
    row.inputReportedResponses++;
    row.inputTokens +=
      input +
      (provider === "claude"
        ? (count(read) ? read : 0) + (count(write) ? write : 0)
        : 0);
  }
  if (count(read)) {
    row.cacheReportedResponses++;
    row.cacheHitResponses += Number(read > 0);
    row.cachedInputTokens += read;
  }
  if (count(write)) row.cacheWriteInputTokens += write;
  totals.delete(key);
  totals.set(key, row);
  if (totals.size > 100) totals.delete(totals.keys().next().value!);
}

export function translationUsage(): TranslationUsage[] {
  return [...totals.values()].map((row) => ({ ...row }));
}

export function resetTranslationUsage() {
  totals.clear();
}
