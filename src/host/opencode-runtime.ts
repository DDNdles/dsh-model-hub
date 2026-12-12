import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { MAGPIE_OPENCODE_PLUGINS } from 'virtual:dsh-magpie-plugins';
import { inferModelCapabilities, mergeModelHints, readUpstreamModelHint } from '../core/auto-config.js';
import {
  PROXY_PROVIDER_METADATA,
  type DiscoveredProxyModel,
  type ProxyAuthMethodInfo,
  type ProxyAuthPromptInfo,
  type ProxyProviderId,
} from '../core/types.js';
import type { ModelHubAuthStore, StoredAuthRecord } from './auth-store.js';

interface OpenCodePluginHooks {
  auth?: {
    provider?: string;
    loader?: (
      getAuth: () => Promise<StoredAuthRecord | undefined>,
      provider?: Record<string, unknown>,
    ) => Promise<{
      apiKey?: string;
      baseURL?: string;
      headers?: Record<string, string>;
      fetch?: typeof fetch;
    }>;
    methods?: Array<{
      type: 'oauth' | 'api';
      label: string;
      description?: string;
      prompts?: Array<{
        type?: string;
        key?: string;
        message?: string;
        placeholder?: string;
        options?: Array<{ label?: string; value?: string; hint?: string }>;
        condition?: (inputs: Record<string, string>) => boolean;
      }>;
      authorize?: (inputs?: Record<string, string>) => Promise<{
        url?: string;
        instructions?: string;
        method?: 'auto' | 'code';
        callback?: (code?: string, opts?: { signal?: AbortSignal }) => Promise<Record<string, unknown>>;
      }>;
    }>;
  };
  provider?: {
    models?: (
      provider: Record<string, unknown>,
      ctx?: { auth?: StoredAuthRecord },
    ) => Promise<Record<string, unknown> | undefined>;
  };
}

export interface OpenCodeLoaderResult {
  apiKey?: string;
  baseURL?: string;
  headers?: Record<string, string>;
  fetch: typeof fetch;
}

export class OpenCodePluginRuntime {
  private readonly loaded = new Map<string, Promise<OpenCodePluginHooks>>();
  private readonly authContext = new AsyncLocalStorage<{
    providerId: ProxyProviderId;
    accountId?: string;
    login?: { record?: StoredAuthRecord };
  }>();
  private readonly workDir: string;

  constructor(
    private readonly authStore: ModelHubAuthStore,
    dataDir: string,
  ) {
    this.workDir = path.join(dataDir, 'plugin-work');
    fs.mkdirSync(this.workDir, { recursive: true });
  }

  isPluginBacked(providerId: ProxyProviderId): boolean {
    return PROXY_PROVIDER_METADATA[providerId].backend === 'opencode-plugin';
  }

  private createPluginInput(providerId: ProxyProviderId) {
    const authContext = this.authContext;
    const authStore = this.authStore;
    const workDir = this.workDir;

    const noopAsync = async () => ({ data: undefined });
    const proxyStub = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'auth') {
            return {
              set: async (arg: { path?: { id?: string }; body?: StoredAuthRecord }) => {
                if (arg?.body && typeof arg.body === 'object') {
                  const scope = authContext.getStore();
                  if (scope?.providerId !== providerId) return { data: false };
                  if (scope.login) scope.login.record = arg.body;
                  else if (scope.accountId) authStore.updateAccount(providerId, scope.accountId, arg.body);
                }
                return { data: true };
              },
            };
          }
          if (prop === 'tui') {
            return { showToast: noopAsync };
          }
          if (prop === 'app') {
            return { log: noopAsync };
          }
          if (prop === 'config') {
            return { get: async () => ({ data: {} }) };
          }
          return new Proxy(noopAsync, {
            get: () => noopAsync,
          });
        },
      },
    );

    return {
      client: proxyStub,
      project: { id: 'dsh-model-hub', worktree: workDir },
      directory: workDir,
      worktree: workDir,
      magpie: true,
    };
  }

  async ensureLoaded(providerId: ProxyProviderId, instance = 'metadata'): Promise<OpenCodePluginHooks> {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    if (meta.backend !== 'opencode-plugin') {
      throw new Error(`Provider "${providerId}" is not an OpenCode plugin provider.`);
    }

    const pluginFn = MAGPIE_OPENCODE_PLUGINS[providerId];
    if (typeof pluginFn !== 'function') {
      throw new Error(`Bundled plugin handler not found for provider "${providerId}".`);
    }

    const load = async () => (await pluginFn(this.createPluginInput(providerId))) as OpenCodePluginHooks;
    if (instance === 'login') return load();
    const key = `${providerId}/${instance}`;
    const existing = this.loaded.get(key);
    if (existing) return existing;
    const pending = load().catch((error) => {
      this.loaded.delete(key);
      throw error;
    });
    this.loaded.set(key, pending);
    return pending;
  }

  forgetAccount(providerId: ProxyProviderId, accountId: string): void {
    this.loaded.delete(`${providerId}/${accountId}`);
  }

  async getMethods(providerId: ProxyProviderId): Promise<ProxyAuthMethodInfo[]> {
    try {
      const hooks = await this.ensureLoaded(providerId);
      const methods = hooks.auth?.methods ?? [];
      return methods.map((m, index) => {
        const prompts: ProxyAuthPromptInfo[] | undefined = Array.isArray(m.prompts) && m.prompts.length > 0
          ? m.prompts
              .filter((p): p is NonNullable<typeof p> & { key: string } => typeof p?.key === 'string' && p.key.length > 0)
              .map((p) => {
                const promptType: ProxyAuthPromptInfo['type'] =
                  p.type === 'select' ? 'select' : p.type === 'password' ? 'password' : 'text';
                const options = Array.isArray(p.options)
                  ? p.options
                      .filter((o) => typeof o?.value === 'string')
                      .map((o) => ({
                        label: String(o.label || o.value),
                        value: String(o.value),
                        ...(typeof o.hint === 'string' && o.hint ? { hint: o.hint } : {}),
                      }))
                  : undefined;
                let whenKey: string | undefined;
                let whenValue: string | undefined;
                if (typeof p.condition === 'function') {
                  // Detect simple equality conditions (e.g. Kiro enterprise startUrl/region)
                  const selectPrompt = m.prompts?.find((q) => q?.type === 'select' && typeof q?.key === 'string' && Array.isArray(q?.options));
                  if (selectPrompt?.key && Array.isArray(selectPrompt.options)) {
                    for (const opt of selectPrompt.options) {
                      if (typeof opt?.value === 'string') {
                        try {
                          if (p.condition({ [selectPrompt.key]: opt.value })) {
                            whenKey = selectPrompt.key;
                            whenValue = opt.value;
                            break;
                          }
                        } catch {
                          // ignore condition probe error
                        }
                      }
                    }
                  }
                }
                return {
                  key: p.key,
                  type: promptType,
                  message: String(p.message || p.key),
                  ...(typeof p.placeholder === 'string' && p.placeholder ? { placeholder: p.placeholder } : {}),
                  ...(options && options.length > 0 ? { options } : {}),
                  ...(whenKey && whenValue ? { whenKey, whenValue } : {}),
                };
              })
          : undefined;
        return {
          index,
          type: m.type === 'api' ? 'api' : 'oauth',
          label: m.label || (m.type === 'api' ? 'API Key' : 'OAuth Sign-In'),
          ...(m.description ? { description: m.description } : {}),
          ...(prompts && prompts.length > 0 ? { prompts } : {}),
        };
      });
    } catch {
      return [];
    }
  }

  async startMethod(
    providerId: ProxyProviderId,
    methodIndex: number,
    inputs?: Record<string, string>,
  ): Promise<{
    url?: string;
    instructions?: string;
    method?: 'auto' | 'code';
    callback?: (code?: string, opts?: { signal?: AbortSignal }) => Promise<Record<string, unknown>>;
    directApiKey?: boolean;
  }> {
    const login: { record?: StoredAuthRecord } = {};
    const scope = { providerId, login };
    const hooks = await this.authContext.run(scope, () => this.ensureLoaded(providerId, 'login'));
    const method = hooks.auth?.methods?.[methodIndex];
    if (!method) {
      throw new Error(`Auth method #${methodIndex} is not available for ${providerId}.`);
    }
    if (method.type === 'api' && typeof method.authorize !== 'function') {
      return { directApiKey: true };
    }
    if (typeof method.authorize !== 'function') {
      throw new Error(`Auth method "${method.label}" does not support authorize().`);
    }
    const effectiveInputs: Record<string, string> =
      providerId === 'kiro' && methodIndex === 0
        ? { loginMethod: 'portal', ...(inputs ?? {}) }
        : { ...(inputs ?? {}) };
    const res = await this.authContext.run(scope, () => method.authorize!(effectiveInputs));
    return {
      url: res?.url,
      instructions: res?.instructions,
      method: res?.method ?? 'auto',
      callback: res?.callback
        ? (code, options) => this.authContext.run(scope, async () => {
          const result = await res.callback!(code, options);
          return { ...login.record, ...result };
        })
        : undefined,
    };
  }

  async resolveLoader(providerId: ProxyProviderId, accountId = this.authStore.getActiveAccountId(providerId)): Promise<OpenCodeLoaderResult> {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const scope = { providerId, accountId };
    const hooks = await this.authContext.run(scope, () => this.ensureLoaded(providerId, accountId));
    const getAuth = async () => accountId ? this.authStore.getForProvider(providerId, accountId) : undefined;
    const providerStub: Record<string, unknown> = {
      id: meta.magpieKey,
      name: meta.name,
      models: {},
    };
    const loaded = await this.authContext.run(scope, () => hooks.auth?.loader?.(getAuth, providerStub));
    const fetcher = typeof loaded?.fetch === 'function' ? loaded.fetch : globalThis.fetch.bind(globalThis);
    return {
      apiKey: loaded?.apiKey,
      baseURL: loaded?.baseURL,
      headers: loaded?.headers,
      fetch: (input, init) => this.authContext.run(scope, () => fetcher(input, init)),
    };
  }

  async discoverModels(providerId: ProxyProviderId, autoConfigure = true): Promise<DiscoveredProxyModel[]> {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const accountId = this.authStore.getActiveAccountId(providerId);
    const scope = { providerId, accountId };
    const hooks = await this.authContext.run(scope, () => this.ensureLoaded(providerId, accountId));
    const auth = providerId === 'opencode'
      ? { type: 'api', key: 'public' }
      : accountId ? this.authStore.getForProvider(providerId, accountId) : undefined;
    const localHints = this.authStore.getLocalModelHints();

    const results: DiscoveredProxyModel[] = [];
    const seen = new Set<string>();

    const pushRaw = (id: string, raw: Record<string, unknown>) => {
      const cleanId = id.trim();
      if (!cleanId || seen.has(cleanId)) return;
      seen.add(cleanId);

      const hint = mergeModelHints(readUpstreamModelHint(raw), localHints.get(cleanId));

      const inferred = inferModelCapabilities(cleanId, meta.protocol, hint);
      results.push({
        id: cleanId,
        name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : cleanId,
        protocol: meta.protocol,
        contextWindow: autoConfigure ? inferred.contextWindow : hint.contextWindow,
        maxTokens: autoConfigure ? inferred.maxTokens : hint.maxTokens,
        input: autoConfigure ? inferred.input : (hint.inputModalities?.includes('image') || hint.images ? ['text', 'image'] : ['text']),
        ...(autoConfigure && inferred.reasoningEfforts ? { reasoningEfforts: inferred.reasoningEfforts } : {}),
        ...(autoConfigure && inferred.compat ? { compat: inferred.compat } : {}),
        ...(typeof raw.free === 'boolean' ? { free: raw.free } : {}),
        autoConfigured: autoConfigure,
      });
    };

    if (typeof hooks.provider?.models === 'function') {
      const providerStub: Record<string, unknown> = {
        id: meta.magpieKey,
        name: meta.name,
        models: {},
      };
      const discovered = await this.authContext.run(scope, () => hooks.provider!.models!(providerStub, { auth }));
      if (discovered && typeof discovered === 'object') {
        for (const [id, info] of Object.entries(discovered)) {
          if (info && typeof info === 'object') {
            pushRaw(id, info as Record<string, unknown>);
          }
        }
      }
    }

    // Fallback: call upstream /models via loader if provider.models() returned nothing
    if (results.length === 0) {
      const loader = await this.resolveLoader(providerId, accountId ?? 'guest');
      const base = (loader.baseURL || '').replace(/\/+$/, '');
      if (base) {
        const headers = new Headers(loader.headers ?? {});
        if (loader.apiKey && !headers.has('authorization')) {
          headers.set('authorization', `Bearer ${loader.apiKey}`);
        }
        const response = await loader.fetch(`${base}/models`, { method: 'GET', headers });
        if (response.ok) {
          const body = (await response.json()) as { data?: Array<Record<string, unknown>> };
          for (const item of body?.data ?? []) {
            if (typeof item?.id === 'string') pushRaw(item.id, item);
          }
        }
      }
    }

    return results;
  }

  async proxyRequest(
    providerId: ProxyProviderId,
    subPath: string,
    init: RequestInit,
  ): Promise<Response> {
    const loader = await this.resolveLoader(providerId);
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const base = (
      loader.baseURL ||
      meta.defaultUpstreamBaseUrl ||
      (meta.protocol === 'anthropic-messages' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1')
    ).replace(/\/+$/, '');
    const normalizedSub = subPath.startsWith('/') ? subPath : `/${subPath}`;

    let targetUrl: string;
    if (base.endsWith('/v1') && normalizedSub.startsWith('/v1/')) {
      targetUrl = `${base}${normalizedSub.slice(3)}`;
    } else if (base.endsWith('/v2') && normalizedSub.startsWith('/v1/')) {
      targetUrl = `${base}${normalizedSub.slice(3)}`;
    } else {
      targetUrl = `${base}${normalizedSub}`;
    }

    const headers = new Headers(init.headers);
    if (loader.headers) {
      for (const [k, v] of Object.entries(loader.headers)) {
        if (!headers.has(k)) headers.set(k, v);
      }
    }
    if (loader.apiKey) {
      if (meta.protocol === 'anthropic-messages') {
        headers.set('x-api-key', loader.apiKey);
      } else {
        headers.set('authorization', `Bearer ${loader.apiKey}`);
      }
    }
    headers.delete('host');
    headers.delete('content-length');

    return await loader.fetch(targetUrl, {
      ...init,
      headers,
    });
  }
}
