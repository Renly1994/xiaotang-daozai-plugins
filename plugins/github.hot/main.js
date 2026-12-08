// GitHub 热榜 · 岛仔插件（api: 1 / runtime: js / owner: status）
// 三路只读来源都由宿主授权取数，插件不自己发请求：
//   top   —— 全站总榜（stars:>30000，按 star 降序，前 15）
//   day   —— 今日榜（created:>={time.dayStartIso}，宿主按当天 00:00 UTC 展开）
//   month —— 本月新建（created:>={time.monthStartIso}，宿主按当月 1 日 00:00 UTC 展开，取前 40 条）
// 宿主只有「当天 / 当月 / 此刻」三种时间占位符，没有「一周起点」，也不支持日期算术，
// 所以「近 7 天」由本月这批新仓在本地按 created_at 过滤出来，滚动窗口跟着每次刷新走。
// 每次调用从头运行，需要留住的数据写进返回的 storage；取数失败时回退到上一次的缓存。

const W = 387;
const CACHE_VERSION = 4;
const ACCENT = "#2DA44E";
const RED = "#E05B4F";
const WEEK_MS = 7 * 86400000;

// ── 画布尺寸（4 的倍数，左右留白 12）：7 行时总高 330，在宿主 360 上限内 ──
// 宿主已经在页面顶部画了「GitHub 热榜」大标题，画布不再重复，直接从榜单切换开始排
const GUTTER = 12;
const TAB_Y = 8;
const TAB_H = 18;
const LIST_TOP = 38;
const ROW = 38;
const MAX_ROWS = 7;
const MIN_ROWS = 3;
const FOOT_GAP = 4;

const T_NAME = 12;
const T_META = 10;
const T_RANK = 11;

// 四个榜单：总榜、今日、近 7 天、本月。前三个窗口都能从三条来源推出来，
// 时间窗口写在来源地址里由宿主展开，插件本身不拼日期，过了零点、跨月都自动跟着走
const RANKS = [
  { key: "top", tab: "tab-top", label: "总榜", title: "GitHub 总榜", foot: "点任意一行在浏览器打开仓库" },
  { key: "day", tab: "tab-day", label: "今日", title: "GitHub 今日榜", foot: "今天新建的仓库，按 star 排序" },
  { key: "week", tab: "tab-week", label: "近7天", title: "GitHub 近 7 天榜", foot: "近 7 天新建的仓库，按 star 排序" },
  { key: "month", tab: "tab-month", label: "本月", title: "GitHub 本月榜", foot: "本月新建的仓库，按 star 排序" }
];

// 1.0.1 有「新星榜」（2026 年新建的高星仓库，rank=fresh），新版没有这条路了。
// 但设置值必须继续认，否则宿主校验已存设置时会判成「设置被改动」而拒绝原地升级。
// 语义上最接近的是本月榜，所以渲染、常驻位、缓存都按月榜走，界面上不再单独暴露 fresh 之外的旧路。
const LEGACY_RANK = { fresh: "month" };

function rankMeta(key) {
  for (let i = 0; i < RANKS.length; i++) {
    if (RANKS[i].key === key) return RANKS[i];
  }
  return RANKS[0];
}

function validRank(key) {
  const k = LEGACY_RANK[key] || key;
  for (let i = 0; i < RANKS.length; i++) {
    if (RANKS[i].key === k) return k;
  }
  return "top";
}
const SOURCE_LABEL = "api.github.com";
// QuickJS 里 Date 拿不到本机时区，靠宿主给的 input.tz 补；再不行按东八区算
const FALLBACK_TZ_MIN = 480;

function oneLine(v) {
  return String(v === undefined || v === null ? "" : v)
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// 按字符数截断（中文按字算），连省略号一起算进上限
function clip(v, n) {
  const chars = [...oneLine(v)];
  if (chars.length <= n) return chars.join("");
  return chars.slice(0, Math.max(1, n - 1)).join("") + "…";
}

function fmtNum(v) {
  const n = Math.max(0, Number(v) || 0);
  if (n >= 100000000) return Math.round(n / 1000000) / 100 + "亿";
  if (n >= 10000) {
    const w = n / 10000;
    return (w >= 100 ? Math.round(w) : Math.round(w * 10) / 10) + "万";
  }
  return String(n);
}

// QuickJS 的 Date 默认按 UTC 走，直接 getHours() 会差出时区；统一用宿主给的偏移量手算
function tzOffset(inputTz) {
  const v = inputTz && Number(inputTz.offset_minutes);
  if (isFinite(v) && (v !== 0 || (inputTz && inputTz.name))) return v;
  const local = -new Date().getTimezoneOffset();
  return isFinite(local) && local !== 0 ? local : FALLBACK_TZ_MIN;
}

function hhmm(ms, offMin) {
  const t = Number(ms);
  if (!t) return "";
  const d = new Date(t + (Number(offMin) || 0) * 60000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
}

function msOf(v) {
  const t = Date.parse(String(v || ""));
  return isFinite(t) ? t : 0;
}

// ── 画布图元小工具 ──
function text(value, x, y, size, options) {
  return Object.assign({ text: String(value), at: [x, y], size: size }, options || {});
}
function rect(x, y, w, h, r, fill, options) {
  return Object.assign({ rect: [x, y, w, h], r: r, fill: fill }, options || {});
}
function line(x1, y1, x2, y2, width, color) {
  return { line: [x1, y1, x2, y2], width: width, stroke: color, fill: color };
}

// ── 数据解析：只认 https://github.com/<owner>/<repo>，其余链接一律自己拼 ──
function repoUrl(raw, full) {
  const s = String(raw || "");
  if (/^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/?$/.test(s)) return s;
  return "https://github.com/" + full;
}

function normalize(list, cap) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i] || {};
    const full = oneLine(it.full_name || "");
    if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(full)) continue;
    out.push({
      full: full,
      name: full.split("/")[1],
      stars: Math.max(0, Number(it.stargazers_count) || 0),
      lang: clip(oneLine(it.language || ""), 10),
      desc: clip(oneLine(it.description || ""), 30),
      url: repoUrl(it.html_url, full),
      // 近 7 天榜要按创建时间再筛一次，这条得留着
      created: msOf(it.created_at || it.createdAt)
    });
  }
  out.sort(function (a, b) { return b.stars - a.stars; });
  return out.slice(0, cap || 12);
}

function readSource(src, cap) {
  if (!src || typeof src !== "object") return { items: [], error: "unconfigured", ok: false };
  if (src.status === "unconfigured") return { items: [], error: "unconfigured", ok: false };
  const body = typeof src.text === "string" ? src.text : "";
  if (src.status === "ready" && body.trim()) {
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch (e) {
      return { items: [], error: "接口返回的内容不是 JSON，可能被网络劫持或代理改写", ok: false };
    }
    const raw = parsed && parsed.items ? parsed.items : (Array.isArray(parsed) ? parsed : null);
    if (!raw) {
      const msg = oneLine(parsed && parsed.message);
      return { items: [], error: msg ? clip("接口返回：" + msg, 60) : "接口返回格式不对", ok: false };
    }
    const items = normalize(raw, cap);
    return { items: items, error: items.length ? "" : "接口没有返回可用的仓库", ok: true };
  }
  const msg = oneLine(src.message);
  return { items: [], error: msg ? clip("接口返回：" + msg, 60) : "数据源暂不可用，宿主会自动重试", ok: false };
}

// 近 7 天：从本月这批新仓里，留下创建时间在最近 7 天内的，再按 star 排序
function weekOf(items, refMs) {
  const ref = Number(refMs) || 0;
  if (!ref) return items.slice(0, 12);
  const cut = ref - WEEK_MS;
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const t = Number(items[i].created) || 0;
    if (t && t >= cut && t <= ref + WEEK_MS) out.push(items[i]);
  }
  out.sort(function (a, b) { return (Number(b.stars) || 0) - (Number(a.stars) || 0); });
  return out.slice(0, 12);
}

// 本月 1 日 00:00 UTC。月初的头 7 天里，「本月」池本身就在 7 天窗口内，候选范围是完整的；
// 过了这几天，候选只覆盖「本月 star 前 40」，界面上必须说清楚这是本月候选里的近 7 天
function monthStartMs(ms) {
  const d = new Date(Number(ms) || 0);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

function cacheOf(v) {
  if (!v || typeof v !== "object" || !Array.isArray(v.items)) return null;
  const items = v.items.filter(function (it) {
    return it && typeof it === "object" && typeof it.full === "string" && typeof it.url === "string";
  });
  if (!items.length) return null;
  // 缓存可能是旧版写进去的乱序数据，读回来先按 star 重排，别让第 1 名和数字打架
  items.sort(function (a, b) { return (Number(b.stars) || 0) - (Number(a.stars) || 0); });
  return { at: Math.max(0, Number(v.at) || 0), items: items };
}

// ── 画布：榜单切换 + 列表 + 底注（页面标题由宿主画，这里不重复） ──
function buildCanvas(state) {
  const nodes = [];
  const rows = state.items.slice(0, state.count);
  const footY = LIST_TOP + state.count * ROW + FOOT_GAP;

  const tabs = RANKS;
  let tx = GUTTER;
  for (let i = 0; i < tabs.length; i++) {
    const t = tabs[i];
    const on = state.rank === t.key;
    const tabW = 48;
    nodes.push(rect(tx, TAB_Y, tabW, TAB_H, 6, on ? ACCENT : "$track",
      { hover: { fill: on ? ACCENT : "$card" }, hit: { action: t.tab } }));
    nodes.push(text(t.label, tx + tabW / 2, TAB_Y + 13, T_META,
      { align: "center", weight: on ? 700 : 500, fill: on ? "#FFFFFF" : "$muted" }));
    tx += tabW + 6;
  }
  nodes.push(text(state.at ? "更新 " + hhmm(state.at, state.tzOff) : "尚未取到", W - GUTTER, TAB_Y + 13, T_META,
    { align: "right", fill: "$muted" }));
  nodes.push(line(GUTTER, LIST_TOP - 6, W - GUTTER, LIST_TOP - 6, 1, "$track"));

  if (!rows.length) {
    const msg = state.error === "unconfigured"
      ? "请授权 " + SOURCE_LABEL + " 数据源"
      : (state.error ? clip(state.error, 26) : "暂无数据");
    nodes.push(text(msg, W / 2, LIST_TOP + 46, T_NAME,
      { align: "center", fill: state.error === "unconfigured" ? "$muted" : RED, max_width: W - GUTTER * 2 }));
  }

  for (let i = 0; i < rows.length; i++) {
    const it = rows[i];
    const y = LIST_TOP + i * ROW;
    // 先铺热区再写字：hover 的底色是后画的半透明块，压住文字会发灰
    nodes.push(rect(4, y, W - 8, ROW - 4, 8, "#00000000",
      { hover: { fill: "$card" }, hit: { open: it.url } }));
    nodes.push(text(String(i + 1), GUTTER + 1, y + 17, T_RANK,
      { weight: 700, fill: i === 0 ? ACCENT : "$dim", align: "center", max_width: 14 }));
    nodes.push(text(clip(it.full, 30), 32, y + 17, T_NAME,
      { weight: 600, fill: "$text", max_width: 214 }));
    nodes.push(text("★ " + fmtNum(it.stars), W - GUTTER, y + 17, T_META,
      { align: "right", fill: "$muted", max_width: 72 }));
    const meta = (it.lang ? it.lang + " · " : "") + (it.desc || "暂无简介");
    nodes.push(text(clip(meta, 34), 32, y + 31, T_META,
      { fill: "$muted", max_width: W - 32 - GUTTER - 76 }));
  }

  let foot = state.note ? clip(state.note, 30) : rankMeta(state.rank).foot;
  // 近 7 天榜在月中之后只覆盖「本月 star 前 40」，底注要写明候选范围，别让人以为是全站近 7 天
  if (!state.note && state.rank === "week" && !state.weekExact) {
    foot = "本月 star 前 40 里的近 7 天新仓";
  }
  nodes.push(text(foot, GUTTER, footY + 14, T_META,
    { fill: state.note && state.stale ? "#E8A15C" : "$muted", max_width: W - GUTTER * 2 }));

  return { height: footY + 22, nodes: nodes };
}

function refresh(input) {
  const settings = input.settings || {};
  const sources = input.sources || {};
  const storage = input.storage || {};
  let now = Number(input.now) || Date.now();
  if (now > 0 && now < 1e12) now = now * 1000;
  const actionId = input.action && input.action.id ? String(input.action.id) : "";
  const tzOff = tzOffset(input.tz);
  // 只有真正取到数据的这一轮才推进「更新时间」，切榜单、点条目都不算
  const advancing = !actionId || actionId === "refresh";

  // 设置改了就以设置为准；没改过才沿用用户上次点的榜单
  const settingRank = validRank(settings.rank);
  let rank = settingRank;
  if (storage.rankSetting === settingRank && validRank(storage.rank)) {
    rank = validRank(storage.rank);
  }
  for (let i = 0; i < RANKS.length; i++) {
    if (actionId === RANKS[i].tab) rank = RANKS[i].key;
  }

  const rawCount = Number(settings.count);
  const count = Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.round(isFinite(rawCount) && rawCount > 0 ? rawCount : MAX_ROWS)));

  const srcTop = readSource(sources.top, 12);
  const srcDay = readSource(sources.day, 12);
  const srcMonth = readSource(sources.month, 40);
  const weekItems = weekOf(srcMonth.items, now);
  const weekExact = now ? monthStartMs(now) >= now - WEEK_MS : true;

  const live = {
    top: { items: srcTop.items, error: srcTop.error, ok: srcTop.ok },
    day: { items: srcDay.items, error: srcDay.error, ok: srcDay.ok },
    month: { items: srcMonth.items, error: srcMonth.error, ok: srcMonth.ok },
    week: {
      items: weekItems,
      error: weekItems.length ? "" : (srcMonth.ok ? "本月候选（star 前 40）里没有近 7 天的新仓" : srcMonth.error),
      ok: srcMonth.ok
    }
  };

  // 缓存：top / day / month 各存一份原始来源；week 不单独存，读缓存时按月缓存那一刻重算
  const oldTop = cacheOf(storage.top);
  const oldDay = cacheOf(storage.day);
  const oldMonth = cacheOf(storage.month);
  const cached = {
    top: oldTop,
    day: oldDay,
    month: oldMonth,
    week: oldMonth ? { at: oldMonth.at, items: weekOf(oldMonth.items, oldMonth.at || now) } : null
  };

  const cur = live[rank] || { items: [], error: "", ok: false };
  const oldCache = cached[rank];

  let items = cur.items;
  let at = 0;
  let error = cur.error;
  let stale = false;

  if (items.length) {
    at = advancing ? now : (oldCache ? oldCache.at : now);
  } else if (oldCache && !cur.ok && error !== "unconfigured") {
    // 只有这一路真的取数失败才回退缓存；取到但结果为空是正常的，别拿旧数据冒充
    items = oldCache.items;
    at = oldCache.at;
    stale = true;
    error = "";
  }

  function bucketOf(key) {
    const liveOne = live[key];
    if (liveOne.ok && liveOne.items.length) {
      return { at: advancing ? now : (cached[key] ? cached[key].at : now), items: liveOne.items };
    }
    if (cached[key]) return cached[key];
    return { at: 0, items: [] };
  }

  // 没授权时用 idle：那是「还没配」，不是「连不上」；
  // 来源健康、只是这一格暂时没内容（比如近 7 天确实没有新仓）算 succeeded，别误报成 offline
  let stateName = "succeeded";
  if (!items.length) {
    stateName = error === "unconfigured" ? "idle" : (cur.ok ? "succeeded" : "offline");
  }

  let note = "";
  if (error === "unconfigured") {
    note = "在「设置 → 插件 → 已安装 → 授权数据源」里授权 " + SOURCE_LABEL;
  } else if (stale) {
    note = "数据源这次没取到，显示 " + (at ? hhmm(at, tzOff) : "上次") + " 的缓存";
  } else if (error) {
    note = error;
  }

  const first = items[0];
  let summary;
  if (stale) summary = "缓存：" + (first ? first.full : "暂无数据");
  else if (first) summary = "#1 " + first.full + " ★" + fmtNum(first.stars);
  else summary = error === "unconfigured" ? "待授权数据源" : (error ? clip(error, 30) : "暂无数据");

  const label = rank === "week" && !weekExact ? "GitHub 近 7 天榜（本月候选）" : rankMeta(rank).title;
  const showPin = String(settings.pin_first === undefined ? "true" : settings.pin_first) !== "false";

  return {
    status: {
      state: stateName,
      label: label,
      summary: clip(summary, 60),
      note: note ? clip(note, 300) : undefined
    },
    canvas: buildCanvas({
      rank: rank,
      count: count,
      items: items,
      at: at,
      error: error,
      note: note,
      stale: stale,
      weekExact: weekExact,
      tzOff: tzOff
    }),
    pinned: showPin && first ? { text: "GitHub 热榜", value: clip(first.name, 24) } : null,
    storage: {
      v: CACHE_VERSION,
      rank: rank,
      rankSetting: settingRank,
      top: bucketOf("top"),
      day: bucketOf("day"),
      month: bucketOf("month")
    }
  };
}

function action(input) {
  return refresh(input);
}