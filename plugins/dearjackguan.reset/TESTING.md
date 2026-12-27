# 审核修订回归

在仓库根目录执行：

```sh
node --check plugins/dearjackguan.reset/main.js
node plugins/dearjackguan.reset/fixtures/review-regression.cjs
```

测试通过真实 refresh/action 入口与 stream 解码器构造合成页面，覆盖正常、延迟/未知/其他非正常状态、首次失败、无效/未来检查时间、30 分钟过期、断连/撤权、串台、旧响应、同检查时间矛盾（包括交互路径和同长度响应）、无版本和同版本冲突、明确新版本更正、旧版本重放、恢复、切换标签，以及未授权全文和图片不进入展示或存储。合成例子不代表 AIHOT 实际公告。

正式岛仔 0.6.80 的宿主自检、打包和实机 / 重启回归需在 Windows 正式宿主执行。本修订的本地脚本测试不能替代这些检查。
