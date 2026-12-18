# Qoder 任务监控 · 本地验证记录（v1.0.3 / 桥接 1.1.1）

验证环境（2026-12-18）：Windows 11，Node.js v24.15.0，岛仔 `D:\Software\Daozai\daozai.exe` v0.6.77（支持 `--plugin-test` / `--plugin-pack`）。真实数据仅用于联调；所有边界测试使用临时目录生成的合成 JSONL 会话，不包含真实会话文件。

## 清单与静态校验

- `node --check main.js` 通过。
- `plugin.json`：`id=muqing.qodertask`、`name=Qoder 任务监控`、`author=muqing`、`version=1.0.3`、`owner=status`、21 个设置项、8 项能力、`permissions={"source.read":"loopback","source.write":"loopback"}`、`loopbackBearer: true`、`writeSources: [{key:"ack", path:"/ack"}]`、预填 `http://127.0.0.1:17864/qoder`。
- 上游静态检查（`python scripts/submission.py main HEAD`）：`muqing.qodertask 1.0.3 静态检查通过`。
- 投稿文件范围：`plugin.json / main.js / cover.png / README.md / LICENSE`；`TESTING.md` 与 `fixtures/bridge/*` 为开发文件，不进入集市包。

## 本轮修正确认（审阅二轮：覆盖完整性）

- **格式错误/超长记录**：两笔合成记录各 150 tokens / 1.5 credits（共 300 / 3），把第二笔改为非法 JSON 但保留换行。结果：仅计入第一笔 150 tokens / 1.5 credits（保留已读用量），`coverage.status=partial`、`coverage.badLines=1`、原因「部分会话记录无法解析或过长，已跳过 1 行」；插件首页/统计页标记「部分」。
- **未写完尾段（无换行）**：首轮只解析第一笔（150 / 1.5），尾段留在 `pendingBytes`，`coverage=complete`、`badLines=0`；追加剩余内容与换行后再次扫描得到 300 tokens / 3 credits / 2 次请求，重复扫描保持 300 / 3，不重复计数。
- **刚好达到上限但无遗漏仍为完整**：
  - 文件数：48 个会话文件 → `coverage=complete`（matched/selected/read=48）；49 个 → `partial`（matched 49 / selected 48）。
  - 项目目录：64 个（48 个含文件 + 16 个空目录）→ `complete`；65 个 → `partial`（原因「项目目录超过 64 个，仅扫描前 64 个」）。
  - 目录项：合计恰好 4096 项（root 1 + 项目目录内 1 个 jsonl + 4094 个其他文件）→ `complete`；4097 项 → `partial`（原因「目录枚举达到上限，部分条目未扫描」）。
- **其他遗漏场景**：项目目录不可读（readdir 失败）、会话文件信息读取失败（lstat 失败，计入 `statErrors` 并给出 reason）、部分记录读取失败、扫描预算用完（`deferredFiles`）、文件过大/预算受限截断（`truncatedFiles`）、超过 48 文件、超过 64 项目目录均在 `reasons` 中给出并使 `coverage.status=partial`；根目录 `/projects` 不存在或不可读 → `unavailable`、`stats=null`、`tasks=[]`。原因中的计数与已读用量保留，不再把漏算结果标为完整或 0 用量。

## 合成测试汇总（全部通过）

- 第二轮（覆盖完整性）24 项断言：上述格式错误、未完成尾段及补全、48/49 文件、64/65 项目目录、4096/4097 目录项；插件首页/统计页的「部分」标记。
- 第一轮 39 项断言 + deferred 单独用例：
  - 鉴权：无凭据 `/qoder`、`/health`、`POST /ack` 401；错误 Bearer 401；带 `Origin` 403；正确 Bearer 时 `/health` 200、`/qoder` 200、`POST /ack` 204；自动生成 48 位 hex token 文件。
  - 分指标排行（15 个合成项目：13 个各 20 请求小项目 + `heavyCredit`（1 请求 / 900 credits）+ `heavyToken`（1 请求 / 9.5M Tokens））：`projectsByCredits[0]=heavyCredit`、`projectsByTokens[0]=heavyToken`，各 12 项；插件按所选指标正确排序；`coverage=complete`。
  - 50 个文件 → `partial`（matched 50 / selected 48 / read 48，原因「会话文件超过 48 个，仅统计最近 48 个」），插件显示「部分」。
  - 64+40 MiB → `partial`（`truncatedFiles=1`，原因「部分会话文件较大或扫描预算受限，仅统计末尾部分」）。
  - 64+32+小文件（按 mtime 排序）→ 首轮 `deferredFiles=1`（原因「扫描预算用完，1 个文件未读取」）、`coverage=partial`；后续扫描可补读（全部读到时为完整，属实际无漏算）。
  - 不存在目录 → `unavailable`、`stats=null`、`tasks=[]`，插件首页 `state=error / label=会话目录不可用`、metrics 为空、统计页「统计不可用」。

## 真实桥接与岛仔校验

- 真实桥接（v1.1.1）：无凭据 `GET /qoder` 401；带 Bearer `/health` 200（`version=1.1.1`、`coverage=partial`）、`/qoder` 200（约 19.7 KB，25 个真实会话，其中 2 个超过单文件 64 MiB → `coverage=partial`、`truncatedFiles=2`、`badLines=0`）。
- `--plugin-test`（默认无输入）：`muqing.qodertask v1.0.3 校验通过`，8 项能力自检通过，`refresh` 12.0–12.7 ms，输出 `state=idle / label=待授权`，退出码 0。
- `--plugin-test --input mock.json`（由真实 `/qoder` 响应生成）：`refresh` 13.6–13.8 ms，`state=running`，metrics 带「（部分）」，`status.alert`「部分数据：部分会话文件较大或扫描预算受限，仅统计末尾部分」，退出码 0。
- `--plugin-pack`：118,792 字节 ZIP，仅含 `plugin.json / main.js / cover.png`；解压核对 `main.js` 顶部包含完整 MIT 许可（`MIT License`、`Copyright (c) 2026 muqing`、`Copyright (c) 2026 小唐的Token and Daozai contributors`、`Permission is hereby granted`、`THE SOFTWARE IS PROVIDED "AS IS"`）；仓库保留 `LICENSE`。

## fixtures/bridge 便捷脚本

- `启动桥接.cmd` 前台启动并打印配对凭据；`检查桥接.cmd` 读取 `%USERPROFILE%\.daozai-qoder-bridge\token` 显示凭据并带 Bearer 请求 `/health`、`/qoder`（显示 version、coverage、tasks/error）；`安装自启动.cmd` 创建启动文件夹快捷方式、隐藏启动并打印配对凭据；`取消自启动.cmd` 删除快捷方式并结束对应桥接进程（幂等）。
- 以上脚本与 `TESTING.md` 属于开发文件，不随集市包安装。
