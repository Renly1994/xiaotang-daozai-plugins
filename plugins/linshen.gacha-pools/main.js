'use strict';

/* 卡池速览 · 岛仔本地插件
 * 数据来自本机 http://127.0.0.1:8765/pools.json（见 service/ 目录）
 * 画布固定 387 宽：默认一个游戏图标 + 上下两块卡池；
 * 点图标展开四宫格选游戏，点其中一格切过去。
 */

var W = 387;
var H = 296;

var ICON_X = 2;
var ICON_Y = 2;
var ICON_W = 64;
var ICON_H = 64;

var RX = 72;
var RW = 313;
var ROW1_Y = 2;
var ROW2_Y = 150;
var ROW_H = 142;
var CELL_GAP = 10;
var CELL_W = Math.floor((RW - CELL_GAP) / 2);
var CELL1_X = RX;
var CELL2_X = RX + CELL_W + CELL_GAP;
var ROW_LABEL_H = 24;

var PICK_COLS = 2;
var PICK_ROWS = 2;
var PICK_CW = 180;
var PICK_CH = 110;
var PICK_GAP = 8;
var PICK_TOP = 58;

var GAMES = [
  { id: 'genshin',  label: '原神',   icon: 'images/genshin.png',  color: '#7FA8D9', accent: '#B9D3F0' },
  { id: 'starrail', label: '星铁',   icon: 'images/starrail.png', color: '#8E7BD9', accent: '#C7BCF0' },
  { id: 'zenless',  label: '绝区零', icon: 'images/zenless.png',  color: '#D9A441', accent: '#F0D9A8' },
  { id: 'endfield', label: '终末地', icon: 'images/endfield.png', color: '#4FA3A6', accent: '#A9D9DA' }
];

function n(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }

function fmtLeft(sec) {
  if (!sec || sec <= 0) return '已结束';
  var d = Math.floor(sec / 86400);
  if (d >= 1) return '剩 ' + d + ' 天';
  var h = Math.floor(sec / 3600);
  if (h >= 1) return '剩 ' + h + ' 小时';
  return '剩 ' + Math.max(1, Math.floor(sec / 60)) + ' 分';
}

function nowSec(input) {
  var v = input && input.now;
  if (typeof v === 'number' && v > 0) return Math.floor(v > 1e12 ? v / 1000 : v);
  return Math.floor(Date.now() / 1000);
}

// 卡池状态和剩余时间一律按刷新时刻现算，不采信快照里的 left/state
function slotStart(slot) { return n(slot && slot.start); }
function slotEnd(slot) { return n(slot && slot.end); }

function slotState(slot, now) {
  var st = slotStart(slot), en = slotEnd(slot);
  if (!st || !en) return 'none';
  if (now < st) return 'upcoming';
  if (now >= en) return 'closed';
  return 'open';
}

function fmtSlot(slot, now) {
  if (!slot) return '';
  var st = slotState(slot, now);
  if (st === 'upcoming') {
    var sec = slotStart(slot) - now;
    if (sec > 86400) return Math.floor(sec / 86400) + ' 天后开启';
    if (sec > 3600) return Math.floor(sec / 3600) + ' 小时后开启';
    return Math.max(1, Math.floor(sec / 60)) + ' 分钟后开启';
  }
  if (st === 'closed') return '已结束';
  return fmtLeft(slotEnd(slot) - now);
}

// 这一期走了多少（0~1）
function slotRatio(slot, now) {
  var st = slotStart(slot), en = slotEnd(slot);
  var span = en - st;
  if (span <= 0) return 0;
  var passed = now - st;
  if (passed < 0) return 0;
  if (passed > span) return 1;
  return passed / span;
}

function gameMeta(id) {
  for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i];
  return GAMES[0];
}

function pickGame(data, id) {
  var list = (data && data.games) || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

/* 默认态：左侧一个当前游戏的大图标，点一下展开选择面板 */
function drawGameIcon(meta) {
  var nodes = [];
  var x = ICON_X;
  var y = ICON_Y;
  if (meta.icon) {
    nodes.push({
      image: meta.icon,
      rect: [x, y, ICON_W, ICON_H],
      fit: 'cover',
      r: 14,
      hit: { action: 'picker' },
      hover: { lift: 2, hint: '换游戏' },
      animate: { ms: 180, ease: 'spring' }
    });
  } else {
    nodes.push({
      rect: [x, y, ICON_W, ICON_H],
      r: 14,
      fill: meta.color,
      hit: { action: 'picker' },
      hover: { lift: 2, hint: '换游戏' },
      animate: { ms: 180, ease: 'spring' }
    });
  }
  nodes.push({
    text: meta.label,
    at: [x + ICON_W / 2, y + ICON_H + 16],
    size: 11,
    align: 'center',
    color: '$text',
    max_width: ICON_W + 20,
    hit: { action: 'picker' }
  });
  return nodes;
}

/* 选择态：四宫格，点哪格切哪个 */
function drawPicker(sel) {
  var nodes = [];
  nodes.push({
    text: '选一个游戏',
    at: [Math.round(W / 2), 28],
    size: 12,
    align: 'center',
    color: '$muted',
    animate: { ms: 160, ease: 'spring' }
  });

  for (var i = 0; i < GAMES.length; i++) {
    var g = GAMES[i];
    var col = i % PICK_COLS;
    var row = Math.floor(i / PICK_COLS);
    var gx = PICK_GAP + col * (PICK_CW + PICK_GAP);
    var gy = PICK_TOP + row * (PICK_CH + PICK_GAP);
    var on = g.id === sel;
    var iconX = gx + (PICK_CW - 60) / 2;
    var iconY = gy + 12;

    nodes.push({
      rect: [gx, gy, PICK_CW, PICK_CH],
      r: 14,
      fill: '$card',
      opacity: on ? 1 : 0.55,
      stroke: on ? g.accent : null,
      width: on ? 2 : 0,
      animate: { ms: 220 + i * 40, ease: 'spring' }
    });

    if (g.icon) {
      nodes.push({
        image: g.icon,
        rect: [iconX, iconY, 60, 60],
        fit: 'cover',
        r: 12,
        opacity: on ? 1 : 0.85,
        hit: { action: 'pick_' + g.id },
        hover: { lift: 2, hint: g.label },
        animate: { ms: 220 + i * 40, ease: 'spring' }
      });
    } else {
      nodes.push({
        rect: [iconX, iconY, 60, 60],
        r: 12,
        fill: g.color,
        hit: { action: 'pick_' + g.id },
        animate: { ms: 220 + i * 40, ease: 'spring' }
      });
    }

    nodes.push({
      text: g.label,
      at: [gx + PICK_CW / 2, iconY + 60 + 18],
      size: 12,
      align: 'center',
      weight: on ? 700 : 400,
      color: on ? '$text' : '$muted',
      max_width: PICK_CW - 16,
      hit: { action: 'pick_' + g.id }
    });
  }
  return nodes;
}

function drawCell(x, y, w, h, tag, tagColor, slot, emptyText, now) {
  var nodes = [];
  var mains = (slot && slot.main) || [];
  var hasMain = mains.length > 0;
  nodes.push({ rect: [x, y, w, h], r: 10, fill: '$card' });
  nodes.push({ text: tag, at: [x + 10, y + (hasMain ? 14 : 16)], size: 9, weight: 700, color: '$dim' });
  if (!slot) {
    nodes.push({
      text: emptyText,
      at: [Math.round(x + w / 2), Math.round(y + h / 2 + 6)],
      size: 10,
      align: 'center',
      color: '$dim'
    });
    return nodes;
  }
  nodes.push({
    text: fmtSlot(slot, now),
    at: [x + w - 10, y + (hasMain ? 14 : 16)],
    size: 9,
    align: 'right',
    color: tagColor
  });
  nodes.push({
    text: slot.title || '',
    at: [x + 10, y + (hasMain ? 30 : 34)],
    size: 9,
    color: '$muted',
    max_width: w - 20
  });

  var top = y + (hasMain ? 48 : 56);
  if (hasMain) {
    nodes.push({
      text: '★ ' + mains.join(' · '),
      at: [x + 10, top],
      size: 11,
      weight: 700,
      color: '$accent',
      max_width: w - 20
    });
    top += 18;
  }

  var chars = slot.chars || [];
  var r5 = [];
  var r4 = [];
  for (var i = 0; i < chars.length; i++) {
    if (chars[i].r === 5) r5.push(chars[i].n); else r4.push(chars[i].n);
  }
  var list = r5.length ? r5 : r4;
  var step = hasMain ? 18 : 22;
  for (var j = 0; j < list.length && j < 3; j++) {
    nodes.push({
      text: list[j],
      at: [x + 10, top + j * step],
      size: 12,
      weight: 700,
      color: r5.length ? '$text' : '$muted',
      max_width: w - 20
    });
  }
  if (r5.length && r4.length) {
    nodes.push({
      text: r4.slice(0, 2).join(' · '),
      at: [x + 10, y + h - 22],
      size: 8,
      color: '$dim',
      max_width: w - 20
    });
  }

  var ratio = slotRatio(slot, now);
  nodes.push({ rect: [x + 10, y + h - 10, w - 20, 2], r: 1, fill: '$track' });
  var fw = Math.round((w - 20) * ratio);
  if (fw > 0) {
    nodes.push({ rect: [x + 10, y + h - 10, fw, 2], r: 1, fill: tagColor });
  }
  return nodes;
}

function buildCanvas(data, sel, mode, now) {
  var body = [];
  if (mode === 'picker') {
    var pk = drawPicker(sel);
    for (var i = 0; i < pk.length; i++) body.push(pk[i]);
    return { height: H, nodes: body };
  }

  var meta = gameMeta(sel);
  var iconNodes = drawGameIcon(meta);
  for (var k = 0; k < iconNodes.length; k++) body.push(iconNodes[k]);

  var g = pickGame(data, sel);
  var accent = (g && g.accent) || meta.accent;
  var curVer = (g && g.cur_ver) || {};
  var nextVer = (g && g.next_ver) || {};

  // 两行：当前版本 / 下个版本；每行再分前半段、后半段两格。
  var rows = [
    { y: ROW1_Y, label: '当前版本', first: curVer.first, second: curVer.second },
    { y: ROW2_Y, label: '下个版本', first: nextVer.first, second: nextVer.second }
  ];
  for (var r = 0; r < rows.length; r++) {
    var row = rows[r];
    body.push({
      text: row.label,
      at: [RX + 2, row.y + 15],
      size: 10,
      weight: 700,
      color: accent
    });
    var cy = row.y + ROW_LABEL_H;
    var ch = ROW_H - ROW_LABEL_H;
    var c1 = drawCell(CELL1_X, cy, CELL_W, ch, '前半段', accent, row.first, '未排期', now);
    var c2 = drawCell(CELL2_X, cy, CELL_W, ch, '后半段', accent, row.second, '未排期', now);
    for (var a = 0; a < c1.length; a++) body.push(c1[a]);
    for (var b = 0; b < c2.length; b++) body.push(c2[b]);
    // 中间竖线，上下各留空，不接触格子边缘
    body.push({
      line: [RX + CELL_W + CELL_GAP / 2, cy + 6, 1, ch - 12],
      width: 1,
      fill: '$track'
    });
  }

  return { height: H, nodes: body };
}

function statusOf(data, sel, now) {
  var cur = pickGame(data, sel);
  var summary = '';
  if (cur) {
    var liveSlot = null;
    var vv = cur.cur_ver || {};
    var cands = [vv.first, vv.second];
    for (var ci = 0; ci < cands.length; ci++) {
      if (cands[ci] && slotState(cands[ci], now) === 'open') { liveSlot = cands[ci]; break; }
    }
    if (!liveSlot) liveSlot = cur.cur;
    var liveOk = liveSlot && slotState(liveSlot, now) === 'open';
    if (liveOk) {
      var r5 = (liveSlot.chars || []).filter(function (c) { return c.r === 5; });
      summary = cur.short + ' · ' + r5.map(function (c) { return c.n; }).join(' ');
    } else if (cur.cur) {
      summary = cur.short + ' · 本期已结束';
    } else if (cur.next) {
      summary = cur.short + ' · 下期已公布';
    } else if (cur.error) {
      summary = cur.error;
    }
  }
  return { state: 'running', label: '卡池速览', summary: summary.slice(0, 120) };
}

function emptyHint(title, sub, sub2) {
  var nodes = [
    { text: title, at: [Math.round(W / 2), 50], size: 14, align: 'center', color: '$text' }
  ];
  if (sub) nodes.push({ text: sub, at: [Math.round(W / 2), 76], size: 11, align: 'center', color: '$muted' });
  if (sub2) nodes.push({ text: sub2, at: [Math.round(W / 2), 100], size: 11, align: 'center', color: '$dim' });
  return { height: 130, nodes: nodes };
}

// 两份 CDN 指向同一份数据：HTTP 成功不算数，要能解析出 games 才算可用；
// 多份都可用时取 generated 最新的那份，避免把 CDN 上的陈旧缓存当成最新。
function readData(src) {
  if (!src || src.status !== 'ready' || typeof src.text !== 'string') return null;
  var d = null;
  try { d = JSON.parse(src.text); } catch (e) { return null; }
  if (!d || !d.games || !d.games.length) return null;
  return d;
}

function pickData(sources, legacy) {
  var keys = ['pools', 'pools2'];
  var list = [];
  if (sources) {
    for (var i = 0; i < keys.length; i++) {
      if (sources[keys[i]]) list.push(sources[keys[i]]);
    }
  }
  if (legacy) list.push(legacy);

  var ready = false;
  var best = null;
  for (var j = 0; j < list.length; j++) {
    if (list[j] && list[j].status === 'ready') ready = true;
    var d = readData(list[j]);
    if (!d) continue;
    if (!best || n(d.generated) > n(best.generated)) best = d;
  }
  return { data: best, anyReady: ready, anySource: list.length > 0 };
}

function refresh(input) {
  input = input || {};
  var storage = input.storage || {};
  var sel = storage.sel || 'genshin';
  var mode = storage.mode === 'picker' ? 'picker' : 'game';
  var now = nowSec(input);
  var picked = pickData(input.sources, input.source);

  if (!picked.anySource) {
    return {
      status: { state: 'idle', label: '卡池速览', summary: '还没授权卡池数据源' },
      canvas: emptyHint('先在插件设置里授权数据源', '卡池数据来自公开接口', '授权后自动更新'),
      storage: { sel: sel, mode: mode }
    };
  }
  if (!picked.data) {
    // 地址都在、HTTP 也可能成功，但拿回来的内容不是能用的卡池数据
    if (!picked.anyReady) {
      return {
        status: { state: 'offline', label: '卡池速览', summary: '数据源暂时连不上' },
        canvas: emptyHint('数据源暂时连不上', '下次刷新会自动重试'),
        storage: { sel: sel, mode: mode }
      };
    }
    return {
      status: { state: 'error', label: '卡池速览', summary: '返回的数据不能用' },
      canvas: emptyHint('返回的数据不是卡池 JSON', '已尝试全部备用地址', '等下次刷新再试'),
      storage: { sel: sel, mode: mode }
    };
  }

  var data = picked.data;
  return {
    status: statusOf(data, sel, now),
    canvas: buildCanvas(data, sel, mode, now),
    storage: { sel: sel, mode: mode }
  };
}

function action(input) {
  input = input || {};
  var storage = input.storage || {};
  var id = (input.action && input.action.id) || '';
  var sel = storage.sel || 'genshin';
  var mode = storage.mode === 'picker' ? 'picker' : 'game';

  if (id === 'picker') {
    mode = 'picker';
  } else if (id === 'close' || id === 'noop') {
    mode = 'game';
  } else {
    var m = /^pick_([a-z]+)$/.exec(id);
    if (m) {
      sel = m[1];
      mode = 'game';
    }
  }

  return refresh({
    storage: { sel: sel, mode: mode },
    source: input.source,
    sources: input.sources,
    settings: input.settings,
    now: input.now
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { refresh: refresh, action: action };
}
