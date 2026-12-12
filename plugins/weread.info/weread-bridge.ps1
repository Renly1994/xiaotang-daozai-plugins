# weread-bridge.ps1 - local loopback bridge for the Daozai "weread.info" plugin.
#
# The Daozai plugin host can only GET a local loopback URL, while the WeRead
# agent gateway requires POST with a JSON body. This tiny HTTP server bridges
# the two: it periodically POSTs /readdata/detail (weekly / monthly /
# annually / overall) to the WeRead gateway, keeps a trimmed cache, and serves
# it as JSON on  http://127.0.0.1:<Port>/weread
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File weread-bridge.ps1 -ApiKey wrk-xxxx [-Port 8765] [-CacheMinutes 5]
#   (or set the WEREAD_API_KEY environment variable first, then omit -ApiKey)
#
# Stop it with Ctrl+C.

param(
    [int]$Port = 8765,
    [string]$ApiKey = "",
    [int]$CacheMinutes = 5
)

$ErrorActionPreference = "Stop"

if (-not $ApiKey) { $ApiKey = $env:WEREAD_API_KEY }
if (-not $ApiKey) {
    $ApiKey = Read-Host "Enter WEREAD_API_KEY (wrk-...)"
}

$Gateway = "https://i.weread.qq.com/api/agent/gateway"
$SkillVersion = "1.0.3"
$script:cacheText = $null
$script:cacheAt = [datetime]::MinValue

function Convert-ToCompact {
    param($resp)
    $o = [ordered]@{}
    foreach ($p in @("readDays", "totalReadTime", "dayAverageReadTime", "compare")) {
        if ($null -ne $resp.$p) { $o[$p] = $resp.$p }
    }
    if ($resp.PSObject.Properties["readTimes"]) { $o.readTimes = $resp.readTimes }
    $top = @()
    if ($resp.readLongest) {
        foreach ($b in @($resp.readLongest) | Select-Object -First 3) {
            $t = $null
            if ($b.book -and $b.book.title) { $t = $b.book.title }
            elseif ($b.albumInfo -and $b.albumInfo.title) { $t = $b.albumInfo.title }
            if ($t) { $top += [ordered]@{ title = $t; readTime = $b.readTime } }
        }
    }
    if ($top.Count -gt 0) { $o.top = $top }
    # summary stats (read books / finished / notes ...)
    if ($resp.PSObject.Properties["readStat"]) {
        $stats = @()
        foreach ($s in @($resp.readStat)) {
            if ($s.stat -and $s.counts) { $stats += [ordered]@{ stat = [string]$s.stat; counts = [string]$s.counts } }
        }
        if ($stats.Count -gt 0) { $o.readStat = $stats }
    }
    # preference words / categories (same for every mode, kept per mode for simplicity)
    foreach ($p in @("preferCategoryWord", "preferTimeWord")) {
        if ($resp.PSObject.Properties[$p] -and $resp.$p) { $o[$p] = [string]$resp.$p }
    }
    if ($resp.preferCategory) {
        $cats = @()
        foreach ($c in @($resp.preferCategory) | Select-Object -First 4) {
            if ($c.categoryTitle) { $cats += [ordered]@{ title = [string]$c.categoryTitle; val = $c.val } }
        }
        if ($cats.Count -gt 0) { $o.preferCategory = $cats }
    }
    return $o
}

function Update-Cache {
    $result = [ordered]@{ ok = $true }
    foreach ($mode in @("weekly", "monthly", "annually", "overall")) {
        $body = @{ api_name = "/readdata/detail"; mode = $mode; skill_version = $SkillVersion } | ConvertTo-Json -Compress
        try {
            $resp = Invoke-RestMethod -Uri $Gateway -Method Post -ContentType "application/json" `
                -Headers @{ Authorization = "Bearer $ApiKey" } -Body $body -TimeoutSec 10
            if ($resp.errcode) { throw "weread api errcode $($resp.errcode): $($resp.errmsg)" }
            $result[$mode] = Convert-ToCompact $resp
        }
        catch {
            $script:cacheText = ConvertTo-Json -Compress ([ordered]@{ ok = $false; error = ("weread $mode failed: " + $_.Exception.Message) })
            Write-Host ("[weread-bridge] refresh failed for {0}: {1}" -f $mode, $_.Exception.Message)
            return
        }
    }
    $result.fetchedAt = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $script:cacheText = $result | ConvertTo-Json -Depth 8 -Compress
    $script:cacheAt = [datetime]::Now
    Write-Host ("[weread-bridge] cache refreshed: {0} bytes" -f $script:cacheText.Length)
}

Write-Host "[weread-bridge] warming up cache..."
Update-Cache

Write-Host "[weread-bridge] serving http://127.0.0.1:$Port/weread  (Ctrl+C to stop)"
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
try {
    while ($true) {
        if ($listener.Pending()) {
            $client = $listener.AcceptTcpClient()
            try {
                $stream = $client.GetStream()
                $stream.ReadTimeout = 2000
                $buf = New-Object byte[] 4096
                $n = $stream.Read($buf, 0, $buf.Length) | Out-Null
                $body = $script:cacheText
                if (-not $body) { $body = '{"ok":false,"error":"cache not ready yet, retry in a minute"}' }
                $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
                $head = "HTTP/1.1 200 OK`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`n`r`n"
                $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
                $stream.Write($hb, 0, $hb.Length)
                $stream.Write($bytes, 0, $bytes.Length)
                $stream.Flush()
            }
            catch { }
            finally { $client.Close() }
            continue
        }
        if (-not $listener.Pending() -and (([datetime]::Now - $script:cacheAt).TotalMinutes -ge $CacheMinutes)) {
            Update-Cache
        }
        Start-Sleep -Milliseconds 300
    }
}
finally {
    $listener.Stop()
    Write-Host "[weread-bridge] stopped"
}
