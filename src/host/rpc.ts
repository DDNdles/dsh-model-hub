import { Remote, RemoteError, TypertRemoteService, type RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol';
import {
  PROXY_PROVIDER_IDS,
  type DshWireProtocol,
  type HubPreferences,
  type ModelDraft,
  type ProxyProviderId,
} from '../core/types.js';
import type { ModelHubService } from './service.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'modelHub/unauthorized': Record<string, unknown>;
    'modelHub/invalid': Record<string, unknown>;
    'modelHub/error': Record<string, unknown>;
  }
}

type Payload = Record<string, unknown>;

const VALID_PROXY_IDS = new Set<string>(PROXY_PROVIDER_IDS);
const MUTATING_ENDPOINTS = new Set([
  'importLocal',
  'importAllLocal',
  'saveApiKey',
  'signOut',
  'selectAccount',
  'startAuth',
  'submitAuthCode',
  'cancelAuth',
  'openUrl',
  'updatePreferences',
]);

function assertAuthorized(endpoint: string, peer: any): void {
  if (!MUTATING_ENDPOINTS.has(endpoint)) return;
  if (!peer) return;
  const principalKind = peer?.principal?.kind;
  const interactions = peer?.interactions;
  if (principalKind !== undefined && principalKind !== 'owner') {
    throw new RemoteError(
      'modelHub/unauthorized' as RemoteErrorCode,
      'Only the session owner may modify Model Hub credentials or proxy settings.',
      { endpoint },
    );
  }
  if (interactions !== undefined && interactions !== 'answer') {
    throw new RemoteError(
      'modelHub/unauthorized' as RemoteErrorCode,
      'This connection does not have permission to modify Model Hub settings.',
      { endpoint },
    );
  }
}

function requireProxyId(payload: Payload): ProxyProviderId {
  const id = typeof payload.providerId === 'string' ? payload.providerId : '';
  if (!VALID_PROXY_IDS.has(id)) {
    throw new RemoteError('modelHub/invalid' as RemoteErrorCode, `Unknown proxy provider "${id}".`, {
      providerId: id,
    });
  }
  return id as ProxyProviderId;
}

export class ModelHubRpcService extends TypertRemoteService {
  constructor(
    ctx: any,
    private readonly service: ModelHubService,
  ) {
    super(ctx, 'dshModelHub');
  }

  private async invoke(endpoint: string, payload: Payload = {}): Promise<unknown> {
    assertAuthorized(endpoint, (this.ctx as any)?.invocation?.peer);
    try {
      switch (endpoint) {
        case 'status':
        case 'listProxies':
          return await this.service.listProxies();
        case 'gatewayStatus':
          return this.service.getGatewayStatus();
        case 'preferences':
          return this.service.getPreferences();
        case 'updatePreferences':
          return this.service.updatePreferences(payload as Partial<HubPreferences>);
        case 'importLocal':
          return this.service.importLocal(requireProxyId(payload));
        case 'importAllLocal':
          return this.service.importAllLocal();
        case 'saveApiKey': {
          const providerId = requireProxyId(payload);
          const key = typeof payload.key === 'string' ? payload.key : '';
          return this.service.saveApiKey(providerId, key);
        }
        case 'signOut':
          return this.service.signOut(requireProxyId(payload), typeof payload.accountId === 'string' ? payload.accountId : undefined);
        case 'selectAccount':
          return this.service.selectAccount(requireProxyId(payload), typeof payload.accountId === 'string' ? payload.accountId : '');
        case 'startAuth': {
          const providerId = requireProxyId(payload);
          const methodIndex = typeof payload.methodIndex === 'number' ? payload.methodIndex : 0;
          const openBrowser = typeof payload.openBrowser === 'boolean' ? payload.openBrowser : true;
          const apiKey = typeof payload.apiKey === 'string' ? payload.apiKey : undefined;
          const launchTicket = typeof payload.launchTicket === 'string' ? payload.launchTicket : undefined;
          const rawInputs = payload.inputs;
          const inputs =
            rawInputs && typeof rawInputs === 'object' && !Array.isArray(rawInputs)
              ? Object.fromEntries(
                  Object.entries(rawInputs as Record<string, unknown>)
                    .filter(([, v]) => typeof v === 'string')
                    .map(([k, v]) => [k, String(v)]),
                )
              : undefined;
          return await this.service.startAuth(providerId, methodIndex, { openBrowser, apiKey, inputs, launchTicket });
        }
        case 'openUrl': {
          const url = typeof payload.url === 'string' ? payload.url : '';
          return this.service.openUrl(url);
        }
        case 'authSession': {
          const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : '';
          return this.service.getAuthSession(sessionId) ?? null;
        }
        case 'submitAuthCode': {
          const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : '';
          const code = typeof payload.code === 'string' ? payload.code : '';
          return await this.service.submitAuthCode(sessionId, code);
        }
        case 'cancelAuth': {
          const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId : '';
          return this.service.cancelAuth(sessionId);
        }
        case 'discoverProxyModels': {
          const providerId = requireProxyId(payload);
          const autoConfigure = typeof payload.autoConfigure === 'boolean' ? payload.autoConfigure : undefined;
          return await this.service.discoverProxyModels(providerId, autoConfigure);
        }
        case 'buildDshRouteProfile': {
          const providerId = requireProxyId(payload);
          const models = Array.isArray(payload.models) ? (payload.models as ModelDraft[]) : [];
          const displayName = typeof payload.displayName === 'string' ? payload.displayName : undefined;
          return await this.service.buildDshRouteProfile(providerId, models, displayName, payload.alreadyConfigured === true);
        }
        case 'autoConfigureModels': {
          const models = Array.isArray(payload.models) ? (payload.models as ModelDraft[]) : [];
          const protocol = typeof payload.protocol === 'string' ? (payload.protocol as DshWireProtocol) : undefined;
          const overwrite = payload.overwrite === true;
          return this.service.autoConfigureModels(models, protocol, overwrite);
        }
        default:
          throw new RemoteError('modelHub/invalid' as RemoteErrorCode, `Unknown dshModelHub endpoint "${endpoint}".`, {
            endpoint,
          });
      }
    } catch (error) {
      if ((error as any)?.isDSHRemoteError) throw error;
      throw new RemoteError(
        'modelHub/error' as RemoteErrorCode,
        error instanceof Error ? error.message : String(error),
        { endpoint },
        { cause: error },
      );
    }
  }

  @Remote
  async call(endpoint: string, payload: Payload, signal: AbortSignal) {
    void signal;
    return this.invoke(endpoint, payload);
  }

  @Remote
  async status(payload: Payload, signal: AbortSignal) {
    void signal;
    return this.invoke('status', payload);
  }

  @Remote
  async listProxies(payload: Payload, signal: AbortSignal) {
    void signal;
    return this.invoke('listProxies', payload);
  }
}
