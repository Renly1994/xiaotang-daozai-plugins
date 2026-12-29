// DeepSeek 费用 · 岛仔独立状态页插件（api 1，runtime js）
//
// 只依赖岛仔自身：https 源取官方余额 → storage 存采样点 → refresh 时聚合。
// 没有外部进程、没有本地服务、没有回环端口。
//
// 口径（必须让用户看得见）：
//   1. 费用 = 相邻两次余额之差。余额只有两位小数，所以最小可分辨 0.01 元；
//      低于一分钱的消耗不会立刻体现，会累到下一次余额变化里。
//   2. 余额上升（充值、赠送到账）不算负消耗，只重置基线。
//   3. 只统计调用同一个 API Key 的消耗，分不出是哪个客户端花的。
//
// 每 60 秒（refreshSeconds）取一次余额，写进 storage；展示时再按窗口聚合。
// 会话维度已移除：接口不返回 session，按静默阈值切出来的只能是猜测。

const SAMPLE_KEEP_SEC = 48 * 3600;
const FINE_AGE_SEC = 2 * 3600;
const FINE_BUCKET_SEC = 60;
const COARSE_BUCKET_SEC = 300;
const LOW_KEY = "low";
// 按天累计保留多少天，够覆盖本月 + 上月多一点即可。
const DAY_KEEP = 400;

function num(value) {
  const n = Number(value);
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

function dayStartSec(sec) {
  const bj = sec + 8 * 3600;
  return Math.floor(bj / 86400) * 86400 - 8 * 3600;
}

function money(value) {
  const n = num(value);
  if (n === null) return "—";
  return "¥" + n.toFixed(2);
}

// 余额本身只有两位小数，所有金额按分取整，避免 0.04999999999999 这类噪声进图表。
function round2(value) {
  return Math.round((num(value) || 0) * 100) / 100;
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

function readBalance(input) {
  const source = pickSource(input);
  if (!source) return { error: "missing" };
  if (source.status !== "ready" || typeof source.text !== "string") {
    return { error: source.status === "error" ? "error" : "missing" };
  }
  let data;
  try {
    data = JSON.parse(source.text);
  } catch {
    return { error: "bad-json" };
  }
  const infos = data && Array.isArray(data.balance_infos) ? data.balance_infos : [];
  let row = null;
  for (const item of infos) {
    if (item && item.currency === "CNY") row = item;
  }
  if (!row && infos.length) row = infos[0];
  const total = row ? num(row.total_balance) : null;
  if (total === null) return { error: "no-balance" };
  const granted = row ? num(row.granted_balance) : null;
  return { total, granted, available: data.is_available !== false };
}

// ---------------------------------------------------------------- 采样 ----

function readSamples(storage) {
  const list = storage && Array.isArray(storage.samples) ? storage.samples : [];
  const out = [];
  for (const item of list) {
    if (!Array.isArray(item) || item.length < 2) continue;
    const t = num(item[0]);
    const v = num(item[1]);
    if (t === null || v === null) continue;
    out.push([t, v]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

// 同一秒内重复刷新只更新最后一个点，避免把曲线打成锯齿。
function pushSample(list, sec, value) {
  const last = list[list.length - 1];
  if (last && Math.abs(sec - last[0]) < 1) {
    last[1] = value;
    return;
  }
  if (last && sec < last[0]) return;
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

// 窗口花费 = 窗口内所有下降事件之和。用求和而不是首尾差值，
// 是因为中途充值会让首尾差值变小甚至变负，求和不受影响。
function sumEvents(events, fromSec, toSec) {
  let total = 0;
  for (const event of events) {
    if (event.t > fromSec && event.t <= toSec) total += event.amt;
  }
  return total;
}

// ------------------------------------------------------------ 按天累计 ----
// 采样只留 48 小时，覆盖不了「本周 / 本月」，所以每次刷新顺手把本次扣费记到
// 北京时间的日期桶里：{ "2026-12-23": 1.15 }。之后本周、本月都靠这张表求和。

function dayKeyOf(sec) {
  return new Date(sec * 1000 + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

// 周一为一周起点（北京时间）。
function weekStartKeyOf(sec) {
  const bjDay = Math.floor((sec + 8 * 3600) / 86400);
  const dow = (bjDay + 4) % 7; // 1970-01-01 是周四
  const offset = (dow + 6) % 7;
  return dayKeyOf(dayStartSec(sec) - offset * 86400);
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

function addDay(days, key, amount) {
  if (!(amount > 0.004)) return;
  days[key] = round2((days[key] || 0) + amount);
}

// 按日期前缀求和：本周传周一日期，本月传 "YYYY-MM"。
function sumSince(days, fromKey) {
  let total = 0;
  for (const key of Object.keys(days)) {
    if (key >= fromKey) total += days[key];
  }
  return round2(total);
}

function sumMonth(days, monthPrefix) {
  let total = 0;
  for (const key of Object.keys(days)) {
    if (key.slice(0, 7) === monthPrefix) total += days[key];
  }
  return round2(total);
}

function pruneDays(days, nowSec) {
  const cutoff = dayKeyOf(nowSec - (DAY_KEEP - 1) * 86400);
  for (const key of Object.keys(days)) {
    if (key < cutoff) delete days[key];
  }
  return days;
}

// 只有余额下降才算一次扣费；上升（充值/赠送）跳过，不产生负数。
function spendEvents(list) {
  const events = [];
  for (let i = 1; i < list.length; i++) {
    const delta = list[i - 1][1] - list[i][1];
    if (delta > 0.004) events.push({ t: list[i][0], amt: delta });
  }
  return events;
}

// ---------------------------------------------------------------- 图表 ----
// 状态页图表走 status.canvas（内置 chart 组件高度写死，撑不开）。
// 画布逻辑宽 387、高 130，宿主按 0.8863 缩放到 343 × 115.2。
// 注意：画布比卡片本身宽 4 px（画布从 x=38 起、卡片从 x=42 起），
// 所以内容只用 x ∈ [6, 381]，避免画到卡片外面。
const CHART_DAYS = 15;
const CANVAS_H = 130;
// 画布逻辑宽 387，但卡片只覆盖其中 x ∈ [4.5, 382.6]；
// 再留 8 逻辑像素视觉留白，所以绘图与两端文字都收在 [13, 374] 内。
const PLOT_L = 13.0;
const PLOT_R = 374.0;
const PLOT_TOP = 30.0;
const PLOT_BASE = 106.0;

// 最近 CHART_DAYS 天的每日花费，缺的日期补 0，按时间正序（最早 → 今天）。
function daySeries(days, nowSec) {
  const todayStart = dayStartSec(nowSec);
  const rows = [];
  for (let i = CHART_DAYS - 1; i >= 0; i--) {
    const key = dayKeyOf(todayStart - i * 86400);
    rows.push({ key: key, value: round2(days[key] || 0) });
  }
  return rows;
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

function buildCanvas(days, nowSec, total) {
  const rows = daySeries(days, nowSec);
  let peak = 0.01;
  for (const row of rows) {
    if (row.value > peak) peak = row.value;
  }
  const step = (PLOT_R - PLOT_L) / (CHART_DAYS - 1);
  const points = rows.map((row, index) => [
    Math.round((PLOT_L + index * step) * 10) / 10,
    Math.round((PLOT_BASE - (row.value / peak) * (PLOT_BASE - PLOT_TOP)) * 10) / 10
  ]);

  const nodes = [
    { text: "近 " + CHART_DAYS + " 天 · 元 / 天", at: [PLOT_L, 14], size: 9.5, fill: "$muted" },
    {
      text: "余额 " + money(total),
      at: [PLOT_R, 14.5],
      size: 11,
      weight: 600,
      align: "right",
      fill: "$text",
      max_width: 140
    }
  ];
  for (const y of [PLOT_TOP, 55, 80]) {
    nodes.push({ line: [PLOT_L, y, PLOT_R, y], stroke: "$track", width: 1, dash: [3, 4] });
  }
  nodes.push({ line: [PLOT_L, PLOT_BASE, PLOT_R, PLOT_BASE], stroke: "$track", width: 1 });

  // 端点高亮：glow 只能写 true 或颜色，写 false 会被宿主判「画布发光需写 true 或颜色」，
  // 所以非端点干脆不写这个字段。
  const marks = points.map((point, index) => {
    const last = index === CHART_DAYS - 1;
    const mark = {
      circle: [point[0], point[1], last ? 3.2 : 1.7],
      fill: "$accent",
      opacity: last ? 1 : 0.8
    };
    if (last) mark.glow = true;
    return mark;
  });
  nodes.push({
    clip: [PLOT_L - 5, PLOT_TOP - 4, PLOT_R - PLOT_L + 10, PLOT_BASE - PLOT_TOP + 8],
    group: [
      {
        points: points,
        area: PLOT_BASE,
        fill: {
          linear: [[0, PLOT_TOP], [0, PLOT_BASE]],
          stops: [[0, "#1B4DD866"], [1, "#1B4DD800"]]
        },
        stroke: "$accent",
        width: 2,
        cap: "round"
      }
    ].concat(marks)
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

function offlineStatus() {
  return {
    state: "offline",
    label: "待授权 DeepSeek API Key",
    note: clampText(
      "还没拿到余额：设置 → 插件 → 已安装 → DeepSeek余额 → 授权，填入 API Key（只存进 Windows 凭据管理器）。",
      300
    ),
    metrics: [
      { label: "本月", value: "—" },
      { label: "本周", value: "—" },
      { label: "今日", value: "—" },
      { label: "上次扣费", value: "—" }
    ],
    items: []
  };
}

function render(input) {
  const settings = input.settings || {};
  const storage = input.storage || {};
  const nowSec = toSec(input.now);
  const showToday = String(settings.sessions) !== "false";
  const balance = readBalance(input);
  if (balance.error) {
    return {
      status: offlineStatus(),
      pinned: { text: "🐳", value: "待授权", icon: "coin" },
      storage
    };
  }

  const samples = readSamples(storage);
  const prevBalance = samples.length ? samples[samples.length - 1][1] : null;
  pushSample(samples, nowSec, balance.total);
  const list = compactSamples(samples, nowSec);
  const events = spendEvents(list);

  // 把本次新产生的扣费记到当天桶里；充值（余额上升）跳过。
  const days = readDays(storage);
  if (prevBalance !== null && prevBalance - balance.total > 0.004) {
    addDay(days, dayKeyOf(nowSec), prevBalance - balance.total);
  }
  pruneDays(days, nowSec);

  const todayKey = dayKeyOf(nowSec);
  const spent = {
    today: round2(days[todayKey] || 0),
    week: sumSince(days, weekStartKeyOf(nowSec)),
    month: sumMonth(days, todayKey.slice(0, 7))
  };

  const lastEvent = events.length ? events[events.length - 1] : null;
  const lastAge = lastEvent ? nowSec - lastEvent.t : null;

  // 不看「是否正在消耗」：没有活跃/静默阈值，状态点只区分有数据与未授权。
  const status = {
    state: "running",
    label: clampText("今日 " + money(spent.today), 40),
    metrics: [
      { label: "本月", value: money(spent.month) },
      { label: "本周", value: money(spent.week) },
      { label: "今日", value: money(spent.today) },
      { label: "上次扣费", value: agoText(lastAge) }
    ],
    items: [],
    observed_at: nowSec
  };

  const low = num(settings[LOW_KEY]) || 0;
  let notice = null;
  if (low > 0 && balance.total < low && storage.lowNoticeDay !== todayKey) {
    notice = {
      id: "low-" + todayKey,
      title: "DeepSeek 余额偏低",
      body: "余额 " + money(balance.total) + "，低于提醒线 " + money(low) + "。"
    };
  }

  const quota = {
    windows: [
      { label: "余额", remaining: balance.total, unit: "元" },
      { label: "今日", used: spent.today, unit: "元" },
      { label: "本周", used: spent.week, unit: "元" },
      { label: "本月", used: spent.month, unit: "元" }
    ]
  };

  return {
    status,
    canvas: buildCanvas(days, nowSec, balance.total),
    pinned: pinnedOf(input, balance.total, spent.today, showToday),
    quota,
    notice: notice || undefined,
    storage: {
      samples: list,
      days,
      lastAt: nowSec,
      lowNoticeDay: notice ? todayKey : storage.lowNoticeDay
    }
  };
}

// 岛上的常驻小画布：官方 DeepSeek logo（包内 SVG）+ 余额 | 今日。
// 画布图片走包内相对路径；声明了 status.canvas 的插件，--plugin-pack 会把 PNG/SVG 一起打进包
// （未声明画布能力的插件才只打插件清单、JS 入口、封面三件套）。
// 余额右对齐到固定列、中间一条细竖线分开，今日带「今」前缀，避免两个数字贴在一起。
const LOGO_FILE = "deepseek.svg";

function pinnedOf(input, total, todaySpent, showToday) {
  const balText = (num(total) || 0).toFixed(2);
  if (!num(input.pinned_canvas_max_height)) {
    return {
      text: "🐳",
      value: clampText(showToday ? balText + " · 今 " + todaySpent.toFixed(2) : balText, 24),
      icon: "coin"
    };
  }
  const nodes = [
    { image: LOGO_FILE, rect: [1, 2.5, 17, 17], fit: "contain" },
    { id: "bal", text: balText, at: [64, 15.6], size: 11.5, weight: 650, align: "right", max_width: 42 }
  ];
  if (showToday) {
    nodes.push({ line: [67.5, 6.8, 67.5, 15.4], stroke: "$dim", width: 1 });
    nodes.push({ id: "day", text: "今 " + todaySpent.toFixed(2), at: [71, 15.3], size: 10.5, fill: "$muted", max_width: 42 });
  }
  return {
    canvas: {
      width: showToday ? 116 : 66,
      fit_width: true,
      nodes
    }
  };
}

function refresh(input) {
  return render(input);
}

function action(input) {
  return render(input);
}


