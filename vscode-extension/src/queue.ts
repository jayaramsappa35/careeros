import type * as vscode from 'vscode';

export interface QueuedDevEvent {
  eventUid: string;
  eventType:
    | 'file_created'
    | 'file_modified'
    | 'file_deleted'
    | 'file_renamed'
    | 'git_commit'
    | 'branch_changed'
    | 'test_run'
    | 'session_ping'
    | 'folder_changed';
  filePath: string;
  language: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  linesAdded: number;
  linesRemoved: number;
  summary: string;
  activeMinutesDelta: number;
  idleMinutesDelta: number;
  occurredAt: string;
}

const QUEUE_KEY = 'careeros.offlineEventQueue.v1';
const MAX_QUEUE_SIZE = 500;

export class OfflineEventQueue {
  private items: QueuedDevEvent[] = [];

  constructor(private readonly state: vscode.Memento) {
    const saved = state.get<QueuedDevEvent[]>(QUEUE_KEY, []);
    this.items = Array.isArray(saved) ? saved : [];
  }

  enqueue(event: QueuedDevEvent): void {
    if (this.items.some((i) => i.eventUid === event.eventUid)) return;
    this.items.push(event);
    if (this.items.length > MAX_QUEUE_SIZE) {
      this.items = this.items.slice(-MAX_QUEUE_SIZE);
    }
    this.persist();
  }

  peekBatch(limit = 100): QueuedDevEvent[] {
    return this.items.slice(0, limit);
  }

  removeByUids(uids: string[]): void {
    const set = new Set(uids);
    this.items = this.items.filter((i) => !set.has(i.eventUid));
    this.persist();
  }

  size(): number {
    return this.items.length;
  }

  private persist(): void {
    this.state.update(QUEUE_KEY, this.items).then(undefined, () => {});
  }
}
