// 顶部菜单栏：岛仔插件与本机后台程序 DaozaiTopBar 之间的状态页、设置和开关。
// refresh / action 每次都会从头运行，需要跨调用保留的内容放在返回的 storage 中。
// 后台地址：http://127.0.0.1:48735/status；所有读写都经宿主授权的 loopback 接口。

const PLUGIN_LABEL = "顶部菜单栏";
const FEATURE_KEYS = ["show_menus", "show_clock", "show_date", "show_battery", "show_radio_status", "show_control_center"];
const FEATURE_DEFAULTS = {
  show_menus: true,
  show_clock: true,
  show_date: true,
  show_battery: true,
  show_radio_status: true,
  show_control_center: true
};
const STYLE_LABELS = {
  "default": "默认",
  "translucent": "半透明",
  "glass_dark": "毛玻璃 · 深",
  "glass_light": "毛玻璃 · 浅"
};
const BAR_STYLES = ["default", "translucent", "glass_dark", "glass_light"];
const AVATAR_SHAPES = ["circle", "rounded"];
const DEFAULT_NAME = "顶部菜单栏";
const DEFAULT_TARGET_DATE = "2027-01-01";
const DEFAULT_WALLPAPER_FOLDER = "C:\\Windows\\Web\\Wallpaper\\Windows";
const PINNED_ICON = "cloud";
const BRIDGE_URL = "https://github.com/Renly1994/xiaotang-daozai-plugins/tree/main/plugins/jerry.topbar/fixtures/bridge";
const NOTE_TEXT = "菜单栏由独立桥接程序 DaozaiTopBar 绘制，插件通过 http://127.0.0.1:48735 控制开关和应用设置。关闭会隐藏菜单栏并归还顶部空间。桥接源码、安装与启停方法见插件 README 的 fixtures/bridge。修改设置会自动应用，也可点“应用设置”。在插件设置里开启“在岛上常驻显示”后，收起岛仔可看到显示名称和当前状态。";
const ERROR_TEXT = {
  island_not_found: "没有找到岛仔窗口，请确认岛仔正在运行。",
  monitor_not_found: "无法识别岛仔所在显示器。",
  bar_failed: "菜单栏界面创建失败，请查看小工具日志。",
  helper_offline: "后台菜单栏程序未运行。请按插件 README 启动桥接程序（launch-topbar.vbs 或 start-topbar.cmd），或重新登录。",
  invalid_response: "后台程序返回了无法识别的数据。",
  invalid_action: "这个操作当前不可用。",
  invalid_feature: "菜单栏功能设置无效。",
  invalid_json: "后台程序的请求格式无效。",
  json_required: "后台程序的请求格式无效。",
  not_found: "后台程序没有这个接口。",
  internal_error: "后台程序内部出错。"
};

function clipText(value, max) {
  const text = String(value === null || value === undefined ? "" : value)
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join("") : text;
}

function toInt(value, fallback, min, max) {
  let number = Number(value);
  if (!Number.isFinite(number)) number = fallback;
  number = Math.round(number);
  if (number < min) number = min;
  if (number > max) number = max;
  return number;
}

function readSwitch(value, fallback) {
  if (value === true || value === "true" || value === "1" || value === 1) return true;
  if (value === false || value === "false" || value === "0" || value === 0) return false;
  return fallback;
}

function readNumber(value, fallback, min, max) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string" && value.trim() === "") return fallback;
  return toInt(value, fallback, min, max);
}

function currentMillis(now) {
  if (typeof now === "number" && Number.isFinite(now) && now > 0) return now;
  return Date.now();
}

function currentSeconds(now) {
  return Math.floor(currentMillis(now) / 1000);
}

function pad2(value) {
  return value < 10 ? ("0" + value) : String(value);
}

function isValidDate(value) {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function todayString(input) {
  const data = input && typeof input === "object" ? input : {};
  if (isValidDate(data.today)) return data.today;
  const ms = currentMillis(data.now);
  const tz = data.tz;
  if (tz && Number.isFinite(Number(tz.offset_minutes))) {
    const offset = Number(tz.offset_minutes) * 60000;
    const date = new Date(ms + offset);
    return date.getUTCFullYear() + "-" + pad2(date.getUTCMonth() + 1) + "-" + pad2(date.getUTCDate());
  }
  const date = new Date(ms);
  return date.getFullYear() + "-" + pad2(date.getMonth() + 1) + "-" + pad2(date.getDate());
}

function dateToUtc(value) {
  const parts = String(value).split("-");
  if (parts.length !== 3) return NaN;
  return Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function daysUntil(target, today) {
  if (!isValidDate(target) || !isValidDate(today)) return null;
  const targetMs = dateToUtc(target);
  const todayMs = dateToUtc(today);
  if (!Number.isFinite(targetMs) || !Number.isFinite(todayMs)) return null;
  return Math.round((targetMs - todayMs) / 86400000);
}

function countdownLabel(days) {
  if (days === 0) return "就是今天";
  if (days > 0) return "还有 " + days + " 天";
  return "已过 " + (-days) + " 天";
}

function normalizeQuickFolders(value) {
  if (typeof value !== "string") return "[]";
  const raw = value.trim();
  if (!raw) return "[]";
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? raw : "[]";
  } catch (error) {
    return "[]";
  }
}

function readConfig(settings) {
  const source = settings && typeof settings === "object" ? settings : {};
  const config = {};
  FEATURE_KEYS.forEach(function (key) {
    config[key] = readSwitch(source[key], FEATURE_DEFAULTS[key]);
  });
  config.display_name = clipText(source.display_name, 40) || DEFAULT_NAME;
  config.target_date = isValidDate(source.target_date) ? source.target_date : DEFAULT_TARGET_DATE;
  config.bar_style = BAR_STYLES.indexOf(source.bar_style) >= 0 ? source.bar_style : "default";
  config.bar_transparency = readNumber(source.bar_transparency, 30, 0, 100);
  config.bar_frost = readNumber(source.bar_frost, 0, 0, 100);
  config.avatar_shape = AVATAR_SHAPES.indexOf(source.avatar_shape) >= 0 ? source.avatar_shape : "circle";
  config.avatar_path = typeof source.avatar_path === "string" && source.avatar_path.trim()
    ? source.avatar_path.trim()
    : "默认";
  config.wallpaper_folder = typeof source.wallpaper_folder === "string" && source.wallpaper_folder.trim()
    ? source.wallpaper_folder.trim()
    : DEFAULT_WALLPAPER_FOLDER;
  config.quick_folders = normalizeQuickFolders(source.quick_folders);
  return config;
}

function normalizeStorage(storage) {
  const source = storage && typeof storage === "object" ? storage : {};
  return {
    lastEnabled: typeof source.lastEnabled === "boolean" ? source.lastEnabled : null,
    lastVisible: typeof source.lastVisible === "boolean" ? source.lastVisible : null,
    lastHeight: toInt(source.lastHeight, 0, 0, 100000),
    lastSuccessAt: toInt(source.lastSuccessAt, 0, 0, 9999999999)
  };
}

function remember(storage, info, nowSeconds) {
  const saved = normalizeStorage(storage);
  if (info) {
    saved.lastEnabled = info.enabled;
    saved.lastVisible = info.visible;
    saved.lastHeight = info.height;
    saved.lastSuccessAt = toInt(nowSeconds, 0, 0, 9999999999);
  }
  return saved;
}

function readSource(source) {
  if (!source || source.status !== "ready" || typeof source.text !== "string" || !source.text.trim()) {
    return { ok: false, kind: source && source.status ? String(source.status) : "unconfigured", data: null };
  }
  let data = null;
  try {
    data = JSON.parse(source.text);
  } catch (error) {
    return { ok: false, kind: "invalid_response", data: null };
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || data.ok === false) {
    return { ok: false, kind: "invalid_response", data: null };
  }
  return { ok: true, kind: "ready", data: data };
}

function emptyInfo() {
  const info = {
    enabled: false,
    visible: false,
    height: 0,
    islandFound: true,
    error: "",
    bar_style: "default",
    bar_transparency: 30,
    bar_frost: 0,
    avatar_shape: "circle"
  };
  FEATURE_KEYS.forEach(function (key) { info[key] = FEATURE_DEFAULTS[key]; });
  return info;
}

function normalizeInfo(data) {
  const info = emptyInfo();
  if (!data || typeof data !== "object") return info;
  info.enabled = data.enabled === true;
  info.visible = data.visible === true;
  info.height = toInt(data.height, 0, 0, 100000);
  info.islandFound = data.islandFound !== false;
  info.error = typeof data.error === "string" ? data.error : "";
  info.bar_style = typeof data.bar_style === "string" && STYLE_LABELS[data.bar_style] ? data.bar_style : "default";
  info.bar_transparency = readNumber(data.bar_transparency, 30, 0, 100);
  info.bar_frost = readNumber(data.bar_frost, 0, 0, 100);
  info.avatar_shape = AVATAR_SHAPES.indexOf(data.avatar_shape) >= 0 ? data.avatar_shape : "circle";
  FEATURE_KEYS.forEach(function (key) {
    info[key] = readSwitch(data[key], FEATURE_DEFAULTS[key]);
  });
  if (!info.error && !info.islandFound) info.error = "island_not_found";
  return info;
}

function errorMessage(code) {
  const key = String(code === null || code === undefined ? "" : code);
  return ERROR_TEXT[key] || ("后台程序报告错误：" + clipText(key, 80));
}

function featureCount(info) {
  let count = 0;
  FEATURE_KEYS.forEach(function (key) {
    if (info[key]) count++;
  });
  return count;
}

function settingsChanged(info, config) {
  for (let i = 0; i < FEATURE_KEYS.length; i++) {
    const key = FEATURE_KEYS[i];
    if (info[key] !== config[key]) return true;
  }
  if (info.bar_style !== config.bar_style) return true;
  if (info.bar_transparency !== config.bar_transparency) return true;
  if (info.bar_frost !== config.bar_frost) return true;
  if (info.avatar_shape !== config.avatar_shape) return true;
  return false;
}

function elapsedLabel(lastSuccessAt, nowSeconds) {
  const at = toInt(lastSuccessAt, 0, 0, 9999999999);
  if (at <= 0) return "";
  const diff = Math.max(0, toInt(nowSeconds, 0, 0, 9999999999) - at);
  if (diff < 60) return "刚刚";
  if (diff < 3600) return Math.floor(diff / 60) + " 分钟前";
  if (diff < 86400) return Math.floor(diff / 3600) + " 小时前";
  return Math.floor(diff / 86400) + " 天前";
}

function actionsFor(info) {
  const actions = [{ id: "toggle", label: info.enabled ? "关闭" : "开启" }];
  if (info.enabled) actions.push({ id: "apply", label: "应用设置" });
  return actions;
}

function bridgeItems() {
  return [{
    label: "安装桥接程序",
    detail: "查看桥接源码、启动和停止方法",
    open: BRIDGE_URL
  }];
}

function buildStatus(info, config, context) {
  const extra = context && typeof context === "object" ? context : {};
  const changed = info.enabled && settingsChanged(info, config);
  let state = info.enabled ? "running" : "idle";
  let summary = info.enabled
    ? (info.visible ? ("菜单栏已显示 · 高 " + info.height + " px") : "已开启 · 正在准备菜单栏")
    : "菜单栏已隐藏 · 顶部空间已归还";
  let alertText = "";

  if (info.error) {
    state = "error";
    summary = info.enabled ? "功能已开启，但当前无法显示菜单栏" : "后台菜单栏暂不可用";
    alertText = errorMessage(info.error);
  }
  if (extra.errorText) {
    state = extra.stateOverride || "error";
    alertText = clipText(extra.errorText, 120);
  } else if (extra.stateOverride) {
    state = extra.stateOverride;
  }
  if (!alertText && changed) {
    alertText = "设置已修改，会自动应用；如未立即变化，可点“应用设置”。";
  }

  const nowSec = toInt(extra.nowSec, currentSeconds(), 0, 9999999999);
  const metrics = [
    { label: "菜单栏高度", value: info.height > 0 ? (info.height + " px") : "—" },
    { label: "菜单栏效果", value: STYLE_LABELS[info.bar_style] || "默认" },
    { label: "窗口和桌面", value: info.visible ? "在菜单栏下方" : (info.enabled ? "等待显示" : "未启用") },
    { label: "显示功能", value: featureCount(info) + " 项已开启" }
  ];
  const targetDays = daysUntil(config.target_date, extra.today || todayString({ now: nowSec * 1000 }));
  if (targetDays !== null) {
    metrics.push({ label: "目标日期", value: config.target_date + " · " + countdownLabel(targetDays) });
  }

  const status = {
    state: state,
    label: clipText(config.display_name, 40) || PLUGIN_LABEL,
    summary: clipText(summary, 120),
    metrics: metrics,
    items: bridgeItems(),
    actions: actionsFor(info),
    note: NOTE_TEXT,
    observed_at: nowSec
  };
  if (alertText) status.alert = clipText(alertText, 120);
  return status;
}

function buildPinned(info, config, options) {
  const extra = options && typeof options === "object" ? options : {};
  let value = extra.value || "";
  if (!value) {
    if (!info) value = "未连接";
    else if (info.error) value = info.enabled ? "显示异常" : "暂不可用";
    else if (!info.enabled) value = "已关闭";
    else value = info.visible ? "已显示" : "准备中";
  }
  return {
    text: clipText(config.display_name, 12) || PLUGIN_LABEL,
    value: clipText(value, 24),
    icon: PINNED_ICON
  };
}

function sourceDownStatus(kind, config, storage, nowSeconds) {
  const unconfigured = kind === "unconfigured";
  const invalid = kind === "invalid_response";
  const state = unconfigured ? "idle" : (invalid ? "error" : "offline");
  const summary = unconfigured ? "尚未连接顶部菜单栏后台" : (invalid ? "后台返回了无法识别的数据" : "无法读取顶部菜单栏后台");
  const alertText = unconfigured
    ? "请先运行桥接程序 DaozaiTopBar，并在插件详情授权本机地址 http://127.0.0.1:48735/status。"
    : (invalid ? ERROR_TEXT.invalid_response : ERROR_TEXT.helper_offline);
  const metrics = [
    { label: "后台地址", value: "127.0.0.1:48735" }
  ];
  const elapsed = elapsedLabel(storage && storage.lastSuccessAt, nowSeconds);
  if (elapsed) metrics.push({ label: "上次成功", value: elapsed });
  return {
    state: state,
    label: clipText(config.display_name, 40) || PLUGIN_LABEL,
    summary: clipText(summary, 120),
    alert: clipText(alertText, 120),
    metrics: metrics,
    items: bridgeItems(),
    actions: [],
    note: NOTE_TEXT,
    observed_at: nowSeconds
  };
}

function responseFor(info, config, context, storage, pinOptions) {
  return {
    status: buildStatus(info, config, context),
    pinned: buildPinned(info, config, pinOptions),
    storage: storage
  };
}

function enableRequest(config) {
  const request = { enabled: true };
  FEATURE_KEYS.forEach(function (key) {
    request[key] = config[key];
  });
  request.bar_style = config.bar_style;
  request.bar_transparency = config.bar_transparency;
  request.bar_frost = config.bar_frost;
  request.avatar_shape = config.avatar_shape;
  request.avatar_path = config.avatar_path;
  request.wallpaper_folder = config.wallpaper_folder;
  request.quick_folders = config.quick_folders;
  return request;
}

function refresh(input) {
  const data = input && typeof input === "object" ? input : {};
  const config = readConfig(data.settings);
  const old = normalizeStorage(data.storage);
  const nowSec = currentSeconds(data.now);
  const context = { nowSec: nowSec, today: todayString(data) };
  const source = readSource(data.source);
  if (!source.ok) {
    const pinValue = source.kind === "unconfigured"
      ? "未连接"
      : (source.kind === "invalid_response" ? "数据异常" : "后台离线");
    return {
      status: sourceDownStatus(source.kind, config, old, nowSec),
      pinned: buildPinned(null, config, { value: pinValue }),
      storage: old
    };
  }
  const info = normalizeInfo(source.data);
  const next = remember(old, info, nowSec);
  return responseFor(info, config, context, next);
}

function action(input) {
  const data = input && typeof input === "object" ? input : {};
  const config = readConfig(data.settings);
  const old = normalizeStorage(data.storage);
  const nowSec = currentSeconds(data.now);
  const context = { nowSec: nowSec, today: todayString(data) };
  const source = readSource(data.source);

  if (!source.ok) {
    const pinValue = source.kind === "unconfigured"
      ? "未连接"
      : (source.kind === "invalid_response" ? "数据异常" : "后台离线");
    return {
      status: sourceDownStatus(source.kind, config, old, nowSec),
      pinned: buildPinned(null, config, { value: pinValue }),
      storage: old
    };
  }

  const current = normalizeInfo(source.data);
  const call = data.action && typeof data.action === "object" ? data.action : {};

  if (call.lastWrite) {
    const result = call.lastWrite;
    let message = "";
    if (result && typeof result === "object") {
      if (result.error) {
        message = "开关未生效：" + clipText(result.error, 80);
      } else if (typeof result.status === "number" && result.body && typeof result.body === "object") {
        if (result.status >= 200 && result.status < 300 && result.body.ok !== false) {
          const info = normalizeInfo(result.body);
          return responseFor(info, config, context, remember(old, info, nowSec));
        }
        message = "后台程序拒绝了操作：" + (result.body.error ? errorMessage(result.body.error) : ("HTTP " + result.status));
      } else {
        message = "后台程序返回了无法识别的回执。";
      }
    } else {
      message = "后台程序没有返回结果。";
    }
    return responseFor(current, config, {
      nowSec: nowSec,
      today: context.today,
      errorText: message,
      stateOverride: "error"
    }, old);
  }

  if (call.id === "toggle") {
    return {
      request: {
        key: current.enabled ? "disable" : "enable",
        method: "POST",
        body: current.enabled ? { enabled: false } : enableRequest(config)
      },
      storage: old
    };
  }

  if (call.id === "apply") {
    if (!current.enabled) {
      return responseFor(current, config, {
        nowSec: nowSec,
        today: context.today,
        errorText: "功能尚未开启，请先点“开启”。",
        stateOverride: "idle"
      }, old);
    }
    return {
      request: {
        key: "enable",
        method: "POST",
        body: enableRequest(config)
      },
      storage: old
    };
  }

  return responseFor(current, config, {
    nowSec: nowSec,
    today: context.today,
    errorText: ERROR_TEXT.invalid_action,
    stateOverride: "error"
  }, old);
}
