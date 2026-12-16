# 顶部菜单栏桥接程序 DaozaiTopBar

本目录是岛仔插件 `jerry.topbar`（顶部菜单栏）的本机桥接程序源码。它不进入插件包：投稿校验把 `fixtures/` 视为开发文件，所以插件 ZIP 只包含插件本体，桥接程序需要用户另外获取并启动。

桥接程序负责创建 Win32 AppBar、预留屏幕顶部空间并绘制 macOS 风格菜单栏（左侧头像和六个菜单，右侧 Wi-Fi、蓝牙、电池、快捷控制和日期时间）。岛仔插件负责在状态页显示它，并通过本机 HTTP 控制开启、关闭和应用设置。

## 运行环境

- Windows 10/11 x64。
- 系统自带的 Windows PowerShell 5.1 和 .NET Framework 4.x，无需安装 Node.js。
- 首次启动会用 `Add-Type` 编译 `TopBarWindow.cs` 和 `TopBarPopups.cs`，需要本机的 `System.Management`、`System.Drawing`、`System.Windows.Forms`。
- 不需要管理员权限。桥接程序只在 `127.0.0.1:48735` 监听；登录自启只写当前用户的 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`。

## 安装与启动

### 一键安装包（推荐）

1. 从发布页下载桥接安装包：
   https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-1.0.1
2. 解压到任意文件夹，双击 `setup-bridge.cmd`。脚本会把程序安装到 `%LOCALAPPDATA%\DaozaiTopBar`，停止 48735 端口上的旧后台，启动新后台并设置登录自启。
3. 回到岛仔：「设置 → 插件 → 已安装 → 顶部菜单栏 → 授权数据源」，授权读取地址 `http://127.0.0.1:48735/status`，写入路径 `/enable`、`/disable`。
4. 在「已安装」启用插件；状态页出现后点「开启」显示菜单栏。

安装后用 `%LOCALAPPDATA%\DaozaiTopBar\stop-topbar.cmd` 停止后台，用 `disable-startup.cmd` 取消登录自启，用 `enable-startup.cmd` 重新开启自启。

### 从源码手动运行

1. 将整个 `fixtures/bridge` 目录复制到一个固定位置，例如 `D:\DaozaiTopBar\`，所有文件放在同一目录。
2. 双击 `start-topbar.cmd`（等价于运行 `launch-topbar.vbs`）启动后台。
3. 需要登录 Windows 后自动启动时，双击 `enable-startup.cmd`；取消自启双击 `disable-startup.cmd`。
4. 确认 `http://127.0.0.1:48735/status` 能返回 JSON，然后按上面的第 3、4 步在岛仔授权并启用。

## 手动停止

双击 `stop-topbar.cmd`。它会向 `http://127.0.0.1:48735/quit` 发送 POST，请求后台保存状态后退出。停止后台不会删除岛仔里保存的插件设置；不再使用时请先运行 `disable-startup.cmd` 取消登录自启。

## HTTP 接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/status` | 返回后台状态：`ok、version、enabled、visible、height、islandFound、error、show_menus、show_clock、show_date、show_battery、show_radio_status、show_control_center、bar_style、bar_transparency、bar_frost、avatar_shape` |
| POST | `/enable` | 开启菜单栏并应用请求体里的显示开关、效果、透明度、磨砂、头像、壁纸文件夹和快速访问文件夹 |
| POST | `/disable` | 关闭菜单栏并归还顶部空间 |
| POST | `/quit` | 停止后台进程（供 `stop-topbar.cmd` 使用） |

插件只会在用户点击状态页按钮时发起写入，只读地址与写入路径由用户在岛仔里授权。后台不联网。

## 与插件设置的同步

后台每 2 秒读取 `%APPDATA%\Daozai\local-plugins\local-jerry.topbar.json` 中的 `enabled` 和 `values`，据此应用插件设置并决定是否允许显示菜单栏。找不到该记录时会回退读取旧插件 `local-birang.payday.json`，用于兼容旧版本；新插件安装并启用后优先使用新记录。

## 文件

- `DaozaiTopBar.ps1`：后台主程序，包含 HTTP 接口、插件设置同步、岛仔窗口/显示器定位、壁纸、无线电、任务栏刷新等。
- `TopBarWindow.cs`：菜单栏视觉层、菜单和状态项绘制、AppBar、毛玻璃效果。
- `TopBarPopups.cs`：日历、快捷控制面板和自绘下拉菜单。
- `launch-topbar.vbs`：无控制台窗口启动主程序。
- `bridge.ps1`、`start-topbar.cmd`、`stop-topbar.cmd`、`enable-startup.cmd`、`disable-startup.cmd`：手动启动、停止和登录自启。
- `setup.ps1`、`setup-bridge.cmd`：一键安装脚本；复制到固定位置、启动后台并设置登录自启。
- `DaozaiTopBar.state.json`、`daozai-topbar.log`：首次启动后生成；前者保存开关、菜单栏效果、头像等，后者是运行日志。

## 来源与许可

本目录源码由插件作者编写并随投稿一并提供，沿用 MIT 许可，见同目录 `LICENSE`。其中的功能依赖 Windows 提供的 AppBar、WinRT 无线电、WMI 亮度、音频和媒体键接口；部分功能（例如内置显示器亮度、可切换的 Wi-Fi/蓝牙无线电）在缺少相应硬件的设备上不可用。
