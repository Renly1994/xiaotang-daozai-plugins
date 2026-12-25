// 岛仔「豆包剪切板同步」插件
//
// 数据流：
//   refresh / action ──读──> input.source.text (GET http://127.0.0.1:18732/status)
//   action 点击按钮 ──返回──> { request: { key: "act", method: "POST", body: {...} } }
//   桥接接收并入队后回执，宿主再次调用 action(input)，此时 input.action.lastWrite 带回执。
//
// 设计要点：
// - 每个按钮使用互不相同的 action.id（dev_sw_0 / dev_rm_0 / top_0 …），避开宿主
//   「同一动作执行期间忽略重复点击」的队列去重规则。
// - 设备列表按刷新时的顺序编号，点击时按当前设备快照对应下标取设备 ID 下发。
// - 手动发送输入框通过 statusLayout.canvasFields 固定在画布坐标 [0,126,285,32]。

const MAX_DEVICES_SHOWN = 25;
const MAX_RECENT_SHOWN = 12;
const W = 387;
const LIST_TOP = 200;
const MAX_CANVAS_H = 356;
const LIST_VIEWPORT_MAX_H = MAX_CANVAS_H - LIST_TOP; // 纯画布模式最多 356px，列表区 156px
const DEVICE_ROW_H = 52;
const DEVICE_ROW_GAP = 6;

function cleanLine(s, max) {
  let out = "";
  const text = String(s == null ? "" : s);
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (code < 32 || code === 127) continue;
    out += ch;
    if (Array.from(out).length >= max) break;
  }
  return out.trim();
}

function parseSnapshot(input) {
  const src = input && input.source;
  if (!src || src.status !== "ready" || typeof src.text !== "string") return null;
  try {
    const data = JSON.parse(src.text);
    if (!data || typeof data !== "object") return null;
    return data;
  } catch {
    return null;
  }
}

function parseBoolSetting(val, defaultVal) {
  if (val === undefined || val === null || val === "") return defaultVal;
  if (typeof val === "boolean") return val;
  const s = String(val).trim().toLowerCase();
  if (s === "false" || s === "0" || s === "off" || s === "no") return false;
  if (s === "true" || s === "1" || s === "on" || s === "yes") return true;
  return defaultVal;
}

function unwrapSettings(settings) {
  const s = settings || {};
  return {
    showDeviceList: parseBoolSetting(s.show_devices, true),
    showRecent: parseBoolSetting(s.show_recent, true),
    noticeOnReceive: parseBoolSetting(s.notice_on_receive, false),
  };
}

function isRedundantLoggedOutText(text) {
  const t = cleanLine(text, 40);
  return !t || t.includes("未登录");
}

function buildStatus(snap, storage) {
  let state = "offline";
  let label = "桥接未连接";
  if (snap) {
    const lv = snap.level;
    state = lv === "running" ? "running"
      : lv === "paused" ? "paused"
      : lv === "error" ? "error"
      : lv === "attention" ? "error" : "idle";
    label = cleanLine(snap.label, 40) || "豆包剪切板同步";
  }
  if (storage && storage.bannerText) {
    state = storage.bannerState || state;
    label = cleanLine(storage.bannerText, 40);
  }

  const status = { state, label };
  if (snap && snap.alert) {
    if (snap.logged_in || !isRedundantLoggedOutText(snap.alert)) {
      status.alert = cleanLine(snap.alert, 120);
    }
  } else if (!snap) {
    status.alert = cleanLine("桥接未连接：请运行 bridge/install_autostart.cmd 启动服务，并在插件详情「授权数据源」中保存 http://127.0.0.1:18732/status。", 120);
  }
  return status;
}

function btnNode(rect, label, color, textColor, hitAction) {
  const [x, y, w, h] = rect;
  const groupNodes = [
    { rect, r: 7, fill: color },
    { text: label, at: [x + w / 2, y + h / 2 + 4], size: 12, align: "center", weight: 600, max_width: w - 6, lines: 1, color: textColor },
  ];
  const grp = { group: groupNodes };
  if (hitAction) grp.hit = { action: hitAction };
  return grp;
}

function switchNodes(x, y, w, h, on) {
  const r = h / 2;
  const knobR = h / 2 - 2.5;
  const cx = on ? (x + w - r) : (x + r);
  return [
    { rect: [x, y, w, h], r, fill: on ? "#3B7CFF" : "$track" },
    { circle: [cx, y + r, knobR], fill: on ? "#FFFFFF" : "#FFFFFFCC" },
  ];
}

function safeHint(text) {
  const s = cleanLine(text, 40);
  return s ? { hint: s } : null;
}

function switchCardNode(rect, label, on, hitAction, hint) {
  const [x, y, w, h] = rect;
  const swW = 34;
  const swH = 18;
  const swX = x + w - swW - 12;
  const swY = y + Math.round((h - swH) / 2);
  const grp = {
    group: [
      { rect, r: 9, fill: "$card" },
      { text: label, at: [x + 12, y + h / 2 + 4], size: 12, weight: 600, max_width: w - swW - 30, lines: 1, fill: "$text" },
      ...switchNodes(swX, swY, swW, swH, on),
    ],
  };
  if (hitAction) grp.hit = { action: hitAction };
  const hObj = safeHint(hint);
  if (hObj) grp.hover = hObj;
  return grp;
}

function tabBtnNode(rect, label, active, hitAction) {
  const [x, y, w, h] = rect;
  return {
    group: [
      { rect, r: 7, fill: active ? "#3B7CFF26" : "$card", stroke: active ? "#3B7CFF88" : "$track", width: 1 },
      { text: label, at: [x + w / 2, y + h / 2 + 4], size: 11, align: "center", weight: 600, max_width: w - 8, lines: 1, color: active ? "#6FA3FF" : "$muted" },
    ],
    hit: { action: hitAction },
  };
}

function buildDeviceRow(d, idx, y, confirmId) {
  const on = Number(d.sync_enabled) === 1;
  const current = d.current === true;
  const supportCopy = d.support_copy !== false;
  const name = cleanLine(d.name || "未命名设备", 20) || "未命名设备";
  const nodes = [];

  nodes.push({ rect: [0, y, W, DEVICE_ROW_H], r: 10, fill: "$card" });
  nodes.push({ rect: [12, y + 11, 30, 30], r: 8, fill: current ? "#3B7CFF33" : "#88888822" });
  nodes.push({ circle: [27, y + 26, 4.5], fill: current ? "#3B7CFF" : "$muted" });

  const badge = current ? "本机" : (supportCopy ? "互传" : "不支持");
  nodes.push({ text: name, at: [50, y + 22], size: 13, weight: 600, max_width: 204, lines: 1, fill: "$text" });
  nodes.push({ text: `${badge} · 尾号 ${String(d.id || "").slice(-4)}`, at: [50, y + 40], size: 10, max_width: 204, lines: 1, fill: "$muted" });

  if (!supportCopy && !current) {
    nodes.push({ text: "不可用", at: [283, y + 30], size: 10, align: "center", max_width: 48, lines: 1, fill: "$dim" });
  } else {
    nodes.push({
      group: [
        { rect: [258, y + 10, 50, 32], r: 10, fill: "#00000000" },
        ...switchNodes(264, y + 16, 38, 20, on),
      ],
      hit: { action: `dev_sw_${idx}` },
      hover: { hint: on ? "互传已开启，点击关闭" : "互传已关闭，点击开启" },
    });
  }

  if (!current) {
    const confirming = confirmId && confirmId === String(d.id || "");
    nodes.push(btnNode([316, y + 13, 58, 26], confirming ? "确认？" : "移除", confirming ? "#FF4D4F" : "#FF4D4F22", confirming ? "#FFFFFF" : "#FF7A7A", `dev_rm_${idx}`));
  } else {
    nodes.push({ text: "当前设备", at: [345, y + 30], size: 10, align: "center", max_width: 60, lines: 1, fill: "$dim" });
  }
  return nodes;
}

function stateDotColor(state) {
  if (state === "running") return "#3B7CFF";
  if (state === "succeeded") return "#3FB950";
  if (state === "paused") return "#F5A623";
  if (state === "error" || state === "offline") return "#FF4D4F";
  return "$muted";
}

function estimateTextWidth(text, size) {
  let units = 0;
  for (const ch of String(text || "")) {
    units += ch.codePointAt(0) > 255 ? 1.0 : 0.58;
  }
  return Math.ceil(units * size);
}

function resolveTip(snap, storage) {
  if (storage && storage.bannerText) {
    return {
      text: cleanLine(storage.bannerText, 30),
      state: storage.bannerState || "running",
      dismissible: true,
    };
  }
  if (!snap) {
    return {
      text: "桥接未连接，请启动服务并检查授权",
      state: "offline",
      dismissible: false,
    };
  }
  if (snap.alert) {
    if (!snap.logged_in && isRedundantLoggedOutText(snap.alert)) return null;
    return {
      text: cleanLine(snap.alert, 30),
      state: "error",
      dismissible: false,
    };
  }
  if (snap.level === "error" || snap.level === "attention") {
    if (!snap.logged_in && isRedundantLoggedOutText(snap.label)) return null;
    return {
      text: cleanLine(snap.label || "同步状态异常", 30),
      state: snap.level === "error" ? "error" : "paused",
      dismissible: false,
    };
  }
  return null;
}

function buildTipPill(tip, canvasH) {
  if (!tip || !tip.text) return null;
  const palette = tip.state === "error" || tip.state === "offline"
    ? { bg: "#2B1618F2", stroke: "#FF4D4F88", dot: "#FF4D4F", text: "#FFD6D6" }
    : tip.state === "paused"
      ? { bg: "#2A2112F2", stroke: "#F5A62388", dot: "#F5A623", text: "#FFE7BA" }
      : tip.state === "succeeded"
        ? { bg: "#13261BF2", stroke: "#3FB95088", dot: "#3FB950", text: "#D3F9D8" }
        : { bg: "#152132F2", stroke: "#3B7CFF88", dot: "#3B7CFF", text: "#DCEBFF" };
  const pillH = 26;
  const textW = estimateTextWidth(tip.text, 11);
  const pillW = Math.max(132, Math.min(W - 16, textW + 38));
  const px = Math.round((W - pillW) / 2);
  const py = Math.max(8, canvasH - pillH - 6);
  const grp = {
    id: "floating_tip",
    group: [
      { rect: [px, py, pillW, pillH], r: 13, fill: palette.bg, stroke: palette.stroke, width: 1, shadow: "md" },
      { circle: [px + 14, py + pillH / 2, 3.5], fill: palette.dot },
      { text: tip.text, at: [px + 24, py + 17], size: 11, weight: 600, max_width: pillW - 34, lines: 1, fill: palette.text },
    ],
  };
  if (tip.dismissible) {
    grp.hit = { action: "dismiss_tip" };
    grp.hover = { hint: "点击关闭提示" };
  }
  return grp;
}

function buildCanvas(snap, opts, storage) {
  const confirmId = storage && storage.confirmRemoveId;
  const statusObj = buildStatus(snap, storage);
  const nodes = [];
  let y = 0;

  const loggedIn = !!(snap && snap.logged_in);
  const inLogin = !!(snap && snap.login_in_progress);
  const syncOn = !!(snap && snap.local_sync);

  // ── 顶部概览卡 (y=0..72)：第一行设备名 + 登录/退出，第二行最新同步动态 + 今日计数 ──
  nodes.push({ rect: [0, y, W, 72], r: 12, fill: "$card" });
  const headerTip = cleanLine((snap && snap.alert) || statusObj.label || "豆包剪切板同步", 40) || "豆包剪切板同步";
  const cardDotState = !snap ? "offline"
    : !loggedIn ? "idle"
    : snap.level === "error" ? "error"
    : !syncOn || snap.device_sync_state !== 1 ? "paused"
    : "running";
  const latestActivity = snap
    ? (loggedIn
      ? cleanLine(snap.label || (syncOn ? "已连接 · 同步中" : "本地自动同步已暂停"), 26)
      : (snap.browser_found === false ? "未检测到 Edge / Chrome 浏览器" : "扫码登录后，与手机/电脑豆包输入法互传"))
    : "请先在插件详情「授权数据源」连接本机桥接服务";
  const cardTextNodes = [
    { rect: [0, y, 282, 72], r: 12, fill: "#00000000" },
    { circle: [18, y + 24, 4], fill: stateDotColor(cardDotState) },
    {
      text: loggedIn ? cleanLine(snap.device_name || "本机", 18) : "尚未关联豆包账号",
      at: [29, y + 29], size: 14, weight: 700, max_width: 246, lines: 1, fill: "$text",
    },
    {
      text: latestActivity,
      at: [loggedIn ? 29 : 14, y + 55],
      size: 11,
      max_width: loggedIn ? 246 : 356,
      lines: 1,
      fill: "$muted",
    },
  ];
  nodes.push({
    group: cardTextNodes,
    hover: { hint: headerTip },
  });

  if (inLogin) {
    nodes.push(btnNode([287, y + 13, 86, 26], "取消登录", "$track", "$text", "top_0"));
  } else if (!loggedIn) {
    nodes.push(btnNode([287, y + 13, 86, 26], "登录豆包", "#3B7CFF", "#FFFFFF", "top_0"));
  } else {
    nodes.push(btnNode([297, y + 13, 76, 26], "退出登录", "$track", "$text", "top_0"));
    nodes.push({
      text: `今日 ↑${snap.stats ? snap.stats.sent_today || 0 : 0} ↓${snap.stats ? snap.stats.recv_today || 0 : 0}`,
      at: [373, y + 55], size: 11, align: "right", max_width: 96, lines: 1, fill: "$dim",
    });
  }
  y += 80;

  // 控制开关行 (y=80..114)：两个并排 Switch 开关，分别控制本地自动同步与云端本机互传
  nodes.push(switchCardNode(
    [0, 80, 190, 34],
    "自动同步",
    syncOn,
    "top_1",
    syncOn ? "本地自动同步已开启，点击暂停" : "本地自动同步已暂停，点击开启"
  ));
  if (loggedIn) {
    const deviceOn = snap.device_sync_state === 1;
    nodes.push(switchCardNode(
      [197, 80, 190, 34],
      "本机互传",
      deviceOn,
      deviceOn ? "top_3" : "top_2",
      deviceOn ? "豆包云端本机互传已开启，点击关闭" : "豆包云端本机互传已关闭，点击开启"
    ));
  }

  // 手动发送区（固定 y=126..158 为 canvasFields 输入框，仅登录后显示）
  if (loggedIn) {
    nodes.push({ rect: [0, 126, 285, 32], r: 8, fill: "$card", stroke: "$track", width: 1 });
    nodes.push(btnNode([293, 126, 94, 32], "发送", "#3B7CFF", "#FFFFFF", "send_manual"));
    y = 166;
  } else {
    y = 132;
  }

  if (loggedIn && (opts.showDeviceList || opts.showRecent)) {
    const allDevices = Array.isArray(snap.devices) ? snap.devices : [];
    const list = opts.showDeviceList ? allDevices.slice(0, MAX_DEVICES_SHOWN) : [];
    const recent = opts.showRecent && Array.isArray(snap.recent) ? snap.recent.slice(0, MAX_RECENT_SHOWN) : [];
    const bothTabs = opts.showDeviceList && opts.showRecent;
    let activeTab = (storage && storage.activeTab === "recent") ? "recent" : "devices";
    if (!opts.showDeviceList) activeTab = "recent";
    if (!opts.showRecent) activeTab = "devices";

    const scrollNodes = [];
    let sy = 0;

    if (activeTab === "devices") {
      if (list.length === 0) {
        scrollNodes.push({ rect: [0, sy, W, 42], r: 10, fill: "$card" });
        scrollNodes.push({ text: "暂无设备列表，点右上角「刷新列表」获取", at: [14, sy + 26], size: 11, fill: "$muted", max_width: 360 });
        sy += 46;
      } else {
        for (let i = 0; i < list.length; i++) {
          scrollNodes.push(...buildDeviceRow(list[i], i, sy, confirmId));
          sy += DEVICE_ROW_H + (i < list.length - 1 ? DEVICE_ROW_GAP : 4);
        }
        if (allDevices.length > MAX_DEVICES_SHOWN) {
          scrollNodes.push({ text: `另有 ${allDevices.length - MAX_DEVICES_SHOWN} 台设备，可在手机豆包「超级互传」查看`, at: [0, sy + 12], size: 10, fill: "$dim", max_width: 380 });
          sy += 20;
        }
      }
    } else {
      if (recent.length === 0) {
        scrollNodes.push({ rect: [0, sy, W, 42], r: 10, fill: "$card" });
        scrollNodes.push({ text: "暂无最近收发记录", at: [14, sy + 26], size: 11, fill: "$muted", max_width: 360 });
        sy += 46;
      } else {
        for (let i = 0; i < recent.length; i++) {
          const r = recent[i];
          const labelText = cleanLine(r.label, 36);
          const detailText = cleanLine(r.detail || "", 40);
          const rightW = detailText
            ? Math.min(168, Math.max(60, estimateTextWidth(detailText, 10) + 12))
            : 0;
          const leftW = detailText ? Math.max(175, W - 24 - 10 - rightW) : (W - 24);
          const rowNodes = [
            { rect: [0, sy, W, 36], r: 8, fill: "$card" },
            { text: labelText, at: [12, sy + 22], size: 11, fill: "$text", max_width: leftW, lines: 1 },
          ];
          if (detailText) {
            rowNodes.push({ text: detailText, at: [375, sy + 22], size: 10, align: "right", fill: "$muted", max_width: rightW, lines: 1 });
          }
          const rowGrp = { group: rowNodes };
          const rowHover = safeHint(detailText ? `${detailText} · ${labelText}` : labelText);
          if (rowHover) rowGrp.hover = rowHover;
          scrollNodes.push(rowGrp);
          sy += 36 + (i < recent.length - 1 ? 5 : 4);
        }
      }
    }

    const contentH = Math.max(0, sy);
    const needScroll = contentH > LIST_VIEWPORT_MAX_H;

    if (bothTabs) {
      nodes.push(tabBtnNode([0, y, 124, 26], `已关联设备 (${allDevices.length})`, activeTab === "devices", "tab_devices"));
      nodes.push(tabBtnNode([130, y, 110, 26], `最近收发 (${recent.length})`, activeTab === "recent", "tab_recent"));
      if (needScroll) {
        nodes.push({ text: "↕ 滚动", at: [274, y + 17], size: 10, align: "center", fill: "$dim", max_width: 56, lines: 1 });
      }
      nodes.push(btnNode([307, y, 80, 26], "刷新列表", "$track", "$muted", "top_4"));
      y = LIST_TOP;
    } else if (opts.showDeviceList) {
      const headerTitle = needScroll
        ? `已关联设备（${allDevices.length} 台 · 滚轮滚动）`
        : `已关联设备（${allDevices.length} 台）`;
      nodes.push({ text: headerTitle, at: [0, y + 17], size: 12, weight: 600, fill: "$text", max_width: 298, lines: 1 });
      nodes.push(btnNode([307, y, 80, 26], "刷新列表", "$track", "$muted", "top_4"));
      y = LIST_TOP;
    } else {
      const headerTitle = needScroll
        ? `最近收发（${recent.length} 条 · 滚轮滚动）`
        : `最近收发（${recent.length} 条）`;
      nodes.push({ text: headerTitle, at: [0, y + 17], size: 12, weight: 600, fill: "$text", max_width: 298, lines: 1 });
      nodes.push(btnNode([307, y, 80, 26], "刷新列表", "$track", "$muted", "top_4"));
      y = LIST_TOP;
    }

    if (scrollNodes.length > 0) {
      const viewportH = Math.min(LIST_VIEWPORT_MAX_H, contentH);
      const scrollGroup = {
        id: activeTab === "devices" ? "devices_scroll" : "recent_scroll",
        group: scrollNodes,
        translate: [0, y],
        clip: [0, 0, W, viewportH],
      };
      if (needScroll) {
        scrollGroup.scroll = { axis: "y", content: contentH };
      }
      nodes.push(scrollGroup);
      y += viewportH;
    }
  }

  if (!loggedIn) {
    const lines = [
      "使用说明：",
      "1. 点右上角「登录豆包」，弹出独立 Edge/Chrome 窗口扫码登录。",
      "2. 手机「豆包输入法 → 超级互传」登录同一账号并开启互传。",
      "3. 登录后这里会显示已关联设备列表，可逐台开关同步与移除。",
    ];
    y = 138;
    for (const line of lines) {
      nodes.push({ text: line, at: [2, y + 14], size: 11, fill: line === "使用说明：" ? "$text" : "$muted", max_width: 382, lines: 1 });
      y += 22;
    }
  }

  const tip = resolveTip(snap, storage);
  if (tip && !loggedIn) {
    y += 34;
  }
  const canvasH = Math.max(40, Math.min(MAX_CANVAS_H, y));
  const tipNode = buildTipPill(tip, canvasH);
  if (tipNode) {
    nodes.push(tipNode);
  }

  return { height: canvasH, nodes };
}

function makeOutput(snap, opts, storage) {
  const safeStore = {};
  if (storage) {
    for (const k of ["bannerText", "bannerState", "bannerAt", "lastNoticeId", "lastNoticeReady", "confirmRemoveId", "confirmRemoveAt", "activeTab", "sendSeq"]) {
      if (storage[k] !== undefined) safeStore[k] = storage[k];
    }
  }
  if (!opts.showDeviceList && opts.showRecent) {
    safeStore.activeTab = "recent";
  } else if (opts.showDeviceList && !opts.showRecent) {
    safeStore.activeTab = "devices";
  }
  const out = {
    status: buildStatus(snap, safeStore),
    canvas: buildCanvas(snap, opts, safeStore),
    storage: safeStore,
  };
  // canvasFields 生效条件：status.fields 有 send_text、status.actions 有 send_manual
  // 宿主在 POST 回执 (Call::WriteResult) 时会丢弃首次调用的 form_reads，
  // 通过在发送成功回执后切换 field.label 触发宿主 update_form 清空输入框草稿。
  if (snap && snap.logged_in) {
    const fieldLabel = (Number(safeStore.sendSeq) || 0) % 2 === 1 ? "输入要发送的文字" : "手动发送文字";
    out.status.fields = [{ key: "send_text", label: fieldLabel, max: 200, value: "" }];
    out.status.actions = [{ id: "send_manual", label: "发送" }];
  }
  return out;
}

function action(input) {
  const opts = unwrapSettings(input && input.settings);
  const snap = parseSnapshot(input);
  const storage = Object.assign({}, (input && input.storage) || {});
  const act = input && input.action;
  const id = act ? String(act.id || "") : "";

  if (id === "dismiss_tip") {
    delete storage.bannerText;
    delete storage.bannerState;
    delete storage.bannerAt;
    return makeOutput(snap, opts, storage);
  }
  if (id === "tab_devices" || id === "tab_recent") {
    storage.activeTab = id === "tab_recent" ? "recent" : "devices";
    return makeOutput(snap, opts, storage);
  }

  if (act && act.lastWrite) {
    const lw = act.lastWrite;
    let text = "已执行";
    let st = "succeeded";
    let freshSnap = snap;
    if (lw && lw.body && typeof lw.body === "object") {
      const body = lw.body;
      if (body.snapshot && typeof body.snapshot === "object") freshSnap = body.snapshot;
      if (typeof body.message === "string") text = body.message;
      if (body.ok === false || (lw.status && lw.status >= 400)) st = "error";
    } else if (lw && lw.error) {
      text = `操作未完成：${lw.error}`;
      st = "error";
    }
    storage.bannerText = cleanLine(text, 40) || "已执行";
    storage.bannerState = st;
    storage.bannerAt = Date.now();
    if (id === "send_manual" && st !== "error") {
      storage.sendSeq = ((Number(storage.sendSeq) || 0) + 1) % 2;
    }
    return makeOutput(freshSnap, opts, storage);
  }

  if (id === "top_0") {
    if (!snap || !snap.logged_in) {
      if (snap && snap.login_in_progress) {
        return postAndShow("cancel_login", {}, snap, opts, storage, "正在取消登录…");
      }
      return postAndShow("login", {}, snap, opts, storage, "正在打开登录窗口…");
    }
    return postAndShow("logout", {}, snap, opts, storage, "正在退出登录…");
  }

  if (!snap) return makeOutput(snap, opts, storage);

  const devMatch = /^dev_(sw|rm)_(\d+)$/.exec(id);
  if (devMatch) {
    const kind = devMatch[1];
    const idx = Number(devMatch[2]);
    const devices = Array.isArray(snap.devices) ? snap.devices : [];
    const d = devices[idx];
    if (d) {
      const body = {
        action: kind === "sw" ? "toggle_device" : "remove_device",
        device_id: String(d.id || ""),
        device_name: String(d.name || ""),
      };
      if (kind === "rm") {
        const nowMs = Date.now();
        const pending = storage.confirmRemoveId === String(d.id || "") && storage.confirmRemoveAt && (nowMs - Number(storage.confirmRemoveAt) < 10000);
        if (!pending) {
          storage.confirmRemoveId = String(d.id || "");
          storage.confirmRemoveAt = nowMs;
          storage.bannerText = `再次点击「确认？」移除 ${cleanLine(d.name, 10)}`;
          storage.bannerState = "paused";
          storage.bannerAt = nowMs;
          return makeOutput(snap, opts, storage);
        }
        delete storage.confirmRemoveId;
        delete storage.confirmRemoveAt;
      }
      return postAndShow(body.action, body, snap, opts, storage,
        kind === "sw" ? `正在切换「${cleanLine(d.name, 12)}」…` : `正在移除「${cleanLine(d.name, 12)}」…`);
    }
    return makeOutput(snap, opts, storage);
  }

  if (id === "top_1") {
    const body = { action: snap.local_sync ? "pause_sync" : "start_sync" };
    return postAndShow(body.action, body, snap, opts, storage, snap.local_sync ? "正在暂停同步…" : "正在开启同步…");
  }
  if (id === "top_2" || id === "top_3") {
    const actName = id === "top_2" ? "device_on" : "device_off";
    return postAndShow(actName, { action: actName }, snap, opts, storage, id === "top_2" ? "正在开启本机互传…" : "正在关闭本机互传…");
  }
  if (id === "top_4") {
    return postAndShow("refresh", {}, snap, opts, storage, "正在刷新设备列表…");
  }
  if (id === "send_manual") {
    if (!snap.logged_in) {
      storage.bannerText = "请先登录豆包账号";
      storage.bannerState = "paused";
      storage.bannerAt = Date.now();
      return makeOutput(snap, opts, storage);
    }
    const form = (act && act.form) || {};
    // 注意：只读取 send_text，宿主据此在本次 POST 提交后清空该输入框草稿
    const text = typeof form.send_text === "string" ? form.send_text.trim() : "";
    if (!text) {
      storage.bannerText = "请先输入要发送的文字";
      storage.bannerState = "paused";
      storage.bannerAt = Date.now();
      return makeOutput(snap, opts, storage);
    }
    const out = postAndShow("send_text", { action: "send_text", text }, snap, opts, storage, "正在发送文字…");
    return out;
  }

  return makeOutput(snap, opts, storage);
}

function postAndShow(actionName, extraBody, snap, opts, storage, banner) {
  const body = Object.assign({ action: actionName }, extraBody || {});
  // 避免 action 字段被覆盖（device_id 等附加字段里不含 action 键）
  body.action = actionName;
  storage.bannerText = banner;
  storage.bannerState = "running";
  storage.bannerAt = Date.now();
  const out = makeOutput(snap, opts, storage);
  out.request = { key: "act", method: "POST", body };
  return out;
}

function refresh(input) {
  const opts = unwrapSettings(input && input.settings);
  const snap = parseSnapshot(input);
  const storage = Object.assign({}, (input && input.storage) || {});
  const nowMs = Date.now();
  if (storage.confirmRemoveId && (!storage.confirmRemoveAt || nowMs - Number(storage.confirmRemoveAt) > 10000)) {
    delete storage.confirmRemoveId;
    delete storage.confirmRemoveAt;
  }
  const bannerTtl = storage.confirmRemoveId ? 10000 : (storage.bannerState === "running" ? 4000 : 4500);
  if (storage.bannerText && (!storage.bannerAt || nowMs - Number(storage.bannerAt) > bannerTtl)) {
    delete storage.bannerText;
    delete storage.bannerState;
    delete storage.bannerAt;
  }
  const out = makeOutput(snap, opts, storage);

  if (snap && snap.logged_in) {
    const lr = snap.last_recv && typeof snap.last_recv === "object" ? snap.last_recv : null;
    const fallbackRecv = (!lr && Array.isArray(snap.recent))
      ? snap.recent.find(r => r && typeof r.label === "string" && r.label.includes("↓"))
      : null;
    const recvId = lr && lr.id
      ? String(lr.id)
      : (fallbackRecv ? `legacy-${Math.abs(hashStr(fallbackRecv.label))}` : "");

    if (!storage.lastNoticeReady) {
      out.storage.lastNoticeReady = true;
      if (recvId) out.storage.lastNoticeId = recvId;
    } else if (recvId && storage.lastNoticeId !== recvId) {
      out.storage.lastNoticeId = recvId;
      if (opts.noticeOnReceive) {
        const srcName = cleanLine((lr && lr.source) || (fallbackRecv && fallbackRecv.detail) || "远端设备", 24);
        const bodyText = cleanLine((lr && lr.preview) || (fallbackRecv && fallbackRecv.label) || "已写入本机剪贴板", 120);
        out.notice = {
          id: `recv-${cleanLine(recvId, 64)}`,
          title: cleanLine(`收到来自 ${srcName} 的剪贴板`, 40),
          body: bodyText,
          openPage: true,
        };
      }
    }
  }
  return out;
}

function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
