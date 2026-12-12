// 星期显示补丁 · 岛仔插件
// 卡片显示「今日星期几」，逢公历节日、农历传统节日、二十四节气或自定义纪念日时追加名称。

var WEEK_NAMES = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
// 强调色用字面色值：$accent 令牌在常驻画布和日历标注里不生效
var ACCENT = "#2FAE8C";

// 公历固定节日，键为「月-日」
var FIXED_FESTIVALS = {
    "01-01": "元旦",
    "02-14": "情人节",
    "03-08": "妇女节",
    "03-12": "植树节",
    "04-01": "愚人节",
    "05-01": "劳动节",
    "05-04": "青年节",
    "06-01": "儿童节",
    "07-01": "建党节",
    "08-01": "建军节",
    "09-10": "教师节",
    "10-01": "国庆节",
    "10-31": "万圣夜",
    "11-11": "双十一",
    "12-24": "平安夜",
    "12-25": "圣诞节"
};

// 农历传统节日，键为「月-日」，闰月重复的月份不算
var LUNAR_FESTIVALS = {
    "1-1": "春节",
    "1-15": "元宵节",
    "2-2": "龙抬头",
    "5-5": "端午节",
    "7-7": "七夕",
    "7-15": "中元节",
    "8-15": "中秋节",
    "9-9": "重阳节",
    "12-8": "腊八节"
};

var LUNAR_MONTHS = ["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"];
var LUNAR_DAYS = [
    "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
    "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
    "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"
];

// 1900-2098 年农历月长表：低 4 位闰月月份，4-15 位各月大小（1 为 30 天），第 16 位为闰月大小
var LUNAR_INFO = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, 0x04ae0, 0x0a5b6,
    0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, 0x04970, 0x0a4b0, 0x0b4b5, 0x06a50,
    0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, 0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60,
    0x186e3, 0x092e0, 0x1c8d7, 0x0c950, 0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2,
    0x0a950, 0x0b557, 0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, 0x096d0, 0x04dd5,
    0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, 0x095b0, 0x049b0, 0x0a974, 0x0a4b0,
    0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, 0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58,
    0x05ac0, 0x0ab60, 0x096d5, 0x092e0, 0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0,
    0x092d0, 0x0cab5, 0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, 0x05aa0, 0x076a3,
    0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, 0x0b5a0, 0x056d0, 0x055b2, 0x049b0,
    0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, 0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6,
    0x0ea50, 0x06aa0, 0x1a6c4, 0x0aae0, 0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0,
    0x0a6d0, 0x055d4, 0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, 0x0e968, 0x0d520,
    0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150
];

var LUNAR_BASE_YEAR = 1900;
var LUNAR_BASE_MS = Date.UTC(1900, 0, 31);
var DAY_MS = 86400000;
var BEIJING_OFFSET_MS = 8 * 3600000;

// 二十四节气按太阳黄经排列，每 15 度一个
var TERMS = [
    { lon: 0, name: "春分" },
    { lon: 15, name: "清明" },
    { lon: 30, name: "谷雨" },
    { lon: 45, name: "立夏" },
    { lon: 60, name: "小满" },
    { lon: 75, name: "芒种" },
    { lon: 90, name: "夏至" },
    { lon: 105, name: "小暑" },
    { lon: 120, name: "大暑" },
    { lon: 135, name: "立秋" },
    { lon: 150, name: "处暑" },
    { lon: 165, name: "白露" },
    { lon: 180, name: "秋分" },
    { lon: 195, name: "寒露" },
    { lon: 210, name: "霜降" },
    { lon: 225, name: "立冬" },
    { lon: 240, name: "小雪" },
    { lon: 255, name: "大雪" },
    { lon: 270, name: "冬至" },
    { lon: 285, name: "小寒" },
    { lon: 300, name: "大寒" },
    { lon: 315, name: "立春" },
    { lon: 330, name: "雨水" },
    { lon: 345, name: "惊蛰" }
];

function pad2(n) {
    return n < 10 ? "0" + n : "" + n;
}

// 解析 YYYY-MM-DD，返回年月日数字；失败返回 null
function parseDate(text) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(text || "").trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return { year: y, month: mo, day: d };
}

// 农历年长度、闰月、各月天数
function lunarLeapMonth(year) {
    return LUNAR_INFO[year - LUNAR_BASE_YEAR] & 0xF;
}

function lunarMonthDays(year, month) {
    return (LUNAR_INFO[year - LUNAR_BASE_YEAR] >> (16 - month)) & 1 ? 30 : 29;
}

function lunarLeapDays(year) {
    if (!lunarLeapMonth(year)) return 0;
    return (LUNAR_INFO[year - LUNAR_BASE_YEAR] >> 16) & 1 ? 30 : 29;
}

function lunarYearDays(year) {
    var total = 0;
    for (var m = 1; m <= 12; m++) total += lunarMonthDays(year, m);
    return total + lunarLeapDays(year);
}

// 公历转农历，超出表范围时返回 null
function toLunar(date) {
    var offset = Math.round((Date.UTC(date.year, date.month - 1, date.day) - LUNAR_BASE_MS) / DAY_MS);
    if (offset < 0) return null;
    var year = LUNAR_BASE_YEAR;
    var last = LUNAR_BASE_YEAR + LUNAR_INFO.length - 1;
    while (year <= last) {
        var yearLen = lunarYearDays(year);
        if (offset < yearLen) break;
        offset -= yearLen;
        year += 1;
    }
    if (year > last) return null;
    var leap = lunarLeapMonth(year);
    for (var m = 1; m <= 12; m++) {
        var days = lunarMonthDays(year, m);
        if (offset < days) return { year: year, month: m, day: offset + 1, leap: false, days: days };
        offset -= days;
        if (leap === m) {
            var leapDays = lunarLeapDays(year);
            if (offset < leapDays) return { year: year, month: m, day: offset + 1, leap: true, days: leapDays };
            offset -= leapDays;
        }
    }
    return null;
}

// 农历写法，例如「冬月廿五」「闰六月初一」
function lunarText(lunar) {
    if (!lunar) return "";
    return (lunar.leap ? "闰" : "") + LUNAR_MONTHS[lunar.month - 1] + "月" + LUNAR_DAYS[lunar.day - 1];
}

// 农历节日，除夕按腊月最后一天判断
function lunarFestival(lunar) {
    if (!lunar || lunar.leap) return "";
    if (lunar.month === 12 && lunar.day === lunar.days) return "除夕";
    return LUNAR_FESTIVALS[lunar.month + "-" + lunar.day] || "";
}

// 太阳视黄经（度），低精度公式，误差约 0.01 度
function sunLongitude(ms) {
    var n = ms / DAY_MS + 2440587.5 - 2451545.0;
    var L = 280.460 + 0.9856474 * n;
    var g = (357.528 + 0.9856003 * n) * Math.PI / 180;
    var lon = L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g);
    return ((lon % 360) + 360) % 360;
}

// 求某年某个节气的北京时间日期，返回 "MM-DD"
function termDate(year, lon) {
    // 春分约在 3 月 20 日（一年第 79 天），按黄经粗估起点；跨年时折回年初
    var doy = 79 + lon / 0.9856474;
    if (doy > 366) doy -= 365.25;
    var ms = Date.UTC(year, 0, 1) + (doy - 1) * DAY_MS;
    for (var i = 0; i < 8; i++) {
        var diff = ((lon - sunLongitude(ms) + 540) % 360) - 180;
        ms += (diff / 0.9856474) * DAY_MS;
    }
    var beijing = new Date(ms + BEIJING_OFFSET_MS);
    return pad2(beijing.getUTCMonth() + 1) + "-" + pad2(beijing.getUTCDate());
}

// 当年落在今天的节气
function solarTermOf(year, mmdd) {
    for (var i = 0; i < TERMS.length; i++) {
        if (termDate(year, TERMS[i].lon) === mmdd) return TERMS[i].name;
    }
    return "";
}

// 按星期推算的浮动节日
function floatingFestival(year, month, day, weekday) {
    if (month === 5 && weekday === 0 && day > 7 && day <= 14) return "母亲节";
    if (month === 6 && weekday === 0 && day > 14 && day <= 21) return "父亲节";
    if (month === 11 && weekday === 4 && day > 21 && day <= 28) return "感恩节";
    return "";
}

// 自定义纪念日：支持 MM-DD 每年重复，或 YYYY-MM-DD 只算当年
function customFestival(name, dateText, date) {
    var label = String(name || "").trim();
    if (!label) return "";
    var raw = String(dateText || "").trim()
        .replace(/年/g, "-").replace(/月/g, "-").replace(/日/g, "")
        .replace(/[./]/g, "-");
    var full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
    if (full) {
        return Number(full[1]) === date.year && Number(full[2]) === date.month && Number(full[3]) === date.day
            ? label : "";
    }
    var md = /^(\d{1,2})-(\d{1,2})$/.exec(raw);
    if (md && Number(md[1]) === date.month && Number(md[2]) === date.day) return label;
    return "";
}

function refresh(input) {
    var settings = (input && input.settings) || {};
    var today = (input && input.today) || "";
    var date = parseDate(today);

    if (!date) {
        var now = new Date();
        date = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
        today = date.year + "-" + pad2(date.month) + "-" + pad2(date.day);
    }

    var weekday = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
    var mmdd = pad2(date.month) + "-" + pad2(date.day);
    var lunar = toLunar(date);
    var names = [];

    function add(name) {
        if (name && names.indexOf(name) < 0) names.push(name);
    }

    var showFestival = String(settings.show_festival) !== "false";
    var showLunarFestival = String(settings.show_lunar_festival) !== "false";

    // 公历节日、浮动节日、二十四节气、自定义纪念日
    if (showFestival) {
        add(FIXED_FESTIVALS[mmdd]);
        add(floatingFestival(date.year, date.month, date.day, weekday));
        add(solarTermOf(date.year, mmdd));
        if (String(settings.custom_on) === "true") {
            add(customFestival(settings.custom_name, settings.custom_date, date));
        }
    }
    // 农历传统节日单独受「显示农历节日」控制
    if (showFestival && showLunarFestival) {
        add(lunarFestival(lunar));
    }

    var weekdayText = WEEK_NAMES[weekday];
    // 农历也有单独开关，关掉后没有节日的那天就什么都不标注
    var lunarName = String(settings.show_lunar) === "false" ? "" : lunarText(lunar);
    // 日历标注位：有节日标节日，平常标农历；都取不到就留空，当天不标注
    var trail = names.length ? names.join("、") : lunarName;

    // 常驻位用画布画：节日走强调色，农历走次要色（令牌 $accent 在常驻画布不生效，用字面色值）
    var nodes = [
        { icon: "calendar", rect: [2, 4, 14, 14], stroke: ACCENT, width: 1.15, cap: "round" },
        { text: weekdayText, at: [21, 15], size: 11, fill: "$text", weight: 700 }
    ];
    if (trail) {
        nodes.push({
            text: trail, at: [58, 15], size: 10, weight: 700,
            fill: names.length ? ACCENT : "$muted", max_width: 74
        });
    }

    return {
        // 日程标注：文字由宿主播在电脑当天日期下方
        marker: trail,
        pinned: { canvas: { width: 132, fit_width: true, nodes: nodes } },
        status: { state: "succeeded", label: weekdayText },
        canvas: dayCanvas(date, weekday, lunarName, names),
        storage: {
            date: today,
            weekday: WEEK_NAMES[weekday],
            lunar: lunarText(lunar),
            festivals: names,
            sameDay: !!(input && input.storage && input.storage.date === today)
        }
    };
}

// 状态详情页：左边星期，下面公历与农历，右边节日
function dayCanvas(date, weekday, lunarName, names) {
    var nodes = [
        { rect: [0, 0, 387, 96], r: 12, fill: "$card" },
        { text: WEEK_NAMES[weekday], at: [20, 47], size: 26, weight: 800, fill: "$text" },
        { text: date.year + " 年 " + date.month + " 月 " + date.day + " 日"
            + (lunarName ? " · 农历" + lunarName : ""), at: [20, 70], size: 11, fill: "$muted" }
    ];
    if (names.length) {
        nodes.push({
            text: names.join("、"), at: [367, 47], size: 13, weight: 700,
            align: "right", fill: ACCENT, max_width: 210
        });
    }
    return { height: 96, nodes: nodes };
}