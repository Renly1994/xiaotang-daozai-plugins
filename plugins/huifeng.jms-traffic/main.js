const GB = 1e9;
const MB = 1e6;
const MINUTE = 60;
const HOUR = 3600;
const DAY = 86400;
const LA_OFFSET = -8 * 3600; // 接口给的「几号重置」是美西时间的日期
const WIDTH = 387;
const ACCENT = "#4C9EF2";
const ALERT = "#FF6B6B";
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
// 设置项必须有非空默认值，这里用占位值，用户未替换时按「没填」处理
const PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000000";
const PLACEHOLDER_SERVICE = "0000000";

function pad(value) {
    return String(value).padStart(2, "0");
}

function size(bytes) {
    if (!Number.isFinite(bytes) || bytes < 0) return "—";
    const trim = value => value.replace(/\.0$/, ""); // 1000.0 GB 写成 1000 GB
    if (bytes >= GB) return trim((bytes / GB).toFixed(1)) + " GB";
    if (bytes >= MB) return trim((bytes / MB).toFixed(1)) + " MB";
    return Math.round(bytes / 1000) + " KB";
}

// 只把真正的数字或数字字符串当作读数。Number(null)、Number("")、Number(false) 都是 0，
// 直接把接口里的 null / 空串 / 布尔值当成 0 会显示成「流量满额」，所以先卡类型。
function number(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
    if (typeof value !== "string") return NaN;
    const trimmed = value.trim();
    if (!trimmed) return NaN;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : NaN;
}

function readCounter(source) {
    if (source?.status === "unconfigured") return { kind: "unauthorized" };
    // 设置已填但宿主没交来源（已撤权或读取失败）时按暂不可用处理，
    // 不要让用户去检查已经填好的设置。
    if (!source || source.status !== "ready" || typeof source.text !== "string") return { kind: "offline" };
    let data;
    try {
        data = JSON.parse(source.text.trim());
    } catch {
        return { kind: "invalid" };
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) return { kind: "invalid" };
    const limit = number(data.monthly_bw_limit_b);
    const used = number(data.bw_counter_b);
    const resetDay = number(data.bw_reset_day_of_month);
    if (!(limit > 0) || !(used >= 0) || !(resetDay >= 1 && resetDay <= 31)) return { kind: "invalid" };
    return { kind: "ok", limit, used: Math.min(used, limit), resetDay };
}

function missing(settings) {
    const key = String(settings?.id ?? "").trim();
    const service = String(settings?.service ?? "").trim();
    return !service || service === PLACEHOLDER_SERVICE || !key || key === PLACEHOLDER_ID;
}

// 没读到有效数据时把原 storage 原样带回：一次失败、一次空读数都不能把
// 同一重置周期已经发过的提醒标记清掉，否则恢复读数后会重复提醒。
function keepStorage(input) {
    const storage = input.storage;
    return storage && typeof storage === "object" ? storage : null;
}

function monthLength(year, month) {
    return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

// 重置发生在美西时间某天 0 点：先算出这一刻，再按本机时区给出显示用的日期与时刻
function nextReset(seconds, resetDay, offset) {
    const la = new Date((seconds + LA_OFFSET) * 1000);
    let year = la.getUTCFullYear();
    let month = la.getUTCMonth();
    let day = Math.min(resetDay, monthLength(year, month));
    if (la.getUTCDate() >= day) {
        month += 1;
        if (month > 11) {
            month = 0;
            year += 1;
        }
        day = Math.min(resetDay, monthLength(year, month));
    }
    const at = Date.UTC(year, month, day) / 1000 - LA_OFFSET;
    const local = new Date((at + offset) * 1000);
    return {
        at,
        month: local.getUTCMonth(),
        day: local.getUTCDate(),
        weekday: WEEKDAYS[local.getUTCDay()],
        time: pad(local.getUTCHours()) + ":" + pad(local.getUTCMinutes())
    };
}

function countdown(delta) {
    if (delta <= 0) return "即将重置";
    if (delta < HOUR) return "还有 " + Math.max(1, Math.round(delta / MINUTE)) + " 分钟";
    if (delta < DAY) return "还有 " + Math.ceil(delta / HOUR) + " 小时";
    return "还有 " + Math.ceil(delta / DAY) + " 天";
}

function clock(seconds, offset) {
    const date = new Date((seconds + offset) * 1000);
    return pad(date.getUTCHours()) + ":" + pad(date.getUTCMinutes());
}

function text(value, x, y, fontSize, options = {}) {
    return { text: value, at: [x, y], size: fontSize, ...options };
}

// 数据缺失时给一张轻量说明卡，避免空白页
function notice(kind) {
    const body = {
        unconfigured: ["还没有填服务编号和接口密钥", "在「设置 → JMS 流量」粘贴 API 链接里的 service 和 id"],
        unauthorized: ["数据源还没有授权", "在插件详情的「授权数据源」里确认授权"],
        offline: ["数据源暂不可用", "检查网络或代理，稍后会自动重试"],
        invalid: ["接口没有返回流量数据", "核对服务编号和接口密钥；面板域名不同时需改清单域名"]
    }[kind] ?? ["数据源暂不可用", "稍后会自动重试"];
    return {
        height: 118,
        nodes: [
            { rect: [0, 0, WIDTH, 118], r: 14, fill: "$card" },
            text(body[0], WIDTH / 2, 56, 15, { align: "center", weight: 700, fill: "$text" }),
            text(body[1], WIDTH / 2, 80, 10.5, { align: "center", fill: "$muted", max_width: WIDTH - 40 })
        ]
    };
}

function draw(state) {
    if (state.kind !== "ok") return notice(state.kind);
    const { limit, used, remain, usedPct, reset, left, low, warnPct, updatedAt, offset } = state;
    const accent = low ? ALERT : ACCENT;
    const barWidth = WIDTH - 32;
    const nodes = [
        { rect: [0, 0, WIDTH, 176], r: 14, fill: "$card" },
        text("剩余流量", 16, 24, 10.5, { fill: "$dim" }),
        text("已用", WIDTH - 16, 24, 10.5, { align: "right", fill: "$dim" }),
        text(size(remain), 16, 58, 27, { weight: 800, fill: low ? ALERT : "$text", max_width: 250, id: "remain" }),
        text(usedPct.toFixed(0) + "%", WIDTH - 16, 58, 22, { align: "right", weight: 700, fill: accent, id: "percent" }),
        text("已用 " + size(used) + " / 共 " + size(limit), 16, 78, 10.5, { fill: "$muted", max_width: barWidth }),
        { rect: [16, 88, barWidth, 8], r: 4, fill: "$track" }
    ];
    if (usedPct > 0) {
        nodes.push({
            rect: [16, 88, Math.max(6, barWidth * Math.min(usedPct, 100) / 100), 8],
            r: 4, fill: accent, id: "bar"
        });
    }
    nodes.push(
        { line: [16, 108, WIDTH - 16, 108], stroke: "$track", width: 1 },
        text("下次重置", 16, 131, 10.5, { fill: "$dim" }),
        text((reset.month + 1) + "月" + reset.day + "日 " + reset.time, 78, 131, 10.5, { fill: "$text" }),
        text(left, WIDTH - 16, 131, 10.5, { align: "right", weight: 700, fill: accent }),
        text("更新 " + clock(updatedAt, offset) + (low ? " · 剩余不足 " + warnPct + "%" : ""), 16, 158, 9, { fill: "$dim" }),
        text("JustMySocks 计数接口", WIDTH - 16, 158, 9, { align: "right", fill: "$dim" })
    );
    return { height: 176, nodes };
}

function compute(input) {
    const now = Math.floor((Number.isFinite(input.now) ? input.now : Date.now()) / 1000);
    const settings = input.settings ?? {};
    if (missing(settings)) return { kind: "unconfigured" };
    const counter = readCounter((input.sources ?? {}).counter ?? input.source);
    if (counter.kind !== "ok") return { kind: counter.kind };
    const offset = (Number.isFinite(input.tz?.offset_minutes) ? input.tz.offset_minutes : 480) * 60;
    const usedPct = counter.used / counter.limit * 100;
    const remain = Math.max(0, counter.limit - counter.used);
    const reset = nextReset(now, counter.resetDay, offset);
    const warn = number(settings.warn);
    const warnPct = Number.isFinite(warn) ? Math.max(0, Math.min(90, warn)) : 15;
    const low = warnPct > 0 && 100 - usedPct <= warnPct;
    const warned = number(input.storage?.warned) === reset.at;
    const dateLabel = (reset.month + 1) + "月" + reset.day + "日 " + reset.time;
    return {
        kind: "ok", limit: counter.limit, used: counter.used, remain, usedPct, reset, offset,
        left: countdown(reset.at - now),
        low, warnPct, updatedAt: now,
        notice: low && !warned
            ? { id: "jms-low-" + reset.at, title: "JMS 流量", body: "剩余 " + size(remain) + "，" + dateLabel + " 重置" }
            : undefined,
        storage: { warned: low ? reset.at : undefined }
    };
}

function refresh(input) {
    const state = compute(input);
    if (state.kind !== "ok") {
        const view = {
            unconfigured: { state: "idle", label: "待填写服务编号和接口密钥", value: "待填写" },
            unauthorized: { state: "idle", label: "数据源尚未授权", value: "待授权" },
            offline: { state: "offline", label: "数据源暂不可用", value: "暂不可用" },
            invalid: { state: "error", label: "接口返回异常", value: "接口异常" }
        }[state.kind] ?? { state: "offline", label: "数据源暂不可用", value: "暂不可用" };
        return {
            status: { state: view.state, label: view.label },
            canvas: draw(state),
            pinned: { text: "JMS 剩余", value: view.value, icon: "chart" },
            storage: keepStorage(input)
        };
    }
    const dateLabel = (state.reset.month + 1) + "月" + state.reset.day + "日 " + state.reset.time;
    return {
        status: {
            state: "succeeded",
            label: "JMS 流量",
            summary: "剩余 " + size(state.remain) + " · " + dateLabel + " 重置",
            alert: state.low ? "剩余不足 " + state.warnPct + "%，请留意用量" : undefined,
            observed_at: state.updatedAt
        },
        canvas: draw(state),
        pinned: { text: "JMS 剩余", value: size(state.remain), icon: "chart" },
        notice: state.notice,
        storage: state.storage
    };
}
