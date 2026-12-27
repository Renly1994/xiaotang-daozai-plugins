// 快递跟踪 · 岛仔插件（api: 1 / runtime: js / owner: status）
// 数据：快递100 公开查询接口 www.kuaidi100.com/query，最多跟踪 3 个包裹。
// 说明：插件不登录电商平台账号，运单号由用户手动录入；物流轨迹以快递公司官方为准。

const SLOT_KEYS = ["1", "2", "3"];
const CARD_H = 96;
const LIST_TOP = 10;
const NU_PLACEHOLDER = "输入运单号";
const NOTE_PLACEHOLDER = "备注（可选）";

const CARRIERS = {
    yuantong: "圆通",
    zhongtong: "中通",
    yunda: "韵达",
    shentong: "申通",
    shunfeng: "顺丰",
    jd: "京东",
    jtexpress: "极兔",
    kuayue: "跨越",
    debangkuaidi: "德邦",
    ems: "EMS",
    youzhengguonei: "邮政",
    huitongkuaidi: "百世"
};

// 快递100 state 主状态映射：0 在途 1 揽收 2 疑难 3 签收 4 退签 5 派件
// 6 退回 7 转投 10 待清关 11 清关中 12 已清关 13 清关异常 14 拒签。
const STATE_META = {
    "0":  { label: "在途",   color: "#4D8FE8" },
    "1":  { label: "已揽收", color: "#EF9A4F" },
    "2":  { label: "疑难件", color: "#E26663" },
    "3":  { label: "已签收", color: "#58D791" },
    "4":  { label: "退签",   color: "#E26663" },
    "5":  { label: "派件中", color: "#4D8FE8" },
    "6":  { label: "退回中", color: "#EF9A4F" },
    "7":  { label: "转投",   color: "#EF9A4F" },
    "10": { label: "待清关", color: "#EF9A4F" },
    "11": { label: "清关中", color: "#4D8FE8" },
    "12": { label: "已清关", color: "#58D791" },
    "13": { label: "清关异常", color: "#E26663" },
    "14": { label: "拒签",   color: "#E26663" }
};

function cleanText(value) {
    return [...String(value == null ? "" : value).replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim()];
}

function visible(text, max) {
    return cleanText(text).slice(0, max).join("");
}

// 运单号：字母或数字，长度 8–20，去掉内部空格后校验。
function validNumber(raw) {
    const s = String(raw == null ? "" : raw).replace(/\s+/g, "");
    return /^[A-Za-z0-9]{8,20}$/.test(s);
}

function isBlank(raw) {
    const s = String(raw == null ? "" : raw).trim();
    return s === "" || s === NU_PLACEHOLDER || s === NOTE_PLACEHOLDER;
}

// 识别公开查询返回的演示轨迹。单个地名或快递员姓名不足以判定。
function isDemo(nodes, cachedSigned = false) {
    const lines = nodes.map(n => typeof n?.context === "string" ? n.context : "").filter(Boolean);
    if (lines.some(s => /000[-\s]0000[-\s]0001/.test(s))) return true;
    // 演示脚本可能按时间正序或倒序返回，正序沿用作者核对的完整中转特征。
    const sequences = [
        [/派送|派件/, /分拣/, /到达/, /离开/, /揽收/],
        [/揽收/, /离开【.*】，正发往中转场/, /到达【/, /正在分拣/, /派送/]
    ];
    // 旧版仅缓存前三条。限定为签收状态与派送轨迹矛盾、网点和三个步骤都吻合。
    const truncated = cachedSigned && lines.length === 3 && !/签收|已交付/.test(lines[0]);
    return (lines.length === 5 || truncated)
        && lines.some(s => /【(科技园|张江|体育中心)营业点】/.test(s))
        && sequences.some(steps => lines.every((line, i) => steps[i].test(line)));
}

// 解析快递100 返回：{ message, nu, ischeck, com, status, state, data:[{time,context,ftime}] }
// 区分两类结果：
//   transient（暂时失败）：来源未就绪、JSON 解析失败、业务状态非 200（限流/暂时错误），
//     或返回的承运商/运单号与请求不符；此时保留上次缓存，不采纳本次轨迹。
//   notFound（确实查无结果）：业务状态 200 但无可用明细，或明细为“查无结果”占位。
function parseParcel(source, com, nu) {
    if (!source || source.status !== "ready") {
        return { transient: true };
    }
    let obj;
    try {
        obj = JSON.parse(source.text);
    } catch {
        return { transient: true, broken: true };
    }
    if (!obj || typeof obj !== "object") {
        return { transient: true };
    }

    // 业务状态非 200 视为暂时失败，保留上次轨迹；状态 200 才继续判断是否查无结果。
    if (String(obj.status) !== "200") {
        return { transient: true, state: "" };
    }

    // 接口返回的承运商/运单号须与请求相符，否则不采纳本次轨迹。
    const resCom = String(obj.com == null ? "" : obj.com);
    const resNu = String(obj.nu == null ? "" : obj.nu).trim();
    if (resCom !== com || resNu !== nu) {
        return { transient: true, mismatch: true };
    }

    if (!Array.isArray(obj.data)) return { transient: true, malformed: true };
    const nodesRaw = obj.data;
    if (isDemo(nodesRaw)) return { transient: true };
    const state = String(obj.state == null ? "" : obj.state);

    // 状态 200 但无明细，判定为确实查无结果。
    if (nodesRaw.length === 0) {
        return {
            transient: false,
            notFound: true,
            state,
            label: "暂无信息",
            color: "$muted",
            context: "暂无物流信息",
            time: "",
            nodes: []
        };
    }

    // 跳过 null / 结构异常 / 无明细的坏条目，保留仍有效的轨迹；最多展开 3 条。
    const nodes = [];
    for (const n of nodesRaw) {
        if (typeof n?.context !== "string") continue;
        const context = visible(n.context, 60);
        if (!context) continue;
        nodes.push({ context, time: visible(n.time || n.ftime || "", 19) });
        if (nodes.length === 3) break;
    }

    // 明细全为坏条目：按暂时失败处理，不清掉已有结果，保留上次缓存。
    if (nodes.length === 0) {
        return { transient: true, malformed: true, state };
    }

    const latest = nodes[0];
    const context = latest.context || "";
    const time = latest.time || "";
    const meta = STATE_META[state] || { label: "状态未知", color: "$muted" };

    // 接口返回“查无结果”等占位明细时，按暂无物流信息处理，不套用真实状态徽标。
    const notFound = /查无结果|无物流信息|暂无物流/.test(context);

    if (notFound) {
        return {
            transient: false,
            notFound: true,
            state,
            label: "暂无信息",
            color: "$muted",
            context: "暂无物流信息",
            time: "",
            nodes: []
        };
    }

    return {
        transient: false,
        notFound,
        state,
        label: meta.label,
        color: meta.color,
        context,
        time,
        nodes
    };
}

function shortTime(time) {
    if (!time) return "";
    const m = time.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
    if (m) return `${m[2]}-${m[3]} ${m[4]}`;
    return time;
}

function buildParcels(settings, sources, storage) {
    const cached = (storage && storage.parcels) || {};
    const parcels = [];
    let filled = false;

    for (const slot of SLOT_KEYS) {
        const com = String(settings[`com${slot}`] || "yuantong");
        const rawNu = settings[`nu${slot}`];
        const note = isBlank(settings[`note${slot}`]) ? "" : settings[`note${slot}`];

        if (isBlank(rawNu)) {
            continue;
        }
        filled = true;

        const nu = String(rawNu).replace(/\s+/g, "");
        if (!validNumber(nu)) {
            parcels.push({
                slot, com, nu, note: "",
                invalid: true, label: "单号格式不正确", color: "$muted",
                context: "应为字母或数字，8–20 位", time: "", nodes: []
            });
            continue;
        }

        const parsed = parseParcel(sources && sources[`p${slot}`], com, nu);
        const prev = cached[slot] || {};

        if (parsed.transient) {
            // 暂时失败（离线/限流/暂时错误/单号不符）：保留上次缓存，且缓存须承运商＋运单号均相符。
            const history = Array.isArray(prev.nodes) ? prev.nodes : [];
            if (prev.com === com && prev.nu === nu && prev.context && !isDemo(history, prev.state === "3") && !isDemo([prev])) {
                parcels.push({
                    slot, com, nu, note: cleanText(note).join(""),
                    invalid: false, stale: true,
                    state: prev.state || "",
                    label: prev.label || "上次状态", color: prev.color || "$muted",
                    context: prev.context, time: prev.time || "",
                    nodes: history
                });
            } else {
                parcels.push({
                    slot, com, nu, note: cleanText(note).join(""),
                    invalid: false, missing: true,
                    label: "暂无数据", color: "$muted", context: "数据源暂不可用", time: "", nodes: []
                });
            }
            continue;
        }

        parcels.push({
            slot, com, nu, note: cleanText(note).join(""),
            invalid: false,
            stale: false,
            notFound: parsed.notFound,
            state: parsed.state,
            label: parsed.label, color: parsed.color,
            context: parsed.context, time: parsed.time,
            nodes: parsed.nodes
        });
    }

    return { parcels, filled };
}

function saveStorage(parcels) {
    const parcelsStore = {};
    for (const p of parcels) {
        if (p.invalid || p.missing || p.notFound) continue;
        parcelsStore[p.slot] = {
            com: p.com,
            nu: p.nu,
            note: p.note,
            state: p.state || "",
            label: p.label,
            color: p.color,
            context: p.context,
            time: p.time,
            nodes: p.nodes || []
        };
    }
    return { parcels: parcelsStore };
}

function openUrl(com, nu) {
    return `https://www.kuaidi100.com/chaxun?com=${encodeURIComponent(com)}&nu=${encodeURIComponent(nu)}`;
}

function refreshButton(y) {
    return [
        {
            rect: [322, y, 65, 22], r: 6, fill: "$card",
            hover: { fill: "$track" }, hit: { action: "refresh" }
        },
        { text: "刷新", at: [354.5, y + 15], size: 10, align: "center", fill: "$muted" }
    ];
}

function toCanvas(view) {
    const nodes = [];

    if (view.mode === "empty") {
        nodes.push(
            { text: "还没有跟踪的包裹", at: [193, 82], size: 16, align: "center", weight: 700, fill: "$text" },
            { text: "在插件设置里填写快递公司和运单号", at: [193, 106], size: 11, align: "center", fill: "$muted" },
            { text: "最多跟踪 3 个包裹", at: [193, 126], size: 11, align: "center", fill: "$muted" }
        );
        nodes.push(...refreshButton(170));
        return { height: 196, nodes };
    }

    if (view.mode === "invalid") {
        nodes.push(
            { text: "运单号格式不正确", at: [193, 74], size: 16, align: "center", weight: 700, fill: "$text" },
            { text: "应为字母或数字，8–20 位，不要带空格", at: [193, 100], size: 11, align: "center", fill: "$muted" }
        );
        nodes.push(...refreshButton(170));
        return { height: 196, nodes };
    }

    const parcels = view.parcels;
    if (parcels.every(p => p.missing)) {
        nodes.push(
            { text: "物流暂不可用", at: [193, 82], size: 16, align: "center", weight: 700, fill: "$text" },
            { text: "检查网络后点击刷新，或稍后再试", at: [193, 106], size: 11, align: "center", fill: "$muted" }
        );
        nodes.push(...refreshButton(170));
        return { height: 196, nodes };
    }

    parcels.forEach((p, i) => {
        const y = LIST_TOP + i * CARD_H;
        const comName = CARRIERS[p.com] || p.com;
        const title = p.note || comName;
        const badge = p.stale ? `上次·${p.label}` : p.label;
        const nodes3 = Array.isArray(p.nodes) ? p.nodes : [];

        nodes.push({ rect: [0, y, 387, CARD_H - 8], r: 10, fill: "$card" });

        // 首行：备注/承运商 + 状态徽标
        nodes.push({ text: visible(title, 12), at: [12, y + 18], size: 13, weight: 700, fill: "$text", max_width: 180 });
        nodes.push({ text: badge, at: [375, y + 18], size: 11, align: "right", weight: 700, fill: p.color, max_width: 120 });

        // 次行：承运商 · 运单号
        const sub = [comName, p.nu].filter(Boolean).join(" · ");
        nodes.push({ text: visible(sub, 26), at: [12, y + 36], size: 9, fill: "$muted", max_width: 260 });

        // 轨迹节点：最新一条带时间，其余两条小号灰色，最多展开 3 条
        const lineY = [y + 54, y + 71, y + 86];
        if (!nodes3.length) nodes.push({ text: p.context, at: [12, lineY[0]], size: 10, fill: "$muted", max_width: 340 });
        const shown = Math.min(3, nodes3.length);
        for (let k = 0; k < shown; k++) {
            const n = nodes3[k];
            if (!n || !n.context) continue;
            if (k === 0) {
                nodes.push({ text: visible(n.context, 26), at: [12, lineY[k]], size: 10, fill: "$dim", max_width: 300 });
                if (n.time) {
                    nodes.push({ text: shortTime(n.time), at: [375, lineY[k]], size: 9, align: "right", fill: "$muted", max_width: 120 });
                }
            } else {
                nodes.push({ text: visible(n.context, 26), at: [12, lineY[k]], size: 9, fill: "$muted", max_width: 300 });
            }
        }

        // 整卡点击在浏览器打开快递100 详情页（单号无效时不挂链接）
        if (!p.invalid) {
            nodes.push({ rect: [0, y, 387, CARD_H - 8], r: 10, fill: "#00000000", hit: { open: openUrl(p.com, p.nu) } });
        }
    });

    const height = Math.max(96, LIST_TOP + parcels.length * CARD_H + 18);
    nodes.push(...refreshButton(height - 26));
    return { height, nodes };
}

function toPinned(parcels) {
    const first = parcels.find(p => !p.missing && !p.invalid && !p.notFound);
    if (!first) return null;
    const comName = CARRIERS[first.com] || first.com;
    const text = visible(first.note || comName, 6);
    const value = first.stale ? `上次·${first.label}` : first.label;

    const nodes = [
        { text, at: [0, 15], size: 11, fill: "$text", weight: 700, max_width: 70 },
        { text: value, at: [0, 15], size: 11, fill: first.color, weight: 700, align: "right", max_width: 70 }
    ];
    return { canvas: { width: 126, nodes, fit_width: true } };
}

function summarize(parcels) {
    const counts = {};
    for (const p of parcels) {
        const key = p.invalid ? "单号错误" : p.missing || p.notFound ? "暂不可用" : p.stale ? "上次记录"
            : ["0", "1", "5", "7", "10", "11", "12"].includes(p.state) ? "在途" : p.label;
        counts[key] = (counts[key] || 0) + 1;
    }
    const summary = Object.keys(counts).map(key => `${counts[key]} 件${key}`).join(" · ");
    const current = parcels.some(p => !p.invalid && !p.missing && !p.notFound && !p.stale);
    const state = !current ? "idle" : counts["已签收"] === parcels.length ? "succeeded" : "running";
    return { state, label: "快递跟踪", summary };
}

function refresh(input) {
    const settings = (input && input.settings) || {};
    const sources = (input && input.sources) || {};
    const storage = (input && input.storage) || {};

    const { parcels, filled } = buildParcels(settings, sources, storage);

    let mode;
    const invalid = parcels.filter(p => p.invalid).length;
    if (!parcels.length) {
        mode = filled ? "invalid" : "empty";
    } else if (invalid === parcels.length) {
        mode = "invalid";
    } else {
        mode = "list";
    }

    const view = { parcels, mode };
    const status = summarize(parcels);
    if (mode === "empty") {
        status.state = "idle";
        status.label = "快递跟踪";
        status.summary = "填写运单号";
    } else if (mode === "invalid") {
        status.state = "idle";
        status.label = "快递跟踪";
        status.summary = "单号格式不正确";
    }

    return {
        status,
        canvas: toCanvas(view),
        pinned: toPinned(parcels),
        storage: saveStorage(parcels)
    };
}

function action(input) {
    return refresh(input);
}
