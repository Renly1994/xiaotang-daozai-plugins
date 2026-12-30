// 岛仔插件：AI翻译（本机回环版）
// 插件不直接联网：点击「翻译」后向本机中转服务（127.0.0.1:18990）提交文本。
// 请求里的 Bearer 是本机中转的配对凭据；上游 API Key 由用户配置在中转端，
// 不会下发到插件。状态页画布提供「译自 → 译为」语言选择（可点按），
// 文本、语言选择和上一次译文保存在 storage。
var MAX_CHARS = 1000;
var MAX_TEXT_BYTES = 4000;
var MAX_RESULT = 1000;
var PENDING_TIMEOUT_MS = 150000;
var RECEIPT_TIMEOUT_MS = 15000;
var LANG_NAMES = {
    auto: "自动检测",
    zh: "简体中文",
    en: "英文",
    ja: "日文",
    ko: "韩文",
    fr: "法文",
    de: "德文"
};
var SRC_LANGS = [
    { code: "auto", chip: "自动", name: "自动检测" },
    { code: "zh", chip: "中", name: "简体中文" },
    { code: "en", chip: "英", name: "英文" },
    { code: "ja", chip: "日", name: "日文" },
    { code: "ko", chip: "韩", name: "韩文" },
    { code: "fr", chip: "法", name: "法文" },
    { code: "de", chip: "德", name: "德文" }
];
var DST_LANGS = SRC_LANGS.slice(1);
var RELAY_HINT = "请先授权本机中转：设置→插件→已安装→AI翻译→授权数据源，读地址填 http://127.0.0.1:18990/poll，配对凭据填本机中转的配对 token";
var RELAY_OFF_HINT = "本机中转服务未运行：请先启动本机中转（127.0.0.1:18990）";

// 按 Unicode 字符（码点）截断：不拆开代理对，也不会留下孤立的代理码元。
function clip(value, limit) {
    var s = value === null || value === undefined ? "" : String(value);
    var out = "", count = 0;
    for (var i = 0; i < s.length && count < limit; i++) {
        var code = s.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff) {
            var next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
            if (next >= 0xdc00 && next <= 0xdfff) {
                out += s.slice(i, i + 2);
                i++;
                count++;
                continue;
            }
            continue;
        }
        if (code >= 0xdc00 && code <= 0xdfff) continue;
        out += s.charAt(i);
        count++;
    }
    return out;
}

function charLen(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
            var d = s.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) i++;
        }
        n++;
    }
    return n;
}

function oneLine(value, limit) {
    return clip(String(value === null || value === undefined ? "" : value)
        .replace(/[\r\n\t]+/g, " ")
        .replace(/\s+/g, " ")
        .trim(), limit);
}

function cleanText(value, limit) {
    var s = String(value === null || value === undefined ? "" : value)
        .replace(/\r\n?/g, "\n")
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "")
        .replace(/[\u200b-\u200d\ufeff]/g, "")
        .trim();
    if (s.length >= 2) {
        var a = s.charAt(0), b = s.charAt(s.length - 1);
        if ((a === '"' && b === '"') || (a === "'" && b === "'") || (a === "`" && b === "`")) {
            s = s.slice(1, -1).trim();
        }
    }
    return clip(s, limit);
}

function stripMarkdown(text) {
    var s = String(text === null || text === undefined ? "" : text);
    s = s.replace(/```[a-zA-Z0-9_-]*\s*\n?/g, "").replace(/```/g, "");
    s = s.replace(/\*\*([^*\n]+?)\*\*/g, "$1").replace(/__([^_\n]+?)__/g, "$1");
    s = s.replace(/`([^`\n]+?)`/g, "$1");
    s = s.replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/^\s*>\s?/gm, "");
    s = s.replace(/^\s*(\*\*|__)(.+?)\1\s*$/gm, "$2");
    return s;
}

function truncateUtf8(s, maxBytes) {
    var out = "", bytes = 0;
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i), w = 3;
        if (c <= 0x7f) w = 1;
        else if (c <= 0x7ff) w = 2;
        else if (c >= 0xd800 && c <= 0xdbff) {
            var n = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
            if (n >= 0xdc00 && n <= 0xdfff) w = 4;
            else continue;
        } else if (c >= 0xdc00 && c <= 0xdfff) {
            continue;
        }
        if (bytes + w > maxBytes) break;
        if (w === 4) { out += s.slice(i, i + 2); bytes += 4; i++; }
        else { out += s.charAt(i); bytes += w; }
    }
    return out;
}

function validSrc(code) {
    for (var i = 0; i < SRC_LANGS.length; i++) if (SRC_LANGS[i].code === code) return code;
    return "auto";
}

function validDst(code) {
    for (var i = 0; i < DST_LANGS.length; i++) if (DST_LANGS[i].code === code) return code;
    return "zh";
}

function langName(code) {
    return LANG_NAMES[code] || "未知语言";
}

function activeConfig(settings) {
    var s = settings || {};
    return { model: oneLine(s.model, 80) || "gpt-4o-mini" };
}

function nowOf(input) {
    return Number.isFinite(Number(input && input.now)) ? Number(input.now) : Date.now();
}

function loadStorage(raw) {
    var s = raw && typeof raw === "object" ? raw : {};
    var out = {
        text: typeof s.text === "string" ? clip(s.text, MAX_CHARS) : "",
        src: validSrc(typeof s.src === "string" ? s.src : "auto"),
        dst: validDst(typeof s.dst === "string" ? s.dst : "zh"),
        lastResult: null,
        lastError: oneLine(s.lastError, 240),
        lastNote: oneLine(s.lastNote, 120),
        pending: null
    };
    if (s.lastResult && typeof s.lastResult === "object") {
        var resultText = cleanText(s.lastResult.text, MAX_RESULT);
        if (resultText) {
            out.lastResult = {
                text: resultText,
                model: oneLine(s.lastResult.model, 80),
                src: typeof s.lastResult.src === "string" && s.lastResult.src
                    ? validSrc(s.lastResult.src) : "",
                dst: typeof s.lastResult.dst === "string" && s.lastResult.dst
                    ? validDst(s.lastResult.dst) : "",
                truncated: s.lastResult.truncated === true,
                at: Number.isFinite(Number(s.lastResult.at)) ? Number(s.lastResult.at) : 0
            };
        }
    }
    if (s.pending && typeof s.pending === "object") {
        var rawId = oneLine(s.pending.id, 40);
        out.pending = {
            id: /^[A-Za-z0-9_-]{1,40}$/.test(rawId) ? rawId : "",
            at: Number.isFinite(Number(s.pending.at)) ? Number(s.pending.at) : 0,
            model: oneLine(s.pending.model, 80),
            src: validSrc(typeof s.pending.src === "string" ? s.pending.src : out.src),
            dst: validDst(typeof s.pending.dst === "string" ? s.pending.dst : out.dst)
        };
    }
    return out;
}

function readSource(input) {
    var src = input && input.source;
    if (!src || typeof src !== "object") return { status: "unconfigured", poll: null };
    var st = typeof src.status === "string" ? src.status : "unconfigured";
    if (st === "ready") {
        var poll = null;
        if (typeof src.text === "string" && src.text) {
            try {
                var obj = JSON.parse(src.text);
                if (obj && typeof obj === "object") poll = obj;
            } catch (e) { poll = null; }
        }
        return { status: "ready", poll: poll };
    }
    return { status: st === "offline" ? "offline" : "unconfigured", poll: null };
}

function mapError(value) {
    var msg = oneLine(value, 300);
    if (/本机动作/.test(msg)) return "本机中转无响应：请确认本机中转服务正在运行";
    if (/无法连接上游/.test(msg)) return "无法连接上游服务，请检查中转配置的上游地址与网络";
    if (/Invalid token|\b401\b/i.test(msg)) {
        // 本机配对 401 与上游 API Key 401 分开提示，避免用户改错凭据。
        if (/配对|pairing|本机中转/i.test(msg)) {
            return "配对凭据无效（401）：请检查授权数据源里的配对 token 与本机中转配置";
        }
        return "上游 API Key 无效或已过期（401）：请检查本机中转配置里的上游 API Key";
    }
    if (/\b403\b/.test(msg)) return "没有权限或接口被拒绝（403）：" + msg;
    if (/\b404\b/.test(msg)) return "接口或模型不存在（404），请检查设置里的模型名称";
    if (/\b429\b/.test(msg)) return "请求过于频繁或额度不足（429），请稍后重试";
    if (/\b400\b/.test(msg)) return "请求被拒绝（400）：" + msg;
    if (/超时|timeout/i.test(msg)) return "请求超时，请稍后重试";
    return "翻译失败：" + (msg || "未知错误");
}

function finishResult(storage, obj, pending, now) {
    var content = stripMarkdown(cleanText(obj.text, MAX_RESULT + 2)).trim();
    storage.pending = null;
    if (!content) {
        storage.lastError = "接口返回内容为空";
        return;
    }
    var tooLong = charLen(content) > MAX_RESULT;
    if (tooLong) content = clip(content, MAX_RESULT - 1) + "…";
    var truncated = obj.truncated === true || tooLong;
    storage.lastResult = {
        text: content,
        model: pending.model,
        src: pending.src,
        dst: pending.dst,
        truncated: truncated,
        at: now
    };
    storage.lastError = "";
    storage.lastNote = truncated
        ? (tooLong ? "译文过长已截断，可分段翻译" : "上游标记译文被截断，可分段翻译")
        : "";
}

// 只有真正读到新的 GET /poll 回执时才调用（refresh 路径）。
// action 的写回执走 finishTranslation，不能拿 POST 之前的旧 source 来判任务丢失。
function applyPoll(input, storage, now) {
    var info = readSource(input);
    if (!storage.pending) return info;
    var p = storage.pending;
    if (!Number.isFinite(p.at) || now - p.at > PENDING_TIMEOUT_MS) {
        storage.pending = null;
        storage.lastError = "翻译超时，请重新点击翻译";
        return info;
    }
    if (!p.id) {
        if (now - p.at > RECEIPT_TIMEOUT_MS) {
            storage.pending = null;
            storage.lastError = "未收到本机中转回执，请确认本机中转服务正在运行";
        }
        return info;
    }
    if (info.status !== "ready" || !info.poll) return info;
    var obj = info.poll;
    if (obj.id && String(obj.id) === p.id) {
        if (obj.state === "done") {
            finishResult(storage, obj, p, now);
        } else if (obj.state === "error") {
            storage.pending = null;
            storage.lastError = mapError(obj.error);
        }
    } else if (!obj.id || obj.state === "idle") {
        storage.pending = null;
        storage.lastError = "本机中转已重启或任务已丢失，请重新点击翻译";
    }
    return info;
}

function langRow(nodes, label, y, items, activeCode, prefix) {
    // 画布文字以 at 为基线：20 高芯片的 11 号字基线在 y+14，居中时 at.x 取芯片中线。
    nodes.push({
        text: label, at: [16, y + 14], size: 11, fill: "$dim"
    });
    var chipW = 32, chipH = 20, gap = 4, x0 = 52;
    for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var x = x0 + i * (chipW + gap);
        var selected = item.code === activeCode;
        nodes.push({
            rect: [x, y, chipW, chipH],
            r: 6,
            fill: selected ? "$accent" : "$track",
            hit: { action: prefix + item.code },
            hover: { opacity: 0.85 }
        });
        nodes.push({
            text: item.chip,
            at: [x + chipW / 2, y + 14],
            size: 11,
            align: "center",
            max_width: chipW,
            fill: selected ? "#FFFFFF" : "$muted"
        });
    }
}

function resultMeta(res) {
    return langName(res.src || "") + "→" + langName(res.dst || "") + (res.model ? " · " + res.model : "");
}

function render(input, storage, allowPoll) {
    var config = activeConfig(input.settings);
    var now = nowOf(input);
    // 只有实际的刷新轮询才用 source 对照 pending；action 路径不拿旧 source 判任务状态。
    var srcInfo = allowPoll ? applyPoll(input, storage, now) : readSource(input);

    // 页面标题由宿主绘制（AI翻译）；画布只保留模型/语言信息与「译自 / 译为」芯片。
    var nodes = [
        {
            text: config.model + " · " + langName(storage.src) + " → " + langName(storage.dst),
            at: [16, 14], size: 11, fill: "$muted", max_width: 355
        },
        { line: [16, 27, 371, 27], stroke: "$track", width: 1 }
    ];
    langRow(nodes, "译自", 36, SRC_LANGS, storage.src, "src_");
    langRow(nodes, "译为", 62, DST_LANGS, storage.dst, "dst_");

    var hintText = "";
    if (srcInfo.status === "unconfigured") hintText = RELAY_HINT;
    else if (srcInfo.status === "offline") hintText = RELAY_OFF_HINT;

    var res = storage.lastResult;
    // 译文带着生成时的语言/模型元数据；切换语言或模型后不把它当作当前选择的结果。
    var matches = !!res && res.src === storage.src && res.dst === storage.dst && res.model === config.model;

    var resultLabel = "译文";
    // 字段标签上限 28 字：旧结果用短标签，语言/模型/截断信息放到摘要里。
    if (res && !matches) resultLabel = "译文（旧结果）";
    else if (res && res.truncated) resultLabel = "译文（已截断）";

    var resultText = "";
    if (storage.pending) resultText = "正在翻译，请稍候…";
    else if (storage.lastError) resultText = storage.lastError;
    else if (res) resultText = res.text;
    else if (hintText) resultText = hintText;

    var state = storage.pending ? "running"
        : (storage.lastError ? "error" : ((res && matches) ? "succeeded" : "idle"));
    var summary = "就绪";
    if (storage.pending) summary = "正在翻译…";
    else if (storage.lastError) summary = oneLine(storage.lastError, 80);
    else if (res && matches) summary = oneLine((res.truncated ? "译文已截断：" : "") + res.text, 80);
    else if (res) summary = oneLine("旧结果：" + resultMeta(res) + (res.truncated ? "（已截断）" : "") + "，请重新翻译", 80);

    var actions = [
        { id: "translate", label: "翻译" },
        { id: "clear", label: "清空" }
    ];
    if (res && matches && !storage.pending && !storage.lastError) {
        actions.push({ id: "copy", label: "复制译文", copy: clip(res.text, 2000) });
    }

    var status = {
        state: state,
        label: "AI翻译",
        summary: summary,
        fields: [
            {
                key: "text",
                label: "原文",
                value: storage.text,
                max: MAX_CHARS,
                multiline: true
            },
            {
                key: "result",
                label: resultLabel,
                value: clip(resultText, MAX_RESULT),
                max: MAX_RESULT,
                multiline: true
            }
        ],
        actions: actions
    };
    return {
        status: status,
        canvas: { height: 90, nodes: nodes },
        storage: storage
    };
}

function startTranslation(input, storage) {
    var config = activeConfig(input.settings);
    var info = readSource(input);
    if (info.status === "unconfigured") {
        storage.lastError = RELAY_HINT;
        return render(input, storage, false);
    }
    if (info.status === "offline") {
        storage.lastError = RELAY_OFF_HINT;
        return render(input, storage, false);
    }
    if (storage.pending) {
        return render(input, storage, false);
    }
    var raw = input.action && input.action.form && typeof input.action.form.text === "string"
        ? input.action.form.text : storage.text;
    var text = truncateUtf8(cleanText(raw, MAX_CHARS), MAX_TEXT_BYTES);
    if (!text) {
        storage.lastError = "请先粘贴要翻译的文本";
        return render(input, storage, false);
    }
    storage.text = clip(text, MAX_CHARS);
    storage.lastError = "";
    var now = nowOf(input);
    storage.pending = {
        id: "",
        at: now,
        model: config.model,
        src: storage.src,
        dst: storage.dst
    };
    var output = render(input, storage, false);
    output.request = {
        key: "translate",
        method: "POST",
        body: {
            text: text,
            model: config.model,
            src_lang: storage.src,
            target_lang: storage.dst
        }
    };
    return output;
}

function finishTranslation(input, storage) {
    var write = input.action && input.action.lastWrite ? input.action.lastWrite : null;
    var pending = storage.pending;
    if (!pending) return render(input, storage, false);
    if (!write) {
        storage.pending = null;
        storage.lastError = "未收到本机中转回执，请稍后重试";
        return render(input, storage, false);
    }
    if (write.error) {
        storage.pending = null;
        storage.lastError = mapError(write.error);
        return render(input, storage, false);
    }
    var status = Number(write.status);
    var body = write.body;
    if (typeof body === "string") {
        try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    if (!Number.isFinite(status) || status < 200 || status >= 300) {
        var detail = "HTTP " + status + (body && typeof body === "object" && body.error ? ": " + body.error : "");
        storage.pending = null;
        storage.lastError = mapError(detail);
        return render(input, storage, false);
    }
    if (!body || typeof body !== "object") {
        storage.pending = null;
        storage.lastError = "本机中转返回格式异常，请查看 relay.log";
        return render(input, storage, false);
    }
    if (body.state === "done") {
        finishResult(storage, body, pending, nowOf(input));
        return render(input, storage, false);
    }
    if (body.state === "error") {
        storage.pending = null;
        storage.lastError = mapError(body.error || "本机中转返回错误");
        return render(input, storage, false);
    }
    if (body.state === "pending") {
        var id = oneLine(body.id, 40);
        if (!id) {
            storage.pending = null;
            storage.lastError = "本机中转未返回任务编号，请重试";
            return render(input, storage, false);
        }
        storage.pending = {
            id: id,
            at: nowOf(input),
            model: pending.model,
            src: pending.src,
            dst: pending.dst
        };
        storage.lastError = "";
        // 写入回执只记录任务 id；等下一次 refresh 真正轮询 /poll 时再对照 id。
        return render(input, storage, false);
    }
    storage.pending = null;
    storage.lastError = mapError(body.error || "本机中转返回未知状态");
    return render(input, storage, false);
}

function pickLanguage(input, storage, id) {
    if (id.indexOf("src_") === 0) {
        storage.src = validSrc(id.slice(4));
        return true;
    }
    if (id.indexOf("dst_") === 0) {
        storage.dst = validDst(id.slice(4));
        return true;
    }
    return false;
}

function refresh(input) {
    var data = input || {};
    return render(data, loadStorage(data.storage), true);
}

function action(input) {
    var data = input || {};
    var current = data.action || {};
    var storage = loadStorage(data.storage);
    if (current.lastWrite) return finishTranslation(data, storage);
    var id = typeof current.id === "string" ? current.id : "";
    if (id === "clear") {
        if (storage.pending) {
            storage.lastError = "正在翻译，请稍候再清空";
        } else {
            storage.text = "";
            storage.lastResult = null;
            storage.lastError = "";
            storage.lastNote = "";
        }
        return render(data, storage, false);
    }
    if (id === "translate") return startTranslation(data, storage);
    if (pickLanguage(data, storage, id)) return render(data, storage, false);
    return render(data, storage, false);
}
