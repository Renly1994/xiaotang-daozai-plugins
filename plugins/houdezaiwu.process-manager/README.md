# 进程管理器

在状态页查看本机应用的内存与 CPU 占用排行，并可结束应用的全部进程。

按进程树把同一应用的进程合并成一行（例如 `vivaldi ×21`、`Weixin ×14`），每行显示内存和 CPU，最多列出前 36 个应用，滚轮可滑动；可按应用名筛选，设置里可切换按内存 / CPU / 应用名排序、隐藏受保护的系统进程、关闭结束前的二次确认。每页顶部显示快照更新时间；第一次采集还没算出 CPU 或内存无效时显示 `—`，快照超过 2.5 分钟会提示过期，桥接器没有新数据时显示「进程数据暂不可用」。

本版本在只读排行（1.0.0）基础上增加了**结束进程**：点一行选中应用，或输入序号 / 应用名后点「结束」，页面显示「待结束：名称（N 个进程）」，再点「确认」才由宿主向本机桥接器 `POST /kill`，桥接器用 `taskkill /F /T` 结束整棵进程树；成功或失败的原因会显示在页面上。

## 启用

安装后在「设置 → 插件 → 已安装」启用，点插件详情的「授权数据源」：地址填 `http://127.0.0.1:39778/procs`，配对令牌填桥接器目录下 `token.txt` 的内容（一次授权同时用于读取和 `/kill`，宿主把它存进 Windows 凭据管理器并注入 `Authorization`）。

本插件需要先在本机运行配套的**进程桥接器**（v2.0.1，仅监听 `127.0.0.1`，默认要求配对令牌，源码见下方）：

1. 安装 Node.js 18 或更高版本（也可以跳过这步：下一步的 `quick-start.cmd` 会尝试用 winget 自动安装）。
2. 下载桥接器源码（v2.0.1），解压到任意目录。
3. **推荐**：双击目录里的 `quick-start.cmd` —— 它在后台启动桥接器并把配对令牌复制到剪贴板，再按屏幕提示在岛仔里粘贴令牌、保存即可。也可以手动：在该目录打开 PowerShell 运行 `node proc-bridge.mjs`（首次启动会生成 `token.txt`）；想后台运行可双击 `install-autostart.vbs`（登录自启），再运行 `wscript start-bridge.vbs`。
4. 查看令牌：`node proc-bridge.mjs --token`；停止：双击 `stop-bridge.cmd`（或 `node proc-bridge.mjs --stop`）；查看状态：`node proc-bridge.mjs --status`。完整步骤见 `USAGE.md`。

停用或卸载插件后，桥接器独立运行，需要按上面的命令停止。桥接器没启动时插件显示「进程数据暂不可用」。

## 来源与范围

- 数据来源：本机桥接器 `GET http://127.0.0.1:39778/procs`，读取 `at`、`cpuReady`、`cpu`、`mem`、`count`，以及每个进程的 `pid`、`ppid`、`name`、`memMB`、`cpuPct`、`protected`。权限为 `source.read: loopback` 与 `source.write: loopback`（`writeSources` 只声明 `{key:"kill", path:"/kill"}`，宿主每分钟最多提交 10 次、单次超时 3 秒）。不联网，不上传。
- 结束进程的安全边界（都由桥接器再次校验，不只靠界面）：
  - `/kill` 始终要求正确的配对令牌；校验 `Host` 只为本机回环地址加本端口，拒绝带 `Origin` / `Sec-Fetch-Site` 的浏览器请求，只接受 `application/json`、请求体不超过 8 KiB。
  - 快照里的 `protected` 进程（系统关键进程、`svchost`、`explorer`、安全服务等）与 PID ≤ 4 的进程不能结束；`daozai.exe`、桥接器自身及其父进程拒绝结束。
  - 结束前用不超过 `refreshMs`（1.5 秒）的进程快照核对 PID 当前对应的进程名，与请求的 `name` 不符就拒绝（防 PID 复用）；一次最多 64 个 PID。`taskkill /IM` 批量只在请求的 PID 集合恰好等于该名字的全部进程时才会用，否则逐个 `taskkill /F /T /PID`。
  - 默认二次确认；进程树只发根 PID，由 `/T` 带走子进程。结束回执失败或无回执时保留待确认状态，由下一次刷新按进程是否还在判定。
- 桥接器源码与启停方法（固定版本 v2.0.1）：<https://github.com/wings-of-liberty-zdy/daozai-process-bridge/releases/tag/v2.0.1>（Windows 10/11，需要 Node.js 18+，不需要管理员权限，也不改动执行策略）。
- 刷新：状态页可见时每 60 秒刷新一次（写操作与回执不受刷新间隔影响）。
- 支持范围：Windows 10/11。受保护的系统进程默认隐藏；CPU 读取不到的内核进程显示 `—`。
- 许可：MIT，见 `LICENSE`。
