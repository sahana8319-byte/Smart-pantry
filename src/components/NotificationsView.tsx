import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellRing,
  CalendarPlus,
  Check,
  CheckCheck,
  Clock,
  Info,
  Loader2,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePantry } from '../context/PantryContext';
import {
  getConfiguredVapidKey,
  hasSyncedFcmToken,
  isRunningInIframe,
  registerPushMessaging,
  showBrowserNotification,
} from '../firebase/messaging';
import {
  formatReadableDate,
  getDaysUntilExpiry,
  getEffectiveStatus,
} from '../utils/expiry';

export const NotificationsView: React.FC = () => {
  const { user } = useAuth();
  const {
    items,
    notifications,
    reminderSchedules,
    settings,
    updateSettings,
    updateItem,
    markConsumed,
    markNotificationRead,
    markAllNotificationsRead,
    snoozeNotification,
    triggerAlarmNow,
  } = usePantry();

  const [permissionState, setPermissionState] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [fcmSynced, setFcmSynced] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    text: string;
    tone: 'success' | 'warning';
  } | null>(null);
  const [liveTime, setLiveTime] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [quickDates, setQuickDates] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLiveTime(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isVerifiedFirebaseUser = Boolean(
    user && !user.isDemoSession && user.emailVerified
  );
  const hasVapidKey = Boolean(getConfiguredVapidKey());

  useEffect(() => {
    let active = true;
    if (!isVerifiedFirebaseUser || !user?.userId) {
      setFcmSynced(false);
      return;
    }
    void hasSyncedFcmToken(user.userId).then((synced) => {
      if (active) setFcmSynced(synced);
    });
    return () => {
      active = false;
    };
  }, [isVerifiedFirebaseUser, user?.userId]);

  const handleEnablePush = async () => {
    setPushLoading(true);
    setPushFeedback(null);
    try {
      const result = await registerPushMessaging(
        user?.userId ?? null,
        isVerifiedFirebaseUser
      );
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPermissionState(Notification.permission);
      }
      setFcmSynced((prev) => result.fcmSynced || prev);
      setPushFeedback({
        text: result.message,
        tone: result.ok && (result.fcmSynced || !hasVapidKey) ? 'success' : 'warning',
      });
      if (result.ok) {
        await updateSettings({ notificationEnabled: true });
      }
    } catch (err) {
      setPushFeedback({
        text:
          err instanceof Error
            ? `Could not sync notifications: ${err.message}`
            : 'Could not sync browser notifications.',
        tone: 'warning',
      });
    } finally {
      setPushLoading(false);
    }
  };

  const handleSendTestAlert = () => {
    const activeDated = items
      .filter((i) => getEffectiveStatus(i) === 'active' && i.expiryDate)
      .map((item) => ({ item, days: getDaysUntilExpiry(item.expiryDate) }))
      .filter((entry): entry is { item: (typeof items)[number]; days: number } => entry.days !== null)
      .sort((a, b) => a.days - b.days);

    const expiringToday = activeDated.filter((e) => e.days === 0);
    const expiringSoon = activeDated.filter((e) => e.days > 0 && e.days <= 7);

    let title = 'Smart Pantry Expiry Alarm';
    let body = 'Your Smart Pantry alarm reminders are active and ready.';

    if (expiringToday.length > 0) {
      title =
        expiringToday.length === 1
          ? `ALARM — Expiring Today: ${expiringToday[0].item.productName}`
          : `ALARM — ${expiringToday.length} Products Expiring Today`;
      const todayList = expiringToday
        .map((e) => `${e.item.productName} (${e.item.quantity} ${e.item.unit})`)
        .join(', ');
      body = `Use today: ${todayList}.`;
      if (expiringSoon.length > 0) {
        body += ` Plus ${expiringSoon.length} more expiring within 7 days.`;
      }
    } else if (expiringSoon.length > 0) {
      title =
        expiringSoon.length === 1
          ? `Upcoming Expiry: ${expiringSoon[0].item.productName}`
          : `${expiringSoon.length} Products Expiring Soon`;
      body = expiringSoon
        .slice(0, 5)
        .map(
          (e) =>
            `${e.item.productName} (${e.days === 1 ? 'tomorrow' : `in ${e.days} days`})`
        )
        .join(', ');
    } else if (activeDated.length > 0) {
      const next = activeDated[0];
      body = `Next expiring item: ${next.item.productName} (${next.item.quantity} ${next.item.unit}) on ${formatReadableDate(
        next.item.expiryDate
      )}.`;
    }

    const sent = showBrowserNotification(title, body, `smart-pantry-summary-${Date.now()}`);
    if (!sent) {
      const iframeHint = isRunningInIframe()
        ? ' Open the app directly in a new browser tab if embedded preview blocks permissions.'
        : '';
      setPushFeedback({
        text: `Browser notification permission is not granted yet. Click "Enable Browser & Push Notifications" first.${iframeHint}`,
        tone: 'warning',
      });
    } else {
      setPushFeedback({
        text: `Browser alarm notification sent: ${body}`,
        tone: 'success',
      });
    }
  };

  const urgencyRank: Record<string, number> = {
    expiry_day: 0,
    expired: 1,
    '1_day': 2,
    '3_days': 3,
    missing_expiry: 4,
    '7_days': 5,
  };

  const sortedNotifications = [...notifications].sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    const dateCmp = b.scheduledDate.localeCompare(a.scheduledDate);
    if (dateCmp !== 0) return dateCmp;
    const rankDiff = (urgencyRank[a.notificationType] ?? 9) - (urgencyRank[b.notificationType] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    return a.productName.localeCompare(b.productName);
  });

  const missingExpiryItems = items.filter(
    (i) => getEffectiveStatus(i) !== 'consumed' && (!i.expiryDate || i.expiryType === 'none')
  );

  const expiringTodayCount = items.filter(
    (i) => getEffectiveStatus(i) === 'active' && getDaysUntilExpiry(i.expiryDate) === 0
  ).length;

  const sortedSchedules = [...reminderSchedules].sort((a, b) => {
    const aCancelled = a.status === 'cancelled' ? 1 : 0;
    const bCancelled = b.status === 'cancelled' ? 1 : 0;
    if (aCancelled !== bCancelled) return aCancelled - bCancelled;
    const dateCmp = a.scheduledDate.localeCompare(b.scheduledDate);
    if (dateCmp !== 0) return dateCmp;
    return a.productName.localeCompare(b.productName);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
            Expiry Alarm Clock &amp; Reminders
          </h1>
          <p className="mt-1 text-sm text-[#4B584E]">
            Configure daily alarm times, audible chimes, pre-expiry &amp; expiry-day alerts, and
            missing-expiry reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerAlarmNow('all')}
            disabled={notifications.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
          >
            <AlarmClock className="h-4 w-4" />
            Ring Alarm Screen
          </button>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD1] bg-white px-3.5 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2] cursor-pointer"
            >
              <CheckCheck className="h-4 w-4" />
              Dismiss All ({unreadCount})
            </button>
          )}
        </div>
      </div>

      {/* Live Digital Alarm Status Banner */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#D4DDD1] bg-white p-5 sm:grid-cols-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F0F7F2] text-[#14532D]">
            <AlarmClock className="h-6 w-6" />
          </div>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#6A766D]">
              Current Clock
            </div>
            <div className="font-mono text-xl font-bold text-[#141D16] tabular-nums">
              {liveTime}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:border-l sm:border-[#E3E7E1] sm:pl-5">
          <div>
            <label htmlFor="alarm-time-input" className="block text-xs font-semibold text-[#141D16]">
              Daily Alarm Time
            </label>
            <div className="text-[11px] text-[#6A766D]">
              Triggers once per day with duplicate guard
            </div>
          </div>
          <input
            id="alarm-time-input"
            type="time"
            value={settings.alarmTime ?? '09:00'}
            onChange={(e) =>
              void updateSettings({
                alarmTime: e.target.value || '09:00',
                timezoneOffsetMinutes: new Date().getTimezoneOffset(),
              })
            }
            className="rounded-lg border border-[#D4DDD1] bg-[#F8F9F7] px-3 py-1.5 font-mono text-sm font-semibold text-[#141D16]"
          />
        </div>

        <div className="flex items-center justify-between gap-3 sm:border-l sm:border-[#E3E7E1] sm:pl-5">
          <div>
            <div className="text-xs font-semibold text-[#141D16]">Alarm Sound Chime</div>
            <div className="text-[11px] text-[#6A766D]">
              Play chime when alarm rings in browser
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#14532D]">
            <Volume2 className="h-4 w-4" />
            <input
              type="checkbox"
              checked={settings.alarmSoundEnabled !== false}
              onChange={(e) => void updateSettings({ alarmSoundEnabled: e.target.checked })}
              className="h-4 w-4 accent-[#14532D]"
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Schedule & Browser Limitations Panel */}
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-4 space-y-4">
          <h2 className="font-display text-base font-bold text-[#141D16]">
            Customizable Alarm Schedule
          </h2>
          <p className="text-xs text-[#4B584E]">
            Duplicate alarms for the same product, milestone, and date are automatically blocked.
          </p>

          <div className="space-y-2.5 text-xs">
            {[
              { key: 'sevenDaysBefore' as const, label: '7 days before expiry' },
              { key: 'threeDaysBefore' as const, label: '3 days before expiry' },
              { key: 'oneDayBefore' as const, label: '1 day before expiry' },
              { key: 'onExpiryDate' as const, label: 'On the expiry date (Alarm Priority)' },
            ].map((pref) => (
              <label
                key={pref.key}
                className="flex items-center justify-between rounded-lg border border-[#E3E7E1] px-3 py-2.5 cursor-pointer"
              >
                <span className="font-medium text-[#141D16]">{pref.label}</span>
                <input
                  type="checkbox"
                  checked={settings.reminderPreferences[pref.key]}
                  onChange={(e) =>
                    void updateSettings({
                      reminderPreferences: {
                        ...settings.reminderPreferences,
                        [pref.key]: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-[#14532D]"
                />
              </label>
            ))}

            <label className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 cursor-pointer">
              <span className="font-medium text-amber-950">
                Remind products missing expiry dates
              </span>
              <input
                type="checkbox"
                checked={settings.remindMissingExpiry !== false}
                onChange={(e) => void updateSettings({ remindMissingExpiry: e.target.checked })}
                className="h-4 w-4 accent-[#14532D]"
              />
            </label>
          </div>

          <div className="border-t border-[#E3E7E1] pt-4 space-y-2.5">
            <div className="text-xs font-semibold text-[#141D16]">
              Browser &amp; Background Push Sync
            </div>
            <div className="space-y-1 text-xs text-[#4B584E]">
              <p>
                Browser permission:{' '}
                <span className="font-mono font-semibold text-[#141D16]">{permissionState}</span>
              </p>
              <p>
                FCM background token:{' '}
                <span className="font-mono font-semibold text-[#141D16]">
                  {fcmSynced ? 'synced' : hasVapidKey ? 'not-synced' : 'vapid-key-not-set'}
                </span>
              </p>
            </div>
            <button
              type="button"
              disabled={pushLoading}
              onClick={handleEnablePush}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
            >
              {pushLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Syncing Notifications...
                </>
              ) : (
                <>
                  <BellRing className="h-3.5 w-3.5" />
                  {permissionState === 'granted'
                    ? 'Sync Browser & FCM Token'
                    : 'Enable Browser & Push Notifications'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSendTestAlert}
              className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3.5 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2] cursor-pointer"
            >
              Send Browser Alert Now
            </button>

            {pushFeedback && (
              <div
                className={`rounded-lg border p-2.5 text-[11px] ${
                  pushFeedback.tone === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-[#D4DDD1] bg-[#F0F7F2] text-[#14532D]'
                }`}
              >
                {pushFeedback.text}
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-[#F8F9F7] p-3 text-[11px] text-[#4B584E] leading-relaxed">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#14532D]" />
              <div>
                <span className="font-semibold text-[#141D16]">Web Push vs. Native Alarm Limits:</span>{' '}
                Full-screen alarm chime + visual ring trigger automatically whenever Smart Pantry is
                open. When closed, persistent <code className="font-mono">reminder_schedules</code>{' '}
                rely on the 15-minute <code className="font-mono">dailyExpiryReminderJob</code> Cloud
                Function sending high-priority Web Push notifications to your service worker (requires{' '}
                <code className="font-mono">VITE_FIREBASE_VAPID_KEY</code> + Firebase Blaze deployment{' '}
                <code className="font-mono">firebase deploy --only functions</code>). Web browsers
                cannot ring continuous alarm audio while completely closed or force-stopped—true OS-level
                closed-app alarm ringing requires a native mobile app.
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Missing Expiry Queue + Persistent Schedules + Alarm Feed */}
        <div className="space-y-6 lg:col-span-8">
          {/* Separate Missing Expiry Dates Reminder Queue */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-amber-950">
                  Expiry Date Not Set Queue ({missingExpiryItems.length})
                </h2>
                <p className="text-xs text-amber-900">
                  Items added from bills or barcodes with <strong>Expiry date not set</strong>{' '}
                  stay here until you enter a printed or estimated date.
                </p>
              </div>
              {missingExpiryItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => triggerAlarmNow('missing')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  <AlarmClock className="h-3.5 w-3.5" />
                  Ring Missing-Date Alarm
                </button>
              )}
            </div>

            {missingExpiryItems.length === 0 ? (
              <p className="text-xs text-[#4B584E]">
                Every active product has either a printed or estimated expiry date.
              </p>
            ) : (
              <div className="divide-y divide-amber-200/70">
                {missingExpiryItems.map((item) => (
                  <div
                    key={item.itemId}
                    className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="text-xs">
                      <span className="font-semibold text-[#141D16]">{item.productName}</span>
                      <span className="text-[#6A766D] ml-1.5 tabular-nums">
                        · {item.quantity} {item.unit} · Purchased {formatReadableDate(item.purchaseDate)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        aria-label={`Set expiry date for ${item.productName}`}
                        value={quickDates[item.itemId] ?? ''}
                        onChange={(e) =>
                          setQuickDates((prev) => ({ ...prev, [item.itemId]: e.target.value }))
                        }
                        className="rounded border border-amber-300 bg-white px-2 py-1 text-xs font-mono"
                      />
                      {quickDates[item.itemId] && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateItem(item.itemId, {
                              expiryDate: quickDates[item.itemId],
                              expiryType: 'manufacturer',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded bg-[#14532D] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
                        >
                          <CalendarPlus className="h-3 w-3" />
                          Save Date
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void markConsumed(item.itemId)}
                        className="rounded border border-[#D4DDD1] bg-white px-2.5 py-1 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                      >
                        Mark as used
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Persistent Reminder Schedules Table */}
          <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E7E1] pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#141D16]">
                  Persistent Reminder Schedules ({sortedSchedules.length})
                </h2>
                <p className="text-xs text-[#4B584E]">
                  Auto-created on add, recalculated on expiry edit, and cancelled on consume/delete.
                </p>
              </div>
              <span className="font-mono text-xs text-[#6A766D] tabular-nums">
                {sortedSchedules.filter((s) => s.status === 'scheduled').length} pending ·{' '}
                {sortedSchedules.filter((s) => s.status === 'delivered').length} delivered
              </span>
            </div>

            {sortedSchedules.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6A766D]">
                No reminder schedules queued yet. Schedules appear automatically whenever items are
                added.
              </p>
            ) : (
              <div className="max-h-64 overflow-y-auto overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E3E7E1] text-[#6A766D]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Product</th>
                      <th className="py-2 pr-3 font-medium">Milestone</th>
                      <th className="py-2 pr-3 font-medium">Scheduled</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 font-medium">Delivery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F5F2]">
                    {sortedSchedules.slice(0, 30).map((sched) => (
                      <tr
                        key={sched.scheduleId}
                        className={sched.status === 'cancelled' ? 'opacity-50' : ''}
                      >
                        <td className="py-2 pr-3 font-semibold text-[#141D16]">
                          {sched.productName}
                        </td>
                        <td className="py-2 pr-3 text-[#4B584E]">
                          {sched.milestoneType === 'expiry_day'
                            ? 'Expiry day'
                            : sched.milestoneType === 'missing_expiry'
                              ? 'Expiry date not set'
                              : sched.milestoneType.replace('_', ' ')}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[#4B584E] tabular-nums">
                          {formatReadableDate(sched.scheduledDate)} · {sched.alarmTime}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold capitalize ${
                              sched.status === 'delivered'
                                ? 'bg-[#DCFCE7] text-[#14532D]'
                                : sched.status === 'snoozed'
                                  ? 'bg-amber-100 text-amber-900'
                                  : sched.status === 'cancelled'
                                    ? 'bg-[#F3F5F2] text-[#6A766D]'
                                    : 'bg-[#F0F7F2] text-[#14532D]'
                            }`}
                          >
                            {sched.status}
                          </span>
                        </td>
                        <td className="py-2 font-mono text-[11px] text-[#6A766D]">
                          {sched.deliveryStatus}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Alarm & Notification History */}
          <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E7E1] pb-3.5">
              <h2 className="font-display text-base font-bold text-[#141D16]">
                Active &amp; Past Alarm Reminders ({sortedNotifications.length})
              </h2>
              <div className="flex items-center gap-3 text-xs tabular-nums">
                {expiringTodayCount > 0 && (
                  <span className="font-semibold text-red-700">
                    {expiringTodayCount} expiring today
                  </span>
                )}
                <span className="text-[#6A766D]">{unreadCount} active</span>
              </div>
            </div>

            {sortedNotifications.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#6A766D]">
                No expiry alarms queued yet. Items matching your enabled intervals or missing expiry
                dates will appear here.
              </div>
            ) : (
              <div className="divide-y divide-[#E3E7E1]">
                {sortedNotifications.map((notif) => (
                  <div
                    key={notif.notificationId}
                    className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                      notif.isRead ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          notif.notificationType === 'expired' ||
                          notif.notificationType === 'expiry_day'
                            ? 'bg-red-50 text-red-700'
                            : notif.notificationType === 'missing_expiry'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-[#F0F7F2] text-[#14532D]'
                        }`}
                      >
                        <Bell className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-[#141D16]">{notif.message}</p>
                        <p className="mt-0.5 text-xs text-[#6A766D]">
                          Alarm {notif.alarmTime ?? settings.alarmTime ?? '09:00'} · Scheduled{' '}
                          {formatReadableDate(notif.scheduledDate)} ·{' '}
                          {notif.notificationType === 'expiry_day'
                            ? 'expires today'
                            : notif.notificationType === 'missing_expiry'
                              ? 'expiry date not set'
                              : notif.notificationType.replace('_', ' ')}
                          {notif.snoozedUntil ? ' · Snoozed' : ''}
                          {notif.isDemoSample ? ' · Demo Sample' : ''}
                        </p>
                      </div>
                    </div>

                    {!notif.isRead && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void snoozeNotification(notif.notificationId, 60)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD1] px-2.5 py-1 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                        >
                          <Clock className="h-3 w-3" />
                          Remind me later
                        </button>
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(notif.notificationId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD1] px-2.5 py-1 text-xs font-medium text-[#14532D] hover:bg-[#F0F7F2] cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
