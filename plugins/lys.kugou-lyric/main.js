// 酷狗歌词 —— 岛仔独立状态页 + 岛上常驻歌词条（零设置版）
//
// 歌名直接写在清单的网络来源 URL 里（lrclib.net 模糊搜索），插件无任何设置。
// 换歌方法：修改 plugin.json 中 sources[0].url 的 q= 参数（URL 编码），重装或等待自动重载。
//
// 实现要点（对应岛仔 SDK v1 的约定）：
// 1. refresh 每次都从头运行，需要记住的内容全部放进返回值 storage；
// 2. 唯一来源：授权的 lrclib.net 歌词查询（input.sources.search）；
//    断网时用 storage 缓存的歌词继续显示，响应指纹未变时复用缓存不做重复解析；
// 3. 输出为自绘画布（status.canvas，整页歌词、当前句高亮可滚动）
//    + 常驻小画布（island.pinned，滚动显示当前歌词句）。

var DWELL_SECONDS = 60;      // 每句歌词停留时长，与清单 refreshSeconds 对齐
var MAX_LINES = 120;         // 存进 storage 的歌词行数上限
var MAX_LINE_CHARS = 24;     // 单句截断长度
var TRACK_CHARS = 14;        // 标题里歌名段的截断长度
var SIG_CHARS = 64;          // 缓存指纹取样长度
var PAGE_LINES = 78;         // 歌词页最多渲染行数（文字总量须 ≤ 2000 字）
var PIN_WIDTH = 156;         // 常驻小画布宽度上限
var PIN_PERIOD = 9000;       // 常驻滚动周期（毫秒，≥800）

function _nowSec(input) {
    if (input && typeof input.now === "number" && isFinite(input.now)) {
        return Math.floor(input.now / 1000);
    }
    try {
        if (typeof Date === "function" && Date.now) return Math.floor(Date.now() / 1000);
    } catch (e) { /* 沙箱不提供时钟时按 0 处理 */ }
    return 0;
}

// 从 lrclib /api/search 的结果数组里挑最合适的一条：带时间轴 > 纯文本
function _pickFromSearch(json) {
    if (!Array.isArray(json)) return null;
    let firstSynced = null;
    let firstPlain = null;
    for (const item of json) {
        if (!item) continue;
        const synced = typeof item.syncedLyrics === "string" ? item.syncedLyrics.trim() : "";
        const plain = typeof item.plainLyrics === "string" ? item.plainLyrics.trim() : "";
        if (!synced && !plain) continue;
        if (synced) return item;
        if (plain && !firstPlain) firstPlain = item;
    }
    return firstSynced || firstPlain;
}

function _trackLabel(item, fallback) {
    if (!item) return fallback || "";
    const artist = typeof item.artistName === "string" ? item.artistName.trim() : "";
    const track = typeof item.trackName === "string" ? item.trackName.trim() : "";
    const label = track && artist ? track + "·" + artist : (track || artist);
    if (!label) return fallback || "";
    return label.length > TRACK_CHARS ? label.slice(0, TRACK_CHARS - 1) + "…" : label;
}

// 响应文本的简易指纹：长度 + 开头若干字符。相同就复用 storage，省掉重复解析
function _sig(text) {
    const t = typeof text === "string" ? text : "";
    return t.length + ":" + t.slice(0, SIG_CHARS);
}

// —— 画布构建 ——

// 歌词页：整页只有歌词（当前句高亮，可滚动）
function _lyricPage(track, lines, currentIdx) {
    const nodes = [
        { rect: [0, 0, 387, 360], r: 10, fill: "$card" }
    ];
    const shown = lines.slice(0, PAGE_LINES);
    const inner = [];
    for (let i = 0; i < shown.length; i++) {
        if (i === currentIdx && currentIdx < shown.length) {
            inner.push({ text: shown[i], at: [10, 14 + i * 22], size: 13, fill: "$accent", weight: 600, id: "lyr-" + i });
        } else {
            inner.push({ text: shown[i], at: [10, 14 + i * 22], size: 12, fill: "$text", id: "lyr-" + i });
        }
    }
    nodes.push({
        group: inner,
        clip: [8, 8, 371, 344],
        scroll: { axis: "y", content: shown.length * 22 + 8 }
    });
    return { height: 360, nodes: nodes };
}

// 等待 / 出错页：主提示 + 次提示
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
    const storage = (input.storage && typeof input.storage === "object") ? input.storage : null;

    let lyrics = null;          // { lines: [...], track: "歌名·歌手" }
    let fresh = null;           // 本次要写回的 storage（只在解析出新结果时产生）
    let sawReady = false;       // 本次来源是否成功返回
    let offline = false;        // 本次来源是否读取失败

    // —— 唯一来源：授权的 lrclib.net 歌词查询 ——
    const src = input.sources && input.sources.search;
    if (src && typeof src === "object") {
        if (src.status === "offline") offline = true;
        if (src.status === "ready" && typeof src.text === "string" && src.text.trim()) {
            sawReady = true;
            const sig = _sig(src.text);
            if (storage && storage.src === "search" && storage.sig === sig) {
                // 响应没变：直接复用缓存，不做重复解析
                const cached = storage.lines;
                if (Array.isArray(cached) && cached.length) {
                    lyrics = { lines: cached, track: storage.track || "酷狗歌词" };
                } else {
                    fresh = storage; // 保持 miss 结论，不重复解析
                }
            } else {
                let item = null;
                let parsed = null;
                try { parsed = JSON.parse(src.text); } catch (e) { parsed = null; }
                if (!parsed) { offline = true; } // 非 JSON：服务异常，按取不到处理
                else { item = _pickFromSearch(parsed); }
                const synced = item && typeof item.syncedLyrics === "string" ? item.syncedLyrics.trim() : "";
                const plain = item && typeof item.plainLyrics === "string" ? item.plainLyrics.trim() : "";
                const lines = _parseLyricText(synced || plain);
                if (lines.length) {
                    const track = _trackLabel(item, "酷狗歌词");
                    fresh = { v: 1, lines: lines, track: track, sig: sig, src: "search", from: "web" };
                    lyrics = { lines: lines, track: track };
                } else {
                    fresh = { v: 1, lines: null, track: "", sig: sig, src: "search", from: "miss" };
                }
            }
        }
    }

    // miss 只在响应确实为空时成立；非 JSON 视为取不到
    let missSolid = false;
    if (!lyrics && sawReady && !offline) {
        missSolid = fresh && fresh.from === "miss";
    }

    // —— 断网兜底：用缓存继续显示 ——
    if (!lyrics && !missSolid && offline
        && storage && Array.isArray(storage.lines) && storage.lines.length) {
        lyrics = { lines: storage.lines, track: storage.track || "酷狗歌词" };
    }

    if (!fresh) {
        fresh = storage && typeof storage.v === "number" ? storage
            : { v: 1, lines: null, track: "", sig: "", src: "", from: "none" };
    }

    // —— 组画布输出 ——
    let page;
    let pinMain;
    if (lyrics && lyrics.lines.length) {
        const idx = Math.floor(_nowSec(input) / DWELL_SECONDS) % lyrics.lines.length;
        page = _lyricPage(lyrics.track, lyrics.lines, idx);
        pinMain = "♪ " + lyrics.lines[idx];
    } else if (missSolid) {
        page = _messagePage("没找到这首歌的歌词", "可到 lrclib.net 贡献歌词");
        pinMain = "没找到这首歌的歌词";
    } else if (offline) {
        page = _messagePage("歌词暂时取不到", "网络恢复后会自动重试");
        pinMain = "歌词暂时取不到";
    } else {
        page = _messagePage("先在「授权数据源」允许歌词来源", "授权后自动开始显示");
        pinMain = "先授权歌词来源";
    }

    return { canvas: page, pinned: { canvas: _pinnedCanvas(pinMain) }, storage: fresh };
}

// 解析歌词文本：去掉 [mm:ss.xx] 时间标记、[ti:] 等元数据与 <..> 逐字标记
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
