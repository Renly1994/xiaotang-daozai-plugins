# Qoder 任务监控 · 本地验证记录（v1.0.2）

验证环境（2026-12-16）：Windows 11，Node.js v24.15.0，岛仔 `D:\Software\Daozai\daozai.exe` v0.6.77（支持 `--plugin-test` / `--plugin-pack`），Qoder 数据目录 `C:\Users\muqing\.qoder-cn`（同步真实数据仅用于联调；边界测试全部使用合成 JSONL 会话，不包含真实会话文件）。

## 清单与静态校验

- `node --check main.js` 通过。
- `plugin.json`：`id=muqing.qodertask`、`name=Qoder 任务监控`、`author=muqing`、`version=1.0.2`、`owner=status`、21 个设置项、8 项能力、`permissions = {"source.read":"loopback","source.write":"loopback"}`、`loopbackBearer: true`、`writeSources: [{key:"ack", path:"/ack"}]`、预填 `http://127.0.0.1:17864/qoder`。
- 上游仓库静态检查（`python scripts/submission.py main HEAD`，在投稿分支上运行）：`muqing.qodertask 1.0.2 静态检查通过`。
- 投稿文件范围：`plugin.json / main.js / cover.png / README.md / LICENSE`；`TESTING.md` 与 `fixtures/bridge/*` 为开发文件（`is_dev_file` 允许，不进入集市包）。

## 桥接鉴权（宿主配对凭据）

- 宿主 v0.6.77 支持 `loopbackBearer: true`（并已确认二进制包含 loopbackBearer / writeSources / 配对凭据 / Bearer 相关实现）：授权界面要求填写配对凭据，存入 Windows 凭据管理器，并对已授权的 GET/POST 注入 `Authorization: Bearer <token>`。
- 桥接首次启动自动生成 48 位十六进制配对凭据，保存到 `%USERPROFILE%\.daozai-qoder-bridge\token`（可用 `--token-file`、`QODER_BRIDGE_TOKEN_FILE`、`QODER_BRIDGE_TOKEN` 覆盖），启动日志与 `fixtures/bridge/检查桥接.cmd` 显示；响应不包含该凭据。
- 合成测试断言：无凭据 `GET /qoder`、`GET /health`、`POST /ack` → 401；错误 Bearer → 401；带 `Origin` → 403；正确 Bearer 时 `/health` 200、`/qoder` 200、`POST /ack` 204。
- 真实桥接实测：无凭据 `GET /qoder` 401；带凭据 `/health` 200、`/qoder` 200（约 14.7 KB，`bridgeVersion=1.1.0`）。

## 用量排行与覆盖状态（合成数据）

- **分指标取榜**（15 个合成项目：13 个各 20 次请求的小项目 + 2 个各 1 次请求的项目 `heavyCredit`（credits 900）与 `heavyToken`（Tokens 9.5M））：
  - `stats.day.projectsByCredits[0].name = heavyCredit`，`projectsByTokens[0].name = heavyToken`，两榜单各 12 项；旧版按请求数排序会漏掉这两个低请求高用量项目。
  - 插件统计页：额度指标下 `heavyCredit` 排在项目 `p-small*` 之前；Token 指标下 `heavyToken` 排在 `p-small*` 之前；`coverage=complete` 时无「部分」标记。
- **超过 48 个文件**（50 个合成会话文件）：`coverage = {status:"partial", reasons:["会话文件超过 48 个，仅统计最近 48 个"], filesMatched:50, filesSelected:48, filesRead:48}`，`error` 同步提示；统计仅含最近 48 个（请求数 48）。插件首页 `alert` 为「部分数据：会话文件超过 48 个，仅统计最近 48 个」，metrics 标签带「（部分）」，统计页 `label=用量统计（部分）`、卡片与底部带「部分数据」标记。
- **扫描预算用完 / 截断**：
  - 合成 64 MiB + 40 MiB 大文件：`coverage.status=partial`、`truncatedFiles=1`、原因「部分会话文件较大或扫描预算受限，仅统计末尾部分」；插件首页提示「部分数据：…」。
  - 合成 64 MiB + 32 MiB + 小文件（按 mtime 排序）：首轮 `deferredFiles=1`、原因「扫描预算用完，1 个文件未读取」、`coverage.status=partial`；后续按需重扫可补读剩余文件。
- **目录不可读**（`--home` 指向不存在目录）：`coverage.status=unavailable`、`stats=null`、`tasks=[]`、原因「Qoder 会话目录不存在或不可读」。插件首页 `state=error / label=会话目录不可用`、metrics 为空（不显示 0）、统计入口「统计不可用」、画布显示「统计不可用 / 无法读取 Qoder 会话目录」；统计页 `state=error / label=统计不可用` 并显示原因。
- 合成测试共 39 项断言 + 延后读取（deferred）单独用例全部通过；真实数据联调中出现 1 个超过单文件 64 MiB 上限的会话文件，桥接如实返回 `coverage.status=partial`、`truncatedFiles=1`，插件首页与统计页相应显示「部分」。

## 岛仔校验与打包

```powershell
$island = 'D:\Software\Daozai\daozai.exe'
$manifest = (Resolve-Path './plugins/muqing.qodertask/plugin.json').Path
& $island --plugin-test $manifest
& $island --plugin-pack $manifest ..\muqing.qodertask.zip
```

- `--plugin-test`（默认无输入）：`muqing.qodertask v1.0.2 校验通过`，8 项能力自检通过，`refresh` 约 20 ms，输出 `state=idle / label=待授权`，退出码 0。
- `--plugin-test --input mock.json`（由真实 `/qoder` 响应生成）：`refresh` 约 23 ms，`state=running`，metrics 带「（部分）」、`status.alert` 为「部分数据：…仅统计末尾部分」，退出码 0。
- `--plugin-pack`：约 118.7 KB ZIP，仅含 `plugin.json / main.js / cover.png`（≤ 832 KiB）。
- **MIT 声明随包**：解压 ZIP 后 `main.js` 顶部包含完整 MIT 许可：`MIT License`、`Copyright (c) 2026 muqing`、`Copyright (c) 2026 小唐的Token and Daozai contributors`（注明改自 `yzq.codextask` / 小叶不想敲代码）、`Permission is hereby granted`、`THE SOFTWARE IS PROVIDED "AS IS"`；仓库目录同时保留 `LICENSE` 文件。

## fixtures/bridge 便捷脚本

- `启动桥接.cmd`：前台启动 `node main.js --bridge`，控制台打印配对凭据。
- `检查桥接.cmd`：读取 `%USERPROFILE%\.daozai-qoder-bridge\token`，显示配对凭据并带 `Authorization: Bearer` 请求 `/health`、`/qoder`，输出服务版本、覆盖状态、任务数与错误摘要。
- `安装自启动.cmd`：在用户启动文件夹创建 `Daozai Qoder Bridge.lnk`（`wscript.exe` + `start-hidden.vbs` + `node.exe` 完整路径），隐藏启动桥接并打印配对凭据；`取消自启动.cmd` 删除快捷方式并结束命令行含本插件 `main.js` 完整路径且带 `--bridge` 的进程，重复运行幂等。
- 已在源码 `bridge/` 与投稿副本 `fixtures/bridge/` 两种路径验证脚本可向上找到插件根目录的 `main.js`。
- 以上脚本与 `TESTING.md` 属于开发文件，不随集市包安装。
