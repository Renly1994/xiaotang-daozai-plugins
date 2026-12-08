const WIDTH = 387;
const HEIGHT = 320;
const HEADER_HEIGHT = 33;
const CHAT_AREA_HEIGHT = 163;
const MODEL_BAR_Y = 199;
const INPUT_BOX_Y = 228;
const INPUT_BOX_H = 48;
const BTN_Y = 284;
const BTN_W = 116;
const BTN_H = 28;

const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 2400;
const LONG_ANSWER_CHARS = 600;
const COLLAPSE_PREVIEW_CHARS = 150;
const MAX_COPY_CHARS = 2000;
const MAX_REQUEST_BYTES = 8000;
const MAX_CANVAS_TEXT = 1850;
const MAX_ALERT_CHARS = 120;
const MAX_LABEL_CHARS = 40;
const MAX_ARCHIVES = 15;
const ARCHIVE_SOFT_BYTES = 72000;
const ACTIVE_HARD_BYTES = 64000;
const MAX_BUBBLE_LINES = 85;
const MAX_CANVAS_Y = 1700;

const PENDING_TIMEOUT_SEC = 26;
const AUTH_SUCCESS_SEC = 6;

const MIN_BUBBLE_W = 44;
const MAX_USER_BUBBLE_W = 268;
const MAX_AI_BUBBLE_W = 305;
const BUBBLE_PAD_X = 22;

const PRIMARY_BLUE = "#2F6FED";
const PRIMARY_BLUE_HOVER = "#245BD1";
const PENDING_BLUE = "#245BD1";

const DEFAULT_API_URL = "https://api.deepseek.com/chat/completions";
const PLUGIN_TITLE = "为什么不问一问神奇deepseek";
const DEFAULT_SYSTEM_PROMPT = "你是中文 AI 助手。先给明确结论，再补充必要理由或步骤。简单问题简短回答，复杂问题分点说明。实时问题优先联网查证，信息不足时直说，不编造事实。";
const TRUNCATION_NOTE = "……（超长回复仅保留前 2400 字 / 单屏展示上限）";
const WEEKDAYS_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

const DEEPSEEK_MODELS = {
  "deepseek-flash": { apiModel: "deepseek-flash", badge: "FLASH", label: "Flash", defaultThinking: "fast" },
  "deepseek-v4-pro": { apiModel: "deepseek-v4-pro", badge: "V4 PRO", label: "V4 Pro", defaultThinking: "fast" }
};

const THINKING_MODES = {
  auto: true,
  fast: true,
  low: true,
  deep: true
};

const HTTP_DIAGNOSTICS = {
  401: {
    kind: "401",
    message: "401 鉴权失败：密钥勿加 Bearer 和首尾空格，地址填完整 /chat/completions，改后请重授权"
  },
  402: {
    kind: "402",
    message: "HTTP 402 余额不足：账号额度已用完，请充值或更换 API Key"
  },
  403: {
    kind: "403",
    message: "HTTP 403 拒绝访问：API Key 权限不足、已停用或账户受限"
  },
  404: {
    kind: "404",
    message: "HTTP 404 地址或模型不存在：请确认授权 URL 含 /chat/completions 且模型名有效"
  },
  429: {
    kind: "429",
    message: "HTTP 429 请求限流：频率或并发超限，请稍后再试"
  }
};

const DIRTY_CHAR_RE = /[\r\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/;

function charLength(value) {
  if (value == null) return 0;
  const s = String(value);
  let count = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) i++;
    }
    count++;
  }
  return count;
}

function clampWithCheck(str, max) {
  if (max <= 0 || !str) return { text: "", truncated: Boolean(str) };
  if (str.length <= max) return { text: str, truncated: false };
  let end = max;
  const prev = str.charCodeAt(end - 1);
  if (prev >= 0xD800 && prev <= 0xDBFF) {
    const next = str.charCodeAt(end);
    if (next >= 0xDC00 && next <= 0xDFFF) end -= 1;
  }
  return { text: str.slice(0, end), truncated: true };
}

function clampChars(str, max) {
  return clampWithCheck(str, max).text;
}

function cleanRaw(value) {
  const s = String(value == null ? "" : value);
  if (!DIRTY_CHAR_RE.test(s)) return s.trim();
  return s.replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .trim();
}

function isSpaceCode(c) {
  return c <= 32 || c === 0x3000 || c === 0x00A0 || (c >= 0x2000 && c <= 0x200B);
}

function isCleanBounded(str, max) {
  if (typeof str !== "string" || !str.length || str.length > max) return false;
  if (isSpaceCode(str.charCodeAt(0)) || isSpaceCode(str.charCodeAt(str.length - 1))) {
    return false;
  }
  return !DIRTY_CHAR_RE.test(str);
}

function sanitizeMessageFast(raw, existingTruncated, maxChars) {
  if (typeof raw !== "string") {
    const cleaned = cleanRaw(raw);
    if (!cleaned) return null;
    const clamped = clampWithCheck(cleaned, maxChars);
    return { content: clamped.text, truncated: Boolean(existingTruncated) || clamped.truncated };
  }
  const len = raw.length;
  if (!len) return null;
  if (isSpaceCode(raw.charCodeAt(0)) || isSpaceCode(raw.charCodeAt(len - 1)) || DIRTY_CHAR_RE.test(raw)) {
    const cleaned = cleanRaw(raw);
    if (!cleaned) return null;
    const clamped = clampWithCheck(cleaned, maxChars);
    return { content: clamped.text, truncated: Boolean(existingTruncated) || clamped.truncated };
  }
  const clamped = clampWithCheck(raw, maxChars);
  if (!clamped.text) return null;
  return { content: clamped.text, truncated: Boolean(existingTruncated) || clamped.truncated };
}

function text(value, max) {
  if (isCleanBounded(value, max)) return value;
  return clampChars(cleanRaw(value), max);
}

function singleLine(value, max) {
  return clampChars(cleanRaw(value).replace(/\s+/g, " ").trim(), max);
}

function getNowInfo(input) {
  if (input && typeof input.now === "number" && isFinite(input.now)) {
    return { nowMs: input.now, nowSec: Math.floor(input.now / 1000) };
  }
  const ms = Date.now();
  return { nowMs: ms, nowSec: Math.floor(ms / 1000) };
}

function normalizeMessages(list) {
  const rev = [];
  if (Array.isArray(list)) {
    for (let i = list.length - 1; i >= 0 && rev.length < MAX_MESSAGES; i--) {
      const message = list[i];
      if (!message || (message.role !== "user" && message.role !== "assistant")) continue;
      const res = sanitizeMessageFast(message.content, message.truncated, MAX_MESSAGE_CHARS);
      if (!res) continue;
      const item = { role: message.role, content: res.content };
      if (res.truncated && message.role === "assistant") item.truncated = true;
      rev.push(item);
    }
  }
  rev.reverse();
  return rev;
}

function normalizeExpanded(raw) {
  const map = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (/^\d+$/.test(key) && raw[key] === true) {
        map[key] = true;
      }
    }
  }
  return map;
}

function fitArchiveTitle(rawTitle) {
  let title = (isCleanBounded(rawTitle, 18) && rawTitle.indexOf("\n") < 0 && rawTitle.indexOf("\t") < 0)
    ? rawTitle
    : singleLine(rawTitle, 18);
  if (title.length > 10) {
    while (title.length > 4 && measureLineWidth(title, 11.5) > 212) {
      title = clampChars(title, title.length - 2) + "…";
    }
  }
  return title;
}

function makeArchiveTitle(messages) {
  for (let i = 0; i < messages.length; i++) {
    if (messages[i].role === "user") {
      const title = fitArchiveTitle(messages[i].content);
      if (title) return title;
    }
  }
  if (messages.length) {
    const fallback = fitArchiveTitle(messages[0].content);
    if (fallback) return fallback;
  }
  return "未命名对话";
}

function isTrustedArchiveMessages(rawMsgs) {
  if (!Array.isArray(rawMsgs) || !rawMsgs.length || rawMsgs.length > MAX_MESSAGES) return false;
  for (let i = 0; i < rawMsgs.length; i++) {
    const m = rawMsgs[i];
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.length || m.content.length > MAX_MESSAGE_CHARS) {
      return false;
    }
  }
  return true;
}

function copyArchiveMessagesShallow(rawMsgs) {
  return rawMsgs;
}

function fastClampArchiveMessages(rawMsgs) {
  if (!Array.isArray(rawMsgs) || !rawMsgs.length) return [];
  const rev = [];
  for (let i = rawMsgs.length - 1; i >= 0 && rev.length < MAX_MESSAGES; i--) {
    const m = rawMsgs[i];
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string" || !m.content.length) {
      continue;
    }
    if (m.content.length <= MAX_MESSAGE_CHARS) {
      const entry = { role: m.role, content: m.content };
      if (m.truncated && m.role === "assistant") entry.truncated = true;
      rev.push(entry);
    } else {
      const clamped = clampWithCheck(m.content, MAX_MESSAGE_CHARS);
      if (!clamped.text) continue;
      const entry = { role: m.role, content: clamped.text };
      if ((m.truncated || clamped.truncated) && m.role === "assistant") entry.truncated = true;
      rev.push(entry);
    }
  }
  rev.reverse();
  return rev;
}

function normalizeArchives(raw) {
  const out = [];
  const seen = {};
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const id = singleLine(item.id, 24);
    if (!/^[a-z][a-z0-9_-]{0,23}$/.test(id) || seen[id]) continue;
    const hasCachedBytes = Number.isInteger(item.bytes) && item.bytes >= 0;
    if (hasCachedBytes && typeof item.title === "string" && item.title.length > 0 && item.title.length <= 18 && isTrustedArchiveMessages(item.messages)) {
      seen[id] = true;
      out.push({
        id: id,
        title: item.title,
        messages: copyArchiveMessagesShallow(item.messages),
        bytes: item.bytes
      });
      continue;
    }
    const msgs = fastClampArchiveMessages(item.messages);
    if (!msgs.length) continue;
    seen[id] = true;
    const title = fitArchiveTitle(item.title) || makeArchiveTitle(msgs);
    out.push({
      id: id,
      title: title,
      messages: msgs
    });
  }
  return out;
}

function syncNextArchiveId(archives, rawNextId) {
  let maxSeen = 0;
  const existing = {};
  for (let i = 0; i < archives.length; i++) {
    const id = archives[i].id;
    existing[id] = true;
    const m = /^a(\d+)$/.exec(id);
    if (m) {
      const n = Number(m[1]);
      if (n > maxSeen) maxSeen = n;
    }
  }
  let nextId = Number.isInteger(rawNextId) && rawNextId >= 1 ? rawNextId : 1;
  if (nextId <= maxSeen) nextId = maxSeen + 1;
  while (existing["a" + nextId]) nextId += 1;
  return nextId;
}

function normalizeArchivePrompt(raw, archives) {
  if (!raw || typeof raw !== "object") return null;
  const mode = raw.mode === "restore" ? "restore" : (raw.mode === "clear" ? "clear" : "");
  if (!mode) return null;
  const targetId = singleLine(raw.targetId, 24);
  if (mode === "restore" && !archives.some(function (a) { return a.id === targetId; })) return null;
  const rawEvict = Array.isArray(raw.evictIds) ? raw.evictIds : [];
  const evictIds = [];
  for (let i = 0; i < rawEvict.length; i++) {
    const id = singleLine(rawEvict[i], 24);
    if (id && id !== targetId && archives.some(function (a) { return a.id === id; }) && evictIds.indexOf(id) < 0) {
      evictIds.push(id);
    }
  }
  if (!evictIds.length) return null;
  return {
    mode: mode,
    targetId: targetId,
    reason: singleLine(raw.reason, 48) || "归档已达上限",
    evictIds: evictIds,
    evictTitle: fitArchiveTitle(raw.evictTitle) || "旧归档"
  };
}

function readState(saved, nowSec) {
  const source = saved && typeof saved === "object" ? saved : {};
  const archives = normalizeArchives(source.archives);
  const nextArchiveId = syncNextArchiveId(archives, Number(source.nextArchiveId));
  const activeArchiveId = singleLine(source.activeArchiveId, 24);
  const hasActiveArchive = Boolean(activeArchiveId && archives.some(function (a) { return a.id === activeArchiveId; }));
  const rawStart = Number(source.streamStart);
  const rawUntil = Number(source.streamUntil);
  const streamActive = Number.isInteger(rawStart) && Number.isInteger(rawUntil) &&
    rawStart >= 0 && rawUntil > rawStart && typeof nowSec === "number" && nowSec < rawUntil;
  const rawPendingSince = Number(source.pendingSince);
  const pending = Boolean(source.pending);
  const rawAuthOkUntil = Number(source.authOkUntil);
  const authOkUntil = Number.isFinite(rawAuthOkUntil) && typeof nowSec === "number" && nowSec < rawAuthOkUntil ? rawAuthOkUntil : 0;
  return {
    messages: normalizeMessages(source.messages),
    expanded: normalizeExpanded(source.expanded),
    archives: archives,
    nextArchiveId: nextArchiveId,
    activeArchiveId: hasActiveArchive ? activeArchiveId : "",
    archivePrompt: normalizeArchivePrompt(source.archivePrompt, archives),
    view: source.view === "archives" ? "archives" : "chat",
    draft: text(source.draft, 200),
    error: singleLine(source.error, MAX_ALERT_CHARS),
    errorKind: singleLine(source.errorKind, 24),
    pending: pending,
    pendingSince: pending && Number.isInteger(rawPendingSince) && rawPendingSince > 0 ? rawPendingSince : 0,
    authSeen: Boolean(source.authSeen),
    authOkUntil: authOkUntil,
    discardNextWrite: Boolean(source.discardNextWrite),
    model: singleLine(source.model, 80),
    baseConfig: singleLine(source.baseConfig, 170),
    streamStart: streamActive ? rawStart : 0,
    streamUntil: streamActive ? rawUntil : 0
  };
}

function normalizeModelChoice(value) {
  return Object.prototype.hasOwnProperty.call(DEEPSEEK_MODELS, value) ? value : "deepseek-flash";
}

function buildLatestReminder(input) {
  const today = input && typeof input.today === "string" ? input.today.trim() : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  let year = 0;
  let month = 0;
  let day = 0;
  let weekday = -1;

  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const utcDate = new Date(Date.UTC(year, month - 1, day));
      if (utcDate.getUTCFullYear() === year && utcDate.getUTCMonth() === month - 1 && utcDate.getUTCDate() === day) {
        weekday = utcDate.getUTCDay();
      }
    }
  }
  if (weekday < 0 && input && typeof input.now === "number" && isFinite(input.now)) {
    const offsetMins = input.tz && typeof input.tz.offset_minutes === "number" && isFinite(input.tz.offset_minutes)
      ? input.tz.offset_minutes
      : 480;
    const localDate = new Date(input.now + offsetMins * 60000);
    year = localDate.getUTCFullYear();
    month = localDate.getUTCMonth() + 1;
    day = localDate.getUTCDate();
    weekday = localDate.getUTCDay();
  }

  if (weekday < 0) return "";
  const mm = month < 10 ? "0" + month : String(month);
  const dd = day < 10 ? "0" + day : String(day);
  return year + "-" + mm + "-" + dd + "," + WEEKDAYS_ZH[weekday] + ",,Web,中文";
}

function readContext(input, state) {
  const settings = input && input.settings ? input.settings : {};
  const choice = normalizeModelChoice(singleLine(settings.model_choice, 80));
  const baseConfig = choice;
  const configuredModel = choice;

  const hasSavedModel = Boolean(state && state.model && Object.prototype.hasOwnProperty.call(DEEPSEEK_MODELS, state.model));
  const legacyCompatible = !state || !state.baseConfig;
  const configUnchanged = !state || legacyCompatible || state.baseConfig === baseConfig;
  const activeSelection = hasSavedModel && configUnchanged ? state.model : configuredModel;
  const profile = DEEPSEEK_MODELS[normalizeModelChoice(activeSelection)];

  const rawThinking = singleLine(settings.thinking_mode, 20) || "auto";
  const thinkingSetting = Object.prototype.hasOwnProperty.call(THINKING_MODES, rawThinking) ? rawThinking : "auto";
  const effectiveThinking = thinkingSetting === "auto" ? profile.defaultThinking : thinkingSetting;
  const rawWebSearch = singleLine(settings.web_search, 20) || "auto";
  const webSearchSetting = rawWebSearch === "off" ? "off" : "auto";
  const webSearchActive = webSearchSetting !== "off" && profile.apiModel === "deepseek-flash";
  const latestReminder = webSearchActive ? buildLatestReminder(input) : "";

  return {
    apiUrl: DEFAULT_API_URL,
    choice: choice,
    configuredModel: configuredModel,
    activeSelection: activeSelection,
    baseConfig: baseConfig,
    apiModel: profile.apiModel,
    modelBadge: profile.badge,
    shortModel: profile.label,
    thinkingMode: effectiveThinking,
    webSearchSetting: webSearchSetting,
    webSearchActive: webSearchActive,
    latestReminder: latestReminder,
    systemPrompt: text(settings.system_prompt, 500) || DEFAULT_SYSTEM_PROMPT
  };
}

function byteLength(value) {
  let size = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) size++;
    else if (code < 0x800) size += 2;
    else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < value.length) {
      size += 4;
      i++;
    } else size += 3;
  }
  return size;
}

function estimateStringBytes(s) {
  if (!s) return 0;
  const len = s.length;
  if (len <= 256) return byteLength(s);
  const samples = 64;
  let sampleBytes = 0;
  const step = len / samples;
  for (let k = 0; k < samples; k++) {
    const c = s.charCodeAt(Math.floor(k * step));
    sampleBytes += c < 0x80 ? 1 : (c < 0x800 ? 2 : (c >= 0xD800 && c <= 0xDFFF ? 2 : 3));
  }
  return Math.round((sampleBytes / samples) * len);
}

function estimateMessagesBytes(messages) {
  let total = 2;
  for (let i = 0; i < messages.length; i++) {
    total += 32 + estimateStringBytes(messages[i].content);
  }
  return total;
}

function rawMessagesMinBytes(messages) {
  let total = 2;
  for (let i = 0; i < messages.length; i++) {
    total += 32 + messages[i].content.length;
  }
  return total;
}

function estimateArchiveBytesExact(a) {
  if (Number.isInteger(a.bytes) && a.bytes >= 0) return a.bytes;
  a.bytes = 48 + estimateStringBytes(a.title) + estimateMessagesBytes(a.messages);
  return a.bytes;
}

function checkStorageExceedsSoftLimit(cleanStorage) {
  let running = 256 + estimateStringBytes(cleanStorage.draft) + estimateStringBytes(cleanStorage.error);
  running += estimateMessagesBytes(cleanStorage.messages);
  if (running > ARCHIVE_SOFT_BYTES) return true;
  for (let i = 0; i < cleanStorage.archives.length; i++) {
    running += estimateArchiveBytesExact(cleanStorage.archives[i]);
    if (running > ARCHIVE_SOFT_BYTES) return true;
  }
  return false;
}

function estimateStorageBytes(cleanStorage) {
  let total = 256 + estimateStringBytes(cleanStorage.draft) + estimateStringBytes(cleanStorage.error);
  total += estimateMessagesBytes(cleanStorage.messages);
  for (let i = 0; i < cleanStorage.archives.length; i++) {
    total += estimateArchiveBytesExact(cleanStorage.archives[i]);
  }
  return total;
}

function buildPayload(model, messages, thinkingMode, webSearchActive) {
  const body = { model: model, messages: messages, stream: false };
  if (thinkingMode === "fast") {
    body.thinking = { type: "disabled" };
  } else if (thinkingMode === "low") {
    body.thinking = { type: "enabled" };
    body.reasoning_effort = "low";
  } else if (thinkingMode === "deep") {
    body.thinking = { type: "enabled" };
    body.reasoning_effort = "high";
  }
  if (webSearchActive) {
    body.tools = [
      { type: "deepseek_web_search" },
      { type: "deepseek_read_url" }
    ];
  }
  return body;
}

function assembleChatMessages(sysMsg, history, latestReminder) {
  if (!latestReminder || !history.length || history[history.length - 1].role !== "user") {
    return [sysMsg].concat(history);
  }
  const prefix = history.slice(0, -1);
  const lastUser = history[history.length - 1];
  return [sysMsg].concat(prefix, [{ role: "latest_reminder", content: latestReminder }, lastUser]);
}

function requestBody(messages, context) {
  let history = messages.slice(-10).map(function (message) {
    return { role: message.role, content: text(message.content, 1600) };
  });
  while (history.length > 1 && history[0].role === "assistant") {
    history = history.slice(1);
  }
  let sysMsg = { role: "system", content: context.systemPrompt };
  const reminder = context.webSearchActive ? context.latestReminder : "";
  let body = buildPayload(context.apiModel, assembleChatMessages(sysMsg, history, reminder), context.thinkingMode, context.webSearchActive);

  while (history.length > 1 && byteLength(JSON.stringify(body)) > MAX_REQUEST_BYTES) {
    if (history.length > 2 && history[0].role === "user" && history[1].role === "assistant") {
      history = history.slice(2);
    } else {
      history = history.slice(1);
    }
    while (history.length > 1 && history[0].role === "assistant") {
      history = history.slice(1);
    }
    body = buildPayload(context.apiModel, assembleChatMessages(sysMsg, history, reminder), context.thinkingMode, context.webSearchActive);
  }

  if (byteLength(JSON.stringify(body)) > MAX_REQUEST_BYTES) {
    sysMsg = { role: "system", content: text(context.systemPrompt, 200) };
    body = buildPayload(context.apiModel, assembleChatMessages(sysMsg, history, reminder), context.thinkingMode, context.webSearchActive);
  }

  while (history.length > 0 && byteLength(JSON.stringify(body)) > MAX_REQUEST_BYTES) {
    const last = history[history.length - 1];
    if (last.content.length > 80) {
      last.content = text(last.content, Math.max(40, Math.floor(last.content.length * 0.65)));
    } else if (sysMsg.content.length > 24) {
      sysMsg.content = text(sysMsg.content, Math.floor(sysMsg.content.length * 0.5));
    } else {
      last.content = text(last.content, Math.max(1, last.content.length - 10));
      if (last.content.length <= 1) break;
    }
    body = buildPayload(context.apiModel, assembleChatMessages(sysMsg, history, reminder), context.thinkingMode, context.webSearchActive);
  }

  return body;
}

function extractErrorMessage(body) {
  if (!body || typeof body !== "object") return "";
  if (body.error) {
    if (typeof body.error === "string") return body.error;
    if (typeof body.error.message === "string") return body.error.message;
    if (typeof body.error.code === "string") return body.error.code;
  }
  if (typeof body.message === "string") return body.message;
  if (typeof body.msg === "string") return body.msg;
  if (typeof body.detail === "string") return body.detail;
  return "";
}

function extractReply(body) {
  if (!body || typeof body !== "object") return { error: "接口返回格式无效" };
  if (body.error) {
    const detail = extractErrorMessage(body);
    return { error: singleLine(detail, MAX_ALERT_CHARS) || "模型接口返回错误" };
  }
  const choice = Array.isArray(body.choices) ? body.choices[0] : null;
  const message = choice && choice.message ? choice.message : null;
  const contentValue = message ? message.content : "";
  let content = "";
  if (typeof contentValue === "string") content = contentValue;
  else if (Array.isArray(contentValue)) {
    content = contentValue.map(function (part) {
      return part && typeof part.text === "string" ? part.text : "";
    }).join("");
  }
  const cleanedContent = cleanRaw(content);
  const cleanedReasoning = cleanRaw(message && message.reasoning_content);
  const chosen = cleanedContent || cleanedReasoning;
  if (!chosen) {
    if (choice && choice.finish_reason === "content_filter") {
      return { error: "回答因内容安全策略被过滤，请调整问题" };
    }
    return { error: "未收到文字回答，请检查模型名、思考模式与接口地址" };
  }
  const wasTruncated = charLength(chosen) > MAX_MESSAGE_CHARS;
  return {
    answer: clampChars(chosen, MAX_MESSAGE_CHARS),
    truncated: wasTruncated
  };
}

function diagnoseHttpCode(code, rawErr, context) {
  if (Object.prototype.hasOwnProperty.call(HTTP_DIAGNOSTICS, code)) {
    return HTTP_DIAGNOSTICS[code];
  }
  if (code === 400 || code === 422) {
    return {
      kind: "400",
      message: singleLine("HTTP " + code + " 参数错误：请核对模型「" + context.shortModel + "」，如非官方直连请在设置关闭联网", MAX_ALERT_CHARS)
    };
  }
  if (code >= 500) {
    return {
      kind: "5xx",
      message: "服务端异常 (HTTP " + code + ")：模型服务繁忙，请稍后重试"
    };
  }
  if (/超时|timeout|timed out|deadline/i.test(rawErr)) {
    return {
      kind: "timeout",
      message: "请求超时（超 20 秒）：请在设置保持「快速直答」或关闭联网搜索后重试"
    };
  }
  return {
    kind: "net",
    message: rawErr ? singleLine("请求失败：" + rawErr, MAX_ALERT_CHARS) : "请求失败，请检查网络、授权 URL 与 API Key"
  };
}

function diagnoseWriteError(write, context) {
  const rawErr = singleLine(
    (write && write.error) || extractErrorMessage(write && write.body),
    MAX_ALERT_CHARS
  );
  let code = write && typeof write.status === "number" && write.status >= 400 ? write.status : 0;
  if (!code && rawErr) {
    const httpMatch = /\b([45]\d{2})\b/.exec(rawErr);
    if (httpMatch) code = Number(httpMatch[1]);
    else if (/Authentication Fails|invalid_api_key|unauthorized/i.test(rawErr)) code = 401;
  }
  const diag = diagnoseHttpCode(code, rawErr, context);
  return {
    kind: diag.kind,
    message: singleLine(diag.message, MAX_ALERT_CHARS)
  };
}

function glyphWidth(character, fontSize) {
  const code = character.codePointAt(0);
  if (code > 0x2E7F) return fontSize * 1.02;
  if (character === " ") return fontSize * 0.34;
  if ("ilI.,:;'!|".indexOf(character) >= 0) return fontSize * 0.38;
  if ("jtf r".indexOf(character) >= 0 && character !== " ") return fontSize * 0.48;
  if ("MW@%&".indexOf(character) >= 0) return fontSize * 0.92;
  if ("mw".indexOf(character) >= 0) return fontSize * 0.85;
  if ("GOQDCUHNRBPKS".indexOf(character) >= 0) return fontSize * 0.78;
  if ("AEFJTVXYZ".indexOf(character) >= 0) return fontSize * 0.70;
  if (code >= 65 && code <= 90) return fontSize * 0.74;
  return fontSize * 0.62;
}

function measureLineWidth(line, fontSize) {
  const s = String(line || "");
  let width = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    let ch = s[i];
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      ch = s.slice(i, i + 2);
      i++;
    }
    width += glyphWidth(ch, fontSize);
  }
  return width;
}

function wrap(textValue, maxWidth, fontSize, maxLines) {
  const paragraphs = String(textValue || "").split("\n");
  const lines = [];
  let truncated = false;
  const limit = typeof maxLines === "number" && maxLines > 0 ? maxLines : 255;
  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p];
    if (!para.length) {
      if (lines.length < limit) lines.push("");
      continue;
    }
    let line = "";
    let width = 0;
    for (let i = 0; i < para.length; i++) {
      const c = para.charCodeAt(i);
      let character = para[i];
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < para.length) {
        const next = para.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          character = para.slice(i, i + 2);
          i++;
        }
      }
      const nextWidth = glyphWidth(character, fontSize);
      if (line && width + nextWidth > maxWidth) {
        lines.push(line.replace(/\s+$/, ""));
        if (lines.length >= limit) {
          truncated = true;
          break;
        }
        line = character === " " ? "" : character;
        width = character === " " ? 0 : nextWidth;
      } else {
        line += character;
        width += nextWidth;
      }
    }
    if (truncated) break;
    if (line) lines.push(line.replace(/\s+$/, ""));
    if (lines.length >= limit && p < paragraphs.length - 1) {
      truncated = true;
      break;
    }
  }
  if (truncated && lines.length) {
    const last = lines[lines.length - 1];
    const lastLen = charLength(last);
    lines[lines.length - 1] = clampChars(last, Math.max(0, lastLen - 1)) + "…";
  }
  return { lines: lines, truncated: truncated };
}

function matchFenceOpen(rawLine) {
  const m = /^ {0,3}(?:(`{3,})([^`]*)|(~{3,})(.*))$/.exec(rawLine);
  if (!m) return null;
  const marker = m[1] || m[3];
  return { ch: marker.charAt(0), len: marker.length };
}

function isFenceClose(rawLine, fence) {
  if (!fence) return false;
  const m = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(rawLine);
  if (!m) return false;
  return m[1].charAt(0) === fence.ch && m[1].length >= fence.len;
}

function isTableSeparatorRow(rawLine) {
  return /^\|(?:\s*:?-+:?\s*\|)+\s*$/.test(rawLine.trim()) ||
    /^\|[\s:|-]+\|?$/.test(rawLine.trim()) && rawLine.indexOf("-") >= 0;
}

function collapsePreview(content, maxChars) {
  const rawLines = String(content || "").split("\n");
  const chosen = [];
  let used = 0;
  let fence = null;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    const lineChars = charLength(rawLine);
    const trimmed = rawLine.trim();
    const isTable = trimmed.indexOf("|") === 0;
    const fenceOpen = !fence ? matchFenceOpen(rawLine) : null;
    const fenceClose = fence ? isFenceClose(rawLine, fence) : false;

    if (chosen.length === 0 && lineChars > maxChars) {
      const clipped = clampChars(rawLine, Math.max(20, maxChars - 1)) + "…";
      chosen.push(clipped);
      if (fenceOpen) fence = fenceOpen;
      break;
    }

    const closeReserve = fence && !fenceClose ? fence.len + 1 : 0;
    const nextCost = lineChars + (chosen.length > 0 ? 1 : 0);
    if (used + nextCost + closeReserve > maxChars) {
      const avail = maxChars - used - (chosen.length > 0 ? 1 : 0) - closeReserve;
      if (isTable && chosen.length >= 2 && isTableSeparatorRow(chosen[chosen.length - 1]) && chosen[chosen.length - 2].trim().indexOf("|") === 0) {
        if (avail >= 8) {
          chosen.push(clampChars(rawLine, avail - 1) + "…");
        } else {
          chosen.pop();
          chosen.pop();
        }
      } else if (fence && !fenceClose && avail >= 8) {
        chosen.push(clampChars(rawLine, avail - 1) + "…");
      } else if (!fenceOpen && !isTable && avail >= 10) {
        chosen.push(clampChars(rawLine, avail - 1) + "…");
      }
      break;
    }

    chosen.push(rawLine);
    used += nextCost;
    if (fenceOpen) fence = fenceOpen;
    else if (fenceClose) fence = null;
  }

  if (fence) {
    const closing = fence.ch.repeat(fence.len);
    if (chosen.length === 1) {
      chosen.push("…");
    }
    chosen.push(closing);
  }
  let out = chosen.join("\n").replace(/\n+$/, "");
  if (!fence && out.slice(-1) !== "…") {
    out += "\n…";
  }
  return out;
}

function countNodeTextChars(node) {
  if (!node || typeof node !== "object") return 0;
  let total = 0;
  if (typeof node.text === "string") total += node.text.length;
  if (node.hover && typeof node.hover.hint === "string") total += node.hover.hint.length;
  if (node.hover && Array.isArray(node.hover.details)) {
    for (let i = 0; i < node.hover.details.length; i++) {
      if (typeof node.hover.details[i] === "string") total += node.hover.details[i].length;
    }
  }
  if (Array.isArray(node.group)) {
    for (let i = 0; i < node.group.length; i++) {
      total += countNodeTextChars(node.group[i]);
    }
  }
  return total;
}

function countTreeTextChars(nodes) {
  let total = 0;
  for (let i = 0; i < nodes.length; i++) total += countNodeTextChars(nodes[i]);
  return total;
}

function diagnosticLines(state) {
  if (state.errorKind === "401" || state.errorKind === "auth") {
    return [
      "1. 密钥只填 sk-... 纯密钥，勿加 Bearer 和空格",
      "2. 授权地址需含完整 /chat/completions 路径",
      "3. 换地址需重授权且不清空旧会话，建议重填保存"
    ];
  }
  if (state.errorKind === "timeout") {
    return [
      "1. 岛仔单次请求限 20 秒，深思或复杂联网易超时",
      "2. 在设置保持「快速直答」，必要时关闭联网",
      "3. 或切换为 Flash 模型缩短单轮检索提问"
    ];
  }
  if (state.errorKind === "400" || state.errorKind === "404") {
    return [
      "1. 核对授权接口 URL 是否含 /chat/completions",
      "2. 如使用中转接口，请在设置关闭「联网搜索」"
    ];
  }
  return wrap(state.error, WIDTH - 38, 10.5, 2).lines.filter(Boolean);
}

function isSoftErrorKind(kind) {
  return kind === "empty" || kind === "busy" || kind === "done";
}

function pushSoftHint(rows, y, state) {
  const lines = wrap(state.error, WIDTH - 60, 10.5, 2).lines.filter(Boolean);
  const boxH = Math.max(26, 14 + lines.length * 15);
  rows.push({ rect: [8, y, WIDTH - 16, boxH], r: 9, fill: "$track" });
  rows.push({ circle: [21, y + boxH / 2, 3], fill: "$accent" });
  for (let i = 0; i < lines.length; i++) {
    rows.push({
      text: lines[i],
      at: [32, y + (lines.length === 1 ? boxH / 2 + 4 : 15 + i * 15)],
      size: 10.5,
      max_width: WIDTH - 46,
      fill: "$muted"
    });
  }
  return y + boxH + 8;
}

function pushErrorBanner(rows, y, state) {
  const tips = diagnosticLines(state);
  if (!tips.length) tips.push("请求失败，请检查网络与授权设置");
  const title = state.errorKind === "401" ? "401 鉴权失败排查"
    : (state.errorKind === "auth" ? "请先完成 HTTPS 授权" : "请求遇到问题");
  const boxH = 34 + tips.length * 16;
  const card = { rect: [8, y, WIDTH - 16, boxH], r: 12, fill: "$card" };
  if (state.errorKind === "401" || state.errorKind === "404" || state.errorKind === "auth") {
    card.hit = { copy: DEFAULT_API_URL };
    card.hover = { fill: "$track", hint: "点击复制 DeepSeek 接口地址" };
  }
  rows.push(card);
  rows.push({ circle: [22, y + 17, 3.5], fill: "$accent" });
  rows.push({ text: title, at: [32, y + 21], size: 11.5, weight: 700, max_width: 320, fill: "$accent" });
  for (let i = 0; i < tips.length; i++) {
    rows.push({ text: tips[i], at: [18, y + 40 + i * 16], size: 10.5, max_width: WIDTH - 36, fill: "$text" });
  }
  return y + boxH + 8;
}

function pushArchivePromptBanner(rows, y, prompt) {
  const desc = singleLine("继续将移除「" + prompt.evictTitle + "」" + (prompt.evictIds.length > 1 ? "等" + prompt.evictIds.length + "条" : "") + "，或先手动清理", 34);
  const boxH = 74;
  rows.push({
    rect: [8, y, WIDTH - 16, boxH],
    r: 12,
    fill: "$card",
    stroke: "$accent",
    width: 1
  });
  rows.push({ circle: [22, y + 15, 3.5], fill: "$accent" });
  rows.push({
    text: singleLine(prompt.reason, 28),
    at: [32, y + 19],
    size: 11.5,
    weight: 700,
    max_width: 330,
    fill: "$accent"
  });
  rows.push({
    text: desc,
    at: [18, y + 36],
    size: 10,
    max_width: WIDTH - 36,
    fill: "$text"
  });

  const btns = [
    { id: "confirm_archive_replace", label: "确认替换", x: 20, primary: true },
    { id: "open_archives_clean", label: "去清理", x: 139, primary: false },
    { id: "cancel_archive_replace", label: "取消", x: 258, primary: false }
  ];
  for (let i = 0; i < btns.length; i++) {
    const b = btns[i];
    rows.push({
      rect: [b.x, y + 44, 108, 22],
      r: 8,
      fill: b.primary ? PRIMARY_BLUE : "$track",
      hit: { action: b.id },
      hover: b.primary ? { fill: PRIMARY_BLUE_HOVER } : { opacity: 0.8 }
    });
    rows.push({
      text: b.label,
      at: [b.x + 54, y + 58.5],
      size: 10,
      weight: b.primary ? 700 : 600,
      align: "center",
      max_width: 96,
      fill: b.primary ? "#FFFFFF" : "$text"
    });
  }
  return y + boxH + 8;
}

function pushEmptyCard(rows, context, authorized, topY) {
  const y0 = typeof topY === "number" ? topY : 4;
  if (!authorized) {
    rows.push(
      { rect: [8, y0, WIDTH - 16, 132], r: 14, fill: "$card" },
      { circle: [24, y0 + 17, 5], fill: "$accent" },
      { text: "首次连接：完成 HTTPS 授权", at: [35, y0 + 21], size: 13, weight: 700, max_width: 320, fill: "$text" },
      { text: "1. 点上方的「复制地址」，粘贴到授权窗口", at: [18, y0 + 44], size: 10, max_width: 348, fill: "$muted" },
      { text: "2. API Key 只填纯 sk-...，勿加 Bearer 和空格", at: [18, y0 + 61], size: 10, max_width: 348, fill: "$muted" },
      { text: "3. 授权后即可直接提问，会话保存在本机", at: [18, y0 + 78], size: 10, max_width: 348, fill: "$muted" },
      { line: [18, y0 + 91, WIDTH - 18, y0 + 91], stroke: "$track", width: 1 },
      { text: "当前模型 " + context.modelBadge + (context.webSearchActive ? "（默认联网）" : "") + " · 换地址需重授权，旧会话保留", at: [18, y0 + 111], size: 9.5, weight: 650, max_width: 348, fill: "$accent" }
    );
    return;
  }

  rows.push(
    { circle: [WIDTH / 2, 56, 11], fill: "$track" },
    { circle: [WIDTH / 2, 56, 5], fill: "$accent" },
    { text: PLUGIN_TITLE, at: [WIDTH / 2, 86], size: 13.5, weight: 700, align: "center", max_width: 340, fill: "$text" },
    { text: "输入问题后按回车发送", at: [WIDTH / 2, 106], size: 10, align: "center", max_width: 300, fill: "$muted" }
  );
}

function pushAuthOkHint(rows, y) {
  const textLines = ["授权已生效，可以直接提问了"];
  rows.push({ rect: [8, y, WIDTH - 16, 26], r: 9, fill: "$track" });
  rows.push({ circle: [21, y + 13, 3], fill: PRIMARY_BLUE });
  rows.push({ text: textLines[0], at: [32, y + 17], size: 10.5, weight: 650, max_width: WIDTH - 46, fill: "$text" });
  return y + 34;
}

function fitLinesWithinBudget(lines, budgetChars) {
  const fitted = [];
  let used = 0;
  let wasCut = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (used + line.length <= budgetChars) {
      fitted.push(line);
      used += line.length;
    } else {
      const avail = budgetChars - used;
      if (avail > 2) {
        fitted.push(clampChars(line, avail - 1) + "…");
      } else {
        wasCut = true;
      }
      break;
    }
  }
  if (wasCut && fitted.length) {
    while (fitted.length > 1 && !fitted[fitted.length - 1]) fitted.pop();
    const prev = fitted[fitted.length - 1];
    if (prev && prev.slice(-1) !== "…") {
      const len = charLength(prev);
      fitted[fitted.length - 1] = (len > 1 ? clampChars(prev, len - 1) : "") + "…";
    }
  }
  if (!fitted.length && budgetChars > 1 && lines.length) {
    fitted.push(clampChars(lines[0], Math.max(1, budgetChars - 1)) + "…");
  }
  return fitted;
}

function computeBubbleWidth(lines, maxBoxW) {
  let maxLineW = 0;
  for (let i = 0; i < lines.length; i++) {
    const w = measureLineWidth(lines[i], 11.5);
    if (w > maxLineW) maxLineW = w;
  }
  return Math.max(MIN_BUBBLE_W, Math.min(maxBoxW, Math.ceil(maxLineW * 1.06) + BUBBLE_PAD_X));
}

function pushPendingBubble(rows, y) {
  const boxW = 106;
  const boxH = 30;
  const dotBase = [20, y + 14];
  rows.push({ circle: [dotBase[0], dotBase[1], 10], fill: "$track" });
  rows.push({ circle: [dotBase[0], dotBase[1], 4.5], fill: "$accent", loop: { kind: "pulse", period_ms: 1400 } });
  rows.push({ rect: [36, y, boxW, boxH], r: 12, fill: "$track" });
  rows.push({ text: "思考中…", at: [46, y + 19], size: 11.5, max_width: boxW - 20, fill: "$accent" });
  return y + 38;
}

function buildModelBarNodes(context) {
  const pills = [
    { id: "set_model_flash", label: "Flash", active: context.activeSelection === "deepseek-flash", x: 48, w: 70 },
    { id: "set_model_pro", label: "V4 Pro", active: context.activeSelection === "deepseek-v4-pro", x: 126, w: 78 }
  ];

  const nodes = [
    { line: [10, MODEL_BAR_Y - 2, WIDTH - 10, MODEL_BAR_Y - 2], stroke: "$track", width: 1 },
    { text: "模型", at: [14, MODEL_BAR_Y + 15], size: 10.5, weight: 650, max_width: 30, fill: "$muted" }
  ];

  for (let i = 0; i < pills.length; i++) {
    const p = pills[i];
    nodes.push({
      rect: [p.x, MODEL_BAR_Y + 1, p.w, 21],
      r: 10,
      fill: p.active ? PRIMARY_BLUE : "$track",
      hit: { action: p.id },
      hover: p.active ? { fill: PRIMARY_BLUE_HOVER } : { opacity: 0.88 }
    });
    nodes.push({
      text: p.label,
      at: [p.x + p.w / 2, MODEL_BAR_Y + 15],
      size: 10,
      weight: p.active ? 700 : 500,
      align: "center",
      max_width: p.w - 10,
      fill: p.active ? "#FFFFFF" : "$text"
    });
  }

  const thinkingText = context.thinkingMode === "fast" ? "直答"
    : (context.thinkingMode === "low" ? "轻思" : "深思");
  const modeRightText = context.webSearchActive ? "联网·" + thinkingText : thinkingText;
  nodes.push({
    text: modeRightText,
    at: [WIDTH - 14, MODEL_BAR_Y + 15],
    size: 10,
    align: "right",
    max_width: 90,
    fill: context.webSearchActive ? "$accent" : "$muted"
  });
  return nodes;
}

function buildInputAndButtonsNodes(state) {
  const sendFill = state.pending ? PENDING_BLUE : PRIMARY_BLUE;
  const left1 = Math.floor((WIDTH - BTN_W * 2 - 16) / 2);
  const left2 = left1 + BTN_W + 16;

  const sendBtn = {
    rect: [left1, BTN_Y, BTN_W, BTN_H],
    r: 10,
    fill: sendFill
  };
  if (!state.pending) {
    sendBtn.hit = { action: "ask" };
    sendBtn.hover = { fill: PRIMARY_BLUE_HOVER };
  }

  return [
    {
      rect: [10, INPUT_BOX_Y, WIDTH - 20, INPUT_BOX_H],
      r: 10,
      fill: "$track",
      stroke: "$dim",
      width: 1.3
    },
    sendBtn,
    {
      text: state.pending ? "发送中…" : "发送",
      at: [left1 + BTN_W / 2, BTN_Y + 18.5],
      size: 11.5,
      weight: 700,
      align: "center",
      max_width: BTN_W - 12,
      fill: "#FFFFFF"
    },
    {
      rect: [left2, BTN_Y, BTN_W, BTN_H],
      r: 10,
      fill: "$track",
      stroke: "$dim",
      width: 1.2,
      hit: { action: "clear" },
      hover: { opacity: 0.78 }
    },
    {
      text: "新对话",
      at: [left2 + BTN_W / 2, BTN_Y + 18.5],
      size: 11.5,
      weight: 600,
      align: "center",
      max_width: BTN_W - 12,
      fill: "$text"
    }
  ];
}

function buildHeaderNodes(state, context, authorized) {
  const rounds = state.messages.filter(function (message) { return message.role === "user"; }).length;
  const isArchives = state.view === "archives";
  const statusRight = isArchives
    ? "共 " + state.archives.length + " 条"
    : (state.pending ? "思考中"
    : (state.error ? "需处理"
    : (!authorized ? "待授权"
    : (rounds ? rounds + " 轮" : context.shortModel))));

  const btnW = isArchives ? 72 : (state.archives.length > 0 ? 64 : 52);
  const btnX = WIDTH - 10 - btnW;
  const btnLabel = isArchives ? "返回对话" : (state.archives.length > 0 ? "归档 " + state.archives.length : "归档");

  return [
    { circle: [16, 17, 4], fill: "$accent" },
    { text: isArchives ? "历史归档" : PLUGIN_TITLE, at: [26, 21], size: 11.5, weight: 700, max_width: 190, fill: "$text" },
    {
      text: statusRight,
      at: [btnX - 8, 21],
      size: 10,
      align: "right",
      max_width: 82,
      fill: state.pending || state.error || (!isArchives && !authorized) ? "$accent" : "$muted"
    },
    {
      rect: [btnX, 6, btnW, 21],
      r: 10,
      fill: isArchives ? PRIMARY_BLUE : "$track",
      hit: { action: isArchives ? "view_chat" : "view_archives" },
      hover: isArchives ? { fill: PRIMARY_BLUE_HOVER } : { opacity: 0.85 }
    },
    {
      text: btnLabel,
      at: [btnX + btnW / 2, 20],
      size: 10,
      weight: 650,
      align: "center",
      max_width: btnW - 8,
      fill: isArchives ? "#FFFFFF" : "$text"
    },
    { line: [10, 31, WIDTH - 10, 31], stroke: "$track", width: 1 }
  ];
}

function buildArchiveViewNodes(state, nodes) {
  const rows = [];
  let y = 4;
  const viewH = HEIGHT - HEADER_HEIGHT - 8;

  if (state.archivePrompt) {
    y = pushArchivePromptBanner(rows, y, state.archivePrompt);
  }

  if (state.archives.length === 0) {
    rows.push(
      { rect: [10, y + 8, WIDTH - 20, 112], r: 14, fill: "$card" },
      { circle: [28, y + 32, 5], fill: "$muted" },
      { text: "暂无归档对话", at: [42, y + 37], size: 13.5, weight: 700, max_width: 260, fill: "$text" },
      { text: "点击底部「新对话」时，会自动把当前非空对话归档到这里。", at: [22, y + 68], size: 11, max_width: WIDTH - 44, lines: 2, fill: "$muted" },
      {
        rect: [WIDTH / 2 - 52, y + 136, 104, 28],
        r: 10,
        fill: PRIMARY_BLUE,
        hit: { action: "view_chat" },
        hover: { fill: PRIMARY_BLUE_HOVER }
      },
      { text: "返回对话", at: [WIDTH / 2, y + 154], size: 11.5, weight: 700, align: "center", max_width: 90, fill: "#FFFFFF" }
    );
  } else {
    let budget = Math.max(0, MAX_CANVAS_TEXT - countTreeTextChars(nodes) - countTreeTextChars(rows) - 20);
    for (let i = 0; i < state.archives.length; i++) {
      const item = state.archives[i];
      if (budget < 24 || y + 54 > MAX_CANVAS_Y) break;
      const firstAnswer = item.messages.find(function (m) { return m.role === "assistant"; });
      const title = fitArchiveTitle(item.title);
      const countTag = item.messages.length + " 条";
      const previewRaw = firstAnswer ? singleLine(firstAnswer.content, 24) : "（暂无回复）";
      const preview = clampChars(previewRaw, Math.max(8, Math.min(24, budget - title.length - countTag.length - 8)));
      budget -= title.length + countTag.length + preview.length + 2;

      const isCurrent = state.activeArchiveId && state.activeArchiveId === item.id;
      const rowH = 46;
      rows.push({
        rect: [10, y, 298, rowH],
        r: 10,
        fill: "$card",
        stroke: isCurrent ? "$accent" : "$track",
        width: 1,
        hit: { action: "restore_archive_" + item.id },
        hover: { fill: "$track", hint: "点击恢复这段对话" }
      });
      rows.push({
        text: title,
        at: [20, y + 18],
        size: 11.5,
        weight: 650,
        max_width: 222,
        fill: "$text"
      });
      rows.push({
        text: countTag,
        at: [298, y + 18],
        size: 9.5,
        align: "right",
        max_width: 48,
        fill: "$accent"
      });
      rows.push({
        text: preview,
        at: [20, y + 36],
        size: 10,
        max_width: 278,
        fill: "$muted"
      });

      rows.push({
        rect: [314, y + 7, 63, 32],
        r: 9,
        fill: "$track",
        hit: { action: "delete_archive_" + item.id },
        hover: { opacity: 0.82 }
      });
      rows.push({
        text: "删除",
        at: [345.5, y + 27],
        size: 10.5,
        weight: 600,
        align: "center",
        max_width: 50,
        fill: "$muted"
      });
      y += rowH + 8;
    }
  }

  const group = {
    id: "archive-scroll",
    translate: [0, HEADER_HEIGHT],
    clip: [0, 0, WIDTH, viewH],
    group: rows
  };
  if (y > viewH) group.scroll = { axis: "y", content: y };
  nodes.push(group);
  return { height: HEIGHT, nodes: nodes };
}

function computeStreamTiming(answerText, nowMs, nowSec) {
  const isLong = charLength(answerText) > LONG_ANSWER_CHARS;
  const displayRaw = isLong ? collapsePreview(answerText, COLLAPSE_PREVIEW_CHARS) : answerText;
  const wrapped = wrap(displayRaw, MAX_AI_BUBBLE_W - BUBBLE_PAD_X, 11.5, MAX_BUBBLE_LINES);
  let nonEmptyCount = 0;
  for (let i = 0; i < wrapped.lines.length; i++) {
    if (wrapped.lines[i] !== "") nonEmptyCount++;
  }
  if (nonEmptyCount <= 1) {
    const start = (nowMs % 1000) > 650 ? nowSec + 1 : nowSec;
    return { start: start, until: start + 1 };
  }
  if (nonEmptyCount <= 4) {
    return { start: nowSec, until: nowSec + 2 };
  }
  const secs = Math.max(2, Math.min(6, Math.ceil(nonEmptyCount / 4)));
  return { start: nowSec, until: nowSec + secs };
}

function appendStreamAssistantBubble(rows, binds, item, boxX, y, lineHeight, boxH, streamStart, streamUntil) {
  const activeRows = [];
  for (let l = 0; l < item.lines.length; l++) {
    if (item.lines[l]) activeRows.push({ rowIdx: l, text: item.lines[l] });
  }
  const startH = Math.min(boxH, 14 + lineHeight);
  const heightExpr = startH === boxH ? boxH : { bind: "s_all", map: [startH, boxH] };
  binds.s_all = { progress: [streamStart, streamUntil] };

  rows.push({ circle: [20, y + 14, 10], fill: "$track" });
  rows.push({ circle: [20, y + 14, 4.5], fill: "$accent" });
  rows.push({
    rect: [boxX, y, item.boxW, heightExpr],
    r: 12,
    fill: "$track",
    hit: { copy: text(item.content, MAX_COPY_CHARS) },
    hover: { opacity: 0.88, hint: item.hint }
  });

  const totalSecs = Math.max(1, streamUntil - streamStart);
  const count = activeRows.length;
  const numBatches = Math.min(totalSecs, Math.max(1, Math.ceil(count / 4)));
  const batchStarts = [];
  for (let b = 0; b <= numBatches; b++) {
    batchStarts.push(Math.min(count, Math.floor((b * count) / numBatches)));
  }
  for (let b = 0; b < numBatches; b++) {
    const bStart = streamStart + Math.floor((b * totalSecs) / numBatches);
    let bEnd = b === numBatches - 1 ? streamUntil : streamStart + Math.floor(((b + 1) * totalSecs) / numBatches);
    if (bEnd <= bStart) bEnd = bStart + 1;
    binds["s_" + b] = { progress: [bStart, bEnd] };
  }

  const lineClipW = Math.max(24, item.boxW - 18);
  const lineGroups = [];
  for (let b = 0; b < numBatches; b++) {
    const fromIdx = batchStarts[b];
    const toIdx = batchStarts[b + 1];
    if (toIdx <= fromIdx) continue;
    for (let idx = fromIdx; idx < toIdx; idx++) {
      const entry = activeRows[idx];
      lineGroups.push({
        translate: [10, 6 + entry.rowIdx * lineHeight],
        clip: [0, 0, { bind: "s_" + b, map: [0, lineClipW] }, lineHeight + 2],
        group: [
          {
            text: entry.text,
            at: [1, 12.5],
            size: 11.5,
            max_width: lineClipW,
            fill: "$text"
          }
        ]
      });
    }
    const cursorEntry = activeRows[fromIdx];
    lineGroups.push({
      translate: [10, 6 + cursorEntry.rowIdx * lineHeight],
      clip: [0, 0, lineClipW, lineHeight + 2],
      group: [
        {
          rect: [{ bind: "s_" + b, map: [-4, lineClipW + 2] }, 2, 2, 13],
          r: 1,
          fill: "#4F8CFF"
        }
      ]
    });
  }

  rows.push({
    translate: [boxX, y],
    clip: [0, 0, item.boxW, heightExpr],
    group: lineGroups
  });
}

function countNewlinesUpTo(str, limit) {
  let count = 0;
  let pos = -1;
  while ((pos = str.indexOf("\n", pos + 1)) >= 0) {
    count++;
    if (count >= limit) break;
  }
  return count;
}

function groupIndexedTurnsNewestFirst(messages) {
  const turns = [];
  let current = null;
  for (let i = 0; i < messages.length; i++) {
    const entry = { index: i, message: messages[i] };
    if (entry.message.role === "user") {
      if (current) turns.push(current);
      current = [entry];
    } else {
      if (!current) current = [];
      current.push(entry);
      if (current.length >= 2 && current[0].message.role === "user") {
        turns.push(current);
        current = null;
      }
    }
  }
  if (current && current.length) turns.push(current);
  return turns.reverse();
}

function pushAddressBar(rows, y) {
  const barH = 24;
  const btnW = 64;
  const chipW = WIDTH - 20 - btnW - 8;
  rows.push({
    rect: [10, y, chipW, barH],
    r: 8,
    fill: "$track",
    stroke: "$accent",
    width: 1.3,
    hit: { copy: DEFAULT_API_URL },
    hover: { opacity: 0.9, hint: "点击复制 DeepSeek 接口地址" }
  });
  rows.push({ text: "接口地址", at: [17, y + 15.5], size: 9, weight: 700, max_width: 40, fill: "$accent" });
  rows.push({
    text: DEFAULT_API_URL.replace("https://", ""),
    at: [53, y + 15.5],
    size: 8.5,
    max_width: chipW - 48,
    fill: "$text"
  });
  rows.push({
    rect: [10 + chipW + 8, y, btnW, barH],
    r: 8,
    fill: PRIMARY_BLUE,
    hit: { copy: DEFAULT_API_URL },
    hover: { fill: PRIMARY_BLUE_HOVER, hint: "复制接口地址" }
  });
  rows.push({
    text: "复制地址",
    at: [10 + chipW + 8 + btnW / 2, y + 15.5],
    size: 9.5,
    weight: 700,
    align: "center",
    max_width: btnW - 8,
    fill: "#FFFFFF"
  });
  return y + barH + 8;
}

function buildChatCanvas(state, context, authorized, nodes, nowSec) {
  const rows = [];
  const binds = {};
  let y = 6;

  if (state.archivePrompt) {
    y = pushArchivePromptBanner(rows, y, state.archivePrompt);
  }

  if (!state.archivePrompt && state.authOkUntil > 0) {
    y = pushAuthOkHint(rows, y);
  }

  if (state.messages.length === 0) {
    if (!authorized) {
      const barEnd = pushAddressBar(rows, y);
      pushEmptyCard(rows, context, false, barEnd);
    } else if (state.error && isSoftErrorKind(state.errorKind)) {
      pushEmptyCard(rows, context, true);
      y = pushSoftHint(rows, y, state);
    } else if (state.error) {
      y = pushErrorBanner(rows, y, state);
    } else if (!state.archivePrompt) {
      pushEmptyCard(rows, context, authorized);
    }
    if (state.pending) y = pushPendingBubble(rows, y);
  } else {
    if (!authorized) {
      y = pushAddressBar(rows, y);
    }
    if (state.error) {
      y = isSoftErrorKind(state.errorKind) ? pushSoftHint(rows, y, state) : pushErrorBanner(rows, y, state);
    }

    const footerNodes = buildModelBarNodes(context).concat(buildInputAndButtonsNodes(state));
    const fixedChars = countTreeTextChars(nodes) + countTreeTextChars(footerNodes) + countTreeTextChars(rows) + (state.pending ? 10 : 0);
    let budget = Math.max(0, MAX_CANVAS_TEXT - fixedChars);

    const turns = groupIndexedTurnsNewestFirst(state.messages);
    const preparedTurns = [];
    let projectedY = y + (state.pending ? 38 : 0);
    const lineHeight = 16;
    const noteLines = wrap(TRUNCATION_NOTE, MAX_AI_BUBBLE_W - BUBBLE_PAD_X, 11.5, 3).lines.filter(Boolean);
    const noteChars = noteLines.reduce(function (s, l) { return s + l.length; }, 0);

    for (let t = 0; t < turns.length; t++) {
      const turn = turns[t];
      const preparedTurn = [];
      let stopAll = false;

      for (let m = 0; m < turn.length; m++) {
        const entry = turn[m];
        const idx = entry.index;
        const message = entry.message;
        const user = message.role === "user";
        const rawLen = message.content.length;
        const msgChars = rawLen <= LONG_ANSWER_CHARS ? rawLen : charLength(message.content);
        const isLong = !user && (msgChars > LONG_ANSWER_CHARS || Boolean(message.truncated));
        const isExpanded = isLong && Boolean(state.expanded[String(idx)]);
        const displayRaw = isLong && !isExpanded
          ? collapsePreview(message.content, COLLAPSE_PREVIEW_CHARS)
          : message.content;

        const maxBoxW = user ? MAX_USER_BUBBLE_W : MAX_AI_BUBBLE_W;
        const copyLimited = !user && (Boolean(message.truncated) || msgChars > MAX_COPY_CHARS);
        const hint = user ? "" : (copyLimited ? "点击复制已保留内容（最多2000字）" : "点击复制完整回答");

        let toggleLabel = "";
        let willBePartial = false;
        let cachedFullWrap = null;
        if (isLong) {
          const expandCap = Math.max(0, budget - hint.length - 4);
          if (Boolean(message.truncated) || msgChars > expandCap) {
            willBePartial = true;
          } else if (isExpanded || msgChars > 1600 || countNewlinesUpTo(message.content, 20) >= 20) {
            cachedFullWrap = wrap(message.content, MAX_AI_BUBBLE_W - BUBBLE_PAD_X, 11.5, MAX_BUBBLE_LINES);
            willBePartial = cachedFullWrap.truncated;
          }
          toggleLabel = isExpanded ? "收起" : "展开即可";
        }

        const overhead = hint.length + toggleLabel.length;
        if (budget < overhead + 8) {
          stopAll = true;
          break;
        }

        const maxLinesAllowed = (isExpanded && willBePartial) ? Math.max(1, MAX_BUBBLE_LINES - noteLines.length) : MAX_BUBBLE_LINES;
        const wrapped = (isExpanded && cachedFullWrap && maxLinesAllowed === MAX_BUBBLE_LINES)
          ? cachedFullWrap
          : wrap(displayRaw, maxBoxW - BUBBLE_PAD_X, 11.5, maxLinesAllowed);
        const rawLines = wrapped.lines.filter(function (l, li) {
          return l !== "" || (li > 0 && li < wrapped.lines.length - 1);
        });
        if (!rawLines.length && wrapped.lines.length) rawLines.push(wrapped.lines[0]);

        let lines = [];
        const rawTotalChars = rawLines.reduce(function (s, l) { return s + l.length; }, 0);
        const isClippedExpanded = isExpanded && (Boolean(message.truncated) || wrapped.truncated || rawTotalChars > (budget - overhead));
        if (isClippedExpanded && budget - overhead > noteChars + 8) {
          lines = fitLinesWithinBudget(rawLines, Math.max(1, budget - overhead - noteChars));
          const capLines = Math.max(1, MAX_BUBBLE_LINES - noteLines.length);
          if (lines.length > capLines) lines = lines.slice(0, capLines);
          lines = lines.concat(noteLines);
        } else {
          lines = fitLinesWithinBudget(rawLines, Math.max(1, budget - overhead));
        }
        if (!lines.length) {
          stopAll = true;
          break;
        }

        const estBoxH = 14 + lines.length * lineHeight + (isLong ? 26 : 0) + 8;
        if ((preparedTurns.length > 0 || preparedTurn.length > 0) && projectedY + estBoxH > MAX_CANVAS_Y) {
          stopAll = true;
          break;
        }

        const lineChars = lines.reduce(function (sum, l) { return sum + l.length; }, 0);
        budget = Math.max(0, budget - overhead - lineChars);
        projectedY += estBoxH;

        preparedTurn.push({
          index: idx,
          user: user,
          isLong: isLong,
          isExpanded: isExpanded,
          toggleLabel: toggleLabel,
          hint: hint,
          content: message.content,
          boxW: computeBubbleWidth(lines, maxBoxW),
          lines: lines
        });
        if (budget <= 10) {
          stopAll = true;
          break;
        }
      }
      if (preparedTurn.length) preparedTurns.push(preparedTurn);
      if (stopAll) break;
    }

    const canStreamLast = state.streamUntil > nowSec && state.streamStart < state.streamUntil &&
      state.messages.length > 0 && state.messages[state.messages.length - 1].role === "assistant";

    for (let t = 0; t < preparedTurns.length; t++) {
      const turnItems = preparedTurns[t];
      for (let m = 0; m < turnItems.length; m++) {
        const item = turnItems[m];
        const boxH = 14 + item.lines.length * lineHeight;
        if (item.user) {
          const boxX = WIDTH - 10 - item.boxW;
          rows.push({ rect: [boxX, y, item.boxW, boxH], r: 12, fill: "#95EC69" });
          for (let l = 0; l < item.lines.length; l++) {
            if (!item.lines[l]) continue;
            rows.push({
              text: item.lines[l],
              at: [boxX + 11, y + 18.5 + l * lineHeight],
              size: 11.5,
              max_width: item.boxW - 18,
              fill: "#11181C"
            });
          }
          y += boxH + 8;
        } else {
          const boxX = 36;
          const hasNonEmpty = item.lines.some(function (l) { return Boolean(l); });
          if (canStreamLast && item.index === state.messages.length - 1 && hasNonEmpty) {
            appendStreamAssistantBubble(rows, binds, item, boxX, y, lineHeight, boxH, state.streamStart, state.streamUntil);
          } else {
            rows.push({ circle: [20, y + 14, 10], fill: "$track" });
            rows.push({ circle: [20, y + 14, 4.5], fill: "$accent" });
            rows.push({
              rect: [boxX, y, item.boxW, boxH],
              r: 12,
              fill: "$track",
              hit: { copy: text(item.content, MAX_COPY_CHARS) },
              hover: { opacity: 0.88, hint: item.hint }
            });
            for (let l = 0; l < item.lines.length; l++) {
              if (!item.lines[l]) continue;
              rows.push({
                text: item.lines[l],
                at: [boxX + 11, y + 18.5 + l * lineHeight],
                size: 11.5,
                max_width: item.boxW - 18,
                fill: "$text"
              });
            }
          }
          y += boxH;
          if (item.isLong) {
            const labelChars = charLength(item.toggleLabel);
            const toggleW = Math.max(46, Math.min(96, Math.ceil(labelChars * 9.5) + 20));
            rows.push({
              rect: [boxX, y + 4, toggleW, 20],
              r: 8,
              fill: "$card",
              stroke: "$track",
              width: 1,
              hit: { action: "toggle_msg_" + item.index },
              hover: { fill: "$track" }
            });
            rows.push({
              text: item.toggleLabel,
              at: [boxX + toggleW / 2, y + 17.5],
              size: 9.5,
              weight: 650,
              align: "center",
              max_width: toggleW - 8,
              fill: "$accent"
            });
            y += 26;
          }
          y += 8;
        }
      }
      if (t === 0 && state.pending) {
        y = pushPendingBubble(rows, y);
      }
    }
  }

  const chatGroup = {
    id: "chat-scroll",
    translate: [0, HEADER_HEIGHT],
    clip: [0, 0, WIDTH, CHAT_AREA_HEIGHT],
    group: rows
  };
  if (y > CHAT_AREA_HEIGHT) {
    chatGroup.scroll = { axis: "y", content: y };
  }
  nodes.push(chatGroup);

  const modelNodes = buildModelBarNodes(context);
  for (let i = 0; i < modelNodes.length; i++) nodes.push(modelNodes[i]);

  const bottomNodes = buildInputAndButtonsNodes(state);
  for (let i = 0; i < bottomNodes.length; i++) nodes.push(bottomNodes[i]);

  const out = { height: HEIGHT, nodes: nodes };
  if (Object.keys(binds).length > 0) {
    out.binds = binds;
  }
  return out;
}

function canvas(state, context, authorized, nowSec) {
  const nodes = buildHeaderNodes(state, context, authorized);
  if (state.view === "archives") {
    return buildArchiveViewNodes(state, nodes);
  }
  return buildChatCanvas(state, context, authorized, nodes, nowSec);
}

function buildStorageObject(state, context, nowSec) {
  const activeStream = typeof nowSec === "number" && state.streamUntil > nowSec && state.streamStart < state.streamUntil;
  const obj = {
    messages: state.messages.slice(-MAX_MESSAGES),
    expanded: normalizeExpanded(state.expanded),
    archives: state.archives,
    nextArchiveId: syncNextArchiveId(state.archives, state.nextArchiveId),
    activeArchiveId: state.activeArchiveId,
    view: state.view,
    draft: text(state.draft, 200),
    error: singleLine(state.error, MAX_ALERT_CHARS),
    errorKind: singleLine(state.errorKind, 24),
    pending: Boolean(state.pending),
    pendingSince: state.pending && state.pendingSince > 0 ? state.pendingSince : 0,
    authSeen: Boolean(state.authSeen),
    authOkUntil: state.authOkUntil > 0 ? state.authOkUntil : 0,
    discardNextWrite: Boolean(state.discardNextWrite),
    model: context.activeSelection === context.configuredModel ? "" : singleLine(context.activeSelection, 80),
    baseConfig: context.baseConfig,
    streamStart: activeStream ? state.streamStart : 0,
    streamUntil: activeStream ? state.streamUntil : 0
  };
  if (state.archivePrompt) obj.archivePrompt = state.archivePrompt;
  return obj;
}

function render(state, context, authorized, nowSec) {
  const roundCount = state.messages.filter(function (message) { return message.role === "user"; }).length;
  let statusState = "idle";
  if (state.error) statusState = "error";
  else if (state.archivePrompt) statusState = "paused";
  else if (state.pending) statusState = "running";
  else if (!authorized) statusState = "paused";
  else if (roundCount > 0) statusState = "succeeded";

  const webSuffix = context.webSearchActive ? " · 联网" : "";
  const rawLabel = state.error ? "连接异常 · " + context.shortModel
    : (state.archivePrompt ? "归档上限需确认"
    : (state.pending ? "思考中 · " + context.shortModel
    : (!authorized ? "待完成 HTTPS 授权"
    : (state.authOkUntil > 0 && roundCount === 0 ? "授权完成 · 可以提问"
    : (roundCount > 0 ? "对话中 · " + context.shortModel + webSuffix : "神奇 DeepSeek · " + context.shortModel + webSuffix)))));

  const status = {
    state: statusState,
    label: singleLine(rawLabel, MAX_LABEL_CHARS) || "神奇 DeepSeek",
    fields: state.view === "archives"
      ? []
      : [{ key: "prompt", label: "提问内容", value: text(state.draft, 200), max: 200 }],
    actions: [{ id: "ask", label: "发送" }]
  };

  const cleanStorage = buildStorageObject(state, context, nowSec);
  const overSoftLimit = checkStorageExceedsSoftLimit(cleanStorage);

  if (state.error) {
    status.alert = singleLine(state.error, MAX_ALERT_CHARS);
  } else if (state.archivePrompt) {
    status.alert = singleLine(
      state.archivePrompt.reason + "：继续将删除「" + state.archivePrompt.evictTitle + "」等 " + state.archivePrompt.evictIds.length + " 条旧归档，请确认",
      MAX_ALERT_CHARS
    );
  } else if (!authorized) {
    status.alert = singleLine("请先点「HTTPS 提交授权」：填完整 .../chat/completions，密钥勿加 Bearer 和空格", MAX_ALERT_CHARS);
  } else if (overSoftLimit) {
    status.alert = "本地存储近上限，建议清理部分归档";
  }

  return {
    status: status,
    canvas: canvas(state, context, authorized, nowSec),
    storage: cleanStorage
  };
}

function shiftExpanded(expanded, dropped) {
  if (dropped <= 0) return expanded;
  const shifted = {};
  const keys = Object.keys(expanded || {});
  for (let i = 0; i < keys.length; i++) {
    const oldIdx = Number(keys[i]);
    const newIdx = oldIdx - dropped;
    if (newIdx >= 0 && expanded[keys[i]]) {
      shifted[String(newIdx)] = true;
    }
  }
  return shifted;
}

function pushMessageCapped(state, msg) {
  state.messages.push(msg);
  if (state.messages.length > MAX_MESSAGES) {
    const dropped = state.messages.length - MAX_MESSAGES;
    state.messages = state.messages.slice(-MAX_MESSAGES);
    state.expanded = shiftExpanded(state.expanded, dropped);
  }
}

function trimActiveMessagesForSize(state) {
  while (state.messages.length > 2 && estimateMessagesBytes(state.messages) > ACTIVE_HARD_BYTES) {
    let drop = 1;
    if (state.messages.length > 3 && state.messages[0].role === "user" && state.messages[1].role === "assistant") {
      drop = 2;
    }
    state.messages = state.messages.slice(drop);
    state.expanded = shiftExpanded(state.expanded, drop);
  }
}

function restorePendingUserDraft(state) {
  if (state.messages.length && state.messages[state.messages.length - 1].role === "user") {
    const last = state.messages.pop();
    delete state.expanded[String(state.messages.length)];
    if (!state.draft) state.draft = text(last.content, 200);
  }
}

function cancelInFlightPending(state) {
  if (state.pending) {
    state.pending = false;
    state.pendingSince = 0;
    state.discardNextWrite = true;
    restorePendingUserDraft(state);
  }
}

function expireStalePending(state, nowSec) {
  if (!state.pending) return;
  const since = Number(state.pendingSince);
  if (!Number.isInteger(since) || since <= 0) return;
  if (typeof nowSec !== "number" || nowSec - since <= PENDING_TIMEOUT_SEC) return;
  state.pending = false;
  state.pendingSince = 0;
  if (!state.error) {
    state.error = "请求超时未返回：请确认网络与授权，再点一次「发送」";
    state.errorKind = "timeout";
  }
}

function cloneArchives(list) {
  return list.map(function (a) {
    return { id: a.id, title: a.title, messages: a.messages, bytes: a.bytes };
  });
}

function archiveCurrentMessages(state) {
  if (!state.messages.length) return;
  const msgs = state.messages.slice(-MAX_MESSAGES);
  const title = makeArchiveTitle(msgs);
  const bytes = 48 + byteLength(title) + estimateMessagesBytes(msgs);
  if (state.activeArchiveId) {
    const idx = state.archives.findIndex(function (a) { return a.id === state.activeArchiveId; });
    if (idx >= 0) {
      state.archives.splice(idx, 1);
      state.archives.unshift({ id: state.activeArchiveId, title: title, messages: msgs, bytes: bytes });
      return;
    }
  }
  state.nextArchiveId = syncNextArchiveId(state.archives, state.nextArchiveId);
  const id = "a" + state.nextArchiveId;
  state.nextArchiveId += 1;
  state.archives.unshift({ id: id, title: title, messages: msgs, bytes: bytes });
}

function planArchiveAction(state, mode, targetId, context, nowSec) {
  if (!state.messages.length) return { needsConfirm: false };
  if (mode === "restore" && state.activeArchiveId === targetId) return { needsConfirm: false };

  const simState = {
    messages: state.messages.slice(-MAX_MESSAGES),
    expanded: {},
    archives: cloneArchives(state.archives),
    nextArchiveId: syncNextArchiveId(state.archives, state.nextArchiveId),
    activeArchiveId: state.activeArchiveId,
    archivePrompt: null,
    view: "chat",
    draft: mode === "clear" ? "" : state.draft,
    error: "",
    errorKind: "",
    pending: false,
    discardNextWrite: false,
    model: state.model,
    baseConfig: state.baseConfig,
    streamStart: 0,
    streamUntil: 0
  };

  archiveCurrentMessages(simState);
  const keepId = simState.archives.length ? simState.archives[0].id : "";

  if (mode === "restore") {
    const target = simState.archives.find(function (a) { return a.id === targetId; });
    simState.messages = target ? target.messages.slice() : [];
    simState.activeArchiveId = targetId;
  } else {
    simState.messages = [];
    simState.activeArchiveId = "";
  }

  const countExceeded = simState.archives.length > MAX_ARCHIVES;
  let simObj = buildStorageObject(simState, context, nowSec);
  let simBytes = estimateStorageBytes(simObj);
  const bytesExceeded = simBytes > ARCHIVE_SOFT_BYTES;

  const evictIds = [];
  const evictTitles = [];
  while (simState.archives.length > MAX_ARCHIVES || (simState.archives.length > 0 && simBytes > ARCHIVE_SOFT_BYTES)) {
    let removeIdx = -1;
    for (let i = simState.archives.length - 1; i >= 0; i--) {
      const candidate = simState.archives[i];
      if (candidate.id !== targetId && candidate.id !== keepId) {
        removeIdx = i;
        break;
      }
    }
    if (removeIdx < 0 && simState.archives.length > MAX_ARCHIVES) {
      for (let i = simState.archives.length - 1; i >= 0; i--) {
        if (simState.archives[i].id !== targetId) {
          removeIdx = i;
          break;
        }
      }
    }
    if (removeIdx < 0) break;
    const removed = simState.archives.splice(removeIdx, 1)[0];
    evictIds.push(removed.id);
    evictTitles.push(removed.title);
    simObj = buildStorageObject(simState, context, nowSec);
    simBytes = estimateStorageBytes(simObj);
  }

  if (!evictIds.length) return { needsConfirm: false };
  const reason = countExceeded && bytesExceeded ? "归档已满 15 条且容量达上限"
    : (countExceeded ? "归档已满 15 条上限" : "归档存储接近 72 KB 上限");
  return {
    needsConfirm: true,
    prompt: {
      mode: mode,
      targetId: targetId || "",
      reason: reason,
      evictIds: evictIds,
      evictTitle: evictTitles[0]
    }
  };
}

function clearStream(state) {
  state.streamStart = 0;
  state.streamUntil = 0;
}

function refresh(input) {
  const now = getNowInfo(input);
  const state = readState(input && input.storage, now.nowSec);
  const authorized = Boolean(input && input.httpsPostAuthorized);
  // 关键：refresh 只做重绘，绝不取消进行中的请求。
  // 宿主在聚焦、输入、滚动时都会调用 refresh，旧代码在这里 cancelInFlightPending
  // 会把 pending 清掉、把用户消息塞回草稿并标记丢弃回执，导致第二次对话发不出去。
  expireStalePending(state, now.nowSec);
  markAuthTransition(state, authorized, now.nowSec);
  const context = readContext(input, state);
  return render(state, context, authorized, now.nowSec);
}

function markAuthTransition(state, authorized, nowSec) {
  if (!state.authSeen) {
    state.authSeen = true;
    if (authorized) state.authOkUntil = nowSec + AUTH_SUCCESS_SEC;
    return;
  }
  if (authorized && state.authOkUntil <= 0 && state.errorKind === "auth") {
    state.authOkUntil = nowSec + AUTH_SUCCESS_SEC;
  }
}

function action(input) {
  const now = getNowInfo(input);
  const nowSec = now.nowSec;
  const state = readState(input && input.storage, nowSec);
  let context = readContext(input, state);
  const authorized = Boolean(input && input.httpsPostAuthorized);
  const act = input && input.action ? input.action : {};
  expireStalePending(state, nowSec);
  markAuthTransition(state, authorized, nowSec);
  if (authorized && state.errorKind === "auth") {
    state.error = "";
    state.errorKind = "";
  }

  if (act.lastWrite) {
    if (state.discardNextWrite) {
      state.discardNextWrite = false;
      state.pending = false;
      state.pendingSince = 0;
      return render(state, context, authorized, nowSec);
    }
    state.pending = false;
    state.pendingSince = 0;
    clearStream(state);
    const write = act.lastWrite;
    const httpError = Boolean(write.error) || (typeof write.status === "number" && (write.status < 200 || write.status >= 300));
    if (httpError) {
      restorePendingUserDraft(state);
      const diag = diagnoseWriteError(write, context);
      state.error = diag.message;
      state.errorKind = diag.kind;
    } else {
      const result = extractReply(write.body);
      if (result.error) {
        restorePendingUserDraft(state);
        if (/401|Authentication Fails|invalid_api_key|unauthorized/i.test(result.error)) {
          const diag = diagnoseHttpCode(401, result.error, context);
          state.error = diag.message;
          state.errorKind = diag.kind;
        } else {
          state.error = singleLine(result.error, MAX_ALERT_CHARS);
          state.errorKind = "api";
        }
      } else {
        const msg = { role: "assistant", content: result.answer };
        if (result.truncated) msg.truncated = true;
        pushMessageCapped(state, msg);
        trimActiveMessagesForSize(state);
        state.error = "";
        state.errorKind = "";
        const timing = computeStreamTiming(result.answer, now.nowMs, nowSec);
        state.streamStart = timing.start;
        state.streamUntil = timing.until;
      }
    }
    return render(state, context, authorized, nowSec);
  }

  const actId = String(act.id || "");

  if (actId === "view_archives") {
    clearStream(state);
    cancelInFlightPending(state);
    const form = act.form || {};
    if (typeof form.prompt === "string") {
      state.draft = text(form.prompt, 200);
    }
    state.view = "archives";
    return render(state, context, authorized, nowSec);
  }

  if (actId === "view_chat") {
    clearStream(state);
    cancelInFlightPending(state);
    state.view = "chat";
    return render(state, context, authorized, nowSec);
  }

  if (actId === "open_archives_clean") {
    clearStream(state);
    cancelInFlightPending(state);
    const form = act.form || {};
    if (typeof form.prompt === "string") {
      state.draft = text(form.prompt, 200);
    }
    state.archivePrompt = null;
    state.view = "archives";
    return render(state, context, authorized, nowSec);
  }

  if (actId === "cancel_archive_replace") {
    clearStream(state);
    cancelInFlightPending(state);
    state.archivePrompt = null;
    return render(state, context, authorized, nowSec);
  }

  if (actId === "confirm_archive_replace") {
    clearStream(state);
    cancelInFlightPending(state);
    const ap = state.archivePrompt;
    state.archivePrompt = null;
    if (ap) {
      state.archives = state.archives.filter(function (a) { return ap.evictIds.indexOf(a.id) < 0; });
      if (state.activeArchiveId && !state.archives.some(function (a) { return a.id === state.activeArchiveId; })) {
        state.activeArchiveId = "";
      }
      if (ap.mode === "clear") {
        void (act.form && act.form.prompt);
        archiveCurrentMessages(state);
        return render({
          messages: [],
          expanded: {},
          archives: state.archives,
          nextArchiveId: syncNextArchiveId(state.archives, state.nextArchiveId),
          activeArchiveId: "",
          archivePrompt: null,
          view: "chat",
          draft: "",
          error: "",
          errorKind: "",
          pending: false,
          discardNextWrite: state.discardNextWrite,
          model: state.model,
          baseConfig: context.baseConfig,
          streamStart: 0,
          streamUntil: 0
        }, context, authorized, nowSec);
      }
      if (ap.mode === "restore") {
        const found = state.archives.find(function (a) { return a.id === ap.targetId; });
        if (found) {
          if (state.messages.length && state.activeArchiveId !== ap.targetId) {
            archiveCurrentMessages(state);
          }
          state.messages = normalizeMessages(found.messages);
          state.activeArchiveId = found.id;
          state.expanded = {};
          state.error = "";
          state.errorKind = "";
        }
        state.view = "chat";
      }
    }
    return render(state, context, authorized, nowSec);
  }

  if (actId.indexOf("restore_archive_") === 0) {
    clearStream(state);
    cancelInFlightPending(state);
    const targetId = actId.slice("restore_archive_".length);
    const found = state.archives.find(function (a) { return a.id === targetId; });
    if (found) {
      if (state.activeArchiveId === targetId) {
        state.archivePrompt = null;
        state.view = "chat";
        return render(state, context, authorized, nowSec);
      }
      if (state.messages.length) {
        const plan = planArchiveAction(state, "restore", targetId, context, nowSec);
        if (plan.needsConfirm) {
          state.archivePrompt = plan.prompt;
          return render(state, context, authorized, nowSec);
        }
        archiveCurrentMessages(state);
      }
      state.messages = normalizeMessages(found.messages);
      state.activeArchiveId = found.id;
      state.expanded = {};
      state.archivePrompt = null;
      state.error = "";
      state.errorKind = "";
    }
    state.view = "chat";
    return render(state, context, authorized, nowSec);
  }

  if (actId.indexOf("delete_archive_") === 0) {
    clearStream(state);
    cancelInFlightPending(state);
    const targetId = actId.slice("delete_archive_".length);
    state.archives = state.archives.filter(function (a) { return a.id !== targetId; });
    if (state.activeArchiveId === targetId) {
      state.activeArchiveId = "";
    }
    state.archivePrompt = null;
    return render(state, context, authorized, nowSec);
  }

  if (actId.indexOf("toggle_msg_") === 0) {
    clearStream(state);
    cancelInFlightPending(state);
    const idxKey = actId.slice("toggle_msg_".length);
    if (/^\d+$/.test(idxKey)) {
      if (state.expanded[idxKey]) delete state.expanded[idxKey];
      else state.expanded[idxKey] = true;
    }
    return render(state, context, authorized, nowSec);
  }

  if (actId === "set_model_flash" || actId === "set_model_pro") {
    cancelInFlightPending(state);
    state.model = actId === "set_model_pro" ? "deepseek-v4-pro" : "deepseek-flash";
    state.baseConfig = context.baseConfig;
    state.error = "";
    state.errorKind = "";
    context = readContext(input, state);
    return render(state, context, authorized, nowSec);
  }

  if (actId === "clear") {
    clearStream(state);
    cancelInFlightPending(state);
    if (state.messages.length) {
      const plan = planArchiveAction(state, "clear", "", context, nowSec);
      if (plan.needsConfirm) {
        state.archivePrompt = plan.prompt;
        return render(state, context, authorized, nowSec);
      }
      archiveCurrentMessages(state);
    }
    void (act.form && act.form.prompt);
    return render({
      messages: [],
      expanded: {},
      archives: state.archives,
      nextArchiveId: syncNextArchiveId(state.archives, state.nextArchiveId),
      activeArchiveId: "",
      archivePrompt: null,
      view: "chat",
      draft: "",
      error: "",
      errorKind: "",
      pending: false,
      discardNextWrite: state.discardNextWrite,
      model: state.model,
      baseConfig: context.baseConfig,
      streamStart: 0,
      streamUntil: 0
    }, context, authorized, nowSec);
  }

  if (actId === "ask") {
    const form = act.form || {};
    const prompt = text(form.prompt, 200);
    // 上一次请求仍在进行中：不并发提交。
    // 注意：这里绝不能把 prompt 回填到 state.draft。宿主 form 草稿被丢弃后会回退到
    // status.fields[].value，而该值正是 state.draft，一旦回填就会让输入框重现刚发出去的文字。
    if (state.pending) {
      state.error = "上一条回答还在生成，请稍候再发送";
      state.errorKind = "busy";
      return render(state, context, authorized, nowSec);
    }
    clearStream(state);
    state.discardNextWrite = false;
    state.archivePrompt = null;
    if (!prompt) {
      state.error = "请先输入你想问的问题。";
      state.errorKind = "empty";
      return render(state, context, authorized, nowSec);
    }
    if (!authorized) {
      state.draft = prompt;
      state.error = "未授权：请在插件设置「HTTPS 提交授权」填完整 /chat/completions 地址与纯密钥（勿加 Bearer）";
      state.errorKind = "auth";
      return render(state, context, authorized, nowSec);
    }
    pushMessageCapped(state, { role: "user", content: prompt });
    state.draft = "";
    state.error = "";
    state.errorKind = "";
    state.pending = true;
    state.pendingSince = nowSec;
    const output = render(state, context, authorized, nowSec);
    output.httpsPost = requestBody(state.messages, context);
    return output;
  }

  cancelInFlightPending(state);
  return render(state, context, authorized, nowSec);
}
