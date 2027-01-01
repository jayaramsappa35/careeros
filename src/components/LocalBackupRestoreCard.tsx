import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, HardDrive, ShieldCheck, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  exportCompleteLocalBackup,
  parseLocalBackupPayload,
  restoreCompleteLocalBackup,
  type LocalBackupPreview,
} from '../lib/backupAndReports.ts';
import { PrimaryButton, SecondaryButton, SurfaceCard } from './ui/Primitives.tsx';

export function LocalBackupRestoreCard({ onRestored }: { onRestored?: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.uid || null;
  const inputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<LocalBackupPreview | null>(null);
  const [lastBackupFile, setLastBackupFile] = useState<string>('');

  const handleOneClickBackup = async () => {
    if (!userId) {
      toast.error('Sign in to back up your device data.');
      return;
    }
    setBusy(true);
    try {
      const res = await exportCompleteLocalBackup(userId);
      setLastBackupFile(res.fileName);
      toast.success(
        `Backup saved (${res.snapshotsCount} modules, ${res.kvCount} lists, ${res.settingsCount} settings)`,
      );
    } catch {
      toast.error('Could not create local backup file.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const valid = parseLocalBackupPayload(parsed);
      if (!valid) {
        toast.error('This file is not a CareerOS v3 complete local snapshot. Use the merge restore card below for v2 cloud backups.');
        return;
      }
      setPreview(valid);
    } catch {
      toast.error('Could not read JSON backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!userId || !preview) return;
    setBusy(true);
    try {
      const res = await restoreCompleteLocalBackup(userId, preview.payload);
      toast.success(
        `Restored locally: ${res.restoredSnapshots} modules, ${res.restoredKV} lists & ${res.restoredSettings} settings`,
      );
      setPreview(null);
      onRestored?.();
    } catch {
      toast.error('Local restore failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SurfaceCard className="p-5 border-[#CFE0C5] dark:border-[#2C3B28] bg-gradient-to-br from-[#F7FAF5] to-white dark:from-[#121712] dark:to-[#141715] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold font-display flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>One-Click Local Backup &amp; Restore</span>
          </h2>
          <p className="mt-1 text-xs text-[#58635A] dark:text-[#9AA39C] max-w-2xl">
            Works 100% offline with zero server needed. Bundles your cached modules, 24h days, templates, check-ins, reports, timer state, and automation settings into one JSON file you can restore instantly.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62] whitespace-nowrap">
          <ShieldCheck className="w-3.5 h-3.5" /> Safe Merge
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <PrimaryButton
          type="button"
          disabled={busy || !userId}
          onClick={handleOneClickBackup}
          className="min-h-[44px]"
        >
          <Download className="w-4 h-4" />
          <span>{busy ? 'Working…' : 'One-Click Local Backup'}</span>
        </PrimaryButton>

        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleFileChange}
          className="hidden"
        />
        <SecondaryButton
          type="button"
          disabled={busy || !userId}
          onClick={() => inputRef.current?.click()}
          className="min-h-[44px]"
        >
          <Upload className="w-4 h-4" />
          <span>Restore Local Snapshot</span>
        </SecondaryButton>

        {lastBackupFile && (
          <span className="inline-flex items-center gap-1 text-xs text-[#3E6E00] dark:text-[#B9FF62]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Saved {lastBackupFile}
          </span>
        )}
      </div>

      {preview && (
        <div className="rounded-xl bg-white dark:bg-[#0E110F] border border-[#DCE5D8] dark:border-[#263027] p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-bold">Ready to restore local snapshot</div>
              <div className="text-xs text-[#58635A] dark:text-[#9AA39C] mt-0.5">
                Exported {preview.exportedAt ? new Date(preview.exportedAt).toLocaleString() : 'recently'} ·{' '}
                {preview.snapshotsCount} modules · ~{preview.estimatedRecords} records · {preview.kvCount} lists ·{' '}
                {preview.settingsCount} app settings
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label="Cancel restore preview"
              className="p-1 text-[#6E7A70] hover:text-red-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton type="button" disabled={busy} onClick={handleConfirmRestore}>
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm Local Restore</span>
            </PrimaryButton>
            <SecondaryButton type="button" disabled={busy} onClick={() => setPreview(null)}>
              Cancel
            </SecondaryButton>
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}
