# 顶部菜单栏

## 用途

在 Windows 屏幕顶部显示与岛仔等高的 macOS 风格菜单栏，让最大化窗口、贴靠/半屏窗口和桌面图标排在菜单栏下方；同时在岛仔状态页查看菜单栏开关、高度、效果和当前显示功能，一键开启、关闭或应用设置。

菜单栏左侧有头像和「文件」「编辑」「显示」「前往」「窗口」「帮助」六个菜单，右侧显示 Wi-Fi、蓝牙、电池、快捷控制和日期时间。菜单里的系统操作由本机桥接程序 DaozaiTopBar 完成。

## 启用

安装后在「设置 → 插件 → 已安装」启用。插件本身是岛仔里的状态页、设置和开关；屏幕顶部的菜单栏由独立的本机桥接程序 DaozaiTopBar 绘制，桥接程序不在插件包内，需要另外获取并运行。

本插件按岛仔作者测试版 0.6.77 的插件 SDK 编写，使用独立状态页、回环读写并启用配对凭据（`loopbackBearer`）、`island.pinned` 和状态页说明入口 `browser.open`；建议使用 0.6.77 或更新的岛仔。

### 安装桥接程序

1. 从发布页下载桥接安装包 `DaozaiTopBar-Bridge-2.0.0-Windows.zip`：
   https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-2.0.0
   直接下载：https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/download/topbar-bridge-2.0.0/DaozaiTopBar-Bridge-2.0.0-Windows.zip
   安装包 SHA-256：`7373b563965d802c4baf6393fb3e7754802c7846540adf269f58cec9e2e9ec1e`
   解压到任意文件夹，双击 `setup-bridge.cmd`。脚本会把程序安装到 `%LOCALAPPDATA%\DaozaiTopBar`，停止 48735 端口上的旧后台，启动新后台。
   - 安装时会询问是否在登录 Windows 时自动启动，**默认不启用**；需要时输入 `y`，也可以安装后运行安装目录里的 `enable-startup.cmd`。
   - 安装完成后窗口会显示一串 64 位配对凭据，请复制保存；重新运行 `setup-bridge.cmd` 会保留并再次显示它。
2. 回到岛仔：「设置 → 插件 → 已安装 → 顶部菜单栏 → 授权数据源」，授权：
   - 读取地址：`http://127.0.0.1:48735/status`
   - 写入路径：`/enable`、`/disable`
   - 配对凭据：安装脚本显示的 64 位字符串（不要加 `Bearer` 或空格）。
3. 打开「设置 → 页面管理 → 状态详情」中的「顶部菜单栏」页面，展开岛仔即可看到。第一版启用后状态页默认出现。
4. 需要停止后台或取消登录自启时，使用 `%LOCALAPPDATA%\DaozaiTopBar` 里的 `stop-topbar.cmd`、`disable-startup.cmd`。

### 使用说明

1. 在「设置 → 插件 → 已安装」启用「顶部菜单栏」。
2. 按上面的「安装桥接程序」安装并启动桥接程序，记下安装脚本显示的配对凭据。
3. 在插件详情「授权数据源」授权读取地址、写入路径和配对凭据。
4. 展开岛仔翻到「顶部菜单栏」状态页，点「开启」显示菜单栏并预留顶部空间；点「关闭」隐藏并归还顶部空间。
5. 在插件设置修改「显示名称」「目标日期」、菜单栏效果等，保存后约 2 秒自动应用；需要时点状态页「应用设置」。
6. 需要收起岛仔时常驻显示时，打开插件设置里的「在岛上常驻显示」。
7. 需要停止后台或取消登录自启时，运行 `%LOCALAPPDATA%\DaozaiTopBar` 里的 `stop-topbar.cmd`、`disable-startup.cmd`。

停用插件、关闭状态页或卸载后，岛仔会停止读取和发送数据；桥接程序检测到插件停用或授权失效后会隐藏菜单栏并归还顶部空间。

### 需要保持的岛仔设置

`top_bar_on_top=1`（`%APPDATA%\Daozai\settings.txt`）让岛仔保持在菜单栏上方。否则菜单栏占用顶部工作区后，岛仔可能被排到菜单栏下方。建议岛仔停靠在顶部。

### 状态页显示什么

- 菜单栏高度、当前效果、窗口和桌面的位置、已开启显示功能数。
- 目标日期和倒计时（「目标日期」设置）。
- 状态页标题和岛上常驻位文字使用「显示名称」设置。
- 后台未授权、配对凭据错误、后台离线、找不到岛仔窗口或返回数据异常时会显示对应说明。
- 状态页提供「安装桥接程序」入口，点击后由岛仔确认目标地址，再交给默认浏览器打开桥接安装包的发布页（`browser.open`，不用于取数）。

### 设置项

| 设置 | 含义 |
| --- | --- |
| 显示名称 | 状态页标题和岛上常驻位显示的名称 |
| 目标日期 | 在状态页显示距离该日期的天数 |
| 菜单栏效果 | 默认深色 / 半透明 / 毛玻璃 · 深 / 毛玻璃 · 浅 |
| 菜单栏半透明度、磨砂玻璃度 | 仅半透明和毛玻璃效果生效，0–100% |
| 头像形状 | 圆形 / 圆角方形 |
| 显示左侧头像和菜单 | 左侧头像与六个菜单的开关 |
| 显示时间、日期、电池 | 右侧时间、日期、电池的开关 |
| 显示 Wi-Fi 和蓝牙状态、快捷控制按钮 | 右侧状态项和快捷控制入口的开关 |

头像图片、轮换壁纸文件夹和快速访问文件夹不再由插件设置填写：在菜单栏左侧头像菜单里选择头像，在「显示 → 选择壁纸文件夹…」里选择壁纸目录，在「前往」菜单里添加或清空快速访问文件夹。它们都通过文件/文件夹选择窗口由用户明确选定。

## 来源与范围

### 数据与权限

- `source.read: loopback`：用户授权后 GET `http://127.0.0.1:48735/status`。读取字段：`enabled、visible、height、islandFound、error、show_menus、show_clock、show_date、show_battery、show_radio_status、show_control_center、bar_style、bar_transparency、bar_frost、avatar_shape`。每次最多读取 128 KiB，请求预算 2 秒。
- `source.write: loopback`：只在用户点击状态页按钮时 POST。`/enable` 提交显示开关、效果、透明度、磨砂和头像形状；`/disable` 关闭菜单栏。后台会拒绝请求体里的头像/壁纸/快捷目录路径字段。
- `loopbackBearer: true`：用户在授权数据源时填写桥接程序显示的配对凭据；岛仔保存在 Windows 凭据管理器，并在 GET 和 POST 请求中发送 `Authorization: Bearer <配对凭据>`。桥接程序校验失败时返回 401，不改变状态。
- `browser.open`：状态页的「安装桥接程序」列表项使用 `open` 字段，指向桥接安装包的 GitHub Release HTTPS 页面；只有用户点击并确认后由系统默认浏览器打开，不读取任何网络数据，也不增加联网取数权限。
- 插件自身不读取本地文件、不发起网络请求，也不直接访问 HTTPS；除用户点击「安装桥接程序」并确认后用默认浏览器打开说明页外，不打开任何外部链接。桥接程序只监听 `127.0.0.1:48735`。
- 桥接程序每 2 秒只读取本插件保存在岛仔本机的记录（`%APPDATA%\Daozai\local-plugins\local-jerry.topbar.json`），不会再读取旧插件或其他插件的记录。只有插件已启用、授权记录包含正确的回环读取地址和 `/enable`、`/disable` 写入路径，并且启用了配对凭据时，才认为本插件处于有效授权状态。

### 桥接程序

- 源码在 `fixtures/bridge/`：`DaozaiTopBar.ps1`、`TopBarWindow.cs`、`TopBarPopups.cs`、`launch-topbar.vbs`、`bridge.ps1`、`setup.ps1`、安装/启动/停止/自启 `.cmd`、`README.md` 和 `LICENSE`。`fixtures/` 与 `TESTING.md` 是开发文件，不进入插件 ZIP。
- 运行环境：Windows 10/11 自带的 Windows PowerShell 5.1 和 .NET Framework 4.x，无需管理员权限。安装包由本仓库 `fixtures/bridge/` 生成，发布页提供 Windows 一键安装脚本。
- 一键安装：解压安装包后双击 `setup-bridge.cmd`，脚本会复制到 `%LOCALAPPDATA%\DaozaiTopBar`、启动后台、显示配对凭据，并询问是否开启登录自启（默认不启用）。启动脚本使用 `RemoteSigned` 执行策略，不再使用 `ExecutionPolicy Bypass`。
- 手动停止：安装目录里的 `stop-topbar.cmd`，它会从状态文件读取配对凭据并向 `http://127.0.0.1:48735/quit` 发送退出请求；取消自启用 `disable-startup.cmd`。
- 后台状态在安装目录（或源码目录）的 `DaozaiTopBar.state.json`，包括配对凭据、开关、效果、头像、壁纸目录和快捷目录；日志在同目录的 `daozai-topbar.log`。
- 头像、壁纸文件夹和快速访问文件夹只能通过菜单栏自带的选择窗口由用户明确选定；后台不再接受插件或本机 HTTP 请求传入这些路径。
- 独立后台的作用、停用和完整卸载步骤见 `fixtures/bridge/README.md`。
- 桥接程序实现的功能：Win32 AppBar 预留顶部空间、菜单栏绘制、菜单与弹窗、日历、快捷控制、Wi-Fi/蓝牙无线电、亮度、音量、媒体键、壁纸和深浅色切换等。个别功能依赖硬件和系统接口。

### 已知限制

- 插件不能创建原生窗口、启动进程或直接执行系统操作；它只控制已运行的桥接程序。
- 菜单栏的六个菜单由桥接程序界面本身响应。当前后台 HTTP 接口只提供 `/status`、`/enable`、`/disable`、`/quit`，插件状态页不能触发菜单项。
- 回环状态页展开或插件常驻卡片在岛上显示时按 5 秒刷新；两处都不可见或锁屏时，岛仔按至少 60 秒的后台间隔刷新。
- 「显示名称」用于插件页标题和岛上常驻位；「目标日期」只在插件页显示倒计时；原生菜单栏右侧的日期时间仍是系统当前时间。

### 许可

插件和桥接代码使用 MIT 许可，见 [LICENSE](LICENSE) 与 `fixtures/bridge/LICENSE`。封面由插件作者提供；分发授权以 PR 中作者核对后勾选的声明为准。桥接程序会调用 Windows 的系统接口（AppBar、WinRT 无线电、WMI 亮度、音频、媒体键等），不联网、不上传数据。
