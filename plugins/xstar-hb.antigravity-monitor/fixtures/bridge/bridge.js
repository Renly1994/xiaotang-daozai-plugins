'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { spawn, spawnSync } = require('node:child_process');
const { parseTranscript } = require('./parser');

const HOME = os.homedir();
const BRAIN_ROOT = process.env.DAOZAI_AG_BRAIN_DIR || path.join(HOME, '.gemini', 'antigravity', 'brain');
const BASE_DIR = __dirname;
const OUT_FILE = path.join(BASE_DIR, 'progress.json');
const PID_FILE = path.join(BASE_DIR, 'bridge.pid');
const STOP_FILE = path.join(BASE_DIR, 'stop.request');
const LOG_FILE = path.join(BASE_DIR, 'bridge.log');

const INTERVAL_MS = 3000;
const STOP_POLL_MS = 500;
const ACTIVE_WINDOW_MS = 60 * 60 * 1000;

const INCLUDE_TEXT = process.argv.includes('--include-text') || process.env.DAOZAI_AG_INCLUDE_TEXT === '1';

const fileCache = new Map();
let scanTimer = null;
let stopTimer = null;
let stopped = false;
let instanceToken = '';

function writeAtomicJson(target, data) {
  const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, target);
}

function readPidRecord() {
  if (!fs.existsSync(PID_FILE)) return null;
  try {
    const rec = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
    if (!rec || !Number.isInteger(rec.pid) || rec.pid <= 0 || typeof rec.token !== 'string') return null;
    if (rec.script && path.resolve(rec.script).toLowerCase() !== path.resolve(__filename).toLowerCase()) return null;
    return rec;
  } catch (_) {
    return null;
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function scanOnce() {
  const nowMs = Date.now();
  const parsedMap = new Map();
  const parseOpts = { includeText: INCLUDE_TEXT };

  if (fs.existsSync(BRAIN_ROOT)) {
    let dirs = [];
    try { dirs = fs.readdirSync(BRAIN_ROOT, { withFileTypes: true }); } catch (_) { dirs = []; }

    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const convId = d.name;
      const tf = path.join(BRAIN_ROOT, convId, '.system_generated', 'logs', 'transcript.jsonl');
      let st;
      try { st = fs.statSync(tf); } catch (_) { continue; }
      if (nowMs - st.mtimeMs > ACTIVE_WINDOW_MS) {
        fileCache.delete(convId);
        continue;
      }

      const cached = fileCache.get(convId);
      let task;
      if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size &&
          cached.task && cached.task.state !== 'running' && cached.task.state !== 'attention') {
        task = { ...cached.task, subagents: [] };
      } else {
        try { task = parseTranscript(convId, tf, st.mtimeMs, nowMs, parseOpts); } catch (_) { task = null; }
        fileCache.set(convId, { mtimeMs: st.mtimeMs, size: st.size, task });
      }
      if (task) parsedMap.set(convId, task);
    }
  }

  const childIds = new Set();
  for (const task of parsedMap.values()) {
    if (!Array.isArray(task.childRefs) || task.childRefs.length === 0) continue;
    let subIndex = 0;
    for (const ref of task.childRefs) {
      const child = parsedMap.get(ref.id);
      if (!child) continue;
      childIds.add(ref.id);
      subIndex += 1;
      task.subagents.push({
        id: child.id,
        title: (INCLUDE_TEXT && ref.role) ? ref.role : ('子代理 #' + subIndex),
        model: child.model,
        stage: child.stage,
        state: child.state,
        elapsed: child.elapsed,
        speed: child.speed
      });
    }
    task.subagents = task.subagents.slice(-8);
  }

  const stateRank = { running: 0, attention: 1, error: 2, done: 3, idle: 4 };
  const tasks = [];
  for (const task of parsedMap.values()) {
    if (childIds.has(task.fullId)) continue;
    const { childRefs, fullId, ...clean } = task;
    tasks.push(clean);
  }

  tasks.sort((a, b) => {
    const ra = stateRank[a.state] ?? 9;
    const rb = stateRank[b.state] ?? 9;
    if (ra !== rb) return ra - rb;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  const snapshot = {
    schema: 'daozai.antigravity-monitor/1',
    updatedAt: nowMs,
    textMode: INCLUDE_TEXT ? 'included' : 'redacted',
    tasks: tasks.slice(0, 20)
  };
  writeAtomicJson(OUT_FILE, snapshot);
  return snapshot;
}

function isStopRequestedForMe() {
  if (!fs.existsSync(STOP_FILE)) return false;
  try {
    const req = JSON.parse(fs.readFileSync(STOP_FILE, 'utf8'));
    if (req && req.pid === process.pid && req.token === instanceToken) {
      try { fs.unlinkSync(STOP_FILE); } catch (_) {}
      return true;
    }
  } catch (_) { /* ignore malformed stop file */ }
  return false;
}

function cleanupOwnPid() {
  stopped = true;
  if (scanTimer) clearTimeout(scanTimer);
  if (stopTimer) clearInterval(stopTimer);
  const rec = readPidRecord();
  if (rec && rec.pid === process.pid && rec.token === instanceToken) {
    try { fs.unlinkSync(PID_FILE); } catch (_) {}
  }
}

function runDaemon() {
  const existing = readPidRecord();
  if (existing && isPidAlive(existing.pid)) {
    console.log(`桥接器已在运行 (PID ${existing.pid})。`);
    process.exit(0);
  }

  instanceToken = crypto.randomBytes(16).toString('hex');
  try { if (fs.existsSync(STOP_FILE)) fs.unlinkSync(STOP_FILE); } catch (_) {}
  writeAtomicJson(PID_FILE, {
    pid: process.pid,
    token: instanceToken,
    script: path.resolve(__filename),
    startedAt: Date.now(),
    includeText: INCLUDE_TEXT
  });

  const logLine = `${new Date().toISOString()} [bridge] started PID=${process.pid} textMode=${INCLUDE_TEXT ? 'included' : 'redacted'} out=${OUT_FILE}\n`;
  try { fs.appendFileSync(LOG_FILE, logLine); } catch (_) {}
  try { process.stdout.write(logLine); } catch (_) {}

  process.on('SIGINT', () => { cleanupOwnPid(); process.exit(0); });
  process.on('SIGTERM', () => { cleanupOwnPid(); process.exit(0); });

  const tick = () => {
    if (stopped || isStopRequestedForMe()) { cleanupOwnPid(); process.exit(0); }
    try { scanOnce(); } catch (err) {
      try { fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} [bridge] error: ${err?.message || err}\n`); } catch (_) {}
    }
    scanTimer = setTimeout(tick, INTERVAL_MS);
  };

  stopTimer = setInterval(() => {
    if (isStopRequestedForMe()) {
      try { fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} [bridge] stopped gracefully (PID=${process.pid})\n`); } catch (_) {}
      cleanupOwnPid();
      process.exit(0);
    }
  }, STOP_POLL_MS);

  tick();
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function copyPathToClipboard(text) {
  if (process.platform !== 'win32') return false;
  const r = spawnSync('clip.exe', [], { input: text, encoding: 'utf8', windowsHide: true });
  return r.status === 0;
}

function startBackground(includeText) {
  const existing = readPidRecord();
  if (existing && isPidAlive(existing.pid)) {
    console.log(`桥接器已在运行 (PID ${existing.pid})。`);
    return existing.pid;
  }
  const args = [__filename];
  if (includeText) args.push('--include-text');
  const logFd = fs.openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, args, {
    cwd: BASE_DIR,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', logFd, logFd]
  });
  child.unref();
  fs.closeSync(logFd);

  for (let i = 0; i < 20; i += 1) {
    sleepSync(250);
    const rec = readPidRecord();
    if (rec && rec.pid === child.pid && fs.existsSync(OUT_FILE)) {
      console.log(`已后台启动 Antigravity 桥接器 (PID ${child.pid}，隐私模式：${includeText ? '包含会话文字' : '默认仅状态与数字'})。`);
      return child.pid;
    }
  }
  console.log(`已拉起后台进程 (PID ${child.pid})，请查看 ${LOG_FILE}。`);
  return child.pid;
}

function stopBackground() {
  const rec = readPidRecord();
  if (!rec || !isPidAlive(rec.pid)) {
    try { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); } catch (_) {}
    console.log('桥接器当前未运行。');
    return;
  }
  // Safe self-termination handshake: only the exact process matching PID + token exits.
  writeAtomicJson(STOP_FILE, { pid: rec.pid, token: rec.token, requestedAt: Date.now() });
  console.log(`已向本目录桥接进程 (PID ${rec.pid}) 发送安全停止信号…`);
  for (let i = 0; i < 20; i += 1) {
    sleepSync(250);
    if (!isPidAlive(rec.pid)) {
      console.log('桥接器已安全退出。');
      return;
    }
  }
  console.log(`等待退出超时，请检查 ${LOG_FILE}。为避免误杀其它进程，脚本不会强制结束进程。`);
}

function showStatus() {
  const rec = readPidRecord();
  if (rec && isPidAlive(rec.pid)) {
    console.log(`运行中 (PID ${rec.pid}，模式：${rec.includeText ? '包含会话文字' : '默认仅状态与数字'})`);
    console.log(`快照文件：${OUT_FILE}`);
  } else {
    console.log('未运行');
  }
}

async function runSetup() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((res) => rl.question(q, res));
  console.log('Antigravity 任务监控桥接器首次配置');
  console.log('默认仅输出状态、步骤数、模型、上下文占比等必要数值，不包含提问和焦点文字。');
  const ans = await ask('是否允许快照包含截短后的会话标题与焦点文字？(y/N，默认 N)：');
  rl.close();
  const optInText = /^[Yy]/.test(String(ans || '').trim());
  startBackground(optInText);
  const copied = copyPathToClipboard(OUT_FILE);
  console.log('');
  console.log('请在岛仔「设置 → Antigravity 任务监控 → 授权数据源」选择以下文件：');
  console.log(`  ${OUT_FILE}`);
  if (copied) console.log('（已自动复制到剪贴板，在选文件窗口按 Ctrl+V 即可粘贴。）');
  console.log('');
  console.log('说明：默认不开启开机自启；关闭或卸载岛仔插件不会自动停掉桥接器。');
  console.log('如需停止请运行 stop-bridge.cmd（或 node bridge.js --stop），停止后可直接删除 progress.json。');
}

if (process.argv.includes('--once')) {
  const snap = scanOnce();
  console.log(`Scanned ${snap.tasks.length} task(s) [textMode=${snap.textMode}] -> ${OUT_FILE}`);
} else if (process.argv.includes('--start')) {
  startBackground(INCLUDE_TEXT);
} else if (process.argv.includes('--stop')) {
  stopBackground();
} else if (process.argv.includes('--status')) {
  showStatus();
} else if (process.argv.includes('--setup')) {
  runSetup();
} else {
  runDaemon();
}
