param(
    [int]$Port = 48735
)

$ErrorActionPreference = 'Stop'
$script:ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$script:LogPath = Join-Path $script:ScriptDir 'daozai-topbar.log'
$script:StatePath = Join-Path $script:ScriptDir 'DaozaiTopBar.state.json'
$script:HelpPath = Join-Path $script:ScriptDir 'README.md'
$script:PluginRecordPath = Join-Path $env:APPDATA 'Daozai\local-plugins\local-jerry.topbar.json'
$script:StatusUrl = 'http://127.0.0.1:' + $Port + '/status'
$script:AllowedHosts = @(('127.0.0.1:' + $Port), ('localhost:' + $Port))
$script:DaozaiSettingsPath = Join-Path $env:APPDATA 'Daozai\settings.txt'

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Path @(
    (Join-Path $script:ScriptDir 'TopBarWindow.cs'),
    (Join-Path $script:ScriptDir 'TopBarPopups.cs')
) -ReferencedAssemblies @('System.Drawing', 'System.Windows.Forms', 'System.Management')
[TopBarWindow]::InitDpi()

function Write-TopBarLog {
    param([string]$Message)
    $line = '{0} {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Message
    try { Add-Content -LiteralPath $script:LogPath -Value $line -Encoding UTF8 } catch { }
}

function Convert-ToFlag {
    param($Value, [bool]$Default)
    if ($null -eq $Value) { return $Default }
    if ($Value -is [bool]) { return $Value }
    $text = ([string]$Value).Trim().ToLowerInvariant()
    if ($text -eq 'true' -or $text -eq '1') { return $true }
    if ($text -eq 'false' -or $text -eq '0') { return $false }
    return $Default
}

function Convert-ToStrictFlag {
    param($Value)
    if ($null -eq $Value) { return $null }
    if ($Value -is [bool]) { return $Value }
    $text = ([string]$Value).Trim().ToLowerInvariant()
    if ($text -eq 'true' -or $text -eq '1') { return $true }
    if ($text -eq 'false' -or $text -eq '0') { return $false }
    return $null
}

function Convert-ToPercent {
    param($Value)
    if ($null -eq $Value) { return $null }
    $text = ([string]$Value).Trim()
    if ([string]::IsNullOrWhiteSpace($text)) { return $null }
    $number = 0.0
    if (-not [double]::TryParse($text, [ref]$number)) { return $null }
    if ($number -lt 0) { $number = 0 }
    if ($number -gt 100) { $number = 100 }
    return [int][Math]::Round($number)
}

function New-PairingToken {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Test-PairingToken {
    param([string]$Value)
    return ($Value -match '^[0-9a-f]{64}$')
}

function Initialize-WinRtRadio {
    if ($script:WinRtReady) { return $true }
    try {
        Add-Type -AssemblyName System.Runtime.WindowsRuntime -ErrorAction Stop
        $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
        $null = [Windows.Devices.Radios.RadioKind, Windows.System.Devices, ContentType = WindowsRuntime]
        $null = [Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType = WindowsRuntime]
        $script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
            $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
        })[0]
        if ($null -eq $script:AsTaskGeneric) { return $false }
        $script:WinRtReady = $true
        return $true
    } catch {
        Write-TopBarLog ("WinRT radio init failed: {0}" -f $_.Exception.Message)
        return $false
    }
}

function Await-WinRt {
    param($Operation, [Type]$ResultType)
    $task = $script:AsTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    $task.Wait()
    return $task.Result
}

function Get-RadioStates {
    try {
        if (-not (Initialize-WinRtRadio)) { return $null }
        $access = Await-WinRt ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
        if ([string]$access -ne 'Allowed') { return $null }
        $radios = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        $result = @{ WifiAvailable = $false; WifiOn = $false; BluetoothAvailable = $false; BluetoothOn = $false }
        foreach ($radio in $radios) {
            $kind = [string]$radio.Kind
            $on = ([string]$radio.State -eq 'On')
            if ($kind -eq 'WiFi') {
                $result.WifiAvailable = $true
                $result.WifiOn = $on
            } elseif ($kind -eq 'Bluetooth') {
                $result.BluetoothAvailable = $true
                $result.BluetoothOn = $on
            }
        }
        return $result
    } catch {
        Write-TopBarLog ("radio state failed: {0}" -f $_.Exception.Message)
        return $null
    }
}

function Set-RadioState {
    param([string]$Kind, [bool]$On)
    try {
        if (-not (Initialize-WinRtRadio)) { return $false }
        $radios = Await-WinRt ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
        foreach ($radio in $radios) {
            if ([string]$radio.Kind -ne $Kind) { continue }
            $target = if ($On) { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
            $result = Await-WinRt ($radio.SetStateAsync($target)) ([Windows.Devices.Radios.RadioAccessStatus])
            return ([string]$result -eq 'Allowed')
        }
    } catch {
        Write-TopBarLog ("radio toggle failed: {0}" -f $_.Exception.Message)
    }
    return $false
}

function Update-RadioStates {
    $states = Get-RadioStates
    if ($null -eq $states) { return }
    $script:WifiAvailable = [bool]$states.WifiAvailable
    $script:WifiOn = [bool]$states.WifiOn
    $script:BluetoothAvailable = [bool]$states.BluetoothAvailable
    $script:BluetoothOn = [bool]$states.BluetoothOn
    try {
        [TopBarWindow]::SetRadioStates($script:WifiAvailable, $script:WifiOn, $script:BluetoothAvailable, $script:BluetoothOn)
    } catch { }
}

function Toggle-Radio {
    param([string]$Kind)
    $states = Get-RadioStates
    if ($null -eq $states) { return }
    if ($Kind -eq 'wifi') {
        if (-not $states.WifiAvailable) { return }
        $target = -not [bool]$states.WifiOn
        [void](Set-RadioState -Kind 'WiFi' -On $target)
    } elseif ($Kind -eq 'bluetooth') {
        if (-not $states.BluetoothAvailable) { return }
        $target = -not [bool]$states.BluetoothOn
        [void](Set-RadioState -Kind 'Bluetooth' -On $target)
    }
    Update-RadioStates
}

$script:Listener = $null
$script:Quit = $false
$script:Enabled = $false
$script:ShowMenus = $true
$script:ShowClock = $true
$script:ShowDate = $true
$script:ShowBattery = $true
$script:ShowRadioStatus = $true
$script:ShowControlCenter = $true
$script:BarStyle = 'default'
$script:BarTransparency = 30
$script:BarFrost = 0
$script:AvatarPath = ''
$script:AvatarShape = 'circle'
$script:WallpaperFolder = 'C:\Windows\Web\Wallpaper\Windows'
$script:WallpaperIndex = 0
$script:QuickFoldersRaw = '[]'
$script:PairingToken = ''
$script:LastPluginValues = @{}
$script:UiShown = $false
$script:UiSignature = ''
$script:BarError = ''
$script:SettingsDock = 'top'
$script:SettingsMinimal = $false
$script:SettingsSize = 100
$script:SettingsReadAt = [DateTime]::MinValue
$script:PluginActive = $false
$script:PluginSyncAt = [DateTime]::MinValue
$script:HousekeepingAt = [DateTime]::MinValue
$script:RadioSyncAt = [DateTime]::MinValue
$script:WinRtReady = $false
$script:AsTaskGeneric = $null
$script:WifiAvailable = $false
$script:WifiOn = $false
$script:BluetoothAvailable = $false
$script:BluetoothOn = $false

function Read-DaozaiSettings {
    $result = @{ dock = 'top'; minimal = $false; island_size = 100 }
    if (Test-Path -LiteralPath $script:DaozaiSettingsPath) {
        try {
            foreach ($line in Get-Content -LiteralPath $script:DaozaiSettingsPath -Encoding UTF8 -ErrorAction Stop) {
                $index = $line.IndexOf('=')
                if ($index -gt 0) { $result[$line.Substring(0, $index)] = $line.Substring($index + 1) }
            }
        } catch { }
    }
    $script:SettingsDock = [string]$result.dock
    if (@('top', 'bottom', 'left', 'right') -notcontains $script:SettingsDock) { $script:SettingsDock = 'top' }
    $script:SettingsMinimal = ([string]$result.minimal -eq '1')
    $size = 100
    if ([int]::TryParse([string]$result.island_size, [ref]$size) -and $size -ge 40 -and $size -le 250) {
        $script:SettingsSize = $size
    }
    $script:SettingsReadAt = Get-Date
}

function Read-SavedState {
    if (-not (Test-Path -LiteralPath $script:StatePath)) { return }
    try {
        $state = Get-Content -LiteralPath $script:StatePath -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
        if ($null -eq $state) { return }
        $script:Enabled = Convert-ToFlag $state.enabled $false
        $script:ShowMenus = Convert-ToFlag $state.show_menus $true
        $script:ShowClock = Convert-ToFlag $state.show_clock $true
        $script:ShowDate = Convert-ToFlag $state.show_date $true
        $script:ShowBattery = Convert-ToFlag $state.show_battery $true
        $script:ShowRadioStatus = Convert-ToFlag $state.show_radio_status $true
        $script:ShowControlCenter = Convert-ToFlag $state.show_control_center $true
        $style = [string]$state.bar_style
        if (@('default', 'translucent', 'glass_dark', 'glass_light') -notcontains $style) { $style = 'default' }
        $script:BarStyle = $style
        $transparency = Convert-ToPercent $state.bar_transparency
        if ($null -ne $transparency) { $script:BarTransparency = [int]$transparency }
        $frost = Convert-ToPercent $state.bar_frost
        if ($null -ne $frost) { $script:BarFrost = [int]$frost }
        $shape = [string]$state.avatar_shape
        if (@('circle', 'rounded') -notcontains $shape) { $shape = 'circle' }
        $script:AvatarShape = $shape
        $script:AvatarPath = [string]$state.avatar_path
        if ($script:AvatarPath -eq '默认') { $script:AvatarPath = '' }
        $wallpaper = [string]$state.wallpaper_folder
        if (-not [string]::IsNullOrWhiteSpace($wallpaper)) { $script:WallpaperFolder = $wallpaper }
        $index = 0
        if ([int]::TryParse([string]$state.wallpaper_index, [ref]$index) -and $index -ge 0) { $script:WallpaperIndex = $index }
        $quick = [string]$state.quick_folders
        if (-not [string]::IsNullOrWhiteSpace($quick)) {
            try {
                $null = $quick | ConvertFrom-Json -ErrorAction Stop
                $script:QuickFoldersRaw = $quick
            } catch { }
        }
        $script:LastPluginValues = @{}
        if ($null -ne $state.last_plugin_values) {
            foreach ($property in $state.last_plugin_values.PSObject.Properties) {
                $script:LastPluginValues[$property.Name] = [string]$property.Value
            }
        }
        $token = [string]$state.pairing_token
        if (Test-PairingToken $token) { $script:PairingToken = $token } else { $script:PairingToken = '' }
    } catch {
        Write-TopBarLog ("state read failed: {0}" -f $_.Exception.Message)
    }
}

function Save-State {
    try {
        $lastValues = [ordered]@{}
        foreach ($key in ($script:LastPluginValues.Keys | Sort-Object)) {
            $lastValues[[string]$key] = [string]$script:LastPluginValues[$key]
        }
        $state = [ordered]@{
            enabled = [bool]$script:Enabled
            show_menus = [bool]$script:ShowMenus
            show_clock = [bool]$script:ShowClock
            show_date = [bool]$script:ShowDate
            show_battery = [bool]$script:ShowBattery
            show_radio_status = [bool]$script:ShowRadioStatus
            show_control_center = [bool]$script:ShowControlCenter
            bar_style = [string]$script:BarStyle
            bar_transparency = [int]$script:BarTransparency
            bar_frost = [int]$script:BarFrost
            avatar_path = [string]$script:AvatarPath
            avatar_shape = [string]$script:AvatarShape
            wallpaper_folder = [string]$script:WallpaperFolder
            wallpaper_index = [int]$script:WallpaperIndex
            quick_folders = [string]$script:QuickFoldersRaw
            pairing_token = [string]$script:PairingToken
            last_plugin_values = $lastValues
        }
        $json = $state | ConvertTo-Json -Compress
        [IO.File]::WriteAllText($script:StatePath, $json, (New-Object System.Text.UTF8Encoding($false)))
    } catch {
        Write-TopBarLog ("state save failed: {0}" -f $_.Exception.Message)
    }
}

function Get-QuickFolderEntries {
    $result = @()
    if ([string]::IsNullOrWhiteSpace($script:QuickFoldersRaw)) { return @() }
    try { $parsed = $script:QuickFoldersRaw | ConvertFrom-Json -ErrorAction Stop } catch { return @() }
    foreach ($item in @($parsed)) {
        if ($result.Count -ge 5) { break }
        if ($null -eq $item) { continue }
        $name = [string]$item.name
        $path = [string]$item.path
        if ([string]::IsNullOrWhiteSpace($path)) { continue }
        if ([string]::IsNullOrWhiteSpace($name)) {
            $trimmed = $path.TrimEnd('\', '/')
            $name = Split-Path -Leaf $trimmed
            if ([string]::IsNullOrWhiteSpace($name)) { $name = $path }
        }
        $result += @{ Name = $name; Path = $path }
    }
    return @($result)
}

function Add-QuickFolder {
    param([string]$Path)
    try {
        if ([string]::IsNullOrWhiteSpace($Path)) { return }
        if (-not (Test-Path -LiteralPath $Path -PathType Container)) { return }
        $items = New-Object System.Collections.ArrayList
        if (-not [string]::IsNullOrWhiteSpace($script:QuickFoldersRaw)) {
            try {
                $parsed = $script:QuickFoldersRaw | ConvertFrom-Json -ErrorAction Stop
                foreach ($item in @($parsed)) {
                    if ($null -eq $item) { continue }
                    $p = [string]$item.path
                    if ([string]::IsNullOrWhiteSpace($p)) { continue }
                    $n = [string]$item.name
                    if ([string]::IsNullOrWhiteSpace($n)) { $n = Split-Path -Leaf ($p.TrimEnd('\', '/')) }
                    [void]$items.Add([ordered]@{ name = $n; path = $p })
                }
            } catch { }
        }
        $exists = $false
        foreach ($item in $items) {
            if ([string]::Equals([string]$item.path, $Path, [System.StringComparison]::OrdinalIgnoreCase)) { $exists = $true; break }
        }
        if ($exists) { return }
        if ($items.Count -ge 5) {
            Write-TopBarLog 'quick folder limit reached'
            return
        }
        $name = Split-Path -Leaf ($Path.TrimEnd('\', '/'))
        if ([string]::IsNullOrWhiteSpace($name)) { $name = $Path }
        [void]$items.Add([ordered]@{ name = $name; path = $Path })
        $script:QuickFoldersRaw = [string](ConvertTo-Json -InputObject @($items) -Compress -Depth 4)
        Save-State
        Write-TopBarLog ("quick folder added: {0}" -f $Path)
        Update-TopBarUi
    } catch {
        Write-TopBarLog ("quick folder add failed: {0}" -f $_.Exception.Message)
    }
}

function Set-NextWallpaper {
    try {
        if ([string]::IsNullOrWhiteSpace($script:WallpaperFolder) -or -not (Test-Path -LiteralPath $script:WallpaperFolder)) {
            Write-TopBarLog 'wallpaper folder not found'
            return $false
        }
        $extensions = @('.jpg', '.jpeg', '.png', '.bmp', '.gif')
        $files = @(Get-ChildItem -LiteralPath $script:WallpaperFolder -File -ErrorAction Stop |
            Where-Object { $extensions -contains $_.Extension.ToLowerInvariant() } |
            Sort-Object Name)
        if ($files.Count -eq 0) {
            Write-TopBarLog 'wallpaper folder has no images'
            return $false
        }
        $index = $script:WallpaperIndex
        if ($index -lt 0 -or $index -ge $files.Count) { $index = 0 }
        if (-not [TopBarWindow]::SetWallpaper($files[$index].FullName)) {
            Write-TopBarLog ("wallpaper set failed: {0}" -f $files[$index].FullName)
            return $false
        }
        $script:WallpaperIndex = ($index + 1) % $files.Count
        Save-State
        Write-TopBarLog ("wallpaper changed: {0}" -f $files[$index].Name)
        return $true
    } catch {
        Write-TopBarLog ("wallpaper error: {0}" -f $_.Exception.Message)
        return $false
    }
}

function Set-PluginInactive {
    $changed = $false
    if ($script:PluginActive) { $script:PluginActive = $false; $changed = $true }
    if ($script:Enabled) { $script:Enabled = $false; $changed = $true }
    if ($script:LastPluginValues.Count -gt 0) { $script:LastPluginValues = @{}; $changed = $true }
    if ($changed) {
        Save-State
        Write-TopBarLog 'plugin inactive: menu bar disabled'
    }
}

function Test-PluginAuthorization {
    param($Record)
    if ($null -eq $Record) { return $false }
    if ($Record.enabled -ne $true) { return $false }
    if ([string]::IsNullOrWhiteSpace($script:PairingToken)) { return $false }
    if ($null -eq $Record.package -or $null -eq $Record.package.manifest) { return $false }
    if ([string]$Record.package.manifest.id -ne 'jerry.topbar') { return $false }
    $grant = $Record.source_grant
    if ($null -eq $grant) { return $false }
    $loopback = $grant.LoopbackActions
    if ($null -eq $loopback) { return $false }
    if ([string]$loopback.url -ine $script:StatusUrl) { return $false }
    if ($loopback.bearer -ne $true) { return $false }
    $hasEnable = $false
    $hasDisable = $false
    foreach ($source in @($loopback.sources)) {
        if ($null -eq $source) { continue }
        $key = [string]$source.key
        $path = [string]$source.path
        if ($key -eq 'enable' -and $path -eq '/enable') { $hasEnable = $true }
        if ($key -eq 'disable' -and $path -eq '/disable') { $hasDisable = $true }
    }
    return ($hasEnable -and $hasDisable)
}

function Sync-PluginSettings {
    if (-not (Test-Path -LiteralPath $script:PluginRecordPath)) {
        Set-PluginInactive
        return
    }
    try {
        $record = Get-Content -LiteralPath $script:PluginRecordPath -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
    } catch {
        Set-PluginInactive
        return
    }
    if ($null -eq $record) { Set-PluginInactive; return }
    if (-not (Test-PluginAuthorization $record)) {
        Set-PluginInactive
        return
    }
    $script:PluginActive = $true
    try {
        if ($null -eq $record.values) { return }
        $rawValues = @{}
        foreach ($property in $record.values.PSObject.Properties) {
            if ($null -eq $property.Value) { $rawValues[$property.Name] = '' }
            elseif ($property.Value -is [string]) { $rawValues[$property.Name] = $property.Value }
            else { $rawValues[$property.Name] = [string]$property.Value }
        }
        $managed = @(
            'show_menus', 'show_clock', 'show_date', 'show_battery', 'show_radio_status',
            'show_control_center', 'bar_style', 'bar_transparency', 'bar_frost',
            'avatar_shape'
        )
        $changed = $false
        $seenChanged = $false
        foreach ($key in $managed) {
            if (-not $rawValues.ContainsKey($key)) { continue }
            $raw = [string]$rawValues[$key]
            if ($script:LastPluginValues.ContainsKey($key) -and [string]$script:LastPluginValues[$key] -eq $raw) { continue }
            switch ($key) {
                'show_menus' {
                    $value = Convert-ToFlag $raw $script:ShowMenus
                    if ($script:ShowMenus -ne $value) { $script:ShowMenus = $value; $changed = $true }
                }
                'show_clock' {
                    $value = Convert-ToFlag $raw $script:ShowClock
                    if ($script:ShowClock -ne $value) { $script:ShowClock = $value; $changed = $true }
                }
                'show_date' {
                    $value = Convert-ToFlag $raw $script:ShowDate
                    if ($script:ShowDate -ne $value) { $script:ShowDate = $value; $changed = $true }
                }
                'show_battery' {
                    $value = Convert-ToFlag $raw $script:ShowBattery
                    if ($script:ShowBattery -ne $value) { $script:ShowBattery = $value; $changed = $true }
                }
                'show_radio_status' {
                    $value = Convert-ToFlag $raw $script:ShowRadioStatus
                    if ($script:ShowRadioStatus -ne $value) { $script:ShowRadioStatus = $value; $changed = $true }
                }
                'show_control_center' {
                    $value = Convert-ToFlag $raw $script:ShowControlCenter
                    if ($script:ShowControlCenter -ne $value) { $script:ShowControlCenter = $value; $changed = $true }
                }
                'bar_style' {
                    if (@('default', 'translucent', 'glass_dark', 'glass_light') -contains $raw -and $script:BarStyle -ne $raw) {
                        $script:BarStyle = $raw
                        $changed = $true
                    }
                }
                'bar_transparency' {
                    $value = Convert-ToPercent $raw
                    if ($null -ne $value -and $script:BarTransparency -ne $value) {
                        $script:BarTransparency = [int]$value
                        $changed = $true
                    }
                }
                'bar_frost' {
                    $value = Convert-ToPercent $raw
                    if ($null -ne $value -and $script:BarFrost -ne $value) {
                        $script:BarFrost = [int]$value
                        $changed = $true
                    }
                }
                'avatar_shape' {
                    if (@('circle', 'rounded') -contains $raw -and $script:AvatarShape -ne $raw) {
                        $script:AvatarShape = $raw
                        $changed = $true
                    }
                }
            }
            $script:LastPluginValues[$key] = $raw
            $seenChanged = $true
        }
        if ($changed -or $seenChanged) {
            Save-State
            if ($changed) {
                Write-TopBarLog ("settings synced from plugin: menus={0} clock={1} date={2} battery={3} radio={4} control={5} style={6} avatarShape={7}" -f
                    $script:ShowMenus, $script:ShowClock, $script:ShowDate, $script:ShowBattery, $script:ShowRadioStatus,
                    $script:ShowControlCenter, $script:BarStyle, $script:AvatarShape)
            }
        }
    } catch {
    }
}

function Get-TopBarGeometry {
    $island = [TopBarWindow]::FindIsland()
    if ($island -eq [IntPtr]::Zero) {
        return @{ Ok = $false; Error = 'island_not_found'; Island = [IntPtr]::Zero; Height = 0 }
    }
    $monitor = [TopBarWindow]::MonitorRectOf($island)
    if ($monitor.Right -le $monitor.Left -or $monitor.Bottom -le $monitor.Top) {
        return @{ Ok = $false; Error = 'monitor_not_found'; Island = $island; Height = 0 }
    }
    $dpi = [double][TopBarWindow]::DpiOf($island)
    $logical = if ($script:SettingsMinimal) { 4.5 } else { 30.0 }
    $height = [int][Math]::Ceiling($logical * ($dpi / 96.0) * ([double]$script:SettingsSize / 100.0))
    if ($height -lt 1) { $height = 1 }
    $max = [int](($monitor.Bottom - $monitor.Top) / 2)
    if ($height -gt $max) { $height = $max }
    return @{
        Ok = $true; Error = ''; Island = $island; Monitor = $monitor; Height = $height; Dpi = $dpi
    }
}

function Update-TopBarUi {
    if (-not $script:Enabled -or -not $script:PluginActive) {
        if ($script:UiShown) {
            try { [TopBarWindow]::Hide() } catch { }
            $script:UiShown = $false
        }
        $script:UiSignature = ''
        $script:BarError = ''
        return
    }
    $geometry = Get-TopBarGeometry
    if (-not $geometry.Ok) {
        if ($script:UiShown) {
            try { [TopBarWindow]::Hide() } catch { }
            $script:UiShown = $false
        }
        $script:UiSignature = ''
        $script:BarError = [string]$geometry.Error
        return
    }
    $monitor = $geometry.Monitor
    $folders = @(Get-QuickFolderEntries)
    $quickNames = [string[]]@($folders | ForEach-Object { [string]$_.Name })
    $quickPaths = [string[]]@($folders | ForEach-Object { [string]$_.Path })
    $signatureParts = @(
        $geometry.Island.ToInt64(), $monitor.Left, $monitor.Top, $monitor.Right, $monitor.Bottom,
        $geometry.Height, $script:BarStyle, $script:BarTransparency, $script:BarFrost,
        $script:ShowMenus, $script:ShowClock, $script:ShowDate,
        $script:ShowBattery, $script:ShowRadioStatus, $script:ShowControlCenter,
        $script:AvatarPath, $script:AvatarShape, $script:WallpaperFolder,
        ([string]::Join(';', $quickNames)), ([string]::Join(';', $quickPaths))
    )
    $signature = $signatureParts | ConvertTo-Json -Compress
    if ($script:UiShown -and $signature -eq $script:UiSignature) {
        $script:BarError = ''
        return
    }
    try {
        [TopBarWindow]::Apply($geometry.Island, [int]$monitor.Left, [int]$monitor.Top, [int]$monitor.Right, [int]$monitor.Bottom,
            [int]$geometry.Height, [string]$script:BarStyle, [bool]$script:ShowMenus, [bool]$script:ShowClock,
            [bool]$script:ShowDate, [bool]$script:ShowBattery, [bool]$script:ShowRadioStatus, [bool]$script:ShowControlCenter,
            [string]$script:AvatarPath, [string]$script:AvatarShape, [string[]]$quickNames, [string[]]$quickPaths,
            [string]$script:WallpaperFolder, [string]$script:HelpPath,
            [int]$script:BarTransparency, [int]$script:BarFrost)
        $uiError = [TopBarWindow]::LastErrorText()
        if ($uiError) {
            $script:BarError = 'bar_failed'
            $script:UiShown = $false
            if ($script:LastLoggedUiError -ne $uiError) {
                $script:LastLoggedUiError = $uiError
                Write-TopBarLog ("top bar UI failed: {0}" -f $uiError)
            }
        } else {
            $script:BarError = ''
            $script:UiShown = $true
            $script:UiSignature = $signature
            $script:LastLoggedUiError = ''
        }
    } catch {
        $script:BarError = 'bar_failed'
        $script:UiShown = $false
        if ($script:LastLoggedUiError -ne $_.Exception.Message) {
            $script:LastLoggedUiError = $_.Exception.Message
            Write-TopBarLog ("top bar UI failed: {0}" -f $_.Exception.Message)
        }
    }
}

function Get-StatusPayload {
    $geometry = Get-TopBarGeometry
    $error = ''
    if ($script:Enabled) {
        if (-not $geometry.Ok) { $error = [string]$geometry.Error }
        elseif ($script:BarError) { $error = [string]$script:BarError }
    }
    $visible = [bool]($script:Enabled -and $script:PluginActive -and $geometry.Ok -and $script:UiShown -and -not $script:BarError)
    return [ordered]@{
        ok = $true
        version = 4
        enabled = [bool]$script:Enabled
        visible = $visible
        height = if ($geometry.Ok) { [int]$geometry.Height } else { 0 }
        islandFound = [bool]$geometry.Ok
        error = $error
        show_menus = [bool]$script:ShowMenus
        show_clock = [bool]$script:ShowClock
        show_date = [bool]$script:ShowDate
        show_battery = [bool]$script:ShowBattery
        show_radio_status = [bool]$script:ShowRadioStatus
        show_control_center = [bool]$script:ShowControlCenter
        bar_style = [string]$script:BarStyle
        bar_transparency = [int]$script:BarTransparency
        bar_frost = [int]$script:BarFrost
        avatar_shape = [string]$script:AvatarShape
    }
}

function Get-Request {
    param($Stream)
    $buffer = New-Object byte[] 8192
    $collector = New-Object System.IO.MemoryStream
    $headerEnd = -1
    $all = $null
    $deadline = (Get-Date).AddMilliseconds(1500)
    while ($true) {
        $Stream.ReadTimeout = 500
        try { $count = $Stream.Read($buffer, 0, $buffer.Length) } catch { return $null }
        if ($count -le 0) { break }
        $collector.Write($buffer, 0, $count)
        $all = $collector.ToArray()
        $text = [Text.Encoding]::ASCII.GetString($all)
        $index = $text.IndexOf("`r`n`r`n")
        if ($index -ge 0) { $headerEnd = $index; break }
        if ($all.Length -gt 16384 -or (Get-Date) -gt $deadline) { break }
    }
    if ($headerEnd -lt 0 -or $all -eq $null) { return $null }
    $headerText = [Text.Encoding]::ASCII.GetString($all, 0, $headerEnd)
    $lines = $headerText -split "`r`n"
    $parts = $lines[0] -split ' '
    if ($parts.Length -lt 2) { return $null }
    $method = $parts[0].ToUpperInvariant()
    $path = ($parts[1] -split '\?')[0]
    $headers = @{}
    for ($i = 1; $i -lt $lines.Length; $i++) {
        $line = $lines[$i]
        $separator = $line.IndexOf(':')
        if ($separator -gt 0) {
            $headers[$line.Substring(0, $separator).Trim().ToLowerInvariant()] = $line.Substring($separator + 1).Trim()
        }
    }
    $contentLength = 0
    if ($headers.ContainsKey('content-length')) {
        [void][int]::TryParse([string]$headers['content-length'], [ref]$contentLength)
    }
    if ($contentLength -lt 0) { $contentLength = 0 }
    if ($contentLength -gt 65536) { return $null }
    $bodyStart = $headerEnd + 4
    $available = $all.Length - $bodyStart
    $bodyStream = New-Object System.IO.MemoryStream
    if ($available -gt 0) {
        $take = [Math]::Min($available, $contentLength)
        $bodyStream.Write($all, $bodyStart, $take)
    }
    $remaining = $contentLength - $bodyStream.Length
    while ($remaining -gt 0) {
        try { $count = $Stream.Read($buffer, 0, $buffer.Length) } catch { break }
        if ($count -le 0) { break }
        $take = [Math]::Min($count, $remaining)
        $bodyStream.Write($buffer, 0, $take)
        $remaining -= $take
    }
    $body = ''
    if ($bodyStream.Length -gt 0) {
        $body = [Text.Encoding]::UTF8.GetString($bodyStream.ToArray())
    }
    return @{ Method = $method; Path = $path; Headers = $headers; Body = $body }
}

function Send-JsonResponse {
    param(
        $Stream,
        [int]$Code,
        [string]$Reason,
        $Payload
    )
    $json = $Payload | ConvertTo-Json -Compress -Depth 6
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    $head = "HTTP/1.1 $Code $Reason`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bytes.Length)`r`nConnection: close`r`nCache-Control: no-store`r`n`r`n"
    $headBytes = [Text.Encoding]::ASCII.GetBytes($head)
    $Stream.Write($headBytes, 0, $headBytes.Length)
    $Stream.Write($bytes, 0, $bytes.Length)
    $Stream.Flush()
}

function Read-BodyObject {
    param($Request)
    if ($null -eq $Request -or [string]::IsNullOrWhiteSpace([string]$Request.Body)) { return @{} }
    $parsed = $Request.Body | ConvertFrom-Json -ErrorAction Stop
    $body = @{}
    if ($null -ne $parsed) {
        foreach ($property in $parsed.PSObject.Properties) { $body[$property.Name] = $property.Value }
    }
    return $body
}

function Handle-Request {
    param($Client)
    $stream = $null
    try {
        $stream = $Client.GetStream()
        $request = Get-Request -Stream $stream
        if ($null -eq $request) { return }
        $method = [string]$request.Method
        $path = [string]$request.Path
        $remote = $Client.Client.RemoteEndPoint
        if ($null -ne $remote -and $null -ne $remote.Address -and -not [System.Net.IPAddress]::IsLoopback($remote.Address)) {
            Send-JsonResponse -Stream $stream -Code 403 -Reason 'Forbidden' -Payload ([ordered]@{ ok = $false; error = 'forbidden' })
            return
        }
        $hostHeader = ''
        if ($request.Headers.ContainsKey('host')) { $hostHeader = [string]$request.Headers['host'] }
        if ($script:AllowedHosts -notcontains $hostHeader.ToLowerInvariant()) {
            Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_host' })
            return
        }
        $authorization = ''
        if ($request.Headers.ContainsKey('authorization')) { $authorization = [string]$request.Headers['authorization'] }
        $expectedAuthorization = 'Bearer ' + $script:PairingToken
        if ([string]::IsNullOrWhiteSpace($script:PairingToken) -or -not [string]::Equals($authorization, $expectedAuthorization, [System.StringComparison]::Ordinal)) {
            Write-TopBarLog ("unauthorized request: {0} {1}" -f $method, $path)
            Send-JsonResponse -Stream $stream -Code 401 -Reason 'Unauthorized' -Payload ([ordered]@{ ok = $false; error = 'unauthorized' })
            return
        }

        if ($path -eq '/status') {
            if ($method -ne 'GET') {
                Send-JsonResponse -Stream $stream -Code 405 -Reason 'Method Not Allowed' -Payload ([ordered]@{ ok = $false; error = 'get_required' })
                return
            }
            Update-TopBarUi
            Send-JsonResponse -Stream $stream -Code 200 -Reason 'OK' -Payload (Get-StatusPayload)
            return
        }

        if ($path -eq '/enable' -or $path -eq '/disable' -or $path -eq '/quit') {
            if ($method -ne 'POST') {
                Send-JsonResponse -Stream $stream -Code 405 -Reason 'Method Not Allowed' -Payload ([ordered]@{ ok = $false; error = 'post_required' })
                return
            }
            $contentType = ''
            if ($request.Headers.ContainsKey('content-type')) { $contentType = [string]$request.Headers['content-type'] }
            if ($contentType -notmatch '^application/json') {
                Send-JsonResponse -Stream $stream -Code 415 -Reason 'Unsupported Media Type' -Payload ([ordered]@{ ok = $false; error = 'json_required' })
                return
            }
            $body = $null
            try { $body = Read-BodyObject -Request $request }
            catch {
                Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_json' })
                return
            }

            if ($path -eq '/quit') {
                $script:Enabled = $false
                Save-State
                Update-TopBarUi
                $script:Quit = $true
                Write-TopBarLog 'quit requested'
                Send-JsonResponse -Stream $stream -Code 200 -Reason 'OK' -Payload ([ordered]@{ ok = $true; enabled = $false; quitting = $true })
                return
            }

            if ($path -eq '/enable') {
                Sync-PluginSettings
                if (-not $script:PluginActive) {
                    Send-JsonResponse -Stream $stream -Code 403 -Reason 'Forbidden' -Payload ([ordered]@{ ok = $false; error = 'not_authorized' })
                    return
                }
                foreach ($forbiddenKey in @('avatar_path', 'wallpaper_folder', 'quick_folders')) {
                    if ($body.ContainsKey($forbiddenKey)) {
                        Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_feature' })
                        return
                    }
                }
                $flags = @{}
                foreach ($key in @('show_menus', 'show_clock', 'show_date', 'show_battery', 'show_radio_status', 'show_control_center')) {
                    if ($body.ContainsKey($key)) {
                        $flag = Convert-ToStrictFlag $body[$key]
                        if ($null -eq $flag) {
                            Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_feature' })
                            return
                        }
                        $flags[$key] = [bool]$flag
                    }
                }
                $layout = @{}
                if ($body.ContainsKey('bar_style')) {
                    $style = [string]$body['bar_style']
                    if (@('default', 'translucent', 'glass_dark', 'glass_light') -notcontains $style) {
                        Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_feature' })
                        return
                    }
                    $layout['bar_style'] = $style
                }
                if ($body.ContainsKey('avatar_shape')) {
                    $shape = [string]$body['avatar_shape']
                    if (@('circle', 'rounded') -notcontains $shape) {
                        Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_feature' })
                        return
                    }
                    $layout['avatar_shape'] = $shape
                }
                foreach ($key in @('bar_transparency', 'bar_frost')) {
                    if ($body.ContainsKey($key)) {
                        $percent = Convert-ToPercent $body[$key]
                        if ($null -eq $percent) {
                            Send-JsonResponse -Stream $stream -Code 400 -Reason 'Bad Request' -Payload ([ordered]@{ ok = $false; error = 'invalid_feature' })
                            return
                        }
                        $layout[$key] = [int]$percent
                    }
                }
                foreach ($key in $flags.Keys) {
                    switch ($key) {
                        'show_menus' { $script:ShowMenus = [bool]$flags[$key] }
                        'show_clock' { $script:ShowClock = [bool]$flags[$key] }
                        'show_date' { $script:ShowDate = [bool]$flags[$key] }
                        'show_battery' { $script:ShowBattery = [bool]$flags[$key] }
                        'show_radio_status' { $script:ShowRadioStatus = [bool]$flags[$key] }
                        'show_control_center' { $script:ShowControlCenter = [bool]$flags[$key] }
                    }
                }
                if ($layout.ContainsKey('bar_style') -and $script:BarStyle -ne $layout['bar_style']) { $script:BarStyle = [string]$layout['bar_style'] }
                if ($layout.ContainsKey('bar_transparency')) { $script:BarTransparency = [int]$layout['bar_transparency'] }
                if ($layout.ContainsKey('bar_frost')) { $script:BarFrost = [int]$layout['bar_frost'] }
                if ($layout.ContainsKey('avatar_shape') -and $script:AvatarShape -ne $layout['avatar_shape']) { $script:AvatarShape = [string]$layout['avatar_shape'] }
                $script:Enabled = $true
                Save-State
                Write-TopBarLog ("enabled: height={0} style={1} menus={2} clock={3} date={4} battery={5} radio={6} control={7}" -f
                    (Get-TopBarGeometry).Height, $script:BarStyle, $script:ShowMenus, $script:ShowClock, $script:ShowDate,
                    $script:ShowBattery, $script:ShowRadioStatus, $script:ShowControlCenter)
                Update-TopBarUi
                Send-JsonResponse -Stream $stream -Code 200 -Reason 'OK' -Payload (Get-StatusPayload)
                return
            }

            if ($path -eq '/disable') {
                $script:Enabled = $false
                Save-State
                Write-TopBarLog 'disabled'
                Update-TopBarUi
                Send-JsonResponse -Stream $stream -Code 200 -Reason 'OK' -Payload (Get-StatusPayload)
                return
            }
        }

        Send-JsonResponse -Stream $stream -Code 404 -Reason 'Not Found' -Payload ([ordered]@{ ok = $false; error = 'not_found' })
    } catch {
        try { Write-TopBarLog ("request error: {0}" -f $_.Exception.Message) } catch { }
        try {
            if ($null -ne $stream) {
                Send-JsonResponse -Stream $stream -Code 500 -Reason 'Internal Server Error' -Payload ([ordered]@{ ok = $false; error = 'internal_error' })
            }
        } catch { }
    } finally {
        try { $Client.Close() } catch { }
    }
}

try {
    Read-DaozaiSettings
    Read-SavedState
    if ([string]::IsNullOrWhiteSpace($script:PairingToken)) {
        $script:PairingToken = New-PairingToken
        Save-State
    }
    [TopBarWindow]::Start()
    Sync-PluginSettings
    $script:HousekeepingAt = (Get-Date).AddMilliseconds(250)
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    $script:Listener = $listener
    Write-TopBarLog ("Daozai Top Bar starting on http://127.0.0.1:$Port/status (enabled={0})" -f $script:Enabled)
    $script:RadioSyncAt = Get-Date
    Update-RadioStates
    if ($script:Enabled) { Update-TopBarUi }

    while (-not $script:Quit) {
        while ($listener.Pending()) {
            $client = $listener.AcceptTcpClient()
            Handle-Request -Client $client
            if ($script:Quit) { break }
        }
        if ($script:Quit) { break }

        if ([TopBarWindow]::ConsumeHideRequest()) {
            $script:Enabled = $false
            Save-State
            Write-TopBarLog 'hidden from top bar menu'
            Update-TopBarUi
        }
        $requestedStyle = [TopBarWindow]::ConsumeBarStyleSelection()
        if ($requestedStyle -and @('default', 'translucent', 'glass_dark', 'glass_light') -contains $requestedStyle) {
            if ($script:BarStyle -ne $requestedStyle) {
                $script:BarStyle = $requestedStyle
                Save-State
                Write-TopBarLog ("menu style: {0}" -f $requestedStyle)
                Update-TopBarUi
            }
        }
        $requestedShape = [TopBarWindow]::ConsumeAvatarShapeSelection()
        if ($requestedShape -and @('circle', 'rounded') -contains $requestedShape) {
            if ($script:AvatarShape -ne $requestedShape) {
                $script:AvatarShape = $requestedShape
                Save-State
                Write-TopBarLog ("menu avatar shape: {0}" -f $requestedShape)
                Update-TopBarUi
            }
        }
        $pickedAvatar = [TopBarWindow]::ConsumePickedAvatar()
        if ($null -ne $pickedAvatar) {
            $newAvatar = if ([string]::IsNullOrWhiteSpace([string]$pickedAvatar) -or [string]$pickedAvatar -eq '默认') { '' } else { [string]$pickedAvatar }
            if ($script:AvatarPath -ne $newAvatar) {
                $script:AvatarPath = $newAvatar
                Save-State
                Write-TopBarLog ("menu avatar path: {0}" -f $script:AvatarPath)
                Update-TopBarUi
            }
        }
        if ([TopBarWindow]::ConsumeWallpaperNextRequest()) {
            [void](Set-NextWallpaper)
        }
        $pickedWallpaperFolder = [TopBarWindow]::ConsumeWallpaperFolderSelection()
        if ($pickedWallpaperFolder) {
            $script:WallpaperFolder = [string]$pickedWallpaperFolder
            $script:WallpaperIndex = 0
            Save-State
            Write-TopBarLog ("wallpaper folder selected: {0}" -f $script:WallpaperFolder)
            Update-TopBarUi
        }
        $pickedQuickFolder = [TopBarWindow]::ConsumeQuickFolderSelection()
        if ($pickedQuickFolder) { Add-QuickFolder ([string]$pickedQuickFolder) }
        if ([TopBarWindow]::ConsumeQuickFoldersClear()) {
            $script:QuickFoldersRaw = '[]'
            Save-State
            Write-TopBarLog 'quick folders cleared'
            Update-TopBarUi
        }
        $radioToggle = [TopBarWindow]::ConsumeRadioToggle()
        if ($radioToggle) {
            Toggle-Radio $radioToggle
        }

        $now = Get-Date
        if ($now -ge $script:HousekeepingAt) {
            $script:HousekeepingAt = $now.AddMilliseconds(250)
            if (($now - $script:SettingsReadAt).TotalSeconds -ge 1) { Read-DaozaiSettings }
            if (($now - $script:PluginSyncAt).TotalSeconds -ge 2) {
                $script:PluginSyncAt = $now
                Sync-PluginSettings
            }
            if (($now - $script:RadioSyncAt).TotalSeconds -ge 5) {
                $script:RadioSyncAt = $now
                Update-RadioStates
            }
            Update-TopBarUi
        }
        Start-Sleep -Milliseconds 20
    }
} catch {
    Write-TopBarLog ("fatal: {0}" -f $_.Exception.Message)
} finally {
    $script:Quit = $true
    if ($null -ne $script:Listener) { try { $script:Listener.Stop() } catch { } }
    try {
        if ([TopBarWindow]::FindIsland() -ne [IntPtr]::Zero) { }
    } catch { }
    try { [TopBarWindow]::Hide() } catch { }
    try { [TopBarWindow]::Stop() } catch { }
    Write-TopBarLog 'stopped'
}
