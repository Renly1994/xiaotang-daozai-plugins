/**
 * 咖啡因时钟 · 岛仔插件入口
 *
 * 纯离线脚本：记录每一杯含咖啡因饮品，按半衰期估算此刻体内残留、
 * 目标入睡时的预计残留与降到个人参考目标的时间；所有数值仅为估算。
 * 数据全部保存在返回的 storage。无网络、无本机接口、无额外权限。
 */

const HOUR = 3600;
const DAY = 86400;
const MAX_DRINKS = 32;
const KEEP_SECONDS = 48 * HOUR;
const FEEDBACK_TTL = 40;
const CLEAR_UNDO_TTL = 15 * 60;
const HALF_LIFE_MIN = 2;
const HALF_LIFE_MAX = 10;
const THRESHOLD_MIN = 10;
const THRESHOLD_MAX = 100;

const PRESETS = [
    { action: "drink_americano", name: "美式", mg: 150 },
    { action: "drink_latte", name: "拿铁", mg: 80 },
    { action: "drink_milktea", name: "奶茶", mg: 130 },
    { action: "drink_tea", name: "清茶", mg: 45 },
    { action: "drink_energy", name: "红牛", mg: 80 },
    { action: "drink_cola", name: "可乐", mg: 35 }
];

const PRESET_BY_ACTION = PRESETS.reduce((map, item) => {
    map[item.action] = item;
    return map;
}, {});

const COLORS = {
    accent: "#B86A2E",
    accentSoft: "#B86A2E1F",
    accentLine: "#B86A2E33",
    tile: "#B86A2E12",
    tileStroke: "#B86A2E30",
    tileHover: "#B86A2E26",
    field: "#B86A2E0F",
    fieldStroke: "#B86A2E45",
    inputBg: "#120D0A",
    inputBorder: "#C97F42",
    inputButton: "#B86A2E",
    inputButtonText: "#FFF8EE",
    ok: "#1F7A4D",
    warn: "#B45309",
    pillText: "#FFF9F2",
    errorText: "#C2410C"
};

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function nowSeconds(input) {
    const now = Number(input?.now);
    return Number.isFinite(now) && now > 0 ? Math.floor(now / 1000) : Math.floor(Date.now() / 1000);
}

function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
}

function clampInt(value, min, max, fallback) {
    return Math.round(clampNumber(value, min, max, fallback));
}

function parseJson(text) {
    if (typeof text !== "string") return null;
    try {
        const value = JSON.parse(text);
        return value && typeof value === "object" ? value : null;
    } catch {
        return null;
    }
}

function parseTime(text) {
    if (typeof text !== "string") return NaN;
    const match = text.match(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
    if (!match) return NaN;
    const [hour, minute] = text.split(":").map(Number);
    return hour * HOUR + minute * 60;
}

function offsetSeconds(input, nowSec) {
    const tz = input?.tz;
    if (tz && Number.isFinite(Number(tz.offset_minutes))) {
        return Math.round(Number(tz.offset_minutes) * 60);
    }
    return -new Date(nowSec * 1000).getTimezoneOffset() * 60;
}

function normalizeSettings(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const rawBedtime = typeof s.bedtime === "string" ? s.bedtime.trim() : "";
    const bedtimeSec = parseTime(rawBedtime);
    const bedtimeValid = Number.isFinite(bedtimeSec);
    return {
        bedtime: bedtimeValid ? rawBedtime : "23:00",
        bedtimeSec: bedtimeValid ? bedtimeSec : 23 * HOUR,
        halfLife: clampNumber(s.half_life, HALF_LIFE_MIN, HALF_LIFE_MAX, 5),
        threshold: clampInt(s.threshold, THRESHOLD_MIN, THRESHOLD_MAX, 30)
    };
}

function trimText(value, max) {
    if (typeof value !== "string") return "";
    const chars = Array.from(value.trim());
    return chars.length > max ? chars.slice(0, max).join("") : chars.join("");
}

// 反馈行空间有限：长饮品名只保留前几个字，避免超出单行宽度。
function shortName(name, max = 6) {
    const chars = Array.from(String(name || ""));
    return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : chars.join("");
}

// ---------------------------------------------------------------------------
// 私有存储：每次完整读入、规范化、完整写回
// ---------------------------------------------------------------------------

function normalizeDrink(raw, fallbackAt) {
    if (!raw || typeof raw !== "object") return null;
    const mg = clampInt(raw.mg, 1, 500, 0);
    let at = Number(raw.at);
    if (!Number.isFinite(at) || at <= 0) at = fallbackAt;
    at = Math.floor(at);
    const name = trimText(raw.name, 12) || "自定义";
    const id = trimText(typeof raw.id === "string" ? raw.id : "", 48) || `d-${at}-${mg}`;
    return { id, name, mg, at };
}

function normalizeFeedback(raw, nowSec) {
    if (!raw || typeof raw !== "object" || typeof raw.text !== "string" || !raw.text) return null;
    const at = Number(raw.at);
    if (!Number.isFinite(at) || nowSec - at > FEEDBACK_TTL || at - nowSec > 5) return null;
    return {
        kind: raw.kind === "error" ? "error" : "ok",
        text: String(raw.text).slice(0, 60),
        at: Math.floor(at)
    };
}

function normalizeBackup(raw, nowSec) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.drinks)) return null;
    const at = Number(raw.at);
    if (!Number.isFinite(at) || at <= 0 || nowSec - at > CLEAR_UNDO_TTL || at - nowSec > 5) return null;
    const drinks = [];
    for (const item of raw.drinks) {
        const drink = normalizeDrink(item, nowSec);
        if (!drink) continue;
        if (nowSec - drink.at > KEEP_SECONDS) continue;
        if (drink.at > nowSec + 300) drink.at = nowSec;
        drinks.push(drink);
    }
    if (!drinks.length) return null;
    drinks.sort((a, b) => a.at - b.at);
    return { at: Math.floor(at), drinks: drinks.slice(-MAX_DRINKS) };
}

function readState(raw, nowSec) {
    const s = raw && typeof raw === "object" ? raw : {};
    const drinks = [];
    if (Array.isArray(s.drinks)) {
        for (const item of s.drinks) {
            const drink = normalizeDrink(item, nowSec);
            if (!drink) continue;
            if (nowSec - drink.at > KEEP_SECONDS) continue;
            if (drink.at > nowSec + 300) drink.at = nowSec;
            drinks.push(drink);
        }
    }
    drinks.sort((a, b) => a.at - b.at);
    const kept = drinks.slice(-MAX_DRINKS);
    return {
        drinks: kept,
        clearedBackup: normalizeBackup(s.clearedBackup, nowSec),
        feedback: normalizeFeedback(s.feedback, nowSec)
    };
}

function toStorage(state) {
    const backup = state.clearedBackup && state.clearedBackup.drinks.length
        ? {
            at: state.clearedBackup.at,
            drinks: state.clearedBackup.drinks.map(item => ({ id: item.id, name: item.name, mg: item.mg, at: item.at }))
        }
        : null;
    return {
        v: 1,
        drinks: state.drinks.map(item => ({ id: item.id, name: item.name, mg: item.mg, at: item.at })),
        clearedBackup: backup,
        feedback: state.feedback ? { kind: state.feedback.kind, text: state.feedback.text, at: state.feedback.at } : null
    };
}

// ---------------------------------------------------------------------------
// 咖啡因估算
// ---------------------------------------------------------------------------

function remainingMg(drink, atSec, halfLifeSec) {
    if (atSec <= drink.at) return drink.mg;
    return drink.mg * Math.pow(0.5, (atSec - drink.at) / halfLifeSec);
}

function totalAt(drinks, atSec, halfLifeSec) {
    let total = 0;
    for (const drink of drinks) total += remainingMg(drink, atSec, halfLifeSec);
    return total;
}

function todayIntake(drinks, nowSec, offsetSec) {
    const dayIndex = Math.floor((nowSec + offsetSec) / DAY);
    const startEpoch = dayIndex * DAY - offsetSec;
    let total = 0;
    for (const drink of drinks) {
        if (drink.at >= startEpoch && drink.at <= nowSec) total += drink.mg;
    }
    return total;
}

function bedtimeAt(nowSec, offsetSec, bedtimeSec) {
    const local = nowSec + offsetSec;
    const dayIndex = Math.floor(local / DAY);
    const wall = ((local % DAY) + DAY) % DAY;
    const targetDay = wall < bedtimeSec ? dayIndex : dayIndex + 1;
    return targetDay * DAY + bedtimeSec - offsetSec;
}

function clockText(atSec, offsetSec) {
    const wall = (((atSec + offsetSec) % DAY) + DAY) % DAY;
    const hour = Math.floor(wall / HOUR);
    const minute = Math.floor((wall % HOUR) / 60);
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function relativeDayLabel(atSec, nowSec, offsetSec) {
    const dayA = Math.floor((nowSec + offsetSec) / DAY);
    const dayB = Math.floor((atSec + offsetSec) / DAY);
    const diff = dayB - dayA;
    const clock = clockText(atSec, offsetSec);
    if (diff <= 0) return clock;
    if (diff === 1) return `明天 ${clock}`;
    return `后天 ${clock}`;
}

function safeTimeAt(drinks, nowSec, threshold, halfLifeSec) {
    if (totalAt(drinks, nowSec, halfLifeSec) <= threshold) return nowSec;
    let low = nowSec;
    let high = nowSec + 72 * HOUR;
    if (totalAt(drinks, high, halfLifeSec) > threshold) return null;
    for (let i = 0; i < 36; i++) {
        const mid = (low + high) / 2;
        if (totalAt(drinks, mid, halfLifeSec) > threshold) low = mid;
        else high = mid;
    }
    return Math.ceil(high / 60) * 60;
}

function computeModel(drinks, settings, nowSec, offsetSec) {
    const halfLifeSec = settings.halfLife * HOUR;
    const bedAt = bedtimeAt(nowSec, offsetSec, settings.bedtimeSec);
    const current = totalAt(drinks, nowSec, halfLifeSec);
    const bedMg = totalAt(drinks, bedAt, halfLifeSec);
    const todayMg = todayIntake(drinks, nowSec, offsetSec);
    const bedSafe = bedMg <= settings.threshold + 0.0001;
    let safeAt = null;
    if (current <= settings.threshold) safeAt = nowSec;
    else if (drinks.length) safeAt = safeTimeAt(drinks, nowSec, settings.threshold, halfLifeSec);
    return {
        halfLifeSec,
        bedAt,
        current,
        bedMg,
        todayMg,
        bedSafe,
        safeAt
    };
}

function counterFor(current, halfLifeSec, nowSec) {
    const perSecond = -current * Math.LN2 / halfLifeSec;
    return {
        counter: {
            start_value: Math.round(current * 100) / 100,
            per_second: perSecond,
            start_at: nowSec,
            until: nowSec + 65,
            decimals: 0
        }
    };
}

// ---------------------------------------------------------------------------
// 状态页 / 画布 / 常驻胶囊
// ---------------------------------------------------------------------------

function textNode(value, x, y, size, fill, extra = {}) {
    return { text: String(value), at: [x, y], size, fill, ...extra };
}

// 画布文本宽度粗估：用于给贴着图表的文字底片留出足够宽度。
function estimateTextWidth(value, size) {
    let width = 0;
    for (const ch of String(value)) {
        if (/[\u2E80-\u9FFF\uFF00-\uFFEF\u3000-\u303F]/.test(ch)) width += size;
        else if (ch === " ") width += size * 0.35;
        else if (/[0-9]/.test(ch)) width += size * 0.62;
        else if (/[A-Za-z]/.test(ch)) width += size * 0.62;
        else width += size * 0.45;
    }
    return width;
}

function rectNode(x, y, width, height, fill, radius = 0, extra = {}) {
    return { rect: [x, y, width, height], fill, r: radius, ...extra };
}

function circleNode(cx, cy, radius, fill, extra = {}) {
    return { circle: [cx, cy, radius], fill, ...extra };
}

function lineNode(x1, y1, x2, y2, stroke, width = 1, extra = {}) {
    return { line: [x1, y1, x2, y2], stroke, width, ...extra };
}

function statusSummary(model, settings, drinks) {
    if (!drinks.length) return "还没有记录，点一杯饮品开始估算";
    const bed = Math.round(model.bedMg);
    if (model.bedSafe) return `睡前预计约 ${bed} mg，低于你设定的参考目标 ${settings.threshold} mg`;
    const over = Math.max(1, Math.round(model.bedMg - settings.threshold));
    return `睡前预计约 ${bed} mg，高于你设定的参考目标 ${over} mg`;
}

function buildStatus(state, settings, model, nowSec, clearFields) {
    const drinks = state.drinks;
    const label = `当前咖啡因约 ${Math.round(model.current)} mg`;
    const summary = statusSummary(model, settings, drinks);
    const note = "按设定半衰期估算体内残留，仅作作息参考，不代表安全或适合入睡；饮品数值为常见参考，个体代谢差异大，不构成医疗建议。仅统计最近 48 小时、最多 32 条记录；已满 32 条时暂不新增，需先撤销或清空。点击饮品立即记录，自定义输入毫克数后按回车。";
    const fields = [
        { key: "drink_name", label: "饮品名（选填）", max: 12 },
        { key: "drink_mg", label: "咖啡因 mg", max: 6 }
    ];
    if (clearFields) {
        fields[0].value = "";
        fields[1].value = "";
    }
    return {
        state: drinks.length ? "running" : "idle",
        label,
        summary,
        metrics: [
            { label: "此刻体内", value: `${Math.round(model.current)} mg` },
            { label: "今日摄入", value: `${Math.round(model.todayMg)} mg` },
            { label: "睡前预计", value: `${Math.round(model.bedMg)} mg` },
            { label: "参考目标", value: `${settings.threshold} mg` },
            { label: "已记录", value: `${drinks.length} 杯` }
        ],
        note,
        actions: [
            { id: "add_drink", label: "记一杯" },
            { id: "undo_last", label: "撤销" },
            { id: "clear_all", label: "清空" }
        ],
        fields,
        observed_at: nowSec
    };
}

function feedbackDisplay(state, nowSec) {
    const fb = state.feedback;
    if (fb && nowSec - fb.at <= FEEDBACK_TTL) return fb;
    return null;
}

function buildChart(drinks, settings, model, nowSec, offsetSec) {
    const x0 = 20;
    const x1 = 367;
    const top = 151;
    const bottom = 196;
    const spanStart = nowSec;
    let spanEnd = nowSec + 8 * HOUR;
    const bedPlus = model.bedAt + HOUR;
    if (bedPlus > spanEnd) spanEnd = Math.min(bedPlus, nowSec + 14 * HOUR);
    if (spanEnd <= spanStart) spanEnd = spanStart + 8 * HOUR;

    const rawMax = Math.max(model.current, model.bedMg, settings.threshold);
    const yMax = Math.max(60, Math.ceil((rawMax * 1.15) / 50) * 50);
    const toY = value => bottom - clampNumber(value, 0, yMax) / yMax * (bottom - top);
    const toX = atSec => x0 + (atSec - nowSec) / (spanEnd - nowSec) * (x1 - x0);

    const samples = 28;
    const curve = [];
    for (let i = 0; i <= samples; i++) {
        const at = nowSec + (spanEnd - nowSec) * i / samples;
        curve.push([
            Math.round(toX(at) * 10) / 10,
            Math.round(toY(totalAt(drinks, at, model.halfLifeSec)) * 10) / 10
        ]);
    }

    const nodes = [];
    nodes.push({ points: curve, area: bottom, fill: COLORS.accentSoft });
    nodes.push({ points: curve, stroke: COLORS.accent, width: 2.4, cap: "round", glow: "#B86A2E33" });
    nodes.push(lineNode(x0, bottom, x1, bottom, "$track", 1));

    const thresholdY = toY(settings.threshold);
    nodes.push({ line: [x0, thresholdY, x1, thresholdY], stroke: COLORS.accent, width: 1.2, dash: [4, 4], opacity: 0.6 });
    if (model.bedAt > nowSec && model.bedAt <= spanEnd) {
        const bedX = toX(model.bedAt);
        nodes.push({ line: [bedX, top, bedX, bottom], stroke: "$text", width: 1, dash: [2, 3], opacity: 0.35 });
        nodes.push(circleNode(bedX, toY(model.bedMg), 3.2, model.bedSafe ? COLORS.ok : COLORS.warn));
    }
    // 参考目标线文字压在深色底片上，避免与曲线、入睡虚线叠在一起看不清；
    // 默认放线上方，线太靠上时改放线下方，始终贴着右端。
    const thresholdText = `参考目标 ${settings.threshold} mg`;
    const labelY = thresholdY - top < 18 ? thresholdY + 16 : thresholdY - 6;
    const chipW = Math.round(estimateTextWidth(thresholdText, 11.5)) + 14;
    nodes.push(rectNode(x1 - chipW, labelY - 12, chipW, 18, "$card", 6, { opacity: 0.86, id: "threshold-chip" }));
    nodes.push(textNode(thresholdText, x1 - 7, labelY, 11.5, "$text", {
        align: "right",
        weight: 600,
        opacity: 0.92,
        id: "threshold-label"
    }));

    nodes.push(circleNode(x0, toY(model.current), 3.4, COLORS.accent));
    nodes.push(textNode("现在", x0, bottom + 18, 11.5, "$text", { opacity: 0.62, weight: 600 }));
    nodes.push(textNode(clockText(spanEnd, offsetSec), x1, bottom + 18, 11.5, "$text", { align: "right", opacity: 0.62, weight: 600 }));
    if (model.bedAt > nowSec && model.bedAt <= spanEnd) {
        const bedX = toX(model.bedAt);
        if (bedX - x0 > 36 && x1 - bedX > 36) {
            nodes.push(textNode(clockText(model.bedAt, offsetSec), bedX, bottom + 18, 11.5, "$text", {
                align: "center",
                opacity: 0.62,
                weight: 600
            }));
        }
    }
    return nodes;
}

function buildCanvas(state, settings, model, input, nowSec, offsetSec) {
    const height = 360;
    const drinks = state.drinks;
    const nodes = [];
    const bedSafe = model.bedSafe;
    const currentSafe = model.current <= settings.threshold;

    nodes.push(rectNode(0, 0, 387, height, "$card", 24, { stroke: "$track", width: 1, id: "caffeine-card" }));
    nodes.push({
        clip: [0, 0, 387, height],
        group: [
            { circle: [332, 28, 86], fill: { radial: [[332, 28], 86], stops: [[0, "#B86A2E26"], [0.6, "#B86A2E10"], [1, "#B86A2E00"]] } },
            { circle: [42, 334, 80], fill: { radial: [[42, 334], 80], stops: [[0, "#B86A2E18"], [1, "#B86A2E00"]] } }
        ]
    });

    // 顶栏。
    nodes.push(circleNode(27, 25, 9, COLORS.accent));
    nodes.push(rectNode(22.8, 21.5, 7, 6.3, COLORS.inputButtonText, 1.6));
    nodes.push({ circle: [31.3, 24.6, 1.6], stroke: COLORS.inputButtonText, width: 1.5 });
    nodes.push(textNode("咖啡因时钟", 43, 30, 15, "$text", { weight: 800 }));

    nodes.push(rectNode(277, 11, 43, 26, COLORS.tile, 10, {
        stroke: COLORS.tileStroke,
        width: 1,
        hit: { action: "undo_last" },
        hover: { fill: COLORS.tileHover, lift: 1, hint: "撤销上一杯" },
        id: "btn-undo"
    }));
    nodes.push(textNode("撤销", 298.5, 28.3, 12, "$text", { align: "center", weight: 700, opacity: 0.85 }));
    nodes.push(rectNode(325, 11, 42, 26, COLORS.tile, 10, {
        stroke: COLORS.tileStroke,
        width: 1,
        hit: { action: "clear_all" },
        hover: { fill: COLORS.tileHover, lift: 1, hint: "清空全部记录" },
        id: "btn-clear"
    }));
    nodes.push(textNode("清空", 346, 28.3, 12, "$text", { align: "center", weight: 700, opacity: 0.85 }));

    // 主读数。
    nodes.push(textNode("此刻体内（估算）", 22, 63, 12.5, "$text", { weight: 700, opacity: 0.72 }));
    nodes.push(textNode("{caffeine}", 18, 117, 50, "$text", { weight: 800, id: "caffeine-value", roll: true }));
    const digits = String(Math.max(0, Math.round(model.current))).length;
    const unitX = 20 + digits * 29 + 6;
    nodes.push(textNode("mg", unitX, 114, 15.5, COLORS.accent, { weight: 800 }));

    const fb = feedbackDisplay(state, nowSec);
    let subline = `已记录 ${drinks.length} 杯 · 今日 ${Math.round(model.todayMg)} mg`;
    if (fb) subline = fb.text;
    nodes.push(textNode(subline, 22, 142, 12, fb && fb.kind === "error" ? COLORS.errorText : "$text", {
        weight: fb ? 700 : 600,
        opacity: fb ? 1 : 0.78,
        max_width: 174,
        id: "caffeine-subline"
    }));

    // 睡前卡片。
    nodes.push(rectNode(204, 44, 163, 102, COLORS.field, 15, {
        stroke: COLORS.accentLine,
        width: 1,
        id: "bed-card"
    }));
    nodes.push(textNode(`目标 ${settings.bedtime} 入睡`, 215, 64, 12.5, "$text", { weight: 600, opacity: 0.7 }));
    nodes.push(rectNode(214, 70, 143, 31, bedSafe ? COLORS.ok : COLORS.warn, 15.5, { id: "bed-pill" }));
    nodes.push(textNode(`睡前约 ${Math.round(model.bedMg)} mg`, 285.5, 91, 14.5, COLORS.pillText, {
        align: "center",
        weight: 800,
        id: "bed-residual"
    }));
    const bedLine = `个人参考目标 ${settings.threshold} mg`;
    nodes.push(textNode(bedLine, 215, 118, 12, "$text", { weight: 700, opacity: 0.86, max_width: 143 }));
    let advice = "此刻已低于参考目标";
    if (!currentSafe) {
        if (!model.safeAt) advice = "今夜预计难低于目标";
        else advice = `约 ${relativeDayLabel(model.safeAt, nowSec, offsetSec)} 低于目标`;
    }
    nodes.push(textNode(advice, 215, 138, 12, "$text", { weight: 700, opacity: 0.8, max_width: 143, id: "bed-advice" }));

    // 下半衰曲线。
    nodes.push(...buildChart(drinks, settings, model, nowSec, offsetSec));

    // 快捷记录区。
    nodes.push(textNode(fb ? "刚刚记录" : "快速记录", 20, 233, 12.5, "$text", { weight: 700, opacity: 0.72 }));
    nodes.push(textNode("点饮品即记 · 填下方按回车", 367, 232, 11.5, "$text", { align: "right", weight: 600, opacity: 0.62 }));

    PRESETS.forEach((item, index) => {
        const col = index % 3;
        const row = Math.floor(index / 3);
        const x = [20, 138, 256][col];
        const y = row === 0 ? 237 : 271;
        const width = 111;
        nodes.push(rectNode(x, y, width, 30, COLORS.tile, 10, {
            stroke: COLORS.tileStroke,
            width: 1,
            hit: { action: item.action },
            hover: { fill: COLORS.tileHover, lift: 1.5, hint: `记录 ${item.name} ${item.mg} mg` },
            id: `tile-${item.action}`
        }));
        nodes.push(textNode(item.name, x + 12, y + 19.7, 12.8, "$text", { weight: 700 }));
        nodes.push(textNode(`${item.mg} mg`, x + width - 11, y + 19.7, 11.3, COLORS.accent, {
            align: "right",
            weight: 700
        }));
    });

    // 自定义输入区（输入框由宿主按 canvasFields 叠加）。宿主占位文字颜色很淡，
    // 这里改用不透明深底 + 自绘高对比标签，标签放在框上方，输入时不会被覆盖。
    nodes.push(textNode("饮品名（选填）", 22, 317.5, 12.2, "$text", { weight: 700, opacity: 0.86, id: "label-name" }));
    nodes.push(textNode("咖啡因 mg", 140, 317.5, 12.2, "$text", { weight: 700, opacity: 0.86, id: "label-mg" }));
    nodes.push(rectNode(20, 322, 112, 31, COLORS.inputBg, 10, { stroke: COLORS.inputBorder, width: 1.2, id: "field-name-bg" }));
    nodes.push(rectNode(138, 322, 108, 31, COLORS.inputBg, 10, { stroke: COLORS.inputBorder, width: 1.2, id: "field-mg-bg" }));
    nodes.push(rectNode(252, 322, 115, 31, COLORS.inputButton, 10, {
        hit: { action: "add_drink" },
        hover: { fill: "#9E5521", lift: 1.5, hint: "记录自定义饮品" },
        id: "btn-add"
    }));
    nodes.push(textNode("记一杯", 309.5, 342, 13.5, COLORS.inputButtonText, { align: "center", weight: 800 }));

    return { height, binds: { caffeine: counterFor(model.current, model.halfLifeSec, nowSec) }, nodes };
}

function buildPinned(model, input, nowSec) {
    const nodes = [
        rectNode(4, 5.5, 9.5, 8.5, COLORS.accent, 2.2),
        { circle: [14.2, 10, 2.7], stroke: COLORS.accent, width: 1.5 },
        lineNode(8, 4, 8.8, 2.8, COLORS.accent, 1.2, { cap: "round" }),
        lineNode(12, 4, 12.8, 2.8, COLORS.accent, 1.2, { cap: "round" }),
        textNode("咖啡因", 24, 16.2, 11, "$text", { weight: 600, opacity: 0.72 }),
        textNode("约 {caffeine} mg", 143, 16.6, 12.5, "$text", { align: "right", weight: 800, max_width: 82, id: "pin-caffeine" })
    ];
    const pinned = {
        canvas: {
            width: 146,
            fit_width: true,
            height: 22,
            binds: { caffeine: counterFor(model.current, model.halfLifeSec, nowSec) },
            nodes
        }
    };
    if (input?.supports_pinned_primary === true) {
        pinned.primary = { view: "caffeine" };
    }
    return pinned;
}

function renderOutput(state, settings, input, nowSec, clearFields = false) {
    const offsetSec = offsetSeconds(input, nowSec);
    const model = computeModel(state.drinks, settings, nowSec, offsetSec);
    return {
        status: buildStatus(state, settings, model, nowSec, clearFields),
        canvas: buildCanvas(state, settings, model, input, nowSec, offsetSec),
        pinned: buildPinned(model, input, nowSec),
        storage: toStorage(state)
    };
}

// ---------------------------------------------------------------------------
// refresh：每次从头执行
// ---------------------------------------------------------------------------

function refresh(input) {
    const settings = normalizeSettings(input?.settings);
    const nowSec = nowSeconds(input);
    const state = readState(input?.storage, nowSec);
    return renderOutput(state, settings, input, nowSec, false);
}

// ---------------------------------------------------------------------------
// action：记录 / 预设 / 撤销 / 清空
// ---------------------------------------------------------------------------

function parseCustomMg(raw) {
    const text = String(raw ?? "").trim();
    if (!text) return null;
    const match = text.match(/^(\d{1,4})(?:\.(\d+))?\s*(?:mg|毫克)?$/i);
    if (!match) return null;
    const value = Number(match[1] + (match[2] ? "." + match[2] : ""));
    if (!Number.isFinite(value) || value < 1 || value > 500) return null;
    return Math.round(value);
}

function addDrink(state, drink, nowSec) {
    // 有效记录已满 32 条时拒绝新记录：不写入、不挤掉最早一条，提示先撤销或清空。
    if (state.drinks.length >= MAX_DRINKS) {
        state.feedback = { kind: "error", text: `已满 ${MAX_DRINKS} 条 · 未记录，请先撤销`, at: nowSec };
        return false;
    }
    state.drinks.push(drink);
    state.drinks.sort((a, b) => a.at - b.at);
    // 新增记录后，之前清空的备份不再适用，避免撤销时把旧数据和新记录混在一起。
    state.clearedBackup = null;
    state.feedback = { kind: "ok", text: `已记录 ${shortName(drink.name)} ${drink.mg} mg`, at: nowSec };
    return true;
}

function action(input) {
    const settings = normalizeSettings(input?.settings);
    const nowSec = nowSeconds(input);
    const state = readState(input?.storage, nowSec);
    const act = input?.action && typeof input.action === "object" ? input.action : {};
    const form = act.form && typeof act.form === "object" ? act.form : {};
    const id = typeof act.id === "string" ? act.id : "";
    let clearFields = false;

    const preset = PRESET_BY_ACTION[id];
    if (preset) {
        addDrink(state, {
            id: `p-${nowSec}-${preset.action}-${state.drinks.length}`,
            name: preset.name,
            mg: preset.mg,
            at: nowSec
        }, nowSec);
    } else if (id === "add_drink") {
        const mg = parseCustomMg(form.drink_mg);
        if (mg === null) {
            state.feedback = { kind: "error", text: "请输入 1–500 的咖啡因毫克数", at: nowSec };
        } else {
            const name = trimText(form.drink_name, 12) || "自定义";
            clearFields = addDrink(state, {
                id: `c-${nowSec}-${state.drinks.length}`,
                name,
                mg,
                at: nowSec
            }, nowSec);
        }
    } else if (id === "undo_last") {
        if (state.drinks.length) {
            const last = state.drinks[state.drinks.length - 1];
            state.drinks = state.drinks.slice(0, -1);
            state.feedback = { kind: "ok", text: `已撤销 ${shortName(last.name)} ${last.mg} mg`, at: nowSec };
        } else if (state.clearedBackup) {
            const restored = state.clearedBackup.drinks;
            state.drinks = restored.slice();
            state.clearedBackup = null;
            state.feedback = { kind: "ok", text: `已恢复 ${restored.length} 杯记录`, at: nowSec };
        } else {
            state.feedback = { kind: "error", text: "还没有可撤销的记录", at: nowSec };
        }
    } else if (id === "clear_all") {
        if (!state.drinks.length) {
            state.feedback = { kind: "error", text: "还没有记录", at: nowSec };
        } else {
            const removed = state.drinks.slice();
            state.drinks = [];
            state.clearedBackup = { at: nowSec, drinks: removed };
            state.feedback = { kind: "ok", text: `已清空 ${removed.length} 杯 · 可点撤销恢复`, at: nowSec };
        }
    }

    return renderOutput(state, settings, input, nowSec, clearFields);
}
