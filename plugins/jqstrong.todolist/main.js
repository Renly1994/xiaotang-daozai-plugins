// 简易待办 · 岛仔插件入口
// 宿主每次调用都从头运行，待办与编号保存在返回的 storage 里。

var STORAGE_VERSION = 2;
var MAX_ITEMS = 20;
var ROW_MIN_H = 34;
var LINE_H = 20;
var LIST_TOP = 76;
var CLIP_TOP = 70;
var VIEW_H = 260;
var TEXT_X = 31;
var TEXT_W = 344;
var WRAP_W = 310;
var TEXT_BUDGET = 1500;
var MAX_LINES = 10;
var ACCENT = "#2E8F86";
var DEFAULT_TITLE = "待办";
// 岛上常驻位支持的宿主内置图标。
var PINNED_ICONS = ["clock", "chart", "coin", "calendar", "cup", "cloud"];
// 宿主会把 status.fields[].label 当作输入框的悬停提示，接口不允许留空；
// 用零宽空格让它不显示任何文字。
var INVISIBLE_LABEL = "\u200b";

function asText(value) {
    if (typeof value === "string") return value;
    if (value === null || value === undefined) return "";
    return String(value);
}

// 去掉控制字符并压缩空白，保证展示文字能通过宿主校验。
function clean(value) {
    return asText(value)
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function clip(value, max) {
    var chars = Array.from(asText(value));
    if (chars.length <= max) return chars.join("");
    return chars.slice(0, max).join("");
}

// 读取上次保存的数据；列表按存储顺序展示，旧版数据迁移成「未完成在前、新的在上」。
function loadState(storage) {
    var items = [];
    var maxId = 0;
    var rawItems = storage && Array.isArray(storage.items) ? storage.items : [];
    for (var i = 0; i < rawItems.length; i++) {
        var raw = rawItems[i];
        if (!raw || typeof raw !== "object") continue;
        var name = clean(raw.text);
        var id = Number(raw.id);
        if (!Number.isInteger(id) || id <= 0 || !name) continue;
        items.push({ id: id, text: clip(name, 200), done: raw.done === true });
        if (id > maxId) maxId = id;
    }
    if (!(storage && storage.v === STORAGE_VERSION)) {
        var pending = [];
        var done = [];
        for (var j = 0; j < items.length; j++) {
            if (items[j].done) done.push(items[j]);
            else pending.push(items[j]);
        }
        pending.sort(function (a, b) { return b.id - a.id; });
        done.sort(function (a, b) { return b.id - a.id; });
        items = pending.concat(done);
    }
    while (items.length > MAX_ITEMS) {
        var oldestDone = null;
        var oldest = null;
        for (var k = 0; k < items.length; k++) {
            if (oldest === null || items[k].id < oldest.id) oldest = items[k];
            if (items[k].done && (oldestDone === null || items[k].id < oldestDone.id)) oldestDone = items[k];
        }
        var drop = oldestDone || oldest;
        items = items.filter(function (item) { return item !== drop; });
    }
    var nextId = Number(storage && storage.nextId);
    if (!Number.isInteger(nextId) || nextId <= maxId) nextId = maxId + 1;
    return { items: items, nextId: nextId };
}

function countsOf(items) {
    var pending = 0;
    var done = 0;
    for (var i = 0; i < items.length; i++) {
        if (items[i].done) done++;
        else pending++;
    }
    return { pending: pending, done: done };
}

// 未完成的按手动顺序在前，已完成的按原顺序排在后面。
function orderedItems(items) {
    var pending = [];
    var done = [];
    for (var i = 0; i < items.length; i++) {
        if (items[i].done) done.push(items[i]);
        else pending.push(items[i]);
    }
    return pending.concat(done);
}

// 按 14px 字号估算字宽，略偏大以留出安全余量。
function charWidth(ch) {
    return ch.charCodeAt(0) > 0x2e7f ? 14.6 : 8.0;
}

function charsWidth(chars) {
    var width = 0;
    for (var i = 0; i < chars.length; i++) width += charWidth(chars[i]);
    return width;
}

// 按宽度折行；英文尽量在空格处断开。
function wrapChars(chars, maxWidth) {
    var lines = [];
    var start = 0;
    while (start < chars.length) {
        var width = 0;
        var lastSpace = -1;
        var index = start;
        while (index < chars.length) {
            var next = width + charWidth(chars[index]);
            if (next > maxWidth) break;
            width = next;
            if (chars[index] === " ") lastSpace = index;
            index++;
        }
        if (index >= chars.length) {
            lines.push(chars.slice(start).join(""));
            break;
        }
        var end = index;
        var resume = index;
        if (lastSpace > start && lastSpace - start >= 4) {
            end = lastSpace;
            resume = lastSpace + 1;
        }
        lines.push(chars.slice(start, end).join(""));
        start = resume;
        while (start < chars.length && chars[start] === " ") start++;
    }
    if (!lines.length) lines.push("");
    return lines;
}

function buildRows(items, pendingCount) {
    var allowance = items.length ? Math.max(24, Math.floor(TEXT_BUDGET / items.length)) : 0;
    var nodes = [];
    var top = LIST_TOP;
    var pendingIndex = 0;
    for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var chars = Array.from(clean(item.text));
        var truncated = false;
        if (chars.length > allowance) {
            chars = chars.slice(0, Math.max(1, allowance - 1));
            truncated = true;
        }
        var lines = wrapChars(chars, WRAP_W);
        if (lines.length > MAX_LINES) {
            lines = lines.slice(0, MAX_LINES);
            truncated = true;
        }
        if (truncated) lines[lines.length - 1] += "…";

        var rowH = Math.max(ROW_MIN_H, lines.length * LINE_H + 14);
        nodes.push({
            rect: [0, top, 344, rowH],
            r: 8,
            hit: { action: "item-" + item.id },
            hover: { fill: "#8080801F" }
        });
        var cy = top + 17;
        if (item.done) {
            nodes.push({ circle: [16, cy, 8], fill: ACCENT });
            nodes.push({
                path: "M11.6 " + cy + " L14.6 " + (cy + 3) + " L21 " + (cy - 4.5),
                stroke: "#FFFFFF",
                width: 2,
                cap: "round"
            });
        } else {
            nodes.push({ circle: [16, cy, 8], stroke: "$muted", width: 1.5 });
        }
        for (var j = 0; j < lines.length; j++) {
            var base = top + 21 + j * LINE_H;
            nodes.push({
                text: lines[j],
                at: [TEXT_X, base],
                size: 14,
                fill: item.done ? "$muted" : "$text",
                max_width: TEXT_W,
                lines: 1
            });
            if (item.done) {
                var lineWidth = charsWidth(Array.from(lines[j]));
                nodes.push({
                    line: [TEXT_X, base - 4.5, TEXT_X + lineWidth, base - 4.5],
                    stroke: "$muted",
                    width: 1
                });
            }
        }
        // 未完成的条目右侧并排两枚小箭头（上移 / 下移），无背景、无悬停装饰。
        if (!item.done) {
            if (pendingCount > 1) {
                var canUp = pendingIndex > 0;
                var canDown = pendingIndex < pendingCount - 1;
                nodes.push({
                    path: "M356 " + (cy + 2.5) + " L361 " + (cy - 2.5) + " L366 " + (cy + 2.5),
                    stroke: canUp ? "$dim" : "$track",
                    width: 1.4,
                    cap: "round"
                });
                nodes.push({
                    path: "M370 " + (cy - 2.5) + " L375 " + (cy + 2.5) + " L380 " + (cy - 2.5),
                    stroke: canDown ? "$dim" : "$track",
                    width: 1.4,
                    cap: "round"
                });
                if (canUp) {
                    nodes.push({ rect: [350, cy - 9, 17, 18], hit: { action: "up-" + item.id } });
                }
                if (canDown) {
                    nodes.push({ rect: [367, cy - 9, 17, 18], hit: { action: "down-" + item.id } });
                }
            }
            pendingIndex++;
        }
        top += rowH;
    }
    return { nodes: nodes, height: top - LIST_TOP };
}

function buildStatus(state, settings, options) {
    var counts = countsOf(state.items);
    var field = { key: "text", label: INVISIBLE_LABEL, max: 200 };
    if (options && options.draft) field.value = clip(options.draft, 200);
    return {
        state: counts.pending ? "running" : (state.items.length ? "succeeded" : "idle"),
        label: clip(clean(settings && settings.title) || DEFAULT_TITLE, 40),
        fields: [field],
        actions: [{ id: "add", label: "添加" }]
    };
}

function buildCanvas(state, options) {
    var counts = countsOf(state.items);
    var items = orderedItems(state.items);
    var nodes = [];

    // 列表：高度超过可视区时由宿主画布滚动区接管滚轮，不再切页。
    var list = buildRows(items, counts.pending);
    var viewport = Math.min(list.height, VIEW_H);
    var canvasHeight = LIST_TOP + viewport + 4;
    if (list.height > 0) {
        nodes.push({
            id: "list",
            group: list.nodes,
            clip: [0, CLIP_TOP, 387, canvasHeight - CLIP_TOP],
            scroll: { axis: "y", content: (LIST_TOP - CLIP_TOP) + list.height + 4 }
        });
    }

    // 顶部摘要与「清空已完成」。
    var summary;
    var hint = options && options.hint;
    if (hint) summary = hint;
    else if (!items.length) summary = "还没有待办";
    else if (!counts.pending) summary = "全部完成 · 共 " + items.length + " 项";
    else summary = counts.pending + " 项未完成" + (counts.done ? " · " + counts.done + " 项已完成" : "");
    if (items.length >= MAX_ITEMS) summary += " · 已满";
    nodes.push({
        text: summary,
        at: [14, 15],
        size: 12,
        fill: hint ? "#C9903F" : "$muted",
        max_width: 262,
        lines: 1
    });
    nodes.push({ circle: [4, 10, 2.2], fill: "#2E8F86" });

    if (counts.done) {
        nodes.push({ rect: [287, -2, 100, 24], r: 6, hit: { action: "clear_done" }, hover: { fill: "#8080801F" } });
        nodes.push({ text: "清空已完成", at: [329, 15], size: 11.5, fill: "$muted" });
    }

    // 输入框和「添加」按钮；输入区由宿主的画布输入框覆盖绘制。
    nodes.push({ rect: [0, 26, 387, 40], r: 12, fill: "#00000066", stroke: "#FFFFFF1F", width: 1 });
    nodes.push({ rect: [312, 32, 60, 28], r: 9, fill: ACCENT, hit: { action: "add" }, hover: { opacity: 0.85 } });
    nodes.push({ text: "添加", at: [330, 50], size: 12, weight: 600, fill: "#FFFFFF" });

    return { height: canvasHeight, nodes: nodes };
}

function buildPinned(input, settings, items) {
    var counts = countsOf(items);
    var config = settings || {};
    var showText = config.pinned_text !== "false";
    var showCount = config.pinned_count !== "false";
    var icon = asText(config.pinned_icon);
    if (PINNED_ICONS.indexOf(icon) < 0) icon = "none";

    var title = clip(clean(config.title) || DEFAULT_TITLE, 12);
    var pinned = {};
    // 文本必填；关掉名称时用零宽空格占位，宿主仍能通过校验。
    pinned.text = showText ? title : INVISIBLE_LABEL;
    if (showCount && items.length) pinned.value = counts.pending ? counts.pending + " 项" : "已完成";
    if (icon !== "none") pinned.icon = icon;
    // 三项都关掉时兜底显示名称，避免胶囊完全空白。
    if (!showText && icon === "none" && !showCount) pinned.text = title;
    if (input && input.supports_pinned_primary === true) {
        pinned.primary = { view: "todo" };
    }
    return pinned;
}

function render(input, state, options) {
    var settings = (input && input.settings) || {};
    return {
        status: buildStatus(state, settings, options),
        canvas: buildCanvas(state, options),
        pinned: buildPinned(input, settings, state.items),
        storage: { v: STORAGE_VERSION, items: state.items, nextId: state.nextId }
    };
}

function refresh(input) {
    input = input || {};
    return render(input, loadState(input.storage), null);
}

// 把某条未完成事项与相邻的未完成事项交换位置。
function movePending(state, id, delta) {
    var pending = [];
    for (var i = 0; i < state.items.length; i++) {
        if (!state.items[i].done) pending.push(state.items[i]);
    }
    var index = -1;
    for (var j = 0; j < pending.length; j++) if (pending[j].id === id) index = j;
    var target = index + delta;
    if (index < 0 || target < 0 || target >= pending.length) return;
    var left = state.items.indexOf(pending[index]);
    var right = state.items.indexOf(pending[target]);
    var swap = state.items[left];
    state.items[left] = state.items[right];
    state.items[right] = swap;
}

function action(input) {
    input = input || {};
    var state = loadState(input.storage);
    var act = input.action || {};
    var id = asText(act.id);
    var form = act.form && typeof act.form === "object" ? act.form : {};
    var draft = clean(form.text);
    var hint = "";
    var keepDraft = false;

    function addItem() {
        state.items.unshift({ id: state.nextId++, text: clip(draft, 200), done: false });
    }

    if (id === "add") {
        if (!draft) {
            keepDraft = true;
        } else if (state.items.length < MAX_ITEMS) {
            addItem();
        } else {
            // 满额时不自动删除任何待办：保留输入，提示用户先腾出位置。
            var fullCounts = countsOf(state.items);
            hint = fullCounts.done
                ? "已满 " + MAX_ITEMS + " 条 · 先清空已完成"
                : "已满 " + MAX_ITEMS + " 条 · 勾选一条再清空";
            keepDraft = true;
        }
    } else if (id === "clear_done") {
        state.items = state.items.filter(function (item) { return !item.done; });
        keepDraft = true;
    } else if (id.indexOf("up-") === 0) {
        movePending(state, Number(id.slice(3)), -1);
        keepDraft = true;
    } else if (id.indexOf("down-") === 0) {
        movePending(state, Number(id.slice(5)), 1);
        keepDraft = true;
    } else if (id.indexOf("item-") === 0) {
        var targetId = Number(id.slice(5));
        for (var j = 0; j < state.items.length; j++) {
            if (state.items[j].id === targetId) {
                state.items[j].done = !state.items[j].done;
                break;
            }
        }
        keepDraft = true;
    } else {
        keepDraft = true;
    }

    return render(input, state, { hint: hint, draft: keepDraft ? draft : "" });
}
