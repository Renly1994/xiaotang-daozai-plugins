# AI 工作进度 · 本机数据服务

这组脚本给岛仔插件「AI 工作进度」提供数据：读取本机 CodeBuddy / Trae CN / WorkBuddy / WorkBuddy 国际版的日志与状态文件，聚合成一份 feed，在 `127.0.0.1:17321` 提供 HTTP 读取。

- 只读本机日志与状态文件，不联网、不上传数据，不需要管理员权限
- 只监听 `127.0.0.1`，不对外开放
- 仅使用 Python 3 标准库（3.9+）

## 文件

| 文件 | 作用 |
| --- | --- |
| `deploy.py` | 安装 / 启停 / 状态 / 卸载（推荐入口） |
| `install.cmd`、`status.cmd`、`stop.cmd`、`deploy.cmd` | 双击包装，分别执行 install / status / stop / 自定义子命令 |
| `ai_island_feed.py` | 聚合 4 份状态，写文件并提供回环 HTTP 服务 |
| `codebuddy_status_export.py` | CodeBuddy 状态导出 |
| `workbuddy_status_export.py` | WorkBuddy 状态导出 |
| `workbuddy_intl_status_export.py` | WorkBuddy 国际版状态导出（复用上面脚本，仅换数据根） |
| `trae_status_export.py` | Trae CN 状态导出 |

## 部署

把本目录全部文件放到 `%USERPROFILE%\.qclaw\workspace\`，在该目录执行：

```powershell
python deploy.py install     # 停止旧进程 → 启动 5 个服务 → 添加登录自启 → 等待回环地址就绪
python deploy.py status      # 查看各进程和 http://127.0.0.1:17321/ai-island-feed.json
python deploy.py stop        # 停止 5 个服务
python deploy.py restart     # 重启
python deploy.py uninstall   # 停止服务并移除登录自启（脚本文件保留）
```

部署完成后，在岛仔「设置 → 插件 → 已安装 → AI 工作进度 → 授权数据源」选择「本机地址」，确认 `http://127.0.0.1:17321/ai-island-feed.json`。

## 运行细节

- 端口：`127.0.0.1:17321`，环境变量 `DAOZAI_AI_FEED_PORT` 可覆盖（改端口后插件里授权的地址也要同步改）。
- 回环接口：`GET /ai-island-feed.json`（同 `/`）、`GET /health`；返回 JSON，`Cache-Control: no-store`。
- 状态文件：`%USERPROFILE%\.qclaw\state\ai-island-feed.json`（同时落盘，便于排查；旧版文件授权方式仍可读）。
- PID 文件：`%USERPROFILE%\.qclaw\state\*.pid`、`%USERPROFILE%\.codebuddy\state\codebuddy_status_export.pid`。
- 日志：`%USERPROFILE%\.qclaw\state\logs\*.log`（仅记录脚本自身的异常输出）。
- 登录自启：`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\DaozaiAiProgress.vbs`，登录时隐藏执行 `pythonw deploy.py start`。
- 停止机制：`deploy.py stop` 读取 PID 文件，确认对应进程是 `python.exe` / `pythonw.exe` 后才结束，避免 PID 被系统复用后误杀其它程序。
- 可选验证码来源：`%USERPROFILE%\.qclaw\state\sms-code-feed.json` 存在时，`ai_island_feed.py` 会把最新验证码并入 feed 的 `sms` 字段；不存在则忽略。

## 数据来源

| 客户端 | 读取位置 |
| --- | --- |
| CodeBuddy | `%USERPROFILE%\.codebuddy\projects\*.jsonl`、`%USERPROFILE%\.codebuddy\codebuddy.db`、`%APPDATA%\CodeBuddy CN\` 下的会话库与日志 |
| WorkBuddy | `%USERPROFILE%\.workbuddy\projects\*.jsonl` |
| WorkBuddy 国际版 | `%USERPROFILE%\.workbuddy-ai\projects\*.jsonl` |
| Trae CN | `%APPDATA%\Trae CN\logs\` |

某客户端没装或没有日志时，对应项输出 `offline`，其余客户端不受影响。
