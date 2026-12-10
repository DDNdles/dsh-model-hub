import http from 'node:http';
import { Readable } from 'node:stream';
import { PROXY_PROVIDER_IDS, type ProxyProviderId } from '../core/types.js';
import type { NativeProxyRuntime } from './native-proxies.js';
import type { OpenCodePluginRuntime } from './opencode-runtime.js';

const PROXY_ID_SET = new Set<string>(PROXY_PROVIDER_IDS);

async function readRequestBody(req: http.IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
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
    return `${base}/p/${providerId}${apiPath}`;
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
    const url = new URL(req.url || '/', `http://127.0.0.1:${this.boundPort || 1}`);

    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, plugin: 'dsh-model-hub', port: this.boundPort }));
      return;
    }

    const match = /^\/p\/([a-z0-9-]+)(\/.*)?$/i.exec(url.pathname);
    if (!match || !PROXY_ID_SET.has(match[1]!)) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `Unknown proxy route: ${url.pathname}` } }));
      return;
    }

    const providerId = match[1]! as ProxyProviderId;
    const subPath = `${match[2] || '/'}${url.search}`;

    // Serve live discovered models at /p/:id/v1/models or /p/:id/models so DSH's native discovery works seamlessly
    if (req.method === 'GET' && (match[2] === '/v1/models' || match[2] === '/models')) {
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
        if (lower === 'host' || lower === 'connection' || lower === 'content-length') continue;
        headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }

      const init: RequestInit = {
        method: req.method || 'POST',
        headers,
        signal: controller.signal,
        ...(body !== undefined ? { body: new Uint8Array(body) } : {}),
      };

      const upstream = this.opencodeRuntime.isPluginBacked(providerId)
        ? await this.opencodeRuntime.proxyRequest(providerId, subPath, init)
        : await this.nativeRuntime.proxyRequest(providerId, subPath, init);

      const outHeaders: Record<string, string> = {};
      upstream.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (lower === 'transfer-encoding' || lower === 'connection' || lower === 'content-encoding') return;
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
