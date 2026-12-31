# 联想内存加速

在岛仔独立状态页看当前内存占用和可用容量。点击「一键加速」，由本机联想电脑管家清理内存。页面显示上次释放量和加速前后占用率，数值以管家回执为准。封面为示例读数。

## 安装和配对

需要 Windows、支持本机动作的岛仔、Node.js 22 或更新版，以及带 `pcm_mcp_server.exe` 和 `cleanup_memory` 的联想电脑管家。已在岛仔 0.6.79、Node.js 24、联想电脑管家 5.1.210.10222 测试。此为社区插件。

1. 在集市安装并启用插件。本地试装可在「设置 → 插件 → 已安装 → 开发者工具 → 安装本地插件」选择本目录中的 `plugin.json`。
2. 在下方展开桥接源码，复制完整代码到单独的 UTF-8 文件 `lenovo-memory.cjs`，放在自己的用户目录。用 PowerShell 在该文件所在目录运行 `node .\lenovo-memory.cjs --pair`，仅在本机查看配对码。再运行 `node .\lenovo-memory.cjs` 并保持窗口开启。
3. 在岛仔插件详情里点「授权数据源」，确认本机地址为 `http://127.0.0.1:48762/status`、动作为 `POST /cleanup`，填入配对码并保存。配对码专用于这一个本机桥接，请勿分享。
4. 展开岛仔，翻到「联想内存加速」。点击「一键加速」后，等待下一轮刷新。若页面隐藏，在「设置 → 页面管理」开启本页。

按 Ctrl+C 停止手动启动的桥接。再次运行 `node .\lenovo-memory.cjs` 即可恢复。桥接退出或配对不匹配时，岛仔会提示数据源不可用。换电脑或重建配对码后需重新授权。卸载时先在岛仔撤销授权、卸载插件，再停止桥接，移除自存的脚本和 `%LOCALAPPDATA%\DaozaiLenovoMemory\pairing.dpapi`。

## 数据和权限

- `source.read: loopback` 让岛仔每 5 秒读取一次状态。字段包括协议版本、总内存和可用字节数、任务状态、错误类别，以及成功后的释放字节数和清理前后占用率。页面只将最近一次成功结果的三个数字存入插件私有数据。可用内存是 Windows 即时读数，会随其他进程变化。
- `source.write: loopback` 仅在点击时向相同端口的 `/cleanup` 发送空 JSON 对象。桥接立即确认接收，随后检查联想程序的数字签名和 MCP 工具列表，调用固定的 `cleanup_memory`。重复点击会合并或限流。仅刷新页面不会清理内存。
- 桥接只监听 IPv4 本机回环地址。读写均验证专用 Bearer 配对码，岛仔用 Windows 凭据管理器保管，桥接用当前用户的 Windows DPAPI 加密保存。桥接仅连接本机程序的标准输入和输出。Windows 验证签名时可能查询证书状态。
- 插件包不含可执行程序。下方桥接仅依赖 Node.js 内置模块和 Windows PowerShell，须由用户单独启动。脚本、桥接及封面采用本目录的 MIT 许可。

<details>
<summary>桥接源码 · lenovo-memory.cjs</summary>

```js
// Windows / Node.js 22+，仅使用内置模块。MIT · Zhui
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const { timingSafeEqual } = require("node:crypto");
const { spawn, execFile, execFileSync } = require("node:child_process");
const execute = require("node:util").promisify(execFile);
const powershell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const flags = ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command"];
const address = "127.0.0.1";
const port = 48762;

// 首次生成随机配对码，用 Windows 当前用户的 DPAPI 保护。
function pairingCode() {
  const script = String.raw`
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security
    $dir = Join-Path $env:LOCALAPPDATA 'DaozaiLenovoMemory'
    [void][IO.Directory]::CreateDirectory($dir)
    $file = Join-Path $dir 'pairing.dpapi'
    if (!(Test-Path -LiteralPath $file)) {
      $data = New-Object byte[] 32
      $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
      $rng.GetBytes($data)
      $rng.Dispose()
      $encrypted = [Security.Cryptography.ProtectedData]::Protect($data,$null,'CurrentUser')
      $stream = [IO.File]::Open($file,'CreateNew','Write','None')
      try { $stream.Write($encrypted,0,$encrypted.Length) } finally { $stream.Dispose() }
    }
    $key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,'CurrentUser')
    [Console]::Write([BitConverter]::ToString($key).Replace('-','').ToLowerInvariant())
  `;
  const code = execFileSync(powershell, [...flags, script], {
    windowsHide: true, encoding: "ascii", timeout: 10000, stdio: ["ignore", "pipe", "ignore"]
  });
  if (!/^[a-f0-9]{64}$/.test(code)) throw new Error("配对文件无效");
  return code;
}

async function findProgram() {
  const folder = path.join(process.env["ProgramFiles(x86)"] || process.env.ProgramFiles, "Lenovo", "PCManager");
  const versions = fs.readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^\d+(\.\d+)+$/.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  const file = [...versions, ""].map(v => path.join(folder, v, "pcm_mcp_server.exe")).find(p => fs.existsSync(p));
  if (!file) throw new Error("missing");
  const check = String.raw`
    $ErrorActionPreference = 'Stop'
    Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
    $s = Get-AuthenticodeSignature -LiteralPath $env:LENOVO_MEMORY_EXE
    if ($s.Status -ne 'Valid' -or $s.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'Lenovo (Beijing) Limited') { exit 1 }
  `;
  await execute(powershell, [...flags, check], {
    env: { ...process.env, LENOVO_MEMORY_EXE: file }, windowsHide: true, timeout: 10000
  }).catch(() => { throw new Error("signature"); });
  return file;
}

function parseResult(result) {
  const percent = n => Number.isInteger(n) && n >= 0 && n <= 100;
  if (result.isError || !Array.isArray(result.content)) throw new Error("invalid");
  for (const item of result.content) {
    if (typeof item?.text !== "string") continue;
    let data;
    try { data = JSON.parse(item.text); } catch { continue; }
    const { optimize_size: bytes, old_memory_usage: before, new_memory_usage: after } = data || {};
    if (Number.isSafeInteger(bytes) && bytes >= 0 && percent(before) && percent(after)) {
      return { bytes, before, after };
    }
  }
  throw new Error("invalid");
}

// 仅允许固定的 MCP 对话，客户端无法传入可执行文件、工具名或参数。
function cleanup(file) {
  const protocol = "2024-11-05";
  return new Promise((resolve, reject) => {
    const child = spawn(file, [], {
      cwd: path.dirname(file), windowsHide: true, stdio: ["pipe", "pipe", "ignore"]
    });
    let expected = 1;
    let buffer = "";
    let received = 0;
    let done = false;
    const timer = setTimeout(() => finish("timeout"), 30000);
    function finish(error, result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.stdin.end();
      const stop = setTimeout(() => {
        if (child.exitCode === null) child.kill();
      }, 300);
      child.once("close", () => clearTimeout(stop));
      if (error) reject(new Error(error));
      else resolve(result);
    }
    function send(method, id, params) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    }
    function handle(message) {
      if (done || message.id !== expected) return;
      if (message.jsonrpc !== "2.0" || message.error || !message.result) return finish("invalid");
      const result = message.result;
      if (expected === 1) {
        if (result.protocolVersion !== protocol) return finish("unsupported");
        send("notifications/initialized");
        send("tools/list", ++expected, {});
      } else if (expected === 2) {
        if (!result.tools?.some(t => t.name === "cleanup_memory")) return finish("unsupported");
        send("tools/call", ++expected, { name: "cleanup_memory", arguments: {} });
      } else {
        finish(null, parseResult(result));
      }
    }
    child.on("error", () => finish("missing"));
    child.on("close", () => finish("invalid"));
    child.stdin.on("error", () => finish("invalid"));
    child.stdout.on("error", () => finish("invalid"));
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      if (done) return;
      received += Buffer.byteLength(chunk);
      if (received > 1024 * 1024) return finish("invalid");
      const lines = (buffer + chunk).split("\n");
      buffer = lines.pop();
      try {
        for (const line of lines) if (line.trim()) handle(JSON.parse(line));
      } catch { finish("invalid"); }
    });
    send("initialize", 1, {
      protocolVersion: protocol, capabilities: {},
      clientInfo: { name: "daozai-lenovo-memory", version: "1.0.0" }
    });
  });
}

function start(code) {
  const auth = Buffer.from("Bearer " + code);
  let status = { state: "idle" };
  let nextAllowed = 0;
  async function run() {
    try {
      const result = await cleanup(await findProgram());
      status = { state: "succeeded", result };
    } catch (error) {
      const allowed = ["missing", "signature", "unsupported", "timeout"];
      const kind = error.code === "ENOENT" ? "missing" : error.message;
      status = { state: "error", error: allowed.includes(kind) ? kind : "invalid" };
    }
  }
  const server = http.createServer({ maxHeaderSize: 4096 }, (req, res) => {
    function reply(httpStatus, data = {}) {
      res.writeHead(httpStatus, {
        "Content-Type": "application/json", "Cache-Control": "no-store", "Connection": "close"
      });
      res.end(JSON.stringify(data));
    }
    const supplied = Buffer.from(req.headers.authorization || "");
    if (req.headers.host !== address + ":" + port || req.headers.origin !== undefined ||
        supplied.length !== auth.length || !timingSafeEqual(supplied, auth)) return reply(403);
    if (req.method === "GET" && req.url === "/status") {
      return reply(200, { version: 1, total: os.totalmem(), free: os.freemem(), ...status });
    }
    if (req.method !== "POST" || req.url !== "/cleanup") return reply(404);
    if (req.headers["content-type"] !== "application/json" || req.headers["content-length"] !== "2") {
      return reply(400);
    }
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      if (body !== "{}") return reply(400);
      if (status.state === "running") return reply(202, status);
      if (Date.now() < nextAllowed) return reply(429);
      nextAllowed = Date.now() + 5000;
      status = { state: "running" };
      reply(202, status);
      void run();
    });
  });
  server.setTimeout(5000, socket => socket.destroy());
  server.on("error", () => {
    console.error("本机端口 48762 不可用，请检查是否已启动。");
    process.exitCode = 1;
  });
  server.listen(port, address, () => console.log("联想内存加速桥接已启动。按 Ctrl+C 退出。"));
}

if (require.main === module) {
  const code = pairingCode();
  if (process.argv[2] === "--pair") console.log(code);
  else start(code);
}
```

</details>
