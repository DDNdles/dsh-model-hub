export class RemoteCallError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'RemoteCallError';
    this.code = code;
  }
}

export async function rpc<T = unknown>(
  ctx: any,
  endpoint: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const remote = ctx?.connection?.remote?.dshModelHub ?? ctx?.remote?.dshModelHub;
  if (!remote || typeof remote.call !== 'function') {
    throw new RemoteCallError('dshModelHub RPC service is unavailable.');
  }
  const response = await remote.call(endpoint, payload);
  if (response && typeof response === 'object' && 'ok' in response) {
    if (response.ok) return response.value as T;
    const err = response.error ?? {};
    throw new RemoteCallError(
      typeof err.message === 'string' ? err.message : 'Model Hub RPC failed.',
      typeof err.code === 'string' ? err.code : undefined,
    );
  }
  return response as T;
}
