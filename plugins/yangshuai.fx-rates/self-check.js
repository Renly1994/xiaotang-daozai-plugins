const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const context = vm.createContext({});
vm.runInContext(fs.readFileSync("main.js", "utf8") + "\nglobalThis.runAction = action;", context);

const manifest = JSON.parse(fs.readFileSync("plugin.json", "utf8"));
const directionSetting = manifest.settings.find(setting => setting.key === "direction");
assert.deepEqual(directionSetting.choices.map(choice => choice.value), ["to_cny", "from_cny", "usd_to_foreign"]);

const input = (dir, page = 0, action) => ({
    now: 1_800_000_000_000,
    settings: { currencies: "USD,JPY,HKD,EUR,GBP,THB,SGD,CAD", amount: "100", direction: "cny_foreign" },
    storage: { page, selection: { active: { setting: "USD", value: "USD" }, dir: { setting: dir, value: dir } } },
    sources: { erapi: { status: "ready", text: JSON.stringify({ result: "success", time_last_update_unix: 1_800_000_000, rates: { USD: 0.14, JPY: 20, HKD: 1.1, EUR: 0.13, GBP: 0.11, THB: 5, SGD: 0.19, CAD: 0.2 } }) } },
    action
});
const textNodes = result => result.canvas.nodes.filter(node => typeof node.text === "string").map(node => node.text);

for (const dir of ["to_cny", "from_cny"]) {
    const result = context.runAction(input(dir));
    assert.equal(result.storage.selection.dir.value, dir);
    assert.match(textNodes(result).join("\n"), dir === "to_cny" ? /100\.00 USD ≈ ¥714\.29/ : /¥100\.00 ≈ 14\.00 USD/);
}

const nextPage = context.runAction(input("to_cny", 0, { id: "page-next" }));
assert.equal(nextPage.storage.page, 1);
assert.equal(nextPage.storage.selection.active.value, "GBP");
assert.deepEqual(Array.from(nextPage.canvas.nodes.filter(node => node.id?.startsWith("tab-")).map(node => node.id)), ["tab-GBP", "tab-THB", "tab-SGD", "tab-CAD"]);
assert.match(textNodes(nextPage).join("\n"), /100\.00 GBP ≈ ¥909\.09/);
assert.ok(nextPage.canvas.nodes.some(node => node.hit?.action === "page-prev"));

console.log("Legacy direction and quoted pagination checks passed.");
