/**
 * Native DSH settings stylesheet strictly using `--dsw-alias-*` tokens
 * and `@deepseek-ai/dsh-client-ui-primitives` controls.
 *
 * Follows DSH's official ModelsSection layering:
 *   - Cards use `--dsw-alias-settings-card-fill` + `--dsw-alias-settings-card-stroke` + `--dsw-radius-xl`
 *   - Inset editing surfaces use `--dsw-alias-bg-module-platform` + `--dsw-radius-lg` (no double borders)
 */
export const MODEL_HUB_CSS = `
.dmh-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  padding-bottom: 28px;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
  box-sizing: border-box;
}

.dmh-root *,
.dmh-root *::before,
.dmh-root *::after {
  box-sizing: border-box;
}

/* Top navigation */
.dmh-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 14px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  flex-wrap: wrap;
}

.dmh-tab-body {
  padding-top: 14px;
}

/* Layout helpers */
.dmh-stack {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.dmh-stack--tight {
  gap: 6px;
}

.dmh-grow {
  flex: 1 1 180px;
  min-width: 0;
}

.dmh-actions-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.dmh-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dmh-inline-form {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dmh-pill-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

/* Feedback alerts */
.dmh-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-lg, var(--dsw-radius-md));
  background: var(--dsw-alias-bg-module-platform);
  font-size: 13px;
  line-height: 19px;
}

.dmh-alert-text {
  flex: 1;
  min-width: 0;
}

.dmh-alert--error {
  color: var(--dsw-alias-state-error-primary);
}

.dmh-alert--warn {
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-secondary));
}

.dmh-alert--success {
  color: var(--dsw-alias-state-success-primary, var(--dsw-alias-label-primary));
}

/* Empty states */
.dmh-empty {
  padding: 24px 12px;
  text-align: center;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}

.dmh-empty-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 32px 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-xl, var(--dsw-radius-md));
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-module-platform));
  text-align: center;
}

.dmh-muted {
  margin: 0;
  font-size: 12.5px;
  line-height: 19px;
  color: var(--dsw-alias-label-secondary);
}

/* Provider card stack (aligned with native DSH ModelsSection.rowCard) */
.dmh-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dmh-provider-item {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-xl, 12px);
  background: var(--dsw-alias-settings-card-fill, transparent);
  transition: transform 220ms cubic-bezier(0.2, 0.75, 0.25, 1), border-color 140ms ease, background-color 140ms ease;
}

.dmh-provider-item--dragging {
  opacity: 0.45;
}

.dmh-provider-item--drop-target {
  border-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-label-secondary));
  background: var(--dsw-alias-bg-module-platform);
}

@media (prefers-reduced-motion: reduce) {
  .dmh-provider-item {
    transition: none;
  }
}

.dmh-provider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: -4px -6px;
  padding: 4px 6px;
  border-radius: var(--dsw-radius-md);
  cursor: pointer;
  transition: background-color 140ms ease;
}

@media (hover: hover) {
  .dmh-provider-head:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dmh-provider-head[draggable='true'] {
  cursor: grab;
}

.dmh-provider-head[draggable='true']:active {
  cursor: grabbing;
}

.dmh-provider-identity,
.dmh-proxy-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

/* Crisp 30px icon container without double-wrapping SVG */
.dmh-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: var(--dsw-radius-sm, 8px);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
}

.dmh-avatar-monogram {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
}

.dmh-logo {
  display: inline-block;
  flex-shrink: 0;
}

.dmh-row-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.dmh-row-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.dmh-row-title {
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dmh-row-sub {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dmh-chevron {
  display: inline-flex;
  color: var(--dsw-alias-label-secondary);
  transition: transform 150ms ease;
}

.dmh-chevron--open {
  transform: rotate(180deg);
}

.dmh-icon-btn {
  width: 28px;
  padding: 0;
}

.dmh-icon-btn--danger:hover:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
  background: var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-interactive-bg-hover));
}

.dmh-danger-btn {
  color: var(--dsw-alias-state-error-primary);
}

.dmh-inline-error-wrap {
  padding-top: 2px;
}

.dmh-field-error {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}

/* Inset editing surface (DSH native .editor pattern: filled module, no extra border) */
.dmh-provider-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: var(--dsw-radius-lg, 10px);
  background: var(--dsw-alias-bg-module-platform);
}

.dmh-drawer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.dmh-drawer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.dmh-dirty-hint {
  font-size: 12px;
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-label-secondary));
}

/* Compact bounded scrollable model list */
.dmh-model-list {
  display: flex;
  flex-direction: column;
  max-height: 320px;
  overflow-y: auto;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-page)));
}

.dmh-model-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  min-width: 0;
}

.dmh-model-row:last-child {
  border-bottom: none;
}

.dmh-model-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.dmh-model-row--readonly .dmh-model-main {
  cursor: default;
}

.dmh-model-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.dmh-model-name {
  font-size: 13px;
  font-weight: 500;
  line-height: 19px;
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dmh-model-id {
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dmh-model-controls {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.dmh-mini-pill {
  height: 24px;
  padding: 0 8px;
  font-size: 11.5px;
}

.dmh-thinking-pill {
  max-width: 148px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dmh-load-more {
  display: flex;
  justify-content: center;
  padding: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

/* Gateway bar & Proxy cards */
.dmh-gateway-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-lg, var(--dsw-radius-md));
  background: var(--dsw-alias-bg-module-platform);
  flex-wrap: wrap;
}

.dmh-gateway-info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.dmh-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}

.dmh-status-dot--live {
  background: var(--dsw-alias-state-success-primary);
}

.dmh-gateway-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.dmh-gateway-url {
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

.dmh-proxy-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-xl, 12px);
  background: var(--dsw-alias-settings-card-fill, transparent);
}

.dmh-account-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 2px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dmh-account-row:last-child {
  border-bottom: none;
}

/* Add custom provider card (matching native DSH .rowCard) */
.dmh-add-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-xl, 12px);
  background: var(--dsw-alias-settings-card-fill, transparent);
}

/* Forms & native Menu selector */
.dmh-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.dmh-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.dmh-field--full {
  grid-column: 1 / -1;
}

.dmh-label {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.dmh-selector {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-page)));
  font: inherit;
  font-size: 13.5px;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  transition: background-color 140ms ease;
}

@media (hover: hover) {
  .dmh-selector:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dmh-selector:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.dmh-selector-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dmh-option-menu {
  max-width: min(360px, calc(100vw - 24px));
}

.dmh-menu-opt {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.dmh-menu-opt-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}

.dmh-menu-opt-hint {
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
}

/* Modal internals */
.dmh-modal-sections {
  display: flex;
  flex-direction: column;
}

.dmh-modal-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.dmh-modal-section:first-child {
  padding-top: 2px;
}

.dmh-modal-section:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}

.dmh-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.dmh-section-label {
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}

.dmh-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 4px;
}

.dmh-setting-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dmh-setting-title {
  font-size: 13.5px;
  color: var(--dsw-alias-label-primary);
}

.dmh-setting-hint {
  font-size: 12px;
  line-height: 17px;
  color: var(--dsw-alias-label-secondary);
}

.dmh-switch-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.dmh-modal-footer-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  flex-wrap: wrap;
}

.dmh-method-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dmh-picker-scroll {
  display: flex;
  flex-direction: column;
  max-height: 360px;
  overflow-y: auto;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}

.dmh-picker-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  min-width: 0;
}

.dmh-picker-row:last-child {
  border-bottom: none;
}

.dmh-picker-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  flex: 1;
}

.dmh-picker-tags {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.dmh-code-box {
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-align: center;
  word-break: break-all;
}

.dmh-link {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  text-decoration: underline;
  text-underline-offset: 2px;
  word-break: break-all;
  cursor: pointer;
}

@media (max-width: 560px) {
  .dmh-form-grid {
    grid-template-columns: 1fr;
  }

  .dmh-model-row,
  .dmh-proxy-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .dmh-model-controls {
    width: 100%;
    justify-content: flex-end;
  }
}
`;
