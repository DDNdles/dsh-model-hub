import {
  THINKING_LEVELS,
  type DshWireProtocol,
  type Modality,
  type ModelDraft,
  type ReasoningEffortsMap,
  type ThinkingLevel,
} from './types.js';

export type ThinkingPresetId = 'off' | 'standard' | 'extended' | 'full' | 'deepseek' | 'anthropic' | 'gemini';

export interface ThinkingPreset {
  readonly id: ThinkingPresetId;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly efforts: ReasoningEffortsMap | undefined;
}

const GEMINI_ONLY_LEVELS: readonly ThinkingLevel[] = ['minimal', 'low', 'medium', 'high'];

export const THINKING_PRESETS: readonly ThinkingPreset[] = [
  {
    id: 'off',
    labelZh: '关闭',
    labelEn: 'Off',
    efforts: undefined,
  },
  {
    id: 'standard',
    labelZh: '标准',
    labelEn: 'Standard',
    efforts: { off: null, low: 'low', medium: 'medium', high: 'high' },
  },
  {
    id: 'extended',
    labelZh: '扩展 (+xHigh)',
    labelEn: 'Extended',
    efforts: { off: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh' },
  },
  {
    id: 'full',
    labelZh: '旗舰 (+Max)',
    labelEn: 'Full (+Max)',
    efforts: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
  },
  {
    id: 'deepseek',
    labelZh: 'DeepSeek',
    labelEn: 'DeepSeek',
    efforts: { low: 'low', high: 'high', max: 'max' },
  },
  {
    id: 'anthropic',
    labelZh: 'Claude',
    labelEn: 'Claude',
    efforts: { low: 'low', medium: 'medium', high: 'high', max: 'max' },
  },
  {
    id: 'gemini',
    labelZh: 'Gemini',
    labelEn: 'Gemini',
    efforts: { minimal: 'minimal', low: 'low', medium: 'medium', high: 'high' },
  },
];

export interface UpstreamModelHint {
  readonly id?: string;
  readonly name?: string;
  readonly efforts?: readonly string[];
  readonly reasoning?: boolean;
  readonly images?: boolean;
  readonly inputModalities?: readonly string[];
  readonly contextWindow?: number;
  readonly maxTokens?: number;
  readonly adaptiveThinking?: boolean;
}

function modelObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function modelLimit(...values: unknown[]): number | undefined {
  return values.find((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);
}

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined;
}

export function readUpstreamModelHint(value: unknown): UpstreamModelHint {
  const model = modelObject(value);
  const capabilities = modelObject(model?.capabilities);
  const limits = modelObject(model?.limit);
  const variants = modelObject(model?.variants);
  const capabilityEffort = modelObject(capabilities?.effort);
  const thinking = modelObject(capabilities?.thinking);
  const adaptive = modelObject(modelObject(thinking?.types)?.adaptive)?.supported;
  const imageSupport = modelObject(capabilities?.image_input)?.supported;
  const levels = model?.supported_reasoning_levels ?? model?.supportedReasoningLevels ??
    modelObject(model?.effort)?.supported_levels ?? capabilities?.supported_reasoning_efforts;
  const efforts = stringList(model?.efforts) ?? (Array.isArray(levels)
    ? levels.flatMap((entry) => {
      const effort = modelObject(entry)?.effort ?? entry;
      return typeof effort === 'string' ? [effort] : [];
    })
    : capabilityEffort ? Object.keys(capabilityEffort).filter((key) => modelObject(capabilityEffort[key])?.supported === true)
    : variants ? Object.keys(variants) : undefined);
  return {
    efforts,
    reasoning: typeof model?.reasoning === 'boolean' ? model.reasoning : thinking?.supported === false ? false : undefined,
    images: typeof model?.images === 'boolean' ? model.images : typeof imageSupport === 'boolean' ? imageSupport : undefined,
    inputModalities: stringList(model?.inputModalities ?? model?.input_modalities ??
      modelObject(model?.modalities)?.input ?? capabilities?.input_modalities),
    contextWindow: modelLimit(model?.contextWindow, model?.context_window, model?.context_length, model?.max_input_tokens, capabilities?.context_length, limits?.context, model?.inputTokenLimit),
    maxTokens: modelLimit(model?.maxTokens, model?.max_output_tokens, model?.max_tokens, capabilities?.max_output_tokens, limits?.output, model?.outputTokenLimit),
    adaptiveThinking: typeof adaptive === 'boolean' ? adaptive : undefined,
  };
}

export function mergeModelHints(primary: UpstreamModelHint, fallback?: UpstreamModelHint): UpstreamModelHint {
  return {
    efforts: primary.efforts ?? (primary.reasoning === false ? undefined : fallback?.efforts),
    reasoning: primary.reasoning ?? fallback?.reasoning,
    inputModalities: primary.inputModalities ?? (primary.images === undefined ? fallback?.inputModalities : undefined),
    images: primary.images ?? fallback?.images,
    contextWindow: primary.contextWindow ?? fallback?.contextWindow,
    maxTokens: primary.maxTokens ?? fallback?.maxTokens,
    adaptiveThinking: primary.adaptiveThinking ?? fallback?.adaptiveThinking,
  };
}

export interface InferredModelConfig {
  readonly reasoningEfforts?: ReasoningEffortsMap;
  readonly input: Modality[];
  readonly contextWindow?: number;
  readonly maxTokens?: number;
  readonly compat?: Record<string, unknown>;
  readonly matchedRule: string;
}

interface ModelFamilyRule {
  readonly name: string;
  readonly pattern: RegExp;
  readonly efforts?: readonly ThinkingLevel[];
  readonly offWire?: string | null;
  readonly vision?: boolean;
  readonly contextWindow?: number;
  readonly maxTokens?: number;
  readonly adaptiveThinking?: boolean;
  readonly strictMode?: boolean;
}

const MODEL_FAMILY_RULES: readonly ModelFamilyRule[] = [
  {
    name: 'deepseek-flash',
    pattern: /(?:^|[/:])deepseek[-_.](?:flash|v4\.1[-_.]flash|v4[-_.]flash(?:[-_.]vision[-_.]exp)?)(?:$|[-_.:])/i,
    efforts: ['low', 'high', 'max'],
    vision: true,
    contextWindow: 1_048_576,
    maxTokens: 393_216,
  },
  {
    name: 'deepseek-v4-pro',
    pattern: /(?:^|[/:])deepseek[-_.]v4[-_.]pro(?:$|[-_.:])/i,
    efforts: ['low', 'high', 'max'],
    vision: false,
    contextWindow: 1_048_576,
    maxTokens: 393_216,
  },
  // DeepSeek V4 / Flash / R1 / Reasoner / V3.2
  {
    name: 'deepseek-v4',
    pattern: /deepseek[-_./]?(v4|flash|dfmodel)/i,
    efforts: ['low', 'high', 'max'],
    vision: true,
    contextWindow: 1_000_000,
    maxTokens: 128_000,
  },
  {
    name: 'deepseek-r1-reasoner',
    pattern: /deepseek[-_./]?(r1|reasoner|v3\.2|thinking)/i,
    efforts: ['low', 'medium', 'high'],
    vision: false,
    contextWindow: 131_072,
    maxTokens: 65_536,
  },
  {
    name: 'deepseek-chat',
    pattern: /deepseek[-_./]?(chat|v3)/i,
    efforts: ['off', 'low', 'high'],
    offWire: null,
    vision: false,
    contextWindow: 131_072,
    maxTokens: 32_768,
  },

  {
    name: 'openai-gpt6-astra-sol',
    pattern: /(?:^|[/:])gpt-6(?:\.2)?-(?:astra|sol)(?:$|[-_.:])/i,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    vision: true,
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    strictMode: true,
  },
  {
    name: 'openai-gpt6-terra-luna',
    pattern: /(?:^|[/:])gpt-6(?:\.1-terra|-luna)(?:$|[-_.:])/i,
    efforts: ['off', 'low', 'medium', 'high', 'xhigh', 'max'],
    offWire: 'none',
    vision: true,
    contextWindow: 1_050_000,
    maxTokens: 128_000,
    strictMode: true,
  },
  // OpenAI GPT-5 / Codex / o-series
  {
    name: 'openai-gpt6-gpt5',
    pattern: /(?:^|[/:])(?:gpt-5(?:$|[.:-])|codex-mini-latest(?:$|[:]))/i,
    efforts: ['off', 'low', 'medium', 'high', 'xhigh'],
    offWire: 'none',
    vision: true,
    contextWindow: 400_000,
    maxTokens: 128_000,
    strictMode: true,
  },
  {
    name: 'openai-o-series',
    pattern: /(^|[/:_-])o[134]($|[-_.])/i,
    efforts: ['low', 'medium', 'high'],
    vision: true,
    contextWindow: 200_000,
    maxTokens: 100_000,
    strictMode: true,
  },
  {
    name: 'openai-gpt4o-41',
    pattern: /gpt-4(\.1|o)/i,
    vision: true,
    contextWindow: 1_047_576,
    maxTokens: 32_768,
  },

  {
    name: 'claude-5',
    pattern: /(?:^|[/:.])claude[-_.](?:(?:fable|mythos)[-_.]5[-_.]2|(?:opus|sonnet|haiku)[-_.]5[-_.]5)(?:$|[-_.:])/i,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    vision: true,
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    adaptiveThinking: true,
  },
  // Anthropic Claude 4.x / 3.7 / Qoder aliases (smodel / cmodel)
  {
    name: 'claude-4-plus',
    pattern: /(claude[-_.]?(opus|sonnet|haiku)?[-_.]?4|claude[-_.]?4|(?:^|\/)(smodel|cmodel)$)/i,
    efforts: ['low', 'medium', 'high', 'max'],
    vision: true,
    contextWindow: 200_000,
    maxTokens: 64_000,
    adaptiveThinking: true,
  },
  {
    name: 'claude-37',
    pattern: /claude[-_.]?3[.-]7/i,
    efforts: ['off', 'low', 'medium', 'high'],
    offWire: null,
    vision: true,
    contextWindow: 200_000,
    maxTokens: 64_000,
  },
  {
    name: 'claude-35',
    pattern: /claude[-_.]?3[.-]5/i,
    vision: true,
    contextWindow: 200_000,
    maxTokens: 8_192,
  },

  {
    name: 'gemini-4',
    pattern: /(?:^|[/:])gemini-4-(?:carbon|neon|hydrogen)(?:$|[-_.:])/i,
    efforts: ['low', 'medium', 'high', 'xhigh'],
    vision: true,
    contextWindow: 1_048_576,
    maxTokens: 65_536,
  },
  // Google Gemini 2.5 / 3
  {
    name: 'gemini-25-3',
    pattern: /gemini[-_.]?(2\.5|3(\.\d+)?)/i,
    efforts: ['minimal', 'low', 'medium', 'high'],
    vision: true,
    contextWindow: 1_048_576,
    maxTokens: 65_536,
  },
  {
    name: 'gemini-20',
    pattern: /gemini[-_.]?2\.0/i,
    vision: true,
    contextWindow: 1_048_576,
    maxTokens: 8_192,
  },

  // Qwen 4 / 3.8 / 3.5 / 3 / QwQ
  {
    name: 'qwen-4-38',
    pattern: /(qwen[-_.]?(4|3\.[5-9])|(?:^|\/)(qmodel|qfmodel))/i,
    efforts: ['low', 'medium', 'high', 'xhigh'],
    vision: true,
    contextWindow: 1_000_000,
    maxTokens: 65_536,
  },
  {
    name: 'qwen-3-qwq',
    pattern: /(qwen[-_.]?3|qwq|qvq)/i,
    efforts: ['off', 'low', 'medium', 'high'],
    offWire: null,
    vision: /vl|qvq|omni/i.test(''), // overridden below by generic vision detector
    contextWindow: 262_144,
    maxTokens: 32_768,
  },

  // GLM 5 / 4.7 / 4.6 / 4.5
  {
    name: 'glm-5',
    pattern: /(glm[-_.]?5|(?:^|\/)gfmodel)/i,
    efforts: ['low', 'high', 'max'],
    vision: true,
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    adaptiveThinking: true,
  },
  {
    name: 'glm-45-47',
    pattern: /glm[-_.]?4\.[5-9]/i,
    efforts: ['off', 'low', 'high'],
    offWire: null,
    vision: true,
    contextWindow: 200_000,
    maxTokens: 65_536,
  },

  // MiniMax M3 / M2.5
  {
    name: 'minimax-m3',
    pattern: /(minimax[-_.]?m3|(?:^|\/)mmodel)/i,
    efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
    vision: true,
    contextWindow: 1_000_000,
    maxTokens: 128_000,
  },
  {
    name: 'minimax-m2',
    pattern: /minimax[-_.]?m2/i,
    efforts: ['low', 'medium', 'high'],
    vision: false,
    contextWindow: 204_800,
    maxTokens: 65_536,
  },

  {
    name: 'kimi-k3',
    pattern: /(?:^|[/:])kimi-k3(?:\.1-pro(?:-highspeed)?)?(?:$|[-_:])/i,
    vision: true,
    contextWindow: 1_000_000,
  },
  // Kimi K2.5 / K2 Thinking / Kimi Code
  {
    name: 'kimi-k25',
    pattern: /kimi[-_.]?(k2\.5|code|for-coding)/i,
    efforts: ['low', 'medium', 'high'],
    vision: true,
    contextWindow: 262_144,
    maxTokens: 32_768,
  },
  {
    name: 'kimi-k2-thinking',
    pattern: /kimi[-_.]?k2.*think/i,
    efforts: ['low', 'medium', 'high'],
    vision: false,
    contextWindow: 262_144,
    maxTokens: 32_768,
  },

  // Hunyuan Hy4 / Step / Grok / MiMo / Nemotron
  {
    name: 'hunyuan-hy4',
    pattern: /hy4|hunyuan[-_.]?(t1|4)/i,
    efforts: ['off', 'high'],
    offWire: 'none',
    vision: true,
    contextWindow: 960_000,
    maxTokens: 64_000,
  },
  {
    name: 'grok-3-4',
    pattern: /grok[-_.]?[34]/i,
    efforts: ['low', 'high'],
    vision: true,
    contextWindow: 256_000,
    maxTokens: 64_000,
  },
  {
    name: 'step-reasoning',
    pattern: /step[-_.]?(r1|[345])/i,
    efforts: ['low', 'medium', 'high'],
    vision: true,
    contextWindow: 256_000,
    maxTokens: 32_768,
  },
  {
    name: 'mimo-reasoning',
    pattern: /mimo[-_.]?v2/i,
    efforts: ['low', 'medium', 'high'],
    vision: true,
    contextWindow: 256_000,
    maxTokens: 32_768,
  },
  {
    name: 'generic-thinking',
    pattern: /(thinking|reasoner|reasoning|r1\b|savant|pro-think)/i,
    efforts: ['low', 'medium', 'high'],
    vision: false,
  },
];

const VISION_NAME_PATTERN = /(vision|vl\b|omni|multimodal|gpt-4o|gpt-4\.1|gpt-5|gpt-6|claude-3|claude-4|gemini|glm-4v|glm-4\.5v|glm-4\.6v|glm-5|kimi-k2\.5|qwen-?vl|qwen3\.5|qwen3\.8|qwen4|grok-4|minimax-m3|hy4|deepseek-v4)/i;

export function allowedLevelsForProtocol(protocol?: DshWireProtocol | string): readonly ThinkingLevel[] {
  if (protocol === 'google-generative-ai') return GEMINI_ONLY_LEVELS;
  return THINKING_LEVELS;
}

export function normalizeReasoningEffortsForProtocol(
  efforts: ReasoningEffortsMap | undefined,
  protocol?: DshWireProtocol | string,
): ReasoningEffortsMap | undefined {
  if (!efforts) return undefined;
  const allowed = allowedLevelsForProtocol(protocol);
  const isGemini = protocol === 'google-generative-ai';
  const result: ReasoningEffortsMap = {};
  let hasNonOff = false;

  for (const level of allowed) {
    if (!Object.prototype.hasOwnProperty.call(efforts, level)) continue;
    const raw = efforts[level];
    if (isGemini) {
      result[level] = level;
      hasNonOff = true;
      continue;
    }
    if (level === 'off') {
      result.off = typeof raw === 'string' && raw.length > 0 ? raw : null;
    } else if (typeof raw === 'string' && raw.length > 0) {
      result[level] = raw;
      hasNonOff = true;
    } else {
      result[level] = level;
      hasNonOff = true;
    }
  }

  return hasNonOff ? result : undefined;
}

function buildEffortsFromList(
  rawList: readonly string[],
  protocol?: DshWireProtocol | string,
  offWire: string | null = 'none',
): ReasoningEffortsMap | undefined {
  const map: ReasoningEffortsMap = {};
  for (const item of rawList) {
    const normalized = item.trim().toLowerCase();
    if (normalized === 'none' || normalized === 'off') {
      map.off = offWire;
    } else if ((THINKING_LEVELS as readonly string[]).includes(normalized)) {
      const lvl = normalized as ThinkingLevel;
      map[lvl] = lvl;
    }
  }
  return normalizeReasoningEffortsForProtocol(map, protocol);
}

export function inferModelCapabilities(
  modelId: string,
  protocol?: DshWireProtocol | string,
  hint?: UpstreamModelHint,
): InferredModelConfig {
  const cleanId = modelId.trim();
  const matched = MODEL_FAMILY_RULES.find((rule) => rule.pattern.test(cleanId));

  // 1. Reasoning efforts: prefer explicit upstream list, else family rule, else generic reasoning flag
  let reasoningEfforts: ReasoningEffortsMap | undefined;
  if (hint?.efforts !== undefined) {
    reasoningEfforts = buildEffortsFromList(hint.efforts, protocol, 'none');
  } else if (hint?.reasoning !== false && matched?.efforts && matched.efforts.length > 0) {
    reasoningEfforts = buildEffortsFromList(matched.efforts, protocol, matched.offWire ?? null);
  } else if (hint?.reasoning === true) {
    reasoningEfforts = normalizeReasoningEffortsForProtocol(
      protocol === 'google-generative-ai'
        ? { minimal: 'minimal', low: 'low', medium: 'medium', high: 'high' }
        : { low: 'low', medium: 'medium', high: 'high' },
      protocol,
    );
  }

  // 2. Modalities (Vision / Image input)
  let hasImage = false;
  if (hint?.inputModalities !== undefined) {
    hasImage = hint.inputModalities.some((m) => m.toLowerCase() === 'image');
  } else if (typeof hint?.images === 'boolean') {
    hasImage = hint.images;
  } else {
    hasImage = matched?.vision ?? VISION_NAME_PATTERN.test(cleanId);
  }
  const input: Modality[] = hasImage ? ['text', 'image'] : ['text'];

  // 3. Context window & max tokens
  const contextWindow =
    typeof hint?.contextWindow === 'number' && hint.contextWindow > 0
      ? hint.contextWindow
      : matched?.contextWindow;
  const maxTokens =
    typeof hint?.maxTokens === 'number' && hint.maxTokens > 0
      ? hint.maxTokens
      : matched?.maxTokens;

  // 4. Protocol-specific compat hints
  let compat: Record<string, unknown> | undefined;
  if (protocol === 'openai-responses' && matched?.strictMode) {
    compat = { supportsStrictMode: true };
  } else if (protocol === 'anthropic-messages' && (hint?.adaptiveThinking ?? matched?.adaptiveThinking) && reasoningEfforts) {
    compat = { forceAdaptiveThinking: true };
  }

  return {
    ...(reasoningEfforts ? { reasoningEfforts } : {}),
    input,
    ...(contextWindow !== undefined ? { contextWindow } : {}),
    ...(maxTokens !== undefined ? { maxTokens } : {}),
    ...(compat ? { compat } : {}),
    matchedRule: hint?.efforts !== undefined ? 'upstream-metadata' : (matched?.name ?? 'default'),
  };
}

export interface AutoConfigureModelResult {
  readonly model: ModelDraft;
  readonly changed: boolean;
  readonly addedThinking: boolean;
  readonly addedVision: boolean;
  readonly filledCapacity: boolean;
}

export function applyAutoConfigToModel(
  draft: ModelDraft,
  protocol?: DshWireProtocol | string,
  hint?: UpstreamModelHint,
  overwrite = false,
): AutoConfigureModelResult {
  const inferred = inferModelCapabilities(draft.id, protocol, hint);
  const next: ModelDraft = { ...draft };
  let changed = false;
  let addedThinking = false;
  let addedVision = false;
  let filledCapacity = false;

  const hasEfforts =
    draft.reasoningEfforts !== undefined &&
    typeof draft.reasoningEfforts === 'object' &&
    Object.keys(draft.reasoningEfforts).length > 0;

  if (inferred.reasoningEfforts && (!hasEfforts || overwrite)) {
    next.reasoningEfforts = inferred.reasoningEfforts;
    changed = true;
    addedThinking = true;
  }

  const currentInput = Array.isArray(draft.input) ? draft.input : [];
  if (inferred.input.includes('image') && (!currentInput.includes('image') || overwrite)) {
    next.input = ['text', 'image'];
    changed = true;
    addedVision = true;
  } else if (currentInput.length === 0) {
    next.input = [...inferred.input];
    changed = true;
  }

  if (inferred.contextWindow !== undefined && (typeof draft.contextWindow !== 'number' || overwrite)) {
    next.contextWindow = inferred.contextWindow;
    changed = true;
    filledCapacity = true;
  }
  if (inferred.maxTokens !== undefined && (typeof draft.maxTokens !== 'number' || overwrite)) {
    next.maxTokens = inferred.maxTokens;
    changed = true;
    filledCapacity = true;
  }
  if (inferred.compat && (!draft.compat || overwrite)) {
    next.compat = { ...(draft.compat ?? {}), ...inferred.compat };
    changed = true;
  }

  return { model: next, changed, addedThinking, addedVision, filledCapacity };
}

export interface BatchAutoConfigSummary {
  readonly models: ModelDraft[];
  readonly updatedCount: number;
  readonly thinkingAdded: number;
  readonly visionAdded: number;
  readonly capacityFilled: number;
}

export function autoConfigureModelList(
  models: readonly ModelDraft[],
  protocol?: DshWireProtocol | string,
  hintsById?: ReadonlyMap<string, UpstreamModelHint>,
  overwrite = false,
): BatchAutoConfigSummary {
  let updatedCount = 0;
  let thinkingAdded = 0;
  let visionAdded = 0;
  let capacityFilled = 0;

  const nextModels = models.map((model) => {
    const res = applyAutoConfigToModel(model, protocol, hintsById?.get(model.id), overwrite);
    if (res.changed) updatedCount++;
    if (res.addedThinking) thinkingAdded++;
    if (res.addedVision) visionAdded++;
    if (res.filledCapacity) capacityFilled++;
    return res.model;
  });

  return { models: nextModels, updatedCount, thinkingAdded, visionAdded, capacityFilled };
}

export function detectThinkingPreset(efforts?: ReasoningEffortsMap): ThinkingPresetId | 'custom' {
  if (!efforts || Object.keys(efforts).length === 0) return 'off';
  const keys = Object.keys(efforts).sort().join(',');
  for (const preset of THINKING_PRESETS) {
    if (!preset.efforts) continue;
    const presetKeys = Object.keys(preset.efforts).sort().join(',');
    if (keys === presetKeys) return preset.id;
  }
  return 'custom';
}

export function formatTokenCapacity(tokens?: number): string {
  if (typeof tokens !== 'number' || !Number.isFinite(tokens) || tokens <= 0) return '';
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${Number.isInteger(m) ? m : Number(m.toFixed(1))}M`;
  }
  if (tokens >= 1_000) {
    const k = Math.round(tokens / 1_000);
    return `${k}K`;
  }
  return String(Math.round(tokens));
}

export function parseTokenCapacity(text: string): number | undefined {
  const clean = text.trim().toUpperCase().replace(/,/g, '');
  if (!clean) return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*([KM])?$/.exec(clean);
  if (!match) return undefined;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  if (match[2] === 'M') return Math.round(value * 1_000_000);
  if (match[2] === 'K') return Math.round(value * 1_000);
  return Math.round(value);
}
