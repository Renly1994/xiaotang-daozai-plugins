/*! MIT License

Copyright (c) 2026 小唐的Token and Daozai contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */

const POOLS = [
    { id: "gemini", label: "Gemini", compact: "G", color: "#5299FF" },
    { id: "3p", label: "Claude / GPT", compact: "C/G", color: "#FF8576" }
];
const BRAND_STOPS = [[0, "#3186FF"], [0.34, "#00C970"], [0.64, "#FFCF45"], [1, "#FC655A"]];
const WINDOWS = ["5h", "weekly"];
const POLL_MS = 5 * 60 * 1000;
const STALE_MS = 3 * POLL_MS;
const EXPIRY_MS = 24 * 60 * 60 * 1000;

function readSnapshot(snapshot, now) {
    if (snapshot?.version !== 1 || !Number.isFinite(snapshot.observedAt)
        || snapshot.observedAt <= 0 || snapshot.observedAt > now + POLL_MS) {
        return null;
    }

    const windows = {};
    for (const { id } of POOLS) {
        for (const period of WINDOWS) {
            const key = `${id}-${period}`;
            const value = snapshot.windows?.[key];
            if (!value) continue;

            const fraction = Number.isFinite(value.fraction) && value.fraction >= 0
                && value.fraction <= 1 ? value.fraction : null;
            const count = Number.isFinite(value.count) && value.count >= 0 ? value.count : null;
            const disabled = value.disabled === true;
            if (fraction === null && count === null && !disabled) continue;

            const resetAt = Number.isFinite(value.resetAt) && value.resetAt > 0 ? value.resetAt : null;
            windows[key] = { fraction, count, disabled, resetAt };
        }
    }
    if (!Object.keys(windows).length) return null;
    const result = { version: 1, observedAt: snapshot.observedAt, windows };
    if (snapshot.demo === true) result.demo = true;
    return result;
}

function meter(window, now, blockedUntil) {
    if (!window) return { text: "—", fraction: null };
    if (blockedUntil !== undefined || window.disabled) {
        return { text: "受限", fraction: null, resetAt: blockedUntil ?? window.resetAt };
    }
    if (window.resetAt !== null && window.resetAt <= now) {
        return { text: "待更新", fraction: null };
    }
    const { fraction, count, resetAt } = window;
    if (fraction === null) return { text: String(count), fraction, resetAt };
    const percent = fraction * 100;
    let text = `${Math.round(percent)}%`;
    if (percent > 0 && percent < 1) text = "<1%";
    if (percent < 100 && percent > 99) text = ">99%";
    return { text, fraction, resetAt };
}

function compactMeter({ text, fraction }) {
    if (fraction === null) return text === "待更新" ? "↻" : text;
    if (fraction === 0) return "○0%";
    if (fraction === 1) return "●满";
    const glyph = fraction < 0.34 ? "◔" : fraction < 0.67 ? "◑" : "◕";
    return `${glyph}${text}`;
}

function resetCaption(resetAt, now) {
    if (!resetAt || resetAt <= now) return "";
    const minutes = Math.ceil((resetAt - now) / 60_000);
    if (minutes >= 1440) return `${Math.floor(minutes / 1440)}天${Math.floor(minutes / 60) % 24}时后重置`;
    if (minutes >= 60) return `${Math.floor(minutes / 60)}时${minutes % 60}分后重置`;
    return `${minutes} 分钟后重置`;
}

function quotaMark(x, y, size) {
    return { translate: [x, y], scale: size / 22, group: [
        { arc: { c: [11, 11], r: 8, start: 147, sweep: 246 }, stroke: "$track", width: 2.2, cap: "round" },
        { arc: { c: [11, 11], r: 8, start: 147, sweep: 192 },
            stroke: { linear: [[3, 13], [18, 4]], stops: BRAND_STOPS }, width: 2.2, cap: "round" },
        { line: [11, 11, 15, 7], stroke: "$text", width: 1.5, cap: "round" },
        { circle: [11, 11, 1.5], fill: "$text" }
    ] };
}

function quotaRing(arc, value, width, stale, id) {
    const nodes = [{ arc, stroke: "$track", width, cap: "round" }];
    if (value.fraction > 0) {
        const [x, y] = arc.c;
        const r = arc.r;
        nodes.push({ id, arc: { ...arc, sweep: arc.sweep * value.fraction },
            stroke: { linear: [[x - r, y + r], [x + r, y - r]], stops: BRAND_STOPS },
            width, cap: "round", opacity: stale ? 0.55 : 1 });
    }
    return nodes;
}

function drawPinned(groups, { stale, demo, supportsPrimary }) {
    const canvases = groups.map(({ pool, meters }) => {
        const nodes = [quotaMark(0, 3, 16),
            { text: pool.compact, at: [19, 14.6], size: 9.5, fill: "$muted", weight: 700 }];
        meters.forEach((meter, index) => {
            const x = 47 + index * 48;
            nodes.push(...quotaRing({ c: [x, 11], r: 7, start: -90, sweep: 360 },
                meter, 2, stale, `pin-${pool.id}-${WINDOWS[index]}`));
            nodes.push(
                { text: index === 0 ? "5h" : "周", at: [x, 13.4], size: 6.7, align: "center", fill: "$text" },
                { text: meter.text === "待更新" ? "—" : meter.text, at: [x + 10, 15], size: 11,
                    weight: 700, max_width: 32, lines: 1, fill: "$text" }
            );
        });
        if (stale || demo) nodes.push({ text: demo ? "样" : "旧", at: [139, 14.6], size: 8.5, fill: "$muted" });
        return { width: stale || demo ? 150 : 139, nodes };
    });
    if (!canvases.length) return undefined;
    const pinned = { canvas: canvases.length === 1 ? canvases[0] : canvases };
    if (supportsPrimary) pinned.primary = { view: "quota" };
    return pinned;
}

function drawDashboard(groups, { title, caption, now, stale, message }) {
    const nodes = [
        quotaMark(21, 5, 20),
        { text: title, at: [47, 23], size: 16, fill: "$text", weight: 700, max_width: 196, lines: 1 }
    ];
    if (caption) nodes.push({ text: caption, at: [365, 23], size: 11,
        fill: stale ? "#E88763" : "$muted", align: "right" });
    if (!groups.length) {
        nodes.push(
            { rect: [22, 37, 343, 62], r: 13, fill: "$card" },
            { text: message, at: [193.5, 73], size: 14, fill: "$muted", align: "center" }
        );
        return { height: 106, nodes };
    }

    const width = groups.length === 1 ? 343 : 166;
    groups.forEach(({ pool, meters }, index) => {
        const left = 22 + index * 177;
        nodes.push(
            { rect: [left, 36, width, 143], r: 13, fill: "$card" },
            { circle: [left + 17, 53, 2.8], fill: pool.color },
            { text: pool.label, at: [left + 26, 57], size: 13, weight: 700, fill: "$text" }
        );

        meters.forEach((value, meterIndex) => {
            const { fraction, text, resetAt } = value;
            const key = `${pool.id}-${WINDOWS[meterIndex]}`;
            const x = left + width / 2 + (meterIndex === 0 ? -1 : 1) * (width === 166 ? 39 : 75);
            const arc = { c: [x, 105], r: 27, start: 134, sweep: 272 };
            nodes.push(...quotaRing(arc, value, 5, stale, `${key}-arc`));
            nodes.push(
                { id: `${key}-value`, text, at: [x, 110], size: fraction === null ? 12 : 15,
                    weight: 700, fill: fraction !== null && fraction <= 0.2 ? "#FF8576" : "$text",
                    align: "center", max_width: 53, lines: 1 },
                { text: meterIndex === 0 ? "5 小时" : "周额度", at: [x, 145], size: 11,
                    fill: "$muted", align: "center" }
            );
            const reset = resetCaption(resetAt, now);
            if (reset) nodes.push({ text: reset, at: [x, 163], size: 9, fill: "$muted", align: "center" });
        });
    });
    return { height: 187, nodes };
}

function refresh({ settings, storage, source, now, tz, supports_pinned_primary }) {
    const title = Array.from(String(settings?.title ?? "").replace(/\s+/g, " ").trim())
        .slice(0, 20).join("") || "剩余额度";
    if (!source || source.status === "unconfigured") {
        return { card: "请授权额度文件", storage: null };
    }

    let snapshot = null;
    if (source.status === "ready") {
        try {
            snapshot = readSnapshot(JSON.parse(source.text), now);
        } catch {
            // 文件可能暂时不可读，保留最近一次有效读数。
        }
    }
    const fresh = snapshot !== null;
    snapshot ??= readSnapshot(storage, now);
    if (!snapshot || (!snapshot.demo && now - snapshot.observedAt >= EXPIRY_MS)) {
        let message = "额度文件暂不可用";
        if (source.status === "ready") message = snapshot ? "额度已过期" : "额度文件无有效读数";
        const canvas = drawDashboard([], { title, caption: "", now, stale: false, message });
        return { card: message, canvas, storage: null };
    }

    const selectedGroup = settings?.group;
    const pools = POOLS.some(({ id }) => id === selectedGroup)
        ? POOLS.filter(({ id }) => id === selectedGroup) : POOLS;
    const groups = [];
    for (const pool of pools) {
        const { id } = pool;
        const short = snapshot.windows[`${id}-5h`];
        const weekly = snapshot.windows[`${id}-weekly`];
        if (!short && !weekly) continue;

        const weekExhausted = weekly && (weekly.fraction === 0 || weekly.count === 0)
            && (weekly.resetAt === null || weekly.resetAt > now);
        const shortMeter = meter(short, now, weekExhausted ? weekly.resetAt : undefined);
        groups.push({ pool, meters: [shortMeter, meter(weekly, now)] });
    }

    const stale = !fresh || (!snapshot.demo && now - snapshot.observedAt >= STALE_MS);
    const clock = new Date(snapshot.observedAt + (tz?.offset_minutes ?? 0) * 60_000).toISOString().slice(11, 16);
    const caption = snapshot.demo ? "演示数据" : `${clock} ${stale ? "旧读数" : "已更新"}`;
    const message = "所选模型组暂无读数";
    const rows = groups.map(({ pool, meters }) => {
        const [short, weekly] = meters.map(compactMeter);
        const left = weekly.endsWith("%") ? short.replace(/%$/, "") : short;
        return `${pool.compact}${left}/${weekly}`;
    });
    const prefix = snapshot.demo ? "演示 " : stale ? "旧 " : "";
    const card = rows.length ? `${prefix}5h/周 ${rows.join(" · ")}` : message;
    const canvas = drawDashboard(groups, { title, caption, now, stale, message });
    const pinned = drawPinned(groups, { stale, demo: snapshot.demo, supportsPrimary: supports_pinned_primary });
    return { card, canvas, pinned, storage: snapshot };
}

// 岛仔只运行 refresh。Node.js 入口从已登录的 Antigravity Desktop
// 读取额度，快照只包含额度与时间字段。
function snapshotFromBuckets(buckets, observedAt) {
    const windows = {};
    for (const bucket of buckets) {
        const id = bucket?.bucketId ?? bucket?.id;
        if (typeof id !== "string" || !/^(gemini|3p)-(5h|weekly)$/.test(id)) continue;
        const amount = bucket.remainingAmount ?? bucket.remaining_count;
        windows[id] = {
            fraction: bucket.remainingFraction ?? bucket.remaining_fraction,
            count: typeof amount === "string" && /^\d+$/.test(amount) ? Number(amount) : amount,
            disabled: bucket.disabled,
            resetAt: Date.parse(bucket.resetTime ?? bucket.reset_time)
        };
    }
    return readSnapshot({ version: 1, observedAt, windows }, observedAt);
}

function snapshotFromDesktop(response, observedAt) {
    const summary = response?.response;
    const buckets = Array.isArray(summary?.buckets) ? [...summary.buckets] : [];
    if (Array.isArray(summary?.groups)) {
        buckets.push(...summary.groups.flatMap(group => Array.isArray(group?.buckets) ? group.buckets : []));
    }
    return snapshotFromBuckets(buckets, observedAt);
}

async function queryDesktopHub(http, { httpPort, csrfToken }) {
    const body = JSON.stringify({ forceRefresh: true });
    return new Promise((resolve, reject) => {
        const request = http.request({
            hostname: "127.0.0.1",
            port: httpPort,
            path: "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
            method: "POST",
            agent: false,
            signal: AbortSignal.timeout(8_000),
            headers: {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(body),
                "Connect-Protocol-Version": "1",
                "X-Codeium-Csrf-Token": csrfToken
            }
        }, response => {
            response.on("error", reject);
            if (response.statusCode !== 200) {
                response.destroy();
                reject(new Error("桌面版额度接口暂不可用。"));
                return;
            }
            const chunks = [];
            let length = 0;
            response.on("data", chunk => {
                length += chunk.length;
                if (length > 256 * 1024) {
                    response.destroy(new Error("桌面版额度响应过大。"));
                    return;
                }
                chunks.push(chunk);
            });
            response.on("end", () => {
                try {
                    resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
                } catch {
                    reject(new Error("桌面版额度响应格式无效。"));
                }
            });
        });
        request.on("error", reject);
        request.end(body);
    });
}

async function getDesktopSnapshot(home) {
    const { execFileSync } = require("node:child_process");
    const fs = require("node:fs");
    const http = require("node:http");
    const path = require("node:path");
    const powershell = path.join(process.env.SystemRoot || "C:\\Windows",
        "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const daemon = path.join(home, ".gemini", "antigravity", "daemon");
    if (!fs.existsSync(daemon)) throw new Error("请先打开并登录 Antigravity 桌面版。");

    // 只接受桌面版安装目录里的语言服务。连接信息由该软件写入当前用户目录。
    const inspect = "Get-Process -Name language_server -ErrorAction SilentlyContinue | "
        + "Where-Object { $_.Path -like '*\\resources\\bin\\language_server.exe' } | "
        + "ForEach-Object { $_.Id }; exit 0";
    const stdout = execFileSync(powershell, ["-NoProfile", "-NonInteractive", "-Command", inspect], {
        encoding: "utf8", windowsHide: true, timeout: 5_000, stdio: ["ignore", "pipe", "pipe"]
    });
    const live = new Set(stdout.trim().split(/\s+/).map(Number).filter(pid => pid > 0));
    if (!live.size) throw new Error("请先打开并登录 Antigravity 桌面版。");

    const hubs = [];
    for (const name of fs.readdirSync(daemon)) {
        if (!/^hub_\d+\.json$/.test(name)) continue;
        try {
            const file = path.join(daemon, name);
            const stat = fs.lstatSync(file);
            if (!stat.isFile() || stat.size > 4096) continue;
            const hub = JSON.parse(fs.readFileSync(file, "utf8"));
            if (!live.has(hub.pid) || !Number.isInteger(hub.httpPort) || hub.httpPort < 1 || hub.httpPort > 65535
                || typeof hub.csrfToken !== "string" || !/^[a-z0-9_-]{1,128}$/i.test(hub.csrfToken)) continue;
            hubs.push({ httpPort: hub.httpPort, csrfToken: hub.csrfToken, modifiedAt: stat.mtimeMs });
        } catch {
            // 桌面版重启时可能正替换连接文件，继续查找其他有效记录。
        }
    }

    hubs.sort((first, second) => second.modifiedAt - first.modifiedAt);
    for (const hub of hubs) {
        try {
            const snapshot = snapshotFromDesktop(await queryDesktopHub(http, hub), Date.now());
            if (snapshot) return snapshot;
        } catch {
            // 旧的连接记录可能仍在目录中，尝试下一个桌面版实例。
        }
    }
    throw new Error("桌面版暂未返回额度，请在 Antigravity 的「设置 → Models」确认登录和额度读数。");
}

async function exportQuota() {
    const fs = require("node:fs");
    const os = require("node:os");
    const path = require("node:path");
    const { parseArgs } = require("node:util");
    const { values } = parseArgs({ options: {
        once: { type: "boolean" },
        demo: { type: "boolean" },
        out: { type: "string" }
    } });

    const home = os.homedir();
    const fileName = values.demo ? "daozai-antigravity-demo.json" : "daozai-antigravity-quota.json";
    const output = path.resolve(values.out || path.join(home, fileName));
    const temp = `${output}.${process.pid}.tmp`;

    const writeSnapshot = (snapshot) => {
        try {
            fs.writeFileSync(temp, JSON.stringify(snapshot) + "\n", "utf8");
            fs.renameSync(temp, output);
        } finally {
            fs.rmSync(temp, { force: true });
        }
    };
    if (values.demo) {
        writeSnapshot({ version: 1, observedAt: Date.now(), demo: true, windows: {
            "gemini-5h": { fraction: 0.72 },
            "gemini-weekly": { fraction: 0.54 },
            "3p-5h": { fraction: 0.14 },
            "3p-weekly": { fraction: 0.63 }
        } });
        console.log(`演示额度文件已生成：${output}`);
        return;
    }

    const update = async () => {
        const snapshot = await getDesktopSnapshot(home);
        writeSnapshot(snapshot);
    };
    await update();
    console.log(`额度文件已更新：${output}`);
    if (values.once) return;

    console.log("每 5 分钟更新一次，按 Ctrl+C 停止。");
    while (true) {
        await new Promise(resolve => setTimeout(resolve, POLL_MS));
        try {
            await update();
        } catch (error) {
            console.warn(`额度刷新失败：${error.message}`);
        }
    }
}

if (typeof module !== "undefined" && typeof require === "function" && require.main === module) {
    exportQuota().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
