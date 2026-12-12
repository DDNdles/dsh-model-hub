export const PLUGIN_VERSION = '0.1.12';

export const PROXY_PROVIDER_IDS = [
  'codex',
  'zcode',
  'qoder',
  'qodercn',
  'workbuddy',
  'workbuddy-intl',
  'claude-code',
  'cursor',
  'opencode',
  'kiro',
  'kimi-code',
] as const;

export type ProxyProviderId = (typeof PROXY_PROVIDER_IDS)[number];

export type DshWireProtocol =
  | 'openai-completions'
  | 'openai-responses'
  | 'anthropic-messages'
  | 'google-generative-ai';

export const THINKING_LEVELS = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
] as const;

export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export type Modality = 'text' | 'image';

export type ReasoningEffortsMap = Partial<Record<ThinkingLevel, string | null>>;

export interface ModelDraft {
  id: string;
  name?: string;
  contextWindow?: number;
  maxTokens?: number;
  input?: Modality[];
  reasoningEfforts?: ReasoningEffortsMap;
  compat?: Record<string, unknown>;
  [key: string]: unknown;
}

export type ProxyBackendKind = 'opencode-plugin' | 'native';

export interface ProxyProviderMetadata {
  readonly id: ProxyProviderId;
  readonly name: string;
  readonly shortName: string;
  readonly dshRouteId: string;
  readonly magpieKey: string;
  readonly backend: ProxyBackendKind;
  readonly protocol: DshWireProtocol;
  readonly apiPath: string;
  readonly accent: string;
  readonly localSourceHint: string;
  readonly descriptionZh: string;
  readonly descriptionEn: string;
  readonly packageName?: string;
  readonly exportName?: string;
  readonly defaultUpstreamBaseUrl?: string;
  readonly keyless?: boolean;
}

export const PROXY_PROVIDER_METADATA: Readonly<Record<ProxyProviderId, ProxyProviderMetadata>> = {
  codex: {
    id: 'codex',
    name: 'OpenAI Codex',
    shortName: 'Codex',
    dshRouteId: 'proxy-codex',
    magpieKey: 'codex',
    backend: 'native',
    protocol: 'openai-responses',
    apiPath: '/v1',
    accent: '#10A37F',
    localSourceHint: '~/.codex/auth.json · Magpie',
    descriptionZh: 'ChatGPT Plus/Pro/Team 订阅反代，支持 OAuth 登录与本地 Codex CLI 凭证导入',
    descriptionEn: 'ChatGPT Plus/Pro/Team Codex subscription proxy via OAuth or local Codex CLI credentials',
  },
  zcode: {
    id: 'zcode',
    name: 'ZCode',
    shortName: 'ZCode',
    dshRouteId: 'proxy-zcode',
    magpieKey: 'zcode',
    backend: 'opencode-plugin',
    protocol: 'anthropic-messages',
    apiPath: '',
    accent: '#3A7BE0',
    localSourceHint: 'Magpie · ZCode OAuth',
    descriptionZh: 'Z.ai / 智谱 GLM Coding Plan 与免费 Start Plan（Anthropic 协议）',
    descriptionEn: 'Z.ai & BigModel GLM Coding Plan and Start Plan over Anthropic Messages API',
    packageName: '@magpie-community/opencode-zcode-auth',
    exportName: 'ZCodeAuthPlugin',
  },
  qoder: {
    id: 'qoder',
    name: 'Qoder',
    shortName: 'Qoder',
    dshRouteId: 'proxy-qoder',
    magpieKey: 'qoder',
    backend: 'opencode-plugin',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#6366F1',
    localSourceHint: 'Magpie · qoder.com',
    descriptionZh: 'Qoder 国际版订阅反代（Google / GitHub / 邮箱设备登录）',
    descriptionEn: 'Qoder international subscription proxy (qoder.com PKCE device sign-in)',
    packageName: '@magpie-community/opencode-qoder-auth',
    exportName: 'QoderAuthPlugin',
  },
  qodercn: {
    id: 'qodercn',
    name: 'Qoder CN',
    shortName: 'Qoder CN',
    dshRouteId: 'proxy-qodercn',
    magpieKey: 'qoder-cn',
    backend: 'opencode-plugin',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#4F46E5',
    localSourceHint: 'Magpie · qoder.cn',
    descriptionZh: 'Qoder 中国版订阅反代（阿里云账号 / 手机号设备登录）',
    descriptionEn: 'Qoder China subscription proxy (qoder.cn Alibaba Cloud / phone sign-in)',
    packageName: '@magpie-community/opencode-qoder-auth',
    exportName: 'QoderCNAuthPlugin',
  },
  workbuddy: {
    id: 'workbuddy',
    name: 'WorkBuddy',
    shortName: 'WorkBuddy',
    dshRouteId: 'proxy-workbuddy',
    magpieKey: 'workbuddy',
    backend: 'opencode-plugin',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#0EA5E9',
    localSourceHint: '网页登录 · workbuddy.cn',
    descriptionZh: '腾讯 WorkBuddy 国内版反代（点击登录直接打开网页授权，亦支持 API Key）',
    descriptionEn: 'Tencent WorkBuddy China proxy (direct browser sign-in or API key)',
    packageName: '@magpie-community/opencode-workbuddy-auth',
    exportName: 'WorkBuddyAuthPlugin',
    defaultUpstreamBaseUrl: 'https://copilot.tencent.com/v2',
  },
  'workbuddy-intl': {
    id: 'workbuddy-intl',
    name: 'WorkBuddy AI',
    shortName: 'WorkBuddy AI',
    dshRouteId: 'proxy-workbuddy-intl',
    magpieKey: 'workbuddy-ai',
    backend: 'opencode-plugin',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#0284C7',
    localSourceHint: '网页登录 · workbuddy.ai',
    descriptionZh: 'WorkBuddy AI 国际版订阅反代（点击登录直接打开网页授权，亦支持 API Key）',
    descriptionEn: 'WorkBuddy AI international proxy (direct browser sign-in or API key)',
    packageName: '@magpie-community/opencode-workbuddy-auth',
    exportName: 'WorkBuddyAIAuthPlugin',
    defaultUpstreamBaseUrl: 'https://www.workbuddy.ai/v2',
  },
  'claude-code': {
    id: 'claude-code',
    name: 'Claude Code',
    shortName: 'Claude Code',
    dshRouteId: 'proxy-claude-code',
    magpieKey: 'claude-code',
    backend: 'native',
    protocol: 'anthropic-messages',
    apiPath: '',
    accent: '#D97757',
    localSourceHint: '~/.claude/.credentials.json · Magpie',
    descriptionZh: 'Claude Pro/Max 订阅 OAuth 反代，复用 Claude Code 本地凭证或浏览器 OAuth',
    descriptionEn: 'Claude Pro/Max subscription proxy via Claude Code OAuth credentials',
  },
  cursor: {
    id: 'cursor',
    name: 'Cursor',
    shortName: 'Cursor',
    dshRouteId: 'proxy-cursor',
    magpieKey: 'cursor',
    backend: 'opencode-plugin',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#18181B',
    localSourceHint: 'Magpie · Cursor 桌面端',
    descriptionZh: 'Cursor Pro / Pro+ / Ultra / Teams 订阅反代（cursor-agent 通道）',
    descriptionEn: 'Cursor Pro/Pro+/Ultra/Teams subscription proxy via cursor-agent API',
    packageName: '@magpie-community/opencode-cursor-auth',
    exportName: 'CursorAuthPlugin',
  },
  opencode: {
    id: 'opencode',
    name: 'OpenCode',
    shortName: 'OpenCode',
    dshRouteId: 'proxy-opencode',
    magpieKey: 'opencode-zen-free',
    backend: 'opencode-plugin',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#64748B',
    localSourceHint: '免登录 · OpenCode Zen Free',
    descriptionZh: 'OpenCode Zen 免费模型反代（无需账号即可一键启用并发现模型）',
    descriptionEn: 'OpenCode Zen Free model proxy (zero-key public access with live model discovery)',
    packageName: '@magpie-community/opencode-zen-free-auth',
    exportName: 'ZenFreePlugin',
    defaultUpstreamBaseUrl: 'https://opencode.ai/inference/openai/v1',
    keyless: true,
  },
  kiro: {
    id: 'kiro',
    name: 'Kiro',
    shortName: 'Kiro',
    dshRouteId: 'proxy-kiro',
    magpieKey: 'kiro',
    backend: 'opencode-plugin',
    protocol: 'anthropic-messages',
    apiPath: '',
    accent: '#9046FF',
    localSourceHint: '网页登录 · Google / GitHub / AWS',
    descriptionZh: 'AWS Kiro 订阅反代（点击登录直接打开 Kiro 网页授权，支持 Google / GitHub / AWS）',
    descriptionEn: 'AWS Kiro subscription proxy (direct browser sign-in via Google, GitHub, AWS Builder ID, or IAM)',
    packageName: '@magpie-community/opencode-kiro-auth',
    exportName: 'KiroAuthPlugin',
  },
  'kimi-code': {
    id: 'kimi-code',
    name: 'Kimi Code',
    shortName: 'Kimi Code',
    dshRouteId: 'proxy-kimi-code',
    magpieKey: 'kimi-code',
    backend: 'native',
    protocol: 'openai-completions',
    apiPath: '/v1',
    accent: '#2563EB',
    localSourceHint: '~/.kimi/credentials · API Key',
    descriptionZh: 'Kimi For Coding 订阅反代（支持设备码登录、Kimi CLI 凭证与 API Key）',
    descriptionEn: 'Kimi Code subscription proxy (OAuth device flow, Kimi CLI credentials, or API key)',
  },
};

export interface ProxyAuthPromptOption {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}

export interface ProxyAuthPromptInfo {
  readonly key: string;
  readonly type: 'text' | 'password' | 'select';
  readonly message: string;
  readonly placeholder?: string;
  readonly options?: readonly ProxyAuthPromptOption[];
  readonly whenKey?: string;
  readonly whenValue?: string;
}

export interface ProxyAuthMethodInfo {
  readonly index: number;
  readonly type: 'oauth' | 'api';
  readonly label: string;
  readonly description?: string;
  readonly prompts?: readonly ProxyAuthPromptInfo[];
}

export interface DetectedLocalAuth {
  readonly providerId: ProxyProviderId;
  readonly source: 'magpie' | 'cli' | 'desktop';
  readonly sourceLabel: string;
  readonly accountHint?: string;
}

export interface ProxyAccountView {
  readonly id: string;
  readonly index: number;
  readonly label?: string;
  readonly active: boolean;
}

export interface ProxyProviderStatus {
  readonly accounts: readonly ProxyAccountView[];
  readonly meta: ProxyProviderMetadata;
  readonly connected: boolean;
  readonly accountLabel?: string;
  readonly authKind?: 'oauth' | 'api' | 'keyless';
  readonly syncedToDsh: boolean;
  readonly syncedModelCount: number;
  readonly detectedLocal?: DetectedLocalAuth;
  readonly methods: readonly ProxyAuthMethodInfo[];
  readonly gatewayUrl: string;
  readonly lastError?: string;
}

export interface ProxyAuthSessionView {
  readonly sessionId: string;
  readonly providerId: ProxyProviderId;
  readonly methodIndex: number;
  readonly methodLabel: string;
  readonly status: 'pending' | 'awaiting_code' | 'completed' | 'failed' | 'cancelled';
  readonly url?: string;
  readonly instructions?: string;
  readonly userCode?: string;
  readonly error?: string;
  readonly accountLabel?: string;
}

export interface DiscoveredProxyModel {
  readonly id: string;
  readonly name: string;
  readonly protocol?: DshWireProtocol;
  readonly contextWindow?: number;
  readonly maxTokens?: number;
  readonly input: Modality[];
  readonly reasoningEfforts?: ReasoningEffortsMap;
  readonly compat?: Record<string, unknown>;
  readonly free?: boolean;
  readonly recommended?: boolean;
  readonly fallback?: boolean;
  readonly autoConfigured: boolean;
}

export interface GatewayStatus {
  readonly running: boolean;
  readonly port: number;
  readonly baseUrl: string;
  readonly hostVersion?: string;
  readonly magpieDetected: boolean;
  readonly magpieBaseUrl?: string;
}

export interface HubPreferences {
  readonly autoConfigureOnImport: boolean;
  readonly defaultCompactRows: boolean;
  readonly preferredPort: number;
}

export const DEFAULT_HUB_PREFERENCES: HubPreferences = {
  autoConfigureOnImport: true,
  defaultCompactRows: true,
  preferredPort: 3497,
};
