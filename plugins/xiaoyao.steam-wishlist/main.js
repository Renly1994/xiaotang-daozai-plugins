/* 愿望单折扣 —— 绑定 Steam 账号，读取公开愿望单的实时折扣，并倒数下一场官方特卖。 */

var DAY = 86400000;

function num(v, fallback) {
  var n = typeof v === 'number' ? v : parseFloat(v);
  return isFinite(n) ? n : fallback;
}

function cut(s, max) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  var w = 0, out = '';
  for (var i = 0; i < s.length; i++) {
    var wide = s.charCodeAt(i) > 0x2e80;
    if (w + (wide ? 2 : 1) > max) return out + '…';
    w += wide ? 2 : 1;
    out += s.charAt(i);
  }
  return out;
}

function hoursAgo(fromSec, nowSec) {
  var d = Math.max(0, nowSec - fromSec);
  if (d < 90) return '不到 2 分钟';
  if (d < 3600) return Math.round(d / 60) + ' 分钟';
  return Math.round(d / 3600) + ' 小时';
}

function pad2(n) { return n < 10 ? '0' + n : String(n); }

function monthDay(ms) {
  var d = new Date(ms);
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

/* 只认 17 位 SteamID64；也允许直接粘贴个人资料链接。 */
function parseSteamId(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  var m = s.match(/(7656119\d{10})/);
  if (m) return m[1];
  if (/^\d{17}$/.test(s)) return s;
  return '';
}

function readSales(input) {
  var raw = input && input.data ? input.data['sales.json'] : null;
  if (!raw) return [];
  var body;
  try { body = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return []; }
  var list = body && body.sales;
  if (!Array.isArray(list)) return [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var s = list[i];
    if (!s || !s.name) continue;
    var start = Date.parse(s.start), end = Date.parse(s.end);
    if (!isFinite(start) || !isFinite(end) || end <= start) continue;
    out.push({ id: s.id || s.name, name: String(s.name), kind: s.kind || 'sale', start: start, end: end });
  }
  out.sort(function (a, b) { return a.start - b.start; });
  return out;
}

function locateSale(sales, nowMs) {
  for (var i = 0; i < sales.length; i++) {
    if (nowMs >= sales[i].start && nowMs < sales[i].end) {
      return { mode: 'running', sale: sales[i], targetMs: sales[i].end };
    }
  }
  for (var j = 0; j < sales.length; j++) {
    if (sales[j].start > nowMs) return { mode: 'upcoming', sale: sales[j], targetMs: sales[j].start };
  }
  return { mode: 'none', sale: null, targetMs: 0 };
}

function shortSaleName(sale) {
  return cut(String(sale.name).replace(/^Steam\s*/i, ''), 11);
}

function saleCountdown(loc) {
  if (!loc.sale) return null;
  return {
    label: loc.mode === 'running' ? cut(loc.sale.name + ' 剩余', 28) : cut('距 ' + loc.sale.name, 28),
    target_at: Math.floor(loc.targetMs / 1000),
    format: 'd天 HH:mm',
    done_label: loc.mode === 'running' ? '已结束' : '已开始'
  };
}

function saleLine(loc) {
  if (loc.mode === 'running') return loc.sale.name + '进行中，' + monthDay(loc.sale.end) + '结束';
  if (loc.mode === 'upcoming') return loc.sale.name + ' ' + monthDay(loc.sale.start) + ' 开始';
  return '促销日历待更新';
}

function daysLeft(ms) {
  var d = Math.ceil(ms / DAY);
  if (d <= 0) return '今天';
  if (d > 999) return '很久';
  return d + '天';
}

/* 解析愿望单接口，得到「有价格的条目」与「达到折扣门槛的条目」。 */
function readWishlist(text, minDisc) {
  var body;
  try { body = JSON.parse(text); } catch (e) { return { ok: false }; }
  var resp = body && body.response;
  if (!resp || typeof resp !== 'object') return { ok: false };
  var items = resp.items;
  if (!Array.isArray(items)) return { ok: true, items: [], listed: 0 };
  var seen = {}, priced = [], deals = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var st = it && it.store_item;
    if (!st || st.visible === false) continue;
    var appid = st.appid || it.appid;
    if (!appid || seen[appid]) continue;
    seen[appid] = 1;
    var po = st.best_purchase_option;
    if (!po) continue;
    var disc = num(po.discount_pct, 0);
    var row = {
      appid: appid,
      name: st.name || ('AppID ' + appid),
      disc: disc,
      final: po.formatted_final_price || '',
      orig: po.formatted_original_price || '',
      cents: num(po.final_price_in_cents, 0),
      endTs: 0
    };
    if (po.active_discounts && po.active_discounts.length) {
      row.endTs = num(po.active_discounts[0].discount_end_date, 0);
    }
    priced.push(row);
    if (disc > 0 && disc >= minDisc) deals.push(row);
  }
  deals.sort(function (a, b) { return b.disc - a.disc || a.cents - b.cents; });
  priced.sort(function (a, b) { return a.cents - b.cents; });
  return { ok: true, items: items, listed: items.length, priced: priced, deals: deals };
}

/* 在三条同址来源里挑第一条拿到数据的。 */
function pickSource(sources) {
  if (!sources) return null;
  var keys = ['wishlist_a', 'wishlist_b', 'wishlist_c'];
  for (var i = 0; i < keys.length; i++) {
    var s = sources[keys[i]];
    if (s && s.status === 'ready' && s.text) return s;
  }
  for (var j = 0; j < keys.length; j++) {
    var o = sources[keys[j]];
    if (o && o.status === 'offline') return o;
  }
  for (var k = 0; k < keys.length; k++) {
    var u = sources[keys[k]];
    if (u) return u;
  }
  return sources.wishlist || null;
}

/* 上次成功取到的结果，供断连时兜底显示。 */
var CACHE_TTL = 6 * 3600;
var CACHE_MAX = 8;

function readCache(storage) {
  if (!storage || !storage.cache) return null;
  var c = storage.cache;
  if (!c || !c.at || !c.deals || !c.deals.length) return c && c.at ? c : null;
  return c;
}

function packCache(parsed, nowSec) {
  var top = [];
  var src = parsed.deals.length ? parsed.deals : parsed.priced;
  for (var i = 0; i < src.length && i < CACHE_MAX; i++) {
    top.push([src[i].appid, cut(src[i].name, 28), src[i].disc, src[i].final, src[i].cents]);
  }
  return { at: nowSec, listed: parsed.listed, priced: parsed.priced.length, deals: parsed.deals.length, top: top };
}

function unpackCache(c) {
  var deals = [], priced = [], top = c.top || [];
  for (var i = 0; i < top.length; i++) {
    var r = {
      appid: top[i][0], name: top[i][1], disc: num(top[i][2], 0),
      final: top[i][3] || '', cents: num(top[i][4], 0), endTs: 0
    };
    priced.push(r);
    if (r.disc > 0) deals.push(r);
  }
  deals.sort(function (a, b) { return b.disc - a.disc || a.cents - b.cents; });
  priced.sort(function (a, b) { return a.cents - b.cents; });
  return { listed: c.listed || 0, priced: priced, deals: deals, dealsCount: c.deals || deals.length };
}

function applyBoundary(result, loc, nowMs) {
  var gap = loc.targetMs ? loc.targetMs - nowMs : 0;
  if (gap > 0 && gap < 6 * DAY) result.next_refresh_at = Math.floor(loc.targetMs / 1000) + 30;
  return result;
}

function refresh(input) {
  input = input || {};
  var settings = input.settings || {};
  var nowMs = typeof input.now === 'number' ? input.now : Date.now();
  if (nowMs > 0 && nowMs < 1e11) nowMs = nowMs * 1000;
  var nowSec = Math.floor(nowMs / 1000);

  var sales = readSales(input);
  var loc = locateSale(sales, nowMs);
  var minDisc = Math.max(1, num(settings.min_discount, 20));
  var limit = Math.min(8, Math.max(1, num(settings.limit, 5)));
  var wantPinned = String(settings.show_pinned) !== 'false';

  var sid = parseSteamId(settings.steamid);
  /* 三条来源指向同一地址：任一条成功即可，宿主的退避也按来源独立触发。 */
  var src = pickSource(input.sources);

  function base(state, label) {
    var r = {
      status: {
        state: state,
        label: label,
        observed_at: nowSec
      },
      storage: { checked_at: nowSec, cache: readCache(input.storage) }
    };
    return r;
  }

  function withSale(res) {
    var cd = saleCountdown(loc);
    if (cd) {
      res.status.countdown = cd;
    }
    return res;
  }

  function withPinned(res) {
    if (!wantPinned) return res;
    if (res.status && res.status.state === 'succeeded' && res._topDeal) {
      res.pinned = { text: '愿望单', value: '-' + res._topDeal.disc + '%', icon: 'coin' };
    } else if (loc.sale) {
      res.pinned = { text: shortSaleName(loc.sale), value: daysLeft(loc.targetMs - nowMs), icon: 'calendar' };
    }
    if (res._topDeal) delete res._topDeal;
    return res;
  }

  /* 未绑定账号 */
  if (!sid) {
    var r0 = withPinned(withSale(base('idle', '未绑定账号')));
    r0.status.summary = cut(settings.steamid ? '账号格式无法识别' : '在设置里填入 Steam ID', 120);
    r0.status.note = '打开插件设置，填写 17 位 SteamID64（个人资料链接里的那串数字），并确认自己的「愿望单」在 Steam 隐私设置里是公开的。';
    return applyBoundary(r0, loc, nowMs);
  }

  if (!src || src.status === 'unconfigured') {
    var r1 = withPinned(withSale(base('idle', '等待首次取数')));
    r1.status.summary = cut(saleLine(loc), 120);
    r1.status.note = '宿主尚未完成第一次取数，稍后会自动刷新。';
    return applyBoundary(r1, loc, nowMs);
  }

  if (src.status === 'offline') {
    var cached = readCache(input.storage);
    var fresh = cached && (nowSec - cached.at) < CACHE_TTL;
    if (fresh) {
      var u = unpackCache(cached);
      var rt = withPinned(withSale(base('offline', u.deals.length ? u.deals.length + ' 款打折 · 缓存' : '愿望单暂无折扣')));
      rt.status.metrics = [
        { label: '打折', value: u.deals.length + ' 款' },
        { label: '关注', value: u.listed + ' 款' },
        { label: '最高折扣', value: u.deals.length ? '-' + u.deals[0].disc + '%' : '—' },
        { label: '最低到手', value: u.priced.length ? u.priced[0].final : '—' }
      ];
      var cl = [];
      for (var q = 0; q < u.deals.length && q < limit; q++) {
        cl.push({
          label: cut(u.deals[q].name, 28),
          detail: cut(u.deals[q].final + ' · -' + u.deals[q].disc + '%', 80),
          open: 'https://store.steampowered.com/app/' + u.deals[q].appid + '/'
        });
      }
      if (cl.length) rt.status.items = cl;
      rt.status.actions = [{ id: 'refresh', label: '重试' }];
      rt.status.note = cut('这次没连上 Steam，显示的是 ' + hoursAgo(cached.at, nowSec) + '前的缓存。' + saleLine(loc), 300);
      rt._topDeal = u.deals.length ? u.deals[0] : null;
      return applyBoundary(withPinned(rt), loc, nowMs);
    }
    var r2 = withPinned(withSale(base('offline', '愿望单获取失败')));
    r2.status.summary = cut(saleLine(loc), 120);
    r2.status.note = '这次没连上 Steam 接口，多半是网络抖动。宿主会按退避策略自动重试，一般几分钟内会恢复；若一直停在离线，检查代理是否拦截了 Steam 的 WebAPI 域名。';
    r2.status.actions = [{ id: 'refresh', label: '重试' }];
    return applyBoundary(r2, loc, nowMs);
  }

  var parsed = readWishlist(src.text, minDisc);
  if (!parsed.ok) {
    var r3 = withPinned(withSale(base('error', '数据解析失败')));
    r3.status.summary = cut(saleLine(loc), 120);
    r3.status.note = 'Steam 返回了无法识别的内容，可能是接口临时调整。请稍后再试或更新插件。';
    return applyBoundary(r3, loc, nowMs);
  }

  /* 愿望单为空 / 未公开 */
  if (!parsed.listed) {
    var r4 = withPinned(withSale(base('idle', '愿望单为空')));
    r4.status.summary = cut(saleLine(loc), 120);
    r4.status.note = '没有读到任何条目。确认「愿望单」在 Steam 隐私设置里是公开的，且账号 ID 填的是 17 位数字。';
    return applyBoundary(r4, loc, nowMs);
  }

  var deals = parsed.deals;
  var top = deals.length ? deals[0] : null;
  var lowest = parsed.priced.length ? parsed.priced[0] : null;

  var label = deals.length
    ? deals.length + ' 款打折 · 最高 -' + top.disc + '%'
    : '愿望单暂无折扣';

  var res = withSale(base('succeeded', label));
  res._topDeal = top;

  res.status.metrics = [
    { label: '打折', value: deals.length + ' 款' },
    { label: '关注', value: parsed.listed + ' 款' },
    { label: '最高折扣', value: top ? '-' + top.disc + '%' : '—' },
    { label: '最低到手', value: lowest ? lowest.final : '—' }
  ];

  if (deals.length) {
    var list = [];
    for (var k = 0; k < deals.length && k < limit; k++) {
      var d = deals[k];
      list.push({
        label: cut(d.name, 28),
        detail: cut(d.final + ' · -' + d.disc + '%', 80),
        open: 'https://store.steampowered.com/app/' + d.appid + '/'
      });
    }
    res.status.items = list;
  } else {
    res.status.items = [{
      label: '没有达到门槛的折扣',
      detail: cut('当前门槛 -' + minDisc + '% · 有价格的 ' + parsed.priced.length + ' 款', 80)
    }];
  }

  res.status.actions = [{ id: 'refresh', label: '刷新' }];

  var notes = [saleLine(loc)];
  var soonest = 0;
  for (var m = 0; m < deals.length; m++) {
    if (deals[m].endTs > nowSec && (!soonest || deals[m].endTs < soonest)) soonest = deals[m].endTs;
  }
  if (soonest) notes.push('最近一场折扣 ' + monthDay(soonest * 1000) + ' 结束');
  if (!parsed.priced.length) notes.push('愿望单里没有可购买的价格数据。');
  if (loc.mode === 'none') notes.push('内置促销日历已走完，更新插件后继续倒计时。');
  res.status.note = cut(notes.join('；'), 300);

  res.storage = { checked_at: nowSec, cache: packCache(parsed, nowSec) };
  return applyBoundary(withPinned(res), loc, nowMs);
}

function action(input) {
  return refresh(input || {});
}
