# 微信读书统计 · 验收记录

环境：Windows，岛仔作者测试版 `D:\DaoZai\daozai.exe`（v0.6.72）；插件版本 1.0.1。
返回码 `0` 表示 `--plugin-test` 通过。校验命令在 fork 目录执行：

```powershell
$daozai = 'D:\DaoZai\daozai.exe'
$manifest = (Resolve-Path 'E:\xiaotang-daozai-plugins\plugins\weread.info\plugin.json').Path
& $daozai --plugin-test $manifest | Out-Host
$LASTEXITCODE
```

所有 `--input` 样例均使用**虚构书名和模拟统计值**，不含真实桥接响应、真实阅读数据或真实 API Key。插件目录已移除 `weread-bridge.ps1`，桥接单独发布在 <https://github.com/hshdbbxjwi/weread-bridge>。

## 自动校验结果

默认场景 + `fixtures/` 下 17 个模拟场景共 18 个用例，全部 `exit=0`「校验通过」。

| 用例 | 验证点 |
| --- | --- |
| 默认（未授权） | 提示授权 `http://127.0.0.1:8765/weread`，不发起其他请求 |
| `mock-weekly` / `mock-monthly` / `mock-annually` / `mock-overall` | 四周期切换；周/月按分钟，年/累计按小时；带横纵坐标的折线图 |
| `mock-ready` | 正常读数，卡片与状态页指标一致 |
| `mock-peak-day` | 今日阅读 40/30 分，目标进度封顶 100% |
| `mock-wednesday` | 周视图按周一到周日排列，今天高亮 |
| `mock-first-of-month` / `mock-january` / `mock-single-year` | 单点边界：只画端点与坐标轴，不画非法折线 |
| `mock-month-end-31` | 月末 31 天的横轴标签按像素间距抽样，不重叠 |
| `mock-offline` | 首次无缓存且桥接离线：`state=offline`，显示“刷新失败”，不显示伪造数据 |
| `mock-error-first` | 首次无缓存且上游 401：`state=error`，显示“401 未经授权：API Key 无效” |
| `mock-error-with-cache` | 刷新失败但已有缓存：保留上次成功数据，显示缓存时间 2026-11-30 10:30 UTC 和失败告警 |
| `mock-refresh-error-with-cache` | 桥接保留上次成功快照并附 `refresh_error`：显示失败告警、缓存时间与“桥接预计 120 秒后重试” |
| `mock-offline-with-cache` | 桥接未运行但已有缓存：显示缓存数据和失败状态，storage 保持上次成功快照 |
| `mock-recovered` | 从缓存失败状态恢复：正常读数，`state=running`，失败告警清空 |

示例通过输出（虚构数据）：

```text
mock-error-with-cache
state=error, label=本月 2小时39分（缓存）
summary=刷新失败，显示缓存数据 · 阅读 9 天 · 日均 6 分 · 较上期 +9% · 缓存 2026-11-30 10:30 UTC
alert=刷新失败：401 未经授权：API Key 无效；缓存时间 2026-11-30 10:30 UTC
card=微信读书 · 本月 2小时39分 · 阅读 9 天 · 今日 0/30 分 · 《云边小城》2小时16分 · 缓存 11-30 10:30 · 刷新失败

mock-recovered
state=running, label=本月 2小时39分
summary=阅读 9 天 · 日均 6 分 · 较上期 +9% · 缓存 2026-11-30 10:30 UTC
alert=（无）
```

另用 `check-layout.js` 遍历 129 个日期场景，检查横轴标签无重叠、无左右裁切、折线点都在画布内。画布输出在 `TZ=UTC` / `Asia/Shanghai` / `America/New_York` 下逐字节一致。

## 桥接安全与退避验证

在单独仓库目录用 `Parser.ParseFile` 检查 `weread-bridge.ps1`，语法通过。用假 Key 在本机 18765 端口启动桥接并请求：

- `GET /weread` → HTTP 200，失败响应不含 API Key，带 `retry_after`。
- `POST /weread` → HTTP 405 `only GET is allowed`。
- `GET /other` → HTTP 404 `not found`。
- 401 失败后日志只显示 `refresh failed for weekly; retry in 60s`，60 秒内不重复请求上游。

## 手动试装步骤

1. 岛仔 → 设置 → 插件 → 已安装 → 开发者工具 →「安装本地插件…」，选择本目录 `plugin.json`。
2. 回到「已安装」启用插件；在插件详情的「授权数据源」填 `http://127.0.0.1:8765/weread`。
3. 按 README 从单独仓库下载固定版本桥接脚本，启动并输入自己的 API Key，保持窗口开着。
4. 打开岛仔状态详情页，确认标题时长、目标进度条、指标、带横纵坐标的折线图、读得最多的书、偏好分类、更新时间都出现。
5. 在插件设置里切换统计周期（本周/本月/今年/总计）、每日目标分钟、是否在待办卡片显示最久的书，核对页面与待办卡片变化。
6. 关闭桥接窗口后刷新，确认显示缓存数据、缓存时间和“刷新失败”；未授权数据源时确认提示授权地址。
7. 重新启动桥接并等待刷新成功，确认失败告警消失、数据恢复为正常状态。
8. 改动源码后选择「保留数据」卸载，再从同一 `plugin.json` 安装启用，核对设置与启用状态保留。

## 已知限制

- 折线图使用 `status.canvas`（实验能力），需岛仔 v0.6.70+；坐标与标签由插件自绘，实际字体以岛仔皮肤为准。
- 数据需本机桥接服务，桥接停止时只能显示缓存；微信读书服务端统计本身有延迟。
