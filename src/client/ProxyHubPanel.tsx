import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  IconSearchOutlineRegular,
  Input,
  Modal,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives';
import { formatTokenCapacity } from '../core/auto-config.js';
import type {
  DiscoveredProxyModel,
  GatewayStatus,
  HubPreferences,
  ModelDraft,
  ProxyAuthSessionView,
  ProxyProviderId,
  ProxyProviderStatus,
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

export function ProxyHubPanel({ ctx, t, writable, onSyncRoute, onToast }: ProxyHubPanelProps) {
  const [loading, setLoading] = useState(true);
  const [gateway, setGateway] = useState<GatewayStatus | undefined>();
  const [preferences, setPreferences] = useState<HubPreferences | undefined>();
  const [proxies, setProxies] = useState<ProxyProviderStatus[]>([]);
  const [busyId, setBusyId] = useState<string | undefined>();

  // Auth modal state
  const [authProvider, setAuthProvider] = useState<ProxyProviderStatus | undefined>();
  const [authSession, setAuthSession] = useState<ProxyAuthSessionView | undefined>();
  const [codeInput, setCodeInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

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
          void loadProxies();
        }
      } catch {
        // ignore transient poll error
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [authSession?.sessionId, authSession?.status]);

  const detectedCount = useMemo(
    () => proxies.filter((p) => !p.connected && p.detectedLocal).length,
    [proxies],
  );

  const handleImportAllLocal = async () => {
    setBusyId('__all__');
    try {
      const res = await rpc<{ imported: ProxyProviderId[] }>(ctx, 'importAllLocal');
      onToast(t('proxy.importedAll').replace('{count}', String(res.imported.length)));
      await loadProxies();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyId(undefined);
    }
  };

  const handleImportOne = async (provider: ProxyProviderStatus) => {
    setBusyId(provider.meta.id);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>(ctx, 'importLocal', {
        providerId: provider.meta.id,
      });
      if (!res.ok) throw new Error(res.error || 'Import failed');
      onToast(t('proxy.importedOne').replace('{name}', provider.meta.shortName));
      await loadProxies();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyId(undefined);
    }
  };

  const handleSignOut = async (provider: ProxyProviderStatus) => {
    setBusyId(provider.meta.id);
    try {
      await rpc(ctx, 'signOut', { providerId: provider.meta.id });
      onToast(t('proxy.signedOut').replace('{name}', provider.meta.shortName));
      await loadProxies();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyId(undefined);
    }
  };

  const handleStartMethod = async (provider: ProxyProviderStatus, methodIndex: number) => {
    setAuthBusy(true);
    try {
      const session = await rpc<ProxyAuthSessionView>(ctx, 'startAuth', {
        providerId: provider.meta.id,
        methodIndex,
        openBrowser: true,
      });
      setAuthSession(session);
      setCodeInput('');
      if (session.status === 'completed') {
        onToast(t('proxy.signInSuccess').replace('{name}', provider.meta.shortName));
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

  const openSyncModal = async (provider: ProxyProviderStatus) => {
    setSyncProvider(provider);
    setDiscovered([]);
    setSelectedIds(new Set());
    setModelSearch('');
    setSyncLoading(true);
    try {
      const list = await rpc<DiscoveredProxyModel[]>(ctx, 'discoverProxyModels', {
        providerId: provider.meta.id,
        autoConfigure: autoConfigOnSync,
      });
      setDiscovered(list);
      const defaults = list.filter((m) => m.recommended || m.free).slice(0, 8);
      setSelectedIds(new Set((defaults.length > 0 ? defaults : list.slice(0, 6)).map((m) => m.id)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSyncLoading(false);
    }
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

  return (
    <div className="dmh-provider-list">
      <div className="dmh-banner">
        <div className="dmh-card-meta">
          <span className={`dmh-dot ${gateway?.running ? 'dmh-dot--ok' : 'dmh-dot--warn'}`} />
          <strong>{t('proxy.gatewayTitle')}</strong>
          <span>{gateway?.running ? gateway.baseUrl : t('proxy.gatewayStarting')}</span>
          {gateway?.magpieDetected ? (
            <span className="dmh-badge dmh-badge--accent">{t('proxy.magpieDetected')}</span>
          ) : null}
        </div>
        <div className="dmh-card-actions">
          {detectedCount > 0 ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!writable || busyId !== undefined}
              onClick={handleImportAllLocal}
            >
              {t('proxy.importAllLocal').replace('{count}', String(detectedCount))}
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => void loadProxies()}>
            {t('actions.refresh')}
          </Button>
        </div>
      </div>

      <div className="dmh-proxy-grid">
        {proxies.map((proxy) => {
          const isBusy = busyId === proxy.meta.id;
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
                ) : proxy.detectedLocal ? (
                  <span className="dmh-badge dmh-badge--accent">{t('proxy.localReady')}</span>
                ) : (
                  <span className="dmh-badge">{t('proxy.notConnected')}</span>
                )}
              </div>

              <p className="dmh-proxy-desc">{proxy.meta.descriptionZh}</p>

              {proxy.lastError ? <p className="dmh-muted" style={{ color: '#ef4444', margin: 0 }}>{proxy.lastError}</p> : null}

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
                    {!proxy.meta.keyless ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!writable || isBusy}
                        onClick={() => void handleSignOut(proxy)}
                      >
                        {t('proxy.signOut')}
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <>
                    {proxy.detectedLocal ? (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!writable || isBusy}
                        onClick={() => void handleImportOne(proxy)}
                      >
                        {t('proxy.importLocalBtn')}
                      </Button>
                    ) : null}
                    <Button
                      variant={proxy.detectedLocal ? 'outline' : 'primary'}
                      size="sm"
                      disabled={!writable || isBusy}
                      onClick={() => {
                        setAuthProvider(proxy);
                        setAuthSession(undefined);
                        setCodeInput('');
                      }}
                    >
                      {t('proxy.signInBtn')}
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Auth Flow Modal */}
      <Modal
        open={authProvider !== undefined}
        onClose={() => {
          if (authSession && (authSession.status === 'pending' || authSession.status === 'awaiting_code')) {
            void rpc(ctx, 'cancelAuth', { sessionId: authSession.sessionId });
          }
          setAuthProvider(undefined);
          setAuthSession(undefined);
        }}
        title={authProvider ? `${t('proxy.signInModalTitle')} · ${authProvider.meta.name}` : ''}
        closeLabel={t('actions.close')}
      >
        {authProvider ? (
          <div className="dmh-provider-list">
            {!authSession ? (
              <>
                <p className="dmh-muted" style={{ margin: 0 }}>{authProvider.meta.descriptionZh}</p>
                {authProvider.detectedLocal ? (
                  <Button
                    variant="primary"
                    disabled={authBusy}
                    onClick={async () => {
                      await handleImportOne(authProvider);
                      setAuthProvider(undefined);
                    }}
                  >
                    {`${t('proxy.importLocalBtn')} (${authProvider.detectedLocal.sourceLabel})`}
                  </Button>
                ) : null}
                {authProvider.methods.map((method) => (
                  <Button
                    key={method.index}
                    variant="outline"
                    disabled={authBusy}
                    onClick={() => void handleStartMethod(authProvider, method.index)}
                  >
                    {method.label}
                  </Button>
                ))}
              </>
            ) : (
              <>
                {authSession.instructions ? <p className="dmh-muted" style={{ margin: 0 }}>{authSession.instructions}</p> : null}
                {authSession.userCode ? <div className="dmh-code-box">{authSession.userCode}</div> : null}
                {authSession.url ? (
                  <a className="dmh-link" href={authSession.url} target="_blank" rel="noreferrer">
                    {authSession.url}
                  </a>
                ) : null}
                {authSession.status === 'awaiting_code' ? (
                  <div className="dmh-row-between">
                    <Input
                      value={codeInput}
                      placeholder={t('proxy.codePlaceholder')}
                      onChange={(e) => setCodeInput(e.target.value)}
                    />
                    <Button variant="primary" disabled={authBusy || !codeInput.trim()} onClick={() => void handleSubmitCode()}>
                      {t('actions.confirm')}
                    </Button>
                  </div>
                ) : null}
                {authSession.status === 'pending' ? (
                  <p className="dmh-muted">{t('proxy.waitingAuth')}</p>
                ) : null}
                {authSession.status === 'failed' ? (
                  <div className="dmh-banner dmh-banner--error">{authSession.error || t('proxy.authFailed')}</div>
                ) : null}
              </>
            )}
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
              onChange={(checked) => void toggleAutoPreference(checked)}
            />
            <div className="dmh-card-actions">
              <Button variant="outline" onClick={() => setSyncProvider(undefined)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={syncSaving || selectedIds.size === 0}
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
                      label={
                        <div className="dmh-model-id-col">
                          <span className="dmh-model-name">{m.name}</span>
                          <span className="dmh-model-id">{m.id}</span>
                        </div>
                      }
                    />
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
