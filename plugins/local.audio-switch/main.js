const FLOWS = ["output", "input"];
const PAGE_SIZE = 3;
const BRIDGE_HOST = "127.0.0.1:39786";
const BRIDGE_VERSION = "2.0.0";
const STATUS_PATH = "/status";
const STATUS_URL = "http://" + BRIDGE_HOST + STATUS_PATH;
const SWITCH_SOURCE = { key: "switch", path: "/switch" };
const DEVICE_KEY = /^[a-f0-9]{16}$/;
const WHITE = "#F8FAFF";
const SOFT = "#B3B7C3";
const PANEL = "#202127";
const AMBER = "#FFBE75";
const STYLE = {
    output: { label: "输出", tint: "#77C4FF", start: "#43B3FF", end: "#0866EA", shade: "#183859" },
    input: { label: "输入", tint: "#C6AAFF", start: "#B28AFF", end: "#7048F4", shade: "#35275A" }
};

function decode(value) {
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}

function clean(value, limit) {
    if (typeof value !== "string") return "";
    const chars = Array.from(value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, " ").trim());
    if (chars.length <= limit) return chars.join("");
    return chars.slice(0, limit - 1).join("").trimEnd() + "…";
}

function validTarget(target) {
    return target && FLOWS.includes(target.flow) && typeof target.key === "string" && DEVICE_KEY.test(target.key);
}

function readSnapshot(value) {
    const snapshot = decode(value);
    if (!Array.isArray(snapshot?.devices) || snapshot.devices.length > 128) return null;
    const keys = new Set();
    const selected = new Set();
    const devices = [];
    for (const device of snapshot.devices) {
        if (!validTarget(device) || keys.has(device.key) || typeof device.selected !== "boolean") return null;
        const name = clean(device.name, 96);
        if (!name) return null;
        if (device.selected) {
            if (selected.has(device.flow)) return null;
            selected.add(device.flow);
        }
        keys.add(device.key);
        const volume = audioPercent(device.volume) ? device.volume : null;
        const bus = typeof device.bus === "string" ? device.bus : "";
        devices.push({ name, bus, flow: device.flow, key: device.key, selected: device.selected, volume, muted: typeof device.muted === "boolean" ? device.muted : null });
    }
    return devices;
}

function displayName(device, aliases) {
    const lower = device.name.toLowerCase();
    const alias = aliases.find(entry => {
        const keyword = clean(entry?.match, 80).toLowerCase();
        return keyword && lower.includes(keyword) && clean(entry.name, 80);
    });
    if (alias) return [clean(alias.name, 80), device.name];
    if (device.bus === "t10-24g") return ["T10 无线", device.flow === "output" ? "2.4 GHz · 耳机" : "2.4 GHz · 麦克风"];
    if (device.bus === "t10-cable") return ["T10 有线", device.flow === "output" ? "USB · 耳机" : "USB · 麦克风"];
    const jack = /^Mic in at (front|rear) panel/i.exec(device.name);
    if (jack) {
        const detail = /realtek/i.test(device.name) ? "Realtek · 3.5 mm" : "模拟音频输入";
        return [jack[1].toLowerCase() === "front" ? "前置麦克风" : "后置麦克风", detail];
    }
    const parts = /^(.+?)\s+\((.+)\)$/.exec(device.name);
    if (device.bus === "bluetooth") {
        if (parts && /^(耳机|耳麦|麦克风|扬声器|headphones?|headset|microphone|speakers?)$/i.test(parts[1])) {
            return [parts[2].trim(), "蓝牙 · " + parts[1]];
        }
        return [device.name, device.flow === "output" ? "蓝牙 · 音频输出" : "蓝牙 · 音频输入"];
    }
    if (parts) return [parts[1].trim(), parts[2].trim().replace(/^\d+- /, "").replace("High Definition Audio", "HD Audio")];
    return [device.name, device.flow === "output" ? "音频输出" : "音频输入"];
}

function caption(text, left, baseline, size, fill, maxWidth, weight = 500, align = "left") {
    return { text, at: [left, baseline], size, fill, max_width: maxWidth, weight, align };
}

function button(rect, radius, id, hint) {
    const hover = { fill: "#FFFFFF14" };
    if (hint) hover.hint = hint;
    return { rect, r: radius, fill: "#FFFFFF00", hit: { action: id }, hover };
}

const ICONS = {
    output: "M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M18.5 6Q24 12 18.5 18",
    input: "M8 6Q8 2 12 2Q16 2 16 6V11Q16 15 12 15Q8 15 8 11Z M5 10V11Q5 18 12 18Q19 18 19 11V10 M12 18V22 M9 22H15",
    headphones: "M3 15V12C3 0 21 0 21 12V15 M3 14Q3 12 5 12H8V20H5Q3 20 3 18Z M21 14Q21 12 19 12H16V20H19Q21 20 21 18Z",
    monitor: "M4 4H20Q22 4 22 6V15Q22 17 20 17H4Q2 17 2 15V6Q2 4 4 4Z M12 17V21 M8 21H16",
    reload: "M20 10C18 2 7 2 4.5 9C1 19 15 25 20 15 M20 5V10H15",
    check: "M5 12L10 17L19 7",
    back: "M9 4L3 10L9 16 M4 10H14C23 10 23 20 14 20H12",
    previous: "M15 6L9 12L15 18",
    next: "M9 6L15 12L9 18",
    plus: "M5 12H19 M12 5V19",
    minus: "M5 12H19",
    star: "M12 2L15.1 8.4L22 9.3L17 14.2L18.2 21L12 17.8L5.8 21L7 14.2L2 9.3L8.9 8.4Z",
    muted: "M9 3Q15 0 16 6V11 M8 9V11Q8 16 14 15 M5 10V11Q5 19 13 18L16 17 M19 11V13 M12 18V22 M3 3L21 21",
    meter: "M3 12H5L8 6L11 19L14 4L17 16L19 12H21"
};

function symbolNode(name, centerX, centerY, size, stroke, width = 2) {
    return {
        translate: [centerX - size / 2, centerY - size / 2], scale: size / 24,
        group: [{ path: ICONS[name], stroke, width, cap: "round" }]
    };
}

function iconFor(device) {
    if (device.flow === "input") return "input";
    if (device.bus.startsWith("t10-") || /^T10 (无线|有线)|耳机|耳麦|耳塞|headphones?|headset|earbuds?|airpods/i.test(device.name)) return "headphones";
    if (/显示器|HDMI|DisplayPort|NVIDIA|AMD High Definition|Display Audio/i.test(device.name)) return "monitor";
    return "output";
}

function gradient(left, top, width, height, start, end) {
    return { linear: [[left, top], [left + width, top + height]], stops: [[0, start], [1, end]] };
}

const MINT = "#63E4AB";
const CRITICAL = "#FF837F";
const POWER_LOW = 20;
const UNDO_MS = 12000;
const ANIMATE = { ms: 230, ease: "spring" };

function readStatus(value, now) {
    const snapshot = decode(value);
    const devices = readSnapshot(snapshot);
    if (!devices) return null;
    const wireless = devices.filter(device => device.bus === "t10-24g" && device.flow === "output");
    const sample = snapshot.sample;
    let battery = null;
    if (wireless.length === 1) {
        const age = now - Date.parse(sample?.measuredAtUtc || "");
        if (audioPercent(sample?.percent) && age >= 0 && age <= T10_MAX_AGE) battery = sample.percent;
        if (!("sample" in snapshot) && snapshot.controls !== true) {
            const legacy = /电量约 (\d{1,3})%/.exec(wireless[0].name);
            if (legacy && audioPercent(Number(legacy[1]))) battery = Number(legacy[1]);
        }
    }
    const offline = wireless.length === 1 && snapshot.t10Online === false;
    if (offline) battery = null;
    const scenes = snapshot.scenes;
    const scene = clean(scenes?.message, 32) || (scenes?.playing === true ? "游戏联动中" : "");
    return { devices, battery, offline, scene, controls: snapshot.controls === true, peak: snapshot.peak };
}

function keysOnly(values) {
    if (!Array.isArray(values)) return [];
    return [...new Set(values.filter(key => typeof key === "string" && DEVICE_KEY.test(key)))].slice(0, 128);
}

function restoreState(saved, now) {
    const flow = saved?.flow === "input" ? "input" : "output";
    const state = { flow, page: Number.isSafeInteger(saved?.page) ? saved.page : 0,
        previous: {}, favorites: keysOnly(saved?.favorites), order: {}, visits: {},
        low: saved?.low === true, missing: saved?.missing === true };
    for (const kind of FLOWS) {
        const key = saved?.previous?.[kind];
        if (typeof key === "string" && DEVICE_KEY.test(key)) state.previous[kind] = key;
        state.order[kind] = keysOnly(saved?.order?.[kind]);
    }
    const visits = Object.entries(saved?.visits || {}).filter(([key, count]) => DEVICE_KEY.test(key) &&
        Number.isSafeInteger(count) && count > 0 && count <= 10000);
    state.visits = Object.fromEntries(visits.slice(-128));
    if (Array.isArray(saved?.connected)) state.connected = keysOnly(saved.connected);
    const alive = (event, duration) => validTarget(event) && Number.isSafeInteger(event.at) && now >= event.at && now - event.at < duration;
    const undo = saved?.undo;
    if (alive(undo, UNDO_MS) && typeof undo.from === "string" && DEVICE_KEY.test(undo.from)) {
        state.undo = { flow: undo.flow, key: undo.key, at: undo.at, from: undo.from };
    }
    const hold = saved?.hold;
    if (alive(hold, 7500)) state.hold = { flow: hold.flow, key: hold.key, at: hold.at, order: keysOnly(hold.order) };
    const confirm = saved?.confirm;
    if (alive(confirm, 6500)) state.confirm = { flow: confirm.flow, key: confirm.key, at: confirm.at };
    const probe = saved?.probe;
    if (alive(probe, 15000) && audioPercent(probe.peak)) state.probe = { flow: "input", key: probe.key, at: probe.at, peak: probe.peak };
    return state;
}

function deviceList(devices, state, options) {
    const flow = state.flow;
    const previous = options.recent ? state.previous[flow] : null;
    const all = devices.filter(device => device.flow === flow);
    const held = state.hold?.flow === flow;
    const order = held ? state.hold.order : state.order[flow];
    const ranks = new Map(order.map((key, index) => [key, index]));
    const rank = device => {
        const key = device.key;
        if (ranks.has(key)) return ranks.get(key);
        if (state.favorites.includes(key)) return 200;
        if (previous === key) return 300;
        return 10400 - (options.recent ? state.visits[key] || 0 : 0);
    };
    all.sort((first, second) => rank(first) - rank(second));
    const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    state.page = Math.max(0, Math.min(state.page, pages - 1));
    const offset = state.page * PAGE_SIZE;
    const rows = all.slice(offset, offset + PAGE_SIZE);
    return { all, rows, pages, previous };
}

function changeOrder(state, list, click, options) {
    const flow = state.flow;
    const id = click.id;
    const all = list.all.map(device => device.key);
    const visible = list.rows.map(device => device.key);
    const order = state.order[flow];
    if (id === "reset_order") {
        state.order[flow] = [];
        state.page = 0;
        delete state.hold;
        return "已恢复智能排序";
    }
    if (id === "reorder" && options.reorder && click.interaction?.outcome === "reorder") {
        const { from, to } = click.interaction;
        const row = id => visible.find(key => "row_" + key === id);
        const moving = row(from);
        const target = row(to);
        if (!moving || !target || moving === target) return "";
        const index = all.indexOf(target);
        all.splice(all.indexOf(moving), 1);
        all.splice(index, 0, moving);
        state.order[flow] = keysOnly([...all, ...order]);
        delete state.hold;
        return "已保存设备顺序";
    }
    const key = visible.find(item => "star_" + item === id);
    if (!key) return "";
    const remove = state.favorites.includes(key);
    state.favorites = remove ? state.favorites.filter(item => item !== key) : keysOnly([key, ...state.favorites]);
    if (order.length) state.order[flow] = remove ? order.filter(item => item !== key) : keysOnly([key, ...order]);
    delete state.hold;
    if (!remove) state.page = 0;
    return remove ? "已取消收藏" : "已收藏，优先显示";
}

function syncDevices(state, devices) {
    const active = event => !event || devices.some(device => device.key === event.key && device.flow === event.flow && device.selected);
    if (state.undo && (!active(state.undo) || !devices.some(device => device.key === state.undo.from && device.flow === state.undo.flow))) delete state.undo;
    if (state.confirm && !devices.some(device => device.key === state.confirm.key && device.selected && device.flow === "input" && device.muted)) delete state.confirm;
    if (!active(state.probe)) delete state.probe;
    const keys = devices.map(device => device.key).sort();
    const previous = state.connected;
    state.connected = keys;
    if (state.missing) {
        state.missing = false;
        return "桥接已恢复，设备已同步";
    }
    if (!previous) return "";
    if (keys.some(key => !previous.includes(key))) return "已检测到新接入的音频设备";
    if (previous.some(key => !keys.includes(key))) return "设备已断开，列表已更新";
    return "";
}

function batteryNotice(state, battery, now, enabled) {
    if (battery === null) return;
    if (battery >= 30) state.low = false;
    if (!enabled || battery > POWER_LOW || state.low) return;
    state.low = true;
    return { id: "t10_low_" + now, title: "T10 无线耳机电量偏低", body: "剩余约 " + battery + "%，请及时充电。" };
}

function connectionHint(status) {
    if (status === "unconfigured") return ["等待本机音频授权", "在插件详情确认读取与本机动作，无需配对码"];
    if (status === "ready") return ["音频数据异常", "请检查服务地址与桥接版本"];
    return ["正在连接音频桥接", "岛仔会自动重试 · 开始菜单 → 岛仔音频管理"];
}

function disconnected(source) {
    const [title, help] = connectionHint(source?.status);
    return { height: 112, nodes: [
        { rect: [0, 0, 387, 112], r: 20, fill: PANEL },
        symbolNode("output", 30, 29, 24, STYLE.output.tint),
        caption(title, 52, 35, 18, WHITE, 265, 650),
        caption(help, 19, 66, 15, SOFT, 348),
        caption(STATUS_URL, 19, 92, 14, STYLE.output.tint, 348),
        symbolNode("reload", 353, 30, 21, WHITE),
        button([332, 9, 42, 42], 21, "reload", "重新连接")
    ] };
}

function batteryColor(value) {
    return value === null ? SOFT : value <= POWER_LOW ? CRITICAL : MINT;
}

function batteryBadge(nodes, left, center, value) {
    const color = batteryColor(value);
    nodes.push({ rect: [left, center - 5.5, 21, 11], r: 3, stroke: color, width: 1.2 },
        { rect: [left + 22.5, center - 2, 2, 4], r: 1, fill: color });
    if (value > 0) nodes.push({ rect: [left + 2, center - 3.5, Math.max(1, value * 0.17), 7], r: 1.5, fill: color });
    nodes.push({ ...caption(value === null ? "—" : value + "%", left + 30, center + 5, 13, color, 38, 650),
        id: "battery_" + left, roll: true });
}

function deviceTabs(nodes, flow, devices) {
    nodes.push({ rect: [0, 0, 340, 41], r: 20, fill: PANEL },
        { id: "segment", rect: [flow === "output" ? 4 : 170, 4, 166, 33], r: 16, fill: STYLE[flow].shade, animate: ANIMATE });
    for (const kind of FLOWS) {
        const left = kind === "output" ? 4 : 170;
        const muted = devices.some(device => device.flow === kind && device.selected && device.muted);
        const color = muted ? AMBER : kind === flow ? STYLE[kind].tint : SOFT;
        const iconLeft = left + (muted ? 35 : 62);
        nodes.push(symbolNode(muted && kind === "input" ? "muted" : kind, iconLeft, 20, 19, color),
            caption(STYLE[kind].label + (muted ? " · 静音" : ""), iconLeft + 17, 26, 15, color, 100, 650),
            button([left, 3, 166, 35], 17, "view_" + kind, "查看" + STYLE[kind].label + "设备"));
    }
    nodes.push({ circle: [367, 20.5, 20], fill: PANEL }, symbolNode("reload", 367, 20, 20, WHITE),
        button([347, 0, 40, 41], 20, "reload", "重新检测设备"));
}

function levelControls(nodes, device, status, state, options) {
    const style = STYLE[device.flow];
    const color = device.muted ? AMBER : style.tint;
    const confirmed = state.confirm?.key === device.key;
    const mute = confirmed ? "确认开麦" : !device.muted ? "静音" : device.flow === "input" ? "开麦" : "取消静音";
    if (!options.levels || device.volume === null) {
        const hint = !options.levels ? "在列表中选择要使用的设备" : "该设备不支持系统音量调节";
        nodes.push(caption(hint, 18, 137, 14, SOFT, 350));
        return;
    }
    const volume = device.volume;
    nodes.push({ rect: [57, 126, 137, 7], r: 3.5, fill: "#FFFFFF29" },
        { ...caption(volume + "%", 244, 135, 14, device.muted ? AMBER : WHITE, 46, 650, "right"), id: "volume", roll: true });
    if (volume) nodes.push({ id: "volume_bar", rect: [57, 126, Math.max(2, volume * 1.37), 7], r: 3.5,
        fill: color, opacity: device.muted ? 0.55 : 1, animate: ANIMATE });
    for (const increase of [false, true]) {
        const center = increase ? 271 : 30;
        const name = increase ? "plus" : "minus";
        const enabled = status.controls && (increase ? volume < 100 : volume > 0);
        nodes.push({ circle: [center, 129, 16], fill: "#FFFFFF14" }, symbolNode(name, center, 129, 19, enabled ? WHITE : "#FFFFFF60", 2.3));
        if (enabled) nodes.push(button([center - 19, 110, 38, 38], 19, name + "_" + device.key, (increase ? "增加" : "降低") + " 5% 音量"));
    }
    if (device.muted === null) return;
    nodes.push({ rect: [298, 113, 76, 32], r: 16, fill: device.muted ? "#FFBC7526" : "#FFFFFF17" },
        caption(mute, 336, 134, 14, device.muted ? AMBER : WHITE, 70, 600, "center"));
    if (status.controls) nodes.push(button([297, 110, 78, 38], 18, (confirmed ? "unmute_" : "mute_") + device.key, mute + "当前" + style.label));
}

function currentCard(nodes, status, state, options) {
    const flow = state.flow;
    const style = STYLE[flow];
    const current = status.devices.find(device => device.flow === flow && device.selected);
    nodes.push({ rect: [0, 49, 387, 107], r: 23, fill: gradient(0, 49, 387, 105, style.shade, "#20232D") },
        { circle: [37, 81, 22], fill: gradient(17, 60, 41, 42, style.start, style.end) },
        symbolNode(current ? iconFor(current) : flow, 37, 81, 25, WHITE));
    if (!current) {
        nodes.push(caption("未设置默认" + style.label, 73, 87, 19, WHITE, 298, 650),
            caption("请连接设备，或从下方选择 Windows 默认设备", 18, 133, 14, SOFT, 350));
        return;
    }
    const [title, detail] = displayName(current, options.aliases);
    const wireless = current.bus === "t10-24g";
    const test = flow === "input" && status.controls;
    const unavailable = status.offline ? "耳机未连接 · 请开启 2.4G" : "暂无电量 · 请在 HUB 选中无线耳机";
    const subtitle = wireless && status.battery === null ? unavailable : "系统默认 · " + detail;
    nodes.push(caption(title, 72, 79, 19, WHITE, wireless || test ? 212 : 298, 680),
        caption(subtitle, 72, 99, 13, "#CFD6E3", test ? 212 : 300));
    if (test) {
        const peak = state.probe?.peak;
        nodes.push({ rect: [294, 64, 80, 34], r: 17, fill: "#FFFFFF19" });
        if (audioPercent(peak)) {
            nodes.push(caption("峰值 " + peak + "%", 334, 86, 13, peak ? MINT : AMBER, 75, 600, "center"));
        } else {
            nodes.push(symbolNode("meter", 316, 81, 19, style.tint), caption("检测", 332, 86, 14, WHITE, 36, 600));
        }
        nodes.push(button([294, 61, 80, 40], 17, "test_" + current.key, "请说话，检测约 0.8 秒系统峰值，不录音"));
    } else if (wireless) batteryBadge(nodes, 302, 76, status.battery);
    levelControls(nodes, current, status, state, options);
}

function rowDetails(device, status, list, state, options) {
    const [title, detail] = displayName(device, options.aliases);
    const wireless = device.bus === "t10-24g";
    const unknown = status.offline ? " · 耳机未连接" : " · 电量未知";
    const power = wireless ? (status.battery === null ? unknown : " · 电量约 " + status.battery + "%") : "";
    const muted = device.muted && options.levels;
    const label = muted ? "静音" : device.key === list.previous ? "切回" : options.recent && state.visits[device.key] >= 2 ? "常用" : "";
    return { title, detail: detail + power, label, color: muted ? AMBER : STYLE[device.flow].tint,
        low: wireless && status.battery !== null && status.battery <= POWER_LOW };
}

function deviceRow(nodes, device, top, status, list, state, options) {
    const { title, detail, label, color, low } = rowDetails(device, status, list, state, options);
    const style = STYLE[device.flow];
    const favorite = state.favorites.includes(device.key);
    const active = device.selected;
    const center = top + 27;
    const row = [
        { circle: [32, center, 17], fill: active ? style.shade : "#FFFFFF0E" },
        symbolNode(iconFor(device), 32, center, 20, active ? style.tint : SOFT),
        caption(title, 61, top + 23, 16, active ? style.tint : WHITE, label && !active ? 191 : 233, 600),
        caption(detail, 61, top + 42, 13, low ? CRITICAL : SOFT, 235)
    ];
    if (active) {
        row.push({ id: "checked_" + device.key, circle: [314, center, 10], fill: style.tint, animate: ANIMATE },
            symbolNode("check", 314, center, 17, "#141B28", 3));
    } else {
        if (label) row.push(caption(label, 298, center + 5, 13, color, 40, 600, "right"));
        row.push(symbolNode(device.key === list.previous ? "back" : "next", 314, center, 18, label ? color : SOFT));
    }
    const target = "set_" + device.key;
    const hit = button([3, top, 333, 54], 14, target, active ? "当前默认设备" : "设为默认" + style.label);
    if (device.name !== title) hit.hover.details = [device.name];
    if (options.reorder) {
        nodes.push({ id: "row_" + device.key, clip: hit.rect, group: row, hit: { reorder: { click: target } },
            hover: { opacity: 0.84, hint: "点按选择，长按拖动排序" } });
    } else nodes.push(...row, hit);
    const star = symbolNode("star", 360, center, 19, favorite ? "#FFD37D" : "#9B9EAC", 1.7);
    if (favorite) star.group[0].fill = "#FFD37D";
    nodes.push(star, button([338, top + 5, 45, 44], 17, "star_" + device.key, favorite ? "取消收藏" : "收藏并优先显示"));
}

function listHeader(nodes, list, state, status, feedback) {
    const undo = state.undo?.flow === state.flow;
    const custom = state.order[state.flow].length > 0;
    const reset = !undo && custom;
    const paging = list.pages > 1;
    const right = paging ? 272 : 383;
    const probe = state.flow === "input" && state.probe;
    const hint = probe?.peak === 0 ? "未检出信号 · 检查静音、插孔及麦权限" : status.scene;
    const standard = "可用" + STYLE[state.flow].label + "  ·  " + list.all.length;
    const text = feedback?.text || hint || (status.controls ? standard : "更新本机桥接以启用音量调节");
    nodes.push(caption(text, 10, 181, 14, feedback?.color || (hint ? STYLE[state.flow].tint : SOFT),
        right - (undo || reset ? 90 : 17), 600));
    if (undo || reset) {
        const left = right - 76;
        nodes.push(caption(undo ? "撤销" : "智能排序", left + 39, 181, 14, STYLE[state.flow].tint, 70, 600, "center"),
            button([left, 159, 76, 33], 15, undo ? "undo_" + state.undo.from : "reset_order", undo ? "恢复上一个默认设备" : "重置拖动顺序"));
    }
    if (paging) {
        nodes.push(caption((state.page + 1) + "/" + list.pages, 329, 181, 13, WHITE, 47, 600, "center"));
        for (const back of [true, false]) {
            const enabled = back ? state.page > 0 : state.page < list.pages - 1;
            const center = back ? 288 : 369;
            const name = back ? "previous" : "next";
            nodes.push(symbolNode(name, center, 176, 19, enabled ? WHITE : "#787982"));
            if (enabled) nodes.push(button([center - 16, 159, 32, 33], 15, name, back ? "上一页" : "下一页"));
        }
    }
}

function audioCanvas(status, state, options, feedback) {
    const list = deviceList(status.devices, state, options);
    const nodes = [];
    deviceTabs(nodes, state.flow, status.devices);
    currentCard(nodes, status, state, options);
    listHeader(nodes, list, state, status, feedback);
    const height = list.rows.length ? 54 * list.rows.length : 75;
    nodes.push({ rect: [0, 195, 387, height], r: 20, fill: PANEL });
    if (!list.rows.length) nodes.push(caption("接入耳机、扬声器或麦克风后会自动更新", 193, 238, 15, SOFT, 355, 500, "center"));
    for (const [index, device] of list.rows.entries()) {
        const top = 195 + index * 54;
        if (index) nodes.push({ line: [61, top, 369, top], stroke: "#FFFFFF16", width: 1 });
        deviceRow(nodes, device, top, status, list, state, options);
    }
    return { height: 195 + height, nodes };
}

function pinnedDevice(status, options, input) {
    const output = status.devices.find(device => device.flow === "output" && device.selected);
    const mic = status.devices.find(device => device.flow === "input" && device.selected);
    const muted = mic?.muted === true;
    const icon = output ? iconFor(output) : "output";
    const color = output?.muted ? AMBER : STYLE.output.tint;
    const wireless = status.devices.some(device => device.flow === "output" && device.bus === "t10-24g");
    const title = output?.muted ? "已静音" : output ? displayName(output, options.aliases)[0] : "无输出";
    const end = muted ? 131 : 154;
    const level = options.levels && audioPercent(output?.volume) && !output.muted;
    const separate = wireless && output?.bus !== "t10-24g";
    const label = !separate && wireless && !output.muted ? "T10" : title;
    const space = wireless ? 69 : level ? 44 : 0;
    const nodes = [symbolNode(icon, 11, 11, 18, color),
        caption(label, 24, 16, 13, WHITE, end - space - 25, 600)];
    if (separate) {
        const detail = status.offline ? "离线" : status.battery === null ? "—" : status.battery + "%";
        nodes.push(caption("T10 " + detail, end - 2, 16, 12, batteryColor(status.battery), 65, 600, "right"));
    } else if (status.offline) nodes.push(caption("未连接", end - 5, 16, 13, SOFT, 57, 600, "right"));
    else if (wireless) batteryBadge(nodes, end - 66, 11, status.battery);
    else if (level) nodes.push(caption(output.volume + "%", end, 16, 13, color, 42, 600, "right"));
    if (muted) nodes.push(symbolNode("muted", 145, 11, 18, AMBER));
    const pinned = { canvas: { width: 156, height: 22, nodes } };
    if (input.supports_pinned_side_canvas === true) {
        const side = muted ? [symbolNode("muted", 16, 11, 19, AMBER)] : [symbolNode(icon, 16, 11, 19, color)];
        if (wireless && status.battery !== null && status.battery <= POWER_LOW) side.push({ circle: [28, 4, 3], fill: CRITICAL });
        pinned.side_canvas = { width: 32, height: 22, nodes: side };
    }
    if (input.supports_pinned_primary === true) pinned.primary = { view: "audio" };
    return pinned;
}

function failedAction(receipt, operation) {
    if (receipt.status === 409) return "设备已断开或默认设备已变化";
    if (receipt.status === 429 || /过快|频繁|rate.limit/i.test(receipt.error || "")) return "操作太频繁，请稍后再试";
    if (receipt.status === 403) return "本机连接校验失败，请检查桥接版本";
    if (operation === "meter") return "峰值不可用，请检查麦克风连接";
    return "未确认操作，请刷新核对设备状态";
}

function levelCommand(id, status, state, options, now) {
    const flow = state.flow;
    const current = status.devices.find(device => device.flow === flow && device.selected);
    if (!status.controls || !current) return;
    const key = current.key;
    if (id === "test_" + key && flow === "input") return { flow, key, op: "meter" };
    if (!options.levels || !audioPercent(current.volume)) return;
    const increase = id === "plus_" + key;
    if (increase || id === "minus_" + key) {
        const value = Math.max(0, Math.min(100, current.volume + (increase ? 5 : -5)));
        if (value !== current.volume) return { flow, key, op: "volume", value };
    }
    if (current.muted === null) return;
    const opening = flow === "input" && current.muted;
    if (id === "mute_" + key && opening) {
        state.confirm = { flow, key, at: now };
        return;
    }
    if (opening ? id !== "unmute_" + key || state.confirm?.key !== key || now - state.confirm.at < 400 : id !== "mute_" + key) return;
    return { flow, key, op: "mute", value: !current.muted };
}

function pickDevice(id, status, state, options, now) {
    const flow = state.flow;
    const undo = state.undo;
    if (undo?.flow === flow && id === "undo_" + undo.from) return { flow, key: undo.from };
    if (state.hold?.flow === flow && now - state.hold.at < 850) return;
    const list = deviceList(status.devices, state, options);
    const device = list.rows.find(item => "set_" + item.key === id);
    if (device && !device.selected) return { flow, key: device.key };
}

function needsWirelessConnection(status, target) {
    if (!status.offline || !target) return false;
    const device = status.devices.find(item => item.key === target.key);
    if (device?.bus !== "t10-24g") return false;
    if (target.op === "mute") return !target.value;
    if (target.op === "volume") return target.value > device.volume;
    return true;
}

function performClick(click, status, state, options, now) {
    const id = typeof click?.id === "string" ? click.id : "";
    if (!id) return {};
    if (!id.startsWith("unmute_")) delete state.confirm;
    if (id === "view_input" || id === "view_output") {
        state.flow = id.slice(5);
        state.page = 0;
        return {};
    }
    if (id === "next" || id === "previous") {
        state.page += id === "next" ? 1 : -1;
        return {};
    }
    if (id === "reload") return { text: "已重新检测设备" };
    if (id === "reorder" || id.startsWith("star_") || id === "reset_order") {
        const list = deviceList(status.devices, state, options);
        return { text: changeOrder(state, list, click, options) };
    }
    const choosing = id.startsWith("set_") || id.startsWith("undo_");
    const body = choosing ? pickDevice(id, status, state, options, now) : levelCommand(id, status, state, options, now);
    if (needsWirelessConnection(status, body || state.confirm)) {
        delete state.confirm;
        return { text: "T10 未连接，请开启 2.4 GHz 无线模式", color: AMBER };
    }
    if (body && validAudioCommand(body)) {
        delete state.confirm;
        const from = status.devices.find(device => device.flow === body.flow && device.selected)?.key;
        state.pending = { id, body, from };
        return { request: { key: SWITCH_SOURCE.key, method: "POST", body } };
    }
    if (state.confirm) return { text: "再次点按确认开麦", color: AMBER };
    if (id.startsWith("undo_")) return { text: "撤销已过期或设备已更换", color: AMBER };
    if (id.startsWith("set_") && !status.devices.some(device => "set_" + device.key === id)) {
        return { text: "设备已断开，请重新选择", color: AMBER };
    }
    return {};
}

function switchFeedback(state, before, current, pending, now, options) {
    const { flow, key } = current;
    const name = displayName(current, options.aliases)[0];
    const last = pending.from;
    const order = deviceList(before?.devices || [], state, options).all.map(device => device.key);
    const undoing = pending.id === "undo_" + key;
    delete state.undo;
    delete state.probe;
    if (typeof last === "string" && DEVICE_KEY.test(last) && last !== key) {
        if (options.recent) state.previous[flow] = last;
        if (!undoing && state.connected.includes(last)) state.undo = { flow, key, from: last, at: now };
    }
    if (options.recent && !undoing) {
        state.visits[key] = Math.min(10000, (state.visits[key] || 0) + 1);
    }
    state.hold = { flow, key, order, at: now };
    return (undoing ? "已恢复 · " : "已切换 · ") + name;
}

function receiptFeedback(click, pending, before, fresh, state, now, options) {
    const receipt = click.lastWrite;
    const target = pending?.body;
    const fail = { text: failedAction(receipt, target?.op), color: AMBER };
    if (!fresh || receipt.error || receipt.status !== 200 || pending?.id !== click.id ||
        !validAudioCommand(target) || target.flow !== state.flow) return fail;
    const current = fresh.devices.find(device => device.flow === target.flow && device.selected && device.key === target.key);
    if (!current) return fail;
    if (!target.op) return { text: switchFeedback(state, before, current, pending, now, options), color: MINT };
    if (target.op === "volume" && current.volume === target.value) return { text: "音量已调至 " + current.volume + "%", color: MINT };
    if (target.op === "mute" && current.muted === target.value) {
        delete state.probe;
        return { text: current.muted ? "已静音" : "已取消静音", color: current.muted ? AMBER : MINT };
    }
    if (target.op === "meter" && audioPercent(fresh.peak)) {
        state.probe = { flow: "input", key: current.key, peak: fresh.peak, at: now };
        if (fresh.peak) return { text: "检测到信号 · 系统峰值 " + fresh.peak + "%", color: MINT };
        const hint = current.muted ? "已静音 · 开麦后再测" : "无信号 · 用录音应用启用麦克风再测";
        return { text: hint, color: AMBER };
    }
    return fail;
}

function renderAudio(input, click) {
    const now = Number.isSafeInteger(input.now) ? input.now : Date.now();
    const state = restoreState(input.storage, now);
    const aliases = decode(input.settings?.aliases);
    const enabled = key => input.settings?.[key] !== "false" && input.settings?.[key] !== false;
    const options = { aliases: Array.isArray(aliases) ? aliases.slice(0, 20) : [], recent: enabled("recent"),
        levels: enabled("levels"), reorder: input.supportsCanvasReorder === true };
    if (!options.recent) {
        state.previous = {};
        state.visits = {};
    }
    const source = input.source;
    const before = source?.status === "ready" ? readStatus(source.text, now) : null;
    const fresh = readStatus(click?.lastWrite?.body, now);
    const status = fresh || before;
    if (!status) {
        state.missing = true;
        delete state.confirm;
        return { canvas: disconnected(source), storage: state };
    }
    const change = syncDevices(state, status.devices);
    const feedback = click?.lastWrite != null ? receiptFeedback(click, input.storage?.pending, before, fresh, state, now, options) :
        performClick(click, status, state, options, now);
    if (!feedback.text && change) feedback.text = change;
    if (!feedback.text && state.confirm) feedback.text = "再次点按确认开麦";
    const result = { canvas: audioCanvas(status, state, options, feedback), storage: state,
        pinned: pinnedDevice(status, options, input) };
    if (feedback.request) result.request = feedback.request;
    else {
        const notice = batteryNotice(state, status.battery, now, enabled("low_battery"));
        if (notice) result.notice = notice;
    }
    return result;
}

function refresh(input) {
    return renderAudio(input, null);
}

function action(input) {
    return renderAudio(input, input.action);
}

function endpointBus() {
    const { dlopen } = require("bun:ffi");
    const { symbols: devices } = dlopen("cfgmgr32.dll", {
        CM_Locate_DevNodeW: { args: ["ptr", "ptr", "u32"], returns: "u32" },
        CM_Get_Parent: { args: ["ptr", "u32", "u32"], returns: "u32" },
        CM_Get_Device_IDW: { args: ["u32", "ptr", "u32", "u32"], returns: "u32" }
    });
    return id => {
        const node = new Uint32Array(1);
        const endpoint = Buffer.from("SWD\\MMDEVAPI\\" + id + "\0", "utf16le");
        if (devices.CM_Locate_DevNodeW(node, endpoint, 0)) return "";
        const name = Buffer.alloc(512);
        for (let depth = 0; depth < 6; depth++) {
            if (devices.CM_Get_Parent(node, node[0], 0) || devices.CM_Get_Device_IDW(node[0], name, name.length / 2, 0)) break;
            const [enumerator, device] = name.toString("utf16le").split("\\", 2);
            if (enumerator.startsWith("BTH")) return "bluetooth";
            if (enumerator === "USB") {
                if (/^VID_36F9&PID_F001(?:&|$)/i.test(device)) return "t10-24g";
                if (/^VID_36F9&PID_F010(?:&|$)/i.test(device)) return "t10-cable";
                return "usb";
            }
            if (enumerator === "HDAUDIO" || enumerator === "PCI") break;
        }
        return "";
    };
}

function windowsAudio() {
    if (process.platform !== "win32" || process.arch !== "x64") throw new Error("音频桥接需要 Windows x64");
    const { read, ptr, dlopen, linkSymbols } = require("bun:ffi");
    const { createHash } = require("node:crypto");
    const { symbols: ole } = dlopen("ole32.dll", {
        CoInitializeEx: { args: ["ptr", "u32"], returns: "i32" },
        CoUninitialize: { args: [], returns: "void" },
        CoCreateInstance: { args: ["ptr", "ptr", "u32", "ptr", "ptr"], returns: "i32" },
        CoTaskMemFree: { args: ["ptr"], returns: "void" },
        PropVariantClear: { args: ["ptr"], returns: "i32" }
    });
    const slots = {
        release: 2, enumAudioEndpoints: 3, getDefaultAudioEndpoint: 4, getCount: 3,
        item: 4, activate: 3, setVolumeScalar: 7, volumeScalar: 9, setMute: 14, mute: 15, peak: 3,
        openPropertyStore: 4, getId: 5, getValue: 5, setDefaultEndpoint: 13
    };
    const CLASS_ENUMERATOR = guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
    const IID_ENUMERATOR = guid("A95664D2-9614-4F35-A746-DE8DB63617E6");
    const IID_VOLUME = guid("5CDF2C82-841E-4546-9722-0CF74078229A");
    const IID_METER = guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
    const CLASS_POLICY = guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9");
    const IID_POLICY = guid("F8679F50-850A-41CF-9C72-430F290290C8");
    const FRIENDLY_NAME = Buffer.concat([guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), Buffer.from([14, 0, 0, 0])]);
    const NO_ENDPOINT = 0x80070490;
    const DIFFERENT_APARTMENT = 0x80010106;
    const ACTIVE = 1;
    const CONSOLE = 0;
    const CLSCTX_ALL = 23;
    const methods = new Map();
    const getBus = endpointBus();

    function guid(value) {
        const data = Buffer.from(value.replace(/-/g, ""), "hex");
        data.subarray(0, 4).reverse();
        data.subarray(4, 6).reverse();
        data.subarray(6, 8).reverse();
        return data;
    }

    function check(code) {
        if (code >= 0) return;
        const error = new Error("Windows 音频错误 0x" + (code >>> 0).toString(16));
        error.hresult = code >>> 0;
        throw error;
    }

    function invoke(object, slot, signature, ...args) {
        const address = read.ptr(read.ptr(object), slot * 8);
        const key = address + ":" + signature.join(",");
        if (!methods.has(key)) {
            const method = { ptr: address, args: ["ptr", ...signature], returns: "i32" };
            methods.set(key, linkSymbols({ invokeCOM: method }));
        }
        return methods.get(key).symbols.invokeCOM(object, ...args);
    }

    function withObject(create, run) {
        const out = Buffer.alloc(8);
        check(create(out));
        const object = read.ptr(ptr(out));
        if (!object) throw new Error("音频接口不可用");
        try {
            return run(object);
        } finally {
            invoke(object, slots.release, []);
        }
    }

    function withInstance(classId, interfaceId, run) {
        return withObject(out => ole.CoCreateInstance(classId, null, 1, interfaceId, out), run);
    }

    function wideString(address) {
        if (!address) return "";
        let value = "";
        for (let index = 0; index < 2048; index++) {
            const unit = read.u16(address, index * 2);
            if (!unit) return value;
            value += String.fromCharCode(unit);
        }
        throw new Error("音频设备字符串过长");
    }

    function endpointId(endpoint) {
        const out = Buffer.alloc(8);
        check(invoke(endpoint, slots.getId, ["ptr"], out));
        const address = read.ptr(ptr(out));
        try {
            return wideString(address);
        } finally {
            ole.CoTaskMemFree(address);
        }
    }

    function friendlyName(endpoint) {
        return withObject(out => invoke(endpoint, slots.openPropertyStore, ["u32", "ptr"], 0, out), properties => {
            const variant = Buffer.alloc(24);
            check(invoke(properties, slots.getValue, ["ptr", "ptr"], FRIENDLY_NAME, variant));
            try {
                return variant.readUInt16LE() === 31 ? wideString(read.ptr(ptr(variant), 8)) : "";
            } finally {
                ole.PropVariantClear(variant);
            }
        });
    }

    function withDefault(enumerator, flow, role, run) {
        if (!FLOWS.includes(flow)) throw new Error("设备方向无效");
        return withObject(out => invoke(enumerator, slots.getDefaultAudioEndpoint,
            ["u32", "u32", "ptr"], FLOWS.indexOf(flow), role, out), run);
    }

    function defaultId(enumerator, flow, role) {
        try {
            return withDefault(enumerator, flow, role, endpointId);
        } catch (error) {
            if (error.hresult === NO_ENDPOINT) return null;
            throw error;
        }
    }

    function endpointKey(flow, id) {
        return createHash("sha256").update(flow + ":" + id).digest("hex").slice(0, 16);
    }

    function withInterface(endpoint, iid, run) {
        return withObject(out => invoke(endpoint, slots.activate,
            ["ptr", "u32", "ptr", "ptr"], iid, CLSCTX_ALL, null, out), run);
    }

    function withSelected(enumerator, flow, key, iid, run) {
        return withDefault(enumerator, flow, CONSOLE, endpoint => {
            const id = endpointId(endpoint);
            if (!id || endpointKey(flow, id) !== key) throw new Error("默认设备已变化");
            return withInterface(endpoint, iid, control => run(control, id));
        });
    }

    function writeLevel(enumerator, flow, key, slot, type, value) {
        return withSelected(enumerator, flow, key, IID_VOLUME, (control, id) => {
            if (defaultId(enumerator, flow, CONSOLE) !== id) throw new Error("默认设备已变化");
            check(invoke(control, slot, [type, "ptr"], value, null));
            return true;
        });
    }

    function meter(enumerator, key) {
        try {
            return withSelected(enumerator, "input", key, IID_METER, control => {
                const peak = Buffer.alloc(4);
                check(invoke(control, slots.peak, ["ptr"], peak));
                const value = peak.readFloatLE();
                return value >= 0 && value <= 1 ? Math.round(value * 100) : null;
            });
        } catch {
            return null;
        }
    }

    function level(endpoint) {
        try {
            return withInterface(endpoint, IID_VOLUME, control => {
                const scalar = Buffer.alloc(4);
                const mute = Buffer.alloc(4);
                check(invoke(control, slots.volumeScalar, ["ptr"], scalar));
                check(invoke(control, slots.mute, ["ptr"], mute));
                return { volume: Math.round(100 * scalar.readFloatLE()), muted: mute.readInt32LE() !== 0 };
            });
        } catch {
            return {};
        }
    }

    function endpoints(enumerator, flow) {
        const current = defaultId(enumerator, flow, CONSOLE);
        const enumerate = out => invoke(enumerator, slots.enumAudioEndpoints, ["u32", "u32", "ptr"], FLOWS.indexOf(flow), ACTIVE, out);
        return withObject(enumerate, collection => {
            const count = Buffer.alloc(4);
            check(invoke(collection, slots.getCount, ["ptr"], count));
            const devices = [];
            for (let index = 0; index < count.readUInt32LE(); index++) {
                const open = out => invoke(collection, slots.item, ["u32", "ptr"], index, out);
                try {
                    withObject(open, endpoint => {
                        const id = endpointId(endpoint);
                        if (!id) return;
                        const key = endpointKey(flow, id);
                        const name = clean(friendlyName(endpoint), 96) || "音频设备 " + (index + 1);
                        devices.push({ id, flow, key, name, bus: getBus(id), selected: id === current, ...level(endpoint) });
                    });
                } catch (error) {
                    if (error.hresult !== NO_ENDPOINT && error.hresult !== 0x88890004) throw error;
                }
            }
            return devices;
        });
    }

    function setDefault(id, role) {
        const device = Buffer.from(id + "\0", "utf16le");
        withInstance(CLASS_POLICY, IID_POLICY, policy => {
            check(invoke(policy, slots.setDefaultEndpoint, ["ptr", "u32"], device, role));
        });
    }

    return function withAudio(run) {
        const init = ole.CoInitializeEx(null, 0);
        if ((init >>> 0) !== DIFFERENT_APARTMENT) check(init);
        try {
            return withInstance(CLASS_ENUMERATOR, IID_ENUMERATOR, enumerator => run({
                list: () => FLOWS.flatMap(flow => endpoints(enumerator, flow)),
                current: (flow, role) => defaultId(enumerator, flow, role),
                setDefault,
                setVolume(flow, key, value) {
                    if (!Number.isInteger(value) || value < 0 || value > 100) throw new Error("音量须为 0 至 100 的整数");
                    return writeLevel(enumerator, flow, key, slots.setVolumeScalar, "f32", value / 100);
                },
                setMute(flow, key, muted) {
                    if (typeof muted !== "boolean") throw new Error("静音状态无效");
                    return writeLevel(enumerator, flow, key, slots.setMute, "i32", Number(muted));
                },
                meter: key => meter(enumerator, key)
            }));
        } finally {
            if (init >= 0) ole.CoUninitialize();
        }
    };
}

function publicSnapshot(devices, sample = null) {
    const snapshot = { controls: true, sample, devices: devices.map(device => ({
        flow: device.flow, key: device.key, name: deviceName(device, sample), selected: device.selected,
        volume: device.volume, muted: device.muted, bus: device.bus || undefined
    })) };
    if (!readSnapshot(snapshot)) throw new Error("设备列表无效");
    return snapshot;
}

function switchDevice(audio, target, snapshotOf = publicSnapshot) {
    const devices = audio.list();
    const snapshot = snapshotOf(devices);
    const device = devices.find(item => item.flow === target.flow && item.key === target.key);
    if (!device) return { status: 409, body: snapshot };
    const roles = [0, 1];
    const current = role => audio.current(device.flow, role);
    const before = roles.map(current);
    if (before.every(id => id === device.id)) return { status: 200, body: snapshot };
    try {
        for (const role of roles) {
            if (current(role) !== device.id) audio.setDefault(device.id, role);
        }
        for (const delay of [0, 60, 140, 250]) {
            if (delay) Bun.sleepSync(delay);
            const after = snapshotOf(audio.list());
            const found = after.devices.find(item => item.key === device.key && item.flow === device.flow);
            if (!found) break;
            if (found.selected && roles.every(role => current(role) === device.id)) return { status: 200, body: after };
        }
    } catch (error) {
        console.error("切换未完成：", error.message);
    }
    for (const role of roles) {
        try {
            if (before[role] && before[role] !== device.id && current(role) === device.id) audio.setDefault(before[role], role);
        } catch (error) {
            console.error("未能还原默认设备：", error.message);
        }
    }
    const restored = snapshotOf(audio.list());
    const present = restored.devices.some(item => item.key === device.key && item.flow === device.flow);
    return { status: present ? 503 : 409, body: restored };
}

function audioPercent(value) {
    return Number.isInteger(value) && value >= 0 && value <= 100;
}

function validAudioCommand(target) {
    if (!target || typeof target !== "object" || Array.isArray(target) || !validTarget(target)) return false;
    const fields = Reflect.ownKeys(target);
    if (!fields.includes("flow") || !fields.includes("key")) return false;
    if (fields.length === 2) return target.op === undefined;
    if (!fields.includes("op")) return false;
    if (target.op === "meter") return fields.length === 3 && target.flow === "input";
    if (fields.length !== 4 || !fields.includes("value")) return false;
    if (target.op === "volume") return audioPercent(target.value);
    return target.op === "mute" && typeof target.value === "boolean";
}

function selectedEndpoint(audio, target) {
    const devices = audio.list();
    const selected = devices.find(device => device.flow === target.flow && device.key === target.key && device.selected === true);
    const current = selected && audio.current(target.flow, 0) === selected.id ? selected : null;
    return { devices, current };
}

function changeLevel(audio, target, snapshotOf) {
    const before = selectedEndpoint(audio, target);
    if (!before.current) return { status: 409, body: snapshotOf(before.devices) };
    const { flow, key, value } = target;
    const volume = target.op === "volume";
    const readable = volume ? audioPercent(before.current.volume) : typeof before.current.muted === "boolean";
    if (!readable) return { status: 503, body: snapshotOf(before.devices) };
    let written;
    try {
        written = volume ? audio.setVolume(flow, key, value) : audio.setMute(flow, key, value);
    } catch {
        written = false;
    }
    const { devices, current } = selectedEndpoint(audio, target);
    const body = snapshotOf(devices);
    if (!current || current.id !== before.current.id) return { status: 409, body };
    const observed = volume ? current.volume : current.muted;
    return { status: written === true && observed === value ? 200 : 503, body };
}

async function measureInput(withAudio, target, snapshotOf) {
    const before = withAudio(audio => selectedEndpoint(audio, target));
    if (!before.current) return { status: 409, body: snapshotOf(before.devices) };
    let peak = null;
    for (let sample = 0; sample < 20; sample++) {
        if (sample) await Bun.sleep(40);
        const value = withAudio(audio => audio.meter(target.key));
        if (audioPercent(value)) peak = Math.max(peak ?? 0, value);
    }
    const { devices, current } = withAudio(audio => selectedEndpoint(audio, target));
    const body = snapshotOf(devices);
    if (!current || current.id !== before.current.id) return { status: 409, body };
    return peak === null ? { status: 503, body } : { status: 200, body: { ...body, peak } };
}

async function audioCommand(withAudio, target, snapshotOf, scenes) {
    if (!validAudioCommand(target)) return { status: 400, body: { error: "invalid_device" } };
    try {
        if (target.op === "meter") return await measureInput(withAudio, target, snapshotOf);
        if (target.op) return withAudio(audio => changeLevel(audio, target, snapshotOf));
        const result = withAudio(audio => switchDevice(audio, target, snapshotOf));
        if (result.status === 200) scenes?.manual(target.flow);
        return result;
    } catch {
        return { status: 503, body: { error: "audio_unavailable" } };
    }
}

const T10_MAX_AGE = 45000;

function parseT10Reports(log, now) {
    let pending;
    let accepted;
    for (const line of log.split(/\r?\n/)) {
        if (!line.includes("[HidStatusTiming]")) continue;
        const record = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d{3}) .*\[HidStatusTiming\] query=(\d+) (.*)$/.exec(line);
        if (!record) continue;
        const [, day, clock, sequence, fields] = record;
        if (fields.startsWith("frameKind=")) {
            const frame = /^frameKind=status01 result=64 bytes=55 10 01 (0b 01|08 00) [a-f\d]{2} [a-f\d]{2} ([a-f\d]{2})(?: [a-f\d]{2}){7}$/i.exec(fields);
            pending = frame ? { sequence, online: frame[1].toLowerCase() === "0b 01", percent: parseInt(frame[2], 16), time: Date.parse(day + "T" + clock) } : null;
        } else if (fields.startsWith("stage=query-end")) {
            const valid = /^stage=query-end result=64 frameRejected=false(?: |$)/.test(fields);
            accepted = valid && pending?.sequence === sequence ? pending : null;
            pending = null;
        }
    }
    if (!accepted || !audioPercent(accepted.percent) || !Number.isFinite(accepted.time)) return null;
    const age = now - accepted.time;
    if (age < 0 || age > T10_MAX_AGE) return null;
    if (!accepted.online && accepted.percent !== 0) return null;
    return { online: accepted.online, percent: accepted.percent, measuredAtUtc: new Date(accepted.time).toISOString() };
}

function reportTail(file, limit = 32768) {
    const fs = require("node:fs");
    let descriptor;
    try {
        descriptor = fs.openSync(file, "r");
        const info = fs.fstatSync(descriptor);
        if (!info.isFile()) return "";
        const buffer = Buffer.alloc(Math.min(limit, info.size));
        const size = fs.readSync(descriptor, buffer, 0, buffer.length, info.size - buffer.length);
        return buffer.toString("utf8", 0, size);
    } catch {
        return "";
    } finally {
        if (descriptor !== undefined) fs.closeSync(descriptor);
    }
}


function t10Gate(log) {
    const last = log.lastIndexOf("[FeatureGate] model=");
    if (last < 0) return null;
    const fields = log.slice(last, last + 512).split(/\r?\n/, 1)[0].toLowerCase().split(/\s+/);
    if (!["model=t10_wireless", "mode=36f9:f001", "selected=true", "hid=true"].every(field => fields.includes(field))) return null;
    if (fields.includes("connected=true")) return true;
    return fields.includes("connected=false") ? false : null;
}

function t10Reading(report, gate) {
    if (!report || gate !== report.online) return { sample: null, online: null };
    if (!report.online) return { sample: null, online: false };
    return { sample: { percent: report.percent, measuredAtUtc: report.measuredAtUtc }, online: true };
}

function readT10State(devices) {
    const receivers = devices.filter(device => device.flow === "output" && device.bus === "t10-24g");
    const unknown = { sample: null, online: null };
    if (receivers.length !== 1) return unknown;
    const path = require("node:path");
    const root = process.env["ProgramFiles(x86)"];
    if (!root) return unknown;
    const now = Date.now();
    const day = time => {
        const date = new Date(time);
        const two = value => String(value).padStart(2, "0");
        return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");
    };
    const logs = path.join(root, "XIBERIA HUB", "logs");
    const read = date => reportTail(path.join(logs, "hid-worker",
        "XIBERIA HUB HID Worker_release_" + date + ".log"));
    const today = day(now);
    const earlier = day(now - T10_MAX_AGE);
    const reports = (today === earlier ? "" : read(earlier) + "\n") + read(today);
    const report = parseT10Reports(reports, now);
    if (!report) return unknown;
    function gateLog(date) {
        const file = path.join(logs, "XIBERIA HUB_release_" + date + ".log");
        const recent = reportTail(file, 65536);
        return recent.includes("[FeatureGate] model=") || !recent ? recent : reportTail(file, 2097152);
    }
    const current = gateLog(today);
    const latest = current.includes("[FeatureGate] model=") ? current : gateLog(day(now - 86400000));
    return t10Reading(report, t10Gate(latest));
}

function deviceName(device, sample) {
    const role = device.flow === "output" ? "耳机" : "麦克风";
    if (device.bus === "t10-24g") {
        const power = sample ? " · 电量约 " + sample.percent + "%" : "";
        return "T10 无线 (2.4G " + role + power + ")";
    }
    if (device.bus === "t10-cable") return "T10 有线 (USB " + role + ")";
    return device.name;
}

function windowsHost() {
    const { dlopen, read, ptr } = require("bun:ffi");
    const path = require("node:path");
    const { symbols: network } = dlopen("iphlpapi.dll", {
        GetExtendedTcpTable: { args: ["ptr", "ptr", "i32", "u32", "u32", "u32"], returns: "u32" }
    });
    const { symbols: kernel } = dlopen("kernel32.dll", {
        OpenProcess: { args: ["u32", "i32", "u32"], returns: "ptr" },
        CloseHandle: { args: ["ptr"], returns: "i32" },
        QueryFullProcessImageNameW: { args: ["ptr", "u32", "ptr", "ptr"], returns: "i32" }
    });
    const { symbols: identity } = dlopen("advapi32.dll", {
        RegGetValueW: { args: ["i64", "ptr", "ptr", "u32", "ptr", "ptr", "ptr"], returns: "i32" },
        OpenProcessToken: { args: ["ptr", "u32", "ptr"], returns: "i32" },
        GetTokenInformation: { args: ["ptr", "u32", "ptr", "u32", "ptr"], returns: "i32" },
        EqualSid: { args: ["ptr", "ptr"], returns: "i32" }
    });
    const wide = text => Buffer.from(text + "\0", "utf16le");
    const currentUser = -2147483647n;
    const machine = -2147483646n;
    const programs = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Daozai";
    const maxPath = 32768;
    const installed = new Set();
    for (const root of [currentUser, machine]) {
        const buffer = Buffer.alloc(maxPath * 2);
        const length = new Uint32Array([buffer.length]);
        if (identity.RegGetValueW(root, wide(programs), wide("InstallLocation"), 2, null, buffer, length)) continue;
        const directory = buffer.toString("utf16le", 0, length[0] - 2);
        if (/^[a-z]:\\/i.test(directory)) installed.add(path.join(directory, "daozai.exe").toLowerCase());
    }
    if (!installed.size) throw new Error("未找到岛仔安装记录。请用 Windows 安装版岛仔，再启动音频桥接。");

    function owner(clientPort, serverPort) {
        const ipv4 = 2;
        const ownerConnections = 4;
        const established = 5;
        const loopback = 0x7f000001;
        const rowSize = 24;
        const bytes = new Uint32Array([16384]);
        for (let attempt = 0; attempt < 3 && bytes[0] <= 4194304; attempt++) {
            const table = Buffer.alloc(bytes[0]);
            const result = network.GetExtendedTcpTable(table, bytes, 0, ipv4, ownerConnections, 0);
            if (result === 122) continue;
            if (result !== 0) return null;
            const count = table.readUInt32LE(0);
            if (4 + count * rowSize > table.length) return null;
            for (let offset = 4; offset < 4 + count * rowSize; offset += rowSize) {
                if (table.readUInt32LE(offset) === established && table.readUInt32BE(offset + 4) === loopback &&
                    table.readUInt16BE(offset + 8) === clientPort && table.readUInt32BE(offset + 12) === loopback &&
                    table.readUInt16BE(offset + 16) === serverPort) return table.readUInt32LE(offset + 20);
            }
            break;
        }
        return null;
    }

    function caller(pid) {
        const queryProcess = 0x1000;
        const handle = kernel.OpenProcess(queryProcess, 0, pid);
        if (!handle) return null;
        try {
            const image = Buffer.alloc(maxPath * 2);
            const length = new Uint32Array([maxPath]);
            if (!kernel.QueryFullProcessImageNameW(handle, 0, image, length)) return null;
            const filename = image.toString("utf16le", 0, length[0] * 2).toLowerCase();
            if (pid !== process.pid && !installed.has(filename)) return null;
            const queryToken = 8;
            const result = Buffer.alloc(8);
            if (!identity.OpenProcessToken(handle, queryToken, result)) return null;
            const token = read.ptr(ptr(result));
            try {
                const user = Buffer.alloc(128);
                const stats = Buffer.alloc(128);
                const size = new Uint32Array(1);
                const tokenUser = 1;
                const tokenStats = 10;
                if (!identity.GetTokenInformation(token, tokenUser, user, user.length, size) ||
                    !identity.GetTokenInformation(token, tokenStats, stats, stats.length, size)) return null;
                return { user, login: stats.readBigUInt64LE(8) };
            } finally {
                kernel.CloseHandle(token);
            }
        } finally {
            kernel.CloseHandle(handle);
        }
    }

    const local = caller(process.pid);
    if (!local) throw new Error("无法核对当前 Windows 登录会话。");
    const sid = account => read.ptr(ptr(account.user));
    function sameHost(pid) {
        if (!pid || pid === process.pid) return false;
        const remote = caller(pid);
        return !!remote && remote.login === local.login && !!identity.EqualSid(sid(local), sid(remote));
    }
    return {
        accepts(peer, port) {
            if (peer?.address !== "127.0.0.1" || !Number.isInteger(peer.port)) return false;
            const pid = owner(peer.port, port);
            return sameHost(pid) && owner(peer.port, port) === pid;
        }
    };
}

const LEGACY_PAIRING = { service: "Winkair.local.audio-switch", name: "bridge-v1" };
const CONTROL = { service: LEGACY_PAIRING.service, name: "control-v1" };

function matches(value, expected) {
    const provided = Buffer.from(value);
    const required = Buffer.from(expected);
    return provided.length === required.length && require("node:crypto").timingSafeEqual(provided, required);
}

function signature(key, message) {
    return require("node:crypto").createHmac("sha256", key).update(message).digest("hex");
}

function deltaForceSensor() {
    const { dlopen, read, ptr } = require("bun:ffi");
    const kernel = dlopen("kernel32.dll", {
        ProcessIdToSessionId: { args: ["u32", "ptr"], returns: "i32" },
        lstrcmpiW: { args: ["ptr", "ptr"], returns: "i32" }
    });
    const desktop = dlopen("wtsapi32.dll", {
        WTSEnumerateProcessesExW: { args: ["ptr", "ptr", "u32", "ptr", "ptr"], returns: "i32" },
        WTSFreeMemoryExW: { args: ["u32", "ptr", "u32"], returns: "i32" }
    });
    const game = Buffer.from("DeltaForceClient-Win64-Shipping.exe\0", "utf16le");
    const session = new Uint32Array(1);
    const recordSize = 24;
    const nameOffset = 8;
    function running() {
        if (!kernel.symbols.ProcessIdToSessionId(process.pid, session)) return null;
        const level = new Uint32Array(1);
        const count = new Uint32Array(1);
        const result = Buffer.alloc(8);
        if (!desktop.symbols.WTSEnumerateProcessesExW(null, level, session[0], result, count)) return null;
        const rows = read.ptr(ptr(result));
        if (!rows) return null;
        try {
            for (let index = 0; index < count[0]; index++) {
                const name = read.ptr(rows, index * recordSize + nameOffset);
                if (name && kernel.symbols.lstrcmpiW(name, game) === 0) return true;
            }
            return false;
        } finally {
            desktop.symbols.WTSFreeMemoryExW(0, rows, count[0]);
        }
    }
    return { running, close() { desktop.close(); kernel.close(); } };
}

function makeAudioScenes(withAudio, options = {}, isGaming, wirelessState) {
    const routes = FLOWS.filter(flow => typeof options[flow] === "string" && DEVICE_KEY.test(options[flow]))
        .map(flow => ({ flow, preferred: options[flow], last: "", original: "", armed: false, loss: null, skipEntry: false }));
    const game = options.game === true && routes.length > 0;
    const reconnect = options.reconnect === true && routes.length > 0;
    const fallback = typeof options.fallback === "string" && DEVICE_KEY.test(options.fallback) ? options.fallback : "";
    let sensor;
    let stopped = false;
    let playing = false;
    let observed = false;
    let skippedWireless = false;
    let message = "";
    let expires = 0;

    function report(text) {
        message = text;
        expires = Date.now() + 12000;
    }

    function manual(flow) {
        const route = routes.find(item => item.flow === flow);
        if (route) Object.assign(route, { last: "", original: "", armed: false, loss: null, skipEntry: !playing && observed });
    }

    function detectGame() {
        try {
            if (isGaming) return isGaming();
            sensor ??= deltaForceSensor();
            return sensor.running();
        } catch {
            return null;
        }
    }

    function gameState() {
        const running = game && detectGame();
        if (typeof running !== "boolean") {
            observed = playing;
            report("游戏状态暂不可用");
            return playing;
        }
        const stable = running === observed ? running : playing;
        observed = running;
        return stable;
    }

    function readWireless(devices) {
        if (!wirelessState || !devices.some(device => device.bus === "t10-24g")) return true;
        try {
            const connected = wirelessState(devices);
            return typeof connected === "boolean" ? connected : null;
        } catch {
            return null;
        }
    }

    function update(audio, devices, route, activeGame, wireless) {
        const { flow, preferred } = route;
        const find = key => devices.find(item => item.flow === flow && item.key === key);
        const available = device => device?.bus === "t10-24g" ? wireless : !!device;
        const current = devices.find(item => item.flow === flow && item.selected);
        const selected = current?.key || "";
        const targetDevice = find(preferred);
        const connected = available(targetDevice);
        const lost = reconnect && route.armed && connected === false && (!targetDevice || selected === preferred);
        if (lost) route.loss = { guard: selected, pending: "", attempted: "" };
        const expected = route.loss ? route.loss.guard : route.last;
        if (route.loss && selected === preferred && connected) route.loss = null;
        else if (expected && expected !== selected && (selected || !route.loss)) manual(flow);
        route.last = selected;
        route.armed = selected === preferred && (connected ?? route.armed);

        function move(key, text) {
            const target = find(key);
            if (!current || !target || selected === key) return false;
            if (available(target) === null || available(current) === null) {
                skippedWireless = true;
                return false;
            }
            if (!available(target)) return false;
            if (flow === "input" && (!available(current) || current.muted !== false) && target.muted !== true) {
                report("已保留麦克风静音保护");
                return false;
            }
            if (audio.current(flow, 0) !== current.id || audio.current(flow, 1) !== current.id) {
                report("默认设备已变更，跳过联动");
                return false;
            }
            if (switchDevice(audio, { flow, key }).status !== 200) {
                report("自动切换未成功，请手动选择");
                return false;
            }
            route.last = key;
            route.armed = key === preferred;
            report(text);
            return true;
        }

        if (!activeGame && playing && route.original) {
            const previous = route.original;
            manual(flow);
            route.last = selected;
            move(previous, "游戏结束，已恢复原设备");
            return;
        }
        if (activeGame && !playing && !route.skipEntry && move(preferred, "已切换游戏设备")) {
            route.original = selected;
            route.loss = null;
            return;
        }
        const loss = route.loss;
        if (!loss) return;
        if (!current || connected === null || available(current) === null) {
            loss.pending = "";
            return;
        }
        loss.guard = selected;
        const next = connected ? preferred : flow === "output" ? fallback : "";
        if (!next || !available(find(next)) || next === selected) {
            loss.pending = "";
            return;
        }
        if (loss.pending !== next) {
            loss.pending = next;
            return;
        }
        if (loss.attempted === next) return;
        loss.attempted = next;
        if (move(next, connected ? "已恢复重连设备" : "已切换备用输出")) {
            if (connected) route.loss = null;
            else loss.guard = next;
        }
    }

    function tick() {
        if (stopped || (!game && !reconnect)) return;
        try {
            const activeGame = gameState();
            if (!activeGame && !playing) {
                for (const route of routes) {
                    route.skipEntry = false;
                    if (!reconnect) route.last = "";
                }
                if (!observed && !reconnect) return;
            }
            withAudio(audio => {
                const devices = audio.list();
                const wireless = readWireless(devices);
                skippedWireless = false;
                for (const route of routes) {
                    try {
                        update(audio, devices, route, activeGame, wireless);
                    } catch {
                        manual(route.flow);
                        report("音频联动暂不可用");
                    }
                }
                if (skippedWireless) report("无线状态未知，未自动切换");
            });
            playing = activeGame;
        } catch {
            observed = playing;
            report("音频联动暂不可用");
        }
    }

    function stop() {
        if (stopped) return;
        stopped = true;
        sensor?.close();
    }

    function state() {
        return { game, reconnect, playing, message: Date.now() < expires ? message : "" };
    }

    return { tick, manual, state, stop };
}

function serveAudio(withAudio, access, port = 39786) {
    const host = "127.0.0.1:" + port;
    const options = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    const { controlKey, token, client } = access;
    const snapshotOf = devices => {
        const reading = access.wireless(devices);
        return { ...publicSnapshot(devices, reading.sample), t10Online: reading.online, scenes: access.scenes?.state() };
    };
    let busy = false;
    let contact = { version: BRIDGE_VERSION, script: access.script, state: "waiting", at: 0, wirelessAt: 0 };

    function report(state) {
        contact = { ...contact, state, at: Date.now() };
    }

    function reply(status, body) {
        return Response.json(body, { status, headers: options });
    }

    function control(request, server) {
        const command = request.headers.get("x-audio-command");
        const nonce = request.headers.get("x-audio-nonce");
        const proof = request.headers.get("x-audio-proof") || "";
        if (!controlKey || !["status", "stop"].includes(command) || !nonce || !/^[a-f0-9]{32}$/.test(nonce) ||
            !matches(proof, signature(controlKey, command + nonce))) return reply(403, { error: "denied" });
        const info = JSON.stringify(contact);
        const response = reply(200, { info, proof: signature(controlKey, nonce + info) });
        if (command === "stop") {
            access.onStop?.();
            server.stop();
        }
        return response;
    }

    const server = Bun.serve({
        hostname: "127.0.0.1", port, development: false, maxRequestBodySize: 8192, idleTimeout: 5,
        async fetch(request, server) {
            const headers = request.headers;
            if (headers.get("host") !== host || headers.has("origin") || headers.has("sec-fetch-site")) {
                return reply(403, { error: "local_only" });
            }
            const address = new URL(request.url);
            if (address.search) return reply(400, { error: "invalid_query" });
            if (request.method === "POST" && address.pathname === "/control") return control(request, server);
            const read = request.method === "GET" && address.pathname === STATUS_PATH;
            const write = request.method === "POST" && address.pathname === SWITCH_SOURCE.path;
            const wireless = request.method === "GET" && address.pathname === "/t10-battery";
            if (!read && !write && !wireless) return reply(404, { error: "not_found" });
            const peer = server.requestIP(request);
            if (!client.accepts(peer, port)) return reply(403, { error: "daozai_required" });
            const auth = headers.get("authorization");
            if (auth !== null && (wireless || !token || !matches(auth, "Bearer " + token))) {
                return reply(403, { error: "invalid_authorization" });
            }
            if (wireless) {
                const sample = withAudio(audio => access.wireless(audio.list()).sample);
                contact.wirelessAt = Date.now();
                return reply(200, { sample });
            }
            if (read) {
                const snapshot = withAudio(audio => snapshotOf(audio.list()));
                report("ready");
                return reply(200, snapshot);
            }
            const type = headers.get("content-type") || "";
            if (type.split(";")[0].trim().toLowerCase() !== "application/json") return reply(415, { error: "json_required" });
            const target = decode(await request.text());
            if (!validAudioCommand(target)) return reply(400, { error: "invalid_device" });
            if (!client.accepts(peer, port)) return reply(403, { error: "daozai_required" });
            if (busy) return reply(429, { error: "busy" });
            busy = true;
            try {
                const result = await audioCommand(withAudio, target, snapshotOf, access.scenes);
                const event = target.op === "meter" ? "measured" : target.op ? "changed" : "switched";
                report(result.status === 200 ? event : "retry");
                return reply(result.status, result.body);
            } finally {
                busy = false;
            }
        },
        error() {
            report("unavailable");
            return reply(503, { error: "audio_unavailable" });
        }
    });
    return server;
}

async function manageBridge(command) {
    const key = await Bun.secrets.get(CONTROL);
    if (!key) return null;
    const nonce = require("node:crypto").randomBytes(16).toString("hex");
    const headers = { "X-Audio-Command": command, "X-Audio-Nonce": nonce,
        "X-Audio-Proof": signature(key, command + nonce) };
    try {
        const response = await fetch("http://" + BRIDGE_HOST + "/control", {
            method: "POST", headers, redirect: "error", keepalive: false, proxy: null, signal: AbortSignal.timeout(1200)
        });
        if (!response.ok) return null;
        const result = await response.json();
        if (typeof result.info === "string" && typeof result.proof === "string" &&
            matches(result.proof, signature(key, nonce + result.info))) return JSON.parse(result.info);
    } catch {
        return null;
    }
    return null;
}

function launchBridge(script = require("node:path").resolve(process.argv[1])) {
    return require("node:child_process").spawn(process.execPath, ["--no-env-file", "--no-install", script, "--bridge"], {
        detached: true, windowsHide: true, stdio: "ignore"
    });
}

async function startBackground(script) {
    let child;
    for (const delay of [100, 200, 400, 800, 1600, 3200, 6000, 12000]) {
        try {
            const contact = await manageBridge("status");
            if (contact) return contact;
            if (!child || child.exitCode !== null || child.signalCode != null) {
                child = launchBridge(script);
                child.once("error", () => { child = null; });
                child.unref();
            }
        } catch (error) {
            if (error.code === "ENOENT") throw error;
        }
        await Bun.sleep(delay);
    }
    const ready = await manageBridge("status");
    if (ready) return ready;
    throw new Error("音频桥接未就绪。请运行 bun main.js --bridge 检查端口和启动环境。");
}

function describeContact(contact) {
    if (!contact) return "桥接未运行或版本不匹配。请运行 bun main.js --start。";
    const messages = {
        waiting: "等待岛仔自动读取音频设备。",
        ready: "岛仔已读取音频设备。",
        paired: "旧版桥接运行中。",
        switched: "切换请求已通过 Windows 回读确认。",
        changed: "系统音量或静音已回读确认。",
        measured: "已读取系统麦克风峰值。",
        retry: "操作未完成。请检查设备连接并刷新。",
        unavailable: "无法读取音频设备。请运行 bun main.js --check。"
    };
    const when = contact.at ? "最近请求 " + new Date(contact.at).toLocaleTimeString() + " · " : "";
    const wireless = contact.wirelessAt ? " · 电量页读取 " + new Date(contact.wirelessAt).toLocaleTimeString() : "";
    const version = contact.version ? " v" + contact.version : "（旧版）";
    return "桥接运行中" + version + " · " + when + (messages[contact.state] || "等待音频状态更新。") + wireless;
}

function matchesSettingTypes(fields, expected) {
    if (!Array.isArray(fields)) return false;
    const types = new Map(fields.map(field => [field.key, field.type]));
    return types.size === fields.length && Object.entries(expected).every(([key, type]) => types.get(key) === type);
}

function checkCompatibleUpdate(manifest) {
    if (manifest?.id !== "local.audio-switch" || manifest.runtime !== "js" || manifest.owner !== "status" ||
        manifest.entry !== "main.js" || manifest.api !== 1 || manifest.dataVersion !== 1) {
        throw new Error("插件身份、入口或数据版本不兼容，已停止更新检查。");
    }
    const permissions = manifest.permissions;
    const targets = manifest.writeSources;
    if (permissions?.["source.read"] !== "loopback" || permissions["source.write"] !== "loopback" ||
        Object.keys(permissions).length !== 2 || manifest.network != null || manifest.loopbackBearer !== false ||
        manifest.loopbackDefaultUrl !== STATUS_URL || !Array.isArray(targets) || targets.length !== 1 ||
        targets[0]?.key !== SWITCH_SOURCE.key || targets[0].path !== SWITCH_SOURCE.path) {
        throw new Error("本机授权范围或地址变化，不能沿用原授权更新。");
    }
    if (!matchesSettingTypes(manifest.settings, { aliases: "list", levels: "switch", recent: "switch" }) ||
        !matchesSettingTypes(manifest.settings.find(field => field.key === "aliases").item, { match: "text", name: "text" })) {
        throw new Error("已有设置不兼容，无法保留设备别名或显示偏好。");
    }
}

async function audioPanel(api) {
    if (process.platform !== "win32" || process.arch !== "x64") throw new Error("音频面板需要 Windows x64");
    const { dlopen, ptr } = require("bun:ffi");
    const kernel = dlopen("kernel32.dll", {
        CreateActCtxW: { args: ["ptr"], returns: "ptr" },
        ActivateActCtx: { args: ["ptr", "ptr"], returns: "i32" },
        DeactivateActCtx: { args: ["u32", "u64"], returns: "i32" },
        ReleaseActCtx: { args: ["ptr"], returns: "void" }
    });
    const windows = kernel.symbols;
    const shell = process.env.SystemRoot + "/System32/shell32.dll";
    const manifest = Buffer.alloc(56 + Buffer.byteLength(shell, "utf16le") + 2);
    manifest.writeUInt32LE(56, 0);
    manifest.writeUInt32LE(8, 4);
    manifest.writeBigUInt64LE(BigInt(ptr(manifest, 56)), 8);
    manifest.writeUInt32LE(124, 32);
    manifest.write(shell, 56, "utf16le");
    const context = windows.CreateActCtxW(manifest);
    if (!Number.isSafeInteger(context) || context < 1) {
        kernel.close();
        throw new Error("Windows 公共控件不可用");
    }

    function dialog(title, body, choices, close = false) {
        const configSize = 160;
        const buttonSize = 12;
        const firstId = 100;
        const labels = Object.values(choices);
        const values = ["岛仔 · 音频桥接", title, body, ...labels];
        let offset = configSize + buttonSize * labels.length;
        const bytes = values.reduce((total, value) => total + Buffer.byteLength(value, "utf16le") + 2, offset);
        const config = Buffer.alloc(bytes);
        const point = (field, target) => config.writeBigUInt64LE(BigInt(ptr(config, target)), field);
        config.writeUInt32LE(configSize, 0);
        config.writeUInt32LE(0x18, 20);
        config.writeUInt32LE(close ? 32 : 8, 24);
        config.writeUInt32LE(labels.length, 60);
        point(64, configSize);
        config.writeUInt32LE(close ? 8 : 2, 72);
        values.forEach((value, index) => {
            const button = configSize + (index - 3) * buttonSize;
            if (index >= 3) config.writeUInt32LE(firstId + index - 3, button);
            point(index < 3 ? [28, 44, 52][index] : button + 4, offset);
            offset += config.write(value, offset, "utf16le") + 2;
        });
        const cookie = Buffer.alloc(8);
        if (!windows.ActivateActCtx(context, cookie)) throw new Error("无法启用 Windows 对话框");
        let controls;
        try {
            controls = dlopen("comctl32.dll", { TaskDialogIndirect: { args: ["ptr", "ptr", "ptr", "ptr"], returns: "i32" } });
            const picked = new Int32Array(1);
            const code = controls.symbols.TaskDialogIndirect(config, picked, null, null);
            if (code < 0) throw new Error("打开音频面板失败：0x" + (code >>> 0).toString(16));
            return Object.keys(choices)[picked[0] - firstId];
        } finally {
            controls?.close();
            windows.DeactivateActCtx(0, cookie.readBigUInt64LE());
        }
    }

    const label = device => device.name.replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 60).replace(/&/g, "&&");
    const toggle = enabled => enabled ? "开启" : "关闭";
    const fields = { output: "首选输出", input: "首选麦克风", fallback: "断线备用输出" };
    function choose(field, devices, draft) {
        const input = field === "input";
        const pool = devices.filter(device => device.flow === (input ? "input" : "output") &&
            (field !== "fallback" || device.key !== draft.output));
        const pages = Math.ceil(pool.length / 4);
        let page = 0;
        for (;;) {
            const choices = { none: field === "fallback" ? "交给 Windows 处理" : "不自动切换" };
            for (const device of pool.slice(page * 4, page * 4 + 4)) {
                const mark = device.key === draft[field] ? "已选 · " : device.selected ? "默认 · " : "";
                choices["id_" + device.key] = mark + label(device);
            }
            if (pages > 1) choices.more = "下一页  ·  " + (page + 1) + " / " + pages;
            const hint = pool.length ? "仅列出可用设备，保存时生效。" : "未发现可选设备，接入后请重新打开自动化设置。";
            const choice = dialog(fields[field], hint, choices);
            if (!choice) return;
            if (choice === "more") {
                page = (page + 1) % pages;
                continue;
            }
            draft[field] = choice === "none" ? "" : choice.slice(3);
            if (!draft.output || draft.output === draft.fallback) draft.fallback = "";
            return;
        }
    }

    async function configure({ options, devices }) {
        const draft = { game: false, reconnect: false, output: "", input: "", fallback: "", ...options };
        const describe = key => {
            const device = devices.find(item => item.key === key);
            return device ? label(device) : key ? "设备离线" : "未指定";
        };
        let hint = "进入游戏时切换，退出时恢复原设备。手动选择优先，不改变音量或静音。";
        for (;;) {
            const choices = {
                game: "三角洲行动联动　·　" + toggle(draft.game),
                reconnect: "重连时恢复设备　·　" + toggle(draft.reconnect),
                output: "首选输出　·　" + describe(draft.output),
                input: "首选麦克风　·　" + describe(draft.input)
            };
            if (draft.reconnect && draft.output) choices.fallback = "断线备用输出　·　" + (draft.fallback ? describe(draft.fallback) : "跟随系统");
            choices.save = "保存设置\n如果桥接正在运行，将重新启动。";
            const choice = dialog("设备自动化", hint, choices);
            if (!choice) return;
            if (choice === "game" || choice === "reconnect") draft[choice] = !draft[choice];
            else if (choice === "save") {
                if ((draft.game || draft.reconnect) && !draft.output && !draft.input) {
                    hint = "请先选择首选输出或麦克风，或关闭两个自动化开关。";
                    continue;
                }
                if (draft.reconnect && draft.fallback && !dialog("允许断线时切换输出？",
                    "耳机断开时将尝试使用「" + describe(draft.fallback) + "」。声音可能通过扬声器外放，请留意隐私和音量。",
                    { confirm: "确认使用备用输出" })) continue;
                await api.save(draft);
                return;
            } else choose(choice, devices, draft);
        }
    }

    try {
        for (;;) {
            try {
                const status = await api.status();
                const state = status.running ? "运行中 · " + (status.version || "未知版本") : status.installed ? "已停止" : "未安装";
                const choices = { install: status.installed ? "更新并启动桥接" : "安装并启动桥接" };
                if (status.installed) {
                    choices.run = status.running ? "停止桥接" : "启动桥接";
                    choices.startup = status.startup ? "关闭登录自动启动" : "开启登录自动启动";
                    choices.scenes = "设备自动化\n三角洲行动、重连恢复与备用输出";
                }
                const summary = "登录启动：" + toggle(status.startup) + "　游戏联动：" + toggle(status.options?.game) +
                    "　重连恢复：" + toggle(status.options?.reconnect);
                const action = dialog("音频桥接　" + state, summary, choices, true);
                if (!action) return;
                if (action === "install") {
                    const release = api.release();
                    const description = "将使用本地文件，替换前自动备份。只安装你信任的代码。\n\n" + release.source;
                    if (dialog("安装并启动 v" + release.version + "？", description, { approve: "确认使用此文件" })) await api.install(release);
                }
                if (action === "run") await (status.running ? api.stop() : api.start());
                if (action === "startup") await api.startup(!status.startup);
                if (action === "scenes") await configure(status);
            } catch (error) {
                if (!dialog("操作未完成", String(error.message || error).slice(0, 240), { retry: "返回面板" }, true)) return;
            }
        }
    } finally {
        windows.ReleaseActCtx(context);
        kernel.close();
    }
}

function sceneOptions(value = {}) {
    const defaults = { game: false, reconnect: false, output: "", input: "", fallback: "" };
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("设备自动化配置无效");
    for (const [name, option] of Object.entries(value)) {
        if (!Object.hasOwn(defaults, name) || typeof option !== typeof defaults[name] ||
            (typeof option === "string" && option && !DEVICE_KEY.test(option))) throw new Error("设备自动化选项无效");
        defaults[name] = option;
    }
    const { game, reconnect, output, input, fallback } = defaults;
    if ((game || reconnect) && !output && !input) throw new Error("请先指定首选设备");
    if (fallback && (fallback === output || !output)) throw new Error("请指定不同的备用输出");
    if (input && (output === input || fallback === input)) throw new Error("输入和输出不能是同一端点");
    return defaults;
}

function localFiles() {
    const path = require("node:path");
    const root = path.join(process.env.LOCALAPPDATA, "Winkair", "DaozaiAudio");
    return { root, main: path.join(root, "main.js"), config: path.join(root, "scenes.json"),
        receipt: path.join(root, "install.json"), source: path.resolve(process.argv[1]) };
}

function localContent(filename) {
    const fs = require("node:fs");
    const info = fs.lstatSync(filename, { throwIfNoEntry: false });
    if (!info) return null;
    if (!info.isFile() || info.isSymbolicLink() || info.size > 256 * 1024) throw new Error("文件不符合要求：" + filename);
    return fs.readFileSync(filename);
}

function readScenes(files) {
    const content = localContent(files.config);
    return sceneOptions(content ? JSON.parse(content.toString("utf8")) : {});
}

function replaceLocal(filename, data) {
    const fs = require("node:fs");
    const temporary = filename + "." + require("node:crypto").randomUUID() + ".tmp";
    const descriptor = fs.openSync(temporary, "wx");
    try {
        try {
            fs.writeFileSync(descriptor, data);
        } finally {
            fs.closeSync(descriptor);
        }
        if (!localContent(temporary)?.equals(data)) throw new Error("写入校验失败");
        fs.renameSync(temporary, filename);
    } finally {
        if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
}

function sameVersionOrNewer(version, baseline) {
    const values = version.split(".").map(Number);
    const old = baseline.split(".").map(Number);
    const index = values.findIndex((value, position) => value !== old[position]);
    return index < 0 || values[index] > old[index];
}

function localRelease(files) {
    const path = require("node:path");
    const installed = localContent(files.main);
    const record = localContent(files.receipt);
    const known = record && JSON.parse(record.toString("utf8"));
    const hash = data => require("node:crypto").createHash("sha256").update(data).digest("hex");
    if (installed && known && known.sha256 !== hash(installed)) throw new Error("桥接文件与安装记录不符，请先核实来源");
    const source = files.source.toLowerCase() === files.main.toLowerCase() ? known?.source : files.source;
    if (typeof source !== "string" || !/^[a-z]:\\[^:]+\\main\.js$/i.test(source) || path.resolve(source) !== source) {
        throw new Error("请从可信的本地插件目录运行 bun main.js --install");
    }
    const manifest = localContent(path.join(path.dirname(source), "plugin.json"));
    const code = localContent(source);
    if (!code || !manifest) throw new Error("原插件目录已移动，请从新的目录启动管理面板");
    const candidate = JSON.parse(manifest.toString("utf8"));
    checkCompatibleUpdate(candidate);
    const version = candidate.version;
    if (candidate.author !== "Winkair" || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version) ||
        !sameVersionOrNewer(version, known?.version || BRIDGE_VERSION) ||
        !code.toString("utf8").includes('const BRIDGE_VERSION = "' + version + '";')) {
        throw new Error("本地版本、作者或入口不一致，已停止更新");
    }
    if (installed && !known && !installed.toString("utf8").includes("function windowsAudio()")) {
        throw new Error("安装位置已有其他文件，已停止覆盖");
    }
    const info = { source, version, sha256: hash(code) };
    return { ...info, code, receipt: Buffer.from(JSON.stringify(info, null, 2)) };
}

function shortcuts(files, action = "read") {
    const path = require("node:path");
    const shell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const script = [
        "$ErrorActionPreference = 'Stop'",
        "$shell = New-Object -ComObject WScript.Shell",
        "$startup = Join-Path ([Environment]::GetFolderPath('Startup')) '岛仔音频桥接.lnk'",
        "$panel = Join-Path ([Environment]::GetFolderPath('Programs')) '岛仔音频管理.lnk'",
        "$folder = Split-Path -LiteralPath $env:AUDIO_SCRIPT",
        "function Link($file, $argument, $write, $remove) {",
        "    $present = Test-Path -LiteralPath $file",
        "    if ($present -and ((Get-Item -LiteralPath $file).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Link conflict' }",
        "    $link = $shell.CreateShortcut($file)",
        "    $expected = '--no-env-file --no-install ' + [char]34 + $env:AUDIO_SCRIPT + [char]34 + ' ' + $argument",
        "    if ($present -and ($link.TargetPath -ne $env:AUDIO_BUN -or $link.Arguments -ne $expected -or $link.WorkingDirectory -ne $folder)) { throw 'Link conflict' }",
        "    if ($present -and $remove) { Remove-Item -LiteralPath $file; return $false }",
        "    if (!$present -and $write) {",
        "        $link.TargetPath = $env:AUDIO_BUN; $link.Arguments = $expected; $link.WorkingDirectory = $folder; $link.WindowStyle = 7; $link.Save()",
        "        $check = $shell.CreateShortcut($file)",
        "        if ($check.TargetPath -ne $env:AUDIO_BUN -or $check.Arguments -ne $expected -or $check.WorkingDirectory -ne $folder) { throw 'Link not saved' }",
        "        return $true",
        "    }",
        "    return $present",
        "}",
        "$mode = $env:AUDIO_MODE",
        "$hasStartup = Link $startup '--start' ($mode -eq 'enable') ($mode -eq 'disable')",
        "$hasPanel = Link $panel '--panel' ($mode -eq 'install') $false",
        "@{startup=$hasStartup;panel=$hasPanel} | ConvertTo-Json -Compress"
    ].join("\n");
    const result = require("node:child_process").spawnSync(shell, ["-NoProfile", "-NonInteractive", "-Command", script], {
        windowsHide: true, timeout: 10000, encoding: "utf8",
        env: { ...process.env, AUDIO_SCRIPT: files.main, AUDIO_BUN: process.execPath, AUDIO_MODE: action }
    });
    const links = result.status === 0 && decode(result.stdout.trim());
    if (typeof links?.panel !== "boolean" || typeof links.startup !== "boolean") {
        throw new Error("无法核对快捷方式，请检查同名文件或 Windows 脚本策略");
    }
    return links;
}

async function stopRunning() {
    const stopped = await manageBridge("stop");
    if (!stopped) throw new Error("无法确认桥接已停止，原文件保持不变");
    for (let attempt = 0; attempt < 10; attempt++) {
        await Bun.sleep(120);
        if (!await manageBridge("status")) return;
    }
    throw new Error("桥接停止超时");
}

async function updateLocal(files, changes, release) {
    const fs = require("node:fs");
    const path = require("node:path");
    fs.mkdirSync(files.root, { recursive: true });
    if (!fs.lstatSync(files.root).isDirectory()) throw new Error("安装目录异常");
    const lock = path.join(files.root, "install.lock");
    const descriptor = fs.openSync(lock, "wx");
    try {
        const before = await manageBridge("status");
        const previous = changes.map(([file, data]) => ({ file, data, old: localContent(file) }));
        if (before && (!localContent(files.main) || (before.script && before.script.toLowerCase() !== files.main.toLowerCase()))) {
            throw new Error("已有其他位置的桥接在运行，请先停止");
        }
        if (previous.some(item => item.old)) {
            const backups = path.join(files.root, "backup");
            fs.mkdirSync(backups, { recursive: true });
            if (!fs.lstatSync(backups).isDirectory()) throw new Error("备份目录异常");
            const backup = fs.mkdtempSync(path.join(backups, "update-" + Date.now() + "-"));
            for (const item of previous) {
                if (item.old) replaceLocal(path.join(backup, path.basename(item.file)), item.old);
            }
        }
        const replaced = [];
        try {
            if (before) await stopRunning();
            for (const item of previous) {
                replaceLocal(item.file, item.data);
                replaced.push(item);
                if (!localContent(item.file)?.equals(item.data)) throw new Error("安装后内容校验失败");
            }
            if (before || release) {
                const ready = await startBackground(files.main);
                if (ready.version !== (release?.version || before.version)) throw new Error("桥接版本校验未通过");
            }
            if (release && !shortcuts(files, "install").panel) throw new Error("管理面板快捷方式未安装");
        } catch (error) {
            try {
                if (replaced.length && await manageBridge("status")) await stopRunning();
                for (const item of replaced.reverse()) {
                    if (item.old) replaceLocal(item.file, item.old);
                    else if (localContent(item.file)?.equals(item.data)) fs.unlinkSync(item.file);
                }
                if (before && (await startBackground(files.main)).version !== before.version) throw new Error("原版本未启动");
            } catch (rollback) {
                throw new Error("更新失败，请检查备份目录：" + rollback.message);
            }
            throw new Error("未应用更改，已回滚：" + error.message);
        }
    } finally {
        fs.closeSync(descriptor);
        fs.unlinkSync(lock);
    }
}

function panelApi() {
    const files = localFiles();
    const withAudio = windowsAudio();
    return {
        async status() {
            const contact = await manageBridge("status");
            const installed = !!localContent(files.main);
            const options = readScenes(files);
            const links = shortcuts(files);
            const devices = withAudio(audio => publicSnapshot(audio.list()).devices);
            return { installed, running: !!contact, version: contact?.version, startup: links.startup, options, devices };
        },
        release() {
            const { source, version, sha256 } = localRelease(files);
            return { source, version, sha256 };
        },
        async install(approved) {
            const release = localRelease(files);
            if (approved && (release.sha256 !== approved.sha256 || release.source !== approved.source)) throw new Error("本地文件已变化，请重新确认");
            readScenes(files);
            shortcuts(files);
            await updateLocal(files, [[files.main, release.code], [files.receipt, release.receipt]], release);
        },
        async startup(enabled) {
            if (!localContent(files.main)) throw new Error("请先安装桥接");
            if (shortcuts(files, enabled ? "enable" : "disable").startup !== enabled) throw new Error("登录启动状态未生效");
        },
        async start() {
            if (!localContent(files.main)) throw new Error("请先安装桥接");
            await startBackground(files.main);
        },
        async stop() { await stopRunning(); },
        async save(options) {
            if (!localContent(files.main)) throw new Error("请先安装桥接");
            const next = sceneOptions(options);
            const current = readScenes(files);
            const devices = withAudio(audio => audio.list());
            for (const field of ["output", "input", "fallback"]) {
                const flow = field === "input" ? "input" : "output";
                if (next[field] && next[field] !== current[field] && !devices.some(device => device.flow === flow && device.key === next[field])) {
                    throw new Error("所选设备已断开，未保存设置");
                }
            }
            if (JSON.stringify(next) === JSON.stringify(current)) return;
            await updateLocal(files, [[files.config, Buffer.from(JSON.stringify(next, null, 2))]]);
        }
    };
}

async function runBridge(command) {
    if (command === "--check-update") {
        const path = require("node:path");
        const file = process.argv[3] || path.join(path.dirname(process.argv[1]), "plugin.json");
        const manifest = JSON.parse(require("node:fs").readFileSync(file, "utf8"));
        checkCompatibleUpdate(manifest);
        console.log("v" + manifest.version + " · 本机授权与设置兼容性检查通过。");
        return;
    }
    if (command === "--status" || command === "--stop") {
        const contact = await manageBridge(command.slice(2));
        console.log(command === "--stop" && contact ? "已停止本机音频桥接。" : describeContact(contact));
        return;
    }
    if (command === "--start" || command === "--setup") {
        console.log(describeContact(await startBackground()));
        return;
    }
    if (command === "--panel" || command === "--install") {
        const manager = panelApi();
        if (command === "--panel") return audioPanel(manager);
        await manager.install(manager.release());
        console.log("已安装桥接，可从开始菜单打开「岛仔音频管理」。");
        return;
    }
    const withAudio = windowsAudio();
    if (command === "--check") {
        const devices = withAudio(audio => audio.list());
        const { sample, online } = readT10State(devices);
        const snapshot = publicSnapshot(devices, sample);
        for (const device of snapshot.devices) {
            console.log(device.flow === "output" ? "输出" : "输入", device.selected ? "[默认]" : "      ", device.name);
        }
        if (sample) console.log("HUB 无线采样时间：" + new Date(sample.measuredAtUtc).toLocaleTimeString());
        else if (online === false) console.log("T10 接收器已识别，HUB 报告耳机未连接。开机并连接 2.4 GHz 后自动更新。");
        else if (devices.some(item => item.bus === "t10-24g")) console.log("接收器存在，暂无新读数。请在 XIBERIA HUB 选中无线耳机。");
        return;
    }
    const client = windowsHost();
    const token = await Bun.secrets.get(LEGACY_PAIRING);
    const controlKey = require("node:crypto").randomBytes(32).toString("base64url");
    const files = localFiles();
    const options = files.source.toLowerCase() === files.main.toLowerCase() ? readScenes(files) : sceneOptions();
    const scenes = makeAudioScenes(withAudio, options, undefined, devices => readT10State(devices).online);
    let timer;
    const onStop = () => {
        if (timer) clearInterval(timer);
        scenes.stop();
    };
    const bridge = serveAudio(withAudio, { client, token, controlKey, wireless: readT10State, scenes, onStop, script: files.source });
    try {
        await Bun.secrets.set({ ...CONTROL, value: controlKey });
    } catch (error) {
        await bridge.stop(true);
        throw error;
    }
    if (options.game || options.reconnect) {
        timer = setInterval(scenes.tick, 3000);
        timer.unref();
    }
    console.log("音频桥接运行中：" + STATUS_URL);
    console.log("T10 无线页只读来源：http://" + BRIDGE_HOST + "/t10-battery · 按 Ctrl+C 停止。");
}

if (typeof Bun !== "undefined" && typeof process !== "undefined" &&
    ["--start", "--setup", "--status", "--stop", "--bridge", "--check", "--check-update", "--panel", "--install"].includes(process.argv[2])) {
    runBridge(process.argv[2]).catch(error => {
        console.error(error.code === "EADDRINUSE" ? "39786 端口已占用，请先运行 bun main.js --status。" : error.message);
        process.exitCode = 1;
    });
}
