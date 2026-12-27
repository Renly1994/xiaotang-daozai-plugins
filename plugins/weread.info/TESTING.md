# 微信读书统计 · 验收记录

环境：Windows，岛仔作者测试版 `D:\DaoZai\daozai.exe`（v0.6.77）；插件版本 1.0.1。
返回码 `0` 表示 `--plugin-test` 通过。校验命令在 fork 目录执行：

```powershell
$daozai = 'D:\DaoZai\daozai.exe'
$manifest = (Resolve-Path 'E:\xiaotang-daozai-plugins\plugins\weread.info\plugin.json').Path
& $daozai --plugin-test $manifest | Out-Host
$LASTEXITCODE
```

所有 `--input` 样例均使用**虚构书名和模拟统计值**，不含真实桥接响应、真实阅读数据或真实 API Key。插件目录已移除 `weread-bridge.ps1`，桥接单独发布在 <https://github.com/hshdbbxjwi/weread-bridge>。

## 自动校验结果

默认场景 + `fixtures/` 下 20 个模拟场景共 21 个用例，全部 `exit=0`「校验通过」。

| 用例 | 验证点 |
| --- | --- |
| 默认（未授权） | 提示授权桥接输出的完整本机地址（含 token），不发起其他请求 |
| `mock-weekly` / `mock-monthly` / `mock-annually` / `mock-overall` | 四周期切换；周/月按分钟，年/累计按小时；带横纵坐标的折线图；每个周期带 `period` |
| `mock-ready` | 正常读数，卡片与状态页指标一致 |
| `mock-peak-day` | 今日阅读 40/30 分，目标进度封顶 100% |
| `mock-wednesday` | 周视图按周一到周日排列，今天高亮 |
| `mock-first-of-month` | **12 月 1 日回放 11 月快照**：显示「2026年11月 …（旧数据）」，今日为 `--/30 分`，横轴是 11/1–11/30，不显示“本月 2小时39分 / 今日 0/30” |
| `mock-stale-same-period` | 周期相同但快照是昨天：今日显示 `--/30 分`，标明“今日数据未更新”，不显示真实的 0 |
| `mock-incomplete-first` | `ok:true` 但缺 `period/readTimes`：首次无缓存时 `state=error`，不写 storage |
| `mock-incomplete-with-cache` | `ok:true` 但缺当前周期字段：保留上次有效缓存、显示失败状态，异常响应不覆盖 storage |
| `mock-january` / `mock-single-year` / `mock-month-end-31` | 单数据点、单年数据、月末 31 天的横轴标签边界 |
| `mock-offline` | 首次无缓存且桥接离线：`state=offline`，显示“刷新失败”，不显示伪造数据 |
| `mock-error-first` | 首次无缓存且上游 401：`state=error`，显示“401 未经授权：API Key 无效” |
| `mock-error-with-cache` | 刷新失败但已有缓存：保留上次成功数据，显示缓存时间和失败告警 |
| `mock-refresh-error-with-cache` | 桥接保留上次成功快照并附 `refresh_error`：显示失败告警、缓存时间与“桥接预计 120 秒后重试” |
| `mock-offline-with-cache` | 桥接未运行但已有缓存：显示缓存数据和失败状态，storage 保持上次成功快照 |
| `mock-recovered` | 从缓存失败状态恢复：正常读数，`state=running`，失败告警清空 |

关键输出（虚构数据）：

```text
mock-first-of-month
state=error, label=2026年11月 2小时39分（旧数据）
summary=来源周期 2026年11月，当前 2026年12月 · 今日数据未更新，不按 0 分显示 · 阅读 9 天 · 日均 6 分 · 较上期 +9% · 缓存 2026-11-30 10:30 UTC
alert=来源周期是 2026年11月，当前为 2026年12月；这是旧数据。
card=微信读书 · 2026年11月 2小时39分 · 旧数据 · 阅读 9 天 · 今日 --/30 分 · 《云边小城》2小时16分
canvas 横轴=11/1, 11/5, 11/9, 11/13, 11/17, 11/21, 11/25, 11/29

mock-incomplete-with-cache
state=error, label=本月 6小时34分（缓存）
summary=刷新失败，显示缓存数据 · 阅读 30 天 · 日均 13 分 · 较上期 +9% · 缓存 2026-11-30 10:31 UTC
alert=刷新失败：桥接响应缺少当前周期字段（period / readDays / totalReadTime / readTimes）；缓存时间 2026-11-30 10:31 UTC
storage=保留上次完整快照

mock-recovered
state=running, label=本月 2小时39分
summary=阅读 9 天 · 日均 6 分 · 较上期 +9% · 缓存 2026-11-30 10:31 UTC
alert=（无）
```

另用 `check-layout.js` 遍历 129 个日期场景，检查横轴标签无重叠、无左右裁切、折线点都在画布内。画布输出在 `TZ=UTC` / `Asia/Shanghai` / `America/New_York` 下逐字节一致。

## 桥接安全、周期与退避验证

在单独仓库目录用 Windows PowerShell 5.1 `Parser.ParseFile` 检查 `weread-bridge.ps1`，`PS51_OK`，脚本为纯 ASCII。用假 Key 在本机 18767 端口启动桥接，取启动打印的 token 后请求：

- `GET /weread?token=<正确 token>` → HTTP 200，失败响应不含 API Key。
- `GET /weread`（无 token）→ HTTP 403 `local client check failed`。
- `GET /weread?token=bad` → HTTP 403。
- `Host: localhost:18767` → HTTP 403；`Origin: https://evil.example` → HTTP 403；`Sec-Fetch-Site: cross-site` → HTTP 403。
- `POST /weread?token=<正确 token>` → HTTP 405 `only GET is allowed`。
- `GET /other?token=<正确 token>` → HTTP 404 `not found`。
- 响应头包含 `Cache-Control: no-store`、`Cross-Origin-Resource-Policy: same-origin`、`X-Content-Type-Options: nosniff`。
- 快照刷新前检查 `period/readDays/totalReadTime/readTimes`，字段缺失时保留上次成功缓存；401 失败后日志只显示脱敏摘要，60 秒内不重复请求上游。

## 手动试装步骤

1. 岛仔 → 设置 → 插件 → 已安装 → 开发者工具 →「安装本地插件…」，选择本目录 `plugin.json`。
2. 回到「已安装」启用插件。
3. 按 README 从单独仓库下载固定版本桥接脚本，在 PowerShell 按正常方式运行 `.\weread-bridge.ps1`（若系统策略阻止，按一次性 RemoteSigned 放行，不要每次 `-ExecutionPolicy Bypass`），输入自己的 API Key，保持窗口开着。
4. 复制桥接打印的完整地址（含 `?token=...`）到插件详情的「授权数据源」。
5. 打开状态详情页核对四周期切换、进度条、指标、带横纵坐标的折线图、读得最多的书、偏好分类、更新时间；确认说明区显示来源周期。
6. 关闭桥接窗口后刷新，确认显示缓存数据、缓存时间和“刷新失败”；未授权数据源时确认提示授权完整地址。
7. 重新启动桥接并等待刷新成功，确认失败告警消失、数据恢复为正常状态，并用新 token 更新授权地址。
8. 改动源码后选择「保留数据」卸载，再从同一 `plugin.json` 安装启用，核对设置与启用状态保留。

## 已知限制

- 折线图使用 `status.canvas`（实验能力），需岛仔 v0.6.70+；坐标与标签由插件自绘，实际字体以岛仔皮肤为准。
- 数据需本机桥接服务，桥接停止时只能显示缓存；微信读书服务端统计本身有延迟。
- token 每次启动重新生成，重启桥接后需要在插件里更新一次授权地址。
