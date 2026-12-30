// 歌词配色自定义 · 岛仔独立状态页插件（api: 1 / runtime: js / owner: status）
// 纯离线、零权限：只在岛内调色、预览并复制完整的 version 2 lyrics.json。
// 不读取、不改写任何其他插件或本机文件，也不重启宿主。
// 基础样式模板派生自 swidan123.karaoke-lyrics（MIT），保留描边、透明度与双页上浮等未编辑字段。

const W = 387;
const H = 356;
const M = 8;
const CW = W - M * 2;
const ACCENT = "#5BB584";
const DARK = "#1C2331";

// 完整的 version 2 模板：除颜色外保留 outline / opacity / offsetY（含展开页上浮）。
const BASE_LYRICS = {
    version: 2,
    island: {
        base: "#FFFFFF",
        highlight: { mode: "segment", colors: ["#38BDF8", "#A78BFA", "#F9A8D4"] },
        opacity: { from: 0.72, to: 1 },
        offsetY: { from: 0, to: -1.5, driver: "segment", easing: "pulse" },
        outline: { color: "#0F172A", width: 0.5 }
    },
    expanded: {
        base: "#FFFFFF",
        highlight: { mode: "segment", colors: ["#38BDF8", "#A78BFA", "#F9A8D4"] },
        opacity: { from: 0.72, to: 1 },
        offsetY: { from: 0, to: -1, driver: "segment", easing: "pulse" },
        outline: { color: "#0F172A", width: 0.5 }
    }
};

const PRESETS = [
    ["森屿 · 推荐", "#F5FAFF", ["#5BB584", "#B1AE29", "#FABF67"]],
    ["蓝紫粉 · 原版", "#FFFFFF", ["#38BDF8", "#A78BFA", "#F9A8D4"]],
    ["落日珊瑚", "#FFF7F0", ["#FF5E7E", "#FF9A3D", "#FFC53D"]],
    ["薄荷极光", "#F2FFFA", ["#10B981", "#2DD4BF", "#38BDF8"]],
    ["琥珀流金", "#FFFDF5", ["#F59E0B", "#FBBF24", "#FDE047"]],
    ["樱花甜粉", "#FFF7FB", ["#EC4899", "#F472B6", "#FB7185"]],
    ["冰川极光", "#F5FAFF", ["#2563EB", "#06B6D4", "#67E8F9"]],
    ["烈焰纯红", "#FFF5F5", ["#EF4444", "#F87171", "#FCA5A5"]],
    ["暗夜荧光", "#1F2937", ["#A3E635", "#34D399", "#22D3EE"]]
];

const PALETTE = [
    "#FFFFFF", "#F5FAFF", "#FFF7F0", "#FFFDF5", "#FFF7FB", "#1F2937", "#9EA8B5", "#D1D5DB",
    "#EF4444", "#F87171", "#FF5E7E", "#EC4899", "#F472B6", "#F59E0B", "#FBBF24", "#FF9A3D",
    "#B1AE29", "#A3E635", "#10B981", "#34D399", "#5BB584", "#2DD4BF", "#38BDF8", "#2563EB"
];

const HEX_RE = /^#[0-9A-F]{6}$/;

function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
}

function normHex(raw) {
    if (typeof raw !== "string") return null;
    let s = raw.trim().toUpperCase();
    if (/^#[0-9A-F]{3}$/.test(s)) {
        s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    return HEX_RE.test(s) ? s : null;
}

function rgbOf(hex) {
    return [
        parseInt(hex.slice(1, 3), 16) / 255,
        parseInt(hex.slice(3, 5), 16) / 255,
        parseInt(hex.slice(5, 7), 16) / 255
    ];
}

function hexOf(r, g, b) {
    const two = v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0").toUpperCase();
    return "#" + two(r) + two(g) + two(b);
}

function rgbToHsl(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0, s = 0;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        else if (max === g) h = ((b - r) / d + 2) / 6;
        else h = ((r - g) / d + 4) / 6;
    }
    return [h, s, l];
}

function hslToRgb(h, s, l) {
    if (s === 0) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = t => {
        let x = t;
        if (x < 0) x += 1;
        if (x > 1) x -= 1;
        if (x < 1 / 6) return p + (q - p) * 6 * x;
        if (x < 1 / 2) return q;
        if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
        return p;
    };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

function shiftHex(hex, dh, dl) {
    const [r, g, b] = rgbOf(hex);
    const [h, s, l] = rgbToHsl(r, g, b);
    const [nr, ng, nb] = hslToRgb((h + dh + 1) % 1, s, Math.max(0.08, Math.min(0.94, l + dl)));
    return hexOf(nr, ng, nb);
}

function cloneSurface(cfg) {
    return {
        base: cfg.base,
        colors: cfg.colors.slice(),
        mode: cfg.mode,
        offsetY: !!cfg.offsetY
    };
}

function defaultState(origin) {
    const island = { base: "#FFFFFF", colors: ["#38BDF8", "#A78BFA", "#F9A8D4"],
        mode: "segment", offsetY: true };
    return {
        island: island,
        expanded: cloneSurface(island),
        sync: true,
        surface: "island",
        slot: 0,
        origin: origin || "initial",
        msg: origin === "restored" ? "已恢复上次草稿" : "",
        baseDoc: clone(BASE_LYRICS)
    };
}

function parseStoredSurface(raw, fallback) {
    if (!raw || typeof raw !== "object") return cloneSurface(fallback);
    const base = normHex(raw.base) || fallback.base;
    const colors = Array.isArray(raw.colors)
        ? raw.colors.map(normHex).filter(Boolean).slice(0, 5) : fallback.colors.slice();
    return {
        base,
        colors: colors.length ? colors : fallback.colors.slice(),
        mode: raw.mode === "line" || raw.mode === "none" ? raw.mode : "segment",
        offsetY: raw.offsetY !== false
    };
}

function initState(input) {
    const saved = input && input.storage && typeof input.storage === "object" ? input.storage : null;
    if (!saved || !saved.island || !saved.expanded) {
        return defaultState("initial");
    }
    const base = defaultState("restored");
    const st = {
        island: parseStoredSurface(saved.island, base.island),
        expanded: parseStoredSurface(saved.expanded, base.expanded),
        sync: saved.sync !== false,
        surface: saved.surface === "expanded" ? "expanded" : "island",
        slot: typeof saved.slot === "number" ? saved.slot : 0,
        origin: saved.origin === "draft" || saved.origin === "preset" || saved.origin === "restored"
            ? saved.origin : "restored",
        msg: "已恢复上次草稿",
        baseDoc: saved.baseDoc && typeof saved.baseDoc === "object" && saved.baseDoc.version === 2
            ? clone(saved.baseDoc) : clone(BASE_LYRICS)
    };
    return st;
}

function activeSurface(st) {
    return st.sync ? st.island : st[st.surface];
}

function writeSurface(st, cfg) {
    if (st.sync) {
        st.island = cloneSurface(cfg);
        st.expanded = cloneSurface(cfg);
    } else {
        st[st.surface] = cloneSurface(cfg);
    }
}

function markDirty(st, msg) {
    st.origin = "draft";
    st.msg = msg || "草稿已修改，复制后生效";
}

// 从完整的 version 2 模板出发，只覆盖颜色相关字段；保留描边、透明度、展开页上浮等未编辑字段。
function buildLyrics(st) {
    const out = clone(st.baseDoc || BASE_LYRICS);
    out.version = 2;
    for (const key of ["island", "expanded"]) {
        const cfg = st[key];
        if (!out[key] || typeof out[key] !== "object") out[key] = {};
        out[key].base = cfg.base;
        if (cfg.mode === "none") {
            delete out[key].highlight;
        } else {
            out[key].highlight = { mode: cfg.mode, colors: cfg.colors.slice() };
        }
        if (!cfg.offsetY) delete out[key].offsetY;
    }
    return out;
}

function originBadge(origin) {
    if (origin === "draft") return "自定义草稿";
    if (origin === "preset" || origin === "restored") return "已载入方案";
    return "初始预设";
}

function gradient(colors, x1, y1, x2, y2) {
    const list = colors.length ? colors : ["#FFFFFF"];
    const stops = list.length === 1
        ? [[0, list[0]], [1, list[0]]]
        : list.map((c, i) => [i / (list.length - 1), c]);
    return { linear: [[x1, y1], [x2, y2]], stops };
}

function pill(id, x, y, w, h, text, selected, action, opts) {
    const o = opts || {};
    const nodes = [
        { rect: [x, y, w, h], r: o.r == null ? 6 : o.r,
          fill: selected ? (o.activeFill || ACCENT) : (o.fill || "$card"),
          stroke: selected ? (o.activeStroke || ACCENT) : (o.stroke || "$track"), width: 0.8 },
        { text, at: [x + w / 2, y + h / 2 + 3.5], size: o.size || 10,
          weight: selected ? 600 : 500, align: "center",
          fill: selected ? (o.activeText || "#102A20") : (o.text || "$text") }
    ];
    if (action) nodes[0].hit = { action };
    return { group: nodes, id };
}

function render(st) {
    const cfg = activeSurface(st);
    const nodes = [];
    const fields = [
        { key: "base", label: "基础色", value: cfg.base, max: 7 },
        { key: "c1", label: "起始色", value: cfg.colors[0] || cfg.base, max: 7 },
        { key: "c2", label: "结束色", value: cfg.colors[cfg.colors.length - 1] || cfg.base, max: 7 }
    ];
    const badge = originBadge(st.origin);

    // Header + state badge
    nodes.push({ text: "歌词配色自定义", at: [10, 19], size: 15, weight: 600, fill: "$text" });
    nodes.push({
        id: "origin-pill",
        translate: [274, 5],
        group: [
            { rect: [0, 0, 105, 20], r: 10, fill: "$card", stroke: "$track", width: 0.8 },
            { circle: [11, 10, 3.4], fill: st.origin === "draft" ? "#F59E0B" : ACCENT },
            { text: badge, at: [20, 13.5], size: 10,
              fill: st.origin === "draft" ? "#F59E0B" : "$muted" }
        ],
        hit: { action: "status" },
        hover: { details: [
            "纯离线插件，零权限：不读取或改写本机其他插件、不重启岛仔。",
            "调好后点「复制配色 JSON」，粘贴到「逐字变色歌词」的 lyrics.json 即可生效。",
            "输出保留描边、透明度与展开页上浮等未编辑字段。"
        ] }
    });

    // Preview capsule
    nodes.push({ rect: [M, 28, CW, 58], r: 12, fill: DARK });
    nodes.push({ text: "晚风经过窗台留下一句晚安", at: [22, 51], size: 11, fill: cfg.base, opacity: 0.72 });
    const activeFill = cfg.mode === "none" || !cfg.colors.length
        ? cfg.base
        : gradient(cfg.colors, 22, 74, 258, 74);
    nodes.push({ text: "把未说完的话轻轻放下", at: [22, 76], size: 16, weight: 600,
        fill: activeFill, id: "preview-line" });
    nodes.push({ rect: [22, 80, 152, 2], r: 1,
        fill: cfg.colors.length ? gradient(cfg.colors, 22, 81, 174, 81) : cfg.base,
        opacity: cfg.mode === "none" ? 0.25 : 0.9 });
    nodes.push({ text: st.surface === "island" ? "岛上预览" : "展开页预览",
        at: [366, 45], size: 9, align: "right", fill: "$muted" });
    if (st.msg) {
        nodes.push({ text: st.msg, at: [366, 74], size: 9, align: "right", fill: "$muted" });
    }

    // Tabs / mode / offset
    nodes.push(pill("tab-island", 8, 90, 66, 22, "岛上", st.surface === "island", "tab-island"));
    nodes.push(pill("tab-expanded", 78, 90, 66, 22, "展开页", st.surface === "expanded", "tab-expanded"));
    nodes.push(pill("mode-segment", 152, 90, 52, 22, "分段", cfg.mode === "segment", "mode-segment"));
    nodes.push(pill("mode-line", 208, 90, 52, 22, "整行", cfg.mode === "line", "mode-line"));
    nodes.push(pill("mode-none", 264, 90, 52, 22, "关闭", cfg.mode === "none", "mode-none"));
    nodes.push(pill("offset", 322, 90, 57, 22, "上浮", cfg.offsetY, "offset"));

    // Presets 3x3
    for (let i = 0; i < PRESETS.length; i++) {
        const p = PRESETS[i];
        const col = i % 3, row = Math.floor(i / 3);
        const x = 8 + col * 125, y = 116 + row * 22;
        const selected = cfg.base === p[1] && cfg.colors.join(",") === p[2].join(",");
        nodes.push({
            id: "preset-" + i,
            translate: [x, y],
            group: [
                { rect: [0, 0, 119, 20], r: 6, fill: "$card",
                  stroke: selected ? ACCENT : "$track", width: selected ? 1.2 : 0.8,
                  hit: { action: "preset-" + i } },
                { rect: [5, 5, 30, 10], r: 3,
                  fill: gradient(p[2], 5, 10, 35, 10) },
                { text: p[0], at: [40, 14], size: 9.5, fill: "$text" }
            ]
        });
    }

    // Slot selector
    const slotCount = cfg.colors.length + 1;
    for (let i = 0; i < slotCount; i++) {
        const x = 8 + i * 48;
        const col = i === 0 ? cfg.base : cfg.colors[i - 1];
        const label = i === 0 ? "基础" : "高" + i;
        nodes.push({
            id: "slot-" + i,
            translate: [x, 186],
            group: [
                { rect: [0, 0, 44, 22], r: 6, fill: st.slot === i ? ACCENT : "$card",
                  stroke: st.slot === i ? ACCENT : "$track", width: 0.8,
                  hit: { action: "slot-" + i } },
                { circle: [9, 11, 3.5], fill: col, stroke: st.slot === i ? "#102A20" : "$muted", width: 0.5 },
                { text: label, at: [27, 14.5], size: 9.5, align: "center",
                  fill: st.slot === i ? "#102A20" : "$text", weight: st.slot === i ? 600 : 500 }
            ]
        });
    }
    nodes.push(pill("add", 296, 186, 42, 22, "+色", cfg.colors.length < 5, "add"));
    nodes.push(pill("del", 342, 186, 37, 22, "-色", cfg.colors.length > 1, "del"));

    // Palette 3 rows x 8 (24 colors)
    const currentColor = st.slot === 0 ? cfg.base : cfg.colors[st.slot - 1];
    for (let i = 0; i < PALETTE.length; i++) {
        const col = i % 8, row = Math.floor(i / 8);
        const x = 8 + col * 46, y = 212 + row * 18;
        const c = PALETTE[i];
        const selected = currentColor === c;
        nodes.push({
            id: "swatch-" + i,
            rect: [x, y, 42, 16], r: 4, fill: c,
            stroke: selected ? ACCENT : "$track", width: selected ? 1.6 : 0.6,
            hit: { action: "swatch-" + i }
        });
    }

    // HEX input frames (host draws canvasFields on top)
    for (const x of [8, 132, 256]) {
        nodes.push({ rect: [x, 274, x === 256 ? 123 : 116, 22], r: 6,
            fill: "$card", stroke: "$track", width: 0.8 });
    }

    // Color tuning row
    nodes.push(pill("hue-down", 8, 300, 70, 22, "色相 −", false, "hue-down"));
    nodes.push(pill("hue-up", 82, 300, 70, 22, "色相 +", false, "hue-up"));
    nodes.push(pill("lit-down", 156, 300, 70, 22, "亮度 −", false, "lit-down"));
    nodes.push(pill("lit-up", 230, 300, 70, 22, "亮度 +", false, "lit-up"));
    nodes.push(pill("sync", 304, 300, 75, 22, "同步双页", st.sync, "sync"));

    // Bottom actions: offline copy + reset
    nodes.push({
        id: "copy",
        translate: [8, 326],
        group: [
            { rect: [0, 0, 220, 28], r: 8, fill: ACCENT,
              hit: { copy: JSON.stringify(buildLyrics(st)) } },
            { text: "复制配色 JSON", at: [110, 18], size: 12, weight: 600, align: "center", fill: "#102A20" }
        ],
        hover: { hint: "复制完整 version 2 lyrics.json，保留未编辑字段" }
    });
    nodes.push(pill("reset", 236, 326, 143, 28, "恢复官方原版", false, "reset", { size: 11 }));

    return {
        canvas: { height: H, nodes },
        status: { state: "idle", label: badge, fields },
        storage: {
            island: st.island,
            expanded: st.expanded,
            sync: st.sync,
            surface: st.surface,
            slot: st.slot,
            origin: st.origin,
            baseDoc: st.baseDoc
        }
    };
}

function setSlotColor(st, hex) {
    const cfg = activeSurface(st);
    if (st.slot === 0) cfg.base = hex;
    else cfg.colors[st.slot - 1] = hex;
    writeSurface(st, cfg);
    markDirty(st);
}

function shiftSurface(st, dh, dl) {
    const cfg = activeSurface(st);
    cfg.base = shiftHex(cfg.base, dh, dl);
    cfg.colors = cfg.colors.map(c => shiftHex(c, dh, dl));
    writeSurface(st, cfg);
    markDirty(st);
}

function applyHexForm(st, form) {
    if (!form || typeof form !== "object") return;
    const base = normHex(form.base || "");
    const c1 = normHex(form.c1 || "");
    const c2 = normHex(form.c2 || "");
    const cfg = activeSurface(st);
    let changed = false;
    if (base) { cfg.base = base; changed = true; }
    if (c1) {
        if (cfg.colors.length) cfg.colors[0] = c1;
        else cfg.colors.push(c1);
        changed = true;
    }
    if (c2) {
        if (cfg.colors.length > 1) cfg.colors[cfg.colors.length - 1] = c2;
        else cfg.colors.push(c2);
        changed = true;
    }
    writeSurface(st, cfg);
    if (changed) markDirty(st, "HEX 已填入草稿");
}

function refresh(input) {
    return render(initState(input));
}

function action(input) {
    const st = initState(input);
    const act = input && input.action ? input.action : {};
    const id = typeof act.id === "string" ? act.id : "";

    if (id === "status") {
        st.msg = "离线模式：复制配色 JSON 后粘贴到歌词样式";
        return render(st);
    }
    if (id === "tab-island" || id === "tab-expanded") {
        st.surface = id === "tab-island" ? "island" : "expanded";
        st.slot = Math.min(st.slot, activeSurface(st).colors.length);
    } else if (id.indexOf("mode-") === 0) {
        const cfg = activeSurface(st);
        cfg.mode = id.slice(5);
        writeSurface(st, cfg);
        markDirty(st);
    } else if (id === "offset") {
        const cfg = activeSurface(st);
        cfg.offsetY = !cfg.offsetY;
        writeSurface(st, cfg);
        markDirty(st);
    } else if (id.indexOf("preset-") === 0) {
        const idx = parseInt(id.slice(7), 10);
        if (idx >= 0 && idx < PRESETS.length) {
            const cfg = { base: PRESETS[idx][1], colors: PRESETS[idx][2].slice(),
                mode: activeSurface(st).mode, offsetY: activeSurface(st).offsetY };
            writeSurface(st, cfg);
            st.slot = 0;
            st.origin = "preset";
            st.msg = "已载入「" + PRESETS[idx][0] + "」";
        }
    } else if (id.indexOf("slot-") === 0) {
        const idx = parseInt(id.slice(5), 10);
        if (idx >= 0 && idx <= activeSurface(st).colors.length) st.slot = idx;
    } else if (id.indexOf("swatch-") === 0) {
        const idx = parseInt(id.slice(7), 10);
        if (idx >= 0 && idx < PALETTE.length) setSlotColor(st, PALETTE[idx]);
    } else if (id === "hex") {
        applyHexForm(st, act.form);
    } else if (id === "add") {
        const cfg = activeSurface(st);
        if (cfg.colors.length < 5) {
            const last = cfg.colors[cfg.colors.length - 1] || cfg.base;
            cfg.colors.push(shiftHex(last, 0.02, 0.05));
            writeSurface(st, cfg);
            st.slot = cfg.colors.length;
            markDirty(st);
        }
    } else if (id === "del") {
        const cfg = activeSurface(st);
        if (cfg.colors.length > 1) {
            cfg.colors.pop();
            writeSurface(st, cfg);
            st.slot = Math.min(st.slot, cfg.colors.length);
            markDirty(st);
        }
    } else if (id === "hue-down" || id === "hue-up") {
        shiftSurface(st, id === "hue-up" ? 0.025 : -0.025, 0);
    } else if (id === "lit-down" || id === "lit-up") {
        shiftSurface(st, 0, id === "lit-up" ? 0.04 : -0.04);
    } else if (id === "sync") {
        if (st.sync) {
            st.expanded = cloneSurface(st.island);
            st.sync = false;
        } else {
            st.island = cloneSurface(st[st.surface]);
            st.expanded = cloneSurface(st[st.surface]);
            st.sync = true;
        }
        markDirty(st);
    } else if (id === "reset") {
        const fresh = defaultState("preset");
        Object.keys(fresh).forEach(k => { st[k] = fresh[k]; });
        st.msg = "已恢复官方原版，可复制配色";
    }
    return render(st);
}
