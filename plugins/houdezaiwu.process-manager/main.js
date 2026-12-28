// 岛仔「进程管理器」插件入口（只读版：只显示本机应用排行，不结束任何进程）
// 数据：GET http://127.0.0.1:39778/procs（本机桥接器，源码与启停方法见 README）
// 列表用画布绘制 + 滚轮滑动；同一应用的进程按进程树合并成一行。
// 约束：每次调用 30ms 内跑完；画布 1500 图元 / 2000 字 / 输出 64 KiB。

var MAX_ROWS = 36;   // 画布行数上限（受 2000 字文字额度约束）
var ROW = 22;        // 每行高度
var VIEW = 176;      // 画布可见高度

function clip(value, max) {
  var text = String(value == null ? "" : value);
  var chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("") : text;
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
  var sort = raw.sort === "cpu" || raw.sort === "name" ? raw.sort : "mem";
  var st = {
    sort: sort,
    sortSetting: typeof raw.sortSetting === "string" ? raw.sortSetting : "",
    q: typeof raw.q === "string" ? raw.q : "",
    f: typeof raw.f === "string" ? raw.f : "",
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

// 沿父进程链找应用根进程；父进程是系统壳、系统服务或启动器时停下，避免把互不相关的应用并在一起。
var SHELL_NAMES = {
  explorer: 1, svchost: 1, services: 1, wininit: 1, system: 1, smss: 1, csrss: 1, dwm: 1,
  cmd: 1, powershell: 1, pwsh: 1, wscript: 1, cscript: 1, conhost: 1, runtimebroker: 1,
  sihost: 1, taskhostw: 1, searchhost: 1, startmenuexperiencehost: 1, shellexperiencehost: 1,
  textinputhost: 1, applicationframehost: 1, wmiprvse: 1, backgroundtaskhost: 1, dllhost: 1,
  utools: 1, everything: 1, listary: 1, powertoys: 1, wox: 1, flow: 1, quicklook: 1,
  gamebar: 1, startallback: 1, taskmgr: 1,
};

function normName(name) {
  return String(name == null ? "" : name).toLowerCase().replace(/\.exe$/, "");
}

// 把进程按应用根分组：内存、CPU 相加，记录进程数。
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
      g = { name: String(root.name), memMB: 0, cpuPct: 0, cpuKnown: false, count: 0, protected: false };
      map[key] = g;
      groups.push(g);
    }
    g.memMB += Number(p.memMB) || 0;
    if (typeof p.cpuPct === "number" && p.cpuPct >= 0) {
      g.cpuPct += p.cpuPct;
      g.cpuKnown = true;
    }
    g.count += 1;
    if (p.protected && p.pid === root.pid) g.protected = true;
  }
  for (var j = 0; j < groups.length; j += 1) {
    groups[j].cpuPct = groups[j].cpuKnown ? groups[j].cpuPct : -1;
  }
  return groups;
}

function sortGroups(list, sort) {
  list.sort(function (a, b) {
    if (sort === "name") return String(a.name).localeCompare(String(b.name));
    if (sort === "cpu") {
      return b.cpuPct !== a.cpuPct ? b.cpuPct - a.cpuPct : b.memMB - a.memMB;
    }
    return b.memMB - a.memMB;
  });
  return list;
}

// 显示列表：先按设置过滤受保护进程，再按筛选词 f 过滤；q 是输入框文字，不参与过滤。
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

// 画布：可滚动的应用列表，每行 序号. 应用名 ×N + 内存 · CPU。
function buildCanvas(list, st) {
  var rows = list.length > MAX_ROWS ? list.slice(0, MAX_ROWS) : list;
  var nodes = [];
  for (var i = 0; i < rows.length; i += 1) {
    var g = rows[i];
    var mid = i * ROW + ROW / 2;
    var label = (i + 1) + ". " + clip(g.name, 15) + (g.count > 1 ? " ×" + g.count : "");
    nodes.push({ circle: [8, mid, 3], fill: dotColor(g.cpuPct) });
    nodes.push({
      text: clip(label, 26),
      at: [17, mid + 4.5],
      size: 12.5,
      weight: 600,
      fill: "$text",
    });
    nodes.push({
      text: memText(g.memMB) + " · CPU " + cpuText(g.cpuPct),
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

function render(input, st) {
  var settings = input.settings || {};
  var hideProtected = String(settings.hide_protected) !== "false";
  var parsed = readSource(input);

  if (parsed.kind === "unconfigured") {
    return {
      status: {
        state: "idle",
        label: "未授权本机进程数据",
        summary: "插件详情 → 授权数据源：填 node proc-bridge.mjs --url 给出的完整地址（含 ?token=）",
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

  var actions = [{ id: "find", label: "筛选" }];
  if (st.q || st.f) actions.push({ id: "clear", label: "清除" });

  var status = {
    state: "running",
    label: clip("CPU " + (cpuOk ? cpuText(data.cpu) : "—") + " · 内存 " + memPct + " · " + list.length + " 个应用", 40),
    summary: clip("更新 " + clockText(data.at) + " · " + (memOk
      ? "内存 " + Math.round((mem.usedMB || 0) / 1024) + "/" + Math.round(mem.totalMB / 1024) + " GB"
      : "内存 —") + " · " + data.count + " 个进程" + (st.f ? " · 筛选：" + clip(st.f, 16) : ""), 120),
    items: [],
    actions: actions,
    fields: [{ key: "q", label: "应用名", max: 40, value: clip(st.q, 40) }],
  };
  return { status: status, canvas: buildCanvas(list, st), storage: st };
}

function refresh(input) {
  return render(input, loadState(input));
}

function action(input) {
  var act = input.action || {};
  var id = String(act.id || "");
  var form = act.form || {};
  var st = loadState(input);
  if (id === "find") {
    st.q = clip(String(form.q || "").trim(), 40);
    st.f = st.q;
    return render(input, st);
  }
  if (id === "clear") {
    st.q = "";
    st.f = "";
    return render(input, st);
  }
  return render(input, st);
}
