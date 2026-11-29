// 期货岛屿 2.4 · 岛仔插件（api 1 / runtime js / owner status）
// 独立状态页（status.canvas）+ 岛上常驻位（island.pinned）。
//
// 两个宿主约束决定了这一版的写法：
// 1) source_https.rs 会把设置值逐字节百分号编码，点号变 %2E 会被行情接口拒绝（rc:102）。
//    所以清单里每个合约的 URL 用四个市场号字面量 + 设置里的裸代码，逗号是模板字面量不受影响，
//    一次请求覆盖 113/114/115/225 四个市场，脚本再挑真正有数据的那个 —— 用户不用填市场号。
// 2) network.sources 最多 3 个，所以 3 个合约各占一个来源。
//
// 隐私：界面（页面、岛上常驻位）只用用户自填的显示名；真实品种名和 secid 只写进脚本日志。

var SLOT_KEYS = ["a", "b", "c"];
var CONTRACT_SLOTS = [
    { name: "name_1", code: "code_1", fallback: "品种一" },
    { name: "name_2", code: "code_2", fallback: "品种二" },
    { name: "name_3", code: "code_3", fallback: "品种三" }
];

var CODE_RE = /^[A-Za-z0-9]{2,12}$/;

function toNumber(value) {
    if (value === null || value === undefined || value === "") {
        return NaN;
    }
    var parsed = Number(String(value).trim());
    return isFinite(parsed) ? parsed : NaN;
}

function switchOn(value) {
    var text = String(value === undefined || value === null ? "" : value).trim().toLowerCase();
    return text !== "false" && text !== "0" && text !== "off" && text !== "no" && text !== "关闭";
}

function clip(text, limit) {
    var clean = String(text === undefined || text === null ? "" : text)
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
        .trim();
    return clean.slice(0, limit);
}

function textOf(settings, key) {
    return String(settings[key] === undefined || settings[key] === null ? "" : settings[key])
        .replace(/\s+/g, "");
}

function slotState(slot) {
    if (!slot) {
        return { kind: "missing", text: "无数据源" };
    }
    var status = String(slot.status === undefined || slot.status === null ? "" : slot.status);
    if (status && status !== "ready") {
        return { kind: "offline", text: "数据源 " + status };
    }
    if (typeof slot.text !== "string" || !slot.text.trim()) {
        return { kind: "empty", text: "空响应" };
    }
    return { kind: "parsing", text: "" };
}

// ulist 返回 {data:{diff:[{f2 最新, f3 涨跌幅, f4 涨跌额, f12 代码, f13 市场, f14 名称, f124 报价时间}]}}
// 四个市场都放进了同一条请求，这里挑出代码匹配、且有价格的那条。
function pickQuote(text, code) {
    var doc;
    try {
        doc = JSON.parse(text);
    } catch (error) {
        return { reason: "badjson" };
    }
    var data = doc && doc.data;
    var list = data && data.diff;
    if (!list || !list.length) {
        return { reason: "nodata" };
    }
    var target = String(code).toLowerCase();
    var chosen = null;
    for (var index = 0; index < list.length; index++) {
        var item = list[index];
        var itemCode = String(item.f12 === undefined ? "" : item.f12).toLowerCase();
        var last = toNumber(item.f2);
        if (itemCode === target && isFinite(last) && last > 0) {
            chosen = item;
            break;
        }
    }
    if (!chosen) {
        for (var fallback = 0; fallback < list.length; fallback++) {
            var candidate = list[fallback];
            var price = toNumber(candidate.f2);
            if (isFinite(price) && price > 0) {
                chosen = candidate;
                break;
            }
        }
    }
    if (!chosen) {
        return { reason: "nodata" };
    }
    var value = toNumber(chosen.f2);
    var change = toNumber(chosen.f4);
    var rate = toNumber(chosen.f3);
    var stamp = toNumber(chosen.f124);
    var prevClose = toNumber(chosen.f18);
    var prevSettle = toNumber(chosen.f28);
    var decimals = Math.round(value) === value ? 0 : 2;
    return {
        quote: {
            realName: String(chosen.f14 === undefined ? "" : chosen.f14).trim(),
            market: String(chosen.f13 === undefined ? "" : chosen.f13),
            code: String(chosen.f12 === undefined ? "" : chosen.f12),
            last: value,
            change: isFinite(change) ? change : 0,
            rate: isFinite(rate) ? rate : 0,
            // f18 昨收、f28 昨结；东财的 f3/f4 对期货本身就是按昨结算的
            prevClose: isFinite(prevClose) && prevClose > 0 ? prevClose : 0,
            prevSettle: isFinite(prevSettle) && prevSettle > 0 ? prevSettle : 0,
            decimals: decimals,
            stamp: isFinite(stamp) && stamp > 0 ? stamp : 0
        }
    };
}

function grouped(fixed) {
    var parts = String(fixed).split(".");
    var whole = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.length > 1 ? whole + "." + parts[1] : whole;
}

function priceText(quote) {
    return grouped(quote.last.toFixed(quote.decimals));
}

function deltaText(quote) {
    var sign = quote.change > 0 ? "+" : quote.change < 0 ? "-" : "";
    var body = grouped(Math.abs(quote.change).toFixed(quote.decimals));
    var rateSign = quote.rate > 0 ? "+" : quote.rate < 0 ? "-" : "";
    return sign + body + " " + rateSign + Math.abs(quote.rate).toFixed(2) + "%";
}

function clockOf(stamp, offsetMinutes) {
    if (!stamp) {
        return "";
    }
    var local = new Date((stamp + offsetMinutes * 60) * 1000);
    var hour = String(local.getUTCHours());
    var minute = String(local.getUTCMinutes());
    return (hour.length < 2 ? "0" + hour : hour) + ":" + (minute.length < 2 ? "0" + minute : minute);
}

function sideColor(quote) {
    if (quote.change > 0) {
        return "#FF6B6B";
    }
    if (quote.change < 0) {
        return "#58D791";
    }
    return "$muted";
}

// 按设定基准重算涨跌：默认用昨结（东财 f3/f4 即按昨结），可选昨收（f18）
function rebase(quote, basisClose) {
    var base = basisClose ? quote.prevClose : quote.prevSettle;
    if (base > 0) {
        quote.change = quote.last - base;
        quote.rate = (quote.change / base) * 100;
    }
}

function slotLimit(settings) {
    var value = toNumber(settings.slots);
    if (!isFinite(value)) {
        return 3;
    }
    return Math.min(3, Math.max(1, Math.round(value)));
}

function gather(settings, sources, cache, basisClose) {
    var entries = [];
    var kept = {};
    var limit = slotLimit(settings);
    for (var index = 0; index < CONTRACT_SLOTS.length; index++) {
        var config = CONTRACT_SLOTS[index];
        var code = textOf(settings, config.code);
        if (!code) {
            continue;
        }
        var label = clip(textOf(settings, config.name), 12) || config.fallback;
        if (!CODE_RE.test(code)) {
            entries.push({
                code: code, label: label, state: "invalid",
                note: "代码只填字母数字", quote: null, live: false
            });
            continue;
        }
        var slot = sources[SLOT_KEYS[index]];
        var state = slotState(slot);
        var quote = null;
        var live = false;
        if (state.kind === "parsing") {
            var parsed = pickQuote(slot.text, code);
            if (parsed.quote) {
                quote = parsed.quote;
                live = true;
                kept[code] = quote;
            } else {
                state = { kind: parsed.reason, text: parsed.reason === "nodata" ? "无行情" : "响应异常" };
            }
        }
        if (!quote && cache[code] && toNumber(cache[code].last) > 0) {
            quote = cache[code];
            if (state.kind !== "parsing") {
                state = { kind: "cached", text: "缓存" };
            }
        }
        if (quote) {
            rebase(quote, basisClose);
        }
        entries.push({
            code: code,
            label: label,
            quote: quote,
            live: live,
            state: live || state.kind === "parsing" ? "live" : state.kind,
            note: live || state.kind === "parsing" ? "" : state.text,
            slotStatus: slot ? String(slot.status) : "无"
        });
    }
    return { entries: entries.slice(0, limit), kept: kept };
}

function buildCanvas(entries, clock, showDelta) {
    var nodes = [];
    nodes.push({ text: "期货岛屿", at: [0, 18], size: 13, weight: 700, fill: "$text" });
    nodes.push({
        text: clock ? "更新 " + clock : "等待行情",
        at: [387, 18], size: 9.5, align: "right", fill: "$dim"
    });

    for (var index = 0; index < entries.length; index++) {
        var entry = entries[index];
        var top = 34 + index * 48;
        nodes.push({ rect: [0, top, 387, 42], r: 9, fill: "$card" });
        nodes.push({ text: clip(entry.label, 10), at: [12, top + 17], size: 12, weight: 700, fill: "$text", max_width: 160 });
        if (entry.quote) {
            nodes.push({
                text: priceText(entry.quote), at: [375, top + 18],
                size: 15, weight: 700, align: "right", fill: sideColor(entry.quote), max_width: 140
            });
            if (showDelta) {
                nodes.push({
                    text: deltaText(entry.quote), at: [375, top + 34],
                    size: 10, align: "right", fill: sideColor(entry.quote), max_width: 150
                });
            }
        } else {
            nodes.push({ text: "—", at: [375, top + 22], size: 15, align: "right", fill: "$dim" });
            if (entry.note) {
                nodes.push({ text: clip(entry.note, 16), at: [12, top + 33], size: 9, fill: "$dim", max_width: 180 });
            }
        }
    }

    var height = entries.length ? 34 + entries.length * 48 + 6 : 74;
    if (!entries.length) {
        nodes.push({ text: "在插件设置里填合约代码", at: [0, 54], size: 11, fill: "$muted" });
        return { height: height, nodes: nodes };
    }
    var allFailed = true;
    for (var check = 0; check < entries.length; check++) {
        if (entries[check].quote) {
            allFailed = false;
        }
    }
    if (allFailed) {
        nodes.push({ text: "没取到行情，看脚本日志里的状态", at: [0, height - 2], size: 9.5, fill: "$accent", max_width: 387 });
        height += 20;
    }
    return { height: height, nodes: nodes };
}

function estimateWidth(text, size) {
    var px = 0;
    for (var index = 0; index < text.length; index++) {
        px += text.charCodeAt(index) > 127 ? size : size * 0.55;
    }
    return Math.round(px);
}

// 常驻画布：宽度 1-156、高度固定 22；canvas 给数组时宿主每 8 秒切一屏（pinned.rs 的 ROTATION）
function buildPinnedSlides(entries, showDelta) {
    var slides = [];
    for (var index = 0; index < entries.length; index++) {
        var entry = entries[index];
        var line;
        var color = "$text";
        if (entry.quote) {
            line = clip(entry.label, 8) + " " + priceText(entry.quote);
            if (showDelta) {
                line += " " + deltaText(entry.quote);
            }
            color = sideColor(entry.quote);
            if (color === "$muted") {
                color = "$text";
            }
        } else {
            line = clip(entry.label, 8) + " 等待行情";
        }
        var width = Math.min(156, Math.max(48, estimateWidth(line, 12) + 12));
        slides.push({
            width: width,
            nodes: [{
                text: line,
                at: [0, 15],
                size: 12,
                weight: 700,
                fill: color,
                max_width: width - 6
            }]
        });
    }
    return slides.length ? slides : null;
}

// 竖直面板：常驻画布高度被宿主固定为 22，三行只能压到 7px 字号、7px 行距
function buildPinnedPanel(entries, showDelta) {
    if (!entries.length) {
        return null;
    }
    var rows = [];
    var widest = 0;
    for (var index = 0; index < entries.length; index++) {
        var entry = entries[index];
        var line;
        var color = "$text";
        if (entry.quote) {
            line = clip(entry.label, 6) + " " + priceText(entry.quote);
            if (showDelta) {
                line += " " + deltaText(entry.quote);
            }
            color = sideColor(entry.quote);
            if (color === "$muted") {
                color = "$text";
            }
        } else {
            line = clip(entry.label, 6) + " 等待";
        }
        widest = Math.max(widest, estimateWidth(line, 6));
        rows.push({ text: line, color: color });
    }
    var width = Math.min(156, Math.max(48, widest + 8));
    var step = 6.5;
    var nodes = [];
    for (var row = 0; row < rows.length; row++) {
        nodes.push({
            text: rows[row].text,
            at: [0, 7 + row * step],
            size: 6,
            weight: 500,
            fill: rows[row].color,
            max_width: width - 4
        });
    }
    return { width: width, nodes: nodes };
}

function refresh(input) {
    input = input || {};
    var settings = input.settings || {};
    var sources = input.sources || {};
    var storage = input.storage || {};
    var cache = storage.cache || {};

    var nowRaw = toNumber(input.now);
    var nowMs = isFinite(nowRaw) && nowRaw > 0
        ? (nowRaw < 100000000000 ? nowRaw * 1000 : nowRaw)
        : Date.now();
    var offset = input.tz && isFinite(toNumber(input.tz.offset_minutes))
        ? toNumber(input.tz.offset_minutes)
        : 480;

    var result = gather(settings, sources, cache, switchOn(settings.basis_close));
    var showDelta = switchOn(settings.show_delta);
    var newest = 0;
    var quoted = 0;
    for (var index = 0; index < result.entries.length; index++) {
        var entry = result.entries[index];
        if (entry.quote) {
            quoted += 1;
            if (entry.quote.stamp > newest) {
                newest = entry.quote.stamp;
            }
        }
    }
    var clock = clockOf(newest, offset);

    // 真实品种名与 secid 只进日志，不上界面
    for (var log = 0; log < result.entries.length; log++) {
        var item = result.entries[log];
        var slot = sources[SLOT_KEYS[log]];
        var head = slot && typeof slot.text === "string" ? slot.text.slice(0, 50) : "";
        var real = item.quote ? item.quote.realName + "(" + item.quote.market + "." + item.quote.code + ")" : "未取到";
        console.log("[期货岛屿] " + item.code + " => " + real +
            " | 状态=" + (item.slotStatus || (slot ? slot.status : "无")) +
            " | 长度=" + (slot && typeof slot.text === "string" ? slot.text.length : 0) +
            " | 开头=" + head);
    }

    // 岛上常驻位：关轮换 = 竖直三行小字面板；开轮换 = 多屏数组，宿主每 8 秒切一屏
    var rotate = switchOn(settings.rotate);
    var slides = rotate ? buildPinnedSlides(result.entries, showDelta) : null;
    var panel = rotate ? null : buildPinnedPanel(result.entries, showDelta);

    return {
        status: {
            state: quoted ? "succeeded" : "offline",
            label: "期货岛屿",
            summary: quoted
                ? quoted + " 个合约 · " + (clock || "已更新")
                : result.entries.length + " 个合约待更新"
        },
        canvas: buildCanvas(result.entries, clock, showDelta),
        pinned: slides
            ? { canvas: slides }
            : panel
                ? { canvas: panel }
                : null,
        storage: {
            cache: result.kept,
            checkedAt: Math.floor(nowMs / 1000),
            cursor: 0
        }
    };
}
