import { describe, expect, it, vi } from 'vitest';
import { loadModelCatalog } from '../src/client/model-catalog.js';

describe('loadModelCatalog', () => {
  it('reads the optional session remote through Cordis get()', async () => {
    const modelCatalog = vi.fn(async () => ({
      ok: true as const,
      value: { groups: [{ id: 'deepseek-account', models: [] }] },
    }));

    const result = await loadModelCatalog({
      get: vi.fn(() => ({ modelCatalog })),
    });

    expect(result.ok).toBe(true);
    expect(modelCatalog).toHaveBeenCalledOnce();
  });

  it('treats an unavailable optional remote as an empty catalog', async () => {
    const result = await loadModelCatalog({
      get: vi.fn(() => undefined),
    });

    expect(result).toEqual({ ok: false });
  });

  it('does not abort the settings page when catalog discovery fails', async () => {
    const result = await loadModelCatalog({
      get: vi.fn(() => ({
        modelCatalog: vi.fn(async () => {
          throw new Error('session remote unavailable');
        }),
      })),
    });

    expect(result).toEqual({ ok: false });
  });
});
