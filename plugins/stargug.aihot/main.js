// AIHOT 热点 · 岛仔插件（api: 1 / runtime: js / owner: status）
// 作者：stargug
// 数据源：https://aihot.news/hot、/?channel=firstParty、/daily
// 说明：公开 JSON API 强制要求 Accept-Encoding: gzip，而岛仔宿主 HTTPS 固定发 identity；
//       因此直接读取零重定向、HTTP 200 且体积 < 170 KiB 的 SSR 页面并解出内嵌 Turbo-Stream 数据。

const W = 387;
const CANVAS_H = 316;
const GUTTER = 10;
const INNER_W = W - GUTTER * 2;
const FALLBACK_TZ_MIN = 480;
const STALE_MS = 12 * 3600 * 1000;
const MAX_SEEN_MAJOR = 80;
const CACHE_VER = 1;
const PAGE_SIZE = 4;
const DAILY_FIRST_PAGE_ITEMS = 2;

const COLOR_HOT = "#FF6B4A";
const COLOR_GOLD = "#F59E0B";
const COLOR_OK = "#10B981";
const COLOR_ERR = "#EF4444";
const COLOR_BLUE = "#5BADEF";
const SPRING_ANIM = { ms: 220, ease: "spring" };

const CAT_MAP = {
  "ai-models": { label: "模型", color: "#8B5CF6" },
  "ai-products": { label: "产品", color: "#10B981" },
  "industry": { label: "行业", color: "#F59E0B" },
  "paper": { label: "论文", color: "#3B82F6" },
  "tip": { label: "实践", color: "#06B6D4" },
  "opinion": { label: "观点", color: "#EC4899" },
};

const TAB_DEFS = [
  { key: "hot", id: "tab_hot", label: "热点" },
  { key: "latest", id: "tab_latest", label: "一手" },
  { key: "daily", id: "tab_daily", label: "日报" },
];

// ── 基础文本与时间工具 ──

function oneLine(val) {
  return String(val === undefined || val === null ? "" : val)
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(val, limit) {
  const chars = Array.from(oneLine(val));
  if (chars.length <= limit) return chars.join("");
  return chars.slice(0, Math.max(1, limit - 1)).join("") + "…";
}

function sanitizeId(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 80);
}

function clamp(val, minVal, maxVal) {
  return Math.max(minVal, Math.min(maxVal, val));
}

function tzOffsetMinutes(inputTz) {
  const off = inputTz && Number(inputTz.offset_minutes);
  if (Number.isFinite(off) && (off !== 0 || (inputTz && inputTz.name))) return off;
  const local = -new Date().getTimezoneOffset();
  return Number.isFinite(local) && local !== 0 ? local : FALLBACK_TZ_MIN;
}

function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

// QuickJS 的 Date 默认按 UTC 走，统一用宿主偏移量手算北京时间/本地时间
function fmtHHMM(ms, offMin) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms + offMin * 60000);
  return pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
}

function fmtRelative(ms, nowMs, offMin) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const diff = Math.max(0, nowMs - ms);
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return Math.floor(diff / 60000) + "分钟前";
  if (diff < 86400000) return Math.floor(diff / 3600000) + "小时前";
  const d = new Date(ms + offMin * 60000);
  return pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
}

function parseIsoMs(raw) {
  const t = Date.parse(String(raw || ""));
  return Number.isFinite(t) && t > 0 ? t : 0;
}

function safeAihotUrl(pathAndQuery, fallback) {
  const s = String(pathAndQuery || "");
  if (/^https:\/\/aihot\.news(?:\/[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?$/.test(s)) return s;
  return fallback;
}

function decodeHtmlEntity(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

// ── React Router v7 Turbo-Stream 解码器 ──

// 跳过与插件无关的超大子树（如 220 个参与者头像、247 期日报归档），降低 QuickJS 解释耗时
const SKIP_TURBO_KEYS = {
  root: true,
  participants: true,
  index: true,
  sourceIconUrl: true,
  sourceIconSrcSet: true,
  otherSources: true,
  related: true,
  tags: true,
  mentions: true,
  cover: true,
  metrics: true,
  prev: true,
  next: true,
  dayCounts: true,
  hot: false,
  x: true,
};

function extractEnqueueString(html) {
  const marker = 'streamController.enqueue("';
  let pos = 0;
  while (pos < html.length) {
    const idx = html.indexOf(marker, pos);
    if (idx < 0) return "";
    const strStart = idx + marker.length - 1;
    // 优先用原生 indexOf 直接定位结尾 ");，避免在 QuickJS 里逐字符循环扫描 30KB 文本
    let end = html.indexOf('");', strStart + 1);
    while (end > 0) {
      let slashes = 0;
      let k = end - 1;
      while (k > strStart && html.charCodeAt(k) === 92) {
        slashes++;
        k--;
      }
      if ((slashes & 1) === 0) break;
      end = html.indexOf('");', end + 1);
    }
    if (end < 0) return "";
    const lit = html.slice(strStart, end + 1);
    if (lit.indexOf("loaderData") >= 0) return lit;
    pos = end + 3;
  }
  return "";
}

function decodeTurboStream(html) {
  if (typeof html !== "string" || !html) return undefined;
  try {
    const lit = extractEnqueueString(html);
    if (!lit) return undefined;
    const flat = JSON.parse(JSON.parse(lit));
    if (!Array.isArray(flat) || !flat.length) return undefined;
    const memo = Object.create(null);

    function resolve(ref, depth) {
      if (typeof ref !== "number") return ref;
      if (ref < 0) return undefined;
      if (depth > 20 || ref >= flat.length) return undefined;
      if (memo[ref] !== undefined) return memo[ref];
      const v = flat[ref];
      if (Array.isArray(v)) {
        if (v[0] === "D" && v.length === 2) {
          const iso = new Date(v[1]).toISOString();
          memo[ref] = iso;
          return iso;
        }
        const arr = [];
        memo[ref] = arr;
        for (let i = 0; i < v.length; i++) arr.push(resolve(v[i], depth + 1));
        return arr;
      }
      if (v && typeof v === "object") {
        const obj = {};
        memo[ref] = obj;
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length; i++) {
          const rawKey = keys[i];
          const realKey = rawKey.charCodeAt(0) === 95 ? String(flat[Number(rawKey.slice(1))]) : rawKey;
          if (SKIP_TURBO_KEYS[realKey] === true) continue;
          obj[realKey] = resolve(v[rawKey], depth + 1);
        }
        return obj;
      }
      return v;
    }

    return resolve(0, 0);
  } catch (e) {
    return undefined;
  }
}

// 下采样热度曲线至最多 12 个整数/一位小数点，大幅节约输出和 storage 空间
function downsampleSpark(rawSpark) {
  if (!Array.isArray(rawSpark)) return [];
  const nums = [];
  for (let i = 0; i < rawSpark.length; i++) {
    const n = Number(rawSpark[i]);
    if (Number.isFinite(n) && n >= 0) nums.push(Math.round(n * 10) / 10);
  }
  if (nums.length <= 12) return nums;
  const out = [];
  const step = (nums.length - 1) / 11;
  for (let i = 0; i < 12; i++) out.push(nums[Math.round(i * step)]);
  return out;
}

// ── 三路数据源解析 ──

function parseHotLdFallback(html) {
  const idx = html.indexOf("application/ld+json");
  if (idx < 0) return [];
  const start = html.indexOf(">", idx);
  const end = html.indexOf("</script>", start);
  if (start < 0 || end < 0) return [];
  try {
    const doc = JSON.parse(html.slice(start + 1, end));
    const list = doc && Array.isArray(doc.itemListElement) ? doc.itemListElement : [];
    const out = [];
    for (let i = 0; i < Math.min(10, list.length); i++) {
      const it = list[i] || {};
      const title = clip(decodeHtmlEntity(it.name || ""), 80);
      if (!title) continue;
      out.push({
        id: "ld-" + (i + 1),
        rank: i + 1,
        title: title,
        summary: "",
        latest: "",
        heat: 0,
        trend: "flat",
        trendPct: 0,
        participants: 0,
        sources: [],
        rising: false,
        spark: [],
        url: safeAihotUrl(it.url, "https://aihot.news/hot"),
      });
    }
    return out;
  } catch (e) {
    return [];
  }
}

function normalizeHotEntry(entry, idx) {
  const story = entry && entry.story ? entry.story : {};
  const title = clip(story.title || entry.latest || "", 80);
  if (!title) return undefined;
  const pid = String(story.publicId || "").trim();
  const safePid = /^[A-Za-z0-9-]+$/.test(pid) ? pid : "";
  const badges = Array.isArray(entry.badges) ? entry.badges : [];
  const srcNames = Array.isArray(entry.sourceNames) ? entry.sourceNames : [];
  return {
    id: safePid || ("hot-" + (idx + 1)),
    rank: Number(entry.rank) || idx + 1,
    title: title,
    summary: clip(entry.summary || entry.latest || "", 150),
    latest: clip(entry.latest || "", 60),
    heat: Math.round((Number(entry.heat) || 0) * 10) / 10,
    trend: entry.trend === "up" || entry.trend === "down" ? entry.trend : "flat",
    trendPct: Math.round((Number(entry.trendPct) || 0) * 10) / 10,
    participants: Math.max(0, Math.round(Number(entry.participantCount) || 0)),
    sources: srcNames.slice(0, 3).map(function (s) { return clip(s, 18); }).filter(Boolean),
    rising: badges.indexOf("rising") >= 0,
    spark: downsampleSpark(entry.spark),
    url: safePid ? "https://aihot.news/story/" + safePid : "https://aihot.news/hot",
  };
}

function parseHotSource(src) {
  if (!src) return { state: "missing", items: [], at: 0 };
  if (src.status === "unconfigured") return { state: "unconfigured", items: [], at: 0 };
  if (src.status !== "ready" || typeof src.text !== "string" || !src.text) {
    return { state: "offline", items: [], at: 0 };
  }
  const root = decodeTurboStream(src.text);
  const hot = root && root.loaderData && root.loaderData["routes/hot"]
    ? root.loaderData["routes/hot"].hot
    : undefined;
  if (hot && Array.isArray(hot.entries)) {
    const items = [];
    for (let i = 0; i < Math.min(10, hot.entries.length); i++) {
      const norm = normalizeHotEntry(hot.entries[i], i);
      if (norm) items.push(norm);
    }
    return { state: items.length ? "ready" : "empty", items: items, at: parseIsoMs(hot.computedAt) };
  }
  const fallback = parseHotLdFallback(src.text);
  return { state: fallback.length ? "ready" : "error", items: fallback, at: 0 };
}

function parseLatestSource(src) {
  if (!src) return { state: "missing", items: [], at: 0 };
  if (src.status === "unconfigured") return { state: "unconfigured", items: [], at: 0 };
  if (src.status !== "ready" || typeof src.text !== "string" || !src.text) {
    return { state: "offline", items: [], at: 0 };
  }
  const root = decodeTurboStream(src.text);
  const cards = root && root.loaderData && root.loaderData["routes/home"]
    && root.loaderData["routes/home"].data
    ? root.loaderData["routes/home"].data.cards
    : undefined;
  if (!Array.isArray(cards)) return { state: "error", items: [], at: 0 };
  const items = [];
  let maxAt = 0;
  for (let i = 0; i < cards.length && items.length < 16; i++) {
    const card = cards[i] || {};
    const it = card.item || {};
    const title = clip(it.title || "", 80);
    if (!title) continue;
    const rawId = String(it.id || "").trim();
    const safeItemId = /^[A-Za-z0-9]+$/.test(rawId) ? rawId : "";
    const ms = parseIsoMs(card.anchorAt || it.timelineAt || it.publishedAt);
    if (ms > maxAt) maxAt = ms;
    const catKey = CAT_MAP[it.category] ? String(it.category) : "industry";
    items.push({
      id: safeItemId || ("fp-" + (i + 1)),
      title: title,
      summary: clip(it.summary || "", 150),
      reason: clip(it.reason || "", 90),
      sourceName: clip(it.source && it.source.name ? it.source.name : "官方信源", 20),
      category: catKey,
      score: Math.round(Number(it.score) || 0),
      at: ms,
      url: safeItemId ? "https://aihot.news/items/" + safeItemId : "https://aihot.news/?channel=firstParty",
    });
  }
  return { state: items.length ? "ready" : "empty", items: items, at: maxAt };
}

function pushDailyItem(out, raw, sectionLabel) {
  if (out.length >= 16) return;
  const title = clip(raw && raw.title ? raw.title : "", 80);
  if (!title) return;
  const itemId = String(raw.itemId || "").trim();
  const safeItemId = /^[A-Za-z0-9]+$/.test(itemId) ? itemId : "";
  out.push({
    id: safeItemId || ("daily-" + (out.length + 1)),
    section: clip(sectionLabel, 10),
    title: title,
    summary: clip(raw.summary || "", 150),
    sourceName: clip(raw.sourceName || "AIHOT 日报", 20),
    url: safeItemId ? "https://aihot.news/items/" + safeItemId : "https://aihot.news/daily",
  });
}

function parseDailySource(src) {
  if (!src) return { state: "missing", items: [], at: 0 };
  if (src.status === "unconfigured") return { state: "unconfigured", items: [], at: 0 };
  if (src.status !== "ready" || typeof src.text !== "string" || !src.text) {
    return { state: "offline", items: [], at: 0 };
  }
  const root = decodeTurboStream(src.text);
  const report = root && root.loaderData && root.loaderData["daily-latest"]
    ? root.loaderData["daily-latest"].report
    : undefined;
  if (!report || typeof report !== "object") return { state: "error", items: [], at: 0 };
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(report.key || "")) ? String(report.key) : "";
  const leadRaw = report.lead || {};
  const leadId = String(report.leadItemId || "").trim();
  const lead = {
    id: /^[A-Za-z0-9]+$/.test(leadId) ? leadId : "daily-lead",
    title: clip(leadRaw.title || report.title || "", 80),
    summary: clip(leadRaw.leadParagraph || "", 180),
    url: dateKey ? "https://aihot.news/daily/" + dateKey : "https://aihot.news/daily",
  };
  const items = [];
  const sections = Array.isArray(report.sections) ? report.sections : [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i] || {};
    const label = String(sec.label || "精选").replace(/\/.*$/, "");
    const secItems = Array.isArray(sec.items) ? sec.items : [];
    for (let j = 0; j < secItems.length; j++) pushDailyItem(items, secItems[j], label);
  }
  const flashes = Array.isArray(report.flashes) ? report.flashes : [];
  for (let i = 0; i < flashes.length; i++) pushDailyItem(items, flashes[i], "快讯");
  return {
    state: lead.title || items.length ? "ready" : "empty",
    key: dateKey,
    issue: Math.round(Number(report.issueNumber) || 0),
    lead: lead,
    items: items,
    at: parseIsoMs(report.generatedAt),
  };
}

// ── 缓存融合与高阈值重大事件提醒 ──

function mergeChannel(parsed, oldCache) {
  const hasNew = parsed.items && parsed.items.length > 0;
  if (parsed.state === "ready" && (hasNew || (parsed.lead && parsed.lead.title))) {
    const out = {
      state: "ready",
      fresh: true,
      stale: false,
      at: parsed.at || 0,
      items: parsed.items,
    };
    if (parsed.key !== undefined) out.key = parsed.key;
    if (parsed.issue !== undefined) out.issue = parsed.issue;
    if (parsed.lead !== undefined) out.lead = parsed.lead;
    return out;
  }
  if (parsed.state !== "unconfigured" && oldCache && Array.isArray(oldCache.items) && (oldCache.items.length || (oldCache.lead && oldCache.lead.title))) {
    // 宿主在 action() 切页时可能不传 sources（state 为 missing），此时静默复用缓存不标警告
    const out = {
      state: "ready",
      fresh: false,
      stale: parsed.state !== "missing",
      at: Number(oldCache.at) || 0,
      items: oldCache.items,
    };
    if (oldCache.key !== undefined) out.key = oldCache.key;
    if (oldCache.issue !== undefined) out.issue = oldCache.issue;
    if (oldCache.lead !== undefined) out.lead = oldCache.lead;
    return out;
  }
  return { state: parsed.state === "missing" ? "unconfigured" : parsed.state, fresh: false, stale: false, at: 0, items: [] };
}

function toStoredChannel(ch) {
  if (!ch || (!ch.items.length && !(ch.lead && ch.lead.title))) return undefined;
  const out = { at: ch.at || 0, items: ch.items };
  if (ch.key) out.key = ch.key;
  if (ch.issue) out.issue = ch.issue;
  if (ch.lead) out.lead = ch.lead;
  return out;
}

function isMajorHot(item, threshold) {
  if (!item || item.heat < threshold) return false;
  // 双重高门槛：既要达到用户热度阈值，也要多源热议（或热度远超阈值 +25），杜绝单源噪声误报
  return item.participants >= 10 || item.heat >= threshold + 25;
}

function evaluateMajorNotice(hotCh, storage, settings, isRefresh) {
  const threshold = clamp(Math.round(Number(settings.major_heat) || 110), 60, 250);
  const prevSeen = Array.isArray(storage.seenMajorIds) ? storage.seenMajorIds : [];
  const seenSet = Object.create(null);
  for (let i = 0; i < prevSeen.length; i++) seenSet[String(prevSeen[i])] = true;
  let majorReady = storage.majorReady === true;
  let notice;

  if (isRefresh && hotCh.fresh && hotCh.items.length) {
    const majors = [];
    for (let i = 0; i < hotCh.items.length; i++) {
      if (isMajorHot(hotCh.items[i], threshold)) majors.push(hotCh.items[i]);
    }
    majors.sort(function (a, b) { return b.heat - a.heat; });

    if (!majorReady) {
      // 首次成功抓取时静默建立基线，避免装好插件立刻轰炸历史热点
      majorReady = true;
    } else if (settings.notify_major !== "false") {
      for (let i = 0; i < majors.length; i++) {
        if (!seenSet[majors[i].id]) {
          const top = majors[i];
          const textBody = "热度 " + Math.round(top.heat) + " · " + top.participants + " 源热议：" + (top.summary || top.latest || top.title);
          notice = {
            id: "aihot-major-" + (sanitizeId(top.id) || String(top.rank)),
            title: clip("AI 重磅 · " + top.title, 40),
            body: clip(textBody, 120),
            openPage: true,
          };
          break;
        }
      }
    }

    for (let i = 0; i < majors.length; i++) {
      if (!seenSet[majors[i].id]) {
        seenSet[majors[i].id] = true;
        prevSeen.push(majors[i].id);
      }
    }
  }

  return {
    threshold: threshold,
    majorReady: majorReady,
    seenMajorIds: prevSeen.slice(-MAX_SEEN_MAJOR),
    notice: notice,
  };
}

// ── 画布图元构造工具 ──

function txt(str, x, y, size, opts) {
  return Object.assign({ text: String(str), at: [x, y], size: size }, opts || {});
}

function rct(x, y, w, h, r, fill, opts) {
  return Object.assign({ rect: [x, y, w, h], r: r, fill: fill }, opts || {});
}

function buildSparkline(spark, x, y, w, h, strokeColor, areaAlpha) {
  if (!Array.isArray(spark) || spark.length < 2) return undefined;
  let lo = spark[0];
  let hi = spark[0];
  for (let i = 1; i < spark.length; i++) {
    if (spark[i] < lo) lo = spark[i];
    if (spark[i] > hi) hi = spark[i];
  }
  const span = Math.max(1, hi - lo);
  const coords = [];
  for (let i = 0; i < spark.length; i++) {
    const px = Math.round((x + (i / (spark.length - 1)) * w) * 10) / 10;
    const py = Math.round((y + h - ((spark[i] - lo) / span) * (h - 2) - 1) * 10) / 10;
    coords.push([px, py]);
  }
  return {
    points: coords,
    area: y + h,
    stroke: strokeColor,
    width: 1.5,
    cap: "round",
    fill: {
      linear: [[x, y], [x, y + h]],
      stops: [[0, strokeColor + (areaAlpha || "44")], [1, strokeColor + "00"]],
    },
  };
}

function buildTopBar(nodes, state) {
  // 顶栏左侧：圆角分段切换槽（三个标签各宽 50）
  nodes.push(rct(GUTTER, 4, 158, 24, 8, "$track"));
  for (let i = 0; i < TAB_DEFS.length; i++) {
    const t = TAB_DEFS[i];
    const tx = GUTTER + 2 + i * 52;
    const active = state.tab === t.key;
    if (active) {
      nodes.push(rct(tx, 6, 50, 20, 6, "$accent", { id: "tab_active", animate: SPRING_ANIM }));
    } else {
      nodes.push(rct(tx, 6, 50, 20, 6, "#00000000", {
        hover: { fill: "$card" },
        hit: { action: t.id },
      }));
    }
    nodes.push(txt(t.label, tx + 25, 20, 10.5, {
      align: "center",
      weight: active ? 700 : 500,
      fill: active ? "#FFFFFF" : "$muted",
    }));
  }

  // 顶栏中右：状态呼吸灯 + 站点真实时间
  const ch = state.cur;
  const isOld = ch.at > 0 && state.now - ch.at > STALE_MS && state.tab !== "daily";
  let dotColor = COLOR_OK;
  let metaText = "实时";
  if (ch.state === "unconfigured") {
    dotColor = "$dim";
    metaText = "待授权";
  } else if (ch.state !== "ready") {
    dotColor = COLOR_ERR;
    metaText = "离线";
  } else if (ch.stale || isOld) {
    dotColor = COLOR_GOLD;
    metaText = state.tab === "daily" && ch.issue ? "第" + ch.issue + "期" : ("旧 " + (fmtHHMM(ch.at, state.tzOff) || "缓存"));
  } else if (state.tab === "daily" && ch.issue) {
    metaText = "第" + ch.issue + "期";
  } else if (ch.at > 0) {
    metaText = fmtHHMM(ch.at, state.tzOff);
  }

  const dotOpts = ch.state === "ready" && !ch.stale && !isOld
    ? { loop: { kind: "pulse", period_ms: 2400 } }
    : undefined;
  nodes.push(Object.assign({ circle: [242, 16, 3], fill: dotColor }, dotOpts || {}));
  nodes.push(txt(metaText, 249, 20, 9.5, { fill: ch.stale || isOld ? COLOR_GOLD : "$muted", max_width: 58 }));

  // 顶栏最右：官网直达小按钮（命中 whitelist 免确认直开）
  nodes.push(rct(316, 4, 61, 24, 7, "$card", {
    hover: { fill: "$track", lift: 1, hint: "在浏览器打开 aihot.news" },
    hit: { open: "https://aihot.news" },
  }));
  nodes.push(txt("官网 ↗", 346.5, 20, 10, { align: "center", weight: 600, fill: "$text" }));
  nodes.push({ line: [GUTTER, 34, W - GUTTER, 34], stroke: "$track", width: 1 });
}

function buildEmptyCard(nodes, ch, tab) {
  nodes.push(rct(GUTTER, 54, INNER_W, 198, 12, "$card"));
  nodes.push({ circle: [W / 2, 114, 20], fill: "$track" });
  nodes.push(txt(ch.state === "unconfigured" ? "!" : "…", W / 2, 120, 18, { align: "center", weight: 700, fill: COLOR_HOT }));
  let title = "暂无可展示内容";
  let desc = "请稍后刷新，或点击下方按钮前往官网查看";
  if (ch.state === "unconfigured") {
    title = "尚未授权 aihot.news 数据源";
    desc = "打开「设置 → 插件 → 已安装 → 授权数据源」即可启用";
  } else if (ch.state === "offline" || ch.state === "error") {
    title = "暂时无法拉取最新动态";
    desc = "岛仔将自动退避重试，也可先点下方按钮直达官网";
  }
  nodes.push(txt(title, W / 2, 158, 13, { align: "center", weight: 700, fill: "$text", max_width: 330 }));
  nodes.push(txt(desc, W / 2, 180, 10.5, { align: "center", fill: "$muted", max_width: 330 }));
  const url = tab === "daily" ? "https://aihot.news/daily" : (tab === "latest" ? "https://aihot.news/?channel=firstParty" : "https://aihot.news/hot");
  nodes.push(rct(128, 200, 131, 28, 8, "$accent", {
    hover: { lift: 1, opacity: 0.9 },
    hit: { open: url },
  }));
  nodes.push(txt("前往 AIHOT 查看", W / 2, 218, 11, { align: "center", weight: 600, fill: "#FFFFFF" }));
}

function buildHotList(nodes, state, startIdx) {
  const items = state.cur.items.slice(startIdx, startIdx + PAGE_SIZE);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const y = 40 + i * 59;
    const major = isMajorHot(it, state.threshold);
    const badgeColor = it.rank === 1 ? COLOR_HOT : (it.rank === 2 ? COLOR_GOLD : (it.rank === 3 ? "$accent" : "$track"));
    const badgeText = it.rank <= 3 ? "#FFFFFF" : "$muted";

    // 先铺底层热区，保证 hover 底色不盖住文字
    nodes.push(rct(GUTTER, y, INNER_W, 54, 10, "$card", {
      id: "hcard-" + i,
      hover: { fill: "$track", lift: 1.5, hint: "查看综述与热度趋势" },
      hit: { action: "detail_" + (startIdx + i) },
    }));
    if (major) {
      nodes.push(rct(GUTTER, y + 9, 3, 36, 2, COLOR_HOT));
    }
    nodes.push(rct(20, y + 10, 20, 20, 6, badgeColor));
    nodes.push(txt(String(it.rank), 30, y + 24, 10.5, { align: "center", weight: 700, fill: badgeText }));

    nodes.push(txt(clip(it.title, 20), 48, y + 23, 12, { weight: 600, fill: "$text", max_width: 242 }));

    const trendTag = it.rising ? "飙升" : (it.trend === "up" && it.trendPct > 0 ? "↑" + Math.round(it.trendPct) + "%" : (it.trend === "down" && it.trendPct < 0 ? "↓" + Math.round(Math.abs(it.trendPct)) + "%" : ""));
    const srcText = it.sources.length ? it.sources[0] : "";
    const meta = [it.participants ? it.participants + " 源热议" : "", srcText].filter(Boolean).join(" · ") || "点击查看详情";
    let metaX = 48;
    if (trendTag) {
      const tagCol = it.trend === "down" ? COLOR_OK : COLOR_HOT;
      nodes.push(rct(48, y + 32, 34, 14, 4, tagCol + "26"));
      nodes.push(txt(trendTag, 65, y + 42.5, 8.5, { align: "center", weight: 700, fill: tagCol }));
      metaX = 87;
    }
    nodes.push(txt(meta, metaX, y + 42.5, 9.5, { fill: "$muted", max_width: 288 - metaX }));

    // 右侧：热度分 + 迷你面积曲线
    const heatCol = major ? COLOR_HOT : (it.rank <= 3 ? "$text" : "$muted");
    nodes.push(txt(it.heat > 0 ? it.heat.toFixed(1) : "—", 367, y + 21, 11, { align: "right", weight: 700, fill: heatCol }));
    const sparkNode = buildSparkline(it.spark, 298, y + 27, 68, 19, major ? COLOR_HOT : COLOR_BLUE, "40");
    if (sparkNode) nodes.push(sparkNode);
  }
}

function buildLatestList(nodes, state, startIdx) {
  const items = state.cur.items.slice(startIdx, startIdx + PAGE_SIZE);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const y = 40 + i * 59;
    const cat = CAT_MAP[it.category] || CAT_MAP.industry;
    nodes.push(rct(GUTTER, y, INNER_W, 54, 10, "$card", {
      id: "lcard-" + i,
      hover: { fill: "$track", lift: 1.5, hint: "查看摘要与推荐理由" },
      hit: { action: "detail_" + (startIdx + i) },
    }));
    nodes.push(rct(GUTTER, y + 10, 3, 34, 2, cat.color));
    nodes.push(rct(20, y + 11, 32, 16, 5, cat.color + "2A"));
    nodes.push(txt(cat.label, 36, y + 22.5, 9, { align: "center", weight: 700, fill: cat.color }));

    nodes.push(txt(clip(it.title, 20), 60, y + 23, 12, { weight: 600, fill: "$text", max_width: 262 }));
    const rel = fmtRelative(it.at, state.now, state.tzOff);
    const meta = [it.sourceName, rel].filter(Boolean).join(" · ");
    nodes.push(txt(meta, 60, y + 42.5, 9.5, { fill: "$muted", max_width: 262 }));

    const hiScore = it.score >= 76;
    nodes.push(rct(328, y + 17, 39, 20, 6, hiScore ? COLOR_GOLD + "28" : "$track"));
    nodes.push(txt(it.score > 0 ? it.score + "分" : "精选", 347.5, y + 30.5, 9.5, {
      align: "center",
      weight: 700,
      fill: hiScore ? COLOR_GOLD : "$muted",
    }));
  }
}

function buildDailyList(nodes, state) {
  const ch = state.cur;
  if (state.page === 0) {
    // 首页展示今日日报头条大卡 + 2 张版块精选卡
    const lead = ch.lead || { title: "AI 日报", summary: "", url: "https://aihot.news/daily" };
    nodes.push(rct(GUTTER, 40, INNER_W, 102, 12, "$card", {
      id: "dcard-lead",
      hover: { fill: "$track", lift: 1.5, hint: "查看今日头条全文导语" },
      hit: { action: "detail_lead" },
    }));
    nodes.push(rct(GUTTER, 52, 3, 78, 2, "$accent"));
    const tag = "头条" + (ch.key ? " · " + ch.key.slice(5) : "");
    nodes.push(rct(22, 50, 74, 17, 5, "$accent"));
    nodes.push(txt(tag, 59, 62, 9, { align: "center", weight: 700, fill: "#FFFFFF" }));
    nodes.push(txt(clip(lead.title, 25), 22, 87, 12.5, { weight: 700, fill: "$text", max_width: 342 }));
    nodes.push(txt(clip(lead.summary || "点击查看完整日报导语与阅读入口", 56), 22, 106, 10.5, {
      fill: "$muted",
      max_width: 342,
      lines: 2,
    }));

    const picks = ch.items.slice(0, DAILY_FIRST_PAGE_ITEMS);
    for (let i = 0; i < picks.length; i++) {
      const it = picks[i];
      const y = 150 + i * 61;
      nodes.push(rct(GUTTER, y, INNER_W, 55, 10, "$card", {
        hover: { fill: "$track", lift: 1.5 },
        hit: { action: "detail_" + i },
      }));
      nodes.push(rct(20, y + 11, 50, 16, 5, COLOR_BLUE + "26"));
      nodes.push(txt(clip(it.section || "精选", 4), 45, y + 22.5, 9, { align: "center", weight: 700, fill: COLOR_BLUE }));
      nodes.push(txt(clip(it.title, 19), 78, y + 23, 12, { weight: 600, fill: "$text", max_width: 288 }));
      nodes.push(txt(it.sourceName + " · 点击阅读摘要", 78, y + 42.5, 9.5, { fill: "$muted", max_width: 288 }));
    }
    return;
  }

  const startIdx = DAILY_FIRST_PAGE_ITEMS + (state.page - 1) * PAGE_SIZE;
  const items = ch.items.slice(startIdx, startIdx + PAGE_SIZE);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const y = 40 + i * 59;
    const isFlash = it.section === "快讯";
    const col = isFlash ? COLOR_GOLD : COLOR_BLUE;
    nodes.push(rct(GUTTER, y, INNER_W, 54, 10, "$card", {
      hover: { fill: "$track", lift: 1.5 },
      hit: { action: "detail_" + (startIdx + i) },
    }));
    nodes.push(rct(20, y + 11, 50, 16, 5, col + "26"));
    nodes.push(txt(clip(it.section || "精选", 4), 45, y + 22.5, 9, { align: "center", weight: 700, fill: col }));
    nodes.push(txt(clip(it.title, 19), 78, y + 23, 12, { weight: 600, fill: "$text", max_width: 288 }));
    nodes.push(txt(it.sourceName || "AIHOT 日报", 78, y + 42.5, 9.5, { fill: "$muted", max_width: 288 }));
  }
}

function findDetailItem(state) {
  const id = state.detailId;
  if (!id) return undefined;
  if (state.tab === "daily" && id === "lead" && state.cur.lead) {
    return { kind: "daily_lead", data: state.cur.lead };
  }
  for (let i = 0; i < state.cur.items.length; i++) {
    if (state.cur.items[i].id === id) return { kind: state.tab, data: state.cur.items[i] };
  }
  return undefined;
}

function buildDetailView(nodes, state, found) {
  const it = found.data;
  const isHot = found.kind === "hot";
  // 顶栏返回按钮与右上角徽章
  nodes.push(rct(GUTTER, 41, 64, 24, 7, "$track", {
    hover: { fill: "$card", lift: 1 },
    hit: { action: "back" },
  }));
  nodes.push(txt("← 返回", 42, 57, 10.5, { align: "center", weight: 600, fill: "$text" }));

  let badge = "AI 日报" + (state.cur.key ? " · " + state.cur.key : "");
  let badgeCol = "$accent";
  if (isHot) {
    badge = "No." + it.rank + " · 热度 " + it.heat.toFixed(1) + (it.participants ? " · " + it.participants + "源" : "");
    badgeCol = isMajorHot(it, state.threshold) ? COLOR_HOT : "$accent";
  } else if (found.kind === "latest") {
    const cat = CAT_MAP[it.category] || CAT_MAP.industry;
    badge = cat.label + (it.score > 0 ? " · " + it.score + " 分" : "");
    badgeCol = cat.color;
  } else if (it.section) {
    badge = it.section + (state.cur.issue ? " · 第" + state.cur.issue + "期" : "");
  }
  nodes.push(txt(badge, W - GUTTER, 57, 10, { align: "right", weight: 700, fill: badgeCol, max_width: 280 }));

  // 中部阅读卡
  nodes.push(rct(GUTTER, 72, INNER_W, 160, 12, "$card", { id: "detail-card", animate: SPRING_ANIM }));
  nodes.push(txt(it.title, 22, 96, 13, { weight: 700, fill: "$text", max_width: 343, lines: 2 }));
  nodes.push({ line: [22, 122, W - 22, 122], stroke: "$track", width: 1 });

  const bodyText = it.summary || it.reason || it.latest || "点击下方按钮在浏览器中阅读完整报道与引用来源。";
  const hasSpark = isHot && Array.isArray(it.spark) && it.spark.length >= 2;
  nodes.push(txt(clip(bodyText, hasSpark ? 105 : 150), 22, 142, 11, {
    fill: "$muted",
    max_width: 343,
    lines: hasSpark ? 3 : 5,
  }));

  if (hasSpark) {
    const sparkColor = isMajorHot(it, state.threshold) ? COLOR_HOT : COLOR_BLUE;
    const sp = buildSparkline(it.spark, 22, 186, 343, 24, sparkColor, "48");
    if (sp) nodes.push(sp);
    nodes.push(txt("近期热度趋势 · " + (it.sources.length ? it.sources.join(" / ") : "多源聚合"), 22, 223, 9.5, { fill: "$dim", max_width: 343 }));
  } else {
    const footInfo = it.reason
      ? "入选理由：" + it.reason
      : (it.sourceName ? "来源：" + it.sourceName : "来源：AIHOT 精选");
    nodes.push(txt(clip(footInfo, 42), 22, 222, 9.5, { fill: "$dim", max_width: 343 }));
  }

  // 底部双操作按钮：打开站内详情 / 复制摘要与链接
  const copyText = clip(it.title + "\n" + bodyText + "\n" + it.url, 1800);
  nodes.push(rct(GUTTER, 240, 210, 30, 8, "$accent", {
    hover: { lift: 1, opacity: 0.92 },
    hit: { open: it.url },
  }));
  nodes.push(txt("在 AIHOT 阅读", GUTTER + 105, 259.5, 11.5, { align: "center", weight: 700, fill: "#FFFFFF" }));

  nodes.push(rct(228, 240, 149, 30, 8, "$track", {
    hover: { fill: "$card", lift: 1 },
    hit: { copy: copyText },
  }));
  nodes.push(txt("复制摘要与链接", 302.5, 259.5, 11, { align: "center", weight: 600, fill: "$text" }));
}

function buildFooter(nodes, state, isDetail) {
  let leftText = "重磅提醒 ≥ " + state.threshold + " · 点卡片看详情";
  let leftColor = "$dim";
  if (state.cur.stale) {
    leftText = "当前展示缓存 · 宿主稍后自动重试";
    leftColor = COLOR_GOLD;
  } else if (isDetail) {
    leftText = "点击「在 AIHOT 阅读」直达站内全文";
  } else if (state.tab === "latest") {
    leftText = "官方一手精选 · 共 " + state.cur.items.length + " 条";
  } else if (state.tab === "daily") {
    leftText = (state.cur.key ? state.cur.key + " · " : "") + "共 " + state.cur.items.length + " 条精选";
  }
  nodes.push(txt(leftText, GUTTER, 297, 9.5, { fill: leftColor, max_width: 266 }));

  if (isDetail || state.totalPages <= 1) return;
  const hasPrev = state.page > 0;
  const hasNext = state.page < state.totalPages - 1;
  nodes.push(rct(288, 282, 24, 22, 6, hasPrev ? "$card" : "$track",
    hasPrev ? { hover: { fill: "$track" }, hit: { action: "page_prev" } } : undefined));
  nodes.push(txt("‹", 300, 297, 13, { align: "center", weight: 700, fill: hasPrev ? "$text" : "$dim" }));

  nodes.push(txt((state.page + 1) + " / " + state.totalPages, 332.5, 297, 10, {
    id: "page_num",
    roll: true,
    align: "center",
    weight: 600,
    fill: "$muted",
  }));

  nodes.push(rct(353, 282, 24, 22, 6, hasNext ? "$card" : "$track",
    hasNext ? { hover: { fill: "$track" }, hit: { action: "page_next" } } : undefined));
  nodes.push(txt("›", 365, 297, 13, { align: "center", weight: 700, fill: hasNext ? "$text" : "$dim" }));
}

function buildPinned(settings, hotCh, latestCh, threshold) {
  if (settings.pin_top === "false") return undefined;
  const top = hotCh.items.length ? hotCh.items[0] : (latestCh.items.length ? latestCh.items[0] : undefined);
  if (!top) return undefined;
  const isMajor = hotCh.items.length ? isMajorHot(top, threshold) : false;
  return {
    canvas: {
      width: 156,
      fit_width: true,
      nodes: [
        rct(0, 3, 22, 16, 5, isMajor ? COLOR_HOT : "$accent"),
        txt("AI", 11, 14.5, 9, { align: "center", weight: 700, fill: "#FFFFFF" }),
        txt(clip(top.title, 40), 27, 15, 11, {
          weight: 600,
          fill: "$text",
          max_width: 126,
          loop: { kind: "flow", period_ms: 9000 },
        }),
      ],
    },
  };
}

function totalPagesOf(tab, ch) {
  const n = ch.items.length;
  if (tab === "daily") {
    if (n <= DAILY_FIRST_PAGE_ITEMS) return 1;
    return 1 + Math.ceil((n - DAILY_FIRST_PAGE_ITEMS) / PAGE_SIZE);
  }
  return Math.max(1, Math.ceil(n / PAGE_SIZE));
}

function buildStatusSummary(tab, ch) {
  const label = tab === "latest" ? "AIHOT 一手" : (tab === "daily" ? "AIHOT 日报" : "AIHOT 热点");
  if (ch.state === "unconfigured") return { state: "idle", label: label, summary: "待授权 aihot.news" };
  if (ch.state !== "ready") return { state: "offline", label: label, summary: "数据源暂不可用" };
  const top = tab === "daily" && ch.lead ? ch.lead : ch.items[0];
  let summary = "共 " + ch.items.length + " 条";
  if (top) {
    summary = (tab === "hot" ? "#" + top.rank + " " : "") + clip(top.title, 26);
    if (tab === "hot" && top.heat > 0) summary += " · 热度 " + Math.round(top.heat);
  }
  const st = { state: "succeeded", label: label, summary: clip(summary, 60) };
  if (ch.stale) st.note = "数据源暂时拉取失败，当前展示上次缓存。";
  return st;
}

// ── 核心入口 ──

function run(input, isRefresh) {
  const safeInput = input && typeof input === "object" ? input : {};
  const settings = safeInput.settings || {};
  const sources = safeInput.sources || {};
  const storage = safeInput.storage && typeof safeInput.storage === "object" ? safeInput.storage : {};
  const actionId = safeInput.action && safeInput.action.id ? String(safeInput.action.id) : "";
  const tzOff = tzOffsetMinutes(safeInput.tz);
  let now = Number(safeInput.now) || Date.now();
  if (now > 0 && now < 1e12) now *= 1000;

  const hotCh = mergeChannel(parseHotSource(sources.hot), storage.hot);
  const latestCh = mergeChannel(parseLatestSource(sources.latest), storage.latest);
  const dailyCh = mergeChannel(parseDailySource(sources.daily), storage.daily);
  const channels = { hot: hotCh, latest: latestCh, daily: dailyCh };

  // 设置改动时以 default_tab 为准；未改动时保留用户当前浏览标签
  const defTab = settings.default_tab === "latest" || settings.default_tab === "daily" ? settings.default_tab : "hot";
  let tab = storage.defTab === defTab && channels[storage.tab] ? storage.tab : defTab;
  let page = Math.max(0, Math.round(Number(storage.page) || 0));
  let detailId = typeof storage.detailId === "string" ? storage.detailId : "";

  if (actionId === "tab_hot") { tab = "hot"; page = 0; detailId = ""; }
  else if (actionId === "tab_latest") { tab = "latest"; page = 0; detailId = ""; }
  else if (actionId === "tab_daily") { tab = "daily"; page = 0; detailId = ""; }
  else if (actionId === "page_prev") { page = Math.max(0, page - 1); detailId = ""; }
  else if (actionId === "page_next") { page = page + 1; detailId = ""; }
  else if (actionId === "back") { detailId = ""; }
  else if (actionId === "detail_lead") { detailId = "lead"; }
  else if (actionId.indexOf("detail_") === 0) {
    const idx = Number(actionId.slice(7));
    if (Number.isInteger(idx) && channels[tab].items[idx]) detailId = channels[tab].items[idx].id;
  }

  const cur = channels[tab];
  const totalPages = totalPagesOf(tab, cur);
  page = clamp(page, 0, totalPages - 1);

  const major = evaluateMajorNotice(hotCh, storage, settings, isRefresh);
  const state = { tab: tab, page: page, totalPages: totalPages, detailId: detailId, cur: cur, now: now, tzOff: tzOff, threshold: major.threshold };

  const nodes = [];
  buildTopBar(nodes, state);
  const detail = cur.state === "ready" ? findDetailItem(state) : undefined;
  if (cur.state !== "ready") {
    buildEmptyCard(nodes, cur, tab);
  } else if (detail) {
    buildDetailView(nodes, state, detail);
  } else if (tab === "hot") {
    buildHotList(nodes, state, page * PAGE_SIZE);
  } else if (tab === "latest") {
    buildLatestList(nodes, state, page * PAGE_SIZE);
  } else {
    buildDailyList(nodes, state);
  }
  buildFooter(nodes, state, Boolean(detail));

  const nextStorage = {
    v: CACHE_VER,
    defTab: defTab,
    tab: tab,
    page: page,
    detailId: detail ? detailId : "",
    majorReady: major.majorReady,
    seenMajorIds: major.seenMajorIds,
  };
  const sHot = toStoredChannel(hotCh);
  const sLatest = toStoredChannel(latestCh);
  const sDaily = toStoredChannel(dailyCh);
  if (sHot) nextStorage.hot = sHot;
  if (sLatest) nextStorage.latest = sLatest;
  if (sDaily) nextStorage.daily = sDaily;

  // 所有内部构造函数已避免产生 null，此处按需挂可选顶层键，免去整树递归深拷贝开销
  const out = {
    status: buildStatusSummary(tab, cur),
    canvas: { height: CANVAS_H, nodes: nodes },
    storage: nextStorage,
  };
  const pinned = buildPinned(settings, hotCh, latestCh, major.threshold);
  if (pinned) out.pinned = pinned;
  if (major.notice) out.notice = major.notice;
  return out;
}

function refresh(input) {
  return run(input, true);
}

function action(input) {
  return run(input, false);
}
