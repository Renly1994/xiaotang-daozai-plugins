# 偏爱 1.1.0 验证方法

## 宿主与集市升级

在 Windows x64 和岛仔 0.6.81 的独立数据目录中，分别对 1.0.0 和本版执行以下命令。将 `$island` 指向本地岛仔，使用空的测试目录，旧版和新版的 ZIP 分别命名。最后一条只更新本地测试目录。

~~~powershell
$manifest = (Resolve-Path .\plugins\pianai.wechat\plugin.json).Path
& $island --plugin-test $manifest | Out-Host
$LASTEXITCODE
& $island --plugin-pack $manifest .\candidate-1.1.0.zip | Out-Host
& $island --plugin-submit .\candidate-1.1.0.zip .\catalog.json | Out-Host
~~~

两版基础校验退出码均为 0。按旧版、新版的顺序更新本地目录，同一 ID 最后只有一项 1.1.0。压缩包只含清单、入口和原封面。本次 1.1.0 测试包 SHA-256 为 `276e7b77850e329ac71f78b45a5cefc95c077714309eafb633b8050cac10406b`。

1.0.0 的设置键、类型和已有选项均保留。旧值 `quiet` 和默认 `new` 均在微信已读后收起，`keep` 保留到下一条。为满足升级兼容性，保留原能力声明并增补 `status.canvas`。入口不发通知。旧接入端无法提供新版预览，请同时换用 [Windows 接入端 1.1.1 源码](https://github.com/thinamhoang05-lang/xiaotang-daozai-plugins/tree/01caa52d55ffd7e3d7986e7719f81b829c318925/bridges/pianai.wechat)。

## 复现显示与清除

1. 在开发者工具中安装本目录的 `plugin.json`。先观察未授权提示，再按 [README](README.md) 启动接入端、授权并开启常驻显示。未授权、离线和未匹配时不显示正文。
2. 在无真实来信时点「测试显示」，确认只出现一行示例，稍后自动消失。关掉任一处预览再测试，只应看到「新消息」。恢复两处后用新的示例检查。示例有时限，真实未读没有固定倒计时。
3. 用模拟会话检查长短消息连续替换、未读持续、已读隐藏、手动收起和保留到下一条。检查重复名称、断开重连、撤销授权、锁屏和恢复。旧进程退出后，已取走的常驻文字会在岛仔刷新或显示有效期结束时消失。
4. 启用接入端「即时提示」。在正常和极简模式中分别模拟托盘新消息。确认岛旁提示不抢焦点、鼠标可穿透，检测到已读或锁屏后消失。正常轮询恢复后交给常驻位。岛仔的读取时间和屏幕显示时间分开记录。

## 已执行的检查

- 通过 `--plugin-test --input` 覆盖三种设置各 13 项模拟输入。涵盖短消息、无未读、系统通知、暂停、不可用、重名、未绑定、预览关闭及敏感内容。
- [接入端测试](https://github.com/thinamhoang05-lang/xiaotang-daozai-plugins/tree/01caa52d55ffd7e3d7986e7719f81b829c318925/bridges/pianai.wechat/work/tests)覆盖 419 项检查、4,352 种脚本状态组合和合成微信会话列表切换。构建命令见[接入端说明](https://github.com/thinamhoang05-lang/xiaotang-daozai-plugins/tree/01caa52d55ffd7e3d7986e7719f81b829c318925/bridges/pianai.wechat#复核)。
- 以隔离宿主、测试端口和合成会话验证。常规模式下，模拟来信后先在 336 毫秒看到提示，常驻位接手后仍保留超过 32 秒。在极简模式的一次测试中，提示在 367 毫秒显示，岛仔在约 49.7 秒后才读取。测试时间包括模拟会话更新至窗口出现，不代表微信网络送达速度。无真实联系人、凭据或个人配置随包提交。
