# 机箱体温计

## 用途
在状态详情页查看 CPU 与显卡温度、趋势与超温提醒。
也能把实时温度挂在灵动岛常驻位随时瞟一眼，支持自定义告警温度、累计峰值清零和「静音 60 分」免打扰按钮；岛收起时常驻位显示 `CPU` / `GPU` 标识和按温度高低变色的温度数字（低温冰蓝、舒适翠绿、偏热黄橙、高温红）。

> **参考值与缺失说明**：插件展示的温度均为传感器参考读数，可能因硬件型号与传感器标定存在误差。详情页显示「未知」或「--」表示**没有读到有效的核心温度**（如显卡仅有热点或显存温度传感器、或硬件暂不受支持），**不代表该硬件温度正常**；样本超过 120 秒未更新会标记为「已过期」，过期数据不更新峰值、趋势，也不触发超温告警。

## 启用
安装后在「设置 → 插件 → 已安装」启用，点插件下方的「授权数据源」确认预填的本机回环地址 `http://127.0.0.1:18123/status` 即可，无需手动输入。

启用前需要先在本机运行温度桥接程序（负责以管理员权限读取硬件传感器并提供本地接口），按下方「桥接服务部署与启停」操作即可完成准备和启动。停用或卸载后岛仔会撤下常驻内容与详情页并停止请求接口；读取本身只走本机回环地址，不依赖外网连接。

## 来源与范围
- **权限与读取字段**：仅申请 `source.read: "loopback"`，不访问外网、不声明 `network`。向已授权的 `http://127.0.0.1:18123/status` 发送 HTTP GET，读取字段：`ok`（桥接就绪标志）、`cpu_temp`（CPU 温度 °C）、`gpu_temp`（显卡核心温度 °C，缺失为 `null`）、`cpu_load` / `gpu_load`（CPU / 显卡占用率 %，0–100）、`gpu_name`（所选显卡名称）、`gpu_temp_sensor`（显卡核心温度来源传感器名，如 `GPU Core`）、`ts`（桥接采样 Unix 时间戳）。
- **传感器与多显卡对应**：桥接基于开源库 LibreHardwareMonitor v0.9.6（MIT 许可）驱动硬件传感器。CPU 兼容 Intel / AMD（排除 Distance to TjMax 干扰项，优先 CPU Package / Tctl·Tdie / Core Max）。显卡兼容 NVIDIA / AMD / Intel（含 Arc 独显）：**严格按同一 GPU 硬件对象配对名称、核心温度与核心负载**；核心温度只接受核心传感器（`GPU Core`、AMD 核心边缘二极管 `GPU Edge` 等），**明确排除热点（Hot Spot / Junction）与显存（Memory）温度**，不会用热点或显存温度冒充核心温度；多显卡均读到核心温度时取核心温度最高的一张卡，其名称、核心温度、核心负载均来自这同一张卡，未读到核心温度时 `gpu_temp` 返回 `null`。
- **数据有效性校验**：桥接每 2 秒轮询一次；轮询异常时桥接返回 `{"ok":false,"reason":"poll_error"}` 而**不保留旧温度 JSON**。插件端校验 `ts` 新鲜度（有效期 120 秒，拒绝明显未来漂移或无法解析的时间戳）、温度合理范围（0–120°C）与负载范围（0–100%）。无有效新样本时**不续 `expires_at` 有效期、不写峰值/趋势、不发超温告警**，并在详情页明确区分「温度舒适/正常」「部分温度未知」「温度读数未知」「温度数据已过期」与「高温告警」。默认每 10 秒刷新，仅监听本机 `127.0.0.1:18123`。

### 桥接服务部署与启停

#### 1. 一键准备（管理员 PowerShell 中运行）

**安全部署位置**：桥接程序部署在管理员保护目录 `%ProgramData%\HardwareTempBridge`（即 `C:\ProgramData\HardwareTempBridge`），**不放在桌面等普通用户可写目录**，避免低权限进程替换 EXE/DLL 后被管理员权限加载导致提权风险。首版脚本会将该目录 ACL 设置为「仅 Administrators 与 SYSTEM 完全控制、普通 Users 只读与执行」。

1. 把下方第 4 节「C# 源码」整段保存为文件 `TempBridge.cs`（例如先保存到桌面 `%USERPROFILE%\Desktop\TempBridge.cs`）。
2. **右键开始菜单选择「终端(管理员)」或「Windows PowerShell(管理员)」**，运行下面这段脚本。它会检查当前是否为管理员，然后在该管理员目录中下载官方 LibreHardwareMonitor v0.9.6、收紧目录权限，并用 Windows 自带的 .NET 编译器编译出无窗口后台程序 `TempBridge.exe`（全程无需安装 Visual Studio）：

```powershell
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# 必须以管理员身份运行
$wi = [Security.Principal.WindowsIdentity]::GetCurrent()
$wp = New-Object Security.Principal.WindowsPrincipal($wi)
if (-not $wp.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw "请右键以管理员身份运行 PowerShell 后再执行本脚本。"
}

$dir = Join-Path $env:ProgramData 'HardwareTempBridge'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
# 收紧目录 ACL：仅管理员组(*S-1-5-32-544)、SYSTEM(*S-1-5-18) 可写，普通用户组(*S-1-5-32-545) 只读执行
& icacls $dir /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-545:(OI)(CI)RX" | Out-Null

$zip = Join-Path $dir 'lhm.zip'
Invoke-WebRequest -Uri "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/v0.9.6/LibreHardwareMonitor.zip" -OutFile $zip
Expand-Archive -Path $zip -DestinationPath $dir -Force
Remove-Item $zip -Force
Copy-Item "$env:USERPROFILE\Desktop\TempBridge.cs" (Join-Path $dir 'TempBridge.cs') -Force

$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /out:"$dir\TempBridge.exe" /r:"$dir\LibreHardwareMonitorLib.dll" "$dir\TempBridge.cs"
if ($LASTEXITCODE -ne 0) { throw "编译失败，请确认 .NET Framework 4.x 环境正常" }
Write-Host "桥接程序已部署到受保护目录：$dir\TempBridge.exe" -ForegroundColor Green
```

#### 2. 手动启动与手动停止（首版推荐方式）

读取硬件传感器需要管理员权限，桥接程序只在后台常驻、无窗口，仅监听回环地址 `127.0.0.1:18123`。**首版不提供开机自启，每次重启电脑后按下面命令手动启动即可**：

- **手动启动**：在管理员 PowerShell 中运行：
  ```powershell
  $dir = Join-Path $env:ProgramData 'HardwareTempBridge'
  $exe = Join-Path $dir 'TempBridge.exe'
  Start-Process -FilePath $exe -WorkingDirectory $dir -Verb RunAs
  ```
- **手动停止**：在管理员 PowerShell 中运行：
  ```powershell
  Stop-Process -Name TempBridge -Force -ErrorAction SilentlyContinue
  ```
  停止后岛仔插件会自动进入「温度探针未连接」离线状态；重新启动桥接并授权后，收到新鲜样本即自动恢复，无需重启岛仔。
- **更新方式**：后续更新桥接代码时，在管理员 PowerShell 中先停止旧桥接进程，再重新执行第 1 节脚本编译覆盖 `$dir` 内文件并启动；请勿在普通权限下修改 `$dir` 中的 EXE、DLL 或脚本（ACL 也已阻止普通用户写入）。

#### 3. 桥接接口安全限制说明

- 仅绑定 IPv4 回环地址 `127.0.0.1:18123`，局域网其他机器无法访问。
- 严格限制 **GET 方法**与**精确路径 `/status`、`/health`**：其他方法返回 `405`，其他路径（含带查询串或非 `/health` 前缀路径）返回 `404`，且**绝不返回传感器温度数据**（错误响应仅返回固定错误码 JSON）。
- **校验本机 Host 头**：仅接受 `Host: 127.0.0.1[:18123]` 或 `localhost[:18123]`，缺失或非法 Host 返回 `403`（防止网页 DNS rebinding 读取本机温度）。
- **限制并发**：通过信号量限制同时在处理的连接数最多为 8，并使用固定工作线程池与读写超时（1.5 秒），防止本地恶意或异常进程耗尽线程；请求读取大小上限 4KB。

#### 4. 桥接源码（TempBridge.cs，MIT 许可）

该源码即上文编译脚本的输入文件，仅做传感器读取与本机 HTTP 回环应答，无外部网络请求（仅在自身目录写一份传感器名称调试日志 `bridge.log`）。

```csharp
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using LibreHardwareMonitor.Hardware;

namespace HardwareTempBridge
{
    internal class GpuReading
    {
        public string Name;
        public double? CoreTemp;
        public double? CoreLoad;
        public string TempSensorName = "";
    }

    internal class Program
    {
        private static readonly object Sync = new object();
        private static readonly SemaphoreSlim ConnSlots = new SemaphoreSlim(8, 8);
        private static string _latestJson = "{\"ok\":false,\"reason\":\"warming_up\"}";
        private static string _logPath;
        private static readonly long PollErrEpoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).Ticks;

        static int Main(string[] args)
        {
            ThreadPool.SetMinThreads(8, 8);
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            _logPath = Path.Combine(baseDir, "bridge.log");
            Log("Bridge starting. BaseDir=" + baseDir);

            var computer = new Computer
            {
                IsCpuEnabled = true,
                IsGpuEnabled = true,
                IsMotherboardEnabled = true,
                IsControllerEnabled = true
            };

            try
            {
                computer.Open();
                Log("Computer opened.");
            }
            catch (Exception ex)
            {
                Log("Failed to open Computer (need Administrator?): " + ex);
                return 2;
            }

            Thread poller = new Thread(() => PollLoop(computer));
            poller.IsBackground = true;
            poller.Start();

            StartHttpServer(18123);
            return 0;
        }

        private static void PollLoop(Computer computer)
        {
            bool loggedNames = false;
            while (true)
            {
                try
                {
                    foreach (IHardware hw in computer.Hardware)
                    {
                        UpdateTree(hw);
                    }

                    double? cpuTemp = null;
                    double? cpuLoad = null;
                    int? fanRpm = null;
                    List<string> debugLines = new List<string>();
                    List<double> cpuAll = new List<double>();
                    List<double> cpuPkgExact = new List<double>();
                    List<double> cpuAmdTctl = new List<double>();
                    List<double> cpuCoreStat = new List<double>();
                    var gpuCards = new List<GpuReading>();

                    foreach (IHardware hw in computer.Hardware)
                    {
                        HardwareType ht = hw.HardwareType;
                        bool isCpu = ht == HardwareType.Cpu;
                        bool isGpu = ht == HardwareType.GpuNvidia || ht == HardwareType.GpuAmd || ht == HardwareType.GpuIntel;

                        if (isCpu)
                        {
                            foreach (ISensor s in AllSensors(hw))
                            {
                                if (!s.Value.HasValue) continue;
                                float v = s.Value.Value;
                                string n = s.Name ?? "";
                                string ln = n.ToLowerInvariant();

                                if (s.SensorType == SensorType.Temperature && v >= 0 && v <= 120 && ln.IndexOf("distance", StringComparison.OrdinalIgnoreCase) < 0)
                                {
                                    cpuAll.Add(v);
                                    if (ln.Contains("cpu package")) cpuPkgExact.Add(v);
                                    if (ln.Contains("tctl") || ln.Contains("tdie")) cpuAmdTctl.Add(v);
                                    if (ln.Contains("core max") || ln.Contains("core average")) cpuCoreStat.Add(v);
                                    debugLines.Add("CPU_TEMP|" + n + "|" + v.ToString("F1", CultureInfo.InvariantCulture));
                                }
                                if (s.SensorType == SensorType.Load && ln.Contains("total") && v >= 0 && v <= 100)
                                {
                                    cpuLoad = v;
                                }
                                if (s.SensorType == SensorType.Fan && v > 0)
                                {
                                    int rpm = (int)Math.Round(v);
                                    if (!fanRpm.HasValue || rpm > fanRpm.Value) fanRpm = rpm;
                                }
                            }
                        }
                        else if (isGpu)
                        {
                            // 按同一 GPU 硬件对象收集：严格核心温度（排除热点/显存等）与同卡核心负载
                            var card = new GpuReading { Name = hw.Name ?? "" };
                            int bestPrio = 999;
                            foreach (ISensor s in AllSensors(hw))
                            {
                                if (!s.Value.HasValue) continue;
                                float v = s.Value.Value;
                                string n = s.Name ?? "";
                                string ln = n.ToLowerInvariant().Trim();

                                if (s.SensorType == SensorType.Temperature)
                                {
                                    debugLines.Add("GPU_TEMP|" + ht + "|" + hw.Name + "|" + n + "|" + v.ToString("F1", CultureInfo.InvariantCulture));
                                    if (v < 0 || v > 120) continue;
                                    int prio = CoreTempPriority(ln);
                                    if (prio < bestPrio || (prio == bestPrio && card.CoreTemp.HasValue && v > card.CoreTemp.Value))
                                    {
                                        if (prio < 99)
                                        {
                                            bestPrio = prio;
                                            card.CoreTemp = Math.Round(v, 1);
                                            card.TempSensorName = n;
                                        }
                                    }
                                }
                                else if (s.SensorType == SensorType.Load)
                                {
                                    // 同一张卡的核心负载（GPU Core），校验 0~100%
                                    if (ln == "gpu core" && v >= 0 && v <= 100)
                                    {
                                        card.CoreLoad = Math.Round(v, 0);
                                    }
                                    else if (card.CoreLoad == null && ln.Contains("gpu") && ln.Contains("core") && v >= 0 && v <= 100)
                                    {
                                        card.CoreLoad = Math.Round(v, 0);
                                    }
                                }

                                if (s.SensorType == SensorType.Fan && v > 0)
                                {
                                    int rpm = (int)Math.Round(v);
                                    if (!fanRpm.HasValue || rpm > fanRpm.Value) fanRpm = rpm;
                                }
                            }
                            gpuCards.Add(card);
                        }
                    }

                    // CPU temperature priority: Package > Tctl/Tdie > Core Max/Average > all non-distance max
                    if (cpuPkgExact.Count > 0) cpuTemp = cpuPkgExact.Max();
                    else if (cpuAmdTctl.Count > 0) cpuTemp = cpuAmdTctl.Max();
                    else if (cpuCoreStat.Count > 0) cpuTemp = cpuCoreStat.Max();
                    else if (cpuAll.Count > 0) cpuTemp = cpuAll.Max();

                    // 多显卡：在有有效核心温度的显卡中选最高温的一张，名称、核心温度、核心负载、传感器名全部取自同一张卡
                    double? gpuTemp = null;
                    double? gpuLoad = null;
                    string gpuName = "";
                    string gpuSensor = "";

                    var cardsWithCore = gpuCards.Where(c => c.CoreTemp.HasValue).ToList();
                    if (cardsWithCore.Count > 0)
                    {
                        var chosen = cardsWithCore.OrderByDescending(c => c.CoreTemp.Value).First();
                        gpuTemp = chosen.CoreTemp;
                        gpuLoad = chosen.CoreLoad; // 只取同一张卡的负载，不跨卡混用
                        gpuName = chosen.Name;
                        gpuSensor = chosen.TempSensorName;
                    }
                    else if (gpuCards.Count > 0)
                    {
                        // 无核心温度时如实报告未知，保留卡名便于排查，负载不硬凑
                        gpuName = gpuCards[0].Name;
                    }

                    if (!loggedNames)
                    {
                        File.AppendAllLines(_logPath, debugLines, Encoding.UTF8);
                        loggedNames = true;
                    }

                    long now = (long)(DateTime.UtcNow.Subtract(new DateTime(1970, 1, 1))).TotalSeconds;
                    string json = "{" +
                        "\"ok\":true," +
                        "\"ts\":" + now.ToString(CultureInfo.InvariantCulture) + "," +
                        "\"cpu_temp\":" + Num(cpuTemp) + "," +
                        "\"gpu_temp\":" + Num(gpuTemp) + "," +
                        "\"cpu_load\":" + Num(cpuLoad) + "," +
                        "\"gpu_load\":" + Num(gpuLoad) + "," +
                        "\"fan_rpm\":" + (fanRpm.HasValue ? fanRpm.Value.ToString(CultureInfo.InvariantCulture) : "null") + "," +
                        "\"gpu_name\":\"" + Escape(gpuName) + "\"," +
                        "\"gpu_temp_sensor\":\"" + Escape(gpuSensor) + "\"" +
                        "}";

                    lock (Sync) { _latestJson = json; }
                }
                catch (Exception ex)
                {
                    // 轮询异常时不再保留旧 JSON，改为明确失败响应，避免陈旧数据误导用户
                    long errTs = (long)(DateTime.UtcNow.Subtract(new DateTime(1970, 1, 1))).TotalSeconds;
                    lock (Sync) { _latestJson = "{\"ok\":false,\"reason\":\"poll_error\",\"ts\":" + errTs.ToString(CultureInfo.InvariantCulture) + "}"; }
                    Log("Poll error: " + ex.Message);
                }

                Thread.Sleep(2000);
            }
        }

        // 严格核心温度优先级：GPU Core(0) / GPU Edge(1，AMD 核心边缘二极管) / 纯 GPU 温度(2)；热点、显存、结温等一律不取(99)
        private static int CoreTempPriority(string ln)
        {
            if (ln.Contains("hot spot") || ln.Contains("hotspot") || ln.Contains("memory") ||
                ln.Contains("junction") || ln.Contains("vrm") || ln.Contains("pcb") ||
                ln.Contains("温度差") || ln.Contains("distance"))
            {
                return 99;
            }
            if (ln == "gpu core") return 0;
            if (ln == "gpu edge") return 1;
            if (ln == "gpu" || ln == "gpu temperature") return 2;
            return 99;
        }

        private static IEnumerable<ISensor> AllSensors(IHardware hw)
        {
            foreach (ISensor s in hw.Sensors) yield return s;
            foreach (IHardware sub in hw.SubHardware)
            {
                foreach (ISensor s in AllSensors(sub)) yield return s;
            }
        }

        private static void UpdateTree(IHardware hw)
        {
            try { hw.Update(); } catch { }
            foreach (IHardware sub in hw.SubHardware) UpdateTree(sub);
        }

        private static string Num(double? v)
        {
            return v.HasValue ? Math.Round(v.Value, 1).ToString("F1", CultureInfo.InvariantCulture) : "null";
        }

        private static string Escape(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
        }

        private static void StartHttpServer(int port)
        {
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start(32);
                Log("HTTP listening on http://127.0.0.1:" + port + "/status (GET only)");
            }
            catch (Exception ex)
            {
                Log("Listen failed: " + ex);
                return;
            }

            while (true)
            {
                TcpClient client = null;
                try
                {
                    client = listener.AcceptTcpClient();
                    if (!ConnSlots.Wait(0))
                    {
                        // 并发已满：直接拒绝，不进入请求处理也不读取传感器数据
                        try { WriteResponse(client.GetStream(), 429, "{\"error\":\"too_many_requests\"}"); } catch { }
                        try { client.Close(); } catch { }
                        continue;
                    }

                    TcpClient workClient = client;
                    client = null;
                    ThreadPool.QueueUserWorkItem(delegate(object _)
                    {
                        try { HandleClient(workClient); }
                        finally { try { ConnSlots.Release(); } catch { } }
                    }, null);
                }
                catch
                {
                    if (client != null) { try { client.Close(); } catch { } }
                    Thread.Sleep(100);
                }
            }
        }

        private static bool IsAllowedHost(string host)
        {
            if (string.IsNullOrEmpty(host)) return false;
            host = host.Trim().ToLowerInvariant();
            if (host.StartsWith("[") && host.EndsWith("]")) host = host.Substring(1, host.Length - 2);
            if (host == "localhost") return true;
            int colon = host.LastIndexOf(':');
            if (colon >= 0)
            {
                string h = host.Substring(0, colon);
                string p = host.Substring(colon + 1);
                if (p != "18123") return false;
                host = h;
            }
            return host == "127.0.0.1" || host == "localhost";
        }

        private static void HandleClient(TcpClient client)
        {
            try
            {
                using (client)
                using (NetworkStream ns = client.GetStream())
                {
                    ns.ReadTimeout = 1500;
                    ns.WriteTimeout = 1500;

                    var ms = new MemoryStream();
                    byte[] buf = new byte[1024];
                    long deadline = Environment.TickCount + 2000;
                    bool gotHeaders = false;
                    while (Environment.TickCount < deadline && ms.Length < 4096)
                    {
                        int read = 0;
                        try { read = ns.Read(buf, 0, buf.Length); } catch { break; }
                        if (read <= 0) break;
                        ms.Write(buf, 0, read);
                        byte[] cur = ms.GetBuffer();
                        int len = (int)ms.Length;
                        for (int i = Math.Max(0, len - read - 4); i <= len - 4; i++)
                        {
                            if (cur[i] == '\r' && cur[i + 1] == '\n' && cur[i + 2] == '\r' && cur[i + 3] == '\n')
                            {
                                gotHeaders = true;
                                break;
                            }
                        }
                        if (gotHeaders) break;
                    }

                    string req = Encoding.ASCII.GetString(ms.GetBuffer(), 0, (int)ms.Length);
                    string[] lines = req.Split(new string[] { "\r\n" }, StringSplitOptions.None);
                    string method = "";
                    string target = "";
                    if (lines.Length > 0)
                    {
                        string[] first = lines[0].Split(' ');
                        if (first.Length >= 2) { method = first[0]; target = first[1]; }
                    }

                    // 1) 严格限定 GET 方法
                    if (method != "GET")
                    {
                        WriteResponse(ns, 405, "{\"error\":\"method_not_allowed\"}");
                        return;
                    }

                    // 2) 严格限定精确路径 /status 与 /health，其他一律 404 且不返回传感器数据
                    bool isHealth = target == "/health";
                    bool isStatus = target == "/status";
                    if (!isHealth && !isStatus)
                    {
                        WriteResponse(ns, 404, "{\"error\":\"not_found\"}");
                        return;
                    }

                    // 3) 校验合法本机 Host 头，防 DNS rebinding 与非法来源访问
                    string hostVal = null;
                    for (int i = 1; i < lines.Length; i++)
                    {
                        string line = lines[i];
                        if (line.Length == 0) break;
                        int c = line.IndexOf(':');
                        if (c > 0 && line.Substring(0, c).Trim().Equals("Host", StringComparison.OrdinalIgnoreCase))
                        {
                            hostVal = line.Substring(c + 1).Trim();
                            break;
                        }
                    }
                    if (!IsAllowedHost(hostVal))
                    {
                        WriteResponse(ns, 403, "{\"error\":\"forbidden_host\"}");
                        return;
                    }

                    // 4) 返回允许的接口内容
                    if (isHealth)
                    {
                        WriteResponse(ns, 200, "{\"status\":\"ok\"}");
                    }
                    else
                    {
                        string body;
                        lock (Sync) { body = _latestJson; }
                        WriteResponse(ns, 200, body);
                    }
                }
            }
            catch { }
        }

        private static void WriteResponse(Stream ns, int status, string body)
        {
            byte[] bodyBytes = Encoding.UTF8.GetBytes(body);
            string reason = status == 200 ? "OK" : (status == 404 ? "Not Found" : (status == 405 ? "Method Not Allowed" : (status == 403 ? "Forbidden" : "Too Many Requests")));
            string headers = "HTTP/1.1 " + status + " " + reason + "\r\n" +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Content-Length: " + bodyBytes.Length + "\r\n" +
                "Connection: close\r\n" +
                "Cache-Control: no-store\r\n\r\n";
            byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
            ns.Write(headerBytes, 0, headerBytes.Length);
            if (bodyBytes.Length > 0) ns.Write(bodyBytes, 0, bodyBytes.Length);
            ns.Flush();
        }

        private static void Log(string msg)
        {
            try
            {
                File.AppendAllText(_logPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + msg + Environment.NewLine, Encoding.UTF8);
            }
            catch { }
        }
    }
}
```

### 第三方许可
- 温度与负载数据驱动来自 LibreHardwareMonitor v0.9.6（MIT 许可证，Copyright (c) LibreHardwareMonitor），本投稿包未捆绑其二进制文件，由用户按上文从官方仓库自行下载。
- 本插件 `main.js`、`plugin.json` 与自制封面采用 MIT 许可证（见 `LICENSE`）。
