# Qoder 任务监控

岛仔（Daozai）状态页插件：把 **Qoder IDE 本机会话记录** 变成岛上的任务进度、Token / credits 用量统计与趋势、上下文剩余与完成提示。

- 插件 ID：`muqing.qodertask`，版本 `1.0.3`，API 1，JS 运行时（`main.js` 内含 QuickJS 部分与 Node 只读桥接，顶部内嵌完整 MIT 许可声明）。
- 归属：`status`（独立功能页）；21 个设置项；能力 `settings / storage / timer / status.page / status.canvas / island.pinned / action / apps.launch`。
- 权限：`source.read: "loopback"` + `source.write: "loopback"`、`loopbackBearer: true`、`writeSources: [{key:"ack", path:"/ack"}]`；预填地址 `http://127.0.0.1:17864/qoder`。写入权限仅用于满足宿主开启「本机配对凭据（loopbackBearer）」的前提，插件不会主动发起写请求；`/ack` 只返回 204。
- 本版本**不展示套餐额度、周期预算、额度重置日历或额度账号**。
- 来源与致谢：本项目参考并改自 **小叶不想敲代码** 的「Codex 任务监控」（[yzq.codextask](https://github.com/Renly1994/xiaotang-daozai-plugins/tree/main/plugins/yzq.codextask)，MIT）。页面结构、画布绘制、样式/调色面板与交互沿用其思路，任务数据源、JSONL 解析、统计与 Qoder 桥接为本插件重写；详见文末「许可与致谢」。

## 包内文件

```text
plugins/muqing.qodertask/
├── plugin.json        清单（21 个设置项、loopbackBearer、writeSources）
├── main.js            QuickJS 插件入口（refresh / action）+ Node 只读桥接源码（--bridge）+ 顶部内嵌完整 MIT 许可
├── cover.png          封面（1280×720，112 KB，PNG）
├── README.md          本文件
├── LICENSE            MIT（保留原项目版权行与署名）
├── TESTING.md         本地验证记录（开发文件，不随集市包安装）
└── fixtures/bridge/   桥接便捷脚本（开发文件，不随集市包安装）
```

`fixtures/` 下的 `启动桥接.cmd`、`检查桥接.cmd`、`安装自启动.cmd`、`取消自启动.cmd`、`autostart.ps1`、`start-hidden.vbs` 供源码用户或本地试装使用；集市安装只包含 `plugin.json`、`main.js`、`cover.png`，没有这些便捷脚本，也没有 `LICENSE` 文件（完整 MIT 许可已内嵌在 `main.js` 顶部），直接用 Node.js 运行 `main.js --bridge` 即可。

## 快速开始

### 1. 安装插件

- 在岛仔「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」选择本目录的 `plugin.json`，然后打开开关。
- 或校验/打包：

```powershell
$island = 'D:\路径\daozai.exe'
$manifest = (Resolve-Path './plugins/muqing.qodertask/plugin.json').Path
& $island --plugin-test $manifest
& $island --plugin-pack $manifest ..\muqing.qodertask.zip
```

### 2. 启动只读桥接（需要 Node.js 18+，只用到内置模块）

方式一（命令行）：

```powershell
cd <含 main.js 的插件目录>
node main.js --bridge
# 可选参数：--home <Qoder 数据目录>  --port <端口>  --token-file <配对凭据文件>
# 默认目录为 %QODER_HOME% 或 %USERPROFILE%\.qoder-cn，默认端口 17864
```

方式二（源码仓库便捷脚本）：双击 `fixtures\bridge\启动桥接.cmd`。检查与显示配对凭据：双击 `fixtures\bridge\检查桥接.cmd`。集市安装副本不含 `fixtures\bridge\`，请在含 `main.js` 的插件副本目录直接运行 `node main.js --bridge`（启动输出会显示配对凭据），或从源码仓库取用这些脚本。

**配对凭据（Bearer token）**：桥接默认要求认证，防止本机其它程序随意读取：

- 首次启动自动生成 48 位十六进制随机 token，保存到 `%USERPROFILE%\.daozai-qoder-bridge\token`（可用 `--token-file`、环境变量 `QODER_BRIDGE_TOKEN_FILE` 或 `QODER_BRIDGE_TOKEN` 覆盖），并在启动控制台 / `检查桥接.cmd` / `安装自启动.cmd` 的输出里显示。
- 岛仔授权数据源时填写该配对凭据（见下）。宿主将其存入 Windows 凭据管理器，并对已授权的 GET/POST 自动注入 `Authorization: Bearer <token>`。桥接对缺失或错误的凭据一律返回 **401**（`/qoder`、`/health`、`POST /ack` 均需认证）；`Host`/`Origin` 校验仍保留（403）。响应中不会包含凭据。
- 需要轮换凭据时：停止桥接，删除 token 文件（或更换 env token），重新启动桥接，再在岛仔重新填写新的配对凭据。
- 自启动脚本（`fixtures\bridge\安装自启动.cmd`）会在当前用户「启动」文件夹创建 `Daozai Qoder Bridge.lnk`（`wscript.exe` + `start-hidden.vbs` + 解析到的 `node.exe` 路径），登录后隐藏启动桥接（不弹黑框），并立即后台启动一次后打印配对凭据；`fixtures\bridge\取消自启动.cmd` 删除快捷方式并结束命令行含本插件 `main.js` 完整路径且带 `--bridge` 的自启动桥接进程；重复运行安全。

### 3. 授权数据源

插件设置 →「授权数据源」中确认预填地址 `http://127.0.0.1:17864/qoder` 并填写配对凭据（用 `fixtures\bridge\检查桥接.cmd` 查看）后授权。未授权或未启动桥接时，首页显示地址、启动步骤与「待授权」。

**权限撤销与停止桥接的区别**：

- **在岛仔撤销数据源授权 / 更新配对凭据**：岛仔立即停止读取并向插件返回未授权/离线，状态页回到「待授权」页（不显示缓存快照）；桥接进程不受影响，仍在本地端口监听，但只接受携带正确 Bearer 凭据的请求（已撤销的旧凭据不再由岛仔发送；如凭据已泄露，应轮换 token）。撤销授权不会删除本机 token 文件或停止桥接。
- **停止桥接（Ctrl+C / 取消自启动 / 结束进程）**：端口不再监听，任何本机程序都无法访问；岛仔读取失败，插件进入「数据源离线」并回退到上次快照（底部提示离线），统计页保留旧缓存；重新启动桥接后自动恢复。停止桥接不会删除 token 文件，下次启动沿用同一凭据（需轮换时按上文删除 token 文件）。
- **残余风险**：同一 Windows 用户下的程序仍可能读取 token 文件或调用凭据管理器；如不长期使用，请停止桥接或删除 token 文件。桥接仅监听 `127.0.0.1`。

### 4. 查看

- **首页**：标题「Qoder」+ 运行/完成计数、右上角 `桥接` / `样式` / `调色` / 常驻 pin 按钮；第二行 `今日 … ›`（用量统计入口，数据不完整时带「（部分）」，不可用时显示「统计不可用」）与任务分页 `‹ n/m ›`；任务行显示项目短名、状态与耗时、本轮 Token 与输入/输出（或「本轮 X 额度 · Token 未上报」）、缓存命中率与上下文剩余。
- **任务详情页**：项目、状态、耗时、上次活动、模型；本轮 Token（或 credits）、输入/输出/缓存读取/命中率、上下文剩余与进度条、本轮额度、会话累计 Token 与 credits、开始/完成时间；离线时标注仅展示缓存数据。
- **用量统计页**：`今日` / `本周` / `本月`；主指标在 `额度(credits)` ↔ `Token` 切换；柱状图（24 小时 / 周一至周日 / 整月每日）、缓存命中率、请求数；项目消耗排行按**当前所选指标**分别取榜（详见下文）。
- **提示与预警**：任务完成时出现绿色提示条与常驻「Qoder 任务已完成」徽标（60 秒，可关闭，可在设置关闭 `notify-complete`）；运行中任务本轮上下文剩余 ≤ `context-alert` 时出现琥珀色提示条（60 秒，可关闭）。
- **样式 / 调色面板**：滑动条调字号、留白、行高、间距、圆角、面板高度、线宽、字重、常驻字号/长度并实时预览，支持恢复默认；自定义 7 个颜色目标。

## 数据来源与读取范围

桥接只读 Qoder IDE 会话记录：`%USERPROFILE%\.qoder-cn\projects\<项目 slug>\<sessionId>.jsonl`（仅根目录下的 `.jsonl`，最近 45 天更新，最多 48 个、最多 64 个项目目录、4096 个目录项、单文件 64 MiB、单次扫描 96 MiB、单行 4 MiB；按 `ino/dev/size/mtime` 增量读取）。**不读取** `.auth/`、`settings.json`、`state.vscdb`、`umid-cache.json` 等凭据文件。

解析规则：

| 记录 | 用途 |
| --- | --- |
| `user`（`humanInput.mode === "prompt"`，或非 `toolUseResult` 且含 `text` 且无 `tool_result` 块） | 新一轮开始：`turnStartedAt`、重置本轮用量 |
| `assistant`（`message.usage`） | 每个 `message.id` 只在最后一条带 `usage`：累计会话/本轮 Token、credits、上下文比例；按本地日/小时入桶 |
| `assistant`（`message.stop_reason`） | `end_turn / max_tokens / stop_sequence / refusal` → 本轮完成并记完成事件；`tool_use / pause_turn` → 仍在进行 |
| `assistant`（`message.model`） | 模型名（忽略 `<synthetic>`） |
| `system`、`cwd` 字段 | 活动时间与项目短名（仅取 `cwd` 最后一段目录名） |
| `runtime-config` | 模型名 / 项目短名 |

口径：

- `input_tokens` 包含 `cache_read_input_tokens`，`totalTokens = input_tokens + output_tokens`；缓存命中率 = `cache_read_input_tokens / input_tokens`；`context_usage_ratio = input_tokens / 上下文窗口`，上下文剩余 = `(1 - ratio) × 100%`。
- `credits` 只有部分模型上报（`auto`/`dfmodel` 只报 credits，`deepseek-v4.1-flash-1214` 只报 Token），界面分别显示「本轮 X Token…」「本轮 X 额度 · Token 未上报」；这里的「额度」仅指 credits 消耗量，不是套餐额度。
- 任务状态：`running`（未结束轮次且 30 分钟内有活动）、`interrupted`（未结束且 30 分钟无活动）、`completed`（终态消息）、`unknown`；已完成保留 `keep-done` 分钟（默认 5），已中断保留 12 小时。
- 日/周/月与小时分桶按桥接机器本地时区；本周从周一开始，本月 1 日至月末。
- 套餐额度：Qoder 本机没有明文套餐额度，`state.vscdb` 中为 Electron 加密数据，不读取凭据、不展示套餐额度/预算/重置日历。

## 用量统计的完整性、排行口径

- **分指标取榜**：桥接对每个周期（今日/本周/本月）分别输出 `projectsByTokens`（按 Token 降序）与 `projectsByCredits`（按 credits 降序），各取前 12 个项目（并列按另一指标、请求数、名称排序）；插件按当前所选指标取前 10 展示。不再以请求数截断候选，低请求高用量的项目不会从对应榜单消失。
- **覆盖状态 `coverage`**（桥接响应字段，`stats` 之外的顶层字段）：
  `{ status: "complete" | "partial" | "unavailable", reasons: string[], filesMatched, filesSelected, filesRead, truncatedFiles, deferredFiles, badLines }`。
  - `partial` 触发条件：匹配文件超过 48 个（仅统计最近 48 个）、项目目录超过 64 个、目录枚举超过上限（确有条目未扫描；刚好达到上限且无遗漏仍为 `complete`）、项目目录不可读、会话文件信息读取失败（lstat）、存在无法解析或超长被跳过的记录行（`badLines > 0`）、扫描预算用完（有文件未读取）、文件超过单文件上限或扫描预算受限只统计末尾、部分记录读取失败。`error` 同步给出原因文本。
  - 记录解析：格式错误或超过单行 4 MiB 的行会被跳过并计入 `badLines`，该文件保留已解析的用量，但整体标为 `partial`（不会把漏算后的值当完整总量）；尚未写到换行的尾段保留在 `pendingBytes` 等待写入完成，不标 `partial`，补上换行后的增量扫描只计入一次。
  - `unavailable`：`--home` 下的 `projects` 目录不存在或不可读；此时 `stats` 为 `null`、`tasks` 为空数组，插件首页顶部显示「会话目录不可用」、统计入口为「统计不可用」、metrics 为空（不显示为 0）；统计页显示「统计不可用」及原因，不显示零用量。
- **插件界面标记**：`partial` 时首页统计按钮与 metrics 带「（部分）」、底部提示「部分数据：<原因>」、状态页 `status.note/alert` 同步；统计页标题旁有「部分」角标、卡片副标题带「· 部分数据」、底部说明「部分数据：…」、`status.label` 为 `用量统计（部分）`。`complete` 时与正常一致。

## 只读桥接接口（v1.1.1）

- `node main.js --bridge [--home <dir>] [--port <port>] [--token-file <file>]`；仅监听 `127.0.0.1`，`Ctrl+C` 停止。
- 所有接口（`GET /health`、`GET /qoder`、`POST /ack`）均要求 `Authorization: Bearer <token>`，缺失/错误返回 **401**；`Origin` 头存在或 `Host` 非 `127.0.0.1:<port>` 返回 **403**；其他路径 **404**。启动日志输出端点、配对凭据（仅本机控制台）、凭据文件与 Qoder 目录。
- `GET /health` → `{service:"daozai-qoder-bridge", version:"1.1.1", limits, scan:{bytesRead,maxFileBytes,filesRead,truncatedFiles,deferredFiles,entriesExamined,coverage}, endpoint, pid, scanIntervalMs}`（不含 token）。
- `GET /qoder` → 200 JSON：

```
schema:1, bridgeVersion:"1.1.1", observedAt(ms), error, coverage{...},
completionEpoch, completionCursor, completions:[{id, project, at(ms)}],
tasks:[{id, project, status, updatedAt, startedAt, completedAt, model,
        usage{ inputTokens, outputTokens, cachedInputTokens, totalTokens, credits, contextRemainingPct },
        turnUsage{同上|null}, usageAt }],
stats:{ day{key, bars[24], total, projectsByTokens[≤12], projectsByCredits[≤12]},
        week{...}, month{...} } | null
```

  聚合对象 `{t,i,c,o,cr,r}`，项目对象额外带 `name`。响应**不含**消息正文、提示词、工具参数/结果、完整路径、凭据；含 token 的响应不会被构造。真实数据约 14–15 KB（含两个榜单）。
- `POST /ack`（`writeSources` 声明路径）：需 Bearer，≤8 KiB 返回 204，不保存内容；插件当前不发起写请求。
- 采集节奏：`fs.watch` 100ms 防抖 + 1s 轮询 + 请求时 200ms 节流按需重扫；完成事件以 `completionEpoch` + `completionCursor` 传递，插件按游标只提示新增完成（60 秒），桥接重启不补发旧事件。
- 隐私：除 Bearer 鉴权外，只读 `projects` 下 `.jsonl`；响应只含上列统计字段。

## 设置项（21 个）

| 分组 | key | 说明 | 默认 |
| --- | --- | --- | --- |
| 预警 | `context-alert` | 上下文剩余百分比预警（0 关闭） | `10` |
| 任务 | `title` / `project` / `max-tasks` / `keep-done` / `task-style` / `notify-complete` | 常驻名称 / 项目筛选 / 每页会话数 / 完成保留分钟 / 运行指示图形 / 完成提示 | `Qoder` / `*` / `3` / `5` / `ring` / `true` |
| 外观 | `style-editor` / `color-editor` / `density` / `surface` | 样式面板 / 调色板 / 舒展紧凑 / 卡片或透明 | `false` / `false` / `comfortable` / `card` |
| | `text-size` / `title-size` / `detail-size` / `padding` / `row-height` / `block-gap` / `corner-radius` / `panel-height` / `stroke-width` / `font-weight` | 字号、留白、行高、间距、圆角、面板高度、线宽、字重 | 见 plugin.json 默认值 |

样式面板另有仅存私有 `customStyle` 的 `pinned-text-size`（9–14，默认 11）、`pinned-width`（96–156，默认 132）。

## 已知限制

1. **不展示套餐额度/预算**：只展示真实 Token 与 credits 消耗统计。
2. **Token 与额度口径因模型而异**：`auto`/`dfmodel` 只上报 credits，`deepseek-v4.1-flash-1214` 只上报 Token；统计页默认以 credits 为主指标，可切 Token。
3. **需要 Node.js 18+ 且岛仔支持本机配对凭据**：需声明 `source.write: loopback` + `loopbackBearer` + `writeSources`（宿主用于开启 Bearer 配对校验；已验证岛仔 v0.6.77）。插件不内嵌运行时；可手动 `node main.js --bridge` 或使用 `fixtures/bridge/` 便捷脚本（不随集市包分发）。若把桥接包成 `QoderBridge.exe` 并在插件设置「本机应用授权」添加，可由岛仔按 `apps.launch` 拉起。
4. **范围与时间窗**：最近 45 天、最多 48 个会话文件 / 64 个项目目录 / 单文件 64 MiB / 单次扫描 96 MiB；不满足时统计会标记「部分」（`coverage.status=partial`）并给出原因，目录不可读时标记「不可用」。截断/延迟文件在后续扫描中可能补全。
5. **无原生 Qoder 会话跳转 / 弹窗**：清单未声明 `notice`。
6. **完成判定依赖 `stop_reason`**：超过 30 分钟无新写入的未完成轮次记为「已中断」，继续写入后恢复进行中。
7. **Qoder 日志格式可能变化**：解析器按当前 `user/assistant/system/runtime-config` 结构编写。
8. **桥接版本 v1.1.0 响应含会话/项目字段，仅由 Bearer 凭据保护**：同一 Windows 用户下可读 token 文件或凭据管理器的程序仍可能访问；不需要时停止桥接或删除/轮换 token 文件。
9. **画布高度上限 360**：任务列表过长时内部滚动。

## 许可与致谢

MIT，见 `LICENSE`（保留原项目版权行 `Copyright (c) 2026 小唐的Token and Daozai contributors` 与本插件版权）。

- **来源**：本项目参考并改自 **小叶不想敲代码** 的「Codex 任务监控」（`yzq.codextask`，MIT，[原项目目录](https://github.com/Renly1994/xiaotang-daozai-plugins/tree/main/plugins/yzq.codextask)）。任务的页面组织、画布绘制、样式面板、调色板、完成提示与状态页交互大量参考/改编自该项目。
- **改写部分**：Qoder 会话 JSONL 解析、任务状态判定、日/周/月聚合、带 Bearer 配对凭据的只读桥接、覆盖状态与分指标榜单、无套餐额度展示均为本插件针对 Qoder 重新编写，不包含 Codex 原生任务、Hooks 或任何账户凭据处理。
- 集市 ZIP 不包含 `LICENSE` 文件，因此完整版权与 MIT 许可声明同时内嵌在随包分发的 `main.js` 顶部；仓库目录保留 `LICENSE`。
- 感谢原作者的 MIT 开源与设计参考。
