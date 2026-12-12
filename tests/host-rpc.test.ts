import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway';
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry';
import { afterEach, describe, expect, it } from 'vitest';
import { rpc as clientRpc } from '../src/client/rpc.js';
import { ModelHubRpcService } from '../src/host/rpc.js';
import { ModelHubService } from '../src/host/service.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('ModelHubRpcService authorization and routing', () => {
  it('enforces owner permissions on mutating endpoints while allowing reads', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmh-rpc-'));
    tempDirs.push(dir);

    const root = new Context() as any;
    root.provide('typertGateway', { register() {} });
    root.provide('invocation', { peer: { principal: { kind: 'guest' }, interactions: 'read-only' } });

    const service = new ModelHubService(root, { dataDir: dir, homeDir: dir, disableGateway: true });
    const rpc = new ModelHubRpcService(root, service);
    const ac = new AbortController();

    try {
      const prefs = await rpc.call('preferences', {}, ac.signal);
      expect((prefs as any).autoConfigureOnImport).toBe(true);

      await expect(rpc.call('saveApiKey', { providerId: 'kimi-code', key: 'sk-test' }, ac.signal)).rejects.toThrow(
        /Only the session owner/,
      );
      await expect(rpc.call('selectAccount', { providerId: 'kimi-code', accountId: 'test' }, ac.signal)).rejects.toThrow(
        /Only the session owner/,
      );

      root.invocation.peer = { principal: { kind: 'owner' }, interactions: 'answer' };
      const saved = await rpc.call('saveApiKey', { providerId: 'kimi-code', key: 'sk-test-123' }, ac.signal);
      expect((saved as any).ok).toBe(true);

      await expect(rpc.call('signOut', { providerId: 'bogus' }, ac.signal)).rejects.toThrow(
        /Unknown proxy provider/,
      );

      const auto = (await rpc.call(
        'autoConfigureModels',
        { models: [{ id: 'claude-opus-4-6' }], protocol: 'anthropic-messages' },
        ac.signal,
      )) as any;
      expect(auto.updatedCount).toBe(1);
      expect(auto.models[0].reasoningEfforts.max).toBe('max');
    } finally {
      await service.dispose();
      await root.fiber?.dispose?.();
    }
  });

  it('dispatches client rpc() through TypertGatewayService /api dshModelHub/call', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmh-gateway-rpc-'));
    tempDirs.push(dir);

    const root = new Context() as any;
    new TypertRegistry(root);
    root.provide('remoteAccess', { decide: () => ({ kind: 'allow' }) });
    const gateway = new TypertGatewayService(root, {
      websocketHeartbeatIntervalMs: 2000,
      streamInboxBytes: 262144,
      websocketCompression: 'deflate',
    });

    const service = new ModelHubService(root, { dataDir: dir, homeDir: dir, disableGateway: true });
    new ModelHubRpcService(root, service);

    const peerAc = new AbortController();
    const ownerPeer = {
      id: 'test-owner',
      signal: peerAc.signal,
      principal: { kind: 'owner' },
      interactions: 'answer',
    };

    const clientCtx = {
      remote: {},
      connection: {
        rpc: {
          call: async (channel: string, endpoint: string, body: unknown, signal?: AbortSignal) => {
            expect(channel).toBe('/api');
            expect(endpoint).toBe('dshModelHub/call');
            return await (gateway as any).invokeRpc(endpoint, body, signal, ownerPeer);
          },
        },
      },
    };

    try {
      expect((gateway as any).claimsEndpoint('dshModelHub/call')).toBe(true);
      const prefs = await clientRpc<{ autoConfigureOnImport: boolean }>(clientCtx, 'preferences');
      expect(prefs.autoConfigureOnImport).toBe(true);

      const auto = await clientRpc<{ updatedCount: number; models: any[] }>(clientCtx, 'autoConfigureModels', {
        models: [{ id: 'gpt-5.3-codex' }],
        protocol: 'openai-responses',
      });
      expect(auto.updatedCount).toBe(1);
      expect(auto.models[0].reasoningEfforts.high).toBe('high');
    } finally {
      await service.dispose();
      await root.fiber?.dispose?.();
    }
  });
});
