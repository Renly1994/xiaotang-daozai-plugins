// 岛仔插件：文本字数统计（移植自本地 Python 字数统计工具）
// 统计规则与原脚本一致：
//   汉字 = [\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]
//   英文单词 = [a-zA-Z0-9]+(?:[-'][a-zA-Z0-9]+)*
//   总字数 = 汉字数 + 英文单词数
// 检测结果与文本保存在插件 storage 里，重开状态页或展开顶部胶囊后仍可恢复；
// 点「清空」会一并删除。
var HANZI_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g;
var WORD_RE = /[a-zA-Z0-9]+(?:[-'][a-zA-Z0-9]+)*/g;
var MAX_CHARS = 1000;

// 按 Unicode 字符（码点）截断：不拆开代理对，也不会留下孤立的代理码元。
function clip(text, limit) {
    var s = text === null || text === undefined ? "" : String(text);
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

function countText(text) {
    var hanzi = (text.match(HANZI_RE) || []).length;
    var words = (text.match(WORD_RE) || []).length;
    return { hanzi: hanzi, words: words, total: hanzi + words };
}

function buildOutput(input, text, checked) {
    var title = "文本字数统计";
    var storedText = clip(text, MAX_CHARS);
    var counts = checked ? countText(storedText) : { hanzi: 0, words: 0, total: 0 };

    var nodes = [
        { text: title, at: [16, 24], size: 14, weight: 700, fill: "$text", max_width: 355 }
    ];
    if (checked) {
        var cols = [
            { x: 16, label: "汉字", value: counts.hanzi },
            { x: 145, label: "英文单词", value: counts.words },
            { x: 274, label: "总字数", value: counts.total }
        ];
        for (var i = 0; i < cols.length; i++) {
            nodes.push({ text: String(cols[i].value), at: [cols[i].x, 62], size: 24, weight: 700, fill: "$accent" });
            nodes.push({ text: cols[i].label, at: [cols[i].x, 82], size: 11, fill: "$muted" });
        }
    } else {
        nodes.push({ text: "粘贴文本后点「开始检测」，或按 Ctrl+Enter", at: [16, 58], size: 12, fill: "$muted" });
        nodes.push({ text: "汉字 / 英文单词 / 总字数", at: [16, 82], size: 11, fill: "$dim" });
    }

    var status = {
        state: checked ? "succeeded" : "idle",
        label: title,
        fields: [
            {
                key: "text",
                label: "粘贴文本",
                value: storedText,
                max: MAX_CHARS,
                multiline: true
            }
        ],
        actions: [
            { id: "analyze", label: "开始检测" },
            { id: "clear", label: "清空" }
        ]
    };

    var pinned = {
        text: clip(title, 12),
        value: checked
            ? ("汉" + counts.hanzi + " 英" + counts.words + " 总" + counts.total)
            : "点此粘贴统计",
        icon: "chart"
    };
    if (input.supports_pinned_primary === true) {
        pinned.primary = { view: "counter" };
    }

    var storage = checked
        ? { text: storedText, checked: true, counts: counts }
        : { text: "", checked: false, counts: null };

    return {
        status: status,
        canvas: { height: 92, nodes: nodes },
        pinned: pinned,
        storage: storage
    };
}

function readStored(input) {
    var st = input && input.storage && typeof input.storage === "object" ? input.storage : {};
    var text = clip(typeof st.text === "string" ? st.text : "", MAX_CHARS);
    var checked = st.checked === true && typeof st.text === "string";
    return { text: text, checked: checked };
}

function refresh(input) {
    var data = input || {};
    var st = readStored(data);
    return buildOutput(data, st.text, st.checked);
}

function action(input) {
    var data = input || {};
    var act = data.action ? data.action : {};
    var form = act.form ? act.form : {};
    if (act.id === "clear") {
        return buildOutput(data, "", false);
    }
    if (act.id === "analyze") {
        var raw = typeof form.text === "string" ? form.text : "";
        return buildOutput(data, raw, true);
    }
    var st = readStored(data);
    return buildOutput(data, st.text, st.checked);
}
