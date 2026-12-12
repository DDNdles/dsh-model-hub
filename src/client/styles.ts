export const MODEL_HUB_CSS = `
.dmh-root, .dmh-dialog {
  --dmh-surface: var(--dsw-alias-bg-layer-2, Canvas);
  --dmh-muted-surface: var(--dsw-alias-bg-module-platform, color-mix(in srgb, CanvasText 5%, Canvas));
  --dmh-line: var(--dsw-alias-border-l2, color-mix(in srgb, CanvasText 15%, Canvas));
  --dmh-ink: var(--dsw-alias-label-primary, CanvasText);
  --dmh-secondary: var(--dsw-alias-label-secondary, color-mix(in srgb, CanvasText 70%, Canvas));
  --dmh-hover: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 7%, Canvas));
  --dmh-focus: var(--dsw-alias-label-secondary, #41679d);
  color: var(--dmh-ink);
  font-size: 14px;
  line-height: 1.55;
  box-sizing: border-box;
}
.dmh-root {
  display: flex;
  flex-direction: column;
  width: 100%;
}
.dmh-root *, .dmh-dialog *, .dmh-root *::before, .dmh-root *::after,
.dmh-dialog *::before, .dmh-dialog *::after { box-sizing: border-box; }

.dmh-button, .dmh-input, .dmh-select {
  min-height: 38px;
  border: 1px solid var(--dmh-line);
  border-radius: 8px;
  color: var(--dmh-ink);
  background: var(--dmh-surface);
  font: inherit;
}
.dmh-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 12px;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}
.dmh-button--sm { min-height: 30px; padding-inline: 9px; font-size: 12px; }
.dmh-button--ghost, .dmh-button--toolbar { background: transparent; border-color: transparent; }
.dmh-button:hover:not(:disabled), .dmh-model-open:hover { background: var(--dmh-hover); }
.dmh-button--primary { background: var(--dmh-ink); color: var(--dmh-surface); border-color: transparent; }
.dmh-button--primary:hover:not(:disabled) { background: var(--dmh-secondary); }
.dmh-button[aria-pressed="true"] { background: var(--dmh-muted-surface); border-color: var(--dmh-secondary); }
.dmh-button:disabled { opacity: .45; cursor: default; }
.dmh-icon-button { padding-inline: 0; width: 30px; }
.dmh-input { width: 100%; min-width: 0; padding: 0 10px; }
.dmh-input::placeholder { color: var(--dmh-secondary); opacity: .68; }
.dmh-input[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary, #c32938); }
.dmh-input-wrap { display: block; position: relative; min-width: 0; width: 100%; }
.dmh-input-wrap .dmh-input { padding-inline-start: 33px; }
.dmh-input-icon { position: absolute; inset-inline-start: 11px; top: 50%; transform: translateY(-50%); display: flex; color: var(--dmh-secondary); pointer-events: none; }
.dmh-check, .dmh-switch { display: inline-flex; position: relative; align-items: center; gap: 8px; width: fit-content; cursor: pointer; }
.dmh-check input { accent-color: var(--dmh-ink); }
.dmh-switch input { position: absolute; opacity: 0; width: 32px; height: 20px; margin: 0; }
.dmh-switch-track { width: 32px; height: 18px; border: 1px solid var(--dmh-line); border-radius: 999px; background: var(--dmh-muted-surface); padding: 2px; }
.dmh-switch-track::before { content: ""; display: block; width: 12px; height: 12px; border-radius: 50%; background: var(--dmh-secondary); transition: transform 120ms ease; }
.dmh-switch input:checked + .dmh-switch-track { background: var(--dmh-ink); }
.dmh-switch input:checked + .dmh-switch-track::before { background: var(--dmh-surface); transform: translateX(14px); }
.dmh-switch input:disabled + .dmh-switch-track { opacity: .5; }
.dmh-root :is(button,input,select):focus-visible, .dmh-dialog :is(button,input,select):focus-visible,
.dmh-switch input:focus-visible + .dmh-switch-track { outline: 2px solid var(--dmh-focus); outline-offset: 2px; }

.dmh-dialog {
  padding: 0;
  width: min(600px, calc(100% - 24px));
  max-width: none;
  max-height: min(84dvh, 800px);
  border: 1px solid var(--dmh-line);
  border-radius: 16px;
  background: var(--dmh-surface);
  box-shadow: 0 20px 80px #0003;
  overflow: hidden;
}
.dmh-dialog::backdrop { background: #11182754; }
@media (prefers-reduced-motion: reduce) {
  .dmh-switch-track::before { transition: none; }
}
.dmh-dialog-layout { display: flex; flex-direction: column; height: 100%; max-height: inherit; }
.dmh-dialog-header, .dmh-dialog-footer { flex: none; padding: 16px 22px; }
.dmh-dialog-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; border-bottom: 1px solid var(--dmh-line); }
.dmh-dialog--warning h2 { color: var(--dsw-alias-state-error-primary, #c32938); }
.dmh-dialog-heading { min-width: 0; }
.dmh-dialog-heading h2 { margin: 0; font-size: 19px; line-height: 1.35; font-weight: 650; overflow-wrap: anywhere; }
.dmh-dialog-description { margin-top: 5px; color: var(--dmh-secondary); font-size: 12px; overflow-wrap: anywhere; }
.dmh-dialog-content { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 16px 22px; }
.dmh-dialog-footer { border-top: 1px solid var(--dmh-line); }
.dmh-model-editor {
  container-type: inline-size;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--dmh-line);
  border-radius: 9px;
  background: var(--dmh-surface);
}
.dmh-model-editor-header { padding: 11px 16px 13px; border-bottom: 1px solid var(--dmh-line); }
.dmh-model-editor-header .dmh-button { margin-inline-start: -8px; }
.dmh-model-editor-header p { margin: 6px 0 2px; font-size: 12px; color: var(--dmh-secondary); overflow-wrap: anywhere; }
.dmh-model-editor-header h2 { margin: 0; font-size: 17px; line-height: 1.45; overflow-wrap: anywhere; }
.dmh-model-editor-body { padding: 0 16px; }
.dmh-editor-section { display: grid; gap: 12px; padding: 14px 0; }
.dmh-editor-section + .dmh-editor-section { border-top: 1px solid var(--dmh-line); }
.dmh-editor-section-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dmh-editor-section h3 { margin: 0; font-size: 14px; font-weight: 650; }
.dmh-editor-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--dmh-line); }
@container (max-width: 420px) {
  .dmh-model-editor-body .dmh-form-grid { grid-template-columns: 1fr; }
}

/* Header: title + segmented tabs on one quiet row */
.dmh-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 0 16px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  flex-wrap: wrap;
}
.dmh-title { margin: 0; font-size: 16px; font-weight: 500; line-height: 24px; }
.dmh-subtitle { display: none; }

.dmh-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
}
.dmh-tab {
  appearance: none;
  border: none;
  background: transparent;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: calc(var(--dsw-radius-md) - 2px);
  font: inherit;
  font-size: 13px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}
@media (hover: hover) {
  .dmh-tab:hover:not(.dmh-tab--active) { color: var(--dsw-alias-label-primary); }
}
.dmh-tab--active {
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
}

/* Tags */
.dmh-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  height: 18px;
  border-radius: var(--dsw-radius-xs, 6px);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}
.dmh-tab--active .dmh-badge { background: var(--dsw-alias-bg-module-platform); }
.dmh-badge--ok { color: var(--dsw-alias-state-success-primary); }
.dmh-badge--accent { color: var(--dsw-alias-label-secondary); }
.dmh-badge--warn { color: var(--dsw-alias-state-warning-primary, var(--dsw-alias-state-error-primary)); }

/* Inline notices */
.dmh-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
  flex-wrap: wrap;
}
.dmh-banner--error, .dmh-banner--warn, .dmh-banner--success {
  padding: 10px 12px;
  border-bottom: none;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  font-size: 12px;
  line-height: 18px;
}
.dmh-banner--error { color: var(--dsw-alias-state-error-primary); }
.dmh-banner--warn { color: var(--dsw-alias-state-warning-primary, var(--dsw-alias-label-secondary)); }
.dmh-banner--success { color: var(--dsw-alias-state-success-primary); }

/* Configured provider rows */
.dmh-provider-list { display: flex; flex-direction: column; gap: 0; }
.dmh-provider-browser, .dmh-account-list { display: flex; flex-direction: column; gap: 12px; }
.dmh-account-list > button { align-self: flex-start; }
.dmh-modal-scroll .dmh-model-row-main,
.dmh-provider-list > .dmh-provider-list { gap: 10px; }

.dmh-card {
  display: flex;
  flex-direction: column;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  transition: transform 220ms cubic-bezier(0.2, 0.75, 0.25, 1), background-color 140ms ease;
}
.dmh-card:last-child { border-bottom: none; }
.dmh-card--open .dmh-card-name { font-weight: 600; }
.dmh-provider-chevron { display: inline-flex; }
.dmh-provider-chevron--open { transform: rotate(180deg); }
.dmh-card--dragging { opacity: 0.42; }
.dmh-card--drop-target {
  background: var(--dsw-alias-bg-module-platform);
  border-radius: var(--dsw-radius-sm, 6px);
}
.dmh-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 0;
  cursor: pointer;
}
.dmh-card-head[draggable="true"] { cursor: grab; }
.dmh-card-head[draggable="true"]:active { cursor: grabbing; }
@media (prefers-reduced-motion: reduce) {
  .dmh-card { transition: none; }
}
.dmh-card-head-left { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; flex-wrap: wrap; }
.dmh-card-name { font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); }
.dmh-card-meta { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dmh-card-actions { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; }
.dmh-card-body {
  margin: 0 0 14px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dmh-provider-panel {
  padding: 12px;
  border: 1px solid var(--dmh-line);
  border-radius: 12px;
  background: var(--dmh-muted-surface);
}
.dmh-provider-overview:not([hidden]) { display: flex; flex-direction: column; gap: 12px; }
.dmh-provider-sections { display: flex; flex-wrap: wrap; gap: 6px; padding-block-end: 10px; border-bottom: 1px solid var(--dmh-line); }
.dmh-provider-save { display: flex; justify-content: flex-end; }
.dmh-model-add { flex: 1; min-width: 0; }

.dmh-dot { display: none; }

.dmh-logo, .dmh-tile-icon, .dmh-proxy-logo-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-primary);
}

/* Proxy list: flat rows instead of card grid */
.dmh-proxy-grid, .dmh-curated-grid { display: flex; flex-direction: column; }
.dmh-proxy-card, .dmh-provider-tile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: transparent;
  border-left: none; border-right: none; border-top: none;
  font: inherit;
  color: inherit;
  text-align: left;
  flex-wrap: wrap;
}
.dmh-provider-tile { cursor: pointer; width: 100%; }
.dmh-proxy-card:last-child, .dmh-provider-tile:last-child { border-bottom: none; }
@media (hover: hover) {
  .dmh-provider-tile:hover { background: transparent; }
  .dmh-provider-tile:hover .dmh-tile-title { color: var(--dsw-alias-label-primary); }
}
.dmh-provider-tile--selected .dmh-tile-title { font-weight: 500; }
.dmh-proxy-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: 1; min-width: 0; }
.dmh-proxy-identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
.dmh-tile-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dmh-tile-title { font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); }
.dmh-tile-sub {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dmh-proxy-desc { display: none; }
.dmh-proxy-footer { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
.dmh-row-error { margin: 0; width: 100%; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }

/* Models list */
.dmh-models-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dmh-models-search { flex: 1 1 180px; min-width: 0; }
.dmh-model-empty { padding: 14px; text-align: center; }
.dmh-models-scroll, .dmh-modal-scroll { display: flex; flex-direction: column; max-height: 360px; overflow: auto; }
.dmh-model-table { border: 1px solid var(--dmh-line); border-radius: 9px; background: var(--dmh-surface); }
.dmh-model-row { display: flex; flex-direction: column; border-bottom: 1px solid var(--dmh-line); }
.dmh-model-row:last-child { border-bottom: none; }
.dmh-model-row-main {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  min-width: 0;
}
.dmh-modal-scroll > .dmh-model-row-main { border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
.dmh-modal-scroll > .dmh-model-row-main:last-child { border-bottom: none; }
.dmh-model-id-col { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.dmh-model-table .dmh-model-row-main { padding: 8px 12px; }
.dmh-model-open { border: 0; border-radius: 4px; background: none; color: inherit; padding: 0; font: inherit; text-align: start; align-items: stretch; cursor: pointer; }
.dmh-model-name { font-size: 13px; line-height: 20px; font-weight: 560; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dmh-model-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
}
.dmh-model-chips { display: inline-flex; gap: 4px; flex-shrink: 0; margin-left: auto; }
.dmh-chip {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}
@media (hover: hover) { .dmh-chip:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.dmh-chip--on, .dmh-chip--vision { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dmh-filter-pills, .dmh-level-grid { display: flex; flex-wrap: wrap; gap: 6px; }

/* Forms */
.dmh-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 480px) {
  .dmh-form-grid { grid-template-columns: 1fr; }
  .dmh-model-table .dmh-model-chips { display: none; }
  .dmh-dialog-header, .dmh-dialog-footer, .dmh-dialog-content { padding-inline: 16px; }
}
.dmh-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dmh-label { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); }
.dmh-select { width: 100%; padding: 0 10px; font-size: 13px; }
.dmh-code-box {
  padding: 10px 12px;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-layer-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  letter-spacing: 0.08em;
  word-break: break-all;
}

/* Utilities */
.dmh-row-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.dmh-muted { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dmh-root > .dmh-muted { padding: 36px 0; text-align: center; font-size: 13px; }
.dmh-link { color: var(--dsw-alias-label-secondary); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.dmh-danger-button { color: var(--dsw-alias-state-error-primary) !important; }
`;
