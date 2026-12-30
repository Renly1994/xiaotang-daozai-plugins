/*
MIT License

Copyright (c) 2026 Sun

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// 自选股盯盘 · 岛仔插件（api: 1 / runtime: js / owner: status）
// 数据：腾讯行情 qt.gtimg.cn，A 股 sh / sz / bj 前缀。
// 功能对齐桌面盯盘软件：现价、涨跌额与幅度、成本价与持股数量对应的浮动盈亏。

const ROW_H = 48;
const LIST_TOP = 10;
const VISIBLE_ROWS = 3;
// 宿主文本设置上限 80 个字符，刚好容纳九个代码和八个逗号。
const MAX_SLOTS = 9;

function num(value) {
    if (value === null || value === undefined) return NaN;
    const s = String(value).trim();
    if (s === "") return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
}

// 宿主设置项以字符串下发；关闭态可能是 "false" / "0" / "off" 等，不能只认 "off"。
function flagOn(value) {
    const s = String(value ?? "").trim().toLowerCase();
    return !["false", "0", "off", "no", "否", "关闭"].includes(s);
}

// 腾讯时间戳 yyyyMMddHHmmss 取 HH:mm；无法解析时返回空串。
function stampTime(stamp) {
    if (typeof stamp !== "string" || stamp.length < 12) return "";
    return `${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`;
}

function visible(text, max) {
    return [...String(text || "").replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim()].slice(0, max).join("");
}

// 解析腾讯行情一行：v_sh600519="1~贵州茅台~600519~现价~昨收~今开~…~时间~涨跌~涨跌%~最高~最低~…";
function parseQuote(rows, code) {
    const prefix = `v_${code}="`;
    const row = rows.find(line => line.startsWith(prefix) && line.endsWith('"'));
    if (!row) return null;

    const f = row.slice(prefix.length, -1).split("~");
    if (f[2] !== code && f[2] !== code.slice(2)) return null;
    const name = visible(f[1], 32);
    const price = num(f[3]);
    const prevClose = num(f[4]);
    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(prevClose) || prevClose <= 0) {
        return null;
    }

    let change = num(f[31]);
    let percent = num(f[32]);
    if (!Number.isFinite(change)) change = price - prevClose;
    if (!Number.isFinite(percent)) percent = prevClose ? (change / prevClose) * 100 : 0;

    const high = num(f[33]);
    const low = num(f[34]);
    const stamp = f[30] || "";
    return {
        code, name, price, prevClose, change, percent,
        high: Number.isFinite(high) ? high : null,
        low: Number.isFinite(low) ? low : null,
        stamp
    };
}

const CODE_RE = /^(sh|sz|bj)\d{6}$/;
const PLACEHOLDER = "输入股票代码";

// 持仓列表（结构化数据）内的代码：去首尾空格并转小写后归一，仅用于和代码框匹配持仓。
function normalizeCode(raw) {
    const s = String(raw || "").trim().toLowerCase();
    return CODE_RE.test(s) ? s : "";
}

// 进取价 URL 的标量输入（代码框）：宿主按输入原文发请求，
// 无法在请求前归一化，因此必须按原文严格校验——不去首尾空格、不转小写，
// 前缀只认小写 sh/sz/bj + 6 位数字；其余一律判无效，由状态页提示正确格式。
function strictCode(raw) {
    const s = String(raw ?? "");
    return CODE_RE.test(s) ? s : "";
}

// 输入是否未填写：空串或默认占位提示文字。
function isBlankInput(raw) {
    const s = String(raw || "").trim();
    return s === "" || s === PLACEHOLDER;
}

// 拆分代码：仅接受英文逗号分隔，每段必须为小写前缀+6 位且段内不带空格。
// invalid 收集未通过校验的非空片段（保留原文），用于在状态页提示格式问题；
// 不再按中文逗号、顿号、空格拆分，也不给纯数字、大写前缀补前缀——这类输入在
// 取价 URL 里同样不被行情接口识别。
function parseCodes(raw) {
    const codes = [];
    const invalid = [];
    if (isBlankInput(raw)) return { codes, invalid };
    for (const part of String(raw).split(",")) {
        if (part === "") continue;
        const code = strictCode(part);
        if (code) {
            if (!codes.includes(code) && codes.length < MAX_SLOTS) codes.push(code);
        } else {
            invalid.push(part);
        }
    }
    return { codes, invalid };
}

// 解析持仓列表（清单 list 保存为 JSON 数组字符串）。
function readPositions(raw) {
    let rows = [];
    if (Array.isArray(raw)) rows = raw;
    else if (typeof raw === "string" && raw.trim()) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) rows = parsed;
        } catch {
            rows = [];
        }
    }
    return rows.slice(0, MAX_SLOTS).map(row => ({
        code: normalizeCode(row && row.code),
        cost: num(row && row.cost),
        shares: num(row && row.shares)
    }));
}

function pickSlot(code, position, rows, storage) {
    const cost = num(position && position.cost);
    const shares = num(position && position.shares);
    const last = storage.quotes?.[code];
    const cached = last?.code === code && typeof last.name === "string" && last.name &&
        Number.isFinite(last.price) && last.price > 0 && Number.isFinite(last.change) &&
        Number.isFinite(last.percent) ? last : null;
    let live = parseQuote(rows, code);
    if (live && cached && /^\d{14}$/.test(live.stamp) && /^\d{14}$/.test(cached.stamp) &&
        live.stamp < cached.stamp) live = null;
    const quote = live ?? cached;

    const costValid = Number.isFinite(cost) && cost > 0;
    const sharesValid = Number.isFinite(shares) && shares > 0;
    if (!quote) {
        return { code, missing: true, cost: costValid ? cost : 0, shares: sharesValid ? shares : 0, profit: null };
    }
    const profit = costValid && sharesValid ? (quote.price - cost) * shares : null;
    return {
        code,
        quote: { ...quote, stale: !live },
        cost: costValid ? cost : 0,
        shares: sharesValid ? shares : 0,
        profit
    };
}

// 红涨绿跌（A 股习惯）；up_color=green 时对调。
function palette(settings) {
    if (settings.up_color === "green") {
        return { up: "#58D791", down: "#FF6B6B" };
    }
    return { up: "#FF6B6B", down: "#58D791" };
}

function sideColor(quote, colors) {
    if (quote.stale) return "$muted";
    if (quote.change > 0) return colors.up;
    if (quote.change < 0) return colors.down;
    return "$muted";
}

function sign(value) {
    return value > 0 ? "+" : "";
}

function summaryText(quote) {
    return `${sign(quote.change)}${quote.change.toFixed(2)} · ${sign(quote.percent)}${quote.percent.toFixed(2)}%`;
}

function fmtMoney(value) {
    const fixed = Math.abs(value).toFixed(2);
    const [int, dec] = fixed.split(".");
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${value < 0 ? "-" : ""}${grouped}.${dec}`;
}

function textWidth(value, size) {
    return [...String(value)].reduce((width, ch) => {
        const isWide = ch.charCodeAt(0) > 255;
        const unit = ch === "." || ch === "," ? 4 : isWide ? size : size * 0.6;
        return width + unit;
    }, 0);
}

function text(value, x, y, size, options = {}) {
    return { text: value, at: [x, y], size, ...options };
}

function buildItems(settings, storage, sources) {
    const parsed = parseCodes(settings.codes);
    const positions = readPositions(settings.positions);
    const tookOver = storage.takenOver === true || parsed.codes.length > 0;
    const migrated = [];
    const byCode = {};
    // 代码框接管自选列表，持仓逐只接管。删除已接管的持仓后不恢复旧成本。
    for (let i = 1; i <= 3; i++) {
        const code = strictCode(settings[`code${i}`]);
        if (!code) continue;
        if (!tookOver && !parsed.codes.includes(code)) parsed.codes.push(code);
        if (positions.some(p => p.code === code) ||
            (Array.isArray(storage.migrated) && storage.migrated.includes(code))) {
            if (!migrated.includes(code)) migrated.push(code);
        } else {
            byCode[code] = { cost: settings[`cost${i}`], shares: settings[`shares${i}`] };
        }
    }
    for (const p of positions) {
        if (p.code) byCode[p.code] = p;
    }

    const source = sources.quotes;
    const rows = source?.status === "ready" && typeof source.text === "string"
        ? source.text.split(";").map(line => line.trim()) : [];
    const items = parsed.codes.map(code => pickSlot(code, byCode[code], rows, storage));
    const filled = !isBlankInput(settings.codes);
    return { items, invalid: parsed.invalid, filled, tookOver, migrated };
}

function refreshButton(y) {
    return [
        {
            rect: [322, y, 65, 22], r: 6, fill: "$card",
            hover: { fill: "$track" }, hit: { action: "refresh" }
        },
        text("刷新", 354.5, y + 15, 10, { align: "center", fill: "$muted" })
    ];
}

function toCanvas(view, settings) {
    const colors = palette(settings);
    let nodes = [];

    if (view.mode === "empty") {
        nodes.push(
            text("还没有可用的股票", 193, 82, 16, { align: "center", weight: 700, fill: "$text" }),
            text("在插件设置里填写股票代码，如 sh600519", 193, 106, 11, { align: "center", fill: "$muted" })
        );
        nodes.push(...refreshButton(170));
        return { height: 196, nodes };
    }

    if (view.mode === "invalid") {
        nodes.push(
            text("代码格式不正确", 193, 74, 16, { align: "center", weight: 700, fill: "$text" }),
            text("应为 sh600519,sz000001：小写前缀 + 6 位数字", 193, 100, 11, { align: "center", fill: "$muted" }),
            text("英文逗号分隔，代码间不要加空格，最多 9 只", 193, 120, 11, { align: "center", fill: "$muted" })
        );
        nodes.push(...refreshButton(170));
        return { height: 196, nodes };
    }

    const items = view.items;
    const ready = items.filter(item => !item.missing);

    if (!ready.length) {
        nodes.push(
            text("行情暂不可用", 193, 82, 16, { align: "center", weight: 700, fill: "$text" }),
            text("检查网络后点击刷新，或稍后再试", 193, 106, 11, { align: "center", fill: "$muted" })
        );
        nodes.push(...refreshButton(170));
        return { height: 196, nodes };
    }

    ready.forEach((item, i) => {
        const y = LIST_TOP + i * ROW_H;
        const q = item.quote;
        const color = sideColor(q, colors);
        const stamp = stampTime(q.stamp);
        const subLine = q.stale ? (stamp ? `上次报价 ${stamp}` : "上次报价") : q.code.toUpperCase();

        nodes.push({ rect: [0, y, 387, ROW_H - 5], r: 10, fill: "$card" });
        nodes.push(text(visible(q.name, 8), 12, y + 13, 12, {
            weight: 700, fill: "$text", max_width: 110
        }));
        nodes.push(text(subLine, 12, y + 28, 9, { fill: "$dim", max_width: 150 }));

        nodes.push(text(q.price.toFixed(2), 375, y + 14, 15, {
            align: "right", weight: 700, fill: color, max_width: 120
        }));
        nodes.push(text(summaryText(q), 375, y + 30, 10, {
            align: "right", fill: color, max_width: 150
        }));

        if (item.profit != null) {
            nodes.push(text(`成本 ${item.cost.toFixed(2)} · ${item.shares} 股`, 12, y + 39, 9, {
                fill: "$dim", max_width: 180
            }));
            if (flagOn(settings.show_profit)) {
                const profitColor = item.profit >= 0 ? colors.up : colors.down;
                nodes.push(text(`盈亏 ${sign(item.profit)}${fmtMoney(item.profit)}`, 375, y + 39, 9, {
                    align: "right", fill: profitColor, max_width: 170
                }));
            }
        } else {
            nodes.push(text("未填写成本价与持股数量", 12, y + 39, 9, { fill: "$muted" }));
        }
    });

    const height = Math.max(96, LIST_TOP + Math.min(ready.length, VISIBLE_ROWS) * ROW_H + 22);
    if (ready.length > VISIBLE_ROWS) {
        // 只滚动列表。行数变化时更换标识，避免沿用长列表的旧偏移。
        nodes = [{
            id: "stocks-" + ready.length,
            clip: [0, LIST_TOP, 387, VISIBLE_ROWS * ROW_H - 5],
            scroll: { axis: "y", content: ready.length * ROW_H - 5 },
            group: nodes
        }];
        if (!view.invalid.length) {
            nodes.push(text(`共 ${ready.length} 只 · 滚轮查看更多`, 12, height - 11, 9, { fill: "$muted" }));
        }
    }
    if (view.invalid.length) {
        nodes.push(text(`另有 ${view.invalid.length} 段代码格式不正确，已忽略`, 12, height - 11, 9, {
            fill: "$muted", max_width: 240
        }));
    }
    nodes.push(...refreshButton(height - 26));
    return { height, nodes };
}

function toPinned(first, settings) {
    if (!first?.quote || first.quote.stale) return null;
    const q = first.quote;
    const colors = palette(settings);
    const color = sideColor(q, colors);
    const name = visible(q.name, 6);
    const price = q.price.toFixed(2);
    const percent = `${sign(q.percent)}${q.percent.toFixed(2)}%`;

    let x = 0;
    const nameWidth = textWidth(name, 11);
    const nodes = [
        text(name, x, 15, 11, { fill: "$text", weight: 700, max_width: nameWidth })
    ];
    x += nameWidth + 8;

    const priceWidth = textWidth(price, 11.5);
    nodes.push(text(price, x, 15, 11.5, {
        fill: color, weight: 700, max_width: priceWidth
    }));
    x += priceWidth + 8;

    const percentWidth = textWidth(percent, 10);
    nodes.push(text(percent, x, 15, 10, {
        fill: color, max_width: percentWidth
    }));
    const width = x + percentWidth + 4;

    return { canvas: { width, nodes, fit_width: true } };
}

function refresh(input) {
    const settings = input.settings || {};
    const sources = input.sources || {};
    const storage = input.storage || {};

    const view = buildItems(settings, storage, sources);
    const items = view.items;
    // 仅保留当前自选股的报价，避免更换代码后缓存持续增长。
    const quotes = {};
    for (const item of items) {
        if (item.quote) {
            const { stale, ...saved } = item.quote;
            quotes[item.code] = saved;
        }
    }

    const readyCount = items.filter(item => item.quote && !item.quote.stale).length;
    let mode, status;
    if (!items.length) {
        if (!view.filled) {
            mode = "empty";
            status = { state: "idle", label: "自选股盯盘", summary: "填写股票代码" };
        } else {
            // 宿主状态枚举仅 running/paused/succeeded/error/offline/idle，没有 invalid；
            // 格式错误属于待用户修正，归为 idle，具体格式提示由画布 invalid 分支承载。
            mode = "invalid";
            status = { state: "idle", label: "自选股盯盘", summary: "代码格式不正确" };
        }
    } else if (readyCount) {
        mode = "list";
        status = { state: "succeeded", label: "自选股盯盘", summary: `${readyCount} 只行情` };
    } else {
        mode = "list";
        status = { state: "offline", label: "行情暂不可用" };
    }
    view.mode = mode;

    return {
        status,
        canvas: toCanvas(view, settings),
        pinned: toPinned(items[0], settings),
        storage: { quotes, takenOver: view.tookOver, migrated: view.migrated }
    };
}

function action(input) {
    return refresh(input);
}
