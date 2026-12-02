# 试装与校验

## 环境

- 岛仔 0.6.70 或更新（需要 `source.read: "https"` 与 `network.sources`）
- Windows x64
- 入口文件为 `main.js`（集市打包要求）

## 校验结果

```
> daozai.exe --plugin-test plugin.json
linshen.gacha-pools v1.1.1 校验通过
能力自检
  status.page · 实验
  status.canvas · 实验
  timer · 可用
  action · 实验
  storage · 可用
refresh 用时 8.72 ms
```

## 用例（用 `--input` 传 mock 复核）

复核时把下面每段存成 json，逐个 `--plugin-test plugin.json --input <mock>.json`。
路径要用绝对路径，相对路径会报 `plugin.json：系统找不到指定的路径。(os error 3)`。

### 1. 正常读取

```json
{"sources":{"pools":{"status":"ready","text":"…pools.json 内容…"},"pools2":{"status":"ready","text":"…同一份…"}}}
```

预期：四格完整铺开，status 摘要「原神 · 兹白 莉奈娅」，`refresh 用时` 个位数毫秒。

### 2. 主源 200 但内容不可用，备用源正常

主源返回 HTML（或返回 JSON 但没有 `games`），备用源是正常数据：

```json
{"sources":{"pools":{"status":"ready","text":"<!doctype html><html>…"},"pools2":{"status":"ready","text":"…pools.json 内容…"}}}
```

预期：**仍然显示完整四格**，不能停在空白或报错——说明选源前先校验了内容。

### 3. 主源是陈旧缓存，备用源是最新

主源 `generated` 往前推三天，且把 `games[0].short` 改成标记值：

```json
{"sources":{"pools":{"status":"ready","text":"…generated 减 3 天、short 改成「旧版数据」…"},"pools2":{"status":"ready","text":"…最新…"}}}
```

预期：摘要显示「原神 · 兹白 莉奈娅」而**不是**「旧版数据」，说明按 `generated` 挑了新的那份。

### 4. 两份都不可用

```json
{"sources":{"pools":{"status":"ready","text":"<!doctype html>"},"pools2":{"status":"ready","text":"{\"ok\":true}"}}}
```

预期：显示「返回的数据不是卡池 JSON / 已尝试全部备用地址 / 等下次刷新再试」，status 为 `error`。

### 5. 还没授权

```json
{"sources":{"pools":{"status":"unconfigured"},"pools2":{"status":"unconfigured"}}}
```

预期：显示「先在插件设置里授权数据源 / 卡池数据来自公开接口 / 授权后自动更新」。

### 6. 连不上

```json
{"sources":{"pools":{"status":"offline"},"pools2":{"status":"offline"}}}
```

预期：显示「数据源暂时连不上 / 下次刷新会自动重试」。

### 7. 开池 / 关池前后（按刷新时刻重算）

同一份 pools.json，只换 `now`（毫秒），拿原神当前版本前半段当标的（`start=1793761200`、`end=1795514400`）：

| mock 的 now | 预期显示 |
| --- | --- |
| `(start - 3600) * 1000` | 前半段「60 分钟后开启」 |
| `(start + 3600) * 1000` | 前半段「剩 20 天」，进度条刚起步 |
| `(end + 3600) * 1000` | 前半段「已结束」，后半段「剩 20 天」 |

三组都校验通过，说明倒计时不是读快照里的 `left`，而是按 `input.now` 与 `start` / `end` 现算的。

## 真机试装步骤

1. 设置 → 插件 → 已安装 → 开发者工具 → 「安装本地插件…」，选本目录的 `plugin.json`。
2. 启用插件，按提示授权两个 HTTPS 地址（Pages 主源 + jsDelivr 备用）。
3. 托盘退出岛仔，重新打开。
4. 悬停展开 → 底部图标栏 → 卡池图标，确认四个游戏都能点开、数据正确。
5. 断网再试一次，确认显示「数据源暂时连不上」而不是空白或报错。

## 数据源可用性

两个地址都实测过（不走代理直连）：

| 地址 | 响应 |
| --- | --- |
| `xiao-qilin.github.io/gacha-pools-data/pools.json` | 200，0.39s |
| `cdn.jsdelivr.net/gh/Xiao-QiLin/gacha-pools-data@main/pools.json` | 200，0.81s |

jsDelivr 对分支引用有 12 小时缓存，所以 Pages 放在第一位；jsDelivr 只作降级，选源时按 `generated` 取新，避免把缓存里的旧数据当成最新。
