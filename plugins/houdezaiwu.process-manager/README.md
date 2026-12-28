# 进程管理器

在状态页查看本机应用的内存和 CPU 占用排行。

按进程树把同一应用的进程合并成一行（例如 `vivaldi ×21`、`Weixin ×14`），每行显示内存和 CPU，最多列出前 36 个应用。默认按内存占用排序，可在设置里改成 CPU 或应用名称；滚轮可滑动列表。在输入框填应用名的一部分点「筛选」，只看匹配的应用。每页顶部显示快照更新时间；第一次采集还没算出 CPU 或内存无效时显示 `—`，不显示假的 `0%`。快照超过 2.5 分钟未更新会提示过期，桥接器没有新数据时显示「进程数据暂不可用」。本版本只读，不包含结束或修改任何进程的操作。

## 启用

安装后在「设置 → 插件 → 已安装」启用，并点插件详情的「授权数据源」，填**带令牌的完整地址**：

```text
http://127.0.0.1:39778/procs?token=<令牌>
```

令牌在桥接器目录的 `token.txt` 里；也可以在那个目录运行 `node proc-bridge.mjs --url`，它会直接打印这条完整地址，复制到岛仔的授权框即可。

本插件需要先在本机运行配套的**进程桥接器**（只读，仅监听 `127.0.0.1`，默认要求配对令牌，源码见下方）：

1. 安装 Node.js 18 或更高版本。
2. 下载桥接器源码（v1.0.1），解压到任意目录。
3. 在该目录打开 PowerShell 运行 `node proc-bridge.mjs`（首次启动会生成 `token.txt`）；想后台运行可双击 `install-autostart.vbs`（登录自启），再运行 `wscript start-bridge.vbs`。
4. 停止：`node proc-bridge.mjs --stop`。查看状态：`node proc-bridge.mjs --status`。

停用或卸载插件后，桥接器独立运行，需要按上面的命令停止。桥接器没启动时插件显示「进程数据暂不可用」。

## 来源与范围

- 数据来源：本机桥接器 `GET http://127.0.0.1:39778/procs`，读取 `at`、`cpuReady`、`cpu`、`mem`、`count`，以及每个进程的 `pid`、`ppid`、`name`、`memMB`、`cpuPct`、`protected`。权限只有 `source.read: loopback`，不联网，不上传。
- 配对令牌：桥接器默认要求令牌。宿主 0.6.81 的清单里 `loopbackBearer` 只能和 `source.write` 一起声明，只读插件用不了宿主注入的 `Authorization` 头，所以令牌放在授权地址的 `?token=` 查询参数里（只允许这唯一的查询参数）。桥接器校验 `Host` 必须为本机回环地址加本端口，只接受固定的 `GET /procs` 与 `GET /health`，拒绝带 `Origin` / `Sec-Fetch-Site` 的浏览器请求。
- 桥接器源码与启停方法（固定版本 v1.0.1）：<https://github.com/wings-of-liberty-zdy/daozai-process-bridge/releases/tag/v1.0.1>（Windows 10/11，需要 Node.js 18+，不需要管理员权限，也不改动执行策略）。
- 刷新：状态页可见时每 60 秒刷新一次。
- 支持范围：Windows 10/11。受保护的系统进程默认隐藏；CPU 读取不到的内核进程显示 `—`。
- 许可：MIT，见 `LICENSE`。
