// 机箱体温计 · 岛仔插件 SDK v1
// 纯函数模型：不常驻内存，所有历史数据保存在 storage 中。

function _num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
}

function _fmtTemp(v) {
    if (v === null || v === undefined || !isFinite(v)) return "未知";
    return (Math.round(v * 10) / 10) + "°C";
}

function _fmtPct(v) {
    if (v === null || v === undefined || !isFinite(v)) return "未知";
    return Math.round(v) + "%";
}

function _nowMs(input) {
    if (input && typeof input.now === "number" && isFinite(input.now) && input.now > 0) return input.now;
    return Date.now();
}

// 温度色阶：低温冰蓝 -> 舒适翠绿 -> 青柠 -> 琥珀黄 -> 橙 -> 高温红
function _tempColor(t) {
    if (t === null || t === undefined || !isFinite(t)) return "#9CA3AF";
    if (t < 40) return "#60A5FA";
    if (t < 52) return "#34D399";
    if (t < 65) return "#A3E635";
    if (t < 75) return "#FBBF24";
    if (t < 85) return "#FB923C";
    return "#F87171";
}

function _estW(s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c >= 48 && c <= 57) w += size * 0.6;
        else if (c === 176) w += size * 0.38; // °
        else w += size * 0.62;
    }
    return w;
}

// 无「机箱温度」标签的彩色常驻画布：CPU/GPU 各自数字独立随温度变色
function _pinnedCanvas(cpuT, gpuT) {
    var c1 = (cpuT !== null && cpuT !== undefined && isFinite(cpuT)) ? String(Math.round(cpuT)) + "°" : "--";
    var c2 = (gpuT !== null && gpuT !== undefined && isFinite(gpuT)) ? String(Math.round(gpuT)) + "°" : "--";
    var nodes = [];
    var x = 1;
    nodes.push({ text: "CPU", at: [x, 16], size: 12, weight: 800, color: "$text" });
    x += _estW("CPU", 12) + 5;
    nodes.push({ text: c1, at: [x, 16], size: 15, weight: 700, color: _tempColor(cpuT) });
    x += _estW(c1, 15) + 11;
    nodes.push({ text: "GPU", at: [x, 16], size: 12, weight: 800, color: "$text" });
    x += _estW("GPU", 12) + 5;
    nodes.push({ text: c2, at: [x, 16], size: 15, weight: 700, color: _tempColor(gpuT) });
    x += _estW(c2, 15) + 2;
    var width = Math.max(40, Math.min(156, Math.ceil(x)));
    return {
        canvas: {
            width: width,
            fit_width: true,
            height: 22,
            nodes: nodes
        }
    };
}

// 组装统一的状态页与常驻位输出
function _buildOutput(opt) {
    var st = {
        state: opt.state,
        label: opt.label,
        summary: opt.summary
    };
    if (opt.alert) st.alert = opt.alert;
    if (opt.metrics && opt.metrics.length > 0) st.metrics = opt.metrics;
    if (opt.series && opt.series.length >= 2 && opt.series.length <= 48) {
        st.series = opt.series;
        st.series_label = opt.seriesLabel || "温度趋势";
    }
    if (opt.note) st.note = opt.note;
    if (opt.tags && opt.tags.length > 0) st.tags = opt.tags;
    if (opt.observedAt) st.observed_at = opt.observedAt;
    if (opt.expiresAt && opt.observedAt && opt.expiresAt >= opt.observedAt) st.expires_at = opt.expiresAt;

    var out = {
        status: st,
        storage: opt.storage || null,
        pinned: opt.pinned || _pinnedCanvas(opt.cpuTemp, opt.gpuTemp)
    };
    out.status.actions = [
        { id: "reset_peak", label: "清零峰值" },
        { id: "mute_60", label: "静音60分" }
    ];
    if (opt.notice) out.notice = opt.notice;
    return out;
}

function _compute(input, extraMuteUntil) {
    var settings = (input && input.settings) || {};
    var storage = (input && input.storage && typeof input.storage === "object") ? input.storage : {};
    var nowMs = _nowMs(input);
    var nowSec = Math.floor(nowMs / 1000);

    var gpuWarn = _num(settings.gpu_warn, 85);
    if (gpuWarn < 40 || gpuWarn > 110) gpuWarn = 85;
    var cpuWarn = _num(settings.cpu_warn, 90);
    if (cpuWarn < 40 || cpuWarn > 120) cpuWarn = 90;
    var chartMetric = settings.chart_metric === "cpu" ? "cpu" : "gpu";
    var noticeOn = String(settings.notice_enabled === undefined ? "true" : settings.notice_enabled) !== "false";

    var cpuPeak = _num(storage.cpu_peak, 0);
    var gpuPeak = _num(storage.gpu_peak, 0);
    var mutedUntil = Math.max(_num(storage.muted_until, 0), extraMuteUntil || 0);
    var lastNoticeAt = _num(storage.last_notice_at, 0);
    var lastSampleAt = _num(storage.last_sample_at, 0);
    var cpuSeries = (storage.cpu_series && Array.isArray(storage.cpu_series)) ? storage.cpu_series.slice(-48) : [];
    var gpuSeries = (storage.gpu_series && Array.isArray(storage.gpu_series)) ? storage.gpu_series.slice(-48) : [];

    var source = (input && input.source) || { status: "unconfigured" };

    if (source.status === "unconfigured") {
        var nextStore0 = {
            cpu_peak: cpuPeak, gpu_peak: gpuPeak, muted_until: mutedUntil,
            last_notice_at: lastNoticeAt, last_sample_at: lastSampleAt,
            cpu_series: cpuSeries, gpu_series: gpuSeries
        };
        return _buildOutput({
            state: "idle",
            label: "待授权温度接口",
            summary: "请在「已安装」本插件的「授权数据源」里确认预填的本机地址即可，无需手打。",
            note: "本插件只连接你自己的电脑（127.0.0.1），不会向任何外部服务器发送温度或硬件信息。",
            pinnedValue: "待授权",
            storage: nextStore0
        });
    }

    if (source.status !== "ready" || !source.text) {
        var nextStore1 = {
            cpu_peak: cpuPeak, gpu_peak: gpuPeak, muted_until: mutedUntil,
            last_notice_at: lastNoticeAt, last_sample_at: lastSampleAt,
            cpu_series: cpuSeries, gpu_series: gpuSeries
        };
        return _buildOutput({
            state: "offline",
            label: "温度探针未连接",
            summary: "没读到后台温度服务，它可能还没启动或刚开机未就绪。",
            alert: "双击「启动温度服务.bat」拉起后台探针，几秒后此处会自动恢复。",
            note: "温度趋势与历史峰值已保留，恢复连接后接着显示。",
            tags: ["桥接离线"],
            pinnedValue: "探针离线",
            storage: nextStore1
        });
    }

    var data = null;
    try { data = JSON.parse(source.text); } catch (e) { data = null; }
    if (!data || typeof data !== "object" || data.ok !== true) {
        var nextStoreW = {
            cpu_peak: cpuPeak, gpu_peak: gpuPeak, muted_until: mutedUntil,
            last_notice_at: lastNoticeAt, last_sample_at: lastSampleAt,
            cpu_series: cpuSeries, gpu_series: gpuSeries
        };
        return _buildOutput({
            state: "idle",
            label: "正在读取传感器",
            summary: "探针正在初始化硬件驱动，稍等几秒就会自动出数。",
            pinnedValue: "初始化中",
            storage: nextStoreW
        });
    }

    var cpuT = (typeof data.cpu_temp === "number" && isFinite(data.cpu_temp)) ? data.cpu_temp : null;
    var gpuT = (typeof data.gpu_temp === "number" && isFinite(data.gpu_temp)) ? data.gpu_temp : null;
    var cpuL = (typeof data.cpu_load === "number" && isFinite(data.cpu_load)) ? data.cpu_load : null;
    var gpuL = (typeof data.gpu_load === "number" && isFinite(data.gpu_load)) ? data.gpu_load : null;
    var gpuName = (typeof data.gpu_name === "string" && data.gpu_name) ? data.gpu_name : "显卡";

    if (cpuT !== null && cpuT > cpuPeak) cpuPeak = cpuT;
    if (gpuT !== null && gpuT > gpuPeak) gpuPeak = gpuT;

    // 每 30 秒采一个点，保留最近 48 个（约 24 分钟趋势）
    if (nowMs - lastSampleAt >= 25000 || lastSampleAt === 0) {
        if (cpuT !== null) { cpuSeries.push(Math.round(cpuT * 10) / 10); cpuSeries = cpuSeries.slice(-48); }
        if (gpuT !== null) { gpuSeries.push(Math.round(gpuT * 10) / 10); gpuSeries = gpuSeries.slice(-48); }
        lastSampleAt = nowMs;
    }

    var overCpu = cpuT !== null && cpuT >= cpuWarn;
    var overGpu = gpuT !== null && gpuT >= gpuWarn;
    var overTemp = overCpu || overGpu;
    var nearHot = (gpuT !== null && gpuT >= gpuWarn * 0.9) || (cpuT !== null && cpuT >= cpuWarn * 0.9);

    var isMuted = mutedUntil > nowMs;
    var state = overTemp ? "error" : "running";
    var label = overTemp ? "高温告警" : (nearHot ? "温度偏高" : "温度舒适");
    if (overTemp && isMuted) label = "超温·提醒已静音";

    var summary;
    if (overTemp) {
        if (overGpu && overCpu) summary = "CPU 和显卡都超过了你的告警线，建议先缓缓当前负载。";
        else if (overGpu) summary = "显卡 " + Math.round(gpuT) + "°C 超过告警线 " + Math.round(gpuWarn) + "°C，CPU 还正常。";
        else summary = "CPU " + Math.round(cpuT) + "°C 超过告警线 " + Math.round(cpuWarn) + "°C，显卡还正常。";
    } else if (nearHot) {
        summary = "离设定的告警线还有不到 10% 空间，机箱风道还算扛得住，继续留意。";
    } else {
        var who = chartMetric === "gpu" ? "显卡" : "CPU";
        summary = "状态平稳。当前正看" + who + "的约 24 分钟温度走势。";
    }

    var alertText = "";
    if (overTemp) {
        var parts = [];
        if (overCpu) parts.push("CPU " + _fmtTemp(cpuT) + "（线 " + cpuWarn + "°C）");
        if (overGpu) parts.push("显卡 " + _fmtTemp(gpuT) + "（线 " + gpuWarn + "°C）");
        alertText = parts.join(" · ") + " 已超温：可降低一档画质、清理进风口灰尘，或检查风扇是否正常转。";
        if (isMuted) {
            var mLeft = Math.ceil((mutedUntil - nowMs) / 60000);
            alertText += "（提醒静音剩余约 " + mLeft + " 分钟）";
        }
    } else if (isMuted) {
        var leftMin = Math.ceil((mutedUntil - nowMs) / 60000);
        alertText = "超温提醒处于静音中，还剩约 " + leftMin + " 分钟自动恢复。";
    }

    var metrics = [
        { label: "CPU 温度", value: _fmtTemp(cpuT) },
        { label: "显卡温度", value: _fmtTemp(gpuT) },
        { label: "CPU 峰值", value: cpuPeak > 0 ? _fmtTemp(cpuPeak) : "--" },
        { label: "显卡峰值", value: gpuPeak > 0 ? _fmtTemp(gpuPeak) : "--" },
        { label: "CPU 负载", value: _fmtPct(cpuL) },
        { label: "显卡负载", value: _fmtPct(gpuL) }
    ];

    var shortGpu = gpuName.length > 42 ? gpuName.slice(0, 42) : gpuName;
    var note = "监测对象：" + shortGpu + "（取核心温度）\n曲线每 30 秒记一点，峰值在点「清零峰值」前一直累计。";

    var seriesArr = chartMetric === "gpu" ? gpuSeries : cpuSeries;
    var seriesLabel = chartMetric === "gpu" ? "显卡温度(°C)" : "CPU温度(°C)";

    var obsAt = (typeof data.ts === "number" && isFinite(data.ts)) ? data.ts : nowSec;

    var nextStore = {
        cpu_peak: cpuPeak,
        gpu_peak: gpuPeak,
        muted_until: mutedUntil,
        last_notice_at: lastNoticeAt,
        last_sample_at: lastSampleAt,
        cpu_series: cpuSeries,
        gpu_series: gpuSeries
    };

    var outOpt = {
        state: state,
        label: label,
        summary: summary,
        alert: alertText,
        metrics: metrics,
        series: seriesArr,
        seriesLabel: seriesLabel,
        note: note,
        tags: overTemp ? ["超温告警"] : (isMuted ? ["静音中", "10秒刷新"] : ["10秒刷新"]),
        observedAt: obsAt,
        expiresAt: Math.max(obsAt, nowSec) + 90,
        cpuTemp: cpuT,
        gpuTemp: gpuT,
        storage: nextStore
    };

    // 超温且未静音：冷却 10 分钟最多发一次岛上提醒
    if (overTemp && noticeOn && !isMuted && (nowMs - lastNoticeAt >= 600000 || nowSec * 1000 - lastNoticeAt >= 600000)) {
        var body = "当前 CPU " + (cpuT !== null ? Math.round(cpuT) + "°C" : "--") +
            "、显卡 " + (gpuT !== null ? Math.round(gpuT) + "°C" : "--") +
            "，已触发你的温度告警线。可以点按本卡片查看详情或静音 60 分钟。";
        outOpt.notice = {
            id: "temp-over-" + Math.floor(nowSec / 600),
            title: "机箱温度过高提醒",
            body: body.slice(0, 118)
        };
        nextStore.last_notice_at = nowMs;
    }

    return _buildOutput(outOpt);
}

function refresh(input) {
    return _compute(input || {}, 0);
}

function action(input) {
    input = input || {};
    var act = (input.action && input.action.id) ? input.action.id : "";
    var nowMs = _nowMs(input);
    if (act === "reset_peak") {
        var nextInput = {};
        for (var k in input) nextInput[k] = input[k];
        nextInput.storage = {};
        if (input.storage) {
            for (var k2 in input.storage) nextInput.storage[k2] = input.storage[k2];
        }
        nextInput.storage.cpu_peak = 0;
        nextInput.storage.gpu_peak = 0;
        return _compute(nextInput, 0);
    }
    if (act === "mute_60") {
        return _compute(input, nowMs + 3600000);
    }
    return _compute(input, 0);
}
