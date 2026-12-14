# Todoist 待办

在岛仔的独立状态页里看 Todoist 的未完成任务，不占用原生待办页。可以在页内切换三档筛选、展开更多、把待办数量常驻在岛上，并且点一下启动本机的 Todoist 客户端。

## 功能

- 标题行一行看完：任务总数、今天或逾期数量、距设置里目标日期还有几天。
- 列表按到期时间排序，每条前面一个空选框（只作标记，本插件只读，不会勾掉任务），逾期红色、今天蓝色、以后灰色，右侧显示到期时间。
- 底部按钮在「默认 / 本周 / 全部」三档之间切换，任务多于设置条数时出现「再看 3 条」，最多显示 8 条。
- 三档数据各自缓存，切档不发请求；联网失败时显示上次同步的内容并提示是缓存。
- 岛上常驻显示「待办 N」，有逾期时显示逾期数量。
- 点击列表行或「打开待办」按钮：已授权本机应用时启动 Todoist 客户端，否则打开 Todoist 待办网页。
- 没添加本机应用时，状态页底部显示一行提示，说明去哪里添加；添加后自动消失。

## 数据来源

只读，全部是 GET 请求，域名固定为 `api.todoist.com`：

| 来源 | 地址 | 用途 |
| --- | --- | --- |
| `tasks` | `/api/v1/tasks/filter?limit=50&query={settings.filter}` | 设置里的默认筛选条件 |
| `week` | `/api/v1/tasks/filter?limit=50&query=7 days` | 本周 |
| `all` | `/api/v1/tasks/filter?limit=50&query=all` | 全部未完成 |

读取的字段：`id`、`content`、`due.date`、`due.datetime`、`due.is_recurring`、`priority`。响应超过 256 KiB 的部分不读，每档最多保留 20 条快照用于断网兜底。

另有两个只用于打开页面的地址（不读取数据）：`todoist.com`（授权引导、待办页）和 `app.todoist.com`（单条任务网页）。

## 权限与凭据

- 权限：`source.read: https`，只读。
- 凭据：`Authorization: Bearer <Todoist API 令牌>`，由宿主保存在 Windows 凭据管理器，只在向 `api.todoist.com` 取数时发送。
- 令牌获取：Todoist → 设置 → 集成 → 开发者 → API 令牌，复制后粘贴到插件授权窗口。换域名或卸载会清除凭据。
- 插件不上传任何数据，也不读取其它域名；没有写操作，不会修改你的任务。

## 设置

| 键 | 说明 | 默认 |
| --- | --- | --- |
| `filter` | 默认筛选条件，Todoist 过滤语法，例如 `today \| overdue`、`#工作` | `today \| overdue` |
| `target` | 目标日期，标题行显示距它还有几天 | 2027-12-31 |
| `max_items` | 列表最多显示条数（1–8） | 5 |

## 安装与试装

1. 岛仔 → 设置 → 插件 → 已安装 → 开发者工具 →「安装本地插件…」，选择本目录的 `plugin.json`。
2. 回到「已安装」启用插件，在插件详情授权 `api.todoist.com` 并填写 API 令牌。
3. 需要从插件里启动本机 Todoist 时，在插件设置页添加 `Todoist.exe`。默认安装位置是 `%LOCALAPPDATA%\Programs\todoist\Todoist.exe`（例如 `C:\Users\<用户名>\AppData\Local\Programs\todoist\Todoist.exe`），把它粘贴到路径框即可。宿主不支持插件预置或自动发现本机程序，这一项只能由你选一次；更新插件后可能需要重新选择。
4. 改代码后选择「保留数据」卸载，再从同一路径安装，核对原设置与效果。

本地校验（返回码 0 为通过）：

```powershell
& 'C:\你安装的岛仔目录\daozai.exe' --plugin-test 'C:\仓库目录\plugins\hexia.todoist\plugin.json'
```

## 已知限制

- 只读：不能勾选完成、新建或改任务。要操作待办请在打开的任务页里处理。
- 点列表行只能启动 Todoist 客户端或打开该任务的网页，不会在客户端里定位到具体任务（宿主启动本机程序时不传参数）。

## 许可

MIT，见 `LICENSE`。封面由作者自制。
