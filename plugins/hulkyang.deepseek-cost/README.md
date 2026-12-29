# DeepSeek 余额 · 岛仔插件

把 DeepSeek 的余额和花费放进岛仔（Windows 灵动岛工具）：岛上常驻显示「余额 | 今 x.xx」，
状态页有近 15 天花费曲线和本周 / 本月 / 近 7 天 / 上次扣费四个数字。

**它只依赖岛仔本身**：没有常驻进程、没有本地服务、没有回环端口、没有额外运行时。
装好插件、授权一次 API Key，之后全靠岛仔自己每 60 秒取一次官方余额。

## 钱是怎么算的

DeepSeek 官方只提供余额接口（`GET https://api.deepseek.com/user/balance`），不提供逐条用量，
也没有 token 字段。所以：

1. 岛仔每 60 秒取一次余额，把 `[时间, 余额]` 追加进插件的私有 storage，同时把这次「余额下降量」
   累加进**当天的日期桶**（`days: {"2026-12-23": 1.15}`，按北京时间日切）；
2. **费用 = 窗口内所有「余额下降」之和**。用求和而不是首尾差值，中途充值不会把统计打歪；
3. 余额只有两位小数，所以最小可分辨 **¥0.01**，低于一分的消耗会累到下一次余额变化；
4. 余额上升（充值、赠送到账）不算负花费，直接跳过；
5. 没有会话维度：接口不返回 session，按静默阈值切出来的只能是猜测，所以不做。

### 采样能持续多久

- 面板收起来也照样刷新：岛仔后台对不可见插件固定用 60 秒间隔。
- 会断档的情况：电脑睡眠/休眠、岛仔退出或更新重启、进程被杀。断档不伪造数据。
- 采样点只保留 48 小时（近 2 小时每分钟一个点，更老合并成每 5 分钟，稳定约 670 点 / 13 KB），
  只用于判断「上次扣费」和状态点颜色。
- 「今日 / 本周 / 本月」和 15 天曲线都靠 `days` 日期桶，不受 48 小时限制：桶最多保留 400 天
  （约 7 KB）。本周从**周一**起算，本月按 `YYYY-MM` 前缀求和。

## 界面

- **岛上常驻位**：官方 DeepSeek logo + 余额（右对齐到固定列）+ 细竖线 + `今 x.xx`，可关掉今日那截。
  宿主不支持画布时退回 `🐳 + 数值`。
  常驻位要单独打开：设置 → 插件 → 独立功能 → DeepSeek余额 →「在岛上常驻显示」。
- **状态页**：状态行（`● 今日 ¥x.xx`）、15 天曲线（`status.canvas` 自绘）、四项指标
  （本月 / 本周 / 今日 / 上次扣费），底部由宿主显示「数据来源 api.deepseek.com · 每分钟刷新」。
- **AI 额度面板**：余额、今日、本周、本月。
- **低余额提醒**：设置里填提醒线，每天最多弹一次。

## 安装

1. 岛仔 → 设置 → 插件 → 集市 → DeepSeek余额 → 安装（开发者可在「已安装 → 开发者工具 →
   安装本地插件…」选本目录的 `plugin.json`）。
2. 打开插件开关。
3. 点插件详情里的**授权**，填 DeepSeek API Key（`sk-` 开头）。密钥只进 Windows 凭据管理器，
   插件脚本拿不到。
4. 需要岛上常驻就再打开「在岛上常驻显示」。

> 更新插件时如果 `hosts` 或 `sources` 变了，原授权失效，需要重新授权一次。

## 设置项

| 键 | 含义 | 默认 |
| --- | --- | --- |
| `low` | 余额提醒线，0 为关闭 | 0 |
| `sessions` | 常驻位是否显示「今 x.xx」 | 开 |

刷新频率固定在 60 秒（`https` 源下限），不开放给用户改。「上次扣费」直接取采样点里最近一次余额下降的时间，没有活跃/静默阈值这类概念。

## 权限与数据

- `permissions.source.read: "https"`，仅访问 `api.deepseek.com`，只发一次 `GET /user/balance`。
- 凭据由岛仔保存和发送（`Authorization: Bearer <key>`），脚本读不到明文。
- 所有统计留在插件私有 storage，不上传任何地方。

## 开发与自测

```powershell
$island = "C:\Users\yanghao18\AppData\Local\Programs\Daozai\daozai.exe"
$root   = "C:\Users\yanghao18\Documents\code\daozai-deepseek-costdist"
& $island --plugin-test "$root\hulkyang.deepseek-cost\plugin.json"
& $island --plugin-test "$root\hulkyang.deepseek-cost\plugin.json" --input "$root\tools\mock-balance.json"
& $island --plugin-pack "$root\hulkyang.deepseek-cost\plugin.json" "$root\dist\plugin-hulkyang.deepseek-cost-1.0.0.zip"
```

`tools\mock-balance.json` 是 `--plugin-test --input` 的模拟输入（余额 ¥42.50），用来跑通授权后的渲染分支。

## 目录

```
plugin.json        清单：https 源 + 凭据 + 状态页布局 + 画布能力
main.js            全部逻辑：采样、按天累计、窗口聚合、状态页画布、常驻画布
cover.png          封面 512×288
deepseek.svg       岛上常驻位的官方 logo（只留 viewBox + path）
LICENSE            MIT
```

## 许可

MIT。参考 [DeepSeek-balance-whale-widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget)
v0.4.3 的峰谷价思路（本插件只用计价思路，不参与运行）。
