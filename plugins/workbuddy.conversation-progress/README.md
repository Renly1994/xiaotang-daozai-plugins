# 对话进度

在状态页查看 WorkBuddy 对话进度与最近一句思考。同时显示已用 / 上限、剩余量、用量分类和走势，并在岛上常驻显示进度与已用量。

安装后在「设置 → 插件 → 已安装」启用。到「设置 → 页面管理 → 状态详情」打开本页，在「设置 → 插件 → 已安装 → 对话进度 → 设置」修改称呼和开始日期，在插件详情的「授权数据源」选择下面说明的 JSON 文件。停用或卸载后，状态页与常驻位一起撤下。插件不访问网络，可离线使用；未授权、数据源不可用或格式错误时显示对应状态提示，不会白屏。

数据来源为本机 WorkBuddy 的对话用量文件以及由附带脚本生成的压缩快照；只在本机读取和展示，`storage` 仅保存历史最高进度、走势点和记录天数，不外发。

## 读取的数据与权限

- 清单声明 `permissions: {"source.read": "file"}`、`owner: "status"`，不声明 `network` 或 `attribution`，不联网。
- 宿主把用户在「授权数据源」里选择的那**一个** UTF-8 文件以文本交给 `input.source.text`，单次最多 128 KiB，插件不读取其它路径。
- 推荐授权桥接快照 `~/.workbuddy/daozai-progress.json`（Windows 为 `%USERPROFILE%\.workbuddy\daozai-progress.json`），字段：

  | 字段 | 用途 |
  | --- | --- |
  | `used` / `size` | 上下文已用量与上限，换算成进度百分比 |
  | `updatedAt` | 快照时间，用于判断「进行中 / 刚完成 / 空闲」 |
  | `sessionId` | 会话标识，用于统计切换会话次数 |
  | `hasCompletedLlmCall` | 本轮是否结束 |
  | `categories` | 用量分类（对话内容、工具定义、系统提示等） |
  | `thinking` | 最近一段思考原文，插件只取其中一句可读的短句显示 |
  | `thinkingAt` / `model` / `version` | 备用元信息 |

- 也可以直接授权 WorkBuddy 自带的 `conversationContextUsage.json`（按 `updatedAt` 取最新会话）。该文件只有用量，页面会提示改用桥接快照后才显示思考。
- 设置项：`name`（称呼，默认「我」）、`started`（开始使用日期，只用于显示「第 N 天」）。

## 桥接脚本与手动启停

WorkBuddy 的会话日志每个对话一个文件且往往几 MB，超过插件单次 128 KiB 的读取上限，因此插件不直接读日志。附带一个 Node.js 脚本，在本机每 5 秒读取最新会话日志尾部 512 KiB 和用量文件，把「用量 + 最近一段思考」压成几 KB 的快照，再原子写入固定路径。脚本只读本机文件、不监听端口、不联网。

投稿 PR 的文件范围只允许包内 `plugin.json`、`main.js`、`cover.png`、`README.md`、`LICENSE`，因此桥接源码放在本文件里：请把下面的代码块复制保存为 `bridge.js`（任意目录，需 Node.js 18+）。

- 启动：在该目录运行 `node bridge.js`，保持窗口运行即持续更新。也可用 PowerShell 隐藏窗口启动：`Start-Process node -ArgumentList 'bridge.js' -WindowStyle Hidden`。
- 停止：在运行窗口按 `Ctrl+C`，或结束对应的 `node` 进程；脚本用 `~/.workbuddy/daozai-bridge/bridge.pid` 做单实例保护，如需在异常退出后重启可删除该 pid 文件。
- 开机自启（可选）：把上述启动命令加入 Windows 启动目录；关闭自启时移除对应项并结束进程。
- 输出覆盖：默认写入 `~/.workbuddy/daozai-progress.json`，可用环境变量 `DAOZAI_OUT`、`DAOZAI_LOCK` 改成别的路径。授权数据源时选择同一个文件。

```js
// WorkBuddy → 岛仔「对话进度」桥接脚本
// 用法：node bridge.js（保持窗口运行即持续更新；Ctrl+C 停止）
// 默认输出：~/.workbuddy/daozai-progress.json；可用 DAOZAI_OUT 改成别的路径
// 插件的只读数据源单次最多 128 KiB，而 WorkBuddy 会话日志往往几 MB 且每个对话一个文件，
// 所以由本脚本在本机把「用量 + 最近一段思考」压成几 KB 的快照，插件只读这一个文件。

const fs = require("fs");
const os = require("os");
const path = require("path");

const WB = path.join(os.homedir(), ".workbuddy");
const PROJECTS = path.join(WB, "projects");
const STORAGE = path.join(WB, "storage");
const OUT = process.env.DAOZAI_OUT || path.join(WB, "daozai-progress.json");
const LOCK = process.env.DAOZAI_LOCK || path.join(WB, "daozai-bridge", "bridge.pid");
const TAIL_BYTES = 512 * 1024;
const THINKING_MAX = 1600;
const INTERVAL_MS = 5000;

// 单实例：已有存活进程就直接退出
try {
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  const oldPid = Number(fs.readFileSync(LOCK, "utf8"));
  if (oldPid && oldPid !== process.pid) {
    process.kill(oldPid, 0);
    process.exit(0);
  }
  fs.writeFileSync(LOCK, String(process.pid), "utf8");
} catch (e) {
  // 锁写不进也不影响主流程
}

function walk(dir, depth, filename) {
  const found = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === filename) found.push(full);
    else if (entry.isDirectory() && depth > 0) found.push(...walk(full, depth - 1, filename));
  }
  return found;
}

function newestSession() {
  let best = null;
  let dirs = [];
  try {
    dirs = fs.readdirSync(PROJECTS, { withFileTypes: true });
  } catch (e) {
    return null;
  }
  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;
    let names;
    try {
      names = fs.readdirSync(path.join(PROJECTS, dir.name));
    } catch (e) {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".jsonl") || name.endsWith(".file-rollback.ndjson")) continue;
      const file = path.join(PROJECTS, dir.name, name);
      let st;
      try {
        st = fs.statSync(file);
      } catch (e) {
        continue;
      }
      if (!best || st.mtimeMs > best.mtimeMs) best = { file, name, mtimeMs: st.mtimeMs, size: st.size };
    }
  }
  return best;
}

function newestUsage() {
  const files = walk(STORAGE, 4, "conversationContextUsage.json");
  if (!files.length) return {};
  files.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  try {
    return JSON.parse(fs.readFileSync(files[0], "utf8"));
  } catch (e) {
    return {};
  }
}

function readTail(file, size) {
  const start = Math.max(0, size - TAIL_BYTES);
  const length = size - start;
  if (length <= 0) return "";
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, start);
    let text = buf.toString("utf8");
    if (start > 0) {
      const nl = text.indexOf("\n");
      text = nl >= 0 ? text.slice(nl + 1) : "";
    }
    return text;
  } finally {
    fs.closeSync(fd);
  }
}

function thinkingText(entry) {
  const parts = [];
  const list = Array.isArray(entry.rawContent) ? entry.rawContent
    : Array.isArray(entry.content) ? entry.content : [];
  for (const part of list) {
    if (part && typeof part.text === "string") parts.push(part.text);
    else if (part && typeof part.thinking === "string") parts.push(part.thinking);
  }
  if (parts.length) return parts.join("\n");
  return typeof entry.content === "string" ? entry.content : "";
}

function scan(text) {
  let thinking = "";
  let thinkingAt = 0;
  let usage = null;
  let model = "";
  let lastType = "";
  let lastAt = 0;
  for (const line of text.split("\n")) {
    if (!line) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch (e) {
      continue;
    }
    if (!obj || typeof obj !== "object") continue;
    const at = Number(obj.timestamp) || 0;
    if (at >= lastAt) {
      lastAt = at;
      lastType = obj.type || "";
    }
    const info = obj.providerData || {};
    if (info.rawUsage && typeof info.rawUsage.prompt_tokens === "number") usage = info.rawUsage;
    if (info.requestModelName) model = info.requestModelName;
    if (obj.type === "reasoning") {
      const t = thinkingText(obj).trim();
      if (t) {
        thinking = t;
        thinkingAt = at;
      }
    }
  }
  return { thinking, thinkingAt, usage, model, lastType, lastAt };
}

function trim(text, max) {
  const flat = String(text).replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : flat.slice(flat.length - max);
}

function latestUsageEntry(map) {
  let entry = null;
  let id = "";
  for (const key of Object.keys(map)) {
    const item = map[key];
    if (!item || typeof item.updatedAt !== "number") continue;
    if (!entry || item.updatedAt > entry.updatedAt) {
      entry = item;
      id = key;
    }
  }
  return { entry, id };
}

function build() {
  const usageMap = newestUsage();
  const session = newestSession();
  if (!session) {
    const { entry, id } = latestUsageEntry(usageMap);
    if (!entry) return null;
    return {
      version: 1,
      updatedAt: entry.updatedAt,
      used: entry.used,
      size: entry.size,
      sessionId: id,
      hasCompletedLlmCall: entry.hasCompletedLlmCall,
      categories: entry.usageByCategory || null,
      thinking: "",
      thinkingAt: 0,
      model: entry.modelId || ""
    };
  }

  const info = scan(readTail(session.file, session.size));
  const sessionId = session.name.replace(/\.jsonl$/, "");
  const entry = usageMap[sessionId] || null;

  let used = entry && typeof entry.used === "number" ? entry.used : null;
  if (used === null && info.usage) {
    used = (info.usage.prompt_tokens || 0) + (info.usage.completion_tokens || 0);
  }
  if (used === null) return null;

  let size = entry && typeof entry.size === "number" ? entry.size : 0;
  if (!size) {
    for (const id of Object.keys(usageMap)) {
      if (usageMap[id] && usageMap[id].size > 0) {
        size = usageMap[id].size;
        break;
      }
    }
  }
  if (!size) size = 300000;

  const hasCompleted = entry && typeof entry.hasCompletedLlmCall === "boolean"
    ? entry.hasCompletedLlmCall : info.lastType !== "reasoning";

  return {
    version: 1,
    updatedAt: Math.max(session.mtimeMs, (entry && entry.updatedAt) || 0),
    used,
    size,
    sessionId,
    hasCompletedLlmCall: hasCompleted,
    categories: (entry && entry.usageByCategory) || null,
    thinking: trim(info.thinking, THINKING_MAX),
    thinkingAt: info.thinkingAt,
    model: info.model || (entry && entry.modelId) || ""
  };
}

function tick() {
  try {
    const snapshot = build();
    if (!snapshot) return;
    const tmp = OUT + ".tmp";
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(snapshot), "utf8");
    fs.renameSync(tmp, OUT);
  } catch (e) {
    // 单次失败不退出，下一轮继续
  }
}

tick();
setInterval(tick, INTERVAL_MS);
```

## 本地试装与校验

1. 「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」选择本目录的 `plugin.json`，回「已安装」启用；若已装过同一 ID 的更高开发版本，先「保留数据」卸载再安装。
2. 启动 `bridge.js`，在「对话进度 → 授权数据源」选择 `~/.workbuddy/daozai-progress.json`。
3. 在「设置 → 页面管理 → 状态详情」打开本页，并在插件详情开启「在岛上常驻显示」。
4. 依次核对：未授权、正常读数、停掉脚本后来源不可用、重新启动后恢复。
5. 命令行校验：`daozai.exe --plugin-test plugin.json`，正常返回码 0。

校验结果、版本与权限说明见本次投稿 PR。

## 许可

代码沿用 `templates/date-countdown` 附带的 MIT `LICENSE`（未改动）；封面为本插件自绘的原创 PNG，随本包按同一许可分发。
