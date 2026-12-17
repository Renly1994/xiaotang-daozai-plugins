# Antigravity 任务监控

## 用途

在状态详情页查看本机 Antigravity 的任务进度、上下文与子代理。每个任务展示步骤进度环或上下文占比、当前阶段与焦点、模型及推理等级、耗时与估算速率，底部绘制趋势曲线，父会话下方缩进显示子代理状态，并支持在岛上常驻胶囊中查看活跃数与用时。

## 启用

安装后在「设置 → 插件 → 已安装」启用。停用插件或关闭状态详情页后，岛仔立即撤下内容并停止读取；卸载时可选择保留或清除插件设置。本插件完全离线运行，不访问网络。

首次使用前需先运行配套本机桥接器生成 `progress.json`：

1. 从桥接器仓库 [Xstar-hb/daozai-antigravity-bridge](https://github.com/Xstar-hb/daozai-antigravity-bridge) 的 Releases 下载并完整解压到固定文件夹（本机需已安装 Node.js 18+，无需额外依赖）。
2. 双击 `bridge\setup-bridge.cmd`，按提示选择是否开机静默自启；脚本会自动启动桥接器，并将 `progress.json` 路径复制到剪贴板。
3. 回到岛仔「设置 → Antigravity 任务监控 → 授权数据源」，选择并授权读取该 `progress.json`（在选文件窗口按 `Ctrl+V` 可直接粘贴路径）。

手动命令行启停方式：

```powershell
node .\bridge\bridge.js         # 前台启动，每 3 秒刷新 progress.json
node .\bridge\bridge.js --once  # 仅生成一次快照后退出
```

日常启停与自启管理可使用桥接包内的 `start-bridge.cmd`、`stop-bridge.cmd`、`enable-startup.cmd` 和 `disable-startup.cmd`。移动或删除桥接目录前，请先运行 `disable-startup.cmd`。

## 来源与范围

- 插件仅申请 `source.read: "file"` 只读单文件权限，不申请网络或外部权限，不扫描磁盘。
- 仅读取用户主动授权的 `progress.json`（UTF-8 JSON，结构为 `schema`、`updatedAt` 及 `tasks[]` 中的 `id`、`title`、`focus`、`steps`、`project`、`model`、`effort`、`stage`、`state`、`context`、`speed`、`elapsed`、`updatedAt`、`subagents`），不含完整绝对路径或凭据。
- 配套桥接器源码托管于 [Xstar-hb/daozai-antigravity-bridge](https://github.com/Xstar-hb/daozai-antigravity-bridge)，本目录的 `fixtures/bridge/` 与 `fixtures/SHA256SUMS.txt` 提供逐文件源码与校验和供核对。
- 受岛仔定时器下限限制，后台刷新间隔最短为 60 秒；仅展示最近 60 分钟内活跃过的 Antigravity 会话。
- 本插件按 MIT 许可证分发，见 [LICENSE](LICENSE)。
