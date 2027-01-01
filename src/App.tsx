import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { FocusTimerProvider, useFocusTimer } from './context/FocusTimerContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { SyncProvider } from './context/SyncContext.tsx';
import { ReminderProvider, useReminders } from './context/ReminderContext.tsx';
import { Layout } from './components/Layout.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './pages/AuthGate.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import {
  applyNativeSystemBars,
  attachNativeBackButton,
  attachNotificationTapListener,
  hideNativeSplash,
  isNativeCapacitorPlatform,
} from './lib/nativeShell.ts';
import {
  applyPendingLiveUpdate,
  checkForLiveUpdate,
  downloadAndApplyLiveUpdate,
  getAutoApplyOta,
  isNativeLiveUpdateSupported,
  markLiveBundleHealthy,
  shortCommit,
} from './lib/liveUpdate.ts';
import { registerSW } from 'virtual:pwa-register';
import { DistractionRescueOverlay } from './components/guardian/DistractionRescueOverlay.tsx';
import { triggerInAppRescue } from './lib/nativeGuardian.ts';
import { runThrottledNativeUsageAutoSync } from './lib/mobileUsage.ts';
import { getIstNowParts } from './lib/timeTrackerUtils.ts';
import { authFetch } from './lib/firebase.ts';

const TimelinePage = lazy(() => import('./pages/TimelinePage.tsx').then((m) => ({ default: m.TimelinePage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage.tsx').then((m) => ({ default: m.AnalyticsPage })));
const LearningPage = lazy(() => import('./pages/LearningPage.tsx').then((m) => ({ default: m.LearningPage })));
const SkillsPage = lazy(() => import('./pages/SkillsPage.tsx').then((m) => ({ default: m.SkillsPage })));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage.tsx').then((m) => ({ default: m.ProjectsPage })));
const ActivitiesPage = lazy(() => import('./pages/ActivitiesPage.tsx').then((m) => ({ default: m.ActivitiesPage })));
const AchievementsPage = lazy(() => import('./pages/AchievementsPage.tsx').then((m) => ({ default: m.AchievementsPage })));
const OpportunitiesPage = lazy(() => import('./pages/OpportunitiesPage.tsx').then((m) => ({ default: m.OpportunitiesPage })));
const CommunicationPage = lazy(() => import('./pages/CommunicationPage.tsx').then((m) => ({ default: m.CommunicationPage })));
const NetworkingPage = lazy(() => import('./pages/NetworkingPage.tsx').then((m) => ({ default: m.NetworkingPage })));
const GoalsPage = lazy(() => import('./pages/GoalsPage.tsx').then((m) => ({ default: m.GoalsPage })));
const KnowledgePage = lazy(() => import('./pages/KnowledgePage.tsx').then((m) => ({ default: m.KnowledgePage })));
const ResumesPage = lazy(() => import('./pages/ResumesPage.tsx').then((m) => ({ default: m.ResumesPage })));
const AIAssistantPage = lazy(() => import('./pages/AIAssistantPage.tsx').then((m) => ({ default: m.AIAssistantPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage.tsx').then((m) => ({ default: m.ProfilePage })));
const DailyReviewPage = lazy(() => import('./pages/DailyReviewPage.tsx').then((m) => ({ default: m.DailyReviewPage })));
const AccountabilityPage = lazy(() => import('./pages/AccountabilityPage.tsx').then((m) => ({ default: m.AccountabilityPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage.tsx').then((m) => ({ default: m.ReportsPage })));
const EvidencePage = lazy(() => import('./pages/EvidencePage.tsx').then((m) => ({ default: m.EvidencePage })));
const TimeTrackerPage = lazy(() => import('./pages/TimeTrackerPage.tsx').then((m) => ({ default: m.TimeTrackerPage })));
const MobileUsagePage = lazy(() => import('./pages/MobileUsagePage.tsx').then((m) => ({ default: m.MobileUsagePage })));
const MyDayPage = lazy(() => import('./pages/MyDayPage.tsx').then((m) => ({ default: m.MyDayPage })));
const ProgressPage = lazy(() => import('./pages/ProgressPage.tsx').then((m) => ({ default: m.ProgressPage })));
const PrivacySecurityPage = lazy(() => import('./pages/PrivacySecurityPage.tsx').then((m) => ({ default: m.PrivacySecurityPage })));
const DevelopmentActivityPage = lazy(() => import('./pages/DevelopmentActivityPage.tsx').then((m) => ({ default: m.DevelopmentActivityPage })));

function NativeShellBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { openCheckIn, closeCheckIn, modalOpen } = useReminders();
  const { openPanel: openFocusTimerPanel } = useFocusTimer();
  const lastLaunchUrlRef = useRef<string | null>(null);

  const handleActionParam = useCallback(
    (action: string | null) => {
      if (action === 'rescue') {
        triggerInAppRescue({
          appName: 'Quick Rescue',
          mode: 'shield',
          reason: 'shortcut_launch',
        });
        return true;
      }
      if (action === 'timer') {
        openFocusTimerPanel();
        return true;
      }
      return false;
    },
    [openFocusTimerPanel],
  );

  // Handle PWA home-screen shortcut launches and query actions (?action=rescue | ?action=timer)
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(location.search);
    const action = params.get('action');
    if (!action) return;
    if (handleActionParam(action)) {
      params.delete('action');
      const nextSearch = params.toString();
      navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ''}`, { replace: true });
    }
  }, [handleActionParam, location.pathname, location.search, navigate, user]);

  // Handle Android static launcher shortcuts / deep links (cold & warm start)
  useEffect(() => {
    if (!isNativeCapacitorPlatform() || !user) return;

    const handleDeepLinkUrl = (rawUrl?: string | null) => {
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.hostname !== 'localhost' && parsed.protocol !== 'careeros:') return;
        const action = parsed.searchParams.get('action');
        const consumedAction = handleActionParam(action);
        if (consumedAction) {
          parsed.searchParams.delete('action');
        }
        const targetPath = parsed.pathname && parsed.pathname !== '' ? parsed.pathname : '/';
        const nextSearch = parsed.searchParams.toString();
        const nextUrl = `${targetPath}${nextSearch ? `?${nextSearch}` : ''}`;
        if (nextUrl !== '/' || !consumedAction) {
          navigate(nextUrl, { replace: true });
        }
      } catch {
        // Ignore malformed external URLs
      }
    };

    CapApp.getLaunchUrl()
      .then((launch) => {
        const url = launch?.url || null;
        if (url && lastLaunchUrlRef.current !== url) {
          lastLaunchUrlRef.current = url;
          handleDeepLinkUrl(url);
        }
      })
      .catch(() => {});

    let listenerHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;
    CapApp.addListener('appUrlOpen', ({ url }) => {
      if (!cancelled) {
        handleDeepLinkUrl(url);
      }
    })
      .then((h) => {
        if (cancelled) h.remove().catch(() => {});
        else listenerHandle = h;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      listenerHandle?.remove().catch(() => {});
    };
  }, [handleActionParam, navigate, user]);

  useEffect(() => {
    if (!isNativeCapacitorPlatform() || !user) return;
    return attachNotificationTapListener((target) => {
      if (target === 'daily-review') {
        navigate('/daily-review');
      } else {
        openCheckIn();
      }
    });
  }, [navigate, openCheckIn, user]);

  useEffect(() => {
    if (!isNativeCapacitorPlatform()) return;
    return attachNativeBackButton(() => {
      if (modalOpen) {
        closeCheckIn();
        return true;
      }
      if (document.querySelector('[role="dialog"]')) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return true;
      }
      if (location.pathname !== '/') {
        navigate(-1);
        return true;
      }
      return false;
    });
  }, [closeCheckIn, location.pathname, modalOpen, navigate]);

  return null;
}

function AppShell() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [refreshKey, setRefreshKey] = useState(0);
  const [otaReady, setOtaReady] = useState<{ shortSha: string; commitMessage?: string } | null>(null);
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    applyNativeSystemBars();
    if (import.meta.env.PROD && !isNativeCapacitorPlatform()) {
      registerSW({ immediate: true });
    }
    if (isNativeLiveUpdateSupported()) {
      // Confirm this bundle rendered cleanly so the rollback guard keeps it active
      markLiveBundleHealthy().catch(() => {});
    }
    const preloadKey = 'careeros_preload_reloaded';
    try {
      sessionStorage.removeItem(preloadKey);
    } catch {
      // ignore storage failure
    }
    const onPreloadError = () => {
      try {
        if (sessionStorage.getItem(preloadKey) === '1') return;
        sessionStorage.setItem(preloadKey, '1');
      } catch {
        // ignore storage failure
      }
      window.location.reload();
    };
    window.addEventListener('vite:preloadError', onPreloadError);
    return () => {
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, []);

  useEffect(() => {
    if (!isNativeLiveUpdateSupported()) return;
    let cancelled = false;
    let running = false;

    const runSilentOtaCheck = async () => {
      if (running || cancelled || !navigator.onLine) return;
      running = true;
      try {
        const result = await checkForLiveUpdate({ respectThrottle: true });
        if (cancelled) return;
        if (result.hasUpdate && result.latest) {
          if (getAutoApplyOta()) {
            const applied = await downloadAndApplyLiveUpdate(result.latest, false);
            if (!cancelled && applied.applied) {
              setOtaReady({
                shortSha: shortCommit(result.latest.commitSha),
                commitMessage: result.latest.commitMessage,
              });
            }
          } else {
            setOtaReady({
              shortSha: shortCommit(result.latest.commitSha),
              commitMessage: result.latest.commitMessage || 'New update available — open Settings to install.',
            });
          }
        } else if (result.current.pendingRestart) {
          setOtaReady({
            shortSha: result.current.shortSha,
          });
        }
      } catch {
        // Silent background check: error recorded in last OTA check error
      } finally {
        running = false;
      }
    };

    const onOnline = () => {
      runSilentOtaCheck();
      runThrottledNativeUsageAutoSync(getIstNowParts().date, authFetch).catch(() => {});
    };
    window.addEventListener('online', onOnline);
    const periodicTimer = window.setInterval(runSilentOtaCheck, 15 * 60 * 1000);

    const timer = window.setTimeout(runSilentOtaCheck, 3500);
    const autoUsageTimer = window.setTimeout(() => {
      if (navigator.onLine) {
        runThrottledNativeUsageAutoSync(getIstNowParts().date, authFetch).catch(() => {});
      }
    }, 6000);
    let handle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        runSilentOtaCheck();
        if (navigator.onLine) {
          runThrottledNativeUsageAutoSync(getIstNowParts().date, authFetch).catch(() => {});
        }
      }
    })
      .then((h) => {
        if (cancelled) h.remove().catch(() => {});
        else handle = h;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      window.clearInterval(periodicTimer);
      window.clearTimeout(timer);
      window.clearTimeout(autoUsageTimer);
      handle?.remove().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      hideNativeSplash();
    }
  }, [loading]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0D0C] text-[#F4F6F4] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="CareerOS"
            className="w-12 h-12 rounded-2xl object-cover"
          />
          <span className="font-display text-sm font-semibold tracking-tight text-[#A4AEA6]">
            Loading CareerOS…
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  return (
    <Layout onDataChanged={bump}>
      <ErrorBoundary
        resetKey={`${location.pathname}${location.search}`}
        fallbackTitle="Unable to render this page"
      >
        <Suspense
          fallback={
            <div className="min-h-[45vh] flex items-center justify-center">
              <div className="text-xs font-medium text-[#8E9890]">Loading view…</div>
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<DashboardPage refreshKey={refreshKey} />} />
            <Route path="/my-day" element={<MyDayPage onDataChanged={bump} />} />
            <Route path="/goals" element={<GoalsPage onDataChanged={bump} />} />
            <Route path="/progress" element={<ProgressPage refreshKey={refreshKey} onDataChanged={bump} />} />
            <Route path="/privacy-security" element={<PrivacySecurityPage />} />
            <Route path="/settings" element={<ProfilePage />} />
            <Route path="/timeline" element={<TimelinePage refreshKey={refreshKey} />} />
            <Route path="/analytics" element={<AnalyticsPage refreshKey={refreshKey} />} />
            <Route path="/learning" element={<LearningPage onDataChanged={bump} />} />
            <Route path="/curriculum" element={<Navigate to="/goals" replace />} />
            <Route path="/lms" element={<Navigate to="/goals" replace />} />
            <Route path="/skills" element={<SkillsPage onDataChanged={bump} />} />
            <Route path="/projects" element={<ProjectsPage onDataChanged={bump} />} />
            <Route path="/dev-activity" element={<DevelopmentActivityPage />} />
            <Route path="/activities" element={<ActivitiesPage onDataChanged={bump} />} />
            <Route path="/achievements" element={<AchievementsPage onDataChanged={bump} />} />
            <Route path="/opportunities" element={<OpportunitiesPage onDataChanged={bump} />} />
            <Route path="/communication" element={<CommunicationPage onDataChanged={bump} />} />
            <Route path="/networking" element={<NetworkingPage onDataChanged={bump} />} />
            <Route path="/time-tracker" element={<TimeTrackerPage onDataChanged={bump} />} />
            <Route path="/mobile-usage" element={<MobileUsagePage onDataChanged={bump} />} />
            <Route path="/knowledge" element={<KnowledgePage />} />
            <Route path="/resumes" element={<ResumesPage />} />
            <Route path="/daily-review" element={<DailyReviewPage onDataChanged={bump} />} />
            <Route path="/accountability" element={<AccountabilityPage onDataChanged={bump} />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/evidence" element={<EvidencePage onDataChanged={bump} />} />
            <Route path="/ai-assistant" element={<AIAssistantPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
      {otaReady && (
        <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-50 rounded-2xl bg-[#101412] text-[#F4F6F4] border border-[#B9FF62]/45 shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#B9FF62]">
              Update ready ({otaReady.shortSha})
            </div>
            <div className="text-[11px] text-[#C5CFC7] truncate">
              {otaReady.commitMessage || 'Latest GitHub build downloaded — no reinstall needed.'}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                applyPendingLiveUpdate().catch(() => {});
              }}
              className="px-3 py-1.5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-bold cursor-pointer hover:bg-[#a9f24e] transition"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => setOtaReady(null)}
              className="px-2 py-1.5 rounded-xl text-xs text-[#9AA39C] hover:text-white cursor-pointer"
              aria-label="Dismiss update banner"
            >
              Later
            </button>
          </div>
        </div>
      )}
      <DistractionRescueOverlay />
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <FocusTimerProvider>
          <AuthProvider>
            <SyncProvider>
              <ReminderProvider>
                <BrowserRouter>
                  <NativeShellBridge />
                  <AppShell />
                </BrowserRouter>
              </ReminderProvider>
            </SyncProvider>
          </AuthProvider>
        </FocusTimerProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
