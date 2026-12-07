// 高项记忆卡·开源版(代码 MIT;内容 = 内置原创样例 + 用户自行导入的卡包)
// 内容架构:
//   内置样例:清单 data 声明的 cards-sample.json(100 张原创考点卡),经 input.data 传入
//   B 通道:宿主「已安装→···→导入数据」备份 JSON,卡片直接写入 storage.cards
//   C 通道:授权 https 数据源(network.sources.pack),宿主 GET 后把文本喂给脚本,
//           ready 时解析校验并缓存进 storage.cards;此后断网照常复习
// 进度:storage.boxes(每卡 box/due)+ flipped + answered(按天重置),全部本地,无数据外发
// SDK 坑位(v0.6.74 实测):
//  1) action 必须返回完整画面(status+canvas+pinned),只回 storage 会"等待数据"到下一周期
//  2) 返回值无顶层 open/httpsPost;网络读取由宿主按 source.read 授权完成,脚本只收文本
//  3) canvas weight 为数值(u16),不是 'bold' 字符串;长文本用 clip+scroll 分组
//  4) 新卡无 due 字段时视为今日到期(reference 骨架 undefined<=today 恒 false,已修复)
var INTERVALS = [0, 1, 2, 4, 7, 15, 30];

function pad(n) { return n < 10 ? '0' + n : '' + n; }
function addDays(today, n) {
  var d = new Date(today + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function wrap(text, per) {
  var lines = [];
  var s = String(text || '');
  while (s.length > per) { lines.push(s.slice(0, per)); s = s.slice(per); }
  if (s) lines.push(s);
  return lines.slice(0, 40);
}
function touchDay(input, storage) {
  if (storage.day !== input.today) { storage.day = input.today; storage.answered = 0; }
}

// ---- C 通道:数据源摄取。签名比对,内容变化才 JSON.parse,省 30ms 预算 ----
function textSig(s) {
  var h = 0;
  for (var i = 0; i < s.length; i += 64) h = (h + s.charCodeAt(i) * (i + 1)) % 2147483647;
  return s.length + ':' + h;
}
function packSource(input) {
  return (input.sources && input.sources.pack) || input.source || null;
}
function ingest(input, storage) {
  var src = packSource(input);
  if (!src || src.status !== 'ready' || typeof src.text !== 'string' || !src.text) return;
  var sig = textSig(src.text);
  if (storage.packSig === sig && Array.isArray(storage.cards) && storage.cards.length) return;
  var parsed;
  try { parsed = JSON.parse(src.text); } catch (e) { storage.packError = 'JSON 解析失败'; return; }
  var arr = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.cards) ? parsed.cards : null);
  if (!arr || !arr.length) { storage.packError = '格式不符,需 cards 数组'; return; }
  var ok = [];
  for (var i = 0; i < arr.length && i < 2000; i++) {
    var c = arr[i];
    if (c && typeof c.id === 'string' && c.id && typeof c.front === 'string' && c.front && typeof c.back === 'string' && c.back) {
      ok.push({
        id: c.id.slice(0, 64),
        chapter: typeof c.chapter === 'string' ? c.chapter.slice(0, 32) : '',
        front: c.front.slice(0, 300),
        back: c.back.slice(0, 500)
      });
    }
  }
  if (!ok.length) { storage.packError = '无有效卡片'; return; }
  storage.cards = ok;
  storage.packSig = sig;
  storage.packVersion = (parsed && typeof parsed.version === 'number') ? parsed.version : 0;
  delete storage.packError;
}

// ---- 卡片合并:data 样例 ∪ storage 导入包,按 id 去重 ----
function loadCards(input, storage) {
  var all = [], seen = {};
  function push(arr) {
    for (var i = 0; i < arr.length; i++) {
      var c = arr[i];
      if (c && c.id && !seen[c.id]) { seen[c.id] = 1; all.push(c); }
    }
  }
  var data = input.data || {};
  Object.keys(data).forEach(function (k) {
    var arr = data[k];
    if (Array.isArray(arr)) push(arr);
    else if (arr && Array.isArray(arr.cards)) push(arr.cards);
  });
  if (Array.isArray(storage.cards)) push(storage.cards);
  return all;
}
function dueList(cards, boxes, today) {
  return cards.filter(function (c) {
    var b = boxes[c.id];
    var due = b ? b.due : (c.due || today); // 新卡默认今日到期
    return due <= today;
  }).sort(function (a, b) {
    var ba = boxes[a.id] ? boxes[a.id].box : (a.box || 0);
    var bb = boxes[b.id] ? boxes[b.id].box : (b.box || 0);
    return ba - bb;
  });
}
function boxOf(boxes, c) { return boxes[c.id] ? boxes[c.id].box : (c.box || 0); }

function render(input, storage, cards) {
  var boxes = storage.boxes || {};
  var due = dueList(cards, boxes, input.today);
  var cur = due[0] || null;
  var flipped = !!storage.flipped;
  var mastered = cards.filter(function (c) { return boxOf(boxes, c) >= 5; }).length;
  var imported = Array.isArray(storage.cards) && storage.cards.length > 0;

  var nodes = [
    { rect: [0, 0, 387, 190], r: 12, fill: '$card', hit: { action: 'flip' }, hover: { hint: flipped ? '点击看题目' : '点击翻面看答案' } },
    { text: cur ? (flipped ? '答案' : '题目') : '今日队列已清空', at: [16, 26], size: 12, fill: '$muted' }
  ];
  if (cur) {
    var body = flipped ? cur.back : cur.front;
    var lines = wrap(body, flipped ? 26 : 22);
    var tn = [];
    for (var i = 0; i < lines.length; i++) {
      tn.push({ text: lines[i], at: [16, 16 + i * 22], size: flipped ? 13 : 15, fill: '$text', weight: flipped ? 400 : 700 });
    }
    if (lines.length > 6) nodes.push({ clip: [0, 36, 387, 132], scroll: { axis: 'y', content: lines.length * 22 + 16 }, group: tn });
    else nodes = nodes.concat(tn.map(function (n, j) { return { text: n.text, at: [16, 52 + j * 22], size: n.size, fill: n.fill, weight: n.weight }; }));
    nodes.push({ text: '第' + boxOf(boxes, cur) + '盒 · 到期 ' + (boxes[cur.id] ? boxes[cur.id].due : (cur.due || input.today)), at: [16, 178], size: 11, fill: '$dim' });
  } else {
    nodes.push({ text: '全部复习完成', at: [16, 90], size: 18, fill: '$accent', weight: 700 });
    nodes.push({ text: '明天再来', at: [16, 120], size: 12, fill: '$muted' });
  }

  var note;
  if (storage.packError) {
    note = '数据源读取异常:' + storage.packError + '。当前使用已缓存内容或样例卡。';
  } else if (!imported) {
    note = '内置 100 张原创样例卡。导入完整 747 卡包:① 设置→插件→已安装→本插件→授权数据源,一键拉取;② 或在「已安装→···→导入数据」导入备份 JSON。导入后完全离线可用。';
  } else {
    note = '已导入卡包 v' + (storage.packVersion || 1) + '(' + storage.cards.length + ' 卡)。进度本地保存,离线可用;数据源更新后自动换包,进度保留。';
    var src = packSource(input);
    if (src && src.status === 'offline') note = '数据源暂不可达,使用本地缓存。' + note;
  }

  var out = {
    status: {
      state: 'running',
      label: '高项记忆卡',
      summary: cur ? (flipped ? '核对答案后选择认识/不认识' : '点击卡片翻面,或按「翻面」') : '今日复习队列已清空',
      note: note,
      metrics: [
        { label: '今日待复', value: String(due.length) },
        { label: '已熟记', value: String(mastered) },
        { label: '卡片总数', value: String(cards.length) },
        { label: '本次已答', value: String(storage.answered || 0) },
        { label: '卡包', value: imported ? storage.cards.length + ' 卡' : '样例' }
      ],
      actions: [
        { id: 'know', label: '认识' },
        { id: 'bad', label: '不认识' },
        { id: 'flip', label: flipped ? '看题目' : '翻面' }
      ]
    },
    canvas: { height: 190, nodes: nodes },
    pinned: { text: '待复', value: String(due.length) },
    storage: storage
  };
  if (input.supports_pinned_primary) out.pinned.primary = { view: 'review' };
  return out;
}

function refresh(input) {
  var storage = input.storage || {};
  touchDay(input, storage);
  ingest(input, storage);
  var cards = loadCards(input, storage);
  if (!cards.length) {
    return { status: { state: 'error', label: '高项记忆卡', summary: '卡片数据未加载' }, pinned: { text: '记忆卡', value: '错误' }, storage: storage };
  }
  return render(input, storage, cards);
}

function action(input) {
  var storage = input.storage || {};
  touchDay(input, storage);
  ingest(input, storage);
  var boxes = storage.boxes || {};
  var id = input.action && input.action.id;
  var cards = loadCards(input, storage);
  if (id === 'flip') {
    storage.flipped = !storage.flipped;
  } else if (id === 'know' || id === 'bad') {
    var cur = dueList(cards, boxes, input.today)[0];
    if (cur) {
      var box = id === 'know' ? Math.min(boxOf(boxes, cur) + 1, 6) : 1;
      boxes[cur.id] = { box: box, due: addDays(input.today, INTERVALS[box] || 1) };
      storage.boxes = boxes;
      storage.flipped = false;
      storage.answered = (storage.answered || 0) + 1;
    }
  }
  return render(input, storage, cards);
}
