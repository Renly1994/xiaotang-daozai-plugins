# Clash Verge 订阅流量

在岛仔额度面板显示 Clash Verge 当前订阅的剩余流量和到期时间。

数据源：Clash Verge 的 `profiles.yaml`（位于 `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\profiles.yaml`）。该文件包含订阅 URL，授权后仅在本机解析 `current` 对应订阅的 upload / download / total / expire 字段，不联网、不上传；不需要提交或贴出真实订阅内容。安装后在「设置 → 插件 → 已安装 → 授权数据源」选择该文件。流量数据随 Clash Verge 更新订阅时刷新；字段缺失或无效时显示暂无数据。
