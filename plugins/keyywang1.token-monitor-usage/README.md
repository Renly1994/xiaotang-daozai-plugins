# Token 用量

在岛上常驻显示今日和历史累计 Token 用量。展开状态页可查看完整数字、当天最多三个工具的用量及其占比。每 60 秒刷新一次，按 UTC+8 划分日期。快照超过 15 分钟会显示「上次快照」，跨日后暂时隐藏昨日的单日数据，仍显示历史总计。

**安装前请确认有数据源。** 插件只展示已有统计，不会扫描对话或自动安装采集程序。已验证的来源是下文的 Token Monitor v0.108.0 Windows 兼容版。直接安装上游原版不会自动生成此文件。也可以使用任何输出相同格式的本地工具。

## 使用方法

1. 启动支持导出快照的工具，等首次采集完成。如果使用下方适配代码，默认文件是 `%APPDATA%\Token Monitor\daozai-token-usage.json`。
2. 在岛仔中启用「Token 用量」，进入插件详情的「授权数据源」，选择并授权读取该 JSON 文件。请勿选择账号配置、密钥或会话日志。
3. 开启「在岛上常驻显示」，或直接打开「Token 用量」状态页。若已经安装过本地版，可停用旧版，避免重复显示。

## 用示例文件试装

将下面的模拟数据保存为 UTF-8 的 `daozai-token-usage.json`。把 `day` 换成 UTC+8 的当天日期，`observedAt` 换成当前 Unix 毫秒时间戳。保留示例日期可测试过期快照。

```json
{
  "version": 1,
  "day": "2025-01-01",
  "observedAt": 1735660800000,
  "totalTokens": 12000,
  "allTimeTokens": 86500,
  "tools": [
    { "id": "codex", "tokens": 9000 },
    { "id": "claude", "tokens": 3000 }
  ]
}
```

只申请 `source.read: file`，由岛仔读取用户选定的单个本机文件。插件使用格式版本、日期、采集时间、今日量、累计量及可选的工具 ID 和用量，按文件顺序展示前三个正用量条目。计数须为非负安全整数。插件不联网、不写文件、不保存历史。未授权时提示选择文件，无法读取时提示等待更新，文件恢复后下一次刷新自动重试。

## 为 Token Monitor 添加导出功能

以下为可选的本地导出适配源码，需自行构建或从源码运行。无需另开网络服务。以 [Token Monitor v0.108.0](https://github.com/Javis603/token-monitor/tree/v0.108.0) 为基础，在 Windows 上按上游说明准备开发环境和依赖。

在 `src/electron` 新建 `daozaiUsageSnapshot.js`，使用上游已有的原子写入函数。

```js
'use strict';

const { writePrivateJsonAtomic } = require('../shared/credentialStore');

const DAY_OFFSET_MS = 8 * 60 * 60 * 1000;

function usageSnapshot(period, allTime, observedAt) {
  const time = typeof observedAt === 'number' ? observedAt : Date.parse(observedAt || '');
  if (!Number.isFinite(time) || !Number.isSafeInteger(period?.totalTokens) || period.totalTokens < 0
    || !Number.isSafeInteger(allTime?.totalTokens) || allTime.totalTokens < 0) return null;
  const tools = Object.entries(period.clients || {})
    .filter(([id, tokens]) => /^[a-z0-9][a-z0-9.-]{0,39}$/i.test(id) && Number.isSafeInteger(tokens) && tokens > 0)
    .map(([id, tokens]) => ({ id, tokens }))
    .sort((a, b) => b.tokens - a.tokens || a.id.localeCompare(b.id));
  const cacheReadTokens = period.cacheReadTokens;
  return {
    version: 1,
    day: new Date(time + DAY_OFFSET_MS).toISOString().slice(0, 10),
    observedAt: time,
    totalTokens: period.totalTokens,
    allTimeTokens: allTime.totalTokens,
    cacheReadTokens: Number.isSafeInteger(cacheReadTokens) && cacheReadTokens >= 0 && cacheReadTokens <= period.totalTokens
      ? cacheReadTokens : null,
    tools
  };
}

function writeUsageSnapshot(file, period, allTime, observedAt) {
  const snapshot = usageSnapshot(period, allTime, observedAt);
  if (snapshot) writePrivateJsonAtomic(file, snapshot);
  return snapshot;
}

module.exports = { usageSnapshot, writeUsageSnapshot };
```

在 `src/electron/main.js` 中，放在已有的 `app` 和 `path` 导入之后。

```js
const daozaiUsageEnabled = process.platform === 'win32' && app.commandLine.hasSwitch('token-monitor-daozai');
const { writeUsageSnapshot } = require('./daozaiUsageSnapshot');
let lastDaozaiUsageWrite = 0;

function publishDaozaiUsage(stats, record) {
  if (!daozaiUsageEnabled || Date.now() - lastDaozaiUsageWrite < 20000) return;
  try {
    const file = path.join(app.getPath('userData'), 'daozai-token-usage.json');
    if (writeUsageSnapshot(file, stats?.periods?.today, stats?.periods?.allTime, record?.updatedAt)) lastDaozaiUsageWrite = Date.now();
  } catch (error) {
    console.warn(`[daozai] usage snapshot: ${error.message}`);
  }
}
```

在 `startLocalCollector()` 的本机统计回调里，找到赋值给 `localStats` 的 `composeLocalOnlySummary(...)` 调用，在其结束后、`updateDiscordRpcDisplay(localStats)` 之前插入以下一行。

```js
publishDaozaiUsage(localStats, localDevice);
```

退出已运行的 Token Monitor，在上游项目根目录执行 `npm start -- --token-monitor-daozai`，使用本机采集模式。更新间隔至少 20 秒。要停止导出，从托盘退出 Token Monitor 即可。需要继续使用而不导出时，去掉该参数重新启动。停止后已有文件会保留，可在岛仔撤销文件授权。导出文件还可能含缓存读取量，插件不使用该字段。
