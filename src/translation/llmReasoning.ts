import type {
  TranslationSettings,
  TranslationReasoningProfile,
} from "./model.ts";
import { cachedLlmModels, llmModel, llmService } from "./llmModels.ts";

/** 已知原生型号的最低推理参数。 */
export function translationReasoning(
  provider: string,
  model: string,
): Record<string, unknown> {
  if (provider === "gemini") {
    const minimal =
      /^(?:gemini-3\.6-flash|gemini-3\.5-flash(?:-lite)?|gemini-3\.1-flash-lite|gemini-3-flash-preview|gemini-flash-lite-latest)(?:$|-\d)/.test(
        model,
      );
    const low =
      /^(?:gemini-3\.[78]-flash|gemini-3(?:\.1)?-pro-preview|gemini-4-(?:neon|hydrogen|argon|carbon)|gemini-flash-latest)(?:$|-\d)/.test(
        model,
      );
    if (minimal || low)
      return {
        generationConfig: {
          thinkingConfig: { thinkingLevel: minimal ? "MINIMAL" : "LOW" },
        },
      };
  }
  if (provider === "openai") {
    if (
      /^(?:gpt-6-(?:luna|sol)|gpt-5\.[1245](?:-mini|-nano)?)(?:$|-\d{4}-)/.test(
        model,
      )
    )
      return { reasoning_effort: "none" };
    if (/^gpt-5(?:-mini|-nano)?(?:$|-\d{4}-)/.test(model))
      return { reasoning_effort: "minimal" };
    if (
      /^(?:gpt-6-astra|gpt-6\.[12]-(?:astra|sol|terra)|o[134](?:-mini)?)(?:$|-\d{4}-)/.test(
        model,
      )
    )
      return { reasoning_effort: "low" };
  }
  if (provider === "claude") {
    if (/^claude-sonnet-5-5(?:$|-\d{8}$)/.test(model))
      return {
        thinking: { type: "between_tools" },
        output_config: { effort: "low" },
      };
    if (
      /^claude-(?:(?:fable|mythos)-5(?:-[12])?|mythos-preview|opus-5-5)(?:$|-\d{8}$)/.test(
        model,
      )
    )
      return {
        thinking: { type: "adaptive" },
        output_config: { effort: "low" },
      };
    if (/^claude-(?:haiku-5-5|(?:opus|sonnet)-5)(?:$|-\d{8}$)/.test(model))
      return {
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
      };
    if (
      /^claude-(?:opus-4(?:-[15678])?|sonnet-4(?:-[56])?|haiku-4-5)(?:$|-\d{8}$)/.test(
        model,
      )
    )
      return { thinking: { type: "disabled" } };
  }
  return {};
}

export interface TranslationReasoningPolicy {
  state: "disabled" | "minimum" | "unneeded" | "unknown";
  parameters: Record<string, unknown>;
  level?: string;
  conflict?: boolean;
}
export function reasoningProfileKey(settings: TranslationSettings) {
  return JSON.stringify([
    settings.provider,
    llmService(settings).endpoint,
    llmModel(settings),
  ]);
}
export function reasoningProfile(
  settings: TranslationSettings,
): TranslationReasoningProfile | undefined {
  return settings.options?.reasoningProfiles?.[reasoningProfileKey(settings)];
}
export function withReasoningProfile(
  settings: TranslationSettings,
  patch: TranslationReasoningProfile,
) {
  const key = reasoningProfileKey(settings);
  return {
    ...settings.options,
    reasoningProfiles: {
      ...settings.options?.reasoningProfiles,
      [key]: { ...reasoningProfile(settings), ...patch },
    },
  };
}
export function reasoningControls(provider: string) {
  return [
    "auto",
    ...(provider === "gemini"
      ? ["gemini-minimal", "gemini-low"]
      : provider === "claude"
        ? ["claude-off", "claude-low", "claude-between-tools"]
        : [
            "openai-none",
            "openai-minimal",
            "openai-low",
            "openrouter",
            "deepseek-off",
            "enable-thinking-off",
            "template-thinking-off",
            "thinking-budget-128",
          ]),
    "non-reasoning",
  ];
}
const unknown = (): TranslationReasoningPolicy => ({
  state: "unknown",
  parameters: {},
});
const off = (
  parameters: Record<string, unknown>,
): TranslationReasoningPolicy => ({ state: "disabled", parameters });
const minimum = (
  parameters: Record<string, unknown>,
  level: string,
): TranslationReasoningPolicy => ({ state: "minimum", parameters, level });
const unneeded = (): TranslationReasoningPolicy => ({
  state: "unneeded",
  parameters: {},
});

export function resolveTranslationReasoning(
  settings: TranslationSettings,
): TranslationReasoningPolicy {
  const model = llmModel(settings),
    service = llmService(settings);
  const profile = reasoningProfile(settings);
  const control = profile?.control ?? "auto";
  let host = "";
  try {
    host = new URL(service.endpoint).hostname.toLowerCase();
  } catch {
    return unknown();
  }
  const capability =
    cachedLlmModels(settings)?.find((row) => row.id === model)?.reasoning ??
    profile?.capability;
  const openrouter =
    (host === "openrouter.ai" && !service.official) || control === "openrouter";
  if (openrouter && settings.provider === "gemini") return unknown();
  if (
    openrouter &&
    capability &&
    control !== "auto" &&
    control !== "openrouter"
  )
    return { ...unknown(), conflict: true };
  if (
    capability?.mandatory === true &&
    [
      "non-reasoning",
      "openai-none",
      "claude-off",
      "claude-between-tools",
      "deepseek-off",
      "enable-thinking-off",
      "template-thinking-off",
    ].includes(control)
  )
    return { ...unknown(), conflict: true };

  if (!reasoningControls(settings.provider).includes(control)) return unknown();
  if (control === "non-reasoning") return unneeded();
  if (control === "openai-none") return off({ reasoning_effort: "none" });
  if (control === "openai-minimal" || control === "openai-low") {
    const level = control === "openai-minimal" ? "minimal" : "low";
    return minimum({ reasoning_effort: level }, level);
  }
  if (control === "gemini-minimal" || control === "gemini-low") {
    const level = control === "gemini-minimal" ? "MINIMAL" : "LOW";
    return minimum(
      { generationConfig: { thinkingConfig: { thinkingLevel: level } } },
      level,
    );
  }
  if (control === "claude-off" || control === "deepseek-off")
    return off({ thinking: { type: "disabled" } });
  if (control === "claude-between-tools")
    return off({
      thinking: { type: "between_tools" },
      output_config: { effort: "low" },
    });
  if (control === "claude-low")
    return minimum(
      { thinking: { type: "adaptive" }, output_config: { effort: "low" } },
      "low",
    );
  if (control === "enable-thinking-off") return off({ enable_thinking: false });
  if (control === "template-thinking-off")
    return off({ chat_template_kwargs: { enable_thinking: false } });
  if (control === "thinking-budget-128")
    return minimum({ thinking_budget: 128 }, "128");
  if (openrouter) {
    const encode = (level: string): TranslationReasoningPolicy => {
      const disabled = level === "none";
      const parameters =
        settings.provider === "claude"
          ? disabled
            ? { thinking: { type: "disabled" } }
            : {
                thinking: { type: "adaptive" },
                output_config: { effort: level },
              }
          : { reasoning: disabled ? { enabled: false } : { effort: level } };
      return disabled ? off(parameters) : minimum(parameters, level);
    };
    if (capability?.mandatory === false) return encode("none");
    const efforts = capability?.supportedEfforts;
    if (efforts === null)
      return capability?.mandatory === true ? encode("minimal") : unknown();
    if (Array.isArray(efforts)) {
      const level = [
        "none",
        "minimal",
        "low",
        "medium",
        "high",
        "xhigh",
        "max",
      ].find(
        (value) =>
          efforts.includes(value) &&
          (value !== "none" || capability?.mandatory !== true),
      );
      if (level) return encode(level);
    }
    return unknown();
  }
  if (host === "api.deepseek.com") {
    if (
      (settings.provider === "openai" || settings.provider === "claude") &&
      /^(deepseek-flash|deepseek-v4-pro)$/.test(model)
    )
      return off({ thinking: { type: "disabled" } });
    return unknown();
  }
  if (
    settings.provider === "openai" &&
    ([
      "dashscope.aliyuncs.com",
      "dashscope-intl.aliyuncs.com",
      "dashscope-us.aliyuncs.com",
    ].includes(host) ||
      host.endsWith(".maas.aliyuncs.com"))
  ) {
    const hybridQwen =
      /^(?:qwen3\.[567]-(?:plus|flash)|qwen3\.8-(?:max|flash)|qwen4-max|qwen-(?:plus|flash))(?:$|-latest$|-\d[\d-]*$)/.test(
        model,
      ) ||
      [
        "qwen3.7-max",
        "qwen3.7-max-2026-05-20",
        "qwen3.7-max-2026-06-08",
      ].includes(model);
    if (
      hybridQwen ||
      /^(?:deepseek-v4(?:\.1)?-(?:pro|flash)|glm-5(?:\.[12])?(?:-fast-preview)?|kimi-k(?:2\.[56]|3(?:\.1-pro)?))(?:$|-\d[\d-]*$)/.test(
        model,
      )
    )
      return off({ enable_thinking: false });
    return unknown();
  }
  if (
    settings.provider === "openai" &&
    ["api.siliconflow.cn", "api.siliconflow.com"].includes(host)
  ) {
    if (/^(?:Pro\/)?deepseek-ai\/DeepSeek-V4(?:-Flash)?$/.test(model))
      return off({ enable_thinking: false });
    return unknown();
  }
  const parameters = translationReasoning(settings.provider, model);
  if (Object.keys(parameters).length) {
    const p = parameters as any;
    if (
      p.reasoning_effort === "none" ||
      p.thinking?.type === "disabled" ||
      p.thinking?.type === "between_tools"
    )
      return off(parameters);
    return minimum(
      parameters,
      p.reasoning_effort ??
        p.generationConfig?.thinkingConfig?.thinkingLevel ??
        p.output_config?.effort,
    );
  }
  if (
    (settings.provider === "openai" && /^gpt-4(?:[o.-]|$)/.test(model)) ||
    (settings.provider === "gemini" &&
      /^gemini-2\.0-flash(?:$|-)/.test(model)) ||
    (settings.provider === "claude" && /^claude-3(?:[.-]|$)/.test(model))
  )
    return unneeded();
  return unknown();
}
