"use strict";

const W = 387;
const STALE_MS = 3 * 60 * 1000;
const FUTURE_SKEW_MS = 60 * 1000;
const COLOR = {
  accent: "#7C6CF6",
  cyan: "#38BDF8",
  done: "#22C55E",
  warn: "#F59E0B",
  err: "#EF4444",
  idle: "#94A3B8"
};

const STAGE_LABEL = {
  thinking: "思考中",
  generating: "生成中",
  command: "执行命令",
  editing: "编辑文件",
  reading: "读取检索",
  searching: "搜索联网",
  subagent: "子代理",
  workflow: "工作流",
  tool: "调用工具",
  waiting: "等待回答",
  done: "已完成",
  error: "执行出错",
  idle: "空闲"
};

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function validTimestamp(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v < 253402214400000;
}

function readSettings(input) {
  const s = (input && input.settings) || {};
  return {
    maxTasks: Math.max(1, Math.min(8, num(s.max_tasks, 5))),
    keepDoneMin: Math.max(0, num(s.keep_done, 30)),
    pinLayout: String(s.pin_layout || "full"),
    showModel: String(s.show_model) !== "false",
    showSubagents: String(s.show_subagents) !== "false",
    showSpeed: String(s.show_speed) !== "false",
    showChart: String(s.show_chart) !== "false"
  };
}

function fmtElapsed(sec) {
  const s = Math.max(0, Math.round(num(sec, 0)));
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return m + "m" + (r < 10 ? "0" : "") + r + "s";
  const h = Math.floor(m / 60);
  return h + "h" + (m % 60) + "m";
}

function fmtClock(ms, tzOffsetMin) {
  const d = new Date(ms + tzOffsetMin * 60000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return hh + ":" + mm;
}

function stateColor(st) {
  if (st === "running") return COLOR.accent;
  if (st === "attention") return COLOR.warn;
  if (st === "done") return COLOR.done;
  if (st === "error") return COLOR.err;
  return COLOR.idle;
}

function normalizeTaskState(raw) {
  const s = String(raw || "idle").toLowerCase();
  if (s === "running") return "running";
  if (s === "attention" || s === "waiting" || s === "paused") return "attention";
  if (s === "error" || s === "failed") return "error";
  if (s === "done" || s === "succeeded") return "done";
  return "idle";
}

function normalizeStage(state, rawStage) {
  if (state === "error") return "error";
  if (state === "done") return "done";
  if (state === "attention") return "waiting";
  if (state === "idle") return "idle";
  const stg = String(rawStage || "").toLowerCase();
  if (!stg || stg === "done" || stg === "error" || stg === "idle" || stg === "waiting") {
    return "tool";
  }
  return stg;
}

function summarizeTasks(tasks, settings) {
  const showSpeed = !settings || settings.showSpeed !== false;
  const s = {
    running: 0,
    attention: 0,
    done: 0,
    error: 0,
    idle: 0,
    totalSpeed: 0,
    maxContext: null,
    topElapsed: 0,
    topAttentionElapsed: 0,
    topErrorElapsed: 0,
    primaryState: "idle",
    outerState: "idle",
    headText: "AG 空闲",
    compactLabel: "AG 空闲",
    pinLeftLabel: "AG 空闲",
    pinLeftColor: "$text",
    pinRightText: "待命",
    pinRightColor: "$muted"
  };

  for (let i = 0; i < tasks.length; i += 1) {
    const t = tasks[i];
    if (t.state === "running") {
      s.running += 1;
      if (t.speed) s.totalSpeed += t.speed;
      if (t.elapsed > s.topElapsed) s.topElapsed = t.elapsed;
    } else if (t.state === "attention") {
      s.attention += 1;
      if (t.elapsed > s.topAttentionElapsed) s.topAttentionElapsed = t.elapsed;
    } else if (t.state === "error") {
      s.error += 1;
      if (t.elapsed > s.topErrorElapsed) s.topErrorElapsed = t.elapsed;
    } else if (t.state === "done") {
      s.done += 1;
    } else {
      s.idle += 1;
    }
    if (t.context !== null && (s.maxContext === null || t.context > s.maxContext)) {
      s.maxContext = t.context;
    }
  }

  // Unified primary state & outer status.state: distinguish waiting, running, error, done, idle.
  if (s.attention > 0) {
    s.primaryState = "attention";
    s.outerState = "paused";
  } else if (s.running > 0) {
    s.primaryState = "running";
    s.outerState = "running";
  } else if (s.error > 0) {
    s.primaryState = "error";
    s.outerState = "error";
  } else if (s.done > 0) {
    s.primaryState = "done";
    s.outerState = "succeeded";
  } else {
    s.primaryState = "idle";
    s.outerState = "idle";
  }

  const headParts = [];
  if (s.attention > 0) headParts.push(s.attention + " 等待");
  if (s.running > 0) headParts.push(s.running + " 在跑");
  if (s.error > 0) headParts.push(s.error + " 出错");
  if (s.done > 0) headParts.push(s.done + " 完成");
  s.headText = headParts.length ? headParts.join(" · ") : "AG 空闲";

  // Compact capsule text preserves mixed waiting/error hints without counting waiting as running.
  if (s.attention > 0 && s.running > 0 && s.error > 0) {
    s.compactLabel = s.attention + "等 " + s.running + "跑 " + s.error + "错";
  } else if (s.attention > 0 && s.error > 0) {
    s.compactLabel = s.attention + "等 " + s.error + "错";
  } else if (s.attention > 0 && s.running > 0) {
    s.compactLabel = s.attention + "等 " + s.running + "跑";
  } else if (s.running > 0 && s.error > 0) {
    s.compactLabel = s.running + "跑 " + s.error + "错";
  } else if (s.attention > 0) {
    s.compactLabel = s.attention + " 等待";
  } else if (s.running > 0) {
    s.compactLabel = s.running + " 在跑";
  } else if (s.error > 0) {
    s.compactLabel = s.error + " 出错";
  } else if (s.done > 0) {
    s.compactLabel = s.done + " 完成";
  } else {
    s.compactLabel = "AG 空闲";
  }

  // Full capsule left + right slots, prioritizing mixed waiting/error notices over speed/context.
  if (s.primaryState === "attention") {
    s.pinLeftLabel = s.attention + " 等待";
    s.pinLeftColor = COLOR.warn;
    if (s.running > 0 && s.error > 0) {
      s.pinRightText = s.running + "跑 " + s.error + "错";
      s.pinRightColor = COLOR.err;
    } else if (s.error > 0) {
      s.pinRightText = s.error + " 出错";
      s.pinRightColor = COLOR.err;
    } else if (s.running > 0) {
      s.pinRightText = s.running + " 在跑";
      s.pinRightColor = COLOR.accent;
    } else {
      s.pinRightText = s.topAttentionElapsed > 0 ? fmtElapsed(s.topAttentionElapsed) : "待确认";
      s.pinRightColor = COLOR.warn;
    }
  } else if (s.primaryState === "running") {
    s.pinLeftLabel = s.running + " 在跑";
    s.pinLeftColor = COLOR.accent;
    if (s.error > 0) {
      s.pinRightText = s.error + " 出错";
      s.pinRightColor = COLOR.err;
    } else {
      s.pinRightText = (showSpeed && s.totalSpeed > 0) ? (s.totalSpeed.toFixed(0) + " t/s") : fmtElapsed(s.topElapsed);
      s.pinRightColor = COLOR.cyan;
    }
  } else if (s.primaryState === "error") {
    s.pinLeftLabel = s.error + " 出错";
    s.pinLeftColor = COLOR.err;
    if (s.done > 0) {
      s.pinRightText = s.done + " 完成";
      s.pinRightColor = "$muted";
    } else {
      s.pinRightText = s.topErrorElapsed > 0 ? fmtElapsed(s.topErrorElapsed) : "待处理";
      s.pinRightColor = COLOR.err;
    }
  } else if (s.primaryState === "done") {
    s.pinLeftLabel = s.done + " 完成";
    s.pinLeftColor = COLOR.done;
    s.pinRightText = s.maxContext !== null ? ("ctx " + s.maxContext + "%") : "已完成";
    s.pinRightColor = "$muted";
  } else {
    s.pinLeftLabel = "AG 空闲";
    s.pinLeftColor = "$text";
    s.pinRightText = "待命";
    s.pinRightColor = "$muted";
  }

  return s;
}

function drawRing(nodes, cx, cy, r, state, pct, label) {
  const col = stateColor(state);
  nodes.push({ circle: [cx, cy, r], fill: state === "attention" ? "#F59E0B18" : "$card", stroke: "$track", width: 2.2 });
  if (state === "running") {
    const sweep = pct !== null ? Math.max(28, Math.min(355, Math.round(pct * 3.6))) : 220;
    nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: sweep }, stroke: col, width: 2.4, cap: "round" });
    nodes.push({ text: label, at: [cx, cy + 3.2], size: 8.5, weight: 700, align: "center", fill: "$text" });
  } else if (state === "done") {
    nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: 360 }, stroke: col, width: 2.1 });
    nodes.push({ text: "✓", at: [cx, cy + 3.5], size: 10.5, weight: 700, align: "center", fill: col });
  } else if (state === "attention") {
    nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: 300 }, stroke: col, width: 2.3, cap: "round" });
    nodes.push({ text: "!", at: [cx, cy + 3.6], size: 11, weight: 700, align: "center", fill: col });
  } else if (state === "error") {
    nodes.push({ arc: { c: [cx, cy], r: r, start: -90, sweep: 360 }, stroke: col, width: 2.1 });
    nodes.push({ text: "×", at: [cx, cy + 3.6], size: 11, weight: 700, align: "center", fill: col });
  } else {
    nodes.push({ text: "—", at: [cx, cy + 3.2], size: 9, align: "center", fill: "$muted" });
  }
}

function waitingView(title, note, state, storage, pinLayout) {
  const hist = (storage && Array.isArray(storage.history)) ? storage.history.slice(-24) : [];
  const pinNodes = [
    { circle: [11, 11, 6.5], stroke: "$track", width: 1.8 },
    { text: "AG", at: [11, 13.5], size: 6.5, weight: 700, align: "center", fill: "$muted" }
  ];
  let pinWidth = 26;
  if (pinLayout !== "minimal") {
    pinNodes.push({ text: title, at: [23, 14.5], size: 10.5, fill: "$muted", max_width: 64 });
    pinWidth = 90;
  }
  return {
    status: { state: state || "idle", label: title, note: note },
    pinned: { canvas: { width: pinWidth, nodes: pinNodes } },
    canvas: {
      height: 76,
      nodes: [
        { rect: [0, 0, W, 72], r: 12, fill: "$card" },
        { text: "Antigravity 任务监控", at: [14, 24], size: 13, weight: 650, fill: "$text" },
        { text: title + " · " + note, at: [14, 48], size: 11, fill: "$muted", max_width: W - 28 }
      ]
    },
    storage: { history: hist }
  };
}

function buildPinned(summary, settings) {
  const layout = settings.pinLayout;
  const primaryState = summary.primaryState;
  const ringPct = summary.maxContext;
  const nodes = [];

  nodes.push({ circle: [11, 11, 7], stroke: "$track", width: 1.9 });
  if (primaryState === "running") {
    const sweep = ringPct !== null ? Math.max(36, Math.min(355, Math.round(ringPct * 3.6))) : 230;
    nodes.push({ arc: { c: [11, 11], r: 7, start: -90, sweep: sweep }, stroke: COLOR.accent, width: 2.1, cap: "round" });
    nodes.push({ text: String(summary.running), at: [11, 13.8], size: 8, weight: 700, align: "center", fill: "$text" });
  } else if (primaryState === "attention") {
    nodes.push({ arc: { c: [11, 11], r: 7, start: -90, sweep: 300 }, stroke: COLOR.warn, width: 2, cap: "round" });
    nodes.push({ text: "!", at: [11, 14], size: 8.5, weight: 700, align: "center", fill: COLOR.warn });
  } else if (primaryState === "error") {
    nodes.push({ arc: { c: [11, 11], r: 7, start: -90, sweep: 360 }, stroke: COLOR.err, width: 1.9 });
    nodes.push({ text: "×", at: [11, 14], size: 8.5, weight: 700, align: "center", fill: COLOR.err });
  } else if (primaryState === "done") {
    nodes.push({ arc: { c: [11, 11], r: 7, start: -90, sweep: 360 }, stroke: COLOR.done, width: 1.8 });
    nodes.push({ text: "✓", at: [11, 14], size: 8.5, weight: 700, align: "center", fill: COLOR.done });
  } else {
    nodes.push({ text: "A", at: [11, 13.8], size: 7.5, weight: 700, align: "center", fill: "$muted" });
  }

  if (layout === "minimal") {
    return { canvas: { width: 26, nodes: nodes } };
  }

  if (layout === "compact") {
    const len = summary.compactLabel.length;
    const maxW = len > 8 ? 86 : (len > 6 ? 76 : 56);
    const width = len > 8 ? 114 : (len > 6 ? 104 : 82);
    nodes.push({ text: summary.compactLabel, at: [23, 14.8], size: 11, weight: 600, fill: summary.pinLeftColor, max_width: maxW });
    return { canvas: { width: width, nodes: nodes } };
  }

  nodes.push({ text: summary.pinLeftLabel, at: [23, 14.8], size: 11, weight: 600, fill: summary.pinLeftColor, max_width: 56 });
  nodes.push({ line: [82, 6, 82, 16], stroke: "$track", width: 1 });
  nodes.push({ text: summary.pinRightText, at: [89, 14.8], size: 10.5, weight: 600, fill: summary.pinRightColor, max_width: 56 });
  return { canvas: { width: 146, nodes: nodes } };
}

function refresh(input) {
  const data = input || {};
  const settings = readSettings(data);
  const storage = (data.storage && typeof data.storage === "object") ? data.storage : {};
  const nowMs = validTimestamp(data.now) ? data.now : Date.now();
  const tzMin = Number.isFinite(Number(data.tz)) ? Number(data.tz) : 480;

  if (!data.source || data.source.status === "unconfigured") {
    return waitingView("等待授权", "先运行桥接器，再到设置授权 progress.json", "idle", storage, settings.pinLayout);
  }
  if (data.source.status !== "ready" || !data.source.text) {
    return waitingView("来源不可用", "请确认桥接器正在运行且 progress.json 可读", "offline", storage, settings.pinLayout);
  }

  let snap;
  try { snap = JSON.parse(data.source.text); } catch (_) {
    return waitingView("快照无效", "progress.json 解析失败，等待桥接器重写", "offline", storage, settings.pinLayout);
  }
  if (!snap || typeof snap !== "object" || !Array.isArray(snap.tasks)) {
    return waitingView("快照无效", "progress.json 结构不完整，请检查桥接器版本", "offline", storage, settings.pinLayout);
  }

  // Strict timestamp validation: reject missing, non-integer, <=0, or future timestamps.
  const updatedAt = snap.updatedAt;
  if (!validTimestamp(updatedAt) || updatedAt > nowMs + FUTURE_SKEW_MS) {
    return waitingView("快照无效", "缺少有效时间戳或快照时间在未来，请核对本机时间与桥接器", "offline", storage, settings.pinLayout);
  }

  // Unified stale handling: never present expired snapshot values as live in detail or pinned capsule.
  if (nowMs - updatedAt > STALE_MS) {
    return waitingView("快照已过期", "上次更新 " + fmtClock(updatedAt, tzMin) + "，桥接器可能已停止", "offline", storage, settings.pinLayout);
  }

  const rawTasks = snap.tasks;
  const keepDoneMs = settings.keepDoneMin * 60 * 1000;
  const tasks = [];
  let validTaskCount = 0;
  for (let i = 0; i < rawTasks.length; i += 1) {
    const t = rawTasks[i];
    if (!t || typeof t !== "object") continue;
    validTaskCount += 1;
    const st = normalizeTaskState(t.state);
    const taskTs = validTimestamp(t.updatedAt) ? Math.min(t.updatedAt, updatedAt) : updatedAt;
    const age = Math.max(0, nowMs - taskTs);
    if ((st === "done" || st === "idle") && keepDoneMs === 0) continue;
    if ((st === "done" || st === "idle") && age > keepDoneMs) continue;

    const cleanSubs = [];
    if (Array.isArray(t.subagents)) {
      for (let si = 0; si < t.subagents.length; si += 1) {
        const sub = t.subagents[si];
        if (!sub || typeof sub !== "object") continue;
        const subState = normalizeTaskState(sub.state);
        cleanSubs.push({
          title: String(sub.title || ("子代理 #" + (cleanSubs.length + 1))),
          stage: normalizeStage(subState, sub.stage),
          state: subState,
          elapsed: num(sub.elapsed, 0)
        });
      }
    }

    const rawCtx = (t.context !== null && t.context !== undefined && t.context !== "") ? num(t.context, NaN) : NaN;
    tasks.push({
      id: String(t.id || i),
      title: String(t.title || ("会话 #" + (i + 1))),
      focus: String(t.focus || ""),
      steps: (t.steps && typeof t.steps === "object" && num(t.steps.total, 0) > 0)
        ? { done: Math.max(0, num(t.steps.done, 0)), total: Math.max(1, num(t.steps.total, 1)) }
        : null,
      project: String(t.project || ""),
      model: String(t.model || ""),
      effort: String(t.effort || ""),
      stage: normalizeStage(st, t.stage),
      state: st,
      context: Number.isFinite(rawCtx) ? Math.max(0, Math.min(100, Math.round(rawCtx))) : null,
      speed: (st === "running" && num(t.speed, 0) > 0) ? num(t.speed, 0) : null,
      elapsed: num(t.elapsed, 0),
      subagents: cleanSubs
    });
  }

  const stateOrder = { attention: 0, running: 1, error: 2, done: 3, idle: 4 };
  tasks.sort(function (a, b) {
    const ra = stateOrder[a.state] !== undefined ? stateOrder[a.state] : 9;
    const rb = stateOrder[b.state] !== undefined ? stateOrder[b.state] : 9;
    return ra - rb;
  });

  const summary = summarizeTasks(tasks, settings);

  const history = Array.isArray(storage.history) ? storage.history.slice(-23) : [];
  history.push([nowMs, Math.round(summary.totalSpeed * 10) / 10]);

  const nodes = [];
  let y = 0;

  nodes.push({ circle: [6, 10, 3.5], fill: stateColor(summary.primaryState) });
  nodes.push({ text: summary.headText, at: [15, 14], size: 11.5, weight: 650, fill: "$text", max_width: 230 });
  const showHeadSpeed = settings.showSpeed && summary.totalSpeed > 0;
  const rightHead = showHeadSpeed
    ? (summary.totalSpeed.toFixed(1) + " t/s")
    : (summary.maxContext !== null ? ("最高上下文 " + summary.maxContext + "%") : "Antigravity");
  nodes.push({ text: rightHead, at: [W - 2, 14], size: 10.5, weight: 600, align: "right", fill: showHeadSpeed ? COLOR.cyan : "$muted", max_width: 145 });
  y = 24;

  const shown = tasks.slice(0, settings.maxTasks);
  if (shown.length === 0) {
    nodes.push({ rect: [0, y, W, 48], r: 11, fill: "$card" });
    nodes.push({ text: "暂无进行中或最近完成的 Antigravity 任务", at: [W / 2, y + 28], size: 11, align: "center", fill: "$muted" });
    y += 56;
  } else {
    for (let i = 0; i < shown.length; i += 1) {
      const t = shown[i];
      const subs = settings.showSubagents ? t.subagents.slice(0, 4) : [];
      const cardH = 48 + subs.length * 18;
      nodes.push({ rect: [0, y, W, cardH], r: 11, fill: "$card" });

      const ringVal = t.steps ? (t.steps.done + "/" + t.steps.total) : (t.context !== null ? String(t.context) : "•");
      const ringPct = t.steps ? Math.round((t.steps.done / t.steps.total) * 100) : t.context;
      drawRing(nodes, 22, y + 24, 12.5, t.state, ringPct, ringVal);

      nodes.push({ text: t.title, at: [43, y + 19], size: 11.5, weight: 600, fill: "$text", max_width: 208 });

      const subParts = [STAGE_LABEL[t.stage] || t.stage];
      if (t.focus) subParts.push(t.focus);
      else if (t.steps) subParts.push("进度 " + t.steps.done + "/" + t.steps.total);
      if (t.project) subParts.push(t.project);
      nodes.push({ text: subParts.join(" · "), at: [43, y + 36], size: 9.8, fill: "$muted", max_width: 218 });

      if (settings.showModel && t.model) {
        const mText = t.effort ? (t.model + " · " + t.effort) : t.model;
        nodes.push({ text: mText, at: [W - 10, y + 18], size: 9.2, align: "right", fill: "$muted", max_width: 128 });
      }
      const metaParts = [];
      if (t.context !== null) metaParts.push("ctx " + t.context + "%");
      if (settings.showSpeed && t.speed) metaParts.push(t.speed.toFixed(1) + " t/s");
      else if (t.elapsed > 0) metaParts.push(fmtElapsed(t.elapsed));
      nodes.push({ text: metaParts.join(" · ") || "—", at: [W - 10, y + 36], size: 9.8, weight: 600, align: "right", fill: t.state === "running" ? COLOR.cyan : "$muted", max_width: 122 });

      for (let si = 0; si < subs.length; si += 1) {
        const sub = subs[si];
        const sy = y + 48 + si * 18;
        nodes.push({ circle: [48, sy + 6, 2.8], fill: stateColor(sub.state) });
        nodes.push({ text: sub.title, at: [56, sy + 10], size: 9.5, fill: "$text", max_width: 210 });
        const sMeta = (STAGE_LABEL[sub.stage] || sub.stage) + (sub.elapsed ? (" · " + fmtElapsed(sub.elapsed)) : "");
        nodes.push({ text: sMeta, at: [W - 10, sy + 10], size: 9, align: "right", fill: "$muted", max_width: 110 });
      }
      y += cardH + 6;
    }
  }

  if (settings.showChart && history.length >= 2) {
    const chartH = 34;
    nodes.push({ rect: [0, y, W, chartH], r: 10, fill: "$card" });
    const vals = history.map(p => num(p[1], 0));
    const maxV = Math.max(10, Math.max.apply(null, vals));
    const x0 = 12;
    const x1 = W - 12;
    const topY = y + 8;
    const botY = y + chartH - 7;
    const stepX = (x1 - x0) / (vals.length - 1);
    for (let i = 1; i < vals.length; i += 1) {
      const px = x0 + (i - 1) * stepX;
      const nx = x0 + i * stepX;
      const py = botY - (vals[i - 1] / maxV) * (botY - topY);
      const ny = botY - (vals[i] / maxV) * (botY - topY);
      nodes.push({ line: [px, py, nx, ny], stroke: COLOR.accent, width: 1.6, cap: "round" });
    }
    const lastY = botY - (vals[vals.length - 1] / maxV) * (botY - topY);
    nodes.push({ circle: [x1, lastY, 2.5], fill: COLOR.cyan });
    y += chartH + 6;
  }

  const hiddenCount = Math.max(0, validTaskCount - tasks.length);
  const footer = hiddenCount > 0
    ? ("更新 " + fmtClock(updatedAt, tzMin) + " · 窗口内 " + validTaskCount + " 个会话（已隐藏 " + hiddenCount + " 个）")
    : ("更新 " + fmtClock(updatedAt, tzMin) + " · 活跃窗口内 " + validTaskCount + " 个会话");
  nodes.push({ text: footer, at: [W - 2, y + 10], size: 9.5, align: "right", fill: "$dim", max_width: W - 4 });
  y += 16;

  return {
    status: {
      state: summary.outerState,
      label: "Antigravity 任务监控",
      note: summary.headText
    },
    pinned: buildPinned(summary, settings),
    canvas: { height: y, nodes: nodes },
    storage: { history: history }
  };
}
