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
const COLLAPSE_PREVIEW_CHARS = 220;
const MAX_COPY_CHARS = 2000;
const MAX_REQUEST_BYTES = 8000;
const MAX_CANVAS_TEXT = 1850;
const MAX_ALERT_CHARS = 120;
const MAX_LABEL_CHARS = 40;
const MAX_ARCHIVES = 15;
const MAX_STORAGE_BYTES = 120000;

const MIN_BUBBLE_W = 44;
const MAX_USER_BUBBLE_W = 268;
const MAX_AI_BUBBLE_W = 305;
const BUBBLE_PAD_X = 22;

const DEFAULT_API_URL = "https://api.deepseek.com/chat/completions";
const PLUGIN_TITLE = "为什么不问一问神奇deepseek";
const DEFAULT_SYSTEM_PROMPT = "你是中文 AI 助手。先给明确结论，再补充必要理由或步骤。简单问题简短回答，复杂问题分点说明。实时问题优先联网查证，信息不足时直说，不编造事实。";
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

function cleanRaw(value) {
    return String(value == null ? "" : value)
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
        .trim();
}

function clampChars(str, max) {
    if (max <= 0 || !str) return "";
    const chars = Array.from(str);
    if (str.length <= max && chars.length <= max) return str;
    let out = "";
    for (let i = 0; i < chars.length && i < max; i++) {
        if (out.length + chars[i].length > max) break;
        out += chars[i];
    }
    return out;
}

function charLength(str) {
    return Array.from(String(str == null ? "" : str)).length;
}

function text(value, max) {
    return clampChars(cleanRaw(value), max);
}

function singleLine(value, max) {
    return clampChars(cleanRaw(value).replace(/\s+/g, " ").trim(), max);
}

function getNowSec(input) {
    if (input && typeof input.now === "number" && isFinite(input.now)) {
        return Math.floor(input.now / 1000);
    }
    return Math.floor(Date.now() / 1000);
}

function normalizeMessages(list) {
    const messages = [];
    if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
            const message = list[i];
            if (!message || (message.role !== "user" && message.role !== "assistant")) continue;
            const content = text(message.content, MAX_MESSAGE_CHARS);
            if (content) messages.push({ role: message.role, content: content });
        }
    }
    return messages.slice(-MAX_MESSAGES);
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

function makeArchiveTitle(messages) {
    for (let i = 0; i < messages.length; i++) {
        if (messages[i].role === "user") {
            const title = singleLine(messages[i].content, 22);
            if (title) return title;
        }
    }
    if (messages.length) {
        const fallback = singleLine(messages[0].content, 22);
        if (fallback) return fallback;
    }
    return "未命名对话";
}

function normalizeArchives(raw) {
    const out = [];
    const seen = {};
    if (!Array.isArray(raw)) return out;
    for (let i = 0; i < raw.length && out.length < MAX_ARCHIVES; i++) {
        const item = raw[i];
        if (!item || typeof item !== "object") continue;
        const id = singleLine(item.id, 24);
        if (!/^[a-z][a-z0-9_-]{0,23}$/.test(id) || seen[id]) continue;
        const msgs = normalizeMessages(item.messages);
        if (!msgs.length) continue;
        seen[id] = true;
        const title = singleLine(item.title, 22) || makeArchiveTitle(msgs);
        out.push({
            id: id,
            title: title,
            messages: msgs
        });
    }
    return out;
}

function readState(saved, nowSec) {
    const source = saved && typeof saved === "object" ? saved : {};
    const nextIdNum = Number(source.nextArchiveId);
    const nextArchiveId = Number.isInteger(nextIdNum) && nextIdNum >= 1 ? nextIdNum : 1;
    const archives = normalizeArchives(source.archives);
    const activeArchiveId = singleLine(source.activeArchiveId, 24);
    const hasActiveArchive = Boolean(activeArchiveId && archives.some(function (a) { return a.id === activeArchiveId; }));
    const rawStart = Number(source.streamStart);
    const rawUntil = Number(source.streamUntil);
    const streamActive = Number.isInteger(rawStart) && Number.isInteger(rawUntil) &&
        rawStart >= 0 && rawUntil > rawStart && typeof nowSec === "number" && nowSec < rawUntil;
    return {
        messages: normalizeMessages(source.messages),
        expanded: normalizeExpanded(source.expanded),
        archives: archives,
        nextArchiveId: Math.max(nextArchiveId, archives.length + 1),
        activeArchiveId: hasActiveArchive ? activeArchiveId : "",
        view: source.view === "archives" ? "archives" : "chat",
        draft: text(source.draft, 200),
        error: singleLine(source.error, MAX_ALERT_CHARS),
        errorKind: singleLine(source.errorKind, 24),
        pending: Boolean(source.pending),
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
    } else if (input && typeof input.now === "number" && isFinite(input.now)) {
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
    let sysMsg = { role: "system", content: context.systemPrompt };
    const reminder = context.webSearchActive ? context.latestReminder : "";
    let body = buildPayload(context.apiModel, assembleChatMessages(sysMsg, history, reminder), context.thinkingMode, context.webSearchActive);

    while (history.length > 1 && byteLength(JSON.stringify(body)) > MAX_REQUEST_BYTES) {
        history = history.slice(1);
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
    const answer = text(content || (message && message.reasoning_content), MAX_MESSAGE_CHARS);
    if (!answer) {
        if (choice && choice.finish_reason === "content_filter") {
            return { error: "回答因内容安全策略被过滤，请调整问题" };
        }
        return { error: "未收到文字回答，请检查模型名、思考模式与接口地址" };
    }
    return { answer: answer };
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
    if (code > 0x2E7F) return fontSize;
    if (character === " ") return fontSize * 0.34;
    if ("ilI.,:;'!|".indexOf(character) >= 0) return fontSize * 0.34;
    if ("MW@%&".indexOf(character) >= 0) return fontSize * 0.78;
    return fontSize * 0.56;
}

function measureLineWidth(line, fontSize) {
    const chars = Array.from(String(line || ""));
    let width = 0;
    for (let i = 0; i < chars.length; i++) {
        width += glyphWidth(chars[i], fontSize);
    }
    return width;
}

function wrap(textValue, maxWidth, fontSize, maxLines) {
    const paragraphs = String(textValue || "").split("\n");
    const lines = [];
    let truncated = false;
    const limit = typeof maxLines === "number" && maxLines > 0 ? maxLines : 255;
    for (let p = 0; p < paragraphs.length; p++) {
        const characters = Array.from(paragraphs[p]);
        if (!characters.length) {
            if (lines.length < limit) lines.push("");
            continue;
        }
        let line = "";
        let width = 0;
        for (let i = 0; i < characters.length; i++) {
            const character = characters[i];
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
        const last = Array.from(lines[lines.length - 1]);
        lines[lines.length - 1] = last.slice(0, Math.max(0, last.length - 1)).join("") + "…";
    }
    return { lines: lines, truncated: truncated };
}

function collapsePreview(content, maxChars) {
    const rawLines = String(content || "").split("\n");
    const chosen = [];
    let used = 0;
    let inFence = false;

    for (let i = 0; i < rawLines.length; i++) {
        const rawLine = rawLines[i];
        const lineChars = charLength(rawLine);
        const trimmed = rawLine.trim();
        const isFence = trimmed.indexOf("```") === 0;
        const isTable = trimmed.indexOf("|") === 0;

        if (chosen.length === 0 && lineChars > maxChars) {
            const clipped = clampChars(rawLine, Math.max(20, maxChars - 1)) + "…";
            chosen.push(clipped);
            if (isFence) inFence = !inFence;
            break;
        }

        const nextCost = lineChars + (chosen.length > 0 ? 1 : 0);
        if (used + nextCost > maxChars) {
            if (isTable && used < maxChars && chosen.length > 0 && chosen[chosen.length - 1].trim().indexOf("|") === 0) {
                // Avoid cutting right after a table separator row with zero data rows
                if (chosen.length === 2 && /^\|[\s:|-]+\|?$/.test(chosen[1].trim())) {
                    chosen.push(clampChars(rawLine, Math.max(12, maxChars - used)) + "…");
                }
            }
            break;
        }

        chosen.push(rawLine);
        used += nextCost;
        if (isFence) inFence = !inFence;
    }

    if (inFence) {
        chosen.push("```");
    }
    let out = chosen.join("\n").replace(/\n+$/, "");
    if (!inFence && out.slice(-1) !== "…") {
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
            "3. 刚更新插件请先重载，再点「HTTPS 提交授权」"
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
    return [singleLine(state.error, 66)];
}

function pushErrorBanner(rows, y, state) {
    const tips = diagnosticLines(state);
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

function pushEmptyCard(rows, context, authorized) {
    if (!authorized) {
        rows.push(
            { rect: [8, 4, WIDTH - 16, 150], r: 14, fill: "$card" },
            { circle: [24, 24, 5], fill: "$accent" },
            { text: "首次连接：完成 HTTPS 授权", at: [35, 29], size: 13.5, weight: 700, max_width: 320, fill: "$text" },
            { text: "1. 在「HTTPS 提交授权」填写完整接口地址：", at: [18, 52], size: 10.5, max_width: 345, fill: "$muted" },
            {
                rect: [18, 60, WIDTH - 36, 26],
                r: 8,
                fill: "$track",
                hit: { copy: DEFAULT_API_URL },
                hover: { opacity: 0.85, lift: 1, hint: "点击复制 DeepSeek 接口地址" }
            },
            { text: DEFAULT_API_URL + "  (点此复制)", at: [26, 77], size: 10, weight: 650, max_width: WIDTH - 52, fill: "$accent" },
            { text: "2. 密钥只填纯 sk-...，勿加 Bearer 和首尾空格", at: [18, 105], size: 10.5, max_width: 345, fill: "$muted" },
            { line: [18, 121, WIDTH - 18, 121], stroke: "$track", width: 1 },
            { text: "当前模型 " + context.modelBadge + (context.webSearchActive ? "（默认联网）" : "") + " · 授权后即可对话", at: [18, 140], size: 10, weight: 650, max_width: 345, fill: "$accent" }
        );
        return;
    }

    rows.push(
        { circle: [WIDTH / 2, 62, 12], fill: "$track" },
        { circle: [WIDTH / 2, 62, 5.5], fill: "$accent" },
        { text: PLUGIN_TITLE, at: [WIDTH / 2, 96], size: 13.5, weight: 700, align: "center", max_width: 340, fill: "$text" }
    );
}

function fitLinesWithinBudget(lines, budgetChars) {
    const fitted = [];
    let used = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (used + line.length <= budgetChars) {
            fitted.push(line);
            used += line.length;
        } else {
            const avail = budgetChars - used;
            if (avail > 2) {
                fitted.push(clampChars(line, avail - 1) + "…");
            }
            break;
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
    rows.push({ circle: [20, y + 14, 10], fill: "$track" });
    rows.push({ circle: [20, y + 14, 4.5], fill: "$accent" });
    rows.push({ rect: [36, y, 128, 30], r: 12, fill: "$track" });
    rows.push({ text: "正在生成回答…", at: [47, y + 19], size: 11.5, max_width: 108, fill: "$accent" });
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
            fill: p.active ? "#4F8CFF" : "$track",
            hit: { action: p.id },
            hover: { opacity: 0.88 }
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
    const sendFill = state.pending ? "#3A66B8" : "#4F8CFF";
    const sendHover = state.pending ? "#3A66B8" : "#3B78E7";
    const left1 = Math.floor((WIDTH - BTN_W * 2 - 16) / 2);
    const left2 = left1 + BTN_W + 16;

    return [
        {
            rect: [10, INPUT_BOX_Y, WIDTH - 20, INPUT_BOX_H],
            r: 10,
            fill: "$track",
            stroke: "$dim",
            width: 1.3
        },
        {
            rect: [left1, BTN_Y, BTN_W, BTN_H],
            r: 10,
            fill: sendFill,
            hit: { action: "ask" },
            hover: { fill: sendHover }
        },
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
            fill: isArchives ? "#4F8CFF" : "$track",
            hit: { action: isArchives ? "view_chat" : "view_archives" },
            hover: { opacity: 0.85 }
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

    if (state.archives.length === 0) {
        rows.push(
            { rect: [10, 12, WIDTH - 20, 112], r: 14, fill: "$card" },
            { circle: [28, 36, 5], fill: "$muted" },
            { text: "暂无归档对话", at: [42, 41], size: 13.5, weight: 700, max_width: 260, fill: "$text" },
            { text: "点击底部「新对话」时，会自动把当前非空对话归档到这里。", at: [22, 72], size: 11, max_width: WIDTH - 44, lines: 2, fill: "$muted" },
            {
                rect: [WIDTH / 2 - 52, 140, 104, 28],
                r: 10,
                fill: "#4F8CFF",
                hit: { action: "view_chat" },
                hover: { fill: "#3B78E7" }
            },
            { text: "返回对话", at: [WIDTH / 2, 158], size: 11.5, weight: 700, align: "center", max_width: 90, fill: "#FFFFFF" }
        );
    } else {
        let budget = Math.max(0, MAX_CANVAS_TEXT - countTreeTextChars(nodes) - 20);
        for (let i = 0; i < state.archives.length; i++) {
            const item = state.archives[i];
            if (budget < 24) break;
            const firstAnswer = item.messages.find(function (m) { return m.role === "assistant"; });
            const title = clampChars(item.title, 20);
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
                stroke: isCurrent ? "#4F8CFF" : "$track",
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

function computeStreamSeconds(answerText) {
    const isLong = charLength(answerText) > LONG_ANSWER_CHARS;
    const displayRaw = isLong ? collapsePreview(answerText, COLLAPSE_PREVIEW_CHARS) : answerText;
    const wrapped = wrap(displayRaw, MAX_AI_BUBBLE_W - BUBBLE_PAD_X, 11.5, 255);
    let nonEmptyCount = 0;
    for (let i = 0; i < wrapped.lines.length; i++) {
        if (wrapped.lines[i] !== "") nonEmptyCount++;
    }
    if (nonEmptyCount <= 4) return 2;
    return Math.max(2, Math.min(6, Math.ceil(nonEmptyCount / 4)));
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
        const rawBatchLen = toIdx - fromIdx;
        if (rawBatchLen <= 0) continue;
        const animLen = Math.min(6, rawBatchLen);
        const revealW = Math.min(287, lineClipW);
        for (let idx = fromIdx; idx < toIdx; idx++) {
            const entry = activeRows[idx];
            const k = idx - fromIdx;
            if (k < animLen) {
                const startX = -k * revealW;
                const endX = (animLen - k) * revealW;
                const maskW = (k + 1) * revealW + 4;
                lineGroups.push({
                    translate: [10, 6 + entry.rowIdx * lineHeight],
                    clip: [0, 0, lineClipW, lineHeight + 2],
                    group: [
                        {
                            text: entry.text,
                            at: [1, 12.5],
                            size: 11.5,
                            max_width: lineClipW,
                            fill: "$text"
                        },
                        {
                            rect: [{ bind: "s_" + b, map: [startX, endX] }, 0, maskW, lineHeight],
                            fill: "$track"
                        },
                        {
                            rect: [{ bind: "s_" + b, map: [startX, endX] }, 2, 2, 13],
                            r: 1,
                            fill: "#4F8CFF"
                        }
                    ]
                });
            } else {
                lineGroups.push({
                    text: entry.text,
                    at: [11, 18.5 + entry.rowIdx * lineHeight],
                    size: 11.5,
                    max_width: lineClipW,
                    fill: "$text"
                });
            }
        }
    }

    rows.push({
        translate: [boxX, y],
        clip: [0, 0, item.boxW, heightExpr],
        group: lineGroups
    });
}

function buildChatCanvas(state, context, authorized, nodes, nowSec) {
    const rows = [];
    const binds = {};
    let y = 6;

    if (state.messages.length === 0) {
        if (state.error) {
            y = pushErrorBanner(rows, y, state);
        } else {
            pushEmptyCard(rows, context, authorized);
        }
        if (state.pending) y = pushPendingBubble(rows, y);
    } else {
        const footerNodes = buildModelBarNodes(context).concat(buildInputAndButtonsNodes(state));
        const errorReserve = state.error ? 140 : 0;
        const fixedChars = countTreeTextChars(nodes) + countTreeTextChars(footerNodes) + countTreeTextChars(rows) + (state.pending ? 10 : 0) + errorReserve;
        let budget = Math.max(0, MAX_CANVAS_TEXT - fixedChars);

        const items = [];
        for (let i = state.messages.length - 1; i >= 0; i--) {
            const message = state.messages[i];
            const user = message.role === "user";
            const isLong = !user && charLength(message.content) > LONG_ANSWER_CHARS;
            const isExpanded = isLong && Boolean(state.expanded[String(i)]);
            const displayRaw = isLong && !isExpanded
                ? collapsePreview(message.content, COLLAPSE_PREVIEW_CHARS)
                : message.content;

            const maxBoxW = user ? MAX_USER_BUBBLE_W : MAX_AI_BUBBLE_W;
            const toggleLabel = isLong ? (isExpanded ? "收起" : "显示全文") : "";
            const hint = user ? "" : "点击复制完整回答";
            const overhead = hint.length + toggleLabel.length;
            if (budget < overhead + 8) break;

            const wrapped = wrap(displayRaw, maxBoxW - BUBBLE_PAD_X, 11.5, 255);
            const rawLines = wrapped.lines.filter(function (l, idx) {
                return l !== "" || (idx > 0 && idx < wrapped.lines.length - 1);
            });
            if (!rawLines.length && wrapped.lines.length) rawLines.push(wrapped.lines[0]);
            const lines = fitLinesWithinBudget(rawLines, Math.max(1, budget - overhead));
            if (!lines.length) continue;

            const lineChars = lines.reduce(function (sum, l) { return sum + l.length; }, 0);
            budget = Math.max(0, budget - overhead - lineChars);
            items.unshift({
                index: i,
                user: user,
                isLong: isLong,
                isExpanded: isExpanded,
                toggleLabel: toggleLabel,
                hint: hint,
                content: message.content,
                boxW: computeBubbleWidth(lines, maxBoxW),
                lines: lines
            });
            if (budget <= 10) break;
        }

        const canStreamLast = state.streamUntil > nowSec && state.streamStart < state.streamUntil &&
            state.messages.length > 0 && state.messages[state.messages.length - 1].role === "assistant";

        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const lineHeight = 16;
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
                    const toggleW = item.isExpanded ? 46 : 64;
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

        if (state.pending) {
            y = pushPendingBubble(rows, y);
        }
        if (state.error) {
            y = pushErrorBanner(rows, y, state);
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

function render(state, context, authorized, nowSec) {
    const roundCount = state.messages.filter(function (message) { return message.role === "user"; }).length;
    let statusState = "idle";
    if (state.error) statusState = "error";
    else if (state.pending) statusState = "running";
    else if (!authorized) statusState = "paused";
    else if (roundCount > 0) statusState = "succeeded";

    const webSuffix = context.webSearchActive ? " · 联网" : "";
    const rawLabel = state.error ? "连接异常 · " + context.shortModel
        : (state.pending ? "思考中 · " + context.shortModel
        : (!authorized ? "待完成 HTTPS 授权"
        : (roundCount > 0 ? "对话中 · " + context.shortModel + webSuffix : "神奇 DeepSeek · " + context.shortModel + webSuffix)));

    const status = {
        state: statusState,
        label: singleLine(rawLabel, MAX_LABEL_CHARS) || "神奇 DeepSeek",
        fields: state.view === "archives"
            ? []
            : [{ key: "prompt", label: "提问内容", value: text(state.draft, 200), max: 200, multiline: true }],
        actions: [{ id: "ask", label: "发送" }]
    };

    if (state.error) {
        status.alert = singleLine(state.error, MAX_ALERT_CHARS);
    } else if (!authorized) {
        status.alert = singleLine("请先点「HTTPS 提交授权」：填完整 .../chat/completions，密钥勿加 Bearer 和空格", MAX_ALERT_CHARS);
    }

    const activeStream = typeof nowSec === "number" && state.streamUntil > nowSec && state.streamStart < state.streamUntil;
    const cleanStorage = {
        messages: state.messages.slice(-MAX_MESSAGES),
        expanded: normalizeExpanded(state.expanded),
        archives: state.archives.slice(0, MAX_ARCHIVES),
        nextArchiveId: state.nextArchiveId,
        activeArchiveId: state.activeArchiveId,
        view: state.view,
        draft: text(state.draft, 200),
        error: singleLine(state.error, MAX_ALERT_CHARS),
        errorKind: singleLine(state.errorKind, 24),
        pending: Boolean(state.pending),
        model: context.activeSelection === context.configuredModel ? "" : singleLine(context.activeSelection, 80),
        baseConfig: context.baseConfig,
        streamStart: activeStream ? state.streamStart : 0,
        streamUntil: activeStream ? state.streamUntil : 0
    };

    while (cleanStorage.archives.length > 0 && byteLength(JSON.stringify(cleanStorage)) > MAX_STORAGE_BYTES) {
        cleanStorage.archives.pop();
    }

    return {
        status: status,
        canvas: canvas(state, context, authorized, nowSec),
        storage: cleanStorage
    };
}

function restorePendingUserDraft(state) {
    if (state.messages.length && state.messages[state.messages.length - 1].role === "user") {
        const last = state.messages.pop();
        if (!state.draft) state.draft = text(last.content, 200);
    }
}

function archiveCurrentMessages(state) {
    if (!state.messages.length) return;
    const msgs = state.messages.slice(-MAX_MESSAGES);
    const title = makeArchiveTitle(msgs);
    if (state.activeArchiveId) {
        const idx = state.archives.findIndex(function (a) { return a.id === state.activeArchiveId; });
        if (idx >= 0) {
            state.archives.splice(idx, 1);
            state.archives.unshift({ id: state.activeArchiveId, title: title, messages: msgs });
            state.archives = state.archives.slice(0, MAX_ARCHIVES);
            return;
        }
    }
    const id = "a" + state.nextArchiveId;
    state.nextArchiveId += 1;
    state.archives.unshift({ id: id, title: title, messages: msgs });
    state.archives = state.archives.slice(0, MAX_ARCHIVES);
}

function clearStream(state) {
    state.streamStart = 0;
    state.streamUntil = 0;
}

function refresh(input) {
    const nowSec = getNowSec(input);
    const state = readState(input && input.storage, nowSec);
    const authorized = Boolean(input && input.httpsPostAuthorized);
    if (state.pending) {
        state.pending = false;
        restorePendingUserDraft(state);
    }
    if (authorized && state.errorKind === "auth") {
        state.error = "";
        state.errorKind = "";
    }
    const context = readContext(input, state);
    return render(state, context, authorized, nowSec);
}

function action(input) {
    const nowSec = getNowSec(input);
    const state = readState(input && input.storage, nowSec);
    let context = readContext(input, state);
    const authorized = Boolean(input && input.httpsPostAuthorized);
    const act = input && input.action ? input.action : {};
    if (authorized && state.errorKind === "auth") {
        state.error = "";
        state.errorKind = "";
    }

    if (act.lastWrite) {
        state.pending = false;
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
                state.messages.push({ role: "assistant", content: result.answer });
                state.messages = state.messages.slice(-MAX_MESSAGES);
                state.error = "";
                state.errorKind = "";
                state.streamStart = nowSec;
                state.streamUntil = nowSec + computeStreamSeconds(result.answer);
            }
        }
        return render(state, context, authorized, nowSec);
    }

    const actId = String(act.id || "");

    if (actId === "view_archives") {
        clearStream(state);
        const form = act.form || {};
        if (typeof form.prompt === "string") {
            state.draft = text(form.prompt, 200);
        }
        state.view = "archives";
        return render(state, context, authorized, nowSec);
    }

    if (actId === "view_chat") {
        clearStream(state);
        state.view = "chat";
        return render(state, context, authorized, nowSec);
    }

    if (actId.indexOf("restore_archive_") === 0) {
        clearStream(state);
        const targetId = actId.slice("restore_archive_".length);
        const found = state.archives.find(function (a) { return a.id === targetId; });
        if (found) {
            if (state.messages.length && state.activeArchiveId !== targetId) {
                archiveCurrentMessages(state);
            }
            state.messages = found.messages.slice();
            state.activeArchiveId = found.id;
            state.expanded = {};
            state.error = "";
            state.errorKind = "";
            state.pending = false;
        }
        state.view = "chat";
        return render(state, context, authorized, nowSec);
    }

    if (actId.indexOf("delete_archive_") === 0) {
        clearStream(state);
        const targetId = actId.slice("delete_archive_".length);
        state.archives = state.archives.filter(function (a) { return a.id !== targetId; });
        if (state.activeArchiveId === targetId) {
            state.activeArchiveId = "";
        }
        return render(state, context, authorized, nowSec);
    }

    if (actId.indexOf("toggle_msg_") === 0) {
        clearStream(state);
        const idxKey = actId.slice("toggle_msg_".length);
        if (/^\d+$/.test(idxKey)) {
            if (state.expanded[idxKey]) delete state.expanded[idxKey];
            else state.expanded[idxKey] = true;
        }
        return render(state, context, authorized, nowSec);
    }

    if (actId === "set_model_flash" || actId === "set_model_pro") {
        if (state.pending) {
            state.pending = false;
            restorePendingUserDraft(state);
        }
        state.model = actId === "set_model_pro" ? "deepseek-v4-pro" : "deepseek-flash";
        state.baseConfig = context.baseConfig;
        state.error = "";
        state.errorKind = "";
        context = readContext(input, state);
        return render(state, context, authorized, nowSec);
    }

    if (actId === "clear") {
        void (act.form && act.form.prompt);
        if (state.pending) {
            state.pending = false;
            restorePendingUserDraft(state);
        }
        archiveCurrentMessages(state);
        return render({
            messages: [],
            expanded: {},
            archives: state.archives,
            nextArchiveId: state.nextArchiveId,
            activeArchiveId: "",
            view: "chat",
            draft: "",
            error: "",
            errorKind: "",
            pending: false,
            model: state.model,
            baseConfig: context.baseConfig,
            streamStart: 0,
            streamUntil: 0
        }, context, authorized, nowSec);
    }

    if (actId === "ask") {
        clearStream(state);
        const wasPending = state.pending;
        state.pending = false;
        const form = act.form || {};
        const prompt = text(form.prompt, 200);
        if (!prompt) {
            if (wasPending) restorePendingUserDraft(state);
            state.error = "请先输入你想问的问题。";
            state.errorKind = "empty";
            return render(state, context, authorized, nowSec);
        }
        if (!authorized) {
            if (wasPending) restorePendingUserDraft(state);
            state.draft = prompt;
            state.error = "未授权：请在插件设置「HTTPS 提交授权」填完整 /chat/completions 地址与纯密钥（勿加 Bearer）";
            state.errorKind = "auth";
            return render(state, context, authorized, nowSec);
        }
        if (wasPending && state.messages.length && state.messages[state.messages.length - 1].role === "user") {
            state.messages.pop();
        }
        state.messages.push({ role: "user", content: prompt });
        state.messages = state.messages.slice(-MAX_MESSAGES);
        state.draft = "";
        state.error = "";
        state.errorKind = "";
        state.pending = true;
        const output = render(state, context, authorized, nowSec);
        output.httpsPost = requestBody(state.messages, context);
        return output;
    }

    if (state.pending) {
        state.pending = false;
        restorePendingUserDraft(state);
    }
    return render(state, context, authorized, nowSec);
}
