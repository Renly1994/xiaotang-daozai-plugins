# AI 工作进度

## 用途

在状态详情页和岛上常驻位查看本机 CodeBuddy、Trae CN、WorkBuddy、WorkBuddy 国际版正在跑什么、跑了多久。

每个客户端一行状态；有任务时展开任务标题、当前命令和已用时间；常驻卡只轮播在跑的任务。有实时验证码时（可选来源）会优先显示。

## 启用

安装后在「设置 → 插件 → 已安装」启用。停用插件或关闭状态详情页后，岛仔立即停止读取并撤下内容。

插件本身只负责展示，数据来自本机回环地址 `http://127.0.0.1:17321/ai-island-feed.json`，由配套的本机数据服务提供。**首次使用按三步走，缺一步只会看到部署引导页**：

1. 打开岛上的「AI 工作进度」功能页，点 **复制 AI 提示词**（常驻卡上也可点「复制」直接复制）。
2. 把提示词粘贴给电脑上的 AI Agent（CodeBuddy / WorkBuddy / Trae 等），它会下载脚本并执行 `python deploy.py install`：启动 4 个状态导出脚本和 1 个聚合服务，并添加登录自启（需要 Python 3）。
3. 回到「设置 → 插件 → 已安装 → AI 工作进度 → 授权数据源」，选择「本机地址」并确认 `http://127.0.0.1:17321/ai-island-feed.json`（清单已预填，通常直接确认即可）。

授权后，页面或常驻卡可见时最快 **5 秒**刷新一次（岛仔对本机回环只读状态页允许的最快刷新间隔）；不可见或锁屏时后台至少 60 秒刷新一次。

> 停用或卸载本插件**不会**自动停止本机后台服务。停止：`python deploy.py stop`；卸载自启与服务：`python deploy.py uninstall`。

### 手动部署（不使用 AI Agent）

把 `fixtures/bridge/` 下的 6 个脚本复制到 `%USERPROFILE%\.qclaw\workspace\`，然后在该目录执行：

```powershell
python deploy.py install     # 停止旧进程、启动全部服务、添加登录自启
python deploy.py status      # 查看 5 个服务与回环地址状态
python deploy.py stop        # 停止服务
python deploy.py uninstall   # 停止服务并移除登录自启
```

也可以双击同目录的 `install.cmd`、`status.cmd`、`stop.cmd`。

### 本机数据服务

| 脚本 | 读取 | 输出 |
| --- | --- | --- |
| `codebuddy_status_export.py` | `%USERPROFILE%\.codebuddy\projects\*.jsonl`、`.codebuddy\codebuddy.db`、`%APPDATA%\CodeBuddy CN\` 日志 | `.codebuddy\state\codebuddy-status.json` |
| `workbuddy_status_export.py` | `%USERPROFILE%\.workbuddy\projects\*.jsonl` | `.qclaw\state\workbuddy-status.json` |
| `workbuddy_intl_status_export.py` | `%USERPROFILE%\.workbuddy-ai\projects\*.jsonl` | `.qclaw\state\workbuddy-intl-status.json` |
| `trae_status_export.py` | `%APPDATA%\Trae CN\logs\` 日志 | `.qclaw\state\trae-status.json` |
| `ai_island_feed.py` | 以上 4 份状态 + 可选 `sms-code-feed.json` | 聚合为 `.qclaw\state\ai-island-feed.json`，并在 `127.0.0.1:17321` 提供 `GET /ai-island-feed.json` |

- 端口：`127.0.0.1:17321`（只监听本机回环地址，不对外开放；可用环境变量 `DAOZAI_AI_FEED_PORT` 修改）。
- 登录自启：`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\DaozaiAiProgress.vbs`，登录时隐藏运行 `python deploy.py start`。
- 未安装某客户端时，对应导出脚本只输出 `offline`，不影响其它客户端。

## 来源与范围

- **插件权限**：仅声明 `source.read: "loopback"`，只读取用户授权的本机回环地址；不申请网络、文件、启动应用等其它权限。
- **读取字段**：`v`、`updated_at`、`active`、`clients[]`（`id`、`name`、`status`、`task`、`detail`、`started_at`、`updated_at`、`progress`、`queue`、`tasks[]`、`last_active_at`、`evidence`）、`sms`（可选）。回环响应上限 128 KiB；插件只把展示所需文字写入自己的存储，不含完整路径和会话原文。
- **数据服务**：只读本机客户端日志与状态文件，不联网、不上传数据、不需要管理员权限。源码全部放在 `fixtures/bridge/`（开发文件，不随集市包安装），供审核和手动部署使用。
- **兼容性**：在岛仔 v0.6.82 上校验通过（`--plugin-test`）。`refreshSeconds: 5` 依赖岛仔对 `owner: "status"` + `timer` + `source.read: "loopback"` 的秒级刷新规则；更早版本若只接受 ≥60 秒，请更新岛仔。
- **许可**：MIT，见 [LICENSE](LICENSE)。
