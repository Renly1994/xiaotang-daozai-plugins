const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sdk = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8"), sdk);

for (const count of [1, 8, 12]) {
    test(count + " 条热点的首尾点击区域都在滚动范围内", () => {
        const list = Array.from({ length: count }, (_, i) => ({ title: "热点 " + i, aid: i + 1 }));
        const c2 = { status: "ready", text: JSON.stringify({ data: { list } }) };
        const { canvas } = sdk.refresh({ sources: { c2 } });
        const { group, clip, scroll } = canvas.nodes.find(node => node.scroll);
        const rows = group.filter(node => node.hit);
        assert.equal(rows.length, count);
        assert.equal(rows[0].rect[1], clip[1]);
        const end = clip[1] + scroll.content;
        rows.forEach(({ hit, rect }, i) => {
            assert.equal(hit.open, "https://www.bilibili.com/video/av" + (i + 1));
            assert.ok(rect[1] + rect[3] <= end);
        });
        const last = rows.at(-1).rect;
        assert.ok(end - last[1] - last[3] < last[3]);
    });
}

function replay(sources, id) {
    const result = sdk.refresh({ sources, settings: { show_hw: "off" }, action: { id } });
    return { ...result, lines: result.canvas.nodes.map(node => node.text).filter(Boolean) };
}

const board = {
    status: "ready",
    text: JSON.stringify({ data: { cards: [{ content: [{ word: "测试条目" }] }] } })
};

test("B 站接口报错或结构无效只影响该榜单", () => {
    for (const text of ["{", '{"code":-352}', '{"code":-352,"data":{"list":[{"title":"旧内容"}]}}',
        '{"code":0,"data":{"list":{}}}', '{"code":0,"data":{"list":[null]}}']) {
        const { status, lines, canvas } = replay({ c1: board, c2: { status: "ready", text } });
        assert.ok(lines.includes("B站热门 不可用"), text);
        assert.equal(status.state, "succeeded");
        assert.equal(status.summary, "共 1 条");
        const links = canvas.nodes.find(n => n.group).group.filter(n => n.hit);
        assert.equal(links.length, 1);
        assert.equal(links[0].hit.open, "https://top.baidu.com/board?tab=realtime");
        assert.ok(lines.some(line => line.includes("打开榜单或原文")));
    }
});

test("有效空榜、未授权和全部取数失败有不同提示", () => {
    const c2 = { status: "ready", text: '{"code":0,"data":{"list":[]}}' };
    const empty = replay({ c2 });
    assert.ok(empty.lines.includes("B站热门 0"));
    assert.ok(empty.lines.includes("暂无热点"));
    assert.equal(empty.status.state, "succeeded");
    assert.equal(replay({}).status.state, "offline");
    const failed = replay({ c1: { status: "ready", text: "{}" }, c2: { status: "ready", text: '{"code":-352}' } });
    assert.ok(failed.lines.includes("数据源暂不可用"));
    assert.ok(failed.lines.some(line => line.includes("稍后再试")));
    assert.equal(failed.status.state, "offline");
    assert.ok(!failed.notice);
    const blocked = replay({ c2: { status: "unconfigured" } });
    assert.ok(blocked.lines.includes("B站热门 未授权"));
});

test("手动刷新说明缓存规则，正常榜单仍保留可点行", () => {
    const result = replay({ c1: board }, "refresh");
    assert.ok(result.lines.some(line => line.includes("缓存")));
    assert.equal(result.canvas.nodes.find(n => n.group).group[0].rect[1], 32);
});

test("三路样本里任一路失败保留另外两路，不变更每日提醒", () => {
    const seed = JSON.parse(fs.readFileSync(path.join(__dirname, "mock.json"), "utf8"));
    const scenario = { ...seed, settings: {}, storage: {}, today: "2026-12-26" };
    const first = sdk.refresh(scenario);
    assert.equal(first.status.summary, "共 32 条");
    assert.equal(first.notice.id, "hot-2026-12-26");
    for (const [key, count] of [["c1", 20], ["c2", 20], ["hw", 24]]) {
        const sources = { ...seed.sources, [key]: { status: "ready", text: '{"code":-352}' } };
        const next = sdk.refresh({ ...scenario, sources, storage: first.storage });
        assert.equal(next.status.summary, "共 " + count + " 条");
        assert.equal(next.canvas.nodes.filter(node => node.text?.includes("不可用")).length, 1);
        assert.ok(!next.notice);
    }
});
