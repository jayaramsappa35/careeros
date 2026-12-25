export interface GithubBuildStep {
  jobName: string;
  name: string;
  status: string;
  conclusion: string;
  number: number;
  durationSeconds: number | null;
}

export interface GithubBuildEvent {
  id: string;
  deliveryId: string;
  eventType: string;
  source: string;
  repoFullName: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  actor: string;
  workflowName: string;
  runNumber: number | null;
  runId: string;
  status: string;
  conclusion: string;
  durationSeconds: number | null;
  htmlUrl: string;
  steps: GithubBuildStep[];
  createdAt: string;
}

export interface GithubSyncConfig {
  repoOwner: string;
  repoName: string;
  branch: string;
  autoSyncEnabled: boolean;
  pollIntervalMinutes: number;
  webhookToken: string;
  hasWebhookSecret: boolean;
  hasAccessToken: boolean;
  lastCommitSha: string;
  lastCommitMessage: string;
  lastCommitAuthor: string;
  lastCommitUrl: string;
  lastCommitAt: string | null;
  lastBuildStatus: string;
  lastBuildName: string;
  lastBuildUrl: string;
  lastBuildSteps: GithubBuildStep[];
  lastEventSource: string;
  lastSyncedAt: string | null;
  lastError: string;
}

export interface GithubSyncStatusResponse {
  config: GithubSyncConfig;
  events: GithubBuildEvent[];
  suggestedRepository: string;
  syncWarning?: string;
}

export function safeGithubExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' || parsed.hostname.endsWith('.github.com'))
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatDurationCompact(seconds?: number | null): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

export function formatBuildTimestamp(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
