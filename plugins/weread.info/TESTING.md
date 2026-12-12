# 微信读书统计 · 验收记录

环境：Windows，岛仔作者测试版 `D:\DaoZai\daozai.exe`（v0.6.72）；插件版本 1.0.1。
返回码 `0` 表示 `--plugin-test` 通过。校验命令在工作区目录执行：

```powershell
$daozai = 'D:\DaoZai\daozai.exe'
$manifest = (Resolve-Path 'E:\微信读书插件\submission\plugins\weread.info\plugin.json').Path
& $daozai --plugin-test $manifest
$LASTEXITCODE
```

## 自动化校验结果

用 `--input` 注入模拟数据源（真实桥接返回结构），全部返回码 0、「校验通过」：

| 用例 | 输入 | 结果 |
| --- | --- | --- |
| 默认（无 input） | 未授权数据源 | 通过，状态页提示授权地址 |
| `mock-monthly.json` | 本月，真实桥接数据 | 通过，本月 3小时19分 · 阅读 10 天 · 日均 7 分 · 较上期 +18% |
| `mock-weekly.json` | 本周 | 通过 |
| `mock-annually.json` | 今年 | 通过 |
| `mock-overall.json` | 累计 | 通过 |
| `mock-offline.json` | 来源不可用 | 通过，显示「桥接服务未连接」 |
| `mock-ready.json` | 正常读数 | 通过 |
| `mock-peak-day.json` | 今日有阅读（11/14） | 通过，今日阅读 54/30 分，进度 100% |
| `mock-wednesday.json` | 周三，周视图 | 通过 |
| `mock-first-of-month.json` | 每月 1 号 | 通过，单数据点只画端点 |
| `mock-january.json` | 1 月，年视图 | 通过，单数据点 |
| `mock-single-year.json` | 只有一年数据 | 通过，单数据点 |
| `mock-month-end-31.json` | 31 天月末 | 通过，末尾横轴标签不重叠 |

另用 `check-layout.js` 遍历 129 个日期场景，检查横轴标签无重叠、无左右裁切、折线点都在画布内（最小标签间距 7.6px）。画布输出在 TZ=UTC / Asia/Shanghai / America/New_York 下逐字节一致（岛仔 QuickJS 按 UTC 运行，插件从数据分桶 key 反推时区偏移，结果与系统时区无关）。

真实链路实测：桥接以真实 API Key 启动后，`http://127.0.0.1:8765/weread` 返回 HTTP 200、`ok=true`，四个周期均有数据；错误 Key 返回 `{"ok":false,"error":"... (401) 未经授权。"}`，插件据此提示鉴权失败。

## 手动试装步骤

1. 岛仔 → 设置 → 插件 → 已安装 → 开发者工具 →「安装本地插件…」，选择本目录 `plugin.json`。
2. 回到「已安装」启用插件；在插件详情的「授权数据源」填 `http://127.0.0.1:8765/weread`。
3. 先用上面的命令启动 `weread-bridge.ps1`（填自己的 API Key），保持窗口开着。
4. 打开岛上的状态详情页，确认：标题时长、目标进度条、指标、带横纵坐标的折线图、读得最多的书、偏好分类、更新时间都出现。
5. 在插件设置里切换统计周期（本周/本月/今年/总计）、每日目标分钟、是否在待办卡片显示最久的书，核对页面与待办卡片变化。
6. 关闭桥接窗口后刷新，确认显示缓存数据并标注「未连接」；未授权数据源时确认提示授权地址。
7. 改动源码后选择「保留数据」卸载，再从同一 `plugin.json` 安装启用，核对设置与启用状态保留。

## 已知限制

- 折线图使用 `status.canvas`（实验能力），需岛仔 v0.6.70+；坐标与标签由插件自绘，实际字体以岛仔皮肤为准。
- 数据需本机桥接服务，桥接停止时只能显示缓存；微信读书服务端统计本身有延迟。
