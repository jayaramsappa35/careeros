/**
 * Generates the zero-dependency standalone Laptop Auto-Watcher script
 * (`careeros-watcher.mjs`) so users can automatically track coding activity
 * across ANY editor or application on Windows, macOS, or Linux:
 * VS Code, Cursor, PyCharm, IntelliJ, Android Studio, Windsurf, Neovim, CLI Git.
 *
 * Security:
 * - Contains NO secrets or tokens. The user supplies their personal scoped
 *   tracker token via CAREEROS_TOKEN env var or interactive CLI flag.
 * - Excludes .env*, node_modules/, .git/, dist/, build/, *.pem, *.key automatically.
 * - Never uploads raw source code — only metadata, language, branch, commit SHA,
 *   and active/idle coding minutes.
 * - Queues events locally when offline and flushes automatically when online.
 */
export function buildLaptopWatcherScript(defaultServerUrl: string): string {
  const safeBase = (defaultServerUrl || 'http://localhost:3000').replace(/\/+$/, '');
  return `#!/usr/bin/env node
/**
 * CareerOS Universal Laptop Coding Auto-Watcher (Zero Dependencies)
 * Works with: VS Code, Cursor, PyCharm, IntelliJ, Android Studio, Windsurf, Neovim & CLI Git.
 *
 * Quick Start:
 *   export CAREEROS_URL="${safeBase}"
 *   export CAREEROS_TOKEN="cos_trk_YOUR_TOKEN_HERE"
 *   node careeros-watcher.mjs /path/to/your/project
 *
 * Windows PowerShell:
 *   $env:CAREEROS_URL="${safeBase}"
 *   $env:CAREEROS_TOKEN="cos_trk_YOUR_TOKEN_HERE"
 *   node careeros-watcher.mjs "C:\\Users\\You\\Projects\\my-app"
 *
 * Multiple folders? Pass them all:
 *   node careeros-watcher.mjs ./project-a ./project-b
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const API_BASE = (process.env.CAREEROS_URL || '${safeBase}').replace(/\\/+$/, '');
const TOKEN = (process.env.CAREEROS_TOKEN || '').trim();
const QUEUE_FILE = path.join(os.homedir(), '.careeros-watcher-queue.json');
const SYNC_INTERVAL_MS = 60_000;
const IDLE_THRESHOLD_MS = 5 * 60_000;

const WATCH_DIRS = process.argv.slice(2).map((p) => path.resolve(p)).filter((p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
});

if (!TOKEN) {
  console.error('ERROR: Set CAREEROS_TOKEN to your scoped token from CareerOS -> Development Activity -> Laptop & VS Code.');
  process.exit(1);
}
if (WATCH_DIRS.length === 0) {
  WATCH_DIRS.push(process.cwd());
}

const IGNORE_RX = /(^|[\\\\/])(node_modules|\\.git|dist|build|coverage|\\.next|\\.venv|venv|__pycache__|target)([\\\\/]|$)|\\.env|\\.(pem|key|p12|pfx|keystore|sqlite|db|log)$/i;

const EXT_LANG = {
  '.ts': 'TypeScript', '.tsx': 'TypeScript', '.js': 'JavaScript', '.jsx': 'JavaScript',
  '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.py': 'Python', '.java': 'Java',
  '.kt': 'Kotlin', '.cpp': 'C++', '.cc': 'C++', '.c': 'C', '.h': 'C/C++',
  '.go': 'Go', '.rs': 'Rust', '.sql': 'SQL', '.css': 'CSS', '.html': 'HTML',
  '.json': 'JSON', '.md': 'Markdown', '.yml': 'YAML', '.yaml': 'YAML',
};

function loadQueue() {
  try {
    if (fs.existsSync(QUEUE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {}
  return [];
}

function saveQueue(items) {
  try {
    fs.writeFileSync(QUEUE_FILE, JSON.stringify(items.slice(-500), null, 2));
  } catch {}
}

let queue = loadQueue();

function gitCmd(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000 }).toString('utf8').trim();
  } catch {
    return '';
  }
}

function inspectGit(root) {
  const remoteUrl = gitCmd(root, ['config', '--get', 'remote.origin.url']);
  const currentBranch = gitCmd(root, ['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
  const headSha = gitCmd(root, ['rev-parse', 'HEAD']);
  const headMessage = gitCmd(root, ['log', '-1', '--pretty=%s']).slice(0, 300);
  return { remoteUrl, currentBranch, headSha, headMessage };
}

function makeWorkspaceKey(root, remoteUrl) {
  const seed = remoteUrl ? 'git:' + remoteUrl : 'path:' + root;
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 32);
}

function detectLanguages(root) {
  const langs = new Set();
  if (fs.existsSync(path.join(root, 'package.json'))) langs.add('JavaScript/TypeScript');
  if (fs.existsSync(path.join(root, 'tsconfig.json'))) langs.add('TypeScript');
  if (fs.existsSync(path.join(root, 'requirements.txt')) || fs.existsSync(path.join(root, 'pyproject.toml'))) langs.add('Python');
  if (fs.existsSync(path.join(root, 'pom.xml')) || fs.existsSync(path.join(root, 'build.gradle'))) langs.add('Java/Kotlin');
  if (fs.existsSync(path.join(root, 'Cargo.toml'))) langs.add('Rust');
  if (fs.existsSync(path.join(root, 'go.mod'))) langs.add('Go');
  const list = Array.from(langs);
  return { primaryLanguage: list[0] || 'General', languages: list };
}

async function postJson(endpoint, body) {
  const res = await fetch(API_BASE + endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CareerOS-Tracker-Token': TOKEN,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    throw new Error('HTTP ' + res.status);
  }
  return res.json();
}

const watchers = WATCH_DIRS.map((root) => {
  const git = inspectGit(root);
  const key = makeWorkspaceKey(root, git.remoteUrl);
  const name = path.basename(root);
  const stack = detectLanguages(root);
  return {
    root,
    name,
    key,
    stack,
    lastActivityMs: 0,
    lastCommitSha: git.headSha,
    lastBranch: git.currentBranch,
    pendingFiles: new Set(),
    activeMinutes: 0,
    idleMinutes: 0,
    synced: false,
  };
});

function enqueue(workspaceKey, ev) {
  queue.push({ workspaceKey, ev });
  saveQueue(queue);
}

for (const w of watchers) {
  console.log('[CareerOS] Watching:', w.root, '(' + w.stack.primaryLanguage + ')');
  try {
    fs.watch(w.root, { recursive: true }, (_type, rawName) => {
      if (!rawName) return;
      const rel = String(rawName).replace(/\\\\/g, '/');
      if (IGNORE_RX.test(rel)) return;
      w.lastActivityMs = Date.now();
      w.pendingFiles.add(rel);
      const ext = path.extname(rel).toLowerCase();
      const lang = EXT_LANG[ext] || w.stack.primaryLanguage;
      if (w.pendingFiles.size <= 12) {
        enqueue(w.key, {
          eventUid: 'watch:' + w.key + ':' + crypto.createHash('sha1').update(rel + Math.floor(Date.now() / 60_000)).digest('hex').slice(0, 14),
          eventType: 'file_modified',
          filePath: rel.slice(0, 380),
          language: lang,
          branch: w.lastBranch,
          summary: 'Edited ' + path.basename(rel),
          activeMinutesDelta: 0,
          idleMinutesDelta: 0,
          occurredAt: new Date().toISOString(),
        });
      }
    });
  } catch (err) {
    console.warn('[CareerOS] Could not recursively watch', w.root, err.message);
  }
}

async function syncAll() {
  const now = Date.now();
  for (const w of watchers) {
    const git = inspectGit(w.root);
    if (git.headSha && w.lastCommitSha && git.headSha !== w.lastCommitSha) {
      enqueue(w.key, {
        eventUid: 'commit:' + w.key + ':' + git.headSha,
        eventType: 'git_commit',
        filePath: '',
        language: w.stack.primaryLanguage,
        branch: git.currentBranch,
        commitSha: git.headSha,
        commitMessage: git.headMessage,
        summary: git.headMessage || ('Commit ' + git.headSha.slice(0, 7)),
        activeMinutesDelta: 1,
        idleMinutesDelta: 0,
        occurredAt: new Date().toISOString(),
      });
    }
    if (git.currentBranch && w.lastBranch && git.currentBranch !== w.lastBranch) {
      enqueue(w.key, {
        eventUid: 'branch:' + w.key + ':' + git.currentBranch + ':' + Math.floor(now / 60_000),
        eventType: 'branch_changed',
        filePath: '',
        language: w.stack.primaryLanguage,
        branch: git.currentBranch,
        commitSha: git.headSha,
        summary: 'Switched branch to ' + git.currentBranch,
        activeMinutesDelta: 0,
        idleMinutesDelta: 0,
        occurredAt: new Date().toISOString(),
      });
    }
    w.lastCommitSha = git.headSha;
    w.lastBranch = git.currentBranch;

    if (w.lastActivityMs > 0 && now - w.lastActivityMs <= IDLE_THRESHOLD_MS) {
      w.activeMinutes += 1;
    } else if (w.lastActivityMs > 0) {
      w.idleMinutes += 1;
    }

    if (w.activeMinutes > 0 || w.pendingFiles.size > 0) {
      enqueue(w.key, {
        eventUid: 'ping:' + w.key + ':' + Math.floor(now / 60_000),
        eventType: 'session_ping',
        filePath: '',
        language: w.stack.primaryLanguage,
        branch: git.currentBranch,
        commitSha: git.headSha,
        summary: 'Laptop coding activity (' + w.activeMinutes + 'm active)',
        activeMinutesDelta: Math.min(60, w.activeMinutes),
        idleMinutesDelta: Math.min(60, w.idleMinutes),
        occurredAt: new Date().toISOString(),
      });
      w.activeMinutes = 0;
      w.idleMinutes = 0;
      w.pendingFiles.clear();
    }

    try {
      await postJson('/api/v1/dev-tracker/workspace/sync', {
        workspaceKey: w.key,
        workspaceName: w.name,
        localPathLabel: path.basename(w.root),
        primaryLanguage: w.stack.primaryLanguage,
        detectedLanguages: w.stack.languages,
        detectedFrameworks: [],
        gitRemoteUrl: git.remoteUrl,
        defaultBranch: git.currentBranch || 'main',
        currentBranch: git.currentBranch || 'main',
        lastCommitSha: git.headSha,
        lastCommitMessage: git.headMessage,
        autoCreateIfMissing: true,
      });
      w.synced = true;
    } catch (err) {
      // Offline — keep queued locally until connectivity returns
      w.synced = false;
    }
  }

  if (queue.length === 0) return;

  // Group queued events by workspaceKey and flush
  const byKey = new Map();
  for (const item of queue) {
    const arr = byKey.get(item.workspaceKey) || [];
    arr.push(item.ev);
    byKey.set(item.workspaceKey, arr);
  }

  const remaining = [];
  let sentCount = 0;
  for (const [workspaceKey, events] of byKey.entries()) {
    try {
      const chunks = [];
      for (let i = 0; i < events.length; i += 100) chunks.push(events.slice(i, i + 100));
      for (const chunk of chunks) {
        await postJson('/api/v1/dev-tracker/events', { workspaceKey, events: chunk });
        sentCount += chunk.length;
      }
    } catch {
      for (const ev of events) remaining.push({ workspaceKey, ev });
    }
  }
  queue = remaining;
  saveQueue(queue);
  if (sentCount > 0) {
    console.log('[CareerOS] Synced', sentCount, 'event(s)' + (queue.length ? ' (' + queue.length + ' queued)' : ''));
  } else if (queue.length > 0) {
    console.log('[CareerOS] Offline —', queue.length, 'event(s) saved locally and waiting to sync.');
  }
}

console.log('[CareerOS] Connected to', API_BASE, '· Syncing every 60s (offline queue enabled). Press Ctrl+C to stop.');
syncAll();
setInterval(syncAll, SYNC_INTERVAL_MS);
`;
}
