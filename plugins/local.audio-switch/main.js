const FLOWS = ["output", "input"];
const PAGE_SIZE = 3;
const BRIDGE_HOST = "127.0.0.1:39786";
const BRIDGE_VERSION = "1.2.1";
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
        const volume = Number.isInteger(device.volume) && device.volume >= 0 && device.volume <= 100 ? device.volume : null;
        const bus = typeof device.bus === "string" ? device.bus : "";
        devices.push({ name, bus, flow: device.flow, key: device.key, selected: device.selected, volume, muted: device.muted === true });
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
    if (/^Mic in at front panel/i.test(device.name)) return ["前置麦克风", device.name];
    if (/^Mic in at rear panel/i.test(device.name)) return ["后置麦克风", device.name];
    const parts = /^(.+?)\s+\((.+)\)$/.exec(device.name);
    if (device.bus === "bluetooth") {
        if (parts && /^(耳机|耳麦|麦克风|扬声器|headphones?|headset|microphone|speakers?)$/i.test(parts[1])) {
            return [parts[2].trim(), "蓝牙 · " + parts[1]];
        }
        return [device.name, device.flow === "output" ? "蓝牙 · 音频输出" : "蓝牙 · 音频输入"];
    }
    if (parts) return [parts[1].trim(), parts[2].trim()];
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
    next: "M9 6L15 12L9 18"
};

function symbolNode(name, centerX, centerY, size, stroke, width = 2) {
    return {
        translate: [centerX - size / 2, centerY - size / 2], scale: size / 24,
        group: [{ path: ICONS[name], stroke, width, cap: "round" }]
    };
}

function iconFor(device) {
    if (device.flow === "input") return "input";
    if (/^T10 (无线|有线)|耳机|耳麦|耳塞|headphones?|headset|earbuds?|airpods/i.test(device.name)) return "headphones";
    if (/显示器|HDMI|DisplayPort|NVIDIA|AMD High Definition|Display Audio/i.test(device.name)) return "monitor";
    return "output";
}

function gradient(left, top, width, height, start, end) {
    return { linear: [[left, top], [left + width, top + height]], stops: [[0, start], [1, end]] };
}

function levelText(device, show) {
    if (!show || !device) return "";
    if (device.muted) return "已静音";
    return device.volume === null ? "" : device.volume + "%";
}

function deviceTabs(flow, devices, options) {
    const nodes = [];
    for (const [index, kind] of FLOWS.entries()) {
        const device = devices.find(item => item.flow === kind && item.selected);
        const style = STYLE[kind];
        const active = flow === kind;
        const left = index * 197;
        const level = levelText(device, options.levels);
        const name = device ? displayName(device, options.aliases)[0] : "无默认设备";
        const color = device?.muted && options.levels ? AMBER : style.tint;
        nodes.push(
            { rect: [left, 0, 190, 94], r: 21, fill: gradient(left, 0, 190, 94, active ? style.shade : "#282931", PANEL) },
            { circle: [left + 30, 28, 17], fill: gradient(left + 13, 11, 34, 34, style.start, style.end) },
            symbolNode(device ? iconFor(device) : kind, left + 30, 28, 21, WHITE, 2.2),
            caption(style.label, left + 56, 34, 16, WHITE, 44, 600),
            caption(name, left + 15, 69, 18, device ? WHITE : SOFT, 160, 650)
        );
        if (level) {
            nodes.push(caption(level, left + 175, 34, 15, color, 65, 600, "right"));
            if (device.volume !== null) {
                nodes.push({ rect: [left + 15, 79, 160, 4], r: 2, fill: "#FFFFFF29" });
                if (device.volume > 0 && !device.muted) {
                    nodes.push({ id: "level_" + kind, rect: [left + 15, 79, Math.max(4, device.volume * 1.6), 4], r: 2,
                        fill: style.tint, animate: { ms: 200, ease: "linear" } });
                }
            }
        }
        nodes.push(button([left, 0, 190, 94], 21, "view_" + kind));
    }
    nodes.push({ id: "focus", rect: [flow === "output" ? 1 : 198, 1, 188, 92], r: 20,
        stroke: STYLE[flow].tint, width: 1.6, animate: { ms: 240, ease: "spring" } });
    return nodes;
}

function deviceRow(device, top, options, previous) {
    const [title, detail] = displayName(device, options.aliases);
    const style = STYLE[device.flow];
    const active = device.selected;
    const recent = !active && previous === device.key;
    const muted = options.levels && device.muted;
    const right = recent || muted ? 90 : 50;
    const nodes = [
        { circle: [30, top + 31, 19], fill: active ? gradient(11, top + 12, 38, 38, style.start, style.end) : "#383941" },
        symbolNode(iconFor(device), 30, top + 31, 23, WHITE),
        caption(title, 62, top + 27, 17, active ? style.tint : WHITE, 325 - right, 600),
        caption(detail, 62, top + 48, 14, SOFT, 325 - right)
    ];
    if (active) {
        nodes.push({ circle: [357, top + 31, 11], fill: style.tint }, symbolNode("check", 357, top + 31, 19, "#142037", 3));
    } else {
        if (muted || recent) nodes.push(caption(muted ? "静音" : "切回", 338, top + 36, 14, muted ? AMBER : style.tint, 36, 600, "right"));
        nodes.push(symbolNode(recent ? "back" : "next", 357, top + 31, 20, recent ? style.tint : SOFT, 2.3));
        const hit = button([0, top, 387, 62], 16, "set_" + device.key);
        if (detail.length > 30 || title.length > 13) hit.hover.details = [device.name];
        nodes.push(hit);
    }
    return nodes;
}

function connectionHint(status) {
    if (status === "unconfigured") return ["等待本机音频授权", "在插件详情确认读取与本机动作，无需配对码"];
    if (status === "ready") return ["音频数据异常", "请检查服务地址与桥接版本"];
    return ["正在连接音频桥接", "岛仔将自动重试，也可点右上角刷新"];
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

function deviceList(devices, storage, options) {
    const previous = options.recent ? storage.previous[storage.flow] : null;
    const available = devices.filter(device => device.flow === storage.flow);
    const rank = device => device.selected ? 0 : device.key === previous ? 1 : 2;
    available.sort((first, second) => rank(first) - rank(second));
    const pages = Math.max(1, Math.ceil(available.length / PAGE_SIZE));
    storage.page = Math.max(0, Math.min(storage.page, pages - 1));
    const offset = storage.page * PAGE_SIZE;
    return { rows: available.slice(offset, offset + PAGE_SIZE), pages, count: available.length, previous };
}

function audioCanvas(devices, storage, options, message) {
    const { rows, pages, count, previous } = deviceList(devices, storage, options);
    const nodes = deviceTabs(storage.flow, devices, options);
    const style = STYLE[storage.flow];
    const title = message?.text || (count > 1 ? "选择" : "当前") + style.label + "设备";
    nodes.push(caption(title, 10, 123, 16, message?.color || WHITE, 318, 600),
        symbolNode("reload", 363, 117, 20, SOFT), button([341, 97, 44, 40], 18, "reload", "重新检测设备"));
    if (!message && count) nodes.push(caption(String(count), 121, 123, 15, SOFT, 40));
    if (!count) {
        const target = storage.flow === "input" ? "麦克风" : "扬声器或耳机";
        nodes.push({ rect: [0, 138, 387, 87], r: 20, fill: PANEL },
            caption("未发现可用的" + target, 193.5, 174, 17, WHITE, 340, 600, "center"),
            caption("接入设备后会自动更新，也可以点右上角刷新", 193.5, 201, 14, SOFT, 365, 500, "center"));
        return { height: 225, nodes };
    }
    const height = 138 + rows.length * 62;
    nodes.push({ rect: [0, 138, 387, height - 138], r: 20, fill: PANEL });
    for (const [index, device] of rows.entries()) {
        const top = 138 + index * 62;
        if (index) nodes.push({ line: [62, top, 371, top], stroke: "#FFFFFF20", width: 1 });
        nodes.push(...deviceRow(device, top, options, previous));
    }
    if (pages === 1) {
        if (count !== 1) return { height, nodes };
        const hint = rows[0].selected ? "仅检测到这一台设备，接入新设备后可切换" : "点击设备，设为 Windows 默认";
        nodes.push(caption(hint, 193.5, height + 25, 14, SOFT, 365, 500, "center"));
        return { height: height + 34, nodes };
    }
    const center = height + 18;
    nodes.push(caption((storage.page + 1) + " / " + pages, 193.5, center + 5, 14, WHITE, 100, 600, "center"));
    for (const back of [true, false]) {
        const left = back ? 60 : 247;
        const name = back ? "previous" : "next";
        const enabled = back ? storage.page > 0 : storage.page < pages - 1;
        if (enabled) nodes.push(button([left, height + 2, 80, 32], 14, name));
        nodes.push(symbolNode(name, left + 40, center, 21, enabled ? WHITE : "#686974"));
    }
    return { height: height + 36, nodes };
}

function pinnedDevice(devices, flow, options, side) {
    const current = devices.find(device => device.flow === flow && device.selected);
    const icon = current ? iconFor(current) : flow;
    const title = current ? displayName(current, options.aliases)[0] : "无" + STYLE[flow].label + "设备";
    const level = levelText(current, options.levels);
    const color = current?.muted && options.levels ? AMBER : STYLE[flow].tint;
    const nodes = [symbolNode(icon, 11, 11, 19, color), caption(title, 26, 16, 14, WHITE, level ? 76 : 118, 600)];
    if (level) nodes.push(caption(level, 150, 16, 13, color, 43, 600, "right"));
    const pinned = { canvas: { width: 152, height: 22, nodes } };
    if (side) pinned.side_canvas = { width: 32, height: 22, nodes: [symbolNode(icon, 16, 11, 20, color)] };
    return pinned;
}

function restoreState(saved) {
    const previous = {};
    for (const flow of FLOWS) {
        const key = saved?.previous?.[flow];
        if (typeof key === "string" && DEVICE_KEY.test(key)) previous[flow] = key;
    }
    return { flow: saved?.flow === "input" ? "input" : "output",
        page: Number.isSafeInteger(saved?.page) ? saved.page : 0, previous };
}

function failedSwitch(receipt, unavailable) {
    if (receipt.status === 409 || unavailable) return "设备已断开，请重新选择";
    if (receipt.status === 429 || /过快|频繁|rate.limit/i.test(receipt.error || "")) return "切换太频繁，请稍后再试";
    if (receipt.status === 403) return "本机连接校验失败，请检查桥接版本";
    return "未确认切换，请刷新核对默认设备";
}

function renderAudio(input, click) {
    const storage = restoreState(input.storage);
    const aliases = decode(input.settings?.aliases);
    const options = { aliases: Array.isArray(aliases) ? aliases : [],
        recent: input.settings?.recent !== "false", levels: input.settings?.levels !== "false" };
    if (!options.recent) storage.previous = {};
    const source = input.source;
    const before = source?.status === "ready" ? readSnapshot(source.text) : null;
    const receipt = click?.lastWrite;
    const fresh = readSnapshot(receipt?.body);
    const devices = fresh || before;
    if (!devices) return { canvas: disconnected(source), storage };

    let message;
    let request;
    const id = click?.id || "";
    const flow = storage.flow;
    const target = devices.find(device => device.flow === flow && "set_" + device.key === id);
    if (receipt != null) {
        if (fresh && target?.selected && !receipt.error && receipt.status === 200) {
            const last = before?.find(device => device.flow === flow && device.selected);
            if (last && last.key !== target.key && options.recent) storage.previous[flow] = last.key;
            storage.page = 0;
            message = { text: "已切换至 " + displayName(target, options.aliases)[0], color: "#63E4A0" };
        } else {
            message = { text: failedSwitch(receipt, fresh && !target), color: AMBER };
        }
    } else if (id === "view_input" || id === "view_output") {
        storage.flow = id.slice(5);
        storage.page = 0;
    } else if (id === "next" || id === "previous") {
        storage.page += id === "next" ? 1 : -1;
    } else if (id === "reload") {
        storage.page = 0;
        message = { text: "已重新检测设备", color: STYLE[flow].tint };
    } else if (id.startsWith("set_")) {
        if (!target) message = { text: "设备已断开，请重新选择", color: AMBER };
        else if (!target.selected) request = { key: SWITCH_SOURCE.key, method: "POST", body: { flow, key: target.key } };
    }
    const result = { canvas: audioCanvas(devices, storage, options, message), storage,
        pinned: pinnedDevice(devices, storage.flow, options, input.supports_pinned_side_canvas === true) };
    if (request) result.request = request;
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
        item: 4, activate: 3, volumeScalar: 9, mute: 15,
        openPropertyStore: 4, getId: 5, getValue: 5, setDefaultEndpoint: 13
    };
    const CLASS_ENUMERATOR = guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
    const IID_ENUMERATOR = guid("A95664D2-9614-4F35-A746-DE8DB63617E6");
    const IID_VOLUME = guid("5CDF2C82-841E-4546-9722-0CF74078229A");
    const CLASS_POLICY = guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9");
    const IID_POLICY = guid("F8679F50-850A-41CF-9C72-430F290290C8");
    const FRIENDLY_NAME = Buffer.concat([guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"), Buffer.from([14, 0, 0, 0])]);
    const NO_ENDPOINT = 0x80070490;
    const DIFFERENT_APARTMENT = 0x80010106;
    const ACTIVE = 1;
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

    function defaultId(enumerator, flow, role) {
        try {
            return withObject(out => invoke(enumerator, slots.getDefaultAudioEndpoint,
                ["u32", "u32", "ptr"], FLOWS.indexOf(flow), role, out), endpointId);
        } catch (error) {
            if (error.hresult === NO_ENDPOINT) return null;
            throw error;
        }
    }

    function level(endpoint) {
        try {
            const open = out => invoke(endpoint, slots.activate, ["ptr", "u32", "ptr", "ptr"], IID_VOLUME, 23, null, out);
            return withObject(open, control => {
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
        const current = defaultId(enumerator, flow, 0);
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
                        const key = createHash("sha256").update(flow + ":" + id).digest("hex").slice(0, 16);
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
                setDefault
            }));
        } finally {
            if (init >= 0) ole.CoUninitialize();
        }
    };
}

function publicSnapshot(devices, sample = null) {
    const snapshot = { devices: devices.map(device => ({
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
            const frame = /^frameKind=status01 result=64 bytes=55 10 01 0b 01 [a-f\d]{2} [a-f\d]{2} ([a-f\d]{2})(?: [a-f\d]{2}){7}$/i.exec(fields);
            pending = frame ? { sequence, percent: parseInt(frame[1], 16), time: Date.parse(day + "T" + clock) } : null;
        } else if (fields.startsWith("stage=query-end")) {
            const valid = /^stage=query-end result=64 frameRejected=false(?: |$)/.test(fields);
            accepted = valid && pending?.sequence === sequence ? pending : null;
            pending = null;
        }
    }
    if (!accepted || accepted.percent > 100 || !Number.isFinite(accepted.time)) return null;
    const age = now - accepted.time;
    if (age < 0 || age > T10_MAX_AGE) return null;
    return { percent: accepted.percent, measuredAtUtc: new Date(accepted.time).toISOString() };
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

function selectedT10(log) {
    const last = log.lastIndexOf("[FeatureGate] model=");
    if (last < 0) return null;
    const fields = log.slice(last, last + 512).split(/\r?\n/, 1)[0].toLowerCase().split(/\s+/);
    return ["model=t10_wireless", "mode=36f9:f001", "selected=true", "connected=true", "hid=true"].every(field => fields.includes(field));
}

function readT10Battery(devices) {
    const receivers = devices.filter(device => device.flow === "output" && device.bus === "t10-24g");
    if (receivers.length !== 1) return null;
    const path = require("node:path");
    const root = process.env["ProgramFiles(x86)"];
    if (!root) return null;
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
    const sample = parseT10Reports(reports, now);
    if (!sample) return null;
    const selected = date => selectedT10(reportTail(path.join(logs, "XIBERIA HUB_release_" + date + ".log"), 2097152));
    const wireless = selected(today) ?? selected(day(now - 86400000));
    return wireless ? sample : null;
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

function serveAudio(withAudio, access, port = 39786) {
    const host = "127.0.0.1:" + port;
    const options = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    const { controlKey, token, client, battery } = access;
    const snapshotOf = devices => publicSnapshot(devices, battery(devices));
    let contact = { version: BRIDGE_VERSION, state: "waiting", at: 0, wirelessAt: 0 };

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
        if (command === "stop") server.stop();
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
                const sample = withAudio(audio => battery(audio.list()));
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
            if (!validTarget(target) || Object.keys(target).length !== 2) return reply(400, { error: "invalid_device" });
            if (!client.accepts(peer, port)) return reply(403, { error: "daozai_required" });
            const result = withAudio(audio => switchDevice(audio, target, snapshotOf));
            report(result.status === 200 ? "switched" : "retry");
            return reply(result.status, result.body);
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

function launchBridge() {
    const script = require("node:path").resolve(process.argv[1]);
    return require("node:child_process").spawn(process.execPath, ["--no-env-file", "--no-install", script, "--bridge"], {
        detached: true, windowsHide: true, stdio: "ignore"
    });
}

async function startBackground() {
    let child;
    for (const delay of [100, 200, 400, 800, 1600, 3200, 6000, 12000]) {
        try {
            const contact = await manageBridge("status");
            if (contact) return contact;
            if (!child || child.exitCode !== null || child.signalCode != null) {
                child = launchBridge();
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
        retry: "切换未完成。请检查设备连接并刷新。",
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
    const withAudio = windowsAudio();
    if (command === "--check") {
        const devices = withAudio(audio => audio.list());
        const sample = readT10Battery(devices);
        const snapshot = publicSnapshot(devices, sample);
        for (const device of snapshot.devices) {
            console.log(device.flow === "output" ? "输出" : "输入", device.selected ? "[默认]" : "      ", device.name);
        }
        if (sample) console.log("HUB 无线采样时间：" + new Date(sample.measuredAtUtc).toLocaleTimeString());
        else if (devices.some(item => item.bus === "t10-24g")) console.log("接收器存在，暂无新读数。请在 XIBERIA HUB 选中无线耳机。");
        return;
    }
    const client = windowsHost();
    const token = await Bun.secrets.get(LEGACY_PAIRING);
    const controlKey = require("node:crypto").randomBytes(32).toString("base64url");
    const bridge = serveAudio(withAudio, { client, token, controlKey, battery: readT10Battery });
    try {
        await Bun.secrets.set({ ...CONTROL, value: controlKey });
    } catch (error) {
        await bridge.stop(true);
        throw error;
    }
    console.log("音频桥接运行中：" + STATUS_URL);
    console.log("T10 无线页只读来源：http://" + BRIDGE_HOST + "/t10-battery · 按 Ctrl+C 停止。");
}

if (typeof Bun !== "undefined" && typeof process !== "undefined" &&
    ["--start", "--setup", "--status", "--stop", "--bridge", "--check", "--check-update"].includes(process.argv[2])) {
    runBridge(process.argv[2]).catch(error => {
        console.error(error.code === "EADDRINUSE" ? "39786 端口已占用，请先运行 bun main.js --status。" : error.message);
        process.exitCode = 1;
    });
}
