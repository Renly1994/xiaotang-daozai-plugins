// 迈从 G98 V3 2.4G 电量 · 岛仔状态页插件
// 数据来自本机桥接服务（source.read: loopback）：mchose_bridge.py 读接收器 HID 后返回 JSON。
// refresh 每次从头执行，需要跨次保存的内容放 storage。

var BRIDGE_HINT = 'http://127.0.0.1:17359/status';
var START_HINT = 'python mchose_bridge.py';

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

function levelColor(pct) {
  if (pct === null) return '$dim';
  if (pct >= 60) return '#4CC38A';
  if (pct >= 25) return '#F5A524';
  return '#E5484D';
}

// 充电状态只认四种，页面与常驻位共用同一套措辞
function chargeInfo(dev) {
  var s = dev && dev.chargeState;
  if (s === 'charging') return { key: 'charging', text: '充电中', metric: '充电中', bolt: true };
  if (s === 'full') return { key: 'full', text: '已充满', metric: '已充满', bolt: false };
  if (s === 'no-charge') return { key: 'idle', text: '未充电', metric: '电池', bolt: false };
  return { key: 'unknown', text: '充电状态未知', metric: '未知', bolt: false };
}

// 桥接给的原因码 → 用户看得懂的短句
function offlineLabel(code, fallback) {
  if (code === 'no-answer') return '键盘休眠，暂无读数';
  if (code === 'not-connected') return '未检测到接收器';
  if (code === 'open-failed' || code === 'write-failed') return '接收器被占用';
  return fallback;
}

// 解析 bridge JSON：{dev, at, offline, broken}
// dev 为空表示桥接可达但没有读数；broken 表示回包结构不对
function parsePayload(source) {
  if (!source || source.status !== 'ready' || !source.text) return null;
  var data;
  try { data = JSON.parse(source.text); } catch (e) { return null; }
  if (!data || !Array.isArray(data.devices)) return null;
  var kb = null;
  for (var i = 0; i < data.devices.length; i++) {
    if (data.devices[i] && data.devices[i].kind === 'keyboard') { kb = data.devices[i]; break; }
  }
  if (!kb && data.devices.length) kb = data.devices[0];
  var offline = data.offline && data.offline.length ? data.offline[0] : null;
  // 只认桥接给的"最近一次真正读到数据"的时刻；缺失采样时间时按没有有效时间处理（走历史读数）
  var sampled = typeof data.sampled === 'number' && data.sampled > 0 ? data.sampled : 0;
  return {
    dev: kb,
    at: sampled * 1000,
    offline: offline,
    broken: !kb && !offline
  };
}

function shortName(dev) {
  var name = (dev && dev.name) || '迈从 G98 V3';
  return String(name).replace(/\s*2\.4G$/i, '').replace(/MCHOSE\s+/i, '迈从 ');
}

function ageText(at) {
  if (!at) return '';
  var mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 1) return '刚刚';
  if (mins < 60) return mins + ' 分钟前';
  var hours = Math.floor(mins / 60);
  if (hours < 24) return hours + ' 小时前';
  return Math.floor(hours / 24) + ' 天前';
}

function pageCanvas(dev, at, store, stale) {
  var live = !!dev;
  var pct = live && typeof dev.battery === 'number' ? clamp(dev.battery, 0, 100) : null;
  var hasReading = pct !== null;
  var info = chargeInfo(dev);
  var col = stale ? '$dim' : levelColor(pct);
  var subtitle = hasReading
    ? ('2.4G 无线 · ' + (stale ? '旧读数' : info.text))
    : (live ? '2.4G 无线 · 暂无读数' : '接收器未响应');

  var nodes = [
    { rect: [0, 0, 387, 104], r: 14, fill: '$card' },
    { rect: [22, 26, 7, 7], r: 3.5, fill: hasReading ? col : '$dim' },
    { text: live ? shortName(dev) : '迈从 G98 V3', at: [50, 36], size: 15, weight: 700, fill: '$text', max_width: 200 },
    { text: subtitle, at: [22, 62], size: 11, fill: '$muted', max_width: 210 }
  ];

  if (!hasReading) {
    // 休眠 / 拔掉 / 桥接未启动：显示上次读数，但明确标成旧值
    var old = store && typeof store.level === 'number' ? store.level : null;
    nodes.push({ text: old === null ? '—' : '上次 ' + old + '%',
      at: [365, 42], size: 17, weight: 700, fill: '$dim', align: 'right' });
    nodes.push({ text: old !== null ? ageText(store.at) : (live ? '' : START_HINT),
      at: [365, 62], size: 11, fill: '$dim', align: 'right' });
    nodes.push({ rect: [22, 78, 343, 10], r: 5, fill: '$track' });
    if (old !== null && old > 0) {
      nodes.push({ rect: [22, 78, 343 * old / 100, 10], r: 5, fill: '$dim', opacity: 0.35 });
    }
    return { height: 104, nodes: nodes };
  }

  // 读数有值但已过期：灰色历史值，不画闪电
  nodes.push({ text: String(pct) + '%', at: [365, 42], size: 22, weight: 800, fill: col, align: 'right' });
  nodes.push({ text: ageText(at), at: [365, 62], size: 11, fill: '$dim', align: 'right' });
  nodes.push({ rect: [22, 78, 343, 10], r: 5, fill: '$track' });
  if (pct > 0) {
    nodes.push({ rect: [22, 78, 343 * pct / 100, 10], r: 5, fill: col, opacity: stale ? 0.35 : 1 });
  }
  return { height: 104, nodes: nodes };
}

// 闪电只属于"正在充电"：已充满 / 未充电 / 未知都不画，避免两种含义混用
var BOLT_PATH = 'M25.6 7.2 L29 7.2 L27.4 10.4 L29.6 10.4 L24.6 14.8 L26 11.2 L23.6 11.2 Z';

function pinnedCanvas(pct, col, bolt, stale) {
  var nodes = [{ rect: [2, 7, 50, 8], r: 4, fill: '$track' }];
  if (pct !== null && pct > 0) {
    nodes.push({ rect: [2, 7, 50 * pct / 100, 8], r: 4, fill: col, opacity: stale ? 0.35 : 1 });
  }
  if (bolt) nodes.push({ path: BOLT_PATH, fill: '$text', id: 'bolt' });
  nodes.push({
    text: pct === null ? '—' : (stale ? '旧 ' + pct + '%' : pct + '%'),
    at: [104, 17], size: stale ? 11 : 13, weight: 700, align: 'right',
    fill: pct === null ? '$dim' : (stale ? '$dim' : col)
  });
  return { width: 104, height: 22, fit_width: true, nodes: nodes };
}

function refresh(input) {
  var source = input.source || {};
  var store = input.storage || {};
  var parsed = parsePayload(source);

  if (source.status === 'unconfigured') {
    return {
      status: { state: 'idle', label: '请授权桥接地址', summary: '插件详情 → 授权数据源，填写 ' + BRIDGE_HINT },
      canvas: {
        height: 104,
        nodes: [
          { rect: [0, 0, 387, 104], r: 14, fill: '$card' },
          { text: '还没有授权数据源', at: [22, 44], size: 15, weight: 700, fill: '$text' },
          { text: '插件详情 → 授权数据源 → 填写', at: [22, 68], size: 12, fill: '$muted' },
          { text: BRIDGE_HINT, at: [22, 88], size: 12, fill: '$accent' }
        ]
      },
      pinned: { canvas: pinnedCanvas(null, '$dim', false, false) },
      storage: store
    };
  }

  var dev = parsed && parsed.dev ? parsed.dev : null;
  if (!dev) {
    var lastLevel = typeof store.level === 'number' ? store.level : null;
    var label, summary;
    if (source.status === 'offline') {
      label = '桥接服务未启动';
      summary = '运行 ' + START_HINT + '（README 有完整步骤），再授权 ' + BRIDGE_HINT;
    } else if (!parsed || parsed.broken) {
      label = '桥接回包异常';
      summary = '检查 ' + BRIDGE_HINT + ' 是否返回 devices 数组';
    } else {
      label = offlineLabel(parsed.offline && parsed.offline.code, '暂无接收器数据');
      summary = (parsed.offline && parsed.offline.reason) || '接收器没有回包';
    }
    return {
      status: { state: 'offline', label: label, summary: summary },
      canvas: pageCanvas(null, 0, store),
      pinned: { canvas: pinnedCanvas(lastLevel, '$dim', false, true) },
      storage: store
    };
  }

  var info = chargeInfo(dev);
  var pct = typeof dev.battery === 'number' ? clamp(dev.battery, 0, 100) : null;
  // 读数是否过期：超过 30 秒没真正采到新数据就按历史值显示；
  // 没有采样时间、或采样时间晚于当前时间（系统时间被往回拨）同样按历史读数处理
  var ageMs = parsed.at ? Date.now() - parsed.at : 0;
  var stale = pct !== null && (!parsed.at || ageMs > 30000 || ageMs < -5000);
  var col = stale ? '$dim' : levelColor(pct);
  var nextStorage = {
    level: pct === null ? (typeof store.level === 'number' ? store.level : null) : pct,
    at: pct === null ? store.at : (parsed.at || Date.now())
  };
  var suffix = stale
    ? ' · 旧读数'
    : (info.key === 'charging' ? ' · 充电中' : (info.key === 'full' ? ' · 已充满' : ''));

  return {
    status: {
      state: pct !== null && pct < 20 && !stale ? 'error' : 'succeeded',
      label: (pct === null ? '键盘无读数' : '键盘 ' + pct + '%') + suffix,
      summary: shortName(dev) + ' · 2.4G 无线 · ' + (stale ? '旧读数 ' + ageText(parsed.at) : info.text),
      metrics: [
        { label: '电量', value: pct === null ? '未知' : pct + '%' },
        { label: '供电', value: stale ? '历史' : info.metric }
      ],
      alert: pct !== null && pct < 20 && !stale ? '电量偏低，记得充电' : undefined,
      observed_at: parsed.at ? Math.floor(parsed.at / 1000) : Math.floor(Date.now() / 1000)
    },
    canvas: pageCanvas(dev, parsed.at, nextStorage, stale),
    pinned: { canvas: pinnedCanvas(pct, col, info.bolt && !stale, stale) },
    storage: nextStorage
  };
}
