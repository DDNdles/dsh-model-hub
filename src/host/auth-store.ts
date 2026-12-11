import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_HUB_PREFERENCES,
  PROXY_PROVIDER_IDS,
  PROXY_PROVIDER_METADATA,
  type DetectedLocalAuth,
  type HubPreferences,
  type ProxyProviderId,
} from '../core/types.js';
import type { UpstreamModelHint } from '../core/auto-config.js';

export type StoredAuthRecord = Record<string, unknown> & {
  type?: 'oauth' | 'api' | string;
  access?: string;
  refresh?: string;
  expires?: number;
  key?: string;
  accountId?: string;
  email?: string;
  name?: string;
  account?: string;
};

export interface AuthStoreOptions {
  readonly dataDir: string;
  readonly homeDir?: string;
}

function readJsonSafe(filePath: string): unknown {
  try {
    if (!fs.existsSync(filePath)) return undefined;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return undefined;
  }
}

function writeJsonAtomic(filePath: string, value: unknown, mode = 0o600): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode });
  try {
    fs.renameSync(tmp, filePath);
  } catch {
    fs.copyFileSync(tmp, filePath);
    fs.rmSync(tmp, { force: true });
  }
  try {
    if (process.platform === 'win32') {
      const account = `${process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\` : ''}${process.env.USERNAME || ''}`;
      if (account) {
        execFileSync('icacls.exe', [filePath, '/inheritance:r', '/grant:r', `${account}:F`], {
          stdio: 'ignore',
          windowsHide: true,
        });
      }
    } else {
      fs.chmodSync(filePath, mode);
    }
  } catch {
    // Best effort: file creation remains successful if the platform ACL tool is unavailable.
  }
}

export function extractAccountLabel(record: StoredAuthRecord | undefined): string | undefined {
  if (!record || typeof record !== 'object') return undefined;
  for (const field of ['email', 'account', 'name', 'user', 'username', 'login', 'plan', 'accountId']) {
    const val = record[field];
    if (typeof val === 'string' && val.trim().length > 0 && val.length <= 80) {
      return val.trim();
    }
  }
  const nestedUser = record.user as Record<string, unknown> | undefined;
  if (nestedUser && typeof nestedUser === 'object') {
    for (const field of ['email', 'name', 'username']) {
      const val = nestedUser[field];
      if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    }
  }
  if (record.type === 'api' || typeof record.key === 'string') return 'API Key';
  if (record.type === 'oauth' || typeof record.access === 'string' || typeof record.refresh === 'string') {
    return 'OAuth';
  }
  return undefined;
}

export class ModelHubAuthStore {
  private readonly authFile: string;
  private readonly prefsFile: string;
  private readonly homeDir: string;
  private cache: Record<string, StoredAuthRecord> | undefined;
  private prefsCache: HubPreferences | undefined;
  private magpieCatalogCache: Map<string, UpstreamModelHint> | undefined;

  constructor(options: AuthStoreOptions) {
    this.authFile = path.join(options.dataDir, 'auth.json');
    this.prefsFile = path.join(options.dataDir, 'preferences.json');
    this.homeDir = options.homeDir ?? os.homedir();
  }

  getAll(): Record<string, StoredAuthRecord> {
    if (!this.cache) {
      const raw = readJsonSafe(this.authFile);
      this.cache =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? { ...(raw as Record<string, StoredAuthRecord>) }
          : {};
    }
    return this.cache;
  }

  getByKey(key: string): StoredAuthRecord | undefined {
    const record = this.getAll()[key];
    return record ? { ...record } : undefined;
  }

  getForProvider(providerId: ProxyProviderId): StoredAuthRecord | undefined {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    return this.getByKey(meta.magpieKey) ?? this.getByKey(providerId);
  }

  setByKey(key: string, value: StoredAuthRecord): void {
    const all = this.getAll();
    all[key] = { ...value };
    writeJsonAtomic(this.authFile, all, 0o600);
  }

  setForProvider(providerId: ProxyProviderId, value: StoredAuthRecord): void {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    this.setByKey(meta.magpieKey, value);
  }

  removeForProvider(providerId: ProxyProviderId): void {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const all = this.getAll();
    let changed = false;
    if (Object.prototype.hasOwnProperty.call(all, meta.magpieKey)) {
      delete all[meta.magpieKey];
      changed = true;
    }
    if (Object.prototype.hasOwnProperty.call(all, providerId)) {
      delete all[providerId];
      changed = true;
    }
    if (changed) writeJsonAtomic(this.authFile, all, 0o600);
  }

  getPreferences(): HubPreferences {
    if (!this.prefsCache) {
      const raw = readJsonSafe(this.prefsFile) as Partial<HubPreferences> | undefined;
      this.prefsCache = {
        autoConfigureOnImport:
          typeof raw?.autoConfigureOnImport === 'boolean'
            ? raw.autoConfigureOnImport
            : DEFAULT_HUB_PREFERENCES.autoConfigureOnImport,
        defaultCompactRows:
          typeof raw?.defaultCompactRows === 'boolean'
            ? raw.defaultCompactRows
            : DEFAULT_HUB_PREFERENCES.defaultCompactRows,
        preferredPort:
          typeof raw?.preferredPort === 'number' && raw.preferredPort >= 1024 && raw.preferredPort <= 65535
            ? Math.round(raw.preferredPort)
            : DEFAULT_HUB_PREFERENCES.preferredPort,
      };
    }
    return this.prefsCache;
  }

  getGatewayToken(): string {
    const tokenFile = path.join(path.dirname(this.authFile), 'gateway.token');
    const existing = readJsonSafe(tokenFile);
    if (typeof existing === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(existing)) return existing;
    const token = crypto.randomBytes(32).toString('base64url');
    writeJsonAtomic(tokenFile, token, 0o600);
    return token;
  }

  updatePreferences(patch: Partial<HubPreferences>): HubPreferences {
    const current = this.getPreferences();
    const next: HubPreferences = {
      autoConfigureOnImport:
        typeof patch.autoConfigureOnImport === 'boolean'
          ? patch.autoConfigureOnImport
          : current.autoConfigureOnImport,
      defaultCompactRows:
        typeof patch.defaultCompactRows === 'boolean'
          ? patch.defaultCompactRows
          : current.defaultCompactRows,
      preferredPort:
        typeof patch.preferredPort === 'number' && patch.preferredPort >= 1024 && patch.preferredPort <= 65535
          ? Math.round(patch.preferredPort)
          : current.preferredPort,
    };
    this.prefsCache = next;
    writeJsonAtomic(this.prefsFile, next, 0o600);
    return next;
  }

  private readMagpiePluginAuth(): Record<string, StoredAuthRecord> {
    const file = path.join(this.homeDir, '.config', 'magpie', 'plugin-auth.json');
    const raw = readJsonSafe(file);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return raw as Record<string, StoredAuthRecord>;
  }

  private readMagpieLogins(): Record<string, unknown>[] {
    const file = path.join(this.homeDir, '.config', 'magpie', 'logins.json');
    const raw = readJsonSafe(file);
    if (Array.isArray(raw)) return raw.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
    return [];
  }

  private findMagpieLogin(providerAliases: readonly string[]): StoredAuthRecord | undefined {
    const logins = this.readMagpieLogins();
    const wanted = new Set(providerAliases.map((s) => s.toLowerCase()));
    for (const entry of logins) {
      const p = String(entry.provider ?? entry.kind ?? entry.id ?? '').toLowerCase();
      if (!wanted.has(p)) continue;
      const access = typeof entry.access === 'string' ? entry.access : typeof entry.accessToken === 'string' ? entry.accessToken : typeof entry.access_token === 'string' ? entry.access_token : undefined;
      const refresh = typeof entry.refresh === 'string' ? entry.refresh : typeof entry.refreshToken === 'string' ? entry.refreshToken : typeof entry.refresh_token === 'string' ? entry.refresh_token : undefined;
      if (access || refresh) {
        return {
          type: 'oauth',
          ...(access ? { access } : {}),
          ...(refresh ? { refresh } : {}),
          ...(typeof entry.expires === 'number' ? { expires: entry.expires } : {}),
          ...(typeof entry.expiresAt === 'number' ? { expires: entry.expiresAt } : {}),
          ...(typeof entry.accountId === 'string' ? { accountId: entry.accountId } : {}),
          ...(typeof entry.email === 'string' ? { email: entry.email } : {}),
        };
      }
    }
    return undefined;
  }

  private readLocalCliAuth(providerId: ProxyProviderId): { record: StoredAuthRecord; source: 'cli' | 'desktop'; sourceLabel: string } | undefined {
    if (providerId === 'codex') {
      const codexPath = path.join(process.env.CODEX_HOME || path.join(this.homeDir, '.codex'), 'auth.json');
      const raw = readJsonSafe(codexPath) as Record<string, unknown> | undefined;
      if (raw && typeof raw === 'object') {
        const tokens = (raw.tokens as Record<string, unknown> | undefined) ?? raw;
        const access = typeof tokens.access_token === 'string' ? tokens.access_token : typeof raw.access_token === 'string' ? raw.access_token : undefined;
        const refresh = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : typeof raw.refresh_token === 'string' ? raw.refresh_token : undefined;
        const accountId = typeof tokens.account_id === 'string' ? tokens.account_id : undefined;
        if (access || refresh) {
          return {
            record: {
              type: 'oauth',
              ...(access ? { access } : {}),
              ...(refresh ? { refresh } : {}),
              ...(accountId ? { accountId } : {}),
            },
            source: 'cli',
            sourceLabel: '~/.codex/auth.json',
          };
        }
      }
    }

    if (providerId === 'claude-code') {
      const claudePath = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(this.homeDir, '.claude'), '.credentials.json');
      const raw = readJsonSafe(claudePath) as Record<string, unknown> | undefined;
      const oauth = raw?.claudeAiOauth as Record<string, unknown> | undefined;
      if (oauth && typeof oauth === 'object' && (typeof oauth.accessToken === 'string' || typeof oauth.refreshToken === 'string')) {
        return {
          record: {
            type: 'oauth',
            ...(typeof oauth.accessToken === 'string' ? { access: oauth.accessToken } : {}),
            ...(typeof oauth.refreshToken === 'string' ? { refresh: oauth.refreshToken } : {}),
            ...(typeof oauth.expiresAt === 'number' ? { expires: oauth.expiresAt } : {}),
          },
          source: 'cli',
          sourceLabel: '~/.claude/.credentials.json',
        };
      }
    }

    if (providerId === 'kimi-code') {
      const kimiPath = path.join(this.homeDir, '.kimi', 'credentials', 'kimi-code.json');
      const raw = readJsonSafe(kimiPath) as Record<string, unknown> | undefined;
      if (raw && typeof raw === 'object' && (typeof raw.access_token === 'string' || typeof raw.refresh_token === 'string')) {
        return {
          record: {
            type: 'oauth',
            ...(typeof raw.access_token === 'string' ? { access: raw.access_token } : {}),
            ...(typeof raw.refresh_token === 'string' ? { refresh: raw.refresh_token } : {}),
            ...(typeof raw.expires_at === 'number'
              ? { expires: raw.expires_at > 1e12 ? raw.expires_at : raw.expires_at * 1000 }
              : {}),
          },
          source: 'cli',
          sourceLabel: '~/.kimi/credentials/kimi-code.json',
        };
      }
    }

    return undefined;
  }

  detectLocalCredential(providerId: ProxyProviderId): DetectedLocalAuth | undefined {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const magpieAuth = this.readMagpiePluginAuth();
    const magpieDirect = magpieAuth[meta.magpieKey];
    if (magpieDirect && typeof magpieDirect === 'object' && Object.keys(magpieDirect).length > 0) {
      return {
        providerId,
        source: 'magpie',
        sourceLabel: 'Magpie (~/.config/magpie)',
        accountHint: extractAccountLabel(magpieDirect),
      };
    }

    if (providerId === 'codex' || providerId === 'claude-code' || providerId === 'kimi-code') {
      const aliases =
        providerId === 'codex'
          ? ['codex', 'openai-codex', 'chatgpt']
          : providerId === 'claude-code'
            ? ['claude', 'claude-code', 'anthropic']
            : ['kimi', 'kimi-code', 'kimi-coding'];
      const magpieLogin = this.findMagpieLogin(aliases);
      if (magpieLogin) {
        return {
          providerId,
          source: 'magpie',
          sourceLabel: 'Magpie (~/.config/magpie)',
          accountHint: extractAccountLabel(magpieLogin),
        };
      }
    }

    const cli = this.readLocalCliAuth(providerId);
    if (cli) {
      return {
        providerId,
        source: cli.source,
        sourceLabel: cli.sourceLabel,
        accountHint: extractAccountLabel(cli.record),
      };
    }

    return undefined;
  }

  detectAllLocalCredentials(): Partial<Record<ProxyProviderId, DetectedLocalAuth>> {
    const out: Partial<Record<ProxyProviderId, DetectedLocalAuth>> = {};
    for (const id of PROXY_PROVIDER_IDS) {
      const detected = this.detectLocalCredential(id);
      if (detected) out[id] = detected;
    }
    return out;
  }

  importLocalCredential(providerId: ProxyProviderId): { ok: boolean; accountLabel?: string; sourceLabel?: string; error?: string } {
    const meta = PROXY_PROVIDER_METADATA[providerId];
    const magpieAuth = this.readMagpiePluginAuth();
    const magpieDirect = magpieAuth[meta.magpieKey];
    if (magpieDirect && typeof magpieDirect === 'object' && Object.keys(magpieDirect).length > 0) {
      this.setForProvider(providerId, magpieDirect);
      return {
        ok: true,
        accountLabel: extractAccountLabel(magpieDirect),
        sourceLabel: 'Magpie (~/.config/magpie)',
      };
    }

    if (providerId === 'codex' || providerId === 'claude-code' || providerId === 'kimi-code') {
      const aliases =
        providerId === 'codex'
          ? ['codex', 'openai-codex', 'chatgpt']
          : providerId === 'claude-code'
            ? ['claude', 'claude-code', 'anthropic']
            : ['kimi', 'kimi-code', 'kimi-coding'];
      const magpieLogin = this.findMagpieLogin(aliases);
      if (magpieLogin) {
        this.setForProvider(providerId, magpieLogin);
        return {
          ok: true,
          accountLabel: extractAccountLabel(magpieLogin),
          sourceLabel: 'Magpie (~/.config/magpie)',
        };
      }
    }

    const cli = this.readLocalCliAuth(providerId);
    if (cli) {
      this.setForProvider(providerId, cli.record);
      return {
        ok: true,
        accountLabel: extractAccountLabel(cli.record),
        sourceLabel: cli.sourceLabel,
      };
    }

    return { ok: false, error: `No local credentials found for ${meta.name}.` };
  }

  /**
   * Read-only lookup into Magpie's cached models.dev catalog (if installed) to enrich
   * model capability auto-configuration without network latency.
   */
  getLocalModelHints(): ReadonlyMap<string, UpstreamModelHint> {
    if (this.magpieCatalogCache) return this.magpieCatalogCache;
    const map = new Map<string, UpstreamModelHint>();
    const catalogFile = path.join(this.homeDir, '.cache', 'magpie', 'models.json');
    const raw = readJsonSafe(catalogFile);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const provider of Object.values(raw as Record<string, any>)) {
        const models = provider?.models;
        if (!models || typeof models !== 'object') continue;
        for (const [id, info] of Object.entries<any>(models)) {
          if (!info || typeof info !== 'object') continue;
          const efforts: string[] = [];
          if (Array.isArray(info.reasoning_options)) {
            for (const opt of info.reasoning_options) {
              if (opt?.type === 'effort' && Array.isArray(opt.values)) {
                for (const v of opt.values) {
                  if (typeof v === 'string' && !efforts.includes(v)) efforts.push(v);
                }
              }
            }
          }
          const inputModalities = Array.isArray(info.modalities?.input)
            ? info.modalities.input.filter((x: unknown): x is string => typeof x === 'string')
            : undefined;
          const hint: UpstreamModelHint = {
            id,
            name: typeof info.name === 'string' ? info.name : undefined,
            ...(efforts.length > 0 ? { efforts } : {}),
            ...(typeof info.reasoning === 'boolean' ? { reasoning: info.reasoning } : {}),
            ...(inputModalities && inputModalities.length > 0 ? { inputModalities } : {}),
            ...(typeof info.limit?.context === 'number' ? { contextWindow: info.limit.context } : {}),
            ...(typeof info.limit?.output === 'number' ? { maxTokens: info.limit.output } : {}),
          };
          const existing = map.get(id);
          if (!existing || ((hint.efforts?.length ?? 0) > (existing.efforts?.length ?? 0))) {
            map.set(id, hint);
          }
        }
      }
    }
    this.magpieCatalogCache = map;
    return map;
  }

  detectMagpieGateway(): { detected: boolean; baseUrl?: string } {
    const gatewayFile = path.join(this.homeDir, '.config', 'magpie', 'gateway.json');
    const raw = readJsonSafe(gatewayFile) as Record<string, unknown> | undefined;
    if (raw && typeof raw === 'object') {
      const port = typeof raw.port === 'number' ? raw.port : typeof raw.listen === 'string' ? Number(raw.listen.split(':').pop()) : undefined;
      if (port && Number.isFinite(port)) {
        return { detected: true, baseUrl: `http://127.0.0.1:${port}/v1` };
      }
    }
    const stateFile = path.join(this.homeDir, '.cache', 'magpie', 'providers-state.json');
    if (fs.existsSync(stateFile)) {
      return { detected: true, baseUrl: 'http://127.0.0.1:3425/v1' };
    }
    return { detected: false };
  }
}
