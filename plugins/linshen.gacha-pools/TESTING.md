# 试装与校验

## 环境

- 岛仔 0.6.70 或更新（需要 `source.read: "https"` 与 `network.sources`）
- Windows x64

## 校验结果

```
> daozai.exe --plugin-test plugin.json
linshen.gacha-pools v1.1.0 校验通过
能力自检
  status.page · 实验
  status.canvas · 实验
  timer · 可用
  action · 实验
  storage · 可用
refresh 用时 8.82 ms
```

## 三种状态的核对

复核时用 `--input` 传不同的 mock，检查下面三种情况都只显示提示、不报错。

### 1. 正常读取

```json
{"sources":{"pools":{"status":"ready","text":"…pools.json 内容…"}}}
```

预期：四格完整铺开，status 摘要显示「原神 · 兹白 莉奈娅」。

### 2. 还没授权

```json
{"sources":{"pools":{"status":"unconfigured"},"pools2":{"status":"unconfigured"},"pools3":{"status":"unconfigured"}}}
```

预期：显示「先在插件设置里授权数据源 / 卡池数据来自公开接口 / 授权后自动更新」。

### 3. 连不上

```json
{"sources":{"pools":{"status":"offline"},"pools2":{"status":"offline"},"pools3":{"status":"offline"}}}
```

预期：显示「数据源暂时连不上 / 下次刷新会自动重试」。

## 真机试装步骤

1. 设置 → 插件 → 已安装 → 开发者工具 → 「安装本地插件…」，选本目录的 `plugin.json`。
2. 启用插件，按提示授权三个 HTTPS 地址。
3. 托盘退出岛仔，重新打开。
4. 悬停展开 → 底部图标栏 → 卡池图标，确认四个游戏都能点开、数据正确。
5. 断网再试一次，确认显示的是「数据源暂时连不上」而不是空白或报错。

## 数据源可用性

三个地址都实测过（不走代理直连）：

| 地址 | 响应 |
| --- | --- |
| `xiao-qilin.github.io/gacha-pools-data/pools.json` | 200，0.39s |
| `cdn.jsdelivr.net/gh/Xiao-QiLin/gacha-pools-data@main/pools.json` | 200，0.81s |
| `gcore.jsdelivr.net/gh/Xiao-QiLin/gacha-pools-data@main/pools.json` | 200 |

jsDelivr 对分支引用有 12 小时缓存，所以 Pages 放在第一位；jsDelivr 只作降级。
