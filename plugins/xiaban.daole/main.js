// 下班倒计时 · 岛仔插件（独立状态页 + 自绘详情）
// 设置按令时分组，每组三项：上午上班时间、午休时间段、下午下班时间；
// 再配上冬令时 / 夏令时各自的开始日期（MM-DD），按当前日期自动切换。
// 页面进度条分上午段与下午段，用两种色块区分，中间午休留空。
// 小岛常驻只显示剩余时长，不显示时间点。
// 基于岛仔官方 date-countdown 模板改写，保留原 MIT 许可（见 LICENSE）。

var DEFAULT_WINTER_WORK = 9 * 60;
var DEFAULT_WINTER_LUNCH = { start: 12 * 60, end: 13 * 60 };
var DEFAULT_WINTER_OFF = 17 * 60 + 30;

var DEFAULT_SUMMER_WORK = 9 * 60;
var DEFAULT_SUMMER_LUNCH = { start: 12 * 60, end: 13 * 60 + 30 };
var DEFAULT_SUMMER_OFF = 18 * 60;

var PAGE_HEIGHT = 168;
var TRACK_X = 8;
var TRACK_Y = 112;
var TRACK_H = 8;
var TRACK_W = 371;
// 状态强调色：工作日蓝 / 休息日暖橙，全页强调元素统一取这两个常量，不在别处硬编码色值
var WORKDAY_ACCENT = '#4C8DFF';
var RESTDAY_ACCENT = '#FF8A4C';

// 字号基准（v1.5.0：整体放大一级）
var SIZE_MODE_LABEL = 11.5;
var SIZE_CAPTION = 13;
// 左栏大数字号分两态取值：工作日读数由短（"7:30"/"30"）撑大字号，休息日文案较长故略收
var SIZE_BIG_WORKDAY = 36;
var SIZE_BIG_REST = 28;
var SIZE_SUB = 14;
var SIZE_FOOT = 13;
var SIZE_DATE = 11;
var SIZE_ROW = 14;
var SIZE_SMALL = 10;
var LEFT_TEXT_W = 160;

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function trimText(v) { return typeof v === 'string' ? v.replace(/^\s+|\s+$/g, '') : ''; }

// 粗估文本像素宽度：中日韩字符按 1em，数字/字母按 0.56em，空格按 0.28em
function estimateTextWidth(text, size) {
    var s = typeof text === 'string' ? text : '';
    var w = 0;
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 32) w += 0.28;
        else if (c > 127) w += 1;
        else w += 0.56;
    }
    return w * size;
}

// 缩字号时预留 10% 余量：估算宽度偏乐观（真实字形略宽于 0.56em/1em 的粗估），
// 收到恰好等于 maxWidth 时渲染端仍会判定超宽而加省略号，故按 FIT_SAFETY 折算可用宽度
var FIT_SAFETY = 0.9;
function fitTextSize(text, size, maxWidth) {
    var limit = maxWidth * FIT_SAFETY;
    var w = estimateTextWidth(text, size);
    if (!(w > limit) || !(w > 0)) return size;
    var s = Math.floor(size * limit / w * 10) / 10;
    return s < 12 ? 12 : s;
}

// 解析 MM-DD（也容忍 M/D、M.D、M月D日），非法返回 null
function parseMonthDay(raw) {
    var s = trimText(raw);
    if (!s) return null;
    var m = s.match(/^(\d{1,2})\s*(?:-|\/|\.|月)\s*(\d{1,2})/);
    if (!m) return null;
    var mo = parseInt(m[1], 10), d = parseInt(m[2], 10);
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var probe = new Date(Date.UTC(2001, mo - 1, d));
    if (probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
    return { m: mo, d: d };
}

// 单个时间点 -> 当天分钟数；支持 9:00 / 09:00 / 0900 / 900 / 9
function toClock(raw) {
    var s = trimText(raw).replace(/：/g, ':').replace(/\s+/g, '');
    if (!s) return null;
    var h, mi;
    if (s.indexOf(':') >= 0) {
        var p = s.split(':');
        if (p.length !== 2) return null;
        h = parseInt(p[0], 10);
        mi = parseInt(p[1], 10);
    } else {
        if (!/^\d{1,4}$/.test(s)) return null;
        var n = parseInt(s, 10);
        if (s.length <= 2) { h = n; mi = 0; }
        else { h = Math.floor(n / 100); mi = n % 100; }
    }
    if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
    return h * 60 + mi;
}

// 时间点字符串，非法时用默认值
function parseClock(raw, fallback) {
    var v = toClock(raw);
    return v === null ? fallback : v;
}

// 午休时间段：接受 "12:00-13:00" / "12:00~13:30" / "12:00 13:00" / "1200-1330"
function parseSpan(raw, fallback) {
    var s = trimText(raw).replace(/：/g, ':');
    if (!s) return { start: fallback.start, end: fallback.end };
    var toks = s.match(/\d{1,2}\s*:\s*\d{1,2}|\d{1,4}/g);
    if (!toks || toks.length < 2) return { start: fallback.start, end: fallback.end };
    var a = toClock(toks[0]);
    var b = toClock(toks[1]);
    if (a === null || b === null || b <= a) return { start: fallback.start, end: fallback.end };
    return { start: a, end: b };
}

function dayOfYear(y, m, d) {
    return Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
}

function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

// 把起始日折算成“今天之前最近一次”的日序号；还没到就退到上一年
function lastStartDoy(md, y, todayDoy) {
    if (!md) return null;
    var doy = dayOfYear(y, md.m, md.d);
    if (doy > todayDoy) doy -= isLeap(y) ? 366 : 365;
    return doy;
}

function clockText(minutes) {
    var m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
}

function humanSpan(minutes) {
    var total = Math.max(0, Math.round(minutes));
    var h = Math.floor(total / 60), mi = total % 60;
    if (h > 0 && mi > 0) return h + ' 小时 ' + mi + ' 分';
    if (h > 0) return h + ' 小时';
    return mi + ' 分';
}

// 小岛常驻读数按时分秒：把总秒数格式化为两位时分秒 HH:MM:SS（小时补零到两位，超 99 小时按实际位数）
function secSpan(seconds) {
    var total = Math.max(0, Math.floor(seconds));
    var h = Math.floor(total / 3600), mi = Math.floor((total % 3600) / 60), se = total % 60;
    var hs = h < 10 ? '0' + h : '' + h;
    return hs + ':' + pad2(mi) + ':' + pad2(se);
}

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// —— 休息日（未勾选为工作日的星期几 + 法定节假日）——
// holidays.json 支持三种写法：YYYY-MM-DD 单日、YYYY-MM-DD~YYYY-MM-DD 区间、MM-DD 任意年份
var REST_LOOKAHEAD = 30;
// 假期最后一天（次日即开工）从当天 15:00 起，小岛常驻切为上班倒计时
var LEAVE_SWITCH_MIN = 15 * 60;

// 设置项「工作日」：一周七天多选，1=周一 … 7=周日，形如 "1,2,3,4,5"
// 缺省与解析不到任何合法值时回退默认周一至周五（1–5），永不抛错
var WORKDAYS_DEFAULT = '1,2,3,4,5';
// 设置项「参考法定节假日」：默认开启；关闭时只按 workdays 勾选判定
var USE_HOLIDAYS_DEFAULT = true;
// 找休息日的最大回溯天数（只勾少数几天时最近的休息日可能隔得很远）
var REST_SEARCH_DAYS = 400;

function parseDayToken(raw) {
    var s = trimText(raw).replace(/年|月/g, '-').replace(/日|号/g, '').replace(/[\/\.]/g, '-').replace(/\s+/g, '');
    if (!s) return null;
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    var y = null, mo, d;
    if (m) { y = parseInt(m[1], 10); mo = parseInt(m[2], 10); d = parseInt(m[3], 10); }
    else {
        m = s.match(/^(\d{1,2})-(\d{1,2})$/);
        if (!m) return null;
        mo = parseInt(m[1], 10); d = parseInt(m[2], 10);
    }
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var probe = new Date(Date.UTC(y === null ? 2001 : y, mo - 1, d));
    if (probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
    return { y: y, m: mo, d: d };
}

// 清单 -> 区间数组；kind 为 abs（带年份，按绝对日期比较）或 md（只有月日，每年重复）
function buildDayRanges(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i++) {
        var raw = list[i];
        if (typeof raw !== 'string') continue;
        var parts = raw.split(/[~～]/);
        var a = parseDayToken(parts[0]);
        if (!a) continue;
        var b = parts.length > 1 ? parseDayToken(parts[1]) : null;
        if (!b) b = a;
        var kind = (a.y === null && b.y === null) ? 'md' : 'abs';
        var k1, k2;
        if (kind === 'md') {
            k1 = a.m * 100 + a.d;
            k2 = b.m * 100 + b.d;
        } else {
            var ay = a.y === null ? (b.y === null ? 2000 : b.y) : a.y;
            var by = b.y === null ? ay : b.y;
            k1 = ay * 10000 + a.m * 100 + a.d;
            k2 = by * 10000 + b.m * 100 + b.d;
            if (k1 > k2) { var tmp = k1; k1 = k2; k2 = tmp; }
        }
        out.push({ kind: kind, k1: k1, k2: k2 });
    }
    return out;
}

function dayRangeHit(r, y, m, d) {
    if (r.kind === 'abs') {
        var k = y * 10000 + m * 100 + d;
        return k >= r.k1 && k <= r.k2;
    }
    var md = m * 100 + d;
    if (r.k1 <= r.k2) return md >= r.k1 && md <= r.k2;
    return md >= r.k1 || md <= r.k2; // 跨年区间，如 12-28~01-03
}

function listHit(list, y, m, d) {
    if (!list || !list.length) return false;
    for (var i = 0; i < list.length; i++) {
        if (dayRangeHit(list[i], y, m, d)) return true;
    }
    return false;
}

// 解析失败或无数据时 ready=false，静默降级为「仅按工作日勾选判定」
// input.data 传入的 holidays.json 已是对象，同时兼容 JSON 文本
function parseHolidays(raw) {
    var cal = { rests: [], works: [], ready: false };
    var obj = null;
    if (raw && typeof raw === 'object') {
        obj = raw;
    } else if (typeof raw === 'string' && trimText(raw)) {
        try { obj = JSON.parse(raw); } catch (e) { return cal; }
    } else {
        return cal;
    }
    if (!obj || typeof obj !== 'object') return cal;
    var hasRest = Array.isArray(obj.rests);
    var hasWork = Array.isArray(obj.works);
    if (!hasRest && !hasWork) return cal;
    if (hasRest) cal.rests = buildDayRanges(obj.rests);
    if (hasWork) cal.works = buildDayRanges(obj.works);
    cal.ready = true;
    return cal;
}

// 设置项「工作日」解析：返回长度 8 的布尔数组，下标 1=周一 … 7=周日（下标 0 不用）
// 兼容 "1,2,3,4,5"、"1,2,3,4,5,6,7"、空格、中文逗号/顿号/分号、重复值与乱序；
// 空值或全部非法时静默回退默认周一至周五（1–5），任何情况都不抛错
function parseWorkdays(raw) {
    var mask = [false, false, false, false, false, false, false, false];
    var fill = function (text) {
        var parts = String(text).replace(/[，、;；\/|]+/g, ',').replace(/\s+/g, ',').split(',');
        var hit = 0;
        for (var i = 0; i < parts.length; i++) {
            var t = trimText(parts[i]);
            if (!/^[1-7]$/.test(t)) continue; // 只接受单个数字 1–7，其余（含 abc、0、8、9）一律忽略
            var n = parseInt(t, 10);
            if (!mask[n]) { mask[n] = true; hit++; }
        }
        return hit;
    };
    var hit = fill(raw === null || raw === undefined ? '' : raw);
    if (!hit) fill(WORKDAYS_DEFAULT);
    return mask;
}

// 设置项「参考法定节假日」解析：默认开启，只有明确填 false/0/no/off/否 才关闭，永不抛错
function parseUseHolidays(raw) {
    if (raw === true || raw === false) return raw;
    var t = trimText(String(raw === null || raw === undefined ? '' : raw)).toLowerCase();
    if (!t) return USE_HOLIDAYS_DEFAULT;
    if (t === 'false' || t === '0' || t === 'no' || t === 'off' || t === 'n' || t === '否') return false;
    return true;
}

// 判定顺序（优先级从高到低，必须严格保持）：
//   1. works 调休补班日 —— 强制算工作日，即使未勾选该星期几、即使是法定节假日
//   2. rests 法定节假日 —— 强制算休息日，即使勾选了该星期几
//   3. workdays 勾选 —— 勾选的日子算工作日，未勾选的算休息日
// workdays 为 parseWorkdays 的解析结果（下标 1=周一 … 7=周日）
function isWorkday(cal, y, m, d, workdays) {
    if (cal && listHit(cal.works, y, m, d)) return true;
    if (cal && listHit(cal.rests, y, m, d)) return false;
    var wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=周日 … 6=周六
    var idx = wd === 0 ? 7 : wd; // 转成 1=周一 … 7=周日
    return !!(workdays && workdays[idx]);
}

// 相对某天偏移 k 天的日期
function shiftDay(y, m, d, k) {
    var t = new Date(Date.UTC(y, m - 1, d) + k * 86400000);
    return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

// 向后找最近的工作日（不含当天）；30 天内找不到按 7 天兜底
function nextWorkdayInfo(cal, y, m, d, workdays) {
    for (var k = 1; k <= REST_LOOKAHEAD; k++) {
        var p = shiftDay(y, m, d, k);
        if (isWorkday(cal, p.y, p.mo, p.d, workdays)) return { gap: k, y: p.y, mo: p.mo, d: p.d };
    }
    var fb = shiftDay(y, m, d, 7);
    return { gap: 7, y: fb.y, mo: fb.mo, d: fb.d };
}

// 向后找最近的休息日（不含当天）；找不到返回 null
function nextRestDayInfo(cal, y, m, d, workdays) {
    for (var k = 1; k <= REST_SEARCH_DAYS; k++) {
        var p = shiftDay(y, m, d, k);
        if (!isWorkday(cal, p.y, p.mo, p.d, workdays)) return { gap: k, y: p.y, mo: p.mo, d: p.d };
    }
    return null;
}

// 假期第 N 天：从今天往前回溯连续休息日天数（含今天，遇到工作日即停）
function restStreakDays(cal, y, m, d, workdays) {
    var n = 0;
    for (var k = 0; k < REST_SEARCH_DAYS; k++) {
        var p = shiftDay(y, m, d, -k);
        if (!isWorkday(cal, p.y, p.mo, p.d, workdays)) n++;
        else break;
    }
    return n;
}

// 指定日期所属令时的班次（判定规则与原实现一致）
function scheduleAt(s, y, mo, d) {
    var doy = dayOfYear(y, mo, d);
    var winterDoy = lastStartDoy(parseMonthDay(s.winter_start), y, doy);
    var summerDoy = lastStartDoy(parseMonthDay(s.summer_start), y, doy);
    var isSummer;
    if (winterDoy === null && summerDoy === null) isSummer = mo >= 5 && mo <= 9;
    else if (winterDoy === null) isSummer = true;
    else if (summerDoy === null) isSummer = false;
    else isSummer = summerDoy > winterDoy;

    var workMin, lunchStart, lunchEnd, offMin;
    if (isSummer) {
        workMin = parseClock(s.summer_work_start, DEFAULT_SUMMER_WORK);
        var sl = parseSpan(s.summer_lunch, DEFAULT_SUMMER_LUNCH);
        lunchStart = sl.start; lunchEnd = sl.end;
        offMin = parseClock(s.summer_off, DEFAULT_SUMMER_OFF);
    } else {
        workMin = parseClock(s.winter_work_start, DEFAULT_WINTER_WORK);
        var wl = parseSpan(s.winter_lunch, DEFAULT_WINTER_LUNCH);
        lunchStart = wl.start; lunchEnd = wl.end;
        offMin = parseClock(s.winter_off, DEFAULT_WINTER_OFF);
    }
    if (!(offMin > workMin)) {
        workMin = isSummer ? DEFAULT_SUMMER_WORK : DEFAULT_WINTER_WORK;
        offMin = workMin + 8 * 60;
    }
    return {
        isSummer: isSummer,
        mode: isSummer ? 'summer' : 'winter',
        modeLabel: isSummer ? '夏令时' : '冬令时',
        workMin: workMin,
        lunchStart: lunchStart,
        lunchEnd: lunchEnd,
        offMin: offMin
    };
}

// 休息日大字：2 天 3 小时 / 3 小时 20 分 / 40 分
function restSpanText(total) {
    var t = Math.max(0, Math.round(total));
    var days = Math.floor(t / 1440);
    var h = Math.floor((t % 1440) / 60);
    var mi = t % 60;
    if (days > 0) return days + ' 天' + (h > 0 ? ' ' + h + ' 小时' : '');
    if (h > 0) return h + ' 小时' + (mi > 0 ? ' ' + mi + ' 分' : '');
    return mi + ' 分';
}

function computeState(input) {
    input = input || {};
    var s = input.settings || {};
    var tz = input.tz || {};
    var prev = (input.storage && typeof input.storage === 'object') ? input.storage : null;

    // 节假日数据随包内置，无需授权：plugin.json 的 data 声明后由宿主通过 input.data 交付
    var cal = parseHolidays(input.data ? input.data['holidays.json'] : null);
    // 设置项「参考法定节假日」关闭时置空，判定退化为纯按 workdays 勾选
    if (!parseUseHolidays(s.use_holidays)) cal = { rests: [], works: [], ready: false };
    var sourceReady = cal.ready;

    var title = trimText(s.title) || '下班';
    // 设置项「工作日」：一周七天多选，勾选为工作日、未勾选为休息日（优先级低于调休补班日与法定节假日）
    var workdays = parseWorkdays(s.workdays);
    var offTz = (typeof tz.offset_minutes === 'number') ? tz.offset_minutes : 480;
    var nowMs = (typeof input.now === 'number' && isFinite(input.now)) ? input.now : Date.now();

    // 沙箱内的时区可能不是本地时区，统一用 now + 时区偏移后按 UTC 读法取本地时间
    var local = new Date(nowMs + offTz * 60000);
    var y = local.getUTCFullYear();
    var mo = local.getUTCMonth() + 1;
    var d = local.getUTCDate();
    var curMin = local.getUTCHours() * 60 + local.getUTCMinutes();
    // 秒级读数用：当天本地时间的总秒数（时区沿用上面的 offTz，不写死 UTC+8）
    var curSec = curMin * 60 + local.getUTCSeconds();
    var todayDoy = dayOfYear(y, mo, d);

    // 每个令时共三项：上午上班时间、午休时间段、下午下班时间（跨令时判定统一在 scheduleAt 里）
    var sch = scheduleAt(s, y, mo, d);
    var isSummer = sch.isSummer;
    var mode = sch.mode;
    var modeLabel = sch.modeLabel;
    var workMin = sch.workMin;
    var lunchStart = sch.lunchStart;
    var lunchEnd = sch.lunchEnd;
    var offMin = sch.offMin;

    var remain = offMin - curMin;

    // 午休分段：只有落在班次内且顺序合法时才启用，否则退化成单条进度条
    var split = lunchStart > workMin && lunchEnd > lunchStart && lunchStart < offMin;
    if (split && lunchEnd > offMin) lunchEnd = offMin;

    var spanTotal = offMin - workMin;
    if (!(spanTotal > 0)) spanTotal = 8 * 60;

    var effectiveTotal = split ? (lunchStart - workMin) + (offMin - lunchEnd) : spanTotal;
    if (!(effectiveTotal > 0)) { split = false; effectiveTotal = spanTotal; }

    var elapsed;
    if (curMin <= workMin) elapsed = 0;
    else if (curMin >= offMin) elapsed = effectiveTotal;
    else if (!split) elapsed = curMin - workMin;
    else if (curMin <= lunchStart) elapsed = curMin - workMin;
    else if (curMin <= lunchEnd) elapsed = lunchStart - workMin;
    else elapsed = (lunchStart - workMin) + (curMin - lunchEnd);
    elapsed = clamp(elapsed, 0, effectiveTotal);

    var progress = effectiveTotal > 0 ? elapsed / effectiveTotal : 0;

    var phase;
    if (curMin < workMin) phase = 'before';
    else if (split && curMin >= lunchStart && curMin < lunchEnd) phase = 'lunch';
    else if (remain > 0) phase = 'working';
    else if (remain === 0) phase = 'now';
    else phase = 'done';

    // 两个色段的已过进度（各自 0—1）
    var morningShare = split ? clamp((clamp(curMin, workMin, lunchStart) - workMin) / Math.max(1, lunchStart - workMin), 0, 1) : 0;
    var afternoonShare = split ? clamp((clamp(curMin, lunchEnd, offMin) - lunchEnd) / Math.max(1, offMin - lunchEnd), 0, 1) : 0;
    var singleShare = split ? 0 : clamp(elapsed / Math.max(1, spanTotal), 0, 1);

    var caption, big, pinText, hint, rangeText;
    // 小岛常驻读数是否为秒级倒计时：为真时把结束时刻交给宿主 countdown 绑定，
    // 由宿主本地每秒渲染 HH:MM:SS；插件刷新粒度最短 60 秒（manifest refreshSeconds 下限），
    // 自拼的秒数串在两次刷新之间不会跳动，必须走绑定
    var pinSecTick = false;
    // 当前阶段的结束时刻，单位「本地当日秒数」；返回前换算成 epoch 秒交给绑定
    var pinTargetSec = 0;
    if (phase === 'before') {
        caption = clockText(workMin) + ' 开工，还没到点';
        big = '未开始';
        pinText = secSpan(workMin * 60 - curSec);
        pinSecTick = true;
        pinTargetSec = workMin * 60;
        hint = '距上班 ' + humanSpan(workMin - curMin);
        rangeText = '上午';
    } else if (phase === 'lunch') {
        caption = '午休中 · 距离' + title;
        big = humanSpan(remain);
        pinText = secSpan(lunchEnd * 60 - curSec);
        pinSecTick = true;
        pinTargetSec = lunchEnd * 60;
        hint = clockText(lunchEnd) + ' 开始下午班';
        rangeText = '午休';
    } else if (phase === 'working') {
        caption = '距离' + title;
        big = humanSpan(remain);
        pinText = secSpan(offMin * 60 - curSec);
        pinSecTick = true;
        pinTargetSec = offMin * 60;
        hint = '今日已过 ' + Math.round(progress * 100) + '%';
        rangeText = curMin < lunchStart ? '上午' : '下午';
    } else if (phase === 'now') {
        caption = '到点了';
        big = '可以走了';
        pinText = '到点下班';
        hint = '就是现在';
        rangeText = '下午';
    } else {
        caption = '已经' + title;
        big = humanSpan(-remain);
        pinText = '已' + title;
        hint = '今天辛苦了';
        rangeText = '下班后';
    }

    // 今天休息：显示距下一个工作日上班（开工）的总时长
    var restday = !isWorkday(cal, y, mo, d, workdays);
    var footText = '';
    if (restday) {
        phase = 'restday';
        var nw = nextWorkdayInfo(cal, y, mo, d, workdays);
        var gap = nw.gap;
        var ny = nw.y, nm = nw.mo, nd = nw.d;
        var nextWork = scheduleAt(s, ny, nm, nd).workMin; // 该工作日可能落在另一令时，取其上班时间
        var totalMin = Math.max(0, gap * 1440 + nextWork - curMin);
        var nextWeek = WEEK[new Date(Date.UTC(ny, nm - 1, nd)).getUTCDay()];
        caption = '今天休息';
        big = restSpanText(totalMin);
        hint = (gap === 1 ? '明天' : nextWeek) + ' ' + clockText(nextWork) + ' 上班';
        // 假期最后一天 15:00 起，小岛改为距明天上班的秒级倒计时；其余休息日只显示「休息」
        if (gap === 1 && curMin >= LEAVE_SWITCH_MIN) {
            pinText = secSpan(gap * 1440 * 60 + nextWork * 60 - curSec);
            pinSecTick = true;
            pinTargetSec = gap * 1440 * 60 + nextWork * 60;
        } else {
            pinText = '休息';
            pinSecTick = false;
        }
        rangeText = '休息';
        remain = totalMin;
        // 底部：假期第 N 天（从今天往前数连续休息日天数，含今天）；清单缺失无法回溯时退化为「假期中」
        var streak = sourceReady ? restStreakDays(cal, y, mo, d, workdays) : 0;
        footText = streak >= 1 ? '假期第 ' + streak + ' 天' : '假期中';
    } else {
        // 工作日底部：距放假天数。起点 = 休息段前一个工作日的下班时刻（按该工作日令时取）
        var firstRest = shiftDay(y, mo, d, 1);
        var startMin = null, startGap = 0;
        if (!isWorkday(cal, firstRest.y, firstRest.mo, firstRest.d, workdays)) {
            startMin = offMin; // 明天就放假，起点是今天的下班时刻
            startGap = 0;
        } else {
            var nr = nextRestDayInfo(cal, y, mo, d, workdays);
            if (nr) {
                var lastWork = shiftDay(y, mo, d, nr.gap - 1);
                startMin = scheduleAt(s, lastWork.y, lastWork.mo, lastWork.d).offMin;
                startGap = nr.gap - 1;
            }
        }
        if (startMin === null) footText = '假期未知';
        else {
            var leftMin = startGap * 1440 + startMin - curMin;
            footText = leftMin <= 0 ? '已放假' : '距放假 ' + Math.ceil(leftMin / 1440) + ' 天';
        }
    }

    var note;
    if (prev && !restday) {
        if (prev.mode && prev.mode !== mode) note = '已切到' + modeLabel + '，' + clockText(offMin) + ' 下班';
        else if (typeof prev.remain === 'number' && prev.remain > 0 && remain <= 0) note = '到点了，今天可以走了';
    }

    // 结束时刻换算成 epoch 秒：now 的 epoch 秒减去本地当日已过秒数，即本地午夜基准
    var pinTargetAt = pinSecTick ? (Math.floor(nowMs / 1000) - curSec + pinTargetSec) : 0;

    return {
        title: title,
        mode: mode,
        modeLabel: modeLabel,
        offMin: offMin,
        workMin: workMin,
        lunchStart: lunchStart,
        lunchEnd: lunchEnd,
        split: split,
        remain: remain,
        phase: phase,
        progress: progress,
        morningShare: morningShare,
        afternoonShare: afternoonShare,
        singleShare: singleShare,
        caption: caption,
        big: big,
        pinText: pinText,
        hint: hint,
        rangeText: rangeText,
        footText: footText,
        offText: clockText(offMin),
        workText: clockText(workMin),
        lunchText: clockText(lunchStart) + '–' + clockText(lunchEnd),
        dateLabel: mo + '月' + d + '日 ' + WEEK[local.getUTCDay()],
        note: note,
        curMin: curMin,
        curSec: curSec,
        pinSecTick: pinSecTick,
        pinTargetAt: pinTargetAt,
        restday: restday,
        sourceReady: sourceReady,
        day: y + '-' + pad2(mo) + '-' + pad2(d)
    };
}

// 进度条横坐标：按当天班次跨度映射
function xAt(st, minute) {
    var span = st.offMin - st.workMin;
    if (!(span > 0)) span = 8 * 60;
    return TRACK_X + TRACK_W * clamp((minute - st.workMin) / span, 0, 1);
}

function toCanvas(st) {
    var nodes = [];
    var dim = st.phase === 'done' || st.phase === 'now' || st.phase === 'restday';
    var resting = st.phase === 'restday';
    // 状态色：工作日蓝 / 休息日暖橙；大字、副行、底部行、右栏高亮统一取 accent
    var accent = resting ? RESTDAY_ACCENT : WORKDAY_ACCENT;
    var accentFill = dim ? '$muted' : accent;
    var curMin = (typeof st.curMin === 'number') ? st.curMin : st.offMin - st.remain;

    // 左栏 · 令时徽标（外环 + 内点）+ 标签
    nodes.push({ circle: [13, 14, 5.2], stroke: accentFill, width: 1.4, opacity: 0.5 });
    var badgeDot = { circle: [13, 14, 2.6], fill: accentFill };
    if (!dim) badgeDot.glow = accent;
    nodes.push(badgeDot);
    nodes.push({ text: st.modeLabel, at: [22, 18], size: SIZE_MODE_LABEL, weight: 650, fill: accentFill, max_width: 120 });

    // 左栏 · 说明文案
    nodes.push({ text: st.caption, at: [8, 46], size: SIZE_CAPTION, fill: '$muted', max_width: LEFT_TEXT_W });

    // 左栏 · 大数字读数
    if (resting) {
        // 休息日：大字是到下一个工作日下班的天数跨度，超长文案等比缩字号以免溢出左栏；原单位行改为下一个工作日说明
        var restBigSize = fitTextSize(st.big, SIZE_BIG_REST, LEFT_TEXT_W);
        nodes.push({ text: st.big, at: [8, 90], size: restBigSize, weight: 800, fill: accent, max_width: LEFT_TEXT_W });
        nodes.push({ text: st.hint, at: [8, 110], size: SIZE_SUB, fill: accent, max_width: LEFT_TEXT_W });
    } else {
        var mins;
        if (st.phase === 'before') mins = st.workMin - curMin;
        else if (st.phase === 'working' || st.phase === 'lunch') mins = st.remain;
        else if (st.phase === 'now') mins = 0;
        else mins = -st.remain;
        if (!(mins >= 0)) mins = 0;

        var hh = Math.floor(mins / 60);
        var mm = mins % 60;
        var bigValue = hh > 0 ? hh + ':' + pad2(mm) : '' + mm;
        var unitText = hh > 0 ? '小时 : 分钟' : '分钟';

        var bigSize = fitTextSize(bigValue, SIZE_BIG_WORKDAY, LEFT_TEXT_W);
        nodes.push({ text: bigValue, at: [8, 90], size: bigSize, weight: 800, fill: accent, max_width: LEFT_TEXT_W });
        nodes.push({ text: unitText, at: [8, 110], size: SIZE_SUB, fill: accent, max_width: LEFT_TEXT_W });
    }

    // 左栏 · 底部一行（有状态提示优先展示，否则展示距放假天数 / 假期第 N 天）
    nodes.push({ text: st.note ? st.note : (st.footText || ''), at: [8, 150], size: SIZE_FOOT, fill: accent, max_width: LEFT_TEXT_W });

    // 右栏 · 日期星期
    nodes.push({ text: st.dateLabel, at: [379, 18], size: SIZE_DATE, fill: '$muted', align: 'right', max_width: 190 });

    // 右栏 · 竖轴
    nodes.push({ line: [172, 38, 172, 144], stroke: '$muted', width: 1, cap: 'round' });

    // 右栏 · 分段节点（三段 / 未分段两段）
    var rows;
    if (st.split) {
        var morningLive = !resting && curMin >= st.workMin && curMin < st.lunchStart;
        var lunchLive = !resting && curMin >= st.lunchStart && curMin < st.lunchEnd;
        var afternoonLive = !resting && curMin >= st.lunchEnd && curMin < st.offMin;

        rows = [
            { y: 46, name: '上午', span: st.workText + '–' + clockText(st.lunchStart), live: morningLive, color: accent, passed: !resting && curMin >= st.lunchStart },
            { y: 92, name: '午休', span: st.lunchText, live: lunchLive, color: '$muted', passed: !resting && curMin >= st.lunchEnd },
            { y: 138, name: '下午', span: clockText(st.lunchEnd) + '–' + st.offText, live: afternoonLive, color: accent, passed: !resting && curMin >= st.offMin }
        ];
    } else {
        rows = [
            { y: 60, name: '上班', span: st.workText + '–' + st.offText, live: !resting && curMin >= st.workMin && curMin < st.offMin, color: accent, passed: !resting && curMin >= st.offMin },
            { y: 120, name: '下班后', span: st.offText + ' 之后', live: !resting && curMin >= st.offMin, color: '$muted', passed: false }
        ];
    }

    for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var rowFill = row.live ? row.color : '$muted';
        // 节点区分三种状态：当前进行中 = 实心 + 光晕；已过 = 实心；未到（含休息日全部）= 空心
        if (!resting && row.live) {
            nodes.push({ circle: [172, row.y - 4, 4], fill: accent, glow: accent });
        } else if (!resting && row.passed) {
            nodes.push({ circle: [172, row.y - 4, 4], fill: accent });
        } else {
            nodes.push({ circle: [172, row.y - 4, 4], stroke: '$muted', width: 1.4 });
        }
        nodes.push({ text: row.name, at: [186, row.y], size: SIZE_ROW, weight: row.live ? 800 : 650, fill: rowFill, max_width: 60 });
        nodes.push({ text: row.span, at: [379, row.y], size: SIZE_ROW, align: 'right', fill: '$muted', max_width: 170 });
    }

    // 底部 · 横跨整页的进度条（休息日完全不绘制）
    if (!resting) {
        var barProgress = st.progress;
        if (!(barProgress >= 0)) barProgress = 0;
        if (barProgress > 1) barProgress = 1;
        nodes.push({ rect: [8, 160, 371, 5], r: 2.5, fill: accent, opacity: 0.18 });
        if (barProgress > 0) {
            nodes.push({ rect: [8, 160, 371 * barProgress, 5], r: 2.5, fill: accent });
        }
        var barKnob = { circle: [8 + 371 * barProgress, 162.5, 3.2], fill: '#FFFFFF', stroke: accent, width: 1.6 };
        if (!dim) barKnob.glow = accent;
        nodes.push(barKnob);
    }

    // 右栏 · 时间轴下方小字：工作日展示今日已过进度（原在左栏底部），休息日不显示
    if (!resting && st.hint) {
        nodes.push({ text: st.hint, at: [379, 150], size: SIZE_SMALL, fill: '$muted', align: 'right', max_width: 190 });
    }

    return { height: PAGE_HEIGHT, nodes: nodes };
}

// 小岛常驻只显示剩余时长，不显示下班时间点
function toPinned(st) {
    var resting = st.phase === 'restday';
    // 小岛常驻文本跟随状态色：休息日暖橙；工作日强调蓝，已下班/午休/当前时刻沿用弱化的灰
    var dim = st.phase === 'lunch' || st.phase === 'done' || st.phase === 'now' || resting;
    var color = resting ? RESTDAY_ACCENT : (dim ? '$muted' : WORKDAY_ACCENT);
    var nodes = [{ circle: [5, 11, 2.8], fill: color }];
    if (st.pinTargetAt > 0) {
        // 秒级读数交给宿主 countdown 绑定，由宿主本地每秒渲染 HH:MM:SS，
        // 不依赖插件的 60 秒刷新节拍。
        // text 必须是占位符：宿主靠把节点里的 {绑定名} 替换成绑定值来渲染，
        // 写成真实读数就不会替换，读数退回静态、不再跳动。
        // 绑定名取 6 位数字（不是 'pin' 这类短文）：占位符 {073000} 共 8 个字符，
        // 与 HH:MM:SS 读数等长，宿主替换后不会因为占位符过短而撑不开画布。
        // 宽度改为固定 68（起点 x=11 + 读数实测 50~56），不再开 fit_width：
        // 宿主对带 binds 的画布按占位符字面宽度测出的值偏大，会在右侧留白，
        // 固定 68 可让读数右端紧贴画布边缘。
        return {
            canvas: {
                width: 68,
                binds: {
                    '073000': { countdown: { target_at: st.pinTargetAt, format: 'HH:mm:ss' } }
                },
                nodes: nodes.concat([
                    { id: '073000', text: '{073000}', at: [11, 16], size: 13, weight: 700, fill: color, max_width: 56 }
                ])
            }
        };
    }
    return {
        canvas: {
            width: 68,
            nodes: nodes.concat([
                { text: st.pinText, at: [11, 16], size: 13, weight: 700, fill: color, max_width: 56 }
            ])
        }
    };
}

function refresh(input) {
    var st = computeState(input);
    var nowMs = (typeof input.now === 'number' && isFinite(input.now)) ? input.now : Date.now();
    // 插件侧刷新维持分钟级：宿主的 countdown 绑定自己每秒渲染秒数，
    // 且宿主会把 next_refresh_at 夹到「本次刷新 + refreshSeconds」下限，秒级请求不会生效
    var nextRefreshAt = (Math.floor(nowMs / 60000) + 1) * 60;
    return {
        canvas: toCanvas(st),
        pinned: toPinned(st),
        next_refresh_at: nextRefreshAt,
        storage: {
            day: st.day,
            mode: st.mode,
            workMin: st.workMin,
            offMin: st.offMin,
            remain: st.remain,
            restday: st.restday === true,
            sourceReady: st.sourceReady === true,
            updatedAt: nowMs
        }
    };
}
