# GitHub 通知

**用途**：在岛仔刘海和状态页盯住 GitHub 未读通知与仓库变化。

展开后头部有两个分段——「通知」和「仓库」，各自占满整屏、互不挤占：

- **通知**：谁 @ 了你、谁请你评审、哪个仓库报了安全告警。每条第二行标物件类型（Issue / PR / Release / 讨论 / 安全告警 / CI / 提交），右侧是原因与时间。
- **仓库**：你自己名下最近有推送的前 30 个仓库（含 fork），显示 star、Fork、Issue（含 PR）与最近推送。和上次刷新比对后，变多的一项会在该仓库后标绿，例如 `★+2 Fork+1 Issue+PR+1`；fork 来的仓库在名字后标一个 `fork`。
- **刘海**：有未读时显示未读数（`GitHub 3`），没有未读但有仓库动静时显示 `GitHub ★+1`。
- **详情页**：点任一条在岛仔内展开详情，可点「在 GitHub 打开」跳网页，不会切走当前页。
- **系统通知**：有新通知或仓库增量时弹一次；新通知优先，其次才是仓库增量。首次运行只记基线，不提醒。

## 启用

安装后在「设置 → 插件 → 已安装」启用，然后在插件授权里填一个 GitHub 令牌，打开状态页即可看到数据。

1. 在「设置 → 插件 → 已安装 → 开发者工具」点「安装本地插件…」，选择本目录下的 `plugin.json`。
2. 启用插件，按下面的步骤生成令牌并填进插件授权。
3. 需要在桌面常驻时，在插件卡片上开启「固定到刘海」或「显示在状态页」。

### 生成令牌（必须用经典令牌）

GitHub 的通知接口只支持**经典令牌**，细粒度令牌（Fine-grained）一律不可用——它的权限列表里也没有 Notifications 这一项。

1. GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)** → Generate new token (classic)
2. 勾选 **`notifications`**；想读私有仓库详情再加 **`repo`**（只看通知和公开仓库信息时不需要）
3. 复制 `ghp_` 开头的令牌，填进插件授权

令牌缺权限时，插件会在画布上给出两步指引和一个「打开令牌创建页」按钮（scope 已预勾），改完点「测试连接」重取一次即可。

### 设置

- **通知类型**（五个开关，默认全开）
  - 提及：`mention`、`team_mention`
  - 指派与评审：`assign`、`review_requested`、`approval_requested`
  - 安全告警：`security_alert`
  - 评论与状态：`comment`、`state_change`、`author`
  - 订阅与 CI：`subscribed`、`manual`、`ci_activity`、`agent_session_finished`
  - 想只留 @ 我、指派、评审、安全这四类，把「评论与状态」「订阅与 CI」关掉即可
  - 五个全关时不筛选、照旧显示全部，避免面板突然变空；GitHub 以后新增的原因不在表内也照常显示
- **通知最多显示条数**：1–50，默认 30
- **仓库最多显示个数**：1–20，默认 8
- **仓库动态 · 弹提醒**：默认开。关掉后列表里仍然标绿，只是不再弹系统通知
- **不监控的仓库**：填 `owner/repo`，多个用逗号分隔（如 `urJackson/xiaotang-daozai-plugins, foo/bar`）。默认 `-` 表示不过滤；列表、计数、增量提醒都会排除这些仓库

内容超出可视区时可用滚轮继续往下看，底栏会提示「向下滚查看更多」。

## 来源与范围

| 板块 | 数据来源 | 读取字段 |
|---|---|---|
| 未读通知 | `GET https://api.github.com/notifications?per_page=50` | `id`、`unread`、`reason`、`updated_at`、`subject.title`、`subject.type`、`subject.url`、`repository.full_name` |
| 我的仓库 | `GET https://api.github.com/user/repos?affiliation=owner&sort=pushed&direction=desc&per_page=30` | `full_name`、`stargazers_count`、`forks_count`、`open_issues_count`、`pushed_at`、`fork` |

- **权限**：默认只要令牌勾选 `notifications` 就能读未读通知和你的公开仓库；只有要读**私有**仓库时才需要额外的 `repo` 权限。全部接口都是只读 GET，不写、不代你标记已读、不改任何仓库状态。
- **额度**：默认 60 秒刷新一次，一次刷新 2 个请求，认证额度 5000 次/小时，占用不到 3%。仓库列表按最近推送排序、暂不分页，只取前 30 个，单次响应控制在宿主 256 KiB 上限内。
- **域名**：数据只发往 `api.github.com`；「在 GitHub 打开」等跳转只允许 `github.com`，不会发往其他域名。
- **口径**：GitHub 的 `open_issues_count` **本身含 PR**，插件统一写作 `Issue+PR`，不拆成两个数（拆开要按仓库多打两次请求，会把额度从 3% 抬到 19%）。
- **覆盖不到的**：GitHub 不会因为「有人 fork 你」或「有人 star 你」生成通知，这类变化只能通过计数增量间接看到；真正的通知来自别人开 Issue、发评论、@ 你等动作。
- **失败与离线**：暂时网络故障时沿用上次缓存并在底栏标「缓存」；撤权或令牌失效时清掉旧账号的私有数据，不再继续显示；接口成功返回空数组时按空状态处理，不回退旧缓存。
- **许可**：MIT，见 `LICENSE`。

开发用的假数据与画布快照脚本不在本目录内（投稿只带 `plugin.json`、`main.js`、`cover.png`、`README.md`、`LICENSE`），放在仓库同级的 `github.notify-dev/` 便于复现：`node fixtures/mock-test.cjs` 跑 19 个场景的逻辑断言，`node fixtures/gen-canvas.cjs` 重新生成画布节点树。
