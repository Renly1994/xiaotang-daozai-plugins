function refresh(input) {
    const empty = { wireless: [] };
    if (input?.source?.status !== "ready" || !Number.isFinite(input.now)) return empty;
    let sample;
    try {
        sample = JSON.parse(input.source.text)?.sample;
    } catch {
        return empty;
    }
    if (!Number.isInteger(sample?.percent) || sample.percent < 0 || sample.percent > 100) return empty;
    const measured = sample.measuredAtUtc;
    if (typeof measured !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(measured)) return empty;
    const timestamp = Date.parse(measured);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== measured) return empty;
    const age = input.now - timestamp;
    if (age < 0 || age > 45000) return empty;
    return {
        wireless: [{
            id: "t10-36f9-f001",
            name: "西伯利亚 T10 无线",
            kind: "headset",
            vendorId: 0x36f9,
            productId: 0xf001,
            percent: sample.percent,
            charging: null,
            approximate: true,
            online: true,
            fresh: true,
            measuredAtUtc: measured,
            connectionCheckedAtUtc: measured,
            freshForSeconds: 90
        }]
    };
}
