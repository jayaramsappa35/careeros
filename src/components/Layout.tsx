import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Briefcase,
  Clock,
  Code2,
  Cpu,
  Download,
  FileBarChart2,
  FileText,
  FolderKanban,
  Home,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Moon,
  Plus,
  Search,
  Settings,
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
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  LogOut,
  LayoutGrid,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { useSync } from '../context/SyncContext.tsx';
import { useReminders } from '../context/ReminderContext.tsx';
import { formatClock, useFocusTimer, type QuickAddPrefill } from '../context/FocusTimerContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { usePWAInstall } from '../lib/usePWAInstall.ts';
import { isNativeCapacitorPlatform } from '../lib/nativeShell.ts';
import { triggerInAppRescue } from '../lib/nativeGuardian.ts';
import { FocusTimerDrawer } from './FocusTimerDrawer.tsx';
import { FloatingScreenTimerDock } from './FloatingScreenTimerDock.tsx';
import { PendingSessionPromptModal } from './PendingSessionPromptModal.tsx';
import { VoiceProgressModal } from './VoiceProgressModal.tsx';
import { DailyAutomationRunner } from './DailyAutomationRunner.tsx';
import { InstallAppModal } from './InstallAppModal.tsx';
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

interface PrimaryNavSection {
  id: string;
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  matchPaths: string[];
  children?: Array<{ to: string; label: string; tabParam?: string }>;
}

const CORE_SECTIONS: PrimaryNavSection[] = [
  {
    id: 'dashboard',
    to: '/',
    label: 'Home',
    icon: LayoutDashboard,
    matchPaths: ['/'],
  },
  {
    id: 'my-day',
    to: '/my-day',
    label: 'Today',
    icon: Clock,
    matchPaths: ['/my-day', '/time-tracker', '/accountability', '/mobile-usage', '/activities'],
    children: [
      { to: '/my-day?tab=plan-24h', label: '24-Hour Plan & Templates', tabParam: 'plan-24h' },
      { to: '/my-day?tab=timeline', label: '24-Hour Timeline', tabParam: 'timeline' },
      { to: '/my-day?tab=check-ins', label: 'Hourly Check-Ins', tabParam: 'check-ins' },
      { to: '/my-day?tab=mobile-usage', label: 'Mobile App Usage', tabParam: 'mobile-usage' },
      { to: '/my-day?tab=activities', label: 'Daily Activities', tabParam: 'activities' },
      { to: '/my-day?wrapup=1', label: '5-Min Evening Wrap-Up' },
    ],
  },
  {
    id: 'goals',
    to: '/goals',
    label: 'Goals',
    icon: Target,
    matchPaths: ['/goals', '/skills', '/learning', '/communication'],
    children: [
      { to: '/goals?tab=overview', label: 'All Goals', tabParam: 'overview' },
      { to: '/goals?tab=roadmaps', label: 'Learning Roadmaps', tabParam: 'roadmaps' },
      { to: '/goals?tab=concepts-notes', label: 'Concepts & Notes', tabParam: 'concepts-notes' },
      { to: '/goals?tab=system-design', label: 'System Design', tabParam: 'system-design' },
      { to: '/goals?tab=daily-plan', label: 'Daily Study Plan', tabParam: 'daily-plan' },
      { to: '/goals?tab=tracker', label: 'Daily Tracker', tabParam: 'tracker' },
      { to: '/skills', label: 'Skills' },
      { to: '/learning', label: 'Learning Log' },
      { to: '/communication', label: 'Communication' },
    ],
  },
  {
    id: 'build',
    to: '/projects',
    label: 'Build',
    icon: FolderKanban,
    matchPaths: [
      '/projects',
      '/dev-activity',
      '/achievements',
      '/opportunities',
      '/networking',
      '/resumes',
      '/timeline',
      '/knowledge',
      '/evidence',
      '/ai-assistant',
    ],
    children: [
      { to: '/projects', label: 'Projects' },
      { to: '/dev-activity', label: 'Development Activity' },
      { to: '/achievements', label: 'Achievements' },
      { to: '/resumes', label: 'Resumes' },
      { to: '/opportunities', label: 'Opportunities' },
      { to: '/networking', label: 'Networking' },
      { to: '/evidence', label: 'Evidence Vault' },
      { to: '/knowledge', label: 'Knowledge Vault' },
      { to: '/ai-assistant', label: 'AI Assistant' },
    ],
  },
  {
    id: 'progress',
    to: '/progress',
    label: 'Insights',
    icon: BarChart3,
    matchPaths: ['/progress', '/daily-review', '/reports', '/analytics'],
    children: [
      { to: '/progress?tab=daily', label: 'Daily Reports', tabParam: 'daily' },
      { to: '/progress?tab=weekly', label: 'Weekly Reports', tabParam: 'weekly' },
      { to: '/progress?tab=monthly', label: 'Monthly Reports', tabParam: 'monthly' },
      { to: '/progress?tab=distribution', label: 'Time Distribution', tabParam: 'distribution' },
      { to: '/daily-review', label: 'Daily Review Archive' },
      { to: '/reports?tab=backups', label: 'Backups & Sync' },
    ],
  },
];

const SYSTEM_SECTIONS: PrimaryNavSection[] = [
  {
    id: 'privacy-security',
    to: '/privacy-security',
    label: 'Privacy & Security',
    icon: ShieldCheck,
    matchPaths: ['/privacy-security'],
  },
  {
    id: 'settings',
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    matchPaths: ['/settings', '/profile'],
    children: [
      { to: '/settings#notifications', label: 'Notifications' },
      { to: '/settings#github-sync', label: 'GitHub & APK Updates' },
    ],
  },
];

const PRIMARY_SECTIONS: PrimaryNavSection[] = [...CORE_SECTIONS, ...SYSTEM_SECTIONS];

interface WorkspaceGroup {
  id: string;
  label: string;
  items: Array<{ to: string; label: string; icon: typeof LayoutDashboard }>;
}

const WORKSPACE_GROUPS: WorkspaceGroup[] = [
  {
    id: 'build-growth',
    label: 'Build & Growth',
    items: [
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/dev-activity', label: 'Development Activity', icon: Code2 },
      { to: '/skills', label: 'Skills', icon: Cpu },
      { to: '/learning', label: 'Learning Log', icon: BookOpen },
      { to: '/communication', label: 'Communication', icon: MessageSquare },
      { to: '/achievements', label: 'Achievements', icon: Award },
    ],
  },
  {
    id: 'career-jobs',
    label: 'Career & Jobs',
    items: [
      { to: '/opportunities', label: 'Opportunities', icon: Briefcase },
      { to: '/networking', label: 'Networking', icon: Users },
      { to: '/resumes', label: 'Resumes', icon: FileText },
      { to: '/timeline', label: 'Career Timeline', icon: Clock },
    ],
  },
  {
    id: 'vault-ai',
    label: 'Vault & Assistant',
    items: [
      { to: '/knowledge', label: 'Knowledge Vault', icon: Vault },
      { to: '/evidence', label: 'Evidence Vault', icon: ShieldCheck },
      { to: '/reports?tab=backups', label: 'Backups & Sync', icon: FileBarChart2 },
      { to: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
    ],
  },
];

const CAREER_TOOLS_LINKS = WORKSPACE_GROUPS.flatMap((g) => g.items);

const MOBILE_PRIMARY_TABS = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/my-day', label: 'Today', icon: Clock },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/projects', label: 'Build', icon: FolderKanban },
  { to: '/progress', label: 'Insights', icon: BarChart3 },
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
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const isNativeApk = isNativeCapacitorPlatform();
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    const active = PRIMARY_SECTIONS.find((s) => s.matchPaths.includes(location.pathname));
    return active?.id ? { [active.id]: true } : { 'my-day': true };
  });
  const [expandedWorkspaceGroups, setExpandedWorkspaceGroups] = useState<Record<string, boolean>>(() => {
    const out: Record<string, boolean> = {};
    for (const grp of WORKSPACE_GROUPS) {
      out[grp.id] = grp.items.some((l) => location.pathname === l.to.split('?')[0]);
    }
    return out;
  });

  useEffect(() => {
    if (!user) return;
    authFetch('/api/v1/notifications')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setNotifications(d.items ?? []))
      .catch(() => {});
  }, [user, location.pathname]);

  useEffect(() => {
    const activeSection = PRIMARY_SECTIONS.find((s) =>
      s.matchPaths.includes(location.pathname),
    );
    if (activeSection?.children) {
      setExpandedSections((prev) => ({ ...prev, [activeSection.id]: true }));
    }
    const activeGroup = WORKSPACE_GROUPS.find((grp) =>
      grp.items.some((l) => location.pathname === l.to.split('?')[0]),
    );
    if (activeGroup) {
      setExpandedWorkspaceGroups((prev) => ({ ...prev, [activeGroup.id]: true }));
    }
  }, [location.pathname]);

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

  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notifOpen]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileSearchOpen(true);
        return;
      }
      if (!e.altKey || e.ctrlKey || e.metaKey || inInput) return;
      const k = e.key.toLowerCase();
      if (k === 'v') {
        e.preventDefault();
        setVoiceOpen(true);
      } else if (k === 'l') {
        e.preventDefault();
        setQuickAddOpen(true);
      } else if (k === 't') {
        e.preventDefault();
        if (focusTimer.status === 'running') {
          focusTimer.pause();
        } else {
          focusTimer.start();
        }
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [focusTimer]);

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

  const currentTabParam = new URLSearchParams(location.search).get('tab');
  const activeAlertCount =
    notifications.length +
    (reminders.overdueCount > 0 || reminders.dueBanner ? 1 : 0);

  const isSectionActive = (section: PrimaryNavSection) =>
    section.to === '/'
      ? location.pathname === '/'
      : section.matchPaths.includes(location.pathname);

  const isChildActive = (section: PrimaryNavSection, child: { to: string; tabParam?: string }) => {
    if (child.to.includes('#notifications')) {
      return (location.pathname === '/settings' || location.pathname === '/profile') && location.hash === '#notifications';
    }
    if (child.to.includes('#github-sync')) {
      return (location.pathname === '/settings' || location.pathname === '/profile') && location.hash === '#github-sync';
    }
    if (!section.matchPaths.includes(location.pathname)) return false;
    const defaultTabMap: Record<string, string> = {
      'my-day': 'timeline',
      goals: 'overview',
      progress: 'daily',
    };
    const effectiveTab = currentTabParam || defaultTabMap[section.id];
    return child.tabParam === effectiveTab;
  };

  return (
    <div className="min-h-screen flex bg-[#F4F6F3] dark:bg-[#0B0D0C] text-[#101411] dark:text-[#F4F6F4]">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-[#101311] border-r border-[#E2E7E1] dark:border-[#202621] z-30">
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
          {/* 5 Focused Hubs */}
          <div className="space-y-1">
            <div className="px-3 pb-1 text-xs font-semibold text-[#6F7B71] dark:text-[#7E8980]">
              Hubs
            </div>
            {CORE_SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = isSectionActive(section);
              const hasChildren = Boolean(section.children?.length);
              const expanded = Boolean(expandedSections[section.id]);

              return (
                <div key={section.id} className="space-y-0.5">
                  <div className="flex items-center gap-1">
                    <NavLink
                      to={section.to}
                      end={section.to === '/'}
                      className={`flex-1 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition whitespace-nowrap min-w-0 ${
                        active
                          ? 'bg-[#B9FF62] text-[#0B0D0C] font-semibold'
                          : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] hover:text-[#101411] dark:hover:text-[#F4F6F4] font-medium'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{section.label}</span>
                      {section.id === 'my-day' && reminders.overdueCount > 0 && (
                        <span className="ml-auto px-1.5 py-0.5 rounded-md bg-[#FF7A3D] text-[#0B0D0C] text-[10px] font-bold tabular-nums">
                          {reminders.overdueCount}
                        </span>
                      )}
                    </NavLink>
                    {hasChildren && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSections((prev) => ({
                            ...prev,
                            [section.id]: !prev[section.id],
                          }))
                        }
                        aria-label={`Toggle ${section.label} subsections`}
                        className="w-8 h-9 rounded-lg flex items-center justify-center text-[#6F7B71] dark:text-[#8A958C] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] cursor-pointer shrink-0"
                      >
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {hasChildren && expanded && (
                    <div className="pl-7 pr-1 space-y-0.5 py-0.5">
                      {section.children!.map((child) => {
                        const childActive = isChildActive(section, child);
                        return (
                          <Link
                            key={child.to}
                            to={child.to}
                            className={`block px-2.5 py-1.5 rounded-lg text-[13px] transition whitespace-nowrap truncate ${
                              childActive
                                ? 'bg-[#EEF5E4] dark:bg-[#1B2415] text-[#2F5700] dark:text-[#B9FF62] font-semibold'
                                : 'text-[#5D695F] dark:text-[#96A198] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] hover:text-[#101411] dark:hover:text-[#F4F6F4]'
                            }`}
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* System & Security */}
          <div className="pt-3 border-t border-[#EAEEE9] dark:border-[#1D221E] space-y-1">
            <div className="px-3 pb-1 text-xs font-semibold text-[#6F7B71] dark:text-[#7E8980]">
              System
            </div>
            {SYSTEM_SECTIONS.map((section) => {
              const Icon = section.icon;
              const active = isSectionActive(section);
              const hasChildren = Boolean(section.children?.length);
              const expanded = Boolean(expandedSections[section.id]);

              return (
                <div key={section.id} className="space-y-0.5">
                  <div className="flex items-center gap-1">
                    <NavLink
                      to={section.to}
                      className={`flex-1 flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition whitespace-nowrap min-w-0 ${
                        active
                          ? 'bg-[#B9FF62] text-[#0B0D0C] font-semibold'
                          : 'text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] hover:text-[#101411] dark:hover:text-[#F4F6F4] font-medium'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{section.label}</span>
                    </NavLink>
                    {hasChildren && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSections((prev) => ({
                            ...prev,
                            [section.id]: !prev[section.id],
                          }))
                        }
                        aria-label={`Toggle ${section.label} subsections`}
                        className="w-8 h-9 rounded-lg flex items-center justify-center text-[#6F7B71] dark:text-[#8A958C] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] cursor-pointer shrink-0"
                      >
                        {expanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                  {hasChildren && expanded && (
                    <div className="pl-7 pr-1 space-y-0.5 py-0.5">
                      {section.children!.map((child) => {
                        const childActive = isChildActive(section, child);
                        return (
                          <Link
                            key={child.to}
                            to={child.to}
                            className={`block px-2.5 py-1.5 rounded-lg text-[13px] transition whitespace-nowrap truncate ${
                              childActive
                                ? 'bg-[#EEF5E4] dark:bg-[#1B2415] text-[#2F5700] dark:text-[#B9FF62] font-semibold'
                                : 'text-[#5D695F] dark:text-[#96A198] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] hover:text-[#101411] dark:hover:text-[#F4F6F4]'
                            }`}
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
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
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Desktop & Mobile compact with Android safe-area support) */}
        <header className="sticky top-0 z-20 pt-safe min-h-14 lg:h-16 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 bg-[#F4F6F3]/92 dark:bg-[#0B0D0C]/92 backdrop-blur-md border-b border-[#E2E7E1] dark:border-[#1E241F]">
          <div className="flex items-center gap-2 lg:hidden shrink-0 py-1.5">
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

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              onClick={sync.openPanel}
              aria-label={`Sync status: ${syncChipLabel}`}
              title="Open Offline Storage & Sync Center"
              className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer border transition ${
                sync.syncStatus === 'offline' || sync.syncStatus === 'failed'
                  ? 'bg-[#FF7A3D]/15 border-[#FF7A3D]/40 text-[#C24A10] dark:text-[#FF7A3D]'
                  : sync.syncStatus === 'syncing'
                  ? 'bg-[#B9FF62]/15 border-[#B9FF62]/40 text-[#2F5700] dark:text-[#B9FF62]'
                  : 'bg-white dark:bg-[#141715] border-[#E2E7E1] dark:border-[#242A25] text-[#4D584F] dark:text-[#A4AEA6]'
              }`}
            >
              {sync.syncStatus === 'syncing' ? (
                <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              ) : sync.syncStatus === 'offline' ? (
                <CloudOff className="w-4 h-4 shrink-0" />
              ) : sync.syncStatus === 'failed' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : sync.syncStatus === 'synced' ? (
                <CheckCircle2 className="w-4 h-4 text-[#3E6E00] dark:text-[#B9FF62] shrink-0" />
              ) : (
                <Cloud className="w-4 h-4 shrink-0" />
              )}
              <span className="hidden sm:inline">{syncChipLabel}</span>
            </button>

            {!isInstalled && !isNativeApk && (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                aria-label="Install CareerOS or download Android APK"
                title="Install App / Android APK"
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold border border-[#D4DBD3] dark:border-[#2C332D] hover:border-[#B9FF62] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] whitespace-nowrap cursor-pointer shrink-0 transition"
              >
                <Download className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                <span className="hidden sm:inline">{isInstallable ? 'Install / APK' : 'Get APK'}</span>
              </button>
            )}

            <button
              onClick={() => setMobileSearchOpen(true)}
              aria-label="Search CareerOS"
              className="md:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B] cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              aria-label="Speak to log progress"
              title="Voice Log Progress (Alt+V)"
              className="inline-flex items-center justify-center gap-1.5 min-w-[44px] sm:min-w-[40px] min-h-[44px] sm:min-h-[40px] sm:px-3 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-[#3B6B00] dark:text-[#B9FF62] hover:border-[#B9FF62] hover:bg-[#B9FF62]/10 transition cursor-pointer shrink-0"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline text-xs font-semibold">Speak</span>
            </button>

            <button
              onClick={focusTimer.openPanel}
              aria-label="Open focus timer"
              title="Focus Timer"
              className={`min-h-[44px] sm:min-h-[40px] rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 ${
                focusTimer.status === 'idle' && focusTimer.elapsedSeconds === 0
                  ? 'min-w-[44px] sm:min-w-[40px] text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B]'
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
              type="button"
              onClick={() =>
                triggerInAppRescue({
                  appName: 'Distraction impulse',
                  mode: 'shield',
                  reason: 'topbar_rescue',
                })
              }
              aria-label="Open Focus Rescue Shield"
              title="Focus Rescue — Save Me"
              className="min-w-[44px] sm:min-w-[40px] min-h-[44px] sm:min-h-[40px] rounded-xl flex items-center justify-center text-[#C24A10] dark:text-[#FF7A3D] hover:bg-[#FF7A3D]/12 transition cursor-pointer shrink-0"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
            </button>

            <button
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="hidden sm:flex min-w-[40px] min-h-[40px] rounded-xl items-center justify-center text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl flex items-center justify-center text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#E7ECE6] dark:hover:bg-[#1A201B] relative cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {activeAlertCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF7A3D] text-[#0B0D0C] text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {activeAlertCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-[calc(3.75rem+env(safe-area-inset-top))] sm:top-auto sm:mt-2 sm:w-80 rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#28302A] shadow-2xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#EAEEE9] dark:border-[#202621] flex items-center justify-between">
                    <span className="text-sm font-semibold">Notifications &amp; Alerts</span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      aria-label="Close notifications"
                      className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4 text-[#6E7A70]" />
                    </button>
                  </div>

                  {/* Live Hourly Check-In & Device Notification Status */}
                  <div
                    className={`px-4 py-3 border-b border-[#EAEEE9] dark:border-[#202621] space-y-2 ${
                      reminders.escalationLevel === 'escalated'
                        ? 'bg-[#FF7A3D]/12'
                        : 'bg-[#F6F8F5] dark:bg-[#101311]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          reminders.escalationLevel === 'escalated'
                            ? 'text-[#C24A10] dark:text-[#FF9D70]'
                            : 'text-[#2F5700] dark:text-[#B9FF62]'
                        }`}
                      >
                        {reminders.escalationLevel === 'escalated'
                          ? `ESCALATED: ${reminders.overdueCount} Missed Hours`
                          : reminders.overdueCount > 0
                          ? `${reminders.overdueCount} Overdue Check-In${reminders.overdueCount > 1 ? 's' : ''}`
                          : reminders.dueBanner
                          ? `Check-In Open (${reminders.currentWindow.label})`
                          : reminders.preferences.paused
                          ? 'Hourly Alerts Paused'
                          : `Hourly Check-Ins Active (${reminders.preferences.intervalMinutes}m)`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (reminders.overdueCount > 0 && reminders.overdueSlots.length > 0) {
                            reminders.openOverdueSlot(reminders.overdueSlots[reminders.overdueSlots.length - 1]);
                          } else {
                            reminders.openCheckIn();
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {reminders.overdueCount > 0 ? 'Catch Up' : 'Check In'}
                      </button>
                    </div>
                    {reminders.permission !== 'granted' && reminders.permission !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={() => reminders.enableNotifications()}
                        className="w-full text-left text-[11px] font-medium text-[#C24A10] dark:text-[#FF9D70] hover:underline cursor-pointer"
                      >
                        Device push alerts are off — tap to enable notifications
                      </button>
                    )}
                  </div>

                  <div className="max-h-60 overflow-y-auto divide-y divide-[#EAEEE9] dark:divide-[#202621]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-[#6E7A70]">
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

                  <div className="px-4 py-2.5 border-t border-[#EAEEE9] dark:border-[#202621] bg-[#FAFBF9] dark:bg-[#101311]">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/settings#notifications');
                      }}
                      className="w-full flex items-center justify-between text-xs font-semibold text-[#2F5700] dark:text-[#B9FF62] py-1 cursor-pointer"
                    >
                      <span>Manage Notification Settings</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Open all tools, privacy, and settings"
              className="lg:hidden relative inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#E2E7E1] dark:border-[#232924] text-[#4D584F] dark:text-[#A4AEA6] hover:bg-[#EEF2ED] dark:hover:bg-[#1A201B] transition cursor-pointer shrink-0"
            >
              <LayoutGrid className="w-4 h-4" />
              {totalQueueIssues > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF7A3D]" />
              )}
            </button>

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
          <div className="px-3 sm:px-4 lg:px-8 pt-3">
            <div
              className={`max-w-[1360px] mx-auto rounded-2xl px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm border ${
                reminders.escalationLevel === 'escalated'
                  ? 'bg-[#FF7A3D]/14 border-[#FF7A3D]/60'
                  : 'bg-[#B9FF62]/12 border-[#B9FF62]/35'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {reminders.escalationLevel === 'escalated' && (
                  <AlertTriangle className="w-4 h-4 text-[#C24A10] dark:text-[#FF7A3D] shrink-0" />
                )}
                <span
                  className={`font-semibold text-xs sm:text-sm ${
                    reminders.escalationLevel === 'escalated'
                      ? 'text-[#A83C09] dark:text-[#FF9D70]'
                      : 'text-[#2F5700] dark:text-[#B9FF62]'
                  }`}
                >
                  {reminders.escalationLevel === 'escalated'
                    ? `ESCALATED (${reminders.overdueCount} missed hours) · ${reminders.currentWindow.label}`
                    : `Check-in open for ${reminders.currentWindow.label}`}
                  {reminders.pendingCheckIns.length > 0 ? ` · ${reminders.pendingCheckIns.length} pending` : ''}
                </span>
                {reminders.overdueCount > 0 && reminders.overdueSlots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => reminders.openOverdueSlot(reminders.overdueSlots[reminders.overdueSlots.length - 1])}
                    className="min-h-[38px] px-3 py-1 rounded-xl bg-[#FF7A3D] text-[#0B0D0C] text-xs font-bold cursor-pointer tabular-nums whitespace-nowrap"
                  >
                    Catch Up ({reminders.overdueCount})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {([15, 30, 60] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => reminders.snoozeCheckIn(m)}
                    className="min-h-[40px] sm:min-h-[36px] px-3 rounded-xl border border-[#B9FF62]/40 text-xs font-medium text-[#2F5700] dark:text-[#D9FFAA] cursor-pointer"
                  >
                    {m}m
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => reminders.holdCheckIn('[Unavailable / Interrupted] Deferred from banner')}
                  className="min-h-[40px] sm:min-h-[36px] px-3 rounded-xl border border-[#FF7A3D]/40 text-xs font-medium text-[#C24A10] dark:text-[#FF7A3D] cursor-pointer"
                >
                  Hold
                </button>
                <button
                  type="button"
                  onClick={reminders.openCheckIn}
                  className="flex-1 sm:flex-none min-h-[40px] sm:min-h-[36px] px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Submit Report
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Morning Auto-Apply & Smart Bedtime Wrap-Up Runner */}
        <DailyAutomationRunner />

        {/* Page Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-3 sm:px-4 lg:px-8 pt-4 sm:pt-6 pb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Floating Quick-Capture Stack: One-Tap Voice + Quick Log */}
      {!moreOpen && !quickAddOpen && !mobileSearchOpen && !notifOpen && !voiceOpen && (
        <div className="lg:hidden fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setVoiceOpen(true)}
            aria-label="One-tap voice log progress"
            title="Speak to log progress"
            className="w-11 h-11 rounded-2xl bg-[#101411] dark:bg-[#181E19] text-[#B9FF62] border border-[#6EA900]/60 shadow-lg shadow-black/40 flex items-center justify-center active:scale-95 transition cursor-pointer"
          >
            <Mic className="w-5 h-5" />
          </button>
          <button
            onClick={() => setQuickAddOpen(true)}
            aria-label="Quick log entry"
            className="w-14 h-14 rounded-2xl bg-[#B9FF62] text-[#0B0D0C] shadow-lg shadow-black/40 flex items-center justify-center active:scale-95 transition cursor-pointer"
          >
            <Plus className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* Mobile 5-Hub Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#101311]/95 backdrop-blur-md border-t border-[#E2E7E1] dark:border-[#202621] pb-safe">
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {MOBILE_PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const matchingSection = PRIMARY_SECTIONS.find((s) => s.to === tab.to);
            const active = matchingSection ? isSectionActive(matchingSection) : location.pathname === tab.to;
            const showOverdueDot = tab.to === '/my-day' && reminders.overdueCount > 0;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === '/'}
                className={`relative flex flex-col items-center justify-center min-h-[48px] mx-0.5 rounded-xl gap-1 text-[11px] font-semibold transition active:scale-95 whitespace-nowrap ${
                  active
                    ? 'bg-[#B9FF62]/18 text-[#2F5700] dark:text-[#B9FF62]'
                    : 'text-[#6A766C] dark:text-[#8A958C]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {showOverdueDot && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF7A3D] text-[#0B0D0C] text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {reminders.overdueCount}
                    </span>
                  )}
                </div>
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Mobile More Navigation Sheet */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Quick Actions & Tools"
        subtitle="Jump directly to daily logs, privacy, settings, or career tools"
      >
        <div className="space-y-4">
          {/* 1-Tap Daily APK Shortcuts */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#6F7B71] dark:text-[#8A958C]">My Day Direct Shortcuts</div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: '24h Timeline', to: '/my-day?tab=timeline', icon: Clock },
                { label: 'Hourly Check-Ins', to: '/my-day?tab=check-ins', icon: BellRing },
                { label: 'Mobile Usage', to: '/my-day?tab=mobile-usage', icon: Smartphone },
                { label: 'Daily Activities', to: '/my-day?tab=activities', icon: Activity },
              ].map((shortcut) => {
                const Icon = shortcut.icon;
                return (
                  <button
                    key={shortcut.to}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      navigate(shortcut.to);
                    }}
                    className="flex items-center gap-2.5 px-3.5 min-h-[48px] rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-sm font-medium text-left active:scale-[0.98] transition cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                    <span className="truncate">{shortcut.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1-Tap Goals & Roadmaps Shortcuts */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#6F7B71] dark:text-[#8A958C]">Goals &amp; Roadmaps</div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Learning Roadmaps', to: '/goals?tab=roadmaps', icon: Target },
                { label: 'Concepts & Notes', to: '/goals?tab=concepts-notes', icon: FileText },
                { label: 'System Design', to: '/goals?tab=system-design', icon: Cpu },
                { label: 'Daily Plan', to: '/goals?tab=daily-plan', icon: BookOpen },
              ].map((shortcut) => {
                const Icon = shortcut.icon;
                return (
                  <button
                    key={shortcut.to}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      navigate(shortcut.to);
                    }}
                    className="flex items-center gap-2.5 px-3.5 min-h-[48px] rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-sm font-medium text-left active:scale-[0.98] transition cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                    <span className="truncate">{shortcut.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* System: Privacy & Security + Settings/Notifications */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#6F7B71] dark:text-[#8A958C]">System</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/privacy-security');
              }}
              className="flex items-center justify-between gap-3 px-4 min-h-[54px] rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ShieldCheck className="w-5 h-5 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">Privacy &amp; Security</div>
                  <div className="text-xs text-[#6F7B71] dark:text-[#8A958C] truncate">2FA, devices, backups</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#7D887F] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/settings#notifications');
              }}
              className="flex items-center justify-between gap-3 px-4 min-h-[54px] rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Bell className="w-5 h-5 text-[#FF7A3D] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">Settings &amp; Notifications</div>
                  <div className="text-xs text-[#6F7B71] dark:text-[#8A958C] truncate">
                    {reminders.preferences.paused ? 'Alerts paused' : `Every ${reminders.preferences.intervalMinutes}m · Quiet hours`}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#7D887F] shrink-0" />
            </button>
            </div>
          </div>

          {/* Account Card */}
          <div className="rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-3.5 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/settings');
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
                  {user?.email || 'Manage Career Profile & Settings'}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#7D887F] shrink-0" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title="Switch light / dark theme"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#5E6A60] dark:text-[#9AA39C] hover:bg-[#E7ECE6] dark:hover:bg-[#1E241F] cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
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

          {/* Grouped Career Workspace (mirrors desktop sidebar) */}
          <div className="space-y-4">
            {WORKSPACE_GROUPS.map((group) => (
              <div key={group.id} className="space-y-2">
                <div className="text-xs font-semibold text-[#6F7B71] dark:text-[#8A958C]">
                  {group.label}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = location.pathname === item.to.split('?')[0];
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
            ))}
          </div>
        </div>
      </Modal>

      <FocusTimerDrawer
        onLogToQuickAdd={(prefill) => {
          setQuickAddPrefill(prefill);
          setQuickAddOpen(true);
        }}
        onSyncedTimeline={() => onDataChanged?.()}
        onOpenVoice={() => setVoiceOpen(true)}
      />

      {!moreOpen &&
        !quickAddOpen &&
        !mobileSearchOpen &&
        !notifOpen &&
        !voiceOpen &&
        !focusTimer.panelOpen &&
        !focusTimer.pendingReturnPrompt && (
          <FloatingScreenTimerDock onOpenVoice={() => setVoiceOpen(true)} />
        )}

      <PendingSessionPromptModal onLogged={() => onDataChanged?.()} />

      <VoiceProgressModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onLogged={() => onDataChanged?.()}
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

      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        onInstallPwa={install}
      />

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
