import { Bell, BellRing, CheckCircle2, Layers, Pause, Play, RefreshCw, ShieldAlert, Smartphone } from 'lucide-react';
import { useReminders } from '../context/ReminderContext.tsx';
import { useSync } from '../context/SyncContext.tsx';
import { isNativeCapacitor } from '../lib/notifications.ts';
import { Field, PrimaryButton, SecondaryButton, SurfaceCard, inputClass } from './ui/Primitives.tsx';

export function ReminderSettingsCard() {
  const {
    preferences,
    popupSettings,
    nativePopupPerms,
    permission,
    savePreferences,
    savePopupSettings,
    refreshNativePopupPerms,
    openOverlayPermission,
    openFullScreenPermission,
    enableNotifications,
    sendTestNotification,
    sendTestPopup,
    pauseReminders,
    resumeReminders,
    openCheckIn,
  } = useReminders();
  const { openPanel, pendingCount, conflictCount, failedCount } = useSync();

  const nativeMode = isNativeCapacitor();
  const TIMEZONES = [
    'Asia/Kolkata',
    'UTC',
    'Asia/Singapore',
    'Asia/Dubai',
    'Europe/London',
    'America/New_York',
    'America/Los_Angeles',
  ];

  return (
    <SurfaceCard className="p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#B9FF62]" /> Strict Hourly Accountability &amp; Daily Report
          </h2>
          <p className="mt-1 text-xs text-[#647066] dark:text-[#8E9890]">
            Default 60-minute interval from 8:00 AM to 10:00 PM ({preferences.timezone || 'Asia/Kolkata'}) with a 9:30 PM daily accountability report.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SecondaryButton
            type="button"
            className="min-h-[44px] sm:min-h-[38px] text-xs"
            onClick={preferences.paused ? resumeReminders : pauseReminders}
          >
            {preferences.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{preferences.paused ? 'Resume' : 'Pause'}</span>
          </SecondaryButton>
          <PrimaryButton type="button" className="min-h-[44px] sm:min-h-[38px] text-xs" onClick={openCheckIn}>
            Check In Now
          </PrimaryButton>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Field label="Interval (minutes)">
          <select
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.intervalMinutes}
            onChange={(e) => savePreferences({ intervalMinutes: Number(e.target.value) })}
          >
            {[30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>Every {m} min</option>
            ))}
          </select>
        </Field>
        <Field label="Overdue Follow-Up">
          <select
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.followUpMinutes ?? 15}
            onChange={(e) => savePreferences({ followUpMinutes: Number(e.target.value) })}
          >
            <option value={0}>Off</option>
            {[10, 15, 30, 45].map((m) => (
              <option key={m} value={m}>Every {m} min</option>
            ))}
          </select>
        </Field>
        <Field label="Daily Plan Time">
          <input
            type="time"
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.dailyPlanTime || '08:30'}
            onChange={(e) => savePreferences({ dailyPlanTime: e.target.value })}
          />
        </Field>
        <Field label="Evening Report Time">
          <input
            type="time"
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.dailyReviewTime}
            onChange={(e) => savePreferences({ dailyReviewTime: e.target.value })}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3.5">
        <Field label="Active Start">
          <select
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.activeStartHour}
            onChange={(e) => savePreferences({ activeStartHour: Number(e.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
            ))}
          </select>
        </Field>
        <Field label="Active End">
          <select
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.activeEndHour}
            onChange={(e) => savePreferences({ activeEndHour: Number(e.target.value) })}
          >
            {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
            ))}
          </select>
        </Field>
        <Field label="Quiet Start">
          <select
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.quietStartHour}
            onChange={(e) => savePreferences({ quietStartHour: Number(e.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
            ))}
          </select>
        </Field>
        <Field label="Quiet End">
          <select
            className={`${inputClass} tabular-nums text-sm`}
            value={preferences.quietEndHour}
            onChange={(e) => savePreferences({ quietEndHour: Number(e.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
            ))}
          </select>
        </Field>
        <Field label="Timezone">
          <select
            className={`${inputClass} text-sm`}
            value={preferences.timezone || 'Asia/Kolkata'}
            onChange={(e) => savePreferences({ timezone: e.target.value })}
          >
            {TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
        </Field>
      </div>

      {/* Auto Pop-Up On Screen at End of Hour */}
      <div className="rounded-2xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
              End-of-Hour Screen Pop-Up
            </h3>
            <p className="text-xs text-[#647066] dark:text-[#8E9890] mt-0.5">
              Automatically pops the Check-In screen open if you haven&apos;t entered the app after the hourly notification.
            </p>
          </div>
          <SecondaryButton
            type="button"
            className="min-h-[44px] sm:min-h-[38px] text-xs"
            onClick={sendTestPopup}
          >
            <BellRing className="w-3.5 h-3.5 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Test Screen Pop-Up (3s)</span>
          </SecondaryButton>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <label className="flex items-center gap-2.5 min-h-[44px] text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={popupSettings.autoPopupOnEndOfHour}
              onChange={(e) => savePopupSettings({ autoPopupOnEndOfHour: e.target.checked })}
              className="w-4 h-4 accent-[#B9FF62]"
            />
            <span>Pop up check-in automatically after notification</span>
          </label>

          <Field label="Pop-up delay if app wasn't opened">
            <select
              className={`${inputClass} tabular-nums text-sm`}
              disabled={!popupSettings.autoPopupOnEndOfHour}
              value={popupSettings.autoPopupDelayMinutes}
              onChange={(e) => savePopupSettings({ autoPopupDelayMinutes: Number(e.target.value) })}
            >
              <option value={0}>Immediately at end of hour (0m)</option>
              <option value={1}>1 min after notification (Recommended)</option>
              <option value={2}>2 min after notification</option>
              <option value={5}>5 min after notification</option>
            </select>
          </Field>
        </div>

        {nativeMode && (
          <div className="pt-2 border-t border-[#E2E7E1] dark:border-[#242A25] space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#5A665C] dark:text-[#9AA39C]">
              <span>Android APK Screen Pop-Up Permissions</span>
              <button
                type="button"
                onClick={refreshNativePopupPerms}
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2">
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  {nativePopupPerms.canDrawOverlays ? (
                    <CheckCircle2 className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[#FF7A3D] shrink-0" />
                  )}
                  <span className="truncate font-medium">
                    {nativePopupPerms.canDrawOverlays
                      ? 'Pop over other apps: Allowed'
                      : 'Pop over other apps: Required'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openOverlayPermission}
                  className="min-h-[36px] px-2.5 rounded-lg bg-[#B9FF62] text-[#0B0D0C] text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  {nativePopupPerms.canDrawOverlays ? 'Manage' : 'Allow'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#242A25] px-3 py-2">
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  {nativePopupPerms.canUseFullScreenIntent ? (
                    <CheckCircle2 className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62] shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[#FF7A3D] shrink-0" />
                  )}
                  <span className="truncate font-medium">
                    {nativePopupPerms.canUseFullScreenIntent
                      ? 'Lockscreen full-screen: Allowed'
                      : 'Lockscreen full-screen: Review'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openFullScreenPermission}
                  className="min-h-[36px] px-2.5 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  Settings
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EAEEE9] dark:border-[#202621]">
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2.5 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.enabled}
              onChange={(e) => savePreferences({ enabled: e.target.checked })}
              className="w-4 h-4 accent-[#B9FF62]"
            />
            <span>Enable mandatory hourly check-ins</span>
          </label>
          <label className="flex items-center gap-2.5 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.dailyPlanEnabled ?? true}
              onChange={(e) => savePreferences({ dailyPlanEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#B9FF62]"
            />
            <span>Morning daily plan reminder ({preferences.dailyPlanTime || '08:30'})</span>
          </label>
          <label className="flex items-center gap-2.5 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.dailyReviewEnabled}
              onChange={(e) => savePreferences({ dailyReviewEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#B9FF62]"
            />
            <span>Evening accountability report reminder ({preferences.dailyReviewTime || '21:30'})</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton type="button" className="min-h-[44px] text-sm" onClick={enableNotifications}>
            <Bell className="w-4 h-4" />
            <span>
              {permission === 'granted'
                ? 'Notifications On'
                : permission === 'denied'
                ? 'Blocked in OS'
                : permission === 'unsupported'
                ? 'In-App Only'
                : 'Enable Notifications'}
            </span>
          </SecondaryButton>
          <SecondaryButton type="button" className="min-h-[44px] text-sm" onClick={sendTestNotification}>
            <BellRing className="w-4 h-4 text-[#4B8200] dark:text-[#B9FF62]" />
            <span>Send Test Notification</span>
          </SecondaryButton>
          <SecondaryButton type="button" className="min-h-[44px] text-sm" onClick={openPanel}>
            <span>
              Offline Queue ({pendingCount + failedCount + conflictCount})
            </span>
          </SecondaryButton>
        </div>
      </div>

      <div className="rounded-xl bg-[#F4F6F3] dark:bg-[#0E110F] border border-[#E2E7E1] dark:border-[#242A25] p-4 flex items-start gap-3 text-sm text-[#5A665C] dark:text-[#9AA39C]">
        <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-[#D15115] dark:text-[#FF7A3D]" />
        <p>
          {nativeMode
            ? 'Android APK mode: Grant "Pop over other apps" above so CareerOS pops onto your screen at the end of an hour if you haven’t opened the app after the notification. Set Battery Usage to Unrestricted in Android Settings for exact background alarms.'
            : 'Browser notifications use the Web Notification API. While a tab is open or when you switch back after an end-of-hour notification, CareerOS pops the check-in screen open automatically. For true pop-over-any-app background wakeups, install the Android APK.'}
        </p>
      </div>
    </SurfaceCard>
  );
}
