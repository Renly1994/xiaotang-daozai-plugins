// 下班倒计时插件 —— 顶部/侧面/展开页三段式显示，全部由宿主每秒实时重绘。
// 输入: { settings, now(毫秒), tz.offset_minutes, today(YYYY-MM-DD), storage }
// 输出: { status, canvas, pinned, card, notice, storage, next_refresh_at }

const DAY = 86400;

function parseTime(text) {
    if (!/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(text)) return null;
    const parts = text.split(':').map(Number);
    return (parts[0] * 60 + parts[1]) * 60;
}

function weekday(date) {
    return date.getUTCDay() || 7;
}

// 剩余秒数 -> "X时" / "X分"，侧面只显示最大单位
function largestUnit(left) {
    if (left <= 0) return '已下班';
    const hours = Math.floor(left / 3600);
    if (hours > 0) return hours + '时';
    const minutes = Math.ceil(left / 60);
    return minutes + '分';
}

function refresh({ settings, now, tz, today, storage }) {
    const seconds = Math.floor(now / 1000);
    const offset = tz.offset_minutes * 60;
    const local = new Date((seconds + offset) * 1000);
    const midnight = Math.floor((seconds + offset) / DAY) * DAY - offset;

    const start = parseTime(settings.start);
    const target = parseTime(settings.target);
    const title = settings.title || '下班';
    const days = settings.weekdays
        ? settings.weekdays.split(',').map(Number)
        : [1, 2, 3, 4, 5];
    const workday = days.indexOf(weekday(local)) >= 0;

    // 时间设置无效时给出可读提示，不让画布报错
    if (start === null || target === null || target <= start) {
        return {
            status: { state: 'idle', label: title, summary: '请检查上班/下班时间设置' },
            card: title + '：时间设置无效'
        };
    }

    const startAt = midnight + start;
    const targetAt = midnight + target;
    const after = seconds >= targetAt;
    const working = seconds >= startAt && seconds < targetAt;

    // 进度区间与倒计时目标：非工作日/未到上班时间视为 0，到点后视为 1
    const progressStart = working ? startAt : Math.min(seconds, targetAt - 1);
    const progressEnd = targetAt;
    const left = Math.max(0, targetAt - seconds);

    const over = !workday;
    const state = over ? 'idle' : (after ? 'done' : (working ? 'running' : 'idle'));
    const label = after ? ('已' + title) : ('距' + title);

    // 状态页顶部文字 + 实时倒计时（d天 HH:mm 便于跨天，HH:mm:ss 用于当天）
    const countdown = {
        label: label,
        target_at: targetAt,
        format: left >= DAY ? 'd天 HH:mm' : 'HH:mm:ss',
        done_label: '已' + title
    };

    // ===== 展开页：复刻原内置「下班倒计时」页面 =====
    // 宿主状态页从 CONTENT_TOP=42 起绘制画布，且画布按 height 裁剪；
    // 页面总高 = 42 + height + 16，内置页 PH=140，故 height 取 84。
    // 内置页坐标整体上移 39，环半径 32 / 线宽 4.5 / 进度条 126×10 均与原版一致。
    const workedSecs = Math.max(0, seconds - startAt);
    const workedMin = Math.floor(workedSecs / 60) % 60;
    const worked = Math.floor(workedSecs / 3600) + '小时'
        + (workedMin < 10 ? '0' : '') + workedMin + '分';

    const ringNodes = [
        { circle: [79, 35, 32], stroke: '$track', width: 4.5 },
        {
            arc: { c: [79, 35], r: 32, start: -90, sweep: { bind: 'work', map: [0, 360] } },
            stroke: '$accent', width: 4.5, cap: 'round'
        },
        { text: settings.target, at: [79, 29], size: 16, weight: 700,
          align: 'center', max_width: 52, lines: 1, fill: '$text' },
        { text: title + '时间', at: [79, 48], size: 10,
          align: 'center', max_width: 52, lines: 1, fill: '$muted' }
    ];

    // 未到点：右侧显示实时倒计时；到点或非工作日：显示状态文字（与原版一致）
    const textNodes = (after || !workday) ? [
        { text: after ? ('已' + title) : '今天休息', at: [268, 24], size: 21, weight: 700,
          align: 'center', max_width: 180, lines: 1, fill: '$accent' },
        { text: after ? '好好休息，明天见' : '好好休息', at: [268, 43], size: 11.5,
          align: 'center', max_width: 180, lines: 1, fill: '$muted' }
    ] : [
        { id: 'left', text: '{left}', at: [268, 19], size: 26, weight: 700,
          align: 'center', max_width: 180, lines: 1, fill: '$text' },
        { text: '距离今天' + title, at: [268, 38], size: 11.5,
          align: 'center', max_width: 180, lines: 1, fill: '$accent' }
    ];

    const barNodes = [
        { text: '已工作 ' + worked, at: [268, 59], size: 11,
          align: 'center', max_width: 180, lines: 1, fill: '$accent' },
        { rect: [205, 72, 126, 10], r: 5, fill: '$track' },
        { rect: [206, 74.5, { bind: 'work', map: [0, 124] }, 5], r: 2.5, fill: '$accent' }
    ];

    const canvas = {
        height: 84,
        binds: {
            work: { progress: [progressStart, progressEnd] },
            left: { countdown: { target_at: targetAt, format: 'HH:mm:ss' } }
        },
        nodes: ringNodes.concat(textNodes, barNodes)
    };

    // ===== 顶部收起态：迷你圆环 + 倒计时文字 =====
    const pinned = {
        canvas: [{
            width: 96,
            binds: {
                work: { progress: [progressStart, progressEnd] },
                left: { countdown: { target_at: targetAt, format: 'HH:mm:ss' } }
            },
            nodes: [
                { circle: [11, 11, 7], stroke: '$track', width: 2 },
                {
                    arc: { c: [11, 11], r: 7, start: -90, sweep: { bind: 'work', map: [30, 360] } },
                    stroke: '$accent', width: 2, cap: 'round'
                },
                { id: 'left', text: '{left}', at: [22, 15], size: 11, weight: 650,
                  max_width: 72, lines: 1, fill: '$text' }
            ]
        }],
        // 侧面停靠：精简为最大单位（X时 / X分），不显示圆环
        side_canvas: {
            width: 56,
            nodes: [
                { text: largestUnit(left), at: [28, 15], size: 11, weight: 650,
                  align: 'center', max_width: 54, lines: 1, fill: '$text' }
            ]
        }
    };

    // ===== 到点提醒：同一天只提醒一次，靠 storage 记住 =====
    let notice;
    const shouldNotify = settings.notice === 'true' && workday && after && left < 60;
    const notifiedDay = storage && storage.notified_day;
    if (shouldNotify && notifiedDay !== today) {
        notice = { id: 'offwork-' + today, title: title + '时间到', body: '辛苦了，收工吧' };
    }

    const out = {
        status: {
            state: state,
            label: label,
            summary: workday ? (title + '时间 ' + settings.target) : '今天休息',
            countdown: countdown
        },
        canvas: canvas,
        pinned: pinned,
        card: workday
            ? (label + ' ' + (after ? '' : largestUnit(left)))
            : (title + '：今天休息'),
        next_refresh_at: workday && !after ? targetAt + 1 : 0
    };

    if (notice) {
        out.notice = notice;
        out.storage = { notified_day: today };
    } else if (storage) {
        out.storage = storage;
    }
    return out;
}
