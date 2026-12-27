import React, { useEffect } from 'react';
import { X, AlertCircle, CloudOff } from 'lucide-react';
import { getLocalIsoDate } from '../../lib/dateUtils.ts';

export function todayIso(): string {
  return getLocalIsoDate();
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function SurfaceCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] ${className}`}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="text-[26px] sm:text-3xl font-bold tracking-tight leading-tight text-[#101411] dark:text-[#F4F6F4]">
          {title}
        </h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#58635A] dark:text-[#A4AEA6] max-w-2xl">
          {subtitle}
        </p>
      </div>
      {action && <div className="shrink-0 flex flex-wrap items-center gap-2.5">{action}</div>}
    </div>
  );
}

export function PrimaryButton({
  children,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4.5 py-2.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-[15px] sm:text-sm hover:bg-[#a9f24e] active:scale-[0.98] transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4.5 py-2.5 rounded-xl bg-transparent border border-[#D4DBD3] dark:border-[#2C332D] text-[#101411] dark:text-[#E7ECE8] font-medium text-[15px] sm:text-sm hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] active:scale-[0.98] transition disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function DangerButton({
  children,
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-red-300 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 active:scale-[0.98] font-medium text-[15px] sm:text-sm transition whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[#CBD4CA] dark:border-[#2B332C] bg-white/50 dark:bg-[#141715]/60 px-6 py-12 text-center flex flex-col items-center">
      <div className="w-11 h-11 rounded-xl bg-[#EAEEE9] dark:bg-[#1E241F] flex items-center justify-center text-[#4F5B51] dark:text-[#B9FF62] mb-4">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-[#101411] dark:text-[#F4F6F4]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#5A665C] dark:text-[#8E9890] max-w-md">{description}</p>
      {actionLabel && onAction && (
        <PrimaryButton className="mt-5" onClick={onAction}>
          {actionLabel}
        </PrimaryButton>
      )}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="mb-4 rounded-xl border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex items-start justify-between gap-3 text-sm text-red-800 dark:text-red-300">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-lg flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function OfflineNotice({ cachedAt }: { cachedAt?: string | null }) {
  const timeLabel = cachedAt
    ? new Date(cachedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;
  return (
    <div className="mb-4 rounded-xl border border-[#FF7A3D]/35 bg-[#FF7A3D]/10 px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-[#B34310] dark:text-[#FF9A66]">
      <CloudOff className="w-4 h-4 shrink-0" />
      <span>
        Viewing cached offline data{timeLabel ? ` from ${timeLabel}` : ''}. Any changes you save will sync automatically when you reconnect.
      </span>
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-16 rounded-2xl bg-[#E9EDE8] dark:bg-[#1A1F1B] animate-pulse"
        />
      ))}
    </div>
  );
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-[#4D584F] dark:text-[#B4BEB6] mb-1.5">
        {label}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F8FAF7] dark:bg-[#0E110F] border border-[#D4DBD3] dark:border-[#2A312B] text-base sm:text-sm text-[#101411] dark:text-[#F4F6F4] placeholder-[#7B867D] focus:outline-none focus:ring-2 focus:ring-[#B9FF62]/60 focus:border-[#B9FF62] transition';

export const textareaClass =
  'w-full px-4 py-3 rounded-xl bg-[#F8FAF7] dark:bg-[#0E110F] border border-[#D4DBD3] dark:border-[#2A312B] text-base sm:text-sm leading-relaxed text-[#101411] dark:text-[#F4F6F4] placeholder-[#7B867D] focus:outline-none focus:ring-2 focus:ring-[#B9FF62]/60 focus:border-[#B9FF62] transition resize-y min-h-[96px]';

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#28302A] shadow-2xl`}
      >
        <div className="w-10 h-1 bg-[#CBD4CA] dark:bg-[#323B34] rounded-full mx-auto mt-3 sm:hidden" />
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-5 bg-white dark:bg-[#141715] border-b border-[#EAEEE9] dark:border-[#222823]">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold leading-snug text-[#101411] dark:text-[#F4F6F4]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs sm:text-sm leading-relaxed text-[#5E6A60] dark:text-[#9AA39C]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-w-[44px] min-h-[44px] shrink-0 rounded-xl flex items-center justify-center text-[#5E6A60] dark:text-[#9AA39C] hover:bg-[#EAEEE9] dark:hover:bg-[#1E241F] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-[#4F5B51] dark:text-[#A4AEA6] mb-6">{message}</p>
      <div className="flex items-center justify-end gap-2">
        <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
        <DangerButton
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </DangerButton>
      </div>
    </Modal>
  );
}
