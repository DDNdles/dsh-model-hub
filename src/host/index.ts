import path from 'node:path';
import Schema from '@deepseek-ai/schemastery';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { ModelHubRpcService } from './rpc.js';
import { ModelHubService } from './service.js';

export const name = 'dsh-model-hub';
export const inject = ['typertGateway'];
export const Config = Schema.object({
  dataDir: Schema.string().default(''),
  preferredPort: Schema.number().default(3497),
});

export interface ModelHubPluginConfig {
  dataDir?: string;
  preferredPort?: number;
}

export function apply(ctx: any, config: ModelHubPluginConfig = {}) {
  const dataDir =
    typeof config.dataDir === 'string' && config.dataDir.trim().length > 0
      ? config.dataDir.trim()
      : path.join(resolveDshHome(), 'dsh-model-hub');

  const service = new ModelHubService(ctx, {
    dataDir,
    preferredPort: typeof config.preferredPort === 'number' ? config.preferredPort : 3497,
  });

  new ModelHubRpcService(ctx, service);

  ctx.effect(() => () => {
    void service.dispose();
  });

  ctx.logger?.info?.(`[dsh-model-hub] active (dataDir=${dataDir})`);
  return { service };
}
