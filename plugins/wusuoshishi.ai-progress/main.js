// 岛仔插件：AI 工作进度（常驻岛 + 状态详情页）
// 数据来自本机回环地址 http://127.0.0.1:17321/ai-island-feed.json，
// 由 ai_island_feed.py 聚合 CodeBuddy / Trae CN / WorkBuddy（国内 + 国际版）的状态后提供。
// 首次使用：在功能页点「复制 AI 提示词」，粘贴给电脑上的 AI Agent 即可自动部署脚本。

const CLIENTS = [
    { id: "codebuddy", name: "CodeBuddy" },
    { id: "trae", name: "Trae CN" },
    { id: "workbuddy", name: "WorkBuddy" },
    { id: "workbuddy-intl", name: "WorkBuddy 国际版" }
];

const ICONS = {
    codebuddy: "images/codebuddy.png",
    trae: "images/trae.png",
    workbuddy: "images/workbuddy.png",
    "workbuddy-intl": "images/workbuddy-intl.png"
};

const FEED_URL = "http://127.0.0.1:17321/ai-island-feed.json";

// 复制给电脑上的 AI Agent 的部署提示词（画布 copy 上限 2000 字）
const DEPLOY_PROMPT = [
    "请在我的 Windows 电脑上部署岛仔插件「AI 工作进度」的本机数据服务，全自动完成，不需要我手动操作。",
    "",
    "目标：在本机后台运行 4 个状态导出脚本和 1 个聚合服务，让 " + FEED_URL + " 返回 JSON（含 clients 数组）。服务只读取本机 CodeBuddy / Trae CN / WorkBuddy / WorkBuddy 国际版的日志与状态文件，只监听 127.0.0.1，不联网、不上传数据，不需要管理员权限。",
    "",
    "步骤：",
    "1. 创建目录 %USERPROFILE%\\.qclaw\\workspace（已存在则跳过）。",
    "2. 把以下文件下载到该目录，保持文件名不变（逐个下载，失败重试 3 次）：",
    "   基础地址：https://raw.githubusercontent.com/Renly1994/xiaotang-daozai-plugins/main/plugins/wusuoshishi.ai-progress/fixtures/bridge/",
    "   备用地址（基础地址 404 或打不开时依次改用）：",
    "   https://cdn.jsdelivr.net/gh/Renly1994/xiaotang-daozai-plugins@main/plugins/wusuoshishi.ai-progress/fixtures/bridge/",
    "   https://raw.githubusercontent.com/ByteNomad-yy/xiaotang-daozai-plugins/main/plugins/wusuoshishi.ai-progress/fixtures/bridge/",
    "   https://cdn.jsdelivr.net/gh/ByteNomad-yy/xiaotang-daozai-plugins@main/plugins/wusuoshishi.ai-progress/fixtures/bridge/",
    "   文件：deploy.py、ai_island_feed.py、codebuddy_status_export.py、workbuddy_status_export.py、workbuddy_intl_status_export.py、trae_status_export.py",
    "3. 确认有 Python 3（python --version 或 py -3 --version）。没有就先执行 winget install -e --id Python.Python.3.12，装好后重新打开终端再继续。",
    "4. 在 %USERPROFILE%\\.qclaw\\workspace 执行：python deploy.py install",
    "   它会停止旧进程、启动全部服务、添加登录自启，最后输出「部署成功」。",
    "5. 验证：访问 " + FEED_URL + " 返回 200 且是 JSON；执行 python deploy.py status 显示 5 个服务都在运行。",
    "6. 完成后告诉我：是否部署成功、检测到哪些客户端。并提醒我在岛仔「设置 → 插件 → 已安装 → AI 工作进度 → 授权数据源」选择「本机地址」，确认 " + FEED_URL + "（通常已预填，直接确认即可）。",
    "",
    "排查：端口被占用时先执行 python deploy.py stop 再 install；杀毒软件拦截 pythonw.exe 时请允许。停止服务用 python deploy.py stop，卸载用 python deploy.py uninstall。"
].join("\n");

// 中等明度的状态色：浅色与深色皮肤上都读得清
const STATUS = {
    idle: { label: "空闲", color: "#12B76A", rank: 1 },
    thinking: { label: "思考中", color: "#C77414", rank: 2 },
    working: { label: "执行中", color: "#2E6BE6", rank: 3 },
    outputting: { label: "输出中", color: "#7C48E0", rank: 4 },
    awaiting: { label: "等待确认", color: "#DE5A16", rank: 5 },
    error: { label: "出错", color: "#D92D20", rank: 6 },
    offline: { label: "未运行", color: "#7C879B", rank: 0 }
};
const DONE = { label: "完成", color: "#7C879B" };

const PAD2 = n => (n < 10 ? "0" + n : "" + n);
const PAGE_W = 387;
const INSET = 18;                 // 左右留白，躲开宿主的翻页箭头
const ICON_SIZE = 28;
const TEXT_X = 54;                // 主文字列起点
const RIGHT_X = PAGE_W - INSET;   // 右列基线
const HEADER_H = 42;              // 客户端标题行
const TASK_H = 30;                // 单个任务行
const TASK_H_CMD = 46;            // 带命令原文的任务行（两行）
const MAX_H = 352;                // 内容区高度上限（含底部信息条）
const MAX_PER_CLIENT = 3;         // 每个客户端最多展开几个任务

function clip(str, maxUnits) {
    if (typeof str !== "string" || !str) return "";
    let out = "";
    let total = 0;
    for (const ch of str) {
        const w = ch.charCodeAt(0) > 127 ? 2 : 1;
        if (total + w > maxUnits) return out + "…";
        out += ch;
        total += w;
    }
    return out;
}

function normalizeStatus(raw, stale) {
    const s = String(raw || "").toLowerCase();
    if (stale) return "offline";
    if (s === "executing" || s === "running" || s === "busy" || s === "pending" || s === "waiting") return "working";
    if (s === "confirm" || s === "awaiting_confirm" || s === "waiting_confirm") return "awaiting";
    if (s === "completed" || s === "done" || s === "finished") return "idle";
    if (s === "failed" || s === "failure") return "error";
    if (STATUS[s]) return s;
    return "idle";
}

function clockOf(ms, offsetMinutes) {
    if (!ms) return "";
    const d = new Date(ms + offsetMinutes * 60000);
    return PAD2(d.getUTCHours()) + ":" + PAD2(d.getUTCMinutes());
}

function minutesSince(ms, nowMs) {
    if (!ms || ms > nowMs) return 0;
    return Math.floor((nowMs - ms) / 60000);
}

// 短信验证码剩余有效期（expires_at 为 Unix 秒）
function smsRemain(sms, nowMs) {
    if (!sms || !sms.expires_at) return "";
    const left = Math.floor(Number(sms.expires_at) - nowMs / 1000);
    if (left <= 0) return "已过期";
    const m = Math.floor(left / 60), s = left % 60;
    return PAD2(m) + ":" + PAD2(s);
}

function settingsOf(raw) {
    const s = raw || {};
    const on = (value, fallback) => {
        if (value === undefined || value === null || value === "") return fallback;
        return !(value === "false" || value === false);
    };
    const num = (value, fallback, min, max) => {
        const n = Math.round(Number(value));
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    const style = ["auto", "all", "summary"].indexOf(s.pinned_style) >= 0 ? s.pinned_style : "auto";
    return {
        style,
        hideIdle: on(s.hide_when_idle, false),
        showTask: on(s.show_task, true),
        staleMin: num(s.stale_min, 3, 1, 120),
        quietSec: num(s.quiet_sec, 45, 15, 600),
        show: {
            codebuddy: on(s.show_codebuddy, true),
            trae: on(s.show_trae, true),
            workbuddy: on(s.show_workbuddy, true),
            "workbuddy-intl": on(s.show_workbuddy_intl, true)
        }
    };
}

// 把回环接口返回的内容整理成展示用状态；取数失败时回退到上次快照
function readFeed(input, cfg, nowMs) {
    const source = input && input.source ? input.source : null;
    const snap = input && input.storage && input.storage.snap ? input.storage.snap : null;
    let payload = null;
    let note = "";

    if (source && source.status === "ready" && typeof source.text === "string" && source.text.trim()) {
        try {
            payload = JSON.parse(source.text);
        } catch (err) {
            payload = null;
            note = "数据格式有误";
        }
    } else if (source && source.status === "unconfigured") {
        note = "尚未授权本机地址";
    } else if (source && source.status === "offline") {
        note = "本机服务未启动或未授权";
    }

    const rawClients = payload && Array.isArray(payload.clients)
        ? payload.clients
        : snap && Array.isArray(snap.clients) ? snap.clients : [];
    const offset = (input && input.tz && typeof input.tz.offset_minutes === "number") ? input.tz.offset_minutes : 0;
    const feedAge = payload ? minutesSince(Number(payload.updated_at) * 1000, nowMs) : -1;

    const rows = [];
    for (const meta of CLIENTS) {
        if (!cfg.show[meta.id]) continue;
        const found = rawClients.filter(c => c && c.id === meta.id)[0] || null;
        const updatedAt = found ? Number(found.updated_at) || 0 : 0;
        // 整个 feed 都停更时（聚合脚本挂了），不要把这些客户端当成"未运行"：
        // 这种情况是数据源断了，界面上用"数据源未更新"提示，状态保持最后一次的值。
        const feedStale = feedAge >= 0 && feedAge >= cfg.staleMin;
        const stale = !found || (!feedStale && cfg.staleMin > 0 && updatedAt > 0
            && minutesSince(updatedAt, nowMs) >= cfg.staleMin);
        let status = found ? normalizeStatus(found.status, stale) : "offline";

        // 多任务：优先用源里的任务数组，每个任务独立状态与计时
        const tasks = [];
        const rawTasks = found && Array.isArray(found.tasks) ? found.tasks : [];
        for (const t of rawTasks) {
            if (!t || typeof t !== "object") continue;
            const title = clip(String(t.title || t.detail || ""), 44);
            if (!title) continue;
            tasks.push({
                title: title,
                status: normalizeStatus(t.status, stale),
                detail: clip(String(t.detail || ""), 64),
                startedAt: Number(t.started_at) || 0
            });
        }
        if (!tasks.length && status !== "idle" && status !== "offline" && cfg.showTask) {
            const title = clip(String(found.task || found.detail || ""), 44);
            if (title) tasks.push({ title: title, status: status, detail: "", startedAt: Number(found.started_at) || 0 });
        }

        // 只有"日志里没有任何证据"的状态（会话库兜底出来的 working）才允许按静默降级；
        // 日志显示工具还在跑（长命令不输出也算）时一律保持执行中，不按时间猜
        const evidence = found ? String(found.evidence || "log") : "log";
        const lastActive = found ? Number(found.last_active_at) || 0 : 0;
        // 等待确认是"等用户动手"，日志静默是这个状态本来的样子，绝不能按静默降级成空闲
        const waiting = status === "awaiting" || tasks.some(t => t.status === "awaiting");
        const quiet = evidence !== "log" && lastActive > 0 && (nowMs - lastActive) > cfg.quietSec * 1000;
        if (quiet && !waiting && status !== "idle" && status !== "offline") {
            status = "idle";
            tasks.length = 0;
        }

        rows.push({
            id: meta.id,
            name: meta.name,
            status: status,
            task: found && cfg.showTask ? clip(String(found.task || found.detail || ""), 60) : "",
            detail: found ? clip(String(found.detail || ""), 30) : "",
            startedAt: found ? Number(found.started_at) || 0 : 0,
            updatedAt: updatedAt,
            progress: found ? Math.max(0, Math.min(100, Number(found.progress) || 0)) : 0,
            queue: found ? Number(found.queue) || 0 : 0,
            tasks: tasks,
            active: status !== "idle" && status !== "offline"
        });
    }

    const active = rows.filter(r => r.active);
    const taskCount = rows.reduce((sum, r) => sum + r.tasks.filter(t => t.status !== "idle").length, 0);
    // 并入的短信验证码（由 ai_island_feed.py 从本机通知里聚合进来，没有则忽略）
    const sms = payload && payload.sms && payload.sms.code ? payload.sms : null;
    return { rows, active, feedAge, note: note, offset, taskCount, sms };
}

function countRows(rows) {
    const c = { run: 0, wait: 0, err: 0, idle: 0, off: 0 };
    for (const r of rows) {
        if (r.status === "error") c.err += 1;
        else if (r.status === "awaiting") c.wait += 1;
        else if (r.status === "idle") c.idle += 1;
        else if (r.status === "offline") c.off += 1;
        else c.run += 1;
    }
    return c;
}

function describe(rows, short) {
    const c = countRows(rows);
    const parts = [];
    if (c.run) parts.push(short ? c.run + " 在跑" : c.run + " 个在跑");
    if (c.wait) parts.push(short ? c.wait + " 待确认" : c.wait + " 个等待确认");
    if (c.err) parts.push(short ? c.err + " 出错" : c.err + " 个出错");
    if (!parts.length) return rows.length && c.off === rows.length ? "全部未运行" : "全部空闲";
    if (!short && c.idle) parts.push(c.idle + " 个空闲");
    return parts.join(" · ");
}

function overallState(info) {
    if (info.note) return "offline";
    if (info.rows.some(r => r.status === "error")) return "error";
    if (info.active.length) return "running";
    if (info.rows.length && info.rows.every(r => r.status === "offline")) return "offline";
    return "idle";
}

function buildStatus(info, cfg, nowMs) {
    const active = info.active;
    const top = active.length ? active.slice().sort((a, b) => STATUS[b.status].rank - STATUS[a.status].rank)[0] : null;
    const status = {
        state: overallState(info),
        label: clip(info.note || describe(info.rows, false), 39),
        summary: top
            ? clip(top.name + " " + STATUS[top.status].label + (top.detail ? " · " + top.detail : ""), 119)
            : info.note || "当前没有在跑任务的客户端",
        metrics: [],
        actions: [
            { id: "reload", label: "刷新" },
            { id: "deploy", label: "部署" },
            { id: "copy_prompt", label: "复制", copy: DEPLOY_PROMPT }
        ]
    };
    for (const r of info.rows) {
        const meta = STATUS[r.status];
        const extra = r.tasks.length > 1 ? " · " + r.tasks.length + " 任务" : "";
        status.metrics.push({
            label: r.name,
            value: clip(r.status === "idle" || r.status === "offline"
                ? meta.label
                : meta.label + (r.startedAt ? " " + minutesSince(r.startedAt, nowMs) + " 分" : "") + extra, 32)
        });
    }
    // 短信验证码并到卡片最前：有实时码时在摘要里点出来
    if (info.sms && info.sms.code) {
        const remain = smsRemain(info.sms, nowMs);
        status.metrics.unshift({
            label: "验证码" + (info.sms.brand ? "·" + clip(info.sms.brand, 8) : ""),
            value: clip(info.sms.code + " · " + remain, 32)
        });
        if (remain !== "已过期") {
            status.summary = clip("验证码 " + info.sms.code + "（" + remain + " 有效）" +
                (top ? " · " + top.name + " " + STATUS[top.status].label : ""), 119);
        }
    }
    return status;
}

function drawHeader(nodes, row, y) {
    const meta = STATUS[row.status];
    const dim = row.status === "offline";
    nodes.push({ image: ICONS[row.id], rect: [INSET, y + 7, ICON_SIZE, ICON_SIZE], fit: "contain", opacity: dim ? 0.42 : 1 });
    nodes.push({
        text: row.name,
        at: [TEXT_X, y + 26],
        size: 13,
        weight: 700,
        fill: dim ? "$dim" : "$text",
        max_width: 180
    });
    nodes.push({
        text: meta.label,
        at: [RIGHT_X, y + 26],
        size: 10,
        align: "right",
        weight: 700,
        fill: dim ? "$dim" : meta.color
    });
}

function drawTask(nodes, task, y, nowMs) {
    const done = task.status === "idle" || task.status === "offline";
    const color = done ? DONE.color : STATUS[task.status].color;
    nodes.push({ circle: [TEXT_X + 5, y + 15, 2.8], fill: color, opacity: done ? 0.55 : 1 });
    nodes.push({
        text: task.title,
        at: [TEXT_X + 14, y + 19],
        size: 10.5,
        fill: done ? "$dim" : "$muted",
        max_width: 238
    });
    if (task.detail) {
        // 第二行：完整命令（蓝点下面这行才是"在跑什么"）
        nodes.push({
            text: task.detail,
            at: [TEXT_X + 14, y + 36],
            size: 9.5,
            fill: "$dim",
            max_width: RIGHT_X - (TEXT_X + 14)
        });
    }
    const right = done
        ? (task.status === "offline" ? "" : DONE.label)
        : task.startedAt ? minutesSince(task.startedAt, nowMs) + " 分" : "";
    if (right) {
        nodes.push({ text: right, at: [RIGHT_X, y + 19], size: 9.5, align: "right", fill: "$dim" });
    }
}

function buildPage(info, cfg, nowMs) {
    const nodes = [];
    let y = 6;
    let hidden = 0;

    info.rows.forEach((row, i) => {
        if (y + HEADER_H + 24 > MAX_H) {
            hidden += row.tasks.length + 1;
            return;
        }
        if (i > 0) {
            nodes.push({ line: [TEXT_X, y + 5, RIGHT_X, y + 5], stroke: "$track", width: 1 });
            y += 10;
        }
        drawHeader(nodes, row, y);
        y += HEADER_H;

        const list = row.tasks.slice(0, MAX_PER_CLIENT);
        let shown = 0;
        for (const task of list) {
            const taskH = task.detail ? TASK_H_CMD : TASK_H;
            if (y + taskH + 24 > MAX_H) break;
            drawTask(nodes, task, y, nowMs);
            y += taskH;
            shown += 1;
        }
        // 只统计没露出来的"还在跑"的任务，已完成的收起不提示
        hidden += row.tasks.slice(shown).filter(t => t.status !== "idle").length;
    });

    const height = Math.min(MAX_H, y + 24);
    nodes.push({ line: [INSET, height - 22, RIGHT_X, height - 22], stroke: "$track", width: 1 });
    const feedStale = info.feedAge >= cfg.staleMin;
    const stamp = (info.feedAge < 0
        ? (info.note || "数据源未连接")
        : info.feedAge <= 1 ? "刚刚更新" : info.feedAge + " 分钟前更新")
        + (feedStale ? " · 数据源未更新" : "")
        + (hidden > 0 ? " · 另有 " + hidden + " 个任务" : "");
    nodes.push({ text: stamp, at: [INSET, height - 9], size: 9, fill: "$dim" });
    nodes.push({
        text: "部署",
        at: [RIGHT_X - 42, height - 9],
        size: 9.5,
        align: "right",
        weight: 600,
        fill: "$muted",
        hit: { action: "deploy" },
        hover: { fill: "$text", hint: "查看部署提示词" }
    });
    nodes.push({
        text: "刷新",
        at: [RIGHT_X, height - 9],
        size: 9.5,
        align: "right",
        weight: 600,
        fill: "$accent",
        hit: { action: "reload" },
        hover: { fill: "$text", hint: "立即重新读取状态" }
    });
    return { height: height, nodes: nodes };
}

// 首次使用 / 未连接 / 手动点「部署」时显示：复制 AI 提示词 → 交给电脑上的 Agent 部署脚本 → 授权本机地址
function buildDeployPage(info, canBack) {
    const nodes = [];
    const H = 290;
    const first = info.note === "尚未授权本机地址";

    nodes.push({
        text: first ? "首次使用：部署本机数据服务" : "部署本机数据服务",
        at: [INSET, 26], size: 13.5, weight: 700, fill: "$text", max_width: RIGHT_X - INSET
    });
    const sub = info.note === "尚未授权本机地址"
        ? "复制下面的提示词交给电脑上的 AI Agent，它会自动部署脚本"
        : info.note === "本机服务未启动或未授权"
            ? "本机服务未启动：重新复制提示词部署，或检查服务状态"
            : "复制提示词 → 粘贴给电脑上的 AI Agent → 自动部署脚本";
    nodes.push({ text: sub, at: [INSET, 45], size: 9.5, fill: "$muted", max_width: RIGHT_X - INSET });

    // ① 复制 AI 提示词
    nodes.push({ text: "① 复制 AI 提示词", at: [INSET, 76], size: 10.5, weight: 700, fill: "$text" });
    nodes.push({
        text: "粘贴给电脑上的 CodeBuddy / WorkBuddy / Trae 等 Agent，全程自动部署",
        at: [INSET, 92], size: 9, fill: "$muted", max_width: RIGHT_X - INSET
    });
    nodes.push({
        rect: [INSET, 102, 132, 30], r: 7, fill: "$card", stroke: "$accent", width: 1,
        hit: { copy: DEPLOY_PROMPT },
        hover: { fill: "$track", hint: "点击复制完整提示词" }
    });
    nodes.push({
        text: "复制 AI 提示词", at: [INSET + 66, 121], size: 10.5, align: "center", weight: 700, fill: "$accent"
    });
    nodes.push({
        text: "含部署步骤与排查，需电脑上有 Python 3",
        at: [INSET + 142, 121], size: 8.5, fill: "$dim", max_width: RIGHT_X - (INSET + 142)
    });

    // ② 授权本机地址
    nodes.push({ text: "② 授权本机地址", at: [INSET, 160], size: 10.5, weight: 700, fill: "$text" });
    nodes.push({
        text: "Agent 部署完成后，在「授权数据源」选择「本机地址」并确认",
        at: [INSET, 176], size: 9, fill: "$muted", max_width: RIGHT_X - INSET
    });
    nodes.push({
        rect: [INSET, 186, 96, 26], r: 6, fill: "$card", stroke: "$track", width: 1,
        hit: { copy: FEED_URL },
        hover: { fill: "$track", hint: "点击复制本机地址" }
    });
    nodes.push({
        text: "复制本机地址", at: [INSET + 48, 203], size: 9.5, align: "center", weight: 600, fill: "$text"
    });
    nodes.push({
        text: FEED_URL, at: [INSET + 104, 203], size: 9, fill: "$accent", max_width: RIGHT_X - (INSET + 104)
    });

    // ③ 刷新查看
    nodes.push({ text: "③ 回到这里点「刷新」", at: [INSET, 236], size: 10.5, weight: 700, fill: "$text" });
    nodes.push({
        text: "即可看到各客户端的实时进度（可见时最快 5 秒刷新）",
        at: [INSET, 252], size: 9, fill: "$muted", max_width: RIGHT_X - INSET
    });

    nodes.push({ line: [INSET, H - 24, RIGHT_X, H - 24], stroke: "$track", width: 1 });
    nodes.push({
        text: "脚本只读本机日志，仅监听 127.0.0.1",
        at: [INSET, H - 9], size: 8.5, fill: "$dim"
    });
    nodes.push({
        text: canBack ? "返回" : "刷新",
        at: [RIGHT_X, H - 9], size: 9.5, align: "right", weight: 600, fill: "$accent",
        hit: { action: canBack ? "back" : "reload" },
        hover: { fill: "$text", hint: canBack ? "回到进度列表" : "重新读取状态" }
    });
    return { height: H, nodes: nodes };
}

function shortNote(note) {
    if (note === "尚未授权本机地址") return "未授权地址";
    if (note === "本机服务未启动或未授权") return "服务未启动";
    if (note === "数据格式有误") return "数据异常";
    return clip(note, 12);
}

function buildPinned(info, cfg, nowMs, input) {
    if (info.note) {
        const nodes = [
            { text: shortNote(info.note), at: [2, 15], size: 10.5, fill: "$muted", weight: 600, max_width: 84 },
            { text: "复制部署提示词", at: [154, 15], size: 9, align: "right", fill: "$accent", weight: 600 }
        ];
        const card = { width: 156, fit_width: true, nodes: nodes };
        if (input && input.supports_pinned_primary === true) {
            card.primary = { action: "copy_prompt", label: "复制" };
        }
        return { canvas: [card] };
    }
    if (!info.rows.length) return null;
    if (cfg.hideIdle && !info.active.length) return null;

    const active = info.active;
    const top = active.length
        ? active.slice().sort((a, b) => STATUS[b.status].rank - STATUS[a.status].rank)[0]
        : info.rows[0];
    const countText = describe(info.rows, true) + (info.taskCount > active.length ? " · " + info.taskCount + " 任务" : "");

    // 汇总：当前最要紧的客户端图标 + 计数
    const summary = {
        width: 148,
        fit_width: true,
        nodes: [
            { image: ICONS[top.id], rect: [2, 3.5, 15, 15], fit: "contain" },
            { text: countText, at: [21, 15], size: 10.5, fill: "$text", weight: 600, max_width: 124 }
        ]
    };

    // 单个客户端：图标 + 一行文字。跑命令时直接显示命令，其余显示"名称 · 状态 ×N"
    const detailFor = row => {
        const meta = STATUS[row.status];
        const dim = row.status === "offline";
        const live = row.tasks.filter(t => t.status !== "idle").length;
        const many = live > 1 ? " ×" + live : "";
        const isCmd = !!row.detail && row.detail.indexOf("$ ") === 0;
        const body = clip((isCmd ? "执行命令" : meta.label) + many, 26);
        return {
            width: 156,
            fit_width: true,
            nodes: [
                { image: ICONS[row.id], rect: [2, 3.5, 15, 15], fit: "contain", opacity: dim ? 0.45 : 1 },
                {
                    text: body,
                    at: [21, 15],
                    size: 10,
                    fill: dim ? "$dim" : meta.color,
                    weight: 600,
                    max_width: 132
                }
            ]
        };
    };

    let list;
    if (cfg.style === "summary") {
        list = [summary];
    } else if (cfg.style === "all") {
        list = [summary].concat(info.rows.map(detailFor));
    } else if (!active.length) {
        list = [summary];
    } else if (active.length === 1) {
        list = [detailFor(active[0])];
    } else {
        list = [summary].concat(active.map(detailFor));
    }
    while (list.length > 4) list.pop();
    // 并入的短信验证码：有实时（未过期）验证码时，常驻卡只显示验证码，保证一眼可见；
    // 过期后恢复正常 AI 卡显示
    if (info.sms && info.sms.code) {
        const remain = smsRemain(info.sms, nowMs);
        const live = remain !== "已过期";
        const smsSlide = {
            width: 156,
            fit_width: true,
            nodes: [
                { text: "验证码", at: [2, 15], size: 9.5, fill: live ? "#12B76A" : "$muted", weight: 700, max_width: 40 },
                { text: info.sms.code, at: [44, 15], size: 14, fill: live ? "$text" : "$dim", weight: 700, max_width: 66 },
                { text: remain, at: [154, 15], size: 9, align: "right", fill: live ? "#12B76A" : "$dim", weight: 600, max_width: 42 }
            ]
        };
        if (live) {
            return { canvas: [smsSlide] };      // 有实时码：只显示验证码，常驻可见
        }
        list.unshift(smsSlide);                  // 过期码：作为可翻到的历史卡
        while (list.length > 4) list.pop();
    }
    return { canvas: list };
}

function uiOf(input) {
    const st = input && input.storage ? input.storage : null;
    return st && st.ui && typeof st.ui === "object" ? st.ui : {};
}

function build(input, uiOverride) {
    const nowMs = input && typeof input.now === "number" ? input.now : Date.now();
    const cfg = settingsOf(input && input.settings);
    const info = readFeed(input, cfg, nowMs);
    const ui = uiOverride || uiOf(input);
    const showDeploy = !!info.note || ui.deploy === true;

    const snapshot = {
        updated_at: Math.floor(nowMs / 1000),
        clients: info.rows.map(r => ({
            id: r.id,
            name: r.name,
            status: r.status,
            task: r.task,
            detail: r.detail,
            started_at: r.startedAt,
            updated_at: r.updatedAt,
            progress: r.progress,
            queue: r.queue,
            tasks: r.tasks.map(t => ({
                title: t.title,
                status: t.status,
                detail: t.detail,
                started_at: t.startedAt
            }))
        }))
    };

    const status = buildStatus(info, cfg, nowMs);
    const canvas = showDeploy
        ? buildDeployPage(info, ui.deploy === true && !info.note)
        : buildPage(info, cfg, nowMs);
    const pinned = buildPinned(info, cfg, nowMs, input);
    // 签名只比较"看得见的内容"：copy 文本（部署提示词）固定不变，不参与比较，避免 storage 过大
    const sig = JSON.stringify([status, canvas, pinned], (k, v) => (k === "copy" ? undefined : v));

    // 内容没变就把上次的 storage 原样退回，避免宿主频繁重写整条插件记录（含封面 PNG）。
    const prev = (input && input.storage) || null;
    let storage = prev;
    const uiSame = JSON.stringify(uiOf(input)) === JSON.stringify(ui);
    if (!prev || prev.sig !== sig || !prev.snap || !uiSame) {
        const dbg = (prev && prev.dbg ? prev.dbg.slice(-18) : []).concat(Math.floor(nowMs / 1000));
        storage = { snap: snapshot, dbg: dbg, sig: sig, at: Math.floor(nowMs / 1000), ui: ui };
    }

    return {
        status: status,
        canvas: canvas,
        pinned: pinned,
        storage: storage
    };
}

function refresh(input) {
    return build(input, null);
}

function action(input) {
    const id = input && input.action && input.action.id;
    const ui = {};
    const prevUi = uiOf(input);
    if (prevUi.deploy === true) ui.deploy = true;
    if (id === "deploy") ui.deploy = true;
    else if (id === "back") ui.deploy = false;
    return build(input, ui);
}

function event(input) {
    return refresh(input);
}
