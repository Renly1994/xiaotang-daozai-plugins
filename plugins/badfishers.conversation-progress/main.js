// 对话进度 · 独立状态页 + 岛上常驻位
// 读取 WorkBuddy 的对话数据，渲染成岛仔的独立状态页，并在岛上常驻位只显示已消耗和进度。
// 支持两种数据源：
//   1) 中转快照 daozai-progress.json（含 used/size/thinking，由本机小脚本生成）
//   2) 原始用量文件 conversationContextUsage.json（只有用量，没有思考）
// refresh 每次从头执行，跨次需要记住的数据全部放在返回的 storage。

var NAME_MAX = 6;
var TREND_MAX = 24;
var JUST_DONE_MS = 300000;
var MINUTE_MS = 60000;
var HOUR_MS = 3600000;
var DAY_MS = 86400000;
var THINKING_MAX = 30;
var THINKING_SCAN = 1600;

// usage 文件里的分类键 → 展示名
var CATEGORIES = [
    { key: "conversation", label: "对话内容" },
    { key: "tools", label: "工具定义" },
    { key: "systemPrompt", label: "系统提示" },
    { key: "skills", label: "技能" },
    { key: "mcp", label: "MCP" }
];

function parseDay(value) {
    if (typeof value !== "string") return NaN;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!m) return NaN;
    var y = Number(m[1]);
    var mo = Number(m[2]);
    var d = Number(m[3]);
    var ms = Date.UTC(y, mo - 1, d);
    var check = new Date(ms);
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
        return NaN;
    }
    return ms;
}

function toInt(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? Math.round(n) : fallback;
}

// 14.4 万 / 30 万 / 980
function compact(value) {
    var n = Number(value);
    if (!isFinite(n)) return "-";
    var abs = Math.abs(n);
    if (abs >= 100000000) return trimZero((n / 100000000).toFixed(1)) + " 亿";
    if (abs >= 10000) return trimZero((n / 10000).toFixed(1)) + " 万";
    if (abs >= 1000) return trimZero((n / 1000).toFixed(1)) + "k";
    return String(Math.round(n));
}

function trimZero(text) {
    return text.replace(/\.0$/, "");
}

// 136,678
function grouped(value) {
    var n = Math.round(Number(value));
    if (!isFinite(n)) return "-";
    var s = String(Math.abs(n));
    var out = "";
    for (var i = 0; i < s.length; i++) {
        if (i > 0 && (s.length - i) % 3 === 0) out += ",";
        out += s.charAt(i);
    }
    return (n < 0 ? "-" : "") + out;
}

function relativeText(idleMs) {
    if (idleMs < MINUTE_MS) return "刚刚";
    var minutes = Math.floor(idleMs / MINUTE_MS);
    if (minutes < 60) return minutes + " 分钟前";
    var hours = Math.floor(idleMs / HOUR_MS);
    if (hours < 24) return hours + " 小时前";
    var days = Math.floor(idleMs / DAY_MS);
    if (days < 7) return days + " 天前";
    return "";
}

// 思考原文是模型的内部推理，夹着英文、代码和半句话，不能整段丢进页面。
// 这里按句切开，只挑最后一句读得通的中文，再截到一行能放下的长度。
function splitSentences(text) {
    var out = [];
    var buf = "";
    for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (ch === "\n" || ch === "\r") {
            if (buf.trim()) out.push(buf);
            buf = "";
            continue;
        }
        buf += ch;
        if ("。！？!?；;".indexOf(ch) >= 0) {
            out.push(buf);
            buf = "";
            continue;
        }
        if (ch === "." && (i + 1 >= text.length || text.charAt(i + 1) === " ")) {
            out.push(buf);
            buf = "";
        }
    }
    if (buf.trim()) out.push(buf);
    return out;
}

function cleanSentence(text) {
    return String(text)
        .replace(/[`*_#>]/g, "")
        .replace(/^\s*(?:\d+[.、)]|[-–—•·])\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
}

// 中文句子优先：读得懂、也不会占满一行。
function chineseSentence(sentence) {
    if (!sentence || sentence.length < 6) return false;
    var cjk = 0;
    var latin = 0;
    for (var i = 0; i < sentence.length; i++) {
        var code = sentence.charCodeAt(i);
        if (code >= 0x4e00 && code <= 0x9fff) cjk++;
        else if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) latin++;
    }
    if (cjk < 6) return false;
    if (latin > cjk * 0.6) return false;
    if (CODE_HINT.test(sentence)) return false;
    return true;
}

// 没有中文时的兜底：英文也认，但同样要像一句话，不能是代码。
function readableSentence(sentence) {
    if (!sentence || sentence.length < 24) return false;
    if (CODE_HINT.test(sentence)) return false;
    if (!/[A-Za-z]/.test(sentence)) return false;
    return true;
}

var CODE_HINT = /[{}<>\\|`]|=>|https?:\/\/|\.js\b|\.json\b|\bvar\b|\bfunction\b|\bconst\b/;

// 超长时尽量在标点或空格处收尾，别把词砍断。
function clipLine(text, max) {
    if (text.length <= max) return text;
    for (var i = max; i >= Math.floor(max * 0.6); i--) {
        if ("，、,：:".indexOf(text.charAt(i - 1)) >= 0) return text.slice(0, i - 1) + "…";
        if (text.charAt(i - 1) === " ") return text.slice(0, i - 1) + " …";
    }
    return text.slice(0, max - 1) + "…";
}

function thinkingLine(text) {
    var flat = String(text || "").replace(/\s+/g, " ").trim();
    if (!flat) return null;
    var tail = flat.length > THINKING_SCAN ? flat.slice(flat.length - THINKING_SCAN) : flat;
    var list = splitSentences(tail);
    var fallback = "";
    for (var i = list.length - 1; i >= 0; i--) {
        var sentence = cleanSentence(list[i]);
        if (chineseSentence(sentence)) return { text: clipLine(sentence, THINKING_MAX), zh: true };
        if (!fallback && readableSentence(sentence)) fallback = sentence;
    }
    if (fallback) return { text: clipLine(fallback, THINKING_MAX + 6), zh: false };
    return null;
}

// 原始用量文件是 {会话ID: {used, size, updatedAt, ...}}，取 updatedAt 最大的一项。
function pickLatest(usage) {
    var best = null;
    var bestId = null;
    for (var id in usage) {
        if (!Object.prototype.hasOwnProperty.call(usage, id)) continue;
        var item = usage[id];
        if (!item || typeof item !== "object") continue;
        var updated = Number(item.updatedAt);
        if (!isFinite(updated)) continue;
        if (!best || updated > best.updatedAt) {
            best = item;
            bestId = id;
        }
    }
    return best ? { id: bestId, info: best } : null;
}

function readMemory(prev, today) {
    var trend = [];
    if (Array.isArray(prev.trend)) {
        for (var i = 0; i < prev.trend.length; i++) {
            var v = Number(prev.trend[i]);
            if (isFinite(v)) trend.push(Math.round(v));
        }
        trend = trend.slice(-TREND_MAX);
    }
    return {
        firstSeen: typeof prev.firstSeen === "string" ? prev.firstSeen : (today || null),
        lastSeen: typeof prev.lastSeen === "string" ? prev.lastSeen : null,
        daysRecorded: toInt(prev.daysRecorded, 0),
        lastSessionId: typeof prev.lastSessionId === "string" ? prev.lastSessionId : "",
        lastUpdatedAt: toInt(prev.lastUpdatedAt, 0),
        lastPct: toInt(prev.lastPct, 0),
        bestPct: toInt(prev.bestPct, 0),
        switches: toInt(prev.switches, 0),
        trend: trend
    };
}

// 读不到数据时也保持同一套页面结构：状态 + 说明 + 两个历史指标。
function failStatus(memory, state, label, note) {
    return {
        status: {
            state: state,
            label: label,
            note: note,
            metrics: [
                { label: "累计记录", value: memory.daysRecorded + " 天" },
                { label: "历史最高", value: memory.bestPct + "%" }
            ]
        },
        storage: memory
    };
}

function categoryItems(category, totalSize) {
    var items = [];
    if (!category || typeof category !== "object") return items;
    for (var i = 0; i < CATEGORIES.length; i++) {
        var conf = CATEGORIES[i];
        var value = Number(category[conf.key]);
        if (!isFinite(value) || value <= 0) continue;
        var pct = totalSize > 0 ? Math.round((value / totalSize) * 100) : 0;
        items.push({
            label: conf.label,
            detail: grouped(value) + " · " + pct + "%",
            state: "idle",
            sortKey: value
        });
    }
    items.sort(function (a, b) {
        return b.sortKey - a.sortKey;
    });
    for (var j = 0; j < items.length; j++) delete items[j].sortKey;
    return items.slice(0, 3);
}

function refresh(input) {
    var data = input || {};
    var settings = data.settings || {};
    var today = typeof data.today === "string" ? data.today : "";
    var source = data.source || null;
    var prev = data.storage || {};

    var name = String(settings.name || "").trim().slice(0, NAME_MAX) || "我";
    var now = Number(data.now);
    if (!isFinite(now)) now = Date.now();

    var memory = readMemory(prev, today);

    if (today && prev.lastSeen !== today) {
        memory.daysRecorded += 1;
        memory.lastSeen = today;
    }

    if (!source || source.status === "unconfigured") {
        return failStatus(
            memory,
            "paused",
            "等待授权数据源",
            "在「已安装 → 对话进度」授权 daozai-progress.json"
        );
    }
    if (source.status !== "ready") {
        return failStatus(
            memory,
            "offline",
            "数据源暂不可用",
            "中转脚本没在跑，启动 daozai-bridge 后自动恢复"
        );
    }

    var text = typeof source.text === "string" ? source.text : "";
    if (!text.trim()) {
        return failStatus(
            memory,
            "error",
            "数据文件是空的",
            "中转脚本写入第一份快照后会自动恢复"
        );
    }

    var usage;
    try {
        usage = JSON.parse(text);
    } catch (e) {
        return failStatus(
            memory,
            "error",
            "数据文件格式不对",
            "确认授权的是 daozai-progress.json"
        );
    }
    if (!usage || typeof usage !== "object") {
        return failStatus(
            memory,
            "error",
            "数据文件格式不对",
            "确认授权的是 WorkBuddy 的对话数据文件"
        );
    }

    var used;
    var size;
    var updatedAt;
    var hasCompleted;
    var thinking = "";
    var category = null;
    var sessionId = "";
    var snapshot = typeof usage.used === "number" || typeof usage.size === "number";

    if (snapshot) {
        used = Number(usage.used);
        size = Number(usage.size);
        updatedAt = Number(usage.updatedAt);
        hasCompleted = usage.hasCompletedLlmCall !== false;
        thinking = typeof usage.thinking === "string" ? usage.thinking : "";
        category = usage.categories || null;
        sessionId = typeof usage.sessionId === "string" ? usage.sessionId : "snapshot";
    } else {
        var picked = pickLatest(usage);
        if (!picked) {
            return failStatus(
                memory,
                "idle",
                "还没有对话记录",
                "还没有对话记录，发一条消息后开始统计"
            );
        }
        used = Number(picked.info.used);
        size = Number(picked.info.size);
        updatedAt = Number(picked.info.updatedAt);
        hasCompleted = picked.info.hasCompletedLlmCall !== false;
        category = picked.info.usageByCategory || null;
        sessionId = picked.id;
    }

    if (!isFinite(used) || !isFinite(size) || size <= 0) {
        return failStatus(
            memory,
            "error",
            "用量数据不完整",
            "用量数据缺字段，等下一份快照"
        );
    }
    if (!isFinite(updatedAt)) updatedAt = now;

    var pct = Math.round((used / size) * 100);
    if (pct < 0) pct = 0;
    if (pct > 100) pct = 100;

    var idleMs = now - updatedAt;
    if (idleMs < 0) idleMs = 0;
    var remain = size - used;
    if (remain < 0) remain = 0;

    // 记忆：会话切换、最高进度、每日记录数、走势
    if (sessionId !== memory.lastSessionId) {
        if (memory.lastSessionId) memory.switches += 1;
        memory.lastSessionId = sessionId;
    }
    if (pct > memory.bestPct) memory.bestPct = pct;
    memory.lastPct = pct;
    memory.lastUpdatedAt = updatedAt;
    if (!memory.trend.length || memory.trend[memory.trend.length - 1] !== pct) {
        memory.trend.push(pct);
        if (memory.trend.length > TREND_MAX) memory.trend = memory.trend.slice(-TREND_MAX);
    }

    var rel = relativeText(idleMs);
    var state;
    var phase;
    if (!hasCompleted) {
        state = "running";
        phase = "对话进行中";
    } else if (idleMs < JUST_DONE_MS) {
        state = "succeeded";
        phase = "刚完成一轮";
    } else if (idleMs < HOUR_MS) {
        state = "idle";
        phase = rel ? "空闲 " + rel : "刚完成一轮";
    } else {
        state = "idle";
        phase = "上一轮已完成";
    }

    var startMs = parseDay(settings.started);
    var todayMs = parseDay(today);
    var dayN = (!isNaN(startMs) && !isNaN(todayMs)) ? Math.floor((todayMs - startMs) / DAY_MS) + 1 : 0;
    var label = name + " · " + phase;
    if (dayN >= 2 && dayN <= 999) label = name + " · 第 " + dayN + " 天 · " + phase;

    // 正文只放一句人话。进行中英文也照实显示；已经停下来时只留中文，免得留一段英文碎句。
    var note = "";
    var line = thinkingLine(thinking);
    if (line && (!hasCompleted || line.zh)) {
        note = "思考 · " + line.text;
    } else if (!hasCompleted) {
        note = "正在处理下一步…";
    } else if (!snapshot) {
        note = "只读到用量，授权中转快照后可显示思考";
    }

    var metrics = [
        { label: "已用 / 上限", value: compact(used) + " / " + compact(size) },
        { label: "剩余", value: compact(remain) + " tokens" },
        { label: "历史最高", value: memory.bestPct + "%" },
        { label: "累计记录", value: memory.daysRecorded + " 天" }
    ];

    var status = {
        state: state,
        label: label,
        progress_pct: pct,
        metrics: metrics,
        items: categoryItems(category, size),
        observed_at: Math.round(updatedAt / 1000)
    };
    if (note) status.note = note;
    if (pct >= 90) {
        status.alert = "上下文接近上限，建议开一个新对话";
    }
    if (memory.trend.length >= 2) {
        status.series = memory.trend.slice(-TREND_MAX);
        status.series_label = "进度走势";
    }

    // 岛上常驻位：只显示进度和已消耗
    var pinned = {
        text: "对话 " + pct + "%",
        value: "已用 " + compact(used),
        icon: "chart"
    };

    return { status: status, pinned: pinned, storage: memory };
}
