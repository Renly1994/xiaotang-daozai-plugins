# Qoder额度

在岛仔「AI 额度」面板显示 Qoder 当前剩余积分。

## 当前状态

本包用于本机测试。Qoder 的个人访问令牌（PAT）不能直接查询额度，需要先兑换为短期访问令牌。当前兑换流程由插件目录外的 `QoderPatTokenSync.ps1` 完成，集市安装包不会包含或执行该脚本。

因此，在提供集市兼容的授权方式前，本包不应直接发布到公开集市。

## 本机测试

1. 运行 `QoderPatTokenSync.ps1`，完成 PAT 兑换并写入岛仔凭据。
2. 在岛仔中安装本插件并启用。
3. 在插件设置中填写 Qoder PAT 并授权数据源。
4. 打开岛仔「AI 额度」页面查看结果。

## 数据与权限

- 数据接口：`https://openapi.qoder.com.cn/sash/api/v2/me/usage`
- 权限：HTTPS 只读数据源
- 凭据：Windows 凭据管理器中的 Qoder 访问令牌
- 刷新间隔：60 秒
