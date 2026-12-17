# 顶部菜单栏桥接程序：手动启动、停止与登录自启。
# 插件通过 http://127.0.0.1:48735 与本目录的 DaozaiTopBar.ps1 通信。
param(
    [ValidateSet('Start', 'Stop', 'EnableStartup', 'DisableStartup')]
    [string]$Mode = 'Start'
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$helper = Join-Path $here 'DaozaiTopBar.ps1'
$vbs = Join-Path $here 'launch-topbar.vbs'
$statePath = Join-Path $here 'DaozaiTopBar.state.json'
$statusUrl = 'http://127.0.0.1:48735/status'
$quitUrl = 'http://127.0.0.1:48735/quit'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName = 'DaozaiTopBar'

function Set-StartupValue {
    param([string]$Name, [string]$Value)
    try {
        Set-ItemProperty -Path $runKey -Name $Name -Value $Value -ErrorAction Stop
    } catch {
        & reg.exe add 'HKCU\Software\Microsoft\Windows\CurrentVersion\Run' /v $Name /t REG_SZ /d $Value /f | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "设置登录自启失败：$Value" }
    }
}

function Get-PairingToken {
    if (-not (Test-Path -LiteralPath $statePath)) { return '' }
    try {
        $state = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
        $token = [string]$state.pairing_token
        if ($token -match '^[0-9a-f]{64}$') { return $token }
    } catch {
    }
    return ''
}

function Invoke-BridgeRequest {
    param(
        [string]$Uri,
        [string]$RequestMethod = 'GET',
        [string]$Body = ''
    )
    $headers = @{}
    $token = Get-PairingToken
    if (-not [string]::IsNullOrWhiteSpace($token)) { $headers['Authorization'] = 'Bearer ' + $token }
    $arguments = @{
        Uri = $Uri
        Method = $RequestMethod
        Headers = $headers
        UseBasicParsing = $true
        TimeoutSec = 2
    }
    if ($RequestMethod -ne 'GET') {
        $arguments['ContentType'] = 'application/json'
        $arguments['Body'] = $Body
    }
    return Invoke-WebRequest @arguments
}

function Test-BridgeRunning {
    try {
        $response = Invoke-BridgeRequest -Uri $statusUrl
        return ($response.StatusCode -eq 200)
    } catch {
        return $false
    }
}

function Invoke-Start {
    if (-not (Test-Path -LiteralPath $helper -PathType Leaf)) {
        throw '缺少 DaozaiTopBar.ps1，请完整复制桥接目录。'
    }
    if (-not (Test-Path -LiteralPath $vbs -PathType Leaf)) {
        throw '缺少 launch-topbar.vbs，请完整复制桥接目录。'
    }
    if (Test-BridgeRunning) {
        Write-Host '顶部菜单栏后台已在运行。'
        return
    }
    $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
    Start-Process -FilePath $wscript -ArgumentList @('"' + $vbs + '"') -WindowStyle Hidden
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 300
        if (Test-BridgeRunning) {
            Write-Host '顶部菜单栏后台已启动。'
            return
        }
    }
    throw '后台没有在 12 秒内启动，请查看同目录的 daozai-topbar.log。'
}

function Invoke-Stop {
    if (-not (Test-BridgeRunning)) {
        Write-Host '顶部菜单栏后台当前没有在运行。'
        return
    }
    try {
        Invoke-BridgeRequest -Uri $quitUrl -RequestMethod 'POST' -Body '{"enabled":false}' | Out-Null
    } catch {
    }
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 300
        if (-not (Test-BridgeRunning)) {
            Write-Host '顶部菜单栏后台已停止。'
            return
        }
    }
    Write-Host '已发送停止请求；若进程仍未退出，请查看 daozai-topbar.log。'
}

function Enable-BridgeStartup {
    $command = 'wscript.exe "' + $vbs + '"'
    Set-StartupValue -Name $runName -Value $command
    Write-Host "已开启登录自启：$command"
}

function Disable-BridgeStartup {
    if (Get-ItemProperty -Path $runKey -Name $runName -ErrorAction SilentlyContinue) {
        Remove-ItemProperty -Path $runKey -Name $runName
        Write-Host '已关闭登录自启。'
    } else {
        Write-Host '登录自启原本没有开启。'
    }
}

switch ($Mode) {
    'Start' { Invoke-Start }
    'Stop' { Invoke-Stop }
    'EnableStartup' { Enable-BridgeStartup }
    'DisableStartup' { Disable-BridgeStartup }
}
