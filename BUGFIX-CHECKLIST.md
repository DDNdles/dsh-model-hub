# dsh-model-hub bugfix checklist

现象：模型设置页弹出 `cannot get property "remote.session" without inject`。

| 检查项 | 预期 | 实际 | 结果 |
| --- | --- | --- | --- |
| 根因定位 | 不再直接读取未声明的 `ctx.remote.session` | `ModelsHubSection` 改用 `ctx.get('remote.session')` | ✅ |
| OAuth 防 CSRF | Codex/Claude 错误 state 不得换取凭证 | 两条路径均校验 state；回归测试覆盖 | ✅ |
| 网关认证 | 未持有安装级 token 的路由请求不得转发 | `/t/<token>/p/...`；错误 token 返回 404 | ✅ |
| 网关边界 | 大 body、敏感头、响应长度头、畸形 URL 有防护 | 32 MiB 上限、清理敏感头和 `content-length` | ✅ |
| 官方 primitives | 使用官方组件但类型与导入集中管理 | `ui-primitives.ts` 适配层、真实属性约束、注入声明 | ✅ |
| 设置一致性 | revision 保护写入，失败不留下本次新建凭证 | `llm-pi-ai` 写入统一传 revision；失败回滚新凭证 | ✅ |
| 无 session remote | 设置页仍能完成供应商快照加载 | `loadModelCatalog()` 返回 `{ ok: false }` | ✅ |
| session remote 可用 | 读取模型目录并保留 `groups` | 独立单测覆盖 | ✅ |
| session remote 失败 | 目录请求失败不影响设置页 | 独立单测覆盖 | ✅ |
| 构建与类型检查 | host/client bundle、TypeScript 通过 | `npm.cmd run verify` 通过 | ✅ |
| 全量回归 | 现有测试与新增测试通过 | 5 文件 / 19 测试通过 | ✅ |
| 打包上下文激活 | tarball 在最小 DSH Context 中可激活 | `verify-profile --context --json` 通过 | ✅ |
| 已安装包同步 | desktop profile 中的 bundle 与本地构建一致 | desktop 0.1.10 清单通过；前端改动需重启后加载 | ✅ |
| 安装状态 | desktop profile 指向修复版本 | 已安装 0.1.10 tarball；桌面重启后加载新版 client | ✅ |
| 设置页视觉更新 | 按本轮截图删除目录、替换协议菜单并清理文案 | 0.1.10 已安装；待重启桌面目视确认 | ⏳ |
| 已配置排序 | 拖放供应商后顺序持久化 | 浏览器本地存储保存顺序；待重启桌面操作确认 | ⏳ |
| 重复 DeepSeek 与标签 | 隐藏独立 DeepSeek API 行和模型数量，仅保留协议 | 前端过滤 `deepseek` / `deepseek-official`；协议仍展示 | ✅ |
| 添加供应商页面 | 移除官方接口目录，仅保留自定义兼容表单 | 已删除目录列表；协议使用官方 `Menu`；文案已按截图调整 | ✅ |
| OpenCode 模型同步 | Zen Free 公共目录可被发现 | 调用模型发现时传入公开 API 凭证并有回归测试 | ✅ |
