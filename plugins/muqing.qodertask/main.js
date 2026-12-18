/*!
 * Qoder 任务监控 (muqing.qodertask) — main.js
 *
 * MIT License
 *
 * Copyright (c) 2026 muqing
 * Copyright (c) 2026 小唐的Token and Daozai contributors
 *   (portions adapted from "yzq.codextask · Codex 任务监控" by 小叶不想敲代码,
 *    https://github.com/Renly1994/xiaotang-daozai-plugins/tree/main/plugins/yzq.codextask)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * 说明：
 * - 岛仔 QuickJS 调用 refresh / action；Node 只读桥接需手动启动、Ctrl+C 停止：
 *     node main.js --bridge [--home <Qoder数据目录>] [--port <端口>] [--token-file <配对凭据文件>]
 *   默认目录为 QODER_HOME 或 ~/.qoder-cn，默认端口 17864。
 *   桥接默认要求 Bearer 配对凭据（QODER_BRIDGE_TOKEN 或 ~/.daozai-qoder-bridge/token，首次启动自动生成）；
 *   岛仔通过 loopbackBearer 授权在 GET/POST 中注入该请求头，未授权的本机请求返回 401。
 * - 只读 projects 下最近 45 天更新的会话 JSONL（最多 48 个文件、64 个项目目录），不读取 .auth、settings.json 或 IDE 数据库。
 * - 响应只含会话标识、项目短名、状态与时间、模型名、Token/credits 统计与完成事件；不含消息正文、工具参数或完整路径。
 * - 预填 http://127.0.0.1:17864/qoder 。只展示任务进度与 Token/credits 用量统计，不展示套餐额度或预算。
 */
var QODER_URL = "http://127.0.0.1:17864/qoder";
var QODER_LOGO_PATH = "M0 -7.4C-4.09 -7.4 -7.4 -4.09 -7.4 0C-7.4 4.09 -4.09 7.4 0 7.4C4.09 7.4 7.4 4.09 7.4 0C7.4 -4.09 4.09 -7.4 0 -7.4Z M4.1 4.1L7.9 7.9";
function qoderLogo(x, y, scale, color, width) {
    return { group: [{ path: QODER_LOGO_PATH, stroke: color, width: width || 2.4, cap: "round" }], scale: scale, translate: [x, y] };
}
function num(v) { return typeof v === "number" && isFinite(v); }
function clean(v, n) { return String(v || "").replace(/[\x00-\x1f]/g, " ").slice(0, n); }
function tokenNumber(v) { return num(v) && v >= 0 ? v : null; }
function normalizeUsage(usage) {
    if (!usage || typeof usage !== 'object') return null;
    var u = {};
    ['inputTokens', 'outputTokens', 'cachedInputTokens', 'totalTokens', 'credits', 'contextRemainingPct'].forEach(function (key) { u[key] = tokenNumber(usage[key]); });
    // input_tokens 已含 cache_read_input_tokens，不能再加一次。
    if (u.totalTokens === null && u.inputTokens !== null && u.outputTokens !== null) u.totalTokens = u.inputTokens + u.outputTokens;
    return u;
}
function formatTokens(v) {
    if (tokenNumber(v) === null) return '未知';
    function short(n) { return Math.round(n * 100) / 100; }
    return v >= 1000000000 ? short(v / 1000000000) + 'B' : v >= 1000000 ? short(v / 1000000) + 'M' : v >= 10000 ? short(v / 1000) + 'k' : String(Math.round(v));
}
function formatCredits(v) {
    if (tokenNumber(v) === null) return '未知';
    function short(n) { return Math.round(n * 100) / 100; }
    return v >= 1000000 ? short(v / 1000000) + 'M' : v >= 1000 ? short(v / 1000) + 'k' : String(Math.round(v * 100) / 100);
}
function groupDigits(v) {
    var s = String(Math.round(v)), out = '';
    for (var i = 0; i < s.length; i++) { if (i > 0 && (s.length - i) % 3 === 0) out += ','; out += s.charAt(i); }
    return out;
}
function usageSummary(raw, context) {
    var u = normalizeUsage(raw), c = normalizeUsage(context) || u, has = !!u && u.totalTokens !== null && u.totalTokens > 0;
    var credits = u && u.credits !== null ? u.credits : 0, hit = null, remainingPct = c && c.contextRemainingPct !== null ? Math.round(c.contextRemainingPct * 10) / 10 : null;
    if (u && u.inputTokens > 0 && u.cachedInputTokens !== null && u.cachedInputTokens <= u.inputTokens) hit = Math.round(u.cachedInputTokens / u.inputTokens * 1000) / 10;
    function exact(v) { return tokenNumber(v) === null ? '未知' : groupDigits(v); }
    var text, second;
    if (has) {
        text = '本轮 ' + formatTokens(u.totalTokens) + ' Token · 输入 ' + formatTokens(u.inputTokens) + ' / 输出 ' + formatTokens(u.outputTokens) + (credits > 0 ? ' · ' + formatCredits(credits) + ' 额度' : '');
        second = '缓存 ' + formatTokens(u.cachedInputTokens) + '（' + (hit === null ? '未知' : hit + '%') + '）· 上下文剩 ' + (remainingPct === null ? '未知' : remainingPct + '%');
    } else if (u && credits > 0) {
        text = '本轮 ' + formatCredits(credits) + ' 额度 · Token 未上报';
        second = '上下文剩 ' + (remainingPct === null ? '未知' : remainingPct + '%') + ' · 模型未上报 Token';
    } else {
        text = '本轮暂无用量';
        second = '上下文剩 ' + (remainingPct === null ? '未知' : remainingPct + '%') + ' · 等待本轮用量上报';
    }
    return { text: text, second: second,
        detail: has ? '本轮 ' + exact(u.totalTokens) + ' Token；缓存命中 ' + (hit === null ? '未知' : hit + '%') + '；上下文剩余 ' + (remainingPct === null ? '未知' : remainingPct + '%') + (credits > 0 ? '；' + credits + ' 额度' : '')
            : '本轮 ' + (credits > 0 ? credits + ' 额度，Token 未上报' : '暂无用量') + '；上下文剩余 ' + (remainingPct === null ? '未知' : remainingPct + '%'),
        tokenHint: '本轮 ' + (has ? formatTokens(u.totalTokens) : credits > 0 ? formatCredits(credits) + ' 额度' : '—') + '；输入 ' + (has ? formatTokens(u.inputTokens) : '—') + '；输出 ' + (has ? formatTokens(u.outputTokens) : '—'),
        contextHint: '缓存命中 ' + (hit === null ? '未知' : hit + '%') + '；上下文剩 ' + (remainingPct === null ? '未知' : remainingPct + '%'),
        hit: hit, remainingPct: remainingPct };
}
function timeText(seconds, offset) {
    if (!num(seconds) || seconds <= 0) return "未知";
    var d = new Date(seconds * 1000 + offset * 60000);
    if (!isFinite(d.getTime())) return "未知";
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return pad(d.getUTCMonth() + 1) + "/" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes());
}
function spinningNodes(x, y, id) {
    return [
        { circle: [x, y, 6], stroke: "$track", width: 2 },
        { id: id, group: [{ arc: { c: [0, 0], r: 6, start: -90, sweep: 250 }, stroke: "$accent", width: 2, cap: "round" }],
            translate: [x, y], loop: { kind: "spin", period_ms: 1000 } }
    ];
}
function isRunning(task, now) {
    return task.status === "running" && num(task.updatedAt) && task.updatedAt <= now + 60000 && now - task.updatedAt <= 600000;
}
function completionNotice(old, snapshot, settings, now, warning, feed) {
    var enabled = String(settings['notify-complete'] || 'true') !== 'false';
    var seen = old.completionSeen || {}, nextSeen = Object.create(null), pending = [];
    // 游标以桥接读到事件的顺序前进。日志事件时间可能比上一次刷新时间早。
    var before = old.snapshot, filter = String(settings.project || '').trim().toLowerCase();
    function matches(p) { return !filter || filter === '*' || String(p.project || '').toLowerCase().indexOf(filter) >= 0; }
    if (!warning && before && enabled && feed) {
        var contiguous = before.completionEpoch === feed.epoch && num(before.completionCursor) && feed.cursor >= before.completionCursor;
        var count = contiguous ? feed.cursor - before.completionCursor : feed.events.length;
        feed.events.slice(Math.max(0, feed.events.length - count)).forEach(function (e) {
            if (!e || !e.id || !num(e.at) || e.at > now + 60000 || !matches(e)) return;
            if (!contiguous && (e.at <= before.observedAt || e.at <= (seen[e.id] || 0))) return;
            if (!pending.some(function (p) { return p.id === e.id && p.at === e.at; })) pending.push({ id: clean(e.id, 64), at: e.at, project: clean(e.project, 32) });
        });
    }
    // 首次读取只建立基线。没有事件队列的旧桥接按会话的完成时间兼容。
    snapshot.tasks.forEach(function (t) {
        var at = num(t.completedAt) ? t.completedAt : 0, previous = num(seen[t.id]) ? seen[t.id] : 0;
        nextSeen[t.id] = Math.max(previous, at);
        if (!feed && !warning && before && enabled && at > previous && at <= now + 60000 && at > (before.observedAt || 0)
            && matches(t) && !pending.some(function (p) { return p.id === t.id && p.at === at; })) pending.push({ id: t.id, at: at, project: t.project });
    });
    if (warning) nextSeen = seen;
    // 常驻提示与页面提示共用本轮新读到的完成事件。
    var fresh = enabled && !warning ? pending.filter(function (p) { return num(p.at) && now - p.at <= 3600000; }) : [];
    var latest = fresh.reduce(function (last, p) { return !last || p.at > last.at ? p : last; }, null);
    return { completionSeen: nextSeen, count: fresh.length, latest: latest };
}
function taskState(task, now, offline) {
    if (offline && task.status === 'running') return { text: '状态待确认', state: 'paused', color: '$muted' };
    if (task.status === 'running') return isRunning(task, now)
        ? { text: '进行中', state: 'running', color: '$accent' }
        : { text: '长时间无更新', state: 'paused', color: '$muted' };
    if (task.status === 'completed') return { text: '已完成', state: 'succeeded', color: '#78C99C' };
    if (task.status === 'interrupted') return { text: '已中断', state: 'error', color: '#EC927A' };
    if (task.status === 'waiting') return { text: '等待确认', state: 'paused', color: '#E8B66A' };
    return { text: '状态未知', state: 'idle', color: '$muted' };
}
function textNode(text, x, y, size, color, width) {
    return { text: clean(text, 120), at: [x, y], size: size, fill: color || '$text', max_width: width || 360 };
}
function statusIcon(task, x, y, now, offline) {
    var info = taskState(task, now, offline);
    if (info.state === 'running') return spinningNodes(x, y, 'running-' + shortKey(task.id));
    if (info.state === 'succeeded') return [{ path: 'M' + (x - 5) + ' ' + y + 'L' + (x - 1) + ' ' + (y + 4) + 'L' + (x + 6) + ' ' + (y - 5), stroke: info.color, width: 2, cap: 'round' }];
    if (info.state === 'error') return [{ path: 'M' + (x - 4) + ' ' + (y - 4) + 'L' + (x + 4) + ' ' + (y + 4) + 'M' + (x + 4) + ' ' + (y - 4) + 'L' + (x - 4) + ' ' + (y + 4), stroke: info.color, width: 2, cap: 'round' }];
    return [{ circle: [x, y, 5], stroke: info.color, width: 2 }];
}
function pinOutput(running, pin, offline, title, now, appearance) {
    appearance = appearance || {};
    var pinWidth = appearance.pinWidth || 132, pinSize = appearance.pinSize || 11;
    if (!pin && !running) return null;
    var nodes = [{ circle: [11, 11, 9], stroke: offline ? '$muted' : '$track', width: 2 }], binds = {};
    var start = Math.floor((num(now) ? now : Date.now()) / 1000);
    if (running) {
        // 跨越后台刷新间隔。三层角度叠加，4 秒一圈，刷新时保持相位。
        binds.spin = { progress: [start, start + 66] };
        var ring = { arc: { c: [0, 0], r: 9, start: -90, sweep: 280 }, stroke: '$accent', width: 2, cap: 'round' };
        var angle = (start % 4) * 30 - 360;
        for (var i = 0; i < 3; i++) ring = { group: [ring], rotate: { bind: 'spin', map: [angle, angle + 1980] } };
        ring.id = 'pinned-qoder-running'; ring.translate = [11, 11]; nodes.push(ring);
    }
    nodes.push(qoderLogo(11, 11, offline ? 0.72 : 0.82, offline ? '$muted' : '$text', 2));
    nodes.push(textNode(clean(title, 10) + (offline ? ' 离线' : running ? ' 运行中' : ' 空闲'), 27, 11 + pinSize / 3, pinSize, '$text', pinWidth - 28));
    return { canvas: { width: pinWidth, binds: binds, nodes: nodes } };
}
var STYLE_FIELDS = [{"key":"text-size","label":"任务字号","group":"text","min":10,"max":22,"step":1,"default":"14","unit":"px"},{"key":"title-size","label":"标题字号","group":"text","min":12,"max":26,"step":1,"default":"18","unit":"px"},{"key":"detail-size","label":"说明字号","group":"text","min":8,"max":16,"step":1,"default":"10","unit":"px"},{"key":"padding","label":"左右留白","group":"layout","min":0,"max":24,"step":1,"default":"8","unit":"px"},{"key":"row-height","label":"任务行高","group":"layout","min":44,"max":120,"step":1,"default":"64","unit":"px"},{"key":"block-gap","label":"区块间距","group":"layout","min":0,"max":24,"step":1,"default":"8","unit":"px"},{"key":"corner-radius","label":"卡片圆角","group":"layout","min":0,"max":24,"step":1,"default":"14","unit":"px"},{"key":"panel-height","label":"面板高度","group":"shape","min":180,"max":360,"step":1,"default":"360","unit":"px"},{"key":"stroke-width","label":"图形线宽","group":"shape","min":1,"max":8,"step":1,"default":"4","unit":"px"},{"key":"font-weight","label":"文字字重","group":"text","default":"400","values":["400","600","700"],"labels":["常规","中等","粗体"]},{"key":"pinned-text-size","label":"常驻字号","group":"text","min":9,"max":14,"step":1,"default":"11","unit":"px"},{"key":"pinned-width","label":"常驻长度","group":"layout","min":96,"max":156,"step":1,"default":"132","unit":"px"}];
var COLOR_TARGETS = [['accent-color', '强调', '#8FA2FF'], ['text-color', '正文', '#F1F3F8'], ['secondary-color', '说明', '#9BA4B4'], ['card-color', '卡片', '#242832'], ['background-color', '底色', '#191C24'], ['success-color', '完成', '#78C99C'], ['warning-color', '警告', '#F0AC83']];
function styleField(key) { return STYLE_FIELDS.filter(function (f) { return f.key === key; })[0]; }
function styleValue(field, value) {
    if (field.values) return field.values.indexOf(String(value)) >= 0 ? String(value) : field.default;
    var n = (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
    if (!isFinite(n)) n = Number(field.default);
    return String(Math.max(field.min, Math.min(field.max, field.min + Math.round((n - field.min) / field.step) * field.step)));
}
function copyStyles(values) { var result = {}; STYLE_FIELDS.forEach(function (f) { if (values && Object.prototype.hasOwnProperty.call(values, f.key)) result[f.key] = styleValue(f, values[f.key]); }); return result; }
function styleActions(input, old, settings) {
    var saved = copyStyles(old.customStyle), base = {}, editor = null, id = input.action && input.action.id || '', toggle = String(settings['style-editor']) === 'true';
    STYLE_FIELDS.forEach(function (f) { base[f.key] = styleValue(f, settings[f.key] === undefined ? f.default : settings[f.key]); });
    function open() { var values = {}; STYLE_FIELDS.forEach(function (f) { values[f.key] = saved[f.key] === undefined ? base[f.key] : saved[f.key]; }); return { selected: 'text-size', values: values, dirty: {}, full: false }; }
    if (old.styleEditor && styleField(old.styleEditor.selected)) {
        editor = open(); editor.selected = old.styleEditor.selected; editor.full = old.styleEditor.full === true;
        var draft = copyStyles(old.styleEditor.values); Object.keys(draft).forEach(function (key) { editor.values[key] = draft[key]; });
        STYLE_FIELDS.forEach(function (f) { if (old.styleEditor.dirty && old.styleEditor.dirty[f.key] === true) editor.dirty[f.key] = true; });
    }
    if (id === 'edit-style' || toggle && !old.styleEditorToggle) editor = open();
    if (editor) {
        var selected = styleField(editor.selected), match = id.match(/^style-group-(text|layout|shape)$/);
        if (match) editor.selected = STYLE_FIELDS.filter(function (f) { return f.group === match[1]; })[0].key;
        match = id.match(/^style-field-([a-z-]+)$/);
        if (match && styleField(match[1])) editor.selected = match[1];
        selected = styleField(editor.selected);
        var value = editor.values[selected.key], index = selected.values ? selected.values.indexOf(value) : Number(value), changed = false;
        match = id.match(/^style-set-(\d{1,2})$/);
        if (match && Number(match[1]) <= 24) {
            var ratio = Number(match[1]) / 24;
            value = selected.values ? selected.values[Math.round(ratio * (selected.values.length - 1))] : styleValue(selected, selected.min + ratio * (selected.max - selected.min)); changed = true;
        }
        if (id === 'style-minus' || id === 'style-plus') {
            var direction = id === 'style-plus' ? 1 : -1;
            value = selected.values ? selected.values[Math.max(0, Math.min(selected.values.length - 1, index + direction))] : styleValue(selected, index + direction * selected.step); changed = true;
        }
        if (id === 'style-reset') { value = selected.default; changed = true; }
        if (changed) { editor.values[selected.key] = value; editor.dirty[selected.key] = true; }
        if (id === 'style-reset-all') STYLE_FIELDS.forEach(function (f) { editor.values[f.key] = f.default; editor.dirty[f.key] = true; });
        if (id === 'style-preview') editor.full = true;
        if (id === 'style-back') editor.full = false;
        if (id === 'style-save') {
            STYLE_FIELDS.forEach(function (f) { if (editor.dirty[f.key]) { if (editor.values[f.key] === base[f.key]) delete saved[f.key]; else saved[f.key] = editor.values[f.key]; } });
            editor = null;
        }
        if (id === 'style-cancel') editor = null;
    }
    return { saved: saved, editor: editor, toggle: toggle };
}
function previewNodes(nodes) {
    return (nodes || []).map(function (node) { var copy = {}; Object.keys(node).forEach(function (key) { if (key !== 'hit') copy[key] = node[key]; }); if (node.group) copy.group = previewNodes(node.group); return copy; });
}
function renderStyleEditor(editor, model) {
    var selected = styleField(editor.selected), settings = {}, nodes = [], binds = {}, now = model.now;
    Object.keys(model.settings).forEach(function (k) { settings[k] = model.settings[k]; });
    Object.keys(editor.values).forEach(function (k) { settings[k] = editor.values[k]; });
    var a = readAppearance(settings), sample = !model.snapshot, previewModel = {};
    Object.keys(model).forEach(function (k) { previewModel[k] = model[k]; }); previewModel.settings = settings;
    if (sample) {
        var sampleUsage = { inputTokens: 18400, outputTokens: 1200, cachedInputTokens: 17100, totalTokens: 19600, credits: 0.42, contextRemainingPct: 86.4 };
        var task = { id: 'style-preview-task', key: 'style-preview-task', project: 'Qoder 示例', status: 'running', updatedAt: now, model: 'qmodel', turnUsage: sampleUsage, usage: sampleUsage, usageAt: now };
        previewModel.snapshot = { observedAt: now, error: '', tasks: [task] };
        previewModel.tasks = [task]; previewModel.allTasks = [task]; previewModel.warning = ''; previewModel.unconfigured = false;
        previewModel.stats = null; previewModel.alert = null; previewModel.page = 0;
    }
    previewModel.binds = binds;
    var preview = renderModule(previewModel), previewCanvas = preview.canvas, previewWidth = 387, label = sample ? '示例预览' : '效果预览';
    if (!editor.full && selected.key.indexOf('pinned-') === 0) {
        var pin = pinOutput(1, true, false, model.title, now, a);
        previewCanvas = { height: 60, nodes: [{ rect: [8, 13, a.pinWidth + 8, 34], r: 17, fill: '$card', stroke: '$accent', width: 1 }, { group: pin.canvas.nodes, translate: [12, 19] }] };
        binds = pin.canvas.binds; label = '常驻预览（运行示例）';
    }
    function button(action, text, x, y, w, h, active) {
        nodes.push({ rect: [x, y, w, h], r: 6, fill: active ? '$track' : '$card', stroke: active ? '$accent' : undefined, width: 1, hit: { action: action } });
        var textNodeValue = textNode(text, x + w / 2, y + h / 2 + 4, 11, active ? '$accent' : '$text', w - 6); textNodeValue.align = 'center'; textNodeValue.weight = 400; nodes.push(textNodeValue);
    }
    nodes.push(textNode(editor.full ? '效果预览 · 未保存' : '样式调节', 14, 24, 17, '$text', 265)); button('style-cancel', '返回', 326, 5, 47, 26, false);
    if (!editor.full) nodes.push(textNode('点击取值 · 左右微调', 110, 23, 9, '$muted', 200));
    if (!editor.full) {
        [['text', '文字'], ['layout', '布局与长度'], ['shape', '面板与图形']].forEach(function (group, i) { button('style-group-' + group[0], group[1], 14 + i * 122, 38, 115, 23, selected.group === group[0]); });
        STYLE_FIELDS.filter(function (f) { return f.group === selected.group; }).forEach(function (f, i) { button('style-field-' + f.key, f.label, 14 + i % 3 * 122, 69 + Math.floor(i / 3) * 26, 115, 22, selected.key === f.key); });
        var raw = editor.values[selected.key], index = selected.values ? selected.values.indexOf(raw) : Number(raw), ratio = selected.values ? index / (selected.values.length - 1) : (index - selected.min) / (selected.max - selected.min);
        nodes.push(textNode(selected.label, 14, 140, 12, '$text', 245)); var current = textNode(selected.values ? selected.labels[index] : raw + ' ' + selected.unit, 373, 140, 12, '$accent', 120); current.align = 'right'; nodes.push(current);
        button('style-minus', '−', 14, 151, 28, 26, false); button('style-plus', '+', 284, 151, 28, 26, false); button('style-reset', '默认', 324, 151, 49, 26, false);
        nodes.push({ rect: [54, 162, 218, 5], r: 2.5, fill: '$track' }); if (ratio > 0) nodes.push({ rect: [54, 162, 218 * ratio, 5], r: 2.5, fill: '$accent' });
        nodes.push({ circle: [54 + 218 * ratio, 164.5, 8], fill: '$card', stroke: '$text', width: 1.2 });
        for (var i = 0; i < 25; i++) nodes.push({ rect: [54 + i * 218 / 25, 151, 218 / 25, 26], fill: '#00000000', hit: { action: 'style-set-' + i } });
        nodes.push(textNode(selected.values ? selected.labels[0] : String(selected.min), 54, 189, 9, '$muted', 80)); var max = textNode(selected.values ? selected.labels[selected.labels.length - 1] : String(selected.max), 272, 189, 9, '$muted', 80); max.align = 'right'; nodes.push(max);
        nodes.push(textNode(label, 14, 210, 11, '$muted', 248)); button('style-preview', '完整预览', 270, 195, 103, 23, false);
    }
    var top = editor.full ? 40 : 220, height = editor.full ? 278 : 96, scale = 359 / previewWidth;
    nodes.push({ rect: [14, top, 359, height], r: 8, fill: '$bg', stroke: '$track', width: 1 });
    nodes.push({ id: editor.full ? 'style-full-preview' : 'style-inline-preview-' + selected.key, group: [{ group: previewNodes(previewCanvas.nodes), scale: scale }], translate: [14, top], clip: [0, 0, 359, height], scroll: { axis: 'y', content: Math.max(height, previewCanvas.height * scale) } });
    button(editor.full ? 'style-back' : 'style-reset-all', editor.full ? '返回调节' : '恢复全部默认', 14, 326, 114, 27, false); button('style-cancel', '取消', 138, 326, 110, 27, false); button('style-save', '保存', 258, 326, 115, 27, true);
    return styleOutput({ status: { state: 'idle', label: '样式调节', summary: '点击滑动条取值，左右按钮微调', note: '预览不改变已保存设置；恢复默认仅重置本面板参数，保存后生效。' }, canvas: { height: 358, binds: binds, nodes: nodes }, pinned: null }, readAppearance(model.settings));
}
function copyColors(value) { var result = {}; COLOR_TARGETS.forEach(function (t) { if (value && Object.prototype.hasOwnProperty.call(value, t[0])) { var c = value[t[0]]; if (c === null || typeof c === 'string' && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(c)) result[t[0]] = c; } }); return result; }
function rgbaColor(value) { var s = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(value || '') ? value : '#8FA2FF'; return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), s.length === 9 ? parseInt(s.slice(7, 9), 16) : 255]; }
function colorHex(rgba) { function hex(v) { return ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2); } return '#' + rgba.slice(0, 3).map(hex).join('') + (rgba[3] === 255 ? '' : hex(rgba[3])); }
function rgbHsv(rgba, previous) { var r = rgba[0] / 255, g = rgba[1] / 255, b = rgba[2] / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, h = previous || 0; if (d) { h = max === r ? 60 * ((g - b) / d % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4); if (h < 0) h += 360; } return [h, max === 0 ? 0 : d / max, max]; }
function hsvRgb(h, s, v, alpha) { h = ((h % 360) + 360) % 360; var c = v * s, x = c * (1 - Math.abs(h / 60 % 2 - 1)), m = v - c, rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return rgb.map(function (n) { return Math.round((n + m) * 255); }).concat([alpha === undefined ? 255 : alpha]); }
function editorSeed(target, colors, settings) { var item = COLOR_TARGETS.filter(function (t) { return t[0] === target; })[0] || COLOR_TARGETS[0]; var local = {}; Object.keys(settings).forEach(function (k) { local[k] = settings[k]; }); local.__colors = colors; return rgbaColor(colorSetting(local, item[0], item[2])); }
function colorActions(input, old, settings) {
    var colors = copyColors(old.customColors), editor = null, toggle = String(settings['color-editor']) === 'true', id = input.action && input.action.id || '';
    if (old.colorEditor && COLOR_TARGETS.some(function (t) { return t[0] === old.colorEditor.target; })) {
        editor = { target: old.colorEditor.target, colors: copyColors(old.colorEditor.colors), rgba: rgbaColor(colorHex(Array.isArray(old.colorEditor.rgba) && old.colorEditor.rgba.length === 4 ? old.colorEditor.rgba : [143, 162, 255, 255])), hue: num(old.colorEditor.hue) ? old.colorEditor.hue : 0, step: old.colorEditor.step === 16 ? 16 : 1 };
    }
    if (id === 'edit-colors' || toggle && !old.colorEditorToggle) { var rgba = editorSeed('accent-color', colors, settings); editor = { target: 'accent-color', colors: copyColors(colors), rgba: rgba, hue: rgbHsv(rgba)[0], step: 1 }; }
    if (editor) {
        var match = id.match(/^pick-target-(\d)$/);
        if (match && COLOR_TARGETS[Number(match[1])]) { editor.target = COLOR_TARGETS[Number(match[1])][0]; editor.rgba = editorSeed(editor.target, editor.colors, settings); editor.hue = rgbHsv(editor.rgba)[0]; }
        var changed = false;
        match = id.match(/^pick-hue-(\d{1,2})$/);
        if (match && Number(match[1]) < 12) { var hsv = rgbHsv(editor.rgba, editor.hue); editor.hue = Number(match[1]) * 30; editor.rgba = hsvRgb(editor.hue, hsv[1], hsv[2], editor.rgba[3]); changed = true; }
        match = id.match(/^pick-sv-([0-5])-([0-4])$/);
        if (match) { editor.rgba = hsvRgb(editor.hue, Number(match[1]) / 5, 1 - Number(match[2]) / 4, editor.rgba[3]); changed = true; }
        match = id.match(/^pick-([rgba])-(plus|minus)$/);
        if (match) { var channel = 'rgba'.indexOf(match[1]), direction = match[2] === 'plus' ? 1 : -1;
            if (channel === 3) { var percent = Math.round(editor.rgba[3] / 255 * 100); percent = Math.max(0, Math.min(100, percent + direction * (editor.step === 16 ? 10 : 1))); editor.rgba[3] = Math.round(percent / 100 * 255); }
            else editor.rgba[channel] = Math.max(0, Math.min(255, editor.rgba[channel] + direction * editor.step));
            editor.hue = rgbHsv(editor.rgba, editor.hue)[0]; changed = true;
        }
        if (changed) editor.colors[editor.target] = colorHex(editor.rgba);
        if (id === 'pick-step') editor.step = editor.step === 1 ? 16 : 1;
        if (id === 'pick-reset') { editor.colors[editor.target] = null; editor.rgba = editorSeed(editor.target, editor.colors, settings); editor.hue = rgbHsv(editor.rgba)[0]; }
        if (id === 'pick-save') { colors = copyColors(editor.colors); editor = null; }
        if (id === 'pick-cancel') editor = null;
    }
    return { colors: colors, editor: editor, toggle: toggle };
}
function renderColorEditor(editor) {
    var nodes = [], hsv = rgbHsv(editor.rgba, editor.hue), hex = colorHex(editor.rgba);
    function button(id, label, x, y, w, h, active) { nodes.push({ rect: [x, y, w, h], r: 6, fill: active ? '$track' : '$card', stroke: active ? '$accent' : undefined, width: 1, hit: { action: id } }); var text = textNode(label, x + w / 2, y + h / 2 + 4, 11, active ? '$accent' : '$text', w - 8); text.align = 'center'; nodes.push(text); }
    nodes.push(textNode('自定义颜色', 14, 23, 17, '$text', 180)); button('pick-step', editor.step === 1 ? '微调 ±1' : '快速 ±16', 208, 4, 104, 26, false); button('pick-cancel', '返回', 326, 4, 47, 26, false);
    COLOR_TARGETS.forEach(function (t, i) { button('pick-target-' + i, t[1], 14 + i % 4 * 90, 36 + Math.floor(i / 4) * 26, 84, 22, t[0] === editor.target); });
    // 宿主动作只提供动作ID；渐变区域划分为点击采样区，RGB按钮可继续精确微调。
    nodes.push({ rect: [14, 94, 230, 112], fill: { linear: [[14, 94], [244, 94]], stops: [[0, '#ffffff'], [1, colorHex(hsvRgb(editor.hue, 1, 1))]] } });
    nodes.push({ rect: [14, 94, 230, 112], fill: { linear: [[14, 94], [14, 206]], stops: [[0, '#00000000'], [1, '#000000']] } });
    for (var col = 0; col < 6; col++) for (var row = 0; row < 5; row++) nodes.push({ rect: [14 + col * 230 / 6, 94 + row * 112 / 5, 230 / 6, 112 / 5], fill: '#00000000', hit: { action: 'pick-sv-' + col + '-' + row } });
    nodes.push({ circle: [14 + hsv[1] * 230, 94 + (1 - hsv[2]) * 112, 4], stroke: '#000000', width: 3 }); nodes.push({ circle: [14 + hsv[1] * 230, 94 + (1 - hsv[2]) * 112, 4], stroke: '#ffffff', width: 1.5 });
    for (var cx = 0; cx < 6; cx++) for (var cy = 0; cy < 5; cy++) nodes.push({ rect: [260 + cx * 113 / 6, 94 + cy * 88 / 5, 113 / 6, 88 / 5], fill: (cx + cy) % 2 ? '#8D939D' : '#D8DCE2' });
    nodes.push({ rect: [260, 94, 113, 88], fill: hex }); nodes.push(textNode(hex.toUpperCase(), 260, 201, 10, '$muted', 113));
    var stops = []; for (var i = 0; i <= 6; i++) stops.push([i / 6, colorHex(hsvRgb(i * 60, 1, 1))]); nodes.push({ rect: [14, 218, 359, 16], fill: { linear: [[14, 218], [373, 218]], stops: stops } });
    for (var h = 0; h < 12; h++) nodes.push({ rect: [14 + h * 359 / 12, 218, 359 / 12, 16], fill: '#00000000', hit: { action: 'pick-hue-' + h } });
    nodes.push({ rect: [13 + editor.hue / 360 * 359, 216, 2, 20], fill: '#ffffff' });
    ['r', 'g', 'b', 'a'].forEach(function (key, index) { var x = index % 2 ? 199 : 14, y = index < 2 ? 246 : 282, value = index === 3 ? Math.round(editor.rgba[3] / 255 * 100) + '%' : editor.rgba[index]; nodes.push({ rect: [x, y, 174, 30], r: 6, fill: '$card' }); nodes.push(textNode(['红 R', '绿 G', '蓝 B', '不透明度'][index] + ' ' + value, x + 8, y + 20, 11, '$text', 100)); button('pick-' + key + '-minus', '−', x + 112, y + 3, 24, 24, false); button('pick-' + key + '-plus', '+', x + 144, y + 3, 24, 24, false); });
    button('pick-reset', '当前项恢复默认', 14, 326, 110, 26, false); button('pick-cancel', '取消', 134, 326, 110, 26, false); button('pick-save', '保存配色', 254, 326, 119, 26, true);
    return { status: { state: 'idle', label: '自定义颜色', summary: '点击渐变选色，RGB按钮微调；保存后生效', note: '快速模式每次调整16，微调模式每次调整1；透明度按百分比调整。' }, canvas: { height: 358, nodes: nodes }, pinned: null };
}
function colorSetting(settings, key, fallback) {
    if (settings.__colors && Object.prototype.hasOwnProperty.call(settings.__colors, key)) {
        var saved = settings.__colors[key];
        return typeof saved === 'string' && /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(saved) ? saved : fallback;
    }
    var legacy = String(settings[key] || '').trim();
    var inherited = /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(legacy) ? legacy : fallback;
    var value = settings[key + '-picker'];
    if (value === undefined) return inherited;
    try {
        var rows = JSON.parse(value);
        // 删除这一项或选择默认配色，恢复随主题变化的默认值。
        if (!Array.isArray(rows) || !rows.length || rows[0].mode !== 'custom') return fallback;
        var row = rows[0], colors = { red: [226, 102, 99], orange: [239, 154, 79], yellow: [235, 194, 83], green: [121, 173, 103], teal: [77, 173, 165], blue: [99, 152, 229], purple: [160, 124, 212], pink: [216, 128, 166] };
        if (!Object.prototype.hasOwnProperty.call(colors, row.color)) return fallback;
        var tone = Number(row.lightness), opacity = row.opacity === undefined || row.opacity === null || String(row.opacity).trim() === '' ? 100 : Number(row.opacity);
        tone = isFinite(tone) ? Math.max(-100, Math.min(100, tone)) : 0;
        opacity = isFinite(opacity) ? Math.max(0, Math.min(100, opacity)) : 100;
        function hex(n) { return ('0' + Math.round(n).toString(16)).slice(-2); }
        var rgb = colors[row.color].map(function (v) { return tone < 0 ? v * (1 + tone / 100) : v + (255 - v) * tone / 100; });
        return '#' + rgb.map(hex).join('') + (opacity < 100 ? hex(opacity / 100 * 255) : '');
    } catch (_) { return inherited; }
}
function readAppearance(settings) {
    settings = settings || {};
    function choice(key, values, fallback) { return values.indexOf(settings[key]) >= 0 ? settings[key] : fallback; }
    function number(key, min, max, fallback) { var value = settings[key]; if (value === undefined || value === null || String(value).trim() === '') return fallback; var n = Number(value); return isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; }
    function color(key, fallback) { return colorSetting(settings, key, fallback); }
    var a = { task: choice('task-style', ['ring', 'line', 'arc'], 'ring'), accent: color('accent-color', '#8FA2FF'),
        text: color('text-color', '$text'), secondary: color('secondary-color', '$muted'), cardColor: color('card-color', '$card'), background: color('background-color', null),
        success: color('success-color', '#78C99C'), warning: color('warning-color', null), weight: Number(choice('font-weight', ['400', '600', '700'], '400')),
        compact: settings.density === 'compact', card: settings.surface !== 'plain', size: number('text-size', 10, 22, 14), titleSize: number('title-size', 12, 26, 18),
        detail: number('detail-size', 8, 16, 10), numberSize: 22, padding: number('padding', 0, 24, 8), rowHeight: number('row-height', 44, 120, 64),
        gap: number('block-gap', 0, 24, 8), radius: number('corner-radius', 0, 24, 14),
        panelHeight: number('panel-height', 180, 360, 360), stroke: number('stroke-width', 1, 8, 4), pinWidth: number('pinned-width', 96, 156, 132), pinSize: number('pinned-text-size', 9, 14, 11) };
    return a;
}
function indicator(task, x, y, now, offline, a) {
    var info = taskState(task, now, offline);
    if (info.state !== 'running') return statusIcon(task, x, y, now, offline);
    var id = 'running-' + shortKey(task.id), width = Math.max(1, Math.min(4, a.stroke * 0.65));
    if (a.task === 'line') return [{ id: id, line: [x - 7, y, x + 7, y], stroke: a.accent, width: width, cap: 'round', loop: { kind: 'pulse', period_ms: 1200 } }];
    var nodes = a.task === 'ring' ? [{ circle: [x, y, 8], stroke: '$track', width: width }] : [];
    nodes.push({ id: id, group: [{ arc: { c: [0, 0], r: 8, start: -90, sweep: a.task === 'arc' ? 140 : 270 }, stroke: a.accent, width: width, cap: 'round' }], translate: [x, y], loop: { kind: 'spin', period_ms: 1200 } });
    return nodes;
}
function styleOutput(output, a) {
    var palette = { '$text': a.text, '$muted': a.secondary, '$accent': a.accent, '$card': a.cardColor, '#78C99C': a.success, '#F0AC83': a.warning || '#F0AC83', '#EC927A': a.warning || '#EC927A', '#E8B66A': a.warning || '#E8B66A' };
    function walk(nodes) { (nodes || []).forEach(function (n) { ['fill', 'stroke'].forEach(function (key) { if (typeof n[key] === 'string' && palette[n[key]]) n[key] = palette[n[key]]; }); if (n.hover && typeof n.hover.fill === 'string' && palette[n.hover.fill]) n.hover.fill = palette[n.hover.fill];
        if (n.text && n.weight === undefined) n.weight = a.weight;
        if (n.group) walk(n.group);
    }); }
    walk(output.canvas && output.canvas.nodes); if (output.pinned && output.pinned.canvas) walk(output.pinned.canvas.nodes);
    if (output.canvas && a.background) output.canvas.nodes.unshift({ rect: [0, 0, 387, output.canvas.height], r: a.radius, fill: a.background });
    return output;
}
function taskMeter(nodes, x, y, width, ratio, color) {
    nodes.push({ rect: [x, y, width, 4], r: 2, fill: '$track' });
    if (ratio > 0) nodes.push({ rect: [x, y, width * ratio, 4], r: 2, fill: color });
}
function bridgeApp(input) {
    var matches = (Array.isArray(input.localApps) ? input.localApps : []).filter(function (app) { return app && /^QoderBridge$/i.test(app.name) && /^[a-f0-9]{32}$/.test(app.id); });
    return matches.length === 1 ? matches[0].id : null;
}
function taskElapsed(t, now, offline) {
    var start = t.startedAt, end;
    if (!num(start) || start <= 0 || start > now) return '未知';
    if (t.status === 'completed') end = t.completedAt;
    else if (t.status === 'interrupted' || (t.status === 'running' && (offline || !isRunning(t, now)))) end = t.updatedAt;
    else if (t.status === 'running' || t.status === 'waiting') end = offline ? t.updatedAt : now;
    if (!num(end) || end < start || end > now) return '未知';
    var seconds = Math.floor((end - start) / 1000), hours = Math.floor(seconds / 3600);
    function pair(n) { return n < 10 ? '0' + n : String(n); }
    return (t.estimatedStart === true ? '约 ' : '') + (hours ? pair(hours) + ':' : '') + pair(Math.floor(seconds / 60) % 60) + ':' + pair(seconds % 60);
}
function taskDisplayName(t) {
    var name = clean(t.project, 32).trim();
    return !name || (t.id && name.indexOf(t.id) >= 0) ? 'Qoder 会话' : name;
}
function taskRowHeight(a) {
    var title = Math.max(15, a.size, a.detail + 1);
    return Math.max(a.rowHeight - (a.compact ? 6 : 0), title + 2 * a.detail + (a.compact ? 28 : 34) + a.gap);
}
function taskRowNodes(t, x, y, width, rowH, model, a) {
    var now = model.now, offline = !!model.warning, info = taskState(t, now, offline);
    var elapsed = taskElapsed(t, now, offline), usage = usageSummary(t.turnUsage, t.usage), nodes = [];
    var h = rowH - a.gap, right = x + width - 14, left = x + 36, base = Math.max(15, a.size, a.detail + 1);
    var top = y + (h - base - 2 * a.detail - (a.compact ? 28 : 34)) / 2 + 6;
    var first = top + base + 4, gap = a.compact ? 3 : 5, second = first + a.detail + gap, third = second + a.detail + gap;
    var status = info.text + (elapsed === '未知' ? '' : ' · ' + elapsed), size = Math.min(a.detail + 1, 13);
    var statusW = Math.min(width - 138, Math.ceil(size * (info.text.length + (elapsed === '未知' ? 1 : elapsed.length * 0.65 + 2))));
    if (t.key) nodes.push({ rect: [x, y, width, h], r: a.radius, fill: '#00000000', hit: { action: 'detail-' + t.key }, hover: { hint: '查看任务详情', fill: '#88888816' } });
    nodes = nodes.concat(indicator(t, x + 18, first - base / 3, now, offline, a));
    var title = textNode(taskDisplayName(t), left, first, a.size, '$text', right - left - statusW - 20);
    title.weight = 600; nodes.push(title);
    var label = textNode(status, right - 12, first - 1, size, info.state === 'running' ? a.accent : info.color, statusW);
    label.align = 'right'; nodes.push(label);
    if (t.key) nodes.push({ points: [[right - 4, first - 9], [right, first - 5], [right - 4, first - 1]], width: 1.4, stroke: '$muted' });
    var tokens = textNode(usage.text, left, second, a.detail, '$muted', right - left);
    tokens.hover = { hint: clean(usage.tokenHint, 40) }; nodes.push(tokens);
    var context = textNode(usage.second, left, third, a.detail, '$muted', right - left);
    context.hover = { hint: clean(usage.contextHint, 40) }; nodes.push(context);
    return nodes;
}
function renderTaskDetail(model, t, pinned) {
    var a = readAppearance(model.settings), nodes = [], p = Math.max(6, a.padding), w = 387 - 2 * p, left = p + 14, right = 387 - p - 14;
    var info = taskState(t, model.now, !!model.warning), elapsed = taskElapsed(t, model.now, !!model.warning);
    var u = normalizeUsage(t.turnUsage), summary = usageSummary(t.turnUsage, t.usage), hasTokens = !!u && u.totalTokens !== null && u.totalTokens > 0;
    var small = Math.min(13, Math.max(10, a.detail + 1)), normal = Math.min(16, Math.max(12, a.size));
    function text(s, x, y, size, color, width, align, weight) { var n = textNode(s, x, y, size, color, width); if (align) n.align = align; if (weight) n.weight = weight; nodes.push(n); return n; }
    function button(label, id, x, y, width) { nodes.push({ rect: [x, y, width, 29], r: 8, fill: '$card', hit: { action: id }, hover: { fill: '$track' } }); text(label, x + width / 2, y + 19, 12, a.accent, width - 8, 'center', 600); }
    function exact(n) { return tokenNumber(n) === null ? '未知' : groupDigits(n); }
    function pct(n) { return n === null ? '未知' : n + '%'; }
    function date(ms) { return num(ms) ? timeText(ms / 1000, model.offset) : '未知'; }
    text('任务详情', p + 4, 27, Math.min(a.titleSize, 21), '$text', w - 78, null, 700);
    button('返回', 'home', 387 - p - 56, 5, 56);
    if (a.card) nodes.push({ rect: [p, 42, w, 99], r: a.radius, fill: '$card' });
    nodes = nodes.concat(indicator(t, left + 7, 63, model.now, !!model.warning, a));
    text(taskDisplayName(t), left + 26, 69, normal, '$text', w - 163, null, 600);
    text(info.text, right, 68, small, info.state === 'running' ? a.accent : info.color, 97, 'right');
    text('耗时 ' + elapsed, left, 95, small, '$text', w - 202);
    text('上次活动 ' + date(t.updatedAt), right, 95, small, '$muted', 170, 'right');
    text(t.model ? '模型 ' + clean(t.model, 40) : '暂无模型信息', left, 123, small, '$muted', w - 28);
    if (a.card) nodes.push({ rect: [p, 149, w, 159], r: a.radius, fill: '$card' });
    text('本轮 Token', left, 177, normal, '$text', 112, null, 600);
    var big = hasTokens ? exact(u.totalTokens) : (u && u.credits ? formatCredits(u.credits) + ' 额度' : '未上报');
    text(big, right, 178, Math.min(22, a.numberSize) * (hasTokens ? 1 : 0.72), a.accent, w - 152, 'right', 700);
    text('输入 ' + (hasTokens ? exact(u.inputTokens) : '未上报'), left, 204, small, '$muted', w / 2 - 18);
    text('输出 ' + (hasTokens ? exact(u.outputTokens) : '未上报'), right, 204, small, '$muted', w / 2 - 18, 'right');
    text('缓存读取 ' + (hasTokens ? exact(u.cachedInputTokens) : '未上报'), left, 229, small, '$muted', w - 167);
    text('命中率 ' + pct(summary.hit), right, 229, small, '$text', 130, 'right');
    text('上下文剩余 ' + pct(summary.remainingPct), left, 264, small, '$text', w - 111);
    text(u && u.credits ? formatCredits(u.credits) + ' 额度' : '0 额度', right, 264, normal, a.accent, 110, 'right', 600);
    if (summary.remainingPct !== null) taskMeter(nodes, left, 280, right - left, summary.remainingPct / 100, a.accent);
    var total = normalizeUsage(t.usage), totalText = total && (total.totalTokens || total.credits) ? '会话累计 ' + (total.totalTokens ? exact(total.totalTokens) + ' Token' : 'Token 未上报') + ' · ' + (total.credits ? formatCredits(total.credits) + ' 额度' : '0 额度') : '会话累计暂无用量';
    text(totalText, p + 6, 323, small, '$muted', w - 12);
    var when = t.status === 'completed' ? '完成 ' + date(t.completedAt) : (t.estimatedStart === true ? '首次观察 ' : '开始 ') + date(t.startedAt);
    text(model.warning ? '离线 · 仅展示缓存数据' : when, p + 6, 345, small, '$muted', w - 12);
    return styleOutput({ status: { state: info.state, label: '任务详情', summary: info.text + ' · 耗时 ' + elapsed, note: clean(summary.detail, 120) },
        canvas: { height: 358, nodes: nodes }, pinned: pinned }, a);
}
// 动作使用稳定的短键，在本次快照中反查。会话与账号的实际标识不从点击参数中提取。
function shortKey(value) {
    var a = 2166136261, b = 5381, s = String(value);
    for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = (Math.imul(b, 33) ^ s.charCodeAt(i)) >>> 0; }
    return (a >>> 0).toString(36) + '-' + b.toString(36);
}
function uiButton(nodes, label, action, x, y, w, h, active, hint) {
    var box = { rect: [x, y, w, h], r: 7, fill: active ? '$track' : '$card' };
    if (action) { box.hit = { action: action }; box.hover = { fill: '$track', hint: hint || label }; }
    var n = textNode(label, x + w / 2, y + h / 2 + 4, 11, action ? '$accent' : '$muted', w - 5);
    n.align = 'center'; n.weight = active ? 600 : 400; nodes.push(box, n);
}
function stampTasks(snapshot, before, now) {
    var previous = Object.create(null);
    if (before && Array.isArray(before.tasks)) before.tasks.forEach(function (t) { previous[t.id] = t; });
    snapshot.tasks.forEach(function (t) {
        t.key = shortKey(t.id);
        var p = previous[t.id];
        if (num(t.startedAt) && t.startedAt > 0 && t.startedAt <= now && t.startedAt <= t.updatedAt) return;
        var active = t.status === 'running' || t.status === 'waiting';
        var same = p && num(p.startedAt) && p.updatedAt <= t.updatedAt && (
            (p.status === 'running' || p.status === 'waiting') && (!active || p.completedAt === t.completedAt) ||
            !active && p.status === t.status && p.completedAt === t.completedAt);
        t.startedAt = same ? p.startedAt : active ? Math.min(now, t.updatedAt) : null;
        t.estimatedStart = same ? !!p.estimatedStart : active;
    });
}
// 阈值状态不记录账号名或用量快照。
function alertsFor(model, old, completion, dismiss) {
    var s = model.settings, now = model.now, prior = old.alerts || {}, levels = {}, warnings = [];
    var context = Number(s['context-alert'] === undefined ? 10 : s['context-alert']);
    function check(id, level, description) {
        if (!level) return;
        levels[id] = level;
        if (!prior.levels || !prior.levels[id] || prior.levels[id] > level) warnings.push({ key: id, text: description });
    }
    if (!model.warning && context > 0) model.allTasks.forEach(function (t) {
        if (!isRunning(t, now) || !num(t.usageAt) || now - t.usageAt > 300000) return;
        var pct = usageSummary(t.turnUsage, t.usage).remainingPct;
        if (pct !== null && pct <= context) check('ctx-' + t.key, context, '任务上下文剩余 ≤' + context + '%');
    });
    var active = prior.active && prior.active.until > now && prior.active.until <= now + 60000 ? prior.active : null;
    var alert = active, scope = shortKey(String(s.project || '*').trim().toLowerCase());
    if (alert && (alert.kind === 'done' ? (s['notify-complete'] === 'false' || !completion || alert.scope !== scope) : !levels[alert.key] || levels[alert.key] !== prior.levels[alert.key])) alert = null;
    if (completion && completion.count) {
        var previous = active && active.kind === 'done' && !active.read && active.scope === scope ? active : null;
        var n = completion.count + (previous ? previous.count : 0);
        alert = { kind: 'done', scope: scope, count: n, text: n > 1 ? n + ' 项已完成' : '任务已完成', until: now + 60000 };
    } else if (dismiss) alert = null;
    if (alert && alert.kind === 'done') {
        // 保留上次已展示的档位，下次按当时的有效读数重新判断，避免补发过期预警。
        warnings.forEach(function (w) {
            if (!w.quota) return;
            if (prior.levels && prior.levels[w.key]) levels[w.key] = prior.levels[w.key];
            else delete levels[w.key];
        });
    } else if (warnings.length) {
        alert = { kind: 'warning', key: warnings[0].key, text: warnings[0].text, until: now + 60000 };
    }
    return { levels: levels, active: alert };
}
// 常驻区和提示共用同一枚图标。
function brandedPin(alert, model) {
    var a = readAppearance(model.settings), warning = alert.kind === 'warning', color = warning ? a.warning || '#F0AC83' : a.success;
    var width = warning ? 150 : Math.max(124, a.pinWidth);
    var nodes = [{ circle: [11, 11, 10], fill: color, opacity: 0.19 }, qoderLogo(11, 11, 0.72, color, 2)];
    var label = textNode((warning ? '' : (model.title || 'Qoder') + ' ') + alert.text, 27, 15, Math.min(11, a.pinSize), color, width - 28);
    label.weight = 600; nodes.push(label);
    return { canvas: { width: width, nodes: nodes } };
}
function renderModule(model) {
    var now = model.now, snapshot = model.snapshot, warning = model.warning, tasks = model.tasks || [], all = model.allTasks || tasks, pin = model.pin, a = readAppearance(model.settings), offline = Boolean(warning), nodes = [];
    var p = a.padding, width = 387 - 2 * p, right = 387 - p, header = Math.max(44, a.titleSize + 18), running = offline ? 0 : all.filter(function (t) { return isRunning(t, now); }).length, completed = all.filter(function (t) { return t.status === 'completed'; }).length;
    var coverage = snapshot && snapshot.coverage ? snapshot.coverage : null;
    var statsState = snapshot ? (!model.stats || (coverage && coverage.status === 'unavailable') ? 'unavailable' : (coverage && coverage.status === 'partial' ? 'partial' : 'complete')) : 'complete';
    var unavailable = Boolean(snapshot) && Boolean(coverage) && coverage.status === 'unavailable';
    var top = offline ? (snapshot ? '来源离线 · 缓存数据' : '等待连接') : unavailable ? '会话目录不可用' : running + ' 运行中 · ' + completed + ' 已完成';
    var summaryWidth = Math.min(96, Math.max(64, width - 265));
    var heading = textNode(model.title || 'Qoder', p + 4, header - 18, a.titleSize, '$text', Math.max(64, width - 172 - summaryWidth - 12)); heading.weight = 700; nodes.push(heading);
    var summary = textNode(top, right - 168, header - 19, a.detail + 1, offline || unavailable ? '#F0AC83' : '$muted', summaryWidth); summary.align = 'right'; nodes.push(summary);
    nodes.push({ rect: [right - 152, 7, 32, 26], r: 6, fill: '$card', hit: { action: 'bridge-help' }, hover: { hint: '启动步骤与授权地址', fill: '$track' } });
    nodes.push(textNode('桥接', right - 146, header - 20, 10, a.accent, 24));
    nodes.push({ rect: [right - 112, 7, 32, 26], r: 6, fill: '$card', hit: { action: 'edit-style' }, hover: { hint: '尺寸、字号、预览与恢复默认', fill: '$track' } });
    nodes.push(textNode('样式', right - 106, header - 20, 10, a.accent, 24));
    nodes.push({ rect: [right - 72, 7, 32, 26], r: 6, fill: '$card', hit: { action: 'edit-colors' }, hover: { hint: '自定义颜色', fill: '$track' } });
    nodes.push(textNode('调色', right - 66, header - 20, 10, a.accent, 24));
    var bx = right - 32, by = Math.max(4, (header - 32) / 2);
    nodes.push({ id: 'pin-btn', rect: [bx, by, 28, 27], r: Math.min(a.radius, 8), fill: pin ? '$track' : '$card', hit: { action: 'pin' }, hover: { hint: pin ? '取消常驻（运行时自动显示）' : '保持常驻到岛上', fill: '$track' } });
    nodes.push({ path: 'M' + (bx + 9) + ' ' + (by + 7) + 'H' + (bx + 19) + 'V' + (by + 11) + 'L' + (bx + 16) + ' ' + (by + 14) + 'V' + (by + 21) + ' M' + (bx + 12) + ' ' + (by + 11) + 'V' + (by + 14) + 'H' + (bx + 16), stroke: pin ? a.accent : '$muted', width: 1.5 });
    if (!snapshot) {
        nodes.push(textNode(model.unconfigured ? '连接 Qoder，开始查看任务与用量' : '暂时无法读取任务与用量', p + 4, header + 30, a.size, '$text', width - 8));
        nodes.push(textNode(QODER_URL, p + 4, header + 64, a.detail + 2, a.accent, width - 8));
        nodes.push(textNode(model.unconfigured ? '启动桥接后，在插件设置授权此地址并填写配对凭据' : warning, p + 4, header + 96, a.detail + 1, '$muted', width - 8));
        return styleOutput({ status: { state: model.unconfigured ? 'idle' : 'offline', label: model.unconfigured ? '待授权' : '数据源离线', summary: top, note: '运行 node main.js --bridge（便捷脚本见源码 fixtures/bridge），再在插件设置授权地址与配对凭据（检查桥接.cmd 可查看）。' }, canvas: { height: Math.min(a.panelHeight, Math.max(160, header + 114)), nodes: nodes }, pinned: pinOutput(0, pin, true, model.title, model.now, a) }, a);
    }
    var y0 = header - 3, pages = model.pages || 1, index = model.taskPage || 0;
    var sum = model.stats && model.stats.day ? model.stats.day.total : null, partial = statsState === 'partial', sumLabel = '用量统计 ›';
    if (statsState === 'unavailable') sumLabel = '统计不可用 ›';
    else if (sum) {
        if (sum.t > 0) sumLabel = '今日 ' + formatTokens(sum.t) + (partial ? '（部分）' : '') + ' ›';
        else if (sum.cr > 0) sumLabel = '今日 ' + formatCredits(sum.cr) + (partial ? '（部分）' : '') + ' ›';
        else if (partial) sumLabel = '用量统计（部分）›';
    }
    uiButton(nodes, sumLabel, 'stats-day', p, y0, 140, 23, false, statsState === 'unavailable' ? '统计不可用，查看原因' : '查看日、周、月 Token / 额度趋势与项目排行');
    if (pages > 1) {
        uiButton(nodes, '‹', index > 0 ? 'tasks-prev' : null, right - 109, y0, 29, 23, false, '上一页');
        var pageNumber = textNode((index + 1) + ' / ' + pages, right - 54, y0 + 16, 11, '$muted', 46); pageNumber.align = 'center'; nodes.push(pageNumber);
        uiButton(nodes, '›', index + 1 < pages ? 'tasks-next' : null, right - 29, y0, 29, 23, false, '下一页');
    }
    header += 27;
    if (model.alert) {
        var color = model.alert.kind === 'done' ? a.success : '#F0AC83';
        nodes.push({ rect: [p, header, width, 28], r: 8, fill: color, opacity: 0.11 });
        nodes.push(qoderLogo(p + 16, header + 14, 0.72, color, 2));
        nodes.push(textNode((model.title || 'Qoder') + ' · ' + model.alert.text, p + 33, header + 18, 12, color, width - 68));
        nodes.push({ rect: [right - 30, header, 30, 28], r: 7, fill: '#00000000', hit: { action: 'dismiss-alert' }, hover: { hint: '关闭提示', fill: '#88888826' } });
        var close = textNode('×', right - 15, header + 19, 16, '$muted', 20); close.align = 'center'; nodes.push(close);
        header += 34;
    }
    var content = [], coverageNote = '';
    if (coverage && coverage.status === 'unavailable') coverageNote = '统计数据不可用' + (coverage.reasons && coverage.reasons[0] ? '：' + clean(coverage.reasons[0], 60) : '');
    else if (coverage && coverage.status === 'partial') coverageNote = '部分数据' + (coverage.reasons && coverage.reasons.length ? '：' + clean(coverage.reasons.join('；'), 80) : '');
    var footerNote = warning || coverageNote || snapshot.error || '', showFooter = Boolean(footerNote), footerH = showFooter ? a.detail + 15 : 10;
    var rowH = taskRowHeight(a), available = Math.max(rowH, a.panelHeight - header - footerH);
    var taskViewport = tasks.length ? Math.min(rowH * tasks.length, available) : 44;
    var y = header, items = tasks.map(function (t) { var info = taskState(t, now, offline); return { label: clean(taskDisplayName(t), 28), detail: clean(info.text + ' · ' + taskElapsed(t, now, offline) + ' · ' + usageSummary(t.turnUsage, t.usage).detail, 80), state: info.state }; });
    function taskBlock() {
        if (!tasks.length) { content.push(textNode(unavailable ? '无法读取 Qoder 会话目录' : '暂无运行任务', p + 6, y + 26, a.size, '$muted', width - 12)); y += 44; return; }
        var start = y, list = [];
        tasks.forEach(function (t) {
            if (a.card) list.push({ rect: [p, y, width, rowH - a.gap], r: a.radius, fill: '$card' });
            list = list.concat(taskRowNodes(t, p, y, width, rowH, model, a)); y += rowH;
        });
        var group = { id: 'task-list', group: list, clip: [p, start, width, taskViewport] }; if (rowH * tasks.length > taskViewport) group.scroll = { axis: 'y', content: rowH * tasks.length }; content.push(group); y = start + taskViewport;
    }
    taskBlock(); y += 6;
    var metrics = [];
    if (statsState !== 'unavailable' && sum) {
        if (sum.t > 0) metrics.push({ label: '今日 Token' + (partial ? '（部分）' : ''), value: formatTokens(sum.t) });
        if (sum.cr > 0) metrics.push({ label: '今日 credits' + (partial ? '（部分）' : ''), value: formatCredits(sum.cr) });
    }
    var footer = footerNote || '任务可见时每 5 秒刷新';
    if (showFooter) { content.push(textNode(footer, p + 6, y + a.detail + 8, a.detail, '$muted', width - 12)); y += footerH; } else y += 10;
    var height = Math.max(150, Math.min(a.panelHeight, y));
    if (y > a.panelHeight) nodes.push({ id: 'page-content', group: content, clip: [0, header, 387, a.panelHeight - header], scroll: { axis: 'y', content: y - header } });
    else nodes = nodes.concat(content);
    var output = { status: { state: offline ? 'offline' : unavailable ? 'error' : running ? 'running' : completed ? 'succeeded' : 'idle',
            label: offline ? '数据源离线' : unavailable ? '会话目录不可用' : running ? '任务运行中' : completed ? '近期任务已完成' : '暂无运行任务',
            summary: top, metrics: metrics, items: items, note: clean(footer, 120), observed_at: Math.floor(snapshot.observedAt / 1000) },
        canvas: { height: height, nodes: nodes, binds: model.binds || {} }, pinned: pinOutput(running, pin, offline, model.title, model.now, a) };
    if (warning || coverageNote || snapshot.error) output.status.alert = clean(warning || coverageNote || snapshot.error, 120);
    return styleOutput(output, a);
}
function launchControl(nodes, app, y, a) {
    var button = { rect: [16, y, 355, 36], r: 10, fill: app ? a.accent : '$card' };
    if (app) button.hit = { action: 'start-bridge' };
    nodes.push(button);
    var label = textNode(app ? '开启桥接' : '请先授权 QoderBridge.exe', 193, y + 23, 13, app ? '#121822' : '$muted', 330);
    label.align = 'center'; label.weight = 600; nodes.push(label);
}
function renderBridgeHelp(model, pinned) {
    var a = readAppearance(model.settings), nodes = [], ready = Boolean(model.snapshot) && !model.warning;
    function line(text, y, size, color) { nodes.push(textNode(text, 16, y, size || 12, color || '$text', 355)); }
    function button(text, x, y, width, hit) { nodes.push({ rect: [x, y, width, 30], r: 7, fill: '$card', hit: hit, hover: { fill: '$track' } }); var t = textNode(text, x + width / 2, y + 20, 11, a.accent, width - 12); t.align = 'center'; nodes.push(t); }
    line('连接与授权', 26, 18); button('返回', 318, 6, 53, { action: 'bridge-back' });
    var state = ready ? '已连接 · ' + (model.snapshot.bridgeVersion ? '桥接 ' + model.snapshot.bridgeVersion : '桥接已连接') : '等待连接';
    line(state, 56, 13, ready ? a.success : a.accent);
    line('方式一 · 在本插件目录运行只读桥接（需 Node.js 18+）', 82, 12);
    line('node main.js --bridge', 104, 12, a.accent);
    line('便捷脚本（启动 / 自启动）见源码 fixtures/bridge 目录', 123, 11, '$muted');
    line('方式二 · 插件设置 → 本机应用授权 → 添加 QoderBridge.exe', 143, 11, '$muted');
    launchControl(nodes, model.app, 153, a);
    line('授权数据源 · 地址与配对凭据', 214, 13);
    line(QODER_URL, 240, 12, a.accent);
    button('复制地址', 282, 218, 88, { copy: QODER_URL });
    line('在插件设置确认地址，并填写配对凭据（Bearer token）', 264, 11, '$muted');
    line('配对凭据用 检查桥接.cmd 或桥接启动输出查看，每次请求自动校验', 282, 11, '$muted');
    line('数据范围', 306, 13);
    line('只读 Qoder 本机会话统计，不读凭据与消息正文，不展示套餐额度。', 327, 11, '$muted');
    line('撤销授权后岛仔停止读取；停止桥接后接口不可访问。', 345, 11, '$muted');
    return styleOutput({ status: { state: 'idle', label: '连接与授权', summary: state, note: '启动后回到「Qoder 任务监控」查看任务；桥接只监听本机并校验配对凭据。' }, canvas: { height: 358, nodes: nodes }, pinned: pinned }, a);
}
function nonNeg(v) { return num(v) && v >= 0 ? v : 0; }
function sanitizeAgg(raw) { return { t: nonNeg(raw && raw.t), i: nonNeg(raw && raw.i), c: nonNeg(raw && raw.c), o: nonNeg(raw && raw.o), cr: Math.round(nonNeg(raw && raw.cr) * 100) / 100, r: nonNeg(raw && raw.r) }; }
function sanitizeProjectList(raw) {
    var list = [];
    (Array.isArray(raw) ? raw : []).slice(0, 12).forEach(function (p) { if (!p || typeof p !== 'object') return; var o = sanitizeAgg(p); o.name = clean(p.name, 24) || 'Qoder'; list.push(o); });
    return list;
}
function sanitizeBucket(raw, min, max) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.bars)) return null;
    var length = Math.max(min, Math.min(max, raw.bars.length)), bars = [];
    for (var i = 0; i < length; i++) { var b = raw.bars[i]; bars.push(b && typeof b === 'object' ? sanitizeAgg(b) : null); }
    var byTokens = Array.isArray(raw.projectsByTokens) ? raw.projectsByTokens : raw.projects;
    var byCredits = Array.isArray(raw.projectsByCredits) ? raw.projectsByCredits : raw.projects;
    return { key: clean(raw.key, 10), bars: bars, total: sanitizeAgg(raw.total), projectsByTokens: sanitizeProjectList(byTokens), projectsByCredits: sanitizeProjectList(byCredits) };
}
function sanitizeStats(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var day = sanitizeBucket(raw.day, 24, 24), week = sanitizeBucket(raw.week, 7, 7), month = sanitizeBucket(raw.month, 28, 31);
    if (!day || !week || !month) return null;
    return { day: day, week: week, month: month };
}
function sanitizeCoverage(raw) {
    if (!raw || typeof raw !== 'object') return { status: 'complete', reasons: [], filesMatched: null, filesSelected: null, filesRead: null, truncatedFiles: 0, deferredFiles: 0, badLines: 0 };
    var status = /^(complete|partial|unavailable)$/.test(raw.status) ? raw.status : 'complete', reasons = [];
    (Array.isArray(raw.reasons) ? raw.reasons : []).slice(0, 4).forEach(function (r) { var t = clean(r, 80); if (t) reasons.push(t); });
    return { status: status, reasons: reasons,
        filesMatched: tokenNumber(raw.filesMatched) === null ? null : Math.round(raw.filesMatched),
        filesSelected: tokenNumber(raw.filesSelected) === null ? null : Math.round(raw.filesSelected),
        filesRead: tokenNumber(raw.filesRead) === null ? null : Math.round(raw.filesRead),
        truncatedFiles: nonNeg(raw.truncatedFiles), deferredFiles: nonNeg(raw.deferredFiles), badLines: nonNeg(raw.badLines) };
}
function renderStats(model, stats, period, metric, pinned) {
    var a = readAppearance(model.settings), nodes = [], tabs = ['day', 'week', 'month'], names = ['今日', '本周', '本月'];
    var coverage = model.coverage || (model.snapshot && model.snapshot.coverage) || null;
    var statsState = (!stats || coverage && coverage.status === 'unavailable') ? 'unavailable' : (coverage && coverage.status === 'partial' ? 'partial' : 'complete');
    var partial = statsState === 'partial';
    function label(value, x, y, size, color, width, align, weight) { var n = textNode(value, x, y, size, color, width); if (align) n.align = align; if (weight) n.weight = weight; nodes.push(n); return n; }
    function button(action, value, x, y, w, h, selected, size) { nodes.push({ rect: [x, y, w, h], r: 7, fill: selected ? '$track' : '$card', hit: { action: action }, hover: { fill: '$track' } }); label(value, x + w / 2, y + h / 2 + 4, size || 11, selected ? '$accent' : '$text', w - 4, 'center', selected ? 600 : 400); }
    label('用量统计', 14, 25, 17, '$text', 84, null, 700);
    if (partial) {
        nodes.push({ rect: [82, 8, 36, 18], r: 6, fill: '#F0AC83', opacity: 0.16 });
        label('部分', 100, 21, 10, '#F0AC83', 32, 'center', 600);
    }
    button('home', '返回', 320, 6, 53, 26, false);
    if (statsState === 'unavailable') {
        var why = coverage && coverage.reasons && coverage.reasons.length ? coverage.reasons.join('；') : '无法读取 Qoder 会话目录或统计数据';
        nodes.push({ rect: [12, 42, 363, 143], r: 12, fill: '$card' });
        label('统计不可用', 26, 82, 18, '#F0AC83', 320, null, 600);
        label(clean(why, 44), 26, 112, 11, '$muted', 320);
        label('请检查桥接的 Qoder 数据目录（--home）与读取权限后重试。', 26, 140, 11, '$muted', 320);
        var noteU = '统计不可用 · 点右上角「桥接」查看启动与授权步骤';
        label(noteU, 16, 346, 10, '$muted', 355);
        return styleOutput({ status: { state: 'error', label: '统计不可用', summary: clean(why, 100), metrics: [], note: noteU }, canvas: { height: 250, nodes: nodes }, pinned: pinned }, a);
    }
    if (tabs.indexOf(period) < 0) period = 'day';
    var isCredits = metric === 'credits', data = stats[period], bars = data.bars;
    var total = data.total || { t: 0, i: 0, c: 0, cr: 0, r: 0 }, sums = { t: 0, i: 0, c: 0 }, peak = 0;
    bars.forEach(function (bar) { if (!bar) return; sums.t += bar.t || 0; sums.i += bar.i || 0; sums.c += bar.c || 0; peak = Math.max(peak, isCredits ? (bar.cr || 0) : (bar.t || 0)); });
    var mainValue = isCredits ? (total.cr || 0) : (total.t || 0), number = mainValue > 0 ? (isCredits ? formatCredits(mainValue) : formatTokens(mainValue)) : '—';
    var rate = sums.i > 0 && sums.c <= sums.i ? Math.round(sums.c * 1000 / sums.i) / 10 + '%' : '—';
    tabs.forEach(function (p, i) { button('stats-' + p, names[i], 124 + i * 46, 6, 44, 26, period === p); });
    nodes.push({ rect: [12, 42, 363, 143], r: 12, fill: '$card' });
    label(isCredits ? '额度消耗（credits）' : 'Token 消耗', 26, 64, 11, '$muted', 160);
    button('stats-metric-credits', '额度', 277, 48, 42, 22, isCredits, 10);
    button('stats-metric-tokens', 'Token', 324, 48, 44, 22, !isCredits, 10);
    label(number, 26, 92, 22, '$text', 190, null, 700);
    label('缓存命中率', 361, 64, 11, '$muted', 94, 'right');
    label(rate, 361, 92, 22, '$accent', 94, 'right', 700);
    label((isCredits ? 'Token ' + formatTokens(total.t || 0) : 'credits ' + formatCredits(total.cr || 0)) + ' · ' + (total.r || 0) + ' 次请求' + (partial ? ' · 部分数据' : ''), 26, 111, 10, partial ? '#F0AC83' : '$muted', 310);
    function tick(i) { return period === 'day' ? (i < 10 ? '0' : '') + i + ':00' : period === 'week' ? '周' + ('一二三四五六日'[i]) : (i + 1) + '日'; }
    var step = 337 / bars.length, barWidth = Math.min(25, step * 0.68);
    if (peak > 0) {
        bars.forEach(function (bar, i) {
            var value = bar ? (isCredits ? (bar.cr || 0) : (bar.t || 0)) : 0, h = value > 0 ? Math.max(3, value / peak * 42) : 2, x = 25 + (i + 0.5) * step;
            var hint = tick(i) + (bar ? ' · ' + (isCredits ? formatCredits(bar.cr || 0) + ' credits' : formatTokens(bar.t || 0) + ' Token') + ' · ' + (bar.r || 0) + ' 次' : ' · 暂无记录');
            nodes.push({ rect: [x - barWidth / 2, 158 - h, barWidth, h], r: Math.min(3, h / 2), fill: value > 0 ? '$accent' : '$track', hover: { hint: clean(hint, 40) } });
            var named = period === 'week' || (period === 'day' ? i % 6 === 0 || i === 23 : i === 0 || i === bars.length - 1 || (i % 7 === 6 && i < bars.length - 3));
            if (named) label(tick(i), Math.max(41, Math.min(x, 346)), 176, 9, '$muted', 40, 'center');
        });
    } else label('等待桥接统计用量数据', 193, 140, 12, '$muted', 325, 'center');
    var sourceList = isCredits ? (data.projectsByCredits || []) : (data.projectsByTokens || []);
    var ranked = sourceList.slice().sort(function (l, r) { return isCredits ? (r.cr || 0) - (l.cr || 0) : (r.t || 0) - (l.t || 0); }).filter(function (row) { return (isCredits ? row.cr : row.t) > 0; }).slice(0, 10);
    label('项目消耗排行', 16, 208, 13, '$text', 178, null, 600);
    label(ranked.length > 4 ? '滚动查看前 ' + ranked.length + ' 个项目' : '按' + (isCredits ? '额度' : ' Token ') + '排序', 371, 208, 10, '$muted', 190, 'right');
    var rows = [];
    ranked.forEach(function (row, i) {
        var y = 232 + i * 27, value = isCredits ? (row.cr || 0) : (row.t || 0), topValue = isCredits ? (ranked[0].cr || 0) : (ranked[0].t || 0), share = topValue > 0 ? value / topValue : 0;
        rows.push(textNode(String(i + 1), 17, y, 11, i === 0 ? '$accent' : '$muted', 17));
        rows.push(textNode(row.name, 39, y, 12, '$text', 129));
        rows.push({ rect: [174, y - 8, 115, 5], r: 2.5, fill: '$track' });
        rows.push({ rect: [174, y - 8, Math.max(2, 115 * share), 5], r: 2.5, fill: '$accent', opacity: i === 0 ? 1 : 0.72 });
        var v = textNode(isCredits ? formatCredits(value) : formatTokens(value), 370, y, 11, '$text', 77); v.align = 'right'; rows.push(v);
    });
    if (rows.length) { var list = { id: 'stats-rank-' + period, group: rows, clip: [12, 214, 363, 108] }; if (ranked.length > 4) list.scroll = { axis: 'y', content: ranked.length * 27 + 4 }; nodes.push(list); }
    else label(partial ? '部分数据中暂无项目用量记录' : '暂无项目用量记录', 193, 263, 12, '$muted', 320, 'center');
    var reason = coverage && coverage.reasons && coverage.reasons.length ? coverage.reasons.join('；') : '部分会话未纳入统计';
    var note = partial ? '部分数据：' + clean(reason, 30) : '来自本机 Qoder 会话记录的统计 · 额度单位为 credits';
    label(note, 16, 346, 10, partial ? '#F0AC83' : '$muted', 355);
    return styleOutput({ status: { state: 'idle', label: '用量统计' + (partial ? '（部分）' : ''), summary: names[tabs.indexOf(period)] + ' · ' + number + (isCredits ? ' credits' : ' Token') + (partial ? '（部分）' : ''),
            metrics: [{ label: isCredits ? '额度消耗' : 'Token 消耗', value: number }, { label: '缓存命中率', value: rate }], note: partial ? clean('部分数据：' + reason, 200) : note },
        canvas: { height: 358, nodes: nodes }, pinned: pinned }, a);
}
function refresh(input) {
    return renderPlugin(input, false);
}
function renderPlugin(input, isAction) {
    input = input || {};
    var source = input.source || {}, now = num(input.now) ? input.now : Date.now();
    var offset = input.tz && num(input.tz.offset_minutes) ? input.tz.offset_minutes : 480;
    var old = input.storage && input.storage.version === 1 ? input.storage : {};
    var s = Object.assign({}, input.settings || {}), id = input.action && input.action.id || '';
    var title = clean(s.title || 'Qoder', 24), snapshot = null, feed = null, warning = '', unconfigured = false;
    if (source.status === 'ready') {
        try {
            var data = JSON.parse(source.text);
            if (!data || data.schema !== 1 || !Array.isArray(data.tasks) || !num(data.observedAt)) throw new Error('格式');
            if (data.tasks.length > 24 || Math.abs(now - data.observedAt) > 300000) throw new Error('时效');
            snapshot = { observedAt: data.observedAt, error: clean(data.error, 140), tasks: [], stats: sanitizeStats(data.stats), coverage: sanitizeCoverage(data.coverage) };
            data.tasks.forEach(function (t) {
                if (!t || typeof t.id !== 'string' || !t.id) return;
                snapshot.tasks.push({ id: clean(t.id, 64), project: clean(t.project, 32) || 'Qoder', status: clean(t.status, 20), updatedAt: num(t.updatedAt) ? t.updatedAt : 0,
                    completedAt: tokenNumber(t.completedAt), startedAt: tokenNumber(t.startedAt), model: clean(t.model, 40),
                    usage: normalizeUsage(t.usage), turnUsage: normalizeUsage(t.turnUsage), usageAt: tokenNumber(t.usageAt) });
            });
            snapshot.bridgeVersion = clean(data.bridgeVersion, 16);
            if (typeof data.completionEpoch === 'string' && data.completionEpoch && num(data.completionCursor) && data.completionCursor >= 0 && Math.floor(data.completionCursor) === data.completionCursor && Array.isArray(data.completions)) {
                snapshot.completionEpoch = clean(data.completionEpoch, 64);
                snapshot.completionCursor = data.completionCursor;
                feed = { epoch: snapshot.completionEpoch, cursor: snapshot.completionCursor, events: data.completions.slice(-32) };
            }
        } catch (_) { snapshot = null; warning = '数据无效或已过期，请检查本机桥接'; }
    } else {
        unconfigured = source.status === 'unconfigured' || !source.status;
        warning = unconfigured ? '请授权数据源' : '桥接离线，点右上角「桥接」查看启动步骤';
    }
    if (!unconfigured && !snapshot && old.snapshot && Array.isArray(old.snapshot.tasks)) snapshot = old.snapshot;
    if (snapshot) stampTasks(snapshot, old.snapshot, now);
    var colorState = colorActions(input, old, s), styleState = styleActions(input, old, s);
    var settings = Object.assign({}, s, styleState.saved, { __colors: colorState.colors });
    var page = old.page || 'home', pin = old.pin === true;
    if (id === 'pin') pin = !pin;
    if (id === 'edit-style' || styleState.toggle && !old.styleEditorToggle) colorState.editor = null;
    else if (id === 'edit-colors' || colorState.toggle && !old.colorEditorToggle) styleState.editor = null;
    else if (styleState.editor) colorState.editor = null;
    if (styleState.editor || colorState.editor || id === 'bridge-back') page = 'home';
    if (/^(home|bridge-help|stats-(day|week|month)|detail-[a-z0-9-]+)$/.test(id)) page = id;
    if (!snapshot && (page.indexOf('stats-') === 0 || page.indexOf('detail-') === 0)) page = 'home';
    var metric = old.statMetric === 'tokens' ? 'tokens' : 'credits';
    if (id === 'stats-metric-tokens') metric = 'tokens'; else if (id === 'stats-metric-credits') metric = 'credits';
    var filter = String(s.project || '').trim().toLowerCase(); if (filter === '*') filter = '';
    var all = snapshot ? snapshot.tasks.filter(function (t) { return !filter || t.project.toLowerCase().indexOf(filter) >= 0; }) : [];
    var keep = Number(s['keep-done']); if (!isFinite(keep) || s['keep-done'] === undefined) keep = 5; keep = Math.max(0, Math.min(60, keep)) * 60000;
    var visible = all.filter(function (t) {
        if (t.status === 'completed') return keep > 0 && now - (num(t.completedAt) ? t.completedAt : t.updatedAt) <= keep;
        if (t.status === 'interrupted') return now - t.updatedAt <= 43200000;
        return true;
    });
    function rank(t) { return t.status === 'waiting' ? 0 : isRunning(t, now) ? 1 : t.status === 'running' ? 2 : t.status === 'interrupted' ? 3 : t.status === 'completed' ? 4 : 5; }
    visible.sort(function (a, b) { return rank(a) - rank(b) || b.updatedAt - a.updatedAt; });
    var count = Math.max(1, Math.min(5, Math.floor(Number(s['max-tasks'])) || 3)), pages = Math.max(1, Math.ceil(visible.length / count));
    var index = Math.max(0, Math.min(pages - 1, (old.taskPage || 0) + (id === 'tasks-next' ? 1 : id === 'tasks-prev' ? -1 : 0)));
    var rows = visible.slice(index * count, (index + 1) * count);
    var model = { now: now, offset: offset, title: title, snapshot: snapshot, warning: warning, unconfigured: unconfigured, app: bridgeApp(input),
        tasks: rows, allTasks: visible, pin: pin, settings: settings, taskPage: index, pages: pages, metric: metric, stats: snapshot ? snapshot.stats : null,
        coverage: snapshot ? snapshot.coverage : null, binds: {} };
    var completion = snapshot ? completionNotice(old, snapshot, s, now, warning, feed) : null;
    var alerts = alertsFor(model, old, completion, id === 'dismiss-alert');
    model.alert = alerts.active;
    var busy = visible.some(function (t) { return t.status === 'waiting' || isRunning(t, now); });
    var showDonePin = model.alert && model.alert.kind === 'done' && !model.alert.read && !busy && !warning;
    var output = renderModule(model), pinned = output.pinned;
    if (page === 'bridge-help') output = renderBridgeHelp(model, pinned);
    if (page.indexOf('stats-') === 0 && snapshot) output = renderStats(model, model.stats, page.slice(6), metric, pinned);
    if (page.indexOf('detail-') === 0) {
        var matches = all.filter(function (t) { return t.key === page.slice(7); });
        if (matches.length === 1) output = renderTaskDetail(model, matches[0], pinned);
        else page = 'home';
    }
    if (styleState.editor && snapshot) output = renderStyleEditor(styleState.editor, model);
    if (colorState.editor && snapshot) { var colorView = renderColorEditor(colorState.editor); output.status = colorView.status; output.canvas = colorView.canvas; }
    if (showDonePin || alerts.active && alerts.active.kind === 'warning') output.pinned = brandedPin(alerts.active, model);
    else if (!output.pinned && pinned) output.pinned = pinned;
    output.storage = { version: 1, pin: pin, customColors: colorState.colors, colorEditor: colorState.editor, colorEditorToggle: colorState.toggle,
        customStyle: styleState.saved, styleEditor: styleState.editor, styleEditorToggle: styleState.toggle, page: page, taskPage: index,
        statMetric: metric === 'credits' ? undefined : metric, alerts: alerts };
    if (snapshot) { output.storage.snapshot = snapshot; output.storage.completionSeen = completion ? completion.completionSeen : undefined; }
    return output;
}
function action(input) {
    var output = renderPlugin(input, true), id = input.action && input.action.id || '';
    if (id === 'start-bridge') {
        var app = bridgeApp(input);
        if (app) output.launchApp = app;
    }
    return output;
}
// Node 分支与 QuickJS 隔离。只有带 --bridge 的 Node 进程会启动服务。
function startBridge() {
    var fs = require("node:fs"), path = require("node:path"), os = require("node:os"), http = require("node:http"), crypto = require("node:crypto");
    var args = process.argv.slice(2);
    function option(name, fallback) { var i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; }
    var root = path.resolve(option("--home", process.env.QODER_HOME || path.join(os.homedir(), ".qoder-cn")));
    var port = Number(option("--port", "17864"));
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("端口必须在1024至65535之间");
    var limits = { fileBytes: 64 * 1024 * 1024, scanBytes: 96 * 1024 * 1024, lineBytes: 4 * 1024 * 1024, files: 48, projects: 64, directoryEntries: 4096, recentDays: 45, maxTasks: 24, staleTurnMs: 1800000 };
    var bridgeVersion = "1.1.1", cache = new Map(), result, lastScan, lastScanAt = Date.now();
    var projectsRoot = path.join(root, "projects");
    var tokenFile = path.resolve(option("--token-file", process.env.QODER_BRIDGE_TOKEN_FILE || path.join(os.homedir(), ".daozai-qoder-bridge", "token")));
    var token = String(process.env.QODER_BRIDGE_TOKEN || "").trim();
    if (!token) {
        try { token = fs.readFileSync(tokenFile, "utf8").trim(); } catch (_) {}
    }
    if (!token) {
        token = crypto.randomBytes(24).toString("hex");
        try {
            fs.mkdirSync(path.dirname(tokenFile), { recursive: true });
            fs.writeFileSync(tokenFile, token + "\n", { encoding: "utf8", mode: 0o600 });
        } catch (e) {
            console.error("无法写入配对凭据文件：" + tokenFile + "：" + e.message);
            process.exitCode = 1;
            return;
        }
    }
    function authorized(req) {
        var header = req.headers.authorization;
        if (typeof header !== "string") return false;
        var match = /^Bearer[ \t]+([^\s]+)[ \t]*$/i.exec(header);
        if (!match) return false;
        var got = Buffer.from(match[1], "utf8"), want = Buffer.from(token, "utf8");
        return got.length === want.length && crypto.timingSafeEqual(got, want);
    }
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    function dayKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
    function emptyAgg() { return { t: 0, i: 0, c: 0, o: 0, cr: 0, r: 0 }; }
    function addAgg(target, value) { if (!target || !value) return; ["t", "i", "c", "o", "cr", "r"].forEach(function (k) { target[k] = (target[k] || 0) + (value[k] || 0); }); }
    function roundAgg(a) { return { t: a.t, i: a.i, c: a.c, o: a.o, cr: Math.round((a.cr || 0) * 100) / 100, r: a.r }; }
    function toUsage(agg, ctx) {
        if (!agg) return null;
        return { inputTokens: Math.round(agg.i), outputTokens: Math.round(agg.o), cachedInputTokens: Math.round(agg.c), totalTokens: Math.round(agg.t), credits: Math.round((agg.cr || 0) * 10000) / 10000, contextRemainingPct: num(ctx) ? ctx : null };
    }
    var boot = Date.now(), completionEpoch = boot + "-" + process.pid, completionCursor = 0;
    var completions = [], recentCompletions = new Set(), latestCompletion = new Map();
    function rememberCompletion(r, at, incremental) {
        var key = r.id + ":" + at, latest = latestCompletion.get(r.id) || 0;
        // 重读文件时忽略旧历史。连续增量以实际读到的顺序为准。
        if (recentCompletions.has(key) || (!incremental && (at <= latest || (result && at <= boot)))) return;
        recentCompletions.add(key);
        if (recentCompletions.size > 512) recentCompletions.delete(recentCompletions.values().next().value);
        latestCompletion.delete(r.id);
        latestCompletion.set(r.id, Math.max(at, latest));
        if (latestCompletion.size > 128) latestCompletion.delete(latestCompletion.keys().next().value);
        completions.push({ id: r.id, project: r.project, at: at });
        if (completions.length > 32) completions.shift();
        completionCursor++;
    }
    function invalidate(r) { r.historyComplete = false; r.turnOpen = false; r.status = "unknown"; delete r.completedAt; }
    function parseFile(file, stat, budget) {
        var prev = cache.get(file);
        var sameFile = prev && prev.ino === stat.ino && prev.dev === stat.dev;
        if (sameFile && prev.size === stat.size && prev.mtime === stat.mtimeMs) return prev;
        var incremental = sameFile && prev.size >= 0 && stat.size > prev.size;
        var allowance = Math.min(limits.fileBytes, limits.scanBytes - budget.bytesRead);
        function fresh() { return { id: path.basename(file, ".jsonl").slice(-64), project: "Qoder", model: "", status: "unknown", updatedAt: 0, turnOpen: false, turnStartedAt: null, completedAt: null, usage: emptyAgg(), turnUsage: null, usageAt: 0, contextRemainingPct: null, days: {}, hours: {}, badLines: 0, historyComplete: true, truncated: false, deferred: false }; }
        var r = incremental ? JSON.parse(JSON.stringify(prev)) : fresh();
        if (allowance === 0) {
            invalidate(r); r.size = incremental ? prev.size : -1; r.mtime = incremental ? prev.mtime : 0;
            r.ino = stat.ino; r.dev = stat.dev; r.deferred = true; r.truncated = false; cache.set(file, r); return r;
        }
        r.deferred = false;
        var position = incremental ? prev.size : 0, skipLine = incremental && prev.skipLine === true, truncated = false;
        var carry = incremental ? Buffer.from(prev.pendingBytes || "", "base64") : Buffer.alloc(0);
        if (stat.size - position > allowance) {
            invalidate(r); position = stat.size - allowance; skipLine = true; carry = Buffer.alloc(0); truncated = true;
        }
        var readIncremental = incremental;
        function consumeLine(line) {
            var j;
            try { j = JSON.parse(line); } catch (_) { r.badLines = (r.badLines || 0) + 1; return; }
            if (!j || typeof j !== "object") return;
            var type = j.type, cwd = typeof j.cwd === "string" && j.cwd ? clean(path.basename(j.cwd), 32) : "";
            if (cwd) r.project = cwd;
            if (type === "runtime-config") { if (typeof j.model === "string" && j.model) r.model = clean(j.model, 40); return; }
            if (type !== "user" && type !== "assistant" && type !== "system") return;
            var at = typeof j.timestamp === "number" ? j.timestamp : Date.parse(j.timestamp || "");
            if (!isFinite(at) || at <= 0) return;
            if (type === "system") { if (at > r.updatedAt) r.updatedAt = at; return; }
            if (type === "user") {
                var msg = j.message && typeof j.message === "object" ? j.message : {}, content = Array.isArray(msg.content) ? msg.content : [];
                var human = Boolean(j.humanInput && j.humanInput.mode === "prompt");
                if (!human && !j.toolUseResult) human = content.some(function (b) { return b && b.type === "text"; }) && !content.some(function (b) { return b && b.type === "tool_result"; });
                if (human) { r.turnOpen = true; r.turnStartedAt = at; r.turnUsage = null; delete r.completedAt; }
                if (at > r.updatedAt) r.updatedAt = at;
                return;
            }
            var a = j.message && typeof j.message === "object" ? j.message : {};
            if (typeof a.model === "string" && a.model && a.model !== "<synthetic>") r.model = clean(a.model, 40);
            var raw = a.usage && typeof a.usage === "object" ? a.usage : null;
            if (raw) {
                var i = num(raw.input_tokens) && raw.input_tokens > 0 ? Math.round(raw.input_tokens) : 0;
                var o = num(raw.output_tokens) && raw.output_tokens > 0 ? Math.round(raw.output_tokens) : 0;
                var c = num(raw.cache_read_input_tokens) && raw.cache_read_input_tokens > 0 ? Math.round(raw.cache_read_input_tokens) : 0;
                var cr = num(raw.credits) && raw.credits > 0 ? raw.credits : 0;
                var agg = { t: i + o, i: i, c: Math.min(c, i), o: o, cr: cr, r: 1 };
                if (!r.turnOpen) { r.turnOpen = true; r.turnStartedAt = num(r.turnStartedAt) && r.turnStartedAt > 0 ? r.turnStartedAt : at; }
                if (!r.turnUsage) r.turnUsage = emptyAgg();
                addAgg(r.usage, agg); addAgg(r.turnUsage, agg); r.usageAt = at;
                var ratio = num(raw.context_usage_ratio) ? raw.context_usage_ratio : null;
                if (ratio !== null) r.contextRemainingPct = Math.round((1 - Math.max(0, Math.min(1, ratio))) * 1000) / 10;
                var local = new Date(at), dk = dayKey(local), hk = dk + "T" + pad(local.getHours());
                if (!r.days[dk]) r.days[dk] = emptyAgg(); addAgg(r.days[dk], agg);
                if (!r.hours[hk]) r.hours[hk] = emptyAgg(); addAgg(r.hours[hk], agg);
            }
            var stop = typeof a.stop_reason === "string" ? a.stop_reason : "";
            if (stop === "end_turn" || stop === "max_tokens" || stop === "stop_sequence" || stop === "refusal") {
                r.turnOpen = false; r.completedAt = at;
                rememberCompletion(r, at, readIncremental);
            } else if (stop === "tool_use" || stop === "pause_turn") {
                r.turnOpen = true; if (!num(r.turnStartedAt)) r.turnStartedAt = at; delete r.completedAt;
            }
            if (at > r.updatedAt) r.updatedAt = at;
        }
        var fd = fs.openSync(file, "r"), buffer = Buffer.alloc(65536), fileBytes = 0;
        try {
            while (position < stat.size && fileBytes < allowance) {
                var n = fs.readSync(fd, buffer, 0, Math.min(buffer.length, stat.size - position, allowance - fileBytes), position);
                if (!n) break;
                position += n; fileBytes += n; budget.bytesRead += n;
                var chunk = buffer.subarray(0, n), from = 0;
                while (from < chunk.length) {
                    var end = chunk.indexOf(10, from), stopAt = end < 0 ? chunk.length : end;
                    if (skipLine) { if (end >= 0) skipLine = false; }
                    else if (carry.length + stopAt - from > limits.lineBytes) {
                        r.badLines = (r.badLines || 0) + 1; carry = Buffer.alloc(0); skipLine = end < 0;
                    } else {
                        carry = Buffer.concat([carry, chunk.subarray(from, stopAt)]);
                        if (end >= 0) {
                            var line = carry.toString("utf8").trim(); carry = Buffer.alloc(0);
                            if (line) consumeLine(line);
                        }
                    }
                    if (end < 0) break;
                    from = end + 1;
                }
            }
        } finally { fs.closeSync(fd); }
        if (position < stat.size) { invalidate(r); truncated = true; }
        r.truncated = truncated;
        budget.maxFileBytes = Math.max(budget.maxFileBytes, fileBytes);
        r.pendingBytes = carry.toString("base64"); r.skipLine = skipLine;
        r.size = position; r.mtime = position === stat.size ? stat.mtimeMs : 0; r.ino = stat.ino; r.dev = stat.dev;
        cache.set(file, r); return r;
    }
    function buildPayload(records, now, error, coverage) {
        if (coverage.status === "unavailable") {
            return { schema: 1, bridgeVersion: bridgeVersion, observedAt: now, error: error,
                completionEpoch: completionEpoch, completionCursor: completionCursor, completions: [],
                tasks: [], stats: null, coverage: coverage };
        }
        var today = new Date(now), todayKey = dayKey(today), monthPrefix = today.getFullYear() + "-" + pad(today.getMonth() + 1) + "-";
        var weekday = (today.getDay() + 6) % 7, weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekday);
        var daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate(), weekKeys = [], monthKeys = [], i;
        for (i = 0; i < 7; i++) weekKeys.push(dayKey(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i)));
        for (i = 1; i <= daysInMonth; i++) monthKeys.push(monthPrefix + pad(i));
        var dayAggs = {}, hourAggs = {}, projectAggs = { day: {}, week: {}, month: {} }, tasks = [];
        function addProject(map, name, agg) { var slot = map[name] || (map[name] = emptyAgg()); addAgg(slot, agg); }
        records.forEach(function (r) {
            var name = r.project || "Qoder";
            Object.keys(r.days || {}).forEach(function (dk) {
                var agg = r.days[dk];
                if (!dayAggs[dk]) dayAggs[dk] = emptyAgg(); addAgg(dayAggs[dk], agg);
                if (dk === todayKey) addProject(projectAggs.day, name, agg);
                if (weekKeys.indexOf(dk) >= 0) addProject(projectAggs.week, name, agg);
                if (dk.indexOf(monthPrefix) === 0) addProject(projectAggs.month, name, agg);
            });
            Object.keys(r.hours || {}).forEach(function (hk) {
                if (hk.slice(0, 10) !== todayKey) return;
                var h = Number(hk.slice(11, 13)); if (!(h >= 0 && h < 24)) return;
                if (!hourAggs[todayKey]) hourAggs[todayKey] = new Array(24).fill(null);
                if (!hourAggs[todayKey][h]) hourAggs[todayKey][h] = emptyAgg();
                addAgg(hourAggs[todayKey][h], r.hours[hk]);
            });
            var status = r.turnOpen ? (now - (r.updatedAt || 0) > limits.staleTurnMs ? "interrupted" : "running") : (r.completedAt ? "completed" : "unknown");
            tasks.push({ id: r.id, project: name, status: status, updatedAt: r.updatedAt || 0, startedAt: r.turnStartedAt || null,
                completedAt: status === "completed" ? r.completedAt : null, model: r.model || "",
                usage: toUsage(r.usage, r.contextRemainingPct), turnUsage: r.turnUsage ? toUsage(r.turnUsage, r.contextRemainingPct) : null, usageAt: r.usageAt || null });
        });
        function rank(t) { return t.status === "running" ? 0 : t.status === "interrupted" ? 1 : t.status === "completed" ? 2 : 3; }
        tasks.sort(function (a, b) { return rank(a) - rank(b) || b.updatedAt - a.updatedAt; });
        tasks = tasks.slice(0, limits.maxTasks);
        function total(keys) { var sum = emptyAgg(); keys.forEach(function (k) { if (dayAggs[k]) addAgg(sum, dayAggs[k]); }); return roundAgg(sum); }
        function series(keys) { return keys.map(function (k) { return dayAggs[k] ? roundAgg(dayAggs[k]) : null; }); }
        function projectList(map, metric) {
            var list = Object.keys(map).map(function (name) { var o = roundAgg(map[name]); o.name = name; return o; });
            if (metric === "credits") list.sort(function (a, b) { return b.cr - a.cr || b.t - a.t || b.r - a.r || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
            else list.sort(function (a, b) { return b.t - a.t || b.cr - a.cr || b.r - a.r || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
            return list.slice(0, 12);
        }
        var dayBars = [], todayHours = hourAggs[todayKey] || new Array(24).fill(null);
        for (i = 0; i < 24; i++) dayBars.push(todayHours[i] ? roundAgg(todayHours[i]) : null);
        var stats = {
            day: { key: todayKey, bars: dayBars, total: total([todayKey]), projectsByTokens: projectList(projectAggs.day, "tokens"), projectsByCredits: projectList(projectAggs.day, "credits") },
            week: { key: dayKey(weekStart), bars: series(weekKeys), total: total(weekKeys), projectsByTokens: projectList(projectAggs.week, "tokens"), projectsByCredits: projectList(projectAggs.week, "credits") },
            month: { key: todayKey.slice(0, 7), bars: series(monthKeys), total: total(monthKeys), projectsByTokens: projectList(projectAggs.month, "tokens"), projectsByCredits: projectList(projectAggs.month, "credits") }
        };
        return { schema: 1, bridgeVersion: bridgeVersion, observedAt: now, error: error,
            completionEpoch: completionEpoch, completionCursor: completionCursor, completions: completions,
            tasks: tasks, stats: stats, coverage: coverage };
    }
    function scan() {
        var now = Date.now(), files = [], cutoff = now - limits.recentDays * 86400000, reasons = [], unavailable = false;
        var budget = { bytesRead: 0, maxFileBytes: 0, filesRead: 0, truncatedFiles: 0, deferredFiles: 0, entriesExamined: 0 };
        var projectDirs = [], limitHit = false, statErrors = 0;
        try {
            var rootEntries = fs.readdirSync(projectsRoot, { withFileTypes: true }), dirs = 0;
            rootEntries.forEach(function (entry) {
                if (budget.entriesExamined >= limits.directoryEntries) { limitHit = true; return; }
                budget.entriesExamined++;
                if (!entry.isDirectory()) return;
                dirs++;
                if (dirs <= limits.projects) projectDirs.push(path.join(projectsRoot, entry.name));
            });
            if (dirs > limits.projects) reasons.push("项目目录超过 " + limits.projects + " 个，仅扫描前 " + limits.projects + " 个");
        } catch (_) { unavailable = true; reasons.push("Qoder 会话目录不存在或不可读"); }
        var unreadableProjects = 0;
        if (!unavailable) {
            projectDirs.forEach(function (folder) {
                try {
                    fs.readdirSync(folder, { withFileTypes: true }).forEach(function (entry) {
                        if (budget.entriesExamined >= limits.directoryEntries) { limitHit = true; return; }
                        budget.entriesExamined++;
                        if (!entry.isFile() || !entry.name.endsWith(".jsonl")) return;
                        var file = path.join(folder, entry.name);
                        try {
                            var stat = fs.lstatSync(file);
                            if (stat.isFile() && !stat.isSymbolicLink() && stat.mtimeMs >= cutoff) files.push({ file: file, stat: stat });
                        } catch (_) { statErrors++; }
                    });
                } catch (_) { unreadableProjects++; }
            });
            if (unreadableProjects > 0) reasons.push(unreadableProjects + " 个项目目录不可读，部分会话未扫描");
            if (limitHit) reasons.push("目录枚举达到上限，部分条目未扫描");
            if (statErrors > 0) reasons.push(statErrors + " 个会话文件信息读取失败，部分会话未统计");
        }
        files.sort(function (a, b) { return b.stat.mtimeMs - a.stat.mtimeMs; });
        var filesMatched = files.length;
        if (filesMatched > limits.files) reasons.push("会话文件超过 " + limits.files + " 个，仅统计最近 " + limits.files + " 个");
        var selected = unavailable ? [] : files.slice(0, limits.files), records = [], badLines = 0;
        selected.forEach(function (f) {
            try {
                var rec = parseFile(f.file, f.stat, budget);
                if (rec.truncated) budget.truncatedFiles++;
                if (rec.deferred) budget.deferredFiles++;
                if (rec.badLines > 0) badLines += rec.badLines;
                budget.filesRead++;
                records.push(rec);
            } catch (_) { reasons.push("部分会话记录读取失败，将在下次重试"); }
        });
        if (badLines > 0) reasons.push("部分会话记录无法解析或过长，已跳过 " + badLines + " 行");
        if (budget.deferredFiles > 0) reasons.push("扫描预算用完，" + budget.deferredFiles + " 个文件未读取");
        if (budget.truncatedFiles > 0) reasons.push("部分会话文件较大或扫描预算受限，仅统计末尾部分");
        var uniqueReasons = reasons.filter(function (r, i) { return reasons.indexOf(r) === i; });
        var coverage = {
            status: unavailable ? "unavailable" : uniqueReasons.length ? "partial" : "complete",
            reasons: uniqueReasons,
            filesMatched: filesMatched,
            filesSelected: selected.length,
            filesRead: budget.filesRead,
            truncatedFiles: budget.truncatedFiles,
            deferredFiles: budget.deferredFiles,
            badLines: badLines
        };
        lastScan = Object.assign({}, budget, { coverage: coverage.status, badLines: badLines });
        var keep = new Set(selected.map(function (f) { return f.file; }));
        cache.forEach(function (_, key) { if (!keep.has(key)) cache.delete(key); });
        result = buildPayload(records, now, uniqueReasons.join("；"), coverage);
        lastScanAt = Date.now();
    }
    scan();
    // 文件变动触发采集；1秒轮询兜底。请求时再按需检查，避免双重轮询延迟。
    var scanPending = null, watcher = null;
    function update() { scan(); }
    function schedule() { if (!scanPending) scanPending = setTimeout(function () { scanPending = null; update(); }, 100); }
    try {
        watcher = fs.watch(projectsRoot, { recursive: true }, function (event, file) {
            if (file && !String(file).endsWith(".jsonl")) return;
            schedule();
        });
        watcher.on("error", function () { if (watcher) { watcher.close(); watcher = null; } });
    } catch (_) {}
    var timer = setInterval(update, 1000);
    var server = http.createServer(function (req, res) {
        // 禁止网页跨域读取；固定 Host 防止 DNS rebinding；再校验岛仔授权后注入的配对凭据。
        if (req.headers.origin || req.headers.host !== "127.0.0.1:" + port) { res.writeHead(403); res.end(); return; }
        if (!authorized(req)) {
            res.writeHead(401, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "WWW-Authenticate": 'Bearer realm="daozai-qoder-bridge"' });
            res.end('{"error":"unauthorized"}');
            return;
        }
        if (req.method === "GET" && req.url === "/health") {
            res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
            res.end(JSON.stringify({ service: "daozai-qoder-bridge", version: bridgeVersion, limits: limits, scan: lastScan, endpoint: "http://127.0.0.1:" + port + "/qoder", pid: process.pid, scanIntervalMs: 1000 }));
            return;
        }
        if (req.method === "POST" && req.url === "/ack") {
            var size = 0, tooBig = false;
            req.on("data", function (chunk) { size += chunk.length; if (size > 8192) tooBig = true; });
            req.on("end", function () { if (tooBig) { res.writeHead(413); res.end(); return; } res.writeHead(204, { "Cache-Control": "no-store" }); res.end(); });
            return;
        }
        if (req.method !== "GET" || req.url !== "/qoder") { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        if (Date.now() - lastScanAt > 200) update();
        res.end(JSON.stringify(result));
    });
    server.on("error", function (e) { clearInterval(timer); if (scanPending) clearTimeout(scanPending); if (watcher) watcher.close(); console.error("桥接启动失败：" + e.message); process.exitCode = 1; });
    server.listen(port, "127.0.0.1", function () {
        console.log("岛仔 Qoder 只读桥接：http://127.0.0.1:" + port + "/qoder\n配对凭据（Bearer token）：" + token + "\n凭据文件：" + tokenFile + "\nQoder 目录：" + root + "\nCtrl+C 停止；仅读取本机会话统计，不读取凭据与消息正文。");
    });
    function stop() { clearInterval(timer); if (scanPending) clearTimeout(scanPending); if (watcher) watcher.close(); server.close(); }
    process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
if (typeof process !== "undefined" && typeof require === "function" && process.argv.indexOf("--bridge") >= 0) startBridge();
