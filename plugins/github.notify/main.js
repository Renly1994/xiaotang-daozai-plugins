// GitHub 通知 · 岛仔插件（api: 1 / runtime: js / owner: status）
// 两路数据，都通过插件授权里的经典令牌（notifications 作用域）调用：
//   1. GET https://api.github.com/notifications —— 未读通知
//   2. GET https://api.github.com/user/repos —— 自己名下的仓库（star / fork / 未关闭 issue）
// 仓库数会与上次快照比对，涨了就提醒，用来感知「有人来看我的仓库」。
// GitHub 的通知接口不支持细粒度令牌，见 README。

const W = 387;
const REFRESH_SECONDS = 60;
const MAX_PIN = 12;
const CACHE_VERSION = 2;

const ACCENT = "#6E40C9";
const GREEN = "#4FC08D";
const BLUE = "#4C8DF6";

const REASON = {
  mention: { label: "提及", color: "#9B7BF7" },
  team_mention: { label: "团队提及", color: "#9B7BF7" },
  assign: { label: "指派", color: "#4C8DF6" },
  review_requested: { label: "待评审", color: "#E8A15C" },
  approval_requested: { label: "待审批", color: "#E8A15C" },
  security_alert: { label: "安全", color: "#E05B4F" },
  author: { label: "我发起的", color: "#4FC08D" },
  comment: { label: "评论", color: "#5B8DEF" },
  state_change: { label: "状态", color: "#4FC08D" },
  subscribed: { label: "订阅", color: "#8A8A90" },
  manual: { label: "手动", color: "#8A8A90" },
  ci_activity: { label: "CI", color: "#4FC08D" },
  agent_session_finished: { label: "Copilot", color: "#4FC08D" }
};
// 设置里的「通知类型」复选框：一个开关管一类原因，开关全部关掉时退化成不筛选
const FILTER_GROUPS = [
  { key: "f_mention", reasons: ["mention", "team_mention"] },
  { key: "f_assign", reasons: ["assign", "review_requested", "approval_requested"] },
  { key: "f_security", reasons: ["security_alert"] },
  { key: "f_comment", reasons: ["comment", "state_change", "author"] },
  { key: "f_subscribe", reasons: ["subscribed", "manual", "ci_activity", "agent_session_finished"] }
];
// 这里列过的原因才知道该不该被关掉；GitHub 以后新增的原因不在表里，一律照常显示
const KNOWN_REASONS = FILTER_GROUPS.reduce(function (a, g) { return a.concat(g.reasons); }, []);

// ── 画布尺寸与间距（4 的倍数，单侧留白统一 12） ──
const HEAD_H = 36;
const LIST_TOP = 36;
const LIST_VIEW_H = 258;
const FOOT_Y = 300;
const CANVAS_H = 336;
const GUTTER = 12;
const ROW_N = 44;
const ROW_R = 48;
// 分页：列表只渲染当前页，控制整张画布的文字总量（宿主上限约 2000 字）
const PAGE_NOTIF = 8;
const PAGE_REPO = 6;

// ── 字号角色（只有 4 档：15 / 12 / 10 / 10，辅助信息也用 meta 档，靠字重和颜色分层） ──
const T_TITLE = 15;   // 页面标题
const T_ROW = 12;     // 行主信息
const T_META = 10;    // 行次信息、时间、计数
const T_BTN = 10;     // 按钮文字

function clip(s, n) {
  const arr = [...String(s ?? "").replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim()];
  return arr.length <= n ? arr.join("") : arr.slice(0, n - 1).join("") + "…";
}
function textW(s, size) {
  let w = 0;
  for (const ch of String(s ?? "")) {
    w += ch.codePointAt(0) > 0x2E7F ? size : size * 0.56;
  }
  return w;
}
// 画布文字不换行，按估算宽度手动折行，避免标题顶到右侧或被硬切。
function wrapWidth(s, size, maxWidth) {
  const arr = [...String(s ?? "")];
  const lines = [];
  let cur = "";
  let w = 0;
  for (const ch of arr) {
    const cw = ch.codePointAt(0) > 0x2E7F ? size : size * 0.56;
    if (w + cw > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
      w = cw;
    } else {
      cur += ch;
      w += cw;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}
function singleLine(v) {
  return String(v ?? "")
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function reasonMeta(reason) {
  return REASON[reason] || { label: "通知", color: "#8A8A90" };
}
// subject.type = 这条通知指向什么东西，和 reason（为什么找你）是两个维度，可以并存
const NOTIF_TYPE = {
  Issue: "Issue",
  PullRequest: "PR",
  Discussion: "讨论",
  Release: "Release",
  Commit: "提交",
  RepositoryVulnerabilityAlert: "安全告警",
  RepositoryDependabotAlertsThread: "Dependabot",
  CheckSuite: "CI",
  RepositoryInvitation: "邀请"
};
function typeLabel(t) {
  return NOTIF_TYPE[t] || "";
}
function num(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 10000) return String(Math.round(v / 1000) / 10) + "k";
  return String(Math.round(v));
}
// 通知接口只认经典令牌（notifications 作用域）：细粒度令牌会返回
// 「Resource not accessible by personal access token」。这条 403 在通知和仓库两个接口都会出现，
// 所以文案不写死某一个接口，交给画布里的两步指引去说清勾哪个 scope。
function friendlyError(msg) {
  const m = String(msg || "");
  if (/not accessible by personal access token|resource not accessible/i.test(m)) {
    return { msg: "令牌缺少权限：需要经典令牌并勾选 notifications（读私有仓库才需要 repo）", kind: "scope" };
  }
  if (/bad credentials/i.test(m)) return { msg: "令牌无效，请检查 GitHub 令牌", kind: "token" };
  if (/rate limit/i.test(m)) return { msg: "请求过于频繁，稍后再试", kind: "network" };
  if (/not found/i.test(m)) return { msg: "请求地址不存在", kind: "network" };
  return { msg: m, kind: "" };
}
// 通知 → 网页链接：优先 subject.latest_comment_url，其次把 API 地址转成网页地址。
function resolveUrl(n) {
  const subject = n && n.subject ? n.subject : {};
  const latest = singleLine(subject.latest_comment_url);
  if (latest.startsWith("https://github.com/")) return latest.split("#")[0];
  const api = singleLine(subject.url);
  if (api.startsWith("https://api.github.com/repos/")) {
    let web = "https://github.com/" + api.slice("https://api.github.com/repos/".length);
    web = web.replace("/pulls/", "/pull/");
    return web.split("#")[0];
  }
  const html = n && n.repository ? singleLine(n.repository.html_url) : "";
  if (html.startsWith("https://github.com/")) return html;
  const repo = n && n.repository ? singleLine(n.repository.full_name) : "";
  return repo ? "https://github.com/" + repo : "https://github.com/";
}
function relTime(iso, now) {
  const ms = Date.parse(String(iso || ""));
  if (!Number.isFinite(ms)) return "";
  const diff = Math.max(0, (Number(now) || Date.now()) - ms);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return min + " 分钟前";
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + " 小时前";
  if (hr < 48) return "昨天";
  const d = new Date(ms);
  return String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function parseNotifs(src) {
  if (!src || typeof src.text !== "string" || !src.text.trim()) return { items: [], message: "" };
  let json;
  try {
    json = JSON.parse(src.text.replace(/^\uFEFF/, ""));
  } catch (e) {
    return { items: [], message: "返回格式异常" };
  }
  if (Array.isArray(json)) {
    const items = [];
    for (const n of json) {
      if (!n || !n.subject) continue;
      const reason = String(n.reason || "subscribed");
      const title = singleLine(n.subject.title);
      if (!title) continue;
      items.push({
        id: String(n.id || title),
        title: title,
        repo: singleLine(n.repository && n.repository.full_name) || "GitHub",
        reason: reason,
        type: singleLine(n.subject.type),
        time: String(n.updated_at || ""),
        url: resolveUrl(n)
      });
    }
    items.sort(function (a, b) { return a.time < b.time ? 1 : a.time > b.time ? -1 : 0; });
    return { items: items, message: "" };
  }
  const msg = singleLine(json.message);
  return { items: [], message: msg || "获取失败" };
}

function parseRepos(src) {
  if (!src || typeof src.text !== "string" || !src.text.trim()) return { items: [], message: "" };
  let json;
  try {
    json = JSON.parse(src.text.replace(/^\uFEFF/, ""));
  } catch (e) {
    return { items: [], message: "返回格式异常" };
  }
  if (!Array.isArray(json)) {
    return { items: [], message: singleLine(json.message) || "获取失败" };
  }
  const items = [];
  for (const r of json) {
    if (!r || !r.full_name) continue;
    const full = singleLine(r.full_name);
    items.push({
      full: full,
      name: singleLine(r.name) || full,
      stars: Number(r.stargazers_count) || 0,
      forks: Number(r.forks_count) || 0,
      issues: Number(r.open_issues_count) || 0,
      pushed: String(r.pushed_at || r.updated_at || ""),
      url: singleLine(r.html_url) || "https://github.com/" + full,
      priv: !!r.private,
      fork: !!r.fork
    });
  }
  items.sort(function (a, b) {
    if (b.stars !== a.stars) return b.stars - a.stars;
    return a.pushed < b.pushed ? 1 : a.pushed > b.pushed ? -1 : 0;
  });
  return { items: items, message: "" };
}

function collect(input) {
  const settings = input.settings || {};
  const sources = input.sources || {};
  const storage = input.storage || {};
  const now = Number(input.now) || Date.now();
  // 复选框：勾了哪几类就留哪几类；一个都没勾（或全关）时不筛选，避免面板突然全空
  let allowed = [];
  for (const g of FILTER_GROUPS) {
    if (String(settings[g.key] ?? "true") !== "false") allowed = allowed.concat(g.reasons);
  }
  const filter = allowed.length ? allowed : null;
  const maxItems = Math.min(50, Math.max(1, Number(settings.max_items) || 30));
  const maxRepos = Math.min(20, Math.max(1, Number(settings.max_repos) || 8));

  const nSrc = sources.notifications || {};
  const rSrc = sources.repos || {};

  let allRaw = [];
  let all = [];
  let error = "";
  let errorKind = "";
  if (nSrc.status === "ready") {
    const p = parseNotifs(nSrc);
    if (p.message) {
      const fe = friendlyError(p.message);
      error = fe.msg; errorKind = fe.kind;
    } else {
      allRaw = p.items;
    }
  } else if (nSrc.status === "unconfigured") {
    error = "请先在插件授权里填写 GitHub 令牌";
    errorKind = "noToken";
  } else {
    const p = parseNotifs(nSrc);
    if (p.items.length) {
      allRaw = p.items;
    } else {
      const fe = friendlyError(p.message);
      error = fe.msg || "网络异常，点刷新重试";
      errorKind = fe.kind || "network";
    }
  }
  // 过滤只影响展示，不影响 seen 去重（见 refresh）；未知 reason 一律放行，避免漏掉新类型
  all = filter
    ? allRaw.filter(function (it) { return KNOWN_REASONS.indexOf(it.reason) < 0 || filter.indexOf(it.reason) >= 0; })
    : allRaw;

  let stale = false;
  // 暂时性故障（网络/格式异常/未知错误）回退缓存；撤权/无效凭据/成功空结果不回退，避免泄露旧账号私有数据
  if (!all.length && error && errorKind !== "noToken" && errorKind !== "scope" && errorKind !== "token") {
    const cached = storage.items;
    if (Array.isArray(cached) && cached.length && storage.v === CACHE_VERSION) {
      all = cached;
      stale = true;
    }
  }

  let repos = [];
  let repoError = "";
  let repoErrorKind = "";
  const repoText = typeof rSrc.text === "string" ? rSrc.text : "";
  if (rSrc.status === "ready") {
    const p = parseRepos(rSrc);
    if (p.message) {
      const fe = friendlyError(p.message);
      repoError = fe.msg; repoErrorKind = fe.kind;
    } else {
      repos = p.items;
    }
  } else if (rSrc.status === "unconfigured") {
    repoError = error || "请先在插件授权里填写 GitHub 令牌";
    repoErrorKind = error ? errorKind : "noToken";
  } else if (rSrc.status) {
    const p = parseRepos(rSrc);
    repos = p.items;
    if (!repos.length) { repoError = "网络异常，点刷新重试"; repoErrorKind = "network"; }
  }

  let repoStale = false;
  // 同样只对暂时性故障回退；成功空结果（名下无仓库）和撤权都不回退
  if (!repos.length && repoError && repoErrorKind !== "noToken" && repoErrorKind !== "scope" && repoErrorKind !== "token"
      && Array.isArray(storage.repoList) && storage.repoList.length && storage.v === CACHE_VERSION) {
    repos = storage.repoList;
    repoStale = true;
  }
  // 接口正常返回空数组 = 名下没有仓库，是合法空状态，不算错误，交给空状态文案
  if (!repos.length && !repoError && !repoText.trim()) {
    repoError = "仓库接口没有返回数据，点刷新重试";
    repoErrorKind = "network";
  }

  // ── 「不监控的仓库」：owner/repo 逗号分隔，默认 "-" 表示不过滤 ──
  const muteRaw = String(settings.mute_repos || "").toLowerCase().trim();
  if (muteRaw && muteRaw !== "-") {
    const muted = muteRaw.split(/[,，、\s]+/).filter(function (s) { return s; });
    if (muted.length) {
      repos = repos.filter(function (r) { return muted.indexOf(r.full.toLowerCase()) < 0; });
    }
  }

  // ── 列表 / 详情双视图：点列表条目进入画布内详情页（参照 jackson.github-feed） ──
  let tab = storage.tab === "repo" ? "repo" : storage.tab === "notif" ? "notif" : "";
  const actionId = input.action && input.action.id ? String(input.action.id) : "";
  if (actionId === "tab-notif") tab = "notif";
  else if (actionId === "tab-repo") tab = "repo";
  if (!tab) tab = all.length ? "notif" : (repos.length ? "repo" : "notif");
  // 仓库那边空着但通知有内容时，别让用户停在空栏目上
  if (tab === "repo" && !repos.length && all.length) tab = "notif";
  const notifList = all.slice(0, maxItems);
  const repoList = repos.slice(0, maxRepos);
  let view = storage.view === "detail" ? "detail" : "list";
  let kind = storage.kind === "repo" ? "repo" : "notif";
  let sel = 0;
  if (view === "detail" && storage.selKey) {
    const arr = kind === "repo" ? repoList : notifList;
    for (let i = 0; i < arr.length; i++) {
      const key = kind === "repo" ? arr[i].full : arr[i].id;
      if (key === storage.selKey) { sel = i; break; }
    }
  }
  if (actionId === "back") {
    view = "list";
  } else if (actionId.indexOf("open-notif-") === 0) {
    const idx = Number(actionId.slice(11));
    if (Number.isFinite(idx) && notifList[idx]) { kind = "notif"; sel = idx; view = "detail"; }
  } else if (actionId.indexOf("open-repo-") === 0) {
    const idx = Number(actionId.slice(10));
    if (Number.isFinite(idx) && repoList[idx]) { kind = "repo"; sel = idx; view = "detail"; }
  } else if (view === "detail" && actionId === "prev") {
    sel = Math.max(0, sel - 1);
  } else if (view === "detail" && actionId === "next") {
    sel = sel + 1;
  }
  if (view === "detail") {
    const arr = kind === "repo" ? repoList : notifList;
    if (!arr.length) view = "list";
    else {
      if (sel < 0) sel = 0;
      if (sel > arr.length - 1) sel = arr.length - 1;
    }
  }

  // ── 分页：列表只渲染当前页，控制整张画布的文字总量，未读总数仍看 all.length ──
  let notifPage = Math.max(0, Number(storage.notifPage) || 0);
  let repoPage = Math.max(0, Number(storage.repoPage) || 0);
  if (actionId === "prev-page") { if (tab === "notif") notifPage--; else repoPage--; }
  else if (actionId === "next-page") { if (tab === "notif") notifPage++; else repoPage++; }
  const notifPages = Math.max(1, Math.ceil(notifList.length / PAGE_NOTIF));
  const repoPages = Math.max(1, Math.ceil(repoList.length / PAGE_REPO));
  notifPage = Math.min(Math.max(0, notifPage), notifPages - 1);
  repoPage = Math.min(Math.max(0, repoPage), repoPages - 1);
  const pageNotifs = notifList.slice(notifPage * PAGE_NOTIF, notifPage * PAGE_NOTIF + PAGE_NOTIF);
  const pageRepos = repoList.slice(repoPage * PAGE_REPO, repoPage * PAGE_REPO + PAGE_REPO);

  return {
    settings: settings, storage: storage, now: now,
    maxItems: maxItems, maxRepos: maxRepos,
    all: all, allRaw: allRaw, shown: notifList, unread: all.length,
    repos: repos, repoError: repoError, repoErrorKind: repoErrorKind, repoStale: repoStale,
    error: error, errorKind: errorKind, stale: stale,
    notifOk: nSrc.status === "ready" && !error,
    repoOk: rSrc.status === "ready" && !repoError,
    view: view, kind: kind, sel: sel, tab: tab,
    notifPage: notifPage, repoPage: repoPage,
    notifPages: notifPages, repoPages: repoPages,
    pageNotifs: pageNotifs, pageRepos: pageRepos
  };
}

// 与上次快照比对，得出 star / fork / 未关闭 issue 的增量
function diffRepos(repos, snap) {
  const out = [];
  for (const r of repos) {
    const prev = snap && snap[r.full];
    if (!prev) continue;
    const ds = r.stars - (Number(prev.s) || 0);
    const df = r.forks - (Number(prev.f) || 0);
    const di = r.issues - (Number(prev.i) || 0);
    if (ds > 0 || df > 0 || di > 0) {
      out.push({ repo: r, ds: ds, df: df, di: di, weight: ds * 3 + df * 2 + di });
    }
  }
  out.sort(function (a, b) { return b.weight - a.weight; });
  return out;
}
function deltaText(d) {
  const parts = [];
  if (d.ds > 0) parts.push("★+" + d.ds);
  if (d.df > 0) parts.push("Fork+" + d.df);
  // 和列表里的计数同口径：open_issues 含 PR，所以一处写 Issue+PR，另一处也写 Issue+PR
  if (d.di > 0) parts.push("Issue+PR+" + d.di);
  return parts.join(" ");
}
// 刘海/状态页的短摘要：只取第一个非零维度，避免出现 "★+0" 这种错误文案
function deltaShort(d) {
  if (d.ds > 0) return "★+" + d.ds;
  if (d.df > 0) return "Fork+" + d.df;
  if (d.di > 0) return "Issue+PR+" + d.di;
  return "★+1";
}

function text(value, x, y, size, options) {
  return Object.assign({ text: String(value), at: [x, y], size: size }, options || {});
}
function rect(x, y, w, h, r, fill, options) {
  return Object.assign({ rect: [x, y, w, h], r: r, fill: fill }, options || {});
}
function circle(x, y, r, fill) {
  return { circle: [x, y, r], fill: fill };
}
function line(x1, y1, x2, y2, width, color) {
  return { line: [x1, y1, x2, y2], width: width, stroke: color, fill: color };
}
// 把一个节点整体下移 dy（组内坐标都是画布绝对坐标）
function shiftY(node, dy) {
  const out = Object.assign({}, node);
  if (out.text !== undefined) out.at = [out.at[0], out.at[1] + dy];
  else if (out.rect) out.rect = [out.rect[0], out.rect[1] + dy, out.rect[2], out.rect[3]];
  else if (out.circle) out.circle = [out.circle[0], out.circle[1] + dy, out.circle[2]];
  else if (out.line) out.line = [out.line[0], out.line[1] + dy, out.line[2], out.line[3] + dy];
  return out;
}

// 通知原因解释：光看「提及 / 订阅」这类标签，用户不知道为什么会收到这条
const REASON_HINT = {
  mention: "有人在评论或 PR 里 @ 了你",
  team_mention: "有人 @ 了你所在的团队",
  assign: "有人把 Issue 或 PR 指派给你",
  review_requested: "有人请求你评审这个 Pull Request",
  approval_requested: "有人请求你审批这次部署",
  security_alert: "仓库触发了安全告警",
  author: "你发起的内容有了新动态",
  comment: "你参与的 Issue 或 PR 有新评论",
  state_change: "Issue 或 PR 的状态变了",
  subscribed: "你关注或参与过的会话有新动态",
  ci_activity: "仓库的 CI 跑完了",
  manual: "你手动订阅了这个会话",
  agent_session_finished: "Copilot 任务已经结束"
};
function reasonHint(reason) {
  return REASON_HINT[reason] || "这个会话有新动态";
}

// ── 画布内详情页：返回 / 上一条 / 下一条 / 在 GitHub 打开 ──
function detailCanvas(state) {
  const kind = state.kind === "repo" ? "repo" : "notif";
  const list = kind === "repo" ? state.repos.slice(0, state.maxRepos) : state.shown;
  const item = list[state.sel];
  const total = Math.max(1, list.length);
  const nodes = [
    rect(GUTTER, 8, 68, 24, 8, "$track", { hover: { fill: "$card" }, hit: { action: "back" } }),
    text("‹ 返回", GUTTER + 34, 24, T_BTN, { align: "center", weight: 600, fill: "$text" }),
    text(kind === "notif" ? "通知详情" : "仓库详情", 92, 24, T_TITLE, { weight: 700, fill: "$text", max_width: 180 }),
    text(state.sel + 1 + " / " + total, W - GUTTER, 24, T_META, { align: "right", fill: "$muted" }),
    line(GUTTER, 44, W - GUTTER, 44, 1, "$track")
  ];
  if (!item) {
    nodes.push(text("没有可显示的内容", W / 2, 140, T_ROW, { align: "center", fill: "$muted" }));
    return { height: CANVAS_H, nodes: nodes };
  }

  if (kind === "notif") {
    const meta = reasonMeta(item.reason);
    const lines = wrapWidth(item.title, T_TITLE, W - GUTTER * 2);
    for (let i = 0; i < lines.length; i++) {
      nodes.push(text(lines[i], GUTTER, 74 + i * 22, T_TITLE, { weight: 700, fill: "$text", max_width: W - GUTTER * 2 }));
    }
    let fy = 74 + (lines.length - 1) * 22 + 30;
    nodes.push(text(clip(item.repo, 46), GUTTER, fy, T_META, { fill: "$muted", max_width: 240 }));
    const dType = typeLabel(item.type);
    if (dType) {
      nodes.push(text(dType, W - GUTTER, fy, T_META,
        { align: "right", weight: 700, fill: item.type === "PullRequest" ? BLUE : "$muted" }));
    }
    fy += 22;
    nodes.push(circle(GUTTER + 2, fy + 5, 3.5, meta.color));
    nodes.push(text(meta.label, GUTTER + 13, fy + 9, T_META, { weight: 700, fill: meta.color, max_width: 96 }));
    nodes.push(text(relTime(item.time, state.now), GUTTER + 13 + Math.max(30, textW(meta.label, T_META)) + 10, fy + 9, T_META, { fill: "$muted" }));
    fy += 20;
    nodes.push(line(GUTTER, fy + 6, W - GUTTER, fy + 6, 1, "$track"));
    const hint = reasonHint(item.reason) + "。点下方「在 GitHub 打开」看原文并回复，读完这条会从这里消失。";
    const hl = wrapWidth(hint, T_META, W - GUTTER * 2);
    for (let i = 0; i < Math.min(hl.length, 4); i++) {
      nodes.push(text(hl[i], GUTTER, fy + 34 + i * 18, T_META, { fill: "$muted", max_width: W - GUTTER * 2 }));
    }
  } else {
    const nameText = clip(item.name, 26);
    nodes.push(text(nameText, GUTTER, 80, T_TITLE, { weight: 700, fill: "$text", max_width: 210 }));
    if (item.fork) {
      nodes.push(text("fork", GUTTER + Math.min(textW(nameText, T_TITLE), 210) + 8, 80, T_META, { weight: 700, fill: BLUE }));
    }
    nodes.push(text(clip(item.full, 44), GUTTER, 100, T_META, { fill: "$muted", max_width: 260 }));
    nodes.push(text(item.priv ? "私有仓库" : "公开仓库", W - GUTTER, 100, T_META, { align: "right", fill: "$muted" }));
    nodes.push(line(GUTTER, 116, W - GUTTER, 116, 1, "$track"));

    // 三个指标并排：数值用标题字号，标签压在下面，扫一眼就知道仓库体量
    const stats = [
      { label: "星标", value: num(item.stars) },
      { label: "Fork", value: num(item.forks) },
      { label: "Issue+PR", value: num(item.issues) }
    ];
    for (let i = 0; i < stats.length; i++) {
      const sx = GUTTER + i * 118;
      nodes.push(text(stats[i].value, sx, 148, T_TITLE, { weight: 700, fill: "$text" }));
      nodes.push(text(stats[i].label, sx, 166, T_META, { fill: "$muted" }));
    }
    nodes.push(line(GUTTER, 184, W - GUTTER, 184, 1, "$track"));
    nodes.push(text("最近推送 " + relTime(item.pushed, state.now), GUTTER, 208, T_META, { fill: "$muted" }));
    const hint = wrapWidth("星标、Fork、Issue 有变化时，列表里会标绿并弹一条提醒。", T_META, W - GUTTER * 2);
    for (let i = 0; i < hint.length; i++) {
      nodes.push(text(hint[i], GUTTER, 230 + i * 18, T_META, { fill: "$muted", max_width: W - GUTTER * 2 }));
    }
  }

  const footer = FOOT_Y;
  const link = item.url || "";
  if (link) {
    nodes.push(rect(GUTTER, footer, 132, 24, 8, ACCENT, { hover: { fill: "#5B34A8" }, hit: { open: link } }));
    nodes.push(text("在 GitHub 打开", GUTTER + 66, footer + 16, T_BTN, { align: "center", weight: 600, fill: "#FFFFFF" }));
  }
  const hasPrev = state.sel > 0;
  const hasNext = state.sel < total - 1;
  nodes.push(rect(152, footer, 74, 24, 8, "$track", hasPrev ? { hover: { fill: "$card" }, hit: { action: "prev" } } : {}));
  nodes.push(text("上一条", 189, footer + 16, T_BTN, { align: "center", fill: hasPrev ? "$text" : "$dim" }));
  nodes.push(rect(234, footer, 74, 24, 8, "$track", hasNext ? { hover: { fill: "$card" }, hit: { action: "next" } } : {}));
  nodes.push(text("下一条", 271, footer + 16, T_BTN, { align: "center", fill: hasNext ? "$text" : "$dim" }));
  nodes.push(rect(316, footer, 59, 24, 8, "$track", { hover: { fill: "$card" }, hit: { action: "refresh" } }));
  nodes.push(text("刷新", 345.5, footer + 16, T_BTN, { align: "center", weight: 600, fill: "$text" }));

  return { height: CANVAS_H, nodes: nodes };
}

function buildCanvas(state) {
  if (state.view === "detail") return detailCanvas(state);
  const totalStars = state.repos.reduce(function (s, r) { return s + r.stars; }, 0);
  const nodes = [text("GitHub", GUTTER, 23, T_TITLE, { weight: 700, fill: "$text" })];

  // 头部＝分段导航：通知 / 仓库各占满整屏，谁都不会被对方挤出可视区
  const tab = state.tab === "repo" ? "repo" : "notif";
  const segs = [
    { key: "notif", label: "通知 " + state.unread },
    { key: "repo", label: "仓库 " + state.repos.length }
  ];
  let sx = 76;
  for (const s of segs) {
    const sw = textW(s.label, T_META) + 20;
    const on = s.key === tab;
    nodes.push(text(s.label, sx + 10, 24, T_META, { weight: 700, fill: on ? "$text" : "$muted" }));
    if (on) nodes.push(line(sx + 8, 34, sx + sw - 8, 34, 2, ACCENT));
    nodes.push(rect(sx, 6, sw, 28, 6, "#00000000", { hover: { fill: "$card" }, hit: { action: "tab-" + s.key } }));
    sx += sw + 6;
  }
  nodes.push(line(0, HEAD_H, W, HEAD_H, 1, "$track"));

  const rows = [];
  let y = 0;

  const errMsg = state.error || state.repoError;
  const errKind = state.error ? state.errorKind : state.repoErrorKind;
  const listIsEmpty = tab === "notif" ? !state.shown.length : !state.repos.length;
  if (listIsEmpty) {
    // 空/错状态跟着当前分段走，只喊一次
    const noToken = errKind === "noToken";
    const scopeIssue = errKind === "scope";
    const tokenIssue = errKind === "token";
    if (errMsg) {
      nodes.push(text("获取失败", W / 2, 74, T_TITLE, { align: "center", weight: 700, fill: "$text" }));
      const rl = wrapWidth(errMsg, T_META, W - GUTTER * 4);
      for (let i = 0; i < Math.min(rl.length, 2); i++) {
        nodes.push(text(rl[i], W / 2, 98 + i * 18, T_META, { align: "center", fill: "#E05B4F", max_width: W - GUTTER * 4 }));
      }

      // 两步指引：告诉用户去哪、勾什么，而不是只说「请换经典令牌」
      const steps = noToken
        ? ["点下面的按钮在 GitHub 建一个经典令牌（Tokens classic）",
           "勾选 notifications 后复制，填进插件授权，再点「测试连接」"]
        : scopeIssue
          ? ["打开 GitHub → Settings → Developer settings → Tokens (classic)",
             "勾选 notifications（要读私有仓库再补 repo），复制后填回插件授权"]
          : tokenIssue
            ? ["在插件授权里重新填写 GitHub 令牌（ghp_ 开头）",
               "确认令牌没被吊销或过期，然后点下面的按钮重试"]
            : ["检查网络或代理能否访问 api.github.com",
               "稍等片刻点下面的按钮重试，抓取失败会沿用上次缓存"];
      let gy = 98 + Math.min(rl.length, 2) * 18 + 16;
      for (let i = 0; i < steps.length; i++) {
        const sl = wrapWidth(steps[i], T_META, W - GUTTER * 2 - 18);
        nodes.push(text(String(i + 1), GUTTER, gy + 12, T_META, { weight: 700, fill: ACCENT }));
        for (let j = 0; j < Math.min(sl.length, 2); j++) {
          nodes.push(text(sl[j], GUTTER + 14, gy + 12 + j * 17, T_META, { fill: "$muted", max_width: W - GUTTER * 2 - 14 }));
        }
        gy += Math.min(sl.length, 2) * 17 + 8;
      }

      // 令牌问题直接给一个建令牌的深链（scope 已预勾），省掉翻四层设置
      if (noToken || scopeIssue || tokenIssue) {
        gy += 6;
        nodes.push(rect(GUTTER, gy, 150, 26, 8, ACCENT,
          { hover: { fill: "#5B34A8" }, hit: { open: "https://github.com/settings/tokens/new?scopes=notifications&description=Daozai" } }));
        nodes.push(text("打开令牌创建页", GUTTER + 75, gy + 17, T_BTN, { align: "center", weight: 600, fill: "#FFFFFF" }));
      }
    } else if (tab === "notif") {
      nodes.push(text("暂无未读通知", W / 2, 140, T_TITLE, { align: "center", weight: 700, fill: "$text" }));
      nodes.push(text("被提及、被指派、被请求评审时出现在这里", W / 2, 168, T_META,
        { align: "center", fill: "$muted", max_width: W - GUTTER * 4 }));
      nodes.push(text("星标、Fork、新 Issue 的变化看「仓库」那一栏", W / 2, 190, T_META,
        { align: "center", fill: "$muted", max_width: W - GUTTER * 4 }));
    } else {
      nodes.push(text("还没有读到仓库", W / 2, 140, T_TITLE, { align: "center", weight: 700, fill: "$text" }));
      nodes.push(text("名下没有公开仓库，或令牌需要勾选 notifications", W / 2, 168, T_META,
        { align: "center", fill: "$muted", max_width: W - GUTTER * 4 }));
    }
    // 出错时底栏那颗按钮就是「测试连接」：重新取一次数，成功即恢复
    // 令牌问题已经有「打开令牌创建页」当主按钮，这里退成次要按钮，避免两个紫色抢戏
    const errLabel = errMsg ? "测试连接" : "刷新";
    const errPrimary = !!errMsg && !(noToken || scopeIssue || tokenIssue);
    const errW = errMsg ? 70 : 59;
    nodes.push(rect(W - GUTTER - errW, FOOT_Y + 2, errW, 24, 8, errPrimary ? ACCENT : "$card",
      { hover: { fill: errPrimary ? "#5B34A8" : "$track" }, hit: { action: "refresh" } }));
    nodes.push(text(errLabel, W - GUTTER - errW / 2, FOOT_Y + 18, T_BTN,
      { align: "center", weight: 600, fill: errPrimary ? "#FFFFFF" : "$text" }));
    return { height: CANVAS_H, nodes: nodes };
  }

  // ── 通知接口出错但另一路还在：顶部留一行提示，别静默失败 ──
  if (state.error && state.shown.length) {
    rows.push(text(clip(state.error, 34), GUTTER, y + 15, T_META, { fill: "#E05B4F", max_width: W - GUTTER * 2 }));
    y += 26;
  }

  if (tab === "notif") {
    state.pageNotifs.forEach(function (it, ni) {
      const gIdx = state.notifPage * PAGE_NOTIF + ni;
      const meta = reasonMeta(it.reason);
      const tg = typeLabel(it.type);
      rows.push(rect(4, y, W - 8, ROW_N - 4, 8, "#00000000", { hover: { fill: "$card" }, hit: { action: "open-notif-" + gIdx } }));
      rows.push(circle(GUTTER + 3, y + 12, 3, meta.color));
      rows.push(text(clip(it.title, 32), GUTTER + 14, y + 16, T_ROW, { weight: 500, fill: "$text", max_width: W - GUTTER - 28 }));
      // 类型放在第二行开头，和仓库名一起当"出处"读；标题行保持统一左边缘
      let mx = GUTTER + 14;
      if (tg) {
        rows.push(text(tg, mx, y + 32, T_META, { weight: 700, fill: it.type === "PullRequest" ? BLUE : "$muted" }));
        mx += textW(tg, T_META) + 4;
        rows.push(text("·", mx, y + 32, T_META, { fill: "$muted" }));
        mx += 9;
      }
      rows.push(text(clip(it.repo, 36), mx, y + 32, T_META, { fill: "$muted", max_width: W - GUTTER - mx - 4 }));
      rows.push(text(clip(meta.label + " · " + relTime(it.time, state.now), 16), W - GUTTER, y + 32, T_META,
        { align: "right", fill: "$muted", max_width: 122 }));
      y += ROW_N;
    });
  } else {
    if (state.repoError && state.repos.length) {
      rows.push(text(clip(state.repoError, 34), GUTTER, y + 15, T_META, { fill: "#E8A15C", max_width: W - GUTTER * 2 }));
      y += 26;
    }
    state.pageRepos.forEach(function (r, ri) {
      const gIdx = state.repoPage * PAGE_REPO + ri;
      const d = state.deltaOf(r.full);
      rows.push(rect(4, y, W - 8, ROW_R - 4, 8, "#00000000", { hover: { fill: "$card" }, hit: { action: "open-repo-" + gIdx } }));
      const nameText = clip(r.name, 24);
      const nameW = Math.min(textW(nameText, T_ROW), 170);
      rows.push(text(nameText, GUTTER, y + 18, T_ROW, { weight: 600, fill: "$text", max_width: 170 }));
      if (r.fork) {
        rows.push(text("fork", GUTTER + nameW + 7, y + 18, T_META, { weight: 700, fill: BLUE }));
      }
      rows.push(text("★ " + num(r.stars) + " · Fork " + num(r.forks), W - GUTTER, y + 18, T_META,
        { align: "right", fill: "$muted" }));
      const issueText = "Issue+PR " + num(r.issues);
      rows.push(text(issueText, GUTTER, y + 36, T_META, { fill: "$muted", max_width: 120 }));
      if (d) {
        // 三个增量全中时 "★+2 Fork+1 Issue+1" 约 100px，留 132 才不会截成省略号
        rows.push(text(deltaText(d), GUTTER + Math.max(52, textW(issueText, T_META)) + 10, y + 36, T_META,
          { weight: 700, fill: GREEN, max_width: 132 }));
      }
      rows.push(text(relTime(r.pushed, state.now) + (r.priv ? " · 私有" : ""), W - GUTTER, y + 36, T_META,
        { align: "right", fill: "$muted", max_width: 110 }));
      y += ROW_R;
    });
    if (state.repoPage === state.repoPages - 1 && state.repos.length > state.maxRepos) {
      rows.push(text("还有 " + (state.repos.length - state.maxRepos) + " 个仓库 · ★" + num(totalStars), GUTTER, y + 16,
        T_META, { fill: "$muted", max_width: W - GUTTER * 2 }));
      y += 24;
    }
  }

  // 组内节点用的是画布绝对坐标，clip 只裁剪不偏移，所以整组下移到列表区起点
  const contentH = y + 8;
  nodes.push({
    group: rows.map(function (n) { return shiftY(n, LIST_TOP); }),
    clip: [0, LIST_TOP, W, LIST_VIEW_H],
    scroll: { axis: "y", content: contentH }
  });

  const needScroll = contentH > LIST_VIEW_H + 4;
  // 不在裁剪边缘画分隔线：那条线会正好压在被裁掉的那行文字上，看着像渲染坏了
  let hint = "";
  if (needScroll) hint = "向下滚查看更多";
  else if (state.stale || state.repoStale) hint = "缓存数据 · 点刷新更新";

  // 底部分页：当前栏目的页码与翻页，未读总数始终显示在头部
  const pages = tab === "notif" ? state.notifPages : state.repoPages;
  const page = tab === "notif" ? state.notifPage : state.repoPage;
  if (pages > 1) {
    const prevOn = page > 0;
    const nextOn = page < pages - 1;
    nodes.push(rect(GUTTER, FOOT_Y + 2, 28, 24, 8, prevOn ? "$card" : "$track",
      prevOn ? { hover: { fill: "$track" }, hit: { action: "prev-page" } } : {}));
    nodes.push(text("‹", GUTTER + 14, FOOT_Y + 18, T_BTN, { align: "center", weight: 700, fill: prevOn ? "$text" : "$dim" }));
    nodes.push(text((page + 1) + "/" + pages, 54, FOOT_Y + 18, T_META, { align: "center", fill: "$muted", max_width: 40 }));
    nodes.push(rect(GUTTER + 70, FOOT_Y + 2, 28, 24, 8, nextOn ? "$card" : "$track",
      nextOn ? { hover: { fill: "$track" }, hit: { action: "next-page" } } : {}));
    nodes.push(text("›", GUTTER + 84, FOOT_Y + 18, T_BTN, { align: "center", weight: 700, fill: nextOn ? "$text" : "$dim" }));
  }
  if (hint) {
    nodes.push(text(hint, pages > 1 ? GUTTER + 110 : GUTTER, FOOT_Y + 18, T_META,
      { fill: "$muted", max_width: pages > 1 ? 190 : 250 }));
  }
  nodes.push(rect(W - GUTTER - 59, FOOT_Y + 2, 59, 24, 8, "$card", { hover: { fill: "$track" }, hit: { action: "refresh" } }));
  nodes.push(text("刷新", W - GUTTER - 29.5, FOOT_Y + 18, T_BTN, { align: "center", weight: 600, fill: "$text" }));
  return { height: CANVAS_H, nodes: nodes };
}

function refresh(input) {
  const state = collect(input);
  const nowSec = Math.floor((Number(input.now) || Date.now()) / 1000);
  const storage = state.storage;

  // ── 新通知 ──
  // 去重键 = 线程 id + 更新时间：同一 Issue/PR 后续有新活动（updated_at 变）也要再提醒一次
  const seen = Array.isArray(storage.seen) ? storage.seen : [];
  const makeKey = function (it) { return it.id + "@" + it.time; };
  // seen 用"未过滤的全量"去重，切换类型开关不会把旧通知误判成新通知；
  // 只有本次成功读取才更新基线，未授权/错误不建基线，避免撤权后旧通知被当新通知
  const ids = state.notifOk ? state.allRaw.map(makeKey) : seen;
  const initialized = !!storage.initialized;
  const newItems = (initialized && state.notifOk)
    ? state.all.filter(function (it) { return seen.indexOf(makeKey(it)) < 0; })
    : [];

  // ── 仓库增量：首次只建快照，不提醒；有快照且本次成功读取才比对 ──
  const snap = storage.repoSnap && typeof storage.repoSnap === "object" ? storage.repoSnap : {};
  const hasSnap = Object.keys(snap).length > 0;
  const deltas = (state.repoOk && hasSnap) ? diffRepos(state.repos, snap) : [];
  const deltaMap = {};
  for (const d of deltas) deltaMap[d.repo.full] = d;
  // 设置里关掉「仓库变化也弹提醒」时，列表里的绿字还留着，只是不弹系统通知
  const notifyRepo = String(state.settings.notify_repo ?? "true") !== "false";

  let notice;
  if (newItems.length) {
    const top = newItems.slice(0, 3).map(function (it) { return it.repo + " · " + it.title; });
    notice = {
      id: "gh-" + newItems[0].id,
      title: newItems.length + " 条新 GitHub 通知",
      body: clip(top.join("\n"), 120)
    };
  } else if (deltas.length && notifyRepo) {
    const d0 = deltas[0];
    // 只有一个仓库有动静时，标题写增量、正文写"现在是多少"，避免两行说同一句话
    const single = deltas.length === 1;
    const top = deltas.slice(0, 3).map(function (d) { return d.repo.name + " " + deltaText(d); });
    notice = {
      id: "ghrepo-" + d0.repo.full + "-" + d0.repo.stars + "-" + d0.repo.issues,
      title: single ? (d0.repo.name + " " + deltaText(d0)) : deltas.length + " 个仓库有新动静",
      body: clip(single
        ? ("现在 ★" + num(d0.repo.stars) + " · Fork " + num(d0.repo.forks) + " · Issue+PR " + num(d0.repo.issues))
        : top.join("\n"), 120)
    };
  }

  const newSnap = {};
  for (const r of state.repos) newSnap[r.full] = { s: r.stars, f: r.forks, i: r.issues };
  const newRepoList = state.repos.map(function (r) {
    return {
      full: r.full, name: r.name, stars: r.stars, forks: r.forks, issues: r.issues,
      pushed: r.pushed, url: r.url, priv: r.priv, fork: r.fork
    };
  });

  // 缓存写入策略：成功写新、暂时性故障保留旧、撤权/无效凭据清空（不泄露旧账号私有数据）
  let nextInit, nextSeen, nextItems;
  if (state.notifOk) {
    nextInit = true;
    nextSeen = ids.slice(0, 200);
    nextItems = state.all.map(function (it) {
      return { id: it.id, title: it.title, repo: it.repo, reason: it.reason, type: it.type || "", time: it.time, url: it.url };
    });
  } else if (state.error && state.errorKind !== "noToken" && state.errorKind !== "scope" && state.errorKind !== "token") {
    nextInit = !!storage.initialized;
    nextSeen = seen.slice(0, 200);
    nextItems = Array.isArray(storage.items) ? storage.items : [];
  } else {
    nextInit = false;
    nextSeen = [];
    nextItems = [];
  }

  let nextSnap, nextRepoList;
  if (state.repoOk) {
    nextSnap = newSnap;
    nextRepoList = newRepoList;
  } else if (state.repoError && state.repoErrorKind !== "noToken" && state.repoErrorKind !== "scope" && state.repoErrorKind !== "token") {
    nextSnap = (storage.repoSnap && typeof storage.repoSnap === "object") ? storage.repoSnap : {};
    nextRepoList = Array.isArray(storage.repoList) ? storage.repoList : [];
  } else {
    nextSnap = {};
    nextRepoList = [];
  }

  const view = Object.assign({}, state, { deltaOf: function (full) { return deltaMap[full]; } });
  const latest = state.shown[0];
  const totalStars = state.repos.reduce(function (s, r) { return s + r.stars; }, 0);
  const ok = state.shown.length || state.repos.length || (!state.error && !state.repoError);

  const detailArr = state.kind === "repo" ? state.repos.slice(0, state.maxRepos) : state.shown;
  const detailItem = state.view === "detail" ? detailArr[state.sel] : null;
  const selKey = detailItem
    ? (state.kind === "repo" ? detailItem.full : detailItem.id)
    : storage.selKey;

  const summary = latest
    ? clip(latest.title, 24)
    : (state.repos.length ? state.repos.length + " 个仓库 · ★" + totalStars : "暂无未读通知");
  const note = state.error
    ? clip(state.error, 40)
    : (state.repoError ? clip(state.repoError, 40) : undefined);

  return {
    status: {
      state: ok ? "succeeded" : "offline",
      label: state.unread ? "GitHub " + state.unread : (deltas.length ? "GitHub " + deltaShort(deltas[0]) : "GitHub"),
      summary: summary,
      note: note
    },
    canvas: buildCanvas(view),
    pinned: state.unread
      ? { text: clip("GitHub " + state.unread, MAX_PIN) }
      : (deltas.length ? { text: clip("GitHub " + deltaShort(deltas[0]), MAX_PIN) } : null),
    notice: notice,
    storage: {
      initialized: nextInit,
      seen: nextSeen,
      items: nextItems,
      repoSnap: nextSnap,
      repoList: nextRepoList,
      view: state.view,
      kind: state.kind,
      tab: state.tab,
      selKey: selKey,
      notifPage: state.notifPage,
      repoPage: state.repoPage,
      v: CACHE_VERSION
    },
    next_refresh_at: nowSec + REFRESH_SECONDS
  };
}

function action(input) {
  return refresh(input);
}
