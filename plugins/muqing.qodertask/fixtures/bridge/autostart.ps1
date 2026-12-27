param([Parameter(Position = 0)][string]$Action = "install")

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $root "main.js"))) {
    $root = Split-Path -Parent $root
}
$mainJs = Join-Path $root "main.js"
$vbs = Join-Path $PSScriptRoot "start-hidden.vbs"
$startup = [Environment]::GetFolderPath("Startup")
$lnk = Join-Path $startup "Daozai Qoder Bridge.lnk"
$endpoint = "http://127.0.0.1:17864/qoder"
$health = "http://127.0.0.1:17864/health"
$wscript = Join-Path $env:SystemRoot "System32\wscript.exe"
if ($env:QODER_BRIDGE_TOKEN_FILE) { $tokenFile = $env:QODER_BRIDGE_TOKEN_FILE } else { $tokenFile = Join-Path $env:USERPROFILE ".daozai-qoder-bridge\token" }

function Get-BridgeToken {
    if ($env:QODER_BRIDGE_TOKEN) { return [string]$env:QODER_BRIDGE_TOKEN }
    try {
        if (Test-Path -LiteralPath $tokenFile) {
            $t = (Get-Content -LiteralPath $tokenFile -Raw).Trim()
            if ($t) { return $t }
        }
    } catch {
    }
    return ""
}

function Test-Bridge {
    try {
        $token = Get-BridgeToken
        if (-not $token) { return $false }
        $headers = @{ Authorization = "Bearer " + $token }
        $r = Invoke-RestMethod -Uri $health -Headers $headers -TimeoutSec 2
        return ($r.service -eq "daozai-qoder-bridge")
    } catch {
        return $false
    }
}

function Get-BridgeProcesses {
    $list = @()
    try {
        Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
            $cmd = [string]$_.CommandLine
            if ($cmd -and $cmd.IndexOf($mainJs, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -and $cmd -match "--bridge") {
                $list += $_
            }
        }
    } catch {
    }
    return $list
}

if ($Action -eq "install") {
    if (-not (Test-Path -LiteralPath $mainJs)) {
        Write-Output ("ERROR: main.js not found: " + $mainJs)
        exit 1
    }
    if (-not (Test-Path -LiteralPath $vbs)) {
        Write-Output ("ERROR: start-hidden.vbs not found: " + $vbs)
        exit 1
    }
    $nodeCmd = Get-Command "node.exe" -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        Write-Output "ERROR: Node.js (node.exe) not found in PATH. Please install Node.js 18 or newer."
        exit 1
    }
    $node = $nodeCmd.Source
    if (-not $node) { $node = $nodeCmd.Path }
    if (-not $node) { $node = "node.exe" }

    $wsh = New-Object -ComObject WScript.Shell
    $sc = $wsh.CreateShortcut($lnk)
    $sc.TargetPath = $wscript
    $sc.Arguments = '"' + $vbs + '" "' + $node + '"'
    $sc.WorkingDirectory = $root
    $sc.WindowStyle = 7
    $sc.Description = "Daozai Qoder read-only bridge (hidden)"
    $sc.Save()
    if (-not (Test-Path -LiteralPath $lnk)) {
        Write-Output "ERROR: failed to create startup shortcut."
        exit 1
    }
    Write-Output ("Autostart installed (Startup folder): " + $lnk)
    Write-Output ("  node.exe: " + $node)

    if (Test-Bridge) {
        Write-Output "Bridge is already running: http://127.0.0.1:17864/qoder"
    } else {
        Start-Process -FilePath $wscript -ArgumentList ('"' + $vbs + '" "' + $node + '"') -WindowStyle Hidden
        $ok = $false
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-Bridge) { $ok = $true; break }
        }
        if ($ok) {
            Write-Output "Bridge started in background: http://127.0.0.1:17864/qoder"
        } else {
            Write-Output "WARN: autostart is installed, but the bridge did not answer yet."
            Write-Output "      Check Node.js and run bridge\启动桥接.cmd once to see errors."
        }
    }
    $token = Get-BridgeToken
    if ($token) {
        Write-Output ("Pairing credential (paste into Daozai authorization): " + $token)
        Write-Output ("Credential file: " + $tokenFile)
    } else {
        Write-Output "Pairing credential file was not created yet. Run bridge\检查桥接.cmd after the bridge starts."
    }
    Write-Output "Next: in plugin settings authorize http://127.0.0.1:17864/qoder and enter the pairing credential."
    exit 0
}

if ($Action -eq "uninstall") {
    $removed = $false
    if (Test-Path -LiteralPath $lnk) {
        Remove-Item -LiteralPath $lnk -Force
        $removed = $true
        Write-Output ("Autostart removed: " + $lnk)
    } else {
        Write-Output "Autostart shortcut was not present in Startup folder."
    }
    # Defensive cleanup in case an older registry Run entry was used for this bridge.
    try {
        $runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
        $props = Get-ItemProperty -Path $runKey -ErrorAction Stop
        foreach ($p in $props.PSObject.Properties) {
            if ($p.Name -like "Daozai*Qoder*Bridge*" -and ([string]$p.Value).IndexOf($PSScriptRoot, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
                Remove-ItemProperty -Path $runKey -Name $p.Name -ErrorAction SilentlyContinue
                Write-Output ("Removed registry Run entry: " + $p.Name)
                $removed = $true
            }
        }
    } catch {
    }
    $procs = @(Get-BridgeProcesses)
    if ($procs.Count -gt 0) {
        foreach ($p in $procs) {
            try {
                Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
                Write-Output ("Stopped bridge process: PID " + $p.ProcessId)
            } catch {
                Write-Output ("WARN: could not stop PID " + $p.ProcessId + ": " + $_.Exception.Message)
            }
        }
        for ($i = 0; $i -lt 10; $i++) {
            Start-Sleep -Milliseconds 300
            if (-not (Test-Bridge)) { break }
        }
    } else {
        Write-Output "No running autostart bridge process was found."
    }
    if (Test-Bridge) {
        Write-Output "NOTE: something is still answering on http://127.0.0.1:17864 (started manually?)."
    } else {
        Write-Output "Bridge is not running now."
    }
    exit 0
}

if ($Action -eq "status") {
    if (Test-Path -LiteralPath $lnk) {
        Write-Output ("Autostart: installed (" + $lnk + ")")
    } else {
        Write-Output "Autostart: not installed"
    }
    if (Test-Bridge) { Write-Output "Bridge: running at http://127.0.0.1:17864/qoder (Bearer credential accepted)" } else { Write-Output "Bridge: not reachable (or credential rejected)" }
    $token = Get-BridgeToken
    if ($token) { Write-Output ("Pairing credential: " + $token) } else { Write-Output ("Pairing credential: not found (" + $tokenFile + ")") }
    $procs = @(Get-BridgeProcesses)
    foreach ($p in $procs) { Write-Output ("Process: PID " + $p.ProcessId + " " + $p.CommandLine) }
    exit 0
}

Write-Output "Usage: autostart.ps1 [install|uninstall|status]"
exit 2
