# GitHub 热榜 · 岛仔插件

在岛仔的「状态详情」页里看 GitHub 上正在变热的开源项目：总榜看全站 star 最高的仓库，今日榜看今天新建的仓库，近 7 天榜看最近一周新建的仓库，本月榜看本月新建的仓库。点任意一行直接在浏览器打开仓库。

- 插件 ID：`github.hot`
- 版本：1.2.1（api: 1 / runtime: js / owner: status）
- 作者：sujian159

## 功能

- **总榜**：全站 star 前 15 的仓库（`stars:>30000`，按 star 降序）。
- **今日榜**：当天 00:00（UTC）之后创建的仓库，按 star 降序。
- **近 7 天榜**：创建时间在最近 7 天内的仓库，按 star 降序；窗口跟着每次刷新滚动，过一天自动往前滑一天。
- **本月榜**：当月 1 日 00:00（UTC）之后创建的仓库，按 star 降序。
- 每行显示排名、`owner/repo`、语言 + 一句简介、star 数；第一名用 GitHub 绿标出来。
- 岛上常驻位显示第一名仓库名（可在设置里关掉）。
- 每 30 分钟自动刷新；取数失败时回退到上一次的缓存，并在底注里写明缓存时间，不会突然变空。

## 数据来源与权限

插件本身不发请求，三路数据都由宿主的「授权数据源」机制读取，域名只用到 `api.github.com` 和跳转用的 `github.com`：

```
https://api.github.com/search/repositories?q=stars:%3E30000&sort=stars&order=desc&per_page=15
https://api.github.com/search/repositories?q=created:%3E%3D{time.dayStartIso}&sort=stars&order=desc&per_page=15
https://api.github.com/search/repositories?q=created:%3E%3D{time.monthStartIso}&sort=stars&order=desc&per_page=40
```

- 后两条地址里的 `{time.dayStartIso}`、`{time.monthStartIso}` 由宿主在每轮取数时展开成「当天 00:00 UTC」「当月 1 日 00:00 UTC」，所以过了零点、跨月都自动往后走，不用改版本。
- 不读任何私有数据，不需要令牌，也不读你的 GitHub 账号。
- 未登录的 GitHub Search API 限流约每分钟 10 次、每小时 60 次；插件按 30 分钟一轮取数，远低于上限。真被限流时底注会显示缓存时间，下一轮自动恢复。

### 「近 7 天」的候选范围

宿主目前只提供 `{time.dayStartIso}`、`{time.monthStartIso}`、`{time.nowIso}`（含 Unix 形式）三种时间占位符，**没有「一周起点」，也不支持日期算术**，而 `network.sources` 最多三条。所以近 7 天榜没有单独开来源：

1. 「本月」来源取 `per_page=40`，作为候选池；
2. 插件按每条仓库的 `created_at` 现算「刷新时刻 − 7 天」过滤，再按 star 排序。

这个候选池的边界在界面上是明说的，不会冒充全站近 7 天：

- 每月 1–7 日：本月池本身就落在 7 天窗口内，候选完整。标题为「GitHub 近 7 天榜」，底注「近 7 天新建的仓库，按 star 排序」。
- 8 日之后：候选只覆盖「本月 star 前 40」。标题改成「GitHub 近 7 天榜（本月候选）」，底注「本月 star 前 40 里的近 7 天新仓」。

例如 12 月 1 日看榜时，11 月 30 日新建的仓库本来就不属于 12 月的候选池，因为宿主只能给出「当月 1 日 00:00」这个下界；这一点写进了上面的标题与底注。

## 从 1.0.x 升级

- 1.0.1 的「新星榜」（`rank=fresh`，2026 年新建的高星仓库）在新版没有对应来源了，但**设置值仍然接受**：`fresh` 保留为兼容值，渲染时映射到「本月榜」，界面上不报错、不改写你的设置。
- 因此从 1.0.x 原地升级（直接「安装本地插件…」选新 `plugin.json`）不会被宿主判成「已存设置被改动」而拒绝，**不需要卸载重装**。
- 若宿主的旧版安装流程仍要求卸载，卸载时选「保留数据」即可，设置与缓存都会留下。

## 设置项

| 设置 | 说明 | 默认 |
| --- | --- | --- |
| 默认榜单 | 总榜 / 今日榜 / 近 7 天榜 / 本月榜 / 新星榜（1.0.x 旧选项，现对应本月榜） | 总榜 |
| 列表显示条数 | 3 到 7 条（画布高度按条数自适应） | 7 |
| 在岛上常驻显示第一名 | 关闭后岛上不显示常驻位 | 开 |

详情页顶部的「总榜 / 今日 / 近7天 / 本月」四个小标签也能直接切换，切换结果会记住。

## 安装与试装

1. 打开「设置 → 插件 → 已安装 → 开发者工具」。
2. 点「安装本地插件…」，选择本目录下的 `plugin.json`。
3. 回到「已安装」启用「GitHub 热榜」。
4. 插件详情里点「授权数据源」，确认 `api.github.com` 的 `top`、`day`、`month` 三条只读来源（这一步不做插件只会显示「请授权数据源」）。
5. 在「设置 → 页面管理」里把「GitHub 热榜」打开，岛上翻页即可看到榜单。

从 1.0.x 升到 1.2.1 可以直接装，设置值 `fresh` 会被兼容映射；只有宿主拒绝时才需要「卸载（保留数据）→ 安装本地插件…」，重装后设置与缓存都还在。

## 校验结果

命令行校验（`daozai.exe --plugin-test`），九个用例返回码均为 `0`：

| 用例 | 输入 | 结果 |
| --- | --- | --- |
| 未授权 | 默认空输入 | `idle`，提示去授权数据源 |
| 正常总榜 | `mock.json`（真实 Search API 返回，7 条） | `succeeded`，#1 `codecrafters-io/build-your-own-x ★56.8万` |
| 今日榜 | `mock_day.json` | `succeeded`，标签「GitHub 今日榜」 |
| 近 7 天榜（月初） | `mock_week.json` | `succeeded`，标签「GitHub 近 7 天榜」，底注「近 7 天新建的仓库」 |
| 近 7 天榜（月中） | `mock_week_late.json`（时间推到 12-20） | `succeeded`，标签「GitHub 近 7 天榜（本月候选）」，底注写明候选范围 |
| 本月榜 | `mock_month.json` | `succeeded`，标签「GitHub 本月榜」 |
| 旧设置兼容 | `mock_legacy.json`（`rank=fresh`） | `succeeded`，映射为「GitHub 本月榜」，不报错 |
| 取数失败 + 有缓存 | `mock_stale.json` | `succeeded`，底注「显示 … 的缓存」 |
| 返回不是 JSON | `mock_bad.json` | `offline`，底注「接口返回的内容不是 JSON…」 |

```
C:\Users\Admin\AppData\Local\Programs\Daozai\daozai.exe --plugin-test <本目录>\plugin.json
C:\Users\Admin\AppData\Local\Programs\Daozai\daozai.exe --plugin-test <本目录>\plugin.json --input <本目录>\mock.json
```

另外用宿主实机抓到的一轮真实数据（本月 40 条）跑过近 7 天用例，能正确剔除 7 天前的仓库并排出前 7 名；旧版 1.0.1 保存了 `rank=fresh` 的机器也实测过原地升级到 1.2.1。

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