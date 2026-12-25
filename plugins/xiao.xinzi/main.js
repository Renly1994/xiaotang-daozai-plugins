// 实时薪水 —— 岛仔状态页（自绘画布）+ 岛上常驻位插件
// 月薪按当月实际工作日平分，再除以当天实际工作时长（扣除午休），折算每秒入账。
// 每秒跳动由宿主按画布的 binds / 常驻位 counter 实时计算；脚本每 60 秒刷新一次，
// 并在上班、午休开始/结束、下班、下次上班和零点这些边界通过 next_refresh_at 重算。
// refresh 每次从头执行，不保留闭包状态；没有需要跨次记住的数据。

var DAY = 86400;
var WEEKDAY_CN = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function parseTime(text) {
    if (typeof text !== "string") return null;
    var m = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(text.trim());
    if (!m) return null;
    return (Number(m[1]) * 60 + Number(m[2])) * 60;
}

function parseWeekdays(text) {
    if (typeof text !== "string") return [];
    var parts = text.split(",");
    var out = [];
    for (var i = 0; i < parts.length; i++) {
        var part = parts[i].replace(/\s+/g, "");
        if (!part) continue;
        var n = Number(part);
        if (n !== Math.floor(n) || n < 1 || n > 7) return [];
        if (out.indexOf(n) < 0) out.push(n);
    }
    return out;
}

function weekdayOfUTC(date) {
    var d = date.getUTCDay();
    return d === 0 ? 7 : d;
}

function groupThousands(intText) {
    var out = "";
    for (var i = 0; i < intText.length; i++) {
        if (i > 0 && (intText.length - i) % 3 === 0) out += ",";
        out += intText.charAt(i);
    }
    return out;
}

function money2(n) {
    var s = (Math.round(n * 100) / 100).toFixed(2);
    var dot = s.indexOf(".");
    return groupThousands(s.slice(0, dot)) + s.slice(dot);
}

function pad2(n) {
    return n < 10 ? "0" + n : "" + n;
}

function clockText(sec) {
    return pad2(Math.floor(sec / 3600)) + ":" + pad2(Math.floor((sec % 3600) / 60));
}

function errorResult(stateLabel, message) {
    return {
        status: {
            state: "idle",
            label: stateLabel,
            summary: message
        },
        pinned: { text: "实时薪水", value: "--", icon: "coin" }
    };
}

// ---------- 画布图元：飘动的人民币 ----------

function banknote(id, cx, cy, w, h, rot, period, paper, edge, ink, label) {
    var hw = w / 2;
    var hh = h / 2;
    var emblemR = Math.round(h * 0.24);
    return {
        id: id,
        group: [
            { rect: [-hw, -hh, w, h], r: 6, fill: paper, stroke: edge, width: 1.5, shadow: "md" },
            { rect: [-hw + 5, -hh + 5, w - 10, h - 10], r: 3, stroke: edge, width: 1, opacity: 0.6 },
            { circle: [-hw + 17, 0, emblemR], fill: edge, opacity: 0.92 },
            { text: "¥", at: [-hw + 17, Math.round(emblemR * 0.42)], size: Math.round(h * 0.3), weight: 800, align: "center", fill: "#FFF8F2" },
            { text: label, at: [hw - 19, Math.round(h * 0.17)], size: Math.round(h * 0.44), weight: 800, align: "center", fill: ink }
        ],
        translate: [cx, cy],
        rotate: rot,
        loop: { kind: "bob", period_ms: period },
        opacity: 0.97
    };
}

function coin(id, cx, cy, r, kind, period) {
    return {
        id: id,
        group: [
            { circle: [0, 0, r], fill: "#F6C453", stroke: "#FFE9A8", width: 1.2, shadow: "md" },
            { circle: [0, 0, Math.round(r * 0.76)], stroke: "#B7791F", width: 1, opacity: 0.7 },
            { circle: [-Math.round(r * 0.3), -Math.round(r * 0.32), Math.max(1, Math.round(r * 0.18))], fill: "#FFF3C4", opacity: 0.85 },
            { text: "¥", at: [0, Math.round(r * 0.38)], size: Math.round(r * 1.12), weight: 800, align: "center", fill: "#7A4A08" }
        ],
        translate: [cx, cy],
        loop: { kind: kind, period_ms: period }
    };
}

function sparkles() {
    return {
        id: "sparkles",
        group: [
            { circle: [300, 22, 2], fill: "#FFE9A8" },
            { circle: [373, 76, 1.6], fill: "#FFE9A8" },
            { circle: [338, 158, 1.8], fill: "#FFE9A8" },
            { circle: [270, 96, 1.4], fill: "#FFE9A8" }
        ],
        loop: { kind: "pulse", period_ms: 2400 },
        opacity: 0.75
    };
}

function buildCanvas(v) {
    var nodes = [];

    // 卡片底：深翡翠渐变
    nodes.push({
        rect: [0, 0, 387, 200],
        r: 20,
        fill: {
            linear: [[0, 0], [387, 200]],
            stops: [[0, "#134436"], [0.55, "#0B2F25"], [1, "#07211A"]]
        }
    });
    // 背景装饰圆环
    nodes.push({ circle: [338, 54, 110], stroke: "#FFFFFF12", width: 1.5 });
    nodes.push({ circle: [338, 54, 80], stroke: "#FFFFFF0A", width: 1.5 });
    nodes.push({ circle: [20, 212, 92], stroke: "#FFFFFF0A", width: 1.5 });

    // 今日已赚（宿主按秒实时填）
    nodes.push({ text: "今日已赚", at: [22, 36], size: 12, weight: 600, fill: "#9ED0B8" });
    nodes.push({
        id: "payAmount",
        text: v.showAmount ? "¥{pay}" : "¥ ••••",
        at: [20, 86],
        size: 38,
        weight: 800,
        fill: "#FFE08A",
        roll: true,
        max_width: 242
    });

    // 每秒入账
    nodes.push({ rect: [22, 116, 146, 28], r: 14, fill: "#FFFFFF14" });
    nodes.push({
        text: v.showAmount ? "每秒 ¥" + v.rateText : "金额已隐藏",
        at: [95, 134],
        size: 12,
        weight: 600,
        align: "center",
        fill: "#FFE5A8"
    });

    // 人民币飘动：2 张纸币 + 2 枚金币 + 1 个 ¥ 符号 + 星点
    nodes.push(coin("coinTiny", 252, 24, 9, "spin", 6000));
    nodes.push(banknote("note100", 322, 50, 78, 44, -14, 3200, "#F7C6B6", "#D96652", "#9F3326", "100"));
    nodes.push(banknote("note50", 294, 124, 62, 36, 13, 4200, "#B9E6CE", "#4E9E7C", "#1E6A4F", "50"));
    nodes.push(coin("coinBig", 354, 112, 17, "bob", 2600));
    nodes.push({ text: "¥", at: [350, 162], size: 17, weight: 800, fill: "#FFD666", opacity: 0.6, loop: { kind: "bob", period_ms: 3600 }, id: "yuanFloat" });
    nodes.push(sparkles());

    return { height: 200, nodes: nodes };
}

function refresh(input) {
    var settings = input && input.settings ? input.settings : {};
    var nowMs = input && typeof input.now === "number" ? input.now : Date.now();
    var offset = input && input.tz && typeof input.tz.offset_minutes === "number"
        ? input.tz.offset_minutes
        : -new Date(nowMs).getTimezoneOffset();

    var salary = Number(settings.salary);
    if (!isFinite(salary) || salary < 0) return errorResult("实时薪水", "月薪填写不正确，请填一个不小于 0 的数字");
    var showAmount = settings.show_amount === "true" || settings.show_amount === true;

    var start = parseTime(settings.start);
    var end = parseTime(settings.end);
    if (start === null || end === null) return errorResult("实时薪水", "上班时间或下班时间格式不对，请按 HH:MM 填写");
    if (start >= end) return errorResult("实时薪水", "下班时间必须晚于上班时间");

    var workdays = parseWeekdays(settings.days);
    if (!workdays.length) return errorResult("实时薪水", "请至少选择一个每周上班日");

    // 午休（默认开启 12:00–13:00）
    var lunchOn = settings.lunch_enabled !== "false";
    var lunchStart = null;
    var lunchEnd = null;
    if (lunchOn) {
        lunchStart = parseTime(settings.lunch_start === undefined ? "12:00" : settings.lunch_start);
        lunchEnd = parseTime(settings.lunch_end === undefined ? "13:00" : settings.lunch_end);
        if (lunchStart === null || lunchEnd === null) return errorResult("实时薪水", "午休时间格式不对，请按 HH:MM 填写");
        if (lunchStart >= lunchEnd) return errorResult("实时薪水", "午休结束时间必须晚于午休开始时间");
        if (lunchStart < start || lunchEnd > end) return errorResult("实时薪水", "午休时间要落在上班和下班时间之间");
    }

    var seconds = Math.floor(nowMs / 1000);
    var localSec = seconds + offset * 60;
    var midnight = Math.floor(localSec / DAY) * DAY - offset * 60;
    var local = new Date(localSec * 1000);
    var day = weekdayOfUTC(local);
    var workday = workdays.indexOf(day) >= 0;
    var startAt = midnight + start;
    var endAt = midnight + end;
    var morningUntil = lunchOn ? midnight + lunchStart : endAt;
    var afternoonStart = lunchOn ? midnight + lunchEnd : endAt;

    var shiftSeconds = endAt - startAt;
    var lunchSeconds = lunchOn ? (lunchEnd - lunchStart) : 0;
    var workSeconds = shiftSeconds - lunchSeconds;
    if (workSeconds <= 0) return errorResult("实时薪水", "扣除午休后没有剩余上班时长");

    // 当月工作日数
    var year = local.getUTCFullYear();
    var month = local.getUTCMonth();
    var cursor = new Date(Date.UTC(year, month, 1));
    var daysInMonth = 0;
    while (cursor.getUTCMonth() === month) {
        if (workdays.indexOf(weekdayOfUTC(cursor)) >= 0) daysInMonth++;
        cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (daysInMonth < 1) daysInMonth = 1;

    var daily = salary / daysInMonth;
    var rate = daily / workSeconds;
    var morningTotal = (morningUntil - startAt) * rate;

    // 下一上班时刻（严格晚于现在）
    var nextStartAt = startAt + 8 * DAY;
    for (var i = 0; i <= 8; i++) {
        var candidate = startAt + i * DAY;
        var candDate = new Date((candidate + offset * 60) * 1000);
        if (workdays.indexOf(weekdayOfUTC(candDate)) >= 0 && candidate > seconds) {
            nextStartAt = candidate;
            break;
        }
    }

    var mode;
    if (!workday) mode = "rest";
    else if (seconds < startAt) mode = "before";
    else if (lunchOn && seconds < afternoonStart) {
        mode = seconds < morningUntil ? "working" : "lunch";
    } else if (seconds < endAt) mode = "working";
    else mode = "after";

    // 计数器分段：只给正在计薪的时段实时速率；上班前、午休、下班后和休息日都输出固定金额（per_second: 0）。
    // 常驻计数器不会在 start_at 之前停住，直接给未来的 start_at 会被反向计算，所以固定金额必须真的静止。
    var counter;
    if (!workday) {
        counter = { start_value: 0, per_second: 0, start_at: midnight, until: midnight + DAY };
    } else if (mode === "before") {
        counter = { start_value: 0, per_second: 0, start_at: midnight, until: startAt };
    } else if (mode === "lunch") {
        counter = { start_value: morningTotal, per_second: 0, start_at: morningUntil, until: afternoonStart };
    } else if (mode === "after") {
        counter = { start_value: daily, per_second: 0, start_at: endAt, until: midnight + DAY };
    } else if (seconds < morningUntil) {
        counter = { start_value: 0, per_second: rate, start_at: startAt, until: morningUntil };
    } else {
        // 下午 working：从上午总额续算到下班
        counter = { start_value: morningTotal, per_second: rate, start_at: afternoonStart, until: endAt };
    }

    var startText = clockText(start);
    var stateName;
    var stateLabel;
    var summary;
    if (mode === "working") {
        stateName = "running";
        stateLabel = "搬砖中";
        summary = "正在上班，按秒入账";
    } else if (mode === "lunch") {
        stateName = "paused";
        stateLabel = "午休中";
        summary = "午休暂停计薪，" + clockText(lunchEnd) + " 继续";
    } else if (mode === "before") {
        stateName = "idle";
        stateLabel = "还没上班";
        summary = "今天 " + startText + " 上班，到点自动计薪";
    } else if (mode === "after") {
        stateName = "succeeded";
        stateLabel = "已下班";
        summary = showAmount ? "今日入账 ¥" + money2(daily) : "今日已下班，金额已隐藏";
    } else {
        stateName = "idle";
        stateLabel = "今天休息";
        summary = "今天休息，不计薪";
    }

    var rateText = rate.toFixed(4);
    var canvas = buildCanvas({ rateText: rateText, showAmount: showAmount });

    var payCounter = {
        start_value: counter.start_value,
        per_second: counter.per_second,
        start_at: counter.start_at,
        until: counter.until,
        decimals: 2
    };
    if (showAmount) canvas.binds = { pay: { counter: payCounter } };

    var pinnedCounter = {
        start_value: counter.start_value,
        per_second: counter.per_second,
        start_at: counter.start_at,
        until: counter.until,
        decimals: 2,
        prefix: "¥",
        sensitive: !showAmount
    };

    // 下一个需要重新计算的状态边界
    var boundaries = [startAt, endAt, nextStartAt, midnight + DAY];
    if (lunchOn) {
        boundaries.push(midnight + lunchStart);
        boundaries.push(midnight + lunchEnd);
    }
    var nextRefreshAt = nextStartAt;
    for (var j = 0; j < boundaries.length; j++) {
        if (boundaries[j] > seconds && boundaries[j] < nextRefreshAt) nextRefreshAt = boundaries[j];
    }

    return {
        canvas: canvas,
        status: {
            state: stateName,
            label: stateLabel,
            summary: summary
        },
        pinned: {
            text: workday ? "今日已赚" : "今日休息",
            value: { counter: pinnedCounter },
            icon: "coin",
            sensitive: !showAmount
        },
        next_refresh_at: nextRefreshAt
    };
}
