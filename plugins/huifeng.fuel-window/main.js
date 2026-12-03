/**
 * 今日油价 · 岛仔插件
 * 全国 31 省 92/95/98/0# 最高零售限价、历次调价窗口的真实价格曲线、
 * 全国比价排行、下一轮调价窗口与机构测算区间。
 * 数据源：今日油价查询（当前价）、金投网（机构测算）、东方财富（分省调价历史）。
 */

const DAY = 86400000;
const PAGE_SIZE = 8;
const PROVINCES = [
    "北京", "上海", "天津", "重庆", "广东", "浙江", "江苏", "山东", "四川", "河南",
    "湖北", "湖南", "福建", "安徽", "河北", "陕西", "辽宁", "黑龙江", "山西", "江西",
    "云南", "贵州", "广西", "海南", "内蒙古", "吉林", "甘肃", "新疆", "宁夏", "青海", "西藏"
];
const GRADES = {
    "92": { label: "92#", field: "p92", diesel: false },
    "95": { label: "95#", field: "p95", diesel: false },
    "98": { label: "98#", field: "p98", diesel: false },
    "0": { label: "0#", field: "d0", diesel: true }
};
const RANGES = [
    { key: "3m", label: "3月", months: 3 },
    { key: "6m", label: "6月", months: 6 },
    { key: "all", label: "今年", months: 0 }
];
const COLORS = {
    up: "#E5484D",
    down: "#1F9D63",
    warn: "#D97706"
};

// 2026 年剩余窗口取自已公布的调价日历，2027 年按十个工作日推算。
// 插件运行时无法核对发改委公告，所以文案统一写「预计」，不说「确定」。
const WINDOWS = [
    { date: "2026-12-10" },
    { date: "2026-12-24" }
].concat([
    "2027-01-08", "2027-01-22", "2027-02-04", "2027-02-25", "2027-03-11",
    "2027-03-25", "2027-04-09", "2027-04-23", "2027-05-11", "2027-05-25",
    "2027-06-08", "2027-06-23", "2027-07-07", "2027-07-21", "2027-08-04",
    "2027-08-18", "2027-09-01", "2027-09-16", "2027-09-29", "2027-10-19",
    "2027-11-02", "2027-11-16", "2027-11-30", "2027-12-14", "2027-12-28"
].map(date => ({ date: date })));

/* ---------- 基础工具 ---------- */

function text(value, x, y, size, options) {
    return Object.assign({ text: String(value), at: [x, y], size: size }, options || {});
}

function money(value) {
    return Number(value).toFixed(2);
}

function textWidth(value, size) {
    let width = 0;
    for (const char of String(value)) {
        width += /[0-9A-Za-z.%+\-–]/.test(char) ? 0.58 : 1;
    }
    return width * size;
}

function fitSize(value, width, preferred, minimum) {
    const raw = textWidth(value, preferred);
    if (raw <= width) return preferred;
    return Math.max(minimum || 8, Math.floor((width / raw) * preferred));
}

function monthDay(iso) {
    return iso ? iso.slice(5, 7) + "/" + iso.slice(8, 10) : "";
}

/** 轴上的短日期，去掉前导零，省出横向空间给更多刻度 */
function shortDay(iso) {
    return iso ? Number(iso.slice(5, 7)) + "/" + Number(iso.slice(8, 10)) : "";
}

/* ---------- 数据解析 ---------- */

/** 解析今日油价查询的全国表格 */
function parsePriceTable(html) {
    const rows = [];
    const seen = {};
    const anchor = /<td[^>]*>\s*北京\s*<\/td>/.exec(html);
    const first = anchor ? anchor.index : -1;
    // 从北京所在的那张表开头扫：省份顺序变了也不会漏掉排在它前面的行
    const tableStart = first >= 0 ? html.lastIndexOf("<table", first) : -1;
    const start = tableStart >= 0 ? tableStart : first >= 0 ? html.lastIndexOf("<tr", first) : -1;
    const tableEnd = first >= 0 ? html.indexOf("</table>", first) : -1;
    const chunk = start >= 0 ? html.slice(start, tableEnd > 0 ? tableEnd : start + 24000) : html;
    const cell = "<td[^>]*>\\s*";
    const pattern = new RegExp("<tr[^>]*>\\s*" + cell + "([^<]{2,6}?)\\s*</td>\\s*" +
        cell + "([0-9.]+)\\s*</td>\\s*" + cell + "([0-9.]+)\\s*</td>\\s*" +
        cell + "([0-9.]+)\\s*</td>\\s*" + cell + "([0-9.]+)\\s*</td>", "g");
    let match;
    while ((match = pattern.exec(chunk)) !== null) {
        const name = match[1].trim();
        if (!PROVINCES.includes(name) || seen[name]) continue;
        const row = {
            name: name,
            p92: Number(match[2]),
            p95: Number(match[3]),
            p98: Number(match[4]),
            d0: Number(match[5])
        };
        if (row.p92 > 0 && row.p95 > 0 && row.p98 > 0 && row.d0 > 0) {
            seen[name] = true;
            rows.push(row);
        }
    }
    let stampAt = html.indexOf("oil-price-update-time");
    if (stampAt < 0) stampAt = html.indexOf("更新时间");
    const stamp = stampAt >= 0 ? html.slice(stampAt, stampAt + 160) : "";
    const updated = /(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/.exec(stamp);
    return { rows: rows, updatedAt: updated ? updated[1] : "" };
}

/** 从金投网首页标题解析「油价预计上调 75 元/吨」 */
/**
 * 从金投网页面取机构测算。
 * 标题括号里的日期是文章发布日，用它判断这条测算属于哪一轮：
 * 只认「本轮窗口当天」到「窗口前 12 天」之间的条目。
 * 更早的属于上一轮，更晚的属于下一轮，宁可显示待更新，也不能把别轮的幅度安到本轮。
 */
function parseForecast(html, windowDate) {
    if (!windowDate) return null;
    const windowValue = Date.parse(windowDate);
    const year = Number(windowDate.slice(0, 4));
    const items = [];
    let cursor = -1;
    while ((cursor = html.indexOf("油价预计", cursor + 1)) >= 0) {
        const body = /油价预计\s*(上调|下调|搁浅)\s*(?:(\d+(?:\.\d+)?)\s*元\/吨)?/.exec(html.slice(cursor, cursor + 80));
        if (!body) continue;
        // 标题必须来自包含这段文字的那个 <a>，否则会把上一条链接的日期安到这一条上
        const tagStart = html.lastIndexOf("<a", cursor);
        const tagEnd = tagStart >= 0 ? html.indexOf(">", tagStart) : -1;
        const closeAt = html.indexOf("</a>", cursor);
        const title = tagStart >= 0 && tagEnd > tagStart && tagEnd < cursor && closeAt > cursor
            ? (/title="([^"]*)"/.exec(html.slice(tagStart, tagEnd + 1)) || ["", ""])[1]
            : "";
        const date = /\((\d{1,2})月(\d{1,2})日\)/.exec(title);
        if (!date) continue;
        const month = Number(date[1]);
        const day = Number(date[2]);
        if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
        // 标题不带年份：先按窗口年份补，跨年的条目（1 月窗口配 12 月文章）再折回上一年
        let slot = Date.UTC(year, month - 1, day);
        if (slot > windowValue + 60 * DAY) slot = Date.UTC(year - 1, month - 1, day);
        items.push({
            direction: body[1],
            amount: body[2] ? Number(body[2]) : 0,
            slot: slot,
            month: month,
            day: day
        });
        if (items.length >= 12) break;
    }
    if (!items.length) return null;

    // 同一轮里取最新的一条，避免旧文重复出现
    let match = null;
    for (const item of items) {
        const age = (windowValue - item.slot) / DAY;
        if (age < 0 || age > 12) continue;
        if (!match || item.slot > match.slot) match = item;
    }
    if (!match) return null;
    return {
        direction: match.direction,
        amount: match.amount,
        date: match.month + "月" + match.day + "日"
    };
}

/** 解析东方财富的分省调价历史，返回 { 省份: [{date,p92,p95,d0}] } 日期升序 */
function parseHistory(raw) {
    if (!raw) return null;
    let payload;
    try {
        payload = JSON.parse(String(raw));
    } catch (error) {
        return null;
    }
    const body = payload && payload.result;
    const list = body && Array.isArray(body.data) ? body.data : null;
    if (!list || !list.length) return null;
    const bucket = {};
    for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const city = String(item.CITYNAME || "").trim();
        const date = String(item.DIM_DATE || "").slice(0, 10);
        if (date.length !== 10 || !PROVINCES.includes(city)) continue;
        const row = {
            date: date,
            p92: Number(item.V92) || 0,
            p95: Number(item.V95) || 0,
            d0: Number(item.V0) || 0
        };
        if (row.p92 <= 0 && row.p95 <= 0) continue;
        (bucket[city] || (bucket[city] = [])).push(row);
    }
    const result = {};
    for (const city of Object.keys(bucket)) {
        const seen = {};
        const rows = bucket[city].filter(row => (seen[row.date] ? false : (seen[row.date] = true)));
        rows.sort((left, right) => left.date < right.date ? -1 : 1);
        if (rows.length >= 3) result[city] = rows;
    }
    return Object.keys(result).length ? result : null;
}

/**
 * 把某省历史整理成当前油品的价格序列，价格一律取来源原始值，不做整体平移。
 * 历史表没有 98# 字段，98# 由 compute 按 95# 的本轮生效价推算，这里不处理。
 */
function buildSeries(rows, gradeKey) {
    if (!rows || rows.length < 3 || gradeKey === "98") return [];
    const field = gradeKey === "0" ? "d0" : gradeKey === "92" ? "p92" : "p95";
    const series = rows
        .filter(row => row[field] > 0)
        // 零售价只到分，来源偶尔给出多位小数，统一到 2 位后再参与比较
        .map(row => ({ date: row.date, price: Math.round(row[field] * 100) / 100 }));
    return series.length >= 3 ? series : [];
}

/**
 * 按生效日期确定轮次。两个来源各有自己的时间：
 * - 历史行的 DIM_DATE 是生效日（当天 00:00 起执行）；
 * - 报价表的「更新时间」是采集时刻，采集日早于今天说明这份报价还是上一轮的。
 * 规则：
 * - 历史已录入今天：原值就是本轮生效价，任何情况下都不覆盖；报价表不是今天采集的，涨跌按历史算，
 *   两份都属于今天却对不上，说明判断不了，干脆不出涨跌；
 * - 历史还没录入今天：报价与末条不同，说明历史漏了这次变动，把报价接到末端；
 *   价格没变又逢窗口日，新价还没出来，不出涨跌，采集日早于今天的报价也不补点；
 * - 今天正是窗口日但报价未更新：新价未生效，不出本轮涨跌；
 * - 其余情况取历史末条相对前一轮的幅度（那是最近一轮的真实调价）；
 * - 末条超过 20 天（来源停更）不出涨跌，只在有更新的报价时补一个当前点。
 */
function resolveRound(series, today, price, options) {
    const opts = options || {};
    const live = price > 0 ? price : null;
    const last = series.length ? series[series.length - 1] : null;
    // 没有采集日期时按「可用于今天」处理，保持旧数据源的兼容性
    const fresh = opts.priceDate ? opts.priceDate === today : true;
    if (!last || last.date > today) return { series: series, delta: null, price: live };

    const prev = series.length >= 2 ? series[series.length - 2] : null;

    if (last.date === today) {
        if (live === null || Math.abs(live - last.price) < 0.005) {
            return { series: series, delta: prev ? last.price - prev.price : null, price: last.price };
        }
        // 报价表采集日早于今天：它还是上一轮的价格，按历史的生效价走
        if (!fresh) {
            return { series: series, delta: prev ? last.price - prev.price : null, price: last.price };
        }
        // 两份都属于本轮却对不上：判断不了哪份是现行价，原值不动、不出本轮涨跌，
        // 主价格跟曲线末端统一取历史生效价，避免「价格 8.02、曲线末端 8.60」自相矛盾
        return { series: series, delta: null, price: last.price };
    }

    const age = Math.round((Date.parse(today) - Date.parse(last.date)) / DAY);

    // 报价与历史末条不同：历史还没收录这次变动，把报价接到末端。
    // 采集日比末条新就按采集日描点，避免把昨天采集的价标成今天。
    if (live !== null && Math.abs(live - last.price) >= 0.005) {
        const at = opts.priceDate && opts.priceDate > last.date && opts.priceDate <= today ? opts.priceDate : today;
        return {
            series: series.concat([{ date: at, price: live, live: true }]),
            // 来源停更超过 20 天时只补当前价，不把这段变化算成「上一轮」
            delta: age > 20 ? null : live - last.price,
            price: live
        };
    }

    if (age > 20) return { series: series, delta: null, price: live };

    // 价格没变又是窗口日：新价还没出来，不出涨跌；只有今天采集的报价才补一个平点
    if (opts.pending) {
        return {
            series: fresh && live !== null ? series.concat([{ date: today, price: live, live: true }]) : series,
            delta: null,
            price: live
        };
    }

    return { series: series, delta: prev ? last.price - prev.price : null, price: live };
}

/** 历史已给出本轮生效价时，主价格也要跟着它走，否则会出现「价格 8.20、涨跌 +0.40」的矛盾 */
function withPrice(row, field, value) {
    if (!row || !(value > 0) || Math.abs(row[field] - value) < 0.005) return row;
    const copy = Object.assign({}, row);
    copy[field] = value;
    return copy;
}

function sliceSeries(series, range, today) {
    if (!series.length) return [];
    const config = RANGES.find(item => item.key === range);
    if (!config || !config.months) return series;
    const limit = Date.parse(today) - config.months * 30 * DAY;
    const picked = series.filter(point => Date.parse(point.date) >= limit);
    return picked.length >= 3 ? picked : series.slice(-3);
}

function normalizeProvince(value) {
    const name = String(value || "").trim().replace(/省|市|自治区|维吾尔|壮族|回族|特别行政区/g, "");
    if (PROVINCES.includes(name)) return name;
    const found = PROVINCES.find(province => name.indexOf(province) === 0 || province.indexOf(name) === 0);
    return found || "";
}

function nextWindow(today) {
    for (const window of WINDOWS) {
        if (window.date >= today) return window;
    }
    return null;
}

function nationalStats(rows, field, region, override) {
    const valueFor = row => row.name === region && override > 0 ? override : row[field];
    const values = rows.map(row => ({ name: row.name, value: valueFor(row) })).filter(item => item.value > 0);
    if (!values.length) return null;
    const sorted = rows
        .filter(row => valueFor(row) > 0)
        .sort((left, right) => valueFor(right) - valueFor(left))
        .map(row => Object.assign({}, row, { value: valueFor(row) }));
    const total = values.reduce((sum, item) => sum + item.value, 0);
    const index = sorted.findIndex(item => item.name === region);
    return {
        avg: total / values.length,
        max: sorted[0],
        min: sorted[sorted.length - 1],
        rank: index + 1,
        total: values.length,
        sorted: sorted
    };
}

function forecastLiter(amount, diesel) {
    if (!amount) return null;
    return {
        low: amount / (diesel ? 1250 : 1400),
        high: amount / (diesel ? 1050 : 1100)
    };
}

function riskOf(forecast) {
    if (!forecast) return { label: "", tone: "muted" };
    if (forecast.direction === "搁浅") return { label: "搁浅", tone: "muted" };
    if (!forecast.amount) return { label: "幅度待公布", tone: "muted" };
    const gap = Math.round(forecast.amount) - 50;
    if (gap >= 0) {
        return { label: "超调价线 " + gap + " 元/吨", tone: forecast.direction === "上调" ? "up" : "down" };
    }
    return { label: "距调价线 " + Math.abs(gap) + " 元/吨", tone: "warn" };
}

/* ---------- 状态计算 ---------- */

// 数据源在同一进程里通常不变，解析结果按内容签名缓存，切页/切油品时不再重复解析
const PARSED = {};

/**
 * 数据源每轮刷新都是全新文本，判断「是否同一份」只能靠内容比对；
 * 首尾采样会漏掉中间的改价（审核实测 8.20→8.60 读不到），全文哈希又要多花几十毫秒。
 * 解析本身只要十几毫秒，这里直接解析，只在同一轮里按文本引用复用一次结果。
 */
function memo(kind, text, build) {
    const slot = PARSED[kind];
    if (slot && slot.text === text) return slot.value;
    const value = build();
    PARSED[kind] = { text: text, value: value };
    return value;
}

function compute(input) {
    const source = input || {};
    const settings = source.settings || {};
    const storage = source.storage || {};
    const sources = source.sources || {};
    // 宿主传入的时间戳做了上下限保护：极端值会让 Date 溢出，直接抛错整页白掉
    const rawNow = Number(source.now);
    const now = Number.isFinite(rawNow)
        ? Math.min(Math.max(rawNow, Date.UTC(2000, 0, 1)), Date.UTC(2100, 0, 1))
        : Date.now();
    // 调价窗口和当晚提醒都按北京时间判断，不跟随宿主系统时区
    const offset = 480;
    const today = new Date(now + offset * 60000).toISOString().slice(0, 10);
    const window = nextWindow(today);

    const pricesText = sources.prices && sources.prices.status === "ready" ? String(sources.prices.text || "") : "";
    const parsed = pricesText ? memo("prices", pricesText, () => parsePriceTable(pricesText)) : null;

    const forecastText = sources.forecast && sources.forecast.status === "ready" ? String(sources.forecast.text || "") : "";
    const forecast = forecastText && window
        ? memo("forecast", window.date + "#" + forecastText, () => parseForecast(forecastText, window.date))
        : null;

    const historyText = sources.history && sources.history.status === "ready" ? String(sources.history.text || "") : "";
    const history = historyText ? memo("history", historyText, () => parseHistory(historyText)) : null;

    const rows = parsed ? parsed.rows : [];

    // 设置改了就以设置为准，点选列表才是临时覆盖；地区没有报价时如实显示「暂无」，不擅自换成别的省
    const baseRegion = normalizeProvince(settings.province) || "北京";
    const baseGrade = GRADES[settings.grade] ? settings.grade : "92";
    const sameBase = storage.baseRegion === baseRegion && storage.baseGrade === baseGrade;
    const picked = sameBase ? storage.pickRegion : "";
    const pickedGrade = sameBase ? storage.pickGrade : "";

    const region = PROVINCES.includes(picked) ? picked : baseRegion;

    const gradeKey = GRADES[pickedGrade] ? pickedGrade : baseGrade;
    const grade = GRADES[gradeKey];

    const currentRow = rows.find(row => row.name === region) || null;
    const livePrice = currentRow ? currentRow[grade.field] : null;
    // 报价表的采集日：和历史行的生效日分开判断，谁属于本轮一目了然
    const priceDate = parsed && parsed.updatedAt ? parsed.updatedAt.slice(0, 10) : "";
    const days = window ? Math.round((Date.parse(window.date) - Date.parse(today)) / DAY) : null;

    const rowsOfRegion = history && history[region] ? history[region] : null;
    // 生效日晚于今天的行属于来源异常或提前发布，不能当成已经发生的调价画进曲线
    const notFuture = series => series.filter(point => point.date <= today);
    let full = [];
    let delta = null;
    let price = livePrice;
    const roundOptions = { pending: days === 0, priceDate: priceDate };

    if (gradeKey === "98") {
        // 历史表没有 98# 字段，只能按「与 95# 同幅调整」估算：
        // 某个历史点的 98 价 = 98 现价 + (该轮 95 价 − 当前 95 报价)。
        // 当前 95 报价若已被历史源判定为上一轮，整条曲线要跟着平移，
        // 否则会出现「价格 10.04、较上轮涨 0.40」这种自相矛盾的组合。
        const base95 = rowsOfRegion ? notFuture(buildSeries(rowsOfRegion, "95")) : [];
        if (base95.length >= 3 && currentRow && currentRow.p95 > 0 && currentRow.p98 > 0) {
            const round95 = resolveRound(base95, today, currentRow.p95, roundOptions);
            delta = round95.delta;
            const shift = currentRow.p98 - currentRow.p95;
            full = round95.series.map(point => ({
                date: point.date,
                price: Math.round((point.price + shift) * 100) / 100,
                live: point.live
            }));
            price = Math.round(((round95.price > 0 ? round95.price : currentRow.p95) + shift) * 100) / 100;
        }
    } else {
        // 涨跌只跟按生效日期确认过的上一轮比；历史已给本轮生效价时，主价格也跟着历史走
        full = rowsOfRegion ? notFuture(buildSeries(rowsOfRegion, gradeKey)) : [];
        const round = resolveRound(full, today, livePrice, roundOptions);
        full = round.series;
        delta = round.delta;
        if (round.price > 0) price = round.price;
    }

    const current = withPrice(currentRow, grade.field, price);
    // 排行榜与首页用同一个价：名次按展示价重算，避免 8.60 排在 8.16 后面
    const stats = rows.length ? nationalStats(rows, grade.field, region, price) : null;

    const range = RANGES.some(item => item.key === storage.range) ? storage.range : "6m";
    const series = sliceSeries(full, range, today);
    // 累计与当前显示的区间保持一致，否则切到「3 月」却在胶囊里报一年的累计
    const cumulative = series.length >= 2 ? series[series.length - 1].price - series[0].price : null;

    const tank = Math.max(20, Math.min(200, Number(settings.tank) || 50));
    const liter = forecast && forecast.amount ? forecastLiter(forecast.amount, grade.diesel) : null;
    const tankCost = liter ? (liter.low + liter.high) / 2 * tank : null;
    // 页数在这里收敛，避免排行榜减少省份后 storage 里还留着一个越界的页码
    const pages = stats ? Math.max(1, Math.ceil(stats.sorted.length / PAGE_SIZE)) : 1;
    const page = Math.min(Math.max(0, Number(storage.page) || 0), pages - 1);

    return {
        today: today,
        now: now,
        offset: offset,
        region: region,
        gradeKey: gradeKey,
        grade: grade,
        tank: tank,
        rows: rows,
        updatedAt: parsed ? parsed.updatedAt : "",
        current: current,
        stats: stats,
        forecast: forecast,
        window: window,
        days: days,
        delta: delta,
        series: series,
        full: full,
        range: range,
        cumulative: cumulative,
        liter: liter,
        tankCost: tankCost,
        risk: riskOf(forecast),
        page: page,
        view: storage.view === "all" ? "all" : "home",
        storage: {
            baseRegion: baseRegion,
            baseGrade: baseGrade,
            pickRegion: region,
            pickGrade: gradeKey,
            page: page,
            view: storage.view === "all" ? "all" : "home",
            range: range,
            rank: stats ? stats.rank : 0
        }
    };
}

/* ---------- 画布：宽 390，左右内边距 14，内容区 14–376 ---------- */

const PAD = 14;
const EDGE = 376;
const WIDTH = EDGE - PAD;
const ACCENT_HEX = "#E4572E";

function block(nodes, x, y, width, height, options) {
    const opts = options || {};
    nodes.push({
        rect: [x, y, width, height],
        r: opts.r === undefined ? 8 : opts.r,
        fill: opts.fill || "$card",
        hover: opts.action ? { fill: "$track" } : undefined,
        animate: opts.action ? { ms: 160 } : undefined,
        hit: opts.action ? { action: opts.action } : undefined
    });
}

function segmented(nodes, items, active, x, y, width, height, prefix) {
    const step = width / items.length;
    nodes.push({ rect: [x, y, width, height], r: 8, fill: "$card" });
    items.forEach((item, index) => {
        const left = x + step * index;
        const on = item.key === active;
        nodes.push({
            id: prefix + "-" + item.key,
            rect: [left + 2, y + 2, step - 4, height - 4],
            r: 6,
            fill: on ? "$accent" : "#00000000",
            hover: on ? undefined : { fill: "$track" },
            animate: { ms: 160 },
            hit: { action: prefix + "-" + item.key }
        });
        nodes.push(text(item.label, left + step / 2, y + 16, 10.5, {
            align: "center",
            weight: on ? 700 : 400,
            fill: on ? "#FFFFFF" : "$muted"
        }));
    });
}

/** 时间范围切换：轻胶囊分段，选中项用 accent 淡底，避免下划线压在字上 */
function rangeTabs(nodes, active, x, y, width, height) {
    const step = width / RANGES.length;
    nodes.push({ rect: [x, y, width, height], r: height / 2, fill: "$card" });
    RANGES.forEach((item, index) => {
        const on = item.key === active;
        const left = x + step * index;
        nodes.push({
            id: "range-" + item.key,
            rect: [left + 1.5, y + 1.5, step - 3, height - 3],
            r: (height - 3) / 2,
            fill: on ? ACCENT_HEX + "2E" : "#00000000",
            hover: on ? undefined : { fill: "$track" },
            animate: { ms: 180 },
            hit: { action: "range-" + item.key }
        });
        nodes.push(text(item.label, left + step / 2, y + height / 2 + 3.4, 9.5, {
            align: "center",
            weight: on ? 700 : 400,
            fill: on ? "$accent" : "$muted"
        }));
    });
}

/** 纵轴取整：把上下界落到 0.02/0.05/0.1… 这类整齐刻度上，避免出现 6.87 这种怪数字 */
function niceBounds(min, max) {
    const span = Math.max(max - min, 0.03);
    const steps = [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1];
    let step = steps[steps.length - 1];
    for (const candidate of steps) {
        if (span / candidate <= 2.6) { step = candidate; break; }
    }
    let low = Math.floor(min / step) * step;
    let high = Math.ceil(max / step) * step;
    if (high - max < span * 0.02) high += step;
    if (min - low < span * 0.02) low -= step;
    return { low: Number(low.toFixed(2)), high: Number(high.toFixed(2)), step: step };
}

/** 横轴刻度：均匀取样，首尾必标，且保证最小间距，避免日期糊在一起 */
function tickIndexes(count, span) {
    const last = count - 1;
    const gap = span / Math.max(1, last);
    let stride = Math.max(1, Math.ceil(32 / gap));
    while (stride > 1 && gap * stride < 30) stride -= 1;
    const list = [];
    for (let index = 0; index < count; index += stride) list.push(index);
    if (list[list.length - 1] !== last) {
        if ((last - list[list.length - 1]) * gap < 24) list.pop();
        list.push(last);
    }
    return list;
}

/** 历次调价窗口的价格曲线：纵轴刻度 + 面积 + 折线 + 窗口节点 + 末端光点 + 逐点 hover */
function historyChart(nodes, series, top, height, key) {
    const left = PAD;
    const right = EDGE - 30;
    const width = right - left;
    const bottom = top + height;
    const prices = series.map(point => point.price);
    const bounds = niceBounds(Math.min.apply(null, prices), Math.max.apply(null, prices));
    const low = bounds.low;
    const high = bounds.high;

    const y = price => top + (high - price) / (high - low) * height;
    // 按调价窗口等距排列，缺档或长期停调也不会出现断崖式空隙
    const step = width / Math.max(1, series.length - 1);
    const coords = series.map((point, index) => [left + step * index, y(point.price)]);

    // 纵轴：按整刻度画线，中间刻度用虚线，右侧标出价格量级
    const axisTicks = [];
    for (let value = low; value <= high + 0.001; value += bounds.step) axisTicks.push(Number(value.toFixed(2)));
    for (let index = 0; index < axisTicks.length; index++) {
        const axisY = y(axisTicks[index]);
        const edgeTick = index === 0 || index === axisTicks.length - 1;
        nodes.push({
            line: [left, axisY, right, axisY],
            stroke: "$track",
            width: 1,
            dash: edgeTick ? undefined : [3, 4]
        });
        nodes.push(text(axisTicks[index].toFixed(2), EDGE, axisY + 3, 8, {
            align: "right", fill: "$dim"
        }));
    }

    nodes.push({
        id: "chart-" + key,
        points: coords,
        area: bottom,
        width: 2,
        cap: "round",
        stroke: "$accent",
        animate: { ms: 240 },
        fill: {
            linear: [[left, top], [left, bottom]],
            stops: [[0, ACCENT_HEX + "52"], [1, ACCENT_HEX + "00"]]
        },
        tips: series.map((point, index) => ({
            x: coords[index][0],
            label: monthDay(point.date),
            value: money(point.price)
        }))
    });

    for (let index = 0; index < coords.length - 1; index++) {
        nodes.push({ circle: [coords[index][0], coords[index][1], 1.7], fill: "$accent" });
    }

    const head = coords[coords.length - 1];
    nodes.push({ circle: [head[0], head[1], 7], fill: ACCENT_HEX + "2E" });
    nodes.push({ circle: [head[0], head[1], 2.8], fill: "$accent", glow: true });

    // 横轴：按窗口取样标注，首尾对齐，遇到挤压就让位给更晚的刻度
    const last = series.length - 1;
    const ticks = [];
    for (const index of tickIndexes(series.length, width)) {
        const label = shortDay(series[index].date);
        const boxWidth = textWidth(label, 8);
        const anchor = index === 0 ? "left" : index === last ? "right" : "center";
        const x = index === 0 ? left : index === last ? right : coords[index][0];
        const x0 = anchor === "left" ? x : anchor === "right" ? x - boxWidth : x - boxWidth / 2;
        const tick = { index: index, label: label, anchor: anchor, x: x, x0: x0, x1: x0 + boxWidth };
        const prev = ticks[ticks.length - 1];
        if (prev && tick.x0 < prev.x1 + 7) {
            if (index === last) ticks.pop();
            else continue;
        }
        ticks.push(tick);
    }
    for (const tick of ticks) {
        nodes.push(text(tick.label, tick.x, bottom + 13, 8, {
            align: tick.anchor, fill: tick.index === last ? "$muted" : "$dim"
        }));
    }
}

function homeCanvas(state) {
    const nodes = [];
    const g = state.grade;
    // 有该省记录但这一档没报价，也按「暂无」处理，不能显示 0.00
    const row = state.current && state.current[g.field] > 0 ? state.current : null;
    const series = state.series;
    const hasChart = series.length >= 3;

    segmented(nodes, [
        { key: "92", label: "92#" },
        { key: "95", label: "95#" },
        { key: "98", label: "98#" },
        { key: "0", label: "0#" }
    ], state.gradeKey, PAD, 0, 152, 24, "grade");

    if (state.rows.length) {
        nodes.push(text(state.region + " ›", EDGE, 17, 10, {
            align: "right", fill: "$muted", max_width: 120,
            hover: { hint: "查看全国 " + g.label + " 排名" },
            hit: { action: "view-all" }
        }));
    }

    if (!row) {
        const otherExists = state.rows.length > 0;
        nodes.push(
            text(otherExists ? state.region + " 暂无 " + g.label + " 报价" : "暂未取到油价数据", 195, 128, 15, {
                align: "center", weight: 700, fill: "$text", max_width: 340
            }),
            text(otherExists ? "数据源暂未覆盖该地区，可在设置里换一个省份" : "在插件详情里允许读取油价数据源，稍后自动重试",
                195, 152, 10.5, { align: "center", fill: "$muted", max_width: 340 })
        );
        return { height: 200, nodes: nodes };
    }

    // 主价格：数字 + 紧贴单位，右侧同基线的涨跌胶囊
    const priceText = money(row[g.field]);
    const priceSize = fitSize(priceText, 132, 40, 26);
    nodes.push(text(priceText, PAD, 68, priceSize, {
        id: "price-" + state.gradeKey + "-" + priceText,
        animate: { ms: 220 },
        weight: 800, fill: "$text", max_width: 140
    }));
    nodes.push(text("元/升", PAD + textWidth(priceText, priceSize) + 7, 68, 9.5, { fill: "$dim" }));

    if (state.delta !== null && Math.abs(state.delta) >= 0.005) {
        const rising = state.delta > 0;
        const color = rising ? COLORS.up : COLORS.down;
        // 98# 的涨跌由 95# 同步调整推算，数值旁必须写明估算
        const estimated = state.gradeKey === "98";
        const label = (rising ? "↑ " : "↓ ") + Math.abs(state.delta).toFixed(2) + (estimated ? " 估算" : "");
        const boxWidth = estimated ? 94 : 82;
        block(nodes, EDGE - boxWidth, 42, boxWidth, 24, { fill: color + "26", r: 12 });
        nodes.push(text(label, EDGE - boxWidth / 2, 58, estimated ? 10 : 11, {
            align: "center", weight: 700, fill: color, max_width: boxWidth - 8,
            hover: { hint: "较上一轮调价" + (rising ? "上调 " : "下调 ") + Math.abs(state.delta).toFixed(2) + " 元/升" + (estimated ? "（按 95# 同步调整估算）" : "") }
        }));
    } else if (state.cumulative !== null && Math.abs(state.cumulative) >= 0.005) {
        const rising = state.cumulative > 0;
        const color = rising ? COLORS.up : COLORS.down;
        block(nodes, EDGE - 82, 42, 82, 24, { fill: color + "1F", r: 12 });
        nodes.push(text("累计 " + (rising ? "↑ " : "↓ ") + Math.abs(state.cumulative).toFixed(2), EDGE - 41, 58, 9.5, {
            align: "center", weight: 700, fill: color, max_width: 74
        }));
    }

    if (state.stats && state.stats.rank) {
        nodes.push(text("全国第 " + state.stats.rank + " / " + state.stats.total, EDGE, 84, 9.5, {
            align: "right", fill: "$dim"
        }));
    }

    nodes.push({ line: [PAD, 96, EDGE, 96], stroke: "$track", width: 1 });

    // 下一轮调价：拿不到本轮公告，日期一律按「预计」表述
    if (state.window) {
        const tonight = state.days === 0;
        let cursor = PAD;
        if (!tonight) {
            nodes.push(text("还有", cursor, 122, 10, { fill: "$muted" }));
            cursor += textWidth("还有", 10) + 4;
        }
        if (tonight) {
            nodes.push(text("今晚", cursor, 122, 15, { weight: 800, fill: "$accent" }));
            cursor += textWidth("今晚", 15) + 5;
            nodes.push(text("预计 24 时生效", cursor, 122, 9.5, { fill: "$dim" }));
        } else {
            nodes.push(text(String(state.days), cursor, 122, 17, { weight: 800, fill: "$accent" }));
            cursor += textWidth(String(state.days), 17) + 3;
            nodes.push(text("天", cursor, 122, 10, { fill: "$muted" }));
            cursor += textWidth("天", 10) + 8;
            nodes.push(text("·  预计 " + monthDay(state.window.date) + " 24 时", cursor, 122, 9.5, { fill: "$dim" }));
        }
    } else {
        nodes.push(text("调价窗口待更新", PAD, 122, 11, { fill: "$muted" }));
    }

    rangeTabs(nodes, state.range, EDGE - 108, 104, 108, 22);

    // 价格曲线
    if (hasChart) {
        historyChart(nodes, series, 138, 104, state.range);
        nodes.push({ line: [PAD, 266, EDGE, 266], stroke: "$track", width: 1 });
    } else {
        const no98 = state.gradeKey === "98";
        nodes.push(
            text(no98 ? "98# 暂无可靠估算基准" : "历次调价记录暂不可用", 195, 186, 11, { align: "center", fill: "$muted" }),
            text(no98 ? "历史表没有 98# 记录，换 92# 或 95# 可看曲线" : "当前价格与调价窗口不受影响", 195, 204, 9, { align: "center", fill: "$dim" })
        );
        nodes.push({ line: [PAD, 226, EDGE, 226], stroke: "$track", width: 1 });
    }

    // 机构测算
    const forecastY = hasChart ? 286 : 246;
    const footerY = hasChart ? 310 : 270;
    const f = state.forecast;
    if (f && state.liter) {
        const color = f.direction === "上调" ? COLORS.up : f.direction === "下调" ? COLORS.down : "$muted";
        const lowText = state.liter.low.toFixed(2);
        const highText = state.liter.high.toFixed(2);
        const rangeText = lowText === highText ? lowText : lowText + "–" + highText;
        let cursor = PAD;
        nodes.push(text("预计" + f.direction, cursor, forecastY, 10, { fill: color }));
        cursor += textWidth("预计" + f.direction, 10) + 6;
        nodes.push(text(rangeText, cursor, forecastY, 15, { weight: 800, fill: color, max_width: 120 }));
        cursor += textWidth(rangeText, 15) + 5;
        nodes.push(text("元/升", cursor, forecastY, 9.5, { fill: "$muted" }));

        const cost = state.tankCost
            ? (Math.abs(state.tankCost) >= 10 ? String(Math.round(state.tankCost)) : String(Math.round(Math.abs(state.tankCost) * 10) / 10))
            : "";
        const side = state.risk.tone === "warn"
            ? state.risk.label
            : cost ? "加满 " + state.tank + "L " + (f.direction === "下调" ? "省" : "多花") + " ¥" + cost : "";
        if (side) {
            nodes.push(text(side, EDGE, forecastY, 9, {
                align: "right", fill: state.risk.tone === "warn" ? COLORS.warn : "$dim", max_width: 160
            }));
        }
    } else if (f) {
        const color = f.direction === "上调" ? COLORS.up : f.direction === "下调" ? COLORS.down : "$muted";
        nodes.push(text("预计" + f.direction, PAD, forecastY, 13, { weight: 800, fill: color }));
        if (f.direction !== "搁浅") {
            nodes.push(text("幅度待公布", PAD + 74, forecastY, 9.5, { fill: "$dim" }));
        }
    } else {
        nodes.push(text("机构测算待更新", PAD, forecastY, 10.5, { fill: "$muted" }));
    }

    nodes.push(text(state.updatedAt ? "更新 " + state.updatedAt.slice(5, 16) : "等待更新", PAD, footerY, 8.5, { fill: "$dim" }));
    // 没有历史时右侧留空，避免下发一个空文案节点
    const span = rangeSpan(state);
    if (span) {
        nodes.push(text(span, EDGE, footerY, 8.5, { align: "right", fill: "$dim" }));
    }

    return { height: footerY + 12, nodes: nodes };
}

function rangeSpan(state) {
    if (!state.series.length) return "";
    const prices = state.series.map(point => point.price);
    const span = state.series.length + " 轮 · " + money(Math.min.apply(null, prices)) + "–" + money(Math.max.apply(null, prices));
    // 98# 历史是按 95# 同步调价推算的，页脚必须点明
    return state.gradeKey === "98" ? span + " · 98#估算" : span + " 元/升";
}

function allCanvas(state) {
    const nodes = [];
    const g = state.grade;
    const sorted = state.stats ? state.stats.sorted : [];
    const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const page = Math.min(state.page, pages - 1);
    const start = page * PAGE_SIZE;
    const rowHeight = 30;
    const top = 46;

    segmented(nodes, [
        { key: "92", label: "92#" },
        { key: "95", label: "95#" },
        { key: "98", label: "98#" },
        { key: "0", label: "0#" }
    ], state.gradeKey, PAD, 0, 152, 24, "grade");
    nodes.push(text("‹ 返回", EDGE, 17, 10, {
        align: "right", fill: "$muted", max_width: 46,
        hover: { hint: "返回油价首页" },
        hit: { action: "view-home" }
    }));
    nodes.push({ line: [PAD, 28, EDGE, 28], stroke: "$track", width: 1 });

    if (!sorted.length) {
        nodes.push(text("暂未取到全国油价", 195, 140, 13, { align: "center", fill: "$muted" }));
        return { height: 200, nodes: nodes };
    }

    nodes.push(text("元/升", 318, 40, 8, { align: "right", fill: "$dim" }));
    nodes.push(text("较均价", EDGE, 40, 8, { align: "right", fill: "$dim" }));

    const minValue = state.stats.min.value;
    const maxValue = state.stats.max.value;
    const avgValue = state.stats.avg;

    const items = [];
    const pageRows = sorted.slice(start, start + PAGE_SIZE);
    pageRows.forEach((row, index) => {
        const rank = start + index + 1;
        const y = index * rowHeight;
        const active = row.name === state.region;
        const diff = row.value - avgValue;

        if (active) {
            items.push({ rect: [0, y + 2, WIDTH, rowHeight - 4], r: 8, fill: ACCENT_HEX + "1F" });
            items.push({ rect: [0, y + 9, 2.5, rowHeight - 18], r: 1.2, fill: "$accent" });
        }
        items.push({
            rect: [0, y, WIDTH, rowHeight],
            fill: "#00000000",
            hover: active ? undefined : { fill: "$card" },
            animate: { ms: 160 },
            hit: { action: "pick-" + PROVINCES.indexOf(row.name) }
        });

        items.push(text(String(rank), 20, y + 19.5, 8.5, {
            align: "right", weight: rank <= 3 ? 700 : 400,
            fill: rank <= 3 ? "$accent" : "$dim"
        }));
        items.push(text(row.name, 27, y + 19.8, 11.5, {
            weight: active ? 700 : 500,
            fill: "$text",
            max_width: 74,
            hover: { hint: row.name + " " + g.label + " " + money(row.value) + " 元/升 · 第 " + rank + " 名" }
        }));

        items.push(text(money(row.value), 318, y + 19.8, 13, {
            align: "right",
            weight: active ? 700 : 600,
            fill: row.value === maxValue ? COLORS.up : row.value === minValue ? COLORS.down : active ? "$accent" : "$text"
        }));
        const gap = Math.abs(diff);
        items.push(text(gap < 0.005 ? "0.00" : (diff > 0 ? "+" : "-") + gap.toFixed(2), WIDTH - 2, y + 19.2, 9.5, {
            align: "right",
            fill: gap < 0.005 ? "$dim" : diff > 0 ? COLORS.up : COLORS.down
        }));

        if (index < pageRows.length - 1) {
            items.push({ line: [27, y + rowHeight - 0.5, WIDTH, y + rowHeight - 0.5], stroke: "$track", width: 1 });
        }
    });

    nodes.push({
        id: "rows-" + page,
        translate: [PAD, top],
        clip: [0, 0, WIDTH, PAGE_SIZE * rowHeight],
        animate: { ms: 190 },
        group: items
    });

    const pagerY = top + PAGE_SIZE * rowHeight + 8;
    const pillW = 116;
    const pillX = 195 - pillW / 2;
    block(nodes, pillX, pagerY, pillW, 26, { fill: "$card", r: 13 });

    if (page > 0) {
        nodes.push({
            rect: [pillX, pagerY, 36, 26], r: 13, fill: "#00000000",
            hover: { fill: "$track" }, animate: { ms: 160 },
            hit: { action: "page-" + (page - 1) }
        });
    }
    nodes.push(text("‹", pillX + 18, pagerY + 18, 13, {
        align: "center", weight: 700, fill: page > 0 ? "$text" : "$dim"
    }));
    nodes.push(text(page + 1 + " / " + pages, 195, pagerY + 17, 9.5, { align: "center", fill: "$muted" }));
    if (page < pages - 1) {
        nodes.push({
            rect: [pillX + pillW - 36, pagerY, 36, 26], r: 13, fill: "#00000000",
            hover: { fill: "$track" }, animate: { ms: 160 },
            hit: { action: "page-" + (page + 1) }
        });
    }
    nodes.push(text("›", pillX + pillW - 18, pagerY + 18, 13, {
        align: "center", weight: 700, fill: page < pages - 1 ? "$text" : "$dim"
    }));

    const footY = pagerY + 38;
    nodes.push(text("均价 " + money(state.stats.avg), PAD, footY, 8.5, { fill: "$dim" }));
    nodes.push(text("最高 " + state.stats.max.name + " " + money(state.stats.max.value), 195, footY, 8.5, {
        align: "center", fill: COLORS.up
    }));
    nodes.push(text("最低 " + state.stats.min.name + " " + money(state.stats.min.value), EDGE, footY, 8.5, {
        align: "right", fill: COLORS.down
    }));

    return { height: footY + 12, nodes: nodes };
}

/* ---------- 对外接口 ---------- */

function toPinned(state) {
    if (!state.current) return null;
    // 98# 的涨跌是推算值，常驻位只放价格，避免把估算值当实数
    const delta = state.gradeKey === "98" || state.delta === null || Math.abs(state.delta) < 0.005
        ? ""
        : (state.delta > 0 ? " ↑" : " ↓") + Math.abs(state.delta).toFixed(2);
    return {
        text: (state.region + state.grade.label).slice(0, 12),
        value: money(state.current[state.grade.field]) + delta
    };
}

function refresh(input) {
    const state = compute(input);
    // 只要拿到了全国表就算成功；某个地区缺报价只影响那一页，不能整块判成未授权
    const ready = state.rows.length > 0;
    const f = state.forecast;
    const price = state.current ? state.current[state.grade.field] : 0;
    const estimate = state.gradeKey === "98" ? "（估算）" : "";
    const summary = !ready
        ? "请授权油价数据源"
        : price > 0
            ? state.region + " " + state.grade.label + " " + money(price) + " 元/升" +
              (state.delta !== null && Math.abs(state.delta) >= 0.005 ? "，较上轮" + (state.delta > 0 ? "涨 " : "降 ") + Math.abs(state.delta).toFixed(2) + estimate : "") +
              (state.liter ? "；下轮预计" + f.direction + " " + state.liter.low.toFixed(2) + "–" + state.liter.high.toFixed(2) + " 元/升" : "")
            : state.region + " 暂无 " + state.grade.label + " 报价";

    const stamp = state.updatedAt ? Date.parse(state.updatedAt.replace(" ", "T") + "+08:00") : NaN;
    const stampSeconds = Number.isFinite(stamp) ? Math.floor(stamp / 1000) : null;

    const status = ready ? {
        state: "succeeded",
        label: "油价",
        summary: summary,
        metrics: ["92", "95", "98", "0"].map(key => ({
            label: GRADES[key].label + (GRADES[key].diesel ? " 柴油" : " 汽油"),
            value: state.current && state.current[GRADES[key].field] > 0
                ? money(state.current[GRADES[key].field]) + " 元/升"
                : "暂无"
        })),
        note: "各省价格为最高零售限价，实际以加油站挂牌为准。历史曲线取自历次调价窗口生效后的省级价格，98# 按与 95# 同步调整估算。" +
              "机构测算基于 10 个工作日原油均价变化，幅度低于 50 元/吨将搁浅；国际油价高于 130 或低于 40 美元时触发天花板/地板价，最终以发改委公告为准。",
        observed_at: stampSeconds === null ? undefined : stampSeconds,
        expires_at: stampSeconds === null ? undefined : stampSeconds + 2 * 86400
    } : {
        state: "offline",
        label: "油价",
        summary: "请授权油价数据源",
        note: "在「设置 → 插件 → 已安装 → 授权数据源」允许读取全国油价表、机构测算与调价历史。"
    };

    const canvas = state.view === "all" && state.stats ? allCanvas(state) : homeCanvas(state);
    const notice = ready && state.window && state.days === 0 ? windowNotice(state) : undefined;

    return {
        status: status,
        canvas: canvas,
        pinned: toPinned(state),
        notice: notice,
        storage: state.storage
    };
}

function windowNotice(state) {
    // state.offset 固定为 480，无论宿主用什么系统时区，20:00 都按北京时间算
    const minutes = (((state.now + state.offset * 60000) % DAY) + DAY) % DAY / 60000;
    if (minutes < 20 * 60) return undefined;
    const f = state.forecast;
    // 没有拿到本轮测算，就没有任何可以引用给用户看的幅度，只提示窗口
    return {
        id: "window-" + state.window.date,
        title: f ? "今晚 24 时油价调整（预计）" : "预计今晚 24 时有调价窗口",
        body: f && state.liter
            ? "机构测算，预计" + f.direction + " " +
              state.liter.low.toFixed(2) + "–" + state.liter.high.toFixed(2) + " 元/升" +
              (state.gradeKey === "98" ? "（按 95# 估算）" : "") + "，顺路加油"
            : "窗口日期为预计，幅度以发改委公告为准"
    };
}

function action(input) {
    const source = input || {};
    const id = source.action && source.action.id ? source.action.id : "";
    const storage = Object.assign({}, source.storage || {});
    if (id.indexOf("grade-") === 0) {
        const key = id.slice(6);
        if (GRADES[key]) storage.pickGrade = key;
    } else if (id === "view-all") {
        storage.view = "all";
        storage.page = 0;
    } else if (id === "locate") {
        const rank = Number(storage.rank) || 1;
        storage.page = Math.floor((rank - 1) / PAGE_SIZE);
        storage.view = "all";
    } else if (id === "view-home") {
        storage.view = "home";
    } else if (id.indexOf("range-") === 0) {
        const key = id.slice(6);
        if (RANGES.some(item => item.key === key)) storage.range = key;
    } else if (id.indexOf("page-") === 0) {
        storage.view = "all";
        storage.page = Math.max(0, Number(id.slice(5)) || 0);
    } else if (id.indexOf("pick-") === 0) {
        const index = Number(id.slice(5));
        if (PROVINCES[index]) storage.pickRegion = PROVINCES[index];
        storage.view = "home";
    }
    return refresh(Object.assign({}, source, { storage: storage }));
}
