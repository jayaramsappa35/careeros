import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Download, LogOut, Shield, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import { exportBackupOffline, exportBackupOnline } from '../lib/backupAndReports.ts';
import { SecurityPrivacyPanel } from '../components/security/SecurityPrivacyPanel.tsx';
import type { AuditLog } from '../types/career.ts';
import {
  DangerButton,
  ErrorBanner,
  Modal,
  OfflineNotice,
  PageHeader,
  SecondaryButton,
  SurfaceCard,
  formatShortDate,
  inputClass,
} from '../components/ui/Primitives.tsx';

export function PrivacySecurityPage() {
  const { user, signOut } = useAuth();
  const userId = user?.uid || null;
  const { toast } = useToast();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');

  useEffect(() => {
    if (!userId) return;
    fetchWithOfflineCache<{ items: AuditLog[] }>(userId, 'audit-logs', '/api/v1/audit-logs')
      .then((res) => {
        setLogs(res.data.items ?? []);
        setFromCache(res.fromCache);
        setCachedAt(res.cachedAt);
      })
      .catch(() => {});
  }, [userId]);

  const exportData = async () => {
    try {
      if (navigator.onLine) {
        const result = await exportBackupOnline();
        toast.success(`Exported online backup (${result.recordCount} records)`);
      } else if (userId) {
        const result = await exportBackupOffline(userId);
        toast.success(`Exported offline device backup (${result.recordCount} records)`);
      } else {
        throw new Error('Sign in to export your backup.');
      }
    } catch (err) {
      if (userId) {
        try {
          const result = await exportBackupOffline(userId);
          toast.success(`Server unreachable — exported offline backup (${result.recordCount} records)`);
          return;
        } catch {
          // Fall through
        }
      }
      setError(err instanceof Error ? err.message : 'Export failed.');
      toast.error('Export failed');
    }
  };

  const deleteAccount = async () => {
    if (deletePhrase.trim() !== 'DELETE') {
      toast.error('Type DELETE exactly to confirm permanent account removal.');
      return;
    }
    const res = await authFetch('/api/v1/me', { method: 'DELETE' });
    if (res.ok) await signOut();
  };

  return (
    <div className="space-y-6 pb-20">
      <PageHeader
        title="Privacy & Security"
        subtitle="Control two-factor authentication, active devices, idle session timeout, encrypted backups, and account audit activity."
        action={
          <SecondaryButton onClick={signOut}>
            <LogOut className="w-4 h-4" /> Sign Out
          </SecondaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}

      <SecurityPrivacyPanel />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SurfaceCard className="p-5 space-y-4">
          <h2 className="text-base font-semibold">Data Ownership &amp; Account Controls</h2>
          <p className="text-xs text-[#647066] dark:text-[#8E9890]">
            Your CareerOS workspace data is isolated to your verified account. Export a full portable archive anytime or permanently delete all data.
          </p>
          <div className="space-y-2.5">
            <SecondaryButton className="w-full" onClick={exportData}>
              <Download className="w-4 h-4" /> Export All Data (JSON)
            </SecondaryButton>
            <Link
              to="/reports?tab=backups"
              className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] transition"
            >
              <span>Open Backups &amp; Restore</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
            <DangerButton className="w-full" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="w-4 h-4" /> Delete Account &amp; Data
            </DangerButton>
          </div>
        </SurfaceCard>

        <SurfaceCard className="p-5">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-3">
            <Shield className="w-4 h-4 text-[#B9FF62]" /> Recent Security &amp; Audit Activity
          </h2>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-xs text-[#6E7A70]">No audit records yet.</p>
            ) : (
              logs.slice(0, 20).map((l) => (
                <div
                  key={l.id}
                  className="text-xs flex items-center justify-between gap-2 text-[#5E6A60] dark:text-[#9AA39C] py-1 border-b border-[#EAEEE9]/60 dark:border-[#202621]/60 last:border-b-0"
                >
                  <span className="truncate">{l.action} · {l.entityType}</span>
                  <span className="font-mono shrink-0">{formatShortDate(l.createdAt)}</span>
                </div>
              ))
            )}
          </div>
        </SurfaceCard>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => {
          setConfirmDelete(false);
          setDeletePhrase('');
        }}
        title="Delete CareerOS Account?"
        subtitle="Permanent removal of your profile, goals, roadmaps, usage logs, notes, and backups."
      >
        <div className="space-y-4">
          <p className="text-sm text-[#5A665C] dark:text-[#98A39A]">
            Export a JSON or encrypted AES-256-GCM backup first if you want to keep a copy. Type <strong className="font-mono text-red-500">DELETE</strong> below to confirm:
          </p>
          <input
            className={inputClass}
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
            placeholder="Type DELETE"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <SecondaryButton
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                setDeletePhrase('');
              }}
            >
              Cancel
            </SecondaryButton>
            <DangerButton
              type="button"
              disabled={deletePhrase.trim() !== 'DELETE'}
              onClick={deleteAccount}
            >
              Permanently Delete
            </DangerButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}
