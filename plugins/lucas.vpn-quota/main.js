function num(text, key) {
  const m = text.match(new RegExp(key + ":\\s*([0-9]+)"));
  return m ? Number(m[1]) : NaN;
}
function refresh(input) {
  const source = input && input.source;
  if (!source || source.status !== "ready") return { quota: null };
  const text = source.text || "";
  // Clash Verge profiles.yaml: extra: { upload, download, total, expire }
  const upload = num(text, "upload");
  const download = num(text, "download");
  const total = num(text, "total");
  const expire = num(text, "expire");
  if (!Number.isFinite(total) || total <= 0) return { quota: null };
  const used = (Number.isFinite(upload) ? upload : 0) + (Number.isFinite(download) ? download : 0);
  const GB = 1073741824;
  const remainingGB = Math.max(0, (total - used) / GB);
  const quota = { windows: [{ label: "机场剩余流量", remaining: Math.round(remainingGB * 10) / 10, limit: Math.round(total / GB * 10) / 10, unit: "GB" }] };
  if (Number.isFinite(expire) && expire > 0) quota.expires_at = expire;
  return { quota: quota };
}
