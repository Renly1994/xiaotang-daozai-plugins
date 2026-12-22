const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

// 仅用本地正式插件和虚构数据，模拟宿主每次重新载入脚本。
function plugin() {
    const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
    const source = read('main.js');
    const data = Object.fromEntries((JSON.parse(read('plugin.json')).data || []).map(f => [f, JSON.parse(read(f))]));
    return input => JSON.parse(JSON.stringify(runInNewContext(source + '\ninput.action ? action(input) : refresh(input)',
        { input: structuredClone({ now: 1800000000000, data, ...input }) }, { timeout: 500 })));
}

const farm = plugin();
const stock = { luobo: { q: 3, v: 38 }, ap_ji: { q: 2, v: 36 } };
const start = () => ({ ...farm({}).storage, bag: structuredClone(stock) });
const click = (storage, id, now = 1800000000000) => farm({ storage, action: { id }, now });
const texts = r => r.canvas.nodes.map(n => n.text).join(' ');

test('原出售入口只打开仓库，能看到作物、动物产物与容量', () => {
    const before = start();
    const r = click(before, 'sell');
    assert.deepEqual(r.storage.bag, stock);
    assert.equal(r.storage.coins, before.coins);
    assert.match(texts(r), /樱桃萝卜/);
    assert.match(texts(r), /鸡蛋/);
    assert.match(texts(r), /5\s*\/\s*\d+/);
});

test('仓库分页可往返，卖完末页最后一种自动回到有货的页面', () => {
    const s = start();
    for (const k of ['xiaomai','fanqie','caomei']) s.bag[k] = { q: 1, v: 25 };
    const first = click(s, 'sell');
    assert.match(texts(first), /下一页/);
    const last = click(first.storage, 'page_next');
    assert.match(texts(last), /金小麦/);
    assert.match(texts(click(last.storage, 'page_prev')), /下一页/);
    const after = click(click(last.storage, 'pick_xiaomai').storage, 'sell_confirm');
    assert.equal(after.storage.page, 0);
    assert.match(texts(after), /樱桃萝卜/);
});

test('确认全部出售前即使总数量和金额不变，也不出售已经换过的库存', () => {
    const selected = click(click(start(), 'sell').storage, 'sell_all').storage;
    selected.bag.xiaomai = selected.bag.luobo;
    delete selected.bag.luobo;
    const after = click(selected, 'sell_confirm').storage;
    assert.deepEqual(after.bag, selected.bag);
    assert.equal(after.coins, selected.coins);
});

test('按品种出售和单件出售只扣所选作物，金币守恒', () => {
    const s = click(start(), 'sell').storage;
    const one = click(click(s, 'pick_luobo').storage, 'sell_one').storage;
    assert.deepEqual(one.bag.luobo, { q: 2, v: 25 });
    assert.equal(one.coins, s.coins + 13);
    const rest = click(click(one, 'pick_luobo').storage, 'sell_confirm').storage;
    assert.deepEqual(rest.bag, { ap_ji: stock.ap_ji });
    assert.equal(rest.coins, s.coins + 38);
});

test('全部出售需确认，取消、过期、库存变化和重复确认不扣库存', () => {
    const s = click(start(), 'sell').storage;
    const selected = click(s, 'sell_all');
    assert.deepEqual(selected.storage.bag, stock);
    assert.match(texts(selected), /74 金/);
    for (const id of ['sell_cancel', 'tab_farm', 'sell']) {
        const prev = click(selected.storage, id).storage;
        assert.deepEqual(click(prev, 'sell_confirm').storage.bag, stock);
    }
    const changed = structuredClone(selected.storage);
    changed.bag.luobo.q++;
    assert.deepEqual(click(changed, 'sell_confirm').storage.bag, changed.bag);
    assert.deepEqual(click(selected.storage, 'sell_confirm', 1800000100000).storage.bag, stock);
    const sold = click(selected.storage, 'sell_confirm').storage;
    assert.deepEqual(sold.bag, {});
    assert.equal(sold.coins, s.coins + 74);
    assert.equal(click(sold, 'sell_confirm').storage.coins, sold.coins);
});
