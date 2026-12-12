import React, { useEffect, useId, useRef, useState } from 'react';
import { Button, IconArrowLeft, IconSettingsOutlineRegular, IconTrashOutlineRegular, Input, Switch } from './ui-primitives.js';
import {
  allowedLevelsForProtocol,
  applyAutoConfigToModel,
  formatTokenCapacity,
  normalizeReasoningEffortsForProtocol,
  parseTokenCapacity,
} from '../core/auto-config.js';
import type { ModelDraft, ReasoningEffortsMap, ThinkingLevel } from '../core/types.js';

interface ModelRowProps {
  model: ModelDraft;
  disabled?: boolean;
  t: (key: string) => string;
  onEdit: (trigger: HTMLButtonElement) => void;
  onRemove: () => void;
}

export function ModelRowCompact({ model, disabled, t, onEdit, onRemove }: ModelRowProps) {
  const levels = Object.keys(model.reasoningEfforts ?? {}).filter((level) => level !== 'off');
  return (
    <div className="dmh-model-row">
      <div className="dmh-model-row-main">
        <button className="dmh-model-id-col dmh-model-open" type="button" title={model.id} onClick={(event) => onEdit(event.currentTarget)}>
          <span className="dmh-model-name">{model.name || model.id}</span>
          {model.name && model.name !== model.id ? <span className="dmh-model-id">{model.id}</span> : null}
        </button>
        <div className="dmh-model-chips">
          {model.contextWindow ? <span className="dmh-badge">{formatTokenCapacity(model.contextWindow)}</span> : null}
          {model.input?.includes('image') ? <span className="dmh-badge">{t('models.visionOn')}</span> : null}
          {levels.length ? <span className="dmh-badge dmh-model-levels">{levels.join(' · ')}</span> : null}
        </div>
        <div className="dmh-card-actions">
          <Button variant="outline" size="sm" onClick={(event) => onEdit(event.currentTarget)}>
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
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const isGemini = protocol === 'google-generative-ai';
  const efforts = draft.reasoningEfforts;
  const activeLevels = Object.keys(efforts ?? {}) as ThinkingLevel[];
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
    <section className="dmh-model-editor" aria-labelledby={headingId}>
      <header className="dmh-model-editor-header">
        <Button variant="ghost" size="sm" onClick={onClose}>
          <IconArrowLeft size={14} />
          {t('models.backToList')}
        </Button>
        <p>{providerName} / {t('models.editTitle')}</p>
        <h2 id={headingId} ref={heading} tabIndex={-1}>{model.name || model.id}</h2>
      </header>
      <div className="dmh-model-editor-body">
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
      </div>
      {!disabled ? (
        <footer className="dmh-editor-actions">
          <Button variant="ghost" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button variant="primary" disabled={!canApply} onClick={apply}>{t('models.apply')}</Button>
        </footer>
      ) : null}
    </section>
  );
}
