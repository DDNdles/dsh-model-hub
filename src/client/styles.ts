export const MODEL_HUB_CSS = `
.dmh-root {
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--text-primary, inherit);
  font-size: 13px;
  line-height: 1.5;
}

.dmh-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.dmh-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.dmh-subtitle {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--text-secondary, rgba(128, 128, 128, 0.9));
}

.dmh-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px;
  border-radius: 10px;
  background: var(--bg-secondary, rgba(128, 128, 128, 0.08));
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.16));
  flex-wrap: wrap;
}

.dmh-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--text-secondary, rgba(128, 128, 128, 0.9));
  padding: 6px 12px;
  border-radius: 7px;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: background 0.14s ease, color 0.14s ease;
}

.dmh-tab:hover {
  color: var(--text-primary, inherit);
  background: var(--bg-tertiary, rgba(128, 128, 128, 0.09));
}

.dmh-tab--active {
  background: var(--bg-primary, #ffffff);
  color: var(--text-primary, inherit);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.dmh-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: var(--bg-tertiary, rgba(128, 128, 128, 0.14));
  color: var(--text-secondary, inherit);
}

.dmh-badge--ok {
  background: rgba(16, 163, 127, 0.14);
  color: #10a37f;
}

.dmh-badge--accent {
  background: rgba(58, 123, 224, 0.14);
  color: #3a7be0;
}

.dmh-badge--warn {
  background: rgba(245, 158, 11, 0.14);
  color: #d97706;
}

.dmh-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.18));
  background: var(--bg-secondary, rgba(128, 128, 128, 0.06));
  flex-wrap: wrap;
}

.dmh-banner--success {
  border-color: rgba(16, 163, 127, 0.32);
  background: rgba(16, 163, 127, 0.08);
}

.dmh-banner--error {
  border-color: rgba(239, 68, 68, 0.35);
  background: rgba(239, 68, 68, 0.08);
  color: #ef4444;
}

.dmh-banner--warn {
  border-color: rgba(245, 158, 11, 0.42);
  background: rgba(245, 158, 11, 0.1);
  color: #b45309;
}

.dmh-provider-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dmh-card {
  border-radius: 12px;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.18));
  background: var(--bg-primary, transparent);
  overflow: hidden;
  transition: border-color 0.15s ease;
}

.dmh-card:hover {
  border-color: rgba(58, 123, 224, 0.35);
}

.dmh-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 14px;
  cursor: pointer;
}

.dmh-card-head-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.dmh-card-name {
  font-weight: 600;
  font-size: 13.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dmh-card-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--text-secondary, rgba(128, 128, 128, 0.85));
}

.dmh-card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.dmh-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: rgba(148, 163, 184, 0.6);
}

.dmh-dot--ok {
  background: #10a37f;
  box-shadow: 0 0 0 3px rgba(16, 163, 127, 0.18);
}

.dmh-dot--warn {
  background: #f59e0b;
}

.dmh-card-body {
  border-top: 1px solid var(--border-primary, rgba(128, 128, 128, 0.14));
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--bg-secondary, rgba(128, 128, 128, 0.03));
}

.dmh-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}

.dmh-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dmh-label {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--text-secondary, rgba(128, 128, 128, 0.9));
}

.dmh-select {
  height: 32px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.25));
  background: var(--bg-primary, transparent);
  color: var(--text-primary, inherit);
  font-size: 12.5px;
}

/* Compact searchable model list (solves Pain Point #2) */
.dmh-models-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.dmh-models-search {
  flex: 1;
  min-width: 170px;
}

.dmh-filter-pills {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.dmh-models-scroll {
  max-height: 320px;
  overflow-y: auto;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.16));
  border-radius: 9px;
  background: var(--bg-primary, transparent);
  display: flex;
  flex-direction: column;
}

.dmh-model-row {
  border-bottom: 1px solid var(--border-primary, rgba(128, 128, 128, 0.11));
}

.dmh-model-row:last-child {
  border-bottom: none;
}

.dmh-model-row-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  min-height: 40px;
}

.dmh-model-row-main:hover {
  background: var(--bg-secondary, rgba(128, 128, 128, 0.05));
}

.dmh-model-id-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.dmh-model-name {
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dmh-model-id {
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--text-secondary, rgba(128, 128, 128, 0.85));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dmh-model-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.dmh-chip {
  appearance: none;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.22));
  background: transparent;
  color: var(--text-secondary, rgba(128, 128, 128, 0.9));
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: all 0.12s ease;
}

.dmh-chip:hover {
  border-color: rgba(58, 123, 224, 0.45);
  color: var(--text-primary, inherit);
}

.dmh-chip--on {
  border-color: rgba(58, 123, 224, 0.42);
  background: rgba(58, 123, 224, 0.12);
  color: #3a7be0;
}

.dmh-chip--vision {
  border-color: rgba(16, 163, 127, 0.42);
  background: rgba(16, 163, 127, 0.12);
  color: #10a37f;
}

.dmh-model-drawer {
  padding: 10px 12px 12px;
  border-top: 1px dashed var(--border-primary, rgba(128, 128, 128, 0.18));
  background: var(--bg-secondary, rgba(128, 128, 128, 0.04));
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.dmh-preset-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.dmh-level-grid {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

/* Curated Official Provider Tiles (solves Pain Point #1) */
.dmh-curated-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 8px;
}

.dmh-provider-tile {
  appearance: none;
  text-align: left;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.18));
  background: var(--bg-primary, transparent);
  color: inherit;
  border-radius: 10px;
  padding: 10px 11px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  transition: border-color 0.14s ease, transform 0.12s ease, background 0.14s ease;
}

.dmh-provider-tile:hover {
  border-color: rgba(58, 123, 224, 0.5);
  background: var(--bg-secondary, rgba(58, 123, 224, 0.04));
}

.dmh-provider-tile--selected {
  border-color: #3a7be0;
  background: rgba(58, 123, 224, 0.08);
}

.dmh-tile-icon {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  color: #ffffff;
  flex-shrink: 0;
}

.dmh-tile-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dmh-tile-title {
  font-weight: 600;
  font-size: 12.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dmh-tile-sub {
  font-size: 11px;
  color: var(--text-secondary, rgba(128, 128, 128, 0.85));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Reverse-Proxy 11-card Hub */
.dmh-proxy-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(265px, 1fr));
  gap: 10px;
}

.dmh-proxy-card {
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.18));
  background: var(--bg-primary, transparent);
  border-radius: 11px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.15s ease;
}

.dmh-proxy-card--connected {
  border-color: rgba(16, 163, 127, 0.36);
}

.dmh-proxy-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.dmh-proxy-identity {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.dmh-proxy-logo-box {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--bg-secondary, rgba(128, 128, 128, 0.08));
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.14));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.dmh-logo {
  display: block;
  flex-shrink: 0;
}

.dmh-proxy-desc {
  margin: 0;
  font-size: 11.5px;
  color: var(--text-secondary, rgba(128, 128, 128, 0.9));
  line-height: 1.4;
}

.dmh-proxy-footer {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 4px;
}

.dmh-modal-scroll {
  max-height: 340px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 1px solid var(--border-primary, rgba(128, 128, 128, 0.16));
  border-radius: 8px;
  padding: 6px;
}

.dmh-code-box {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-align: center;
  padding: 12px;
  border-radius: 8px;
  background: var(--bg-secondary, rgba(58, 123, 224, 0.08));
  border: 1px dashed rgba(58, 123, 224, 0.45);
  color: #3a7be0;
  user-select: all;
}

.dmh-link {
  color: #3a7be0;
  word-break: break-all;
  font-size: 12px;
  text-decoration: underline;
}

.dmh-danger-button {
  color: #c62828;
  border-color: rgba(198, 40, 40, 0.45);
}

.dmh-row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.dmh-muted {
  color: var(--text-secondary, rgba(128, 128, 128, 0.85));
  font-size: 12px;
}
`;
