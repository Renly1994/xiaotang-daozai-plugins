// Parse Clash Verge profiles.yaml: current -> items[uid == current].extra
function parseProfiles(text) {
  const lines = String(text || "").split(/\r?\n/);
  let current = null;
  const items = [];
  let item = null;
  let inExtra = false;
  let extraIndent = -1;
  for (const raw of lines) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();
    let m;
    if (indent === 0 && (m = line.match(/^current:\s*(\S+)\s*$/))) {
      current = m[1].replace(/^['"]|['"]$/g, "");
      continue;
    }
    if ((m = line.match(/^-\s+uid:\s*(\S+)\s*$/))) {
      item = { uid: m[1].replace(/^['"]|['"]$/g, ""), extra: null };
      items.push(item);
      inExtra = false;
      continue;
    }
    if (!item) continue;
    if (/^extra:\s*$/.test(line)) {
      item.extra = {};
      inExtra = true;
      extraIndent = indent;
      continue;
    }
    if (inExtra) {
      if (indent <= extraIndent) { inExtra = false; }
      else if ((m = line.match(/^(upload|download|total|expire):\s*(-?\d+)\s*$/))) {
        item.extra[m[1]] = Number(m[2]);
        continue;
      } else {
        continue;
      }
    }
    if ((m = line.match(/^uid:\s*(\S+)\s*$/)) && !item.uid) {
      item.uid = m[1].replace(/^['"]|['"]$/g, "");
    }
  }
  return { current, items };
}

function refresh(input) {
  const source = input && input.source;
  if (!source || source.status !== "ready") return { quota: null };
  const { current, items } = parseProfiles(source.text);
  if (!current) return { quota: null };
  const item = items.find((it) => it.uid === current);
  if (!item || !item.extra) return { quota: null };
  const { upload, download, total, expire } = item.extra;
  // Missing, negative or invalid values: show no data instead of guessing.
  if (![upload, download, total].every((v) => Number.isFinite(v) && v >= 0)) return { quota: null };
  if (total <= 0) return { quota: null };
  const used = upload + download;
  const remainingBytes = Math.max(0, total - used);
  // Use GiB with enough precision so small quotas never round to limit 0.
  const GIB = 1073741824;
  const round = (v) => Math.round(v * 1000) / 1000;
  let remaining = round(remainingBytes / GIB);
  let limit = round(total / GIB);
  let unit = "GiB";
  if (total < 10 * GIB) {
    const MIB = 1048576;
    remaining = round(remainingBytes / MIB);
    limit = round(total / MIB);
    unit = "MiB";
    if (limit <= 0) return { quota: null };
  }
  const quota = { windows: [{ label: "订阅剩余流量", remaining, limit, unit }] };
  if (Number.isFinite(expire) && expire > 0 && expire < 4102444800) quota.expires_at = expire;
  return { quota };
}
