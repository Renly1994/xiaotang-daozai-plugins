const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const plugin = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8"), plugin);

function act(storage, id, name) {
    return plugin.action({ storage, now: 1797652200000, action: { id, form: { name } } });
}

function list(out) {
    return out.canvas.nodes.find(node => node.scroll).group;
}

function hints(out) {
    return list(out).filter(node => node.text && node.hover).map(node => node.hover.hint);
}

test("已有两条红色待办，从空筛选切到红色、黄色和全部", () => {
    const name = "长".repeat(41);
    const todos = [{ id: "t1", color: "c0", name }, { id: "t2", color: "c0", name: "取件" }];
    let state = { todos, colorFilter: "c2" };
    for (const [key, count] of [["c0", 2], ["c1", 0], ["all", 2]]) {
        const out = act(state, "filter-" + key);
        assert.equal(out.storage.colorFilter, key === "all" ? "" : key);
        assert.equal(list(out).filter(n => n.hit?.action.startsWith("done-")).length, count);
        if (count) assert.equal(hints(out)[0], "长".repeat(39) + "…");
        assert.equal(out.storage.todos[0].name, name);
        state = out.storage;
    }
});

test("回车后选色保留全文，悬停提示连同省略号不超过 40 字", () => {
    for (const size of [40, 41, 60]) {
        const name = "字".repeat(size);
        const draft = act({ todos: [] }, "add", name);
        assert.ok(draft.canvas.nodes.some(node => node.hit?.action === "pick-c0"));
        const added = act(draft.storage, "pick-c0");
        assert.equal(added.storage.todos[0].name, name);
        assert.equal(hints(added)[0], size > 40 ? "字".repeat(39) + "…" : name);
    }
});

test("表情跨过显示、提示和输入上限时保留完整字符", () => {
    for (const offset of [10, 17, 38, 59]) {
        const name = "字".repeat(offset) + "📌" + "项".repeat(59 - offset);
        const draft = act({ todos: [] }, "add", name);
        const added = act(draft.storage, "pick-c1");
        assert.equal(added.storage.todos[0].name, name);
        assert.equal(hints(added)[0], Array.from(name).slice(0, 39).join("") + "…");
        assert.doesNotMatch(JSON.stringify([draft, added]), /\\ud[89a-f][0-9a-f]{2}/i);
    }
});

test("筛选其他颜色时添加红色待办，新增项可见，全部视图仍显示全部", () => {
    for (const filter of ["c1", "c0", ""]) {
        const draft = act({ todos: [], colorFilter: filter }, "add", "取件");
        const added = act(draft.storage, "pick-c0");
        assert.equal(added.storage.colorFilter, filter ? "c0" : "");
        assert.ok(list(added).some(node => node.text === "取件"));
    }
});
