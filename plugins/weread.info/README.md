# 微信读书统计

在岛仔状态页查看微信读书的阅读时长、阅读天数、每日折线图和读得最多的书。

安装后在「设置 → 插件 → 已安装」启用，并在插件详情的「授权数据源」填写本机回环地址 `http://127.0.0.1:8765/weread`。停用后岛仔不再显示该页面；插件依赖本机桥接服务取数，桥接未运行时显示上次缓存的数据并标注「未连接」，因此不能脱离本机服务离线取数。

## 数据来源与范围

插件本身不发网络请求，只读取宿主授权的本机回环地址 `http://127.0.0.1:8765/weread`（GET，返回 UTF-8 JSON，读取预算 128 KiB）。该地址由随附的 `weread-bridge.ps1` 提供：它在本机 `127.0.0.1:8765` 监听，把微信读书 Agent 网关 `https://i.weread.qq.com/api/agent/gateway` 的 `/readdata/detail` 四个周期（weekly / monthly / annually / overall）的 POST 请求转换成 GET 可读的精简 JSON 缓存，启动预热一次、之后每 5 分钟刷新。

桥接返回并被插件读取的字段：`ok`、`fetchedAt`，以及每个周期对象里的 `readDays`、`totalReadTime`、`dayAverageReadTime`、`compare`、`readTimes`（当天 0 点 Unix 秒 → 秒）、`top`（书名与时长）、`readStat`（笔记/书评等计数）、`preferCategory`、`preferCategoryWord`、`preferTimeWord`。`readTimes` 只含有记录的分桶，插件按周期补齐成连续日期后绘制折线图。

桥接需要用户自己的微信读书 API Key（以 `wrk-` 开头，从 <https://weread.qq.com/r/weread-skills> 的「快速配置 → 获取 API Key」取得），Key 只在本机使用，随请求头发往微信读书官方网关。

启动与停止（Windows PowerShell）：

```powershell
# 启动：把 <你的Key> 换成自己的 API Key；保持窗口开着
powershell -ExecutionPolicy Bypass -File weread-bridge.ps1 -ApiKey <你的Key>

# 停止：在运行桥接的窗口按 Ctrl+C，或关闭该窗口
```

可选参数：`-Port 8765`（端口）、`-CacheMinutes 5`（缓存刷新分钟数）。也可先设置环境变量 `WEREAD_API_KEY` 再省略 `-ApiKey`。桥接为纯本机转发，不存储、不上报任何用户数据；源码随插件一并提供，MIT 许可。

兼容岛仔 v0.6.70 及以上（需要 `status.canvas` 自绘详情）。统计口径以微信读书服务端为准，服务端统计本身可能有延迟。

## 许可

插件代码与桥接源码沿用模板 MIT 许可，见 `LICENSE`。封面由作者绘制，随本插件按 MIT 一并分发。
