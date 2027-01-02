# 本地验证记录（开发文件，不随集市包安装）

环境：Windows，岛仔 0.6.82 原版（未打补丁）`--plugin-test`，Python 3.13，Node 22。

## 1. 清单与脚本校验

```powershell
& 'D:/path/daozai.exe' --plugin-test 'plugins/wusuoshishi.ai-progress/plugin.json'
```

结果：`wusuoshishi.ai-progress v1.5.0 校验通过`，返回码 0。能力自检：`status.page / status.canvas / island.pinned / action` 实验，`timer / storage / settings` 可用。

- 原版 0.6.82 对 `source.read: "file"` 的 `refreshSeconds` 下限为 60；对 `owner: "status"` + `timer` + `source.read: "loopback"` 的下限为 5。本插件采用 loopback + `refreshSeconds: 5`（原版允许的最快刷新间隔）。
- 0.6.82 拒绝 `refreshSeconds: 4`（提示 `refreshSeconds 须为 5～86400 秒`），确认 5 为上限。

## 2. main.js 输出检查（Node 沙箱）

- 未授权：显示「首次使用：部署本机数据服务」页，含「复制 AI 提示词」（copy = 完整提示词，1473 字 ≤ 2000）和「复制本机地址」两个按钮；常驻卡显示「未授权地址 · 复制部署提示词」，支持 `pinned.primary` 时主点击为 `copy_prompt`。
- 正常数据：状态页显示各客户端、任务、底部「部署 / 刷新」；`canvas.height ≤ 352`，节点坐标均在画布内。
- 点「部署」→ 部署页显示「返回」，`storage.ui.deploy` 持久化；点「返回」回到列表。
- 服务离线：显示「本机服务未启动或未授权」+ 部署页，常驻卡显示「服务未启动」。
- 数据非法：`数据格式有误`；设置项过滤生效；长列表截断不越界。

## 3. 本机数据服务

- `ai_island_feed.py` 启动后在 `127.0.0.1:17321` 返回 `GET /ai-island-feed.json` 200 JSON（含 `clients` 数组），`GET /health` 返回 `{"ok":true,...}`，404 路径返回 404。
- `deploy.py install` 在隔离的 `USERPROFILE` 下启动 5 个服务，等待回环地址就绪并输出「部署成功」；`status` 返回 0；`stop` 结束全部进程并清理 PID；`uninstall` 移除启动项。
- 端口被占用时，`deploy.py` 启动失败提示；`ai_island_feed.py` 每 5 秒重试绑定。
- 安装后岛仔授权 `http://127.0.0.1:17321/ai-island-feed.json`，插件在页面可见时约每 5 秒刷新，内容变化才写 storage。
