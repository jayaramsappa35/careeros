import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { redactText } from './secretFilter';

const execFileAsync = promisify(execFile);

export interface GitSnapshot {
  isRepo: boolean;
  remoteUrl: string;
  currentBranch: string;
  defaultBranch: string;
  headSha: string;
  headMessage: string;
  recentCommits: Array<{ sha: string; message: string; authorDate: string }>;
  diffStat: string;
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', args, { cwd, timeout: 5000, maxBuffer: 1024 * 1024 });
    return stdout.trim();
  } catch {
    return '';
  }
}

export async function inspectGitRepository(rootPath: string): Promise<GitSnapshot> {
  const inside = await runGit(rootPath, ['rev-parse', '--is-inside-work-tree']);
  if (inside !== 'true') {
    return {
      isRepo: false,
      remoteUrl: '',
      currentBranch: '',
      defaultBranch: 'main',
      headSha: '',
      headMessage: '',
      recentCommits: [],
      diffStat: '',
    };
  }

  const [remoteUrl, currentBranch, headLine, logRaw, diffStat] = await Promise.all([
    runGit(rootPath, ['config', '--get', 'remote.origin.url']),
    runGit(rootPath, ['rev-parse', '--abbrev-ref', 'HEAD']),
    runGit(rootPath, ['log', '-1', '--pretty=%H|%s']),
    runGit(rootPath, ['log', '-5', '--pretty=%H|%aI|%s']),
    runGit(rootPath, ['diff', '--stat', 'HEAD~1..HEAD']),
  ]);

  const [headSha = '', headMessage = ''] = headLine.split('|');
  const recentCommits = logRaw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [sha = '', authorDate = '', ...rest] = line.split('|');
      return {
        sha,
        authorDate,
        message: redactText(rest.join('|')),
      };
    });

  return {
    isRepo: true,
    remoteUrl,
    currentBranch: currentBranch || 'main',
    defaultBranch: currentBranch || 'main',
    headSha,
    headMessage: redactText(headMessage),
    recentCommits,
    diffStat: redactText(diffStat).slice(0, 4000),
  };
}
