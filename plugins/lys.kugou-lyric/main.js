// 酷狗歌词 —— 岛仔独立状态页 + 岛上常驻歌词条（无桥接版）
//
// 把你在酷狗音乐里单曲循环的那首歌填进插件设置（歌名、歌手），
// 收起岛仔时常驻位滚动显示这首歌的当前歌词句，每 60 秒推进一句。
//
// 实现要点（对应岛仔 SDK v1 的约定）：
// 1. refresh 每次都从头运行，需要记住的内容全部放进返回值 storage；
// 2. 两个已授权的 HTTPS 来源（lrclib.net）：
//    - lyric ：/api/get 按歌名+歌手精确取单条，响应小、命中快；
//    - search：/api/search 按歌名模糊搜索，做兜底；
//    谁先成功用谁；两个来源各自独立退避，网络抖动时仍有一个可能在窗口内恢复；
// 3. storage 记录歌词属于哪首歌（song）：换歌后不拿旧歌词顶着，显示"正在找"；
//    miss 只认当前歌；断网时用缓存继续显示；
// 4. 输出为常驻小画布（island.pinned，滚动当前句）；
//    状态详情页仅作承载，只显示插件运行状态。

var DWELL_SECONDS = 60;      // 每句歌词停留时长，与清单 refreshSeconds 对齐
var MAX_LINES = 120;         // 存进 storage 的歌词行数上限
var MAX_LINE_CHARS = 24;     // 单句截断长度
var TRACK_CHARS = 14;        // 标题里歌名段的截断长度
var SIG_CHARS = 64;          // 缓存指纹取样长度
var PIN_WIDTH = 156;         // 常驻小画布宽度上限
var PIN_PERIOD = 9000;       // 常驻滚动周期（毫秒，≥800）

function _s(value, fallback) {
    return typeof value === "string" ? value : (value == null ? fallback : String(value));
}

function _nowSec(input) {
    if (input && typeof input.now === "number" && isFinite(input.now)) {
        return Math.floor(input.now / 1000);
    }
    try {
        if (typeof Date === "function" && Date.now) return Math.floor(Date.now() / 1000);
    } catch (e) { /* 沙箱不提供时钟时按 0 处理 */ }
    return 0;
}

// 把 LRC 或纯文本歌词拆成干净的一行行：去掉 [00:29.30] 时间标记和 <..> 逐字标记
function _parseLyricText(raw) {
    if (typeof raw !== "string" || !raw.trim()) return [];
    const lines = [];
    for (const rawLine of raw.split(/\r\n|\n|\r/)) {
        let text = rawLine.replace(/^\s*(?:\[[^\]\[]{1,32}\])+/, "");
        text = text.replace(/\[[^\]\[]{1,32}\]/g, " ").replace(/<[^<>]{1,32}>/g, " ");
        text = text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        lines.push(text.length > MAX_LINE_CHARS ? text.slice(0, MAX_LINE_CHARS - 1) + "…" : text);
        if (lines.length >= MAX_LINES) break;
    }
    return lines;
}

function _cleanLines(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const line of arr) {
        if (typeof line === "string" && line.trim()) {
            out.push(line.length > MAX_LINE_CHARS ? line.slice(0, MAX_LINE_CHARS - 1) + "…" : line);
        }
        if (out.length >= MAX_LINES) break;
    }
    return out;
}

// 从 lrclib /api/search 的结果数组里挑最合适的一条：
// 歌手匹配且带时间轴 > 任意带时间轴 > 歌手匹配纯文本 > 任意纯文本
function _pickFromSearch(json, singer) {
    if (!Array.isArray(json)) return null;
    const want = singer ? singer.toLowerCase() : "";
    let firstSynced = null;
    let matchedPlain = null;
    let firstPlain = null;
    for (const item of json) {
        if (!item) continue;
        const synced = typeof item.syncedLyrics === "string" ? item.syncedLyrics.trim() : "";
        const plain = typeof item.plainLyrics === "string" ? item.plainLyrics.trim() : "";
        if (!synced && !plain) continue;
        const matched = !!(want && typeof item.artistName === "string"
            && item.artistName.toLowerCase().indexOf(want) >= 0);
        if (matched && synced) return item;
        if (synced && !firstSynced) firstSynced = item;
        if (matched && plain && !matchedPlain) matchedPlain = item;
        if (plain && !firstPlain) firstPlain = item;
    }
    return firstSynced || matchedPlain || firstPlain;
}

function _trackLabel(item, fallback) {
    if (!item) return fallback || "";
    const artist = typeof item.artistName === "string" ? item.artistName.trim() : "";
    const track = typeof item.trackName === "string" ? item.trackName.trim() : "";
    const label = track && artist ? track + "·" + artist : (track || artist);
    if (!label) return fallback || "";
    return label.length > TRACK_CHARS ? label.slice(0, TRACK_CHARS - 1) + "…" : label;
}

// 响应文本的简易指纹：长度 + 开头若干字符。相同就复用 storage 里的歌词，省掉重复解析
function _sig(text) {
    const t = typeof text === "string" ? text : "";
    return t.length + ":" + t.slice(0, SIG_CHARS);
}

// —— 画布构建 ——
// 状态详情页仅作承载（岛仔规定常驻位必须挂靠在状态详情上），只显示插件运行状态；
// 歌词本体在收起岛仔的常驻位滚动显示。

// 承载 / 出错页：主提示 + 次提示
function _messagePage(mainText, hintText) {
    return {
        height: 360,
        nodes: [
            { rect: [0, 0, 387, 360], r: 10, fill: "$card" },
            { text: "♪ 酷狗歌词", at: [16, 28], size: 14, fill: "$text", weight: 600 },
            { line: [16, 40, 371, 40], stroke: "$track", width: 1 },
            { text: mainText, at: [16, 160], size: 15, fill: "$text", weight: 600 },
            { text: hintText, at: [16, 190], size: 12, fill: "$muted" }
        ]
    };
}

// 常驻小画布：滚动显示当前歌词句
function _pinnedCanvas(mainText) {
    return {
        width: PIN_WIDTH,
        nodes: [{
            group: [{
                text: mainText,
                at: [4, 16],
                size: 12,
                fill: "$text",
                max_width: 150,
                loop: { kind: "flow", period_ms: PIN_PERIOD }
            }],
            clip: [0, 0, PIN_WIDTH, 22]
        }]
    };
}

function refresh(input) {
    input = input || {};
    const settings = input.settings || {};
    const storage = (input.storage && typeof input.storage === "object") ? input.storage : null;
    const song = _s(settings.song, "").trim();
    const songName = song || "这首歌";

    let lyrics = null;          // { lines: [...], track: "歌名·歌手" }
    let fresh = null;           // 本次要写回的 storage（只在解析出新结果时产生）
    let sawReady = false;       // 本次有没有来源成功返回
    let offline = false;        // 本次有没有来源读取失败

    // —— 两个授权来源：lyric（/api/get 精确单条）优先，search（/api/search 模糊）兜底 ——
    const sources = input.sources || {};
    function trySource(src, key, kind) {
        if (!src || typeof src !== "object") return null;
        if (src.status === "offline") offline = true;
        if (src.status !== "ready" || typeof src.text !== "string" || !src.text.trim()) return null;
        sawReady = true;
        const sig = _sig(src.text);
        if (storage && storage.src === key && storage.sig === sig) {
            // 响应没变：直接复用缓存，不在 30ms 预算里重复解析
            const cached = _cleanLines(storage.lines);
            if (cached.length) return { lines: cached, track: storage.track || song };
            return { miss: true };
        }
        let item = null;
        try {
            const parsed = JSON.parse(src.text);
            // get 应返回单条对象；万一拿到数组或形状对不上，也按搜索结果挑一条，别浪费这次响应
            item = (kind === "get" && parsed && !Array.isArray(parsed))
                ? parsed
                : _pickFromSearch(parsed, _s(settings.singer, "").trim());
        } catch (e) { item = null; }
        const raw = item && typeof item.syncedLyrics === "string" && item.syncedLyrics.trim()
            ? item.syncedLyrics
            : (item && typeof item.plainLyrics === "string" ? item.plainLyrics : "");
        const lines = _parseLyricText(raw);
        if (lines.length) {
            const track = _trackLabel(item, song);
            fresh = { v: 1, song: song, lines: lines, track: track, sig: sig, src: key, from: "web" };
            return { lines: lines, track: track };
        }
        fresh = { v: 1, song: song, lines: null, track: "", sig: sig, src: key, from: "miss" };
        return { miss: true };
    }

    if (!lyrics) {
        const got = trySource(sources.lyric, "lyric", "get");
        if (got && got.lines) lyrics = got;
    }
    if (!lyrics) {
        const got = trySource(sources.search, "search", "search");
        if (got && got.lines) lyrics = got;
    }
    // 只有当前歌真的两路都找不到，才算 miss；
    // 若 search 还处于失败退避而 miss 来自 lyric，先按"取不到"处理，不急着下结论
    let missSolid = false;
    if (!lyrics && sawReady) {
        missSolid = !(fresh && fresh.src === "lyric"
            && sources.search && sources.search.status === "offline");
    }

    // 缓存：只属于当前歌（换歌后的旧缓存不顶用）
    if (!lyrics && !missSolid && storage && storage.song === song && _cleanLines(storage.lines).length) {
        lyrics = { lines: _cleanLines(storage.lines), track: storage.track || song };
    }

    if (!fresh) {
        fresh = storage && typeof storage.v === "number" && storage.song === song
            ? storage
            : { v: 1, song: song, lines: null, track: "", sig: "", src: "", from: "none" };
    }

    // —— 组画布输出 ——
    const waiting = !lyrics && !missSolid && storage && storage.song !== song;
    let page;
    let pinMain;
    if (lyrics && lyrics.lines.length) {
        page = _messagePage("插件运行中", "歌词正在收起岛仔的常驻位滚动显示");
        pinMain = "♪ " + lyrics.lines[Math.floor(_nowSec(input) / DWELL_SECONDS) % lyrics.lines.length];
    } else if (missSolid) {
        page = _messagePage("没找到《" + songName + "》的歌词", "可到 lrclib.net 贡献歌词");
        pinMain = "没找到《" + songName + "》的歌词";
    } else if (waiting) {
        page = _messagePage("正在找《" + songName + "》的歌词…", "拿到歌词后会自动开始轮播，最多约一个刷新周期");
        pinMain = "正在找《" + songName + "》的歌词…";
    } else if (offline) {
        page = _messagePage("歌词暂时取不到", "网络恢复后会自动重试");
        pinMain = "歌词暂时取不到";
    } else {
        page = _messagePage("先在「授权数据源」允许歌词来源", "授权后自动开始显示");
        pinMain = "先授权歌词来源";
    }

    return { canvas: page, pinned: { canvas: _pinnedCanvas(pinMain) }, storage: fresh };
}
