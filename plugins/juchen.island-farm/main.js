/* 岛仔农场 · v1.0.0
 * 岛仔 SDK v1 / QuickJS / 零权限 / 纯静态画布（图标=色块汉字）
 * 玩法：种田 + 养殖 + 工坊 + 厨房研究 + 包鱼塘 + 订单 + 自由售卖 + 成就 + 金币升级
 * 所有随机来自 st.rng（LCG），离线进度按 input.now 的绝对时间结算。
 */

/* ==================== 基础常量 ==================== */
var W = 387, H = 360;
var DAY = 86400;

var QN = ["普通", "优质", "稀有"];
var QM = [1, 1.5, 2.5];
var QS = [1, 2, 3];
var QSTAR = ["★", "★★", "★★★"];
var QCOL = ["#8B978F", "#3F86C6", "#D99A2B"];

/* ==================== 物品表 ====================
 * t: season/crop/animal/process/dish/fish | p: 基础售价 | ic: 汉字图标 | c: 图标底色
 */
var ITEMS = {
  "盐":      { t: "season",  p: 3,    ic: "盐", c: "#9FB0B8" },
  "糖":      { t: "season",  p: 4,    ic: "糖", c: "#D99BB2" },
  "香辛料":  { t: "season",  p: 5,    ic: "辛", c: "#D46B4B" },

  "小白菜":  { t: "crop",    p: 12,   ic: "菜", c: "#6FAE5B" },
  "樱桃萝卜":{ t: "crop",    p: 16,   ic: "萝", c: "#D9607A" },
  "草莓":    { t: "crop",    p: 45,   ic: "莓", c: "#E0566B" },
  "土豆":    { t: "crop",    p: 36,   ic: "豆", c: "#C49A55" },
  "小麦":    { t: "crop",    p: 40,   ic: "麦", c: "#D4B055" },
  "卷心菜":  { t: "crop",    p: 110,  ic: "甘", c: "#79B866" },
  "春笋":    { t: "crop",    p: 380,  ic: "笋", c: "#9FA85F" },

  "鸡蛋":    { t: "animal",  p: 15,   ic: "蛋", c: "#DDBF86" },
  "鸭蛋":    { t: "animal",  p: 18,   ic: "鸭", c: "#9DB8A8" },
  "牛奶":    { t: "animal",  p: 22,   ic: "奶", c: "#7FA9CF" },
  "羊毛":    { t: "animal",  p: 28,   ic: "毛", c: "#C4B69E" },
  "鹅蛋":    { t: "animal",  p: 35,   ic: "鹅", c: "#AEB6CF" },
  "兔毛":    { t: "animal",  p: 45,   ic: "兔", c: "#BFA793" },
  "猪肉":    { t: "animal",  p: 60,   ic: "猪", c: "#D17B72" },
  "蜂蜜":    { t: "animal",  p: 70,   ic: "蜜", c: "#DFA035" },

  "饲料":    { t: "process", p: 6,    ic: "饲", c: "#7FAE5A" },
  "精饲料":  { t: "process", p: 14,   ic: "精饲", c: "#A67C44" },
  "果酱":    { t: "process", p: 150,  ic: "酱", c: "#C4455E" },
  "奶酪":    { t: "process", p: 120,  ic: "酪", c: "#E0BC4E" },
  "黄油":    { t: "process", p: 110,  ic: "油", c: "#EBCF7E" },
  "面粉":    { t: "process", p: 30,   ic: "粉", c: "#DCCFAE" },

  "黑暗料理":{ t: "dish",    p: 20,   ic: "黑料", c: "#5B4A63" },

  "烤鱼":    { t: "dish",    p: 60,   ic: "烤鱼", c: "#C9743B" },
  "烤蔬菜串":{ t: "dish",    p: 70,   ic: "菜串", c: "#C9743B" },
  "烤蛋":    { t: "dish",    p: 85,   ic: "烤蛋", c: "#C9743B" },
  "烤土豆":  { t: "dish",    p: 90,   ic: "土豆", c: "#C9743B" },
  "篝火杂菜汤":{ t: "dish",  p: 150,  ic: "杂汤", c: "#C9743B" },

  "凉拌小菜":{ t: "dish",    p: 110,  ic: "凉拌", c: "#D29A3B" },
  "炒蛋":    { t: "dish",    p: 110,  ic: "炒蛋", c: "#D29A3B" },
  "鱼排":    { t: "dish",    p: 140,  ic: "鱼排", c: "#D29A3B" },
  "薯条":    { t: "dish",    p: 190,  ic: "薯条", c: "#D29A3B" },
  "土豆饼":  { t: "dish",    p: 260,  ic: "豆饼", c: "#D29A3B" },
  "手撕包菜":{ t: "dish",    p: 280,  ic: "包菜", c: "#D29A3B" },
  "红烧肉":  { t: "dish",    p: 320,  ic: "红肉", c: "#D29A3B" },
  "油焖春笋":{ t: "dish",    p: 950,  ic: "春笋", c: "#D29A3B" },

  "上汤白菜":{ t: "dish",    p: 120,  ic: "上汤", c: "#5E93C0" },
  "牛奶炖蛋":{ t: "dish",    p: 140,  ic: "炖蛋", c: "#5E93C0" },
  "鱼汤":    { t: "dish",    p: 150,  ic: "鱼汤", c: "#5E93C0" },
  "白切肉":  { t: "dish",    p: 165,  ic: "白肉", c: "#5E93C0" },
  "草莓大福":{ t: "dish",    p: 300,  ic: "大福", c: "#5E93C0" },
  "奶酪锅":  { t: "dish",    p: 480,  ic: "酪锅", c: "#5E93C0" },
  "土豆浓汤":{ t: "dish",    p: 510,  ic: "浓汤", c: "#5E93C0" },

  "奶油布丁":{ t: "dish",    p: 160,  ic: "布丁", c: "#B8743F" },
  "蜂蜜松饼":{ t: "dish",    p: 370,  ic: "松饼", c: "#B8743F" },
  "芝士薯球":{ t: "dish",    p: 520,  ic: "薯球", c: "#B8743F" },
  "草莓果派":{ t: "dish",    p: 580,  ic: "果派", c: "#B8743F" },
  "蜂蜜曲奇":{ t: "dish",    p: 600,  ic: "曲奇", c: "#B8743F" },
  "芝士焗鱼":{ t: "dish",    p: 740,  ic: "焗鱼", c: "#B8743F" },

  "蜂蜜刨冰":{ t: "dish",    p: 180,  ic: "刨冰", c: "#51AFC4" },
  "草莓冰淇淋":{ t: "dish",  p: 230,  ic: "冰淇", c: "#51AFC4" },
  "草莓奶昔":{ t: "dish",    p: 290,  ic: "奶昔", c: "#51AFC4" },
  "草莓冰沙":{ t: "dish",    p: 350,  ic: "冰沙", c: "#51AFC4" },

  "鲫鱼":    { t: "fish",    p: 20,   ic: "鲫", c: "#5C9FB8" },
  "鲤鱼":    { t: "fish",    p: 25,   ic: "鲤", c: "#5C9FB8" },
  "草鱼":    { t: "fish",    p: 28,   ic: "草", c: "#5C9FB8" },
  "小龙虾":  { t: "fish",    p: 35,   ic: "虾", c: "#D9604A" },
  "锦鲤":    { t: "fish",    p: 120,  ic: "锦", c: "#D96A5A" },
  "马口鱼":  { t: "fish",    p: 40,   ic: "马", c: "#5C9FB8" },
  "鳟鱼":    { t: "fish",    p: 60,   ic: "鳟", c: "#4F9AA6" },
  "鲶鱼":    { t: "fish",    p: 50,   ic: "鲶", c: "#4F7A8A" },
  "溪石斑":  { t: "fish",    p: 75,   ic: "斑", c: "#4F9AA6" },
  "香鱼":    { t: "fish",    p: 90,   ic: "香", c: "#4F9AA6" },
  "胖头鱼":  { t: "fish",    p: 70,   ic: "胖", c: "#4F7A8A" },
  "鲈鱼":    { t: "fish",    p: 80,   ic: "鲈", c: "#4F9AA6" },
  "银鱼":    { t: "fish",    p: 110,  ic: "银", c: "#8FB4C7" },
  "鳜鱼":    { t: "fish",    p: 130,  ic: "鳜", c: "#4F7A8A" },
  "月光鱼":  { t: "fish",    p: 300,  ic: "月", c: "#7C8FD9" },
  "黄鱼":    { t: "fish",    p: 120,  ic: "黄", c: "#D4AC4A" },
  "鲳鱼":    { t: "fish",    p: 140,  ic: "鲳", c: "#3F86C6" },
  "鱿鱼":    { t: "fish",    p: 160,  ic: "鱿", c: "#B07AA8" },
  "金枪鱼":  { t: "fish",    p: 260,  ic: "枪", c: "#3D6FA8" },
  "海马":    { t: "fish",    p: 400,  ic: "海", c: "#C78A3B" },
  "草鱼王":  { t: "fish",    p: 900,  ic: "草王", c: "#D9A23B" },
  "鲶鱼王":  { t: "fish",    p: 1100, ic: "鲶王", c: "#D9A23B" },
  "青鱼王":  { t: "fish",    p: 1400, ic: "青王", c: "#D9A23B" },
  "鳙鱼王":  { t: "fish",    p: 2200, ic: "鳙王", c: "#D9A23B" },
  "金鳞锦鲤王":{ t: "fish",  p: 4200, ic: "金王", c: "#E0B03B" }
};

/* 种子：dur 为真实秒数 */
var SEEDS = [
  { id: "小白菜",  tag: "速生", real: "3分钟",  dur: 180,   cost: 5,   lv: 1 },
  { id: "樱桃萝卜",tag: "速生", real: "5分钟",  dur: 300,   cost: 7,   lv: 1 },
  { id: "草莓",    tag: "中熟", real: "4小时",  dur: 14400, cost: 25,  lv: 1 },
  { id: "土豆",    tag: "中熟", real: "5小时",  dur: 18000, cost: 20,  lv: 2 },
  { id: "小麦",    tag: "中熟", real: "6小时",  dur: 21600, cost: 18,  lv: 2 },
  { id: "卷心菜",  tag: "慢熟", real: "20小时", dur: 72000, cost: 45,  lv: 3 },
  { id: "春笋",    tag: "稀有", real: "24小时", dur: 86400, cost: 120, lv: 6 }
];
var SEED_MAP = {}; for (var si0 = 0; si0 < SEEDS.length; si0++) SEED_MAP[SEEDS[si0].id] = SEEDS[si0];

/* 工坊初加工（dur 秒） */
var SHOP_RECIPES = [
  { name: "饲料",   out: ["饲料", 1],   ins: [["小白菜", 2]],  dur: 300,  real: "5分钟",  lv: 1, price: 6 },
  { name: "果酱",   out: ["果酱", 1],   ins: [["草莓", 3]],    dur: 1200, real: "20分钟", lv: 1, price: 150 },
  { name: "奶酪",   out: ["奶酪", 1],   ins: [["牛奶", 2]],    dur: 1800, real: "30分钟", lv: 1, price: 120 },
  { name: "黄油",   out: ["黄油", 1],   ins: [["牛奶", 3]],    dur: 1500, real: "25分钟", lv: 3, price: 110 },
  { name: "精饲料", out: ["精饲料", 2], ins: [["土豆", 2]],    dur: 480,  real: "8分钟",  lv: 2, price: 14 },
  { name: "面粉",   out: ["面粉", 1],   ins: [["小麦", 3]],    dur: 2400, real: "40分钟", lv: 2, price: 30 }
];

/* 厨具：初始只有免费的篝火 */
var TOOLS = [
  { id: "fire", ic: "火", name: "篝火",   price: 0,   c: "#C9743B", desc: "免费 · 只能烤和煨，最基础的菜" },
  { id: "wok",  ic: "炒", name: "炒锅",   price: 420, c: "#D29A3B", desc: "煎、炒、炸、拌" },
  { id: "pot",  ic: "煮", name: "煮锅",   price: 520, c: "#5E93C0", desc: "炖、煮、蒸、汤" },
  { id: "oven", ic: "烤", name: "烤炉",   price: 760, c: "#B8743F", desc: "烘焙、焗烤、甜点" },
  { id: "ice",  ic: "冰", name: "制冰机", price: 640, c: "#51AFC4", desc: "冰沙、冰淇淋、冷饮" }
];
var TOOL_MAP = {}; for (var ti0 = 0; ti0 < TOOLS.length; ti0++) TOOL_MAP[TOOLS[ti0].id] = TOOLS[ti0];

/* 30 道菜菜谱（初始 0 道，全靠研究台试出来）；#fish=任意鲜鱼 / #veg=任意蔬菜；dur 秒 */
var KITCHEN_RECIPES = [
  /* 篝火 */
  { id: "烤鱼", tool: "fire", name: "烤鱼", ins: [["#fish", 1], ["盐", 1]], dur: 2100, real: "35分钟", lv: 1, price: 60,
    clue: "篝火 · 最初级的一道：鲜鱼 + ？（咸味的白色颗粒）" },
  { id: "烤蔬菜串", tool: "fire", name: "烤蔬菜串", ins: [["#veg", 2], ["香辛料", 1]], dur: 900, real: "15分钟", lv: 1, price: 70,
    clue: "篝火 · 串起来烤：任意蔬菜×2 + ？（香辣的）" },
  { id: "烤蛋", tool: "fire", name: "烤蛋", ins: [["鸡蛋", 2], ["盐", 1]], dur: 900, real: "15分钟", lv: 1, price: 85,
    clue: "篝火 · 丢进火堆里煨：鸡蛋×2 + ？（咸）" },
  { id: "烤土豆", tool: "fire", name: "烤土豆", ins: [["土豆", 1], ["盐", 1]], dur: 1200, real: "20分钟", lv: 1, price: 90,
    clue: "篝火 · 最省事的吃法：土豆 + ？（咸）" },
  { id: "篝火杂菜汤", tool: "fire", name: "篝火杂菜汤", ins: [["小白菜", 2], ["土豆", 1], ["盐", 1]], dur: 3000, real: "50分钟", lv: 1, price: 150,
    clue: "篝火 · 吊锅乱炖：小白菜×2 + 土豆 + ？（咸）" },
  /* 炒锅 */
  { id: "凉拌小菜", tool: "wok", name: "凉拌小菜", ins: [["小白菜", 2], ["樱桃萝卜", 1], ["盐", 1]], dur: 600, real: "10分钟", lv: 1, price: 110,
    clue: "炒锅 · 焯水再拌：小白菜×2 + 樱桃萝卜 + ？（一点咸）" },
  { id: "炒蛋", tool: "wok", name: "炒蛋", ins: [["鸡蛋", 3], ["盐", 1]], dur: 600, real: "10分钟", lv: 1, price: 110,
    clue: "炒锅 · 最家常：鸡蛋×3 + ？（咸）" },
  { id: "鱼排", tool: "wok", name: "鱼排", ins: [["#fish", 1], ["面粉", 1], ["香辛料", 1]], dur: 2700, real: "45分钟", lv: 1, price: 140,
    clue: "炒锅 · 裹粉煎得滋滋响：鲜鱼 + 面粉 + ？（香辣的）" },
  { id: "薯条", tool: "wok", name: "薯条", ins: [["土豆", 2], ["盐", 1]], dur: 1500, real: "25分钟", lv: 1, price: 190,
    clue: "炒锅 · 土豆切条下油锅：土豆×2 + ？（咸）" },
  { id: "土豆饼", tool: "wok", name: "土豆饼", ins: [["土豆", 2], ["面粉", 1], ["盐", 1]], dur: 1800, real: "30分钟", lv: 1, price: 260,
    clue: "炒锅 · 外焦里糯的饼：土豆×2 + 面粉 + ？（咸）" },
  { id: "手撕包菜", tool: "wok", name: "手撕包菜", ins: [["卷心菜", 1], ["香辛料", 1], ["盐", 1]], dur: 1200, real: "20分钟", lv: 2, price: 280,
    clue: "炒锅 · 大火爆炒：卷心菜 + ？（香辣） + ？（咸）" },
  { id: "红烧肉", tool: "wok", name: "红烧肉", ins: [["猪肉", 2], ["糖", 1], ["香辛料", 1]], dur: 3600, real: "1小时", lv: 3, price: 320,
    clue: "炒锅 · 浓油赤酱：猪肉×2 + ？（甜） + ？（香辣）" },
  { id: "油焖春笋", tool: "wok", name: "油焖春笋", ins: [["春笋", 1], ["糖", 1], ["盐", 1]], dur: 2400, real: "40分钟", lv: 4, price: 950,
    clue: "炒锅 · 时令硬菜：春笋 + ？（甜） + ？（咸）" },
  /* 煮锅 */
  { id: "上汤白菜", tool: "pot", name: "上汤白菜", ins: [["小白菜", 2], ["牛奶", 1], ["盐", 1]], dur: 2100, real: "35分钟", lv: 1, price: 120,
    clue: "煮锅 · 奶白汤底：小白菜×2 + ？（奶） + ？（咸）" },
  { id: "牛奶炖蛋", tool: "pot", name: "牛奶炖蛋", ins: [["鸡蛋", 2], ["牛奶", 1], ["盐", 1]], dur: 1800, real: "30分钟", lv: 1, price: 140,
    clue: "煮锅 · 隔水蒸出来：鸡蛋×2 + ？（奶） + ？（咸）" },
  { id: "鱼汤", tool: "pot", name: "鱼汤", ins: [["#fish", 1], ["土豆", 1], ["盐", 1]], dur: 3600, real: "1小时", lv: 1, price: 150,
    clue: "煮锅 · 炖成奶白色的汤：鲜鱼 + 土豆 + ？（盐）" },
  { id: "白切肉", tool: "pot", name: "白切肉", ins: [["猪肉", 1], ["香辛料", 1], ["盐", 1]], dur: 2700, real: "45分钟", lv: 1, price: 165,
    clue: "煮锅 · 整块煮熟切片：猪肉 + ？（香辣） + ？（咸）" },
  { id: "草莓大福", tool: "pot", name: "草莓大福", ins: [["草莓", 2], ["面粉", 1], ["糖", 1]], dur: 3000, real: "50分钟", lv: 2, price: 300,
    clue: "煮锅 · 蒸出软糯外皮：草莓×2 + 面粉 + ？（甜）" },
  { id: "奶酪锅", tool: "pot", name: "奶酪锅", ins: [["奶酪", 1], ["土豆", 2], ["盐", 1]], dur: 5400, real: "1.5小时", lv: 3, price: 480,
    clue: "煮锅 · 热乎乎一锅：？（奶香浓浓的加工品） + 土豆×2 + ？（咸）" },
  { id: "土豆浓汤", tool: "pot", name: "土豆浓汤", ins: [["土豆", 2], ["牛奶", 1], ["黄油", 1]], dur: 3600, real: "1小时", lv: 3, price: 510,
    clue: "煮锅 · 浓稠顺滑：土豆×2 + ？（奶） + ？（很香的油脂）" },
  /* 烤炉 */
  { id: "奶油布丁", tool: "oven", name: "奶油布丁", ins: [["牛奶", 2], ["鸡蛋", 1], ["糖", 1]], dur: 2400, real: "40分钟", lv: 1, price: 160,
    clue: "烤炉 · 嫩滑小甜品：牛奶×2 + 鸡蛋 + ？（甜）" },
  { id: "蜂蜜松饼", tool: "oven", name: "蜂蜜松饼", ins: [["面粉", 2], ["鸡蛋", 1], ["蜂蜜", 1]], dur: 2700, real: "45分钟", lv: 2, price: 370,
    clue: "烤炉 · 金黄的早点：面粉×2 + 鸡蛋 + ？（蜜蜂产的）" },
  { id: "芝士薯球", tool: "oven", name: "芝士薯球", ins: [["土豆", 2], ["奶酪", 1], ["鸡蛋", 1]], dur: 2400, real: "40分钟", lv: 2, price: 520,
    clue: "烤炉 · 咬开会拉丝的小球：土豆×2 + ？（奶香浓浓的加工品） + 鸡蛋" },
  { id: "草莓果派", tool: "oven", name: "草莓果派", ins: [["草莓", 2], ["面粉", 1], ["黄油", 1]], dur: 3600, real: "1小时", lv: 3, price: 580,
    clue: "烤炉 · 层层酥皮：草莓×2 + 面粉 + ？（很香的油脂）" },
  { id: "蜂蜜曲奇", tool: "oven", name: "蜂蜜曲奇", ins: [["面粉", 2], ["黄油", 1], ["蜂蜜", 1]], dur: 3000, real: "50分钟", lv: 3, price: 600,
    clue: "烤炉 · 酥得掉渣的饼干：面粉×2 + ？（很香的油脂） + ？（蜜蜂产的）" },
  { id: "芝士焗鱼", tool: "oven", name: "芝士焗鱼", ins: [["#fish", 1], ["奶酪", 2], ["土豆", 1]], dur: 4800, real: "1小时20分", lv: 4, price: 740,
    clue: "烤炉 · 烤盘端上桌：鲜鱼 + ？（奶香浓浓的加工品）×2 + 土豆" },
  /* 制冰机 */
  { id: "蜂蜜刨冰", tool: "ice", name: "蜂蜜刨冰", ins: [["蜂蜜", 1], ["糖", 1]], dur: 900, real: "15分钟", lv: 1, price: 180,
    clue: "制冰机 · 最省事的冰品：蜂蜜 + ？（甜）" },
  { id: "草莓冰淇淋", tool: "ice", name: "草莓冰淇淋", ins: [["牛奶", 2], ["糖", 1], ["草莓", 1]], dur: 2400, real: "40分钟", lv: 1, price: 230,
    clue: "制冰机 · 挖一球的冰淇淋：牛奶×2 + ？（甜） + 草莓" },
  { id: "草莓奶昔", tool: "ice", name: "草莓奶昔", ins: [["草莓", 2], ["牛奶", 1], ["糖", 1]], dur: 1800, real: "30分钟", lv: 1, price: 290,
    clue: "制冰机 · 粉粉的饮品：草莓×2 + ？（奶） + ？（甜）" },
  { id: "草莓冰沙", tool: "ice", name: "草莓冰沙", ins: [["草莓", 3], ["糖", 1]], dur: 1800, real: "30分钟", lv: 1, price: 350,
    clue: "制冰机 · 打碎的冰沙：草莓×3 + ？（甜）" }
];
var KR_MAP = {}; for (var ki0 = 0; ki0 < KITCHEN_RECIPES.length; ki0++) KR_MAP[KITCHEN_RECIPES[ki0].id] = KITCHEN_RECIPES[ki0];
var SEASON_IDS = ["盐", "糖", "香辛料"];
var ITEM_IDS = []; for (var _ik in ITEMS) ITEM_IDS.push(_ik);
function itemIdx(id) { return ITEM_IDS.indexOf(id); }

/* 动物目录（dur 秒/个，产物上限 3） */
var ANIMALS = [
  { name: "鸡",   ic: "鸡", c: "#D9A05B", prod: "鸡蛋", price: 150, lv: 1, dur: 480,  real: "8分钟" },
  { name: "鸭",   ic: "鸭", c: "#7FA9A0", prod: "鸭蛋", price: 200, lv: 1, dur: 600,  real: "10分钟" },
  { name: "牛",   ic: "牛", c: "#8C7A6B", prod: "牛奶", price: 380, lv: 2, dur: 720,  real: "12分钟" },
  { name: "羊",   ic: "羊", c: "#B8B0A0", prod: "羊毛", price: 320, lv: 2, dur: 900,  real: "15分钟" },
  { name: "鹅",   ic: "鹅", c: "#9AA3C4", prod: "鹅蛋", price: 450, lv: 3, dur: 840,  real: "14分钟" },
  { name: "兔",   ic: "兔", c: "#C4A68F", prod: "兔毛", price: 400, lv: 3, dur: 720,  real: "12分钟" },
  { name: "猪",   ic: "猪", c: "#D1837A", prod: "猪肉", price: 560, lv: 4, dur: 1080, real: "18分钟" },
  { name: "蜜蜂", ic: "蜂", c: "#D9A53B", prod: "蜂蜜", price: 500, lv: 4, dur: 900,  real: "15分钟" }
];
var ANIMAL_MAP = {}; for (var ai0 = 0; ai0 < ANIMALS.length; ai0++) ANIMAL_MAP[ANIMALS[ai0].name] = ANIMALS[ai0];
var FARM_CAP = 8;
var ANIMAL_CAP = 3;

/* 订单池：needs [物品, 数量, 最低星级?]；hrs 时限（小时，1–2 天，无惩罚） */
var ORDER_POOL = [
  { type: "日常原料单", cls: 1, needs: [["小白菜", 5]], reward: { coins: 90, xp: 25 }, hrs: 36 },
  { type: "加工品单",   cls: 2, needs: [["果酱", 2]], reward: { coins: 320, xp: 60 }, hrs: 44 },
  { type: "菜品大单",   cls: 3, needs: [["蜂蜜松饼", 1, 2]], reward: { coins: 650, xp: 150 }, hrs: 47 },
  { type: "日常原料单", cls: 1, needs: [["鸡蛋", 4]], reward: { coins: 100, xp: 25 }, hrs: 32 },
  { type: "加工品单",   cls: 2, needs: [["奶酪", 2], ["黄油", 1]], reward: { coins: 420, xp: 80 }, hrs: 48 },
  { type: "菜品大单",   cls: 3, needs: [["草莓果派", 1, 2]], reward: { coins: 1250, xp: 160 }, hrs: 48 },
  { type: "日常原料单", cls: 1, needs: [["土豆", 6]], reward: { coins: 160, xp: 30 }, hrs: 34 },
  { type: "菜品大单",   cls: 3, needs: [["草莓奶昔", 2, 1]], reward: { coins: 640, xp: 100 }, hrs: 42 },
  { type: "日常原料单", cls: 1, needs: [["鲫鱼", 3]], reward: { coins: 130, xp: 30 }, hrs: 36 },
  { type: "菜品大单",   cls: 3, needs: [["鱼排", 2, 2]], reward: { coins: 480, xp: 110 }, hrs: 48 }
];

/* 包鱼塘：2 地点 × 5 塘；owner 塘主自夸 / gossip 路人实话 / rival 隔壁塘主贬低 */
var LOCATIONS = [
  { id: "village", name: "青禾村·村口" },
  { id: "yunmeng", name: "云梦泽·湖汊" }
];
var PONDS = [
  { id: "v1", loc: "village", name: "王婶家门口的小塘", price: 120, tier: 0.80, richness: [1, 2],
    owner: "塘主王婶：“养了三年没清过塘，鱼多得直往岸上跳！”",
    gossip: ["路过的张大爷：“水是肥，可塘口也就巴掌大。”", "放学的小瓦：“去年王婶自己捞，一网就两三条。”"],
    rival: "隔壁塘主老周：“她那塘？我借过网，捞两下就见底咯。”",
    king: { name: "草鱼王", size: 26, chance: 0.03 },
    fish: ["鲫鱼", "鲤鱼", "草鱼", "小龙虾"] },
  { id: "v2", loc: "village", name: "李叔的藕塘", price: 200, tier: 1.25, richness: [2, 3],
    owner: "塘主李叔：“藕塘不喂料，鱼吃藕叶长大，个顶个的肥。”",
    gossip: ["路过的刘大婶：“夏天总见他挑鱼去镇上卖，一筐一筐的。”", "村里小孩：“塘里有条黑乎乎的大鱼，比我胳膊还长！”"],
    rival: "隔壁塘主老周：“藕塘水浅，也就些小鲫鱼罢了。”",
    king: { name: "青鱼王", size: 42, chance: 0.05 },
    fish: ["鲫鱼", "草鱼", "鳟鱼", "鲈鱼"] },
  { id: "v3", loc: "village", name: "村东头的荒废塘", price: 380, tier: 1.05, richness: [2, 3],
    owner: "村委代管：“荒了两年没人管，谁爱包谁包。”",
    gossip: ["路人老李：“没人喂的塘，野鱼应该不少，就是捞着费劲。”", "外乡钓客：“我在这儿钓起过一条七八斤的大草鱼。”"],
    rival: "隔壁塘主老周：“野塘能有啥油水，白费力气。”",
    king: { name: "草鱼王", size: 26, chance: 0.04 },
    fish: ["鲫鱼", "鲤鱼", "草鱼", "鲶鱼", "溪石斑"] },
  { id: "v4", loc: "village", name: "赵老板的精养塘", price: 650, tier: 1.15, richness: [3, 4],
    owner: "塘主赵老板：“全村里喂得最好的塘！一天三顿料，鱼肥得流油！”",
    gossip: ["路过的张大爷：“他家鱼是真肥，我孙子天天去塘边看。”", "路过的大婶：“价格可不便宜，不过鱼是真大。”"],
    rival: "隔壁塘主老周：“料是喂得多，可承包价都够买半塘鱼了。”",
    king: { name: "青鱼王", size: 42, chance: 0.07 },
    fish: ["鲤鱼", "草鱼", "鲈鱼", "鳜鱼"] },
  { id: "v5", loc: "village", name: "祠堂后的老深塘", price: 800, tier: 1.40, richness: [3, 4],
    owner: "守塘的七公：“老塘了，水深得很，我没本事捞，你行你上。”",
    gossip: ["外乡钓客：“去年有人在这塘拉起过一条半人高的大鱼，全村都去看了。”", "路人老李：“水底黑黢黢的，看着就深。”"],
    rival: "隔壁塘主老周：“深塘十网九空，年轻人别冲动。”",
    king: { name: "鳙鱼王", size: 55, chance: 0.09 },
    fish: ["草鱼", "鲈鱼", "鳜鱼", "银鱼"] },

  { id: "y1", loc: "yunmeng", name: "渡口边的小汊", price: 600, tier: 0.90, richness: [2, 2],
    owner: "摆渡孙伯：“渡口人来人往，水面热闹，鱼也跟着多！”",
    gossip: ["等船的婶子：“我看他天天撒网，也没见捞着几条大的。”", "赶集的小伙：“去年枯水期水浅，里面就些小鱼。”"],
    rival: "对岸塘主钱叔：“走船吵得很，鱼都躲远了。”",
    king: { name: "草鱼王", size: 26, chance: 0.03 },
    fish: ["鲫鱼", "鲤鱼", "草鱼", "小龙虾"] },
  { id: "y2", loc: "yunmeng", name: "芦苇荡鱼塘", price: 900, tier: 1.30, richness: [3, 4],
    owner: "塘主哑巴钟叔：“……（比划着说鱼很多）”",
    gossip: ["湖边船夫：“钟叔那塘没人下过网，芦苇密得人都钻不进去。”", "打鸟的老汉：“清晨常听见芦苇里大鱼翻水花，扑通扑通的。”"],
    rival: "对岸塘主钱叔：“芦苇多，网挂草，捞半天全是草。”",
    king: { name: "鲶鱼王", size: 38, chance: 0.06 },
    fish: ["鲤鱼", "草鱼", "鲶鱼", "胖头鱼", "鲈鱼"] },
  { id: "y3", loc: "yunmeng", name: "陈伯的生态塘", price: 1400, tier: 1.10, richness: [3, 4],
    owner: "塘主陈伯：“不打药不喂料，生态鱼！价钱贵有贵的道理！”",
    gossip: ["路人：“环境是真好，水清得像镜子……就是太清，看不见鱼。”", "钓客：“我蹲了一下午，上了三条小鲫鱼。”"],
    rival: "对岸塘主钱叔：“生态塘嘛，好听，鱼可不多。”",
    king: { name: "青鱼王", size: 42, chance: 0.06 },
    fish: ["鲫鱼", "鲤鱼", "鲈鱼", "银鱼", "鳜鱼"] },
  { id: "y4", loc: "yunmeng", name: "湖心围网", price: 2000, tier: 1.20, richness: [4, 5],
    owner: "围网老板：“连着大湖的活水！过路鱼都往我这儿钻！”",
    gossip: ["鱼贩子：“他家每天往外运鱼，一车一车地拉。”", "船夫：“湖心下网，水又深又活，我见过一网几十斤的。”"],
    rival: "对岸塘主钱叔：“围网贵得要命，也就强个活水罢了。”",
    king: { name: "鳙鱼王", size: 55, chance: 0.08 },
    fish: ["草鱼", "鲈鱼", "银鱼", "鳜鱼", "胖头鱼"] },
  { id: "y5", loc: "yunmeng", name: "龙王潭", price: 3000, tier: 1.50, richness: [4, 5],
    owner: "村里代管：“老龙坑，包给出去，价高者得。”",
    gossip: ["九十岁的阿婆：“我小时候就听老人说，潭底有条金鳞大鱼，从来没人捞起来过。”", "外地老钓客：“我蹲了三天，鱼口极好，还拼断了三副线。”"],
    rival: "对岸塘主钱叔：“一个破水潭要三千？傻子才包。”",
    king: { name: "金鳞锦鲤王", size: 33, chance: 0.10 },
    fish: ["鲈鱼", "鳜鱼", "银鱼", "香鱼", "金枪鱼", "海马"] }
];
var POND_MAP = {}; for (var pi0 = 0; pi0 < PONDS.length; pi0++) POND_MAP[PONDS[pi0].id] = PONDS[pi0];

/* 渔网：升级花钱，每次撒网另付网费 */
var NETS = [
  { name: "破竹网",   cost: 12,  count: [1, 2], kingMult: 0.5, sizeBonus: 0.90, up: 0 },
  { name: "麻绳网",   cost: 28,  count: [2, 3], kingMult: 1.0, sizeBonus: 1.00, up: 220 },
  { name: "尼龙网",   cost: 60,  count: [3, 4], kingMult: 1.5, sizeBonus: 1.10, up: 650 },
  { name: "机织大网", cost: 120, count: [4, 5], kingMult: 2.0, sizeBonus: 1.20, up: 1600 },
  { name: "银丝大网", cost: 220, count: [5, 6], kingMult: 3.0, sizeBonus: 1.30, up: 3800 }
];

/* 成就 14 个：达成后手动领奖 */
var ACHS = [
  { id: "first_harvest", ic: "种", name: "小试牛刀",   desc: "累计收获 5 次作物",              target: 5,    stat: "harvest",       reward: { coins: 80,  xp: 20 } },
  { id: "harvest_50",    ic: "收", name: "种田好手",   desc: "累计收获 50 次作物",             target: 50,   stat: "harvest",       reward: { coins: 500, xp: 80 } },
  { id: "rare_crop",     ic: "稀", name: "稀有体质",   desc: "收获 1 次稀有品质作物",          target: 1,    stat: "rareCrop",      reward: { coins: 120, xp: 30 } },
  { id: "first_fish",    ic: "网", name: "开网大吉",   desc: "撒网捞到 1 条鱼",                target: 1,    stat: "fish",          reward: { coins: 100, xp: 25 } },
  { id: "fish_10",       ic: "鱼", name: "塘里高手",   desc: "累计捞到 10 条鱼",               target: 10,   stat: "fish",          reward: { coins: 450, xp: 70, item: ["饲料", 5] } },
  { id: "fish_5kind",    ic: "集", name: "鱼类收藏家", desc: "捞到 5 种不同的鱼",              target: 5,    stat: "fishKinds",     reward: { coins: 600, xp: 90 } },
  { id: "fish_king",     ic: "王", name: "鱼王猎手",   desc: "捞到 1 条鱼王",                  target: 1,    stat: "king",          reward: { coins: 500, xp: 100, item: ["饲料", 5] } },
  { id: "research_3",    ic: "研", name: "民间发明家", desc: "自己在研究台试出 3 道新菜",      target: 3,    stat: "researched",    reward: { coins: 600, xp: 120 } },
  { id: "first_dish",    ic: "厨", name: "小厨师",     desc: "厨房做出 1 道成品菜",            target: 1,    stat: "dishCooked",    reward: { coins: 100, xp: 25 } },
  { id: "dish_8",        ic: "宴", name: "农场大厨",   desc: "做出 8 种不同的菜品",            target: 8,    stat: "dishKinds",     reward: { coins: 800, xp: 150 } },
  { id: "order_10",      ic: "单", name: "靠谱供货商", desc: "累计交付 10 个订单",             target: 10,   stat: "orders",        reward: { coins: 400, xp: 60 } },
  { id: "rich_5000",     ic: "富", name: "小有积蓄",   desc: "累计赚到 5000 金币（售卖+订单）", target: 5000, stat: "earned",        reward: { coins: 300, xp: 40 } },
  { id: "feed_all",      ic: "饲", name: "饲养员",     desc: "累计收取动物产物 20 次",         target: 20,   stat: "animalCollect", reward: { coins: 300, xp: 40, item: ["饲料", 5] } },
  { id: "upgrade_5",     ic: "升", name: "农场主",     desc: "累计购买 5 次升级",              target: 5,    stat: "upgradesBought", reward: { coins: 600, xp: 100 } }
];
var ACH_MAP = {}; for (var aci0 = 0; aci0 < ACHS.length; aci0++) ACH_MAP[ACHS[aci0].id] = ACHS[aci0];

/* 金币升级 */
var UPGRADES = [
  { key: "grow",    ic: "速", name: "农艺提速", max: 5, costs: [150, 350, 700, 1200, 2000], c: "#6FAE5B",
    desc: function (lv) { return lv ? ("生长 −" + (lv * 8) + "%") : "未升级"; },
    next: function (lv) { return lv >= 5 ? "" : ("生长 −" + ((lv + 1) * 8) + "%"); } },
  { key: "fertile", ic: "肥", name: "肥田改良", max: 1, costs: [450], c: "#C49A55",
    desc: function (lv) { return lv ? "肥田：生长−10%" : "未升级"; },
    next: function (lv) { return lv ? "" : "生长−10% 好货更多"; } },
  { key: "animals", ic: "牧", name: "畜舍照料", max: 5, costs: [120, 280, 560, 1000, 1600], c: "#D9A05B",
    desc: function (lv) { return lv ? ("产物时间 −" + (lv * 10) + "%") : "未升级"; },
    next: function (lv) { return lv >= 5 ? "" : ("产物时间 −" + ((lv + 1) * 10) + "%"); } },
  { key: "craft",   ic: "炉", name: "加工提速", max: 5, costs: [180, 400, 800, 1400, 2200], c: "#C9743B",
    desc: function (lv) { return lv ? ("加工时间 −" + (lv * 8) + "%") : "未升级"; },
    next: function (lv) { return lv >= 5 ? "" : ("加工时间 −" + ((lv + 1) * 8) + "%"); } },
  { key: "sell",    ic: "金", name: "精明售卖", max: 5, costs: [200, 450, 900, 1500, 2400], c: "#D99A2B",
    desc: function (lv) { return lv ? ("卖价 +" + (lv * 5) + "%") : "未升级"; },
    next: function (lv) { return lv >= 5 ? "" : ("卖价 +" + ((lv + 1) * 5) + "%"); } },
  { key: "queue",   ic: "列", name: "队列扩容", max: 2, costs: [400, 900], c: "#5E93C0",
    desc: function (lv) { return "工坊/厨房各 " + (2 + lv) + " 栏"; },
    next: function (lv) { return lv >= 2 ? "" : ("各 " + (3 + lv) + " 栏"); } }
];
var LAND_COST = 400;

var TABS = [
  { id: "farm", n: "农场" }, { id: "orders", n: "订单" }, { id: "inv", n: "库存" },
  { id: "craft", n: "工坊" }, { id: "fish", n: "鱼塘" }, { id: "codex", n: "图鉴" }, { id: "upgrades", n: "升级" }
];

var FILTERS = [["all", "全部"], ["crop", "原料"], ["animal", "畜产"], ["process", "加工品"], ["season", "调料"], ["dish", "菜品"], ["fish", "渔获"]];

/* 派生列表 */
var CROPS = [], DISHES = [], FISH_ITEMS = [], ALL_ING = [], ANIMAL_NAMES = [];
(function () {
  var k;
  for (k in ITEMS) {
    if (ITEMS[k].t === "crop") CROPS.push(k);
    else if (ITEMS[k].t === "fish") FISH_ITEMS.push(k);
    else if (ITEMS[k].t === "dish" && k !== "黑暗料理") DISHES.push(k);
    if (ITEMS[k].t === "crop" || ITEMS[k].t === "animal" || ITEMS[k].t === "process" || ITEMS[k].t === "fish" || ITEMS[k].t === "season") {
      if (k !== "饲料" && k !== "精饲料") ALL_ING.push(k);
    }
  }
  for (var i = 0; i < ANIMALS.length; i++) ANIMAL_NAMES.push(ANIMALS[i].name);
})();

/* 工具提示（底部消息条的默认文案） */
var HINTS = {
  farm_plots: "点空地播种，点成熟田块收获；作物离线也在长",
  farm_animals: "投喂提好感（精饲料+2）；产物离线累积最多 3 个",
  orders: "订单时限 1–2 天，超时不罚；可交付、放弃、刷新",
  inv: "点物品可自由选数量出售；优质×1.5 稀有×2.5",
  shop: "工坊初加工：原料品质越高，成品品质越高",
  kitchen: "菜谱全靠研究台试出来；星级随机，材料好概率高",
  research: "选厨具+最多4份材料调料试做；乱配=黑暗料理",
  fish: "看塘主/路人/隔壁三方评价，再决定包不包",
  codex: "收获/收取/做菜/钓鱼自动点亮图鉴",
  achv: "成就达成后点「领取」拿金币/经验/物品",
  upgrades: "花金币升级，永久生效，不用等待"
};

/* ==================== 小工具 ==================== */
function str(v) { return v == null ? "" : String(v); }
function num(v, d) { v = Number(v); return isFinite(v) ? v : (d || 0); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function short(s, n) { s = str(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function commas(n) { n = Math.round(num(n, 0)); return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
function K(n) {
  n = Math.round(num(n, 0));
  if (Math.abs(n) >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, "") + "亿";
  if (Math.abs(n) >= 100000) return (n / 10000).toFixed(1).replace(/\.0$/, "") + "万";
  return commas(n);
}
function hash(s) {
  var h = 2166136261;
  s = str(s);
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rnd(st) { st.rng = (Math.imul(st.rng || 1, 1664525) + 1013904223) >>> 0; return st.rng / 4294967296; }
function rndInt(st, lo, hi) { return lo + Math.floor(rnd(st) * (hi - lo + 1)); }

function fmtDur(sec) {
  sec = Math.max(0, Math.ceil(sec));
  if (sec >= 86400) { var d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600); return d + "天" + (h ? h + "小时" : ""); }
  if (sec >= 3600) { var hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60); return hh + "小时" + (mm ? mm + "分" : ""); }
  if (sec >= 60) { var m2 = Math.floor(sec / 60), s2 = sec % 60; return m2 + "分" + (s2 ? s2 + "秒" : ""); }
  return sec + "秒";
}
function fmtDurShort(sec) {
  sec = Math.max(0, Math.ceil(sec));
  if (sec >= 86400) return Math.floor(sec / 86400) + "天" + Math.floor((sec % 86400) / 3600) + "时";
  if (sec >= 3600) return Math.floor(sec / 3600) + "时" + Math.floor((sec % 3600) / 60) + "分";
  if (sec >= 60) return Math.floor(sec / 60) + "分";
  return sec + "秒";
}
/* 估算文字宽度（中文≈size，英文数字≈0.55*size） */
function textW(s, size) {
  s = str(s);
  var w = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    w += (c < 256 ? 0.56 : 1.0) * size;
  }
  return w;
}
/* 按宽度折行 */
function wrapLines(s, size, maxW) {
  s = str(s);
  var lines = [], cur = "", curW = 0;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i), cw = (s.charCodeAt(i) < 256 ? 0.56 : 1.0) * size;
    if (ch === "\n" || curW + cw > maxW) {
      if (cur.length) lines.push(cur);
      cur = ch === "\n" ? "" : ch;
      curW = ch === "\n" ? 0 : cw;
    } else { cur += ch; curW += cw; }
  }
  if (cur.length) lines.push(cur);
  return lines;
}
/* ==================== 配置与存档 ==================== */
var PENDING_NOTICE = null;
function setNotice(id, title, body) {
  if (!PENDING_NOTICE) PENDING_NOTICE = { id: id, title: short(title, 40), body: short(body, 120) };
}
function nowMs(input) {
  var n = num(input && input.now, 0);
  if (n > 0 && n < 1e11) n = n * 1000;
  if (n < 1600000000000) n = 1766450000000 + 0; /* 兜底：2025-12 附近，仅当宿主没给 now */
  return n;
}
function dateKey(now) { return new Date(now + 8 * 3600000).toISOString().slice(0, 10); }

function tidy(s, max) { return short(str(s).replace(/^\s+|\s+$/g, ""), max); }
function configOf(set) {
  set = set || {};
  return {
    name: tidy(set.farm_name || "我的农场", 8) || "我的农场",
    notify: set.notify !== "false"
  };
}

function freshState(now, dk, name) {
  var st = {
    v: 1, rng: (hash(name + "|" + dk + "|island-farm") || 2463534242) >>> 0,
    createdAt: now, lastAt: now, lv: 4, xp: 40, xpMax: 120, coins: 1280,
    tab: "farm", farmSub: "plots",
    plots: [
      { s: 2, id: "小白菜" }, { s: 2, id: "樱桃萝卜" },
      { s: 1, id: "土豆", at: now - 4 * 3600 * 1000, dur: 18000 },
      { s: 1, id: "草莓", at: now - 1 * 3600 * 1000, dur: 14400 },
      { s: 0 }, { s: 0 }, { s: 0 },
      { s: 3, lv: 5 }, { s: 3, lv: 5 }
    ],
    animals: [
      { k: "鸡", h: 4, acc: 2, last: now - 200 * 1000 },
      { k: "鸭", h: 3, acc: 1, last: now - 300 * 1000 },
      { k: "牛", h: 5, acc: 1, last: now - 500 * 1000 },
      { k: "羊", h: 2, acc: 0, last: now }
    ],
    queues: {
      shop: [{ n: "果酱", at: now - 1300 * 1000, dur: 1200, q: 1 }, null],
      kitchen: [null, null]
    },
    inv: {
      "盐": [4, 0, 0], "糖": [1, 0, 0], "香辛料": [2, 0, 0],
      "小白菜": [2, 0, 0], "樱桃萝卜": [2, 0, 0], "草莓": [2, 3, 0], "土豆": [2, 0, 0],
      "鸡蛋": [3, 0, 0], "鸭蛋": [1, 0, 0], "牛奶": [2, 0, 0], "羊毛": [1, 0, 0],
      "饲料": [4, 0, 0], "面粉": [2, 0, 0], "精饲料": [2, 0, 0], "果酱": [0, 1, 0], "奶酪": [1, 0, 0]
    },
    orders: [
      { p: 0, at: now, exp: now + 36 * 3600 * 1000 },
      { p: 1, at: now, exp: now + 44 * 3600 * 1000 },
      { p: 2, at: now, exp: now + 47 * 3600 * 1000 }
    ],
    codex: { crop: ["小白菜", "草莓", "土豆", "卷心菜"], animal: ["鸡", "鸭", "牛", "羊"], dish: [], fish: [] },
    pond: { loc: "village", active: null, owned: [], res: null, casts: 0, kings: 0 },
    netLv: 0, tools: ["fire"], researchTool: "fire", researched: [], researchSel: [], researchResult: null,
    stats: { harvest: 14, rareCrop: 1, fish: 0, king: 0, dishCooked: 0, orders: 3, earned: 920, animalCollect: 8, upgradesBought: 0 },
    upgrades: { grow: 0, fertile: 0, animals: 0, craft: 0, sell: 0, queue: 0 },
    achDone: ["first_harvest", "rare_crop"], achClaimed: [],
    refreshDay: dk, refreshLeft: 3,
    ui: { invFilter: "all", invPage: 0, craftSub: "shop", recPage: { shop: 0, kitchen: 0 }, codexMain: "codex", codexSub: "crop", codexPage: 0, achPage: 0, fishView: "list", fishDetail: -1, ingPage: 0, notePage: 0 },
    sheet: null, msg: "", msgAt: 0
  };
  return st;
}

function validItem(id) { return typeof id === "string" && !!ITEMS[id]; }
function arr3(v) {
  if (!v) return null;
  if (Array.isArray(v)) return [Math.max(0, Math.floor(num(v[0], 0))), Math.max(0, Math.floor(num(v[1], 0))), Math.max(0, Math.floor(num(v[2], 0)))];
  return null;
}

function loadState(saved, now, dk, cfg) {
  var st = freshState(now, dk, cfg.name);
  if (!saved || typeof saved !== "object") return st;
  var i, k;
  st.rng = (Math.floor(num(saved.rng, st.rng)) >>> 0) || st.rng;
  st.createdAt = Math.min(now, Math.max(0, num(saved.createdAt, now)));
  st.lastAt = Math.min(now + 3600000, Math.max(0, num(saved.lastAt, now)));
  st.lv = clamp(Math.floor(num(saved.lv, 4)), 1, 999);
  st.xp = Math.max(0, Math.floor(num(saved.xp, 40)));
  st.xpMax = Math.max(30, Math.floor(num(saved.xpMax, 120)));
  st.coins = Math.max(0, Math.floor(num(saved.coins, 1280)));
  st.tab = "farm";
  var tabs = ["farm", "orders", "inv", "craft", "fish", "codex", "upgrades"];
  if (tabs.indexOf(saved.tab) >= 0) st.tab = saved.tab;
  st.farmSub = saved.farmSub === "animals" ? "animals" : "plots";

  /* 田块 */
  if (Array.isArray(saved.plots) && saved.plots.length === 9) {
    for (i = 0; i < 9; i++) {
      var sp = saved.plots[i] || {}, np = { s: 0 };
      if (sp.s === 1 && validItem(sp.id) && ITEMS[sp.id].t === "crop") {
        np = { s: 1, id: sp.id, at: Math.min(now, num(sp.at, now)), dur: Math.max(30, num(sp.dur, 600)) };
      } else if (sp.s === 2 && validItem(sp.id) && ITEMS[sp.id].t === "crop") {
        np = { s: 2, id: sp.id };
      } else if (sp.s === 3) {
        np = { s: 3, lv: Math.max(2, Math.floor(num(sp.lv, 5))) };
      }
      st.plots[i] = np;
    }
  }

  /* 动物 */
  st.animals = [];
  if (Array.isArray(saved.animals)) {
    for (i = 0; i < saved.animals.length && st.animals.length < FARM_CAP; i++) {
      var sa = saved.animals[i] || {};
      if (!ANIMAL_MAP[sa.k]) continue;
      st.animals.push({ k: sa.k, h: clamp(Math.floor(num(sa.h, 1)), 0, 5), acc: clamp(Math.floor(num(sa.acc, 0)), 0, ANIMAL_CAP), last: Math.min(now, num(sa.last, now)) });
    }
  }

  /* 队列 */
  var qLen = 2 + clamp(Math.floor(num(saved.upgrades && saved.upgrades.queue, 0)), 0, 2);
  st.queues = { shop: [], kitchen: [] };
  var subs = ["shop", "kitchen"];
  for (var s = 0; s < 2; s++) {
    var sub = subs[s], raw = saved.queues && Array.isArray(saved.queues[sub]) ? saved.queues[sub] : [];
    for (i = 0; i < qLen; i++) {
      var sl = raw[i], ns = null;
      if (sl && sl.n) {
        var okR = sub === "shop" ? (function () { for (var j = 0; j < SHOP_RECIPES.length; j++) if (SHOP_RECIPES[j].name === sl.n) return true; return false; })() : !!KR_MAP[sl.n];
        if (okR) ns = { n: sl.n, at: Math.min(now, num(sl.at, now)), dur: Math.max(20, num(sl.dur, 600)), q: clamp(Math.floor(num(sl.q, 0)), 0, 2) };
      }
      st.queues[sub].push(ns);
    }
  }

  /* 库存 */
  st.inv = {};
  if (saved.inv && typeof saved.inv === "object") {
    for (k in saved.inv) {
      if (!validItem(k)) continue;
      var a3 = arr3(saved.inv[k]);
      if (a3 && (a3[0] + a3[1] + a3[2]) > 0) st.inv[k] = a3;
    }
  }

  /* 订单 */
  st.orders = [];
  if (Array.isArray(saved.orders)) {
    for (i = 0; i < saved.orders.length && st.orders.length < 3; i++) {
      var so = saved.orders[i] || {}, p = Math.floor(num(so.p, -1));
      if (p < 0 || p >= ORDER_POOL.length) continue;
      st.orders.push({ p: p, at: num(so.at, now), exp: Math.max(0, num(so.exp, now + ORDER_POOL[p].hrs * 3600000)) });
    }
  }

  /* 图鉴 */
  var validCodex = { crop: CROPS, animal: ANIMAL_NAMES, dish: DISHES, fish: FISH_ITEMS };
  for (k in validCodex) {
    st.codex[k] = [];
    var src = saved.codex && Array.isArray(saved.codex[k]) ? saved.codex[k] : [];
    for (i = 0; i < src.length; i++) if (validCodex[k].indexOf(src[i]) >= 0 && st.codex[k].indexOf(src[i]) < 0) st.codex[k].push(src[i]);
  }

  /* 鱼塘 */
  var pd = saved.pond && typeof saved.pond === "object" ? saved.pond : {};
  st.netLv = clamp(Math.floor(num(saved.netLv, 0)), 0, NETS.length - 1);
  st.pond = { loc: pd.loc === "yunmeng" ? "yunmeng" : "village", active: null, owned: [], res: null, casts: Math.max(0, Math.floor(num(pd.casts, 0))), kings: Math.max(0, Math.floor(num(pd.kings, 0))) };
  if (Array.isArray(pd.owned)) for (i = 0; i < pd.owned.length; i++) if (POND_MAP[pd.owned[i]] && st.pond.owned.indexOf(pd.owned[i]) < 0) st.pond.owned.push(pd.owned[i]);
  if (pd.active && st.pond.owned.indexOf(pd.active) >= 0) st.pond.active = pd.active;
  if (pd.res && Array.isArray(pd.res.c)) {
    var cs = [];
    for (i = 0; i < pd.res.c.length && i < 8; i++) {
      var c = pd.res.c[i] || {};
      if (!validItem(c.n)) continue;
      cs.push({ n: c.n, sz: Math.round(num(c.sz, 1) * 10) / 10, q: clamp(Math.floor(num(c.q, 0)), 0, 2), v: Math.max(0, Math.round(num(c.v, 0))), k: c.k ? 1 : 0 });
    }
    if (cs.length) st.pond.res = { c: cs, t: Math.max(0, Math.round(num(pd.res.t, 0))), k: pd.res.k ? 1 : 0 };
  }

  /* 厨具 / 研究 / 升级 / 统计 / 成就 */
  st.tools = ["fire"];
  if (Array.isArray(saved.tools)) for (i = 0; i < saved.tools.length; i++) if (TOOL_MAP[saved.tools[i]] && st.tools.indexOf(saved.tools[i]) < 0) st.tools.push(saved.tools[i]);
  st.researchTool = st.tools.indexOf(saved.researchTool) >= 0 ? saved.researchTool : "fire";
  st.researched = [];
  if (Array.isArray(saved.researched)) for (i = 0; i < saved.researched.length; i++) if (KR_MAP[saved.researched[i]] && st.researched.indexOf(saved.researched[i]) < 0) st.researched.push(saved.researched[i]);
  st.researchSel = [];
  if (Array.isArray(saved.researchSel)) for (i = 0; i < saved.researchSel.length && st.researchSel.length < 4; i++) if (validItem(saved.researchSel[i])) st.researchSel.push(saved.researchSel[i]);
  if (saved.researchResult && typeof saved.researchResult === "object") {
    var rr = saved.researchResult;
    if (rr.t === 1 && validItem(rr.name)) st.researchResult = { t: 1, name: rr.name, q: clamp(Math.floor(num(rr.q, 0)), 0, 2), again: rr.again ? 1 : 0 };
    else if (rr.t === 0) st.researchResult = { t: 0, q: clamp(Math.floor(num(rr.q, 0)), 0, 2), price: Math.max(0, Math.round(num(rr.price, 20))), hint: validItem(rr.hint) ? rr.hint : null };
  }
  var su = saved.upgrades && typeof saved.upgrades === "object" ? saved.upgrades : {};
  for (i = 0; i < UPGRADES.length; i++) { var u = UPGRADES[i]; st.upgrades[u.key] = clamp(Math.floor(num(su[u.key], 0)), 0, u.max); }
  var ss = saved.stats && typeof saved.stats === "object" ? saved.stats : {};
  var statKeys = ["harvest", "rareCrop", "fish", "king", "dishCooked", "orders", "earned", "animalCollect", "upgradesBought"];
  for (i = 0; i < statKeys.length; i++) st.stats[statKeys[i]] = Math.max(0, Math.floor(num(ss[statKeys[i]], st.stats[statKeys[i]])));
  st.achDone = [];
  if (Array.isArray(saved.achDone)) for (i = 0; i < saved.achDone.length; i++) if (ACH_MAP[saved.achDone[i]] && st.achDone.indexOf(saved.achDone[i]) < 0) st.achDone.push(saved.achDone[i]);
  st.achClaimed = [];
  if (Array.isArray(saved.achClaimed)) for (i = 0; i < saved.achClaimed.length; i++) if (ACH_MAP[saved.achClaimed[i]] && st.achClaimed.indexOf(saved.achClaimed[i]) < 0) st.achClaimed.push(saved.achClaimed[i]);
  st.refreshDay = typeof saved.refreshDay === "string" ? saved.refreshDay : dk;
  st.refreshLeft = clamp(Math.floor(num(saved.refreshLeft, 3)), 0, 3);

  /* UI 状态 */
  var ui = saved.ui && typeof saved.ui === "object" ? saved.ui : {};
  st.ui.invFilter = "all";
  for (i = 0; i < FILTERS.length; i++) if (FILTERS[i][0] === ui.invFilter) st.ui.invFilter = ui.invFilter;
  st.ui.invPage = Math.max(0, Math.floor(num(ui.invPage, 0)));
  st.ui.craftSub = (ui.craftSub === "kitchen" || ui.craftSub === "research") ? ui.craftSub : "shop";
  st.ui.recPage = { shop: Math.max(0, Math.floor(num(ui.recPage && ui.recPage.shop, 0))), kitchen: Math.max(0, Math.floor(num(ui.recPage && ui.recPage.kitchen, 0))) };
  st.ui.codexMain = ui.codexMain === "achv" ? "achv" : "codex";
  st.ui.codexSub = (ui.codexSub === "animal" || ui.codexSub === "dish" || ui.codexSub === "fish") ? ui.codexSub : "crop";
  st.ui.codexPage = Math.max(0, Math.floor(num(ui.codexPage, 0)));
  st.ui.achPage = Math.max(0, Math.floor(num(ui.achPage, 0)));
  st.ui.fishView = (ui.fishView === "pond" || ui.fishView === "detail" || ui.fishView === "list") ? ui.fishView : (st.pond.active ? "pond" : "list");
  st.ui.fishDetail = clamp(Math.floor(num(ui.fishDetail, -1)), -1, PONDS.length - 1);
  st.ui.ingPage = Math.max(0, Math.floor(num(ui.ingPage, 0)));
  st.ui.notePage = Math.max(0, Math.floor(num(ui.notePage, 0)));

  /* 弹层 */
  st.sheet = null;
  if (saved.sheet && typeof saved.sheet === "object") {
    var sh = saved.sheet;
    if (sh.t === "seed" && sh.i >= 0 && sh.i < SEEDS.length) st.sheet = { t: "seed", i: Math.floor(sh.i) };
    else if (sh.t === "item" && validItem(sh.id) && invCount(st, sh.id) > 0) st.sheet = { t: "item", id: sh.id, n: clamp(Math.floor(num(sh.n, 1)), 1, invCount(st, sh.id)) };
    else if (sh.t === "animal") st.sheet = { t: "animal" };
  }
  st.msg = short(str(saved.msg), 64);
  st.msgAt = num(saved.msgAt, 0);
  return st;
}

/* ==================== 数值工具 ==================== */
function invCount(st, id) { var e = st.inv[id]; return e ? e[0] + e[1] + e[2] : 0; }
function invAdd(st, id, q, n) {
  if (!st.inv[id]) st.inv[id] = [0, 0, 0];
  st.inv[id][q] += n;
}
function invRemoveLowest(st, id, n) {
  var e = st.inv[id]; if (!e) return 0;
  var removed = 0;
  for (var q = 0; q < 3 && removed < n; q++) {
    var take = Math.min(n - removed, e[q]);
    e[q] -= take; removed += take;
  }
  if (e[0] + e[1] + e[2] <= 0) delete st.inv[id];
  return removed;
}
function invBestQ(st, id) {
  var e = st.inv[id]; if (!e) return -1;
  for (var q = 2; q >= 0; q--) if (e[q] > 0) return q;
  return -1;
}
function invLowestQ(st, id) {
  var e = st.inv[id]; if (!e) return -1;
  for (var q = 0; q < 3; q++) if (e[q] > 0) return q;
  return -1;
}
function growMult(st) { return Math.max(0.4, 1 - st.upgrades.grow * 0.08 - (st.upgrades.fertile ? 0.10 : 0)); }
function craftMult(st) { return Math.max(0.4, 1 - st.upgrades.craft * 0.08); }
function animalMult(st) { return Math.max(0.4, 1 - st.upgrades.animals * 0.10); }
function sellMult(st) { return 1 + st.upgrades.sell * 0.05; }
function fertileBonus(st) { return st.upgrades.fertile ? 0.10 : 0; }
function sellPrice(st, id, q) { return Math.round(ITEMS[id].p * QM[q] * sellMult(st)); }
function qLabel(q, isDish) { return isDish ? QSTAR[q] : QN[q]; }
function rollQ(st, pGood, pRare) {
  var r = rnd(st);
  if (r < pRare) return 2;
  if (r < pRare + pGood) return 1;
  return 0;
}
function avgScore(qs) {
  if (!qs || !qs.length) return 1;
  var s = 0; for (var i = 0; i < qs.length; i++) s += QS[qs[i]] || 1;
  return s / qs.length;
}
function rollDishQuality(st, qs) {
  var avg = avgScore(qs);
  var pRare = Math.min(0.45, 0.04 + (avg - 1) * 0.12);
  var pGood = Math.min(0.70, 0.24 + (avg - 1) * 0.26);
  return rollQ(st, pGood, pRare);
}
function rollDarkQuality(st, qs) {
  var avg = avgScore(qs);
  var pRare = Math.min(0.12, 0.01 + (avg - 1) * 0.04);
  var pGood = Math.min(0.36, 0.12 + (avg - 1) * 0.10);
  return rollQ(st, pGood, pRare);
}
function getTool(id) { return TOOL_MAP[id] || TOOLS[0]; }
function hasTool(st, id) { return st.tools.indexOf(id) >= 0; }

function wildPool(tag) {
  if (tag === "#fish") return FISH_ITEMS;
  if (tag === "#veg") {
    var out = [];
    for (var i = 0; i < CROPS.length; i++) if (CROPS[i] !== "草莓" && CROPS[i] !== "小麦") out.push(CROPS[i]);
    return out;
  }
  return [];
}
function wildCount(st, tag) {
  var p = wildPool(tag), n = 0;
  for (var i = 0; i < p.length; i++) n += invCount(st, p[i]);
  return n;
}
function ingHave(st, id) { return id.charAt(0) === "#" ? wildCount(st, id) : invCount(st, id); }
function ingName(id) {
  if (id === "#fish") return "鲜鱼";
  if (id === "#veg") return "蔬菜";
  return id;
}
function ingIc(id) {
  if (id === "#fish") return "鱼";
  if (id === "#veg") return "菜";
  return ITEMS[id] ? ITEMS[id].ic : "?";
}
function ingColor(id) {
  if (id === "#fish") return "#5C9FB8";
  if (id === "#veg") return "#6FAE5B";
  return ITEMS[id] ? ITEMS[id].c : "#999";
}
function insTextShort(ins) {
  var a = [];
  for (var i = 0; i < ins.length; i++) a.push(ingName(ins[i][0]) + "×" + ins[i][1]);
  return a.join("+");
}
function hasIngs(st, ins) {
  for (var i = 0; i < ins.length; i++) if (ingHave(st, ins[i][0]) < ins[i][1]) return false;
  return true;
}
function consumeWild(st, pool, qs, need) {
  for (var q = 0; q < 3 && need > 0; q++) {
    for (var i = 0; i < pool.length && need > 0; i++) {
      var e = st.inv[pool[i]]; if (!e) continue;
      var take = Math.min(need, e[q]);
      if (take > 0) {
        e[q] -= take; need -= take;
        for (var t = 0; t < take; t++) qs.push(q);
      }
    }
  }
}
function cleanInv(st) {
  for (var k in st.inv) if (st.inv[k][0] + st.inv[k][1] + st.inv[k][2] <= 0) delete st.inv[k];
}
function consumeIngs(st, ins) {
  var qs = [];
  for (var i = 0; i < ins.length; i++) {
    var id = ins[i][0], n = ins[i][1];
    if (id.charAt(0) === "#") { consumeWild(st, wildPool(id), qs, n); continue; }
    var e = st.inv[id]; if (!e) continue;
    var need = n;
    for (var q = 0; q < 3 && need > 0; q++) {
      var take = Math.min(need, e[q]);
      if (take > 0) {
        e[q] -= take; need -= take;
        for (var t = 0; t < take; t++) qs.push(q);
      }
    }
  }
  cleanInv(st);
  return qs;
}
/* 厨具 + 材料组合 → 菜谱（#fish / #veg 通配兜底） */
function matchRecipe(tool, sel) {
  for (var ri = 0; ri < KITCHEN_RECIPES.length; ri++) {
    var r = KITCHEN_RECIPES[ri];
    if (r.tool !== tool) continue;
    var need = [], i, j;
    for (i = 0; i < r.ins.length; i++) for (j = 0; j < r.ins[i][1]; j++) need.push(r.ins[i][0]);
    if (need.length !== sel.length) continue;
    var rem = sel.slice(), ok = true;
    for (i = 0; i < need.length; i++) {
      if (need[i].charAt(0) === "#") continue;
      var k = rem.indexOf(need[i]);
      if (k < 0) { ok = false; break; }
      rem.splice(k, 1);
    }
    if (!ok) continue;
    for (i = 0; i < need.length; i++) {
      if (need[i].charAt(0) !== "#") continue;
      var pool = wildPool(need[i]);
      var hit = -1;
      for (j = 0; j < rem.length; j++) if (pool.indexOf(rem[j]) >= 0) { hit = j; break; }
      if (hit < 0) { ok = false; break; }
      rem.splice(hit, 1);
    }
    if (ok && rem.length === 0) return r;
  }
  return null;
}

function addXp(st, n) {
  var ups = 0;
  st.xp += n;
  while (st.xp >= st.xpMax) {
    st.xp -= st.xpMax; st.lv++; st.xpMax += 30; ups++;
  }
  return ups;
}

/* 成就 */
function achVal(st, a) {
  if (a.stat === "fishKinds") return st.codex.fish.length;
  if (a.stat === "dishKinds") return st.codex.dish.length;
  if (a.stat === "researched") return st.researched.length;
  return st.stats[a.stat] || 0;
}
function achProg(st, a) { return Math.min(achVal(st, a), a.target); }
function checkAch(st) {
  var newly = [];
  for (var i = 0; i < ACHS.length; i++) {
    var a = ACHS[i];
    if (st.achDone.indexOf(a.id) < 0 && achVal(st, a) >= a.target) {
      st.achDone.push(a.id); newly.push(a);
    }
  }
  if (newly.length) setNotice("ach_" + newly[0].id, "成就达成：" + newly[0].name, newly[0].desc + " · 去「图鉴→成就」领奖");
  return newly;
}

/* 订单 */
function countForOrder(st, id, minStar) {
  var e = st.inv[id]; if (!e) return 0;
  if (!minStar || minStar <= 1) return e[0] + e[1] + e[2];
  if (minStar >= 3) return e[2];
  return e[1] + e[2];
}
function orderCan(st, o) {
  var pool = ORDER_POOL[o.p];
  for (var i = 0; i < pool.needs.length; i++) if (countForOrder(st, pool.needs[i][0], pool.needs[i][2]) < pool.needs[i][1]) return false;
  return true;
}
function consumeForOrder(st, id, n, minStar) {
  var e = st.inv[id]; if (!e) return;
  var order = minStar >= 3 ? [2] : (minStar >= 2 ? [1, 2] : [0, 1, 2]);
  var need = n;
  for (var i = 0; i < order.length && need > 0; i++) {
    var q = order[i], take = Math.min(need, e[q]);
    e[q] -= take; need -= take;
  }
  cleanInv(st);
}

/* ==================== 时间结算（离线自动） ==================== */
function animEffMs(st, name) {
  var def = ANIMAL_MAP[name];
  return Math.max(60, Math.round(def.dur * animalMult(st))) * 1000;
}
function settleAnimals(st, now) {
  for (var i = 0; i < st.animals.length; i++) {
    var a = st.animals[i], eff = animEffMs(st, a.k);
    if (a.last > now) a.last = now;
    if (a.h > 0 && a.acc < ANIMAL_CAP && now - a.last >= eff) {
      var add = Math.floor((now - a.last) / eff);
      var take = Math.min(add, ANIMAL_CAP - a.acc);
      a.acc += take;
      a.last += take * eff;
      if (a.acc >= ANIMAL_CAP) a.last = now;
      if (a.last > now) a.last = now;
    }
  }
}
function settlePlots(st, now) {
  for (var i = 0; i < st.plots.length; i++) {
    var p = st.plots[i];
    if (p.s === 1 && now >= p.at + p.dur * 1000) st.plots[i] = { s: 2, id: p.id };
  }
}
function slotDone(slot, now) { return !!slot && now >= slot.at + slot.dur * 1000; }
function slotLeft(slot, now) { return Math.max(0, Math.ceil((slot.at + slot.dur * 1000 - now) / 1000)); }
function plotLeftSec(p, now) { return Math.max(0, Math.ceil((p.at + p.dur * 1000 - now) / 1000)); }

function kitchenList(st) {
  var out = [];
  for (var i = 0; i < st.researched.length; i++) if (KR_MAP[st.researched[i]]) out.push(KR_MAP[st.researched[i]]);
  return out;
}
function recipeOut(sub, name) {
  if (sub === "shop") {
    for (var i = 0; i < SHOP_RECIPES.length; i++) if (SHOP_RECIPES[i].name === name) return SHOP_RECIPES[i];
  } else if (KR_MAP[name]) {
    var r = KR_MAP[name];
    return { out: [r.name, 1], lv: r.lv, dur: r.dur, price: r.price, tool: r.tool };
  }
  return null;
}

/* ==================== 行为（action） ==================== */
function msg(st, s, now) { st.msg = short(s, 64); st.msgAt = now; }

function plantSeed(st, pIdx, si, now) {
  var p = st.plots[pIdx], s = SEEDS[si];
  if (!p || p.s !== 0) { st.sheet = null; return; }
  if (st.lv < s.lv) { msg(st, "Lv." + s.lv + " 才解锁 " + s.id, now); return; }
  if (st.coins < s.cost) { msg(st, "金币不够，种子要 " + s.cost + " 金（还差 " + (s.cost - st.coins) + "）", now); return; }
  st.coins -= s.cost;
  var eff = Math.max(30, Math.round(s.dur * growMult(st)));
  st.plots[pIdx] = { s: 1, id: s.id, at: now, dur: eff };
  if (st.codex.crop.indexOf(s.id) < 0) st.codex.crop.push(s.id);
  st.sheet = null;
  var fast = growMult(st) < 1 ? "（已提速 " + Math.round((1 - growMult(st)) * 100) + "%）" : "";
  msg(st, "已播种：" + s.id + " · 约 " + fmtDurShort(eff) + "成熟" + fast, now);
}

function harvestPlot(st, i, now) {
  var p = st.plots[i];
  if (!p || p.s !== 2) return;
  var q = rollQ(st, 0.24 + fertileBonus(st), 0.04 + fertileBonus(st) * 0.6);
  invAdd(st, p.id, q, 1);
  var lvUp = addXp(st, 3);
  if (st.codex.crop.indexOf(p.id) < 0) st.codex.crop.push(p.id);
  st.stats.harvest++;
  if (q === 2) st.stats.rareCrop++;
  msg(st, "收获 " + p.id + " · " + QN[q] + "（卖 " + sellPrice(st, p.id, q) + " 金）" + (lvUp ? " · 升级 Lv." + st.lv + "！" : ""), now);
  st.plots[i] = { s: 0 };
  checkAch(st);
}

function feedAnimal(st, i, now) {
  var a = st.animals[i]; if (!a) return;
  var def = ANIMAL_MAP[a.k];
  if (a.h >= 5) { msg(st, def.name + " 已经很满足了（5♥）", now); return; }
  var gain = 1, used = "饲料";
  if (invCount(st, "精饲料") > 0) { invRemoveLowest(st, "精饲料", 1); gain = 2; used = "精饲料"; }
  else if (invCount(st, "饲料") > 0) { invRemoveLowest(st, "饲料", 1); }
  else { msg(st, "没有饲料了：工坊用 小白菜→饲料、土豆→精饲料", now); return; }
  a.h = Math.min(5, a.h + gain);
  msg(st, "喂了 " + used + "，" + def.name + " 好感 " + a.h + "♥" + (gain === 2 ? "（+2）" : ""), now);
}

function collectAnimal(st, i, now) {
  settleAnimals(st, now);
  var a = st.animals[i]; if (!a) return;
  var def = ANIMAL_MAP[a.k];
  if (a.acc <= 0) { msg(st, def.name + " 还没有产物，再等等", now); return; }
  var pGood = 0.15 + a.h * 0.07, pRare = a.h >= 4 ? 0.12 : 0.03;
  var q = rollQ(st, pGood, pRare);
  var n = a.acc;
  var dbl = a.h >= 5 && rnd(st) < 0.25;
  if (dbl) n += 1;
  invAdd(st, def.prod, q, n);
  a.acc = 0; a.last = now;
  addXp(st, 2);
  if (st.codex.animal.indexOf(def.name) < 0) st.codex.animal.push(def.name);
  st.stats.animalCollect++;
  msg(st, "收取 " + def.prod + " ×" + n + " · " + QN[q] + (dbl ? "（满好感双倍！）" : ""), now);
  checkAch(st);
}

function buyAnimal(st, idx, now) {
  var c = ANIMALS[idx]; if (!c) return;
  if (st.lv < c.lv) { msg(st, "Lv." + c.lv + " 才解锁 " + c.name, now); return; }
  if (st.animals.length >= FARM_CAP) { msg(st, "畜栏满了（" + FARM_CAP + " 只）", now); return; }
  if (st.coins < c.price) { msg(st, "金币不够，还差 " + (c.price - st.coins) + " 金", now); return; }
  st.coins -= c.price;
  st.animals.push({ k: c.name, h: 1, acc: 0, last: now });
  st.sheet = null;
  msg(st, "买回一只 " + c.name + "！记得投喂提升好感", now);
}

function buySeason(st, id, n, now) {
  var cost = ITEMS[id].p * n;
  if (st.coins < cost) { msg(st, "金币不够，还差 " + (cost - st.coins), now); return; }
  st.coins -= cost;
  invAdd(st, id, 0, n);
  msg(st, "买了 " + id + " ×" + n + "，−" + cost + " 金（现有 " + invCount(st, id) + "）", now);
}

function buyTool(st, id, now) {
  var t = TOOL_MAP[id]; if (!t) return;
  if (hasTool(st, id)) { st.researchTool = id; st.researchResult = null; return; }
  if (st.coins < t.price) { msg(st, "金币不够，还差 " + (t.price - st.coins) + " 金", now); return; }
  st.coins -= t.price;
  st.tools.push(id);
  st.researchTool = id;
  st.researchResult = null;
  st.ui.notePage = 0;
  msg(st, "买下了「" + t.name + "」！现在可以用它研究/做菜了", now);
}

function resPick(st, id, now) {
  var sel = st.researchSel;
  if (!validItem(id)) return;
  if (sel.length >= 4) { msg(st, "最多放 4 样材料", now); return; }
  var used = 0; for (var i = 0; i < sel.length; i++) if (sel[i] === id) used++;
  if (used >= invCount(st, id)) { msg(st, id + " 库存不够了", now); return; }
  sel.push(id);
  st.researchResult = null;
}

function doResearch(st, now) {
  var sel = st.researchSel;
  if (sel.length < 1) { msg(st, "先选材料再试做", now); return; }
  var tool = st.researchTool;
  if (!hasTool(st, tool)) { var tt = getTool(tool); msg(st, "还没有「" + tt.name + "」，先花 " + tt.price + " 金买下来", now); return; }
  var hit = matchRecipe(tool, sel);
  if (hit) {
    var qs = consumeIngs(st, hit.ins);
    var quality = rollDishQuality(st, qs);
    st.researchSel = [];
    st.ui.notePage = 0;
    var first = st.researched.indexOf(hit.id) < 0;
    if (first) {
      st.researched.push(hit.id);
      invAdd(st, hit.name, quality, 1);
      if (st.codex.dish.indexOf(hit.name) < 0) st.codex.dish.push(hit.name);
      st.stats.dishCooked++;
      st.researchResult = { t: 1, name: hit.name, q: quality, again: 0 };
      addXp(st, 15);
      msg(st, "搭配合理！解锁菜谱「" + hit.name + "」· " + QSTAR[quality] + " · 已加入厨房", now);
      checkAch(st);
      return;
    }
    invAdd(st, hit.name, quality, 1);
    if (st.codex.dish.indexOf(hit.name) < 0) st.codex.dish.push(hit.name);
    st.stats.dishCooked++;
    st.researchResult = { t: 1, name: hit.name, q: quality, again: 1 };
    addXp(st, 5);
    checkAch(st);
    msg(st, "又做了一份 " + hit.name + " · " + QSTAR[quality] + "（卖 " + sellPrice(st, hit.name, quality) + " 金）", now);
    return;
  }
  /* 失败：乱配 / 厨具不对 → 黑暗料理（随机 ★/★★/★★★，20 / 30 / 50 金，永远比正常菜便宜） */
  var qs2 = [];
  for (var i = 0; i < sel.length; i++) { var lq = invLowestQ(st, sel[i]); qs2.push(lq < 0 ? 0 : lq); }
  for (i = 0; i < sel.length; i++) invRemoveLowest(st, sel[i], 1);
  cleanInv(st);
  var dq = rollDarkQuality(st, qs2);
  var hint = null;
  for (var ri = 0; ri < KITCHEN_RECIPES.length; ri++) {
    var r = KITCHEN_RECIPES[ri];
    if (st.researched.indexOf(r.id) >= 0 || r.tool !== tool) continue;
    var need = [], needPool = [], j, k;
    for (j = 0; j < r.ins.length; j++) for (k = 0; k < r.ins[j][1]; k++) need.push(r.ins[j][0]);
    needPool = need.slice();
    var matched = 0;
    for (j = 0; j < sel.length; j++) {
      var t = sel[j], at = needPool.indexOf(t);
      if (at < 0) {
        for (k = 0; k < needPool.length; k++) if (needPool[k].charAt(0) === "#" && wildPool(needPool[k]).indexOf(t) >= 0) { at = k; break; }
      }
      if (at >= 0) { needPool.splice(at, 1); matched++; }
    }
    var diff = needPool.length + (sel.length - matched);
    if (matched >= 2 && diff <= 2 && (!hint || diff < hint.diff)) hint = { name: r.name, diff: diff };
  }
  invAdd(st, "黑暗料理", dq, 1);
  st.researchSel = [];
  st.researchResult = { t: 0, q: dq, price: Math.max(0, Math.round(20 * QM[dq] * sellMult(st))), hint: hint ? hint.name : null };
  msg(st, hint ? ("黑暗料理 " + QSTAR[dq] + "…闻着有点像「" + hint.name + "」，还差一点") : ("胡乱一搭 → 黑暗料理 " + QSTAR[dq] + "（卖 " + st.researchResult.price + " 金）"), now);
}

function startCook(st, sub, recipe, now) {
  if (st.lv < recipe.lv) { msg(st, "Lv." + recipe.lv + " 才解锁", now); return; }
  if (!hasIngs(st, recipe.ins)) { msg(st, "材料不足", now); return; }
  var q = st.queues[sub], qi = -1;
  for (var i = 0; i < q.length; i++) if (!q[i]) { qi = i; break; }
  if (qi < 0) { msg(st, "队列满了，等一个做完", now); return; }
  var qs = consumeIngs(st, recipe.ins);
  var quality = rollDishQuality(st, qs);
  var eff = Math.max(20, Math.round(recipe.dur * craftMult(st)));
  q[qi] = { n: recipe.name, at: now, dur: eff, q: quality };
  msg(st, "开始制作：" + recipe.name + "（约 " + fmtDurShort(eff) + "后完成，出锅才知道几星）", now);
}

function takeSlot(st, sub, i, now) {
  var q = st.queues[sub], slot = q && q[i];
  if (!slot || !slotDone(slot, now)) return;
  var rec = recipeOut(sub, slot.n);
  if (!rec) { q[i] = null; return; }
  var id = rec.out[0], n = rec.out[1];
  invAdd(st, id, slot.q, n);
  if (ITEMS[id].t === "dish") {
    if (st.codex.dish.indexOf(id) < 0) st.codex.dish.push(id);
    st.stats.dishCooked++;
  }
  addXp(st, 6);
  msg(st, "收取 " + id + " ×" + n + " · " + qLabel(slot.q, ITEMS[id].t === "dish") + (ITEMS[id].t === "dish" ? "（卖 " + sellPrice(st, id, slot.q) + " 金）" : ""), now);
  q[i] = null;
  checkAch(st);
}

function previewIncome(st, id, n) {
  var e = st.inv[id]; if (!e) return 0;
  var sold = 0, total = 0;
  for (var q = 0; q < 3 && sold < n; q++) {
    var take = Math.min(n - sold, e[q]);
    if (take > 0) { sold += take; total += take * sellPrice(st, id, q); }
  }
  return total;
}
function sellItem(st, id, n, now) {
  var e = st.inv[id]; if (!e) { st.sheet = null; return; }
  var want = Math.min(n, invCount(st, id));
  if (want <= 0) { msg(st, "没有可出售的 " + id, now); return; }
  var total = 0, sold = 0;
  for (var q = 0; q < 3 && sold < want; q++) {
    var take = Math.min(want - sold, e[q]);
    if (take > 0) { e[q] -= take; sold += take; total += take * sellPrice(st, id, q); }
  }
  cleanInv(st);
  st.coins += total;
  st.stats.earned += total;
  var left = invCount(st, id);
  msg(st, "卖出 " + id + " ×" + sold + "，+" + total + " 金" + (left > 0 ? "（还剩 ×" + left + "）" : ""), now);
  checkAch(st);
  if (left > 0 && st.sheet && st.sheet.t === "item" && st.sheet.id === id) st.sheet.n = Math.min(st.sheet.n, left);
  else st.sheet = null;
}

function buyUpgrade(st, idx, now) {
  var u = UPGRADES[idx]; if (!u) return;
  var lv = st.upgrades[u.key];
  if (lv >= u.max) { msg(st, u.name + " 已经满级了", now); return; }
  var cost = u.costs[lv];
  if (st.coins < cost) { msg(st, "金币不够，还差 " + (cost - st.coins) + " 金", now); return; }
  st.coins -= cost;
  st.upgrades[u.key] = lv + 1;
  st.stats.upgradesBought++;
  if (u.key === "queue") { st.queues.shop.push(null); st.queues.kitchen.push(null); }
  msg(st, u.name + " 升到 Lv." + (lv + 1) + "：" + u.desc(lv + 1), now);
  checkAch(st);
}
function buyLand(st, now) {
  var idx = -1;
  for (var i = 0; i < st.plots.length; i++) if (st.plots[i].s === 3) { idx = i; break; }
  if (idx < 0) { msg(st, "没有可开垦的田了", now); return; }
  if (st.coins < LAND_COST) { msg(st, "金币不够，还差 " + (LAND_COST - st.coins) + " 金", now); return; }
  st.coins -= LAND_COST;
  st.plots[idx] = { s: 0 };
  msg(st, "开垦了一块新田！现在有 " + (st.plots.length - 1) + " 块地可种", now);
}

function deliverOrder(st, i, now) {
  var o = st.orders[i]; if (!o) return;
  var pool = ORDER_POOL[o.p];
  if (!orderCan(st, o)) { msg(st, "材料还不够，凑齐再来交付", now); return; }
  for (var j = 0; j < pool.needs.length; j++) consumeForOrder(st, pool.needs[j][0], pool.needs[j][1], pool.needs[j][2]);
  st.coins += pool.reward.coins;
  st.stats.orders++;
  st.stats.earned += pool.reward.coins;
  var ups = addXp(st, pool.reward.xp);
  st.orders.splice(i, 1);
  msg(st, "交付成功！+" + pool.reward.coins + " 金 · +" + pool.reward.xp + " 经验" + (ups ? " · 升级 Lv." + st.lv + "！" : ""), now);
  checkAch(st);
}
function refreshOrders(st, now) {
  if (st.refreshLeft <= 0) { msg(st, "今日刷新次数用完了（明天刷新）", now); return; }
  var pool = [], picked = [], i;
  for (i = 0; i < ORDER_POOL.length; i++) pool.push(i);
  while (picked.length < 3 && pool.length) {
    var k = Math.floor(rnd(st) * pool.length);
    var p = pool.splice(k, 1)[0];
    picked.push({ p: p, at: now, exp: now + ORDER_POOL[p].hrs * 3600 * 1000 });
  }
  st.orders = picked;
  st.refreshLeft--;
  msg(st, "已刷新订单（今日还剩 " + st.refreshLeft + " 次）", now);
}

/* 包鱼塘 */
function contractPond(st, id, now) {
  var p = POND_MAP[id]; if (!p) return;
  var f = st.pond;
  if (f.owned.indexOf(id) >= 0) {
    f.active = id; f.res = null; st.ui.fishView = "pond";
    msg(st, "已切换到「" + p.name + "」", now);
    return;
  }
  if (st.coins < p.price) {
    msg(st, "承包「" + p.name + "」要 " + p.price + " 金，还差 " + (p.price - st.coins) + " 金（回去种地/卖货/交订单赚）", now);
    return;
  }
  st.coins -= p.price;
  f.owned.push(id); f.active = id; f.res = null;
  st.ui.fishView = "pond";
  msg(st, "承包下了「" + p.name + "」！撒一网试试手气", now);
}
function upgradeNet(st, now) {
  if (st.netLv >= NETS.length - 1) { msg(st, "渔网已经满级了", now); return; }
  var next = NETS[st.netLv + 1];
  if (st.coins < next.up) { msg(st, "升级「" + next.name + "」要 " + next.up + " 金，还差 " + (next.up - st.coins) + " 金", now); return; }
  st.coins -= next.up;
  st.netLv++;
  st.stats.upgradesBought++;
  msg(st, "渔网升级：" + next.name + "！每网 " + next.count[0] + "–" + next.count[1] + " 条，鱼王几率 ×" + next.kingMult, now);
  checkAch(st);
}
function castNet(st, now) {
  var f = st.pond;
  if (!f.active) { msg(st, "先承包一个鱼塘再撒网", now); st.ui.fishView = "list"; return; }
  var net = NETS[st.netLv];
  if (st.coins < net.cost) {
    msg(st, "网费要 " + net.cost + " 金，不够了——回去种地卖货赚点（还差 " + (net.cost - st.coins) + " 金）", now);
    return;
  }
  st.coins -= net.cost;
  var pond = POND_MAP[f.active];
  var i, j;
  var kingGot = rnd(st) < pond.king.chance * net.kingMult;
  var tn = net.count[0] + Math.floor(rnd(st) * (net.count[1] - net.count[0] + 1));
  var catches = [], total = 0;
  for (i = 0; i < tn; i++) {
    var name = pond.fish[Math.floor(rnd(st) * pond.fish.length)];
    var base = ITEMS[name].p;
    var baseSize = Math.max(0.4, base / 45);
    var sz = Math.round(baseSize * (0.6 + rnd(st) * 0.9) * pond.tier * net.sizeBonus * 10) / 10;
    var sizeFactor = Math.min(0.25, Math.max(0, (sz - baseSize) / baseSize) * 0.25);
    var pGood = Math.min(0.60, 0.14 + st.netLv * 0.07 + Math.max(0, pond.tier - 1) * 0.4 + sizeFactor);
    var pRare = Math.min(0.25, 0.02 + st.netLv * 0.03 + Math.max(0, pond.tier - 1) * 0.2 + sizeFactor * 0.5);
    var q = rollQ(st, pGood, pRare);
    invAdd(st, name, q, 1);
    if (st.codex.fish.indexOf(name) < 0) st.codex.fish.push(name);
    st.stats.fish++;
    var value = sellPrice(st, name, q);
    total += value;
    catches.push({ n: name, sz: sz, q: q, v: value, k: 0 });
  }
  if (kingGot) {
    var k = pond.king;
    invAdd(st, k.name, 2, 1);
    if (st.codex.fish.indexOf(k.name) < 0) st.codex.fish.push(k.name);
    st.stats.fish++;
    st.stats.king++;
    f.kings++;
    var kv = sellPrice(st, k.name, 2);
    total += kv;
    catches.unshift({ n: k.name, sz: k.size, q: 2, v: kv, k: 1 });
  }
  f.casts++;
  f.res = { c: catches, t: total, k: kingGot ? 1 : 0 };
  addXp(st, 6);
  if (kingGot) {
    msg(st, "鱼王出水！！" + pond.king.name + " " + pond.king.size + " 斤 · 值 " + kv + " 金！（网费 " + net.cost + "）", now);
    setNotice("king_" + pond.king.name, "鱼王出水：" + pond.king.name, pond.king.size + " 斤 · 估价 " + kv + " 金，已放入库存");
  } else {
    msg(st, "撒网：捞到 " + catches.length + " 条，估价约 " + total + " 金（网费 " + net.cost + "）", now);
  }
  checkAch(st);
}

function claimAch(st, id, now) {
  var a = ACH_MAP[id]; if (!a) return;
  if (st.achDone.indexOf(id) < 0 || st.achClaimed.indexOf(id) >= 0) return;
  st.achClaimed.push(id);
  st.coins += a.reward.coins || 0;
  if (a.reward.item) invAdd(st, a.reward.item[0], 0, a.reward.item[1]);
  var xp = a.reward.xp || 0;
  var ups = addXp(st, xp);
  msg(st, "领取「" + a.name + "」：+" + (a.reward.coins || 0) + " 金" + (a.reward.item ? " · " + a.reward.item[0] + "×" + a.reward.item[1] : "") + (ups ? " · 升级 Lv." + st.lv + "！" : ""), now);
}

/* 主行为分发 */
function act(st, cfg, id, now, dk) {
  id = str(id).toLowerCase();
  var parts = id.split("_"), a = parts[0], i;
  st.sheet = st.sheet || null;

  if (a === "tab") {
    st.tab = parts[1];
    st.sheet = null;
    if (["farm", "orders", "inv", "craft", "fish", "codex", "upgrades"].indexOf(st.tab) < 0) st.tab = "farm";
    if (st.tab === "fish") st.ui.fishView = st.pond.active ? "pond" : "list";
    return;
  }
  if (a === "farmsub") { st.farmSub = parts[1] === "animals" ? "animals" : "plots"; return; }
  if (a === "plot") {
    var pi = Math.floor(num(parts[1], -1)), p = st.plots[pi]; if (!p) return;
    if (p.s === 3) { st.tab = "upgrades"; msg(st, "这块田 Lv." + p.lv + " 解锁，也可以在升级页花 " + LAND_COST + " 金提前开垦", now); return; }
    if (p.s === 0) { st.sheet = { t: "seed", i: pi }; return; }
    if (p.s === 1) { msg(st, p.id + " 生长中 · 还剩 " + fmtDurShort(plotLeftSec(p, now)) + "（离线也在长）", now); return; }
    if (p.s === 2) { harvestPlot(st, pi, now); return; }
    return;
  }
  if (a === "seed") { if (st.sheet && st.sheet.t === "seed") plantSeed(st, st.sheet.i, Math.floor(num(parts[1], -1)), now); return; }
  if (a === "sheetclose") { st.sheet = null; return; }
  if (a === "selldec" || a === "sellinc" || a === "sellmax" || a === "sellgo") {
    var sh = st.sheet; if (!sh || sh.t !== "item") return;
    var total = invCount(st, sh.id); if (total <= 0) { st.sheet = null; return; }
    if (a === "selldec") sh.n = Math.max(1, (sh.n || 1) - 1);
    else if (a === "sellinc") sh.n = Math.min(total, (sh.n || 1) + 1);
    else if (a === "sellmax") sh.n = total;
    else if (a === "sellgo") sellItem(st, sh.id, sh.n || 1, now);
    return;
  }
  if (a === "invf") { st.ui.invFilter = parts[1]; st.ui.invPage = 0; return; }
  if (a === "invpg") { st.ui.invPage = Math.max(0, st.ui.invPage + (parts[1] === "next" ? 1 : -1)); return; }
  if (a === "item") {
    var iid = ITEM_IDS[Math.floor(num(parts[1], -1))];
    if (validItem(iid) && invCount(st, iid) > 0) st.sheet = { t: "item", id: iid, n: 1 };
    return;
  }
  if (a === "feed") { feedAnimal(st, Math.floor(num(parts[1], -1)), now); return; }
  if (a === "collect") { collectAnimal(st, Math.floor(num(parts[1], -1)), now); return; }
  if (a === "addanimal") { st.sheet = { t: "animal" }; return; }
  if (a === "buyanimal") { buyAnimal(st, Math.floor(num(parts[1], -1)), now); return; }

  if (a === "csub") { st.ui.craftSub = (parts[1] === "kitchen" || parts[1] === "research") ? parts[1] : "shop"; st.ui.ingPage = 0; st.ui.notePage = 0; return; }
  if (a === "recpg") {
    var sub0 = parts[1] === "kitchen" ? "kitchen" : "shop";
    var total0 = sub0 === "shop" ? SHOP_RECIPES.length : kitchenList(st).length;
    var pages0 = Math.max(1, Math.ceil(total0 / 6));
    st.ui.recPage[sub0] = clamp((st.ui.recPage[sub0] || 0) + (parts[2] === "next" ? 1 : -1), 0, pages0 - 1);
    return;
  }
  if (a === "cooks") {
    var sri = Math.floor(num(parts[1], -1)), sr = SHOP_RECIPES[sri];
    if (sr && st.lv >= sr.lv) startCook(st, "shop", sr, now);
    return;
  }
  if (a === "cookk") {
    var kl = kitchenList(st), kri = Math.floor(num(parts[1], -1)), kr = kl[kri];
    if (kr) startCook(st, "kitchen", kr, now);
    return;
  }
  if (a === "take") { takeSlot(st, parts[1] === "kitchen" ? "kitchen" : "shop", Math.floor(num(parts[2], -1)), now); return; }

  if (a === "picktool") {
    var pt = parts[1];
    if (hasTool(st, pt)) { st.researchTool = pt; st.researchResult = null; st.ui.notePage = 0; }
    return;
  }
  if (a === "buytool") { buyTool(st, parts[1], now); return; }
  if (a === "buyseason") { buySeason(st, SEASON_IDS[Math.floor(num(parts[1], -1))], Math.max(1, Math.floor(num(parts[2], 1))), now); return; }
  if (a === "respick") { resPick(st, ITEM_IDS[Math.floor(num(parts[1], -1))], now); return; }
  if (a === "unsel") { var ui2 = Math.floor(num(parts[1], -1)); if (ui2 >= 0 && ui2 < st.researchSel.length) { st.researchSel.splice(ui2, 1); st.researchResult = null; } return; }
  if (a === "resclear") { st.researchSel = []; st.researchResult = null; return; }
  if (a === "dores") { doResearch(st, now); return; }
  if (a === "ingpg") { st.ui.ingPage = Math.max(0, st.ui.ingPage + (parts[1] === "next" ? 1 : -1)); return; }
  if (a === "notepg") { st.ui.notePage = Math.max(0, st.ui.notePage + (parts[1] === "next" ? 1 : -1)); return; }

  if (a === "orderdeliver") { deliverOrder(st, Math.floor(num(parts[1], -1)), now); return; }
  if (a === "ordergiveup") {
    var gi = Math.floor(num(parts[1], -1));
    if (st.orders[gi]) { st.orders.splice(gi, 1); msg(st, "已放弃订单（不扣钱）", now); }
    return;
  }
  if (a === "orderrefresh") { refreshOrders(st, now); return; }

  if (a === "netup") { upgradeNet(st, now); return; }
  if (a === "castnet") { castNet(st, now); return; }
  if (a === "fishlist") { st.ui.fishView = "list"; return; }
  if (a === "fishpond") { st.ui.fishView = st.pond.active ? "pond" : "list"; return; }
  if (a === "pond") { st.ui.fishView = "detail"; st.ui.fishDetail = clamp(Math.floor(num(parts[1], -1)), 0, PONDS.length - 1); return; }
  if (a === "pondback") { st.ui.fishView = "list"; return; }
  if (a === "contract") { contractPond(st, parts[1], now); return; }
  if (a === "loc") { st.pond.loc = parts[1] === "yunmeng" ? "yunmeng" : "village"; st.ui.fishView = "list"; return; }

  if (a === "cxmain") { st.ui.codexMain = parts[1] === "achv" ? "achv" : "codex"; return; }
  if (a === "cxsub") { st.ui.codexSub = (parts[1] === "animal" || parts[1] === "dish" || parts[1] === "fish") ? parts[1] : "crop"; st.ui.codexPage = 0; return; }
  if (a === "cxpg") {
    var sub2 = st.ui.codexSub, cnt = sub2 === "crop" ? CROPS.length : (sub2 === "animal" ? ANIMAL_NAMES.length : (sub2 === "dish" ? DISHES.length : FISH_ITEMS.length));
    var pages2 = Math.max(1, Math.ceil(cnt / 24));
    st.ui.codexPage = clamp(st.ui.codexPage + (parts[1] === "next" ? 1 : -1), 0, pages2 - 1);
    return;
  }
  if (a === "achpg") {
    var pagesA = Math.max(1, Math.ceil(ACHS.length / 4));
    st.ui.achPage = clamp(st.ui.achPage + (parts[1] === "next" ? 1 : -1), 0, pagesA - 1);
    return;
  }
  if (a === "claimach") { claimAch(st, id.slice(9), now); return; }

  if (a === "buyup") { buyUpgrade(st, Math.floor(num(parts[1], -1)), now); return; }
  if (a === "buyland") { buyLand(st, now); return; }
  msg(st, "这个按钮还没接好", now);
}

/* 每次调用前的准备：读档 → 日刷新 → 离线结算 */
function prepare(input) {
  var now = nowMs(input), dk = dateKey(now), cfg = configOf(input.settings);
  var st = loadState(input.storage, now, dk, cfg);
  PENDING_NOTICE = null;
  if (st.refreshDay !== dk) { st.refreshDay = dk; st.refreshLeft = 3; }
  settlePlots(st, now);
  settleAnimals(st, now);
  st.lastAt = now;
  return { st: st, cfg: cfg, now: now, dk: dk };
}
/* ==================== 画布基础 ==================== */
var N = [];
var P = {
  bg: "#F7F4E9", top: "#E7F0DA", panel: "#FFFFFF", panel2: "#EEF2E4", field: "#F3EFE0",
  line: "#D8DEC6", text: "#2F3E28", muted: "#6E7F63", dim: "#9DA992",
  accent: "#5E9E57", accentDark: "#3C7538", gold: "#C98A22", goldBg: "#FBF1D9", red: "#C9564A", redBg: "#F9E7E2",
  blue: "#3F86C6", blueBg: "#E5F0F9", purple: "#8468C2", soil: "#DFC7A6", soilLine: "#C2A37C", soilDark: "#CDB290",
  ready: "#F8E7B4", readyLine: "#D9A441", white: "#FFFFFF", off: "#E3E8D7", offFg: "#A4AE99"
};
function rect(x, y, w, h, fill, extra) {
  var o = { rect: [x, y, w, h], fill: fill };
  if (extra) for (var k in extra) o[k] = extra[k];
  N.push(o); return o;
}
function text(s, x, y, size, fill, extra) {
  var o = { text: str(s), at: [x, y], size: size, fill: fill };
  if (extra) for (var k in extra) o[k] = extra[k];
  N.push(o); return o;
}
function circle(cx, cy, r, fill, extra) {
  var o = { circle: [cx, cy, r], fill: fill };
  if (extra) for (var k in extra) o[k] = extra[k];
  N.push(o); return o;
}
function hit(x, y, w, h, action, hint) {
  var o = { rect: [x, y, w, h], fill: "#00000000", hit: { action: String(action).toLowerCase() } };
  if (hint) o.hover = { opacity: 1, lift: 1, hint: short(hint, 40) };
  N.push(o); return o;
}
function card(x, y, w, h, fill, extra) {
  var ex = { r: 8, stroke: P.line, width: 1 };
  if (extra) for (var k in extra) ex[k] = extra[k];
  return rect(x, y, w, h, fill || P.panel, ex);
}
function bar(x, y, w, h, pct, fill, bg) {
  rect(x, y, w, h, bg || "#DCE3CF", { r: Math.min(3, h / 2) });
  var v = clamp(pct, 0, 1);
  if (v > 0.005) rect(x, y, Math.max(2, Math.round(w * v)), h, fill || P.accent, { r: Math.min(3, h / 2) });
}
function btn(x, y, w, h, label, action, sub, enabled, color, darkText) {
  var bg = enabled === false ? P.off : (color || P.accent);
  rect(x, y, w, h, bg, { r: 7, stroke: enabled === false ? P.line : bg, width: 1 });
  var fg = enabled === false ? P.offFg : (darkText ? "#243024" : "#FFFFFF");
  text(label, x + w / 2, y + (sub ? 12 : h / 2 + 3.5), sub ? 9.5 : 10, fg, { align: "center", weight: 700, max_width: w - 4 });
  if (sub) text(sub, x + w / 2, y + h - 4, 7.5, fg, { align: "center", opacity: enabled === false ? 0.8 : 0.9, max_width: w - 4 });
  if (enabled !== false) hit(x, y, w, h, action, label);
}
function btnK(x, y, w, h, label, action, enabled, color, sub) {
  /* 视觉置灰但仍可点击（点了会提示差多少金币/材料） */
  var bg = enabled === false ? P.off : (color || P.accent);
  rect(x, y, w, h, bg, { r: 7, stroke: enabled === false ? P.line : bg, width: 1 });
  var fg = enabled === false ? "#77836D" : "#FFFFFF";
  text(label, x + w / 2, y + (sub ? 12 : h / 2 + 3.5), sub ? 9.5 : 10, fg, { align: "center", weight: 700, max_width: w - 4 });
  if (sub) text(sub, x + w / 2, y + h - 4, 7.5, fg, { align: "center", opacity: 0.9, max_width: w - 4 });
  hit(x, y, w, h, action, label);
}
function miniBtn(x, y, w, h, label, action, enabled, bg, fg) {
  var on = enabled !== false;
  rect(x, y, w, h, on ? (bg || P.panel2) : "#F0F2E9", { r: 5, stroke: P.line, width: 1 });
  text(label, x + w / 2, y + h / 2 + 3.2, 8.5, on ? (fg || P.text) : P.dim, { align: "center", weight: on ? 700 : 400, max_width: w - 2 });
  if (on) hit(x, y, w, h, action, label);
}
function subTab(x, y, w, h, label, active, action) {
  rect(x, y, w, h, active ? P.accent : P.panel, { r: 6, stroke: active ? P.accent : P.line, width: 1 });
  text(label, x + w / 2, y + h / 2 + 3.3, 9.5, active ? "#FFFFFF" : P.muted, { align: "center", weight: active ? 700 : 400, max_width: w - 4 });
  hit(x, y, w, h, action, label);
}
function chip(x, y, r, ch, col, fs) {
  circle(x, y, r, col);
  text(ch, x, y + (fs || 11) * 0.36, fs || 11, "#FFFFFF", { align: "center", weight: 700, max_width: r * 1.9 });
}
function softBtn(x, y, w, h, label, action, bg, fg, enabled) {
  var on = enabled !== false;
  rect(x, y, w, h, on ? (bg || P.accent) : P.off, { r: 5, stroke: on ? (bg || P.accent) : P.line, width: 1 });
  text(label, x + w / 2, y + h / 2 + 3.2, 8.5, on ? (fg || "#FFFFFF") : P.offFg, { align: "center", weight: 700, max_width: w - 2 });
  if (on) hit(x, y, w, h, action, label);
}

/* ==================== 页头 / 标签 / 页脚 ==================== */
function drawHeader(st, cfg, now) {
  rect(0, 0, W, 38, P.top, { r: [12, 12, 0, 0] });
  text(cfg.name + " · Lv." + st.lv, 10, 17, 12, P.text, { weight: 700, max_width: 190 });
  text("金 " + commas(st.coins), 377, 17, 12, P.gold, { align: "right", weight: 700 });
  bar(10, 25, 86, 5, st.xp / st.xpMax, P.accent, "#CDDABD");
  text("经验 " + st.xp + "/" + st.xpMax, 102, 31, 8, P.muted);
  var day = Math.floor((now - st.createdAt) / 86400000) + 1;
  text("春 · 第 " + Math.max(1, day) + " 天", 377, 31, 8.5, P.muted, { align: "right" });
}
function drawTabs(st) {
  var claimable = false;
  for (var k = 0; k < ACHS.length; k++) if (st.achDone.indexOf(ACHS[k].id) >= 0 && st.achClaimed.indexOf(ACHS[k].id) < 0) claimable = true;
  for (var i = 0; i < TABS.length; i++) {
    var t = TABS[i], x = 6.6 + i * 53.8, on = st.tab === t.id;
    rect(x, 42, 51, 22, on ? P.accent : P.panel, { r: 6, stroke: on ? P.accent : P.line, width: 1 });
    text(t.n, x + 25.5, 57, 10, on ? "#FFFFFF" : P.muted, { align: "center", weight: on ? 700 : 400 });
    if (t.id === "codex" && claimable) circle(x + 45, 47, 3.2, P.red);
    hit(x, 42, 51, 22, "tab_" + t.id, "查看" + t.n);
  }
}
function hintMsg(st) {
  if (st.tab === "farm") return st.farmSub === "animals" ? HINTS.farm_animals : HINTS.farm_plots;
  if (st.tab === "craft") return HINTS[st.ui.craftSub] || HINTS.shop;
  if (st.tab === "codex") return st.ui.codexMain === "achv" ? HINTS.achv : HINTS.codex;
  return HINTS[st.tab] || "";
}
function drawFooter(st, now) {
  rect(6, 337, 375, 20, P.panel, { r: 6, stroke: P.line, width: 1 });
  circle(14, 347, 2.6, P.accent);
  var m = (st.msg && (now - st.msgAt) < 60000) ? st.msg : hintMsg(st);
  text(short(m, 48), 21, 350.5, 8.5, (st.msg && (now - st.msgAt) < 60000) ? P.text : P.muted, { max_width: 354 });
}

/* ==================== 农场页 ==================== */
function drawFarm(st, now) {
  var planted = 0, owned = 0, ready = 0;
  for (var i = 0; i < st.plots.length; i++) {
    var p = st.plots[i];
    if (p.s !== 3) owned++;
    if (p.s === 1 || p.s === 2) planted++;
    if (p.s === 2) ready++;
  }
  subTab(8, 68, 92, 21, "田块 " + planted + "/" + owned, st.farmSub === "plots", "farmSub_plots");
  subTab(104, 68, 92, 21, "畜舍 " + st.animals.length + "/" + FARM_CAP, st.farmSub === "animals", "farmSub_animals");
  if (st.farmSub === "animals") {
    text("满好感 25% 双倍", 379, 82, 8, P.muted, { align: "right" });
    drawAnimals(st, now);
    return;
  }
  text(ready > 0 ? ("可收获 " + ready + " 块") : "作物离线也在长", 379, 82, 8, ready > 0 ? P.accentDark : P.muted, { align: "right" });
  drawPlots(st, now);
}
function drawPlots(st, now) {
  var fert = !!st.upgrades.fertile;
  for (var i = 0; i < 9; i++) {
    var p = st.plots[i];
    var col = i % 3, row = Math.floor(i / 3);
    var x = 8 + col * 127, y = 95 + row * 79, w = 121, h = 71;
    if (p.s === 3) {
      card(x, y, w, h, "#EFF1E6", { stroke: "#DCE2CD", r: 9 });
      chip(x + 24, y + 26, 12, "锁", "#C3CBB7", 10);
      text("Lv." + p.lv + " 解锁", x + 42, y + 25, 9.5, P.dim, { weight: 700 });
      text("升级页可提前开垦", x + 42, y + 39, 7.5, P.dim, { max_width: 76 });
      hit(x, y, w, h, "plot_" + i, "Lv." + p.lv + " 解锁，可在升级页开垦");
      continue;
    }
    if (p.s === 0) {
      card(x, y, w, h, "#F2E8D5", { stroke: P.soilLine, r: 9 });
      chip(x + 24, y + 26, 12, "＋", "#D8BD9C", 12);
      text("空地", x + 42, y + 25, 10, "#7A5A3A", { weight: 700 });
      text("点击播种", x + 42, y + 39, 8, "#9A7A56");
      if (fert) rect(x + w - 22, y + 6, 16, 15, P.gold, { r: 4 }), text("肥", x + w - 14, y + 17, 8.5, "#FFFFFF", { align: "center", weight: 700 });
      hit(x, y, w, h, "plot_" + i, "空地：点击选择种子播种");
      continue;
    }
    var it = ITEMS[p.id];
    if (p.s === 1) {
      var left = plotLeftSec(p, now);
      var pct = 1 - left / p.dur;
      card(x, y, w, h, fert ? "#E3C99F" : P.soil, { stroke: fert ? P.readyLine : P.soilLine, r: 9, width: fert ? 1.5 : 1 });
      chip(x + 24, y + 26, 13, it.ic, it.c, it.ic.length > 1 ? 9.5 : 12);
      text(p.id, x + 43, y + 24, 9.5, "#47331F", { weight: 700, max_width: 70 });
      text("剩 " + fmtDurShort(left), x + 43, y + 37, 8, "#7A5F44");
      bar(x + 12, y + 50, w - 24, 6, pct, P.accent, "#C4A883");
      if (fert) rect(x + w - 22, y + 6, 16, 15, P.gold, { r: 4 }), text("肥", x + w - 14, y + 17, 8.5, "#FFFFFF", { align: "center", weight: 700 });
      hit(x, y, w, h, "plot_" + i, p.id + " 生长中：" + fmtDurShort(left) + " 后成熟");
      continue;
    }
    /* ready */
    card(x, y, w, h, P.ready, { stroke: P.readyLine, r: 9, width: 1.6 });
    chip(x + 24, y + 26, 13, it.ic, it.c, it.ic.length > 1 ? 9.5 : 12);
    text(p.id, x + 43, y + 24, 9.5, "#5A3E16", { weight: 700, max_width: 56 });
    text("可收获 · 点击收", x + 43, y + 37, 8, P.accentDark);
    bar(x + 12, y + 50, w - 24, 6, 1, P.readyLine, "#E4CF96");
    circle(x + w - 15, y + 15, 8.5, P.accent);
    text("收", x + w - 15, y + 18, 8.5, "#FFFFFF", { align: "center", weight: 700 });
    hit(x, y, w, h, "plot_" + i, "收获 " + p.id + "（进库存）");
  }
}
function drawAnimals(st, now) {
  var feedNum = invCount(st, "饲料") + invCount(st, "精饲料");
  var hasFine = invCount(st, "精饲料") > 0;
  text("畜栏 " + st.animals.length + "/" + FARM_CAP + " · 产物自动累积最多 3 个", 12, 106, 8.5, P.muted);
  miniBtn(311, 93, 68, 19, "＋ 添动物", "addAnimal", st.animals.length < FARM_CAP, P.accent, "#FFFFFF");
  if (!st.animals.length) {
    text("畜栏空空的，点右上角添一只动物吧", 193, 200, 10, P.muted, { align: "center" });
    return;
  }
  for (var i = 0; i < st.animals.length && i < FARM_CAP; i++) {
    var a = st.animals[i], def = ANIMAL_MAP[a.k];
    var col = i % 2, row = Math.floor(i / 2);
    var x = 8 + col * 188, y = 116 + row * 53, w = 183, h = 50;
    card(x, y, w, h, P.panel, { r: 8 });
    chip(x + 22, y + 25, 14, def.ic, def.c, 12);
    text(def.name, x + 42, y + 16, 10, P.text, { weight: 700 });
    for (var k = 0; k < 5; k++) circle(x + 80 + k * 7, y + 10, 2.6, k < a.h ? (a.h >= 5 ? P.red : P.gold) : "#D8DECE");
    text("产 " + def.prod + " ×" + a.acc + "/" + ANIMAL_CAP, x + 42, y + 29, 7.5, P.muted, { max_width: 76 });
    var eff = animEffMs(st, a.k);
    var pct = a.h > 0 ? Math.min(1, (now - a.last) / eff) : 0;
    bar(x + 42, y + 35, 62, 5, pct, P.accent, "#DCE3CF");
    text(def.real + "/个", x + 42, y + 48, 7, P.dim, { max_width: 60 });
    var canFeed = feedNum > 0 && a.h < 5;
    softBtn(x + w - 64, y + 5, 58, 18, (hasFine ? "喂精料" : "投喂") + (feedNum > 0 ? "(" + feedNum + ")" : ""), "feed_" + i, canFeed ? "#E7F1DF" : P.off, canFeed ? P.accentDark : P.offFg, canFeed);
    var canCol = a.acc > 0;
    softBtn(x + w - 64, y + 26, 58, 18, "收取", "collect_" + i, canCol ? P.accent : P.off, "#FFFFFF", canCol);
  }
}

/* ==================== 弹层 ==================== */
function drawSheet(st, cfg, now) {
  var sh = st.sheet; if (!sh) return;
  rect(0, 0, W, H, "#1C2A18", { opacity: 0.45, hit: { action: "sheetClose" } });
  if (sh.t === "seed") drawSeedSheet(st, now);
  else if (sh.t === "item") drawItemSheet(st, now);
  else if (sh.t === "animal") drawAnimalSheet(st, now);
}
function sheetCloseBtn(x, y) { miniBtn(x, y, 28, 20, "×", "sheetClose", true); }

function drawSeedSheet(st, now) {
  var pIdx = st.sheet.i;
  rect(14, 18, 359, 314, P.bg, { r: 12, stroke: P.line, width: 1.5 });
  text("选择种子 · 春季", 28, 42, 11.5, P.text, { weight: 700 });
  text("金币 " + commas(st.coins), 332, 42, 9, P.gold, { align: "right", weight: 700 });
  sheetCloseBtn(341, 24);
  for (var si = 0; si < SEEDS.length; si++) {
    var s = SEEDS[si], it = ITEMS[s.id];
    var y = 52 + si * 36, x = 22, w = 343, h = 33;
    var locked = st.lv < s.lv;
    card(x, y, w, h, P.panel, { r: 7 });
    chip(x + 19, y + 16, 12, it.ic, locked ? "#C3CBB7" : it.c, 11);
    text(s.id, x + 38, y + 14, 9.5, locked ? P.dim : P.text, { weight: 700 });
    text(s.tag, x + 38 + textW(s.id, 9.5) + 5, y + 14, 7.5, s.tag === "稀有" ? P.gold : P.muted);
    var eff = Math.max(30, Math.round(s.dur * growMult(st)));
    text(s.real + "熟 · 种子 " + s.cost + " 金 · 收成卖 " + it.p + " 金起", x + 38, y + 26, 7.5, P.muted, { max_width: 232 });
    if (locked) {
      text("Lv." + s.lv + " 解锁", x + w - 10, y + 20, 8.5, P.dim, { align: "right" });
    } else {
      var ok = st.coins >= s.cost;
      btnK(x + w - 56, y + 5, 48, 22, "播种", "seed_" + si, ok, P.accent);
    }
  }
  text("成熟时间 " + fmtDurShort(Math.max(30, Math.round(SEEDS[0].dur * growMult(st)))) + "～" + fmtDurShort(Math.max(30, Math.round(SEEDS[SEEDS.length - 1].dur * growMult(st)))) + " · 离线也在长", 193, 324, 7.5, P.dim, { align: "center" });
}

function drawItemSheet(st, now) {
  var sh = st.sheet, id = sh.id, it = ITEMS[id], e = st.inv[id] || [0, 0, 0];
  var total = invCount(st, id);
  if (total <= 0) { st.sheet = null; return; }
  var n = clamp(sh.n || 1, 1, total);
  sh.n = n;
  var x = 20, y = 74, w = 347, h = 212;
  rect(x, y, w, h, P.bg, { r: 12, stroke: P.line, width: 1.5 });
  chip(x + 28, y + 26, 13, it.ic, it.c, it.ic.length > 1 ? 9.5 : 11.5);
  text(id, x + 48, y + 24, 11.5, P.text, { weight: 700 });
  text("库存 ×" + total, x + 48, y + 37, 8, P.muted);
  sheetCloseBtn(x + w - 36, y + 8);
  var isDish = it.t === "dish";
  for (var q = 2; q >= 0; q--) {
    var ry = y + 46 + (2 - q) * 21;
    circle(x + 22, ry + 5, 4.5, QCOL[q]);
    text(isDish ? QSTAR[q] : QN[q], x + 32, ry + 9, 9.5, P.text, { weight: 700 });
    text("×" + e[q], x + 92, ry + 9, 9.5, P.text);
    text("单价 " + sellPrice(st, id, q) + " 金", x + w - 18, ry + 9, 9, P.gold, { align: "right" });
    rect(x + 14, ry + 14, w - 28, 1, "#E7EADB");
  }
  /* 数量步进 */
  var sy = y + 114;
  softBtn(x + 16, sy, 36, 28, "−", "sellDec", P.panel2, P.text, n > 1);
  text(n + " 个", x + 82, sy + 19, 13, P.text, { align: "center", weight: 700 });
  softBtn(x + 112, sy, 36, 28, "＋", "sellInc", P.panel2, P.text, n < total);
  softBtn(x + 156, sy, 64, 28, "最大 " + total, "sellMax", P.panel2, P.muted, n < total);
  text("低品质优先扣", x + 16, sy + 42, 7.5, P.dim);
  text("预计收入", x + w - 108, sy + 42, 8.5, P.muted);
  text(previewIncome(st, id, n) + " 金", x + w - 16, sy + 45, 14, P.gold, { align: "right", weight: 700 });
  softBtn(x + 16, y + h - 40, 150, 30, "出售 " + n + " 个", "sellGo", P.accent, "#FFFFFF", true);
  softBtn(x + 174, y + h - 40, 70, 30, "关闭", "sheetClose", P.panel2, P.muted, true);
  text("优质×1.5 稀有×2.5" + (st.upgrades.sell ? " +" + st.upgrades.sell * 5 + "%" : ""), x + w - 12, y + h - 14, 7.5, P.dim, { align: "right" });
}
function drawAnimalSheet(st, now) {
  rect(14, 24, 359, 320, P.bg, { r: 12, stroke: P.line, width: 1.5 });
  text("添一只动物（畜栏 " + st.animals.length + "/" + FARM_CAP + "）", 28, 46, 11, P.text, { weight: 700 });
  sheetCloseBtn(341, 30);
  for (var i = 0; i < ANIMALS.length; i++) {
    var c = ANIMALS[i], y = 58 + i * 33, x = 22, w = 343, h = 30;
    var locked = st.lv < c.lv, full = st.animals.length >= FARM_CAP;
    card(x, y, w, h, P.panel, { r: 7 });
    chip(x + 18, y + 15, 11, c.ic, locked ? "#C3CBB7" : c.c, 10);
    text(c.name, x + 36, y + 13, 9.5, locked ? P.dim : P.text, { weight: 700 });
    text("产 " + c.prod, x + 36 + textW(c.name, 9.5) + 6, y + 13, 7.5, P.muted);
    text(c.real + "/个 · " + c.price + " 金", x + 36, y + 25, 7.5, P.muted);
    if (locked) text("Lv." + c.lv + " 解锁", x + w - 10, y + 19, 8.5, P.dim, { align: "right" });
    else btnK(x + w - 54, y + 4, 46, 22, full ? "栏满" : "购买", "buyAnimal_" + i, !full && st.coins >= c.price, P.accent);
  }
  text("产物离线自动累积（最多 3 个）；满 5♥ 收取 25% 双倍", 193, 336, 7.5, P.dim, { align: "center" });
}

/* ==================== 订单页 ==================== */
function drawOrders(st, now) {
  text("订单 " + st.orders.length + " 个 · 时限 1–2 天", 12, 82, 10, P.text, { weight: 700 });
  softBtn(305, 68, 74, 21, "刷新 " + st.refreshLeft + "/3", "orderRefresh", P.panel2, st.refreshLeft > 0 ? P.text : P.dim, st.refreshLeft > 0);
  if (!st.orders.length) {
    card(8, 96, 371, 60, P.panel, { r: 9 });
    text("暂时没有订单，点右上角刷新", 193, 130, 10, P.muted, { align: "center" });
    return;
  }
  for (var i = 0; i < st.orders.length; i++) {
    var o = st.orders[i], pool = ORDER_POOL[o.p];
    var x = 8, y = 96 + i * 79, w = 371, h = 74;
    var expired = o.exp > 0 && now > o.exp;
    var can = orderCan(st, o);
    card(x, y, w, h, P.panel, { r: 9, stroke: can ? "#B9D3A9" : P.line, width: 1 });
    var tagBg = pool.cls === 1 ? "#E4F1DD" : (pool.cls === 2 ? P.blueBg : P.goldBg);
    var tagFg = pool.cls === 1 ? P.accentDark : (pool.cls === 2 ? P.blue : "#9A6A19");
    rect(x + 10, y + 8, 66, 17, tagBg, { r: 5 });
    text(pool.type, x + 43, y + 20, 8.5, tagFg, { align: "center", weight: 700 });
    var tTxt = expired ? "已过时限 · 仍可交付" : "剩 " + fmtDurShort((o.exp - now) / 1000);
    text(tTxt, x + w - 10, y + 20, 8, expired ? P.red : P.muted, { align: "right" });
    /* 需求 */
    var nn = pool.needs.length, per = (w - 20 - (nn - 1) * 5) / nn;
    for (var j = 0; j < nn; j++) {
      var nd = pool.needs[j], have = countForOrder(st, nd[0], nd[2]), ok = have >= nd[1];
      var nx = x + 10 + j * (per + 5);
      rect(nx, y + 31, per, 21, ok ? "#E8F3E1" : "#F8E8E3", { r: 5 });
      var label = nd[0] + (nd[2] ? " " + QSTAR[nd[2] - 1] : "") + " " + Math.min(have, 99) + "/" + nd[1];
      text(label, nx + per / 2, y + 45, 8.5, ok ? P.accentDark : P.red, { align: "center", weight: 700, max_width: per - 4 });
    }
    text("奖 " + pool.reward.coins + " 金 · " + pool.reward.xp + " 经验", x + 10, y + 66, 8.5, P.gold, { weight: 700 });
    softBtn(x + w - 56, y + 49, 48, 21, "交付", "orderDeliver_" + i, P.accent, "#FFFFFF", can);
    softBtn(x + w - 104, y + 49, 44, 21, "放弃", "orderGiveup_" + i, P.panel2, P.muted, true);
  }
}

/* ==================== 库存页 ==================== */
function drawInv(st, now) {
  var f = st.ui.invFilter, i;
  for (i = 0; i < FILTERS.length; i++) {
    var on = f === FILTERS[i][0];
    rect(8 + i * 53, 68, 50, 21, on ? P.accent : P.panel, { r: 6, stroke: on ? P.accent : P.line, width: 1 });
    text(FILTERS[i][1], 8 + i * 53 + 25, 82.5, 8.5, on ? "#FFFFFF" : P.muted, { align: "center", weight: on ? 700 : 400 });
    hit(8 + i * 53, 68, 50, 21, "invf_" + FILTERS[i][0], "筛选：" + FILTERS[i][1]);
  }
  var ids = [];
  for (var k in ITEMS) {
    if (invCount(st, k) <= 0) continue;
    if (f !== "all" && ITEMS[k].t !== f) continue;
    ids.push(k);
  }
  /* 菜品/渔获等按价值从高到低排，方便看 */
  ids.sort(function (a, b) { return ITEMS[b].p - ITEMS[a].p; });
  if (!ids.length) {
    card(8, 96, 371, 70, P.panel, { r: 9 });
    text("这一类还没有东西", 193, 128, 10, P.muted, { align: "center" });
    text("去农场种地、厨房做菜或鱼塘撒网吧", 193, 147, 8.5, P.dim, { align: "center" });
    return;
  }
  var pages = Math.max(1, Math.ceil(ids.length / 12));
  if (st.ui.invPage >= pages) st.ui.invPage = pages - 1;
  if (st.ui.invPage < 0) st.ui.invPage = 0;
  var start = st.ui.invPage * 12;
  for (i = 0; i < 12; i++) {
    var idx = start + i; if (idx >= ids.length) break;
    var id = ids[idx], it = ITEMS[id];
    var col = i % 4, row = Math.floor(i / 4);
    var x = 8 + col * 93, y = 95 + row * 70, w = 88, h = 66;
    card(x, y, w, h, P.panel, { r: 9 });
    chip(x + 22, y + 23, 15, it.ic, it.c, it.ic.length > 1 ? 9.5 : 12);
    var bq = invBestQ(st, id);
    circle(x + 33, y + 12, 4.5, QCOL[bq]);
    circle(x + 33, y + 12, 4.5, "#FFFFFF00", { stroke: "#FFFFFF", width: 1.2 });
    text("×" + invCount(st, id), x + w - 8, y + 26, 8.5, P.muted, { align: "right", weight: 700 });
    text(id, x + w / 2, y + 48, 9.5, P.text, { align: "center", weight: 700, max_width: w - 6 });
    text((ITEMS[id].t === "dish" ? "起卖 " : "卖 ") + sellPrice(st, id, 0) + " 金", x + w / 2, y + 60, 7.5, P.muted, { align: "center" });
    hit(x, y, w, h, "item_" + itemIdx(id), id + "：查看品质与自由售卖");
  }
  if (pages > 1) {
    miniBtn(8, 309, 54, 19, "‹ 上页", "invpg_prev", st.ui.invPage > 0);
    text("第 " + (st.ui.invPage + 1) + "/" + pages + " 页 · 共 " + ids.length + " 种", 193, 322, 8.5, P.muted, { align: "center" });
    miniBtn(325, 309, 54, 19, "下页 ›", "invpg_next", st.ui.invPage < pages - 1);
  } else {
    text("共 " + ids.length + " 种物品 · 点任意格子可自由选数量出售", 193, 322, 8.5, P.muted, { align: "center" });
  }
}
/* ==================== 工坊 · 厨房 · 研究页 ==================== */
function drawCraft(st, now) {
  var sub = st.ui.craftSub;
  subTab(8, 68, 119, 21, "工坊·初加工", sub === "shop", "csub_shop");
  subTab(131, 68, 119, 21, "厨房·做菜", sub === "kitchen", "csub_kitchen");
  subTab(254, 68, 119, 21, "研究台", sub === "research", "csub_research");
  if (sub === "research") { drawResearch(st, now); return; }
  drawQueue(st, sub, now);
  var q = st.queues[sub], ri, i;
  var list, page, pages;
  if (sub === "shop") {
    text("初加工菜谱", 12, 146, 9.5, P.text, { weight: 700 });
    text("原料品质越高 → 成品品质越高", 379, 146, 7.5, P.muted, { align: "right" });
    list = SHOP_RECIPES; page = 0; pages = 1;
  } else {
    var kl = kitchenList(st);
    if (!kl.length) {
      card(8, 150, 371, 132, P.panel, { r: 9 });
      text("厨房还没有任何菜谱（0/30）", 193, 178, 11, P.text, { align: "center", weight: 700 });
      text("菜谱初始为 0，全部要自己在研究台试出来：", 193, 200, 8.5, P.muted, { align: "center" });
      text("选对厨具（初始只有免费的篝火）+ 搭配材料和调料", 193, 215, 8.5, P.muted, { align: "center", max_width: 350 });
      text("做对的菜会解锁配方并加入这里，可以批量做", 193, 230, 8.5, P.muted, { align: "center" });
      btn(126, 244, 134, 28, "去研究台试菜", "csub_research", "", true, P.accent, false);
      return;
    }
    pages = Math.max(1, Math.ceil(kl.length / 6));
    if (st.ui.recPage.kitchen >= pages) st.ui.recPage.kitchen = pages - 1;
    if (st.ui.recPage.kitchen < 0) st.ui.recPage.kitchen = 0;
    page = st.ui.recPage.kitchen; list = kl;
    text("已解锁菜谱 " + kl.length + "/30", 12, 146, 9.5, P.text, { weight: 700 });
    text("星级随机 · 材料好概率高", 379, 146, 7.5, P.muted, { align: "right" });
  }
  var perPage = 6, start = page * perPage;
  for (i = 0; i < perPage; i++) {
    ri = start + i;
    if (ri >= list.length) break;
    var r = list[ri], y = 150 + i * 27, x = 8, w = 371, h = 25;
    if (st.lv < r.lv) {
      card(x, y, w, h, P.panel2, { r: 6 });
      chip(x + 17, y + 12.5, 9.5, "?", "#C3CBB7", 9);
      text("？？？", x + 32, y + 16, 9, P.dim, { weight: 700 });
      text("Lv." + r.lv + " 解锁", x + w - 10, y + 16, 8, P.dim, { align: "right" });
      continue;
    }
    var okIngs = hasIngs(st, r.ins), hasSlot = false;
    for (i = 0; i < q.length; i++) if (!q[i]) { hasSlot = true; break; }
    i = ri - start;
    var can = okIngs && hasSlot;
    card(x, y, w, h, P.panel, { r: 6, stroke: can ? "#C5D9B8" : P.line });
    chip(x + 17, y + 12.5, 9.5, ITEMS[r.name].ic, ITEMS[r.name].c, ITEMS[r.name].ic.length > 1 ? 7.5 : 9);
    text(r.name, x + 32, y + 11.5, 9.5, P.text, { weight: 700 });
    text(sub === "kitchen" ? (r.price + "金起") : (r.price + "金"), x + w - 54, y + 11.5, 8.5, P.gold, { align: "right", weight: 700 });
    var line2 = insTextShort(r.ins) + " · " + r.real + (sub === "kitchen" ? " · " + TOOL_MAP[r.tool].name : "") + (r.lv > 1 ? " · Lv." + r.lv : "");
    text(line2, x + 32, y + 21.5, 7.5, okIngs ? P.muted : P.red, { max_width: 238 });
    btnK(x + w - 50, y + 3, 44, 19, hasSlot ? "制作" : "满", (sub === "shop" ? "cookS_" : "cookK_") + ri, can, P.accent);
  }
  if (sub === "kitchen") {
    if (pages > 1) {
      miniBtn(8, 312, 54, 19, "‹ 上页", "recpg_kitchen_prev", page > 0);
      text("第 " + (page + 1) + "/" + pages + " 页 · 配方按解锁顺序", 193, 325, 8.5, P.muted, { align: "center" });
      miniBtn(325, 312, 54, 19, "下页 ›", "recpg_kitchen_next", page < pages - 1);
    } else {
      text("每次做菜星级随机：★ ×1 · ★★ ×1.5 · ★★★ ×2.5", 193, 324, 8, P.muted, { align: "center" });
    }
  } else {
    text("共 6 种初加工 · 离线继续计时", 193, 324, 8, P.muted, { align: "center" });
  }
}

function drawQueue(st, sub, now) {
  var q = st.queues[sub], n = q.length;
  var w = (371 - (n - 1) * 5) / n, h = 40, y = 93;
  for (var i = 0; i < n; i++) {
    var x = 8 + i * (w + 5), slot = q[i];
    if (!slot) {
      rect(x, y, w, h, P.panel2, { r: 7, stroke: P.line, width: 1 });
      text("空闲", x + w / 2, y + 17, 8.5, P.muted, { align: "center" });
      text("选菜谱开始", x + w / 2, y + 29, 7, P.dim, { align: "center" });
    } else if (slotDone(slot, now)) {
      var rec = recipeOut(sub, slot.n);
      var isDish = rec && ITEMS[rec.out[0]].t === "dish";
      rect(x, y, w, h, "#E5F3DE", { r: 7, stroke: P.accent, width: 1.3 });
      text(short(slot.n, 7), x + 6, y + 13, 8.5, P.accentDark, { weight: 700, max_width: w - 24 });
      if (isDish) text(QSTAR[slot.q], x + 6, y + 25, 8, P.gold, { weight: 700 });
      text("点击收取", x + 6, y + 36, 7.5, P.accentDark);
      circle(x + w - 13, y + 20, 8, P.accent);
      text("收", x + w - 13, y + 23, 8, "#FFFFFF", { align: "center", weight: 700 });
      hit(x, y, w, h, "take_" + sub + "_" + i, "收取 " + slot.n);
    } else {
      var pct = 1 - slotLeft(slot, now) / slot.dur;
      rect(x, y, w, h, P.panel, { r: 7, stroke: P.line, width: 1 });
      text(short(slot.n, 7), x + 6, y + 13, 8.5, P.text, { weight: 700, max_width: w - 10 });
      bar(x + 6, y + 19, w - 12, 5, pct, P.accent, "#DCE3CF");
      text("剩 " + fmtDurShort(slotLeft(slot, now)), x + 6, y + 34, 7.5, P.muted);
    }
  }
}

function drawResearch(st, now) {
  var cur = getTool(st.researchTool), i, k;
  /* 厨具架 */
  for (i = 0; i < TOOLS.length; i++) {
    var t = TOOLS[i], x = 8 + i * 75, y = 92, w = 71, h = 40;
    if (hasTool(st, t.id)) {
      var on = st.researchTool === t.id;
      rect(x, y, w, h, on ? "#E7F2DF" : P.panel, { r: 8, stroke: on ? P.accent : P.line, width: on ? 1.6 : 1 });
      chip(x + 15, y + 15, 10, t.ic, t.c, 9.5);
      text(t.name, x + 28, y + 18, 8.5, on ? P.accentDark : P.text, { weight: 700, max_width: 40 });
      text(on ? "使用中" : "点我选用", x + w / 2, y + 34, 7.5, on ? P.accentDark : P.muted, { align: "center" });
      hit(x, y, w, h, "pickTool_" + t.id, "选用厨具：" + t.name);
    } else {
      rect(x, y, w, h, P.panel2, { r: 8, stroke: P.line, width: 1 });
      chip(x + 15, y + 15, 10, t.ic, "#B9C2AE", 9.5);
      text(t.name, x + 28, y + 18, 8.5, P.muted, { weight: 700, max_width: 40 });
      rect(x + 5, y + 24, w - 10, 13, st.coins >= t.price ? "#F5E5BE" : "#E6E9DC", { r: 4 });
      text(t.price + " 金 · 买", x + w / 2, y + 34, 7.5, st.coins >= t.price ? "#8A6317" : P.dim, { align: "center", weight: 700 });
      hit(x, y, w, h, "buyTool_" + t.id, "购买 " + t.name + "（" + t.price + " 金）");
    }
  }
  text(cur.ic + " 当前：" + cur.name + " · " + cur.desc, 10, 145, 7.5, P.muted, { max_width: 370 });
  /* 调料铺 */
  for (i = 0; i < SEASON_IDS.length; i++) {
    var sid = SEASON_IDS[i], sx = 8 + i * 124.5, sy = 149;
    rect(sx, sy, 122, 25, P.panel2, { r: 6, stroke: P.line, width: 1 });
    text(sid + " " + ITEMS[sid].p + "金 ×" + invCount(st, sid), sx + 6, sy + 16, 7.5, P.text, { weight: 700, max_width: 62 });
    softBtn(sx + 64, sy + 3, 26, 19, "＋1", "buySeason_" + SEASON_IDS.indexOf(sid) + "_1", P.panel, P.accentDark, true);
    softBtn(sx + 92, sy + 3, 27, 19, "＋5", "buySeason_" + SEASON_IDS.indexOf(sid) + "_5", P.accent, "#FFFFFF", true);
  }
  /* 已选材料 4 格 + 清空 + 试做 */
  var sel = st.researchSel;
  for (i = 0; i < 4; i++) {
    var sx2 = 8 + i * 57, sy2 = 177;
    if (sel[i]) {
      rect(sx2, sy2, 54, 34, P.panel, { r: 7, stroke: P.accent, width: 1.3 });
      chip(sx2 + 27, sy2 + 12, 8.5, ITEMS[sel[i]].ic, ITEMS[sel[i]].c, ITEMS[sel[i]].ic.length > 1 ? 7 : 8);
      text(short(sel[i], 4), sx2 + 27, sy2 + 30, 7.5, P.text, { align: "center", weight: 700, max_width: 52 });
      hit(sx2, sy2, 54, 34, "unsel_" + i, "取消 " + sel[i]);
    } else {
      rect(sx2, sy2, 54, 34, P.panel2, { r: 7, stroke: P.line, width: 1 });
      text("＋", sx2 + 27, sy2 + 22, 12, P.dim, { align: "center" });
    }
  }
  softBtn(238, 177, 38, 34, "清空", "resClear", P.panel2, P.muted, sel.length > 0);
  btn(279, 177, 100, 34, "试做", "doRes", sel.length + "/4 份", true, P.accent, false);

  /* 材料列表（12/页） */
  var ingIds = [];
  for (k in ITEMS) {
    if (ALL_ING.indexOf(k) < 0 || invCount(st, k) <= 0) continue;
    ingIds.push(k);
  }
  ingIds.sort(function (a, b) {
    var sa = ITEMS[a].t === "season" ? 1 : 0, sb = ITEMS[b].t === "season" ? 1 : 0;
    if (sa !== sb) return sa - sb;
    return ITEMS[b].p - ITEMS[a].p;
  });
  var pages = Math.max(1, Math.ceil(ingIds.length / 12));
  if (st.ui.ingPage >= pages) st.ui.ingPage = pages - 1;
  if (st.ui.ingPage < 0) st.ui.ingPage = 0;
  text("选材料 + 调料（最多 4 份，点材料加入 · 点上面格子取消）", 10, 222, 7.5, P.muted, { max_width: 320 });
  if (pages > 1) {
    softBtn(363, 211, 17, 14, "›", "ingpg_next", P.panel2, P.text, st.ui.ingPage < pages - 1);
    softBtn(344, 211, 17, 14, "‹", "ingpg_prev", P.panel2, P.text, st.ui.ingPage > 0);
    text((st.ui.ingPage + 1) + "/" + pages, 340, 222, 7.5, P.muted, { align: "right" });
  }
  var start = st.ui.ingPage * 12;
  if (!ingIds.length) {
    card(8, 226, 371, 64, P.panel2, { r: 8 });
    text("库存里没有可用的材料，先去种地/养殖/买调料吧", 193, 262, 8.5, P.muted, { align: "center" });
  }
  for (i = 0; i < 12; i++) {
    var idx = start + i; if (idx >= ingIds.length) break;
    var id = ingIds[idx], it = ITEMS[id];
    var used = 0; for (k = 0; k < sel.length; k++) if (sel[k] === id) used++;
    var left = invCount(st, id) - used;
    var col = i % 6, row = Math.floor(i / 6);
    var cx = 8 + col * 61.5, cy = 226 + row * 34, cw = 59, ch = 31;
    rect(cx, cy, cw, ch, it.t === "season" ? "#F4ECD8" : P.panel2, { r: 6, stroke: selectedStroke(sel, id), width: 1, opacity: left <= 0 ? 0.45 : 1 });
    chip(cx + 12, cy + 11, 8.5, it.ic, it.c, it.ic.length > 1 ? 7 : 8.5);
    text("×" + left, cx + cw - 4, cy + 14, 7.5, P.muted, { align: "right" });
    text(id, cx + cw / 2, cy + 26.5, 7.5, P.text, { align: "center", weight: 700, max_width: cw - 4 });
    hit(cx, cy, cw, ch, "resPick_" + itemIdx(id), "加入 " + id + "（剩 " + left + "）");
  }

  /* 底部：试做结果 / 当前厨具的研究笔记 */
  var bx = 8, by = 295, bw = 371, bh = 37;
  if (st.researchResult) {
    var rr = st.researchResult;
    if (rr.t === 1) {
      rect(bx, by, bw, bh, "#E7F3E0", { r: 8, stroke: "#A9CFA0", width: 1 });
      text((rr.again ? "又做好一份：" : "解锁新菜谱：") + rr.name + " " + QSTAR[rr.q] + " · 卖 " + sellPrice(st, rr.name, rr.q) + " 金", bx + 10, by + 15, 9, P.accentDark, { weight: 700, max_width: bw - 20 });
      text(rr.again ? "已放入库存 · 配方已记录，去厨房可以批量做" : "已放入库存并加入厨房 · 去厨房可以批量做", bx + 10, by + 29, 7.5, P.muted);
    } else {
      rect(bx, by, bw, bh, "#EFE8F2", { r: 8, stroke: "#C6B2D2", width: 1 });
      text("黑暗料理 " + QSTAR[rr.q] + " · 卖 " + rr.price + " 金（都叫黑暗料理）", bx + 10, by + 15, 9, "#5B3F6B", { weight: 700 });
      text(rr.hint ? ("提示：有点像「" + rr.hint + "」，还差一点") : "食材不搭或厨具用错 · 随机星级但永远比正常菜便宜", bx + 10, by + 29, 7.5, P.muted);
    }
  } else {
    var notes = [];
    for (i = 0; i < KITCHEN_RECIPES.length; i++) if (KITCHEN_RECIPES[i].tool === cur.id) notes.push(KITCHEN_RECIPES[i]);
    var np = Math.max(1, Math.ceil(notes.length / 2));
    if (st.ui.notePage >= np) st.ui.notePage = np - 1;
    if (st.ui.notePage < 0) st.ui.notePage = 0;
    rect(bx, by, bw, bh, P.panel2, { r: 8, stroke: P.line, width: 1 });
    for (i = 0; i < 2; i++) {
      var ni = st.ui.notePage * 2 + i; if (ni >= notes.length) break;
      var nr = notes[ni], got = st.researched.indexOf(nr.id) >= 0;
      var nt = got ? ("[" + nr.name + "] " + insTextShort(nr.ins) + " · 卖 " + nr.price + " 金起") : ("线索：" + nr.clue);
      text(short(nt, 44), bx + 9, by + 14 + i * 14, 7.5, got ? P.accentDark : P.text, { max_width: bw - 58 });
    }
    text((st.ui.notePage + 1) + "/" + np, bx + bw - 42, by + 14, 7.5, P.muted, { align: "right" });
    softBtn(bx + bw - 38, by + 4, 17, 15, "‹", "notepg_prev", P.panel, P.text, st.ui.notePage > 0);
    softBtn(bx + bw - 19, by + 4, 17, 15, "›", "notepg_next", P.panel, P.text, st.ui.notePage < np - 1);
    text(cur.name + " 笔记 " + notes.length + " 道", bx + bw - 44, by + 29, 7, P.dim, { align: "right" });
  }
}
function selectedStroke(sel, id) {
  for (var i = 0; i < sel.length; i++) if (sel[i] === id) return P.accent;
  return P.line;
}

/* ==================== 鱼塘页 ==================== */
function drawFish(st, now) {
  var f = st.pond;
  if (st.ui.fishView === "detail" && st.ui.fishDetail >= 0) { drawPondDetail(st, now); return; }
  if (st.ui.fishView === "pond" && f.active) { drawPond(st, now); return; }
  st.ui.fishView = "list";
  drawPondList(st, now);
}
function drawPondList(st, now) {
  var f = st.pond, i;
  text("挑鱼塘 · 承包价一次付清", 12, 82, 10, P.text, { weight: 700 });
  text("金 " + commas(st.coins), 379, 82, 10, P.gold, { align: "right", weight: 700 });
  for (i = 0; i < LOCATIONS.length; i++) {
    var l = LOCATIONS[i], lx = i === 0 ? 8 : 193, lw = i === 0 ? 182 : 186, on = f.loc === l.id;
    rect(lx, 88, lw, 21, on ? P.blue : P.panel, { r: 6, stroke: on ? P.blue : P.line, width: 1 });
    text(l.name, lx + lw / 2, 102.5, 9.5, on ? "#FFFFFF" : P.muted, { align: "center", weight: on ? 700 : 400 });
    hit(lx, 88, lw, 21, "loc_" + l.id, "查看 " + l.name + " 的鱼塘");
  }
  for (i = 0; i < PONDS.length; i++) {
    var p = PONDS[i]; if (p.loc !== f.loc) continue;
    var idx = i, y = 112 + (Math.floor(i % 5)) * 44, x = 8, w = 371, h = 40;
    var owned = f.owned.indexOf(p.id) >= 0, active = f.active === p.id;
    card(x, y, w, h, active ? "#F1F8EC" : P.panel, { r: 8, stroke: active ? P.accent : (owned ? "#B9D3A9" : P.line), width: active ? 1.4 : 1 });
    chip(x + 18, y + 20, 11, "塘", active ? P.accent : (owned ? "#6A9E63" : P.blue), 9.5);
    text(p.name, x + 35, y + 16, 9.5, P.text, { weight: 700, max_width: 210 });
    if (active) text("当前", x + w - 96, y + 16, 7.5, P.accentDark, { align: "right", weight: 700 });
    else if (owned) text("已包", x + w - 96, y + 16, 7.5, P.muted, { align: "right" });
    text("承包 " + commas(p.price) + " 金", x + w - 10, y + 16, 8.5, P.gold, { align: "right", weight: 700 });
    text(short(p.owner, 22) + " · 看三方评价", x + 35, y + 31, 7.5, P.muted, { max_width: 320 });
    hit(x, y, w, h, "pond_" + idx, p.name + "：查看三方评价");
  }
}
function drawPond(st, now) {
  var f = st.pond, pond = POND_MAP[f.active], net = NETS[st.netLv], next = NETS[st.netLv + 1];
  var locName = pond.loc === "village" ? "青禾村·村口" : "云梦泽·湖汊";
  /* 当前鱼塘卡 */
  card(8, 68, 371, 62, P.panel, { r: 9, stroke: "#BCD7E3" });
  text("当前鱼塘 · " + locName, 16, 82, 8, P.muted);
  text(pond.name, 16, 97, 11.5, P.text, { weight: 700, max_width: 285 });
  softBtn(326, 74, 45, 21, "换塘", "fishList", P.panel2, P.text, true);
  text("已撒 " + f.casts + " 网 · 鱼王 " + f.kings + " 条 · 鱼群系数 ×" + pond.tier, 16, 110, 7.5, P.muted, { max_width: 280 });
  text("塘里传闻有「" + pond.king.name + "」约 " + pond.king.size + " 斤（真伪自辨）", 16, 122, 7.5, P.muted, { max_width: 295 });

  /* 渔网 */
  card(8, 134, 371, 30, P.panel, { r: 8 });
  text("渔网 Lv." + (st.netLv + 1) + "/" + NETS.length + " · " + net.name, 16, 146, 8.5, P.text, { weight: 700 });
  text("每网 " + net.count[0] + "–" + net.count[1] + " 条 · 网费 " + net.cost + " 金/次" + (next ? " · 下一级：" + next.name + " " + next.count[0] + "–" + next.count[1] + " 条" : " · 已满级"), 16, 158, 7.2, P.muted, { max_width: 290 });
  if (next) btnK(309, 138, 64, 22, "升 " + next.up + "金", "netUp", st.coins >= next.up, P.gold);
  else text("已满级", 373, 152, 8.5, P.gold, { align: "right", weight: 700 });

  /* 撒网 */
  btn(8, 168, 371, 32, "撒网！（付网费 " + net.cost + " 金）", "castNet", "", true, P.accent, false);

  /* 上次渔获 */
  var res = f.res;
  if (!res || !res.c || !res.c.length) {
    card(8, 218, 371, 78, P.panel2, { r: 8, stroke: P.line });
    text("还没撒网", 193, 244, 11, P.text, { align: "center", weight: 700 });
    text("渔网越好：条数越多、鱼王几率越高、大鱼加成越大", 193, 262, 8.5, P.muted, { align: "center", max_width: 350 });
    text("每次撒网另付网费，钱不够就回去种地、做菜、卖货、交订单", 193, 278, 8, P.dim, { align: "center", max_width: 350 });
    return;
  }
  text("上次渔获 " + res.c.length + " 条 · 估价合计 " + res.t + " 金" + (res.k ? " · 鱼王出水！" : ""), 12, 214, 8.5, res.k ? "#9A6A19" : P.accentDark, { weight: 700, max_width: 366 });
  for (var i = 0; i < res.c.length && i < 7; i++) {
    var c = res.c[i];
    var ry = 218 + i * 15.5, rx = 8, rw = 371, rh = 14;
    rect(rx, ry, rw, rh, c.k ? "#FBF1D2" : (i % 2 ? "#F3F5EA" : P.panel), { r: 4, stroke: c.k ? P.readyLine : P.line, width: 1 });
    var it = ITEMS[c.n];
    circle(rx + 9, ry + 7, 5.2, it.c);
    text(it.ic.length > 1 ? it.ic.charAt(0) : it.ic, rx + 9, ry + 9.6, 6.5, "#FFFFFF", { align: "center", weight: 700 });
    text((c.k ? "鱼王·" : "") + c.n, rx + 20, ry + 10.4, 8.5, c.k ? "#7A5212" : P.text, { weight: 700, max_width: 110 });
    text(c.sz.toFixed(1) + " 斤", rx + 158, ry + 10.4, 8, P.muted);
    text(QN[c.q], rx + 214, ry + 10.4, 8, QCOL[c.q], { weight: 700 });
    text("值 " + c.v + " 金", rx + rw - 8, ry + 10.4, 8.5, P.gold, { align: "right", weight: 700 });
  }
}
function drawPondDetail(st, now) {
  var idx = st.ui.fishDetail, p = PONDS[idx]; if (!p) { st.ui.fishView = "list"; return; }
  var f = st.pond, owned = f.owned.indexOf(p.id) >= 0, active = f.active === p.id, i, j;
  miniBtn(8, 68, 54, 21, "< 返回", "pondBack", true);
  text(p.name, 68, 83, 11, P.text, { weight: 700, max_width: 222 });
  text("承包 " + commas(p.price) + " 金", 379, 83, 10, P.gold, { align: "right", weight: 700 });

  var blocks = [
    { l: "塘主自夸", c: "#9A6A19", bg: P.goldBg, lines: wrapLines(p.owner, 8.8, 345) },
    { l: "路人实话", c: P.blue, bg: P.blueBg, lines: wrapLines(p.gossip[0], 8.8, 345).concat(wrapLines(p.gossip[1], 8.8, 345)) },
    { l: "隔壁塘主", c: P.red, bg: P.redBg, lines: wrapLines(p.rival, 8.8, 345) }
  ];
  var totalH = 8;
  for (i = 0; i < blocks.length; i++) totalH += 18 + blocks[i].lines.length * 12 + 5;
  var cardH = totalH + 4;
  card(8, 94, 371, cardH, P.panel, { r: 9 });
  var cy = 100;
  for (i = 0; i < blocks.length; i++) {
    var b = blocks[i];
    rect(16, cy - 1, 54, 14, b.bg, { r: 4 });
    text(b.l, 43, cy + 9.5, 7.5, b.c, { align: "center", weight: 700 });
    cy += 18;
    for (j = 0; j < b.lines.length; j++) { text(b.lines[j], 17, cy + 7, 8.8, P.text, { max_width: 345 }); cy += 12; }
    cy += 5;
  }
  /* 塘况 */
  var iy = Math.min(244, Math.max(214, 94 + cardH + 6));
  card(8, iy, 371, 48, P.panel2, { r: 8, stroke: P.line });
  text("塘况：每网约 " + p.richness[0] + "–" + p.richness[1] + " 条 · 鱼群价值 ×" + p.tier + " · 鱼王「" + p.king.name + "」" + p.king.size + " 斤（基础 " + Math.round(p.king.chance * 100) + "%）", 15, iy + 15, 7.6, P.text, { max_width: 356 });
  text("常见鱼：" + p.fish.join(" / "), 15, iy + 28, 7.6, P.muted, { max_width: 356 });
  text(owned ? "已承包：随时能来撒网，也能在「换塘」里切回来" : "评价仅供参考：塘主多半自夸、路人最实在、隔壁爱贬低", 15, iy + 41, 7.2, P.dim, { max_width: 356 });
  /* 按钮 */
  if (active) softBtn(8, 296, 371, 34, "当前鱼塘 · 去撒网", "fishPond", P.accent, "#FFFFFF", true);
  else if (owned) btn(8, 296, 371, 34, "切换到这儿", "contract_" + p.id, "", true, P.accent, false);
  else btnK(8, 296, 371, 34, "承包「" + p.name + "」· " + commas(p.price) + " 金", "contract_" + p.id, st.coins >= p.price, P.accent);
}
/* ==================== 图鉴 · 成就页 ==================== */
function drawCodex(st, now) {
  var claimedN = st.achClaimed.length, i;
  subTab(8, 68, 118, 21, "图鉴", st.ui.codexMain === "codex", "cxMain_codex");
  subTab(130, 68, 118, 21, "成就 " + claimedN + "/" + ACHS.length, st.ui.codexMain === "achv", "cxMain_achv");
  text("已达成 " + st.achDone.length + "/" + ACHS.length, 379, 82.5, 8, P.muted, { align: "right" });
  if (st.ui.codexMain === "achv") { drawAch(st, now); return; }
  var sub = st.ui.codexSub;
  var lists = { crop: CROPS, animal: ANIMAL_NAMES, dish: DISHES, fish: FISH_ITEMS };
  var metas = [
    ["crop", "作物", CROPS], ["animal", "动物", ANIMAL_NAMES], ["dish", "菜品", DISHES], ["fish", "鱼类", FISH_ITEMS]
  ];
  for (i = 0; i < metas.length; i++) {
    var m = metas[i], on = sub === m[0], mx = 8 + i * 90.5;
    rect(mx, 93, 88, 20, on ? P.accent : P.panel, { r: 6, stroke: on ? P.accent : P.line, width: 1 });
    text(m[1] + " " + st.codex[m[0]].length + "/" + m[2].length, mx + 44, 106.5, 8.5, on ? "#FFFFFF" : P.muted, { align: "center", weight: on ? 700 : 400 });
    hit(mx, 93, 88, 20, "cxSub_" + m[0], "图鉴：" + m[1]);
  }
  var list = lists[sub], disc = st.codex[sub];
  var pages = Math.max(1, Math.ceil(list.length / 24));
  if (st.ui.codexPage >= pages) st.ui.codexPage = pages - 1;
  if (st.ui.codexPage < 0) st.ui.codexPage = 0;
  var start = st.ui.codexPage * 24;
  for (i = 0; i < 24; i++) {
    var idx = start + i; if (idx >= list.length) break;
    var id = list[idx], got = disc.indexOf(id) >= 0;
    var col = i % 6, row = Math.floor(i / 6);
    var x = 8 + col * 62, y = 118 + row * 48, w = 59, h = 45;
    var ic, cc;
    if (sub === "animal") { ic = ANIMAL_MAP[id].ic; cc = ANIMAL_MAP[id].c; }
    else { ic = ITEMS[id].ic; cc = ITEMS[id].c; }
    if (got) {
      card(x, y, w, h, P.panel, { r: 7, stroke: "#C9D8BD" });
      chip(x + 29.5, y + 17, 12.5, ic, cc, ic.length > 1 ? 8.5 : 11);
      text(id, x + 29.5, y + 38.5, 7.5, P.text, { align: "center", weight: 700, max_width: 56 });
    } else {
      card(x, y, w, h, "#EEF1E6", { r: 7, stroke: "#DFE4D2" });
      circle(x + 29.5, y + 17, 12.5, "#DCE1D1");
      text("?", x + 29.5, y + 21, 11, P.dim, { align: "center", weight: 700 });
      text("???", x + 29.5, y + 38.5, 7.5, P.dim, { align: "center" });
    }
  }
  if (pages > 1) {
    miniBtn(8, 312, 54, 19, "‹ 上页", "cxpg_prev", st.ui.codexPage > 0);
    text("第 " + (st.ui.codexPage + 1) + "/" + pages + " 页 · 已点亮 " + disc.length + "/" + list.length, 193, 325, 8.5, P.muted, { align: "center" });
    miniBtn(325, 312, 54, 19, "下页 ›", "cxpg_next", st.ui.codexPage < pages - 1);
  } else {
    text("已点亮 " + disc.length + "/" + list.length + " · 收获/收取/做菜/钓鱼自动点亮", 193, 324, 8, P.muted, { align: "center" });
  }
}
function drawAch(st, now) {
  var pages = Math.max(1, Math.ceil(ACHS.length / 4));
  if (st.ui.achPage >= pages) st.ui.achPage = pages - 1;
  if (st.ui.achPage < 0) st.ui.achPage = 0;
  for (var i = 0; i < 4; i++) {
    var idx = st.ui.achPage * 4 + i; if (idx >= ACHS.length) break;
    var a = ACHS[idx], done = st.achDone.indexOf(a.id) >= 0, claimed = st.achClaimed.indexOf(a.id) >= 0;
    var p = achProg(st, a), canClaim = done && !claimed;
    var x = 8, y = 94 + i * 55, w = 371, h = 52;
    card(x, y, w, h, canClaim ? "#FCF7E5" : P.panel, { r: 8, stroke: canClaim ? P.readyLine : P.line, width: canClaim ? 1.4 : 1 });
    chip(x + 24, y + 24, 13.5, a.ic, claimed ? "#B9C4AF" : (done ? "#D9A441" : "#C4CDB8"), 11.5);
    text(a.name, x + 46, y + 16, 10, P.text, { weight: 700 });
    var stTxt = claimed ? "已领取" : (done ? "可领取" : "未达成");
    text(stTxt, x + w - 10, y + 16, 8, claimed ? P.accentDark : (done ? P.gold : P.dim), { align: "right", weight: 700 });
    text(a.desc, x + 46, y + 29, 7.5, P.muted, { max_width: 250 });
    bar(x + 46, y + 34, 165, 5, p / a.target, done ? P.accent : P.gold, "#DCE3CF");
    text(p + "/" + a.target, x + 216, y + 39, 7.5, P.muted);
    text("奖 金" + a.reward.coins + " · 经验" + a.reward.xp + (a.reward.item ? " · " + a.reward.item[0] + "×" + a.reward.item[1] : ""), x + 46, y + 48, 7.5, P.gold);
    if (canClaim) btn(x + w - 58, y + 25, 48, 22, "领取", "claimAch_" + a.id, "", true, P.accent, false);
  }
  miniBtn(8, 314, 54, 19, "‹ 上页", "achpg_prev", st.ui.achPage > 0);
  text("第 " + (st.ui.achPage + 1) + "/" + pages + " 页 · 达成后点「领取」拿奖励", 193, 327, 8.5, P.muted, { align: "center" });
  miniBtn(325, 314, 54, 19, "下页 ›", "achpg_next", st.ui.achPage < pages - 1);
}

/* ==================== 升级页 ==================== */
function drawUpgrades(st, now) {
  text("农场升级 · 花金币 · 永久生效", 12, 82, 10, P.text, { weight: 700 });
  text("金 " + commas(st.coins), 379, 82, 10, P.gold, { align: "right", weight: 700 });
  for (var i = 0; i < UPGRADES.length; i++) {
    var u = UPGRADES[i], lv = st.upgrades[u.key], maxed = lv >= u.max;
    var cost = maxed ? 0 : u.costs[lv], afford = st.coins >= cost;
    var x = 8, y = 88 + i * 35, w = 371, h = 32;
    card(x, y, w, h, P.panel, { r: 8, stroke: (!maxed && afford) ? "#D9C28A" : P.line });
    chip(x + 19, y + 16, 11, u.ic, u.c, 9.5);
    text(u.name, x + 36, y + 13, 9.5, P.text, { weight: 700 });
    text("Lv." + lv + "/" + u.max, x + 36 + textW(u.name, 9.5) + 6, y + 13, 7.5, P.muted);
    var d = lv > 0 ? ("当前：" + u.desc(lv) + (maxed ? "" : " → 下一级：" + u.next(lv))) : ("未升级" + (maxed ? "" : " → 下一级：" + u.next(lv)));
    text(d, x + 36, y + 25, 7.5, P.muted, { max_width: 262 });
    if (maxed) text("已满级", x + w - 10, y + 20, 8.5, P.accentDark, { align: "right", weight: 700 });
    else {
      text(cost + "金", x + w - 62, y + 20, 8, P.gold, { align: "right", weight: 700 });
      btnK(x + w - 58, y + 5, 50, 22, "升级", "buyUp_" + i, afford, P.accent);
    }
  }
  var locked = 0;
  for (i = 0; i < st.plots.length; i++) if (st.plots[i].s === 3) locked++;
  var ly = 300, lc = 9 - locked;
  card(8, ly, 371, 32, P.panel, { r: 8, stroke: (locked > 0 && st.coins >= LAND_COST) ? "#D9C28A" : P.line });
  chip(27, ly + 16, 11, "田", "#C49A55", 9.5);
  text("开垦新田", 44, ly + 13, 9.5, P.text, { weight: 700 });
  text("已有 " + lc + "/9 块 · 剩余 " + locked + " 块未开垦", 44 + textW("开垦新田", 9.5) + 6, ly + 13, 7.5, P.muted);
  text("把锁定地块变成空地，不用等农场等级", 44, ly + 25, 7.5, P.muted, { max_width: 262 });
  if (locked > 0) {
    text(LAND_COST + "金", 8 + 371 - 62, ly + 20, 8, P.gold, { align: "right", weight: 700 });
    btnK(8 + 371 - 58, ly + 5, 50, 22, "开垦", "buyLand", st.coins >= LAND_COST, P.accent);
  } else {
    text("已全部开垦", 379 - 10, ly + 20, 8.5, P.accentDark, { align: "right", weight: 700 });
  }
}
/* ==================== 主渲染与输出 ==================== */
function render(st, cfg, now) {
  N = [];
  rect(0, 0, W, H, P.bg, { r: 12 });
  drawHeader(st, cfg, now);
  drawTabs(st);
  if (st.tab === "farm") drawFarm(st, now);
  else if (st.tab === "orders") drawOrders(st, now);
  else if (st.tab === "inv") drawInv(st, now);
  else if (st.tab === "craft") drawCraft(st, now);
  else if (st.tab === "fish") drawFish(st, now);
  else if (st.tab === "codex") drawCodex(st, now);
  else drawUpgrades(st, now);
  drawFooter(st, now);
  if (st.sheet) drawSheet(st, cfg, now);
  return { height: H, nodes: N };
}

function counts(st, now) {
  var ready = 0, growing = 0, emptyP = 0, locked = 0, i, j;
  for (i = 0; i < st.plots.length; i++) {
    var p = st.plots[i];
    if (p.s === 0) emptyP++;
    else if (p.s === 1) growing++;
    else if (p.s === 2) ready++;
    else locked++;
  }
  var animalReady = 0;
  for (i = 0; i < st.animals.length; i++) if (st.animals[i].acc > 0) animalReady++;
  var qDone = 0;
  var subs = ["shop", "kitchen"];
  for (i = 0; i < 2; i++) {
    var q = st.queues[subs[i]];
    for (j = 0; j < q.length; j++) if (slotDone(q[j], now)) qDone++;
  }
  var claim = 0;
  for (i = 0; i < ACHS.length; i++) {
    var id = ACHS[i].id;
    if (st.achDone.indexOf(id) >= 0 && st.achClaimed.indexOf(id) < 0) claim++;
  }
  var deliverable = 0;
  for (i = 0; i < st.orders.length; i++) if (orderCan(st, st.orders[i])) deliverable++;
  return { ready: ready, growing: growing, empty: emptyP, locked: locked, animalReady: animalReady, qDone: qDone, claim: claim, deliverable: deliverable };
}

function pinned(st, cfg, now) {
  var c = counts(st, now);
  var n1 = [
    { rect: [0, 0, 126, 22], fill: P.top, r: 5, stroke: P.line, width: 1 },
    { text: short(cfg.name, 5), at: [7, 15], size: 9.5, fill: P.text, weight: 700 },
    { text: "金 " + K(st.coins), at: [119, 15], size: 9.5, fill: P.gold, align: "right", weight: 700 }
  ];
  var parts = [];
  if (c.ready > 0) parts.push("田" + c.ready);
  if (c.animalReady > 0) parts.push("产" + c.animalReady);
  if (c.qDone > 0) parts.push("锅" + c.qDone);
  if (c.claim > 0) parts.push("奖" + c.claim);
  var line2 = parts.length ? parts.join(" ") : "作物离线也在长";
  var n2 = [
    { rect: [0, 0, 126, 22], fill: P.panel, r: 5, stroke: P.line, width: 1 },
    { text: short(line2, 15), at: [7, 15], size: 9.5, fill: parts.length ? P.accentDark : P.muted, weight: 700 },
    { text: "Lv." + st.lv, at: [119, 15], size: 9, fill: P.muted, align: "right" }
  ];
  return { canvas: [{ width: 126, nodes: n1 }, { width: 126, nodes: n2 }] };
}

function buildStatus(st, cfg, now) {
  var c = counts(st, now);
  var label = short(cfg.name + " · Lv." + st.lv, 30);
  var summary = "金 " + K(st.coins) + " · 田可收 " + c.ready + " 块 · 队列完成 " + c.qDone + " · 订单 " + st.orders.length + " 个";
  var alert;
  if (c.claim > 0) alert = "有 " + c.claim + " 个成就奖励可领（图鉴 → 成就 → 领取）";
  else if (c.qDone > 0) alert = "工坊/厨房有 " + c.qDone + " 份做好了，记得收取";
  else if (c.ready > 0) alert = "田里有 " + c.ready + " 块作物成熟了，点田块收获";
  else if (c.deliverable > 0) alert = "有 " + c.deliverable + " 个订单材料齐了，可以交付";
  else if (st.msg) alert = st.msg;
  else alert = "作物、动物产物、加工队列都按真实时间离线自动累计";
  var items = [];
  if (c.ready > 0) items.push({ label: "田里有 " + c.ready + " 块可收获", detail: "去农场点成熟田块，收获进库存", state: "running", action: "tab_farm" });
  if (c.animalReady > 0) items.push({ label: c.animalReady + " 只动物有产物可收", detail: "去农场 → 畜舍收取（满 5♥ 有 25% 双倍）", state: "running", action: "tab_farm" });
  if (c.qDone > 0) items.push({ label: "队列有 " + c.qDone + " 份已完成", detail: "去工坊 → 工坊/厨房 点完成的格子收取", state: "running", action: "tab_craft" });
  if (c.claim > 0) items.push({ label: "有 " + c.claim + " 个成就奖励可领", detail: "去图鉴 → 成就点「领取」", state: "running", action: "tab_codex" });
  if (c.deliverable > 0) items.push({ label: c.deliverable + " 个订单可交付", detail: "去订单页交付拿金币和经验", state: "running", action: "tab_orders" });
  if (!st.pond.active) items.push({ label: "还没承包鱼塘", detail: "去鱼塘看三方评价，挑一个包下来撒网", state: "paused", action: "tab_fish" });
  items = items.slice(0, 3);
  var stt = {
    state: "running",
    label: label,
    summary: summary,
    progress_pct: Math.round(clamp(st.xp / st.xpMax, 0, 1) * 100),
    metrics: [
      { label: "金币", value: K(st.coins) },
      { label: "可收获田块", value: c.ready + " 块" },
      { label: "已解锁菜谱", value: st.researched.length + "/30" },
      { label: "订单", value: st.orders.length + " 个" },
      { label: "鱼王", value: st.stats.king + " 条" },
      { label: "成就", value: st.achDone.length + "/" + ACHS.length }
    ],
    items: items,
    tags: ["种田", "烹饪研究", "包鱼塘", "离线挂机"],
    alert: short(alert, 116),
    actions: [
      { id: "tab_farm", label: "农场" },
      { id: "tab_craft", label: "工坊" },
      { id: "tab_fish", label: "鱼塘" }
    ]
  };
  return stt;
}

function output(st, input, cfg, now) {
  var result = {
    status: buildStatus(st, cfg, now),
    canvas: render(st, cfg, now),
    pinned: pinned(st, cfg, now),
    storage: st,
    next_refresh_at: Math.round((now + 60000) / 1000)
  };
  if (PENDING_NOTICE && cfg.notify) result.notice = PENDING_NOTICE;
  return result;
}

/* ==================== 全局入口 ==================== */
function refresh(input) {
  input = input || {};
  var c = prepare(input);
  return output(c.st, input, c.cfg, c.now);
}
function action(input) {
  input = input || {};
  var c = prepare(input), a = input.action || {};
  act(c.st, c.cfg, str(a.id || ""), c.now, c.dk);
  c.st.lastAt = c.now;
  return output(c.st, input, c.cfg, c.now);
}

/* 测试导出（宿主不会用到，仅保留给本地调试） */
if (typeof module !== "undefined" && module.exports) {
  module.exports = { refresh: refresh, action: action, ITEMS: ITEMS, CROPS: CROPS, DISHES: DISHES, FISH_ITEMS: FISH_ITEMS, PONDS: PONDS, ACHS: ACHS, KITCHEN_RECIPES: KITCHEN_RECIPES, SHOP_RECIPES: SHOP_RECIPES };
}
