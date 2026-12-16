# 顶部菜单栏桥接程序安装脚本。
# 把本目录的程序复制到固定位置，停止同端口的旧后台，启动新后台并设置登录自启。
param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'DaozaiTopBar'),
    [int]$Port = 48735,
    [switch]$NoStartup
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$statusUrl = 'http://127.0.0.1:' + $Port + '/status'
$quitUrl = 'http://127.0.0.1:' + $Port + '/quit'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName = 'DaozaiTopBar'
$sourceFiles = @(
    'DaozaiTopBar.ps1',
    'TopBarWindow.cs',
    'TopBarPopups.cs',
    'LICENSE',
    'README.md',
    'bridge.ps1',
    'start-topbar.cmd',
    'stop-topbar.cmd',
    'enable-startup.cmd',
    'disable-startup.cmd'
)

function Set-StartupValue {
    param([string]$Name, [string]$Value)
    try {
        Set-ItemProperty -Path $runKey -Name $Name -Value $Value -ErrorAction Stop
    } catch {
        & reg.exe add 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run' /v $Name /t REG_SZ /d $Value /f | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "设置登录自启失败：$Value" }
    }
}

function Get-TopBarStatus {
    try {
        $response = Invoke-WebRequest -Uri $statusUrl -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -ne 200) { return $null }
        $data = $response.Content | ConvertFrom-Json
        if ($null -ne $data -and $data.ok -eq $true) { return $data }
        return $null
    } catch {
        return $null
    }
}

function Test-PortOpen {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $client.Connect('127.0.0.1', $Port)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

foreach ($name in $sourceFiles) {
    if (-not (Test-Path -LiteralPath (Join-Path $here $name) -PathType Leaf)) {
        throw "桥接安装包不完整，缺少：$name"
    }
}

$existing = Get-TopBarStatus
if ($null -ne $existing) {
    Write-Host '检测到同端口的旧后台，正在停止…'
    try {
        Invoke-WebRequest -Uri $quitUrl -Method Post -ContentType 'application/json' -Body '{"enabled":false}' -UseBasicParsing -TimeoutSec 3 | Out-Null
    } catch {
    }
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 300
        if (-not (Test-PortOpen)) { break }
    }
    if (Test-PortOpen) {
        throw "端口 $Port 上的旧后台没有退出，请先运行旧目录里的 stop-topbar.cmd 后重试。"
    }
} elseif (Test-PortOpen) {
    throw "端口 $Port 已被其他程序占用，无法启动顶部菜单栏后台。"
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
foreach ($name in $sourceFiles) {
    Copy-Item -LiteralPath (Join-Path $here $name) -Destination (Join-Path $InstallDir $name) -Force
}

$vbs = @"
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
base = fso.GetParentFolderName(WScript.ScriptFullName)
helper = base & "\DaozaiTopBar.ps1"
shell.Run "powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & helper & """ -Port $Port", 0, False
"@
[IO.File]::WriteAllText((Join-Path $InstallDir 'launch-topbar.vbs'), $vbs, [Text.Encoding]::ASCII)

$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
Start-Process -FilePath $wscript -ArgumentList @('"' + (Join-Path $InstallDir 'launch-topbar.vbs') + '"') -WindowStyle Hidden

$started = $false
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    if ($null -ne (Get-TopBarStatus)) { $started = $true; break }
}
if (-not $started) {
    throw "后台没有在 20 秒内启动，请查看 $InstallDir\daozai-topbar.log。"
}

if (-not $NoStartup) {
    $command = 'wscript.exe "' + (Join-Path $InstallDir 'launch-topbar.vbs') + '"'
    Set-StartupValue -Name $runName -Value $command
}

Write-Host ''
Write-Host '顶部菜单栏桥接程序安装完成。'
Write-Host "安装位置：$InstallDir"
Write-Host "后台状态：$statusUrl"
if ($NoStartup) {
    Write-Host '已跳过登录自启设置。'
} else {
    Write-Host '已开启登录自启。'
}
Write-Host ''
Write-Host '接下来回到岛仔：'
Write-Host '  设置 → 插件 → 已安装 → 顶部菜单栏 → 授权数据源'
Write-Host "  读取地址：$statusUrl"
Write-Host '  写入路径：/enable、/disable'
Write-Host '  启用插件，在状态页点「开启」。'
Write-Host ''
Write-Host "停止后台：$InstallDir\stop-topbar.cmd"
Write-Host "取消登录自启：$InstallDir\disable-startup.cmd"
