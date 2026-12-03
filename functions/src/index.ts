import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onSchedule } from 'firebase-functions/v2/scheduler';

const app = initializeApp();
const FIRESTORE_DATABASE_ID = 'ai-studio-smartpantryaigro-0d46df1c-c179-4809-b6f1-1b88734cb550';
const db = getFirestore(app, FIRESTORE_DATABASE_ID);

interface ReminderPreferences {
  sevenDaysBefore?: boolean;
  threeDaysBefore?: boolean;
  oneDayBefore?: boolean;
  onExpiryDate?: boolean;
}

interface UserSettingsDoc {
  reminderPreferences?: ReminderPreferences;
  alarmTime?: string;
  remindMissingExpiry?: boolean;
  timezoneOffsetMinutes?: number;
}

function getLocalDateAndMinutes(offsetMinutes: number): {
  dateIso: string;
  totalMinutes: number;
} {
  // JS getTimezoneOffset() = UTC - local (e.g. India UTC+5:30 => -330)
  const localMs = Date.now() - offsetMinutes * 60 * 1000;
  const local = new Date(localMs);
  return {
    dateIso: local.toISOString().slice(0, 10),
    totalMinutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

function parseAlarmMinutes(alarmTime: unknown): number {
  if (typeof alarmTime !== 'string' || !/^\d{2}:\d{2}$/.test(alarmTime)) {
    return 9 * 60;
  }
  const [h, m] = alarmTime.split(':').map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

function daysBetweenISO(todayIso: string, targetIso: string): number {
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const [ey, em, ed] = targetIso.split('-').map(Number);
  const today = Date.UTC(ty, tm - 1, td);
  const target = Date.UTC(ey, em - 1, ed);
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

export const dailyExpiryReminderJob = onSchedule(
  {
    schedule: 'every 15 minutes',
    timeZone: 'UTC',
  },
  async () => {
    const activeSnapshot = await db
      .collection('pantry_items')
      .where('status', '==', 'active')
      .get();

    const userSettingsCache = new Map<string, UserSettingsDoc>();
    const userAlerts = new Map<
      string,
      Array<{
        scheduleId: string;
        notificationId: string;
        productName: string;
        message: string;
        isToday: boolean;
        isMissing: boolean;
      }>
    >();

    for (const itemDoc of activeSnapshot.docs) {
      const data = itemDoc.data();
      const userId = String(data.userId || '');
      if (!userId) continue;

      let userSettings = userSettingsCache.get(userId);
      if (!userSettings) {
        const settingsSnap = await db.collection('user_settings').doc(userId).get();
        userSettings = settingsSnap.exists ? (settingsSnap.data() as UserSettingsDoc) : {};
        userSettingsCache.set(userId, userSettings);
      }

      const offsetMinutes =
        typeof userSettings.timezoneOffsetMinutes === 'number'
          ? userSettings.timezoneOffsetMinutes
          : 0;
      const { dateIso: todayIso, totalMinutes: localMinutes } =
        getLocalDateAndMinutes(offsetMinutes);
      const alarmTime =
        typeof userSettings.alarmTime === 'string' && /^\d{2}:\d{2}$/.test(userSettings.alarmTime)
          ? userSettings.alarmTime
          : '09:00';
      const alarmMinutes = parseAlarmMinutes(alarmTime);

      const expiryDate = typeof data.expiryDate === 'string' ? data.expiryDate : null;
      const expiryType = String(data.expiryType || 'none');
      const productName = String(data.productName || 'Grocery item').slice(0, 80);

      let notificationType: string | null = null;
      let message = '';

      if (!expiryDate || expiryType === 'none') {
        if (userSettings.remindMissingExpiry === false || localMinutes < alarmMinutes) {
          continue;
        }
        notificationType = 'missing_expiry';
        message = `${productName} does not have an expiry date set. Add a printed or estimated date to enable alarms.`;
      } else {
        const days = daysBetweenISO(todayIso, expiryDate);

        if (days < 0) {
          await itemDoc.ref.update({
            status: 'expired',
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        if (localMinutes < alarmMinutes) continue;

        const prefs: ReminderPreferences = userSettings.reminderPreferences ?? {
          sevenDaysBefore: true,
          threeDaysBefore: true,
          oneDayBefore: true,
          onExpiryDate: true,
        };

        if (days === 7 && prefs.sevenDaysBefore !== false) {
          notificationType = '7_days';
          message = `${productName} expires in 7 days.`;
        } else if (days === 3 && prefs.threeDaysBefore !== false) {
          notificationType = '3_days';
          message = `${productName} expires in 3 days.`;
        } else if (days === 1 && prefs.oneDayBefore !== false) {
          notificationType = '1_day';
          message = `${productName} expires tomorrow.`;
        } else if (days === 0 && prefs.onExpiryDate !== false) {
          notificationType = 'expiry_day';
          message = `${productName} expires today.`;
        } else if (days < 0) {
          notificationType = 'expired';
          message = `${productName} passed its expiry date (${Math.abs(days)}d ago).`;
        }
      }

      if (!notificationType) continue;

      const scheduleId = `sched-${itemDoc.id}-${notificationType}`.slice(0, 128);
      const schedRef = db.collection('reminder_schedules').doc(scheduleId);
      const schedSnap = await schedRef.get();
      if (schedSnap.exists) {
        const sData = schedSnap.data() ?? {};
        if (sData.status === 'cancelled' || sData.status === 'dismissed') continue;
        if (sData.deliveryStatus === 'push_sent') continue;
        if (
          sData.status === 'snoozed' &&
          typeof sData.snoozedUntil === 'string' &&
          new Date(sData.snoozedUntil).getTime() > Date.now()
        ) {
          continue;
        }
      }

      // Duplicate notification prevention via deterministic notificationId per item + milestone + date
      const notificationId = `notif-${itemDoc.id}-${notificationType}-${todayIso}`.slice(0, 128);
      const notifRef = db.collection('notifications').doc(notificationId);
      const existingNotif = await notifRef.get();
      if (existingNotif.exists) {
        const nData = existingNotif.data() ?? {};
        if (nData.isRead === true) continue;
        if (
          typeof nData.snoozedUntil === 'string' &&
          new Date(nData.snoozedUntil).getTime() > Date.now()
        ) {
          continue;
        }
      } else {
        await notifRef.set({
          notificationId,
          userId,
          itemId: itemDoc.id,
          productName,
          message,
          scheduledDate: todayIso,
          notificationType,
          alarmTime,
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      if (!schedSnap.exists) {
        await schedRef.set({
          scheduleId,
          userId,
          itemId: itemDoc.id,
          productName,
          expiryDate,
          milestoneType: notificationType,
          scheduledDate: todayIso,
          alarmTime,
          status: 'scheduled',
          deliveryStatus: 'pending',
          notificationId,
          snoozedUntil: null,
          deliveredAt: null,
          cancelledAt: null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const list = userAlerts.get(userId) ?? [];
      list.push({
        scheduleId,
        notificationId,
        productName,
        message,
        isToday: notificationType === 'expiry_day' || notificationType === 'expired',
        isMissing: notificationType === 'missing_expiry',
      });
      userAlerts.set(userId, list);
    }

    // Send background FCM push notifications to registered user devices and record delivery status
    for (const [userId, alerts] of userAlerts.entries()) {
      const tokenSnap = await db.collection('user_fcm_tokens').doc(userId).get();
      const tokens = tokenSnap.exists
        ? (tokenSnap.data()?.tokens as string[] | undefined)
        : undefined;
      if (!tokens || tokens.length === 0) continue;

      const todayAlerts = alerts.filter((a) => a.isToday);
      const upcomingAlerts = alerts.filter((a) => !a.isToday && !a.isMissing);
      const missingAlerts = alerts.filter((a) => a.isMissing);

      let summary = '';
      if (todayAlerts.length > 0) {
        const names = todayAlerts.map((a) => a.productName).join(', ');
        summary = `ALARM — Urgent (${todayAlerts.length}): ${names}.`;
        if (upcomingAlerts.length > 0) {
          summary += ` Upcoming: ${upcomingAlerts.map((a) => a.productName).join(', ')}.`;
        }
      } else if (upcomingAlerts.length > 0) {
        summary =
          upcomingAlerts.length === 1
            ? upcomingAlerts[0].message
            : `${upcomingAlerts.length} pantry items expiring soon: ${upcomingAlerts
                .map((a) => a.productName)
                .join(', ')}.`;
      } else if (missingAlerts.length > 0) {
        summary = `${missingAlerts.length} pantry item(s) still need expiry dates: ${missingAlerts
          .map((a) => a.productName)
          .slice(0, 4)
          .join(', ')}.`;
      }

      if (!summary) continue;

      const todayIso = new Date().toISOString().slice(0, 10);
      try {
        const response = await getMessaging().sendEachForMulticast({
          tokens,
          notification: {
            title: 'Smart Pantry Expiry Alarm',
            body: summary,
          },
          webpush: {
            notification: {
              requireInteraction: true,
              vibrate: [300, 150, 300, 150, 300],
            },
            fcmOptions: {
              link: '/?alarm=1',
            },
          },
          data: {
            alarm: '1',
            scheduledDate: todayIso,
            notificationId: alerts[0]?.notificationId ?? 'smart-pantry-alarm',
          },
        });

        const deliveryStatus = response.successCount > 0 ? 'push_sent' : 'push_failed';
        const batch = db.batch();
        for (const alert of alerts) {
          batch.update(db.collection('reminder_schedules').doc(alert.scheduleId), {
            status: response.successCount > 0 ? 'delivered' : 'scheduled',
            deliveryStatus,
            notificationId: alert.notificationId,
            deliveredAt: response.successCount > 0 ? FieldValue.serverTimestamp() : null,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        console.error('FCM multicast push error for user:', userId, err);
        const batch = db.batch();
        for (const alert of alerts) {
          batch.update(db.collection('reminder_schedules').doc(alert.scheduleId), {
            deliveryStatus: 'push_failed',
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();
      }
    }
  }
);
