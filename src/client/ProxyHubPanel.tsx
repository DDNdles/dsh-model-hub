import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  IconPlusOutlineRegular,
  IconSearchOutlineRegular,
  IconTrashOutlineRegular,
  Input,
  Modal,
  Switch,
} from './ui-primitives.js';
import { formatTokenCapacity } from '../core/auto-config.js';
import {
  PLUGIN_VERSION,
  type DiscoveredProxyModel,
  type GatewayStatus,
  type HubPreferences,
  type ModelDraft,
  type ProxyAccountView,
  type ProxyAuthMethodInfo,
  type ProxyAuthSessionView,
  type ProxyProviderStatus,
} from '../core/types.js';
import { ProxyLogo } from './proxy-logos.js';
import { rpc } from './rpc.js';

export interface ProxyHubPanelProps {
  readonly ctx: any;
  readonly t: (key: string) => string;
  readonly writable: boolean;
  readonly onSyncRoute: (routeId: string, profile: Record<string, unknown>, label: string) => Promise<void>;
  readonly onToast: (message: string, isError?: boolean) => void;
}

type AuthModalMode = 'session' | 'methods' | 'prompts';

function isDesktopApp(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('dshDesktop' in window || window.location?.protocol === 'dsh-app:')
  );
}

function createLaunchTicket(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}${Math.random().toString(36).slice(2, 14)}`;
}

export function ProxyHubPanel({ ctx, t, writable, onSyncRoute, onToast }: ProxyHubPanelProps) {
  const [accountsProvider, setAccountsProvider] = useState<ProxyProviderStatus>();
  const syncRequestId = useRef(0);
  const accountLabel = (account: ProxyAccountView) =>
    `${t('proxy.accountNumber').replace('{number}', String(account.index))}${account.label ? ` · ${account.label}` : ''}`;
  const [loading, setLoading] = useState(true);
  const [gateway, setGateway] = useState<GatewayStatus | undefined>();
  const [, setPreferences] = useState<HubPreferences | undefined>();
  const [proxies, setProxies] = useState<ProxyProviderStatus[]>([]);
  const [busyId, setBusyId] = useState<string | undefined>();

  // Auth modal state
  const [authProvider, setAuthProvider] = useState<ProxyProviderStatus | undefined>();
  const [authMode, setAuthMode] = useState<AuthModalMode>('session');
  const [authSession, setAuthSession] = useState<ProxyAuthSessionView | undefined>();
  const [authError, setAuthError] = useState<string | undefined>();
  const [codeInput, setCodeInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Prompt form state for methods that need extra inputs (e.g. Qoder PAT, Kiro IAM Start URL)
  const [promptMethod, setPromptMethod] = useState<ProxyAuthMethodInfo | undefined>();
  const [promptValues, setPromptValues] = useState<Record<string, string>>({});

  // Sync models modal state
  const [syncProvider, setSyncProvider] = useState<ProxyProviderStatus | undefined>();
  const [discovered, setDiscovered] = useState<DiscoveredProxyModel[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [modelSearch, setModelSearch] = useState('');
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncSaving, setSyncSaving] = useState(false);
  const [autoConfigOnSync, setAutoConfigOnSync] = useState(true);

  const loadProxies = async () => {
    try {
      const res = await rpc<{
        gateway: GatewayStatus;
        preferences: HubPreferences;
        proxies: ProxyProviderStatus[];
      }>(ctx, 'listProxies');
      setGateway(res.gateway);
      setPreferences(res.preferences);
      setAutoConfigOnSync(res.preferences.autoConfigureOnImport);
      setProxies(res.proxies);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProxies();
  }, []);

  // Poll pending OAuth / device-code session
  useEffect(() => {
    if (!authSession || authSession.status !== 'pending') return;
    const timer = window.setInterval(async () => {
      try {
        const next = await rpc<ProxyAuthSessionView | null>(ctx, 'authSession', {
          sessionId: authSession.sessionId,
        });
        if (!next) return;
        setAuthSession(next);
        if (next.status === 'completed') {
          onToast(t('proxy.signInSuccess').replace('{name}', authProvider?.meta.shortName ?? next.providerId));
          setAuthProvider(undefined);
          setAuthSession(undefined);
          setAuthError(undefined);
          void loadProxies();
        }
      } catch {
        // ignore transient poll error
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [authSession?.sessionId, authSession?.status]);

  const cancelActiveSession = () => {
    if (authSession && (authSession.status === 'pending' || authSession.status === 'awaiting_code')) {
      void rpc(ctx, 'cancelAuth', { sessionId: authSession.sessionId }).catch(() => undefined);
    }
  };

  const closeAuthModal = () => {
    cancelActiveSession();
    setAuthProvider(undefined);
    setAuthSession(undefined);
    setAuthError(undefined);
    setPromptMethod(undefined);
    setPromptValues({});
    setCodeInput('');
  };

  const handleImportOne = async (provider: ProxyProviderStatus) => {
    setBusyId(provider.meta.id);
    setAuthBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>(ctx, 'importLocal', {
        providerId: provider.meta.id,
      });
      if (!res.ok) throw new Error(res.error || 'Import failed');
      onToast(t('proxy.importedOne').replace('{name}', provider.meta.shortName));
      closeAuthModal();
      await loadProxies();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyId(undefined);
      setAuthBusy(false);
    }
  };

  const handleAccountAction = async (provider: ProxyProviderStatus, accountId: string, action: 'signOut' | 'selectAccount') => {
    setBusyId(provider.meta.id);
    try {
      await rpc(ctx, action, { providerId: provider.meta.id, accountId });
      if (action === 'signOut') onToast(t('proxy.signedOut').replace('{name}', provider.meta.shortName));
      await loadProxies();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyId(undefined);
    }
  };

  const handleStartMethod = async (
    provider: ProxyProviderStatus,
    methodIndex: number,
    inputs?: Record<string, string>,
  ) => {
    cancelActiveSession();
    setAuthProvider(provider);
    setAuthMode('session');
    setAuthSession(undefined);
    setAuthError(undefined);
    setPromptMethod(undefined);
    setCodeInput('');
    setAuthBusy(true);

    // Determine whether this method opens an external web sign-in page (skip local app/PAT/API methods)
    const methodMeta = provider.methods.find((m) => m.index === methodIndex);
    const isNonBrowserOAuth =
      Boolean(methodMeta?.label) &&
      /(?:desktop'?s|app'?s|cli'?s|cursor-agent'?s)\s+sign-in|\bPAT\b/i.test(methodMeta!.label);
    const expectsBrowser = (!methodMeta || methodMeta.type !== 'api') && !isNonBrowserOAuth;
    const desktop = isDesktopApp();
    const isLocalOrigin =
      desktop ||
      (typeof window !== 'undefined' &&
        (window.location.hostname === '127.0.0.1' ||
          window.location.hostname === 'localhost' ||
          window.location.hostname === '[::1]'));
    const canUseGatewayLaunch = Boolean(expectsBrowser && gateway?.running && gateway.baseUrl && isLocalOrigin);

    let launchTicket: string | undefined;
    let popup: Window | null = null;
    let openBrowserOnHost = false;

    // Synchronously trigger browser open inside the click gesture so neither Electron nor
    // browser popup blockers suppress the window after the async RPC resolves.
    if (canUseGatewayLaunch) {
      launchTicket = createLaunchTicket();
      window.open(`${gateway!.baseUrl}/auth/launch/${launchTicket}`, '_blank', 'noopener,noreferrer');
    } else if (expectsBrowser && !desktop) {
      popup = window.open('about:blank', '_blank');
      if (popup) popup.opener = null;
      else openBrowserOnHost = true;
    } else if (expectsBrowser) {
      openBrowserOnHost = true;
    }

    try {
      const session = await rpc<ProxyAuthSessionView>(ctx, 'startAuth', {
        providerId: provider.meta.id,
        methodIndex,
        openBrowser: openBrowserOnHost,
        ...(launchTicket ? { launchTicket } : {}),
        ...(inputs && Object.keys(inputs).length > 0 ? { inputs } : {}),
      });
      setAuthSession(session);
      if (popup && !popup.closed) {
        if (session.url) {
          popup.location.replace(session.url);
        } else {
          popup.close();
        }
      }
      if (session.status === 'completed') {
        onToast(t('proxy.signInSuccess').replace('{name}', provider.meta.shortName));
        setAuthProvider(undefined);
        setAuthSession(undefined);
        await loadProxies();
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      const msg = err instanceof Error ? err.message : String(err);
      setAuthError(msg);
      onToast(msg, true);
    } finally {
      setAuthBusy(false);
    }
  };

  // Clicking primary "网页登录" immediately launches browser OAuth (method 0)
  const handleDirectWebSignIn = (provider: ProxyProviderStatus) => {
    void handleStartMethod(provider, 0);
  };

  // Clicking secondary "其他方式" opens the method selector
  const handleOpenOtherMethods = (provider: ProxyProviderStatus) => {
    cancelActiveSession();
    setAuthProvider(provider);
    setAuthMode('methods');
    setAuthSession(undefined);
    setAuthError(undefined);
    setPromptMethod(undefined);
    setPromptValues({});
    setCodeInput('');
  };

  const handlePickMethod = (provider: ProxyProviderStatus, method: ProxyAuthMethodInfo) => {
    if (method.prompts && method.prompts.length > 0) {
      const defaults: Record<string, string> = {};
      for (const p of method.prompts) {
        if (p.type === 'select' && p.options && p.options.length > 0) {
          defaults[p.key] = p.options[0]!.value;
        } else {
          defaults[p.key] = '';
        }
      }
      setPromptMethod(method);
      setPromptValues(defaults);
      setAuthMode('prompts');
      return;
    }
    void handleStartMethod(provider, method.index);
  };

  const handleReopenBrowser = (url: string) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    const safeUrl = parsed.toString();
    // Synchronous window.open inside click handler hits Electron's setWindowOpenHandler
    // (shell.openExternal) in DSH Desktop, and opens a new tab in Web mode.
    const opened = window.open(safeUrl, '_blank', 'noopener,noreferrer');
    if (!opened && !isDesktopApp()) {
      void rpc(ctx, 'openUrl', { url: safeUrl }).catch(() => undefined);
    }
  };

  const handleSubmitCode = async () => {
    if (!authSession || !codeInput.trim()) return;
    setAuthBusy(true);
    try {
      const next = await rpc<ProxyAuthSessionView>(ctx, 'submitAuthCode', {
        sessionId: authSession.sessionId,
        code: codeInput.trim(),
      });
      setAuthSession(next);
      if (next.status === 'completed') {
        onToast(t('proxy.signInSuccess').replace('{name}', authProvider?.meta.shortName ?? next.providerId));
        setAuthProvider(undefined);
        setAuthSession(undefined);
        await loadProxies();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAuthBusy(false);
    }
  };

  const loadSyncModels = async (provider: ProxyProviderStatus, autoConfigure: boolean, chooseDefaults: boolean) => {
    const requestId = ++syncRequestId.current;
    setSyncLoading(true);
    try {
      const list = await rpc<DiscoveredProxyModel[]>(ctx, 'discoverProxyModels', {
        providerId: provider.meta.id,
        autoConfigure,
      });
      if (syncRequestId.current !== requestId) return;
      setDiscovered(list);
      if (chooseDefaults) {
        const defaults = list.filter((m) => m.recommended || m.free).slice(0, 8);
        setSelectedIds(new Set(defaults.map((m) => m.id)));
      } else {
        const available = new Set(list.map((model) => model.id));
        setSelectedIds((selected) => new Set([...selected].filter((id) => available.has(id))));
      }
    } catch (err) {
      if (syncRequestId.current === requestId) {
        setDiscovered([]);
        setSelectedIds(new Set());
        onToast(err instanceof Error ? err.message : String(err), true);
      }
    } finally {
      if (syncRequestId.current === requestId) setSyncLoading(false);
    }
  };

  const openSyncModal = (provider: ProxyProviderStatus) => {
    setSyncProvider(provider);
    setDiscovered([]);
    setSelectedIds(new Set());
    setModelSearch('');
    void loadSyncModels(provider, autoConfigOnSync, true);
  };

  const handleConfirmSync = async () => {
    if (!syncProvider) return;
    const picked = discovered.filter((m) => selectedIds.has(m.id));
    if (picked.length === 0) return;
    setSyncSaving(true);
    try {
      const drafts: ModelDraft[] = picked.map((m) => ({
        id: m.id,
        name: `${m.name} · ${syncProvider.meta.shortName}`,
        ...(m.contextWindow !== undefined ? { contextWindow: m.contextWindow } : {}),
        ...(m.maxTokens !== undefined ? { maxTokens: m.maxTokens } : {}),
        input: m.input,
        ...(m.reasoningEfforts ? { reasoningEfforts: m.reasoningEfforts } : {}),
        ...(m.compat ? { compat: m.compat } : {}),
      }));
      const built = await rpc<{ routeId: string; profile: Record<string, unknown> }>(
        ctx,
        'buildDshRouteProfile',
        {
          providerId: syncProvider.meta.id,
          models: drafts,
          alreadyConfigured: true,
          displayName: `${syncProvider.meta.shortName} · 反代`,
        },
      );
      await onSyncRoute(built.routeId, built.profile, syncProvider.meta.shortName);
      setSyncProvider(undefined);
      await loadProxies();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSyncSaving(false);
    }
  };

  const filteredDiscovered = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return discovered;
    return discovered.filter(
      (m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q),
    );
  }, [discovered, modelSearch]);

  const toggleAutoPreference = async (checked: boolean) => {
    setAutoConfigOnSync(checked);
    if (syncProvider) void loadSyncModels(syncProvider, checked, false);
    try {
      const next = await rpc<HubPreferences>(ctx, 'updatePreferences', {
        autoConfigureOnImport: checked,
      });
      setPreferences(next);
    } catch {
      // non-fatal
    }
  };

  if (loading) {
    return <p className="dmh-muted">{t('proxy.loading')}</p>;
  }

  const hostStale = Boolean(gateway && gateway.hostVersion !== PLUGIN_VERSION);

  return (
    <div className="dmh-provider-list">
      {hostStale ? (
        <div className="dmh-banner dmh-banner--warn">
          <span>
            {t('proxy.hostRestartRequired')
              .replace('{client}', PLUGIN_VERSION)
              .replace('{host}', gateway?.hostVersion || '<0.1.4')}
          </span>
        </div>
      ) : null}

      <div className="dmh-banner">
        <div className="dmh-card-meta">
          <strong>{t('proxy.gatewayTitle')}</strong>
          <span>{gateway?.running ? gateway.baseUrl : t('proxy.gatewayStarting')}</span>
          {gateway?.hostVersion ? (
            <span className="dmh-badge">v{gateway.hostVersion}</span>
          ) : null}
        </div>
        <div className="dmh-card-actions">
          <Button variant="outline" size="sm" onClick={() => void loadProxies()}>
            {t('actions.refresh')}
          </Button>
        </div>
      </div>

      <div className="dmh-proxy-grid">
        {proxies.map((proxy) => {
          const isBusy = busyId === proxy.meta.id;
          const hasAltMethods = proxy.methods.length > 1 || Boolean(proxy.detectedLocal);
          return (
            <div
              key={proxy.meta.id}
              className={`dmh-proxy-card ${proxy.connected ? 'dmh-proxy-card--connected' : ''}`}
            >
              <div className="dmh-proxy-top">
                <div className="dmh-proxy-identity">
                  <div className="dmh-proxy-logo-box">
                    <ProxyLogo id={proxy.meta.id} size={18} />
                  </div>
                  <div className="dmh-tile-text">
                    <span className="dmh-tile-title">{proxy.meta.shortName}</span>
                    <span className="dmh-tile-sub">
                      {proxy.connected
                        ? proxy.accountLabel || t('proxy.connected')
                        : proxy.meta.localSourceHint}
                    </span>
                  </div>
                </div>
                {proxy.connected ? (
                  <span className="dmh-badge dmh-badge--ok">
                    {proxy.syncedToDsh
                      ? t('proxy.syncedBadge').replace('{count}', String(proxy.syncedModelCount))
                      : t('proxy.connected')}
                  </span>
                ) : (
                  <span className="dmh-badge">{t('proxy.notConnected')}</span>
                )}
              </div>

              {proxy.lastError ? <p className="dmh-row-error">{proxy.lastError}</p> : null}

              <div className="dmh-proxy-footer">
                {proxy.connected ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!writable || isBusy}
                      onClick={() => void openSyncModal(proxy)}
                    >
                      {proxy.syncedToDsh ? t('proxy.updateModels') : t('proxy.importModels')}
                    </Button>
                    {!proxy.meta.keyless && proxy.accounts?.length ? (
                      <Button variant="outline" size="sm" disabled={!writable || isBusy} onClick={() => setAccountsProvider(proxy)}>
                        {t('proxy.accounts')}
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!writable || isBusy}
                      onClick={() => handleDirectWebSignIn(proxy)}
                    >
                      {t('proxy.signInBtn')}
                    </Button>
                    {hasAltMethods ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!writable || isBusy}
                        onClick={() => handleOpenOtherMethods(proxy)}
                      >
                        {t('proxy.otherMethodsBtn')}
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {accountsProvider ? (() => {
        const proxy = proxies.find(({ meta }) => meta.id === accountsProvider.meta.id) ?? accountsProvider;
        const busy = busyId === proxy.meta.id;
        return (
          <Modal
            open
            title={`${proxy.meta.shortName} · ${t('proxy.accounts')}`}
            description={t('proxy.accountsHint')}
            closeLabel={t('actions.close')}
            onClose={() => setAccountsProvider(undefined)}
          >
            <div className="dmh-account-list">
              {proxy.accounts.map((account) => (
                <div className="dmh-row-between" key={account.id}>
                  <span>{accountLabel(account)}</span>
                  <div className="dmh-card-actions">
                    {account.active ? <span className="dmh-badge dmh-badge--ok">{t('proxy.activeAccount')}</span> : (
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => void handleAccountAction(proxy, account.id, 'selectAccount')}>
                        {t('proxy.useAccount')}
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" disabled={busy} title={t('proxy.signOut')} aria-label={`${t('proxy.signOut')} ${accountLabel(account)}`} onClick={() => void handleAccountAction(proxy, account.id, 'signOut')}>
                      <IconTrashOutlineRegular size={14} />
                    </Button>
                  </div>
                </div>
              ))}
              <Button variant="outline" size="sm" disabled={busy || (!proxy.methods.length && !proxy.detectedLocal)} onClick={() => {
                setAccountsProvider(undefined);
                if (proxy.methods.length > 1 || proxy.detectedLocal) handleOpenOtherMethods(proxy);
                else handleDirectWebSignIn(proxy);
              }}>
                <IconPlusOutlineRegular size={14} />
                {t('proxy.addAccount')}
              </Button>
            </div>
          </Modal>
        );
      })() : null}

      {/* Auth Flow Modal */}
      <Modal
        open={authProvider !== undefined}
        onClose={closeAuthModal}
        title={authProvider ? `${t('proxy.signInModalTitle')} · ${authProvider.meta.name}` : ''}
        closeLabel={t('actions.close')}
      >
        {authProvider ? (
          <div className="dmh-provider-list">
            {authMode === 'session' ? (
              <>
                {authBusy && !authSession ? (
                  <p className="dmh-muted" style={{ margin: 0 }}>{t('proxy.openingBrowser')}</p>
                ) : null}

                {authError && !authSession ? (
                  <div className="dmh-banner dmh-banner--error">{authError}</div>
                ) : null}

                {authSession ? (
                  <>
                    {authSession.instructions ? (
                      <p className="dmh-muted" style={{ margin: 0 }}>{authSession.instructions}</p>
                    ) : null}
                    {authSession.userCode ? (
                      <div className="dmh-code-box">{authSession.userCode}</div>
                    ) : null}
                    {authSession.url ? (
                      <div className="dmh-provider-list" style={{ gap: 6 }}>
                        <div className="dmh-card-actions">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void handleReopenBrowser(authSession.url!)}
                          >
                            {t('proxy.reopenBrowser')}
                          </Button>
                        </div>
                        <a
                          className="dmh-link"
                          href={/^https?:\/\//i.test(authSession.url) ? authSession.url : undefined}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => {
                            e.preventDefault();
                            void handleReopenBrowser(authSession.url!);
                          }}
                        >
                          {authSession.url}
                        </a>
                      </div>
                    ) : null}
                    {authSession.status === 'awaiting_code' ? (
                      <div className="dmh-row-between">
                        <Input
                          value={codeInput}
                          placeholder={t('proxy.codePlaceholder')}
                          onChange={(e) => setCodeInput(e.target.value)}
                        />
                        <Button
                          variant="primary"
                          disabled={authBusy || !codeInput.trim()}
                          onClick={() => void handleSubmitCode()}
                        >
                          {t('actions.confirm')}
                        </Button>
                      </div>
                    ) : null}
                    {authSession.status === 'pending' ? (
                      <p className="dmh-muted" style={{ margin: 0 }}>{t('proxy.waitingAuth')}</p>
                    ) : null}
                    {authSession.status === 'failed' ? (
                      <div className="dmh-banner dmh-banner--error">
                        {authSession.error || t('proxy.authFailed')}
                      </div>
                    ) : null}
                  </>
                ) : null}

                <div className="dmh-row-between" style={{ paddingTop: 4 }}>
                  {authError || authSession?.status === 'failed' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={authBusy}
                      onClick={() => void handleStartMethod(authProvider, authSession?.methodIndex ?? 0)}
                    >
                      {t('proxy.retryWebSignIn')}
                    </Button>
                  ) : <span />}
                  {authProvider.methods.length > 1 || authProvider.detectedLocal ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={authBusy}
                      onClick={() => {
                        cancelActiveSession();
                        setAuthSession(undefined);
                        setAuthError(undefined);
                        setAuthMode('methods');
                      }}
                    >
                      {t('proxy.switchMethod')}
                    </Button>
                  ) : null}
                </div>
              </>
            ) : null}

            {authMode === 'methods' ? (
              <>
                {authProvider.methods.map((method) => (
                  <Button
                    key={method.index}
                    variant={method.index === 0 ? 'primary' : 'outline'}
                    disabled={authBusy}
                    onClick={() => handlePickMethod(authProvider, method)}
                  >
                    {method.label}
                  </Button>
                ))}
                {authProvider.detectedLocal ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={authBusy}
                    onClick={() => void handleImportOne(authProvider)}
                  >
                    {`${t('proxy.importLocalBtn')} (${authProvider.detectedLocal.sourceLabel})`}
                  </Button>
                ) : null}
              </>
            ) : null}

            {authMode === 'prompts' && promptMethod ? (
              <>
                <p className="dmh-muted" style={{ margin: 0 }}>{promptMethod.label}</p>
                {(promptMethod.prompts ?? []).map((prompt) => {
                  if (prompt.whenKey && prompt.whenValue && promptValues[prompt.whenKey] !== prompt.whenValue) {
                    return null;
                  }
                  const val = promptValues[prompt.key] ?? '';
                  return (
                    <div key={prompt.key} className="dmh-field">
                      <label className="dmh-label">{prompt.message}</label>
                      {prompt.type === 'select' && prompt.options ? (
                        <select
                          className="dmh-select"
                          value={val}
                          onChange={(e) =>
                            setPromptValues((prev) => ({ ...prev, [prompt.key]: e.target.value }))
                          }
                        >
                          {prompt.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.hint ? `${opt.label} (${opt.hint})` : opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          type={prompt.type === 'password' ? 'password' : 'text'}
                          value={val}
                          placeholder={prompt.placeholder ?? ''}
                          onChange={(e) =>
                            setPromptValues((prev) => ({ ...prev, [prompt.key]: e.target.value }))
                          }
                        />
                      )}
                    </div>
                  );
                })}
                <div className="dmh-row-between">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={authBusy}
                    onClick={() => setAuthMode('methods')}
                  >
                    {t('actions.cancel')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={authBusy}
                    onClick={() => void handleStartMethod(authProvider, promptMethod.index, promptValues)}
                  >
                    {t('actions.confirm')}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Model Sync & Smart Auto-Configure Modal */}
      <Modal
        open={syncProvider !== undefined}
        onClose={() => setSyncProvider(undefined)}
        title={syncProvider ? `${t('proxy.syncModalTitle')} · ${syncProvider.meta.shortName}` : ''}
        closeLabel={t('actions.close')}
        footer={
          <div className="dmh-row-between" style={{ width: '100%' }}>
            <Switch
              checked={autoConfigOnSync}
              label={t('models.autoOnImport')}
              disabled={syncLoading || syncSaving}
              onChange={(checked) => void toggleAutoPreference(checked)}
            />
            <div className="dmh-card-actions">
              <Button variant="outline" onClick={() => setSyncProvider(undefined)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={syncLoading || syncSaving || selectedIds.size === 0}
                onClick={() => void handleConfirmSync()}
              >
                {syncSaving
                  ? t('actions.saving')
                  : t('proxy.syncConfirm').replace('{count}', String(selectedIds.size))}
              </Button>
            </div>
          </div>
        }
      >
        <div className="dmh-provider-list">
          <div className="dmh-models-toolbar">
            <div className="dmh-models-search">
              <Input
                icon={<IconSearchOutlineRegular size={14} />}
                value={modelSearch}
                placeholder={t('models.searchPlaceholder')}
                onChange={(e) => setModelSearch(e.target.value)}
              />
            </div>
            <div className="dmh-card-actions">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds(new Set(filteredDiscovered.map((m) => m.id)))}
              >
                {t('actions.selectAll')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                {t('actions.clearAll')}
              </Button>
            </div>
          </div>

          {syncLoading ? (
            <p className="dmh-muted">{t('proxy.discovering')}</p>
          ) : filteredDiscovered.length === 0 ? (
            <p className="dmh-muted">{t('models.noMatches')}</p>
          ) : (
            <div className="dmh-modal-scroll">
              {discovered.some((model) => model.fallback) ? <p className="dmh-muted dmh-model-empty">{t('proxy.catalogFallback')}</p> : null}
              {filteredDiscovered.map((m) => {
                const checked = selectedIds.has(m.id);
                const efforts = m.reasoningEfforts ? Object.keys(m.reasoningEfforts).filter((k) => k !== 'off') : [];
                return (
                  <div key={m.id} className="dmh-model-row-main">
                    <Checkbox
                      checked={checked}
                      onChange={(next) => {
                        setSelectedIds((prev) => {
                          const copy = new Set(prev);
                          if (next) copy.add(m.id);
                          else copy.delete(m.id);
                          return copy;
                        });
                      }}
                      label={m.name}
                    />
                    <span className="dmh-model-id">{m.id}</span>
                    <div className="dmh-model-chips">
                      {m.contextWindow ? (
                        <span className="dmh-badge">{formatTokenCapacity(m.contextWindow)}</span>
                      ) : null}
                      {m.input.includes('image') ? (
                        <span className="dmh-badge dmh-badge--ok">{t('models.visionOn')}</span>
                      ) : null}
                      {efforts.length > 0 ? (
                        <span className="dmh-badge dmh-badge--accent">{efforts.join('·')}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
