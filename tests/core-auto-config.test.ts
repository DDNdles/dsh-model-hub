import { describe, expect, it } from 'vitest';
import {
  applyAutoConfigToModel,
  autoConfigureModelList,
  detectThinkingPreset,
  formatTokenCapacity,
  inferModelCapabilities,
  mergeModelHints,
  normalizeReasoningEffortsForProtocol,
  parseTokenCapacity,
  readUpstreamModelHint,
} from '../src/core/auto-config.js';
import { CURATED_OFFICIAL_PROVIDERS, partitionOfficialCatalog } from '../src/core/curated-providers.js';
import { PROXY_PROVIDER_IDS, PROXY_PROVIDER_METADATA } from '../src/core/types.js';

describe('Proxy provider ordering & metadata', () => {
  it('matches the exact 11 Magpie reverse proxies in dsh-session-import order', () => {
    expect(PROXY_PROVIDER_IDS).toEqual([
      'codex',
      'zcode',
      'qoder',
      'qodercn',
      'workbuddy',
      'workbuddy-intl',
      'claude-code',
      'cursor',
      'opencode',
      'kiro',
      'kimi-code',
    ]);
    for (const id of PROXY_PROVIDER_IDS) {
      const meta = PROXY_PROVIDER_METADATA[id];
      expect(meta.id).toBe(id);
      expect(meta.dshRouteId).toBe(`proxy-${id}`);
    }
  });
});

describe('Curated official providers', () => {
  it('keeps common providers up front and moves niche catalog providers to extended', () => {
    const mockCatalog = [
      { provider: 'baseten', displayName: 'Baseten' },
      { provider: 'openai', displayName: 'OpenAI' },
      { provider: 'deepseek', displayName: 'DeepSeek' },
      { provider: 'cerebras', displayName: 'Cerebras' },
      { provider: 'anthropic', displayName: 'Anthropic' },
    ];
    const { curated, extended } = partitionOfficialCatalog(mockCatalog);
    expect(curated.map((c) => c.provider)).toEqual(['deepseek', 'openai', 'anthropic']);
    expect(extended.map((e) => e.provider)).toEqual(['baseten', 'cerebras']);
    expect(CURATED_OFFICIAL_PROVIDERS.length).toBeGreaterThanOrEqual(8);
  });
});

describe('Smart auto-config engine (thinking + multimodal)', () => {
  it('uses the documented capabilities of current models', () => {
    const astra = inferModelCapabilities('openai/gpt-6.2-astra', 'openai-responses');
    expect(astra.contextWindow).toBe(1_050_000);
    expect(astra.reasoningEfforts).toEqual({ low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' });
    const pro = inferModelCapabilities('deepseek-v4-pro', 'openai-completions');
    expect(pro.input).toEqual(['text']);
    expect(pro.maxTokens).toBe(393_216);
    expect(inferModelCapabilities('claude-sonnet-5-5', 'anthropic-messages')).toMatchObject({
      contextWindow: 1_000_000,
      compat: { forceAdaptiveThinking: true },
    });
  });

  it('uses explicit upstream exclusions instead of inferring family capabilities', () => {
    const hint = mergeModelHints(readUpstreamModelHint({
      reasoning: false,
      input_modalities: ['text'],
      context_window: 98_304,
    }), { efforts: ['low', 'max'], images: true, contextWindow: 100_000 });
    const result = inferModelCapabilities('gpt-6.2-astra', 'openai-responses', hint);
    expect(result.reasoningEfforts).toBeUndefined();
    expect(result.input).toEqual(['text']);
    expect(result.contextWindow).toBe(98_304);
  });

  it('infers DeepSeek V4, Claude 4.6, GPT-5/Codex, and Gemini 2.5 accurately', () => {
    const ds = inferModelCapabilities('deepseek-v4.1-flash', 'openai-completions');
    expect(ds.input).toEqual(['text', 'image']);
    expect(ds.reasoningEfforts).toEqual({ low: 'low', high: 'high', max: 'max' });

    const claude = inferModelCapabilities('claude-sonnet-4-6', 'anthropic-messages');
    expect(claude.input).toEqual(['text', 'image']);
    expect(claude.reasoningEfforts).toEqual({ low: 'low', medium: 'medium', high: 'high', max: 'max' });
    expect(claude.compat).toEqual({ forceAdaptiveThinking: true });

    const codex = inferModelCapabilities('gpt-5.3-codex', 'openai-responses');
    expect(codex.input).toEqual(['text', 'image']);
    expect(codex.compat).toEqual({ supportsStrictMode: true });
    expect(codex.reasoningEfforts?.xhigh).toBe('xhigh');

    const gemini = inferModelCapabilities('gemini-2.5-pro', 'google-generative-ai');
    expect(gemini.reasoningEfforts).toEqual({
      minimal: 'minimal',
      low: 'low',
      medium: 'medium',
      high: 'high',
    });
  });

  it('enforces Gemini protocol reasoning level constraints', () => {
    const normalized = normalizeReasoningEffortsForProtocol(
      { off: 'none', minimal: 'minimal', low: 'low', high: 'high', xhigh: 'xhigh', max: 'max' },
      'google-generative-ai',
    );
    expect(normalized).toEqual({ minimal: 'minimal', low: 'low', high: 'high' });
  });

  it('preserves existing manual overrides unless overwrite=true', () => {
    const existing = {
      id: 'deepseek-v4.1-flash',
      reasoningEfforts: { high: 'high' },
      input: ['text'] as ('text' | 'image')[],
    };
    const soft = applyAutoConfigToModel(existing, 'openai-completions', undefined, false);
    expect(soft.model.reasoningEfforts).toEqual({ high: 'high' });
    expect(soft.model.input).toEqual(['text', 'image']);

    const hard = applyAutoConfigToModel(existing, 'openai-completions', undefined, true);
    expect(hard.model.reasoningEfforts).toEqual({ low: 'low', high: 'high', max: 'max' });
  });

  it('batch auto-configures a list of bare discovered models', () => {
    const summary = autoConfigureModelList(
      [{ id: 'qwen4-max' }, { id: 'glm-5.3-flash' }, { id: 'kimi-k2.5' }],
      'openai-completions',
    );
    expect(summary.updatedCount).toBe(3);
    expect(summary.thinkingAdded).toBe(3);
    expect(summary.visionAdded).toBe(3);
  });

  it('detects thinking presets and formats/parses token capacities', () => {
    expect(detectThinkingPreset(undefined)).toBe('off');
    expect(detectThinkingPreset({ low: 'low', high: 'high', max: 'max' })).toBe('deepseek');
    expect(formatTokenCapacity(1_000_000)).toBe('1M');
    expect(formatTokenCapacity(128_000)).toBe('128K');
    expect(parseTokenCapacity('1M')).toBe(1_000_000);
    expect(parseTokenCapacity('256K')).toBe(256_000);
  });
});
