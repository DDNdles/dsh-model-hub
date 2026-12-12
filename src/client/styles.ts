/**
 * Flat, hairline-separated stylesheet aligned with DSH General Settings and
 * dsh-skill-manager (`.dsm-*`). Every color resolves through `--dsw-alias-*`
 * tokens so light/dark themes match native DSH. No status dots, no shadows,
 * no bordered cards — rows and spacing carry the structure.
 */
export const MODEL_HUB_CSS = `
.dmh-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  box-sizing: border-box;
}
.dmh-root *, .dmh-root *::before, .dmh-root *::after { box-sizing: border-box; }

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
  margin-inline-start: 14px;
  border-inline-start: 2px solid var(--dsw-alias-border-l2);
}
.dmh-provider-sections { display: flex; flex-wrap: wrap; gap: 6px; }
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
.dmh-model-row { display: flex; flex-direction: column; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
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
.dmh-model-name { font-size: 13px; line-height: 20px; }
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
.dmh-model-drawer {
  margin: 0 0 10px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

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
.dmh-filter-pills, .dmh-preset-bar, .dmh-level-grid { display: flex; flex-wrap: wrap; gap: 6px; }

/* Forms */
.dmh-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 600px) { .dmh-form-grid { grid-template-columns: 1fr; } }
.dmh-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.dmh-label { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); }
.dmh-select {
  height: 36px;
  padding: 0 12px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  outline: none;
}
.dmh-protocol-trigger {
  width: 100%;
  min-height: 36px;
  justify-content: space-between;
  gap: 10px;
}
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
