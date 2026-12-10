import path from 'node:path';
import { defineConfig } from 'vitest/config';

const VIRTUAL_ID = 'virtual:dsh-magpie-plugins';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_ID;

function magpiePluginsVitest() {
  const nm = path.resolve(process.cwd(), 'node_modules', '@magpie-community');
  const rel = (pkg: string) => JSON.stringify(path.join(nm, pkg, 'opencode.mjs'));
  return {
    name: 'dsh-magpie-opencode-plugins',
    resolveId(id: string) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },
    load(id: string) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      return `
        import { ZCodeAuthPlugin } from ${rel('opencode-zcode-auth')};
        import { QoderAuthPlugin, QoderCNAuthPlugin } from ${rel('opencode-qoder-auth')};
        import { WorkBuddyAuthPlugin, WorkBuddyAIAuthPlugin } from ${rel('opencode-workbuddy-auth')};
        import { CursorAuthPlugin } from ${rel('opencode-cursor-auth')};
        import { ZenFreePlugin } from ${rel('opencode-zen-free-auth')};
        import { KiroAuthPlugin } from ${rel('opencode-kiro-auth')};

        export const MAGPIE_OPENCODE_PLUGINS = {
          zcode: ZCodeAuthPlugin,
          qoder: QoderAuthPlugin,
          qodercn: QoderCNAuthPlugin,
          workbuddy: WorkBuddyAuthPlugin,
          'workbuddy-intl': WorkBuddyAIAuthPlugin,
          cursor: CursorAuthPlugin,
          opencode: ZenFreePlugin,
          kiro: KiroAuthPlugin,
        };
      `;
    },
  };
}

export default defineConfig({
  plugins: [magpiePluginsVitest()],
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
    pool: 'forks',
    maxWorkers: 2,
  },
});
