# 开发与测试文件

本目录不进入插件 ZIP，仅用于投稿审核、自动校验和试装。

- `mock-visible.json`：后台已开启、菜单栏已显示，设置与后台一致。
- `mock-disabled.json`：后台已关闭，菜单栏隐藏。
- `mock-island-missing.json`：后台已开启但找不到岛仔窗口。
- `mock-offline.json`：回环来源不可用，storage 里有上一次成功时间。
- `mock-invalid.json`：回环来源返回非 JSON 文本。
- `mock-changed.json`：设置中的菜单栏效果与后台当前效果不同。
- `test.cjs`：在 Node.js 中直接加载 `main.js`，覆盖 refresh / action 的主要分支。
- `bridge/`：本机桥接程序 DaozaiTopBar 的源码、一键安装脚本（`setup-bridge.cmd`）、启动/停止/登录自启入口和说明。桥接程序不包含在插件包内，用户需要另外获取并运行；安装、接口和限制见 `bridge/README.md`。
