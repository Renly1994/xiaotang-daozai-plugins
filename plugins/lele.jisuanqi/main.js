/* 岛仔计算器 · 独立状态页插件
 * 每次调用从头运行；表达式、结果与历史记录都保存在返回的 storage 中。
 * 支持画布按键点击、画布内键盘输入算式回车计算，以及按压动画。
 * 设置项 name（名字）与 date（日期）用于页头显示和结果复制。
 */

var W = 387;
var OPS = "+-×÷";
var ANIM = { ms: 160, ease: "spring" };

function loadState(input) {
  var s = input.storage || {};
  return {
    expr: typeof s.expr === "string" ? s.expr.slice(0, 60) : "0",
    justEval: !!s.justEval,
    error: typeof s.error === "string" ? s.error : "",
    repeatOp: typeof s.repeatOp === "string" ? s.repeatOp : "",
    repeatArg: typeof s.repeatArg === "string" ? s.repeatArg : "",
    flash: typeof s.flash === "string" ? s.flash : "",
    flashAt: typeof s.flashAt === "number" ? s.flashAt : 0,
    history: Array.isArray(s.history) ? s.history.slice(0, 5) : []
  };
}

function splitExpr(e) {
  var opPos = -1;
  var start = 0;
  for (var i = 0; i < e.length; i++) {
    var c = e.charAt(i);
    var unaryMinus = c === "-" && (i === 0 || OPS.indexOf(e.charAt(i - 1)) >= 0);
    if (!unaryMinus && OPS.indexOf(c) >= 0) {
      opPos = i;
      start = i + 1;
    }
  }
  return { opPos: opPos, tail: e.slice(start) };
}

function fmt(n) {
  if (n === "div0") return "不能除以 0";
  if (n === null || typeof n !== "number" || !isFinite(n)) return "错误";
  var v = Math.round(n * 1e10) / 1e10;
  if (Math.abs(v) >= 1e12) return String(v.toExponential(6)).replace("e+", "e");
  var s = String(v);
  if (s.length > 14) s = String(Number(v.toPrecision(12)));
  return s;
}

function tokenize(raw) {
  var s = String(raw || "").replace(/×/g, "*").replace(/÷/g, "/");
  var t = [];
  var i = 0;
  while (i < s.length) {
    var c = s.charAt(i);
    if (c === "+" || c === "-" || c === "*" || c === "/" || c === "(" || c === ")") {
      t.push(c);
      i++;
    } else if ((c >= "0" && c <= "9") || c === ".") {
      var j = i;
      while (j < s.length && ((s.charAt(j) >= "0" && s.charAt(j) <= "9") || s.charAt(j) === ".")) j++;
      var num = parseFloat(s.slice(i, j));
      if (!isFinite(num)) return null;
      t.push(num);
      i = j;
    } else {
      return null;
    }
  }
  return t;
}

function calc(raw) {
  var t = tokenize(raw);
  if (!t || !t.length) return null;
  var p = 0;

  function value() {
    if (p >= t.length) return null;
    var tk = t[p];
    if (tk === "+" || tk === "-") {
      p++;
      var v = value();
      if (v === null) return null;
      return tk === "-" ? -v : v;
    }
    if (tk === "(") {
      p++;
      var inner = sum();
      if (inner === null || inner === "div0" || t[p] !== ")") return null;
      p++;
      return inner;
    }
    if (typeof tk === "number") {
      p++;
      return tk;
    }
    return null;
  }

  function term() {
    var v = value();
    if (v === null || v === "div0") return v;
    while (p < t.length && (t[p] === "*" || t[p] === "/")) {
      var op = t[p++];
      var rhs = value();
      if (rhs === null || rhs === "div0") return rhs;
      if (op === "/" && rhs === 0) return "div0";
      v = op === "*" ? v * rhs : v / rhs;
    }
    return v;
  }

  function sum() {
    var v = term();
    if (v === null || v === "div0") return v;
    while (p < t.length && (t[p] === "+" || t[p] === "-")) {
      var op = t[p++];
      var rhs = term();
      if (rhs === null || rhs === "div0") return rhs;
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }

  var res = sum();
  if (res === null || res === "div0") return res;
  if (p < t.length || !isFinite(res)) return null;
  return res;
}

function stripTrailing(e) {
  var sp = splitExpr(e);
  if (sp.tail === "" || sp.tail === "-") return sp.opPos >= 0 ? e.slice(0, sp.opPos) : "";
  if (sp.opPos >= 0 && e.charAt(e.length - 1) === "+") return e.slice(0, -1);
  return e;
}

function previewOf(st) {
  var sp = splitExpr(st.expr);
  if (sp.opPos < 0) return st.expr;
  var val = calc(stripTrailing(st.expr));
  return val === null ? "" : fmt(val);
}

function pretty(e) {
  var out = "";
  for (var i = 0; i < e.length; i++) {
    var c = e.charAt(i);
    if (OPS.indexOf(c) >= 0 && !(c === "-" && (i === 0 || OPS.indexOf(e.charAt(i - 1)) >= 0))) {
      out += " " + c + " ";
    } else {
      out += c;
    }
  }
  return out.trim();
}

/* 把键盘输入规范化为内部算式：兼容 * / x − 全角符号与百分号 */
function normalizeInput(s) {
  var out = "";
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (c >= "0" && c <= "9") out += c;
    else if (c === "." || c === "+" || c === "-" || c === "(" || c === ")") out += c;
    else if (c === "*" || c === "x" || c === "X" || c === "×" || c === "＊") out += "×";
    else if (c === "/" || c === "÷" || c === "／") out += "÷";
    else if (c === "＋") out += "+";
    else if (c === "－" || c === "−" || c === "—") out += "-";
    else if (c === "%" || c === "％") out += "/100";
    else if (c === " " || c === "\t" || c === "," || c === "，") continue;
    else return null;
  }
  return out.slice(0, 60);
}

function finish(st, clean, settings) {
  var val = calc(clean);
  if (val === null || val === "div0") {
    st.error = val === "div0" ? "不能除以 0" : "算式不完整";
    return;
  }
  var text = fmt(val);
  var date = settings.date || "";
  st.history.unshift({ expr: pretty(clean), result: text, date: date });
  if (st.history.length > 5) st.history.length = 5;
  var sp = splitExpr(clean);
  if (sp.opPos >= 0) {
    st.repeatOp = clean.charAt(sp.opPos);
    st.repeatArg = sp.tail;
  } else {
    st.repeatOp = "";
    st.repeatArg = "";
  }
  st.expr = text;
  st.justEval = true;
  st.error = "";
}

function press(st, id, settings, form) {
  if (!id) return;
  if (id === "submit") {
    var raw = String((form && form.expr) || "").trim();
    if (!raw) return;
    var norm = normalizeInput(raw);
    if (!norm || !calc(norm)) {
      st.error = "算式有误";
      return;
    }
    st.expr = norm;
    st.justEval = false;
    finish(st, norm, settings);
    return;
  }
  if (id === "clear") {
    st.expr = "0";
    st.justEval = false;
    st.error = "";
    return;
  }
  if (id === "back") {
    st.error = "";
    if (st.justEval) {
      st.expr = "0";
      st.justEval = false;
      return;
    }
    var e = st.expr.slice(0, -1);
    var sp = splitExpr(e);
    if (sp.tail === "" && sp.opPos >= 0) e = e.slice(0, sp.opPos);
    else if (sp.tail === "-") e = e.slice(0, -1);
    st.expr = e || "0";
    return;
  }
  st.error = "";

  if (id.charAt(0) === "d" && id.length === 2 && id.charAt(1) >= "0" && id.charAt(1) <= "9") {
    var digit = id.charAt(1);
    if (st.justEval) {
      st.expr = digit;
      st.justEval = false;
      return;
    }
    var s = splitExpr(st.expr);
    if (s.tail === "0") {
      st.expr = st.expr.slice(0, -1) + digit;
    } else if (s.tail.length >= 12 || st.expr.length >= 60) {
      return;
    } else {
      st.expr += digit;
    }
    return;
  }

  if (id === "dot") {
    if (st.justEval) {
      st.expr = "0.";
      st.justEval = false;
      return;
    }
    var sd = splitExpr(st.expr);
    if (sd.tail.indexOf(".") >= 0 || sd.tail.length >= 12) return;
    st.expr += sd.tail === "" ? "0." : ".";
    return;
  }

  if (id === "add" || id === "sub" || id === "mul" || id === "div") {
    var op = id === "add" ? "+" : id === "sub" ? "-" : id === "mul" ? "×" : "÷";
    if (st.expr.length >= 60) return;
    if (st.justEval) {
      st.expr += op;
      st.justEval = false;
      return;
    }
    var so = splitExpr(st.expr);
    if (so.tail === "") {
      if (so.opPos >= 0) st.expr = st.expr.slice(0, so.opPos) + op;
      else st.expr = "0" + op;
    } else if (so.tail === "-" && so.opPos >= 0) {
      st.expr = st.expr.slice(0, so.opPos) + op;
    } else {
      st.expr += op;
    }
    return;
  }

  if (id === "sign") {
    var sg = splitExpr(st.expr);
    if (st.justEval) {
      st.expr = st.expr.charAt(0) === "-" ? st.expr.slice(1) : "-" + st.expr;
      st.justEval = false;
      return;
    }
    if (sg.tail === "" || sg.tail === "-") return;
    st.expr = st.expr.slice(0, sg.opPos + 1) + (sg.tail.charAt(0) === "-" ? sg.tail.slice(1) : "-" + sg.tail);
    return;
  }

  if (id === "percent") {
    var spc = splitExpr(st.expr);
    if (spc.tail === "" || spc.tail === "-") return;
    var n = parseFloat(spc.tail);
    if (!isFinite(n)) return;
    st.expr = st.expr.slice(0, spc.opPos + 1) + fmt(n / 100);
    st.justEval = false;
    return;
  }

  if (id === "eq") {
    if (st.justEval && st.repeatOp) {
      var prev = calc(st.expr);
      st.expr = fmt(prev) + st.repeatOp + st.repeatArg;
    }
    finish(st, stripTrailing(st.expr), settings);
  }
}

function build(st, settings, nowMs) {
  var name = settings.name || "我";
  var date = settings.date || "";
  var preview = st.error || previewOf(st);
  var showMain = preview || "0";
  var mainSize = showMain.length > 14 ? 18 : showMain.length > 10 ? 22 : 26;
  var last = st.history.length ? st.history[0] : null;
  var copyText = name + " · " + date + "：" + (last ? last.expr + " = " + last.result : pretty(st.expr));
  var nowSec = Math.floor((typeof nowMs === "number" ? nowMs : 0) / 1000);
  var flashing = st.flash && nowSec > 0 && nowSec - st.flashAt >= 0 && nowSec - st.flashAt < 2;
  var nodes = [];

  // 页头：名字与日期，右侧一键复制当前算式/结果
  nodes.push({ text: name + " · " + date, at: [8, 19], size: 12, fill: "$muted", max_width: 250 });
  nodes.push({ rect: [297, 2, 90, 24], r: 8, fill: "$track" });
  nodes.push({ text: "复制结果", at: [342, 18], size: 11, align: "center", fill: "$text" });
  nodes.push({ rect: [297, 2, 90, 24], r: 8, fill: "#00000000", hover: { fill: "$accent", opacity: 0.12, hint: "复制结果" }, hit: { copy: copyText } });

  // 键盘输入区（画布内输入框覆盖此处，支持直接敲算式回车计算）
  nodes.push({ rect: [8, 28, 371, 28], r: 8, fill: "$card", stroke: "$dim", width: 0.6 });

  // 显示屏：上行算式，下行实时结果（数字翻滚动画）
  nodes.push({ rect: [0, 62, W, 64], r: 12, fill: "$card" });
  nodes.push({ text: pretty(st.expr), at: [371, 86], size: 13, align: "right", fill: "$muted", max_width: 355, id: "expr", animate: ANIM });
  nodes.push({ text: showMain, at: [371, 118], size: mainSize, weight: 600, align: "right", fill: st.error ? "#D66C52" : "$text", max_width: 355, id: "main", roll: true, animate: ANIM });

  // 4 × 5 键盘
  var keys = [
    ["clear", "C", "op"], ["sign", "±", "op"], ["percent", "%", "op"], ["div", "÷", "op"],
    ["d7", "7", "num"], ["d8", "8", "num"], ["d9", "9", "num"], ["mul", "×", "op"],
    ["d4", "4", "num"], ["d5", "5", "num"], ["d6", "6", "num"], ["sub", "−", "op"],
    ["d1", "1", "num"], ["d2", "2", "num"], ["d3", "3", "num"], ["add", "+", "op"],
    ["d0", "0", "num"], ["dot", ".", "num"], ["back", "⌫", "op"], ["eq", "=", "eq"]
  ];
  var kw = 86, kh = 36, gap = 7, x0 = 8, y0 = 134;
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var col = i % 4;
    var row = Math.floor(i / 4);
    var x = x0 + col * (kw + gap);
    var y = y0 + row * (kh + gap);
    var fill = k[2] === "eq" ? "$accent" : k[2] === "op" ? "$track" : "$card";
    var isFlash = flashing && st.flash === k[0];
    nodes.push({ rect: [x, y, kw, kh], r: 10, fill: fill, id: "bg-" + k[0], animate: ANIM });
    var labelNode = {
      text: k[1], at: [x + kw / 2, y + 24], size: 18, weight: 600, align: "center",
      fill: k[2] === "eq" ? "#FFFFFF" : "$text", id: "tx-" + k[0], animate: ANIM
    };
    if (isFlash) {
      labelNode.translate = [{ bind: "flash", map: [0, 1] }, { bind: "flash", map: [1, 0] }];
    }
    nodes.push(labelNode);
    nodes.push({ rect: [x, y, kw, kh], r: 10, fill: "#00000000", hover: { fill: "$accent", opacity: 0.12, hint: "按 " + k[1] }, hit: { action: k[0] } });
    if (isFlash) {
      nodes.push({ rect: [x, y, kw, kh], r: 10, fill: "$accent", opacity: { bind: "flash", map: [0.32, 0] }, id: "flash", animate: ANIM });
    }
  }

  // 底部：最近一次记录
  var foot = last ? "上次 " + last.expr + " = " + last.result : "点按键或直接敲键盘输入";
  nodes.push({ text: foot, at: [8, 355], size: 10, fill: "$muted", max_width: 371 });

  var canvas = { height: 358, nodes: nodes };
  if (flashing) canvas.binds = { flash: { progress: [st.flashAt, st.flashAt + 1] } };

  return {
    status: {
      state: "idle",
      label: "计算器 · " + (last ? last.expr + " = " + last.result : "就绪"),
      summary: name + " · " + date + " · 已记录 " + st.history.length + " 笔",
      fields: [{ key: "expr", label: "算式", value: st.justEval ? "" : st.expr, max: 60 }],
      actions: [{ id: "submit", label: "计算" }]
    },
    canvas: canvas,
    storage: {
      expr: st.expr,
      justEval: st.justEval ? 1 : 0,
      error: st.error,
      repeatOp: st.repeatOp,
      repeatArg: st.repeatArg,
      flash: st.flash,
      flashAt: st.flashAt,
      history: st.history
    }
  };
}

function refresh(input) {
  input = input || {};
  var settings = input.settings || {};
  var act = input.action || {};
  var id = act.id ? String(act.id) : "";
  var st = loadState(input);
  if (id && id !== "submit") {
    st.flash = id;
    st.flashAt = Math.floor((typeof input.now === "number" ? input.now : 0) / 1000);
  }
  if (id) press(st, id, settings, act.form || {});
  return build(st, settings, input.now);
}

function action(input) {
  return refresh(input);
}
