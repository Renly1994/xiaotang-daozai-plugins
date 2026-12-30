const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const refresh = vm.runInNewContext(fs.readFileSync(require.resolve("../main.js"), "utf8") + "\nrefresh");
const manifest = require("../plugin.json");
const legacy = require("./legacy.json"), mixed = require("./mixed.json");
const current = require("./mock.json"), cached = require("./cached.json");
const captions = out => out.canvas.nodes.map(n => n.text).filter(Boolean).join(" ");

test("原位升级保留九项旧字段、首轮行情地址和旧持仓", () => {
    const fields = Object.fromEntries(manifest.settings.map(v => [v.key, v.type]));
    const sources = manifest.network.sources;
    assert.equal(sources.length, 1);
    for (let i = 1; i <= 3; i++) {
        assert.equal(fields["code" + i], "text");
        assert.equal(fields["cost" + i], "number");
        assert.equal(fields["shares" + i], "number");
        assert.ok(sources[0].url.includes("{settings.code" + i + "}"));
    }
    assert.match(captions(refresh(legacy)), /成本 1600\.00 · 100 股.*成本 12\.00 · 1000 股/);
});

test("填写新代码后逐只移交持仓，主动删除后不恢复旧成本", () => {
    const first = refresh(mixed);
    assert.match(captions(first), /成本 1600\.00 · 100 股/);
    const settings = { ...legacy.settings, codes: "sz000001,sh600519", positions: '[{"code":"sh600519","cost":1700,"shares":20}]' };
    const edited = refresh({ ...legacy, settings, storage: first.storage });
    assert.match(captions(edited), /成本 12\.00 · 1000 股.*成本 1700\.00 · 20 股/);
    settings.positions = "[]";
    const removed = refresh({ ...legacy, settings, storage: edited.storage });
    assert.match(captions(removed), /成本 12\.00 · 1000 股.*未填写成本价/);
    assert.doesNotMatch(captions(removed), /1600\.00|1700\.00/);
    settings.codes = "";
    assert.equal(refresh({ ...legacy, settings, storage: removed.storage }).status.state, "idle");
});

test("离线只在详情标注上次报价，不冒充实时行情", () => {
    const result = refresh(cached);
    assert.equal(result.status.state, "offline");
    assert.match(captions(result), /上次报价 15:30/);
    assert.equal(result.pinned, null);
    assert.equal(refresh({ ...current, storage: result.storage }).status.state, "succeeded");
});

test("错代码或损坏的历史报价不能串股或中断刷新", () => {
    const value = cached.storage.quotes.sh600519;
    for (const bad of [{ code: "sz000001" }, { price: "1688" }, { percent: null }, { change: null }]) {
        const result = refresh({ ...cached, storage: { quotes: { sh600519: { ...value, ...bad } } } });
        assert.match(captions(result), /行情暂不可用/);
        assert.equal(result.pinned, null);
    }
});

test("更换自选股后只缓存当前列表，部分缺报不能重复计入实时行情", () => {
    const storage = refresh(current).storage;
    const single = refresh({ ...mixed, storage });
    assert.deepEqual(Object.keys(single.storage.quotes), ["sh600519"]);
    const partial = refresh({ ...current, storage, sources: { quotes: {
        status: "ready", text: current.sources.quotes.text.split(";")[0]
    } } });
    assert.match(captions(partial), /上次报价/);
    assert.match(partial.status.summary, /1 只行情/);
    assert.ok(partial.pinned);
});

test("重复旧代码只显示一次，新列表去重后保留最后一条持仓", () => {
    const result = refresh({ ...legacy, settings: { ...legacy.settings, code2: "sh600519" } });
    assert.equal(captions(result).split("贵州茅台").length - 1, 1);
    const positions = [{ code: "sh600519", cost: 2, shares: 1 }, { code: "SH600519", cost: 3, shares: 10 }];
    assert.match(captions(refresh({ ...mixed, settings: { ...mixed.settings, positions } })), /成本 3\.00 · 10 股/);
});

test("过时行情不能覆盖更晚的报价，恢复后正常显示", () => {
    const text = current.sources.quotes.text.replace("20261127153000", "20261127140000").replace("1688.00", "1234.00");
    const older = refresh({ ...mixed, storage: cached.storage, sources: { quotes: { status: "ready", text } } });
    assert.match(captions(older), /上次报价 15:30.*1688\.00/);
    assert.equal(older.pinned, null);
    const ready = refresh({ ...mixed, storage: older.storage });
    assert.ok(ready.pinned);
    assert.doesNotMatch(captions(ready), /上次报价/);
});

test("行情行名与内部股票代码必须一致，兼容六位代码", () => {
    for (const code of ["000001", "sz600519", "", "600519", "sh600519"]) {
        const text = current.sources.quotes.text.replace("~sh600519~", "~" + code + "~");
        const result = refresh({ ...mixed, sources: { quotes: { status: "ready", text } } });
        const valid = code === "600519" || code === "sh600519";
        assert.equal(result.status.state, valid ? "succeeded" : "offline", code);
        assert.equal(!!result.pinned, valid);
        assert.equal(!!result.storage.quotes.sh600519, valid);
    }
});

test("连续切换一千次自选列表不累积历史行情", () => {
    let storage = refresh(current).storage;
    for (let i = 0; i < 1000; i++) {
        const code = "sh" + (600000 + i);
        const text = current.sources.quotes.text.replaceAll("sh600519", code);
        const settings = { ...legacy.settings, codes: code };
        storage = refresh({ settings, storage, sources: { quotes: { status: "ready", text } } }).storage;
        assert.deepEqual(Object.keys(storage.quotes), [code]);
        assert.ok(storage.migrated.length <= 3);
    }
});

function watchlist(count) {
    const codes = Array.from({ length: count }, (_, i) => "sh" + (600001 + i));
    const positions = codes.map((code, i) => ({ code, cost: String(20 + i), shares: "10" }));
    const row = current.sources.quotes.text.split(";")[0];
    const text = codes.map(code => row.replaceAll("sh600519", code)).join(";");
    return { settings: { codes: codes.join(","), positions: JSON.stringify(positions) },
        sources: { quotes: { status: "ready", text } } };
}

test("自选超过三只后只滚动行情列表，刷新按钮固定，末行持仓可达", () => {
    const long = watchlist(9);
    assert.equal(long.settings.codes.length, 80);
    const result = refresh(long);
    assert.equal(result.status.summary, "9 只行情");
    assert.equal(manifest.settings.find(s => s.key === "positions").maxItems, 9);
    const list = result.canvas.nodes.find(n => n.scroll);
    assert.equal(list.scroll.axis, "y");
    assert.equal(list.scroll.content - list.clip[3], 6 * 48);
    assert.equal(list.group.filter(n => n.rect).length, 9);
    assert.ok(list.group.some(n => n.text === "成本 28.00 · 10 股"));
    const button = result.canvas.nodes.find(n => n.hit?.action === "refresh");
    assert.ok(list.clip[1] + list.clip[3] <= button.rect[1]);
    assert.equal(result.canvas.height, refresh(watchlist(3)).canvas.height);
    assert.equal(Object.keys(result.storage.quotes).length, 9);
    assert.ok(result.pinned);
});

test("缩短列表时重置滚动区域，三只以内保留原有翻页和缓存上限", () => {
    const nine = refresh(watchlist(9));
    const four = refresh({ ...watchlist(4), storage: nine.storage });
    const group = result => result.canvas.nodes.find(n => n.scroll);
    assert.ok(group(four)?.id);
    assert.notEqual(group(nine).id, group(four).id);
    for (const count of [1, 2, 3]) {
        const small = refresh({ ...watchlist(count), storage: four.storage });
        assert.equal(group(small), undefined);
        assert.equal(Object.keys(small.storage.quotes).length, count);
        assert.equal(small.status.summary, count + " 只行情");
    }
});
