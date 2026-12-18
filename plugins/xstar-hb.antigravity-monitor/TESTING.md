# 本地校验与试装说明

所有测试均使用合成数据（`fixtures/sample-progress.json`），不包含真实会话内容。

## 1. 静态检查与默认 `--plugin-test`

在插件仓根目录运行：

```powershell
python scripts/submission.py main HEAD

$island = 'G:\Daozai\daozai.exe'
$manifest = (Resolve-Path '.\plugins\xstar-hb.antigravity-monitor\plugin.json').Path
& $island --plugin-test $manifest | Out-Host
$LASTEXITCODE
```

## 2. 使用合成数据核对各边界状态

可使用 `fixtures/sample-progress.json` 构造以下输入并传入 `--plugin-test --input`：

1. **未授权**：`sources.default = { status: "unconfigured" }` → 详情与常驻均显示「等待授权」。
2. **正常读数**：`sources.default = { status: "ready", text: <sample-progress.json> }`，`now = 1797520005000` → 详情与常驻均显示 `1 在跑` 与对应指标。
3. **缺少时间戳 / 未来时间戳**：删去 `updatedAt` 或设为 `now + 120000` → 详情与常驻统一显示 `offline` / 「快照无效」，不展示「在跑」或旧上下文。
4. **快照过期（> 3 分钟）**：`now = updatedAt + 300000` → 详情与常驻统一显示 `offline` / 「快照已过期」，不把旧上下文或计数当实时值。
5. **单项状态一致性（运行 / 等待 / 出错 / 完成 / 空闲）**：分别构造单项 `running`、`attention`、`error`、`done` 和空 `tasks: []` 快照 → 详情顶栏、常驻胶囊与外层 `status.state`（依次为 `running` / `paused` / `error` / `succeeded` / `idle`）保持一致，不把等待算进运行数。
6. **混合任务状态保留**：构造 `running + attention`、`running + error`、`running + attention + error + done` 混合快照 → 详情、常驻胶囊（`full` / `compact`）与外层 `status` 均保留等待/失败提示，且仅统计真实 `running` 数量。
7. **子代理空项容错**：在 `tasks[0].subagents` 中插入 `null`、数字或非对象项 → 自动跳过，不导致刷新失败。
8. **来源不可用与恢复**：先传 `{ status: "error" }` 显示「来源不可用」，再传新时间戳的 `ready` 快照恢复正常。

## 3. 核对桥接发布包与本目录源码一致

下载固定发布包并核对 ZIP 与包内每个文件的 SHA-256，与 `fixtures/SHA256SUMS.txt`、`fixtures/SOURCES.json` 及 `fixtures/bridge/` 逐字节一致：

- 发布包：`https://github.com/Xstar-hb/daozai-antigravity-bridge/releases/download/v1.0.2/AntigravityMonitor-Bridge-1.0.2-Windows.zip`
- ZIP SHA-256：`3d68b7f9891de66dba6ffbcb17bec8a2f2ee3ee3857e1d64faae3aeed3c2f425`
- 对应提交：`58bd32717022b06307567142c5e54b272d3ce536`
