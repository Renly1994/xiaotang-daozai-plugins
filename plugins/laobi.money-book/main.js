// 收支记账 · 岛仔插件 SDK v1（画布版）
// 每次调用从头执行，需持久化的数据全部放进 storage
// owner=status + status.canvas：画布画短金额框、可点标签、收支红绿状态
// 标签由设置项自定义（expense_tags / income_tags），点标签即按当前模式记账

var RED = '#E26663';
var GREEN = '#79AD67';
var GOLD = '#EBC253';
var TITLE = '#EAF7F0';
var MUTED = '#8FB3A5';
var DIM = '#6C8F80';
var CARD = '#1B332B';
var GRAD = { linear: [[0, 0], [387, 360]], stops: [[0, '#17332B'], [1, '#0A1613']] };
var H = 360; // SDK 画布高度上限 360，用满以容纳双榜竖排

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

function money(n) {
  var neg = n < 0;
  var s = (Math.round(Math.abs(n) * 100) / 100).toFixed(2);
  return (neg ? '-¥' : '¥') + s;
}

function parseAmount(raw) {
  if (!raw) return 0;
  var t = String(raw).replace(/[¥￥,，\s]/g, '');
  var m = t.match(/-?\d+(\.\d{1,2})?/);
  if (!m) return 0;
  var n = parseFloat(m[0]);
  return isFinite(n) && n > 0 ? n : 0;
}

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

function normalizeStorage(raw) {
  var s = (raw && typeof raw === 'object') ? raw : {};
  if (!Array.isArray(s.txns)) s.txns = [];
  if (!s.months || typeof s.months !== 'object') s.months = {};
  if (s.editing === undefined) s.editing = -1;
  if (s.nextId === undefined) s.nextId = 1;
  if (s.mode !== 'income') s.mode = 'expense';
  // 最近一笔记账反馈：{t,c,a}，记账时写入，供状态栏显示"已记一笔"
  if (!s.lastSaved || typeof s.lastSaved !== 'object') s.lastSaved = null;
  // justSaved：仅记账那一次为 true，让 state 短暂变 running 触发宿主清空金额草稿；render 后消费
  if (s.justSaved !== true) s.justSaved = false;
  s.v = 1;
  // 每次加载从流水重建月份汇总，兼容旧数据并修脏汇总
  var covered = {};
  for (var i = 0; i < s.txns.length; i++) covered[s.txns[i].d.slice(0, 7)] = true;
  for (var ym in covered) rebuildMonth(s, ym);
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

function rebuildMonth(st, ym) {
  var inc = 0, exp = 0, cats = {}, icats = {};
  for (var i = 0; i < st.txns.length; i++) {
    var x = st.txns[i];
    if (x.d.slice(0, 7) !== ym) continue;
    if (x.t === 'income') {
      inc += x.a;
      icats[x.c] = (icats[x.c] || 0) + x.a;
    } else {
      exp += x.a;
      cats[x.c] = (cats[x.c] || 0) + x.a;
    }
  }
  st.months[ym] = { income: inc, expense: exp, cats: cats, icats: icats };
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

// 本月收支汇总（直接从流水算，不依赖 months 缓存）
function monthSum(st, today) {
  var ym = (today || '').slice(0, 7), inc = 0, exp = 0;
  for (var i = 0; i < st.txns.length; i++) {
    var x = st.txns[i];
    if (x.d.slice(0, 7) !== ym) continue;
    if (x.t === 'income') inc += x.a; else exp += x.a;
  }
  return { in: inc, out: exp, left: inc - exp };
}

// 本月某类收支的分类 Top N，按金额从多到少
function catTop(st, today, type, n) {
  var ym = (today || '').slice(0, 7), cats = {}, list = [];
  for (var i = 0; i < st.txns.length; i++) {
    var x = st.txns[i];
    if (x.t !== type || x.d.slice(0, 7) !== ym) continue;
    cats[x.c] = (cats[x.c] || 0) + x.a;
  }
  for (var c in cats) list.push({ c: c, a: cats[c] });
  list.sort(function (a, b) { return b.a - a.a; });
  return list.slice(0, n || 3);
}
function expenseTop(st, today, n) { return catTop(st, today, 'expense', n); }
function incomeTop(st, today, n) { return catTop(st, today, 'income', n); }

// ---- 三种视图的画布 ----

// 录入视图：tab + 短金额框 + 最近记账提示 + 8 标签(2行) + 本月统计 + 收入榜 + 支出榜
function drawInput(st, today, settings) {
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

  // 金额行：短框由 canvasFields 画在 [72,46,130,28]，右侧今日统计
  nodes.push(tx('¥', 60, 66, 17, GOLD, { align: 'right', weight: 800 }));
  nodes.push(tx('今日 支 ' + money(sum.out) + '  收 ' + money(sum.in), 371, 65, 11, MUTED, { align: 'right', weight: 700 }));

  // 最近记账提示（画在画布内，不会被岛顶状态栏遮挡）+ 改记录按钮
  if (st.lastSaved) {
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

// 流水列表视图：点某笔进入编辑
function drawList(st, today, settings) {
  var nodes = [box(0, 0, 387, H, GRAD, 14)];
  nodes.push(tx('点一笔修改或删除', 16, 30, 14, TITLE, { weight: 800 }));
  nodes.push(box(16, 44, 355, 1, '#27433A', 0));
  var n = 0;
  for (var i = st.txns.length - 1; i >= 0 && n < 5; i--, n++) {
    var t = st.txns[i];
    var y = 56 + n * 40;
    var col = t.t === 'income' ? GREEN : RED;
    var sign = t.t === 'income' ? '+' : '-';
    nodes.push(box(16, y, 355, 34, CARD, 8, { hit: { action: 'pick_' + t.id } }));
    nodes.push(tx(sign + money(t.a), 30, y + 22, 14, col, { weight: 800 }));
    nodes.push(tx(t.c + (t.n ? ' · ' + t.n : ''), 150, y + 22, 11, MUTED));
    nodes.push(tx(t.d.slice(5), 357, y + 22, 10, DIM, { align: 'right' }));
  }
  // 返回按钮
  nodes.push(box(16, 264, 355, 28, CARD, 8, { hit: { action: 'back' } }));
  nodes.push(tx('返回记账', 193, 283, 12, TITLE, { align: 'center' }));
  return nodes;
}

// 编辑视图：金额框/备注框预填，标签改分类，保存/删除/取消
function drawEdit(st, today, settings) {
  var idx = typeof st.editing === 'string' ? findIndex(st, st.editing) : -1;
  var nodes = [box(0, 0, 387, H, GRAD, 14)];
  if (idx < 0) return nodes;
  var e = st.txns[idx];
  var isInc = e.t === 'income';
  var accent = isInc ? GREEN : RED;
  var tags = getTags(settings, e.t);
  nodes.push(tx('编辑 · ' + (isInc ? '收入' : '支出') + ' ' + e.d, 16, 28, 14, accent, { weight: 800 }));
  nodes.push(tx('金额', 210, 65, 11, MUTED));
  nodes.push(tx('点标签可改分类', 371, 65, 11, DIM, { align: 'right' }));

  // 当前分类标签网格，点标签 = 改分类（限 8 个，对齐录入视图）
  for (var i = 0; i < tags.length && i < 8; i++) {
    var col = i % 4, row = Math.floor(i / 4);
    var x = 16 + col * 92, y = 104 + row * 36;
    var cur = tags[i] === e.c;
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

function render(st, today, settings) {
  var view = st.editing === 'list' ? 'list'
    : (typeof st.editing === 'string' ? 'edit' : 'input');
  var nodes = view === 'list' ? drawList(st, today, settings)
    : view === 'edit' ? drawEdit(st, today, settings)
      : drawInput(st, today, settings);

  var editIdx = view === 'edit' ? findIndex(st, st.editing) : -1;
  var e = editIdx >= 0 ? st.txns[editIdx] : null;
  var fields = [
    { key: 'amount', label: '金额', max: 24 },
    { key: 'note', label: '备注', max: 80 }
  ];
  if (e) {
    fields[0].value = String(e.a);
    fields[1].value = e.n || '';
  }
  var sum = todaySum(st, today);
  // 记账那一次用 running（非 error/offline），触发宿主清空金额草稿；其余按模式红绿
  var state = st.justSaved ? 'running'
    : (st.mode === 'income' ? 'succeeded' : 'error');
  var baseLabel = view === 'edit' ? '编辑记录' : view === 'list' ? '选择记录'
    : (st.mode === 'income' ? '收入模式 · 点标签记账（绿）' : '支出模式 · 点标签记账（红）');
  var label = baseLabel;
  if (st.justSaved && st.lastSaved) {
    var ls = st.lastSaved;
    label = '✓ 已记一笔 ' + (ls.t === 'income' ? '收入' : '支出') + ' ' + ls.c + ' ' + money(ls.a);
  }
  var status = {
    state: state,
    label: label,
    summary: '今日 ↓支 ' + money(sum.out) + ' · ↑收 ' + money(sum.in),
    fields: fields,
    actions: [{ id: 'draft', label: '快记' }]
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
  var id = input.action && input.action.id;
  var f = (input.action && input.action.form) || {};
  var today = input.today || '';
  var amount = parseAmount(f.amount);
  var note = String(f.note || '').slice(0, 60);

  // 收支模式切换（顶部 tab）
  if (id === 'mode_income' || id === 'mode_expense') {
    st.mode = id === 'mode_income' ? 'income' : 'expense';
    st.editing = -1;
    return render(st, today, settings);
  }
  // 进入流水列表 / 返回
  if (id === 'edit_mode') { st.editing = 'list'; return render(st, today, settings); }
  if (id === 'back' || id === 'cancel') { st.editing = -1; return render(st, today, settings); }
  if (id && id.indexOf('pick_') === 0) {
    var pid = id.slice(5);
    if (findIndex(st, pid) >= 0) st.editing = pid;
    return render(st, today, settings);
  }
  // 编辑态：点标签改分类
  if (id && id.indexOf('settag_') === 0) {
    var ei = typeof st.editing === 'string' ? findIndex(st, st.editing) : -1;
    if (ei >= 0) {
      var idxT = parseInt(id.slice(7), 10);
      var tagsT = getTags(settings, st.txns[ei].t);
      if (tagsT[idxT]) {
        st.txns[ei].c = tagsT[idxT];
        rebuildMonth(st, st.txns[ei].d.slice(0, 7));
      }
    }
    return render(st, today, settings);
  }
  // 编辑态：保存（金额/备注可改，分类已由标签设定）
  if (id === 'save') {
    var si = typeof st.editing === 'string' ? findIndex(st, st.editing) : -1;
    if (si >= 0) {
      var old = st.txns[si];
      st.txns[si] = {
        id: old.id, d: old.d, t: old.t,
        a: amount > 0 ? amount : old.a,
        c: old.c, n: note || old.n
      };
      rebuildMonth(st, old.d.slice(0, 7));
      st.editing = -1;
    }
    return render(st, today, settings);
  }
  // 编辑态：删除
  if (id === 'remove') {
    var ri = typeof st.editing === 'string' ? findIndex(st, st.editing) : -1;
    if (ri >= 0) {
      var removed = st.txns.splice(ri, 1)[0];
      rebuildMonth(st, removed.d.slice(0, 7));
      st.txns = prune(st.txns, today);
      st.editing = -1;
    }
    return render(st, today, settings);
  }

  // 录入态：点标签记账 / 金额框回车快记
  var type, cat;
  if (id && id.indexOf('e_') === 0) {
    type = 'expense';
    cat = getTags(settings, 'expense')[parseInt(id.slice(2), 10)];
  } else if (id && id.indexOf('i_') === 0) {
    type = 'income';
    cat = getTags(settings, 'income')[parseInt(id.slice(2), 10)];
  } else if (id === 'draft' || id === 'quick_add') {
    // 金额框回车快记：按当前模式归到「其他」，备注照常保存
    type = st.mode === 'income' ? 'income' : 'expense';
    cat = '其他';
  }
  if (type && amount > 0) {
    var uid = 'r' + st.nextId++;
    st.txns.push({
      id: uid, d: today, t: type,
      a: amount,
      c: String(cat || '其他').slice(0, 12),
      n: note
    });
    rebuildMonth(st, today.slice(0, 7));
    st.txns = prune(st.txns, today);
    var keys = Object.keys(st.months).sort();
    while (keys.length > 12) { delete st.months[keys.shift()]; }
    st.editing = -1;
    // 记账反馈：写入最近一笔，标记本次为"刚记账"（render 用 running 触发宿主清空金额草稿）
    st.lastSaved = { t: type, c: String(cat || '其他').slice(0, 12), a: amount };
    st.justSaved = true;
  }
  return render(st, today, settings);
}
