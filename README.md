<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero.svg" />
  <img alt="dsh-model-hub" src=".github/assets/hero.svg" width="100%" />
</picture>
<p>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="src/core/types.ts"><img alt="11 Reverse Proxies" src="https://img.shields.io/badge/proxies-11_Magpie_adapters-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src=".github/assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <strong>简体中文</strong> ·
  <a href=".github/i18n/README.en.md">English</a> ·
  <a href=".github/i18n/README.ja.md">日本語</a> ·
  <a href=".github/i18n/README.de.md">Deutsch</a> ·
  <a href=".github/i18n/README.es.md">Español</a> ·
  <a href=".github/i18n/README.fr.md">Français</a> ·
  <a href=".github/i18n/README.pt.md">Português</a> ·
  <a href=".github/i18n/README.ru.md">Русский</a>
</p>
<p>
  <a href="#核心架构">01 核心架构</a> &nbsp;&nbsp;
  <a href="#安装与使用">02 安装与使用</a> &nbsp;&nbsp;
  <a href="#能力与界面">03 能力与界面</a> &nbsp;&nbsp;
  <a href="#生态联动">04 生态联动</a> &nbsp;&nbsp;
  <a href="#仓库结构">05 仓库结构</a>
</p>
</div>

面向 **DeepSeek Harness (DSH)** 的**模型选择重构与反代导入中心插件**。通过 `cordis.patch.yml` 接管原生「设置 → 模型」页并适配官方 `@deepseek-ai/dsh-client-ui-primitives` 组件，采用与 DSH 原生设置一致的主题色和分隔行布局，解决原设置页供应商杂乱、长模型列表反复滑动、思考强度与多模态配置繁琐且无自动推理的痛点，并内置 **11 个 Magpie 同款本地反代**（严格按 [`dsh-session-import`](https://github.com/DDNdles/dsh-session-import) 顺序排列），支持复用本机 Magpie / CLI 现有登录态或直接独立登录。

<p align="center">
  <img alt="模型中心与反代导入界面预览" src="docs/preview.zh.svg" width="100%" />
</p>

> **设计边界与致谢**：插件通过 `cordis.patch.yml` 接管原生 `models` 设置页（完整保留 `settings.models.provider-card` 与 `settings.models.footer` 子插槽，兼容 DeepSeek 账号登录与官方扩展）；本机凭证导入以只读方式拷贝至 `~/.dsh/dsh-model-hub/auth.json`，绝不修改 Magpie 或各 CLI 原文件。内置网关使用安装级随机 token，凭证文件的系统权限由操作系统和用户目录 ACL 决定；社区反代适配包与归属见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [LICENSE](LICENSE)。

<img alt="01" src=".github/assets/route-01.svg" width="100%" />

## 核心架构

| 层级 | 核心组件 | 职责说明 |
| --- | --- | --- |
| **智能能力引擎与精选目录** | `src/core/auto-config.ts` + `curated-providers.ts` + `types.ts` | 内置 10 大常用官方供应商精选目录（其余 30+ 折叠可搜）、11 路反代元数据（严格对齐 `dsh-session-import` 顺序），以及覆盖 DeepSeek / GPT-5·6 / Codex / Claude 4 / Gemini 2.5·3 / Qwen / GLM / MiniMax / Kimi 的思考强度、多模态与协议 `compat` 自动推理引擎 |
| **双栈反代运行时** | `src/host/opencode-runtime.ts` + `native-proxies.ts` | 纯 Node.js 24 运行时直接驱动 6 个 `@magpie-community/opencode-*-auth` 零依赖插件（覆盖 ZCode、Qoder、Qoder CN、WorkBuddy、WorkBuddy AI、Cursor、OpenCode、Kiro），并原生实现 Codex、Claude Code、Kimi Code 的 OAuth PKCE / 设备码登录、令牌自动续期与请求代理 |
| **嵌入式本地网关与凭证库** | `src/host/gateway.ts` + `auth-store.ts` | 仅监听 `127.0.0.1` 的轻量流式反代网关（默认 `3497`，冲突自动回退），原生支持 SSE 流透传与 `/v1/models` 发现；自动只读扫描 Magpie / Codex / Claude Code / Kimi CLI 登录态，一键导入至插件独立凭证库 |
| **原生重构设置页** | `src/client/ModelsHubSection.tsx` + `ProxyHubPanel.tsx` + `ModelRowCompact.tsx` | 复用 `@deepseek-ai/dsh-client-ui-primitives` 重构「设置 → 模型」，提供「已配置 / 本地反代 (11) / 添加供应商」三栏体验、限高可搜索紧凑模型表、单行一键视觉开关与快捷思考强度预设 |

<img alt="02" src=".github/assets/route-02.svg" width="100%" />

## 安装与使用

### 运行要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| <img alt="DSH" src=".github/assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | 同时兼容 CLI、Web 与 Desktop 客户端 |
| Node.js | `>= 24.0.0` | 原生 ESM 运行时与打包构建 |
| Magpie / 本地 CLI（可选） | — | 若本机已登录 Magpie、Codex、Claude Code 或 Kimi CLI，可一键只读导入登录态；也可完全独立在 DSH 内完成登录 |

### 安装插件

可从 [Releases](https://github.com/DDNdles/dsh-model-hub/releases) 下载已发布版本。下方命令从源码构建并安装 `0.1.8`：

```bash
git clone https://github.com/DDNdles/dsh-model-hub.git
cd dsh-model-hub
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**方式一：CLI / Web profile 安装**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-model-hub-0.1.8.tgz
node scripts/verify-profile.mjs --profile web
```

**方式二：Desktop 客户端安装**

在客户端 **设置 → 插件 → 从文件安装** 中选择 `.tgz` 包，或在客户端退出后使用内置 CLI 安装并重启：

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-model-hub-0.1.8.tgz"
node scripts/verify-profile.mjs --profile desktop
```

安装重启后打开 **设置 → 模型** 即可使用重构后的模型中心：

> 从 `0.1.6` 或更早版本升级到 `0.1.7` 或更高版本后，本地反代 URL 增加了安装级安全 token。请在「本地反代」页对已同步的路由重新点击一次「同步模型」，以更新旧的 `baseURL`。

1. 在 **已配置** 页点击任意供应商「管理模型」，通过搜索框与「全部 / 支持思考 / 多模态」快速定位模型，单行一键切换视觉、点击预设或档位配置思考强度，或点击 **✨ 一键智能配置** 自动补全全部模型。
2. 在 **本地反代** 页可直接「一键导入全部本机登录」或单独登录任意反代，再点击「同步模型」将其写入 DSH `llm-pi-ai` 配置（自动补全思考强度、视觉输入与上下文窗口）。
3. 在 **添加供应商** 页通过 10 大精选官方品牌卡片一键接入，或展开完整官方目录 / 创建自定义兼容接口。

<img alt="03" src=".github/assets/route-03.svg" width="100%" />

## 能力与界面

| 原有痛点 / 能力 | 位置 | 解决方式与特性说明 |
| --- | --- | --- |
| **精选常用供应商卡片** | 设置 → 模型 → 添加供应商 | 彻底取代 40+ 杂乱原生 `<select>`：首屏仅展示 10 个高频官方品牌卡片，其余 30+ 折叠为可搜索标签，自定义兼容协议独立分栏 |
| **紧凑可搜索模型列表** | 设置 → 模型 → 管理模型 | 限高滚动容器（`320px`）+ 实时搜索 +「全部 / 支持思考 / 多模态」筛选，40px 单行高密度呈现，点击单模型按需展开详情抽屉 |
| **一键思考强度与多模态** | 模型单行 & 详情抽屉 | 单行直接点击「视觉 / 纯文本」芯片切换图片输入；思考强度支持快捷预设（关闭 / 标准 / 扩展 / 旗舰 / DeepSeek / Claude / Gemini）与逐档位芯片勾选，自动遵守 Gemini 等协议约束 |
| **自动推理思考与多模态** | 导入同步 & 一键补全按钮 | 融合上游元数据、本机模型目录与多家族启发式规则，发现/同步/快速添加模型时自动填充 `reasoningEfforts`、`input: ['text','image']`、`contextWindow` 与 `compat` |
| **11 路 Magpie 同款反代** | 设置 → 模型 → 本地反代 | 严格按 `dsh-session-import` 顺序排列并复用同款官方 SVG 品牌图标，支持自动探测导入 Magpie / CLI 凭证、OAuth PKCE / 设备码 / API Key 登录与本地回环网关流式代理 |

<img alt="04" src=".github/assets/route-04.svg" width="100%" />

## 生态联动

`dsh-model-hub` 写入标准 `llm-pi-ai.providers.<route>` 配置并保留全部官方扩展插槽，与 DSH 原生功能及社区插件无缝协同：

- **与原生 `/model` 切换器、思考强度选择器、多模态粘贴与子智能体无缝互通**：所有同步后的反代模型与智能补全配置均写入标准 DSH 设置，无需修改任何对话链路即可在主对话、子智能体与 [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) 中直接使用。
- **与 [`dsh-session-import`](https://github.com/DDNdles/dsh-session-import)、[`dsh-usage`](https://github.com/DDNdles/dsh-usage) 体验统一**：11 个本地反代严格沿用 `dsh-session-import` 的顺序与官方品牌图标，所有通过内置反代网关完成的对话均正常计入 DSH 原生会话日志与 `dsh-usage` 统计。

<img alt="05" src=".github/assets/route-05.svg" width="100%" />

## 仓库结构

```text
dsh-model-hub/
├── src/
│   ├── core/                     # 纯领域引擎：11 反代元数据（对齐 dsh-session-import）、精选官方供应商、思考与多模态自动推理引擎
│   ├── host/                     # Cordis 插件入口、OpenCode 认证插件运行时、Codex/Claude/Kimi 原生反代、本地回环流式网关与 Typert RPC
│   └── client/                   # 基于 @deepseek-ai/dsh-client-ui-primitives 的重构设置页、11 反代面板、紧凑模型行与 11 枚官方 SVG 品牌图标
├── locale/                       # 8 门 DSH 界面语言包（zh / en / ja / de / es / fr / pt / ru）
├── docs/                         # DSH 插件详情页文档与矢量预览图（DETAIL.zh.md / DETAIL.md / preview*.svg）
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 5 个测试套件（自动配置、凭证与网关、OAuth、RPC 权限、打包激活校验）
```

<details>
<summary>展开查看内置的 11 个 Magpie 同款反代（按 dsh-session-import 顺序）</summary>

| 顺序 | 名称 | 路由 ID | 协议 | 登录与凭证来源 |
| --- | --- | --- | --- | --- |
| 1 | **OpenAI Codex** | `proxy-codex` | `openai-responses` | ChatGPT OAuth PKCE / 导入 `~/.codex/auth.json` 或 Magpie |
| 2 | **ZCode** | `proxy-zcode` | `anthropic-messages` | `@magpie-community/opencode-zcode-auth` / 导入 Magpie |
| 3 | **Qoder** | `proxy-qoder` | `openai-completions` | `@magpie-community/opencode-qoder-auth` (`qoder.com`) / 导入 Magpie |
| 4 | **Qoder CN** | `proxy-qodercn` | `openai-completions` | `@magpie-community/opencode-qoder-auth` (`qoder.cn`) / 导入 Magpie |
| 5 | **WorkBuddy** | `proxy-workbuddy` | `openai-completions` | `@magpie-community/opencode-workbuddy-auth`（国内版）/ 导入 Magpie |
| 6 | **WorkBuddy AI** | `proxy-workbuddy-intl` | `openai-completions` | `@magpie-community/opencode-workbuddy-auth`（国际版）/ 导入 Magpie |
| 7 | **Claude Code** | `proxy-claude-code` | `anthropic-messages` | Claude Pro/Max OAuth PKCE / 导入 `~/.claude/.credentials.json` 或 Magpie |
| 8 | **Cursor** | `proxy-cursor` | `openai-completions` | `@magpie-community/opencode-cursor-auth` / 导入 Magpie |
| 9 | **OpenCode** | `proxy-opencode` | `openai-completions` | `@magpie-community/opencode-zen-free-auth`（免登录即用） |
| 10 | **Kiro** | `proxy-kiro` | `openai-completions` | `@magpie-community/opencode-kiro-auth` / 导入 Magpie |
| 11 | **Kimi Code** | `proxy-kimi-code` | `openai-completions` | Kimi Code 设备码 OAuth / API Key / 导入 `~/.kimi/credentials` |

</details>
