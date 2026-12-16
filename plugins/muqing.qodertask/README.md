# Qoder 任务监控

在岛上状态页查看本机 Qoder 会话的任务进度、Token / credits 用量与上下文剩余。显示进行中、已完成任务的耗时与本轮 Token / 额度（credits）、缓存命中率、上下文剩余，并提供用量统计页（今日 / 本周 / 本月、Token↔额度切换、柱状图、项目排行）和任务完成提示。

- 插件 ID：`muqing.qodertask`，版本 `1.0.1`，API 1，JS 运行时。
- 归属：`status`（独立功能页）。
- 权限：仅 `source.read: loopback`，预填地址 `http://127.0.0.1:17864/qoder`。
- 能力：`settings / storage / timer / status.page / status.canvas / island.pinned / action / apps.launch`。
- 不展示套餐额度、周期预算、额度重置日历或额度账号：首页只保留任务列表与用量入口，设置项共 21 个。
- 来源与致谢：本项目参考并改自 **小叶不想敲代码** 的「Codex 任务监控」（[yzq.codextask](https://github.com/Renly1994/xiaotang-daozai-plugins/tree/main/plugins/yzq.codextask)，MIT）。页面结构、画布绘制、样式/调色面板、完成提示与状态页交互沿用其思路，Qoder 会话解析、统计与桥接为本插件重写；详见文末「许可与致谢」。

## 包内文件

```text
plugins/muqing.qodertask/
├── plugin.json        清单（21 个设置项、导航图标、状态页画布）
├── main.js            QuickJS 插件入口（refresh / action）+ Node 只读桥接源码（--bridge）
├── cover.png          封面（1280×720，112 KB，PNG）
├── README.md          本文件
├── LICENSE            MIT（含对 yzq.codextask 的致谢）
├── TESTING.md         本地验证记录（开发文件，不随集市包安装）
└── fixtures/bridge/   桥接便捷脚本（开发文件，不随集市包安装）
```

`fixtures/` 下的 `启动桥接.cmd`、`检查桥接.cmd`、`安装自启动.cmd`、`取消自启动.cmd`、`autostart.ps1`、`start-hidden.vbs` 供源码用户或本地试装使用；集市安装只包含 `plugin.json`、`main.js`、`cover.png`，没有这些便捷脚本，直接用 Node.js 运行 `main.js --bridge` 即可。

## 启用

安装后在「设置 → 插件 → 已安装」启用；停用或卸载后会停止刷新并隐藏状态页。完整数据需要启动本机只读桥接并在「授权数据源」授权一次 `http://127.0.0.1:17864/qoder`。

### 1. 安装本机插件（本地试装）

在「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」选择本目录的 `plugin.json`，再打开开关。安装并启用后，可在「设置 → 页面管理 → 状态详情」打开或暂停该状态页；插件设置位于「设置 → 独立功能 → Qoder 任务监控」。

### 2. 启动只读桥接（需要 Node.js 18+，只用内置模块）

需先在本机安装 Node.js 18+（开发与验证使用 v24.15.0）。桥接源码与插件入口在同一个 `main.js` 中，Node 运行时只启动桥接分支：

```powershell
cd <含 main.js 的插件目录>
node main.js --bridge
# 可选参数：--home <Qoder 数据目录>  --port <端口>
# 默认目录为 %QODER_HOME% 或 %USERPROFILE%\.qoder-cn，默认端口 17864；Ctrl+C 停止
```

源码仓库内还提供便捷脚本（位于 `fixtures\bridge\`）：

- `启动桥接.cmd`：前台启动 `node main.js --bridge`（带控制台，便于看日志与 Ctrl+C 停止）。
- `检查桥接.cmd`：请求 `/health` 与 `/qoder` 并输出摘要。
- `安装自启动.cmd`：在当前用户「启动」文件夹创建 `Daozai Qoder Bridge.lnk`（`wscript.exe` + `start-hidden.vbs` + 解析到的 `node.exe` 路径），登录后隐藏启动桥接（不弹黑框），并立即后台启动一次；无需管理员权限、不写注册表。
- `取消自启动.cmd`：删除启动快捷方式并结束命令行含本插件 `main.js` 完整路径且带 `--bridge` 的自启动桥接进程；重复运行安全。
- `autostart.ps1` 状态查看：`powershell -NoProfile -ExecutionPolicy Bypass -File fixtures\bridge\autostart.ps1 status`。如升级/移动 Node.js，重新运行 `安装自启动.cmd`；`取消自启动.cmd` 不误杀手动以相对路径启动的桥接，只提示端口仍在响应。

> 集市安装的副本没有 `fixtures\bridge\` 脚本：可在已安装插件副本（含 `main.js`）目录运行 `node main.js --bridge`，或从源码仓库的 `plugins/muqing.qodertask/fixtures/bridge/` 取用这些脚本。插件的「桥接」页提到的 `bridge/启动桥接.cmd` 即指这类便捷脚本；没有脚本时按上面的 `node main.js --bridge` 方式启动即可。

### 3. 授权数据源

插件设置 →「授权数据源」中确认预填地址 `http://127.0.0.1:17864/qoder` 并点授权读取。桥接未启动或未授权时，首页会显示地址与启动步骤（点右上角「桥接」可查看并复制地址）。

## 界面

- **首页**：标题「Qoder」+ 运行/完成计数、右上角 `桥接` / `样式` / `调色` / 常驻 pin 按钮；第二行 `今日 … ›`（用量统计入口）与任务分页 `‹ n/m ›`；任务行显示项目短名、状态（进行中 / 长时间无更新 / 已完成 / 已中断 / 状态未知）与耗时、本轮 Token 与输入/输出（或「本轮 X 额度 · Token 未上报」）、缓存命中率与上下文剩余。
- **任务详情页**：项目、状态、耗时、上次活动、模型；本轮 Token（或 credits）、输入/输出/缓存读取/命中率、上下文剩余与进度条、本轮额度、会话累计 Token 与 credits、开始/完成时间；离线时标注仅展示缓存数据。
- **用量统计页**：`今日` / `本周` / `本月`；主指标在 `额度(credits)` ↔ `Token` 切换；柱状图（24 小时 / 周一至周日 / 整月每日）、缓存命中率、请求数；各周期按所选指标排序的项目排行（前 10，可滚动）。
- **提示与预警**：任务完成时出现绿色提示条与常驻「Qoder 任务已完成」徽标（60 秒，可关闭，可在设置关闭 `notify-complete`）；运行中任务本轮上下文剩余 ≤ `context-alert` 时出现琥珀色提示条（60 秒，可关闭）。
- **样式 / 调色面板**：滑动条调字号、留白、行高、间距、圆角、面板高度、线宽、字重、常驻字号/长度并实时预览，支持恢复默认；自定义强调/正文/说明/卡片/底色/完成/警告 7 个颜色。

## 数据来源与读取范围

桥接只读 Qoder IDE 会话记录：`%USERPROFILE%\.qoder-cn\projects\<项目 slug>\<sessionId>.jsonl`（仅根目录下的 `.jsonl`，最近 45 天更新，最多 48 个、最多 64 个项目目录、4096 个目录项、单文件 64 MiB、单次扫描 96 MiB、单行 4 MiB；按 `ino/dev/size/mtime` 增量读取，文件过大时只读末尾并提示，坏行跳过）。**不读取** `.auth/`、`settings.json`、`state.vscdb`、`umid-cache.json` 等凭据文件。

解析规则：

| 记录 | 用途 |
| --- | --- |
| `user`（`humanInput.mode === "prompt"`，或非 `toolUseResult` 且含 `text` 且无 `tool_result` 块） | 新一轮开始：`turnStartedAt`、重置本轮用量 |
| `assistant`（`message.usage`） | 每个 `message.id` 只在最后一条带 `usage`：累计会话/本轮 Token、credits、上下文比例；按本地日/小时入桶 |
| `assistant`（`message.stop_reason`） | `end_turn / max_tokens / stop_sequence / refusal` → 本轮完成并记完成事件；`tool_use / pause_turn` → 仍在进行 |
| `assistant`（`message.model`） | 模型名（忽略 `<synthetic>`） |
| `system`、`cwd` 字段 | 活动时间与项目短名（仅取 `cwd` 最后一段目录名） |
| `runtime-config` | 模型名 / 项目短名 |

字段口径：

- `input_tokens` 包含 `cache_read_input_tokens`，`totalTokens = input_tokens + output_tokens`，不重复加缓存；缓存命中率 = `cache_read_input_tokens / input_tokens`。
- `context_usage_ratio` = `input_tokens / 上下文窗口`，上下文剩余 = `(1 - ratio) × 100%`。
- `credits` 只有部分模型上报：`auto` / `dfmodel` 会给出 `credits` 与 `context_usage_ratio` 但 Token 为 0；`deepseek-v4.1-flash-1214` 上报真实 Token 但 `credits` 为 0。插件分别显示「本轮 X Token…」「本轮 X 额度 · Token 未上报」；这里的「额度」仅指 credits 消耗量，不是套餐额度或剩余额度。
- 任务状态：`running`（未结束轮次且 30 分钟内有活动）、`interrupted`（未结束且 30 分钟无活动）、`completed`（最后一条终态消息）、`unknown`；插件展示时已完成任务保留 `keep-done` 分钟（默认 5），已中断保留 12 小时。
- 统计页：今日 = 24 小时柱，本周 = 周一起 7 天，本月 = 1 日至月末（按桥接机器本地时区分桶）；项目排行按所选指标取前 10（桥接每个周期最多提供 12 个项目，按请求数排序）。
- 关于套餐额度：Qoder 本机没有明文套餐额度/剩余值（`state.vscdb` 中的 `creditUsage`/`userPlan` 为 Electron 加密数据），本插件不读取凭据、不展示套餐额度、预算或重置日历。

## 只读桥接接口

- `node main.js --bridge [--home <dir>] [--port <port>]`，仅监听 `127.0.0.1`，`Ctrl+C` 停止；无任何写接口。
- `GET /health` → `{service:"daozai-qoder-bridge", version, limits, scan:{...}, endpoint, pid, scanIntervalMs}`。
- `GET /qoder` → 200 JSON，字段固定为：

```
schema:1, bridgeVersion, observedAt(ms), error, completionEpoch, completionCursor,
completions:[{id, project, at(ms)}],
tasks:[{id, project, status, updatedAt, startedAt, completedAt, model,
        usage{ inputTokens, outputTokens, cachedInputTokens, totalTokens, credits, contextRemainingPct },
        turnUsage{同上|null}, usageAt }],
stats:{ day{key, bars[24], total, projects[]}, week{key, bars[7], ...}, month{key, bars[28..31], ...} }
```

  聚合对象为 `{t: Token合计, i: 输入, c: 缓存读取, o: 输出, cr: credits(2位), r: 请求数}`，项目对象额外带 `name`；不含 `windows / quotaAt / daily`。其他方法/路径 404；带 `Origin` 头或 `Host` 不是 `127.0.0.1:<port>` 返回 403。实测真实数据约 11.6 KB（远小于宿主 128 KiB 上限），响应约 3–15 ms。
- 采集节奏：`fs.watch(projects, {recursive:true})` 100ms 防抖 + 1s 轮询 + 请求时 200ms 节流按需重扫；完成事件以 `completionEpoch` + 递增 `completionCursor` 传给插件，插件保存游标只对新增完成提示一次（60 秒）；桥接重启不补发旧事件。
- **只返回**：会话 ID、项目目录末段名、模型名、状态与时间戳、Token/credits 统计、完成事件。**不返回**：消息正文、提示词、工具参数/结果、`humanInput`、完整文件路径、凭据。
- 桥接仅监听回环地址，运行期间同机其他程序也可能读取该端口返回的统计信息；它不写任何文件，不需要时可停止。

## 设置项（21 个）

| 分组 | key | 说明 | 默认 |
| --- | --- | --- | --- |
| 预警 | `context-alert` | 上下文剩余百分比预警（0 关闭） | `10` |
| 任务 | `title` | 常驻显示名称 | `Qoder` |
| | `project` | 项目目录名筛选（`*` 全部） | `*` |
| | `max-tasks` | 每页会话数（1–5） | `3` |
| | `keep-done` | 完成任务保留分钟数（0–60） | `5` |
| | `task-style` | 运行指示图形：旋转圆环 / 呼吸直线 / 旋转弧线 | `ring` |
| | `notify-complete` | 任务完成时在岛上显示提示 | `true` |
| 外观 | `style-editor` | 打开样式面板（滑动条 / 预览 / 恢复默认） | `false` |
| | `color-editor` | 打开自定义调色板（在功能页查看） | `false` |
| | `density` | 舒展 / 紧凑 | `comfortable` |
| | `surface` | 圆角卡片 / 极简透明 | `card` |
| | `text-size` / `title-size` / `detail-size` | 任务/标题/说明字号（10–22 / 12–26 / 8–16） | `14 / 18 / 10` |
| | `padding` | 左右留白（0–24） | `8` |
| | `row-height` | 任务行高（44–120） | `64` |
| | `block-gap` | 卡片与区块间距（0–24） | `8` |
| | `corner-radius` | 卡片圆角（0–24） | `14` |
| | `panel-height` | 面板最大高度（180–360） | `360` |
| | `stroke-width` | 图形线宽（1–8） | `4` |
| | `font-weight` | 文字字重：常规 / 中等 / 粗体 | `400` |

样式面板另有 2 个仅保存在私有 `customStyle` 的字段：`pinned-text-size`（9–14，默认 11）、`pinned-width`（96–156，默认 132）。

## 已知限制

1. **不展示套餐额度/预算**：Qoder 本机没有明文套餐额度，插件只展示真实的 Token 与 credits 消耗统计，不推算剩余额度或重置日期。
2. **Token 与额度口径因模型而异**：`auto`/`dfmodel` 只上报 credits，`deepseek-v4.1-flash-1214` 只上报 Token（credits 为 0），不同模型数字不能直接相加比较；统计页默认以 credits 为主指标，可切 Token。
3. **需要 Node.js 18+ 启动桥接**：插件不内嵌运行时；可手动 `node main.js --bridge` 或使用源码仓库 `fixtures/bridge/` 的启动与自启动脚本（不随集市包分发）。若把桥接包成名为 `QoderBridge.exe` 的本地应用并在插件设置「本机应用授权」添加，可由岛仔按 `apps.launch` 拉起。
4. **范围与时间窗**：只统计最近 45 天更新、最多 48 个 `.jsonl` 的会话；被截断文件只计入末尾可见部分（footer 显示 error）。
5. **无原生 Qoder 会话跳转 / 弹窗**：清单未声明 `notice`，点击任务只打开插件内详情页。
6. **完成判定依赖 `stop_reason`**：超过 30 分钟无新写入的未完成轮次记为「已中断」，继续写入后恢复为进行中。
7. **Qoder 日志格式可能变化**：解析器按当前观测到的 `user/assistant/system/runtime-config` 结构编写，字段名变化需同步更新 `consumeLine`。
8. **画布高度上限 360**：任务列表过长时内部滚动；`panel-height` 可调至 180。

## 许可与致谢

MIT，见 `LICENSE`（保留原项目版权行 `Copyright (c) 2026 小唐的Token and Daozai contributors` 与本插件版权）。

- **来源**：本项目参考并改自 **小叶不想敲代码** 的「Codex 任务监控」（`yzq.codextask`，MIT，[原项目目录](https://github.com/Renly1994/xiaotang-daozai-plugins/tree/main/plugins/yzq.codextask)）。任务的页面组织、画布绘制、样式面板、调色板、完成提示与状态页交互大量参考/改编自该项目。
- **改写部分**：Qoder 会话 JSONL 解析、任务状态判定、日/周/月聚合、只读桥接与“无套餐额度”的展示均为本插件针对 Qoder 重新编写，不包含 Codex 原生任务、Hooks 或任何账户凭据处理。
- 封面 `cover.png` 为本插件自绘 PNG；感谢原作者的 MIT 开源与设计参考。
