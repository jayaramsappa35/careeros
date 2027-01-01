import type { QueuedDevEvent } from './queue';

export interface WorkspaceSyncPayload {
  workspaceKey: string;
  workspaceName: string;
  localPathLabel: string;
  primaryLanguage: string;
  detectedLanguages: string[];
  detectedFrameworks: string[];
  gitRemoteUrl: string;
  defaultBranch: string;
  currentBranch: string;
  lastCommitSha: string;
  lastCommitMessage: string;
  autoCreateIfMissing: boolean;
}

export class CareerOSApiClient {
  constructor(
    private getBaseUrl: () => string,
    private getToken: () => Promise<string | undefined>,
  ) {}

  private async postJson<T>(path: string, body: unknown): Promise<T> {
    const base = this.getBaseUrl().replace(/\/+$/, '');
    const token = await this.getToken();
    if (!token) {
      throw new Error('CareerOS tracker token not configured. Run "CareerOS: Set Tracker Token".');
    }

    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CareerOS-Tracker-Token': token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`CareerOS API ${res.status}: ${text.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  }

  syncWorkspace(payload: WorkspaceSyncPayload) {
    return this.postJson<{
      projectId: string;
      createdProject: boolean;
      trackingEnabled: boolean;
      isPaused: boolean;
      aiCodeConsent: boolean;
    }>('/api/v1/dev-tracker/workspace/sync', payload);
  }

  pushEvents(workspaceKey: string, events: QueuedDevEvent[]) {
    return this.postJson<{ accepted: number; skipped: number; paused: boolean }>(
      '/api/v1/dev-tracker/events',
      { workspaceKey, events },
    );
  }

  analyzeWorkspace(payload: {
    workspaceKey: string;
    commitSha: string;
    fileTree: string[];
    codeSnippets: Array<{ path: string; content: string }>;
    gitDiffSummary: string;
  }) {
    return this.postJson<{ evidenceAdded: number; secretsRedacted: number }>(
      '/api/v1/dev-tracker/analyze',
      payload,
    );
  }
}
