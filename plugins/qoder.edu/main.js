function number(value) {
    if (typeof value !== "number" && typeof value !== "string") return NaN;
    if (typeof value === "string" && value.trim() === "") return NaN;
    const result = Number(value);
    return Number.isFinite(result) ? result : NaN;
}

function text(value, fallback) {
    return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function planLabel(value) {
    const labels = {
        personal_free: "免费版",
        personal_professional: "专业版",
        personal_ultra: "Ultra",
        trial: "试用",
        pro: "Pro",
        "pro+": "Pro+",
        ultra: "Ultra",
        team: "团队版",
        teams: "团队版",
        enterprise: "企业版"
    };
    return labels[value] || text(value, "Qoder");
}

function rounded(value, digits) {
    const power = Math.pow(10, digits);
    return Math.round(value * power) / power;
}

function storageObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function timestampSeconds(value, nowMs) {
    const timestamp = number(value);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return NaN;
    const seconds = timestamp > 1000000000000 ? Math.floor(timestamp / 1000) : Math.floor(timestamp);
    return seconds * 1000 > nowMs ? seconds : NaN;
}

function quotaWindow(item, label, unit, resetAt) {
    if (!item || typeof item !== "object") return null;
    const total = Math.max(0, number(item.total));
    const used = Math.max(0, number(item.used));
    const supplied = number(item.remaining);
    const remaining = Math.max(0, Number.isFinite(supplied) ? supplied : total - used);
    if (!Number.isFinite(remaining) || (!Number.isFinite(total) && !Number.isFinite(supplied))) return null;

    const window = {
        label: label,
        remaining: rounded(remaining, 6),
        unit: unit
    };
    if (Number.isFinite(total) && total > 0) window.limit = rounded(total, 6);
    if (Number.isFinite(resetAt) && resetAt > 0) window.reset_at = Math.floor(resetAt);
    return window;
}

function unavailable(storage) {
    return { quota: null, storage: storage };
}

function refresh(input) {
    const settings = input && input.settings || {};
    const previous = storageObject(input && input.storage);
    const sources = input && input.sources;
    const source = input && input.source || sources && (sources.default || sources.usage);
    if (!source || source.status !== "ready" || typeof source.text !== "string") return unavailable(previous);

    let data;
    try {
        data = JSON.parse(source.text);
    } catch (error) {
        return unavailable(previous);
    }

    const usage = data && (data.usage || data.qoderUsage || data.qoder_usage);
    if (!usage || typeof usage !== "object") return unavailable(previous);

    const now = number(input && input.now);
    const nowMs = Number.isFinite(now) ? now : Date.now();
    const resetAt = timestampSeconds(usage.refreshAt || usage.refresh_at, nowMs);
    const unit = text(settings.unit, "积分");
    const account = data && typeof data.account === "object" ? data.account : {};
    const configuredAlias = text(settings.quota_label, "自动读取");
    const accountName = configuredAlias === "自动读取" ? text(account.name, "Qoder") : configuredAlias;
    const plan = planLabel(text(data && data.plan, text(usage.userType || usage.user_type, "Qoder")));
    const primary = quotaWindow(usage.userQuota || usage.user_quota, accountName + " · " + plan, unit, resetAt);
    if (!primary) return unavailable(previous);

    const parts = [primary];
    const addOn = quotaWindow(usage.addOnQuota || usage.add_on_quota, "附加额度", unit);
    if (addOn) parts.push(addOn);

    const packages = usage.dedicatedResourcePackages || usage.dedicated_resource_packages;
    let dedicated = null;
    if (Array.isArray(packages)) {
        for (let index = 0; index < packages.length && !dedicated; index++) {
            const item = packages[index];
            const available = item && (item.available === undefined || item.available === true);
            const expiry = number(item && (item.expiresAt || item.expires_at));
            const expiryMs = expiry > 1000000000000 ? expiry : expiry * 1000;
            if (available && (!Number.isFinite(expiry) || expiry === 0 || expiryMs > nowMs)) {
                dedicated = quotaWindow(item, text(item.name, "专属资源包"), unit);
            }
        }
    }
    if (dedicated) {
        parts.push(dedicated);
    } else {
        const organization = usage.orgResourcePackage || usage.org_resource_package;
        const organizationWindow = quotaWindow(organization, "组织资源包", unit);
        if (organizationWindow && (organization.available === undefined || organization.available === true)) parts.push(organizationWindow);
    }

    const totalRemaining = parts.reduce(function (sum, item) {
        return sum + item.remaining;
    }, 0);
    const summary = {
        label: (accountName + " · " + plan).slice(0, 40),
        remaining: rounded(totalRemaining, 6),
        unit: unit
    };
    if (Number.isFinite(resetAt) && resetAt > 0) summary.reset_at = Math.floor(resetAt);

    const storage = Object.assign({}, previous, {
        lastUsage: {
            account: accountName,
            plan: plan,
            remaining: summary.remaining,
            primaryRemaining: primary.remaining,
            addOnRemaining: addOn ? addOn.remaining : 0,
            packageRemaining: dedicated ? dedicated.remaining : 0,
            observedAt: Math.floor(nowMs / 1000)
        }
    });
    return { quota: { windows: [summary] }, storage: storage };
}
