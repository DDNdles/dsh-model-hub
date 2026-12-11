# dsh-model-hub bugfix checklist

现象：模型设置页弹出 `cannot get property "remote.session" without inject`。

| 检查项 | 预期 | 实际 | 结果 |
| --- | --- | --- | --- |
| 根因定位 | 不再直接读取未声明的 `ctx.remote.session` | `ModelsHubSection` 改用 `ctx.get('remote.session')` | ✅ |
| 无 session remote | 设置页仍能完成供应商快照加载 | `loadModelCatalog()` 返回 `{ ok: false }` | ✅ |
| session remote 可用 | 读取模型目录并保留 `groups` | 独立单测覆盖 | ✅ |
| session remote 失败 | 目录请求失败不影响设置页 | 独立单测覆盖 | ✅ |
| 构建与类型检查 | host/client bundle、TypeScript 通过 | `npm.cmd run verify` 通过 | ✅ |
| 全量回归 | 现有测试与新增测试通过 | 5 文件 / 17 测试通过 | ✅ |
| 打包上下文激活 | tarball 在最小 DSH Context 中可激活 | `verify-profile --context --json` 通过 | ✅ |
| 已安装包同步 | desktop profile 中的 bundle 与本地构建一致 | desktop 0.1.6 清单通过；host/client SHA-256 与本地一致 | ✅ |
| 安装状态 | desktop profile 指向修复版本 | 已安装 0.1.6 tarball；桌面已运行，需重启后加载新版 client | ✅ |
