// 岛仔插件：连连假期 (rydeen.leave-calendar) v1.0.0
// G3 曲率大圆角柔润色块风格 · Kubai Icons (MIT) 线性图标表达
// - 无分割横线、无冗余描边，纯色块分区
// - 支持点击单日 & 默认开启横滑连选多天请假/加班，可在设置中切换为「滚轮跨月翻看日历」
// - 黏球式（Metaball）弹簧融合黑色请假胶囊，行间独立大圆角假期色块
// - 支持自定义「提示色」与「岛上极简显示」（仅提示色日历图标 + 余假数字）
// - 调休假支持有效期自动顺延与多批次 FIFO 扣减

// 6 套经 WCAG AA/AAA 对比度校验的提示色板
const ACCENT_THEMES = {
    yellow: { solid: "#FFD426", soft: "#F5B80030", tint: "#FFD42624", ink: "#18181B", sub: "#4A3F16", band: "#00000018" },
    mint:   { solid: "#34D399", soft: "#10B9812E", tint: "#34D39924", ink: "#0B261C", sub: "#144835", band: "#00000018" },
    sky:    { solid: "#38BDF8", soft: "#0EA5E92E", tint: "#38BDF824", ink: "#0B2235", sub: "#174263", band: "#00000018" },
    amber:  { solid: "#FF9F43", soft: "#F973162E", tint: "#FF9F4324", ink: "#1F1205", sub: "#522E0D", band: "#00000018" },
    violet: { solid: "#8B5CF6", soft: "#8B5CF62E", tint: "#8B5CF624", ink: "#FFFFFF", sub: "#EDE9FE", band: "#00000024" },
    rose:   { solid: "#F472B6", soft: "#EC48992E", tint: "#F472B624", ink: "#2B0D1D", sub: "#5C1B3D", band: "#00000018" }
};

const COLOR_LEAVE_BG = "#17171A";        // 曜石黑请假胶囊
const COLOR_LEAVE_INK = "#FFFFFF";       // 胶囊纯白字
const COLOR_COMP_DOT = "#FBBF24";        // 调休微点（琥珀）
const COLOR_ANNUAL_DOT = "#38BDF8";      // 年假微点（天蓝）
const COLOR_WARN = "#D97706";            // 临期/加班色
const COLOR_EXPIRED = "#EF4444";         // 过期色
const COLOR_LOCKED = "#16A34A";          // 锁定确认绿
const COLOR_TODAY_DOT = "#EF4444";       // 今日点
const COLOR_OT_BLOCK = "#D9770624";      // 加班休假日柔和色块（替代虚线框）
const COLOR_HOVER_CELL = "#80808026";    // 日期轻盈悬停色块
const COLOR_HOVER_LEAVE = "#FFFFFF20";   // 黑胶囊轻盈悬停微亮

const SCHEDULE_LABELS = {
    double: "双休",
    single_sun: "单休",
    single_sat: "单休",
    alt_big_first: "大小周",
    alt_small_first: "大小周"
};

// Kubai Icons (https://icons.kubai.design, MIT) 24x24 Line 矢量路径（已转为纯 M/L/C/Z）
const KUBAI = {
    chevronLeft: [
        { k: "line", d: "M16 4 L8 12 L16 20" }
    ],
    chevronRight: [
        { k: "line", d: "M8 20 L16 12 L8 4" }
    ],
    pin: [
        { k: "line", d: "M12 17 L12 22" },
        { k: "shell", d: "M7 4.25 C7 3.32 7 2.73 7.37 2.37 C7.73 2 8.32 2 9.25 2 L14.75 2 C15.68 2 16.27 2 16.63 2.37 C17 2.73 17 3.32 17 4.25 L17 5.65 C17 6.21 17 6.56 16.78 6.78 C16.56 7 16.21 7 15.65 7 L15 7 L15 11 L19.43 14.54 C19.52 14.62 19.76 14.81 19.88 15.06 C20 15.3 20 15.61 20 15.73 C20 15.94 20 16.41 19.71 16.71 C19.41 17 18.94 17 18.73 17 L5.27 17 C5.06 17 4.59 17 4.29 16.71 C4 16.41 4 15.94 4 15.73 C4 15.61 4 15.3 4.12 15.06 C4.24 14.81 4.48 14.62 4.57 14.54 L9 11 L9 7 L8.35 7 C7.79 7 7.44 7 7.22 6.78 C7 6.56 7 6.21 7 5.65 Z" }
    ],
    calendar: [
        { k: "shell", d: "M3 10.2 C3 7.23 3 5.34 4.17 4.17 C5.34 3 7.23 3 10.2 3 L13.8 3 C16.77 3 18.66 3 19.83 4.17 C21 5.34 21 7.23 21 10.2 L21 13.8 C21 16.77 21 18.66 19.83 19.83 C18.66 21 16.77 21 13.8 21 L10.2 21 C7.23 21 5.34 21 4.17 19.83 C3 18.66 3 16.77 3 13.8 Z" },
        { k: "line", d: "M4 8 L20 8" }
    ],
    briefcase: [
        { k: "line", d: "M9 8 L9 5 C9 4.47 9.21 3.96 9.59 3.59 C9.96 3.21 10.47 3 11 3 L13 3 C13.53 3 14.04 3.21 14.41 3.59 C14.79 3.96 15 4.47 15 5 L15 8" },
        { k: "shell", d: "M3 13.4 C3 11.17 3 9.76 3.88 8.88 C4.76 8 6.17 8 8.4 8 L15.6 8 C17.83 8 19.24 8 20.12 8.88 C21 9.76 21 11.17 21 13.4 L21 15.6 C21 17.83 21 19.24 20.12 20.12 C19.24 21 17.83 21 15.6 21 L8.4 21 C6.17 21 4.76 21 3.88 20.12 C3 19.24 3 17.83 3 15.6 Z" },
        { k: "line", d: "M3 13 L21 13" }
    ],
    clock: [
        { k: "shell", d: "M2 12 C2 6.48 6.48 2 12 2 C17.52 2 22 6.48 22 12 C22 17.52 17.52 22 12 22 C6.48 22 2 17.52 2 12 Z" },
        { k: "line", d: "M12 12 L12 6.25" },
        { k: "line", d: "M12 12 L16.3 14.5" }
    ],
    umbrella: [
        { k: "line", d: "M12 10.3 L12 21 M4 21 L20 21" },
        { k: "shell", d: "M3 12 C3 7.03 7.03 3 12 3 C16.97 3 21 7.03 21 12 C20.37 10.95 19.23 10.3 18 10.3 C16.77 10.3 15.63 10.95 15 12 C14.37 10.95 13.23 10.3 12 10.3 C10.77 10.3 9.63 10.95 9 12 C8.37 10.95 7.23 10.3 6 10.3 C4.77 10.3 3.63 10.95 3 12 Z" }
    ],
    plus: [
        { k: "line", d: "M12 3 L12 21 M3 12 L21 12" }
    ],
    minus: [
        { k: "line", d: "M3 12 L21 12" }
    ],
    rotateCcw: [
        { k: "line", d: "M4.48 9.97 C3.11 13.8 4.73 18.05 8.31 20 C11.88 21.94 16.34 20.99 18.81 17.76 C21.28 14.52 21.02 9.97 18.2 7.04 C15.39 4.1 10.85 3.66 7.52 5.99" },
        { k: "line", d: "M11.15 7.27 L7.52 5.99 L8.8 2.36" }
    ],
    lock: [
        { k: "line", d: "M8 9 L8 6 C8 3.79 9.79 2 12 2 C14.21 2 16 3.79 16 6 L16 9" },
        { k: "shell", d: "M4 14.85 C4 12.44 4 10.9 4.95 9.95 C5.9 9 7.44 9 9.85 9 L14.15 9 C16.57 9 18.1 9 19.05 9.95 C20 10.9 20 12.44 20 14.85 L20 16.15 C20 18.57 20 20.1 19.05 21.05 C18.1 22 16.57 22 14.15 22 L9.85 22 C7.44 22 5.9 22 4.95 21.05 C4 20.1 4 18.57 4 16.15 Z" },
        { k: "line", d: "M12 13.9 L12 17.18" }
    ],
    check: [
        { k: "line", d: "M2.99 11.78 L9.32 18.11 L20.99 5.29" }
    ],
    sparkles: [
        { k: "shell", d: "M9.34 7.24 C9.99 5.02 10.22 4.2 10.9 4.2 C11.58 4.2 11.81 5.02 12.46 7.24 L13.28 10.1 C13.34 10.3 13.38 10.44 13.47 10.53 C13.56 10.62 13.7 10.66 13.9 10.72 L16.76 11.54 C18.98 12.19 19.8 12.42 19.8 13.1 C19.8 13.78 18.98 14.01 16.76 14.66 L13.9 15.48 C13.7 15.54 13.56 15.58 13.47 15.67 C13.38 15.76 13.34 15.9 13.28 16.1 L12.46 18.96 C11.81 21.18 11.58 22 10.9 22 C10.22 22 9.99 21.18 9.34 18.96 L8.52 16.1 C8.46 15.9 8.42 15.76 8.33 15.67 C8.24 15.58 8.1 15.54 7.9 15.48 L5.04 14.66 C2.82 14.01 2 13.78 2 13.1 C2 12.42 2.82 12.19 5.04 11.54 L7.9 10.72 C8.1 10.66 8.24 10.62 8.33 10.53 C8.42 10.44 8.46 10.3 8.52 10.1 Z" },
        { k: "solid", d: "M19.1 2.1 C19.35 1.31 19.44 1 19.7 1 C19.96 1 20.05 1.31 20.3 2.1 L20.62 3.14 C20.65 3.21 20.66 3.27 20.7 3.3 C20.73 3.34 20.79 3.35 20.86 3.38 L21.9 3.7 C22.69 3.95 23 4.04 23 4.3 C23 4.56 22.69 4.65 21.9 4.9 L20.86 5.22 C20.79 5.25 20.73 5.26 20.7 5.3 C20.66 5.33 20.65 5.39 20.62 5.46 L20.3 6.5 C20.05 7.29 19.96 7.6 19.7 7.6 C19.44 7.6 19.35 7.29 19.1 6.5 L18.78 5.46 C18.75 5.39 18.74 5.33 18.7 5.3 C18.67 5.26 18.61 5.25 18.54 5.22 L17.5 4.9 C16.71 4.65 16.4 4.56 16.4 4.3 C16.4 4.04 16.71 3.95 17.5 3.7 L18.54 3.38 C18.61 3.35 18.67 3.34 18.7 3.3 C18.74 3.27 18.75 3.21 18.78 3.14 Z" }
    ]
};

// ============================================================================
// 1. G3 曲率大圆角（Squircle）与 Kubai 图标绘制工具
// ============================================================================

function pad2(n) {
    return n < 10 ? "0" + n : String(n);
}

function round1(n) {
    return Math.round(n * 10) / 10;
}

function roundHalf(n) {
    return Math.round((Number(n) || 0) * 2) / 2;
}

function fmtHalf(n) {
    const v = roundHalf(n);
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function clampStr(s, maxLen) {
    const str = String(s || "");
    if (str.length <= maxLen) return str;
    return str.slice(0, Math.max(0, maxLen - 1)) + "…";
}

// G3 连续曲率大圆角矩形（固定 10 条命令：M + 4×(L+C) + Z，支持左右独立圆角与零闪烁弹簧插值）
function g3Path(x, y, w, h, rL, rR) {
    const hw = Math.max(0, w / 2);
    const hh = Math.max(0, h / 2);
    const sL = Math.min(Math.max(0, rL) * 1.38, hw, hh);
    const sR = Math.min(Math.max(0, rR) * 1.38, hw, hh);
    const kL = sL * 0.22;
    const kR = sR * 0.22;
    const x2 = x + w;
    const y2 = y + h;
    return "M" + round1(x + sL) + " " + round1(y) +
        "L" + round1(x2 - sR) + " " + round1(y) +
        "C" + round1(x2 - kR) + " " + round1(y) + " " + round1(x2) + " " + round1(y + kR) + " " + round1(x2) + " " + round1(y + sR) +
        "L" + round1(x2) + " " + round1(y2 - sR) +
        "C" + round1(x2) + " " + round1(y2 - kR) + " " + round1(x2 - kR) + " " + round1(y2) + " " + round1(x2 - sR) + " " + round1(y2) +
        "L" + round1(x + sL) + " " + round1(y2) +
        "C" + round1(x + kL) + " " + round1(y2) + " " + round1(x) + " " + round1(y2 - kL) + " " + round1(x) + " " + round1(y2 - sL) +
        "L" + round1(x) + " " + round1(y + sL) +
        "C" + round1(x) + " " + round1(y + kL) + " " + round1(x + kL) + " " + round1(y) + " " + round1(x + sL) + " " + round1(y) +
        "Z";
}

// G3 连续曲率正交多边形（用于跨行连续假期的单一闭合无缝融合，内外拐角均为平滑 G3 圆角/凹弧）
function roundedOrthogonalG3Path(pts, rad) {
    const n = pts.length;
    if (n < 3) return "";
    let d = "";
    for (let i = 0; i < n; i++) {
        const prev = pts[(i - 1 + n) % n];
        const cur = pts[i];
        const next = pts[(i + 1) % n];
        const dx1 = cur[0] - prev[0];
        const dy1 = cur[1] - prev[1];
        const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1) || 1;
        const dx2 = next[0] - cur[0];
        const dy2 = next[1] - cur[1];
        const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
        const ux1 = dx1 / len1;
        const uy1 = dy1 / len1;
        const ux2 = dx2 / len2;
        const uy2 = dy2 / len2;
        const s = Math.min(rad * 1.32, len1 * 0.48, len2 * 0.48);
        const k = s * 0.22;
        const ax = round1(cur[0] - ux1 * s);
        const ay = round1(cur[1] - uy1 * s);
        const c1x = round1(cur[0] - ux1 * k);
        const c1y = round1(cur[1] - uy1 * k);
        const c2x = round1(cur[0] + ux2 * k);
        const c2y = round1(cur[1] + uy2 * k);
        const bx = round1(cur[0] + ux2 * s);
        const by = round1(cur[1] + uy2 * s);
        d += (i === 0 ? "M" : "L") + ax + " " + ay +
            "C" + c1x + " " + c1y + " " + c2x + " " + c2y + " " + bx + " " + by;
    }
    return d + "Z";
}

// 严格凸二次拱弧（保证 Daozai 走 egui 抗锯齿光栅化通道，彻底消除凹形 scan_fill 锯齿与接缝）
function convexArchPath(cx, edgeY, span, dirY, bulgeH) {
    const xL = round1(cx - span);
    const xR = round1(cx + span);
    const yBase = round1(edgeY - dirY * 0.35);
    const yCtrl = round1(edgeY + dirY * (bulgeH * 2));
    return "M" + xL + " " + yBase + "Q" + round1(cx) + " " + yCtrl + " " + xR + " " + yBase + "Z";
}

// 生成缩放定位后的 Kubai Line 矢量图标分组节点
function kubaiIconNode(name, x, y, size, color, strokeW, opacity) {
    const parts = KUBAI[name];
    if (!parts) return null;
    const scale = round1((size / 24) * 100) / 100;
    const w = typeof strokeW === "number" ? strokeW : 2.1;
    const children = [];
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.k === "solid") {
            children.push({ path: p.d, fill: color });
        } else {
            children.push({ path: p.d, stroke: color, width: w, cap: "round" });
        }
    }
    const g = { translate: [round1(x), round1(y)], scale: scale, group: children };
    if (typeof opacity === "number" && opacity < 1) g.opacity = opacity;
    return g;
}

// ============================================================================
// 2. 纯整数 UTC 公历计算（Howard Hinnant 算法，零 Date 分配）
// ============================================================================

const MONTH_DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
}

// 1900–2100 离线农历压缩位表（每项 20 位编码闰月、闰月天数及 1-12 月大小月）
const LUNAR_INFO = [
    0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
    0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
    0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
    0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
    0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
    0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
    0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
    0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
    0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
    0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
    0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
    0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
    0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
    0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
    0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
    0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
    0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
    0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
    0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
    0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
    0x0d520
];
const LUNAR_M_NAMES = ["","正月","二月","三月","四月","五月","六月","七月","八月","九月","十月","冬月","腊月"];
const LUNAR_D_NAMES = ["","初一","初二","初三","初四","初五","初六","初七","初八","初九","初十","十一","十二","十三","十四","十五","十六","十七","十八","十九","二十","廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"];
const LUNAR_BASE_1900_DN = -25537; // daysFromCivil(1900, 1, 31)
const LUNAR_BASE_2020_DN = 18286;  // daysFromCivil(2020, 1, 25) = 2020 正月初一

function lunarYearDays(y) {
    const info = LUNAR_INFO[y - 1900];
    let sum = 348;
    for (let b = 0x8000; b > 0x8; b >>= 1) {
        if (info & b) sum++;
    }
    if (info & 0xf) sum += (info & 0x10000) ? 30 : 29;
    return sum;
}

function getLunarLabelByDn(dn) {
    if (dn < LUNAR_BASE_1900_DN) return "";
    let ly = 1900;
    let off = dn - LUNAR_BASE_1900_DN;
    if (dn >= LUNAR_BASE_2020_DN) {
        ly = 2020;
        off = dn - LUNAR_BASE_2020_DN;
    }
    while (ly < 2100) {
        const yd = lunarYearDays(ly);
        if (off < yd) break;
        off -= yd;
        ly++;
    }
    if (ly >= 2100) return "";
    const info = LUNAR_INFO[ly - 1900];
    const leap = info & 0xf;
    let isLeap = false;
    let lm = 1;
    for (; lm <= 12; lm++) {
        const md = (info & (0x10000 >> lm)) ? 30 : 29;
        if (off < md) break;
        off -= md;
        if (leap === lm) {
            const ld = (info & 0x10000) ? 30 : 29;
            if (off < ld) { isLeap = true; break; }
            off -= ld;
        }
    }
    const day = off + 1;
    if (day === 1) {
        return isLeap ? ("闰" + LUNAR_M_NAMES[lm]) : LUNAR_M_NAMES[lm];
    }
    return LUNAR_D_NAMES[day] || "";
}

function daysInMonthOf(y, m) {
    return (m === 2 && isLeapYear(y)) ? 29 : MONTH_DAYS[m];
}

function daysFromCivil(y, m, d) {
    const yr = m <= 2 ? y - 1 : y;
    const era = Math.floor(yr / 400);
    const yoe = yr - era * 400;
    const mp = m > 2 ? m - 3 : m + 9;
    const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
    return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
    const zz = z + 719468;
    const era = Math.floor(zz / 146097);
    const doe = zz - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const y = yoe + era * 400;
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    const mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
    const m = mp < 10 ? mp + 3 : mp - 9;
    return { y: m <= 2 ? y + 1 : y, m: m, d: d };
}

function parseISO(iso) {
    if (typeof iso !== "string") return null;
    const s = iso.trim();
    if (s.length !== 10 || s.charCodeAt(4) !== 45 || s.charCodeAt(7) !== 45) return null;
    const y = Number(s.slice(0, 4));
    const mo = Number(s.slice(5, 7));
    const d = Number(s.slice(8, 10));
    if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) return null;
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonthOf(y, mo)) return null;
    return { y: y, m: mo, d: d };
}

function toDayNum(iso) {
    const p = parseISO(iso);
    if (!p) return NaN;
    return daysFromCivil(p.y, p.m, p.d);
}

function fromDayNum(dn) {
    const c = civilFromDays(dn);
    return c.y + "-" + pad2(c.m) + "-" + pad2(c.d);
}

function addDaysISO(iso, deltaDays) {
    const dn = toDayNum(iso);
    if (!Number.isFinite(dn)) return iso;
    return fromDayNum(dn + Math.round(deltaDays));
}

function weekdayOf(dn) {
    return (((dn + 3) % 7) + 7) % 7 + 1;
}

function formatMD(iso) {
    const p = parseISO(iso);
    return p ? (p.m + "月" + p.d + "日") : String(iso || "");
}

function formatSlashMD(iso) {
    const p = parseISO(iso);
    return p ? (pad2(p.m) + "/" + pad2(p.d)) : "";
}

function resolveTodayISO(input) {
    if (input && typeof input.today === "string" && parseISO(input.today)) {
        return input.today.trim();
    }
    const nowMs = Number(input && input.now);
    const ms = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
    const rawOff = input && input.tz && input.tz.offset_minutes;
    const offMin = Number.isFinite(Number(rawOff)) ? Number(rawOff) : 480;
    const dt = new Date(ms + offMin * 60000);
    return dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate());
}

function toBool(v, fallback) {
    if (v === true || v === "true") return true;
    if (v === false || v === "false") return false;
    return fallback;
}

function toNonNegInt(v, fallback, maxVal) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    const rounded = Math.max(0, Math.round(n));
    return typeof maxVal === "number" ? Math.min(maxVal, rounded) : rounded;
}

function resolveAccentTheme(settings) {
    const key = settings && typeof settings.accent_color === "string" ? settings.accent_color : "yellow";
    return ACCENT_THEMES[key] || ACCENT_THEMES.yellow;
}

// ============================================================================
// 3. 日历数据加载与三层合并（内置节假日 + 可选本地 .ics/.json/.csv + 设置特例）
// ============================================================================

function loadBuiltinHolidays(inputData) {
    const offSet = Object.create(null);
    const makeupSet = Object.create(null);
    const labels = Object.create(null);
    const dataObj = inputData && typeof inputData === "object" ? inputData : {};
    const keys = Object.keys(dataObj);

    for (let k = 0; k < keys.length; k++) {
        const entry = dataObj[keys[k]];
        if (!entry || typeof entry !== "object") continue;
        if (Array.isArray(entry.holidays)) {
            for (let i = 0; i < entry.holidays.length; i++) {
                const h = entry.holidays[i];
                if (!Array.isArray(h) || h.length < 2) continue;
                const name = String(h[0] || "").trim().slice(0, 4);
                const startIso = String(h[1] || "").trim();
                const endIso = String(h[2] || h[1] || "").trim();
                const anchorIso = String(h[3] || h[1] || "").trim();
                const sDn = toDayNum(startIso);
                const eDn = toDayNum(endIso);
                if (!Number.isFinite(sDn) || !Number.isFinite(eDn)) continue;
                for (let dn = sDn; dn <= eDn && dn - sDn <= 366; dn++) {
                    offSet[fromDayNum(dn)] = true;
                }
                if (name && parseISO(anchorIso)) {
                    labels[anchorIso] = name;
                }
            }
        }
        if (Array.isArray(entry.makeup)) {
            for (let i = 0; i < entry.makeup.length; i++) {
                const iso = String(entry.makeup[i] || "").trim();
                if (parseISO(iso)) makeupSet[iso] = true;
            }
        }
    }
    return { offSet: offSet, makeupSet: makeupSet, labels: labels };
}

function parseImportedSource(source) {
    if (!source || typeof source !== "object") {
        return { status: "unconfigured", data: null };
    }
    if (source.status !== "ready" || typeof source.text !== "string") {
        return { status: String(source.status || "unconfigured"), data: null };
    }
    const raw = source.text.replace(/^\uFEFF/, "").trim();
    if (!raw) return { status: "empty", data: null };

    const offSet = Object.create(null);
    const workSet = Object.create(null);
    const labels = Object.create(null);
    let schedule = null;
    let label = "自定义";
    let offCount = 0;
    let workCount = 0;

    if (raw.charAt(0) === "{") {
        try {
            const obj = JSON.parse(raw);
            if (obj && typeof obj === "object") {
                if (typeof obj.name === "string" && obj.name.trim()) {
                    label = clampStr(obj.name.trim(), 6);
                }
                if (typeof obj.schedule === "string" && SCHEDULE_LABELS[obj.schedule]) {
                    schedule = obj.schedule;
                }
                const hList = Array.isArray(obj.holidays) ? obj.holidays : [];
                for (let i = 0; i < hList.length; i++) {
                    const item = hList[i];
                    if (typeof item === "string" && parseISO(item)) {
                        if (!offSet[item]) { offSet[item] = true; offCount++; }
                    } else if (Array.isArray(item) && item.length >= 2) {
                        const nm = String(item[0] || "").trim().slice(0, 4);
                        const s = toDayNum(String(item[1]));
                        const e = toDayNum(String(item[2] || item[1]));
                        if (Number.isFinite(s) && Number.isFinite(e)) {
                            for (let d = s; d <= e && d - s <= 366; d++) {
                                const iso = fromDayNum(d);
                                if (!offSet[iso]) { offSet[iso] = true; offCount++; }
                            }
                            if (nm && parseISO(String(item[1]))) labels[String(item[1])] = nm;
                        }
                    } else if (item && typeof item === "object" && parseISO(item.date)) {
                        const iso = item.date.trim();
                        if (!offSet[iso]) { offSet[iso] = true; offCount++; }
                        if (item.label || item.name) labels[iso] = String(item.label || item.name).trim().slice(0, 4);
                    }
                }
                const wList = Array.isArray(obj.workdays) ? obj.workdays
                    : (Array.isArray(obj.makeup) ? obj.makeup : []);
                for (let i = 0; i < wList.length; i++) {
                    const w = typeof wList[i] === "string" ? wList[i].trim()
                        : (wList[i] && typeof wList[i].date === "string" ? wList[i].date.trim() : "");
                    if (parseISO(w) && !workSet[w]) { workSet[w] = true; workCount++; }
                }
                return {
                    status: "ready",
                    data: {
                        label: label,
                        schedule: schedule,
                        offSet: offSet,
                        workSet: workSet,
                        labels: labels,
                        offCount: offCount,
                        workCount: workCount
                    }
                };
            }
        } catch (_err) {
            return { status: "parse_error", data: null };
        }
    }

    if (/BEGIN:VCALENDAR|BEGIN:VEVENT/i.test(raw)) {
        label = "校历";
        const unfolded = raw.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
        const calNameMatch = /X-WR-CALNAME[^:]*:([^\r\n]+)/i.exec(unfolded);
        if (calNameMatch && calNameMatch[1].trim()) {
            label = clampStr(calNameMatch[1].trim(), 6);
        }
        const blocks = unfolded.split(/BEGIN:VEVENT/i);
        for (let i = 1; i < blocks.length; i++) {
            const body = blocks[i].split(/END:VEVENT/i)[0] || "";
            const mStart = /DTSTART[^:\r\n]*:(\d{4})(\d{2})(\d{2})/i.exec(body);
            if (!mStart) continue;
            const startIso = mStart[1] + "-" + mStart[2] + "-" + mStart[3];
            const startDn = toDayNum(startIso);
            if (!Number.isFinite(startDn)) continue;

            let endDn = startDn;
            const mEnd = /DTEND[^:\r\n]*:(\d{4})(\d{2})(\d{2})(T\d+)?/i.exec(body);
            if (mEnd) {
                const rawEndDn = toDayNum(mEnd[1] + "-" + mEnd[2] + "-" + mEnd[3]);
                if (Number.isFinite(rawEndDn)) {
                    endDn = (!mEnd[4] && rawEndDn > startDn) ? (rawEndDn - 1) : rawEndDn;
                }
            }
            const mSum = /SUMMARY[^:\r\n]*:([^\r\n]+)/i.exec(body);
            const title = mSum ? mSum[1].replace(/\\,/g, ",").replace(/\\n/gi, " ").trim() : "";
            const isWork = /补班|调休上班|上班|补课|上课|工作日|workday|makeup/i.test(title);
            const spanEnd = Math.min(endDn, startDn + 120);
            for (let d = startDn; d <= spanEnd; d++) {
                const iso = fromDayNum(d);
                if (isWork) {
                    if (!workSet[iso]) { workSet[iso] = true; workCount++; }
                } else {
                    if (!offSet[iso]) { offSet[iso] = true; offCount++; }
                }
            }
            if (!isWork && title) {
                const shortTitle = title.replace(/放假|假期|调休|休息|休/g, "").trim() || title;
                labels[startIso] = shortTitle.slice(0, 4);
            }
        }
        return {
            status: "ready",
            data: {
                label: label,
                schedule: null,
                offSet: offSet,
                workSet: workSet,
                labels: labels,
                offCount: offCount,
                workCount: workCount
            }
        };
    }

    const lines = raw.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || /^date\s*,/i.test(line) || line.charAt(0) === "#") continue;
        const parts = line.split(",");
        if (parts.length < 2) continue;
        const iso = parts[0].trim();
        if (!parseISO(iso)) continue;
        const kind = parts[1].trim().toLowerCase();
        const nm = parts[2] ? parts[2].trim().slice(0, 4) : "";
        if (kind === "off" || kind === "holiday" || kind === "rest" || kind === "休" || kind === "放假") {
            if (!offSet[iso]) { offSet[iso] = true; offCount++; }
            if (nm) labels[iso] = nm;
        } else if (kind === "work" || kind === "makeup" || kind === "班" || kind === "补班" || kind === "上班") {
            if (!workSet[iso]) { workSet[iso] = true; workCount++; }
        }
    }
    if (offCount === 0 && workCount === 0) {
        return { status: "parse_error", data: null };
    }
    return {
        status: "ready",
        data: {
            label: "CSV",
            schedule: null,
            offSet: offSet,
            workSet: workSet,
            labels: labels,
            offCount: offCount,
            workCount: workCount
        }
    };
}

function parseCustomOverrides(rawList) {
    const offSet = Object.create(null);
    const workSet = Object.create(null);
    const labels = Object.create(null);
    let arr = [];
    if (Array.isArray(rawList)) {
        arr = rawList;
    } else if (typeof rawList === "string" && rawList.trim()) {
        try {
            const parsed = JSON.parse(rawList);
            if (Array.isArray(parsed)) arr = parsed;
        } catch (_e) {
            arr = [];
        }
    }
    for (let i = 0; i < arr.length; i++) {
        const row = arr[i];
        if (!row || typeof row !== "object") continue;
        const iso = typeof row.date === "string" ? row.date.trim() : "";
        if (!parseISO(iso)) continue;
        if (row.kind === "work") {
            workSet[iso] = true;
            delete offSet[iso];
            delete labels[iso];
        } else {
            offSet[iso] = true;
            delete workSet[iso];
            if (typeof row.label === "string" && row.label.trim()) {
                labels[iso] = row.label.trim().slice(0, 4);
            }
        }
    }
    return { offSet: offSet, workSet: workSet, labels: labels };
}

function buildCalendarContext(input, settings) {
    const builtin = loadBuiltinHolidays(input && input.data);
    const imported = parseImportedSource(input && input.source);
    const overrides = parseCustomOverrides(settings.custom_overrides);

    const effSchedule = (imported.data && imported.data.schedule)
        || (SCHEDULE_LABELS[settings.work_schedule] ? settings.work_schedule : "double");
    const holidayPreset = (settings.holiday_preset === "cn_no_makeup" || settings.holiday_preset === "none")
        ? settings.holiday_preset : "cn_statutory";
    const anchorDn = toDayNum(settings.alt_anchor_date);
    const validAnchorDn = Number.isFinite(anchorDn) ? anchorDn : toDayNum("2026-01-05");
    const anchorMon = validAnchorDn - (weekdayOf(validAnchorDn) - 1);

    function getBaseDayInfo(iso, knownDn) {
        const dn = typeof knownDn === "number" ? knownDn : toDayNum(iso);
        const wd = weekdayOf(dn);
        let isOff = false;

        if (effSchedule === "double") {
            isOff = (wd === 6 || wd === 7);
        } else if (effSchedule === "single_sun") {
            isOff = (wd === 7);
        } else if (effSchedule === "single_sat") {
            isOff = (wd === 6);
        } else if (effSchedule === "alt_big_first" || effSchedule === "alt_small_first") {
            const curMon = dn - (wd - 1);
            const weekDiff = Math.round((curMon - anchorMon) / 7);
            const isEven = ((weekDiff % 2) + 2) % 2 === 0;
            const isBig = effSchedule === "alt_big_first" ? isEven : !isEven;
            isOff = isBig ? (wd === 6 || wd === 7) : (wd === 7);
        }

        let holidayLabel = "";

        if (holidayPreset !== "none") {
            if (builtin.offSet[iso]) isOff = true;
            if (builtin.labels[iso]) holidayLabel = builtin.labels[iso];
            if (holidayPreset === "cn_statutory" && builtin.makeupSet[iso]) {
                isOff = false;
                holidayLabel = "";
            }
        }

        if (imported.data) {
            if (imported.data.workSet[iso]) {
                isOff = false;
                holidayLabel = "";
            }
            if (imported.data.offSet[iso]) {
                isOff = true;
                if (imported.data.labels[iso]) holidayLabel = imported.data.labels[iso];
            }
        }

        if (overrides.workSet[iso]) {
            isOff = false;
            holidayLabel = "";
        }
        if (overrides.offSet[iso]) {
            isOff = true;
            if (overrides.labels[iso]) holidayLabel = overrides.labels[iso];
        }

        return { isBaseOff: isOff, holidayLabel: holidayLabel };
    }

    return {
        effSchedule: effSchedule,
        holidayPreset: holidayPreset,
        imported: imported,
        getBaseDayInfo: getBaseDayInfo
    };
}

// ============================================================================
// 4. 调休假多批次顺延有效期管理 + 状态归一化
// ============================================================================

function mergeCompBatches(rawBatches) {
    const map = Object.create(null);
    if (Array.isArray(rawBatches)) {
        for (let i = 0; i < rawBatches.length; i++) {
            const b = rawBatches[i];
            if (!b || typeof b !== "object") continue;
            const exp = typeof b.exp === "string" && parseISO(b.exp) ? b.exp.trim() : "";
            const n = Math.max(0, roundHalf(Number(b.n) || 0));
            if (!exp || n <= 0) continue;
            map[exp] = roundHalf((map[exp] || 0) + n);
        }
    }
    const keys = Object.keys(map).sort();
    const out = [];
    let total = 0;
    for (let i = 0; i < keys.length; i++) {
        const allow = roundHalf(Math.min(map[keys[i]], Math.max(0, 99 - total)));
        if (allow > 0) {
            out.push({ exp: keys[i], n: allow });
            total = roundHalf(total + allow);
        }
    }
    return out;
}

function sumCompBatches(batches) {
    let sum = 0;
    for (let i = 0; i < batches.length; i++) sum += batches[i].n;
    return roundHalf(sum);
}

function addCompBatch(batches, expIso, count) {
    const n = Math.max(0, roundHalf(Number(count) || 0));
    if (n <= 0 || !parseISO(expIso)) return mergeCompBatches(batches);
    const next = batches.slice();
    next.push({ exp: expIso, n: n });
    return mergeCompBatches(next);
}

function takeCompAmount(batches, todayIso, amount, preferExp) {
    const need = Math.max(0.5, roundHalf(amount || 1));
    const list = mergeCompBatches(batches);
    if (list.length === 0) return { batches: list, exp: null };

    let idx = -1;
    if (preferExp && parseISO(preferExp)) {
        for (let i = 0; i < list.length; i++) {
            if (list[i].exp === preferExp && list[i].n >= need) { idx = i; break; }
        }
        if (idx === -1) {
            for (let i = 0; i < list.length; i++) {
                if (list[i].exp === preferExp) { idx = i; break; }
            }
        }
    }
    if (idx === -1) {
        for (let i = 0; i < list.length; i++) {
            if (list[i].exp >= todayIso && list[i].n >= need) { idx = i; break; }
        }
    }
    if (idx === -1) {
        for (let i = 0; i < list.length; i++) {
            if (list[i].exp >= todayIso) { idx = i; break; }
        }
    }
    if (idx === -1) idx = 0;

    const usedExp = list[idx].exp;
    let rem = need;
    for (let step = 0; step < list.length && rem > 0; step++) {
        const k = (idx + step) % list.length;
        const take = Math.min(list[k].n, rem);
        list[k] = { exp: list[k].exp, n: roundHalf(list[k].n - take) };
        rem = roundHalf(rem - take);
    }
    return { batches: mergeCompBatches(list), exp: usedExp };
}

function takeCompOne(batches, todayIso, preferExp) {
    return takeCompAmount(batches, todayIso, 1, preferExp);
}

function popLatestCompOne(batches) {
    const list = mergeCompBatches(batches);
    if (list.length === 0) return { batches: list, exp: null };
    const idx = list.length - 1;
    const removedExp = list[idx].exp;
    const take = Math.min(1, list[idx].n);
    list[idx] = { exp: list[idx].exp, n: roundHalf(list[idx].n - take) };
    return { batches: mergeCompBatches(list), exp: removedExp };
}

function computeNewCompExpiry(baseIso, settings) {
    const validityDays = toNonNegInt(settings.comp_validity_days, 90, 365);
    if (validityDays > 0 && parseISO(baseIso)) {
        return addDaysISO(baseIso, validityDays);
    }
    if (typeof settings.comp_expiry === "string" && parseISO(settings.comp_expiry)) {
        return settings.comp_expiry.trim();
    }
    return addDaysISO(baseIso, 90);
}

function getSoonestCompBatch(batches, todayIso) {
    if (!batches.length) return null;
    for (let i = 0; i < batches.length; i++) {
        if (batches[i].exp >= todayIso) return batches[i];
    }
    return batches[0];
}

function parseLeaveEntry(entry) {
    if (entry === "annual") return { type: "annual", exp: null, part: "full", days: 1 };
    if (entry === "comp") return { type: "comp", exp: null, part: "full", days: 1 };
    if (entry && typeof entry === "object") {
        const part = (entry.p === "am" || entry.p === "pm") ? entry.p : "full";
        const days = part === "full" ? 1 : 0.5;
        if (entry.t === "comp") {
            return { type: "comp", exp: typeof entry.exp === "string" && parseISO(entry.exp) ? entry.exp : null, part: part, days: days };
        }
        if (entry.t === "annual") return { type: "annual", exp: null, part: part, days: days };
    }
    return null;
}

function normalizeStorage(rawStorage, settings, todayIso) {
    const st = rawStorage && typeof rawStorage === "object" ? Object.assign({}, rawStorage) : {};
    const todayP = parseISO(todayIso) || { y: 2026, m: 12, d: 25 };

    if (!Number.isInteger(st.viewYear) || st.viewYear < 2000 || st.viewYear > 2099) {
        st.viewYear = todayP.y;
    }
    if (!Number.isInteger(st.viewMonth) || st.viewMonth < 1 || st.viewMonth > 12) {
        st.viewMonth = todayP.m;
    }

    const initComp = toNonNegInt(settings.init_comp_days, 2, 99);
    const initAnnual = toNonNegInt(settings.init_annual_days, 5, 99);
    const baseCompExp = (typeof settings.comp_expiry === "string" && parseISO(settings.comp_expiry))
        ? settings.comp_expiry.trim()
        : addDaysISO(todayIso, 90);

    if (Array.isArray(st.compBatches)) {
        st.compBatches = mergeCompBatches(st.compBatches);
        if (typeof st.lastCompExpiry === "string" && st.lastCompExpiry !== baseCompExp) {
            const migrated = [];
            for (let i = 0; i < st.compBatches.length; i++) {
                const b = st.compBatches[i];
                migrated.push({ exp: b.exp === st.lastCompExpiry ? baseCompExp : b.exp, n: b.n });
            }
            st.compBatches = mergeCompBatches(migrated);
        }
        if (typeof st.lastInitComp === "number" && st.lastInitComp !== initComp) {
            const delta = initComp - st.lastInitComp;
            if (delta > 0) {
                st.compBatches = addCompBatch(st.compBatches, baseCompExp, delta);
            } else {
                let rem = -delta;
                while (rem > 0 && st.compBatches.length > 0) {
                    const res = takeCompOne(st.compBatches, todayIso, baseCompExp);
                    st.compBatches = res.batches;
                    rem--;
                }
            }
        }
    } else {
        const seedComp = (typeof st.compDays === "number" && Number.isFinite(st.compDays))
            ? Math.max(0, Math.min(99, Math.round(st.compDays)))
            : initComp;
        st.compBatches = seedComp > 0 ? [{ exp: baseCompExp, n: seedComp }] : [];
    }
    st.compDays = sumCompBatches(st.compBatches);
    st.lastInitComp = initComp;
    st.lastCompExpiry = baseCompExp;

    if (typeof st.annualDays !== "number" || !Number.isFinite(st.annualDays)) {
        st.annualDays = initAnnual;
        st.lastInitAnnual = initAnnual;
    } else if (typeof st.lastInitAnnual === "number" && st.lastInitAnnual !== initAnnual) {
        st.annualDays = Math.max(0, Math.min(99, roundHalf(st.annualDays + (initAnnual - st.lastInitAnnual))));
        st.lastInitAnnual = initAnnual;
    } else {
        st.annualDays = Math.max(0, Math.min(99, roundHalf(st.annualDays)));
        st.lastInitAnnual = initAnnual;
    }

    const settingDeduct = settings.deduct_mode || "expiry_first";
    if (st.lastDeductMode && st.lastDeductMode !== settingDeduct) {
        st.manualBrush = null;
    }
    st.lastDeductMode = settingDeduct;
    if (st.manualBrush !== "comp" && st.manualBrush !== "annual" && st.manualBrush !== "auto") {
        st.manualBrush = null;
    }

    st.leaves = (st.leaves && typeof st.leaves === "object" && !Array.isArray(st.leaves))
        ? Object.assign({}, st.leaves) : {};
    st.overtime = (st.overtime && typeof st.overtime === "object" && !Array.isArray(st.overtime))
        ? Object.assign({}, st.overtime) : {};
    st.lockedMonths = (st.lockedMonths && typeof st.lockedMonths === "object" && !Array.isArray(st.lockedMonths))
        ? Object.assign({}, st.lockedMonths) : {};
    st.remindedKeys = (st.remindedKeys && typeof st.remindedKeys === "object" && !Array.isArray(st.remindedKeys))
        ? Object.assign({}, st.remindedKeys) : {};
    st.confettiSeq = Number.isInteger(st.confettiSeq) && st.confettiSeq >= 0 ? st.confettiSeq : 0;
    st.scrollSeq = Number.isInteger(st.scrollSeq) && st.scrollSeq >= 0 ? st.scrollSeq : 0;
    st.pageSeq = Number.isInteger(st.pageSeq) && st.pageSeq >= 0 ? st.pageSeq : 0;
    st.pageDir = st.pageDir === "d" ? "d" : "u";
    if (typeof st.pinToday !== "boolean") {
        st.pinToday = !Number.isInteger(rawStorage && rawStorage.viewYear);
    }
    const settingScroll = toBool(settings.scroll_calendar, false);
    if (typeof st.lastScrollSetting === "boolean" && st.lastScrollSetting !== settingScroll) {
        st.scrollOverride = null;
    }
    st.lastScrollSetting = settingScroll;
    if (typeof st.scrollOverride !== "boolean") {
        st.scrollOverride = null;
    }
    st.halfDayMode = Boolean(st.halfDayMode);

    return st;
}

function isScrollCalendarEnabled(storage, settings) {
    return typeof storage.scrollOverride === "boolean"
        ? storage.scrollOverride
        : toBool(settings.scroll_calendar, false);
}

function daysUntil(targetIso, todayIso) {
    const tDn = toDayNum(targetIso);
    const nDn = toDayNum(todayIso);
    if (!Number.isFinite(tDn) || !Number.isFinite(nDn)) return Infinity;
    return tDn - nDn;
}

function getEffectiveDeductMode(storage, settings) {
    if (storage.manualBrush === "comp" || storage.manualBrush === "annual" || storage.manualBrush === "auto") {
        return storage.manualBrush;
    }
    const mode = settings.deduct_mode || "expiry_first";
    if (mode === "comp_first") return "comp";
    if (mode === "annual_first") return "annual";
    return "auto";
}

function pickPreferredWallet(storage, settings, todayIso) {
    const eff = getEffectiveDeductMode(storage, settings);
    if (eff === "comp") return "comp";
    if (eff === "annual") return "annual";
    const soonestComp = getSoonestCompBatch(storage.compBatches, todayIso);
    const compExpIso = soonestComp ? soonestComp.exp : settings.comp_expiry;
    const cRem = daysUntil(compExpIso, todayIso);
    const aRem = daysUntil(settings.annual_expiry, todayIso);
    return cRem <= aRem ? "comp" : "annual";
}

function allocateLeaveWallet(storage, settings, todayIso, amount) {
    const need = Math.max(0.5, roundHalf(amount || 1));
    const pref = pickPreferredWallet(storage, settings, todayIso);
    const other = pref === "comp" ? "annual" : "comp";
    if (pref === "comp" && storage.compDays >= need) return "comp";
    if (pref === "annual" && storage.annualDays >= need) return "annual";
    if (other === "comp" && storage.compDays >= need) return "comp";
    if (other === "annual" && storage.annualDays >= need) return "annual";
    return null;
}

function getFinalDayState(iso, calCtx, storage, knownDn) {
    const base = calCtx.getBaseDayInfo(iso, knownDn);
    const parsedLeave = !base.isBaseOff ? parseLeaveEntry(storage.leaves[iso]) : null;
    const leaveType = parsedLeave ? parsedLeave.type : null;
    const leaveExp = parsedLeave ? parsedLeave.exp : null;
    const leavePart = parsedLeave ? parsedLeave.part : null;
    const leaveDays = parsedLeave ? parsedLeave.days : 0;
    const isOvertime = base.isBaseOff && Boolean(storage.overtime[iso]);
    const effectiveOff = base.isBaseOff ? !isOvertime : Boolean(leaveType);
    return {
        iso: iso,
        dn: typeof knownDn === "number" ? knownDn : toDayNum(iso),
        isBaseOff: base.isBaseOff,
        holidayLabel: base.holidayLabel,
        leaveType: leaveType,
        leaveExp: leaveExp,
        leavePart: leavePart,
        leaveDays: leaveDays,
        isOvertime: isOvertime,
        effectiveOff: effectiveOff
    };
}

// ============================================================================
// 5. 月历网格与跨月连休计算
// ============================================================================

function buildMonthGrid(year, month, fixedRows, leadPrevWeeks, pinTodayIso) {
    const firstIso = year + "-" + pad2(month) + "-01";
    const firstDn = toDayNum(firstIso);
    const firstWd = weekdayOf(firstDn);
    const nextY = month === 12 ? year + 1 : year;
    const nextM = month === 12 ? 1 : month + 1;
    const daysInMonth = toDayNum(nextY + "-" + pad2(nextM) + "-01") - firstDn;

    let leadW = leadPrevWeeks || 0;
    // 前置 2 周上月末时，若 6 行月会超过 7 周(49 格)上限则自动回退至 1 周（仍覆盖 12~13 天上月末）
    if (fixedRows && leadW >= 2 && ((firstWd - 1) + leadW * 7 + daysInMonth) > fixedRows * 7) {
        leadW = 1;
    }
    const leading = (firstWd - 1) + leadW * 7;
    const naturalRows = (leading + daysInMonth) <= 35 ? 5 : 6;
    const rows = fixedRows ? Math.max(fixedRows, naturalRows) : naturalRows;
    let startDn = firstDn - leading;

    // 回到今天 / 首次打开今日月时，确保「今日」100% 落在首屏 5 行可视区内（居中于第 2~3 行，绝不被挤到视口外）
    if (fixedRows && pinTodayIso) {
        const tDn = toDayNum(pinTodayIso);
        if (Number.isFinite(tDn)) {
            const tMonDn = tDn - (weekdayOf(tDn) - 1);
            const tRow = Math.floor((tMonDn - startDn) / 7);
            if (tRow > 3 || tRow < 0) {
                startDn = tMonDn - 14;
            }
        }
    }
    const cells = [];

    for (let i = 0; i < rows * 7; i++) {
        const dn = startDn + i;
        const c = civilFromDays(dn);
        const iso = c.y + "-" + pad2(c.m) + "-" + pad2(c.d);
        cells.push({
            iso: iso,
            dn: dn,
            year: c.y,
            month: c.m,
            day: c.d,
            inMonth: c.y === year && c.m === month,
            row: Math.floor(i / 7),
            col: i % 7
        });
    }
    return { rows: rows, cells: cells };
}

function computeStreaksAround(cells, calCtx, storage) {
    const streakByIso = Object.create(null);
    if (!cells.length) return { streakByIso: streakByIso, bestStreak: null };

    const minDn = cells[0].dn - 21;
    const maxDn = cells[cells.length - 1].dn + 21;
    const streaksWithLeave = [];
    let cur = [];

    function flush() {
        if (!cur.length) return;
        let compUsed = 0;
        let annualUsed = 0;
        let totalDays = 0;
        for (let i = 0; i < cur.length; i++) {
            const dVal = cur[i].leaveType ? cur[i].leaveDays : 1;
            totalDays += dVal;
            if (cur[i].leaveType === "comp") compUsed += cur[i].leaveDays;
            else if (cur[i].leaveType === "annual") annualUsed += cur[i].leaveDays;
        }
        const leaveCount = roundHalf(compUsed + annualUsed);
        const info = {
            start: cur[0].iso,
            end: cur[cur.length - 1].iso,
            startDn: cur[0].dn,
            endDn: cur[cur.length - 1].dn,
            days: roundHalf(totalDays),
            leaveCount: leaveCount,
            compUsed: roundHalf(compUsed),
            annualUsed: roundHalf(annualUsed),
            hasLeave: leaveCount > 0
        };
        for (let i = 0; i < cur.length; i++) {
            streakByIso[cur[i].iso] = info;
        }
        if (leaveCount > 0) streaksWithLeave.push(info);
        cur = [];
    }

    for (let dn = minDn; dn <= maxDn; dn++) {
        const st = getFinalDayState(fromDayNum(dn), calCtx, storage, dn);
        if (!st.effectiveOff) {
            flush();
        } else if (st.leavePart === "pm") {
            // 下午半天：与前日断开，与次日相连
            flush();
            cur.push(st);
        } else if (st.leavePart === "am") {
            // 上午半天：与前日相连，与次日断开
            cur.push(st);
            flush();
        } else {
            cur.push(st);
        }
    }
    flush();

    const firstVisDn = cells[0].dn;
    const lastVisDn = cells[cells.length - 1].dn;
    const touching = [];
    for (let i = 0; i < streaksWithLeave.length; i++) {
        const s = streaksWithLeave[i];
        if (s.endDn >= firstVisDn && s.startDn <= lastVisDn) {
            touching.push(s);
        }
    }

    touching.sort(function (a, b) {
        return (b.days - a.days) || (b.leaveCount - a.leaveCount) || (a.startDn - b.startDn);
    });
    return { streakByIso: streakByIso, bestStreak: touching[0] || null };
}

function findNextPlannedStreak(todayIso, calCtx, storage) {
    const leaveKeys = Object.keys(storage.leaves);
    if (!leaveKeys.length) return null;
    const todayDn = toDayNum(todayIso);
    let minL = Infinity;
    let maxL = -Infinity;
    for (let i = 0; i < leaveKeys.length; i++) {
        const d = toDayNum(leaveKeys[i]);
        if (Number.isFinite(d) && d >= todayDn - 21) {
            if (d < minL) minL = d;
            if (d > maxL) maxL = d;
        }
    }
    if (!Number.isFinite(minL)) return null;
    const scanStart = Math.max(todayDn - 21, minL - 14);
    const scanEnd = Math.min(todayDn + 180, maxL + 14);
    let cur = [];
    let best = null;

    function flush() {
        if (!cur.length) return;
        let leaveCount = 0;
        let totalDays = 0;
        for (let i = 0; i < cur.length; i++) {
            totalDays += cur[i].leaveType ? cur[i].leaveDays : 1;
            if (cur[i].leaveType) leaveCount += cur[i].leaveDays;
        }
        const startDn = cur[0].dn;
        const endDn = cur[cur.length - 1].dn;
        if (leaveCount > 0 && endDn >= todayDn) {
            if (!best || startDn < best.startDn) {
                best = {
                    start: cur[0].iso,
                    end: cur[cur.length - 1].iso,
                    startDn: startDn,
                    endDn: endDn,
                    days: roundHalf(totalDays),
                    leaveCount: roundHalf(leaveCount)
                };
            }
        }
        cur = [];
    }

    for (let dn = scanStart; dn <= scanEnd; dn++) {
        const st = getFinalDayState(fromDayNum(dn), calCtx, storage, dn);
        if (!st.effectiveOff) {
            flush();
        } else if (st.leavePart === "pm") {
            flush();
            cur.push(st);
        } else if (st.leavePart === "am") {
            cur.push(st);
            flush();
        } else {
            cur.push(st);
        }
    }
    flush();
    return best;
}

// ============================================================================
// 6. 过期文案与主画布构建（G3 曲率大圆角 · 零横线零边框 · Kubai 图标优先）
// ============================================================================

function formatExpiryInfo(expiryIso, daysBalance, todayIso, remindDays) {
    if (!parseISO(expiryIso)) {
        return { text: "长期", color: "$muted", urgent: false, expired: false, daysLeft: Infinity };
    }
    const left = daysUntil(expiryIso, todayIso);
    const md = formatSlashMD(expiryIso);
    if (left < 0) {
        return { text: md + " 过期", color: COLOR_EXPIRED, urgent: daysBalance > 0, expired: true, daysLeft: left };
    }
    if (daysBalance > 0 && remindDays > 0 && left <= remindDays) {
        const suffix = left === 0 ? "今日" : (left + "天");
        return { text: md + "·" + suffix, color: COLOR_WARN, urgent: true, expired: false, daysLeft: left };
    }
    return { text: md, color: "$muted", urgent: false, expired: false, daysLeft: left };
}

function formatCompExpirySummary(batches, settings, todayIso, remindDays) {
    const validityDays = toNonNegInt(settings.comp_validity_days, 90, 365);
    if (!batches.length) {
        return {
            text: validityDays > 0 ? ("+" + validityDays + "天") : "—",
            color: "$muted",
            urgent: false,
            expired: false,
            daysLeft: Infinity,
            soonestExp: null,
            soonestCount: 0
        };
    }
    const soonest = getSoonestCompBatch(batches, todayIso);
    const info = formatExpiryInfo(soonest.exp, soonest.n, todayIso, remindDays);
    let label = info.text;
    if (batches.length > 1) {
        const latest = batches[batches.length - 1];
        label = (info.urgent && !info.expired)
            ? (formatSlashMD(soonest.exp) + "·" + info.daysLeft + "天")
            : (formatSlashMD(soonest.exp) + "–" + formatSlashMD(latest.exp));
    }
    return {
        text: label,
        color: info.color,
        urgent: info.urgent,
        expired: info.expired,
        daysLeft: info.daysLeft,
        soonestExp: soonest.exp,
        soonestCount: soonest.n
    };
}

function buildMainCanvas(storage, settings, calCtx, todayIso, nowMs, justLocked, input) {
    const nodes = [];
    const accent = resolveAccentTheme(settings);
    const scrollCalendar = isScrollCalendarEnabled(storage, settings);
    const canSwipe = !scrollCalendar && Boolean(input && input.supportsCanvasReorder === true);
    const showHolidayName = toBool(settings.show_holiday_name, true);
    const showLunar = toBool(settings.show_lunar, false);
    const showLeaveDot = toBool(settings.show_leave_dot, true);
    const remindDays = toNonNegInt(settings.expiry_remind_days, 14, 90);

    const viewYear = storage.viewYear;
    const viewMonth = storage.viewMonth;
    const monthKey = viewYear + "-" + pad2(viewMonth);

    const prefWallet = pickPreferredWallet(storage, settings, todayIso);
    const compExp = formatCompExpirySummary(storage.compBatches, settings, todayIso, remindDays);
    const annualExp = formatExpiryInfo(settings.annual_expiry, storage.annualDays, todayIso, remindDays);

    // ------------------------------------------------------------------------
    // 区域 1：顶部导航条（G3 大圆角纯色块 + Kubai 线性图标，y: 0..30）
    // ------------------------------------------------------------------------
    nodes.push({
        path: g3Path(0, 1, 28, 28, 10, 10),
        fill: "$card",
        hit: { action: "prev_month" },
        hover: { fill: "$track" }
    });
    nodes.push(kubaiIconNode("chevronLeft", 6.5, 7.5, 15, "$text", 2.2));

    const pageSeq = storage.pageSeq || 0;
    const pageTag = "m" + viewYear + pad2(viewMonth) + "p" + pageSeq + "-";

    nodes.push({
        id: "nav-" + pageTag,
        text: viewYear + " · " + pad2(viewMonth),
        at: [72, 20.5], size: 15.5, weight: 800, align: "center", fill: "$text",
        animate: { ms: 180, ease: "linear" }
    });

    nodes.push({
        path: g3Path(116, 1, 28, 28, 10, 10),
        fill: "$card",
        hit: { action: "next_month" },
        hover: { fill: "$track" }
    });
    nodes.push(kubaiIconNode("chevronRight", 122.5, 7.5, 15, "$text", 2.2));

    nodes.push({
        path: g3Path(150, 1, 28, 28, 10, 10),
        fill: "$card",
        hit: { action: "jump_today" },
        hover: { fill: "$track", hint: "回到今天" }
    });
    nodes.push(kubaiIconNode("pin", 156.5, 7.5, 15, "$muted", 2.0));

    // 中右扣假策略切换按钮（点击在 智能扣除 → 优先扣调休 → 优先扣年假 间循环）
    const effDeduct = getEffectiveDeductMode(storage, settings);
    let deductLabel = "智能扣除";
    let deductDotCol = accent.solid;
    if (effDeduct === "comp") {
        deductLabel = "优先扣调休";
        deductDotCol = COLOR_COMP_DOT;
    } else if (effDeduct === "annual") {
        deductLabel = "优先扣年假";
        deductDotCol = COLOR_ANNUAL_DOT;
    }
    const deductW = deductLabel.length >= 5 ? 92 : 80;
    const deductX = round1(307 - deductW);
    nodes.push({
        path: g3Path(deductX, 1, deductW, 28, 11, 11),
        fill: "$card",
        hit: { action: "cycle_deduct" },
        hover: { fill: "$track" }
    });
    nodes.push({
        circle: [round1(deductX + 13), 15, 3.2],
        fill: deductDotCol
    });
    nodes.push({
        text: deductLabel,
        at: [round1(deductX + 23), 19.5], size: 11.5, weight: 700, fill: "$muted"
    });

    // 右侧「全天 / 半天」请假模式切换按钮
    const halfMode = Boolean(storage.halfDayMode);
    const modeW = 74;
    const modeX = 387 - modeW;
    nodes.push({
        path: g3Path(modeX, 1, modeW, 28, 12, 12),
        fill: halfMode ? accent.solid : "$card",
        hit: { action: "toggle_half_day" },
        hover: halfMode ? { opacity: 0.9 } : { fill: "$track" }
    });
    const modeIconCol = halfMode ? accent.ink : accent.solid;
    const modeInkCol = halfMode ? accent.ink : "$text";
    // 极简全圆 / 左半圆图标直观表达全天与半天
    const icx = round1(modeX + 18);
    const icy = 15;
    nodes.push({ circle: [icx, icy, 5.8], stroke: modeIconCol, width: 1.7 });
    if (halfMode) {
        nodes.push({
            path: "M" + icx + " " + round1(icy - 5.6) + "C" + round1(icx - 3.1) + " " + round1(icy - 5.6) + " " + round1(icx - 5.6) + " " + round1(icy - 3.1) + " " + round1(icx - 5.6) + " " + icy + "C" + round1(icx - 5.6) + " " + round1(icy + 3.1) + " " + round1(icx - 3.1) + " " + round1(icy + 5.6) + " " + icx + " " + round1(icy + 5.6) + "Z",
            fill: modeIconCol
        });
    } else {
        nodes.push({ circle: [icx, icy, 2.8], fill: modeIconCol });
    }
    nodes.push({
        text: halfMode ? "半天" : "全天",
        at: [round1(modeX + 31), 19.5], size: 12, weight: 700, fill: modeInkCol
    });

    // ------------------------------------------------------------------------
    // 区域 2：年假与调休双色块钱包（G3 大圆角、零边框、Kubai clock / umbrella 图标，y: 36..82）
    // ------------------------------------------------------------------------
    const compBatchDetails = [];
    if (storage.compBatches.length > 1) {
        for (let bi = 0; bi < storage.compBatches.length && compBatchDetails.length < 6; bi++) {
            const b = storage.compBatches[bi];
            compBatchDetails.push(fmtHalf(b.n) + "天 · " + b.exp);
        }
    }

    function drawWallet(x, key, iconName, count, expInfo, iconCol, isActive, batchDetails) {
        // 纯色块区分激活态：激活钱包叠一层柔和提示色，无硬描边
        nodes.push({
            path: g3Path(x, 36, 189, 46, 14, 14),
            fill: "$card"
        });
        if (isActive) {
            nodes.push({
                path: g3Path(x, 36, 189, 46, 14, 14),
                fill: accent.tint
            });
        }
        const cardHover = { fill: "#80808018" };
        if (batchDetails && batchDetails.length > 0) {
            cardHover.details = batchDetails;
        }
        nodes.push({
            rect: [x + 2, 38, 124, 42],
            r: 12,
            fill: "#00000000",
            hit: { action: "brush_" + key },
            hover: cardHover
        });

        // 左侧柔和圆形/G3 图标色块
        nodes.push({
            path: g3Path(x + 9, 45, 28, 28, 10, 10),
            fill: isActive ? accent.solid : "$bg",
            opacity: isActive ? 0.95 : 0.85
        });
        nodes.push(kubaiIconNode(iconName, x + 15.5, 51.5, 15, isActive ? accent.ink : iconCol, 2.1));

        // 数量 + 紧凑到期日（无多余中文标签词）
        nodes.push({
            id: "wallet-val-" + key,
            text: fmtHalf(count),
            at: [x + 44, 59], size: 17, weight: 800, fill: "$text",
            roll: true
        });
        nodes.push({
            text: clampStr(expInfo.text, 12),
            at: [x + 44, 74.5], size: 10.5, weight: expInfo.urgent ? 700 : 500,
            fill: expInfo.color, max_width: 82, lines: 1
        });

        // 减号 G3 色块按钮（Kubai minus 图标，零边框）
        nodes.push({
            path: g3Path(x + 129, 46, 26, 26, 9, 9),
            fill: "$bg",
            hit: { action: key + "_dec" },
            hover: { fill: "$track" }
        });
        nodes.push(kubaiIconNode("minus", x + 135.5, 52.5, 13, "$text", 2.3));

        // 加号 G3 色块按钮（Kubai plus 图标，零边框）
        nodes.push({
            path: g3Path(x + 158, 46, 26, 26, 9, 9),
            fill: "$bg",
            hit: { action: key + "_inc" },
            hover: { fill: "$track" }
        });
        nodes.push(kubaiIconNode("plus", x + 164.5, 52.5, 13, "$text", 2.3));
    }

    drawWallet(0, "comp", "clock", storage.compDays, compExp, COLOR_COMP_DOT, prefWallet === "comp", compBatchDetails);
    drawWallet(198, "annual", "umbrella", storage.annualDays, annualExp, COLOR_ANNUAL_DOT, prefWallet === "annual", null);

    // ------------------------------------------------------------------------
    // 区域 3：星期表头 (y: 86..102)
    // ------------------------------------------------------------------------
    const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
    const cellW = 387 / 7;
    for (let i = 0; i < 7; i++) {
        nodes.push({
            text: weekdays[i],
            at: [round1(i * cellW + cellW / 2), 98],
            size: 11.5, weight: 700, align: "center", fill: "$dim"
        });
    }

    // ------------------------------------------------------------------------
    // 区域 4：极简月历网格（y: 104..304，视口高 200px）
    // - 默认 scroll_calendar=false：单月定格 + 左键按住横滑多天请假/加班
    // - scroll_calendar=true ：前置 2 周上月末 + 当月 + 下方 4 个完整月连续滚轮翻看
    // ------------------------------------------------------------------------
    const todayParts = parseISO(todayIso);
    const pinTodayForGrid = (scrollCalendar && storage.pinToday && todayParts
        && viewYear === todayParts.y && viewMonth === todayParts.m) ? todayIso : null;
    const grid = buildMonthGrid(viewYear, viewMonth, scrollCalendar ? 7 : 0, scrollCalendar ? 2 : 0, pinTodayForGrid);
    const rows = grid.rows;
    const cells = grid.cells;
    const gridY = 104;
    const cellH = scrollCalendar ? 40 : (rows === 5 ? 40 : round1(200 / 6));
    const streakData = computeStreaksAround(cells, calCtx, storage);
    const streakByIso = streakData.streakByIso;
    const bestStreak = streakData.bestStreak;

    const cellStates = [];
    let hasVisibleEdits = false;
    for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        const st = getFinalDayState(c.iso, calCtx, storage, c.dn);
        const streak = streakByIso[c.iso] || null;
        const inHighlight = Boolean(streak && streak.hasLeave);
        if (st.leaveType || st.isOvertime) hasVisibleEdits = true;
        cellStates.push({
            iso: c.iso,
            dn: c.dn,
            day: c.day,
            month: c.month,
            inMonth: c.inMonth,
            row: c.row,
            col: c.col,
            isBaseOff: st.isBaseOff,
            holidayLabel: st.holidayLabel,
            leaveType: st.leaveType,
            leaveExp: st.leaveExp,
            leavePart: st.leavePart,
            leaveDays: st.leaveDays,
            isOvertime: st.isOvertime,
            effectiveOff: st.effectiveOff,
            inHighlight: inHighlight
        });
    }

    const bgNodes = [];
    const pillNodes = [];
    const overtimeNodes = [];
    const textNodes = [];
    const hitNodes = [];
    const hoverOverlayNodes = [];

    const restPadY = cellH >= 38 ? 4 : 3;
    const restRad = cellH >= 38 ? 13 : 11;
    const streakPadY = cellH >= 38 ? 3 : 2.5;
    const streakRad = cellH >= 38 ? 14 : 12;
    const pillPadY = cellH >= 38 ? 5.5 : 4.5;
    const pillH = round1(cellH - pillPadY * 2);
    const pillRad = round1(Math.min(pillH / 2, 13.5));
    const numSize = cellH >= 38 ? 15.5 : 14;
    const subSize = cellH >= 38 ? 9.5 : 9;

    // Layer 4A: 休假日 G3 色块
    // - 同一行连续休假合并为单一无缝 G3 形状（彻底消除相邻日期竖线）
    // - 若跨行连成同一段连续假期（上行周日连下行周一且存在纵向重叠列，如春节 5~13 号），融合为单一跨行 G3 闭合轮廓；
    //   断开的普通周末（如 20~21 与 27~28）依然按行清晰留白分隔
    const rowRuns = [];
    for (let r = 0; r < rows; r++) {
        let c = 0;
        while (c < 7) {
            const first = cellStates[r * 7 + c];
            if (!first.effectiveOff) { c++; continue; }
            const hl = first.inHighlight;
            const cStart = c;
            let anyInMonth = first.inMonth;
            while (c + 1 < 7) {
                const nxt = cellStates[r * 7 + c + 1];
                if (nxt.effectiveOff && nxt.inHighlight === hl) {
                    if (nxt.inMonth) anyInMonth = true;
                    c++;
                } else {
                    break;
                }
            }
            rowRuns.push({ r: r, c0: cStart, c1: c, hl: hl, anyInMonth: anyInMonth, used: false });
            c++;
        }
    }

    // 记录每个单元格所在休假段的边界与上下融合状态，供管道鼓起悬停精准贴边
    const runBoundsByIso = {};
    const fusedAboveByIso = {};
    const fusedBelowByIso = {};
    const bgDimByIso = {};

    for (let i = 0; i < rowRuns.length; i++) {
        if (rowRuns[i].used) continue;
        const comp = [rowRuns[i]];
        rowRuns[i].used = true;
        let tail = rowRuns[i];
        while (tail.c1 === 6) {
            let nextRun = null;
            for (let j = i + 1; j < rowRuns.length; j++) {
                const cand = rowRuns[j];
                if (!cand.used && cand.r === tail.r + 1 && cand.c0 === 0 && cand.hl === tail.hl && tail.c0 <= cand.c1) {
                    nextRun = cand;
                    break;
                }
            }
            if (!nextRun) break;
            nextRun.used = true;
            comp.push(nextRun);
            tail = nextRun;
        }

        const hl = comp[0].hl;
        const padY = hl ? streakPadY : restPadY;
        const rad = hl ? streakRad : restRad;
        const insX = hl ? 1.5 : 2;
        let compInMonth = false;
        for (let k = 0; k < comp.length; k++) {
            if (comp[k].anyInMonth) compInMonth = true;
        }
        const compDimmed = !compInMonth && !hl;

        for (let k = 0; k < comp.length; k++) {
            const run = comp[k];
            const prevRun = k > 0 ? comp[k - 1] : null;
            const nextRun = k + 1 < comp.length ? comp[k + 1] : null;
            const rx0 = round1(run.c0 * cellW + insX);
            const rx1 = round1((run.c1 + 1) * cellW - insX);
            for (let col = run.c0; col <= run.c1; col++) {
                const cell = cellStates[run.r * 7 + col];
                runBoundsByIso[cell.iso] = { x0: rx0, x1: rx1, padY: padY, rad: rad };
                if (compDimmed) bgDimByIso[cell.iso] = true;
                if (prevRun && col >= prevRun.c0 && col <= prevRun.c1) fusedAboveByIso[cell.iso] = true;
                if (nextRun && col >= nextRun.c0 && col <= nextRun.c1) fusedBelowByIso[cell.iso] = true;
            }
        }

        let pathStr;
        if (comp.length === 1) {
            const run = comp[0];
            const cyTop = gridY + run.r * cellH;
            const x0 = round1(run.c0 * cellW + insX);
            const x1 = round1((run.c1 + 1) * cellW - insX);
            pathStr = g3Path(x0, round1(cyTop + padY), round1(x1 - x0), round1(cellH - padY * 2), rad, rad);
        } else {
            const topY = round1(gridY + comp[0].r * cellH + padY);
            const botY = round1(gridY + (comp[comp.length - 1].r + 1) * cellH - padY);
            const ls = [];
            const rs = [];
            for (let k = 0; k < comp.length; k++) {
                ls.push(round1(comp[k].c0 * cellW + insX));
                rs.push(round1((comp[k].c1 + 1) * cellW - insX));
            }
            const pts = [];
            pts.push([ls[0], topY]);
            pts.push([rs[0], topY]);
            for (let k = 0; k < comp.length - 1; k++) {
                if (rs[k] !== rs[k + 1]) {
                    const seamY = round1(gridY + (comp[k].r + 1) * cellH);
                    pts.push([rs[k], seamY]);
                    pts.push([rs[k + 1], seamY]);
                }
            }
            pts.push([rs[comp.length - 1], botY]);
            pts.push([ls[comp.length - 1], botY]);
            for (let k = comp.length - 1; k > 0; k--) {
                if (ls[k] !== ls[k - 1]) {
                    const seamY = round1(gridY + comp[k].r * cellH);
                    pts.push([ls[k], seamY]);
                    pts.push([ls[k - 1], seamY]);
                }
            }
            pathStr = roundedOrthogonalG3Path(pts, rad);
        }

        const bgNode = {
            id: pageTag + "bg-c" + comp[0].r + "-" + comp[0].c0,
            path: pathStr,
            fill: hl ? accent.solid : accent.soft,
            animate: { ms: 240, ease: "spring" }
        };
        if (compDimmed) bgNode.opacity = 0.42;
        bgNodes.push(bgNode);
    }

    // Layer 4B: 按行合并连续整天请假格为单一完整曜石黑 G3 胶囊；半天假单独绘制并带左/右半底条区分上午/下午
    const leaveRunByIso = {};
    for (let r = 0; r < rows; r++) {
        const cyTop = gridY + r * cellH;
        let c = 0;
        let lIdx = 0;
        while (c < 7) {
            const first = cellStates[r * 7 + c];
            if (!first.leaveType) { c++; continue; }
            if (first.leavePart === "am" || first.leavePart === "pm") {
                const lx0 = round1(c * cellW + 4.5);
                const lx1 = round1((c + 1) * cellW - 4.5);
                const lw = round1(lx1 - lx0);
                const halfW = round1(lw / 2);
                pillNodes.push({
                    id: pageTag + "lp-r" + r + "-" + lIdx,
                    path: g3Path(lx0, round1(cyTop + pillPadY), lw, pillH, pillRad, pillRad),
                    fill: COLOR_LEAVE_BG,
                    animate: { ms: 260, ease: "spring" }
                });
                // 左半/右半柔和标识色条（上午在左，下午在右）
                const barX = first.leavePart === "am" ? round1(lx0 + 5) : round1(lx0 + halfW + 1);
                const barW = round1(halfW - 6);
                pillNodes.push({
                    rect: [barX, round1(cyTop + pillPadY + pillH - 3.2), barW, 2.2],
                    r: 1.1,
                    fill: first.leaveType === "comp" ? COLOR_COMP_DOT : COLOR_ANNUAL_DOT
                });
                leaveRunByIso[first.iso] = { x0: lx0, x1: lx1 };
                lIdx++;
                c++;
                continue;
            }
            const cStart = c;
            while (c + 1 < 7 && cellStates[r * 7 + c + 1].leaveType && cellStates[r * 7 + c + 1].leavePart === "full") c++;
            const cEnd = c;
            const lx0 = round1(cStart * cellW + 4.5);
            const lx1 = round1((cEnd + 1) * cellW - 4.5);
            pillNodes.push({
                id: pageTag + "lp-r" + r + "-" + lIdx,
                path: g3Path(lx0, round1(cyTop + pillPadY), round1(lx1 - lx0), pillH, pillRad, pillRad),
                fill: COLOR_LEAVE_BG,
                animate: { ms: 260, ease: "spring" }
            });
            for (let col = cStart; col <= cEnd; col++) {
                leaveRunByIso[cellStates[r * 7 + col].iso] = { x0: lx0, x1: lx1 };
            }
            lIdx++;
            c++;
        }
    }

    for (let i = 0; i < cellStates.length; i++) {
        const item = cellStates[i];
        const r = item.row;
        const c = item.col;

        const cyTop = gridY + r * cellH;
        const cx = round1(c * cellW + cellW / 2);
        const cyMid = round1(cyTop + cellH / 2);

        // Layer 4C: 休息日加班攒休 — 用柔和 G3 色块区分（不用虚线框！）+ 极简 +1 标记
        if (item.isOvertime) {
            overtimeNodes.push({
                id: pageTag + "ot-" + item.iso,
                path: g3Path(round1(c * cellW + 4), round1(cyTop + restPadY), round1(cellW - 8), round1(cellH - restPadY * 2), 11, 11),
                fill: COLOR_OT_BLOCK,
                animate: { ms: 220, ease: "spring" }
            });
            overtimeNodes.push({
                text: "+1",
                at: [round1((c + 1) * cellW - 7.5), round1(cyTop + restPadY + 10)],
                size: 9.5, weight: 800, align: "right", fill: COLOR_WARN
            });
        }

        // Layer 4D: 日期数字 + 极简节日/跨月/农历标记 + 假种微点
        const isToday = item.iso === todayIso;
        const monthTag = (scrollCalendar && item.day === 1) ? (item.month + "月") : "";
        let subLabel = "";
        let isLunarSub = false;
        if (!item.leaveType) {
            if (showHolidayName && item.holidayLabel) {
                subLabel = item.holidayLabel;
            } else if (monthTag) {
                subLabel = monthTag;
            } else if (showLunar) {
                subLabel = getLunarLabelByDn(item.dn);
                isLunarSub = Boolean(subLabel);
            }
        }
        const isHalfLeave = Boolean(item.leaveType && (item.leavePart === "am" || item.leavePart === "pm"));
        const hasSub = Boolean(subLabel);
        const hasDotUnder = showLeaveDot && Boolean(item.leaveType) && !isHalfLeave;
        const textY = round1(cyTop + cellH * ((hasSub || hasDotUnder || isHalfLeave) ? 0.54 : 0.64));

        let numColor = "$text";
        let numOpacity = 1;
        if (item.leaveType) {
            numColor = COLOR_LEAVE_INK;
        } else if (item.inHighlight) {
            numColor = accent.ink;
            if (!item.inMonth) numOpacity = 0.72;
        } else if (!item.inMonth) {
            // 上个月与下个月统一进一步降低透明度，突出当前月视觉层级
            numColor = "$text";
            numOpacity = item.effectiveOff ? 0.42 : 0.34;
        }

        const dtNode = {
            id: pageTag + "dt-" + item.iso,
            text: String(item.day),
            at: [cx, textY],
            size: numSize,
            weight: (item.leaveType || item.inHighlight || isToday) ? 800 : 600,
            align: "center",
            fill: numColor,
            animate: { ms: 180, ease: "linear" }
        };
        if (numOpacity < 1) dtNode.opacity = numOpacity;
        const cellStaticNodes = [dtNode];

        if (isHalfLeave) {
            cellStaticNodes.push({
                text: item.leavePart === "am" ? "上" : "下",
                at: [cx, round1(cyTop + cellH * 0.81)],
                size: 8.5,
                weight: 800,
                align: "center",
                fill: item.leaveType === "comp" ? COLOR_COMP_DOT : COLOR_ANNUAL_DOT
            });
        } else if (hasSub) {
            const subNode = {
                text: subLabel,
                at: [cx, round1(cyTop + cellH * 0.83)],
                size: isLunarSub ? round1(subSize - 0.5) : subSize,
                align: "center",
                fill: item.inHighlight ? accent.sub : (monthTag ? COLOR_WARN : "$muted")
            };
            if (!isLunarSub) subNode.weight = 700;
            if (!item.inMonth && !monthTag && !item.inHighlight) {
                subNode.opacity = isLunarSub ? 0.34 : 0.42;
            } else if (isLunarSub && !item.inHighlight) {
                subNode.opacity = 0.76;
            }
            cellStaticNodes.push(subNode);
            if (isToday) {
                cellStaticNodes.push({
                    circle: [round1(cx + 12.5), round1(cyTop + 9.5), 2.1],
                    fill: COLOR_TODAY_DOT
                });
            }
        } else if (hasDotUnder) {
            cellStaticNodes.push({
                circle: [cx, round1(cyTop + cellH - pillPadY - 4.5), 2.3],
                fill: item.leaveType === "comp" ? COLOR_COMP_DOT : COLOR_ANNUAL_DOT
            });
        } else if (isToday) {
            cellStaticNodes.push({
                circle: [cx, round1(cyTop + cellH * 0.80), 2.4],
                fill: COLOR_TODAY_DOT
            });
        }
        // 所有日期数字统一放入固定不动的主文字层，彻底避免拖拽时日期格错位/重排的误导观感
        for (let k = 0; k < cellStaticNodes.length; k++) textNodes.push(cellStaticNodes[k]);

        // Layer 4E: 抗锯齿零接缝差异化悬停效果
        // - 工作日：文字本身柔和泛光（贴字双层光晕，无圆圈）+ 数字微放大上浮
        // - 实色连休 / 黑胶囊：单一凸圆角药丸外扩鼓起（egui 全抗锯齿，零锯齿零接缝，无泛光）
        // - 半透明普通假日：独立严格凸二次拱弧（单轮廓凸路径走 egui 抗锯齿，零锯齿、严格同色、无泛光）
        let essentialHint = "";
        if (item.leaveType === "comp") {
            const partTag = item.leavePart === "am" ? "上午" : (item.leavePart === "pm" ? "下午" : "");
            essentialHint = partTag
                ? ("调休 · " + partTag)
                : (item.leaveExp ? ("调休 · " + formatSlashMD(item.leaveExp)) : "调休");
        } else if (item.leaveType === "annual") {
            essentialHint = item.leavePart === "am" ? "年假 · 上午" : (item.leavePart === "pm" ? "年假 · 下午" : "年假");
        } else if (item.isOvertime) {
            const otExp = typeof storage.overtime[item.iso] === "string" ? storage.overtime[item.iso] : "";
            essentialHint = otExp ? ("加班+1 · " + formatSlashMD(otExp)) : "加班+1";
        }

        const slotX = round1(c * cellW);
        const slotY = round1(cyTop);
        const slotW = round1(cellW);
        const slotH = round1(cellH);
        const hoverNumSize = round1(numSize + 2.2);
        const hoverChildren = [
            { rect: [slotX, slotY, slotW, slotH], fill: "#00000000" }
        ];
        let hoverLift = 0;

        if (item.leaveType) {
            // 已请假黑胶囊：单一凸圆角药丸上下各外扩 2.4px（全抗锯齿零锯齿零接缝，严格无泛光）
            const lr = leaveRunByIso[item.iso] || { x0: slotX + 4.5, x1: slotX + slotW - 4.5 };
            const bw = round1(Math.min(slotW - 6, lr.x1 - lr.x0));
            const bx = round1(Math.max(lr.x0, Math.min(cx - bw / 2, lr.x1 - bw)));
            const bulge = cellH >= 38 ? 2.4 : 1.8;
            hoverChildren.push({
                rect: [bx, round1(cyTop + pillPadY - bulge), bw, round1(pillH + bulge * 2)],
                r: round1(pillRad + bulge),
                fill: COLOR_LEAVE_BG
            });
            hoverChildren.push({
                text: String(item.day),
                at: [cx, round1(textY - 0.5)],
                size: hoverNumSize,
                weight: 800,
                align: "center",
                fill: COLOR_LEAVE_INK
            });
            if (isHalfLeave) {
                hoverChildren.push({
                    text: item.leavePart === "am" ? "上" : "下",
                    at: [cx, round1(cyTop + cellH * 0.81)],
                    size: 8.5,
                    weight: 800,
                    align: "center",
                    fill: item.leaveType === "comp" ? COLOR_COMP_DOT : COLOR_ANNUAL_DOT
                });
            } else if (hasDotUnder) {
                hoverChildren.push({
                    circle: [cx, round1(cyTop + cellH - pillPadY - 4.2), 2.5],
                    fill: item.leaveType === "comp" ? COLOR_COMP_DOT : COLOR_ANNUAL_DOT
                });
            }
        } else if (item.effectiveOff) {
            const rb = runBoundsByIso[item.iso] || { x0: slotX + 2, x1: slotX + slotW - 2, padY: restPadY, rad: restRad };
            const topE = round1(cyTop + rb.padY);
            const botE = round1(cyTop + cellH - rb.padY);
            if (item.inHighlight) {
                // 实色连休管道：单一凸圆角药丸无缝融合外扩（全抗锯齿零锯齿零接缝，无泛光）
                const bTop = fusedAboveByIso[item.iso] ? 0 : (cellH >= 38 ? 2.6 : 2.0);
                const bBot = fusedBelowByIso[item.iso] ? 0 : (cellH >= 38 ? 2.6 : 2.0);
                const bw = round1(Math.min(slotW - 4, rb.x1 - rb.x0));
                const bx = round1(Math.max(rb.x0, Math.min(cx - bw / 2, rb.x1 - bw)));
                hoverChildren.push({
                    rect: [bx, round1(topE - bTop), bw, round1((botE - topE) + bTop + bBot)],
                    r: round1(rb.rad + 2),
                    fill: accent.solid
                });
                hoverChildren.push({
                    text: String(item.day),
                    at: [cx, round1(textY - 0.5)],
                    size: hoverNumSize,
                    weight: 800,
                    align: "center",
                    fill: accent.ink
                });
                if (hasSub) {
                    hoverChildren.push({
                        text: subLabel,
                        at: [cx, round1(cyTop + cellH * 0.83)],
                        size: isLunarSub ? round1(subSize - 0.5) : subSize,
                        weight: isLunarSub ? 500 : 700,
                        align: "center",
                        fill: accent.sub
                    });
                }
            } else {
                // 半透明普通假日管道：独立严格凸二次拱弧（每个拱弧单独成凸节点，全抗锯齿零锯齿、严格同色无泛光）
                const pipeOp = bgDimByIso[item.iso] ? 0.42 : 1;
                const maxSpanL = Math.max(8, cx - (rb.x0 + rb.rad * 0.45));
                const maxSpanR = Math.max(8, (rb.x1 - rb.rad * 0.45) - cx);
                const span = round1(Math.min(cellW * 0.44, maxSpanL, maxSpanR));
                const bulge = cellH >= 38 ? 2.8 : 2.1;
                if (!fusedAboveByIso[item.iso] && span >= 8) {
                    const topArch = { path: convexArchPath(cx, topE, span, -1, bulge), fill: accent.soft };
                    if (pipeOp < 1) topArch.opacity = pipeOp;
                    hoverChildren.push(topArch);
                }
                if (!fusedBelowByIso[item.iso] && span >= 8) {
                    const botArch = { path: convexArchPath(cx, botE, span, 1, bulge), fill: accent.soft };
                    if (pipeOp < 1) botArch.opacity = pipeOp;
                    hoverChildren.push(botArch);
                }
            }
        } else {
            // 工作日：文字本身柔和泛光（贴字双层字形光晕，彻底无圆形底圈）+ 数字微微放大与轻盈上浮
            hoverLift = cellH >= 38 ? 2.0 : 1.5;
            hoverChildren.push({
                rect: [round1(cx - 15), round1(cyTop + 3), 30, round1(cellH - 6)],
                fill: "$bg"
            });
            hoverChildren.push({
                text: String(item.day),
                at: [cx, round1(textY + 0.9)],
                size: round1(numSize + 4.4),
                weight: 800,
                align: "center",
                fill: accent.solid,
                opacity: 0.36
            });
            hoverChildren.push({
                text: String(item.day),
                at: [cx, round1(textY + 0.3)],
                size: hoverNumSize,
                weight: 800,
                align: "center",
                fill: "$text"
            });
            if (hasSub) {
                const hvSub = {
                    text: subLabel,
                    at: [cx, round1(cyTop + cellH * 0.83)],
                    size: isLunarSub ? round1(subSize - 0.5) : subSize,
                    weight: isLunarSub ? 500 : 700,
                    align: "center",
                    fill: monthTag ? COLOR_WARN : "$muted"
                };
                if (isLunarSub) hvSub.opacity = 0.78;
                hoverChildren.push(hvSub);
                if (isToday) {
                    hoverChildren.push({
                        circle: [round1(cx + 12.5), round1(cyTop + 9.5), 2.1],
                        fill: COLOR_TODAY_DOT
                    });
                }
            } else if (isToday) {
                hoverChildren.push({
                    circle: [cx, round1(cyTop + cellH * 0.80), 2.5],
                    fill: COLOR_TODAY_DOT
                });
            }
        }

        const hoverObj = hoverLift > 0 ? { opacity: 1, lift: hoverLift } : { opacity: 1 };
        if (essentialHint) hoverObj.hint = clampStr(essentialHint, 24);

        if (canSwipe) {
            // 拖拽笔刷胶囊：平时藏于 $bg 遮罩层之下完全不可见；左键横滑抬起瞬间由宿主提至最顶层随指针滑过静止日历！
            // 其余槽位始终被遮罩隐藏，日历数字 100% 原地静止，彻底消除“拖动重排日期”的误导！
            let brushFill = "#17171AD8";
            let brushStroke = accent.solid;
            let brushText = storage.halfDayMode ? "半天" : "休";
            let brushInk = accent.solid;
            if (item.isBaseOff) {
                if (item.isOvertime) {
                    brushFill = "#17171AB0";
                    brushStroke = "$muted";
                    brushText = "取消";
                    brushInk = "#FFFFFF";
                } else {
                    brushFill = "#241806D8";
                    brushStroke = COLOR_WARN;
                    brushText = "+1";
                    brushInk = COLOR_WARN;
                }
            } else if (item.leaveType) {
                brushFill = "#17171AB0";
                brushStroke = "$muted";
                brushText = "取消";
                brushInk = "#FFFFFF";
            }
            const bpPadY = cellH >= 38 ? 5.5 : 4;
            hitNodes.push({
                id: "s_" + item.iso,
                clip: [slotX, slotY, slotW, slotH],
                hit: { reorder: { click: "d_" + item.iso } },
                group: [
                    {
                        rect: [round1(slotX + 4.5), round1(cyTop + bpPadY), round1(slotW - 9), round1(cellH - bpPadY * 2)],
                        r: round1(pillRad),
                        fill: brushFill,
                        stroke: brushStroke,
                        width: 1.5
                    },
                    {
                        text: brushText,
                        at: [cx, round1(cyMid + 4)],
                        size: brushText.length >= 2 ? 10.5 : 12,
                        weight: 800,
                        align: "center",
                        fill: brushInk
                    }
                ]
            });
            hoverOverlayNodes.push({
                opacity: 0.005,
                hover: hoverObj,
                animate: { ms: 160, ease: "spring" },
                group: hoverChildren
            });
        } else {
            hitNodes.push({
                opacity: 0.005,
                hit: { action: "d_" + item.iso },
                hover: hoverObj,
                animate: { ms: 160, ease: "spring" },
                group: hoverChildren
            });
        }
    }

    let totalScrollRows = rows;
    if (scrollCalendar) {
        // 向下延伸渲染后续 4 个完整月（总计约 23~24 周，近半年连续上下滚轮自由浏览！）
        // 每月仅占 1 个点击区域（总 hits <= 11 + 49 + 4 = 64 严守宿主上限），点击即切换至该月排假
        const extStartDn = cells[cells.length - 1].dn + 1;
        const maxExtWeeks = showLunar ? 6 : 13;
        const extMonths = [];
        const extMonthMap = {};
        let totalRows = rows;

        const maxExtHitMonths = hasVisibleEdits ? 1 : 2;
        for (let ew = 0; ew < maxExtWeeks; ew++) {
            const rowIdx = rows + ew;
            const weekDays = [];
            let firstOfMonth = null;
            for (let c = 0; c < 7; c++) {
                const dn = extStartDn + ew * 7 + c;
                const civ = civilFromDays(dn);
                const iso = civ.y + "-" + pad2(civ.m) + "-" + pad2(civ.d);
                const st = getFinalDayState(iso, calCtx, storage, dn);
                if (civ.d === 1) firstOfMonth = { y: civ.y, m: civ.m };
                weekDays.push({
                    dn: dn, y: civ.y, m: civ.m, d: civ.d, iso: iso, col: c,
                    effectiveOff: st.effectiveOff,
                    leaveType: st.leaveType,
                    isOvertime: st.isOvertime,
                    holidayLabel: st.holidayLabel
                });
            }
            const dom = firstOfMonth || { y: weekDays[3].y, m: weekDays[3].m };
            const ym = dom.y + "-" + pad2(dom.m);
            if (!extMonthMap[ym]) {
                if (extMonths.length < maxExtHitMonths) {
                    extMonthMap[ym] = { ym: ym, y: dom.y, m: dom.m, startRow: rowIdx, endRow: rowIdx };
                    extMonths.push(extMonthMap[ym]);
                } else if (extMonths.length > 0) {
                    extMonths[extMonths.length - 1].endRow = rowIdx;
                }
            } else {
                extMonthMap[ym].endRow = rowIdx;
            }

            const cyTop = gridY + rowIdx * cellH;
            // 按行合并连续休假日色块（延伸月适当降低透明度以突出当前月）
            let runStart = -1;
            for (let c = 0; c <= 7; c++) {
                const isOff = c < 7 && weekDays[c].effectiveOff;
                if (isOff && runStart < 0) {
                    runStart = c;
                } else if (!isOff && runStart >= 0) {
                    const rx0 = round1(runStart * cellW + 2);
                    const rx1 = round1(c * cellW - 2);
                    bgNodes.push({
                        rect: [rx0, round1(cyTop + restPadY), round1(rx1 - rx0), round1(cellH - restPadY * 2)],
                        r: restRad,
                        fill: accent.soft,
                        opacity: 0.42
                    });
                    runStart = -1;
                }
            }
            // 按行合并已有请假黑胶囊
            let lStart = -1;
            for (let c = 0; c <= 7; c++) {
                const hasL = c < 7 && Boolean(weekDays[c].leaveType);
                if (hasL && lStart < 0) {
                    lStart = c;
                } else if (!hasL && lStart >= 0) {
                    const lx0 = round1(lStart * cellW + 4.5);
                    const lx1 = round1(c * cellW - 4.5);
                    pillNodes.push({
                        rect: [lx0, round1(cyTop + pillPadY), round1(lx1 - lx0), pillH],
                        r: pillRad,
                        fill: COLOR_LEAVE_BG
                    });
                    lStart = -1;
                }
            }
            // 日期数字 + 月首标记 + 节假日名称 + 加班块
            for (let c = 0; c < 7; c++) {
                const wd = weekDays[c];
                const cx = round1(c * cellW + cellW / 2);
                if (wd.isOvertime) {
                    overtimeNodes.push({
                        rect: [round1(c * cellW + 4), round1(cyTop + restPadY), round1(cellW - 8), round1(cellH - restPadY * 2)],
                        r: 11,
                        fill: COLOR_OT_BLOCK
                    });
                }
                const isFirst = wd.d === 1;
                const mTag = isFirst ? (wd.m === 1 ? (String(wd.y).slice(2) + "·1月") : (wd.m + "月")) : "";
                let sub = "";
                let isExtLunar = false;
                if (!wd.leaveType) {
                    if (mTag) sub = mTag;
                    else if (showHolidayName && wd.holidayLabel) sub = wd.holidayLabel;
                    else if (showLunar) { sub = getLunarLabelByDn(wd.dn); isExtLunar = Boolean(sub); }
                }
                const ty = round1(cyTop + cellH * (sub ? 0.54 : 0.64));
                const oddMonth = (wd.m % 2) !== (viewMonth % 2);
                const tNode = {
                    text: String(wd.d),
                    at: [cx, ty],
                    size: numSize,
                    weight: (wd.leaveType || isFirst) ? 800 : 600,
                    align: "center",
                    fill: wd.leaveType ? COLOR_LEAVE_INK : (isFirst ? accent.solid : "$text")
                };
                if (!wd.leaveType) tNode.opacity = isFirst ? 0.78 : (oddMonth ? 0.34 : 0.44);
                textNodes.push(tNode);

                if (sub) {
                    const extSub = {
                        text: sub,
                        at: [cx, round1(cyTop + cellH * 0.83)],
                        size: isExtLunar ? round1(subSize - 0.5) : subSize,
                        align: "center",
                        fill: mTag ? COLOR_WARN : "$muted"
                    };
                    if (!isExtLunar) extSub.weight = 700;
                    if (!mTag) extSub.opacity = isExtLunar ? 0.34 : 0.45;
                    textNodes.push(extSub);
                }
            }
            totalRows = rowIdx + 1;
        }

        // 每个延伸月 1 个整块点击区域，轻点即可切换至该月作为主视窗排假
        for (let i = 0; i < extMonths.length; i++) {
            const em = extMonths[i];
            const my0 = round1(gridY + em.startRow * cellH + 1);
            const mh = round1((em.endRow - em.startRow + 1) * cellH - 2);
            hitNodes.push({
                rect: [2, my0, 383, mh],
                r: 14,
                fill: "#00000000",
                hit: { action: "m_" + em.ym },
                hover: { fill: "#80808014", hint: em.y + " · " + pad2(em.m) }
            });
        }
        totalScrollRows = totalRows;
    }

    // 背景超大低透明度粗体月份水印（居中于日历区，换月辨识度拉满且不干扰前景数字）
    const monthWatermark = {
        translate: [193.5, round1(gridY + 100)],
        scale: 1.45,
        opacity: 0.13,
        group: [
            {
                text: pad2(viewMonth),
                at: [0, 34],
                size: 96,
                weight: 800,
                align: "center",
                fill: "$text"
            }
        ]
    };

    // 预埋下一页双向隐藏锚点：
    // - 往后翻（u）：从 y=+28 整体弹簧上移至 0
    // - 往回翻（d）：从 y=-28 整体弹簧下移至 0
    const curPageId = "cal-pg-" + (storage.pageDir === "d" ? "d" : "u") + "-" + pageSeq;
    const nextUpAnchor = {
        id: "cal-pg-u-" + (pageSeq + 1),
        translate: [0, 28],
        opacity: 0,
        animate: { ms: 260, ease: "spring" },
        group: [{ rect: [0, gridY, 1, 1], fill: "#00000000" }]
    };
    const nextDownAnchor = {
        id: "cal-pg-d-" + (pageSeq + 1),
        translate: [0, -28],
        opacity: 0,
        animate: { ms: 260, ease: "spring" },
        group: [{ rect: [0, gridY, 1, 1], fill: "#00000000" }]
    };

    if (scrollCalendar) {
        const totalScrollContent = round1(totalScrollRows * cellH + 8);
        nodes.push({
            id: "cal-stage",
            clip: [0, gridY, 387, 200],
            group: [
                {
                    id: curPageId,
                    translate: [0, 0],
                    animate: { ms: 260, ease: "spring" },
                    group: [
                        monthWatermark,
                        {
                            id: "cal-scroll-" + viewYear + "-" + pad2(viewMonth) + "-" + (storage.scrollSeq || 0),
                            clip: [0, gridY, 387, 200],
                            scroll: { axis: "y", content: totalScrollContent },
                            group: [
                                { id: pageTag + "layer-bg", group: bgNodes },
                                { id: pageTag + "layer-pill", group: pillNodes },
                                { id: pageTag + "layer-ot", group: overtimeNodes },
                                { id: pageTag + "layer-text", group: textNodes },
                                { id: pageTag + "layer-hit", group: hitNodes }
                            ]
                        }
                    ]
                },
                nextUpAnchor,
                nextDownAnchor
            ]
        });
    } else {
        // 横滑模式分层顺序：
        // 1. 底层 s_<iso> 拖拽笔刷槽（平时与非抬起槽均被 $bg 遮罩层完全隐藏；仅被按住拖拽的笔刷由宿主提至最顶层）
        // 2. 实体 $bg 遮罩层 + 裁切舞台（内含背景月份大数字 + 双向整页弹簧翻页）
        for (let i = 0; i < hitNodes.length; i++) {
            nodes.push(hitNodes[i]);
        }
        nodes.push({ id: "layer-mask", rect: [0, gridY, 387, 200], fill: "$bg" });
        nodes.push({
            id: "cal-stage",
            clip: [0, gridY, 387, 200],
            group: [
                {
                    id: curPageId,
                    translate: [0, 0],
                    animate: { ms: 260, ease: "spring" },
                    group: [
                        monthWatermark,
                        { id: pageTag + "layer-bg", group: bgNodes },
                        { id: pageTag + "layer-pill", group: pillNodes },
                        { id: pageTag + "layer-ot", group: overtimeNodes },
                        { id: pageTag + "layer-text", group: textNodes },
                        { id: pageTag + "layer-hover", group: hoverOverlayNodes }
                    ]
                },
                nextUpAnchor,
                nextDownAnchor
            ]
        });
    }

    // ------------------------------------------------------------------------
    // 区域 5：底部色块总结栏（彻底去除分割横线！G3 大圆角纯色块 + Kubai 图标，y: 310..360）
    // ------------------------------------------------------------------------
    const totalRem = roundHalf(storage.compDays + storage.annualDays);
    const isMonthLocked = Boolean(storage.lockedMonths[monthKey]);
    const hasFreshTip = storage.lastTip && storage.lastTip.text
        && Number.isFinite(storage.lastTip.at) && (nowMs - storage.lastTip.at) < 45000;

    // 左侧底部柔和色块容器（去除底部次行提示字，单行居中排布 + 右侧滚轮开关）
    const leftSummaryW = hasVisibleEdits ? 240 : 284;
    const swW = 46;
    const swH = 26;
    const swX = leftSummaryW - swW - 10;
    const swY = 321;
    nodes.push({
        path: g3Path(0, 310, leftSummaryW, 48, 15, 15),
        fill: bestStreak ? accent.tint : "$card"
    });

    if (bestStreak) {
        nodes.push(kubaiIconNode("sparkles", 13, 324.5, 19, accent.solid, 2.0));
        const heroDays = fmtHalf(bestStreak.days);
        nodes.push({
            id: "footer-hero",
            text: heroDays + "天",
            at: [38, 341], size: 20, weight: 800, fill: "$text",
            roll: true
        });
        const badgeText = fmtHalf(bestStreak.leaveCount) + "→" + heroDays;
        const badgeX = heroDays.length >= 2 ? 92 : 78;
        const badgeW = badgeText.length >= 5 ? 56 : 48;
        nodes.push({
            path: g3Path(badgeX, 324, badgeW, 20, 9, 9),
            fill: accent.solid
        });
        nodes.push({
            text: badgeText,
            at: [round1(badgeX + badgeW / 2), 338], size: 11, weight: 800, align: "center", fill: accent.ink
        });
    } else {
        nodes.push(kubaiIconNode("calendar", 13, 324.5, 19, accent.solid, 2.0));
        nodes.push({
            id: "footer-hero",
            text: fmtHalf(totalRem) + "天",
            at: [38, 341], size: 20, weight: 800, fill: "$text",
            roll: true
        });
    }

    // 底部内嵌「滚轮翻看日历」快捷切换开关（纯圆胶囊 r=13 + 同心纯圆滑块 r=9.5）
    nodes.push({
        rect: [swX, swY, swW, swH],
        r: round1(swH / 2),
        fill: scrollCalendar ? accent.solid : "$bg",
        hit: { action: "toggle_scroll" },
        hover: {
            opacity: 0.88,
            hint: "滚轮翻看"
        }
    });
    nodes.push({
        id: "scroll-switch-knob",
        circle: [round1(swX + (scrollCalendar ? (swW - 13) : 13)), round1(swY + 13), 9.5],
        fill: scrollCalendar ? accent.ink : "$muted",
        animate: { ms: 200, ease: "spring" }
    });

    // 清空按钮（纯 Kubai rotate-ccw 图标 G3 色块，零文字！）
    if (hasVisibleEdits) {
        nodes.push({
            path: g3Path(248, 310, 44, 48, 15, 15),
            fill: "$card",
            hit: { action: "clear_month" },
            hover: { fill: "$track" }
        });
        nodes.push(kubaiIconNode("rotateCcw", 261, 325, 18, "$muted", 2.1));
    }

    // 锁定确认大圆角 G3 色块按钮（Kubai lock / check 图标 + 极简 2 字）
    const lockBtnX = hasVisibleEdits ? 298 : 292;
    const lockBtnW = hasVisibleEdits ? 89 : 95;
    const lockBtnFill = bestStreak
        ? (isMonthLocked ? COLOR_LOCKED : COLOR_LEAVE_BG)
        : "$card";
    const lockBtnInk = bestStreak ? COLOR_LEAVE_INK : "$muted";
    const lockIconName = (bestStreak && isMonthLocked) ? "check" : "lock";
    const lockLabel = (bestStreak && isMonthLocked) ? "已锁" : "锁定";

    const lockNode = {
        path: g3Path(lockBtnX, 310, lockBtnW, 48, 15, 15),
        fill: lockBtnFill,
        hit: { action: "lock_plan" },
        hover: { opacity: 0.9 }
    };
    if (justLocked && bestStreak) {
        lockNode.id = "lock-confetti-" + storage.confettiSeq;
        lockNode.burst = "confetti";
    }
    nodes.push(lockNode);
    nodes.push(kubaiIconNode(lockIconName, lockBtnX + 16, 326, 16, lockBtnInk, 2.2));
    nodes.push({
        text: lockLabel,
        at: [round1(lockBtnX + 38), 339.5], size: 13.5, weight: 700, fill: lockBtnInk
    });

    return { height: 360, nodes: nodes, bestStreak: bestStreak };
}

// ============================================================================
// 7. 常驻小画布（支持「岛上极简显示」：仅提示色 G3 日历图标 + 余假数字）
// ============================================================================

function buildMiniCalendarIconNodes(x, y, size, numText, accent) {
    const s = round1(size * 0.31);
    const k = round1(s * 0.22);
    const x2 = round1(x + size);
    const y2 = round1(y + size);
    const bodyPath =
        "M" + round1(x + s) + " " + round1(y) +
        " L" + round1(x2 - s) + " " + round1(y) +
        " C" + round1(x2 - k) + " " + round1(y) + " " + x2 + " " + round1(y + k) + " " + x2 + " " + round1(y + s) +
        " L" + x2 + " " + round1(y2 - s) +
        " C" + x2 + " " + round1(y2 - k) + " " + round1(x2 - k) + " " + y2 + " " + round1(x2 - s) + " " + y2 +
        " L" + round1(x + s) + " " + y2 +
        " C" + round1(x + k) + " " + y2 + " " + round1(x) + " " + round1(y2 - k) + " " + round1(x) + " " + round1(y2 - s) +
        " L" + round1(x) + " " + round1(y + s) +
        " C" + round1(x) + " " + round1(y + k) + " " + round1(x + k) + " " + round1(y) + " " + round1(x + s) + " " + round1(y) +
        " Z";
    // 顶部头带与底壳共享完全相同的 G3 上半曲率，零像素溢出
    const headerPath =
        "M" + round1(x) + " " + round1(y + s) +
        " C" + round1(x) + " " + round1(y + k) + " " + round1(x + k) + " " + round1(y) + " " + round1(x + s) + " " + round1(y) +
        " L" + round1(x2 - s) + " " + round1(y) +
        " C" + round1(x2 - k) + " " + round1(y) + " " + x2 + " " + round1(y + k) + " " + x2 + " " + round1(y + s) +
        " Z";
    const numSize = numText.length >= 3 ? round1(size * 0.36) : (numText.length >= 2 ? round1(size * 0.46) : round1(size * 0.52));
    return [
        { path: bodyPath, fill: accent.solid },
        { path: headerPath, fill: accent.band },
        { circle: [round1(x + size * 0.32), round1(y + s * 0.52), 1.15], fill: accent.ink, opacity: 0.55 },
        { circle: [round1(x + size * 0.68), round1(y + s * 0.52), 1.15], fill: accent.ink, opacity: 0.55 },
        {
            text: numText,
            at: [round1(x + size / 2), round1(y + s + (size - s) * 0.74)],
            size: numSize,
            weight: 800,
            align: "center",
            fill: accent.ink
        }
    ];
}

function buildPinned(storage, settings, calCtx, todayIso, input) {
    const accent = resolveAccentTheme(settings);
    const pinnedMinimal = toBool(settings.pinned_minimal, false);
    const maxH = Number(input && input.pinned_canvas_max_height);
    const h = Number.isFinite(maxH) && maxH >= 22 ? Math.min(27, Math.floor(maxH)) : 22;
    const totalRem = roundHalf(storage.compDays + storage.annualDays);
    const remStr = fmtHalf(totalRem);

    const iconSize = h >= 26 ? 23 : 20;
    const iconY = round1((h - iconSize) / 2);

    let pinned;
    if (pinnedMinimal) {
        // 岛上极简显示：仅显示提示色日历 Icon + 余假数字
        const w = h;
        const iconX = round1((w - iconSize) / 2);
        pinned = {
            canvas: {
                width: w,
                height: h,
                nodes: buildMiniCalendarIconNodes(iconX, iconY, iconSize, remStr, accent)
            }
        };
    } else {
        const remindDays = toNonNegInt(settings.expiry_remind_days, 14, 90);
        const compExp = formatCompExpirySummary(storage.compBatches, settings, todayIso, remindDays);
        const annualExp = formatExpiryInfo(settings.annual_expiry, storage.annualDays, todayIso, remindDays);
        const nextStreak = findNextPlannedStreak(todayIso, calCtx, storage);

        let labelText = "余 " + remStr + "天";
        let badgeNum = remStr;
        if (nextStreak) {
            const nsDays = fmtHalf(nextStreak.days);
            badgeNum = nsDays;
            const daysAway = nextStreak.startDn - toDayNum(todayIso);
            labelText = daysAway <= 0
                ? ("连休 " + nsDays + "天")
                : (formatSlashMD(nextStreak.start) + " 休" + nsDays + "天");
        } else if (compExp.urgent && !compExp.expired && compExp.soonestCount > 0) {
            labelText = "调休 " + compExp.daysLeft + "天到期";
        } else if (annualExp.urgent && !annualExp.expired && storage.annualDays > 0) {
            labelText = "年假 " + annualExp.daysLeft + "天到期";
        }

        const textY = round1(h / 2 + 4.5);
        const approxWidth = Math.min(156, Math.max(74, Math.round(iconSize + 14 + labelText.length * 9.0)));
        const nodes = buildMiniCalendarIconNodes(1, iconY, iconSize, badgeNum, accent);
        nodes.push({
            text: clampStr(labelText, 14),
            at: [iconSize + 7, textY],
            size: 12.5,
            weight: 700,
            fill: "$text"
        });
        pinned = {
            canvas: {
                width: approxWidth,
                height: h,
                fit_width: true,
                nodes: nodes
            }
        };
    }

    if (input && input.supports_pinned_primary === true) {
        pinned.primary = { view: "detail" };
    }
    if (input && input.supports_pinned_side_canvas === true) {
        const sideIconSize = h >= 26 ? 23 : 20;
        const sideX = round1((32 - sideIconSize) / 2);
        const sideY = round1((h - sideIconSize) / 2);
        pinned.side_canvas = {
            width: 32,
            height: h,
            nodes: buildMiniCalendarIconNodes(sideX, sideY, sideIconSize, remStr, accent)
        };
    }
    return pinned;
}

// ============================================================================
// 8. 临期提醒 (notice) 与原生历法标注 (calendar.marker)
// ============================================================================

function buildExpiryNotice(storage, settings, todayIso, input) {
    const remindDays = toNonNegInt(settings.expiry_remind_days, 14, 90);
    if (remindDays <= 0) return undefined;

    const soonestComp = getSoonestCompBatch(storage.compBatches, todayIso);
    const checks = [];
    if (soonestComp && soonestComp.n > 0) {
        checks.push({ key: "comp", name: "调休假", count: soonestComp.n, expiry: soonestComp.exp });
    }
    if (storage.annualDays > 0 && parseISO(settings.annual_expiry)) {
        checks.push({ key: "annual", name: "年假", count: storage.annualDays, expiry: settings.annual_expiry });
    }

    const milestones = [14, 7, 3, 1, 0];
    for (let i = 0; i < checks.length; i++) {
        const c = checks[i];
        const left = daysUntil(c.expiry, todayIso);
        if (left < 0 || left > remindDays) continue;

        let bucket = "near";
        for (let m = 0; m < milestones.length; m++) {
            if (left <= milestones[m]) bucket = "d" + milestones[m];
        }
        const noticeId = "exp-" + c.key + "-" + c.expiry + "-" + bucket;
        if (storage.remindedKeys[noticeId]) continue;

        storage.remindedKeys[noticeId] = todayIso;
        const notice = {
            id: noticeId,
            title: clampStr(c.name + "临近过期", 40),
            body: clampStr(
                "还有 " + fmtHalf(c.count) + " 天" + c.name + "将于 " + c.expiry +
                (left === 0 ? "（今天）到期。" : (" 到期（剩 " + left + " 天）。")),
                120
            ),
            icon: "calendar"
        };
        if (input && input.supports_notice_open_page === true) {
            notice.openPage = true;
        }
        return notice;
    }
    return undefined;
}

function buildCalendarMarker(storage, settings, calCtx, todayIso) {
    if (!toBool(settings.enable_calendar_marker, true)) return "";
    const st = getFinalDayState(todayIso, calCtx, storage);
    if (st.leaveType === "comp") return "请调休";
    if (st.leaveType === "annual") return "请年假";
    if (st.isOvertime) return "加班+1调休";
    if (st.holidayLabel) return st.holidayLabel;
    return "";
}

// ============================================================================
// 9. 渲染与交互入口 (refresh / action)
// ============================================================================

function render(input, storage, justLocked) {
    input = input || {};
    const settings = input.settings || {};
    const todayIso = resolveTodayISO(input);
    const nowMs = Number.isFinite(Number(input.now)) ? Number(input.now) : Date.now();
    const st = normalizeStorage(storage, settings, todayIso);
    const calCtx = buildCalendarContext(input, settings);

    const canvasRes = buildMainCanvas(st, settings, calCtx, todayIso, nowMs, Boolean(justLocked), input);
    const totalRem = roundHalf(st.compDays + st.annualDays);
    const statusLabel = canvasRes.bestStreak
        ? ("连休 " + fmtHalf(canvasRes.bestStreak.days) + " 天 · 余 " + fmtHalf(totalRem) + " 天")
        : ("余假 " + fmtHalf(totalRem) + " 天");

    const out = {
        status: {
            state: "running",
            label: clampStr(statusLabel, 40)
        },
        canvas: {
            height: canvasRes.height,
            nodes: canvasRes.nodes
        },
        pinned: buildPinned(st, settings, calCtx, todayIso, input),
        marker: buildCalendarMarker(st, settings, calCtx, todayIso),
        storage: st
    };

    const notice = buildExpiryNotice(st, settings, todayIso, input);
    if (notice) out.notice = notice;
    return out;
}

function refresh(input) {
    input = input || {};
    return render(input, input.storage || {}, false);
}

function action(input) {
    input = input || {};
    const settings = input.settings || {};
    const todayIso = resolveTodayISO(input);
    const nowMs = Number.isFinite(Number(input.now)) ? Number(input.now) : Date.now();
    const st = normalizeStorage(input.storage || {}, settings, todayIso);
    const calCtx = buildCalendarContext(input, settings);
    const actId = (input.action && (input.action.id || input.action.action))
        || (typeof input.action === "string" ? input.action : "");

    const monthKey = st.viewYear + "-" + pad2(st.viewMonth);
    const scrollCalendar = isScrollCalendarEnabled(st, settings);
    let justLocked = false;
    delete st.lastTip;

    if (actId === "prev_month") {
        if (st.viewMonth === 1) { st.viewYear--; st.viewMonth = 12; } else st.viewMonth--;
        st.pinToday = false;
        st.pageDir = "d";
        st.pageSeq = (st.pageSeq || 0) + 1;
    } else if (actId === "next_month") {
        if (st.viewMonth === 12) { st.viewYear++; st.viewMonth = 1; } else st.viewMonth++;
        st.pinToday = false;
        st.pageDir = "u";
        st.pageSeq = (st.pageSeq || 0) + 1;
    } else if (actId === "jump_today") {
        const prevYm = st.viewYear * 12 + st.viewMonth;
        const p = parseISO(todayIso);
        if (p) { st.viewYear = p.y; st.viewMonth = p.m; }
        const nextYm = st.viewYear * 12 + st.viewMonth;
        st.pinToday = true;
        st.pageDir = nextYm <= prevYm ? "d" : "u";
        st.scrollSeq = (st.scrollSeq || 0) + 1;
        st.pageSeq = (st.pageSeq || 0) + 1;
    } else if (actId === "toggle_scroll") {
        st.scrollOverride = !scrollCalendar;
        st.scrollSeq = (st.scrollSeq || 0) + 1;
        st.lastTip = { text: st.scrollOverride ? "已切滚轮翻看" : "已切横滑多选", at: nowMs };
    } else if (actId === "toggle_half_day") {
        st.halfDayMode = !st.halfDayMode;
        st.lastTip = { text: st.halfDayMode ? "半天模式" : "全天模式", at: nowMs };
    } else if (actId.indexOf("m_") === 0) {
        const parts = actId.slice(2).split("-");
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
            const prevYm = st.viewYear * 12 + st.viewMonth;
            st.viewYear = y;
            st.viewMonth = m;
            st.pinToday = false;
            st.pageDir = (y * 12 + m) < prevYm ? "d" : "u";
            st.pageSeq = (st.pageSeq || 0) + 1;
        }
    } else if (actId === "comp_dec") {
        const res = popLatestCompOne(st.compBatches);
        st.compBatches = res.batches;
        st.compDays = sumCompBatches(st.compBatches);
    } else if (actId === "comp_inc") {
        const newExp = computeNewCompExpiry(todayIso, settings);
        st.compBatches = addCompBatch(st.compBatches, newExp, 1);
        st.compDays = sumCompBatches(st.compBatches);
        st.lastTip = { text: "调休+1 · 至" + formatSlashMD(newExp), at: nowMs };
    } else if (actId === "annual_dec") {
        st.annualDays = Math.max(0, st.annualDays - 1);
    } else if (actId === "annual_inc") {
        st.annualDays = Math.min(99, st.annualDays + 1);
    } else if (actId === "cycle_deduct") {
        const cur = getEffectiveDeductMode(st, settings);
        st.manualBrush = cur === "auto" ? "comp" : (cur === "comp" ? "annual" : "auto");
    } else if (actId === "brush_comp") {
        st.manualBrush = getEffectiveDeductMode(st, settings) === "comp" ? "auto" : "comp";
    } else if (actId === "brush_annual") {
        st.manualBrush = getEffectiveDeductMode(st, settings) === "annual" ? "auto" : "annual";
    } else if (actId === "clear_month") {
        const tp = parseISO(todayIso);
        const pt = (scrollCalendar && st.pinToday && tp && st.viewYear === tp.y && st.viewMonth === tp.m) ? todayIso : null;
        const grid = buildMonthGrid(st.viewYear, st.viewMonth, scrollCalendar ? 7 : 0, scrollCalendar ? 2 : 0, pt);
        for (let i = 0; i < grid.cells.length; i++) {
            const iso = grid.cells[i].iso;
            if (st.leaves[iso]) {
                const info = parseLeaveEntry(st.leaves[iso]);
                const refund = info ? info.days : 1;
                if (info && info.type === "comp") {
                    const refundExp = info.exp || st.lastCompExpiry || computeNewCompExpiry(todayIso, settings);
                    st.compBatches = addCompBatch(st.compBatches, refundExp, refund);
                } else if (info && info.type === "annual") {
                    st.annualDays = Math.min(99, roundHalf(st.annualDays + refund));
                }
                delete st.leaves[iso];
            }
            if (st.overtime[iso]) {
                const otExp = typeof st.overtime[iso] === "string" ? st.overtime[iso] : null;
                const res = takeCompOne(st.compBatches, todayIso, otExp);
                st.compBatches = res.batches;
                delete st.overtime[iso];
            }
        }
        st.compDays = sumCompBatches(st.compBatches);
        delete st.lockedMonths[monthKey];
        st.lastTip = { text: "已清空并退回", at: nowMs };
    } else if (actId === "lock_plan") {
        const tp = parseISO(todayIso);
        const pt = (scrollCalendar && st.pinToday && tp && st.viewYear === tp.y && st.viewMonth === tp.m) ? todayIso : null;
        const grid = buildMonthGrid(st.viewYear, st.viewMonth, scrollCalendar ? 7 : 0, scrollCalendar ? 2 : 0, pt);
        const streaks = computeStreaksAround(grid.cells, calCtx, st);
        if (streaks.bestStreak) {
            st.lockedMonths[monthKey] = true;
            st.confettiSeq = (st.confettiSeq || 0) + 1;
            justLocked = true;
            st.lastTip = { text: "已锁 · 休" + fmtHalf(streaks.bestStreak.days) + "天", at: nowMs };
        } else {
            st.lastTip = { text: "请先选请假日", at: nowMs };
        }
    } else if (actId === "reorder") {
        const inter = input.action && input.action.interaction;
        const fromId = inter && typeof inter.from === "string" ? inter.from : "";
        const toId = inter && typeof inter.to === "string" ? inter.to : "";
        const fromIso = fromId.indexOf("s_") === 0 ? fromId.slice(2) : "";
        const toIso = toId.indexOf("s_") === 0 ? toId.slice(2) : "";
        const fromDn = toDayNum(fromIso);
        const toDn = toDayNum(toIso);
        if (Number.isFinite(fromDn) && Number.isFinite(toDn)) {
            const startDn = Math.min(fromDn, toDn);
            const endDn = Math.min(startDn + 41, Math.max(fromDn, toDn));
            const fromBase = calCtx.getBaseDayInfo(fromIso);
            delete st.lockedMonths[monthKey];

            if (fromBase.isBaseOff) {
                const cancelling = Boolean(st.overtime[fromIso]);
                let changed = 0;
                let latestExp = "";
                for (let dn = startDn; dn <= endDn; dn++) {
                    const iso = fromDayNum(dn);
                    const b = calCtx.getBaseDayInfo(iso, dn);
                    if (!b.isBaseOff) continue;
                    if (cancelling) {
                        if (st.overtime[iso]) {
                            const otExp = typeof st.overtime[iso] === "string" ? st.overtime[iso] : null;
                            delete st.overtime[iso];
                            const res = takeCompOne(st.compBatches, todayIso, otExp);
                            st.compBatches = res.batches;
                            changed++;
                        }
                    } else if (!st.overtime[iso]) {
                        const earnExp = computeNewCompExpiry(iso, settings);
                        st.overtime[iso] = earnExp;
                        st.compBatches = addCompBatch(st.compBatches, earnExp, 1);
                        latestExp = earnExp;
                        changed++;
                    }
                }
                st.compDays = sumCompBatches(st.compBatches);
                if (changed > 0) {
                    st.lastTip = {
                        text: cancelling
                            ? ("取消加班 " + changed + "天")
                            : ("加班+" + changed + (latestExp ? (" · " + formatSlashMD(latestExp)) : "")),
                        at: nowMs
                    };
                }
            } else {
                const cancelling = Boolean(st.leaves[fromIso]);
                const stepDays = st.halfDayMode ? 0.5 : 1;
                const stepPart = st.halfDayMode ? "am" : "full";
                let compCnt = 0;
                let annualCnt = 0;
                let shortfall = 0;
                for (let dn = startDn; dn <= endDn; dn++) {
                    const iso = fromDayNum(dn);
                    const b = calCtx.getBaseDayInfo(iso, dn);
                    if (b.isBaseOff) continue;
                    if (cancelling) {
                        if (st.leaves[iso]) {
                            const info = parseLeaveEntry(st.leaves[iso]);
                            const refund = info ? info.days : 1;
                            delete st.leaves[iso];
                            if (info && info.type === "comp") {
                                const refundExp = info.exp || st.lastCompExpiry || computeNewCompExpiry(todayIso, settings);
                                st.compBatches = addCompBatch(st.compBatches, refundExp, refund);
                                compCnt = roundHalf(compCnt + refund);
                            } else {
                                st.annualDays = Math.min(99, roundHalf(st.annualDays + refund));
                                annualCnt = roundHalf(annualCnt + refund);
                            }
                        }
                    } else if (!st.leaves[iso]) {
                        st.compDays = sumCompBatches(st.compBatches);
                        const wallet = allocateLeaveWallet(st, settings, todayIso, stepDays);
                        if (!wallet) {
                            shortfall++;
                            continue;
                        }
                        if (wallet === "comp") {
                            const res = takeCompAmount(st.compBatches, todayIso, stepDays, null);
                            st.compBatches = res.batches;
                            st.leaves[iso] = stepPart === "full"
                                ? { t: "comp", exp: res.exp }
                                : { t: "comp", exp: res.exp, p: stepPart };
                            compCnt = roundHalf(compCnt + stepDays);
                        } else {
                            st.annualDays = Math.max(0, roundHalf(st.annualDays - stepDays));
                            st.leaves[iso] = stepPart === "full"
                                ? { t: "annual" }
                                : { t: "annual", p: stepPart };
                            annualCnt = roundHalf(annualCnt + stepDays);
                        }
                    }
                }
                st.compDays = sumCompBatches(st.compBatches);
                const totalChanged = roundHalf(compCnt + annualCnt);
                if (cancelling && totalChanged > 0) {
                    st.lastTip = { text: "取消 " + fmtHalf(totalChanged) + "天假", at: nowMs };
                } else if (!cancelling && totalChanged > 0) {
                    const segs = [];
                    if (compCnt) segs.push("调" + fmtHalf(compCnt));
                    if (annualCnt) segs.push("年" + fmtHalf(annualCnt));
                    st.lastTip = {
                        text: (shortfall > 0 ? "余假不足 · 请" : "连请 ") + fmtHalf(totalChanged) + "天 · " + segs.join("+"),
                        at: nowMs
                    };
                } else if (!cancelling && shortfall > 0) {
                    st.lastTip = { text: "余假不足", at: nowMs };
                }
            }
        }
    } else if (actId.indexOf("d_") === 0) {
        const iso = actId.slice(2);
        if (parseISO(iso)) {
            const base = calCtx.getBaseDayInfo(iso);
            delete st.lockedMonths[monthKey];
            if (base.isBaseOff) {
                if (st.overtime[iso]) {
                    const otExp = typeof st.overtime[iso] === "string" ? st.overtime[iso] : null;
                    delete st.overtime[iso];
                    const res = takeCompOne(st.compBatches, todayIso, otExp);
                    st.compBatches = res.batches;
                    st.compDays = sumCompBatches(st.compBatches);
                    st.lastTip = { text: formatSlashMD(iso) + " 调休-1", at: nowMs };
                } else {
                    const earnExp = computeNewCompExpiry(iso, settings);
                    st.overtime[iso] = earnExp;
                    st.compBatches = addCompBatch(st.compBatches, earnExp, 1);
                    st.compDays = sumCompBatches(st.compBatches);
                    st.lastTip = { text: "加班+1 · " + formatSlashMD(earnExp), at: nowMs };
                }
            } else if (st.halfDayMode) {
                // 半天模式：第 1 次上午(0.5) → 第 2 次下午(0.5) → 第 3 次取消退回
                const curInfo = st.leaves[iso] ? parseLeaveEntry(st.leaves[iso]) : null;
                if (!curInfo) {
                    const wallet = allocateLeaveWallet(st, settings, todayIso, 0.5);
                    if (!wallet) {
                        st.lastTip = { text: "余假不足", at: nowMs };
                    } else if (wallet === "comp") {
                        const res = takeCompAmount(st.compBatches, todayIso, 0.5, null);
                        st.compBatches = res.batches;
                        st.compDays = sumCompBatches(st.compBatches);
                        st.leaves[iso] = { t: "comp", exp: res.exp, p: "am" };
                        st.lastTip = { text: "上午半天 · 调休-0.5", at: nowMs };
                    } else {
                        st.annualDays = Math.max(0, roundHalf(st.annualDays - 0.5));
                        st.leaves[iso] = { t: "annual", p: "am" };
                        st.lastTip = { text: "上午半天 · 年假-0.5", at: nowMs };
                    }
                } else if (curInfo.part === "full") {
                    // 整天转上午半天，退回 0.5 天
                    if (curInfo.type === "comp") {
                        const refundExp = curInfo.exp || st.lastCompExpiry || computeNewCompExpiry(todayIso, settings);
                        st.compBatches = addCompBatch(st.compBatches, refundExp, 0.5);
                        st.compDays = sumCompBatches(st.compBatches);
                        st.leaves[iso] = { t: "comp", exp: curInfo.exp, p: "am" };
                    } else {
                        st.annualDays = Math.min(99, roundHalf(st.annualDays + 0.5));
                        st.leaves[iso] = { t: "annual", p: "am" };
                    }
                    st.lastTip = { text: "改上午半天 · 退0.5", at: nowMs };
                } else if (curInfo.part === "am") {
                    // 上午 → 下午（同笔 0.5 天，无需额外扣减）
                    st.leaves[iso] = curInfo.type === "comp"
                        ? { t: "comp", exp: curInfo.exp, p: "pm" }
                        : { t: "annual", p: "pm" };
                    st.lastTip = { text: "改下午半天", at: nowMs };
                } else {
                    // 下午 → 取消并退回 0.5 天
                    delete st.leaves[iso];
                    if (curInfo.type === "comp") {
                        const refundExp = curInfo.exp || st.lastCompExpiry || computeNewCompExpiry(todayIso, settings);
                        st.compBatches = addCompBatch(st.compBatches, refundExp, 0.5);
                        st.compDays = sumCompBatches(st.compBatches);
                        st.lastTip = { text: "退调休 0.5天", at: nowMs };
                    } else {
                        st.annualDays = Math.min(99, roundHalf(st.annualDays + 0.5));
                        st.lastTip = { text: "退年假 0.5天", at: nowMs };
                    }
                }
            } else {
                if (st.leaves[iso]) {
                    const info = parseLeaveEntry(st.leaves[iso]);
                    const refund = info ? info.days : 1;
                    delete st.leaves[iso];
                    if (info && info.type === "comp") {
                        const refundExp = info.exp || st.lastCompExpiry || computeNewCompExpiry(todayIso, settings);
                        st.compBatches = addCompBatch(st.compBatches, refundExp, refund);
                        st.compDays = sumCompBatches(st.compBatches);
                        st.lastTip = { text: formatSlashMD(iso) + " 退调休", at: nowMs };
                    } else {
                        st.annualDays = Math.min(99, roundHalf(st.annualDays + refund));
                        st.lastTip = { text: formatSlashMD(iso) + " 退年假", at: nowMs };
                    }
                } else {
                    const wallet = allocateLeaveWallet(st, settings, todayIso, 1);
                    if (!wallet) {
                        st.lastTip = { text: "余假不足", at: nowMs };
                    } else if (wallet === "comp") {
                        const res = takeCompOne(st.compBatches, todayIso, null);
                        st.compBatches = res.batches;
                        st.compDays = sumCompBatches(st.compBatches);
                        st.leaves[iso] = { t: "comp", exp: res.exp };
                        st.lastTip = { text: "扣调休 · " + formatSlashMD(res.exp), at: nowMs };
                    } else {
                        st.annualDays = Math.max(0, roundHalf(st.annualDays - 1));
                        st.leaves[iso] = { t: "annual" };
                        st.lastTip = { text: "扣年假 1天", at: nowMs };
                    }
                }
            }
        }
    }

    return render(input, st, justLocked);
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        refresh: refresh,
        action: action,
        render: render,
        parseImportedSource: parseImportedSource,
        buildCalendarContext: buildCalendarContext,
        computeNewCompExpiry: computeNewCompExpiry,
        addDaysISO: addDaysISO,
        g3Path: g3Path
    };
}
