using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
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
}

internal sealed class Snapshot
{
    public int version { get; set; } = 2;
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
    public List<PairOut> pairs { get; set; } = new();
    public List<TransitionOut> transitions { get; set; } = new();
    public List<UnknownOut> unknown { get; set; } = new();
    public DayOut yesterday { get; set; }
    public WeekOut week { get; set; }
    public MonthOut month { get; set; }
}

internal static class Program
{
    private const string MutexName = "Local\\DaozaiScreenTimeCollector";
    private const int MaxSegmentsPerDay = 2000;
    private const int ExportMaxSegments = 480;
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static readonly Dictionary<string, string> CategoryLabels = new()
    {
        ["work"] = "工作", ["code"] = "开发", ["comm"] = "沟通",
        ["browser"] = "浏览", ["fun"] = "娱乐", ["tool"] = "工具", ["other"] = "其他"
    };

    private static string dataDir;
    private static string historyPath;
    private static string logPath;

    private static Store store = new();
    private static Dictionary<string, RuleEntry> rules = new(StringComparer.OrdinalIgnoreCase);
    private static HashSet<string> exclude = new(StringComparer.OrdinalIgnoreCase);

    private static string curId;
    private static AppData curApp;
    private static long curSessionSeconds;
    private static bool userActive;
    private static Segment curSeg;
    private static int curSegDayStamp;
    private static readonly Queue<long> switchTimes = new();

    private static readonly object SnapshotLock = new();
    private static readonly object RulesLock = new();

    private static int Main(string[] args)
    {
        int port = 18765;
        int idleLimit = 180;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--port" && i + 1 < args.Length) int.TryParse(args[i + 1], out port);
            if (args[i] == "--idle" && i + 1 < args.Length) int.TryParse(args[i + 1], out idleLimit);
        }
        if (port < 1 || port > 65535) port = 18765;
        if (idleLimit < 30 || idleLimit > 3600) idleLimit = 180;

        using var mutex = new Mutex(true, MutexName, out bool created);
        if (!created) return 0;

        dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DaozaiScreenTime");
        Directory.CreateDirectory(dataDir);
        historyPath = Path.Combine(dataDir, "history.json");
        logPath = Path.Combine(dataDir, "collector.log");
        TrimLog();

        try
        {
            LoadRules();
            LoadHistory();
            Log($"start port={port} idleLimit={idleLimit}s");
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
      "exclude": [
        "LockApp", "LogonUI", "ShellExperienceHost", "StartMenuExperienceHost",
        "SearchHost", "SearchUI", "ApplicationFrameHost", "TextInputHost",
        "ScreenClippingHost", "DaozaiScreenTime", "conhost", "dllhost",
        "sihost", "taskhostw", "rundll32", "WmiPrvSE", "SystemSettingsBroker"
      ]
    }
    """;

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
        rules = new Dictionary<string, RuleEntry>(StringComparer.OrdinalIgnoreCase);
        foreach (var kv in cfg.rules) rules[kv.Key] = kv.Value ?? new RuleEntry();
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
        if (store.days.Count > 90)
        {
            foreach (var key in store.days.Keys.OrderBy(k => k).Take(store.days.Count - 90).ToList())
                store.days.Remove(key);
        }
    }

    private static void SaveHistory()
    {
        try
        {
            var tmp = historyPath + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(store, JsonOpts), new UTF8Encoding(false));
            File.Move(tmp, historyPath, true);
        }
        catch (Exception ex) { Log("save " + ex.Message); }
    }

    private static DayData GetDay(string day)
    {
        if (!store.days.TryGetValue(day, out var d))
        {
            d = new DayData { day = day };
            store.days[day] = d;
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
        var day = GetDay(now.ToString("yyyy-MM-dd"));

        string proc = GetForegroundProcessName();
        bool idle = IsIdle(idleLimit);
        bool excluded = false;
        lock (RulesLock) { excluded = proc != null && exclude.Contains(proc); }
        if (excluded) proc = null;

        if (proc == null || idle)
        {
            userActive = false;
            if (curId != null)
            {
                curId = null;
                curApp = null;
                curSessionSeconds = 0;
                curSeg = null;
            }
            return;
        }

        userActive = true;
        if (!string.Equals(curId, proc, StringComparison.OrdinalIgnoreCase))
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
            RuleEntry r = null;
            lock (RulesLock) { rules.TryGetValue(proc, out r); }
            if (r == null)
                r = new RuleEntry { name = proc, category = "other" };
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
            curApp = app;
            curSessionSeconds = 0;
            curSeg = null;
            app.launches++;
        }

        curApp.seconds++;
        curApp.hourly[now.Hour]++;
        curSessionSeconds++;
        day.activeSeconds++;
        if (curSessionSeconds > day.longestSessionSeconds) day.longestSessionSeconds = curSessionSeconds;
        if (string.IsNullOrEmpty(day.first)) day.first = now.ToString("HH:mm");
        day.last = now.ToString("HH:mm");

        // 时间线片段：秒偏移从当天 00:00 起算，相邻同一程序合并
        int secOfDay = (int)(now - now.Date).TotalSeconds;
        int stamp = now.DayOfYear;
        if (curSeg != null && curSegDayStamp == stamp && curSeg.start + curSeg.dur == secOfDay)
        {
            curSeg.dur++;
        }
        else if (day.segments.Count < MaxSegmentsPerDay)
        {
            curSeg = new Segment { id = proc, start = secOfDay, dur = 1 };
            curSegDayStamp = stamp;
            day.segments.Add(curSeg);
        }
        else
        {
            curSeg = null;
        }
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

    private static string CatLabel(string id) => CategoryLabels.TryGetValue(id, out var l) ? l : id;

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

    private static List<SegOut> BuildTimeline(DayData d)
    {
        var src = d.segments;
        int skip = Math.Max(0, src.Count - ExportMaxSegments);
        var list = new List<SegOut>(Math.Min(src.Count, ExportMaxSegments));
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
        HashSet<string> known;
        lock (RulesLock) { known = new HashSet<string>(rules.Keys, StringComparer.OrdinalIgnoreCase); }
        foreach (var kv in d.apps)
        {
            if (kv.Value.seconds < 30) continue; // 忽略一闪而过的系统小窗，减少噪音
            if (known.Contains(kv.Key)) continue;
            list.Add(new UnknownOut { id = kv.Key, name = kv.Value.name, seconds = kv.Value.seconds });
        }
        return list.OrderByDescending(u => u.seconds).Take(top).ToList();
    }

    private static DayOut BuildDayOut(DayData d, bool withHourly, bool withTimeline)
    {
        return new DayOut
        {
            day = d.day, totalSeconds = d.activeSeconds, switches = d.switches,
            longestSessionSeconds = d.longestSessionSeconds, first = d.first, last = d.last,
            categories = BuildCats(d, withHourly), apps = BuildApps(d, 8),
            timeline = withTimeline ? BuildTimeline(d) : new List<SegOut>(),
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

    private static string BuildSnapshotJson()
    {
        lock (SnapshotLock)
        {
            var now = DateTime.Now;
            var todayKey = now.ToString("yyyy-MM-dd");
            var day = GetDay(todayKey);
            var todayDate = now.Date;

            var snap = new Snapshot
            {
                version = 2,
                day = todayKey,
                generatedAt = DateTimeOffset.Now.ToUnixTimeMilliseconds(),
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
                timeline = BuildTimeline(day),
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
                snap.current = new CurrentOut
                {
                    id = curId, name = curApp.name, category = curApp.category, seconds = curSessionSeconds
                };
            }

            // 昨天
            var yKey = todayDate.AddDays(-1).ToString("yyyy-MM-dd");
            if (store.days.TryGetValue(yKey, out var yd))
            {
                snap.yesterday = BuildDayOut(yd, true, true);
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

            return JsonSerializer.Serialize(snap, JsonOpts);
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
                var buf = new byte[2048];
                int n = 0;
                try { n = stream.Read(buf, 0, buf.Length); } catch { return; }
                var req = Encoding.ASCII.GetString(buf, 0, n);
                var firstLine = req.Split('\n')[0].Trim();
                string path = "/";
                var parts = firstLine.Split(' ');
                if (parts.Length >= 2) path = parts[1];
                var pathOnly = path.Split('?')[0].TrimEnd('/').ToLowerInvariant();
                if (pathOnly == "") pathOnly = "/today";

                string code = "200 OK";
                string body;
                string contentType = "application/json; charset=utf-8";
                if (pathOnly == "/today" || pathOnly == "/snapshot")
                    body = BuildSnapshotJson();
                else if (pathOnly == "/ping")
                    body = "{\"ok\":true}";
                else if (pathOnly == "/rules")
                {
                    body = BuildRulesPage();
                    contentType = "text/html; charset=utf-8";
                }
                else if (pathOnly == "/classify")
                {
                    var (html, okc) = HandleClassify(path);
                    body = html;
                    contentType = "text/html; charset=utf-8";
                    if (!okc) code = "400 Bad Request";
                }
                else { code = "404 Not Found"; body = "{\"error\":\"not found\"}"; }

                var bytes = Encoding.UTF8.GetBytes(body);
                var head = "HTTP/1.1 " + code + "\r\n" +
                           "Content-Type: " + contentType + "\r\n" +
                           "Content-Length: " + bytes.Length + "\r\n" +
                           "Cache-Control: no-store\r\n" +
                           "Connection: close\r\n\r\n";
                var hb = Encoding.ASCII.GetBytes(head);
                stream.Write(hb, 0, hb.Length);
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush();
            }
        }
        catch { }
    }

    // ---------------- 应用归类小页面（/rules、/classify） ----------------

    private static string Esc(string s) => (s ?? "").Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");

    private static string PageWrap(string title, string bodyHtml)
    {
        return "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + Esc(title) + "</title><style>" +
               "body{margin:0;background:#111418;color:#e8eaed;font:15px/1.6 'Microsoft YaHei UI',system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:24px 16px}" +
               "h1{font-size:20px;margin:0 0 6px}p.sub{color:#9aa4b2;margin:0 0 18px}.card{background:#1a1f26;border-radius:12px;padding:14px 16px;margin:10px 0}" +
               "form{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0}input[type=text]{background:#0e1116;border:1px solid #2b323d;color:#e8eaed;border-radius:8px;padding:6px 10px;min-width:150px;font-size:15px}" +
               "button{background:#243247;color:#cfe2ff;border:1px solid #34507a;border-radius:8px;padding:6px 12px;font-size:14px;cursor:pointer}button:hover{background:#2f4668}" +
               "a{color:#7fb3ff}.ok{color:#67d391}.dim{color:#9aa4b2;font-size:13px}</style></head><body><main>" + bodyHtml + "</main></body></html>";
    }

    private static string FormatSec(long sec)
    {
        if (sec < 60) return sec + " 秒";
        long h = sec / 3600, m = (sec % 3600) / 60;
        return h > 0 ? h + " 小时 " + m + " 分" : m + " 分钟";
    }

    private static string BuildRulesPage()
    {
        var sb = new StringBuilder();
        sb.Append("<h1>应用归类</h1><p class=\"sub\">点一下类别即写入 rules.json 并立即生效，不用重启采集器。 · <a href=\"/today\">/today</a></p>");
        List<UnknownOut> unknown;
        try { unknown = BuildUnknown(GetDay(DateTime.Now.ToString("yyyy-MM-dd")), 30); }
        catch { unknown = new List<UnknownOut>(); }
        if (unknown.Count == 0)
        {
            sb.Append("<div class=\"card ok\">今天没有未归类的应用。</div>");
        }
        else
        {
            string[] cats = { "work", "code", "comm", "browser", "fun", "tool", "other" };
            foreach (var u in unknown)
            {
                sb.Append("<div class=\"card\"><form action=\"/classify\" method=\"get\">");
                sb.Append("<input type=\"hidden\" name=\"id\" value=\"" + Esc(u.id) + "\">");
                sb.Append("<input type=\"text\" name=\"name\" value=\"" + Esc(u.name) + "\" maxlength=\"40\" title=\"显示名称，可改成中文\">");
                sb.Append("<span class=\"dim\">" + Esc(u.id) + " · 今天 " + FormatSec(u.seconds) + "</span>");
                foreach (var c in cats)
                    sb.Append("<button type=\"submit\" name=\"cat\" value=\"" + c + "\">" + Esc(CatLabel(c)) + "</button>");
                sb.Append("</form></div>");
            }
        }
        return PageWrap("岛仔屏幕使用时间 · 应用归类", sb.ToString());
    }

    private static RulesFile ReadRulesFile()
    {
        var path = Path.Combine(dataDir, "rules.json");
        if (!File.Exists(path)) return null;
        return JsonSerializer.Deserialize<RulesFile>(File.ReadAllText(path), new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            ReadCommentHandling = JsonCommentHandling.Skip,
            AllowTrailingCommas = true
        });
    }

    private static Dictionary<string, string> ParseQuery(string path)
    {
        var res = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        int q = path.IndexOf('?');
        if (q < 0) return res;
        foreach (var seg in path.Substring(q + 1).Split('&'))
        {
            int e = seg.IndexOf('=');
            if (e <= 0) continue;
            string k = Uri.UnescapeDataString(seg.Substring(0, e).Replace('+', ' '));
            string v = Uri.UnescapeDataString(seg.Substring(e + 1).Replace('+', ' '));
            res[k] = v;
        }
        return res;
    }

    private static (string html, bool ok) HandleClassify(string fullPath)
    {
        var q = ParseQuery(fullPath);
        q.TryGetValue("id", out var rawId);
        q.TryGetValue("cat", out var cat);
        q.TryGetValue("name", out var rawName);
        string id = (rawId ?? "").Trim();
        cat = (cat ?? "").Trim().ToLowerInvariant();
        string name = (rawName ?? "").Trim();
        if (name.Length == 0) name = id;
        if (name.Length > 40) name = name.Substring(0, 40);
        if (id.Length == 0 || id.Length > 200 || id.Contains('|') || !CategoryLabels.ContainsKey(cat))
            return (PageWrap("归类失败", "<h1>归类失败</h1><div class=\"card\">参数不完整或类别无效。<a href=\"/rules\">返回</a></div>"), false);

        var entry = new RuleEntry { name = name, category = cat };
        string err = null;
        lock (RulesLock)
        {
            var cfg = ReadRulesFile() ?? new RulesFile();
            cfg.rules[id] = entry;
            try
            {
                var opts = new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
                var tmp = Path.Combine(dataDir, "rules.json.tmp");
                File.WriteAllText(tmp, JsonSerializer.Serialize(cfg, opts), new UTF8Encoding(false));
                File.Move(tmp, Path.Combine(dataDir, "rules.json"), true);
                rules[id] = entry;
            }
            catch (Exception ex) { err = ex.Message; }
        }
        if (err != null)
            return (PageWrap("保存失败", "<h1>保存失败</h1><div class=\"card\">" + Esc(err) + "</div><p><a href=\"/rules\">返回</a></p>"), false);

        // 立即刷新今天已记录的数据与当前应用
        try
        {
            var todayKey = DateTime.Now.ToString("yyyy-MM-dd");
            if (store.days.TryGetValue(todayKey, out var td))
            {
                foreach (var kv in td.apps)
                    if (string.Equals(kv.Key, id, StringComparison.OrdinalIgnoreCase)) { kv.Value.name = entry.name; kv.Value.category = entry.category; }
            }
            if (curApp != null && string.Equals(curId, id, StringComparison.OrdinalIgnoreCase))
            {
                curApp.name = entry.name;
                curApp.category = entry.category;
            }
        }
        catch { }

        string html = PageWrap("归类成功", "<h1>已归类：<span class=\"ok\">" + Esc(name) + " → " + Esc(CatLabel(cat)) + "</span></h1>" +
            "<p class=\"sub\">已写入 rules.json，采集器立即按新类别统计；今天已累计的时长也已同步到「" + Esc(CatLabel(cat)) + "」。</p>" +
            "<p><a href=\"/rules\">继续归类其它应用</a> · <a href=\"/today\">查看 /today</a></p>");
        return (html, true);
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