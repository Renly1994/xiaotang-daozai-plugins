const W = 387;
const DEFAULT_URL = "http://127.0.0.1:8765/latest";
const CODE_HINTS = /(?:验证码|校验码|动态码|动态密码|临时密码|随机码|交易码|安全码|确认码|授权码|激活码|取件码|提取码|登录码|认证码|口令|code|otp|pin|passcode|token)/i;
const IGNORE_DIGITS = /^(?:1[3-9]\d{9}|400\d{7}|800\d{7}|95\d{3,6}|100\d{2,5}|0\d{2,3}-?\d{7,8}|20[1-3]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))$/;

function clean(s) {
    return String(s ?? "").replace(/[\x00-\x1f\x7f-\x9f]/g, " ").replace(/\s+/g, " ").trim();
}

function clip(s, max) {
    const arr = [...clean(s)];
    return arr.length <= max ? arr.join("") : (max > 1 ? arr.slice(0, max - 1).join("") + "…" : arr.slice(0, max).join(""));
}

function numSetting(settings, key, fallback, min, max) {
    const n = Number(settings && settings[key]);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

function boolSetting(settings, key, fallback) {
    const v = settings && settings[key];
    return v === "true" ? true : v === "false" ? false : fallback;
}

function parseTimestamp(val, fallbackSec) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        return val > 1e12 ? Math.floor(val / 1000) : Math.floor(val);
    }
    if (typeof val === "string" && val.trim()) {
        const s = val.trim();
        if (/^\d{10,13}$/.test(s)) {
            const n = Number(s);
            return n > 1e12 ? Math.floor(n / 1000) : n;
        }
        const parsed = Date.parse(s);
        if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed / 1000);
    }
    return fallbackSec;
}

function fmtTime(unixSec, offsetMin) {
    const d = new Date((unixSec + offsetMin * 60) * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function hashText(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
}

function extractSender(raw, explicitSender) {
    const given = clean(explicitSender);
    const sig = raw.match(/[【\[]([^】\]]{1,16})[】\]]/);
    if (sig && (!given || /^[+\d\s-]+$/.test(given))) {
        return clip(sig[1], 14);
    }
    if (given) return clip(given, 14);
    return sig ? clip(sig[1], 14) : "短信";
}

function extractCode(raw, digitsOnly) {
    const text = clean(raw);
    if (!text) return "";
    // 先剥离签名、链接、卡尾号、客服电话、日期时刻与金额，防止误提
    const stripped = text
        .replace(/[【\[][^】\]]{1,24}[】\]]/g, " ")
        .replace(/https?:\/\/\S+/gi, " ")
        .replace(/(?:尾号|卡号|后四位|后4位|账号|单号|订单号?|流水号?|电话|热线|客服|座机)[\s:：是为]*\d{3,16}/gi, " ")
        .replace(/\b1[3-9]\d{9}\b/g, " ")
        .replace(/\b(?:400|800|95\d{3}|100\d{2})[-\s\d]{0,10}/g, " ")
        .replace(/\b20\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}日?\b/g, " ")
        .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
        .replace(/\d+(?:\.\d+)?\s*(?:元|块钱?|折|%|℃)/g, " ");

    const kw = "(?:动态密码|临时密码|随机码|交易码|验证码|校验码|动态码|安全码|确认码|授权码|激活码|取件码|提取码|登录码|认证码|动态口令|口令|code|otp|pin|passcode)";
    const patterns = digitsOnly
        ? [
            new RegExp(kw + "(?:\\s*(?:is|for|为|是))?[^\\dA-Za-z]{0,12}(\\d{4,8})(?=$|[^\\dA-Za-z])", "i"),
            new RegExp("(?:^|[^\\dA-Za-z])(\\d{4,8})[^\\dA-Za-z]{0,12}(?:为您的|是您的|用于|" + kw + ")", "i"),
            /(?:^|[^\dA-Za-z])(\d{4,8})(?=$|[^\dA-Za-z])/
        ]
        : [
            new RegExp(kw + "(?:\\s*(?:is|for|为|是))?[^\\dA-Za-z]{0,12}(?:G-)?([A-Z0-9]{4,8})(?=$|[^\\dA-Za-z])", "i"),
            new RegExp("(?:^|[^\\dA-Za-z])([A-Z0-9]{4,8})[^\\dA-Za-z]{0,12}(?:为您的|是您的|用于|" + kw + ")", "i"),
            /(?:^|[^\dA-Za-z])(\d{4,8})(?=$|[^\dA-Za-z])/
        ];

    for (let i = 0; i < patterns.length; i++) {
        const m = stripped.match(patterns[i]);
        if (!m) continue;
        const candidate = m[1];
        if (!/\d/.test(candidate)) continue;
        if (digitsOnly && !/^\d{4,8}$/.test(candidate)) continue;
        if (IGNORE_DIGITS.test(candidate)) continue;
        if (i === patterns.length - 1 && !CODE_HINTS.test(text) && !/^\d{4,6}$/.test(candidate)) continue;
        return candidate;
    }
    return "";
}

function parseEntry(item, nowSec, digitsOnly, ignoreList) {
    if (item == null) return null;
    if (typeof item === "string") {
        const raw = clean(item);
        if (!raw) return null;
        if (ignoreList.some((kw) => raw.includes(kw))) return null;
        const code = extractCode(raw, digitsOnly);
        if (!code) return null;
        const sender = extractSender(raw, "");
        return { id: "txt-" + hashText(code + "|" + raw), code, sender, raw: clip(raw, 200), at: nowSec };
    }
    if (typeof item !== "object") return null;

    const raw = clean(item.content ?? item.text ?? item.message ?? item.msg ?? item.body ?? item.sms ?? item.raw ?? item.description ?? "");
    const explicitCode = clean(item.code ?? item.otp ?? item.pin ?? item.captcha ?? item.verify_code ?? item.verification_code ?? "");
    const combinedForIgnore = (raw + " " + explicitCode).trim();
    if (!combinedForIgnore) return null;
    if (ignoreList.some((kw) => combinedForIgnore.includes(kw))) return null;

    let code = "";
    if (explicitCode && (!digitsOnly || /^\d{4,8}$/.test(explicitCode)) && /^[A-Za-z0-9-]{4,12}$/.test(explicitCode)) {
        code = explicitCode;
    } else {
        code = extractCode(raw, digitsOnly);
    }
    if (!code) return null;

    const sender = extractSender(raw, item.sender ?? item.from ?? item.app ?? item.source ?? item.title ?? item.platform ?? item.bank ?? item.name);
    const at = parseTimestamp(item.timestamp ?? item.time ?? item.received_at ?? item.created_at ?? item.date, nowSec);
    const rawId = clean(item.id ?? item.msg_id ?? item.uuid ?? "");
    const id = clip(rawId ? "id-" + rawId : "h-" + hashText(`${sender}|${code}|${raw || code}`), 96);
    return {
        id,
        code,
        sender,
        raw: clip(raw || `${sender} 验证码 ${code}`, 200),
        at
    };
}

function parseSource(text, nowSec, digitsOnly, ignoreList) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed) return { entries: [], parseNote: "接口返回为空" };
    try {
        const data = JSON.parse(trimmed);
        let list = [];
        if (Array.isArray(data)) {
            list = data;
        } else if (data && typeof data === "object") {
            const arr = data.items ?? data.messages ?? data.records ?? data.list ?? (Array.isArray(data.data) ? data.data : null);
            if (Array.isArray(arr)) {
                list = arr;
            } else if (data.data && typeof data.data === "object") {
                list = [data.data];
            } else {
                list = [data];
            }
        } else if (typeof data === "string") {
            list = [data];
        }
        const entries = list.map((x) => parseEntry(x, nowSec, digitsOnly, ignoreList)).filter(Boolean);
        return { entries, parseNote: entries.length ? "" : "已接收数据，未识别到验证码" };
    } catch (_) {
        const one = parseEntry(trimmed, nowSec, digitsOnly, ignoreList);
        return { entries: one ? [one] : [], parseNote: one ? "" : "收到文本但未识别到验证码" };
    }
}

function normalizeStorage(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const records = Array.isArray(s.records)
        ? s.records.filter((r) => r && typeof r.id === "string" && typeof r.code === "string" && typeof r.at === "number")
        : [];
    return {
        records,
        selectedId: typeof s.selectedId === "string" ? s.selectedId : "",
        lastNoticeId: typeof s.lastNoticeId === "string" ? s.lastNoticeId : ""
    };
}

function mergeRecords(existing, incoming, maxCount) {
    const byId = new Map();
    for (const r of existing) byId.set(r.id, r);
    let newestIncoming = null;
    for (const r of incoming) {
        if (!byId.has(r.id)) {
            if (!newestIncoming || r.at >= newestIncoming.at) newestIncoming = r;
        }
        byId.set(r.id, r);
    }
    const merged = Array.from(byId.values()).sort((a, b) => b.at - a.at).slice(0, maxCount);
    return { merged, newestIncoming };
}

function wrapLines(s, maxCharsPerLine, maxLines) {
    const chars = [...clean(s)];
    if (!chars.length) return [];
    const lines = [];
    for (let i = 0; i < chars.length && lines.length < maxLines; i += maxCharsPerLine) {
        let seg = chars.slice(i, i + maxCharsPerLine).join("");
        if (lines.length === maxLines - 1 && i + maxCharsPerLine < chars.length) {
            seg = clip(seg, maxCharsPerLine);
        }
        lines.push(seg);
    }
    return lines;
}

function buildPinned(latest, nowSec, expireSec, maskPinned, supportsPrimary) {
    if (!latest) return null;
    const expiresAt = latest.at + expireSec;
    if (nowSec > expiresAt) return null;

    const displayCode = maskPinned ? "•".repeat(Math.min(6, latest.code.length)) : latest.code;
    const senderShort = clip(latest.sender || "短信", 5);
    const labelText = `${senderShort} ${displayCode}`;
    const estWidth = Math.min(156, Math.max(72, 24 + [...labelText].reduce((w, ch) => w + (ch.codePointAt(0) > 0x2e7f ? 11.5 : 7.2), 0)));

    const canvas = {
        width: Math.round(estWidth),
        fit_width: true,
        nodes: [
            { circle: [9, 11, 3.5], fill: "$accent" },
            { text: labelText, at: [18, 15], size: 11.5, weight: 700, fill: "$text", max_width: 132 }
        ]
    };
    if (supportsPrimary) {
        canvas.primary = { action: "copy_latest", label: "复制" };
    }
    return { canvas };
}

function buildCanvas(state) {
    const { sourceStatus, alias, records, current, nowSec, expireSec, offsetMin, parseNote } = state;
    const nodes = [];
    const binds = {};

    const badgeColor = sourceStatus === "ready" ? "#2FC27E" : sourceStatus === "offline" ? "#E06C75" : "#E6A23C";
    const badgeLabel = sourceStatus === "ready" ? "5s 同步" : sourceStatus === "offline" ? "未连接" : "待授权";

    // 顶栏
    nodes.push(
        { text: "手机验证码", at: [0, 18], size: 15, weight: 700, fill: "$text" },
        { text: clip(alias, 10), at: [84, 17], size: 10.5, fill: "$dim", max_width: 120 },
        { rect: [W - 70, 3, 70, 19], r: 9.5, fill: "$card" },
        { circle: [W - 59, 12.5, 3], fill: badgeColor },
        { text: badgeLabel, at: [W - 51, 16], size: 9.5, weight: 600, fill: "$muted" }
    );

    if (!current) {
        nodes.push({ rect: [0, 32, W, 196], r: 12, fill: "$card" });
        if (sourceStatus === "unconfigured") {
            nodes.push(
                { text: "请先授权本机回环数据源", at: [16, 62], size: 14, weight: 700, fill: "$text" },
                { text: "1. 在「已安装 › 授权数据源」确认默认地址：", at: [16, 88], size: 11, fill: "$muted" },
                { text: DEFAULT_URL, at: [16, 108], size: 11.5, weight: 600, fill: "$accent" },
                { text: "2. 本机接收端将手机短信以 JSON 或文本返回于该地址", at: [16, 132], size: 11, fill: "$muted", max_width: W - 32 },
                { text: "3. 收到新短信后将自动弹窗并常驻胶囊一键复制", at: [16, 152], size: 11, fill: "$muted", max_width: W - 32 },
                {
                    rect: [16, 174, 118, 30], r: 8, fill: "$accent",
                    hover: { opacity: 0.88, hint: "复制默认回环地址" },
                    hit: { copy: DEFAULT_URL }
                },
                { text: "复制默认地址", at: [75, 193], size: 11.5, weight: 700, align: "center", fill: "#FFFFFF" }
            );
        } else if (sourceStatus === "offline") {
            nodes.push(
                { text: "本机接收端未响应", at: [16, 72], size: 14, weight: 700, fill: "#E06C75" },
                { text: "请确认本机 HTTP 接收端已启动且监听地址与授权一致。", at: [16, 98], size: 11, fill: "$muted", max_width: W - 32 },
                { text: "已保存的历史记录会保留在本地，恢复连接后自动同步。", at: [16, 120], size: 11, fill: "$dim", max_width: W - 32 }
            );
        } else {
            nodes.push(
                { text: "已连接，等待验证码短信", at: [16, 72], size: 14, weight: 700, fill: "$text" },
                { text: parseNote || "当收到含 4–8 位验证码的短信时将自动提取并展示", at: [16, 98], size: 11, fill: "$muted", max_width: W - 32 }
            );
        }
        return { height: 236, nodes };
    }

    // 主卡片：当前验证码
    const expiresAt = current.at + expireSec;
    const isExpired = nowSec > expiresAt;
    const timeStr = fmtTime(current.at, offsetMin);
    if (!isExpired) {
        binds.remain = { countdown: { target_at: expiresAt, format: "HH:mm:ss" } };
    }

    nodes.push({ rect: [0, 30, W, 126], r: 12, fill: "$card" });
    nodes.push(
        { rect: [14, 42, Math.min(116, Math.max(44, [...current.sender].length * 12 + 18)), 20], r: 6, fill: "$track" },
        { text: clip(current.sender, 10), at: [23, 56], size: 10.5, weight: 700, fill: "$accent", max_width: 100 },
        { text: timeStr, at: [138, 56], size: 10.5, fill: "$dim" },
        {
            text: isExpired ? "已过期" : "有效 {remain}",
            at: [W - 14, 56], size: 10.5, weight: 600, align: "right",
            fill: isExpired ? "$dim" : "#2FC27E"
        }
    );

    // 验证码大字（整块点击即可复制）+ 复制按钮
    nodes.push(
        {
            rect: [14, 68, 256, 44], r: 8, fill: "#00000000",
            hover: { fill: "$track", hint: "点击复制验证码 " + current.code },
            hit: { copy: current.code }
        },
        {
            id: "main-code",
            text: current.code,
            at: [18, 102], size: 30, weight: 800,
            fill: isExpired ? "$muted" : "$text",
            roll: true,
            max_width: 248
        },
        {
            rect: [W - 92, 73, 78, 32], r: 8, fill: isExpired ? "$track" : "$accent",
            hover: { opacity: 0.88, hint: "复制 " + current.code },
            hit: { copy: current.code }
        },
        {
            text: "复制",
            at: [W - 53, 93], size: 12, weight: 700, align: "center",
            fill: isExpired ? "$text" : "#FFFFFF"
        }
    );

    // 原文两行预览
    const previewLines = wrapLines(current.raw, 34, 2);
    if (previewLines[0]) {
        nodes.push({ text: previewLines[0], at: [14, 130], size: 10.5, fill: "$muted", max_width: W - 28 });
    }
    if (previewLines[1]) {
        nodes.push({ text: previewLines[1], at: [14, 146], size: 10.5, fill: "$dim", max_width: W - 28 });
    }

    // 最近历史记录区 + 清空按钮
    nodes.push(
        { text: `最近记录 (${records.length})`, at: [2, 174], size: 10.5, weight: 700, fill: "$dim" },
        {
            rect: [W - 50, 160, 50, 20], r: 6, fill: "$card",
            hover: { fill: "$track", hint: "清空本地记录" },
            hit: { action: "clear_history" }
        },
        { text: "清空", at: [W - 25, 173], size: 10, fill: "$muted", align: "center" }
    );

    const visibleList = records.slice(0, 3);
    visibleList.forEach((rec, idx) => {
        const y = 184 + idx * 24;
        const active = rec.id === current.id;
        const exp = nowSec > rec.at + expireSec;
        nodes.push(
            {
                rect: [0, y, W - 46, 21], r: 6,
                fill: active ? "$track" : "$card",
                hover: { fill: "$track", hint: "查看 " + rec.sender },
                hit: { action: "select_" + idx }
            },
            { text: clip(rec.sender, 7), at: [8, y + 14], size: 10, weight: active ? 700 : 500, fill: active ? "$accent" : "$muted", max_width: 86 },
            { text: rec.code, at: [104, y + 14], size: 10.5, weight: 700, fill: exp ? "$dim" : "$text", max_width: 96 },
            { text: fmtTime(rec.at, offsetMin), at: [W - 54, y + 14], size: 9.5, align: "right", fill: "$dim" },
            {
                rect: [W - 42, y, 42, 21], r: 6, fill: "$card",
                hover: { fill: "$track", hint: "复制 " + rec.code },
                hit: { copy: rec.code }
            },
            { text: "复制", at: [W - 21, y + 14], size: 9.5, align: "center", fill: "$text" }
        );
    });

    const totalHeight = Math.min(264, 186 + visibleList.length * 24 + 4);
    return { height: totalHeight, binds, nodes };
}

function run(input, act) {
    const nowSec = Math.floor((Number(input && input.now) || Date.now()) / 1000);
    const offsetMin = input && input.tz && typeof input.tz.offset_minutes === "number" ? input.tz.offset_minutes : 480;
    const settings = (input && input.settings) || {};
    const source = (input && input.source) || { status: "unconfigured" };

    const alias = clean(settings.source_alias) || "我的手机";
    const expireMinutes = numSetting(settings, "expire_minutes", 5, 1, 60);
    const expireSec = expireMinutes * 60;
    const digitsOnly = boolSetting(settings, "digits_only", false);
    const maxHistory = numSetting(settings, "max_history", 5, 1, 10);
    const notifyNew = boolSetting(settings, "notify_new", true);
    const maskPinned = boolSetting(settings, "mask_pinned", false);

    const rawIgnore = clean(settings.ignore_keywords);
    const ignoreList = !rawIgnore || rawIgnore === "-"
        ? []
        : rawIgnore.split(/[,，]/).map((x) => x.trim()).filter(Boolean);

    let store = normalizeStorage(input && input.storage);
    let parseNote = "";
    let newestIncoming = null;

    if (act && act.id === "clear_history") {
        store = { records: [], selectedId: "", lastNoticeId: store.lastNoticeId };
    } else if (source.status === "ready") {
        const parsed = parseSource(source.text, nowSec, digitsOnly, ignoreList);
        parseNote = parsed.parseNote;
        if (parsed.entries.length) {
            const merged = mergeRecords(store.records, parsed.entries, maxHistory);
            store.records = merged.merged;
            newestIncoming = merged.newestIncoming;
            if (newestIncoming) store.selectedId = newestIncoming.id;
        } else {
            store.records = store.records.slice(0, maxHistory);
        }
    } else {
        store.records = store.records.slice(0, maxHistory);
    }

    if (act && typeof act.id === "string" && act.id.startsWith("select_")) {
        const idx = Number(act.id.slice(7));
        if (Number.isInteger(idx) && store.records[idx]) {
            store.selectedId = store.records[idx].id;
        }
    }

    const latest = store.records[0] || null;
    const current = store.records.find((r) => r.id === store.selectedId) || latest;
    if (current) store.selectedId = current.id;

    // 系统弹窗提醒：仅对未过期的全新记录触发一次
    let notice = null;
    if (!act && notifyNew && newestIncoming && newestIncoming.id !== store.lastNoticeId && nowSec <= newestIncoming.at + expireSec) {
        notice = {
            id: clip(newestIncoming.id, 128),
            title: clip(`${newestIncoming.sender} · 验证码 ${newestIncoming.code}`, 40),
            body: clip(newestIncoming.raw, 120),
            icon: "plane"
        };
        store.lastNoticeId = newestIncoming.id;
    }

    const actions = latest
        ? [
            { id: "copy_latest", label: "复制", copy: latest.code },
            { id: "clear_history", label: "清空" }
        ]
        : [
            { id: "copy_url", label: "复制地址", copy: DEFAULT_URL }
        ];

    const stateKind = source.status === "offline"
        ? "offline"
        : source.status === "unconfigured"
            ? "idle"
            : latest && nowSec <= latest.at + expireSec
                ? "succeeded"
                : "idle";

    const label = source.status === "unconfigured"
        ? "等待授权数据源"
        : source.status === "offline"
            ? "接收端未连接"
            : latest
                ? `${latest.sender} · ${latest.code}`
                : "等待短信验证码";

    const status = {
        state: stateKind,
        label: clip(label, 40),
        actions
    };
    if (latest) {
        status.observed_at = latest.at;
    }

    const out = {
        status,
        canvas: buildCanvas({
            sourceStatus: source.status,
            alias,
            records: store.records,
            current,
            nowSec,
            expireSec,
            offsetMin,
            parseNote
        }),
        pinned: buildPinned(latest, nowSec, expireSec, maskPinned, input && input.supports_pinned_primary === true),
        storage: store
    };
    if (notice) out.notice = notice;
    return out;
}

function refresh(input) {
    return run(input, null);
}

function action(input) {
    return run(input, (input && input.action) || null);
}
