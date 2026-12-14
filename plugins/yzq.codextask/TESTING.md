# 2.0.0 合成回归与来源核对

## 插件和桥接

在集市仓库根目录用 Node.js 运行以下测试，无需安装依赖。测试使用合成数据，请勿上传真实日志。

```powershell
$tests = '.\plugins\yzq.codextask\fixtures'
node --test "$tests\test-plugin.cjs" "$tests\test-taskui.cjs" "$tests\test-calendar.cjs" "$tests\test-stats.cjs"
node "$tests\test-bridge.cjs"
```

[插件测试](fixtures/test-plugin.cjs) 每次调用都创建独立的 JavaScript 环境，只在两次调用之间传递模拟输入和返回的 `storage`。覆盖预填地址、5 秒前台刷新、额度来源与回退、多账号切换和撤权、应用启动授权、常驻动画、完成事件去重、ChatGPT 图标提示合并和到期、原生任务状态与跳转权限、翻页与筛选。测试不会启动应用。

- [任务展示](fixtures/test-taskui.cjs) 检查计时、进度条、详情、原生会话跳转条件、缺失起点和极端字号。
- [月历和倒计时](fixtures/test-calendar.cjs) 检查跨年、闰年二月、负时区、月末边界、空心标记、逐秒倒计时绑定、过期后隐藏百分比和跨刷新保留选中月份。
- [统计](fixtures/test-stats.cjs) 核对重复及乱序样本、加权缓存命中率、按项目合计、计数回退、漏采、跨日跨年、周一边界、原生模式无用量和存储大小。统计以同一会话连续采样的增量为准，不把首次读到的累计量算进今天。

[桥接测试](fixtures/test-bridge.cjs) 用虚拟文件系统、时钟、定时器及 HTTP 请求运行 `main.js` 内的桥接代码。它不访问真实日志、不监听端口、不创建子进程。重点核对以下行为。

- 32 份虚拟 64 MiB 日志共模拟 2 GiB 数据。独立统计每次 `readSync` 的实际读取量，核对 `/health` 的 `scan` 计数。单文件上限为 2 MiB，单轮合计上限为 8 MiB，枚举最多 4096 项，未读文件留到后续扫描。
- 完整日志用累计值差计算本轮消耗。无起点、超预算跳读、损坏 JSON 或超过 64 KiB 的事件使本轮用量未知。重新观察到可靠起点后恢复计算并清除相应告警。分块 UTF-8 可正常续读。
- 复制旧文件不会让过时任务变为活跃。空白和过时额度上报不会覆盖有效样本。桥接 1.12.0 在 `/codex` 返回 `bridgeVersion`、`completionEpoch`、`completionCursor` 和最多 32 条 `completions`，任务包含可为空的 `startedAt`。验证延迟写入、多轮、重复副本、滚动队列和延期读取的旧历史。
- 在合成消息、完成正文、工具参数及计划说明中放入不同标记，检查 `/codex` 和 `/health` 均无这些标记或完整项目路径。完成事件只含 `id`、`project`、`at`。同机不带 Origin 的客户端仍可读取本机端口。
- 验证创建于 11 天前的会话。冷启动不遍历旧目录，收到新写入后只监控该文件，重复通知和越界路径不会额外产生任务，仍执行相同的读量限制。

## 官方宿主

在 Windows 原版岛仔 0.6.77 上，使用本机实际的 `daozai.exe` 路径。以下命令在仓库根目录试跑主插件。

```powershell
$dao = Read-Host '请输入本机 daozai.exe 的完整路径'
& $dao --plugin-test .\plugins\yzq.codextask\plugin.json
```

将配套包中的两个插件 ZIP 各自解压，在助手解压目录用同一 `$dao` 执行 `& $dao --plugin-test .\plugin.json`。如需模拟回环来源，可在主插件试跑命令后追加 `--input .\mock.json`，使用合成的 `sources.default`、`settings`、`storage` 和毫秒时间 `now`。跨次测试应将上一轮返回的 `storage` 传给下一轮。不要提供真实会话日志或账号配置。

主插件的清单声明回环数据源，随包助手清单单独声明 `codex.tasks` 和 `notice`，没有回环授权项。原版命令行不能模拟完整的系统授权流程，使用注入模拟账号、应用或任务的临时脚本，只能验证画布与脚本输出。

### 手工验收

1. 断开桥接，确认主插件显示宿主占位，助手仍能查看已共享账号的额度。只给助手授权唯一的 `CodexBridge.exe`，核对刷新不会自动启动程序。点击「开启桥接」后按需选择自启，再在主插件确认预填地址、查看连接状态。撤销授权后应停止显示相应原生快照或禁用启动按钮。
2. 只在助手授权读取原生任务。按 [README](README.md#原生模式) 配置岛仔官方 Hooks，由用户在 Codex 核对并手动信任，插件不能替用户授权。启动本机任务，在助手查看状态和详情，点「回到 Codex」验证对应会话。撤销授权后不应保留原生任务或发起跳转。
3. 只在「Codex 助手」开启完成提醒和「在岛上常驻显示」。保留默认的弹窗关闭设置，完成任务后应出现带红点的 ChatGPT 图标，常驻区无完成文字，不弹通知。点击常驻区或助手首页「账号」旁的图标，应打开对应会话并消除红点，点击 × 只移除入口。再次完成应重新显示红点。旧点击不能清除新红点。
   无运行或待审批任务时，60 秒内连续未读的完成记录合并计数并指向最近完成的一项。超过 60 秒仍应能打开。撤销授权、移出会话后旧动作应失效。单独测试增强版时，其提示应在 60 秒后随刷新收起。
   保留旧提示并在同一会话启动下一轮。收起时应显示旋转的「Codex 运行中」，悬停助手页图标可查看上轮完成时间。若连续两次刷新之间已完成又续跑，不应补发旧弹窗。多会话并行时，单个会话完成不能覆盖其余任务的运行或待审批状态，点击展开页记录仍应打开对应的已完成会话。
4. 用合成样本依次降低剩余额度至 20%、10%、5%，再单独给运行任务上报剩余 10% 的上下文。每档应提示一次，相同档位持续刷新不重复触发。过期额度、旧用量和设置为 `0` 的对应阈值不触发新提示。用跨月时间验证倒计时、日历和统计页边界。

## 同版配套包

从 [v2.0.0 下载页](https://github.com/yexiaoiqu/xiaotang-daozai-plugins/releases/tag/codextask-v2.0.0) 获取需要的文件和 `SHA256SUMS.txt`，在下载目录核对摘要。可选的 `hooks-config.cjs` 单独下载，不在插件包内。两个桥接包根目录还分别包含 `CONTENTS.sha256`，可核对包内文件。

```powershell
$checked = 0
foreach ($line in (Get-Content -LiteralPath .\SHA256SUMS.txt)) {
    if ($line -notmatch '^([0-9a-f]{64})  ([a-z0-9][a-z0-9._-]+)$') { throw '摘要清单格式异常' }
    $expected = $Matches[1]
    $file = $Matches[2]
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { continue }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $expected) { throw "摘要不匹配 $file" }
    Write-Output "通过 $file"
    $checked++
}
if ($checked -eq 0) { throw '没有找到要验证的文件，请确认下载目录' }
```

确认输出列出了每个准备使用的文件。发布页的 `SOURCES.json` 记录了对应提交和各包的入口路径。主插件、助手和两个桥接包中的 `main.js` 的 SHA-256 均为 `b87e0dba95e7d973ecafd9947d8f65d14b499a01b7165248f07e65d3d0148482`。

需要精确比对同版源码时，在集市仓库根目录执行以下命令。使用 Python 3 读取四个 ZIP 的原始字节，无需解压或执行其中的程序。

```powershell
$bundle = Read-Host '请输入四个 ZIP 所在的目录'
@'
import hashlib, pathlib, sys, zipfile
base = pathlib.Path(sys.argv[1])
source = pathlib.Path('plugins/yzq.codextask/main.js').read_bytes()
for name in ['yzq.codextask-2.0.0', 'yzq.codexstart-2.0.0',
             'Codex-Bridge-1.12.0-Windows-x64', 'Codex-Bridge-1.12.0-source']:
    entry = 'bridge/main.js' if name.startswith('Codex-Bridge-') else 'main.js'
    with zipfile.ZipFile(base / (name + '.zip')) as archive:
        if archive.read(entry) != source:
            raise ValueError(name + ' mismatch')
print('main.js SHA-256', hashlib.sha256(source).hexdigest())
'@ | python - $bundle
```

若 Windows 检出时转换了行尾，应使用同版提交的原始 Git 文件再比对。摘要只用于核对文件一致性，不提供端口认证，也无法证明来源可信。

## 启动器

配套包的 `launcher-source` 包含 `CodexBridge.cs`、构建脚本和模拟测试。保持该目录与 `bridge` 同级，在配套包根目录执行测试。

```powershell
& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File .\launcher-source\test.ps1
```

测试检查 EXE 内嵌的 `setup.ps1`、`bridge.ps1`、`main.js` 和 `runtime\node.exe` 的 SHA-256，验证文件缺失或不匹配时拒绝启动。其他用例模拟首次配置、取消、失败重试、同名启动项保护、进程归属及版本核对，不启动真实桥接，不变更用户启动项。

如需重建，在安装 .NET SDK 8 的 Windows x64 上使用配套包副本执行 `& .\launcher-source\build.ps1`，再运行上述测试。重建会生成新的内嵌摘要和 EXE，详见配套包 `launcher-source\README.md`。
