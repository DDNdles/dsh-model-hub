export class RemoteCallError extends Error {
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(message: string, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'RemoteCallError';
    this.code = code;
    this.details = details;
  }
}

export function unwrapRemote<T>(result: any): T {
  if (result && typeof result === 'object' && 'ok' in result) {
    if (result.ok) return result.value as T;
    const err = result.error ?? {};
    throw new RemoteCallError(
      typeof err.message === 'string' ? err.message : 'Model Hub RPC failed.',
      typeof err.code === 'string' ? err.code : 'modelHub/error',
      err.details,
    );
  }
  return result as T;
}

function remoteNamespace(ctx: any): any {
  try {
    const remote = (typeof ctx?.get === 'function' ? ctx.get('remote') : undefined) ?? ctx?.remote;
    return remote?.dshModelHub ?? ctx?.connection?.remote?.dshModelHub;
  } catch {
    return undefined;
  }
}

/**
 * Remote call plumbing matching sibling DSH plugins (dsh-session-import, dsh-toolsearch, dsh-usage):
 * prefer generated `ctx.remote.dshModelHub.<endpoint>`, falling back to `/api` `dshModelHub/call`
 * over `ctx.connection.rpc.call` so both Web and Desktop clients work identically.
 */
export async function rpc<T = unknown>(
  ctx: any,
  endpoint: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const namespace = remoteNamespace(ctx);
  const directMethod = namespace?.[endpoint];
  if (typeof directMethod === 'function') {
    return unwrapRemote<T>(await directMethod.call(namespace, payload, signal));
  }
  if (namespace && typeof namespace.call === 'function') {
    return unwrapRemote<T>(await namespace.call(endpoint, payload, signal));
  }
  const rpcCall = ctx?.connection?.rpc?.call;
  if (typeof rpcCall !== 'function') {
    throw new RemoteCallError('dshModelHub RPC service is unavailable.', 'modelHub/unavailable');
  }
  const response = await rpcCall.call(
    ctx.connection.rpc,
    '/api',
    'dshModelHub/call',
    { args: { endpoint, payload } },
    signal,
  );
  return unwrapRemote<T>(response);
}
