# 测试与手动试装

测试环境：岛仔作者测试版 **0.6.77**（`D:\Program Files\Daozai\daozai.exe`），Windows 11，测试日期 2026-12-17。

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

默认输入没有已授权的数据源，输出 `state: "idle"`、`pinned.value: "未连接"`，并提示先安装桥接程序，再授权 `http://127.0.0.1:48735/status` 和配对凭据。

默认输出中的「安装桥接程序」列表项指向桥接安装包发布页：
`https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-2.0.0`。

### 模拟数据

`fixtures/mock-*.json` 模拟设置、storage、日期和回环响应。逐个运行：

```powershell
$fixtures = Join-Path (Split-Path $manifest) 'fixtures'
foreach ($name in 'mock-visible.json', 'mock-disabled.json', 'mock-island-missing.json', 'mock-offline.json', 'mock-invalid.json', 'mock-changed.json') {
    & $island --plugin-test $manifest --input (Join-Path $fixtures $name) | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "校验失败：$name" }
}
```

实际结果（全部返回码 0，`refresh` 约 7.7–9 ms）：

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

`fixtures/test.cjs` 在 Node.js 中加载 `main.js`，覆盖开启/关闭/应用设置请求、写入回执成功与失败、未知动作、未授权/离线、空设置和非法设置等分支，并确认开启请求不再包含头像、壁纸或快捷目录路径：

```powershell
node ./plugins/jerry.topbar/fixtures/test.cjs
```

实际输出：`ALL TESTS PASSED`（返回码 0）。

### 桥接授权与配对测试

桥接程序在隔离的临时 `%APPDATA%` 和独立端口上启动，不触碰本机正在使用的 48735 后台。以下结果均已实测：

- 不带配对凭据访问 `/status` 或 `/enable`：返回 401，状态文件中的 `enabled` 保持 `false`。
- 带错误配对凭据：返回 401。
- 带正确配对凭据访问 `/status`：返回 200。
- 带正确配对凭据访问 `/enable`，但不存在插件记录：返回 403 `not_authorized`。
- 只存在旧插件 `local-birang.payday.json` 的有效记录（没有新插件记录）：新后台仍为未授权，返回 403；旧记录不再被读取。
- 存在新插件记录但 `source_grant.LoopbackActions.bearer` 为 `false`、或没有 `source_grant`、或插件 `enabled` 为 `false`：均返回 403。
- 新插件记录满足 `enabled=true`、`package.manifest.id=jerry.topbar`、回环地址匹配、包含 `/enable` `/disable` 且 `bearer=true` 时，才会通过授权检查；此时向 `/enable` 发送含 `avatar_path` 的请求会返回 400 `invalid_feature`，证明授权通过但路径字段被拒绝。
- 重启测试：在状态文件写入 `enabled=true`，但只有旧插件记录时启动后台，`enabled` 会被自动清为 `false`，`visible` 保持 `false`，菜单栏不会出现。
- `/quit` 不带配对凭据返回 401；带配对凭据返回 200 并退出。

### 安装脚本与启停脚本

- 从 `DaozaiTopBar-Bridge-2.0.0-Windows.zip` 解压后，在临时目录和独立端口 48747 上运行 `setup.ps1 -Startup no -NoClipboard`：返回码 0，生成 64 位配对凭据并显示，带该凭据访问 `/status` 返回 200；现有 `HKCU\...\Run\DaozaiTopBar` 值未被改动（`-Startup no` 默认不启用登录自启）。
- `bridge.ps1` 在独立端口 48746 上测试 `Start` / `Stop`：能从状态文件读取配对凭据，启动后 `/status` 返回 200，停止后无法再访问。
- 修改后的 `TopBarWindow.cs` / `TopBarPopups.cs` 通过后台启动时的 `Add-Type` 编译，没有编译错误。
- 常驻启动相关脚本中已不再出现 `ExecutionPolicy Bypass`；全部改为 `RemoteSigned`（只允许本地和已签名脚本）。

## 手动试装

1. 下载桥接安装包并解压，双击 `setup-bridge.cmd`（在 PR 分支本地试装时也可以直接使用 `fixtures/bridge/setup-bridge.cmd`）。脚本会把程序安装到 `%LOCALAPPDATA%\DaozaiTopBar`、停止旧后台、启动新后台，并显示 64 位配对凭据。安装时会询问是否启用登录自启，直接回车为不启用。
2. 在岛仔「设置 → 插件 → 开发者工具」选择「安装本地插件」，选中本插件的 `plugin.json`。
3. 在「设置 → 插件 → 已安装」启用「顶部菜单栏」。若本机同时装有旧的 `birang.payday` 版本，请先停用它并保留数据；新后台只读取 `local-jerry.topbar.json`。
4. 进入插件详情的「授权数据源」，授权读取地址 `http://127.0.0.1:48735/status`、写入动作 `/enable`、`/disable`，并填写安装脚本显示的**配对凭据**（不要带 `Bearer` 前缀）。授权未完成或配对凭据错误时，后台不会把插件视为有效授权。
5. 在「设置 → 页面管理 → 状态详情」确认「顶部菜单栏」页面已开启。展开岛仔翻到该状态页，核对：
   - 初始显示“菜单栏已隐藏 · 顶部空间已归还”，按钮为「开启」；
   - 点「开启」后菜单栏出现，窗口和桌面让出顶部空间，状态变为 `running`；
   - 点「关闭」后菜单栏消失，窗口和桌面恢复。
6. 在插件设置里修改「显示名称」「目标日期」、菜单栏效果等并保存。约 2 秒内后台应自动同步；如未变化，点状态页的「应用设置」。核对状态页标题使用新的显示名称、目标日期显示新的倒计时。
7. 路径选择：在菜单栏头像菜单选择头像图片；在「显示 → 选择壁纸文件夹…」选择壁纸目录；在「前往 → 添加快速访问文件夹…」选择文件夹，并用「清空快速访问文件夹」核对可重新选择。确认头像/壁纸/快捷目录只能通过这些选择窗口修改，插件设置中已没有路径输入框。
8. 授权与停用：在插件详情撤销数据源授权（或停用插件），等待后台同步后菜单栏应消失并释放顶部占位；保留数据并用「开发者工具」卸载插件时，菜单栏也应消失。此时重新启动后台或重启电脑不应自动显示菜单栏；重新授权后需要在岛仔状态页再次点「开启」。
9. 在岛仔插件设置中打开「在岛上常驻显示」，再到「设置 → 页面管理 → 岛上显示」调整顺序。收起岛仔后应看到显示名称和「已显示 / 已关闭 / 后台离线」等状态。
10. 核对不可用与恢复：运行 `%LOCALAPPDATA%\DaozaiTopBar\stop-topbar.cmd` 停止桥接，等待一次刷新，状态页应显示 `offline` 和告警；运行同目录 `start-topbar.cmd` 启动桥接，下一次刷新应恢复 `running`。
11. 在「开发者工具」卸载时选择「保留数据」，再从同一 `plugin.json` 路径安装并启用，核对之前的显示名称、目标日期和其他设置仍在；重新授权并点「开启」后才能显示菜单栏。
12. 不再使用时，先运行 `disable-startup.cmd` 取消登录自启，再运行 `stop-topbar.cmd` 停止桥接；卸载时删除 `%LOCALAPPDATA%\DaozaiTopBar`，并在岛仔卸载插件、删除插件数据。

## 桥接源码

- 源码在 `fixtures/bridge/`，与投稿一起提供，但不进入插件 ZIP（仓库把 `fixtures/` 当开发文件）。
- 文件：`DaozaiTopBar.ps1`、`TopBarWindow.cs`、`TopBarPopups.cs`、`launch-topbar.vbs`、`bridge.ps1`、`setup.ps1`、`setup-bridge.cmd`、`start-topbar.cmd`、`stop-topbar.cmd`、`enable-startup.cmd`、`disable-startup.cmd`、`README.md`、`LICENSE`。
- 发布页：`https://github.com/linyuwen201314/xiaotang-daozai-plugins/releases/tag/topbar-bridge-2.0.0`，安装包由 `fixtures/bridge/` 内容生成。
- 安装包：`DaozaiTopBar-Bridge-2.0.0-Windows.zip`（46,128 字节，SHA-256 `7373b563965d802c4baf6393fb3e7754802c7846540adf269f58cec9e2e9ec1e`）。从 ZIP 解压后在临时目录和端口 48747 上运行 `setup.ps1 -Startup no -NoClipboard` 验证通过（复制、启动、配对凭据、`GET /status` 返回 `ok:true`、`/quit` 停止）。
- 发布说明和 PR 同时标明该安装包对应的源码提交与 ZIP 的 SHA-256。
- 安装脚本的登录自启写入用 `Set-ItemProperty`（失败时回退 `reg.exe`），不再对已存在的 `HKCU\...\Run` 键调用 `New-Item`；已在本机实际运行验证自启值写入成功。
- 桥接程序监听 `127.0.0.1:48735`，支持 `GET /status`、`POST /enable`、`POST /disable`、`POST /quit`；所有请求要求回环地址、允许的 Host 和 `Authorization: Bearer <配对凭据>`。同步只读取 `%APPDATA%\Daozai\local-plugins\local-jerry.topbar.json`，并验证插件已启用、授权记录和配对标记；不再读取旧插件记录。
- 手动启动/停止方式、后台作用和完整卸载步骤见 `fixtures/bridge/README.md`。
