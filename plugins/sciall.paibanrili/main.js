// 排班日历 · 岛仔插件（SDK v1，每次 refresh 从头运行）
// 在岛内状态页展示今日班次、班次时段、下次换班和近期排班。

var WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
var COLORS = {
    red: "#E26663",
    orange: "#EF9A4F",
    yellow: "#EBC253",
    green: "#79AD67",
    teal: "#4DADA5",
    blue: "#6398E5",
    purple: "#A07CD4",
    pink: "#D880A6"
};
var STATE_BY_COLOR = {
    red: "error",
    pink: "error",
    orange: "paused",
    yellow: "paused",
    green: "succeeded",
    teal: "succeeded",
    blue: "running",
    purple: "running"
};
var EXAMPLE_START = "2026-12-01";
var EXAMPLE_SHIFTS = [
    { name: "白班", days: 2, start: "08:00", end: "20:00", color: "blue" },
    { name: "夜班", days: 2, start: "20:00", end: "08:00", color: "purple" },
    { name: "休息", days: 2, start: "00:00", end: "00:00", color: "green" }
];

function pad2(n) {
    return (n < 10 ? "0" : "") + n;
}

function oneLine(v) {
    return String(v === null || v === undefined ? "" : v)
        .replace(/[\r\n\t]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function clip(v, max) {
    var s = oneLine(v);
    if (s.length <= max) return s;
    if (max <= 1) return s.slice(0, max);
    return s.slice(0, max - 1) + "…";
}

function parseDate(s) {
    if (typeof s !== "string") return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var d = parseInt(m[3], 10);
    if (y < 1970 || y > 9999 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return Math.floor(t / 86400000);
}

function dayInfo(dayNum) {
    var dt = new Date(dayNum * 86400000);
    return {
        y: dt.getUTCFullYear(),
        m: dt.getUTCMonth() + 1,
        d: dt.getUTCDate(),
        wd: dt.getUTCDay()
    };
}

function fmtDay(dayNum) {
    var i = dayInfo(dayNum);
    return i.y + "-" + pad2(i.m) + "-" + pad2(i.d);
}

function fmtShort(dayNum) {
    var i = dayInfo(dayNum);
    return pad2(i.m) + "-" + pad2(i.d);
}

function fmtChangeDate(dayNum, todayDay) {
    var d = dayInfo(dayNum);
    var t = dayInfo(todayDay);
    if (d.y !== t.y) return d.y + "-" + pad2(d.m) + "-" + pad2(d.d);
    return pad2(d.m) + "-" + pad2(d.d);
}

function weekdayCn(dayNum) {
    return WEEKDAYS[dayInfo(dayNum).wd];
}

function parseJsonArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (typeof raw !== "string" || !raw.trim()) return [];
    try {
        var v = JSON.parse(raw);
        return Array.isArray(v) ? v : [];
    } catch (e) {
        return [];
    }
}

function rawText(v) {
    if (typeof v === "string") return v;
    try {
        return JSON.stringify(v === undefined || v === null ? "" : v);
    } catch (e) {
        return String(v);
    }
}

function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8) + ":" + s.length;
}

function normalizeTime(v, fallback) {
    var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(v === null || v === undefined ? "" : v).trim());
    return m ? m[1] + ":" + m[2] : fallback;
}

function looksRest(name) {
    return /休|假|off|rest|轮空/i.test(name);
}

function notStartedRecord() {
    return {
        notStarted: true,
        name: "",
        days: 0,
        dayInShift: 0,
        start: "",
        end: "",
        color: "",
        hasTime: false,
        rest: false,
        override: false,
        key: ""
    };
}

function shiftKey(name, start, end) {
    return JSON.stringify([name, start || "", end || ""]);
}

function shiftBrief(rec) {
    if (rec.notStarted) return "尚未开始";
    var bits = [rec.name];
    if (rec.hasTime) bits.push(rangeText(rec));
    return bits.join(" ");
}

function findDuplicateName(shifts) {
    var seen = {};
    for (var i = 0; i < shifts.length; i++) {
        var name = shifts[i].name;
        if (Object.prototype.hasOwnProperty.call(seen, name)) return name;
        seen[name] = true;
    }
    return null;
}

function isExampleSchedule(settings, shifts, overrides) {
    if (overrides.count !== 0) return false;
    var start = String(settings.start_date === null || settings.start_date === undefined ? "" : settings.start_date).trim();
    if (start !== EXAMPLE_START) return false;
    if (shifts.length !== EXAMPLE_SHIFTS.length) return false;
    for (var i = 0; i < EXAMPLE_SHIFTS.length; i++) {
        var a = shifts[i];
        var b = EXAMPLE_SHIFTS[i];
        if (a.name !== b.name || a.days !== b.days || a.start !== b.start || a.end !== b.end || a.color !== b.color) {
            return false;
        }
    }
    return true;
}

function parseShifts(raw) {
    var rows = parseJsonArray(raw);
    var out = [];
    for (var i = 0; i < rows.length && out.length < 20; i++) {
        var r = rows[i] || {};
        var name = clip(r.name, 24);
        if (!name) continue;
        var days = parseInt(String(r.days), 10);
        if (!isFinite(days) || days < 1) days = 1;
        if (days > 60) days = 60;
        var start = normalizeTime(r.start, "00:00");
        var end = normalizeTime(r.end, "00:00");
        var color = Object.prototype.hasOwnProperty.call(COLORS, r.color) ? r.color : "blue";
        out.push({
            name: name,
            days: days,
            start: start,
            end: end,
            color: color,
            hasTime: start !== end,
            rest: looksRest(name),
            key: shiftKey(name, start, end)
        });
    }
    return out;
}

function buildCycle(shifts) {
    var segs = [];
    var total = 0;
    for (var i = 0; i < shifts.length; i++) {
        segs.push({ from: total, to: total + shifts[i].days, shift: shifts[i] });
        total += shifts[i].days;
    }
    return { segs: segs, total: total };
}

function parseOverrides(raw) {
    var rows = parseJsonArray(raw);
    var map = {};
    var count = 0;
    for (var i = 0; i < rows.length; i++) {
        var r = rows[i] || {};
        var d = parseDate(String(r.date === null || r.date === undefined ? "" : r.date).trim());
        var name = clip(r.name, 24);
        if (d === null || !name) continue;
        var key = "d" + d;
        if (!Object.prototype.hasOwnProperty.call(map, key)) count += 1;
        map[key] = { name: name };
    }
    return { map: map, count: count };
}

function countOverridesFrom(overrides, startDay) {
    var count = 0;
    for (var key in overrides.map) {
        if (Object.prototype.hasOwnProperty.call(overrides.map, key) && parseInt(key.slice(1), 10) >= startDay) {
            count += 1;
        }
    }
    return count;
}

function cycleRecordAt(cycle, startDay, dayNum) {
    if (dayNum < startDay) return notStartedRecord();
    var offset = dayNum - startDay;
    var pos = ((offset % cycle.total) + cycle.total) % cycle.total;
    for (var i = 0; i < cycle.segs.length; i++) {
        var seg = cycle.segs[i];
        if (pos >= seg.from && pos < seg.to) {
            var s = seg.shift;
            return {
                name: s.name,
                days: s.days,
                dayInShift: pos - seg.from + 1,
                start: s.start,
                end: s.end,
                color: s.color,
                hasTime: s.hasTime,
                rest: s.rest,
                override: false,
                key: shiftKey(s.name, s.start, s.end)
            };
        }
    }
    return null;
}

function overrideRecord(name, shifts) {
    for (var i = 0; i < shifts.length; i++) {
        var s = shifts[i];
        if (s.name === name) {
            return {
                name: s.name,
                days: 1,
                dayInShift: 1,
                start: s.start,
                end: s.end,
                color: s.color,
                hasTime: s.hasTime,
                rest: s.rest,
                override: true,
                key: shiftKey(s.name, s.start, s.end)
            };
        }
    }
    var rest = looksRest(name);
    var palette = ["blue", "purple", "orange", "teal", "green", "pink", "yellow", "red"];
    var h = 0;
    for (var j = 0; j < name.length; j++) h = (h * 31 + name.charCodeAt(j)) >>> 0;
    return {
        name: name,
        days: 1,
        dayInShift: 1,
        start: "",
        end: "",
        color: rest ? "green" : palette[h % palette.length],
        hasTime: false,
        rest: rest,
        override: true,
        key: shiftKey(name, "", "")
    };
}

function shiftAt(ctx, dayNum) {
    if (dayNum < ctx.startDay) return notStartedRecord();
    var key = "d" + dayNum;
    if (Object.prototype.hasOwnProperty.call(ctx.overrides.map, key)) {
        return overrideRecord(ctx.overrides.map[key].name, ctx.shifts);
    }
    return cycleRecordAt(ctx.cycle, ctx.startDay, dayNum);
}

function rangeText(rec) {
    if (!rec.hasTime) return "";
    var nextDay = rec.end <= rec.start ? "次日" : "";
    return rec.start + "–" + nextDay + rec.end;
}

function recordDetail(rec) {
    if (rec.notStarted) return "尚未开始";
    var parts = [];
    parts.push(rec.name);
    if (rec.hasTime) parts.push(rangeText(rec));
    else if (rec.rest) parts.push("全天休息");
    if (rec.override) parts.push("调班");
    return clip(parts.join(" · "), 80);
}

function itemState(rec) {
    if (rec.notStarted) return "idle";
    if (rec.rest) return "idle";
    return STATE_BY_COLOR[rec.color] || "running";
}

function findNextChange(ctx, todayDay, currentKey) {
    var best = null;
    var map = ctx.overrides.map;

    // 先找未来调班里最早一笔真正改变班次的日期。
    for (var key in map) {
        if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
        var day = parseInt(key.slice(1), 10);
        if (!isFinite(day) || day <= todayDay || (best && day >= best.day)) continue;
        var overrideRec = overrideRecord(map[key].name, ctx.shifts);
        if (overrideRec.key !== currentKey) {
            best = { day: day, rec: overrideRec, inDays: day - todayDay };
        }
    }

    // 再找下一个没有被临时调班覆盖的循环换班日。
    var offsets = [];
    for (var off = 1; off <= ctx.cycle.total; off++) {
        var natural = cycleRecordAt(ctx.cycle, ctx.startDay, todayDay + off);
        if (natural && natural.key !== currentKey) offsets.push(off);
    }
    if (offsets.length) {
        // 每跳过一天都至少消耗一笔调班，所以最多检查“调班数 + 1”个循环。
        for (var cycle = 0; cycle <= ctx.overrides.count; cycle++) {
            var found = false;
            for (var i = 0; i < offsets.length; i++) {
                var dayNum = todayDay + cycle * ctx.cycle.total + offsets[i];
                if (best && dayNum >= best.day) {
                    found = true;
                    break;
                }
                if (Object.prototype.hasOwnProperty.call(map, "d" + dayNum)) continue;
                var naturalRec = cycleRecordAt(ctx.cycle, ctx.startDay, dayNum);
                if (!naturalRec) continue;
                if (!best || dayNum < best.day) {
                    best = { day: dayNum, rec: naturalRec, inDays: dayNum - todayDay };
                }
                found = true;
                break;
            }
            if (found) break;
        }
    }
    return best;
}

function packLines(lines, max) {
    var out = [];
    var used = 0;
    for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (!line) continue;
        var need = (out.length ? 1 : 0) + line.length;
        if (used + need <= max) {
            out.push(line);
            used += need;
        } else {
            var room = max - used - (out.length ? 1 : 0);
            if (room > 1) out.push(line.slice(0, room - 1) + "…");
            break;
        }
    }
    return out.join("\n");
}

function todayFromInput(input) {
    if (typeof input.today === "string" && parseDate(input.today) !== null) {
        return input.today.trim();
    }
    var nowMs = typeof input.now === "number" ? input.now : Date.now();
    var offset = input.tz && typeof input.tz.offset_minutes === "number" ? input.tz.offset_minutes : 0;
    var dt = new Date(nowMs + offset * 60000);
    return dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate());
}

function errorResult(label, summary, note, storage, tags) {
    var status = {
        state: "error",
        label: clip(label, 40),
        summary: clip(summary, 120),
        note: clip(note, 300)
    };
    if (tags && tags.length) status.tags = tags;
    return { status: status, storage: storage };
}

function refresh(input) {
    input = input || {};
    var settings = input.settings || {};
    var prev = input.storage && typeof input.storage === "object" ? input.storage : null;
    var today = todayFromInput(input);
    var todayDay = parseDate(today);
    var nowMs = typeof input.now === "number" ? input.now : Date.now();
    var nowSec = Math.floor(nowMs / 1000);

    if (todayDay === null) {
        return errorResult("日期无法识别", "请检查设备的日期设置。", "排班日历无法读取今天的日期。", {
            v: 1,
            lastDate: today,
            updatedAt: nowSec
        }, ["日期错误"]);
    }

    var startDay = parseDate(String(settings.start_date === null || settings.start_date === undefined ? "" : settings.start_date).trim());
    var shifts = parseShifts(settings.shifts);
    var overrides = parseOverrides(settings.overrides);

    if (startDay === null) {
        return errorResult("请先设置循环起始日期", "打开插件设置，填写排班的循环起始日期。", "循环起始日期是计算班次的起点，格式为 YYYY-MM-DD。", {
            v: 1,
            lastDate: today,
            updatedAt: nowSec
        }, ["待设置"]);
    }
    if (!shifts.length) {
        return errorResult("请先添加班次", "打开插件设置，在「循环班次」里添加班次名称和连续天数。", "例如：白班 2 天、夜班 2 天、休息 2 天。", {
            v: 1,
            lastDate: today,
            updatedAt: nowSec
        }, ["待设置"]);
    }
    var duplicateName = findDuplicateName(shifts);
    if (duplicateName) {
        return errorResult("班次名称重复", "「" + clip(duplicateName, 16) + "」出现了多次，请改成不同名称。", "班次名称用于判断换班和匹配临时调班，必须互不相同。可以把两个「值班」改为「值班早」「值班晚」。", {
            v: 1,
            lastDate: today,
            updatedAt: nowSec
        }, ["名称重复"]);
    }

    var cycle = buildCycle(shifts);
    var ctx = { shifts: shifts, cycle: cycle, startDay: startDay, overrides: overrides };
    var overrideCount = countOverridesFrom(overrides, startDay);
    var exampleSchedule = isExampleSchedule(settings, shifts, overrides);

    var cur = shiftAt(ctx, todayDay);
    var tom = shiftAt(ctx, todayDay + 1);

    var signature = hashStr([
        rawText(settings.start_date),
        rawText(settings.shifts),
        rawText(settings.overrides)
    ].join("\u0001"));
    var sameSig = !!(prev && prev.signature === signature);
    var firstSeen = today;
    if (sameSig && prev.firstSeen && parseDate(prev.firstSeen) !== null) firstSeen = prev.firstSeen;
    var firstSeenDay = parseDate(firstSeen);
    var recordedDays = sameSig && firstSeenDay !== null ? Math.max(1, todayDay - firstSeenDay + 1) : 1;

    var recentChange = null;
    if (sameSig && prev.recentChange && typeof prev.recentChange === "object" && prev.recentChange.date) {
        recentChange = prev.recentChange;
    }
    var yesterdayDay = todayDay - 1;
    var yesterdayRec = shiftAt(ctx, yesterdayDay);
    var prevKey = prev && typeof prev.lastShiftKey === "string" ? prev.lastShiftKey : null;
    var matchesYesterday = !!(prev && prev.lastDate === fmtDay(yesterdayDay) && !yesterdayRec.notStarted &&
        ((prevKey !== null && prevKey === yesterdayRec.key) ||
         (prevKey === null && prev.lastShift && String(prev.lastShift) === yesterdayRec.name)));
    if (sameSig && matchesYesterday && !cur.notStarted && yesterdayRec.key !== cur.key) {
        recentChange = { date: today, from: shiftBrief(yesterdayRec), to: shiftBrief(cur) };
    }
    if (cur.notStarted) recentChange = null;

    // 状态标题与摘要
    var label;
    if (cur.notStarted) {
        label = "尚未开始";
    } else if (cur.rest) {
        label = cur.name === "休息" ? "今天休息" : "今天是" + cur.name;
    } else {
        label = "今天是" + cur.name;
    }
    if (!cur.override && cur.days > 1) {
        label += " · 第 " + cur.dayInShift + "/" + cur.days + " 天";
    }
    label = clip(label, 40);

    var summaryParts = [];
    if (cur.notStarted) {
        var daysToStart = startDay - todayDay;
        if (daysToStart === 1) {
            summaryParts.push("明天开始 · " + shiftBrief(tom));
        } else {
            summaryParts.push("排班从 " + fmtDay(startDay) + " 开始");
            if (daysToStart > 1) summaryParts.push("还有 " + daysToStart + " 天");
        }
    } else {
        if (recentChange && recentChange.date === today) {
            summaryParts.push("今日换班：" + clip(recentChange.from, 20) + " → " + clip(shiftBrief(cur), 20));
        }
        if (cur.rest) {
            summaryParts.push(cur.override ? "今日调班为" + cur.name : "今天不排班");
        } else if (cur.hasTime) {
            summaryParts.push("今日 " + rangeText(cur));
        } else if (cur.override) {
            summaryParts.push("今日调班为" + cur.name);
        } else {
            summaryParts.push("今日" + cur.name);
        }
        if (tom.notStarted) {
            summaryParts.push("明天尚未开始");
        } else if (tom.key === cur.key) {
            summaryParts.push("明天仍是" + tom.name);
        } else if (tom.name === cur.name) {
            summaryParts.push("明天" + tom.name + (tom.hasTime ? "（" + rangeText(tom) + "）" : ""));
        } else {
            summaryParts.push("明天" + (tom.rest ? "" : "转") + tom.name + (tom.hasTime ? "（" + rangeText(tom) + "）" : ""));
        }
    }
    var summary = clip(summaryParts.join(" · "), 120);

    // 指标
    var todayValue = "尚未开始";
    if (!cur.notStarted) {
        todayValue = clip(cur.name, 22);
        if (!cur.override && cur.days > 1) todayValue += " · 第" + cur.dayInShift + "/" + cur.days + "天";
        if (cur.override) todayValue += "（调班）";
    }

    var todayTime = cur.notStarted ? "尚未开始" : (cur.hasTime ? rangeText(cur) : (cur.rest ? "全天休息" : "未设时段"));

    var tomorrowValue;
    if (tom.notStarted) {
        tomorrowValue = "尚未开始";
    } else {
        tomorrowValue = clip(tom.name, 16);
        if (tom.hasTime) tomorrowValue += " " + rangeText(tom);
        else if (tom.rest) tomorrowValue += " · 全天";
        if (tom.override) tomorrowValue += "（调班）";
    }

    var nextChangeValue = "暂无换班";
    if (cur.notStarted) {
        var startRec = shiftAt(ctx, startDay);
        nextChangeValue = "开始 · " + fmtChangeDate(startDay, todayDay) + " " + clip(startRec.name, 12);
    } else {
        var nextChange = findNextChange(ctx, todayDay, cur.key);
        if (nextChange) {
            var delta = nextChange.inDays === 1 ? "明天" : nextChange.inDays + "天后";
            nextChangeValue = delta + " · " + fmtChangeDate(nextChange.day, todayDay) + " " + clip(nextChange.rec.name, 12);
        }
    }

    var metrics = [
        { label: "今日班次", value: clip(todayValue, 32) },
        { label: "班次时间", value: clip(todayTime, 32) },
        { label: "明日班次", value: clip(tomorrowValue, 32) },
        { label: "下次换班", value: clip(nextChangeValue, 32) }
    ];

    // 近期排班列表
    var showDays = parseInt(String(settings.show_days), 10);
    if (!isFinite(showDays)) showDays = 7;
    if (showDays < 3) showDays = 3;
    if (showDays > 8) showDays = 8;

    var items = [];
    for (var i = 0; i < showDays; i++) {
        var day = todayDay + i;
        var rec = shiftAt(ctx, day);
        var itemLabel = (i === 0 ? "今天 · " : "") + fmtShort(day) + " " + weekdayCn(day);
        items.push({
            label: clip(itemLabel, 28),
            detail: recordDetail(rec),
            state: itemState(rec)
        });
    }

    // 本月统计（按当前排班规则计算）
    var ti = dayInfo(todayDay);
    var monthStart = parseDate(ti.y + "-" + pad2(ti.m) + "-01");
    var nextMonthY = ti.m === 12 ? ti.y + 1 : ti.y;
    var nextMonthM = ti.m === 12 ? 1 : ti.m + 1;
    var nextMonthStart = parseDate(nextMonthY + "-" + pad2(nextMonthM) + "-01");
    var monthCounts = {};
    var order = [];
    var countStartDay = startDay > monthStart ? startDay : monthStart;
    for (var d = countStartDay; d < nextMonthStart; d++) {
        var r = shiftAt(ctx, d);
        if (!Object.prototype.hasOwnProperty.call(monthCounts, r.name)) {
            monthCounts[r.name] = 0;
            order.push(r.name);
        }
        monthCounts[r.name] += 1;
    }
    var orderedNames = [];
    for (var si = 0; si < shifts.length; si++) {
        if (Object.prototype.hasOwnProperty.call(monthCounts, shifts[si].name) && orderedNames.indexOf(shifts[si].name) < 0) {
            orderedNames.push(shifts[si].name);
        }
    }
    for (var oi = 0; oi < order.length; oi++) {
        if (orderedNames.indexOf(order[oi]) < 0) orderedNames.push(order[oi]);
    }
    var monthBits = [];
    for (var ni = 0; ni < orderedNames.length; ni++) {
        var mn = orderedNames[ni];
        monthBits.push(clip(mn, 10) + " " + monthCounts[mn] + "天");
        if (monthBits.join(" · ").length > 110) break;
    }
    var monthLine;
    if (!monthBits.length) {
        monthLine = ti.y + "年" + ti.m + "月：尚未开始";
    } else {
        var monthPrefix = ti.y + "年" + ti.m + "月";
        if (countStartDay > monthStart) monthPrefix += "（自 " + fmtShort(countStartDay) + " 起）";
        monthLine = clip(monthPrefix + "：" + monthBits.join(" · "), 120);
    }

    var ruleBits = [];
    for (var ri = 0; ri < shifts.length; ri++) {
        ruleBits.push(clip(shifts[ri].name, 12) + shifts[ri].days + "天");
    }
    var ruleLine = clip("循环：" + ruleBits.join("→") + "（" + cycle.total + "天一轮）", 130);

    var infoBits = ["排班起点 " + fmtDay(startDay), "已记录 " + recordedDays + " 天"];
    if (overrideCount > 0) infoBits.push("调班 " + overrideCount + " 天");
    var infoLine = clip(infoBits.join(" · "), 90);

    var noteLines = [];
    if (exampleSchedule) noteLines.push("当前为示例班表，请在插件设置中改成自己的排班。");
    noteLines.push(monthLine, ruleLine, infoLine);
    var recentDay = recentChange && recentChange.date ? parseDate(recentChange.date) : null;
    if (recentChange && recentChange.date !== today && recentDay !== null && todayDay - recentDay >= 0 && todayDay - recentDay <= 30) {
        noteLines.push(clip("上次换班记录：" + clip(recentChange.from, 16) + " → " + clip(recentChange.to, 16) + "（" + recentChange.date + "）", 70));
    }
    var note = packLines(noteLines, 300);

    var tags = [
        clip(cycle.total + "天循环", 8),
        clip(ti.y + "年" + ti.m + "月", 8),
        cur.override ? "今日调班" : (cur.notStarted ? "尚未开始" : (cur.rest ? "休息日" : "工作日"))
    ];
    if (exampleSchedule) tags.push("示例排班");

    var status = {
        state: cur.notStarted ? "paused" : (cur.rest ? "idle" : "running"),
        label: label,
        summary: summary,
        metrics: metrics,
        items: items,
        note: note,
        tags: tags
    };

    var storage = {
        v: 1,
        signature: signature,
        firstSeen: firstSeen,
        lastDate: today,
        lastShift: cur.notStarted ? null : cur.name,
        lastShiftKey: cur.notStarted ? null : cur.key,
        recentChange: recentChange,
        month: ti.y + "-" + pad2(ti.m),
        monthCounts: monthCounts,
        updatedAt: nowSec
    };

    var result = { status: status, storage: storage };

    // 让刷新落在本地午夜，跨天时尽快切换班次
    if (input.tz && typeof input.tz.offset_minutes === "number") {
        var nextMidnight = Math.floor(Date.UTC(ti.y, ti.m - 1, ti.d + 1, 0, 0, 0) / 1000) - input.tz.offset_minutes * 60;
        if (nextMidnight > nowSec + 60) result.next_refresh_at = nextMidnight;
    }
    return result;
}
