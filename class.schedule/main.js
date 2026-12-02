const WEEK_NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const DAY_CHARS = "一二三四五六日";
const PLACE_COLOR = "#F0A65A";

const DEFAULT_COURSES = [
    "生物统计学|2|10:00|11:40|JX1#218|1-16|安梦洁",
    "生物学研究方法与进展|4|10:00|11:40|JX1#130|1-16|马正海等",
    "分子生态学|5|10:00|11:40|JX1#423|1-8|马英杰等",
    "实验室安全教育|5|10:00|11:40|JX1#615|13-16|逯永满",
    "生物实验数据分析|1|12:05|13:45|JX1#308|1-16|孟东恒等",
    "分子生态学|2|12:05|13:45|JX1#423|1-8|马英杰等",
    "基础综合英语|3|12:05|13:45|JX1#602|1-16|马芙瑜",
    "基础综合英语|4|12:05|13:45|JX1#602|1,3,5,7,9,11,13,15|马芙瑜",
    "生物信息学|5|12:05|13:45|JX1#305|1-16|魏凯",
    "仪器分析与应用|1|15:30|17:10|JX1#310|1-16|崔银仓等",
    "高级生物化学及研究技术|4|15:30|18:20|JX1#308|1-16|谢丽琼等",
    "思政课S2|1|17:35|19:15|JX1#130|1-8|龚小聪等",
    "思政课S3|1|17:35|19:15|JX1#308|9-10|李乐",
    "细胞与分子生物学研究方法|5|17:35|19:15|JX1#308|1-16|贾彦凤等",
    "多组学概论|1|20:00|21:40|JX1#308|1-16|魏凯等",
    "动物行为学|2|20:00|21:40|JX1#128|1-16|马英杰等",
    "现代动物学研究技术|4|20:00|21:40|JX1#602|1-16|李俊等"
].join("\n");


function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

function parseClock(text) {
    const matched = /^(\d{1,2})\s*:\s*(\d{2})$/.exec(String(text || "").trim());
    if (!matched) return -1;
    const hour = Number(matched[1]);
    const minute = Number(matched[2]);
    if (hour > 23 || minute > 59) return -1;
    return hour * 60 + minute;
}

function clockText(minutes) {
    return pad2(Math.floor(minutes / 60)) + ":" + pad2(minutes % 60);
}

function inWeeks(text, week) {
    const raw = String(text || "").trim();
    if (!raw) return true;
    if (week < 1) return true;
    if (raw === "\u5355\u5468") return week >= 1 && week <= 17 && week % 2 === 1;
    if (raw === "\u53cc\u5468") return week >= 2 && week <= 18 && week % 2 === 0;
    for (const segment of raw.split(/[,，、\s]+/)) {
        if (!segment) continue;
        const range = /^(\d{1,2})\s*[-~—至]\s*(\d{1,2})$/.exec(segment);
        if (range) {
            const low = Math.min(Number(range[1]), Number(range[2]));
            const high = Math.max(Number(range[1]), Number(range[2]));
            if (week >= low && week <= high) return true;
            continue;
        }
        const single = /^(\d{1,2})$/.exec(segment);
        if (single && Number(single[1]) === week) return true;
    }
    return false;
}

function isoToday(input) {
    if (typeof input.today === "string") return input.today.slice(0, 10);
    const date = new Date((input.today || 0) * 86400000);
    return date.toISOString().slice(0, 10);
}

function localNow(input) {
    const offset = (input.tz && input.tz.offset_minutes) || 0;
    const date = new Date((input.now || 0) + offset * 60000);
    const day = date.getUTCDay();
    return { hour: date.getUTCHours(), minute: date.getUTCMinutes(), weekday: day === 0 ? 7 : day };
}

function weekNumber(termStart, todayIso) {
    const start = Date.parse(termStart);
    const current = Date.parse(todayIso);
    if (!Number.isFinite(start) || !Number.isFinite(current)) return 0;
    const elapsed = Math.floor((current - start) / 86400000);
    return elapsed < 0 ? 0 : Math.floor(elapsed / 7) + 1;
}

function weekdayValue(value) {
    const text = String(value || "").trim();
    const names = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7, "天": 7 };
    if (names[text]) return names[text];
    const bare = text.replace(/^周/, "");
    if (names[bare]) return names[bare];
    const number = Number(bare);
    return number >= 1 && number <= 7 ? number : 0;
}

function parseImport(text) {
    const rows = [];
    for (const line of String(text || "").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.charAt(0) === "#") continue;
        const cells = trimmed.split(/[|\t,，;；]+/).map(cell => cell.trim());
        if (cells.length < 6) continue;
        const weekday = weekdayValue(cells[1]);
        if (!weekday) continue;
        rows.push({
            name: cells[0], weekday: String(weekday), start: cells[2],
            end: cells[3], place: cells[4] || "", weeks: cells[5] || "",
            teacher: cells[6] || ""
        });
    }
    return rows;
}

function readCourses(settings, overrides) {
    let rows = [];
    try {
        rows = JSON.parse(settings.courses || "[]");
    } catch (error) {
        rows = [];
    }
    if (!Array.isArray(rows) || !rows.length) rows = parseImport(settings.import_text);
    if (!rows.length) rows = parseImport(DEFAULT_COURSES);
    if (!Array.isArray(rows)) return [];
    const courses = [];
    rows.slice(0, 30).forEach((row, index) => {
        if (!row || typeof row !== "object") return;
        const start = parseClock(row.start);
        const end = parseClock(row.end);
        if (start < 0 || end < 0 || end <= start) return;
        const weekday = Number(row.weekday || 1);
        if (weekday < 1 || weekday > 7) return;
        const name = String(row.name || "").trim().slice(0, 12);
        const base = {
            baseIndex: index,
            baseKey: weekday + "|" + start + "|" + name,
            name: name || "未命名课程",
            weekday, start, end,
            place: String(row.place || "").trim().slice(0, 12),
            teacher: String(row.teacher || "").trim().slice(0, 12),
            weeks: String(row.weeks || "")
        };
        const patch = overrides && overrides[base.baseKey];
        if (patch) {
            if (patch.name) base.name = String(patch.name).slice(0, 12);
            if (typeof patch.place === "string") base.place = patch.place.slice(0, 12);
            if (typeof patch.weekday === "number" && patch.weekday >= 1 && patch.weekday <= 7) {
                base.weekday = patch.weekday;
            }
            if (typeof patch.weeks === "string") base.weeks = patch.weeks;
            if (typeof patch.start === "number" && patch.start >= 0) base.start = patch.start;
            if (typeof patch.end === "number" && patch.end >= 0) base.end = patch.end;
            if (base.end <= base.start) base.end = Math.min(1439, base.start + 45);
        }
        courses.push(base);
    });
    return courses;
}

function coursesOn(courses, weekday, week) {
    return courses
        .filter(course => course.weekday === weekday && inWeeks(course.weeks, week))
        .sort((left, right) => left.start - right.start);
}

function findNextStudyDay(courses, weekday, week) {
    for (let offset = 1; offset <= 7; offset++) {
        const index = weekday - 1 + offset;
        const targetWeekday = (index % 7) + 1;
        const targetWeek = week + Math.floor(index / 7);
        const list = coursesOn(courses, targetWeekday, targetWeek);
        if (list.length) {
            return { offset, weekday: targetWeekday, week: targetWeek, list };
        }
    }
    return null;
}

function label(value, x, y, size, options) {
    const node = { text: value, at: [x, y], size };
    if (options) for (const key in options) node[key] = options[key];
    return node;
}

function courseRow(course, top, minutes, hitAction, dayTag) {
    const nodes = [];
    const active = course.start <= minutes && minutes < course.end;
    const finished = minutes >= course.end;
    const card = { rect: [0, top, 387, 54], r: 12, fill: active ? "$track" : "$card" };
    if (hitAction) card.hit = { action: hitAction };
    nodes.push(card);
    if (active) nodes.push({ rect: [0, top + 10, 3, 34], r: 2, fill: "$accent" });
    nodes.push(label(clockText(course.start), 16, top + 24, 14,
        { weight: 700, fill: finished ? "$muted" : "$accent" }));
    nodes.push(label(clockText(course.end), 16, top + 42, 10, { fill: "$muted" }));
    nodes.push(label(course.name, 84, top + 24, 12,
        { weight: 700, fill: "$text", max_width: 188 }));
    if (course.place) {
        nodes.push(label(course.place, 84, top + 42, 10,
            { weight: 700, fill: PLACE_COLOR, max_width: 168 }));
    }
    const state = dayTag || (active ? "正在上" : finished ? "已结束" : "待上");
    nodes.push(label(state, 371, top + 32, 10,
        { align: "right", fill: active ? "$accent" : "$muted" }));
    return nodes;
}

function buildCanvas(state) {
    const { todays, minutes, week, weekdayName, nextInfo, view, semesterTitle } = state;

    if (view === "tomorrow" && nextInfo) {
        const rows = nextInfo.list.slice(0, 5);
        const height = Math.min(360, 30 + rows.length * 60 + 6);
        const nodes = [];
        const shell = { rect: [0, 0, 387, height], r: 14, fill: "$bg" };
        shell.hit = { action: "back-today" };
        nodes.push(shell);
        nodes.push(label("明天 · 周" + DAY_CHARS[nextInfo.weekday - 1], 0, 16, 14,
            { weight: 700, fill: "$text" }));
        let y = 30;
        rows.forEach(course => {
            nodes.push.apply(nodes, courseRow(course, y, minutes, "back-today", "明天"));
            y += 60;
        });
        return { height, nodes };
    }

    const nodes = [];
    nodes.push(label(semesterTitle || "今日课程", 0, 16, 14, { weight: 700, fill: "$text", max_width: 250 }));
    nodes.push(label(week > 0 ? "第 " + week + " 周 · " + weekdayName : weekdayName, 387, 16, 10,
        { align: "right", fill: "$muted" }));

    let y = 30;
    if (todays.length) {
        todays.slice(0, 4).forEach(course => {
            nodes.push.apply(nodes, courseRow(course, y, minutes, null));
            y += 60;
        });
    } else {
        nodes.push({ rect: [0, y, 387, 44], r: 12, fill: "$card" });
        nodes.push(label("今天没课", 194, y + 28, 12, { align: "center", fill: "$muted" }));
        y += 50;
    }

    if (nextInfo) {
        const block = { rect: [0, y, 387, 48], r: 12, fill: "$track" };
        block.hit = { action: "toggle-tomorrow" };
        nodes.push(block);
        nodes.push({ icon: "moon", rect: [15, y + 17, 14, 14],
            stroke: "$accent", width: 1.2, cap: "round" });
        const prefix = nextInfo.offset === 1 ? "明天" : "周" + DAY_CHARS[nextInfo.weekday - 1];
        const first = nextInfo.list[0];
        nodes.push(label(prefix + " " + clockText(first.start), 40, y + 22, 12,
            { weight: 700, fill: "$text" }));
        nodes.push(label(first.name + (first.place ? " · " + first.place : "")
            + " · 共 " + nextInfo.list.length + " 节", 40, y + 38, 9,
            { fill: "$muted", max_width: 296 }));
        nodes.push(label("›", 371, y + 30, 14, { align: "right", fill: "$muted" }));
        y += 54;
    }

    return { height: Math.min(360, y + 2), nodes };
}

function refresh(input) {
    const settings = input.settings || {};
    const storage = input.storage || {};
    const overrides = storage.overrides || {};
    const todayIso = isoToday(input);
    const now = localNow(input);
    const minutes = now.hour * 60 + now.minute;
    const manualWeek = Number(settings.current_week || 0);
    const week = manualWeek > 0 ? manualWeek : weekNumber(settings.term_start || "", todayIso);
    const weekdayName = WEEK_NAMES[now.weekday - 1];
    const courses = readCourses(settings, overrides);

    if (!courses.length) {
        return {
            status: { state: "idle", label: "课程表" },
            canvas: {
                height: 96,
                nodes: [
                    label("今日课程", 0, 16, 14, { weight: 700, fill: "$text" }),
                    { rect: [0, 30, 387, 48], r: 12, fill: "$card" },
                    label("还没有课程 · 去设置里粘贴课表", 194, 59, 12,
                        { align: "center", fill: "$muted" })
                ]
            },
            storage: Object.assign({}, storage, { lastDay: todayIso, lastKey: "" })
        };
    }

    const todays = coursesOn(courses, now.weekday, week);
    const ongoing = todays.find(course => course.start <= minutes && minutes < course.end);
    const upcoming = todays.find(course => course.start > minutes);
    const lead = Math.max(0, Number(settings.lead_min || 0));
    const nextInfo = ongoing || upcoming ? null : findNextStudyDay(courses, now.weekday, week);

    const view = storage.showTomorrow && nextInfo ? "tomorrow" : "today";

    let summary;
    if (ongoing) {
        summary = "正在上 " + ongoing.name + "，" + clockText(ongoing.end) + " 下课";
    } else if (upcoming) {
        const remain = upcoming.start - minutes;
        summary = lead > 0 && remain <= lead
            ? upcoming.name + " " + remain + " 分钟后上课"
            : "下一节 " + upcoming.name + " " + clockText(upcoming.start);
    } else if (nextInfo) {
        const prefix = nextInfo.offset === 1 ? "明天" : "周" + DAY_CHARS[nextInfo.weekday - 1];
        const head = todays.length ? "今天已结束" : "今天没课";
        summary = head + " · " + prefix + " " + clockText(nextInfo.list[0].start) + " " + nextInfo.list[0].name;
    } else if (todays.length) {
        summary = "今天的课已结束";
    } else {
        summary = "今天没课";
    }

    const pinMode = String(settings.pin_mode || "next");
    const pinTarget = ongoing || upcoming || (nextInfo ? nextInfo.list[0] : null);
    let pinned;
    if (!pinTarget) {
        pinned = undefined;
    } else if (pinMode === "detail") {
        pinned = {
            text: clockText(pinTarget.start),
            value: (pinTarget.name + " " + (pinTarget.place || "")).trim().slice(0, 24),
            icon: "calendar"
        };
    } else if (ongoing) {
        const endText = clockText(ongoing.end);
        pinned = {
            canvas: {
                width: 122,
                fit_width: true,
                nodes: [
                    label("正在上课", 2, 16, 12, { weight: 700, fill: "$text" }),
                    label(endText, 56, 16, 12, { weight: 700, fill: "#6BA5F5" }),
                    label("下课", 94, 16, 11, { fill: "$muted" })
                ]
            }
        };
    } else {
        pinned = {
            text: nextInfo ? (nextInfo.offset === 1 ? "明天首节" : "下节课") : "下节课",
            value: clockText(pinTarget.start),
            icon: "calendar"
        };
    }

    const result = {
        status: {
            state: ongoing || upcoming ? "running" : "idle",
            label: "课程表",
            summary
        },
        canvas: buildCanvas({ todays, minutes, week, weekdayName, nextInfo, view, semesterTitle: settings.semester_title || "" }),
        pinned,
        storage: Object.assign({}, storage, {
            lastDay: todayIso,
            lastKey: upcoming ? todayIso + "|" + upcoming.name + "|" + upcoming.start : "",
            week, weekday: weekdayName,
            todayCount: todays.length,
            nextDay: nextInfo ? nextInfo.list[0].name : ""
        }),
        next_refresh_at: Math.min(
            upcoming ? Math.floor(Date.parse(todayIso) / 1000) + upcoming.start * 60
                : Math.floor(Date.parse(todayIso) / 1000) + 86400,
            Math.floor((input.now || 0) / 1000) + 60
        )
    };


    return result;
}

function action(input) {
    const storage = Object.assign({}, input.storage || {});
    const id = (input.action && input.action.id) || "";
    if (id === "back-today") {
        storage.showTomorrow = false;
    } else if (id === "toggle-tomorrow") {
        storage.showTomorrow = !storage.showTomorrow;
    }
    return refresh(Object.assign({}, input, { storage }));
}
