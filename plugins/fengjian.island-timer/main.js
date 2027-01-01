// 岛仔插件：岛上计时
// 多路倒计时 + 秒表，可一键全开 / 全停，也能逐个开停。
//
// 基于 Renly1994/xiaotang-daozai-plugins 的日期倒计时模板改写（MIT License）。
//
// 交互：
// - 页面顶部是正在走的倒计时和秒表，秒级数字由岛仔的实时组件绘制。
// - 下面每行对应一个计时，点这一行就切换它的开始 / 暂停。
// - 「全部开始」「全部暂停」「全部清零」一次作用于所有计时。
// - refresh / action 每次都从头运行，所以所有计时状态都放进返回的 storage。
// - refresh 最快一个刷新周期（现在是 60 秒）跑一次；队列合并、应用关闭或休眠都可能让
//   提醒比这更晚，只保证「最终会响」，不承诺最多晚一个周期。
//   岛面上的秒级数字由宿主的实时组件绘制，不靠缩短刷新来追赶。
// - 宿主对同一插件的任意两条提醒强制 60 秒间隔，而且没有送达回执。所以到点先记进
//   storage 的 pending，距离上一条提醒满 NOTICE_GAP 秒后才合并成一条发出；
//   间隔不够就先攒着，下一轮再发。宁可晚一点，也不发一条注定被吞掉的。

var DATA_VERSION = 1;
var DOWN_COUNT = 4;
var MAX_MINUTES = 180;
// 宿主限制两条提醒至少隔 60 秒，留 5 秒余量，避免压线被拒。
var NOTICE_GAP = 65;
// 宿主限制提醒 title 40 字、body 120 字，超了会被拒掉而不是截断。
var NOTICE_TITLE_MAX = 40;
var NOTICE_BODY_MAX = 120;
// 名称全部可以自己改，这里只是设置里留空时的占位名字。
var DEFAULT_PRESETS = [
    { name: "计时 1", minutes: 5 },
    { name: "计时 2", minutes: 6 },
    { name: "计时 3", minutes: 3 },
    { name: "计时 4", minutes: 20 }
];

function pad2(value) {
    return value < 10 ? "0" + value : "" + value;
}

function numberOr(value, fallback) {
    return typeof value === "number" && isFinite(value) ? value : fallback;
}

// 清除控制字符、压缩空白，并限制字符数。
function cleanText(text, max) {
    var value = String(text == null ? "" : text)
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (!value) return "";
    var chars = typeof Array.from === "function" ? Array.from(value) : value.split("");
    return chars.length > max ? chars.slice(0, max).join("") : value;
}

// 秒数格式化：不足一小时用 分:秒，超过一小时用 时:分:秒。
function clockText(seconds) {
    var total = Math.max(0, Math.round(numberOr(seconds, 0)));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    return hours > 0
        ? hours + ":" + pad2(minutes) + ":" + pad2(secs)
        : pad2(minutes) + ":" + pad2(secs);
}

function nowSeconds(input) {
    return Math.floor(numberOr(input && input.now, Date.now()) / 1000);
}

// 读取设置里的 4 个预设倒计时和 1 个秒表。设置值都是字符串。
function readPresets(input) {
    var settings = (input && input.settings) || {};
    var list = [];
    for (var index = 0; index < DOWN_COUNT; index++) {
        var n = index + 1;
        var fallback = DEFAULT_PRESETS[index];
        var name = cleanText(settings["t" + n + "_name"], 12);
        if (!name) name = fallback.name;
        var minutes = Math.round(numberOr(parseFloat(settings["t" + n + "_minutes"]), fallback.minutes));
        if (!isFinite(minutes) || minutes < 1) minutes = 1;
        if (minutes > MAX_MINUTES) minutes = MAX_MINUTES;
        list.push({ id: "p" + n, kind: "down", name: name, total: minutes * 60 });
    }
    var upName = cleanText(settings.up_name, 12);
    if (!upName) upName = "秒表";
    list.push({ id: "up1", kind: "up", name: upName, total: 0 });
    return list;
}

function emptyTimer(preset) {
    return {
        id: preset.id,
        kind: preset.kind,
        name: preset.name,
        total: preset.total,
        state: "idle",
        end: 0,
        remain: preset.kind === "down" ? preset.total : 0,
        since: 0,
        elapsed: 0
    };
}

// 把设置和 storage 合成这次的计时列表。时钟被改短时对应计时回到初始状态。
function loadTimers(input) {
    var presets = readPresets(input);
    var raw = input && input.storage && typeof input.storage === "object" ? input.storage : null;
    var stored = raw && Array.isArray(raw.timers) ? raw.timers : [];
    var byId = {};
    for (var index = 0; index < stored.length; index++) {
        var item = stored[index];
        if (item && typeof item === "object" && typeof item.id === "string") byId[item.id] = item;
    }
    var timers = [];
    for (var i = 0; i < presets.length; i++) {
        var preset = presets[i];
        var timer = emptyTimer(preset);
        var saved = byId[preset.id];
        if (saved) {
            var sameLength = preset.kind === "up" || numberOr(saved.total, -1) === preset.total;
            if (sameLength) {
                timer.state = normalizeState(saved.state);
                timer.end = Math.round(numberOr(saved.end, 0));
                timer.since = Math.round(numberOr(saved.since, 0));
                timer.elapsed = Math.max(0, Math.round(numberOr(saved.elapsed, 0)));
                var remain = numberOr(saved.remain, preset.total);
                timer.remain = Math.min(preset.total, Math.max(0, Math.round(remain)));
                if (timer.state === "running" && timer.kind === "down" && timer.end <= 0) {
                    timer.state = "idle";
                    timer.remain = preset.total;
                }
                if (timer.state === "running" && timer.kind === "up" && timer.since <= 0) {
                    timer.state = "idle";
                    timer.elapsed = 0;
                }
                if (timer.state === "done") timer.remain = 0;
            }
        }
        timers.push(timer);
    }
    return timers;
}

function normalizeState(value) {
    if (value === "running" || value === "paused" || value === "done") return value;
    return "idle";
}

// 读取待通知的到点和上一条提醒的时刻。冷启动先当作刚发过一条
// （首次使用的岛内提醒也走同一条 60 秒通道），这一轮只积累、不发送。
function loadNoticeState(input, now) {
    var raw = input && input.storage && typeof input.storage === "object" ? input.storage : null;
    var stored = raw && Array.isArray(raw.pending) ? raw.pending : [];
    var pending = [];
    for (var index = 0; index < stored.length; index++) {
        var item = stored[index];
        if (item && typeof item === "object" && typeof item.id === "string") {
            pending.push({
                id: item.id,
                name: cleanText(item.name, 12),
                total: Math.max(0, Math.round(numberOr(item.total, 0))),
                end: Math.round(numberOr(item.end, 0))
            });
        }
    }
    var lastNoticeAt = Math.round(numberOr(raw ? raw.lastNoticeAt : 0, 0));
    if (lastNoticeAt <= 0) lastNoticeAt = now;
    return { pending: pending, lastNoticeAt: lastNoticeAt };
}

// 把这一轮刚刚到点的计时记进待通知（按 id 去重）。
function trackDone(pending, justDone) {
    for (var i = 0; i < justDone.length; i++) {
        var timer = justDone[i];
        var exists = false;
        for (var j = 0; j < pending.length; j++) {
            if (pending[j].id === timer.id) exists = true;
        }
        if (!exists) {
            pending.push({ id: timer.id, name: timer.name, total: timer.total, end: timer.end });
        }
    }
}

// 只保留当前仍是 done 状态的待通知：清零、重开、改时长都会取消对应提醒。
function prunePending(pending, timers) {
    var kept = [];
    for (var i = 0; i < pending.length; i++) {
        var entry = pending[i];
        for (var j = 0; j < timers.length; j++) {
            if (timers[j].id === entry.id && timers[j].state === "done") kept.push(entry);
        }
    }
    return kept;
}

// 按当前时间推进状态，返回这次刚刚到点的倒计时。
function settle(timers, now) {
    var justDone = [];
    for (var index = 0; index < timers.length; index++) {
        var timer = timers[index];
        if (timer.state !== "running") continue;
        if (timer.kind === "down") {
            if (timer.end > now) {
                timer.remain = timer.end - now;
            } else {
                timer.state = "done";
                timer.remain = 0;
                justDone.push(timer);
            }
        } else {
            timer.elapsed = Math.max(0, now - timer.since);
        }
    }
    return justDone;
}

function startTimer(timer, now) {
    if (timer.kind === "down") {
        if (timer.state !== "paused" || timer.remain <= 0) timer.remain = timer.total;
        timer.end = now + timer.remain;
        timer.state = "running";
    } else {
        var base = timer.state === "paused" ? timer.elapsed : 0;
        timer.since = now - base;
        timer.elapsed = base;
        timer.state = "running";
    }
}

function pauseTimer(timer, now) {
    if (timer.kind === "down") {
        timer.remain = Math.max(0, timer.end - now);
    } else {
        timer.elapsed = Math.max(0, now - timer.since);
    }
    timer.state = "paused";
}

function resetTimer(timer) {
    timer.state = "idle";
    timer.end = 0;
    timer.since = 0;
    timer.elapsed = 0;
    timer.remain = timer.kind === "down" ? timer.total : 0;
}

function stateWord(timer) {
    if (timer.state === "running") return "运行中";
    if (timer.state === "paused") return "已暂停";
    if (timer.state === "done") return "到点";
    return "待开始";
}

function remainOf(timer, now) {
    if (timer.kind === "up") {
        return timer.state === "running" ? Math.max(0, now - timer.since) : timer.elapsed;
    }
    if (timer.state === "running") return Math.max(0, timer.end - now);
    if (timer.state === "done") return 0;
    return timer.remain;
}

function render(input, timers, now, noticeState) {
    var running = [];
    var paused = [];
    var done = [];
    for (var index = 0; index < timers.length; index++) {
        var timer = timers[index];
        if (timer.state === "running") running.push(timer);
        else if (timer.state === "paused") paused.push(timer);
        else if (timer.state === "done") done.push(timer);
    }

    // ---- 状态行 ----
    var state = "idle";
    var label;
    if (running.length) {
        state = "running";
        label = "计时中 " + running.length + " 个";
    } else if (done.length) {
        state = "succeeded";
        label = "时间到";
    } else if (paused.length) {
        state = "paused";
        label = "暂停 " + paused.length + " 个";
    } else {
        label = "待开始";
    }

    var summary;
    if (running.length) {
        var parts = [];
        for (var i = 0; i < running.length && i < 3; i++) {
            parts.push(running[i].name + " " + clockText(remainOf(running[i], now)));
        }
        summary = parts.join(" · ");
        if (running.length > 3) summary += "，还有 " + (running.length - 3) + " 个在跑";
    } else if (paused.length) {
        summary = "点某一行的计时继续，或按「全部开始」。";
    } else if (done.length) {
        summary = "点某一行重新开始，或按「全部清零」收起来。";
    } else {
        summary = "点任意一行开始计时，也可以按「全部开始」一起跑。";
    }

    // ---- 实时组件：正在走或刚走完的倒计时 ----
    var countdowns = [];
    for (var c = 0; c < timers.length && countdowns.length < DOWN_COUNT; c++) {
        var downTimer = timers[c];
        if (downTimer.kind !== "down") continue;
        if (downTimer.state !== "running" && downTimer.state !== "done") continue;
        countdowns.push({
            label: cleanText(downTimer.name, 20),
            target_at: Math.round(downTimer.end),
            format: "HH:mm:ss",
            done_label: "到点"
        });
    }

    // ---- 实时组件：秒表 ----
    var upTimer = null;
    for (var u = 0; u < timers.length; u++) {
        if (timers[u].kind === "up") upTimer = timers[u];
    }
    var counters = [];
    if (upTimer && upTimer.state === "running") {
        counters.push({
            start_value: 0,
            per_second: 1,
            start_at: Math.round(upTimer.since),
            decimals: 0,
            suffix: " 秒"
        });
    }

    // ---- 每一行计时 ----
    var items = [];
    for (var r = 0; r < timers.length; r++) {
        var row = timers[r];
        // 列表里给真实数字：待开始看总时长，跑中/暂停看剩余，秒表看已计时。
        var shownText;
        if (row.state === "idle") {
            shownText = row.kind === "down" ? cleanText(clockText(row.total), 8) : "00:00";
        } else {
            shownText = cleanText(clockText(remainOf(row, now)), 8);
        }
        // 行操作按当时显示的状态给独立意图（pause/resume/start/restart），
        // 避免显示过期时点旧的「暂停」被解释成重开。
        var verb = row.state === "running" ? "pause"
            : row.state === "paused" ? "resume"
            : row.state === "done" ? "restart"
            : "start";
        var hint = row.state === "running" ? "点这一行暂停"
            : row.state === "paused" ? "点这一行继续"
            : row.state === "done" ? "点这一行重新计时"
            : "点这一行开始";
        items.push({
            label: (r + 1) + ". " + cleanText(row.name, 12) + " · " + shownText + " " + stateWord(row),
            detail: hint,
            state: row.state === "done" ? "succeeded" : row.state,
            action: verb + "_" + row.id
        });
    }

    var status = {
        state: state,
        label: label,
        summary: summary,
        items: items,
        actions: [
            { id: "all_start", label: "全部开始" },
            { id: "all_pause", label: "全部暂停" },
            { id: "all_reset", label: "全部清零" }
        ]
    };
    if (countdowns.length) status.countdown = countdowns;
    if (counters.length) status.counter = counters;

    // ---- 岛上常驻位 ----
    var pinned;
    var soon = null;
    for (var p = 0; p < running.length; p++) {
        var candidate = running[p];
        if (candidate.kind !== "down") continue;
        if (!soon || candidate.end < soon.end) soon = candidate;
    }
    if (soon) {
        pinned = {
            text: cleanText(soon.name, 12),
            value: {
                countdown: {
                    label: cleanText(soon.name, 20),
                    target_at: Math.round(soon.end),
                    format: "HH:mm:ss"
                }
            },
            icon: "clock"
        };
    } else if (upTimer && upTimer.state === "running") {
        pinned = {
            text: cleanText(upTimer.name, 12),
            value: {
                counter: {
                    start_value: 0,
                    per_second: 1,
                    start_at: Math.round(upTimer.since),
                    decimals: 0
                }
            },
            icon: "clock"
        };
    } else if (done.length) {
        pinned = { text: "时间到", value: cleanText(done[0].name, 16), icon: "clock" };
    } else if (paused.length) {
        pinned = { text: "已暂停", value: clockText(remainOf(paused[0], now)), icon: "clock" };
    } else {
        pinned = { text: "岛上计时", value: "待开始", icon: "clock" };
    }

    // ---- 到点提醒：离上一条提醒不满 NOTICE_GAP 秒就先攒着，凑齐后合并成一条 ----
    // 宿主按 60 秒间隔拒绝同一插件的第二条提醒且无回执，所以发出前先看间隔，
    // 发出即视为送达；冷启动也先当作刚发过一条（首用提醒占用了同一通道）。
    var pending = prunePending(noticeState.pending, timers);
    var lastAt = noticeState.lastNoticeAt;
    if (now < lastAt) {
        // 时钟被拨回去过：重新起算，并把修正值写回 storage，下一轮不再拿到未来的旧值。
        lastAt = now;
        noticeState.lastNoticeAt = now;
    }
    var noticeOut = null;
    if (pending.length && now - lastAt >= NOTICE_GAP) {
        var doneNames = [];
        var doneIds = [];
        var stamp = 0;
        for (var d = 0; d < pending.length; d++) {
            doneNames.push(pending[d].name || "计时");
            doneIds.push(pending[d].id);
            if (pending[d].end > stamp) stamp = pending[d].end;
        }
        // 标题最多只放数量，名称全部放进正文，避免多路长名把 title 顶过 40 字被拒。
        var title = pending.length === 1
            ? doneNames[0] + " 到点"
            : pending.length + " 路计时到点";
        var body = pending.length === 1
            ? "已经计时 " + clockText(pending[0].total) + "，回来看看吧。"
            : doneNames.join("、") + " 到点，回来看看吧。";
        if (title.length > NOTICE_TITLE_MAX) title = title.slice(0, NOTICE_TITLE_MAX);
        if (body.length > NOTICE_BODY_MAX) body = body.slice(0, NOTICE_BODY_MAX);
        noticeOut = {
            id: "done_" + doneIds.join("_") + "_" + Math.round(stamp),
            title: title,
            body: body,
            icon: "star"
        };
        noticeState.lastNoticeAt = now;
        pending = [];
    }

    var result = {
        status: status,
        pinned: pinned,
        storage: {
            v: DATA_VERSION,
            timers: timers.map(function (item) {
                return {
                    id: item.id,
                    state: item.state,
                    total: item.total,
                    end: item.end,
                    remain: item.remain,
                    since: item.since,
                    elapsed: item.elapsed
                };
            }),
            pending: pending,
            lastNoticeAt: noticeState.lastNoticeAt
        }
    };
    if (noticeOut) result.notice = noticeOut;
    return result;
}

function refresh(input) {
    var now = nowSeconds(input);
    var timers = loadTimers(input);
    var noticeState = loadNoticeState(input, now);
    var justDone = settle(timers, now);
    trackDone(noticeState.pending, justDone);
    return render(input, timers, now, noticeState);
}

function action(input) {
    var now = nowSeconds(input);
    var timers = loadTimers(input);
    var noticeState = loadNoticeState(input, now);
    // action 和 refresh 走同一套到点处理：这一下恰好到点也记进待通知。
    var justDone = settle(timers, now);
    trackDone(noticeState.pending, justDone);
    var id = input && input.action && input.action.id ? String(input.action.id) : "";

    // 行操作按显示时的状态带独立意图。到点那一刻点旧的「暂停」：
    // settle 已把那路判成 done，这里按意图不重开，保留到点和待通知。
    var sep = id.indexOf("_");
    var verb = sep > 0 ? id.slice(0, sep) : "";
    var key = sep > 0 ? id.slice(sep + 1) : "";
    var target = null;
    if (key) {
        for (var index = 0; index < timers.length; index++) {
            if (timers[index].id === key) target = timers[index];
        }
    }

    if (target && verb === "pause") {
        if (target.state === "running") pauseTimer(target, now);
    } else if (target && verb === "resume") {
        if (target.state === "paused") startTimer(target, now);
    } else if (target && verb === "start") {
        if (target.state === "idle") startTimer(target, now);
    } else if (target && verb === "restart") {
        startTimer(target, now);
    } else if (id === "all_start") {
        for (var s = 0; s < timers.length; s++) {
            if (timers[s].state !== "running") startTimer(timers[s], now);
        }
    } else if (id === "all_pause") {
        for (var q = 0; q < timers.length; q++) {
            if (timers[q].state === "running") pauseTimer(timers[q], now);
        }
    } else if (id === "all_reset") {
        for (var z = 0; z < timers.length; z++) resetTimer(timers[z]);
    }

    // 动作之后，不再是 done 状态的那几路不再提醒（清零、重开都会取消对应提醒）。
    noticeState.pending = prunePending(noticeState.pending, timers);

    return render(input, timers, now, noticeState);
}
