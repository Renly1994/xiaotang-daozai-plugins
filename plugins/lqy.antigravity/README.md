# Antigravity 额度

在岛仔里查看 **Windows 版 Google Antigravity Desktop** 的剩余额度。支持 Gemini 和 Claude / GPT 两组的 5 小时与周额度。展开仪表盘可以看重置时间，收起小岛后可以用彩色圆环查看剩余比例。

![小岛收起时，Antigravity 的 5 小时和周额度以彩色圆环显示](./images/island.png)

上图是桌面版常驻效果示例，投稿版使用自绘圆环图标。

## 首次使用

准备好已登录的 Antigravity Desktop、岛仔 0.6.75 或更新版本，以及 [Node.js 22 或更新版本](https://nodejs.org/en/download)。沿用桌面客户端的登录状态，省去安装和登录 `agy` CLI 的步骤。

1. **安装插件。** 在岛仔集市上架后搜索「Antigravity 额度」，安装并启用。本地试用时解压插件包，在「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件」中选择 `plugin.json`。启用插件后，在小岛的「待办」里查看。
2. **连接桌面版。** 保持 Antigravity Desktop 打开。在插件包里的 `main.js` 所在文件夹打开 PowerShell，运行下面的命令。从集市安装的用户也可以打开 [main.js](./main.js)，点击 GitHub 的 **Raw** 将它另存为 `main.js`。

   ```powershell
   node .\main.js
   ```

3. **授权额度文件。** 脚本输出「额度文件已更新」后，在「岛仔设置 → 待办与置物 → Antigravity 额度 → 管理授权」中选择 `%USERPROFILE%\daozai-antigravity-quota.json`。也可以把脚本输出的完整路径直接粘贴到文件选择框。授权只需做一次。

只要 PowerShell 里的脚本在运行，额度文件每 5 分钟自动更新。按 `Ctrl+C` 停止，重启电脑后可重新运行同一条命令。

## 在岛上显示

在「待办与置物」的插件设置中打开 **在岛上常驻显示**，点击「保存设置」。收起小岛时，胶囊轮换显示两组额度。点击胶囊可打开仪表盘。同一页也可设置仪表盘名称，或只看一个模型组。

![岛仔的 Antigravity 额度设置，显示管理授权和在岛上常驻显示的位置](./images/settings.png)

## 常见问题

- **提示没有读到额度。** 先在 Antigravity Desktop 的「设置 → Models」确认账号有额度读数，再运行脚本。桌面端内部接口可能随版本变化，已在 Desktop 2.39.0 上验证。
- **岛仔提示授权或读数过旧。** 检查授权的是步骤 3 的 JSON 文件，并确认 PowerShell 窗口里的脚本还在运行。
- **只想试试界面。** 运行 `node .\main.js --demo`，授权 `%USERPROFILE%\daozai-antigravity-demo.json`。演示读数会标注「演示」。

## 数据来源与权限

连接脚本自动发现当前 Windows 用户正在运行的 Antigravity Desktop，通过 `127.0.0.1` 上的桌面客户端内部服务读取额度。桌面端本地 CSRF 令牌仅发往该回环地址。导出的文件只包含模型组、额度窗口、剩余量、可用状态和时间。岛仔通过 `source.read: file` 读取这一个用户授权的 JSON。

插件代码和自绘图形采用 [MIT 许可证](./LICENSE)。Google Antigravity 是 Google LLC 的产品名称。
