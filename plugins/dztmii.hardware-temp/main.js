// 机箱体温计 · 岛仔插件 SDK v1
// 纯函数模型：不常驻内存，所有历史数据保存在 storage 中。

var STALE_SECONDS = 120; // 采样有效期 120 秒，过期样本不续期、不写峰值/趋势、不告警
var SAMPLE_INTERVAL_MS = 25000; // 趋势每约 30 秒记一点，最多 48 点（约 24 分钟）

function _num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
}

function _validTemp(v) {
    if (typeof v !== "number" || !isFinite(v)) return null;
    if (v < 0 || v > 120) return null; // 合理温度范围 0~120°C，超界视为无效读数
    return Math.round(v * 10) / 10;
}

function _validLoad(v) {
    if (typeof v !== "number" || !isFinite(v)) return null;
    if (v < 0 || v > 100) return null; // 负载必须在 0~100%
    return Math.round(v);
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

function _baseStore(storage) {
    return {
        cpu_peak: _num(storage.cpu_peak, 0),
        gpu_peak: _num(storage.gpu_peak, 0),
        muted_until: _num(storage.muted_until, 0),
        last_notice_at: _num(storage.last_notice_at, 0),
        last_sample_at: _num(storage.last_sample_at, 0),
        last_ts: _num(storage.last_ts, 0),
        cpu_series: (storage.cpu_series && Array.isArray(storage.cpu_series)) ? storage.cpu_series.slice(-48) : [],
        gpu_series: (storage.gpu_series && Array.isArray(storage.gpu_series)) ? storage.gpu_series.slice(-48) : []
    };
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

// 无「机箱温度」标签的彩色常驻画布：CPU/GPU 各自数字独立随温度变色；无效/过期显示 -- 灰色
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
    if (opt.expiresAt && opt.observedAt) st.expires_at = opt.expiresAt;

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

    var st0 = _baseStore(storage);
    var mutedUntil = Math.max(st0.muted_until, extraMuteUntil || 0);
    st0.muted_until = mutedUntil;
    var cpuPeak = st0.cpu_peak;
    var gpuPeak = st0.gpu_peak;
    var lastNoticeAt = st0.last_notice_at;
    var lastSampleAt = st0.last_sample_at;
    var lastTs = st0.last_ts;
    var cpuSeries = st0.cpu_series.slice();
    var gpuSeries = st0.gpu_series.slice();

    var source = (input && input.source) || { status: "unconfigured" };

    if (source.status === "unconfigured") {
        return _buildOutput({
            state: "idle",
            label: "待授权温度接口",
            summary: "请在「已安装」本插件的「授权数据源」里确认预填的本机地址即可，无需手打。",
            note: "本插件只连接你自己的电脑（127.0.0.1），不会向任何外部服务器发送温度或硬件信息。",
            storage: st0
        });
    }

    if (source.status !== "ready" || !source.text) {
        return _buildOutput({
            state: "offline",
            label: "温度探针未连接",
            summary: "没读到后台温度服务，未连接期间不判断机箱温度是否正常。",
            alert: "请按插件 README「桥接服务部署与启停」章节手动以管理员权限启动 TempBridge.exe，数秒后此处自动恢复。",
            note: "历史峰值与趋势已保留，但暂停更新；恢复连接且收到新鲜样本后接着显示。",
            tags: ["桥接离线"],
            storage: st0
        });
    }

    var data = null;
    try { data = JSON.parse(source.text); } catch (e) { data = null; }
    if (!data || typeof data !== "object" || data.ok !== true) {
        var isPollErr = !!(data && data.reason === "poll_error");
        return _buildOutput({
            state: "idle",
            label: isPollErr ? "传感器读取异常" : "正在读取传感器",
            summary: isPollErr
                ? "桥接读取硬件传感器出现异常，正在自动重试；为避免误导，暂不展示旧温度也不触发告警。"
                : "探针正在初始化硬件驱动，稍等几秒就会自动出数。",
            note: "历史峰值与趋势暂时保留但不更新；桥接恢复后会自动继续。",
            tags: [isPollErr ? "传感器重试中" : "初始化中"],
            storage: st0
        });
    }

    // 采样时间新鲜度校验：ts 必须是合理 Unix 秒级时间戳，不能明显来自未来或过期
    var rawTs = (typeof data.ts === "number" && isFinite(data.ts)) ? Math.floor(data.ts) : 0;
    var hasValidTs = rawTs > 1700000000 && rawTs <= nowSec + 30;
    var sampleAgeSec = hasValidTs ? (nowSec - rawTs) : Infinity;
    var isStale = !hasValidTs || sampleAgeSec > STALE_SECONDS;

    var cpuT = _validTemp(data.cpu_temp);
    var gpuT = _validTemp(data.gpu_temp);
    var cpuL = _validLoad(data.cpu_load);
    var gpuL = _validLoad(data.gpu_load);

    var gpuName = (typeof data.gpu_name === "string" && data.gpu_name) ? data.gpu_name : "";
    var shortGpu = gpuName ? (gpuName.length > 42 ? gpuName.slice(0, 42) : gpuName) : "未识别显卡型号";
    var sensorHint = (typeof data.gpu_temp_sensor === "string" && data.gpu_temp_sensor) ? data.gpu_temp_sensor : "GPU Core";
    var refNote = "温度为传感器参考读数；显示「未知」表示未读到有效核心温度，不代表该项正常。\n过期样本不会计入峰值、趋势或触发超温告警。";

    if (isStale) {
        // 过期或非法时间戳：不续有效期、不写趋势/峰值、不发告警，storage 保持原值
        var minsAgo = hasValidTs ? Math.max(1, Math.floor(sampleAgeSec / 60)) : null;
        return _buildOutput({
            state: "offline",
            label: hasValidTs ? "温度数据已过期" : "采样时间异常",
            summary: hasValidTs
                ? "最近一次采样在约 " + minsAgo + " 分钟前（有效期 " + STALE_SECONDS + " 秒），数据已过期，已暂停更新峰值、趋势与超温告警。"
                : "桥接返回的采样时间戳无效，无法确认数据新鲜度，已暂停更新峰值、趋势与超温告警。",
            alert: "请检查后台桥接 TempBridge.exe 是否仍在正常轮询（可按 README 重新启动桥接），恢复后会自动更新。",
            metrics: [
                { label: "CPU 温度", value: "--（已过期）" },
                { label: "显卡温度", value: "--（已过期）" },
                { label: "CPU 峰值", value: cpuPeak > 0 ? _fmtTemp(cpuPeak) : "--" },
                { label: "显卡峰值", value: gpuPeak > 0 ? _fmtTemp(gpuPeak) : "--" }
            ],
            series: chartMetric === "gpu" ? gpuSeries : cpuSeries,
            seriesLabel: chartMetric === "gpu" ? "显卡温度(°C)" : "CPU温度(°C)",
            note: refNote,
            tags: ["数据过期"],
            observedAt: hasValidTs ? rawTs : undefined,
            expiresAt: hasValidTs ? (rawTs + STALE_SECONDS) : undefined,
            cpuTemp: null,
            gpuTemp: null,
            storage: st0
        });
    }

    // 乱序样本：时间戳早于上次已记录的新样本，且旧样本仍在 120 秒有效期内（基准未过期）
    // 不能把更早的旧读数当成当前温度展示，也不写峰值/趋势/告警；等时间戳更新或旧基准过期后自动恢复
    var baselineStale = lastTs > 0 && (nowSec - lastTs) > STALE_SECONDS;
    if (rawTs < lastTs && !baselineStale) {
        var remainSec = Math.max(0, STALE_SECONDS - Math.max(0, nowSec - lastTs));
        return _buildOutput({
            state: "idle",
            label: "读数待更新",
            summary: "收到的样本时间戳（" + Math.max(0, nowSec - rawTs) + " 秒前）早于上次已记录的新样本，可能桥接刚重启或系统时钟被校正；为避免把更早的读数当成当前温度，本次样本不展示。",
            alert: "无需手动处理：收到时间戳更新的样本会自动恢复；若桥接时钟确实回退，上次记录约 " + remainSec + " 秒后超出有效期，届时新样本会自动重建基准。",
            metrics: [
                { label: "CPU 温度", value: "--（待更新）" },
                { label: "显卡温度", value: "--（待更新）" },
                { label: "CPU 峰值", value: cpuPeak > 0 ? _fmtTemp(cpuPeak) : "--" },
                { label: "显卡峰值", value: gpuPeak > 0 ? _fmtTemp(gpuPeak) : "--" }
            ],
            series: chartMetric === "gpu" ? gpuSeries : cpuSeries,
            seriesLabel: chartMetric === "gpu" ? "显卡温度(°C)" : "CPU温度(°C)",
            note: refNote + "\n乱序样本不写入峰值、趋势，也不触发超温告警；趋势曲线与峰值保留上次有效数据。",
            tags: ["样本乱序", "待更新"],
            observedAt: lastTs,
            expiresAt: lastTs + STALE_SECONDS,
            cpuTemp: null,
            gpuTemp: null,
            storage: st0
        });
    }

    // 有效且新鲜、且不是乱序的样本：只有 ts 前进（新样本）或旧基准已过期后重建基准时才更新峰值、趋势与告警
    var isNewSample = rawTs !== lastTs;
    var bothMissing = cpuT === null && gpuT === null;
    var partialMissing = (cpuT === null) !== (gpuT === null);

    if (isNewSample) {
        if (cpuT !== null && cpuT > cpuPeak) cpuPeak = cpuT;
        if (gpuT !== null && gpuT > gpuPeak) gpuPeak = gpuT;
        // 仅在实际写入趋势点时推进采样时间：全未知样本不占位，避免挡住随后首个有效样本
        if ((cpuT !== null || gpuT !== null) && (nowMs - lastSampleAt >= SAMPLE_INTERVAL_MS || lastSampleAt === 0)) {
            if (cpuT !== null) { cpuSeries.push(Math.round(cpuT * 10) / 10); cpuSeries = cpuSeries.slice(-48); }
            if (gpuT !== null) { gpuSeries.push(Math.round(gpuT * 10) / 10); gpuSeries = gpuSeries.slice(-48); }
            lastSampleAt = nowMs;
        }
        lastTs = rawTs;
    }

    var overCpu = cpuT !== null && cpuT >= cpuWarn;
    var overGpu = gpuT !== null && gpuT >= gpuWarn;
    var overTemp = overCpu || overGpu;
    var nearHot = (gpuT !== null && gpuT >= gpuWarn * 0.9) || (cpuT !== null && cpuT >= cpuWarn * 0.9);

    var isMuted = mutedUntil > nowMs;
    var state = overTemp ? "error" : (bothMissing || partialMissing ? "idle" : "running");
    var label = "温度舒适";
    if (bothMissing) label = "温度读数未知";
    else if (overTemp) label = isMuted ? "超温·提醒已静音" : "高温告警";
    else if (partialMissing) label = "部分温度未知";
    else if (nearHot) label = "温度偏高";

    var summary;
    if (bothMissing) {
        summary = "桥接已连接，但未读到有效的 CPU 与显卡核心温度（可能不在支持范围内），无法判断机箱温度是否正常。";
    } else if (overTemp) {
        if (overCpu && overGpu) {
            summary = "CPU " + Math.round(cpuT) + "°C 与显卡 " + Math.round(gpuT) + "°C 都超过了你的告警线，建议先降低当前负载。";
        } else if (overCpu) {
            var otherCpuOver = gpuT === null ? "显卡核心温度未知，无法判断显卡状态" : ("显卡 " + Math.round(gpuT) + "°C 正常");
            summary = "CPU " + Math.round(cpuT) + "°C 超过告警线 " + Math.round(cpuWarn) + "°C；" + otherCpuOver + "。";
        } else {
            var otherGpuOver = cpuT === null ? "CPU 温度未知，无法判断 CPU 状态" : ("CPU " + Math.round(cpuT) + "°C 正常");
            summary = "显卡 " + Math.round(gpuT) + "°C 超过告警线 " + Math.round(gpuWarn) + "°C；" + otherGpuOver + "。";
        }
    } else if (partialMissing) {
        if (cpuT === null) {
            summary = "显卡当前 " + _fmtTemp(gpuT) + (overTemp ? " 超温" : "，未超告警线") + "；CPU 核心温度未知，无法判断 CPU 温度状态。";
        } else {
            summary = "CPU 当前 " + _fmtTemp(cpuT) + "，未超告警线；显卡核心温度未知，无法判断显卡温度状态。";
        }
    } else if (nearHot) {
        summary = "离设定的告警线还有不到 10% 空间，继续留意当前负载变化。";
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
    } else if (bothMissing || partialMissing) {
        alertText = "未读到的硬件项不代表温度正常；如需完整监测，可查看 README 确认桥接与显卡兼容性。";
    } else if (isMuted) {
        var leftMin = Math.ceil((mutedUntil - nowMs) / 60000);
        alertText = "超温提醒处于静音中，还剩约 " + leftMin + " 分钟自动恢复。";
    }

    var metrics = [
        { label: "CPU 温度", value: cpuT !== null ? _fmtTemp(cpuT) : "未知" },
        { label: "显卡温度", value: gpuT !== null ? _fmtTemp(gpuT) : "未知" },
        { label: "CPU 峰值", value: cpuPeak > 0 ? _fmtTemp(cpuPeak) : "--" },
        { label: "显卡峰值", value: gpuPeak > 0 ? _fmtTemp(gpuPeak) : "--" },
        { label: "CPU 负载", value: _fmtPct(cpuL) },
        { label: "显卡负载", value: _fmtPct(gpuL) }
    ];

    var note = "监测对象：" + shortGpu + (gpuT !== null ? "（传感器：" + sensorHint + "）" : "（未识别到核心温度传感器，不以热点或显存温度替代）") +
        "\n" + refNote + "\n曲线每约 30 秒在新样本到达时记一点，峰值在点「清零峰值」前累计。";

    var seriesArr = chartMetric === "gpu" ? gpuSeries : cpuSeries;
    var seriesLabel = chartMetric === "gpu" ? "显卡温度(°C)" : "CPU温度(°C)";

    var nextStore = {
        cpu_peak: cpuPeak,
        gpu_peak: gpuPeak,
        muted_until: mutedUntil,
        last_notice_at: lastNoticeAt,
        last_sample_at: lastSampleAt,
        last_ts: lastTs,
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
        tags: overTemp ? ["超温告警"] : (bothMissing || partialMissing ? ["存在未知项"] : (isMuted ? ["静音中", "10秒刷新"] : ["10秒刷新"])),
        observedAt: rawTs,
        expiresAt: rawTs + STALE_SECONDS,
        cpuTemp: cpuT,
        gpuTemp: gpuT,
        storage: nextStore
    };

    // 仅新鲜新样本、未过期、超温且未静音时发岛上提醒（冷却 10 分钟最多一次）
    if (isNewSample && overTemp && noticeOn && !isMuted && (nowMs - lastNoticeAt >= 600000)) {
        var body = "当前 CPU " + (cpuT !== null ? Math.round(cpuT) + "°C" : "未知") +
            "、显卡 " + (gpuT !== null ? Math.round(gpuT) + "°C" : "未知") +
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
