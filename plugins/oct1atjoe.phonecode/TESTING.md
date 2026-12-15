# 手机验证码转发 · 校验记录

## 环境

- 岛仔 v0.6.75（Windows x64，含 `sdk-js`）
- 权限与模式：`owner: "status"`，`permissions: {"source.read": "loopback"}`，`loopbackDefaultUrl: "http://127.0.0.1:8765/latest"`，`refreshSeconds: 5`

## 静态与模拟校验

```powershell
$island = 'D:\soft\Daozai\daozai.exe'
& $island --plugin-test "$PWD\plugin.json" | Out-Host
Get-ChildItem .\fixtures\*.json | ForEach-Object {
    & $island --plugin-test "$PWD\plugin.json" --input $_.FullName | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "校验失败：$($_.Name)" }
}
```

| 用例 | 模拟情况 | 期望输出 |
| --- | --- | --- |
| 默认无 `--input` | 未授权（`unconfigured`） | `idle` · 「等待授权数据源」，画布显示三步授权引导与「复制默认地址」按钮 |
| `single-json.json` | 单条 JSON 短信 + 历史 `storage` | `succeeded` · 「支付宝 · 849201」，胶囊出现，触发 `plane` 提醒 |
| `array-filter-mask.json` | 多条 JSON + 关键词屏蔽 + 纯数字开关 + 胶囊打码 | 屏蔽营销短信和 `AB12CD`，跳过卡尾号 `1234` 提取 `652904`，胶囊打码显示 `招商银行 ••••••` |
| `smsforwarder-feishu.json` | `sender` 为号码且签名在正文第二行 | 优先提取正文签名「飞书 · 732559」 |
| `google-prefix.json` | 验证码在前且带 `G-` 前缀 | 提取「谷歌信息技术 · 577492」 |
| `plain-text.json` | 非 JSON 纯文本短信 | 提取 `739204` |
| `offline-expired.json` | `offline` 失联且旧码已过有效期 | `offline` · 「接收端未连接」，保留历史可复制，自动撤下常驻胶囊 |

## 手动试装

1. 「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」选择 `plugin.json`，在「已安装」启用插件。
2. 在插件详情点击「授权数据源」，确认预填的 `http://127.0.0.1:8765/latest` 并保存；可选在插件设置打开「在岛上常驻显示」。
3. 未启动接收端时进入「数据源失联」；启动本机接收端并推入测试消息后 5 秒内恢复，展示验证码、倒计时、复制按钮及纸飞机提醒。
4. 在「设置 → 页面管理 → 状态详情」关闭后停止后台读取，重新开启恢复同步。
