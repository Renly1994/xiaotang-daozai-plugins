# 顶部菜单栏桥接程序 DaozaiTopBar

本目录是岛仔插件 `jerry.topbar`（顶部菜单栏）的本机桥接程序源码。它不进入插件包：投稿校验把 `fixtures/` 视为开发文件，所以插件 ZIP 只包含插件本体，桥接程序需要用户另外获取并运行。

桥接程序负责创建 Win32 AppBar、预留屏幕顶部空间并绘制 macOS 风格菜单栏（左侧头像和六个菜单，右侧 Wi-Fi、蓝牙、电池、快捷控制和日期时间）。岛仔插件负责在状态页显示它，并通过本机 HTTP 控制开启、关闭和应用设置。**没有运行桥接程序时，插件只能显示未连接/离线状态。**

## 独立后台的作用、停用与卸载

- **作用**：桥接程序是一个独立的 Windows 进程，负责所有屏幕顶部菜单栏的绘制和系统操作（窗口/桌面让位、菜单、日历、快捷控制、Wi-Fi/蓝牙、亮度、音量、媒体键、壁纸等）。插件包不包含它，插件本身也不能启动它。
- **停用**：在岛仔状态页点「关闭」只是隐藏菜单栏，后台进程仍在；要完全停掉后台，运行安装目录中的 `stop-topbar.cmd`。要取消登录自启，运行 `disable-startup.cmd`；要停用插件，在岛仔「设置 → 插件 → 已安装」关闭「顶部菜单栏」。
- **卸载**：
  1. 在岛仔卸载「顶部菜单栏」插件，建议同时删除插件数据；
  2. 在安装目录运行 `disable-startup.cmd` 关闭登录自启，再运行 `stop-topbar.cmd` 停止后台；
  3. 删除安装目录（默认 `%LOCALAPPDATA%\DaozaiTopBar`）即可移除桥接程序及其状态和日志；
  4. 如果之前在岛仔里授权过本机数据源，可在插件详情撤销授权或删除插件数据；配对凭据由岛仔保存在 Windows 凭据管理器，可到「控制面板 → 凭据管理器 → Windows 凭据」检查相关条目。

## 运行环境

- Windows 10/11 x64。
- 系统自带的 Windows PowerShell 5.1 和 .NET Framework 4.x，无需安装 Node.js。
- 首次启动会用 `Add-Type` 编译 `TopBarWindow.cs` 和 `TopBarPopups.cs`，需要本机的 `System.Management`、`System.Drawing`、`System.Windows.Forms`。
- 不需要管理员权限。桥接程序只在 `127.0.0.1:48735` 监听；登录自启只写当前用户的 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`。
- 脚本启动使用 PowerShell 的 `RemoteSigned` 执行策略，不再使用 `ExecutionPolicy Bypass`。安装脚本会先解除下载文件的锁定。

## 安装与启动

### 一键安装包（推荐）

1. 从发布页下载桥接安装包 `DaozaiTopBar-Bridge-2.0.0-Windows.zip`：
   https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-2.0.0
2. 解压到任意文件夹，双击 `setup-bridge.cmd`。脚本会把程序安装到 `%LOCALAPPDATA%\DaozaiTopBar`，停止同端口旧后台并启动新后台，然后在窗口里显示**配对凭据**。
   - 安装时会明确询问是否在登录 Windows 时自动启动：**默认不启用**，输入 `y` 才会开启。
   - 配对凭据是一串 64 位十六进制字符，请保存好；重装或重新运行 `setup-bridge.cmd` 会保留并再次显示它。
3. 回到岛仔：「设置 → 插件 → 已安装 → 顶部菜单栏 → 授权数据源」，授权：
   - 读取地址：`http://127.0.0.1:48735/status`
   - 写入路径：`/enable`、`/disable`
   - 配对凭据：粘贴安装脚本显示的 64 位字符串（**不要加 `Bearer` 或空格**）。
4. 在「已安装」启用插件；状态页出现后点「开启」显示菜单栏。

安装后可用 `%LOCALAPPDATA%\DaozaiTopBar\stop-topbar.cmd` 停止后台，用 `enable-startup.cmd` / `disable-startup.cmd` 管理登录自启。

### 从源码手动运行

1. 将整个 `fixtures/bridge` 目录复制到一个固定位置，例如 `D:\DaozaiTopBar\`，所有文件放在同一目录。
2. 双击 `start-topbar.cmd`（等价于运行 `launch-topbar.vbs`）启动后台。首次启动会在同目录生成 `DaozaiTopBar.state.json`，其中的 `pairing_token` 就是配对凭据。
3. 需要登录 Windows 后自动启动时，双击 `enable-startup.cmd`；取消自启双击 `disable-startup.cmd`。
4. 在岛仔里按上面的第 3、4 步授权（包括配对凭据）并启用插件。

## 手动停止

双击 `stop-topbar.cmd`。脚本会从同目录的状态文件读取配对凭据，向 `http://127.0.0.1:48735/quit` 发送带配对凭据的 POST，请求后台保存状态后退出（旧版没有配对凭据的后台也兼容）。停止后台不会删除岛仔里保存的插件设置；不再使用时请先运行 `disable-startup.cmd`。

## HTTP 接口与配对

所有接口都要求请求来自回环地址、`Host` 为 `127.0.0.1:端口` 或 `localhost:端口`，并带有 `Authorization: Bearer <配对凭据>`。缺少或错误的配对凭据会返回 401，不会改变任何状态。

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/status` | 返回后台状态：`ok、version、enabled、visible、height、islandFound、error、show_menus、show_clock、show_date、show_battery、show_radio_status、show_control_center、bar_style、bar_transparency、bar_frost、avatar_shape` |
| POST | `/enable` | 开启菜单栏并应用请求体里的显示开关、效果、透明度、磨砂和头像形状；只有在插件已启用且已授权时才允许 |
| POST | `/disable` | 关闭菜单栏并归还顶部空间 |
| POST | `/quit` | 停止后台进程（供 `stop-topbar.cmd` 使用） |

`/enable` 不再接受 `avatar_path`、`wallpaper_folder`、`quick_folders` 字段；头像、壁纸文件夹和快速访问文件夹只能通过菜单栏自己的文件/文件夹选择窗口修改。后台不联网。插件只会在用户点击状态页按钮时发起写入。

## 与插件授权和设置的同步

后台每 2 秒只读取 `%APPDATA%\Daozai\local-plugins\local-jerry.topbar.json`，不会读取其他插件的记录。只有同时满足以下条件时才认为本插件处于有效授权状态：

- 记录中的插件 ID 是 `jerry.topbar`，且插件处于启用状态；
- `source_grant.LoopbackActions` 存在，授权的读取地址是 `http://127.0.0.1:48735/status`；
- 授权包含 `/enable` 和 `/disable` 写入路径，并且启用了 `bearer` 配对凭据；
- 后台已经生成配对凭据，并且 HTTP 请求带有正确的配对凭据。

条件不满足时，后台会立即隐藏菜单栏并释放顶部占位，同时把「是否显示」保存为关闭；即使重启后台或重新登录，也不会在插件未授权时自动重新显示。重新授权后，需要在岛仔状态页再次点「开启」。

后台同步的插件设置只有：左侧菜单/头像显示开关、时间、日期、电池、Wi-Fi/蓝牙状态、快捷控制按钮、菜单栏效果、透明度、磨砂玻璃度和头像形状。头像图片路径、壁纸文件夹、快速访问文件夹由后台自己管理，可在菜单栏的「头像」「显示 → 选择壁纸文件夹…」「前往 → 添加快速访问文件夹…」里由用户通过文件夹选择窗口选定。

## 文件

- `DaozaiTopBar.ps1`：后台主程序，包含 HTTP 接口、插件设置同步、岛仔窗口/显示器定位、壁纸、无线电、任务栏刷新等。
- `TopBarWindow.cs`：菜单栏视觉层、菜单和状态项绘制、AppBar、毛玻璃效果、头像/壁纸/快捷目录选择。
- `TopBarPopups.cs`：日历、快捷控制面板和自绘下拉菜单。
- `launch-topbar.vbs`：无控制台窗口启动主程序。
- `bridge.ps1`、`start-topbar.cmd`、`stop-topbar.cmd`、`enable-startup.cmd`、`disable-startup.cmd`：手动启动、停止和登录自启。
- `setup.ps1`、`setup-bridge.cmd`：一键安装脚本；复制到固定位置、启动后台、询问登录自启并显示配对凭据。
- `DaozaiTopBar.state.json`、`daozai-topbar.log`：首次启动后生成；前者保存开关、菜单栏效果、头像、配对凭据等，后者是运行日志。

## 来源与许可

本目录源码由插件作者编写并随投稿一并提供，沿用 MIT 许可，见同目录 `LICENSE`。其中的功能依赖 Windows 提供的 AppBar、WinRT 无线电、WMI 亮度、音频和媒体键接口；部分功能（例如内置显示器亮度、可切换的 Wi-Fi/蓝牙无线电）在缺少相应硬件的设备上不可用。
