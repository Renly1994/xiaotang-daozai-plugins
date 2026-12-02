# 酷狗歌词

修复岛仔歌词不能显示酷狗音乐歌词的问题：实时同步酷狗音乐正在播放的歌曲——本机桥接服务 `kugou-bridge` 读取酷狗正在播放的歌并从歌词库取词，插件在「状态详情」整页显示歌词（当前句高亮、可滚动），收起岛仔时常驻位每 8 秒轮换显示当前歌词句和陪伴 / 倒计时天数。

## 使用

1. **启动桥接**（每季度第一次开机后手动启动即可）：双击 `kugou-bridge.cmd`（或 `powershell -File kugou-bridge.ps1`），窗口显示"桥接已启动"即可；它会随酷狗切歌自动更新歌词；停止就关掉这个窗口；
2. 「设置 → 插件 → 已安装」启用插件，在「已安装 → 授权数据源」授权完整地址 `http://127.0.0.1:17960/kugou.json`；
3. 在插件设置里填**纪念日 / 目标日期**与**日期用法**（陪伴天数 / 倒计时天数）；
4. 打开插件设置里的「在岛上常驻显示」；
5. 用酷狗音乐播一首歌：收起岛仔看常驻歌词条，展开看「状态详情」整页歌词。

## 作用

- 跟随酷狗切歌自动换词（含 LRCLIB 精确查询 + 模糊搜索两级）；当前句按歌词时间轴 + 切歌时刻推算；
- 酷狗没在播放时显示"未检测到酷狗正在播放"；桥接没启动时显示"桥接服务未运行"，恢复后自动续上；
- 整页歌词滚轮可翻看整首；歌词缓存于本机插件私有数据，短暂断连时继续显示最后一次已知的歌词；
- 受岛仔平台限制：插件刷新最短 60 秒，歌词句的更新最多延迟约一分钟，做不到逐行秒级同步；
- LRCLIB 没有收录的歌（纯音乐、冷门歌）会提示，可到 lrclib.net 贡献歌词。

## 注意与权限

- 插件权限仅声明 `source.read: "loopback"`，唯一数据来源是你授权的本机回环地址 `http://127.0.0.1:17960/kugou.json`（只读 GET，2 秒预算，128 KiB 上限）；
- 桥接脚本在你本机运行，仅访问 `lrclib.net` 取歌词，不采集、不上传任何数据；随酷狗播放状态更新；
- 桥接需要酷狗音乐桌面版在本机运行（读其窗口标题）；窗口标题里拿不到的音质/进度信息不参与同步；
- 本插件与酷狗音乐官方无关。

## 桥接脚本

保存为 `kugou-bridge.ps1`（UTF-8），与下面的 `kugou-bridge.cmd` 放同一目录，双击 cmd 启动：

<details>
<summary>kugou-bridge.ps1 全文（点击展开）</summary>

```powershell
param(
    [int]$Port = 17960,
    [string]$ProcessName = "KuGou"
)

$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# 线程间共享状态（取词线程写，HTTP 线程读）
$sync = [System.Collections.Hashtable]::Synchronized(@{
    Ok = $true; Title = ""; Song = ""; Singer = ""; Lyrics = $null
    ChangedAt = 0; FetchedAt = 0; Pending = $false; Source = ""; Error = $null
})

function Get-UnixNow { [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }

# —— 取词线程 ——
$fetchScript = @'
param($sync, $ProcessName)
$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Get-UnixNow { [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }

function Get-Lyrics([string]$song, [string]$singer) {
    $ua = @{ "User-Agent" = "kugou-bridge/1.2 (daozai plugin)" }
    try {
        $u = "https://lrclib.net/api/get?artist_name=" + [Uri]::EscapeDataString($singer) + "&track_name=" + [Uri]::EscapeDataString($song)
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Headers $ua -Uri $u
        $j = $r.Content | ConvertFrom-Json
        if ($j.syncedLyrics) { return @{ lyrics = [string]$j.syncedLyrics; source = "lrclib" } }
        if ($j.plainLyrics) { return @{ lyrics = [string]$j.plainLyrics; source = "lrclib" } }
    } catch {}
    try {
        $u = "https://lrclib.net/api/search?q=" + [Uri]::EscapeDataString($song)
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Headers $ua -Uri $u
        $list = $r.Content | ConvertFrom-Json
        foreach ($item in @($list)) {
            if ($item.syncedLyrics) { return @{ lyrics = [string]$item.syncedLyrics; source = "lrclib" } }
        }
        foreach ($item in @($list)) {
            if ($item.plainLyrics) { return @{ lyrics = [string]$item.plainLyrics; source = "lrclib" } }
        }
        return @{ lyrics = $null; source = "lrclib-none" }
    } catch {
        return @{ lyrics = $null; source = "network-error" }
    }
}

while ($true) {
    try {
        $proc = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue |
            Where-Object { $_.MainWindowTitle } | Select-Object -First 1
        if (-not $proc) {
            if ($sync.Title) {
                $sync.Title = ""; $sync.Song = ""; $sync.Singer = ""; $sync.Lyrics = $null
                $sync.Pending = $false; $sync.Error = "酷狗未运行"
            }
            Start-Sleep -Seconds 2
            continue
        }
        $raw = $proc.MainWindowTitle.Trim()
        $t = $raw -replace '[-–—]\s*酷狗音乐\s*$', ''
        $t = $t -replace '[-–—]\s*KuGou(Music)?\s*$', ''
        $t = $t -replace '^\s*♪\s*', ''
        $t = $t.Trim()
        if (-not $t) { Start-Sleep -Seconds 2; continue }
        if ($t -eq $sync.Title) { Start-Sleep -Seconds 2; continue }

        $sync.Title = $t
        $parts = $t -split ' - ', 2
        if ($parts.Count -ge 2) { $sync.Song = $parts[0].Trim(); $sync.Singer = $parts[1].Trim() }
        else { $sync.Song = $t; $sync.Singer = "" }
        $sync.ChangedAt = Get-UnixNow
        $sync.Lyrics = $null
        $sync.Pending = $true
        $sync.Error = $null

        $res = Get-Lyrics $sync.Song $sync.Singer
        $sync.Lyrics = $res.lyrics
        $sync.Source = $res.source
        $sync.Pending = $false
        $sync.FetchedAt = Get-UnixNow
    } catch {
        $sync.Error = $_.Exception.Message
    }
    Start-Sleep -Milliseconds 800
}
'@

$rs = [System.Management.Automation.RunspaceFactory]::CreateRunspace()
$rs.Open()
$ps = [System.Management.Automation.PowerShell]::Create()
$ps.Runspace = $rs
[void]$ps.AddScript($fetchScript).AddArgument($sync).AddArgument($Port).AddArgument($ProcessName)
[void]$ps.BeginInvoke()

# —— HTTP 线程：秒回当前状态 ——
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { Write-Host "端口 $Port 被占用：$($_.Exception.Message)"; exit 1 }
Write-Host ("桥接已启动：http://127.0.0.1:{0}/kugou.json  （关闭本窗口或 Ctrl+C 停止）" -f $Port)

while ($true) {
    if (-not $listener.Pending()) { Start-Sleep -Milliseconds 200; continue }
    $client = $listener.AcceptTcpClient()
    try {
        $client.ReceiveTimeout = 2000
        $stream = $client.GetStream()
        $buf = New-Object byte[] 2048
        $n = $stream.Read($buf, 0, $buf.Length)
        $req = [Text.Encoding]::ASCII.GetString($buf, 0, [Math]::Max(0, $n))
        $status = "404 Not Found"
        $body = '{"ok":false,"error":"not found"}'
        if ($req -match '^GET\s+/kugou\.json') {
            $status = "200 OK"
            $payload = @{
                ok = $sync.Ok; title = $sync.Title; song = $sync.Song; singer = $sync.Singer
                lyrics = $sync.Lyrics; changedAt = [int]$sync.ChangedAt; pending = [bool]$sync.Pending
                source = $sync.Source; error = $sync.Error; fetchedAt = [int]$sync.FetchedAt
            }
            $body = $payload | ConvertTo-Json -Compress
        } elseif ($req -match '^GET\s+') {
            $status = "200 OK"
            $body = '{"ok":true,"hint":"GET /kugou.json"}'
        }
        $bytes = [Text.Encoding]::UTF8.GetBytes($body)
        $head = "HTTP/1.1 $status`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`nCache-Control: no-store`r`n`r`n"
        $headBytes = [Text.Encoding]::ASCII.GetBytes($head)
        $stream.Write($headBytes, 0, $headBytes.Length)
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush()
    } catch {
        Write-Host ("[http] $($_.Exception.Message)")
    } finally {
        try { $client.Close() } catch {}
    }
}
```

</details>

`kugou-bridge.cmd` 启动器：

```bat
@echo off
chcp 65001 >nul
title kugou-bridge - 岛仔酷狗歌词桥接
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0kugou-bridge.ps1" %*
echo.
echo 桥接已停止。
pause
```

## 许可

代码与封面均为本人原创，遵循仓内模板的 MIT 许可（见 LICENSE）。
