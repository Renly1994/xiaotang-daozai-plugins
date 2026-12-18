# 音量混音器

在「状态详情」调节 Windows 主音量、应用音量、静音和默认输出设备。

面向岛仔（Daozai）Windows 版的独立状态页插件。插件通过本机回环 HTTP 读取「岛仔音频桥接助手」的音量状态，在状态页画布里调节主音量、单个应用音量、静音和默认输出设备；写入命令由岛仔的写代理转发，插件脚本本身不发起网络请求、不读取凭据文件。

- 插件 ID：`com.feilai.volume-mixer`
- 版本：`1.0.0`
- 作者 / 维护者 GitHub 账号：`lai-2007`
- 接口 `api: 1`，`runtime: js`，归属 `status`
- 适配并实测：岛仔 **0.6.77 官方版**（未使用任何宿主补丁）
- 依赖：岛仔音频桥接助手 v0.2.2，默认 `http://127.0.0.1:39778`

## 功能

- 主音量与应用音量：5% 步进的点击区（21 档），点滑轨对应位置即可设定。
- 应用会话列表：最多显示 8 个会话，选中项置顶并在上方面板显示音量与静音按钮；每行可单独静音。
- 输出设备页：列出活动输出设备，当前默认设备标「使用中」，点击其他设备切换；超过 6 个时列表可滚轮滚动，最多 32 个。
- 切换设备期间显示「正在切换输出设备」，读到新默认设备的状态后自动回到应用页。
- 写入成功后按回执乐观更新显示，来源更新后自动以真实数据为准；失败或限频时底部显示简短原因。
- 会话列表每 5 秒刷新（状态页展开或常驻卡片可见时；后台/锁屏至少 60 秒）。

## 平台与运行环境

| 项 | 要求 |
| --- | --- |
| 操作系统 | **Windows 10 / Windows 11（x64）**。桥接服务基于 .NET 8 `net8.0-windows` 与 Windows Core Audio（NAudio、PolicyConfig COM），不支持 macOS、Linux。 |
| 岛仔 | 支持插件的 Windows 版，实测 0.6.77 官方版；需带「设置 → 插件」与「开发者工具」。 |
| .NET 8 SDK | **首次从源码发布桥接服务时需要**。若桥接助手已附带编译好的独立版可执行文件，终端用户无需 SDK；首次启动调用 `dotnet publish` 时必须安装 .NET 8 SDK（8.0.x）。 |
| 网络 | 只需本机回环 `127.0.0.1:39778`，不需要外网，也不打开入站端口。 |

## .NET 8 环境检查方法

桥接助手整合包内提供 `检查.NET8环境.bat`（配套 `scripts\Check-DotNet8.ps1`）：

1. 双击 `检查.NET8环境.bat`。
2. 脚本用 `dotnet --list-sdks` / `--list-runtimes` 并扫描常见安装目录，列出 .NET 8 SDK 与运行时版本。
3. **已安装 .NET 8 SDK**：显示「无需安装」，按回车退出。
4. **未安装**：提示「是否需要安装 .NET 8 SDK？需要回复 Y，不需要回复 N」。回复 `Y` 会执行微软官方 Windows 命令行指令
   `winget install --id Microsoft.DotNet.SDK.8 --exact --accept-package-agreements --accept-source-agreements`；
   没有 winget 时回退官方 `dotnet-install.ps1 -Channel 8.0 -Quality GA`。回复 `N` 直接退出。安装可能弹出 UAC 提权，装完建议重开命令行窗口并复检。

只有 .NET 8 运行时而没有 SDK 时，脚本会明确提示「无法发布桥接服务」并同样进入询问。

## 桥接服务的获取方式与当前投稿限制（请审核方注意）

**本次投稿只包含插件目录 `plugins/com.feilai.volume-mixer/` 下的 5 个文件，桥接服务源码、BAT 脚本、PowerShell 脚本、C# 项目与可执行文件均未随本次投稿提交，本仓库中也没有这些内容。**

- 桥接服务以作者另行提供的独立整合压缩包 `Daozai-Volume-Mixer-Full-v1.0.0.zip` 形式分发（内含 `bridge/Daozai-Volume-Mixer-v0.2.2/` 的完整桥接服务、.NET 8 环境检查模块、启动/停止/重启/状态 BAT、PowerShell 管理脚本与 C# 源码）。
- **目前没有公开的源码仓库或下载链接**，因此这里不提供任何下载地址；审核若需要核验桥接服务源码，请向作者索取该整合包，作者再按官方 `docs/author-submission.md` 中「需要桥接服务时，附上源码和用户手动启动、停止的方式」的要求补充。
- 这是本次投稿与官方投稿指南之间的**已知差距**：指南要求附源码，而官方 `scripts/submission.py` 的 PR 文件范围与文件白名单只允许 `plugins/<插件 ID>/` 下的 `plugin.json`、`main.js`、`cover.png`、`README.md`、`LICENSE` 等文件，`.bat`/`.ps1`/`.cs`/`.csproj` 不允许入库。作者选择在 README 与 PR 中如实说明获取方式与手动启停方式，未虚构任何下载链接，也未擅自把桥接源码塞进插件仓库。

## 桥接服务启动与停止

桥接助手需要**用户手动启动和停止**，插件不安装、不注册、不拉起任何后台服务或自启动项。

1. 双击 `启动音频桥接.bat`，打开「岛仔音频桥接助手」菜单。
2. **输入 `1`，然后回车**（`1. 一键启动`）：首次运行会自动发布 Windows x64 独立版桥接服务（需要 .NET 8 SDK），随后启动。
3. 等待命令窗口出现监听端口信息 `Listening: http://127.0.0.1:39778`（或 `启动成功：http://127.0.0.1:39778`）。
4. 浏览器打开 `http://127.0.0.1:39778/health`，应返回 `{"ok":true,"service":"DaozaiVolumeBridge"}`。
5. 停止：在同一菜单输入 `2` 停止服务；也可输入 `3` 重启、`4` 查看服务/音频状态、`9` 打开日志目录，最后输入 `0` 退出菜单。另有 `停止音频桥接.bat`、`重启音频桥接.bat`、`查看音频桥接状态.bat` 可直接调用。菜单中的 `7`/`8` 才会开启/关闭 Windows 登录自启动，默认不开启。
6. 服务停止后岛仔显示「桥接服务未连接」，重新启动后自动恢复。

**默认监听地址：`http://127.0.0.1:39778`（仅本机回环，不监听 `0.0.0.0`，不访问外部网络）。**
`GET /health` 用于健康检查、无需鉴权；`GET /status` 与 `POST /command` 要求 `Authorization: Bearer <Token>`，未通过返回 401。

## 获取 Token 与插件配对

1. 在桥接服务菜单中**输入 `5`，然后回车**（`5. 查看 Token 文件位置`）。窗口会显示 `Token 文件：…`，并自动用记事本打开该文件。
2. Token 文件位置为 `%LOCALAPPDATA%\DaozaiVolumeMixer\config\token.txt`（首次启动时自动生成，长度不少于 40 字符，脚本会尝试收紧该文件的 Windows 权限）。打开后**复制完整 Token 值**，不要改动或截断。
3. 打开岛仔，进入「设置 → 插件 → 已安装」，启用「音量混音器」后打开插件详情。
4. 在「授权数据源」授权本机回环读写：读取地址 `http://127.0.0.1:39778/status`（清单已预填），写入路径 `/command`。
5. 找到「配对凭证」输入框，**将复制的 Token 粘贴进去**，保存并等待连接成功。
6. Token 由岛仔宿主保存在 Windows 凭据管理器并注入 GET / POST 的 Bearer 请求头；插件脚本不读取、不保存、不输出 Token，含配对凭据的响应会被宿主丢弃。若需更换 Token，在菜单输入 `6` 重新生成（会重启服务），之后需在插件里重新填写配对凭证。

## 安全与隐私说明

- 插件清单只声明 `source.read: "loopback"` 与 `source.write: "loopback"`，不声明 `network`、`attribution`；所有通信限定 `127.0.0.1:39778`，不访问外网、不上传音量数据或应用名。
- 桥接服务 `UseUrls("http://127.0.0.1:39778")` 仅监听本机回环；`/status` 与 `/command` 通过 `TokenStore.IsAuthorized` 做 Bearer Token 校验，未授权返回 401。
- Token 保存在用户本机 `%LOCALAPPDATA%\DaozaiVolumeMixer\config\token.txt`，由岛仔宿主注入请求头；插件不接触凭据文件，也不把 Token 写进 `storage` 或输出。
- 私有数据 `storage` 只保存视图与选中状态（`selected`、`sessionMap`、`deviceMap`、`view`、`overlay`、`pending`、`switchPending`），几百字节，`dataVersion: 1`；不含应用路径、进程完整信息或个人配置。
- 桥接服务默认不创建自启动项，日志只写在本机 `logs/` 目录；本次投稿不含任何真实 Token、`token.txt`、日志或个人配置。
- 安全与隐私问题可通过仓库 `.github/SECURITY.md` 的私密报告渠道反馈。

## 设置项

两项都在 `plugin.json` 的 `settings` 中，由用户在插件详情／归属模块的插件设置里填写，`refresh` 每次从 `input.settings` 读取，不写进 `storage`。

| 键 | 类型 | 标签 | 默认值 | 作用 |
| --- | --- | --- | --- | --- |
| `title` | `text` | 名字 | `lai-2007`（取自作者 GitHub 账号，可修改） | 显示在状态卡 `summary` 前缀和画布底部右侧 |
| `target` | `date` | 目标日期 | `2026-12-25` | 与宿主传入的当天日期计算天数，显示为「目标还有 N 天 / 就是今天 / 已过 N 天」 |

## 权限与读写的数据

清单声明 `permissions: {"source.read": "loopback", "source.write": "loopback"}`，并填写 `loopbackDefaultUrl: "http://127.0.0.1:39778/status"`、`loopbackBearer: true`、`writeSources: [{"key":"audioCommand","path":"/command"}]`。

- **读取（GET，由宿主发起）**：用户授权的完整地址 `http://127.0.0.1:39778/status`。最多读取 128 KiB，请求预算 2 秒。使用的字段：
  - `ok`
  - `defaultOutput` 与 `outputs[]`：`id`、`name`、`isDefault`
  - `masterVolume`（0–100）
  - `sessions[]`：`id`、`appName`、`processId`、`volume`（0–1）、`muted`
  - `updatedAt`（判断乐观显示是否已被新数据覆盖）
- **写入（POST，仅在用户点击后由宿主代理）**：同一主机的 `/command`，JSON 对象上限 8 KiB、响应上限 64 KiB、超时 3 秒，官方 0.6.77 限制每插件每分钟 10 次。提交的命令：
  - `{"op":"set_master_volume","volume":0.0-1.0}`
  - `{"op":"set_volume","sessionId":"pid-…","volume":0.0-1.0}`
  - `{"op":"set_mute","sessionId":"pid-…","muted":true|false}`
  - `{"op":"set_default_output","deviceId":"…"}`
  - 回执由宿主再次调用 `action`，放在 `input.action.lastWrite`（`{status, body}` 或 `{error}`）。
- 本机来源按规范不声明 `network` 与 `attribution`。

## 安装试用

1. 按「.NET 8 环境检查方法」和「桥接服务启动与停止」确认 `/health` 正常，并按「获取 Token 与插件配对」准备好 Token。
2. 打开岛仔「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」，选择本目录的 `plugin.json`。
3. 回到「已安装」启用「音量混音器」。
4. 在插件详情的「授权数据源」授权本机回环读写并填写「配对凭证」，保存并等待连接成功。
5. 在「设置 → 页面管理 → 状态详情」确认「音量混音器」已开启；在插件所属设置页可修改「名字」和「目标日期」。

修改源码后，选择「保留数据」卸载，再从同一 `plugin.json` 路径安装并启用，核对原设置与新效果。

## 使用

- 主音量／应用音量：点击滑轨对应位置（5% 步进）。此版本**不支持按住拖动**，见下节。
- 选应用：在列表点选；选中应用在上方面板显示，图标为应用名首字的彩色徽标。
- 静音：点主面板右侧胶囊，或列表每行右侧的小胶囊。
- 输出设备：点顶部「输出 N」标签，点击非默认设备切换。

## 校验与测试（如实记录）

本机岛仔 0.6.77 执行（把程序路径换成自己的岛仔安装位置）：

```powershell
$island = 'D:/你的目录/daozai.exe'
$manifest = (Resolve-Path './plugins/com.feilai.volume-mixer/plugin.json').Path
& $island --plugin-test $manifest | Out-Host
$LASTEXITCODE
```

`--plugin-test` 实际结果：**校验通过，返回码 0**；能力自检 `status.page / status.canvas / action` 为「实验」，`settings / timer / storage` 为「可用」，refresh 用时约 14–22 ms（低于 30 ms 限制）。未授权时输出 `等待授权数据源` 属预期状态，非失败。

`--input` 只接受 `settings`、`storage`、`now`、`inputState`、`sources` 五个字段（`today` 由宿主按 `now` 推导）。已用模拟数据核对以下场景，全部通过：

| 场景 | 核对内容 |
| --- | --- |
| 正常读数（5 个会话、2 个设备） | `status.summary`、`65% / 25%` 乐观值、21 档点击区、无 `drag`／`image` 节点 |
| 输出设备页（8 个设备） | `view: devices`、滚动列表、`deviceMap` 8 项 |
| 未授权 / 来源不可用 | `offline` 状态与授权、启动提示 |
| 来源返回非 JSON | `error` 状态与错误卡片 |
| 切换设备中 | `switchPending` 与「正在切换」画布 |
| 修改名字与日期 | `测试用户 · 目标就是今天`，设置即时生效 |

另用 Node 模拟宿主 `action → request → lastWrite` 流程，覆盖点击档位取整、21 档点击区、标签切换、选择应用、静音、设备切换、回执乐观更新、失败／限频提示、8 个会话高度上限、离线与损坏数据，共 **26 项断言全部通过**。

**尚未完成的真实联调**：本次未执行从源码 `dotnet publish` 构建、桥接服务完整启停流程、`/status` 与 `/command` 的真实 Token 验证、音量控制与静音的实机效果，以及岛仔插件与桥接服务的完整联调。这些项目待审核或后续阶段补测，不标记为通过。

## 与补丁版 1.2.0 的差异 / 已知限制

- **画布拖动已回退**：官方 0.6.77 没有 `drag` 节点、`input.supports_canvas_drag` 和 `input.action.drag.value`，本插件只用 `hit` 点击区（5% 步进 21 档），不需要替换宿主程序。
- **应用图标改为首字徽标**：SDK 不能读取任意 EXE 图标、网络图片或 base64；且本次只改动 `main.js`、`plugin.json`、`cover.png`（及本 README），不随包附带 `icons/`。
- **写代理限频**：官方 0.6.77 每插件每分钟最多 10 次 POST，且写后不立即重读来源；切换设备后由 5 秒定时刷新带回新会话（期间显示「正在切换」）。补丁版提到的 1800 次/分钟和写后立即重读不可用。
- 不使用 `hover.fill` 与 `status.fields`，规避官方宿主上透明热区的悬停显示问题。
- `refreshSeconds: 5` 仅在状态页展开或常驻卡片可见时生效；后台或 Windows 锁屏时至少 60 秒。
- 输出设备只列桥接返回的活动设备；不支持切换录制设备或系统级静音。会话最多显示 8 个，同一 PID 的多个会话合并为一项。
- **桥接服务源码未随本次投稿提交，且暂无公开下载链接**：详见「桥接服务的获取方式与当前投稿限制」。

## 文件

```text
plugins/com.feilai.volume-mixer/
├── plugin.json   # 清单：状态页、画布、动作、设置、回环读写、刷新间隔
├── main.js       # refresh / action（每次从头运行，状态放 storage）
├── cover.png     # 1280 × 720 封面
├── README.md     # 本文件
└── LICENSE       # MIT（保留模板原有版权与许可）
```

## 许可与分发授权

`main.js` 由仓库 `templates/date-countdown` 模板（MIT，Copyright (c) 2026 小唐的Token and Daozai contributors）改写，保留原有 MIT 版权与许可，见 `LICENSE`。封面与插件逻辑由作者提供；本包不含任何第三方应用图标。作者确认有权提交本插件及素材，并同意岛仔集市和 Gitee 镜像托管、复制和分发本次审核通过的版本。
