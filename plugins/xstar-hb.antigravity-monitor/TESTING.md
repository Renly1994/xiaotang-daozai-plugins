# 本地校验与试装说明

## 1. 静态与运行时校验（`--plugin-test`）

在插件仓根目录运行：

```powershell
$island = 'G:\Daozai\daozai.exe'
$manifest = (Resolve-Path '.\plugins\xstar-hb.antigravity-monitor\plugin.json').Path
& $island --plugin-test $manifest | Out-Host
$LASTEXITCODE
```

## 2. 四种数据源状态验证

分别使用 `unconfigured`（未授权）、`ready`（正常读数）、`error` / 过期快照（来源不可用）、再次 `ready`（恢复后）的输入文件执行：

```powershell
& $island --plugin-test $manifest --input <input.json> | Out-Host
```

## 3. 桥接器源码校验

`fixtures/bridge/` 保存了配套桥接器的完整脚本文本，可用 `fixtures/SHA256SUMS.txt` 逐文件核对 SHA-256 哈希。
