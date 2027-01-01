import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import { CareerOSApiClient } from './apiClient';
import { inspectGitRepository } from './gitInspector';
import { OfflineEventQueue, type QueuedDevEvent } from './queue';
import { redactText, shouldIgnorePath } from './secretFilter';

const TOKEN_SECRET_KEY = 'careeros.trackerToken';

function detectStack(rootPath: string): { primaryLanguage: string; languages: string[]; frameworks: string[] } {
  const langs = new Set<string>();
  const frameworks = new Set<string>();

  const pkgPath = path.join(rootPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    langs.add('JavaScript/TypeScript');
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      if (deps.react) frameworks.add('React');
      if (deps.next) frameworks.add('Next.js');
      if (deps.express) frameworks.add('Express');
      if (deps.typescript) langs.add('TypeScript');
      if (deps.tailwindcss) frameworks.add('Tailwind CSS');
      if (deps['drizzle-orm']) frameworks.add('Drizzle ORM');
    } catch {
      // ignore invalid package.json
    }
  }

  if (fs.existsSync(path.join(rootPath, 'requirements.txt')) || fs.existsSync(path.join(rootPath, 'pyproject.toml'))) {
    langs.add('Python');
    try {
      const req = fs.existsSync(path.join(rootPath, 'requirements.txt'))
        ? fs.readFileSync(path.join(rootPath, 'requirements.txt'), 'utf8').toLowerCase()
        : '';
      if (req.includes('fastapi')) frameworks.add('FastAPI');
      if (req.includes('django')) frameworks.add('Django');
      if (req.includes('flask')) frameworks.add('Flask');
      if (req.includes('torch') || req.includes('pytorch')) frameworks.add('PyTorch');
      if (req.includes('scikit')) frameworks.add('Scikit-learn');
    } catch {
      // ignore
    }
  }

  if (fs.existsSync(path.join(rootPath, 'pom.xml')) || fs.existsSync(path.join(rootPath, 'build.gradle'))) {
    langs.add('Java');
  }
  if (fs.existsSync(path.join(rootPath, 'CMakeLists.txt'))) {
    langs.add('C++');
  }

  const list = Array.from(langs);
  return { primaryLanguage: list[0] || 'General', languages: list, frameworks: Array.from(frameworks) };
}

function makeWorkspaceKey(rootPath: string, remoteUrl: string): string {
  const seed = remoteUrl ? `git:${remoteUrl}` : `path:${rootPath}`;
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 32);
}

function makeUid(prefix: string): string {
  return `${prefix}:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`;
}

export function activate(context: vscode.ExtensionContext): void {
  const queue = new OfflineEventQueue(context.globalState);
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'careeros.syncNow';
  statusBar.show();

  const api = new CareerOSApiClient(
    () => vscode.workspace.getConfiguration('careeros').get<string>('apiBaseUrl', 'https://localhost:3000'),
    async () => context.secrets.get(TOKEN_SECRET_KEY),
  );

  let paused = false;
  let lastActivityMs = Date.now();
  let accumulatedActiveMinutes = 0;
  let accumulatedIdleMinutes = 0;
  let lastBranch = '';
  const seenCommitShas = new Set<string>();
  let workspaceKey = '';
  let rootPath = '';
  let workspaceName = '';

  const updateStatusBar = (note?: string) => {
    const enabled = vscode.workspace.getConfiguration('careeros').get<boolean>('trackingEnabled', true);
    if (!enabled || paused) {
      statusBar.text = '$(debug-pause) CareerOS: Paused';
      statusBar.tooltip = 'Click to sync manually or run CareerOS: Resume Tracking';
      return;
    }
    const q = queue.size();
    statusBar.text = `$(pulse) CareerOS${q > 0 ? ` (${q} queued)` : note ? `: ${note}` : ': Live'}`;
    statusBar.tooltip = 'CareerOS 2.0 Automated Development Tracker';
  };

  const syncWorkspaceAndFlush = async () => {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
      statusBar.text = '$(circle-slash) CareerOS: No workspace';
      return;
    }
    const cfg = vscode.workspace.getConfiguration('careeros');
    if (!cfg.get<boolean>('trackingEnabled', true) || paused) {
      updateStatusBar();
      return;
    }

    rootPath = folders[0].uri.fsPath;
    workspaceName = folders[0].name;
    const git = await inspectGitRepository(rootPath);
    const stack = detectStack(rootPath);
    workspaceKey = makeWorkspaceKey(rootPath, git.remoteUrl);

    try {
      const wsRes = await api.syncWorkspace({
        workspaceKey,
        workspaceName,
        localPathLabel: path.basename(rootPath),
        primaryLanguage: stack.primaryLanguage,
        detectedLanguages: stack.languages,
        detectedFrameworks: stack.frameworks,
        gitRemoteUrl: git.remoteUrl,
        defaultBranch: git.defaultBranch,
        currentBranch: git.currentBranch,
        lastCommitSha: git.headSha,
        lastCommitMessage: git.headMessage,
        autoCreateIfMissing: cfg.get<boolean>('autoCreateProject', true),
      });

      if (wsRes.isPaused || !wsRes.trackingEnabled) {
        updateStatusBar('Remote Paused');
        return;
      }

      if (git.currentBranch && lastBranch && git.currentBranch !== lastBranch) {
        queue.enqueue({
          eventUid: `branch:${workspaceKey}:${git.currentBranch}:${Math.floor(Date.now() / 60000)}`,
          eventType: 'branch_changed',
          filePath: '',
          language: stack.primaryLanguage,
          branch: git.currentBranch,
          commitSha: git.headSha,
          commitMessage: '',
          linesAdded: 0,
          linesRemoved: 0,
          summary: `Switched branch from ${lastBranch} to ${git.currentBranch}`,
          activeMinutesDelta: 0,
          idleMinutesDelta: 0,
          occurredAt: new Date().toISOString(),
        });
      }
      lastBranch = git.currentBranch;

      for (const c of git.recentCommits) {
        if (!c.sha || seenCommitShas.has(c.sha)) continue;
        seenCommitShas.add(c.sha);
        queue.enqueue({
          eventUid: `commit:${workspaceKey}:${c.sha}`,
          eventType: 'git_commit',
          filePath: '',
          language: stack.primaryLanguage,
          branch: git.currentBranch,
          commitSha: c.sha,
          commitMessage: c.message,
          linesAdded: 0,
          linesRemoved: 0,
          summary: `Commit: ${c.message}`,
          activeMinutesDelta: 0,
          idleMinutesDelta: 0,
          occurredAt: c.authorDate || new Date().toISOString(),
        });
      }

      if (accumulatedActiveMinutes > 0 || accumulatedIdleMinutes > 0) {
        queue.enqueue({
          eventUid: makeUid('ping'),
          eventType: 'session_ping',
          filePath: '',
          language: stack.primaryLanguage,
          branch: git.currentBranch,
          commitSha: git.headSha,
          commitMessage: '',
          linesAdded: 0,
          linesRemoved: 0,
          summary: `Coding session (${accumulatedActiveMinutes}m active, ${accumulatedIdleMinutes}m idle)`,
          activeMinutesDelta: accumulatedActiveMinutes,
          idleMinutesDelta: accumulatedIdleMinutes,
          occurredAt: new Date().toISOString(),
        });
        accumulatedActiveMinutes = 0;
        accumulatedIdleMinutes = 0;
      }

      const batch = queue.peekBatch(100);
      if (batch.length > 0) {
        await api.pushEvents(workspaceKey, batch);
        queue.removeByUids(batch.map((b) => b.eventUid));
      }
      updateStatusBar('Synced');
    } catch {
      updateStatusBar('Offline (queued)');
    }
  };

  const enqueueFileEvent = (eventType: QueuedDevEvent['eventType'], uri: vscode.Uri) => {
    if (paused || !workspaceKey || !rootPath) return;
    if (!vscode.workspace.getConfiguration('careeros').get<boolean>('trackingEnabled', true)) return;
    const rel = path.relative(rootPath, uri.fsPath).replace(/\\/g, '/');
    if (shouldIgnorePath(rel)) return;
    lastActivityMs = Date.now();
    queue.enqueue({
      eventUid: makeUid(eventType),
      eventType,
      filePath: rel,
      language: path.extname(rel).replace('.', ''),
      branch: lastBranch,
      commitSha: '',
      commitMessage: '',
      linesAdded: 0,
      linesRemoved: 0,
      summary: `${eventType.replace(/_/g, ' ')}: ${rel}`,
      activeMinutesDelta: 0,
      idleMinutesDelta: 0,
      occurredAt: new Date().toISOString(),
    });
    updateStatusBar();
  };

  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  watcher.onDidCreate((uri) => enqueueFileEvent('file_created', uri));
  watcher.onDidChange((uri) => enqueueFileEvent('file_modified', uri));
  watcher.onDidDelete((uri) => enqueueFileEvent('file_deleted', uri));
  context.subscriptions.push(watcher);

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((ev) => {
      if (paused) return;
      if (ev.document.uri.scheme !== 'file') return;
      lastActivityMs = Date.now();
    }),
  );

  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection(() => {
      if (!paused) lastActivityMs = Date.now();
    }),
  );

  // 1-minute activity vs idle ticker
  const idleTicker = setInterval(() => {
    if (paused || !vscode.workspace.getConfiguration('careeros').get<boolean>('trackingEnabled', true)) return;
    const idleLimitMin = vscode.workspace.getConfiguration('careeros').get<number>('idleTimeoutMinutes', 5);
    const idleMs = Date.now() - lastActivityMs;
    if (idleMs <= idleLimitMin * 60_000 && vscode.window.state.focused) {
      accumulatedActiveMinutes += 1;
    } else {
      accumulatedIdleMinutes += 1;
    }
  }, 60_000);

  const syncSec = Math.max(30, vscode.workspace.getConfiguration('careeros').get<number>('syncIntervalSeconds', 60));
  const syncTicker = setInterval(() => {
    syncWorkspaceAndFlush().catch(() => {});
  }, syncSec * 1000);

  context.subscriptions.push(
    { dispose: () => clearInterval(idleTicker) },
    { dispose: () => clearInterval(syncTicker) },
    statusBar,
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('careeros.connectToken', async () => {
      const token = await vscode.window.showInputBox({
        prompt: 'Paste your CareerOS Tracker Token (starts with cos_trk_)',
        password: true,
        ignoreFocusOut: true,
      });
      if (!token || !token.startsWith('cos_trk_')) {
        vscode.window.showWarningMessage('Invalid token. Generate one inside CareerOS -> Development Activity.');
        return;
      }
      await context.secrets.store(TOKEN_SECRET_KEY, token.trim());
      vscode.window.showInformationMessage('CareerOS tracker token saved securely in VS Code SecretStorage.');
      await syncWorkspaceAndFlush();
    }),
    vscode.commands.registerCommand('careeros.pauseTracking', () => {
      paused = true;
      updateStatusBar();
      vscode.window.showInformationMessage('CareerOS tracking paused.');
    }),
    vscode.commands.registerCommand('careeros.resumeTracking', () => {
      paused = false;
      lastActivityMs = Date.now();
      updateStatusBar();
      vscode.window.showInformationMessage('CareerOS tracking resumed.');
    }),
    vscode.commands.registerCommand('careeros.syncNow', async () => {
      await syncWorkspaceAndFlush();
      vscode.window.showInformationMessage('CareerOS sync complete.');
    }),
    vscode.commands.registerCommand('careeros.analyzeWorkspace', async () => {
      if (!workspaceKey || !rootPath) {
        vscode.window.showWarningMessage('Open a workspace and sync it first.');
        return;
      }
      const confirm = await vscode.window.showInformationMessage(
        'Send redacted file paths and up to 10 active source snippets to CareerOS AI for evidence-based feature evaluation?',
        { modal: true },
        'Analyze Redacted Code',
      );
      if (confirm !== 'Analyze Redacted Code') return;

      const uris = await vscode.workspace.findFiles('**/*', '{**/node_modules/**,**/.git/**,**/dist/**,**/*.env*}', 120);
      const fileTree = uris
        .map((u) => path.relative(rootPath, u.fsPath).replace(/\\/g, '/'))
        .filter((rel) => !shouldIgnorePath(rel));

      const snippets: Array<{ path: string; content: string }> = [];
      for (const rel of fileTree.filter((f) => /\.(ts|tsx|js|jsx|py|java|cpp|sql)$/.test(f)).slice(0, 10)) {
        try {
          const full = path.join(rootPath, rel);
          const text = fs.readFileSync(full, 'utf8');
          snippets.push({ path: rel, content: redactText(text).slice(0, 4000) });
        } catch {
          // ignore unreadable files
        }
      }

      const git = await inspectGitRepository(rootPath);
      try {
        const res = await api.analyzeWorkspace({
          workspaceKey,
          commitSha: git.headSha,
          fileTree,
          codeSnippets: snippets,
          gitDiffSummary: git.diffStat,
        });
        vscode.window.showInformationMessage(
          `CareerOS AI analysis complete (${res.evidenceAdded} evaluations, ${res.secretsRedacted} secrets redacted).`,
        );
      } catch (err) {
        vscode.window.showErrorMessage(err instanceof Error ? err.message : 'CareerOS AI analysis failed.');
      }
    }),
  );

  // Initial sync on startup
  setTimeout(() => {
    syncWorkspaceAndFlush().catch(() => {});
  }, 2500);
}

export function deactivate(): void {
  // Timers & watchers disposed via context.subscriptions
}
