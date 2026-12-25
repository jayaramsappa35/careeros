import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Briefcase,
  Clock,
  Cpu,
  Download,
  FileBarChart2,
  FileText,
  FolderKanban,
  Home,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Sun,
  Target,
  Timer,
  User,
  Users,
  Vault,
  Bell,
  BellRing,
  Cloud,
  CloudOff,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  LogOut,
  LayoutGrid,
  ChevronRight,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { useSync } from '../context/SyncContext.tsx';
import { useReminders } from '../context/ReminderContext.tsx';
import { formatClock, useFocusTimer, type QuickAddPrefill } from '../context/FocusTimerContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { usePWAInstall } from '../lib/usePWAInstall.ts';
import { FocusTimerDrawer } from './FocusTimerDrawer.tsx';
import { QuickAddModal } from './QuickAddModal.tsx';
import { SyncCenterModal } from './SyncCenterModal.tsx';
import { HourlyCheckInModal } from './HourlyCheckInModal.tsx';
import { Modal, formatShortDate, inputClass } from './ui/Primitives.tsx';

interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  route: string;
}

interface NotificationItem {
  id: string;
  title: string;
  date: string;
  overdue: boolean;
  category: string;
  route: string;
}

const SIDEBAR_GROUPS = [
  {
    heading: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/goals', label: 'Goals & Roadmaps', icon: Target },
      { to: '/time-tracker', label: '24h Time Tracker', icon: Clock },
      { to: '/mobile-usage', label: 'Mobile Usage', icon: Smartphone },
      { to: '/timeline', label: 'Timeline', icon: Clock },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    heading: 'Growth',
    items: [
      { to: '/learning', label: 'Learning', icon: BookOpen },
      { to: '/skills', label: 'Skills', icon: Cpu },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/activities', label: 'Daily Log', icon: Activity },
      { to: '/accountability', label: 'Progress Monitor', icon: BellRing },
      { to: '/reports', label: 'Reports & Backups', icon: FileBarChart2 },
      { to: '/achievements', label: 'Achievements', icon: Award },
      { to: '/evidence', label: 'Evidence Vault', icon: ShieldCheck },
      { to: '/communication', label: 'Communication', icon: MessageSquare },
    ],
  },
  {
    heading: 'Career',
    items: [
      { to: '/opportunities', label: 'Opportunities', icon: Briefcase },
      { to: '/networking', label: 'Networking', icon: Users },
      { to: '/knowledge', label: 'Knowledge Vault', icon: Vault },
      { to: '/resumes', label: 'Resumes', icon: FileText },
    ],
  },
  {
    heading: 'Tools',
    items: [
      { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
      { to: '/profile', label: 'Profile', icon: User },
    ],
  },
];

const MOBILE_PRIMARY_TABS = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/analytics', label: 'Insights', icon: BarChart3 },
];

const MOBILE_MORE_LINKS = [
  { to: '/time-tracker', label: '24h Time Tracker', icon: Clock },
  { to: '/mobile-usage', label: 'Mobile Usage', icon: Smartphone },
  { to: '/learning', label: 'Learning', icon: BookOpen },
  { to: '/accountability', label: 'Progress Monitor', icon: BellRing },
  { to: '/reports', label: 'Reports & Backups', icon: FileBarChart2 },
  { to: '/evidence', label: 'Evidence Vault', icon: ShieldCheck },
  { to: '/activities', label: 'Daily Log', icon: Activity },
  { to: '/skills', label: 'Skills', icon: Cpu },
  { to: '/achievements', label: 'Achievements', icon: Award },
  { to: '/opportunities', label: 'Opportunities', icon: Briefcase },
  { to: '/communication', label: 'Communication', icon: MessageSquare },
  { to: '/networking', label: 'Networking', icon: Users },
  { to: '/knowledge', label: 'Knowledge Vault', icon: Vault },
  { to: '/resumes', label: 'Resumes', icon: FileText },
  { to: '/timeline', label: 'Timeline', icon: Clock },
  { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
];

export function Layout({
  children,
  onDataChanged,
}: {
  children: React.ReactNode;
  onDataChanged?: () => void;
}) {
  const { user, profile, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const focusTimer = useFocusTimer();
  const sync = useSync();
  const reminders = useReminders();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const navigate = useNavigate();
  const location = useLocation();

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddPrefill, setQuickAddPrefill] = useState<QuickAddPrefill | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    authFetch('/api/v1/notifications')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setNotifications(d.items ?? []))
      .catch(() => {});
  }, [user, location.pathname]);

  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      authFetch(`/api/v1/search?q=${encodeURIComponent(searchQuery.trim())}`)
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((d) => setSearchResults(d.results ?? []))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const totalQueueIssues = sync.pendingCount + sync.failedCount + sync.conflictCount;

  const syncChipLabel =
    sync.syncStatus === 'syncing'
      ? 'Syncing…'
      : sync.syncStatus === 'offline'
      ? 'Offline'
      : sync.syncStatus === 'failed'
      ? sync.conflictCount > 0
        ? `Conflict (${sync.conflictCount})`
        : 'Sync Failed'
      : sync.syncStatus === 'synced'
      ? totalQueueIssues > 0
        ? `Queued (${totalQueueIssues})`
        : 'Synced'
      : 'Online';

  const displayName = profile?.fullName || user?.displayName || user?.email?.split('@')[0] || 'Account';

  return (
    <div className="min-h-screen flex bg-[#F4F6F3] dark:bg-[#0B0D0C] text-[#101411] dark:text-[#F4F6F4]">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white dark:bg-[#101311] border-r border-[#E2E7E1] dark:border-[#202621] z-30">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-[#EAEEE9] dark:border-[#1D221E] shrink-0">
          <img
            src="/src/assets/images/careeros_app_icon_1798127087840.jpg"
            alt="CareerOS"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-lg object-cover shrink-0"
          />
          <span className="font-display font-bold text-lg tracking-tight text-[#101411] dark:text-[#F4F6F4] whitespace-nowrap">
            CareerOS
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.heading}>
              <div className="px-3 mb-1.5 text-[11px] font-semibold text-[#6F7B71] dark:text-[#758077]">
                {group.heading}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition whitespace-nowrap ${
                          isActive
                            ? 'bg-[#B9FF62] text-[#0B0D0C] font-semibold'
                            : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] hover:text-[#101411] dark:hover:text-[#F4F6F4]'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-[#EAEEE9] dark:border-[#1D221E] shrink-0">
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate text-[#101411] dark:text-[#F4F6F4]">{displayName}</div>
              <div className="text-[11px] truncate text-[#6F7B71] dark:text-[#7D887F]">{user?.email}</div>
            </div>
            <button
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
              className="p-2 rounded-lg text-[#5E6A60] dark:text-[#9AA39C] hover:bg-[#EEF2ED] dark:hover:bg-[#1E241F] cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Bar (Desktop & Mobile compact) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 px-4 lg:px-8 flex items-center justify-between gap-3 bg-[#F4F6F3]/90 dark:bg-[#0B0D0C]/90 backdrop-blur-md border-b border-[#E2E7E1] dark:border-[#1E241F]">
          <div className="flex items-center gap-2.5 lg:hidden shrink-0">
            <img
              src="/src/assets/images/careeros_app_icon_1798127087840.jpg"
              alt="CareerOS"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-lg object-cover"
            />
            <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">CareerOS</span>
          </div>

          {/* Live Global Search */}
          <div className="relative hidden md:block flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6E7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search skills, projects, notes, opportunities..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] text-sm text-[#101411] dark:text-[#F4F6F4] placeholder-[#7B867D] focus:outline-none focus:border-[#B9FF62]"
            />
            {searchOpen && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#28302A] shadow-2xl overflow-hidden z-40">
                {searchResults.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-[#6E7A70]">No matching records found.</div>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                    {searchResults.map((r) => (
                      <button
                        key={`${r.type}-${r.id}`}
                        onMouseDown={() => {
                          navigate(r.route);
                          setSearchQuery('');
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-[#F1F5F0] dark:hover:bg-[#1B211C] flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{r.title}</div>
                          <div className="text-xs text-[#6E7A70] truncate">
                            {r.type} · {r.subtitle}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={sync.openPanel}
              aria-label={`Sync status: ${syncChipLabel}`}
              title="Open Offline Storage & Sync Center"
              className={`inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer border transition ${
                sync.syncStatus === 'offline' || sync.syncStatus === 'failed'
                  ? 'bg-[#FF7A3D]/15 border-[#FF7A3D]/40 text-[#C24A10] dark:text-[#FF7A3D]'
                  : sync.syncStatus === 'syncing'
                  ? 'bg-[#B9FF62]/15 border-[#B9FF62]/40 text-[#2F5700] dark:text-[#B9FF62]'
                  : 'bg-white dark:bg-[#141715] border-[#E2E7E1] dark:border-[#242A25] text-[#4D584F] dark:text-[#A4AEA6]'
              }`}
            >
              {sync.syncStatus === 'syncing' ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : sync.syncStatus === 'offline' ? (
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
              ) : sync.syncStatus === 'failed' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : sync.syncStatus === 'synced' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#3E6E00] dark:text-[#B9FF62] shrink-0" />
              ) : (
                <Cloud className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">{syncChipLabel}</span>
            </button>

            {!isInstalled && isInstallable && (
              <button
                onClick={install}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-medium border border-[#D4DBD3] dark:border-[#2C332D] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install App</span>
              </button>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <button
                onClick={() => setShowIOSGuide(true)}
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl text-xs font-medium border border-[#D4DBD3] dark:border-[#2C332D] whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install</span>
              </button>
            )}

            <button
              onClick={() => setMobileSearchOpen(true)}
              aria-label="Search CareerOS"
              className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B] cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              onClick={focusTimer.openPanel}
              aria-label="Open focus timer"
              title="Focus Timer"
              className={`h-10 rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
                focusTimer.status === 'idle' && focusTimer.elapsedSeconds === 0
                  ? 'w-10 text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B]'
                  : focusTimer.isBreak || focusTimer.status === 'completed'
                  ? 'px-3 bg-[#FF7A3D]/15 border border-[#FF7A3D]/40 text-[#C24A10] dark:text-[#FF7A3D]'
                  : 'px-3 bg-[#B9FF62]/15 border border-[#B9FF62]/45 text-[#2F5700] dark:text-[#B9FF62]'
              }`}
            >
              <Timer className="w-4 h-4 shrink-0" />
              {!(focusTimer.status === 'idle' && focusTimer.elapsedSeconds === 0) && (
                <span className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                  {formatClock(focusTimer.displaySeconds)}
                </span>
              )}
            </button>

            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="w-10 h-10 rounded-xl flex items-center justify-center text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B] relative cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF7A3D] text-[#0B0D0C] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#28302A] shadow-2xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#EAEEE9] dark:border-[#202621] flex items-center justify-between">
                    <span className="text-sm font-semibold">Upcoming & Due</span>
                    <button onClick={() => setNotifOpen(false)} aria-label="Close notifications" className="cursor-pointer">
                      <X className="w-4 h-4 text-[#6E7A70]" />
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-[#6E7A70]">
                        No upcoming deadlines or follow-ups in the next 14 days.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(n.route);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-[#F1F5F0] dark:hover:bg-[#1B211C] cursor-pointer"
                        >
                          <div className="text-sm font-medium">{n.title}</div>
                          <div className="mt-0.5 text-xs text-[#6E7A70]">
                            {n.category} · {formatShortDate(n.date)}
                            {n.overdue ? ' · Overdue' : ''}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setQuickAddOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-sm hover:bg-[#a9f24e] transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Log Entry</span>
            </button>
          </div>
        </header>

        {/* Hourly Accountability Prompt Strip */}
        {(reminders.dueBanner || (reminders.overdueCount > 0 && reminders.preferences.enabled && !reminders.preferences.paused)) && (
          <div className="px-4 lg:px-8 pt-3">
            <div className="max-w-[1360px] mx-auto rounded-xl bg-[#B9FF62]/12 border border-[#B9FF62]/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-medium text-[#2F5700] dark:text-[#B9FF62]">
                  Accountability check-in open for {reminders.currentWindow.label}
                  {reminders.pendingCheckIns.length > 0 ? ` · ${reminders.pendingCheckIns.length} pending` : ''}
                </span>
                {reminders.overdueCount > 0 && (
                  <button
                    type="button"
                    onClick={() => reminders.openOverdueSlot(reminders.overdueSlots[reminders.overdueSlots.length - 1])}
                    className="px-2.5 py-1 rounded-lg bg-[#FF7A3D]/20 border border-[#FF7A3D]/50 text-[#A83C09] dark:text-[#FF9D70] text-xs font-semibold cursor-pointer tabular-nums"
                  >
                    {reminders.overdueCount} OVERDUE · Catch up
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => reminders.snoozeCheckIn(15)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#B9FF62]/40 text-xs font-medium text-[#2F5700] dark:text-[#D9FFAA] cursor-pointer"
                >
                  15m
                </button>
                <button
                  onClick={() => reminders.snoozeCheckIn(30)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#B9FF62]/40 text-xs font-medium text-[#2F5700] dark:text-[#D9FFAA] cursor-pointer"
                >
                  30m
                </button>
                <button
                  onClick={() => reminders.snoozeCheckIn(60)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#B9FF62]/40 text-xs font-medium text-[#2F5700] dark:text-[#D9FFAA] cursor-pointer"
                >
                  60m
                </button>
                <button
                  onClick={() => reminders.holdCheckIn('[Unavailable / Interrupted] Deferred from banner')}
                  className="px-2.5 py-1.5 rounded-lg border border-[#FF7A3D]/40 text-xs font-medium text-[#C24A10] dark:text-[#FF7A3D] cursor-pointer"
                >
                  Hold
                </button>
                <button
                  onClick={reminders.openCheckIn}
                  className="px-3.5 py-1.5 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-xs font-semibold cursor-pointer"
                >
                  Submit Report
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Page Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 lg:px-8 pt-6 pb-28 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Floating Quick-Add Button */}
      <button
        onClick={() => setQuickAddOpen(true)}
        aria-label="Quick log entry"
        className="lg:hidden fixed right-4 bottom-20 z-30 w-13 h-13 rounded-2xl bg-[#B9FF62] text-[#0B0D0C] shadow-lg shadow-black/40 flex items-center justify-center active:scale-95 transition cursor-pointer"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile 5-Item Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#101311]/95 backdrop-blur-md border-t border-[#E2E7E1] dark:border-[#202621] pb-safe">
        <div className="grid grid-cols-5 h-16 items-center">
          {MOBILE_PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition ${
                    isActive
                      ? 'text-[#3B6B00] dark:text-[#B9FF62]'
                      : 'text-[#6A766C] dark:text-[#8A958C]'
                  }`
                }
              >
                <Icon className="w-5 h-5" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="Open all CareerOS pages"
            className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[11px] font-medium transition cursor-pointer ${
              moreOpen || MOBILE_MORE_LINKS.some((m) => m.to === location.pathname) || location.pathname === '/profile'
                ? 'text-[#3B6B00] dark:text-[#B9FF62]'
                : 'text-[#6A766C] dark:text-[#8A958C]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Navigation Sheet */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="All Modules"
        subtitle="Jump anywhere in CareerOS or open daily tools"
      >
        <div className="space-y-4">
          {/* Profile Card */}
          <div className="rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/profile');
              }}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer min-h-[44px]"
            >
              <div className="w-10 h-10 rounded-xl bg-[#B9FF62]/20 text-[#2F5700] dark:text-[#B9FF62] flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate text-[#101411] dark:text-[#F4F6F4]">
                  {displayName}
                </div>
                <div className="text-xs truncate text-[#6F7B71] dark:text-[#8A958C]">
                  {user?.email || 'View Profile & Reminder Settings'}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#7D887F] shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                signOut();
              }}
              aria-label="Sign out"
              title="Sign out and clear local device cache"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#5E6A60] dark:text-[#9AA39C] hover:bg-[#E7ECE6] dark:hover:bg-[#1E241F] cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Tools */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                focusTimer.openPanel();
              }}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[64px] rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-white dark:bg-[#181C19] text-xs font-medium cursor-pointer"
            >
              <Timer className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span>Timer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                reminders.openCheckIn();
              }}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[64px] rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-white dark:bg-[#181C19] text-xs font-medium cursor-pointer"
            >
              <BellRing className="w-4 h-4 text-[#FF7A3D]" />
              <span>Check-In</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                sync.openPanel();
              }}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[64px] rounded-xl border border-[#E2E7E1] dark:border-[#242A25] bg-white dark:bg-[#181C19] text-xs font-medium cursor-pointer"
            >
              <Cloud className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              <span className="tabular-nums">
                {totalQueueIssues > 0 ? `Sync (${totalQueueIssues})` : 'Sync'}
              </span>
            </button>
          </div>

          {/* All Module Routes */}
          <div className="grid grid-cols-2 gap-2">
            {MOBILE_MORE_LINKS.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    navigate(item.to);
                  }}
                  className={`flex items-center gap-2.5 px-3.5 min-h-[48px] rounded-xl text-sm font-medium text-left transition cursor-pointer ${
                    active
                      ? 'bg-[#B9FF62] text-[#0B0D0C] font-semibold'
                      : 'bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#222823] text-[#101411] dark:text-[#E7ECE8]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0B0D0C]' : 'text-[#4B8200] dark:text-[#B9FF62]'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Modal>

      <FocusTimerDrawer
        onLogToQuickAdd={(prefill) => {
          setQuickAddPrefill(prefill);
          setQuickAddOpen(true);
        }}
      />

      <SyncCenterModal />
      <HourlyCheckInModal onLogged={() => onDataChanged?.()} />

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onSaved={() => onDataChanged?.()}
        prefill={quickAddPrefill}
        onPrefillConsumed={() => setQuickAddPrefill(null)}
      />

      <Modal
        open={mobileSearchOpen}
        onClose={() => setMobileSearchOpen(false)}
        title="Search CareerOS"
        subtitle="Find skills, projects, activities, achievements, and opportunities"
      >
        <div className="relative">
          <Search className="w-4 h-4 text-[#6E7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Type at least 2 characters…"
            className={`${inputClass} pl-10`}
          />
        </div>
        <div className="mt-4 max-h-72 overflow-y-auto divide-y divide-[#EAEEE9] dark:divide-[#202621]">
          {searchQuery.trim().length < 2 ? (
            <div className="py-8 text-center text-xs text-[#6E7A70]">
              Search across your entire career record.
            </div>
          ) : searchResults.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E7A70]">
              No matching records found.
            </div>
          ) : (
            searchResults.map((r) => (
              <button
                key={`mob-${r.type}-${r.id}`}
                onClick={() => {
                  setMobileSearchOpen(false);
                  setSearchQuery('');
                  navigate(r.route);
                }}
                className="w-full text-left py-3 px-2 min-h-[48px] hover:bg-[#F1F5F0] dark:hover:bg-[#1B211C] rounded-xl cursor-pointer"
              >
                <div className="text-sm font-medium text-[#101411] dark:text-[#F4F6F4] truncate">
                  {r.title}
                </div>
                <div className="text-xs text-[#6E7A70] truncate">
                  {r.type} · {r.subtitle}
                </div>
              </button>
            ))
          )}
        </div>
      </Modal>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#28302A] p-6">
            <h3 className="text-lg font-semibold">Install CareerOS</h3>
            <p className="mt-2 text-sm text-[#5A665C] dark:text-[#9AA39C]">
              Tap the <strong>Share</strong> button in Safari, then select <strong>Add to Home Screen</strong> to install CareerOS.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[42px] rounded-xl bg-[#B9FF62] text-[#0B0D0C] font-semibold text-sm cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
