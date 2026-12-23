function level(score) {
  if (score <= 15) return "低风险 · 很纯净";
  if (score <= 35) return "较低风险";
  if (score <= 55) return "中等风险";
  if (score <= 75) return "偏高风险";
  return "高风险 · 不纯净";
}
function maskIp(ip) {
  const parts = String(ip || "").split(".");
  if (parts.length === 4) return parts[0] + "." + parts[1] + ".*.*";
  return ip ? String(ip).slice(0, 12) + "…" : "未知";
}
function refresh(input) {
  const src = input && input.source;
  if (!src || src.status === "unconfigured") {
    return { status: { state: "idle", label: "等待授权", summary: "授权本地桥接接口后开始检测（需桥接程序在运行）" }, pinned: { text: "纯净度", value: "--" } };
  }
  if (src.status !== "ready") {
    return { status: { state: "offline", label: "检测失败", summary: "连不上本地桥接程序，确认它在运行、Clash 已开启" }, pinned: { text: "纯净度", value: "--" } };
  }
  let d;
  try { d = JSON.parse(src.text); } catch (e) { d = null; }
  if (!d || !d.ip) {
    return { status: { state: "error", label: "数据异常", summary: "IPPure 返回内容无法解析" }, pinned: { text: "纯净度", value: "--" } };
  }
  const score = Number.isFinite(d.fraudScore) ? d.fraudScore : null;
  const isV6 = String(d.ip).includes(":");
  const tags = [d._via === "direct" ? "直连出口" : "机场节点"];
  if (typeof d.isResidential === "boolean") tags.push(d.isResidential ? "住宅 IP" : "机房 IP");
  if (typeof d.isBroadcast === "boolean") tags.push(d.isBroadcast ? "广播 IP" : "原生 IP");
  const place = [d.country, d.region, d.city].filter(Boolean).join(" · ") || "未知地区";
  const metrics = [
    { label: "出口 IP", value: maskIp(d.ip), sensitive: false },
    { label: "地区", value: place.slice(0, 32) },
    { label: "ASN", value: d.asn ? "AS" + d.asn : "未知" },
    { label: "运营商", value: String(d.asOrganization || "未知").slice(0, 32) }
  ];
  if (score === null) {
    return {
      status: {
        state: "idle",
        label: isV6 ? "IPv6 无评分" : "暂无评分",
        summary: "当前出口为 " + maskIp(d.ip) + "，IPPure 未给出风险分",
        metrics, tags,
        note: "IPPure 不给 IPv6 打分。当前节点出口是 IPv6，换一个 IPv4 出口的节点即可测分。"
      },
      pinned: { text: "纯净度", value: "--" }
    };
  }
  return {
    status: {
      state: score <= 35 ? "succeeded" : score <= 55 ? "paused" : "error",
      label: "风险分 " + score + " · " + level(score),
      summary: place + (tags.length ? " · " + tags.join(" · ") : ""),
      progress_pct: score,
      metrics, tags,
      note: "分数越低越纯净（0-100）。开机测一次，点「测一次」手动测；代理开着测机场节点，关了自动测直连。"
    },
    pinned: { text: "纯净度", value: String(score) }
  };
}

function withButton(result) {
  if (result && result.status) result.status.actions = [{ id: "test_now", label: "测一次" }];
  return result;
}
const _refresh = refresh;
refresh = function (input) {
  const src = input && input.source;
  if (src && src.status === "ready") {
    return Object.assign(withButton(_refresh(input)), { storage: { last: src.text } });
  }
  const stored = input && input.storage && input.storage.last;
  if (stored) {
    const r = _refresh({ source: { status: "ready", text: stored } });
    return Object.assign(withButton(r), { storage: input.storage });
  }
  return withButton(_refresh(input));
};
function action(input) {
  const a = input && input.action;
  if (a && a.lastWrite) {
    const body = a.lastWrite.body;
    if (body) {
      const text = typeof body === "string" ? body : JSON.stringify(body);
      const r = _refresh({ source: { status: "ready", text } });
      return Object.assign(withButton(r), { storage: { last: text } });
    }
    return withButton({ status: { state: "offline", label: "检测失败", summary: "桥接程序没返回结果，确认它和 Clash 都在运行" }, pinned: { text: "纯净度", value: "--" } });
  }
  return { request: { key: "test", method: "POST", body: {} } };
}
