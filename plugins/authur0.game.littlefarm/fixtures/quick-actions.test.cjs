const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

// 用本地正式插件和虚构数据，模拟宿主每次重新载入脚本。
function plugin() {
    const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
    const source = read('main.js');
    const data = Object.fromEntries((JSON.parse(read('plugin.json')).data || []).map(f => [f, JSON.parse(read(f))]));
    return input => JSON.parse(JSON.stringify(runInNewContext(source + '\ninput.action ? action(input) : refresh(input)',
        { input: structuredClone({ now: 1800000000000, data, ...input }) }, { timeout: 500 })));
}

const farm = plugin();
const click = (storage, id, now = 1800000000000) => farm({ storage, action: { id }, now });
const start = () => farm({}).storage;
const texts = r => r.canvas.nodes.map(n => n.text).filter(Boolean).join(' ');
const actionsOf = r => r.canvas.nodes.map(n => n.hit && n.hit.action).filter(Boolean);

test('牧场页有「一键种植 / 一键成熟」按钮，一键成熟显示 水晶现有/需要', () => {
    const now = 1800000000000;
    const s = start();
    s.level = 10; s.coins = 1000; s.crystals = 10; s.sel_crop = 'luobo';
    s.plots = [{ crop: 'luobo', at: now - 60000, gm: 1, water: true, fert: true }, null];
    const r = farm({ storage: s, now });
    assert.match(texts(r), /一键种植/);
    assert.match(texts(r), /一键成熟 \d+\/1/);
    assert.ok(actionsOf(r).includes('plant_all'));
    assert.ok(actionsOf(r).includes('rush_all'));
});

test('一键种植把所有空田种上当前选中作物，并遵守原有校验', () => {
    const s = start();
    s.level = 10; s.coins = 1000; s.sel_crop = 'luobo';
    const before = farm({ storage: s }).storage.coins;
    const r = click(s, 'plant_all');
    assert.equal(r.storage.plots.filter(Boolean).length, 2);
    assert.equal(r.storage.coins, before - 3 * 2);
    assert.match(r.storage.last_event, /一键种植 2 格「樱桃萝卜」/);
    assert.match(click(r.storage, 'plant_all').storage.last_event, /没有空田可种/);
    const locked = click({ ...s, sel_crop: 'jinju' }, 'plant_all');
    assert.equal(locked.storage.plots.filter(Boolean).length, 0);
    assert.match(locked.storage.last_event, /需要牧场 40 级/);
});

test('一键成熟只扣水晶催熟、不收获，收获仍由一键收获完成', () => {
    const now = 1800000000000;
    const s = start();
    s.level = 10;
    s.plots = [
        { crop: 'luobo', at: now - 60000, gm: 1, water: true, fert: true },
        { crop: 'luobo', at: now - 60000, gm: 1, water: true, fert: true },
    ];
    const base = farm({ storage: s, now }).storage;
    base.crystals = 10;
    const after = click(base, 'rush_all', now).storage;
    assert.equal(after.crystals, 8);
    const planted = after.plots.filter(Boolean);
    assert.equal(planted.length, 2);
    assert.ok(planted.every(p => p.at <= now - 8 * 60000));
    assert.deepEqual(after.bag, base.bag);
    assert.match(after.last_event, /一键成熟 2 格（-2 水晶）.*一键收获/);
    const poor = click({ ...base, crystals: 1 }, 'rush_all', now);
    assert.equal(poor.storage.crystals, 1);
    assert.match(poor.storage.last_event, /水晶不够/);
    const harvested = click(after, 'harvest', now).storage;
    assert.equal(harvested.plots.filter(Boolean).length, 0);
    assert.equal((harvested.bag.luobo || { q: 0 }).q, 2);
});

test('商队订单卡显示「去播种 / 去养殖」，点击直达对应页面', () => {
    const now = 1800000000000;
    const s = start();
    s.level = 22; s.tab = 'order'; s.order_tab = 'caravan';
    s.orders = [
        { id: 'o1', key: 'luobo', qty: 2, mult: 2, reward: 20, xp: 8, crystal: 0, at: now, expire: now + 3600000 },
        { id: 'o2', key: 'ap_ji', qty: 2, mult: 2, reward: 20, xp: 8, crystal: 0, at: now, expire: now + 3600000 },
        { id: 'o3', key: 'caomei', qty: 2, mult: 2, reward: 40, xp: 8, crystal: 0, at: now, expire: now + 3600000 },
    ];
    const r = farm({ storage: s, now });
    assert.match(texts(r), /去播种/);
    assert.match(texts(r), /去养殖/);
    assert.ok(actionsOf(r).includes('goto_crop_luobo'));
    assert.ok(actionsOf(r).includes('goto_animal_ji'));
    const goCrop = click(s, 'goto_crop_caomei', now).storage;
    assert.equal(goCrop.sel_crop, 'caomei');
    assert.equal(goCrop.tab, 'farm');
    assert.equal(goCrop.page, 0);
    const goAnimal = click(s, 'goto_animal_feng', now).storage;
    assert.equal(goAnimal.tab, 'shop');
    assert.equal(goAnimal.shop_tab, 'animal');
    assert.equal(goAnimal.page, 1);
});
