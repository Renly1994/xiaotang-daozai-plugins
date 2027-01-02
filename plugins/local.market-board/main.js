// 资产行情：币安全市场动态报价、Yahoo 美股高低价与可点击日线，以及 HYPE 的币安日线。
// 用户填写逗号分隔交易对。币安现货的最新价、涨跌、最高、最低都来自币安动态行情。
// 每次刷新取回可点击标的的真实日线并写入 storage。点击一行只改选中项，走势立刻切换。

const INDEX_META = {
    INX: { short: "标普", name: "标普500" },
    IXIC: { short: "纳指", name: "纳斯达克" },
    DJI: { short: "道指", name: "道琼斯" }
};
const INDEX_ORDER = ["INX", "IXIC", "DJI"];
const SOURCE_LABEL = {
    binance: "币安", yahoo: "Yahoo", cache: "缓存"
};
const MAX_CRYPTO = 6;
const MAX_STOCKS = 6;
const MAX_SERIES = 20;
const HYPE_KEY = "HYPEUSDT";
const PAGE_W = 387;
const ROW_H = 26;
const ACCENT = "#E07A6A";

function refresh(input) {
    return render(input || {});
}

function action(input) {
    return render(input || {});
}

function render(input) {
    const settings = input.settings || {};
    const storage = input.storage && typeof input.storage === "object" ? input.storage : {};
    const sources = input.sources || {};
    const nowMs = Number.isFinite(input.now) ? input.now : Date.now();
    const now = Math.floor(nowMs / 1000);
    const colors = palette(settings.up_color);
    const cryptoKeys = parseCryptoList(settings.crypto);
    const stockKeys = parseStockList(settings.stocks);
    const showIndexes = settings.indexes !== "false";
    const favoriteKeys = parseFavoriteList(settings.favorites, cryptoKeys, stockKeys, showIndexes);
    const pinnedKeys = parsePinnedList(settings.pinned, cryptoKeys, stockKeys, showIndexes);
    const stocksAbove = settings.order === "stocks";

    const cryptoSrc = sources.crypto || { status: "unconfigured" };
    const stockSrc = sources.stocks || { status: "unconfigured" };
    const historySrc = sources.history || { status: "unconfigured" };

    const liveBinance = cryptoSrc.status === "ready" ? parseBinance(cryptoSrc.text, cryptoKeys, now) : {};
    const liveSpark = stockSrc.status === "ready" ? parseSpark(stockSrc.text) : { quotes: {}, series: {} };
    const liveKline = historySrc.status === "ready" ? parseKlines(historySrc.text, HYPE_KEY, now) : null;

    const cached = storage.quotes && typeof storage.quotes === "object" ? storage.quotes : {};
    const assembled = assembleQuotes({
        cached, liveBinance, liveSpark: liveSpark.quotes,
        cryptoSrc, stockSrc, cryptoKeys, stockKeys, showIndexes, nowMs
    });
    const quotes = assembled.quotes;
    const series = rememberSeries(storage.series, liveSpark.series, liveKline);
    applySeriesQuotes(quotes, series, now);

    let selected = typeof storage.selected === "string" ? storage.selected : "";
    const picked = parsePick(actionId(input));
    if (picked) selected = picked;
    if (selected && !quotes[selected] && cryptoKeys.indexOf(selected) < 0 && stockKeys.indexOf(selected) < 0
        && INDEX_ORDER.indexOf(selected) < 0) {
        selected = "";
    }
    if (!selected) {
        selected = firstPriced(favoriteKeys.concat(cryptoKeys).concat(stockKeys).concat(showIndexes ? INDEX_ORDER : []), quotes);
    }

    const cryptoRows = cryptoKeys.map(key => rowOf(key, "crypto", quotes[key], nowMs, assembled.cryptoReady));
    const stockRows = stockKeys.map(key => rowOf(key, "stock", quotes[key], nowMs, assembled.stockReady));
    const indexRows = showIndexes ? INDEX_ORDER.map(key => rowOf(key, "index", quotes[key], nowMs, assembled.stockReady)) : [];
    const favoriteRows = favoriteKeys.map(key => {
        const kind = INDEX_META[key] ? "index" : (key.indexOf("USDT") >= 0 ? "crypto" : "stock");
        const ready = kind === "crypto" ? assembled.cryptoReady : assembled.stockReady;
        return rowOf(key, kind, quotes[key], nowMs, ready);
    });
    const priced = cryptoRows.concat(stockRows, indexRows).filter(row => row.price > 0);
    const usClosed = stockRows.concat(indexRows).some(row => row.closed) || isUsSessionClosed(nowMs);
    const session = sessionLabel(nowMs, usClosed);
    const authNeeded = cryptoSrc.status === "unconfigured" && stockSrc.status === "unconfigured"
        && historySrc.status === "unconfigured" && !priced.length;
    const usingCache = priced.length > 0 && assembled.usingCache;
    const latestAt = newestAt(priced);
    const history = buildHistory(selected, series, historySrc.status, stockSrc.status);
    const missingCrypto = cryptoRows.some(row => row.missing);
    const note = statusNote({
        cryptoSrc, stockSrc, historySrc, usingCache, latestAt, authNeeded, session, missingCrypto
    });

    const canvas = buildPage({
        cryptoRows, stockRows, indexRows, favoriteRows, colors, selected, note, authNeeded,
        usClosed, session, history, stocksAbove, quotes
    });
    const pinned = buildPinned({
        input, selected, pinnedKeys, quotes, colors, nowMs, authNeeded
    });
    const status = buildStatus({
        authNeeded, priced, usingCache, usClosed, latestAt, session
    });

    const output = {
        status,
        canvas,
        storage: {
            quotes: snapshotQuotes(quotes),
            series,
            selected: selected || "",
            updatedAt: latestAt || storage.updatedAt || 0
        }
    };
    if (pinned) output.pinned = pinned;
    return output;
}

function palette(upColor) {
    if (upColor === "green") return { up: "#58D791", down: "#FF6B6B" };
    return { up: "#FF6B6B", down: "#58D791" };
}

function actionId(input) {
    const value = input.action;
    if (!value) return "";
    if (typeof value === "string") return value;
    return String(value.id || "");
}

function parsePick(id) {
    const match = /^sel-([a-z0-9_-]+)$/.exec(id || "");
    if (!match) return "";
    return canonKey(match[1].replace(/-/g, "."));
}

function actionOf(key) {
    return "sel-" + String(key || "").toLowerCase().replace(/\./g, "-");
}

function parseCryptoList(raw) {
    const out = [];
    const seen = {};
    const items = cryptoItems(raw);
    for (let i = 0; i < items.length; i++) {
        const key = canonCrypto(items[i]);
        if (!key || seen[key]) continue;
        seen[key] = true;
        out.push(key);
        if (out.length >= MAX_CRYPTO) break;
    }
    return out;
}

function cryptoItems(raw) {
    const text = String(raw || "").trim();
    if (text.charAt(0) === "[") {
        try {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) {
                const items = [];
                for (let i = 0; i < parsed.length; i++) items.push(String(parsed[i] || ""));
                return items;
            }
        } catch (error) {}
    }
    return splitList(text);
}

function parseStockList(raw) {
    const out = [];
    const seen = {};
    for (const item of splitList(raw)) {
        const key = canonStock(item);
        if (!key || INDEX_META[key] || seen[key]) continue;
        seen[key] = true;
        out.push(key);
        if (out.length >= MAX_STOCKS) break;
    }
    return out;
}

function parseFavoriteList(raw, cryptoKeys, stockKeys, showIndexes) {
    return matchListedKeys(raw, cryptoKeys, stockKeys, showIndexes);
}

function parsePinnedList(raw, cryptoKeys, stockKeys, showIndexes) {
    const out = matchListedKeys(raw, cryptoKeys, stockKeys, showIndexes);
    if (out.length) return out;
    return cryptoKeys.concat(stockKeys).slice(0, 3);
}

function matchListedKeys(raw, cryptoKeys, stockKeys, showIndexes) {
    const allowed = {};
    cryptoKeys.forEach(key => { allowed[key] = true; });
    stockKeys.forEach(key => { allowed[key] = true; });
    if (showIndexes) INDEX_ORDER.forEach(key => { allowed[key] = true; });
    const out = [];
    for (const item of splitList(raw)) {
        const key = normalizeListed(item, cryptoKeys, stockKeys);
        if (key && allowed[key] && out.indexOf(key) < 0) out.push(key);
    }
    return out;
}

function normalizeListed(item, cryptoKeys, stockKeys) {
    const upper = String(item || "").trim().toUpperCase();
    if (!upper) return "";
    if (INDEX_META[upper]) return upper;
    if (upper === "标普" || upper === "SPX" || upper === "US.INX" || upper === "^GSPC") return "INX";
    if (upper === "纳指" || upper === "IXIC" || upper === "US.IXIC" || upper === "^IXIC") return "IXIC";
    if (upper === "道指" || upper === "DJI" || upper === "US.DJI" || upper === "^DJI") return "DJI";
    const crypto = canonCrypto(upper);
    if (crypto && cryptoKeys.indexOf(crypto) >= 0) return crypto;
    const stock = canonStock(upper);
    if (stock && stockKeys.indexOf(stock) >= 0) return stock;
    return "";
}

function splitList(raw) {
    return String(raw || "").split(/[,，]/).map(item => item.trim()).filter(Boolean);
}

function canonCrypto(item) {
    let key = String(item || "").trim().toUpperCase().replace(/[-_/]/g, "");
    if (!key) return "";
    if (/USD$/.test(key) && !/USDT$/.test(key)) key = key.slice(0, -3) + "USDT";
    if (/^[A-Z0-9]{2,10}$/.test(key) && key.indexOf("USDT") < 0) key += "USDT";
    return /^[A-Z0-9]{5,20}$/.test(key) ? key : "";
}

function canonStock(item) {
    let key = String(item || "").trim().toUpperCase().replace(/^US/, "");
    if (key.startsWith(".")) key = key.slice(1);
    key = key.replace(/-/g, ".");
    if (key === "BRK.B" || key === "BRKB") return "BRK.B";
    return /^[A-Z.]{1,8}$/.test(key) ? key : "";
}

function canonKey(item) {
    const raw = String(item || "").trim().toUpperCase();
    const upper = raw.replace(/-/g, ".");
    if (INDEX_META[upper]) return upper;
    if (upper === "BRK.B" || upper === "BRKB") return "BRK.B";
    if (/USDT$/.test(raw.replace(/[-_/]/g, ""))) return canonCrypto(raw);
    return canonStock(upper) || canonCrypto(raw);
}

function parseBinance(text, wanted, nowSec) {
    const raw = String(text || "");
    const keys = Array.isArray(wanted) ? wanted : [];
    if (raw.indexOf("\"lastPrice\"") >= 0) return parseBinance24(raw, keys);
    if (raw.indexOf("\"h\":") >= 0 && raw.indexOf("\"c\":") >= 0 && raw.indexOf("\"o\":") >= 0) {
        return parseBinanceDynamic(raw, keys, nowSec);
    }
    const out = {};
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        let price = extractQuotedNumber(raw, "\"symbol\":\"" + key + "\",\"price\":\"");
        if (!(price > 0)) price = extractNearbyPrice(raw, key);
        if (!(price > 0)) continue;
        const quote = quoteOf({
            key, kind: "crypto", name: shortCrypto(key), price,
            change: 0, pct: NaN, high: 0, low: 0, at: 0, source: "binance"
        });
        quote.currency = "USDT";
        out[key] = quote;
    }
    if (Object.keys(out).length || !raw) return out;
    let data;
    try { data = JSON.parse(raw); } catch (error) { data = null; }
    const rows = Array.isArray(data) ? data : (data && data.symbol ? [data] : []);
    const allow = {};
    for (let i = 0; i < keys.length; i++) allow[keys[i]] = true;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== "object") continue;
        const key = canonCrypto(row.symbol);
        if (!key || (keys.length && !allow[key])) continue;
        const price = Number(row.price);
        if (!(price > 0)) continue;
        const quote = quoteOf({
            key, kind: "crypto", name: shortCrypto(key), price,
            change: 0, pct: NaN, high: 0, low: 0, at: 0, source: "binance"
        });
        quote.currency = "USDT";
        out[key] = quote;
    }
    return out;
}

function extractNearbyPrice(text, key) {
    const needle = "\"symbol\":\"" + key + "\"";
    const at = text.indexOf(needle);
    if (at < 0) return 0;
    const from = Math.max(0, at - 48);
    const to = Math.min(text.length, at + needle.length + 48);
    return extractQuotedNumber(text.slice(from, to), "\"price\":\"");
}

function parseBinance24(text, keys) {
    const out = {};
    let data;
    try { data = JSON.parse(text); } catch (error) { return out; }
    const rows = Array.isArray(data) ? data : (data && data.symbol ? [data] : []);
    const allow = {};
    for (let i = 0; i < keys.length; i++) allow[keys[i]] = true;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== "object") continue;
        const key = canonCrypto(row.symbol);
        if (!key || (keys.length && !allow[key])) continue;
        const price = Number(row.lastPrice);
        if (!(price > 0)) continue;
        const high = Number(row.highPrice);
        const low = Number(row.lowPrice);
        const open = Number(row.openPrice);
        let change = Number(row.priceChange);
        let pct = Number(row.priceChangePercent);
        if (!Number.isFinite(change) && open > 0) change = price - open;
        if (!Number.isFinite(pct) && open > 0) pct = (price - open) / open * 100;
        const closeTime = Number(row.closeTime);
        const quote = quoteOf({
            key, kind: "crypto", name: shortCrypto(key), price,
            change: Number.isFinite(change) ? change : 0,
            pct: Number.isFinite(pct) ? pct : NaN,
            high: high > 0 ? high : 0, low: low > 0 ? low : 0,
            at: closeTime > 0 ? Math.floor(closeTime / 1000) : 0,
            source: "binance"
        });
        quote.currency = "USDT";
        out[key] = quote;
    }
    return out;
}

function parseBinanceDynamic(text, keys, nowSec) {
    const out = {};
    let data;
    try { data = JSON.parse(text); } catch (error) { return out; }
    const rows = Array.isArray(data) ? data
        : (data && Array.isArray(data.data) ? data.data : []);
    const allow = {};
    for (let i = 0; i < keys.length; i++) allow[keys[i]] = true;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== "object") continue;
        const key = canonCrypto(row.s || row.symbol);
        if (!key || (keys.length && !allow[key])) continue;
        const price = Number(row.c);
        if (!(price > 0)) continue;
        const high = Number(row.h);
        const low = Number(row.l);
        const open = Number(row.o);
        const change = open > 0 ? price - open : 0;
        const pct = open > 0 ? change / open * 100 : NaN;
        const quote = quoteOf({
            key, kind: "crypto", name: shortCrypto(key), price,
            change, pct,
            high: high > 0 ? high : 0, low: low > 0 ? low : 0,
            at: nowSec > 0 ? nowSec : 0, source: "binance"
        });
        quote.currency = "USDT";
        out[key] = quote;
    }
    return out;
}

function extractQuotedNumber(text, needle) {
    const at = text.indexOf(needle);
    if (at < 0) return 0;
    const start = at + needle.length;
    const end = text.indexOf("\"", start);
    if (end < 0) return 0;
    return Number(text.slice(start, end));
}

function parseKlines(text, chartKey, nowSec) {
    let data;
    try { data = JSON.parse(text); } catch (error) { return null; }
    if (!Array.isArray(data) || data.length < 2 || !chartKey) return null;
    const points = [];
    let high = 0;
    let low = 0;
    for (let i = 0; i < data.length; i++) {
        const row = data[i];
        if (!Array.isArray(row) || row.length < 5) continue;
        const openTime = Number(row[0]);
        const candleHigh = Number(row[2]);
        const candleLow = Number(row[3]);
        const close = Number(row[4]);
        if (!(close > 0) || !(openTime > 0)) continue;
        points.push([Math.floor(openTime / 1000), close]);
        if (i === data.length - 1) {
            high = candleHigh;
            low = candleLow;
        }
    }
    if (points.length < 2) return null;
    const prevClose = points[points.length - 2][1];
    const last = data[data.length - 1];
    const closeTime = Array.isArray(last) ? Math.floor(Number(last[6]) / 1000) : 0;
    const at = closeTime > 0 && closeTime <= nowSec + 120 ? closeTime : nowSec;
    return {
        key: chartKey,
        points,
        prevClose: prevClose > 0 ? prevClose : 0,
        high: high > 0 ? high : 0,
        low: low > 0 ? low : 0,
        at,
        source: "binance"
    };
}

function parseSpark(text) {
    const quotes = {};
    const series = {};
    let data;
    try { data = JSON.parse(text); } catch (error) { return { quotes, series }; }
    if (!data || typeof data !== "object") return { quotes, series };
    const items = sparkItemsOf(data);
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item || typeof item !== "object") continue;
        const key = localKeyFromYahoo(item.symbol);
        if (!key) continue;
        const points = sparkPointsOf(item);
        const high = Number(item.high);
        const low = Number(item.low);
        if (points.length >= 2) {
            const prevClose = points.length >= 2 ? points[points.length - 2][1] : 0;
            series[key] = {
                points,
                prevClose: prevClose > 0 ? prevClose : 0,
                high: high > 0 ? high : 0,
                low: low > 0 ? low : 0,
                at: item.at > 0 ? item.at : (points[points.length - 1][0] || 0),
                source: "yahoo"
            };
        }
        const price = Number(item.price);
        if (!(price > 0)) continue;
        const prev = Number(item.prev) > 0 ? Number(item.prev)
            : (points.length >= 2 ? points[points.length - 2][1] : 0);
        let change = Number(item.change);
        let pct = Number(item.pct);
        if (!Number.isFinite(change) && prev > 0) change = price - prev;
        if (!Number.isFinite(pct) && prev > 0) pct = change / prev * 100;
        const stats = {
            price, prev: prev > 0 ? prev : 0,
            change: Number.isFinite(change) ? change : 0,
            pct: Number.isFinite(pct) ? pct : NaN,
            high: high > 0 ? high : 0,
            low: low > 0 ? low : 0,
            at: item.at > 0 ? item.at : 0
        };
        if (key.indexOf("USDT") >= 0) continue;
        quotes[key] = quoteOf({
            key, kind: INDEX_META[key] ? "index" : "stock",
            name: INDEX_META[key] ? INDEX_META[key].short : key,
            price, prev: stats.prev,
            change: stats.change,
            pct: stats.pct,
            high: stats.high, low: stats.low,
            at: stats.at, source: "yahoo"
        });
    }
    return { quotes, series };
}

function sparkItemsOf(data) {
    const out = [];
    if (data.spark && Array.isArray(data.spark.result)) {
        for (let i = 0; i < data.spark.result.length; i++) {
            const row = data.spark.result[i];
            const resp = row && Array.isArray(row.response) ? row.response[0] : null;
            if (!resp || typeof resp !== "object") continue;
            const meta = resp.meta && typeof resp.meta === "object" ? resp.meta : {};
            const quote = resp.indicators && Array.isArray(resp.indicators.quote) ? resp.indicators.quote[0] : {};
            const price = Number(meta.regularMarketPrice) > 0 ? Number(meta.regularMarketPrice)
                : (Number(meta.fulldayPrice) > 0 ? Number(meta.fulldayPrice) : 0);
            const pct = Number.isFinite(Number(meta.regularMarketChangePercent))
                ? Number(meta.regularMarketChangePercent) : Number(meta.fulldayChangePercent);
            out.push({
                symbol: meta.symbol || row.symbol,
                timestamp: resp.timestamp,
                close: quote && quote.close,
                price,
                prev: Number(meta.chartPreviousClose) > 0 ? Number(meta.chartPreviousClose) : Number(meta.previousClose),
                change: Number(meta.fulldayChange),
                pct,
                high: Number(meta.regularMarketDayHigh),
                low: Number(meta.regularMarketDayLow),
                at: Number(meta.regularMarketTime) || 0
            });
        }
        return out;
    }
    const symbols = Object.keys(data);
    for (let i = 0; i < symbols.length; i++) {
        const item = data[symbols[i]];
        if (!item || typeof item !== "object") continue;
        out.push({
            symbol: item.symbol || symbols[i],
            timestamp: item.timestamp,
            close: item.close,
            price: Number(item.fulldayPrice),
            prev: Number(item.chartPreviousClose),
            change: Number(item.fulldayChange),
            pct: Number(item.fulldayChangePercent),
            high: 0,
            low: 0,
            at: Array.isArray(item.timestamp) && item.timestamp.length
                ? Number(item.timestamp[item.timestamp.length - 1]) : 0
        });
    }
    return out;
}

function sparkPointsOf(item) {
    const stamps = Array.isArray(item.timestamp) ? item.timestamp : [];
    const closes = Array.isArray(item.close) ? item.close : [];
    const points = [];
    const n = Math.min(stamps.length, closes.length);
    for (let i = 0; i < n; i++) {
        const at = Number(stamps[i]);
        const close = Number(closes[i]);
        if (at > 0 && close > 0) points.push([at, close]);
    }
    return points;
}

function localKeyFromYahoo(symbol) {
    const raw = String(symbol || "").trim();
    if (raw === "^GSPC" || raw === "GSPC") return "INX";
    if (raw === "^IXIC" || raw === "IXIC") return "IXIC";
    if (raw === "^DJI" || raw === "DJI") return "DJI";
    if (raw === "BRK-B" || raw === "BRK.B") return "BRK.B";
    if (raw === "HYPE32196-USD") return "HYPEUSDT";
    if (/^[A-Z0-9]+-USD$/.test(raw)) return raw.slice(0, -4) + "USDT";
    return canonStock(raw);
}

function quoteOf(item) {
    return {
        key: item.key,
        kind: item.kind,
        name: item.name,
        price: item.price,
        prev: item.prev || 0,
        change: item.change,
        pct: item.pct,
        high: item.high,
        low: item.low,
        at: item.at || 0,
        stamp: item.stamp || "",
        currency: item.kind === "crypto" ? "USDT" : "USD",
        source: item.source,
        statSource: item.statSource || item.source,
        closed: false
    };
}

function assembleQuotes(state) {
    const quotes = {};
    const liveKeys = {};
    const cachedKeys = Object.keys(state.cached);
    for (let i = 0; i < cachedKeys.length; i++) {
        const item = state.cached[cachedKeys[i]];
        if (item && item.price > 0) {
            const cachedQuote = cloneQuote(item);
            cachedQuote.source = "cache";
            quotes[cachedKeys[i]] = cachedQuote;
        }
    }

    const cryptoReady = state.cryptoSrc.status === "ready";
    const stockReady = state.stockSrc.status === "ready";
    const wantedStocks = state.stockKeys.concat(state.showIndexes ? INDEX_ORDER : []);

    for (let i = 0; i < state.cryptoKeys.length; i++) {
        const key = state.cryptoKeys[i];
        if (state.cryptoSrc.status === "ready" && state.liveBinance[key]) {
            quotes[key] = cloneQuote(state.liveBinance[key]);
            liveKeys[key] = true;
        }
    }
    for (let i = 0; i < wantedStocks.length; i++) {
        const key = wantedStocks[i];
        if (state.stockSrc.status === "ready" && state.liveSpark[key]) {
            quotes[key] = cloneQuote(state.liveSpark[key]);
            liveKeys[key] = true;
        }
    }

    const keys = Object.keys(quotes);
    for (let i = 0; i < keys.length; i++) {
        const quote = quotes[keys[i]];
        if (quote.kind === "stock" || quote.kind === "index") quote.closed = isUsClosed(quote, state.nowMs);
    }

    const cryptoFail = state.cryptoSrc.status !== "ready";
    const stockFail = state.stockSrc.status !== "ready";
    const usingCache = (cryptoFail || stockFail) && keys.some(key => quotes[key] && quotes[key].source === "cache");
    return { quotes, liveKeys, cryptoReady, stockReady, usingCache };
}

function cloneQuote(item) {
    return {
        key: item.key, kind: item.kind, name: item.name, price: item.price,
        prev: item.prev || 0, change: item.change, pct: item.pct,
        high: item.high, low: item.low, at: item.at || 0, stamp: item.stamp || "",
        currency: item.currency || "", source: item.source || "cache", closed: !!item.closed
    };
}

function rememberSeries(previous, sparkSeries, liveKline) {
    const series = {};
    const prev = previous && typeof previous === "object" ? previous : {};
    const keys = Object.keys(prev);
    for (let i = 0; i < keys.length; i++) {
        const item = prev[keys[i]];
        if (item && Array.isArray(item.points) && item.points.length >= 2) {
            series[keys[i]] = {
                points: item.points,
                prevClose: item.prevClose || 0,
                high: item.high || 0,
                low: item.low || 0,
                at: item.at || 0,
                source: item.source || "cache"
            };
        }
    }
    const spark = sparkSeries && typeof sparkSeries === "object" ? sparkSeries : {};
    const sparkKeys = Object.keys(spark);
    for (let i = 0; i < sparkKeys.length; i++) {
        const key = sparkKeys[i];
        const item = spark[key];
        if (item && Array.isArray(item.points) && item.points.length >= 2) {
            series[key] = {
                points: item.points,
                prevClose: item.prevClose || 0,
                high: item.high || 0,
                low: item.low || 0,
                at: item.at || 0,
                source: "yahoo"
            };
        }
    }
    if (liveKline && liveKline.points.length >= 2) {
        series[HYPE_KEY] = {
            points: liveKline.points,
            prevClose: liveKline.prevClose,
            high: liveKline.high,
            low: liveKline.low,
            at: liveKline.at,
            source: "binance"
        };
    }
    const kept = Object.keys(series);
    if (kept.length > MAX_SERIES) {
        for (let i = 0; i < kept.length && Object.keys(series).length > MAX_SERIES; i++) {
            if (kept[i] !== HYPE_KEY) delete series[kept[i]];
        }
    }
    return series;
}

function applySeriesQuotes(quotes, series, nowSec) {
    const keys = Object.keys(series);
    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const quote = quotes[key];
        const item = series[key];
        if (!quote || !item || !(quote.price > 0)) continue;
        if (quote.kind === "crypto") continue;
        if (Number.isFinite(quote.pct) && quote.high > 0 && quote.low > 0) continue;
        if (!Number.isFinite(quote.pct) && item.prevClose > 0) {
            quote.prev = item.prevClose;
            quote.change = quote.price - item.prevClose;
            quote.pct = quote.change / item.prevClose * 100;
        }
        if (!(quote.high > 0) && item.high > 0) quote.high = item.high;
        if (!(quote.low > 0) && item.low > 0) quote.low = item.low;
        if (item.at > 0 && !(quote.at > 0)) quote.at = item.at > nowSec ? nowSec : item.at;
        if (quote.source === "cache") quote.source = "cache";
    }
}

function snapshotQuotes(quotes) {
    const out = {};
    const keys = Object.keys(quotes);
    for (let i = 0; i < keys.length && i < 28; i++) {
        const q = quotes[keys[i]];
        if (!q || !(q.price > 0)) continue;
        out[keys[i]] = {
            key: q.key, kind: q.kind, name: q.name, price: q.price,
            change: q.change, pct: q.pct, high: q.high, low: q.low,
            at: q.at || 0, stamp: q.stamp || "", currency: q.currency || "",
            source: q.source || "cache", closed: !!q.closed
        };
    }
    return out;
}

function rowOf(key, kind, quote, nowMs, sourceReady) {
    const closed = kind !== "crypto" ? (quote ? isUsClosed(quote, nowMs) : isUsSessionClosed(nowMs)) : false;
    const missing = !quote && sourceReady === true;
    return {
        key, kind,
        name: kind === "crypto" ? shortCrypto(key) : (INDEX_META[key] ? INDEX_META[key].short : key),
        price: quote && quote.price > 0 ? quote.price : 0,
        change: quote ? quote.change : 0,
        pct: quote ? quote.pct : NaN,
        high: quote ? quote.high : 0,
        low: quote ? quote.low : 0,
        at: quote ? quote.at : 0,
        stamp: quote ? quote.stamp : "",
        source: quote ? quote.source : "",
        closed, missing
    };
}

function shortCrypto(symbol) {
    return String(symbol || "").replace(/USDT$|USDC$|BUSD$/, "") || symbol;
}

function newestAt(rows) {
    let at = 0;
    for (let i = 0; i < rows.length; i++) if (rows[i].at > at) at = rows[i].at;
    return at;
}

function firstPriced(keys, quotes) {
    for (let i = 0; i < keys.length; i++) {
        if (quotes[keys[i]] && quotes[keys[i]].price > 0) return keys[i];
    }
    return keys[0] || "";
}

function buildHistory(selected, series, historyStatus, stockStatus) {
    const item = selected && series[selected] ? series[selected] : null;
    const points = item && Array.isArray(item.points) ? item.points : [];
    if (points.length >= 2) {
        const label = points.length >= 30 ? "近30日" : ("近" + points.length + "日");
        let source = item.source || "cache";
        if (selected === HYPE_KEY && historyStatus === "ready" && source === "binance") source = "binance";
        else if (stockStatus !== "ready" && historyStatus !== "ready") source = "cache";
        return {
            key: selected,
            label,
            source,
            points,
            empty: ""
        };
    }
    return {
        key: selected,
        label: "暂无日线",
        source: "",
        points: [],
        empty: selected ? "正在更新走势" : "暂无日线"
    };
}

function statusNote(state) {
    if (state.authNeeded) return "请授权数据源";
    const parts = [state.session, "币安", "Yahoo"];
    if (state.cryptoSrc.status === "unconfigured") parts.push("加密未授权");
    else if (state.cryptoSrc.status !== "ready") parts.push("币安暂不可用");
    if (state.stockSrc.status === "unconfigured") parts.push("美股未授权");
    else if (state.stockSrc.status !== "ready") parts.push("Yahoo 暂不可用");
    if (state.historySrc.status === "offline") parts.push("日线暂不可用");
    if (state.missingCrypto) parts.push("有代码不是币安现货");
    if (state.usingCache && state.latestAt) parts.push("缓存 " + formatStamp(state.latestAt));
    else if (state.latestAt) parts.push("更新 " + formatStamp(state.latestAt));
    return parts.join(" · ");
}

function buildStatus(state) {
    if (state.authNeeded) return { state: "idle", label: "请授权数据源" };
    if (!state.priced.length) return { state: "offline", label: "行情暂不可用" };
    const status = {
        state: state.usingCache ? "offline" : "succeeded",
        label: state.usClosed ? "资产行情 · 已收盘" : "资产行情",
        summary: state.priced.length + " 项报价 · " + state.session
    };
    if (state.latestAt) status.observed_at = state.latestAt;
    return status;
}

function sessionLabel(nowMs, usClosed) {
    const ny = nyParts(nowMs);
    if (ny.dow === 0 || ny.dow === 6) return "周末休市";
    const minutes = ny.hour * 60 + ny.minute;
    if (minutes < 9 * 60 + 30) return "美股未开盘";
    if (minutes >= 16 * 60 || usClosed) return "美股已收盘";
    return "美股交易中";
}

function isUsSessionClosed(nowMs) {
    const ny = nyParts(nowMs);
    if (ny.dow === 0 || ny.dow === 6) return true;
    const minutes = ny.hour * 60 + ny.minute;
    return minutes < 9 * 60 + 30 || minutes >= 16 * 60;
}

function withoutFavorites(rows, favoriteKeys) {
    const skip = {};
    for (let i = 0; i < favoriteKeys.length; i++) skip[favoriteKeys[i]] = true;
    const out = [];
    for (let i = 0; i < rows.length; i++) {
        if (!skip[rows[i].key]) out.push(rows[i]);
    }
    return out;
}

function buildPage(view) {
    const nodes = [];
    nodes.push(text("资产行情", 0, 18, 15, { weight: 700, fill: "$text" }));
    nodes.push(text(view.session, PAGE_W, 18, 11, {
        align: "right", fill: view.usClosed ? "$accent" : "$muted", max_width: 90
    }));

    if (view.authNeeded) {
        nodes.push(text("请授权数据源", PAGE_W / 2, 88, 16, { align: "center", weight: 700, fill: "$text" }));
        nodes.push(text("在已安装插件中允许币安和 Yahoo 行情", PAGE_W / 2, 114, 12, {
            align: "center", fill: "$muted", max_width: 330
        }));
        return { height: 168, nodes };
    }

    let y = 28;
    y = drawIndexes(nodes, view.indexRows, y, view.colors, view.selected);
    const favoriteKeys = view.favoriteRows.map(row => row.key);
    const cryptoRows = withoutFavorites(view.cryptoRows, favoriteKeys);
    const stockRows = withoutFavorites(view.stockRows, favoriteKeys);
    const chartH = 118;
    const footerH = 16;
    const listTop = y + 2;
    const listBudget = 360 - listTop - chartH - footerH;
    const listNodes = [];
    let listY = 0;
    if (view.favoriteRows.length) listY = drawSection(listNodes, "自选", view.favoriteRows, listY, view.colors, view.selected);
    if (view.stocksAbove) {
        if (stockRows.length) listY = drawSection(listNodes, "美股", stockRows, listY, view.colors, view.selected);
        if (cryptoRows.length) listY = drawSection(listNodes, "加密货币", cryptoRows, listY, view.colors, view.selected);
    } else {
        if (cryptoRows.length) listY = drawSection(listNodes, "加密货币", cryptoRows, listY, view.colors, view.selected);
        if (stockRows.length) listY = drawSection(listNodes, "美股", stockRows, listY, view.colors, view.selected);
    }
    const listH = Math.max(52, Math.min(listBudget, Math.max(listY, 52)));
    const contentH = Math.max(listH, listY + 2);
    if (contentH > listH) {
        nodes.push({
            clip: [0, listTop, PAGE_W, listH],
            scroll: { axis: "y", content: contentH },
            group: listNodes.map(node => shiftNode(node, 0, listTop))
        });
    } else {
        for (let i = 0; i < listNodes.length; i++) nodes.push(shiftNode(listNodes[i], 0, listTop));
    }

    const histTop = listTop + listH + 4;
    drawHistory(nodes, view.history, view.quotes[view.selected], view.colors, histTop);
    nodes.push(text(view.note || "等待行情", 0, histTop + chartH + 10, 9, { fill: "$dim", max_width: 387 }));
    return { height: Math.min(360, histTop + chartH + 16), nodes };
}

function drawIndexes(nodes, rows, top, colors, selected) {
    if (!rows.length) return top;
    const gap = 8;
    const w = (PAGE_W - gap * 2) / 3;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const x = i * (w + gap);
        const tone = row.price > 0 ? (row.pct > 0 ? colors.up : row.pct < 0 ? colors.down : "$muted") : "$dim";
        const action = actionOf(row.key);
        const on = selected === row.key;
        nodes.push({
            rect: [x, top, w, 36], r: 8,
            fill: on ? ACCENT + "1F" : "$track",
            hover: { fill: "$card", details: hoverLines(row) },
            hit: { action }
        });
        if (on) nodes.push({ rect: [x, top + 8, 2.5, 20], r: 1.2, fill: "$accent" });
        nodes.push(text(row.name, x + 10, top + 14, 10, { fill: "$muted", hit: { action } }));
        nodes.push(text(row.price > 0 ? formatPrice(row.price, "index") : (row.missing ? "暂无" : "—"), x + 10, top + 30, 12, {
            weight: 700, fill: "$text", max_width: 70
        }));
        nodes.push(text(row.price > 0 ? formatPct(row.pct) : "—", x + w - 8, top + 30, 10, {
            align: "right", weight: 700, fill: tone, max_width: 54
        }));
    }
    return top + 42;
}

function drawSection(nodes, title, rows, top, colors, selected) {
    nodes.push(text(title, 0, top + 14, 11, { weight: 700, fill: "$muted" }));
    let y = top + 20;
    if (!rows.length) {
        nodes.push(text("还没有代码", 0, y + 16, 11, { fill: "$muted" }));
        return y + 24;
    }
    for (let i = 0; i < rows.length; i++) {
        drawRow(nodes, rows[i], y, colors, selected === rows[i].key, i < rows.length - 1);
        y += ROW_H;
    }
    return y + 4;
}

function drawRow(nodes, row, y, colors, selected, hairline) {
    const tone = row.price > 0 && Number.isFinite(row.pct)
        ? (row.pct > 0 ? colors.up : row.pct < 0 ? colors.down : "$muted")
        : (row.price > 0 ? "$text" : "$dim");
    const action = actionOf(row.key);
    nodes.push({
        rect: [0, y, PAGE_W, ROW_H],
        fill: "#00000000",
        hover: { fill: "$card", details: hoverLines(row) },
        hit: { action }
    });
    if (selected) {
        nodes.push({ rect: [0, y + 1, PAGE_W, ROW_H - 2], r: 7, fill: ACCENT + "1F" });
        nodes.push({ rect: [0, y + 7, 2.5, 12], r: 1.2, fill: "$accent" });
    }
    nodes.push(text(row.name, 10, y + 18, 12, { weight: selected ? 700 : 500, fill: "$text", max_width: 78, hit: { action } }));
    nodes.push(text(row.price > 0 ? formatPrice(row.price, row.kind) : missingText(row), 268, y + 18, 13, {
        align: "right", weight: 700, fill: row.price > 0 ? "$text" : "$dim", max_width: 96
    }));
    nodes.push(text(row.price > 0 ? formatPct(row.pct) : "—", 372, y + 18, 11, {
        align: "right", weight: 700, fill: tone, max_width: 70
    }));
    if (row.closed) nodes.push(text("收", 318, y + 18, 9, { fill: "$dim" }));
    if (hairline && !selected) {
        nodes.push({ line: [10, y + ROW_H - 0.5, 372, y + ROW_H - 0.5], stroke: "$track", width: 1 });
    }
}

function missingText(row) {
    if (!row.missing) return "—";
    return row.kind === "crypto" ? "非现货" : "暂无";
}

function drawHistory(nodes, history, quote, colors, top) {
    const kind = history.key && String(history.key).indexOf("USDT") >= 0 ? "crypto" : (INDEX_META[history.key] ? "index" : "stock");
    const name = history.key ? displayName(history.key) : "走势";
    const price = quote && quote.price > 0 ? quote.price : 0;
    const pct = quote ? quote.pct : NaN;
    const tone = price > 0 && Number.isFinite(pct)
        ? (pct > 0 ? colors.up : pct < 0 ? colors.down : "$muted")
        : "$muted";
    nodes.push(text(name, 0, top + 16, 12, { weight: 700, fill: "$text", max_width: 70 }));
    nodes.push(text(price > 0 ? formatPrice(price, kind) : "—", 78, top + 18, 20, {
        weight: 800, fill: "$text", max_width: 120
    }));
    nodes.push(text(price > 0 ? formatPct(pct) : "—", PAGE_W, top + 16, 12, {
        align: "right", weight: 700, fill: tone, max_width: 80
    }));
    const src = history.source ? (SOURCE_LABEL[history.source] || history.source) : "";
    nodes.push(text((history.label || "") + (src ? " · " + src : ""), PAGE_W, top + 32, 10, {
        align: "right", fill: "$dim", max_width: 120
    }));

    const prices = [];
    const stamps = [];
    const points = history.points || [];
    for (let i = 0; i < points.length; i++) {
        const value = Number(points[i][1]);
        if (value > 0) {
            prices.push(value);
            stamps.push(Number(points[i][0]) || 0);
        }
    }
    if (price > 0 && prices.length && Math.abs(prices[prices.length - 1] - price) > 1e-8) {
        prices.push(price);
        stamps.push(quote && quote.at ? quote.at : stamps[stamps.length - 1]);
    }
    if (prices.length < 2) {
        nodes.push(text(history.empty || "暂无日线", 0, top + 72, 12, { fill: "$muted", max_width: 360 }));
        return;
    }

    const left = 0;
    const right = PAGE_W;
    const chartTop = top + 40;
    const bottom = top + 100;
    const coords = sparkPoints(prices, left, chartTop, right - left, bottom - chartTop);
    const stroke = tone.charAt(0) === "#" ? tone : ACCENT;
    nodes.push({
        points: coords,
        stroke,
        width: 1.8,
        cap: "round",
        area: bottom,
        fill: { linear: [[left, chartTop], [left, bottom]], stops: [[0, stroke + "55"], [1, stroke + "00"]] },
        tips: coords.map((pt, index) => ({
            x: pt[0],
            label: stamps[index] ? formatDay(stamps[index]) : "",
            value: formatPrice(prices[index], kind)
        }))
    });
    const last = coords[coords.length - 1];
    nodes.push({ circle: [last[0], last[1], 6], fill: stroke + "50" });
    nodes.push({ circle: [last[0], last[1], 3], fill: stroke, glow: true });
    nodes.push(text(formatDay(stamps[0]), 0, top + 114, 9, { fill: "$dim" }));
    nodes.push(text(formatDay(stamps[stamps.length - 1]), PAGE_W, top + 114, 9, { align: "right", fill: "$dim" }));
}

function sparkPoints(prices, x, y, w, h) {
    let low = prices[0];
    let high = prices[0];
    for (let i = 1; i < prices.length; i++) {
        if (prices[i] < low) low = prices[i];
        if (prices[i] > high) high = prices[i];
    }
    if (!(high > low)) high = low + 1;
    return prices.map((price, index) => [
        round(x + index * w / (prices.length - 1)),
        round(y + (high - price) / (high - low) * h)
    ]);
}

function hoverLines(row) {
    const high = row.high > 0 ? formatPrice(row.high, row.kind) : "—";
    const low = row.low > 0 ? formatPrice(row.low, row.kind) : "—";
    const change = Number.isFinite(row.pct) && Number.isFinite(row.change) ? formatSigned(row.change, row.kind) : "—";
    const when = row.stamp || (row.at ? formatStamp(row.at) : "—");
    const source = SOURCE_LABEL[row.source] || row.source || "—";
    const session = row.kind === "crypto" ? "全天交易" : (row.closed ? "已收盘" : "交易中");
    const lines = [
        "最高 " + high,
        "最低 " + low,
        "涨跌额 " + change,
        "更新 " + when,
        "来源 " + source,
        session
    ];
    if (row.missing) lines.push(row.kind === "crypto" ? "不是币安现货交易对" : "所选来源没有该代码");
    return lines.slice(0, 10);
}

function displayName(key) {
    if (INDEX_META[key]) return INDEX_META[key].short;
    if (String(key).indexOf("USDT") >= 0) return shortCrypto(key);
    return key;
}

function shiftNode(node, dx, dy) {
    const out = {};
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i++) out[keys[i]] = node[keys[i]];
    if (Array.isArray(out.rect)) out.rect = [out.rect[0] + dx, out.rect[1] + dy, out.rect[2], out.rect[3]];
    if (Array.isArray(out.at)) out.at = [out.at[0] + dx, out.at[1] + dy];
    if (Array.isArray(out.line)) out.line = [out.line[0] + dx, out.line[1] + dy, out.line[2] + dx, out.line[3] + dy];
    if (Array.isArray(out.points)) out.points = out.points.map(pt => [pt[0] + dx, pt[1] + dy]);
    if (Array.isArray(out.group)) out.group = out.group.map(child => shiftNode(child, dx, dy));
    if (Array.isArray(out.clip)) out.clip = [out.clip[0] + dx, out.clip[1] + dy, out.clip[2], out.clip[3]];
    return out;
}

function buildPinned(state) {
    if (state.authNeeded) {
        const canvas = pinnedMessage("请授权数据源");
        const pinned = { canvas };
        if (state.input.supports_pinned_side_canvas === true) pinned.side_canvas = sideMessage("授权");
        return pinned;
    }
    const keys = [];
    if (state.selected && state.quotes[state.selected] && state.quotes[state.selected].price > 0) keys.push(state.selected);
    for (let i = 0; i < state.pinnedKeys.length; i++) {
        const key = state.pinnedKeys[i];
        if (keys.indexOf(key) < 0 && state.quotes[key] && state.quotes[key].price > 0) keys.push(key);
    }
    if (!keys.length) {
        const canvas = pinnedMessage("暂无行情");
        const pinned = { canvas };
        if (state.input.supports_pinned_side_canvas === true) pinned.side_canvas = sideMessage("—");
        return pinned;
    }
    const canvases = keys.map(key => pinnedCanvas(state.quotes[key], state.colors, state.nowMs));
    const pinned = { canvas: canvases.length === 1 ? canvases[0] : canvases };
    if (state.input.supports_pinned_side_canvas === true) pinned.side_canvas = sideCanvas(state.quotes[keys[0]], state.colors);
    return pinned;
}

function pinnedCanvas(quote, colors, nowMs) {
    const closed = quote.kind !== "crypto" && isUsClosed(quote, nowMs);
    const tone = Number.isFinite(quote.pct)
        ? (quote.pct > 0 ? colors.up : quote.pct < 0 ? colors.down : "$text")
        : "$text";
    const name = quote.kind === "crypto" ? shortCrypto(quote.key) : (INDEX_META[quote.key] ? INDEX_META[quote.key].short : quote.key);
    const nodes = [
        text(name, 4, 15, 11, { weight: 700, fill: "$text", max_width: 34 }),
        text(formatPrice(quote.price, quote.kind), 40, 15, 11, { weight: 700, fill: "$text", max_width: 54 }),
        text(formatPctShort(quote.pct), 152, 15, 11, { align: "right", weight: 700, fill: tone, max_width: 42 })
    ];
    if (closed) nodes.push(text("收", 96, 15, 9, { fill: "$dim" }));
    return { width: 156, height: 22, nodes };
}

function pinnedMessage(message) {
    return { width: 120, height: 22, fit_width: true, nodes: [text(message, 0, 15, 11, { fill: "$muted", max_width: 118 })] };
}

function sideCanvas(quote, colors) {
    const tone = Number.isFinite(quote.pct)
        ? (quote.pct > 0 ? colors.up : quote.pct < 0 ? colors.down : "$text")
        : "$text";
    const name = quote.kind === "crypto" ? shortCrypto(quote.key) : (INDEX_META[quote.key] ? INDEX_META[quote.key].short : quote.key);
    return {
        width: 32, height: 22,
        nodes: [
            text(name.slice(0, 4), 16, 10, 8, { align: "center", weight: 700, fill: "$text", max_width: 30 }),
            text(formatPctShort(quote.pct), 16, 20, 8, { align: "center", weight: 700, fill: tone, max_width: 30 })
        ]
    };
}

function sideMessage(message) {
    return { width: 32, height: 22, nodes: [text(message, 16, 15, 8, { align: "center", fill: "$muted", max_width: 30 })] };
}

function isUsClosed(quote, nowMs) {
    if (isUsSessionClosed(nowMs)) return true;
    if (quote && quote.stamp) {
        const stampMs = parseNyStamp(quote.stamp);
        if (Number.isFinite(stampMs) && nyParts(stampMs).date !== nyParts(nowMs).date) return true;
    } else if (quote && quote.at > 0 && nyParts(quote.at * 1000).date !== nyParts(nowMs).date) {
        return true;
    }
    return false;
}

function parseNyStamp(stamp) {
    const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(stamp || ""));
    if (!match) return NaN;
    const guess = Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]);
    return guess - nyOffsetMin(guess) * 60000;
}

function nyOffsetMin(utcMs) {
    const year = new Date(utcMs).getUTCFullYear();
    const start = Date.UTC(year, 2, nthSunday(year, 2, 2), 7, 0, 0);
    const end = Date.UTC(year, 10, nthSunday(year, 10, 1), 6, 0, 0);
    return utcMs >= start && utcMs < end ? -240 : -300;
}

function nthSunday(year, monthIndex, n) {
    const firstDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
    return 1 + ((7 - firstDow) % 7) + (n - 1) * 7;
}

function nyParts(utcMs) {
    const shifted = new Date(utcMs + nyOffsetMin(utcMs) * 60000);
    const year = shifted.getUTCFullYear();
    const month = shifted.getUTCMonth() + 1;
    const day = shifted.getUTCDate();
    return {
        year, month, day,
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        dow: shifted.getUTCDay(),
        date: year + "-" + pad(month) + "-" + pad(day)
    };
}

function formatPrice(price, kind) {
    if (!(price > 0)) return "—";
    if (kind === "crypto") {
        if (price >= 1000) return String(Math.round(price));
        if (price >= 100) return price.toFixed(1);
        if (price >= 1) return price.toFixed(2);
        if (price >= 0.01) return price.toFixed(4);
        if (price >= 0.0001) return price.toFixed(6);
        return price.toFixed(8);
    }
    return price.toFixed(2);
}

function formatPct(pct) {
    if (!Number.isFinite(pct)) return "—";
    const rounded = Math.round(pct * 100) / 100;
    return (rounded > 0 ? "+" : "") + rounded.toFixed(2) + "%";
}

function formatPctShort(pct) {
    if (!Number.isFinite(pct)) return "—";
    const rounded = Math.round(pct * 10) / 10;
    return (rounded > 0 ? "+" : "") + rounded.toFixed(1) + "%";
}

function formatSigned(value, kind) {
    if (!Number.isFinite(value)) return "—";
    let digits = 2;
    if (kind === "crypto") {
        const abs = Math.abs(value);
        if (abs >= 100) digits = 1;
        else if (abs >= 1) digits = 2;
        else if (abs >= 0.01) digits = 4;
        else if (abs >= 0.0001) digits = 6;
        else digits = 8;
    }
    return (value > 0 ? "+" : "") + value.toFixed(digits);
}

function formatStamp(unixSec) {
    if (!(unixSec > 0)) return "—";
    const local = new Date(unixSec * 1000 + 8 * 3600000);
    return pad(local.getUTCMonth() + 1) + "-" + pad(local.getUTCDate()) + " " + pad(local.getUTCHours()) + ":" + pad(local.getUTCMinutes());
}

function formatDay(unixSec) {
    if (!(unixSec > 0)) return "";
    const local = new Date(unixSec * 1000 + 8 * 3600000);
    return pad(local.getUTCMonth() + 1) + "-" + pad(local.getUTCDate());
}

function text(value, x, y, size, options) {
    return Object.assign({ text: String(value), at: [x, y], size }, options || {});
}

function pad(value) {
    return String(value).padStart(2, "0");
}

function round(value) {
    return Math.round(value * 10) / 10;
}
