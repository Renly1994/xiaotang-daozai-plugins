param(
  [ValidateSet('Setup', 'Start', 'Stop', 'Status', 'EnableStartup', 'DisableStartup')]
  [string]$Mode = 'Start'
)

$ErrorActionPreference = 'Stop'
$BaseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ScriptPath = Join-Path $BaseDir 'bridge.js'
$OutFile = Join-Path $BaseDir 'progress.json'
$PidFile = Join-Path $BaseDir 'bridge.pid'
$LogFile = Join-Path $BaseDir 'bridge.log'
$ErrFile = Join-Path $BaseDir 'bridge.err.log'
$StartupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'DaozaiAntigravityMonitor.lnk'

function Get-BridgeProcs {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like '*bridge.js*' -and $_.CommandLine -like "*$BaseDir*" }
}

function Copy-SnapshotPath {
  Write-Host ''
  Write-Host '请在岛仔「授权数据源」选择该文件：'
  Write-Host "  $OutFile"
  try {
    Set-Clipboard -Value $OutFile -ErrorAction Stop
    Write-Host '（已自动复制到剪贴板，在选文件窗口按 Ctrl+V 即可粘贴。）'
  } catch {
    Write-Host '（无法访问剪贴板，请手动复制上方路径。）'
  }
}

function Start-Bridge {
  $existing = @(Get-BridgeProcs)
  if ($existing.Count -gt 0) {
    Write-Output "桥接器已在运行 (PID: $($existing[0].ProcessId))。"
    return
  }
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $nodeCmd) {
    throw '未找到 node.exe，请先安装 Node.js 18 或更高版本：https://nodejs.org/'
  }
  $proc = Start-Process -FilePath $nodeCmd.Source `
    -ArgumentList @("`"$ScriptPath`"") `
    -WorkingDirectory $BaseDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $LogFile `
    -RedirectStandardError $ErrFile `
    -PassThru

  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Milliseconds 300
    if (Test-Path -LiteralPath $OutFile) { break }
  }
  if (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue) {
    Write-Output "已启动 Antigravity 桥接器 (PID: $($proc.Id))。"
  } else {
    throw "桥接器启动失败，请检查 $ErrFile"
  }
}

function Stop-Bridge {
  $stopFile = Join-Path $BaseDir 'stop.request'
  $procs = @(Get-BridgeProcs)
  if ($procs.Count -eq 0) {
    Write-Output '桥接器当前未运行。'
  } else {
    Set-Content -LiteralPath $stopFile -Value 'stop' -Encoding ASCII
    for ($i = 0; $i -lt 15; $i++) {
      Start-Sleep -Milliseconds 250
      if (@(Get-BridgeProcs).Count -eq 0) { break }
    }
    foreach ($p in @(Get-BridgeProcs)) {
      Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Write-Output '桥接器已停止。'
  }
  if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue }
}

function Enable-Startup {
  $wsh = New-Object -ComObject WScript.Shell
  $sc = $wsh.CreateShortcut($StartupLnk)
  $sc.TargetPath = (Join-Path $env:SystemRoot 'System32\wscript.exe')
  $sc.Arguments = "`"$(Join-Path $BaseDir 'launch.vbs')`""
  $sc.WorkingDirectory = $BaseDir
  $sc.Description = 'Daozai Antigravity Monitor Bridge'
  $sc.Save()
  Write-Output "已开启登录自启：$StartupLnk"
}

function Disable-Startup {
  if (Test-Path -LiteralPath $StartupLnk) {
    Remove-Item -LiteralPath $StartupLnk -Force
    Write-Output '已关闭登录自启。'
  } else {
    Write-Output '登录自启原本未开启。'
  }
}

switch ($Mode) {
  'Setup' {
    $ans = Read-Host '是否开启登录 Windows 时静默自启？(Y/N，默认 N)'
    if ($ans -match '^[Yy]') { Enable-Startup }
    Start-Bridge
    Copy-SnapshotPath
  }
  'Start' { Start-Bridge }
  'Stop' { Stop-Bridge }
  'Status' {
    $procs = @(Get-BridgeProcs)
    if ($procs.Count -gt 0) {
      Write-Output "Running (PID: $(($procs | ForEach-Object ProcessId) -join ', '))"
    } else {
      Write-Output 'Stopped'
    }
  }
  'EnableStartup' { Enable-Startup }
  'DisableStartup' { Disable-Startup }
}
