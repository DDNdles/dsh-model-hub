import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  IconChevronDownOutlineRegular,
  IconPlusOutlineRegular,
  IconSettingsOutlineRegular,
  IconSearchOutlineRegular,
  IconTrashOutlineRegular,
  Input,
  Modal,
  Switch,
} from './ui-primitives.js';
import {
  applyAutoConfigToModel,
  autoConfigureModelList,
  formatTokenCapacity,
  readUpstreamModelHint,
  type BatchAutoConfigSummary,
} from '../core/auto-config.js';
import {
  PROXY_PROVIDER_IDS,
  PROXY_PROVIDER_METADATA,
  type DshWireProtocol,
  type ModelDraft,
  type ProxyProviderId,
} from '../core/types.js';
import { ModelEditor, ModelRowCompact } from './ModelRowCompact.js';
import { ProxyHubPanel } from './ProxyHubPanel.js';
import { ProxyLogo } from './proxy-logos.js';
import { loadModelCatalog } from './model-catalog.js';
import { rpc } from './rpc.js';

type ActiveTab = 'configured' | 'proxies' | 'add';
type ModelFilter = 'all' | 'thinking' | 'vision';
const MODEL_PAGE_SIZE = 40;

function matchesModel(model: ModelDraft, query: string): boolean {
  return `${model.name ?? ''} ${model.id}`.toLowerCase().includes(query);
}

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
  readonly userProfile?: Record<string, any>;
  readonly apiKeyEnv?: string;
  readonly keyConfigured: boolean;
  readonly catalogModels?: readonly ModelDraft[];
}

const VALID_CRED_REF_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_DESCRIBE_REFS = 64;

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
  const [providerSection, setProviderSection] = useState<'models' | 'connection'>('models');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [draftModels, setDraftModels] = useState<ModelDraft[]>([]);
  const [editingModelId, setEditingModelId] = useState<string>();
  const modelEditTrigger = useRef<HTMLButtonElement>();
  const modelSearchInput = useRef<HTMLInputElement>(null);
  const [draftBaseURL, setDraftBaseURL] = useState('');
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftApi, setDraftApi] = useState<string>('openai-completions');
  const [draftApiKey, setDraftApiKey] = useState('');
  const [savingProvider, setSavingProvider] = useState(false);

  // Compact list filters (Pain Point #2)
  const [modelSearch, setModelSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<ModelFilter>('all');
  const [modelLimit, setModelLimit] = useState(MODEL_PAGE_SIZE);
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

  // Custom provider form state
  const [customRouteId, setCustomRouteId] = useState('');
  const [customDisplayName, setCustomDisplayName] = useState('');
  const [customProtocol, setCustomProtocol] = useState<DshWireProtocol>('openai-completions');
  const [customBaseURL, setCustomBaseURL] = useState('');
  const [customApiKey, setCustomApiKey] = useState('');
  const [addingProvider, setAddingProvider] = useState(false);
  const [providerOrder, setProviderOrder] = useState<string[]>(() => {
    try {
      const stored = typeof window === 'undefined'
        ? null
        : window.localStorage.getItem('dsh-model-hub.provider-order');
      const value = stored ? JSON.parse(stored) : [];
      return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });
  const [dragProvider, setDragProvider] = useState<string | undefined>();
  const [dragOverProvider, setDragOverProvider] = useState<string | undefined>();
  const providerElements = useRef(new Map<string, HTMLDivElement>());
  const previousProviderTops = useRef<Map<string, number> | undefined>();

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('dsh-model-hub.provider-order', JSON.stringify(providerOrder));
      }
    } catch {
      // Ordering remains usable for the current view if storage is unavailable.
    }
  }, [providerOrder]);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
  }, []);

  const loadSnapshot = useCallback(async () => {
    if (!ctx?.remote) {
      setLoading(false);
      return;
    }
    try {
      const [registeredRes, directoryRes, settingsRes, catalogRes] = await Promise.all([
        ctx.remote.llm?.listProviders ? ctx.remote.llm.listProviders() : Promise.resolve({ ok: true, value: [] }),
        ctx.remote.llm?.listConfigurableProviders
          ? ctx.remote.llm.listConfigurableProviders()
          : Promise.resolve({ ok: true, value: [] }),
        ctx.remote.settings?.describe ? ctx.remote.settings.describe() : Promise.resolve({ ok: false }),
        loadModelCatalog(ctx),
      ]);

      const registered: any[] = registeredRes?.ok ? registeredRes.value ?? [] : [];
      const directory: any[] = directoryRes?.ok ? directoryRes.value ?? [] : [];
      const settingsView = settingsRes?.ok ? settingsRes.value : undefined;
      setWritable(settingsView?.writable !== false);

      // DSH SettingsController.describe() returns namespaces keyed by `ns` with layered `value`, `base`, `user`
      const namespaces = new Map<string, any>();
      for (const ns of settingsView?.namespaces ?? []) {
        const key = typeof ns?.ns === 'string' && ns.ns ? ns.ns : typeof ns?.namespace === 'string' ? ns.namespace : '';
        if (key) namespaces.set(key, ns);
      }
      const piAiNs = namespaces.get('llm-pi-ai');
      setPiAiRevision(typeof piAiNs?.revision === 'number' ? piAiNs.revision : undefined);

      // Map active catalog models per provider group (used for deepseek-account and inherited defaults)
      const catalogGroups: any[] = catalogRes?.ok && Array.isArray(catalogRes.value?.groups) ? catalogRes.value.groups : [];
      const hasCatalog = catalogRes?.ok === true && Array.isArray(catalogRes.value?.groups);
      const catalogModelsByProvider = new Map<string, ModelDraft[]>();
      for (const group of catalogGroups) {
        if (typeof group?.id !== 'string' || !Array.isArray(group?.models)) continue;
        const list: ModelDraft[] = group.models
          .filter((m: any) => m && typeof m.id === 'string')
          .map((m: any) => ({
            id: String(m.id),
            ...(typeof m.name === 'string' && m.name ? { name: m.name } : {}),
            ...(typeof m.contextWindow === 'number' ? { contextWindow: m.contextWindow } : {}),
            ...(typeof m.maxTokens === 'number' ? { maxTokens: m.maxTokens } : {}),
            ...(Array.isArray(m.inputModalities)
              ? { input: m.inputModalities.filter((x: unknown): x is 'text' | 'image' => x === 'text' || x === 'image') }
              : {}),
          }));
        catalogModelsByProvider.set(group.id, list);
      }

      const activeSet = new Set(registered.map((p: any) => p.id));
      const declaredSet = new Set(directory.map((d: any) => d.provider));
      const combinedEntries: any[] = [...directory];

      // Ensure any provider present under llm-pi-ai.providers (e.g. magpie, custom routes) is never omitted
      const piAiProvidersSources = [piAiNs?.value?.providers, piAiNs?.resolved?.providers, piAiNs?.user?.providers];
      for (const source of piAiProvidersSources) {
        if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
        for (const [providerId, rawProfile] of Object.entries(source as Record<string, any>)) {
          if (!providerId || declaredSet.has(providerId)) continue;
          declaredSet.add(providerId);
          combinedEntries.push({
            provider: providerId,
            displayName: (rawProfile && typeof rawProfile.displayName === 'string' && rawProfile.displayName) || providerId,
            settingsNs: 'llm-pi-ai',
            settingsPath: ['providers', providerId],
            declared: true,
          });
        }
      }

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

      // Collect credential refs to describe in batches of 64 (DSH MAX_DESCRIBE_REFS)
      const keyRefs = new Set<string>();
      const rawProfiles = new Map<
        string,
        {
          ns: any;
          resolved: any;
          user: any;
          base: any;
          apiKeyEnv?: string;
        }
      >();

      for (const entry of combinedEntries) {
        const ns = entry.settingsNs ? namespaces.get(entry.settingsNs) : undefined;
        const pathSegs: readonly string[] = Array.isArray(entry.settingsPath) ? entry.settingsPath : [];
        const nsValue = ns?.value ?? ns?.resolved;
        const resolved = ns ? (pathSegs.length > 0 ? getNestedValue(nsValue, pathSegs) : nsValue) : undefined;
        const user = ns ? (pathSegs.length > 0 ? getNestedValue(ns?.user, pathSegs) : ns?.user) : undefined;
        const base = ns ? (pathSegs.length > 0 ? getNestedValue(ns?.base, pathSegs) : ns?.base) : undefined;
        const profile = (resolved && typeof resolved === 'object'
          ? resolved
          : user && typeof user === 'object'
            ? user
            : {}) as Record<string, any>;
        const apiKeyEnv =
          entry.provider === 'deepseek-account'
            ? undefined
            : typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv
              ? profile.apiKeyEnv
              : undefined;
        rawProfiles.set(entry.provider, { ns, resolved, user, base, apiKeyEnv });

        if (entry.provider !== 'deepseek-account') {
          if (apiKeyEnv && VALID_CRED_REF_RE.test(apiKeyEnv)) keyRefs.add(apiKeyEnv);
          const derived = deriveKeyRef(entry.provider);
          if (VALID_CRED_REF_RE.test(derived)) keyRefs.add(derived);
          if (Array.isArray(entry.nativeAuth?.env)) {
            for (const envRef of entry.nativeAuth.env) {
              if (typeof envRef === 'string' && VALID_CRED_REF_RE.test(envRef)) keyRefs.add(envRef);
            }
          }
        }
      }

      const credMap = new Map<string, { configured: boolean; writable: boolean }>();
      const allRefs = [...keyRefs];
      if (allRefs.length > 0 && ctx.remote.credentials?.describe) {
        for (let i = 0; i < allRefs.length; i += MAX_DESCRIBE_REFS) {
          const chunk = allRefs.slice(i, i + MAX_DESCRIBE_REFS);
          const credRes = await ctx.remote.credentials.describe(chunk);
          if (!credRes?.ok || !credRes.value) continue;
          if (Array.isArray(credRes.value)) {
            for (const item of credRes.value) {
              if (item?.ref) {
                credMap.set(item.ref, { configured: item.configured === true, writable: item.writable === true });
              }
            }
          } else if (typeof credRes.value === 'object') {
            for (const [ref, item] of Object.entries(credRes.value as Record<string, any>)) {
              if (item && typeof item === 'object') {
                credMap.set(ref, { configured: item.configured === true, writable: item.writable === true });
              }
            }
          }
        }
      }

      const builtRows: DirectoryRow[] = [];
      for (const entry of combinedEntries) {
        const info = rawProfiles.get(entry.provider);
        const pathSegs: readonly string[] = Array.isArray(entry.settingsPath) ? entry.settingsPath : [];
        const profile = (info?.resolved && typeof info.resolved === 'object'
          ? info.resolved
          : info?.user && typeof info.user === 'object'
            ? info.user
            : {}) as Record<string, any>;
        const userProfile =
          info?.user && typeof info.user === 'object' && !Array.isArray(info.user)
            ? (info.user as Record<string, any>)
            : undefined;
        const isAccount = entry.provider === 'deepseek-account';
        const catalogModels = catalogModelsByProvider.get(entry.provider);

        if (isAccount && hasCatalog && (!catalogModels || catalogModels.length === 0)) {
          // Match native DSH: hide deepseek-account when the user has no active account models
          continue;
        }

        const hasResolved = info?.resolved !== undefined && info?.resolved !== null;
        const hasUser = info?.user !== undefined && info?.user !== null;
        const hasBase = info?.base !== undefined && info?.base !== null;

        const configured = isAccount
          ? hasCatalog
            ? Boolean(catalogModels && catalogModels.length > 0)
            : activeSet.has(entry.provider)
          : info?.ns !== undefined
            ? pathSegs.length === 0 || hasResolved || hasUser
            : activeSet.has(entry.provider);

        const removable = Boolean(info?.ns !== undefined && pathSegs.length > 0 && hasUser && !hasBase);
        const apiKeyEnv = info?.apiKeyEnv;
        const cred = apiKeyEnv ? credMap.get(apiKeyEnv) : credMap.get(deriveKeyRef(entry.provider));

        builtRows.push({
          provider: entry.provider,
          displayName: profile.displayName || entry.displayName || entry.provider,
          settingsNs: entry.settingsNs ?? '',
          settingsPath: pathSegs,
          active: activeSet.has(entry.provider),
          declared: entry.declared,
          defaultBaseURL: entry.defaultBaseURL,
          error: entry.error,
          configured,
          removable,
          profile,
          ...(userProfile ? { userProfile } : {}),
          apiKeyEnv,
          keyConfigured: Boolean(cred?.configured),
          ...(catalogModels ? { catalogModels } : {}),
        });
      }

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

  const configuredRows = useMemo(() => {
    const listed = rows.filter(
      (r) => r.configured && r.provider !== 'deepseek-official' && r.provider !== 'deepseek',
    );
    return listed.sort((a, b) => {
      const ai = providerOrder.indexOf(a.provider);
      const bi = providerOrder.indexOf(b.provider);
      if (ai < 0 && bi < 0) return 0;
      if (ai < 0) return 1;
      if (bi < 0) return -1;
      return ai - bi;
    });
  }, [rows, providerOrder]);
  useLayoutEffect(() => {
    const previousTops = previousProviderTops.current;
    if (!previousTops) return;
    previousProviderTops.current = undefined;

    const movedElements: HTMLDivElement[] = [];
    for (const [provider, element] of providerElements.current) {
      const previousTop = previousTops.get(provider);
      if (previousTop === undefined) continue;
      const offset = previousTop - element.getBoundingClientRect().top;
      if (Math.abs(offset) < 1) continue;
      element.style.transition = 'none';
      element.style.transform = `translateY(${offset}px)`;
      movedElements.push(element);
    }
    if (movedElements.length === 0) return;

    void movedElements[0]!.offsetHeight;
    const frame = window.requestAnimationFrame(() => {
      for (const element of movedElements) {
        element.style.transition = '';
        element.style.transform = '';
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [configuredRows]);
  const openProviderEditor = (row: DirectoryRow, query = '') => {
    setEditingModelId(undefined);
    if (expandedProvider === row.provider) {
      setExpandedProvider(undefined);
      return;
    }
    setExpandedProvider(row.provider);
    setProviderSection('models');
    setDraftDisplayName(row.profile.displayName ?? row.displayName ?? row.provider);
    setDraftBaseURL(row.profile.baseURL ?? row.defaultBaseURL ?? '');
    setDraftApi(row.profile.api ?? 'openai-completions');
    setDraftApiKey('');
    setDraftModels(normalizeModelsArray(row.profile.models));
    setModelSearch(query);
    setModelFilter('all');
    setModelLimit(MODEL_PAGE_SIZE);
    setNewModelId('');
  };

  const handleSaveProvider = async (row: DirectoryRow) => {
    if (!writable || !ctx?.remote?.settings?.mutate) return;
    setSavingProvider(true);
    let newlyCreatedCredential: string | undefined;
    try {
      let keyEnv = row.apiKeyEnv;
      if (draftApiKey.trim().length > 0 && ctx.remote.credentials?.set) {
        keyEnv = keyEnv || deriveKeyRef(row.provider);
        const credRes = await ctx.remote.credentials.set(keyEnv, draftApiKey.trim());
        if (!credRes?.ok) {
          throw new Error(credRes?.error?.message || 'Failed to store API key.');
        }
        if (!row.keyConfigured) newlyCreatedCredential = keyEnv;
      }

      const targetNs = row.settingsNs || 'llm-pi-ai';
      let ops: Array<Record<string, unknown>>;

      if (row.settingsPath.length === 0 && row.settingsNs) {
        // Top-level namespace (e.g. llm-deepseek-api-key): mutate individual keys at root
        ops = [];
        const trimmedUrl = draftBaseURL.trim();
        if (trimmedUrl) {
          ops.push({ op: 'set', path: ['baseURL'], value: trimmedUrl });
        } else if (row.userProfile && 'baseURL' in row.userProfile) {
          ops.push({ op: 'unset', path: ['baseURL'] });
        }
        if (keyEnv && keyEnv !== row.profile.apiKeyEnv) {
          ops.push({ op: 'set', path: ['apiKeyEnv'], value: keyEnv });
        }
        if (draftModels.length > 0) {
          ops.push({ op: 'set', path: ['models'], value: draftModels });
        } else if (row.userProfile && 'models' in row.userProfile) {
          ops.push({ op: 'unset', path: ['models'] });
        }
      } else {
        const nextProfile: Record<string, unknown> = {
          ...row.profile,
          displayName: draftDisplayName.trim() || row.displayName,
          ...(draftBaseURL.trim() ? { baseURL: draftBaseURL.trim() } : {}),
          ...(keyEnv ? { apiKeyEnv: keyEnv } : {}),
          ...(row.declared || row.profile.api ? { api: draftApi } : {}),
          models: draftModels,
        };
        if (!draftBaseURL.trim()) delete nextProfile.baseURL;
        ops = [
          {
            op: 'set',
            path: [...(row.settingsPath.length ? row.settingsPath : ['providers', row.provider])],
            value: nextProfile,
          },
        ];
      }

      if (ops.length > 0) {
        const writeRes = await ctx.remote.settings.mutate(
          targetNs,
          ops,
          targetNs === 'llm-pi-ai' ? piAiRevision : undefined,
        );
        if (!writeRes?.ok) {
          throw new Error(writeRes?.error?.message || 'Failed to save provider settings.');
        }
      }
      setDraftApiKey('');
      showToast(t('messages.savedProvider').replace('{name}', draftDisplayName.trim() || row.displayName));
      await loadSnapshot();
    } catch (err) {
      if (newlyCreatedCredential && ctx.remote.credentials?.unset) {
        await ctx.remote.credentials.unset(newlyCreatedCredential).catch(() => undefined);
      }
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

      const updated = new Map(draftModels.map((model, index) => [model, summary.models[index]!]));
      setDraftModels((current) => current.map((model) => updated.get(model) ?? model));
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
        autoOnDiscover ? applyAutoConfigToModel(base, draftApi, readUpstreamModelHint(candidate), false).model : base,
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
      const res = await ctx.remote.settings.mutate(
        deleteRow.settingsNs || 'llm-pi-ai',
        [{ op: 'unset', path: [...(deleteRow.settingsPath.length ? deleteRow.settingsPath : ['providers', deleteRow.provider])] }],
        deleteRow.settingsNs === 'llm-pi-ai' ? piAiRevision : undefined,
      );
      if (!res?.ok) throw new Error(res?.error?.message || 'Delete failed.');
      if (deleteRow.apiKeyEnv === managedRef && ctx.remote.credentials?.unset) {
        await ctx.remote.credentials.unset(managedRef);
      }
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
      piAiRevision,
    );
    if (!res?.ok) {
      throw new Error(res?.error?.message || 'Failed to sync proxy models to DSH.');
    }
    showToast(t('proxy.syncedToast').replace('{name}', label));
    await loadSnapshot();
  };

  const handleAddCustomProvider = async () => {
    const routeId = customRouteId.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
    if (!routeId || !customBaseURL.trim()) {
      showToast(t('add.customRequired'), true);
      return;
    }
    if (rows.some((row) => row.provider === routeId) || PROXY_PROVIDER_IDS.some((id) => id === routeId)) {
      showToast('A provider with this route ID already exists.', true);
      return;
    }
    setAddingProvider(true);
    let newlyCreatedCredential: string | undefined;
    try {
      const keyRef = deriveKeyRef(routeId);
      if (customApiKey.trim() && ctx.remote.credentials?.set) {
        const credRes = await ctx.remote.credentials.set(keyRef, customApiKey.trim());
        if (!credRes?.ok) throw new Error(credRes?.error?.message || 'Failed to save API key.');
        newlyCreatedCredential = keyRef;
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
      if (newlyCreatedCredential && ctx.remote.credentials?.unset) {
        await ctx.remote.credentials.unset(newlyCreatedCredential).catch(() => undefined);
      }
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setAddingProvider(false);
    }
  };

  const activeExpandedRow = configuredRows.find((r) => r.provider === expandedProvider);
  const editingModel = editingModelId === undefined ? undefined : draftModels.find((model) => model.id === editingModelId);
  const closeModelEditor = () => {
    setEditingModelId(undefined);
    window.requestAnimationFrame(() => {
      const trigger = modelEditTrigger.current;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else modelSearchInput.current?.focus({ preventScroll: true });
    });
  };
  const readOnlyModels = activeExpandedRow?.provider === 'deepseek-account' || !activeExpandedRow?.settingsNs
    ? activeExpandedRow?.catalogModels
    : undefined;
  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return (readOnlyModels ?? draftModels).filter((m) => {
      if (!matchesModel(m, q)) return false;
      if (modelFilter === 'thinking' && (!m.reasoningEfforts || Object.keys(m.reasoningEfforts).length === 0)) {
        return false;
      }
      if (modelFilter === 'vision' && !(Array.isArray(m.input) && m.input.includes('image'))) {
        return false;
      }
      return true;
    });
  }, [draftModels, readOnlyModels, modelSearch, modelFilter]);

  const catalogQuery = catalogSearch.trim().toLowerCase();
  const providerMatches = (row: DirectoryRow) => `${row.displayName} ${row.provider}`.toLowerCase().includes(catalogQuery);
  const visibleProviders = catalogQuery ? configuredRows.filter((row) =>
    row.provider === expandedProvider || providerMatches(row) ||
    (row.provider === 'deepseek-account' || !row.settingsNs
      ? row.catalogModels ?? []
      : normalizeModelsArray(row.profile.models)).some((model) => matchesModel(model, catalogQuery))) : configuredRows;
  const updateModelSearch = (value: string) => {
    setModelSearch(value);
    setModelLimit(MODEL_PAGE_SIZE);
  };
  const renderModelSearch = () => (
    <div className="dmh-models-search">
      <Input
        ref={modelSearchInput}
        icon={<IconSearchOutlineRegular size={14} />}
        value={modelSearch}
        aria-label={t('models.searchPlaceholder')}
        placeholder={t('models.searchPlaceholder')}
        onChange={(event) => updateModelSearch(event.target.value)}
      />
    </div>
  );
  const renderMoreModels = () => filteredModels.length > modelLimit ? (
    <Button variant="ghost" size="sm" onClick={() => setModelLimit((limit) => limit + MODEL_PAGE_SIZE)}>
      {t('models.showMore').replace('{remaining}', String(filteredModels.length - modelLimit))}
    </Button>
  ) : null;

  return (
    <div className="dmh-root">
      <div className="dmh-header">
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
            onClick={() => { setEditingModelId(undefined); setTab('proxies'); }}
          >
            {t('tabs.proxies')}
            <span className="dmh-badge dmh-badge--accent">11</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'add'}
            className={`dmh-tab ${tab === 'add' ? 'dmh-tab--active' : ''}`}
            onClick={() => { setEditingModelId(undefined); setTab('add'); }}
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
      <div className="dmh-provider-browser">
        <Input
          icon={<IconSearchOutlineRegular size={16} />}
          aria-label={t('models.catalogSearch')}
          placeholder={t('models.catalogSearch')}
          value={catalogSearch}
          onChange={(event) => setCatalogSearch(event.target.value)}
        />
        <div className="dmh-provider-list">
            {visibleProviders.length === 0 ? <p className="dmh-muted">{t('models.noMatches')}</p> : null}
            {visibleProviders.map((row) => {
              const isOpen = expandedProvider === row.provider;
              const proxyId = findProxyIdByRoute(row.provider);
              const isAccount = row.provider === 'deepseek-account';
              const isReadOnlyProvider = isAccount || !row.settingsNs;
              const isRootNs = row.settingsPath.length === 0 && Boolean(row.settingsNs);
              const toggleProvider = () => openProviderEditor(row, catalogQuery && !providerMatches(row) ? catalogQuery : '');

              return (
                <div
                  key={row.provider}
                  ref={(element) => {
                    if (element) providerElements.current.set(row.provider, element);
                    else providerElements.current.delete(row.provider);
                  }}
                  className={`dmh-card${isOpen ? ' dmh-card--open' : ''}${dragProvider === row.provider ? ' dmh-card--dragging' : ''}${dragOverProvider === row.provider ? ' dmh-card--drop-target' : ''}`}
                  onDragOver={(event) => {
                    if (dragProvider && dragProvider !== row.provider) {
                      event.preventDefault();
                      setDragOverProvider(row.provider);
                    }
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                      setDragOverProvider((current) => current === row.provider ? undefined : current);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOverProvider(undefined);
                    if (!dragProvider || dragProvider === row.provider) return;
                    const next = [...configuredRows];
                    const from = next.findIndex((item) => item.provider === dragProvider);
                    const to = next.findIndex((item) => item.provider === row.provider);
                    if (from < 0 || to < 0) return;
                    previousProviderTops.current = new Map(
                      [...providerElements.current].map(([id, element]) => [id, element.getBoundingClientRect().top]),
                    );
                    const [moved] = next.splice(from, 1);
                    next.splice(to, 0, moved!);
                    setProviderOrder(next.map((item) => item.provider));
                    setDragProvider(undefined);
                  }}
                >
                  <div
                    className="dmh-card-head"
                    draggable={!catalogQuery}
                    onDragStart={(event) => {
                      setDragProvider(row.provider);
                      setDragOverProvider(undefined);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', row.provider);
                    }}
                    onDragEnd={() => {
                      setDragProvider(undefined);
                      setDragOverProvider(undefined);
                    }}
                    onClick={toggleProvider}
                  >
                    <div className="dmh-card-head-left">
                      {proxyId ? <ProxyLogo id={proxyId} size={18} /> : null}
                      <span className="dmh-card-name">{row.displayName}</span>
                    </div>

                    <div className="dmh-card-actions" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="sm" aria-expanded={isOpen} onClick={toggleProvider}>
                        {t('models.section')}
                        <span className={`dmh-provider-chevron${isOpen ? ' dmh-provider-chevron--open' : ''}`}>
                          <IconChevronDownOutlineRegular size={14} />
                        </span>
                      </Button>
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
                      <p className="dmh-row-error">{row.error}</p>
                    </div>
                  ) : null}

                  {isOpen && isReadOnlyProvider ? (
                    <div className="dmh-card-body dmh-provider-panel">
                      <div className="dmh-models-toolbar">{renderModelSearch()}</div>
                      {row.catalogModels && row.catalogModels.length > 0 ? (
                        <div className="dmh-models-scroll">
                          {filteredModels.length === 0 ? <p className="dmh-muted dmh-model-empty">{t('models.noMatches')}</p> : null}
                          {filteredModels.slice(0, modelLimit).map((m) => (
                            <div key={m.id} className="dmh-model-row">
                              <div className="dmh-model-row-main">
                                <div className="dmh-model-id-col">
                                  <span className="dmh-model-name">{m.name || m.id}</span>
                                  <span className="dmh-model-id">{m.id}</span>
                                </div>
                                <div className="dmh-model-chips">
                                  {m.contextWindow ? (
                                    <span className="dmh-badge">{formatTokenCapacity(m.contextWindow)}</span>
                                  ) : null}
                                  {m.input?.includes('image') ? (
                                    <span className="dmh-badge dmh-badge--ok">{t('models.visionOn')}</span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          ))}
                          {renderMoreModels()}
                        </div>
                      ) : (
                        <p className="dmh-muted" style={{ margin: 0 }}>{t('models.emptyHint')}</p>
                      )}
                    </div>
                  ) : null}

                  {isOpen && !isReadOnlyProvider ? (
                    <div className="dmh-card-body dmh-provider-panel">
                      {providerSection === 'models' && editingModel ? (
                        <ModelEditor
                          key={editingModel.id}
                          model={editingModel}
                          providerName={row.displayName}
                          protocol={draftApi}
                          disabled={!writable}
                          otherIds={draftModels.map((model) => model.id)}
                          t={t}
                          onClose={closeModelEditor}
                          onApply={(updated) => {
                            setDraftModels((current) => current.map((model) => model.id === editingModel.id ? updated : model));
                            closeModelEditor();
                          }}
                        />
                      ) : null}
                      <div className="dmh-provider-overview" hidden={Boolean(editingModel)}>
                      <div className="dmh-provider-sections">
                        <Button variant={providerSection === 'models' ? 'outline' : 'ghost'} size="sm" aria-pressed={providerSection === 'models'} onClick={() => setProviderSection('models')}>
                          {t('models.section')}
                        </Button>
                        <Button variant={providerSection === 'connection' ? 'outline' : 'ghost'} size="sm" aria-pressed={providerSection === 'connection'} onClick={() => setProviderSection('connection')}>
                          {t('models.connection')}
                        </Button>
                      </div>
                      {providerSection === 'connection' ? <div className="dmh-form-grid">
                        {!isRootNs ? (
                          <label className="dmh-field">
                            <span className="dmh-label">{t('form.displayName')}</span>
                            <Input
                              value={draftDisplayName}
                              disabled={!writable}
                              onChange={(e) => setDraftDisplayName(e.target.value)}
                            />
                          </label>
                        ) : null}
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
                        {!isRootNs && (row.declared || row.profile.api) ? (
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
                      </div> : null}

                      {providerSection === 'models' ? <>
                      <div className="dmh-models-toolbar">
                        {renderModelSearch()}

                        <div className="dmh-filter-pills">
                          {(['all', 'thinking', 'vision'] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              className={`dmh-chip ${modelFilter === f ? 'dmh-chip--on' : ''}`}
                              aria-pressed={modelFilter === f}
                              onClick={() => { setModelFilter(f); setModelLimit(MODEL_PAGE_SIZE); }}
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
                            <IconSettingsOutlineRegular size={14} />
                            {t('models.autoAll')}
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
                      <div className="dmh-models-scroll dmh-model-table">
                        {filteredModels.length === 0 ? (
                          <div className="dmh-muted dmh-model-empty">
                            {draftModels.length === 0 ? t('models.emptyHint') : t('models.noMatches')}
                          </div>
                        ) : (
                          filteredModels.slice(0, modelLimit).map((model) => {
                            return (
                              <ModelRowCompact
                                key={model.id}
                                model={model}
                                disabled={!writable}
                                t={t}
                                onEdit={(trigger) => {
                                  modelEditTrigger.current = trigger;
                                  setEditingModelId(model.id);
                                }}
                                onRemove={() => {
                                  setDraftModels((prev) => prev.filter((item) => item.id !== model.id));
                                }}
                              />
                            );
                          })
                        )}
                        {renderMoreModels()}
                      </div>

                      <div className="dmh-row-between">
                        <div className="dmh-card-actions dmh-model-add">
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
                      </div>
                      </> : null}
                      <div className="dmh-provider-save">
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

      {/* TAB 3: CUSTOM ROUTE */}
      {tab === 'add' ? (
        <div className="dmh-provider-list">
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
                  <select className="dmh-select" value={customProtocol} disabled={!writable}
                    onChange={(event) => setCustomProtocol(event.target.value as DshWireProtocol)}>
                    {SUPPORTED_PROTOCOLS.map((protocol) => <option key={protocol.id} value={protocol.id}>{protocol.label}</option>)}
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
                        label={c.name || c.id}
                      />
                      <span className="dmh-model-id">{c.id}</span>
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
        tone="warning"
        footer={
          <>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteRow(undefined)}>
              {t('actions.cancel')}
            </Button>
            <Button variant="outline" className="dmh-danger-button" disabled={deleting} onClick={() => void handleDeleteProvider()}>
              {deleting ? t('actions.deleting') : t('actions.remove')}
            </Button>
          </>
        }
      />
    </div>
  );
}
