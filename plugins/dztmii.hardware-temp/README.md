# 机箱体温计

## 用途
在状态详情页查看 CPU 与显卡温度、趋势与超温提醒。
也能把实时温度挂在灵动岛常驻位随时瞟一眼，支持自定义告警温度、累计峰值清零和「静音 60 分」免打扰按钮；岛收起时常驻位显示 `CPU` / `GPU` 标识和按温度高低变色的温度数字（低温冰蓝、舒适翠绿、偏热黄橙、高温红）。

> **参考值与缺失说明**：插件展示的温度均为传感器参考读数，可能因硬件型号与传感器标定存在误差。详情页显示「未知」或「--」表示**没有读到有效的核心温度**（如显卡仅有热点或显存温度传感器、或硬件暂不受支持），**不代表该硬件温度正常**；样本超过 120 秒未更新会标记为「已过期」，过期数据不更新峰值、趋势，也不触发超温告警；时间戳早于上次记录的新样本会显示「读数待更新」，不会把更早的旧读数当作当前温度。

## 启用
安装后在「设置 → 插件 → 已安装」启用，点插件下方的「授权数据源」确认预填的本机回环地址 `http://127.0.0.1:18123/status` 即可，无需手动输入。

启用前需要先在本机运行温度桥接程序（负责以管理员权限读取硬件传感器并提供本地接口），按下方「桥接服务部署与启停」操作即可完成准备和启动。停用或卸载后岛仔会撤下常驻内容与详情页并停止请求接口；读取本身只走本机回环地址，不依赖外网连接。

## 来源与范围
- **权限与读取字段**：仅申请 `source.read: "loopback"`，不访问外网、不声明 `network`。向已授权的 `http://127.0.0.1:18123/status` 发送 HTTP GET，读取字段：`ok`（桥接就绪标志）、`cpu_temp`（CPU 温度 °C）、`gpu_temp`（显卡核心温度 °C，缺失为 `null`）、`cpu_load` / `gpu_load`（CPU / 显卡占用率 %，0–100）、`gpu_name`（所选显卡名称）、`gpu_temp_sensor`（显卡核心温度来源传感器名，如 `GPU Core`）、`ts`（桥接采样 Unix 时间戳）。
- **传感器与多显卡对应**：桥接基于开源库 LibreHardwareMonitor v0.9.6（MIT 许可）驱动硬件传感器。CPU 兼容 Intel / AMD（排除 Distance to TjMax 干扰项，优先 CPU Package / Tctl·Tdie / Core Max）。显卡兼容 NVIDIA / AMD / Intel（含 Arc 独显）：**严格按同一 GPU 硬件对象配对名称、核心温度与核心负载**；核心温度只接受核心传感器（`GPU Core`、AMD 核心边缘二极管 `GPU Edge` 等），**明确排除热点（Hot Spot / Junction）与显存（Memory）温度**，不会用热点或显存温度冒充核心温度；多显卡均读到核心温度时取核心温度最高的一张卡，其名称、核心温度、核心负载均来自这同一张卡，未读到核心温度时 `gpu_temp` 返回 `null`。
- **数据有效性校验**：桥接每 2 秒轮询一次；轮询异常时桥接返回 `{"ok":false,"reason":"poll_error"}` 而**不保留旧温度 JSON**。插件端校验 `ts` 新鲜度（有效期 120 秒，拒绝明显未来漂移或无法解析的时间戳）、温度合理范围（0–120°C）与负载范围（0–100%）。无有效新样本时**不续 `expires_at` 有效期、不写峰值/趋势、不发超温告警**，并在详情页明确区分「温度舒适/正常」「部分温度未知」「温度读数未知」「温度数据已过期」与「高温告警」。
- **乱序样本与恢复**：若收到的样本 `ts` 早于上次已记录的新样本、且上次记录仍在 120 秒有效期内（例如桥接刚重启或系统时钟被往回校正），该样本**不会作为当前读数展示**（详情页显示「读数待更新」、常驻位显示 `--`），也不写入峰值、趋势或触发告警，`storage.last_ts` 保持为较新的样本；待收到时间戳更新的样本，或上次记录超过 120 秒过期后，自动以新样本重建基准并恢复正常显示。
- **趋势采样时间**：完全未知（CPU 与 GPU 均无有效读数）的样本不会推进 `last_sample_at` 采样间隔；只有真正把有效读数写入趋势点时才会推进采样时间，避免未知样本挡住随后首个有效样本入库。默认每 10 秒刷新，仅监听本机 `127.0.0.1:18123`。

### 桥接服务部署与启停

#### 1. 一键准备（管理员 PowerShell 中运行）

**安全部署位置**：桥接程序部署在管理员保护目录 `%ProgramData%\HardwareTempBridge`（即 `C:\ProgramData\HardwareTempBridge`），**不放在桌面等普通用户可写目录**，避免低权限进程替换 EXE/DLL 后被管理员权限加载导致提权风险。脚本会先用全新 DACL 锁定该目录本身：关闭继承、移除原有全部授权（不残留任何其他显式写入权限），只保留 Administrators / SYSTEM 完全控制与普通 Users 只读执行，属主设为 Administrators，并对每个写入的托管文件与子目录逐个复核 ACL。

1. 把下方第 4 节「C# 源码」整段保存为文件 `TempBridge.cs`（保存到当前用户桌面，例如 `%USERPROFILE%\Desktop\TempBridge.cs`）。
2. **右键开始菜单选择「终端(管理员)」或「Windows PowerShell(管理员)」**，运行下面这段脚本（纯 ASCII 文本，无 BOM 依赖，在 Windows PowerShell 5.1 与 PowerShell 7 中行为一致）。脚本按顺序执行：检查管理员身份 → 检查部署目录及其上级路径是否存在重解析点（符号链接 / 联接点）、桌面是否存在 `TempBridge.cs` → 在 `%ProgramData%` 下新建**独立且 ACL 锁定的暂存目录**，在其中下载官方 LibreHardwareMonitor v0.9.6、复制源码并编译 `TempBridge.exe`，并对暂存目录内全部文件与子目录逐个重置并复核 ACL → 全部通过后，先检查部署目录内待替换的托管目标（含子项）以及运行时日志 `bridge.log` 的安全性（日志路径若已是目录或重解析点会直接拒绝），再锁定部署目录 DACL，**只替换本插件托管的文件（LibreHardwareMonitor 包内文件与 `TempBridge.exe` / `TempBridge.cs`），不清空目录、不删除或改动目录中的无关文件** → 最后把运行时日志 `bridge.log` 重建为锁定 ACL 的全新普通文件（仅 Administrators/SYSTEM 可写、Users 只读，消除旧文件宽松权限或多余硬链接的风险）并自动清理暂存目录。**如果缺少源码、下载失败、编译失败、目标重解析点或 ACL 等暂存/预检不通过，脚本会在触碰原有安装前停止并清理暂存目录，此时原安装完整保留；正式替换阶段仅按清单逐文件覆盖托管文件。脚本全程不会启动桥接。**

```powershell
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# NOTE: this script is intentionally ASCII-only so it behaves the same in Windows PowerShell 5.1
# (which treats BOM-less files as ANSI) and PowerShell 7 regardless of how the file was saved.

# 0) Must run as administrator
$wi = [Security.Principal.WindowsIdentity]::GetCurrent()
$wp = New-Object Security.Principal.WindowsPrincipal($wi)
if (-not $wp.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw "Please run this script from an elevated PowerShell (Run as administrator)."
}

$dir = Join-Path $env:ProgramData 'HardwareTempBridge'
$adminSid = 'S-1-5-32-544'    # BUILTIN\Administrators: one of the only two writers
$systemSid = 'S-1-5-18'       # NT AUTHORITY\SYSTEM: the other writer
$usersSid = 'S-1-5-32-545'    # BUILTIN\Users: read and execute only

# Resolve the owner of an object to its SID
function Get-OwnerSid([string]$Path) {
    $a = Get-Acl -LiteralPath $Path
    return (New-Object System.Security.Principal.NTAccount($a.Owner)).Translate([System.Security.Principal.SecurityIdentifier]).Value
}

# Strict ACL check: owner must be Administrators or SYSTEM; the ONLY allowed entries are
# Administrators/SYSTEM FullControl and Users ReadAndExecute; no other principals, no deny entries,
# no broader rights; directories must have inheritance disabled and explicit CI|OI, no propagation flags.
function Test-SafeAcl {
    param([string]$Path, [switch]$IsDir)

    $acl = Get-Acl -LiteralPath $Path
    if ($IsDir -and (-not $acl.AreAccessRulesProtected)) { return $false }
    if (@($adminSid, $systemSid) -notcontains (Get-OwnerSid $Path)) { return $false }

    $allow = [System.Security.AccessControl.AccessControlType]::Allow
    # Ignore the Synchronize bit (.NET appends it automatically when creating an ACE; it grants nothing extra)
    $syncBit = [int][System.Security.AccessControl.FileSystemRights]::Synchronize
    $fullBits = ([int][System.Security.AccessControl.FileSystemRights]::FullControl) -band (-bnot $syncBit)
    $rxBits = ([int][System.Security.AccessControl.FileSystemRights]::ReadAndExecute) -band (-bnot $syncBit)
    $wantInh = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
    $noProp = [System.Security.AccessControl.PropagationFlags]::None

    $sawAdmin = $false
    foreach ($r in $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) {
        if ($r.AccessControlType -ne $allow) { return $false }
        $sid = $r.IdentityReference.Value
        $bits = ([int]$r.FileSystemRights) -band (-bnot $syncBit)
        if ($sid -eq $adminSid -or $sid -eq $systemSid) {
            if ($bits -ne $fullBits) { return $false }
            if (-not $r.IsInherited) { $sawAdmin = $true }
        } elseif ($sid -eq $usersSid) {
            if ($bits -ne $rxBits) { return $false }
        } else {
            return $false
        }
        if ($IsDir -and (-not $r.IsInherited)) {
            if ($r.InheritanceFlags -ne $wantInh -or $r.PropagationFlags -ne $noProp) { return $false }
        }
    }
    return $sawAdmin
}

# Overwrite the DACL with a brand new one: no inheritance from the parent, all old explicit grants
# dropped, only the three principals above; owner set to Administrators.
function Set-LockedAcl {
    param([string]$Path, [switch]$IsDir)

    $admins = New-Object System.Security.Principal.SecurityIdentifier($adminSid)
    $system = New-Object System.Security.Principal.SecurityIdentifier($systemSid)
    $users = New-Object System.Security.Principal.SecurityIdentifier($usersSid)
    $allow = [System.Security.AccessControl.AccessControlType]::Allow

    if ($IsDir) {
        $acl = New-Object System.Security.AccessControl.DirectorySecurity
        $inh = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
        $prop = [System.Security.AccessControl.PropagationFlags]::None
        $acl.SetOwner($admins)
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($admins, [System.Security.AccessControl.FileSystemRights]::FullControl, $inh, $prop, $allow)))
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($system, [System.Security.AccessControl.FileSystemRights]::FullControl, $inh, $prop, $allow)))
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, [System.Security.AccessControl.FileSystemRights]::ReadAndExecute, $inh, $prop, $allow)))
    } else {
        $acl = New-Object System.Security.AccessControl.FileSecurity
        $acl.SetOwner($admins)
        $acl.SetAccessRuleProtection($true, $false)
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($admins, [System.Security.AccessControl.FileSystemRights]::FullControl, $allow)))
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($system, [System.Security.AccessControl.FileSystemRights]::FullControl, $allow)))
        $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($users, [System.Security.AccessControl.FileSystemRights]::ReadAndExecute, $allow)))
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
}

# Walk a path and every existing ancestor; throw on any reparse point (symlink / junction).
function Assert-NoReparseChain([string]$Path) {
    $probe = $Path
    while ($probe) {
        if (Test-Path -LiteralPath $probe) {
            $attr = [System.IO.File]::GetAttributes($probe)
            if (($attr -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "Path $probe is a reparse point (symlink / junction); refusing to replace or write there. Nothing was changed by this run. Remove it and retry."
            }
        }
        $parent = Split-Path -Parent $probe
        if (-not $parent -or $parent -eq $probe) { break }
        $probe = $parent
    }
}

# Check an item and all its descendants for reparse points (before replacing managed items).
function Assert-NoReparseTree([string]$Root) {
    if (-not (Test-Path -LiteralPath $Root)) { return }
    $items = @((Get-Item -LiteralPath $Root -Force)) + @(Get-ChildItem -LiteralPath $Root -Recurse -Force -ErrorAction Stop)
    foreach ($it in $items) {
        if (($it.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Reparse point found at $($it.FullName); refusing to touch it. Existing installation was left unchanged."
        }
    }
}

# 1) Pre-flight checks on the destination path and input source BEFORE touching any existing file
Assert-NoReparseChain $dir
if (Test-Path -LiteralPath $dir) {
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) { throw "$dir exists but is not a directory; stopping without changing anything." }
}
$srcCs = Join-Path ([Environment]::GetFolderPath('Desktop')) 'TempBridge.cs'
if (-not (Test-Path -LiteralPath $srcCs -PathType Leaf)) {
    throw "TempBridge.cs not found on the current user's Desktop ($srcCs). Save the C# source from README section 4 as Desktop\TempBridge.cs and rerun. Existing installation (if any) was left completely unchanged."
}

# 2) Build in a brand new, ACL-protected, independent staging directory on the same volume.
#    No existing file in $dir is deleted or overwritten until staging is fully verified.
$stageDir = Join-Path $env:ProgramData ('HardwareTempBridge.stage.' + [Guid]::NewGuid().ToString('N'))
[void][System.IO.Directory]::CreateDirectory($stageDir)
Set-LockedAcl -Path $stageDir -IsDir
if (-not (Test-SafeAcl -Path $stageDir -IsDir)) {
    throw "Final ACL of $stageDir is not 'Administrators/SYSTEM writable, Users read+execute only' for staging directory. Stopped before touching the existing installation."
}

$replacedFileCount = 0
try {
    $zip = Join-Path $stageDir 'lhm.zip'
    Invoke-WebRequest -Uri "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/v0.9.6/LibreHardwareMonitor.zip" -OutFile $zip -ErrorAction Stop
    if (-not (Test-Path -LiteralPath $zip -PathType Leaf) -or (Get-Item -LiteralPath $zip).Length -eq 0) {
        throw "Download of LibreHardwareMonitor.zip did not produce a non-empty file. Existing installation was left completely unchanged."
    }
    Expand-Archive -Path $zip -DestinationPath $stageDir -Force -ErrorAction Stop
    Remove-Item -LiteralPath $zip -Force
    if (-not (Test-Path -LiteralPath (Join-Path $stageDir 'LibreHardwareMonitorLib.dll') -PathType Leaf)) {
        throw "LibreHardwareMonitorLib.dll is missing after extracting the archive. Existing installation was left completely unchanged."
    }

    $stageCs = Join-Path $stageDir 'TempBridge.cs'
    Copy-Item -LiteralPath $srcCs -Destination $stageCs -Force
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $stageExe = Join-Path $stageDir 'TempBridge.exe'
    & $csc /nologo /target:winexe "/out:$stageExe" "/r:$stageDir\LibreHardwareMonitorLib.dll" "$stageCs"
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $stageExe -PathType Leaf)) {
        throw "Compilation failed in staging directory. Existing installation was left completely unchanged."
    }

    # Verify ACL of every staged file and subdirectory BEFORE touching the live install
    Set-LockedAcl -Path $stageDir -IsDir
    $stagedAll = @(Get-ChildItem -LiteralPath $stageDir -Recurse -Force)
    foreach ($it in $stagedAll) {
        if (($it.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Reparse point appeared in staging at $($it.FullName). Stopped without changing the existing installation."
        }
        Set-LockedAcl -Path $it.FullName -IsDir:$it.PSIsContainer
        if (-not (Test-SafeAcl -Path $it.FullName -IsDir:$it.PSIsContainer)) {
            throw "Final ACL of $($it.FullName) in staging is not 'Administrators/SYSTEM writable, Users read+execute only'. Stopped without changing the existing installation."
        }
    }

    # 3) Final pre-replacement safety checks on destination (still before any replacement)
    Assert-NoReparseChain $dir
    foreach ($top in @(Get-ChildItem -LiteralPath $stageDir -Force)) {
        $destTop = Join-Path $dir $top.Name
        if (Test-Path -LiteralPath $destTop) {
            Assert-NoReparseTree $destTop
            $destIsDir = Test-Path -LiteralPath $destTop -PathType Container
            if ($destIsDir -ne $top.PSIsContainer) {
                throw "Existing item $destTop has an unexpected type (expected container=$($top.PSIsContainer)). Refusing to replace; existing installation was left unchanged."
            }
        }
    }

    # Runtime log target pre-check (bridge appends to bridge.log at startup):
    # reject a directory (non-regular file) or any reparse point BEFORE touching the live install.
    $logDest = Join-Path $dir 'bridge.log'
    $logItem = Get-Item -LiteralPath $logDest -Force -ErrorAction SilentlyContinue
    if ($null -ne $logItem) {
        if ($logItem.PSIsContainer) {
            throw "Log path $logDest is a directory (non-regular file); refusing to deploy. Existing installation was left unchanged."
        }
        if (($logItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Log path $logDest is a reparse point (symlink / junction); refusing to deploy. Existing installation was left unchanged."
        }
    }

    # 4) Apply: lock the install directory DACL (never wipe its contents), then copy ONLY managed files
    #    (everything present in verified staging = LHM package files + TempBridge.exe + TempBridge.cs).
    #    Unrelated files placed in $dir by the user are never deleted or modified.
    if (-not (Test-Path -LiteralPath $dir)) { [void][System.IO.Directory]::CreateDirectory($dir) }
    Set-LockedAcl -Path $dir -IsDir
    if (-not (Test-SafeAcl -Path $dir -IsDir)) {
        throw "Final ACL of $dir is not 'Administrators/SYSTEM writable, Users read+execute only'. Deployment stopped."
    }

    $stagedDirs = @($stagedAll | Where-Object { $_.PSIsContainer } | Sort-Object { $_.FullName.Length })
    foreach ($d in $stagedDirs) {
        $rel = $d.FullName.Substring($stageDir.Length + 1)
        $destD = Join-Path $dir $rel
        if (-not (Test-Path -LiteralPath $destD)) { [void][System.IO.Directory]::CreateDirectory($destD) }
        Set-LockedAcl -Path $destD -IsDir
        if (-not (Test-SafeAcl -Path $destD -IsDir)) {
            throw "Final ACL of $destD is not 'Administrators/SYSTEM writable, Users read+execute only'."
        }
    }

    $stagedFiles = @($stagedAll | Where-Object { -not $_.PSIsContainer })
    foreach ($f in $stagedFiles) {
        $rel = $f.FullName.Substring($stageDir.Length + 1)
        $destF = Join-Path $dir $rel
        [System.IO.File]::Copy($f.FullName, $destF, $true)
        Set-LockedAcl -Path $destF -IsDir:$false
        if (-not (Test-SafeAcl -Path $destF -IsDir:$false)) {
            throw "Final ACL of $destF is not 'Administrators/SYSTEM writable, Users read+execute only'. Do not run the bridge."
        }
        $replacedFileCount++
    }

    # Runtime log file: remove the old directory entry (verified above as non-reparse regular file; File.Delete
    # removes only the link itself, never a hardlink's other targets) and create a fresh log file protected by
    # the locked DACL, so an old loose ACL or extra link cannot redirect admin log writes.
    if (Test-Path -LiteralPath $logDest) {
        [System.IO.File]::Delete($logDest)
    }
    [System.IO.File]::WriteAllBytes($logDest, (New-Object byte[] 0))
    Set-LockedAcl -Path $logDest -IsDir:$false
    if (-not (Test-SafeAcl -Path $logDest -IsDir:$false)) {
        throw "Final ACL of $logDest is not 'Administrators/SYSTEM writable, Users read+execute only'. Do not run the bridge."
    }
} finally {
    if (Test-Path -LiteralPath $stageDir) {
        Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$exePath = Join-Path $dir 'TempBridge.exe'
Write-Host "Bridge updated in $dir ($replacedFileCount managed files installed/verified; unrelated files in the folder were preserved)." -ForegroundColor Green
Write-Host "Next: start TempBridge.exe from an elevated PowerShell as described in README (Start / stop manually)." -ForegroundColor Green
```

**校验失败时请勿运行桥接**：若脚本报错并中止（例如 `Final ACL of ... is not ...`、`Reparse point found`、`is a reparse point` 或 `Log path ... is a directory`），说明目录或日志路径的权限/类型不安全、被重解析点重定向或安全软件拦截了 ACL 设置，请不要用任何方式启动该目录下的 `TempBridge.exe`。可按提示用 `icacls "%ProgramData%\HardwareTempBridge"` 排查，或删除该目录后重新运行本脚本（重装走同一套暂存与复核流程）。

**普通用户写入应失败的验证（安装或重装后，普通非管理员 PowerShell 中执行）**：结果应为「已拒绝写入」，且目录中不会生成 `write-test.txt`，已部署的 EXE 仍可被读取/执行：
```powershell
$p = Join-Path $env:ProgramData 'HardwareTempBridge'
try {
    Set-Content -LiteralPath (Join-Path $p 'write-test.txt') -Value 'x' -ErrorAction Stop
    '写入成功（异常！请勿运行桥接并复查 ACL）'
} catch {
    '已拒绝写入（符合预期）：' + $_.Exception.Message
}
Test-Path -LiteralPath (Join-Path $p 'TempBridge.exe')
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
- **更新方式**：后续更新桥接代码时，在管理员 PowerShell 中先停止旧桥接进程，再重新执行第 1 节脚本（脚本会先在受保护暂存目录重新下载编译并逐个复核 ACL，全部成功后才仅替换托管文件；缺少源码、下载或编译失败时原安装保持不变）；请勿在普通权限下修改 `$dir` 中的 EXE、DLL 或脚本（ACL 已阻止普通用户写入）。

#### 3. 桥接接口安全限制说明

- 仅绑定 IPv4 回环地址 `127.0.0.1:18123`，局域网其他机器无法访问。
- 严格限制 **GET 方法**与**精确路径 `/status`、`/health`**：其他方法返回 `405`，其他路径（含带查询串或非 `/health` 前缀路径）返回 `404`，且**绝不返回传感器温度数据**（错误响应仅返回固定错误码 JSON）。
- **校验本机 Host 头**：仅接受 `Host: 127.0.0.1[:18123]` 或 `localhost[:18123]`，缺失或非法 Host 返回 `403`（防止网页 DNS rebinding 读取本机温度）。
- **完整请求头与大小限制**：只处理以空行（`\r\n\r\n`）完整结束、且总长不超过 4KB 的请求头；若连接中断、超时或超过 4KB 仍未收到完整请求头，直接返回 `400`/`431` 固定错误码 JSON 并断开，**不解析、不处理任何部分请求，也不返回传感器数据**。
- **限制并发**：通过信号量限制同时在处理的连接数最多为 8（超出直接返回 `429`），使用固定工作线程池与读写超时（1.5 秒），防止本地恶意或异常进程耗尽线程。

#### 4. 桥接源码（TempBridge.cs，MIT 许可）

该源码即上文编译脚本的输入文件，仅做传感器读取与本机 HTTP 回环应答，无外部网络请求（仅在自身目录向已受 ACL 保护的日志文件 `bridge.log` 追加运行日志）。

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

                    // 只接受「完整且不超过 4KB」的请求头：未读到 CRLFCRLF 结束符（连接中断/超时/超限）一律拒绝，
                    // 绝不解析或处理部分请求，也不返回传感器数据
                    const int MaxHeaderBytes = 4096;
                    var ms = new MemoryStream();
                    byte[] buf = new byte[1024];
                    long deadline = Environment.TickCount + 2000;
                    bool gotHeaders = false;
                    bool overflow = false;
                    while (!gotHeaders)
                    {
                        if (ms.Length >= MaxHeaderBytes)
                        {
                            overflow = true;
                            break;
                        }
                        if (Environment.TickCount >= deadline) break;
                        int room = MaxHeaderBytes - (int)ms.Length;
                        int want = Math.Min(buf.Length, room);
                        int read = 0;
                        try { read = ns.Read(buf, 0, want); } catch { break; }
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
                    }

                    if (!gotHeaders)
                    {
                        RejectAndDrain(ns, client, overflow ? 431 : 400, overflow ? "{\"error\":\"headers_too_large\"}" : "{\"error\":\"bad_request\"}");
                        return;
                    }

                    string req = Encoding.ASCII.GetString(ms.GetBuffer(), 0, (int)ms.Length);
                    string[] lines = req.Split(new string[] { "\r\n" }, StringSplitOptions.None);
                    string method = "";
                    string target = "";
                    if (lines.Length > 0)
                    {
                        string[] first = lines[0].Split(' ');
                        if (first.Length == 3 && first[2].StartsWith("HTTP/") && first[1].StartsWith("/"))
                        {
                            method = first[0];
                            target = first[1];
                        }
                    }

                    // 0) 请求行必须完整合法（方法 + 以 / 开头的路径 + HTTP 版本）
                    if (method.Length == 0 || target.Length == 0)
                    {
                        RejectAndDrain(ns, client, 400, "{\"error\":\"bad_request\"}");
                        return;
                    }

                    // 1) 严格限定 GET 方法
                    if (method != "GET")
                    {
                        RejectAndDrain(ns, client, 405, "{\"error\":\"method_not_allowed\"}");
                        return;
                    }

                    // 2) 严格限定精确路径 /status 与 /health，其他一律 404 且不返回传感器数据
                    bool isHealth = target == "/health";
                    bool isStatus = target == "/status";
                    if (!isHealth && !isStatus)
                    {
                        RejectAndDrain(ns, client, 404, "{\"error\":\"not_found\"}");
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
                        RejectAndDrain(ns, client, 403, "{\"error\":\"forbidden_host\"}");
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

        // 拒绝响应：先写完固定错误 JSON，再半关闭发送并向客户端方向短暂排空未读字节，
// 避免因缓冲区残留未读数据触发 RST，导致客户端收不到 400/403/404/405/431 响应
        private static void RejectAndDrain(NetworkStream ns, TcpClient client, int status, string body)
        {
            try { WriteResponse(ns, status, body); } catch { }
            try
            {
                Socket sock = client.Client;
                sock.Shutdown(SocketShutdown.Send);
                sock.ReceiveTimeout = 200;
                byte[] drain = new byte[2048];
                long until = Environment.TickCount + 500;
                while (Environment.TickCount < until)
                {
                    int n;
                    try { n = sock.Receive(drain); } catch { break; }
                    if (n <= 0) break;
                }
            }
            catch { }
        }

        private static void WriteResponse(Stream ns, int status, string body)
        {
            byte[] bodyBytes = Encoding.UTF8.GetBytes(body);
            string reason;
            switch (status)
            {
                case 200: reason = "OK"; break;
                case 400: reason = "Bad Request"; break;
                case 403: reason = "Forbidden"; break;
                case 404: reason = "Not Found"; break;
                case 405: reason = "Method Not Allowed"; break;
                case 429: reason = "Too Many Requests"; break;
                case 431: reason = "Request Header Fields Too Large"; break;
                default: reason = "Error"; break;
            }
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
