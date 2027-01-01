import React, { useState } from 'react';
import { FolderPlus, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { inputClass, PrimaryButton, SecondaryButton } from '../ui/Primitives.tsx';

export function QuickAddProjectInline({
  onCreated,
  onCancel,
}: {
  onCreated: (project: { id: string; title: string; status: string }) => void;
  onCancel?: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [tech, setTech] = useState('');
  const [status, setStatus] = useState('Active');
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    if (saving) return;
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error('Enter a project name.');
      return;
    }
    setSaving(true);
    try {
      const technologies = tech
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await authFetch('/api/v1/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          summary: summary.trim(),
          status,
          technologies,
        }),
      });
      if (!res.ok || res.headers.get('x-careeros-source') === 'local-db') {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(d.error || 'Could not create project — check connection.');
        return;
      }
      const data = (await res.json()) as { item?: { id: string; title: string; status: string } };
      if (!data.item?.id) {
        toast.error('Project saved without confirmed ID.');
        return;
      }
      window.dispatchEvent(new Event('careeros-projects-updated'));
      window.dispatchEvent(new Event('careeros-time-tracker-updated'));
      toast.success(`Added project "${data.item.title}"`);
      onCreated({ id: data.item.id, title: data.item.title, status: data.item.status || 'Active' });
    } catch {
      toast.error('Failed to add project.');
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      void handleCreate();
    }
  };

  return (
    <div
      role="group"
      aria-label="Add new project"
      className="rounded-xl border border-[#6EA900]/45 bg-[#F4FAF0]/80 dark:bg-[#101610] p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#2F5700] dark:text-[#B9FF62] inline-flex items-center gap-1.5">
          <FolderPlus className="w-3.5 h-3.5" /> Add New Project (Quick)
        </span>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close quick project form"
            className="text-[#6E7A70] hover:text-red-500 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input
          className={`sm:col-span-2 ${inputClass} min-h-[36px] py-1.5 text-xs`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Project name (required)"
          maxLength={120}
        />
        <select
          className={`${inputClass} min-h-[36px] py-1.5 text-xs`}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {['Idea', 'Active', 'Testing', 'Completed'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <input
        className={`${inputClass} min-h-[36px] py-1.5 text-xs`}
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="One-line goal (optional)"
        maxLength={200}
      />
      <input
        className={`${inputClass} min-h-[36px] py-1.5 text-xs`}
        value={tech}
        onChange={(e) => setTech(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Stack tags, e.g. React, Python (optional)"
      />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <SecondaryButton
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="min-h-[34px] py-1 px-3 text-xs"
          >
            Cancel
          </SecondaryButton>
        )}
        <PrimaryButton
          type="button"
          disabled={saving}
          onClick={handleCreate}
          className="min-h-[34px] py-1 px-3 text-xs"
        >
          {saving ? 'Adding…' : 'Create & Select'}
        </PrimaryButton>
      </div>
    </div>
  );
}
