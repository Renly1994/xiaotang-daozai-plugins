using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DaozaiScreenTime;

internal static class Native
{
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);

    [DllImport("user32.dll")]
    public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

    [DllImport("kernel32.dll")]
    public static extern uint GetTickCount();

    [StructLayout(LayoutKind.Sequential)]
    public struct LASTINPUTINFO
    {
        public uint cbSize;
        public uint dwTime;
    }
}

internal sealed class AppData
{
    public string name { get; set; } = "";
    public string category { get; set; } = "other";
    public long seconds { get; set; }
    public int[] hourly { get; set; } = new int[24];
    public int launches { get; set; }
}

internal sealed class Segment
{
    public string id { get; set; } = "";
    public int start { get; set; }
    public int dur { get; set; }
}

internal sealed class DayData
{
    public string day { get; set; } = "";
    public Dictionary<string, AppData> apps { get; set; } = new();
    public int switches { get; set; }
    public long activeSeconds { get; set; }
    public long longestSessionSeconds { get; set; }
    public string first { get; set; } = "";
    public string last { get; set; } = "";
    public List<Segment> segments { get; set; } = new();
    // 应用切换关系：键为 "来源进程名|目标进程名"（有序），值为发生次数
    public Dictionary<string, int> pairs { get; set; } = new();
}

internal sealed class Store
{
    public Dictionary<string, DayData> days { get; set; } = new();
}

internal sealed class RuleEntry
{
    public string name { get; set; } = "";
    public string category { get; set; } = "other";
}

internal sealed class RulesFile
{
    public Dictionary<string, RuleEntry> rules { get; set; } = new();
    public List<string> exclude { get; set; } = new();
    // 可选：分类 id → 显示名称。旧版 rules.json 没有此字段时沿用内置分类。
    public Dictionary<string, string> categories { get; set; }
}

// ---------- 快照输出模型 ----------

internal sealed class CatOut
{
    public string id { get; set; } = "";
    public string label { get; set; } = "";
    public long seconds { get; set; }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int[] hourly { get; set; }
}

internal sealed class AppOut
{
    public string id { get; set; } = "";
    public string name { get; set; } = "";
    public string category { get; set; } = "";
    public long seconds { get; set; }
    public int launches { get; set; }
}

internal sealed class SegOut
{
    public string id { get; set; } = "";
    public string name { get; set; } = "";
    public string category { get; set; } = "";
    public int start { get; set; }
    public int dur { get; set; }
}

internal sealed class PairOut
{
    public string a { get; set; } = "";
    public string aName { get; set; } = "";
    public string aCat { get; set; } = "other";
    public string b { get; set; } = "";
    public string bName { get; set; } = "";
    public string bCat { get; set; } = "other";
    public int count { get; set; }
}

internal sealed class TransitionOut
{
    public string from { get; set; } = "";
    public string fromName { get; set; } = "";
    public string fromCat { get; set; } = "other";
    public string to { get; set; } = "";
    public string toName { get; set; } = "";
    public string toCat { get; set; } = "other";
    public int count { get; set; }
}

internal sealed class UnknownOut
{
    public string id { get; set; } = "";
    public string name { get; set; } = "";
    public long seconds { get; set; }
}

internal sealed class DayOut
{
    public string day { get; set; } = "";
    public long totalSeconds { get; set; }
    public int switches { get; set; }
    public long longestSessionSeconds { get; set; }
    public string first { get; set; } = "";
    public string last { get; set; } = "";
    public List<CatOut> categories { get; set; } = new();
    public List<AppOut> apps { get; set; } = new();
    public List<SegOut> timeline { get; set; } = new();
    public bool timelineTruncated { get; set; }
    public int timelineTotal { get; set; }
    public List<PairOut> pairs { get; set; } = new();
    public List<TransitionOut> transitions { get; set; } = new();
}

internal sealed class DaySec
{
    public string day { get; set; } = "";
    public string label { get; set; } = "";
    public long seconds { get; set; }
}

internal sealed class WeekOut
{
    public string monday { get; set; } = "";
    public List<DaySec> days { get; set; } = new();
    public long totalSeconds { get; set; }
    public long avgSeconds { get; set; }
    public long prevTotalSeconds { get; set; }
    public long prevToDateSeconds { get; set; }
    public List<CatOut> categories { get; set; } = new();
    public List<AppOut> apps { get; set; } = new();
}

internal sealed class MonthOut
{
    public string month { get; set; } = "";
    public List<DaySec> days { get; set; } = new();
    public long totalSeconds { get; set; }
    public long avgSeconds { get; set; }
    public int activeDays { get; set; }
    public List<CatOut> categories { get; set; } = new();
    public List<AppOut> apps { get; set; } = new();
}

internal sealed class CurrentOut
{
    public string id { get; set; } = "";
    public string name { get; set; } = "";
    public string category { get; set; } = "";
    public long seconds { get; set; }
    public long since { get; set; }
}

internal sealed class Snapshot
{
    public int version { get; set; } = 2;
    public string collectorVersion { get; set; } = "";
    public string rulesUrl { get; set; }
    public string day { get; set; } = "";
    public long generatedAt { get; set; }
    public bool active { get; set; }
    public int hour { get; set; }
    public int minute { get; set; }
    public long yesterdayToDateSeconds { get; set; }
    public long totalSeconds { get; set; }
    public int switches { get; set; }
    public string first { get; set; } = "";
    public string last { get; set; } = "";
    public long yesterdaySeconds { get; set; }
    public long weekAvgSeconds { get; set; }
    public int daysTracked { get; set; }
    public long longestSessionSeconds { get; set; }
    public int switchesLastHour { get; set; }
    public CurrentOut current { get; set; }
    public List<CatOut> categories { get; set; } = new();
    public List<AppOut> apps { get; set; } = new();
    public List<SegOut> timeline { get; set; } = new();
    public bool timelineTruncated { get; set; }
    public int timelineTotal { get; set; }
    public List<PairOut> pairs { get; set; } = new();
    public List<TransitionOut> transitions { get; set; } = new();
    public List<UnknownOut> unknown { get; set; } = new();
    public DayOut yesterday { get; set; }
    public WeekOut week { get; set; }
    public MonthOut month { get; set; }
}

internal static class Program
{
    private const string CollectorVersion = "1.1.4";
    private const string MutexName = "Local\\DaozaiScreenTimeCollector";
    private const int MaxHistoryDays = 90;
    private const int MaxSegmentsPerDay = 2000;
    private const int ExportMaxSegments = 480;
    // 宿主对 loopback 来源的读取上限是 128 KiB；这里留出余量，按实际 UTF-8 字节裁剪时间线。
    private const int MaxSnapshotBytes = 120 * 1024;
    private const int HttpMaxHeaderBytes = 8192;
    private const int HttpMaxBodyBytes = 8192;
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static readonly (string id, string label)[] DefaultCategoryDefs =
    {
        ("work", "工作"), ("code", "开发"), ("comm", "沟通"), ("browser", "浏览"),
        ("design", "设计"), ("study", "学习"), ("ai", "AI 助手"), ("fun", "娱乐"),
        ("tool", "工具"), ("life", "生活"), ("other", "其他")
    };
    private static Dictionary<string, string> categoryLabels = new(StringComparer.OrdinalIgnoreCase);

    private static string dataDir;
    private static string historyPath;
    private static string logPath;
    private static string accessTokenPath;
    private static string urlsPath;
    private static string accessToken = "";
    private static string csrfToken = "";
    private static int listenPort = 18765;

    private static Store store = new();
    private static Dictionary<string, RuleEntry> rules = new(StringComparer.OrdinalIgnoreCase);
    private static HashSet<string> exclude = new(StringComparer.OrdinalIgnoreCase);

    private static string curId;
    private static AppData curApp;
    private static long curSessionSeconds;
    private static long curDaySessionSeconds;
    private static long curSessionStartUnixMs;
    private static bool userActive;
    private static Segment curSeg;
    private static string curDayKey = "";
    private static string curSegDayKey = "";
    private static readonly Queue<long> switchTimes = new();

    // 采集线程、HTTP 快照、归类写入和历史落盘共用同一把状态锁。
    private static readonly object StateLock = new();

    private static int Main(string[] args)
    {
        int port = 18765;
        int idleLimit = 180;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--port" && i + 1 < args.Length) int.TryParse(args[i + 1], out port);
            if (args[i] == "--idle" && i + 1 < args.Length) int.TryParse(args[i + 1], out idleLimit);
            if (args[i] == "--version") { Console.WriteLine(CollectorVersion); return 0; }
            if (args[i] == "--self-test") return RunSelfTest();
        }
        if (port < 1 || port > 65535) port = 18765;
        if (idleLimit < 30 || idleLimit > 3600) idleLimit = 180;
        listenPort = port;

        using var mutex = new Mutex(true, MutexName, out bool created);
        if (!created) return 0;

        dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DaozaiScreenTime");
        Directory.CreateDirectory(dataDir);
        historyPath = Path.Combine(dataDir, "history.json");
        logPath = Path.Combine(dataDir, "collector.log");
        accessTokenPath = Path.Combine(dataDir, "access-token.txt");
        urlsPath = Path.Combine(dataDir, "授权地址.txt");
        TrimLog();

        try
        {
            EnsureAccessTokens();
            lock (StateLock)
            {
                LoadRules();
                LoadHistory();
                // rules.json 是分类的权威来源。启动时按已保存的有效规则重套历史，
                // 修复“保存分类后重启，history.json 还是旧分类”的不一致。
                if (ReapplySavedRulesToHistoryLocked()) SaveHistory();
                WriteAccessUrls();
            }
            Log($"start version={CollectorVersion} port={port} idleLimit={idleLimit}s");
            var cts = new CancellationTokenSource();
            _ = Task.Run(() => ServeHttp(port, cts.Token));
            TrackLoop(idleLimit, cts.Token);
        }
        catch (Exception ex)
        {
            Log("fatal " + ex);
            return 1;
        }
        return 0;
    }

    // ---------------- 访问令牌与授权地址 ----------------

    private static void EnsureAccessTokens()
    {
        string token = null;
        try
        {
            if (File.Exists(accessTokenPath))
                token = File.ReadAllText(accessTokenPath).Trim();
        }
        catch { }
        if (token == null || !System.Text.RegularExpressions.Regex.IsMatch(token, "^[0-9a-f]{32}$"))
        {
            var bytes = RandomNumberGenerator.GetBytes(16);
            token = Convert.ToHexString(bytes).ToLowerInvariant();
            File.WriteAllText(accessTokenPath, token, new UTF8Encoding(false));
        }
        accessToken = token;
        csrfToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
    }

    private static void WriteAccessUrls()
    {
        var baseUrl = "http://127.0.0.1:" + listenPort + "/t/" + accessToken;
        var text = "数据源授权地址（复制到岛仔插件「授权数据源」）:\r\n" +
                   baseUrl + "/today\r\n\r\n" +
                   "应用归类页地址（填到插件设置「归类页地址」，也可在浏览器打开）:\r\n" +
                   baseUrl + "/rules\r\n";
        try { File.WriteAllText(urlsPath, text, new UTF8Encoding(false)); }
        catch (Exception ex) { Log("write urls " + ex.Message); }
    }

    // ---------------- 规则 ----------------

    private const string DefaultRulesJson = """
    {
      "rules": {
        "JianyingPro": { "name": "剪映专业版", "category": "work" },
        "CapCut": { "name": "CapCut", "category": "work" },
        "Adobe Photoshop": { "name": "Photoshop", "category": "work" },
        "Photoshop": { "name": "Photoshop", "category": "work" },
        "Adobe Premiere Pro": { "name": "Premiere Pro", "category": "work" },
        "Adobe After Effects": { "name": "After Effects", "category": "work" },
        "Adobe Illustrator": { "name": "Illustrator", "category": "work" },
        "AfterFX": { "name": "After Effects", "category": "work" },
        "Figma": { "name": "Figma", "category": "work" },
        "Code": { "name": "VS Code", "category": "code" },
        "Cursor": { "name": "Cursor", "category": "code" },
        "devenv": { "name": "Visual Studio", "category": "code" },
        "idea64": { "name": "IntelliJ IDEA", "category": "code" },
        "pycharm64": { "name": "PyCharm", "category": "code" },
        "webstorm64": { "name": "WebStorm", "category": "code" },
        "goland64": { "name": "GoLand", "category": "code" },
        "rider64": { "name": "Rider", "category": "code" },
        "Weixin": { "name": "微信", "category": "comm" },
        "WeChat": { "name": "微信", "category": "comm" },
        "WeChatAppEx": { "name": "微信小程序", "category": "comm" },
        "QQ": { "name": "QQ", "category": "comm" },
        "TIM": { "name": "TIM", "category": "comm" },
        "wxwork": { "name": "企业微信", "category": "comm" },
        "DingTalk": { "name": "钉钉", "category": "comm" },
        "Feishu": { "name": "飞书", "category": "comm" },
        "Lark": { "name": "飞书", "category": "comm" },
        "Telegram": { "name": "Telegram", "category": "comm" },
        "Discord": { "name": "Discord", "category": "comm" },
        "chrome": { "name": "Chrome", "category": "browser" },
        "msedge": { "name": "Edge", "category": "browser" },
        "firefox": { "name": "Firefox", "category": "browser" },
        "360se": { "name": "360 浏览器", "category": "browser" },
        "360chrome": { "name": "360 极速浏览器", "category": "browser" },
        "QQBrowser": { "name": "QQ 浏览器", "category": "browser" },
        "brave": { "name": "Brave", "category": "browser" },
        "Arc": { "name": "Arc", "category": "browser" },
        "opera": { "name": "Opera", "category": "browser" },
        "Doubao": { "name": "豆包", "category": "tool" },
        "daozai": { "name": "岛仔", "category": "tool" },
        "explorer": { "name": "文件资源管理器", "category": "tool" },
        "WindowsTerminal": { "name": "Windows 终端", "category": "tool" },
        "powershell": { "name": "PowerShell", "category": "tool" },
        "pwsh": { "name": "PowerShell", "category": "tool" },
        "cmd": { "name": "命令提示符", "category": "tool" },
        "taskmgr": { "name": "任务管理器", "category": "tool" },
        "SystemSettings": { "name": "设置", "category": "tool" },
        "notepad": { "name": "记事本", "category": "tool" },
        "Bandizip": { "name": "Bandizip", "category": "tool" },
        "Everything": { "name": "Everything", "category": "tool" },
        "PotPlayer64": { "name": "PotPlayer", "category": "fun" },
        "PotPlayerMini64": { "name": "PotPlayer", "category": "fun" },
        "vlc": { "name": "VLC", "category": "fun" },
        "cloudmusic": { "name": "网易云音乐", "category": "fun" },
        "QQMusic": { "name": "QQ 音乐", "category": "fun" },
        "KuGou": { "name": "酷狗音乐", "category": "fun" },
        "Spotify": { "name": "Spotify", "category": "fun" },
        "Douyin": { "name": "抖音", "category": "fun" },
        "bilibili": { "name": "哔哩哔哩", "category": "fun" },
        "哔哩哔哩": { "name": "哔哩哔哩", "category": "fun" },
        "QQLive": { "name": "腾讯视频", "category": "fun" },
        "iQIYI": { "name": "爱奇艺", "category": "fun" },
        "steam": { "name": "Steam", "category": "fun" },
        "steamwebhelper": { "name": "Steam", "category": "fun" },
        "WeGame": { "name": "WeGame", "category": "fun" },
        "EpicGamesLauncher": { "name": "Epic Games", "category": "fun" }
      },
      "categories": {
        "work": "工作", "code": "开发", "comm": "沟通", "browser": "浏览",
        "design": "设计", "study": "学习", "ai": "AI 助手", "fun": "娱乐",
        "tool": "工具", "life": "生活", "other": "其他"
      },
      "exclude": [
        "LockApp", "LogonUI", "ShellExperienceHost", "StartMenuExperienceHost",
        "SearchHost", "SearchUI", "ApplicationFrameHost", "TextInputHost",
        "ScreenClippingHost", "DaozaiScreenTime", "conhost", "dllhost",
        "sihost", "taskhostw", "rundll32", "WmiPrvSE", "SystemSettingsBroker"
      ]
    }
    """;

    private static void ResetCategoryLabels()
    {
        categoryLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var def in DefaultCategoryDefs) categoryLabels[def.id] = def.label;
    }

    private static bool IsValidCategoryId(string id) =>
        !string.IsNullOrEmpty(id) && System.Text.RegularExpressions.Regex.IsMatch(id, "^[a-z0-9_]{1,32}$");

    private static string CleanCategoryLabel(string raw, int maxLen = 12)
    {
        if (string.IsNullOrEmpty(raw)) return "";
        var sb = new StringBuilder();
        bool lastSpace = false;
        foreach (char ch in raw.Trim())
        {
            if (char.IsControl(ch)) continue;
            if (char.IsWhiteSpace(ch))
            {
                if (sb.Length > 0 && !lastSpace) { sb.Append(' '); lastSpace = true; }
                continue;
            }
            lastSpace = false;
            sb.Append(ch);
            if (sb.Length >= maxLen) break;
        }
        return sb.ToString().Trim();
    }

    private static List<string> OrderedCategoryIds()
    {
        var ids = new List<string>();
        foreach (var def in DefaultCategoryDefs) ids.Add(def.id);
        foreach (var kv in categoryLabels)
            if (!ids.Contains(kv.Key, StringComparer.OrdinalIgnoreCase)) ids.Add(kv.Key);
        return ids;
    }

    private static string CatLabel(string id) =>
        categoryLabels.TryGetValue(id ?? "", out var l) ? l : (id ?? "");

    private static void LoadRules()
    {
        var path = Path.Combine(dataDir, "rules.json");
        if (!File.Exists(path)) File.WriteAllText(path, DefaultRulesJson, new UTF8Encoding(false));
        var cfg = JsonSerializer.Deserialize<RulesFile>(File.ReadAllText(path), new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            ReadCommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true
        }) ?? new RulesFile();
        ResetCategoryLabels();
        if (cfg.categories != null)
        {
            foreach (var kv in cfg.categories)
            {
                string cid = (kv.Key ?? "").Trim().ToLowerInvariant();
                string label = CleanCategoryLabel(kv.Value);
                if (IsValidCategoryId(cid) && label.Length > 0) categoryLabels[cid] = label;
            }
        }
        rules = new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in cfg.rules)
        {
            var entry = kv.Value ?? new RuleEntry();
            entry.category = (entry.category ?? "other").Trim().ToLowerInvariant();
            if (!categoryLabels.ContainsKey(entry.category)) entry.category = "other";
            rules[kv.Key] = entry;
        }
        exclude = new HashSet<string>(cfg.exclude ?? new List<string>(), StringComparer.OrdinalIgnoreCase);
    }

    // ---------------- 历史数据 ----------------

    private static void LoadHistory()
    {
        if (File.Exists(historyPath))
        {
            try
            {
                store = JsonSerializer.Deserialize<Store>(File.ReadAllText(historyPath), new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true
                }) ?? new Store();
            }
            catch
            {
                var bak = historyPath + ".bad";
                try { File.Copy(historyPath, bak, true); } catch { }
                store = new Store();
            }
        }
        PruneHistoryLocked(DateTime.Now.Date);
    }

    // 只保留最近 90 个自然日（含当天）。持续运行跨日时也会调用，而不是只在启动加载时裁剪。
    private static void PruneHistoryLocked(DateTime today)
    {
        var cutoff = today.AddDays(-(MaxHistoryDays - 1)).ToString("yyyy-MM-dd");
        foreach (var key in store.days.Keys.Where(k => string.CompareOrdinal(k, cutoff) < 0).ToList())
            store.days.Remove(key);
    }

    private static void WriteHistoryFileLocked()
    {
        var tmp = historyPath + ".tmp";
        try
        {
            var bytes = JsonSerializer.SerializeToUtf8Bytes(store, JsonOpts);
            File.WriteAllBytes(tmp, bytes);
            File.Move(tmp, historyPath, true);
        }
        catch
        {
            try { File.Delete(tmp); } catch { }
            throw;
        }
    }

    private static void SaveHistory()
    {
        try
        {
            lock (StateLock) { WriteHistoryFileLocked(); }
        }
        catch (Exception ex) { Log("save " + ex.Message); }
    }

    private static DayData GetDay(string day)
    {
        if (!store.days.TryGetValue(day, out var d))
        {
            d = new DayData { day = day };
            store.days[day] = d;
            PruneHistoryLocked(DateTime.Now.Date);
        }
        return d;
    }

    // ---------------- 采集循环 ----------------

    private static void TrackLoop(int idleLimit, CancellationToken ct)
    {
        int tick = 0;
        while (!ct.IsCancellationRequested)
        {
            var start = Environment.TickCount64;
            try
            {
                Tick(idleLimit);
                tick++;
                if (tick % 15 == 0) SaveHistory();
            }
            catch (Exception ex) { Log("tick " + ex.Message); }
            var spent = Environment.TickCount64 - start;
            Thread.Sleep((int)Math.Max(200, 1000 - spent));
        }
    }

    private static void Tick(int idleLimit)
    {
        var now = DateTime.Now;
        string proc = GetForegroundProcessName();
        bool idle = IsIdle(idleLimit);
        lock (StateLock) { ApplySampleLocked(now, proc, idle); }
    }

    // 采集核心：所有调用方都持有 StateLock。单独抽出来也便于 --self-test 做跨日回归。
    private static void ApplySampleLocked(DateTime now, string proc, bool idle)
    {
        var dayKey = now.ToString("yyyy-MM-dd");
        bool dayChanged = !string.Equals(curDayKey, dayKey, StringComparison.Ordinal);
        if (dayChanged)
        {
            // 跨日时旧日的片段对象不能继续追加到新日；同一应用的实际会话时长仍保留，
            // 但统计对象和当前日时间线必须重新归到今天的 DayData。
            curDayKey = dayKey;
            curSeg = null;
            curSegDayKey = "";
            // 连续会话跨日保留给休息提醒；当天的“最长连续”必须从当天 00:00 重新起算。
            curDaySessionSeconds = 0;
        }
        var day = GetDay(dayKey);

        bool excluded = false;
        if (!string.IsNullOrEmpty(proc)) excluded = exclude.Contains(proc);
        if (excluded) proc = null;

        if (proc == null || idle)
        {
            userActive = false;
            if (curId != null)
            {
                curId = null;
                curApp = null;
                curSessionSeconds = 0;
                curDaySessionSeconds = 0;
                curSessionStartUnixMs = 0;
                curSeg = null;
            }
            return;
        }

        userActive = true;
        bool switched = !string.Equals(curId, proc, StringComparison.OrdinalIgnoreCase);
        if (switched)
        {
            if (curId != null)
            {
                day.switches++;
                var pairKey = curId + "|" + proc;
                day.pairs.TryGetValue(pairKey, out int pc);
                day.pairs[pairKey] = pc + 1;
                lock (switchTimes)
                {
                    long nowSec0 = now.Ticks / TimeSpan.TicksPerSecond;
                    switchTimes.Enqueue(nowSec0);
                    TrimSwitchTimes(nowSec0);
                }
            }
            curId = proc;
            curApp = GetOrCreateAppLocked(day, proc, true);
            curSessionSeconds = 0;
            curDaySessionSeconds = 0;
            curSessionStartUnixMs = new DateTimeOffset(now).ToUnixTimeMilliseconds();
            curSeg = null;
        }
        else if (curApp == null || !day.apps.TryGetValue(proc, out var existing) || !ReferenceEquals(existing, curApp))
        {
            // 同一应用跨过午夜：为今天创建/取得 AppData；今天的统计从此累加，不再写进昨天。
            curApp = GetOrCreateAppLocked(day, proc, true);
            if (curSessionStartUnixMs <= 0)
                curSessionStartUnixMs = new DateTimeOffset(now).ToUnixTimeMilliseconds() - curSessionSeconds * 1000;
        }
        else if (curSessionStartUnixMs <= 0)
        {
            curSessionStartUnixMs = new DateTimeOffset(now).ToUnixTimeMilliseconds() - curSessionSeconds * 1000;
        }

        curApp.seconds++;
        curApp.hourly[now.Hour]++;
        curSessionSeconds++;
        curDaySessionSeconds++;
        day.activeSeconds++;
        if (curDaySessionSeconds > day.longestSessionSeconds) day.longestSessionSeconds = curDaySessionSeconds;
        if (string.IsNullOrEmpty(day.first)) day.first = now.ToString("HH:mm");
        day.last = now.ToString("HH:mm");

        // 时间线片段：秒偏移从当天 00:00 起算，相邻同一程序合并；满 2000 段时丢弃最旧片段，保证新记录继续写入。
        int secOfDay = (int)(now - now.Date).TotalSeconds;
        if (curSeg != null && curSegDayKey == dayKey && curSeg.start + curSeg.dur == secOfDay)
        {
            curSeg.dur++;
        }
        else
        {
            while (day.segments.Count >= MaxSegmentsPerDay) day.segments.RemoveAt(0);
            curSeg = new Segment { id = proc, start = secOfDay, dur = 1 };
            curSegDayKey = dayKey;
            day.segments.Add(curSeg);
        }
    }

    private static AppData GetOrCreateAppLocked(DayData day, string proc, bool countLaunch)
    {
        rules.TryGetValue(proc, out var r);
        if (r == null) r = new RuleEntry { name = proc, category = "other" };
        if (!day.apps.TryGetValue(proc, out var app))
        {
            app = new AppData { name = r.name, category = r.category };
            day.apps[proc] = app;
        }
        else
        {
            app.name = r.name;
            app.category = r.category;
        }
        if (countLaunch) app.launches++;
        return app;
    }

    private static void TrimSwitchTimes(long nowSec)
    {
        while (switchTimes.Count > 0 && nowSec - switchTimes.Peek() > 3600) switchTimes.Dequeue();
    }

    private static bool IsIdle(int idleLimit)
    {
        var li = new Native.LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<Native.LASTINPUTINFO>() };
        if (!Native.GetLastInputInfo(ref li)) return false;
        uint idleMs = unchecked((uint)Native.GetTickCount() - li.dwTime);
        return idleMs >= idleLimit * 1000u;
    }

    private static string GetForegroundProcessName()
    {
        IntPtr h = Native.GetForegroundWindow();
        if (h == IntPtr.Zero) return null;
        var sb = new StringBuilder(64);
        Native.GetClassName(h, sb, sb.Capacity);
        string cls = sb.ToString();
        if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "MultitaskingViewFrame")
            return null;
        Native.GetWindowThreadProcessId(h, out uint pid);
        if (pid == 0) return null;
        try
        {
            using var p = Process.GetProcessById((int)pid);
            return p.ProcessName;
        }
        catch { return null; }
    }

    // ---------------- 快照 ----------------

    private static List<CatOut> BuildCats(DayData d, bool withHourly)
    {
        var agg = new Dictionary<string, (long seconds, int[] hourly)>();
        foreach (var kv in d.apps)
        {
            var a = kv.Value;
            if (!agg.TryGetValue(a.category, out var cur)) cur = (0, new int[24]);
            cur.seconds += a.seconds;
            for (int i = 0; i < 24 && i < a.hourly.Length; i++) cur.hourly[i] += a.hourly[i];
            agg[a.category] = cur;
        }
        return agg.OrderByDescending(kv => kv.Value.seconds)
            .Select(kv => new CatOut
            {
                id = kv.Key, label = CatLabel(kv.Key), seconds = kv.Value.seconds,
                hourly = withHourly ? kv.Value.hourly : null
            }).ToList();
    }

    private static List<AppOut> BuildApps(DayData d, int top)
    {
        return d.apps
            .Select(kv => new AppOut
            {
                id = kv.Key, name = kv.Value.name, category = kv.Value.category,
                seconds = kv.Value.seconds, launches = kv.Value.launches
            })
            .OrderByDescending(a => a.seconds).ThenBy(a => a.name)
            .Take(top).ToList();
    }

    private static List<SegOut> BuildTimeline(DayData d, int limit)
    {
        if (limit <= 0) return new List<SegOut>();
        var src = d.segments;
        int skip = Math.Max(0, src.Count - limit);
        var list = new List<SegOut>(Math.Min(src.Count, limit));
        for (int i = skip; i < src.Count; i++)
        {
            var s = src[i];
            if (s.dur <= 0) continue;
            d.apps.TryGetValue(s.id, out var a);
            list.Add(new SegOut
            {
                id = s.id, name = a?.name ?? s.id, category = a?.category ?? "other",
                start = s.start, dur = s.dur
            });
        }
        return list;
    }

    private static (string name, string cat) LookupApp(DayData d, string id)
    {
        foreach (var kv in d.apps)
            if (string.Equals(kv.Key, id, StringComparison.OrdinalIgnoreCase))
                return (kv.Value.name, kv.Value.category);
        return (id, "other");
    }

    // 来回切换（无序对）：A→B 与 B→A 合并计数
    private static List<PairOut> BuildPairs(DayData d, int top)
    {
        var map = new Dictionary<string, (string a, string b, int count)>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in d.pairs)
        {
            if (kv.Value <= 0) continue;
            var parts = kv.Key.Split('|');
            if (parts.Length != 2 || parts[0].Length == 0 || parts[1].Length == 0) continue;
            string a = parts[0], b = parts[1];
            if (string.Equals(a, b, StringComparison.OrdinalIgnoreCase)) continue;
            string key = string.Compare(a, b, StringComparison.OrdinalIgnoreCase) <= 0 ? a + "|" + b : b + "|" + a;
            if (!map.TryGetValue(key, out var cur)) cur = (key.Split('|')[0], key.Split('|')[1], 0);
            cur.count += kv.Value;
            map[key] = cur;
        }
        var list = new List<PairOut>();
        foreach (var v in map.Values.OrderByDescending(v => v.count).ThenBy(v => v.a, StringComparer.OrdinalIgnoreCase).Take(top))
        {
            var na = LookupApp(d, v.a);
            var nb = LookupApp(d, v.b);
            list.Add(new PairOut { a = v.a, aName = na.name, aCat = na.cat, b = v.b, bName = nb.name, bCat = nb.cat, count = v.count });
        }
        return list;
    }

    // 单向跳转：A→B（有序）
    private static List<TransitionOut> BuildTransitions(DayData d, int top)
    {
        var list = new List<TransitionOut>();
        foreach (var kv in d.pairs.Where(kv => kv.Value > 0).OrderByDescending(kv => kv.Value).ThenBy(kv => kv.Key, StringComparer.OrdinalIgnoreCase).Take(top))
        {
            var parts = kv.Key.Split('|');
            if (parts.Length != 2) continue;
            var nf = LookupApp(d, parts[0]);
            var nt = LookupApp(d, parts[1]);
            list.Add(new TransitionOut { from = parts[0], fromName = nf.name, fromCat = nf.cat, to = parts[1], toName = nt.name, toCat = nt.cat, count = kv.Value });
        }
        return list;
    }

    // 今天出现过、但 rules.json 里没有规则的应用（待用户快速归类）
    private static List<UnknownOut> BuildUnknown(DayData d, int top)
    {
        var list = new List<UnknownOut>();
        // 调用方持有 StateLock。
        foreach (var kv in d.apps)
        {
            if (kv.Value.seconds < 30) continue; // 忽略一闪而过的系统小窗，减少噪音
            if (rules.ContainsKey(kv.Key)) continue;
            list.Add(new UnknownOut { id = kv.Key, name = kv.Value.name, seconds = kv.Value.seconds });
        }
        return list.OrderByDescending(u => u.seconds).Take(top).ToList();
    }

    private static DayOut BuildDayOut(DayData d, bool withHourly, bool withTimeline, int timelineLimit)
    {
        var timeline = withTimeline ? BuildTimeline(d, timelineLimit) : new List<SegOut>();
        return new DayOut
        {
            day = d.day, totalSeconds = d.activeSeconds, switches = d.switches,
            longestSessionSeconds = d.longestSessionSeconds, first = d.first, last = d.last,
            categories = BuildCats(d, withHourly), apps = BuildApps(d, 8),
            timeline = timeline,
            timelineTruncated = withTimeline && d.segments.Count > timeline.Count,
            timelineTotal = withTimeline ? d.segments.Count : 0,
            pairs = BuildPairs(d, 8),
            transitions = BuildTransitions(d, 8)
        };
    }

    private static List<CatOut> AggCats(IEnumerable<DayData> days)
    {
        var agg = new Dictionary<string, long>();
        foreach (var d in days)
            foreach (var kv in d.apps)
            {
                if (!agg.ContainsKey(kv.Value.category)) agg[kv.Value.category] = 0;
                agg[kv.Value.category] += kv.Value.seconds;
            }
        return agg.Where(kv => kv.Value > 0).OrderByDescending(kv => kv.Value)
            .Select(kv => new CatOut { id = kv.Key, label = CatLabel(kv.Key), seconds = kv.Value }).ToList();
    }

    private static List<AppOut> AggApps(IEnumerable<DayData> days, int top)
    {
        var map = new Dictionary<string, AppOut>(StringComparer.OrdinalIgnoreCase);
        foreach (var d in days)
            foreach (var kv in d.apps)
            {
                if (!map.TryGetValue(kv.Key, out var o))
                {
                    o = new AppOut { id = kv.Key, name = kv.Value.name, category = kv.Value.category };
                    map[kv.Key] = o;
                }
                o.seconds += kv.Value.seconds;
                o.launches += kv.Value.launches;
            }
        return map.Values.OrderByDescending(a => a.seconds).ThenBy(a => a.name).Take(top).ToList();
    }

    private static string BuildSnapshotJson() => BuildSnapshotJsonAt(DateTime.Now);

    private static string BuildSnapshotJsonAt(DateTime now)
    {
        lock (StateLock)
        {
            var bytes = BuildSnapshotBytesLocked(now, ExportMaxSegments);
            if (bytes.Length <= MaxSnapshotBytes) return Encoding.UTF8.GetString(bytes);

            // 时间线按实际 UTF-8 字节预算裁剪：二分找到能放进 120 KiB 的最大保留条数。
            int lo = 0, hi = ExportMaxSegments;
            byte[] best = null;
            while (lo <= hi)
            {
                int mid = (lo + hi) / 2;
                var candidate = BuildSnapshotBytesLocked(now, mid);
                if (candidate.Length <= MaxSnapshotBytes) { best = candidate; lo = mid + 1; }
                else hi = mid - 1;
            }
            if (best == null) best = BuildSnapshotBytesLocked(now, 0);
            return Encoding.UTF8.GetString(best);
        }
    }

    private static byte[] BuildSnapshotBytesLocked(DateTime now, int timelineLimit)
    {
        {
            var todayKey = now.ToString("yyyy-MM-dd");
            var day = GetDay(todayKey);
            var todayDate = now.Date;
            var todayTimeline = BuildTimeline(day, timelineLimit);

            var snap = new Snapshot
            {
                version = 2,
                collectorVersion = CollectorVersion,
                rulesUrl = string.IsNullOrEmpty(accessToken) ? null : "http://127.0.0.1:" + listenPort + "/t/" + accessToken + "/rules",
                day = todayKey,
                generatedAt = new DateTimeOffset(now).ToUnixTimeMilliseconds(),
                active = userActive,
                hour = now.Hour,
                minute = now.Minute,
                totalSeconds = day.activeSeconds,
                switches = day.switches,
                first = day.first,
                last = day.last,
                longestSessionSeconds = day.longestSessionSeconds,
                categories = BuildCats(day, true),
                apps = BuildApps(day, 8),
                timeline = todayTimeline,
                timelineTruncated = day.segments.Count > todayTimeline.Count,
                timelineTotal = day.segments.Count,
                pairs = BuildPairs(day, 8),
                transitions = BuildTransitions(day, 8),
                unknown = BuildUnknown(day, 8)
            };

            lock (switchTimes)
            {
                long nowSec = now.Ticks / TimeSpan.TicksPerSecond;
                TrimSwitchTimes(nowSec);
                snap.switchesLastHour = switchTimes.Count;
            }

            if (userActive && curApp != null && curId != null)
            {
                long since = curSessionStartUnixMs > 0
                    ? curSessionStartUnixMs
                    : snap.generatedAt - curSessionSeconds * 1000;
                snap.current = new CurrentOut
                {
                    id = curId, name = curApp.name, category = curApp.category,
                    seconds = curSessionSeconds, since = since
                };
            }

            // 昨天
            var yKey = todayDate.AddDays(-1).ToString("yyyy-MM-dd");
            if (store.days.TryGetValue(yKey, out var yd))
            {
                snap.yesterday = BuildDayOut(yd, true, true, timelineLimit);
                snap.yesterdaySeconds = yd.activeSeconds;
            }
            else
            {
                snap.yesterday = new DayOut { day = yKey };
                snap.yesterdaySeconds = 0;
            }

            // 昨日同刻累计（按小时分布：之前整点累加 + 当前小时按分钟数折算）
            long yToDate = 0;
            if (store.days.TryGetValue(yKey, out var yd2))
            {
                double acc = 0;
                foreach (var kv in yd2.apps)
                {
                    var hs = kv.Value.hourly ?? new int[24];
                    for (int h = 0; h < now.Hour && h < 24; h++) acc += hs[h];
                    if (now.Hour < 24) acc += hs[now.Hour] * (now.Minute / 60.0);
                }
                yToDate = (long)Math.Round(acc);
            }
            snap.yesterdayToDateSeconds = yToDate;

            // 前几天均值（不含今天）
            var prev = store.days.Where(kv => kv.Key != todayKey && kv.Value.activeSeconds > 30)
                .OrderByDescending(kv => kv.Key).Take(7).ToList();
            snap.weekAvgSeconds = prev.Count > 0 ? (long)prev.Average(kv => kv.Value.activeSeconds) : 0;
            snap.daysTracked = prev.Count;

            // 本周（周一起）
            int dow = ((int)todayDate.DayOfWeek + 6) % 7; // 周一=0
            var monday = todayDate.AddDays(-dow);
            var wd = new List<DayData>();
            var weekOut = new WeekOut { monday = monday.ToString("yyyy-MM-dd") };
            string[] wl = { "一", "二", "三", "四", "五", "六", "日" };
            for (int i = 0; i < 7; i++)
            {
                var dt = monday.AddDays(i);
                var key = dt.ToString("yyyy-MM-dd");
                long sec = 0;
                if (dt <= todayDate && store.days.TryGetValue(key, out var d))
                {
                    sec = d.activeSeconds;
                    if (sec > 0) wd.Add(d);
                }
                weekOut.days.Add(new DaySec { day = key, label = wl[i], seconds = sec });
                weekOut.totalSeconds += sec;
            }
            int elapsedWeekDays = dow + 1;
            weekOut.avgSeconds = weekOut.totalSeconds / Math.Max(1, elapsedWeekDays);
            long prevWeek = 0;
            long prevToDate = 0;
            for (int i = 0; i < 7; i++)
            {
                var key = monday.AddDays(-7 + i).ToString("yyyy-MM-dd");
                if (store.days.TryGetValue(key, out var pd))
                {
                    prevWeek += pd.activeSeconds;
                    if (i <= dow) prevToDate += pd.activeSeconds;
                }
            }
            weekOut.prevTotalSeconds = prevWeek;
            weekOut.prevToDateSeconds = prevToDate;
            weekOut.categories = AggCats(wd);
            weekOut.apps = AggApps(wd, 8);
            snap.week = weekOut;

            // 本月（1 号起）
            var first = new DateTime(todayDate.Year, todayDate.Month, 1);
            var md = new List<DayData>();
            var monthOut = new MonthOut { month = todayDate.ToString("yyyy-MM") };
            for (var dt = first; dt <= todayDate; dt = dt.AddDays(1))
            {
                var key = dt.ToString("yyyy-MM-dd");
                long sec = 0;
                if (store.days.TryGetValue(key, out var d))
                {
                    sec = d.activeSeconds;
                    if (sec > 0) { md.Add(d); if (sec > 60) monthOut.activeDays++; }
                }
                monthOut.days.Add(new DaySec { day = key, label = dt.Day.ToString(), seconds = sec });
                monthOut.totalSeconds += sec;
            }
            monthOut.avgSeconds = monthOut.totalSeconds / Math.Max(1, todayDate.Day);
            monthOut.categories = AggCats(md);
            monthOut.apps = AggApps(md, 8);
            snap.month = monthOut;

            return JsonSerializer.SerializeToUtf8Bytes(snap, JsonOpts);
        }
    }

    // ---------------- 本机 HTTP ----------------

    private static async Task ServeHttp(int port, CancellationToken ct)
    {
        TcpListener listener;
        try
        {
            listener = new TcpListener(IPAddress.Loopback, port);
            listener.Start();
            Log("http listening 127.0.0.1:" + port);
        }
        catch (Exception ex)
        {
            Log("http bind failed: " + ex.Message);
            return;
        }
        while (!ct.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await listener.AcceptTcpClientAsync(ct); }
            catch { break; }
            _ = Task.Run(() => HandleHttp(client));
        }
    }

    private static void HandleHttp(TcpClient client)
    {
        try
        {
            using (client)
            {
                var stream = client.GetStream();
                stream.ReadTimeout = 2000;
                stream.WriteTimeout = 2000;
                if (!TryReadHttpRequest(stream, out var method, out var target, out var headers, out var body,
                        out var errorStatus, out var errorBody))
                {
                    WriteResponse(stream, errorStatus, "text/plain; charset=utf-8", errorBody);
                    return;
                }
                method = method.ToUpperInvariant();

                // 1) 只接受预期的回环 Host，阻止 DNS rebinding 和其他 Host 头。
                if (!IsAllowedHost(headers))
                {
                    WriteJsonError(stream, "403 Forbidden", "forbidden_host");
                    return;
                }

                if (!target.StartsWith("/"))
                {
                    WriteJsonError(stream, "400 Bad Request", "bad_target");
                    return;
                }
                var pathOnly = target.Split('?')[0];
                if (pathOnly.Length > 1) pathOnly = pathOnly.TrimEnd('/');
                if (pathOnly.Length == 0) pathOnly = "/";

                if (pathOnly == "/ping")
                {
                    if (method != "GET") { MethodNotAllowed(stream, "GET"); return; }
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", "{\"ok\":true}");
                    return;
                }
                if (pathOnly == "/")
                {
                    if (method != "GET") { MethodNotAllowed(stream, "GET"); return; }
                    WriteResponse(stream, "200 OK", "text/html; charset=utf-8", LandingPage(), HtmlSecurityHeaders);
                    return;
                }

                var basePrefix = "/t/" + accessToken;
                bool hasToken = pathOnly == basePrefix || pathOnly.StartsWith(basePrefix + "/", StringComparison.Ordinal);
                if (!hasToken)
                {
                    if (pathOnly == "/today" || pathOnly == "/snapshot" || pathOnly == "/rules" || pathOnly == "/classify" || pathOnly == "/category" || pathOnly.StartsWith("/t/"))
                        WriteJsonError(stream, "401 Unauthorized", "unauthorized");
                    else
                        WriteJsonError(stream, "404 Not Found", "not_found");
                    return;
                }

                var sub = pathOnly.Length > basePrefix.Length ? pathOnly.Substring(basePrefix.Length) : "/";
                if (sub.Length > 1) sub = sub.TrimEnd('/');
                if (sub.Length == 0) sub = "/";

                if (sub == "/today" || sub == "/snapshot")
                {
                    if (method != "GET") { MethodNotAllowed(stream, "GET"); return; }
                    var json = BuildSnapshotJson();
                    WriteResponse(stream, "200 OK", "application/json; charset=utf-8", json);
                    return;
                }
                if (sub == "/rules")
                {
                    if (method != "GET") { MethodNotAllowed(stream, "GET"); return; }
                    WriteResponse(stream, "200 OK", "text/html; charset=utf-8", BuildRulesPage(), HtmlSecurityHeaders);
                    return;
                }
                if (sub == "/classify" || sub == "/category")
                {
                    if (method != "POST") { MethodNotAllowed(stream, "POST"); return; }
                    // 写入接口只依赖本机 32 位访问令牌 + 每次启动随机的会话级 CSRF 令牌。
                    // 不再校验 Origin / Referer / Sec-Fetch-Site：这些头会被浏览器隐私设置或扩展改写，
                    // 之前会把正常归类提交误判成 forbidden_origin（Issue #1）。
                    headers.TryGetValue("content-type", out var ctype);
                    if (ctype == null || !ctype.TrimStart().StartsWith("application/x-www-form-urlencoded", StringComparison.OrdinalIgnoreCase))
                    {
                        WriteHtmlError(stream, "415 Unsupported Media Type", "请求格式不支持", "归类操作需要使用表单 POST。", "rules");
                        return;
                    }
                    var form = ParseForm(body);
                    form.TryGetValue("csrf", out var csrf);
                    if (!FixedTimeEquals(csrf ?? "", csrfToken))
                    {
                        WriteHtmlError(stream, "403 Forbidden", "请求校验失败", "CSRF 校验未通过，请刷新归类页后重试。", "rules");
                        return;
                    }
                    var (html, ok, code) = sub == "/classify" ? HandleClassify(form) : HandleCategory(form);
                    WriteResponse(stream, code, "text/html; charset=utf-8", html, HtmlSecurityHeaders);
                    return;
                }

                WriteJsonError(stream, "404 Not Found", "not_found");
            }
        }
        catch { }
    }

    private static readonly string[] HtmlSecurityHeaders =
    {
        "X-Frame-Options: DENY",
        "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
    };

    private static bool TryReadHttpRequest(NetworkStream stream, out string method, out string target,
        out Dictionary<string, string> headers, out string body, out string errorStatus, out string errorBody)
    {
        method = target = body = null;
        headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        errorStatus = "400 Bad Request";
        errorBody = "bad request";
        var ms = new MemoryStream();
        var chunk = new byte[1024];
        int headerEnd = -1;
        while (headerEnd < 0)
        {
            if (ms.Length >= HttpMaxHeaderBytes)
            {
                errorStatus = "431 Request Header Fields Too Large";
                errorBody = "header too large";
                return false;
            }
            int n;
            try { n = stream.Read(chunk, 0, Math.Min(chunk.Length, HttpMaxHeaderBytes - (int)ms.Length)); }
            catch { return false; }
            if (n <= 0) break;
            ms.Write(chunk, 0, n);
            var arr = ms.GetBuffer();
            int len = (int)ms.Length;
            for (int i = 0; i + 3 < len; i++)
            {
                if (arr[i] == 13 && arr[i + 1] == 10 && arr[i + 2] == 13 && arr[i + 3] == 10)
                {
                    headerEnd = i;
                    break;
                }
            }
        }
        if (headerEnd < 0) { errorStatus = "400 Bad Request"; errorBody = "incomplete headers"; return false; }

        var headText = Encoding.ASCII.GetString(ms.GetBuffer(), 0, headerEnd);
        var lines = headText.Split("\r\n", StringSplitOptions.None);
        var first = lines[0].Split(' ');
        if (first.Length < 3 || string.IsNullOrWhiteSpace(first[0]) || string.IsNullOrWhiteSpace(first[1]))
        {
            errorStatus = "400 Bad Request";
            errorBody = "bad request line";
            return false;
        }
        method = first[0];
        target = first[1];
        for (int i = 1; i < lines.Length; i++)
        {
            var line = lines[i];
            if (line.Length == 0) continue;
            int c = line.IndexOf(':');
            if (c <= 0) continue;
            var key = line.Substring(0, c).Trim().ToLowerInvariant();
            var val = line.Substring(c + 1).Trim();
            headers[key] = val;
        }
        int contentLength = 0;
        if (headers.TryGetValue("content-length", out var cl))
        {
            if (!int.TryParse(cl, out contentLength) || contentLength < 0)
            {
                errorStatus = "400 Bad Request";
                errorBody = "bad content-length";
                return false;
            }
            if (contentLength > HttpMaxBodyBytes)
            {
                errorStatus = "413 Payload Too Large";
                errorBody = "body too large";
                return false;
            }
        }
        var bodyBytes = new byte[contentLength];
        int prefix = Math.Min(contentLength, Math.Max(0, (int)ms.Length - (headerEnd + 4)));
        if (prefix > 0) Array.Copy(ms.GetBuffer(), headerEnd + 4, bodyBytes, 0, prefix);
        int have = prefix;
        while (have < contentLength)
        {
            int n;
            try { n = stream.Read(bodyBytes, have, contentLength - have); }
            catch { n = 0; }
            if (n <= 0)
            {
                errorStatus = "400 Bad Request";
                errorBody = "incomplete body";
                return false;
            }
            have += n;
        }
        body = Encoding.UTF8.GetString(bodyBytes, 0, have);
        return true;
    }

    private static bool IsAllowedHost(Dictionary<string, string> headers)
    {
        if (!headers.TryGetValue("host", out var host) || string.IsNullOrWhiteSpace(host)) return false;
        host = host.Trim();
        return string.Equals(host, "127.0.0.1:" + listenPort, StringComparison.OrdinalIgnoreCase)
            || string.Equals(host, "localhost:" + listenPort, StringComparison.OrdinalIgnoreCase);
    }

    private static bool FixedTimeEquals(string a, string b)
    {
        if (a == null || b == null) return false;
        var ab = Encoding.UTF8.GetBytes(a);
        var bb = Encoding.UTF8.GetBytes(b);
        return ab.Length == bb.Length && CryptographicOperations.FixedTimeEquals(ab, bb);
    }

    private static void MethodNotAllowed(NetworkStream stream, string allow)
    {
        WriteResponse(stream, "405 Method Not Allowed", "application/json; charset=utf-8",
            "{\"error\":\"method_not_allowed\"}", "Allow: " + allow);
    }

    private static void WriteJsonError(NetworkStream stream, string status, string code)
    {
        WriteResponse(stream, status, "application/json; charset=utf-8", "{\"error\":\"" + code + "\"}");
    }

    private static void WriteHtmlError(NetworkStream stream, string status, string title, string message, string backTo)
    {
        var html = PageWrap("岛仔屏幕使用时间 · " + title,
            "<h1>" + Esc(title) + "</h1><div class=\"card\">" + Esc(message) +
            "</div><p><a href=\"" + Esc(backTo) + "\">返回</a></p>");
        WriteResponse(stream, status, "text/html; charset=utf-8", html, HtmlSecurityHeaders);
    }

    private static void WriteResponse(NetworkStream stream, string status, string contentType, string body, params string[] extraHeaders)
    {
        var bytes = Encoding.UTF8.GetBytes(body ?? "");
        var sb = new StringBuilder();
        sb.Append("HTTP/1.1 ").Append(status).Append("\r\n");
        sb.Append("Content-Type: ").Append(contentType).Append("\r\n");
        sb.Append("Content-Length: ").Append(bytes.Length).Append("\r\n");
        sb.Append("Cache-Control: no-store\r\n");
        sb.Append("X-Content-Type-Options: nosniff\r\n");
        sb.Append("Referrer-Policy: no-referrer\r\n");
        sb.Append("Connection: close\r\n");
        if (extraHeaders != null)
            foreach (var h in extraHeaders) sb.Append(h).Append("\r\n");
        sb.Append("\r\n");
        var hb = Encoding.ASCII.GetBytes(sb.ToString());
        try
        {
            stream.Write(hb, 0, hb.Length);
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush();
        }
        catch { }
    }

    // ---------------- 应用归类小页面（/rules、/classify） ----------------

    private static string Esc(string s) => (s ?? "").Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    private static string PageWrap(string title, string bodyHtml)
    {
        return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + Esc(title) + "</title><style>" +
               "body{margin:0;background:#111418;color:#e8eaed;font:15px/1.6 'Microsoft YaHei UI',system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:24px 16px}" +
               "h1{font-size:20px;margin:0 0 6px}h2{font-size:15px;margin:24px 0 4px;color:#cbd5e1}p.sub{color:#9aa4b2;margin:0 0 18px}.card{background:#1a1f26;border-radius:12px;padding:14px 16px;margin:10px 0}" +
               "form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0}input[type=text]{background:#0e1116;border:1px solid #2b323d;color:#e8eaed;border-radius:8px;padding:6px 10px;min-width:150px;font-size:15px}" +
               "select{background:#0e1116;border:1px solid #2b323d;color:#e8eaed;border-radius:8px;padding:6px 8px;min-width:110px;font-size:15px}" +
               "button{background:#243247;color:#cfe2ff;border:1px solid #34507a;border-radius:8px;padding:6px 12px;font-size:14px;cursor:pointer}button:hover{background:#2f4668}" +
               "a{color:#7fb3ff}.ok{color:#67d391}.dim{color:#9aa4b2;font-size:13px}</style></head><body><main>" + bodyHtml + "</main></body></html>";
    }

    private static string FormatSec(long sec)
    {
        if (sec < 60) return sec + " 秒";
        long h = sec / 3600, m = (sec % 3600) / 60;
        return h > 0 ? h + " 小时 " + m + " 分" : m + " 分钟";
    }

    private static string LandingPage()
    {
        return PageWrap("岛仔屏幕使用时间采集器",
            "<h1>采集器运行中</h1><p class=\"sub\">为了避免任意网页读取使用历史，数据接口和归类页都需要本机访问令牌。</p>" +
            "<div class=\"card\">请打开 <b>%LOCALAPPDATA%\\DaozaiScreenTime\\授权地址.txt</b>，或运行采集器目录里的「复制授权地址.cmd」：<br>" +
            "1. 数据源授权地址 → 填到岛仔插件「授权数据源」<br>" +
            "2. 应用归类页地址 → 填到插件设置「归类页地址」，也可直接在浏览器打开</div>");
    }

    private static string BuildRulesPage()
    {
        var sb = new StringBuilder();
        sb.Append("<h1>应用归类</h1><p class=\"sub\">保存成功前会同步写入 rules.json 与 history.json，不用重启采集器，立即重启也不会还原旧分类；改名、改分类会同步刷新今天以及本周 / 本月里已累计的时长。归类页带有本机访问令牌，请勿把地址发给他人。</p>");

        List<UnknownOut> unknown;
        List<(string id, string name, long seconds, string category)> known;
        List<KeyValuePair<string, string>> cats;
        try
        {
            lock (StateLock)
            {
                string todayKey = DateTime.Now.ToString("yyyy-MM-dd");
                var today = GetDay(todayKey);
                unknown = BuildUnknown(today, 30);
                known = new List<(string id, string name, long seconds, string category)>();
                foreach (var kv in today.apps)
                {
                    if (kv.Value.seconds <= 0 || !rules.ContainsKey(kv.Key)) continue;
                    known.Add((kv.Key, kv.Value.name, kv.Value.seconds, kv.Value.category));
                }
                known = known.OrderByDescending(x => x.seconds).ThenBy(x => x.name).Take(40).ToList();
                cats = OrderedCategoryIds().Select(id => new KeyValuePair<string, string>(id, CatLabel(id))).ToList();
            }
        }
        catch
        {
            unknown = new List<UnknownOut>();
            known = new List<(string id, string name, long seconds, string category)>();
            cats = DefaultCategoryDefs.Select(x => new KeyValuePair<string, string>(x.id, x.label)).ToList();
        }

        // 分类设置：改名 + 新增
        sb.Append("<h2>分类设置</h2><p class=\"dim\">可修改分类名称，或添加自己的分类（最多 12 个字）。改的是分类名称，应用已记录的数据不会丢。</p>");
        foreach (var c in cats)
        {
            sb.Append("<div class=\"card\"><form action=\"category\" method=\"post\">");
            sb.Append("<input type=\"hidden\" name=\"csrf\" value=\"" + Esc(csrfToken) + "\">");
            sb.Append("<input type=\"hidden\" name=\"op\" value=\"rename\">");
            sb.Append("<input type=\"hidden\" name=\"id\" value=\"" + Esc(c.Key) + "\">");
            sb.Append("<input type=\"text\" name=\"label\" value=\"" + Esc(c.Value) + "\" maxlength=\"12\" required title=\"分类显示名称，最多 12 个字\">");
            sb.Append("<button type=\"submit\">保存名称</button>");
            sb.Append("</form></div>");
        }
        sb.Append("<div class=\"card\"><form action=\"category\" method=\"post\">");
        sb.Append("<input type=\"hidden\" name=\"csrf\" value=\"" + Esc(csrfToken) + "\">");
        sb.Append("<input type=\"hidden\" name=\"op\" value=\"add\">");
        sb.Append("<input type=\"text\" name=\"label\" placeholder=\"新分类名称，例如：工程设计\" maxlength=\"12\" required>");
        sb.Append("<button type=\"submit\">添加分类</button>");
        sb.Append("<span class=\"dim\">添加后会出现在下面的下拉框和岛仔报表里</span>");
        sb.Append("</form></div>");

        // 未归类应用
        sb.Append("<h2>今天未归类的应用</h2>");
        if (unknown.Count == 0)
        {
            sb.Append("<div class=\"card ok\">今天没有未归类的应用。</div>");
        }
        else
        {
            foreach (var u in unknown)
            {
                sb.Append("<div class=\"card\"><form action=\"classify\" method=\"post\">");
                sb.Append("<input type=\"hidden\" name=\"csrf\" value=\"" + Esc(csrfToken) + "\">");
                sb.Append("<input type=\"hidden\" name=\"id\" value=\"" + Esc(u.id) + "\">");
                sb.Append("<input type=\"text\" name=\"name\" value=\"" + Esc(u.name) + "\" maxlength=\"40\" title=\"显示名称，可改成中文\">");
                sb.Append("<select name=\"cat\" required title=\"选择分类\"><option value=\"\" disabled selected>选择分类</option>");
                foreach (var c in cats)
                    sb.Append("<option value=\"" + Esc(c.Key) + "\">" + Esc(c.Value) + "</option>");
                sb.Append("</select>");
                sb.Append("<button type=\"submit\">保存归类</button>");
                sb.Append("<span class=\"dim\">" + Esc(u.id) + " · 今天 " + FormatSec(u.seconds) + "</span>");
                sb.Append("</form></div>");
            }
        }

        // 已归类应用：可调整分类或显示名
        sb.Append("<h2>今天已归类的应用</h2>");
        if (known.Count == 0)
        {
            sb.Append("<div class=\"card ok\">今天还没有已归类的应用。</div>");
        }
        else
        {
            sb.Append("<p class=\"dim\">在这里可以直接把已经归过类的应用改到其它分类，也可修改显示名称。</p>");
            foreach (var k in known)
            {
                sb.Append("<div class=\"card\"><form action=\"classify\" method=\"post\">");
                sb.Append("<input type=\"hidden\" name=\"csrf\" value=\"" + Esc(csrfToken) + "\">");
                sb.Append("<input type=\"hidden\" name=\"id\" value=\"" + Esc(k.id) + "\">");
                sb.Append("<input type=\"text\" name=\"name\" value=\"" + Esc(k.name) + "\" maxlength=\"40\" title=\"显示名称，可改成中文\">");
                sb.Append("<select name=\"cat\" required title=\"选择分类\">");
                foreach (var c in cats)
                {
                    bool selected = string.Equals(c.Key, k.category, StringComparison.OrdinalIgnoreCase);
                    sb.Append("<option value=\"" + Esc(c.Key) + "\"" + (selected ? " selected" : "") + ">" + Esc(c.Value) + "</option>");
                }
                sb.Append("</select>");
                sb.Append("<button type=\"submit\">更新分类</button>");
                sb.Append("<span class=\"dim\">" + Esc(k.id) + " · 今天 " + FormatSec(k.seconds) + "</span>");
                sb.Append("</form></div>");
            }
        }

        sb.Append("<p class=\"dim\"><a href=\"today\">查看今日数据</a></p>");
        return PageWrap("岛仔屏幕使用时间 · 应用归类", sb.ToString());
    }

    private static RulesFile ReadRulesFile()
    {
        var path = Path.Combine(dataDir, "rules.json");
        if (!File.Exists(path)) return null;
        try
        {
            return JsonSerializer.Deserialize<RulesFile>(File.ReadAllText(path), new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true,
                ReadCommentHandling = JsonCommentHandling.Skip,
                AllowTrailingCommas = true
            });
        }
        catch (Exception ex)
        {
            Log("read rules " + ex.Message);
            return null;
        }
    }

    private static Dictionary<string, string> SnapshotCategories()
    {
        var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var id in OrderedCategoryIds())
            if (categoryLabels.TryGetValue(id, out var label)) dict[id] = label;
        return dict;
    }

    private static RulesFile NewRulesFileFromMemoryLocked()
    {
        return new RulesFile
        {
            rules = rules.ToDictionary(kv => kv.Key, kv => new RuleEntry { name = kv.Value.name, category = kv.Value.category }, StringComparer.OrdinalIgnoreCase),
            exclude = exclude.ToList(),
            categories = SnapshotCategories()
        };
    }

    private static void SaveRulesCfgLocked(RulesFile cfg)
    {
        cfg.rules ??= new Dictionary<string, RuleEntry>();
        cfg.exclude ??= new List<string>();
        cfg.categories = SnapshotCategories();
        var opts = new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
        var tmp = Path.Combine(dataDir, "rules.json.tmp");
        try
        {
            File.WriteAllText(tmp, JsonSerializer.Serialize(cfg, opts), new UTF8Encoding(false));
            File.Move(tmp, Path.Combine(dataDir, "rules.json"), true);
        }
        catch
        {
            try { File.Delete(tmp); } catch { }
            throw;
        }
    }

    private static Dictionary<string, string> ParseForm(string body)
    {
        var res = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrEmpty(body)) return res;
        foreach (var seg in body.Split('&'))
        {
            int e = seg.IndexOf('=');
            if (e <= 0) continue;
            string k = Uri.UnescapeDataString(seg.Substring(0, e).Replace('+', ' '));
            string v = Uri.UnescapeDataString(seg.Substring(e + 1).Replace('+', ' '));
            res[k] = v;
        }
        return res;
    }

    private static bool ApplyRuleFieldsToHistoryLocked(string id, RuleEntry entry)
    {
        bool changed = false;
        // 同步重算所有保留日期的名称与分类，改完后今天、本周、本月立即一致。
        foreach (var day in store.days.Values)
        {
            foreach (var kv in day.apps)
            {
                if (!string.Equals(kv.Key, id, StringComparison.OrdinalIgnoreCase)) continue;
                if (kv.Value.name != entry.name) { kv.Value.name = entry.name; changed = true; }
                if (kv.Value.category != entry.category) { kv.Value.category = entry.category; changed = true; }
            }
        }
        if (curApp != null && string.Equals(curId, id, StringComparison.OrdinalIgnoreCase))
        {
            if (curApp.name != entry.name) { curApp.name = entry.name; changed = true; }
            if (curApp.category != entry.category) { curApp.category = entry.category; changed = true; }
        }
        return changed;
    }

    private static void ApplyRuleToHistoryLocked(string id, RuleEntry entry)
    {
        rules[id] = entry;
        ApplyRuleFieldsToHistoryLocked(id, entry);
    }

    private static bool ReapplySavedRulesToHistoryLocked()
    {
        bool changed = false;
        foreach (var kv in rules)
            if (ApplyRuleFieldsToHistoryLocked(kv.Key, kv.Value)) changed = true;
        return changed;
    }

    private static List<(AppData app, string name, string category)> CaptureRuleHistoryLocked(string id)
    {
        var backup = new List<(AppData app, string name, string category)>();
        foreach (var day in store.days.Values)
        {
            foreach (var kv in day.apps)
            {
                if (!string.Equals(kv.Key, id, StringComparison.OrdinalIgnoreCase)) continue;
                backup.Add((kv.Value, kv.Value.name, kv.Value.category));
            }
        }
        if (curApp != null && string.Equals(curId, id, StringComparison.OrdinalIgnoreCase))
            backup.Add((curApp, curApp.name, curApp.category));
        return backup;
    }

    private static void RestoreRuleHistoryLocked(List<(AppData app, string name, string category)> backup)
    {
        foreach (var item in backup)
        {
            item.app.name = item.name;
            item.app.category = item.category;
        }
    }

    private static RuleEntry CloneRule(RuleEntry entry) =>
        entry == null ? null : new RuleEntry { name = entry.name, category = entry.category };

    private static (string html, bool ok, string code) HandleClassify(Dictionary<string, string> q)
    {
        q.TryGetValue("id", out var rawId);
        q.TryGetValue("cat", out var cat);
        q.TryGetValue("name", out var rawName);
        string id = (rawId ?? "").Trim();
        cat = (cat ?? "").Trim().ToLowerInvariant();
        string name = (rawName ?? "").Trim();
        if (name.Length == 0) name = id;
        if (name.Length > 40) name = name.Substring(0, 40);
        if (id.Length == 0 || id.Length > 200 || id.Contains('|') || !categoryLabels.ContainsKey(cat))
            return (PageWrap("归类失败", "<h1>归类失败</h1><div class=\"card\">参数不完整或类别无效。<a href=\"rules\">返回</a></div>"), false, "400 Bad Request");

        var entry = new RuleEntry { name = name, category = cat };
        string err = null;
        lock (StateLock)
        {
            var cfg = ReadRulesFile() ?? NewRulesFileFromMemoryLocked();
            cfg.rules ??= new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase);
            cfg.rules = new Dictionary<string, RuleEntry>(cfg.rules, StringComparer.OrdinalIgnoreCase);
            bool hadDiskRule = cfg.rules.TryGetValue(id, out var diskRule);
            var oldDiskRule = CloneRule(diskRule);
            bool hadMemoryRule = rules.TryGetValue(id, out var memoryRule);
            var oldMemoryRule = CloneRule(memoryRule);
            cfg.rules[id] = entry;
            try
            {
                SaveRulesCfgLocked(cfg);
            }
            catch (Exception ex)
            {
                err = ex.Message;
            }

            if (err == null)
            {
                var historyBackup = CaptureRuleHistoryLocked(id);
                try
                {
                    ApplyRuleToHistoryLocked(id, entry);
                    // 口径统一：归类提交返回成功前，rules.json 与 history.json 都必须已落盘。
                    // 这样保存后立即停止 / 重启（不等 15 秒定期写盘）也不会还原旧分类。
                    WriteHistoryFileLocked();
                }
                catch (Exception ex)
                {
                    err = ex.Message;
                    RestoreRuleHistoryLocked(historyBackup);
                    if (hadMemoryRule) rules[id] = oldMemoryRule; else rules.Remove(id);
                    if (hadDiskRule) cfg.rules[id] = oldDiskRule; else cfg.rules.Remove(id);
                    try { SaveRulesCfgLocked(cfg); }
                    catch (Exception rollbackEx) { Log("rollback rules " + rollbackEx.Message); }
                }
            }
        }
        if (err != null)
            return (PageWrap("保存失败", "<h1>保存失败</h1><div class=\"card\">" + Esc(err) + "</div><p><a href=\"rules\">返回</a></p>"), false, "500 Internal Server Error");

        string label = CatLabel(cat);
        string html = PageWrap("归类成功", "<h1>已归类：<span class=\"ok\">" + Esc(name) + " → " + Esc(label) + "</span></h1>" +
            "<p class=\"sub\">已写入 rules.json 与 history.json，今天以及本周 / 本月里已累计的该应用时长都会同步到「" + Esc(label) + "」，立即重启采集器也不会还原旧分类。</p>" +
            "<p><a href=\"rules\">继续归类其它应用</a> · <a href=\"today\">查看今日数据</a></p>");
        return (html, true, "200 OK");
    }

    private static bool CategoryLabelExistsLocked(string label, string exceptId)
    {
        foreach (var kv in categoryLabels)
        {
            if (exceptId != null && string.Equals(kv.Key, exceptId, StringComparison.OrdinalIgnoreCase)) continue;
            if (string.Equals(kv.Value, label, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    private static string NextCategoryIdLocked()
    {
        for (int n = 1; n < 100000; n++)
        {
            string id = "custom_" + n;
            bool used = categoryLabels.ContainsKey(id)
                || rules.Values.Any(r => string.Equals(r.category, id, StringComparison.OrdinalIgnoreCase));
            if (!used)
            {
                foreach (var day in store.days.Values)
                {
                    if (day.apps.Values.Any(a => string.Equals(a.category, id, StringComparison.OrdinalIgnoreCase)))
                    {
                        used = true;
                        break;
                    }
                }
            }
            if (!used) return id;
        }
        return "custom_" + Guid.NewGuid().ToString("N").Substring(0, 8);
    }

    private static (string html, bool ok, string code) HandleCategory(Dictionary<string, string> q)
    {
        q.TryGetValue("op", out var rawOp);
        q.TryGetValue("id", out var rawId);
        q.TryGetValue("label", out var rawLabel);
        string op = (rawOp ?? "").Trim().ToLowerInvariant();
        string id = (rawId ?? "").Trim().ToLowerInvariant();
        string label = CleanCategoryLabel(rawLabel);

        if (label.Length == 0)
            return (PageWrap("分类保存失败", "<h1>分类保存失败</h1><div class=\"card\">分类名称不能为空。<a href=\"rules\">返回</a></div>"), false, "400 Bad Request");

        string err = null;
        string status = "400 Bad Request";
        string displayId = id;
        lock (StateLock)
        {
            string oldLabel = null;
            bool added = false;
            if (op == "add")
            {
                if (CategoryLabelExistsLocked(label, null))
                    err = "已经有同名分类，换一个名称吧。";
                else
                {
                    displayId = NextCategoryIdLocked();
                    categoryLabels[displayId] = label;
                    added = true;
                }
            }
            else if (op == "rename")
            {
                if (!IsValidCategoryId(id) || !categoryLabels.ContainsKey(id))
                    err = "要改名的分类不存在。";
                else if (CategoryLabelExistsLocked(label, id))
                    err = "已经有同名分类，换一个名称吧。";
                else
                {
                    oldLabel = categoryLabels[id];
                    categoryLabels[id] = label;
                }
            }
            else
                err = "不支持的分类操作。";

            if (err == null)
            {
                try
                {
                    var cfg = ReadRulesFile() ?? NewRulesFileFromMemoryLocked();
                    SaveRulesCfgLocked(cfg);
                }
                catch (Exception ex)
                {
                    err = ex.Message;
                    status = "500 Internal Server Error";
                    if (added) categoryLabels.Remove(displayId);
                    else if (oldLabel != null) categoryLabels[id] = oldLabel;
                }
            }
        }

        if (err != null)
            return (PageWrap("分类保存失败", "<h1>分类保存失败</h1><div class=\"card\">" + Esc(err) + "</div><p><a href=\"rules\">返回</a></p>"), false, status);

        string html = PageWrap("分类已保存", "<h1>分类已保存：<span class=\"ok\">" + Esc(label) + "</span></h1>" +
            "<p class=\"sub\">已写入 rules.json；改名或新增后，采集器快照和岛仔报表会立即使用新的分类名称。现在可以回到归类页把应用放进这个分类。</p>" +
            "<p><a href=\"rules\">返回归类页</a> · <a href=\"today\">查看今日数据</a></p>");
        return (html, true, "200 OK");
    }

    // ---------------- 自测（--self-test） ----------------

    private static void ResetTestState()
    {
        ResetCategoryLabels();
        store = new Store();
        rules = new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase);
        exclude = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        curId = null;
        curApp = null;
        curSessionSeconds = 0;
        curDaySessionSeconds = 0;
        curSessionStartUnixMs = 0;
        userActive = false;
        curSeg = null;
        curDayKey = "";
        curSegDayKey = "";
        switchTimes.Clear();
    }

    private static void AssertTest(bool cond, string name)
    {
        if (!cond) throw new Exception("assert failed: " + name);
    }

    private static void SetSelfTestDataDir(string dir)
    {
        Directory.CreateDirectory(dir);
        dataDir = dir;
        historyPath = Path.Combine(dir, "history.json");
        logPath = Path.Combine(dir, "collector.log");
        accessTokenPath = Path.Combine(dir, "access-token.txt");
        urlsPath = Path.Combine(dir, "授权地址.txt");
    }

    private static int RunSelfTest()
    {
        string tempRoot = null;
        try
        {
            // 1) 23:59:59 -> 00:00:00 同一应用不切换：两天统计各自准确，连续会话时长不丢
            ResetTestState();
            rules["Code"] = new RuleEntry { name = "VS Code", category = "code" };
            var t1 = new DateTime(2026, 12, 23, 23, 59, 59);
            var t2 = new DateTime(2026, 12, 24, 0, 0, 0);
            ApplySampleLocked(t1, "Code", false);
            ApplySampleLocked(t2, "Code", false);
            var d1 = store.days["2026-12-23"];
            var d2 = store.days["2026-12-24"];
            AssertTest(d1.activeSeconds == 1 && d2.activeSeconds == 1, "midnight totals");
            AssertTest(d1.apps["Code"].seconds == 1 && d2.apps["Code"].seconds == 1, "midnight app seconds");
            AssertTest(d2.apps["Code"].hourly[0] == 1, "midnight hourly");
            AssertTest(d1.segments.Count == 1 && d2.segments.Count == 1 && d2.segments[0].start == 0, "midnight segment");
            AssertTest(!ReferenceEquals(curApp, d1.apps["Code"]) && ReferenceEquals(curApp, d2.apps["Code"]), "midnight current app");
            AssertTest(d1.longestSessionSeconds == 1 && d2.longestSessionSeconds == 1, "midnight daily longest");
            AssertTest(curSessionSeconds == 2 && curDaySessionSeconds == 1, "midnight session continues");

            // 1b) 昨天连续 3600 秒、跨午夜今天 1 秒：今日最长必须为 1 秒，连续会话仍为 3601 秒
            ResetTestState();
            rules["Code"] = new RuleEntry { name = "VS Code", category = "code" };
            var s1 = new DateTime(2026, 12, 23, 23, 0, 0);
            for (int i = 0; i < 3600; i++)
                ApplySampleLocked(s1.AddSeconds(i), "Code", false);
            ApplySampleLocked(new DateTime(2026, 12, 24, 0, 0, 0), "Code", false);
            var l1 = store.days["2026-12-23"];
            var l2 = store.days["2026-12-24"];
            AssertTest(l1.activeSeconds == 3600 && l1.longestSessionSeconds == 3600, "midnight long yesterday total/longest");
            AssertTest(l2.activeSeconds == 1 && l2.longestSessionSeconds == 1, "midnight long today total/longest");
            AssertTest(curSessionSeconds == 3601 && curDaySessionSeconds == 1, "midnight long continuous vs day session");

            // 2) 90 天保留在持续运行中生效
            ResetTestState();
            var baseDate = new DateTime(2026, 12, 24);
            for (int i = 0; i < 100; i++)
            {
                var key = baseDate.AddDays(-i).ToString("yyyy-MM-dd");
                store.days[key] = new DayData { day = key };
            }
            PruneHistoryLocked(baseDate);
            AssertTest(store.days.Count == MaxHistoryDays, "prune count");
            AssertTest(store.days.ContainsKey(baseDate.AddDays(-(MaxHistoryDays - 1)).ToString("yyyy-MM-dd")), "prune keeps 90th");
            AssertTest(!store.days.ContainsKey(baseDate.AddDays(-MaxHistoryDays).ToString("yyyy-MM-dd")), "prune drops 91st");

            // 3) 时间线达到 2000 段后保留最近记录
            ResetTestState();
            rules["A"] = new RuleEntry { name = "A", category = "work" };
            rules["B"] = new RuleEntry { name = "B", category = "fun" };
            var dayStart = new DateTime(2026, 12, 24, 0, 0, 0);
            for (int i = 0; i < 2005; i++)
                ApplySampleLocked(dayStart.AddSeconds(i), i % 2 == 0 ? "A" : "B", false);
            var capped = store.days["2026-12-24"];
            AssertTest(capped.segments.Count == MaxSegmentsPerDay, "timeline capped");
            AssertTest(capped.segments[0].start == 5, "timeline drops oldest");
            AssertTest(capped.segments[^1].start == 2004 && capped.segments[^1].id == "A", "timeline keeps latest");

            // 4) 两天各 480 个长中文名片段：按实际 UTF-8 字节裁剪到 120 KiB 内并标记截断
            ResetTestState();
            var longName = new string('测', 40);
            rules["TestApp"] = new RuleEntry { name = longName, category = "work" };
            var snapNow = new DateTime(2026, 12, 24, 23, 0, 0);
            foreach (var key in new[] { "2026-12-23", "2026-12-24" })
            {
                var dd = new DayData { day = key, activeSeconds = 86400 };
                dd.apps["TestApp"] = new AppData { name = longName, category = "work", seconds = 86400, launches = 1 };
                for (int i = 0; i < 480; i++)
                    dd.segments.Add(new Segment { id = "TestApp", start = i * 180, dur = 180 });
                store.days[key] = dd;
            }
            var snapJson = BuildSnapshotJsonAt(snapNow);
            var snapBytes = Encoding.UTF8.GetByteCount(snapJson);
            AssertTest(snapBytes <= MaxSnapshotBytes, "snapshot bytes <= 120KiB: " + snapBytes);
            using (var doc = JsonDocument.Parse(snapJson))
            {
                var root = doc.RootElement;
                AssertTest(root.GetProperty("timelineTruncated").GetBoolean(), "today timeline truncated flag");
                AssertTest(root.GetProperty("timeline").GetArrayLength() > 0, "today timeline remains");
                var y = root.GetProperty("yesterday");
                AssertTest(y.GetProperty("timelineTruncated").GetBoolean(), "yesterday timeline truncated flag");
                AssertTest(y.GetProperty("timeline").GetArrayLength() > 0, "yesterday timeline remains");
                AssertTest(y.GetProperty("timelineTotal").GetInt32() == 480, "yesterday timeline total");
            }

            // 5) 新增分类 / 自定义名称 / 已归类应用改类和改名，历史各天一致
            ResetTestState();
            AssertTest(CleanCategoryLabel("  工程  设计  ") == "工程 设计", "category label normalize");
            AssertTest(NextCategoryIdLocked() == "custom_1", "next category id");
            var catY = new DayData { day = "2026-12-23", activeSeconds = 120 };
            catY.apps["AutoCAD"] = new AppData { name = "AutoCAD", category = "work", seconds = 120 };
            var catT = new DayData { day = "2026-12-24", activeSeconds = 300 };
            catT.apps["AutoCAD"] = new AppData { name = "AutoCAD", category = "work", seconds = 300 };
            store.days["2026-12-23"] = catY;
            store.days["2026-12-24"] = catT;
            rules["AutoCAD"] = new RuleEntry { name = "AutoCAD", category = "work" };

            ApplyRuleToHistoryLocked("AutoCAD", new RuleEntry { name = "CAD", category = "design" });
            AssertTest(catY.apps["AutoCAD"].category == "design" && catY.apps["AutoCAD"].name == "CAD", "reclassify yesterday");
            AssertTest(catT.apps["AutoCAD"].category == "design" && catT.apps["AutoCAD"].name == "CAD", "reclassify today");
            var designCats = AggCats(new[] { catY, catT });
            AssertTest(designCats.Count == 1 && designCats[0].id == "design" && designCats[0].label == "设计" && designCats[0].seconds == 420, "reclassify aggregate");

            categoryLabels["custom_1"] = "工程设计";
            ApplyRuleToHistoryLocked("AutoCAD", new RuleEntry { name = "AutoCAD 2026", category = "custom_1" });
            var customCats = BuildCats(catT, false);
            AssertTest(customCats.Count == 1 && customCats[0].id == "custom_1" && customCats[0].label == "工程设计", "custom category label");
            categoryLabels["custom_1"] = "CAD 设计";
            AssertTest(BuildCats(catT, false)[0].label == "CAD 设计", "rename category label");
            using (var catDoc = JsonDocument.Parse(BuildSnapshotJsonAt(new DateTime(2026, 12, 24, 12, 0, 0))))
            {
                var custom = catDoc.RootElement.GetProperty("categories").EnumerateArray()
                    .FirstOrDefault(c => c.GetProperty("id").GetString() == "custom_1");
                AssertTest(custom.ValueKind == JsonValueKind.Object && custom.GetProperty("label").GetString() == "CAD 设计", "custom category snapshot");
            }

            // 6) 归类保存后不等 15 秒立即停止 / 重启：rules.json 与 history.json 都已在返回 200 前落盘；
            //    同时验证启动时按已保存规则重套历史，今天 / 昨天 / 月报的名称、分类、时长一致。
            tempRoot = Path.Combine(Path.GetTempPath(), "DaozaiScreenTime-selftest-" + Guid.NewGuid().ToString("N"));
            var restartDir = Path.Combine(tempRoot, "restart");
            SetSelfTestDataDir(restartDir);
            ResetTestState();
            var testNow = new DateTime(DateTime.Now.Year, DateTime.Now.Month, 15, 12, 0, 0);
            var todayKey = testNow.ToString("yyyy-MM-dd");
            var yesterdayKey = testNow.Date.AddDays(-1).ToString("yyyy-MM-dd");
            SaveRulesCfgLocked(new RulesFile
            {
                rules = new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new RuleEntry { name = "TestCAD", category = "work" }
                }
            });
            store.days[yesterdayKey] = new DayData
            {
                day = yesterdayKey,
                activeSeconds = 120,
                apps = new Dictionary<string, AppData>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new AppData { name = "TestCAD", category = "work", seconds = 120, hourly = new int[24] }
                }
            };
            store.days[todayKey] = new DayData
            {
                day = todayKey,
                activeSeconds = 120,
                apps = new Dictionary<string, AppData>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new AppData { name = "TestCAD", category = "work", seconds = 120, hourly = new int[24] }
                }
            };
            WriteHistoryFileLocked();
            LoadRules();
            LoadHistory();

            var classifyRes = HandleClassify(new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["id"] = "TestCAD", ["cat"] = "design", ["name"] = "TestCAD 2026"
            });
            AssertTest(classifyRes.ok && classifyRes.code == "200 OK", "restart classify returns 200");

            var diskRules = JsonSerializer.Deserialize<RulesFile>(File.ReadAllText(Path.Combine(restartDir, "rules.json"))) ?? new RulesFile();
            var diskHistory = JsonSerializer.Deserialize<Store>(File.ReadAllText(historyPath)) ?? new Store();
            AssertTest(diskRules.rules["TestCAD"].category == "design" && diskRules.rules["TestCAD"].name == "TestCAD 2026", "restart rules saved before 200");
            AssertTest(diskHistory.days[yesterdayKey].apps["TestCAD"].category == "design"
                && diskHistory.days[todayKey].apps["TestCAD"].category == "design"
                && diskHistory.days[yesterdayKey].apps["TestCAD"].seconds == 120
                && diskHistory.days[todayKey].apps["TestCAD"].seconds == 120, "restart history saved before 200");

            // 不等 15 秒：立刻丢掉内存，模拟 taskkill /f 后重新启动并读取磁盘。
            ResetTestState();
            LoadRules();
            LoadHistory();
            ReapplySavedRulesToHistoryLocked();
            using (var restartDoc = JsonDocument.Parse(BuildSnapshotJsonAt(testNow)))
            {
                var rr = restartDoc.RootElement;
                var todayApp = rr.GetProperty("apps").EnumerateArray().First(a => a.GetProperty("id").GetString() == "TestCAD");
                var yesterdayApp = rr.GetProperty("yesterday").GetProperty("apps").EnumerateArray().First(a => a.GetProperty("id").GetString() == "TestCAD");
                var month = rr.GetProperty("month");
                var monthApp = month.GetProperty("apps").EnumerateArray().First(a => a.GetProperty("id").GetString() == "TestCAD");
                AssertTest(todayApp.GetProperty("name").GetString() == "TestCAD 2026" && todayApp.GetProperty("category").GetString() == "design" && todayApp.GetProperty("seconds").GetInt64() == 120, "restart today consistent");
                AssertTest(yesterdayApp.GetProperty("name").GetString() == "TestCAD 2026" && yesterdayApp.GetProperty("category").GetString() == "design" && yesterdayApp.GetProperty("seconds").GetInt64() == 120, "restart yesterday consistent");
                AssertTest(month.GetProperty("totalSeconds").GetInt64() == 240 && monthApp.GetProperty("seconds").GetInt64() == 240 && monthApp.GetProperty("category").GetString() == "design", "restart month consistent");
                var monthCat = month.GetProperty("categories").EnumerateArray().First(c => c.GetProperty("id").GetString() == "design");
                AssertTest(monthCat.GetProperty("seconds").GetInt64() == 240, "restart month category seconds");
            }

            // 6b) 旧版本可能遗留下“rules.json 已改、history.json 还是旧分类”的磁盘状态：
            //     启动时按已保存规则重套历史也应恢复一致，并修复磁盘。
            var staleDir = Path.Combine(tempRoot, "stale");
            SetSelfTestDataDir(staleDir);
            ResetTestState();
            SaveRulesCfgLocked(new RulesFile
            {
                rules = new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new RuleEntry { name = "TestCAD 2026", category = "design" }
                }
            });
            store.days[todayKey] = new DayData
            {
                day = todayKey,
                activeSeconds = 120,
                apps = new Dictionary<string, AppData>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new AppData { name = "TestCAD", category = "work", seconds = 120, hourly = new int[24] }
                }
            };
            WriteHistoryFileLocked();
            ResetTestState();
            LoadRules();
            LoadHistory();
            AssertTest(ReapplySavedRulesToHistoryLocked(), "startup reapply fixes stale history");
            AssertTest(store.days[todayKey].apps["TestCAD"].category == "design"
                && store.days[todayKey].apps["TestCAD"].name == "TestCAD 2026", "startup reapply values");

            // 7) 存储失败不得回报成功：rules.json 写入失败，或 history.json 写入失败，都应返回 500 并回滚内存 / 磁盘。
            var failRulesDir = Path.Combine(tempRoot, "fail-rules");
            SetSelfTestDataDir(failRulesDir);
            ResetTestState();
            rules["TestCAD"] = new RuleEntry { name = "TestCAD", category = "work" };
            store.days[todayKey] = new DayData
            {
                day = todayKey,
                activeSeconds = 120,
                apps = new Dictionary<string, AppData>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new AppData { name = "TestCAD", category = "work", seconds = 120, hourly = new int[24] }
                }
            };
            Directory.CreateDirectory(Path.Combine(failRulesDir, "rules.json"));
            var failRulesRes = HandleClassify(new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["id"] = "TestCAD", ["cat"] = "design", ["name"] = "TestCAD 2026"
            });
            AssertTest(!failRulesRes.ok && failRulesRes.code == "500 Internal Server Error", "rules save failure returns 500");
            AssertTest(store.days[todayKey].apps["TestCAD"].category == "work" && rules["TestCAD"].category == "work", "rules save failure keeps memory");

            var failHistoryDir = Path.Combine(tempRoot, "fail-history");
            SetSelfTestDataDir(failHistoryDir);
            ResetTestState();
            SaveRulesCfgLocked(new RulesFile
            {
                rules = new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new RuleEntry { name = "TestCAD", category = "work" }
                }
            });
            LoadRules();
            store.days[todayKey] = new DayData
            {
                day = todayKey,
                activeSeconds = 120,
                apps = new Dictionary<string, AppData>(StringComparer.OrdinalIgnoreCase)
                {
                    ["TestCAD"] = new AppData { name = "TestCAD", category = "work", seconds = 120, hourly = new int[24] }
                }
            };
            var blockHistory = Path.Combine(failHistoryDir, "history-block");
            Directory.CreateDirectory(blockHistory);
            historyPath = blockHistory;
            var failHistoryRes = HandleClassify(new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["id"] = "TestCAD", ["cat"] = "design", ["name"] = "TestCAD 2026"
            });
            AssertTest(!failHistoryRes.ok && failHistoryRes.code == "500 Internal Server Error", "history save failure returns 500");
            AssertTest(store.days[todayKey].apps["TestCAD"].category == "work" && store.days[todayKey].apps["TestCAD"].name == "TestCAD", "history save failure rolls back history memory");
            AssertTest(rules["TestCAD"].category == "work" && rules["TestCAD"].name == "TestCAD", "history save failure rolls back rule memory");
            var rulesAfterHistoryFail = JsonSerializer.Deserialize<RulesFile>(File.ReadAllText(Path.Combine(failHistoryDir, "rules.json"))) ?? new RulesFile();
            AssertTest(rulesAfterHistoryFail.rules["TestCAD"].category == "work" && rulesAfterHistoryFail.rules["TestCAD"].name == "TestCAD", "history save failure rolls back rules file");
            AssertTest(!File.Exists(historyPath + ".tmp"), "history failure cleans temp file");

            Console.WriteLine("self-test passed: midnight, daily-longest, prune, timeline-cap, snapshot-size, categories, restart-persistence, save-failure");
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("self-test failed: " + ex.Message);
            return 1;
        }
        finally
        {
            if (tempRoot != null)
            {
                try { Directory.Delete(tempRoot, true); } catch { }
            }
        }
    }

    // ---------------- 日志 ----------------

    private static void Log(string msg)
    {
        try
        {
            File.AppendAllText(logPath, DateTime.Now.ToString("MM-dd HH:mm:ss ") + msg + Environment.NewLine, new UTF8Encoding(false));
        }
        catch { }
    }

    private static void TrimLog()
    {
        try
        {
            if (File.Exists(logPath) && new FileInfo(logPath).Length > 256 * 1024)
                File.Delete(logPath);
        }
        catch { }
    }
}