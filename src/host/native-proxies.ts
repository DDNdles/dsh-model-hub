import crypto from 'node:crypto';
import http from 'node:http';
import { inferModelCapabilities, mergeModelHints, readUpstreamModelHint } from '../core/auto-config.js';
import {
  PROXY_PROVIDER_METADATA,
  type DiscoveredProxyModel,
  type ProxyAuthMethodInfo,
  type ProxyProviderId,
} from '../core/types.js';
import type { ModelHubAuthStore, StoredAuthRecord } from './auth-store.js';

const CODEX_CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann';
const CODEX_AUTHORIZE_URL = 'https://auth.openai.com/oauth/authorize';
const CODEX_TOKEN_URL = 'https://auth.openai.com/oauth/token';
const CODEX_API_BASE = 'https://chatgpt.com/backend-api/codex';
const CODEX_CATALOG_CLIENT_VERSION = '0.171.0';

const CLAUDE_CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e';
const CLAUDE_AUTHORIZE_URL = 'https://claude.ai/oauth/authorize';
const CLAUDE_TOKEN_URL = 'https://console.anthropic.com/v1/oauth/token';
const CLAUDE_REDIRECT_URI = 'https://console.anthropic.com/oauth/code/callback';
const CLAUDE_API_BASE = 'https://api.anthropic.com';

const KIMI_CLIENT_ID = '17e5f671-d194-4dfb-9706-5516cb48c098';
const KIMI_DEVICE_AUTH_URL = 'https://auth.kimi.com/api/oauth/device_authorization';
const KIMI_TOKEN_URL = 'https://auth.kimi.com/api/oauth/token';
const KIMI_API_BASE = 'https://api.kimi.com/coding/v1';

function createPkce(): { verifier: string; challenge: string; state: string } {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  return { verifier, challenge, state };
}

function decodeJwtPayload(jwt?: string): Record<string, unknown> | undefined {
  if (!jwt || !jwt.includes('.')) return undefined;
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return undefined;
    return JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export interface NativeAuthStartResult {
  readonly url?: string;
  readonly instructions?: string;
  readonly userCode?: string;
  readonly method: 'auto' | 'code';
  readonly directApiKey?: boolean;
  readonly callback?: (code?: string) => Promise<{ ok: boolean; credential?: StoredAuthRecord; accountLabel?: string; error?: string }>;
  readonly cleanup?: () => void;
}

const CODEX_DEFAULT_MODELS = [
  { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra' },
  { id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol' },
  { id: 'gpt-5.4', name: 'GPT-5.4 (Codex)' },
  { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
  { id: 'gpt-5.2-codex', name: 'GPT-5.2 Codex' },
  { id: 'gpt-5.1-codex-max', name: 'GPT-5.1 Codex Max' },
  { id: 'gpt-5.1-codex-mini', name: 'GPT-5.1 Codex Mini' },
  { id: 'codex-mini-latest', name: 'Codex Mini Latest' },
] as const;

const CLAUDE_DEFAULT_MODELS = [
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
  { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
  { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
  { id: 'claude-haiku-4-5-20251001', name: 'Claude Haiku 4.5' },
] as const;

const KIMI_DEFAULT_MODELS = [
  { id: 'kimi-for-coding', name: 'Kimi For Coding' },
] as const;

export class NativeProxyRuntime {
  constructor(private readonly authStore: ModelHubAuthStore) {}

  isNative(providerId: ProxyProviderId): boolean {
    return PROXY_PROVIDER_METADATA[providerId].backend === 'native';
  }

  getMethods(providerId: ProxyProviderId): ProxyAuthMethodInfo[] {
    if (providerId === 'codex') {
      return [
        {
          index: 0,
          type: 'oauth',
          label: 'ChatGPT OAuth 浏览器登录',
          description: '通过 OpenAI ChatGPT Plus/Pro/Team 账号授权（PKCE）',
        },
        {
          index: 1,
          type: 'api',
          label: '粘贴 Access Token',
          description: '手动粘贴 ChatGPT / Codex OAuth 访问令牌',
        },
      ];
    }
    if (providerId === 'claude-code') {
      return [
        {
          index: 0,
          type: 'oauth',
          label: 'Claude Pro/Max OAuth 登录',
          description: '打开 claude.ai 授权后粘贴回调授权码',
        },
        {
          index: 1,
          type: 'api',
          label: '粘贴 OAuth Token',
          description: '手动粘贴 Claude Code OAuth 访问令牌',
        },
      ];
    }
    if (providerId === 'kimi-code') {
      return [
        {
          index: 0,
          type: 'oauth',
          label: 'Kimi Code 设备码登录',
          description: '在浏览器确认设备码，无需复制密钥',
        },
        {
          index: 1,
          type: 'api',
          label: 'Kimi Code API Key',
          description: '填写 Kimi For Coding 专属 API Key',
        },
      ];
    }
    return [];
  }

  async startMethod(providerId: ProxyProviderId, methodIndex: number): Promise<NativeAuthStartResult> {
    if (methodIndex === 1) {
      return { method: 'code', directApiKey: true };
    }

    if (providerId === 'codex') {
      return await this.startCodexOAuth();
    }
    if (providerId === 'claude-code') {
      return this.startClaudeOAuth();
    }
    if (providerId === 'kimi-code') {
      return await this.startKimiDeviceAuth();
    }
    throw new Error(`Unsupported native proxy provider: ${providerId}`);
  }

  private async startCodexOAuth(): Promise<NativeAuthStartResult> {
    const pkce = createPkce();
    let callbackPort = 1455;
    let server: http.Server | undefined;
    let resolveCode: ((code: string) => void) | undefined;
    let rejectCode: ((err: Error) => void) | undefined;
    let callbackConsumed = false;
    let timeout: NodeJS.Timeout | undefined;

    const codePromise = new Promise<string>((resolve, reject) => {
      resolveCode = resolve;
      rejectCode = reject;
    });

    server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${callbackPort}`);
      if (reqUrl.pathname === '/auth/callback') {
        const code = reqUrl.searchParams.get('code');
        const err = reqUrl.searchParams.get('error');
        const state = reqUrl.searchParams.get('state');
        if (state !== pkce.state) {
          res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Invalid OAuth state.');
          return;
        }
        if (callbackConsumed) {
          res.writeHead(409);
          res.end('OAuth callback already handled.');
          return;
        }
        callbackConsumed = true;
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end('<html><body style="font-family:system-ui;padding:32px;text-align:center"><h2>Codex 登录已完成</h2><p>可以关闭此页面并返回 DeepSeek Harness。</p></body></html>');
        if (code) resolveCode?.(code);
        else rejectCode?.(new Error(err || 'OAuth callback missing code'));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      server!.once('error', () => {
        server!.listen(0, '127.0.0.1', () => {
          const addr = server!.address();
          if (addr && typeof addr === 'object') callbackPort = addr.port;
          resolve();
        });
      });
      server!.listen(1455, '127.0.0.1', () => {
        callbackPort = 1455;
        resolve();
      });
    });

    const redirectUri = `http://localhost:${callbackPort}/auth/callback`;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: CODEX_CLIENT_ID,
      redirect_uri: redirectUri,
      scope: 'openid profile email offline_access',
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256',
      state: pkce.state,
      id_token_add_organizations: 'true',
      codex_cli_simplified_flow: 'true',
    });

    const cleanup = () => {
      if (timeout) clearTimeout(timeout);
      rejectCode?.(new Error('OAuth login cancelled or timed out.'));
      try {
        server?.close();
      } catch {
        // ignore
      }
    };
    timeout = setTimeout(cleanup, 5 * 60_000);
    timeout.unref?.();

    return {
      url: `${CODEX_AUTHORIZE_URL}?${params.toString()}`,
      instructions: '在浏览器中完成 ChatGPT 账号授权，授权完成后将自动回传登录态。',
      method: 'auto',
      cleanup,
      callback: async (manualInput?: string) => {
        try {
          let code = manualInput?.trim();
          if (code && code.includes('code=')) {
            const parsed = new URL(code);
            code = parsed.searchParams.get('code') ?? code;
          }
          if (!code) {
            code = await codePromise;
          }
          const tokenResp = await fetch(CODEX_TOKEN_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'authorization_code',
              client_id: CODEX_CLIENT_ID,
              code,
              code_verifier: pkce.verifier,
              redirect_uri: redirectUri,
            }),
          });
          if (!tokenResp.ok) {
            return { ok: false, error: `Codex token exchange failed (${tokenResp.status})` };
          }
          const tokens = (await tokenResp.json()) as Record<string, unknown>;
          const access = String(tokens.access_token || '');
          const refresh = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : undefined;
          const expiresIn = typeof tokens.expires_in === 'number' ? tokens.expires_in : 3600;
          const jwt = decodeJwtPayload(access);
          const authClaim = jwt?.['https://api.openai.com/auth'] as Record<string, unknown> | undefined;
          const profileClaim = jwt?.['https://api.openai.com/profile'] as Record<string, unknown> | undefined;
          const accountId = typeof authClaim?.chatgpt_account_id === 'string' ? authClaim.chatgpt_account_id : undefined;
          const email = typeof profileClaim?.email === 'string' ? profileClaim.email : undefined;

          const credential: StoredAuthRecord = {
            type: 'oauth',
            access,
            ...(refresh ? { refresh } : {}),
            expires: Date.now() + expiresIn * 1000,
            ...(accountId ? { accountId } : {}),
            ...(email ? { email } : {}),
          };
          return { ok: true, credential, accountLabel: email || accountId || 'ChatGPT OAuth' };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        } finally {
          cleanup();
        }
      },
    };
  }

  private startClaudeOAuth(): NativeAuthStartResult {
    const pkce = createPkce();
    const params = new URLSearchParams({
      code: 'true',
      client_id: CLAUDE_CLIENT_ID,
      response_type: 'code',
      redirect_uri: CLAUDE_REDIRECT_URI,
      scope: 'org:create_api_key user:profile user:inference',
      code_challenge: pkce.challenge,
      code_challenge_method: 'S256',
      state: pkce.state,
    });

    return {
      url: `${CLAUDE_AUTHORIZE_URL}?${params.toString()}`,
      instructions: '在浏览器完成 Claude 授权后，将页面显示的授权码（code#state）粘贴到下方确认框。',
      method: 'code',
      callback: async (rawCode?: string) => {
        const trimmed = (rawCode || '').trim();
        if (!trimmed) return { ok: false, error: '请输入 Claude 授权回调码。' };
        const [code, statePart] = trimmed.split('#');
        if (!statePart || statePart !== pkce.state) {
          return { ok: false, error: 'Claude OAuth state 校验失败，请重新开始登录。' };
        }
        const tokenResp = await fetch(CLAUDE_TOKEN_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            grant_type: 'authorization_code',
            client_id: CLAUDE_CLIENT_ID,
            code,
            state: statePart,
            redirect_uri: CLAUDE_REDIRECT_URI,
            code_verifier: pkce.verifier,
          }),
        });
        if (!tokenResp.ok) {
          return { ok: false, error: `Claude OAuth token exchange failed (${tokenResp.status})` };
        }
        const tokens = (await tokenResp.json()) as Record<string, unknown>;
        const access = String(tokens.access_token || '');
        const refresh = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : undefined;
        const expiresIn = typeof tokens.expires_in === 'number' ? tokens.expires_in : 3600;
        const account = (tokens.account as Record<string, unknown> | undefined)?.email_address;
        const email = typeof account === 'string' ? account : undefined;

        const credential: StoredAuthRecord = {
          type: 'oauth',
          access,
          ...(refresh ? { refresh } : {}),
          expires: Date.now() + expiresIn * 1000,
          ...(email ? { email } : {}),
        };
        return { ok: true, credential, accountLabel: email || 'Claude OAuth' };
      },
    };
  }

  private async startKimiDeviceAuth(): Promise<NativeAuthStartResult> {
    const resp = await fetch(KIMI_DEVICE_AUTH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': 'KimiCLI/1.2.0',
      },
      body: new URLSearchParams({ client_id: KIMI_CLIENT_ID }),
    });
    if (!resp.ok) {
      throw new Error(`Kimi Code device authorization failed (${resp.status})`);
    }
    const data = (await resp.json()) as Record<string, unknown>;
    const deviceCode = String(data.device_code || '');
    const userCode = String(data.user_code || '');
    const verifyUrl = String(data.verification_uri_complete || data.verification_uri || 'https://auth.kimi.com/activate');
    const intervalMs = Math.max(2000, Number(data.interval || 5) * 1000);
    const expiresAt = Date.now() + Number(data.expires_in || 600) * 1000;
    let cancelled = false;

    return {
      url: verifyUrl,
      userCode,
      instructions: `在浏览器打开授权页并确认设备码 ${userCode}，授权成功后自动完成。`,
      method: 'auto',
      cleanup: () => {
        cancelled = true;
      },
      callback: async () => {
        while (!cancelled && Date.now() < expiresAt) {
          await new Promise((r) => setTimeout(r, intervalMs));
          if (cancelled) break;
          const poll = await fetch(KIMI_TOKEN_URL, {
            method: 'POST',
            headers: {
              'content-type': 'application/x-www-form-urlencoded',
              'user-agent': 'KimiCLI/1.2.0',
            },
            body: new URLSearchParams({
              client_id: KIMI_CLIENT_ID,
              device_code: deviceCode,
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            }),
          });
          const body = (await poll.json().catch(() => ({}))) as Record<string, unknown>;
          if (poll.ok && typeof body.access_token === 'string') {
            const expiresIn = typeof body.expires_in === 'number' ? body.expires_in : 3600;
            const credential: StoredAuthRecord = {
              type: 'oauth',
              access: body.access_token,
              ...(typeof body.refresh_token === 'string' ? { refresh: body.refresh_token } : {}),
              expires: Date.now() + expiresIn * 1000,
            };
            return { ok: true, credential, accountLabel: 'Kimi Code OAuth' };
          }
          const errCode = String(body.error || '');
          if (errCode && errCode !== 'authorization_pending' && errCode !== 'slow_down') {
            return { ok: false, error: `Kimi Code authorization failed: ${errCode}` };
          }
        }
        return { ok: false, error: cancelled ? 'Cancelled' : 'Kimi Code device authorization timed out.' };
      },
    };
  }

  private async ensureFreshToken(providerId: ProxyProviderId): Promise<StoredAuthRecord> {
    const accountId = this.authStore.getActiveAccountId(providerId);
    const record = accountId ? this.authStore.getForProvider(providerId, accountId) : undefined;
    if (!record || !accountId) {
      throw new Error(`Provider "${providerId}" is not signed in.`);
    }
    if (record.type === 'api' && typeof record.key === 'string') return record;
    const expires = typeof record.expires === 'number' ? record.expires : 0;
    if (record.access && (!expires || Date.now() < expires - 60_000)) {
      return record;
    }
    if (!record.refresh) return record;

    if (providerId === 'codex') {
      const resp = await fetch(CODEX_TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: CODEX_CLIENT_ID,
          refresh_token: record.refresh,
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as Record<string, unknown>;
        const updated: StoredAuthRecord = {
          ...record,
          access: typeof data.access_token === 'string' ? data.access_token : record.access,
          refresh: typeof data.refresh_token === 'string' ? data.refresh_token : record.refresh,
          expires: Date.now() + Number(data.expires_in || 3600) * 1000,
        };
        this.authStore.updateAccount(providerId, accountId, updated);
        return updated;
      }
    } else if (providerId === 'claude-code') {
      const resp = await fetch(CLAUDE_TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          client_id: CLAUDE_CLIENT_ID,
          refresh_token: record.refresh,
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as Record<string, unknown>;
        const updated: StoredAuthRecord = {
          ...record,
          access: typeof data.access_token === 'string' ? data.access_token : record.access,
          refresh: typeof data.refresh_token === 'string' ? data.refresh_token : record.refresh,
          expires: Date.now() + Number(data.expires_in || 3600) * 1000,
        };
        this.authStore.updateAccount(providerId, accountId, updated);
        return updated;
      }
    } else if (providerId === 'kimi-code') {
      const resp = await fetch(KIMI_TOKEN_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'user-agent': 'KimiCLI/1.2.0',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: KIMI_CLIENT_ID,
          refresh_token: record.refresh,
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as Record<string, unknown>;
        const updated: StoredAuthRecord = {
          ...record,
          access: typeof data.access_token === 'string' ? data.access_token : record.access,
          refresh: typeof data.refresh_token === 'string' ? data.refresh_token : record.refresh,
          expires: Date.now() + Number(data.expires_in || 3600) * 1000,
        };
        this.authStore.updateAccount(providerId, accountId, updated);
        return updated;
      }
    }

    return record;
  }

  async discoverModels(providerId: ProxyProviderId, autoConfigure = true): Promise<DiscoveredProxyModel[]> {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const localHints = this.authStore.getLocalModelHints();

    const toDiscovered = (id: string, name: string, raw?: Record<string, unknown>, recommended = true): DiscoveredProxyModel => {
      const upstream = readUpstreamModelHint(raw);
      const inferred = inferModelCapabilities(id, meta.protocol, mergeModelHints(upstream, localHints.get(id)));
      return {
        id,
        name,
        protocol: meta.protocol,
        contextWindow: autoConfigure ? inferred.contextWindow : upstream.contextWindow,
        maxTokens: autoConfigure ? inferred.maxTokens : upstream.maxTokens,
        input: autoConfigure ? inferred.input : upstream.inputModalities?.includes('image') ? ['text', 'image'] : ['text'],
        ...(autoConfigure && inferred.reasoningEfforts ? { reasoningEfforts: inferred.reasoningEfforts } : {}),
        ...(autoConfigure && inferred.compat ? { compat: inferred.compat } : {}),
        recommended,
        ...(!raw ? { fallback: true } : {}),
        autoConfigured: autoConfigure,
      };
    };

    if (this.authStore.getActiveAccountId(providerId)) {
      try {
        const catalogPath = providerId === 'codex' ? `/v1/models?client_version=${CODEX_CATALOG_CLIENT_VERSION}`
          : providerId === 'claude-code' ? '/v1/models?limit=100' : '/v1/models';
        const res = await this.proxyRequest(providerId, catalogPath, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const payload = await res.json() as { models?: Record<string, unknown>[]; data?: Record<string, unknown>[] };
          const raw = payload.models ?? payload.data;
          if (Array.isArray(raw)) {
            const seen = new Set<string>();
            return raw.flatMap((entry) => {
              if (!entry || typeof entry !== 'object' || entry.lifecycle === 'retired' ||
                (typeof entry.visibility === 'string' && entry.visibility !== 'list')) return [];
              const id = entry.slug ?? entry.id;
              if (typeof id !== 'string' || !id || seen.has(id)) return [];
              seen.add(id);
              const name = entry.display_name ?? entry.name;
              return [toDiscovered(id, typeof name === 'string' ? name : id, entry, entry.lifecycle !== 'deprecated')];
            });
          }
        }
      } catch {
        // Fall back to suggestions when the upstream catalog is unavailable.
      }
    }

    const fallback = providerId === 'codex' ? CODEX_DEFAULT_MODELS : providerId === 'claude-code' ? CLAUDE_DEFAULT_MODELS : providerId === 'kimi-code' ? KIMI_DEFAULT_MODELS : [];
    return fallback.map((model) => toDiscovered(model.id, model.name, undefined, false));
  }

  async proxyRequest(providerId: ProxyProviderId, subPath: string, init: RequestInit): Promise<Response> {
    const auth = await this.ensureFreshToken(providerId);
    const token = auth.key || auth.access;
    if (!token) {
      return new Response(JSON.stringify({ error: { message: `${providerId} is missing credentials.` } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }

    const headers = new Headers(init.headers);
    headers.delete('host');
    headers.delete('content-length');
    const cleanSub = subPath.startsWith('/') ? subPath : `/${subPath}`;

    if (providerId === 'codex') {
      const stripped = cleanSub.startsWith('/v1/') ? cleanSub.slice(3) : cleanSub;
      const targetUrl = `${CODEX_API_BASE}${stripped}`;
      headers.set('authorization', `Bearer ${token}`);
      headers.set('originator', 'codex_cli_rs');
      headers.set('openai-beta', 'responses=experimental');
      if (typeof auth.accountId === 'string' && auth.accountId) {
        headers.set('chatgpt-account-id', auth.accountId);
      }
      return await fetch(targetUrl, { ...init, headers });
    }

    if (providerId === 'claude-code') {
      const targetUrl = `${CLAUDE_API_BASE}${cleanSub.startsWith('/v1/') ? cleanSub : `/v1${cleanSub}`}`;
      if (!headers.has('anthropic-version')) headers.set('anthropic-version', cleanSub.startsWith('/v1/models') ? '2026-10-21' : '2023-06-01');
      if (auth.type === 'api') {
        headers.delete('authorization');
        headers.set('x-api-key', token);
        return await fetch(targetUrl, { ...init, headers });
      }
      headers.delete('x-api-key');
      headers.set('authorization', `Bearer ${token}`);
      const existingBeta = headers.get('anthropic-beta') || '';
      const requiredBetas = ['oauth-2025-04-20', 'claude-code-20250219', 'interleaved-thinking-2025-05-14'];
      const mergedBeta = [...new Set([...existingBeta.split(',').map((s) => s.trim()).filter(Boolean), ...requiredBetas])].join(',');
      headers.set('anthropic-beta', mergedBeta);
      headers.set('user-agent', 'claude-cli/2.1.0 (external, cli)');
      return await fetch(targetUrl, { ...init, headers });
    }

    if (providerId === 'kimi-code') {
      const stripped = cleanSub.startsWith('/v1/') ? cleanSub.slice(3) : cleanSub;
      const targetUrl = `${KIMI_API_BASE}${stripped}`;
      headers.set('authorization', `Bearer ${token}`);
      headers.set('user-agent', 'KimiCLI/1.2.0');
      return await fetch(targetUrl, { ...init, headers });
    }

    return new Response(JSON.stringify({ error: { message: `Unknown native proxy: ${providerId}` } }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  }
}
