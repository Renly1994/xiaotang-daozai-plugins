# Qoder 任务监控 · 本地验证记录

验证环境（2026-12-16）：

- Windows 11，Node.js v24.15.0
- 岛仔作者测试版：`D:\Software\Daozai\daozai.exe` v0.6.77（支持 `--plugin-test` / `--plugin-pack`）
- Qoder IDE 数据目录：`C:\Users\muqing\.qoder-cn`（6 个项目目录、13 个真实会话 `.jsonl`，约 75 MB）

## 清单与静态校验

- `node --check main.js` 通过。
- `plugin.json`：`id=muqing.qodertask`、`name=Qoder 任务监控`、`author=muqing`、`version=1.0.1`、`owner=status`、21 个设置项、8 项能力（`settings / storage / timer / status.page / status.canvas / island.pinned / action / apps.launch`）、仅 `source.read: loopback`，预填 `http://127.0.0.1:17864/qoder`。
- 上游仓库静态检查（`scripts/submission.py`，在临时浅克隆的投稿分支上运行）：`muqing.qodertask 1.0.1 静态检查通过`。
- 投稿文件范围：`plugin.json / main.js / cover.png / README.md / LICENSE`；`TESTING.md` 与 `fixtures/bridge/*` 为开发文件（`is_dev_file` 允许，不进入集市包）。

## 岛仔校验

```powershell
$island = 'D:\Software\Daozai\daozai.exe'
$manifest = (Resolve-Path './plugins/muqing.qodertask/plugin.json').Path
& $island --plugin-test $manifest
& $island --plugin-pack $manifest ..\muqing.qodertask.zip
```

结果：

- `--plugin-test`（投稿副本，默认无输入）：`muqing.qodertask v1.0.1 校验通过`，8 项能力自检通过，`refresh` 用时 11.63 ms，输出 `state=idle / label=待授权`，退出码 0。
- `--plugin-test --input mock.json`（投稿副本；mock 由实时 `/qoder` 响应生成，`now = observedAt + 1000`，`sources.default.text` 为响应文本）：`refresh` 用时 13.84 ms，输出 `state=running`、`summary=2 运行中 · 0 已完成`、metrics 为「今日 Token / 今日 credits」、13 个真实任务中的可见项、无任何套餐额度/预算/账号节点，退出码 0。
- `--plugin-pack`：115,343 字节 ZIP，仅含 `plugin.json / main.js / cover.png`（≤ 832 KiB）。

## 桥接实测

- `node main.js --bridge` 启动后：`GET /health` → `service=daozai-qoder-bridge`、`version=1.0.0`、`endpoint=http://127.0.0.1:17864/qoder`；`GET /qoder` → HTTP 200，约 11.6 KB，`schema=1`、`tasks=13`（2 running / 1 interrupted / 10 completed）、包含 `stats.day/week/month` 真实数据（今日 366 请求 / 75.76M Token / 74.26 credits，本周 848.91 credits，本月 1774.14 credits）；响应键为 `schema,bridgeVersion,observedAt,error,completionEpoch,completionCursor,completions,tasks,stats`。
- 响应头/路径保护：带 `Origin` 请求返回 403，未知路径返回 404；未监听非回环地址。
- 读取范围：仅 `%USERPROFILE%\.qoder-cn\projects` 下的 `.jsonl`；不读 `.auth/`、`settings.json`、`state.vscdb`、`umid-cache.json`；响应不含消息正文、工具参数、完整路径或凭据。

## 页面与动作（Node 模拟，临时脚本不随包分发）

对 `main.js` 的 `refresh / action` 跑了 42 个输出场景校验（19 项额外断言，`SUMMARY ok=19 fail=0`），覆盖：

- 未授权（`待授权`）、正常数据、离线缓存、坏 JSON、过期 payload、恢复后显示；
- 任务分页、任务详情（含仅 credits 模型）、用量统计三周期与 Token↔额度切换、桥接帮助、`start-bridge → launchApp`；
- 样式面板全流程（分组/微调/滑块/预览/保存/恢复默认）、调色板全流程；
- 上下文预警出现与关闭、完成提示 60 秒合并与关闭、`notify-complete=false`；
- 布局变体（极简透明、紧凑、项目筛选、保留 0 分钟、面板高度 180、padding 24 等）；
- 所有输出断言不含「套餐/月额度/周额度/日额度/周期额度/重置日/额度账号/账号」文本或动作，且节点数 < 1500、文本量、hover ≤ 40 字、canvas 高度 40–360、输出 < 64 KiB、storage < 256 KiB。

## fixtures/bridge 便捷脚本

- 源码目录 `bridge/` 与投稿副本 `fixtures/bridge/` 的脚本均可从两层目录找到插件根目录的 `main.js`：
  - `启动桥接.cmd` 前台运行 `node main.js --bridge`；
  - `检查桥接.cmd` 读取 `/health` 与 `/qoder` 摘要；
  - `安装自启动.cmd` 在用户启动文件夹创建 `Daozai Qoder Bridge.lnk`（`wscript.exe` + `start-hidden.vbs` + 解析到的 `node.exe` 路径）并立即隐藏启动桥接，实测 `/health` 200、`/qoder` 200（tasks=13）、进程 `MainWindowHandle=0`（无黑框）；
  - `取消自启动.cmd` 删除快捷方式并结束命令行含本插件 `main.js` 完整路径且带 `--bridge` 的进程，实测退出码 0、快捷方式与进程清空、端口关闭，重复运行幂等；
  - `autostart.ps1 status` 输出安装与进程状态。
- 以上脚本位于 `fixtures/`，不随集市包安装。
