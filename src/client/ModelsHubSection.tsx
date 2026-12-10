import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  IconChevronDownOutlineRegular,
  IconPlusOutlineRegular,
  IconSearchOutlineRegular,
  IconTrashOutlineRegular,
  Input,
  Modal,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives';
import {
  applyAutoConfigToModel,
  autoConfigureModelList,
  formatTokenCapacity,
  type BatchAutoConfigSummary,
} from '../core/auto-config.js';
import {
  CURATED_OFFICIAL_PROVIDERS,
  getCuratedOfficialProvider,
  partitionOfficialCatalog,
} from '../core/curated-providers.js';
import {
  PROXY_PROVIDER_IDS,
  PROXY_PROVIDER_METADATA,
  type DshWireProtocol,
  type ModelDraft,
  type ProxyProviderId,
} from '../core/types.js';
import { ModelRowCompact } from './ModelRowCompact.js';
import { ProxyHubPanel } from './ProxyHubPanel.js';
import { ProxyLogo } from './proxy-logos.js';
import { rpc } from './rpc.js';

type ActiveTab = 'configured' | 'proxies' | 'add';
type ModelFilter = 'all' | 'thinking' | 'vision';

interface DirectoryRow {
  readonly provider: string;
  readonly displayName: string;
  readonly settingsNs: string;
  readonly settingsPath: readonly string[];
  readonly active: boolean;
  readonly declared?: boolean;
  readonly defaultBaseURL?: string;
  readonly error?: string;
  readonly configured: boolean;
  readonly removable: boolean;
  readonly profile: Record<string, any>;
  readonly apiKeyEnv?: string;
  readonly keyConfigured: boolean;
}

interface DiscoveredCandidate {
  readonly id: string;
  readonly name?: string;
  readonly contextWindow?: number;
  readonly maxTokens?: number;
  readonly inputModalities?: readonly string[];
}

const SUPPORTED_PROTOCOLS: readonly { id: DshWireProtocol; label: string }[] = [
  { id: 'openai-completions', label: 'OpenAI Chat Completions' },
  { id: 'openai-responses', label: 'OpenAI Responses' },
  { id: 'anthropic-messages', label: 'Anthropic Messages' },
  { id: 'google-generative-ai', label: 'Google Gemini' },
];

function deriveKeyRef(provider: string): string {
  return `${provider.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;
}

function getNestedValue(root: unknown, pathSegments: readonly string[]): unknown {
  let cur: unknown = root;
  for (const seg of pathSegments) {
    if (!cur || typeof cur !== 'object' || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

function findProxyIdByRoute(routeId: string): ProxyProviderId | undefined {
  return PROXY_PROVIDER_IDS.find((id) => PROXY_PROVIDER_METADATA[id].dshRouteId === routeId);
}

function normalizeModelsArray(raw: unknown): ModelDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && typeof (item as any).id === 'string'))
    .map((item) => ({ ...item, id: String(item.id) } as ModelDraft));
}

export interface ModelsHubSectionProps {
  readonly ctx?: any;
  readonly t?: (key: string) => string;
  readonly renderSlot?: (slotName: string, ownerProps: Record<string, unknown>, opts?: Record<string, unknown>) => React.ReactNode;
}

export function ModelsHubSection({ ctx, t: translate, renderSlot }: ModelsHubSectionProps) {
  const t = translate ?? ((k: string) => k);

  const [tab, setTab] = useState<ActiveTab>('configured');
  const [loading, setLoading] = useState(true);
  const [writable, setWritable] = useState(true);
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [piAiRevision, setPiAiRevision] = useState<number | undefined>();
  const [toast, setToast] = useState<{ text: string; isError: boolean } | undefined>();

  // Expanded provider inline editing state
  const [expandedProvider, setExpandedProvider] = useState<string | undefined>();
  const [draftModels, setDraftModels] = useState<ModelDraft[]>([]);
  const [draftBaseURL, setDraftBaseURL] = useState('');
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftApi, setDraftApi] = useState<string>('openai-completions');
  const [draftApiKey, setDraftApiKey] = useState('');
  const [savingProvider, setSavingProvider] = useState(false);

  // Compact list filters (Pain Point #2)
  const [modelSearch, setModelSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<ModelFilter>('all');
  const [newModelId, setNewModelId] = useState('');

  // Online model discovery modal
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [discoverList, setDiscoverList] = useState<DiscoveredCandidate[]>([]);
  const [discoverSelected, setDiscoverSelected] = useState<Set<string>>(new Set());
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [autoOnDiscover, setAutoOnDiscover] = useState(true);

  // Delete modal
  const [deleteRow, setDeleteRow] = useState<DirectoryRow | undefined>();
  const [deleting, setDeleting] = useState(false);

  // Add Official / Custom provider state (Pain Point #1)
  const [addSubTab, setAddSubTab] = useState<'curated' | 'custom'>('curated');
  const [showExtendedCatalog, setShowExtendedCatalog] = useState(false);
  const [extendedSearch, setExtendedSearch] = useState('');
  const [selectedOfficialId, setSelectedOfficialId] = useState<string>('deepseek');
  const [officialApiKey, setOfficialApiKey] = useState('');
  const [officialBaseURL, setOfficialBaseURL] = useState('');
  const [customRouteId, setCustomRouteId] = useState('');
  const [customDisplayName, setCustomDisplayName] = useState('');
  const [customProtocol, setCustomProtocol] = useState<DshWireProtocol>('openai-completions');
  const [customBaseURL, setCustomBaseURL] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [addingProvider, setAddingProvider] = useState(false);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
  }, []);

  const loadSnapshot = useCallback(async () => {
    if (!ctx?.remote) {
      setLoading(false);
      return;
    }
    try {
      const [registeredRes, directoryRes, settingsRes] = await Promise.all([
        ctx.remote.llm?.listProviders ? ctx.remote.llm.listProviders() : Promise.resolve({ ok: true, value: [] }),
        ctx.remote.llm?.listConfigurableProviders
          ? ctx.remote.llm.listConfigurableProviders()
          : Promise.resolve({ ok: true, value: [] }),
        ctx.remote.settings?.describe ? ctx.remote.settings.describe() : Promise.resolve({ ok: false }),
      ]);

      const registered: any[] = registeredRes?.ok ? registeredRes.value ?? [] : [];
      const directory: any[] = directoryRes?.ok ? directoryRes.value ?? [] : [];
      const settingsView = settingsRes?.ok ? settingsRes.value : undefined;
      setWritable(settingsView?.writable !== false);

      const namespaces = new Map<string, any>();
      for (const ns of settingsView?.namespaces ?? []) {
        namespaces.set(ns.namespace, ns);
      }
      const piAiNs = namespaces.get('llm-pi-ai');
      setPiAiRevision(typeof piAiNs?.revision === 'number' ? piAiNs.revision : undefined);

      const activeSet = new Set(registered.map((p: any) => p.id));
      const declaredSet = new Set(directory.map((d: any) => d.provider));
      const combinedEntries: any[] = [...directory];
      for (const p of registered) {
        if (!declaredSet.has(p.id)) {
          combinedEntries.push({
            provider: p.id,
            displayName: p.name ?? p.id,
            settingsNs: '',
            settingsPath: [],
          });
        }
      }

      // Collect credential refs to describe in one batch
      const keyRefs = new Set<string>();
      const rawProfiles = new Map<string, { resolved: any; user: any; apiKeyEnv?: string }>();

      for (const entry of combinedEntries) {
        const ns = namespaces.get(entry.settingsNs);
        const resolved = ns ? getNestedValue(ns.resolved, entry.settingsPath ?? []) : undefined;
        const user = ns ? getNestedValue(ns.user, entry.settingsPath ?? []) : undefined;
        const profile = (resolved && typeof resolved === 'object' ? resolved : user && typeof user === 'object' ? user : {}) as Record<string, any>;
        const apiKeyEnv = typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv ? profile.apiKeyEnv : undefined;
        rawProfiles.set(entry.provider, { resolved, user, apiKeyEnv });
        if (apiKeyEnv) keyRefs.add(apiKeyEnv);
        keyRefs.add(deriveKeyRef(entry.provider));
      }

      const credMap = new Map<string, { configured: boolean; writable: boolean }>();
      if (keyRefs.size > 0 && ctx.remote.credentials?.describe) {
        const credRes = await ctx.remote.credentials.describe([...keyRefs]);
        if (credRes?.ok && Array.isArray(credRes.value)) {
          for (const item of credRes.value) {
            if (item?.ref) credMap.set(item.ref, { configured: item.configured === true, writable: item.writable === true });
          }
        }
      }

      const builtRows: DirectoryRow[] = combinedEntries.map((entry) => {
        const info = rawProfiles.get(entry.provider);
        const profile = (info?.resolved && typeof info.resolved === 'object'
          ? info.resolved
          : info?.user && typeof info.user === 'object'
            ? info.user
            : {}) as Record<string, any>;
        const isAccount = entry.provider === 'deepseek-account';
        const configured = isAccount
          ? activeSet.has(entry.provider)
          : Boolean(
              (info?.resolved && typeof info.resolved === 'object' && Object.keys(info.resolved).length > 0) ||
                (info?.user && typeof info.user === 'object' && Object.keys(info.user).length > 0),
            );
        const removable = Boolean(
          entry.settingsPath?.length > 0 &&
            info?.user &&
            typeof info.user === 'object' &&
            Object.keys(info.user).length > 0,
        );
        const apiKeyEnv = info?.apiKeyEnv;
        const cred = apiKeyEnv ? credMap.get(apiKeyEnv) : credMap.get(deriveKeyRef(entry.provider));

        return {
          provider: entry.provider,
          displayName: profile.displayName || entry.displayName || entry.provider,
          settingsNs: entry.settingsNs ?? '',
          settingsPath: entry.settingsPath ?? [],
          active: activeSet.has(entry.provider),
          declared: entry.declared,
          defaultBaseURL: entry.defaultBaseURL,
          error: entry.error,
          configured,
          removable,
          profile,
          apiKeyEnv,
          keyConfigured: Boolean(cred?.configured),
        };
      });

      builtRows.sort((a, b) => {
        const rank = (p: string) =>
          p === 'deepseek-account' ? 0 : p === 'deepseek-official' ? 1 : p.startsWith('proxy-') ? 2 : 3;
        return rank(a.provider) - rank(b.provider);
      });

      setRows(builtRows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setLoading(false);
    }
  }, [ctx, showToast]);

  useEffect(() => {
    void loadSnapshot();
    if (!ctx?.remote?.$on) return;
    const refresh = () => void loadSnapshot();
    const disposers = [
      ctx.remote.$on('settings/document-updated', refresh),
      ctx.remote.$on('credentials/record-updated', refresh),
      ctx.remote.$on('credentials/reference-updated', refresh),
      ctx.remote.$on('llm/adapters-updated', refresh),
      ctx.on?.('connection/reset', refresh),
    ].filter((fn): fn is () => void => typeof fn === 'function');
    return () => {
      for (const dispose of disposers) dispose();
    };
  }, [ctx, loadSnapshot]);

  const configuredRows = useMemo(() => rows.filter((r) => r.configured), [rows]);
  const unconfiguredRows = useMemo(
    () => rows.filter((r) => !r.configured && r.settingsNs && r.provider !== 'deepseek-account'),
    [rows],
  );
  const { curated: curatedCatalog, extended: extendedCatalog } = useMemo(
    () => partitionOfficialCatalog(unconfiguredRows),
    [unconfiguredRows],
  );

  const openProviderEditor = (row: DirectoryRow) => {
    if (expandedProvider === row.provider) {
      setExpandedProvider(undefined);
      return;
    }
    setExpandedProvider(row.provider);
    setDraftDisplayName(row.profile.displayName ?? row.displayName ?? row.provider);
    setDraftBaseURL(row.profile.baseURL ?? row.defaultBaseURL ?? '');
    setDraftApi(row.profile.api ?? 'openai-completions');
    setDraftApiKey('');
    setDraftModels(normalizeModelsArray(row.profile.models));
    setModelSearch('');
    setModelFilter('all');
    setNewModelId('');
  };

  const handleSaveProvider = async (row: DirectoryRow) => {
    if (!writable || !ctx?.remote?.settings?.mutate) return;
    setSavingProvider(true);
    try {
      let keyEnv = row.apiKeyEnv;
      if (draftApiKey.trim().length > 0 && ctx.remote.credentials?.set) {
        keyEnv = keyEnv || deriveKeyRef(row.provider);
        const credRes = await ctx.remote.credentials.set(keyEnv, draftApiKey.trim());
        if (!credRes?.ok) {
          throw new Error(credRes?.error?.message || 'Failed to store API key.');
        }
      }

      const nextProfile: Record<string, unknown> = {
        ...row.profile,
        displayName: draftDisplayName.trim() || row.displayName,
        ...(draftBaseURL.trim() ? { baseURL: draftBaseURL.trim() } : {}),
        ...(keyEnv ? { apiKeyEnv: keyEnv } : {}),
        ...(row.declared || row.profile.api ? { api: draftApi } : {}),
        models: draftModels,
      };
      if (!draftBaseURL.trim()) delete nextProfile.baseURL;

      const writeRes = await ctx.remote.settings.mutate(
        row.settingsNs || 'llm-pi-ai',
        [{ op: 'set', path: [...(row.settingsPath.length ? row.settingsPath : ['providers', row.provider])], value: nextProfile }],
        undefined,
      );
      if (!writeRes?.ok) {
        throw new Error(writeRes?.error?.message || 'Failed to save provider settings.');
      }
      setDraftApiKey('');
      showToast(t('messages.savedProvider').replace('{name}', draftDisplayName.trim() || row.displayName));
      await loadSnapshot();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSavingProvider(false);
    }
  };

  const handleBatchAutoConfigure = async () => {
    try {
      const summary = await rpc<BatchAutoConfigSummary>(ctx, 'autoConfigureModels', {
        models: draftModels,
        protocol: draftApi,
        overwrite: false,
      }).catch(() => autoConfigureModelList(draftModels, draftApi, undefined, false));

      setDraftModels(summary.models);
      showToast(
        t('messages.autoConfigured')
          .replace('{updated}', String(summary.updatedCount))
          .replace('{thinking}', String(summary.thinkingAdded))
          .replace('{vision}', String(summary.visionAdded)),
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleOpenDiscover = async (row: DirectoryRow) => {
    setDiscoverOpen(true);
    setDiscoverBusy(true);
    setDiscoverList([]);
    setDiscoverSearch('');
    setDiscoverSelected(new Set(draftModels.map((m) => m.id)));
    try {
      const res = await ctx.remote.llm.discoverModels(row.settingsNs || 'llm-pi-ai', {
        provider: row.provider,
        ...(draftBaseURL.trim() ? { baseURL: draftBaseURL.trim() } : {}),
        ...(draftApi ? { api: draftApi } : {}),
        ...(draftApiKey.trim() ? { apiKey: draftApiKey.trim() } : {}),
      });
      if (!res?.ok) throw new Error(res?.error?.message || 'Model discovery failed.');
      setDiscoverList(res.value ?? []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setDiscoverBusy(false);
    }
  };

  const handleConfirmDiscover = () => {
    const byId = new Map(draftModels.map((m) => [m.id, m]));
    const nextList: ModelDraft[] = [];

    for (const candidate of discoverList) {
      if (!discoverSelected.has(candidate.id)) continue;
      const existing = byId.get(candidate.id);
      if (existing) {
        nextList.push(existing);
        byId.delete(candidate.id);
        continue;
      }
      const base: ModelDraft = {
        id: candidate.id,
        ...(candidate.name ? { name: candidate.name } : {}),
        ...(candidate.contextWindow ? { contextWindow: candidate.contextWindow } : {}),
        ...(candidate.maxTokens ? { maxTokens: candidate.maxTokens } : {}),
        ...(candidate.inputModalities?.length
          ? { input: candidate.inputModalities.filter((x): x is 'text' | 'image' => x === 'text' || x === 'image') }
          : {}),
      };
      nextList.push(
        autoOnDiscover ? applyAutoConfigToModel(base, draftApi, candidate, false).model : base,
      );
    }

    // Preserve any user-pinned models that weren't in the discovery response
    for (const leftover of byId.values()) {
      if (discoverSelected.has(leftover.id)) nextList.push(leftover);
    }

    setDraftModels(nextList);
    setDiscoverOpen(false);
  };

  const handleDeleteProvider = async () => {
    if (!deleteRow || !ctx?.remote?.settings?.mutate) return;
    setDeleting(true);
    try {
      const managedRef = deriveKeyRef(deleteRow.provider);
      if (deleteRow.apiKeyEnv === managedRef && ctx.remote.credentials?.unset) {
        await ctx.remote.credentials.unset(managedRef);
      }
      const res = await ctx.remote.settings.mutate(
        deleteRow.settingsNs || 'llm-pi-ai',
        [{ op: 'unset', path: [...(deleteRow.settingsPath.length ? deleteRow.settingsPath : ['providers', deleteRow.provider])] }],
        undefined,
      );
      if (!res?.ok) throw new Error(res?.error?.message || 'Delete failed.');
      showToast(t('messages.deletedProvider').replace('{name}', deleteRow.displayName));
      if (expandedProvider === deleteRow.provider) setExpandedProvider(undefined);
      setDeleteRow(undefined);
      await loadSnapshot();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setDeleting(false);
    }
  };

  const handleSyncProxyRoute = async (routeId: string, profile: Record<string, unknown>, label: string) => {
    if (!ctx?.remote?.settings?.mutate) {
      throw new Error('DSH settings service is unavailable.');
    }
    const res = await ctx.remote.settings.mutate(
      'llm-pi-ai',
      [{ op: 'set', path: ['providers', routeId], value: profile }],
      undefined,
    );
    if (!res?.ok) {
      throw new Error(res?.error?.message || 'Failed to sync proxy models to DSH.');
    }
    showToast(t('proxy.syncedToast').replace('{name}', label));
    await loadSnapshot();
  };

  const handleAddOfficialProvider = async () => {
    const targetRow = unconfiguredRows.find((r) => r.provider === selectedOfficialId);
    const curatedPreset = getCuratedOfficialProvider(selectedOfficialId);
    const routeId = targetRow?.provider ?? selectedOfficialId;
    if (!routeId) return;
    setAddingProvider(true);
    try {
      const keyRef = deriveKeyRef(routeId);
      if (officialApiKey.trim() && ctx.remote.credentials?.set) {
        const credRes = await ctx.remote.credentials.set(keyRef, officialApiKey.trim());
        if (!credRes?.ok) throw new Error(credRes?.error?.message || 'Failed to save API key.');
      }
      const profile: Record<string, unknown> = {
        displayName: targetRow?.displayName ?? curatedPreset?.label ?? routeId,
        ...(officialApiKey.trim() ? { apiKeyEnv: keyRef } : {}),
        ...(officialBaseURL.trim() ? { baseURL: officialBaseURL.trim() } : {}),
      };
      const res = await ctx.remote.settings.mutate(
        targetRow?.settingsNs || 'llm-pi-ai',
        [{ op: 'set', path: [...(targetRow?.settingsPath?.length ? targetRow.settingsPath : ['providers', routeId])], value: profile }],
        undefined,
      );
      if (!res?.ok) throw new Error(res?.error?.message || 'Failed to add provider.');
      setOfficialApiKey('');
      setOfficialBaseURL('');
      showToast(t('messages.addedProvider').replace('{name}', String(profile.displayName)));
      setTab('configured');
      await loadSnapshot();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAddingProvider(false);
    }
  };

  const handleAddCustomProvider = async () => {
    const routeId = customRouteId.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    if (!routeId || !customBaseURL.trim()) {
      showToast(t('add.customRequired'), true);
      return;
    }
    setAddingProvider(true);
    try {
      const keyRef = deriveKeyRef(routeId);
      if (customApiKey.trim() && ctx.remote.credentials?.set) {
        const credRes = await ctx.remote.credentials.set(keyRef, customApiKey.trim());
        if (!credRes?.ok) throw new Error(credRes?.error?.message || 'Failed to save API key.');
      }
      const profile: Record<string, unknown> = {
        displayName: customDisplayName.trim() || routeId,
        api: customProtocol,
        baseURL: customBaseURL.trim(),
        ...(customApiKey.trim() ? { apiKeyEnv: keyRef } : {}),
        models: [],
      };
      const res = await ctx.remote.settings.mutate(
        'llm-pi-ai',
        [{ op: 'set', path: ['providers', routeId], value: profile }],
        piAiRevision,
      );
      if (!res?.ok) throw new Error(res?.error?.message || 'Failed to create custom provider.');
      setCustomRouteId('');
      setCustomDisplayName('');
      setCustomBaseURL('');
      setCustomApiKey('');
      showToast(t('messages.addedProvider').replace('{name}', String(profile.displayName)));
      setTab('configured');
      await loadSnapshot();
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAddingProvider(false);
    }
  };

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return draftModels.filter((m) => {
      if (q && !m.id.toLowerCase().includes(q) && !(m.name || '').toLowerCase().includes(q)) {
        return false;
      }
      if (modelFilter === 'thinking' && (!m.reasoningEfforts || Object.keys(m.reasoningEfforts).length === 0)) {
        return false;
      }
      if (modelFilter === 'vision' && !(Array.isArray(m.input) && m.input.includes('image'))) {
        return false;
      }
      return true;
    });
  }, [draftModels, modelSearch, modelFilter]);

  const filteredExtended = useMemo(() => {
    const q = extendedSearch.trim().toLowerCase();
    if (!q) return extendedCatalog;
    return extendedCatalog.filter(
      (r) => r.provider.toLowerCase().includes(q) || r.displayName.toLowerCase().includes(q),
    );
  }, [extendedCatalog, extendedSearch]);

  const activeExpandedRow = configuredRows.find((r) => r.provider === expandedProvider);

  return (
    <div className="dmh-root">
      <div className="dmh-header">
        <div>
          <h2 className="dmh-title">{t('settings.title')}</h2>
          <p className="dmh-subtitle">{t('settings.subtitle')}</p>
        </div>

        <div className="dmh-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'configured'}
            className={`dmh-tab ${tab === 'configured' ? 'dmh-tab--active' : ''}`}
            onClick={() => setTab('configured')}
          >
            {t('tabs.configured')}
            <span className="dmh-badge">{configuredRows.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'proxies'}
            className={`dmh-tab ${tab === 'proxies' ? 'dmh-tab--active' : ''}`}
            onClick={() => setTab('proxies')}
          >
            {t('tabs.proxies')}
            <span className="dmh-badge dmh-badge--accent">11</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'add'}
            className={`dmh-tab ${tab === 'add' ? 'dmh-tab--active' : ''}`}
            onClick={() => setTab('add')}
          >
            <IconPlusOutlineRegular size={13} />
            {t('tabs.add')}
          </button>
        </div>
      </div>

      {toast ? (
        <div
          role="status"
          className={`dmh-banner ${toast.isError ? 'dmh-banner--error' : 'dmh-banner--success'}`}
        >
          <span>{toast.text}</span>
          <Button variant="ghost" size="sm" onClick={() => setToast(undefined)}>
            {t('actions.close')}
          </Button>
        </div>
      ) : null}

      {!writable ? <div className="dmh-banner">{t('messages.readOnly')}</div> : null}

      {/* TAB 1: CONFIGURED PROVIDERS WITH COMPACT SEARCHABLE MODEL LIST */}
      {tab === 'configured' ? (
        loading ? (
          <p className="dmh-muted">{t('messages.loading')}</p>
        ) : configuredRows.length === 0 ? (
          <div className="dmh-banner">
            <span>{t('messages.noProviders')}</span>
            <div className="dmh-card-actions">
              <Button variant="primary" size="sm" onClick={() => setTab('proxies')}>
                {t('tabs.proxies')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setTab('add')}>
                {t('tabs.add')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="dmh-provider-list">
            {configuredRows.map((row) => {
              const isOpen = expandedProvider === row.provider;
              const proxyId = findProxyIdByRoute(row.provider);
              const modelsCount = Array.isArray(row.profile.models) ? row.profile.models.length : 0;
              const isAccount = row.provider === 'deepseek-account';

              return (
                <div key={row.provider} className="dmh-card">
                  <div className="dmh-card-head" onClick={() => !isAccount && openProviderEditor(row)}>
                    <div className="dmh-card-head-left">
                      <span className={`dmh-dot ${row.active || row.keyConfigured ? 'dmh-dot--ok' : 'dmh-dot--warn'}`} />
                      {proxyId ? <ProxyLogo id={proxyId} size={18} /> : null}
                      <span className="dmh-card-name">{row.displayName}</span>
                      <div className="dmh-card-meta">
                        {proxyId ? <span className="dmh-badge dmh-badge--accent">{t('badges.proxy')}</span> : null}
                        {row.profile.api ? <span className="dmh-badge">{String(row.profile.api)}</span> : null}
                        {modelsCount > 0 ? (
                          <span className="dmh-badge">
                            {t('badges.modelCount').replace('{count}', String(modelsCount))}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="dmh-card-actions" onClick={(e) => e.stopPropagation()}>
                      {!isAccount ? (
                        <Button variant="outline" size="sm" onClick={() => openProviderEditor(row)}>
                          {isOpen ? t('actions.collapse') : t('actions.manage')}
                        </Button>
                      ) : null}
                      {row.removable && writable ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t('actions.remove')}
                          onClick={() => setDeleteRow(row)}
                        >
                          <IconTrashOutlineRegular size={14} />
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {row.error ? (
                    <div className="dmh-card-body">
                      <p className="dmh-muted" style={{ color: '#ef4444', margin: 0 }}>{row.error}</p>
                    </div>
                  ) : null}

                  {isOpen ? (
                    <div className="dmh-card-body">
                      <div className="dmh-form-grid">
                        <label className="dmh-field">
                          <span className="dmh-label">{t('form.displayName')}</span>
                          <Input
                            value={draftDisplayName}
                            disabled={!writable}
                            onChange={(e) => setDraftDisplayName(e.target.value)}
                          />
                        </label>
                        <label className="dmh-field">
                          <span className="dmh-label">{t('form.baseURL')}</span>
                          <Input
                            value={draftBaseURL}
                            placeholder={row.defaultBaseURL || 'https://api.example.com/v1'}
                            disabled={!writable}
                            onChange={(e) => setDraftBaseURL(e.target.value)}
                          />
                        </label>
                        {!proxyId ? (
                          <label className="dmh-field">
                            <span className="dmh-label">
                              {row.keyConfigured ? t('form.apiKeyReplace') : t('form.apiKey')}
                            </span>
                            <Input
                              type="password"
                              value={draftApiKey}
                              placeholder={row.keyConfigured ? '••••••••' : 'sk-...'}
                              disabled={!writable}
                              onChange={(e) => setDraftApiKey(e.target.value)}
                            />
                          </label>
                        ) : null}
                        {row.declared || row.profile.api ? (
                          <label className="dmh-field">
                            <span className="dmh-label">{t('form.protocol')}</span>
                            <select
                              className="dmh-select"
                              value={draftApi}
                              disabled={!writable}
                              onChange={(e) => setDraftApi(e.target.value)}
                            >
                              {SUPPORTED_PROTOCOLS.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                      </div>

                      {/* Compact Searchable Models Toolbar */}
                      <div className="dmh-models-toolbar">
                        <div className="dmh-models-search">
                          <Input
                            icon={<IconSearchOutlineRegular size={14} />}
                            value={modelSearch}
                            placeholder={t('models.searchPlaceholder')}
                            onChange={(e) => setModelSearch(e.target.value)}
                          />
                        </div>

                        <div className="dmh-filter-pills">
                          {(['all', 'thinking', 'vision'] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              className={`dmh-chip ${modelFilter === f ? 'dmh-chip--on' : ''}`}
                              onClick={() => setModelFilter(f)}
                            >
                              {t(`models.filter.${f}`)}
                            </button>
                          ))}
                        </div>

                        <div className="dmh-card-actions">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!writable || draftModels.length === 0}
                            onClick={() => void handleBatchAutoConfigure()}
                          >
                            ✨ {t('models.autoAll')}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!writable}
                            onClick={() => void handleOpenDiscover(row)}
                          >
                            {t('models.discover')}
                          </Button>
                        </div>
                      </div>

                      {/* Bounded Scrollable Compact Model List */}
                      <div className="dmh-models-scroll">
                        {filteredModels.length === 0 ? (
                          <div style={{ padding: '14px', textAlign: 'center' }} className="dmh-muted">
                            {draftModels.length === 0 ? t('models.emptyHint') : t('models.noMatches')}
                          </div>
                        ) : (
                          filteredModels.map((model) => {
                            const realIndex = draftModels.findIndex((m) => m.id === model.id);
                            return (
                              <ModelRowCompact
                                key={model.id}
                                model={model}
                                protocol={draftApi}
                                disabled={!writable}
                                t={t}
                                onChange={(updated) => {
                                  setDraftModels((prev) =>
                                    prev.map((item, idx) => (idx === realIndex ? updated : item)),
                                  );
                                }}
                                onRemove={() => {
                                  setDraftModels((prev) => prev.filter((_, idx) => idx !== realIndex));
                                }}
                              />
                            );
                          })
                        )}
                      </div>

                      {/* Quick add single model + Save */}
                      <div className="dmh-row-between">
                        <div className="dmh-card-actions" style={{ flex: 1, minWidth: 220 }}>
                          <Input
                            value={newModelId}
                            placeholder={t('models.quickAddPlaceholder')}
                            disabled={!writable}
                            onChange={(e) => setNewModelId(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && newModelId.trim()) {
                                const id = newModelId.trim();
                                if (!draftModels.some((m) => m.id === id)) {
                                  const auto = applyAutoConfigToModel({ id }, draftApi, undefined, false).model;
                                  setDraftModels((prev) => [auto, ...prev]);
                                }
                                setNewModelId('');
                              }
                            }}
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={!writable || !newModelId.trim()}
                            onClick={() => {
                              const id = newModelId.trim();
                              if (!id) return;
                              if (!draftModels.some((m) => m.id === id)) {
                                const auto = applyAutoConfigToModel({ id }, draftApi, undefined, false).model;
                                setDraftModels((prev) => [auto, ...prev]);
                              }
                              setNewModelId('');
                            }}
                          >
                            <IconPlusOutlineRegular size={13} />
                            {t('models.addOne')}
                          </Button>
                        </div>

                        <div className="dmh-card-actions">
                          <Button variant="ghost" size="sm" onClick={() => setExpandedProvider(undefined)}>
                            {t('actions.cancel')}
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!writable || savingProvider}
                            onClick={() => void handleSaveProvider(row)}
                          >
                            {savingProvider ? t('actions.saving') : t('actions.save')}
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {renderSlot && row.settingsNs
                    ? renderSlot(
                        'settings.models.provider-card',
                        {
                          provider: {
                            provider: row.provider,
                            displayName: row.displayName,
                            settingsNs: row.settingsNs,
                            settingsPath: row.settingsPath,
                            active: row.active,
                          },
                          configured: row.configured,
                          keyConfigured: row.keyConfigured,
                        },
                        { entryKey: row.settingsNs },
                      )
                    : null}
                </div>
              );
            })}
          </div>
        )
      ) : null}

      {/* TAB 2: 11 MAGPIE REVERSE PROXIES (IN dsh-session-import ORDER) */}
      {tab === 'proxies' ? (
        <ProxyHubPanel
          ctx={ctx}
          t={t}
          writable={writable}
          onSyncRoute={handleSyncProxyRoute}
          onToast={showToast}
        />
      ) : null}

      {/* TAB 3: CLEAN CURATED PROVIDER PICKER & CUSTOM ROUTE */}
      {tab === 'add' ? (
        <div className="dmh-provider-list">
          <div className="dmh-row-between">
            <div className="dmh-filter-pills">
              <button
                type="button"
                className={`dmh-chip ${addSubTab === 'curated' ? 'dmh-chip--on' : ''}`}
                onClick={() => setAddSubTab('curated')}
              >
                {t('add.curatedTab')}
              </button>
              <button
                type="button"
                className={`dmh-chip ${addSubTab === 'custom' ? 'dmh-chip--on' : ''}`}
                onClick={() => setAddSubTab('custom')}
              >
                {t('add.customTab')}
              </button>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setTab('proxies')}>
              {t('add.goProxiesHint')}
            </Button>
          </div>

          {addSubTab === 'curated' ? (
            <>
              <div className="dmh-curated-grid">
                {CURATED_OFFICIAL_PROVIDERS.map((preset) => {
                  const catalogRow = curatedCatalog.find(
                    (r) => r.provider === preset.id || preset.aliases?.includes(r.provider),
                  );
                  const targetId = catalogRow?.provider ?? preset.id;
                  const alreadyAdded = configuredRows.some(
                    (r) => r.provider === targetId || preset.aliases?.includes(r.provider),
                  );
                  const isSelected = selectedOfficialId === targetId;

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`dmh-provider-tile ${isSelected ? 'dmh-provider-tile--selected' : ''}`}
                      onClick={() => {
                        setSelectedOfficialId(targetId);
                        setOfficialBaseURL(catalogRow?.defaultBaseURL ?? preset.defaultBaseURL);
                      }}
                    >
                      <span className="dmh-tile-icon" style={{ background: preset.accent }}>
                        {preset.badge}
                      </span>
                      <div className="dmh-tile-text">
                        <span className="dmh-tile-title">
                          {preset.label}
                          {alreadyAdded ? ' ✓' : ''}
                        </span>
                        <span className="dmh-tile-sub">{preset.subtitleZh}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="dmh-card">
                <div className="dmh-card-body">
                  <div className="dmh-form-grid">
                    <label className="dmh-field">
                      <span className="dmh-label">{t('form.selectedProvider')}</span>
                      <Input value={selectedOfficialId} disabled />
                    </label>
                    <label className="dmh-field">
                      <span className="dmh-label">{t('form.apiKey')}</span>
                      <Input
                        type="password"
                        value={officialApiKey}
                        placeholder="sk-..."
                        disabled={!writable}
                        onChange={(e) => setOfficialApiKey(e.target.value)}
                      />
                    </label>
                    <label className="dmh-field">
                      <span className="dmh-label">{t('form.baseURLOptional')}</span>
                      <Input
                        value={officialBaseURL}
                        placeholder="https://..."
                        disabled={!writable}
                        onChange={(e) => setOfficialBaseURL(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="dmh-row-between">
                    <button
                      type="button"
                      className="dmh-chip"
                      onClick={() => setShowExtendedCatalog((v) => !v)}
                    >
                      <IconChevronDownOutlineRegular size={12} />
                      {showExtendedCatalog
                        ? t('add.hideMore')
                        : t('add.showMore').replace('{count}', String(extendedCatalog.length))}
                    </button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!writable || addingProvider}
                      onClick={() => void handleAddOfficialProvider()}
                    >
                      {addingProvider ? t('actions.saving') : t('add.confirmAdd')}
                    </Button>
                  </div>

                  {showExtendedCatalog ? (
                    <div className="dmh-provider-list" style={{ marginTop: 6 }}>
                      <Input
                        icon={<IconSearchOutlineRegular size={14} />}
                        value={extendedSearch}
                        placeholder={t('add.searchMorePlaceholder')}
                        onChange={(e) => setExtendedSearch(e.target.value)}
                      />
                      <div className="dmh-preset-bar">
                        {filteredExtended.map((entry) => (
                          <button
                            key={entry.provider}
                            type="button"
                            className={`dmh-chip ${selectedOfficialId === entry.provider ? 'dmh-chip--on' : ''}`}
                            onClick={() => {
                              setSelectedOfficialId(entry.provider);
                              setOfficialBaseURL(entry.defaultBaseURL ?? '');
                            }}
                          >
                            {entry.displayName}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <div className="dmh-card">
              <div className="dmh-card-body">
                <div className="dmh-form-grid">
                  <label className="dmh-field">
                    <span className="dmh-label">{t('add.customId')}</span>
                    <Input
                      value={customRouteId}
                      placeholder="my-gateway"
                      disabled={!writable}
                      onChange={(e) => setCustomRouteId(e.target.value)}
                    />
                  </label>
                  <label className="dmh-field">
                    <span className="dmh-label">{t('form.displayName')}</span>
                    <Input
                      value={customDisplayName}
                      placeholder="My Custom Gateway"
                      disabled={!writable}
                      onChange={(e) => setCustomDisplayName(e.target.value)}
                    />
                  </label>
                  <label className="dmh-field">
                    <span className="dmh-label">{t('form.protocol')}</span>
                    <select
                      className="dmh-select"
                      value={customProtocol}
                      disabled={!writable}
                      onChange={(e) => setCustomProtocol(e.target.value as DshWireProtocol)}
                    >
                      {SUPPORTED_PROTOCOLS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="dmh-field">
                    <span className="dmh-label">{t('form.baseURL')}</span>
                    <Input
                      value={customBaseURL}
                      placeholder="https://api.example.com/v1"
                      disabled={!writable}
                      onChange={(e) => setCustomBaseURL(e.target.value)}
                    />
                  </label>
                  <label className="dmh-field">
                    <span className="dmh-label">{t('form.apiKey')}</span>
                    <Input
                      type="password"
                      value={customApiKey}
                      placeholder="sk-..."
                      disabled={!writable}
                      onChange={(e) => setCustomApiKey(e.target.value)}
                    />
                  </label>
                </div>
                <div className="dmh-row-between">
                  <span className="dmh-muted">{t('add.customAutoHint')}</span>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!writable || addingProvider}
                    onClick={() => void handleAddCustomProvider()}
                  >
                    {addingProvider ? t('actions.saving') : t('add.createCustom')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {renderSlot ? renderSlot('settings.models.footer', {}) : null}

      {/* Online Model Discovery Picker Modal */}
      <Modal
        open={discoverOpen}
        onClose={() => setDiscoverOpen(false)}
        title={`${t('models.discoverTitle')}${activeExpandedRow ? ` · ${activeExpandedRow.displayName}` : ''}`}
        closeLabel={t('actions.close')}
        footer={
          <div className="dmh-row-between" style={{ width: '100%' }}>
            <Switch
              checked={autoOnDiscover}
              label={t('models.autoOnImport')}
              onChange={setAutoOnDiscover}
            />
            <div className="dmh-card-actions">
              <Button variant="outline" onClick={() => setDiscoverOpen(false)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" disabled={discoverSelected.size === 0} onClick={handleConfirmDiscover}>
                {t('models.applySelected').replace('{count}', String(discoverSelected.size))}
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
                value={discoverSearch}
                placeholder={t('models.searchPlaceholder')}
                onChange={(e) => setDiscoverSearch(e.target.value)}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDiscoverSelected(new Set(discoverList.map((m) => m.id)))}
            >
              {t('actions.selectAll')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDiscoverSelected(new Set())}>
              {t('actions.clearAll')}
            </Button>
          </div>
          {discoverBusy ? (
            <p className="dmh-muted">{t('proxy.discovering')}</p>
          ) : (
            <div className="dmh-modal-scroll">
              {discoverList
                .filter((m) => {
                  const q = discoverSearch.trim().toLowerCase();
                  return !q || m.id.toLowerCase().includes(q) || (m.name || '').toLowerCase().includes(q);
                })
                .map((c) => {
                  const preview = autoOnDiscover
                    ? applyAutoConfigToModel({ id: c.id }, draftApi, c, false).model
                    : { id: c.id };
                  const efforts = preview.reasoningEfforts
                    ? Object.keys(preview.reasoningEfforts).filter((k) => k !== 'off')
                    : [];
                  return (
                    <div key={c.id} className="dmh-model-row-main">
                      <Checkbox
                        checked={discoverSelected.has(c.id)}
                        onChange={(checked) => {
                          setDiscoverSelected((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          });
                        }}
                        label={
                          <div className="dmh-model-id-col">
                            <span className="dmh-model-name">{c.name || c.id}</span>
                            <span className="dmh-model-id">{c.id}</span>
                          </div>
                        }
                      />
                      <div className="dmh-model-chips">
                        {preview.contextWindow ? (
                          <span className="dmh-badge">{formatTokenCapacity(preview.contextWindow)}</span>
                        ) : null}
                        {preview.input?.includes('image') ? (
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

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteRow !== undefined}
        onClose={() => !deleting && setDeleteRow(undefined)}
        title={deleteRow ? t('messages.deleteTitle').replace('{name}', deleteRow.displayName) : ''}
        description={t('messages.deleteDesc')}
        closeLabel={t('actions.close')}
        tone="danger"
        footer={
          <>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteRow(undefined)}>
              {t('actions.cancel')}
            </Button>
            <Button variant="danger" disabled={deleting} onClick={() => void handleDeleteProvider()}>
              {deleting ? t('actions.deleting') : t('actions.remove')}
            </Button>
          </>
        }
      />
    </div>
  );
}
