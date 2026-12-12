import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Checkbox,
  IconCheckCircleOutlineRegular,
  IconChevronDownOutlineRegular,
  IconPlusOutlineRegular,
  IconSearchOutlineRegular,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
  IconWarningOutlineRegular,
  Input,
  Modal,
  Pill,
  SegmentedControl,
  Switch,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives';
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
import { ModelEditorModal, ModelRowCompact } from './ModelRowCompact.js';
import { OptionMenu, type OptionMenuOption } from './OptionMenu.js';
import { ProxyHubPanel } from './ProxyHubPanel.js';
import { ProxyLogo } from './proxy-logos.js';
import { loadModelCatalog } from './model-catalog.js';
import { rpc } from './rpc.js';

type ActiveTab = 'configured' | 'proxies' | 'add';
type ProviderSubTab = 'models' | 'connection';
type ModelFilter = 'all' | 'thinking' | 'vision';

const MODEL_PAGE_SIZE = 40;
const VALID_CRED_REF_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_DESCRIBE_REFS = 64;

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

interface DiscoveredCandidate {
  readonly id: string;
  readonly name?: string;
  readonly contextWindow?: number;
  readonly maxTokens?: number;
  readonly inputModalities?: readonly string[];
}

const SUPPORTED_PROTOCOLS: readonly OptionMenuOption<DshWireProtocol>[] = [
  { value: 'openai-completions', label: 'OpenAI Chat Completions', hint: '/v1/chat/completions' },
  { value: 'openai-responses', label: 'OpenAI Responses', hint: '/v1/responses' },
  { value: 'anthropic-messages', label: 'Anthropic Messages', hint: '/v1/messages' },
  { value: 'google-generative-ai', label: 'Google Gemini', hint: 'Generative Language API' },
];

function shortProtocolLabel(api?: string): string | undefined {
  switch (api) {
    case 'openai-completions':
      return 'OpenAI';
    case 'openai-responses':
      return 'Responses';
    case 'anthropic-messages':
      return 'Anthropic';
    case 'google-generative-ai':
      return 'Gemini';
    default:
      return undefined;
  }
}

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
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && typeof (item as any).id === 'string'),
    )
    .map((item) => ({ ...item, id: String(item.id) }) as ModelDraft);
}

function providerMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return 'M';
  const words = clean.split(/[\s\-_/]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export interface ModelsHubSectionProps {
  readonly ctx?: any;
  readonly t?: (key: string) => string;
  readonly renderSlot?: (
    slotName: string,
    ownerProps: Record<string, unknown>,
    opts?: Record<string, unknown>,
  ) => React.ReactNode;
}

export function ModelsHubSection({ ctx, t: translate, renderSlot }: ModelsHubSectionProps) {
  const t = translate ?? ((k: string) => k);
  const topTabsId = useId();
  const providerSubTabId = useId();

  const [tab, setTab] = useState<ActiveTab>('configured');
  const [loading, setLoading] = useState(true);
  const [writable, setWritable] = useState(true);
  const [rows, setRows] = useState<DirectoryRow[]>([]);
  const [piAiRevision, setPiAiRevision] = useState<number | undefined>();
  const [toast, setToast] = useState<{ text: string; isError: boolean } | undefined>();

  // Expanded provider inline editing state
  const [expandedProvider, setExpandedProvider] = useState<string | undefined>();
  const [providerSection, setProviderSection] = useState<ProviderSubTab>('models');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [draftModels, setDraftModels] = useState<ModelDraft[]>([]);
  const [editingModelId, setEditingModelId] = useState<string | undefined>();
  const [draftBaseURL, setDraftBaseURL] = useState('');
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftApi, setDraftApi] = useState<DshWireProtocol>('openai-completions');
  const [draftApiKey, setDraftApiKey] = useState('');
  const [savingProvider, setSavingProvider] = useState(false);

  // Compact list filters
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

  // Drag-and-drop manual ordering
  const [providerOrder, setProviderOrder] = useState<string[]>(() => {
    try {
      const stored =
        typeof window === 'undefined'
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
        ctx.remote.llm?.listProviders
          ? ctx.remote.llm.listProviders()
          : Promise.resolve({ ok: true, value: [] }),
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
        const key =
          typeof ns?.ns === 'string' && ns.ns
            ? ns.ns
            : typeof ns?.namespace === 'string'
              ? ns.namespace
              : '';
        if (key) namespaces.set(key, ns);
      }
      const piAiNs = namespaces.get('llm-pi-ai');
      setPiAiRevision(typeof piAiNs?.revision === 'number' ? piAiNs.revision : undefined);

      // Map active catalog models per provider group (used for deepseek-account and inherited defaults)
      const catalogGroups: any[] =
        catalogRes?.ok && Array.isArray(catalogRes.value?.groups) ? catalogRes.value.groups : [];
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
              ? {
                  input: m.inputModalities.filter(
                    (x: unknown): x is 'text' | 'image' => x === 'text' || x === 'image',
                  ),
                }
              : {}),
          }));
        catalogModelsByProvider.set(group.id, list);
      }

      const activeSet = new Set(registered.map((p: any) => p.id));
      const declaredSet = new Set(directory.map((d: any) => d.provider));
      const combinedEntries: any[] = [...directory];

      // Ensure any provider present under llm-pi-ai.providers (e.g. magpie, custom routes) is never omitted
      const piAiProvidersSources = [
        piAiNs?.value?.providers,
        piAiNs?.resolved?.providers,
        piAiNs?.user?.providers,
      ];
      for (const source of piAiProvidersSources) {
        if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
        for (const [providerId, rawProfile] of Object.entries(source as Record<string, any>)) {
          if (!providerId || declaredSet.has(providerId)) continue;
          declaredSet.add(providerId);
          combinedEntries.push({
            provider: providerId,
            displayName:
              (rawProfile && typeof rawProfile.displayName === 'string' && rawProfile.displayName) ||
              providerId,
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
        const pathSegs: readonly string[] = Array.isArray(entry.settingsPath)
          ? entry.settingsPath
          : [];
        const nsValue = ns?.value ?? ns?.resolved;
        const resolved = ns
          ? pathSegs.length > 0
            ? getNestedValue(nsValue, pathSegs)
            : nsValue
          : undefined;
        const user = ns
          ? pathSegs.length > 0
            ? getNestedValue(ns?.user, pathSegs)
            : ns?.user
          : undefined;
        const base = ns
          ? pathSegs.length > 0
            ? getNestedValue(ns?.base, pathSegs)
            : ns?.base
          : undefined;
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
                credMap.set(item.ref, {
                  configured: item.configured === true,
                  writable: item.writable === true,
                });
              }
            }
          } else if (typeof credRes.value === 'object') {
            for (const [ref, item] of Object.entries(credRes.value as Record<string, any>)) {
              if (item && typeof item === 'object') {
                credMap.set(ref, {
                  configured: item.configured === true,
                  writable: item.writable === true,
                });
              }
            }
          }
        }
      }

      const builtRows: DirectoryRow[] = [];
      for (const entry of combinedEntries) {
        const info = rawProfiles.get(entry.provider);
        const pathSegs: readonly string[] = Array.isArray(entry.settingsPath)
          ? entry.settingsPath
          : [];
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
    setDraftApi((row.profile.api as DshWireProtocol) || 'openai-completions');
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
          ? {
              input: candidate.inputModalities.filter(
                (x): x is 'text' | 'image' => x === 'text' || x === 'image',
              ),
            }
          : {}),
      };
      nextList.push(
        autoOnDiscover
          ? applyAutoConfigToModel(base, draftApi, readUpstreamModelHint(candidate), false).model
          : base,
      );
    }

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
        [
          {
            op: 'unset',
            path: [
              ...(deleteRow.settingsPath.length
                ? deleteRow.settingsPath
                : ['providers', deleteRow.provider]),
            ],
          },
        ],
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

  const handleSyncProxyRoute = async (
    routeId: string,
    profile: Record<string, unknown>,
    label: string,
  ) => {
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
    if (
      rows.some((row) => row.provider === routeId) ||
      PROXY_PROVIDER_IDS.some((id) => id === routeId)
    ) {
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
  const editingModel =
    editingModelId === undefined
      ? undefined
      : draftModels.find((model) => model.id === editingModelId);

  const readOnlyModels =
    activeExpandedRow?.provider === 'deepseek-account' || !activeExpandedRow?.settingsNs
      ? activeExpandedRow?.catalogModels
      : undefined;

  const isExpandedDirty = useMemo(() => {
    if (!activeExpandedRow || activeExpandedRow.provider === 'deepseek-account' || !activeExpandedRow.settingsNs) {
      return false;
    }
    const savedName = activeExpandedRow.profile.displayName ?? activeExpandedRow.displayName ?? activeExpandedRow.provider;
    const savedBase = activeExpandedRow.profile.baseURL ?? activeExpandedRow.defaultBaseURL ?? '';
    const savedApi = (activeExpandedRow.profile.api as string) || 'openai-completions';
    const savedModels = normalizeModelsArray(activeExpandedRow.profile.models);
    if (draftApiKey.trim().length > 0) return true;
    if (draftDisplayName !== savedName) return true;
    if (draftBaseURL !== savedBase) return true;
    if (draftApi !== savedApi) return true;
    return JSON.stringify(draftModels) !== JSON.stringify(savedModels);
  }, [activeExpandedRow, draftApi, draftApiKey, draftBaseURL, draftDisplayName, draftModels]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return (readOnlyModels ?? draftModels).filter((m) => {
      if (!matchesModel(m, q)) return false;
      if (
        modelFilter === 'thinking' &&
        (!m.reasoningEfforts || Object.keys(m.reasoningEfforts).length === 0)
      ) {
        return false;
      }
      if (modelFilter === 'vision' && !(Array.isArray(m.input) && m.input.includes('image'))) {
        return false;
      }
      return true;
    });
  }, [draftModels, readOnlyModels, modelSearch, modelFilter]);

  const catalogQuery = catalogSearch.trim().toLowerCase();
  const providerMatches = (row: DirectoryRow) =>
    `${row.displayName} ${row.provider}`.toLowerCase().includes(catalogQuery);
  const visibleProviders = catalogQuery
    ? configuredRows.filter(
        (row) =>
          row.provider === expandedProvider ||
          providerMatches(row) ||
          (row.provider === 'deepseek-account' || !row.settingsNs
            ? row.catalogModels ?? []
            : normalizeModelsArray(row.profile.models)
          ).some((model) => matchesModel(model, catalogQuery)),
      )
    : configuredRows;

  const updateModelSearch = (value: string) => {
    setModelSearch(value);
    setModelLimit(MODEL_PAGE_SIZE);
  };

  const quickAddModel = () => {
    const id = newModelId.trim();
    if (!id) return;
    if (!draftModels.some((m) => m.id === id)) {
      const auto = applyAutoConfigToModel({ id }, draftApi, undefined, false).model;
      setDraftModels((prev) => [auto, ...prev]);
    }
    setNewModelId('');
  };

  const toggleRowVision = (modelId: string) => {
    if (!writable) return;
    setDraftModels((prev) =>
      prev.map((m) => {
        if (m.id !== modelId) return m;
        const hasImage = Boolean(m.input?.includes('image'));
        return { ...m, input: hasImage ? ['text'] : ['text', 'image'] };
      }),
    );
  };

  return (
    <div className="dmh-root">
      {/* Top Navigation Row */}
      <div className="dmh-top">
        <SegmentedControl<ActiveTab>
          id={topTabsId}
          label={t('settings.title')}
          value={tab}
          onChange={(next) => {
            setEditingModelId(undefined);
            setTab(next);
          }}
          options={[
            {
              value: 'configured',
              label: `${t('tabs.configured')} (${configuredRows.length})`,
            },
            {
              value: 'proxies',
              label: `${t('tabs.proxies')} (${PROXY_PROVIDER_IDS.length})`,
            },
            {
              value: 'add',
              label: t('tabs.add'),
            },
          ]}
        />
      </div>

      {/* Inline Feedback Alerts */}
      {toast ? (
        <div
          role="status"
          className={`dmh-alert ${toast.isError ? 'dmh-alert--error' : 'dmh-alert--success'}`}
        >
          {toast.isError ? (
            <IconWarningOutlineRegular size={16} aria-hidden="true" />
          ) : (
            <IconCheckCircleOutlineRegular size={16} aria-hidden="true" />
          )}
          <span className="dmh-alert-text">{toast.text}</span>
          <Button variant="ghost" size="sm" onClick={() => setToast(undefined)}>
            {t('actions.close')}
          </Button>
        </div>
      ) : null}

      {!writable ? (
        <div className="dmh-alert dmh-alert--warn" role="status">
          <IconWarningOutlineRegular size={16} aria-hidden="true" />
          <span>{t('messages.readOnly')}</span>
        </div>
      ) : null}

      {/* TAB 1: CONFIGURED PROVIDERS */}
      {tab === 'configured' ? (
        <div className="dmh-tab-body">
          {loading ? (
            <div className="dmh-empty" role="status">
              {t('messages.loading')}
            </div>
          ) : configuredRows.length === 0 ? (
            <div className="dmh-empty-box">
              <p className="dmh-muted">{t('messages.noProviders')}</p>
              <div className="dmh-actions-row">
                <Button variant="primary" size="sm" onClick={() => setTab('proxies')}>
                  {t('tabs.proxies')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setTab('add')}>
                  {t('tabs.add')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="dmh-stack">
              <Input
                type="search"
                icon={<IconSearchOutlineRegular size={16} />}
                aria-label={t('models.catalogSearch')}
                placeholder={t('models.catalogSearch')}
                value={catalogSearch}
                onChange={(event) => setCatalogSearch(event.target.value)}
              />

              <div className="dmh-list">
                {visibleProviders.length === 0 ? (
                  <div className="dmh-empty">{t('models.noMatches')}</div>
                ) : null}

                {visibleProviders.map((row) => {
                  const isOpen = expandedProvider === row.provider;
                  const proxyId = findProxyIdByRoute(row.provider);
                  const isAccount = row.provider === 'deepseek-account';
                  const isReadOnlyProvider = isAccount || !row.settingsNs;
                  const isRootNs = row.settingsPath.length === 0 && Boolean(row.settingsNs);
                  const rowModels = isReadOnlyProvider
                    ? row.catalogModels ?? []
                    : isOpen
                      ? draftModels
                      : normalizeModelsArray(row.profile.models);
                  const protocolTag = shortProtocolLabel(row.profile.api);
                  const toggleProvider = () =>
                    openProviderEditor(row, catalogQuery && !providerMatches(row) ? catalogQuery : '');

                  return (
                    <div
                      key={row.provider}
                      ref={(element) => {
                        if (element) providerElements.current.set(row.provider, element);
                        else providerElements.current.delete(row.provider);
                      }}
                      className={`dmh-provider-item${isOpen ? ' dmh-provider-item--open' : ''}${
                        dragProvider === row.provider ? ' dmh-provider-item--dragging' : ''
                      }${dragOverProvider === row.provider ? ' dmh-provider-item--drop-target' : ''}`}
                      onDragOver={(event) => {
                        if (dragProvider && dragProvider !== row.provider) {
                          event.preventDefault();
                          setDragOverProvider(row.provider);
                        }
                      }}
                      onDragLeave={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                          setDragOverProvider((cur) => (cur === row.provider ? undefined : cur));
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
                          [...providerElements.current].map(([id, el]) => [
                            id,
                            el.getBoundingClientRect().top,
                          ]),
                        );
                        const [moved] = next.splice(from, 1);
                        next.splice(to, 0, moved!);
                        setProviderOrder(next.map((item) => item.provider));
                        setDragProvider(undefined);
                      }}
                    >
                      <div
                        className="dmh-provider-head"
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
                        <div className="dmh-provider-identity">
                          <div className="dmh-avatar">
                            {proxyId ? (
                              <ProxyLogo id={proxyId} size={18} />
                            ) : (
                              <span className="dmh-avatar-monogram">
                                {providerMonogram(row.displayName)}
                              </span>
                            )}
                          </div>
                          <div className="dmh-row-copy">
                            <div className="dmh-row-title-line">
                              <span className="dmh-row-title">{row.displayName}</span>
                              <Tag tone="quiet">
                                {rowModels.length > 0
                                  ? t('badges.modelCount').replace('{count}', String(rowModels.length))
                                  : t('models.defaultCatalog')}
                              </Tag>
                              {proxyId ? (
                                <Tag tone="info">{t('badges.proxy')}</Tag>
                              ) : protocolTag ? (
                                <Tag tone="outline">{protocolTag}</Tag>
                              ) : null}
                              {!isReadOnlyProvider && !proxyId && !row.keyConfigured ? (
                                <Tag tone="warning">{t('form.keyMissing')}</Tag>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div
                          className="dmh-actions-row"
                          onClick={(event) => event.stopPropagation()}
                        >
                          {row.removable && writable ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="dmh-icon-btn dmh-icon-btn--danger"
                              aria-label={t('actions.remove')}
                              title={t('actions.remove')}
                              icon={<IconTrashOutlineRegular size={14} />}
                              onClick={() => setDeleteRow(row)}
                            />
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="dmh-icon-btn"
                            aria-expanded={isOpen}
                            aria-label={isOpen ? t('actions.collapse') : t('actions.manage')}
                            onClick={toggleProvider}
                          >
                            <span className={`dmh-chevron${isOpen ? ' dmh-chevron--open' : ''}`}>
                              <IconChevronDownOutlineRegular size={15} />
                            </span>
                          </Button>
                        </div>
                      </div>

                      {row.error ? (
                        <div className="dmh-inline-error-wrap">
                          <span className="dmh-field-error">{row.error}</span>
                        </div>
                      ) : null}

                      {/* Read-only provider expansion (e.g. deepseek-account) */}
                      {isOpen && isReadOnlyProvider ? (
                        <div className="dmh-provider-drawer">
                          <Input
                            type="search"
                            icon={<IconSearchOutlineRegular size={15} />}
                            value={modelSearch}
                            aria-label={t('models.searchPlaceholder')}
                            placeholder={t('models.searchPlaceholder')}
                            onChange={(event) => updateModelSearch(event.target.value)}
                          />
                          {row.catalogModels && row.catalogModels.length > 0 ? (
                            <div className="dmh-model-list">
                              {filteredModels.length === 0 ? (
                                <div className="dmh-empty">{t('models.noMatches')}</div>
                              ) : null}
                              {filteredModels.slice(0, modelLimit).map((m) => (
                                <div key={m.id} className="dmh-model-row dmh-model-row--readonly">
                                  <div className="dmh-model-main">
                                    <span className="dmh-model-title-line">
                                      <span className="dmh-model-name">{m.name || m.id}</span>
                                      {m.contextWindow ? (
                                        <Tag tone="quiet">
                                          {formatTokenCapacity(m.contextWindow)}
                                        </Tag>
                                      ) : null}
                                    </span>
                                    {m.name && m.name !== m.id ? (
                                      <span className="dmh-model-id">{m.id}</span>
                                    ) : null}
                                  </div>
                                  {m.input?.includes('image') ? (
                                    <Tag tone="success">{t('models.visionOn')}</Tag>
                                  ) : null}
                                </div>
                              ))}
                              {filteredModels.length > modelLimit ? (
                                <div className="dmh-load-more">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setModelLimit((limit) => limit + MODEL_PAGE_SIZE)}
                                  >
                                    {t('models.showMore').replace(
                                      '{remaining}',
                                      String(filteredModels.length - modelLimit),
                                    )}
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <p className="dmh-muted">{t('models.emptyHint')}</p>
                          )}
                        </div>
                      ) : null}

                      {/* Editable provider expansion */}
                      {isOpen && !isReadOnlyProvider ? (
                        <div className="dmh-provider-drawer">
                          <div className="dmh-drawer-bar">
                            <SegmentedControl<ProviderSubTab>
                              id={`${providerSubTabId}-${row.provider}`}
                              label={row.displayName}
                              value={providerSection}
                              onChange={setProviderSection}
                              options={[
                                {
                                  value: 'models',
                                  label: `${t('models.section')} (${draftModels.length})`,
                                },
                                {
                                  value: 'connection',
                                  label: t('models.connection'),
                                },
                              ]}
                            />
                            {providerSection === 'models' ? (
                              <div className="dmh-actions-row">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={!writable || draftModels.length === 0}
                                  icon={<IconSettingsOutlineRegular size={14} />}
                                  onClick={() => void handleBatchAutoConfigure()}
                                >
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
                            ) : null}
                          </div>

                          {providerSection === 'connection' ? (
                            <div className="dmh-form-grid">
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
                                <div className="dmh-field">
                                  <span className="dmh-label">{t('form.protocol')}</span>
                                  <OptionMenu<DshWireProtocol>
                                    ariaLabel={t('form.protocol')}
                                    value={draftApi}
                                    options={SUPPORTED_PROTOCOLS}
                                    disabled={!writable}
                                    onChange={setDraftApi}
                                  />
                                </div>
                              ) : null}
                            </div>
                          ) : null}

                          {providerSection === 'models' ? (
                            <>
                              <div className="dmh-toolbar">
                                <Input
                                  type="search"
                                  className="dmh-grow"
                                  icon={<IconSearchOutlineRegular size={15} />}
                                  value={modelSearch}
                                  aria-label={t('models.searchPlaceholder')}
                                  placeholder={t('models.searchPlaceholder')}
                                  onChange={(event) => updateModelSearch(event.target.value)}
                                />
                                <div className="dmh-pill-row">
                                  {(['all', 'thinking', 'vision'] as const).map((f) => (
                                    <Pill
                                      key={f}
                                      active={modelFilter === f}
                                      aria-pressed={modelFilter === f}
                                      onClick={() => {
                                        setModelFilter(f);
                                        setModelLimit(MODEL_PAGE_SIZE);
                                      }}
                                    >
                                      {t(`models.filter.${f}`)}
                                    </Pill>
                                  ))}
                                </div>
                              </div>

                              <div className="dmh-model-list">
                                {filteredModels.length === 0 ? (
                                  <div className="dmh-empty">
                                    {draftModels.length === 0
                                      ? t('models.emptyHint')
                                      : t('models.noMatches')}
                                  </div>
                                ) : (
                                  filteredModels.slice(0, modelLimit).map((model) => (
                                    <ModelRowCompact
                                      key={model.id}
                                      model={model}
                                      disabled={!writable}
                                      t={t}
                                      onToggleVision={() => toggleRowVision(model.id)}
                                      onEdit={() => setEditingModelId(model.id)}
                                      onRemove={() =>
                                        setDraftModels((prev) =>
                                          prev.filter((item) => item.id !== model.id),
                                        )
                                      }
                                    />
                                  ))
                                )}
                                {filteredModels.length > modelLimit ? (
                                  <div className="dmh-load-more">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() =>
                                        setModelLimit((limit) => limit + MODEL_PAGE_SIZE)
                                      }
                                    >
                                      {t('models.showMore').replace(
                                        '{remaining}',
                                        String(filteredModels.length - modelLimit),
                                      )}
                                    </Button>
                                  </div>
                                ) : null}
                              </div>

                              <div className="dmh-inline-form">
                                <Input
                                  className="dmh-grow"
                                  value={newModelId}
                                  placeholder={t('models.quickAddPlaceholder')}
                                  disabled={!writable}
                                  onChange={(e) => setNewModelId(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && newModelId.trim()) {
                                      quickAddModel();
                                    }
                                  }}
                                />
                                <Button
                                  variant="outline"
                                  size="md"
                                  disabled={!writable || !newModelId.trim()}
                                  icon={<IconPlusOutlineRegular size={14} />}
                                  onClick={quickAddModel}
                                >
                                  {t('models.addOne')}
                                </Button>
                              </div>
                            </>
                          ) : null}

                          <div className="dmh-drawer-footer">
                            <span className="dmh-dirty-hint">
                              {isExpandedDirty ? t('models.unsaved') : ''}
                            </span>
                            <div className="dmh-actions-row">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setExpandedProvider(undefined)}
                              >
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
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: 11 MAGPIE REVERSE PROXIES */}
      {tab === 'proxies' ? (
        <div className="dmh-tab-body">
          <ProxyHubPanel
            ctx={ctx}
            t={t}
            writable={writable}
            onSyncRoute={handleSyncProxyRoute}
            onToast={showToast}
          />
        </div>
      ) : null}

      {/* TAB 3: ADD CUSTOM COMPATIBLE PROVIDER */}
      {tab === 'add' ? (
        <div className="dmh-tab-body">
          <div className="dmh-add-card">
            <div className="dmh-section-head">
              <span className="dmh-section-label">{t('add.customTab')}</span>
              <Button variant="ghost" size="sm" onClick={() => setTab('proxies')}>
                {t('add.goProxiesHint')}
              </Button>
            </div>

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
              <label className="dmh-field dmh-field--full">
                <span className="dmh-label">{t('form.baseURL')}</span>
                <Input
                  value={customBaseURL}
                  placeholder="https://api.example.com/v1"
                  disabled={!writable}
                  onChange={(e) => setCustomBaseURL(e.target.value)}
                />
              </label>
              <div className="dmh-field">
                <span className="dmh-label">{t('form.protocol')}</span>
                <OptionMenu<DshWireProtocol>
                  ariaLabel={t('form.protocol')}
                  value={customProtocol}
                  options={SUPPORTED_PROTOCOLS}
                  disabled={!writable}
                  onChange={setCustomProtocol}
                />
              </div>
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

            <div className="dmh-drawer-footer">
              <span />
              <Button
                variant="primary"
                size="md"
                disabled={!writable || addingProvider}
                onClick={() => void handleAddCustomProvider()}
              >
                {addingProvider ? t('actions.saving') : t('add.createCustom')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {renderSlot ? renderSlot('settings.models.footer', {}) : null}

      {/* Single Model Editor Modal */}
      <ModelEditorModal
        open={Boolean(editingModel && activeExpandedRow)}
        model={editingModel}
        providerName={activeExpandedRow?.displayName ?? ''}
        protocol={draftApi}
        disabled={!writable}
        otherIds={draftModels.map((model) => model.id)}
        t={t}
        onClose={() => setEditingModelId(undefined)}
        onApply={(updated) => {
          setDraftModels((current) =>
            current.map((model) => (model.id === editingModelId ? updated : model)),
          );
          setEditingModelId(undefined);
        }}
      />

      {/* Online Model Discovery Picker Modal */}
      <Modal
        open={discoverOpen}
        onClose={() => setDiscoverOpen(false)}
        title={`${t('models.discoverTitle')}${activeExpandedRow ? ` · ${activeExpandedRow.displayName}` : ''}`}
        closeLabel={t('actions.close')}
        footer={
          <div className="dmh-modal-footer-row">
            <label className="dmh-switch-inline">
              <Switch
                checked={autoOnDiscover}
                label={t('models.autoOnImport')}
                onChange={setAutoOnDiscover}
              />
              <span>{t('models.autoOnImport')}</span>
            </label>
            <div className="dmh-actions-row">
              <Button variant="ghost" onClick={() => setDiscoverOpen(false)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={discoverSelected.size === 0}
                onClick={handleConfirmDiscover}
              >
                {t('models.applySelected').replace('{count}', String(discoverSelected.size))}
              </Button>
            </div>
          </div>
        }
      >
        <div className="dmh-stack">
          <div className="dmh-toolbar">
            <Input
              className="dmh-grow"
              icon={<IconSearchOutlineRegular size={15} />}
              value={discoverSearch}
              placeholder={t('models.searchPlaceholder')}
              onChange={(e) => setDiscoverSearch(e.target.value)}
            />
            <div className="dmh-actions-row">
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
          </div>

          {discoverBusy ? (
            <div className="dmh-empty">{t('proxy.discovering')}</div>
          ) : (
            <div className="dmh-picker-scroll">
              {discoverList
                .filter((m) => {
                  const q = discoverSearch.trim().toLowerCase();
                  return (
                    !q ||
                    m.id.toLowerCase().includes(q) ||
                    (m.name || '').toLowerCase().includes(q)
                  );
                })
                .map((c) => {
                  const preview = autoOnDiscover
                    ? applyAutoConfigToModel({ id: c.id }, draftApi, c, false).model
                    : { id: c.id };
                  const efforts = preview.reasoningEfforts
                    ? Object.keys(preview.reasoningEfforts).filter((k) => k !== 'off')
                    : [];
                  return (
                    <div key={c.id} className="dmh-picker-row">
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
                      />
                      <div className="dmh-picker-copy">
                        <span className="dmh-model-name">{c.name || c.id}</span>
                        {c.name && c.name !== c.id ? (
                          <span className="dmh-model-id">{c.id}</span>
                        ) : null}
                      </div>
                      <div className="dmh-picker-tags">
                        {preview.contextWindow ? (
                          <Tag tone="quiet">{formatTokenCapacity(preview.contextWindow)}</Tag>
                        ) : null}
                        {preview.input?.includes('image') ? (
                          <Tag tone="success">{t('models.visionOn')}</Tag>
                        ) : null}
                        {efforts.length > 0 ? (
                          <Tag tone="outline">{efforts.join('·')}</Tag>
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
          <div className="dmh-actions-row">
            <Button variant="ghost" disabled={deleting} onClick={() => setDeleteRow(undefined)}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant="outline"
              className="dmh-danger-btn"
              disabled={deleting}
              onClick={() => void handleDeleteProvider()}
            >
              {deleting ? t('actions.deleting') : t('actions.remove')}
            </Button>
          </div>
        }
      />
    </div>
  );
}
