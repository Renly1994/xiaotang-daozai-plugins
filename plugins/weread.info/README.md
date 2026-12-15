# 微信读书统计

在岛仔状态页查看微信读书的阅读时长、阅读天数、每日折线图和读得最多的书。

安装后在「设置 → 插件 → 已安装」启用，并在插件详情的「授权数据源」填写本机回环地址 `http://127.0.0.1:8765/weread`。插件依赖单独分发的本机桥接服务取数；**桥接未运行时无法刷新数据**，只会显示上次成功缓存，并标注「刷新失败」和缓存时间。插件本身不发网络请求。

## 桥接下载与安装

桥接不随插件包分发，单独维护在 <https://github.com/hshdbbxjwi/weread-bridge>。请固定使用 v1.0.1（提交 `a7fa0b0`，兼容 Windows PowerShell 5.1）：

```powershell
Invoke-WebRequest -Uri "https://raw.githubusercontent.com/hshdbbxjwi/weread-bridge/a7fa0b04697c2a86a18179a7507da092f396bfab/weread-bridge.ps1" -OutFile "weread-bridge.ps1"
```

在下载脚本的目录打开 PowerShell，启动时会不回显地提示输入 API Key：

```powershell
powershell -ExecutionPolicy Bypass -File .\weread-bridge.ps1
```

保持窗口开着，插件才能取数。停止时在桥接窗口按 `Ctrl+C`，或直接关闭窗口。

可选参数：

```powershell
# 端口与缓存刷新周期（分钟）；改端口后，插件授权地址也要同步修改
powershell -ExecutionPolicy Bypass -File .\weread-bridge.ps1 -Port 8765 -CacheMinutes 5
```

API Key 从 <https://weread.qq.com/r/weread-skills> 的「快速配置 → 获取 API Key」取得。**不要把 Key 写进启动命令、README、脚本或提交记录**；可用不回显交互输入，或仅在自动化场景临时设置环境变量 `WEREAD_API_KEY`。Key 只在本机内存中保存，并随请求头发往微信读书官方网关；桥接响应和日志都不会输出 Key。

## 数据来源与范围

插件读取宿主授权的本机回环地址 `http://127.0.0.1:8765/weread`（GET，UTF-8 JSON，读取预算 128 KiB）。桥接只监听 `127.0.0.1`，只响应 `GET /weread`，其他路径和方法分别返回 404 / 405；返回头带 `Cache-Control: no-store`。

桥接把微信读书 Agent 网关 `https://i.weread.qq.com/api/agent/gateway` 的 `/readdata/detail` 四个周期（weekly / monthly / annually / overall）POST 请求转成精简 JSON 缓存，启动预热一次，之后每 5 分钟刷新。插件读取字段：`ok`、`fetchedAt`，以及每个周期对象里的 `readDays`、`totalReadTime`、`dayAverageReadTime`、`compare`、`readTimes`（当天 0 点 Unix 秒 → 秒）、`top`（书名与时长）、`readStat`（笔记/书评等计数）、`preferCategory`、`preferCategoryWord`、`preferTimeWord`。`readTimes` 只含有记录的分桶，插件按周期补齐成连续日期后绘制折线图。

刷新失败时，桥接保留上次成功数据并附带 `refresh_error`、`retry_after`；插件显示缓存时间、失败状态，并在说明区显示预计重试时间。桥接失败后按 60、120、240 秒……退避，上限 30 分钟；成功一次后恢复常规周期。宿主对数据源本身也按 1、2、4、8 倍间隔退避，最多 30 分钟，因此鉴权失败或超时不会造成连续请求。

## 兼容与许可

兼容岛仔 v0.6.70 及以上（需要 `status.canvas` 自绘详情）。统计口径以微信读书服务端为准，服务端统计本身可能有延迟。

插件代码与封面沿用模板 MIT 许可，见 `LICENSE`。桥接源码单独按 MIT 许可发布，见桥接仓库的 `LICENSE`。
