/*
 * NBA 比分牌 · 岛仔 SDK v1
 *
 * 数据来自用户自行填写并授权的 HTTPS 比分数据源（network.userUrl）。
 * 脚本只消费宿主传入的只读 input.source，不内置任何第三方端点或域名，
 * 不自行联网；所有时间按 input.tz 的本地偏移展示。
 */

var LIVE_COLOR = "#FF5B4D";
var MAX_CACHE_MS = 24 * 60 * 60 * 1000;
var WIDTH = 387;
var MAX_HEIGHT = 360;
var CLIP_TOP = 54;
var CARD_X = 10;
var CARD_WIDTH = WIDTH - CARD_X * 2;
var CENTER_X = WIDTH / 2;
var BOARD_CARD_TOP = 62;
var BOARD_CARD_HEIGHT = 128;
var ROW_HEIGHT = 62;
// 常驻位只在开赛前 10 分钟和比赛中出现；比赛结束后立即撤下，不显示终场比分。
var PIN_BEFORE_MS = 10 * 60 * 1000;

var TEAM_CN = {
    ATL: "老鹰",
    BKN: "篮网",
    BOS: "凯尔特人",
    CHA: "黄蜂",
    CHI: "公牛",
    CLE: "骑士",
    DAL: "独行侠",
    DEN: "掘金",
    DET: "活塞",
    GS: "勇士",
    HOU: "火箭",
    IND: "步行者",
    LAC: "快船",
    LAL: "湖人",
    MEM: "灰熊",
    MIA: "热火",
    MIL: "雄鹿",
    MIN: "森林狼",
    NO: "鹈鹕",
    NY: "尼克斯",
    OKC: "雷霆",
    ORL: "魔术",
    PHI: "76人",
    PHX: "太阳",
    POR: "开拓者",
    SA: "马刺",
    SAC: "国王",
    TOR: "猛龙",
    UTAH: "爵士",
    WSH: "奇才"
};

var TEAM_ALIAS = {
    ATL: "ATL",
    BRK: "BKN",
    CHO: "CHA",
    CHH: "CHA",
    GSW: "GS",
    GOL: "GS",
    NOP: "NO",
    NOH: "NO",
    NYK: "NY",
    PHO: "PHX",
    SAS: "SA",
    UTA: "UTAH",
    WAS: "WSH",
    WSH: "WSH"
};

// 供主队设置识别的英文队名/昵称；值统一为无空格大写，按最长昵称优先匹配。
var TEAM_EN = {
    ATL: ["HAWKS"],
    BKN: ["NETS"],
    BOS: ["CELTICS"],
    CHA: ["HORNETS"],
    CHI: ["BULLS"],
    CLE: ["CAVALIERS"],
    DAL: ["MAVERICKS"],
    DEN: ["NUGGETS"],
    DET: ["PISTONS"],
    GS: ["WARRIORS"],
    HOU: ["ROCKETS"],
    IND: ["PACERS"],
    LAC: ["CLIPPERS"],
    LAL: ["LAKERS"],
    MEM: ["GRIZZLIES"],
    MIA: ["HEAT"],
    MIL: ["BUCKS"],
    MIN: ["TIMBERWOLVES"],
    NO: ["PELICANS"],
    NY: ["KNICKS"],
    OKC: ["THUNDER"],
    ORL: ["MAGIC"],
    PHI: ["76ERS", "SIXERS"],
    PHX: ["SUNS"],
    POR: ["TRAILBLAZERS", "BLAZERS"],
    SA: ["SPURS"],
    SAC: ["KINGS"],
    TOR: ["RAPTORS"],
    UTAH: ["JAZZ"],
    WSH: ["WIZARDS"]
};

function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
}

function finite(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
}

function pad2(value) {
    return value < 10 ? "0" + value : String(value);
}

function cleanLine(value, max) {
    var text = value === null || value === undefined ? "" : String(value);
    text = text.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
    if (max && text.length > max) text = text.slice(0, max - 1) + "…";
    return text;
}

function localParts(ms, offsetMinutes) {
    var date = new Date(ms + offsetMinutes * 60000);
    return {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        hour: date.getUTCHours(),
        minute: date.getUTCMinutes(),
        weekday: date.getUTCDay()
    };
}

function localDay(ms, offsetMinutes) {
    var p = localParts(ms, offsetMinutes);
    return p.year + "-" + pad2(p.month) + "-" + pad2(p.day);
}

function weekdayName(index) {
    return "周" + "日一二三四五六".charAt(index);
}

function dayTitle(day, fallbackMs, offsetMinutes) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
    if (match) {
        var y = Number(match[1]);
        var m = Number(match[2]);
        var d = Number(match[3]);
        var probe = new Date(Date.UTC(y, m - 1, d, 12));
        if (isFinite(probe.getTime())) {
            return m + "月" + d + "日 " + weekdayName(probe.getUTCDay());
        }
    }
    var p = localParts(fallbackMs, offsetMinutes);
    return p.month + "月" + p.day + "日 " + weekdayName(p.weekday);
}

function clockHM(ms, offsetMinutes) {
    var p = localParts(ms, offsetMinutes);
    return pad2(p.hour) + ":" + pad2(p.minute);
}

function shortDate(ms, offsetMinutes) {
    var p = localParts(ms, offsetMinutes);
    return p.month + "/" + p.day;
}

function shortDateTime(ms, offsetMinutes) {
    var p = localParts(ms, offsetMinutes);
    return p.month + "/" + p.day + " " + pad2(p.hour) + ":" + pad2(p.minute);
}

function longDateTime(ms, offsetMinutes) {
    var p = localParts(ms, offsetMinutes);
    return p.month + "月" + p.day + "日 " + pad2(p.hour) + ":" + pad2(p.minute);
}

function scoreNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? Math.round(n) : null;
}

function scoreText(value) {
    return value === null || value === undefined ? "–" : String(value);
}

// 直播中但任一方比分缺失时视为「比分待更新」：不当作有效直播比分展示或上岛。真正的 0–0 不受影响。
function scorePending(event) {
    if (!event || event.state !== "in") return false;
    if (event.scoreMissing === true) return true;
    var a = event.away ? event.away.score : null;
    var h = event.home ? event.home.score : null;
    return a === null || a === undefined || h === null || h === undefined;
}

// 用上一份缓存里同场次的有效比分补全 lastValid，避免缺失比分覆盖掉上次有效结果。
function carryLastValidScores(events, oldCache) {
    if (!oldCache || !Array.isArray(oldCache.events)) return;
    var byId = {};
    var i;
    for (i = 0; i < oldCache.events.length; i += 1) {
        var old = oldCache.events[i];
        if (old && old.id !== undefined) byId[String(old.id)] = old;
    }
    for (i = 0; i < events.length; i += 1) {
        var e = events[i];
        if (!scorePending(e)) continue;
        var prev = byId[String(e.id)];
        if (!prev) continue;
        if (prev.away && prev.home && prev.away.score !== null && prev.away.score !== undefined &&
            prev.home.score !== null && prev.home.score !== undefined && !prev.scoreMissing) {
            e.lastValid = { away: prev.away.score, home: prev.home.score, savedAt: oldCache.savedAt };
        } else if (prev.lastValid) {
            e.lastValid = prev.lastValid;
        }
    }
}

function safeLink(value) {
    var href = String(value || "");
    if (/^https:\/\//.test(href)) return href;
    return "";
}

function canonicalAbbr(raw) {
    var abbr = String(raw || "").toUpperCase();
    return hasOwn(TEAM_ALIAS, abbr) ? TEAM_ALIAS[abbr] : abbr;
}

// 主队文本框可填缩写、中文队名或英文昵称；不设/留空表示关闭主队优先。
function resolveTeamKey(raw) {
    var text = cleanLine(raw, 80);
    if (!text) return "";
    var plain = text.replace(/\s+/g, "");
    if (plain === "不设" || plain === "不指定" || plain === "无" || plain === "-" || plain === "—") return "";
    var upper = text.toUpperCase();
    if (upper === "NONE" || upper === "OFF") return "";
    var code = upper.replace(/[\s._-]+/g, "");
    var byCode = canonicalAbbr(code);
    if (hasOwn(TEAM_CN, byCode)) return byCode;
    var compact = upper.replace(/[^A-Z0-9]+/g, "");
    var best = "";
    var bestLen = 0;
    var abbr;
    var names;
    var k;
    for (abbr in TEAM_CN) {
        if (!hasOwn(TEAM_CN, abbr)) continue;
        var cn = TEAM_CN[abbr];
        if (text.indexOf(cn) >= 0 && cn.length > bestLen) {
            best = abbr;
            bestLen = cn.length;
        }
    }
    for (abbr in TEAM_EN) {
        if (!hasOwn(TEAM_EN, abbr)) continue;
        names = TEAM_EN[abbr];
        for (k = 0; k < names.length; k += 1) {
            if (compact.indexOf(names[k]) >= 0 && names[k].length > bestLen) {
                best = abbr;
                bestLen = names[k].length;
            }
        }
    }
    return best;
}

function readTeamPreferences(settings) {
    var source = settings && typeof settings === "object" ? settings : {};
    // 0.7 起只保留主队这一项关注设置；旧版 follow_* / pin_* 字段即使仍被宿主保留也不再读取。
    return { primary: resolveTeamKey(source.home_team) };
}

function eventHasTeam(event, abbr) {
    if (!event || !abbr) return false;
    return !!((event.away && event.away.abbr === abbr) || (event.home && event.home.abbr === abbr));
}

function primaryEvents(events, prefs) {
    var list = [];
    if (!prefs || !prefs.primary) return list;
    var i;
    for (i = 0; i < events.length; i += 1) {
        if (eventHasTeam(events[i], prefs.primary)) list.push(events[i]);
    }
    return list;
}

function firstStat(map, names) {
    var i;
    for (i = 0; i < names.length; i += 1) {
        if (hasOwn(map, names[i]) && map[names[i]]) return map[names[i]];
    }
    return "";
}

var TEAM_THEME = {
    ATL: { bg: "#C8102E", ring: "#FDB927", code: "ATL" },
    BKN: { bg: "#1F242B", ring: "#64748B", code: "BKN" },
    BOS: { bg: "#007A33", ring: "#BA9653", code: "BOS" },
    CHA: { bg: "#1D1160", ring: "#00788C", code: "CHA" },
    CHI: { bg: "#CE1141", ring: "#2B2D34", code: "CHI" },
    CLE: { bg: "#860038", ring: "#FDBB30", code: "CLE" },
    DAL: { bg: "#00538C", ring: "#7BAFD4", code: "DAL" },
    DEN: { bg: "#0E2240", ring: "#FEC524", code: "DEN" },
    DET: { bg: "#1D42BA", ring: "#C8102E", code: "DET" },
    GS:  { bg: "#1D428A", ring: "#FFC72C", code: "GSW" },
    HOU: { bg: "#CE1141", ring: "#C4CED4", code: "HOU" },
    IND: { bg: "#002D62", ring: "#FDBB30", code: "IND" },
    LAC: { bg: "#1D428A", ring: "#C8102E", code: "LAC" },
    LAL: { bg: "#552583", ring: "#FDB927", code: "LAL" },
    MEM: { bg: "#5D76A9", ring: "#12173F", code: "MEM" },
    MIA: { bg: "#98002E", ring: "#F9A01B", code: "MIA" },
    MIL: { bg: "#00471B", ring: "#EEE1C6", code: "MIL" },
    MIN: { bg: "#0C2340", ring: "#78BE20", code: "MIN" },
    NO:  { bg: "#0C2340", ring: "#85714D", code: "NOP" },
    NY:  { bg: "#006BB6", ring: "#F58426", code: "NYK" },
    OKC: { bg: "#007AC1", ring: "#EF3B24", code: "OKC" },
    ORL: { bg: "#0077C0", ring: "#C4CED4", code: "ORL" },
    PHI: { bg: "#006BB6", ring: "#ED174C", code: "PHI" },
    PHX: { bg: "#1D1160", ring: "#E56020", code: "PHX" },
    POR: { bg: "#E03A3E", ring: "#2B2D34", code: "POR" },
    SA:  { bg: "#262A30", ring: "#C4CED4", code: "SAS" },
    SAC: { bg: "#5A2D81", ring: "#63727A", code: "SAC" },
    TOR: { bg: "#CE1141", ring: "#2B2D34", code: "TOR" },
    UTAH:{ bg: "#002B5C", ring: "#F9A01B", code: "UTA" },
    WSH: { bg: "#002B5C", ring: "#E31837", code: "WAS" }
};

function teamTheme(team) {
    var abbr = team && team.abbr ? String(team.abbr).toUpperCase() : "";
    if (abbr && hasOwn(TEAM_THEME, abbr)) return TEAM_THEME[abbr];
    return { bg: "#334155", ring: "#64748B", code: teamShortCode(team) };
}

function teamShortCode(team) {
    var raw = team && team.abbr ? String(team.abbr).toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
    if (raw.length > 3) return raw.slice(0, 3);
    if (raw.length) return raw;
    var name = team && team.name ? String(team.name) : "";
    return name ? name.slice(0, 1) : "•";
}

function pushNeutralBadge(nodes, cx, cy, r, team, fill, stroke, textFill, fontSize) {
    var theme = teamTheme(team);
    var label = theme.code || teamShortCode(team);
    if (r >= 15) {
        // 参照直播吧卡片风格的多层几何圆徽：外色环 + 内衬白圆 + 横贯主色徽带 + 粗体三字母缩写
        nodes.push({ circle: [cx, cy, r + 1], fill: theme.ring });
        nodes.push({ circle: [cx, cy, r - 2.6], fill: "#FFFFFF" });
        nodes.push({ circle: [cx, cy, r - 3.6], fill: theme.bg, opacity: 0.14 });
        var bandW = r * 2.18;
        var bandH = Math.max(12, Math.round(r * 0.72));
        nodes.push({
            rect: [cx - bandW / 2, cy - bandH / 2, bandW, bandH],
            r: Math.min(4.5, bandH / 3),
            fill: theme.bg,
            stroke: "#FFFFFF",
            width: 1
        });
        nodes.push(textNode(label, cx, cy + fontSize * 0.36, fontSize, "#FFFFFF", {
            align: "center", weight: 900, max_width: bandW - 3
        }));
    } else {
        // 列表与灵动岛迷你徽标：双色环 + 粗体缩写
        nodes.push({ circle: [cx, cy, r], fill: theme.bg, stroke: theme.ring, width: 1.5 });
        nodes.push(textNode(label, cx, cy + fontSize * 0.35, fontSize, "#FFFFFF", {
            align: "center", weight: 900, max_width: r * 1.95
        }));
    }
}

function teamFromCompetitor(competitor) {
    var team = competitor && competitor.team ? competitor.team : {};
    var rawAbbr = String(team.abbreviation || "").toUpperCase();
    var abbr = canonicalAbbr(rawAbbr);
    var cn = hasOwn(TEAM_CN, abbr) ? TEAM_CN[abbr] : "";
    var name = cn || cleanLine(team.shortDisplayName || team.name || rawAbbr || "球队", 8);
    var recordText = "";
    var recordHome = "";
    var recordRoad = "";
    var records = competitor && competitor.records;
    if (Array.isArray(records)) {
        var i;
        for (i = 0; i < records.length; i += 1) {
            var record = records[i];
            if (!record) continue;
            var summary = cleanLine(record.summary || "", 12);
            var recordType = String(record.type || "").toLowerCase();
            if (/^\d+-\d+$/.test(summary)) {
                if (recordType === "home" && !recordHome) recordHome = summary;
                else if (recordType === "road" && !recordRoad) recordRoad = summary;
            }
            if (recordType === "total" && /^\d+-\d+$/.test(summary) && !recordText) recordText = summary;
        }
        if (!recordText) {
            for (i = 0; i < records.length; i += 1) {
                var fallback = records[i] && cleanLine(records[i].summary || "", 12);
                if (fallback && /^\d+-\d+$/.test(fallback)) {
                    recordText = fallback;
                    break;
                }
            }
        }
    }

    // 把详情页会用到的数据压成短字段，随现有 256 KiB 缓存一起保存。
    // 旧版本缓存里的球队对象没有这些字段，详情页会按“暂无详细数据”降级。
    var statLookup = {};
    var statList = competitor && Array.isArray(competitor.statistics) ? competitor.statistics : [];
    var statIndex;
    for (statIndex = 0; statIndex < statList.length; statIndex += 1) {
        var stat = statList[statIndex];
        if (!stat || !stat.name) continue;
        var statValue = stat.displayValue;
        if (statValue === undefined || statValue === null || statValue === "") continue;
        statLookup[String(stat.name)] = cleanLine(String(statValue), 16);
    }
    var stats = {
        fgm: firstStat(statLookup, ["fieldGoalsMade"]),
        fga: firstStat(statLookup, ["fieldGoalsAttempted"]),
        fgPct: firstStat(statLookup, ["fieldGoalPct"]),
        tpm: firstStat(statLookup, ["threePointFieldGoalsMade"]),
        tpa: firstStat(statLookup, ["threePointFieldGoalsAttempted"]),
        tpPct: firstStat(statLookup, ["threePointPct", "threePointFieldGoalPct"]),
        ftm: firstStat(statLookup, ["freeThrowsMade"]),
        fta: firstStat(statLookup, ["freeThrowsAttempted"]),
        ftPct: firstStat(statLookup, ["freeThrowPct"]),
        reb: firstStat(statLookup, ["rebounds"]),
        ast: firstStat(statLookup, ["assists"]),
        avgPts: firstStat(statLookup, ["avgPoints"]),
        avgReb: firstStat(statLookup, ["avgRebounds"]),
        avgAst: firstStat(statLookup, ["avgAssists"])
    };
    var leaderByKey = {};
    var rawLeaders = competitor && Array.isArray(competitor.leaders) ? competitor.leaders : [];
    var leaderIndex;
    for (leaderIndex = 0; leaderIndex < rawLeaders.length; leaderIndex += 1) {
        var category = rawLeaders[leaderIndex];
        if (!category) continue;
        var categoryName = String(category.name || "");
        var leaderKey = "";
        if (categoryName.indexOf("points") === 0) leaderKey = "points";
        else if (categoryName.indexOf("rebounds") === 0) leaderKey = "rebounds";
        else if (categoryName.indexOf("assists") === 0) leaderKey = "assists";
        if (!leaderKey || leaderByKey[leaderKey]) continue;
        var entries = Array.isArray(category.leaders) ? category.leaders : [];
        if (!entries.length) continue;
        var top = entries[0];
        var athlete = top && top.athlete ? top.athlete : {};
        var athleteName = cleanLine(athlete.shortName || athlete.displayName || athlete.fullName || "", 24);
        var athleteValue = cleanLine(top && top.displayValue !== undefined ? String(top.displayValue) : "", 8);
        if (!athleteName || !athleteValue) continue;
        leaderByKey[leaderKey] = { name: athleteName, value: athleteValue };
    }
    var leaders = [];
    var leaderOrder = ["points", "rebounds", "assists"];
    for (leaderIndex = 0; leaderIndex < leaderOrder.length; leaderIndex += 1) {
        var orderKey = leaderOrder[leaderIndex];
        if (leaderByKey[orderKey]) {
            leaders.push({ key: orderKey, name: leaderByKey[orderKey].name, value: leaderByKey[orderKey].value });
        }
    }
    var lines = [];
    var rawLines = competitor && Array.isArray(competitor.linescores) ? competitor.linescores : [];
    var lineIndex;
    for (lineIndex = 0; lineIndex < rawLines.length && lines.length < 6; lineIndex += 1) {
        var line = rawLines[lineIndex];
        var lineValue = line && line.displayValue !== undefined ? String(line.displayValue) :
            (line && line.value !== undefined ? String(line.value) : "");
        lineValue = cleanLine(lineValue, 4);
        if (lineValue) lines.push(lineValue);
    }
    return {
        abbr: abbr,
        rawAbbr: rawAbbr,
        name: name,
        logo: "",
        record: recordText,
        recordHome: recordHome,
        recordRoad: recordRoad,
        lines: lines,
        stats: stats,
        leaders: leaders
    };
}

function parseScoreboard(payload, now, offsetMinutes) {
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.events)) {
        throw new Error("scoreboard events missing");
    }
    var events = [];
    var incompleteIds = [];
    var i;
    for (i = 0; i < payload.events.length; i += 1) {
        var rawEvent = payload.events[i];
        var rawCompetition = rawEvent && Array.isArray(rawEvent.competitions) && rawEvent.competitions.length
            ? rawEvent.competitions[0] : null;
        var rawId = rawEvent ? cleanLine(rawEvent.id || (rawCompetition && rawCompetition.id) || "", 64) : "";
        if (!rawEvent || !rawCompetition || !Array.isArray(rawCompetition.competitors)) {
            if (rawId) incompleteIds.push(normalizePinKey(rawId));
            continue;
        }
        var competition = rawCompetition;
        var competitors = competition.competitors;
        var awayComp = null;
        var homeComp = null;
        var j;
        for (j = 0; j < competitors.length; j += 1) {
            var competitor = competitors[j];
            if (!competitor) continue;
            if (competitor.homeAway === "home") homeComp = competitor;
            else if (competitor.homeAway === "away") awayComp = competitor;
        }
        if (!homeComp || !awayComp) {
            if (rawId) incompleteIds.push(normalizePinKey(rawId));
            continue;
        }

        var status = competition.status || rawEvent.status || {};
        var type = status.type || {};
        var statusName = String(type.name || "").toUpperCase();
        var kind = "unknown";
        if (statusName.indexOf("POSTPONED") >= 0) kind = "postponed";
        else if (statusName.indexOf("CANCELED") >= 0 || statusName.indexOf("CANCELLED") >= 0) kind = "canceled";
        else if (statusName.indexOf("SUSPENDED") >= 0) kind = "suspended";
        else if (statusName.indexOf("DELAYED") >= 0) kind = "delayed";
        var rawState = String(type.state || "").toLowerCase();
        var state = "unknown";
        if (kind !== "unknown") {
            state = "post";
        } else if (rawState === "in") {
            state = "in";
            kind = "in";
        } else if (rawState === "pre") {
            state = "pre";
            kind = "pre";
        } else if (rawState === "post" && (!statusName || statusName.indexOf("FINAL") >= 0)) {
            state = "post";
            kind = "final";
        }

        var tip = Date.parse(rawEvent.date || competition.date || "");
        if (!isFinite(tip)) tip = 0;
        var id = cleanLine(rawEvent.id || competition.id || "", 64);
        if (!id) id = (awayComp.team && awayComp.team.abbreviation || "a") + "-" +
            (homeComp.team && homeComp.team.abbreviation || "h") + "-" + tip;
        var away = teamFromCompetitor(awayComp);
        var home = teamFromCompetitor(homeComp);
        var finalScored = state === "post" && kind === "final";
        var live = state === "in";
        var awayScore = (finalScored || live) ? scoreNumber(awayComp.score) : null;
        var homeScore = (finalScored || live) ? scoreNumber(homeComp.score) : null;
        var scoreMissing = live && (awayScore === null || homeScore === null);
        var awayWinner = false;
        var homeWinner = false;
        if (finalScored) {
            if (awayComp.winner === true) awayWinner = true;
            else if (homeComp.winner === true) homeWinner = true;
            else if (awayScore !== null && homeScore !== null && awayScore !== homeScore) {
                if (awayScore > homeScore) awayWinner = true;
                else homeWinner = true;
            }
        }
        var link = "";
        var links = Array.isArray(rawEvent.links) ? rawEvent.links : [];
        for (j = 0; j < links.length; j += 1) {
            var candidate = links[j];
            if (!candidate) continue;
            var rel = Array.isArray(candidate.rel) ? candidate.rel.join(" ") : String(candidate.rel || "");
            var href = safeLink(candidate.href);
            if (!href) continue;
            if (rel.indexOf("summary") >= 0) {
                link = href;
                break;
            }
            if (!link && rel.indexOf("gamecast") >= 0) link = href;
        }
        var venue = cleanLine(competition.venue && (competition.venue.fullName || competition.venue.name) || "", 36);
        events.push({
            id: id,
            tip: tip,
            state: state,
            kind: kind,
            period: finite(status.period, 0),
            clock: finite(status.clock, 0),
            displayClock: cleanLine(status.displayClock || "", 12),
            statusName: statusName,
            away: {
                abbr: away.abbr,
                name: away.name,
                record: away.record,
                recordHome: away.recordHome,
                recordRoad: away.recordRoad,
                logo: away.logo,
                score: awayScore,
                winner: awayWinner,
                lines: away.lines,
                stats: away.stats,
                leaders: away.leaders
            },
            home: {
                abbr: home.abbr,
                name: home.name,
                record: home.record,
                recordHome: home.recordHome,
                recordRoad: home.recordRoad,
                logo: home.logo,
                score: homeScore,
                winner: homeWinner,
                lines: home.lines,
                stats: home.stats,
                leaders: home.leaders
            },
            link: link,
            venue: venue,
            scoreMissing: scoreMissing
        });
    }
    if (payload.events.length > 0 && events.length === 0) {
        throw new Error("no valid events in scoreboard");
    }
    events.sort(function (a, b) {
        return (a.tip || 0) - (b.tip || 0) || String(a.id).localeCompare(String(b.id));
    });
    var day = "";
    if (payload.day && typeof payload.day.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.day.date)) {
        day = payload.day.date;
    } else {
        day = localDay(now, offsetMinutes);
    }
    return { day: day, events: events, incompleteIds: incompleteIds };
}

function isFinished(event) {
    return event.state === "post" && event.kind === "final";
}

function isAbnormal(event) {
    return event.state === "unknown" || (event.state === "post" && event.kind !== "final");
}

function abnormalLabel(kind) {
    if (kind === "postponed") return "延期";
    if (kind === "canceled") return "取消";
    if (kind === "suspended") return "中断";
    if (kind === "delayed") return "延迟";
    return "状态待更新";
}

function liveProgress(event) {
    return Math.max(0, finite(event.period, 0)) * 900 - finite(event.clock, 0);
}

function liveClockText(event) {
    var name = String(event.statusName || "");
    if (name.indexOf("HALFTIME") >= 0 || String(event.displayClock || "").toLowerCase().indexOf("half") >= 0) {
        return "中场休息";
    }
    var period = finite(event.period, 0);
    var clock = cleanLine(event.displayClock || "", 12);
    if (!clock && finite(event.clock, 0) > 0) {
        var total = Math.max(0, Math.round(finite(event.clock, 0)));
        clock = pad2(Math.floor(total / 60)) + ":" + pad2(total % 60);
    }
    if (period >= 5) return "加时" + (period > 5 ? String(period - 4) : "") + (clock ? " " + clock : "");
    if (period >= 1) return "第" + period + "节" + (clock ? " " + clock : "");
    return "进行中";
}

function statusHeadline(event, cached) {
    if (event.state === "in") return (cached ? "离线缓存 · " : "直播中 · ") + liveClockText(event);
    if (event.state === "pre") return "未开赛";
    if (isAbnormal(event)) return abnormalLabel(event.kind);
    if (isFinished(event)) return "完场" + (finite(event.period, 0) > 4 ? " · 加时" : "");
    return "状态待更新";
}

function rowStatusTop(event, cached) {
    if (event.state === "in") return cached ? "离线缓存" : "直播中";
    if (event.state === "pre") return "未开赛";
    if (isAbnormal(event)) return abnormalLabel(event.kind);
    if (isFinished(event)) return "完场";
    return "状态待更新";
}

function countEvents(events) {
    var counts = { total: events.length, live: 0, pre: 0, final: 0, other: 0 };
    var i;
    for (i = 0; i < events.length; i += 1) {
        var e = events[i];
        if (e.state === "in") counts.live += 1;
        else if (e.state === "pre") counts.pre += 1;
        else if (isFinished(e)) counts.final += 1;
        else counts.other += 1;
    }
    return counts;
}

function gameRank(event) {
    if (event.state === "in") return 0;
    if (event.state === "pre") return 1;
    if (isFinished(event)) return 2;
    return 3;
}

function compareRest(a, b) {
    var ra = gameRank(a);
    var rb = gameRank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0) return liveProgress(b) - liveProgress(a) || (a.tip || 0) - (b.tip || 0);
    if (ra === 1) return (a.tip || 0) - (b.tip || 0);
    return (b.tip || 0) - (a.tip || 0);
}

function pickFocus(events) {
    if (!events.length) return null;
    var live = [];
    var pre = [];
    var final = [];
    var other = [];
    var i;
    for (i = 0; i < events.length; i += 1) {
        var e = events[i];
        if (e.state === "in") live.push(e);
        else if (e.state === "pre") pre.push(e);
        else if (isFinished(e)) final.push(e);
        else other.push(e);
    }
    if (live.length) return live.slice().sort(compareRest)[0];
    if (pre.length) return pre.slice().sort(compareRest)[0];
    if (final.length) return final.slice().sort(compareRest)[0];
    return other.slice().sort(compareRest)[0];
}

// 主队当天有比赛时，状态页主卡切到主队的比赛；主队当天没有比赛时回退到默认焦点选择。
function selectFocus(events, prefs) {
    if (!events.length) return null;
    var main = primaryEvents(events, prefs);
    if (main.length) return main.slice().sort(compareRest)[0];
    return pickFocus(events);
}

function textNode(text, x, y, size, fill, extra) {
    var node = { text: String(text), at: [x, y], size: size, fill: fill };
    if (extra) {
        for (var key in extra) {
            if (hasOwn(extra, key) && extra[key] !== undefined) node[key] = extra[key];
        }
    }
    return node;
}

function rounded(value) {
    return Math.round(value * 100) / 100;
}

function drawBasketball(nodes, cx, cy, radius) {
    nodes.push({
        circle: [cx, cy, radius],
        fill: "$card",
        stroke: "$accent",
        width: 2
    });
    nodes.push({
        line: [rounded(cx - radius + 2), cy, rounded(cx + radius - 2), cy],
        stroke: "$accent",
        width: 1.5,
        cap: "round"
    });
    nodes.push({
        path: "M " + rounded(cx - radius * 0.52) + " " + rounded(cy - radius * 0.82) +
            " Q " + rounded(cx) + " " + rounded(cy) + " " +
            rounded(cx - radius * 0.52) + " " + rounded(cy + radius * 0.82),
        stroke: "$accent",
        width: 1.5,
        cap: "round"
    });
    nodes.push({
        path: "M " + rounded(cx + radius * 0.52) + " " + rounded(cy - radius * 0.82) +
            " Q " + rounded(cx) + " " + rounded(cy) + " " +
            rounded(cx + radius * 0.52) + " " + rounded(cy + radius * 0.82),
        stroke: "$accent",
        width: 1.5,
        cap: "round"
    });
    nodes.push({
        line: [cx, rounded(cy - radius + 2), cx, rounded(cy + radius - 2)],
        stroke: "$accent",
        width: 1.5,
        cap: "round"
    });
}

function buttonNodes(nodes, label, rect, hit, hint, selected, id, fill) {
    nodes.push({
        rect: rect, r: 8, fill: selected ? "$accent" : (fill || "$track"),
        hover: { fill: selected ? "$accent" : (fill === "$card" ? "$bg" : "$card"), hint: hint }, hit: hit, id: id
    });
    nodes.push(textNode(label, rect[0] + rect[2] / 2, rect[1] + rect[3] / 2 + 4, 11.5,
        selected ? "#111111" : "$text", { align: "center", weight: 700, max_width: rect[2] - 6 }));
}

function headerNodes(title, subtitle) {
    var nodes = [
        textNode(title, 12, 25, 22, "$text", { weight: 800, max_width: 300 }),
        textNode(subtitle, 12, 45, 11, "$muted", { weight: 500, max_width: 362 }),
        { line: [10, 53, 377, 53], stroke: "$track", width: 1 }
    ];
    buttonNodes(nodes, "刷新", [324, 6, 53, 28], { action: "refresh" }, "立即刷新比分");
    return nodes;
}

function teamTone(event, side) {
    var mine = event[side];
    var other = side === "away" ? event.home : event.away;
    if (isFinished(event) && mine.winner !== other.winner) {
        return mine.winner ? { fill: "$text", weight: 800 } : { fill: "$muted", weight: 500 };
    }
    if (event.state === "in" || event.state === "pre") {
        return { fill: "$text", weight: 700 };
    }
    return { fill: "$muted", weight: 600 };
}

function scoreTone(event, side) {
    var mine = event[side];
    var other = side === "away" ? event.home : event.away;
    if (isFinished(event) && mine.winner !== other.winner) {
        return mine.winner ? { fill: "$text", weight: 800 } : { fill: "$muted", weight: 600 };
    }
    return { fill: "$text", weight: 800 };
}

function normalizePinKey(value) {
    if (typeof value !== "string") return "";
    return value.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 32);
}

function eventPinKey(event) {
    return normalizePinKey(event && event.id !== undefined && event.id !== null ? String(event.id) : "");
}

function findManualEvent(events, pinKey) {
    var key = normalizePinKey(pinKey);
    if (!key) return null;
    var i;
    for (i = 0; i < events.length; i += 1) {
        if (eventPinKey(events[i]) === key) return events[i];
    }
    return null;
}

// 常驻按钮独立于打开详情的命中区。
function pinChipNodes(nodes, event, x, y, width, height, context, fill) {
    var selected = context.manualEvent === event;
    var key = eventPinKey(event);
    buttonNodes(nodes, selected ? "已常驻" : "常驻", [x, y, width, height],
        { action: selected ? "unpin" : "pin-" + key },
        selected ? "取消常驻，恢复自动展示" : "把这场比赛常驻到灵动岛",
        selected, "pin-btn-" + key, fill);
}

function matchTeamNodes(nodes, event, side, x, top, context, detail) {
    var team = event[side];
    var tone = teamTone(event, side);
    pushNeutralBadge(nodes, x, top + 60, 21, team, null, null, "#FFFFFF", 11.5);
    nodes.push(textNode(team.name, x, top + 99, 15, tone.fill, {
        align: "center", weight: tone.weight, max_width: 94
    }));
    var record = context.showRecord ? team.record : "";
    var subtitle = detail && side === "home" ? (record ? "主场 · " + record : "主场") : record;
    if (subtitle) {
        nodes.push(textNode(subtitle, x, top + 114, 10.5, "$muted", {
            align: "center", weight: 500, max_width: 96
        }));
    }
}

function matchCardNodes(event, top, height, context, detail) {
    var live = event.state === "in";
    var pre = event.state === "pre";
    var abnormal = isAbnormal(event);
    var detailButtonX = CENTER_X - 42;
    var nodes = [
        { rect: [CARD_X, top, CARD_WIDTH, height], r: 16, fill: "$card", stroke: "$track", width: 1 },
        // 顶部栏与比分区的细分隔线（参照直播吧小组件）
        { line: [CARD_X + 14, top + 40, CARD_X + CARD_WIDTH - 14, top + 40], stroke: "$dim", width: 1, opacity: 0.22 },
        // 底部居中小横条
        { rect: [CENTER_X - 18, top + height - 7, 36, 3], r: 1.5, fill: "$dim", opacity: 0.35 }
    ];
    if (!detail) {
        var detailHit = { action: "detail-" + eventPinKey(event) };
        buttonNodes(nodes, "查看比赛数据", [detailButtonX, top + 9, 84, 22], detailHit);
        nodes.push({
            rect: [CARD_X, top + 40, CARD_WIDTH, height - 40], fill: "#00000000", hit: detailHit
        });
        pinChipNodes(nodes, event, 313, top + 7, 54, 26, context);
    }

    var pillColor = "$track";
    var textColor = "$text";
    if (live && !context.cached) {
        pillColor = "#FF4D4F2E";
        textColor = "#FF6B6B";
    } else if (context.cached) {
        pillColor = "#F59E0B29";
        textColor = "#F5B041";
    }
    var statusText = statusHeadline(event, context.cached);
    var pillMaxW = detail ? 250 : detailButtonX - 24;
    var pillW = Math.min(pillMaxW, Math.max(66, statusText.length * 10 + (live ? 26 : 16)));
    nodes.push({ rect: [22, top + 10, pillW, 20], r: 10, fill: pillColor });
    var statusX = 30;
    if (live) {
        nodes.push({ circle: [32, top + 20, 3], fill: context.cached ? "#F5B041" : LIVE_COLOR });
        statusX = 41;
    }
    nodes.push(textNode(statusText, statusX, top + 23.5, live && !detail ? 10.5 : 11, textColor, {
        weight: 700, max_width: pillW - (live ? 23 : 14)
    }));

    // 直播吧小组件同款五列对称布局：[客徽]  [客分/队名]  VS/状态  [主分/队名]  [主徽]
    var badgeY = top + (detail ? 77 : 80);
    var scoreY = top + (detail ? 79 : 82);
    var nameY = top + (detail ? 98 : 101);
    var recY = top + (detail ? 112 : 115);

    pushNeutralBadge(nodes, 48, badgeY, 21, event.away, null, null, "#FFFFFF", 11.5);
    pushNeutralBadge(nodes, 339, badgeY, 21, event.home, null, null, "#FFFFFF", 11.5);

    var awayTone = teamTone(event, "away");
    var homeTone = teamTone(event, "home");
    var awayName = event.away.name;
    var homeName = event.home.name;
    nodes.push(textNode(awayName, 118, nameY, 12.5, awayTone.fill, {
        align: "center", weight: awayTone.weight, max_width: 78
    }));
    nodes.push(textNode(homeName, 269, nameY, 12.5, homeTone.fill, {
        align: "center", weight: homeTone.weight, max_width: 78
    }));
    if (context.showRecord) {
        if (event.away.record) {
            nodes.push(textNode(event.away.record, 118, recY, 9.5, "$muted", {
                align: "center", weight: 500, max_width: 76
            }));
        }
        var homeSub = detail ? (event.home.record ? "主场 · " + event.home.record : "主场") : event.home.record;
        if (homeSub) {
            nodes.push(textNode(homeSub, 269, recY, 9.5, "$muted", {
                align: "center", weight: 500, max_width: 80
            }));
        }
    }

    if (scorePending(event)) {
        nodes.push(textNode("VS", CENTER_X, scoreY - 12, 10.5, "$muted", {
            align: "center", weight: 800, max_width: 48
        }));
        nodes.push(textNode("比分待更新", CENTER_X, scoreY + 5, 11.5, "#F5B041", {
            align: "center", weight: 700, max_width: 96
        }));
        if (event.lastValid) {
            nodes.push(textNode("上次 " + event.lastValid.away + " - " + event.lastValid.home, CENTER_X, nameY, 10, "$muted", {
                align: "center", weight: 600, max_width: 96
            }));
        }
    } else if (pre || abnormal) {
        var middleTop = pre ? clockHM(event.tip, context.offset) : "VS";
        var middleSub = pre ? longDateTime(event.tip, context.offset).split(" ")[0] : abnormalLabel(event.kind);
        nodes.push(textNode(middleTop, CENTER_X, scoreY - 4, pre ? 22 : 16, "$text", {
            align: "center", weight: 800, max_width: 96
        }));
        nodes.push(textNode(middleSub, CENTER_X, nameY, 10.5, "$muted", {
            align: "center", weight: 600, max_width: 96
        }));
    } else {
        var awayScoreTone = scoreTone(event, "away");
        var homeScoreTone = scoreTone(event, "home");
        nodes.push(textNode(scoreText(event.away.score), 118, scoreY, 31, awayScoreTone.fill, {
            align: "center", weight: 800, max_width: 76,
            id: live && !context.cached ? (detail ? "detail" : "hero") + "-score-" + event.id + "-a" : undefined,
            roll: live && !context.cached ? true : undefined
        }));
        nodes.push(textNode(scoreText(event.home.score), 269, scoreY, 31, homeScoreTone.fill, {
            align: "center", weight: 800, max_width: 76,
            id: live && !context.cached ? (detail ? "detail" : "hero") + "-score-" + event.id + "-h" : undefined,
            roll: live && !context.cached ? true : undefined
        }));
        var centerSub = live ? (context.cached ? "离线缓存" : "进行中") : "完场";
        var centerSubFill = live ? (context.cached ? "#F5B041" : "#FF6B6B") : "$muted";
        nodes.push(textNode("VS", CENTER_X, scoreY - 12, 10.5, "$muted", {
            align: "center", weight: 800, max_width: 48
        }));
        nodes.push(textNode(centerSub, CENTER_X, scoreY + 5, 11.5, centerSubFill, {
            align: "center", weight: 700, max_width: 60
        }));
    }

    if (event.venue && !pre) {
        nodes.push(textNode(event.venue, CENTER_X, recY, 9.5, "$muted", {
            align: "center", weight: 500, max_width: 112
        }));
    }
    return nodes;
}

function rowNodes(event, y, context) {
    var live = event.state === "in";
    var pre = event.state === "pre";
    var abnormal = isAbnormal(event);
    var nodes = [
        { rect: [CARD_X, y, CARD_WIDTH, ROW_HEIGHT], r: 12, fill: "$track" },
        {
            rect: [CARD_X, y, 299, ROW_HEIGHT], fill: "#00000000",
            hit: { action: "detail-" + eventPinKey(event) }
        },
        { line: [220, y + 12, 220, y + 50], stroke: "$dim", width: 1, opacity: 0.28 }
    ];

    var sides = ["away", "home"];
    for (var i = 0; i < sides.length; i += 1) {
        var side = sides[i];
        var team = event[side];
        var baseline = y + 23 + 26 * i;
        var teamStyle = teamTone(event, side);
        pushNeutralBadge(nodes, 30.5, baseline - 6.5, 10, team, "$card", "$dim", "$text", 7);
        nodes.push(textNode(team.name, 48, baseline, 13, teamStyle.fill, { weight: teamStyle.weight, max_width: 82 }));
        if (context.showRecord && team.record) {
            nodes.push(textNode(team.record, 135, baseline, 10, "$muted", { max_width: 44 }));
        }
        if (!pre && !abnormal && !scorePending(event)) {
            var scoreStyle = scoreTone(event, side);
            nodes.push(textNode(scoreText(team.score), 207, baseline, 16, scoreStyle.fill, {
                align: "right", weight: scoreStyle.weight, max_width: 38,
                id: live && !context.cached ? "row-score-" + event.id + "-" + side[0] : undefined,
                roll: live && !context.cached ? true : undefined
            }));
        }
    }

    var secondary = shortDateTime(event.tip, context.offset);
    if (live) secondary = scorePending(event) ? "比分待更新" : liveClockText(event);
    else if (isFinished(event) && event.period > 4) secondary = "加时";
    if (live) nodes.push({ circle: [233, y + 21, 3], fill: context.cached ? "$muted" : LIVE_COLOR });
    nodes.push(textNode(rowStatusTop(event, context.cached), live ? 242 : 230, y + 25, 11.5, "$text", {
        weight: 700, max_width: live ? 65 : 77
    }));
    nodes.push(textNode(secondary, 230, y + 44, 10.5, "$muted", { max_width: 77 }));
    pinChipNodes(nodes, event, 313, y + 17, 54, 28, context, "$card");
    return nodes;
}

function footerNodes(nodes, baseline, context) {
    var useSavedAt = context.cached || context.replayed;
    var leftText = useSavedAt
        ? "缓存于 " + shortDateTime(context.savedAt, context.offset)
        : "更新 " + shortDateTime(context.now, context.offset);
    nodes.push(textNode(leftText, 12, baseline, 10, "$muted", { weight: 500, max_width: 175 }));
    nodes.push(textNode("用户授权数据源", 375, baseline, 10, "$muted", {
        align: "right", weight: 500, max_width: 145
    }));
}

function pctText(value) {
    if (value === undefined || value === null || value === "") return "";
    var text = String(value);
    return text.indexOf("%") >= 0 ? text : text + "%";
}

function shotText(made, attempted, pct) {
    var volume = made && attempted ? made + "-" + attempted : "";
    var rate = pctText(pct);
    if (volume && rate) return volume + " · " + rate;
    return volume || rate;
}

function detailStatRows(event) {
    var away = event.away.stats || {};
    var home = event.home.stats || {};
    var rows = [];
    function add(label, a, b) {
        if (!a && !b) return;
        rows.push({ label: label, a: a || "--", b: b || "--" });
    }
    if (event.state === "pre") {
        add("场均得分", away.avgPts, home.avgPts);
        add("场均篮板", away.avgReb, home.avgReb);
        add("场均助攻", away.avgAst, home.avgAst);
        if (away.fgPct || home.fgPct) add("投篮命中率", pctText(away.fgPct), pctText(home.fgPct));
        if (away.tpPct || home.tpPct) add("三分命中率", pctText(away.tpPct), pctText(home.tpPct));
        if (away.ftPct || home.ftPct) add("罚球命中率", pctText(away.ftPct), pctText(home.ftPct));
    } else {
        add("投篮", shotText(away.fgm, away.fga, away.fgPct), shotText(home.fgm, home.fga, home.fgPct));
        add("三分", shotText(away.tpm, away.tpa, away.tpPct), shotText(home.tpm, home.tpa, home.tpPct));
        add("罚球", shotText(away.ftm, away.fta, away.ftPct), shotText(home.ftm, home.fta, home.ftPct));
        add("篮板", away.reb, home.reb);
        add("助攻", away.ast, home.ast);
    }
    return rows;
}

function teamLeader(team, key) {
    var list = team && Array.isArray(team.leaders) ? team.leaders : [];
    var i;
    for (i = 0; i < list.length; i += 1) {
        if (list[i] && list[i].key === key && list[i].name && list[i].value) return list[i];
    }
    return null;
}

var TREND_AWAY_COLOR = "#E35569";
var TREND_HOME_COLOR = "#4283D7";

function quarterLabel(index, shortName) {
    if (index < 4) return shortName ? "Q" + (index + 1) : "第" + (index + 1) + "节";
    if (index === 4) return "OT";
    return String(index - 3) + "OT";
}

// 比分板只提供每节得分，没有逐回合数据。走势图按每节结束时的累计得分绘制，
// 图例也明确写「节末」最多领先，避免把节末分差误当成真实比赛最大分差。
function detailTrend(event) {
    var awayLines = event.away.lines || [];
    var homeLines = event.home.lines || [];
    var count = Math.min(6, Math.max(awayLines.length, homeLines.length));
    var away = [0];
    var home = [0];
    var awayLead = 0;
    var homeLead = 0;
    var awaySum = 0;
    var homeSum = 0;
    var i;
    for (i = 0; i < count; i += 1) {
        var a = scoreNumber(awayLines[i]);
        var h = scoreNumber(homeLines[i]);
        awaySum += a === null ? 0 : a;
        homeSum += h === null ? 0 : h;
        away.push(awaySum);
        home.push(homeSum);
        if (awaySum - homeSum > awayLead) awayLead = awaySum - homeSum;
        if (homeSum - awaySum > homeLead) homeLead = homeSum - awaySum;
    }
    return {
        count: count,
        away: away,
        home: home,
        awayLead: awayLead,
        homeLead: homeLead
    };
}

function detailTabNodes(nodes, active, top) {
    var tabs = [
        { id: "trend", label: "比赛走势", x: CARD_X },
        { id: "quarters", label: "小节比分", x: 197 }
    ];
    var i;
    for (i = 0; i < tabs.length; i += 1) {
        var tab = tabs[i];
        var isActive = active === tab.id;
        var tabRect = {
            rect: [tab.x, top, 180, 33],
            r: 8,
            fill: isActive ? "$card" : "$track",
            hover: { fill: "$card", hint: isActive ? "正在查看" + tab.label : "查看" + tab.label },
            hit: { action: "detail-tab-" + tab.id },
            id: "detail-tab-" + tab.id
        };
        if (isActive) {
            tabRect.stroke = "$accent";
            tabRect.width = 1.2;
        }
        nodes.push(tabRect);
        nodes.push(textNode(tab.label, tab.x + 90, top + 21, 12, isActive ? "$text" : "$muted", {
            align: "center",
            weight: isActive ? 800 : 600,
            max_width: 150,
            id: "detail-tab-label-" + tab.id
        }));
    }
    return top + 33;
}

function trendChartNodes(nodes, event, top) {
    var series = detailTrend(event);
    var x0 = 55;
    var x1 = 354;
    var y0 = top + 52;
    var y1 = top + 105;
    var finalAway = series.away[series.count];
    var finalHome = series.home[series.count];
    var maxScore = Math.max(finalAway, finalHome);
    var step = Math.max(5, Math.ceil((maxScore + 5) / 20) * 5);
    var yMax = step * 4;
    var i;
    nodes.push({ rect: [CARD_X, top, CARD_WIDTH, 130], r: 12, fill: "$track" });
    var legend = [
        { team: event.away, color: TREND_AWAY_COLOR, lead: series.awayLead },
        { team: event.home, color: TREND_HOME_COLOR, lead: series.homeLead }
    ];
    for (i = 0; i < legend.length; i += 1) {
        var legendY = top + 18 + i * 15;
        nodes.push({ rect: [22, legendY - 8, 7, 7], r: 2, fill: legend[i].color });
        nodes.push(textNode(cleanLine(legend[i].team.name + " 节末最多领先 " + legend[i].lead + " 分", 26), 36, legendY, 10.5, "$text", {
            weight: 600,
            max_width: 230
        }));
    }
    nodes.push(textNode("按每节累计", 365, top + 18, 10, "$muted", {
        align: "right",
        weight: 500,
        max_width: 84
    }));

    for (i = 0; i <= 4; i += 1) {
        var gy = rounded(y1 - (y1 - y0) * i / 4);
        nodes.push({ line: [x0, gy, x1, gy], stroke: "$dim", width: 1, opacity: 0.22 });
        nodes.push(textNode(String(Math.round(step * i)), 47, gy + 3, 9, "$muted", {
            align: "right", weight: 500, max_width: 32
        }));
    }
    for (i = 0; i <= series.count; i += 1) {
        var gx = rounded(x0 + (x1 - x0) * i / series.count);
        nodes.push({
            line: [gx, y0, gx, y1],
            stroke: "$dim",
            width: 1,
            opacity: i === 0 || i === series.count ? 0.24 : 0.10
        });
    }

    var lines = [
        { values: series.away, color: TREND_AWAY_COLOR, area: "#E355691C" },
        { values: series.home, color: TREND_HOME_COLOR, area: "#4283D71C" }
    ];
    var s;
    for (s = 0; s < 2; s += 1) {
        var points = [];
        for (i = 0; i <= series.count; i += 1) {
            points.push([
                rounded(x0 + (x1 - x0) * i / series.count),
                rounded(y1 - (y1 - y0) * lines[s].values[i] / yMax)
            ]);
        }
        nodes.push({ points: points, area: y1, fill: lines[s].area });
    }
    for (s = 0; s < 2; s += 1) {
        var linePoints = [];
        for (i = 0; i <= series.count; i += 1) {
            linePoints.push([
                rounded(x0 + (x1 - x0) * i / series.count),
                rounded(y1 - (y1 - y0) * lines[s].values[i] / yMax)
            ]);
        }
        nodes.push({ points: linePoints, stroke: lines[s].color, width: 2.1, cap: "round" });
        nodes.push({ circle: [linePoints[linePoints.length - 1][0], linePoints[linePoints.length - 1][1], 2.5], fill: lines[s].color });
    }

    for (i = 0; i < series.count; i += 1) {
        var qx = rounded(x0 + (x1 - x0) * (i + 1) / series.count);
        nodes.push(textNode(quarterLabel(i, true), qx, y1 + 16, 10, "$muted", {
            align: "center",
            weight: 600,
            max_width: 36
        }));
    }
    return top + 130;
}

function quarterTableNodes(nodes, event, top) {
    var series = detailTrend(event);
    var tableHeight = 110;
    var gridLeft = 67;
    var gridRight = 369;
    var columns = series.count + 1;
    var columnWidth = (gridRight - gridLeft) / columns;
    var headerBaseline = top + 21;
    var i;
    nodes.push({ rect: [CARD_X, top, CARD_WIDTH, tableHeight], r: 12, fill: "$track" });
    nodes.push({ rect: [rounded(gridRight - columnWidth), top + 5, rounded(columnWidth), tableHeight - 10], r: 8, fill: "$card" });
    nodes.push(textNode("球队", 40, headerBaseline, 11, "$muted", {
        align: "center",
        weight: 600,
        max_width: 48
    }));
    for (i = 0; i < series.count; i += 1) {
        nodes.push(textNode(quarterLabel(i, false), rounded(gridLeft + columnWidth * (i + 0.5)), headerBaseline, 11, "$muted", {
            align: "center",
            weight: 600,
            max_width: Math.max(30, columnWidth - 4)
        }));
    }
    nodes.push(textNode("总分", rounded(gridLeft + columnWidth * (series.count + 0.5)), headerBaseline, 11, "$text", {
        align: "center",
        weight: 700,
        max_width: Math.max(30, columnWidth - 4)
    }));
    nodes.push({ line: [18, top + 29, 369, top + 29], stroke: "$dim", width: 1, opacity: 0.28 });
    nodes.push({ line: [18, top + 68, 369, top + 68], stroke: "$dim", width: 1, opacity: 0.22 });
    var sides = ["away", "home"];
    var r;
    for (r = 0; r < 2; r += 1) {
        var team = event[sides[r]];
        var rowTop = top + 34 + r * 36;
        var baseline = rowTop + 22;
        pushNeutralBadge(nodes, 40, rowTop + 16, 11, team, "$card", "$dim", "$text", 7.5);
        for (i = 0; i < series.count; i += 1) {
            var rawValue = team.lines && team.lines[i] !== undefined && team.lines[i] !== null && team.lines[i] !== ""
                ? String(team.lines[i]) : "—";
            nodes.push(textNode(rawValue, rounded(gridLeft + columnWidth * (i + 0.5)), baseline, 13, "$text", {
                align: "center",
                weight: 700,
                max_width: Math.max(28, columnWidth - 6)
            }));
        }
        nodes.push(textNode(scoreText(team.score), rounded(gridLeft + columnWidth * (series.count + 0.5)), baseline, 16, "$text", {
            align: "center",
            weight: 800,
            max_width: Math.max(30, columnWidth - 4)
        }));
    }
    return top + tableHeight;
}

function sectionHeading(nodes, top, title, caption) {
    nodes.push(textNode(title, 12, top + 14, 14, "$text", { weight: 800, max_width: 175 }));
    if (caption) {
        nodes.push(textNode(caption, 375, top + 14, 10.5, "$muted", {
            align: "right", weight: 500, max_width: 170
        }));
    }
    return top + 22;
}

function scrollCanvas(header, content, bottom) {
    var height = Math.max(200, Math.ceil(bottom + 4));
    if (height <= MAX_HEIGHT) return { height: height, nodes: header.concat(content) };
    header.push({
        group: content,
        clip: [0, CLIP_TOP, WIDTH, MAX_HEIGHT - CLIP_TOP - 2],
        scroll: { axis: "y", content: height - CLIP_TOP - 2 }
    });
    return { height: MAX_HEIGHT, nodes: header };
}

// 应用内比赛详情页：每节比分、球队数据对比、主要球员和比赛信息都来自同一份比分缓存。
function detailNodes(event, context) {
    var nodes = [];
    buttonNodes(nodes, "‹ 返回", [10, 6, 65, 32], { action: "detail-back" }, "返回今日赛程", false, "detail-back");
    nodes.push(textNode("比赛数据", 86, context.cached ? 23 : 29, 20, "$text", { weight: 800, max_width: 210 }));
    if (context.cached) {
        nodes.push(textNode("离线缓存 · " + shortDateTime(context.savedAt, context.offset), 86, 42, 10.5, "$muted", {
            weight: 500, max_width: 220
        }));
    }
    pinChipNodes(nodes, event, 313, 6, 64, 32, context);
    nodes.push({ line: [10, 53, 377, 53], stroke: "$track", width: 1 });

    var live = event.state === "in";
    var pre = event.state === "pre";
    var cx = CENTER_X;
    var top = 60;
    var heroHeight = 120;
    var content = matchCardNodes(event, top, heroHeight, context, true);

    var y = top + heroHeight + 7;
    var trend = detailTrend(event);
    var hasTabs = !pre && !isAbnormal(event) && (live || isFinished(event)) && trend.count > 0;
    if (hasTabs) {
        var activeTab = context.detailTab === "quarters" ? "quarters" : "trend";
        var tabBottom = detailTabNodes(content, activeTab, y);
        var bodyTop = tabBottom + 6;
        if (activeTab === "quarters") {
            y = quarterTableNodes(content, event, bodyTop);
        } else {
            y = trendChartNodes(content, event, bodyTop);
        }
        y += 12;
    } else {
        y = top + heroHeight + 12;
    }

    var statRows = detailStatRows(event);
    if (statRows.length) {
        var statsTop = sectionHeading(content, y, "球队数据", pre ? "赛季场均" : "本场技术统计");
        var statsHeight = 32 + statRows.length * 24;
        content.push({ rect: [CARD_X, statsTop, CARD_WIDTH, statsHeight], r: 12, fill: "$track" });
        content.push(textNode(event.away.name, 91, statsTop + 21, 12, "$text", {
            align: "center", weight: 700, max_width: 115
        }));
        content.push(textNode(event.home.name, 296, statsTop + 21, 12, "$text", {
            align: "center", weight: 700, max_width: 115
        }));
        var rowIndex;
        for (rowIndex = 0; rowIndex < statRows.length; rowIndex += 1) {
            var statBaseline = statsTop + 45 + rowIndex * 24;
            content.push({ line: [22, statBaseline - 17, 365, statBaseline - 17], stroke: "$dim", width: 1, opacity: 0.22 });
            content.push(textNode(statRows[rowIndex].a, 91, statBaseline, 12, "$text", {
                align: "center", weight: 700, max_width: 128
            }));
            content.push(textNode(statRows[rowIndex].label, cx, statBaseline, 11, "$muted", {
                align: "center", weight: 500, max_width: 78
            }));
            content.push(textNode(statRows[rowIndex].b, 296, statBaseline, 12, "$text", {
                align: "center", weight: 700, max_width: 128
            }));
        }
        y = statsTop + statsHeight + 14;
    }

    var hasLeaders = teamLeader(event.away, "points") || teamLeader(event.home, "points") ||
        teamLeader(event.away, "rebounds") || teamLeader(event.home, "rebounds") ||
        teamLeader(event.away, "assists") || teamLeader(event.home, "assists");
    if (hasLeaders) {
        var leadersTop = sectionHeading(content, y, "球员数据", pre ? "赛季主要球员" : "本场主要球员");
        var leadersHeight = 94;
        content.push({ rect: [CARD_X, leadersTop, CARD_WIDTH, leadersHeight], r: 12, fill: "$track" });
        content.push({
            line: [22, leadersTop + 47, 365, leadersTop + 47],
            stroke: "$dim", width: 1, opacity: 0.22
        });
        var leaderKeys = ["points", "rebounds", "assists"];
        var leaderUnits = ["分", "篮板", "助攻"];
        var leaderColumns = [109, 195, 281];
        var blockTops = [leadersTop + 5, leadersTop + 52];
        var blockSides = [event.away, event.home];
        var b;
        for (b = 0; b < 2; b += 1) {
            var blockTeam = blockSides[b];
            var blockTop = blockTops[b];
            pushNeutralBadge(content, 24, blockTop + 10, 8, blockTeam, "$card", "$dim", "$text", 6);
            content.push(textNode(blockTeam.name, 38, blockTop + 17, 11.5, "$text", {
                weight: 800, max_width: 66
            }));
            if (context.showRecord && blockTeam.record) {
                content.push(textNode(blockTeam.record, 38, blockTop + 33, 10, "$muted", {
                    weight: 500, max_width: 64
                }));
            }
            var c;
            for (c = 0; c < leaderKeys.length; c += 1) {
                var cell = teamLeader(blockTeam, leaderKeys[c]);
                if (cell) {
                    content.push(textNode(cell.value + " " + leaderUnits[c], leaderColumns[c], blockTop + 17, 12, "$text", {
                        weight: 800, max_width: 82
                    }));
                    content.push(textNode(cell.name, leaderColumns[c], blockTop + 33, 10, "$muted", {
                        weight: 500, max_width: 82
                    }));
                } else {
                    content.push(textNode("—", leaderColumns[c], blockTop + 17, 12, "$muted", {
                        weight: 600, max_width: 82
                    }));
                }
            }
        }
        y = leadersTop + leadersHeight + 14;
    }

    var infoRows = [];
    infoRows.push({ label: "开赛", value: longDateTime(event.tip, context.offset) });
    if (event.venue) infoRows.push({ label: "场馆", value: event.venue });
    var recordLine = "";
    if (event.away.record) recordLine += event.away.name + " " + event.away.record;
    if (event.home.record) recordLine += (recordLine ? " · " : "") + event.home.name + " " + event.home.record;
    if (recordLine) infoRows.push({ label: "战绩", value: recordLine });
    var infoTop = sectionHeading(content, y, "比赛信息");
    var infoHeight = 12 + infoRows.length * 23;
    content.push({ rect: [CARD_X, infoTop, CARD_WIDTH, infoHeight], r: 12, fill: "$track" });
    var infoIndex;
    for (infoIndex = 0; infoIndex < infoRows.length; infoIndex += 1) {
        var infoBaseline = infoTop + 22 + infoIndex * 23;
        content.push(textNode(infoRows[infoIndex].label, 23, infoBaseline, 11, "$muted", {
            weight: 500, max_width: 34
        }));
        content.push(textNode(cleanLine(infoRows[infoIndex].value, 46), 66, infoBaseline, 11.5, "$text", {
            weight: 600, max_width: 296
        }));
    }
    y = infoTop + infoHeight + 19;
    footerNodes(content, y, context);
    return scrollCanvas(nodes, content, y + 6);
}

function pinnedEligible(event, context) {
    if (!event) return false;
    if (event.state === "in") return !scorePending(event);
    var now = context && isFinite(context.now) ? Number(context.now) : 0;
    if (event.state === "pre") {
        return event.tip > 0 && now > 0 && now >= event.tip - PIN_BEFORE_MS;
    }
    // 完场及其他异常状态不进入常驻位；完整比分留在状态页和离线缓存里。
    return false;
}

function pinnedPill(event, context) {
    // 常驻画布高度固定 22，使用自制中性圆形缩写徽标，避免打包受版权保护的球队商标。
    var nodes = [{
        rect: [0, 0, 126, 22],
        r: 11,
        fill: "#000000",
        stroke: "#2A2D34",
        width: 0.5
    }];
    pushNeutralBadge(nodes, 14, 11, 9, event.away, "#1E222A", "#4A5262", "#FFFFFF", 6.5);
    pushNeutralBadge(nodes, 112, 11, 9, event.home, "#1E222A", "#4A5262", "#FFFFFF", 6.5);
    var now = context && isFinite(context.now) ? Number(context.now) : 0;
    var reminder = event.state === "pre" && event.tip > 0 && now > 0 && now >= event.tip - PIN_BEFORE_MS;
    var binds = null;
    if (reminder) {
        // 开赛前 10 分钟显示两行提醒；倒计时交给宿主按秒实时绑定，不需要加快插件刷新。
        nodes.push(textNode("即将开始", 63, 9, 8, "#FFB454", {
            align: "center",
            weight: 700,
            max_width: 64,
            id: "pin-reminder-label"
        }));
        var tipSec = Math.floor(event.tip / 1000);
        if (tipSec > Math.floor(now / 1000)) {
            nodes.push(textNode("{countdown}", 63, 19.5, 10.5, "#FFFFFF", {
                align: "center",
                weight: 800,
                max_width: 68,
                id: "pin-countdown"
            }));
            binds = {
                countdown: {
                    countdown: {
                        target_at: tipSec,
                        format: "HH:mm:ss"
                    }
                }
            };
        } else {
            // 倒计时到点但上游仍标记未开赛时，不显示宿主归零后的「已结束」。
            nodes.push(textNode("稍候开赛", 63, 19.4, 9, "#FFFFFF", {
                align: "center",
                weight: 700,
                max_width: 68,
                id: "pin-reminder-wait"
            }));
        }
    } else if (event.state === "pre" || isAbnormal(event)) {
        nodes.push(textNode(event.state === "pre" ? "VS" : abnormalLabel(event.kind), 63, 15.3, 10.2, "#FFFFFF", {
            align: "center",
            weight: 800,
            max_width: 44
        }));
    } else if (scorePending(event)) {
        nodes.push(textNode("比分待更新", 63, 15.3, 9, "#FFFFFF", {
            align: "center", weight: 700, max_width: 60
        }));
    } else {
        nodes.push({ line: [61, 11.5, 65, 11.5], stroke: "#9A9EA9", width: 1, cap: "round" });
        nodes.push(textNode(scoreText(event.away.score), 42, 16.5, 14, "#FFFFFF", {
            align: "center", weight: 800, max_width: 33
        }));
        nodes.push(textNode(scoreText(event.home.score), 84, 16.5, 14, "#FFFFFF", {
            align: "center", weight: 800, max_width: 33
        }));
    }
    var canvas = { width: 126, height: 22, fit_width: true, nodes: nodes };
    if (binds) canvas.binds = binds;
    return canvas;
}

function buildPinned(events, context) {
    // 离线缓存时撤下岛上比分胶囊，避免把旧的直播比分继续显示在灵动岛上。
    if (context && context.cached) return null;
    if (!events.length) return { text: "NBA 今日无赛", icon: "cup" };
    // 手动选择优先：用户明确点“常驻”的比赛（包括完场终场比分）直接上岛。
    // 未手动选择时，才沿用主队优先、赛前 10 分钟与比赛中、完场自动撤下的规则。
    if (context && context.manualEvent) {
        // 手动常驻场次比分缺失时撤下常驻，不把占位符当作有效直播比分上岛。
        if (scorePending(context.manualEvent)) return null;
        return { canvas: pinnedPill(context.manualEvent, context) };
    }
    var prefs = context && context.prefs ? context.prefs : null;
    var main = primaryEvents(events, prefs);
    var activeMain = [];
    var i;
    for (i = 0; i < main.length; i += 1) {
        if (pinnedEligible(main[i], context)) activeMain.push(main[i]);
    }
    if (main.length) {
        // 主队当天有比赛就只展示主队场次；主队比赛不在显示时段时留空，不混入其他球队。
        if (!activeMain.length) return null;
        activeMain.sort(compareRest);
        var mainPills = [];
        var mainLimit = Math.min(activeMain.length, 4);
        var k;
        for (k = 0; k < mainLimit; k += 1) mainPills.push(pinnedPill(activeMain[k], context));
        return { canvas: mainPills.length === 1 ? mainPills[0] : mainPills };
    }
    // 未设主队，或主队当天没有比赛：沿用默认的直播优先与最多 4 场轮换。
    var active = [];
    for (i = 0; i < events.length; i += 1) {
        if (pinnedEligible(events[i], context)) active.push(events[i]);
    }
    if (!active.length) return null;
    var live = [];
    for (i = 0; i < active.length; i += 1) {
        if (active[i].state === "in") live.push(active[i]);
    }
    if (live.length) {
        live.sort(compareRest);
        var pills = [];
        var limit = Math.min(live.length, 4);
        for (i = 0; i < limit; i += 1) pills.push(pinnedPill(live[i], context));
        return { canvas: pills.length === 1 ? pills[0] : pills };
    }
    var focus = pickFocus(active);
    if (!focus) return null;
    return { canvas: pinnedPill(focus, context) };
}

function summaryFor(events, counts, focus, context) {
    var prefix = context.cached ? "离线缓存 · " : "";
    if (!events.length) return prefix + "今日暂无 NBA 比赛";
    if (focus.state === "in" && scorePending(focus)) {
        var pendingText = prefix + focus.away.name + " vs " + focus.home.name + " · 比分待更新";
        if (focus.lastValid) pendingText += "（上次 " + focus.lastValid.away + " - " + focus.lastValid.home + "）";
        return cleanLine(pendingText, 120);
    }
    if (focus.state === "in") {
        var liveLabel = context.cached ? "离线缓存：" : "直播：";
        var liveText = liveLabel + focus.away.name + " " + scoreText(focus.away.score) +
            " - " + scoreText(focus.home.score) + " " + focus.home.name + " · " + liveClockText(focus);
        if (context.cached) liveText += "（缓存于 " + shortDateTime(context.savedAt, context.offset) + "）";
        else if (counts.live > 1) liveText += "（共 " + counts.live + " 场）";
        return cleanLine(liveText, 120);
    }
    if (focus.state === "pre") {
        return cleanLine(prefix + "下一场：" + focus.away.name + " vs " + focus.home.name +
            " · " + longDateTime(focus.tip, context.offset), 120);
    }
    if (isFinished(focus)) {
        return cleanLine(prefix + "已完赛：" + focus.away.name + " " + scoreText(focus.away.score) +
            " - " + scoreText(focus.home.score) + " " + focus.home.name, 120);
    }
    if (isAbnormal(focus)) {
        return cleanLine(prefix + focus.away.name + " vs " + focus.home.name + " · " +
            statusHeadline(focus, context.cached), 120);
    }
    return cleanLine(prefix + "今日 " + events.length + " 场比赛", 120);
}

function statsLine(counts, cached) {
    var parts = [];
    if (cached) parts.push("离线缓存");
    parts.push(counts.total ? "共 " + counts.total + " 场" : "暂无比赛");
    if (counts.live) parts.push("直播 " + counts.live);
    if (counts.pre) parts.push("未开赛 " + counts.pre);
    if (counts.final) parts.push("完场 " + counts.final);
    if (counts.other) parts.push("其他 " + counts.other);
    return parts.join(" · ");
}

function boardResult(events, context, storage) {
    var manualEvent = findManualEvent(events, context.manualPin);
    context.manualEvent = manualEvent;
    if (!manualEvent) {
        // 手动选择的场次不在当前赛程里（例如跨天或数据已切换）时，清除旧选择并回退自动规则。
        context.manualPin = null;
        if (storage) delete storage.manualPin;
    }
    var detailEvent = findManualEvent(events, context.detailGameId);
    if (detailEvent) {
        context.detailGameId = eventPinKey(detailEvent);
        context.detailTab = context.detailTab === "quarters" ? "quarters" : "trend";
        if (storage) {
            if (context.detailTab === "quarters") storage.detailTab = "quarters";
            else delete storage.detailTab;
        }
    } else {
        context.detailGameId = null;
        context.detailTab = "trend";
        if (storage) {
            delete storage.detailGameId;
            delete storage.detailTab;
        }
    }
    var counts = countEvents(events);
    var prefs = context.prefs || null;
    // 手动选中的场次同时成为状态页主卡；取消常驻后再恢复主队/直播优先的自动焦点。
    var focus = manualEvent || selectFocus(events, prefs);
    var nodes = headerNodes(dayTitle(context.day, context.now, context.offset), statsLine(counts, context.cached));
    var nowSeconds = Math.floor(context.now / 1000);
    var pinned = buildPinned(events, context);
    // 岛仔 SDK 对网络取数的下限是 60 秒；所有状态都按最短周期请求刷新。
    var nextRefresh = 60;

    if (!events.length) {
        nodes.push({ rect: [CARD_X, BOARD_CARD_TOP, CARD_WIDTH, 113], r: 14, fill: "$track" });
        drawBasketball(nodes, CENTER_X, 98, 17);
        nodes.push(textNode("今天没有 NBA 赛程", CENTER_X, 147, 18, "$text", {
            align: "center", weight: 800, max_width: 315
        }));
        footerNodes(nodes, 194, context);
        return {
            status: {
                state: context.cached ? "offline" : "succeeded",
                label: "NBA 比分",
                summary: summaryFor(events, counts, focus, context),
                observed_at: Math.floor((context.cached || context.replayed ? context.savedAt : context.now) / 1000)
            },
            canvas: { height: 208, nodes: nodes },
            pinned: pinned,
            storage: storage,
            next_refresh_at: nowSeconds + nextRefresh
        };
    }

    if (detailEvent) {
        var detail = detailNodes(detailEvent, context);
        var detailResult = {
            status: {
                state: context.cached ? "offline" : "succeeded",
                label: "NBA 比分",
                summary: summaryFor(events, counts, detailEvent, context),
                observed_at: Math.floor((context.cached || context.replayed ? context.savedAt : context.now) / 1000)
            },
            canvas: detail,
            storage: storage,
            next_refresh_at: nowSeconds + nextRefresh
        };
        if (pinned) detailResult.pinned = pinned;
        return detailResult;
    }

    var content = matchCardNodes(focus, BOARD_CARD_TOP, BOARD_CARD_HEIGHT, context, false);
    var i;
    var contentBottom = BOARD_CARD_TOP + BOARD_CARD_HEIGHT;
    var rows = [];
    for (i = 0; i < events.length; i += 1) {
        if (events[i] !== focus) rows.push(events[i]);
    }
    rows.sort(compareRest);
    if (rows.length) {
        var y = sectionHeading(content, contentBottom + 4, "其他比赛 · " + rows.length + " 场");
        for (i = 0; i < rows.length; i += 1) {
            content = content.concat(rowNodes(rows[i], y, context));
            contentBottom = y + ROW_HEIGHT;
            y = contentBottom + 6;
        }
    }
    var footerY = contentBottom + 18;
    footerNodes(content, footerY, context);
    var result = {
        status: {
            state: context.cached ? "offline" : "succeeded",
            label: "NBA 比分",
            summary: summaryFor(events, counts, focus, context),
            observed_at: Math.floor((context.cached || context.replayed ? context.savedAt : context.now) / 1000)
        },
        canvas: scrollCanvas(nodes, content, footerY + 6),
        storage: storage,
        next_refresh_at: nowSeconds + nextRefresh
    };
    if (pinned) result.pinned = pinned;
    return result;
}

function normalizeStorage(raw) {
    var cache = null;
    try {
        if (raw && typeof raw === "object" && raw.cache && typeof raw.cache === "object" && Array.isArray(raw.cache.events)) {
            var savedAt = Number(raw.cache.savedAt);
            var valid = isFinite(savedAt) && savedAt > 0;
            var events = [];
            var i;
            for (i = 0; i < raw.cache.events.length; i += 1) {
                var e = raw.cache.events[i];
                if (e && typeof e === "object" && e.away && e.home &&
                    typeof e.away.name === "string" && typeof e.home.name === "string" &&
                    (e.state === "in" || e.state === "pre" || e.state === "post" || e.state === "unknown")) {
                    events.push(e);
                } else {
                    valid = false;
                }
            }
            if (valid) {
                cache = {
                    savedAt: savedAt,
                    day: typeof raw.cache.day === "string" ? raw.cache.day : "",
                    events: events
                };
                if (raw.cache.offline === true) cache.offline = true;
            }
        }
    } catch (error) {
        cache = null;
    }
    // 旧版保存的 finalSeen 不再使用，下一次成功计算时自然从 storage 中清理掉。
    var next = { cache: cache };
    var manualPin = normalizePinKey(raw && raw.manualPin);
    if (manualPin) next.manualPin = manualPin;
    var detailGameId = normalizePinKey(raw && raw.detailGameId);
    if (detailGameId) next.detailGameId = detailGameId;
    if (detailGameId && raw && raw.detailTab === "quarters") next.detailTab = "quarters";
    return next;
}

function sourceStateResult(base, storage, summary, title, instructions, pinnedText) {
    var nodes = headerNodes(dayTitle(localDay(base.now, base.offset), base.now, base.offset), summary);
    nodes.push({ rect: [CARD_X, BOARD_CARD_TOP, CARD_WIDTH, 141], r: 14, fill: "$track" });
    drawBasketball(nodes, 39, 92, 14);
    nodes.push(textNode(title, 23, 130, 18, "$text", { weight: 800, max_width: 337 }));
    for (var i = 0; i < instructions.length; i += 1) {
        nodes.push(textNode(instructions[i], 23, 155 + i * 21, 12, "$muted", { max_width: 337 }));
    }
    var nowSeconds = Math.floor(base.now / 1000);
    return {
        status: {
            state: "offline", label: "NBA 比分", summary: summary, observed_at: nowSeconds
        },
        canvas: { height: 214, nodes: nodes },
        pinned: { text: pinnedText, icon: "cup" },
        storage: storage,
        next_refresh_at: nowSeconds + 60
    };
}

function unconfiguredResult(base, storage) {
    return sourceStateResult(base, storage, "等待填写并授权 HTTPS 比分数据源", "连接 NBA 比分数据源",
        ["前往 设置 → 插件 → 已安装 → NBA 比分牌", "填写你有权使用的 HTTPS 比分 JSON 地址并授权"], "NBA 待配置");
}

function offlineResult(base, storage) {
    return sourceStateResult(base, storage, "比分数据源暂不可用", "未能获取 NBA 比分",
        ["请检查网络和已授权的数据源地址", "稍后自动重试，也可以点击「刷新」"], "NBA 数据离线");
}

function fallbackResult(input) {
    var now = finite(input && input.now, 0);
    if (!now) now = Date.now();
    var offset = 480;
    try {
        var supplied = input && input.tz && Number(input.tz.offset_minutes);
        if (isFinite(supplied)) offset = supplied;
        else offset = -new Date(now).getTimezoneOffset();
    } catch (error) {
        offset = 480;
    }
    var storage = { cache: null };
    try {
        storage = normalizeStorage(input && input.storage);
    } catch (error) {
        storage = { cache: null };
    }
    return sourceStateResult({ now: now, offset: offset }, storage, "页面显示遇到问题，稍后重试",
        "比分牌暂时无法绘制", ["点击右上角「刷新」再试一次"], "NBA 出错");
}

function incompletePinResult(base, storage, day, nowSeconds) {
    var summary = "已常驻场次数据不足，暂撤下实时比分";
    var nodes = headerNodes(dayTitle(day, base.now, base.offset), "数据不足 · 保留当前常驻");
    nodes.push({ rect: [CARD_X, BOARD_CARD_TOP, CARD_WIDTH, 141], r: 14, fill: "$track" });
    drawBasketball(nodes, 39, 92, 14);
    nodes.push(textNode("已常驻场次数据不足", 23, 128, 18, "$text", { weight: 800, max_width: 337 }));
    nodes.push(textNode("接口暂缺该场对阵信息，已保留选择并撤下实时比分", 23, 152, 11.5, "$muted", { max_width: 337 }));
    buttonNodes(nodes, "取消常驻", [23, 165, 76, 26], { action: "unpin" }, "取消常驻，恢复自动展示", false, "pin-btn-unpin", "$card");
    return {
        status: {
            state: "offline",
            label: "NBA 比分",
            summary: summary,
            observed_at: storage.cache && storage.cache.savedAt
                ? Math.floor(storage.cache.savedAt / 1000) : nowSeconds
        },
        canvas: { height: 214, nodes: nodes },
        storage: storage,
        next_refresh_at: nowSeconds + 60
    };
}

function hasIncompleteId(list, key) {
    if (!key || !Array.isArray(list)) return false;
    var i;
    for (i = 0; i < list.length; i += 1) {
        if (list[i] === key) return true;
    }
    return false;
}

function compute(input) {
    var now = finite(input && input.now, 0);
    if (!now) now = Date.now();
    var replay = !!(input && input._action === true);
    var offset = null;
    var suppliedOffset = input && input.tz && input.tz.offset_minutes;
    if (suppliedOffset !== undefined && suppliedOffset !== null && suppliedOffset !== "") {
        offset = Number(suppliedOffset);
    }
    if (!isFinite(offset)) {
        try {
            offset = -new Date(now).getTimezoneOffset();
        } catch (error) {
            offset = 480;
        }
    }
    if (!isFinite(offset)) offset = 480;
    var settings = (input && input.settings) || {};
    var storage = normalizeStorage(input && input.storage);
    var base = {
        now: now,
        offset: offset,
        showRecord: String(settings.show_record) !== "false",
        prefs: readTeamPreferences(settings),
        manualPin: storage.manualPin || null,
        detailGameId: storage.detailGameId || null,
        detailTab: storage.detailTab || "trend"
    };
    var sources = input && input.sources ? input.sources : {};
    var source = (input && input.source) || (sources && (sources.default || sources.board)) || null;
    var sourceStatus = source && typeof source.status === "string" ? source.status : "offline";

    if (sourceStatus === "unconfigured") {
        return unconfiguredResult(base, storage);
    }

    if (sourceStatus === "ready" && typeof source.text === "string") {
        var parsed = null;
        try {
            parsed = parseScoreboard(JSON.parse(source.text), now, offset);
        } catch (error) {
            parsed = null;
        }
        if (parsed) {
            if (storage.manualPin && hasIncompleteId(parsed.incompleteIds, storage.manualPin)) {
                // 保留旧缓存内容但标记为离线/不可即时展示，防止随后无 source 的 unpin 回放把旧比分重新标成直播并上岛。
                var staleCache = null;
                if (storage.cache) {
                    staleCache = {
                        savedAt: storage.cache.savedAt,
                        day: storage.cache.day || "",
                        events: storage.cache.events,
                        offline: true
                    };
                }
                var keepStorage = { cache: staleCache, manualPin: storage.manualPin };
                if (storage.detailGameId) keepStorage.detailGameId = storage.detailGameId;
                if (storage.detailTab) keepStorage.detailTab = storage.detailTab;
                return incompletePinResult(base, keepStorage, parsed.day, Math.floor(now / 1000));
            }
            carryLastValidScores(parsed.events, storage.cache);
            var cache = { savedAt: now, day: parsed.day, events: parsed.events };
            var context = {
                now: now,
                offset: offset,
                showRecord: base.showRecord,
                prefs: base.prefs,
                manualPin: storage.manualPin || null,
                detailGameId: storage.detailGameId || null,
                detailTab: base.detailTab,
                day: parsed.day,
                cached: false,
                savedAt: now,
                replayed: false
            };
            var freshStorage = { cache: cache };
            if (storage.manualPin) freshStorage.manualPin = storage.manualPin;
            if (storage.detailGameId) freshStorage.detailGameId = storage.detailGameId;
            if (storage.detailTab) freshStorage.detailTab = storage.detailTab;
            return boardResult(parsed.events, context, freshStorage);
        }
    }

    var oldCache = storage.cache;
    // 排除明显晚于本机时间的异常缓存记录（允许最多 1 分钟时钟偏差）。
    if (oldCache && now - oldCache.savedAt >= -60 * 1000 && now - oldCache.savedAt <= MAX_CACHE_MS) {
        // 如果之前已经进入离线缓存，或缓存距离现在已超过 5 分钟，
        // 即使是在 action() 回放（如点击详情/常驻/切标签）里也必须保持离线缓存标记，
        // 不能把旧的直播比分重新标成“直播中”。
        // 区分两种回放：
        // - action 未附 source：纯本地回放，缓存 5 分钟内仍可按原状态展示；
        // - 宿主附带了 source，但明确离线或解析失败：保留旧缓存与原观测时间，但不再即时展示、不上岛。
        var sourceProvided = !!source;
        var cacheIsOffline = !replay || sourceProvided || oldCache.offline === true ||
            (now - oldCache.savedAt > 5 * 60 * 1000);
        var nextCache = {
            savedAt: oldCache.savedAt,
            day: oldCache.day || localDay(oldCache.savedAt, offset),
            events: oldCache.events
        };
        if (cacheIsOffline) nextCache.offline = true;
        var cachedContext = {
            now: now,
            offset: offset,
            showRecord: base.showRecord,
            prefs: base.prefs,
            manualPin: storage.manualPin || null,
            detailGameId: storage.detailGameId || null,
            detailTab: base.detailTab,
            day: nextCache.day,
            cached: cacheIsOffline,
            savedAt: oldCache.savedAt,
            replayed: replay && !cacheIsOffline
        };
        var replayStorage = { cache: nextCache };
        if (storage.manualPin) replayStorage.manualPin = storage.manualPin;
        if (storage.detailGameId) replayStorage.detailGameId = storage.detailGameId;
        if (storage.detailTab) replayStorage.detailTab = storage.detailTab;
        return boardResult(oldCache.events, cachedContext, replayStorage);
    }
    return offlineResult(base, storage);
}

function refresh(input) {
    try {
        return compute(input);
    } catch (error) {
        return fallbackResult(input);
    }
}

function action(input) {
    try {
        var source = input && typeof input === "object" ? input : {};
        var storage = normalizeStorage(source.storage);
        var id = source.action && typeof source.action.id === "string" ? source.action.id : "";
        if (id === "unpin") {
            delete storage.manualPin;
        } else if (id === "detail-tab-trend") {
            delete storage.detailTab;
        } else if (id === "detail-tab-quarters") {
            if (storage.detailGameId) storage.detailTab = "quarters";
        } else if (id === "detail-back") {
            delete storage.detailGameId;
            delete storage.detailTab;
        } else if (id.indexOf("pin-") === 0) {
            var key = normalizePinKey(id.slice(4));
            if (key) storage.manualPin = key;
        } else if (id.indexOf("detail-") === 0) {
            var detailKey = normalizePinKey(id.slice(7));
            if (detailKey) {
                storage.detailGameId = detailKey;
                delete storage.detailTab;
            }
        }
        var nextInput = {};
        var name;
        for (name in source) {
            if (hasOwn(source, name)) nextInput[name] = source[name];
        }
        nextInput.storage = storage;
        nextInput._action = true;
        return compute(nextInput);
    } catch (error) {
        return fallbackResult(input);
    }
}
