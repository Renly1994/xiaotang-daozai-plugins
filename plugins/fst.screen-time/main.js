// 屏幕使用时间 · 岛仔状态页插件
// 只读取用户授权的本机回环地址（采集器在 %LOCALAPPDATA%\DaozaiScreenTime\授权地址.txt 生成，
// 形如 http://127.0.0.1:18765/t/<访问令牌>/today），
// 由同目录附带的 DaozaiScreenTime 采集器统计前台应用时长。

const CAT_COLOR = {
  work: "#5B9DFF",
  code: "#8B7CF6",
  comm: "#2FBF8F",
  browser: "#F0A93B",
  design: "#E879B9",
  study: "#3FB8C4",
  ai: "#A78BFA",
  fun: "#F0676B",
  tool: "#94A3B8",
  life: "#F59E7A",
  other: "#CBD5E1",
};
const CAT_LABEL = {
  work: "工作", code: "开发", comm: "沟通", browser: "浏览",
  design: "设计", study: "学习", ai: "AI 助手", fun: "娱乐",
  tool: "工具", life: "生活", other: "其他",
};
const CAT_ORDER = ["work", "code", "comm", "browser", "design", "study", "ai", "fun", "tool", "life", "other"];
// 用户新增的自定义分类用稳定哈希从这组配色里取色，不依赖类别顺序，重启后颜色不变。
const CUSTOM_CAT_PALETTE = ["#F08A65", "#5EC8E5", "#B6D96A", "#D5A6F6", "#F59FC4", "#55D6BE", "#FBC26B", "#9FB3F7"];
const ACCENT = "#5B9DFF";
const WARN = "#F0676B";

const W = 387;
const RIGHT = 375;
const SW = 339;
const VIEW_IDS = ["today", "yesterday", "week", "month", "switches"];
const VIEW_TABS = [["today", "今日"], ["yesterday", "昨日"], ["week", "本周"], ["month", "本月"], ["switches", "切换"]];
// 采集器每 1 秒采样、每 15 秒落盘；快照超过 3 分钟视为过期，避免旧数据继续冒充“正在使用”或触发提醒。
const SNAP_MAX_AGE_MS = 3 * 60 * 1000;
const SNAP_MAX_FUTURE_MS = 5 * 60 * 1000;

function catColor(id) {
  const key = String(id == null ? "" : id);
  if (Object.prototype.hasOwnProperty.call(CAT_COLOR, key)) return CAT_COLOR[key];
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return CUSTOM_CAT_PALETTE[h % CUSTOM_CAT_PALETTE.length];
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

// 大号总时长：6 小时 32 分
function fmtLong(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return h + " 小时 " + pad2(m) + " 分";
  if (m > 0) return m + " 分钟";
  return sec > 0 ? sec + " 秒" : "0 分钟";
}

// 紧凑时长：1时12分 / 33分 / 45秒
function fmtShort(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return h + "时" + pad2(m) + "分";
  if (m > 0) return m + "分";
  return s + "秒";
}

function fmtPin(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return h + "h" + pad2(m) + "m";
  if (m > 0) return m + "m";
  return sec + "s";
}

function fmtHM(secOfDay) {
  const s = Math.max(0, Math.min(86399, Math.floor(secOfDay)));
  return pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor((s % 3600) / 60));
}

function fmtClockRange(seg) {
  return fmtHM(seg.start) + "–" + fmtHM(Math.min(86399, seg.start + Math.max(seg.dur, 1) - 1));
}

// 时间线悬停提示：应用名 + 时间段（宿主上限 40 字）
function timelineHint(seg) {
  const name = truncate(String(seg && seg.name ? seg.name : "未知应用"), 16);
  return name + " · " + fmtClockRange(seg);
}

// 本地时钟：优先用宿主传入的时区偏移（QuickJS 的 new Date 按 UTC 走）
function tzOffsetMinutes(input) {
  const m = input && input.tz && Number(input.tz.offset_minutes);
  return Number.isFinite(m) ? m : null;
}

function clockParts(ms, input) {
  const off = tzOffsetMinutes(input);
  if (off === null) {
    const d = new Date(ms);
    return { hour: d.getHours(), minute: d.getMinutes() };
  }
  const d = new Date(ms + off * 60000);
  return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

function localDateKey(ms, input) {
  const off = tzOffsetMinutes(input);
  if (off === null) {
    const d = new Date(ms);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  const d = new Date(ms + off * 60000);
  return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

function truncate(s, maxChars) {
  s = String(s == null ? "" : s);
  return s.length > maxChars ? s.slice(0, Math.max(1, maxChars - 1)) + "…" : s;
}

function clampGoal(settings) {
  let g = Number(settings && settings.goal_hours);
  if (!Number.isFinite(g)) g = 8;
  g = Math.min(16, Math.max(0, Math.round(g * 2) / 2));
  return g;
}

function clampInt(v, def, min, max) {
  let n = Number(v);
  if (!Number.isFinite(n)) n = def;
  n = Math.round(n);
  return Math.min(max, Math.max(min, n));
}

// ---------------- 应用图标（包内 icons/*.svg，未覆盖的回退为类别色首字块） ----------------

const APP_ICON = {
  jianyingpro: "jianying", capcut: "jianying", jianying: "jianying",
  weixin: "wechat", wechat: "wechat", wechatappex: "wechat",
  qq: "qq", tim: "qq",
  doubao: "doubao", "豆包": "doubao",
  explorer: "explorer",
  lightroom: "lightroom",
  code: "vscode", cursor: "cursor",
  chrome: "chrome", msedge: "msedge", edge: "msedge", firefox: "firefox",
  cloudmusic: "netease", "网易云音乐": "netease",
  qqmusic: "qqmusic",
  douyin: "douyin", "抖音": "douyin",
  bilibili: "bilibili", "哔哩哔哩": "bilibili",
  feishu: "feishu", lark: "feishu",
  dingtalk: "dingtalk", telegram: "telegram",
  "adobe photoshop": "photoshop", photoshop: "photoshop",
  "adobe premiere pro": "premiere", "premiere pro": "premiere", premierepro: "premiere",
  systemsettings: "settings", settings: "settings",
  windowsterminal: "terminal", powershell: "terminal", pwsh: "terminal", cmd: "terminal", wt: "terminal",
  steam: "steam", steamwebhelper: "steam",
  winword: "word", word: "word", excel: "excel", powerpnt: "ppt", ppt: "ppt",
};

// 回退：按显示名关键字匹配，注意先长后短（qq音乐 在 微信/QQ 之前）
const NAME_ICON = [
  ["剪映", "jianying"], ["capcut", "jianying"], ["微信", "wechat"],
  ["qq音乐", "qqmusic"], ["豆包", "doubao"], ["lightroom", "lightroom"],
  ["photoshop", "photoshop"], ["premiere", "premiere"],
  ["文件资源管理器", "explorer"], ["资源管理器", "explorer"],
  ["chrome", "chrome"], ["edge", "msedge"], ["firefox", "firefox"],
  ["vs code", "vscode"], ["cursor", "cursor"], ["网易云", "netease"],
  ["抖音", "douyin"], ["哔哩", "bilibili"], ["bilibili", "bilibili"],
  ["飞书", "feishu"], ["钉钉", "dingtalk"], ["telegram", "telegram"],
  ["steam", "steam"], ["终端", "terminal"], ["powershell", "terminal"],
  ["命令提示符", "terminal"], ["设置", "settings"],
  ["word", "word"], ["excel", "excel"], ["powerpoint", "ppt"], ["演示", "ppt"],
];

function appIcon(id, name) {
  const k = String(id == null ? "" : id).trim().toLowerCase();
  if (APP_ICON[k]) return "icons/" + APP_ICON[k] + ".svg";
  const n = String(name == null ? "" : name).trim().toLowerCase();
  if (n === "qq" || n === "tim") return "icons/qq.svg";
  for (const pair of NAME_ICON) {
    if (n.indexOf(pair[0]) >= 0) return "icons/" + pair[1] + ".svg";
  }
  return null;
}

function initialChar(name) {
  const s = String(name == null ? "" : name).trim();
  if (!s) return "?";
  const ch = s.charAt(0);
  return /[a-z]/.test(ch) ? ch.toUpperCase() : ch;
}

// 以 (cx, cy) 为中心画一个 size×size 的应用图标；没有对应图标时画类别色圆角块 + 首字
function appGlyph(nodes, cx, cy, size, id, name, category, letterSize) {
  const icon = appIcon(id, name);
  const x = cx - size / 2, y = cy - size / 2;
  if (icon) {
    nodes.push({ image: icon, rect: [x, y, size, size], fit: "cover" });
    return;
  }
  nodes.push({ rect: [x, y, size, size], r: size * 0.3, fill: catColor(category) });
  const fs = letterSize || size * 0.56;
  nodes.push({
    text: initialChar(name), x: cx, y: cy + fs * 0.36, size: fs,
    fill: category === "other" ? "#1E293B" : "#FFFFFF", weight: 700, align: "center",
  });
}

function waiting(message) {
  const msg = message || "等待采集器";
  const mainNodes = [
    { circle: [17, 19, 4], fill: "#94A3B8", opacity: 0.6 },
    { text: "屏幕使用时间", at: [27, 23], size: 13, fill: "$text", weight: 600 },
    { text: msg, at: [14, 43], size: 11, fill: "$text", opacity: 0.6 },
  ];
  const pinNodes = [
    { text: "屏幕", at: [10, 15], size: 11, fill: "$muted", weight: 600 },
    { text: msg === "等待采集器" ? "未连接" : "离线", at: [139, 15], size: 12, fill: "$muted", align: "right", weight: 600 },
  ];
  return {
    status: { state: "succeeded", label: "屏幕使用时间", summary: msg },
    canvas: { height: 56, nodes: mainNodes },
    pinned: { canvas: { width: 149, nodes: pinNodes } },
  };
}

// ---------------- 解析采集器快照（兼容 version 1 / 2） ----------------

function normCats(arr, withHourly) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const c of arr) {
    if (!c || typeof c.id !== "string" || !Number.isFinite(c.seconds) || c.seconds <= 0) continue;
    const item = { id: c.id, label: typeof c.label === "string" ? c.label : c.id, seconds: c.seconds };
    if (withHourly) {
      const h = new Array(24).fill(0);
      if (Array.isArray(c.hourly)) {
        for (let i = 0; i < 24 && i < c.hourly.length; i++) if (Number.isFinite(c.hourly[i]) && c.hourly[i] > 0) h[i] = c.hourly[i];
      }
      item.hourly = h;
    }
    out.push(item);
  }
  return out;
}

function normApps(arr, top) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const a of arr) {
    if (!a || typeof a.name !== "string" || !Number.isFinite(a.seconds) || a.seconds <= 0) continue;
    out.push({
      id: String(a.id || a.name),
      name: a.name,
      category: typeof a.category === "string" ? a.category : "other",
      seconds: a.seconds,
      launches: Number.isFinite(a.launches) ? a.launches : 0,
    });
  }
  out.sort((x, y) => y.seconds - x.seconds);
  return top ? out.slice(0, top) : out;
}

function normTimeline(arr) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const s of arr) {
    if (!s || typeof s.name !== "string" || !Number.isFinite(s.start) || !Number.isFinite(s.dur) || s.dur <= 0) continue;
    const start = Math.max(0, Math.min(86399, Math.round(s.start)));
    const dur = Math.max(1, Math.min(86400 - start, Math.round(s.dur)));
    out.push({
      id: String(s.id || s.name),
      name: s.name,
      category: typeof s.category === "string" ? s.category : "other",
      start: start,
      dur: dur,
    });
  }
  out.sort((x, y) => x.start - y.start);
  return out;
}

function normDay(d) {
  d = d && typeof d === "object" ? d : {};
  const timeline = normTimeline(d.timeline);
  return {
    day: typeof d.day === "string" ? d.day : "",
    totalSeconds: Number.isFinite(d.totalSeconds) ? d.totalSeconds : 0,
    switches: Number.isFinite(d.switches) ? d.switches : 0,
    longestSessionSeconds: Number.isFinite(d.longestSessionSeconds) ? d.longestSessionSeconds : 0,
    first: typeof d.first === "string" ? d.first : "",
    last: typeof d.last === "string" ? d.last : "",
    categories: normCats(d.categories, true),
    apps: normApps(d.apps, 8),
    timeline: timeline,
    timelineTruncated: d.timelineTruncated === true,
    timelineTotal: Number.isFinite(d.timelineTotal) && d.timelineTotal >= 0 ? d.timelineTotal : timeline.length,
  };
}

function normPairs(arr, top) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const p of arr) {
    if (!p || !Number.isFinite(p.count) || p.count <= 0) continue;
    const aName = typeof p.aName === "string" && p.aName ? p.aName : String(p.a || "?");
    const bName = typeof p.bName === "string" && p.bName ? p.bName : String(p.b || "?");
    out.push({
      a: String(p.a || aName), aName: aName, aCat: typeof p.aCat === "string" ? p.aCat : "other",
      b: String(p.b || bName), bName: bName, bCat: typeof p.bCat === "string" ? p.bCat : "other",
      count: Math.round(p.count),
    });
  }
  out.sort((x, y) => y.count - x.count);
  return top ? out.slice(0, top) : out;
}

function normTransitions(arr, top) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const t of arr) {
    if (!t || !Number.isFinite(t.count) || t.count <= 0) continue;
    const fName = typeof t.fromName === "string" && t.fromName ? t.fromName : String(t.from || "?");
    const tName = typeof t.toName === "string" && t.toName ? t.toName : String(t.to || "?");
    out.push({
      from: String(t.from || fName), fromName: fName, fromCat: typeof t.fromCat === "string" ? t.fromCat : "other",
      to: String(t.to || tName), toName: tName, toCat: typeof t.toCat === "string" ? t.toCat : "other",
      count: Math.round(t.count),
    });
  }
  out.sort((x, y) => y.count - x.count);
  return top ? out.slice(0, top) : out;
}

function normUnknown(arr) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const u of arr) {
    if (!u || typeof u.id !== "string" || !u.id) continue;
    out.push({ id: u.id, name: typeof u.name === "string" && u.name ? u.name : u.id, seconds: Number.isFinite(u.seconds) ? Math.max(0, u.seconds) : 0 });
  }
  return out.slice(0, 8);
}

function normDaysList(arr) {
  const out = [];
  if (!Array.isArray(arr)) return out;
  for (const d of arr) {
    if (!d || typeof d.day !== "string") continue;
    out.push({
      day: d.day,
      label: typeof d.label === "string" ? d.label : "",
      seconds: Number.isFinite(d.seconds) ? Math.max(0, d.seconds) : 0,
    });
  }
  return out;
}

function isObj(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isNonNegNum(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

function isNonNegInt(v) {
  return isNonNegNum(v) && Math.floor(v) === v;
}

function isDayKey(v) {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function checkCatsArray(arr) {
  if (!Array.isArray(arr)) return null;
  let sum = 0;
  for (const c of arr) {
    if (!isObj(c) || typeof c.id !== "string" || !isNonNegNum(c.seconds)) return null;
    sum += c.seconds;
  }
  return sum;
}

function checkAppsArray(arr) {
  if (!Array.isArray(arr)) return null;
  let sum = 0;
  for (const a of arr) {
    if (!isObj(a) || typeof a.name !== "string" || !a.name || !isNonNegNum(a.seconds)) return null;
    sum += a.seconds;
  }
  return sum;
}

function checkTimelineArray(arr) {
  if (!Array.isArray(arr)) return null;
  let sum = 0;
  for (const s of arr) {
    if (!isObj(s) || typeof s.name !== "string" || !s.name) return null;
    if (typeof s.start !== "number" || typeof s.dur !== "number") return null;
    if (!Number.isFinite(s.start) || !Number.isFinite(s.dur) || s.start < 0 || s.start >= 86400) return null;
    if (s.dur <= 0 || s.start + s.dur > 86400) return null;
    sum += s.dur;
  }
  return sum;
}

function validDayBlock(d, withTimelineMeta) {
  if (!isObj(d) || !isDayKey(d.day)) return false;
  if (!isNonNegNum(d.totalSeconds) || !isNonNegNum(d.switches) || !isNonNegNum(d.longestSessionSeconds)) return false;
  if (typeof d.first !== "string" || typeof d.last !== "string") return false;
  const catSum = checkCatsArray(d.categories);
  const appSum = checkAppsArray(d.apps);
  const tlSum = checkTimelineArray(d.timeline);
  if (catSum === null || appSum === null || tlSum === null) return false;
  // 真实采集器里分类合计等于当日总时长，应用/时间线是累计时长的子集；不完整或自相矛盾的数据不能当真实零值。
  if (Math.abs(catSum - d.totalSeconds) > 1) return false;
  if (appSum > d.totalSeconds + 1 || tlSum > d.totalSeconds + 1) return false;
  if (d.totalSeconds > 0 && d.apps.length === 0) return false;
  if (withTimelineMeta) {
    if (typeof d.timelineTruncated !== "boolean" || !isNonNegInt(d.timelineTotal)) return false;
    if (d.timelineTruncated ? d.timelineTotal <= d.timeline.length : d.timelineTotal !== d.timeline.length) return false;
  } else if (d.timelineTruncated !== undefined || d.timelineTotal !== undefined) {
    if (typeof d.timelineTruncated !== "boolean" || !isNonNegInt(d.timelineTotal)) return false;
    if (d.timelineTruncated ? d.timelineTotal <= d.timeline.length : d.timelineTotal !== d.timeline.length) return false;
  }
  return true;
}

function validWeekBlock(w) {
  if (!isObj(w) || !isDayKey(w.monday)) return false;
  for (const k of ["totalSeconds", "avgSeconds", "prevTotalSeconds", "prevToDateSeconds"]) {
    if (!isNonNegNum(w[k])) return false;
  }
  if (!Array.isArray(w.days) || w.days.length !== 7) return false;
  let daySum = 0;
  for (const d of w.days) {
    if (!isObj(d) || !isDayKey(d.day) || typeof d.label !== "string" || !isNonNegNum(d.seconds)) return false;
    daySum += d.seconds;
  }
  const catSum = checkCatsArray(w.categories);
  const appSum = checkAppsArray(w.apps);
  if (catSum === null || appSum === null) return false;
  if (Math.abs(daySum - w.totalSeconds) > 1 || Math.abs(catSum - w.totalSeconds) > 1) return false;
  if (appSum > w.totalSeconds + 1) return false;
  return true;
}

function validMonthBlock(m) {
  if (!isObj(m) || typeof m.month !== "string" || !/^\d{4}-\d{2}$/.test(m.month)) return false;
  if (!isNonNegNum(m.totalSeconds) || !isNonNegNum(m.avgSeconds) || !isNonNegInt(m.activeDays)) return false;
  if (!Array.isArray(m.days) || m.days.length === 0) return false;
  let daySum = 0;
  for (const d of m.days) {
    if (!isObj(d) || !isDayKey(d.day) || typeof d.label !== "string" || !isNonNegNum(d.seconds)) return false;
    daySum += d.seconds;
  }
  const catSum = checkCatsArray(m.categories);
  const appSum = checkAppsArray(m.apps);
  if (catSum === null || appSum === null) return false;
  if (Math.abs(daySum - m.totalSeconds) > 1 || Math.abs(catSum - m.totalSeconds) > 1) return false;
  if (appSum > m.totalSeconds + 1) return false;
  return true;
}

// v2 是当前采集器的完整快照协议：必须带齐核心字段并通过基本一致性校验，避免缺字段、截断或虚构 current 被当作真实数据。
function validateV2(raw) {
  if (typeof raw.active !== "boolean") return false;
  for (const k of ["totalSeconds", "switches", "longestSessionSeconds", "yesterdaySeconds", "yesterdayToDateSeconds"]) {
    if (!isNonNegNum(raw[k])) return false;
  }
  for (const k of ["categories", "apps", "timeline", "pairs", "transitions", "unknown"]) {
    if (!Array.isArray(raw[k])) return false;
  }
  if (typeof raw.timelineTruncated !== "boolean" || !isNonNegInt(raw.timelineTotal)) return false;
  if (!validDayBlock(raw, true)) return false;
  if (!validDayBlock(raw.yesterday, false)) return false;
  if (Math.abs(raw.yesterdaySeconds - raw.yesterday.totalSeconds) > 1) return false;
  if (raw.yesterdayToDateSeconds > raw.yesterdaySeconds + 1) return false;
  if (!validWeekBlock(raw.week) || !validMonthBlock(raw.month)) return false;

  if (raw.active) {
    const c = raw.current;
    if (!isObj(c)) return false;
    if (typeof c.id !== "string" || !c.id || typeof c.name !== "string" || !c.name || typeof c.category !== "string") return false;
    if (!isNonNegNum(c.seconds) || c.seconds < 1 || !Number.isFinite(c.since) || c.since <= 0) return false;
    if (raw.totalSeconds <= 0) return false;
  } else if (raw.current !== undefined && raw.current !== null) {
    return false;
  }
  return true;
}

// 解析并校验采集器快照（兼容 version 1 / 2）。
// 返回值区分：合法快照（含合法空日）、无效数据、过期/时间异常数据；不再用 Date.now() 伪造 generatedAt。
function parseSnap(src, nowMs) {
  let raw = null;
  if (src.kind === "json") raw = src.data;
  else if (typeof src.text === "string" && src.text.length > 0) {
    try { raw = JSON.parse(src.text); } catch (e) { return { ok: false, reason: "invalid" }; }
  }
  if (!isObj(raw)) return { ok: false, reason: "invalid" };

  const version = Number(raw.version);
  if (version !== 1 && version !== 2) return { ok: false, reason: "invalid" };
  if (!isDayKey(raw.day)) return { ok: false, reason: "invalid" };
  if (!Number.isFinite(raw.generatedAt) || raw.generatedAt <= 0) return { ok: false, reason: "invalid" };
  if (version === 2) {
    if (!validateV2(raw)) return { ok: false, reason: "invalid" };
  } else {
    if (!Array.isArray(raw.categories) && !Array.isArray(raw.apps) && !Number.isFinite(raw.totalSeconds)) {
      return { ok: false, reason: "invalid" };
    }
    if (Number.isFinite(raw.totalSeconds) && raw.totalSeconds < 0) return { ok: false, reason: "invalid" };
  }

  const now = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  const age = now - raw.generatedAt;
  if (age > SNAP_MAX_AGE_MS) return { ok: false, reason: "stale" };
  if (age < -SNAP_MAX_FUTURE_MS) return { ok: false, reason: "invalid" };

  let total = 0;
  let cats = normCats(raw.categories, true);
  if (cats.length === 0) {
    // 只有 apps 的降级情况（v1 / v2 均可）
    const apps0 = normApps(raw.apps, 0);
    const map = {};
    for (const a of apps0) {
      total += a.seconds;
      if (!map[a.category]) map[a.category] = { id: a.category, label: CAT_LABEL[a.category] || a.category, seconds: 0, hourly: new Array(24).fill(0) };
      map[a.category].seconds += a.seconds;
    }
    cats = Object.values(map).filter((c) => c.seconds > 0).sort((x, y) => y.seconds - x.seconds);
  } else if (!Number.isFinite(raw.totalSeconds) || raw.totalSeconds <= 0) {
    for (const c of cats) total += c.seconds;
  }

  const apps = normApps(raw.apps, 8);
  const timeline = normTimeline(raw.timeline);
  const y = raw.yesterday && typeof raw.yesterday === "object" ? normDay(raw.yesterday) : normDay({});
  const w = raw.week && typeof raw.week === "object" ? raw.week : {};
  const m = raw.month && typeof raw.month === "object" ? raw.month : {};

  const current = raw.current && typeof raw.current === "object" && typeof raw.current.name === "string" && Number.isFinite(raw.current.seconds)
    ? {
        id: String(raw.current.id || raw.current.name), name: raw.current.name,
        category: typeof raw.current.category === "string" ? raw.current.category : "other",
        seconds: Math.max(0, raw.current.seconds),
        since: Number.isFinite(raw.current.since) && raw.current.since > 0
          ? raw.current.since
          : raw.generatedAt - Math.max(0, raw.current.seconds) * 1000,
      }
    : null;

  return {
    ok: true,
    snap: {
      version: version,
      day: raw.day,
      rulesUrl: validRulesUrl(raw.rulesUrl) ? raw.rulesUrl.trim() : "",
      hour: Number.isFinite(raw.hour) ? raw.hour : 0,
      minute: Number.isFinite(raw.minute) ? raw.minute : 0,
      yesterdayToDateSeconds: Number.isFinite(raw.yesterdayToDateSeconds) ? raw.yesterdayToDateSeconds : 0,
      pairs: normPairs(raw.pairs, 8),
      transitions: normTransitions(raw.transitions, 8),
      unknown: normUnknown(raw.unknown),
      generatedAt: raw.generatedAt,
      active: raw.active === true,
      totalSeconds: Number.isFinite(raw.totalSeconds) && raw.totalSeconds >= 0 ? raw.totalSeconds : total,
      switches: Number.isFinite(raw.switches) ? Math.max(0, raw.switches) : 0,
      longestSessionSeconds: Number.isFinite(raw.longestSessionSeconds) ? Math.max(0, raw.longestSessionSeconds) : 0,
      yesterdaySeconds: Number.isFinite(raw.yesterdaySeconds) ? Math.max(0, raw.yesterdaySeconds) : y.totalSeconds,
      switchesLastHour: Number.isFinite(raw.switchesLastHour) ? Math.max(0, raw.switchesLastHour) : 0,
      current: current,
      categories: cats,
      apps: apps,
      timeline: timeline,
      timelineTruncated: raw.timelineTruncated === true,
      timelineTotal: Number.isFinite(raw.timelineTotal) && raw.timelineTotal >= 0 ? raw.timelineTotal : timeline.length,
      yesterday: y,
      week: {
        monday: typeof w.monday === "string" ? w.monday : "",
        days: normDaysList(w.days),
        totalSeconds: Number.isFinite(w.totalSeconds) ? w.totalSeconds : 0,
        avgSeconds: Number.isFinite(w.avgSeconds) ? w.avgSeconds : 0,
        prevTotalSeconds: Number.isFinite(w.prevTotalSeconds) ? w.prevTotalSeconds : 0,
        prevToDateSeconds: Number.isFinite(w.prevToDateSeconds) ? w.prevToDateSeconds : 0,
        categories: normCats(w.categories, false),
        apps: normApps(w.apps, 8),
      },
      month: {
        month: typeof m.month === "string" ? m.month : "",
        days: normDaysList(m.days),
        totalSeconds: Number.isFinite(m.totalSeconds) ? m.totalSeconds : 0,
        avgSeconds: Number.isFinite(m.avgSeconds) ? m.avgSeconds : 0,
        activeDays: Number.isFinite(m.activeDays) ? m.activeDays : 0,
        categories: normCats(m.categories, false),
        apps: normApps(m.apps, 8),
      },
    },
  };
}

// ---------------- 视图构建（卡片化 UI） ----------------

const TAB_W = 44;

function tabBar(view) {
  const nodes = [{ rect: [12, 5, 243, 24], r: 12, fill: "$track" }];
  let x = 14;
  for (const t of VIEW_TABS) {
    const key = t[0];
    const label = t[1];
    const sel = view === key;
    nodes.push({
      rect: [x, 7, TAB_W, 20], r: 10, fill: sel ? ACCENT : "#00000000",
      hit: { action: "go-" + key }, hover: { lift: 1, opacity: 1, hint: "查看" + label },
    });
    nodes.push({ text: label, x: x + TAB_W / 2, y: 21, size: 11, fill: sel ? "#FFFFFF" : "$muted", weight: sel ? 700 : 550, align: "center" });
    x += TAB_W + 2;
  }
  return nodes;
}

function updatedLabel(genMs, input) {
  const t = clockParts(genMs, input);
  return { text: "更新 " + pad2(t.hour) + ":" + pad2(t.minute), x: RIGHT, y: 21, size: 10, fill: "$muted", align: "right" };
}

function card(y, h) {
  return { rect: [12, y, 363, h], r: 14, fill: "$card" };
}

function trimGoal(g) {
  return Math.abs(g - Math.round(g)) < 0.01 ? String(Math.round(g)) : g.toFixed(1);
}

function ringStat(nodes, cx, cy, ratio, color, mainText, subText) {
  nodes.push({ arc: { c: [cx, cy], r: 21, start: 0, sweep: 360 }, stroke: "$track", width: 5 });
  if (ratio > 0) {
    nodes.push({ arc: { c: [cx, cy], r: 21, start: -90, sweep: 360 * Math.max(0.03, Math.min(1, ratio)) }, stroke: color, width: 5 });
  }
  nodes.push({ text: mainText, x: cx, y: cy, size: 12, fill: "$text", weight: 700, align: "center" });
  nodes.push({ text: subText, x: cx, y: cy + 10, size: 8, fill: "$muted", align: "center" });
}

function goalInfo(total, goal) {
  if (goal <= 0) return null;
  const goalSec = goal * 3600;
  return { goalSec: goalSec, pct: Math.round((total / goalSec) * 100), ratio: Math.min(1, total / goalSec), over: total >= goalSec };
}

function fragPill(frag, withPrefix) {
  if (frag === null) return { text: (withPrefix ? "碎片化 " : "") + "—", color: "$muted", bg: "#94A3B826" };
  const n = Math.round(frag);
  const core = withPrefix ? "碎片化 " + n + " 次/时 · " : n + " 次/时 · ";
  if (frag >= 40) return { text: core + "偏高", color: "#F0676B", bg: "#F0676B26" };
  if (frag >= 20) return { text: core + "一般", color: "#EF9A4F", bg: "#EF9A4F26" };
  return { text: core + "平稳", color: "#2FBF8F", bg: "#2FBF8F26" };
}

function pill(nodes, right, y, w, text, color, bg, size) {
  const x = right - w;
  nodes.push({ rect: [x, y, w, 18], r: 9, fill: bg });
  nodes.push({ text: text, x: x + w / 2, y: y + 13, size: size || 9, fill: color, weight: 650, align: "center" });
}

// 概览卡：左侧标签 / 大号时长 / 说明行，右侧目标环
function heroCard(nodes, opts) {
  nodes.push(card(34, 82));
  nodes.push({ text: opts.label, x: 24, y: 54, size: 10.5, fill: "$muted", weight: 600 });
  nodes.push({ text: opts.totalText, x: 24, y: 84, size: 28, fill: "$text", weight: 750, max_width: 248 });
  if (opts.subLeft) {
    if (opts.subLeft.dot) nodes.push({ circle: [28, 102, 2.5], fill: opts.subLeft.dot });
    const tx = opts.subLeft.dot ? 35 : 24;
    nodes.push({ text: opts.subLeft.text, x: tx, y: 105, size: 10, fill: opts.subLeft.color || "$muted", weight: 600, max_width: opts.subRight ? 186 : 300 });
  }
  if (opts.subRight) {
    nodes.push({ text: opts.subRight, x: 363, y: 105, size: 9, fill: "$dim", align: "right", max_width: 112 });
  }
  if (opts.ring) {
    ringStat(nodes, 327, 73, opts.ring.ratio, opts.ring.color, opts.ring.main, opts.ring.sub);
  } else if (opts.side) {
    nodes.push({ text: opts.side.cap, x: 327, y: 66, size: 9.5, fill: "$muted", align: "center" });
    nodes.push({ text: opts.side.val, x: 327, y: 86, size: 14, fill: "$text", weight: 700, align: "center", max_width: 96 });
  }
}

function categoryRows(nodes, cats, total, startY, rowHeight, topN) {
  let y = startY;
  const denom = Math.max(1, total);
  for (const c of cats.slice(0, topN)) {
    nodes.push({ circle: [28, y - 4, 3.5], fill: catColor(c.id) });
    nodes.push({ text: truncate(c.label, 6), x: 38, y: y, size: 11.5, fill: "$text", weight: 550, max_width: 64 });
    nodes.push({ rect: [108, y - 7, 168, 5], r: 2.5, fill: "$track" });
    const fw = Math.max(3, Math.min(168, 168 * (c.seconds / denom)));
    nodes.push({ rect: [108, y - 7, fw, 5], r: 2.5, fill: catColor(c.id) });
    nodes.push({ text: fmtShort(c.seconds) + " · " + Math.round((c.seconds / denom) * 100) + "%", x: 363, y: y, size: 10, fill: "$text", align: "right", max_width: 82 });
    y += rowHeight;
  }
  return y;
}

function categoryCard(nodes, top, h, cats, total) {
  nodes.push(card(top, h));
  nodes.push({ text: "类别构成", x: 24, y: top + 20, size: 10.5, fill: "$muted", weight: 600 });
  if (!cats || cats.length === 0) {
    nodes.push({ text: "暂无类别数据", x: 24, y: top + 46, size: 11, fill: "$muted" });
    return;
  }
  categoryRows(nodes, cats, total, top + 44, 20, 4);
}

// 今日 / 昨日
function buildDayView(view, d, settings, input) {
  const goal = clampGoal(settings);
  const isToday = view === "today";
  const nodes = tabBar(view);
  nodes.push(updatedLabel(d.generatedAt, input));

  // ---- 概览 ----
  const gi = goalInfo(d.totalSeconds, goal);
  let ring = null;
  let side = null;
  if (gi) {
    ring = { ratio: gi.ratio, color: gi.over ? WARN : ACCENT, main: gi.pct + "%", sub: "目标" + trimGoal(goal) + "h" };
  } else if (isToday && d.prevText) {
    side = { cap: "昨日共", val: d.prevText };
  }

  let subLeft, subRight = "";
  if (isToday) {
    if (d.hasYesterday) {
      const diff = d.totalSeconds - d.yToDate;
      if (diff > 30) subLeft = { dot: "#EF9A4F", color: "#EF9A4F", text: "比昨天同刻约多 " + (diff >= 60 ? fmtLong(diff) : fmtShort(diff)) };
      else if (diff < -30) subLeft = { dot: "#2FBF8F", color: "#2FBF8F", text: "比昨天同刻约少 " + (-diff >= 60 ? fmtLong(-diff) : fmtShort(-diff)) };
      else subLeft = { dot: ACCENT, color: "$muted", text: "与昨天同刻约持平" };
    } else {
      subLeft = { dot: "$muted", color: "$muted", text: "首日记录 · 暂无同刻对比" };
    }
    subRight = "切换 " + d.switches + " · 最长 " + fmtShort(d.longestSessionSeconds);
  } else {
    subLeft = { dot: "$muted", color: "$muted", text: "切换 " + d.switches + " 次 · 最长连续 " + fmtShort(d.longestSessionSeconds) };
  }
  heroCard(nodes, {
    label: isToday ? "今日屏幕使用" : "昨日屏幕使用",
    totalText: fmtLong(d.totalSeconds),
    subLeft: subLeft, subRight: subRight, ring: ring, side: side,
  });

  // ---- 时间线 ----
  nodes.push(card(122, 66));
  nodes.push({ text: "时间线", x: 24, y: 142, size: 10.5, fill: "$muted", weight: 600 });
  if (isToday) {
    if (d.current) {
      appGlyph(nodes, 76, 137.5, 14, d.current.id, d.current.name, d.current.category, 8);
      nodes.push({ text: d.current.name + " · " + fmtShort(d.current.seconds), x: 88, y: 142, size: 10, fill: "$text", weight: 600, max_width: 128 });
      nodes.push({ text: d.timelineTruncated ? "近期 " + d.timeline.length + "/" + Math.max(d.timeline.length, d.timelineTotal) + " 段" : "正在使用", x: 363, y: 142, size: 9.5, fill: "$dim", align: "right" });
    } else {
      nodes.push({ text: d.timelineTruncated ? "近期 " + d.timeline.length + "/" + Math.max(d.timeline.length, d.timelineTotal) + " 段" : "当前空闲", x: 363, y: 142, size: 10, fill: "$muted", align: "right" });
    }
  } else {
    const tlText = d.timelineTruncated
      ? "近期 " + d.timeline.length + " / 共 " + Math.max(d.timeline.length, d.timelineTotal) + " 段"
      : "共 " + d.timeline.length + " 段记录";
    nodes.push({ text: tlText, x: 363, y: 142, size: 10, fill: "$muted", align: "right" });
  }

  const SX = 24, SW = 339, SY = 151, SH = 16;
  nodes.push({ rect: [SX, SY - 1, SW, SH + 2], r: 5, fill: "$track" });
  const segs = d.timeline;
  let hoverSet = null;
  if (segs.length > 40) {
    const idx = segs.map((s, i) => ({ i: i, d: s.dur })).sort((a, b) => b.d - a.d).slice(0, 40);
    hoverSet = {};
    for (const o of idx) hoverSet[o.i] = true;
  }
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const x = SX + (s.start / 86400) * SW;
    if (x >= SX + SW) continue;
    let w = (s.dur / 86400) * SW;
    if (w < 1.3) w = 1.3;
    if (x + w > SX + SW) w = SX + SW - x;
    const node = { rect: [x, SY, w, SH], r: 3, fill: catColor(s.category) };
    if (!hoverSet || hoverSet[i]) node.hover = { lift: 1, opacity: 1, hint: timelineHint(s) };
    nodes.push(node);
  }
  if (segs.length === 0) {
    nodes.push({ text: "暂无时间线数据", x: 24 + SW / 2, y: 163, size: 9.5, fill: "$muted", align: "center" });
  }
  const ticks = [[0, "00", "left"], [6, "06", "center"], [12, "12", "center"], [18, "18", "center"], [24, "24", "right"]];
  for (const tk of ticks) {
    let tx;
    if (tk[2] === "left") tx = SX;
    else if (tk[2] === "right") tx = SX + SW;
    else tx = SX + (tk[0] / 24) * SW;
    nodes.push({ text: tk[1], x: tx, y: 181, size: 8, fill: "$dim", align: tk[2] });
  }

  // ---- 使用分布卡 ----
  nodes.push(card(194, 164));
  nodes.push({ text: "24 小时分布", x: 24, y: 214, size: 10.5, fill: "$muted", weight: 600 });
  const frag = d.totalSeconds >= 600 ? d.switches / (d.totalSeconds / 3600) : null;
  const fp = fragPill(frag, true);
  pill(nodes, 363, 202, 142, fp.text, fp.color, fp.bg, 9);

  const catMap = {};
  let total = 0;
  for (const c of d.categories) {
    catMap[c.id] = c.hourly || new Array(24).fill(0);
    total += c.seconds;
  }
  const baseY = 286, chartH = 54;
  const slot = SW / 24, bw = 10;
  const hourlyTotal = new Array(24).fill(0);
  for (const c of d.categories) {
    const hs = catMap[c.id];
    for (let h = 0; h < 24; h++) hourlyTotal[h] += hs[h] || 0;
  }
  let maxTotal = 0;
  for (let h = 0; h < 24; h++) if (hourlyTotal[h] > maxTotal) maxTotal = hourlyTotal[h];
  if (maxTotal < 60) {
    nodes.push({ text: "暂无小时分布数据", x: 193.5, y: 262, size: 10.5, fill: "$muted", align: "center" });
  } else {
    const catOrder = CAT_ORDER.filter((id) => catMap[id]);
    for (const c of d.categories) if (!catOrder.includes(c.id)) catOrder.push(c.id);
    for (let h = 0; h < 24; h++) {
      if (hourlyTotal[h] <= 0) continue;
      const x = SX + h * slot + (slot - bw) / 2;
      const totalH = Math.max(2.5, (hourlyTotal[h] / maxTotal) * chartH);
      const topY = baseY - totalH;
      let yCursor = baseY;
      for (const catId of catOrder) {
        const hs = catMap[catId];
        if (!hs) continue;
        const val = hs[h] || 0;
        if (val <= 0) continue;
        let drawH = (val / hourlyTotal[h]) * totalH;
        if (yCursor - drawH < topY) drawH = Math.max(0, yCursor - topY);
        if (drawH > 0.3) nodes.push({ rect: [x, yCursor - drawH, bw, drawH], r: 1.5, fill: catColor(catId) });
        yCursor -= drawH;
      }
    }
  }
  for (const h of [0, 6, 12, 18]) {
    nodes.push({ text: pad2(h), x: SX + h * slot + slot / 2, y: 298, size: 8, fill: "$dim", align: "center" });
  }
  nodes.push({ text: "24", x: SX + SW, y: 298, size: 8, fill: "$dim", align: "right" });
  nodes.push({ line: [24, 306, 363, 306], stroke: "$track", width: 1 });

  // 应用排行 2×2
  const top = d.apps.slice(0, 4);
  if (top.length === 0) {
    nodes.push({ text: "还没有记录到使用", x: 193.5, y: 334, size: 11, fill: "$muted", align: "center" });
  } else {
    for (let i = 0; i < top.length; i++) {
      const a = top[i];
      const col = i % 2, row = Math.floor(i / 2);
      const cx = col === 0 ? 24 : 199;
      const by = row === 0 ? 327 : 347;
      appGlyph(nodes, cx + 8, by - 4.5, 16, a.id, a.name, a.category, 9);
      nodes.push({ text: a.name, x: cx + 22, y: by, size: 11.5, fill: "$text", weight: 600, max_width: 84 });
      nodes.push({ text: fmtShort(a.seconds), x: cx + 164, y: by, size: 10, fill: "$muted", align: "right", max_width: 52 });
    }
  }

  const summary = (isToday ? "今日" : "昨日") + "屏幕使用 " + fmtLong(d.totalSeconds) + (frag !== null ? " · 碎片化 " + Math.round(frag) + " 次/时" : "");
  return { nodes: nodes, height: 360, summary: summary };
}

// 本周
function buildWeekView(w, settings, input, genMs) {
  const goal = clampGoal(settings);
  const nodes = tabBar("week");
  nodes.push(updatedLabel(genMs || Date.now(), input));

  // ---- 概览 ----
  let ring = null, side = null;
  if (goal > 0) {
    const gsec = goal * 3600;
    const ratio = Math.min(1, w.avgSeconds / gsec);
    ring = { ratio: ratio, color: w.avgSeconds >= gsec ? WARN : ACCENT, main: Math.round((w.avgSeconds / gsec) * 100) + "%", sub: "目标" + trimGoal(goal) + "h" };
  } else if (w.categories.length > 0) {
    const c0 = w.categories[0];
    side = { cap: "占比最高", val: truncate(c0.label, 4) + " " + Math.round((c0.seconds / Math.max(1, w.totalSeconds)) * 100) + "%" };
  }
  heroCard(nodes, {
    label: "本周屏幕使用", totalText: fmtLong(w.totalSeconds),
    subLeft: { dot: "$muted", color: "$muted", text: "日均 " + fmtLong(w.avgSeconds) },
    ring: ring, side: side,
  });

  // ---- 每日时长 ----
  nodes.push(card(122, 112));
  nodes.push({ text: "每日时长", x: 24, y: 142, size: 10.5, fill: "$muted", weight: 600 });
  const base = w.prevToDateSeconds > 0 ? w.prevToDateSeconds : 0;
  let cmp = { text: "较上周同期 —", color: "$muted", bg: "#94A3B826" };
  if (base > 0) {
    const diff = Math.round(((w.totalSeconds - base) / base) * 100);
    if (diff > 0) cmp = { text: "较上周同期 +" + diff + "%", color: "#EF9A4F", bg: "#EF9A4F26" };
    else if (diff < 0) cmp = { text: "较上周同期 " + diff + "%", color: "#2FBF8F", bg: "#2FBF8F26" };
    else cmp = { text: "与上周同期持平", color: "$muted", bg: "#94A3B826" };
  }
  pill(nodes, 363, 130, 128, cmp.text, cmp.color, cmp.bg, 9);

  const days = w.days && w.days.length ? w.days.slice(0, 7) : [];
  const baseY = 216, chartH = 56;
  let maxSec = 0;
  for (const d of days) if (d.seconds > maxSec) maxSec = d.seconds;
  const goalSec = goal > 0 ? goal * 3600 : 0;
  const scale = Math.max(maxSec, goalSec, 3600);
  nodes.push({ line: [24, baseY, 363, baseY], stroke: "$track", width: 1 });
  if (days.length === 0) {
    nodes.push({ text: "本周暂无数据", x: 193.5, y: 186, size: 11, fill: "$muted", align: "center" });
  } else {
    const dslot = SW / days.length;
    const dbw = Math.min(20, dslot - 22);
    for (let i = 0; i < days.length; i++) {
      const dsec = days[i].seconds;
      const cx = 24 + i * dslot + dslot / 2;
      if (dsec > 0) {
        const h = Math.max(2.5, (dsec / scale) * chartH);
        const over = goalSec > 0 && dsec >= goalSec;
        nodes.push({
          rect: [cx - dbw / 2, baseY - h, dbw, h], r: 5, fill: over ? WARN : ACCENT,
          hover: { lift: 1, opacity: 1, hint: truncate(days[i].day + " " + fmtLong(dsec), 30) },
        });
      }
      nodes.push({ text: days[i].label, x: cx, y: 230, size: 9.5, fill: dsec > 0 ? "$muted" : "$dim", align: "center" });
    }
    if (goalSec > 0 && goalSec <= scale) {
      const gy = baseY - (goalSec / scale) * chartH;
      nodes.push({ line: [24, gy, 363, gy], stroke: "#94A3B8", width: 1, dash: [4, 4], opacity: 0.7 });
    }
  }

  // ---- 类别构成 ----
  categoryCard(nodes, 240, 118, w.categories || [], w.totalSeconds);

  return { nodes: nodes, height: 360, summary: "本周 " + fmtLong(w.totalSeconds) + " · 日均 " + fmtLong(w.avgSeconds) };
}

// 本月
function buildMonthView(m, settings, input, genMs) {
  const goal = clampGoal(settings);
  const nodes = tabBar("month");
  nodes.push(updatedLabel(genMs || Date.now(), input));

  let ring = null, side = null;
  if (goal > 0) {
    const gsec = goal * 3600;
    const ratio = Math.min(1, m.avgSeconds / gsec);
    ring = { ratio: ratio, color: m.avgSeconds >= gsec ? WARN : ACCENT, main: Math.round((m.avgSeconds / gsec) * 100) + "%", sub: "目标" + trimGoal(goal) + "h" };
  } else if (m.categories.length > 0) {
    const c0 = m.categories[0];
    side = { cap: "占比最高", val: truncate(c0.label, 4) + " " + Math.round((c0.seconds / Math.max(1, m.totalSeconds)) * 100) + "%" };
  }
  heroCard(nodes, {
    label: "本月屏幕使用", totalText: fmtLong(m.totalSeconds),
    subLeft: { dot: "$muted", color: "$muted", text: "日均 " + fmtLong(m.avgSeconds) + " · 活跃 " + m.activeDays + " 天" },
    ring: ring, side: side,
  });

  nodes.push(card(122, 112));
  nodes.push({ text: "每日时长", x: 24, y: 142, size: 10.5, fill: "$muted", weight: 600 });
  pill(nodes, 363, 130, 108, "活跃 " + m.activeDays + " 天", "$muted", "#94A3B826", 9);

  const days = m.days || [];
  const baseY = 216, chartH = 56;
  let maxSec = 0;
  for (const d of days) if (d.seconds > maxSec) maxSec = d.seconds;
  const goalSec = goal > 0 ? goal * 3600 : 0;
  const scale = Math.max(maxSec, goalSec, 3600);
  nodes.push({ line: [24, baseY, 363, baseY], stroke: "$track", width: 1 });
  if (days.length === 0) {
    nodes.push({ text: "本月暂无数据", x: 193.5, y: 186, size: 11, fill: "$muted", align: "center" });
  } else {
    const dslot = SW / days.length;
    const dbw = Math.max(2.5, Math.min(10, dslot - 2.5));
    for (let i = 0; i < days.length; i++) {
      const dsec = days[i].seconds;
      const cx = 24 + i * dslot + dslot / 2;
      if (dsec > 0) {
        const h = Math.max(2, (dsec / scale) * chartH);
        nodes.push({
          rect: [cx - dbw / 2, baseY - h, dbw, h], r: 1.5, fill: ACCENT,
          hover: { lift: 1, opacity: 1, hint: truncate(days[i].day + " " + fmtLong(dsec), 30) },
        });
      }
      if (i === 0 || (i + 1) % 5 === 0 || i === days.length - 1) {
        nodes.push({ text: days[i].label, x: cx, y: 230, size: 8, fill: "$dim", align: "center" });
      }
    }
    if (goalSec > 0 && goalSec <= scale) {
      const gy = baseY - (goalSec / scale) * chartH;
      nodes.push({ line: [24, gy, 363, gy], stroke: "#94A3B8", width: 1, dash: [4, 4], opacity: 0.7 });
    }
  }

  categoryCard(nodes, 240, 118, m.categories || [], m.totalSeconds);

  return { nodes: nodes, height: 360, summary: "本月 " + fmtLong(m.totalSeconds) + " · 日均 " + fmtLong(m.avgSeconds) };
}

// 切换关系
function buildSwitchesView(s, settings, input) {
  const nodes = tabBar("switches");
  nodes.push(updatedLabel(s.generatedAt, input));

  // ---- 概览 ----
  nodes.push(card(34, 82));
  nodes.push({ text: "应用切换关系", x: 24, y: 54, size: 10.5, fill: "$muted", weight: 600 });
  nodes.push({ text: s.switches + " 次", x: 24, y: 85, size: 28, fill: "$text", weight: 750, max_width: 160 });
  nodes.push({ text: s.switches > 0 ? "平均每段停留 " + fmtShort(s.totalSeconds / s.switches) : "今天还没有切换", x: 24, y: 103, size: 10, fill: "$muted", weight: 600, max_width: 170 });
  const frag = s.totalSeconds >= 600 ? s.switches / (s.totalSeconds / 3600) : null;
  const fp = fragPill(frag, false);
  nodes.push({ text: "碎片化指数", x: 327, y: 53, size: 9.5, fill: "$muted", align: "center" });
  nodes.push({ rect: [327 - 62, 62, 124, 22], r: 11, fill: fp.bg });
  nodes.push({ text: fp.text, x: 327, y: 77, size: 10.5, fill: fp.color, weight: 700, align: "center" });

  // ---- 最常来回切换 ----
  const pairs = s.pairs.slice(0, 4);
  const pH = pairs.length === 0 ? 56 : 30 + 20 * pairs.length;
  nodes.push(card(122, pH));
  nodes.push({ text: "最常来回切换", x: 24, y: 142, size: 10.5, fill: "$muted", weight: 600 });
  if (pairs.length === 0) {
    nodes.push({ text: "还没有来回切换记录", x: 24, y: 164, size: 11, fill: "$muted" });
  } else {
    let by = 162;
    for (const p of pairs) {
      appGlyph(nodes, 33, by - 4.5, 14, p.a, p.aName, p.aCat, 8);
      nodes.push({ text: p.aName, x: 45, y: by, size: 12, fill: "$text", weight: 600, max_width: 86 });
      nodes.push({ text: "⇄", x: 143, y: by, size: 13, fill: ACCENT, weight: 700, align: "center" });
      appGlyph(nodes, 160, by - 4.5, 14, p.b, p.bName, p.bCat, 8);
      nodes.push({ text: p.bName, x: 172, y: by, size: 12, fill: "$text", weight: 600, max_width: 108 });
      nodes.push({ text: p.count + " 次", x: 363, y: by, size: 11, fill: "$text", weight: 650, align: "right" });
      by += 20;
    }
  }

  // ---- 最常单向跳转 + 未归类入口 ----
  const tTop = 122 + pH + 8;
  const trans = s.transitions.slice(0, 3);
  let bottom;
  if (trans.length === 0) bottom = tTop + 56;
  else bottom = tTop + 38 + 18 * (trans.length - 1) + 8;
  const hasUnk = s.unknown.length > 0;
  let ub = 0;
  if (hasUnk) { ub = bottom + 20; bottom = ub + 8; }
  nodes.push(card(tTop, bottom - tTop));
  nodes.push({ text: "最常单向跳转", x: 24, y: tTop + 20, size: 10.5, fill: "$muted", weight: 600 });
  if (trans.length === 0) {
    nodes.push({ text: "还没有跳转记录", x: 24, y: tTop + 42, size: 11, fill: "$muted" });
  } else {
    let ty = tTop + 38;
    for (const t of trans) {
      appGlyph(nodes, 32.5, ty - 4.5, 13, t.from, t.fromName, t.fromCat, 7.5);
      nodes.push({ text: t.fromName, x: 44, y: ty, size: 11.5, fill: "$text", max_width: 88 });
      nodes.push({ text: "→", x: 142, y: ty, size: 12, fill: "$muted", align: "center" });
      appGlyph(nodes, 157, ty - 4.5, 13, t.to, t.toName, t.toCat, 7.5);
      nodes.push({ text: t.toName, x: 168, y: ty, size: 11.5, fill: "$text", max_width: 138 });
      nodes.push({ text: t.count + " 次", x: 363, y: ty, size: 11, fill: "$text", weight: 650, align: "right" });
      ty += 18;
    }
  }
  if (hasUnk) {
    const names = s.unknown.slice(0, 2).map((u) => u.name).join("、");
    nodes.push({ text: "未归类 " + s.unknown.length + " 个 · " + truncate(names, 16), x: 24, y: ub, size: 10, fill: "$muted", max_width: 238 });
    nodes.push({ rect: [270, ub - 14, 93, 20], r: 10, fill: "#5B9DFF26", hit: { copy: classifyUrl(settings, s) }, hover: { lift: 1, opacity: 1, hint: "点击复制归类网址" } });
    nodes.push({ text: "复制归类网址", x: 316.5, y: ub, size: 9.5, fill: ACCENT, weight: 650, align: "center" });
  }

  const head = pairs.length > 0 ? " · 最常 " + pairs[0].aName + "⇄" + pairs[0].bName + " " + pairs[0].count + " 次" : "";
  return { nodes: nodes, height: Math.max(40, Math.min(360, bottom + 10)), summary: "今日切换 " + s.switches + " 次" + head };
}

// ---------------- 摸鱼 / 分心 / 碎片化提醒 ----------------

function parseClock(v, fallback) {
  if (typeof v !== "string") return fallback;
  const mt = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!mt) return fallback;
  const h = Number(mt[1]);
  const m = Number(mt[2]);
  if (h > 23 || m > 59) return fallback;
  return h * 60 + m;
}

function inWorkingTime(settings, curMin) {
  const start = parseClock(settings.work_start, 9 * 60);
  const end = parseClock(settings.work_end, 18 * 60);
  if (start === end) return true;
  if (start < end) return curMin >= start && curMin < end;
  return curMin >= start || curMin < end;
}

// 同一应用、同一会话的稳定标识：优先用采集器给出的会话开始时间，缺失时由 now 与已用时长反推。
// 提醒 ID 同时带日期和会话边界，避免下一轮使用复用上一轮的 ID。
function sessionKey(s, cur, now) {
  const sec = cur && Number.isFinite(cur.seconds) ? Math.max(0, cur.seconds) : 0;
  const since = cur && Number.isFinite(cur.since) && cur.since > 0 ? cur.since : now - sec * 1000;
  return s.day + "-" + (cur && cur.id ? cur.id : "?") + "-" + Math.floor(since / 60000);
}

function computeNotice(s, settings, input) {
  const now = Number.isFinite(input.now) && input.now > 0 ? input.now : Date.now();
  const parts = clockParts(now, input);
  const curMin = parts.hour * 60 + parts.minute;
  const work = inWorkingTime(settings, curMin);
  const cur = s.current;

  // 1) 工作时段内连续摸鱼（娱乐类应用）：每满一个阈值档位提醒一次（同一会话同一档位只提醒一次）
  const distractMin = clampInt(settings.distract_minutes, 15, 0, 120);
  if (distractMin > 0 && work && cur && cur.category === "fun" && cur.seconds >= distractMin * 60) {
    const k = Math.floor(cur.seconds / (distractMin * 60));
    return {
      id: "distract-" + sessionKey(s, cur, now) + "-" + k,
      title: "摸鱼提醒",
      body: truncate(cur.name + " 已连续使用 " + fmtShort(cur.seconds) + "，先放一放吧。", 110),
    };
  }

  // 2) 连续使用过久 → 休息：每满一个阈值档位提醒一次（同一会话同一档位只提醒一次）
  const breakMin = clampInt(settings.break_minutes, 60, 0, 180);
  if (breakMin > 0 && cur && cur.seconds >= breakMin * 60) {
    const k = Math.floor(cur.seconds / (breakMin * 60));
    return {
      id: "break-" + sessionKey(s, cur, now) + "-" + k,
      title: "该歇一会儿了",
      body: truncate(cur.name + " 已连续使用 " + fmtShort(cur.seconds) + "，起身活动两分钟。", 110),
    };
  }

  // 3) 碎片化指数过高：每个工作小时最多提醒一次
  const switchLimit = clampInt(settings.switch_limit, 40, 0, 200);
  if (switchLimit > 0 && work && s.totalSeconds >= 1800) {
    const frag = s.switches / (s.totalSeconds / 3600);
    if (frag >= switchLimit) {
      const hour = parts.hour;
      return {
        id: "fragment-" + s.day + "-" + hour,
        title: "切换太频繁啦",
        body: "今天已切换 " + s.switches + " 次，约 " + Math.round(frag) + " 次/时，试着单线程做一件事。",
      };
    }
  }

  // 4) 有未归类应用：一天提醒一次（ID 按天去重）
  if (s.unknown && s.unknown.length > 0) {
    const names = s.unknown.slice(0, 2).map((u) => u.name).join("、");
    return {
      id: "unknown-" + s.day,
      title: "有未归类应用",
      body: truncate(names + " 等 " + s.unknown.length + " 个应用还没分类；到「切换」页复制归类网址，在浏览器打开点一下类别即可。", 110),
    };
  }
  return null;
}

// ---------------- 常驻胶囊 / 状态项 ----------------

function pinnedCanvas(s, view, supportsPrimary) {
  if (view === "switches") {
    const n = { canvas: { width: 149, nodes: [
      { text: "切换", x: 10, y: 15, size: 11, fill: "$muted", weight: 600 },
      { text: "今日 " + s.switches + " 次", x: 139, y: 15, size: 12, fill: "$text", align: "right", weight: 650 },
    ] } };
    if (supportsPrimary) n.primary = { view: "switches", item: "switches" };
    return n;
  }
  if (view === "week") {
    const n = { canvas: { width: 149, nodes: [
      { text: "本周", x: 10, y: 23, size: 11, fill: "$muted", weight: 600 },
      { text: fmtPin(s.week ? s.week.totalSeconds : 0), x: 139, y: 23, size: 12, fill: "$text", align: "right", weight: 650 },
    ] } };
    if (supportsPrimary) n.primary = { view: "week", item: "week" };
    return n;
  }
  if (view === "month") {
    const n = { canvas: { width: 149, nodes: [
      { text: "本月", x: 10, y: 23, size: 11, fill: "$muted", weight: 600 },
      { text: fmtPin(s.month ? s.month.totalSeconds : 0), x: 139, y: 23, size: 12, fill: "$text", align: "right", weight: 650 },
    ] } };
    if (supportsPrimary) n.primary = { view: "month", item: "month" };
    return n;
  }
  const isToday = view === "today";
  const totalSec = isToday ? s.totalSeconds : (s.yesterday ? s.yesterday.totalSeconds : 0);
  const nodes = [
    { text: "屏幕", x: 10, y: 23, size: 11, fill: "$muted", weight: 600 },
    { text: fmtPin(totalSec), x: 62, y: 23, size: 13, fill: "$text", align: "right", weight: 650 },
  ];
  let primary;
  if (isToday) {
    if (s.current) {
      nodes.push({ circle: [74, 19, 3.5], fill: catColor(s.current.category) });
      nodes.push({ text: truncate(s.current.name, 5), x: 83, y: 23, size: 11, fill: "$text", max_width: 56 });
    }
    primary = { view: "today", item: "today" };
  } else {
    nodes.push({ text: "昨日", x: 74, y: 23, size: 11, fill: "$muted" });
    primary = { view: "yesterday", item: "yesterday" };
  }
  const n = { canvas: { width: 149, nodes: nodes } };
  if (supportsPrimary) n.primary = primary;
  return n;
}

// 把内部写法 {text, x, y} 转成宿主画布格式 {text, at:[x,y]}；悬停只保留宿主支持的字段
function fixNode(n) {
  if (!n || typeof n !== "object") return n;
  if (typeof n.text === "string" && !Array.isArray(n.at) && Number.isFinite(n.x) && Number.isFinite(n.y)) {
    n.at = [n.x, n.y];
    delete n.x;
    delete n.y;
  }
  if (n.hover && typeof n.hover === "object") {
    const h = { lift: Number.isFinite(n.hover.lift) ? n.hover.lift : 1, opacity: 1 };
    if (typeof n.hover.hint === "string" && n.hover.hint.length > 0) h.hint = n.hover.hint.slice(0, 40);
    if (typeof n.hover.fill === "string") h.fill = n.hover.fill;
    n.hover = h;
  }
  return n;
}

function fixPinned(pin) {
  const c = pin.canvas;
  c.nodes = c.nodes.map((n) => {
    if (n && typeof n === "object" && Number.isFinite(n.x) && Number.isFinite(n.y)) {
      n.y = Math.min(n.y, 15);
    }
    return fixNode(n);
  });
  return pin;
}

function normalizeView(v) {
  return VIEW_IDS.indexOf(v) >= 0 ? v : "today";
}

// 归类页地址：
// 1. 用户在设置中显式填写的自定义回环地址优先；
// 2. 未填写、或仍是旧版默认的无令牌地址时，使用采集器快照附带的本机授权归类地址（采集器 1.1.2+）；
// 3. 旧采集器没有该字段时回退到旧默认地址。
const LEGACY_CLASSIFY_URL = "http://127.0.0.1:18765/rules";

function validRulesUrl(raw) {
  return typeof raw === "string" && /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?\/[A-Za-z0-9_\-./?=&%]*$/.test(raw.trim());
}

function classifyUrl(settings, snap) {
  const raw = settings && typeof settings.classify_url === "string" ? settings.classify_url.trim() : "";
  if (raw && raw !== LEGACY_CLASSIFY_URL && validRulesUrl(raw)) return raw;
  const fromSnap = snap && typeof snap.rulesUrl === "string" ? snap.rulesUrl.trim() : "";
  if (validRulesUrl(fromSnap)) return fromSnap;
  if (raw && validRulesUrl(raw)) return raw;
  return LEGACY_CLASSIFY_URL;
}

function build(input, view) {
  const src = input.source;
  const settings = (input.settings || {});
  if (!src || src.status === "unconfigured") {
    return waiting();
  }
  if (src.status !== "ready") {
    return waiting();
  }
  const now = Number.isFinite(input.now) && input.now > 0 ? input.now : Date.now();
  const parsed = parseSnap(src, now);
  if (!parsed.ok) {
    if (parsed.reason === "stale") return waiting("快照已过期");
    if (parsed.reason === "invalid") return waiting("数据无效");
    return waiting();
  }
  const s = parsed.snap;
  if (s.day && s.day !== localDateKey(now, input)) return waiting("等待今日数据");

  let page;
  if (view === "yesterday") {
    const y = s.yesterday;
    const d = {
      title: "昨日屏幕使用", generatedAt: s.generatedAt, totalSeconds: y.totalSeconds, switches: y.switches,
      longestSessionSeconds: y.longestSessionSeconds, categories: y.categories, apps: y.apps,
      timeline: y.timeline, timelineTruncated: y.timelineTruncated, timelineTotal: y.timelineTotal, current: null,
    };
    page = buildDayView("yesterday", d, settings, input);
  } else if (view === "switches") {
    page = buildSwitchesView(s, settings, input);
  } else if (view === "week") {
    page = buildWeekView(s.week, settings, input, s.generatedAt);
  } else if (view === "month") {
    page = buildMonthView(s.month, settings, input, s.generatedAt);
  } else {
    const d = {
      title: "今日屏幕使用", generatedAt: s.generatedAt, totalSeconds: s.totalSeconds, switches: s.switches,
      longestSessionSeconds: s.longestSessionSeconds, categories: s.categories, apps: s.apps,
      timeline: s.timeline, timelineTruncated: s.timelineTruncated, timelineTotal: s.timelineTotal, current: s.current,
      yToDate: s.yesterdayToDateSeconds, hasYesterday: s.yesterdaySeconds > 0 || s.yesterdayToDateSeconds > 0,
      prevText: s.yesterdaySeconds > 0 ? fmtShort(s.yesterdaySeconds) : "",
    };
    page = buildDayView("today", d, settings, input);
  }

  const out = {
    status: {
      state: "succeeded",
      label: "屏幕使用时间",
      summary: truncate(page.summary, 60),
      observed_at: Math.floor(s.generatedAt / 1000),
    },
    canvas: { height: page.height, nodes: page.nodes.map(fixNode) },
    pinned: fixPinned(pinnedCanvas(s, view, input.supports_pinned_primary === true)),
  };
  const notice = computeNotice(s, settings, input);
  if (notice) out.notice = notice;
  return out;
}

function refresh(input) {
  const storage = input.storage && typeof input.storage === "object" ? input.storage : {};
  const view = normalizeView(storage.view);
  const out = build(input, view);
  if (!out.storage) out.storage = { view: view };
  return out;
}

function action(input) {
  const storage = input.storage && typeof input.storage === "object" ? input.storage : {};
  const id = input.action && typeof input.action.id === "string" ? input.action.id : "";
  let view = normalizeView(storage.view);
  if (id === "go-today") view = "today";
  else if (id === "go-yesterday") view = "yesterday";
  else if (id === "go-week") view = "week";
  else if (id === "go-month") view = "month";
  else if (id === "go-switches") view = "switches";
  const out = build(input, view);
  out.storage = { view: view };
  return out;
}