// 收支记账 · 岛仔插件 SDK v1（画布版）v1.3.4
// 每次调用从头执行，需持久化的数据全部放进 storage
// owner=status + status.canvas：画布画短金额框、可点标签、收支红绿状态
// 标签由设置项自定义（expense_tags / income_tags），点标签即按当前模式记账
// v1.3.0：金额统一用整数「分」计算（storage v2）；编辑先草稿后保存；金额严格校验；
//         流水列表分页（每页 5 笔，可翻页到更早记录）；月汇总增量维护，清理明细不改写月汇总
// v1.3.1：存储按宿主 256 KiB 字节上限做保存前保护（超限整笔回滚、不显示已记一笔）；
//         千分位逗号/空白按格式校验（1,2 / 1.2,3 等含义不明直接提示，不再删逗号硬凑）
// v1.3.2：容量判定顺序修正——新增时先在候选数据里清理过期明细/裁剪月份，再按最终回传内容量字节；
//         清理后放得下就正常保存，清理后仍超限才拒绝（不报成功、不改原账）
// v1.3.3：金额输入区补深灰蓝底与金色描边，与墨绿页面背景区分，宿主白色输入文字保持清晰
// v1.3.4：列表页不回传 fields/actions（宿主会按 canvasFields.rect 持续画输入层，
//         「金额」占位会压在首行流水上）；编辑页补金额/备注底层，录入页补备注底层

var RED = '#E26663';
var GREEN = '#79AD67';
var GOLD = '#EBC253';
var TITLE = '#EAF7F0';
var MUTED = '#8FB3A5';
var DIM = '#6C8F80';
var CARD = '#1B332B';
var FIELD_FILL = '#26313B';   // 宿主画布输入层底色（与页面墨绿背景区分）
var FIELD_STROKE = '#D8B45A'; // 金额输入框金色描边
var NOTE_STROKE = '#4A6B5E';  // 备注输入框描边（弱于金额框）
var GRAD = { linear: [[0, 0], [387, 360]], stops: [[0, '#17332B'], [1, '#0A1613']] };
var H = 360; // SDK 画布高度上限 360，用满以容纳双榜竖排
var PAGE_SIZE = 5; // 流水列表每页条数
var MSG_AMOUNT = '金额无效，请输入正数（最多两位小数）';
var MSG_FULL = '存储已满，本次未保存';
var STORAGE_LIMIT = 256 * 1024; // 宿主私有存储硬上限 256 KiB（storage 的 JSON UTF-8 字节数）
var STORAGE_SAFE = STORAGE_LIMIT - 1024; // 自留 1 KiB 余量，抵消宿主序列化细节差异

// 画布图元辅助
function tx(v, x, y, size, fill, extra) {
  var o = { text: String(v), at: [x, y], size: size, fill: fill };
  if (extra) for (var k in extra) o[k] = extra[k];
  return o;
}
function box(x, y, w, h, fill, r, extra) {
  var o = { rect: [x, y, w, h], fill: fill, r: r };
  if (extra) for (var k in extra) o[k] = extra[k];
  return o;
}

// 金额（分）→ 显示文本 ¥x.xx
function money(cents) {
  var n = Math.round(Number(cents) || 0);
  var neg = n < 0;
  var abs = neg ? -n : n;
  var s = Math.floor(abs / 100) + '.' + ('0' + (abs % 100)).slice(-2);
  return (neg ? '-¥' : '¥') + s;
}

// 金额（分）→ 编辑框预填文本（去掉多余的 0，如 35.5）
function centsText(cents) {
  var n = Math.max(0, Math.round(Number(cents) || 0));
  var y = Math.floor(n / 100), f = n % 100;
  if (!f) return String(y);
  if (f % 10 === 0) return y + '.' + String(f / 10);
  return y + '.' + (f < 10 ? '0' + f : String(f));
}

// 严格解析金额：只接受正数、最多两位小数
// 允许：首尾空白、前导 ¥/￥、合法千分位（1,234,567.89；全角逗号按逗号处理；普通空格分组 1 234.5 也认）
// 拒绝：含义不明的写法（1,2、1.2,3、12,34、1 2、100abc、1.999、0、负数、空）→ null，不截断不猜测
var RE_AMT_PLAIN = /^\d{1,9}(?:\.\d{1,2})?$/;
var RE_AMT_COMMA = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/;
var RE_AMT_SPACE = /^\d{1,3}(?:[ \u3000]\d{3})+(?:\.\d{1,2})?$/;

function parseAmount(raw) {
  var t = String(raw == null ? '' : raw).replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
  t = t.replace(/^[¥￥][\s\u3000]*/, '').replace(/[\s\u3000]+$/, '');
  if (!t) return null;
  t = t.replace(/，/g, ','); // 全角逗号只当千分位逗号，分组不合法照样拒
  var plain;
  if (RE_AMT_COMMA.test(t)) plain = t.replace(/,/g, '');
  else if (RE_AMT_SPACE.test(t)) plain = t.replace(/[ \u3000]/g, '');
  else if (RE_AMT_PLAIN.test(t)) plain = t;
  else return null;
  var p = plain.split('.');
  if (p[0].length > 9) return null; // 整数最多 9 位（与旧版口径一致）
  var cents = parseInt(p[0], 10) * 100 + parseInt(((p[1] || '') + '00').slice(0, 2), 10);
  if (!isFinite(cents) || cents <= 0) return null;
  return cents;
}

// 字符串 UTF-8 字节数（宿主按 JSON 的 UTF-8 字节判 256 KiB）
function utf8Len(str) {
  var n = 0, s = String(str);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      var d = s.charCodeAt(i + 1);
      if (d >= 0xDC00 && d <= 0xDFFF) { n += 4; i++; } else n += 3;
    } else n += 3;
  }
  return n;
}

// 整个 storage 序列化后的字节数，用于保存前卡宿主 256 KiB 上限
function storageBytes(st) { return utf8Len(JSON.stringify(st)); }

// 从设置里读标签列表；空则用兜底标签
function getTags(settings, type) {
  var key = type === 'income' ? 'income_tags' : 'expense_tags';
  var raw = (settings && settings[key]) || '';
  var arr;
  try { arr = JSON.parse(raw); } catch (e) { arr = []; }
  var out = [];
  if (arr && arr.length) {
    for (var i = 0; i < arr.length && i < 8; i++) { // 画布只放前 8 个（2 行×4 列），多了会盖住统计
      var s = String((arr[i] && arr[i].tag) || '').trim();
      if (s) out.push(s.slice(0, 6));
    }
  }
  if (!out.length) out = type === 'income'
    ? ['工资', '奖金', '副业', '其他']
    : ['餐饮', '交通', '购物', '其他'];
  return out;
}

function zeroMonth() { return { income: 0, expense: 0, cats: {}, icats: {} }; }

function ensureMonth(s, ym) {
  var m = s.months[ym];
  if (!m || typeof m !== 'object') { m = zeroMonth(); s.months[ym] = m; }
  if (!m.cats || typeof m.cats !== 'object') m.cats = {};
  if (!m.icats || typeof m.icats !== 'object') m.icats = {};
  if (typeof m.income !== 'number') m.income = 0;
  if (typeof m.expense !== 'number') m.expense = 0;
  return m;
}

// 对某月汇总做增量更新（sign: +1 记入 / -1 撤回），只按单笔流水加减，不依赖流水全量重算
function monthDelta(s, t, sign) {
  var ym = String(t.d || '').slice(0, 7);
  if (!ym) return;
  var m = ensureMonth(s, ym);
  var a = Math.round(Number(t.a) || 0) * (sign < 0 ? -1 : 1);
  if (t.t === 'income') {
    m.income += a;
    m.icats[t.c] = (m.icats[t.c] || 0) + a;
    if (!m.icats[t.c]) delete m.icats[t.c];
  } else {
    m.expense += a;
    m.cats[t.c] = (m.cats[t.c] || 0) + a;
    if (!m.cats[t.c]) delete m.cats[t.c];
  }
}

// 仅用现存流水重建某月汇总：只在「该月完全没有汇总」时补缺，或 v1→v2 迁移时调用
function rebuildMonth(st, ym) {
  st.months[ym] = zeroMonth();
  for (var i = 0; i < st.txns.length; i++) {
    var x = st.txns[i];
    if (String(x.d || '').slice(0, 7) === ym) monthDelta(st, x, 1);
  }
}

// 浮点元 → 整数分（v1→v2 迁移用）
function toCents(n) {
  var v = Number(n);
  return isFinite(v) ? Math.round(v * 100) : 0;
}

// 存储 v1（金额为浮点元）→ v2（金额为整数分）
// 月份汇总按原值换算成分并保留，不按流水重算，避免已清理的历史被覆盖变少
function migrateStorage(s) {
  var i;
  for (i = 0; i < s.txns.length; i++) s.txns[i].a = toCents(s.txns[i].a);
  if (s.lastSaved && typeof s.lastSaved === 'object') s.lastSaved.a = toCents(s.lastSaved.a);
  var months = {};
  for (var ym in s.months) {
    var old = s.months[ym] || {};
    var m = zeroMonth();
    m.income = toCents(old.income);
    m.expense = toCents(old.expense);
    for (var ck in (old.cats || {})) { var cv = toCents(old.cats[ck]); if (cv) m.cats[ck] = cv; }
    for (var ik in (old.icats || {})) { var iv = toCents(old.icats[ik]); if (iv) m.icats[ik] = iv; }
    months[ym] = m;
  }
  s.months = months;
  s.v = 2;
}

function normalizeStorage(raw) {
  var s = (raw && typeof raw === 'object') ? raw : {};
  if (!Array.isArray(s.txns)) s.txns = [];
  if (!s.months || typeof s.months !== 'object') s.months = {};
  if (s.editing === undefined) s.editing = -1;
  if (s.nextId === undefined) s.nextId = 1;
  if (s.mode !== 'income') s.mode = 'expense';
  // 最近一笔记账反馈：{t,c,a}（a 为分），记账时写入，供状态栏显示"已记一笔"
  if (!s.lastSaved || typeof s.lastSaved !== 'object') s.lastSaved = null;
  // justSaved：仅记账那一次为 true，让 state 短暂变 running 触发宿主清空金额草稿；render 后消费
  if (s.justSaved !== true) s.justSaved = false;
  // 编辑态待保存分类草稿 + 流水列表页码
  if (typeof s.editCat !== 'string') s.editCat = '';
  if (typeof s.page !== 'number' || !isFinite(s.page) || s.page < 0) s.page = 0;
  if (s.v !== 2) migrateStorage(s);
  // 只补完全没有汇总的月份；已有月汇总一律不动（清理 90 天外明细后也不缩水）
  var covered = {};
  for (var i = 0; i < s.txns.length; i++) covered[String(s.txns[i].d || '').slice(0, 7)] = true;
  for (var ym in covered) if (ym && !s.months[ym]) rebuildMonth(s, ym);
  return s;
}

function prune(txns, today) {
  var cutoff = Date.parse(today) - 90 * 86400000;
  var out = [];
  for (var i = 0; i < txns.length; i++) {
    if (Date.parse(txns[i].d) >= cutoff) out.push(txns[i]);
  }
  if (out.length > 3000) out = out.slice(out.length - 3000);
  return out;
}

function findIndex(st, id) {
  for (var i = 0; i < st.txns.length; i++) {
    if (st.txns[i].id === id) return i;
  }
  return -1;
}

// 当前是否正编辑某一笔（editing='list' 是列表视图，不是单笔）
function editIndex(st) {
  return (typeof st.editing === 'string' && st.editing !== 'list') ? findIndex(st, st.editing) : -1;
}

function todaySum(st, today) {
  var tin = 0, tout = 0;
  for (var i = 0; i < st.txns.length; i++) {
    var x = st.txns[i];
    if (x.d === today) {
      if (x.t === 'income') tin += x.a; else tout += x.a;
    }
  }
  return { in: tin, out: tout };
}

// 本月收支汇总：直接读月汇总（分），不受 90 天明细清理影响
function monthSum(st, today) {
  var ym = (today || '').slice(0, 7);
  var m = st.months[ym];
  if (!m) return { in: 0, out: 0, left: 0 };
  return { in: m.income || 0, out: m.expense || 0, left: (m.income || 0) - (m.expense || 0) };
}

// 本月某类收支的分类 Top N（读月汇总的分类累计，分为单位），按金额从多到少
function catTop(st, today, type, n) {
  var ym = (today || '').slice(0, 7);
  var m = st.months[ym];
  var src = (m && (type === 'income' ? m.icats : m.cats)) || {};
  var list = [];
  for (var c in src) if (src[c] > 0) list.push({ c: c, a: src[c] });
  list.sort(function (a, b) { return b.a - a.a; });
  return list.slice(0, n || 3);
}
function expenseTop(st, today, n) { return catTop(st, today, 'expense', n); }
function incomeTop(st, today, n) { return catTop(st, today, 'income', n); }

// ---- 三种视图的画布 ----

// 录入视图：tab + 短金额框 + 最近记账提示 + 8 标签(2行) + 本月统计 + 收入榜 + 支出榜
function drawInput(st, today, settings, msg) {
  var mode = st.mode === 'income' ? 'income' : 'expense';
  var isInc = mode === 'income';
  var accent = isInc ? GREEN : RED;
  var tags = getTags(settings, mode);
  var sum = todaySum(st, today);
  var nodes = [box(0, 0, 387, H, GRAD, 14)];

  // 顶部：两个大 tab，一眼看出当前模式，也点得动
  nodes.push(box(16, 8, 174, 32, isInc ? CARD : '#3A1E1E', 8, { hit: { action: 'mode_expense' } }));
  nodes.push(tx('● 支出模式', 103, 29, 13, isInc ? DIM : RED, { align: 'center', weight: 800 }));
  nodes.push(box(198, 8, 173, 32, isInc ? '#1E3320' : CARD, 8, { hit: { action: 'mode_income' } }));
  nodes.push(tx('● 收入模式', 284, 29, 13, isInc ? GREEN : DIM, { align: 'center', weight: 800 }));

  // 金额行：宿主 canvasFields 输入层无边框，这里补底色与描边；白字仍清晰
  nodes.push(box(72, 46, 130, 28, FIELD_FILL, 6, { stroke: FIELD_STROKE, width: 1.25 }));
  nodes.push(tx('¥', 60, 66, 17, GOLD, { align: 'right', weight: 800 }));
  // 底部备注输入框同样补底层（宿主输入层无框，直接压在渐变上会看不清）
  nodes.push(box(16, 330, 355, 26, FIELD_FILL, 6, { stroke: NOTE_STROKE, width: 1 }));
  nodes.push(tx('今日 支 ' + money(sum.out) + '  收 ' + money(sum.in), 371, 65, 11, MUTED, { align: 'right', weight: 700 }));

  // 最近记账提示（画在画布内，不会被岛顶状态栏遮挡）；输入无效时这里显示提示
  if (msg) {
    nodes.push(box(16, 80, 276, 22, '#3A1E1E', 6));
    nodes.push(tx(msg, 24, 95, 11, RED, { weight: 700 }));
  } else if (st.lastSaved) {
    var ls = st.lastSaved;
    var lc = ls.t === 'income' ? GREEN : RED;
    nodes.push(box(16, 80, 276, 22, ls.t === 'income' ? '#1E3320' : '#3A1E1E', 6));
    nodes.push(tx('✓ 最近记 ' + (ls.t === 'income' ? '收入' : '支出') + ' ' + ls.c + ' ' + money(ls.a), 24, 95, 11, lc, { weight: 700 }));
  } else {
    nodes.push(box(16, 80, 276, 22, CARD, 6));
    nodes.push(tx('输入金额，点下方标签直接记账', 24, 95, 11, DIM));
  }
  nodes.push(box(300, 80, 71, 22, CARD, 6, { hit: { action: 'edit_mode' } }));
  nodes.push(tx('改记录', 335, 95, 11, TITLE, { align: 'center' }));

  // 标签网格：最多 8 个（2 行×4 列），不遮挡下方统计
  for (var i = 0; i < tags.length && i < 8; i++) {
    var col = i % 4, row = Math.floor(i / 4);
    var x = 16 + col * 92, y = 108 + row * 36;
    var aid = (isInc ? 'i_' : 'e_') + i;
    nodes.push(box(x, y, 88, 30, CARD, 8, { hit: { action: aid } }));
    nodes.push(tx(tags[i], x + 44, y + 20, 13, accent, { align: 'center', weight: 700 }));
  }

  // ---- 统计区 ----
  nodes.push(box(16, 182, 355, 1, '#27433A', 0)); // 分隔线
  var ms = monthSum(st, today);
  nodes.push(tx('本月', 20, 198, 11, MUTED, { weight: 700 }));
  nodes.push(tx('收 ' + money(ms.in), 62, 198, 12, GREEN, { weight: 800 }));   // 收入在前
  nodes.push(tx('支 ' + money(ms.out), 178, 198, 12, RED, { weight: 800 }));   // 支出在后
  nodes.push(tx('余 ' + money(ms.left), 295, 198, 12, ms.left >= 0 ? GREEN : RED, { weight: 800 }));

  // 收入前三（在上）：一行一个，从上到下
  nodes.push(tx('收入前三', 20, 216, 11, GREEN, { weight: 800 }));
  var itop = incomeTop(st, today, 3);
  for (var a = 0; a < 3; a++) {
    var y1 = 232 + a * 15;
    if (a < itop.length) {
      nodes.push(tx((a + 1) + '. ' + itop[a].c, 26, y1, 11, MUTED));
      nodes.push(tx(money(itop[a].a), 361, y1, 11, GREEN, { align: 'right', weight: 700 }));
    } else {
      nodes.push(tx((a + 1) + '. —', 26, y1, 11, DIM));
    }
  }
  // 支出前三（在后）：一行一个，从上到下
  nodes.push(tx('支出前三', 20, 279, 11, RED, { weight: 800 }));
  var etop = expenseTop(st, today, 3);
  for (var b = 0; b < 3; b++) {
    var y2 = 295 + b * 15;
    if (b < etop.length) {
      nodes.push(tx((b + 1) + '. ' + etop[b].c, 26, y2, 11, MUTED));
      nodes.push(tx(money(etop[b].a), 361, y2, 11, RED, { align: 'right', weight: 700 }));
    } else {
      nodes.push(tx((b + 1) + '. —', 26, y2, 11, DIM));
    }
  }
  return nodes;
}

// 流水列表视图：每页 5 笔，可翻页到更早记录；点某笔进入编辑
function drawList(st, today, settings) {
  var nodes = [box(0, 0, 387, H, GRAD, 14)];
  nodes.push(tx('点一笔修改或删除', 16, 30, 14, TITLE, { weight: 800 }));
  var total = st.txns.length;
  var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  var page = st.page | 0;
  if (page < 0) page = 0;
  if (page > pages - 1) page = pages - 1;
  nodes.push(tx('第 ' + (page + 1) + '/' + pages + ' 页', 371, 30, 11, MUTED, { align: 'right' }));
  nodes.push(box(16, 44, 355, 1, '#27433A', 0));

  var start = total - 1 - page * PAGE_SIZE;
  for (var n = 0; n < PAGE_SIZE; n++) {
    var idx = start - n;
    if (idx < 0) break;
    var t = st.txns[idx];
    var y = 56 + n * 40;
    var col = t.t === 'income' ? GREEN : RED;
    var sign = t.t === 'income' ? '+' : '-';
    nodes.push(box(16, y, 355, 34, CARD, 8, { hit: { action: 'pick_' + t.id } }));
    nodes.push(tx(sign + money(t.a), 30, y + 22, 14, col, { weight: 800 }));
    nodes.push(tx(t.c + (t.n ? ' · ' + t.n : ''), 150, y + 22, 11, MUTED));
    nodes.push(tx(String(t.d).slice(5), 357, y + 22, 10, DIM, { align: 'right' }));
  }

  // 翻页 + 返回
  var canPrev = page > 0, canNext = page < pages - 1;
  nodes.push(box(16, 262, 113, 30, CARD, 8, canPrev ? { hit: { action: 'page_prev' } } : null));
  nodes.push(tx('上一页', 72, 282, 12, canPrev ? TITLE : DIM, { align: 'center' }));
  nodes.push(box(137, 262, 113, 30, CARD, 8, { hit: { action: 'back' } }));
  nodes.push(tx('返回记账', 193, 282, 12, TITLE, { align: 'center' }));
  nodes.push(box(258, 262, 113, 30, CARD, 8, canNext ? { hit: { action: 'page_next' } } : null));
  nodes.push(tx('下一页', 314, 282, 12, canNext ? TITLE : DIM, { align: 'center' }));
  return nodes;
}

// 编辑视图：金额框/备注框预填，标签只改分类草稿（点保存才写账），保存/删除/取消
function drawEdit(st, today, settings, msg) {
  var idx = editIndex(st);
  var nodes = [box(0, 0, 387, H, GRAD, 14)];
  if (idx < 0) return nodes;
  var e = st.txns[idx];
  var isInc = e.t === 'income';
  var accent = isInc ? GREEN : RED;
  var tags = getTags(settings, e.t);
  var curCat = st.editCat || e.c;   // 高亮当前选中的分类草稿，原记录在保存前不动
  nodes.push(tx('编辑 · ' + (isInc ? '收入' : '支出') + ' ' + e.d, 16, 28, 14, accent, { weight: 800 }));
  // 金额/备注输入框补底层（与录入页一致，宿主输入层无边框）
  nodes.push(box(72, 46, 130, 28, FIELD_FILL, 6, { stroke: FIELD_STROKE, width: 1.25 }));
  nodes.push(box(16, 330, 355, 26, FIELD_FILL, 6, { stroke: NOTE_STROKE, width: 1 }));
  nodes.push(tx('金额', 210, 65, 11, MUTED));
  nodes.push(tx('点标签可改分类', 371, 65, 11, DIM, { align: 'right' }));
  if (msg) nodes.push(tx(msg, 371, 92, 11, RED, { align: 'right', weight: 700 }));

  // 当前分类标签网格，点标签 = 改分类草稿（限 8 个，对齐录入视图）
  for (var i = 0; i < tags.length && i < 8; i++) {
    var col = i % 4, row = Math.floor(i / 4);
    var x = 16 + col * 92, y = 104 + row * 36;
    var cur = tags[i] === curCat;
    var aid = 'settag_' + i;
    nodes.push(box(x, y, 88, 30, cur ? (isInc ? '#1E3320' : '#3A1E1E') : CARD, 8, { hit: { action: aid } }));
    nodes.push(tx((cur ? '✓ ' : '') + tags[i], x + 44, y + 20, 13, cur ? accent : MUTED, { align: 'center', weight: cur ? 800 : 500 }));
  }

  // 三个操作按钮
  nodes.push(box(16, 258, 113, 30, '#1E3320', 8, { hit: { action: 'save' } }));
  nodes.push(tx('保存', 72, 278, 12, GREEN, { align: 'center', weight: 800 }));
  nodes.push(box(137, 258, 113, 30, '#3A1E1E', 8, { hit: { action: 'remove' } }));
  nodes.push(tx('删除', 193, 278, 12, RED, { align: 'center', weight: 800 }));
  nodes.push(box(258, 258, 113, 30, CARD, 8, { hit: { action: 'cancel' } }));
  nodes.push(tx('取消', 314, 278, 12, TITLE, { align: 'center', weight: 800 }));
  return nodes;
}

function render(st, today, settings, msg) {
  var view = st.editing === 'list' ? 'list'
    : (editIndex(st) >= 0 ? 'edit' : 'input');
  var nodes = view === 'list' ? drawList(st, today, settings)
    : view === 'edit' ? drawEdit(st, today, settings, msg)
      : drawInput(st, today, settings, msg);

  var editIdx = view === 'edit' ? editIndex(st) : -1;
  var e = editIdx >= 0 ? st.txns[editIdx] : null;
  // v1.3.4：列表页不回传 fields/actions —— 否则宿主会把「金额」输入框画在
  // [72,46,130,28] 压住首行流水（截图里的灰色“金额”），并在底部多出空白框
  var fields = [];
  var actions = [];
  if (view !== 'list') {
    fields = [
      { key: 'amount', label: '金额', max: 24 },
      { key: 'note', label: '备注', max: 80 }
    ];
    if (e) {
      fields[0].value = centsText(e.a);
      fields[1].value = e.n || '';
    }
    actions = [{ id: 'draft', label: view === 'edit' ? '保存' : '快记' }];
  }
  var sum = todaySum(st, today);
  // 输入无效提示时给 error 状态：提示红字，同时宿主会保留金额草稿供修改
  var state = msg ? 'error'
    : (st.justSaved ? 'running'
      : (st.mode === 'income' ? 'succeeded' : 'error'));
  var baseLabel = view === 'edit' ? '编辑记录' : view === 'list' ? '选择记录'
    : (st.mode === 'income' ? '收入模式 · 点标签记账（绿）' : '支出模式 · 点标签记账（红）');
  var label = msg ? msg : baseLabel;
  if (!msg && st.justSaved && st.lastSaved) {
    var ls = st.lastSaved;
    label = '✓ 已记一笔 ' + (ls.t === 'income' ? '收入' : '支出') + ' ' + ls.c + ' ' + money(ls.a);
  }
  var status = {
    state: state,
    label: label,
    summary: '今日 ↓支 ' + money(sum.out) + ' · ↑收 ' + money(sum.in),
    fields: fields,
    actions: actions
  };
  st.justSaved = false; // 消费掉，下一次 refresh 恢复红绿
  var note = '';
  for (var i = st.txns.length - 1, c = 0; i >= 0 && c < 3; i--, c++) {
    var z = st.txns[i];
    note += (z.t === 'income' ? '↑收' : '↓支') + money(z.a) + ' ' + z.c + '\n';
  }
  if (note) status.note = note;
  return { status: status, canvas: { height: H, nodes: nodes }, storage: st };
}

function refresh(input) {
  var st = normalizeStorage(input.storage);
  return render(st, input.today, input.settings);
}

function action(input) {
  var st = normalizeStorage(input.storage);
  var settings = input.settings || {};
  var id = (input.action && input.action.id) || '';
  var f = (input.action && input.action.form) || {};
  var today = input.today || '';

  // 收支模式切换（顶部 tab）
  if (id === 'mode_income' || id === 'mode_expense') {
    st.mode = id === 'mode_income' ? 'income' : 'expense';
    st.editing = -1; st.editCat = '';
    return render(st, today, settings);
  }
  // 进入流水列表 / 返回 / 取消
  if (id === 'edit_mode') { st.editing = 'list'; st.page = 0; return render(st, today, settings); }
  if (id === 'back' || id === 'cancel') { st.editing = -1; st.editCat = ''; return render(st, today, settings); }

  // 流水列表翻页
  if (id === 'page_prev' || id === 'page_next') {
    if (st.editing === 'list') {
      var pages = Math.max(1, Math.ceil(st.txns.length / PAGE_SIZE));
      var p = (st.page | 0) + (id === 'page_next' ? 1 : -1);
      if (p < 0) p = 0;
      if (p > pages - 1) p = pages - 1;
      st.page = p;
    }
    return render(st, today, settings);
  }

  // 选中一笔进入编辑：分类先放进草稿 editCat，点保存才写账
  if (id.indexOf('pick_') === 0) {
    var pid = id.slice(5);
    var pi = findIndex(st, pid);
    if (pi >= 0) { st.editing = pid; st.editCat = st.txns[pi].c; }
    return render(st, today, settings);
  }

  // 编辑态点标签：只改草稿分类，不写账；点取消/未保存原记录不变
  if (id.indexOf('settag_') === 0) {
    var ei = editIndex(st);
    if (ei >= 0) {
      var idxT = parseInt(id.slice(7), 10);
      var tagsT = getTags(settings, st.txns[ei].t);
      if (tagsT[idxT]) st.editCat = tagsT[idxT];
    }
    return render(st, today, settings);
  }

  // 保存（编辑态按回车触发的 draft 也走这里：保存原记录，不新增）
  if (id === 'save' || (id === 'draft' && editIndex(st) >= 0)) {
    var si = editIndex(st);
    if (si < 0) return render(st, today, settings);
    var old = st.txns[si];
    var newA = parseAmount(f.amount);
    if (newA === null) return render(st, today, settings, MSG_AMOUNT);
    var newNote = String(f.note == null ? '' : f.note).trim().slice(0, 80); // 允许清空备注
    var newC = String(st.editCat || old.c).slice(0, 12);
    monthDelta(st, old, -1);
    var upd = { id: old.id, d: old.d, t: old.t, a: newA, c: newC, n: newNote };
    st.txns[si] = upd;
    monthDelta(st, upd, 1);
    if (storageBytes(st) > STORAGE_SAFE) {
      // 改大金额/备注/分类后超过宿主 256 KiB：恢复原记录与原汇总，留在编辑态（不显示已保存）
      st.txns[si] = old;
      monthDelta(st, upd, -1);
      monthDelta(st, old, 1);
      return render(st, today, settings, MSG_FULL);
    }
    st.editing = -1; st.editCat = '';
    return render(st, today, settings);
  }

  // 删除
  if (id === 'remove') {
    var ri = editIndex(st);
    if (ri >= 0) {
      var removed = st.txns.splice(ri, 1)[0];
      monthDelta(st, removed, -1);
      st.txns = prune(st.txns, today); // 清理过期明细，月汇总不动
      st.editing = -1; st.editCat = '';
    }
    return render(st, today, settings);
  }

  // 录入态：点标签记账 / 金额框回车快记
  var type = null, cat = null;
  if (id.indexOf('e_') === 0) { type = 'expense'; cat = getTags(settings, 'expense')[parseInt(id.slice(2), 10)]; }
  else if (id.indexOf('i_') === 0) { type = 'income'; cat = getTags(settings, 'income')[parseInt(id.slice(2), 10)]; }
  else if (id === 'draft' || id === 'quick_add') {
    // 金额框回车快记：按当前模式归到「其他」，备注照常保存
    type = st.mode === 'income' ? 'income' : 'expense';
    cat = '其他';
  }
  if (type) {
    var cents = parseAmount(f.amount);
    if (cents === null) return render(st, today, settings, MSG_AMOUNT);
    var cname = String(cat || '其他').slice(0, 12);
    var nextBefore = st.nextId;
    var uid = 'r' + nextBefore;
    var item = {
      id: uid, d: today, t: type, a: cents, c: cname,
      n: String(f.note == null ? '' : f.note).trim().slice(0, 80)
    };
    var newYm = String(today || '').slice(0, 7);
    // 先算候选数据：写入新记录 → 清理已过期明细（只删明细，月汇总不动）→ 裁剪超 12 个月汇总，
    // 再按「最终要回传的 storage」量字节（清理后放得下就能存，清理后仍超限才拒绝）
    var prevTxns = st.txns;
    var prevMonths = JSON.stringify(st.months);
    st.txns = prune(prevTxns.concat([item]), today);
    monthDelta(st, item, 1);
    var keys = Object.keys(st.months).sort();
    while (keys.length > 12) { delete st.months[keys.shift()]; }
    if (storageBytes(st) > STORAGE_SAFE) {
      // 清理后仍超限：整笔回滚，原账（含未清理的过期明细）一律不动，也不显示已记一笔
      st.txns = prevTxns;
      st.months = JSON.parse(prevMonths);
      return render(st, today, settings, MSG_FULL);
    }
    st.nextId = nextBefore + 1;
    st.editing = -1; st.editCat = '';
    // 记账反馈：写入最近一笔，标记本次为"刚记账"（render 用 running 触发宿主清空金额草稿）
    st.lastSaved = { t: type, c: cname, a: cents };
    st.justSaved = true;
    return render(st, today, settings);
  }
  return render(st, today, settings);
}
