// 汇率换算 · 岛仔插件（api 1 / QuickJS）
//
// 每次 refresh / action 都从头运行，只依据入参计算；
// 需要跨次记住的内容（汇率表、选中的货币对、展开的下拉列表）放进返回的 storage。
//
// 岛上一行：状态圆点 + 货币对 + 汇率（pinned.canvas，高 22）
// 展开态：左侧输入金额、右侧换算结果，画布自绘（canvas + status.page）

// 代码 → [中文名, 符号]
var CURRENCIES = {
    CNY: ["人民币", "¥"], USD: ["美元", "$"], EUR: ["欧元", "€"], JPY: ["日元", "JP¥"],
    GBP: ["英镑", "£"], HKD: ["港币", "HK$"], KRW: ["韩元", "₩"], AUD: ["澳元", "A$"],
    CAD: ["加元", "C$"], SGD: ["新加坡元", "S$"],
    TWD: ["新台币", "NT$"], MOP: ["澳门元", "MOP$"], THB: ["泰铢", "฿"], MYR: ["林吉特", "RM"],
    PHP: ["比索", "₱"], VND: ["越南盾", "₫"], INR: ["卢比", "₹"], RUB: ["卢布", "₽"],
    CHF: ["瑞郎", "CHF"], NZD: ["新西兰元", "NZ$"], SEK: ["瑞典克朗", "kr"], NOK: ["挪威克朗", "kr"],
    DKK: ["丹麦克朗", "kr"], BRL: ["雷亚尔", "R$"], MXN: ["墨西哥比索", "MX$"], TRY: ["里拉", "₺"],
    ZAR: ["兰特", "R"], AED: ["迪拉姆", "AED"], SAR: ["里亚尔", "SAR"], XAU: ["黄金", "XAU"]
};

// 小数位按计价惯例，没列出的默认 2 位
var DECIMALS = { JPY: 0, KRW: 0, VND: 0, TWD: 0, KWD: 3, BHD: 3, OMR: 3, JOD: 3, XAU: 4 };

// 下拉列表里给用户挑的常用货币
var PICKER = ["CNY", "USD", "EUR", "JPY", "GBP", "HKD", "KRW", "AUD", "CAD", "SGD"];

// 全球汇率：按世界银行名义 GDP 顺位排的前 50 个经济体货币。
// 欧元区各国共用 EUR，合并为一档，再按顺位往下补足 50 种。
var RANKING = [
    ["美国", "USD"], ["中国", "CNY"], ["欧元区", "EUR"], ["日本", "JPY"],
    ["印度", "INR"], ["英国", "GBP"], ["加拿大", "CAD"], ["巴西", "BRL"],
    ["俄罗斯", "RUB"], ["韩国", "KRW"], ["澳大利亚", "AUD"], ["墨西哥", "MXN"],
    ["印度尼西亚", "IDR"], ["沙特", "SAR"], ["土耳其", "TRY"], ["瑞士", "CHF"],
    ["波兰", "PLN"], ["中国台湾", "TWD"], ["阿根廷", "ARS"], ["瑞典", "SEK"],
    ["泰国", "THB"], ["以色列", "ILS"], ["阿联酋", "AED"], ["新加坡", "SGD"],
    ["挪威", "NOK"], ["孟加拉", "BDT"], ["越南", "VND"], ["马来西亚", "MYR"],
    ["菲律宾", "PHP"], ["丹麦", "DKK"], ["南非", "ZAR"], ["哥伦比亚", "COP"],
    ["罗马尼亚", "RON"], ["埃及", "EGP"], ["智利", "CLP"], ["巴基斯坦", "PKR"],
    ["捷克", "CZK"], ["尼日利亚", "NGN"], ["秘鲁", "PEN"], ["哈萨克斯坦", "KZT"],
    ["乌克兰", "UAH"], ["卡塔尔", "QAR"], ["科威特", "KWD"], ["摩洛哥", "MAD"],
    ["匈牙利", "HUF"], ["斯里兰卡", "LKR"], ["乌兹别克斯坦", "UZS"],
    ["肯尼亚", "KES"], ["埃塞俄比亚", "ETB"], ["加纳", "GHS"]
];

// 货币选择列表：港币、澳门元等常用币不在 50 国名单里，补在最前面，
// 后面接上 50 国名单并按代码去重，两种入口共用同一份数据。
var PICKER_ALL = (function () {
    var head = [["人民币", "CNY"], ["港币", "HKD"], ["澳门元", "MOP"]];
    var list = head.slice();
    var seen = {};
    for (var i = 0; i < head.length; i++) seen[head[i][1]] = true;
    for (var j = 0; j < RANKING.length; j++) {
        var code = RANKING[j][1];
        if (seen[code]) continue;
        seen[code] = true;
        list.push(RANKING[j]);
    }
    return list;
})();

// 颜色只用来表达状态，其余交给皮肤的中性色
var DOT_OK = "#4CD07D";
var DOT_BAD = "#F0A23A";

var CACHE_HOURS = 12;

// 金额上限，与设置项一致
var MAX_AMOUNT = 100000000;

// 默认金额：第一次进来没有设置也没有手输时用它
var DEFAULT_AMOUNT = 100;

// 金额区排版：符号右对齐贴到数字左边，数字固定从 AMOUNT_X 起。
// 输入框 rect 也从 AMOUNT_X 起，所以编辑时符号留在框外照常显示。
var AMOUNT_X = 54;
var AMOUNT_W = 106;

// ---------------------------------------------------------------- 基础

function text(value) {
    if (value === undefined || value === null) return "";
    return String(value).replace(/[\r\n\t]/g, " ").trim();
}

function pad2(n) { return n < 10 ? "0" + n : String(n); }

function toNumber(value) {
    var raw = text(value).replace(/,/g, "");
    if (!raw) return NaN;
    var n = Number(raw);
    return isFinite(n) ? n : NaN;
}

// 用户在画布里手输的金额：允许空串、逗号、空格和全角数字
function parseAmount(value) {
    var raw = text(value);
    if (!raw) return NaN;
    // 全角数字和全角句点转成半角
    raw = raw.replace(/[０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    }).replace(/[。．]/g, ".").replace(/[，,]/g, "").replace(/\s/g, "");
    if (!/^-?\d*\.?\d*$/.test(raw)) return NaN;
    var n = Number(raw);
    if (!isFinite(n) || n <= 0) return NaN;
    // 与设置项的上限保持一致，避免输入天文数字
    return n > MAX_AMOUNT ? MAX_AMOUNT : n;
}

// 三字母代码；认识的名字在 table 里，不认识的也放行，交给汇率表说话
function currencyCode(value) {
    var code = text(value).toUpperCase().replace(/\s+/g, "");
    return /^[A-Z]{3}$/.test(code) ? code : "";
}

function nameOf(code) {
    var pair = CURRENCIES[code];
    return pair ? pair[0] : code;
}

function symbolOf(code) {
    var pair = CURRENCIES[code];
    return pair && pair[1] ? pair[1] : code + " ";
}

function decimalsFor(code) {
    return DECIMALS[code] !== undefined ? DECIMALS[code] : 2;
}

function group(digits) {
    var negative = digits.charAt(0) === "-";
    if (negative) digits = digits.slice(1);
    var dot = digits.indexOf(".");
    var head = dot < 0 ? digits : digits.slice(0, dot);
    var tail = dot < 0 ? "" : digits.slice(dot);
    var out = "";
    for (var i = 0; i < head.length; i++) {
        if (i > 0 && (head.length - i) % 3 === 0) out += ",";
        out += head.charAt(i);
    }
    return (negative ? "-" : "") + out + tail;
}

function fmt(value, decimals) {
    if (!isFinite(value)) return "--";
    var floor = Math.pow(10, -decimals);
    if (value !== 0 && Math.abs(value) < floor) return "<" + floor.toFixed(decimals);
    var fixed = value.toFixed(decimals);
    if (fixed.indexOf("-0.") === 0 && Number(fixed) === 0) fixed = fixed.slice(1);
    return group(fixed);
}

// 带符号的金额，符号和数字之间不留空
function money(code, value) {
    var sign = symbolOf(code);
    var body = fmt(value, decimalsFor(code));
    // 没有专属符号的货币，代码写在数字后面
    if (sign === code + " ") return body + " " + code;
    return sign + body;
}

// 大数缩写：一万起用「万」，一亿起用「亿」，缩写后固定两位小数。
// 岛上一行放不下长数字，缩写后能稳定单行显示。
function moneyShort(code, value) {
    var sign = symbolOf(code);
    if (!isFinite(value)) return sign === code + " " ? "-- " + code : sign + "--";

    var abs = Math.abs(value);
    var body;
    if (abs >= 100000000) {
        body = (value / 100000000).toFixed(2) + "亿";
    } else if (abs >= 10000000) {
        // 一千万以上用「万」会写成 1000.00万，太长，也走「亿」
        body = (value / 100000000).toFixed(2) + "亿";
    } else if (abs >= 10000) {
        body = (value / 10000).toFixed(2) + "万";
    } else {
        // 小额结果按货币惯例保留完整小数位（日元取整、其余两位）
        body = fmt(value, decimalsFor(code));
    }

    if (sign === code + " ") return body + " " + code;
    return sign + body;
}

// 完整数值，供小字副行使用；整数不补零
function moneyFull(code, value) {
    var sign = symbolOf(code);
    // fmt 已经做过千分位，这里只去掉小数末尾的 .00
    var body = fmt(value, decimalsFor(code)).replace(/\.00$/, "");
    if (sign === code + " ") return body + " " + code;
    return sign + body;
}

function plain(code, value) {
    return fmt(value, decimalsFor(code)) + " " + code;
}

function rateText(code, value) {
    var base = decimalsFor(code);
    var abs = Math.abs(value);
    if (base > 0) return fmt(value, abs > 0 && abs < Math.pow(10, -base) ? base + 2 : base);
    return fmt(value, abs >= 100 || abs === 0 ? 2 : 4);
}

// 时间戳 → 「21:04」，按本机时区
function clockText(seconds, offsetMinutes) {
    var ms = Number(seconds);
    if (!isFinite(ms) || ms <= 0) return "";
    var offset = isFinite(Number(offsetMinutes)) ? Number(offsetMinutes) : 0;
    var d = new Date(ms * 1000 + offset * 60000);
    return pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
}

// ---------------------------------------------------------------- 取数

function rateOf(table, code) {
    if (!table) return NaN;
    var value = Number(table[code]);
    return isFinite(value) && value > 0 ? value : NaN;
}

// 表里 table[X] = 1 单位 fromBase 折合多少 X；改成相对 toBase 的表要整体除以 table[toBase]
function rebase(table, fromBase, toBase) {
    if (!table || !fromBase) return null;
    if (fromBase === toBase) return table;
    var anchor = rateOf(table, toBase);
    if (!isFinite(anchor)) return null;
    var out = {};
    for (var code in table) {
        var value = rateOf(table, code);
        if (isFinite(value)) out[code] = value / anchor;
    }
    out[toBase] = 1;
    out[fromBase] = 1 / anchor;
    return out;
}

function readSource(source) {
    if (!source || typeof source !== "object") return { state: "offline" };
    var state = text(source.status) || "offline";
    if (state !== "ready") return { state: state };
    var raw = typeof source.text === "string" ? source.text : text(source.text);
    if (!raw) return { state: "empty" };
    var json;
    try { json = JSON.parse(raw); } catch (err) { return { state: "bad-json" }; }
    if (!json || typeof json !== "object") return { state: "bad-json" };
    var rates = json.rates;
    if (!rates || typeof rates !== "object") return { state: "bad-json" };
    var base = currencyCode(json.base_code || json.base);
    if (!base) return { state: "bad-json" };
    var table = {};
    var count = 0;
    for (var key in rates) {
        var code = currencyCode(key);
        if (!code) continue;
        var value = Number(rates[key]);
        if (!isFinite(value) || value <= 0) continue;
        table[code] = value;
        count++;
    }
    if (!count) return { state: "bad-json" };
    // frankfurter 的 rates 不含基准货币本身
    if (table[base] === undefined) table[base] = 1;
    var stamp = text(json.date) || "";
    var next = Number(json.time_next_update_unix);
    return { state: "ready", base: base, table: table, stamp: stamp, nextUpdate: isFinite(next) ? next : 0 };
}

function pickSource(sources, base, keys) {
    var chosen = null;
    var failed = 0;
    for (var i = 0; i < keys.length; i++) {
        var result = readSource(sources ? sources[keys[i]] : null);
        if (result.state === "unconfigured") continue;
        if (result.state !== "ready") { failed++; continue; }
        if (chosen) continue;
        var table = rebase(result.table, result.base, base);
        if (table) chosen = { table: table, stamp: result.stamp, nextUpdate: result.nextUpdate };
    }
    return { chosen: chosen, allFailed: !chosen && failed > 0 };
}

function usableCache(previous, apiBase, nowSec) {
    if (!previous || typeof previous !== "object") return null;
    if (text(previous.apiBase).toUpperCase() !== apiBase) return null;
    var table = previous.rates;
    if (!table || typeof table !== "object") return null;
    var savedAt = Number(previous.savedAt);
    if (!isFinite(savedAt) || savedAt <= 0) return null;
    var age = (nowSec - savedAt) / 3600;
    if (age < -1 || age > CACHE_HOURS) return null;
    if (!rateOf(table, apiBase)) return null;
    return { table: table, savedAt: savedAt, stamp: text(previous.stamp) };
}

// 汇率表瘦身：数值截到 10 位小数，storage 体积小一半
function compactRates(table) {
    var out = {};
    if (!table || typeof table !== "object") return out;
    for (var code in table) {
        var value = rateOf(table, code);
        if (isFinite(value)) out[code] = Number(value.toFixed(10));
    }
    return out;
}

// ---------------------------------------------------------------- 入口

// 宿主调用：定时刷新。刷新时如果还停在输入态，就收起来，
// 免得输入框一直挂着不回到正常换算形式。
function refresh(input) {
    var data = input && typeof input === "object" ? input : {};
    var previous = data.storage && typeof data.storage === "object" ? data.storage : null;
    if (previous && previous.editing === true) {
        var next = {};
        var key;
        for (key in data) next[key] = data[key];
        next.storage = {};
        for (key in previous) next.storage[key] = previous[key];
        next.storage.editing = false;
        return compute(next);
    }
    return compute(data);
}

function action(input) {
    var data = input && typeof input === "object" ? input : {};
    var id = data.action && text(data.action.id);
    var previous = data.storage && typeof data.storage === "object" ? data.storage : {};
    var patch = {};

    if (id === "swap") {
        patch.from = currencyCode(previous.to);
        patch.to = currencyCode(previous.from);
        patch.picker = "";
    } else if (id === "pick-from" || id === "pick-to") {
        // 再点一次同一个代码就收起列表
        var side = id.slice(5);
        patch.picker = previous.picker === side ? "" : side;
    } else if (id === "pick-close") {
        patch.picker = "";
    } else if (id === "set-amount") {
        // 画布里输入的金额：能解析就记下来，解析不了就退回原来的值
        var typed = parseAmount(data.action && data.action.form && data.action.form.amount);
        patch.editing = false;
        if (isFinite(typed)) patch.amount = typed;
    } else if (id === "edit-amount") {
        // 进入输入态时数字清成 0.00，用户直接在空位上敲；
        // 再点一次则退出输入态。
        patch.editing = !previous.editing;
        if (patch.editing) patch.amount = 0;
    } else if (id === "open-ranking") {
        // 切到全球汇率
        patch.view = "ranking";
        patch.editing = false;
        patch.picker = "";
    } else if (id === "close-ranking") {
        patch.view = "";
    } else if (id === "pick-rank") {
        // 点榜单某一行：把它设为目标货币并回到主界面
        var rankCode = currencyCode(text(previous.rankPick));
        var picked = text(data.action && data.action.form && data.action.form.code);
        var chosen = rankCode || currencyCode(picked);
        if (chosen) patch.to = chosen;
        patch.view = "";
    } else if (id && id.indexOf("rank-") === 0) {
        // rank-usd 这种：直接把该行货币设为目标货币
        var code2 = currencyCode(id.slice(5));
        if (code2) patch.to = code2;
        patch.view = "";
    } else if (id && id.indexOf("set-") === 0) {
        var code = currencyCode(id.slice(4));
        var picking = text(previous.picker);
        if (code && picking === "from") patch.from = code;
        if (code && picking === "to") patch.to = code;
        patch.picker = "";
    }

    var next = {};
    var key;
    for (key in data) next[key] = data[key];
    next.storage = {};
    for (key in previous) next.storage[key] = previous[key];
    for (key in patch) {
        if (patch[key] === "" || patch[key] === false || patch[key] || patch[key] === 0) {
            next.storage[key] = patch[key];
        }
    }
    return compute(next);
}

function compute(input) {
    var data = input && typeof input === "object" ? input : {};
    var settings = data.settings || {};
    var sources = data.sources || {};
    var previous = data.storage && typeof data.storage === "object" ? data.storage : {};
    var tz = data.tz && typeof data.tz === "object" ? data.tz : {};

    var nowMs = Number(data.now);
    if (!isFinite(nowMs) || nowMs <= 0) nowMs = Date.now();
    var nowSec = Math.round(nowMs / 1000);

    // 画布内输入框是否展开
    var editing = previous.editing === true;

    // 金额优先级：画布里手输过的 > 设置项 > 默认 100
    // 输入态下 0 是合法的（用户正在输入），不能拿它去回退
    var amount = toNumber(previous.amount);
    if (!isFinite(amount)) amount = NaN;
    if (editing && isFinite(amount) && amount >= 0) {
        // 保持用户正在输入的值
    } else {
        if (!isFinite(amount) || amount <= 0) amount = toNumber(settings.amount);
        if (!isFinite(amount) || amount <= 0) amount = DEFAULT_AMOUNT;
    }
    // 存档可能被旧版本或手改弄脏，这里兜一次上限
    if (amount > MAX_AMOUNT) amount = MAX_AMOUNT;

    // 接口按设置里的基准货币取数；界面上换方向时靠本地 rebase，不必重新请求
    var apiBase = currencyCode(settings.base) || "CNY";
    var from = currencyCode(previous.from) || apiBase;
    var to = currencyCode(previous.to) || currencyCode((text(settings.to) || "JPY"));
    if (!to || to === from) to = from === "JPY" ? "USD" : "JPY";

    // 取数
    var primary = pickSource(sources, apiBase, ["latest", "alt_latest"]);
    var table = null;
    var stamp = "";
    var savedAt = 0;
    var stale = false;
    var nextRefreshAt = 0;

    if (primary.chosen) {
        table = primary.chosen.table;
        stamp = primary.chosen.stamp;
        savedAt = nowSec;
        if (primary.chosen.nextUpdate > nowSec + 60) nextRefreshAt = primary.chosen.nextUpdate + 60;
    } else {
        var cached = usableCache(previous, apiBase, nowSec);
        if (cached) {
            table = cached.table;
            stamp = cached.stamp;
            savedAt = cached.savedAt;
            stale = true;
        }
    }

    // 换成相对当前货币对的表
    var pair = table ? rebase(table, apiBase, from) : null;
    var rate = rateOf(pair, to);
    var value = isFinite(rate) ? amount * rate : NaN;
    var online = isFinite(rate) && !stale;

    var view = {
        from: from,
        to: to,
        amount: amount,
        rate: rate,
        value: value,
        stamp: stamp,
        time: clockText(savedAt, tz.offset_minutes),
        online: online,
        hasData: isFinite(rate),
        stale: stale,
        picker: text(previous.picker),
        editing: editing,
        view: text(previous.view)
    };

    var storage = {
        version: 3,
        apiBase: apiBase,
        from: from,
        to: to,
        // 手输过的金额和输入态要跨刷新保留
        amount: amount,
        editing: editing,
        picker: view.picker,
        view: view.view,
        rates: compactRates(table),
        stamp: stamp,
        savedAt: savedAt || (isFinite(Number(previous.savedAt)) ? Number(previous.savedAt) : nowSec)
    };

    // 三种界面：货币选择列表 / 全球汇率 / 主换算界面
    var canvas;
    if (view.picker) canvas = pickerCanvas(view);
    else if (view.view === "ranking") canvas = rankingCanvas(view, pair);
    else canvas = mainCanvas(view);
    var pinned = { canvas: pinnedCanvas(view) };

    var out = {
        // 状态页只放一张自绘画布，占满页内内容区
        canvas: canvas,
        status: {
            state: isFinite(rate) ? (stale ? "paused" : "succeeded") : "offline",
            // label 上限 40 字，超大金额也要截断，否则整个 status 会被判为无效
            label: (isFinite(rate) ? plain(from, amount) + " → " + plain(to, value) : "汇率暂不可用").slice(0, 40)
        },
        pinned: pinned,
        storage: storage
    };

    // 画布内输入框：key 与 canvasFields 一致。
    // set-amount 必须始终声明——宿主要靠它在 status.actions 里找到输入框的提交入口，
    // 缺了它点击就没反应；fields 才随编辑态出现。
    if (!view.picker && view.view !== "ranking") {
        out.status.actions = [
            { id: "set-amount", label: "换算" },
            { id: "edit-amount", label: "金额" }
        ];
        if (view.editing) {
            out.status.fields = [{
                key: "amount",
                label: "金额",
                max: 14,
                // 进入输入态先给 0.00，用户在原地改数字即可
                value: fieldText(view.amount)
            }];
        }
    }

    if (nextRefreshAt) out.next_refresh_at = nextRefreshAt;
    return out;
}

// 估算结果文字在给定字号下要占多宽（QuickJS 里量不到字体，按字符类别粗算）
// 中文和全角符号按一个字宽，数字/字母按 0.6，逗号点号按 0.3
function textWidth(s, size) {
    var total = 0;
    for (var i = 0; i < s.length; i++) {
        var code = s.charCodeAt(i);
        if (code > 0x2E80) total += size;
        else if (s.charAt(i) === "." || s.charAt(i) === ",") total += size * 0.3;
        else total += size * 0.6;
    }
    return total;
}

// 结果区可用宽度 180：装不下就按档降字号，最小 24
// 这样无论是「JP¥5.65万」还是「JP¥578.11万」都能完整显示，不会被截成省略号
function fitResultSize(text, maxWidth) {
    var sizes = [36, 34, 32, 30, 28, 26, 24];
    for (var i = 0; i < sizes.length; i++) {
        if (textWidth(text, sizes[i]) <= maxWidth) return sizes[i];
    }
    return sizes[sizes.length - 1];
}

// 金额显示：整数不补零（100），有小数保留有效位（88.5），最多两位
function amountText(value) {
    if (!isFinite(value) || value <= 0) return "0";
    var fixed = value.toFixed(2);
    fixed = fixed.replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
    return group(fixed);
}

// 输入框里的初值：点进来留空，用户直接敲数字，不用先删
function fieldText(value) {
    return "";
}

// ---------------------------------------------------------------- 画布：展开态

// 左：输入金额 + 源货币；右：换算结果 + 汇率。结果字号最大。
function mainCanvas(view) {
    var W = 387;
    // 输入态下金额还没定，结果位显示占位，别留着上一次的旧数误导人
    var result = view.editing ? "--" : (view.hasData ? moneyShort(view.to, view.value) : "--");
    var rateLine = view.hasData
        ? "1 " + view.from + " = " + rateText(view.to, view.rate) + " " + view.to
        : "取不到汇率，稍后自动重试";
    var stampLine = view.time
        ? view.time + (view.stamp ? " · " + view.stamp : "") + (view.stale ? " 缓存" : "")
        : (view.stamp || "");

    var nodes = [];

    // 状态圆点：绿=在线，橙=离线/缓存
    nodes.push({
        circle: [7, 16, 3.5],
        fill: view.online ? DOT_OK : DOT_BAD,
        id: "dot",
        animate: { ms: 220 }
    });
    nodes.push({ text: stampLine, at: [17, 20], size: 10, fill: "$dim", id: "time" });

    // 左栏金额。符号右对齐贴到数字左边，数字固定从 AMOUNT_X 起。
    // 输入框 rect 也从 AMOUNT_X 起，所以编辑时符号留在框外，照常可见。
    var symbolText = symbolOf(view.from).trim() || view.from;
    nodes.push({
        text: symbolText,
        at: [AMOUNT_X - 6, 56],
        size: 24,
        weight: 600,
        align: "right",
        fill: "$muted",
        max_width: AMOUNT_X - 8,
        id: "amount-symbol",
        hit: { action: "edit-amount" },
        hover: { opacity: 1, hint: "点击输入金额" }
    });
    if (!view.editing) {
        nodes.push({
            text: amountText(view.amount),
            at: [AMOUNT_X, 56],
            size: 24,
            weight: 600,
            fill: "$text",
            max_width: AMOUNT_W,
            id: "amount",
            hit: { action: "edit-amount" },
            hover: { opacity: 1, hint: "点击输入金额" }
        });
    }
    // 源货币：可点，弹出选择列表
    nodes.push({
        text: view.from,
        at: [2, 80],
        size: 13,
        fill: "$muted",
        id: "from-code",
        hit: { action: "pick-from" },
        hover: { opacity: 1, hint: "选择源货币" },
        animate: { ms: 200 }
    });
    nodes.push({ line: [2, 84, 30, 84], stroke: "$track", width: 1 });

    // 左下角：全球汇率入口，点开是 50 国货币滚动列表
    nodes.push({
        text: "全球汇率",
        at: [2, 100],
        size: 10,
        fill: "$dim",
        max_width: 34,
        id: "open-ranking",
        hit: { action: "open-ranking" },
        hover: { opacity: 1, fill: "$text", hint: "全球 50 国汇率" }
    });
    nodes.push({
        // 右侧小箭头，纯路径绘制，不依赖字体
        path: "M40 96 L44 100 L40 104",
        stroke: "$dim",
        width: 1.4,
        cap: "round",
        id: "ranking-arrow"
    });

    // 中间：互换。用画布线段画左右双向箭头，
    // 不依赖任何字体字形，避免宿主字体缺字时渲染成方块。
    nodes.push({
        // 上横线 + 左箭头
        line: [180, 50, 196, 50],
        stroke: "$muted",
        width: 1.6,
        cap: "round",
        id: "swap-line-top"
    });
    nodes.push({
        path: "M180 50 L184 47 M180 50 L184 53",
        stroke: "$muted",
        width: 1.6,
        cap: "round"
    });
    // 下横线 + 右箭头
    nodes.push({
        line: [180, 58, 196, 58],
        stroke: "$muted",
        width: 1.6,
        cap: "round"
    });
    nodes.push({
        path: "M196 58 L192 55 M196 58 L192 61",
        stroke: "$muted",
        width: 1.6,
        cap: "round"
    });
    // 点击热区盖住整个箭头
    nodes.push({
        rect: [174, 42, 28, 24],
        r: 6,
        fill: "$bg",
        opacity: 0.01,
        id: "swap",
        hit: { action: "swap" },
        hover: { opacity: 0.12, fill: "$track", hint: "互换方向" }
    });

    // 右栏：结果（字号最大）。大数走「万/亿」缩写，再按可用宽度自动收字号，
    // 双保险确保任何金额都能完整显示，不会被截成省略号。
    var RESULT_W = 180;
    var resultSize = fitResultSize(result, RESULT_W);
    nodes.push({
        text: result,
        at: [385, 56],
        size: resultSize,
        weight: 700,
        align: "right",
        fill: "$text",
        max_width: RESULT_W,
        id: "result",
        roll: true,
        animate: { ms: 260, ease: "spring" }
    });
    // 缩写时在货币代码旁补一份完整数值，想看准确数不用去别处
    var fullLine = "";
    if (view.hasData && Math.abs(view.value) >= 10000) {
        fullLine = moneyFull(view.to, view.value);
    }
    nodes.push({
        text: view.to,
        at: [385, 80],
        size: 13,
        align: "right",
        fill: "$muted",
        max_width: 60,
        id: "to-code",
        hit: { action: "pick-to" },
        hover: { opacity: 1, hint: "选择目标货币" }
    });
    if (fullLine) {
        nodes.push({
            text: fullLine,
            at: [385, 94],
            size: 10,
            align: "right",
            fill: "$dim",
            max_width: 230,
            id: "result-full"
        });
    }
    nodes.push({ line: [357, 84, 385, 84], stroke: "$track", width: 1 });

    // 底部：汇率（字号最小）
    nodes.push({
        text: rateLine,
        at: [385, fullLine ? 108 : 95],
        size: 10,
        align: "right",
        fill: "$dim",
        max_width: 220,
        id: "rate"
    });

    return { height: fullLine ? 116 : 104, nodes: nodes };
}

// ---------------------------------------------------------------- 画布：全球汇率

// 50 国货币滚动列表：每行「名次 国家 代码 / 换算结果」，
// 点一行就把它设成目标货币并回到主界面。
function rankingCanvas(view, table) {
    var W = 387;
    var ROW_H = 30;
    var VISIBLE = 6;                    // 一屏可见行数
    var HEADER = 34;                    // 顶部标题占位
    var height = HEADER + VISIBLE * ROW_H;
    var contentH = RANKING.length * ROW_H;

    var nodes = [];

    // 顶部：返回 + 标题（金额随基准货币换算）
    nodes.push({
        path: "M8 22 L3 17 L8 12",
        stroke: "$muted",
        width: 1.6,
        cap: "round",
        id: "back"
    });
    nodes.push({
        rect: [0, 4, 24, 26],
        r: 6,
        fill: "$bg",
        opacity: 0.01,
        id: "back-hit",
        hit: { action: "close-ranking" },
        hover: { opacity: 0.12, fill: "$track", hint: "返回" }
    });
    nodes.push({
        text: "全球汇率 50 国",
        at: [30, 22],
        size: 13,
        weight: 600,
        fill: "$text",
        max_width: 90,
        id: "rank-title"
    });
    nodes.push({
        text: amountText(view.amount) + " " + view.from,
        at: [W, 22],
        size: 11,
        align: "right",
        fill: "$muted",
        max_width: 120,
        id: "rank-base"
    });

    // 滚动区：30 行内容，一屏显示 6 行
    var rows = [];
    for (var i = 0; i < RANKING.length; i++) {
        var name = RANKING[i][0];
        var code = RANKING[i][1];
        var y = i * ROW_H;
        var rate = table ? rateOf(table, code) : NaN;
        var has = isFinite(rate);
        var isTarget = code === view.to;

        // 整行热区
        rows.push({
            rect: [0, y, W, ROW_H],
            r: 8,
            fill: isTarget ? "$card" : "$bg",
            opacity: isTarget ? 1 : 0.01,
            id: "row-" + code,
            hit: { action: "rank-" + code.toLowerCase() },
            hover: { opacity: 0.14, fill: "$track", hint: name }
        });
        // 名次
        rows.push({
            text: String(i + 1),
            at: [6, y + 19],
            size: 10,
            fill: "$dim",
            max_width: 20
        });
        // 国家名
        rows.push({
            text: name,
            at: [26, y + 19],
            size: 12,
            fill: isTarget ? "$text" : "$muted",
            max_width: 74
        });
        // 货币代码
        rows.push({
            text: code,
            at: [104, y + 19],
            size: 11,
            weight: 600,
            fill: "$muted",
            max_width: 38
        });
        // 换算结果
        rows.push({
            text: has ? moneyShort(code, view.amount * rate) : "--",
            at: [W - 4, y + 19],
            size: 13,
            weight: 600,
            align: "right",
            fill: has ? "$text" : "$dim",
            max_width: 150
        });
    }

    nodes.push({
        translate: [0, HEADER],
        clip: [0, 0, W, VISIBLE * ROW_H],
        scroll: { axis: "y", content: contentH },
        id: "rank-scroll",
        group: rows
    });

    return { height: height, nodes: nodes };
}

// ---------------------------------------------------------------- 画布：选择列表

// 货币选择：与全球汇率同一份 50 国名单，滚动列表。
// 每行「国家 代码」，当前选中的高亮；点一行即选定，点顶部空白收起。
function pickerCanvas(view) {
    var W = 387;
    var ROW_H = 28;
    var VISIBLE = 6;                    // 一屏可见行数
    var HEADER = 30;
    var height = HEADER + VISIBLE * ROW_H;
    var contentH = PICKER_ALL.length * ROW_H;

    var nodes = [];
    // 底色铺满，点它收起
    nodes.push({
        rect: [0, 0, W, height],
        r: 12,
        fill: "$bg",
        id: "backdrop",
        hit: { action: "pick-close" }
    });

    var pickingFrom = view.picker === "from";
    var current = pickingFrom ? view.from : view.to;

    // 顶部：返回箭头 + 正在选哪一个
    nodes.push({
        path: "M9 24 L4 19 L9 14",
        stroke: "$muted",
        width: 1.6,
        cap: "round",
        id: "picker-back"
    });
    nodes.push({
        rect: [0, 6, 24, 26],
        r: 6,
        fill: "$bg",
        opacity: 0.01,
        id: "picker-back-hit",
        hit: { action: "pick-close" },
        hover: { opacity: 0.12, fill: "$track", hint: "返回" }
    });
    nodes.push({
        text: pickingFrom ? "选择源货币" : "选择目标货币",
        at: [30, 21],
        size: 11,
        fill: "$muted",
        max_width: 100,
        id: "picker-title"
    });
    // 右侧显示当前货币，方便对照
    nodes.push({
        text: current,
        at: [W - 10, 21],
        size: 11,
        weight: 600,
        align: "right",
        fill: "$dim",
        max_width: 50,
        id: "picker-current"
    });

    var rows = [];
    for (var i = 0; i < PICKER_ALL.length; i++) {
        var name = PICKER_ALL[i][0];
        var code = PICKER_ALL[i][1];
        var y = i * ROW_H;
        var active = code === current;

        rows.push({
            rect: [4, y + 1, W - 8, ROW_H - 2],
            r: 7,
            fill: active ? "$card" : "$bg",
            opacity: active ? 1 : 0.01,
            id: "cell-" + code,
            hit: { action: "set-" + code.toLowerCase() },
            hover: { opacity: active ? 1 : 0.14, fill: "$track", hint: name }
        });
        rows.push({
            text: name,
            at: [16, y + 19],
            size: 12,
            fill: active ? "$text" : "$muted",
            max_width: 120,
            id: "name-" + code
        });
        rows.push({
            text: code,
            at: [W - 16, y + 19],
            size: 11,
            weight: 600,
            align: "right",
            fill: active ? "$text" : "$dim",
            max_width: 44,
            id: "code-" + code
        });
    }

    nodes.push({
        translate: [0, HEADER],
        clip: [0, 0, W, VISIBLE * ROW_H],
        scroll: { axis: "y", content: contentH },
        id: "picker-scroll",
        group: rows
    });

    return { height: height, nodes: nodes };
}

// ---------------------------------------------------------------- 画布：岛上收起态

// 只放一组「货币对 + 汇率」，宽高都很省
function pinnedCanvas(view) {
    var W = 124;
    var nodes = [];

    nodes.push({
        circle: [6, 11, 3],
        fill: view.online ? DOT_OK : DOT_BAD,
        id: "pdot"
    });
    nodes.push({
        text: view.from + "/" + view.to,
        at: [14, 15],
        size: 11,
        fill: "$muted",
        id: "pcode"
    });
    nodes.push({
        // 汇率本身超过一万的（越南盾等小额币）也缩写成万，否则会撑爆宽度
        text: view.hasData
            ? (Math.abs(view.rate) >= 10000
                ? (view.rate / 10000).toFixed(2) + "万"
                : rateText(view.to, view.rate))
            : "--",
        at: [W - 4, 15],
        size: 13,
        weight: 600,
        align: "right",
        fill: "$text",
        max_width: 62,
        id: "prate",
        // 收起态只有 22px 高，宿主不支持在这里做动画，翻动留给展开态
        roll: true
    });

    return { width: W, height: 22, nodes: nodes };
}
