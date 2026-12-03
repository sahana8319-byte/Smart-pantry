import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  BellOff,
  Calendar,
  CheckCircle2,
  Clock,
  VolumeX,
  X,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { PantryItem } from '../types/pantry';
import { stopAlarmChime } from '../utils/alarmAudio';
import { formatReadableDate, getDaysUntilExpiry } from '../utils/expiry';

interface AlarmOverlayModalProps {
  onEditItem: (item: PantryItem) => void;
}

function getRemainingDaysLabel(expiryDate: string | null | undefined): {
  text: string;
  toneClass: string;
} {
  if (!expiryDate) {
    return { text: 'Expiry date not set', toneClass: 'bg-amber-100 text-amber-900' };
  }
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) {
    return { text: 'Expiry date not set', toneClass: 'bg-amber-100 text-amber-900' };
  }
  if (days < 0) {
    const abs = Math.abs(days);
    return {
      text: abs === 1 ? 'Expired 1 day ago' : `Expired ${abs} days ago`,
      toneClass: 'bg-red-100 text-red-900',
    };
  }
  if (days === 0) {
    return { text: '0 days left · Expires today', toneClass: 'bg-red-100 text-red-900' };
  }
  if (days === 1) {
    return { text: '1 day remaining', toneClass: 'bg-amber-100 text-amber-900' };
  }
  if (days <= 3) {
    return { text: `${days} days remaining`, toneClass: 'bg-amber-100 text-amber-900' };
  }
  return { text: `${days} days remaining`, toneClass: 'bg-[#DCFCE7] text-[#14532D]' };
}

export const AlarmOverlayModal: React.FC<AlarmOverlayModalProps> = ({ onEditItem }) => {
  const {
    items,
    activeAlarmNotifications,
    isAlarmRinging,
    dismissAlarm,
    snoozeActiveAlarm,
    markConsumed,
    updateItem,
    markNotificationRead,
    snoozeNotification,
    settings,
  } = usePantry();

  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [inlineDates, setInlineDates] = useState<Record<string, string>>({});
  const [globalSnoozeMins, setGlobalSnoozeMins] = useState<number>(60);

  useEffect(() => {
    if (!isAlarmRinging) return;
    const timer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isAlarmRinging]);

  if (!isAlarmRinging) return null;

  const expiryAlerts = activeAlarmNotifications.filter(
    (n) => n.notificationType !== 'missing_expiry'
  );
  const missingAlerts = activeAlarmNotifications.filter(
    (n) => n.notificationType === 'missing_expiry'
  );

  const renderAlarmRow = (notif: (typeof activeAlarmNotifications)[number]) => {
    const item = items.find((i) => i.itemId === notif.itemId);
    const pendingDate = inlineDates[notif.itemId] ?? item?.expiryDate ?? '';
    const remaining = getRemainingDaysLabel(item?.expiryDate);

    return (
      <div
        key={notif.notificationId}
        className="rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-3.5 space-y-2.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-[#141D16]">{notif.productName}</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${remaining.toneClass}`}
              >
                {remaining.text}
              </span>
            </div>
            <div className="mt-1 text-xs text-[#4B584E]">
              {item ? (
                <>
                  Qty: <strong className="font-mono">{item.quantity} {item.unit}</strong> ·{' '}
                  {item.expiryDate ? (
                    <>
                      {item.expiryType === 'estimated' ? 'Estimated Date: ' : 'Expiry Date: '}
                      <strong className="font-mono">{formatReadableDate(item.expiryDate)}</strong>
                    </>
                  ) : (
                    <span className="font-semibold text-amber-800">Expiry date not set</span>
                  )}
                </>
              ) : (
                notif.message
              )}
            </div>
          </div>

          <span
            className={`text-[11px] font-semibold uppercase tracking-wide ${
              notif.notificationType === 'expiry_day' || notif.notificationType === 'expired'
                ? 'text-red-700'
                : notif.notificationType === 'missing_expiry'
                  ? 'text-amber-700'
                  : 'text-[#14532D]'
            }`}
          >
            {notif.notificationType === 'expiry_day'
              ? 'Expires Today'
              : notif.notificationType === 'missing_expiry'
                ? 'Expiry Date Not Set'
                : notif.notificationType.replace('_', ' ')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {item && (
            <>
              <button
                type="button"
                onClick={async () => {
                  await markConsumed(item.itemId);
                  await markNotificationRead(notif.notificationId);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#14532D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mark as used
              </button>

              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD1] bg-white px-2 py-1">
                <Calendar className="h-3.5 w-3.5 text-[#14532D]" />
                <span className="text-[11px] font-medium text-[#4B584E]">Update expiry date:</span>
                <input
                  type="date"
                  aria-label={`Update expiry date for ${item.productName}`}
                  value={pendingDate}
                  onChange={(e) =>
                    setInlineDates((prev) => ({ ...prev, [item.itemId]: e.target.value }))
                  }
                  className="text-xs font-mono focus:outline-none"
                />
                {pendingDate && pendingDate !== item.expiryDate && (
                  <button
                    type="button"
                    onClick={async () => {
                      await updateItem(item.itemId, {
                        expiryDate: pendingDate,
                        expiryType:
                          item.expiryType === 'none' ? 'manufacturer' : item.expiryType,
                      });
                      await markNotificationRead(notif.notificationId);
                    }}
                    className="rounded bg-[#F0F7F2] px-2 py-0.5 text-[11px] font-semibold text-[#14532D] hover:bg-[#DCFCE7] cursor-pointer"
                  >
                    Save Date
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  stopAlarmChime();
                  void dismissAlarm(false);
                  onEditItem(item);
                }}
                className="rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141D16] hover:bg-[#F3F5F2] cursor-pointer"
              >
                Full Edit
              </button>
            </>
          )}

          <select
            aria-label={`Remind me later for ${notif.productName}`}
            defaultValue=""
            onChange={(e) => {
              const mins = Number(e.target.value);
              if (mins > 0) {
                void snoozeNotification(notif.notificationId, mins);
              }
              e.target.value = '';
            }}
            className="rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
          >
            <option value="" disabled>
              Remind me later...
            </option>
            <option value="15">Remind me in 15 min</option>
            <option value="60">Remind me in 1 hour</option>
            <option value="180">Remind me in 3 hours</option>
            <option value="1440">Remind me tomorrow</option>
          </select>

          <button
            type="button"
            onClick={() => void markNotificationRead(notif.notificationId)}
            className="rounded-lg px-2 py-1.5 text-xs font-medium text-[#6A766D] hover:text-[#141D16] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1F15]/75 p-4 backdrop-blur-xs"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-screen-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#D4DDD1] bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Alarm Header */}
        <div className="flex items-center justify-between gap-4 bg-[#14532D] px-6 py-5 text-white">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15 animate-pulse">
              <AlarmClock className="h-7 w-7 text-white" />
            </div>
            <div>
              <div className="text-xs font-medium text-emerald-100">
                Smart Pantry Scheduled Alarm · {settings.alarmTime ?? '09:00'}
              </div>
              <h2 id="alarm-screen-title" className="font-display text-xl font-bold">
                Pantry Expiry Alarm ({activeAlarmNotifications.length})
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="font-mono text-lg font-bold tabular-nums">{clockText}</div>
              <div className="text-[11px] text-emerald-100">Active Alert</div>
            </div>
            <button
              type="button"
              onClick={() => void dismissAlarm(false)}
              aria-label="Close alarm overlay"
              className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Alerts Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {activeAlarmNotifications.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#4B584E]">
              All scheduled reminders are currently cleared.
            </div>
          ) : (
            <>
              {expiryAlerts.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="font-display text-sm font-bold text-[#141D16]">
                    Expiring &amp; Past-Due Products ({expiryAlerts.length})
                  </h3>
                  <div className="space-y-2.5">{expiryAlerts.map(renderAlarmRow)}</div>
                </section>
              )}

              {missingAlerts.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="font-display text-sm font-bold text-amber-800">
                    Products With Expiry Date Not Set ({missingAlerts.length})
                  </h3>
                  <div className="space-y-2.5">{missingAlerts.map(renderAlarmRow)}</div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Alarm Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E7E1] bg-[#F8F9F7] px-6 py-4">
          <button
            type="button"
            onClick={stopAlarmChime}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
          >
            <VolumeX className="h-3.5 w-3.5" />
            Silence Sound
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-lg border border-[#D4DDD1] bg-white overflow-hidden">
              <select
                aria-label="Snooze duration"
                value={globalSnoozeMins}
                onChange={(e) => setGlobalSnoozeMins(Number(e.target.value))}
                className="bg-transparent px-2.5 py-2 text-xs font-medium text-[#4B584E] focus:outline-none"
              >
                <option value={15}>15 min</option>
                <option value={60}>1 hour</option>
                <option value={180}>3 hours</option>
                <option value={1440}>Tomorrow</option>
              </select>
              <button
                type="button"
                onClick={() => void snoozeActiveAlarm(globalSnoozeMins)}
                className="inline-flex items-center gap-1.5 border-l border-[#D4DDD1] px-3 py-2 text-xs font-semibold text-[#141D16] hover:bg-[#F3F5F2] cursor-pointer"
              >
                <Clock className="h-3.5 w-3.5 text-[#14532D]" />
                Remind me later
              </button>
            </div>
            <button
              type="button"
              onClick={() => void dismissAlarm(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
            >
              <BellOff className="h-3.5 w-3.5" />
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
