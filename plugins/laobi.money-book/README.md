# 收支记账（shouzhijilu）

一个给[岛仔 Daozai](https://github.com/Renly1994/xiaotang-daozai) 用的收支记账小插件。在状态详情页快速记录每日收入与支出，按月汇总，红为支出、绿为收入。

## 插件信息

| 项 | 值 |
|---|---|
| 插件 ID | `laobi.money-book` |
| 版本 | 1.3.2 |
| 清单 | `plugin.json`（SDK v1 / QuickJS） |
| 入口 | `main.js` |
| 封面 | `cover.png`（960×540，约 43 KiB） |
| 许可 | MIT（见 `LICENSE`） |

## 功能

- 顶部两个大页签切换「支出 / 收入」，红绿区分当前模式。
- 短金额框 + 底部备注框，点标签直接记账。
- 画布显示今日收支、本月收/支/结余，以及收入、支出各自的分类前三名（按金额降序，一行一个）。
- 「改记录」进入流水列表（每页 5 笔，可翻页查看更早记录），可修改金额、备注、分类，可删除；点标签只改草稿，点「保存」才生效。
- 金额严格校验（正数、最多两位小数），无效输入会提示；接受合法千分位（`1,234.56`）与首尾空白，`1,2`、`1.2,3` 这类含义不明的写法直接提示不记账；金额与汇总按整数「分」计算，避免浮点误差。
- 存储按岛仔私有存储 256 KiB 上限做保存前保护：新增时先在候选数据清理 90 天外过期明细、再按最终要回传的内容量字节——清理后放得下就正常保存（存完只留新记录，旧月汇总不变），清理后仍超限才拒绝，整笔回滚并提示「存储已满，本次未保存」，不报成功、不改原账。
- 支出/收入标签在插件设置里自定义，画布展示前 8 个，设置里最多存 16 个。
- 账目存岛仔插件私有存储，不联网、不申请权限（`permissions` 为空），完全离线。

## 文件说明

| 文件 | 作用 |
|---|---|
| `plugin.json` | 插件清单：能力、设置项、画布字段布局 |
| `main.js` | 插件逻辑：状态渲染、记账/编辑/删除、月度汇总 |
| `cover.png` | 投稿封面（官方风格，由 `gen_cover_official.py` 生成） |
| `test_plugin.js` | 逻辑自测（202 项断言，node 直接跑） |
| `gen_cover_official.py` | 封面生成脚本（需 Pillow + 微软雅黑字体） |
| `install_local.py` / `upgrade_local.py` | 本机岛仔插件安装 / 升级脚本 |
| `PR-draft.md` | 投稿到 `Renly1994/xiaotang-daozai-plugins` 的 PR 文案草稿 |

## 安装到本机岛仔

1. 已安装过：跑 `python upgrade_local.py` 保留账目升级到当前版本。
2. 首次安装：跑 `python install_local.py`，或把 `plugin.json` / `main.js` / `cover.png` 三件套手动放进插件目录。
3. 岛仔内：`设置 → 插件 → 已安装` 启用，再到 `设置 → 页面管理 → 状态详情` 打开本页。

## 验证

```sh
node test_plugin.js
```

202 项断言全过为通过。改 `main.js` 后必跑。

## 投稿

投稿包结构见 `PR-draft.md`，目标仓库 `Renly1994/xiaotang-daozai-plugins`。
封面规格：PNG、960×540、≤256 KiB。投稿需作者本人提交 PR（本机无 gh CLI / git 登录态）。

## 协作

本仓库是 `bill1982` 私有仓库体系第 **010** 号。全局文档在 `bill1982/001-magnet-link-extractor`：
`ONBOARDING.md`（接入指南）、`AGENT_HANDOFF.md`（协作规范）、`REPOSITORY_INDEX.md`（仓库总表）。
每次推送成功后在本仓库 `PROGRESS.md` 顶部追加日志。
