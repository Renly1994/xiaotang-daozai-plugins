# 进程管理器

在状态页查看本机应用的内存和 CPU 占用排行。

按进程树把同一应用的进程合并成一行（例如 `vivaldi ×21`、`Weixin ×14`），每行显示内存和 CPU，最多列出前 36 个应用。默认按内存占用排序，可在设置里改成 CPU 或应用名称；滚轮可滑动列表。在输入框填应用名的一部分点「筛选」，只看匹配的应用。本版本只读，不包含结束或修改任何进程的操作。

## 启用

安装后在「设置 → 插件 → 已安装」启用，并点插件详情的「授权数据源」，填 `http://127.0.0.1:39778/procs`。

本插件需要先在本机运行配套的**进程桥接器**（只读，仅监听 `127.0.0.1`，源码见下方）：

1. 安装 Node.js 18 或更高版本。
2. 下载桥接器源码，解压到任意目录。
3. 在该目录打开 PowerShell 运行 `node proc-bridge.mjs`；想后台运行可双击 `install-autostart.vbs`（登录自启），再运行 `wscript start-bridge.vbs`。
4. 停止：`node proc-bridge.mjs --stop`。

停用或卸载插件后，桥接器独立运行，需要按上面的命令停止。桥接器没启动时插件显示「进程数据暂不可用」。

## 来源与范围

- 数据来源：本机桥接器 `GET http://127.0.0.1:39778/procs`，读取 `count`、`cpu`、`mem`，以及每个进程的 `pid`、`ppid`、`name`、`memMB`、`cpuPct`、`protected`。权限只有 `source.read: loopback`，不联网，不上传。
- 桥接器源码与启停方法：<https://github.com/wings-of-liberty-zdy/daozai-process-bridge>（Windows 10/11，需要 Node.js 18+）。
- 刷新：状态页可见时每 60 秒刷新一次。
- 支持范围：Windows 10/11。受保护的系统进程默认隐藏；CPU 读取不到的内核进程显示 `—`。
- 许可：MIT，见 `LICENSE`。
