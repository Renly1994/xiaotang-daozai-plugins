# Antigravity 额度

在岛仔里查看 Google Antigravity 的 5 小时和周剩余额度。待办卡片显示摘要，仪表盘按模型组展示彩色圆环和重置时间，收起小岛后也可以继续看。

![岛仔 Antigravity 额度仪表盘，使用演示读数](./cover.png)

## 首次使用

### 1. 准备环境

- Windows 和岛仔 0.6.75 或更新版本。
- [Node.js](https://nodejs.org/en/download) 22 或更新版本。
- [Antigravity CLI](https://antigravity.google/docs/getting-started/) 1.5.22 或更新版本。首次在 PowerShell 运行 `agy`，按官方流程登录要查看额度的 Google 账号。用 `agy usage` 确认该账号有额度读数。 [官方用量命令](https://antigravity.google/docs/cli/commands/usage/)

### 2. 在岛仔安装并启用插件

在「设置 → 插件 → 集市」找到 **Antigravity 额度**。本地试用时，先解压 ZIP，再用「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」打开其中的 `plugin.json`。安装后在「已安装」启用插件，并开启「待办」页面。

### 3. 启动额度连接脚本

本地试用 ZIP 里已经有 `main.js`。通过集市安装时，从本页打开 [main.js](./main.js)，点 **Raw**，将源文件另存为 `main.js`。在这个文件所在的目录打开 PowerShell，运行下面的命令。

```powershell
node .\main.js
```

命令输出「额度文件已更新」以及文件的完整路径。脚本运行期间每 5 分钟查询一次。按 `Ctrl+C` 停止，重新运行同一命令即可恢复刷新。只想更新一次时用 `node .\main.js --once`。

### 4. 授权额度文件

在「设置 → 插件 → 已安装 → Antigravity 额度 → 授权数据源」中，选脚本刚刚输出的 JSON 文件。默认文件为 `%USERPROFILE%\daozai-antigravity-quota.json`。以后脚本继续更新同一文件，这一步只需做一次。

## 在岛上查看

| 位置 | 显示内容 |
| --- | --- |
| 待办 | 两个模型组的 5 小时与周额度摘要。`G` 代表 Gemini，`C/G` 代表 Claude / GPT 额度组。 |
| Antigravity 额度页 | 各模型组的剩余量和重置时间。周额度耗尽时，5 小时窗口会标为「受限」。 |
| 收起的小岛 | 在「设置 → 待办与置物 → Antigravity 额度」开启「在岛上常驻显示」。胶囊轮换显示两组额度，点击打开仪表盘。 |

同一设置页可以修改仪表盘名称，或只显示一个模型组。

## 演示与排查

| 遇到的情况 | 处理方法 |
| --- | --- |
| 想先看效果 | 运行 `node .\main.js --demo`，授权 `%USERPROFILE%\daozai-antigravity-demo.json`。演示模式只需 Node.js，示例读数带「演示」标记。 |
| 找不到 `agy.exe` | 安装 CLI 后重新打开 PowerShell。脚本支持官方默认安装位置，也可指定 `node .\main.js --agy "D:\Tools\agy\agy.exe"`。 |
| 请授权额度文件或额度文件无有效读数 | 确认脚本已经输出「额度文件已更新」，再把脚本输出的 JSON 文件名和路径复制到岛仔的文件选择框。 |
| 显示「旧」或「待更新」 | 确认脚本仍在运行。若 `agy usage` 查询失败，先检查 CLI 登录和网络，再重启脚本。 |

## 数据来源与权限

连接脚本调用本机官方 `agy usage --json`。登录和额度请求由 `agy` 处理，脚本导出的 UTF-8 JSON 只保留模型组、时间窗口、剩余量、可用状态、重置时间和读取时间。岛仔通过 `source.read: file` 读取用户授权的单个本地文件。快照及插件存储的内容仅为上述额度字段。

## 许可

本插件是社区项目。插件代码与自绘图形使用 [MIT 许可证](./LICENSE)。Google Antigravity 是 Google LLC 的产品名称。
