import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';

const file = process.argv[2] || new URL('./printers.json', import.meta.url);
const config = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
if (!Array.isArray(config) || config.length !== 2 || config.some(printer =>
    !printer || typeof printer.name !== 'string' || !printer.name.trim() ||
    typeof printer.host !== 'string' || (printer.host && !isIPv4(printer.host)))) {
    throw new Error('請在 printers.json 保留兩個位置，並填入印表機名稱與 IPv4 位址。未使用的位置可將 host 留空。');
}
if (!config.some(printer => printer.host)) throw new Error('至少填入一台印表機的 IPv4 位址。');

const data = config.map(({ name, host }) => ({
    name: name.trim().slice(0, 48), configured: Boolean(host), online: false
}));

function number(...values) {
    for (const value of values) {
        if ((typeof value === 'number' || (typeof value === 'string' && value.trim())) &&
            Number.isFinite(Number(value))) return Number(value);
    }
}

function monitor(host, result) {
    const socket = new WebSocket('ws://' + host + ':9999');
    let lastData = 0;
    let readings = {};
    const started = Date.now();

    socket.addEventListener('message', ({ data: raw }) => {
        if (typeof raw !== 'string' || raw.length > 256 * 1024) return;
        let message;
        try { message = JSON.parse(raw); } catch { return; }
        if (!message || typeof message !== 'object') return;
        if (message.ModeCode === 'heart_beat') {
            socket.send('ok');
            return;
        }
        const packet = message.params && typeof message.params === 'object' ? message.params : message;
        const temperatures = packet.temperature || {};
        const update = {
            state: number(packet.state),
            progress: number(packet.printProgress, packet.dProgress),
            remaining: number(packet.printLeftTime),
            layer: number(packet.layer),
            totalLayers: number(packet.TotalLayer, packet.totalLayer),
            nozzle: number(packet.nozzleTemp, temperatures.nozzle?.value),
            bed: number(packet.bedTemp, packet.bedTemp0, temperatures.bed?.value),
            chamber: number(packet.boxTemp, temperatures.box?.value),
            file: typeof packet.printFileName === 'string' ? packet.printFileName.slice(0, 80) : undefined,
            error: packet.err && typeof packet.err === 'object' ? String(
                (Number(packet.err.errcode) ? packet.err.errcode :
                    (packet.err.key && !['0', '30000'].includes(String(packet.err.key)) ? packet.err.key : ''))
            ).slice(0, 48) : undefined
        };
        const fields = Object.entries(update).filter(([, value]) => value !== undefined);
        if (!fields.length) return;
        if (update.file && update.file !== readings.file) {
            for (const key of ['progress', 'remaining', 'remainingAt', 'layer', 'totalLayers']) delete readings[key];
        }
        if (update.progress !== undefined) update.progress = Math.max(0, Math.min(100, update.progress));
        for (const [key] of fields) readings[key] = update[key];
        const now = Date.now();
        if (update.remaining !== undefined) readings.remainingAt = Math.floor(now / 1000);
        lastData = now;
        result.online = true;
        result.readings = readings;
    });

    const watchdog = setInterval(() => {
        if (Date.now() - (lastData || started) > 25000) socket.close();
    }, 3000);
    socket.addEventListener('error', () => socket.close());
    socket.addEventListener('close', () => {
        clearInterval(watchdog);
        result.online = false;
        delete result.readings;
        setTimeout(() => monitor(host, result), 5000);
    }, { once: true });
}

const server = createServer((request, response) => {
    if (request.method !== 'GET' || !['/status', '/health'].includes(request.url)) {
        response.writeHead(404).end();
        return;
    }
    const body = request.url === '/health' ? { ok: true } : {
        api: 1,
        source: 'creality-print',
        printers: data.map(({ name, configured, online, readings }) =>
            configured ? { name, online, ...readings } : null)
    };
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
});
server.on('error', error => {
    console.error(error.message);
    process.exitCode = 1;
});
server.listen(39779, '127.0.0.1', () => {
    console.log('創想狀態橋 http://127.0.0.1:39779/status');
    config.forEach(({ host }, index) => { if (host) monitor(host, data[index]); });
});
