var stateColors = {
    running: "#62E9CD", paused: "#FFD084", succeeded: "#8FE6B4",
    idle: "#B6D0DD", error: "#FFACAD", offline: "#BAC6D3"
};

function shorten(value, limit) {
    var text = String(value || "");
    var width = 0;
    for (var i = 0; i < text.length; i++) {
        width += text.charCodeAt(i) > 255 ? 2 : 1;
        if (width > limit) return text.slice(0, i) + "…";
    }
    return text;
}

function textNode(value, x, y, size, color, weight) {
    return { text: value, at: [x, y], size: size, fill: color, weight: weight || 400 };
}

function temperature(value) {
    return typeof value === "number" ? value.toFixed(1) + "°" : "—";
}

function printerAction(printer, index) {
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(printer.ip)
        ? "printer-" + printer.ip.replace(/\./g, "-")
        : "row-" + index;
}

function drawPrinters(printers) {
    var rows = [];
    var columns = printers.length > 4 ? 2 : 1;
    var rowCount = Math.ceil(printers.length / columns);
    var expanded = columns === 1;
    var stride = expanded ? 88 : Math.min(68, Math.floor(350 / rowCount));
    var compact = stride < 48;
    var width = expanded ? 343 : 168;
    printers.forEach(function (printer, index) {
        var x = 22 + index % columns * 175;
        var y = 4 + Math.floor(index / columns) * stride;
        var color = stateColors[printer.state] || "#B6D0DD";
        var label = printer.label + (printer.percent == null ? "" : " · " + printer.percent + "%");
        var valid = printer.state !== "offline" && !printer.invalidAddress;
        rows.push({
            rect: [x, y, width, stride - 5], r: 8, fill: "#162731", stroke: "#355462",
            hit: { action: printerAction(printer, index) }, hover: { fill: "#21424C" }
        });
        rows.push(textNode("›", x + width - 13, y + (stride - 5) / 2, 15, "#B6D0DD"));
        rows.push(textNode(shorten(printer.name, expanded ? 26 : 17), x + 9, y + (expanded ? 17 : 9), expanded ? 16 : 10, "#F2F9FC", 700));
        var remaining = printer.remaining > 0 ? " · " + Math.ceil(printer.remaining / 60) + " 分" : "";
        rows.push(textNode(label + (compact ? "" : remaining), x + 9, y + (expanded ? 38 : 21), expanded ? 12 : 9, color, 600));
        if (!compact && valid) {
            rows.push(textNode("噴嘴 " + temperature(printer.nozzle) + " · 熱床 " + temperature(printer.bed),
                x + 9, y + (expanded ? 56 : 34), expanded ? 11 : 9, "#C0D5DF"));
        }
        if (expanded && printer.file) rows.push(textNode(shorten(printer.file, 36), x + 9, y + 71, 10, "#C0D5DF"));
        if (printer.percent != null) {
            var barWidth = width - 20;
            rows.push({ rect: [x + 9, y + stride - 10, barWidth, 2], r: 1, fill: "#345360" });
            var progress = Math.max(0, Math.min(100, printer.percent));
            if (progress > 0) rows.push({ rect: [x + 9, y + stride - 10, barWidth * progress / 100, 2], r: 1, fill: color });
        }
    });
    return { height: Math.max(40, rowCount * stride + 4), nodes: rows };
}

function duration(seconds) {
    if (typeof seconds !== "number" || seconds < 0) return "—";
    var minutes = Math.floor(seconds / 60);
    var hours = Math.floor(minutes / 60);
    return (hours ? hours + " 小時 " : "") + (minutes % 60) + " 分";
}

function detailTemperature(current, target) {
    var actual = typeof current === "number" ? current.toFixed(1) + " °C" : "—";
    var goal = typeof target === "number" ? Math.round(target) + " °C" : "—";
    return actual + " / " + goal;
}

function drawDetails(printer) {
    var color = stateColors[printer.state] || "#B6D0DD";
    var layer = printer.layer > 0
        ? printer.layer + (printer.layers > 0 ? " / " + printer.layers : "") : "—";
    var status = printer.label + (printer.percent == null ? "" : " · " + printer.percent + "%");
    var metrics = [
        ["噴嘴 · 目前 / 目標", detailTemperature(printer.nozzle, printer.nozzleTarget)],
        ["熱床 · 目前 / 目標", detailTemperature(printer.bed, printer.bedTarget)],
        ["列印層數", layer], ["預估剩餘", printer.remaining > 0 ? duration(printer.remaining) : "—"],
        ["已列印", duration(printer.elapsed)], ["區網 IP", printer.ip || "—"]
    ];
    var nodes = [
        { rect: [22, 4, 94, 25], r: 6, fill: "#22404A", hit: { action: "back" }, hover: { fill: "#315761" } },
        { ...textNode("‹  機器列表", 69, 20, 11, "#D7EFF2", 600), align: "center" },
        { rect: [22, 37, 343, 228], r: 9, fill: "#162731", stroke: "#355462" },
        textNode(shorten(printer.name, 23), 36, 60, 18, "#F2F9FC", 700),
        textNode(status, 36, 83, 12, color, 600),
        { rect: [36, 104, 315, 1], fill: "#355462" },
        textNode("列印檔案", 36, 118, 10, "#B6D0DD"),
        textNode(shorten(printer.file, 43) || "—", 36, 135, 12, "#F2F9FC"),
        { rect: [36, 150, 315, 1], fill: "#355462" }
    ];
    metrics.forEach(function (metric, i) {
        var x = i % 2 ? 197 : 36;
        var y = 165 + Math.floor(i / 2) * 33;
        nodes.push(textNode(metric[0], x, y, 10, "#B6D0DD"));
        nodes.push(textNode(metric[1], x, y + 15, 12, "#F2F9FC", 600));
    });
    if (printer.error) nodes.push(textNode("印表機錯誤碼 " + printer.error, 36, 280, 11, "#FFACAD"));
    return { height: printer.error ? 294 : 270, nodes: nodes };
}

function message(state, label, detail) {
    return {
        status: { state: state, label: label, summary: detail },
        canvas: { height: 66, nodes: [
            textNode(label, 28, 20, 16, "$text", 700),
            textNode(detail, 28, 45, 12, "$muted")
        ] }
    };
}

function refresh(input) {
    var source = input && input.source;
    if (!source || source.status === "unconfigured") {
        return message("idle", "請授權本機狀態橋", "http://127.0.0.1:39779/status");
    }
    if (source.status === "offline") return message("offline", "狀態橋未連線", "請啟動本機列印監控");
    var printers;
    try { printers = JSON.parse(source.text).printers; } catch (_) {}
    if (!Array.isArray(printers)) return message("error", "讀不到印表機狀態", "請檢查狀態橋網址");
    if (!printers.length) return message("idle", "尚未新增印表機", "在插件設定中新增機型與 IP，再儲存");
    printers = printers.slice(0, 20);
    var selected = input.storage && input.storage.selected;
    var clicked = input.action && input.action.id;
    if (clicked) selected = clicked === "back" ? null : clicked;
    var detail = printers.find(function (printer, index) { return printerAction(printer, index) === selected; });
    var online = printers.filter(function (printer) { return printer.state !== "offline" && !printer.invalidAddress; }).length;
    return {
        status: { state: online ? "idle" : "offline", label: online + "/" + printers.length + " 台在線" },
        canvas: detail ? drawDetails(detail) : drawPrinters(printers),
        storage: { selected: detail ? selected : null }
    };
}

function action(input) {
    return refresh(input);
}

