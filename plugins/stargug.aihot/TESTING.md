# 本地开发与回归测试清单

`TESTING.md` 与 `fixtures/` 仅用于开发与验证，官方打包发布时会自动排除。

## 自动化验证脚本

在项目根目录执行：

```powershell
py scripts/verify_plugin.py
node scripts/verify_runtime.mjs
"D:\软件\Daozai\daozai.exe" --plugin-test "plugins\stargug.aihot\plugin.json"
"D:\软件\Daozai\daozai.exe" --plugin-test "plugins\stargug.aihot\plugin.json" --input "plugins\stargug.aihot\fixtures\mock-ready.json"
```

## 覆盖场景

1. `fixtures/mock-unconfigured.json`：三源未授权时渲染引导授权卡片，无异常、无 `null`、不发 `notice`。
2. `fixtures/mock-offline.json`：三源离线或 HTML 损坏时优雅降级，不崩溃。
3. `fixtures/mock-ready.json`：真实 AIHOT SSR 快照解析全部 10 条热点（含 `spark` 曲线）、20 条一手精选（截留前 16 条）与最新 AI 日报；首次加载静默建立重大事件基线，不触发 `notice`。
4. `fixtures/mock-major-new.json`：注入 1 条低热度新事件（`heat: 58.2`）和 1 条高热度重磅事件（`heat: 168.5`, `participantCount: 28`），验证仅推送 1 条重磅 `notice` 且二次刷新持久去重。
5. 缓存回退：在已有 `storage` 后模拟网络离线，验证展示上次缓存并亮起提示文案。
6. 全交互回归：`tab_latest`、`tab_daily`、`tab_hot`、`page_next`、`page_prev`、`detail_0`、`detail_lead`、`back`。
7. 硬指标断言：输出 `< 64 KiB`、`storage < 256 KiB`、零 `null` 字段、`canvas.height` 在 `40..360`、`hit <= 64`、`loop <= 8`、`pinned.canvas.width <= 156`、平均耗时 `< 30 ms`。
