# 本地校验与模拟测试说明

本目录包含用于岛仔 `--plugin-test` 离线校验的模拟输入夹具（`fixtures/`）：

- `fixtures/ready.json`：已连接且已登录状态（含 2 台关联设备、最近收发记录与 `last_recv` 提醒触发场景）
- `fixtures/logged_out.json`：未登录豆包账号的引导状态（含冗余 `未登录` 告警过滤校验）
- `fixtures/offline.json`：未授权数据源或桥接未启动时的离线提示状态

## 校验命令

```powershell
$island = 'D:\Daozai\daozai.exe'
$manifest = (Resolve-Path './plugin.json').Path

& $island --plugin-test $manifest
& $island --plugin-test $manifest --input (Resolve-Path './fixtures/ready.json').Path
& $island --plugin-test $manifest --input (Resolve-Path './fixtures/logged_out.json').Path
& $island --plugin-test $manifest --input (Resolve-Path './fixtures/offline.json').Path
```

所有命令返回码均为 `0` 且输出 `校验通过`。
