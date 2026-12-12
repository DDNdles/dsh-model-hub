import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelHubService } from '../src/host/service.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ModelHubService local auth import and loopback gateway', () => {
  it('migrates a legacy login, keeps several accounts and persists the active selection', async () => {
    const dataDir = makeTempDir('dmh-accounts-');
    fs.writeFileSync(path.join(dataDir, 'auth.json'), JSON.stringify({
      codex: { type: 'oauth', access: 'access-first', accountId: 'first' },
      workbuddy: { type: 'oauth', source: 'desktop', accountId: 'local-app' },
    }));
    const service = new ModelHubService({}, { dataDir, homeDir: dataDir, disableGateway: true });
    try {
      const store = service.authStore;
      const first = store.getActiveAccountId('codex')!;
      expect(store.getForProvider('workbuddy')?.source).toBe('desktop');
      service.saveApiKey('codex', 'second');
      const second = store.getActiveAccountId('codex')!;
      service.selectAccount('codex', first);
      store.updateAccount('codex', second, { type: 'api', key: 'rotated-second' });
      expect(store.getForProvider('codex')?.access).toBe('access-first');
      expect(service.authStore.listAccounts('codex')).toHaveLength(2);

      const restarted = new ModelHubService({}, { dataDir, homeDir: dataDir, disableGateway: true });
      try {
        expect(restarted.authStore.getActiveAccountId('codex')).toBe(first);
        expect(restarted.authStore.getForProvider('codex', second)?.key).toBe('rotated-second');
        restarted.signOut('codex', first);
        expect(restarted.authStore.getActiveAccountId('codex')).toBe(second);
        restarted.saveApiKey('codex', 'rotated-second');
        expect(restarted.authStore.listAccounts('codex')).toHaveLength(1);
      } finally {
        await restarted.dispose();
      }
    } finally {
      await service.dispose();
    }
  });

  it('reads the native model catalog of the selected account and uses its capability metadata', async () => {
    const dataDir = makeTempDir('dmh-live-models-');
    const service = new ModelHubService({}, { dataDir, homeDir: dataDir, disableGateway: true });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      expect(String(url)).toMatch(/codex\/models\?client_version=/);
      const headers = new Headers(init?.headers);
      const first = headers.get('authorization') === 'Bearer first-codex';
      return Response.json({ models: [
        { slug: 'hidden', visibility: 'hide' },
        {
          slug: first ? 'gpt-6.3-astra' : 'account-only-model',
          display_name: first ? 'Astra' : 'Account Only',
          supported_reasoning_levels: [{ effort: 'high' }],
          context_window: 500_000,
          input_modalities: ['text'],
        },
      ] });
    });
    try {
      service.saveApiKey('codex', 'first-codex');
      const firstId = service.authStore.getActiveAccountId('codex')!;
      service.saveApiKey('codex', 'second-codex');
      expect((await service.discoverProxyModels('codex')).map((model) => model.id)).toEqual(['account-only-model']);
      service.selectAccount('codex', firstId);
      const models = await service.discoverProxyModels('codex');
      expect(models).toHaveLength(1);
      expect(models[0]).toMatchObject({ id: 'gpt-6.3-astra', name: 'Astra', contextWindow: 500_000, input: ['text'], reasoningEfforts: { high: 'high' } });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      fetchMock.mockRestore();
      await service.dispose();
    }
  });

  it('detects and imports local Magpie and CLI credentials without mutating source files', async () => {
    const fakeHome = makeTempDir('dmh-home-');
    const dataDir = makeTempDir('dmh-data-');

    const magpieDir = path.join(fakeHome, '.config', 'magpie');
    fs.mkdirSync(magpieDir, { recursive: true });
    const magpieAuthPath = path.join(magpieDir, 'plugin-auth.json');
    const magpieAuthContent = JSON.stringify({
      zcode: { type: 'oauth', access: 'tok_zcode_1', email: 'user@z.ai' },
      'qoder-cn': { type: 'oauth', access: 'tok_qodercn_1', email: 'cn@qoder.cn' },
      workbuddy: { type: 'oauth', access: 'tok_wb_1', name: 'wb-user' },
    });
    fs.writeFileSync(magpieAuthPath, magpieAuthContent, 'utf8');

    const codexDir = path.join(fakeHome, '.codex');
    fs.mkdirSync(codexDir, { recursive: true });
    fs.writeFileSync(
      path.join(codexDir, 'auth.json'),
      JSON.stringify({ tokens: { access_token: 'tok_codex', refresh_token: 'ref_codex', account_id: 'acc_1' } }),
      'utf8',
    );

    const prevCodexHome = process.env.CODEX_HOME;
    process.env.CODEX_HOME = codexDir;

    const service = new ModelHubService({}, { dataDir, homeDir: fakeHome, disableGateway: true });
    try {
      const detected = service.authStore.detectAllLocalCredentials();
      expect(detected.zcode?.source).toBe('magpie');
      expect(detected.qodercn?.source).toBe('magpie');
      expect(detected.workbuddy?.source).toBe('magpie');
      expect(detected.codex?.source).toBe('cli');

      const imported = service.importAllLocal();
      expect(imported.imported).toEqual(expect.arrayContaining(['codex', 'zcode', 'qodercn', 'workbuddy']));
      expect(service.authStore.getForProvider('zcode')?.email).toBe('user@z.ai');
      expect(service.authStore.getForProvider('codex')?.access).toBe('tok_codex');

      // Source file untouched
      expect(fs.readFileSync(magpieAuthPath, 'utf8')).toBe(magpieAuthContent);

      // Sign-out only clears dsh-model-hub's own store
      service.signOut('zcode');
      expect(service.authStore.getForProvider('zcode')).toBeUndefined();
      expect(fs.readFileSync(magpieAuthPath, 'utf8')).toBe(magpieAuthContent);
    } finally {
      if (prevCodexHome === undefined) delete process.env.CODEX_HOME;
      else process.env.CODEX_HOME = prevCodexHome;
      await service.dispose();
    }
  });

  it('starts the embedded loopback proxy gateway and serves /health and /p/codex/v1/models', async () => {
    const fakeHome = makeTempDir('dmh-gw-home-');
    const dataDir = makeTempDir('dmh-gw-data-');
    const service = new ModelHubService({}, { dataDir, homeDir: fakeHome, preferredPort: 0 });

    try {
      const status = await service.ensureGatewayStarted();
      expect(status.running).toBe(true);
      expect(status.port).toBeGreaterThan(0);

      const healthRes = await fetch(`${status.baseUrl}/health`);
      expect(healthRes.status).toBe(200);
      const health = (await healthRes.json()) as { ok: boolean; plugin: string };
      expect(health.ok).toBe(true);
      expect(health.plugin).toBe('dsh-model-hub');

      const built = await service.buildDshRouteProfile('codex', [{ id: 'gpt-5.3-codex' }]);
      const modelsRes = await fetch(`${built.profile.baseURL}/models`);
      expect(modelsRes.status).toBe(200);
      const modelsPayload = (await modelsRes.json()) as { object: string; data: Array<{ id: string }> };
      expect(modelsPayload.object).toBe('list');
      expect(modelsPayload.data.some((m) => m.id === 'gpt-5.3-codex')).toBe(true);
      const wrongTokenRes = await fetch(
        `${status.baseUrl}/t/${'x'.repeat(32)}/p/codex/v1/models`,
      );
      expect(wrongTokenRes.status).toBe(404);

      expect(built.routeId).toBe('proxy-codex');
      expect(built.profile.api).toBe('openai-responses');
      expect(built.profile.baseURL).toMatch(new RegExp(`^${status.baseUrl}/t/[A-Za-z0-9_-]{32,128}/p/codex/v1$`));
      const firstModel = (built.profile.models as any[])[0];
      expect(firstModel.input).toEqual(['text', 'image']);
      expect(firstModel.reasoningEfforts?.high).toBe('high');

      const notFoundRes = await fetch(`${status.baseUrl}/p/not-a-proxy/v1/models`);
      expect(notFoundRes.status).toBe(404);
    } finally {
      await service.dispose();
    }
  });

  it('loads all 8 @magpie-community opencode.mjs plugins and preserves oauth type on callback completion', async () => {
    const fakeHome = makeTempDir('dmh-oc-home-');
    const dataDir = makeTempDir('dmh-oc-data-');
    const service = new ModelHubService({}, { dataDir, homeDir: fakeHome, disableGateway: true });

    try {
      const pluginProviders = [
        'zcode',
        'qoder',
        'qodercn',
        'workbuddy',
        'workbuddy-intl',
        'cursor',
        'opencode',
        'kiro',
      ] as const;

      for (const id of pluginProviders) {
        const hooks = await service.opencodeRuntime.ensureLoaded(id);
        expect(hooks.auth, `${id} should expose auth hooks`).toBeDefined();
        const methods = await service.opencodeRuntime.getMethods(id);
        expect(methods.length, `${id} should expose at least 1 auth method`).toBeGreaterThan(0);
      }

      const zenHooks = await service.opencodeRuntime.ensureLoaded('opencode');
      let zenAuth: unknown;
      (zenHooks.provider as any).models = async (_provider: unknown, context: { auth?: unknown }) => {
        zenAuth = context.auth;
        return { 'test-free-model': { name: 'Test Free Model', free: true } };
      };
      const zenModels = await service.opencodeRuntime.discoverModels('opencode');
      expect(zenAuth).toEqual({ type: 'api', key: 'public' });
      expect(zenModels.map((model) => model.id)).toEqual(['test-free-model']);

      // Verify Kiro protocol matches opencode-kiro-auth Anthropic Messages endpoint
      const kiroBuilt = await service.buildDshRouteProfile('kiro', [{ id: 'claude-sonnet-4-6' }]);
      expect(kiroBuilt.profile.api).toBe('anthropic-messages');

      // Verify plugin callback returning { type: 'success', access: '...' } is saved as type: 'oauth'
      const fakeStart = async () => ({
        url: 'https://example.com/oauth?a=1&b=2',
        instructions: 'Test browser sign-in',
        method: 'auto' as const,
        callback: async () => ({
          type: 'success',
          access: 'tok_wb_ai_123',
          refresh: 'ref_wb_ai_456',
          accountId: 'user@workbuddy.ai',
        }),
      });
      (service.opencodeRuntime as any).startMethod = fakeStart;

      const session = await service.startAuth('workbuddy-intl', 0, { openBrowser: false });
      expect(session.url).toBe('https://example.com/oauth?a=1&b=2');

      // Wait briefly for the auto callback microtask to settle
      await new Promise((r) => setTimeout(r, 20));
      const completed = service.getAuthSession(session.sessionId);
      expect(completed?.status).toBe('completed');
      const stored = service.authStore.getForProvider('workbuddy-intl');
      expect(stored?.type).toBe('oauth');
      expect(stored?.access).toBe('tok_wb_ai_123');
      expect(stored?.accountId).toBe('user@workbuddy.ai');
    } finally {
      await service.dispose();
    }
  });

  it('rejects a Codex OAuth callback with a mismatched state', async () => {
    const fakeHome = makeTempDir('dmh-oauth-home-');
    const dataDir = makeTempDir('dmh-oauth-data-');
    const service = new ModelHubService({}, { dataDir, homeDir: fakeHome, disableGateway: true });

    try {
      const session = await service.startAuth('codex', 0, { openBrowser: false });
      const authUrl = new URL(session.url!);
      const redirectUri = new URL(authUrl.searchParams.get('redirect_uri')!);
      redirectUri.hostname = '127.0.0.1';
      redirectUri.searchParams.set('code', 'attacker-code');
      redirectUri.searchParams.set('state', 'wrong-state');
      const response = await fetch(redirectUri);
      expect(response.status).toBe(400);
      service.cancelAuth(session.sessionId);
      expect(service.getAuthSession(session.sessionId)).toBeUndefined();
    } finally {
      await service.dispose();
    }
  });

  it('rejects a Claude OAuth code with a mismatched state before token exchange', async () => {
    const fakeHome = makeTempDir('dmh-claude-home-');
    const dataDir = makeTempDir('dmh-claude-data-');
    const service = new ModelHubService({}, { dataDir, homeDir: fakeHome, disableGateway: true });

    try {
      const started = await service.nativeRuntime.startMethod('claude-code', 0);
      const result = await started.callback?.('attacker-code#wrong-state');
      expect(result).toEqual({ ok: false, error: 'Claude OAuth state 校验失败，请重新开始登录。' });
    } finally {
      await service.dispose();
    }
  });

  it('redirects /auth/launch/:ticket both before and after startAuth resolves and reads real DSH settings.describe() array shape', async () => {
    const fakeHome = makeTempDir('dmh-launch-home-');
    const dataDir = makeTempDir('dmh-launch-data-');
    const fakeCtx = {
      settings: {
        // Real DSH host ctx.settings.describe() returns an array with `ns` + `value`
        describe: () => [
          {
            ns: 'llm-pi-ai',
            value: {
              providers: {
                'proxy-codex': { models: [{ id: 'gpt-5.3-codex' }, { id: 'gpt-5.4' }] },
                magpie: { models: [{ id: 'group/deepseek-v4.1-flash' }] },
              },
            },
          },
        ],
      },
    };
    const service = new ModelHubService(fakeCtx, { dataDir, homeDir: fakeHome, preferredPort: 0 });

    try {
      const status = await service.ensureGatewayStarted();
      const listed = await service.listProxies();
      const codexRow = listed.proxies.find((p) => p.meta.id === 'codex');
      expect(codexRow?.syncedToDsh).toBe(true);
      expect(codexRow?.syncedModelCount).toBe(2);

      // Case 1: browser hits /auth/launch/:ticket BEFORE startAuth resolves the URL
      const ticketEarly = 'ticketEarly1234567890abcdef';
      const pendingFetch = fetch(`${status.baseUrl}/auth/launch/${ticketEarly}`, { redirect: 'manual' });
      await new Promise((r) => setTimeout(r, 25));
      const session = await service.startAuth('codex', 0, {
        openBrowser: false,
        launchTicket: ticketEarly,
      });
      const resEarly = await pendingFetch;
      expect(resEarly.status).toBe(302);
      expect(resEarly.headers.get('location')).toBe(session.url);
      service.cancelAuth(session.sessionId);

      // Case 2: browser hits /auth/launch/:ticket AFTER startAuth already resolved it
      const resCached = await fetch(`${status.baseUrl}/auth/launch/${ticketEarly}`, { redirect: 'manual' });
      expect(resCached.status).toBe(302);
      expect(resCached.headers.get('location')).toBe(session.url);

      // Case 3: invalid ticket rejected cleanly
      const resBad = await fetch(`${status.baseUrl}/auth/launch/short`, { redirect: 'manual' });
      expect(resBad.status).toBe(404);
    } finally {
      await service.dispose();
    }
  });
});
