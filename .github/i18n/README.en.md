<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-model-hub" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="../../package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="../../src/core/types.ts"><img alt="11 Reverse Proxies" src="https://img.shields.io/badge/proxies-11_Magpie_adapters-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src="../assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <a href="../../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#install--usage">02 Install &amp; Usage</a> &nbsp;&nbsp;
  <a href="#capabilities--ui">03 Capabilities &amp; UI</a> &nbsp;&nbsp;
  <a href="#ecosystem-integration">04 Integration</a> &nbsp;&nbsp;
  <a href="#repository-layout">05 Repository</a>
</p>
</div>

**Redesigned Models settings hub and 11-provider reverse-proxy importer for DeepSeek Harness (DSH).** Replaces the default Models settings page cleanly via `cordis.patch.yml` using official `@deepseek-ai/dsh-client-ui-primitives` components—bringing curated popular providers, a compact searchable model list, one-click vision & thinking-effort auto-configuration, and **11 built-in Magpie reverse proxies** ordered identically to [`dsh-session-import`](https://github.com/DDNdles/dsh-session-import).

<p align="center">
  <img alt="Model Hub UI preview" src="../../docs/preview.svg" width="100%" />
</p>

> **Design scope & attribution**: Reversible replacement via `cordis.patch.yml` (preserving `settings.models.provider-card` and `settings.models.footer` child slots); uninstalling restores the stock page immediately. Local credential imports copy read-only into `~/.dsh/dsh-model-hub/auth.json` (`0600`) without touching Magpie or CLI files. See [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

| Layer | Core Components | Responsibility |
| --- | --- | --- |
| **Auto-Config & Curated Catalog** | `src/core/auto-config.ts` + `curated-providers.ts` + `types.ts` | Curated 10 popular official providers (30+ more collapsed & searchable), 11 reverse-proxy definitions in `dsh-session-import` order, and automatic thinking/vision/capacity/compat inference across DeepSeek, GPT-5/6, Codex, Claude 4, Gemini 2.5/3, Qwen, GLM, MiniMax, and Kimi |
| **Dual Reverse-Proxy Runtime** | `src/host/opencode-runtime.ts` + `native-proxies.ts` | Pure Node.js 24 runtime hosting all 6 zero-dep `@magpie-community/opencode-*-auth` packages plus native OAuth PKCE / device-code proxy handlers for Codex, Claude Code, and Kimi Code |
| **Embedded Loopback Gateway** | `src/host/gateway.ts` + `auth-store.ts` | Local `127.0.0.1` streaming reverse-proxy gateway (`3497` with automatic fallback), `/v1/models` discovery, and read-only local credential detection/import from Magpie and local CLIs |
| **Refactored Native UI** | `src/client/ModelsHubSection.tsx` + `ProxyHubPanel.tsx` + `ModelRowCompact.tsx` | Built on `@deepseek-ai/dsh-client-ui-primitives` with `Configured / Local Proxies (11) / Add Provider` tabs, compact searchable rows, one-click vision chips, and quick thinking-effort presets |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Install & Usage

### Requirements

| Dependency | Requirement | Notes |
| --- | --- | --- |
| <img alt="DSH" src="../assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | Compatible with CLI, Web, and Desktop clients |
| Node.js | `>= 24.0.0` | Native ESM runtime and build toolchain |
| Magpie / Local CLIs (optional) | — | Existing Magpie, Codex, Claude Code, or Kimi logins can be imported read-only in one click; standalone sign-in also works without Magpie |

### Installation

```bash
git clone https://github.com/DDNdles/dsh-model-hub.git
cd dsh-model-hub
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**Option 1: CLI / Web profile**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-model-hub-0.1.9.tgz
node scripts/verify-profile.mjs --profile web
```

**Option 2: Desktop client**

Choose the `.tgz` in **Settings → Plugins → Install from file**, or install via the bundled CLI after closing Desktop:

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-model-hub-0.1.9.tgz"
node scripts/verify-profile.mjs --profile desktop
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Capabilities & UI

| Capability / Fix | Location | Details |
| --- | --- | --- |
| **Curated Official Provider Grid** | Settings → Models → Add Provider | Replaces the 40+ native `<select>` with 10 popular brand tiles, a collapsible searchable extended catalog, and a dedicated Custom Compatible form |
| **Compact Searchable Model List** | Settings → Models → Manage | Bounded `320px` scrollable table with live search, `All / Reasoning / Vision` filter chips, and single-row expansion |
| **One-Click Vision & Thinking Presets** | Model Row & Detail Drawer | Toggle image input in one click; pick thinking presets (`Off / Standard / Extended / Full / DeepSeek / Claude / Gemini`) or toggle level chips with automatic protocol compliance |
| **Automatic Thinking & Vision Config** | Discovery, Sync & Batch Button | Infers `reasoningEfforts`, `input: ['text', 'image']`, `contextWindow`, and `compat` automatically on import or via one-click **Auto-Configure All** |
| **11 Magpie Reverse Proxies** | Settings → Models → Local Proxies | Ordered identically to `dsh-session-import` with official SVG brand logos, one-click local login import, browser/device-code sign-in, and one-click DSH model sync |

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Ecosystem Integration

All synced routes write standard `llm-pi-ai.providers.<route>` entries so every imported model works natively in DSH's `/model` switcher, composer thinking-effort selector, multimodal image paste, subagents, [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow), and [`dsh-usage`](https://github.com/DDNdles/dsh-usage).

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository Layout

```text
dsh-model-hub/
├── src/
│   ├── core/                     # Domain engine: 11 proxy definitions, curated official providers, smart thinking/vision auto-config
│   ├── host/                     # Cordis host entry, OpenCode auth runtime, Codex/Claude/Kimi native proxies, loopback gateway & RPC
│   └── client/                   # Refactored Models page built with @deepseek-ai/dsh-client-ui-primitives & 11 official brand SVGs
├── locale/                       # 8 DSH UI locales (zh / en / ja / de / es / fr / pt / ru)
├── docs/                         # DSH plugin detail docs and vector previews (DETAIL.zh.md / DETAIL.md / preview*.svg)
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 4 Vitest suites (auto-config & ordering, local auth & gateway, RPC auth, install-context)
```
