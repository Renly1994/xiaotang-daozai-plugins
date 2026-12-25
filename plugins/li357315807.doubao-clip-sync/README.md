# 豆包剪切板同步

在独立状态页管理豆包输入法「超级互传」剪贴板同步，查看已关联设备、切换互传开关与最近收发记录。本插件通过本机回环地址与配套桥接服务通信，支持在岛上直接扫码登录、手动发送文字以及逐台管理关联设备。

## 启用

安装后在「设置 → 插件 → 已安装」启用，再在插件详情页点击「授权数据源」，授权本机回环地址 `http://127.0.0.1:18732/status`。停用或卸载后，岛仔会隐藏该功能页并停止轮询。本插件依赖运行在本机的配套桥接服务与网络连接，不支持离线同步。

在「设置 → 页面管理 → 豆包剪切板同步 → 设置」中可配置以下开关（修改后请点击右下角「保存设置」）：

- **显示已关联设备列表**：是否在状态页展示已关联设备标签及开关列表。
- **显示最近收发记录**：是否在状态页展示最近收发标签。
- **收到远端剪贴板时提醒**：收到手机或其他电脑发来的剪贴板时发出提醒。

## 配套本机桥接服务

岛仔插件沙箱不直接访问 Windows 系统剪贴板或执行浏览器扫码登录，需先在本机启动开源配套桥接服务（Python 3.14+，纯标准库，无第三方必装依赖）。

- **桥接源码仓库**：`https://github.com/li357315807/doubao-clip-sync-bridge`（发布前请替换为你的实际仓库地址）
- **授权回环地址**：`http://127.0.0.1:18732/status`（写动作路径 `/action`）
- **手动启动（前台运行，按 Ctrl+C 停止）**：
  ```powershell
  python bridge/doubao_bridge.py
  ```
- **后台常驻与开机自启**：运行 `bridge/install_autostart.cmd` 安装并启动；运行 `bridge/remove_autostart.cmd` 可移除开机自启并停止后台桥接进程。

## 读取的数据与隐私说明

插件仅向用户授权的本机回环地址发请求，不直连任何外部域名：

- **读取字段（`GET /status`）**：`level`、`label`、`alert`、`logged_in`、`login_in_progress`、`local_sync`、`device_sync_state`、`device_name`、`browser_found`、`stats`（今日收发次数）、`devices`（设备 ID、名称、互传开关状态）、`recent`（最近收发时间、截断预览与来源名）、`last_recv`（最新一条远端接收元信息）。
- **页面写操作（`POST /action`）**：`login`、`cancel_login`、`logout`、`start_sync`、`pause_sync`、`device_on`、`device_off`、`toggle_device`、`remove_device`、`refresh`、`send_text`。
- **安全与隐私边界**：
  - 桥接服务仅监听 `127.0.0.1`，并拒绝带浏览器 `Origin` / `Sec-Fetch-Site` 头或非本机 `Host` 头的跨站请求（可选 `--require-token` 开启 Bearer 校验）。
  - 扫码登录使用全新临时浏览器目录，不读取用户默认浏览器配置或本地输入法私有文件；获取的会话 Cookie 使用 Windows DPAPI（当前用户）加密保存在 `%APPDATA%\DaozaiDoubaoSync\identity.dat`。
  - 事件日志只记录时间、内容类型与字节数，绝不写入剪贴板正文；自动跳过带隐私标记（`CanIncludeInClipboardHistory=0`）的密码管理器剪贴板内容。
- **来源与许可**：剪贴板互传协议参考开源项目 [BrimDeck](https://github.com/MoFeng2223/BrimDeck) 的实现（调用豆包输入法非公开接口，仅限个人自用，官方调整后可能失效）。本插件代码与封面按 MIT 许可发布。
