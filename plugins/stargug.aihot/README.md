# AIHOT 热点（岛仔插件）

在岛仔（Daozai）信息岛上实时查看 **AIHOT（aihot.news）** 的 **热点榜**、**官方一手精选** 与 **AI 日报**，采用纯全画布极简卡片排版，支持迷你热度趋势曲线、点击查看摘要详情、收起态常驻滚动头条与高阈值重大事件提醒。

- 插件 ID：`stargug.aihot`
- 作者：stargug
- 版本：`1.0.0`
- 运行环境：`js` / `owner: status` / `api: 1`

## 核心特性

1. **三榜单全画布视图**：
   - **热点榜**：实时 Top 10 AI 热点事件，含热度分、涨跌/飙升徽标、多源热议数与迷你面积趋势曲线。
   - **一手精选**：AI 官方博客、开源仓库与研究机构一手动态，含分类色条、AI 评分与相对时间。
   - **AI 日报**：每日精编期号、头条导语卡、版块精选与快讯。
2. **紧凑详情与快捷操作**：点击任意卡片可切换至详情视图，查看完整中文摘要、热度趋势与推荐理由，支持「在 AIHOT 阅读」直达站内页或一键「复制摘要与链接」。
3. **高阈值重大事件提醒（防打扰）**：
   - 仅当新出现的热点同时满足「`heat >= 阈值`」与「`多源热议 >= 10` 或 `heat >= 阈值 + 25`」时才推送一条提醒。
   - 首次启用静默建立基线，不补推历史旧闻；已提醒事件持久去重（保留最近 80 条）。
4. **收起态常驻条**：可在设置中开关，收起时以胶囊宽 156px 横向滚动播报当前头条。
5. **优雅离线回退**：单源抓取失败时自动回退至上次缓存并提示状态，同时由宿主执行退避重试。

## 数据来源与权限说明

- 唯一权限：`permissions.source.read = "https"`
- 域名白名单：`aihot.news`
- 只读来源（零重定向、HTTP GET）：
  - `hot`：`https://aihot.news/hot`
  - `latest`：`https://aihot.news/?channel=firstParty`
  - `daily`：`https://aihot.news/daily`
- 说明：由于 `aihot.news` 公开 JSON API 强制要求压缩编码（`Accept-Encoding: gzip/br`），而岛仔宿主当前固定发送 `identity`，本插件改读站内 SSR 页面内嵌的 React Router Turbo-Stream 结构化数据，无需代理与密钥，且完整保留热度分与趋势曲线。
- 隐私与合规：不读取、不上传任何本地数据或凭据；所有打开链接均限制在 `https://aihot.news` 白名单内。内容来源遵循 [AIHOT 使用条款](https://aihot.news/terms)（个人非商业、公益及组织内部使用免费）。

## 设置项

| 设置键 | 说明 | 默认值 |
| --- | --- | --- |
| `default_tab` | 默认展示榜单（热点榜 / 一手精选 / AI 日报） | `hot` |
| `notify_major` | 重大事件自动提醒开关 | `true` |
| `major_heat` | 重大事件热度阈值（60–250，越高越安静） | `110` |
| `pin_top` | 收起时常驻滚动显示头条 | `true` |

## 本地试装与校验（PowerShell）

准备好启用了作者命令的岛仔 `daozai.exe` 后执行：

```powershell
$island = "D:\软件\Daozai\daozai.exe"
$manifest = (Resolve-Path ".\plugin.json").Path
$bundle = "$PWD\stargug.aihot-1.0.0.zip"
$catalog = "$PWD\test-market\catalog.json"

& $island --plugin-test $manifest | Out-Host
& $island --plugin-test $manifest --input .\fixtures\mock-ready.json | Out-Host
& $island --plugin-pack $manifest $bundle | Out-Host
& $island --plugin-submit $bundle $catalog | Out-Host
```

## 投稿到官方集市 PR 清单

1. Fork 官方插件仓 `Renly1994/xiaotang-daozai-plugins`。
2. 若你的 GitHub 用户名与 `stargug` 不同，请先同步修改目录名及 `plugin.json` 中的 `id` 前缀（保持与维护者登记一致）。
3. 将 `plugins/stargug.aihot/` 整个目录复制到 Fork 仓对应位置（打包脚本会自动排除 `TESTING.md` 与 `fixtures/`）。
4. 向 `main` 分支提交 Pull Request，并附上 `--plugin-test` 与真实试装截图。
