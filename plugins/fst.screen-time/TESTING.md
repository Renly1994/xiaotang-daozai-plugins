# 校验与试装步骤（屏幕使用时间 1.4.1）

## 1. 本地校验（模拟数据，不需要采集器）

在仓库根目录或插件目录运行，`fixtures/` 下是 10 组模拟输入（今日 / 昨日 / 本周 / 本月 / 摸鱼提醒 / 碎片化提醒 / 切换页 / 含未归类应用 / 旧版 v1 快照 / 旧版 v1 断点快照）：

```powershell
$island = 'D:/你的目录/daozai.exe'
$manifest = (Resolve-Path './plugins/fst.screen-time/plugin.json').Path
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-today.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-yesterday.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-week.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-month.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-distract.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-fragment.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-switches.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-v2-unknown.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input.json
& $island --plugin-test $manifest --input ./plugins/fst.screen-time/fixtures/input-break.json
```

期望：10 次全部返回码 `0`。不带 `--input` 时同样返回 `0`（未授权状态返回等待画布）。

## 2. 启动本机采集器

需要 Windows 与 .NET 11 SDK（或直接从 <https://github.com/fanshuteng01-max/DaozaiScreenTime-collector> 下载发布包）。本目录 `fixtures/collector/` 是采集器源码镜像：

```powershell
cd ./plugins/fst.screen-time/fixtures/collector
.\build.cmd          # 或 dotnet build -c Release 后把 4 个运行时文件复制到 collector-dist\
.\启动采集器.cmd
# 健康检查：应返回 {"ok":true}
Invoke-WebRequest http://127.0.0.1:18765/ping -UseBasicParsing
```

可选参数 `--port`（默认 18765）、`--idle`（默认 180 秒）；`rules.json` 归类与更多配置见采集器仓库 README。

## 3. 在岛仔里试装

1. 岛仔「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件…」，选择 `plugins/fst.screen-time/plugin.json`，启用。
2. 插件详情 →「授权数据源」：确认 `http://127.0.0.1:18765/today`。
3. 「设置 → 页面管理 → 状态详情」打开「屏幕使用时间」，进入状态页。

## 4. 功能核对

- 今日：8 小时内切换「今日 / 昨日 / 本周 / 本月 / 切换」五个标签，画面标题、大号时长、目标圆环随之变化，重启岛仔后保留上次标签。
- 时间线：鼠标滑过色带，应显示「应用名 · HH:MM–HH:MM」。
- 切换页：若采集器当天出现规则库之外的应用，底部显示「未归类 N 个」与「复制归类网址」按钮，点击后剪贴板为 `http://127.0.0.1:18765/rules`；浏览器打开可点类别归类，返回插件页后该应用立即改到新类别。
- 提醒：把「工作时段连续摸鱼提醒」设为 1 分钟并播放音乐，应收到「摸鱼提醒」；把「每小时切换次数上限」调小可触发「切换太频繁啦」；正文是否可见取决于岛仔「设置 → 消息提醒 → 显示通知正文」开关（默认关闭属于宿主隐私设定）。
- 异常路径：
  - 撤销数据源授权 → 画布显示「等待采集器」；
  - 运行 `停止采集器.cmd` 后再刷新 → 同样显示等待文案；
  - 重新 `启动采集器.cmd` → 下一次刷新（5 秒内）恢复读数；
  - 数据源返回非 JSON 或缺少字段 → 仍显示等待文案，不报错崩溃。
- 常驻：插件设置页打开「在岛上常驻显示」，收起岛仔后可见「屏幕 6h32m ● 当前应用」等胶囊，并随视图切换。

## 5. 打包

```powershell
& $island --plugin-pack $manifest ./fst.screen-time-1.4.1.zip
```

包内应包含 `plugin.json`、`main.js`、`cover.png` 与 `icons/` 下 26 个 SVG（合计不到 10 KiB）。