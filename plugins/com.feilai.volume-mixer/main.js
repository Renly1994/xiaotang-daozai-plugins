/* 音量混音器 · 岛仔独立状态页插件
 * 由 date-countdown 模板（MIT，Copyright (c) 2026 小唐的Token and Daozai contributors）改写。
 *
 * 宿主每次调用 refresh / action 都从头运行脚本，两次调用之间变量会消失，
 * 因此不依赖任何模块级状态：需要记住的内容全部放进返回值的 storage。
 *
 * 只使用岛仔 0.6.77 官方支持的能力：
 *   - 画布 hit 点击区（不使用补丁版的 drag / supports_canvas_drag）
 *   - 本机回环只读来源 + POST 写代理 + lastWrite 回执
 *   - 首字母彩色徽标（不引用随包 PNG，也不读取 EXE 图标 / 网络图片）
 */

var MAX_SESSIONS = 8;
var MAX_DEVICES = 32;
var ROW_H = 24;
var LIST_TOP = 144;
var TRACK_X = 18;
var TRACK_W = 351;
var STEP = 5;
var STEPS = 20;
var DEV_ROW_H = 30;
var DEV_TOP = 58;
var VISIBLE_DEVICES = 6;
var TAB_APPS_X = 276;
var TAB_DEV_X = 327;
var TAB_W = 48;
var TAB_Y = 7;
var TAB_H = 22;
var PALETTE = ["#4C86D8", "#3FA37A", "#C77D3A", "#9B6BC9", "#C25C7D", "#3C9DA8", "#B05C4A", "#5B7CC4"];

/* ---------- 通用工具 ---------- */

function clean(text, limit) {
    var value = text == null ? "" : String(text);
    value = value.replace(/[\u0000-\u001f\u007f]/g, " ");
    var chars = Array.from(value);
    if (chars.length <= limit) return value;
    if (limit <= 1) return chars.slice(0, limit).join("");
    return chars.slice(0, limit - 1).join("") + "…";
}

function nowOf(input) {
    return input && typeof input.now === "number" && isFinite(input.now) ? input.now : Date.now();
}

function clamp100(value) {
    var n = Number(value);
    if (!isFinite(n)) return null;
    n = Math.round(n);
    if (n < 0) n = 0;
    if (n > 100) n = 100;
    return n;
}

function clampUnit(value) {
    var n = Number(value);
    if (!isFinite(n)) return null;
    if (n < 0) n = 0;
    if (n > 1) n = 1;
    return n;
}

function colorOf(name) {
    var hash = 0;
    var text = String(name == null ? "" : name);
    for (var i = 0; i < text.length; i++) hash = (31 * hash + text.charCodeAt(i)) % 100000;
    return PALETTE[hash % PALETTE.length];
}

function initialOf(name) {
    var chars = Array.from(String(name == null ? "" : name).trim());
    return chars.length ? chars[0].toUpperCase() : "?";
}

/* 用户填写的「名字」和「目标日期」：只从本次输入读取，不落到脚本变量里 */
function settingsInfo(input) {
    var settings = (input && input.settings) || {};
    var title = clean(settings.title, 24) || "音量混音器";
    var today = input && input.today;
    var days = null;
    if (typeof settings.target === "string" && typeof today === "string") {
        var d = Math.round((Date.parse(settings.target) - Date.parse(today)) / 86400000);
        if (isFinite(d)) days = d;
    }
    var dayText = days === null ? "" : days > 0 ? "还有" + days + "天"
        : days === 0 ? "就是今天" : "已过" + (-days) + "天";
    return { title: title, dayText: dayText };
}

/* ---------- 读取来源 ---------- */

function parseSource(input) {
    var source = input && input.source;
    if (!source || source.status !== "ready" || typeof source.text !== "string") return null;
    try {
        var data = JSON.parse(source.text);
        return data && data.ok === true ? data : null;
    } catch (error) {
        return null;
    }
}

function outputName(data) {
    var output = data && data.defaultOutput;
    if (!output) return "未检测到输出设备";
    return output.name != null && output.name !== "" ? String(output.name) : "未命名输出设备";
}

function parseSessions(data) {
    var result = [], seen = {};
    var list = data && Array.isArray(data.sessions) ? data.sessions : [];
    for (var i = 0; i < list.length && i < 64; i++) {
        var row = list[i];
        if (!row || row.id == null) continue;
        var id = String(row.id);
        if (seen[id]) continue;
        seen[id] = true;
        var volume = clampUnit(row.volume);
        if (volume === null) volume = 0;
        var fallback = row.processId == null ? "未知进程" : "进程 " + row.processId;
        result.push({
            id: id,
            appName: clean(row.appName == null || row.appName === "" ? fallback : row.appName, 40),
            processId: row.processId == null ? null : row.processId,
            volume: volume,
            muted: row.muted === true
        });
    }
    return result;
}

function parseOutputs(data) {
    var list = data && Array.isArray(data.outputs) ? data.outputs : [];
    var devices = [], seen = {}, i;
    for (i = 0; i < list.length && i < 64; i++) {
        var row = list[i];
        if (!row || row.id == null) continue;
        var id = String(row.id);
        if (seen[id]) continue;
        seen[id] = true;
        devices.push({
            id: id,
            name: clean(row.name == null || row.name === "" ? "未命名输出设备" : row.name, 80),
            isDefault: row.isDefault === true
        });
    }
    var current = data && data.defaultOutput;
    if (current && current.id != null) {
        var currentId = String(current.id);
        if (seen[currentId]) {
            for (i = 0; i < devices.length; i++) if (devices[i].id === currentId) devices[i].isDefault = true;
        } else {
            devices.unshift({
                id: currentId,
                name: clean(current.name == null || current.name === "" ? "默认输出设备" : current.name, 80),
                isDefault: true
            });
        }
    }
    var ordered = [], j;
    for (j = 0; j < devices.length; j++) if (devices[j].isDefault) ordered.push(devices[j]);
    for (j = 0; j < devices.length; j++) if (!devices[j].isDefault) ordered.push(devices[j]);
    return ordered;
}

/* ---------- storage 归一化与乐观显示 ---------- */

function normalizeStorage(storage) {
    var src = storage && typeof storage === "object" ? storage : {};
    var selected = typeof src.selected === "string" && src.selected ? src.selected : null;
    var sessionMap = [], deviceMap = [], i;
    if (Array.isArray(src.sessionMap)) {
        for (i = 0; i < src.sessionMap.length && i < MAX_SESSIONS; i++) {
            if (src.sessionMap[i] != null) sessionMap.push(String(src.sessionMap[i]));
        }
    }
    if (Array.isArray(src.deviceMap)) {
        for (i = 0; i < src.deviceMap.length && i < MAX_DEVICES; i++) {
            if (src.deviceMap[i] != null) deviceMap.push(String(src.deviceMap[i]));
        }
    }
    var switchPending = null;
    var pending = src.switchPending;
    if (pending && typeof pending === "object" && typeof pending.deviceId === "string") {
        switchPending = {
            deviceId: pending.deviceId,
            name: String(pending.name == null || pending.name === "" ? "输出设备" : pending.name),
            at: Number(pending.at) || 0
        };
    }
    return {
        selected: selected,
        sessionMap: sessionMap,
        deviceMap: deviceMap,
        view: src.view === "devices" ? "devices" : "apps",
        overlay: src.overlay && typeof src.overlay === "object" ? src.overlay : null,
        pending: src.pending && typeof src.pending === "object" ? src.pending : null,
        switchPending: switchPending
    };
}

/* 来源已更新时，之前提交的乐观显示值失效 */
function activeOverlay(storage, data) {
    var overlay = storage && storage.overlay;
    if (!overlay) return null;
    var updated = NaN;
    if (data && data.updatedAt != null) updated = Date.parse(String(data.updatedAt));
    var at = Number(overlay.at);
    return isFinite(updated) && isFinite(at) && updated > at ? null : overlay;
}

function buildModel(data, selectedId, overlay) {
    var sessions = parseSessions(data);
    var master = Number(data && data.masterVolume);
    if (!isFinite(master)) master = 0;
    if (master < 0) master = 0;
    if (master > 100) master = 100;

    if (overlay) {
        if (typeof overlay.masterVolume === "number" && isFinite(overlay.masterVolume)) {
            master = overlay.masterVolume;
            if (master < 0) master = 0;
            if (master > 100) master = 100;
        }
        var optimistic = overlay.sessions && typeof overlay.sessions === "object" ? overlay.sessions : {};
        for (var k = 0; k < sessions.length; k++) {
            var entry = optimistic[sessions[k].id];
            if (!entry) continue;
            if (typeof entry.volume === "number" && isFinite(entry.volume)) {
                var v = clampUnit(entry.volume);
                sessions[k].volume = v === null ? 0 : v;
            }
            if (typeof entry.muted === "boolean") sessions[k].muted = entry.muted;
        }
    }

    var selected = null, i;
    if (selectedId) {
        for (i = 0; i < sessions.length; i++) if (sessions[i].id === selectedId) { selected = sessions[i]; break; }
    }
    if (!selected && sessions.length) selected = sessions[0];
    selectedId = selected ? selected.id : null;

    var shown = sessions.slice();
    if (shown.length > MAX_SESSIONS && selected) {
        var index = shown.indexOf(selected);
        if (index > 0) { shown.splice(index, 1); shown.unshift(selected); }
    }
    shown = shown.slice(0, MAX_SESSIONS);
    var sessionMap = [];
    for (i = 0; i < shown.length; i++) sessionMap.push(shown[i].id);

    return {
        sessions: shown,
        selected: selected,
        selectedId: selectedId,
        sessionMap: sessionMap,
        master: master,
        totalSessions: sessions.length,
        outputName: outputName(data)
    };
}

function mergeOverlay(overlay, pending, now) {
    var result = { at: now, masterVolume: null, sessions: {} };
    if (overlay) {
        if (typeof overlay.masterVolume === "number" && isFinite(overlay.masterVolume)) {
            result.masterVolume = overlay.masterVolume;
        }
        var prev = overlay.sessions && typeof overlay.sessions === "object" ? overlay.sessions : {};
        for (var id in prev) {
            if (!Object.prototype.hasOwnProperty.call(prev, id)) continue;
            var row = prev[id];
            if (!row || typeof row !== "object") continue;
            var copy = {};
            if (typeof row.volume === "number" && isFinite(row.volume)) copy.volume = row.volume;
            if (typeof row.muted === "boolean") copy.muted = row.muted;
            result.sessions[id] = copy;
        }
    }
    if (pending.kind === "master" && typeof pending.masterVolume === "number" && isFinite(pending.masterVolume)) {
        result.masterVolume = pending.masterVolume;
    } else if ((pending.kind === "app" || pending.kind === "mute") && pending.sessionId) {
        var key = String(pending.sessionId);
        var session = result.sessions[key] || {};
        if (pending.kind === "app" && typeof pending.volume === "number" && isFinite(pending.volume)) {
            session.volume = pending.volume;
        }
        if (pending.kind === "mute" && typeof pending.muted === "boolean") session.muted = pending.muted;
        result.sessions[key] = session;
    }
    return result;
}

/* ---------- 画布绘制 ---------- */

/* 只生成 21 个点击区（5% 步进），不依赖补丁版 drag 节点 */
function drawSlider(nodes, id, value, y, knobY, hitY, hitH, prefix) {
    nodes.push({ rect: [TRACK_X, y, TRACK_W, 10], r: 5, fill: "$track" });
    if (value > 0) {
        nodes.push({
            id: id + "-fill",
            rect: [TRACK_X, y, Math.min(TRACK_W, Math.max(10, TRACK_W * value / 100)), 10],
            r: 5, fill: "$accent", animate: { ms: 180, ease: "linear" }
        });
    }
    nodes.push({
        id: id + "-knob",
        circle: [TRACK_X + TRACK_W * value / 100, knobY, 9],
        fill: "$card", stroke: "$accent", width: 3,
        animate: { ms: 180, ease: "linear" }
    });
    for (var f = 0; f <= STEPS; f++) {
        var lo = f === 0 ? 0 : f * STEP - STEP / 2;
        var hi = f === STEPS ? 100 : f * STEP + STEP / 2;
        nodes.push({
            rect: [TRACK_X + TRACK_W * lo / 100, hitY, TRACK_W * (hi - lo) / 100, hitH],
            fill: "#00000000",
            hover: { hint: "设为 " + f * STEP + "%" },
            hit: { action: prefix + "_" + f },
            id: id + "-zone-" + f
        });
    }
}

function drawSpeaker(nodes, x, y, color) {
    nodes.push({
        group: [
            { path: "M0 4.5 H4.5 L9 0.5 V17.5 L4.5 13.5 H0 Z", fill: color },
            { path: "M11.5 5 Q14 9 11.5 13", stroke: color, width: 1.4, cap: "round" },
            { path: "M14 2.5 Q17.5 9 14 15.5", stroke: color, width: 1.4, cap: "round" }
        ],
        translate: [x, y]
    });
}

function drawTab(nodes, x, label, active, action, hint) {
    nodes.push({ rect: [x, TAB_Y, TAB_W, TAB_H], r: 11, fill: active ? "$accent" : "$track" });
    nodes.push({
        text: label, at: [x + TAB_W / 2, 21], size: 10, weight: 600, align: "center",
        fill: active ? "#FFFFFF" : "$muted", max_width: TAB_W - 6
    });
    nodes.push({
        rect: [x, TAB_Y, TAB_W, TAB_H], fill: "#00000000",
        hover: { hint: hint }, hit: { action: action }, id: "tab-" + action
    });
}

/* 未知应用一律使用首字彩色徽标，不引用任何图片文件 */
function drawAppBadge(nodes, appName, x, y, size) {
    nodes.push({ circle: [x + size / 2, y + size / 2, size / 2], fill: colorOf(appName) });
    nodes.push({
        text: initialOf(appName), at: [x + size / 2, y + 0.72 * size],
        size: Math.max(9, Math.round(0.58 * size)), weight: 700, align: "center",
        fill: "#FFFFFF", max_width: size
    });
}

function drawDeviceRow(nodes, device, index, y) {
    if (device.isDefault) nodes.push({ rect: [4, y + 3, 379, 24], r: 8, fill: "#5BADEF1C" });
    drawSpeaker(nodes, 12, y + 6, device.isDefault ? "$accent" : "$muted");
    nodes.push({ text: clean(device.name, 27), at: [38, y + 19], size: 13, weight: 600, fill: "$text", max_width: 270, lines: 1 });
    nodes.push({ rect: [325, y + 5, 50, 20], r: 10, fill: device.isDefault ? "$accent" : "$track" });
    nodes.push({
        text: device.isDefault ? "使用中" : "切换", at: [350, y + 18], size: 10,
        weight: 600, align: "center", fill: device.isDefault ? "#FFFFFF" : "$muted", max_width: 46
    });
    if (!device.isDefault) {
        nodes.push({
            rect: [4, y, 379, 30], fill: "#00000000",
            hover: { hint: "切换到 " + clean(device.name, 16) },
            hit: { action: "dev_" + index }, id: "dev-row-" + index
        });
    }
}

function drawMain(model, alert, view, info) {
    var nodes = [];
    var sessions = model.sessions, count = sessions.length, selected = model.selected;
    var outputs = model.outputs || [], deviceCount = outputs.length;
    var devicesView = view === "devices";
    var master = clamp100(model.master);
    if (master === null) master = 0;
    var listHeight = 0, cardBottom;
    if (devicesView) {
        listHeight = deviceCount > 0 ? Math.min(deviceCount, VISIBLE_DEVICES) * DEV_ROW_H : 54;
        cardBottom = DEV_TOP + listHeight;
    } else {
        cardBottom = count > 0 ? LIST_TOP + count * ROW_H : LIST_TOP + 38;
    }
    var footY = cardBottom + 14, height = footY + 10;

    nodes.push({ id: "card", rect: [0, 0, 387, height], r: 16, fill: "$card" });
    var accent = alert ? "#E8A15A" : "$accent";
    nodes.push({ circle: [16, 18, 3.5], fill: accent });
    nodes.push({ text: "已连接", at: [24, 22], size: 12, weight: 600, fill: "$text" });
    nodes.push({ text: clean(model.outputName, 28), at: [72, 22], size: 11, fill: "$muted", max_width: 196, lines: 1 });
    drawTab(nodes, TAB_APPS_X, "应用 " + model.totalSessions, !devicesView, "view_apps", "查看应用会话");
    drawTab(nodes, TAB_DEV_X, "输出 " + deviceCount, devicesView, "view_devices", "查看输出设备");

    if (devicesView) {
        nodes.push({ text: "输出设备", at: [12, 46], size: 12, weight: 600, fill: "$text" });
        nodes.push({
            text: deviceCount > VISIBLE_DEVICES ? "滚轮查看更多" : "点击切换默认输出",
            at: [375, 46], size: 10, align: "right", fill: "$dim", max_width: 150
        });
        if (deviceCount === 0) {
            nodes.push({ text: "未检测到可用的输出设备", at: [12, 84], size: 13, weight: 600, fill: "$muted" });
            nodes.push({ text: "确认输出设备已连接并在 Windows 中启用", at: [12, 106], size: 11, fill: "$dim", max_width: 350 });
        } else if (deviceCount <= VISIBLE_DEVICES) {
            for (var z = 0; z < deviceCount && z < MAX_DEVICES; z++) {
                drawDeviceRow(nodes, outputs[z], z, DEV_TOP + z * DEV_ROW_H);
            }
        } else {
            var rows = [];
            for (var d = 0; d < deviceCount && d < MAX_DEVICES; d++) {
                drawDeviceRow(rows, outputs[d], d, DEV_TOP + d * DEV_ROW_H);
            }
            nodes.push({
                id: "device-scroll", group: rows, clip: [4, DEV_TOP, 379, listHeight],
                scroll: { axis: "y", content: Math.min(deviceCount, MAX_DEVICES) * DEV_ROW_H }
            });
        }
    } else {
        nodes.push({ text: "主音量", at: [12, 46], size: 12, fill: "$muted" });
        nodes.push({
            id: "master-value", text: master + "%", at: [375, 48], size: 22,
            weight: 700, align: "right", fill: "$text", max_width: 150, roll: true
        });
        drawSlider(nodes, "master", master, 56, 61, 52, 24, "mv");

        if (selected) {
            drawAppBadge(nodes, selected.appName, 12, 78, 22);
            nodes.push({ text: clean(selected.appName, 22), at: [40, 94], size: 14, weight: 700, fill: "$text", max_width: 200, lines: 1 });
            var appVolume = clamp100(100 * selected.volume);
            if (appVolume === null) appVolume = 0;
            nodes.push({
                id: "app-value", text: appVolume + "%", at: [300, 97], size: 22, weight: 700,
                align: "right", fill: selected.muted ? "$muted" : "$text", max_width: 90, roll: true
            });
            nodes.push({ rect: [328, 76, 49, 24], r: 12, fill: selected.muted ? "#E26663" : "$track" });
            nodes.push({
                text: selected.muted ? "取消静音" : "静音", at: [352.5, 92], size: 10,
                weight: 600, align: "center", fill: selected.muted ? "#FFFFFF" : "$muted", max_width: 45
            });
            nodes.push({
                rect: [328, 76, 49, 24], fill: "#00000000",
                hover: { hint: selected.muted ? "取消静音" : "静音" },
                hit: { action: "toggle_mute" }, id: "mute-button"
            });
            drawSlider(nodes, "app", appVolume, 110, 115, 106, 26, "av");
        } else {
            nodes.push({ text: "未选择应用", at: [12, 94], size: 14, weight: 700, fill: "$muted" });
            nodes.push({ text: "播放声音后会自动出现在下方", at: [12, 116], size: 11, fill: "$dim", max_width: 300 });
        }
        nodes.push({ line: [12, 136, 375, 136], stroke: "$track", width: 1, opacity: 0.35 });
        if (count === 0) {
            nodes.push({ text: "暂无应用音频会话", at: [12, 160], size: 13, weight: 600, fill: "$muted" });
            nodes.push({ text: "播放声音后会自动出现，每 5 秒刷新", at: [12, 180], size: 11, fill: "$dim" });
        }
        for (var i = 0; i < count; i++) {
            var session = sessions[i], rowY = LIST_TOP + i * ROW_H;
            if (selected && session.id === selected.id) {
                nodes.push({ rect: [4, rowY, 379, 23], r: 8, fill: "#5BADEF1C" });
            }
            drawAppBadge(nodes, session.appName, 12, rowY + 4, 17);
            nodes.push({ text: clean(session.appName, 24), at: [38, rowY + 16], size: 13, weight: 600, fill: "$text", max_width: 198, lines: 1 });
            var percent = clamp100(100 * session.volume);
            if (percent === null) percent = 0;
            nodes.push({ text: percent + "%", at: [300, rowY + 17], size: 12, weight: 600, align: "right", fill: "$muted", max_width: 54 });
            nodes.push({ rect: [330, rowY + 2, 45, 20], r: 10, fill: session.muted ? "#E26663" : "$track" });
            nodes.push({
                text: session.muted ? "已静音" : "静音", at: [352.5, rowY + 15], size: 10,
                weight: 600, align: "center", fill: session.muted ? "#FFFFFF" : "$muted", max_width: 42
            });
            nodes.push({ rect: [4, rowY, 322, 24], fill: "#00000000", hit: { action: "sel_" + i }, id: "row-select-" + i });
            nodes.push({
                rect: [330, rowY + 2, 45, 20], fill: "#00000000",
                hover: { hint: session.muted ? "取消静音" : "静音" },
                hit: { action: "mute_" + i }, id: "row-mute-" + i
            });
        }
    }

    var hint;
    if (devicesView) {
        hint = deviceCount > VISIBLE_DEVICES ? "滚轮查看全部设备 · 点击设备切换默认输出"
            : "点击设备切换默认输出 · 切换后自动刷新会话";
        if (deviceCount > MAX_DEVICES) hint += " · 仅显示前 " + MAX_DEVICES + " 个";
    } else {
        hint = "点滑轨设音量（5% 步进）· 点应用选择 · 每 5 秒刷新";
        if (model.totalSessions > count) hint += " · 仅显示前 " + count + " 个";
    }
    var footer = alert ? clean(alert, 42) : hint;
    nodes.push({
        text: footer, at: [12, footY], size: 10,
        fill: alert ? "#E8A15A" : "$dim", max_width: 300, lines: 1
    });
    var badgeText = clean(info.title, 10) + (info.dayText ? " · 目标" + info.dayText : "");
    nodes.push({
        text: clean(badgeText, 24), at: [375, footY], size: 10,
        align: "right", fill: "$dim", max_width: 110, lines: 1
    });
    return { height: height, nodes: nodes };
}

function errorCanvas(title, message) {
    var nodes = [];
    nodes.push({ id: "card", rect: [0, 0, 387, 150], r: 16, fill: "$card" });
    nodes.push({ circle: [18, 36, 3.5], fill: "#E8A15A" });
    nodes.push({ text: title, at: [26, 41], size: 15, weight: 700, fill: "$text", max_width: 340, lines: 1 });
    nodes.push({ text: message, at: [18, 78], size: 12, fill: "$muted", max_width: 345, lines: 4 });
    return { height: 150, nodes: nodes };
}

function switchingCanvas(name, alert) {
    var nodes = [];
    nodes.push({ id: "card", rect: [0, 0, 387, 176], r: 16, fill: "$card" });
    nodes.push({ circle: [16, 18, 3.5], fill: "$accent" });
    nodes.push({ text: "正在切换输出设备", at: [24, 22], size: 12, weight: 600, fill: "$text" });
    nodes.push({ text: clean(name, 28), at: [24, 54], size: 15, weight: 700, fill: "$text", max_width: 340, lines: 1 });
    nodes.push({ text: "正在读取新输出设备的应用会话…", at: [24, 82], size: 11, fill: "$muted", max_width: 340 });
    nodes.push({ circle: [20, 118, 4], fill: "$accent", loop: { kind: "pulse", period_ms: 1200 } });
    nodes.push({ text: "完成后会自动返回应用列表", at: [32, 122], size: 11, fill: "$dim", max_width: 320 });
    if (alert) nodes.push({ text: clean(alert, 42), at: [24, 150], size: 10, fill: "#E8A15A", max_width: 340, lines: 1 });
    return { height: 176, nodes: nodes };
}

/* ---------- 文案归一 ---------- */

function friendlyError(message) {
    var text = String(message == null ? "" : message).trim();
    var table = {
        "Audio session no longer exists on the default output.": "应用会话已结束，请重新选择。",
        "Audio session not found.": "找不到该应用会话，可能已退出。",
        "Invalid sessionId.": "会话已失效，请重试。",
        "Unsupported operation.": "桥接不支持该操作。",
        "本机动作提交过快": "操作过快，请稍后再试。",
        "本机动作未收到回执，请查看状态后重试": "桥接没有响应，请确认服务仍在运行。",
        "本机动作回执不是有效 JSON": "桥接返回了无法识别的响应。",
        "本机动作目标或请求无效": "写入请求无效，请重新打开页面。",
        "请先授权网络提交并连接数据源": "请先授权数据源并确认桥接在线。"
    };
    if (Object.prototype.hasOwnProperty.call(table, text)) return table[text];
    if (text.indexOf("本机动作回执包含配对凭据") >= 0) return "响应中包含配对凭据，已丢弃。";
    if (text.length > 42) text = text.slice(0, 40) + "…";
    return text;
}

function writeError(lastWrite) {
    if (!lastWrite || typeof lastWrite !== "object") return null;
    if (lastWrite.error) return clean("操作失败：" + friendlyError(lastWrite.error), 80);
    var body = lastWrite.body;
    if (body && body.ok === true) return null;
    var message = "";
    if (body && body.message) message = String(body.message);
    else if (body && body.error) message = String(body.error);
    if (message) return clean("操作失败：" + friendlyError(message), 80);
    return "操作失败：桥接返回错误" + (lastWrite.status ? "（HTTP " + lastWrite.status + "）" : "");
}

/* ---------- 结果组装（每次都返回完整 storage） ---------- */

function offlineResult(input, sourceStatus, storage) {
    var info = settingsInfo(input);
    var unconfigured = sourceStatus === "unconfigured";
    var status = unconfigured ? {
        state: "offline",
        label: "等待授权数据源",
        summary: clean(info.title + " · 请在插件详情中授权本机回环地址，并填写配对 Token。", 120),
        note: "读取地址：http://127.0.0.1:39778/status\n写入路径：/command\n在插件详情的授权数据源中填写配对凭据。",
        observed_at: Math.floor(nowOf(input) / 1000)
    } : {
        state: "offline",
        label: "桥接服务未连接",
        summary: clean(info.title + " · 请先启动岛仔音频桥接助手，服务恢复后会自动重连。", 120),
        note: "读取地址：http://127.0.0.1:39778/status\n请运行「启动音频桥接.bat」并选择 1 一键启动。",
        observed_at: Math.floor(nowOf(input) / 1000)
    };
    return {
        status: status,
        storage: {
            selected: storage ? storage.selected : null,
            sessionMap: [],
            deviceMap: storage ? storage.deviceMap : [],
            view: storage ? storage.view : "apps",
            overlay: null, pending: null, switchPending: storage ? storage.switchPending : null
        }
    };
}

function parseErrorResult(input, storage) {
    var info = settingsInfo(input);
    return {
        status: {
            state: "error",
            label: "桥接数据无法解析",
            summary: clean(info.title + " · 音频桥接返回了无法识别的状态数据。", 120),
            observed_at: Math.floor(nowOf(input) / 1000)
        },
        canvas: errorCanvas("桥接数据无法解析", "请确认授权地址是 http://127.0.0.1:39778/status，并检查桥接服务日志。"),
        storage: {
            selected: storage ? storage.selected : null,
            sessionMap: [],
            deviceMap: storage ? storage.deviceMap : [],
            view: storage ? storage.view : "apps",
            overlay: null, pending: null, switchPending: storage ? storage.switchPending : null
        }
    };
}

function switchingResult(input, data, storage, alert) {
    var now = nowOf(input), info = settingsInfo(input);
    var pending = storage.switchPending || { deviceId: "", name: "输出设备", at: now };
    var status = {
        state: "running",
        label: "音量混音器",
        summary: clean(info.title + " · 正在切换输出设备：" + clean(pending.name, 60), 120),
        observed_at: Math.floor(now / 1000)
    };
    if (alert) status.alert = clean(alert, 120);
    return {
        status: status,
        canvas: switchingCanvas(pending.name, alert),
        storage: {
            selected: null, sessionMap: [], deviceMap: storage.deviceMap || [],
            view: "apps", overlay: null, pending: null, switchPending: pending
        }
    };
}

function normalResult(input, data, storage, alert) {
    var now = nowOf(input), info = settingsInfo(input);
    var overlay = activeOverlay(storage, data);
    var model = buildModel(data, storage.selected, overlay);
    model.outputs = parseOutputs(data);
    var master = clamp100(model.master);
    if (master === null) master = 0;
    var view = storage.view === "devices" ? "devices" : "apps";
    var deviceMap = [];
    for (var i = 0; i < model.outputs.length && i < MAX_DEVICES; i++) deviceMap.push(model.outputs[i].id);

    var summary = info.title + " · 默认输出：" + clean(outputName(data), 60) + " · 主音量 " + master + "%";
    if (info.dayText) summary += " · 目标" + info.dayText;
    var status = {
        state: "running",
        label: "音量混音器",
        summary: clean(summary, 120),
        observed_at: Math.floor(now / 1000)
    };
    if (alert) status.alert = clean(alert, 120);
    return {
        status: status,
        canvas: drawMain(model, alert, view, info),
        storage: {
            selected: model.selectedId,
            sessionMap: model.sessionMap,
            deviceMap: deviceMap,
            view: view,
            overlay: overlay,
            pending: null,
            switchPending: null
        }
    };
}

/* ---------- refresh：定时刷新与页面打开 ---------- */

function refresh(input) {
    var source = input && input.source;
    var storage = normalizeStorage(input && input.storage);
    if (!source || source.status !== "ready") {
        return offlineResult(input, source ? source.status : "offline", storage);
    }
    var data = parseSource(input);
    if (!data) return parseErrorResult(input, storage);

    if (storage.switchPending) {
        var pending = storage.switchPending;
        var currentId = data.defaultOutput && data.defaultOutput.id != null
            ? String(data.defaultOutput.id) : "";
        var matched = pending.deviceId && currentId
            && currentId.toLowerCase() === String(pending.deviceId).toLowerCase();
        var elapsed = nowOf(input) - (Number(pending.at) || 0);
        if (!(matched || elapsed > 9000)) return switchingResult(input, data, storage, null);
        storage.switchPending = null;
        storage.view = "apps";
        storage.selected = null;
        storage.sessionMap = [];
        storage.overlay = null;
        if (!matched) return normalResult(input, data, storage, "默认输出尚未切换，请重试。");
    }
    return normalResult(input, data, storage, null);
}

/* ---------- action：页面点击与写代理回执 ---------- */

function action(input) {
    var request = (input && input.action) || {};
    var id = String(request.id == null ? "" : request.id);
    var storage = normalizeStorage(input && input.storage);
    var now = nowOf(input);
    var data = parseSource(input);

    if (request.lastWrite) {
        var error = writeError(request.lastWrite);
        var pending = storage.pending;
        if (!error && pending) {
            if (pending.kind === "device") {
                storage.switchPending = {
                    deviceId: String(pending.deviceId || ""),
                    name: String(pending.name == null || pending.name === "" ? "输出设备" : pending.name),
                    at: now
                };
                storage.view = "apps";
                storage.selected = null;
                storage.sessionMap = [];
                storage.overlay = null;
                storage.pending = null;
                return switchingResult(input, data, storage, null);
            }
            storage.overlay = mergeOverlay(activeOverlay(storage, data), pending, now);
        }
        storage.pending = null;
        return data ? normalResult(input, data, storage, error)
            : offlineResult(input, input && input.source && input.source.status, storage);
    }

    if (id.indexOf("sel_") === 0) {
        var index = parseInt(id.slice(4), 10);
        if (index >= 0 && index < storage.sessionMap.length) storage.selected = storage.sessionMap[index];
        storage.pending = null;
        return data ? normalResult(input, data, storage, null)
            : offlineResult(input, input && input.source && input.source.status, storage);
    }
    if (id === "view_apps" || id === "view_devices") {
        storage.view = id === "view_devices" ? "devices" : "apps";
        storage.pending = null;
        return data ? normalResult(input, data, storage, null)
            : offlineResult(input, input && input.source && input.source.status, storage);
    }

    storage.pending = null;
    if (!data) return offlineResult(input, input && input.source && input.source.status, storage);

    var overlay = activeOverlay(storage, data);
    var model = buildModel(data, storage.selected, overlay);
    model.outputs = parseOutputs(data);
    storage.selected = model.selectedId;
    storage.sessionMap = model.sessionMap;
    storage.deviceMap = [];
    for (var p = 0; p < model.outputs.length && p < MAX_DEVICES; p++) {
        storage.deviceMap.push(model.outputs[p].id);
    }

    var body = null, pendingWrite = null, warning = null, match;

    if (id.indexOf("mv_") === 0 && (match = /^mv_(\d+)$/.exec(id))) {
        var masterStep = parseInt(match[1], 10);
        if (masterStep < 0 || masterStep > STEPS) warning = "主音量档位无效。";
        else {
            var masterValue = masterStep * STEP;
            body = { op: "set_master_volume", volume: masterValue / 100 };
            pendingWrite = { kind: "master", masterVolume: masterValue };
        }
    } else if (id.indexOf("av_") === 0 && (match = /^av_(\d+)$/.exec(id))) {
        var appStep = parseInt(match[1], 10);
        if (!model.selected) warning = "请先选择一个应用。";
        else if (appStep < 0 || appStep > STEPS) warning = "应用音量档位无效。";
        else {
            var appValue = appStep * STEP;
            body = { op: "set_volume", sessionId: model.selectedId, volume: appValue / 100 };
            pendingWrite = { kind: "app", sessionId: model.selectedId, volume: appValue / 100 };
        }
    } else if (id.indexOf("mute_") === 0 && (match = /^mute_(\d+)$/.exec(id))) {
        var rowIndex = parseInt(match[1], 10);
        var rowId = rowIndex >= 0 && rowIndex < storage.sessionMap.length ? storage.sessionMap[rowIndex] : null;
        var rowSession = null;
        if (rowId) {
            for (var s = 0; s < model.sessions.length; s++) {
                if (model.sessions[s].id === rowId) { rowSession = model.sessions[s]; break; }
            }
        }
        if (rowSession) {
            body = { op: "set_mute", sessionId: rowSession.id, muted: !rowSession.muted };
            pendingWrite = { kind: "mute", sessionId: rowSession.id, muted: !rowSession.muted };
        } else warning = "该应用会话已变化，请重试。";
    } else if (id === "toggle_mute") {
        if (model.selected) {
            body = { op: "set_mute", sessionId: model.selectedId, muted: !model.selected.muted };
            pendingWrite = { kind: "mute", sessionId: model.selectedId, muted: !model.selected.muted };
        } else warning = "请先选择一个应用。";
    } else if (id.indexOf("dev_") === 0 && (match = /^dev_(\d+)$/.exec(id))) {
        var deviceIndex = parseInt(match[1], 10);
        var deviceId = deviceIndex >= 0 && deviceIndex < storage.deviceMap.length
            ? storage.deviceMap[deviceIndex] : null;
        var device = null;
        if (deviceId) {
            for (var o = 0; o < model.outputs.length; o++) {
                if (model.outputs[o].id === deviceId) { device = model.outputs[o]; break; }
            }
        }
        if (device && device.isDefault) {
            storage.view = "apps";
            return normalResult(input, data, storage, null);
        }
        if (deviceId && device) {
            body = { op: "set_default_output", deviceId: deviceId };
            pendingWrite = { kind: "device", deviceId: deviceId, name: device.name };
        } else warning = "该输出设备已不可用，请刷新后重试。";
    } else {
        warning = "未知操作。";
    }

    if (!warning && body && pendingWrite) {
        storage.pending = pendingWrite;
        return { request: { key: "audioCommand", method: "POST", body: body }, storage: storage };
    }
    return normalResult(input, data, storage, warning || "未知操作。");
}
