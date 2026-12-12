# IPPure 实时纯净度 (`riela.ippure`)

在岛仔顶部灵动岛和独立状态页实时展示多路出口（本机直连、本地 HTTP/SOCKS5 代理、独立进程白名单探针）的 [IPPure](https://my.ippure.com/v1/info) 风险分与纯净度状态。

## 功能特点

- **极简灵动岛常驻位**：顶部 22px 画布仅显示已勾选「上岛」条目的风险分纯数字（0–30 绿、31–60 黄、61+ 红、离线灰色 `--`，最多 5 路）。
- **自适应展开详情页**：1–3 路展示舒适大卡片（地区、原生/广播、住宅/机房、ASN、默认打码 IP、本机更新时间）；4–6 路自动切换紧凑双行列表；超过 6 路优先展示已上岛条目。
- **零外网直连**：岛仔插件本体严格只读本机回环接口，所有网络探测、429 限流退避保旧值、多条目配置及可选本地代理策略组联动均由开源本机桥接守护进程完成。

## 权限与授权数据源

- 声明权限：`permissions.source.read = "loopback"`（仅本机只读 GET，无外网 `network` 权限）。
- 需授权的完整本机地址：`http://127.0.0.1:18766/api/daozai/snapshot`
- 读取字段：
  - 顶层：`updated_at`、`updated_at_local`、`observed_at`、`routes[]`
  - 单条 `routes[]`：`id`、`name`、`label`、`enabled`、`pin_to_island`、`order`、`status`、`fraud_score`、`is_residential`、`is_broadcast`、`location`、`asn`、`as_org`、`ip`（默认中间两段打码）、`rate_limited`、`stale`、`updated_at`、`updated_at_local`、`error`

## 配套本机桥接服务（开源）

- **源码仓库**：<https://github.com/RielaMarcellis/daozai-ippure>（MIT License，纯 Python 3.11+ 标准库，无第三方依赖）
- **开箱即用安装包**：<https://github.com/RielaMarcellis/daozai-ippure/releases/tag/v1.0.0>（下载 `daozai-ippure-v2.0.0-windows-x64.zip`）

### 手动启动与停止

1. 解压安装包（或克隆仓库至本地）。
2. **启动服务**（监听 `127.0.0.1:18766`）：
   - 前台运行：`set PYTHONPATH=src && python scripts/run_daemon.py`（或双击包内 `start_ippure.bat`）
   - 后台无窗运行：双击包内 `start_ippure_silent.vbs`
3. **本地配置面板**：服务启动后，在浏览器访问 `http://127.0.0.1:18766/` 可管理多目标检测条目、控制是否上岛及配置本地联动参数。
4. **停止服务**：前台按 `Ctrl+C`，或双击包内 `stop_ippure.bat`（结束监听 `127.0.0.1:18766` 的进程）。

## 在岛仔中试装与状态验证

1. 在岛仔「设置 → 插件 → 已安装 → 开发者工具 → 从本地安装」选择本目录 `plugin.json`。
2. **未授权 / 服务未启动**：状态页显示「IPPure 守护进程未连接」引导画布，顶部显示灰色 `--`。
3. **正常读取**：启动服务并在插件详情「授权数据源」填入 `http://127.0.0.1:18766/api/daozai/snapshot` 后，顶部显示按风险分着色的纯数字，展开页展示多路纯净度卡片与本机更新时间。
4. **来源不可用与恢复**：停止守护进程后自动回退到离线画布；重新启动后下个刷新周期（60 秒）自动恢复实时数据。
