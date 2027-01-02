/* 岛仔计算器 · 独立状态页插件
 * 每次调用从头运行；表达式、精确结果、复制快照、按压反馈与历史记录都保存在返回的 storage 中。
 * 支持画布按键点击、画布内键盘输入算式回车计算，以及按压动画。
 * 内部精确值与显示文本分离；百分号按后缀运算（50% = 0.5）处理。
 * 设置项 name（名字）与 date（日期）用于页头显示；复制内容保留产生时的名字、日期和原式。
 */

var W = 387;
var OPS = "+-×÷";
var ANIM = { ms: 160, ease: "spring" };
var MAX_SAFE = 9007199254740991;

function loadState(input) {
  var s = input.storage || {};
  var c = s.copy && typeof s.copy === "object" ? s.copy : null;
  return {
    expr: typeof s.expr === "string" ? s.expr.slice(0, 80) : "0",
    exact: typeof s.exact === "string" ? s.exact.slice(0, 80) : "",
    justEval: !!s.justEval,
    error: typeof s.error === "string" ? s.error : "",
    repeatOp: typeof s.repeatOp === "string" ? s.repeatOp : "",
    repeatArg: typeof s.repeatArg === "string" ? s.repeatArg : "",
    flash: typeof s.flash === "string" ? s.flash : "",
    flashAt: typeof s.flashAt === "number" ? s.flashAt : 0,
    copy: c ? {
      name: typeof c.name === "string" ? c.name : "",
      date: typeof c.date === "string" ? c.date : "",
      expr: typeof c.expr === "string" ? c.expr : "",
      result: typeof c.result === "string" ? c.result : ""
    } : null,
    history: Array.isArray(s.history) ? s.history.slice(0, 5) : []
  };
}

/* 判断字符位置是否为二元运算符（排除一元负号与科学计数指数符号） */
function isOpAt(e, i) {
  var c = e.charAt(i);
  if (OPS.indexOf(c) < 0) return false;
  if (c === "-" && i > 0) {
    var prev = e.charAt(i - 1);
    if (prev === "e" || prev === "E") {
      if (i > 1 && e.charAt(i - 2) >= "0" && e.charAt(i - 2) <= "9") return false;
    }
    if (i === 0 || OPS.indexOf(prev) >= 0 || prev === "(") return false;
  }
  return true;
}

function splitExpr(e) {
  var opPos = -1;
  var start = 0;
  for (var i = 0; i < e.length; i++) {
    if (isOpAt(e, i)) {
      opPos = i;
      start = i + 1;
    }
  }
  return { opPos: opPos, tail: e.slice(start) };
}

function ulpOf(a) {
  var e = Math.floor(Math.log(a) / Math.LN2);
  var u = Math.pow(2, e - 52);
  return u > 0 ? u : 5e-324;
}

/* 内部精确数值：安全整数完整输出；小数仅规整二进制浮点尾差，绝不提前舍入有效整数 */
function exactNum(n) {
  if (n === "div0") return "不能除以 0";
  if (n === "overflow") return "数值超出计算范围";
  if (n === null || typeof n !== "number" || !isFinite(n)) return "错误";
  if (n === 0) return "0";
  var a = Math.abs(n);
  if (a <= MAX_SAFE && Math.floor(a) === a) return String(n);
  var tol = ulpOf(a) * 8;
  for (var p = 1; p <= 17; p++) {
    var s = String(Number(n.toPrecision(p)));
    var c = Number(s);
    if (c === n || Math.abs(c - n) <= tol) return s;
  }
  return String(n);
}

/* 显示用数值：过长时按需改用科学计数，绝不把非零小数静默舍入成 0 */
function dispNum(n) {
  var s = exactNum(n);
  if (s.length <= 18 || s === "错误" || s === "不能除以 0" || s === "数值超出计算范围") return s;
  return Number(s).toExponential(6)
    .replace(/(\.\d*?)0+e/, "$1e").replace(/\.e/, "e").replace("e+", "e");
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
    } else if (c === "%") {
      t.push("%");
      i++;
    } else if ((c >= "0" && c <= "9") || c === ".") {
      var j = i;
      var dots = 0;
      while (j < s.length && ((s.charAt(j) >= "0" && s.charAt(j) <= "9") || s.charAt(j) === ".")) {
        if (s.charAt(j) === ".") dots++;
        j++;
      }
      var seg = s.slice(i, j);
      if (dots > 1 || seg === ".") return null;
      if (j < s.length && (s.charAt(j) === "e" || s.charAt(j) === "E")) {
        var k = j + 1;
        if (k < s.length && (s.charAt(k) === "+" || s.charAt(k) === "-")) k++;
        var d0 = k;
        while (k < s.length && s.charAt(k) >= "0" && s.charAt(k) <= "9") k++;
        if (k === d0) return null;
        seg += s.slice(j, k);
        j = k;
      }
      var num = parseFloat(seg);
      if (!isFinite(num)) return null;
      t.push(num);
      i = j;
    } else {
      return null;
    }
  }
  return t;
}

function chk(v) {
  if (v === null || v === "div0" || v === "overflow") return v;
  if (!isFinite(v) || Math.abs(v) > MAX_SAFE) return "overflow";
  return v;
}

function calc(raw) {
  var t = tokenize(raw);
  if (!t || !t.length) return null;
  for (var i = 0; i < t.length; i++) {
    if (typeof t[i] === "number" && Math.abs(t[i]) > MAX_SAFE) return "overflow";
  }
  var p = 0;

  function primary() {
    if (p >= t.length) return null;
    var tk = t[p];
    if (tk === "+" || tk === "-") {
      p++;
      var v = value();
      if (v === null || v === "div0" || v === "overflow") return v;
      return chk(tk === "-" ? -v : v);
    }
    if (tk === "(") {
      p++;
      var inner = sum();
      if (inner === null || t[p] !== ")") return null;
      p++;
      return inner;
    }
    if (typeof tk === "number") {
      p++;
      return tk;
    }
    return null;
  }

  /* 百分号是后缀运算，优先级高于乘除：2/50% = 2/0.5 = 4 */
  function value() {
    var v = primary();
    if (v === null || v === "div0" || v === "overflow") return v;
    while (p < t.length && t[p] === "%") {
      p++;
      v = chk(v / 100);
      if (v === "overflow") return v;
    }
    return v;
  }

  function term() {
    var v = value();
    if (v === null || v === "div0" || v === "overflow") return v;
    while (p < t.length && (t[p] === "*" || t[p] === "/")) {
      var op = t[p++];
      var rhs = value();
      if (rhs === null || rhs === "div0" || rhs === "overflow") return rhs;
      if (op === "/" && rhs === 0) return "div0";
      v = chk(op === "*" ? v * rhs : v / rhs);
      if (v === "overflow") return v;
    }
    return v;
  }

  function sum() {
    var v = term();
    if (v === null || v === "div0" || v === "overflow") return v;
    while (p < t.length && (t[p] === "+" || t[p] === "-")) {
      var op = t[p++];
      var rhs = term();
      if (rhs === null || rhs === "div0" || rhs === "overflow") return rhs;
      v = chk(op === "+" ? v + rhs : v - rhs);
      if (v === "overflow") return v;
    }
    return v;
  }

  var res = sum();
  if (res === null || res === "div0" || res === "overflow") return res;
  if (p < t.length || !isFinite(res)) return null;
  return res;
}

function stripTrailing(e) {
  var sp = splitExpr(e);
  if (sp.tail === "" || sp.tail === "-") return sp.opPos >= 0 ? e.slice(0, sp.opPos) : "";
  if (sp.opPos >= 0 && e.charAt(e.length - 1) === "+") return e.slice(0, -1);
  return e;
}

/* 实时预览：除零与超出范围明确提示，无法求值时显示占位符而不是 0 */
function previewInfo(st) {
  if (st.error) return { text: st.error, isError: true };
  if (st.justEval) {
    return { text: dispNum(Number(st.exact)) || "0", isError: false };
  }
  var e = stripTrailing(st.expr);
  if (!e) return { text: "", isError: false };
  var val = calc(e);
  if (val === "div0") return { text: "不能除以 0", isError: true };
  if (val === "overflow") return { text: "数值超出计算范围", isError: true };
  if (val === null) return { text: "", isError: false };
  return { text: dispNum(val), isError: false };
}

function pretty(e) {
  var out = "";
  for (var i = 0; i < e.length; i++) {
    if (isOpAt(e, i)) out += " " + e.charAt(i) + " ";
    else out += e.charAt(i);
  }
  return out.trim();
}

function isNumLike(c) {
  return (c >= "0" && c <= "9") || c === "." || c === "%" || c === "e";
}

/* 把键盘输入规范化为内部算式：兼容 * / x − 全角符号与百分号后缀。
 * 不删除数字之间的空格，不静默截断超长输入，逗号一律拒绝并提示。
 * 宿主 TextEdit.char_limit(max:80) 会在粘贴时静默截断到 80 字符且不通知插件，
 * 因此键盘提交有效上限设为 79：收到 80 字符即视为可能被截断，直接拒绝。 */
function normalizeInput(s) {
  if (typeof s !== "string") return { expr: "", error: "算式有误" };
  if (s.length >= 80) return { expr: "", error: "算式过长，请缩短" };
  var out = "";
  var last = "";
  var pendingSpace = false;
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (c === "," || c === "，") return { expr: "", error: "不支持逗号" };
    if (c === " " || c === "\t") {
      if (out.length) pendingSpace = true;
      continue;
    }
    var mapped = "";
    if (c >= "0" && c <= "9") mapped = c;
    else if (c === "." || c === "+" || c === "-" || c === "(" || c === ")" || c === "%") mapped = c;
    else if (c === "e" || c === "E") mapped = "e";
    else if (c === "*" || c === "x" || c === "X" || c === "×" || c === "＊") mapped = "×";
    else if (c === "/" || c === "÷" || c === "／") mapped = "÷";
    else if (c === "＋") mapped = "+";
    else if (c === "－" || c === "−" || c === "—") mapped = "-";
    else if (c === "％") mapped = "%";
    else return { expr: "", error: "算式有误" };
    if (pendingSpace && isNumLike(last) && isNumLike(mapped)) {
      return { expr: "", error: "数字间不能有空格" };
    }
    pendingSpace = false;
    out += mapped;
    last = mapped;
  }
  if (out.length >= 80) return { expr: "", error: "算式过长，请缩短" };
  return { expr: out, error: "" };
}

/* 仅简单二元算式允许重复等号，避免 2*(3+4) 之后拼出 14+4) */
function simpleRepeat(clean) {
  var m = /^(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?%?)([+\-×÷])(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?%?)$/i.exec(clean);
  return m ? { op: m[2], arg: m[3] } : null;
}

/* 复制快照：名字与日期在产生时冻结，后续修改设置不会改写旧结果 */
function snapshot(st, settings, exprText, resultText) {
  st.copy = {
    name: settings.name || "我",
    date: settings.date || "",
    expr: exprText || "",
    result: resultText || ""
  };
}

function syncCopy(st, settings) {
  if (st.error) {
    st.copy = null;
    return;
  }
  if (st.justEval) {
    if (!st.copy) snapshot(st, settings, pretty(st.expr), dispNum(Number(st.exact)));
    return;
  }
  snapshot(st, settings, pretty(stripTrailing(st.expr) || st.expr || "0"), "");
}

function finish(st, clean, settings) {
  var val = calc(clean);
  if (val === null) {
    st.error = "算式有误";
    st.copy = null;
    return;
  }
  if (val === "div0") {
    st.error = "不能除以 0";
    st.copy = null;
    return;
  }
  if (val === "overflow") {
    st.error = "数值超出计算范围";
    st.copy = null;
    return;
  }
  var text = exactNum(val);
  var date = settings.date || "";
  st.history.unshift({ expr: pretty(clean), result: dispNum(val), exact: text, date: date });
  if (st.history.length > 5) st.history.length = 5;
  var rep = simpleRepeat(clean);
  st.repeatOp = rep ? rep.op : "";
  st.repeatArg = rep ? rep.arg : "";
  st.exact = text;
  st.expr = text;
  st.justEval = true;
  st.error = "";
  snapshot(st, settings, pretty(clean), dispNum(val));
}

function press(st, id, settings, form) {
  if (!id) return;
  if (id === "submit") {
    var rawInput = String((form && form.expr) || "");
    /* 先按未 trim 的原始长度拦截：宿主粘贴截断后可能留下结尾空格 */
    if (rawInput.length >= 80) {
      st.error = "算式过长，请缩短";
      st.copy = null;
      return;
    }
    var raw = rawInput.trim();
    if (!raw) return;
    var normRes = normalizeInput(raw);
    if (normRes.error) {
      st.error = normRes.error;
      st.copy = null;
      return;
    }
    var norm = normRes.expr;
    var val = calc(norm);
    if (val === null) {
      st.error = "算式有误";
      st.copy = null;
      return;
    }
    if (val === "div0" || val === "overflow") {
      st.error = val === "div0" ? "不能除以 0" : "数值超出计算范围";
      st.expr = norm;
      st.justEval = false;
      st.copy = null;
      return;
    }
    st.expr = norm;
    st.justEval = false;
    finish(st, norm, settings);
    return;
  }
  if (id === "clear") {
    st.expr = "0";
    st.exact = "";
    st.repeatOp = "";
    st.repeatArg = "";
    st.justEval = false;
    st.error = "";
  } else if (id === "back") {
    st.error = "";
    st.repeatOp = "";
    st.repeatArg = "";
    if (st.justEval) {
      st.expr = "0";
      st.exact = "";
      st.justEval = false;
    } else {
      var e = st.expr.slice(0, -1);
      var sp = splitExpr(e);
      if (sp.tail === "" && sp.opPos >= 0) e = e.slice(0, sp.opPos);
      else if (sp.tail === "-") e = e.slice(0, -1);
      st.expr = e || "0";
    }
  } else {
    st.error = "";

    if (id.charAt(0) === "d" && id.length === 2 && id.charAt(1) >= "0" && id.charAt(1) <= "9") {
      var digit = id.charAt(1);
      if (st.justEval) {
        st.expr = digit;
        st.exact = "";
        st.justEval = false;
      } else {
        var s = splitExpr(st.expr);
        if (s.tail === "0") {
          st.expr = st.expr.slice(0, -1) + digit;
        } else if (s.tail.length >= 16 || st.expr.length >= 80) {
          return;
        } else {
          st.expr += digit;
        }
      }
    } else if (id === "dot") {
      if (st.justEval) {
        st.expr = "0.";
        st.exact = "";
        st.justEval = false;
      } else {
        var sd = splitExpr(st.expr);
        if (sd.tail.indexOf(".") >= 0 || sd.tail.length >= 16) return;
        st.expr += sd.tail === "" ? "0." : ".";
      }
    } else if (id === "add" || id === "sub" || id === "mul" || id === "div") {
      var op = id === "add" ? "+" : id === "sub" ? "-" : id === "mul" ? "×" : "÷";
      if (st.expr.length >= 80) return;
      if (st.justEval) {
        st.expr = st.exact + op;
        st.justEval = false;
      } else {
        var so = splitExpr(st.expr);
        if (so.tail === "") {
          if (so.opPos >= 0) st.expr = st.expr.slice(0, so.opPos) + op;
          else st.expr = "0" + op;
        } else if (so.tail === "-" && so.opPos >= 0) {
          st.expr = st.expr.slice(0, so.opPos) + op;
        } else {
          st.expr += op;
        }
      }
    } else if (id === "sign") {
      if (st.justEval) {
        st.expr = st.exact.charAt(0) === "-" ? st.exact.slice(1) : "-" + st.exact;
        st.justEval = false;
      } else {
        var sg = splitExpr(st.expr);
        if (sg.tail === "" || sg.tail === "-") return;
        st.expr = st.expr.slice(0, sg.opPos + 1) + (sg.tail.charAt(0) === "-" ? sg.tail.slice(1) : "-" + sg.tail);
      }
    } else if (id === "percent") {
      if (st.expr.length >= 80) return;
      var spc = splitExpr(st.expr);
      if (st.justEval) {
        st.expr = st.exact + "%";
        st.justEval = false;
      } else if (spc.tail === "" || spc.tail === "-" || spc.tail.charAt(spc.tail.length - 1) === "%") {
        return;
      } else {
        st.expr += "%";
      }
    } else if (id === "eq") {
      if (st.justEval) {
        /* 复杂表达式不重复等号；简单二元式以精确值继续 */
        if (!st.repeatOp) return;
        var prev = calc(st.exact);
        if (prev === null || prev === "div0" || prev === "overflow" || typeof prev !== "number") return;
        st.expr = exactNum(prev) + st.repeatOp + st.repeatArg;
        st.justEval = false;
      }
      finish(st, stripTrailing(st.expr), settings);
      return;
    } else {
      return;
    }
  }
  syncCopy(st, settings);
}

function limitText(s, n) {
  var t = String(s || "").replace(/[\r\n\t]/g, " ").trim();
  return t ? t.slice(0, n) : "计算器";
}

function build(st, settings, nowMs) {
  var name = settings.name || "我";
  var date = settings.date || "";
  var info = previewInfo(st);
  var showMain = info.text || "—";
  var mainSize = showMain.length > 14 ? 17 : showMain.length > 10 ? 21 : 26;
  /* 复制内容绑定产生时的快照，错误状态不提供复制 */
  var copyText = "";
  if (st.copy && st.copy.expr && !st.error) {
    var c = st.copy;
    var body = c.expr + (c.result ? " = " + c.result : "");
    var head = [c.name, c.date].filter(Boolean).join(" · ");
    copyText = head ? head + "：" + body : body;
  }
  var nowSec = Math.floor((typeof nowMs === "number" ? nowMs : 0) / 1000);
  var flashing = st.flash && nowSec > 0 && nowSec - st.flashAt >= 0 && nowSec - st.flashAt < 2;
  var nodes = [];

  // 页头：名字与日期，右侧复制当前算式/结果
  nodes.push({ text: name + " · " + date, at: [8, 19], size: 12, fill: "$muted", max_width: 250 });
  nodes.push({ rect: [297, 2, 90, 24], r: 8, fill: "$track" });
  nodes.push({ text: "复制结果", at: [342, 18], size: 11, align: "center", fill: "$text" });
  nodes.push({
    rect: [297, 2, 90, 24], r: 8, fill: "#00000000",
    hover: { fill: "$accent", opacity: copyText ? 0.12 : 0.04, hint: copyText ? "复制结果" : "无可复制结果" },
    hit: copyText ? { copy: copyText } : undefined
  });

  // 键盘输入区（画布内输入框覆盖此处，支持直接敲算式回车计算）
  nodes.push({ rect: [8, 28, 371, 28], r: 8, fill: "$card", stroke: "$dim", width: 0.6 });

  // 显示屏：上行算式，下行实时结果（数字翻滚动画）
  nodes.push({ rect: [0, 62, W, 64], r: 12, fill: "$card" });
  nodes.push({ text: pretty(st.expr), at: [371, 86], size: 13, align: "right", fill: "$muted", max_width: 355, id: "expr", animate: ANIM });
  nodes.push({ text: showMain, at: [371, 118], size: mainSize, weight: 600, align: "right", fill: info.isError ? "#D66C52" : "$text", max_width: 355, id: "main", roll: true, animate: ANIM });

  // 4 × 5 键盘（收紧行高，为底部最近 5 笔记录留出空间）
  var keys = [
    ["clear", "C", "op"], ["sign", "±", "op"], ["percent", "%", "op"], ["div", "÷", "op"],
    ["d7", "7", "num"], ["d8", "8", "num"], ["d9", "9", "num"], ["mul", "×", "op"],
    ["d4", "4", "num"], ["d5", "5", "num"], ["d6", "6", "num"], ["sub", "−", "op"],
    ["d1", "1", "num"], ["d2", "2", "num"], ["d3", "3", "num"], ["add", "+", "op"],
    ["d0", "0", "num"], ["dot", ".", "num"], ["back", "⌫", "op"], ["eq", "=", "eq"]
  ];
  var kw = 86, kh = 30, gap = 5, x0 = 8, y0 = 126;
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var col = i % 4;
    var row = Math.floor(i / 4);
    var x = x0 + col * (kw + gap);
    var y = y0 + row * (kh + gap);
    var fill = k[2] === "eq" ? "$accent" : k[2] === "op" ? "$track" : "$card";
    var isFlash = flashing && st.flash === k[0];
    nodes.push({ rect: [x, y, kw, kh], r: 9, fill: fill, id: "bg-" + k[0], animate: ANIM });
    var labelNode = {
      text: k[1], at: [x + kw / 2, y + 21], size: 16, weight: 600, align: "center",
      fill: k[2] === "eq" ? "#FFFFFF" : "$text", id: "tx-" + k[0], animate: ANIM
    };
    if (isFlash) {
      labelNode.translate = [{ bind: "flash", map: [0, 1] }, { bind: "flash", map: [1, 0] }];
    }
    nodes.push(labelNode);
    nodes.push({ rect: [x, y, kw, kh], r: 9, fill: "#00000000", hover: { fill: "$accent", opacity: 0.12, hint: "按 " + k[1] }, hit: { action: k[0] } });
    if (isFlash) {
      nodes.push({ rect: [x, y, kw, kh], r: 9, fill: "$accent", opacity: { bind: "flash", map: [0.32, 0] }, id: "flash", animate: ANIM });
    }
  }

  // 底部：真实列出最近 5 笔记录，每条保留产生时的日期
  if (st.history.length) {
    for (var h = 0; h < st.history.length; h++) {
      var item = st.history[h];
      var line = (item.date ? item.date + "  " : "") + item.expr + " = " + item.result;
      nodes.push({ text: line, at: [8, 308 + h * 11], size: 9, fill: "$muted", max_width: 371 });
    }
  } else {
    nodes.push({ text: "点按键或敲键盘输入算式，回车计算", at: [8, 312], size: 10, fill: "$muted", max_width: 371 });
  }

  var canvas = { height: 358, nodes: nodes };
  if (flashing) canvas.binds = { flash: { progress: [st.flashAt, st.flashAt + 1] } };

  var labelText = "计算器 · " + (st.justEval ? pretty(st.expr) + " = " + (st.exact || showMain) : pretty(st.expr || "0"));
  if (labelText.length > 40) {
    labelText = "计算器 · " + (st.justEval ? "= " + (st.exact || showMain) : pretty(st.expr || "0"));
  }

  return {
    status: {
      state: "idle",
      label: limitText(labelText, 40),
      summary: limitText(name + " · " + date + " · 已记录 " + st.history.length + " 笔", 120),
      fields: [{ key: "expr", label: "算式", value: st.justEval ? "" : st.expr, max: 80 }],
      actions: [{ id: "submit", label: "计算" }]
    },
    canvas: canvas,
    storage: {
      expr: st.expr,
      exact: st.exact,
      justEval: st.justEval ? 1 : 0,
      error: st.error,
      repeatOp: st.repeatOp,
      repeatArg: st.repeatArg,
      flash: st.flash,
      flashAt: st.flashAt,
      copy: st.copy,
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
