# Antigravity 任务监控

## 用途

在状态详情页查看本机 Antigravity 的任务进度、上下文与子代理。每个任务展示步骤进度环或上下文占比、当前阶段、模型与推理等级、耗时与估算速率，底部绘制趋势曲线，父会话下方缩进显示子代理状态，并支持在岛上常驻胶囊中查看活跃数与用时。

## 启用

安装后在「设置 → 插件 → 已安装」启用。停用插件或关闭状态详情页后，岛仔立即撤下内容并停止读取；卸载时可选择保留或清除插件设置。**注意：停用或卸载本插件不会自动停掉后台桥接进程。** 本插件完全离线运行，不访问网络。

首次使用前需先运行配套本机桥接器生成 `progress.json`（本机需已安装 Node.js 18+，无需 PowerShell 执行策略绕过，默认不开启开机自启）：

1. 下载并完整解压固定版本桥接发布包到固定目录（例如 `D:\Daozai\antigravity-bridge\`）：
   - 发布包：`https://github.com/Xstar-hb/daozai-antigravity-bridge/releases/download/v1.0.1/AntigravityMonitor-Bridge-1.0.1-Windows.zip`
   - ZIP SHA-256：`f0fbf29d8788294d4892e679d69550024d68eede0a7b843f723c6b7fc1336f54`（12,760 字节，对应提交 `5a12d3eb1580e03f1b8ae1cba856c43d8543cd9f`）
2. 双击 `bridge\setup-bridge.cmd`（纯 `node.exe` 运行，默认仅输出状态与数字、不输出会话文字、默认不自启），脚本会自动后台启动桥接并把 `progress.json` 路径复制到剪贴板。
3. 回到岛仔「设置 → Antigravity 任务监控 → 授权数据源」，选择并授权读取该 `progress.json`（在选文件窗口按 `Ctrl+V` 可直接粘贴路径）。

### 手动启停与清理快照

```powershell
node .\bridge\bridge.js                 # 前台启动（默认脱敏模式），Ctrl+C 停止
node .\bridge\bridge.js --include-text  # 可选：显式开启截短会话标题与焦点文字
node .\bridge\bridge.js --once          # 仅生成一次快照后退出
node .\bridge\bridge.js --start         # 后台启动（等同 start-bridge.cmd）
node .\bridge\bridge.js --stop          # 仅向本目录桥接 PID+token 发停止信号（等同 stop-bridge.cmd）
node .\bridge\bridge.js --status        # 查看运行状态（等同 status-bridge.cmd）
```

- 停止机制：`--stop` 将 `bridge.pid` 中的精确 `pid` 与随机 `token` 写入 `stop.request`，由本桥接进程自查匹配后自行退出，不会模糊匹配或强杀其它 Node 进程。
- 可选开机自启（默认关闭）：如需登录自动启动，可手动在 `shell:startup` 创建指向 `bridge\launch.vbs` 的快捷方式（由 `wscript.exe` 直接调用 `node.exe`，不经过 PowerShell）。
- 彻底停用与清理：先运行 `bridge\stop-bridge.cmd`（或 `node .\bridge\bridge.js --stop`）确认进程退出；若曾手动添加自启快捷方式请从 `shell:startup` 删除；随后删除 `bridge\progress.json`、`bridge\bridge.log` 或整个解压目录，并在岛仔中停用或撤销数据源授权。

## 来源与范围

- **插件权限**：仅声明 `source.read: "file"` 只读单文件权限，不申请网络或外部权限，不扫描磁盘。
- **桥接器读取范围与快照位置**：桥接器仅在本机只读扫描 `%USERPROFILE%\.gemini\antigravity\brain\<会话ID>\.system_generated\logs\transcript.jsonl`（最近 60 分钟内活跃的会话），不联网、不监听端口；生成的快照与运行状态保存在桥接器同目录的 `bridge\progress.json`（以及 `bridge\bridge.pid`、`bridge\bridge.log`）。
- **隐私默认行为**：桥接器默认处于脱敏模式（`textMode: "redacted"`），仅向 `progress.json` 输出匿名会话短编号（如 `会话 demo0001`）、状态、阶段、步骤数（`done`/`total`）、模型与推理等级、上下文占比、Token 计数、估算速率与耗时；**默认不输出用户提问内容、焦点文本、项目目录或子代理角色文本**。仅在用户显式开启 `--include-text` 时才输出截短文字。
- **快照有效性校验**：插件严格校验 `updatedAt`；缺少时间戳、时间戳在未来或超过 3 分钟未刷新时，详情页与岛上常驻胶囊均统一显示无效或已过期离线状态，不把旧数据当作实时值展示。
- **源码与核对**：配套桥接器源码与固定发布包托管于 [Xstar-hb/daozai-antigravity-bridge](https://github.com/Xstar-hb/daozai-antigravity-bridge)；本目录 `fixtures/bridge/`、`fixtures/SHA256SUMS.txt` 与 `fixtures/SOURCES.json` 提供逐文件源码与发布包校验和。
- 受岛仔定时器下限限制，后台刷新间隔最短为 60 秒。本插件按 MIT 许可证分发，见 [LICENSE](LICENSE)。
