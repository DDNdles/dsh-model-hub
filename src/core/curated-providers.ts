import type { DshWireProtocol } from './types.js';

export interface CuratedOfficialProvider {
  readonly id: string;
  readonly label: string;
  readonly subtitleZh: string;
  readonly subtitleEn: string;
  readonly accent: string;
  readonly badge: string;
  readonly defaultBaseURL: string;
  readonly protocol: DshWireProtocol;
  readonly aliases?: readonly string[];
}

/**
 * Curated high-frequency official model providers shown prominently in the
 * redesigned Add Provider surface instead of a noisy 40+ item `<select>`.
 */
export const CURATED_OFFICIAL_PROVIDERS: readonly CuratedOfficialProvider[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    subtitleZh: '官方 API（V3 / V4 / R1）',
    subtitleEn: 'Official API (V3 / V4 / R1)',
    accent: '#4D6BFE',
    badge: 'DS',
    defaultBaseURL: 'https://api.deepseek.com',
    protocol: 'openai-completions',
    aliases: ['deepseek-official'],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    subtitleZh: 'GPT-5 / o3 / o4 系列',
    subtitleEn: 'GPT-5 / o3 / o4 family',
    accent: '#10A37F',
    badge: 'OA',
    defaultBaseURL: 'https://api.openai.com/v1',
    protocol: 'openai-responses',
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    subtitleZh: 'Claude Sonnet / Opus / Haiku',
    subtitleEn: 'Claude Sonnet / Opus / Haiku',
    accent: '#D97757',
    badge: 'CL',
    defaultBaseURL: 'https://api.anthropic.com',
    protocol: 'anthropic-messages',
  },
  {
    id: 'google',
    label: 'Google Gemini',
    subtitleZh: 'Gemini 2.5 / 3 原生多模态',
    subtitleEn: 'Gemini 2.5 / 3 multimodal',
    accent: '#4285F4',
    badge: 'GM',
    defaultBaseURL: 'https://generativelanguage.googleapis.com/v1beta',
    protocol: 'google-generative-ai',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    subtitleZh: '统一多模型聚合网关',
    subtitleEn: 'Unified multi-model router',
    accent: '#6366F1',
    badge: 'OR',
    defaultBaseURL: 'https://openrouter.ai/api/v1',
    protocol: 'openai-completions',
  },
  {
    id: 'moonshotai-cn',
    label: 'Moonshot / Kimi',
    subtitleZh: 'Kimi K2 / K2.5 国内接口',
    subtitleEn: 'Kimi K2 / K2.5 API',
    accent: '#1D4ED8',
    badge: 'KM',
    defaultBaseURL: 'https://api.moonshot.cn/v1',
    protocol: 'openai-completions',
    aliases: ['moonshotai', 'kimi-coding'],
  },
  {
    id: 'zai-coding-cn',
    label: '智谱 GLM',
    subtitleZh: 'GLM-4.7 / 5 Coding Plan',
    subtitleEn: 'BigModel / Z.ai GLM Coding',
    accent: '#3A7BE0',
    badge: 'GLM',
    defaultBaseURL: 'https://open.bigmodel.cn/api/coding/paas/v4',
    protocol: 'openai-completions',
    aliases: ['zai'],
  },
  {
    id: 'qwen-token-plan-cn',
    label: '通义千问 Qwen',
    subtitleZh: 'Qwen3 / Qwen4 阿里云百炼',
    subtitleEn: 'Alibaba Cloud Qwen API',
    accent: '#6D28D9',
    badge: 'QW',
    defaultBaseURL: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
    protocol: 'openai-completions',
    aliases: ['qwen-token-plan'],
  },
  {
    id: 'minimax-cn',
    label: 'MiniMax',
    subtitleZh: 'MiniMax M2 / M3 Anthropic 兼容',
    subtitleEn: 'MiniMax M2 / M3 API',
    accent: '#EC4899',
    badge: 'MM',
    defaultBaseURL: 'https://api.minimaxi.com/anthropic',
    protocol: 'anthropic-messages',
    aliases: ['minimax'],
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    subtitleZh: 'Grok 3 / 4 推理模型',
    subtitleEn: 'Grok 3 / 4 reasoning',
    accent: '#18181B',
    badge: 'xAI',
    defaultBaseURL: 'https://api.x.ai/v1',
    protocol: 'openai-completions',
  },
];

const CURATED_ID_SET = new Set<string>(CURATED_OFFICIAL_PROVIDERS.map((p) => p.id));

export function isCuratedOfficialProvider(providerId: string): boolean {
  return CURATED_ID_SET.has(providerId);
}

export function getCuratedOfficialProvider(providerId: string): CuratedOfficialProvider | undefined {
  return CURATED_OFFICIAL_PROVIDERS.find(
    (p) => p.id === providerId || (p.aliases !== undefined && p.aliases.includes(providerId)),
  );
}

export function partitionOfficialCatalog<T extends { provider: string }>(
  entries: readonly T[],
): { curated: T[]; extended: T[] } {
  const byId = new Map(entries.map((e) => [e.provider, e]));
  const curated: T[] = [];
  const used = new Set<string>();

  for (const preset of CURATED_OFFICIAL_PROVIDERS) {
    const direct = byId.get(preset.id);
    if (direct) {
      curated.push(direct);
      used.add(direct.provider);
      continue;
    }
    if (preset.aliases) {
      for (const alias of preset.aliases) {
        const hit = byId.get(alias);
        if (hit && !used.has(hit.provider)) {
          curated.push(hit);
          used.add(hit.provider);
          break;
        }
      }
    }
  }

  const extended = entries.filter((e) => !used.has(e.provider));
  return { curated, extended };
}
