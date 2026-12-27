const WIDTH = 387;
const GRID_LEFT = 9;
const GRID_WIDTH = WIDTH - GRID_LEFT * 2;
const GRID_TOP = 29;
const ROW_HEIGHT = 70;
const MAX_HEIGHT = 360;
const COLUMNS = [4, 6, 8];
const LEGACY_LIMIT = 8;
const MAX_APPS = 24;
const ACCENT = "#9FC46D";
const LABEL = "$text";
const MUTED = "$muted";
const POSITION = { ms: 320, ease: "spring" };
const FADE = { ms: 170, ease: "linear" };
const APP_ID = /^[a-f0-9]{32}$/i;
const APP_NAMES = {
    explorer: "资源管理器",
    notepad: "记事本",
    calc: "计算器",
    chrome: "Chrome",
    msedge: "Edge",
    code: "VS Code",
    wechat: "微信",
    weixin: "微信",
    qq: "QQ"
};

function readState(input) {
    const saved = input.storage || {};
    const authorized = Array.isArray(input.localApps) ? input.localApps : [];
    const reportedLimit = input.localAppsLimit;
    const limit = Number.isInteger(reportedLimit) && reportedLimit > 0
        ? Math.min(reportedLimit, MAX_APPS) : LEGACY_LIMIT;
    const apps = authorized.filter(app => app && typeof app.id === "string" && APP_ID.test(app.id))
        .slice(0, limit);
    const appIds = apps.map(app => app.id);
    const keepIds = value => Array.isArray(value)
        ? Array.from(new Set(value.filter(id => appIds.includes(id))))
        : [];
    const order = keepIds(saved.order);
    order.push(...appIds.filter(id => !order.includes(id)));
    const supportsRemoval = input.supportsAppRemoval === true;
    const removed = supportsRemoval ? keepIds(saved.hidden) : [];
    const editing = apps.length > 0 && saved.editing === true;
    return {
        apps,
        limit,
        supportsDrop: input.supportsAppDrop === true,
        supportsRemoval,
        supportsReorder: input.supportsCanvasReorder === true,
        removed,
        storage: {
            columns: COLUMNS.includes(saved.columns) ? saved.columns : 4,
            order,
            // Retain the legacy IDs until a host can revoke them.
            ...(!supportsRemoval && Array.isArray(saved.hidden) ? { hidden: keepIds(saved.hidden) } : {}),
            editing,
            selected: editing && order.includes(saved.selected)
                ? saved.selected : null
        }
    };
}

function removeLocalApps(state, ids) {
    const removed = new Set(ids);
    state.apps = state.apps.filter(app => !removed.has(app.id));
    state.storage.order = state.storage.order.filter(id => !removed.has(id));
    if (removed.has(state.storage.selected)) state.storage.selected = null;
    if (!state.apps.length) state.storage.editing = false;
    return { ...render(state), removeLocalApps: ids };
}

function appName(app) {
    const name = typeof app.name === "string" ? app.name.trim() : "";
    const key = name.toLowerCase();
    const alias = APP_NAMES[key];
    return typeof alias === "string" ? alias : Array.from(name || "应用").slice(0, 60).join("");
}

function layoutIcon(columns) {
    const count = columns / 2;
    const size = count === 2 ? 4 : count === 3 ? 3.2 : 2.5;
    const step = size + 1.4;
    const start = -((count - 1) * step + size) / 2;
    const top = -(step + size) / 2;
    return Array.from({ length: count * 2 }, (_, index) => ({
        rect: [start + (index % count) * step, top + Math.floor(index / count) * step, size, size],
        r: 0.55, fill: MUTED
    }));
}

function iconButton(id, x, content, hint) {
    return {
        id, translate: [x, 15], clip: [-15, -14, 30, 28],
        group: content,
        hit: { action: id },
        hover: { lift: 1, hint },
        animate: FADE
    };
}

function toolbar(state) {
    const { storage, apps, limit } = state;
    const done = { path: "M-6 0 L-2 4 L6 -5", stroke: ACCENT, width: 1.55, cap: "round" };
    const trash = {
        path: "M-6 -4 H6 M-2 -4 V-6 H2 V-4 M-4 -4 L-3.5 6 H3.5 L4 -4 M-1.5 -2 V3.5 M1.5 -2 V3.5",
        stroke: MUTED, width: 1.25, cap: "round"
    };
    const controls = [
        { id: "app-count", text: apps.length + " / " + limit, at: [GRID_LEFT + 4, 19], size: 11, fill: MUTED },
        iconButton("layout", 323, layoutIcon(storage.columns), "切换布局 · 每行 " + storage.columns + " 个"),
    ];
    if (apps.length) {
        controls.push(iconButton("manage", 356, [storage.editing ? done : trash],
            storage.editing ? (state.supportsRemoval ? "完成管理 · 点 × 删除" : "完成管理")
                : "管理快捷方式"));
    }
    return controls;
}

function deleteButton(x, pulse, id) {
    return {
        id: "badge-" + id,
        translate: [x, 10],
        clip: [-10, -10, 20, 20],
        group: [
            { rect: [-10, -10, 20, 20] },
            { circle: [0, 0, 7.2], fill: "#F28A8E", stroke: "$bg", width: 0.8 },
            { path: "M-2.25 -2.25 L2.25 2.25 M2.25 -2.25 L-2.25 2.25",
                stroke: "#412327", width: 1.15, cap: "round" }
        ],
        hit: { action: "delete-" + id },
        ...(pulse ? { loop: { kind: "pulse", period_ms: 1120 } } : {}),
        animate: FADE
    };
}

function drawApp(app, index, state, rowHeight) {
    const { storage } = state;
    const preferredSize = storage.columns === 4 ? 36 : storage.columns === 6 ? 32 : 28;
    const size = Math.min(preferredSize, rowHeight - 22);
    const fontSize = storage.columns === 4 ? 13 : storage.columns === 6 ? 12 : 11;
    const cell = GRID_WIDTH / storage.columns;
    const x = cell / 2;
    const y = Math.max(3, Math.round((rowHeight - size - 24) / 2) + 3);
    const baseline = rowHeight - (rowHeight < 64 ? 7 : 13);
    const name = appName(app);
    const selected = storage.selected === app.id;
    const picture = app.image === "app:" + app.id
        ? { image: app.image, rect: [x - size / 2, y, size, size], fit: "contain", animate: POSITION,
            id: "icon-" + app.id }
        : { text: Array.from(name)[0], at: [x, y + size * 0.73], size: size * 0.58,
            align: "center", fill: ACCENT, weight: 600, animate: POSITION, id: "icon-" + app.id };
    const group = [
        picture,
        { text: name, at: [x, baseline], size: fontSize, weight: 500, max_width: cell - 5,
            align: "center", fill: selected ? ACCENT : LABEL, id: "name-" + app.id, animate: POSITION }
    ];
    if (selected) group.push({ rect: [x - 5, baseline + 4, 10, 1.5], r: 0.75, fill: ACCENT });
    if (storage.editing && state.supportsRemoval) group.push(deleteButton(x + size / 2 - 1, index < 8, app.id));
    const action = "app-" + app.id;
    const hit = state.supportsReorder ? { reorder: storage.editing ? {} : { click: action } }
        : { action };
    return {
        id: "tile-" + app.id,
        translate: [GRID_LEFT + (index % storage.columns) * cell, GRID_TOP + Math.floor(index / storage.columns) * rowHeight],
        clip: [0, 0, cell, rowHeight],
        group,
        hit,
        ...(!storage.editing ? { hover: { lift: 1.8 } } : {}),
        animate: POSITION
    };
}

function render(state) {
    const { storage, apps } = state;
    const ordered = storage.order.map(id => apps.find(app => app.id === id));
    const nodes = toolbar(state);
    if (ordered.length === 0) {
        nodes.push(
            { group: layoutIcon(4).map(node => ({ ...node, fill: ACCENT })),
                translate: [WIDTH / 2, 42], scale: 1.45 },
            { text: state.supportsDrop ? "拖入快捷方式或应用" : "从插件设置添加应用",
                at: [WIDTH / 2, 72], size: 15, weight: 600, align: "center", fill: LABEL }
        );
        return { canvas: { height: 92, nodes }, storage };
    }

    const rows = Math.ceil(ordered.length / storage.columns);
    const rowHeight = Math.min(ROW_HEIGHT, Math.floor((MAX_HEIGHT - GRID_TOP - 7) / rows));
    for (const [index, app] of ordered.entries()) {
        nodes.push(drawApp(app, index, state, rowHeight));
    }
    return { canvas: { height: GRID_TOP + rows * rowHeight + 7, nodes }, storage };
}

function refresh(input) {
    const state = readState(input);
    return state.removed.length ? removeLocalApps(state, state.removed) : render(state);
}

function action(input) {
    const state = readState(input);
    if (state.removed.length) return removeLocalApps(state, state.removed);
    const { storage } = state;
    const id = input.action && input.action.id;
    const interaction = input.action && input.action.interaction;
    if (state.supportsReorder && id === "reorder" && interaction && interaction.outcome === "reorder") {
        const from = storage.order.indexOf(String(interaction.from).slice(5));
        const to = storage.order.indexOf(String(interaction.to).slice(5));
        if (from >= 0 && to >= 0 && from !== to) {
            storage.order.splice(to, 0, storage.order.splice(from, 1)[0]);
            storage.selected = null;
        }
    } else if (id === "layout") {
        storage.columns = COLUMNS[(COLUMNS.indexOf(storage.columns) + 1) % COLUMNS.length];
    } else if (id === "manage" && state.apps.length) {
        storage.editing = !storage.editing;
        storage.selected = null;
    } else {
        const match = /^(app|delete)-([a-f0-9]{32})$/.exec(id || "");
        const appId = match && match[2];
        if (!storage.order.includes(appId)) return render(state);
        if (match[1] === "delete") {
            if (storage.editing && state.supportsRemoval) return removeLocalApps(state, [appId]);
        } else if (!storage.editing) {
            return { ...render(state), launchApp: appId };
        } else if (!storage.selected || storage.selected === appId) {
            storage.selected = storage.selected ? null : appId;
        } else {
            const from = storage.order.indexOf(storage.selected);
            const to = storage.order.indexOf(appId);
            storage.order.splice(from, 1);
            storage.order.splice(to, 0, storage.selected);
            storage.selected = null;
        }
    }
    return render(state);
}
