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

const off = plugin();
function shift(time, settings = {}, today = '2026-12-18') {
    return off({
        settings: { start: '09:00', target: '18:00', notice: 'true', ...settings },
        now: Date.parse(today + 'T' + time + '+08:00'), tz: { offset_minutes: 480 }, today, storage: {}
    });
}

test('下班卡片显示小时和分钟，最后一分钟不显示零分钟', () => {
    assert.match(shift('15:09:08').card, /2小时50分/);
    assert.match(shift('17:57:15').card, /2分/);
    assert.match(shift('17:59:12').card, /不到1分钟/);
});

test('午休期间工时和进度暂停，下班实际时间和提醒保持不变', () => {
    const settings = { lunch: 'true', lunch_start: '12:00', lunch_end: '13:00' };
    const before = shift('11:59:00', settings);
    const a = shift('12:00:00', settings);
    const b = shift('12:45:00', settings);
    const after = shift('13:00:00', settings);
    const hour = 3600;
    const start = Date.parse('2026-12-18T09:00:00+08:00') / 1000;
    assert.deepEqual(before.canvas.binds.work.progress, [start, start + 8 * hour]);
    assert.deepEqual(after.canvas.binds.work.progress, [start + hour, start + 9 * hour]);
    for (const r of [a, b]) {
        assert.equal(r.canvas.nodes.find(n => n.arc).arc.sweep, 135);
        assert.match(JSON.stringify(r.canvas), /午休/);
        assert.match(JSON.stringify(r.canvas), /3小时00分/);
        assert.equal(r.status.countdown.target_at, start + 9 * hour);
    }
    assert.match(shift('18:00:03', settings).notice.body, /8小时00分/);
    assert.match(shift('18:00:03').notice.body, /9小时00分/);
    assert.equal(shift('12:45:00', settings, '2026-12-19').status.state, 'idle');
    assert.match(shift('12:45:00', { ...settings, lunch_end: '19:00' }).status.summary, /午休/);
});
