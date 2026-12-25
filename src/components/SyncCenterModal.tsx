import { AlertTriangle, CheckCircle2, CloudOff, Paperclip, RefreshCw, Trash2 } from 'lucide-react';
import { useSync } from '../context/SyncContext.tsx';
import { Modal, PrimaryButton, SecondaryButton, formatShortDate } from './ui/Primitives.tsx';

function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function SyncCenterModal() {
  const {
    isOnline,
    syncStatus,
    mutations,
    pendingFiles,
    conflicts,
    lastSyncedAt,
    panelOpen,
    closePanel,
    syncNow,
    retryFailed,
    removeMutation,
    removePendingFile,
    resolveConflictItem,
  } = useSync();

  const statusLabel =
    syncStatus === 'syncing'
      ? 'Syncing…'
      : syncStatus === 'offline'
      ? 'Offline'
      : syncStatus === 'failed'
      ? 'Sync Needs Attention'
      : syncStatus === 'synced'
      ? 'Synced'
      : 'Online';

  return (
    <Modal
      open={panelOpen}
      onClose={closePanel}
      title="Offline Storage & Sync"
      subtitle="All offline edits and file attachments stay stored privately in IndexedDB until synchronized."
      wide
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4">
          <div className="flex items-center gap-3">
            {syncStatus === 'offline' ? (
              <CloudOff className="w-5 h-5 text-[#FF7A3D]" />
            ) : syncStatus === 'failed' ? (
              <AlertTriangle className="w-5 h-5 text-[#FF7A3D]" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-[#3E6E00] dark:text-[#B9FF62]" />
            )}
            <div>
              <div className="text-sm font-semibold">{statusLabel}</div>
              <div className="text-xs text-[#6E7A70] tabular-nums">
                {lastSyncedAt
                  ? `Last synced ${new Date(lastSyncedAt).toLocaleString()}`
                  : 'Waiting for first sync'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {(mutations.some((m) => m.status === 'failed') ||
              pendingFiles.some((f) => f.status === 'failed')) && (
              <SecondaryButton type="button" onClick={retryFailed} disabled={!isOnline}>
                Retry Failed
              </SecondaryButton>
            )}
            <PrimaryButton type="button" onClick={syncNow} disabled={!isOnline || syncStatus === 'syncing'}>
              <RefreshCw className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              <span>Sync Now</span>
            </PrimaryButton>
          </div>
        </div>

        {conflicts.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold text-[#D15115] dark:text-[#FF7A3D]">
              Conflicts Requiring Your Decision ({conflicts.length})
            </h4>
            {conflicts.map((c) => (
              <div
                key={c.clientMutationId}
                className="rounded-xl border border-[#FF7A3D]/40 bg-[#FF7A3D]/8 p-4 space-y-3"
              >
                <div>
                  <div className="text-sm font-semibold">{c.label}</div>
                  <div className="text-xs text-[#6E7A70]">
                    {c.entityType} · detected {formatShortDate(c.detectedAt)}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] p-3">
                    <div className="font-semibold mb-1">Your Offline Edit</div>
                    <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-[#4D584F] dark:text-[#A4AEA6] max-h-28 overflow-auto">
                      {JSON.stringify(c.localPayload, null, 2)}
                    </pre>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] p-3">
                    <div className="font-semibold mb-1">Server Version</div>
                    <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-[#4D584F] dark:text-[#A4AEA6] max-h-28 overflow-auto">
                      {JSON.stringify(c.serverRecord, null, 2)}
                    </pre>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <SecondaryButton type="button" onClick={() => resolveConflictItem(c, 'keep_server')}>
                    Keep Server
                  </SecondaryButton>
                  <PrimaryButton type="button" onClick={() => resolveConflictItem(c, 'keep_local')}>
                    Keep Mine
                  </PrimaryButton>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-[#4D584F] dark:text-[#A4AEA6]">
            Pending Changes ({mutations.length})
          </h4>
          {mutations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DBD3] dark:border-[#28302A] py-5 text-center text-xs text-[#6E7A70]">
              No pending offline changes. Everything is saved on the server.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {mutations.map((m) => (
                <div
                  key={m.clientMutationId}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">
                      {m.method} · {m.label}
                    </div>
                    <div className="text-[11px] text-[#6E7A70] tabular-nums">
                      {m.entityType} · {m.status}
                      {m.errorMessage ? ` · ${m.errorMessage}` : ''}
                    </div>
                  </div>
                  {m.id !== undefined && (
                    <button
                      type="button"
                      onClick={() => removeMutation(m.id!)}
                      aria-label={`Discard queued item ${m.label}`}
                      className="p-2 rounded-lg text-[#6E7A70] hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-[#4D584F] dark:text-[#A4AEA6]">
            Pending File Uploads ({pendingFiles.length})
          </h4>
          {pendingFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DBD3] dark:border-[#28302A] py-4 text-center text-xs text-[#6E7A70]">
              No offline attachments waiting to upload.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {pendingFiles.map((f) => (
                <div
                  key={f.clientMutationId}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-3.5 h-3.5 text-[#D15115] dark:text-[#FF7A3D] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{f.fileName}</div>
                      <div className="text-[11px] text-[#6E7A70] tabular-nums">
                        {formatBytes(f.sizeBytes)} · {f.status}
                        {f.errorMessage ? ` · ${f.errorMessage}` : ''}
                      </div>
                    </div>
                  </div>
                  {f.id !== undefined && (
                    <button
                      type="button"
                      onClick={() => removePendingFile(f.id!)}
                      aria-label={`Remove queued file ${f.fileName}`}
                      className="p-2 rounded-lg text-[#6E7A70] hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
