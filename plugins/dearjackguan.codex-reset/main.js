// Codex 额度重置监控 —— 数据源：https://aihot.news/codex-reset
// 岛仔通过授权的 HTTPS 数据源每 5 分钟拉取一次页面，这里解析出关键状态。

function refresh({ sources, now = Date.now() }) {
  const codex = sources && sources.codex;
  if (!codex || codex.status !== "ready" || typeof codex.text !== "string") {
    return { status: null };
  }
  const html = codex.text;

  // meta description 里是一句话摘要：「12月8日：暂无新的待生效预告，上一次额度重置：12月3日确认。」
  let desc = "";
  const dm = html.match(/<meta name="description" content="([^"]*)"/);
  if (dm) desc = dm[1].replace(/\s+/g, " ").trim();

  function find(re) {
    const m = html.match(re);
    return m ? m[1].replace(/\s+/g, " ").trim() : null;
  }

  const status = find(/>\s*([^<>]*监控正常[^<>]*)</) || find(/>\s*([^<>]*监控异常[^<>]*)</);
  const check = find(/最近检查<!-- -->\s*<span[^>]*>([^<]+)<\/span>/);
  const resets90 = find(/近 90 天额度重置<\/dt><dd[^>]*>([^<]+)<\/dd>/);
  const cards90 = find(/近 90 天发重置卡<\/dt><dd[^>]*>([^<]+)<\/dd>/);
  const interval = find(/通常间隔<\/dt><dd[^>]*>([^<]+)<\/dd>/);
  const lastReset = find(/上次额度重置<\/dt><dd[^>]*>([^<]+)<\/dd>/);

  // 从摘要里拆出「预计/预告」和「上一次重置」
  let pending = null;
  let lastLine = null;
  if (desc) {
    const pm = desc.match(/^(.*?)：(.*?)，上一次额度重置：(.*?)。/);
    if (pm) {
      pending = pm[2].trim();
      lastLine = pm[3].trim();
    } else {
      const alt = desc.match(/(暂无新的待生效预告|[^，。]*待生效[^，。]*)/);
      if (alt) pending = alt[1].trim();
    }
  }

  if (!desc && !status && !resets90) return { status: null };

  const metrics = [];
  if (pending) metrics.push({ label: "预告", value: pending });
  if (lastReset || lastLine) metrics.push({ label: "上次重置", value: lastReset || lastLine });
  if (interval) metrics.push({ label: "通常间隔", value: interval });
  if (resets90) metrics.push({ label: "90 天重置", value: resets90 });
  if (cards90) metrics.push({ label: "90 天重置卡", value: cards90 });
  if (check) metrics.push({ label: "站点最近检查", value: check });

  const alert = status ? status : null;
  const ok = status && status.indexOf("正常") >= 0;

  return {
    status: {
      state: ok ? "succeeded" : "running",
      label: "Codex 额度重置",
      summary: desc ? desc.split("。")[0] + "。" : (status || "Codex 重置监控"),
      metrics: metrics,
      alert: alert,
      note: "来源：AIHOT · 非 OpenAI 官方页面",
      observed_at: Math.floor(now / 1000),
      expires_at: Math.floor(now / 1000) + 600
    }
  };
}
