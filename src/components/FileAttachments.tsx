import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from 'lucide-react';
import { auth, authFetch } from '../lib/firebase.ts';
import type { UploadedFileMeta } from '../types/career.ts';
import { offlineDb, type PendingOfflineFile } from '../lib/offlineDb.ts';
import { queuePendingFile } from '../lib/syncEngine.ts';
import { useToast } from '../context/ToastContext.tsx';
import { Modal, formatShortDate } from './ui/Primitives.tsx';

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferMimeType(file: File): string {
  if (file.type && ALLOWED_TYPES.has(file.type)) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.txt')) return 'text/plain';
  return file.type;
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

export function FileAttachments({
  entityType,
  entityId,
  title = 'Attachments',
  compact = false,
  onChanged,
}: {
  entityType?: string;
  entityId?: string;
  title?: string;
  compact?: boolean;
  onChanged?: () => void;
}) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadedFileMeta[]>([]);
  const [queuedFiles, setQueuedFiles] = useState<PendingOfflineFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [previewMeta, setPreviewMeta] = useState<UploadedFileMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadFiles = useCallback(async () => {
    const uid = auth.currentUser?.uid || '';
    if (uid) {
      try {
        const local = await offlineDb.pendingFiles
          .where('userId')
          .equals(uid)
          .filter(
            (f) =>
              (!entityType || f.entityType === entityType) &&
              (!entityId || f.entityId === entityId),
          )
          .toArray();
        setQueuedFiles(local);
      } catch {
        setQueuedFiles([]);
      }
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLoading(false);
      return;
    }

    const params = new URLSearchParams();
    if (entityType) params.set('entityType', entityType);
    if (entityId) params.set('entityId', entityId);
    const qs = params.toString();
    try {
      const r = await authFetch(`/api/v1/files${qs ? `?${qs}` : ''}`);
      if (!r.ok) throw new Error('Failed to load files');
      const d = await r.json();
      setFiles(d.files ?? []);
    } catch {
      // keep silent in nested panels; user sees toast on actions
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    loadFiles();
    const onSync = () => loadFiles();
    window.addEventListener('careeros-sync-updated', onSync);
    return () => window.removeEventListener('careeros-sync-updated', onSync);
  }, [loadFiles]);

  const closePreview = useCallback(() => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setPreviewText(null);
    setPreviewMeta(null);
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mimeType = inferMimeType(file);
    if (!ALLOWED_TYPES.has(mimeType)) {
      toast.error('Only PDF, PNG, JPEG, WebP, TXT, or Markdown files are supported.');
      return;
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      toast.error('File must be between 1 byte and 5 MB.');
      return;
    }

    setUploading(true);
    try {
      const dataBase64 = await readBase64(file);
      const uid = auth.currentUser?.uid || '';

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!uid) throw new Error('Sign in required to save files.');
        await queuePendingFile({
          userId: uid,
          entityType: entityType || 'profile',
          entityId: entityId || null,
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          dataBase64,
        });
        toast.info(`${file.name} stored locally — will upload when online`);
        await loadFiles();
        onChanged?.();
        return;
      }

      const r = await authFetch('/api/v1/files', {
        method: 'POST',
        body: JSON.stringify({
          entityType: entityType || 'profile',
          entityId: entityId || null,
          fileName: file.name,
          mimeType,
          dataBase64,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Upload failed');
      toast.success(`Uploaded ${file.name}`);
      await loadFiles();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const openPreview = async (meta: UploadedFileMeta) => {
    setPreviewMeta(meta);
    setPreviewLoading(true);
    setPreviewText(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    try {
      const r = await authFetch(`/api/v1/files/${meta.id}/content`);
      if (!r.ok) throw new Error('Could not load file preview');
      const blob = await r.blob();
      if (meta.mimeType === 'text/plain' || meta.mimeType === 'text/markdown') {
        const text = await blob.text();
        setPreviewText(text);
      } else {
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Preview failed');
      setPreviewMeta(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const downloadFile = async (meta: UploadedFileMeta) => {
    try {
      const r = await authFetch(`/api/v1/files/${meta.id}/content?download=1`);
      if (!r.ok) throw new Error('Could not download file');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = meta.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const deleteFile = async (meta: UploadedFileMeta) => {
    try {
      const r = await authFetch(`/api/v1/files/${meta.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('Could not remove file');
      toast.success(`Removed ${meta.fileName}`);
      await loadFiles();
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#4D584F] dark:text-[#A4AEA6]">
          <Paperclip className="w-3.5 h-3.5" />
          <span>{title}</span>
          {!loading && <span className="font-mono text-[#7B867D]">({files.length})</span>}
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs font-medium text-[#101411] dark:text-[#E7ECE8] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading…' : 'Upload File'}</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
          onChange={handleFileSelected}
          className="hidden"
        />
      </div>

      {loading ? (
        <div className="text-xs text-[#6E7A70]">Loading attachments…</div>
      ) : files.length === 0 && queuedFiles.length === 0 ? (
        <div className="text-xs text-[#7B867D] py-1">
          No files uploaded yet. Supports PDF, PNG, JPEG, WebP, TXT, or MD up to 5 MB (queued offline when disconnected).
        </div>
      ) : (
        <div className="space-y-1.5">
          {queuedFiles.map((qf) => (
            <div
              key={qf.clientMutationId}
              className="flex items-center justify-between gap-2 rounded-xl bg-[#FF7A3D]/10 border border-[#FF7A3D]/30 px-3 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Paperclip className="w-4 h-4 shrink-0 text-[#D15115] dark:text-[#FF7A3D]" />
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate text-[#101411] dark:text-[#F4F6F4]">
                    {qf.fileName}
                  </div>
                  <div className="text-[11px] text-[#C24A10] dark:text-[#FF7A3D] tabular-nums">
                    {formatBytes(qf.sizeBytes)} · Queued offline
                  </div>
                </div>
              </div>
              {qf.id !== undefined && (
                <button
                  type="button"
                  onClick={async () => {
                    await offlineDb.pendingFiles.delete(qf.id!);
                    await loadFiles();
                    window.dispatchEvent(new CustomEvent('careeros-sync-updated'));
                  }}
                  aria-label={`Remove queued ${qf.fileName}`}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6E7A70] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
          {files.map((file) => {
            const isImage = file.mimeType.startsWith('image/');
            return (
              <div
                key={file.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isImage ? (
                    <ImageIcon className="w-4 h-4 shrink-0 text-[#5C7A22] dark:text-[#B9FF62]" />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0 text-[#D15115] dark:text-[#FF7A3D]" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate text-[#101411] dark:text-[#F4F6F4]">
                      {file.fileName}
                    </div>
                    <div className="text-[11px] text-[#6E7A70] tabular-nums truncate">
                      {formatBytes(file.sizeBytes)} · {formatShortDate(file.createdAt)}
                      {!entityType && file.entityType ? ` · ${file.entityType}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openPreview(file)}
                    aria-label={`Preview ${file.fileName}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#4D584F] dark:text-[#9AA39C] hover:bg-[#E2E7E1] dark:hover:bg-[#1E241F] cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadFile(file)}
                    aria-label={`Download ${file.fileName}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#4D584F] dark:text-[#9AA39C] hover:bg-[#E2E7E1] dark:hover:bg-[#1E241F] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteFile(file)}
                    aria-label={`Delete ${file.fileName}`}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6E7A70] hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(previewMeta)}
        onClose={closePreview}
        title={previewMeta?.fileName ?? 'File Preview'}
        subtitle={
          previewMeta
            ? `${previewMeta.mimeType} · ${formatBytes(previewMeta.sizeBytes)}`
            : undefined
        }
        wide
      >
        {previewLoading ? (
          <div className="py-12 text-center text-sm text-[#6E7A70]">Loading preview…</div>
        ) : previewText !== null ? (
          <pre className="max-h-[65vh] overflow-auto rounded-xl bg-[#0E110F] text-[#E7ECE8] p-4 text-xs font-mono whitespace-pre-wrap break-words border border-[#242A25]">
            {previewText}
          </pre>
        ) : previewUrl && previewMeta?.mimeType.startsWith('image/') ? (
          <div className="flex justify-center bg-[#F4F6F3] dark:bg-[#0B0D0C] rounded-xl p-2 border border-[#E2E7E1] dark:border-[#242A25]">
            <img
              src={previewUrl}
              alt={previewMeta.fileName}
              className="max-h-[65vh] max-w-full rounded-lg object-contain"
            />
          </div>
        ) : previewUrl && previewMeta?.mimeType === 'application/pdf' ? (
          <iframe
            src={previewUrl}
            title={previewMeta.fileName}
            className="w-full h-[68vh] rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-white"
          />
        ) : null}

        {previewMeta && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => downloadFile(previewMeta)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-xs hover:bg-[#a9f24e] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
