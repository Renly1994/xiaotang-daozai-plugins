// DeepSeek 余额 · 岛仔独立状态页插件（api 1，runtime js）
//
// 只依赖岛仔自身：https 源取官方余额 → storage 存采样点与按天降幅 → refresh 时聚合。
// 没有外部进程、没有本地服务、没有回环端口。
//
// 口径（必须让用户看得见）：
//   1. 余额直接来自官方接口，是可靠读数。币种只取接口里同一行的一个币种（优先 CNY），
//      换了币种就把采样、按天降幅和基准一起清掉，绝不跨币种比较。
//   2. 「降幅」= 相邻两次连续采样之间余额下降之和。官方余额含赠送金额，赠金到期也会让
//      余额下降，所以这只是观测值，不是账单，也不等于扣费。
//   3. 只在连续采样（相邻间隔 ≤ CONTINUITY_SEC）之间记账。断档、接口失败、未授权、换授权、
//      同一秒重复刷新都不记账，只记成「中断 / 未采样」，下次成功取数重建基准。
//   4. null、空串、非数字、负数、缺字段一律当无效读数：不按 0 计算，不触发低余额提醒。

const SAMPLE_KEEP_SEC = 48 * 3600;
const FINE_AGE_SEC = 2 * 3600;
const FINE_BUCKET_SEC = 60;
const COARSE_BUCKET_SEC = 300;
const LOW_KEY = "low";
// 按天降幅保留多少天，够覆盖本月 + 上月多一点即可。
const DAY_KEEP = 400;
// 相邻采样超过这个间隔算「中断」：不跨断档记账，也不把断档两侧当成连续观测。
const CONTINUITY_SEC = 600;
// 当天第一个采样晚于零点这么多秒 → 认为这一天开头没观测到，记成有中断。
const DAY_START_GRACE_SEC = 600;

const METRIC_LABELS = ["本月降幅", "本周降幅", "今日降幅", "最近观测下降"];
const NOTE_TEXT = "降幅为相邻采样余额之差，属观测值非账单；未采样或中断不计，带 ≥ 表示观测不完整。";

function num(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function clampText(value, max) {
  const s = String(value == null ? "" : value);
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}

function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

// 北京时间：所有展示与日切都按 UTC+8 算，不依赖宿主时区。
function fmtHM(sec) {
  const d = new Date(sec * 1000 + 8 * 3600 * 1000);
  return pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
}

function fmtDayHM(sec) {
  const d = new Date(sec * 1000 + 8 * 3600 * 1000);
  return pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()) + " " + fmtHM(sec);
}

function dayStartSec(sec) {
  const bj = sec + 8 * 3600;
  return Math.floor(bj / 86400) * 86400 - 8 * 3600;
}

function currencySymbol(currency) {
  if (currency === "CNY") return "¥";
  if (currency === "USD") return "$";
  return "";
}

function currencyUnit(currency) {
  if (currency === "CNY") return "元";
  if (currency === "USD") return "美元";
  return currency || "";
}

function money(currency, value) {
  const n = num(value);
  if (n === null) return "—";
  const symbol = currencySymbol(currency);
  if (symbol) return symbol + n.toFixed(2);
  return n.toFixed(2) + " " + (currency || "");
}

// 金额按分取整，避免 0.04999999999999 这类噪声进图表。
function round2(value) {
  const n = num(value);
  if (n === null) return 0;
  return Math.round(n * 100) / 100;
}

function toSec(value) {
  const n = num(value);
  if (n === null) return Math.floor(Date.now() / 1000);
  return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
}

// ---------------------------------------------------------------- 取数 ----

function pickSource(input) {
  if (input.sources && input.sources.balance) return input.sources.balance;
  if (input.sources) {
    for (const key of Object.keys(input.sources)) return input.sources[key];
  }
  return input.source || null;
}

// 一行余额：币种必须是非空字符串，金额必须是有限、非负的数字。
// 返回 null 表示这一行不可用（null、空串、负数、缺币种都算），绝不能当 0。
function parseBalanceRow(item) {
  if (!item || typeof item !== "object") return null;
  const currency = typeof item.currency === "string" ? item.currency.trim() : "";
  const total = num(item.total_balance);
  if (!currency || total === null || total < 0) return null;
  return { currency: currency, total: total, granted: num(item.granted_balance) };
}

// 返回 {ok:true, currency, total} 或 {ok:false, kind, reason}。
// kind: unconfigured 未授权 / offline 取数失败 / invalid 数据无效 / unavailable 账户余额不可用。
function readBalance(input) {
  const source = pickSource(input);
  if (!source || source.status === "unconfigured") return { ok: false, kind: "unconfigured" };
  if (source.status !== "ready" || typeof source.text !== "string") {
    return { ok: false, kind: "offline", reason: source.reason || null };
  }
  let data;
  try {
    data = JSON.parse(source.text);
  } catch (e) {
    return { ok: false, kind: "invalid" };
  }
  if (data && data.is_available === false) return { ok: false, kind: "unavailable" };
  const infos = data && Array.isArray(data.balance_infos) ? data.balance_infos : [];
  const rows = [];
  for (const item of infos) {
    const row = parseBalanceRow(item);
    if (row) rows.push(row);
  }
  if (!rows.length) return { ok: false, kind: "invalid" };
  // 只认一个币种：优先人民币，否则取第一条有效行；不把不同币种的数字混在一起。
  let picked = rows[0];
  for (const row of rows) {
    if (row.currency === "CNY") {
      picked = row;
      break;
    }
  }
  return { ok: true, currency: picked.currency, total: round2(picked.total), granted: picked.granted };
}

function reasonText(reason, kind) {
  if (kind === "invalid") return "接口返回的不是有效余额数据";
  if (kind === "unavailable") return "账户余额暂不可用（is_available=false）";
  if (reason && typeof reason === "object") {
    if (reason.kind === "http_status" && reason.code) {
      if (reason.code === 401 || reason.code === 403) return "API Key 无效或无权限（HTTP " + reason.code + "）";
      return "接口返回 HTTP " + reason.code;
    }
    const names = {
      timeout: "请求超时",
      dns: "域名解析失败",
      connect: "连接失败",
      public_address_required: "地址必须是公网地址",
      private_address_mismatch: "内网地址不匹配"
    };
    if (typeof reason.kind === "string") return names[reason.kind] || "读取失败（" + reason.kind + "）";
  }
  return "读取失败";
}

// ---------------------------------------------------------------- 采样 ----

function readSamples(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list) {
    if (!Array.isArray(item) || item.length < 2) continue;
    const t = num(item[0]);
    const v = num(item[1]);
    if (t === null || v === null || v < 0) continue;
    out.push([t, v]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

// 同一秒内重复刷新只更新读数（不新增点），更早的采样不会覆盖当前读数。
function pushSample(list, sec, value) {
  const last = list[list.length - 1];
  if (!last) {
    list.push([sec, value]);
    return;
  }
  if (Math.abs(sec - last[0]) < 1) {
    last[1] = value;
    return;
  }
  if (sec < last[0]) return;
  list.push([sec, value]);
}

// 48 小时滚动：近 2 小时保留每分钟，更老的合并成每 5 分钟一个点，
// 这样 storage 大约稳定在 700 个点、十几 KB。
function compactSamples(list, nowSec) {
  const cutoff = nowSec - SAMPLE_KEEP_SEC;
  const out = [];
  let lastKey = "";
  for (const point of list) {
    if (point[0] < cutoff) continue;
    const age = nowSec - point[0];
    const size = age <= FINE_AGE_SEC ? FINE_BUCKET_SEC : COARSE_BUCKET_SEC;
    const key = size + ":" + Math.floor(point[0] / size);
    if (out.length && key === lastKey) {
      out[out.length - 1] = point;
      continue;
    }
    out.push(point);
    lastKey = key;
  }
  return out;
}

// ------------------------------------------------------------ 按天累计 ----
// 采样只留 48 小时，覆盖不了「本周 / 本月」，所以每次连续刷新顺手把本次观测到的下降
// 记到北京时间的日期桶里：{ "2026-12-23": 1.15 }。obs 记录每天有没有被完整观测：
// 0 = 连续观测，1 = 有中断 / 开头没观测到；没有记录 = 未采样。

function dayKeyOf(sec) {
  return new Date(sec * 1000 + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

// 周一为一周起点（北京时间）。
function weekStartSec(sec) {
  const bjDay = Math.floor((sec + 8 * 3600) / 86400);
  const dow = (bjDay + 4) % 7; // 1970-01-01 是周四
  const offset = (dow + 6) % 7;
  return dayStartSec(sec) - offset * 86400;
}

function weekStartKeyOf(sec) {
  return dayKeyOf(weekStartSec(sec));
}

function readDays(storage) {
  const src = storage && storage.days && typeof storage.days === "object" ? storage.days : {};
  const out = {};
  for (const key of Object.keys(src)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const v = num(src[key]);
    if (v === null || v <= 0) continue;
    out[key] = round2(v);
  }
  return out;
}

function readObs(storage) {
  const src = storage && storage.obs && typeof storage.obs === "object" ? storage.obs : {};
  const out = {};
  for (const key of Object.keys(src)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    out[key] = src[key] ? 1 : 0;
  }
  return out;
}

function readLastDrop(storage) {
  const raw = storage && storage.lastDrop;
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const t = num(raw[0]);
  const amt = num(raw[1]);
  if (t === null || amt === null || amt <= 0) return null;
  return { t: t, amt: round2(amt) };
}

function readModel(storage) {
  const src = storage && typeof storage === "object" ? storage : {};
  return {
    currency: typeof src.currency === "string" && src.currency ? src.currency : null,
    samples: readSamples(src.samples),
    days: readDays(src),
    obs: readObs(src),
    lastDrop: readLastDrop(src),
    broken: src.broken === true,
    lowNoticeDay: typeof src.lowNoticeDay === "string" ? src.lowNoticeDay : null
  };
}

function dumpModel(model, nowSec) {
  return {
    currency: model.currency,
    samples: model.samples,
    days: model.days,
    obs: model.obs,
    lastDrop: model.lastDrop ? [model.lastDrop.t, model.lastDrop.amt] : null,
    broken: model.broken === true,
    lowNoticeDay: model.lowNoticeDay,
    lastAt: nowSec
  };
}

function addDay(days, key, amount) {
  if (!(amount > 0.004)) return;
  days[key] = round2((days[key] || 0) + amount);
}

function pruneDays(days, obs, nowSec) {
  const cutoff = dayKeyOf(nowSec - (DAY_KEEP - 1) * 86400);
  for (const key of Object.keys(days)) {
    if (key < cutoff) delete days[key];
  }
  for (const key of Object.keys(obs)) {
    if (key < cutoff) delete obs[key];
  }
}

// none = 未采样；partial = 有中断 / 部分观测（旧版数据没有覆盖记录，也按 partial）；
// ok = 连续观测。
function dayState(obs, days, key) {
  if (Object.prototype.hasOwnProperty.call(obs, key)) return obs[key] ? "partial" : "ok";
  if (Object.prototype.hasOwnProperty.call(days, key)) return "partial";
  return "none";
}

function markDay(obs, sec, interrupted) {
  const key = dayKeyOf(sec);
  if (!Object.prototype.hasOwnProperty.call(obs, key)) {
    const lateStart = sec - dayStartSec(sec) > DAY_START_GRACE_SEC;
    obs[key] = interrupted || lateStart ? 1 : 0;
    return;
  }
  if (interrupted) obs[key] = 1;
}

// 从 fromKey 那天累加到今天（北京时间）。没有观测记录的日子既不算金额，也不当成 0。
function sumDays(days, obs, nowSec, fromKey) {
  let total = 0;
  let covered = 0;
  let missing = 0;
  let partial = 0;
  for (let s = dayStartSec(nowSec); ; s -= 86400) {
    const key = dayKeyOf(s);
    if (key < fromKey) break;
    const state = dayState(obs, days, key);
    if (state === "none") {
      missing++;
      continue;
    }
    if (state === "partial") partial++;
    covered++;
    total += days[key] || 0;
  }
  return { total: round2(total), covered: covered, missing: missing, partial: partial };
}

// 窗口内只要有未采样或中断的日子，合计就只是下限，前面带 ≥。
function windowText(stat, currency) {
  if (!stat.covered) return "—";
  return (stat.missing || stat.partial ? "≥" : "") + money(currency, stat.total);
}

// 换币种：采样、按天降幅、上次下降和基准全部作废，下一次成功取数只当新基准。
function resetModel(model, currency) {
  model.currency = currency;
  model.samples = [];
  model.days = {};
  model.obs = {};
  model.lastDrop = null;
  model.broken = true;
}

// 记录一次成功观测。返回 {broken, lastDrop}。
// 只有「上一次采样存在、时间严格前进、间隔不超过 CONTINUITY_SEC、基准没被打断」时才记账；
// 否则只把今天和断档前那天标成有中断，并重建基准。
function observe(model, nowSec, total) {
  const prev = model.samples.length ? model.samples[model.samples.length - 1] : null;
  if (!prev) {
    pushSample(model.samples, nowSec, total);
    markDay(model.obs, nowSec, false);
    return { broken: false, lastDrop: model.lastDrop };
  }
  if (nowSec <= prev[0]) {
    // 同一秒的重复刷新只更新读数；更早的（过期）采样不覆盖当前读数，也不记账。
    if (nowSec === prev[0]) prev[1] = total;
    return { broken: model.broken, lastDrop: model.lastDrop };
  }
  const continuous = !model.broken && nowSec - prev[0] <= CONTINUITY_SEC;
  let lastDrop = model.lastDrop;
  if (continuous) {
    const delta = round2(prev[1] - total);
    if (delta > 0.004) {
      addDay(model.days, dayKeyOf(nowSec), delta);
      lastDrop = { t: nowSec, amt: delta };
    }
    markDay(model.obs, nowSec, false);
  } else {
    markDay(model.obs, nowSec, true);
    markDay(model.obs, prev[0], true);
  }
  pushSample(model.samples, nowSec, total);
  return { broken: false, lastDrop: lastDrop };
}

// ---------------------------------------------------------------- 图表 ----
// 状态页图表走 status.canvas（内置 chart 组件高度写死，撑不开）。
// 画布逻辑宽 387，卡片只覆盖其中 x ∈ [4.5, 382.6]，
// 留 8 逻辑像素视觉留白，所以绘图与两端文字都收在 [13, 374] 内。
const CHART_DAYS = 15;
const CANVAS_H = 150;
const PLOT_L = 13.0;
const PLOT_R = 374.0;
const PLOT_TOP = 30.0;
const PLOT_BASE = 106.0;

function chartRows(days, obs, nowSec) {
  const todayStart = dayStartSec(nowSec);
  const rows = [];
  for (let i = CHART_DAYS - 1; i >= 0; i--) {
    const key = dayKeyOf(todayStart - i * 86400);
    rows.push({ key: key, value: round2(days[key] || 0), state: dayState(obs, days, key) });
  }
  return rows;
}

// [x, y]；没采样的日子 y 为 null，折线在它这里断开，不画成 0。
function chartPoints(rows) {
  let peak = 0.01;
  for (const row of rows) {
    if (row.state !== "none" && row.value > peak) peak = row.value;
  }
  const step = (PLOT_R - PLOT_L) / (CHART_DAYS - 1);
  return rows.map((row, index) => {
    const x = Math.round((PLOT_L + index * step) * 10) / 10;
    if (row.state === "none") return [x, null];
    const y = Math.round((PLOT_BASE - (row.value / peak) * (PLOT_BASE - PLOT_TOP)) * 10) / 10;
    return [x, y];
  });
}

// 连续有观测的日期段：折线只在这些段内连接，缺日处断开。
function coveredRuns(rows) {
  const runs = [];
  let cur = [];
  rows.forEach((row, index) => {
    if (row.state === "none") {
      if (cur.length) runs.push(cur);
      cur = [];
      return;
    }
    cur.push(index);
  });
  if (cur.length) runs.push(cur);
  return runs;
}

function axisLabels(rows, points) {
  const label = (row, x, align, fill) => ({
    text: row.key.slice(5),
    at: [x, 123],
    size: 9,
    fill: fill,
    align: align,
    max_width: 60
  });
  return [
    label(rows[0], PLOT_L, "left", "$dim"),
    label(rows[4], points[4][0], "center", "$dim"),
    label(rows[8], points[8][0], "center", "$dim"),
    { text: "今天", at: [PLOT_R, 123], size: 9, fill: "$muted", align: "right", max_width: 60 }
  ];
}

function chartMarks(rows, points) {
  const marks = [];
  for (const run of coveredRuns(rows)) {
    for (const i of run) {
      const last = i === CHART_DAYS - 1;
      const partial = rows[i].state === "partial";
      const mark = {
        circle: [points[i][0], points[i][1], last ? 3.2 : 1.7],
        fill: "$accent",
        opacity: last ? 1 : (partial ? 0.4 : 0.8)
      };
      // glow 只能写 true 或颜色，非端点不写这个字段。
      if (last) mark.glow = true;
      marks.push(mark);
    }
  }
  return marks;
}

function chartLines(rows, points) {
  const lines = [];
  for (const run of coveredRuns(rows)) {
    const runPoints = run.map((i) => points[i]);
    if (runPoints.length < 2) continue;
    lines.push({
      points: runPoints,
      area: PLOT_BASE,
      fill: {
        linear: [[0, PLOT_TOP], [0, PLOT_BASE]],
        stops: [[0, "#1B4DD866"], [1, "#1B4DD800"]]
      },
      stroke: "$accent",
      width: 2,
      cap: "round"
    });
  }
  return lines;
}

function buildCanvas(model, currency, nowSec) {
  const rows = chartRows(model.days, model.obs, nowSec);
  const points = chartPoints(rows);
  const nodes = [
    { text: "近 " + CHART_DAYS + " 天 · 降幅观测（" + currencyUnit(currency) + "/天）", at: [PLOT_L, 14], size: 9.5, fill: "$muted" },
    { text: "观测值 · 非账单", at: [PLOT_R, 14.5], size: 9.5, fill: "$muted", align: "right", max_width: 120 }
  ];
  for (const y of [PLOT_TOP, 55, 80]) {
    nodes.push({ line: [PLOT_L, y, PLOT_R, y], stroke: "$track", width: 1, dash: [3, 4] });
  }
  nodes.push({ line: [PLOT_L, PLOT_BASE, PLOT_R, PLOT_BASE], stroke: "$track", width: 1 });
  nodes.push({ text: "竖虚线 = 未采样 · 淡点 = 观测中断", at: [PLOT_L, 143], size: 9, fill: "$dim" });
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].state === "none") {
      nodes.push({ line: [points[i][0], PLOT_TOP, points[i][0], PLOT_BASE], stroke: "$track", width: 1, dash: [2, 3] });
    }
  }
  nodes.push({
    clip: [PLOT_L - 5, PLOT_TOP - 4, PLOT_R - PLOT_L + 10, PLOT_BASE - PLOT_TOP + 8],
    group: chartLines(rows, points).concat(chartMarks(rows, points))
  });
  for (const node of axisLabels(rows, points)) nodes.push(node);
  return { height: CANVAS_H, nodes: nodes };
}

// ---------------------------------------------------------------- 展示 ----

function agoText(sec) {
  if (sec === null) return "—";
  if (sec < 60) return "刚刚";
  if (sec < 3600) return Math.round(sec / 60) + " 分钟前";
  return Math.round(sec / 3600) + " 小时前";
}

function emptyMetrics() {
  return METRIC_LABELS.map((label) => ({ label: label, value: "—" }));
}

function unconfiguredResult(model, nowSec) {
  model.broken = true;
  return {
    status: {
      state: "offline",
      label: "待授权 DeepSeek API Key",
      note: clampText(
        "还没拿到余额：设置 → 插件 → 已安装 → DeepSeek余额 → 授权，填入 API Key（只存进 Windows 凭据管理器）。",
        300
      ),
      metrics: emptyMetrics(),
      items: []
    },
    pinned: { text: "🐳", value: "待授权", icon: "coin" },
    quota: null,
    storage: dumpModel(model, nowSec)
  };
}

function failedResult(model, bal, nowSec) {
  model.broken = true;
  const last = model.samples.length ? model.samples[model.samples.length - 1] : null;
  const lastText = last
    ? "上次观测 " + money(model.currency, last[1]) + "（" + fmtDayHM(last[0]) + "）。"
    : "还没有成功观测过余额。";
  return {
    status: {
      state: "error",
      label: "取数失败 · 余额未知",
      note: clampText("取数失败：" + reasonText(bal.reason, bal.kind) + "。" + lastText + "恢复后重建基准，断档不计入降幅。", 300),
      metrics: emptyMetrics(),
      items: []
    },
    pinned: { text: "🐳", value: "取数失败", icon: "coin" },
    quota: null,
    storage: dumpModel(model, nowSec)
  };
}

function buildStatus(model, currency, total, nowSec, lowLimit) {
  const todayKey = dayKeyOf(nowSec);
  const today = sumDays(model.days, model.obs, nowSec, todayKey);
  const week = sumDays(model.days, model.obs, nowSec, weekStartKeyOf(nowSec));
  const month = sumDays(model.days, model.obs, nowSec, todayKey.slice(0, 7) + "-01");
  const lastDrop = model.lastDrop;
  const status = {
    state: "running",
    label: clampText("余额 " + money(currency, total), 40),
    metrics: [
      { label: METRIC_LABELS[0], value: windowText(month, currency) },
      { label: METRIC_LABELS[1], value: windowText(week, currency) },
      { label: METRIC_LABELS[2], value: windowText(today, currency) },
      { label: METRIC_LABELS[3], value: lastDrop ? agoText(nowSec - lastDrop.t) : "—" }
    ],
    items: [],
    note: NOTE_TEXT,
    observed_at: nowSec
  };
  const lowHit = currency === "CNY" && lowLimit !== null && lowLimit > 0 && total < lowLimit;
  if (lowHit) {
    status.alert = clampText("余额 " + money(currency, total) + " 低于提醒线 " + money(currency, lowLimit), 120);
  }
  return { status: status, today: today, lowHit: lowHit };
}

function okResult(input, settings, model, bal, nowSec) {
  const currency = bal.currency;
  const lowLimit = num(settings[LOW_KEY]);
  const built = buildStatus(model, currency, bal.total, nowSec, lowLimit);
  const showToday = String(settings.sessions) !== "false";
  const todayKey = dayKeyOf(nowSec);
  const notice =
    built.lowHit && model.lowNoticeDay !== todayKey
      ? {
          id: "low-" + todayKey,
          title: "DeepSeek 余额偏低",
          body: "余额 " + money(currency, bal.total) + "，低于提醒线 " + money(currency, lowLimit) + "。"
        }
      : null;
  return {
    status: built.status,
    canvas: buildCanvas(model, currency, nowSec),
    pinned: pinnedOf(input, currency, bal.total, built.today, showToday),
    quota: {
      windows: [{ label: "余额", remaining: bal.total, unit: currencyUnit(currency) }]
    },
    notice: notice || undefined,
    storage: {
      currency: currency,
      samples: model.samples,
      days: model.days,
      obs: model.obs,
      lastDrop: model.lastDrop ? [model.lastDrop.t, model.lastDrop.amt] : null,
      broken: false,
      lowNoticeDay: notice ? todayKey : model.lowNoticeDay,
      lastAt: nowSec
    }
  };
}

function render(input) {
  const settings = input.settings || {};
  const nowSec = toSec(input.now);
  const model = readModel(input.storage);
  const bal = readBalance(input);
  if (!bal.ok) {
    if (bal.kind === "unconfigured") return unconfiguredResult(model, nowSec);
    return failedResult(model, bal, nowSec);
  }
  if (model.currency !== null && model.currency !== bal.currency) resetModel(model, bal.currency);
  if (model.currency === null) model.currency = bal.currency;
  const outcome = observe(model, nowSec, bal.total);
  model.broken = outcome.broken;
  model.lastDrop = outcome.lastDrop;
  model.samples = compactSamples(model.samples, nowSec);
  pruneDays(model.days, model.obs, nowSec);
  return okResult(input, settings, model, bal, nowSec);
}

// 岛上的常驻小画布：官方 DeepSeek logo（包内 SVG）+ 余额 | 今日降幅（「降」字前缀）。
const LOGO_FILE = "deepseek.svg";

function pinnedOf(input, currency, total, today, showToday) {
  const balText = money(currency, total);
  const dayText = today.covered ? "降 " + today.total.toFixed(2) : "";
  const withDay = showToday && dayText !== "";
  if (!num(input.pinned_canvas_max_height)) {
    return { text: "🐳", value: clampText(withDay ? balText + " · " + dayText : balText, 24), icon: "coin" };
  }
  const nodes = [
    { image: LOGO_FILE, rect: [1, 2.5, 17, 17], fit: "contain" },
    { id: "bal", text: balText, at: [64, 15.6], size: 11.5, weight: 650, align: "right", max_width: 42 }
  ];
  if (withDay) {
    nodes.push({ line: [67.5, 6.8, 67.5, 15.4], stroke: "$dim", width: 1 });
    nodes.push({ id: "day", text: dayText, at: [71, 15.3], size: 10.5, fill: "$muted", max_width: 42 });
  }
  return {
    canvas: {
      width: withDay ? 116 : 66,
      fit_width: true,
      nodes: nodes
    }
  };
}

function refresh(input) {
  return render(input);
}

function action(input) {
  return render(input);
}
