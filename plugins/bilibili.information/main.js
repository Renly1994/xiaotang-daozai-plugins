"use strict";

function sourceState(source) {
    if (!source) return { state: "unconfigured" };
    if (source.status !== "ready") {
        return { state: source.status || "unconfigured" };
    }
    if (typeof source.text !== "string") return { state: "invalid" };
    try {
        return { state: "ready", value: JSON.parse(source.text) };
    } catch (error) {
        return { state: "invalid" };
    }
}

function numberOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    var number = Number(value);
    return isFinite(number) && number >= 0 ? number : null;
}

function formatCount(value) {
    var number = numberOrNull(value);
    if (number === null) return "—";
    return String(Math.round(number)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function compactCount(value) {
    var number = numberOrNull(value);
    if (number === null) return "—";
    if (number >= 100000000) return (number / 100000000).toFixed(1).replace(/\.0$/, "") + "亿";
    if (number >= 10000) return (number / 10000).toFixed(1).replace(/\.0$/, "") + "万";
    return formatCount(number);
}

function formatCoins(value) {
    var number = numberOrNull(value);
    if (number === null) return "—";
    return String(Number(number.toFixed(1)));
}

function formatTime(value) {
    var date = new Date(value);
    if (!isFinite(date.getTime())) return "未知";
    var hours = String(date.getHours()).padStart(2, "0");
    var minutes = String(date.getMinutes()).padStart(2, "0");
    return hours + ":" + minutes;
}

function safeName(value) {
    var name = String(value || "哔哩哔哩作者")
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return Array.from(name).slice(0, 18).join("") || "哔哩哔哩作者";
}

function cachedStorage(value, mid) {
    if (!value || typeof value !== "object" || String(value.mid || "") !== mid) return {};
    var result = {};
    if (value.profile && typeof value.profile === "object" &&
        numberOrNull(value.profile.likes) !== null &&
        numberOrNull(value.profile.fans) !== null &&
        numberOrNull(value.profile.videos) !== null &&
        numberOrNull(value.profile.updatedAt) !== null) {
        result.profile = {
            name: safeName(value.profile.name),
            likes: numberOrNull(value.profile.likes),
            fans: numberOrNull(value.profile.fans),
            videos: numberOrNull(value.profile.videos),
            views: numberOrNull(value.profile.views),
            workCoins: numberOrNull(value.profile.workCoins),
            updatedAt: numberOrNull(value.profile.updatedAt)
        };
    }
    if (numberOrNull(value.coinBalance) !== null &&
        numberOrNull(value.coinUpdatedAt) !== null) {
        result.coinBalance = numberOrNull(value.coinBalance);
        result.coinUpdatedAt = numberOrNull(value.coinUpdatedAt);
    }
    return result;
}

function apiData(result) {
    return result && result.state === "ready" && result.value &&
        Number(result.value.code) === 0 && result.value.data
        ? result.value.data : null;
}

function cookieNotice(source, accountData, mid) {
    if (source.state === "unconfigured") {
        return "Cookie 未配置 · 可在插件详情授权 B 站登录 Cookie，验证状态并显示硬币余额";
    }
    if (source.state === "revoked" || source.state === "unauthorized" || source.state === "denied") {
        return "Cookie 授权已撤销 · 在插件详情重新授权";
    }
    if (source.state === "offline" || source.state === "timeout" || source.state === "error") {
        return "Cookie 验证连接失败 · 检查网络后自动重试";
    }
    if (source.state === "invalid") {
        return "Cookie 验证响应无法读取 · 检查网络授权后重试";
    }
    if (source.state !== "ready" || !source.value) return "";

    var code = Number(source.value.code);
    if (code === -101) {
        return "Cookie 无效或已过期，或缺少 SESSDATA · 复制完整 Cookie 后重新授权";
    }
    if (code !== 0 || !accountData) {
        return "Cookie 状态暂时无法确认 · 检查凭据或稍后重试";
    }
    if (!accountData.isLogin) {
        return "Cookie 无效或未登录 · 确认包含 SESSDATA，而非只有 buvid3";
    }
    if (String(accountData.mid || "") !== mid) {
        return "Cookie 有效，但登录 UID 与设置的作者 UID 不匹配";
    }
    return "Cookie 有效 · 已验证 B 站登录状态";
}

function sourceMessage(source, label) {
    var state = source ? source.state : "unconfigured";
    if (state === "unconfigured") {
        return "等待联网授权：到插件详情连接 B 站数据源后自动刷新。";
    }
    if (state === "revoked" || state === "unauthorized" || state === "denied") {
        return "联网授权已撤销或不可用：到插件详情重新授权 B 站数据源。";
    }
    if (state === "offline" || state === "timeout" || state === "error") {
        return "B 站连接失败：检查网络后等待自动重试。";
    }
    if (state === "invalid") {
        return "B 站返回数据无法读取：重新连接数据源后自动重试。";
    }
    if (state === "ready" && source.value && Number(source.value.code) === -101) {
        return "B 站要求登录授权：到插件详情授权登录凭据后重试。";
    }
    if (state === "ready" && source.value && Number(source.value.code) === 0 &&
        label === "作者" && !(source.value.data && source.value.data.card)) {
        return "找不到这个作者空间：检查 UID 或确认空间仍可访问。";
    }
    return "B 站" + label + "数据暂不可用：检查 UID 和联网授权后重试。";
}

function canvasText(value, x, y, size, options) {
    return Object.assign({ text: value, at: [x, y], size: size }, options || {});
}

function addMetric(nodes, x, y, label, value) {
    nodes.push(
        { rect: [x, y, 123, 54], r: 8, fill: "$card" },
        canvasText(label, x + 10, y + 17, 9.5, { fill: "$muted", max_width: 103 }),
        canvasText(value, x + 10, y + 40, 13.5, {
            fill: "$text", weight: 700, max_width: 103
        })
    );
}

function pageCanvas(profile, mid, message) {
    var nodes = [
        canvasText("bilibili作者信息", 0, 22, 16, { fill: "$text", weight: 700 }),
        canvasText(profile ? "作者 · " + profile.name + " · UID " + mid : "个人创作统计",
            0, 41, 10, { fill: "$muted", max_width: 380 }),
        { line: [0, 52, 387, 52], stroke: "$track", width: 1 }
    ];

    if (!profile) {
        nodes.push(
            canvasText("等待设置或数据", 0, 82, 15, { fill: "$text", weight: 700 }),
            canvasText(message, 0, 106, 10.5, { fill: "$muted", max_width: 380 })
        );
        return { height: 124, nodes: nodes };
    }

    var coinBalance = profile.coinBalance === null
        ? "需登录授权" : formatCoins(profile.coinBalance);
    var metrics = [
        ["获赞", formatCount(profile.likes)],
        ["粉丝", formatCount(profile.fans)],
        ["视频", formatCount(profile.videos)],
        ["播放", formatCount(profile.views)],
        ["作品投币", profile.workCoins === null ? "暂无统计" : formatCount(profile.workCoins)],
        ["硬币余额", coinBalance]
    ];
    var positions = [0, 132, 264];
    metrics.forEach(function (metric, index) {
        addMetric(nodes, positions[index % 3], index < 3 ? 57 : 117, metric[0], metric[1]);
    });
    nodes.push(canvasText(message || "更新 " + formatTime(profile.updatedAt),
        0, 188, 9.5, { fill: "$muted", max_width: 382 }));
    return { height: 196, nodes: nodes };
}

function pinnedView(profile, mid) {
    if (!profile) {
        var setup = /^[1-9]\d{0,19}$/.test(mid) ? "等待数据" : "设置 UID";
        return {
            canvas: {
                width: 100,
                nodes: [
                    canvasText("B站", 2, 15, 10, { fill: "#FB7299", weight: 700 }),
                    canvasText(setup, 30, 15, 10, { fill: "$muted" })
                ]
            }
        };
    }
    return {
        canvas: {
            width: 120,
            nodes: [
                canvasText("赞", 2, 15, 9.5, { fill: "$muted" }),
                canvasText(compactCount(profile.likes), 18, 15, 10.5, {
                    fill: "$text", weight: 700, max_width: 38
                }),
                canvasText("粉", 60, 15, 9.5, { fill: "$muted" }),
                canvasText(compactCount(profile.fans), 76, 15, 10.5, {
                    fill: "$text", weight: 700, max_width: 38
                })
            ]
        }
    };
}

function refresh(input) {
    input = input || {};
    var settings = input.settings || {};
    var rawMid = String(settings.mid || "").trim();
    var mid = rawMid;
    var old = cachedStorage(input.storage, mid);
    var now = Number(input.now) || Date.now();
    if (now > 0 && now < 1000000000000) now *= 1000;

    if (!/^[1-9]\d{0,19}$/.test(mid)) {
        var setupMessage = rawMid
            ? "UID 格式不正确：只填个人空间链接中的纯数字（例如 123456），不要填写完整网址。"
            : "插件没有读到已保存的 UID：请在插件设置填写个人空间链接中的纯数字 UID（例如 123456）并保存。";
        return {
            status: { state: "offline", label: rawMid ? "UID 格式错误" : "待设置", summary: setupMessage },
            canvas: pageCanvas(null, mid, setupMessage),
            pinned: pinnedView(null, mid),
            storage: old
        };
    }

    var sources = input.sources || {};
    var profileSource = sourceState(sources.profile);
    var upstatSource = sourceState(sources.upstat);
    var accountSource = sourceState(sources.account);
    var profileData = apiData(profileSource);
    var profile = profileData && profileData.card;
    var next = {};
    var notice = "";

    if (profile && profileData) {
        var upstat = apiData(upstatSource);
        var archive = upstat && upstat.archive ? upstat.archive : {};
        var likes = numberOrNull(archive.like);
        if (likes === null) likes = numberOrNull(profileData.like_num);
        var fans = numberOrNull(profile.fans);
        if (fans === null) fans = numberOrNull(profileData.follower);
        var videos = numberOrNull(profileData.archive_count);
        if (videos === null) videos = numberOrNull(profile.archive_count);
        if (likes !== null && fans !== null && videos !== null) {
            next.profile = {
                name: safeName(profile.name),
                likes: likes,
                fans: fans,
                videos: videos,
                views: numberOrNull(archive.view),
                workCoins: numberOrNull(archive.coin),
                updatedAt: now
            };
        }
    }
    var profileFresh = !!next.profile;

    var accountData = apiData(accountSource);
    notice = cookieNotice(accountSource, accountData, mid);
    if (accountData && accountData.isLogin &&
        String(accountData.mid || "") === mid) {
        var balance = numberOrNull(accountData.money);
        if (balance !== null) {
            next.coinBalance = balance;
            next.coinUpdatedAt = now;
        }
    }

    if (!next.profile && old.profile) next.profile = old.profile;
    if (next.coinBalance === undefined && old.coinBalance !== undefined) {
        next.coinBalance = old.coinBalance;
        next.coinUpdatedAt = old.coinUpdatedAt;
    }
    next.mid = mid;

    if (!next.profile) {
        var message = sourceMessage(profileSource, "作者");
        return {
            status: { state: "offline", label: "等待作者数据", summary: message },
            canvas: pageCanvas(null, mid, message),
            pinned: pinnedView(null, mid),
            storage: next
        };
    }

    var data = next.profile;
    var statusParts = [];
    if (notice) statusParts.push(notice);
    if (!profileFresh) {
        statusParts.push(sourceMessage(profileSource, "作者") + " 显示上次数据");
    }
    if (!statusParts.length && next.coinBalance === undefined) {
        statusParts.push("硬币余额需在插件详情授权 B 站登录凭据");
    }
    var statusLine = statusParts.join(" · ");
    var displayProfile = {
        name: data.name,
        likes: data.likes,
        fans: data.fans,
        videos: data.videos,
        views: data.views,
        workCoins: data.workCoins,
        coinBalance: next.coinBalance === undefined ? null : next.coinBalance,
        updatedAt: data.updatedAt
    };
    var summary = data.name + " · 获赞 " + formatCount(data.likes) +
        " · 粉丝 " + formatCount(data.fans) +
        (statusLine ? " · " + statusLine : "");
    var observedAt = Math.floor(data.updatedAt / 1000);

    return {
        status: {
            state: profileFresh ? "succeeded" : "offline",
            label: profileFresh ? "B 站创作数据" : "显示上次数据",
            summary: summary,
            observed_at: observedAt,
            expires_at: observedAt + 300
        },
        canvas: pageCanvas(displayProfile, mid,
            statusLine || "更新 " + formatTime(data.updatedAt) + " · 自动刷新"),
        pinned: pinnedView(displayProfile, mid),
        storage: next
    };
}
