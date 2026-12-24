# 机箱体温计

## 用途
在状态详情页查看 CPU 与显卡温度、趋势与超温提醒。
也能把实时温度挂在灵动岛常驻位随时瞟一眼，支持自定义告警温度、累计峰值清零和「静音 60 分」免打扰按钮；岛收起时常驻位显示 `CPU` / `GPU` 标识和按温度高低变色的温度数字（低温冰蓝、舒适翠绿、偏热黄橙、高温红）。

## 启用
安装后在「设置 → 插件 → 已安装」启用，点插件下方的「授权数据源」确认预填的本机回环地址 `http://127.0.0.1:18123/status` 即可，无需手动输入。

启用前需要先在本机运行温度桥接程序（负责以管理员权限读取硬件传感器并提供本地接口），普通用户按下方「桥接服务部署与启停」复制一段脚本即可完成准备和启动。停用或卸载后岛仔会撤下常驻内容与详情页并停止请求接口；读取本身只走本机回环地址，不依赖外网连接。

## 来源与范围
- **权限与读取字段**：仅申请 `source.read: "loopback"`，不访问外网、不声明 `network`。向已授权的 `http://127.0.0.1:18123/status` 发送 HTTP GET，读取字段：`ok`（桥接就绪标志）、`cpu_temp`（CPU 温度 °C）、`gpu_temp`（显卡核心温度 °C）、`cpu_load` / `gpu_load`（CPU / 显卡占用率 %）、`gpu_name`（显卡名称，用于备注说明）、`ts`（桥接采样时间戳）。
- **传感器与兼容性**：桥接基于开源库 LibreHardwareMonitor v0.9.6（MIT 许可）驱动硬件传感器。CPU 兼容 Intel / AMD（自动排除 Distance to TjMax 干扰项）；显卡兼容 NVIDIA / AMD / Intel（含 Arc 独显），多显卡取核心温度最高者。默认每 10 秒刷新，仅监听本机 `127.0.0.1:18123`（端口仅本机进程可访问，任何数据不出本机）。

### 桥接服务部署与启停

#### 1. 一键准备（下载传感器库 + 编译桥接程序）

把下面「C# 源码」整段保存为桌面上的 `TempBridge.cs`（路径例如 `%USERPROFILE%\Desktop\TempBridge.cs`），然后在 PowerShell 里运行下面这段脚本。它会自动从 LibreHardwareMonitor 官方 GitHub 发布页下载 v0.9.6、解压到桌面 `HardwareTempBridge` 文件夹，并用 Windows 自带的 .NET 编译器编译出无窗口后台程序 `TempBridge.exe`（全程无需安装 Visual Studio 或其他开发环境）：

```powershell
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dir = "$env:USERPROFILE\Desktop\HardwareTempBridge"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$zip = "$dir\lhm.zip"
Invoke-WebRequest -Uri "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/v0.9.6/LibreHardwareMonitor.zip" -OutFile $zip
Expand-Archive -Path $zip -DestinationPath $dir -Force
Remove-Item $zip -Force
Copy-Item "$env:USERPROFILE\Desktop\TempBridge.cs" "$dir\TempBridge.cs" -Force
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /out:"$dir\TempBridge.exe" /r:"$dir\LibreHardwareMonitorLib.dll" "$dir\TempBridge.cs"
if ($LASTEXITCODE -ne 0) { throw "编译失败，请确认 .NET Framework 4.x 环境正常" }
Write-Host "桥接程序已就绪：$dir\TempBridge.exe" -ForegroundColor Green
```

#### 2. 手动启动与手动停止

读取硬件传感器需要管理员权限，桥接程序只在后台常驻、无窗口，监听地址为 `http://127.0.0.1:18123`（`/status` 返回温度 JSON，`/health` 返回健康状态）。

- **手动启动**：在管理员 PowerShell 中运行：
  ```powershell
  $exe = "$env:USERPROFILE\Desktop\HardwareTempBridge\TempBridge.exe"
  Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -Verb RunAs
  ```
- **手动停止**：在管理员 PowerShell 中运行：
  ```powershell
  Stop-Process -Name TempBridge -Force -ErrorAction SilentlyContinue
  ```
  停止后岛仔插件会自动进入「温度探针未连接」离线状态，重新启动桥接后约 10 秒内自动恢复，无需重启岛仔。

#### 3. 可选：开机静默自启

如需每次开机自动运行（避免手动启动），在管理员 PowerShell 执行：

```powershell
$exe = "$env:USERPROFILE\Desktop\HardwareTempBridge\TempBridge.exe"
schtasks /create /tn "HardwareTempBridge" /tr "`"$exe`"" /sc onlogon /rl highest /f
```

取消自启用 `schtasks /delete /tn "HardwareTempBridge" /f`（不会卸载插件，只删除这个启动任务）。

#### 4. 桥接源码（TempBridge.cs，MIT 许可）

该源码即上文编译脚本的输入文件，仅做传感器读取与本机 HTTP 回环应答，无任何网络外发或写盘行为（仅在自身目录写一份传感器名称调试日志 `bridge.log`）。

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
    internal class Program
    {
        private static readonly object Sync = new object();
        private static string _latestJson = "{\"ok\":false,\"reason\":\"warming_up\"}";
        private static string _logPath;

        static int Main(string[] args)
        {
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
                    double? gpuTemp = null;
                    double? cpuLoad = null;
                    double? gpuLoad = null;
                    int? fanRpm = null;
                    string gpuName = "";

                    List<string> debugLines = new List<string>();
                    List<double> cpuAll = new List<double>();
                    List<double> cpuPkgExact = new List<double>();
                    List<double> cpuAmdTctl = new List<double>();
                    List<double> cpuCoreStat = new List<double>();
                    var gpuCoreTemps = new List<Tuple<double, string, string>>();
                    var gpuOtherTemps = new List<Tuple<double, string, string>>();

                    foreach (IHardware hw in computer.Hardware)
                    {
                        foreach (ISensor s in hw.Sensors)
                        {
                            if (!s.Value.HasValue) continue;
                            float v = s.Value.Value;
                            string n = s.Name ?? "";
                            string ln = n.ToLowerInvariant();

                            if (hw.HardwareType == HardwareType.Cpu)
                            {
                                if (s.SensorType == SensorType.Temperature && v >= 0 && v < 130 && ln.IndexOf("distance", StringComparison.OrdinalIgnoreCase) < 0)
                                {
                                    cpuAll.Add(v);
                                    if (ln == "cpu package" || ln.Contains("cpu package")) cpuPkgExact.Add(v);
                                    if (ln.Contains("tctl") || ln.Contains("tdie")) cpuAmdTctl.Add(v);
                                    if (ln.Contains("core max") || ln.Contains("core average")) cpuCoreStat.Add(v);
                                    debugLines.Add("CPU_TEMP|" + n + "|" + v.ToString("F1", CultureInfo.InvariantCulture));
                                }
                                if (s.SensorType == SensorType.Load && ln.Contains("total")) cpuLoad = v;
                            }
                            else if (hw.HardwareType == HardwareType.GpuNvidia || hw.HardwareType == HardwareType.GpuAmd || hw.HardwareType == HardwareType.GpuIntel)
                            {
                                if (s.SensorType == SensorType.Temperature && v >= 0 && v < 130)
                                {
                                    if (ln.Contains("hot spot") || ln.Contains("memory") || ln.Contains("junction"))
                                        gpuOtherTemps.Add(Tuple.Create((double)v, n, hw.Name));
                                    else
                                        gpuCoreTemps.Add(Tuple.Create((double)v, n, hw.Name));
                                    debugLines.Add("GPU_TEMP|" + hw.HardwareType + "|" + hw.Name + "|" + n + "|" + v.ToString("F1", CultureInfo.InvariantCulture));
                                }
                                if (s.SensorType == SensorType.Load && (ln == "gpu core" || ln.Contains("gpu core"))) gpuLoad = v;
                            }

                            if (s.SensorType == SensorType.Fan && v > 0)
                            {
                                int rpm = (int)Math.Round(v);
                                if (!fanRpm.HasValue || rpm > fanRpm.Value) fanRpm = rpm;
                            }
                        }
                    }

                    // CPU temperature priority: Package > Tctl/Tdie > Core Max/Average > all non-distance max
                    if (cpuPkgExact.Count > 0) cpuTemp = cpuPkgExact.Max();
                    else if (cpuAmdTctl.Count > 0) cpuTemp = cpuAmdTctl.Max();
                    else if (cpuCoreStat.Count > 0) cpuTemp = cpuCoreStat.Max();
                    else if (cpuAll.Count > 0) cpuTemp = cpuAll.Max();

                    // GPU temperature: prefer core (non hotspot/memory) with highest temp so gaming dGPU wins
                    var chosenList = gpuCoreTemps.Count > 0 ? gpuCoreTemps : gpuOtherTemps;
                    if (chosenList.Count > 0)
                    {
                        var chosen = chosenList.OrderByDescending(g => g.Item1).First();
                        gpuTemp = chosen.Item1;
                        gpuName = chosen.Item3;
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
                        "\"gpu_name\":\"" + Escape(gpuName) + "\"" +
                        "}";

                    lock (Sync) { _latestJson = json; }
                }
                catch (Exception ex)
                {
                    Log("Poll error: " + ex.Message);
                }

                Thread.Sleep(2000);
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
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"");
        }

        private static void StartHttpServer(int port)
        {
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start();
                Log("HTTP listening on http://127.0.0.1:" + port + "/status");
            }
            catch (Exception ex)
            {
                Log("Listen failed: " + ex);
                return;
            }

            while (true)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    Thread t = new Thread(() => HandleClient(client));
                    t.IsBackground = true;
                    t.Start();
                }
                catch { Thread.Sleep(200); }
            }
        }

        private static void HandleClient(TcpClient client)
        {
            try
            {
                using (client)
                using (NetworkStream ns = client.GetStream())
                {
                    byte[] buf = new byte[2048];
                    int read = 0;
                    ns.ReadTimeout = 1500;
                    try { read = ns.Read(buf, 0, buf.Length); } catch { }
                    string req = Encoding.ASCII.GetString(buf, 0, read);
                    string path = "/";
                    int sp1 = req.IndexOf(' ');
                    if (sp1 >= 0) { int sp2 = req.IndexOf(' ', sp1 + 1); if (sp2 > sp1 + 1) path = req.Substring(sp1 + 1, sp2 - sp1 - 1); }

                    string body;
                    int status = 200;
                    if (path.StartsWith("/health")) { body = "{\"status\":\"ok\"}"; }
                    else
                    {
                        lock (Sync) { body = _latestJson; }
                    }
                    byte[] bodyBytes = Encoding.UTF8.GetBytes(body);
                    string headers = "HTTP/1.1 200 OK\r\n" +
                        "Content-Type: application/json; charset=utf-8\r\n" +
                        "Content-Length: " + bodyBytes.Length + "\r\n" +
                        "Connection: close\r\n" +
                        "Cache-Control: no-store\r\n\r\n";
                    byte[] headerBytes = Encoding.ASCII.GetBytes(headers);
                    ns.Write(headerBytes, 0, headerBytes.Length);
                    ns.Write(bodyBytes, 0, bodyBytes.Length);
                    ns.Flush();
                }
            }
            catch { }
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
