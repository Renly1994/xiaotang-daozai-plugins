// 酷狗歌词 —— 岛仔独立状态页 + 岛上常驻歌词条（实时跟随酷狗正在播放）
//
// 数据链路：本机桥接服务（kugou-bridge，见 README）监视酷狗窗口标题，
// 拿到"正在播放"的歌名/歌手并从 LRCLIB 取词，通过回环 HTTP 提供一份 JSON：
//   { ok, title, song, singer, lyrics(LRC 或纯文本), changedAt(切歌时刻 Unix 秒), pending, error }
// 插件在「授权数据源」授权 http://127.0.0.1:17960/kugou.json 后，
// refresh 从 input.source 读取这份 JSON，按 LRC 时间戳 + 切歌时刻推算当前句。
//
// 实现要点（对应岛仔 SDK v1 的约定）：
// 1. refresh 每次都从头运行，需要记住的内容全部放进返回值 storage；
// 2. 权限为 source.read: "loopback"（单一只读来源，input.source）；
// 3. storage 记录歌词属于哪首歌（song）：切歌后不拿旧词顶着；
//    响应指纹（sig）未变化时复用缓存，不做重复解析；
// 4. 输出为自绘画布（status.canvas）+ 常驻小画布（island.pinned，两条每 8 秒轮换）。

var DWELL_SECONDS = 60;      // 无时间戳时的兜底轮播间隔，与清单 refreshSeconds 对齐
var MAX_LINES = 120;         // 存进 storage 的歌词行数上限
var MAX_LINE_CHARS = 24;     // 单句截断长度
var TRACK_CHARS = 14;        // 标题里歌名段的截断长度
var SIG_CHARS = 64;          // 缓存指纹取样长度
var PAGE_LINES = 78;         // 歌词页最多渲染行数（文字总量须 ≤ 2000 字）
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

// 解析歌词：LRC（带 [mm:ss.xx] 时间戳）返回 [{t, text}] 并按时间排序；
// 纯文本返回 [{t: null, text}] 顺序行。空行与 [ti:] 等元数据行丢弃。
function _parseLyricLines(raw) {
    if (typeof raw !== "string" || !raw.trim()) return [];
    const rows = [];
    let sawTime = false;
    for (const rawLine of raw.split(/\r\n|\n|\r/)) {
        const times = [];
        const re = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
        let m;
        while ((m = re.exec(rawLine)) !== null) {
            sawTime = true;
            times.push(parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + (m[3] ? parseFloat("0." + m[3]) : 0));
        }
        let text = rawLine.replace(/\[[^\]\[]{1,32}\]/g, " ").replace(/<[^<>]{1,32}>/g, " ");
        text = text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        if (times.length) {
            for (const t of times) rows.push({ t: t, text: text });
        } else {
            rows.push({ t: null, text: text });
        }
    }
    if (!rows.length) return [];
    let out = [];
    if (sawTime) {
        rows.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
        for (const row of rows) {
            if (row.t === null) continue;
            out.push(row);
        }
    } else {
        out = rows;
    }
    const capped = [];
    for (const row of out) {
        const text = row.text.length > MAX_LINE_CHARS ? row.text.slice(0, MAX_LINE_CHARS - 1) + "…" : row.text;
        capped.push({ t: sawTime ? row.t : null, text: text });
        if (capped.length >= MAX_LINES) break;
    }
    return capped;
}

// 响应文本的简易指纹：长度 + 开头若干字符。相同就复用 storage，省掉重复解析
function _sig(text) {
    const t = typeof text === "string" ? text : "";
    return t.length + ":" + t.slice(0, SIG_CHARS);
}

// 日期天数段：companion=陪伴第 N 天（从那天起算，当天是第 1 天）；countdown=倒计时
function _datePart(settings, today) {
    const dateStr = _s(settings.date, "").trim();
    const mode = _s(settings.mode, "companion");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{4}-\d{2}-\d{2}$/.test(_s(today, ""))) return "";
    const target = Date.parse(dateStr + "T00:00:00Z");
    const base = Date.parse(today + "T00:00:00Z");
    if (!isFinite(target) || !isFinite(base)) return "";
    const days = Math.round((target - base) / 86400000);
    if (mode === "countdown") {
        if (days > 0) return "还有 " + days + " 天";
        if (days === 0) return "就是今天";
        return "已过 " + (-days) + " 天";
    }
    if (days > 0) return "还有 " + days + " 天";
    return "陪伴第 " + (1 - days) + " 天";
}

// 当前句：有时间轴时按"切歌时刻 + 已播放秒数"定位；否则按分钟兜底轮播
function _currentLineIdx(lines, changedAt, nowSec) {
    if (!lines.length) return 0;
    const timed = typeof lines[0].t === "number";
    if (timed && typeof changedAt === "number" && isFinite(changedAt) && changedAt > 0) {
        const elapsed = Math.max(0, nowSec - changedAt);
        let idx = 0;
        for (let i = 0; i < lines.length; i++) {
            if (typeof lines[i].t !== "number") continue;
            if (lines[i].t <= elapsed) idx = i;
            else break;
        }
        return idx;
    }
    return Math.floor(nowSec / DWELL_SECONDS) % lines.length;
}

// —— 画布构建 ——

// 歌词页：标题 + 天数 + 可滚动歌词列表（当前句高亮）
function _lyricPage(track, datePart, lines, currentIdx) {
    const nodes = [
        { rect: [0, 0, 387, 360], r: 10, fill: "$card" },
        { text: "♪ " + track, at: [16, 28], size: 14, fill: "$text", weight: 600 }
    ];
    if (datePart) {
        nodes.push({ text: datePart, at: [371, 28], size: 11, fill: "$muted", align: "right" });
    }
    nodes.push({ line: [16, 40, 371, 40], stroke: "$track", width: 1 });
    const shown = lines.slice(0, PAGE_LINES);
    const inner = [];
    for (let i = 0; i < shown.length; i++) {
        if (i === currentIdx && currentIdx < shown.length) {
            inner.push({ text: shown[i].text, at: [10, 20 + i * 22], size: 13, fill: "$accent", weight: 600, id: "lyr-" + i });
        } else {
            inner.push({ text: shown[i].text, at: [10, 20 + i * 22], size: 12, fill: "$text", id: "lyr-" + i });
        }
    }
    nodes.push({
        group: inner,
        clip: [8, 48, 371, 306],
        scroll: { axis: "y", content: 16 + shown.length * 22 + 8 }
    });
    return { height: 360, nodes: nodes };
}

// 等待 / 出错页：主提示 + 次提示
function _messagePage(mainText, hintText, datePart) {
    const nodes = [
        { rect: [0, 0, 387, 360], r: 10, fill: "$card" },
        { text: "♪ 酷狗歌词", at: [16, 28], size: 14, fill: "$text", weight: 600 }
    ];
    if (datePart) {
        nodes.push({ text: datePart, at: [371, 28], size: 11, fill: "$muted", align: "right" });
    }
    nodes.push({ line: [16, 40, 371, 40], stroke: "$track", width: 1 });
    nodes.push({ text: mainText, at: [16, 160], size: 15, fill: "$text", weight: 600 });
    nodes.push({ text: hintText, at: [16, 190], size: 12, fill: "$muted" });
    return { height: 360, nodes: nodes };
}

// 常驻小画布两条：滚动歌词句 + 天数（或歌名），每 8 秒轮换
function _pinnedCanvases(mainText, subText) {
    const line = {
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
    const sub = {
        width: PIN_WIDTH,
        nodes: [{
            text: subText,
            at: [PIN_WIDTH / 2, 16],
            size: 12,
            fill: "$muted",
            align: "center"
        }]
    };
    return [line, sub];
}

function refresh(input) {
    input = input || {};
    const settings = input.settings || {};
    const storage = (input.storage && typeof input.storage === "object") ? input.storage : null;
    const datePart = _datePart(settings, input.today);

    let lyrics = null;          // { lines: [{t,text}], track: "歌名·歌手" }
    let fresh = null;           // 本次要写回的 storage（只在解析出新结果时产生）
    let sawReady = false;       // 桥接本次是否成功返回
    let offline = false;        // 桥接本次是否读取失败

    // —— 从桥接 JSON 解析 ——
    const src = input.source;
    let state = null;           // { song, singer, track, lines, changedAt, pending, hasSong, hasLyrics }
    if (src && typeof src === "object") {
        if (src.status === "offline") offline = true;
        if (src.status === "ready" && typeof src.text === "string" && src.text.trim()) {
            sawReady = true;
            const sig = _sig(src.text);
            if (storage && storage.src === "bridge" && storage.sig === sig) {
                // 响应没变：复用缓存，不做重复解析
                const cached = _cleanLines(storage.lines);
                if (cached.length) {
                    state = { song: storage.song, singer: storage.singer, track: storage.track,
                              lines: cached, changedAt: storage.changedAt, hasSong: !!storage.song, hasLyrics: true };
                } else {
                    state = { song: storage.song, singer: storage.singer, lines: null,
                              changedAt: storage.changedAt, hasSong: !!storage.song, hasLyrics: false };
                }
            } else {
                let j = null;
                try { j = JSON.parse(src.text); } catch (e) { j = null; }
                const song = j && typeof j.song === "string" ? j.song.trim() : "";
                const singer = j && typeof j.singer === "string" ? j.singer.trim() : "";
                const changedAt = j && typeof j.changedAt === "number" && isFinite(j.changedAt) ? j.changedAt : 0;
                const pending = !!(j && j.pending);
                const hasSong = !!(j && j.ok !== false && song);
                if (!j) { offline = true; } // 桥接返回了非 JSON（服务异常），按取不到处理
                else if (hasSong) {
                    const lines = _parseLyricLines(j && typeof j.lyrics === "string" ? j.lyrics : "");
                    if (lines.length) {
                        const track = singer ? (song.length + 1 + singer.length <= TRACK_CHARS + 1
                            ? song + "·" + singer
                            : song.slice(0, Math.max(1, TRACK_CHARS - singer.length - 1)) + "·" + singer)
                            : song;
                        fresh = { v: 1, song: song, singer: singer, track: track, lines: lines,
                                  changedAt: changedAt, sig: sig, src: "bridge", from: "web" };
                        state = { song: song, singer: singer, track: track, lines: lines,
                                  changedAt: changedAt, hasSong: true, hasLyrics: true };
                    } else if (pending) {
                        state = { song: song, singer: singer, lines: null, changedAt: changedAt, hasSong: true, hasLyrics: false, pending: true };
                    } else {
                        fresh = { v: 1, song: song, singer: singer, track: "", lines: null,
                                  changedAt: changedAt, sig: sig, src: "bridge", from: "miss" };
                        state = { song: song, singer: singer, lines: null, hasSong: true, hasLyrics: false };
                    }
                } else {
                    state = { song: "", singer: "", lines: null, hasSong: false, hasLyrics: false };
                }
            }
        }
    }

    // —— 状态判定 ——
    if (state && state.hasLyrics && state.lines && state.lines.length) {
        lyrics = { lines: state.lines, track: state.track || state.song || "酷狗歌词", changedAt: state.changedAt };
    }
    let missSolid = false;      // 桥接查过但没有词
    let pendingFetch = false;   // 桥接正在查词
    let noKugou = false;        // 桥接正常但酷狗没在播
    if (state && state.hasSong && !lyrics) {
        if (state.pending) pendingFetch = true;
        else missSolid = true;
    }
    if (state && state.hasSong === false) noKugou = true;

    // 缓存：桥接断连时兜底显示最近一次拿到的歌词（它本来就是"最后一次已知"的歌）
    if (!lyrics && !missSolid && !pendingFetch && !noKugou && offline
        && storage && _cleanLines(storage.lines).length) {
        const cached = _cleanLines(storage.lines);
        const idx = _currentLineIdx(cached, storage.changedAt, _nowSec(input));
        lyrics = { lines: cached, track: storage.track || storage.song || "酷狗歌词", changedAt: storage.changedAt };
    }

    if (!fresh) {
        fresh = storage && typeof storage.v === "number" && (!state || storage.song === state.song)
            ? storage
            : { v: 1, song: null, singer: "", track: "", lines: null, changedAt: 0, sig: "", src: "", from: "none" };
    }

    // —— 组画布输出 ——
    let page;
    let pinMain;
    if (lyrics) {
        const idx = _currentLineIdx(lyrics.lines, lyrics.changedAt, _nowSec(input));
        page = _lyricPage(lyrics.track, datePart, lyrics.lines, idx);
        pinMain = "♪ " + lyrics.lines[idx].text;
    } else if (pendingFetch) {
        page = _messagePage("正在找《" + (state.song || "这首歌") + "》的歌词…", "桥接服务正在查询，最多约一个刷新周期", datePart);
        pinMain = "正在找《" + (state.song || "这首歌") + "》的歌词…";
    } else if (missSolid) {
        page = _messagePage("没找到《" + (state.song || "这首歌") + "》的歌词", "可到 lrclib.net 贡献歌词", datePart);
        pinMain = "没找到《" + (state.song || "这首歌") + "》的歌词";
    } else if (noKugou) {
        page = _messagePage("未检测到酷狗正在播放", "打开酷狗音乐播放一首歌，桥接服务会自动跟上", datePart);
        pinMain = "未检测到酷狗正在播放";
    } else if (offline) {
        page = _messagePage("桥接服务未运行", "先启动 kugou-bridge（见 README），稍后自动重试", datePart);
        pinMain = "桥接服务未运行";
    } else {
        page = _messagePage("先在「授权数据源」允许本机桥接地址", "启动 kugou-bridge 后授权 http://127.0.0.1:17960/kugou.json", datePart);
        pinMain = "先授权桥接地址，或启动桥接";
    }

    const pinSub = datePart || (lyrics && lyrics.track) || "酷狗歌词";

    return { canvas: page, pinned: { canvas: _pinnedCanvases(pinMain, pinSub) }, storage: fresh };
}

// storage.lines 兼容辅助：1.1.0 之前存的是字符串数组，这里统一成 {t,text}
function _cleanLines(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (const row of arr) {
        if (typeof row === "string" && row.trim()) {
            out.push({ t: null, text: row.length > MAX_LINE_CHARS ? row.slice(0, MAX_LINE_CHARS - 1) + "…" : row });
        } else if (row && typeof row === "object" && typeof row.text === "string" && row.text.trim()) {
            out.push({ t: typeof row.t === "number" ? row.t : null,
                       text: row.text.length > MAX_LINE_CHARS ? row.text.slice(0, MAX_LINE_CHARS - 1) + "…" : row.text });
        }
        if (out.length >= MAX_LINES) break;
    }
    return out;
}
