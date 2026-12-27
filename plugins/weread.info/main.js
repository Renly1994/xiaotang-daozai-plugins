// 微信读书统计 · 独立状态页 + 待办卡片
// 数据来自单独分发的本机桥接服务（loopback 数据源），桥接把微信读书
// 阅读统计接口转成 JSON：
// { ok, fetchedAt, weekly / monthly / annually / overall: {
//     period, readDays, totalReadTime, dayAverageReadTime, compare,
//     readTimes: { 当天0点Unix秒: 秒 }, top: [{ title, readTime }],
//     readStat: [{ stat, counts }], preferCategoryWord, preferTimeWord,
//     preferCategory: [{ title, val }] } }
// period 是快照所属统计周期：weekly=周一日期，monthly=YYYY-MM，annually=YYYY，
// overall=all。周期不匹配时只显示旧数据，不当成当前周期，也不把今日当成 0。
// 折线图用 status.canvas 自绘（内置 chart 组件没有坐标轴）。

const MODE_NAMES = { weekly: "本周", monthly: "本月", annually: "今年", overall: "累计" };
const DAY_MS = 86400000;

function refresh(input) {
  const settings = input.settings || {};
  const storage = input.storage;
  const source = input.source;

  const label = String(settings.label || "").trim() || "微信读书";
  let mode = settings.mode || "monthly";
  if (!MODE_NAMES[mode]) mode = "monthly";

  if (!source || source.status === "unconfigured") {
    return withStorage({
      status: { state: "idle", label: "未授权数据源", summary: "在已安装中授权桥接输出的完整本机地址（含 token）" },
      card: label + " · 请在已安装中授权数据源"
    }, storage);
  }

  // ---------- 取数：先验证完整性，再决定是否覆盖缓存 ----------
  let candidate = null;
  let invalidReason = "";
  let invalidKind = "error";
  if (source.status === "ready") {
    try {
      candidate = JSON.parse(source.text);
    } catch (e) {
      candidate = null;
    }
    if (!candidate || typeof candidate !== "object") {
      invalidReason = "桥接返回内容无法解析";
    } else if (candidate.ok !== true) {
      invalidReason = cleanReason(candidate.error || "微信读书接口返回错误");
      invalidKind = isAuthError(invalidReason) ? "error" : "offline";
    } else if (!isCompletePayload(candidate, mode)) {
      invalidReason = "桥接响应缺少当前周期字段（period / readDays / totalReadTime / readTimes）";
    }
  } else {
    invalidReason = source.status === "offline" ? "桥接服务未连接" : "数据源暂不可用";
    invalidKind = "offline";
  }

  let data;
  let stale = false;
  let staleReason = invalidReason;
  let staleKind = invalidKind;
  if (invalidReason) {
    data = cachedData(storage, mode);
    stale = true;
    if (!data) {
      return withStorage({
        status: {
          state: staleKind,
          label: "刷新失败",
          summary: staleReason,
          alert: ("刷新失败：" + staleReason + "。首次运行需启动桥接并等待完整成功取数。").slice(0, 120)
        },
        card: label + " · 刷新失败：" + cleanReason(staleReason)
      }, storage);
    }
  } else {
    data = candidate;
    if (data.refresh_error) {
      stale = true;
      staleReason = cleanReason(data.refresh_error);
      staleKind = isAuthError(staleReason) ? "error" : "offline";
    }
  }

  // bucket key 是北京时间当天 0 点；先反推偏移，再推导今日与当前周期。
  const off = bucketOffset(data);
  const today = input.today || dateFromMs(input.now, off);
  const daily = mode === "weekly" || mode === "monthly";
  const currentP = currentPeriod(mode, today);
  const sourceP = periodOf(data, mode);
  const periodMismatch = !!currentP && !!sourceP && currentP !== sourceP;

  // 今日数据只有在来源周期匹配、且快照日期不早于今天时才算真实读数。
  let todayUnavailable = false;
  if (daily) {
    if (periodMismatch) {
      todayUnavailable = true;
    } else {
      const fetchedDate = dateFromMs(Number(data.fetchedAt) * 1000, off);
      if (today && fetchedDate && fetchedDate < today) todayUnavailable = true;
    }
  }
  const oldData = stale || periodMismatch;

  const m = data[mode] || {};
  const total = Number(m.totalReadTime) || 0;
  const days = Number(m.readDays) || 0;

  let todaySecs = 0;
  if (daily && !todayUnavailable && today && m.readTimes) {
    const t = parseDate(today);
    if (t !== null) todaySecs = Number(m.readTimes[String(t / 1000 - off)]) || 0;
  }

  // ---------- 状态页 ----------
  const cacheTime = fmtCacheTime(data.fetchedAt);
  const status = {};
  status.state = oldData ? staleKind : total > 0 ? "running" : "idle";

  const periodText = formatPeriod(sourceP, mode);
  if (periodMismatch) {
    status.label = periodText + " " + fmtDur(total) + "（旧数据）";
  } else {
    status.label = MODE_NAMES[mode] + " " + fmtDur(total) + (stale ? "（缓存）" : "");
  }

  const summary = [];
  if (stale) summary.push("刷新失败，显示缓存数据");
  if (periodMismatch) summary.push("来源周期 " + periodText + "，当前 " + formatPeriod(currentP, mode));
  if (todayUnavailable) summary.push("今日数据未更新，不按 0 分显示");
  if (days > 0) summary.push("阅读 " + days + " 天");
  const avg = Number(m.dayAverageReadTime) || 0;
  if (avg > 0) summary.push("日均 " + fmtMin(avg) + " 分");
  if (m.compare !== undefined && m.compare !== null && isFinite(Number(m.compare))) {
    const c = Math.round(Number(m.compare) * 100);
    summary.push("较上期 " + (c >= 0 ? "+" : "") + c + "%");
  }
  if (cacheTime) summary.push("缓存 " + cacheTime);
  if (summary.length) status.summary = summary.join(" · ").slice(0, 120);

  if (stale) {
    status.alert = ("刷新失败：" + staleReason + (cacheTime ? "；缓存时间 " + cacheTime : "")).slice(0, 120);
  } else if (periodMismatch) {
    status.alert = ("来源周期是 " + periodText + "，当前为 " + formatPeriod(currentP, mode) + "；这是旧数据。").slice(0, 120);
  } else if (todayUnavailable) {
    status.alert = "今日读数未更新，页面不把缺失数据当作 0。";
  }

  const goal = Math.max(0, Math.round(Number(settings.goal) || 0));
  const metrics = [];
  if (daily) {
    if (todayUnavailable) {
      metrics.push({ label: "今日阅读（未更新）", value: "--" + (goal > 0 ? "/" + goal : "") + " 分" });
    } else {
      metrics.push({ label: "今日阅读", value: fmtMin(todaySecs) + (goal > 0 ? "/" + goal : "") + " 分" });
    }
  }
  metrics.push({ label: "阅读天数", value: days + " 天" });
  if (Array.isArray(m.readStat)) {
    for (const s of m.readStat) {
      if (metrics.length >= 6) break;
      const name = String(s.stat || "").trim();
      const value = String(s.counts || "").trim();
      if (name && value && name !== "阅读") metrics.push({ label: name.slice(0, 28), value: value.slice(0, 32) });
    }
  }
  if (metrics.length) status.metrics = metrics;

  if (daily && goal > 0 && !todayUnavailable) {
    status.progress_pct = Math.max(0, Math.min(100, Math.round(todaySecs / 60 / goal * 100)));
  }

  if (Array.isArray(m.top) && m.top.length) {
    status.items = m.top.slice(0, 8).map(function (b) {
      return { label: "《" + cleanTitle(b.title, 28) + "》", detail: fmtDur(b.readTime) };
    });
  }

  // ---------- 折线图（自绘画布）：旧周期按来源周期画，不按今天补点 ----------
  const chartAnchor = periodMismatch ? anchorFromPeriod(sourceP, mode, m, off) : today;
  const points = buildPoints(m.readTimes, mode, chartAnchor, off, !periodMismatch && !todayUnavailable);
  const canvas = buildChart(points, mode);
  const tags = [];
  if (Array.isArray(m.preferCategory)) {
    for (const c of m.preferCategory) {
      const t = cleanTitle(c.title, 8);
      if (t && tags.indexOf(t) < 0) tags.push(t);
      if (tags.length >= 4) break;
    }
  }
  if (tags.length) status.tags = tags;

  const notes = [];
  if (sourceP) notes.push("来源周期：" + periodText);
  if (currentP) notes.push("当前周期：" + formatPeriod(currentP, mode));
  if (m.preferTimeWord) notes.push(String(m.preferTimeWord));
  if (m.preferCategoryWord) notes.push(String(m.preferCategoryWord));
  if (stale) notes.push("刷新失败：" + staleReason);
  if (cacheTime) notes.push("缓存时间：" + cacheTime);
  if (Number(data.retry_after) > 0) notes.push("桥接预计 " + Math.round(Number(data.retry_after)) + " 秒后重试");
  if (notes.length) status.note = notes.join("；").slice(0, 300);

  if (Number(data.fetchedAt) > 0) status.observed_at = Math.round(Number(data.fetchedAt));

  // ---------- 待办卡片 ----------
  const parts = [(periodMismatch ? periodText : MODE_NAMES[mode]) + " " + fmtDur(total)];
  if (periodMismatch || stale) parts.push("旧数据");
  if (days > 0) parts.push("阅读 " + days + " 天");
  if (daily) {
    parts.push(todayUnavailable
      ? "今日 --" + (goal > 0 ? "/" + goal : "") + " 分"
      : "今日 " + fmtMin(todaySecs) + (goal > 0 ? "/" + goal : "") + " 分");
  }
  if (settings["show-top"] === "true" && Array.isArray(m.top) && m.top.length) {
    parts.push("《" + cleanTitle(m.top[0].title, 12) + "》" + fmtDur(m.top[0].readTime));
  }
  if (stale) parts.push("缓存 " + (shortCacheTime(data.fetchedAt) || "时间未知") + " · 刷新失败");
  const card = label + " · " + parts.join(" · ");

  // 只有通过完整性验证的数据才可写进 storage；异常响应不会覆盖上次有效缓存。
  const out = { status: status, card: card, storage: { data: stripTransient(data), today: today } };
  if (canvas) out.canvas = canvas;
  return out;
}

function isCompletePayload(data, mode) {
  if (!data || typeof data !== "object") return false;
  if (data.ok !== true) return false;
  if (!(Number(data.fetchedAt) > 0)) return false;
  const m = data[mode];
  if (!m || typeof m !== "object") return false;
  if (!isNonEmpty(m.period)) return false;
  if (!isNonNegative(m.readDays) || !isNonNegative(m.totalReadTime)) return false;
  if (!m.readTimes || typeof m.readTimes !== "object") return false;
  return true;
}

function isNonNegative(v) {
  const n = Number(v);
  return isFinite(n) && n >= 0;
}

function isNonEmpty(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function cachedData(storage, mode) {
  const d = storage && storage.data;
  return isCompletePayload(d, mode) ? d : null;
}

function periodOf(data, mode) {
  const m = data && data[mode];
  return m && isNonEmpty(m.period) ? String(m.period).trim() : "";
}

// 当前周期用宿主给的 today（本地日期）计算，周期边界与北京时间分桶一致。
function currentPeriod(mode, today) {
  if (mode === "overall") return "all";
  const t = parseDate(today);
  if (t === null) return "";
  const d = new Date(t);
  const y = d.getUTCFullYear(), mo = d.getUTCMonth();
  if (mode === "weekly") {
    const monday = t - ((d.getUTCDay() + 6) % 7) * DAY_MS;
    return dateUTC(monday);
  }
  if (mode === "monthly") return y + "-" + pad2(mo + 1);
  return String(y);
}

function formatPeriod(period, mode) {
  if (!period) return "未知周期";
  if (mode === "overall") return "累计";
  if (mode === "weekly") {
    const t = parseDate(period);
    if (t === null) return period;
    const d = new Date(t);
    return d.getUTCFullYear() + "年" + (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日当周";
  }
  if (mode === "monthly") {
    const p = period.split("-");
    return p.length === 2 ? p[0] + "年" + Number(p[1]) + "月" : period;
  }
  return period + "年";
}

// 旧周期回放时，横轴要按来源周期补点；返回该周期最后一天的 UTC 日期。
function anchorFromPeriod(period, mode, m, off) {
  if (mode === "weekly") {
    const t = parseDate(period);
    if (t !== null) return dateUTC(t + 6 * DAY_MS);
  } else if (mode === "monthly") {
    const p = String(period || "").split("-");
    if (p.length === 2 && Number(p[0]) > 0 && Number(p[1]) > 0) {
      return dateUTC(Date.UTC(Number(p[0]), Number(p[1]), 0));
    }
  } else if (mode === "annually") {
    const y = Number(period);
    if (y > 0) return dateUTC(Date.UTC(y, 11, 31));
  }
  return dateFromLastBucket(m, off);
}

function dateFromLastBucket(m, off) {
  if (m && m.readTimes) {
    let last = 0;
    for (const k in m.readTimes) {
      const n = Number(k);
      if (n > last) last = n;
    }
    if (last > 0) return dateFromMs((last + off) * 1000, 0);
  }
  return "";
}

function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

function dateUTC(ms) {
  const d = new Date(ms);
  if (!isFinite(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

// ms 是 Unix 毫秒；off 秒是数据分桶相对 UTC 的偏移（北京时间通常是 8 小时）。
function dateFromMs(ms, off) {
  const n = Number(ms);
  if (!(n > 0)) return "";
  const d = new Date(n + Math.round(Number(off) || 0) * 1000);
  if (!isFinite(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

// readTimes 的分桶 key = 用户本地时区当天 0 点的 Unix 秒，而且只含"有记录"的桶。
// 这里按周期补齐成连续的时间点，横轴才和真实日期对得上。
// 返回 [{ t, v, label, today }]；v 在周/月模式是"分钟"，在年/总计模式是"小时"。
// 注意：宿主脚本的 Date 运行在 UTC，所以全部用 UTC 函数 + 反推的时区偏移 off 来算 key。
function buildPoints(readTimes, mode, anchor, off, highlightToday) {
  const rt = readTimes && typeof readTimes === "object" ? readTimes : {};
  const t = parseDate(anchor);
  if (t === null) return [];
  const d0 = new Date(t);
  const y = d0.getUTCFullYear(), mo = d0.getUTCMonth(), da = d0.getUTCDate();
  const perHour = mode === "annually" || mode === "overall";
  const unit = perHour ? 3600 : 60;
  const todayIdx = (d0.getUTCDay() + 6) % 7;
  const out = [];
  const key = function (yy, mm, dd) { return Math.round(Date.UTC(yy, mm, dd) / 1000) - off; };
  const push = function (yy, mm, dd, label, isToday) {
    const sec = Number(rt[String(key(yy, mm, dd))]) || 0;
    out.push({ t: key(yy, mm, dd), v: Math.round(sec / unit * 10) / 10, label: label, today: highlightToday && isToday });
  };
  if (mode === "weekly") {
    // 周一到周日固定 7 个点；旧周期回放时不高亮"今天"。
    for (let i = 0; i < 7; i++) {
      const wd = new Date(Date.UTC(y, mo, da - todayIdx + i)).getUTCDay();
      push(y, mo, da - todayIdx + i, "周" + "日一二三四五六"[wd], i === todayIdx);
    }
  } else if (mode === "monthly") {
    for (let i = 1; i <= da; i++) {
      push(y, mo, i, (mo + 1) + "/" + i, i === da);
    }
  } else if (mode === "annually") {
    for (let i = 0; i <= mo; i++) {
      push(y, i, 1, (i + 1) + "月", i === mo);
    }
  } else {
    let first = y;
    const keys = Object.keys(rt);
    for (let i = 0; i < keys.length; i++) {
      const ky = new Date((Number(keys[i]) + off) * 1000).getUTCFullYear();
      if (ky >= 1900 && ky < first) first = ky;
    }
    if (y - first > 47) first = y - 47;
    for (let yy = first; yy <= y; yy++) {
      push(yy, 0, 1, String(yy), yy === y);
    }
  }
  return out;
}

// "YYYY-MM-DD" → 该日期的 Unix 毫秒（日期分量按 UTC 解释）；格式不对返回 null
function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isFinite(t) ? t : null;
}

// 分桶 key 是"用户本地 0 点"，而脚本不知道系统时区。
// 所有 key 都满足 (key + 时区偏移) 恰好是 UTC 的某个 0 点，用它反推偏移；
// 数据里一个 key 都没有时按东八区算。
function bucketOffset(data) {
  const modes = ["monthly", "weekly", "annually", "overall"];
  for (let i = 0; i < modes.length; i++) {
    const rt = data && data[modes[i]] && data[modes[i]].readTimes;
    if (!rt) continue;
    for (const k in rt) {
      const n = Number(k);
      if (isFinite(n) && n > 0) return (86400 - (n % 86400)) % 86400;
    }
  }
  return 8 * 3600;
}

// 画一张带横纵坐标的折线图：画布固定宽 387。
// 纵轴 = 阅读时长（左上角标单位），横轴 = 日期，今天那一段高亮。
function buildChart(points, mode) {
  const W = 387, H = 206;
  const L = 38, R = 368, T = 28, B = 182;   // 绘图区：左、右、上、下边界
  const pw = R - L, ph = B - T;
  const n = points.length;
  if (n < 1) return null;
  const perHour = mode === "annually" || mode === "overall";

  let maxV = 0, last = n - 1;
  for (let i = 0; i < n; i++) {
    if (points[i].v > maxV) maxV = points[i].v;
    if (points[i].today) last = i;
  }
  // 周视图里今天之后是"还没到"的日子，折线只画到今天
  const step = niceStep((maxV || (perHour ? 4 : 30)) / 3.5);
  const top = Math.max(step, Math.ceil(maxV / step - 1e-9) * step);
  // 只有一个点时（每月 1 号、1 月、仅一年数据）把它放在绘图区最左侧
  const px = function (i) { return Math.round(n > 1 ? L + pw * i / (n - 1) : L); };
  const py = function (v) { return Math.round(B - ph * v / top); };

  const nodes = [];
  // 纵轴：单位 + 网格线 + 刻度值
  nodes.push({ text: perHour ? "阅读时长 · 小时" : "每日阅读 · 分钟", at: [0, 13], size: 10, fill: "$muted" });
  const ticks = Math.round(top / step);
  for (let k = 0; k <= ticks; k++) {
    const v = step * k, yy = py(v);
    nodes.push({ line: [L, yy, R, yy], stroke: k === 0 ? "$dim" : "$track", width: 1 });
    nodes.push({ text: fmtTick(v), at: [L - 6, yy + 4], size: 10, fill: "$muted", align: "right" });
  }
  nodes.push({ line: [L, T - 4, L, B], stroke: "$dim", width: 1 });

  // 横轴：日期标签，间距不够时隔几个点标一个
  const labelW = mode === "monthly" ? 40 : mode === "weekly" ? 34 : 30;
  const spacing = pw / (n - 1);
  const lstep = Math.max(1, Math.ceil(labelW / spacing));
  const lastTick = Math.floor((n - 1) / lstep) * lstep;
  for (let i = 0; i < n; i++) {
    // 末尾的"今天"只在离上一个标签足够远（放得下）时才单独标
    const isEnd = i === n - 1 && (n - 1) > lastTick && (n - 1 - lastTick) * spacing >= labelW;
    if (i % lstep !== 0 && !isEnd) continue;
    nodes.push({ text: points[i].label, at: [px(i), B + 17], size: 10, fill: points[i].today ? "$text" : "$muted", align: "center" });
  }

  // 今天的竖向虚线（周视图里今天不在末尾时才需要）
  if (last < n - 1) {
    nodes.push({ line: [px(last), T - 4, px(last), B], stroke: "$dim", width: 1, dash: [3, 3] });
  }

  // 面积 + 折线 + 末点（只有今天一个数据点时画不了线，只标端点）
  const coords = [];
  for (let i = 0; i <= last; i++) coords.push([px(i), py(points[i].v)]);
  if (coords.length >= 2) {
    nodes.push({ points: coords, area: B, fill: { linear: [[0, T], [0, B]], stops: [[0, "#2F6FED66"], [1, "#2F6F0000"]] } });
    nodes.push({ points: coords, stroke: "$accent", width: 2, cap: "round" });
  }
  const end = coords[coords.length - 1];
  nodes.push({ circle: [end[0], end[1], 3], fill: "$accent" });

  if (maxV <= 0) {
    nodes.push({ text: "这一段还没有阅读记录", at: [Math.round(W / 2), Math.round(T + ph / 2)], size: 12, fill: "$muted", align: "center" });
  }
  return { height: H, nodes: nodes };
}

// 把一个数变成 1 / 2 / 3 / 5 / 10 × 10^n 这样的"整齐"刻度
function niceStep(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
  const f = v / p;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 3 ? 3 : f <= 5 ? 5 : 10;
  return Math.round(nf * p * 1000) / 1000;
}

function fmtTick(v) {
  return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
}

// 桥接/上游错误文字只保留可读摘要，且不超过状态字段限制。
function cleanReason(s) {
  const text = String(s || "").replace(/\s+/g, " ").trim();
  return (text || "未知刷新错误").slice(0, 100);
}

function isAuthError(s) {
  return /401|403|鉴权|授权|unauthor|forbidden/i.test(String(s || ""));
}

// fetchedAt 是 Unix 秒；QuickJS 按 UTC 运行，这里明确标 UTC，避免误读成本地时间。
function fmtCacheTime(sec) {
  const n = Number(sec);
  if (!(n > 0)) return "";
  const d = new Date(n * 1000);
  if (!isFinite(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

function shortCacheTime(sec) {
  const full = fmtCacheTime(sec);
  return full ? full.slice(5, 16) : "";
}

// refresh_error / retry_after 是本次刷新状态，不应写进下次复用的成功缓存。
function stripTransient(data) {
  const out = {};
  for (const k in data) {
    if (k === "refresh_error" || k === "retry_after") continue;
    out[k] = data[k];
  }
  return out;
}

function withStorage(out, storage) {
  out.storage = storage === undefined ? null : storage;
  return out;
}

function fmtDur(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0 && m > 0) return h + "小时" + m + "分";
  if (h > 0) return h + "小时";
  if (m > 0) return m + "分";
  return "0分";
}

function fmtMin(sec) {
  return String(Math.round(Math.max(0, Number(sec) || 0) / 60));
}

function cleanTitle(t, max) {
  t = String(t || "");
  let i = t.indexOf("（");
  if (i > 0) t = t.slice(0, i);
  i = t.indexOf("(");
  if (i > 0) t = t.slice(0, i);
  t = t.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return t || "在读";
}
