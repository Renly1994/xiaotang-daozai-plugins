function refresh(input) {
    const source = input.source || {};
    if (source.status === 'unconfigured' || !source.status) {
        return { status: { state: 'idle', label: '請授權本機狀態橋', summary: 'http://127.0.0.1:39779/status' } };
    }
    if (source.status === 'offline') {
        return { status: { state: 'offline', label: '本機監控未連線' } };
    }

    let doc;
    try { doc = JSON.parse(source.text); } catch (_) {}
    if (!doc || doc.api !== 1 || doc.source !== 'creality-print' || !Array.isArray(doc.printers)) {
        return { status: { state: 'error', label: '狀態資料格式錯誤' } };
    }

    const selected = String((input.settings || {}).printer || '1').trim();
    const printer = /^[12]$/.test(selected) ? doc.printers[Number(selected) - 1] : null;
    if (!printer) {
        return { status: { state: 'idle', label: '選擇已設定的印表機', summary: '在插件設定填 1 或 2' } };
    }

    const names = {
        0: ['idle', '待機'], 1: ['running', '列印中'], 2: ['succeeded', '列印完成'],
        3: ['error', '列印失敗'], 4: ['idle', '已停止'], 5: ['paused', '已暫停'],
        6: ['paused', '暫停中'], 7: ['running', '處理中'], 8: ['running', '列印中']
    };
    const pair = names[printer.state] || ['idle', '等待列印狀態'];
    const status = {
        state: printer.online ? pair[0] : 'offline',
        label: printer.online ? pair[1] : '印表機離線',
        summary: printer.name,
        metrics: [],
        items: doc.printers.filter(item => item && item !== printer).map(item => ({
            label: item.name,
            detail: !item.online ? '離線' : ((names[item.state] || ['idle', '等待狀態'])[1] +
                (Number.isFinite(item.progress) && [1, 5, 6, 8].indexOf(item.state) >= 0 ? ' · ' + item.progress + '%' : ''))
        }))
    };
    if (!printer.online) return { status };

    const active = [1, 5, 6, 8].indexOf(printer.state) >= 0;
    if ((active || printer.state === 2) && Number.isFinite(printer.progress)) status.progress_pct = printer.progress;
    if (active && Number.isFinite(printer.layer)) {
        status.metrics.push({ label: '層數', value: String(printer.layer) +
            (printer.totalLayers > 0 ? ' / ' + printer.totalLayers : '') });
    }
    [['噴嘴', printer.nozzle], ['熱床', printer.bed], ['腔體', printer.chamber]].forEach(function (metric) {
        if (Number.isFinite(metric[1])) status.metrics.push({ label: metric[0], value: metric[1] + ' °C' });
    });
    if (active && printer.file) status.items.unshift({ label: '列印檔案', detail: printer.file });
    if (printer.error) status.alert = '印表機告警 ' + printer.error;
    if (active && printer.remaining > 0 && printer.remainingAt) {
        if (pair[0] === 'running') {
            const target = printer.remainingAt + printer.remaining;
            if (target > Date.now() / 1000) status.countdown = { label: '剩餘時間', target_at: target, format: 'HH:mm:ss' };
        } else {
            status.items.unshift({ label: '剩餘時間', detail: '約 ' + Math.ceil(printer.remaining / 60) + ' 分鐘' });
        }
    }
    return { status };
}
