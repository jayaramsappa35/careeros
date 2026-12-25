import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { FocusTimerProvider } from './context/FocusTimerContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { SyncProvider } from './context/SyncContext.tsx';
import { ReminderProvider, useReminders } from './context/ReminderContext.tsx';
import { Layout } from './components/Layout.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './pages/AuthGate.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { TimelinePage } from './pages/TimelinePage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { LearningPage } from './pages/LearningPage.tsx';
import { SkillsPage } from './pages/SkillsPage.tsx';
import { ProjectsPage } from './pages/ProjectsPage.tsx';
import { ActivitiesPage } from './pages/ActivitiesPage.tsx';
import { AchievementsPage } from './pages/AchievementsPage.tsx';
import { OpportunitiesPage } from './pages/OpportunitiesPage.tsx';
import { CommunicationPage } from './pages/CommunicationPage.tsx';
import { NetworkingPage } from './pages/NetworkingPage.tsx';
import { GoalsPage } from './pages/GoalsPage.tsx';
import { KnowledgePage } from './pages/KnowledgePage.tsx';
import { ResumesPage } from './pages/ResumesPage.tsx';
import { AIAssistantPage } from './pages/AIAssistantPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { DailyReviewPage } from './pages/DailyReviewPage.tsx';
import { AccountabilityPage } from './pages/AccountabilityPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { EvidencePage } from './pages/EvidencePage.tsx';
import { TimeTrackerPage } from './pages/TimeTrackerPage.tsx';
import { MobileUsagePage } from './pages/MobileUsagePage.tsx';
import { MyDayPage } from './pages/MyDayPage.tsx';
import { ProgressPage } from './pages/ProgressPage.tsx';
import { PrivacySecurityPage } from './pages/PrivacySecurityPage.tsx';
import {
  applyNativeSystemBars,
  attachNativeBackButton,
  attachNotificationTapListener,
  hideNativeSplash,
  isNativeCapacitorPlatform,
} from './lib/nativeShell.ts';
import { registerSW } from 'virtual:pwa-register';

function NativeShellBridge() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { openCheckIn, closeCheckIn, modalOpen } = useReminders();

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
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    applyNativeSystemBars();
    if (import.meta.env.PROD && !isNativeCapacitorPlatform()) {
      registerSW({ immediate: true });
    }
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
            src="/src/assets/images/careeros_app_icon_1798127087840.jpg"
            alt="CareerOS"
            referrerPolicy="no-referrer"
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
      </ErrorBoundary>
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
