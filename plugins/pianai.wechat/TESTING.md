# 偏爱 1.0.0 验证说明

## 插件包

Windows x64 和岛仔 0.6.77。在插件仓根目录使用支持作者命令的岛仔。

```powershell
$exe = Join-Path $env:LOCALAPPDATA 'Programs\Daozai\daozai.exe'
& $exe --plugin-test .\plugins\pianai.wechat\plugin.json | Out-Host
$LASTEXITCODE
```

无数据源时应显示「连接偏爱」。可将以下内容另存为本地 UTF-8 JSON，用同一命令附加 `--input 文件路径`。模拟数据不包含联系人、消息或凭据。

```json
{
  "settings": {
    "compact": "quiet"
  },
  "sources": {
    "default": {
      "status": "ready",
      "text": "{\"v\":1,\"bound\":true,\"phase\":\"ready\",\"hostPreview\":true,\"active\":true,\"host\":true,\"fullscreen\":false,\"preview\":false,\"recent\":true}"
    }
  }
}
```

正常显示「有新消息」及「偏爱 / 新消息」常驻内容。把 `phase` 改成 `missing`，将 `recent` 改成 `false` 后应显示「等待指定会话」。停止接入端时，下一次刷新应显示离线提示。恢复接入端后重新打开状态页，恢复显示连接状态。

## 接入端与模拟收信

按[对应版本源码](https://github.com/thinamhoang05-lang/xiaotang-daozai-plugins/tree/2f445cea996c93c8038ac49ab8cb5c09b318b8d2/bridges/pianai.wechat)里的说明运行 `test`、`synthetic` 与 `render`。可验证启动不重报、最小化、隐藏、缺少列表外层、未读清除、同名阻断、群聊排除、通知过滤、合并与隐私开关。

在岛仔开发者工具中选择本目录的 `plugin.json`，启用偏爱。按 README 完成两处本机授权后点「测试提醒」。该按钮只会给本机岛仔发一条演示通知。停用、重新启用或恢复时不补报已有未读。通知详情中开启消息摘要与否由接入端和岛仔共同控制。

开发验证使用合成窗口、模拟通知及独立配置的岛仔进程。未以真实微信私聊验证到达率。不同微信版本、系统通知样式和全屏模式可能影响提醒。
