type ModelCatalogResult =
  | { readonly ok: true; readonly value: { readonly groups: readonly unknown[] } }
  | { readonly ok: false };

interface SessionRemote {
  modelCatalog?(): Promise<ModelCatalogResult>;
}

export async function loadModelCatalog(ctx: {
  get(name: 'remote.session'): SessionRemote | undefined;
}): Promise<ModelCatalogResult> {
  try {
    // Cordis throws on undeclared ctx.remote.session reads, even with optional chaining.
    // The catalog supplements the settings snapshot; don't gate the whole page on it.
    return (await ctx.get('remote.session')?.modelCatalog?.()) ?? { ok: false };
  } catch {
    return { ok: false };
  }
}
