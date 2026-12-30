# 校验与试装步骤（屏幕使用时间 1.4.5）

## 1. 本地校验（模拟数据，不需要采集器）

在仓库根目录或插件目录运行，`fixtures/` 下是 24 组模拟输入：今日 / 昨日 / 本周 / 本月 / 摸鱼提醒 / 碎片化提醒 / 切换页 / 含未归类应用 / 旧版 v1 快照 / 旧版 v1 断点快照，空对象无效数据 / 缺 `generatedAt` / 过期快照 / 非今日快照 / 时间线截断（今日、昨日）/ 自定义归类页地址，v2 缺总时长与分类 / v2 总时长与分类矛盾 / 完整真实零日 / 零日附虚构娱乐应用 current / 跨午夜今日最长 1 秒 / 快照携带带令牌归类地址 rulesUrl / 自定义分类名称与新分类小时堆叠。

```powershell
$island = 'D:/你的目录/daozai.exe'
$manifest = (Resolve-Path './plugins/fst.screen-time/plugin.json').Path
Get-ChildItem ./plugins/fst.screen-time/fixtures -Filter *.json | ForEach-Object {
  & $island --plugin-test $manifest --input $_.FullName
}
```

期望：24 次全部返回码 `0`（本地实测 24/24）。不带 `--input` 时同样返回 `0`（未授权状态返回等待画布）。

关键断言（本地实测结果）：

| 输入 | 画布 / 摘要 | 提醒 |
|---|---|---|
| `input-invalid-empty.json`（`{}`） | 数据无效 | 无 |
| `input-invalid-missing-generated.json` | 数据无效 | 无 |
| `input-stale.json`（generatedAt 超过 3 分钟） | 快照已过期 | 无 |
| `input-old-day.json`（日期为昨天） | 等待今日数据 | 无 |
| `input-truncated.json` | 时间线「近期 40/2000 段」 | 正常 |
| `input-truncated-yesterday.json` | 「近期 40 / 共 2000 段」 | 正常 |
| `input-custom-classify.json` | 复制归类网址 = 设置的手动地址 | 正常 |
| `input-v2-rules-url.json` | 设置为旧版默认无令牌地址时，复制归类网址自动改用快照 `rulesUrl`（带令牌） | 正常 |
| `input-invalid-v2-missing-total.json`（缺总时长与分类） | 数据无效 | 无 |
| `input-invalid-v2-inconsistent-total.json`（分类合计≠总时长） | 数据无效 | 无 |
| `input-invalid-v2-fake-current.json`（零日附带虚构娱乐应用 1 小时） | 数据无效 | 无 |
| `input-v2-zero-day.json`（完整真实零日） | 今日屏幕使用 0 分钟 | 无 |
| `input-v2-midnight-longest.json` | 今日屏幕使用 1 秒，最长 1秒 | 无 |
| `input-v2-custom-category.json`（保存视图为本周） | 类别显示「工程设计」，使用自定义配色（`#D5A6F6`），未回退成「其他」 | 正常 |

## 2. 启动本机采集器（v1.1.4）

需要 Windows 与 .NET 11 SDK（或从 <https://github.com/fanshuteng01-max/DaozaiScreenTime-collector> Releases 下载 `DaozaiScreenTime-v1.1.4.zip`）。本目录 `fixtures/collector/` 是同一份 v1.1.4 源码镜像：

```powershell
cd ./plugins/fst.screen-time/fixtures/collector
.\build.cmd          # 或 dotnet build -c Release 后把 4 个运行时文件复制到 collector-dist\
.\启动采集器.cmd
# 版本与自测
.\collector-dist\DaozaiScreenTime.exe --version     # 1.1.4
.\collector-dist\DaozaiScreenTime.exe --self-test   # self-test passed: midnight, daily-longest, prune, timeline-cap, snapshot-size, categories, restart-persistence, save-failure
# 健康检查：应返回 {"ok":true}
Invoke-WebRequest http://127.0.0.1:18765/ping -UseBasicParsing
# 无令牌访问私有快照应返回 401
Invoke-WebRequest http://127.0.0.1:18765/today -UseBasicParsing -SkipHttpErrorCheck | Select-Object StatusCode
# 读取带访问令牌的授权地址
Get-Content "$env:LOCALAPPDATA\DaozaiScreenTime\授权地址.txt" -Encoding UTF8
```

可选参数 `--port`（默认 18765）、`--idle`（默认 180 秒）；`rules.json` 归类与更多配置见采集器仓库 README。授权地址会随实际端口和访问令牌写入 `授权地址.txt`；也可双击 `复制授权地址.cmd` 复制。

## 3. 在岛仔里试装

1. 岛仔「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」，选择 `plugins/fst.screen-time/plugin.json`，启用。
2. 插件详情 →「授权数据源」：填入 `授权地址.txt` 中的**数据源授权地址**（`http://127.0.0.1:18765/t/<令牌>/today`，不要填无令牌的 `/today`），保存授权。
3. 插件设置 →「应用归类页地址」：保持默认即可（默认 `http://127.0.0.1:18765/rules` 只是占位），采集器 1.1.4 的快照附带 `rulesUrl`（`http://127.0.0.1:18765/t/<令牌>/rules`），插件会自动使用；只有想手动覆盖时才填 `授权地址.txt` 里的归类页地址。
4. 「设置 → 页面管理 → 状态详情」打开「屏幕使用时间」，进入状态页。

## 4. 功能核对

- 今日：5 秒内切换「今日 / 昨日 / 本周 / 本月 / 切换」五个标签，画面标题、大号时长、目标圆环随之变化，重启岛仔后保留上次标签。
- 时间线：鼠标滑过色带，应显示「应用名 · HH:MM–HH:MM」；当快照因字节预算截断时间线时，标题右侧显示「近期 N/共 M 段」。
- 切换 / 归类页：若采集器当天出现规则库之外的应用，底部显示「未归类 N 个」与「复制归类网址」按钮，点击后剪贴板应为采集器快照 `rulesUrl` 给出的带令牌归类页地址（设置保持旧版默认无令牌地址或留空时自动使用；手动填了合法回环地址则优先用手动值）；浏览器打开归类页可直接选择分类并可修改已归类应用。
- 分类自定义：在归类页「分类设置」里修改一个现有分类名（例如把「设计」改成「工程设计」），再新增一个自定义分类（最多 12 个字）；刷新岛仔状态页，类别图例、日报 / 周报 / 本月分类和 24 小时堆叠柱应显示新名称与新分类，且不丢历史时长。
- 归类保存与重启一致性：把已归类应用改成新分类 / 新显示名，页面提示成功后**不等 15 秒**，立即双击 `停止采集器.cmd` 再 `启动采集器.cmd`；刷新岛仔，今日、昨日、本周、本月里该应用的名称、分类与累计秒数应保持不变。`--self-test` 已用独立合成数据回归“昨天 / 今天各 120 秒的 TestCAD 从 work 改成 design，保存后立即重启，今天 / 昨天 / 月报均为 design、月报合计 240 秒”，并覆盖旧历史重套与写入失败返回 500 回滚。
- 归类页安全：直接用 GET 打开 `/classify?...` 或 `/category?...` 应返回 405；提交无 CSRF 或错误 CSRF 的表单应返回 403；浏览器带异常 `Origin: null` / `Sec-Fetch-Site: cross-site` 但 CSRF 正确时应正常保存，不再出现 `forbidden origin`；只有 `/rules` 页面里带隐藏 CSRF 字段的 POST 能写入规则。
- 提醒：把「工作时段连续摸鱼提醒」设为 1 分钟并播放音乐，应收到「摸鱼提醒」；把「每小时切换次数上限」调小可触发「切换太频繁啦」；同一会话同一档位只提醒一次，进入下一档或新会话会再提醒；未归类应用每天提醒一次。正文是否可见取决于岛仔「设置 → 消息提醒 → 显示通知正文」开关（默认关闭属于宿主隐私设定）。
- 异常路径：
  - 撤销数据源授权 → 画布显示「等待采集器」；
  - 运行 `停止采集器.cmd` 后再刷新 → 同样显示等待文案；
  - 重新 `启动采集器.cmd` → 下一次刷新（5 秒内）恢复读数；
  - 数据源返回 `{}`、缺 `generatedAt`、v2 缺总时长 / 分类、分类合计与总时长矛盾、零日却带 `active/current` 或非 JSON → 显示「数据无效」/ 等待文案，不崩溃、不触发提醒；完整真实零日正常显示「0 分钟」；
  - 手动停止采集器超过 3 分钟后刷新 → 显示「快照已过期」，不展示旧数据也不触发提醒；
  - 跨过午夜（或把系统时间调到次日）→ 同一应用计数切到新的一天，今日最长只算当天；采集器 `--self-test` 已包含 23:59:59→00:00:00 以及昨日 3600 秒→今日 1 秒的最长会话回归；
  - 持续运行超过 90 天 / 时间线超过 2000 段 / 两天各 480 段 40 字应用名 → `--self-test` 已覆盖裁剪、保留最近记录与 120 KiB 字节预算。
- 常驻：插件设置页打开「在岛上常驻显示」，收起岛仔后可见「屏幕 6h32m ● 当前应用」等胶囊，并随视图切换。

## 5. 打包

```powershell
& $island --plugin-pack $manifest ./fst.screen-time-1.4.5.zip
```

包内应包含 `plugin.json`、`main.js`、`cover.png` 与 `icons/` 下 26 个 SVG（合计不到 10 KiB）。