import React, { useEffect, useState } from 'react';
import {
  Button,
  IconEditOutlineRegular,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
  Input,
  Modal,
  Pill,
  Switch,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives';
import {
  allowedLevelsForProtocol,
  applyAutoConfigToModel,
  formatTokenCapacity,
  normalizeReasoningEffortsForProtocol,
  parseTokenCapacity,
} from '../core/auto-config.js';
import type { ModelDraft, ReasoningEffortsMap, ThinkingLevel } from '../core/types.js';

interface ModelRowProps {
  readonly model: ModelDraft;
  readonly disabled?: boolean;
  readonly t: (key: string) => string;
  readonly onToggleVision: () => void;
  readonly onEdit: () => void;
  readonly onRemove: () => void;
}

export function ModelRowCompact({
  model,
  disabled,
  t,
  onToggleVision,
  onEdit,
  onRemove,
}: ModelRowProps) {
  const levels = Object.keys(model.reasoningEfforts ?? {}).filter((level) => level !== 'off');
  const hasVision = Boolean(model.input?.includes('image'));
  const capacity = formatTokenCapacity(model.contextWindow);

  return (
    <div className="dmh-model-row">
      <button
        type="button"
        className="dmh-model-main"
        title={model.id}
        onClick={onEdit}
      >
        <span className="dmh-model-title-line">
          <span className="dmh-model-name">{model.name || model.id}</span>
          {capacity ? <Tag tone="quiet">{capacity}</Tag> : null}
        </span>
        {model.name && model.name !== model.id ? (
          <span className="dmh-model-id">{model.id}</span>
        ) : null}
      </button>

      <div className="dmh-model-controls">
        <Pill
          active={hasVision}
          disabled={disabled}
          className="dmh-mini-pill"
          title={t('models.toggleVisionHint')}
          aria-pressed={hasVision}
          onClick={onToggleVision}
        >
          {hasVision ? t('models.visionOn') : t('models.visionOff')}
        </Pill>

        <Pill
          active={levels.length > 0}
          className="dmh-mini-pill dmh-thinking-pill"
          title={t('models.toggleThinkingHint')}
          onClick={onEdit}
        >
          {levels.length > 0 ? levels.join(' · ') : t('models.noThinking')}
        </Pill>

        <Button
          variant="ghost"
          size="sm"
          className="dmh-icon-btn"
          aria-label={t(disabled ? 'models.view' : 'models.edit')}
          title={t(disabled ? 'models.view' : 'models.edit')}
          icon={<IconEditOutlineRegular size={14} />}
          onClick={onEdit}
        />

        {!disabled ? (
          <Button
            variant="ghost"
            size="sm"
            className="dmh-icon-btn dmh-icon-btn--danger"
            aria-label={t('actions.remove')}
            title={t('actions.remove')}
            icon={<IconTrashOutlineRegular size={14} />}
            onClick={onRemove}
          />
        ) : null}
      </div>
    </div>
  );
}

interface ModelEditorModalProps {
  readonly open: boolean;
  readonly model?: ModelDraft;
  readonly providerName: string;
  readonly protocol: string;
  readonly disabled: boolean;
  readonly otherIds: readonly string[];
  readonly t: (key: string) => string;
  readonly onClose: () => void;
  readonly onApply: (model: ModelDraft) => void;
}

function capacityText(value?: number): string {
  return value === undefined ? '' : String(value);
}

interface ThinkingPreset {
  readonly id: string;
  readonly labelKey: string;
  readonly efforts?: ReasoningEffortsMap;
}

const THINKING_PRESETS: readonly ThinkingPreset[] = [
  { id: 'off', labelKey: 'models.preset.off', efforts: undefined },
  {
    id: 'standard',
    labelKey: 'models.preset.standard',
    efforts: { low: 'low', medium: 'medium', high: 'high' },
  },
  {
    id: 'extended',
    labelKey: 'models.preset.extended',
    efforts: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh' },
  },
  {
    id: 'flagship',
    labelKey: 'models.preset.flagship',
    efforts: { low: 'low', high: 'high', max: 'max' },
  },
];

export function ModelEditorModal({
  open,
  model,
  providerName,
  protocol,
  disabled,
  otherIds,
  t,
  onClose,
  onApply,
}: ModelEditorModalProps) {
  const [draft, setDraft] = useState<ModelDraft>(() => model ?? { id: '' });
  const [contextText, setContextText] = useState(() => capacityText(model?.contextWindow));
  const [outputText, setOutputText] = useState(() => capacityText(model?.maxTokens));
  const [showWire, setShowWire] = useState(false);

  useEffect(() => {
    if (!model) return;
    setDraft(model);
    setContextText(capacityText(model.contextWindow));
    setOutputText(capacityText(model.maxTokens));
    setShowWire(false);
  }, [model, open]);

  if (!open || !model) return null;

  const isGemini = protocol === 'google-generative-ai';
  const allowedLevels = allowedLevelsForProtocol(protocol);
  const efforts = draft.reasoningEfforts;
  const activeLevels = Object.keys(efforts ?? {}) as ThinkingLevel[];
  const contextWindow = parseTokenCapacity(contextText);
  const maxTokens = parseTokenCapacity(outputText);
  const id = draft.id.trim();
  const duplicate = id !== model.id && otherIds.includes(id);
  const invalidCapacity = Boolean((contextText.trim() && !contextWindow) || (outputText.trim() && !maxTokens));
  const canApply = !disabled && Boolean(id) && !duplicate && !invalidCapacity;

  const updateEfforts = (next?: ReasoningEffortsMap) => {
    setDraft((current) => ({
      ...current,
      reasoningEfforts: normalizeReasoningEffortsForProtocol(next, protocol),
    }));
  };

  const toggleLevel = (level: ThinkingLevel) => {
    const next: ReasoningEffortsMap = { ...efforts };
    if (Object.hasOwn(next, level)) delete next[level];
    else next[level] = level === 'off' ? null : level;
    updateEfforts(next);
  };

  const handleAutoFill = () => {
    const result = applyAutoConfigToModel(
      { ...draft, id, contextWindow, maxTokens },
      protocol,
      undefined,
      true,
    );
    setDraft(result.model);
    setContextText(capacityText(result.model.contextWindow));
    setOutputText(capacityText(result.model.maxTokens));
  };

  const apply = () => {
    const reasoningEfforts = normalizeReasoningEffortsForProtocol(draft.reasoningEfforts, protocol);
    const next: ModelDraft = {
      ...draft,
      id,
      contextWindow,
      maxTokens,
      reasoningEfforts,
      name: draft.name?.trim() || undefined,
    };
    for (const field of ['contextWindow', 'maxTokens', 'name', 'reasoningEfforts'] as const) {
      if (next[field] === undefined) delete next[field];
    }
    onApply(next);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={model.name || model.id}
      description={`${providerName} · ${t('models.editTitle')}`}
      closeLabel={t('actions.close')}
      footer={
        disabled ? (
          <Button variant="outline" onClick={onClose}>
            {t('actions.close')}
          </Button>
        ) : (
          <div className="dmh-modal-footer-row">
            <Button
              variant="outline"
              size="sm"
              disabled={!id}
              icon={<IconSettingsOutlineRegular size={14} />}
              onClick={handleAutoFill}
            >
              {t('models.autoOne')}
            </Button>
            <div className="dmh-actions-row">
              <Button variant="ghost" onClick={onClose}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" disabled={!canApply} onClick={apply}>
                {t('models.apply')}
              </Button>
            </div>
          </div>
        )
      }
    >
      <div className="dmh-modal-sections">
        <section className="dmh-modal-section">
          <div className="dmh-section-label">{t('models.identity')}</div>
          <div className="dmh-form-grid">
            <label className="dmh-field">
              <span className="dmh-label">{t('models.modelId')}</span>
              <Input
                value={draft.id}
                disabled={disabled}
                aria-invalid={!id || duplicate}
                onChange={(event) => setDraft({ ...draft, id: event.target.value })}
              />
            </label>
            <label className="dmh-field">
              <span className="dmh-label">{t('models.displayName')}</span>
              <Input
                value={draft.name ?? ''}
                placeholder={draft.id}
                disabled={disabled}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
          </div>
          {duplicate ? (
            <p className="dmh-field-error" role="status">
              {t('models.duplicateId')}
            </p>
          ) : null}
        </section>

        <section className="dmh-modal-section">
          <div className="dmh-section-label">{t('models.capabilities')}</div>
          <div className="dmh-form-grid">
            <label className="dmh-field">
              <span className="dmh-label">{t('models.contextWindow')}</span>
              <Input
                value={contextText}
                placeholder="1M / 256K"
                disabled={disabled}
                aria-invalid={Boolean(contextText.trim() && !contextWindow)}
                onChange={(event) => setContextText(event.target.value)}
              />
            </label>
            <label className="dmh-field">
              <span className="dmh-label">{t('models.maxTokens')}</span>
              <Input
                value={outputText}
                placeholder="128K / 64K"
                disabled={disabled}
                aria-invalid={Boolean(outputText.trim() && !maxTokens)}
                onChange={(event) => setOutputText(event.target.value)}
              />
            </label>
          </div>
          <div className="dmh-setting-row">
            <div className="dmh-setting-copy">
              <span className="dmh-setting-title">{t('models.imageInput')}</span>
              <span className="dmh-setting-hint">{t('models.toggleVisionHint')}</span>
            </div>
            <Switch
              label={t('models.imageInput')}
              checked={Boolean(draft.input?.includes('image'))}
              disabled={disabled}
              onChange={(checked) =>
                setDraft({ ...draft, input: checked ? ['text', 'image'] : ['text'] })
              }
            />
          </div>
        </section>

        <section className="dmh-modal-section">
          <div className="dmh-section-head">
            <span className="dmh-section-label">{t('models.thinking')}</span>
            {!isGemini && activeLevels.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showWire}
                onClick={() => setShowWire((cur) => !cur)}
              >
                {t(showWire ? 'models.hideWire' : 'models.editWire')}
              </Button>
            ) : null}
          </div>

          {!disabled ? (
            <div className="dmh-pill-row">
              {THINKING_PRESETS.map((preset) => {
                const normalized = normalizeReasoningEffortsForProtocol(preset.efforts, protocol);
                const presetKeys = Object.keys(normalized ?? {}).sort().join(',');
                const currentKeys = [...activeLevels].sort().join(',');
                const isActive = presetKeys === currentKeys;
                return (
                  <Pill
                    key={preset.id}
                    active={isActive}
                    onClick={() => updateEfforts(preset.efforts)}
                  >
                    {t(preset.labelKey)}
                  </Pill>
                );
              })}
            </div>
          ) : null}

          <div className="dmh-field">
            <span className="dmh-label">{t('models.thinkingLevels')}</span>
            <div className="dmh-pill-row">
              {allowedLevels.map((level) => (
                <Pill
                  key={level}
                  active={activeLevels.includes(level)}
                  disabled={disabled}
                  aria-pressed={activeLevels.includes(level)}
                  onClick={() => toggleLevel(level)}
                >
                  {level}
                </Pill>
              ))}
            </div>
          </div>

          {showWire && !isGemini && efforts ? (
            <div className="dmh-form-grid">
              {activeLevels.map((level) => (
                <label key={level} className="dmh-field">
                  <span className="dmh-label">{level} → wire</span>
                  <Input
                    value={efforts[level] ?? ''}
                    placeholder={level}
                    disabled={disabled}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        reasoningEfforts: { ...efforts, [level]: event.target.value },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </Modal>
  );
}
