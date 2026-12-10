declare module 'virtual:dsh-magpie-plugins' {
  export type MagpiePluginFactory = (input: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
  export const MAGPIE_OPENCODE_PLUGINS: Readonly<Record<string, MagpiePluginFactory>>;
}
