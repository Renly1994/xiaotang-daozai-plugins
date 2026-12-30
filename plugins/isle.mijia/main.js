// 岛仔 SDK v1. All cross-call state is returned through storage. The bridge owns credentials.
const BG = "#102329",
  CARD = "#1B333A",
  SOFT = "#26444B",
  FG = "#F2FCF9",
  MUTED = "#A6C0C3",
  MINT = "#73E7BE",
  GOLD = "#FFCB7B",
  PINK = "#FFA394"
const paths = {
  home: "M2 10L12 2L22 10V20Q22 22 20 22H4Q2 22 2 20Z M8 12V14Q12 19 16 14V12",
  bulb: "M9 18C9 14 5 14 5 9C5 0 19 0 19 9C19 14 15 14 15 18Z M10 21H14 M12 17V12L15 9 M12 12L9 9",
  ac: "M4 4H20Q22 4 22 6V12Q22 14 20 14H4Q2 14 2 12V6Q2 4 4 4Z M6 11H18 M7 17L5 20 M12 17V21 M17 17L19 20",
  plug: "M5 8H19V12Q19 17 12 18Q5 17 5 12Z M8 8V3 M16 8V3 M12 18V22",
  fan: "M12 10C8 4 12 1 16 3C20 5 17 9 14 11 M14 13C21 12 22 17 19 20C15 22 13 18 12 14 M10 13C7 20 2 18 2 14C2 10 6 10 10 11 M10 12C10 9 14 9 14 12C14 15 10 15 10 12Z",
  sensor: "M9 4Q12 0 15 4V13C21 21 3 26 9 13Z M12 9V17 M18 6H21 M18 10H20",
  power: "M12 2V11 M6 5C-2 12 5 22 12 22C19 22 26 12 18 5",
  star: "M12 2L15 9L22 10L17 15L18 22L12 19L6 22L7 15L2 10L9 9Z",
  bolt: "M14 2L4 14H11L10 22L20 10H13Z",
  box: "M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3Z M8 16H16 M8 8H9",
  curtain: "M2 4H22 M4 4V21L9 19V4 M20 4V21L15 19V4",
  scene: "M11 2Q11 11 2 12Q11 13 11 22Q12 13 21 12Q12 11 11 2Z M19 2V7 M16 4H22",
  find: "M17 10C17 20 3 20 3 10C3 1 17 1 17 10Z M15 15L22 22",
  back: "M15 5L8 12L15 19",
  next: "M9 5L16 12L9 19",
  down: "M6 9L12 15L18 9",
  filter: "M3 7H9 M13 7H21 M3 17H13 M17 17H21 M9 4V10H13V4Z M13 14V20H17V14Z",
  camera: "M3 5H17V19H3Z M17 10L22 7V17L17 14",
}
function iconFor(k) {
  return (
    {
      空调: "ac",
      灯光: "bulb",
      风扇: "fan",
      插座: "plug",
      窗帘: "curtain",
      摄像头: "camera",
      温湿度计: "sensor",
      净化器: "fan",
      开关: "power",
      门窗: "curtain",
    }[k] || "box"
  )
}
function trim(v, n = 28) {
  return Array.from(
    String(v == null ? "" : v)
      .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
      .trim(),
  )
    .slice(0, n)
    .join("")
}
function round(n) {
  return Math.round(n * 1000) / 1000
}
function show(p, v) {
  if (!p || v == null) return "—"
  if (p.type === "bool" || typeof v === "boolean") return v ? "已开启" : "已关闭"
  if (p.type === "enum") {
    const pair = p.options.find((a) => a[0] === v)
    if (pair) return pair[1]
  }
  if (p.key === "color") return "#" + Number(v).toString(16).padStart(6, "0").toUpperCase()
  return String(round(v)) + (p.unit || "")
}
function canvas() {
  const nodes = []
  function box(x, y, w, h, r, fill, action, hint) {
    const n = { rect: [x, y, w, h], r, fill }
    if (action) {
      n.hit = { action }
      n.hover = { fill: fill === MINT ? "#9EF4D5" : "#34545B" }
      if (hint) n.hover.hint = trim(hint, 40)
    }
    nodes.push(n)
  }
  function text(s, x, y, size = 13, fill = FG, weight = 400, align = "left", width = 350) {
    s = trim(s, 90)
    if (s) nodes.push({ text: s, at: [x, y], size, fill, weight, align, max_width: width, lines: 1 })
  }
  function dot(x, y, r, fill) {
    nodes.push({ circle: [x, y, r], fill })
  }
  function icon(name, x, y, color = MINT, scale = 0.8) {
    nodes.push({
      group: [{ path: paths[name] || paths.box, stroke: color, width: 1.9, cap: "round" }],
      translate: [x - 12 * scale, y - 12 * scale],
      scale,
    })
  }
  function button(x, y, w, h, label, id, on = false, color) {
    box(x, y, w, h, Math.min(h / 2, 11), on ? MINT : SOFT, id)
    text(label, x + w / 2, y + h / 2 + 4.5, 13, color || (on ? BG : FG), 600, "center", w - 6)
  }
  function tool(x, y, symbol, id, hint, color = FG) {
    box(x, y, 32, 30, 10, SOFT, id, hint)
    icon(symbol, x + 16, y + 15, color, 0.7)
  }
  box(0, 0, 387, 312, 18, BG)
  return { nodes, box, text, dot, icon, button, tool }
}

function refresh(input) {
  return run(input, null)
}
function action(input) {
  return run(input, input.action)
}
function run(input, event) {
  const c = canvas(),
    { box, text, dot, icon, button, tool } = c
  const now = input.now || Date.now(),
    cfg = input.settings || {},
    source = input.source || {}
  let data,
    s = input.storage || {},
    id = event?.id || ""
  try {
    if (source.status === "ready") data = JSON.parse(source.text)
  } catch (_) {}
  const out = { canvas: { height: 312, nodes: c.nodes }, storage: s, status: { state: "running", label: "米家岛仔插件" } }
  if (!data || data.state !== "ready" || !Array.isArray(data.devices)) {
    const initial = source.status === "unconfigured" || !source.status
    const title = data?.message || (initial ? "连接米家桥接程序" : "暂时无法连接")
    out.status = { state: initial ? "idle" : "offline", label: title }
    icon("home", 193, 54, MINT, 1.7)
    text(title, 193, 107, 19, FG, 700, "center", 345)
    text("1    启动本机桥接，选择扫码或演示", 30, 153, 14, MUTED)
    text("2    复制配对码，在岛仔插件详情授权数据源", 30, 185, 14, MUTED)
    text("3    保持桥接程序运行，等待自动同步", 30, 217, 14, MUTED)
    box(26, 246, 335, 40, 12, CARD)
    text("http://127.0.0.1:39861/status", 193, 272, 14, MINT, 600, "center")
    return out
  }
  if (s.account && s.account !== data.account) {
    // Trying the demo should leave an existing household's preferences intact.
    if (data.demo)
      s = { saved: { account: s.account, fav: s.fav, alias: s.alias, metric: s.metric, pin: s.pin, boards: s.boards, layouts: s.layouts, orders: s.orders, home: s.home } }
    else s = s.saved?.account === data.account ? s.saved : {}
  }
  out.storage = s
  s.account = data.account
  s.fav = s.fav || []
  s.alias = s.alias || {}
  s.metric = s.metric || {}
  s.view = s.view || "list"
  s.page = s.page || 0
  const homes = data.homes,
    all = data.devices
  const home = homes.find((h) => h.id === s.home) || homes[0] || { id: "empty", name: "我的家" }
  s.home = home.id
  const devices = all.filter((d) => d.home === home.id)
  const byId = (k) => devices.find((d) => d.id === k)
  // Device order is a local projection. Keep discovery order for metrics and defaults.
  s.orders = s.orders || {}
  const sortSize = 10
  function ordered(ids) {
    const ranks = new Map((ids || []).map((key, i) => [key, i]))
    return devices.slice().sort((a, b) => (ranks.get(a.id) ?? ranks.size) - (ranks.get(b.id) ?? ranks.size))
  }
  if (s.view === "sort" && s.sorting?.home !== home.id) {
    delete s.sorting
    s.view = "list"
    s.page = 0
  }
  function sortAction() {
    const edit = s.sorting
    if (id === "sortcancel" || id === "sortsave") {
      const save = id === "sortsave"
      if (save) {
        if (edit.order) s.orders[home.id] = edit.order
        else delete s.orders[home.id]
      }
      move("list")
      s.page = save ? 0 : edit.page
      delete s.sorting
      if (save) msg(edit.order ? "已保存设备顺序" : "已恢复默认顺序")
      return
    }
    if (id === "prev" || id === "next") {
      s.page = Math.max(0, s.page + (id === "prev" ? -1 : 1))
      return
    }
    if (id === "sortreset") {
      edit.order = null
      delete edit.pick
      s.page = 0
      return
    }
    const ids = ordered(edit.order).map(d => d.id)
    let from = edit.pick, to
    if (id === "reorder" && event.interaction?.outcome === "reorder") {
      const drag = event.interaction
      if (!drag.from?.startsWith("slot_") || !drag.to?.startsWith("slot_")) return
      from = drag.from.slice(5)
      to = drag.to.slice(5)
    } else if (id.startsWith("slot_")) {
      to = id.slice(5)
      if (!ids.includes(to)) return
      if (!ids.includes(from)) {
        edit.pick = to
        return
      }
    } else if (id === "sorttop") to = ids[0]
    else if (id === "sortend") to = ids[ids.length - 1]
    else return
    const a = ids.indexOf(from), b = ids.indexOf(to)
    delete edit.pick
    if (a < 0 || b < 0 || a === b) return
    ids.splice(b, 0, ids.splice(a, 1)[0])
    edit.order = ids
    s.page = Math.floor(b / sortSize)
  }
  const scenes = data.scenes.filter((a) => a.home === home.id)
  const props = (d) => (d ? data.schemas[d.schema] || [] : [])
  const prop = (d, key) => props(d).find((p) => p.id === key)
  const get = (d, p) => d && p && Array.isArray(d.values) ? d.values[props(d).indexOf(p)] : null
  const name = (d) => s.alias[d.id] || d.name
  const power = (d) => props(d).find((p) => p.key === "on" && p.write && p.type === "bool")
  const active = (d) => d.online === true
  const online = devices.filter(active),
    offline = devices.filter((d) => d.online === false)
  const hasPower = online.filter((d) => d.watts != null),
    meters = devices.filter((d) => d.day != null)
  const sum = (ds, k) => ds.length && ds.every(d => Number.isFinite(d[k])) ? round(ds.reduce((n, d) => n + d[k], 0)) : null
  const wattsTotal = sum(hasPower, "watts"), dayTotal = sum(meters, "day"), monthTotal = sum(meters, "month")
  const watts = wattsTotal == null ? "—" : wattsTotal + " W"
  const day = dayTotal == null ? "—" : dayTotal.toFixed(2) + " 度"
  function findReading(keys) {
    for (const d of online) {
      const p = props(d).find((p) => keys.includes(p.key) && get(d, p) != null)
      if (p) return show(p, get(d, p))
    }
    return "—"
  }
  const temp = findReading(["temperature"]),
    humidity = findReading(["relative-humidity", "humidity"])
  const climate = temp + "   " + humidity
  const stale = !data.demo && Math.abs(now / 1000 - data.at) > 75
  const receipt = data.receipt
  const complete = data.complete === true
  // Acceptance and device readback arrive independently through the host.
  function finish(message) {
    delete s.pending
    msg(message)
  }
  const pending = s.pending
  if (pending) {
    const write = event?.lastWrite
    if (write && !pending.ref) {
      if (write.status === 202 && write.body?.ref) pending.ref = write.body.ref
      else finish(write.body?.message || "提交失败，请核对设备状态")
    }
    if (s.pending && pending.ref && receipt?.ref === pending.ref) {
      if (["error", "failed", "unconfirmed"].includes(receipt.state)) {
        finish(receipt.message || "设备未确认，显示最近读数")
      } else if (!pending.read && ["ok", "confirmed"].includes(receipt.state)) {
        finish("米家已接收指令")
      } else if (pending.read && receipt.state === "confirmed" && data.snapshotId &&
                 data.snapshotId !== pending.snapshotId) {
        const device = all.find(d => d.id === pending.id)
        const property = prop(device, pending.prop)
        if (property && get(device, property) === pending.value) finish("设备已确认目标状态")
      }
    }
    if (s.pending && (now >= pending.expires || stale)) finish("未收到确认，显示最近读数")
  }
  let busy = receipt?.state === "pending" || !!s.pending
  const tabs = [
    ["list", "设备"],
    ["fav", "收藏"],
    ["scenes", "场景"],
    ["energy", "用电"],
    ["settings", "设置"],
  ]
  const layouts = [
    [4, 2, "大卡片"], [6, 2, "紧凑卡片"], [8, 2, "双列列表"], [12, 3, "三列网格"],
  ]
  s.layouts = s.layouts || {}
  const layout = () => layouts.find(([count]) => count === s.layouts[s.view]) || layouts[2]
  const rooms = Array.from(new Set(devices.map((d) => d.room)))
  const kinds = Array.from(new Set(devices.map((d) => d.kind)))
  if (s.defaultRoom !== cfg.room) {
    s.room = cfg.room === "全部" ? "" : cfg.room
    s.defaultRoom = cfg.room
  }
  if (!rooms.includes(s.room)) s.room = ""
  if (!kinds.includes(s.kind)) s.kind = ""
  const selected = byId(s.selected),
    p = prop(selected, s.attr)
  const scene = scenes.find((a) => a.id === s.scene)
  const choices = { homes: homes.map((h) => h.name), room: ["全部房间", ...rooms], kind: ["全部类型", ...kinds] }
  const allowed = (d) => active(d) && !stale && !busy
  function summary(d) {
    if (s.pending?.id === d.id) return "等待确认"
    if (!active(d)) return d.online === false ? "已离线" : "状态未知"
    const a = prop(d, s.metric[d.id])
    if (a && get(d, a) != null) return a.label + " " + show(a, get(d, a))
    const on = power(d)
    if (on && get(d, on) === false) return "已关闭"
    const readings = props(d).filter((q) => q.key !== "on" && q.read && get(d, q) != null)
    if (d.watts != null) return d.watts + " W"
    if (!readings.length) return on && get(d, on) === true ? "已开启" : "在线"
    const value = readings
      .slice(0, 2)
      .map((q) => show(q, get(d, q)))
      .join(" · ")
    return value
  }
  const custom = cfg.free_mix == null ? (!cfg.pin || cfg.pin === "custom") : String(cfg.free_mix) === "true"
  function cost(key) {
    const value = sum(meters, key)
    return value == null ? "—" : "约¥" + (value * Number(cfg.price ?? 0.58)).toFixed(2)
  }
  const batteryLevels = online.map(d => {
    const q = props(d).find(q => q.key === "battery-level")
    return q && get(d, q)
  }).filter(v => typeof v === "number")
  const switches = online.map(d => {
    const q = props(d).find(q => q.key === "on" && q.read && q.type === "bool")
    return q && get(d, q)
  }).filter(v => typeof v === "boolean")
  const stats = {
    online: ["在线", online.length + "台"], offline: ["离线", offline.length + "台"],
    total: ["设备总数", devices.length + "台"], running: ["已开启", switches.length ? switches.filter(Boolean).length + "台" : "—"],
    temp: ["温度", temp], humidity: ["湿度", humidity],
    watts: ["功率", watts], battery: ["最低电量", batteryLevels.length ? Math.min(...batteryLevels) + "%" : "—"],
    day: ["今日用电", day], month: ["本月用电", monthTotal == null ? "—" : monthTotal.toFixed(2) + "度"],
    todaycost: ["今日电费", cost("day")], monthcost: ["本月电费", cost("month")],
  }
  const statKeys = Object.keys(stats), maxItems = 24
  if (!complete) for (const key of statKeys) {
    if (stats[key][1] !== "—") stats[key][1] += " · 部分数据"
  }
  s.boards = s.boards || {}
  const defaults = ["online", "offline", "temp", "humidity", "watts", "day"]
    .filter(key => stats[key][1] !== "—").map(key => ({key}))
  const board = s.boards[home.id] || { items: defaults, pair: true }
  const items = board.items
  if (s.view === "pinadd") move("pinhelp")
  const indexOfItem = item => items.findIndex(a => a.device === item.device && a.key === item.key)
  const isEnabled = () => board.enabled !== false
  let sourceDevice = byId(s.pinSource)
  function reading(item) {
    if (item.device) {
      const d = byId(item.device), q = prop(d, item.key)
      const title = d ? name(d) + " " + (q?.label || "在线状态") : "设备不可用"
      const raw = !d ? "—" : !active(d) ? (d.online === false ? "离线" : "未知")
        : item.key === "status" ? "在线" : q ? show(q, get(d, q)) : "—"
      const value = complete || raw === "—" ? raw : raw + " · 部分数据"
      return [item.label || title, value, title]
    }
    const [title, value] = stats[item.key] || ["不可用", "—"]
    return [item.label || title, value, title]
  }
  function toggleItem(item) {
    const index = indexOfItem(item)
    if (index >= 0) items.splice(index, 1)
    else if (items.length < maxItems) items.push(item)
    else return msg("最多 24 项，请先取消一项")
    s.boards[home.id] = board
    s.preview = 0
    delete s.flash
  }
  function defaultRank(item) {
    if (!item.device) return statKeys.indexOf(item.key)
    const d = byId(item.device)
    return d ? statKeys.length + devices.indexOf(d) * 100 + 1 + props(d).findIndex(q => q.id === item.key) : Infinity
  }
  function move(view) {
    s.view = view
    s.page = 0
    delete s.draft
    delete s.flash
  }
  function msg(str) {
    s.flash = str
    s.until = now + 6500
  }
  function send(body) {
    if (stale || busy || out.request) {
      msg(stale ? "状态过期，等待同步" : "上一条指令尚未完成")
      return
    }
    out.request = { key: "control", method: "POST", body: { account: data.account, ...body } }
    const q = body.op === "set" ? prop(byId(body.id), body.prop) : null
    s.pending = { op: body.op, id: body.id, prop: body.prop, value: body.value,
      read: !!q?.read, snapshotId: data.snapshotId,
      expires: now + 15000, ref: null }
    busy = true
    msg("正在提交…")
  }
  function openDevice(device) {
    s.back = s.view === "fav" ? "fav" : "list"
    s.returnPage = s.page
    s.selected = device.id
    move("device")
  }
  function stage(q) {
    s.attr = q.id
    s.devicePage = s.page
    move("edit")
    const value = get(selected, q)
    if (value != null) s.draft = value
    else if (q.type === "number") s.draft = q.bounds[0]
  }
  function adjust(q, n) {
    const [lo, hi, step] = q.bounds
    s.draft = round(
      lo + Math.max(0, Math.min(Math.floor((hi - lo) / step + 1e-6), Math.round((n - lo) / step))) * step,
    )
  }
  function back() {
    if (s.view === "pinhelp") return move("settings")
    if (s.view === "pinorder") return move("pinhelp")
    if (s.view === "pinprops") {
      move("pindev")
      s.page = s.pinDevicePage || 0
      return
    }
    if (["pindev", "pinlabel"].includes(s.view)) {
      move(s.view === "pinlabel" ? "pinorder" : "pinhelp")
      s.page = s.boardPage || 0
      return
    }
    if (["edit", "alias", "metric", "number"].includes(s.view)) {
      if (s.view === "number") {
        s.view = "edit"
        return
      }
      move("device")
      s.page = s.devicePage || 0
    } else if (s.view === "device") {
      move(s.back || "list")
      s.page = s.returnPage || 0
    } else if (s.view === "confirm") move("scenes")
    else if (s.view === "writeconfirm") {
      s.view = s.confirmFrom || "edit"
      s.page = s.devicePage || 0
      delete s.confirmFrom
    } else if (["kind", "room", "search"].includes(s.view)) move("filters")
    else move("list")
  }
  // Identifiers on controls bind to the actual device, not a mutable list index.
  if (!event?.lastWrite && id) {
    const n = Number(id.split("_")[1])
    if (s.view === "sort") sortAction()
    else if (id === "sortstart" && s.view === "list") {
      s.sorting = {home: home.id, page: s.page, order: s.orders[home.id] || null}
      const anchor = ordered(s.sorting.order).findIndex(d => d.id === s.sortAnchor)
      move("sort")
      s.page = Math.max(0, Math.floor(anchor / sortSize))
    }
    else if (tabs.some((t) => t[0] === id)) move(id)
    else if (id.startsWith("layout_") && ["list", "fav"].includes(s.view) && layouts.some(([count]) => count === n)) {
      // Keep the first visible device on screen across changes of page size.
      s.page = Math.floor(s.page * layout()[0] / n)
      s.layouts[s.view] = n
    }
    else if (id === "back") back()
    else if (id === "prev") s.page = Math.max(0, s.page - 1)
    else if (id === "next") s.page++
    else if (["filters", "room", "kind", "search", "homes", "help", "pinhelp"].includes(id)) move(id)
    else if (id === "pinorder" || id === "pindev") {
      s.boardPage = s.page
      move(id)
    } else if (id.startsWith("pinstat_") && statKeys.includes(id.slice(8))) toggleItem({key: id.slice(8)})
    else if (id.startsWith("pinsrc_") && byId(id.slice(7))) {
      s.pinDevicePage = s.page
      s.pinSource = id.slice(7)
      sourceDevice = byId(s.pinSource)
      move("pinprops")
    } else if (id.startsWith("pinprop_") && sourceDevice) {
      const key = id.slice(8)
      if (key === "status" || prop(sourceDevice, key)?.read) toggleItem({device: sourceDevice.id, key})
    } else if (["pinhelp", "pinorder"].includes(s.view) && id.startsWith("board")) {
      s.boards[home.id] = board
      if (id === "boardtoggle") board.enabled = !isEnabled()
      if (id === "boardpreview") s.preview = (s.preview || 0) + 1
      if (id === "boardreset") {
        items.sort((a,b) => defaultRank(a) - defaultRank(b))
        s.page = s.preview = 0
        msg("已恢复顺序，保留所选指标")
      }
      if (id === "boardpair" || id === "boardsolo") {
        board.pair = id === "boardpair"
        s.preview = 0
      }
      if (items[n]) {
        if (id.startsWith("boarddrop_")) {
          items.splice(n, 1)
        } else if (id.startsWith("boardup_") && n > 0) {
          items.splice(n - 1, 0, items.splice(n, 1)[0])
          s.page = Math.floor((n - 1) / 3)
        } else if (id.startsWith("boardname_")) {
          s.boardPage = s.page
          s.pinIndex = n
          move("pinlabel")
        }
      }
    }
    else if (id === "clear") {
      s.room = ""
      s.kind = ""
      s.query = ""
      move("list")
    } else if (id.startsWith("pick_")) {
      if (s.view === "homes" && homes[n]) {
        s.home = homes[n].id
        s.room = ""
        s.kind = ""
        s.query = ""
        move("list")
      } else if (["room", "kind"].includes(s.view)) {
        s[s.view] = n ? choices[s.view][n] : ""
        move("list")
      }
    } else if (id.startsWith("dev_") && byId(id.slice(4))) openDevice(byId(id.slice(4)))
    else if (id.startsWith("on_") || id.startsWith("off_")) {
      const d = byId(id.slice(id.indexOf("_") + 1))
      const q = d && power(d)
      const target = id.startsWith("on_")
      if (q && allowed(d) && get(d, q) === !target) {
        if (q.requiresConfirm === false) {
          send({ op: "set", id: d.id, prop: q.id, value: target })
        } else {
          s.selected = d.id
          s.attr = q.id
          s.confirmFrom = s.view
          s.devicePage = s.page
          move("writeconfirm")
          s.draft = target
          return run({ ...input, storage: s }, null)
        }
      }
    } else if (id.startsWith("scene_")) {
      s.scene = id.slice(6)
      move("confirm")
    } else if (id === "run" && s.view === "confirm" && scene) {
      send({ op: "scene", id: scene.id, confirm: true })
      move("scenes")
    } else if (id === "save") {
      const v = trim(event.form?.query, 24)
      if (s.view === "pinlabel" && items[s.pinIndex]) {
        items[s.pinIndex].label = trim(v, 8)
        back()
      }
      if (s.view === "search") {
        s.query = v
        move("list")
      }
      if (s.view === "alias" && selected) {
        s.alias[selected.id] = v
        back()
      }
      if (s.view === "number" && p) {
        const num = p.key === "color" && /^#?[0-9a-f]{6}$/i.test(v) ? parseInt(v.replace("#", ""), 16) : Number(v)
        if (v && Number.isFinite(num) && num >= p.bounds[0] && num <= p.bounds[1]) {
          adjust(p, num)
          back()
        } else msg("数值无效，请检查输入范围")
      }
    } else if (selected) {
      const k = selected.id
      if (id === "star") {
        if (s.fav.includes(k)) s.fav = s.fav.filter((v) => v !== k)
        else s.fav.push(k)
        msg(s.fav.includes(k) ? "已加入收藏" : "已取消收藏")
      } else if (id === "first") {
        s.fav = [k, ...s.fav.filter((v) => v !== k)]
        msg("已置于收藏首位")
      } else if (id === "pin") {
        s.pin = k
        msg("关闭自由搭配并选「指定设备」")
      } else if (id === "alias" || id === "metric") {
        s.devicePage = s.page
        move(id)
      } else if (id.startsWith("metric_")) {
        s.metric[k] = id.slice(7)
        back()
      } else if (id.startsWith("attr_")) {
        const q = prop(selected, id.slice(5))
        if (q?.write && active(selected)) stage(q)
      } else if (p && s.view === "edit") {
        if (id === "number" && p.bounds) s.view = "number"
        if (id.startsWith("step_") && p.bounds) adjust(p, s.draft + n * p.bounds[2])
        if (id.startsWith("pct_") && p.bounds) adjust(p, p.bounds[0] + ((p.bounds[1] - p.bounds[0]) * n) / 100)
        if (id.startsWith("rgb_") && p.key === "color") adjust(p, n)
        if (id.startsWith("opt_") && p.options?.[n]) s.draft = p.options[n][0]
        if (id === "yes" || id === "no") s.draft = id === "yes"
        if (id === "apply" && active(selected) && p.write && (s.draft != null || p.type === "action")) {
          if (p.type === "action" || p.requiresConfirm !== false) {
            s.confirmFrom = "edit"
            s.view = "writeconfirm"
          } else {
            send({ op: "set", id: k, prop: p.id, value: s.draft ?? null, confirm: false })
            move("device")
            s.page = s.devicePage || 0
          }
        }
      } else if (p && s.view === "writeconfirm" && id === "confirmwrite" && active(selected) && p.write) {
        send({ op: "set", id: k, prop: p.id, value: s.draft ?? null, confirm: true })
        move(["list", "fav"].includes(s.confirmFrom) ? s.confirmFrom : "device")
        delete s.confirmFrom
        s.page = s.devicePage || 0
      }
    }
    if (s.home !== home.id) return run({ ...input, storage: s }, null)
  }
  if (
    id &&
    ((s.view === "device" && s.selected !== selected?.id) ||
      (s.view === "edit" && s.attr !== p?.id) ||
      (s.view === "confirm" && s.scene !== scene?.id))
  ) {
    return run({ ...input, storage: s }, null)
  }
  if (["device", "metric", "alias", "number", "edit", "writeconfirm"].includes(s.view) && !selected) move("list")
  if (["number", "edit", "writeconfirm"].includes(s.view) && !p) move("device")
  if (s.view === "confirm" && !scene) move("scenes")

  function header(title, sub) {
    tool(13, 12, "back", "back", "返回")
    text(title, 56, 33, 17, FG, 700, "left", 199)
    text(sub, 371, 32, 12, MUTED, 400, "right", 114)
  }
  function empty(title, note) {
    text(title, 193, 173, 16, FG, 600, "center")
    text(note, 193, 201, 12, MUTED, 400, "center")
  }
  function pages(items, count, paint) {
    const total = Math.max(1, Math.ceil(items.length / count))
    s.page = Math.min(s.page, total - 1)
    items.slice(s.page * count, (s.page + 1) * count).forEach((a, i) => paint(a, i, i + s.page * count))
    if (total > 1) {
      if (s.page > 0) tool(258, 275, "back", "prev", "上一页")
      text(s.page + 1 + " / " + total, 311, 295, 12, MUTED, 600, "center", 50)
      if (s.page < total - 1) tool(340, 275, "next", "next", "下一页")
    }
  }
  let foot = data.message || ""
  if (s.until > now && s.flash) foot = s.flash
  if (stale) foot = "状态过期，已暂停控制"
  const view = s.view
  if (tabs.some((t) => t[0] === view)) {
    icon("home", 26, 23, MINT, 0.95)
    box(42, 7, 115, 33, 10, BG, "homes", "切换家庭")
    text(home.name, 47, 30, 17, FG, 700, "left", 91)
    icon("down", 147, 24, MUTED, 0.65)
    if (view === "list") button(160, 10, 49, 28, "排序", "sortstart", false, MINT)
    dot(220, 24, 3.5, stale ? PINK : MINT)
    if (complete) {
      text(online.length + " 在线", 230, 29, 12, FG, 600, "left", 58)
      text(offline.length + " 离线", 290, 29, 12, MUTED, 400, "left", 48)
    } else {
      text("部分数据", 230, 22, 10, GOLD, 600, "left", 108)
      text(online.length + " 在线 · " + offline.length + " 离线", 230, 36, 10, FG, 500, "left", 108)
    }
    tool(342, 9, "filter", "filters", "筛选设备")
    tabs.forEach(([key, title], i) => {
      const x = 13 + i * 73
      box(x, 48, 68, 29, 10, view === key ? MINT : CARD, key)
      text(title, x + 34, 67, 13, view === key ? BG : MUTED, 600, "center")
    })
  }
  if (view === "list" || view === "fav") {
    const query = (s.query || "").toLowerCase()
    const base =
      view === "fav"
        ? s.fav.map(byId).filter(Boolean)
        : ordered(s.orders[home.id]).filter(
            (d) =>
              (!s.room || s.room === d.room) &&
              (!s.kind || s.kind === d.kind) &&
              (!query || [name(d), d.name, d.room, d.kind, d.model].join(" ").toLowerCase().includes(query)),
          )
    const rows = base.filter(
      (d) =>
        !(cfg.hide_offline === "true" && d.online === false) &&
        !(cfg.hide_read === "true" && !props(d).some((q) => q.write)),
    )
    const filters = view === "list" ? [s.room, s.kind, s.query].filter(Boolean).join(" · ") : ""
    const [count, columns, title] = layout()
    text(filters || climate, 15, 99, 12, filters ? GOLD : MUTED, 600, "left", 101)
    icon("bolt", 125, 95, GOLD, 0.52)
    text(watts, 135, 99, 11, GOLD, 600, "left", 57)
    text("每页", 199, 99, 11, MUTED)
    box(226, 81, 115, 26, 9, BG)
    layouts.forEach(([size, , label], i) => {
      const x = 226 + i * 29, current = size === count
      box(x, 82, 27, 24, 7, current ? MINT : SOFT, "layout_" + size, label + " · 每页 " + size + " 台")
      text(size, x + 13.5, 99, 12, current ? BG : FG, 600, "center", 26)
    })
    box(345, 81, 29, 26, 9, SOFT, "search", "搜索名称、房间或型号")
    icon("find", 359, 94, FG, 0.63)
    if (!rows.length)
      empty(
        view === "fav" ? "还没有收藏设备" : "没有匹配的设备",
        view === "fav" ? "进入设备详情，点右上角的星标" : "点右上角调整筛选或切换家庭",
      )
    const large = count === 4, compact = count === 6, narrow = columns === 3
    const width = narrow ? 117 : 178
    const pitch = large ? 82 : compact ? 54 : 41
    const height = pitch - (large ? 6 : 4)
    if (view === "list") delete s.sortAnchor
    pages(rows, count, (d, i) => {
      if (view === "list" && !i) s.sortAnchor = d.id
      const x = 13 + (i % columns) * (width + 5), y = 111 + Math.floor(i / columns) * pitch
      const q = power(d), v = q ? get(d, q) : null
      const tint = !active(d) || v === false ? MUTED : d.kind === "灯光" ? GOLD : MINT
      const toggle = q && v != null && allowed(d)
      const size = large ? 32 : 30, cx = x + width - size / 2 - (narrow ? 3 : 5)
      const cy = y + (large ? 23 : height / 2)
      const value = summary(d)
      const label = name(d) + " · " + d.room + " · " + value
      // The detail and power hit areas never overlap, even in the three-column grid.
      box(x, y, width, height, large ? 14 : 9, CARD)
      box(x, y, toggle ? cx - size / 2 - x - 1 : width, height, large ? 14 : 9, CARD, "dev_" + d.id, label)
      const left = large ? 38 : compact ? 32 : narrow ? 6 : 9
      const room = (toggle ? cx - size / 2 : x + width - 15) - x - left - 3
      if (large || compact) icon(iconFor(d.kind), x + (large ? 21 : 16), cy, tint, large ? 0.78 : 0.7)
      text(name(d), x + left, y + (large ? 27 : compact ? 20 : 15),
        large ? 14 : compact ? 13 : 12, FG, 600, "left", room)
      text(value, x + (large ? 13 : left), y + (large ? 56 : compact ? 39 : 30),
        large ? 13 : compact ? 12 : 11, tint, 500, "left", large ? width - 24 : room)
      if (toggle) {
        box(cx - size / 2, cy - size / 2, size, size, large ? 13 : 10,
          v ? MINT : SOFT, (v ? "off_" : "on_") + d.id, (v ? "关闭" : "开启") + name(d))
        icon("power", cx, cy, v ? BG : FG, 0.68)
      } else dot(x + width - 10, cy, 3, active(d) ? MINT : d.online === false ? PINK : MUTED)
    })
    foot = foot || (view === "fav" ? "收藏 " : "共 ") + rows.length + " 台  ·  " + title + (filters ? " · 筛选中" : "")
  } else if (view === "sort") {
    const edit = s.sorting
    const picked = byId(edit.pick)
    if (!picked) delete edit.pick
    text("设备排序", 15, 31, 17, FG, 700)
    text((complete ? "全屋 " : "部分 ") + devices.length + " 台", 100, 30, 12, MUTED)
    button(247, 9, 59, 31, "取消", "sortcancel")
    button(313, 9, 61, 31, "保存", "sortsave", true)
    if (picked) {
      text("已选 " + name(picked), 15, 66, 13, MINT, 600, "left", 190)
      button(211, 46, 77, 28, "置顶", "sorttop")
      button(296, 46, 78, 28, "置底", "sortend")
    } else {
      text(input.supportsCanvasReorder ? "长按拖动，或点选后再点目标位置" : "先点设备，再点目标位置", 15, 65, 12, MUTED)
      button(278, 46, 96, 28, "恢复默认", "sortreset")
    }
    pages(ordered(edit.order), sortSize, (d, i, idx) => {
      const x = 13 + (i % 2) * 183, y = 81 + Math.floor(i / 2) * 38
      const key = "slot_" + d.id, selected = d.id === edit.pick
      const start = c.nodes.length
      box(x, y, 178, 34, 9, selected ? MINT : CARD)
      text(idx + 1, x + 16, y + 22, 12, selected ? BG : MINT, 600, "center", 28)
      text(name(d), x + 33, y + 15, 12, selected ? BG : FG, 600, "left", 123)
      text(d.room || d.kind, x + 33, y + 28, 10, selected ? BG : MUTED, 400, "left", 123)
      for (let r = 0; r < 3; r++) for (let col = 0; col < 2; col++)
        dot(x + 161 + col * 5, y + 12 + r * 5, 1.2, selected ? BG : MUTED)
      if (input.supportsCanvasReorder === true) {
        const group = c.nodes.splice(start)
        c.nodes.push({id: key, group, clip: [x,y,178,34], hit: {reorder: {click: key}}})
      } else {
        c.nodes[start].hit = {action: key}
        c.nodes[start].hover = {hint: trim(name(d) + " · " + d.room, 40), fill: selected ? MINT : SOFT}
      }
    })
    foot = picked ? "可翻页选位置 · 再点原设备取消" : "只调整设备页 · 保存后生效"
  } else if (view === "device") {
    const d = selected
    tool(13, 12, "back", "back", "返回")
    text(name(d), 55, 32, 17, FG, 700, "left", 184)
    tool(266, 12, "filter", "metric", "显示参数与排序")
    tool(303, 12, "home", "pin", "设为常驻设备", s.pin === d.id ? MINT : MUTED)
    tool(340, 12, "star", "star", "切换收藏", s.fav.includes(d.id) ? GOLD : MUTED)
    text(d.room + "  /  " + d.kind, 17, 64, 12, MUTED, 400, "left", 164)
    text(active(d) ? "在线" : d.online === false ? "离线" : "状态未知", 185, 64, 12, active(d) ? MINT : PINK)
    button(293, 48, 79, 23, "改名", "alias")
    const highlight = {
      灯光: "brightness",
      空调: "target-temperature",
      风扇: "fan-level",
      插座: "electric-power",
      净化器: "pm2.5-density",
      窗帘: "target-position",
      加湿器: "target-humidity",
      扫地机: "status",
      音箱: "volume",
    }[d.kind]
    const lead = props(d).find((q) => q.key === highlight) || props(d).find((q) => q.key !== "on" && q.read)
    const focusValue = lead ? show(lead, get(d, lead)) : summary(d)
    const focus = complete || focusValue === "—" ? focusValue : focusValue + " · 部分"
    box(13, 79, 361, 55, 13, SOFT, lead?.write && allowed(d) ? "attr_" + lead.id : null)
    icon(iconFor(d.kind), 37, 106, MINT, 1)
    text(active(d) ? focus : "—", 60, 114, 22, FG, 700, "left", 125)
    text(lead?.label || "状态", 188, 111, 12, MUTED, 400, "left", 76)
    const q = power(d),
      v = q ? get(d, q) : null
    if (q && v != null && allowed(d))
      button(273, 90, 89, 33, v ? "关闭电源" : "开启电源", (v ? "off_" : "on_") + d.id, !!v)
    const list = props(d).filter((a) => a !== q || v == null)
    if (!list.length) empty("暂无更多属性", d.model)
    pages(list, 4, (a, i) => {
      const x = 13 + (i % 2) * 184,
        y = 142 + Math.floor(i / 2) * 65
      const act = a.write && allowed(d)
      box(x, y, 177, 59, 12, CARD, act ? "attr_" + a.id : null, a.label)
      text(a.label, x + 12, y + 21, 12, MUTED, 400, "left", 134)
      text(
        !active(d)
          ? "—"
          : a.type === "action"
            ? "执行"
            : get(d, a) == null && a.write
              ? "设置"
              : (complete || get(d, a) == null ? show(a, get(d, a)) : show(a, get(d, a)) + " · 部分"),
        x + 12,
        y + 45,
        15,
        act ? MINT : FG,
        600,
        "left",
        142,
      )
      if (act) icon("next", x + 160, y + 31, MUTED, 0.6)
      if (a.unit === "%" && get(d, a) > 0) box(x + 12, y + 53, Math.min(150, 1.5 * get(d, a)), 2, 1, MINT)
    })
    foot = foot || d.model
  } else if (view === "edit") {
    header(p.label, name(selected))
    const val = show(p, s.draft)
    text(
      p.type === "action" ? "确认执行此操作？" : val,
      193,
      94,
      p.type === "action" ? 21 : 30,
      MINT,
      700,
      "center",
      335,
    )
    if (p.type === "number") {
      const [lo, hi, step] = p.bounds
      const jump = Math.max(1, Math.round((hi - lo) / step / 10))
      if (p.key === "color") {
        ;[16777215, 16758597, 16015439, 65460, 49151, 12681471].forEach((v, i) => {
          box(29 + i * 56, 120, 45, 44, 12, "#" + v.toString(16).padStart(6, "0"), "rgb_" + v)
        })
        button(29, 180, 325, 34, "输入色值", "number")
      } else {
        box(30, 124, 327, 6, 3, SOFT)
        const w = (327 * (s.draft - lo)) / (hi - lo)
        if (w > 0) box(30, 124, w, 6, 3, MINT)
        dot(30 + w, 127, 6, MINT)
        ;[0, 25, 50, 75, 100].forEach((n, i) => {
          const target = round(lo + Math.round((((hi - lo) / step) * n) / 100) * step)
          button(15 + 72 * i, 145, 67, 27, String(target), "pct_" + n, target === s.draft)
        })
        button(16, 183, 61, 32, "−" + round(jump * step), "step_-" + jump)
        button(82, 183, 54, 32, "−", "step_-1")
        button(141, 183, 105, 32, "输入数值", "number")
        button(251, 183, 54, 32, "＋", "step_1")
        button(310, 183, 61, 32, "+" + round(jump * step), "step_" + jump)
      }
    } else if (p.type === "enum") {
      pages(p.options, 6, ([k, label], i, idx) =>
        button(15 + (i % 3) * 121, 122 + Math.floor(i / 3) * 45, 115, 39, label, "opt_" + idx, k === s.draft),
      )
    } else if (p.type === "bool") {
      button(48, 134, 140, 43, "开启", "yes", s.draft === true)
      button(199, 134, 140, 43, "关闭", "no", s.draft === false)
    } else text("目标：" + name(selected) + " · " + p.label + " → " + show(p, s.draft), 193, 156, 14, MUTED, 400, "center", 350)
    if (allowed(selected) && (s.draft != null || p.type === "action"))
      button(15, 229, 357, 39, p.type === "action" ? "确认执行" : "应用设置", "apply", true)
    foot = foot || "返回可取消，本页只提交一次"
  } else if (view === "scenes") {
    if (!scenes.length) empty("没有可用的手动场景", "请在米家 App 添加手动执行的场景")
    pages(scenes, 4, (a, i) => {
      const y = 87 + i * 46
      box(13, y, 361, 41, 11, CARD, "scene_" + a.id)
      icon("scene", 36, y + 20, GOLD)
      text(a.name, 60, y + 26, 14, FG, 600, "left", 232)
      text("执行", 315, y + 25, 13, MINT)
      icon("next", 355, y + 20, MINT, 0.55)
    })
    foot = foot || "来自米家 App 的手动场景"
  } else if (view === "confirm") {
    header("执行场景", home.name)
    icon("scene", 193, 94, GOLD, 1.7)
    text(scene.name, 193, 153, 22, FG, 700, "center", 335)
    text("将执行米家中为此场景配置的所有操作", 193, 186, 13, MUTED, 400, "center")
    button(17, 223, 169, 40, "取消", "back")
    if (!stale && !busy) button(198, 223, 171, 40, "确认执行", "run", true)
  } else if (view === "writeconfirm") {
    header("确认设备操作", name(selected))
    icon("bolt", 193, 91, GOLD, 1.5)
    text(name(selected), 193, 132, 19, FG, 700, "center", 330)
    text(p?.label || "设备指令", 193, 160, 15, MUTED, 500, "center", 330)
    text(p?.type === "action" ? "将执行此设备动作" : "目标值：" + show(p, s.draft), 193, 187, 14, MINT, 600, "center", 340)
    button(17, 223, 169, 40, "取消", "back")
    if (allowed(selected) && p.write) button(198, 223, 171, 40, "确认并发送", "confirmwrite", true)
  } else if (view === "energy") {
    const month = monthTotal
    const stats = [
      ["当前功率", watts],
      ["今日估算", day],
      ["本月估算", month != null ? month.toFixed(2) + " 度" : "—"],
    ]
    stats.forEach(([l, v], i) => {
      const x = 13 + i * 122
      box(x, 88, 116, 60, 12, CARD)
      text(l, x + 11, 109, 12, MUTED)
      text(v, x + 11, 135, 16, i === 0 ? GOLD : FG, 600, "left", 99)
    })
    const sorted = meters.slice().sort((a, b) => (b.watts || 0) - (a.watts || 0))
    if (!meters.length) empty("暂无可统计的设备", "仅统计返回实时功率的设备")
    pages(sorted, 3, (d, i) => {
      const y = 159 + i * 36
      box(13, y, 361, 32, 8, CARD, "dev_" + d.id, "今日约 " + d.day.toFixed(2) + " 度")
      text(name(d), 24, y + 21, 13, FG, 500, "left", 111)
      box(145, y + 14, 128, 5, 3, SOFT)
      if (d.watts > 0) box(145, y + 14, (128 * d.watts) / sorted[0].watts, 5, 3, GOLD)
      text(d.watts == null ? "—" : d.watts + " W", 360, y + 21, 13, GOLD, 600, "right", 82)
    })
    foot =
      foot ||
      (month != null ? "本月约 ¥" + (month * Number(cfg.price ?? 0.58)).toFixed(2) + " · 仅计采样时段" : "")
  } else if (view === "settings" || view === "filters") {
    const list =
      view === "settings"
        ? [
            ["家庭", home.name, "homes"],
            ["房间与类型", "筛选设备", "filters"],
            ["岛上显示", !isEnabled() ? "已关闭" : custom ? "自由搭配 · " + items.length + " 项" : "编辑自由搭配", "pinhelp"],
            ["电价与提醒", "在岛仔设置中调整", "help"],
          ]
        : [
            ["房间", s.room || "全部", "room"],
            ["设备类型", s.kind || "全部", "kind"],
            ["搜索", s.query || "名称或型号", "search"],
            ["清空筛选", "显示全部", "clear"],
          ]
    if (view === "filters") header("筛选设备", home.name)
    list.forEach(([l, r, k], i) => {
      const y = (view === "filters" ? 65 : 87) + i * 46
      box(13, y, 361, 41, 11, CARD, k)
      text(l, 26, y + 26, 14, FG, 600)
      text(r, 332, y + 26, 13, MUTED, 400, "right", 181)
      icon("next", 354, y + 21, MINT, 0.55)
    })
    foot = foot || (data.demo ? "当前为演示家庭" : "桥接正常 · " + devices.length + " 台设备")
  } else if (view === "pinhelp") {
    tool(13, 9, "back", "back", "返回")
    text("显示在岛上", 55, 30, 16, FG, 700)
    text(isEnabled() ? "已选 " + items.length + " 项" : "已关闭", 319, 29, 12, MUTED, 500, "right", 106)
    box(330, 12, 43, 23, 12, isEnabled() ? MINT : SOFT, "boardtoggle", "开关米家岛上数据")
    dot(isEnabled() ? 361 : 342, 23.5, 8.5, isEnabled() ? BG : FG)
    const step = board.pair ? 2 : 1, frames = Math.max(1, Math.ceil(items.length / step))
    const frame = (s.preview || 0) % frames
    const preview = items.slice(frame * step, (frame + 1) * step).map(reading)
    box(13, 45, 361, 49, 12, isEnabled() ? "#1A4143" : CARD, "boardpreview", "点击预览下一组")
    text("自由搭配", 25, 66, 14, FG, 600)
    text("预览  " + (frame + 1) + " / " + frames, 25, 83, 11, MUTED)
    box(112, 55, 250, 29, 15, "#09161B")
    if (!preview.length || stale) text(stale ? "等待同步" : "点选下方指标", 237, 74, 12, MUTED, 500, "center")
    else preview.forEach(([label,value],i) => {
      const w = 246 / preview.length, x = 115 + w * i
      dot(x + 10, 69, 3, i ? GOLD : MINT)
      text(label + " " + value, x + 18, 74, 12, FG, 600, "left", w - 22)
    })
    statKeys.forEach((key, i) => {
      const x = 13 + i % 4 * 91, y = 101 + Math.floor(i / 4) * 33
      const pos = indexOfItem({key}), on = pos >= 0
      const [label, value] = stats[key]
      box(x, y, 87, 28, 14, on ? MINT : CARD, "pinstat_" + key, label + " " + value)
      dot(x + 14, y + 14, 8, on ? BG : MUTED)
      if (on) text(pos + 1, x + 14, y + 17.5, 9, MINT, 700, "center", 16)
      else dot(x + 14, y + 14, 6.5, CARD)
      text(label, x + 28, y + 18.5, 12, on ? BG : FG, 600, "left", 56)
    })
    button(13, 205, 176, 29, "＋ 设备属性", "pindev")
    button(196, 205, 178, 29, "排序与改名", "pinorder")
    button(13, 241, 85, 27, "单项轮播", "boardsolo", !board.pair)
    button(104, 241, 85, 27, "两项并排", "boardpair", board.pair)
    button(196, 241, 178, 27, "恢复默认顺序", "boardreset")
    foot = foot || (!custom ? "请在岛仔米家设置启用自由搭配" : !isEnabled() ? "已暂停显示，保留选择" :
      !items.length ? "勾选指标后显示在岛上" : "数字为顺序 · 点预览切换下一组")
  } else if (view === "pinorder") {
    header("排序与改名", items.length + " / " + maxItems + " 项")
    text("点名称改标签 · 上移可跨页调整", 19, 70, 12, MUTED)
    if (!items.length) empty("还没有选择指标", "返回自由搭配页添加")
    pages(items, 3, (item, i, idx) => {
      const [label, value, title] = reading(item), y = 90 + i * 45
      box(13, y, 249, 41, 9, CARD, "boardname_" + idx, title + " · 点击修改标签")
      text(label, 23, y + 17, 13, FG, 600, "left", 144)
      text(title, 23, y + 33, 10, MUTED, 400, "left", 144)
      text(value, 252, y + 25, 13, MINT, 600, "right", 83)
      if (idx) button(267, y, 50, 41, "上移", "boardup_" + idx)
      button(322, y, 52, 41, "移除", "boarddrop_" + idx, false, PINK)
    })
    button(13, 231, 176, 35, "恢复默认顺序", "boardreset")
    button(196, 231, 178, 35, "完成", "pinhelp", true)
    foot = foot || "调整后自动保存"
  } else if (view === "pindev" || view === "pinprops") {
    const picking = view === "pindev"
    header(picking ? "选择设备" : sourceDevice ? name(sourceDevice) : "设备不可用", "已选 " + items.length + " 项")
    const options = picking ? ordered(s.orders[home.id]).map(d => [name(d), d.room, "pinsrc_" + d.id, -1])
      : sourceDevice ? ["status", ...props(sourceDevice).filter(q => q.read).map(q => q.id)].map(key => {
        const item = {device:sourceDevice.id,key}
        return [prop(sourceDevice, key)?.label || "在线状态", reading(item)[1], "pinprop_" + key, indexOfItem(item)]
      }) : []
    if (!options.length) empty("暂无设备", "返回后重新选择")
    pages(options, 8, ([label, value, action, pos], i) => {
      const x = 13 + (i % 2) * 184, y = 49 + Math.floor(i / 2) * 46
      const on = pos >= 0
      box(x, y, 177, 42, 10, on ? MINT : CARD, action, label)
      text(label, x + 11, y + 17, 13, on ? BG : FG, 600, "left", on ? 122 : 155)
      text(value, x + 11, y + 34, 11, on ? BG : MINT, 500, "left", 138)
      if (on) text(pos + 1, x + 158, y + 26, 13, BG, 700, "center", 28)
    })
    button(13, 238, 361, 29, "完成并返回自由搭配", "pinhelp", true)
    foot = foot || (picking ? "下一步选择要显示的属性" : "可多选 · 再点取消")
  } else if (view === "pinlabel") {
    const item = items[s.pinIndex]
    header("修改岛上标签", "最多 8 字")
    text(item ? reading(item)[2] : "未选择", 23, 80, 13, MUTED)
    box(18, 95, 282, 42, 10, SOFT)
    button(306, 95, 65, 42, "确定", "save", true)
    out.status.fields = [{ key: "query", label: "岛上标签", max: 8, value: item?.label || "" }]
    out.status.actions = [{ id: "save", label: "确定" }]
    text("例如「客厅温度」，留空恢复默认名称", 23, 168, 12, MUTED)
  } else if (view === "help") {
    header("插件设置", "米家")
    const lines = [
      "在岛仔「设置 → 米家」中开启岛上常驻，",
      "打开「启用自由搭配」并保存设置。",
      "在此处还可修改电价、隐藏选项和提醒。",
      "配对和退出账号请使用米家桥接程序。",
    ]
    lines.forEach((v, i) => text(v, 22, 92 + 34 * i, 14, MUTED))
    button(15, 230, 357, 38, "知道了", "settings", true)
  } else if (choices[view]) {
    header({ homes: "切换家庭", room: "选择房间", kind: "设备类型" }[view], "选择后自动返回")
    pages(choices[view], 8, (label, i, idx) =>
      button(
        13 + (i % 2) * 184,
        63 + Math.floor(i / 2) * 51,
        177,
        43,
        label,
        "pick_" + idx,
        view === "homes" ? homes[idx].id === s.home : idx === 0 ? !s[view] : label === s[view],
      ),
    )
  } else if (["search", "alias", "number"].includes(view)) {
    const title = { search: "搜索设备", alias: "本地设备别名", number: "输入目标数值" }[view]
    header(title, view === "search" ? home.name : name(selected))
    text(
      view === "search"
        ? "按名称、类型、房间或型号查找"
        : view === "alias"
          ? "仅在岛仔生效，留空可恢复原名"
          : p.key === "color"
            ? "输入六位 RGB 色值，如 #73E7BE"
            : "范围 " + p.bounds[0] + " – " + p.bounds[1] + "，步长 " + p.bounds[2],
      23,
      80,
      13,
      MUTED,
    )
    box(18, 95, 282, 42, 10, SOFT)
    button(306, 95, 65, 42, "确定", "save", true)
    out.status.fields = [
      {
        key: "query",
        label: title,
        max: 24,
        value: String(
          view === "search"
            ? s.query || ""
            : view === "alias"
              ? s.alias[selected.id] || ""
              : p.key === "color"
                ? show(p, s.draft)
                : s.draft,
        ),
      },
    ]
    out.status.actions = [{ id: "save", label: "确定" }]
    text("按回车键确认", 23, 168, 12, MUTED)
  } else if (view === "metric") {
    header("卡片显示", name(selected))
    const options = [{ id: "", label: "智能摘要" }, ...props(selected).filter((q) => q.read)]
    pages(options, 6, (q, i) =>
      button(
        13 + (i % 2) * 184,
        57 + Math.floor(i / 2) * 46,
        177,
        39,
        q.label,
        "metric_" + q.id,
        (s.metric[selected.id] || "") === q.id,
      ),
    )
    button(13, 206, 361, 43, "置于收藏首位", "first")
    foot = foot || "选择主页卡片显示的读数"
  }
  if (s.pending) foot = "等待确认"
  if (!complete) foot = foot ? "部分数据 · " + foot : "部分数据"
  if (data.demo) {
    text("演示", 17, 295, 12, GOLD, 600)
    text(foot, 56, 295, 12, MUTED, 400, "left", 195)
  } else text(foot, 17, 295, 12, stale ? PINK : MUTED, 400, "left", 235)
  const fav = s.fav.map(byId).filter(Boolean)
  const preset = custom ? "total" : cfg.pin
  const chosen =
    preset === "rotate" ? fav[Math.floor(now / 10000) % fav.length] : preset === "device" ? byId(s.pin) : null
  const pin = chosen
    ? [name(chosen), summary(chosen)]
    : preset === "air"
      ? ["环境", climate]
      : preset === "power"
        ? ["用电", watts + " · " + day]
        : ["米家", online.length + " 在线 · " + offline.length + " 离线"]
  out.pinned = {
    text: trim((data.demo ? "演示 " : "") + pin[0], 12),
    value: stale ? "等待同步" : trim(complete ? pin[1] : "部分数据 · " + pin[1], 24),
    icon: "chart",
  }
  if (custom && items.length && !stale) {
    const cards = [], step = board.pair ? 2 : 1
    for (let i = 0; i < items.length; i += step) {
      const row = items.slice(i, i + step).map(reading)
      const single = row.length === 1
      const nodes = []
      let width = 152
      row.forEach(([label, value], j) => {
        const x = j * 76, color = j ? GOLD : MINT
        const caption = trim((data.demo ? "演示 " : "") + label + " " + value, 60)
        const line = {text: caption, at: [x + 6, 15], size: 11, weight: 600, fill: "$text"}
        nodes.push({rect: [x, 5, 3, 12], r: 1, fill: color})
        if (single) {
          // A full-width clipping group would reserve its entire box even for short readings.
          const estimate = Array.from(caption).reduce((px, ch) =>
            px + (/^[ .,·:]/.test(ch) ? 4 : /[0-9]/.test(ch) ? 8 : /[a-z]/.test(ch) ? 9 : 12), 12)
          width = Math.min(152, estimate)
          if (estimate <= 152) {
            nodes.push(line)
            return
          }
        }
        const limit = single ? 143 : 67
        nodes.push({group: [{...line, max_width: limit, loop: {kind: "flow", period_ms: 4400}}],
          clip: [x + 6, 0, limit, 22]})
      })
      cards.push({width, fit_width: single, nodes})
    }
    out.pinned = {canvas: cards.length === 1 ? cards[0] : cards}
    if (input.supports_pinned_side_canvas === true) {
      const [label, value] = reading(items[Math.floor(now / 8000) % items.length])
      out.pinned.side_canvas = {width: 32, nodes: [
        {text: (complete ? trim(label, 3) : "部分"), at: [16, 9], align: "center", size: 9, fill: MINT, max_width: 32},
        {text: trim(value, 12), at: [16, 20], align: "center", size: 9, fill: "$text", max_width: 32}
      ]}
    }
  }
  if (s.pending && !stale) {
    out.pinned = { text: data.demo ? "演示 · 米家" : "米家", value: complete ? "等待确认" : "部分数据 · 等待确认", icon: "chart" }
  }
  if (!isEnabled() || (custom && !items.length)) delete out.pinned
  else if (input.supports_pinned_primary === true) out.pinned.primary = {view:"mijia"}
  if (!event && complete && !s.pending && !data.demo && !stale && cfg.alerts !== "false")
    alerts(out, all, props, get, cfg, now)
  return out
}

function alerts(out, all, props, get, cfg, now) {
  const s = out.storage,
    old = s.watch || {},
    watch = {},
    issues = []
  for (const d of all) {
    const last = old[d.id],
      entry = { online: d.online, flags: [] }
    watch[d.id] = entry
    const note = (label) => {
      entry.flags.push(label)
      if (last && !last.flags.includes(label)) issues.push([d, label])
    }
    if (d.online === false) {
      if (last?.online === true) note("设备离线")
      continue
    }
    if (!d.online) continue
    for (const p of props(d)) {
      const v = get(d, p),
        k = p.key
      if (v == null) continue
      if (
        ["battery-level", "filter-life-level"].includes(k) &&
        Number(cfg.battery ?? 15) > 0 &&
        v <= Number(cfg.battery ?? 15)
      )
        note(p.label + "不足")
      if (k === "temperature") {
        if (+cfg.hot && v > +cfg.hot) note("室温偏高")
        if (+cfg.cold && v < +cfg.cold) note("室温偏低")
      }
      if (k === "humidity" || k === "relative-humidity") {
        if (+cfg.wet && v > +cfg.wet) note("湿度偏高")
        if (+cfg.dry && v < +cfg.dry) note("湿度偏低")
      }
      if (k === "fault" && v) note("设备报告故障")
      if (k === "status") {
        entry.status = show(p, v)
        if (
          ["清扫中", "洗涤中", "工作中"].includes(last?.status) &&
          ["完成", "待机", "回充中", "充电中"].includes(entry.status)
        )
          note("任务已结束")
      }
      if (["contact-state", "door-state"].includes(k) && (v === true || show(p, v) === "打开")) {
        entry.open = last?.open || now
        if (+cfg.door && now - entry.open >= +cfg.door * 60000) note("门窗长时间未关")
      }
    }
    if (+cfg.watts && d.watts > +cfg.watts) note("功率过高")
  }
  if (issues.length) {
    const [d, label] = issues[0]
    out.notice = {
      id: "home_" + d.id + "_" + now,
      title: "米家 · " + label,
      body: trim(
        (s.alias[d.id] || d.name) + " · " + d.room + (issues.length > 1 ? " 等 " + issues.length + " 条异常" : ""),
        80,
      ),
    }
  }
  s.watch = watch
}
