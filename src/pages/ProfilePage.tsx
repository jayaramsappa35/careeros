import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  GraduationCap,
  LogOut,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Shield,
  Sun,
  Moon,
  ChevronRight,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { fetchWithOfflineCache } from '../lib/syncEngine.ts';
import { exportBackupOffline, exportBackupOnline } from '../lib/backupAndReports.ts';
import { FileAttachments } from '../components/FileAttachments.tsx';
import { ReminderSettingsCard } from '../components/ReminderSettingsCard.tsx';
import { SecurityPrivacyPanel } from '../components/security/SecurityPrivacyPanel.tsx';
import type { AuditLog, EducationItem, Profile } from '../types/career.ts';
import {
  DangerButton,
  ErrorBanner,
  Field,
  formatShortDate,
  inputClass,
  Modal,
  OfflineNotice,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  SurfaceCard,
  textareaClass,
} from '../components/ui/Primitives.tsx';

export function ProfilePage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const userId = user?.uid || null;
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const [education, setEducation] = useState<EducationItem[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [openEdu, setOpenEdu] = useState(false);
  const [editingEduId, setEditingEduId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');

  const [fullName, setFullName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [weeklyStudyGoalHours, setWeeklyStudyGoalHours] = useState('10');

  const [institution, setInstitution] = useState('');
  const [degree, setDegree] = useState('');
  const [fieldOfStudy, setFieldOfStudy] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [grade, setGrade] = useState('');

  const load = async () => {
    try {
      const [meRes, logRes] = await Promise.allSettled([
        fetchWithOfflineCache<{ profile: Profile | null; education?: EducationItem[] }>(
          userId,
          'profile',
          '/api/v1/me',
        ),
        fetchWithOfflineCache<{ items: AuditLog[] }>(userId, 'audit-logs', '/api/v1/audit-logs'),
      ]);
      if (meRes.status === 'fulfilled') {
        const d = meRes.value.data;
        setFromCache(meRes.value.fromCache);
        setCachedAt(meRes.value.cachedAt);
        const p = d.profile;
        if (p) {
          setFullName(p.fullName || '');
          setHeadline(p.headline || '');
          setBio(p.bio || '');
          setLocation(p.location || '');
          setTargetRole(p.targetRole || '');
          setGithubUrl(p.githubUrl || '');
          setLinkedinUrl(p.linkedinUrl || '');
          setPortfolioUrl(p.portfolioUrl || '');
          setWeeklyStudyGoalHours(String(p.weeklyStudyGoalHours || 10));
        }
        setEducation(d.education ?? []);
      } else {
        setError('Failed to load profile settings.');
      }
      if (logRes.status === 'fulfilled') {
        setLogs(logRes.value.data.items ?? []);
      }
    } catch {
      setError('Failed to load profile settings.');
    }
  };

  useEffect(() => { load(); }, [userId]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setSavedMsg(''); setError('');
    try {
      const res = await authFetch('/api/v1/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          headline,
          bio,
          location,
          targetRole,
          githubUrl,
          linkedinUrl,
          portfolioUrl,
          weeklyStudyGoalHours: Number(weeklyStudyGoalHours) || 10,
          themePreference: theme,
        }),
      });
      if (!res.ok) throw new Error('Could not save profile.');
      await refreshProfile();
      setSavedMsg('Profile saved.');
      toast.success('Profile saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
      toast.error('Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  const resetEduForm = () => {
    setEditingEduId(null);
    setInstitution('');
    setDegree('');
    setFieldOfStudy('');
    setStartDate('');
    setEndDate('');
    setGrade('');
  };

  const openCreateEdu = () => {
    resetEduForm();
    setOpenEdu(true);
  };

  const openEditEdu = (edu: EducationItem) => {
    setEditingEduId(edu.id);
    setInstitution(edu.institution);
    setDegree(edu.degree);
    setFieldOfStudy(edu.fieldOfStudy || '');
    setStartDate(edu.startDate || '');
    setEndDate(edu.endDate || '');
    setGrade(edu.grade || '');
    setOpenEdu(true);
  };

  const saveEdu = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = editingEduId ? `/api/v1/education/${editingEduId}` : '/api/v1/education';
    const method = editingEduId ? 'PATCH' : 'POST';
    const res = await authFetch(url, {
      method,
      body: JSON.stringify({ institution, degree, fieldOfStudy, startDate, endDate, grade }),
    });
    if (!res.ok) {
      setError('Could not save education entry.');
      toast.error('Could not save education entry');
      return;
    }
    toast.success(editingEduId ? 'Education updated' : 'Education added');
    resetEduForm();
    setOpenEdu(false);
    await load();
  };

  const deleteEdu = async (id: string) => {
    const res = await authFetch(`/api/v1/education/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not remove education entry');
      return;
    }
    toast.success('Education entry removed');
    await load();
  };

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
          // Fall through to error banner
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
    <div className="space-y-6">
      <PageHeader
        title="Profile & Settings"
        subtitle="Manage your career bio, education history, theme, data exports, and account security."
        action={
          <SecondaryButton onClick={signOut}>
            <LogOut className="w-4 h-4" /> Sign Out
          </SecondaryButton>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}
      {fromCache && <OfflineNotice cachedAt={cachedAt} />}
      {savedMsg && (
        <div className="rounded-xl bg-[#B9FF62]/15 border border-[#B9FF62]/40 px-4 py-2.5 text-xs font-semibold text-[#2E5400] dark:text-[#B9FF62]">
          {savedMsg}
        </div>
      )}

      {/* Mobile Navigation Hub for all modules */}
      <SurfaceCard className="lg:hidden divide-y divide-[#EAEEE9] dark:divide-[#202621]">
        {[
          { to: '/accountability', label: 'Progress Monitor' },
          { to: '/daily-review', label: 'Daily Review' },
          { to: '/reports', label: 'Weekly & Monthly Reports' },
          { to: '/reports?tab=backups', label: 'Backups & Restore' },
          { to: '/evidence', label: 'Evidence Vault' },
          { to: '/timeline', label: 'Career Timeline' },
          { to: '/activities', label: 'Daily Activity Journal' },
          { to: '/skills', label: 'Skills Intelligence' },
          { to: '/achievements', label: 'Achievement Journal' },
          { to: '/opportunities', label: 'Career Opportunities' },
          { to: '/communication', label: 'Communication Practice' },
          { to: '/networking', label: 'Networking Manager' },
          { to: '/goals', label: 'Goals & Roadmaps' },
          { to: '/knowledge', label: 'Knowledge Vault' },
          { to: '/resumes', label: 'Resume Versions' },
          { to: '/ai-assistant', label: 'AI Career Assistant' },
        ].map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="flex items-center justify-between px-4 py-3.5 text-sm font-medium"
          >
            <span>{link.label}</span>
            <ChevronRight className="w-4 h-4 text-[#6E7A70]" />
          </Link>
        ))}
      </SurfaceCard>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SurfaceCard className="p-5 lg:col-span-2">
          <h2 className="text-base font-semibold mb-4">Career Profile</h2>
          <form onSubmit={saveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Full Name">
                <input className={inputClass} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </Field>
              <Field label="Email (from Google)">
                <input className={`${inputClass} opacity-70`} value={user?.email || ''} disabled />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Headline">
                <input className={inputClass} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="CS Undergraduate · Backend Builder" />
              </Field>
              <Field label="Target Role">
                <input className={inputClass} value={targetRole} onChange={(e) => setTargetRole(e.target.value)} placeholder="Software Engineer" />
              </Field>
            </div>
            <Field label="Bio">
              <textarea className={textareaClass} value={bio} onChange={(e) => setBio(e.target.value)} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Location">
                <input className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} />
              </Field>
              <Field label="Weekly Study Goal (hours)">
                <input type="number" min={1} max={120} className={inputClass} value={weeklyStudyGoalHours} onChange={(e) => setWeeklyStudyGoalHours(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="GitHub URL">
                <input type="url" className={inputClass} value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/..." />
              </Field>
              <Field label="LinkedIn URL">
                <input type="url" className={inputClass} value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder="https://linkedin.com/in/..." />
              </Field>
              <Field label="Portfolio URL">
                <input type="url" className={inputClass} value={portfolioUrl} onChange={(e) => setPortfolioUrl(e.target.value)} placeholder="https://..." />
              </Field>
            </div>
            <div className="flex justify-end">
              <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Profile'}</PrimaryButton>
            </div>
          </form>
        </SurfaceCard>

        <div className="space-y-4">
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-base font-semibold">Preferences & Privacy</h2>
            <div className="flex items-center justify-between text-sm">
              <span>Appearance</span>
              <SecondaryButton className="min-h-[36px] text-xs" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}</span>
              </SecondaryButton>
            </div>
            <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#202621] space-y-2.5">
              <SecondaryButton className="w-full" onClick={exportData}>
                <Download className="w-4 h-4" /> Export All Data (JSON)
              </SecondaryButton>
              <Link
                to="/reports?tab=backups"
                className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-[#DCE1DB] dark:border-[#2A312C] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#EDF1EC] dark:hover:bg-[#191F1B] transition"
              >
                <span>Open Reports, Backups & Restore</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
              <DangerButton className="w-full" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="w-4 h-4" /> Delete Account & Data
              </DangerButton>
            </div>
            {profile?.archivedAt && (
              <p className="text-xs text-[#FF7A3D]">Archived on {formatShortDate(profile.archivedAt)}</p>
            )}
          </SurfaceCard>

          <SurfaceCard className="p-5">
            <h2 className="text-base font-semibold flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-[#B9FF62]" /> Recent Audit Activity
            </h2>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-xs text-[#6E7A70]">No audit records yet.</p>
              ) : (
                logs.slice(0, 12).map((l) => (
                  <div key={l.id} className="text-xs flex items-center justify-between gap-2 text-[#5E6A60] dark:text-[#9AA39C]">
                    <span className="truncate">{l.action} · {l.entityType}</span>
                    <span className="font-mono shrink-0">{formatShortDate(l.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </SurfaceCard>
        </div>
      </div>

      {/* Strict Account Privacy, 2FA, Active Devices & Encrypted Backups */}
      <SecurityPrivacyPanel />

      {/* Hourly Check-Ins & Offline Sync Settings */}
      <ReminderSettingsCard />

      {/* Education */}
      <SurfaceCard className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-[#B9FF62]" /> Education
          </h2>
          <SecondaryButton className="min-h-[36px] text-xs" onClick={openCreateEdu}>
            <Plus className="w-3.5 h-3.5" /> Add Education
          </SecondaryButton>
        </div>
        {education.length === 0 ? (
          <p className="text-sm text-[#6E7A70]">No education entries added yet.</p>
        ) : (
          <div className="divide-y divide-[#EAEEE9] dark:divide-[#202621]">
            {education.map((edu) => (
              <div key={edu.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">{edu.degree}{edu.fieldOfStudy ? ` — ${edu.fieldOfStudy}` : ''}</div>
                  <div className="text-xs text-[#6E7A70]">
                    {edu.institution} · {edu.startDate || '?'} – {edu.endDate || 'Present'}
                    {edu.grade ? ` · ${edu.grade}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => openEditEdu(edu)}
                    aria-label="Edit education"
                    className="p-2 text-[#7A857C] hover:text-[#101411] dark:hover:text-[#B9FF62] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => deleteEdu(edu.id)} aria-label="Delete education" className="p-2 text-[#7A857C] hover:text-red-500 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>

      {/* Documents & Evidence Vault */}
      <SurfaceCard className="p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Paperclip className="w-4 h-4 text-[#FF7A3D]" /> All Uploaded Documents & Evidence
          </h2>
          <p className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
            Private files stored securely in your CareerOS account across achievements, skills, projects, notes, and profile.
          </p>
        </div>
        <FileAttachments title="Uploaded Files" />
      </SurfaceCard>

      <Modal open={openEdu} onClose={() => { setOpenEdu(false); resetEduForm(); }} title={editingEduId ? 'Edit Education' : 'Add Education'}>
        <form onSubmit={saveEdu} className="space-y-4">
          <Field label="Institution">
            <input className={inputClass} value={institution} onChange={(e) => setInstitution(e.target.value)} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Degree">
              <input className={inputClass} value={degree} onChange={(e) => setDegree(e.target.value)} required placeholder="B.Tech / B.S." />
            </Field>
            <Field label="Field of Study">
              <input className={inputClass} value={fieldOfStudy} onChange={(e) => setFieldOfStudy(e.target.value)} placeholder="Computer Science" />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Start">
              <input className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} placeholder="2023" />
            </Field>
            <Field label="End">
              <input className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} placeholder="2027" />
            </Field>
            <Field label="Grade / GPA">
              <input className={inputClass} value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="8.7 CGPA" />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={() => { setOpenEdu(false); resetEduForm(); }}>Cancel</SecondaryButton>
            <PrimaryButton type="submit">{editingEduId ? 'Save Changes' : 'Save'}</PrimaryButton>
          </div>
        </form>
      </Modal>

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
