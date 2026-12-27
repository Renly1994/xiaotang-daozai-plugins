# 顶部菜单栏桥接程序安装脚本。
# 把本目录的程序复制到固定位置，停止同端口的旧后台，启动新后台，并显示岛仔授权所需的配对凭据。
param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'DaozaiTopBar'),
    [int]$Port = 48735,
    [ValidateSet('ask', 'yes', 'no')]
    [string]$Startup = 'ask',
    [switch]$NoClipboard
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$statusUrl = 'http://127.0.0.1:' + $Port + '/status'
$quitUrl = 'http://127.0.0.1:' + $Port + '/quit'
$statePath = Join-Path $InstallDir 'DaozaiTopBar.state.json'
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

function Remove-OwnedStartupValue {
    param([string]$LaunchVbs)
    try {
        $current = [string](Get-ItemProperty -Path $runKey -Name $runName -ErrorAction Stop).$runName
        if (-not [string]::IsNullOrWhiteSpace($current) -and
            $current.IndexOf($LaunchVbs, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
            Remove-ItemProperty -Path $runKey -Name $runName -ErrorAction Stop
            return $true
        }
    } catch {
    }
    return $false
}

function Get-PairingTokenFromState {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return '' }
    try {
        $state = Get-Content -LiteralPath $Path -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
        $token = [string]$state.pairing_token
        if ($token -match '^[0-9a-f]{64}$') { return $token }
    } catch {
    }
    return ''
}

function Invoke-StatusRequest {
    param([string]$Token)
    try {
        $headers = @{}
        if (-not [string]::IsNullOrWhiteSpace($Token)) { $headers['Authorization'] = 'Bearer ' + $Token }
        $response = Invoke-WebRequest -Uri $statusUrl -Headers $headers -UseBasicParsing -TimeoutSec 2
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

function Stop-ExistingBridge {
    param([string]$Token)
    try {
        $headers = @{}
        if (-not [string]::IsNullOrWhiteSpace($Token)) { $headers['Authorization'] = 'Bearer ' + $Token }
        Invoke-WebRequest -Uri $quitUrl -Method Post -ContentType 'application/json' -Headers $headers -Body '{"enabled":false}' -UseBasicParsing -TimeoutSec 3 | Out-Null
    } catch {
    }
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 300
        if (-not (Test-PortOpen)) { break }
    }
}

foreach ($name in $sourceFiles) {
    if (-not (Test-Path -LiteralPath (Join-Path $here $name) -PathType Leaf)) {
        throw "桥接安装包不完整，缺少：$name"
    }
}

$existingToken = Get-PairingTokenFromState $statePath
$existing = $null
if (-not [string]::IsNullOrWhiteSpace($existingToken)) {
    $existing = Invoke-StatusRequest -Token $existingToken
}
if ($null -eq $existing) {
    # 兼容尚未启用配对凭据的旧版后台。
    $existing = Invoke-StatusRequest -Token ''
}
if ($null -ne $existing) {
    Write-Host '检测到同端口的旧后台，正在停止…'
    Stop-ExistingBridge -Token $existingToken
    if (Test-PortOpen) {
        throw "端口 $Port 上的旧后台没有退出，请先在旧安装目录运行 stop-topbar.cmd 后重试。"
    }
} elseif (Test-PortOpen) {
    throw "端口 $Port 已被其他程序或需要配对凭据的后台占用，请先停止占用该端口的程序再重试。"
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
shell.Run "powershell.exe -NoLogo -NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File """ & helper & """ -Port $Port", 0, False
"@
[IO.File]::WriteAllText((Join-Path $InstallDir 'launch-topbar.vbs'), $vbs, [Text.Encoding]::ASCII)

$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
Start-Process -FilePath $wscript -ArgumentList @('"' + (Join-Path $InstallDir 'launch-topbar.vbs') + '"') -WindowStyle Hidden

$token = Get-PairingTokenFromState $statePath
$started = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    if ([string]::IsNullOrWhiteSpace($token)) { $token = Get-PairingTokenFromState $statePath }
    if (-not [string]::IsNullOrWhiteSpace($token) -and $null -ne (Invoke-StatusRequest -Token $token)) {
        $started = $true
        break
    }
}
if (-not $started) {
    throw "后台没有在 30 秒内启动，请查看 $InstallDir\daozai-topbar.log。"
}

$choice = $Startup
if ($choice -eq 'ask') {
    if ([Console]::IsInputRedirected -or -not [Environment]::UserInteractive) {
        $choice = 'no'
    } else {
        $answer = (Read-Host '是否在登录 Windows 时自动启动顶部菜单栏？（输入 y 启用，直接回车 = 不启用）').Trim().ToLowerInvariant()
        if ($answer -eq 'y' -or $answer -eq 'yes') { $choice = 'yes' } else { $choice = 'no' }
    }
}

$launchVbs = Join-Path $InstallDir 'launch-topbar.vbs'
if ($choice -eq 'yes') {
    $command = 'wscript.exe "' + $launchVbs + '"'
    Set-StartupValue -Name $runName -Value $command
} else {
    [void](Remove-OwnedStartupValue -LaunchVbs $launchVbs)
}

Write-Host ''
Write-Host '顶部菜单栏桥接程序安装完成。'
Write-Host "安装位置：$InstallDir"
Write-Host "后台状态：$statusUrl"
if ($choice -eq 'yes') {
    Write-Host '已开启登录自启。'
} else {
    Write-Host '未启用登录自启；需要时运行安装目录中的 enable-startup.cmd。'
}
Write-Host ''
Write-Host '接下来回到岛仔：'
Write-Host '  设置 → 插件 → 已安装 → 顶部菜单栏 → 授权数据源'
Write-Host "  读取地址：$statusUrl"
Write-Host '  写入路径：/enable、/disable'
Write-Host '  配对凭据（只填下面这串，不要加 Bearer 或空格）：'
Write-Host "  $token"
Write-Host '  启用插件，在状态页点「开启」。'
Write-Host ''
if (-not $NoClipboard) {
    $copied = $false
    try {
        Set-Clipboard -Value $token -ErrorAction Stop
        $copied = $true
    } catch {
    }
    if ($copied) { Write-Host '（配对凭据已复制到剪贴板。）' }
}
Write-Host "停止后台：$InstallDir\stop-topbar.cmd"
Write-Host "取消登录自启：$InstallDir\disable-startup.cmd"
