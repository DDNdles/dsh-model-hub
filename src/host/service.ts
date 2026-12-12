import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import {
  autoConfigureModelList,
  type BatchAutoConfigSummary,
} from '../core/auto-config.js';
import {
  PLUGIN_VERSION,
  PROXY_PROVIDER_IDS,
  PROXY_PROVIDER_METADATA,
  type DiscoveredProxyModel,
  type DshWireProtocol,
  type GatewayStatus,
  type HubPreferences,
  type ModelDraft,
  type ProxyAuthSessionView,
  type ProxyProviderId,
  type ProxyProviderStatus,
} from '../core/types.js';
import { extractAccountLabel, hasCredential, ModelHubAuthStore } from './auth-store.js';
import { LocalProxyGateway, type LaunchTicketResult } from './gateway.js';
import { NativeProxyRuntime } from './native-proxies.js';
import { OpenCodePluginRuntime } from './opencode-runtime.js';

interface ActiveAuthSession {
  view: ProxyAuthSessionView;
  callback?: (code?: string, opts?: { signal?: AbortSignal }) => Promise<unknown>;
  cleanup?: () => void;
  directApiKey?: boolean;
}

interface LaunchTicketEntry {
  result?: LaunchTicketResult;
  expiresAt: number;
  waiters: Array<(res: LaunchTicketResult | undefined) => void>;
}

const VALID_LAUNCH_TICKET_RE = /^[A-Za-z0-9_-]{16,80}$/;
const LAUNCH_TICKET_TTL_MS = 60_000;

function openExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const safeUrl = parsed.toString();
    if (process.platform === 'win32') {
      // Use rundll32 url.dll,FileProtocolHandler via execFile (no shell interpolation of `&`,
      // visible window activation so the browser comes to the foreground).
      const systemRoot = process.env.SystemRoot || 'C:\\Windows';
      const rundll32 = path.join(systemRoot, 'System32', 'rundll32.exe');
      const explorer = path.join(systemRoot, 'explorer.exe');
      execFile(rundll32, ['url.dll,FileProtocolHandler', safeUrl], { windowsHide: false }, (err) => {
        if (err) {
          execFile(explorer, [safeUrl], { windowsHide: false }, () => {});
        }
      });
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [safeUrl], { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
    } else {
      const child = spawn('xdg-open', [safeUrl], { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
    }
    return true;
  } catch {
    // Non-fatal: the URL is always rendered in the UI for manual click/copy
    return false;
  }
}

export class ModelHubService {
  readonly authStore: ModelHubAuthStore;
  readonly opencodeRuntime: OpenCodePluginRuntime;
  readonly nativeRuntime: NativeProxyRuntime;
  readonly gateway: LocalProxyGateway;

  private readonly authSessions = new Map<string, ActiveAuthSession>();
  private readonly lastErrors = new Map<ProxyProviderId, string>();
  private readonly launchTickets = new Map<string, LaunchTicketEntry>();

  constructor(
    private readonly ctx: any,
    options: { dataDir: string; homeDir?: string; preferredPort?: number; disableGateway?: boolean },
  ) {
    this.authStore = new ModelHubAuthStore({
      dataDir: options.dataDir,
      homeDir: options.homeDir,
    });
    const prefs = this.authStore.getPreferences();
    this.opencodeRuntime = new OpenCodePluginRuntime(this.authStore, options.dataDir);
    this.nativeRuntime = new NativeProxyRuntime(this.authStore);
    this.gateway = new LocalProxyGateway(
      this.opencodeRuntime,
      this.nativeRuntime,
      options.preferredPort ?? prefs.preferredPort,
      (ticket, signal) => this.waitForLaunchTicket(ticket, signal),
      this.authStore.getGatewayToken(),
    );
    if (!options.disableGateway) {
      void this.gateway.start().catch(() => {
        // Gateway errors are surfaced via getGatewayStatus()
      });
    }
  }

  private pruneExpiredLaunchTickets(): void {
    const now = Date.now();
    for (const [key, entry] of this.launchTickets) {
      if (entry.expiresAt <= now && entry.waiters.length === 0) {
        this.launchTickets.delete(key);
      }
    }
  }

  resolveLaunchTicket(ticket: string | undefined, result: LaunchTicketResult): void {
    if (!ticket || !VALID_LAUNCH_TICKET_RE.test(ticket)) return;
    this.pruneExpiredLaunchTickets();
    let entry = this.launchTickets.get(ticket);
    if (!entry) {
      entry = { expiresAt: Date.now() + LAUNCH_TICKET_TTL_MS, waiters: [] };
      this.launchTickets.set(ticket, entry);
    }
    entry.result = result;
    entry.expiresAt = Date.now() + LAUNCH_TICKET_TTL_MS;
    const pending = entry.waiters.splice(0, entry.waiters.length);
    for (const resolve of pending) resolve(result);
  }

  waitForLaunchTicket(
    ticket: string,
    signal?: AbortSignal,
    timeoutMs = 15_000,
  ): Promise<LaunchTicketResult | undefined> {
    if (!VALID_LAUNCH_TICKET_RE.test(ticket)) return Promise.resolve(undefined);
    this.pruneExpiredLaunchTickets();
    let entry = this.launchTickets.get(ticket);
    if (entry?.result) {
      return Promise.resolve(entry.result);
    }
    if (!entry) {
      entry = { expiresAt: Date.now() + Math.max(timeoutMs, LAUNCH_TICKET_TTL_MS), waiters: [] };
      this.launchTickets.set(ticket, entry);
    }
    return new Promise<LaunchTicketResult | undefined>((resolve) => {
      if (signal?.aborted) {
        resolve(undefined);
        return;
      }
      const targetEntry = entry!;
      const finish = (res: LaunchTicketResult | undefined) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        const idx = targetEntry.waiters.indexOf(finish);
        if (idx >= 0) targetEntry.waiters.splice(idx, 1);
        resolve(res);
      };
      const onAbort = () => finish(undefined);
      const timer = setTimeout(() => finish(undefined), timeoutMs);
      timer.unref?.();
      signal?.addEventListener('abort', onAbort, { once: true });
      targetEntry.waiters.push(finish);
    });
  }

  async ensureGatewayStarted(): Promise<GatewayStatus> {
    if (!this.gateway.running) {
      await this.gateway.start();
    }
    return this.getGatewayStatus();
  }

  async dispose(): Promise<void> {
    for (const session of this.authSessions.values()) {
      session.cleanup?.();
    }
    this.authSessions.clear();
    for (const entry of this.launchTickets.values()) {
      for (const resolve of entry.waiters.splice(0, entry.waiters.length)) {
        resolve({ error: 'Model Hub service stopped.' });
      }
    }
    this.launchTickets.clear();
    await this.gateway.stop();
  }

  getGatewayStatus(): GatewayStatus {
    const magpie = this.authStore.detectMagpieGateway();
    return {
      running: this.gateway.running,
      port: this.gateway.port,
      baseUrl: this.gateway.baseUrl,
      hostVersion: PLUGIN_VERSION,
      magpieDetected: magpie.detected,
      ...(magpie.baseUrl ? { magpieBaseUrl: magpie.baseUrl } : {}),
    };
  }

  getPreferences(): HubPreferences {
    return this.authStore.getPreferences();
  }

  updatePreferences(patch: Partial<HubPreferences>): HubPreferences {
    return this.authStore.updatePreferences(patch);
  }

  private getConfiguredPiAiProviders(): Record<string, any> {
    try {
      const settings = this.ctx?.settings;
      if (!settings) return {};
      const described = typeof settings.describe === 'function' ? settings.describe() : undefined;
      // Host ctx.settings.describe() returns an array of descriptors with `ns` + `value`
      const namespaces = Array.isArray(described) ? described : described?.namespaces;
      const piAi = Array.isArray(namespaces)
        ? namespaces.find((ns: any) => ns?.ns === 'llm-pi-ai' || ns?.namespace === 'llm-pi-ai')
        : undefined;
      const resolved = piAi?.value ?? piAi?.resolved ?? piAi?.user;
      if (resolved && typeof resolved === 'object' && resolved.providers && typeof resolved.providers === 'object') {
        return resolved.providers as Record<string, any>;
      }
    } catch {
      // ignore if settings service is unavailable
    }
    return {};
  }

  async listProxies(): Promise<{
    gateway: GatewayStatus;
    preferences: HubPreferences;
    proxies: ProxyProviderStatus[];
  }> {
    await this.ensureGatewayStarted().catch(() => undefined);
    const localDetected = this.authStore.detectAllLocalCredentials();
    const dshProviders = this.getConfiguredPiAiProviders();

    const proxies = await Promise.all(
      PROXY_PROVIDER_IDS.map(async (id): Promise<ProxyProviderStatus> => {
        const meta = PROXY_PROVIDER_METADATA[id];
        const auth = this.authStore.getForProvider(id);
        const connected = Boolean(meta.keyless || (auth && Object.keys(auth).length > 0));
        const dshRoute = dshProviders[meta.dshRouteId];
        const syncedModels = Array.isArray(dshRoute?.models) ? dshRoute.models.length : 0;
        const methods =
          meta.backend === 'opencode-plugin'
            ? await this.opencodeRuntime.getMethods(id)
            : this.nativeRuntime.getMethods(id);

        const authKind: ProxyProviderStatus['authKind'] = meta.keyless
          ? 'keyless'
          : auth?.type === 'api' || typeof auth?.key === 'string'
            ? 'api'
            : connected
              ? 'oauth'
              : undefined;

        const accountLabel = meta.keyless ? 'Public Free Tier' : extractAccountLabel(auth);
        return {
          meta,
          connected,
          accounts: this.authStore.listAccounts(id),
          ...(accountLabel ? { accountLabel } : {}),
          ...(authKind ? { authKind } : {}),
          syncedToDsh: Boolean(dshRoute),
          syncedModelCount: syncedModels,
          ...(localDetected[id] ? { detectedLocal: localDetected[id] } : {}),
          methods,
          gatewayUrl: this.gateway.providerBaseUrl(id, meta.apiPath),
          ...(this.lastErrors.has(id) ? { lastError: this.lastErrors.get(id) } : {}),
        };
      }),
    );

    return {
      gateway: this.getGatewayStatus(),
      preferences: this.getPreferences(),
      proxies,
    };
  }

  importLocal(providerId: ProxyProviderId): { ok: boolean; accountLabel?: string; sourceLabel?: string; error?: string } {
    this.lastErrors.delete(providerId);
    const res = this.authStore.importLocalCredential(providerId);
    if (!res.ok && res.error) {
      this.lastErrors.set(providerId, res.error);
    }
    return res;
  }

  importAllLocal(): { imported: ProxyProviderId[]; skipped: ProxyProviderId[] } {
    const imported: ProxyProviderId[] = [];
    const skipped: ProxyProviderId[] = [];
    for (const id of PROXY_PROVIDER_IDS) {
      if (PROXY_PROVIDER_METADATA[id].keyless) continue;
      if (this.authStore.getForProvider(id)) {
        skipped.push(id);
        continue;
      }
      const res = this.authStore.importLocalCredential(id);
      if (res.ok) imported.push(id);
      else skipped.push(id);
    }
    return { imported, skipped };
  }

  saveApiKey(providerId: ProxyProviderId, key: string): { ok: boolean; accountLabel?: string } {
    const trimmed = key.trim();
    if (!trimmed) throw new Error('API Key / Token cannot be empty.');
    this.lastErrors.delete(providerId);
    this.authStore.setForProvider(providerId, { type: 'api', key: trimmed });
    return { ok: true, accountLabel: 'API Key' };
  }

  selectAccount(providerId: ProxyProviderId, accountId: string): { ok: boolean } {
    this.authStore.selectAccount(providerId, accountId);
    this.lastErrors.delete(providerId);
    return { ok: true };
  }

  signOut(providerId: ProxyProviderId, accountId = this.authStore.getActiveAccountId(providerId)): { ok: boolean } {
    this.lastErrors.delete(providerId);
    if (accountId) {
      this.authStore.removeForProvider(providerId, accountId);
      this.opencodeRuntime.forgetAccount(providerId, accountId);
    }
    return { ok: true };
  }

  openUrl(url: string): { ok: boolean } {
    return { ok: openExternalUrl(url) };
  }

  async startAuth(
    providerId: ProxyProviderId,
    methodIndex = 0,
    options?: { openBrowser?: boolean; apiKey?: string; inputs?: Record<string, string>; launchTicket?: string },
  ): Promise<ProxyAuthSessionView> {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    this.lastErrors.delete(providerId);
    const launchTicket = options?.launchTicket;

    try {
      if (options?.apiKey && options.apiKey.trim().length > 0) {
        this.saveApiKey(providerId, options.apiKey);
        this.resolveLaunchTicket(launchTicket, { error: '已通过 API Key 完成认证。' });
        return {
          sessionId: crypto.randomUUID(),
          providerId,
          methodIndex,
          methodLabel: 'API Key',
          status: 'completed',
          accountLabel: 'API Key',
        };
      }

      const sessionId = crypto.randomUUID();
      const methods =
        meta.backend === 'opencode-plugin'
          ? await this.opencodeRuntime.getMethods(providerId)
          : this.nativeRuntime.getMethods(providerId);
      const methodLabel = methods[methodIndex]?.label ?? 'Sign In';
      const shouldHostOpen = options?.openBrowser === true || (options?.openBrowser !== false && !launchTicket);

      if (meta.backend === 'native') {
        const started = await this.nativeRuntime.startMethod(providerId, methodIndex);
        if (started.directApiKey) {
          this.resolveLaunchTicket(launchTicket, { error: '该方式需在 DeepSeek Harness 中直接粘贴令牌。' });
          const view: ProxyAuthSessionView = {
            sessionId,
            providerId,
            methodIndex,
            methodLabel,
            status: 'awaiting_code',
            instructions: '请粘贴该服务的 API Key 或 OAuth 访问令牌。',
          };
          this.authSessions.set(sessionId, { view, directApiKey: true });
          return view;
        }

        const view: ProxyAuthSessionView = {
          sessionId,
          providerId,
          methodIndex,
          methodLabel,
          status: started.method === 'code' ? 'awaiting_code' : 'pending',
          ...(started.url ? { url: started.url } : {}),
          ...(started.instructions ? { instructions: started.instructions } : {}),
          ...(started.userCode ? { userCode: started.userCode } : {}),
        };
        const active: ActiveAuthSession = {
          view,
          callback: started.callback,
          cleanup: started.cleanup,
        };
        this.authSessions.set(sessionId, active);

        if (started.url) {
          this.resolveLaunchTicket(launchTicket, { url: started.url });
          if (shouldHostOpen) {
            openExternalUrl(started.url);
          }
        } else {
          this.resolveLaunchTicket(launchTicket, { error: '当前登录方式未提供外部网页链接。' });
        }

        if (started.method === 'auto' && started.callback) {
          void started
            .callback()
            .then((result) => {
              if (this.authSessions.get(sessionId) !== active) return;
              if (result.ok) {
                if (!result.credential) throw new Error('No credentials were returned.');
                this.authStore.setForProvider(providerId, result.credential);
                active.view = {
                  ...active.view,
                  status: 'completed',
                  ...(result.accountLabel ? { accountLabel: result.accountLabel } : {}),
                };
              } else {
                active.view = {
                  ...active.view,
                  status: 'failed',
                  error: result.error || 'Authorization failed.',
                };
              }
            })
            .catch((err) => {
              if (this.authSessions.get(sessionId) !== active) return;
              active.view = {
                ...active.view,
                status: 'failed',
                error: err instanceof Error ? err.message : String(err),
              };
            });
        }

        return view;
      }

      // OpenCode plugin-backed provider
      const started = await this.opencodeRuntime.startMethod(providerId, methodIndex, options?.inputs);
      if (started.directApiKey) {
        this.resolveLaunchTicket(launchTicket, { error: '该方式需在 DeepSeek Harness 中直接输入 API Key。' });
        const view: ProxyAuthSessionView = {
          sessionId,
          providerId,
          methodIndex,
          methodLabel,
          status: 'awaiting_code',
          instructions: '请输入 API Key / 授权令牌并提交。',
        };
        this.authSessions.set(sessionId, { view, directApiKey: true });
        return view;
      }

      const abortController = new AbortController();
      const view: ProxyAuthSessionView = {
        sessionId,
        providerId,
        methodIndex,
        methodLabel,
        status: started.method === 'code' ? 'awaiting_code' : 'pending',
        ...(started.url ? { url: started.url } : {}),
        ...(started.instructions ? { instructions: started.instructions } : {}),
      };
      const active: ActiveAuthSession = {
        view,
        callback: started.callback,
        cleanup: () => abortController.abort(),
      };
      this.authSessions.set(sessionId, active);

      if (started.url) {
        this.resolveLaunchTicket(launchTicket, { url: started.url });
        if (shouldHostOpen) {
          openExternalUrl(started.url);
        }
      } else {
        this.resolveLaunchTicket(launchTicket, { error: '当前登录方式未提供外部网页链接。' });
      }

      if (started.method === 'auto' && started.callback) {
        void started
          .callback(undefined, { signal: abortController.signal })
          .then((res: any) => {
            if (abortController.signal.aborted) return;
            if (res?.type === 'failed') {
              active.view = {
                ...active.view,
                status: 'failed',
                error: res.message || res.error || 'Sign-in failed.',
              };
              return;
            }
            if (!res || typeof res !== 'object' || !hasCredential(res)) throw new Error('No credentials were returned.');
            this.authStore.setForProvider(providerId, { ...res, type: res.key ? 'api' : 'oauth' });
            const stored = this.authStore.getForProvider(providerId);
            active.view = {
              ...active.view,
              status: 'completed',
              accountLabel: extractAccountLabel(stored),
            };
          })
          .catch((err) => {
            if (abortController.signal.aborted) return;
            active.view = {
              ...active.view,
              status: 'failed',
              error: err instanceof Error ? err.message : String(err),
            };
          });
      }

      return view;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.resolveLaunchTicket(launchTicket, { error: msg });
      throw err;
    }
  }

  getAuthSession(sessionId: string): ProxyAuthSessionView | undefined {
    return this.authSessions.get(sessionId)?.view;
  }

  async submitAuthCode(sessionId: string, code: string): Promise<ProxyAuthSessionView> {
    const active = this.authSessions.get(sessionId);
    if (!active) throw new Error(`Auth session "${sessionId}" not found.`);

    if (active.directApiKey) {
      const saved = this.saveApiKey(active.view.providerId, code);
      active.view = {
        ...active.view,
        status: 'completed',
        accountLabel: saved.accountLabel,
      };
      return active.view;
    }

    if (!active.callback) {
      throw new Error('This auth session does not accept a manual code.');
    }

    const res = (await active.callback(code)) as Record<string, unknown> | undefined;
    if (this.authSessions.get(sessionId) !== active || active.view.status === 'cancelled') return active.view;
    if (res?.ok === false || res?.type === 'failed') {
      active.view = {
        ...active.view,
        status: 'failed',
        error: String(res.error || res.message || 'Verification failed.'),
      };
      return active.view;
    }

    if (PROXY_PROVIDER_METADATA[active.view.providerId].backend === 'opencode-plugin') {
      if (!res || !hasCredential(res)) throw new Error('No credentials were returned.');
      this.authStore.setForProvider(active.view.providerId, { ...res, type: res.key ? 'api' : 'oauth' });
    } else {
      const credential = res?.credential;
      if (!credential || typeof credential !== 'object') throw new Error('No credentials were returned.');
      this.authStore.setForProvider(active.view.providerId, { ...credential });
    }
    const stored = this.authStore.getForProvider(active.view.providerId);
    active.view = {
      ...active.view,
      status: 'completed',
      accountLabel: typeof res?.accountLabel === 'string' ? res.accountLabel : extractAccountLabel(stored),
    };
    return active.view;
  }

  cancelAuth(sessionId: string): { ok: boolean } {
    const active = this.authSessions.get(sessionId);
    if (active) {
      active.cleanup?.();
      active.view = { ...active.view, status: 'cancelled' };
      this.authSessions.delete(sessionId);
    }
    return { ok: true };
  }

  async discoverProxyModels(
    providerId: ProxyProviderId,
    autoConfigure?: boolean,
  ): Promise<DiscoveredProxyModel[]> {
    const useAuto = autoConfigure ?? this.getPreferences().autoConfigureOnImport;
    this.lastErrors.delete(providerId);
    try {
      const meta = PROXY_PROVIDER_METADATA[providerId];
      if (meta.backend === 'opencode-plugin') {
        return await this.opencodeRuntime.discoverModels(providerId, useAuto);
      }
      return await this.nativeRuntime.discoverModels(providerId, useAuto);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastErrors.set(providerId, msg);
      throw err;
    }
  }

  /**
   * Build a clean DSH `llm-pi-ai` provider profile object ready to be saved via
   * `remote.settings.mutate('llm-pi-ai', [{ op: 'set', path: ['providers', routeId], value }])`.
   */
  async buildDshRouteProfile(
    providerId: ProxyProviderId,
    selectedModels: readonly ModelDraft[],
    displayNameOverride?: string,
    alreadyConfigured = false,
  ): Promise<{ routeId: string; profile: Record<string, unknown> }> {
    await this.ensureGatewayStarted();
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const baseURL = this.gateway.providerBaseUrl(providerId, meta.apiPath);
    const autoSummary = !alreadyConfigured && this.getPreferences().autoConfigureOnImport
      ? autoConfigureModelList(selectedModels, meta.protocol, this.authStore.getLocalModelHints(), false)
      : { models: [...selectedModels] };

    return {
      routeId: meta.dshRouteId,
      profile: {
        displayName: displayNameOverride?.trim() || `${meta.shortName} · 反代`,
        api: meta.protocol,
        baseURL,
        streamIdleTimeoutMs: 600_000,
        models: autoSummary.models,
      },
    };
  }

  autoConfigureModels(
    models: readonly ModelDraft[],
    protocol?: DshWireProtocol,
    overwrite = false,
  ): BatchAutoConfigSummary {
    return autoConfigureModelList(models, protocol, this.authStore.getLocalModelHints(), overwrite);
  }
}
