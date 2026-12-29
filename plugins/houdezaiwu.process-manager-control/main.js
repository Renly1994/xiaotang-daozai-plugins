// 岛仔「进程管理器」插件入口（同名进程合并成一个应用行）
// 数据：GET http://127.0.0.1:39778/procs（本机桥接器）
// 动作：POST /kill 强制结束一个应用的全部进程（含子进程）
// 列表用画布绘制 + 滚轮滑动；点一行即选中，也可以填序号/应用名后点「结束」。
// 约束：每次调用 30ms 内跑完；画布 1500 图元 / 2000 字 / 输出 64 KiB。

var MAX_ROWS = 36;   // 画布行数上限（受 2000 字文字额度约束）
var ROW = 22;        // 每行高度
var VIEW = 176;      // 画布可见高度
var RESULT_TTL = 45000;

function clip(value, max) {
  var text = String(value == null ? "" : value);
  var chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("") : text;
}

function nowOf(input) {
  return typeof input.now === "number" ? input.now : Date.now();
}

function memText(mb) {
  var n = Number(mb);
  if (!(n > 0)) return "—";
  return n >= 1024 ? (n / 1024).toFixed(1) + " GB" : Math.round(n) + " MB";
}

function cpuText(value) {
  var n = Number(value);
  if (!isFinite(n) || n < 0) return "—";
  return (n >= 10 ? String(Math.round(n)) : n.toFixed(1)) + "%";
}

function dotColor(cpu) {
  var n = Number(cpu);
  if (n >= 50) return "#E26663";
  if (n >= 12) return "#6398E5";
  return "#7A8296";
}

function sanitizeLocked(v) {
  if (!v || typeof v !== "object") return null;
  if (!Array.isArray(v.targets) || !v.targets.length || v.targets.length > 64) return null;
  if (typeof v.at !== "number" || typeof v.sourceAt !== "number") return null;
  var targets = [];
  for (var i = 0; i < v.targets.length; i += 1) {
    var t = v.targets[i];
    if (!t || typeof t.pid !== "number" || typeof t.name !== "string" || typeof t.startedAt !== "number" || !(t.startedAt > 0)) return null;
    targets.push({ pid: t.pid, name: t.name, startedAt: t.startedAt });
  }
  return {
    key: String(v.key || ""),
    name: String(v.name || ""),
    rootPid: Number(v.rootPid) || 0,
    count: targets.length,
    targets: targets,
    sourceAt: v.sourceAt,
    instance: typeof v.instance === "string" ? v.instance : "",
    at: v.at,
  };
}

function loadState(input) {
  var raw = input.storage || {};
  var settings = input.settings || {};
  var sort = raw.sort === "cpu" || raw.sort === "name" || raw.sort === "mem" ? raw.sort : "mem";
  var st = {
    sort: sort,
    sortSetting: typeof raw.sortSetting === "string" ? raw.sortSetting : "",
    q: typeof raw.q === "string" ? raw.q : "",
    f: typeof raw.f === "string" ? raw.f : "",
    sel: sanitizeLocked(raw.sel),
    pending: sanitizeLocked(raw.pending),
    submitting: sanitizeLocked(raw.submitting),
    result: raw.result && typeof raw.result.at === "number" ? raw.result : null,
  };
  var want = settings.sort === "cpu" || settings.sort === "name" ? settings.sort : "mem";
  if (st.sortSetting !== want) {
    st.sort = want;
    st.sortSetting = want;
  }
  return st;
}

var STALE_MS = 150000;   // 快照超过 2.5 分钟算过期（正常每 60 秒刷新一次）

function readSource(input) {
  var src = input.source;
  if (!src || src.status === "unconfigured") return { kind: "unconfigured" };
  if (src.status !== "ready") return { kind: "offline" };
  var data;
  try {
    data = JSON.parse(src.text);
  } catch (error) {
    return { kind: "bad" };
  }
  if (!data || !Array.isArray(data.procs) || !data.mem || typeof data.at !== "number") return { kind: "bad" };
  var now = typeof input.now === "number" ? input.now : Date.now();
  var age = now - data.at;
  if (!isFinite(age) || age < -60000) return { kind: "bad" };
  if (age > STALE_MS) return { kind: "stale", data: data, age: age };
  return { kind: "ready", data: data, age: age };
}

function clockText(ms) {
  var d = new Date(ms);
  var h = d.getHours();
  var m = d.getMinutes();
  var sec = d.getSeconds();
  return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
}

function ageText(ms) {
  var mins = Math.round(ms / 60000);
  if (mins >= 1) return mins + " 分钟前";
  return Math.max(1, Math.round(ms / 1000)) + " 秒前";
}

// 按进程树把「同一个应用」的进程合并：找到应用根进程（父进程是系统壳/启动器就停），
// 根 + 它的子进程算一个应用；根是系统/壳进程时退回按名字合并。
var SHELL_NAMES = {
  explorer: 1, svchost: 1, services: 1, wininit: 1, system: 1, smss: 1, csrss: 1, dwm: 1,
  cmd: 1, powershell: 1, pwsh: 1, wscript: 1, cscript: 1, conhost: 1, runtimebroker: 1,
  sihost: 1, taskhostw: 1, searchhost: 1, startmenuexperiencehost: 1, shellexperiencehost: 1,
  textinputhost: 1, applicationframehost: 1, wmiprvse: 1, backgroundtaskhost: 1, dllhost: 1,
  // 启动器/快速启动：它们会 spawn 各种应用，不能当作父应用把大家并进来
  utools: 1, everything: 1, listary: 1, powertoys: 1, wox: 1, flow: 1, quicklook: 1,
  gamebar: 1, startallback: 1, taskmgr: 1,
};

function normName(name) {
  return String(name == null ? "" : name).toLowerCase().replace(/\.exe$/, "");
}

function groupProcs(data) {
  var procs = data.procs;
  var byPid = {};
  var i;
  for (i = 0; i < procs.length; i += 1) {
    if (procs[i] && typeof procs[i].pid === "number") byPid[procs[i].pid] = procs[i];
  }
  function rootOf(proc) {
    var cur = proc;
    var depth = 0;
    while (depth < 16) {
      var parent = cur.ppid ? byPid[cur.ppid] : null;
      if (!parent) break;
      if (parent.pid === cur.pid) break;
      if (SHELL_NAMES[normName(parent.name)]) break;
      // Windows 上原父进程退出后 PPID 可能指向被重用的 PID：只有父进程的创建时间有效、且不晚于子进程，
      // 才确认这是同一个应用的父子关系。任一方缺创建时间、或父比子新 → 不合并（保守：无法确认归属的进程
      // 不会被并进这组的待结束目标）。
      if (!(parent.startedAt > 0) || !(cur.startedAt > 0) || parent.startedAt > cur.startedAt) break;
      cur = parent;
      depth += 1;
    }
    return SHELL_NAMES[normName(cur.name)] ? proc : cur;
  }

  var map = {};
  var groups = [];
  for (i = 0; i < procs.length; i += 1) {
    var p = procs[i];
    if (!p || typeof p.pid !== "number") continue;
    var root = rootOf(p);
    var key = "root:" + root.pid;
    var g = map[key];
    if (!g) {
      g = {
        name: String(root.name),
        key: key,
        rootPid: root.pid,
        pids: [],
        killPids: [],
        memMB: 0,
        cpuPct: 0,
        cpuKnown: false,
        count: 0,
        protected: false,
      };
      map[key] = g;
      groups.push(g);
    }
    g.pids.push(p.pid);
    if (!p.protected) g.killPids.push(p.pid);
    g.memMB += Number(p.memMB) || 0;
    if (typeof p.cpuPct === "number" && p.cpuPct >= 0) {
      g.cpuPct += p.cpuPct;
      g.cpuKnown = true;
    }
    g.count += 1;
    if (p.protected && p.pid === root.pid) g.rootProtected = true;
  }
  for (var j = 0; j < groups.length; j += 1) {
    var g = groups[j];
    var anyProtected = false;
    for (var k = 0; k < g.pids.length; k += 1) {
      var member = byPid[g.pids[k]];
      if (member && member.protected) anyProtected = true;
    }
    if (g.killPids.indexOf(g.rootPid) < 0) g.rootProtected = true;
    // 根进程或组里任何一个成员受保护（岛仔自身、系统关键进程）→ 整组不可结束，不会只杀掉一部分
    g.protected = g.killPids.length === 0 || Boolean(g.rootProtected) || anyProtected;
  }
  return groups;
}

// 把某个 PID 映射回它所属的应用组（供画布行点击用）。
function groupByPid(data, pid) {
  var groups = groupProcs(data);
  for (var i = 0; i < groups.length; i += 1) {
    if (groups[i].killPids.indexOf(pid) >= 0) return groups[i];
  }
  return null;
}

function sortGroups(list, sort) {
  list.sort(function (a, b) {
    if (sort === "name") return String(a.name).localeCompare(String(b.name));
    if (sort === "cpu") {
      var ac = a.cpuKnown ? a.cpuPct : -1;
      var bc = b.cpuKnown ? b.cpuPct : -1;
      return bc !== ac ? bc - ac : b.memMB - a.memMB;
    }
    return b.memMB - a.memMB;
  });
  return list;
}

// 显示列表：先按受保护开关、再按筛选词 f 过滤；f 只由「筛选/清除」改动，输入框 q 不再参与过滤。
function visibleGroups(data, st, hideProtected) {
  var all = groupProcs(data);
  var list = [];
  for (var i = 0; i < all.length; i += 1) {
    if (hideProtected && all[i].protected) continue;
    list.push(all[i]);
  }
  var f = st.f.trim().toLowerCase();
  if (f) {
    var filtered = [];
    for (var j = 0; j < list.length; j += 1) {
      if (String(list[j].name).toLowerCase().indexOf(f) >= 0) filtered.push(list[j]);
    }
    list = filtered;
  }
  return sortGroups(list, st.sort);
}

// 输入框解析目标：序号（当前列表第几行）、精确或唯一匹配的应用名。
function resolveTarget(list, text) {
  var q = String(text == null ? "" : text).trim();
  if (!q) {
    return { error: "先点一行选中应用，或输入序号 / 应用名" };
  }
  if (/^[0-9]{1,4}$/.test(q)) {
    var index = Number(q);
    if (index >= 1 && index <= list.length) return { group: list[index - 1] };
    return { error: "序号只到 " + list.length + "，先滑动查看或输入应用名" };
  }
  var lower = q.toLowerCase();
  var exact = [];
  var named = [];
  for (var i = 0; i < list.length; i += 1) {
    var name = String(list[i].name).toLowerCase();
    if (name === lower) exact.push(list[i]);
    else if (name.indexOf(lower) >= 0) named.push(list[i]);
  }
  if (exact.length === 1) return { group: exact[0] };
  if (exact.length > 1) return { error: "「" + clip(q, 12) + "」有 " + exact.length + " 个同名应用" };
  if (named.length === 1) return { group: named[0] };
  if (named.length > 1) return { error: "「" + clip(q, 12) + "」匹配 " + named.length + " 个应用，请写完整名称或序号" };
  return { error: "没找到「" + clip(q, 12) + "」" };
}

// 用画布画可滚动的应用列表：分组带 clip + scroll；点一行 = 只选中（不会直接结束）。
function buildCanvas(list, st) {
  var rows = list.length > MAX_ROWS ? list.slice(0, MAX_ROWS) : list;
  var nodes = [];
  var active = st.pending || st.sel || null;
  var activeKey = active ? active.key : "";
  var locked = Boolean(st.pending || st.submitting);
  for (var i = 0; i < rows.length; i += 1) {
    var g = rows[i];
    var top = i * ROW;
    var mid = top + ROW / 2;
    var selected = activeKey && g.key === activeKey;
    var label = (i + 1) + ". " + clip(g.name, 15) + (g.count > 1 ? " ×" + g.count : "");
    var hitPid = g.killPids.indexOf(g.rootPid) >= 0 ? g.rootPid : (g.killPids[0] || 0);
    var row = {
      rect: [0, top, 387, ROW - 2],
      r: 5,
      fill: selected ? "#E2666326" : "#FFFFFF00",
    };
    if (!selected && !locked && hitPid) {
      row.hit = { action: "k" + hitPid };
      row.hover = { fill: "#FFFFFF14", hint: "选中 " + clip(g.name, 18) };
    }
    nodes.push(row);
    nodes.push({ circle: [8, mid, 3], fill: dotColor(g.cpuKnown ? g.cpuPct : -1) });
    nodes.push({
      text: clip(label, 26),
      at: [17, mid + 4.5],
      size: 12.5,
      weight: 600,
      fill: "$text",
    });
    nodes.push({
      text: memText(g.memMB) + " · CPU " + cpuText(g.cpuKnown ? g.cpuPct : -1),
      at: [380, mid + 4.5],
      size: 11.5,
      fill: "$muted",
      align: "right",
    });
  }
  if (!rows.length) {
    nodes.push({ text: st.f ? "没有匹配的应用" : "没有可显示的应用", at: [16, 26], size: 12.5, fill: "$muted" });
  }
  var content = Math.max(VIEW, rows.length * ROW);
  return {
    height: VIEW,
    nodes: [
      {
        id: "proclist",
        clip: [0, 0, 387, VIEW],
        scroll: { axis: "y", content: content },
        group: nodes,
      },
    ],
  };
}

// 待结束/已提交记录：把「当时看到的那一组实例」逐个锁定为 {pid, name, startedAt}
function killTargets(group, data) {
  var byPid = {};
  var procs = data.procs || [];
  for (var i = 0; i < procs.length; i += 1) {
    if (procs[i] && typeof procs[i].pid === "number") byPid[procs[i].pid] = procs[i];
  }
  var list = [];
  for (var j = 0; j < group.killPids.length; j += 1) {
    var pid = group.killPids[j];
    var p = byPid[pid];
    if (!p || typeof p.startedAt !== "number" || !(p.startedAt > 0)) return null;
    list.push({ pid: pid, name: String(p.name), startedAt: p.startedAt });
  }
  return list.length ? list : null;
}

function targetRecord(group, data, now) {
  if (!group || group.protected) return null;
  if (typeof data.instance !== "string" || !data.instance) return null;   // 旧桥接器没有实例 ID
  var targets = killTargets(group, data);
  if (!targets) return null;
  return {
    key: group.key,
    name: String(group.name),
    rootPid: group.rootPid,
    count: targets.length,
    targets: targets,
    sourceAt: data.at,
    instance: data.instance,
    at: now,
  };
}

function sameTargets(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  var x = a.slice().sort(function (p, q) { return p.pid - q.pid; });
  var y = b.slice().sort(function (p, q) { return p.pid - q.pid; });
  for (var i = 0; i < x.length; i += 1) {
    if (x[i].pid !== y[i].pid) return false;
    if (String(x[i].name).toLowerCase() !== String(y[i].name).toLowerCase()) return false;
    if (x[i].startedAt !== y[i].startedAt) return false;
  }
  return true;
}

function groupByKey(data, key) {
  var all = groupProcs(data);
  for (var i = 0; i < all.length; i += 1) if (all[i].key === key) return all[i];
  return null;
}

// 提交/确认前核对：桥接器实例、组成员（每个 PID 的名字与创建时间）都必须和锁定的一致。
// 允许只有采样时间 / CPU / 内存数字变化：身份是稳定实例（instance + 组成员与创建时间），不是快照时间 at。
function verifyLocked(record, data) {
  if (!record || typeof data.instance !== "string" || data.instance !== record.instance) return "restart";
  var group = groupByKey(data, record.key);
  if (!group || group.protected) return "target";
  var nowTargets = killTargets(group, data);
  if (!nowTargets || !sameTargets(nowTargets, record.targets)) return "target";
  return "";
}

var PENDING_TTL = 30000;   // 待确认的有效期：30 秒；到点或在提交时检查
var SUBMIT_WAIT_MS = 8000;  // 提交后等回执的最长时间（含离线等待）；超过就报结果未知，不推断成功

function render(input, st) {
  var settings = input.settings || {};
  var hideProtected = String(settings.hide_protected) !== "false";
  var now = nowOf(input);
  var parsed = readSource(input);

  if (parsed.kind === "unconfigured") {
    return {
      status: {
        state: "idle",
        label: "未授权本机进程数据",
        summary: "插件详情 → 授权数据源：地址 http://127.0.0.1:39778/procs + 配对令牌（桥接器目录 token.txt）",
      },
      storage: st,
    };
  }
  if (parsed.kind === "bad") {
    return {
      status: {
        state: "offline",
        label: "进程数据格式不对",
        summary: "返回的内容不是预期的进程快照（缺少 at / procs / mem）",
      },
      storage: st,
    };
  }
  if (parsed.kind === "stale") {
    return {
      status: {
        state: "offline",
        label: clip("快照已过期（" + ageText(parsed.age) + "）", 40),
        summary: clip("最近快照 " + clockText(parsed.data.at) + " · 采集器没有返回新数据", 120),
        alert: "先确认桥接器在运行：node proc-bridge.mjs --status",
      },
      storage: st,
    };
  }
  if (parsed.kind !== "ready") {
    return {
      status: {
        state: "offline",
        label: "进程数据暂不可用",
        summary: "桥接器没启动、地址或令牌不对，或者采集器没有返回数据",
        alert: "按 README 启动本机进程桥接器（默认 127.0.0.1:39778）",
      },
      storage: st,
    };
  }

  var data = parsed.data;
  if (typeof data.instance !== "string" || !data.instance) {
    return {
      status: {
        state: "offline",
        label: "桥接器版本过旧",
        summary: "请把桥接器升级到 v2.1.0 或更高版本（需要实例 ID 与进程创建时间）",
      },
      storage: st,
    };
  }

  var list = visibleGroups(data, st, hideProtected);
  // 第一次采样还没有 CPU 差值（cpuReady=false）或内存无效时显示 —，不把 0 当成真实读数
  var cpuOk = data.cpuReady !== false && typeof data.cpu === "number" && isFinite(data.cpu) && data.cpu >= 0;
  var mem = data.mem || {};
  var memOk = Number(mem.totalMB) > 0;
  var memPct = memOk && typeof mem.usedPct === "number" ? mem.usedPct + "%" : "—";

  // 选中 / 待确认：只按稳定的实例身份与成员核对（桥接器重启、成员或实例变化才作废）；
  // 仅采样时间 / CPU / 内存数字更新不算变化。
  if (st.sel && verifyLocked(st.sel, data)) st.sel = null;
  if (st.pending && verifyLocked(st.pending, data)) {
    st.pending = null;
    st.result = { at: now, ok: false, kind: "info", message: "目标或实例有变化，已取消待确认的结束，请重新选择" };
  }
  var result = st.result && now - st.result.at < RESULT_TTL ? st.result : null;

  var actions = [];
  var fields = [];
  var alert = null;
  if (st.pending) {
    actions.push({ id: "kill_confirm", label: "确认" });
    actions.push({ id: "cancel", label: "取消" });
    alert = "待结束：" + clip(st.pending.name, 14) + "（" + st.pending.count + " 个进程）· 30 秒内点「确认」";
  } else {
    actions.push({ id: "end_selected", label: "结束所选" });
    actions.push({ id: "find", label: "筛选" });
    if (st.q || st.f) actions.push({ id: "clear", label: "清除" });
    fields.push({ key: "q", label: "序号 / 应用名", max: 40, value: clip(st.q, 40) });
  }

  if (!alert) {
    if (result) alert = clip(result.message, 110);
    else if (st.submitting) alert = "已提交结束请求，等待回执…（结果未知时不会自动重发）";
    else if (st.sel) alert = clip("已选中：" + st.sel.name + "（" + st.sel.count + " 个进程）· 点「结束所选」", 110);
  }

  var status = {
    state: "running",
    label: clip("CPU " + (cpuOk ? cpuText(data.cpu) : "—") + " · 内存 " + memPct + " · " + list.length + " 个应用", 40),
    summary: clip("更新 " + clockText(data.at) + " · " + (memOk
      ? "内存 " + Math.round((mem.usedMB || 0) / 1024) + "/" + Math.round(mem.totalMB / 1024) + " GB"
      : "内存 —") + " · " + data.count + " 个进程" + (st.f ? " · 筛选：" + clip(st.f, 16) : ""), 120),
    items: [],
    actions: actions,
    fields: fields,
  };
  if (alert) status.alert = alert;
  return { status: status, canvas: buildCanvas(list, st), storage: st };
}

function refresh(input) {
  var st = loadState(input);
  var now = nowOf(input);
  var parsed = readSource(input);

  if (st.pending) {
    if (now - st.pending.at > PENDING_TTL) {
      st.pending = null;
      st.result = { at: now, ok: false, kind: "info", message: "已取消：30 秒内没有点「确认」" };
    } else if (parsed.kind === "ready" && typeof parsed.data.instance === "string" && parsed.data.instance) {
      if (verifyLocked(st.pending, parsed.data)) {
        st.pending = null;
        st.result = { at: now, ok: false, kind: "info", message: "已取消：目标或实例有变化，请重新选择" };
      }
    } else {
      st.pending = null;
      st.result = { at: now, ok: false, kind: "info", message: "已取消：进程数据暂不可用" };
    }
  }
  if (st.sel) {
    if (parsed.kind !== "ready" || typeof parsed.data.instance !== "string" || !parsed.data.instance || verifyLocked(st.sel, parsed.data)) st.sel = null;
  }
  // 只等回执，不再从 /procs 快照推断“已结束”：列表可能被 maxProcs 截断，目标不在清单不等于进程已退出。
  // 过期没收到任何回执（包括期间离线/授权撤销）→ 结果未知并清掉 submitting；不会重发，也没有可再次确认的旧状态。
  if (st.submitting && now - st.submitting.at >= SUBMIT_WAIT_MS) {
    st.result = { at: now, ok: false, kind: "unknown", message: "已提交结束请求，但没有收到确认回执；结果未知，不会自动重发，请刷新查看" };
    st.submitting = null;
  }
  return render(input, st);
}

// 回执里的 results 必须正好是本次提交的那批 PID（执行器逐目标结果）
function receiptMatches(sub, reply) {
  if (!sub) return true;
  if (!Array.isArray(reply.results)) return false;
  var want = [];
  var got = [];
  var i;
  for (i = 0; i < sub.targets.length; i += 1) want.push(sub.targets[i].pid);
  for (i = 0; i < reply.results.length; i += 1) got.push(reply.results[i] && reply.results[i].pid);
  want.sort(function (a, b) { return a - b; });
  got.sort(function (a, b) { return a - b; });
  if (want.length !== got.length) return false;
  for (i = 0; i < want.length; i += 1) if (want[i] !== got[i]) return false;
  return true;
}

// 宿主带回 POST /kill 的回执（或 error）。只有执行器确认过（verified===true）且与本批目标一致的回执才会被当作成功/部分/失败；
// 其余（超时、未知、无法核实、不匹配）一律“结果未知”，并且清掉 pending / submitting / sel，不保留可再次提交的状态。
function handleLastWrite(input, st, lastWrite, now) {
  var reply = (lastWrite && lastWrite.body) || null;
  var sub = st.submitting;
  st.submitting = null;
  st.pending = null;
  st.sel = null;
  if (lastWrite && lastWrite.error) {
    st.result = { at: now, ok: false, kind: "unknown", message: "已提交结束请求，但没有收到桥接器回执（可能超时）。结果未知，不会自动重发；请稍后刷新查看" };
    return render(input, st);
  }
  if (!reply || typeof reply !== "object") {
    st.result = { at: now, ok: false, kind: "unknown", message: "收到无法识别的回执，结果未知；不会自动重发" };
    return render(input, st);
  }
  if (reply.state === "unknown" || reply.verified === false) {
    st.result = { at: now, ok: false, kind: "unknown", message: clip(reply.message || "结果未知，不会自动重发", 110) };
    return render(input, st);
  }
  if (reply.verified !== true) {
    st.result = { at: now, ok: false, kind: "unknown", message: "回执没有经过执行器确认，结果未知；不会自动重发" };
    return render(input, st);
  }
  // 声称成功/部分成功，或结果已确认（failed）时，回执的逐目标结果必须正好对应本次提交的那批 PID；
  // rejected 是整体拒绝（没有执行任何目标、killed 只能为 0），直接显示原因，不算成功。
  var claimsDone = reply.ok === true || reply.state === "partial" || reply.state === "failed";
  if (claimsDone && !receiptMatches(sub, reply)) {
    st.result = { at: now, ok: false, kind: "unknown", message: "回执与本次请求的目标不一致，结果未知；不会自动重发" };
    return render(input, st);
  }
  if (reply.ok === true) {
    st.result = { at: now, ok: true, kind: "ok", message: clip(reply.message || "已结束", 110) };
  } else {
    var kind = reply.state === "partial" ? "partial" : "failed";
    st.result = { at: now, ok: false, kind: kind, message: clip(reply.message || "结束失败", 110) };
  }
  return render(input, st);
}

function action(input) {
  var act = input.action || {};
  var id = String(act.id || "");
  var form = act.form || {};
  var settings = input.settings || {};
  var st = loadState(input);
  var now = nowOf(input);
  var parsed = readSource(input);

  // 宿主把 POST /kill 的回执带回来
  if (act.lastWrite) return handleLastWrite(input, st, act.lastWrite, now);

  // 已经提交、还在等回执：不接受新的动作，防止重复提交
  if (st.submitting) return render(input, st);

  // 点画布行：只选中（永远不直接结束）
  if (/^k[0-9]+$/.test(id)) {
    if (st.pending) return render(input, st);
    if (parsed.kind !== "ready") {
      st.result = { at: now, ok: false, kind: "info", message: "进程数据暂不可用" };
      return render(input, st);
    }
    var picked = groupByPid(parsed.data, Number(id.slice(1)));
    if (!picked) {
      st.sel = null;
      st.result = { at: now, ok: false, kind: "info", message: "这个应用已经退出了" };
      return render(input, st);
    }
    if (picked.protected) {
      st.sel = null;
      st.result = { at: now, ok: false, kind: "info", message: clip(picked.name, 18) + " 受保护，不能结束" };
      return render(input, st);
    }
    var rec = targetRecord(picked, parsed.data, now);
    if (!rec) {
      st.sel = null;
      st.result = { at: now, ok: false, kind: "info", message: "这个应用缺少进程创建时间或实例 ID，无法安全结束（桥接器需 v2.1.0+）" };
      return render(input, st);
    }
    st.sel = rec;
    st.q = "";        // 点行选中后清掉输入框，避免旧输入和选中项混淆
    st.result = null;
    st.pending = null;
    return render(input, st);
  }

  // 「结束所选」：选好才进入待确认（显示并锁定目标），本身不提交任何请求
  if (id === "end_selected") {
    if (parsed.kind !== "ready") {
      st.result = { at: now, ok: false, kind: "info", message: "进程数据暂不可用" };
      return render(input, st);
    }
    if (typeof parsed.data.instance !== "string" || !parsed.data.instance) {
      st.result = { at: now, ok: false, kind: "info", message: "桥接器版本过旧，请升级到 v2.1.0+" };
      return render(input, st);
    }
    var hide = String(settings.hide_protected) !== "false";
    var list = visibleGroups(parsed.data, st, hide);
    var typed = String(form.q == null ? "" : form.q).trim();
    var group = null;
    if (typed) {
      st.q = clip(typed, 40);
      var found = resolveTarget(list, typed);
      if (found.error) {
        st.sel = null;
        st.result = { at: now, ok: false, kind: "info", message: found.error };
        return render(input, st);
      }
      group = found.group;
    } else if (st.sel) {
      if (verifyLocked(st.sel, parsed.data)) {
        st.sel = null;
        st.result = { at: now, ok: false, kind: "info", message: "刚才选中的应用已变化，请重新选择" };
        return render(input, st);
      }
      group = groupByKey(parsed.data, st.sel.key);
      if (!group) {
        st.sel = null;
        st.result = { at: now, ok: false, kind: "info", message: "刚才选中的应用已变化，请重新选择" };
        return render(input, st);
      }
    } else {
      st.result = { at: now, ok: false, kind: "info", message: "先点一行选中应用，或输入序号 / 应用名" };
      return render(input, st);
    }
    if (group.protected) {
      st.sel = null;
      st.result = { at: now, ok: false, kind: "info", message: clip(group.name, 18) + " 受保护，不能结束" };
      return render(input, st);
    }
    var rec2 = targetRecord(group, parsed.data, now);
    if (!rec2) {
      st.sel = null;
      st.result = { at: now, ok: false, kind: "info", message: "这个应用缺少进程创建时间或实例 ID，无法安全结束（桥接器需 v2.1.0+）" };
      return render(input, st);
    }
    st.pending = rec2;
    st.sel = null;
    st.result = null;
    return render(input, st);
  }

  // 「确认」：提交前再核对效期、数据源、实例、目标；然后产生唯一的 POST /kill 请求
  if (id === "kill_confirm") {
    if (!st.pending) {
      st.result = { at: now, ok: false, kind: "info", message: "没有待确认的结束操作" };
      return render(input, st);
    }
    if (now - st.pending.at > PENDING_TTL) {
      st.pending = null;
      st.result = { at: now, ok: false, kind: "info", message: "确认已过期（30 秒），已取消；请重新选择" };
      return render(input, st);
    }
    if (parsed.kind !== "ready") {
      st.pending = null;
      st.result = { at: now, ok: false, kind: "info", message: "进程数据不可用或授权已撤销，已取消这次结束操作；没有提交结束请求" };
      return render(input, st);
    }
    var why = verifyLocked(st.pending, parsed.data);
    if (why) {
      st.pending = null;
      st.result = { at: now, ok: false, kind: "info", message: "目标已变化或桥接器已重启，已取消；没有提交结束请求，请重新选择" };
      return render(input, st);
    }
    var pend = st.pending;
    st.pending = null;
    st.sel = null;
    st.result = null;
    st.submitting = {
      key: pend.key, name: pend.name, rootPid: pend.rootPid, count: pend.count,
      targets: pend.targets, sourceAt: pend.sourceAt, instance: pend.instance, at: now,
    };
    var out = render(input, st);
    out.request = { key: "kill", method: "POST", body: { name: pend.name, targets: pend.targets } };
    return out;
  }

  if (id === "cancel") {
    st.pending = null;
    return render(input, st);
  }
  if (id === "find") {
    st.q = clip(String(form.q || "").trim(), 40);
    st.f = st.q;
    st.pending = null;
    st.sel = null;
    return render(input, st);
  }
  if (id === "clear") {
    st.q = "";
    st.f = "";
    st.pending = null;
    st.sel = null;
    return render(input, st);
  }
  return render(input, st);
}
