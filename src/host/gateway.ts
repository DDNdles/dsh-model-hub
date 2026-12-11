import http from 'node:http';
import { Readable } from 'node:stream';
import { PROXY_PROVIDER_IDS, type ProxyProviderId } from '../core/types.js';
import type { NativeProxyRuntime } from './native-proxies.js';
import type { OpenCodePluginRuntime } from './opencode-runtime.js';

const PROXY_ID_SET = new Set<string>(PROXY_PROVIDER_IDS);
const VALID_LAUNCH_TICKET_RE = /^[A-Za-z0-9_-]{16,80}$/;
const MAX_REQUEST_BODY_BYTES = 32 * 1024 * 1024;

export interface LaunchTicketResult {
  readonly url?: string;
  readonly error?: string;
}

export type LaunchTicketResolver = (
  ticket: string,
  signal?: AbortSignal,
) => Promise<LaunchTicketResult | undefined>;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function readRequestBody(req: http.IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_REQUEST_BODY_BYTES) throw new Error('Request body is too large.');
    chunks.push(buffer);
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

export class LocalProxyGateway {
  private server: http.Server | undefined;
  private boundPort = 0;

  constructor(
    private readonly opencodeRuntime: OpenCodePluginRuntime,
    private readonly nativeRuntime: NativeProxyRuntime,
    private readonly preferredPort = 3497,
    private readonly resolveLaunchTicket?: LaunchTicketResolver,
    private readonly gatewayToken = '',
  ) {}

  get port(): number {
    return this.boundPort;
  }

  get running(): boolean {
    return this.server !== undefined && this.boundPort > 0;
  }

  get baseUrl(): string {
    return this.boundPort > 0 ? `http://127.0.0.1:${this.boundPort}` : '';
  }

  providerBaseUrl(providerId: ProxyProviderId, apiPath: string): string {
    const base = this.baseUrl;
    if (!base) return '';
    return `${base}/t/${this.gatewayToken}/p/${providerId}${apiPath}`;
  }

  async start(): Promise<number> {
    if (this.server && this.boundPort > 0) return this.boundPort;

    const server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    const listenOn = (port: number): Promise<number> =>
      new Promise((resolve, reject) => {
        const onError = (err: NodeJS.ErrnoException) => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          server.off('error', onError);
          const addr = server.address();
          resolve(addr && typeof addr === 'object' ? addr.port : port);
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
      });

    try {
      this.boundPort = await listenOn(this.preferredPort);
    } catch {
      this.boundPort = await listenOn(0);
    }

    this.server = server;
    return this.boundPort;
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = undefined;
    this.boundPort = 0;
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let url: URL;
    try {
      url = new URL(req.url || '/', `http://127.0.0.1:${this.boundPort || 1}`);
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Malformed request URL.' } }));
      return;
    }

    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, plugin: 'dsh-model-hub', port: this.boundPort }));
      return;
    }

    const launchMatch = /^\/auth\/launch\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
    if (launchMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const ticket = launchMatch[1]!;
      if (!VALID_LAUNCH_TICKET_RE.test(ticket) || !this.resolveLaunchTicket) {
        res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end('<!doctype html><html><body style="font-family:system-ui;padding:32px;text-align:center"><h3>登录链接已失效</h3><p>请返回 DeepSeek Harness 重新点击「网页登录」。</p></body></html>');
        return;
      }
      if (req.method === 'HEAD') {
        res.writeHead(204, { 'cache-control': 'no-store' });
        res.end();
        return;
      }
      const controller = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) controller.abort();
      });
      const resolved = await this.resolveLaunchTicket(ticket, controller.signal).catch(() => undefined);
      if (res.writableEnded) return;
      if (resolved?.url) {
        try {
          const parsed = new URL(resolved.url);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            const target = parsed.toString();
            const safeHref = escapeHtml(target);
            res.writeHead(302, {
              location: target,
              'cache-control': 'no-store',
              'content-type': 'text/html; charset=utf-8',
            });
            res.end(
              `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${safeHref}"></head><body style="font-family:system-ui;padding:32px;text-align:center"><p>正在前往登录页… <a href="${safeHref}">点击继续</a></p></body></html>`,
            );
            return;
          }
        } catch {
          // fall through to error response
        }
      }
      const errText = escapeHtml(resolved?.error || '登录会话尚未就绪或已超时，请返回 DeepSeek Harness 重试。');
      res.writeHead(resolved?.error ? 400 : 504, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      res.end(
        `<!doctype html><html><head><meta charset="utf-8"></head><body style="font-family:system-ui;padding:32px;text-align:center"><h3>无法跳转到登录页</h3><p>${errText}</p></body></html>`,
      );
      return;
    }

    const match = /^\/t\/([A-Za-z0-9_-]{32,128})\/p\/([a-z0-9-]+)(\/.*)?$/i.exec(url.pathname);
    if (!match || match[1] !== this.gatewayToken || !PROXY_ID_SET.has(match[2]!)) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `Unknown proxy route: ${url.pathname}` } }));
      return;
    }

    const providerId = match[2]! as ProxyProviderId;
    const subPath = `${match[3] || '/'}${url.search}`;

    // Serve live discovered models at /p/:id/v1/models or /p/:id/models so DSH's native discovery works seamlessly
    if (req.method === 'GET' && (match[3] === '/v1/models' || match[3] === '/models')) {
      try {
        const models = this.opencodeRuntime.isPluginBacked(providerId)
          ? await this.opencodeRuntime.discoverModels(providerId, true)
          : await this.nativeRuntime.discoverModels(providerId, true);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            object: 'list',
            data: models.map((m) => ({
              id: m.id,
              object: 'model',
              owned_by: providerId,
              name: m.name,
              context_length: m.contextWindow,
              max_output_tokens: m.maxTokens,
              input_modalities: m.input,
            })),
          }),
        );
        return;
      } catch (error) {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            error: { message: error instanceof Error ? error.message : String(error) },
          }),
        );
        return;
      }
    }

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const body = await readRequestBody(req);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        const lower = key.toLowerCase();
        if (
          lower === 'host' ||
          lower === 'connection' ||
          lower === 'content-length' ||
          lower === 'authorization' ||
          lower === 'cookie' ||
          lower === 'x-api-key'
        ) continue;
        headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }

      const init: RequestInit = {
        method: req.method || 'POST',
        headers,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5 * 60_000)]),
        ...(body !== undefined ? { body: new Uint8Array(body) } : {}),
      };

      const upstream = this.opencodeRuntime.isPluginBacked(providerId)
        ? await this.opencodeRuntime.proxyRequest(providerId, subPath, init)
        : await this.nativeRuntime.proxyRequest(providerId, subPath, init);

      const outHeaders: Record<string, string> = {};
      upstream.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (
          lower === 'transfer-encoding' ||
          lower === 'connection' ||
          lower === 'content-encoding' ||
          lower === 'content-length'
        ) return;
        outHeaders[key] = value;
      });
      res.writeHead(upstream.status, outHeaders);

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            error: {
              message: error instanceof Error ? error.message : String(error),
              type: 'proxy_gateway_error',
            },
          }),
        );
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
