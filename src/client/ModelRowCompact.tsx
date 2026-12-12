import React, { useState } from 'react';
import { Button, IconSettingsOutlineRegular, IconTrashOutlineRegular, Input, Modal, Switch } from './ui-primitives.js';
import {
  allowedLevelsForProtocol,
  applyAutoConfigToModel,
  detectThinkingPreset,
  formatTokenCapacity,
  normalizeReasoningEffortsForProtocol,
  parseTokenCapacity,
  THINKING_PRESETS,
} from '../core/auto-config.js';
import type { ModelDraft, ReasoningEffortsMap, ThinkingLevel } from '../core/types.js';

interface ModelRowProps {
  model: ModelDraft;
  disabled?: boolean;
  t: (key: string) => string;
  onEdit: () => void;
  onRemove: () => void;
}

export function ModelRowCompact({ model, disabled, t, onEdit, onRemove }: ModelRowProps) {
  const levels = Object.keys(model.reasoningEfforts ?? {}).filter((level) => level !== 'off');
  return (
    <div className="dmh-model-row">
      <div className="dmh-model-row-main">
        <button className="dmh-model-id-col dmh-model-open" type="button" title={model.id} onClick={onEdit}>
          <span className="dmh-model-name">{model.name || model.id}</span>
          {model.name && model.name !== model.id ? <span className="dmh-model-id">{model.id}</span> : null}
        </button>
        <div className="dmh-model-chips">
          {model.contextWindow ? <span className="dmh-badge">{formatTokenCapacity(model.contextWindow)}</span> : null}
          {model.input?.includes('image') ? <span className="dmh-badge">{t('models.visionOn')}</span> : null}
          {levels.length ? <span className="dmh-badge dmh-model-levels">{levels.join(' · ')}</span> : null}
        </div>
        <div className="dmh-card-actions">
          <Button variant="outline" size="sm" onClick={onEdit} aria-haspopup="dialog">
            <IconSettingsOutlineRegular size={14} />
            <span>{t(disabled ? 'models.view' : 'models.edit')}</span>
          </Button>
          {!disabled ? (
            <Button variant="ghost" size="sm" className="dmh-icon-button" aria-label={t('actions.remove')} onClick={onRemove}>
              <IconTrashOutlineRegular size={15} />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface ModelEditorProps {
  model: ModelDraft;
  providerName: string;
  protocol: string;
  disabled: boolean;
  otherIds: readonly string[];
  t: ModelRowProps['t'];
  onClose: () => void;
  onApply: (model: ModelDraft) => void;
}

function capacityText(value?: number): string {
  return value === undefined ? '' : String(value);
}

export function ModelEditor({ model, providerName, protocol, disabled, otherIds, t, onClose, onApply }: ModelEditorProps) {
  const [draft, setDraft] = useState<ModelDraft>(model);
  const [contextText, setContextText] = useState(capacityText(model.contextWindow));
  const [outputText, setOutputText] = useState(capacityText(model.maxTokens));
  const [showWire, setShowWire] = useState(false);
  const isGemini = protocol === 'google-generative-ai';
  const efforts = draft.reasoningEfforts;
  const activeLevels = Object.keys(efforts ?? {}) as ThinkingLevel[];
  const activePreset = detectThinkingPreset(efforts);
  const contextWindow = parseTokenCapacity(contextText);
  const maxTokens = parseTokenCapacity(outputText);
  const id = draft.id.trim();
  const duplicate = id !== model.id && otherIds.includes(id);
  const invalidCapacity = Boolean((contextText.trim() && !contextWindow) || (outputText.trim() && !maxTokens));
  const canApply = !disabled && Boolean(id) && !duplicate && !invalidCapacity;

  const updateEfforts = (next?: ReasoningEffortsMap) => {
    setDraft((current) => ({ ...current, reasoningEfforts: normalizeReasoningEffortsForProtocol(next, protocol) }));
  };

  const toggleLevel = (level: ThinkingLevel) => {
    const next = { ...efforts };
    if (Object.hasOwn(next, level)) delete next[level];
    else next[level] = level === 'off' ? null : level;
    updateEfforts(next);
  };

  const handleAutoFill = () => {
    const result = applyAutoConfigToModel({ ...draft, id, contextWindow, maxTokens }, protocol, undefined, true);
    setDraft(result.model);
    setContextText(capacityText(result.model.contextWindow));
    setOutputText(capacityText(result.model.maxTokens));
  };

  const apply = () => {
    const reasoningEfforts = normalizeReasoningEffortsForProtocol(draft.reasoningEfforts, protocol);
    const next = { ...draft, id, contextWindow, maxTokens, reasoningEfforts, name: draft.name?.trim() || undefined };
    for (const field of ['contextWindow', 'maxTokens', 'name', 'reasoningEfforts'] as const) {
      if (next[field] === undefined) delete next[field];
    }
    onApply(next);
  };

  return (
    <Modal
      open
      placement="side"
      title={model.name || model.id}
      description={<><span>{providerName}</span><span aria-hidden="true"> / </span>{t('models.editTitle')}</>}
      closeLabel={t('actions.close')}
      onClose={onClose}
      footer={
        <div className="dmh-editor-actions">
          <Button variant="ghost" onClick={onClose}>{t(disabled ? 'actions.close' : 'actions.cancel')}</Button>
          {!disabled ? <Button variant="primary" disabled={!canApply} onClick={apply}>{t('models.apply')}</Button> : null}
        </div>
      }
    >
      <section className="dmh-editor-section">
        <div className="dmh-editor-section-header">
          <h3>{t('models.identity')}</h3>
          {!disabled ? (
            <Button variant="outline" size="sm" disabled={!id} onClick={handleAutoFill}>
              <IconSettingsOutlineRegular size={14} />
              {t('models.autoOne')}
            </Button>
          ) : null}
        </div>
        <div className="dmh-form-grid">
          <label className="dmh-field">
            <span className="dmh-label">{t('models.modelId')}</span>
            <Input value={draft.id} disabled={disabled} aria-invalid={!id || duplicate}
              onChange={(event) => setDraft({ ...draft, id: event.target.value })} />
          </label>
          <label className="dmh-field">
            <span className="dmh-label">{t('models.displayName')}</span>
            <Input value={draft.name ?? ''} placeholder={draft.id} disabled={disabled}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
        </div>
        {duplicate ? <p className="dmh-row-error" role="status">{t('models.duplicateId')}</p> : null}
      </section>
      <section className="dmh-editor-section">
        <div className="dmh-editor-section-header"><h3>{t('models.capabilities')}</h3></div>
        <div className="dmh-form-grid">
          <label className="dmh-field">
            <span className="dmh-label">{t('models.contextWindow')}</span>
            <Input value={contextText} placeholder="1M / 256K" disabled={disabled}
              aria-invalid={Boolean(contextText.trim() && !contextWindow)} onChange={(event) => setContextText(event.target.value)} />
          </label>
          <label className="dmh-field">
            <span className="dmh-label">{t('models.maxTokens')}</span>
            <Input value={outputText} placeholder="128K / 64K" disabled={disabled}
              aria-invalid={Boolean(outputText.trim() && !maxTokens)} onChange={(event) => setOutputText(event.target.value)} />
          </label>
        </div>
        <Switch label={t('models.imageInput')} checked={Boolean(draft.input?.includes('image'))} disabled={disabled}
          onChange={(checked) => setDraft({ ...draft, input: checked ? ['text', 'image'] : ['text'] })} />
      </section>
      <section className="dmh-editor-section">
        <div className="dmh-editor-section-header"><h3>{t('models.thinking')}</h3></div>
        <div className="dmh-field">
          <span className="dmh-label">{t('models.thinkingPresets')}</span>
          <div className="dmh-preset-bar">
            {THINKING_PRESETS.filter((preset) => isGemini ? preset.id === 'off' || preset.id === 'gemini' : preset.id !== 'gemini').map((preset) => (
              <Button key={preset.id} size="sm" disabled={disabled} aria-pressed={activePreset === preset.id}
                onClick={() => updateEfforts(preset.efforts)}>
                {preset.id === 'off' || preset.id === 'standard' || preset.id === 'extended' || preset.id === 'full'
                  ? t(`models.presets.${preset.id}`)
                  : preset.labelEn}
              </Button>
            ))}
          </div>
        </div>
        <div className="dmh-field">
          <div className="dmh-row-between">
            <span className="dmh-label">{t('models.thinkingLevels')}</span>
            {!isGemini && activeLevels.length ? (
              <Button variant="ghost" size="sm" aria-expanded={showWire} onClick={() => setShowWire(!showWire)}>
                {t(showWire ? 'models.hideWire' : 'models.editWire')}
              </Button>
            ) : null}
          </div>
          <div className="dmh-level-grid">
            {allowedLevelsForProtocol(protocol).map((level) => (
              <Button key={level} size="sm" disabled={disabled} aria-pressed={activeLevels.includes(level)} onClick={() => toggleLevel(level)}>
                {level}
              </Button>
            ))}
          </div>
        </div>
        {showWire && !isGemini && efforts ? (
          <div className="dmh-form-grid">
            {activeLevels.map((level) => (
              <label key={level} className="dmh-field">
                <span className="dmh-label">{level} → wire</span>
                <Input value={efforts[level] ?? ''} placeholder={level} disabled={disabled}
                  onChange={(event) => setDraft({
                    ...draft,
                    reasoningEfforts: { ...efforts, [level]: event.target.value },
                  })} />
              </label>
            ))}
          </div>
        ) : null}
      </section>
    </Modal>
  );
}
