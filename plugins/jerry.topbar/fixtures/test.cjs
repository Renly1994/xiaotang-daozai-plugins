// 开发用测试：在 Node.js 中加载 main.js，覆盖 refresh 和 action 的主要分支。
// 插件安装在岛仔里时不使用本文件。运行方式：
//   node fixtures/test.cjs
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const code = fs.readFileSync(path.join(root, "main.js"), "utf8");
const plugin = new Function(code + "\n; return { refresh, action };")();

const now = Date.parse("2026-12-16T12:00:00Z");
const settings = {
  display_name: "Jerry 的顶栏",
  target_date: "2026-12-25",
  bar_style: "translucent",
  bar_transparency: "45",
  bar_frost: "20",
  avatar_shape: "rounded",
  avatar_path: "默认",
  show_menus: "true",
  show_clock: "true",
  show_date: "true",
  show_battery: "true",
  show_radio_status: "true",
  show_control_center: "true",
  wallpaper_folder: "C:\\Windows\\Web\\Wallpaper\\Windows",
  quick_folders: "[]"
};

function helper(overrides) {
  return JSON.stringify(Object.assign({
    ok: true,
    version: 4,
    enabled: true,
    visible: true,
    height: 60,
    islandFound: true,
    error: "",
    show_menus: true,
    show_clock: true,
    show_date: true,
    show_battery: true,
    show_radio_status: true,
    show_control_center: true,
    bar_style: "translucent",
    bar_transparency: 45,
    bar_frost: 20,
    avatar_shape: "rounded"
  }, overrides || {}));
}

function source(text) {
  return { status: "ready", text: text };
}

function input(overrides) {
  return Object.assign({
    now: now,
    settings: settings,
    storage: null,
    source: source(helper())
  }, overrides || {});
}

let result = plugin.refresh(input());
assert.strictEqual(result.status.state, "running");
assert.strictEqual(result.status.label, "Jerry 的顶栏");
assert.strictEqual(result.pinned.value, "已显示");
assert.strictEqual(result.storage.lastEnabled, true);
assert.strictEqual(result.storage.lastHeight, 60);
assert.ok(result.status.metrics.find(m => m.label === "目标日期").value.includes("还有 9 天"));
assert.strictEqual(result.status.alert, undefined);
assert.ok(result.status.items.some(item => item.open && item.open.includes("/releases/tag/topbar-bridge-1.0.0")));

result = plugin.refresh(input({ source: { status: "unconfigured" } }));
assert.strictEqual(result.status.state, "idle");
assert.strictEqual(result.pinned.value, "未连接");

result = plugin.refresh(input({ source: { status: "offline" } }));
assert.strictEqual(result.status.state, "offline");
assert.strictEqual(result.pinned.value, "后台离线");

result = plugin.refresh(input({ source: source("not-json") }));
assert.strictEqual(result.status.state, "error");
assert.strictEqual(result.pinned.value, "数据异常");

result = plugin.refresh(input({
  source: source(helper({ islandFound: false, visible: false, height: 0, error: "island_not_found" }))
}));
assert.strictEqual(result.status.state, "error");
assert.ok(result.status.alert.includes("没有找到岛仔窗口"));
assert.strictEqual(result.pinned.value, "显示异常");

result = plugin.refresh(input({
  settings: Object.assign({}, settings, { bar_style: "glass_dark" })
}));
assert.ok(result.status.alert && result.status.alert.includes("设置已修改"));

result = plugin.refresh(input({
  source: source(helper({ enabled: false, visible: false, height: 0 }))
}));
assert.strictEqual(result.status.state, "idle");
assert.strictEqual(result.pinned.value, "已关闭");
assert.deepStrictEqual(result.status.actions.map(action => action.id), ["toggle"]);

let outcome = plugin.action(input({
  action: { id: "toggle", form: {} },
  source: source(helper({ enabled: false, visible: false, height: 0 }))
}));
assert.strictEqual(outcome.request.key, "enable");
assert.strictEqual(outcome.request.method, "POST");
assert.strictEqual(outcome.request.body.enabled, true);
assert.strictEqual(outcome.request.body.bar_style, "translucent");
assert.strictEqual(outcome.request.body.bar_transparency, 45);
assert.strictEqual(outcome.request.body.bar_frost, 20);
assert.strictEqual(outcome.request.body.quick_folders, "[]");

outcome = plugin.action(input({ action: { id: "toggle", form: {} } }));
assert.strictEqual(outcome.request.key, "disable");
assert.deepStrictEqual(outcome.request.body, { enabled: false });

outcome = plugin.action(input({ action: { id: "apply", form: {} } }));
assert.strictEqual(outcome.request.key, "enable");
assert.strictEqual(outcome.request.body.enabled, true);
assert.strictEqual(outcome.request.body.display_name, undefined);

outcome = plugin.action(input({
  action: { id: "apply", form: {} },
  source: source(helper({ enabled: false, visible: false, height: 0 }))
}));
assert.strictEqual(outcome.request, undefined);
assert.ok(outcome.status.alert.includes("功能尚未开启"));

outcome = plugin.action(input({
  action: { id: "toggle", lastWrite: { status: 200, body: JSON.parse(helper()) } }
}));
assert.strictEqual(outcome.status.state, "running");
assert.strictEqual(outcome.storage.lastEnabled, true);
assert.ok(!outcome.status.alert);

outcome = plugin.action(input({
  action: { id: "apply", lastWrite: { status: 400, body: { ok: false, error: "invalid_feature" } } }
}));
assert.strictEqual(outcome.status.state, "error");
assert.ok(outcome.status.alert.includes("菜单栏功能设置无效"));

outcome = plugin.action(input({
  action: { id: "toggle", lastWrite: { error: "timeout" } }
}));
assert.ok(outcome.status.alert.includes("timeout"));

outcome = plugin.action(input({ action: { id: "bogus", form: {} } }));
assert.ok(outcome.status.alert.includes("这个操作当前不可用"));

outcome = plugin.action(input({
  action: { id: "toggle", form: {} },
  source: { status: "offline" }
}));
assert.strictEqual(outcome.request, undefined);
assert.strictEqual(outcome.status.state, "offline");

result = plugin.refresh(input({ settings: {} }));
assert.strictEqual(result.pinned.text, "顶部菜单栏");

result = plugin.refresh(input({
  settings: {
    display_name: "",
    target_date: "not-a-date",
    bar_style: "weird",
    bar_transparency: "999",
    bar_frost: "-5",
    avatar_shape: "x",
    quick_folders: "{bad",
    wallpaper_folder: ""
  }
}));
assert.strictEqual(result.status.label, "顶部菜单栏");
assert.strictEqual(result.status.metrics.find(m => m.label === "菜单栏效果").value, "半透明");
assert.ok(result.status.metrics.find(m => m.label === "目标日期").value.includes("2027-01-01"));
assert.ok(result.status.alert && result.status.alert.includes("设置已修改"));

outcome = plugin.action(input({
  settings: { quick_folders: "{bad" },
  action: { id: "toggle", form: {} },
  source: source(helper({ enabled: false, visible: false, height: 0 }))
}));
assert.strictEqual(outcome.request.body.quick_folders, "[]");

result = plugin.refresh(input({
  now: Date.parse("2026-12-25T12:00:00Z")
}));
assert.ok(result.status.metrics.find(m => m.label === "目标日期").value.includes("就是今天"));

console.log("ALL TESTS PASSED");
