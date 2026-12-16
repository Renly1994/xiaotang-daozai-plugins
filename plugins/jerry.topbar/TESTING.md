# 测试与手动试装

测试环境：岛仔作者测试版 **0.6.77**（`D:\Program Files\Daozai\daozai.exe`），Windows 11，测试日期 2026-12-16。

## 自动校验

在投稿仓库根目录运行：

```powershell
$island = 'D:/Program Files/Daozai/daozai.exe'
$manifest = (Resolve-Path './plugins/jerry.topbar/plugin.json').Path

& $island --plugin-test $manifest | Out-Host
$LASTEXITCODE
```

实际结果（返回码 0）：

```text
jerry.topbar v1.0.0 校验通过
能力自检
  status.page · 实验
  action · 实验
  browser.open · 实验
  settings · 可用
  storage · 可用
  timer · 可用
  island.pinned · 实验
refresh 用时 约 8 ms
```

默认输入没有已授权的数据源，输出 `state: "idle"`、`pinned.value: "未连接"`，并提示先运行桥接程序并授权 `http://127.0.0.1:48735/status`。

默认输出中的「安装桥接程序」列表项指向桥接安装包发布页：
`https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-1.0.1`。

### 模拟数据

`fixtures/mock-*.json` 模拟设置、storage、日期和回环响应。逐个运行：

```powershell
$fixtures = Join-Path (Split-Path $manifest) 'fixtures'
foreach ($name in 'mock-visible.json', 'mock-disabled.json', 'mock-island-missing.json', 'mock-offline.json', 'mock-invalid.json', 'mock-changed.json') {
    & $island --plugin-test $manifest --input (Join-Path $fixtures $name) | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "校验失败：$name" }
}
```

实际结果（全部返回码 0，`refresh` 约 7.9–9.2 ms）：

| 模拟文件 | `status.state` | 关键结果 |
| --- | --- | --- |
| 无输入 | `idle` | 提示运行桥接程序并授权；`pinned.value = 未连接` |
| `mock-visible.json` | `running` | `菜单栏已显示 · 高 60 px`；目标日期 `2026-12-25 · 还有 9 天`；`pinned.value = 已显示` |
| `mock-disabled.json` | `idle` | `菜单栏已隐藏 · 顶部空间已归还`；`pinned.value = 已关闭`；只有「开启」按钮 |
| `mock-island-missing.json` | `error` | 告警「没有找到岛仔窗口，请确认岛仔正在运行。」；`pinned.value = 显示异常` |
| `mock-offline.json` | `offline` | 告警提示启动桥接程序；`pinned.value = 后台离线`；`上次成功 = 11 小时前` |
| `mock-invalid.json` | `error` | 告警「后台程序返回了无法识别的数据。」；`pinned.value = 数据异常` |
| `mock-changed.json` | `running` | 设置与后台不一致时提示「设置已修改，会自动应用；如未立即变化，可点“应用设置”。」 |

### action 与边界情况

`fixtures/test.cjs` 在 Node.js 中加载 `main.js`，覆盖开启/关闭/应用设置请求、写入回执成功与失败、未知动作、未授权/离线、空设置和非法 JSON 等分支：

```powershell
node ./plugins/jerry.topbar/fixtures/test.cjs
```

实际输出：`ALL TESTS PASSED`（返回码 0）。

### 桥接安装脚本

在临时目录和独立端口 48738 上测试过 `fixtures/bridge/setup.ps1`（不影响本机 48735 后台，使用 `-NoStartup` 跳过注册表自启）：脚本复制桥接文件、生成 `launch-topbar.vbs`、启动后台，`GET /status` 返回有效 JSON，之后通过 `/quit` 正常停止。实际返回码 0。

## 手动试装

1. 下载桥接安装包并解压，双击 `setup-bridge.cmd`（在 PR 分支本地试装时也可以直接使用 `fixtures/bridge/setup-bridge.cmd`）。脚本会把程序安装到 `%LOCALAPPDATA%\DaozaiTopBar`、停止旧后台、启动新后台并设置登录自启。打开 `http://127.0.0.1:48735/status` 应能看到 JSON。
2. 在岛仔「设置 → 插件 → 开发者工具」选择「安装本地插件」，选中本插件的 `plugin.json`。
3. 在「设置 → 插件 → 已安装」启用「顶部菜单栏」。若本机同时装有旧的 `birang.payday` 版本，建议先停用它（保留数据），避免两个状态页同时读取同一个后台；桥接程序会优先读取本插件 `local-jerry.topbar.json` 的记录。
4. 进入插件详情的「授权数据源」，授权读取地址 `http://127.0.0.1:48735/status`，写入动作 `/enable`、`/disable`。授权尚未完成时状态页应显示「尚未连接顶部菜单栏后台」。
5. 在「设置 → 页面管理 → 状态详情」确认「顶部菜单栏」页面已开启。展开岛仔翻到该状态页，核对：
   - 初始显示“菜单栏已隐藏 · 顶部空间已归还”，按钮为「开启」；
   - 点「开启」后菜单栏出现，窗口和桌面让出顶部空间，状态变为 `running`；
   - 点「关闭」后菜单栏消失，窗口和桌面恢复。
6. 在插件设置里修改「显示名称」「目标日期」、菜单栏效果等并保存。约 2 秒内后台应自动同步；如未变化，点状态页的「应用设置」。核对状态页标题使用新的显示名称、目标日期显示新的倒计时。
7. 在岛仔插件设置中打开「在岛上常驻显示」，再到「设置 → 页面管理 → 岛上显示」调整顺序。收起岛仔后应看到显示名称和「已显示 / 已关闭 / 后台离线」等状态。
8. 核对不可用与恢复：运行 `%LOCALAPPDATA%\DaozaiTopBar\stop-topbar.cmd` 停止桥接，等待一次刷新，状态页应显示 `offline` 和告警；再运行同目录的 `start-topbar.cmd` 启动桥接，下一次刷新应恢复 `running`。
9. 在「开发者工具」卸载时选择「保留数据」，再从同一 `plugin.json` 路径安装并启用，核对之前的显示名称、目标日期和其他设置仍在。
10. 不再使用时，先运行 `disable-startup.cmd` 取消登录自启，再用 `stop-topbar.cmd` 停止桥接。

## 桥接源码

- 源码在 `fixtures/bridge/`，与投稿一起提供，但不进入插件 ZIP（仓库把 `fixtures/` 当开发文件）。
- 文件：`DaozaiTopBar.ps1`、`TopBarWindow.cs`、`TopBarPopups.cs`、`launch-topbar.vbs`、`bridge.ps1`、`setup.ps1`、`setup-bridge.cmd`、`start-topbar.cmd`、`stop-topbar.cmd`、`enable-startup.cmd`、`disable-startup.cmd`、`README.md`、`LICENSE`。
- 发布页：`https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-1.0.1`，安装包由 `fixtures/bridge/` 内容生成。
- 安装包：`DaozaiTopBar-Bridge-1.0.1-Windows.zip`（42,124 字节，SHA-256 `ccd50e113a63a551edc06bb29b2f4ab95e4266800af79e55920f82b0f45930af`）。从 ZIP 解压后在临时目录和端口 48740 上再次运行 `setup.ps1` 验证通过（复制、启动、`GET /status` 返回 `ok:true`、`/quit` 停止）。
- 安装脚本的登录自启写入用 `Set-ItemProperty`（失败时回退 `reg.exe`），不再对已存在的 `HKCU\...\Run` 键调用 `New-Item`；已在本机实际运行验证自启值写入成功。
- 桥接程序监听 `127.0.0.1:48735`，支持 `GET /status`、`POST /enable`、`POST /disable`、`POST /quit`；只读取本插件设置记录 `%APPDATA%\Daozai\local-plugins\local-jerry.topbar.json`，并以旧插件 `local-birang.payday.json` 兼容回退。
- 手动启动/停止方式与登录自启见 `fixtures/bridge/README.md`。
