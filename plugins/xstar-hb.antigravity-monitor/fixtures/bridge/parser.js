'use strict';

const fs = require('node:fs');

const STALE_RUN_MS = 10 * 60 * 1000;
const STALE_THINK_MS = 6 * 60 * 1000;

const TOOL_STAGES = {
  run_command: 'command',
  edit_file: 'editing',
  write_file: 'editing',
  read_file: 'reading',
  search_web: 'searching',
  invoke_subagent: 'subagent',
  ask_question: 'waiting',
  run_workflow: 'workflow',
  manage_task: 'command'
};

const GENERIC_DIRS = new Set([
  'src', 'bridge', 'plugin', 'app', 'lib', 'dist', 'build', 'scripts', 'docs', 'tests', 'test'
]);

function parseArgVal(v) {
  if (typeof v !== 'string') return v;
  const trimmed = v.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
      (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    try { return JSON.parse(trimmed); } catch (_) { /* keep raw */ }
  }
  return v;
}

function cleanUserText(raw) {
  if (!raw) return '';
  const text = String(raw);
  const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(text);
  const body = (m ? m[1] : text)
    .replace(/@\[conversation:"([^"]+)"\]/gi, '$1 ')
    .replace(/@\[[^\]]+\]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return body.slice(0, 80);
}

function formatModel(raw) {
  if (!raw) return { model: '', effort: '', window: 1000000 };
  const s = String(raw).trim();
  let effort = '';
  const effMatch = /-(minimal|low|medium|high|max)$/i.exec(s);
  if (effMatch) effort = effMatch[1].toLowerCase();
  const base = effort ? s.slice(0, -effMatch[0].length) : s;
  const model = base
    .replace(/^gemini-4-neon/i, 'Gemini 4 Neon')
    .replace(/^gemini-4-hydrogen(-tiered)?/i, 'Gemini 4 Hydrogen')
    .replace(/^gemini-4-carbon/i, 'Gemini 4 Carbon')
    .replace(/^gemini-(\d+(?:\.\d+)?)-pro/i, 'Gemini $1 Pro')
    .replace(/^gemini-(\d+(?:\.\d+)?)-flash-lite/i, 'Gemini $1 Flash Lite')
    .replace(/^gemini-(\d+(?:\.\d+)?)-flash/i, 'Gemini $1 Flash')
    .replace(/^claude-/i, 'Claude ');
  const window = /claude/i.test(base) ? 200000 : 1000000;
  return { model, effort, window };
}

function inferProject(entries) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const calls = entries[i].tool_calls;
    if (!Array.isArray(calls)) continue;
    for (const tc of calls) {
      const args = tc && tc.args && typeof tc.args === 'object' ? tc.args : {};
      const candidate = parseArgVal(args.Path || args.Cwd || '');
      if (typeof candidate === 'string' && candidate.length > 3 && !/\.gemini/i.test(candidate)) {
        const norm = candidate.replace(/\\/g, '/').replace(/\/+$/, '');
        const parts = norm.split('/').filter(Boolean);
        if (parts.length >= 2) {
          const last = parts[parts.length - 1];
          const isFile = /^\./.test(last) || /\.[a-z0-9]{1,10}$/i.test(last);
          let idx = isFile ? parts.length - 2 : parts.length - 1;
          while (idx > 1 && GENERIC_DIRS.has(parts[idx].toLowerCase())) idx -= 1;
          const dir = parts[idx];
          if (dir && !/^[a-z]:$/i.test(dir)) return dir.slice(0, 32);
        }
      }
    }
  }
  return '';
}

function isPassiveTailEvent(e) {
  if (!e || typeof e !== 'object') return false;
  if (e.type !== 'SYSTEM_MESSAGE' && e.type !== 'CHECKPOINT') return false;
  const st = String(e.status || '').toUpperCase();
  return st !== 'RUNNING' && st !== 'ERROR' && st !== 'FAILED';
}

function parseTs(str) {
  if (!str) return 0;
  const ms = Date.parse(str);
  return Number.isFinite(ms) ? ms : 0;
}

function parseTranscriptText(convId, raw, mtimeMs, nowMs, options) {
  const includeText = Boolean(options && options.includeText);
  if (!raw || !raw.trim()) return null;

  const lines = raw.split(/\r?\n/);
  const entries = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) entries.push(parsed);
    } catch (_) { /* skip partial line */ }
  }
  if (entries.length === 0) return null;

  let firstTitle = '';
  let lastSubstantiveTitle = '';
  let lastTurnTitle = '';
  let lastTurnStartMs = 0;
  let lastTurnIdx = 0;
  let lastModelRaw = '';
  let lastFocus = '';
  let stepsInfo = null;
  let latestUsage = null;
  let prevStepTs = 0;
  let latestSpeed = null;
  let totalOutputInTurn = 0;

  const childMap = new Map();
  let pendingRoles = [];

  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    const ts = parseTs(e.created_at);

    if (e.type === 'USER_INPUT') {
      if (includeText) {
        const t = cleanUserText(e.content);
        if (t && !firstTitle) firstTitle = t;
        if (t) lastTurnTitle = t;
        if (t && t.length >= 12) lastSubstantiveTitle = t;
      }
      // New turn: always clear previous turn's steps, speed, focus, and output counters
      lastTurnStartMs = ts || mtimeMs;
      lastTurnIdx = i;
      lastFocus = '';
      stepsInfo = null;
      latestSpeed = null;
      totalOutputInTurn = 0;
      pendingRoles = [];
      prevStepTs = ts || 0;
    }

    if (e.model) lastModelRaw = e.model;

    if (e.type === 'PLANNER_RESPONSE') {
      const inp = Number(e.input_tokens) || 0;
      const cache = Number(e.cache_read_tokens) || 0;
      const out = Number(e.output_tokens) || 0;
      if (inp + cache + out > 0) {
        latestUsage = { input: inp, cacheRead: cache, output: out, total: inp + cache + out };
      }
      if (i >= lastTurnIdx && out > 0) {
        totalOutputInTurn += out;
        if (ts > 0 && prevStepTs > 0 && ts >= prevStepTs) {
          const dt = Math.max(1, (ts - prevStepTs) / 1000);
          if (dt <= 300) {
            const spd = Math.round((out / dt) * 10) / 10;
            if (spd > 0 && spd <= 500) latestSpeed = spd;
          }
        }
      }
      if (ts > 0) prevStepTs = ts;

      if (Array.isArray(e.tool_calls)) {
        for (const tc of e.tool_calls) {
          const name = tc && tc.name;
          const args = tc && tc.args && typeof tc.args === 'object' ? tc.args : {};
          if (name === 'update_focus') {
            if (includeText) {
              const f = parseArgVal(args.focus);
              if (typeof f === 'string' && f.trim()) lastFocus = f.trim().slice(0, 60);
            }
          } else if (name === 'update_steps') {
            const steps = parseArgVal(args.steps);
            if (Array.isArray(steps) && steps.length > 0) {
              const done = steps.filter(s => s && s.status === 'done').length;
              const cur = steps.find(s => s && s.status === 'in_progress');
              stepsInfo = {
                done,
                total: steps.length,
                current: (includeText && cur) ? String(cur.title || '').slice(0, 48) : ''
              };
            }
          } else if (name === 'invoke_subagent') {
            const role = includeText
              ? String(parseArgVal(args.Role) || parseArgVal(args.TypeName) || '').trim()
              : '';
            pendingRoles.push(role);
          }
        }
      }
    }

    if (e.type === 'GENERIC') {
      if (ts > 0) prevStepTs = ts;
      if (typeof e.content === 'string') {
        const subMatch = /Created the following subagent:\s*\{[^}]*"conversationId"\s*:\s*"([0-9a-f-]+)"/i.exec(e.content);
        if (subMatch) {
          const subId = subMatch[1];
          const role = pendingRoles.shift() || '';
          childMap.set(subId, { id: subId, role });
        }
      }
    }
  }

  const last = entries[entries.length - 1];
  // Ignore trailing passive system events (e.g. non-working SYSTEM_MESSAGE / CHECKPOINT after DONE)
  // within the current turn so terminal completion/error state is preserved.
  let effectiveIdx = entries.length - 1;
  while (effectiveIdx > lastTurnIdx && isPassiveTailEvent(entries[effectiveIdx])) {
    effectiveIdx -= 1;
  }
  const effective = entries[effectiveIdx];
  const lastTs = parseTs(last.created_at) || mtimeMs;
  const effectiveTs = parseTs(effective.created_at) || lastTs;
  const ageMs = Math.max(0, nowMs - Math.max(lastTs, mtimeMs));
  const effCalls = Array.isArray(effective.tool_calls) ? effective.tool_calls : [];
  const effCallNames = effCalls.map(t => t && t.name).filter(Boolean);

  // Determine final state of this turn: terminal DONE/ERROR response ALWAYS takes precedence
  // over earlier RUNNING tool records and trailing passive system events in the same turn.
  let state = 'idle';
  let stage = 'idle';

  const isTerminalDone = effective.type === 'PLANNER_RESPONSE' && effCalls.length === 0 && effective.status === 'DONE';
  const isTerminalError = effective.type === 'ERROR_MESSAGE' || effective.status === 'ERROR' || (effective.type === 'PLANNER_RESPONSE' && effective.status === 'FAILED');

  if (isTerminalDone) {
    state = 'done';
    stage = 'done';
  } else if (isTerminalError) {
    state = 'error';
    stage = 'error';
  } else if (effCallNames.includes('ask_question')) {
    if (ageMs < 30 * 60 * 1000) {
      state = 'attention';
      stage = 'waiting';
    } else {
      state = 'idle';
      stage = 'idle';
    }
  } else if (effective.status === 'RUNNING') {
    if (ageMs < STALE_RUN_MS) {
      state = 'running';
      stage = effCallNames.length > 0 ? (TOOL_STAGES[effCallNames[0]] || 'tool') : 'generating';
    } else {
      state = 'idle';
      stage = 'idle';
    }
  } else if (effective.type === 'PLANNER_RESPONSE' && effCalls.length > 0) {
    if (ageMs < STALE_RUN_MS) {
      state = 'running';
      stage = TOOL_STAGES[effCallNames[0]] || 'tool';
    } else {
      state = 'idle';
      stage = 'idle';
    }
  } else if (effective.type === 'USER_INPUT' || effective.type === 'GENERIC') {
    if (ageMs < STALE_THINK_MS) {
      state = 'running';
      stage = effective.type === 'USER_INPUT' ? 'thinking' : 'generating';
    } else {
      state = (effective.exit_code && effective.exit_code !== 0) ? 'error' : 'idle';
      stage = state === 'error' ? 'error' : 'idle';
    }
  }

  const modelInfo = formatModel(lastModelRaw);
  const contextPct = latestUsage && modelInfo.window > 0
    ? Math.min(100, Math.round((latestUsage.total / modelInfo.window) * 100))
    : null;

  const endRef = (state === 'running' || state === 'attention') ? nowMs : effectiveTs;
  const elapsed = lastTurnStartMs > 0 ? Math.max(0, Math.round((endRef - lastTurnStartMs) / 1000)) : 0;

  const safeId = String(convId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 8) || 'task';
  const title = includeText
    ? ((lastTurnTitle && lastTurnTitle.length >= 12 ? lastTurnTitle : (lastSubstantiveTitle || firstTitle || lastTurnTitle)) || ('会话 ' + safeId))
    : ('会话 ' + safeId);

  return {
    id: safeId,
    fullId: convId,
    title,
    focus: (includeText && (state === 'running' || state === 'attention')) ? (lastFocus || (stepsInfo && stepsInfo.current) || '') : '',
    steps: stepsInfo ? { done: stepsInfo.done, total: stepsInfo.total } : null,
    project: includeText ? inferProject(entries) : '',
    model: modelInfo.model,
    effort: modelInfo.effort,
    stage,
    state,
    context: contextPct,
    tokens: latestUsage ? { input: latestUsage.input + latestUsage.cacheRead, output: totalOutputInTurn } : null,
    speed: state === 'running' ? latestSpeed : null,
    elapsed,
    updatedAt: Math.round(Math.max(lastTs, mtimeMs)),
    childRefs: Array.from(childMap.values()),
    subagents: []
  };
}

function parseTranscript(convId, filePath, mtimeMs, nowMs, options) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return parseTranscriptText(convId, raw, mtimeMs, nowMs, options);
}

module.exports = { parseTranscript, parseTranscriptText };
