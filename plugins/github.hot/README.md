# GitHub 热榜 · 岛仔插件

在岛仔的「状态详情」页里看 GitHub 上正在变热的开源项目：总榜看全站 star 最高的仓库，今日榜看今天新建的仓库，本月榜看本月新建的仓库。点任意一行直接在浏览器打开仓库。

- 插件 ID：`github.hot`
- 版本：1.1.0（api: 1 / runtime: js / owner: status）
- 作者：sujian159

## 功能

- **总榜**：全站 star 前 15 的仓库（`stars:>30000`，按 star 降序）。
- **今日榜**：当天 00:00（UTC）之后创建的仓库，按 star 降序。
- **本月榜**：当月 1 日 00:00（UTC）之后创建的仓库，按 star 降序。
- 每行显示排名、`owner/repo`、语言 + 一句简介、star 数；第一名用 GitHub 绿标出来。
- 岛上常驻位显示第一名仓库名（可在设置里关掉）。
- 每 30 分钟自动刷新；取数失败时回退到上一次的缓存，并在底注里写明缓存时间，不会突然变空。

## 数据来源与权限

插件本身不发请求，三路数据都由宿主的「授权数据源」机制读取，域名只用到 `api.github.com` 和跳转用的 `github.com`：

```
https://api.github.com/search/repositories?q=stars:%3E30000&sort=stars&order=desc&per_page=15
https://api.github.com/search/repositories?q=created:%3E%3D{time.dayStartIso}&sort=stars&order=desc&per_page=15
https://api.github.com/search/repositories?q=created:%3E%3D{time.monthStartIso}&sort=stars&order=desc&per_page=15
```

- 后两条地址里的 `{time.dayStartIso}`、`{time.monthStartIso}` 由宿主在每轮取数时展开成「当天 00:00 UTC」「当月 1 日 00:00 UTC」，所以过了零点、跨月都自动往后走，不用改版本。
- 不读任何私有数据，不需要令牌，也不读你的 GitHub 账号。
- 未登录的 GitHub Search API 限流约每分钟 10 次、每小时 60 次；插件按 30 分钟一轮取数，远低于上限。真被限流时底注会显示缓存时间，下一轮自动恢复。

## 设置项

| 设置 | 说明 | 默认 |
| --- | --- | --- |
| 默认榜单 | 总榜 / 今日榜 / 本月榜 | 总榜 |
| 列表显示条数 | 3 到 7 条（画布高度按条数自适应） | 7 |
| 在岛上常驻显示第一名 | 关闭后岛上不显示常驻位 | 开 |

详情页顶部的「总榜 / 今日 / 本月」三个小标签也能直接切换，切换结果会记住。

## 安装与试装

1. 打开「设置 → 插件 → 已安装 → 开发者工具」。
2. 点「安装本地插件…」，选择本目录下的 `plugin.json`。
3. 回到「已安装」启用「GitHub 热榜」。
4. 插件详情里点「授权数据源」，确认 `api.github.com` 的 `top`、`day`、`month` 三条只读来源（这一步不做插件只会显示「请授权数据源」）。
5. 在「设置 → 页面管理」里把「GitHub 热榜」打开，岛上翻页即可看到榜单。

同 ID 升级要先把旧版「卸载（保留数据）」再「安装本地插件…」选一次 `plugin.json`，否则宿主会沿用已装的那份源码；重装后设置与缓存都还在。

## 校验结果

命令行校验（`daozai.exe --plugin-test`），五个用例返回码均为 `0`：

| 用例 | 输入 | 结果 |
| --- | --- | --- |
| 未授权 | 默认空输入 | `idle`，提示去授权数据源 |
| 正常总榜 | `mock.json`（真实 Search API 返回，7 条） | `succeeded`，#1 `codecrafters-io/build-your-own-x ★56.8万` |
| 今日榜 | `mock_day.json` | `succeeded`，标签「GitHub 今日榜」，底注「今天新建的仓库」 |
| 本月榜 | `mock_month.json` | `succeeded`，标签「GitHub 本月榜」，底注「本月新建的仓库」 |
| 取数失败 + 有缓存 | `mock_stale.json` | `succeeded`，底注「显示 … 的缓存」，列表按 star 重排 |
| 返回不是 JSON | `mock_bad.json` | `offline`，底注「接口返回的内容不是 JSON…」 |

```
C:\Users\Admin\AppData\Local\Programs\Daozai\daozai.exe --plugin-test <本目录>\plugin.json
C:\Users\Admin\AppData\Local\Programs\Daozai\daozai.exe --plugin-test <本目录>\plugin.json --input <本目录>\mock.json
```

## 文件

```
github.hot/
├── plugin.json      清单（三条 HTTPS 来源、设置项、状态页布局）
├── main.js          状态页入口：refresh / action
├── cover.png        960×540，217 KiB
├── LICENSE          MIT
└── README.md
```

模拟输入（`mock*.json`）只留在作者本地用于校验，不随插件提交。

## 许可

MIT，见 `LICENSE`。数据来自 GitHub，界面上已标注来源。