![Redesigned Models Settings and 11 Local Reverse Proxies preview](preview.svg)

## Highlights

- **Custom Compatible Providers**: Configure a route ID, display name, supported DSH protocol, Base URL, and API key with the official DSH menu component.
- **Provider Reordering**: Drag configured provider rows to persist a custom order in the current client.
- **Compact Searchable Model List**: Built strictly with official `@deepseek-ai/dsh-client-ui-primitives` and native DSH settings cards. Bounded scrollable model list with instant search and `All / Reasoning / Vision` filter pills so large model catalogs never turn into endless vertical scrolling.
- **One-Click Thinking Effort & Multimodal Auto-Config**: Toggle image input directly on each row, open the model configuration modal for quick thinking presets (`Off / Standard / Extended / Flagship`) or individual effort pills, and automatically infer `reasoningEfforts`, vision modalities, context windows, and protocol `compat` flags on import or via one-click batch auto-configure.
- **11 Built-In Magpie Reverse Proxies**: Ordered identically to `dsh-session-import` (**Codex, ZCode, Qoder, Qoder CN, WorkBuddy, WorkBuddy AI, Claude Code, Cursor, OpenCode, Kiro, Kimi Code**), backed by an embedded local loopback gateway with safe read-only import of existing local Magpie/CLI logins or standalone OAuth/device-code/API-key sign-in.
