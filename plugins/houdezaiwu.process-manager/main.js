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

function loadState(input) {
  var raw = input.storage || {};
  var settings = input.settings || {};
  var sort = raw.sort === "cpu" || raw.sort === "name" || raw.sort === "mem" ? raw.sort : "mem";
  var st = {
    sort: sort,
    sortSetting: typeof raw.sortSetting === "string" ? raw.sortSetting : "",
    q: typeof raw.q === "string" ? raw.q : "",
    f: typeof raw.f === "string" ? raw.f : "",
    pending: raw.pending && Array.isArray(raw.pending.pids) ? raw.pending : null,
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
    if (groups[j].killPids.indexOf(groups[j].rootPid) < 0) groups[j].rootProtected = true;
    // 根进程受保护（岛仔自身、系统关键进程）→ 整组不可结束，避免只杀掉 helper 误导用户
    groups[j].protected = groups[j].killPids.length === 0 || Boolean(groups[j].rootProtected);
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
    return list.length ? { group: list[0] } : { error: "没有可结束的应用" };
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

// 用画布画可滚动的应用列表：分组带 clip + scroll；每行一个透明热区，点一下即选中该应用。
function buildCanvas(list, pending, st) {
  var rows = list.length > MAX_ROWS ? list.slice(0, MAX_ROWS) : list;
  var nodes = [];
  var pendingName = pending ? String(pending.name).toLowerCase() : "";
  for (var i = 0; i < rows.length; i += 1) {
    var g = rows[i];
    var top = i * ROW;
    var mid = top + ROW / 2;
    var selected = pendingName && String(g.name).toLowerCase() === pendingName;
    var label = (i + 1) + ". " + clip(g.name, 15) + (g.count > 1 ? " ×" + g.count : "");
    var hitPid = g.killPids.indexOf(g.rootPid) >= 0 ? g.rootPid : (g.killPids[0] || 0);
    var row = {
      rect: [0, top, 387, ROW - 2],
      r: 5,
      fill: selected ? "#E2666326" : "#FFFFFF00",
    };
    if (!selected && hitPid) {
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

function pendingOf(group, at) {
  var tree = !group.rootProtected && group.killPids.indexOf(group.rootPid) >= 0;
  return {
    name: group.name,
    pids: group.killPids.slice(0, 64),
    rootPid: group.rootPid,
    tree: tree,
    count: group.killPids.length,
    memMB: group.memMB,
    cpuPct: group.cpuKnown ? group.cpuPct : -1,
    at: at,
  };
}

// 结束请求：能树杀就只发根 PID（/T 带走子进程），否则逐个发
function killBody(pending) {
  var pids = pending.tree && pending.rootPid ? [pending.rootPid] : pending.pids.slice(0, 64);
  return { name: pending.name, pids: pids, group: pending.pids.slice(0, 64) };
}

function render(input, st) {
  var settings = input.settings || {};
  var hideProtected = String(settings.hide_protected) !== "false";
  var now = nowOf(input);
  var result = st.result && now - st.result.at < RESULT_TTL ? st.result : null;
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
  var list = visibleGroups(data, st, hideProtected);
  // 第一次采样还没有 CPU 差值（cpuReady=false）或内存无效时显示 —，不把 0 当成真实读数
  var cpuOk = data.cpuReady !== false && typeof data.cpu === "number" && isFinite(data.cpu) && data.cpu >= 0;
  var mem = data.mem || {};
  var memOk = Number(mem.totalMB) > 0;
  var memPct = memOk && typeof mem.usedPct === "number" ? mem.usedPct + "%" : "—";

  var actions = [];
  var fields = [];
  var alert = null;

  if (st.pending) {
    var target = st.pending;
    actions.push({ id: "kill", label: "确认" });
    actions.push({ id: "cancel", label: "取消" });
    alert = "待结束：" + clip(target.name, 14) + "（" + target.count + " 个进程）· 点「确认」";
  } else {
    actions.push({ id: "arm", label: "结束" });
    actions.push({ id: "find", label: "筛选" });
    if (st.q || st.f) actions.push({ id: "clear", label: "清除" });
    fields.push({ key: "q", label: "序号 / 应用名", max: 40, value: clip(st.q, 40) });
  }

  if (result && !st.pending) alert = clip(result.message, 110);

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
  return { status: status, canvas: buildCanvas(list, st.pending, st), storage: st };
}

function refresh(input) {
  var st = loadState(input);
  // 收尾：待结束的进程全都消失就清掉状态；30 秒后还有活着的就提示没成功。
  if (st.pending) {
    var parsed = readSource(input);
    if (parsed.kind === "ready") {
      var alive = 0;
      var procs = parsed.data.procs;
      for (var i = 0; i < procs.length; i += 1) {
        if (procs[i] && st.pending.pids.indexOf(procs[i].pid) >= 0) alive += 1;
      }
      var now = nowOf(input);
      var age = st.pending.at ? now - st.pending.at : 0;
      if (!alive) {
        st.result = { at: now, ok: true, message: "已结束 " + st.pending.name + "（" + st.pending.count + " 个进程）" };
        st.pending = null;
      } else if (age > 30000) {
        st.result = { at: now, ok: false, message: "已取消：" + st.pending.name + "（30 秒内没点确认）" };
        st.pending = null;
      }
    }
  }
  return render(input, st);
}

// 把某个应用组置为待结束（受保护组直接报错）。
function armGroup(input, st, group, direct) {
  if (group.protected) {
    st.pending = null;
    st.result = { at: nowOf(input), ok: false, message: clip(group.name, 18) + " 受保护，不能结束" };
    return render(input, st);
  }
  var pending = pendingOf(group, nowOf(input));
  st.pending = pending;
  st.result = null;
  if (direct) {
    var out = render(input, st);
    out.request = { key: "kill", method: "POST", body: killBody(pending) };
    return out;
  }
  return render(input, st);
}

function action(input) {
  var act = input.action || {};
  var id = String(act.id || "");
  var form = act.form || {};
  var settings = input.settings || {};
  var st = loadState(input);

  // 宿主刚把 POST /kill 的结果带回来：失败就把桥接器的原因显示出来，成功仍靠 refresh 自愈
  if (act.lastWrite) {
    var reply = act.lastWrite.body || {};
    var last = act.lastWrite;
    if (last.error) {
      // 只是没等到回执（桥接器可能已经在杀，只是超过宿主的 3 秒）：保留 pending，刷新时按进程是否还在判定
      return render(input, st);
    } else if (reply && reply.ok === false && reply.message) {
      st.result = { at: nowOf(input), ok: false, message: clip(reply.message, 100) };
    } else if (reply && reply.ok === true) {
      st.result = { at: nowOf(input), ok: true, message: clip(reply.message || ("已结束 " + (st.pending ? st.pending.name : "进程")), 100) };
    }
    st.pending = null;
    return render(input, st);
  }

  // 画布行点击：k<pid> → 选中该 PID 所属的应用
  if (/^k[0-9]+$/.test(id)) {
    var parsed = readSource(input);
    if (parsed.kind !== "ready") {
      st.result = { at: nowOf(input), ok: false, message: "进程数据暂不可用" };
      return render(input, st);
    }
    var picked = groupByPid(parsed.data, Number(id.slice(1)));
    if (!picked) {
      st.pending = null;
      st.result = { at: nowOf(input), ok: false, message: "这个应用已经退出了" };
      return render(input, st);
    }
    return armGroup(input, st, picked, String(settings.confirm) === "false");
  }

  if (id === "arm") {
    var parsed = readSource(input);
    if (parsed.kind !== "ready") {
      st.result = { at: nowOf(input), ok: false, message: "进程数据暂不可用" };
      return render(input, st);
    }
    if (typeof form.q === "string") st.q = clip(form.q.trim(), 40);
    var list = visibleGroups(parsed.data, st, String(settings.hide_protected) !== "false");
    var found = resolveTarget(list, st.q);
    if (found.error) {
      st.result = { at: nowOf(input), ok: false, message: found.error };
      return render(input, st);
    }
    return armGroup(input, st, found.group, String(settings.confirm) === "false");
  }

  if (id === "kill") {
    var outcome = act.interaction || {};
    var confirmed = outcome.outcome === undefined || outcome.outcome === "confirm";
    if (confirmed && st.pending) {
      var pending = st.pending;
      var out = render(input, st);
      out.request = { key: "kill", method: "POST", body: killBody(pending) };
      return out;
    }
    st.pending = null;
    return render(input, st);
  }

  if (id === "cancel") {
    st.pending = null;
    return render(input, st);
  }
  if (id === "find") {
    st.q = clip(String(form.q || "").trim(), 40);
    st.f = st.q;
    st.pending = null;
    return render(input, st);
  }
  if (id === "clear") {
    st.q = "";
    st.f = "";
    st.pending = null;
    return render(input, st);
  }
  return render(input, st);
}
