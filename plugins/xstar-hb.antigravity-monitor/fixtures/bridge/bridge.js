'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseTranscript } = require('./parser');

const HOME = os.homedir();
const BRAIN_ROOT = path.join(HOME, '.gemini', 'antigravity', 'brain');
const BASE_DIR = __dirname;
const OUT_FILE = path.join(BASE_DIR, 'progress.json');
const PID_FILE = path.join(BASE_DIR, 'bridge.pid');
const STOP_FILE = path.join(BASE_DIR, 'stop.request');

const INTERVAL_MS = 3000;
const ACTIVE_WINDOW_MS = 60 * 60 * 1000; // Keep conversations active within last 60 min

const fileCache = new Map();
let timer = null;
let stopped = false;

function writeAtomicJson(target, data) {
  const tmp = `${target}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, target);
}

function scanOnce() {
  const nowMs = Date.now();
  const parsedMap = new Map();

  if (fs.existsSync(BRAIN_ROOT)) {
    let dirs = [];
    try {
      dirs = fs.readdirSync(BRAIN_ROOT, { withFileTypes: true });
    } catch (_) {
      dirs = [];
    }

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
      if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
        // Re-evaluate age-dependent fields cheaply by reparsing only if running/attention or every 15s
        if (cached.task && cached.task.state !== 'running' && cached.task.state !== 'attention') {
          task = { ...cached.task, subagents: [] };
        } else {
          try { task = parseTranscript(convId, tf, st.mtimeMs, nowMs); } catch (_) { task = null; }
          fileCache.set(convId, { mtimeMs: st.mtimeMs, size: st.size, task });
        }
      } else {
        try { task = parseTranscript(convId, tf, st.mtimeMs, nowMs); } catch (_) { task = null; }
        fileCache.set(convId, { mtimeMs: st.mtimeMs, size: st.size, task });
      }
      if (task) parsedMap.set(convId, task);
    }
  }

  // Link child subagents under their parent conversation
  const childIds = new Set();
  for (const task of parsedMap.values()) {
    if (!Array.isArray(task.childRefs) || task.childRefs.length === 0) continue;
    for (const ref of task.childRefs) {
      const child = parsedMap.get(ref.id);
      if (child) {
        childIds.add(ref.id);
        task.subagents.push({
          id: child.id,
          title: ref.role || child.title,
          model: child.model,
          stage: child.stage,
          state: child.state,
          elapsed: child.elapsed,
          speed: child.speed
        });
      }
    }
    task.subagents = task.subagents.slice(-8);
  }

  const stateRank = { running: 0, attention: 1, error: 2, done: 3, idle: 4 };
  const tasks = [];
  for (const task of parsedMap.values()) {
    if (childIds.has(task.id)) continue;
    const { childRefs, ...clean } = task;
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
    tasks: tasks.slice(0, 20)
  };
  writeAtomicJson(OUT_FILE, snapshot);
  return snapshot;
}

function checkStop() {
  if (!fs.existsSync(STOP_FILE)) return false;
  try { fs.unlinkSync(STOP_FILE); } catch (_) {}
  return true;
}

function cleanup() {
  stopped = true;
  if (timer) clearTimeout(timer);
  try {
    if (fs.existsSync(PID_FILE) && String(fs.readFileSync(PID_FILE, 'utf8')).trim() === String(process.pid)) {
      fs.unlinkSync(PID_FILE);
    }
  } catch (_) {}
}

function loop() {
  if (stopped || checkStop()) { cleanup(); process.exit(0); }
  try { scanOnce(); } catch (err) {
    console.error(`${new Date().toISOString()} [antigravity-bridge] error:`, err?.message || err);
  }
  timer = setTimeout(loop, INTERVAL_MS);
}

process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

if (process.argv.includes('--once')) {
  const snap = scanOnce();
  console.log(`Scanned ${snap.tasks.length} active Antigravity task(s) -> ${OUT_FILE}`);
  process.exit(0);
} else {
  try { if (fs.existsSync(STOP_FILE)) fs.unlinkSync(STOP_FILE); } catch (_) {}
  fs.writeFileSync(PID_FILE, String(process.pid), 'ascii');
  console.log(`${new Date().toISOString()} [antigravity-bridge] started PID=${process.pid} out=${OUT_FILE}`);
  loop();
}
