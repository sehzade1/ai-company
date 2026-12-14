#!/usr/bin/env node
// Conflict guard (PreToolUse hook for Edit|Write|NotebookEdit).
// If ANOTHER Claude Code session has been working in the same project in the last
// RECENT_MIN minutes, ask the user before this session writes there.
// It never blocks on its own failure: any error -> silent allow.
//
// Test by hand:  echo {"session_id":"x","tool_input":{"file_path":"D:\\Projects\\knmaster\\a.txt"}} | node guard.mjs
// Turn off for one session:  set COMPANY_GUARD=off

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const RECENT_MIN = Number(process.env.COMPANY_GUARD_MINUTES) > 0 ? Number(process.env.COMPANY_GUARD_MINUTES) : 20;
const PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const TAIL = 1024 * 1024;

function winPath(p) {
  p = p.replace(/\\\\/g, '\\');
  const m = /^\/([a-zA-Z])(?:\/|$)(.*)$/.exec(p);
  if (m) p = m[1].toUpperCase() + ':\\' + m[2].replace(/\//g, '\\');
  return p.replace(/[\\/]+$/, '');
}
const norm = (p) => path.resolve(p).toLowerCase().replace(/[\\/]+$/, '');
const under = (child, root) => { const c = norm(child), r = norm(root); return c === r || c.startsWith(r + path.sep); };

function projectRoot(file) {
  let d = path.dirname(path.resolve(file));
  for (let probe = d; ; ) {
    if (fs.existsSync(path.join(probe, '.git'))) return { root: probe, git: true };
    const up = path.dirname(probe);
    if (up === probe) break;
    probe = up;
  }
  return { root: d, git: false };
}

function readTail(file, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const len = Math.min(size, fs.fstatSync(fd).size);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, fs.fstatSync(fd).size - len);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}

function recentSessions(ownId) {
  const since = Date.now() - RECENT_MIN * 60000;
  const out = [];
  for (const dir of fs.readdirSync(PROJECTS, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const full = path.join(PROJECTS, dir.name);
    for (const f of fs.readdirSync(full)) {
      if (!f.endsWith('.jsonl')) continue;
      const id = f.slice(0, -6);
      if (id === ownId) continue;
      const fp = path.join(full, f);
      const st = fs.statSync(fp);
      if (st.mtimeMs < since) continue;
      out.push({ id, file: fp, mtime: st.mtime });
    }
  }
  return out;
}

function activityIn(session, root, git) {
  const tail = readTail(session.file, TAIL);
  // Only look at records written inside the time window
  const since = Date.now() - RECENT_MIN * 60000;
  const hits = [];
  for (const line of tail.split('\n')) {
    const ts = /"timestamp":"([^"]+)"/.exec(line);
    if (!ts || Date.parse(ts[1]) < since) continue;
    for (const m of line.matchAll(/"(?:cwd|file_path|notebook_path)":"((?:[^"\\]|\\.)*)"/g)) {
      const p = winPath(m[1]);
      const inside = git ? under(p, root) : (norm(p) === norm(root) || norm(path.dirname(p)) === norm(root));
      if (inside) hits.push(p);
    }
  }
  return hits;
}

async function main() {
  if ((process.env.COMPANY_GUARD || '').toLowerCase() === 'off') return;
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw || '{}');
  const file = input.tool_input?.file_path || input.tool_input?.notebook_path;
  if (!file) return;
  const abs = path.resolve(input.cwd || process.cwd(), file);
  // Scratch/temp and Claude's own memory/session files are never project work
  if (under(abs, os.tmpdir()) || under(abs, PROJECTS)) return;

  const { root, git } = projectRoot(abs);
  const others = [];
  for (const s of recentSessions(input.session_id)) {
    if (activityIn(s, root, git).length) others.push(s);
  }
  if (!others.length) return;

  const list = others.map((s) => `${s.id.slice(0, 8)} (son hareket ${s.mtime.toTimeString().slice(0, 5)})`).join(', ');
  const reason = `Çakışma koruması: ${root} içinde son ${RECENT_MIN} dakikada başka bir Claude oturumu çalıştı: ${list}. ` +
    `İki oturum aynı dosyalara yazarsa birbirinin işini ezebilir. Bu oturumun yazmasına izin veriyor musun?`;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: reason },
  }));
}

main().catch(() => {}).finally(() => process.exit(0));
