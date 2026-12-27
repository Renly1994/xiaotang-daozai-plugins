// node plugins/apple.shizhong/fixtures/background.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const clock = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../main.js"), "utf8"), clock);
const manifest = require("../plugin.json");
const cities = JSON.stringify([{name:"北京", zone:"Asia/Shanghai"}, {name:"伦敦", zone:"Europe/London"}]);
const zones = {"Asia/Shanghai":{offset_minutes:480}, "Europe/London":{offset_minutes:0}};
assert.equal(manifest.settings.find(s=>s.key==="background").default, "black");
for (const background of [undefined, "transparent", "black"]) {
    const settings = {cities, background};
    const {canvas, pinned, storage} = clock.refresh({settings, zones});
    const transparent = background === "transparent";
    const paper = transparent ? "#00000000" : "#000000";
    const ink = transparent ? "#000000" : "#FFFFFF";
    for (const view of [canvas, pinned.canvas]) {
        assert.equal(view.nodes[0].fill, paper);
        for (const n of view.nodes) {
            if (n.text) assert.equal(n.fill, ink);
            if (n.circle && n.stroke) assert.equal(n.fill, paper);
            if (n.line) assert.equal(n.stroke, ink);
            if (n.rotate) assert.equal(n.group[0].stroke, ink);
        }
    }
    assert.equal(canvas.binds.c1Time.zone, "Europe/London");
    assert.equal(pinned.canvas.binds.pinTime.zone, "Asia/Shanghai");
    assert.equal(clock.refresh({settings, storage}).canvas.binds.c0Time.zone, "Asia/Shanghai");
    for (const empty of [{background}, settings]) {
        const result = clock.refresh({settings:empty});
        assert.equal(result.canvas.nodes[0].fill, paper);
        assert.equal(result.canvas.nodes[1].fill, ink);
        assert.equal(result.pinned, null);
    }
}
console.log("Clock background tests passed");
