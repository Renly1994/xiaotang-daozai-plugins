// 足球比分牌 · 岛仔插件（api 1 / runtime js / owner status）
// 数据：ESPN 公开足球记分板 + 打包在本插件里的 2026-27 赛季赛程。
// 关注球队在比分牌详情页的「选球队」里点选，支持全部 112 支球队与队徽。

const ACCENT = "#35D07F";
const SELECTED_FILL = "#D6F5E3";
const SELECTED_INK = "#07301E";
const PRE_COLOR = "#63A9FF";
const DANGER = "#FF7A7A";
const MINUTE = 60;
const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
const CACHE_TTL_MS = 20 * 60 * 1000;
const LIVE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
// 一支球队的比赛开球后，赛程快照里没有对应实时数据时，按这个窗口判断「可能正在进行」。
const LIVE_WINDOW_MS = 120 * 60 * 1000;
const FOLLOW_LIMIT = 6;
// 主卡下面最多同屏展示这么多场直播；关注几支就看几场，不再固定砍到 3 场。
const LIVE_CHUNK_LIMIT = FOLLOW_LIMIT;
const PRE_TODAY_LIMIT = FOLLOW_LIMIT;
// 选球队页点满 6 支后，再点未关注的球队会给一句提示；提示只在这段时间内显示。
const PICKER_HINT_MS = 120 * 1000;

// 中文名 -> ESPN 英文队名关键字。英文名可直接填，不必查表。
const ALIASES = {
    "曼城": ["manchester city", "man city"],
    "曼联": ["manchester united", "man united"],
    "利物浦": ["liverpool"],
    "阿森纳": ["arsenal"],
    "切尔西": ["chelsea"],
    "热刺": ["tottenham", "spurs"],
    "纽卡": ["newcastle"],
    "纽卡斯尔": ["newcastle"],
    "维拉": ["aston villa"],
    "布莱顿": ["brighton"],
    "西汉姆": ["west ham"],
    "水晶宫": ["crystal palace"],
    "埃弗顿": ["everton"],
    "富勒姆": ["fulham"],
    "狼队": ["wolves", "wolverhampton"],
    "伯恩茅斯": ["bournemouth"],
    "布伦特福德": ["brentford"],
    "诺丁汉森林": ["nottingham forest"],
    "利兹联": ["leeds"],
    "伯恩利": ["burnley"],
    "桑德兰": ["sunderland"],
    "皇马": ["real madrid"],
    "巴萨": ["barcelona"],
    "马竞": ["atletico madrid", "atletico"],
    "塞维利亚": ["sevilla"],
    "皇家社会": ["real sociedad"],
    "毕尔巴鄂": ["athletic bilbao", "athletic club"],
    "瓦伦西亚": ["valencia"],
    "比利亚雷亚尔": ["villarreal"],
    "贝蒂斯": ["real betis", "betis"],
    "尤文": ["juventus", "juve"],
    "国米": ["inter milan", "internazionale"],
    "国际米兰": ["inter milan", "internazionale"],
    "米兰": ["ac milan", "milan"],
    "那不勒斯": ["napoli"],
    "罗马": ["as roma", "roma"],
    "拉齐奥": ["lazio"],
    "亚特兰大": ["atalanta"],
    "佛罗伦萨": ["fiorentina"],
    "拜仁": ["bayern munich", "bayern"],
    "多特": ["borussia dortmund", "dortmund"],
    "勒沃库森": ["bayer leverkusen", "leverkusen"],
    "莱比锡": ["rb leipzig", "leipzig"],
    "法兰克福": ["eintracht frankfurt", "frankfurt"],
    "斯图加特": ["stuttgart"],
    "门兴": ["monchengladbach", "gladbach"],
    "不莱梅": ["werder bremen", "bremen"],
    "巴黎": ["paris saint germain", "psg"],
    "巴黎圣日耳曼": ["paris saint germain", "psg"],
    "马赛": ["marseille"],
    "里昂": ["lyon"],
    "摩纳哥": ["monaco"],
    "里尔": ["lille"],
    "本菲卡": ["benfica"],
    "波尔图": ["porto"],
    "葡萄牙体育": ["sporting cp", "sporting lisbon"],
    "阿贾克斯": ["ajax"],
    "埃因霍温": ["psv"],
    "费耶诺德": ["feyenoord"],
    "凯尔特人": ["celtic"],
    "流浪者": ["rangers"],
    "加拉塔萨雷": ["galatasaray"],
    "费内巴切": ["fenerbahce"],
    "贝西克塔斯": ["besiktas"],
    "上海海港": ["shanghai port"],
    "上海申花": ["shanghai shenhua"],
    "北京国安": ["beijing guoan"],
    "山东泰山": ["shandong taishan"],
    "成都蓉城": ["chengdu rongcheng"],
    "武汉三镇": ["wuhan three towns"],
    "天津津门虎": ["tianjin jinmen tiger"],
    "浙江队": ["zhejiang"],
    "青岛西海岸": ["qingdao west coast"],
    "青岛海牛": ["qingdao hainiu"],
    "长春亚泰": ["changchun yatai"],
    "深圳新鹏城": ["shenzhen peng city"],
    "梅州客家": ["meizhou hakka"],
    "南通支云": ["nantong zhiyun"],
    "国足": ["china", "china pr"],
    "中国队": ["china", "china pr"],
    "中国": ["china", "china pr"],
    "日本": ["japan"],
    "韩国": ["korea"],
    "阿根廷": ["argentina"],
    "巴西": ["brazil"],
    "法国": ["france"],
    "英格兰": ["england"],
    "西班牙": ["spain"],
    "德国": ["germany"],
    "意大利": ["italy"],
    "葡萄牙": ["portugal"],
    "荷兰": ["netherlands"],
    "比利时": ["belgium"],
    "克罗地亚": ["croatia"],
    "乌拉圭": ["uruguay"],
    "墨西哥": ["mexico"],
    "美国": ["usa", "united states"],
    "摩洛哥": ["morocco"],
    "瑞士": ["switzerland"],
    "丹麦": ["denmark"],
    "波兰": ["poland"],
    "塞尔维亚": ["serbia"],
    "土耳其": ["turkiye", "turkey"],
    "澳大利亚": ["australia"]
};

// 112 支球队（英超/西甲/意甲/德甲/法甲/中超），沙特联已移除。
const TEAM_CN = {
    "349": "伯恩茅斯", "359": "阿森纳", "362": "阿斯顿维拉", "337": "布伦特福德", "331": "布莱顿", "363": "切尔西", "388": "考文垂", "384": "水晶宫", "368": "埃弗顿", "370": "富勒姆", "306": "赫尔城", "373": "伊普斯维奇", "357": "利兹联", "364": "利物浦", "382": "曼城", "360": "曼联", "361": "纽卡斯尔", "393": "诺丁汉森林", "366": "桑德兰", "367": "热刺",
    "96": "阿拉维斯", "93": "毕尔巴鄂竞技", "1068": "马德里竞技", "83": "巴塞罗那", "85": "塞尔塔", "90": "拉科鲁尼亚", "3751": "埃尔切", "88": "西班牙人", "2922": "赫塔菲", "1538": "莱万特", "99": "马拉加", "97": "奥萨苏纳", "87": "桑坦德竞技", "101": "巴列卡诺", "244": "皇家贝蒂斯", "86": "皇家马德里", "89": "皇家社会", "243": "塞维利亚", "94": "瓦伦西亚", "102": "比利亚雷亚尔",
    "103": "AC米兰", "104": "罗马", "105": "亚特兰大", "107": "博洛尼亚", "2925": "卡利亚里", "2572": "科莫", "109": "佛罗伦萨", "4057": "弗洛西诺内", "3263": "热那亚", "110": "国际米兰", "111": "尤文图斯", "112": "拉齐奥", "113": "莱切", "4007": "蒙扎", "114": "那不勒斯", "115": "帕尔马", "3997": "萨索洛", "239": "都灵", "118": "乌迪内斯", "17530": "威尼斯",
    "598": "柏林联合", "131": "勒沃库森", "132": "拜仁慕尼黑", "124": "多特蒙德", "268": "门兴格拉德巴赫", "125": "法兰克福", "3841": "奥格斯堡", "122": "科隆", "127": "汉堡", "2950": "美因茨", "11420": "莱比锡", "126": "弗赖堡", "3307": "帕德博恩", "10388": "埃尔弗斯贝格", "133": "沙尔克04", "7911": "霍芬海姆", "134": "斯图加特", "137": "不莱梅",
    "172": "欧塞尔", "174": "摩纳哥", "7868": "昂热", "6997": "布雷斯特", "3236": "勒阿弗尔", "2697": "勒芒", "175": "朗斯", "166": "里尔", "273": "洛里昂", "167": "里昂", "176": "马赛", "2502": "尼斯", "6851": "巴黎FC", "160": "巴黎圣日耳曼", "169": "雷恩", "180": "斯特拉斯堡", "179": "图卢兹", "170": "特鲁瓦",
    "2052": "北京国安", "21355": "成都蓉城", "131704": "重庆铜梁龙", "22537": "大连英博", "8240": "河南队", "131705": "辽宁铁人", "21910": "青岛海牛", "22198": "青岛西海岸", "7521": "山东泰山", "15515": "上海海港", "977": "上海申花", "22199": "深圳新鹏城", "8239": "天津津门虎", "21506": "武汉三镇", "22536": "云南玉昆", "18203": "浙江队"
};
// 选球队页展示正式全名；状态页仍用上面的常用简称，避免比分卡过挤。
const TEAM_FULL = Object.assign({}, TEAM_CN, {
    "349": "伯恩茅斯", "331": "布莱顿", "388": "考文垂城",
    "373": "伊普斯维奇城", "382": "曼彻斯特城", "360": "曼彻斯特联",
    "361": "纽卡斯尔联", "367": "托特纳姆热刺",
    "127": "汉堡SV", "2950": "美因茨05", "11420": "RB莱比锡",
    "137": "云达不莱梅", "3307": "帕德博恩07", "7911": "TSG霍芬海姆",
    "8240": "河南", "18203": "浙江"
});
// 首页比分卡对这批球队也使用正式中文名，其余球队继续用简称保持紧凑。
const FULL_NAME_IDS = new Set([
    "362", "361", "393", "86", "1068", "89", "83", "244", "90", "102",
    "110", "103", "111", "124", "132", "11420", "131", "137", "160", "180",
    "2052", "21355", "131704", "22198", "7521", "15515", "977", "22199", "8239", "21506"
]);
const CUP_TEAMS = {
    "100": "努曼西亚",
    "119": "维罗纳",
    "121": "波鸿",
    "129": "柏林赫塔",
    "130": "凯泽斯劳滕",
    "139": "阿贾克斯",
    "142": "费耶诺德",
    "147": "奈梅亨",
    "148": "埃因霍温",
    "152": "特温特",
    "256": "凯尔特人",
    "262": "哈茨",
    "387": "布拉德福德城",
    "432": "加拉塔萨雷",
    "433": "布拉格斯巴达",
    "435": "奥林匹亚科斯",
    "436": "费内巴切",
    "437": "波尔图",
    "441": "安德莱赫特",
    "443": "帕纳辛奈科斯",
    "490": "索菲亚列夫斯基",
    "493": "顿涅茨克矿工",
    "494": "布拉格斯拉维亚",
    "510": "维京",
    "521": "布拉迪斯拉发",
    "570": "布鲁日",
    "597": "萨格勒布迪纳摩",
    "617": "奥莫尼亚",
    "622": "费伦茨瓦罗斯",
    "887": "AEK雅典",
    "987": "利勒斯特罗姆",
    "1895": "贝西克塔斯",
    "2250": "葡萄牙体育",
    "2790": "萨尔茨堡红牛",
    "2923": "巴勒莫",
    "2980": "博德闪耀",
    "3746": "格拉茨风暴",
    "3812": "达姆施塔特",
    "3891": "弗利特伍德",
    "4050": "克雷莫内塞",
    "4411": "林茨",
    "5401": "哈恩",
    "5419": "卡塔赫纳",
    "5464": "波图加莱特",
    "5807": "圣吉罗斯联合",
    "6856": "塞斯陶",
    "7017": "德累斯顿迪纳摩",
    "7884": "荷尔斯泰因基尔",
    "8089": "克拉约瓦大学",
    "9449": "安特克拉",
    "11505": "雅盖隆",
    "11706": "比尔森胜利",
    "12587": "阿莫雷别塔",
    "13083": "贝尔谢巴工人",
    "17570": "托雷拉韦加",
    "17856": "林肯红魔",
    "19246": "里加",
    "20024": "亚美尼亚阿拉拉特",
    "20025": "伊比利亚1999",
    "20028": "考纳斯绿林",
    "20301": "米亚尔比",
    "20703": "埃斯卡尔德斯国际",
    "20710": "巴尼亚卢卡战士",
    "20821": "科里亚",
    "21290": "欧罗巴",
    "21615": "托雷嫩塞",
    "21717": "帕索竞技",
    "21922": "萨巴赫",
    "22080": "阿罗萨",
    "22430": "埃斯特雷马杜拉",
    "22439": "阿维拉",
    "131470": "雷乌斯"
};

const MISSING_CREST = "crests/_missing.png";
// 包里实际带了的队徽（crests/ 目录里存在的 id）。不在名单里的一律走占位图，
// 保证画布不会引用包里不存在的图片（缺图会让整页校验失败、整页不渲染）。
const CREST_FILES = new Set(["101", "102", "103", "10388", "104", "105", "1068", "107", "109", "110", "111", "112", "113", "114", "11420", "115", "118", "122", "124", "125", "126", "127", "131", "131704", "131705", "132", "133", "134", "137", "142", "148", "1538", "15515", "160", "166", "167", "169", "170", "172", "174", "175", "17530", "176", "179", "180", "18203", "2052", "21355", "21506", "21910", "21922", "22198", "22199", "2250", "22536", "22537", "239", "243", "244", "2502", "2572", "268", "2697", "273", "2922", "2925", "2950", "2980", "306", "3236", "3263", "3307", "331", "337", "349", "357", "359", "360", "361", "362", "363", "364", "366", "367", "368", "370", "373", "3751", "382", "384", "3841", "388", "393", "3997", "4007", "4057", "432", "436", "437", "4411", "493", "494", "510", "521", "570", "598", "6851", "6997", "7521", "7868", "7911", "8239", "8240", "83", "85", "86", "87", "88", "887", "89", "90", "93", "94", "96", "97", "977", "99"]);
function crestAsset(id) {
    const key = id == null ? "" : String(id);
    return CREST_FILES.has(key) ? `crests/${key}.png` : "";
}

const TEAM_LEAGUE = {"349":"epl","359":"epl","362":"epl","337":"epl","331":"epl","363":"epl","388":"epl","384":"epl","368":"epl","370":"epl","306":"epl","373":"epl","357":"epl","364":"epl","382":"epl","360":"epl","361":"epl","393":"epl","366":"epl","367":"epl","96":"laliga","93":"laliga","1068":"laliga","83":"laliga","85":"laliga","90":"laliga","3751":"laliga","88":"laliga","2922":"laliga","1538":"laliga","99":"laliga","97":"laliga","87":"laliga","101":"laliga","244":"laliga","86":"laliga","89":"laliga","243":"laliga","94":"laliga","102":"laliga","103":"seriea","104":"seriea","105":"seriea","107":"seriea","2925":"seriea","2572":"seriea","109":"seriea","4057":"seriea","3263":"seriea","110":"seriea","111":"seriea","112":"seriea","113":"seriea","4007":"seriea","114":"seriea","115":"seriea","3997":"seriea","239":"seriea","118":"seriea","17530":"seriea","598":"bundesliga","131":"bundesliga","132":"bundesliga","124":"bundesliga","268":"bundesliga","125":"bundesliga","3841":"bundesliga","122":"bundesliga","127":"bundesliga","2950":"bundesliga","11420":"bundesliga","126":"bundesliga","3307":"bundesliga","10388":"bundesliga","133":"bundesliga","7911":"bundesliga","134":"bundesliga","137":"bundesliga","172":"ligue1","174":"ligue1","7868":"ligue1","6997":"ligue1","3236":"ligue1","2697":"ligue1","175":"ligue1","166":"ligue1","273":"ligue1","167":"ligue1","176":"ligue1","2502":"ligue1","6851":"ligue1","160":"ligue1","169":"ligue1","180":"ligue1","179":"ligue1","170":"ligue1","2052":"csl","21355":"csl","131704":"csl","22537":"csl","8240":"csl","131705":"csl","21910":"csl","22198":"csl","7521":"csl","15515":"csl","977":"csl","22199":"csl","8239":"csl","21506":"csl","22536":"csl","18203":"csl"};
const LEAGUE_TEAMS = {
    "epl": ["349", "359", "362", "337", "331", "363", "388", "384", "368", "370", "306", "373", "357", "364", "382", "360", "361", "393", "366", "367"],
    "laliga": ["96", "93", "1068", "83", "85", "90", "3751", "88", "2922", "1538", "99", "97", "87", "101", "244", "86", "89", "243", "94", "102"],
    "seriea": ["103", "104", "105", "107", "2925", "2572", "109", "4057", "3263", "110", "111", "112", "113", "4007", "114", "115", "3997", "239", "118", "17530"],
    "bundesliga": ["598", "131", "132", "124", "268", "125", "3841", "122", "127", "2950", "11420", "126", "3307", "10388", "133", "7911", "134", "137"],
    "ligue1": ["172", "174", "7868", "6997", "3236", "2697", "175", "166", "273", "167", "176", "2502", "6851", "160", "169", "180", "179", "170"],
    "csl": ["2052", "21355", "131704", "22537", "8240", "131705", "21910", "22198", "7521", "15515", "977", "22199", "8239", "21506", "22536", "18203"]
};
const LEAGUE_LABEL = { epl: "英超", laliga: "西甲", seriea: "意甲", bundesliga: "德甲", ligue1: "法甲", csl: "中超" };
const PICKER_LEAGUES = ["epl", "laliga", "seriea", "bundesliga", "ligue1", "csl"];

// 球员名单按队分块压成一个字符串常量（和 FIXTURE_DATA 同样的思路）：
// 放进包内 data 文件会让宿主每次刷新都解析一遍 97 KiB JSON，实测多花 10 ms，直接顶穿 30 ms 预算；
// 字符串常量只在打开球队页时按需要的队解析，平时刷新不产生开销。
const POS_ORDER = ["G", "D", "M", "F"];
const POS_LABEL = { G: "门将", D: "后卫", M: "中场", F: "前锋" };

const LEAGUE_RULES = [
    ["uefa-champions-league", "欧冠"],
    ["uefa-europa-conference", "欧协联"],
    ["uefa-europa-league", "欧联"],
    ["uefa-nations", "欧国联"],
    ["uefa-euro", "欧洲杯"],
    ["fifa-world-cup", "世界杯"],
    ["fifa-club", "世俱杯"],
    ["english-premier-league", "英超"],
    ["english-fa-cup", "足总杯"],
    ["english-league-cup", "联赛杯"],
    ["english-championship", "英冠"],
    ["spanish-la-liga", "西甲"],
    ["spanish-copa", "国王杯"],
    ["italian-serie-a", "意甲"],
    ["italian-coppa", "意大利杯"],
    ["german-bundesliga", "德甲"],
    ["german-dfb", "德国杯"],
    ["french-ligue-1", "法甲"],
    ["french-coupe", "法国杯"],
    ["chinese-super-league", "中超"],
    ["afc-champions", "亚冠"],
    ["american-major-league-soccer", "美职联"],
    ["liga-mx", "墨超"],
    ["brazilian-serie-a", "巴甲"],
    ["argentine", "阿甲"],
    ["japanese-j1", "J1 联赛"],
    ["k-league", "K 联赛"],
    ["australian-a-league", "澳超"],
    ["copa-libertadores", "解放者杯"],
    ["concacaf", "中北美"]
];

const STATE_LABEL = { in: "进行中", pre: "未开赛", post: "完场", cached: "比分缓存", canceled: "已取消", postponed: "已延期" };
const STATE_RANK = { in: 0, pre: 1, cached: 2, post: 3, canceled: 4, postponed: 4 };

const CN_BY_ALIAS = {};
for (const name of Object.keys(ALIASES)) {
    for (const alias of ALIASES[name]) {
        const key = norm(alias);
        if (key && !CN_BY_ALIAS[key]) CN_BY_ALIAS[key] = name;
    }
}
CN_BY_ALIAS["china"] = "中国";
CN_BY_ALIAS["china pr"] = "中国";

function cnName(team) {
    if (team && team.id) {
        if (TEAM_CN[team.id]) return TEAM_CN[team.id];
        if (CUP_TEAMS[team.id]) return CUP_TEAMS[team.id];
    }
    const hay = norm([team.name, team.short].join(" "));
    let best = "";
    let bestLength = 0;
    for (const key of Object.keys(CN_BY_ALIAS)) {
        if (key.length > bestLength && hay.includes(key)) {
            best = CN_BY_ALIAS[key];
            bestLength = key.length;
        }
    }
    return best;
}

function clean(value) {
    return String(value == null ? "" : value).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
}

function deaccent(text) {
    try {
        return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch (error) {
        return text;
    }
}

function norm(value) {
    return deaccent(clean(value).toLowerCase())
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function isCJK(value) {
    return /[\u4e00-\u9fff]/.test(value);
}

function pad(value) {
    return String(value).padStart(2, "0");
}

function cut(value, max) {
    const chars = [...clean(value)];
    return chars.length <= max ? chars.join("") : chars.slice(0, max - 1).join("") + "…";
}

function dayNumber(day) {
    const ms = Date.parse(day + "T00:00:00Z");
    return Number.isFinite(ms) ? Math.floor(ms / DAY_MS) : NaN;
}

function shiftDay(day, amount) {
    return new Date((dayNumber(day) + amount) * DAY_MS).toISOString().slice(0, 10);
}

function validDay(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dayNumber(value));
}

function localParts(iso, offsetMinutes) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return { day: "", time: "" };
    const local = new Date(ms + offsetMinutes * 60000);
    return { day: local.toISOString().slice(0, 10), time: local.toISOString().slice(11, 16) };
}

function clockText(ms, offsetMinutes) {
    const local = new Date(ms + offsetMinutes * 60000);
    return pad(local.getUTCHours()) + ":" + pad(local.getUTCMinutes());
}

function dayTitle(day) {
    const date = new Date(day + "T00:00:00Z");
    return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

function dateHead(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    return diff === 0 || diff === 1 ? `${dayLabel(day, today)} · ${dayTitle(day)}` : dayTitle(day);
}

function dayLabel(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    if (diff === 0) return "今天";
    if (diff === 1) return "明天";
    if (diff === -1) return "昨天";
    return dayTitle(day);
}

function shortDay(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    if (diff === 0) return "今天";
    if (diff === 1) return "明天";
    if (diff === -1) return "昨天";
    const date = new Date(day + "T00:00:00Z");
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
}

function listRows(value) {
    if (Array.isArray(value)) return value;
    try {
        const rows = JSON.parse(String(value == null ? "" : value));
        return Array.isArray(rows) ? rows : [];
    } catch (error) {
        return [];
    }
}

function teamFromId(id) {
    const key = clean(id);
    const name = TEAM_CN[key] || CUP_TEAMS[key] || "未知球队";
    return {
        id: key,
        name,
        short: TEAM_CN[key] || CUP_TEAMS[key] || "未知",
        abbr: "",
        location: "",
        score: 0,
        pens: 0,
        crest: crestAsset(key)
    };
}

function selectedTeams(settings, storage) {
    const teams = [];
    const add = id => {
        const key = clean(id);
        if (!key || key === "0" || key === "more" || !TEAM_CN[key]) return;
        if (teams.length >= FOLLOW_LIMIT || teams.some(team => team.id === key)) return;
        teams.push({
            id: key,
            raw: TEAM_CN[key],
            cjk: true,
            label: TEAM_CN[key],
            aliases: (ALIASES[TEAM_CN[key]] || []).slice(),
            tokens: [],
            known: true,
            crest: crestAsset(key)
        });
    };
    // 球队只在岛体页面的「选球队」里选，设置页不再读取任何球队设置。
    for (const id of (storage && storage.following) || []) add(id);
    return teams;
}

function parseLegacyTeams(raw) {
    const names = String(raw == null ? "" : raw).split(/[,，、;；\n\r]+/).map(clean).filter(Boolean);
    const seen = [];
    const teams = [];
    for (const name of names) {
        const key = norm(name);
        if (!key || seen.includes(key)) continue;
        seen.push(key);
        teams.push(prepareTeam(name));
        if (teams.length >= 4) break;
    }
    return teams;
}

function prepareTeam(name) {
    const cjk = isCJK(name);
    let aliases = [];
    if (ALIASES[name]) {
        aliases = ALIASES[name].slice();
    } else if (cjk) {
        for (const key of Object.keys(ALIASES)) {
            if (name.includes(key) || key.includes(name)) aliases.push(...ALIASES[key]);
        }
    }
    return {
        id: "",
        raw: name,
        cjk,
        label: cjk ? name : "",
        aliases: [...new Set(aliases)],
        tokens: cjk ? [] : norm(name).split(" ").filter(token => token.length >= 2),
        known: !cjk || aliases.length > 0,
        crest: ""
    };
}

function teamHit(team, who) {
    if (who.id && team.id) return team.id === who.id;
    const hay = norm([team.name, team.short, team.abbr, team.location].join(" "));
    if (!hay) return false;
    for (const alias of who.aliases) {
        const key = norm(alias);
        if (key && hay.includes(key)) return true;
    }
    if (who.tokens.length && who.tokens.every(token => hay.includes(token))) return true;
    return false;
}

function scoreOf(value) {
    const number = parseInt(String(value == null ? "" : value), 10);
    return Number.isFinite(number) ? number : 0;
}

function teamOf(competitor) {
    const team = competitor.team || {};
    const id = clean(team.id);
    const cn = TEAM_CN[id] || CUP_TEAMS[id] || "";
    return {
        id,
        name: cn || clean(team.displayName) || clean(team.name) || "未知球队",
        short: cn || clean(team.shortDisplayName) || clean(team.displayName) || "未知",
        abbr: clean(team.abbreviation),
        location: clean(team.location),
        score: scoreOf(competitor.score),
        pens: scoreOf(competitor.shootoutScore),
        crest: ""
    };
}

// 未知球队（多是杯赛里的低级别对手）回退到包内实有的灰色盾牌图 crests/_missing.png。
function crestOf(team) {
    if (!team) return MISSING_CREST;
    return crestAsset(team.id) || MISSING_CREST;
}

function matchState(status) {
    const type = String(status.name || "").toUpperCase();
    if (type.includes("CANCELED")) return "canceled";
    if (type.includes("POSTPONED") || type.includes("SUSPENDED")) return "postponed";
    return status.state === "in" ? "in" : status.state === "post" ? "post" : "pre";
}

function leagueOf(event, competition) {
    const slug = String((event.season && event.season.slug) || "").toLowerCase();
    for (const [key, name] of LEAGUE_RULES) {
        if (slug.includes(key)) return name;
    }
    const note = clean(competition.altGameNote);
    const lower = note.toLowerCase();
    if (lower.includes("premier league")) return "英超";
    if (lower.includes("la liga") || lower.includes("laliga")) return "西甲";
    if (lower.includes("serie a")) return "意甲";
    if (lower.includes("bundesliga")) return "德甲";
    if (lower.includes("ligue 1")) return "法甲";
    if (lower.includes("champions league")) return "欧冠";
    if (lower.includes("europa league")) return "欧联";
    if (lower.includes("conference league")) return "欧协联";
    if (lower.includes("copa del rey")) return "国王杯";
    if (lower.includes("coppa italia")) return "意大利杯";
    if (lower.includes("dfb pokal")) return "德国杯";
    if (lower.includes("coupe de france")) return "法国杯";
    if (lower.includes("league cup") || lower.includes("carabao")) return "联赛杯";
    if (lower.includes("fa cup")) return "足总杯";
    if (lower.includes("afc champions")) return "亚冠";
    if (lower.includes("world cup")) return "世界杯";
    if (lower.includes("super league")) return "中超";
    return note ? cut(note, 14) : "国际赛事";
}

const ROUND_LEAGUES = new Set(["英超", "西甲", "意甲", "德甲", "法甲", "中超"]);

const CUP_ROUND_TEXT = {
    "league-phase": "联赛阶段",
    "group-stage": "小组赛",
    "round-of-64": "64强",
    "round-of-32": "32强",
    "round-of-16": "16强",
    "quarterfinals": "1/4决赛",
    "quarter-finals": "1/4决赛",
    "semifinals": "半决赛",
    "semi-finals": "半决赛",
    "final": "决赛",
    "playoffs": "附加赛",
    "play-off": "附加赛",
    "qualifying": "资格赛"
};
const CUP_ROUND_NUM = {
    first: "1", second: "2", third: "3", fourth: "4",
    fifth: "5", sixth: "6", seventh: "7", eighth: "8"
};

// 内置赛程里杯赛没有单独存轮次；按 ESPN 赛程日期补上阶段，避免首页只显示杯赛名。
const CUP_STAGE_BY_DATE = {
    "德国杯|20261201": "16强",
    "德国杯|20261202": "16强",
    "国王杯|20261201": "第2轮",
    "国王杯|20261202": "第2轮",
    "国王杯|20261203": "第2轮",
    "联赛杯|20261215": "1/4决赛",
    "联赛杯|20261216": "1/4决赛",
    "联赛杯|20261217": "1/4决赛",
    "欧冠|20261208": "联赛阶段",
    "欧冠|20261209": "联赛阶段",
    "欧冠|20270119": "联赛阶段",
    "欧冠|20270120": "联赛阶段",
    "欧冠|20270127": "联赛阶段",
    "欧联|20261126": "联赛阶段",
    "欧联|20261210": "联赛阶段",
    "欧联|20270121": "联赛阶段",
    "欧联|20270128": "联赛阶段",
    "欧协联|20261126": "联赛阶段",
    "欧协联|20261210": "联赛阶段",
    "欧协联|20261217": "联赛阶段",
    "意大利杯|20261201": "16强",
    "意大利杯|20261202": "16强",
    "意大利杯|20261203": "16强",
    "意大利杯|20261215": "16强",
    "意大利杯|20261216": "16强",
    "意大利杯|20270112": "16强",
    "意大利杯|20270113": "16强",
    "意大利杯|20270126": "16强"
};

function cupRoundText(event) {
    const slug = String((event && event.season && event.season.slug) || "").toLowerCase();
    if (CUP_ROUND_TEXT[slug]) return CUP_ROUND_TEXT[slug];
    const ordinal = slug.match(/^([a-z]+)-round$/);
    if (ordinal && CUP_ROUND_NUM[ordinal[1]]) return `第${CUP_ROUND_NUM[ordinal[1]]}轮`;
    return "";
}

function roundTextOf(league, event, round) {
    if (round > 0) return `第${round}轮`;
    if (!ROUND_LEAGUES.has(league)) return cupRoundText(event);
    return "";
}

function recordRound(competition) {
    const competitors = competition && Array.isArray(competition.competitors) ? competition.competitors : [];
    for (const competitor of competitors) {
        const records = Array.isArray(competitor.record) ? competitor.record : [];
        const total = records.find(row => String(row && row.type).toLowerCase() === "total") || records[0];
        const parts = clean(total && total.summary).split("-").map(value => Number(value));
        if (parts.length === 3 && parts.every(value => Number.isFinite(value))) {
            return parts[0] + parts[1] + parts[2] + 1;
        }
    }
    return 0;
}

function fixtureRound(homeId, awayId, date) {
    const iso = String(date || "");
    const dayKey = Number(iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10));
    for (const row of fixtureRows(homeId)) {
        if (Math.floor(row.k / 10000) !== dayKey) continue;
        if (row.h === homeId && row.a === awayId) return Number(row.r) || 0;
    }
    return 0;
}

function buildMatch(event, whoList, today, offset, now, whoById) {
    if (!event || !Array.isArray(event.competitions) || !event.competitions[0]) return null;
    const competition = event.competitions[0] || {};
    const status = (event.status && event.status.type) || (competition.status && competition.status.type) || {};
    const competitors = Array.isArray(competition.competitors) ? competition.competitors : [];
    const homeCompetitor = competitors.find(item => item && item.homeAway === "home") || competitors[0];
    const awayCompetitor = competitors.find(item => item && item.homeAway === "away") || competitors[1];
    if (!homeCompetitor || !awayCompetitor) return null;

    const home = teamOf(homeCompetitor);
    const away = teamOf(awayCompetitor);
    home.crest = crestOf(home);
    away.crest = crestOf(away);
    const homeWho = (whoById && whoById.get(String(home.id))) || whoList.find(who => teamHit(home, who));
    const awayWho = (whoById && whoById.get(String(away.id))) || whoList.find(who => teamHit(away, who));
    if (!homeWho && !awayWho) return null;

    const state = matchState(status);
    const kickoff = Date.parse(event.date);
    const local = localParts(event.date, offset);
    // 进行中的比赛不按开球日筛选：跨午夜的比赛仍要保留。
    // 未开赛的比赛允许落在未来一周内，方便直接计算「下一场」；完场仍只看今天/明天。
    if (state === "pre") {
        if (local.day < today || local.day > shiftDay(today, 7)) return null;
    } else if (state !== "in") {
        // 完场放宽到昨天：跨午夜的比赛结束后，主卡还要继续显示 12 小时。
        if (local.day !== today && local.day !== shiftDay(today, 1) &&
            !(state === "post" && local.day === shiftDay(today, -1))) return null;
    }
    if (state === "in" && Number.isFinite(kickoff) && now && now - kickoff > LIVE_MAX_AGE_MS) return null;
    const detail = clean(status.detail) || clean(status.shortDetail);
    const league = leagueOf(event, competition);
    const round = state === "pre" && ROUND_LEAGUES.has(league)
        ? (fixtureRound(home.id, away.id, event.date) || recordRound(competition))
        : 0;
    const roundText = roundTextOf(league, event, round);
    // 进球流水：只取有进球的事件，用英文名 + 分钟，主卡直播时滚动显示。
    let goals = [];
    const detailList = (competition && competition.details) || [];
    if (detailList.length) {
        const scored = [];
        for (const item of detailList) {
            if (!item || !item.scoringPlay || item.shootout) continue;
            const who = item.athletesInvolved && item.athletesInvolved[0];
            const name = clean(who && (who.shortName || who.displayName));
            const time = clean(item.clock && item.clock.displayValue);
            if (!name) continue;
            scored.push(time ? `${name} ${time}` : name);
        }
        if (scored.length > 10) scored.splice(0, scored.length - 10);
        goals = scored;
    }
    return {
        id: String(event.id || competition.id || `${local.day}-${home.abbr}-${away.abbr}`),
        day: local.day,
        time: local.time,
        kickoff: Number.isFinite(kickoff) ? kickoff : 0,
        state,
        detail: detail.replace(/′/g, "'").replace(/'/g, "′"),
        clock: Number((event.status && event.status.clock) || (competition.status && competition.status.clock)) || 0,
        league,
        round,
        roundText,
        goals,
        venue: clean(competition.venue && competition.venue.fullName),
        home,
        away,
        homeWho,
        awayWho,
        labelHome: homeWho ? (homeWho.label || cnName(home) || home.short) : (cnName(home) || home.short),
        labelAway: awayWho ? (awayWho.label || cnName(away) || away.short) : (cnName(away) || away.short)
    };
}

// 主记分板 17 场覆盖英超/西甲/意甲/德甲（欧冠比赛日会被欧冠占满），中超、法甲各走一路独立分片；
// 只解析关注球队所在的直播事件，避免整块 JSON 解析。
const BOARD_KEYS = ["board", "chn", "fra"];
// chn 只装中超 16 队、fra 只装法甲 18 队。关注球队里没有这两个联赛的球队时，这两路响应不必解析：
// 省掉一次几十 KB 的字符串扫描，给单次刷新的 30 ms 计算预算留余量。
const SOURCE_LEAGUE = { chn: "csl", fra: "ligue1" };

function neededSourceKeys(teams) {
    const keys = ["board"];
    const ids = new Set((teams || []).map(team => String(team.id)));
    for (const key of BOARD_KEYS) {
        const league = SOURCE_LEAGUE[key];
        if (!league) continue;
        for (const id of LEAGUE_TEAMS[league] || []) {
            if (ids.has(String(id))) {
                keys.push(key);
                break;
            }
        }
    }
    return keys;
}

function cacheAgeText(at, now) {
    const minutes = Math.max(1, Math.floor((now - at) / 60000));
    if (minutes < 60) return `${minutes} 分钟前`;
    return `${Math.floor(minutes / 60)} 小时前`;
}

function parseSources(sources, whoList, today, offset, now, storage, wantPreToday, wantKeys) {
    const bag = sources && typeof sources === "object" ? sources : {};
    const cacheBag = storage && storage.sourceCache && typeof storage.sourceCache === "object" ? storage.sourceCache : {};
    const byId = new Map();
    const whoById = new Map(whoList.map(who => [String(who.id), who]));
    const sourceCache = {};
    const sourceStates = {};
    let validCount = 0;
    let cachedCount = 0;
    let invalidCount = 0;
    let unconfigured = false;
    let cacheAt = 0;
    let events = 0;
    const preToday = [];

    const add = (match, fromCache) => {
        const old = byId.get(match.id);
        if (!old) {
            byId.set(match.id, match);
            return;
        }
        // 有效实时数据永远优先于缓存；两路都有效时，进行中的状态优先。
        if (!fromCache && (old.cached || (old.state !== "in" && match.state === "in"))) {
            byId.set(match.id, match);
        }
    };

    const wanted = wantKeys && typeof wantKeys.indexOf === "function" ? wantKeys : BOARD_KEYS;

    for (const key of BOARD_KEYS) {
        // 关注球队不涉及这个联赛，分片整块跳过；既不算有效也不算故障，不覆盖上一份缓存。
        if (wanted.indexOf(key) < 0) {
            sourceStates[key] = { status: "skipped", at: 0 };
            continue;
        }
        const source = bag[key];
        const status = source && typeof source.status === "string" ? source.status : "unconfigured";
        if (status === "unconfigured") unconfigured = true;
        let valid = false;
        let list = [];
        let preList = [];

        if (status === "ready") {
            let data = null;
            try {
                // 当天没开赛的比赛要进首页列表，所以每次都顺手收集，不再只在提醒前才收集。
                data = pickEvents(source.text || "", whoList, true, today, now);
            } catch (error) {
                data = null;
            }
            if (data && typeof data === "object" && Array.isArray(data.events)) {
                valid = true;
                list = data.events;
                preList = Array.isArray(data.preToday) ? data.preToday : [];
            } else {
                invalidCount += 1;
                sourceStates[key] = { status: "invalid", at: 0 };
            }
        } else {
            sourceStates[key] = { status, at: 0 };
        }

        if (valid) {
            validCount += 1;
            events += list.length;
            const matches = [];
            for (const event of list) {
                const match = buildMatch(event, whoList, today, offset, now, whoById);
                if (!match) continue;
                match.sourceKey = key;
                matches.push(match);
                add(match, false);
            }
            for (const event of preList) {
                if (preToday.length >= PRE_TODAY_LIMIT) break;
                const match = preMatchStub(event, whoList, offset, today);
                if (!match) continue;
                preToday.push(match);
            }
            // 有效但为空也是有效快照，要把旧缓存清掉，不能当成接口故障。
            sourceCache[key] = { at: now, matches: matches.slice(0, 20) };
            sourceStates[key] = { status: "ready", at: now, events: list.length };
            continue;
        }

        const previous = cacheBag[key];
        const at = previous && Number(previous.at) || 0;
        const rows = previous && Array.isArray(previous.matches) ? previous.matches : [];
        const relevant = rows.filter(item =>
            item && item.home && item.away &&
            whoList.some(who => teamHit(item.home, who) || teamHit(item.away, who))
        );
        if (status !== "unconfigured" && at > 0 && relevant.length && now - at <= CACHE_TTL_MS) {
            cachedCount += 1;
            cacheAt = cacheAt ? Math.min(cacheAt, at) : at;
            sourceCache[key] = previous;
            sourceStates[key] = { status: "cached", at, events: relevant.length };
            const age = cacheAgeText(at, now);
            for (const item of relevant) {
                const match = Object.assign({}, item, {
                    sourceKey: key,
                    cached: true,
                    cacheAt: at,
                    cacheAge: age
                });
                if (match.state === "in") {
                    match.state = "cached";
                    match.detail = `缓存 · ${age}`;
                }
                add(match, true);
            }
        }
    }

    return {
        ready: validCount > 0 || cachedCount > 0,
        parsed: invalidCount === 0,
        status: validCount ? "ready" : cachedCount ? "cached" : invalidCount ? "invalid" : unconfigured ? "unconfigured" : "offline",
        matches: [...byId.values()],
        preToday,
        events,
        sourceCache,
        sourceStates,
        cached: cachedCount > 0,
        cacheAt
    };
}

// ESPN 当天返回、包内赛程没有的未开赛比赛：只给「比赛提醒」用，所以只取时间与队名，不算队徽和轮次。
function preMatchStub(event, whoList, offset, today) {
    const comp = event.competitions && event.competitions[0];
    const rows = comp && Array.isArray(comp.competitors) ? comp.competitors : [];
    if (rows.length < 2) return null;
    const kickoff = Date.parse(event.date);
    if (!Number.isFinite(kickoff)) return null;
    const local = localParts(event.date, offset);
    if (local.day !== today) return null;
    const homeRow = rows.find(item => item && item.homeAway === "home") || rows[0];
    const awayRow = rows.find(item => item && item.homeAway === "away") || rows[1];
    const teamOf = row => {
        const team = (row && row.team) || {};
        const id = team.id == null ? "" : String(team.id);
        return { id, name: team.displayName || team.name || id, short: team.shortDisplayName || team.abbreviation || id };
    };
    const home = teamOf(homeRow);
    const away = teamOf(awayRow);
    const homeWho = whoList.find(who => who.id && who.id === home.id);
    const awayWho = whoList.find(who => who.id && who.id === away.id);
    if (!homeWho && !awayWho) return null;
    return {
        id: String(event.id || `${local.day}-${home.id}-${away.id}`),
        day: local.day,
        time: local.time,
        kickoff,
        state: "pre",
        detail: "未开赛",
        clock: 0,
        league: leagueOf(event, comp),
        roundText: roundTextOf(leagueOf(event, comp), event, 0),
        home,
        away,
        labelHome: (homeWho && homeWho.label) || TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short,
        labelAway: (awayWho && awayWho.label) || TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short
    };
}

function fixtureMatch(item, whoList, offset) {
    const iso = rowDate(item);
    const kickoff = Date.parse(iso);
    if (!Number.isFinite(kickoff)) return null;
    const home = teamFromId(item.h);
    const away = teamFromId(item.a);
    home.crest = crestOf(home);
    away.crest = crestOf(away);
    const homeWho = whoList.find(who => who.id && who.id === item.h);
    const awayWho = whoList.find(who => who.id && who.id === item.a);
    if (!homeWho && !awayWho) return null;
    const league = clean(item.l) || "联赛";
    const local = localParts(iso, offset);
    const round = Number(item.r) || 0;
    const fixtureStage = ROUND_LEAGUES.has(league)
        ? roundTextOf(league, null, round)
        : (CUP_STAGE_BY_DATE[`${league}|${local.day.replace(/-/g, "")}`] || "");
    return {
        id: String(item.id || `${iso}-${item.h}-${item.a}`),
        day: local.day,
        time: local.time,
        kickoff,
        state: "pre",
        detail: "未开赛",
        clock: 0,
        league,
        round,
        roundText: fixtureStage,
        venue: "",
        home,
        away,
        homeWho,
        awayWho,
        labelHome: homeWho ? (homeWho.label || TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short) : (TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short),
        labelAway: awayWho ? (awayWho.label || TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short) : (TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short),
        bundled: true
    };
}

// 关注球队的比赛按打包赛程该在踢，实时源里却没有这场（例如 ESPN 聚合记分板没覆盖到这个联赛）：
// 不能退回「下一场」，否则看起来像没在踢。这里把这场按进行中标出来，比分留空并缩短刷新周期。
function liveGapMatch(teams, board, offset, now) {
    // 打包赛程的时间串是 UTC 的 "YYYY-MM-DDTHH:MMZ"，直接比字符串比逐行 Date.parse 省时间。
    const nowKey = stampKey(now);
    const openKey = stampKey(now - LIVE_WINDOW_MS);
    for (const team of teams) {
        const rows = fixtureRows(team.id);
        for (const item of rows) {
            if (item.k > nowKey) break;
            if (item.k < openKey) continue;
            const kickoff = Date.parse(rowDate(item));
            if (!Number.isFinite(kickoff)) continue;
            const known = board.matches.some(match =>
                (String(match.home.id) === String(team.id) || String(match.away.id) === String(team.id)) &&
                Number.isFinite(match.kickoff) && Math.abs(match.kickoff - kickoff) < 12 * 60 * 60 * 1000);
            if (known) continue;
            const match = fixtureMatch(item, teams, offset);
            if (!match) continue;
            match.state = "in";
            match.detail = "";
            match.clock = 0;
            match.liveGap = true;
            match.home.score = null;
            match.away.score = null;
            return match;
        }
    }
    return null;
}

// 完赛保留：主卡在比赛结束后继续显示最终比分 12 小时，之后才切回下一场。
const FINISH_RETAIN_MS = 12 * 60 * 60 * 1000;
// 记录留存要比保留期长，否则 12 小时还没到就把终场比分从 storage 里清掉了。
const FINISH_KEEP_MS = 24 * 60 * 60 * 1000;

function trackFinished(storage, board, now) {
    const byId = {};
    for (const rec of storage.finished) byId[rec.id] = rec;
    for (const match of board.matches) {
        if (match.state !== "post" || match.cached) continue;
        if (!match.homeWho && !match.awayWho) continue;
        if (!Number.isFinite(match.home.score) || !Number.isFinite(match.away.score)) continue;
        const id = String(match.id);
        const kickoff = Number(match.kickoff);
        const rec = byId[id];
        if (rec) {
            rec.hs = match.home.score;
            rec.as = match.away.score;
            if (Array.isArray(match.goals)) rec.goals = match.goals;
            continue;
        }
        byId[id] = {
            id,
            h: String(match.home.id),
            a: String(match.away.id),
            hs: match.home.score,
            as: match.away.score,
            league: String(match.league || ""),
            round: Number(match.round) || 0,
            roundText: String(match.roundText || ""),
            kickoff: Number.isFinite(kickoff) ? kickoff : now,
            // 结束时刻按开球 + 120 分钟估算，首次看到完赛时定格，避免一直往后推。
            end: Math.min(now, (Number.isFinite(kickoff) ? kickoff : now) + 120 * 60000),
            goals: Array.isArray(match.goals) ? match.goals : []
        };
    }
    return Object.keys(byId).map(key => byId[key])
        .filter(rec => now - rec.end < FINISH_KEEP_MS)
        .sort((a, b) => b.end - a.end)
        .slice(0, 8);
}

function finishedCard(rec, whoList, offset) {
    const home = teamFromId(rec.h);
    const away = teamFromId(rec.a);
    home.score = rec.hs;
    away.score = rec.as;
    home.crest = crestOf(home);
    away.crest = crestOf(away);
    const iso = new Date(rec.kickoff).toISOString();
    const local = localParts(iso, offset);
    const homeWho = whoList.find(who => who.id && who.id === rec.h) || null;
    const awayWho = whoList.find(who => who.id && who.id === rec.a) || null;
    return {
        id: rec.id,
        day: local.day,
        time: local.time,
        kickoff: rec.kickoff,
        state: "post",
        detail: "完场",
        clock: 0,
        league: rec.league || "联赛",
        round: rec.round,
        roundText: rec.roundText,
        venue: "",
        home,
        away,
        homeWho,
        awayWho,
        labelHome: homeWho ? (homeWho.label || TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short) : (TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short),
        labelAway: awayWho ? (awayWho.label || TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short) : (TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short),
        goals: Array.isArray(rec.goals) ? rec.goals : [],
        finishedRetain: true
    };
}

function fixtureNextMatches(teams, today, offset, now, seenIds, maxKick) {
    const out = [];
    // 打包赛程的时间串是 UTC 的 "YYYY-MM-DDTHH:MMZ"，先按字符串筛掉不可能的行，省下逐行 Date.parse。
    const nowKey = stampKey(now);
    const maxKey = stampKey(maxKick);
    for (const team of teams) {
        const rows = fixtureRows(team.id);
        for (const item of rows) {
            if (item.k < nowKey) continue;
            if (item.k > maxKey) break;
            const kickoff = Date.parse(rowDate(item));
            if (!Number.isFinite(kickoff)) continue;
            // 只认未来一周内的比赛；刚好过了开球时间的不能算「下一场」。
            if (kickoff < now || kickoff > maxKick) continue;
            const match = fixtureMatch(item, teams, offset);
            if (!match) continue;
            const key = `${match.day}-${match.home.id}-${match.away.id}`;
            if (seenIds.has(match.id) || seenIds.has(key)) continue;
            seenIds.add(match.id);
            seenIds.add(key);
            out.push(match);
            break;
        }
        // 每支关注球队都要有「下一场」，不再按行数提前截断（最多到关注上限）。
        if (out.length >= FOLLOW_LIMIT) break;
    }
    return out;
}

function rankMatch(match) {
    return STATE_RANK[match.state] == null ? 9 : STATE_RANK[match.state];
}

function sortMatches(matches) {
    matches.sort((a, b) => {
        const rank = rankMatch(a) - rankMatch(b);
        if (rank) return rank;
        return a.state === "post" ? b.kickoff - a.kickoff : a.kickoff - b.kickoff;
    });
}

function summarize(match, today) {
    if (match.state === "in") {
        if (match.liveGap) return `${match.labelHome} vs ${match.labelAway} · 进行中`.trim();
        return `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} ${match.detail || "LIVE"}`.trim();
    }
    if (match.state === "pre") {
        return `${match.labelHome} vs ${match.labelAway} ${shortDay(match.day, today)} ${match.time}${match.cached ? ` · 缓存 ${match.cacheAge || ""}` : ""}`.trim();
    }
    if (match.state === "cached") {
        return `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} · 缓存 ${match.cacheAge || ""}`.trim();
    }
    return `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} 完场${match.cached ? ` · 缓存 ${match.cacheAge || ""}` : ""}`.trim();
}

function charWidth(code, size) {
    if ((code >= 0x2e80 && code <= 0x9fff) || (code >= 0xff00 && code <= 0xffef)) return size;
    if (code === 32 || code === 105 || code === 108 || code === 73 || code === 49 ||
        code === 46 || code === 44 || code === 58 || code === 59 || code === 39 || code === 124) return size * 0.32;
    return size * 0.58;
}

// 逐字码判断宽度：不逐字符跑正则，QuickJS 里快很多。
function measure(text, size) {
    const value = String(text);
    let width = 0;
    for (let i = 0; i < value.length; i += 1) width += charWidth(value.charCodeAt(i), size);
    return width;
}

function textNode(text, x, y, size, fill, extra) {
    return Object.assign({ text: String(text), at: [x, y], size, fill: fill || "$text" }, extra || {});
}

function statePill(match, today) {
    if (match.state === "cached") return { text: `比分缓存 · ${match.cacheAge || "最近一次"}`, tone: "dead" };
    if (match.cached) return { text: `缓存 · ${match.cacheAge || "最近一次"}`, tone: "dead" };
    if (match.state === "in") return { text: match.detail ? `进行中 ${match.detail}` : "进行中", tone: "live" };
    if (match.state === "pre") return { text: `${dayLabel(match.day, today)} ${match.time}`, tone: "pre" };
    if (match.state === "post") return { text: match.detail && match.detail !== "FT" ? match.detail : "完场", tone: "post" };
    return { text: STATE_LABEL[match.state] || "未开赛", tone: "dead" };
}

function fitLabel(value, maxWidth, size) {
    const text = clean(value);
    const total = measure(text, size);
    if (total <= maxWidth) return text;
    const tail = measure("…", size);
    let width = 0;
    let cut = 0;
    for (let i = 0; i < text.length; i += 1) {
        const next = width + charWidth(text.charCodeAt(i), size);
        if (next + tail > maxWidth) break;
        width = next;
        cut += 1;
    }
    return text.slice(0, cut) + "…";
}

function pinDay(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    if (diff === 0) return "今";
    if (diff === 1) return "明";
    if (diff === -1) return "昨";
    const date = new Date(day + "T00:00:00Z");
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
}

const SHORT_CN = {
    "拜仁慕尼黑": "拜仁", "多特蒙德": "多特", "巴黎圣日耳曼": "巴黎", "曼彻斯特联": "曼联", "曼彻斯特城": "曼城",
    "托特纳姆热刺": "热刺", "纽卡斯尔联": "纽卡", "阿斯顿维拉": "维拉", "西汉姆联": "西汉姆", "诺丁汉森林": "森林",
    "皇家马德里": "皇马", "巴塞罗那": "巴萨", "马德里竞技": "马竞", "国际米兰": "国米", "AC米兰": "米兰",
    "皇家社会": "皇社", "皇家贝蒂斯": "贝蒂斯", "比利亚雷亚尔": "黄潜", "门兴格拉德巴赫": "门兴", "沃尔夫斯堡": "狼堡",
    "尤文图斯": "尤文", "勒沃库森": "药厂", "RB莱比锡": "莱比锡", "格拉斯哥流浪者": "流浪者",
    "加拉塔萨雷": "加拉塔", "费内巴切": "费内",
    "上海海港": "海港", "上海申花": "申花", "北京国安": "国安", "山东泰山": "泰山", "成都蓉城": "蓉城", "武汉三镇": "三镇",
    "毕尔巴鄂竞技": "毕尔巴鄂", "桑坦德竞技": "桑坦德", "拉科鲁尼亚": "拉科", "弗洛西诺内": "弗洛西",
    "埃尔弗斯贝格": "埃尔弗", "巴黎FC": "巴黎FC", "斯特拉斯堡": "斯特拉斯",
    "重庆铜梁龙": "铜梁龙", "深圳新鹏城": "新鹏城", "天津津门虎": "津门虎", "青岛西海岸": "西海岸",
    "索菲亚列夫斯基": "列夫斯基", "布拉格斯拉维亚": "斯拉维亚", "萨格勒布迪纳摩": "迪纳摩",
    "埃斯卡尔德斯国际": "埃斯卡尔德斯", "亚美尼亚阿拉拉特": "阿拉拉特", "巴尼亚卢卡战士": "巴尼亚卢卡",
    "埃斯特雷马杜拉": "埃斯特雷", "贝尔谢巴工人": "贝尔谢巴", "布拉德福德城": "布拉德福德",
    "克拉约瓦大学": "克拉约瓦", "荷尔斯泰因基尔": "基尔", "德累斯顿迪纳摩": "德累斯顿", "考纳斯绿林": "考纳斯"
};

function shortCn(label) {
    const text = clean(label);
    return SHORT_CN[text] || text;
}

function pinnedPair(home, away, scoreText, tone, live) {
    const nodes = [];
    const homeCrest = crestOf(home);
    const awayCrest = crestOf(away);
    nodes.push({ rect: [29, 2, 38, 18], r: 9, fill: "$track" });
    nodes.push({ circle: [15.5, 11, 9], fill: "$track" });
    nodes.push({ image: homeCrest, rect: [8, 3.5, 15, 15], fit: "contain" });
    nodes.push({ circle: [80.5, 11, 9], fill: "$track" });
    nodes.push({ image: awayCrest, rect: [73, 3.5, 15, 15], fit: "contain" });
    const scoreSize = scoreText === "VS" ? 10 : 13;
    nodes.push(textNode(scoreText, 48, 15.5, scoreSize, "$text", {
        align: "center", weight: 800, max_width: 34
    }));
    return { canvas: { width: 96, height: 22, fit_width: true, nodes } };
}

function pinnedCanvas(match, today) {
    const live = match.state === "in";
    const scoreText = match.state === "pre" ? "VS" : (match.home.score == null ? "–" : `${match.home.score}-${match.away.score}`);
    const tone = live ? ACCENT : match.state === "pre" ? "$muted" : "$text";
    return pinnedPair(match.home, match.away, scoreText, tone, live);
}

function waitingPinned(teams, view) {
    if (teams.length >= 2) return pinnedPair(teams[0], teams[1], "—", "$muted", false);
    if (teams.length === 1) return pinnedPair(teams[0], null, "—", "$muted", false);
    return emptyPinned(teams, view);
}

function emptyPinned(teams, view) {
    const warn = teams.length > 0 && !view.ready;
    const body = warn ? "比分服务暂不可用" : "点岛选球队";
    const max = 126;
    return {
        canvas: {
            width: 148,
            height: 22,
            fit_width: true,
            nodes: [
                { rect: [0, 0, 148, 22], r: 11, fill: "$track" },
                { circle: [10, 11, 3], fill: warn ? DANGER : "$muted" },
                textNode(fitLabel(body, max, 10), 18, 15.5, 10, "$text", { max_width: max })
            ]
        }
    };
}

function footer(nodes, height, view, now, offset, extraText) {
    const base = height - 7;
    const extra = typeof extraText === "string" ? extraText
        : (view.matches.length > 4 ? ` · 还有 ${view.matches.length - 4} 场` : "");
    const stamp = view.cached && view.dataAt
        ? `缓存 ${clockText(view.dataAt, offset)}`
        : `更新 ${clockText(now, offset)}`;
    nodes.push(textNode(`${stamp}${extra}`, 8, base, 8.5, "$muted", { max_width: 210 }));
    nodes.push({
        rect: [242, base - 13, 58, 18], r: 5, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "open-picker" }
    });
    nodes.push(textNode("选球队", 271, base - 1, 9, "$text", { align: "center" }));
    nodes.push({
        rect: [309, base - 13, 58, 18], r: 5, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "refresh" }
    });
    nodes.push(textNode("刷新", 338, base - 1, 9, "$text", { align: "center" }));
}

function pickerCanvas(view, now, offset) {
    const nodes = [];
    const league = view.pickerLeague;
    const ids = LEAGUE_TEAMS[league] || [];
    const following = view.following || [];
    const full = following.length >= FOLLOW_LIMIT;
    const hintFresh = !!view.pickerHint && now - (view.pickerHintAt || 0) < PICKER_HINT_MS;
    nodes.push(textNode("关注球队", 12, 22, 17, "$text", { weight: 800 }));
    nodes.push(textNode(`已选 ${following.length}/${FOLLOW_LIMIT}`, 375, 22, 9.5,
        full ? "#8A4A12" : "$muted", { align: "right", weight: full ? 700 : 400 }));
    nodes.push(textNode(hintFresh ? view.pickerHint
        : full ? "已满 6 支，点已关注的球队取消一支，再选新的" : "点队徽加入或移除，可跨联赛多选",
    12, 38, 9, hintFresh || full ? "#8A4A12" : "$muted", {
        max_width: 340, weight: hintFresh ? 700 : 400
    }));

    for (let i = 0; i < PICKER_LEAGUES.length; i++) {
        const key = PICKER_LEAGUES[i];
        const x = 6 + i * 63;
        const active = key === league;
        nodes.push({
            rect: [x, 46, 58, 22], r: 6, fill: active ? SELECTED_FILL : "$track",
            hover: { fill: active ? "#C6EED8" : "$card" }, hit: { action: `league_${key}` }
        });
        if (active) nodes.push({ rect: [x + 8, 65, 42, 2], r: 1, fill: SELECTED_INK });
        nodes.push(textNode(LEAGUE_LABEL[key], x + 29, 60, 9.5, active ? SELECTED_INK : "$text", { align: "center", weight: active ? 700 : 400 }));
    }

    const startY = 72;
    const cellW = 123;
    const cellH = 35;
    const gapX = 4;
    const gapY = 2;
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = 6 + col * (cellW + gapX);
        const y = startY + row * (cellH + gapY);
        const on = following.includes(id);
        // 选满 6 支后，未关注的球队不再可加：名字变灰，避免点了像没反应。
        const dim = full && !on;
        nodes.push({
            rect: [x, y, cellW, cellH], r: 7, fill: on ? SELECTED_FILL : "$track",
            hover: { fill: on ? "#C6EED8" : "$card" }, hit: { action: `pick_${id}` }
        });
        if (on) nodes.push({ rect: [x, y, 3, cellH], r: 1.5, fill: SELECTED_INK });
        const crest = crestAsset(id);
        if (crest) nodes.push({ image: crest, rect: [x + 6, y + 7, 20, 20], fit: "contain" });
        else nodes.push({ circle: [x + 16, y + 17, 9], fill: "$muted" });
        nodes.push(textNode(TEAM_FULL[id] || TEAM_CN[id] || id, x + 32, y + 15, 9, on ? SELECTED_INK : dim ? "$muted" : "$text", {
            weight: on ? 700 : 400, max_width: 87
        }));
        nodes.push(textNode(LEAGUE_LABEL[TEAM_LEAGUE[id]] || "", x + 32, y + 28, 7.5,
            on ? "#2F6B4C" : "$muted", { max_width: 87 }));
    }

    const base = 338;
    nodes.push(textNode(following.length ? `已关注：${cut(following.map(id => TEAM_CN[id]).join("、"), 22)}` : "还没有关注球队", 12, base, 9, "$muted", { max_width: 250 }));
    nodes.push({
        rect: [256, base - 13, 58, 21], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "clear-following" }
    });
    nodes.push(textNode("清空", 285, base + 1, 9.5, "$text", { align: "center" }));
    nodes.push({
        rect: [319, base - 13, 62, 21], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "close-picker" }
    });
    nodes.push({ rect: [327, base + 8, 46, 2], r: 1, fill: ACCENT });
    nodes.push(textNode("完成", 350, base + 1, 9.5, "$text", { align: "center", weight: 700 }));
    return { height: 352, nodes };
}

// 一块 = ~队id@ 后面跟 ; 分隔的球员行，行内用 | 分成「位置|号码|姓名」，块与块之间用 ~ 分隔。
const FLAG_LIST = "阿尔巴尼亚|阿尔及利亚|安哥拉|阿根廷|亚美尼亚|澳大利亚|奥地利|比利时|贝宁|玻利维亚|波黑|巴西|保加利亚|布基纳法索|布隆迪|喀麦隆|加拿大|佛得角|中非共和国|智利|中国|中国台北|哥伦比亚|刚果|刚果民主共和国|哥斯达黎加|克罗地亚|捷克|丹麦|多米尼加|厄瓜多尔|埃及|英格兰|赤道几内亚|爱沙尼亚|芬兰|法国|加蓬|冈比亚|格鲁吉亚|德国|加纳|希腊|几内亚|几内亚比绍|海地|中国香港|匈牙利|冰岛|印度尼西亚|以色列|意大利|科特迪瓦|牙买加|日本|约旦|肯尼亚|拉脱维亚|立陶宛|卢森堡|马来西亚|马里|马提尼克|毛里塔尼亚|墨西哥|黑山|摩洛哥|莫桑比克|荷兰|新西兰|尼日尔|尼日利亚|北马其顿|北爱尔兰|挪威|巴拉圭|秘鲁|菲律宾|波兰|葡萄牙|爱尔兰|罗马尼亚|俄罗斯|沙特阿拉伯|苏格兰|塞内加尔|塞尔维亚|塞拉利昂|斯洛伐克|斯洛文尼亚|韩国|西班牙|苏里南|瑞典|瑞士|坦桑尼亚|泰国|多哥|突尼斯|土耳其|美国|乌克兰|乌拉圭|乌兹别克斯坦|委内瑞拉|威尔士|赞比亚";
// 哪些球员有头像：每队一个 hex 串，一位代表一行（SQUAD_DATA 的行号），高位在前。
// 591 张 36x36 头像合计 378 KB，覆盖 21 支球队全部有公开头像的球员；没图的球员画统一的黑头像。
const PHOTO_BITS = "103:effe7fefd;104:f77fffec;1068:ffd6fffc;110:ffbfffff8;111:ffff9e7f78;114:fffefc7e0;124:ffbfffaf8;131:ffffbbdc;132:f7fffcfe;160:e7effff;2052:d3cad380e0;359:fffefffe8;360:ffffffff8;361:fd7fffe8;362:fff7fff8;363:bffdffec;364:fd7fffff4;367:ffffdffe;382:ffffffd;83:ffffffffe;86:77fffffff";
function photoAt(teamId, idx) {
    const key = String(teamId) + ":";
    const from = PHOTO_BITS.indexOf(key);
    if (from < 0 || !Number.isInteger(idx) || idx < 0) return false;
    const start = from + key.length;
    let end = PHOTO_BITS.indexOf(";", start);
    if (end < 0) end = PHOTO_BITS.length;
    const bits = PHOTO_BITS.slice(start, end);
    const at = Math.floor(idx / 4);
    if (at >= bits.length) return false;
    const nib = parseInt(bits.charAt(at), 16);
    return Number.isInteger(nib) ? ((nib >> (3 - (idx % 4))) & 1) === 1 : false;
}
const SQUAD_DATA = "~349@G17|Fraser Forster|C0xVM;20|Michele Di Gregorio|t0QIC;1|Djordje Petrovic|r1pNI;55|Mack Allan|00000;D15|Adam Smith|z0xAy;28|Max Aarons|q0xyo;5|James Hill|o0xDt;2|Julián Araujo|p13vp;18|Bafodé Diakité|p0BFt;3|Adrien Truffert|p0Bvs;6|Julio Soler|l04vn;14|António Silva|n1iIC;44|Veljko Milosavljevic|j1pN0;M7|David Brooks|t1Iti;10|Ryan Christie|v1nyr;12|Tyler Adams|r1Dvs;4|Lewis Cook|t0xvr;16|Marcus Tavernier|r0xyp;24|Juanlu Sanchez|n1uDo;8|Alex Scott|n0xyo;27|Alex Tóth|l0MA0;F9|Evanilson|r0cDz;19|Justin Kluivert|r17tm;21|Amine Adli|q15vs;29|Daniel Jebbison|n0hID;11|Ben Gannon-Doak|l1ntk;30|Álvaro Rodríguez|m1FNB;37|Rayan|k0cIH;22|Junior Kroupi|k0Byp~359@G13|Kepa Arrizabalaga|w1uID;1|David Raya|v1uDz;30|Illan Meslier|q0BSt;55|Jack Porter|i0xFu;D15|Ezri Konsa|t0xDw;6|Gabriel Magalhães|s0cKM;4|Ben White|t0xFw;2|William Saliba|p0BNM;12|Jurriën Timber|p17yy;5|Piero Hincapié|o0vDx;33|Riccardo Calafiori|o0QIG;3|Cristhian Mosquera|m1uKy;49|Myles Lewis-Skelly|k0xys;60|Marcell Washington|j0x00;89|Marli Salmon|h0x00;|Josh Ogunnaike|i0x00;M8|Martin Ødegaard|r1dyo;23|Mikel Merino|u1uID;39|Bruno Guimarães|t0cDy;41|Declan Rice|r0xIw;10|Eberechi Eze|s0xyt;36|Martín Zubimendi|r1uAt;45|Theo Julienne|i0x00;74|Maalik Hashi|i0x00;44|Ife Ibrahim|i0x00;F29|Kai Havertz|r0FND;14|Viktor Gyökeres|s1wIJ;7|Bukayo Saka|p0xyk;20|Noni Madueke|o0xDD;17|Christos Tzolis|o0Hyp;53|Ceadach O’Neill|i1c00;43|Andre Annous|i0xA0;56|Max Dowman|g0xDt~362@G40|Marco Bizot|z17NH;42|James Wright|m0xI0;1|Zion Suzuki|o0TKT;60|Owen Asemota|i0x00;D5|Tyrone Mings|x0xQx;3|Victor Lindelöf|w1wIC;2|Matty Cash|t1hFy;29|Aaron Wan-Bissaka|t0pDs;14|Pau Torres|t1uKz;4|Taylor Harwood-Bellis|o0xIC;22|Ian Maatsen|o17yd;13|Matteo Ruggeri|o0QIo;48|Modou Cissé|l1oK0;M6|Ross Barkley|x0xIw;7|John McGinn|w1nyo;27|Leon Goretzka|v0FIC;10|Emiliano Buendía|t04tu;8|Boubacar Kamara|r0BDo;35|João Gomes|p0cvt;24|Amadou Onana|p08Qw;26|Lamare Bogarde|m17Dw;53|George Hemmings|j0x00;44|Johan Manzambi|l1xDu;F18|Tammy Abraham|t0xKz;11|Nicolas Jackson|p1oIC;17|Alejandro Garnacho|m04At;47|Alysson|k0cDx;19|Ibrahim Mbaye|i1oFk;39|Brian Madjo|h0xFu~337@G31|Ellery Balcombe|r0xKM;1|Caoimhín Kelleher|s1jIt;12|Hákon Valdimarsson|p0NII;D20|Kristoffer Ajer|s1dSM;3|Rico Henry|t0Sqn;4|Sepp van den Berg|o17It;22|Nathan Collins|p1jND;2|Aaron Hickey|o1nFs;33|Michael Kayode|m0Qyt;25|El Hadji Malick Diouf|l1oDo;36|Kim Ji-Soo|l1tND;48|Benjamin Fredrick|l1aI0;44|Jannik Schuster|k07Kz;M27|Vitaly Janelt|s0FDy;8|Mathias Jensen|u0tAs;18|Mamadou Sangare|o10As;14|Fábio Carvalho|o1iqi;10|Josh Dasilva|s0xDu;24|Mikkel Damsgaard|q0tAm;7|Kevin Schade|p0FDt;17|Antoni Milambo|l17yo;6|Yehor Yarmoliuk|m1EAs;F13|Callum Wilson|y0xAm;23|Keane Lewis-Potter|p0xqn;9|Igor Thiago|p0cKO;19|Jaidon Anthony|r0xD0;11|Dango Ouattara|o0eyr;39|Gustavo Nunes|l0cto;47|Kaye Furo|j08K0~331@G23|Jason Steele|A0xIy;61|Steven Hall|l06ID;38|Tom McGill|q0hFz;1|Bart Verbruggen|o17NI;D5|Lewis Dunk|z0xNH;21|Olivier Boscagli|t0BAo;24|Ferdi Kadioglu|r1Cvo;4|Pascal Struijk|r17Ky;20|Costinha|q1iAw;30|Michael Svoboda|s07QG;29|Maxim De Cuyper|p08Dr;3|Jaouen Hadjam|n02FC;44|Luka Vuskovic|j0rNG;M13|Pascal Gross|z0FAy;25|Diego Gómez|n1eFx;33|Matt O'Riley|q0tIx;7|Kaoru Mitoma|t0Tyt;27|Mats Wieffer|r17Iy;26|Yasin Ayari|n1wto;8|Jack Hinshelwood|l0xAw;35|Malick Yalcouyé|l10q0;14|Chema Andrés|l1uKC;49|Nehemiah Oriola|j0x00;51|Shane Nti|00000;59|Younes Ibrahim|i0600;F10|Georginio Rutter|o0BDD;M28|Evan Ferguson|m1nDy;F39|Femi Azeez|p0xAo;12|Promise David|p0hQL;11|Yankuba Minteh|m0DAk;9|Stefanos Tzimas|k0HFx;15|Ibrahim Osman|m0Gyj;19|Charalambos Kostoulas|j0HF0;36|Zadok Yohanna|j1a00~363@G1|Emiliano Martínez|y04QR;44|Gaga Slonina|m1DNH;28|Teddy Sharman-Lowe|n0xIt;39|Mike Penders|l08VX;D24|Reece James|q0xAM;5|Maxence Lacroix|q0BKH;3|Wesley Fofana|p0BKD;6|Levi Colwill|n0xID;29|Pep Chavarría|s1uvs;27|Malo Gusto|n0Byn;21|Jorrel Hato|k17Dx;2|Marco Palestra|l0QFz;30|Aaron Anselmino|l04FD;34|Josh Acheampong|k0xDu;37|Olutayo Subuloye|i0xF0;M14|Jordan Henderson|A0xDy;17|Morgan Rogers|o0xIz;25|Moisés Caicedo|p0vyt;10|Cole Palmer|o0xIw;45|Romeo Lavia|m08Aw;4|Valentín Barco|m04qn;23|Geovany Quenda|j1ito;32|Mahdi Nicoll-Jazuli|g0x00;31|Reggie Watson|g0x00;F18|Danny Welbeck|A0xFt;7|Pedro Neto|q1ivy;9|João Pedro|p0cDp;22|Emmanuel Emegha|n17QC;11|Jamie Gittens|m0xvp;41|Estêvão|j0cvi~388@G25|Daniel Bentley|x0xIt;M13|Ben Wilson|y0xFp;G19|Carl Rushworth|p0xIG;D21|Jake Bidwell|x0xDp;3|Jay Da Silva|s1Iqj;2|Ethan Pinnock|x0SNy;22|Joel Latibeaudiere|q0SAB;26|Luke Woolfenden|s0xNp;27|Milan van Ewijk|q17vp;20|Kaine Kesler Hayden|o0xv0;4|Bobby Thomas|p0xNx;24|Aurèle Amenda|n1xNJ;12|Stephen Mfuni|i0xAs;M6|Matt Grimes|v0xAp;38|Gustavo Hamer|t17qg;10|Ephron Mason-Clark|r0Syw;29|Victor Torp|r0tyf;16|Frank Onyeka|s1aDp;28|Josh Eccles|q0xAm;5|Jack Rudoni|p0xFx;7|Tatsuhiro Sakamoto|u0Tqj;8|Caleb Yirenkyi|k0GDx;F14|Taiwo Awoniyi|t1aDD;11|Haji Wright|s1DKz;23|Brandon Thomas-Asante|r0GDs;34|Yann Gboho|p0Byj;9|Ellis Simms|p0xKt;17|Loum Tchaouna|n0BAo;49|Sidiki Cherif|j0BFu~384@G44|Walter Benítez|x04KN;31|Remi Matthews|w0xDy;1|Dean Henderson|t0xIE;81|Lucca Benetton|00000;D33|Ben Chilwell|t0xyx;5|Axel Disasi|s0BKD;17|Takehiro Tomiyasu|s0TID;26|Chris Richards|q1DIM;30|Óscar Mingueza|r1uDu;3|Tyrick Mitchell|r0xvo;4|Chadi Riad|n15Fy;25|Anan Khalaili|m0PD0;|Caleb Kporha|k0xqn;6|Jaydee Canvot|k0BIu;21|Honest Ahanor|i0QDy;60|George King|j0x00;54|Dean Benamar|i0x00;56|Charlie Walker-Smith|j1I00;65|Nathanael James Kalembo|00000;M19|Will Hughes|v0xFt;8|Jefferson Lerma|w0nyD;18|Daichi Kamada|u0TAs;28|Cheick Doucouré|q10At;23|Quinten Timber|p17vr;10|Yéremy Pino|o1utk;24|Darío Osorio|m0kDs;20|Adam Wharton|m0xDx;43|Sebastian Williams|j0xF0;F7|Ismaïla Sarr|s1oFw;14|Jean-Philippe Mateta|t0BNH;22|Jørgen Strand Larsen|q1dNy;9|Eddie Nketiah|r0xvs;11|Dwight McNeil|r0xDo;29|Evann Guessand|p0RIC;12|Zavier Gozo|j1DAj~368@G12|Mark Travers|r1jKC;31|Tom King|v1INz;1|Jordan Pickford|w0xFx;D5|Michael Keane|x0xKC;6|James Tarkowski|y0xFB;16|Vitaliy Mykolenko|r1EAr;15|Jake O'Brien|p1jSM;4|Jarrad Branthwaite|o0xQH;M10|Jack Grealish|v0xAx;23|Christian Nørgaard|w0tIt;2|Ainsley Maitland-Niles|t0xyr;8|Kiernan Dewsbury-Hall|s0xyz;37|James Garner|p0xFy;30|Hayden Hackney|o0xyp;24|Charly Alcaraz|o04vo;34|Merlin Röhl|o0FNu;45|Harrison Armstrong|j0xFp;81|Harvey Foster|j0x00;76|Malik Olayiwola|h0x00;F22|Brennan Johnson|p1IFt;11|Thierno Barry|o0BQC;20|Tyler Dibling|k0xys;58|Braiden Graham|j1cvn;19|Tyrique George|k0xAu~370@G23|Benjamin Lecomte|z0BFy;1|Bernd Leno|y0FIC;36|Alex Borto|n1DIz;37|Dino Kaiser|j0x00;D2|Kenny Tete|v17Ar;5|Joachim Andersen|u0tNG;21|Timothy Castagne|v08Fz;33|Antonee Robinson|t1DDt;4|Jorge Cuenca|r1uKu;3|Calvin Bassey|q1aFw;22|David Affengruber|p07Fy;M8|César Palacios|m1uDo;10|Tom Cairney|z1nFD;6|Harrison Reed|v0xAs;16|Sander Berge|s1dQQ;30|Ryan Sessegnon|q0xyp;32|Emile Smith Rowe|q0xDy;14|Oscar Bobb|n1dvs;19|Shea Charles|n1cIH;15|Hugo Larsson|m1wIy;20|Manuel Ángel|m1uqf;34|Chibuzo Nwoko|l0x00;24|Josh King|j0xIt;F7|Gonzalo García|m1uDt;17|Alex Iwobi|u1aAu;9|Rodrigo Muniz|p0cyn;11|Kevin|n0cvr;18|Jonah Kusi-Asare|j1wQD;35|Macauley Zepa|i0B00~306@G1|Jack Butland|x0xQO;12|Dillon Phillips|v0xIu;19|Konstantinos Tzolakis|o0HN0;55|Archie Howard|k0x00;D15|John Egan|y1jFu;6|Semi Ajayi|x1aND;23|Matt Targett|v0xDp;17|Paddy McNair|v1cDs;2|Lewie Coyle|v0xtn;3|Ryan Giles|q0xys;18|Brooke Norton-Cuffy|m0xAp;4|Charlie Hughes|i0xFz;32|Nobel Mendy|m1oIy;22|Lucas Herrington|j06Nz;M25|Matt Crooks|w0xKs;26|Kieran Dowell|t0xDp;33|Abdülkadir Ömür|r1Coi;27|Regan Slater|r0xtk;5|Hidemasa Morita|v0Tyo;29|Lucas Gourna-Douath|n0BFB;8|Eliot Matazo|o08qs;24|Darko Gyabi|m0xQz;42|Tim Iroegbunam|n0xDp;20|Óscar Zambrano|m0vto;14|Jens Hjerto Dahl|l1d00;21|Elliot Stroud|o1wFu;36|Christos Mouzakitis|j0H00;F9|Oliver McBurnie|u1nIy;7|Sorba Thomas|r1IFy;11|Joe Gelhardt|o0xvk;50|Mohamed-Ali Cho|m0BAm;10|Mohamed Belloumi|o02vm;28|Ilyas Ansah|m0FND;47|Robinio Vaz|j0BFu~373@G27|David Button|B0xKH;28|Christian Walton|v0xQu;1|Alex Palmer|u0xKs;37|Kjell Scherpen|q17ZR;D2|Darnell Furlong|v0xDw;6|Issa Diop|t15NH;26|Dara O'Shea|r1jIu;4|Cedric Kipre|t0BNJ;3|Leif Davis|q0xDp;24|Jacob Greaves|q0xFp;42|Abdoul Ouattara|l0Byo;M10|Julio Enciso|m1etj;14|Jack Taylor|s0xFp;23|Sasa Lukic|u1pDw;25|Exequiel Palacios|s04vs;5|Azor Matusiwa|s17ts;12|Florentino|r1iDt;32|Marcelino Núñez|q0ktt;20|Kasey McAteer|p0xyo;33|Anis Mehmeti|p01Aj;40|Matthew Charles Compton|00000;F29|Chuba Akpom|v0xDp;9|Zian Flemming|s17FD;M47|Jack Clarke|r0xAt;F38|Daizen Maeda|t0Ttn;11|Jaden Philogene|o0xAm;7|Fatawu Issahaku|m0Gyt;19|Emersonn|m0cFs;8|Sindre Walle Egeli|k1dA0~357@G21|Alex Cairns|x0xDs;16|Michael Zetterer|v0FIy;1|James Trafford|o0xSD;49|Darryl Ombang|l0xK0;48|Rory Mahady|k1n00;D30|Nico Elvedi|u1xID;24|James Justin|s0xDz;6|Joe Rodon|t1INH;2|Jayden Bogle|q0xyo;3|Gabriel Gudmundsson|r1wAu;26|Melvin Bard|q0Btk;15|Jaka Bijol|r1sKE;5|Tarik Muharemovic|n0bND;65|Jayden Lienou|i1I00;M44|Ilia Gruev|q0dFs;4|Ethan Ampadu|q1IDy;8|Sean Longstaff|t0xAk;22|Ao Tanaka|s0TAu;11|Brenden Aaronson|q1Dyo;18|Anton Stach|s0FNG;47|Rhys Chadwick|j0x00;50|Alfie Cresswell|j0x00;72|Callum Mills|i0x00;F10|Harry Wilson|t1Itj;9|Dominic Calvert-Lewin|t0xIr;7|Daniel James|t1Iqj;14|Lukas Nmecha|r0FFz;19|Noah Okafor|q1xFE;23|Jean-Mattéo Bahoya|l0BAu~364@G28|Freddie Woodman|t0xID;1|Alisson Becker|y0cNL;25|Giorgi Mamardashvili|q0ESJ;56|Vitezslav Jaros|p0sKH;95|Harvey Davies|n0xKx;D44|Luke Chambers|m0xAH;2|Joe Gomez|t0xIz;4|Virgil van Dijk|z17QM;21|Kostas Tsimikas|u0Hyx;12|Conor Bradley|n1cAj;33|Ronald Araujo|r1FKQ;30|Jeremie Frimpong|p17qj;6|Milos Kerkez|n0MAr;5|Jérémy Jacquet|l0BIx;92|Wellity Lucky|k1uvk;G15|Giovanni Leoni|j0QQw;M3|Wataru Endo|x0Tyx;10|Alexis Mac Allister|r04vu;8|Dominik Szoboszlai|q0MFt;38|Ryan Gravenberch|o17KD;7|Florian Wirtz|n0Fvt;53|James McConnell|m0xvk;42|Trey Nyoni|j0xAu;94|Michael Laffey|l0xvk;F14|Federico Chiesa|t0Qvp;9|Alexander Isak|r1wKt;18|Cody Gakpo|r17Ny;22|Hugo Ekitike|o0BKw;29|Bradley Barcola|o0BDt;67|Lewis Koumas|l1I00;76|Jayden Danns|k0xDn;73|Rio Ngumoha|i0xqu;82|Joshua Lambie|j0x00;23|Víctor Muñoz|n1utp~382@G28|Gerónimo Rulli|y04Iz;13|Marcus Bettinelli|y0xNC;1|Gianluigi Donnarumma|r0QQJ;94|Max-Edgar Chabot|i0BI0;D3|Rúben Dias|t1iIG;6|Marc Guéhi|q0xDz;21|Rayan Aït-Nouri|p02Az;24|Josko Gvardiol|o0rFz;82|Rico Lewis|m0xqj;33|Nico O'Reilly|l0xNx;22|Vitor Reis|k0cFn;45|Abdukodir Khusanov|m1GFD;61|Kaden Braithwaite|i0xNu;M8|Mateo Kovacic|w0ryy;5|Elliot Anderson|o0xyo;47|Phil Foden|q0xqj;17|Enzo Fernández|p04yt;10|Rayan Cherki|n0BAr;27|Matheus Nunes|s1iDy;32|Ayyoub Bouaddi|j15Fu;75|Floyd Samba|h0xD0;76|Dexter Oliver|00000;F9|Erling Haaland|q1dQN;7|Iliman Ndiaye|q1oAy;42|Antoine Semenyo|q0GFt;11|Jérémy Doku|o08tC;37|Allan Elias|m0cvp;56|Ryan McAidoo|i0xvk~360@G22|Tom Heaton|E0xIE;12|Karl Darlow|A1IKH;1|Senne Lammens|o08NH;45|Dermot Mee|o1cD0;D5|Harry Maguire|x0xNJ;23|Luke Shaw|v0xyz;6|Lisandro Martínez|s04vy;2|Diogo Dalot|r1iDC;4|Matthijs de Ligt|r17II;3|Noussair Mazraoui|t15Dy;15|Leny Yoro|l0BKD;26|Ayden Heaven|k0xIx;41|Harry Amass|j0xAr;13|Patrick Dorgu|m0tFo;57|Daniel Armer|j1n00;56|Jaydan Kamason|j0x00;M8|Bruno Fernandes|w1iDj;18|Youri Tielemans|t08vs;38|Jack Fletcher|j0xAy;7|Mason Mount|r0xAw;25|Manuel Ugarte|p1FDx;17|Andrey Santos|m0cAu;37|Kobbie Mainoo|l0xDs;20|Carlos Baleba|m0gyt;39|Tyler Fletcher|j1nDs;F9|Marcus Rashford|t0xIz;10|Matheus Cunha|r0cDw;19|Bryan Mbeumo|r0gtj;11|Joshua Zirkzee|p17ND;30|Benjamin Sesko|n1sQE;16|Amad Diallo|o0Rts;31|Shea Lacey|j0xo0;27|Tynan Thompson|i0x00~361@G29|Mark Gillespie|y0xND;1|Nick Pope|y0xKw;21|Lukás Hornícek|o0sSM;24|Ewen Jaouen|k0BV0;D3|Lewis Hall|m0xyt;5|Fabian Schär|y1xFD;33|Dan Burn|y0xVH;4|Sven Botman|q17NB;2|Tino Livramento|o0xDr;12|Malick Thiaw|p0FNG;37|Amar Dedic|o0bAt;48|Miodrag Pivas|l1pIp;M23|Jacob Murphy|v0xyt;7|Joelinton|u0cFB;11|Harvey Barnes|s0xvm;28|Joe Willock|r0xyr;41|Jacob Ramsey|p0xAu;6|Nico González|o1uIH;67|Lewis Miley|k0xFs;14|Sean Steur|i17D0;8|Aladji Bamba|k0BAn;76|Mason Miley|i0x00;F9|Yoane Wissa|u0pvu;19|Anthony Elanga|o1wyu;10|William Osula|n0tAB;17|Bazoumana Touré|k0Ryp;20|Matias Fernandez-Pardo|l08DG;49|Vakho Salia|j0E00;44|Kyran Thompson|h0x00;77|Michael Mills|h0x00~393@G26|Matz Sels|y08Iu;12|John Victor|u0cQL;33|Steven Benda|s0FND;D27|Daniel Muñoz|u0nAy;34|Ola Aina|u1aDC;31|Nikola Milenkovic|t1pQJ;3|Neco Williams|p1IDs;25|Luca Netz|n0FAD;23|Jair Cunha|l0cSH;5|Murillo|o0cAu;2|Ousmane Diomande|n0RKN;37|Nicolò Savona|n0QNz;M6|Ibrahim Sangaré|t0RKx;21|Xaver Schlager|t07vy;22|Ryan Yates|t0xKH;10|Morgan Gibbs-White|q0xqm;8|Nicolás Domínguez|s04ys;24|James McAtee|o0xAs;49|Grady Mcdonnell|i00Fz;F9|Chris Wood|y18KN;7|Callum Hudson-Odoi|q0xDw;14|Dan Ndoye|q1xDs;11|Igor Jesus|p0cAt;15|Arnaud Kalimuendo|o0Byy;19|Liam Delap|n0xFs~366@G21|Simon Moore|A0xKD;60|Joseph Cowan|r0x00;22|Robin Roefs|n17Ns;31|Melker Ellborg|n1wK0;D12|Thomas Meunier|z08KH;20|Nordi Mukiele|t0BID;15|Omar Alderete|t1eIx;17|Reinildo Mandava|w16Dt;48|Jenson Arron Jones|k0xD0;4|Kevin Danso|s07KE;5|Danny Ballard|r1cIE;32|Trai Hume|o1cAu;6|Dayann Methalie|k0BFp;M34|Granit Xhaka|y1xFz;13|Luke O'Nien|w0xvt;8|Alan Browne|v1jyt;40|Jack Whittaker|k0x00;28|Enzo Le Fée|q0Bqj;19|Habib Diarra|m1oyt;27|Noah Sadiki|l0ptt;11|Chris Rigg|j0xyk;29|Jules Ahoka|k0000;77|Tom Proctor|00000;F50|Juan Angulo|i0vyt;18|Wilson Isidor|q0KDs;9|Brian Brobbey|o17Az;10|Nilson Angulo|n0vDo;14|Romaine Mundle|n0xAg;39|Malick Fofana|l08qg;7|Chemsdine Talbi|l15vp;57|Tymur Tutierov|l1EDp;47|Trey Ogunsuyi|k08Kz;37|Jocelin Ta Bi|l0Ry0;49|Felix Scott|00000~367@G39|Martin Dúbravka|B1rKD;40|Brandon Austin|r0xIC;31|Antonín Kinsky|n0sKD;46|Luca Gunter|l0x00;D33|Ben Davies|x1IAx;3|Andy Robertson|w1nyj;4|Tosin Adarabioyo|t0xQz;5|Marcos Senesi|t04Fy;23|Pedro Porro|r1uto;6|Jan Paul van Hecke|q17Iy;13|Destiny Udogie|o0QFt;37|Micky van de Ven|p17NB;M10|James Maddison|u0xvt;30|Rodrigo Bentancur|t1FIs;16|Sandro Tonali|q0QAy;20|Mohammed Kudus|q0Gyp;8|Conor Gallagher|q0xDx;21|Dejan Kulusevski|q1wFz;27|Mykhailo Mudryk|p1Evg;14|Archie Gray|k0xIp;7|Xavi Simons|n17ye;18|Mateus Fernandes|m1iys;15|Lucas Bergvall|k1wIu;52|Callum Olusesi|j0xvk;68|Luca Williams-Barnett|i0xy0;F9|Richarlison|t0cDD;19|Dominic Solanke|t0xIz;22|Omar Marmoush|r0wAz;17|Sávio|m0cyr;11|Mathys Tel|l0BDx;28|Wilson Odobert|m0BDw~96@G13|Adrián Rodríguez|p04QC;1|Antonio Sivera|u1uDu;31|Grégoire Swiderski|l0hIs;33|Rúben Montero|l1uIx;D16|Ville Koski|o0AF0;17|Jonny|w1uvp;5|Facundo Garcés|r0ZKC;14|Nahuel Tenaglia|u04At;2|Nicolás Valentini|p04Dy;7|Ángel Pérez|o1uD0;30|Carlos Ballestero|m1uy0;3|Youssef Lekhedim|l15vo;27|Xanet Oláiz|l1uD0;32|Ibón Martinez De Aramaiona Bercedo|00000;M19|Pablo Ibáñez|s1uyt;4|Denis Suárez|w1uvo;10|Carles Aleñá|s1uAp;23|Carlos Protesoni|s1FFw;6|Ander Guevara|t1uAt;8|Antonio Blanco|q1uvp;24|Selu Diallo|n0II0;18|Mikel Rodriguez|o1uvk;F22|Miguel Rodríguez|n1uyt;11|Toni Martínez|t1uID;9|Mariano Díaz|x0uAw;15|Lucas Boyé|u04yB;12|Hugo Novoa|n1uDo;21|Abde Rebbach|s02vo;20|Aitor Mañas|n1uF0;29|Izei Hernandez|j1u00~93@G1|Unai Simón|t1uKH;13|Álex Padilla|n13KD;D17|Yuri Berchiche|A1uAy;14|Aymeric Laporte|w1uIG;5|Yeray|v1uDy;3|Dani Vivian|r1uDy;12|Jesús Areso|r1uDB;4|Aitor Paredes|q1uFw;31|Johaneko Louis Jean|m0Bvm;15|Hugo Rincón|n1uDu;13|Unai Egiluz|o1uFy;30|Iker Monreal|l1uFu;36|Beñat Larrea Martín|00000;M16|Iñigo Ruiz de Galarreta|x1uvo;23|Robert Navarro|o1uyk;8|Oihan Sancet|q1uIt;6|Beñat Prados|p1uAs;18|Mikel Jauregizar|n1uyt;24|Beñat Gerenabarrena|n1uto;28|Peio Canales|l1uvo;20|Alejandro Rego|n1uNy;44|Selton Sánchez|j1uF0;F7|Álex Berenguer|v1uvt;9|Iñaki Williams|w0GFB;11|Gorka Guruzeta|u1uIx;10|Nico Williams|o1uAn;22|Nico Serrano|n1uAs;25|Álvaro Djaló|r0Jvt;21|Maroan Sannadi|p15Ny;33|Christian Imga|h1u00;34|Jesús Vizcay Hurtado|00000;35|Aritz Conde Albiol|00000~1068@G13|Jan Oblak|x1sIH;1|Juan Musso|w04KM;25|Salvi Esquivel|l1uKE;D21|Cristian Romero|s04Fy;22|Alejandro Grimaldo|v1uqj;24|Robin Le Normand|u1uIz;17|Dávid Hancko|s1rIC;18|Marc Pubill|n1uKG;32|Arnau Solà|n1uyt;27|Jorge Domínguez|g1u00;30|Daniel Martinez|m1uF0;45|Javier Gil|k1uNz;26|Romeo Hueso Moya|00000;M4|Rodrigo Mendoza|l1uDs;6|Koke|y1uvx;46|Jorge Castillo|k1uA0;14|Marcos Llorente|v1uDt;7|Lee Kang-In|p1ttm;23|Morten Hjulmand|r0tFx;5|Johnny Cardoso|p1DFy;10|Álex Baena|p1uvp;3|Obed Vargas|l13vo;8|Pablo Barrios|n1uDu;F9|Alexander Sørloth|v1dQN;11|Ademola Lookman|t1avr;15|Jonathan David|q0hyB;19|Julián Álvarez|q04qr;20|Giuliano Simeone|n04tu;16|Arnau Ortiz|p1uvr;29|Miguel Cubo|i1u00~83@G13|Wojciech Szczesny|A1hQQ;25|Dominik Livakovic|v0rIy;1|Joan García|p1uNE;35|Iker Rodríguez|i1u00;31|Eder Aller|j1uNu;D41|Álex Campos|i1u00;24|Eric García|p1uAx;2|João Cancelo|w1iDt;15|Andreas Christensen|u0tID;23|Jules Koundé|s0BAD;18|Gerard Martín|o1uFC;3|Alejandro Balde|n1uyw;5|Pau Cubarsí|j1uDy;12|Xavi Espart|j1uv0;40|Guillem Víctor|j1u00;33|Jordi Pesquer|h1u00;M21|Frenkie de Jong|t17At;20|Dani Olmo|s1uDt;16|Rodri|u1uKJ;8|Pedri|o1uvo;6|Gavi|m1uvo;7|Fermín López|n1uvt;22|Marc Bernal|j1uNH;4|Brian Fariñas|k1u00;32|Orian Goren|h0P00;30|Ebrima Tunkara|g1u00;F9|Gabriel Jesus|t0cvt;11|Raphinha|t0cvj;17|Anthony Gordon|p0xDs;14|Karim Adeyemi|o0FAu;19|Roony Bardghji|l1wtt;10|Lamine Yamal|j1uyw;27|Jesse Bisiwu|i08Am;29|Hamza Abdelkarim|i0wDw;42|Òscar Gistau|i1u00~85@G13|Andrei Radu|t1kIp;25|Iván Villar|t1uFw;1|Altay Bayindir|s1CSH;40|Marcos González|k1uI0;D4|Abdoulaye Faye|m1oIH;3|Marcos Alonso|z1uID;2|Carl Starfelt|v1wFD;22|Javi Galán|w1uqp;21|Sebastián Cáceres|r1FAx;5|Sergio Carreira|q1uqp;17|Javi Rueda|o1uyt;15|Álvaro Núñez|q1uvf;20|Javi Rodríguez|n1uyp;18|Yoel Lago|m1uFp;35|Frank Germain Jonathan Miller|00000;27|Enrique Ribes|00000;M23|Hugo Álvarez|n1uvs;14|Aleix Febas|u1uqg;6|Ilaix Moriba|n0Ilt;8|Miguel Román|n1uyp;28|Andrés Antañón|j1uD0;30|Hugo Burcio|k1uI0;F10|Iago Aspas|D1uvn;11|Pablo Durán|p1uvs;7|Borja Iglesias|x1uIG;9|Ferran Jutglà|r1uvu;24|Couhaib Driouech|o15vu;19|Williot Swedberg|m1wIy;16|Hugo González|n1uD0;39|Jones El-Abdellaoui|k15Ds;38|Vladimir Silva|h1ivo;31|Ángel Arcos|k1uD0~90@G25|Álvaro Fernández|s1uFu;1|Germán Parreño|x1uID;13|Leo Román|q1uID;D23|Ximo Navarro|A1uvu;20|José María Giménez|v1FFy;17|Angeliño|t1uvo;15|Miguel Loureiro|u1uyu;12|Giacomo Quagliata|q0Qyj;3|Arnau Comas|q1uKD;2|Adrià Altimira|p1uqi;4|Lucas Noubi|l08AB;5|Dani Barcia|n1uFz;22|Bright Ede|00000;M14|Riki Rodríguez|t1uvp;21|Mario Soriano Carreno|o1ujf;36|Yayo|m1uvw;8|Diego Villares|u1uAu;6|Marc Casadó|n1uqk;16|Lorenzo Amatucci|m0Qtr;35|Rubén|m1uvp;18|Jonathan Asp Jensen|k0tAn;37|Noé Carrillo|j1u00;F7|Pierre-Emerick Aubameyang|B0CIz;24|Adama Traoré|u1uyG;9|Zakaria Eddahchouri|q17Iy;10|Yeremay Hernández|n1uqj;19|Luismi Cruz|p1uli;M33|Kevin Sanchez|j1Dyx;F11|David Mella|l1uqi;31|Martín Ochoa|l1u00;32|Bil Nsongo|m0g00~3751@G1|Matías Dituro|D04KG;13|Alejandro Iturbe|n1uFt;D6|Pedro Bigas|A1uAD;23|Víctor Chust|q1uDx;4|Bambo Diaby|s1uFB;15|Kevin Lomónaco|o04Nz;22|Rubén Sánchez|p1uFt;3|Roy Revivo|n0PDo;2|Buba Sangaré|j1uDu;26|Matia Barzic|m0rKC;M18|Thomas Lemar|v0Bqj;17|Josan|B1uvo;12|Gonzalo Villar|s1uAt;8|Marc Aguado|q1uyo;5|Federico Redondo|n04Iy;10|Facundo Buonanotte|l04vm;16|Martim Neto|n1iFC;47|Javier Morcillo|k1uD0;F9|Ezequiel Ponce|t04Ay;19|Grady Diangana|s0pAt;20|José Antonio Morente|u1uAw;11|Germán Valera|o1uqo;14|Fer Niño|q1uKy;21|Lucas Cepeda|o0kym;7|Yago Alonso|n1uAt;24|Abiel Osorio|o04DC;32|Adam Boayar|l15yt;29|Ali Houary|l15yt;33|Juan Piera|m1u00;30|Álvaro Padilla Escribá|00000;36|Alejandro Mínguez Navarro|00000~88@G13|Marko Dmitrovic|y1pNL;1|Ángel Fortuño|p1uDx;31|Llorenç Serred|l1uFw;D6|Leandro Cabrera|z1FKz;2|Andoni Gorosabel|u1uvp;14|Unai Núñez|t1uFz;16|Vanja Drkusic|r1sIz;23|Omar El Hilali|n15Du;5|Clemens Riedel|n0FFD;3|Quilindschy Hartman|p17Dx;32|José Ángel López|k1uvo;21|Roger Hinojo|l1uAp;27|Adama Timera|l0B00;M11|Pere Milla|y1uDs;8|Edu Expósito|u1uyo;10|Pol Lozano|r1uyi;4|Urko Gonzalez|p1uID;22|Cala|q1uvo;20|Gabriel Moscardo|l0cFw;28|Javi Hernandez|m1uDs;26|Rafael Bauza|l1uDt;F19|Enrique García|B1uFy;7|Javier Puado|s1uyo;24|Tyrhys Dolan|o0xlj;17|Jofre Carreras|p1uvo;15|Bryan Zaragoza|p1ulg;9|Roberto Fernández|o1uFy;18|Marcos Fernández|n1uvk;33|Jan Peries Duran|00000;36|Alejandro Santiago|00000;29|Víctor Mullerat Tomas|00000;34|Makar Kotovshchikov|00000~2922@G13|David Soria|x1uND;1|Jirí Letácek|r0sQx;35|Diego Ferrer|j1uFw;D17|Kiko Femenía|z1uvg;14|Dani Carvajal|y1utt;22|Johan Mojica|y0nFz;2|Djené|y1Ayr;5|Abdel Abqar|r15Iz;24|Zaid Romero|q04NM;4|Saba Sazonov|o0ENC;21|Andrés García|n1uFx;15|Sebastián Boselli|n1FDz;31|Mohamed Hamdoune|m1500;29|Curro Burgos|m1u00;26|Jean Ives Valou|k0RIR;3|Davinchi|j1uDt;38|Vladyslav Kysil|l1EDC;40|Bafode Gassama Gassama|00000;M8|Nemanja Gudelj|z1pIy;23|Orel Mangala|s08yz;16|Francho Serrano|p1uAs;11|Ramón Terrats|q1uAr;6|Mario Martín|m1uyt;28|Alberto Risco|l1ud0;34|Jesús Martínez|m1u00;18|Christantus Uche|n1aKD;30|Óscar López|k0aAp;39|Mady Macalou Soumano|00000;F7|Juanmi|x1uto;19|Enes Ünal|t1CIy;9|Borja Mayoral|t1uDo;10|Martín Satriano|p1FIu;20|Ivan Azón|n1uDy;32|Joselu Pérez|m1uDn;37|Sebastián Salazar Trujillo|00000;29|Marcos Pachón Sánchez|00000;36|Ibrahima Danfakha Keita|00000;27|Ibra Drammeh|j0000;33|Moha Achraf|00000~1538@G13|Mathew Ryan|y06DC;1|Pablo Cuñat|o1uIy;32|Alejandro Primo|m1uIt;36|Ihor Galdin|00000;D2|Aïssa Mandi|z02FB;22|Jeremy Toljan|w0FDt;17|Víctor García|t1uAy;4|Adrián de la Fuente|r1uyx;23|Manu Sánchez|q1uqp;14|Jorge Cabello|m1uAr;16|Axel Tape|j0BAu;3|Ifeanyi Ndukwe|i07S0;29|Nacho Pérez|i1uvm;35|Huseini Nakoha|k0GK0;39|Alejandro Moya Grediaga|00000;33|Marc Santos Gavilán|00000;M7|Roger Brugué|u1uto;20|Orio Rey|s1uyr;8|Jon Ander Olasagasti|q1uvt;5|Hugo Sotelo|m1uAu;18|Enzo Bardeli|p0Btk;6|Dani Requena|m1uFw;34|Manel Usedo Domingo|00000;38|Alberto Calatrava Ragull|00000;F9|Iván Romero|p1uts;24|Thiago Fernández|m04vo;10|Petar Ratkov|n1pNw;21|Etta Eyong|n0gAu;27|Paco Cortés|j1uy0;11|Yanis Kasonga Musuayi|00000;37|Aldiyar Nurgali|00000;26|Luis Miguel Pérez García|00000~99@G1|Alfonso Herrero|w1uDD;13|Carlos López|m1uDp;30|Andres Cespedes|m1uFz;D12|José Salinas|q1uyo;4|Einar Galilea|w1uFt;20|Fernando Calero|v1uDr;25|Juan Berrocal|r1uIs;5|Álex Pastor|r1uFy;15|Ángel Recio|n1uFz;3|Carlos Puga|q1uvp;16|Diego Murillo|p1uDy;26|Óscar González|m1u00;31|Rafa Garrido|m1uqg;39|Adam Aznou|k15yp;M19|Juan Cruz|q1uys;18|Pablo Martínez|s1uDt;2|Jens Cajuste|r1wIx;6|Ramón Enríquez|p1uto;8|Carlos Dotor|p1uAo;22|Daniel Lorenzo|n1uvo;14|Rafa Rodríguez|n1uAy;23|Izan Merino|k1uDt;35|Aarón Moloney|j00oj;28|Otu Junior|00000;F11|Joaquín Muñoz|r1utf;17|Eneko Jauregui|u1uDB;10|David Larrubia|o1ute;24|Julen Lobete|q1uAt;7|Haitam Abaida|o15tp;21|Adrián Niño|m1uFp;9|Chupete|m1uFs;32|Juani|00000~97@G13|Aitor Fernández|z1uDy;1|Sergio Herrera|x1uNC;31|Rafa Fernández|m1uI0;32|Mikel Bermejo Sola|00000;D15|Diego Rico|x1uDw;19|Valentin Rosier|u0Bvr;24|Alejandro Catena|w1uNC;23|Abel Bretones|q1uIy;5|Jorge Herrando|p1uNy;22|Enzo Boyomo|p0gAp;48|Rockson Yeboah|m0GIw;27|Iñigo Arguibide|l1uyp;35|Unai Santos|l1u00;M6|Lucas Torró|w1uKx;14|Rubén García|x1uqs;7|Jon Moncayola|s1uIG;10|Aimar Oroz|p1uys;8|Iker Muñoz|o1uAo;29|Asier Osambela|m1uFu;26|Mauro Echegoyen|l1uvo;F16|Moi Gómez|w1uvr;17|Ante Budimir|z0rKu;11|Enrique Barja|t1uyo;20|Romain Del Castillo|u0Btf;9|Raúl García|q1uNp;18|Raúl Moro|o1uqo;21|Jonathan Dubasin|q1uAo;30|Asier Bonel Aicua|00000~87@G13|Julen Agirrezabala|p1uIz;31|Laro Gómez|k1uIt;1|Simon Eriksson|k1wQ0;D28|Héctor Mejía|l1u00;17|Jorge Salinas|j1uAt;3|Aarón Martín|t1uAs;4|Manu|s1uDp;5|Pablo Ramon|p1uFw;2|Alvaro Mantilla|q1uDr;24|Jeanuël Belocian|l0BFt;22|Pedro Felipe|m0cKD;16|Facundo González|n1FNy;26|Álvaro Fernández Fernández|00000;M18|Matteo Prati|m0QDt;20|Sergio Canales|z1uvk;6|Íñigo Sainz|s1uAr;8|André Almeida|q1ivi;23|Iván Martín|r1uyp;14|Maguette Gueye|n1oIu;42|Junior Bita|l1uD0;41|Mario Solórzano|l1uqo;29|Andrés Vallecillo|k1uI0;33|Jorge Castellanos Del Olmo|00000;F11|Andrés Martín|r1uyj;12|Asier Villalibre|t1uDG;10|Iñigo Vicente|s1uyo;7|Giorgi Guliashvili|p0Evm;9|Juan Carlos Arana|q1uyo;21|Yassir Zabiri|l15yo;15|Pablo García|k1uvn;19|Iker Luque|l1uo0;38|Hugo Pérez Sañudo|00000;39|Gabriel Jiménez Carpintero|00000;43|Alejandro Laso Molino|00000~101@G1|Daniel Cárdenas|t1uFz;13|Augusto Batalla|u04FH;25|Emil Audero|t0OKD;30|Adrián Molina|l1uIu;D24|Florian Lejeune|z0BII;20|Iván Balliu|y01tj;5|Luiz Felipe|t0QIz;3|Marash Kumbulla|q01Ky;15|Mujaid Sadick|q1uDM;M27|Sergio Lozano|r1uvp;D17|Adrià Pedrosa|s1uvo;2|Andrei Ratiu|s1kDu;33|Jozhua Vertrouwd|m17It;22|Pelayo Fernández|n1uKD;26|Marco de las Sias|k1uAt;M18|Álvaro García|y1uog;8|Unai López|v1uqo;4|Pedro Díaz|s1uAu;7|Isi Palazón|v1uqr;23|Óscar Valentín|w1uys;11|Randy Nteka|t03Iu;6|Pathé Ciss|w1oFr;28|Samu Becerra|k1uAy;31|Marco Román|k1uA0;36|Gnangoro Bouare Samake|00000;34|Iván Alonso Martín|00000;F|Raúl de Tomás|w1uAs;19|Jorge de Frutos|t1uts;14|Giorgi Tsitaishvili|q0Eqj;10|Sergio Camello|p1uyo;9|Alexandre Alemão|s0cDH;21|Fran Pérez|o1uvo;37|Rayane Belaid|l1utj~244@G13|Diego Conde|s1uIy;1|Álvaro Valles|t1uKy;31|Manu González|j1uIB;40|Álvaro De Pablo|o1u00;51|Alejandro Postigo|k1u00;30|Yan Zhuravskyi|00000;D5|Marc Bartra|z1uDp;2|Héctor Bellerín|v1uyt;3|Diego Llorente|x1uFu;11|Fran García|r1uqj;23|Junior Firpo|u0uDy;4|Natan|p0cIM;16|Valentín Gómez|n04Aw;12|Ángel Ortiz|m1uof;M17|Rodrigo Riquelme|q1utm;22|Isco|y1uvy;25|Dani Ceballos|u1uyp;20|Giovani Lo Celso|u04yo;8|Pablo Fornals|u1uyn;21|Marc Roca|u1uDx;15|Álvaro Fidalgo|t13vo;18|Nelson Deossa|q0nFr;6|Facundo Bernal|n1FIz;50|Iván Corralejo|j1uvk;37|Ricardo Fúnez Gómez|00000;F24|Aitor Ruibal|u1uvt;19|Troy Parrott|o1jFy;7|Antony|q0cvj;14|Iker Losada|p1uvp;10|Abde Ezzalzouli|o15yt;9|Cucho Hernández|r0nvy;27|José Morante|j1u00;29|Rodrigo Marina|k1uI0;39|Borja Alonso Cabrera|00000~86@G31|Javier Navarro|j1uAv;1|Thibaut Courtois|y08VQ;13|Andriy Lunin|r1EKz;26|Sergio Mestre|l1uNz;39|Illia Voloshyn|j1E00;D22|Antonio Rüdiger|x0FKE;24|Denzel Dumfries|u17Iz;23|Ferland Mendy|v0BAt;12|Trent Alexander-Arnold|s0xvn;3|Éder Militão|s0cFy;16|Ibrahima Konaté|r0BNO;17|Marc Cucurella|s1uvm;18|Álvaro Carreras|n1uFy;F33|Mario Rivas|q1uKy;D4|Dean Huijsen|l1uQH;2|Raúl Asencio|n1uDy;30|Joan Martínez|j1uNu;28|Jesús Fortea|j1uvi;M20|Bernardo Silva|w1itj;8|Federico Valverde|s1FDy;21|Brahim Díaz|r15qo;14|Aurélien Tchouaméni|q0BIB;6|Eduardo Camavinga|o0BDo;5|Jude Bellingham|n0xFu;15|Arda Güler|l1Cvn;27|Thiago Pitarch|j1uvm;38|Sergio Martínez|j1uFx;29|Jorge Cestero|k1uAw;36|Alexis Ciria|00000;F10|Kylian Mbappé|r0Byu;7|Vinícius Júnior|q0cvx;11|Rodrygo|p0cvj;9|Endrick|k0ctn;35|Daniel Yañez|j1uyt;19|Carlos Espí|l1uFJ;25|Yan Diomande|k0RAw~89@G1|Álex Remiro|v1uNy;13|Unai Marrero|p1uIC;32|Aitor Fraga|n1uND;D5|Igor Zubeldia|t1uAt;20|Álvaro Odriozola|u1uvm;3|Aihen Muñoz|t1uvo;16|Jon Pacheco|p1uDx;2|Jon Aramburu|o1Hvr;F19|Mamadou Sarr|l1oNx;D33|Kazunari Kita|l0TIB;22|Héctor Fort|k1uFy;6|Jon Martín|k1uFD;33|Iñaki Rupérez|n1ulf;34|Luken Beitia|m1uKx;M18|Carlos Soler|t1uAw;21|Yangel Herrera|s1HDy;8|Beñat Turrientes|o1uAp;24|Luka Sucic|o0rFy;23|Arsen Zakharyan|n1lDt;15|Pablo Marín|n1uyr;28|Alex Lebarbier|m0BDr;4|Jon Gorrotxategi|o1uyt;26|Ibai Aguirre|j1u00;F11|Gonçalo Guedes|u1iys;10|Mikel Oyarzabal|t1uAy;14|Takefusa Kubo|p0Ttn;17|Sergio Gómez|q1utr;7|Ander Barrenetxea|o1uvt;9|Orri Óskarsson|m0NFw;30|Daniel Díaz|k1uo0;29|Alex Marchal|j1uAp;12|Job Ochieng|n0VF0;27|Gorka Carrera|l1uy0~243@G33|Rafael Romero|n1uNu;1|Odisseas Vlachodimos|w0HIy;13|Fran González|l1uVs;D23|Marcão|u0cFz;15|Fábio Cardoso|w1iIC;17|Gabriel Suazo|t0kys;22|José Ángel Carmona|o1uDz;2|Juan Iglesias|s1uIx;12|Arouna Sangante|o1oIw;5|Andrés Castrín|n1uID;4|Enrique Salas|o1uIz;3|Julio Díaz|l1uqk;34|Iker Ortín|m1uFo;45|Tamiou Miguel Kpebane|00000;M18|Jon Guridi|v1uyj;8|Giorgi Kochorashvili|r0Eyt;11|Rubén Vargas|s1xyx;24|Youssouf Fofana|r0BFu;6|Lucien Agoumé|o0BFs;14|Manu Bueno|m1uyt;39|Edu Altozano|k1uqk;27|Nico Guillén|i1uF0;38|Jesús Acuña Míguez|00000;29|Jesús Cruz Morales|00000;F21|Chidera Ejuke|s1avs;7|Alfonso González|r1utf;20|Felix Correia|p1iyj;9|Robbie Ure|m1nI0;19|Lucas Stassin|m08qB;10|Peque|o1utm;16|Isaac Romero|q1uDp;37|Ibrahima Sow|j1oD0;30|Miguel Sierra|m1uAp;26|Manuel Ángel Castillo Rodríguez|00000;46|Marc Scuri Martí|00000;48|Adrián Francisco Pérez Monreal|00000~94@G13|Cristian Rivero|s1uIu;1|Stole Dimitrievski|w1bID;25|Kayne Van Oevelen|n17SD;D20|Dimitri Foulquier|x00Ds;14|José Gayà|v1utm;21|Jesús Vázquez|n1uDw;24|Pablo Maffeo|t04tp;4|Mouctar Diakhaby|t0IIy;12|Justin de Haas|q17NH;3|Copete|r1uNt;22|Arnau Martínez|n1uDs;5|César Tárrega|o1uNy;41|Marcos Navarro|m1uto;36|Iker Córdoba|l1uKy;29|Alex Panach|k1u00;31|Rodrigo Gamón Martín|00000;8|Javier Guerra|m0ayp;M2|Guido Rodríguez|w04Fz;18|Pepelu|s1uFt;15|Aliou Dieng|t10Fy;23|Filip Ugrinic|r1xDH;10|Harvey Elliott|n0xqj;39|Ryunosuke Sato|k0Tqk;33|Aaron Mayol|i1u00;38|Jaume Durá I Soler|00000;F6|Umar Sadiq|t1aNE;|Sergi Canós|t1uyu;7|Arnaut Danjuma|t17yt;19|Dani Raba|v1uDw;11|Luis Rioja|x1uvo;9|Hugo Duro|r1uyp;16|Diego López|o1uti;27|David Otorbi|j1uAC;37|Aimar Blázquez|k1uNu~102@G25|Péter Gulácsi|A0MKG;1|Luiz Júnior|p0cNH;13|Rubén Gómez|o1uFt;35|Yakiv Kinareykin|n1EKx;D8|Juan Foyth|s04ID;3|Alex Freeman|m1DIz;2|Logan Costa|p0iKL;20|Carlos Romero|p1uAt;23|Sergi Cardona|r1uFx;15|Santiago Mouriño|o1FFw;12|Renato Veiga|n1iKH;6|Pau Navarro|l1uDs;32|César Bonafé Ceita|00000;M14|Santi Comesaña|u1uIu;18|Pape Gueye|r1oIy;10|Alberto Moleiro|n1utn;24|Nathan Saliba|m0hAr;5|Alassane Diatta|l1oKz;16|Carlos Macià|i1uI0;30|Cheikh Ahmad Tidiane Thiam|00000;37|Mauro Roca Martínez|00000;38|Sergio Barrera Martín|00000;F7|Gerard Moreno|y1uAx;22|Ayoze Pérez|x1uym;19|Nicolas Pépé|v0RDu;17|Tajon Buchanan|r0hDo;21|Tani Oluwaseyi|q0hIz;9|Georges Mikautadze|q0Evr;11|Ilias Akhomach|m15vp;28|Joselillo|j1u00;29|Albert García|l1u00;27|Nizar El Jmili Ben Hamou|00000~103@G1|Pietro Terracciano|A0QNE;16|Mike Maignan|v0BKI;96|Lorenzo Torriani|l0QSH;41|Léo-Paul Bouyer|i0B00;37|Matteo Pittarella|i0Q00;D2|Pervis Estupiñán|s0vvt;23|Fikayo Tomori|s0xFu;46|Matteo Gabbia|r0QFy;31|Strahinja Pavlovic|p1pNH;42|Filippo Terracciano|n0QAo;5|Koni De Winter|o08Ky;34|Mario Gila|q1uFt;33|Davide Bartesaghi|k0QNG;13|Sankhoun Diawara|k0BI0;35|Valeri Vladimirov|i0d00;48|El Hadji Malick Cissé|00000;47|Nirash Raffaello Perera|00000;M14|Luka Modric|F0rtm;12|Adrien Rabiot|v0BKG;8|Ruben Loftus-Cheek|u0xKH;11|Christian Pulisic|s1Dyt;30|Ardon Jashari|o1xAB;80|Yunus Musah|o1Dyr;55|Silvano Vos|l17Is;70|Alphadjo Cissè|k0Qyo;28|Christian Comotto|i0Q00;40|Lorenzo Ossola|00000;50|Fabio Pandolfi|00000;F21|Samuel Chukwueze|r1atp;56|Alexis Saelemaekers|r08As;9|Gonçalo Ramos|p1iFD;20|Omari Hutchinson|n0xvk;22|Diego Moreira|m08yt;73|Francesco Camarda|i0QDx;45|Emanuele Borsani|i0Q00;49|Luca Menon|00000~104@G95|Pierluigi Gollini|v0QNN;32|Devis Vásquez|s0nQM;99|Mile Svilar|r1pIx;70|Giorgio De Marzi|j1DDs;12|Levente Kilvinger|00000;D20|Nahuel Molina|s04vp;23|Gianluca Mancini|u0QKx;22|Mario Hermoso|v1uDu;5|Evan Ndicka|r0RNE;26|Leonardo Balerdi|r04IE;2|Devyne Rensch|n17Au;43|Wesley|n0cvt;3|Konstantinos Koulierakis|n0HIy;87|Daniele Ghilardi|n0QIx;77|Emanuele Lulli|j0QD0;M15|Marten de Roon|z17Fw;4|Bryan Cristante|v0QFz;7|Lorenzo Pellegrini|u0QFx;17|Manu Koné|p0BFz;61|Niccolò Pisilli|m0QAt;86|Rodrigo Mora|j1iob;63|Alessandro Di Nunzio|00000;64|Valerio Maccaroni|00000;F21|Paulo Dybala|x04yu;9|Santiago Castro|m04yG;14|Donyell Malen|r17yo;18|Matìas Soulè|n04Dt;78|Mandjou Camara|l0I00;68|Antonio Arena|h0QI0;72|Lorenzo Paratici|i0Q00~105@G31|Francesco Rossi|z0QND;57|Marco Sportiello|y0QNH;29|Marco Carnesecchi|q0QKD;50|Piotr Pardel|l1h00;22|Thomas Pompei|00000;51|Mattia Sonzogni|00000;D31|Thomas Kristensen|o0tSE;23|Sead Kolasinac|x0bDE;77|Davide Zappacosta|y0QDp;16|Raoul Bellanova|q0QIC;3|Odilon Kossounou|p0RKD;47|Lorenzo Bernasconi|n0QKs;42|Giorgio Scalvini|m0QNw;4|Isak Hien|r1wKH;53|Matteo Plaia|k0QN0;43|Jacopo Mirra|k0QI0;40|Relja Obric|k1sN0;56|Albert Navarro|j1u00;55|Isaac Collins Isoa|00000;M8|Mario Pasalic|v0rIx;19|Franck Kessié|t0RDJ;99|Eljif Elmas|r1bDy;70|Gianluca Gaetano|q0QDr;13|Éderson|r0cDD;59|Nicola Zalewski|o1hvo;10|Lazar Samardzic|o1pDp;52|Alberto Manzoni|l0Qyj;48|Andrea Bonanomi|k0Q00;46|Sergej Levak|k0r00;44|Federico Steffanoni|i0QAy;41|Javison Idele|j0QFe;45|Digne Pounga|k0o00;F11|Jon Rowe|n0xyt;9|Gianluca Scamacca|r0QQE;90|Nikola Krstovic|q14FD;18|Giacomo Raspadori|q0Qto;17|Charles De Ketelaere|p08ND;7|Kamaldeen Sulemana|o0Gvp;50|Tommaso De Nipoti|n0QA0~107@G1|Lukasz Skorupski|z1hIJ;25|Massimo Pessina|i0QVE;72|Ukko Happonen|j0AN0;82|Matteo Franceschelli|i0Q00;75|Giacomo Giacomone|i0Q00;D29|Lorenzo De Silvestri|C0QFD;36|Matteo Darmian|B0QDp;16|Nicoló Casale|s0QKD;33|Juan Miranda|q1uFw;14|Torbjørn Heggem|r1dNz;2|Emil Holm|q1wNH;20|Nadir Zortea|r0Qvp;3|Arthur Theate|q08Fy;41|Martin Vitík|n0sND;23|Rahim Alhassane|o19Du;5|Eivind Helland|l1d00;M19|Lewis Ferguson|r1nAt;6|Nikola Moro|s0rDx;4|Tommaso Pobega|r0QIu;17|Oussama El Azzouzi|p15IC;8|Mikel Amondarain|l04Dw;18|Marco Libra|i1HD0;43|Luca Lo Monaco|00000;34|Kwesi Sorotu Badori|00000;F10|Federico Bernardeschi|w0QFx;9|Artem Dovbyk|t1EIM;7|Riccardo Orsolini|t0QDt;21|Jens Odgaard|r0tID;91|Roberto Piccoli|p0QIy;28|Nicolò Cambiaghi|p0Qtm;22|Jay Enem|n17N0;11|Samuel Mbangula|m08qj~2925@G23|Boris Radunovic|u1pND;1|Elia Caprile|p0QKt;12|Alen Sherri|s01SM;D26|Yerry Mina|w0nQS;28|Yukinari Sugawara|q0Tyr;24|Giuseppe Aurelio|q0QFz;33|Adam Obert|o1rID;2|Zé Pedro|t1iID;22|Raphael Kofler|l0QND;15|Juan Rodríguez|l1FKz;3|Riyad Idrissi|l0QDo;37|Márton Prettenhoffer|00000;M4|Alessandro Romano|k1xAt;14|Alessandro Deiola|v0QIE;21|Roberto Gagliardini|w0QKx;6|Harry Winks|u0xyk;8|Michel Adopo|q0BIw;10|Jacopo Fazzini|n0Qyi;79|Yanis Massolin|o0BS0;30|Demi Akarakiri|i0x00;27|Joseph Liteta|k1Jvu;32|Ivan Sulev|k0dA0;36|Nicola Grandu|k0QF0;F18|M'Bala Nzola|u03FL;17|Mattia Felici|p0QDu;70|Daniel Maldini|p0QID;9|Kevin Carlos|p1uFR;20|Riccardo Ciervo|o0QKp;39|Alieu Fadera|p0DDr;35|Alessandro Sugamele|j0Q00;19|Yael Trepy|k0BK0;31|Paul Mendy|j1o00~2572@G97|Robert Sánchez|t1uSJ;22|Mauro Vigorito|A0QIB;1|Jean Butez|v0BIp;12|Lorenzo Luigi Ginelli|00000;D2|Marc-Oliver Kempf|v0FFH;18|Edoardo Goldaniga|x0QNH;3|Álex Valle|m1uys;99|Trevoh Chalobah|r0xKu;13|Alberto Dossena|s0QQE;27|Yan Couto|o0cof;16|Kaiki|n0ctt;28|Ivan Smolcic|q0rAy;53|Willy Kambwala|m0BNE;4|Jacobo Ramón|l1uQz;55|Cristiano De Paoli|i0QD0;52|Federico Grilli|00000;M6|Luis Milla|w1uvn;8|Maxence Caqueret|q0Bvj;21|Samuele Ricci|p0QAw;7|Lucas Da Cunha|p0Bvm;5|Máximo Perrone|n04ys;20|Martin Baturina|n0rto;10|Nico Paz|m04Fy;15|Adrian Lahdo|i1wy0;30|Mattia Liberali|j0Qqn;54|Matteo Papaccioli|i0Qv0;57|Cristian Mazzara|00000;F90|Moise Kean|q0QDn;9|Tasos Douvikas|r0HFw;42|Jayden Addai|l17vt;11|Assane Diao|l1oFz;17|Jesús Rodriguez|l1uFo;58|Zebedee Kennedy|g1w00;76|Ettore Broggian|00000;56|Kevin Fustini|00000~109@G43|David de Gea|A1uNw;19|Luca Lezzerini|v0QQG;53|Oliver Christensen|r0tKC;D17|João Mário|q1iym;2|Dodô|s0clo;5|Marin Pongracic|t0rNO;6|Luca Ranieri|r0QIt;65|Fabiano Parisi|q0Qyp;3|Radu Dragusin|o1kKE;33|Viery|l0cIE;20|Álex Jiménez|l1uyt;21|Víctor Valdepeñas|k1uIu;75|Dennis Beldenti|00000;74|Arnis Ademi|00000;77|Niccolò Turnone|00000;M28|Pedro Gonçalves|s1itp;4|Marco Brescianini|q0QIz;44|Nicolò Fagioli|p0Qyr;14|Arthur Atta|n0BIx;27|Cher Ndour|m0QKC;42|Christ Inao Oulaï|k0Rto;76|Salvatore Cianciulli|i0Q00;73|Antonio Pirrò|i0Q00;F71|Sulayman Jallow|j0D00;23|Beto|s0JNH;29|Wilfried Gnonto|n0Qtk;32|Mateo Pellegrino|p04Nz;25|Alieu Njie|l1wqf;30|Franco Mastantuono|j04yt;70|Federico Croci|g0Q00;72|Brando Mazzeo|00000~4057@G12|Matteo Pisseri|z0QIy;91|Sebastiano Desplanches|n0QI0;22|Lorenzo Palmisani|m0QF0;D25|Kevin Akpoguma|v1aNE;71|Aleksa Terzic|r1pDu;30|Ilario Monterisi|o0QK0;20|Anthony Oyono|p0CD0;5|Wisdom Amey|l0QDB;2|Giorgio Cittadini|o0QNs;90|Enzo Tchato|o0gDu;79|Gabriele Bracaglia|n0QFt;3|Gabriele Calvani|m0QI0;74|Omar Fayed|n0wSC;M27|Florian Grillitsch|v07It;14|Giacomo Calo|t0QAt;10|Romano Schmid|q07oo;4|Ben Lhassine Kone|q0Rtu;96|Francesco Gelli|u0Qt0;34|Anouar El Azzouzi|p15Iu;73|Patrizio Masini|p0QDs;70|Luis Hasa|m0Qtf;16|Matteo Cichella|l0Qqe;F24|Alessio Zerbin|r0QDz;89|Tomas Bobcek|p1rIw;9|Antonio Raimondo|m0QFt;11|Daniel Birligea|q1kDz;40|Seydou Fini|k0Qyi;7|Farès Ghedjemis|o02DC;17|Giorgi Kvernadze|n0EDn~3263@G1|Justin Bijlow|s17Iw;39|Daniele Sommariva|t0QFw;99|Franz Stolz|p07ND;93|Rendijs Mihelsons|i0WQ0;D20|Stefano Sabelli|x0Qvp;3|Kingsley Ehizibue|v17Iy;22|Johan Vásquez|s13Dy;16|Cody Drameh|o0xvt;5|Leo Østigard|r1dDB;2|Mario Mitaj|n01As;34|Sebastian Otoa|m0tIu;27|Alessandro Marcandalli|o0QQz;31|David Puczka|l07D0;74|Mamedi Doucouré|j0B00;14|Lukas Klisys|j0X00;85|Marcelo Vaz|00000;M97|Djibril Sow|t1xDw;25|Hamed Traoré|q0RDx;32|Morten Frendrup|p0tyj;8|Tommaso Baldanzi|n0Qvj;77|Mikael Ellertsson|o0NDt;4|Alexsandro Amorim|l0cyo;75|Gaël Lafont|k0Bve;11|Ethan Meichtry|l1xFt;71|Samuel Wiafe|i0Q00;F92|Stephan El Shaarawy|y0Qys;10|Junior Messias|z0cvp;18|Milutin Osmajic|r14Fu;29|Lorenzo Colombo|o0QFt;17|Elias Havel|n07D0;76|Lorenzo Venturino|k0Qqd;19|Joi Nuredini|j01I0;9|Vitinha|q1iyt;21|Robinho Junior|i0c00~110@G12|Raffaele Di Gennaro|x0QFz;49|Ivan Provedel|w0QNC;1|Josep Martínez|s1uKy;40|Alain Taho|j01N0;D6|John Stones|w0xIz;32|Federico Dimarco|t0Qvu;25|Manuel Akanji|v1xIL;28|Benjamin Pavard|u0BFw;95|Alessandro Bastoni|r0QKu;31|Yann Bisseck|q0FQD;99|Djed Spence|q0xFr;30|Carlos Augusto|r0cDy;51|Leon Jakirovic|i0r00;45|Francesco Stante|l0QD0;46|Leonardo Bovio|i0Q00;54|Mattia Marello|i0Q00;M22|Henrikh Mkhitaryan|B05yu;20|Hakan Çalhanoglu|w1Cyw;7|Piotr Zielinski|w1hAw;21|Curtis Jones|p0xFy;23|Nicolò Barella|t0Qvo;5|Aleksandar Stankovic|l1pIC;17|Andy Diouf|n0BIC;8|Petar Sucic|n0rDo;44|Leonardo Bovo|l0QIx;F9|Marcus Thuram|t0BNJ;10|Lautaro Martínez|t04vp;11|Luis Henrique|o0cAE;14|Ange-Yoan Bonny|n0RID;94|Pio Esposito|l0QKz;53|Matteo Lavelli|j0QFy;48|Mattia Mosconi|j0Qvs;52|Jamal Iddrissou|j0QI0~111@G23|Carlo Pinsoglio|A0QNE;33|Neto|B0cKD;25|Guglielmo Vicario|u0QND;1|Kamil Grabara|r1hQz;40|Riccardo Radu|j1k00;D32|Juan Cabal|p0nFD;24|Daniele Rugani|w0QKD;26|Jhon Lucumí|s0nID;6|Lloyd Kelly|s0xIp;3|Bremer|t0cIH;2|Zeki Çelik|t1CAy;15|Pierre Kalulu|q0Byo;20|Andrea Cambiaso|q0QDx;4|Federico Gatti|s0QKC;M5|Manuel Locatelli|s0QFu;22|Weston McKennie|s1DFE;8|Teun Koopmeiners|s17FD;19|Khéphren Thuram|p0BNz;29|Pape Matar Sarr|o1oFz;12|Douglas Luiz|s0cvm;43|Filippo Pagnucco|k0Q00;41|Augusto Owusu|l0QDs;52|Stefano Turco|l0QFt;49|Grady Makiobo Makiobo|00000;F31|Nico González|s04Ax;14|Arkadiusz Milik|w1hFz;13|Jérémie Boga|t0Rto;9|Randal Kolo Muani|s0BIt;11|Edon Zhegrova|r00Am;27|Nick Woltemade|o0FSJ;7|Francisco Conceição|n1iln;45|Justin Oboavwoduo|k0xy0;10|Kenan Yildiz|l1CIx;18|Jeff Ekhator|k0QKC;17|Kerim Alajbegovic|j0bFw;48|Destiny Elimoghale|h0Q00;47|Arman Durmiši|00000;51|Antonio Stefano Merola|00000~112@G35|Christos Mandas|p0HID;55|Alessio Furlanetto|o0QKD;47|Davide Renzetti|k0QKy;40|Edoardo Motta|l0QNH;D77|Adam Marusic|y14Fw;23|Alfonso Pedraza|u1uDt;5|Danilho Doekhi|s17KD;3|Luca Pellegrini|r0Qys;2|Diogo Leite|r1iIp;17|Nuno Tavares|q1iDu;37|Josip Sutalo|q0rFC;15|Romano Floriani|n0QIs;25|Oliver Provstgaard|n0tNp;76|Filipe Bordon|l0cQE;33|Ricardo Bordon|00000;M32|Danilo Cataldi|w0QAp;10|Mattia Zaccagni|v0Qyj;29|Manuel Lazzari|x0Qvn;16|Davide Frattesi|r0Qyt;24|Kenneth Taylor|o17Du;6|Nicolò Rovella|p0Qym;7|Fisayo Dele-Bashiru|p1avp;21|Reda Belahyane|m15q9;28|Adrian Przyborek|j1hDs;71|Valerio Farcomeni|k0Qv0;8|Bruno Galassi|00000;F80|Albert Gudmundsson|t0Nyz;9|Andrea Pinamonti|r0QIs;11|Gustav Isaksen|p0tAo;22|Matteo Cancellieri|o0QAy;14|Tijjani Noslin|r17Au;63|Federico Serra|k0Q00~113@G30|Wladimiro Falcone|v0QQE;1|Marco Bleve|v0QDD;32|Alexandru Borbei|n1kDp;33|Plamen Penev|i0dN0;12|Christian Lupo|h0Q00;D25|Antonino Gallo|q0QDo;3|Corrie Ndaba|q0xIC;5|Jamil Siebert|o0FNG;4|Kialonda Gaspar|t03NJ;17|Danilo Veiga|o1iDy;18|Gaby Jean|q0BKu;2|Ali Dembélé|m0BFo;44|Tiago Gabriel|l1iQH;31|Elijah Scott|k0FyD;36|Marlon Nnamdi Ubani|00000;F77|Mohamed Kaba|p0BFr;M29|Lassana Coulibaly|u10Dx;14|Youssef Maleh|s15yp;20|Ivan Ilic|p1pFx;8|Sadik Fofana|n1ANy;16|Omri Gandelman|q0PID;79|Oumar Ngom|m12Du;10|Medon Berisha|n01FB;28|Olaf Gorter|l17A0;80|Niko Kovac|l00F0;F69|Willem Geubbels|p0BFB;11|Konan N’Dri|q0Rvt;50|Santiago Pierotti|p04Io;9|Nikola Stulic|p1pIz;99|Joel Monteiro|r1xKB;7|Amar Ahmed|m1wAt;34|Hjalte Morel Lærke|00000;27|Divine Onyemachi|00000;22|Francisco Esteban Sánchez|00000~4007@D20|Demba Thiam|B0Byn;G1|Noel Törnqvist|o1wQC;43|Aljaz Strajnar|j1s00;50|Aleksandr Ballabio|00000;D19|Samuele Birindelli|r0Qvo;7|Ricardo Mangas|s1iAt;6|Valentin Antov|q0dIp;44|Andrea Carboni|p0QIp;24|Adam Bakoune|k0Q00;2|Saba Goglichidze|m0ENC;4|Jan Ziólkowski|l1hNw;3|Lorenzo Lucchesi|n0QK0;60|Eddy Kouadio|k0QKt;5|Yvan Maye|k0BIz;M32|Matteo Pessina|t0QIx;27|Idrissa Touré|s0FIw;90|Michael Folorunsho|s0QKM;28|Andrea Colpani|r0QDo;21|Leonardo Colombo|l0Qvj;14|Ebenezer Akinsanmiro|m1aDp;8|Manga Foe Ondoa|k0BDy;80|Mathis Mout|j0Q00;F17|Keita Baldé|v1oAz;26|Patrick Ciurria|v0Qyn;70|Kevin Martins|l0QAy;47|Dany Mota|s1iAt;10|Patrick Cutrone|s0QDu;16|Cyril Ngonge|q08yt;22|Exequiel Zeballos|o04vo;11|Omari Forson|m0xyt;46|Jay Robinson|j0xvk;9|Gustavo Varela|l1iDt~114@G14|Nikita Contini|u0QKC;1|Alex Meret|t0QKC;32|Vanja Milinkovic-Savic|t1pXQ;41|David Spinelli|i0Q00;12|Claudio Pugliese|00000;D37|Leonardo Spinazzola|x0QFu;22|Giovanni Di Lorenzo|x0QDD;13|Amir Rrahmani|w00NH;17|Mathías Olivera|t1Fvy;4|Alessandro Buongiorno|r0QKG;31|Sam Beukema|s17Ix;5|Benoît Badiashile|p0BNu;16|Rafa Marín|o1uKD;2|Costantino Favasuli|m0Qy0;35|Luca Marianucci|m0QFu;40|Claudio Lieto|00000;M11|Kevin De Bruyne|z08Ay;68|Stanislav Lobotka|w1roo;99|Frank Anguissa|v0gDy;8|Scott McTominay|t1nNH;6|Billy Gilmour|p1nqf;26|Antonio Vergara|n0QDp;18|Francisco Baridó|i04v0;39|Nikita Melnyk|00000;38|Andrea Chiummariello|00000;F21|Matteo Politano|x0Qqn;7|David Neres|t0cvm;70|Noa Lang|r17vp;20|Lorenzo Lucca|q0QVz;19|Rasmus Højlund|n0tKG;27|Alisson Santos|o0cyC;23|Giovane|n0cDD;36|Milton Agustín Pereyra|00000~115@G22|Simone Ghidotti|q0QNB;40|Edoardo Corvi|p0QIx;30|Giovanni Daffara|m0QDo;|Gabriele Casentini|j0Q00;75|Alessandro Mazzocchi|i0Q00;D34|Diego Carlos|x0cFy;14|Emanuele Valeri|r0QAy;15|Enrico Del Prato|r0QDw;5|Lautaro Valenti|r04Iz;3|Abdoulaye Ndiaye|o1oFu;29|Franco Carboni|n04KD;37|Mariano Troilo|n04KG;27|Sascha Britschgi|k1xDy;71|Karlo Pajsar|i0r00;72|Dominik Drobnic|j1s00;70|Djibril Diallo|h0Q00;M4|Vincent Sierro|v1xFy;10|Adrián Bernabé|p1uqm;41|Hans Nicolussi Caviglia|q0QAw;16|Mandela Keita|o08Ay;80|Giovanni Fabbian|n0QFu;32|Christian Ordoñez|m04yk;8|Benjamin Cremaschi|l1DAu;47|Abdou-Salam Konate|k1o00;D7|Ousmane Diallo|r10A0;F11|Pontus Almqvist|r1wDn;19|El Bilal Toure|p10Fx;9|José Romero|n04yx;20|Matija Frigan|n0rFx;23|Nesta Elphege|p0BQC;25|Thomás De Martis|i04AB;76|Simone Lontani|i0Q00~3997@G12|Giacomo Satalino|r0QIu;49|Arijanet Muric|s00SB;80|Stefano Turati|p0QID;22|Lorenzo Nyarko|j0Q00;D15|Duje Caleta-Car|u0rNI;21|Jay Idzes|q0ODC;5|Fali Candé|s0JDC;6|Sebastian Walukiewicz|q1hIz;3|Josh Doig|o1nIr;26|Cas Odenthal|q17Ky;20|Ignace van der Brempt|o08Iw;33|Rafael Obrador|m1uAs;16|Fedde Leysen|n08Ip;27|Yeferson Paz|o0nvn;70|Edoardo Pieragnolo|n0QD0;36|Giorgio Vezzosi|j0Q00;M18|Nemanja Matic|C1pNE;42|Kristian Thorstvedt|r1dID;8|Andrea Ghion|q0Qv0;11|Daniel Boloca|r1kIz;90|Ismaël Koné|o0hIw;7|Cristian Volpato|n06Iw;17|Vasilije Adzic|k14Fu;55|Sulemana|n0GAs;35|Luca Lipani|l0QFk;50|Darryl Bakola|j0Byp;46|Simone Cinquegrano|m0Qv0;28|Christian Frangella|k0QD0;F10|Domenico Berardi|w0QDs;77|Nicholas Pierini|s0Qvp;45|Armand Laurienté|s0Bqe;9|Kieron Bowie|o1nKD;94|Sebastiano Esposito|o0QFw;19|Laurs Skjellerup|o0tQB;25|Benjamín Domínguez|n04to;14|Gabriel Kulla|00000~239@G20|Lucas Perri|s0cSR;81|Franco Israel|q1FKC;76|Lapo Siviero|k0QQ0;26|Diego Mascardi|k0QSz;97|Francesco Cereser|i0Q00;D13|Ricardo Rodríguez|y1xDD;3|Cristiano Biraghi|y0QFy;5|Eray Cömert|s1xDz;44|Adrian Ismajli|u01Fw;2|Nathan Patterson|p1nDs;23|Saúl Coco|r0yIG;45|Rafik Belghali|o02yo;15|Pietro Comuzzo|l0QFu;29|Niccolò Fortini|k0QF0;63|Manuel Carrascosa Moreno|00000;M10|Nikola Vlasic|t0ryy;8|Rolando Mandragora|t0QDw;21|Daniel Bragança|r1iyr;11|Gaetano Oristanio|o0Qvi;28|Kian Fitz-Jim|n17vp;6|Emirhan Ilkhan|m1Cvn;22|Cesare Casadei|n0QNx;66|Gvidas Gineitis|m0XIy;77|Alessio Cacciamani|j0Qq0;96|Zalán Kugyela|j0M00;94|Andrea Ballanti|00000;F18|Giovanni Simeone|v04AB;91|Duván Zapata|z0nIH;19|Ché Adams|u1nvp;17|Sandro Kulenovic|r0rKw;9|Pietro Pellegri|p0QQy;7|Zakaria Aboukhlal|q15yt;79|Andrea Luongo|i0Q00~118@G93|Daniele Padelli|F0QKC;41|Bartosz Mrozek|q1hNC;40|Maduka Okoye|r1aSN;D5|David Alaba|y07Ay;27|Christian Kabasele|z08ID;11|Hassane Kamara|w0Ron;23|Mërgim Vojvoda|v00Iy;77|Enzo Ebosse|r0gFt;28|Oumar Solet|q0BNH;59|Alessandro Zanoli|q0QIt;13|Nicolò Bertola|n0QFy;14|James Abankwah|m00Dy;16|Matteo Palma|i0FN0;M4|Sandi Lovric|s1sAp;8|Jesper Karlström|v1wDB;10|Nicolò Zaniolo|r0QKy;30|Giorgi Chakvetadze|r0EDy;32|Jurgen Ekkelenkamp|q17ID;24|Jakub Piotrowski|t1hIy;6|Oier Zarraga|r1uvw;38|Lennon Miller|k1nDs;20|Juan David Arizala|l0nvt;46|Unai Gómez|n1uDu;F9|Keinan Davis|s0xKo;91|Lazar Jovanovic|k1pDw;15|Bayo Youssouf|t0RDs;7|Idrissa Gueye|k1ovm;45|Giulio Vinciati|j0Q00~17530@G23|Matteo Grandi|y0QKt;96|Lorenzo Montipò|u0QKC;28|Alessio Pozzi|p0Q00;1|Filip Stankovic|o1pIy;D15|Juan Jesus|z0cFD;5|Ridgeciano Haps|x1vvt;F2|Matías Moreno|k04NB;D33|Marin Sverko|s0rIB;70|Pasquale Mazzocchi|v0QDy;14|Thierry Correia|r1ivo;17|Armel Bella-Kotchap|o0FKH;4|Bartol Franjic|q0rFx;25|Redouane Halhal|n15IC;3|Joel Schingtienne|o08Iz;20|Richie Sagrado|m08Dw;18|Antoine Hainaut|o0BIu;16|Rufai Mohammed|k0G00;95|Ale Gomes|i1u00;M32|Alfred Duncan|x0Gyy;26|Toma Basic|u0rIz;6|Gianluca Busio|o1Dtk;19|Simon Sohm|p1xIE;21|Thorir Johann Helgason|q0NIm;71|Enrique Perez|t1uDz;55|Simone Panada|o0QNx;8|Lamine Dabo|m1uF0;30|Matteo Dagasso|m0Q00;77|Toni Fernández|i1uvt;36|Lorenzo Berardi|k0Q00;F29|Lion Lauberbach|s0FNE;10|John Yeboah|q0vqm;9|Andrea Adorante|q0QDr;45|Akor Adams|q1aKM;7|Albion Rrahmani|q0000;56|Kornel Lisman|k1hFt;|Mohamed Malang Touré|00000~598@G1|Frederik Ronnow|y0tIB;25|Carl Klaus|w0FIG;31|Matheo Raab|r0FFC;D28|Christopher Trimmel|D07IC;5|Marvin Friedrich|u0FNB;18|Josip Juranovic|v0rto;2|Felix Uduokhai|t0FNI;17|Derrick Köhn|r0GAt;34|Stanley N'Soki|r0BDx;4|Zeno Van Den Bosch|n08Ky;15|Tom Rothe|m0FNE;14|Leopold Querfeld|m07KD;3|Andrik Markgraf|k0Ftm;M8|Rani Khedira|w1BID;19|Janik Haberer|w0FFy;24|Robert Skov|u0tFB;21|Tim Skarke|u0FAy;20|Michel Aebischer|t1xDy;11|Jeong Woo-Yeong|r1tyr;13|András Schäfer|r0Myp;30|Kastriot Imeri|q1xyz;6|Aljoscha Kemlein|m0FFy;38|Julien Piet Friedrich|00000;F7|Oliver Burke|t1nIt;29|Emmanuel Latte Lath|r00yu;27|Marin Ljubicic|o0rDy;M23|Andrej Ilić|q1pIG;F9|Livan Burcu|m1Cyo;49|Linus Güther|g0F00;32|Mekhi Anthony Gray|00000~131@G28|Janis Blaswich|z0FNH;36|Niklas Lomb|x0FFD;1|Mark Flekken|x17QH;D17|Lucas Vázquez|z1utp;2|Facundo Medina|r04Dy;12|Edmond Tapsoba|r0eNE;3|Miguel Gutiérrez|p1uAt;4|Jarell Quansah|n0xKD;5|Loïc Badé|q0BKI;15|Tim Oermann|n0FIw;20|Guela Doué|o0RIH;43|Ben Hawighorst|i0FFw;M7|Jonas Hofmann|y0Fvt;8|Robert Andrich|w0FID;24|Aleix García|t1uto;10|Malik Tillman|o1DIG;30|Ibrahim Maza|l02Ay;6|Ezequiel Fernández|o04yp;18|Kennet Eichhorn|h0FFC;42|Montrell Culbreath|j0Ftk;39|Kenan Doganay|h0B00;45|Gabriel Minutillo|00000;F14|Patrik Schick|u0sKG;11|Martin Terrier|t0BDr;23|Nathan Tella|r1atp;19|Moussa Diaby|r0Bqo;22|Victor Boniface|p1aIL;29|Eliesse Ben Seghir|l15ys;9|Afonso Moreira|l1ivo;35|Christian Kofane|k0gIz;37|Dustin Buck|00000~132@G1|Manuel Neuer|E0FNM;26|Sven Ulreich|C0FNH;40|Jonas Urbig|n0FID;35|Jannis Bärtl|k0FDt;38|David Podar-Stiube|00000;D21|Hiroki Ito|r0TID;11|Nathaniel Brown|n0Fvn;3|Kim Min-Jae|u1tKB;4|Jonathan Tah|u0FQN;2|Dayot Upamecano|s0BFJ;19|Alphonso Davies|q0hFx;44|Josip Stanisic|q0rFx;23|Sacha Boey|q0Byp;30|Cassiano Kiala|h0FFt;M27|Konrad Laimer|t07As;6|Joshua Kimmich|v0Fyu;17|Michael Olise|o0BAy;10|Jamal Musiala|n0FFu;34|Ismael Saibari|p15FB;8|Tom Bischof|l0Fvm;45|Aleksandar Pavlovic|m0FIy;42|Lennart Karl|i0Fon;47|David Daiber|j1iFu;39|Bara Sapoko Ndiaye|i1oAy;49|Maycon Cardozo|i0c00;F9|Harry Kane|x0xIG;7|Serge Gnabry|v0Fvx;14|Luis Díaz|t0nAp;33|Bastian Assomo|g0F00;36|Noah Codjo-Evora|00000;46|Tim Binder|00000~124@G30|Patrick Drewes|x0FNH;33|Alexander Meyer|z0FQJ;1|Gregor Kobel|t1xQH;31|Silas Ostrzinski|n0FSG;D5|Ramy Bensebaini|v02IC;3|Waldemar Anton|u0FIG;26|Julian Ryerson|t1dDG;4|Nico Schlotterbeck|r0FKG;24|Daniel Svensson|o1wDs;22|Kouakou Gadou|j0BNu;39|Filippo Mané|l0QIy;36|Kauã Prates|i0c00;49|Luca Reggiani|i0QN0;47|Miguel Adje|i1x00;42|Jan-Luca Riedl|00000;M23|Emre Can|w0FFG;20|Marcel Sabitzer|w07yx;25|Joey Veerman|s17FB;8|Felix Nmecha|q0FKt;17|Carney Chukwuemeka|n07Ix;45|Giannis Konstantelias|n0Hv0;7|Jobe Bellingham|l0xIt;18|Ethan Nwaneri|j0xvp;19|Konstantinos Karetsas|j0Htk;28|Justin Lerma|i0vvi;44|Enzo De Pina Duarte Dos Santos|h0Y00;48|Mussa Kaba|i0FQ0;43|Takato Yamamoto|j0Tys;F9|Serhou Guirassy|u0IIC;14|Maximilian Beier|o0FDs;21|Fábio Silva|o1iFu;41|Mathis Albert|h1Dy0;40|Samuele Inácio|i0QA0~268@G21|Tobias Sippel|C0FDz;33|Daniel Batz|z0FKH;1|Moritz Nicolas|t0FNH;23|Jan Olschowsky|p0FDz;D4|Kevin Diks|u0ODt;6|Kou Itakura|t0TIz;14|Daiki Hashioka|r0TDt;29|Joe Scally|n1DDz;22|Yukhym Konoplia|r1EAt;48|Lion Schweers|u0FII;2|Fabio Chiarodia|l0QFz;20|David Herold|n0FFz;26|Lukas Ullrich|m0FAo;5|Jan Leszczynski|j1hDr;M7|Kevin Stöger|x07vt;9|Franck Honorat|u0BAp;10|Florian Neuhaus|t0FFt;25|Robin Hack|s0Fvo;16|Philipp Sander|s0FFx;17|Jens Castrop|n1tyw;38|Hugo Bolin|n1wyj;47|Zento Uno|n0Tvs;8|Enzo Leopold|q0Fvt;34|Mathieu Nguefack|i0F00;36|Wael Mohya|h0Fvk;27|Fritz Fleck|j0Ft0;F11|Tim Kleindienst|v0FNE;3|Isac Lidberg|s1wFD;19|Nicolas Kühn|q0Fvt;18|Shuto Machino|r0TFB;35|Josiah Kaled Uwakhonye|00000;39|Iaia Manco Danfa|00000~125@G33|Jens Grahl|C0FNH;1|Noah Atubolu|o0FKy;40|Kauã Santos|n0cQE;39|Amil Siljevic|j0FIy;D22|Timothy Chandler|A1DID;4|Robin Koch|u0FNE;3|Lilian Brassier|r0BFy;34|Nnamdi Collins|m0FIB;26|Keita Kosugi|k0Tti;2|Elias Baum|l0FAx;5|Otávio|l0cN0;37|Jeremiaha Maluze|m0FN0;53|Julian Etse|k0F00;M27|Mario Götze|y0Fvu;20|Ritsu Doan|s0Ttp;25|Raphael Onyedika|p1aDy;8|Farès Chaïbi|o02Do;15|Noël Aséko|l0Fys;42|Can Uzun|l1CFD;6|Oscar Højlund|l0tDw;31|Love Arrhov|i1wy0;23|Niko Iličević|00000;F44|Jessic Ngankam|q0FDD;9|Jonathan Burkardt|q0FAw;7|Ansgar Knauff|o0FAt;11|Younes Ebnoutalib|n0FKC;29|Ayoube Amaimouni|m15yp;35|Malik Pimpong|i0t00~3841@G1|Finn Dahmen|s0FFz;22|Nediljko Labrovic|r0rQH;48|Tom Wisbereit|j0F00;D6|Jeffrey Gouweleeuw|z17ID;27|Marius Wolf|v0FIB;5|Chrislain Matsima|o0BNB;7|Seol Young-Woo|s1tDs;2|Calvin Brackelmann|r0FQG;35|Juma Bah|k1qQz;40|Noahkai Banks|k1DNM;16|Hennes Behrens|l0Fvp;M20|Alexis Claude-Maurice|s0Bvi;14|Yannik Keitel|q0FFD;4|Han-Noah Massengo|p0Byp;19|Robin Fellhauer|s0FDu;32|Fabian Rieder|o1xyt;18|Tim Breithaupt|o0FNt;21|Arijon Ibrahimovic|k0Fvo;30|Anton Kade|m0FFs;10|Mert Kömür|l0FDx;8|Klaus Suso|l0FID;38|Loris Husic|i07I0;37|Tim Schnitzer|i0F00;F11|Michael Gregoritsch|w07NL;15|Steve Mounié|w09KD;9|Rodrigo Ribeiro|l1iFs;23|Faik Sakar|i0Fyk;39|Uchenna Ogundu|k1aI0~122@G20|Ron-Robert Zieler|B0FIB;1|Marvin Schwäbe|v0FKG;44|Matthias Köbbing|t0FQN;21|Martin James|i0B00;D24|Luka Lochoshvili|s0EKD;3|Borna Sosa|s0rIy;4|Timo Hübers|u0FKC;14|Gideon Mensah|s0Gyp;28|Sebastian Sebulonsen|q1dIy;33|Rav van den Berg|m17Ku;2|Joel Schmied|s1xID;22|Jahmai Simpson-Pusey|l0xIy;38|Luis Magnus Stapelmann|00000;46|Assad Kotya-Fofana|00000;M6|Ellyes Skhiri|v1BFt;37|Linton Maina|r0Ftp;17|Alessio Castro-Montes|t08vn;5|Tom Krauss|p0FDs;8|Ísak Jóhannesson|n0NAs;29|Jan Thielmann|o0Fys;10|Said El Mala|k0FDs;23|Paul Okon-Engstler|l06FD;31|Gil Neves|i1i00;39|Jonathan Friemel|00000;F7|Luca Waldschmidt|u0FAt;9|Ragnar Ache|s0FDB;27|Thijs Dallinga|q17Au;30|Marius Bulter|x0FIE;15|Imad Rondic|r00KD;47|Mikey Moore|j0xAu;11|Reigan Heskey|i0xDu;19|Malek El Mala|l0FNu~127@G1|Daniel Heuer Fernandes|y1iIB;12|Sander Tangvik|o1dNz;41|Fernando Dickes|j0FNI;D28|Miro Muheim|s1xDx;23|Jordan Torunarigha|t1aKz;33|Sebastiaan Bornauw|r08KB;44|Mario Vuskovic|p0rIz;17|Warmed Omari|q0BIt;3|David Møller Wolfe|o1dFy;7|Zakaria El Ouahdi|o15qo;39|Joel Agyekum|l0FFy;37|Louis Lemke|h0F00;43|Shafiq Nandja|j0F00;48|Jason-Dean Bissi Mouelle|00000;M20|Fabio Vieira|q1iqe;18|Bakery Jatta|s0DDy;6|Albert Sambi Lokonga|r08Dn;24|Nicolás Capaldo|s04yt;10|Immanuel Pherai|p1vvt;11|Albert Grønbaek|p0tvk;21|Nicolai Remberg|q0FIH;4|Bilal Nadir|n15tk;5|Martin Adeline|n0BAj;22|Kofi Amoako|l0FFx;F15|Yussuf Poulsen|w0tND;27|Patson Daka|s1JDr;9|Terem Moffi|r1aIH;19|Otto Stange|j0FFC;38|Alexander Røssing-Lelesiit|j1dtk;46|Kelvin Ojo|00000;47|Jannes Von Diczelski|00000~2950@G1|Alexander Schwolow|y0FKD;27|Robin Zentner|w0FNQ;40|Maximilian Kinzig|n0F00;D16|Stefan Bell|z0FNH;21|Danny da Costa|x0FIH;31|Dominik Kohr|w0FDx;30|Silvan Widmer|x1xDx;4|Stefan Posch|t07KC;2|Phillipp Mwene|w07qm;19|Anthony Caci|t0BDw;48|Kacper Potulski|j1hQE;3|Fabio Gruber|o1fIo;47|Rael-Tshimbela Nakuzola|00000;M7|Lee Jae-Sung|y1tAp;10|Nadiem Amiri|u0FAu;15|Lennard Maloney|r1DII;5|Eric Martel|o0FIB;8|Paul Nebel|o0Fqm;24|Sota Kawasaki|p0Tto;20|Otto Ruoppi|k0A00;6|Kaishu Sano|p0Tvn;F23|Sheraldo Becker|v1vAx;9|Phillip Tietz|t0FKG;26|Silas Katompa-Mvumpa|s0pIC;11|Ransford-Yeboah Königsdörffer|p0GDy;17|Benedict Hollerbach|p0FAB;39|Alynho Haïdara|i00K0~11420@G1|Ørjan Nyland|A1dNJ;25|Leopold Zingerle|w0FFy;26|Maarten Vandevoordt|o08Nz;D4|Willi Orbán|y0MFH;16|Lukas Klostermann|u0FIH;39|Benjamin Henrichs|t0FDy;22|David Raum|s0FAu;17|Ridle Baku|s0Fvs;3|Maxime Estève|o0BNH;23|Castello Lukeba|n0BDt;35|Max Finkgrafe|m0FDx;2|Abdoul Koné|l0BNz;M14|Christoph Baumgartner|r07At;13|Nicolas Seiwald|p07Az;20|Rocco Reitz|o0Fvu;7|Antonio Nusa|l1dDx;21|Neil El Aynaoui|p15Fz;6|Ezechiel Banzuzi|l17Kz;8|Assan Ouédraogo|k0FKD;30|Andrija Maksimovic|j1pDp;47|Viggo Gebel|j0Fvo;37|Benno Kaltefleiter|i0FI0;31|Toni Stefan Langsteiner|00000;F28|Christopher Nkunku|t0Byo;11|Johan Bakayoko|n08yw;40|Rômulo|o0cNy;10|Brajan Gruda|m0Fyp;9|Marc Guiu|k1uIC;27|Tidiam Gomis|k0BDr;45|Samba Konate|h0BI0~126@G21|Florian Müller|t0FKH;24|Jannik Huth|w0FFz;1|Mio Backhaus|m0FNC;D5|Anthony Jung|z0FFD;28|Matthias Ginter|w0FKG;17|Lukas Kübler|y0FDt;30|Christian Günter|x0FDD;3|Philipp Lienhart|u07ID;29|Philipp Treu|q0Ftr;37|Max Rosenfelder|n0FFw;33|Jordy Makengo|p0BKy;27|Berkay Yilmaz|l1Cyo;43|Ifechukwu Ogbus|k1xFD;M32|Vincenzo Grifo|x0QAw;8|Maximilian Eggestein|t0FAu;19|Niklas Beste|r0Fvm;23|Florent Muslija|s00tk;6|Patrick Osterhage|q0FDu;14|Yuito Suzuki|p0Tvr;16|Yannick Engelhardt|p0FDt;20|Rihito Yamamoto|o0Tyt;39|Rouven Tarnutzer|j1xA0;F9|Lucas Höler|w0FDD;31|Igor Matanovic|n0rNJ;42|Keisuke Goto|l0TKp;7|Derry Scherhant|o0FFy;22|Cyriaque Irié|l0eFH;40|Mateo Zelic|00000~3307@G1|Markus Schubert|s0FID;15|Nahuel Nicolas Noll|n0FKu;31|Florian Pruhs|k0FKE;D20|Felix Götze|s0FFz;33|Marcel Hoffmeier|r0FDy;17|Laurin Curda|p0FFD;22|Mattes Hansen|m0FDx;21|Jano Horst|o0FAy;3|Jonah Sticker|m0FA0;4|Nyamekye Awortwie-Grant|q0F00;25|Tjark Scheller|o0FNE;46|Tristan Zobel|n0FNw;2|Ruben Müller|l0Fy0;29|Clemens Lippmann|00000;M6|Tom Baack|r0FFy;23|Raphael Obermair|u1gDx;26|Sebastian Klaas|s0FAn;7|Oliver Batista Meier|p0FAt;5|Santiago Castaneda|m1DIt;28|Laurin Ulrich|l0FAw;44|Timur Gayret|s0Fvt;8|Luka Djuric|n1pyt;24|Niklas Mohr|m0Fy0;F11|Sven Michel|A0Fyy;27|Steffen Tigges|s0FNJ;9|Rayan Philippe|q0BDy;18|Marvin Pieringer|r0FKB;40|Gabriel Vidovic|n0rAu;30|Stefano Marino|m0FFy;38|Deniz Zeitler|j0FA0;32|Lasse Eickel|i0FI0;19|Albert Millgramm|m0F00~10388@G1|Frank Lehmann|B0FNy;28|Tim Boss|x0FFy;20|Nicolas Kristof|q07FH;12|Elias Etringer|00000;D30|Jan Gyamerah|v0GDy;31|Maximilian Rohr|v0FNE;3|Florian Le Joncour|v0BND;2|Nicholas Mickelson|r1zyp;21|Lasse Günther|n0FAD;26|Luca Sirch|r0FFz;43|Felix Keidel|n0Fyp;19|Lukas Finn Pinckert|q0FFD;4|Luis Seifert|m0FIy;M24|Luca Schnellbacher|w0FAw;6|Amara Conde|t0Ftn;8|Lukasz Poreba|q1hyw;7|Maurice Krattenmacher|l0FAu;10|Noah Darvich|k0FDt;40|Francis-Ikechukwu Onyeka|j0FIt;17|Frederik Schmahl|n0FDt;F16|Luca Pfeiffer|u0FQR;9|Noel Futkeu|o0FDw;25|Lukas Petkov|q0dDw;29|Tom Zimmerschied|s0FAo;39|Cole Campbell|k1Dqo;42|David Mokwa|m0BAB;15|Raif Adam|l0F00~133@G22|Kevin Müller|z0FKN;1|Loris Karius|x0FIH;36|Johannes Siebeking|k0F00;D5|Timo Becker|t0FKG;8|Robin Gosens|w0FDw;25|Nikola Katic|u0bNJ;39|Maximilian Wöber|s07IG;4|Hasan Kurucay|t1CIG;17|Adrian Gantenbein|p1xDy;33|Vitalie Becker|l0Fyr;43|Mert Can Ayhan|k1CKz;45|Mika Khadr|k0F00;M14|Janik Bachmann|u0FQD;27|Finn Porath|t0FAs;6|Ron Schallenberg|s0FFu;21|Dejan Ljubicic|t07It;29|Junior Dina Ebimbe|q0gDw;24|Adil Aouchiche|o02As;13|Satoshi Tanaka|o0Tvt;23|Soufian El-Faouzi|o15yo;40|Edion Gashi|k0000;38|Luca Vozar|j0F00;F9|Moussa Sylla|r10Ap;10|Edin Dzeko|E0bNz;19|Kenan Karaman|w1CID;7|Hwang Hee-Chan|u1tyx;11|Bryan Lasme|s0BQO;20|Junior Adamu|p07Dy;15|Emil Höjlund|l0tKH;35|Jean-Paul N'Diaye|00000~7911@G1|Oliver Baumann|A0FIC;37|Luca Philipp|q0FND;36|Lúkas Petersson|m0NNL;D34|Vladimír Coufal|y0svw;13|Bernardo|v0cFw;28|Koki Machida|t0TKD;5|Ozan Kabak|q1CIG;15|Valentin Gendrey|q0Byu;21|Albian Hajdari|n00Iz;22|Alexander Prass|p07Ds;2|Robin Hranác|q0sKC;39|Mats Rots|k17Fp;29|Natnael Abraha|i0Fy0;47|Valentin Lässig|n0Fyw;4|Sean Dulic|00000;40|Tristan Spranger|00000;M52|Klaus Gjasula|A01KE;18|Wouter Burger|p17KD;8|Patrick Wimmer|p07Dx;20|Bambasé Conté|n0FDw;7|Leon Avdullahu|m00Fy;16|Luis Engelns|j0FIt;17|Nathan De Cat|i08KG;32|Cajetan Lenz|k0FKz;45|Juan Tiago Esteban Poller|00000;41|Oskar Hencke|00000;F27|Andrej Kramaric|z0ryt;10|Adam Hlozek|o0sID;19|Tim Lemperle|o0FIy;11|Fisnik Asllani|o00KB;14|Adam Daghim|l0tIz;9|Max Moerstedt|k0FNx;46|Jykese Fields|00000;55|Muhammed Yasin Batuhan Zor|00000;49|Lion Wagenbach|00000~134@G1|Fabian Bredlow|v0FKH;33|Marius Funk|u0FIH;46|Stefan Drljaca|r0FNI;41|Dennis Seimen|l0FKI;D7|Maximilian Mittelstädt|t0FAr;23|Dan-Axel Zagadou|r0BQJ;24|Jeff Chabot|s0FQO;4|Josha Vagnoman|p0FKJ;20|Leonidas Stergiou|o1xAu;3|Ramon Hendriks|p17ID;22|Lorenz Assignon|q0BAx;2|Ameen Al Dakhil|o08IB;14|Luca Jaquez|n1xIz;29|Finn Jeltsch|k0FIG;37|Maximilian Herwerth|k0FKs;47|Yanik Spalt|j07v0;M21|Grischa Prömel|v0FAu;16|Atakan Karazor|u1CKw;28|Nikolas Nartey|q0tIC;10|Chris Führich|s0FAt;6|Angelo Stiller|p0FDx;11|Bilal El Khannouss|m15Ap;43|Jarzinho Malanga|k0Fyz;39|Ertugrul Yigit|h0F00;F9|Ermedin Demirovic|s0bFD;26|Deniz Undav|u0FyG;18|Jamie Leweling|p0FFG;8|Tiago Tomás|o1iAo;17|Dzenan Pejcinovic|l0FIy;44|Leo Sauer|k1rDt;31|Justin Diehl|m0Fvn~137@G25|Markus Kolke|A0FIJ;30|Alexander Schlager|u07Dz;1|Karl Hein|o0zNG;37|Stefan Smarkalev|j0dID;D8|Mitchell Weiser|w0Fyp;4|Niklas Stark|v0FKH;32|Marco Friedl|s07IC;5|Amos Pieper|s0FNG;27|Felix Agu|r1aAn;2|Olivier Deman|q08At;3|Oskar Wójcik|n1h00;13|Arthur|n0ctp;16|N'Diaye Moussa|o1oAo;33|Mick Schmetgens|j0FKE;36|Mats Heitmann|k0FQ0;M6|Jens Stage|u0tIB;15|Ludovit Reis|q17yy;14|Senne Lynen|r08Fz;44|Youri Regeer|n17yo;28|Skelly Alvero|o0BXM;20|Chuki|m1utj;23|Dariusz Stalmach|k1hDu;34|Darwin Kaan Soylu|00000;F10|Niclas Füllkrug|x0FID;26|Cedric Itten|t1xKD;17|Marco Grüll|s07Dt;18|Eren Dinkci|o1CIp;9|Keke Topp|m0FNB;11|Justin Njinmah|q0FDu;29|Salim Musah|k0FSD;19|Kenny Quetant|k0B00;38|Paul Bright Max Erevbenagie|00000~172@G1|Paul Nardi|w0BIx;23|Mamadou Diop|q12XO;37|Louis Mezerette|k0B00;D43|Mohamed Coulibaly|C0Bys;4|Axel Tuanzebe|t0pFu;93|Sekou Fofana|n0Byy;20|Sinaly Diomande|p0RDt;29|Marvin Senaya|p0GAw;22|Fredrik Oppegard|o1dvn;24|Bryan Okoh|n1xIH;27|Lamine Sy|o0Bqk;92|Clément Akpa|p0BAo;15|Christ Makosso|m0oNE;32|Rayan Mandengue|k0g00;13|Telli Siwe|l0B00;35|Elikya Legros|i0B00;38|Alvin Petit Dol|k0BK0;45|Salimou Danfakha|00000;M6|Assane Dioussé|t1ovo;21|Romain Faivre|s0BAu;8|Naouirou Ahamada|o0BDt;17|Pierre Ekwah|o0BIz;5|Kévin Danois|m0BDs;46|Arthur Piedfort|l08Fp;77|Aristide Zossou|l00yp;36|Tidiane Devernois|j0BA0;41|Yvan Zaddy|k0000;34|Lamfia Dioubaté|j0B00;F10|Danny Namaso|q0gDx;9|Cameron Archer|o0xAs;3|Remy Labeau Lascary|n0BDs;49|Wei Xiangxin|i00yw;31|Ryan Rodin|k0BN0;44|Mamoudou Cissokho|i0B00;47|Youssef Khoudda|00000~174@G1|Lukas Hradecky|B0AND;16|Philipp Köhn|s1xKz;40|Jules Stawiecki|j0BFz;60|Loïc Tiamuna Lubaki|00000;D15|Eric Dier|w0xID;4|Jordan Teze|r17Do;22|Mohammed Salisu|r0GKC;2|Vanderson|p0ctt;20|Názinho|n1iys;13|Christian Mawissa|l0BFx;72|Sadibou Sané|m1oFw;52|Melvin Gomes Da Veiga|00000;M8|Lamine Camara|m1otk;18|Takumi Minamino|v0Tto;10|Aleksandr Golovin|u1lyo;28|Mamadou Coulibaly|m0BAu;6|Denis Zakaria|u1xKw;37|Edan Diop|m0Btn;17|Stanis Idumbo|l08qf;44|Samuel Nibombé|j08SD;49|Ilane Touré|k0BA0;19|Pape Cabral|j0B00;41|Aymen Assab|00000;47|Safouane Benzahra|00000;46|Anis Soubeir|00000;F9|Folarin Balogun|p1Dym;31|Ansu Fati|o1uym;14|Mika Biereth|n0tIo;11|Matthis Abline|n0Bvn;29|Paris Brunner|k0FFz;7|Mathys Detourbet|j0B00;48|Ilies Belmokhtar|00000~7868@G1|Anthony Lopes|A1iDB;16|Melvin Zinga|o0oIz;40|Oumar Pona|k10Iy;50|Ianis Sacko|00000;D21|Jordan Lefort|x12DB;2|Carlens Arcus|u0KAu;27|Lilian Raolisoa|q0Byp;17|Joseph Kalulu Kyatengwa|m0Byp;20|Marius Louãr|j0BAp;4|Ousmane Camara|n10SJ;34|Maël Gernigon|h0B00;M8|Branco van den Boomen|v17Iu;93|Haris Belkebla|w02yo;6|Louis Mouton|o0BIu;14|Yassin Belkhdim|o15vp;24|Emmanuel Biumla|l0BFu;26|Anthony Bermont|l0Bv9;36|Bané Diatta|i0B00;37|Jules Bouffandeau|00000;F18|Jim Allevinah|v0Ctn;19|Amine El Ouazzani|p15Ij;7|Mamadou Simbakoli|o0jIy;10|Amine Sbaï|q15vs;9|Prosper Peter|j0By0;11|Harouna Djibirin|k0gv0;35|Mamadou Diallo|00000~6997@G49|Romain Cagnon|t0BNE;1|Egil Selvik|t1dNJ;30|Mathieu Patouillet|m0BIu;16|Noé Poillion|00000;D70|Kenny Lala|z0Byy;4|Gautier Lloris|v0BKH;5|Brendan Chardonnet|v0BAt;2|Bradley Locko|o0BAt;20|Luc Zogbe|l00yp;71|Raphaël Le Guen|k0BQD;18|Justin Bourgault|l0BFz;34|Evan Mailly|00000;M29|Lucas Tousart|t0BFD;8|Hugo Magnetti|s0BAu;13|Joris Chotard|p0Byp;6|Mamady Diambou|o10vo;23|Kamory Doumbia|n10q9;7|Joseph Nonge|l08Dp;F19|Ludovic Ajorque|w0BSM;17|Mama Baldé|v0Jvo;10|Giovani Versini|m0B00;9|Pathé Mboup|n1ov0;11|Noah Edjouma|l0BAt;21|Ibrahim Kanté|j0BKD;39|Djylian N'Guessan|i0BAu;32|Mathis Lainé|j0B00;33|Enzo Monchatre|00000~3236@G40|Alex Teixeira|j0Bto;93|Gauthier Gallon|x0BFy;77|Lionel Mpasi|w0pDt;16|Arnaud Bodart|s08Fz;D23|Vincent Sasso|z0BKE;5|Ahmed Touba|s02KB;15|Ayumu Seko|q0TFB;32|Timothee Pembélé|o0BDz;12|Elias Jelert|n0tqi;29|Stephan Zagadou|i0BF0;97|Mouhamed N'Diaye|l1oDp;20|Djibril Ouziad|00000;35|Bocar Wade|00000;M14|Rassoul Ndiaye|o1oyp;7|Amir Richardson|o15Sy;21|Mathéo Bodmer|m0Byp;17|Kaito Mizuta|q0TDr;6|Junior Mwanga|n0BDz;26|Simon Ebonog|m0BA0;44|Ismail Bouneb|k0BDw;78|Daren Mosengo|k0BIs;24|Guy Zohouri|j0BFu;33|Louis Moussier|k0Bv0;34|Thomas Rousseau|i0B00;F25|Mbwana Samatta|x1yDx;9|Josh Maja|r1aAy;10|Félix Mambimbi|p1xqo;19|Joan Tincres|k0BI0;30|Sota Nakamura|o0Toj;38|Rayan Fofana|k0BDt;27|Enzo Koffi|k0B00;33|Hakim Dongopandji|00000~2697@G98|Nicolas Kocik|s0BN0;1|Ewan Hatfout|q0B00;55|Augustin Delbecque|o0B00;D19|Djibril Sidibé|y0BDr;17|Samuel Yohou|z0BKH;18|Lucas Buades|s0BAt;76|Yasser Larouci|p02vo;16|Raúl Torrente|p1uNy;22|Lucas Calodat|o0Bqj;26|Rayan Bamba|m0B00;5|Harold Voyer|t1100;21|Théo Eyoum|o0B00;15|Noa Boissé|k0B00;12|João Almeida|k0c00;F23|Daouda Traoré|k1000;M6|Edwin Quarshie|v0G00;8|Alexandre Lauray|t0Byn;10|Jean Vercruysse|q0B00;29|Lucas Bretelle|o0Bla;27|Martin Rossignol|n0B00;11|Adil Bourabaa|m0B00;36|Lenny Videira|00000;F13|Habib Diallo|v1oFy;9|Antoine Rabillard|v0BAw;25|Dame Guèye|v1o00;14|Louis Mafouta|w0jAw;M7|Brahimi Bilal|q0Byp;F28|Erwan Colas|t0By0;20|William Harhouz|q0BK0;99|Enzo Vágner|k0c00;37|Adnane Hamza Kharroubi|00000~175@G1|Régis Gurtner|D0BDC;16|Mathieu Gorgelin|A0BID;40|Robin Risser|m0BND;60|Ilan Jourdren|i0BFs;D2|Ruben Aguilar|x0Btp;24|Jonathan Gradit|y0BAu;14|Matthieu Udol|u0Byy;20|Jean-Clair Todibo|q0BNH;23|Saud Abdulhamid|r1mtt;3|Maik Nawrocki|p1hFt;13|Jhoanner Chavez|o0vDx;6|Samson Baidoo|m07KG;25|Pierre Ganiou|l0BKz;4|Nidal Celik|k0bND;32|Kyllian Antonio|i0BDu;31|Souleymane Sagnan|l10Ix;M9|Thorgan Hazard|x08vr;21|Amadou Haidara|s10vs;27|Michaël Cuisance|r0BAt;8|Yassine Titraoui|n02qp;5|Andrija Bulatovic|j14Ar;38|Mezian Soares|h1i00;34|Leopold Joursky|00000;F10|Florian Thauvin|x0Byp;37|Moussa Diarra|q10Ft;7|Florian Sotoca|A0BIx;11|Odsonne Édouard|s0BID;22|Michal Skoras|q1htj;19|Abdallah Sima|p1oIy;28|Junior Kadile|n0BDt;29|Franjo Ivanovic|n0rFH~166@G1|Berke Özer|q1CKt;12|Orlando Gill|q1eSB;50|Thomas Sajous|i0BI0;40|Zadig Lanssade|i0BN0;D24|Calvin Verdonk|t0Ovo;15|Romain Perraud|t0Bto;23|Tanguy Nianzou|o0BID;3|Nathan Ngoy|n08Dy;4|Alexsandro|r0cKC;22|Tiago Santos|o1ivn;2|Loun Srdanovic|k1xAr;26|Isaac Cossier|k0BNy;38|Maxima Goffi|i0BD0;M21|Benjamin André|A0BAw;6|Nabil Bentaleb|w02Iw;14|Maurits Kjaergaard|n0tNx;10|Hákon Haraldsson|n0Nyt;17|Ngal'ayel Mukau|m0pFy;8|Ethan Mbappé|j0BAp;F9|Olivier Giroud|E0BNL;28|Gaetan Perrin|u0Bqj;18|Ayase Ueda|s0TDw;11|Osame Sahraoui|p15qk;7|Dilane Bakwa|o0BAu;19|Basar Önal|m1Ct0;29|Hamza Igmane|o15yx;35|Soriba Diaoune|j0Btb;33|Matah Yondjio|j0g00;43|Yéli Traoré|00000~273@G1|Benjamin Leroy|B0BDu;38|Yvon Mvogo|w1xKH;21|Bingourou Kamara|u1oQM;D5|Formose Mendy|x0JFz;2|Alec Georgen|s0Bto;3|Montassar Talbi|s1BKz;95|Isaak Touré|n0BZR;30|Srdjan Kuzmic|m1sDu;32|Nathaniel Adjei|o0GK0;20|Dembo Sylla|o0Ivs;77|Panos Katseris|p0HI0;55|Nosa Obaretin|n0QN0;43|Arsène Kouassi|m0ey0;M17|Jean-Victor Makengo|s0Byu;7|Bandiougou Fadiga|p0Byu;8|Noah Cadiou|s00KD;72|Noah Mbamba|l08Iu;11|Théo Le Bris|o0Bqk;62|Arthur Avom|l0gtj;33|Gabin Bernardeau|k0BAu;23|Daniel Semedo|n1i00;F15|Tosin Aiyegun|s09yu;19|Souleymane Faye|n1oyp;10|Isak Jensen|m0tFL;18|Ibrahima Baldé|n0BFx;M9|Mohamed Bamba|m0Byk;F42|Mamadou Koné|k0000;31|Samir Said Haribou|00000~167@G50|Lassine Diarra|o10DC;1|Dominik Greif|t1rSC;40|Rémy Descamps|u0BNt;25|Justin Bengui Joao|l0BKw;30|Yvann Konan|j0000;35|Matthias Da Silva|j1i00;D3|Nicolás Tagliafico|y04tk;19|Moussa Niakhaté|u1oKC;22|Clinton Mata|y03As;16|Abner|q0cDu;21|Ruben Kluivert|p17Ip;20|Felix Bacher|q07KC;76|Mohamed Ouédraogo|n0eD0;13|Zachary Athekame|l1xAt;85|Noham Kamara|j0BFw;37|Steeve Kango|j0B00;38|Angel Daniel Garcia|00000;M8|Corentin Tolisso|w0BAB;2|Mads Bidstrup|p0tvu;23|Tyler Morton|o0xDu;6|Tanner Tessmann|p1DIG;10|Pavel Sulc|p0syu;99|Noah Nartey|l0tAp;18|Khalis Merah|j0By0;46|Tiago Manuel Gonçalves Silva|j1i00;33|Cluver Sambi Mbungu|00000;F11|Keito Nakamura|q0TAt;17|Loïs Openda|q08yu;7|Ernest Nuamah|n0Gyr;24|Julien Duranville|k08tn;26|Kail Boudache|k0B00;32|Alejandro Rodríguez|i0xA0;45|Rémi Himbert|i0By0;44|Adil Hamdani|h0B00~176@G12|Jeffrey de Lange|s17Kz;92|Théo Vermot|t0BKu;40|Jelle Van Neck|m08Ip;41|Ibrahim Gomis|l15Vz;D33|Emerson|w0Qvj;25|Ulisses Garcia|u1xDt;13|Derek Cornelius|t0hIG;21|Nayef Aguerd|u15Kz;4|CJ Egan-Riley|n0xDp;18|Bamo Meïté|p0RDu;46|Alexi Koum|k0BAr;80|Mathis Clement|k0B00;61|Rayan Bang Na|j0BI0;66|Anis Doubal|k1B00;76|Hilan Slimani|k0B00;74|Kelyann Bezahaf|k0200;45|Mohamed Lamine Baradji|00000;M19|Geoffrey Kondogbia|x0jIz;23|Pierre-Emile Højbjerg|v0tFD;77|Amine Harit|t15An;7|Angel Gomes|q0xob;8|Himad Abdelli|r02FB;6|Tochukwu Nnadi|n1av0;42|Nouhoum Kamissoko|l10D0;F11|Neal Maupay|u0Bto;9|Amine Gouiri|q02Az;22|Timothy Weah|q1DDm;29|Faris Moumbagna|q0gFx;14|Igor Paixão|q0cok;48|Keyliane Abdallah|k0BFr;43|Tadjidine Mmadi|j0BAg;84|Ugo El Kadmiri|j1w00;44|Antoine Dominique Henri Valero|00000~2502@G23|Yehvann Diouf|r1oIt;77|Teddy Boulhendi|p02FC;60|Martin Ponsot|00000;D92|Jonathan Clauss|y0Byo;5|Mohamed Abdelmoneim|r0wDu;2|Ali Abdi|w1Byy;27|Niels Nkounkou|q0BDu;36|Alidu Seidu|q0Gts;33|Antoine Mendy|m1oIu;64|Moïse Bombito|q0hKD;84|Hamza Koutoune|k15yi;M28|Axel Witsel|B08FC;8|Morgan Sanson|w0BAt;19|Laurent Abergel|x0BFk;22|Issiaga Camara|l0Ivk;7|Gauthier Hein|u0Bqk;55|Youssouf Ndayishimiye|s0fDy;10|Sofiane Diop|q15vk;6|Hicham Boudaoui|r02vg;99|Salis Abdul Samed|q0Gyo;39|Djibril Coulibaly|i0Btw;87|Everton Pereira|j0Bvj;35|Xavier Junior Mandza Tsiendi|00000;34|Nassim Laarej|00000;38|Aboulaye Camara|00000;F21|Isak Jansson|o1wv0;29|Nathan N'Goumou|q0gDp;11|Elye Wahi|n0RDt;9|Mohamed Amoura|q02qg;44|Zoumana Diallo|l0BF0;41|Djelan Morana|00000~6851@G1|Kevin Trapp|A0FID;16|Obed Nkambadio|n0BKG;50|Ibrahim Meïté|00000;D14|Hamari Traoré|y10vj;28|Thibault De Smet|s08Dk;5|Moustapha Mbow|q1oNt;31|Samir Chergui|r02Fy;6|Otavio|o0cIy;25|Yoan Koré|m0BIu;42|Diego Coppola|m0QNy;19|Nhoa Sangui|k0Byn;3|Emmanuel Mbemba|i0By0;M4|Vincent Marchetti|t0BAp;33|Pierre Lees-Melou|x0BFo;20|Maxime López|t0Boe;10|Ilan Kebbal|s02qf;17|Adama Camara|u0BQH;8|Zabi Gueu|k00Kz;23|Rudy Matondo|i0BA0;F27|Moses Simon|v1aom;93|Jonathan Ikoné|s0Bvn;11|Jean-Phillipe Krasso|t0RIz;9|Lassine Sinayoko|q10FB;7|Pablo Pagis|n0BAp;15|Luca Koleosho|m0Qvo;18|Omar Sissoko|k0Bvp~160@G39|Matvei Safonov|r1lNC;30|Lucas Chevalier|p0BIy;16|Alessandro Longoni|i0Q00;80|Adam Mouak|00000;90|Arthur Bar|00000;D5|Marquinhos|w0cDy;12|Lucas Digne|x0Byt;21|Lucas Hernández|u0BDy;2|Achraf Hakimi|s15Ay;51|Willian Pacho|p0vIB;25|Nuno Mendes|o1iAp;6|Illia Zabarnyi|o1EIz;4|Lucas Beraldo|n0cFy;42|David Boly|h0B00;M8|Fabián Ruiz|u1uIp;17|Vitinha|q1itj;11|Maghnes Akliouche|o0BDp;33|Warren Zaïre-Emery|k0Byo;87|João Neves|m1ivm;24|Senny Mayulu|k0BDo;27|Dro Fernández|i1uDo;46|Younes Idder|00000;F10|Ousmane Dembélé|t0Byn;9|Ferran Torres|q1uDz;7|Khvicha Kvaratskhelia|p0EDw;14|Désiré Doué|l0BAy;22|Mika Godts|l08vp;47|Quentin Ndjantou|j0BDD~169@G30|Brice Samba|w0BIJ;16|Nicolas Lemaitre|t0BID;60|Kilian Belazzoug|k02S0;D14|Bryan Reynolds|p1DFx;24|Anthony Rouault|p0BFx;4|Charlie Cresswell|o0xIt;26|Quentin Merlin|o0Bvo;18|Mahamadou Nagida|l0gvt;48|Abdelhamid Aït Boudlal|k15Ky;5|Gonçalo Oliveira|k1iDu;M28|Adrien Thomasson|w0Bvs;95|Przemyslaw Frankowski|v1hvp;21|Valentin Rongier|v0Btn;17|Sebastian Szymanski|r1hvf;45|Mahdi Camara|s0Byt;6|Djaoui Cissé|m0BIt;|Ayanda Sishuba|l08qg;F10|Ludovic Blas|s0BAp;70|Arnaud Nordin|s0Bqp;11|Mousa Al-Tamari|t0Uyp;22|Boulaye Dia|u1oAu;90|Issa Soumaré|q1oDy;9|Esteban Lepaul|q0Byr;12|Eliezer Mayenda|l1uAu;65|Henrick Do Marcolino|k0Byj;35|Elias Legendre|i0vyw~180@G1|Filip Jørgensen|o0tNE;12|Milosz Piekutowski|k1hIC;60|Gabriel Kerckaert|j0B00;D31|Karim Coulibaly|j0FKu;6|Ismael Doukoure|n0BDw;15|Mateo Del Blanco|n04qo;24|Lucas Høgsberg|k0tDo;4|Jeyland Mitchell|m0qIC;16|Genesis Antwi|j1w00;36|Oso|n1uDp;|Hermann Diandaga|i0B00;43|Yoann Becker|h0B00;M10|Giovanni Reyna|o1DFy;11|Sebastian Nanasi|o1wyr;14|Dário Essugo|l1iyy;26|Omari Kellyman|l0xKy;8|Maximillian Oyedele|m1hAp;21|Pape Diop|n1oD0;23|Diogo Sousa|k1ivp;29|Samir El Mourabet|l15Is;45|Benjamin Brantlind|i1wDp;28|Tyrese Noubissie|h0B00;F14|Sékou Mara|o0BDt;20|Martial Godo|n0xqg;7|Samuel Amo-Ameyaw|k0xvj;9|Joaquín Panichelli|o04FC;17|Deivid Washington|l0cIt;40|Conrad Harder|l0tFr;34|Yaya Diémé|j1o00;80|Gessime Yassine|l15tb;19|Fabio Baldé|l1iDu;37|Ghianny Kodia|j0Byo;30|Jacobo Ortega Conde|00000~179@G16|Guillaume Restes|l0BIC;60|Mathys Niflore|j0BIt;40|Naime Said Mchindra|l0BF0;1|Théo Collin|00000;D3|Mark McKenzie|r1DDD;2|Rasmus Nicolaisen|t0tKB;19|David Odogu|k0FKD;12|Christ Tapé|k0000;94|Ismail Diallo|n0B00;5|Seny Koumbassa|j0BI0;44|Gaetan Bakhouche|l0BF0;M31|Niklas Schmidt|s0FDI;15|Aron Donnum|s1dyt;23|Cristian Cásseres Jr.|q1Hvo;17|Abu Francis|p0GDk;8|Thomas Jørgensen|l0typ;14|Niko Sigur|n0hAx;18|Mathis Amougou|k0Byk;22|Rafik Messali|n02yt;6|Alexis Vossah|i0BAo;F13|Jacen Russell-Rowe|o0hDt;20|Casper Tengstedt|q0tDy;9|Santiago Hidalgo|l04vr;7|Julián Vignolo|j04F0;11|Sion Oppong|j1w00;37|Ilyas Azizi|i0Btj;49|Aymen Ammaouch|h0B00~170@G1|Zacharie Boucher|y0BAy;40|Hillel Konaté|v0eDx;33|Patrick Beach|n06KD;D4|Michel Diaz|n0BNH;6|Adrien Monfray|z0BFw;5|Paolo Gozzi Iweru|p0QA0;14|Ismael Boura|q0Bto;2|Lucas Maronnier|q0Btj;44|Yvann Titi|k0BIw;3|Anis Ouzenadji|k0B00;31|Noah Donkor|k0B00;41|Enisio Carneiro|00000;34|Lassana Simakha|00000;M17|Antoine Mille|t0BAr;26|Alexandre Philiponeau|q0BAk;11|Iron Gomis|r0BDm;29|Dermane Karim|m1AN0;F8|Mouhamed Diop|p1DD0;M22|Hugo Picard|n0Boo;10|Merwan Ifnaoui|s0Byj;35|Roman Murcy|k0B00;36|Idrissa Soukouna|00000;F20|Renaud Ripart|x0BAt;23|Timothé Nkada|r0Byo;7|Kandet Diawara|q0IAu;9|Jeremy Le Douaron|s0BIy;37|Christ Batola|h0BI0;39|Yacouba Kone|00000~2052@G34|Hou Sen|B0lKE;22|Jiaqi Han|r0lIB;31|Liu Shaoziyang|m00K0;33|Nureli Abbas|m00Nx;14|Lu Tongyun|i00ND;D4|Li Lei|y0lDx;27|Wang Gang|B0lID;25|Uros Spajic|x1pIC;24|Abduhamit Abdugheni|s0lDy;21|Tze-Nam Yue|s0Lqk;3|He Yupeng|r0lDz;26|Bai Yang|s00KG;5|Guilherme Ramos|t1iKM;30|Fan Shuangjie|l00Iw;47|Deng Jiefu|j00Du;55|Zixiang Luo|00000;M18|Yu Wang|o0lyz;10|Zhang Xizhe|z0lyx;7|Serginho|v0cAE;28|Jeremy Dudziak|v1Bvp;6|Chi Zhongguo|B0lqo;20|Beni N'Kololo|u0BFu;23|Dawhan|u0cyo;37|Cao Yongjing|t00At;8|Aboubacar Konte|p10vo;36|Jia Feifan|p00ys;41|Cheng Xi|i00At;32|Wang Size|h00At;43|Xiaoyu Xia|00000;59|Kangyue Chen|00000;57|Junze Liu|00000;50|Haoran Zhang|00000;F29|Fábio Abreu|x03DD;77|Chadrac Akolo|v0pts;9|Zhang Yuning|t0lFE;17|Yang Liyu|t0lAk;11|Lin Liangming|t0lAw;58|Zicheng Jiang|00000~21355@G32|Liu Dianzuo|A0lKB;1|Tao Jian|p0lFz;15|Ran Weifeng|o00Fn;55|Peng Haochen|l00Fy;D28|Egor Sorokin|v1lND;18|Han Pengfei|x0lKH;22|Li Yang|t0lFE;19|Yangfeng Dong|u0lDu;17|Dongsheng Wang|t00yn;3|Jojo Alexander|r0LDs;2|Hu Hetao|n00to;4|He Yiran|l00Du;59|Wang Ziteng|l00yp;53|Chen Siliang|k00Dt;21|Chen Shihan|l0000;M23|Liao Lisheng|x0lAp;5|Matheus Jussa|u0cDD;10|Rômulo|v0cqu;6|Feng Zhuoyi|B00Du;25|Mirahmetjan Muzepper|z0lDs;16|Ming-Yang Yang|v1xvm;39|Gan Chao|v00yt;29|Mutellip Iminqari|m00Ft;58|Liao Rongxiang|m00to;F11|Wellington Silva|x0ctk;7|Wei Shihao|v0lyk;9|Felipe Sousa|y0cNJ;20|Wang Ziming|u0lIw;27|Behram Abduweli|n00It;24|Tang Chuang|u00IE;45|Ezimet Qeyser|l00Ap;48|Li Moyu|l00vk;52|Shuai Weihao|h00vo~131704@G25|Yeerjieti Yeerzhati|x0lDD;1|Yao Haoyang|k00Ku;31|Wu Zitong|j00IH;D33|Lucão|u0cFJ;6|Jin Pengxiang|A0lIy;32|Michael Ngadeu|A0gKH;38|Ruan Qilong|p00Ay;26|He Xiaoqiang|o00vr;3|Zhang Yingkai|m00Dw;37|Wei Suowei|l00yd;4|Yue Ruijie|j00IB;24|Liu Mingshi|n00At;M10|Ibrahim Amadou|x0BDD;15|Chen Chunxin|s0lyo;8|Li Zhenquan|m00yf;27|Wu Yongqiang|k00vj;16|Zhang Zhixiong|k00ys;21|Liu Jiale|i00yr;F11|Landry Dimata|t08FB;9|George Alexandru Cimpanu|q1kvp;19|Du Yuezheng|l00Fu;17|Ng Yu Hei|k0Lyk;18|Liang Weipeng|o00Ar;7|Xiang Yuwang|m00yu;30|Bai Yutao|j00ti~22537@D20|Liu Wei|x0lFw;G26|Huang Zihao|p00KD;32|Wang Xiao Feng|p00Fy;1|Ge Peng|q00Ix;F2|Mamadou Traore|o10qo;D24|Bi JinHao|z0lKu;33|Cao Haiqing|x0lvo;15|Jiabao Wen|r0lyk;12|Boxuan Feng|t0lDx;6|Yue Song|z00DD;5|Peng Shunjie|j00yk;28|Sun Kangbo|k00Ao;56|Zeng Junhao|l00yr;M9|Pedro Delgado|t1iIx;21|Lu Peng|B0lDw;10|Nicolae Stanciu|x1kqj;7|Luo Jing|x0lAs;8|Zhang Huachen|s0lvo;4|Isnik Alimi|w1bFx;40|Jintao Liao|q00Ak;38|Lü Zhuoyi|p00yf;22|Mao Weijie|l00vj;27|Yang Mingrui|j00Ak;23|Huang Shan|k00la;37|Zhang Chengrui|i00vi;F30|Frank Acheampong|x0Gtf;11|Cephas Malele|w1xFz;44|Feng Jin|x0lys;16|Zhu Pengyu|l00Io;59|Xiao Lirong|l00Dt~8240@G18|Wang Guoming|A0lIB;26|Xu Jiamin|w00NI;33|Shi Chenglong|r00Fw;17|Wang Jinshuai|p00Fu;41|Wang Chaohui|k00Fz;D23|Lucas Varone|x0cNH;2|Iago Maidana|u0cNE;16|Yang Kuo|x00Dy;28|Du Changjie|s0lyz;3|Gerbig Oliver|r0LFE;4|Shinar Yeljan|r00yy;5|Liu Jiahui|p00FC;27|Yixin Liu|p00Dx;40|Zhai Mingwang|k00Iu;M10|Bruno Nazario|v0cvu;6|Wang Shangyuan|x0lFy;21|Chao He|v0lyx;8|Pedro Maranhão|r0ct0;22|Huang Ruifeng|r00An;15|Abraham Halik|p00Fu;13|Abudulam Abdurasul|p00vp;25|Yang Yilin|r00vk;30|Fan Xulin|k00vj;39|Osman Ekber|l00tm;45|Chen Hanyang|j00Fi;F9|Gustavo|w0cID;29|Zheng Dalun|w00qf;24|Yin Congyao|t0lDt;7|Yihao Zhong|u0lyu;11|Nebijan Muhmet|p00vk;46|Ren Minghao|k00Ds~131705@G29|Zhang Yan|t0lKI;21|Han Rongze|x0lKM;13|Xie Jintian|k00DD;16|Wang Tian'ai|i00Iy;D3|Pan Ximing|x0lDy;35|Haoran Li|r00Iz;27|Gao Jiarun|v0lDC;26|Yuan Mincheng|v0lID;5|Dilmurat Mawlanyaz|s0ltp;28|Dong Xu|z00DD;30|Pang Shenghan|k00Fu;37|Jia Zheng|l0800;34|Zhang Hongfu|i00NH;39|Li Shiqi|i00ID;19|Mingyu Wu|00000;M18|Li Tixiang|B0lDt;33|Yinong Tian|z0lAr;15|Felipe|w0cDE;10|Takahiro Kunimoto|t0Tvp;8|Dinghao Yan|s0lAz;36|Tian Deao|p00Fz;F14|Zang Yifeng|x00yk;9|Guy Mbenza|q0oIE;11|Chen Binbin|s0lAE;22|Liu Guobo|r0lIm;47|Jeffinho|q0cyo;17|Tian Yuda|p00KE;7|Ange Kouamé|t0mAC~21910@G28|Mou Pengfei|B00NI;1|Liu Jun|A00IG;43|Mewlan Jappar|p00QE;55|Jiang Yuhan|g00Ie;D33|Jiashen Liu|z00Iz;14|Sun Zheng'ao|w00Dp;4|Yangyang Jin|x0lNL;17|Wang Qiao|v00Au;23|Song Long|B0lAs;16|Li Hailong|u0lAu;3|Liu Junshuai|v0lFz;5|Tash Mustapa|n00FB;26|Nemanja Andjelkovic|t1p00;39|Sirong Li|n00yp;29|Li Suda|m00vj;37|Wei Zixian|l00vf;52|Xinyang Yi|00000;20|Ruicong Gong|00000;M24|Cheuk Pan Ngan|s0Ltm;8|Chuangyi Lin|x0lys;30|Che Shiwei|u0lDt;31|Senwen Luo|x0lIz;6|Malcom Edjouma|u15ID;32|Lazar Tufegdžić|t1p00;21|Liu Guobao|n00Dt;34|Jin Yonghao|n00of;47|Zheng Chuanhui|j00ys;51|Ziyu Hu|00000;53|Jingyao Cui|00000;F7|Yaw Yeboah|t0Gvp;10|Carlos Strandberg|u1wIJ;19|Song Wenjie|z0lFt;9|Liu Xinyu|z00Do;22|Yang Cong|l00yk;27|Kuang Zhaolei|h00tj~22198@G26|Shibo Liu|t0lIy;16|Li Hao|m0lIx;37|Dong Hang|x00FC;57|Bingyu Qi|l00Fj;60|Wang Ziquan|i00yp;D15|Wang Peng|x0lFp;28|Zhang Chengdong|B0lFw;2|Bruno Viana|v0cDD;19|Dong Yu|w00Dp;36|Sun Jie|y00KI;32|Ding Haifeng|z0lDw;5|Samir Memisevic|x0bFw;3|Zhao Hongli|B0lyy;33|Zhicheng Liu|h00NE;22|Wang Gengrui|i00vk;4|Elnizar Lohman|00000;M25|Peng Xinli|z0lyp;35|Nan Song|t00qk;8|Zhang Xiuwei|u0ltj;18|Barak Braunshtain|r0Lqg;20|He Longhai|p00qj;21|Meng Jingchao|m00An;30|Zhanpeng Yang|j00As;31|Alexander Chujun Xie|00000;6|Shiming Jin|00000;F10|Nélson Luz|s03yu;11|Davidson|z0cyz;9|Abdul-Aziz Yakubu|s0GFy;27|Asqer Afrden|n00vu;47|Zhang Boxuan|i00Dk;29|Jia Weiwei|j00IE~7521@G14|Wang Dalei|B0lFu;32|Qihang Sun|p00ND;1|Yu Jinyong|m00VH;36|Liu Qiwei|k00Iu;D5|Zheng|B0lFx;6|Wang Tong|x0lyr;33|Gao Zhunyi|v0lFz;11|Liu Yang|v0lDu;35|Huang Zhengyu|t0lyu;23|Pedro Álvaro|q1iFD;2|Yang Ruiqi|m00Iy;15|Shi Songchen|k00Ix;3|Peng Xiao|l00Iy;60|Hao Fubo|j00vp;44|Qi Qiancheng|k00Fy;M22|Li Yuanyi|x00Dy;7|Xie Wenneng|p00vy;34|Yin Jiaxi|m00Fs;37|Zeshi Chen|l00Fs;8|Guilherme Madruga|q0cID;40|Mei Shuaijun|k00Fr;38|Imran Memet|l00Dt;F10|Valeri Qazaishvili|x0Evu;9|Crysan|u0cKE;29|Chen Pu|t0lvo;19|Zeca|t0cKD;28|Maiwulang Mijiti|m00Dk;41|Lu Junwei|l00Iu;42|Peng Yixiang|l00SC;17|Raphaël Merkies|o0LDm~15515@G1|Yan Junling|z0lKD;12|Chen Wai|s0lIz;53|Li Zhiliang|j00Nu;55|Zhang Yuhang|k00Kx;D5|Zhang Linpeng|B0lFz;13|Wei Zhen|t0lIy;32|Li Shuai|v0lAu;3|Jiang Guangtai|w0lIw;4|Wang Shenchao|B0lAs;23|Huan Fu|x0lDo;28|Xin Yue|v00yw;20|Yang Shiyuan|w0lto;19|Zhen'ao Wang|r0lvk;6|Yuan Zhang|t0lDu;40|Umidjan Yusup|m00Dy;8|Kodjo Jean Claude Aziangbe|m1ADs;31|Bao Shimeng|n00qf;22|Yang Xi|l00vo;44|Miguel Campos|u1i00;54|Wang Dongcheng|j00g6;M10|Mateus Vital|s0cys;21|Óscar Melendo|t1uom;26|Liu Ruofan|r0lFu;16|Jaume Grau|t1uDu;38|Lu Yongtao|q00Fz;58|Zhezhe Cao|k00te;24|Ruilong Li|00000;37|Junjie Zhang|00000;F7|Wu Lei|z0lvm;14|Matt Orr|t0LIB;45|Leonardo|t0cAw;33|Liu Zhurun|p0lDs;17|Prince Obeng Ampem|s0Gqk;49|Li Xinxiang|l00Ai;47|Kuai Jiwen|k00vt;35|Junxiang Wen|00000;46|Juncheng Cui|00000~977@G24|Ma Zhen|s00QE;1|Xue Qinghao|q0lQH;40|Wang Jie|k00KM;39|Dongyang Sun|00000;50|Zhicheng Jiang|00000;D6|Li Songyi|x0lDr;16|Yang Zexiang|v00At;26|Yang Shuai|t0lIG;13|Manafá|w1iyo;4|Jiang Shenglong|p0lNz;5|Zhu Chenjie|q0lFy;2|Shilong Wang|p00yr;27|Shinichi Chan|o0LFz;25|Zhu Yue|p00Fs;3|Jin Shunkai|p00ID;36|Huang Ming|l00Am;48|Zhang Bin|l00It;38|Wu Qipeng|j00Ao;42|Zhao Shuyi|j00Nr;41|Jiang Hongyu|k00Du;M8|Li Ke|x0lqu;10|João Carlos Teixeira|x1ivw;30|Xie Pengfei|x0lyt;15|Wu Xi|B0lAu;17|Gao Tianyi|s0lFB;21|Xu Haoyang|r00Ao;33|Wang Haijian|q0lFn;43|Yang Haoyu|k00Ao;45|Han Jiawen|m00vn;44|Cheng Tianle|j00Aw;49|Wang Shilin|j00Dr;F9|Rafael Ratão|v0cDC;29|Makhtar Gueye|t1oQJ;19|Luis Nlavo|p0yIx;18|Liu Chengyu|k00Dz~22199@G13|Peng|q0lFz;35|Wei Minzhe|s00Ny;1|Ji Jiabao|o00QE;49|Zhang Haonan|l00Ny;D16|Tang Miao|A0lyu;15|Yu Rui|y0lFD;4|Jiang Zhipeng|B0lyu;25|Jianfei Zhao|r0lDz;23|Yan Yiming|v00Nz;3|Gabriel Xavier|p0c00;20|Xuan Zhijian|l00Fu;46|Shen Huanming|m00Iu;2|Tian Yifan|p00yo;M8|Tim Chow|w0mAs;14|Long Li|s0ltk;10|Wai-Tsun Dai|r0lvu;6|Yao Junsheng|v0ltm;19|Yufeng Zhang|s00Ap;11|Albion Ademi|r01to;36|Eden Karzev|q0PFu;17|Li Ning|p00As;56|Wang Yuheng|j00yk;39|Menghui Yu|00000;F7|Wesley|u0cKM;31|Deabeas Owusu|r17Fx;29|Xia Dalong|x00KJ;54|Yao Junyi|k0000~8239@G21|Yuxi Qi|q0lIu;26|Zhang Haoran|k00FD;25|Yan Bingliang|q00SM;D17|Wu Xinghan|x0lDt;18|Aitor Córdoba|v1uKz;10|Cristian|w1uDy;29|Ba Dun|v0lAs;4|Yang Wei|u0lDB;6|Xiandiao Wang|q00Iz;3|Wang Zhenghao|q0lAy;31|Sun Ming-Him|q0Lyy;24|Chen Zhexuan|n00DC;39|Chengjun Cai|l00Dt;38|Li Shuaiqi|i00KC;M28|Guo Hao|x0ltm;30|Wang Qiuming|x0ltm;40|Shi Yan|o00qj;8|Bruno Xadas|t1iys;14|Huang Jiahui|q0lFt;19|Liu Junxian|p00Ao;22|Li Yongjia|p00tj;16|Liu Shuai|m00yt;33|Ninglin Naibo|k00Fw;F7|Guilherme Schettine|v0cDx;9|Alberto Quiles Piosa|v1uIw;11|Xie Weijun|t0lKy;20|Ji Shengpan|r00Au~21506@G22|Fang Jingqi|x00ID;31|Guo Jiayu|m00Fs;1|He Jianqiu|k00KB;55|Zihao Li|00000;D11|Li Ang|x0lIH;2|He Guan|x1CDz;15|Chen Zhechao|v0lyp;19|Liu Yiming|v0lKB;5|Shenyuan Li|t0lAo;23|Ming Tian|v0lAr;4|Xu Haofeng|r0lAn;28|Denny Wang Yi|s00vo;35|Yu Tianle|l00Fz;37|Wang Kang|k00Fy;M18|Zhang Xiaobin|x0lIy;33|Liu Binbin|x0lvs;7|Gustavo Sauer|x0cAu;13|Zheng Kaimu|y0lFz;30|Zhong Jinbao|w0lAo;6|Wei Long|v00Dp;8|Jinxian Wang|u0lyt;20|Adriano|r0cIt;12|Liao Chengjian|x0lDu;16|Min Zixi|l00tk;21|Xiong Jizheng|l00qe;27|Zihao Xia|l00Ae;17|Halit Abdugheni|k00ys;54|Xu Zhengpeng|h0010;F29|Jhonder Cádiz|v1HKC;50|Antoine Leautey|u0Btm;9|Zheng Haoqian|s00Dt;10|Kilian Bevis|s00tr;24|Jiang Lixun|k00Ap~22536@G23|Wang Zhifeng|t0lQz;1|Yaxiong Bao|t0lNB;13|Qiu Shengjun|o00Ft;24|Yu Jianxian|p00IB;14|Wang Xinghao|l00Iy;D18|Yi Teng|A0lKz;7|Chugui Ye|w0lyp;2|Ruibao Hu|u0lFt;33|Andrei Burca|x1kID;25|Hanwen Deng|v0lAt;34|Caio Vinicius|r0cFz;3|Tsui Wang Kit|t0Lvk;5|Shi Ke|x0lDB;35|Cui Qi|t00Ap;16|Zhang Xiangshuo|p00Au;21|Yang Zihao|p00FD;26|Zhang Chenliang|s00Dt;M10|Alexandru Ionita|v1ktn;30|John Hou Saeter|s1dDt;8|Xu Xin|w0lyr;6|Yuhao Zhao|x0lAB;27|Han Zilong|w00At;22|Liuyu Duan|s0lvt;17|Sun Xuelong|r0lvk;F19|Zichang Huang|t0ltn;9|Cleber|u0cQL;11|Oscar Taty Maritu|r0pDz;36|Fei Ernanduo|p00Fx;39|Bunyamin Abdusalam|i00Ds;28|Rong Jiahui|j00yp~18203@G1|Dong Hengyi|z0lIB;33|Zhao Bo|x0lIr;32|Huo Shenping|n00Iw;24|Peicheng Zhao|00000;D3|Wang Chang|x00It;16|Tong Lei|s0lym;36|Lucas Pos|s1DIG;26|Sun Guowen|x0lDt;5|Liu Haofan|n00Fy;25|Xu Junchi|l00vp;40|Zhou Wentao|l00Nz;17|Wang Shiqin|n00Dp;34|Pengbo Wang|m00Ft;38|Zhang Aihui|l00Iu;47|Yanbin Wang|00000;M14|Wu Wei|t0lFx;8|Alexander N'doumbou|y0Cyp;29|Zhang Jiaqi|y00Kz;28|Alexandru Mitrita|v1kqk;10|Marko Tolic|u0r00;22|Jin Cheng|v00tf;4|Park Jin-Seop|v1tFx;6|Bao Shengxin|n00vt;13|Ma Haoqi|m00vj;41|Jiang Yuxuan|l00At;21|Yuanfan Qian|00000;F9|Gao Di|A0lyt;27|Felippe Cardoso|s0cID;7|Tao Qianglong|p0ltj;18|Hao Fang|q00tp;20|Ning Fangze|l00vj;11|Wang Yudong|k00vj";
const SQUAD_CACHE = {};
// 宿主把 main.js 卡在 256 KiB，3516 人的档案只能压成定长码：
// 行 = [位置]号码|姓名|年龄(1位) 国旗(2位) 身高-144(1位) 体重-44(1位)，全部 base62。
const B62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
function b62(text, from, len) {
    let value = 0;
    for (let k = 0; k < len; k++) {
        const at = B62.indexOf(text.charAt(from + k));
        if (at < 0) return 0;
        value = value * 62 + at;
    }
    return value;
}
function squadOf(teamId) {
    const key = String(teamId);
    if (SQUAD_CACHE[key]) return SQUAD_CACHE[key];
    const marker = "~" + key + "@";
    const row = { c: [] };
    const start = SQUAD_DATA.indexOf(marker);
    if (start >= 0) {
        const from = start + marker.length;
        let end = SQUAD_DATA.indexOf("~", from);
        if (end < 0) end = SQUAD_DATA.length;
        // 位置字母只在换组那一行出现，组内沿用上一次，省掉每人一个字母
        let pos = "M";
        for (const line of SQUAD_DATA.slice(from, end).split(";")) {
            const a = line.indexOf("|");
            const b = line.lastIndexOf("|");
            if (a < 0 || b <= a) continue;
            const head = line.slice(0, a);
            const lead = head.charAt(0);
            let num = head;
            if (lead === "G" || lead === "D" || lead === "M" || lead === "F") {
                pos = lead;
                num = head.slice(1);
            }
            const code = line.slice(b + 1);
            const cm = b62(code, 3, 1);
            const kg = b62(code, 4, 1);
            row.c.push({
                i: row.c.length,
                num,
                name: line.slice(a + 1, b),
                pos,
                age: b62(code, 0, 1),
                flag: b62(code, 1, 2) - 1,
                cm: cm ? cm + 144 : 0,
                kg: kg ? kg + 44 : 0
            });
        }
    }
    SQUAD_CACHE[key] = row;
    return row;
}

function squadGroups(row) {
    const groups = { G: [], D: [], M: [], F: [] };
    const list = row && Array.isArray(row.c) ? row.c : [];
    for (const item of list) {
        if (!item) continue;
        const name = clean(item.name);
        if (!name) continue;
        const pos = groups[item.pos] ? item.pos : "M";
        groups[pos].push({ num: clean(item.num), name, i: item.i });
    }
    const items = [];
    for (const pos of POS_ORDER) {
        const players = groups[pos];
        if (!players.length) continue;
        players.sort((a, b) => {
            const left = Number(a.num);
            const right = Number(b.num);
            if (Number.isFinite(left) && Number.isFinite(right)) return left - right;
            return a.num < b.num ? -1 : a.num > b.num ? 1 : 0;
        });
        items.push({ head: `${POS_LABEL[pos]} ${players.length}` });
        for (const man of players) items.push({ num: man.num, name: man.name, i: man.i });
    }
    return items;
}

// 队名/队徽的点击热区：直接挂在已有的队徽图与队名文字节点上，不额外加节点，
// 避免多出可见/半透明的矩形影响原有排版。
function hitOf(team) {
    const id = clean(team && team.id);
    if (!id || !TEAM_CN[id]) return null;
    return { action: `open-team_${id}` };
}

function teamCanvas(view, now, offset) {
    const id = clean(view.team);
    const nodes = [];
    const row = squadOf(id);
    const crest = crestAsset(id);
    const name = TEAM_FULL[id] || TEAM_CN[id] || "该球队";
    if (crest) nodes.push({ image: crest, rect: [8, 6, 40, 40], fit: "contain" });
    nodes.push(textNode(name, 56, 31, 17, "$text", { weight: 800, max_width: 246 }));
    const league = LEAGUE_LABEL[TEAM_LEAGUE[id]] || "";
    nodes.push(textNode(`${league}${league ? " · " : ""}本赛季阵容`, 56, 47, 9.5, "$muted", { max_width: 240 }));
    nodes.push({
        rect: [321, 6, 58, 21], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "close-team" }
    });
    nodes.push(textNode("返回", 350, 20, 9.5, "$text", { align: "center", weight: 700 }));
    nodes.push(textNode("转会窗结束时更新此页面", 8, 67, 9, "$muted", { max_width: 250 }));
    const items = row ? squadGroups(row) : [];
    const total = row && Array.isArray(row.c) ? row.c.length : 0;
    nodes.push(textNode(total ? `共 ${total} 人` : "名单暂未收录", 379, 67, 9, "$muted", {
        align: "right", max_width: 110
    }));
    nodes.push({ rect: [8, 76, 371, 1], r: 0.5, fill: "$track" });

    if (!items.length) {
        nodes.push(textNode("这支球队的名单还没收录，下次版本更新会补上", 193.5, 108, 10, "$muted", {
            align: "center", max_width: 330
        }));
        nodes.push(textNode(`更新 ${clockText(now, offset)}`, 8, 133, 8.5, "$muted", { max_width: 210 }));
        return { height: 140, nodes };
    }

    // 名单按 门将→后卫→中场→前锋 排，两列等高切开。宿主把画布高度卡在 40–360，
    // 球员 24 到 39 人，人多时按比例压行距与字号，保证整页都不超 360。
    const headCount = items.filter(item => item.head).length;
    const rowCount = items.length - headCount;
    let headH = 17;
    let rowH = 13.5;
    const budget = 238;
    if ((rowCount * rowH + headCount * headH) / 2 > budget) {
        const k = budget / ((rowCount * rowH + headCount * headH) / 2);
        rowH = Math.max(9.8, rowH * k);
        headH = Math.max(13, headH * k);
    }
    const nameSize = Math.max(7.6, Math.min(9.5, rowH - 1.3));
    let totalH = 0;
    for (const item of items) totalH += item.head ? headH : rowH;
    const half = totalH / 2;
    const colW = 184;
    const columns = [[], []];
    let acc = 0;
    let col = 0;
    for (const item of items) {
        const h = item.head ? headH : rowH;
        if (col === 0 && acc + h > half + rowH / 2) {
            col = 1;
            acc = 0;
        }
        columns[col].push(item);
        acc += h;
    }
    let maxY = 88;
    for (let index = 0; index < columns.length; index++) {
        const x = 8 + index * (colW + 6);
        let y = 88;
        for (const item of columns[index]) {
            if (item.head) {
                nodes.push(textNode(item.head, x, y + 8, 9, "$muted", { weight: 700, max_width: 120 }));
                y += headH;
                continue;
            }
            const tap = item.i >= 0 ? { hit: { action: `open-player_${id}_${item.i}` } } : {};
            if (item.num) nodes.push(textNode(`${item.num} ${item.name}`, x, y + 8, nameSize, "$text", Object.assign({ max_width: colW - 6 }, tap)));
            else nodes.push(textNode(item.name, x, y + 8, nameSize, "$text", Object.assign({ max_width: colW - 6 }, tap)));
            y += rowH;
        }
        if (y > maxY) maxY = y;
    }
    const height = Math.round(Math.max(170, Math.min(356, maxY + 20)) * 2) / 2;
    nodes.push(textNode(`更新 ${clockText(now, offset)}`, 8, height - 6, 8.5, "$muted", { max_width: 210 }));
    return { height, nodes };
}

// 球员页：国旗、号码、姓名、位置与所属球队，再列年龄 / 身高 / 体重。
// 档案是打包时抓好的静态数据，不联网；画布只认包内 PNG 且总额 512 KiB，装不下 3516 张照片，
// 生日与出场统计也一并省掉，把 main.js 压在宿主 256 KiB 的上限内。

function flagName(idx) {
    const i = Number(idx);
    if (!Number.isInteger(i) || i < 0) return "";
    return String(FLAG_LIST).split("|")[i] || "";
}

function playerCanvas(view, now, offset) {
    const teamId = clean(view.team);
    const row = squadOf(teamId);
    const list = row && Array.isArray(row.c) ? row.c : [];
    const at = Number(clean(view.player).split("_")[1]);
    const man = Number.isInteger(at) && at >= 0 && at < list.length ? list[at] : null;
    const nodes = [];
    nodes.push({
        rect: [321, 6, 58, 21], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "close-player" }
    });
    nodes.push(textNode("返回", 350, 20, 9.5, "$text", { align: "center", weight: 700 }));
    if (!man) {
        nodes.push(textNode("没有这名球员的档案", 193.5, 78, 11, "$muted", { align: "center", max_width: 300 }));
        return { height: 140, nodes };
    }
    const num = clean(man.num);
    const name = clean(man.name);
    const pos = POS_LABEL[man.pos] || "球员";
    const teamName = TEAM_FULL[teamId] || TEAM_CN[teamId] || "";
    // 头像只做了部分球队，没收录的统一画黑头像，保证每页版式一致
    nodes.push({
        image: photoAt(teamId, at) ? `photos/${teamId}_${at}.png` : "photos/_none.png",
        rect: [8, 8, 36, 36], fit: "cover"
    });
    if (num) nodes.push(textNode(num, 379, 48, 24, "$muted", { align: "right", weight: 800, max_width: 80 }));
    nodes.push(textNode(name, 54, 24, 17, "$text", { weight: 800, max_width: 250 }));
    nodes.push(textNode(teamName ? `${pos} · ${teamName}` : pos, 54, 42, 10, "$muted", { max_width: 246 }));
    nodes.push(textNode(flagName(man.flag) || "—", 54, 56, 9.5, "$muted", { max_width: 140 }));
    nodes.push({ rect: [8, 74, 371, 1], r: 0.5, fill: "$track" });

    const cells = [
        ["年龄", man.age ? `${man.age} 岁` : "—"],
        ["身高", man.cm ? `${man.cm} cm` : "—"],
        ["体重", man.kg ? `${man.kg} kg` : "—"]
    ];
    cells.forEach((cell, index) => {
        const x = 8 + index * 124;
        nodes.push(textNode(cell[0], x, 88, 8.5, "$muted", { max_width: 110 }));
        nodes.push(textNode(cell[1], x, 110, 15, "$text", { weight: 700, max_width: 110 }));
    });
    nodes.push(textNode("头像与档案取自公开名录，转会窗结束后随名单更新", 8, 134, 8.5, "$muted", { max_width: 340 }));
    nodes.push(textNode(`更新 ${clockText(now, offset)}`, 8, 150, 8.5, "$muted", { max_width: 210 }));
    return { height: 164, nodes };
}

function pageTeamName(team, fallback) {
    const id = clean(team && team.id);
    if (id && FULL_NAME_IDS.has(id)) return TEAM_FULL[id] || fallback;
    return shortCn(fallback);
}

function pageCanvas(view, now, offset) {
    if (view.picker) return pickerCanvas(view, now, offset);
    if (view.player && view.team) return playerCanvas(view, now, offset);
    if (view.team) return teamCanvas(view, now, offset);
    const nodes = [];
    if (!view.ready || !view.focus) {
        return emptyPage(view, now, offset);
    }

    const match = view.focus;
    const today = view.today;
    const stage = `${match.league}${match.roundText ? ` · ${match.roundText}` : ""}`;
    nodes.push(textNode(stage, 193.5, 16, 12.5, "$text", {
        align: "center", weight: 700, max_width: 290
    }));

    // 队徽直接平面贴在页面上，不再加圆环托底或底影。
    const homeCrest = crestOf(match.home);
    const awayCrest = crestOf(match.away);
    const homeHit = hitOf(match.home);
    const awayHit = hitOf(match.away);
    nodes.push(Object.assign({ image: homeCrest, rect: [11, 5, 54, 54], fit: "contain" }, homeHit ? { hit: homeHit } : {}));
    nodes.push(Object.assign({ image: awayCrest, rect: [322, 5, 54, 54], fit: "contain" }, awayHit ? { hit: awayHit } : {}));

    nodes.push(textNode(pageTeamName(match.home, match.labelHome), 8, 89, 23, "$text", Object.assign({
        weight: 800, max_width: 150
    }, homeHit ? { hit: homeHit } : {})));
    nodes.push(textNode(pageTeamName(match.away, match.labelAway), 379, 89, 23, "$text", Object.assign({
        weight: 800, align: "right", max_width: 150
    }, awayHit ? { hit: awayHit } : {})));

    const preMatch = match.state === "pre";
    const scoreBig = preMatch ? "VS" : (match.home.score == null ? "–" : `${match.home.score} - ${match.away.score}`);
    nodes.push(textNode(scoreBig, 193.5, 50,
        preMatch ? 24 : 34, "$text", {
            align: "center", weight: 800, max_width: 120,
            ...(match.state === "in" ? { id: `score-${match.id}`, animate: { ms: 220, ease: "linear" } } : {})
        }));

    // 开赛时间/比赛状态放在 VS 或比分正下方，无灰底。
    const status = statePill(match, today);
    if (status.tone === "live") {
        const textWidth = measure(status.text, 9.5);
        const left = 193.5 - (textWidth + 12) / 2;
        nodes.push({ circle: [left + 3, 63, 3], fill: ACCENT });
        nodes.push(textNode(status.text, left + 12, 67, 9.5, "$muted", {
            weight: 700, max_width: 160
        }));
    } else {
        nodes.push(textNode(status.text, 193.5, 67, 9.5, "$muted", {
            align: "center", weight: 700, max_width: 180
        }));
    }

    let subline = "";
    let goalList = [];
    if (match.cached) subline = `缓存数据 · ${match.cacheAge || "最近一次"}`;
    else if (match.liveGap) subline = "比分暂未取到，稍后自动重试";
    else if (match.state === "in" || match.state === "post") goalList = Array.isArray(match.goals) ? match.goals : [];
    else subline = match.venue || "";

    // 进球纵向排列在“进行中”下方居中：行多时压缩行距与字号，保证整场进球全部可见。
    let goalShift = 0;
    if (goalList.length) {
        const count = Math.min(goalList.length, 10);
        const lineH = count <= 4 ? 12 : (count <= 6 ? 10 : 9);
        const size = count <= 6 ? 9 : 8.5;
        const top = 80;
        for (let index = 0; index < count; index++) {
            nodes.push(textNode(goalList[index], 193.5, top + index * lineH, size, "$muted", { align: "center", max_width: 132 }));
        }
        const last = top + (count - 1) * lineH + 10;
        if (last > 114) goalShift = last - 114;
    } else if (subline) {
        nodes.push(textNode(subline, 193.5, 102, 9.5, "$muted", { align: "center", max_width: 340 }));
    }

    if (match.state === "in") {
        const clock = Number(match.clock);
        const progress = Number.isFinite(clock) ? Math.max(0, Math.min(1, clock / 5400)) : 0;
        const trackY = 114 + goalShift;
        nodes.push({ rect: [16, trackY, 355, 3], r: 1.5, fill: "$track" });
        if (progress > 0) {
            nodes.push({ rect: [16, trackY, Math.max(3, 355 * progress), 3], r: 1.5, fill: ACCENT });
        }
    }

    // 关注球队多时不再砍掉后面的比赛：4 场以内用整行列表，更多时改两列紧凑排布，把 6 支球队都塞进宿主能显示的高度里。
    const others = view.matches.filter(row => row !== match && row.id !== match.id &&
        (row.state !== "post" || row.finishedRetain));
    const listTop = 122 + goalShift;
    let height;
    if (others.length <= 3) {
        const rowH = 32;
        let y = listTop;
        for (const row of others) {
            const live = row.state === "in";
            const score = row.state === "pre" ? "VS" : (row.home.score == null ? "–" : `${row.home.score}-${row.away.score}`);
            const rowHomeHit = hitOf(row.home);
            const rowAwayHit = hitOf(row.away);
            nodes.push(Object.assign({ image: crestOf(row.home), rect: [8, y + 15, 13, 13], fit: "contain" }, rowHomeHit ? { hit: rowHomeHit } : {}));
            nodes.push(Object.assign({ image: crestOf(row.away), rect: [366, y + 15, 13, 13], fit: "contain" }, rowAwayHit ? { hit: rowAwayHit } : {}));
            nodes.push(textNode(`${row.league} · ${shortDay(row.day, today)} ${row.time}`, 8, y + 9, 8.5, "$muted", { max_width: 220 }));
            nodes.push(textNode(row.cached ? `缓存 · ${row.cacheAge || ""}` : live ? (row.detail || "进行中") : STATE_LABEL[row.state], 379, y + 9, 8.5,
                "$muted", { align: "right", max_width: 90 }));
            nodes.push(textNode(shortCn(row.labelHome), 24, y + 25, 11.5, "$text", Object.assign({ max_width: 118 }, rowHomeHit ? { hit: rowHomeHit } : {})));
            nodes.push(textNode(shortCn(row.labelAway), 363, y + 25, 11.5, "$text", Object.assign({ align: "right", max_width: 118 }, rowAwayHit ? { hit: rowAwayHit } : {})));
            nodes.push(textNode(score, 193.5, y + 25, 12.5, "$text", { align: "center", weight: 800, max_width: 70 }));
            nodes.push({ rect: [8, y + 32, 371, 1], r: 0.5, fill: "$track" });
            y += rowH;
        }
        height = (others.length ? listTop + others.length * rowH + 24 : 142) + goalShift;
        footer(nodes, height, view, now, offset);
    } else {
        const cellW = 187;
        const gapX = 6;
        const cellH = 30;
        const cols = 2;
        // 只排 3 行（6 格），保证整卡不超过 236，宿主卡片高度有限，排满也只能显示这些。
        const maxRows = 3;
        const visible = Math.min(others.length, cols * maxRows);
        const hidden = others.length - visible;
        for (let index = 0; index < visible; index++) {
            const row = others[index];
            const col = index % cols;
            const gridRow = Math.floor(index / cols);
            const x = 6 + col * (cellW + gapX);
            const y = listTop + gridRow * cellH;
            const live = row.state === "in";
            const score = row.state === "pre" ? "VS" : (row.home.score == null ? "–" : `${row.home.score}-${row.away.score}`);
            const cellHomeHit = hitOf(row.home);
            const cellAwayHit = hitOf(row.away);
            nodes.push(Object.assign({ image: crestOf(row.home), rect: [x + 3, y + 15, 12, 12], fit: "contain" }, cellHomeHit ? { hit: cellHomeHit } : {}));
            nodes.push(Object.assign({ image: crestOf(row.away), rect: [x + cellW - 15, y + 15, 12, 12], fit: "contain" }, cellAwayHit ? { hit: cellAwayHit } : {}));
            nodes.push(textNode(`${shortDay(row.day, today)} ${row.time}`, x + 19, y + 10, 7, "$muted", { max_width: 70 }));
            nodes.push(textNode(live ? (row.detail || "进行中") : row.cached ? "缓存" : row.league, x + cellW - 19, y + 10, 7,
                "$muted", { align: "right", max_width: 66 }));
            nodes.push(textNode(shortCn(row.labelHome), x + 19, y + 25, 9.5, "$text", Object.assign({ max_width: 55 }, cellHomeHit ? { hit: cellHomeHit } : {})));
            nodes.push(textNode(shortCn(row.labelAway), x + cellW - 19, y + 25, 9.5, "$text", Object.assign({ align: "right", max_width: 55 }, cellAwayHit ? { hit: cellAwayHit } : {})));
            nodes.push(textNode(score, x + cellW / 2 - 8, y + 25, 10.5, "$text", { align: "center", weight: 800, max_width: 40 }));
            nodes.push({ rect: [x, y + cellH - 1, cellW, 1], r: 0.5, fill: "$track" });
        }
        height = listTop + Math.ceil(visible / cols) * cellH + 24;
        footer(nodes, height, view, now, offset, hidden > 0 ? ` · 还有 ${hidden} 场` : "");
    }
    return { height, nodes };
}

function emptyPage(view, now, offset) {
    const nodes = [];
    const teams = view.teams;
    const title = teams.length ? cut(teams.map(team => team.label || team.raw).join("、"), 14) : "还没有关注球队";
    const note = teams.length
        ? (!view.boardReady && !view.hasFixtures ? "比分服务暂不可用" : "下一场待公布")
        : "支持英超 / 西甲 / 意甲 / 德甲 / 法甲 / 中超";
    nodes.push(textNode(title, 193.5, 38, 16, "$text", { align: "center", weight: 800, max_width: 350 }));
    nodes.push(textNode(note, 193.5, 62, 10, "$muted", { align: "center", max_width: 340 }));
    nodes.push({
        rect: [132, 76, 124, 22], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "open-picker" }
    });
    nodes.push(textNode("点岛选球队", 194, 91, 10, "$text", { align: "center", weight: 700 }));
    footer(nodes, 130, view, now, offset);
    return { height: 130, nodes };
}

function normalizeStorage(input) {
    const storage = input && input.storage && typeof input.storage === "object" ? input.storage : {};
    return {
        seen: storage.seen && typeof storage.seen === "object" ? storage.seen : {},
        sent: Array.isArray(storage.sent) ? storage.sent.slice(-12) : [],
        pending: Array.isArray(storage.pending) ? storage.pending.slice(-4) : [],
        lastNoticeAt: Number(storage.lastNoticeAt) || 0,
        following: Array.isArray(storage.following) ? storage.following.filter(id => TEAM_CN[clean(id)]).slice(0, FOLLOW_LIMIT).map(clean) : [],
        picker: !!storage.picker,
        pickerLeague: PICKER_LEAGUES.includes(storage.pickerLeague) ? storage.pickerLeague : "epl",
        pickerHint: typeof storage.pickerHint === "string" ? storage.pickerHint.slice(0, 60) : "",
        pickerHintAt: Number(storage.pickerHintAt) || 0,
        cache: Array.isArray(storage.cache) ? storage.cache.slice(0, 20) : [],
        cacheAt: Number(storage.cacheAt) || 0,
        sourceCache: storage.sourceCache && typeof storage.sourceCache === "object" ? storage.sourceCache : {},
        finished: Array.isArray(storage.finished) ? storage.finished.filter(item => item && item.id).slice(0, 8) : [],
        remindDay: typeof storage.remindDay === "string" ? storage.remindDay : "",
        team: typeof storage.team === "string" && TEAM_CN[clean(storage.team)] ? clean(storage.team).slice(0, 20) : "",
        player: (() => {
            const raw = typeof storage.player === "string" ? clean(storage.player) : "";
            const pair = raw.split("_");
            return /^\d+$/.test(pair[1] || "") && TEAM_CN[clean(pair[0])] ? raw.slice(0, 20) : "";
        })()
    };
}

function goalNotice(match) {
    const mineHome = !!match.homeWho;
    const mine = mineHome ? match.home : match.away;
    const other = mineHome ? match.away : match.home;
    return {
        id: `goal-${match.id}-${match.home.score}-${match.away.score}`,
        title: `进球 · ${match.league}`,
        body: `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} · ${match.detail || ""}`.trim()
    };
}

function finiteNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

// 宿主对画布节点做严格校验；任何 NaN / Infinity 或尺寸为 0 的节点都会让整页报
// 「状态数据格式无效」。这里在输出前统一兜底，避免单个坏字段拖垮整张状态页。
function sanitizeNode(node) {
    if (!node || typeof node !== "object" || Array.isArray(node)) return null;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
        if (typeof value === "number") {
            out[key] = Number.isFinite(value) ? value
                : key === "size" ? 10 : key === "opacity" ? 1 : 0;
        } else {
            out[key] = value;
        }
    }
    for (const key of ["rect", "circle", "line", "at", "translate", "clip"]) {
        if (!(key in out)) continue;
        if (!Array.isArray(out[key])) {
            delete out[key];
            continue;
        }
        out[key] = out[key].map(value => finiteNumber(value, 0));
        if (key === "rect" || key === "clip") {
            if (out[key].length !== 4) {
                delete out[key];
                continue;
            }
            if (out[key][2] <= 0) out[key][2] = 1;
            if (out[key][3] <= 0) out[key][3] = 1;
        } else if (key === "circle") {
            if (out[key].length !== 3) {
                delete out[key];
                continue;
            }
            if (out[key][2] <= 0) out[key][2] = 1;
        } else if (key === "line" && out[key].length !== 4) {
            delete out[key];
        } else if ((key === "at" || key === "translate") && out[key].length !== 2) {
            delete out[key];
        }
    }
    if (Array.isArray(out.group)) out.group = out.group.map(sanitizeNode).filter(Boolean);
    else if (out.group && typeof out.group === "object") out.group = sanitizeNode(out.group);
    return out;
}

function sanitizeCanvas(canvas) {
    if (!canvas || typeof canvas !== "object") {
        return { height: 130, nodes: [] };
    }
    const out = {
        height: Math.max(1, finiteNumber(canvas.height, 130)),
        nodes: Array.isArray(canvas.nodes) ? canvas.nodes.map(sanitizeNode).filter(Boolean) : []
    };
    if (Array.isArray(canvas.binds)) out.binds = canvas.binds;
    return out;
}

function sanitizePinnedCanvas(canvas) {
    const out = sanitizeCanvas(canvas);
    if (canvas && typeof canvas === "object" && finiteNumber(canvas.width, 0) > 0) {
        out.width = Math.max(1, finiteNumber(canvas.width, 96));
    }
    if (canvas && typeof canvas === "object" && canvas.fit_width === true) out.fit_width = true;
    return out;
}

function sanitizePinned(pinned) {
    if (!pinned || typeof pinned !== "object") return null;
    if (Array.isArray(pinned.canvas)) {
        const slides = pinned.canvas.map(sanitizePinnedCanvas).filter(Boolean);
        return slides.length ? { canvas: slides } : null;
    }
    if (pinned.canvas && typeof pinned.canvas === "object") {
        return { canvas: sanitizePinnedCanvas(pinned.canvas) };
    }
    return sanitizePinnedCanvas(pinned);
}

function fallbackResult(input) {
    const now = Number(input && input.now) || Date.now();
    const offset = Number(input && input.tz && input.tz.offset_minutes) || 0;
    let source = {};
    try {
        source = input && input.storage && typeof input.storage === "object" ? input.storage : {};
    } catch (error) {
        source = {};
    }
    const following = Array.isArray(source.following)
        ? source.following.filter(id => TEAM_CN[clean(id)]).slice(0, FOLLOW_LIMIT).map(clean) : [];
    const teams = following.map(id => ({
        id, raw: TEAM_CN[id], cjk: true, label: TEAM_CN[id],
        aliases: (ALIASES[TEAM_CN[id]] || []).slice(), tokens: [], known: true,
        crest: crestAsset(id)
    }));
    const view = {
        ready: false, boardReady: false, parsed: false, status: "invalid",
        cached: false, dataAt: now, hasFixtures: false, matches: [],
        teams, following, focus: null, today: new Date(now + offset * 60000).toISOString().slice(0, 10),
        picker: false, pickerLeague: "epl"
    };
    const nodes = [
        textNode("比分数据读取失败", 193.5, 38, 16, "$text", { align: "center", weight: 800, max_width: 340 }),
        textNode("已拦截异常结果，稍后会自动重试", 193.5, 62, 10, "$muted", { align: "center", max_width: 340 }),
        { rect: [132, 76, 124, 22], r: 6, fill: "$track", hover: { fill: "$card" }, hit: { action: "refresh" } },
        textNode("重试", 194, 91, 10, "$text", { align: "center", weight: 700 })
    ];
    footer(nodes, 130, view, now, offset);
    return {
        status: {
            state: "offline", label: "足球比分",
            summary: "比分数据读取失败，正在自动重试", observed_at: Math.floor(now / 1000)
        },
        canvas: sanitizeCanvas({ width: 387, height: 130, nodes }),
        pinned: sanitizePinned(emptyPinned(teams, view)),
        notice: undefined,
        storage: {
            seen: {}, sent: [], pending: [], lastNoticeAt: 0,
            following, picker: false, pickerLeague: "epl",
            cache: [], cacheAt: 0, sourceCache: {}
        },
        next_refresh_at: Math.floor(now / 1000) + 60
    };
}

function compute(input) {
    const settings = (input && input.settings) || {};
    const storage = normalizeStorage(input);
    const now = Number(input && input.now) || Date.now();
    const offset = Number(input && input.tz && input.tz.offset_minutes) || 0;
    const today = validDay(input && input.today) ? input.today
        : new Date(now + offset * 60000).toISOString().slice(0, 10);
    const teams = selectedTeams(settings, storage);
    const maxKick = now + WEEK_MS;
    // 当天赛程提醒只在「该发还没发」的那次刷新去解析 ESPN 未开赛赛事，省掉平时的开销。
    const remindDay = settings.date;
    const dailyOn = String(settings.daily) === "true";
    const dayId = `day-${today}`;
    const wantPreToday = (dailyOn || (validDay(remindDay) && remindDay === today)) &&
        storage.remindDay !== today && !storage.sent.includes(dayId) &&
        new Date(now + offset * 60000).getUTCHours() >= 8;

    const board = parseSources(input && input.sources, teams, today, offset, now, storage, wantPreToday,
        neededSourceKeys(teams));
    const gapMatch = liveGapMatch(teams, board, offset, now);
    const finishedList = trackFinished(storage, board, now);
    const liveBoard = board.matches.some(match => match.state === "in");
    // 正在踢、或者刚结束（还在 12 小时保留期内）的球队，不再列出它的下一场：
    // 否则主卡显示这场的比分，下面的列表却出现同一支球队的下一场。
    const busyTeams = new Set();
    const markBusy = (home, away) => {
        if (home && home.id) busyTeams.add(String(home.id));
        if (away && away.id) busyTeams.add(String(away.id));
    };
    for (const match of board.matches) if (match.state === "in") markBusy(match.home, match.away);
    if (gapMatch) markBusy(gapMatch.home, gapMatch.away);
    for (const rec of finishedList) {
        if (now - rec.end >= FINISH_RETAIN_MS) continue;
        busyTeams.add(rec.h);
        busyTeams.add(rec.a);
    }
    // 今天还没开赛的比赛也要进列表；这些球队今天就有球，不要再给它们补「下一场」，否则同一支队会出现两行。
    const preRows = (board.preToday || []).filter(row =>
        row.state === "pre" && row.day === today && row.kickoff >= now);
    for (const row of preRows) markBusy(row.home, row.away);
    const fixtureTeams = teams.filter(team => !busyTeams.has(String(team.id)));
    const seenIds = new Set();
    for (const match of board.matches) {
        seenIds.add(match.id);
        seenIds.add(`${match.day}-${match.home.id}-${match.away.id}`);
    }
    const fixtures = fixtureNextMatches(fixtureTeams, today, offset, now, seenIds, maxKick);
    for (const match of fixtures) {
        seenIds.add(match.id);
        seenIds.add(`${match.day}-${match.home.id}-${match.away.id}`);
    }
    const matches = [...board.matches, ...fixtures]
        .filter(match => match.state !== "pre" || (match.kickoff && match.kickoff >= now));
    // 已由赛程快照或直播卡片覆盖的场次不重复加。
    for (const row of preRows) {
        const key = `${row.day}-${row.home.id}-${row.away.id}`;
        if (seenIds.has(row.id) || seenIds.has(key)) continue;
        seenIds.add(row.id);
        seenIds.add(key);
        matches.push(row);
    }
    if (gapMatch) matches.push(gapMatch);
    // 保留期内的完赛比分也要留在列表里：主卡是另一场直播时，不能把刚结束的比赛藏掉。
    for (const rec of finishedList) {
        if (now - rec.end >= FINISH_RETAIN_MS) continue;
        if (seenIds.has(rec.id)) continue;
        matches.push(finishedCard(rec, teams, offset));
    }
    // 主记分板里已经解析到的完场，也按保留期决定能不能留在列表里。
    for (const match of matches) {
        if (match.state !== "post" || match.finishedRetain) continue;
        const rec = finishedList.find(item => item.id === match.id);
        if (rec && now - rec.end < FINISH_RETAIN_MS) match.finishedRetain = true;
    }
    sortMatches(matches);
    const liveMatches = matches.filter(match => match.state === "in");
    const cachedMatches = matches.filter(match => match.cached);
    const nextMatch = matches.filter(match => match.state === "pre" && match.kickoff >= now && match.kickoff <= maxKick)
        .sort((a, b) => a.kickoff - b.kickoff)[0] || null;
    const focusLive = liveMatches.find(match => !match.liveGap) || liveMatches[0] || null;
    const finishedMine = focusLive ? null : (finishedList.find(rec =>
        now - rec.end < FINISH_RETAIN_MS && teams.some(team => String(team.id) === rec.h || String(team.id) === rec.a)) || null);
    const focusFinished = finishedMine ? finishedCard(finishedMine, teams, offset) : null;
    const focus = focusLive || focusFinished || nextMatch || cachedMatches[0] || null;

    // 进球与完场提醒：只比较上一次看到的同一场比赛，避免首次加载就推送。
    const seen = {};
    for (const match of board.matches) {
        if (match.cached) continue;
        seen[match.id] = { h: match.home.score, a: match.away.score, state: match.state };
    }
    const sent = storage.sent.slice();
    const pending = storage.pending.slice();
    // 比分通知默认开；关掉后进球和完场提醒都不再推送。
    const goalsOn = String(settings.goals) !== "false";
    // 关掉开关时，把还没发出去的进球/完场提醒清掉；赛程提醒不受影响。
    if (!goalsOn) {
        for (let i = pending.length - 1; i >= 0; i -= 1) {
            const queuedId = String((pending[i] && pending[i].id) || "");
            if (queuedId.indexOf("goal-") === 0 || queuedId.indexOf("ft-") === 0) pending.splice(i, 1);
        }
    }
    if (board.ready && !board.cached) {
        for (const match of board.matches) {
            if (match.cached) continue;
            const before = storage.seen[match.id];
            if (!before) continue;
            if (match.state === "in" && (match.home.score > before.h || match.away.score > before.a)) {
                const notice = goalNotice(match);
                if (goalsOn && !sent.includes(notice.id)) pending.push(notice);
            } else if (before.state === "in" && match.state === "post") {
                const id = `ft-${match.id}`;
                if (goalsOn && !sent.includes(id)) {
                    pending.push({
                        id,
                        title: `完场 · ${match.league}`,
                        body: `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway}`
                    });
                }
            }
        }
    }
    // 比赛提醒日：设置里的日期走到当天时，推送一条关注球队的当日赛程，同一天只推一次。
    // 「每天提醒」打开后不用设日期；关着时只有日期走到当天才提醒。
    if ((dailyOn || (validDay(remindDay) && remindDay === today)) && storage.remindDay !== today) {
        const localHour = new Date(now + offset * 60000).getUTCHours();
        // 深夜不推送；等当天 8 点后的第一次刷新再提醒。
        if (localHour >= 8 && !sent.includes(dayId) && !pending.some(item => item.id === dayId)) {
            // 只提醒今天还没开赛的比赛；ESPN 当天已返回、包内赛程没有的（board.preToday）也一起算。
            const todayIds = new Set();
            const todayMatches = matches.concat(board.preToday || [])
                .filter(match => {
                    if (match.state !== "pre" || match.day !== today || !(match.kickoff >= now)) return false;
                    const fixtureKey = `${match.day}-${match.home.id}-${match.away.id}`;
                    if (todayIds.has(match.id) || todayIds.has(fixtureKey)) return false;
                    todayIds.add(match.id);
                    todayIds.add(fixtureKey);
                    return true;
                })
                .sort((a, b) => a.kickoff - b.kickoff);
            if (todayMatches.length) {
                const lines = todayMatches.slice(0, 3).map(match =>
                    `${match.time} ${match.labelHome} vs ${match.labelAway}`);
                const more = todayMatches.length > 3 ? ` 另有 ${todayMatches.length - 3} 场` : "";
                pending.push({
                    id: dayId,
                    title: `比赛提醒 · ${dayTitle(today)}`,
                    body: `${lines.join(" · ")}${more}`
                });
                storage.remindDay = today;
            }
        }
    }

    let notice;
    let lastNoticeAt = storage.lastNoticeAt;
    const nowSeconds = Math.floor(now / 1000);
    if (pending.length && nowSeconds - lastNoticeAt >= MINUTE) {
        notice = pending.shift();
        sent.push(notice.id);
        lastNoticeAt = nowSeconds;
    }

    const ready = board.ready || fixtures.length > 0;
    const focusCached = !!(focus && focus.cached);
    const view = {
        ready,
        boardReady: board.ready,
        parsed: board.parsed,
        status: board.status,
        cached: focusCached,
        dataAt: focusCached ? focus.cacheAt : now,
        hasFixtures: fixtures.length > 0,
        events: board.events,
        teams,
        following: storage.following,
        matches,
        cachedMatches,
        liveMatches,
        nextMatch,
        focusFinished,
        finished: finishedList,
        focus,
        today,
        picker: storage.picker,
        pickerLeague: storage.pickerLeague,
        pickerHint: storage.pickerHint,
        pickerHintAt: storage.pickerHintAt,
        team: storage.team,
        player: storage.player
    };

    const live = liveMatches.length > 0;
    const summary = focusLive ? summarize(focusLive, today)
        : focusFinished ? summarize(focusFinished, today)
        : nextMatch ? summarize(nextMatch, today)
        : cachedMatches.length ? summarize(cachedMatches[0], today)
        : teams.length ? (ready ? "下一场待公布" : "比分服务暂不可用") : "先选关注球队";

    // 终场比分要留 12 小时，但只有刚结束的半小时需要 1 分钟一刷，之后降回 5 分钟，别为一张静态比分整夜空转。
    const finishFresh = !!(finishedMine && now - finishedMine.end < 30 * 60000);
    const nextRefresh = live || board.cached || finishFresh ? 60 : (gapMatch ? 60 : 300);
    const rotate = liveMatches.slice().sort((a, b) => (a.liveGap ? 1 : 0) - (b.liveGap ? 1 : 0) || a.kickoff - b.kickoff).slice(0, 3);
    let pinned;
    if (rotate.length > 1) {
        pinned = { canvas: rotate.map(match => pinnedCanvas(match, today).canvas) };
    } else if (rotate.length === 1) {
        pinned = pinnedCanvas(rotate[0], today);
    } else if (focusFinished) {
        pinned = pinnedCanvas(focusFinished, today);
    } else if (nextMatch) {
        pinned = pinnedCanvas(nextMatch, today);
    } else if (cachedMatches.length) {
        pinned = pinnedCanvas(cachedMatches[0], today);
    } else if (teams.length && ready) {
        pinned = waitingPinned(teams, view);
    } else {
        pinned = emptyPinned(teams, view);
    }

    return {
        status: {
            state: ready ? "succeeded" : "offline",
            label: "足球比分",
            summary,
            observed_at: nowSeconds
        },
        canvas: sanitizeCanvas(pageCanvas(view, now, offset)),
        pinned: sanitizePinned(pinned),
        notice,
        storage: {
            seen,
            sent: sent.slice(-12),
            pending: pending.slice(-4),
            lastNoticeAt,
            following: storage.following,
            picker: storage.picker,
            pickerLeague: storage.pickerLeague,
            pickerHint: storage.pickerHint,
            pickerHintAt: storage.pickerHintAt,
            finished: finishedList,
            cache: board.matches.slice(0, 20),
            cacheAt: board.cached ? (storage.cacheAt || board.cacheAt) : (board.ready ? now : storage.cacheAt),
            sourceCache: board.sourceCache,
            remindDay: storage.remindDay || "",
            team: storage.team || "",
            player: storage.player || ""
        },
        next_refresh_at: nowSeconds + nextRefresh
    };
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
    const storage = normalizeStorage(input);
    const id = clean(input && input.action && input.action.id);
    const clearHint = () => { storage.pickerHint = ""; storage.pickerHintAt = 0; };
    if (id === "open-picker") {
        storage.picker = true;
        storage.team = "";
        storage.player = "";
        if (input.settings && input.settings.epl === "more") storage.pickerLeague = "epl";
        clearHint();
    } else if (id === "close-picker") {
        storage.picker = false;
        clearHint();
    } else if (id.startsWith("open-team_")) {
        const teamId = clean(id.slice(10));
        if (TEAM_CN[teamId]) {
            storage.team = teamId;
            storage.player = "";
            storage.picker = false;
            clearHint();
        }
    } else if (id.startsWith("open-player_")) {
        const pair = clean(id.slice(12)).split("_");
        const teamId = clean(pair[0]);
        const at = Number(clean(pair[1]));
        const row = TEAM_CN[teamId] ? squadOf(teamId) : null;
        const list = row && Array.isArray(row.c) ? row.c : [];
        if (Number.isInteger(at) && at >= 0 && at < list.length) {
            storage.team = teamId;
            storage.player = `${teamId}_${at}`;
            storage.picker = false;
            clearHint();
        }
    } else if (id === "close-player") {
        storage.player = "";
        clearHint();
    } else if (id === "close-team") {
        storage.team = "";
        storage.player = "";
        clearHint();
    } else if (id === "clear-following") {
        storage.following = [];
        storage.picker = true;
        clearHint();
    } else if (id.startsWith("league_")) {
        const league = id.slice(7);
        if (PICKER_LEAGUES.includes(league)) {
            storage.picker = true;
            storage.pickerLeague = league;
            clearHint();
        }
    } else if (id.startsWith("pick_")) {
        const teamId = clean(id.slice(5));
        if (TEAM_CN[teamId]) {
            const following = storage.following.slice();
            const index = following.indexOf(teamId);
            if (index >= 0) {
                following.splice(index, 1);
                storage.pickerHint = "";
                storage.pickerHintAt = 0;
            } else if (following.length < FOLLOW_LIMIT) {
                following.push(teamId);
                storage.pickerHint = "";
                storage.pickerHintAt = 0;
            } else {
                // 点满 6 支后再点新的球队，以前是静默忽略，看起来就像「这支点不动」。
                // 这里留一句明确提示，并让画布把未关注的球队变灰。
                storage.pickerHint = `已满 ${FOLLOW_LIMIT} 支，先点已关注的球队取消一支`;
                storage.pickerHintAt = Number(input && input.now) || Date.now();
            }
            storage.following = following;
            storage.picker = true;
        }
    } else if (id === "refresh") {
        storage.picker = false;
        storage.pickerHint = "";
        storage.pickerHintAt = 0;
    }
    return compute(Object.assign({}, input, { storage }));
    } catch (error) {
        return fallbackResult(input);
    }
}

// 2026-27 赛季赛程（打包数据，避免刷新时再占一个网络源）
/* ===== 未来赛程（ESPN 2026-11-26 至 2027-05-31，6 大联赛 + 欧战 + 各国杯赛） ===== */
// 2,578 场赛程压缩成按球队分块的字符串；首次查下一场时才按球队解析，避免启动阶段一次性构建整张赛程表。
const FIXTURE_LEAGUES = ["西甲","欧冠","欧联","国王杯","意甲","意大利杯","欧协联","德甲","德国杯","法甲","英超","联赛杯"];
const FIXTURE_DATA = '|83@90,83,2611291515,0,14;83,1068,2612022030,0,15;83,85,2612052000,0,16;83,382,2612082000,1,;99,83,2612121730,0,17;83,89,2612202000,0,18;88,83,2701032000,0,19;97,83,2701102000,0,20;83,3751,2701172000,0,21;2250,83,2701202000,1,;96,83,2701242000,0,22;83,2572,2701272000,1,;83,94,2701312000,0,23;102,83,2702142000,0,24;83,1538,2702212000,0,25;93,83,2702282000,0,26;83,244,2703072000,0,27;83,90,2703141800,0,28;101,83,2703211800,0,29;83,243,2704041800,0,30;87,83,2704111800,0,31;83,88,2704181800,0,32;85,83,2704211800,0,33;83,97,2705021800,0,34;86,83,2705091800,0,35;89,83,2705161800,0,36;83,99,2705231800,0,37;2922,83,2705301800,0,38|85@85,349,2611261745,2,;85,102,2611291730,0,14;22080,85,2612022000,3,;83,85,2612052000,0,16;176,85,2612101745,2,;88,85,2612142000,0,16;85,1068,2612202000,0,18;85,90,2701032000,0,18;243,85,2701102000,0,19;85,94,2701172000,0,20;13083,85,2701212000,2,;87,85,2701242000,0,21;85,987,2701282000,2,;85,2922,2701312000,0,22;96,85,2702072000,0,23;85,101,2702142000,0,24;93,85,2702212000,0,25;85,88,2702282000,0,26;1068,85,2703072000,0,27;97,85,2703141800,0,28;85,86,2703211800,0,29;244,85,2704041800,0,30;85,3751,2704111800,0,31;90,85,2704181800,0,32;85,83,2704211800,0,33;85,243,2705021800,0,34;102,85,2705091800,0,35;99,85,2705161800,0,36;85,89,2705231800,0,37;1538,85,2705301800,0,38|86@86,96,2611282000,0,14;89,86,2612021800,0,15;93,86,2612061515,0,16;359,86,2612092000,1,;86,97,2612132000,0,17;90,86,2612202000,0,18;86,2922,2701032000,0,19;86,1538,2701102000,0,20;99,86,2701172000,0,21;86,4411,2701192000,1,;86,244,2701242000,0,22;493,86,2701272000,1,;101,86,2701312000,0,23;86,93,2702142000,0,24;243,86,2702212000,0,25;86,94,2702282000,0,26;102,86,2703072000,0,27;86,88,2703141800,0,28;85,86,2703211800,0,29;86,1068,2704041800,0,30;97,86,2704111800,0,31;2922,86,2704181800,0,32;86,3751,2704211800,0,33;1538,86,2705021800,0,34;86,83,2705091800,0,35;86,87,2705161800,0,36;96,86,2705231800,0,37;86,90,2705301800,0,38|87@1538,87,2611272000,0,14;131470,87,2612011800,3,;87,90,2612051300,0,15;244,87,2612122000,0,16;243,87,2612202000,0,17;87,93,2701032000,0,18;1068,87,2701102000,0,20;87,97,2701172000,0,20;87,85,2701242000,0,21;102,87,2701312000,0,22;94,87,2702072000,0,23;87,2922,2702142000,0,24;96,87,2702212000,0,25;87,101,2702282000,0,26;88,87,2703072000,0,27;87,1068,2703141800,0,28;87,244,2703211800,0,29;93,87,2704041800,0,30;87,83,2704111800,0,31;89,87,2704181800,0,32;87,99,2704211800,0,;90,87,2705021800,0,34;87,243,2705091800,0,35;86,87,2705161800,0,36;87,1538,2705231800,0,37;3751,87,2705301800,0,38|88@88,2922,2611302000,0,14;96,88,2612042000,0,15;88,85,2612142000,0,16;94,88,2612202000,0,17;88,83,2701032000,0,19;88,244,2701102000,0,19;1538,88,2701172000,0,20;88,102,2701242000,0,21;1068,88,2701312000,0,23;88,101,2702072000,0,23;243,88,2702142000,0,24;88,97,2702212000,0,25;85,88,2702282000,0,26;88,87,2703072000,0,27;86,88,2703141800,0,28;88,93,2703211800,0,29;2922,88,2704041800,0,30;88,99,2704111800,0,31;83,88,2704181800,0,32;88,89,2704211800,0,33;3751,88,2705021800,0,34;244,88,2705091800,0,35;88,94,2705161800,0,36;90,88,2705231800,0,37;88,96,2705301800,0,38|89@384,89,2611262000,2,;89,243,2611292000,0,14;89,86,2612021800,0,15;102,89,2612051730,0,16;89,21615,2612102000,2,;89,2922,2612131730,0,17;83,89,2612202000,0,18;89,97,2701032000,0,19;96,89,2701102000,0,20;1068,89,2701172000,0,21;89,11706,2701211745,2,;89,99,2701242000,0,22;111,89,2701282000,2,;1538,89,2701312000,0,23;89,244,2702142000,0,24;90,89,2702212000,0,25;89,3751,2702282000,0,26;243,89,2703072000,0,27;2922,89,2703141800,0,28;89,96,2703211800,0,29;89,94,2704041800,0,30;101,89,2704111800,0,31;89,87,2704181800,0,32;88,89,2704211800,0,33;89,93,2705021800,0,34;97,89,2705091800,0,35;89,83,2705161800,0,36;85,89,2705231800,0,37;89,102,2705301800,0,38|90@90,83,2611291515,0,14;5464,90,2612021800,3,;87,90,2612051300,0,15;90,93,2612131515,0,16;90,86,2612202000,0,18;85,90,2701032000,0,18;90,101,2701102000,0,19;244,90,2701172000,0,20;90,1068,2701242000,0,22;97,90,2701312000,0,22;90,99,2702072000,0,23;3751,90,2702142000,0,24;90,89,2702212000,0,25;1538,90,2702282000,0,26;90,2922,2703072000,0,27;83,90,2703141800,0,28;94,90,2703211800,0,29;90,102,2704041800,0,30;243,90,2704111800,0,31;90,85,2704181800,0,32;93,90,2704211800,0,33;90,87,2705021800,0,34;101,90,2705091800,0,35;90,96,2705161800,0,36;90,88,2705231800,0,37;86,90,2705301800,0,38|93@99,93,2611281515,0,13;100,93,2612012000,3,;93,86,2612061515,0,16;101,93,2612091900,0,15;90,93,2612131515,0,16;93,244,2612202000,0,17;87,93,2701032000,0,18;93,102,2701102000,0,19;2922,93,2701172000,0,20;93,1538,2701242000,0,21;243,93,2701312000,0,22;93,97,2702072000,0,23;86,93,2702142000,0,24;93,85,2702212000,0,25;93,83,2702282000,0,26;96,93,2703072000,0,27;93,94,2703141800,0,28;88,93,2703211800,0,29;93,87,2704041800,0,30;102,93,2704111800,0,31;244,93,2704181800,0,32;93,90,2704211800,0,33;89,93,2705021800,0,34;93,99,2705091800,0,35;3751,93,2705161800,0,36;1068,93,2705231800,0,37;93,101,2705301800,0,38|94@94,97,2611291300,0,14;5401,94,2612032000,3,;2922,94,2612061730,0,15;1068,94,2612131300,0,17;94,88,2612202000,0,17;1538,94,2701032000,0,18;94,99,2701102000,0,19;85,94,2701172000,0,20;94,243,2701242000,0,21;83,94,2701312000,0,23;94,87,2702072000,0,23;94,96,2702142000,0,24;102,94,2702212000,0,25;86,94,2702282000,0,26;94,1538,2703072000,0,27;93,94,2703141800,0,28;94,90,2703211800,0,29;89,94,2704041800,0,30;94,2922,2704111800,0,31;99,94,2704181800,0,32;94,101,2704211800,0,33;244,94,2705021800,0,34;94,1068,2705091800,0,35;88,94,2705161800,0,36;94,3751,2705231800,0,37;97,94,2705301800,0,38|96@86,96,2611282000,0,14;17570,96,2612012000,3,;96,88,2612042000,0,15;1538,96,2612121300,0,16;96,3751,2612202000,0,17;244,96,2701032000,0,18;96,89,2701102000,0,20;102,96,2701172000,0,20;96,83,2701242000,0,22;99,96,2701312000,0,22;96,85,2702072000,0,23;94,96,2702142000,0,24;96,87,2702212000,0,25;2922,96,2702282000,0,26;96,93,2703072000,0,27;96,243,2703141800,0,28;89,96,2703211800,0,29;3751,96,2704041800,0,30;96,244,2704111800,0,31;96,101,2704181800,0,32;97,96,2704211800,0,33;1068,96,2705021800,0,34;96,1538,2705091800,0,35;90,96,2705161800,0,36;96,86,2705231800,0,37;88,96,2705301800,0,38|97@94,97,2611291300,0,14;12587,97,2612032000,3,;97,3751,2612061300,0,15;86,97,2612132000,0,17;97,102,2612202000,0,17;89,97,2701032000,0,19;97,83,2701102000,0,20;87,97,2701172000,0,20;2922,97,2701242000,0,21;97,90,2701312000,0,22;93,97,2702072000,0,23;97,1068,2702142000,0,24;88,97,2702212000,0,25;97,243,2702282000,0,26;101,97,2703072000,0,27;97,85,2703141800,0,28;1538,97,2703211800,0,29;99,97,2704041800,0,30;97,86,2704111800,0,31;3751,97,2704181800,0,32;97,96,2704211800,0,33;83,97,2705021800,0,34;97,89,2705091800,0,35;97,244,2705161800,0,36;102,97,2705231800,0,37;97,94,2705301800,0,38|99@99,93,2611281515,0,13;20821,99,2612032000,3,;243,99,2612072000,0,15;99,83,2612121730,0,17;101,99,2612202000,0,17;99,3751,2701032000,0,18;94,99,2701102000,0,19;99,86,2701172000,0,21;89,99,2701242000,0,22;99,96,2701312000,0,22;90,99,2702072000,0,23;1538,99,2702142000,0,24;99,244,2702212000,0,25;99,1068,2702282000,0,26;3751,99,2703072000,0,27;99,101,2703141800,0,28;102,99,2703211800,0,29;99,97,2704041800,0,30;88,99,2704111800,0,31;99,94,2704181800,0,32;87,99,2704211800,0,;99,2922,2705021800,0,34;93,99,2705091800,0,35;99,85,2705161800,0,36;83,99,2705231800,0,37;99,243,2705301800,0,38|101@244,101,2611281300,0,14;21290,101,2612012000,3,;101,1538,2612051515,0,15;101,93,2612091900,0,15;102,101,2612121515,0,16;101,99,2612202000,0,17;101,1068,2701032000,0,19;90,101,2701102000,0,19;101,243,2701172000,0,20;3751,101,2701242000,0,21;101,86,2701312000,0,23;88,101,2702072000,0,23;85,101,2702142000,0,24;101,2922,2702212000,0,25;87,101,2702282000,0,26;101,97,2703072000,0,27;99,101,2703141800,0,28;101,83,2703211800,0,29;1538,101,2704041800,0,30;101,89,2704111800,0,31;96,101,2704181800,0,32;94,101,2704211800,0,33;101,102,2705021800,0,34;101,90,2705091800,0,35;1068,101,2705161800,0,36;101,244,2705231800,0,37;93,101,2705301800,0,38|102@85,102,2611291730,0,14;6856,102,2612022000,3,;102,89,2612051730,0,16;102,21922,2612081745,1,;102,101,2612121515,0,16;97,102,2612202000,0,17;102,243,2701032000,0,18;93,102,2701102000,0,19;102,96,2701172000,0,20;436,102,2701201745,1,;88,102,2701242000,0,21;102,360,2701272000,1,;102,87,2701312000,0,22;2922,102,2702072000,0,23;102,83,2702142000,0,24;102,94,2702212000,0,25;244,102,2702282000,0,26;102,86,2703072000,0,27;3751,102,2703141800,0,28;102,99,2703211800,0,29;90,102,2704041800,0,30;102,93,2704111800,0,31;1538,102,2704181800,0,32;102,1068,2704211800,0,33;101,102,2705021800,0,34;102,85,2705091800,0,35;243,102,2705161800,0,36;102,97,2705231800,0,37;89,102,2705301800,0,38|103@435,103,2611261745,2,;2925,103,2611301945,4,13;103,115,2612061945,4,14;103,366,2612102000,2,;114,103,2612131945,4,15;103,2572,2612191700,4,16;4007,103,2701021945,4,17;103,109,2701051945,4,18;104,103,2701091700,4,19;103,4007,2701132000,5,;103,239,2701172000,4,20;490,103,2701212000,2,;4057,103,2701242000,4,21;103,20024,2701282000,2,;103,111,2701312000,4,22;107,103,2702072000,4,23;110,103,2702142000,4,24;103,3263,2702212000,4,25;2572,103,2702282000,4,26;103,2925,2703072000,4,27;103,3997,2703141800,4,28;105,103,2703211800,4,29;103,4007,2704041800,4,30;109,103,2704111800,4,31;103,114,2704181800,4,32;113,103,2704251800,4,33;103,112,2705021800,4,34;115,103,2705091800,4,35;103,104,2705161800,4,36;17530,103,2705231800,4,37;103,118,2705301800,4,38|104@104,4007,2611291700,4,13;107,104,2612041945,4,14;104,2250,2612082000,1,;112,104,2612131130,4,15;104,111,2612191945,4,16;104,4057,2701021700,4,17;17530,104,2701051730,4,18;104,103,2701091700,4,19;104,119,2701122000,5,;105,104,2701172000,4,20;887,104,2701192000,1,;104,118,2701242000,4,21;104,166,2701272000,1,;4007,104,2701312000,4,22;104,239,2702072000,4,23;104,115,2702142000,4,24;3997,104,2702212000,4,25;104,17530,2702282000,4,26;111,104,2703072000,4,27;3263,104,2703141800,4,28;104,113,2703211800,4,29;104,107,2704041800,4,30;110,104,2704111800,4,31;104,112,2704181800,4,32;4057,104,2704251800,4,33;104,114,2705021800,4,34;109,104,2705091800,4,35;103,104,2705161800,4,36;104,2572,2705231800,4,37;2925,104,2705301800,4,38|105@20710,105,2611262000,6,;113,105,2611301730,4,13;112,105,2612061400,4,14;19246,105,2612101745,6,;105,3263,2612141730,4,15;105,20301,2612172000,6,;105,114,2612201945,4,16;118,105,2701031400,4,17;105,2572,2701061700,4,18;239,105,2701101700,4,19;105,104,2701172000,4,20;107,105,2701242000,4,21;105,118,2701262000,5,;105,109,2701312000,4,22;105,112,2702072000,4,23;3263,105,2702142000,4,24;105,4007,2702212000,4,25;110,105,2702282000,4,26;105,239,2703072000,4,27;17530,105,2703141800,4,28;105,103,2703211800,4,29;3997,105,2704041800,4,30;2925,105,2704111800,4,31;105,118,2704181800,4,32;115,105,2704251800,4,33;105,111,2705021800,4,34;4057,105,2705091800,4,35;2572,105,2705161800,4,36;105,113,2705231800,4,37;114,105,2705301800,4,38|107@17530,107,2611271945,4,13;107,104,2612041945,4,14;2572,107,2612121945,4,15;107,2923,2612152000,5,;109,107,2612201130,4,16;107,111,2701031945,4,17;4057,107,2701061400,4,18;107,3263,2701091945,4,19;112,107,2701172000,4,20;107,105,2701242000,4,21;118,107,2701312000,4,22;107,103,2702072000,4,23;107,2572,2702142000,4,24;111,107,2702212000,4,25;107,113,2702282000,4,26;3997,107,2703072000,4,27;107,114,2703141800,4,28;4007,107,2703211800,4,29;104,107,2704041800,4,30;107,17530,2704111800,4,31;107,2925,2704181800,4,32;110,107,2704251800,4,33;107,109,2705021800,4,34;239,107,2705091800,4,35;107,4057,2705161800,4,36;3263,107,2705231800,4,37;107,115,2705301800,4,38|109@118,109,2611291130,4,13;109,2925,2612071945,4,14;115,109,2612131700,4,15;114,109,2612162000,5,;109,107,2612201130,4,16;109,112,2701021400,4,17;103,109,2701051945,4,18;109,113,2701101400,4,19;114,109,2701172000,4,20;109,3997,2701242000,4,21;105,109,2701312000,4,22;109,118,2702072000,4,23;4057,109,2702142000,4,24;109,110,2702212000,4,25;239,109,2702282000,4,26;109,17530,2703072000,4,27;2925,109,2703141800,4,28;109,3263,2703211800,4,29;2572,109,2704041800,4,30;109,103,2704111800,4,31;109,115,2704181800,4,32;111,109,2704251800,4,33;107,109,2705021800,4,34;109,104,2705091800,4,35;113,109,2705161800,4,36;109,4007,2705231800,4,37;112,109,2705301800,4,38|110@110,3263,2611281945,4,13;110,3263,2612012000,5,;4057,110,2612051700,4,14;124,110,2612092000,1,;110,239,2612131400,4,15;113,110,2612181945,4,16;110,3997,2701031130,4,17;112,110,2701061945,4,18;110,111,2701101945,4,19;115,110,2701172000,4,20;110,364,2701192000,1,;110,17530,2701242000,4,21;521,110,2701272000,1,;114,110,2701312000,4,22;110,2925,2702072000,4,23;110,103,2702142000,4,24;109,110,2702212000,4,25;110,105,2702282000,4,26;118,110,2703072000,4,27;239,110,2703141800,4,28;110,4057,2703211800,4,29;3263,110,2704041800,4,30;110,104,2704111800,4,31;4007,110,2704181800,4,32;110,107,2704251800,4,33;2572,110,2705021800,4,34;110,113,2705091800,4,35;111,110,2705161800,4,36;110,112,2705231800,4,37;3997,110,2705301800,4,38|111@111,617,2611262000,2,;2572,111,2611291945,4,13;111,3997,2612032000,5,;111,118,2612061700,4,14;13083,111,2612101745,2,;111,4007,2612141945,4,15;104,111,2612191945,4,16;107,111,2701031945,4,17;111,239,2701061130,4,18;110,111,2701101945,4,19;111,3263,2701172000,4,20;622,111,2701211745,2,;111,2925,2701242000,4,21;111,89,2701282000,2,;103,111,2701312000,4,22;111,3997,2702072000,4,23;114,111,2702142000,4,24;111,107,2702212000,4,25;4007,111,2702282000,4,26;111,104,2703072000,4,27;112,111,2703141800,4,28;111,2572,2703211800,4,29;239,111,2704041800,4,30;111,113,2704111800,4,31;17530,111,2704181800,4,32;111,109,2704251800,4,33;105,111,2705021800,4,34;118,111,2705091800,4,35;111,110,2705161800,4,36;115,111,2705231800,4,37;111,4057,2705301800,4,38|112@239,112,2611281700,4,13;112,105,2612061400,4,14;112,104,2612131130,4,15;4057,112,2612181730,4,16;109,112,2701021400,4,17;112,110,2701061945,4,18;2572,112,2701101130,4,19;112,107,2701172000,4,20;4007,112,2701242000,4,21;112,17530,2701312000,4,22;105,112,2702072000,4,23;2925,112,2702142000,4,24;112,114,2702212000,4,25;3263,112,2702282000,4,26;112,4057,2703072000,4,27;112,111,2703141800,4,28;115,112,2703211800,4,29;113,112,2704041800,4,30;112,239,2704111800,4,31;104,112,2704181800,4,32;112,2572,2704251800,4,33;103,112,2705021800,4,34;112,3997,2705091800,4,35;112,118,2705161800,4,36;110,112,2705231800,4,37;112,109,2705301800,4,38|113@113,105,2611301730,4,13;114,113,2612051945,4,14;113,3997,2612121700,4,15;113,110,2612181945,4,16;2572,113,2701031400,4,17;113,115,2701061400,4,18;109,113,2701101400,4,19;113,118,2701172000,4,20;113,239,2701242000,4,21;3263,113,2701312000,4,22;113,114,2702072000,4,23;4007,113,2702142000,4,24;113,4057,2702212000,4,25;107,113,2702282000,4,26;113,2572,2703072000,4,27;115,113,2703141800,4,28;104,113,2703211800,4,29;113,112,2704041800,4,30;111,113,2704111800,4,31;3997,113,2704181800,4,32;113,103,2704251800,4,33;113,2925,2705021800,4,34;110,113,2705091800,4,35;113,109,2705161800,4,36;105,113,2705231800,4,37;113,17530,2705301800,4,38|114@3997,114,2611291400,4,13;114,113,2612051945,4,14;114,570,2612082000,1,;114,103,2612131945,4,15;114,109,2612162000,5,;105,114,2612201945,4,16;115,114,2701031700,4,17;114,2925,2701071945,4,18;118,114,2701111945,4,19;114,109,2701172000,4,20;21922,114,2701201745,1,;2572,114,2701242000,4,21;114,510,2701272000,1,;114,110,2701312000,4,22;113,114,2702072000,4,23;114,111,2702142000,4,24;112,114,2702212000,4,25;4057,114,2702282000,4,26;114,115,2703072000,4,27;107,114,2703141800,4,28;114,17530,2703211800,4,29;2925,114,2704041800,4,30;114,3997,2704111800,4,31;103,114,2704181800,4,32;114,118,2704251800,4,33;104,114,2705021800,4,34;114,4007,2705091800,4,35;114,3263,2705161800,4,36;239,114,2705231800,4,37;114,105,2705301800,4,38|115@4057,115,2611281400,4,13;103,115,2612061945,4,14;115,109,2612131700,4,15;3997,115,2612191400,4,16;115,114,2701031700,4,17;113,115,2701061400,4,18;115,17530,2701101400,4,19;115,110,2701172000,4,20;3263,115,2701242000,4,21;2925,115,2701312000,4,22;115,4057,2702072000,4,23;104,115,2702142000,4,24;118,115,2702212000,4,25;115,3997,2702282000,4,26;114,115,2703072000,4,27;115,113,2703141800,4,28;115,112,2703211800,4,29;17530,115,2704041800,4,30;115,2572,2704111800,4,31;109,115,2704181800,4,32;115,105,2704251800,4,33;239,115,2705021800,4,34;115,103,2705091800,4,35;4007,115,2705161800,4,36;115,111,2705231800,4,37;107,115,2705301800,4,38|118@118,109,2611291130,4,13;111,118,2612061700,4,14;118,4057,2612111945,4,15;3263,118,2612201700,4,16;118,105,2701031400,4,17;3997,118,2701071730,4,18;118,114,2701111945,4,19;113,118,2701172000,4,20;104,118,2701242000,4,21;105,118,2701262000,5,;118,107,2701312000,4,22;109,118,2702072000,4,23;118,17530,2702142000,4,24;118,115,2702212000,4,25;2925,118,2702282000,4,26;118,110,2703072000,4,27;2572,118,2703141800,4,28;118,239,2703211800,4,29;4057,118,2704041800,4,30;118,4007,2704111800,4,31;105,118,2704181800,4,32;114,118,2704251800,4,33;118,3263,2705021800,4,34;118,111,2705091800,4,35;112,118,2705161800,4,36;118,3997,2705231800,4,37;103,118,2705301800,4,38|122@122,10388,2611281430,7,11;7884,122,2612011700,8,;3841,122,2612051430,7,12;122,11420,2612121430,7,13;2950,122,2612191430,7,14;122,126,2701091430,7,15;122,124,2701121930,7,16;3307,122,2701161430,7,17;7911,122,2701241830,7,18;122,134,2701302000,7,19;137,122,2702062000,7,20;122,127,2702132000,7,21;268,122,2702202000,7,22;122,125,2702272000,7,23;133,122,2703032000,7,24;122,598,2703062000,7,25;131,122,2703132000,7,26;122,132,2703201800,7,27;10388,122,2704031800,7,28;122,3841,2704101800,7,29;11420,122,2704171800,7,30;122,2950,2704241800,7,31;126,122,2705081800,7,32;124,122,2705151800,7,33;122,3307,2705221330,7,34|124@124,131,2611291830,7,11;125,124,2612021945,8,;133,124,2612061430,7,12;124,110,2612092000,1,;124,3841,2612121430,7,13;11420,124,2612191730,7,14;124,2950,2701081930,7,15;122,124,2701121930,7,16;124,126,2701161430,7,17;362,124,2701192000,1,;127,124,2701231730,7,18;124,887,2701272000,1,;124,7911,2701302000,7,19;3307,124,2702062000,7,20;124,134,2702132000,7,21;137,124,2702202000,7,22;124,598,2702272000,7,23;125,124,2703032000,7,24;124,132,2703062000,7,25;10388,124,2703132000,7,26;124,268,2703201800,7,27;131,124,2704031800,7,28;124,133,2704101800,7,29;3841,124,2704171800,7,30;124,11420,2704241800,7,31;2950,124,2705081800,7,32;124,122,2705151800,7,33;126,124,2705221330,7,34|125@134,125,2611281730,7,11;125,124,2612021945,8,;125,137,2612051730,7,12;268,125,2612121730,7,13;131,125,2612191430,7,14;125,133,2701091430,7,15;10388,125,2701131730,7,16;125,132,2701161730,7,17;125,598,2701241430,7,18;3841,125,2701302000,7,19;125,2950,2702062000,7,20;126,125,2702132000,7,21;125,11420,2702202000,7,22;122,125,2702272000,7,23;125,124,2703032000,7,24;127,125,2703062000,7,25;125,3307,2703132000,7,26;7911,125,2703201800,7,27;125,134,2704031800,7,28;137,125,2704101800,7,29;125,268,2704171800,7,30;125,131,2704241800,7,31;133,125,2705081800,7,32;125,10388,2705151800,7,33;132,125,2705221330,7,34|126@126,152,2611262000,6,;126,11420,2611291430,7,11;130,126,2612021700,8,;126,7911,2612051430,7,12;126,443,2612101745,6,;2950,126,2612131430,7,13;20028,126,2612172000,6,;126,134,2612201430,7,14;122,126,2701091430,7,15;126,127,2701131930,7,16;124,126,2701161430,7,17;137,126,2701221930,7,18;126,3307,2701302000,7,19;268,126,2702062000,7,20;126,125,2702132000,7,21;133,126,2702202000,7,22;126,131,2702272000,7,23;132,126,2703032000,7,24;126,3841,2703062000,7,25;598,126,2703132000,7,26;126,10388,2703201800,7,27;11420,126,2704031800,7,28;7911,126,2704101800,7,29;126,2950,2704171800,7,30;134,126,2704241800,7,31;126,122,2705081800,7,32;127,126,2705151800,7,33;126,124,2705221330,7,34|127@127,132,2611281430,7,11;598,127,2612051430,7,12;127,133,2612111930,7,13;10388,127,2612191430,7,14;127,131,2701101630,7,15;126,127,2701131930,7,16;127,3841,2701161430,7,17;127,124,2701231730,7,18;2950,127,2701302000,7,19;127,11420,2702062000,7,20;122,127,2702132000,7,21;127,7911,2702202000,7,22;134,127,2702272000,7,23;127,3307,2703032000,7,24;127,125,2703062000,7,25;268,127,2703132000,7,26;127,137,2703201800,7,27;132,127,2704031800,7,28;127,598,2704101800,7,29;133,127,2704171800,7,30;127,10388,2704241800,7,31;131,127,2705081800,7,32;127,126,2705151800,7,33;3841,127,2705221330,7,34|131@597,131,2611261745,2,;124,131,2611291830,7,11;131,11420,2612021700,8,;131,268,2612051430,7,12;131,1895,2612102000,2,;137,131,2612131830,7,13;131,125,2612191430,7,14;127,131,2701101630,7,15;132,131,2701131930,7,16;131,133,2701171630,7,17;131,2790,2701212000,2,;131,10388,2701241630,7,18;167,131,2701282000,2,;598,131,2701302000,7,19;131,3841,2702062000,7,20;11420,131,2702132000,7,21;131,2950,2702202000,7,22;126,131,2702272000,7,23;131,7911,2703032000,7,24;134,131,2703062000,7,25;131,122,2703132000,7,26;3307,131,2703201800,7,27;131,124,2704031800,7,28;268,131,2704101800,7,29;131,137,2704171800,7,30;125,131,2704241800,7,31;131,127,2705081800,7,32;131,132,2705151800,7,33;133,131,2705221330,7,34|132@127,132,2611281430,7,11;132,129,2612011945,8,;132,3307,2612041930,7,12;132,494,2612082000,1,;7911,132,2612131630,7,13;132,137,2612181930,7,14;268,132,2701091730,7,15;132,131,2701131930,7,16;125,132,2701161730,7,17;360,132,2701202000,1,;134,132,2701231430,7,18;132,244,2701272000,1,;132,133,2701302000,7,19;132,10388,2702062000,7,20;598,132,2702132000,7,21;132,3841,2702202000,7,22;11420,132,2702272000,7,23;132,126,2703032000,7,24;124,132,2703062000,7,25;132,2950,2703132000,7,26;122,132,2703201800,7,27;132,127,2704031800,7,28;3307,132,2704101800,7,29;132,7911,2704171800,7,30;137,132,2704241800,7,31;132,268,2705081800,7,32;131,132,2705151800,7,33;132,125,2705221330,7,34|133@3307,133,2611281430,7,11;133,124,2612061430,7,12;127,133,2612111930,7,13;133,268,2612201830,7,14;125,133,2701091430,7,15;133,137,2701141930,7,16;131,133,2701171630,7,17;133,3841,2701231430,7,18;132,133,2701302000,7,19;133,598,2702062000,7,20;10388,133,2702132000,7,21;133,126,2702202000,7,22;2950,133,2702272000,7,23;133,122,2703032000,7,24;11420,133,2703062000,7,25;133,7911,2703132000,7,26;134,133,2703201800,7,27;133,3307,2704031800,7,28;124,133,2704101800,7,29;133,127,2704171800,7,30;268,133,2704241800,7,31;133,125,2705081800,7,32;137,133,2705151800,7,33;133,131,2705221330,7,34|134@134,125,2611281730,7,11;134,7017,2612011700,8,;10388,134,2612061630,7,12;134,166,2612092000,1,;134,598,2612121430,7,13;126,134,2612201430,7,14;134,3841,2701091430,7,15;11420,134,2701121730,7,16;134,2950,2701151930,7,17;134,570,2701192000,1,;134,132,2701231430,7,18;148,134,2701272000,1,;122,134,2701302000,7,19;134,7911,2702062000,7,20;124,134,2702132000,7,21;134,3307,2702202000,7,22;134,127,2702272000,7,23;268,134,2703032000,7,24;134,131,2703062000,7,25;137,134,2703132000,7,26;134,133,2703201800,7,27;125,134,2704031800,7,28;134,10388,2704101800,7,29;598,134,2704171800,7,30;134,126,2704241800,7,31;3841,134,2705081800,7,32;134,11420,2705151800,7,33;2950,134,2705221330,7,34|137@137,268,2611271930,7,11;125,137,2612051730,7,12;137,131,2612131830,7,13;132,137,2612181930,7,14;137,598,2701101430,7,15;133,137,2701141930,7,16;137,10388,2701171430,7,17;137,126,2701221930,7,18;11420,137,2701302000,7,19;137,122,2702062000,7,20;3841,137,2702132000,7,21;137,124,2702202000,7,22;3307,137,2702272000,7,23;137,2950,2703032000,7,24;7911,137,2703062000,7,25;137,134,2703132000,7,26;127,137,2703201800,7,27;268,137,2704031800,7,28;137,125,2704101800,7,29;131,137,2704171800,7,30;137,132,2704241800,7,31;598,137,2705081800,7,32;137,133,2705151800,7,33;10388,137,2705221330,7,34|160@160,273,2611281945,9,12;179,160,2612041945,9,13;362,160,2612082000,1,;160,6851,2612121615,9,14;175,160,2701031945,9,15;7868,160,2701161615,9,16;2572,160,2701202000,1,;160,172,2701231945,9,17;160,432,2701272000,1,;174,160,2701301615,9,18;160,176,2702071945,9,19;2697,160,2702132000,9,20;160,6997,2702202000,9,21;160,175,2702281945,9,22;160,169,2703062000,9,23;172,160,2703132000,9,24;160,180,2703201800,9,25;6851,160,2704031800,9,26;160,3236,2704101800,9,27;160,166,2704171800,9,28;273,160,2704241800,9,29;160,7868,2705011800,9,30;167,160,2705091845,9,31;160,2502,2705161800,9,32;170,160,2705221800,9,33;160,179,2705291800,9,34|166@2697,166,2611281945,9,12;166,172,2612051615,9,13;134,166,2612092000,1,;273,166,2612131400,9,14;166,180,2701031615,9,15;176,166,2701151945,9,16;166,521,2701192000,1,;166,6851,2701231615,9,17;104,166,2701272000,1,;167,166,2701311945,9,18;170,166,2702062000,9,19;166,2502,2702132000,9,20;166,273,2702202000,9,21;172,166,2702272000,9,22;166,176,2703062000,9,23;6997,166,2703132000,9,24;175,166,2703201800,9,25;166,169,2704031800,9,26;166,179,2704101800,9,27;160,166,2704171800,9,28;166,174,2704241800,9,29;180,166,2705011800,9,30;6851,166,2705081800,9,31;166,7868,2705161800,9,32;3236,166,2705221800,9,33;166,2697,2705291800,9,34|167@167,987,2611262000,2,;167,174,2611291945,9,12;170,167,2612061400,9,13;167,5807,2612102000,2,;167,176,2612131945,9,14;2697,167,2701031400,9,15;167,273,2701171945,9,16;11505,167,2701211745,2,;180,167,2701241945,9,17;167,131,2701282000,2,;167,166,2701311945,9,18;169,167,2702062000,9,19;167,175,2702132000,9,20;3236,167,2702202000,9,21;167,179,2702272000,9,22;174,167,2703062000,9,23;167,170,2703132000,9,24;176,167,2703211945,9,25;2502,167,2704031800,9,26;167,180,2704101800,9,27;7868,167,2704171800,9,28;167,6997,2704241800,9,29;172,167,2705011800,9,30;167,160,2705091845,9,31;167,2697,2705161800,9,32;273,167,2705221800,9,33;167,6851,2705291800,9,34|169@147,169,2611262000,2,;179,169,2611291615,9,12;169,6997,2612061615,9,13;169,597,2612101745,2,;169,174,2612131615,9,14;170,169,2701022000,9,15;169,175,2701161945,9,16;169,617,2701212000,2,;3236,169,2701241400,9,17;433,169,2701282000,2,;169,273,2701311400,9,18;169,167,2702062000,9,19;6997,169,2702132000,9,20;169,179,2702202000,9,21;176,169,2702272000,9,22;160,169,2703062000,9,23;2697,169,2703132000,9,24;169,6851,2703201800,9,25;166,169,2704031800,9,26;174,169,2704101800,9,27;169,170,2704171800,9,28;180,169,2704241800,9,29;169,2502,2705011800,9,30;169,3236,2705081800,9,31;172,169,2705161800,9,32;175,169,2705221800,9,33;169,7868,2705291800,9,34|170@2502,170,2611281945,9,12;170,167,2612061400,9,13;6997,170,2612121945,9,14;170,169,2701022000,9,15;172,170,2701161945,9,16;170,174,2701221945,9,17;176,170,2701311615,9,18;170,166,2702062000,9,19;6851,170,2702132000,9,20;175,170,2702202000,9,21;170,2502,2702272000,9,22;170,273,2703062000,9,23;167,170,2703132000,9,24;170,172,2703201800,9,25;3236,170,2704031800,9,26;170,7868,2704101800,9,27;169,170,2704171800,9,28;170,179,2704241800,9,29;170,6997,2705011800,9,30;2697,170,2705081800,9,31;180,170,2705161800,9,32;170,160,2705221800,9,33;174,170,2705291800,9,34|172@172,176,2611291400,9,12;166,172,2612051615,9,13;172,179,2612111945,9,14;273,172,2701022000,9,15;172,170,2701161945,9,16;160,172,2701231945,9,17;6851,172,2701301945,9,18;172,174,2702062000,9,19;172,180,2702132000,9,20;2502,172,2702202000,9,21;172,166,2702272000,9,22;7868,172,2703062000,9,23;172,160,2703132000,9,24;170,172,2703201800,9,25;172,175,2704031800,9,26;2697,172,2704101800,9,27;172,273,2704171800,9,28;176,172,2704241800,9,29;172,167,2705011800,9,30;6997,172,2705081800,9,31;172,169,2705161800,9,32;179,172,2705221800,9,33;172,3236,2705291800,9,34|174@262,174,2611261745,6,;167,174,2611291945,9,12;174,7868,2612051945,9,13;331,174,2612102000,6,;169,174,2612131615,9,14;174,17856,2612172000,6,;174,2502,2701022000,9,15;174,6997,2701171615,9,16;170,174,2701221945,9,17;174,160,2701301615,9,18;172,174,2702062000,9,19;179,174,2702132000,9,20;174,2697,2702202000,9,21;6997,174,2702272000,9,22;174,167,2703062000,9,23;176,174,2703132000,9,24;174,3236,2703201800,9,25;7868,174,2704031800,9,26;174,169,2704101800,9,27;174,180,2704171800,9,28;166,174,2704241800,9,29;174,273,2705011800,9,30;175,174,2705081800,9,31;174,6851,2705161800,9,32;2502,174,2705221800,9,33;174,170,2705291800,9,34|175@7868,175,2611281615,9,12;175,3236,2612051945,9,13;175,2980,2612092000,1,;2502,175,2612121945,9,14;175,160,2701031945,9,15;169,175,2701161945,9,16;175,382,2701202000,1,;175,6997,2701231945,9,17;364,175,2701272000,1,;179,175,2701301945,9,18;175,7868,2702062000,9,19;167,175,2702132000,9,20;175,170,2702202000,9,21;160,175,2702281945,9,22;175,180,2703062000,9,23;3236,175,2703132000,9,24;175,166,2703201800,9,25;172,175,2704031800,9,26;273,175,2704101800,9,27;175,2502,2704171800,9,28;6851,175,2704241800,9,29;175,2697,2705011800,9,30;175,174,2705081800,9,31;176,175,2705161800,9,32;175,169,2705221800,9,33;6997,175,2705291800,9,34|176@176,490,2611261745,2,;172,176,2611291400,9,12;176,2502,2612061945,9,13;176,85,2612101745,2,;167,176,2612131945,9,14;6997,176,2701021600,9,15;176,166,2701151945,9,16;256,176,2701212000,2,;273,176,2701241615,9,17;176,441,2701282000,2,;176,170,2701311615,9,18;160,176,2702071945,9,19;176,7868,2702132000,9,20;180,176,2702202000,9,21;176,169,2702272000,9,22;166,176,2703062000,9,23;176,174,2703132000,9,24;176,167,2703211945,9,25;2697,176,2704031800,9,26;176,6997,2704101800,9,27;3236,176,2704171800,9,28;176,172,2704241800,9,29;179,176,2705011800,9,30;2502,176,2705081800,9,31;176,175,2705161800,9,32;6851,176,2705221800,9,33;176,273,2705291800,9,34|179@179,169,2611291615,9,12;179,160,2612041945,9,13;172,179,2612111945,9,14;179,7868,2701022000,9,15;6851,179,2701171400,9,16;179,2502,2701231945,9,17;179,175,2701301945,9,18;3236,179,2702062000,9,19;179,174,2702132000,9,20;169,179,2702202000,9,21;167,179,2702272000,9,22;179,2697,2703062000,9,23;2502,179,2703132000,9,24;179,6997,2703201800,9,25;180,179,2704031800,9,26;166,179,2704101800,9,27;179,6851,2704171800,9,28;170,179,2704241800,9,29;179,176,2705011800,9,30;7868,179,2705081800,9,31;179,273,2705161800,9,32;179,172,2705221800,9,33;160,179,2705291800,9,34|180@3236,180,2611281945,9,12;180,273,2612051945,9,13;7868,180,2612121945,9,14;166,180,2701031615,9,15;180,2697,2701161945,9,16;180,167,2701241945,9,17;6997,180,2701291945,9,18;180,6851,2702062000,9,19;172,180,2702132000,9,20;180,176,2702202000,9,21;180,3236,2702272000,9,22;175,180,2703062000,9,23;180,7868,2703132000,9,24;160,180,2703201800,9,25;180,179,2704031800,9,26;167,180,2704101800,9,27;174,180,2704171800,9,28;180,169,2704241800,9,29;180,166,2705011800,9,30;273,180,2705081800,9,31;180,170,2705161800,9,32;2697,180,2705221800,9,33;180,2502,2705291800,9,34|239@239,112,2611281700,4,13;3263,239,2612061130,4,14;110,239,2612131400,4,15;239,2925,2612201400,4,16;239,17530,2701021400,4,17;111,239,2701061130,4,18;239,105,2701101700,4,19;103,239,2701172000,4,20;113,239,2701242000,4,21;239,4057,2701312000,4,22;104,239,2702072000,4,23;239,3997,2702142000,4,24;2572,239,2702212000,4,25;239,109,2702282000,4,26;105,239,2703072000,4,27;239,110,2703141800,4,28;118,239,2703211800,4,29;239,111,2704041800,4,30;112,239,2704111800,4,31;239,3263,2704181800,4,32;17530,239,2704251800,4,33;239,115,2705021800,4,34;239,107,2705091800,4,35;2925,239,2705161800,4,36;239,114,2705231800,4,37;4007,239,2705301800,4,38|243@89,243,2611292000,0,14;21717,243,2612031800,3,;243,99,2612072000,0,15;3751,243,2612112000,0,16;243,87,2612202000,0,17;102,243,2701032000,0,18;243,85,2701102000,0,19;101,243,2701172000,0,20;94,243,2701242000,0,21;243,93,2701312000,0,22;244,243,2702072000,0,23;243,88,2702142000,0,24;243,86,2702212000,0,25;97,243,2702282000,0,26;243,89,2703072000,0,27;96,243,2703141800,0,28;243,3751,2703211800,0,29;83,243,2704041800,0,30;243,90,2704111800,0,31;1068,243,2704181800,0,32;243,1538,2704211800,0,33;85,243,2705021800,0,34;87,243,2705091800,0,35;243,102,2705161800,0,36;243,2922,2705231800,0,37;99,243,2705301800,0,38|244@244,101,2611281300,0,14;22430,244,2612012000,3,;1068,244,2612062000,0,16;244,2572,2612091745,1,;244,87,2612122000,0,16;93,244,2612202000,0,17;244,96,2701032000,0,18;88,244,2701102000,0,19;244,90,2701172000,0,20;244,359,2701202000,1,;86,244,2701242000,0,22;132,244,2701272000,1,;244,3751,2701312000,0,22;244,243,2702072000,0,23;89,244,2702142000,0,24;99,244,2702212000,0,25;244,102,2702282000,0,26;83,244,2703072000,0,27;244,1538,2703141800,0,28;87,244,2703211800,0,29;244,85,2704041800,0,30;96,244,2704111800,0,31;244,93,2704181800,0,32;2922,244,2704211800,0,33;244,94,2705021800,0,34;244,88,2705091800,0,35;97,244,2705161800,0,36;101,244,2705231800,0,37;244,1068,2705301800,0,38|268@137,268,2611271930,7,11;268,3812,2612011945,8,;131,268,2612051430,7,12;268,125,2612121730,7,13;133,268,2612201830,7,14;268,132,2701091730,7,15;3841,268,2701121930,7,16;268,598,2701161430,7,17;268,11420,2701231430,7,18;10388,268,2701302000,7,19;268,126,2702062000,7,20;2950,268,2702132000,7,21;268,122,2702202000,7,22;7911,268,2702272000,7,23;268,134,2703032000,7,24;3307,268,2703062000,7,25;268,127,2703132000,7,26;124,268,2703201800,7,27;268,137,2704031800,7,28;268,131,2704101800,7,29;125,268,2704171800,7,30;268,133,2704241800,7,31;132,268,2705081800,7,32;268,3841,2705151800,7,33;598,268,2705221330,7,34|273@160,273,2611281945,9,12;180,273,2612051945,9,13;273,166,2612131400,9,14;273,172,2701022000,9,15;167,273,2701171945,9,16;273,176,2701241615,9,17;169,273,2701311400,9,18;273,2697,2702062000,9,19;273,3236,2702132000,9,20;166,273,2702202000,9,21;273,7868,2702272000,9,22;170,273,2703062000,9,23;6851,273,2703132000,9,24;273,2502,2703201800,9,25;6997,273,2704031800,9,26;273,175,2704101800,9,27;172,273,2704171800,9,28;273,160,2704241800,9,29;174,273,2705011800,9,30;273,180,2705081800,9,31;179,273,2705161800,9,32;273,167,2705221800,9,33;176,273,2705291800,9,34|306@384,306,2611291405,10,12;306,393,2612021930,10,13;349,306,2612051500,10,14;306,367,2612142000,10,15;382,306,2612191500,10,16;306,364,2612261730,10,17;306,357,2612291930,10,18;366,306,2701021500,10,19;393,306,2701051930,10,20;306,359,2701161500,10,21;373,306,2701231500,10,22;306,384,2701311400,10,23;331,306,2702061500,10,24;306,366,2702102000,10,25;364,306,2702201500,10,26;306,382,2702271500,10,27;357,306,2703032000,10,28;362,306,2703131500,10,29;306,363,2703201500,10,30;360,306,2704101400,10,31;306,388,2704171400,10,32;367,306,2704241400,10,33;306,349,2705011400,10,34;368,306,2705081400,10,35;306,370,2705151400,10,36;337,306,2705231400,10,37;306,361,2705301500,10,38|331@331,8089,2611261745,6,;331,361,2611291405,10,12;349,331,2612022015,10,13;393,331,2612051730,10,14;331,174,2612102000,6,;331,368,2612131400,10,15;443,331,2612172000,6,;331,373,2612201400,10,16;370,331,2612261500,10,17;367,331,2612291930,10,18;331,360,2701021230,10,19;331,349,2701051930,10,20;337,331,2701182000,10,21;331,382,2701232000,10,22;361,331,2701301500,10,23;331,306,2702061500,10,24;360,331,2702102000,10,25;331,367,2702201500,10,26;373,331,2702271500,10,27;331,370,2703032000,10,28;357,331,2703131500,10,29;331,388,2703201500,10,30;362,331,2704101400,10,31;331,363,2704171400,10,32;368,331,2704241400,10,33;331,393,2705011400,10,34;331,366,2705081400,10,35;384,331,2705151400,10,36;331,364,2705231400,10,37;359,331,2705301500,10,38|337@360,337,2611281500,10,12;337,359,2612022015,10,13;337,382,2612052000,10,14;370,337,2612121500,10,15;337,361,2612191230,10,16;373,337,2612261500,10,17;388,337,2612301930,10,18;337,384,2701021500,10,19;359,337,2701051930,10,20;337,331,2701182000,10,21;368,337,2701241400,10,22;337,360,2702012000,10,23;393,337,2702061500,10,24;384,337,2702102000,10,25;337,388,2702201500,10,26;361,337,2702271500,10,27;337,373,2703032000,10,28;366,337,2703131500,10,29;337,349,2703201500,10,30;367,337,2704101400,10,31;337,357,2704171400,10,32;337,370,2704241400,10,33;382,337,2705011400,10,34;337,362,2705081400,10,35;364,337,2705151400,10,36;337,306,2705231400,10,37;363,337,2705301500,10,38|349@85,349,2611261745,2,;370,349,2611291405,10,12;349,331,2612022015,10,13;349,306,2612051500,10,14;349,11706,2612102000,2,;359,349,2612131400,10,15;364,349,2612162000,11,;349,388,2612191500,10,16;367,349,2612261500,10,17;384,349,2612301930,10,18;349,362,2701021730,10,19;331,349,2701051930,10,20;349,373,2701171400,10,21;987,349,2701211745,2,;393,349,2701241400,10,22;349,13083,2701282000,2,;349,370,2701311400,10,23;357,349,2702061500,10,24;362,349,2702102000,10,25;349,384,2702201500,10,26;388,349,2702271500,10,27;349,367,2703032000,10,28;349,361,2703131500,10,29;337,349,2703201500,10,30;349,382,2704101400,10,31;368,349,2704171400,10,32;349,359,2704241400,10,33;306,349,2705011400,10,34;349,360,2705081400,10,35;366,349,2705151400,10,36;349,363,2705231400,10,37;364,349,2705301500,10,38|357@357,388,2611281500,10,12;382,357,2612021930,10,13;357,373,2612051500,10,14;364,357,2612121500,10,15;357,370,2612191500,10,16;362,357,2612261230,10,17;306,357,2612291930,10,18;357,368,2701012000,10,19;357,382,2701062015,10,20;367,357,2701171630,10,21;357,363,2701252000,10,22;388,357,2701311400,10,23;357,349,2702061500,10,24;368,357,2702102000,10,25;357,362,2702201500,10,26;370,357,2702271500,10,27;357,306,2703032000,10,28;357,331,2703131500,10,29;361,357,2703201500,10,30;357,393,2704101400,10,31;337,357,2704171400,10,32;357,364,2704241400,10,33;373,357,2705011400,10,34;357,359,2705081400,10,35;360,357,2705151400,10,36;357,366,2705231400,10,37;384,357,2705301500,10,38|359@359,382,2611291630,10,12;337,359,2612022015,10,13;367,359,2612061630,10,14;359,86,2612092000,1,;359,349,2612131400,10,15;359,360,2612201630,10,16;384,359,2612271900,10,17;370,359,2612301930,10,18;359,373,2701021500,10,19;359,337,2701051930,10,20;306,359,2701161500,10,21;244,359,2701202000,1,;359,361,2701231730,10,22;359,21922,2701272000,1,;382,359,2701311630,10,23;359,364,2702061500,10,24;373,359,2702102000,10,25;359,370,2702201500,10,26;360,359,2702271500,10,27;359,384,2703032000,10,28;363,359,2703131500,10,29;359,366,2703201500,10,30;388,359,2704101400,10,31;359,362,2704171400,10,32;349,359,2704241400,10,33;359,367,2705011400,10,34;357,359,2705081400,10,35;359,393,2705151400,10,36;368,359,2705231400,10,37;359,331,2705301500,10,38|360@360,337,2611281500,10,12;361,360,2612022015,10,13;360,388,2612051500,10,14;360,11420,2612082000,1,;384,360,2612131900,10,15;359,360,2612201630,10,16;360,393,2612271630,10,17;360,366,2612301930,10,18;331,360,2701021230,10,19;360,361,2701072000,10,20;362,360,2701161730,10,21;360,132,2701202000,1,;360,364,2701241630,10,22;102,360,2701272000,1,;337,360,2702012000,10,23;360,363,2702061500,10,24;360,331,2702102000,10,25;393,360,2702201500,10,26;360,359,2702271500,10,27;366,360,2703032000,10,28;360,368,2703131500,10,29;382,360,2703201500,10,30;360,306,2704101400,10,31;373,360,2704171400,10,32;360,384,2704241400,10,33;388,360,2705011400,10,34;349,360,2705081400,10,35;360,357,2705151400,10,36;367,360,2705231400,10,37;360,370,2705301500,10,38|361@331,361,2611291405,10,12;361,360,2612022015,10,13;361,366,2612061400,10,14;373,361,2612121500,10,15;337,361,2612191230,10,16;361,382,2612262000,10,17;361,393,2612301930,10,18;363,361,2701031400,10,19;360,361,2701072000,10,20;361,370,2701161500,10,21;359,361,2701231730,10,22;361,331,2701301500,10,23;368,361,2702061500,10,24;361,363,2702102000,10,25;382,361,2702201500,10,26;361,337,2702271500,10,27;393,361,2703032000,10,28;349,361,2703131500,10,29;361,357,2703201500,10,30;364,361,2704101400,10,31;361,367,2704171400,10,32;361,373,2704241400,10,33;366,361,2705011400,10,34;361,388,2705081400,10,35;362,361,2705151400,10,36;361,384,2705231400,10,37;306,361,2705301500,10,38|362@373,362,2611281730,10,12;362,368,2612022015,10,13;362,384,2612051500,10,14;362,160,2612082000,1,;388,362,2612131630,10,15;363,362,2612212000,10,16;362,357,2612261230,10,17;362,364,2612302015,10,18;349,362,2701021730,10,19;368,362,2701051930,10,20;362,360,2701161730,10,21;362,124,2701192000,1,;370,362,2701231500,10,22;494,362,2701272000,1,;362,373,2701301500,10,23;366,362,2702061500,10,24;362,349,2702102000,10,25;357,362,2702201500,10,26;362,363,2702271500,10,27;364,362,2703032000,10,28;362,306,2703131500,10,29;393,362,2703201500,10,30;362,331,2704101400,10,31;359,362,2704171400,10,32;362,388,2704241400,10,33;384,362,2705011400,10,34;337,362,2705081400,10,35;362,361,2705151400,10,36;382,362,2705231400,10,37;362,367,2705301500,10,38|363@393,363,2611272000,10,12;363,384,2612021930,10,13;363,364,2612051230,10,14;382,363,2612121730,10,15;363,362,2612212000,10,16;388,363,2612271400,10,17;373,363,2612302015,10,18;363,361,2701031400,10,19;384,363,2701061930,10,20;363,366,2701161500,10,21;357,363,2701252000,10,22;363,393,2701301730,10,23;360,363,2702061500,10,24;361,363,2702102000,10,25;363,373,2702201500,10,26;362,363,2702271500,10,27;363,388,2703032000,10,28;363,359,2703131500,10,29;306,363,2703201500,10,30;363,370,2704101400,10,31;331,363,2704171400,10,32;363,382,2704241400,10,33;364,363,2705011400,10,34;367,363,2705081400,10,35;363,368,2705151400,10,36;349,363,2705231400,10,37;363,337,2705301500,10,38|364@368,364,2611291200,10,12;364,366,2612021930,10,13;363,364,2612051230,10,14;364,437,2612092000,1,;364,357,2612121500,10,15;364,349,2612162000,11,;364,367,2612191730,10,16;306,364,2612261730,10,17;362,364,2612302015,10,18;364,388,2701021500,10,19;366,364,2701052015,10,20;364,384,2701161500,10,21;110,364,2701192000,1,;360,364,2701241630,10,22;364,175,2701272000,1,;364,368,2701301230,10,23;359,364,2702061500,10,24;388,364,2702102000,10,25;364,306,2702201500,10,26;367,364,2702271500,10,27;364,362,2703032000,10,28;364,373,2703131500,10,29;370,364,2703201500,10,30;364,361,2704101400,10,31;393,364,2704171400,10,32;357,364,2704241400,10,33;364,363,2705011400,10,34;382,364,2705081400,10,35;364,337,2705151400,10,36;331,364,2705231400,10,37;364,349,2705301500,10,38|366@366,11505,2611262000,2,;366,367,2611291405,10,12;364,366,2612021930,10,13;361,366,2612061400,10,14;103,366,2612102000,2,;366,393,2612131400,10,15;384,366,2612161930,11,;366,384,2612201400,10,16;368,366,2612261500,10,17;360,366,2612301930,10,18;366,306,2701021500,10,19;366,364,2701052015,10,20;363,366,2701161500,10,21;441,366,2701212000,2,;366,388,2701241400,10,22;366,490,2701282000,2,;367,366,2701311400,10,23;366,362,2702061500,10,24;306,366,2702102000,10,25;366,368,2702201500,10,26;384,366,2702271500,10,27;366,360,2703032000,10,28;366,337,2703131500,10,29;359,366,2703201500,10,30;366,373,2704101400,10,31;370,366,2704171400,10,32;393,366,2704241400,10,33;366,361,2705011400,10,34;331,366,2705081400,10,35;366,349,2705151400,10,36;357,366,2705231400,10,37;366,382,2705301500,10,38|367@366,367,2611291405,10,12;367,370,2612032000,10,13;367,359,2612061630,10,14;306,367,2612142000,10,15;364,367,2612191730,10,16;367,349,2612261500,10,17;367,331,2612291930,10,18;382,367,2701031630,10,19;370,367,2701061930,10,20;367,357,2701171630,10,21;384,367,2701241400,10,22;367,366,2701311400,10,23;373,367,2702061500,10,24;367,382,2702102000,10,25;331,367,2702201500,10,26;367,364,2702271500,10,27;349,367,2703032000,10,28;367,393,2703131500,10,29;368,367,2703201500,10,30;367,337,2704101400,10,31;361,367,2704171400,10,32;367,306,2704241400,10,33;359,367,2705011400,10,34;367,363,2705081400,10,35;388,367,2705151400,10,36;367,360,2705231400,10,37;362,367,2705301500,10,38|368@368,364,2611291200,10,12;362,368,2612022015,10,13;368,370,2612061400,10,14;331,368,2612131400,10,15;3891,368,2612172000,11,;393,368,2612201400,10,16;368,366,2612261500,10,17;368,382,2612292015,10,18;357,368,2701012000,10,19;368,362,2701051930,10,20;388,368,2701161230,10,21;368,337,2701241400,10,22;364,368,2701301230,10,23;368,361,2702061500,10,24;368,357,2702102000,10,25;366,368,2702201500,10,26;368,393,2702271500,10,27;382,368,2703032000,10,28;360,368,2703131500,10,29;368,367,2703201500,10,30;384,368,2704101400,10,31;368,349,2704171400,10,32;368,331,2704241400,10,33;370,368,2705011400,10,34;368,306,2705081400,10,35;363,368,2705151400,10,36;368,359,2705231400,10,37;373,368,2705301500,10,38|370@370,349,2611291405,10,12;367,370,2612032000,10,13;368,370,2612061400,10,14;370,337,2612121500,10,15;357,370,2612191500,10,16;370,331,2612261500,10,17;370,359,2612301930,10,18;393,370,2701021500,10,19;370,367,2701061930,10,20;361,370,2701161500,10,21;370,362,2701231500,10,22;349,370,2701311400,10,23;370,382,2702061500,10,24;370,393,2702102000,10,25;359,370,2702201500,10,26;370,357,2702271500,10,27;331,370,2703032000,10,28;384,370,2703131500,10,29;370,364,2703201500,10,30;363,370,2704101400,10,31;370,366,2704171400,10,32;337,370,2704241400,10,33;370,368,2705011400,10,34;370,373,2705081400,10,35;306,370,2705151400,10,36;370,388,2705231400,10,37;360,370,2705301500,10,38|373@373,362,2611281730,10,12;388,373,2612012000,10,13;357,373,2612051500,10,14;373,361,2612121500,10,15;331,373,2612201400,10,16;373,337,2612261500,10,17;373,363,2612302015,10,18;359,373,2701021500,10,19;373,388,2701061930,10,20;349,373,2701171400,10,21;373,306,2701231500,10,22;362,373,2701301500,10,23;373,367,2702061500,10,24;373,359,2702102000,10,25;363,373,2702201500,10,26;373,331,2702271500,10,27;337,373,2703032000,10,28;364,373,2703131500,10,29;373,384,2703201500,10,30;366,373,2704101400,10,31;373,360,2704171400,10,32;361,373,2704241400,10,33;373,357,2705011400,10,34;370,373,2705081400,10,35;373,382,2705151400,10,36;393,373,2705231400,10,37;373,368,2705301500,10,38|382@359,382,2611291630,10,12;382,357,2612021930,10,13;337,382,2612052000,10,14;83,382,2612082000,1,;382,363,2612121730,10,15;382,387,2612152000,11,;382,306,2612191500,10,16;361,382,2612262000,10,17;368,382,2612292015,10,18;382,367,2701031630,10,19;357,382,2701062015,10,20;382,393,2701161500,10,21;175,382,2701202000,1,;331,382,2701232000,10,22;382,2250,2701272000,1,;382,359,2701311630,10,23;370,382,2702061500,10,24;367,382,2702102000,10,25;382,361,2702201500,10,26;306,382,2702271500,10,27;382,368,2703032000,10,28;388,382,2703131500,10,29;382,360,2703201500,10,30;349,382,2704101400,10,31;382,384,2704171400,10,32;363,382,2704241400,10,33;382,337,2705011400,10,34;382,364,2705081400,10,35;373,382,2705151400,10,36;382,362,2705231400,10,37;366,382,2705301500,10,38|384@384,89,2611262000,2,;384,306,2611291405,10,12;363,384,2612021930,10,13;362,384,2612051500,10,14;11505,384,2612101745,2,;384,360,2612131900,10,15;384,366,2612161930,11,;366,384,2612201400,10,16;384,359,2612271900,10,17;384,349,2612301930,10,18;337,384,2701021500,10,19;384,363,2701061930,10,20;364,384,2701161500,10,21;384,433,2701212000,2,;384,367,2701241400,10,22;2790,384,2701282000,2,;306,384,2701311400,10,23;384,388,2702061500,10,24;384,337,2702102000,10,25;349,384,2702201500,10,26;384,366,2702271500,10,27;359,384,2703032000,10,28;384,370,2703131500,10,29;373,384,2703201500,10,30;384,368,2704101400,10,31;382,384,2704171400,10,32;360,384,2704241400,10,33;384,362,2705011400,10,34;393,384,2705081400,10,35;384,331,2705151400,10,36;361,384,2705231400,10,37;384,357,2705301500,10,38|388@357,388,2611281500,10,12;388,373,2612012000,10,13;360,388,2612051500,10,14;388,362,2612131630,10,15;349,388,2612191500,10,16;388,363,2612271400,10,17;388,337,2612301930,10,18;364,388,2701021500,10,19;373,388,2701061930,10,20;388,368,2701161230,10,21;366,388,2701241400,10,22;388,357,2701311400,10,23;384,388,2702061500,10,24;388,364,2702102000,10,25;337,388,2702201500,10,26;388,349,2702271500,10,27;363,388,2703032000,10,28;388,382,2703131500,10,29;331,388,2703201500,10,30;388,359,2704101400,10,31;306,388,2704171400,10,32;362,388,2704241400,10,33;388,360,2705011400,10,34;361,388,2705081400,10,35;388,367,2705151400,10,36;370,388,2705231400,10,37;388,393,2705301500,10,38|393@393,363,2611272000,10,12;306,393,2612021930,10,13;393,331,2612051730,10,14;366,393,2612131400,10,15;393,368,2612201400,10,16;360,393,2612271630,10,17;361,393,2612301930,10,18;393,370,2701021500,10,19;393,306,2701051930,10,20;382,393,2701161500,10,21;393,349,2701241400,10,22;363,393,2701301730,10,23;393,337,2702061500,10,24;370,393,2702102000,10,25;393,360,2702201500,10,26;368,393,2702271500,10,27;393,361,2703032000,10,28;367,393,2703131500,10,29;393,362,2703201500,10,30;357,393,2704101400,10,31;393,364,2704171400,10,32;393,366,2704241400,10,33;331,393,2705011400,10,34;393,384,2705081400,10,35;359,393,2705151400,10,36;393,373,2705231400,10,37;388,393,2705301500,10,38|598@2950,598,2611281430,7,11;598,127,2612051430,7,12;134,598,2612121430,7,13;598,7911,2612201630,7,14;137,598,2701101430,7,15;598,3307,2701131930,7,16;268,598,2701161430,7,17;125,598,2701241430,7,18;598,131,2701302000,7,19;133,598,2702062000,7,20;598,132,2702132000,7,21;10388,598,2702202000,7,22;124,598,2702272000,7,23;598,3841,2703032000,7,24;122,598,2703062000,7,25;598,126,2703132000,7,26;11420,598,2703201800,7,27;598,2950,2704031800,7,28;127,598,2704101800,7,29;598,134,2704171800,7,30;7911,598,2704241800,7,31;598,137,2705081800,7,32;3307,598,2705151800,7,33;598,268,2705221330,7,34|1068@3751,1068,2611281730,0,14;83,1068,2612022030,0,15;1068,244,2612062000,0,16;148,1068,2612092000,1,;1068,94,2612131300,0,17;85,1068,2612202000,0,18;101,1068,2701032000,0,19;1068,87,2701102000,0,20;1068,89,2701172000,0,21;2980,1068,2701191745,1,;90,1068,2701242000,0,22;1068,436,2701272000,1,;1068,88,2701312000,0,23;97,1068,2702142000,0,24;1068,3751,2702212000,0,25;99,1068,2702282000,0,26;1068,85,2703072000,0,27;87,1068,2703141800,0,28;1068,2922,2703211800,0,29;86,1068,2704041800,0,30;1068,1538,2704111800,0,31;1068,243,2704181800,0,32;102,1068,2704211800,0,33;1068,96,2705021800,0,34;94,1068,2705091800,0,35;1068,101,2705161800,0,36;1068,93,2705231800,0,37;244,1068,2705301800,0,38|1538@1538,87,2611272000,0,14;9449,1538,2612011800,3,;101,1538,2612051515,0,15;1538,96,2612121300,0,16;2922,1538,2612202000,0,17;1538,94,2701032000,0,18;86,1538,2701102000,0,20;1538,88,2701172000,0,20;93,1538,2701242000,0,21;1538,89,2701312000,0,23;3751,1538,2702072000,0,23;1538,99,2702142000,0,24;83,1538,2702212000,0,25;1538,90,2702282000,0,26;94,1538,2703072000,0,27;244,1538,2703141800,0,28;1538,97,2703211800,0,29;1538,101,2704041800,0,30;1068,1538,2704111800,0,31;1538,102,2704181800,0,32;243,1538,2704211800,0,33;1538,86,2705021800,0,34;96,1538,2705091800,0,35;1538,2922,2705161800,0,36;87,1538,2705231800,0,37;1538,85,2705301800,0,38|2502@2502,170,2611281945,9,12;176,2502,2612061945,9,13;2502,175,2612121945,9,14;174,2502,2701022000,9,15;2502,3236,2701161945,9,16;179,2502,2701231945,9,17;2697,2502,2701301945,9,18;2502,6997,2702062000,9,19;166,2502,2702132000,9,20;2502,172,2702202000,9,21;170,2502,2702272000,9,22;3236,2502,2703062000,9,23;2502,179,2703132000,9,24;273,2502,2703201800,9,25;2502,167,2704031800,9,26;2502,6851,2704101800,9,27;175,2502,2704171800,9,28;2502,7868,2704241800,9,29;169,2502,2705011800,9,30;2502,176,2705081800,9,31;160,2502,2705161800,9,32;2502,174,2705221800,9,33;180,2502,2705291800,9,34|2572@2572,111,2611291945,4,13;2572,4050,2612022000,5,;4007,2572,2612051400,4,14;244,2572,2612091745,1,;2572,107,2612121945,4,15;103,2572,2612191700,4,16;2572,113,2701031400,4,17;105,2572,2701061700,4,18;2572,112,2701101130,4,19;2925,2572,2701172000,4,20;2572,160,2701202000,1,;2572,114,2701242000,4,21;83,2572,2701272000,1,;3997,2572,2701312000,4,22;2572,4007,2702072000,4,23;107,2572,2702142000,4,24;2572,239,2702212000,4,25;2572,103,2702282000,4,26;113,2572,2703072000,4,27;2572,118,2703141800,4,28;111,2572,2703211800,4,29;2572,109,2704041800,4,30;115,2572,2704111800,4,31;2572,4057,2704181800,4,32;112,2572,2704251800,4,33;2572,110,2705021800,4,34;17530,2572,2705091800,4,35;2572,105,2705161800,4,36;104,2572,2705231800,4,37;2572,3263,2705301800,4,38|2697@2697,166,2611281945,9,12;6851,2697,2612051945,9,13;3236,2697,2612121945,9,14;2697,167,2701031400,9,15;180,2697,2701161945,9,16;2697,7868,2701231945,9,17;2697,2502,2701301945,9,18;273,2697,2702062000,9,19;2697,160,2702132000,9,20;174,2697,2702202000,9,21;2697,6851,2702272000,9,22;179,2697,2703062000,9,23;2697,169,2703132000,9,24;7868,2697,2703201800,9,25;2697,176,2704031800,9,26;2697,172,2704101800,9,27;6997,2697,2704171800,9,28;2697,3236,2704241800,9,29;175,2697,2705011800,9,30;2697,170,2705081800,9,31;167,2697,2705161800,9,32;2697,180,2705221800,9,33;166,2697,2705291800,9,34|2922@20025,2922,2611261745,6,;88,2922,2611302000,0,14;22439,2922,2612031800,3,;2922,94,2612061730,0,15;2922,20703,2612101745,6,;89,2922,2612131730,0,17;139,2922,2612172000,6,;2922,1538,2612202000,0,17;86,2922,2701032000,0,19;3751,2922,2701102000,0,19;2922,93,2701172000,0,20;2922,97,2701242000,0,21;85,2922,2701312000,0,22;2922,102,2702072000,0,23;87,2922,2702142000,0,24;101,2922,2702212000,0,25;2922,96,2702282000,0,26;90,2922,2703072000,0,27;2922,89,2703141800,0,28;1068,2922,2703211800,0,29;2922,88,2704041800,0,30;94,2922,2704111800,0,31;2922,86,2704181800,0,32;2922,244,2704211800,0,33;99,2922,2705021800,0,34;2922,3751,2705091800,0,35;1538,2922,2705161800,0,36;243,2922,2705231800,0,37;2922,83,2705301800,0,38|2925@2925,103,2611301945,4,13;109,2925,2612071945,4,14;2925,17530,2612121400,4,15;239,2925,2612201400,4,16;2925,3263,2701021130,4,17;114,2925,2701071945,4,18;2925,3997,2701111730,4,19;2925,2572,2701172000,4,20;111,2925,2701242000,4,21;2925,115,2701312000,4,22;110,2925,2702072000,4,23;2925,112,2702142000,4,24;17530,2925,2702212000,4,25;2925,118,2702282000,4,26;103,2925,2703072000,4,27;2925,109,2703141800,4,28;3997,2925,2703211800,4,29;2925,114,2704041800,4,30;2925,105,2704111800,4,31;107,2925,2704181800,4,32;2925,4007,2704251800,4,33;113,2925,2705021800,4,34;3263,2925,2705091800,4,35;2925,239,2705161800,4,36;4057,2925,2705231800,4,37;2925,104,2705301800,4,38|2950@2950,598,2611281430,7,11;11420,2950,2612051430,7,12;2950,126,2612131430,7,13;2950,122,2612191430,7,14;124,2950,2701081930,7,15;2950,7911,2701121930,7,16;134,2950,2701151930,7,17;3307,2950,2701231430,7,18;2950,127,2701302000,7,19;125,2950,2702062000,7,20;2950,268,2702132000,7,21;131,2950,2702202000,7,22;2950,133,2702272000,7,23;137,2950,2703032000,7,24;2950,10388,2703062000,7,25;132,2950,2703132000,7,26;2950,3841,2703201800,7,27;598,2950,2704031800,7,28;2950,11420,2704101800,7,29;126,2950,2704171800,7,30;122,2950,2704241800,7,31;2950,124,2705081800,7,32;7911,2950,2705151800,7,33;2950,134,2705221330,7,34|3236@3236,180,2611281945,9,12;175,3236,2612051945,9,13;3236,2697,2612121945,9,14;6851,3236,2701031615,9,15;2502,3236,2701161945,9,16;3236,169,2701241400,9,17;7868,3236,2701301945,9,18;3236,179,2702062000,9,19;273,3236,2702132000,9,20;3236,167,2702202000,9,21;180,3236,2702272000,9,22;3236,2502,2703062000,9,23;3236,175,2703132000,9,24;174,3236,2703201800,9,25;3236,170,2704031800,9,26;160,3236,2704101800,9,27;3236,176,2704171800,9,28;2697,3236,2704241800,9,29;3236,6851,2705011800,9,30;169,3236,2705081800,9,31;6997,3236,2705161800,9,32;3236,166,2705221800,9,33;172,3236,2705291800,9,34|3263@110,3263,2611281945,4,13;110,3263,2612012000,5,;3263,239,2612061130,4,14;105,3263,2612141730,4,15;3263,118,2612201700,4,16;2925,3263,2701021130,4,17;3263,4007,2701051730,4,18;107,3263,2701091945,4,19;111,3263,2701172000,4,20;3263,115,2701242000,4,21;3263,113,2701312000,4,22;17530,3263,2702072000,4,23;3263,105,2702142000,4,24;103,3263,2702212000,4,25;3263,112,2702282000,4,26;4007,3263,2703072000,4,27;3263,104,2703141800,4,28;109,3263,2703211800,4,29;3263,110,2704041800,4,30;4057,3263,2704111800,4,31;239,3263,2704181800,4,32;3263,3997,2704251800,4,33;118,3263,2705021800,4,34;3263,2925,2705091800,4,35;114,3263,2705161800,4,36;3263,107,2705231800,4,37;2572,3263,2705301800,4,38|3307@3307,133,2611281430,7,11;132,3307,2612041930,7,12;3307,10388,2612121430,7,13;3841,3307,2612191430,7,14;3307,11420,2701091430,7,15;598,3307,2701131930,7,16;3307,122,2701161430,7,17;3307,2950,2701231430,7,18;126,3307,2701302000,7,19;3307,124,2702062000,7,20;7911,3307,2702132000,7,21;134,3307,2702202000,7,22;3307,137,2702272000,7,23;127,3307,2703032000,7,24;3307,268,2703062000,7,25;125,3307,2703132000,7,26;3307,131,2703201800,7,27;133,3307,2704031800,7,28;3307,132,2704101800,7,29;10388,3307,2704171800,7,30;3307,3841,2704241800,7,31;11420,3307,2705081800,7,32;3307,598,2705151800,7,33;122,3307,2705221330,7,34|3751@3751,1068,2611281730,0,14;5419,3751,2612012000,3,;97,3751,2612061300,0,15;3751,243,2612112000,0,16;96,3751,2612202000,0,17;99,3751,2701032000,0,18;3751,2922,2701102000,0,19;83,3751,2701172000,0,21;3751,101,2701242000,0,21;244,3751,2701312000,0,22;3751,1538,2702072000,0,23;3751,90,2702142000,0,24;1068,3751,2702212000,0,25;89,3751,2702282000,0,26;3751,99,2703072000,0,27;3751,102,2703141800,0,28;243,3751,2703211800,0,29;3751,96,2704041800,0,30;85,3751,2704111800,0,31;3751,97,2704181800,0,32;86,3751,2704211800,0,33;3751,88,2705021800,0,34;2922,3751,2705091800,0,35;3751,93,2705161800,0,36;94,3751,2705231800,0,37;3751,87,2705301800,0,38|3841@7911,3841,2611291630,7,11;121,3841,2612021945,8,;3841,122,2612051430,7,12;124,3841,2612121430,7,13;3841,3307,2612191430,7,14;134,3841,2701091430,7,15;3841,268,2701121930,7,16;127,3841,2701161430,7,17;133,3841,2701231430,7,18;3841,125,2701302000,7,19;131,3841,2702062000,7,20;3841,137,2702132000,7,21;132,3841,2702202000,7,22;3841,10388,2702272000,7,23;598,3841,2703032000,7,24;126,3841,2703062000,7,25;3841,11420,2703132000,7,26;2950,3841,2703201800,7,27;3841,7911,2704031800,7,28;122,3841,2704101800,7,29;3841,124,2704171800,7,30;3307,3841,2704241800,7,31;3841,134,2705081800,7,32;268,3841,2705151800,7,33;3841,127,2705221330,7,34|3997@3997,114,2611291400,4,13;111,3997,2612032000,5,;17530,3997,2612071730,4,14;113,3997,2612121700,4,15;3997,115,2612191400,4,16;110,3997,2701031130,4,17;3997,118,2701071730,4,18;2925,3997,2701111730,4,19;3997,4007,2701172000,4,20;109,3997,2701242000,4,21;3997,2572,2701312000,4,22;111,3997,2702072000,4,23;239,3997,2702142000,4,24;3997,104,2702212000,4,25;115,3997,2702282000,4,26;3997,107,2703072000,4,27;103,3997,2703141800,4,28;3997,2925,2703211800,4,29;3997,105,2704041800,4,30;114,3997,2704111800,4,31;3997,113,2704181800,4,32;3263,3997,2704251800,4,33;3997,4057,2705021800,4,34;112,3997,2705091800,4,35;3997,17530,2705161800,4,36;118,3997,2705231800,4,37;3997,110,2705301800,4,38|4007@104,4007,2611291700,4,13;4007,2572,2612051400,4,14;111,4007,2612141945,4,15;17530,4007,2612201400,4,16;4007,103,2701021945,4,17;3263,4007,2701051730,4,18;4007,4057,2701091400,4,19;103,4007,2701132000,5,;3997,4007,2701172000,4,20;4007,112,2701242000,4,21;4007,104,2701312000,4,22;2572,4007,2702072000,4,23;4007,113,2702142000,4,24;105,4007,2702212000,4,25;4007,111,2702282000,4,26;4007,3263,2703072000,4,27;4057,4007,2703141800,4,28;4007,107,2703211800,4,29;103,4007,2704041800,4,30;118,4007,2704111800,4,31;4007,110,2704181800,4,32;2925,4007,2704251800,4,33;4007,17530,2705021800,4,34;114,4007,2705091800,4,35;4007,115,2705161800,4,36;109,4007,2705231800,4,37;4007,239,2705301800,4,38|4057@4057,115,2611281400,4,13;4057,110,2612051700,4,14;118,4057,2612111945,4,15;4057,112,2612181730,4,16;104,4057,2701021700,4,17;4057,107,2701061400,4,18;4007,4057,2701091400,4,19;17530,4057,2701172000,4,20;4057,103,2701242000,4,21;239,4057,2701312000,4,22;115,4057,2702072000,4,23;4057,109,2702142000,4,24;113,4057,2702212000,4,25;4057,114,2702282000,4,26;112,4057,2703072000,4,27;4057,4007,2703141800,4,28;110,4057,2703211800,4,29;4057,118,2704041800,4,30;4057,3263,2704111800,4,31;2572,4057,2704181800,4,32;4057,104,2704251800,4,33;3997,4057,2705021800,4,34;4057,105,2705091800,4,35;107,4057,2705161800,4,36;4057,2925,2705231800,4,37;111,4057,2705301800,4,38|6851@6997,6851,2611271945,9,12;6851,2697,2612051945,9,13;160,6851,2612121615,9,14;6851,3236,2701031615,9,15;6851,179,2701171400,9,16;166,6851,2701231615,9,17;6851,172,2701301945,9,18;180,6851,2702062000,9,19;6851,170,2702132000,9,20;7868,6851,2702202000,9,21;2697,6851,2702272000,9,22;6851,6997,2703062000,9,23;6851,273,2703132000,9,24;169,6851,2703201800,9,25;6851,160,2704031800,9,26;2502,6851,2704101800,9,27;179,6851,2704171800,9,28;6851,175,2704241800,9,29;3236,6851,2705011800,9,30;6851,166,2705081800,9,31;174,6851,2705161800,9,32;6851,176,2705221800,9,33;167,6851,2705291800,9,34|6997@6997,6851,2611271945,9,12;169,6997,2612061615,9,13;6997,170,2612121945,9,14;6997,176,2701021600,9,15;174,6997,2701171615,9,16;175,6997,2701231945,9,17;6997,180,2701291945,9,18;2502,6997,2702062000,9,19;6997,169,2702132000,9,20;160,6997,2702202000,9,21;6997,174,2702272000,9,22;6851,6997,2703062000,9,23;6997,166,2703132000,9,24;179,6997,2703201800,9,25;6997,273,2704031800,9,26;176,6997,2704101800,9,27;6997,2697,2704171800,9,28;167,6997,2704241800,9,29;170,6997,2705011800,9,30;6997,172,2705081800,9,31;6997,3236,2705161800,9,32;7868,6997,2705221800,9,33;6997,175,2705291800,9,34|7868@7868,175,2611281615,9,12;174,7868,2612051945,9,13;7868,180,2612121945,9,14;179,7868,2701022000,9,15;7868,160,2701161615,9,16;2697,7868,2701231945,9,17;7868,3236,2701301945,9,18;175,7868,2702062000,9,19;176,7868,2702132000,9,20;7868,6851,2702202000,9,21;273,7868,2702272000,9,22;7868,172,2703062000,9,23;180,7868,2703132000,9,24;7868,2697,2703201800,9,25;7868,174,2704031800,9,26;170,7868,2704101800,9,27;7868,167,2704171800,9,28;2502,7868,2704241800,9,29;160,7868,2705011800,9,30;7868,179,2705081800,9,31;166,7868,2705161800,9,32;7868,6997,2705221800,9,33;169,7868,2705291800,9,34|7911@7911,3746,2611262000,2,;7911,3841,2611291630,7,11;126,7911,2612051430,7,12;441,7911,2612101745,2,;7911,132,2612131630,7,13;598,7911,2612201630,7,14;7911,10388,2701091430,7,15;2950,7911,2701121930,7,16;7911,11420,2701161430,7,17;435,7911,2701211745,2,;7911,122,2701241830,7,18;7911,622,2701282000,2,;124,7911,2701302000,7,19;134,7911,2702062000,7,20;7911,3307,2702132000,7,21;127,7911,2702202000,7,22;7911,268,2702272000,7,23;131,7911,2703032000,7,24;7911,137,2703062000,7,25;133,7911,2703132000,7,26;7911,125,2703201800,7,27;3841,7911,2704031800,7,28;7911,126,2704101800,7,29;132,7911,2704171800,7,30;7911,598,2704241800,7,31;10388,7911,2705081800,7,32;7911,2950,2705151800,7,33;11420,7911,2705221330,7,34|10388@122,10388,2611281430,7,11;10388,134,2612061630,7,12;3307,10388,2612121430,7,13;10388,127,2612191430,7,14;7911,10388,2701091430,7,15;10388,125,2701131730,7,16;137,10388,2701171430,7,17;131,10388,2701241630,7,18;10388,268,2701302000,7,19;132,10388,2702062000,7,20;10388,133,2702132000,7,21;10388,598,2702202000,7,22;3841,10388,2702272000,7,23;10388,11420,2703032000,7,24;2950,10388,2703062000,7,25;10388,124,2703132000,7,26;126,10388,2703201800,7,27;10388,122,2704031800,7,28;134,10388,2704101800,7,29;10388,3307,2704171800,7,30;127,10388,2704241800,7,31;10388,7911,2705081800,7,32;125,10388,2705151800,7,33;10388,137,2705221330,7,34|11420@126,11420,2611291430,7,11;131,11420,2612021700,8,;11420,2950,2612051430,7,12;360,11420,2612082000,1,;122,11420,2612121430,7,13;11420,124,2612191730,7,14;3307,11420,2701091430,7,15;11420,134,2701121730,7,16;7911,11420,2701161430,7,17;11420,493,2701202000,1,;268,11420,2701231430,7,18;142,11420,2701272000,1,;11420,137,2701302000,7,19;127,11420,2702062000,7,20;11420,131,2702132000,7,21;125,11420,2702202000,7,22;11420,132,2702272000,7,23;10388,11420,2703032000,7,24;11420,133,2703062000,7,25;3841,11420,2703132000,7,26;11420,598,2703201800,7,27;11420,126,2704031800,7,28;2950,11420,2704101800,7,29;11420,122,2704171800,7,30;124,11420,2704241800,7,31;11420,3307,2705081800,7,32;134,11420,2705151800,7,33;11420,7911,2705221330,7,34|17530@17530,107,2611271945,4,13;17530,3997,2612071730,4,14;2925,17530,2612121400,4,15;17530,4007,2612201400,4,16;239,17530,2701021400,4,17;17530,104,2701051730,4,18;115,17530,2701101400,4,19;17530,4057,2701172000,4,20;110,17530,2701242000,4,21;112,17530,2701312000,4,22;17530,3263,2702072000,4,23;118,17530,2702142000,4,24;17530,2925,2702212000,4,25;104,17530,2702282000,4,26;109,17530,2703072000,4,27;17530,105,2703141800,4,28;114,17530,2703211800,4,29;17530,115,2704041800,4,30;107,17530,2704111800,4,31;17530,111,2704181800,4,32;17530,239,2704251800,4,33;4007,17530,2705021800,4,34;17530,2572,2705091800,4,35;3997,17530,2705161800,4,36;17530,103,2705231800,4,37;113,17530,2705301800,4,38';
let FIXTURE_ROWS = {};
function fixtureRows(teamId) {
    const key = String(teamId);
    if (FIXTURE_ROWS[key]) return FIXTURE_ROWS[key];
    const marker = '|' + key + '@';
    let start = FIXTURE_DATA.indexOf(marker);
    const rows = [];
    if (start >= 0) {
        start += marker.length;
        let end = FIXTURE_DATA.indexOf('|', start);
        if (end < 0) end = FIXTURE_DATA.length;
        const block = FIXTURE_DATA.slice(start, end);
        for (const line of block.split(';')) {
            const p = line.split(',');
            rows.push({ h: p[0], a: p[1], k: Number(p[2]), l: p[3] ? FIXTURE_LEAGUES[Number(p[3])] : '', r: Number(p[4]) || 0 });
        }
    }
    FIXTURE_ROWS[key] = rows;
    return rows;
}
// 赛程行只保留压缩后的数字时间（YYMMDDHHMM），需要完整时间串时再还原，避免每行都做字符串拼接。
function rowDate(item) {
    const s = String(item.k);
    return '20' + s.slice(0, 2) + '-' + s.slice(2, 4) + '-' + s.slice(4, 6) + 'T' + s.slice(6, 8) + ':' + s.slice(8, 10) + 'Z';
}
function stampKey(ms) {
    const iso = new Date(ms).toISOString();
    return Number(iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10) + iso.slice(11, 13) + iso.slice(14, 16));
}
// 只解析关注球队所在的事件；响应中没有关注球队时直接返回空，不做整块 JSON 解析。
const pickEvents = (text, whoList, allowPost, todayDay, nowMs) => {
    const ids = whoList.map(who => '"id":"' + who.id + '"');
    if (!ids.length) return { events: [] };
    const idPattern = new RegExp('"id":"(?:' + whoList.map(who => who.id).join('|') + ')"');
    if (!idPattern.test(text)) return { events: [] };
    const at = text.indexOf('"events":[');
    if (at < 0) return null;
    const body = text.slice(at + 10);
    const starts = [];
    let p = body.indexOf('"shortName":"');
    while (p >= 0) {
        const seg = body.slice(p, p + 320);
        if (seg.indexOf('"season":') >= 0) {
            const start = body.lastIndexOf('{', p);
            if (start >= 0) starts.push(start);
        }
        p = body.indexOf('"shortName":"', p + 12);
    }
    if (!starts.length) return { events: [] };
    // 直播事件优先解析；没有直播时再看一条完场事件，用来留住刚结束的比分。
    // 事件起点靠 "shortName" 与 "season" 粗定位，进球明细里也有 shortName，
    // 同一场比赛内可能多定位出假起点，所以只有关注球队的段落才尝试解析，
    // 解析失败就把下一段并进来重试，避免假起点把事件切碎。
    const liveEvents = [];
    const postEvents = [];
    // 当天还没开赛的比赛：既进首页列表，也留给「比赛提醒」用；按关注球队数量封顶，控制解析开销。
    const preToday = [];
    let k = 0;
    // 直播按关注球队的数量解析，最多 6 场；当天没开赛的补齐剩下的球队。提醒要的赛事可能排在后面，所以达到上限后仍继续往下找。
    // 一支球队当天只有一场球，所以「直播 + 未开赛」总数不超过关注球队数，够数就不再解析剩下的。
    const dayLo = nowMs ? new Date(nowMs - 86400000).toISOString().slice(0, 10) : "";
    const dayHi = nowMs ? new Date(nowMs + 86400000).toISOString().slice(0, 10) : "";
    while (k < starts.length) {
        const preBudget = Math.max(0, whoList.length - liveEvents.length);
        const wantLive = liveEvents.length < LIVE_CHUNK_LIMIT;
        const wantPost = allowPost && !postEvents.length && wantLive;
        const wantPre = todayDay && nowMs && preToday.length < preBudget;
        if (!wantLive && !wantPost && !wantPre) break;
        const from = starts[k];
        // 只为提醒扫尾时，先看事件头部的日期；不当天的段落不做整段解析。
        if (!wantLive && !wantPost) {
            const head = body.slice(from, from + 90);
            const at = head.indexOf('"date":"');
            const day = at < 0 ? "" : head.slice(at + 8, at + 18);
            if (!day || day < dayLo || day > dayHi) { k += 1; continue; }
        }
        let idx = k + 1;
        let event = null;
        let foreign = false;
        while (idx <= starts.length) {
            const next = idx < starts.length ? starts[idx] : -1;
            let end = next;
            if (end < 0) {
                let depth = 0, str = false, esc = false;
                for (let i = from; i < body.length; i += 1) {
                    const ch = body[i];
                    if (str) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === "\"") str = false; continue; }
                    if (ch === "\"") { str = true; continue; }
                    if (ch === "{") depth += 1;
                    else if (ch === "}") { depth -= 1; if (depth === 0) { end = i + 1; break; } }
                }
            }
            if (end < 0) break;
            let chunk = body.slice(from, end).trim();
            if (chunk.endsWith(",")) chunk = chunk.slice(0, -1);
            if (!ids.some(id => chunk.indexOf(id) >= 0)) { foreign = true; break; }
            try { event = JSON.parse(chunk); } catch (e) { event = null; }
            if (event) break;
            idx += 1;
        }
        if (event) {
            const comp = event.competitions && event.competitions[0];
            const state = comp && comp.status && comp.status.type ? comp.status.type.state : "";
            if (state === "in" && liveEvents.length < LIVE_CHUNK_LIMIT) liveEvents.push(event);
            else if (state === "post" && !postEvents.length) postEvents.push(event);
            else if (state === "pre" && todayDay && preToday.length < preBudget) {
                const kickoff = Date.parse(event.date);
                // 用 6 小时前到 30 小时后的窗口兜住跨时区的「今天」，最终再按当地日期过滤。
                if (Number.isFinite(kickoff) && kickoff >= nowMs - 6 * 3600000 && kickoff <= nowMs + 30 * 3600000) {
                    preToday.push(event);
                }
            }
            k = Math.max(idx, k + 1);
        } else if (foreign) {
            k += 1;
        } else {
            k = Math.max(idx, k + 1);
        }
    }
    const parts = allowPost ? liveEvents.concat(postEvents) : liveEvents;
    return { events: parts, preToday };
};

