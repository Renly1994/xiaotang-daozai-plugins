// Todoist 待办 · 岛仔插件（api: 1 / runtime: js / owner: status）
//
// 取数：清单声明了三个只读 HTTPS 来源，都由宿主按 Authorization: Bearer 带令牌请求
//   tasks = 设置里的默认筛选；week = 7 天内；all = 全部未完成
// 展示：独立状态详情页，返回 {status, storage}。
//   页面内按钮切换筛选档 / 展开更多，数据来自 storage 里的三档快照，不用等下次联网。

var CACHE_VERSION = 2;
var MAX_CACHE = 20;
var MAX_ITEMS = 8;
var STEP = 3;

var TAB_TASKS = 0;
var TAB_WEEK = 1;
var TAB_ALL = 2;
var TABS = [
    { key: "tasks", name: "默认" },
    { key: "week", name: "本周" },
    { key: "all", name: "全部" }
];

var URL_TODO = "https://todoist.com/app/today";
var URL_TOKEN = "https://todoist.com/app/settings/integrations/developer";
var URL_TASK = "https://app.todoist.com/app/task/";

// 没授权本机应用时，页面底部提示一次路径来源（路径由宿主管理，插件预置不了）
var NOTE_NO_APP = "想点列表直接开客户端：设置 → 插件 → 本机应用添加 Todoist.exe";

// 有告警时不叠加提示，免得压掉真正的错误信息
function withNote(status, appId) {
    if (!appId && !status.alert) status.note = NOTE_NO_APP;
    return status;
}

// 已授权本机应用（apps.launch）时点行直接启动程序，没授权就回落成打开网页
function appOf(input) {
    var list = input && input.localApps;
    if (!Array.isArray(list)) return "";
    for (var i = 0; i < list.length; i++) {
        var app = list[i];
        if (app && typeof app === "object" && app.id) return String(app.id);
    }
    return "";
}

function openButton(appId) {
    if (appId) return { id: "launch", label: "打开待办" };
    return { id: "open-today", label: "打开待办", open: URL_TODO };
}

// ── 文本与日期小工具 ─────────────────────────────────────────

function oneLine(v) {
    return String(v === null || v === undefined ? "" : v)
        .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function clip(v, n) {
    var arr = Array.from(oneLine(v));
    return arr.length <= n ? arr.join("") : arr.slice(0, n - 1).join("") + "…";
}

function pad2(n) {
    return String(n).padStart(2, "0");
}

// "YYYY-MM-DD" → 以天为单位的整数；不是这个格式就返回 null
function dayNum(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v === null || v === undefined ? "" : v));
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
}

function labelOfDay(n) {
    var d = new Date(n * 86400000);
    return pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

function tzOffsetOf(input) {
    var tz = input && input.tz;
    if (tz && Number.isFinite(Number(tz.offset_minutes))) return Number(tz.offset_minutes);
    return -new Date().getTimezoneOffset();
}

function todayOf(input) {
    var t = input && input.today;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(t || ""))) return String(t);
    var ms = Number(input && input.now);
    if (!Number.isFinite(ms) || ms <= 0) ms = Date.now();
    var d = new Date(ms + tzOffsetOf(input) * 60000);
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

function todayNumOf(input) {
    var n = dayNum(todayOf(input));
    return n === null ? Math.floor(Date.now() / 86400000) : n;
}

// ── 设置 ────────────────────────────────────────────────────

function settingsOf(input) {
    var s = (input && input.settings) || {};
    var raw = Number(s.max_items);
    var max = Number.isFinite(raw) ? Math.floor(raw) : 5;
    if (max < 1) max = 1;
    if (max > MAX_ITEMS) max = MAX_ITEMS;
    var filter = oneLine(s.filter) || "today | overdue";
    if (Array.from(filter).length > 200) filter = Array.from(filter).slice(0, 200).join("");
    return {
        filter: filter,
        target: /^\d{4}-\d{2}-\d{2}$/.test(String(s.target || "")) ? String(s.target) : "",
        max: max
    };
}

// ── 数据源 ──────────────────────────────────────────────────

function sourceOf(input, key) {
    var all = input && input.sources;
    if (all && all[key]) return all[key];
    // 旧写法只有一个 source 或只声明了 tasks
    if (key === "tasks") {
        if (input && input.source) return input.source;
        if (all && typeof all === "object") {
            var keys = Object.keys(all);
            if (keys.length === 1) return all[keys[0]];
        }
    }
    return null;
}

function taskOf(raw, offMin) {
    if (!raw || typeof raw !== "object") return null;
    var content = oneLine(raw.content);
    if (!content) return null;
    var due = raw.due && typeof raw.due === "object" ? raw.due : null;
    var day = "";
    var time = "";
    if (due) {
        var dateStr = oneLine(due.date);
        var stamp = oneLine(due.datetime) || dateStr;
        var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(stamp);
        if (m) {
            day = m[1];
            time = m[2] + ":" + m[3];
            // 带 Z 或显式偏移的时刻是绝对时间，换算到本机时区再显示
            if (/Z$|[+-]\d{2}:\d{2}$/.test(stamp)) {
                var ms = Date.parse(stamp);
                if (Number.isFinite(ms)) {
                    var d = new Date(ms + offMin * 60000);
                    day = d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
                    time = pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
                }
            }
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            day = dateStr;
        }
    }
    return {
        id: oneLine(raw.id),
        content: content,
        day: day,
        time: time,
        pri: Number(raw.priority) || 1,
        rec: !!(due && due.is_recurring)
    };
}

function sortTasks(list) {
    list.sort(function (a, b) {
        var da = dayNum(a.day);
        var db = dayNum(b.day);
        if (da === null && db !== null) return 1;
        if (db === null && da !== null) return -1;
        if (da !== null && db !== null && da !== db) return da - db;
        if (a.pri !== b.pri) return b.pri - a.pri;
        return a.content < b.content ? -1 : a.content > b.content ? 1 : 0;
    });
    return list;
}

function readTasks(src, offMin) {
    if (!src || typeof src !== "object") return { tasks: [], error: "missing" };
    var status = String(src.status || "");
    if (status === "unconfigured") return { tasks: [], error: "noToken" };
    if (status === "offline") return { tasks: [], error: "offline" };
    var body = typeof src.text === "string" ? src.text.replace(/^\uFEFF/, "").trim() : "";
    if (!body) return { tasks: [], error: "empty" };

    var json;
    try {
        json = JSON.parse(body);
    } catch (e) {
        return { tasks: [], error: "badJson" };
    }

    var rows = null;
    if (json && Array.isArray(json.results)) rows = json.results;
    else if (Array.isArray(json)) rows = json; // 老接口的裸数组，顺手兼容
    if (rows) {
        var tasks = [];
        for (var i = 0; i < rows.length; i++) {
            var t = taskOf(rows[i], offMin);
            if (t) tasks.push(t);
        }
        return { tasks: sortTasks(tasks), error: "" };
    }

    // 错误正文：{error, error_tag, error_code}
    var tag = json && typeof json === "object" ? oneLine(json.error_tag || json.error) : "";
    var code = json && typeof json === "object" ? Number(json.error_code) : 0;
    if (/UNAUTHORIZED|AUTHENTICATION/i.test(tag) || code === 477) return { tasks: [], error: "badToken" };
    if (/ARGUMENT/i.test(tag)) return { tasks: [], error: "badFilter" };
    if (/RATE|LIMIT/i.test(tag)) return { tasks: [], error: "busy" };
    if (tag) return { tasks: [], error: "api", detail: clip(tag, 40) };
    return { tasks: [], error: "badJson" };
}

// ── 快照 ────────────────────────────────────────────────────

function packTasks(tasks) {
    var keep = [];
    for (var i = 0; i < tasks.length && i < MAX_CACHE; i++) {
        keep.push([tasks[i].id, clip(tasks[i].content, 40), tasks[i].day, tasks[i].time, tasks[i].pri]);
    }
    return keep;
}

function unpackTasks(rows) {
    var out = [];
    if (!Array.isArray(rows)) return out;
    for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (!Array.isArray(row) || !row[1]) continue;
        out.push({
            id: String(row[0] || ""),
            content: oneLine(row[1]),
            day: String(row[2] || ""),
            time: String(row[3] || ""),
            pri: Number(row[4]) || 1,
            rec: false
        });
    }
    return sortTasks(out);
}

function tabOf(input) {
    var n = Number(input && input.storage && input.storage.tab);
    if (!Number.isFinite(n)) return TAB_TASKS;
    n = Math.floor(n);
    return n >= 0 && n < TABS.length ? n : TAB_TASKS;
}

function moreOf(input) {
    var n = Number(input && input.storage && input.storage.more);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(Math.floor(n), MAX_ITEMS);
}

// ── 状态页 ──────────────────────────────────────────────────

function detailOf(task, todayNum) {
    var n = dayNum(task.day);
    if (n === null) return "无日期";
    var diff = todayNum - n; // >0 逾期，0 今天，<0 将来
    if (diff > 0) return "逾期 " + diff + " 天";
    if (diff === 0) return task.time ? "今天 " + task.time : "今天";
    if (diff === -1) return "明天";
    return labelOfDay(n);
}

function countdownOf(target, todayNum) {
    var n = dayNum(target);
    if (n === null) return "";
    var diff = n - todayNum;
    if (diff > 0) return "距 " + labelOfDay(n) + " " + diff + " 天";
    if (diff === 0) return labelOfDay(n) + " 就是今天";
    return labelOfDay(n) + " 已过 " + -diff + " 天";
}

function countsOf(tasks, todayNum) {
    var today = 0;
    var overdue = 0;
    for (var i = 0; i < tasks.length; i++) {
        var n = dayNum(tasks[i].day);
        if (n === null) continue;
        if (n < todayNum) overdue++;
        else if (n === todayNum) today++;
    }
    return { today: today, overdue: overdue };
}

// list 组件：每项前一个空选框；授权了本机应用就点行启动程序，否则打开该任务的网页
// 颜色点：逾期红、今天蓝、以后灰
function listOf(tasks, todayNum, max, appId) {
    var out = [];
    var show = Math.min(tasks.length, max, MAX_ITEMS);
    for (var i = 0; i < show; i++) {
        var t = tasks[i];
        var n = dayNum(t.day);
        var item = { label: "□ " + clip(t.content, 26) };
        var detail = detailOf(t, todayNum);
        if (detail) item.detail = clip(detail, 80);
        if (n !== null && n < todayNum) item.state = "error";
        else if (n !== null && n === todayNum) item.state = "running";
        else item.state = "idle";
        if (appId) item.action = "launch";
        else if (t.id) item.open = URL_TASK + encodeURIComponent(t.id);
        out.push(item);
    }
    return out;
}

function tabButtonLabel(tab) {
    if (tab === TAB_TASKS) return "看本周";
    if (tab === TAB_WEEK) return "看全部";
    return "看默认";
}

function actionsOf(tab, more, total, max, auth, appId) {
    if (auth) {
        return [
            { id: "open-token", label: "令牌设置", open: URL_TOKEN },
            openButton(appId)
        ];
    }
    var list = [{ id: "tab", label: tabButtonLabel(tab) }];
    if (total > max) list.push({ id: "more", label: "再看 3 条" });
    list.push(openButton(appId));
    return list.slice(0, 3);
}

// 标题行：把统计、隐藏条数、倒计时压成一行，省掉独立的摘要行
function headOf(settings, tasks, todayNum, tab, shown, stale) {
    var counts = countsOf(tasks, todayNum);
    var parts = [];
    parts.push(stale ? "缓存 " + tasks.length + " 项" : tasks.length + " 项待办");
    if (tab !== TAB_TASKS) parts.push(TABS[tab].name);
    if (counts.overdue > 0) parts.push("逾期 " + counts.overdue);
    else parts.push("今天 " + counts.today);
    if (tasks.length > shown) parts.push("另 " + (tasks.length - shown) + " 项");
    var count = countdownOf(settings.target, todayNum);
    if (count) parts.push(count);
    return clip(parts.join(" · "), 40);
}

function pageOf(settings, tasks, todayNum, tab, more, stale, appId) {
    var max = Math.min(MAX_ITEMS, settings.max + more);
    var shown = Math.min(tasks.length, max);
    var status = {
        state: stale ? "offline" : tasks.length ? "succeeded" : "idle",
        label: headOf(settings, tasks, todayNum, tab, shown, stale),
        items: listOf(tasks, todayNum, max, appId),
        actions: actionsOf(tab, more, tasks.length, max, false, appId)
    };
    if (!tasks.length) status.label = stale ? "缓存为空" : "没有待办";
    if (stale) status.alert = "暂时连不上 Todoist，显示上次同步的内容";
    return status;
}

function errorStatus(code, detail, tab, more, appId) {
    var auth = code === "noToken" || code === "badToken";
    var base = { actions: actionsOf(tab, more, 0, 0, auth, appId) };
    if (code === "noToken") {
        base.state = "paused";
        base.label = "等待授权";
        base.alert = "在插件授权里填 Todoist API 令牌";
    } else if (code === "badToken") {
        base.state = "error";
        base.label = "令牌无效";
        base.alert = "重新授权 Todoist，或到开发者设置里换一个新令牌";
    } else if (code === "badFilter") {
        base.state = "error";
        base.label = "筛选条件有误";
        base.alert = "检查设置里的筛选条件，例如 today | overdue";
    } else if (code === "busy") {
        base.state = "offline";
        base.label = "请求太频繁";
        base.alert = "Todoist 限流了，稍后自动重试";
    } else if (code === "offline") {
        base.state = "offline";
        base.label = "连不上 Todoist";
        base.alert = "网络或 Todoist 暂时不可用，稍后自动重试";
    } else if (code === "api") {
        base.state = "error";
        base.label = "Todoist 报错";
        base.alert = clip("返回：" + (detail || "未知错误"), 120);
    } else if (code === "missing") {
        base.state = "paused";
        base.label = "等待授权";
        base.alert = "还没有可用的 Todoist 数据源";
    } else if (code === "empty") {
        base.state = "offline";
        base.label = "没有返回数据";
        base.alert = "Todoist 返回了空内容，稍后自动重试";
    } else {
        base.state = "error";
        base.label = "返回格式异常";
        base.alert = "Todoist 返回的内容不是预期的 JSON";
    }
    return base;
}

// ── 岛上常驻（island.pinned）──────────────────────────────────
// text 最多 12 字，value 最多 24 字。收起时显示在岛体上，随 refresh 更新。
function pinnedOf(tasks, todayNum) {
    if (!tasks.length) return { text: "无待办" };
    var counts = countsOf(tasks, todayNum);
    var value = counts.overdue > 0 ? "逾期 " + counts.overdue : counts.today > 0 ? "今天 " + counts.today : "";
    var out = { text: "待办 " + tasks.length };
    if (value) out.value = clip(value, 24);
    return out;
}

function pinnedFrom(pages, todayNum) {
    var page = pages && pages["tasks"];
    if (!page) return null;
    // 令牌问题不给常驻位显示旧数字
    if (page.error === "noToken" || page.error === "badToken" || page.error === "missing") return null;
    return pinnedOf(page.tasks, todayNum);
}

// ── 入口 ────────────────────────────────────────────────────

function refresh(input) {
    var settings = settingsOf(input);
    var todayNum = todayNumOf(input);
    var tab = tabOf(input);
    var more = moreOf(input);

    var nowMs = Number(input && input.now);
    if (!Number.isFinite(nowMs) || nowMs <= 0) nowMs = Date.now();

    var old = input && input.storage && typeof input.storage === "object" ? input.storage : null;
    var oldTabs = old && old.v === CACHE_VERSION && old.tabs && typeof old.tabs === "object" ? old.tabs : {};

    var off = tzOffsetOf(input);
    var tabs = {};
    var pages = {};

    for (var i = 0; i < TABS.length; i++) {
        var key = TABS[i].key;
        var read = readTasks(sourceOf(input, key), off);
        var tasks = read.tasks;
        var previous = unpackTasks(oldTabs[key]);
        var staleOne = false;
        // 令牌问题不拿旧快照兜底，免得看起来像正常数据
        var noFallback = read.error === "noToken" || read.error === "badToken";
        if (read.error && previous.length && !noFallback) {
            tasks = previous;
            staleOne = true;
        }
        tabs[key] = packTasks(tasks);
        pages[key] = { tasks: tasks, error: read.error, detail: read.detail, stale: staleOne };
    }

    var current = pages[TABS[tab].key];
    var stale = current.stale || (!!current.error && current.tasks.length > 0);
    var appId = appOf(input);
    var status;
    if (current.error && !current.tasks.length) {
        status = errorStatus(current.error, current.detail, tab, more, appId);
    } else {
        status = pageOf(settings, current.tasks, todayNum, tab, more, stale, appId);
    }

    // 没有令牌或令牌失效时清掉三档快照，避免旧数据被当成有效结果
    if (current.error === "noToken" || current.error === "badToken") {
        tabs = { tasks: [], week: [], all: [] };
    }

    var out = {
        status: withNote(status, appId),
        pinned: pinnedFrom(pages, todayNum),
        storage: { v: CACHE_VERSION, at: nowMs, day: todayOf(input), tab: tab, more: more, tabs: tabs, app: appId }
    };
    return out;
}

// 页面内按钮：只切快照，不发请求；切档时请宿主 60 秒后再联网刷新一次
function action(input) {
    var settings = settingsOf(input);
    var todayNum = todayNumOf(input);
    var st = input && input.storage && typeof input.storage === "object" ? input.storage : null;
    var id = input && input.action ? String(input.action.id || "") : "";
    // 点击时优先用宿主本次给的授权列表，拿不到就沿用上次刷新记下的应用 id
    var appId = appOf(input) || (st && st.v === CACHE_VERSION ? String(st.app || "") : "");

    if (!st || st.v !== CACHE_VERSION) {
        return {
            status: {
                state: "idle",
                label: "还没有数据",
                alert: "等这次联网刷新完成后再点",
                items: [],
                actions: actionsOf(TAB_TASKS, 0, 0, 0, false, appId)
            }
        };
    }
    var tab = tabOf(input);
    var more = moreOf(input);
    if (id === "tab") tab = (tab + 1) % TABS.length;
    else if (id === "more") more = Math.min(more + STEP, MAX_ITEMS);

    var tasks = unpackTasks(st.tabs && st.tabs[TABS[tab].key]);
    var status = tasks.length
        ? pageOf(settings, tasks, todayNum, tab, more, false, appId)
        : {
            state: "idle",
            label: "这档没有数据",
            items: [],
            actions: actionsOf(tab, more, 0, 0, false, appId)
        };

    var nowMs = Number(input && input.now);
    if (!Number.isFinite(nowMs) || nowMs <= 0) nowMs = Date.now();

    var out = {
        status: withNote(status, appId),
        pinned: pinnedOf(unpackTasks(st.tabs && st.tabs[TABS[TAB_TASKS].key]), todayNum),
        storage: { v: CACHE_VERSION, at: Number(st.at) || nowMs, day: String(st.day || ""), tab: tab, more: more, tabs: st.tabs, app: appId }
    };
    // 点列表行或「打开待办」：宿主按授权记录启动本机程序（路径与命令行都在宿主侧）
    if (id === "launch" && appId) out.launchApp = appId;
    if (id === "tab") out.next_refresh_at = Math.floor(nowMs / 1000) + 60;
    return out;
}
