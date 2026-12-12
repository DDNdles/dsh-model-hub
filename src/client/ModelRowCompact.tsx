import React, { useState } from 'react';
import {
  Button,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
  Input,
} from './ui-primitives.js';
import {
  allowedLevelsForProtocol,
  applyAutoConfigToModel,
  detectThinkingPreset,
  formatTokenCapacity,
  normalizeReasoningEffortsForProtocol,
  parseTokenCapacity,
  THINKING_PRESETS,
  type ThinkingPresetId,
} from '../core/auto-config.js';
import type { DshWireProtocol, ModelDraft, ReasoningEffortsMap, ThinkingLevel } from '../core/types.js';

export interface ModelRowCompactProps {
  readonly model: ModelDraft;
  readonly protocol?: DshWireProtocol | string;
  readonly disabled?: boolean;
  readonly t: (key: string) => string;
  readonly onChange: (next: ModelDraft) => void;
  readonly onRemove: () => void;
}

export function ModelRowCompact({
  model,
  protocol,
  disabled = false,
  t,
  onChange,
  onRemove,
}: ModelRowCompactProps) {
  const [expanded, setExpanded] = useState(false);
  const [showWire, setShowWire] = useState(false);

  const isGemini = protocol === 'google-generative-ai';
  const allowedLevels = allowedLevelsForProtocol(protocol);
  const hasVision = Array.isArray(model.input) && model.input.includes('image');
  const efforts = model.reasoningEfforts;
  const activeLevels = efforts ? (Object.keys(efforts) as ThinkingLevel[]) : [];
  const activePreset = detectThinkingPreset(efforts);

  const toggleVision = () => {
    if (disabled) return;
    onChange({
      ...model,
      input: hasVision ? ['text'] : ['text', 'image'],
    });
  };

  const applyPreset = (presetId: ThinkingPresetId) => {
    if (disabled) return;
    const preset = THINKING_PRESETS.find((p) => p.id === presetId);
    const next = { ...model };
    if (!preset?.efforts) {
      delete next.reasoningEfforts;
    } else {
      const normalized = normalizeReasoningEffortsForProtocol(preset.efforts, protocol);
      if (normalized) next.reasoningEfforts = normalized;
      else delete next.reasoningEfforts;
    }
    onChange(next);
  };

  const toggleLevel = (level: ThinkingLevel) => {
    if (disabled) return;
    const current: ReasoningEffortsMap = { ...(efforts ?? {}) };
    if (Object.prototype.hasOwnProperty.call(current, level)) {
      delete current[level];
    } else {
      current[level] = level === 'off' ? (isGemini ? 'minimal' : null) : level;
    }
    const normalized = normalizeReasoningEffortsForProtocol(current, protocol);
    const next = { ...model };
    if (normalized) next.reasoningEfforts = normalized;
    else delete next.reasoningEfforts;
    onChange(next);
  };

  const handleAutoFill = () => {
    if (disabled) return;
    const res = applyAutoConfigToModel(model, protocol, undefined, true);
    onChange(res.model);
  };

  const capLabel = [
    formatTokenCapacity(model.contextWindow),
    model.maxTokens ? `out ${formatTokenCapacity(model.maxTokens)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const thinkingSummary =
    activeLevels.length > 0 ? activeLevels.filter((l) => l !== 'off').join('·') || 'off' : t('models.noThinking');

  return (
    <div className="dmh-model-row">
      <div className="dmh-model-row-main">
        <div
          className="dmh-model-id-col"
          style={{ cursor: 'pointer' }}
          onClick={() => setExpanded((v) => !v)}
          title={model.id}
        >
          <span className="dmh-model-name">{model.name || model.id}</span>
          <span className="dmh-model-id">
            {model.id}
            {capLabel ? ` · ${capLabel}` : ''}
          </span>
        </div>

        <div className="dmh-model-chips">
          {/* One-click Vision toggle */}
          <button
            type="button"
            className={`dmh-chip ${hasVision ? 'dmh-chip--vision' : ''}`}
            disabled={disabled}
            onClick={toggleVision}
            title={t('models.toggleVisionHint')}
          >
            {hasVision ? t('models.visionOn') : t('models.visionOff')}
          </button>

          {/* One-click expand Thinking / Detail drawer */}
          <button
            type="button"
            className={`dmh-chip ${activeLevels.length > 0 ? 'dmh-chip--on' : ''}`}
            disabled={disabled}
            onClick={() => setExpanded((v) => !v)}
            title={t('models.toggleThinkingHint')}
          >
            {thinkingSummary}
          </button>

          {/* One-click Smart Auto-Fill for this model */}
          <button
            type="button"
            className="dmh-chip"
            disabled={disabled}
            onClick={handleAutoFill}
            aria-label={t('models.autoOne')}
            title={t('models.autoOneHint')}
          >
            <IconSettingsOutlineRegular size={14} />
          </button>

          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label={t('actions.remove')}
            title={t('actions.remove')}
            onClick={onRemove}
          >
            <IconTrashOutlineRegular size={14} />
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="dmh-model-drawer">
          <div className="dmh-form-grid">
            <label className="dmh-field">
              <span className="dmh-label">{t('models.modelId')}</span>
              <Input
                value={model.id}
                disabled={disabled}
                onChange={(e) => onChange({ ...model, id: e.target.value })}
              />
            </label>
            <label className="dmh-field">
              <span className="dmh-label">{t('models.displayName')}</span>
              <Input
                value={model.name ?? ''}
                placeholder={model.id}
                disabled={disabled}
                onChange={(e) => {
                  const next = { ...model };
                  if (e.target.value) next.name = e.target.value;
                  else delete next.name;
                  onChange(next);
                }}
              />
            </label>
            <label className="dmh-field">
              <span className="dmh-label">{t('models.contextWindow')}</span>
              <Input
                defaultValue={formatTokenCapacity(model.contextWindow)}
                placeholder="1M / 256K"
                disabled={disabled}
                onBlur={(e) => {
                  const parsed = parseTokenCapacity(e.target.value);
                  const next = { ...model };
                  if (parsed !== undefined) next.contextWindow = parsed;
                  else delete next.contextWindow;
                  onChange(next);
                }}
              />
            </label>
            <label className="dmh-field">
              <span className="dmh-label">{t('models.maxTokens')}</span>
              <Input
                defaultValue={formatTokenCapacity(model.maxTokens)}
                placeholder="128K / 64K"
                disabled={disabled}
                onBlur={(e) => {
                  const parsed = parseTokenCapacity(e.target.value);
                  const next = { ...model };
                  if (parsed !== undefined) next.maxTokens = parsed;
                  else delete next.maxTokens;
                  onChange(next);
                }}
              />
            </label>
          </div>

          <div className="dmh-field">
            <div className="dmh-row-between">
              <span className="dmh-label">{t('models.thinkingPresets')}</span>
              <button
                type="button"
                className="dmh-chip"
                disabled={disabled}
                onClick={handleAutoFill}
              >
                <IconSettingsOutlineRegular size={14} />
                {t('models.autoOne')}
              </button>
            </div>
            <div className="dmh-preset-bar">
              {THINKING_PRESETS.filter((p) => (isGemini ? p.id === 'off' || p.id === 'gemini' : p.id !== 'gemini')).map(
                (preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    className={`dmh-chip ${activePreset === preset.id ? 'dmh-chip--on' : ''}`}
                    onClick={() => applyPreset(preset.id)}
                  >
                    {preset.labelZh}
                  </button>
                ),
              )}
            </div>
          </div>

          <div className="dmh-field">
            <div className="dmh-row-between">
              <span className="dmh-label">{t('models.thinkingLevels')}</span>
              {!isGemini && activeLevels.length > 0 ? (
                <button
                  type="button"
                  className="dmh-chip"
                  onClick={() => setShowWire((v) => !v)}
                >
                  {showWire ? t('models.hideWire') : t('models.editWire')}
                </button>
              ) : null}
            </div>
            <div className="dmh-level-grid">
              {allowedLevels.map((lvl) => {
                const isOn = Boolean(efforts && Object.prototype.hasOwnProperty.call(efforts, lvl));
                return (
                  <button
                    key={lvl}
                    type="button"
                    disabled={disabled}
                    className={`dmh-chip ${isOn ? 'dmh-chip--on' : ''}`}
                    onClick={() => toggleLevel(lvl)}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>

          {showWire && !isGemini && efforts && activeLevels.length > 0 ? (
            <div className="dmh-form-grid">
              {activeLevels.map((lvl) => (
                <label key={lvl} className="dmh-field">
                  <span className="dmh-label">{`${lvl} → wire`}</span>
                  <Input
                    value={typeof efforts[lvl] === 'string' ? (efforts[lvl] as string) : ''}
                    placeholder={lvl === 'off' ? 'none / (empty)' : lvl}
                    disabled={disabled}
                    onChange={(e) => {
                      const val = e.target.value;
                      const updated: ReasoningEffortsMap = { ...efforts };
                      updated[lvl] = lvl === 'off' ? (val || null) : val || lvl;
                      onChange({ ...model, reasoningEfforts: updated });
                    }}
                  />
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
