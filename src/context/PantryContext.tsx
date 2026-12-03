import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import { showBrowserNotification } from '../firebase/messaging';
import {
  AppNotification,
  PantryItem,
  ReceiptRecord,
  ReminderSchedule,
  UserSettings,
} from '../types/pantry';
import {
  buildExpectedSchedulesForItem,
  buildSampleDemoProducts,
  buildSampleDemoReceipts,
  syncNotificationsFromItems,
} from '../data/sampleProducts';
import { startAlarmChime, stopAlarmChime } from '../utils/alarmAudio';
import { addDaysToTodayISO, getDaysUntilExpiry } from '../utils/expiry';
import { generateSafeDocId, sanitizeProductString, VALIDATION_LIMITS } from '../utils/validation';
import { useAuth } from './AuthContext';

interface PantryContextValue {
  items: PantryItem[];
  receipts: ReceiptRecord[];
  notifications: AppNotification[];
  reminderSchedules: ReminderSchedule[];
  settings: UserSettings;
  activeAlarmNotifications: AppNotification[];
  isAlarmRinging: boolean;
  isSyncing: boolean;
  actionError: string | null;
  clearActionError: () => void;
  addItem: (
    draft: Omit<PantryItem, 'itemId' | 'userId' | 'createdAt' | 'updatedAt' | 'status'>
  ) => Promise<void>;
  updateItem: (itemId: string, updates: Partial<PantryItem>) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
  markConsumed: (itemId: string) => Promise<void>;
  restoreActive: (itemId: string) => Promise<void>;
  adjustQuantity: (itemId: string, delta: number) => Promise<void>;
  importReceiptItems: (
    receipt: Omit<ReceiptRecord, 'receiptId' | 'userId' | 'createdAt' | 'importStatus'>,
    drafts: Array<
      Omit<PantryItem, 'itemId' | 'userId' | 'createdAt' | 'updatedAt' | 'status' | 'receiptId'>
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  hasBillNumber: (billNumber: string) => boolean;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  snoozeNotification: (notificationId: string, minutes?: number) => Promise<void>;
  triggerAlarmNow: (mode?: 'all' | 'expiry' | 'missing') => void;
  dismissAlarm: (markRead?: boolean) => Promise<void>;
  snoozeActiveAlarm: (minutes?: number) => Promise<void>;
  updateSettings: (updates: Partial<UserSettings>) => Promise<void>;
  clearDemoSamples: () => void;
  loadDemoSamples: () => void;
}

const PantryContext = createContext<PantryContextValue | null>(null);

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function extractReadableError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      return err.message;
    }
    return err.message;
  }
  return fallback;
}

export const PantryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady } = useAuth();
  const userId = user?.userId ?? 'guest';
  const isDemoSession = Boolean(user?.isDemoSession);
  const isUnverifiedEmailUser = Boolean(user && !user.isDemoSession && !user.emailVerified);
  const isLiveFirestore = Boolean(user && !user.isDemoSession && user.emailVerified);

  const [items, setItems] = useState<PantryItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [reminderSchedules, setReminderSchedules] = useState<ReminderSchedule[]>([]);
  const [notificationsLoaded, setNotificationsLoaded] = useState(false);
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings>({
    userId,
    reminderPreferences: {
      sevenDaysBefore: true,
      threeDaysBefore: true,
      oneDayBefore: true,
      onExpiryDate: true,
    },
    notificationEnabled: false,
    defaultStorageLocation: 'Refrigerator',
    currencySymbol: '$',
    alarmTime: '09:00',
    alarmSoundEnabled: true,
    remindMissingExpiry: true,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
  });
  const [activeAlarmNotifications, setActiveAlarmNotifications] = useState<AppNotification[]>([]);
  const [isAlarmRinging, setIsAlarmRinging] = useState(false);

  const expiredSyncAttemptedRef = useRef<Set<string>>(new Set());
  const persistingNotifIdsRef = useRef<Set<string>>(new Set());
  const scheduleMutationSigRef = useRef<Map<string, string>>(new Map());
  const initialNotifSyncDoneRef = useRef(false);
  const sessionTodayAlertSentRef = useRef(false);
  const firedAlarmIdsRef = useRef<Set<string>>(new Set());
  const urlAlarmTriggeredRef = useRef(false);

  const clearActionError = () => setActionError(null);

  const assertWritable = () => {
    if (isUnverifiedEmailUser) {
      const msg =
        'Please verify your email address first (click the verification link in your inbox, then click "I\'ve Verified — Refresh") before saving groceries to Cloud Firestore.';
      setActionError(msg);
      throw new Error(msg);
    }
  };

  // Effect for Demo Mode vs Live Firestore Mode
  useEffect(() => {
    if (!authReady) return;

    if (!user) {
      setItems([]);
      setReceipts([]);
      setNotifications([]);
      setReminderSchedules([]);
      setNotificationsLoaded(false);
      setSchedulesLoaded(false);
      setIsSyncing(false);
      setActionError(null);
      expiredSyncAttemptedRef.current.clear();
      persistingNotifIdsRef.current.clear();
      scheduleMutationSigRef.current.clear();
      initialNotifSyncDoneRef.current = false;
      sessionTodayAlertSentRef.current = false;
      return;
    }

    if (user.isDemoSession) {
      const demoItems = buildSampleDemoProducts(user.userId);
      const demoReceipts = buildSampleDemoReceipts(user.userId);
      setItems(demoItems);
      setReceipts(demoReceipts);
      setNotifications(
        syncNotificationsFromItems(demoItems, [], user.userId, settings.reminderPreferences, {
          alarmTime: settings.alarmTime ?? '09:00',
          remindMissingExpiry: settings.remindMissingExpiry ?? true,
        })
      );
      setReminderSchedules(
        demoItems.flatMap((item) =>
          buildExpectedSchedulesForItem(item, user.userId, {
            reminderPreferences: settings.reminderPreferences,
            alarmTime: settings.alarmTime ?? '09:00',
            remindMissingExpiry: settings.remindMissingExpiry ?? true,
          })
        )
      );
      setNotificationsLoaded(true);
      setSchedulesLoaded(true);
      setIsSyncing(false);
      setActionError(null);
      return;
    }

    if (!user.emailVerified) {
      setItems([]);
      setReceipts([]);
      setNotifications([]);
      setReminderSchedules([]);
      setNotificationsLoaded(false);
      setSchedulesLoaded(false);
      setIsSyncing(false);
      return;
    }

    // Live Firebase Firestore Listeners
    setIsSyncing(true);

    const bootstrapUserDocs = async () => {
      const userPath = `users/${user.userId}`;
      try {
        const userRef = doc(db, 'users', user.userId);
        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) {
          await setDoc(userRef, {
            userId: user.userId,
            name: sanitizeProductString(user.name, VALIDATION_LIMITS.NAME_MAX_LENGTH) || 'User',
            email: sanitizeProductString(user.email, VALIDATION_LIMITS.EMAIL_MAX_LENGTH),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }

      const settingsPath = `user_settings/${user.userId}`;
      try {
        const settingsRef = doc(db, 'user_settings', user.userId);
        const settingsSnap = await getDoc(settingsRef);
        if (!settingsSnap.exists()) {
          await setDoc(settingsRef, {
            userId: user.userId,
            reminderPreferences: {
              sevenDaysBefore: true,
              threeDaysBefore: true,
              oneDayBefore: true,
              onExpiryDate: true,
            },
            notificationEnabled: false,
            defaultStorageLocation: 'Refrigerator',
            currencySymbol: '$',
            alarmTime: '09:00',
            alarmSoundEnabled: true,
            remindMissingExpiry: true,
            timezoneOffsetMinutes: new Date().getTimezoneOffset(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, settingsPath);
      }
    };

    void bootstrapUserDocs();

    const itemsPath = 'pantry_items';
    const itemsQuery = query(collection(db, itemsPath), where('userId', '==', user.userId));
    const unsubItems = onSnapshot(
      itemsQuery,
      (snapshot) => {
        const loaded: PantryItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            itemId: d.id,
            userId: String(data.userId),
            productName: String(data.productName),
            productImage: typeof data.productImage === 'string' ? data.productImage : undefined,
            category: data.category,
            quantity: Number(data.quantity),
            unit: String(data.unit),
            purchaseDate: String(data.purchaseDate),
            expiryDate: data.expiryDate ?? null,
            expiryType: data.expiryType,
            storageLocation: data.storageLocation,
            price: typeof data.price === 'number' ? data.price : undefined,
            unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : undefined,
            discount: typeof data.discount === 'number' ? data.discount : undefined,
            freshnessStatus: data.freshnessStatus,
            status: data.status,
            receiptId: typeof data.receiptId === 'string' ? data.receiptId : undefined,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setItems(loaded);
        setIsSyncing(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, itemsPath);
      }
    );

    const receiptsPath = 'receipts';
    const receiptsQuery = query(collection(db, receiptsPath), where('userId', '==', user.userId));
    const unsubReceipts = onSnapshot(
      receiptsQuery,
      (snapshot) => {
        const loaded: ReceiptRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            receiptId: d.id,
            userId: String(data.userId),
            storeName: String(data.storeName),
            billNumber: String(data.billNumber),
            purchaseDate: String(data.purchaseDate),
            currency: typeof data.currency === 'string' ? data.currency : undefined,
            subtotal: typeof data.subtotal === 'number' ? data.subtotal : undefined,
            discountTotal: typeof data.discountTotal === 'number' ? data.discountTotal : undefined,
            products: Array.isArray(data.products) ? data.products : [],
            totalAmount: Number(data.totalAmount ?? 0),
            importStatus: data.importStatus ?? 'imported',
            createdAt: tsToIso(data.createdAt),
          };
        });
        setReceipts(loaded);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, receiptsPath);
      }
    );

    const notifsPath = 'notifications';
    const notifsQuery = query(collection(db, notifsPath), where('userId', '==', user.userId));
    const unsubNotifs = onSnapshot(
      notifsQuery,
      (snapshot) => {
        const loaded: AppNotification[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            notificationId: d.id,
            userId: String(data.userId),
            itemId: String(data.itemId),
            productName: String(data.productName),
            message: String(data.message),
            scheduledDate: String(data.scheduledDate),
            notificationType: data.notificationType,
            isRead: Boolean(data.isRead),
            alarmTime: typeof data.alarmTime === 'string' ? data.alarmTime : undefined,
            snoozedUntil: typeof data.snoozedUntil === 'string' ? data.snoozedUntil : undefined,
            createdAt: tsToIso(data.createdAt),
          };
        });
        setNotifications(loaded);
        setNotificationsLoaded(true);
      },
      (err) => {
        setNotificationsLoaded(true);
        handleFirestoreError(err, OperationType.LIST, notifsPath);
      }
    );

    const schedulesPath = 'reminder_schedules';
    const schedulesQuery = query(collection(db, schedulesPath), where('userId', '==', user.userId));
    const unsubSchedules = onSnapshot(
      schedulesQuery,
      (snapshot) => {
        const loaded: ReminderSchedule[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            scheduleId: d.id,
            userId: String(data.userId),
            itemId: String(data.itemId),
            productName: String(data.productName),
            expiryDate: typeof data.expiryDate === 'string' ? data.expiryDate : null,
            milestoneType: data.milestoneType,
            scheduledDate: String(data.scheduledDate),
            alarmTime: String(data.alarmTime ?? '09:00'),
            status: data.status,
            deliveryStatus: data.deliveryStatus,
            notificationId: typeof data.notificationId === 'string' ? data.notificationId : null,
            snoozedUntil: typeof data.snoozedUntil === 'string' ? data.snoozedUntil : null,
            deliveredAt: data.deliveredAt ? tsToIso(data.deliveredAt) : null,
            cancelledAt: data.cancelledAt ? tsToIso(data.cancelledAt) : null,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setReminderSchedules(loaded);
        setSchedulesLoaded(true);
      },
      (err) => {
        setSchedulesLoaded(true);
        handleFirestoreError(err, OperationType.LIST, schedulesPath);
      }
    );

    const settingsDocPath = `user_settings/${user.userId}`;
    const unsubSettings = onSnapshot(
      doc(db, 'user_settings', user.userId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setSettings({
            userId: user.userId,
            reminderPreferences: data.reminderPreferences ?? {
              sevenDaysBefore: true,
              threeDaysBefore: true,
              oneDayBefore: true,
              onExpiryDate: true,
            },
            notificationEnabled: Boolean(data.notificationEnabled),
            defaultStorageLocation: data.defaultStorageLocation ?? 'Refrigerator',
            currencySymbol: String(data.currencySymbol ?? '$'),
            alarmTime:
              typeof data.alarmTime === 'string' && VALIDATION_LIMITS.ALARM_TIME_PATTERN.test(data.alarmTime)
                ? data.alarmTime
                : '09:00',
            alarmSoundEnabled: data.alarmSoundEnabled !== false,
            remindMissingExpiry: data.remindMissingExpiry !== false,
            timezoneOffsetMinutes:
              typeof data.timezoneOffsetMinutes === 'number'
                ? data.timezoneOffsetMinutes
                : new Date().getTimezoneOffset(),
          });
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, settingsDocPath);
      }
    );

    return () => {
      unsubItems();
      unsubReceipts();
      unsubNotifs();
      unsubSchedules();
      unsubSettings();
    };
  }, [user, authReady]);

  // Automatically update past-due active items to 'expired' in Firestore & Demo Mode
  useEffect(() => {
    if (!user || items.length === 0) return;

    const overdueActive = items.filter((item) => {
      if (item.status !== 'active') return false;
      const days = getDaysUntilExpiry(item.expiryDate);
      return days !== null && days < 0;
    });

    if (overdueActive.length === 0) return;

    if (user.isDemoSession) {
      const overdueIds = new Set(overdueActive.map((i) => i.itemId));
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) =>
          overdueIds.has(item.itemId) && item.status === 'active'
            ? { ...item, status: 'expired', updatedAt: nowIso }
            : item
        )
      );
      return;
    }

    if (!isLiveFirestore) return;

    const pending = overdueActive.filter(
      (item) => !expiredSyncAttemptedRef.current.has(item.itemId)
    );
    if (pending.length === 0) return;

    for (const item of pending) {
      expiredSyncAttemptedRef.current.add(item.itemId);
    }

    const syncExpiredStatuses = async () => {
      const batch = writeBatch(db);
      for (const item of pending) {
        batch.update(doc(db, 'pantry_items', item.itemId), {
          status: 'expired',
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'pantry_items');
      }
    };

    void syncExpiredStatuses();
  }, [items, user, isLiveFirestore]);

  // Sync deduplicated notifications whenever items or reminderPreferences change
  useEffect(() => {
    if (!user) return;
    if (user.isDemoSession) {
      setNotifications((prev) => {
        const next = syncNotificationsFromItems(
          items,
          prev,
          user.userId,
          settings.reminderPreferences,
          {
            alarmTime: settings.alarmTime ?? '09:00',
            remindMissingExpiry: settings.remindMissingExpiry ?? true,
          }
        );
        return next.length === prev.length ? prev : next;
      });
      return;
    }

    if (!isLiveFirestore || !notificationsLoaded || items.length === 0) return;

    const existingIds = new Set(notifications.map((n) => n.notificationId));
    const candidates = syncNotificationsFromItems(
      items,
      [],
      user.userId,
      settings.reminderPreferences,
      {
        alarmTime: settings.alarmTime ?? '09:00',
        remindMissingExpiry: settings.remindMissingExpiry ?? true,
      }
    );
    const missing = candidates.filter(
      (c) => !existingIds.has(c.notificationId) && !persistingNotifIdsRef.current.has(c.notificationId)
    );

    if (missing.length === 0) {
      initialNotifSyncDoneRef.current = true;
      return;
    }

    for (const notif of missing) {
      persistingNotifIdsRef.current.add(notif.notificationId);
    }

    const shouldShowPopup = initialNotifSyncDoneRef.current && settings.notificationEnabled;
    initialNotifSyncDoneRef.current = true;

    const persistNotifications = async () => {
      const savedNotifs: AppNotification[] = [];
      for (const notif of missing) {
        const path = `notifications/${notif.notificationId}`;
        try {
          const payload: Record<string, unknown> = {
            notificationId: notif.notificationId,
            userId: user.userId,
            itemId: notif.itemId,
            productName: sanitizeProductString(notif.productName, VALIDATION_LIMITS.NAME_MAX_LENGTH),
            message: sanitizeProductString(
              notif.message,
              VALIDATION_LIMITS.NOTIFICATION_MSG_MAX
            ),
            scheduledDate: notif.scheduledDate,
            notificationType: notif.notificationType,
            isRead: false,
            createdAt: serverTimestamp(),
          };
          if (notif.alarmTime && VALIDATION_LIMITS.ALARM_TIME_PATTERN.test(notif.alarmTime)) {
            payload.alarmTime = notif.alarmTime;
          }
          await setDoc(doc(db, 'notifications', notif.notificationId), payload);
          savedNotifs.push(notif);
        } catch (err) {
          persistingNotifIdsRef.current.delete(notif.notificationId);
          setActionError(extractReadableError(err, 'Could not save expiry notification.'));
          try {
            handleFirestoreError(err, OperationType.CREATE, path);
          } catch {
            // Logged via handleFirestoreError; surfaced cleanly via actionError
          }
        }
      }
      if (shouldShowPopup && savedNotifs.length > 0) {
        const todayItems = savedNotifs.filter((n) => n.notificationType === 'expiry_day');
        const otherItems = savedNotifs.filter((n) => n.notificationType !== 'expiry_day');
        if (todayItems.length > 0) {
          const names = todayItems.map((n) => n.productName).join(', ');
          const extra =
            otherItems.length > 0 ? ` (+${otherItems.length} other alert(s))` : '';
          showBrowserNotification(
            `${todayItems.length} Product(s) Expiring Today`,
            `Use today: ${names}.${extra}`,
            `smart-pantry-batch-${Date.now()}`
          );
        } else if (savedNotifs.length === 1) {
          showBrowserNotification(
            'Smart Pantry Alarm Reminder',
            savedNotifs[0].message,
            `smart-pantry-batch-${Date.now()}`
          );
        } else {
          const names = savedNotifs.map((n) => n.productName).join(', ');
          showBrowserNotification(
            `${savedNotifs.length} Pantry Expiry Alerts`,
            `Check items: ${names}.`,
            `smart-pantry-batch-${Date.now()}`
          );
        }
      }
    };

    void persistNotifications();
  }, [
    items,
    user,
    isLiveFirestore,
    notifications,
    notificationsLoaded,
    settings.reminderPreferences,
    settings.notificationEnabled,
    settings.alarmTime,
    settings.remindMissingExpiry,
  ]);

  // Automatically create, update, and cancel per-product reminder schedules in Firestore & Demo Mode
  useEffect(() => {
    if (!user) return;
    const expectedList = items.flatMap((item) =>
      buildExpectedSchedulesForItem(item, user.userId, {
        reminderPreferences: settings.reminderPreferences,
        alarmTime: settings.alarmTime ?? '09:00',
        remindMissingExpiry: settings.remindMissingExpiry ?? true,
      })
    );
    const expectedMap = new Map(expectedList.map((s) => [s.scheduleId, s]));

    if (user.isDemoSession) {
      setReminderSchedules((prev) => {
        const prevMap = new Map(prev.map((s) => [s.scheduleId, s]));
        const next: ReminderSchedule[] = [];

        for (const exp of expectedList) {
          const old = prevMap.get(exp.scheduleId);
          if (!old) {
            next.push(exp);
          } else if (
            old.expiryDate !== exp.expiryDate ||
            old.scheduledDate !== exp.scheduledDate ||
            old.status === 'cancelled'
          ) {
            next.push(exp);
          } else {
            next.push({
              ...old,
              productName: exp.productName,
              alarmTime: exp.alarmTime,
            });
          }
        }

        for (const old of prev) {
          if (!expectedMap.has(old.scheduleId)) {
            next.push({
              ...old,
              status: 'cancelled',
              deliveryStatus: 'cancelled',
              cancelledAt: old.cancelledAt ?? new Date().toISOString(),
            });
          }
        }

        return next;
      });
      return;
    }

    if (!isLiveFirestore || !schedulesLoaded) return;

    const existingMap = new Map(reminderSchedules.map((s) => [s.scheduleId, s]));
    const ops: Array<
      | { type: 'set'; schedule: ReminderSchedule; sig: string }
      | { type: 'update'; scheduleId: string; data: Record<string, unknown>; sig: string }
    > = [];

    for (const exp of expectedList) {
      const old = existingMap.get(exp.scheduleId);
      if (!old) {
        const sig = `create:${exp.expiryDate ?? 'null'}:${exp.scheduledDate}:${exp.alarmTime}:${exp.productName}`;
        if (scheduleMutationSigRef.current.get(exp.scheduleId) === sig) continue;
        scheduleMutationSigRef.current.set(exp.scheduleId, sig);
        ops.push({ type: 'set', schedule: exp, sig });
      } else if (
        old.expiryDate !== exp.expiryDate ||
        old.scheduledDate !== exp.scheduledDate ||
        old.status === 'cancelled'
      ) {
        const sig = `reset:${exp.expiryDate ?? 'null'}:${exp.scheduledDate}:${exp.alarmTime}:${exp.productName}`;
        if (scheduleMutationSigRef.current.get(exp.scheduleId) === sig) continue;
        scheduleMutationSigRef.current.set(exp.scheduleId, sig);
        ops.push({
          type: 'update',
          scheduleId: exp.scheduleId,
          sig,
          data: {
            productName: exp.productName,
            expiryDate: exp.expiryDate,
            milestoneType: exp.milestoneType,
            scheduledDate: exp.scheduledDate,
            alarmTime: exp.alarmTime,
            status: 'scheduled',
            deliveryStatus: 'pending',
            notificationId: null,
            snoozedUntil: null,
            deliveredAt: null,
            cancelledAt: null,
            updatedAt: serverTimestamp(),
          },
        });
      } else if (old.productName !== exp.productName || old.alarmTime !== exp.alarmTime) {
        const sig = `patch:${exp.expiryDate ?? 'null'}:${exp.scheduledDate}:${exp.alarmTime}:${exp.productName}:${old.status}`;
        if (scheduleMutationSigRef.current.get(exp.scheduleId) === sig) continue;
        scheduleMutationSigRef.current.set(exp.scheduleId, sig);
        ops.push({
          type: 'update',
          scheduleId: exp.scheduleId,
          sig,
          data: {
            productName: exp.productName,
            alarmTime: exp.alarmTime,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    for (const old of reminderSchedules) {
      if (!expectedMap.has(old.scheduleId) && old.status !== 'cancelled') {
        const sig = `cancel:${old.expiryDate ?? 'null'}:${old.scheduledDate}`;
        if (scheduleMutationSigRef.current.get(old.scheduleId) === sig) continue;
        scheduleMutationSigRef.current.set(old.scheduleId, sig);
        ops.push({
          type: 'update',
          scheduleId: old.scheduleId,
          sig,
          data: {
            status: 'cancelled',
            deliveryStatus: 'cancelled',
            cancelledAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (ops.length === 0) return;

    const commitScheduleOps = async () => {
      const CHUNK_SIZE = 350;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const op of chunk) {
          const targetId = op.type === 'set' ? op.schedule.scheduleId : op.scheduleId;
          const ref = doc(db, 'reminder_schedules', targetId);
          if (op.type === 'set') {
            batch.set(ref, {
              scheduleId: op.schedule.scheduleId,
              userId: user.userId,
              itemId: op.schedule.itemId,
              productName: sanitizeProductString(
                op.schedule.productName,
                VALIDATION_LIMITS.NAME_MAX_LENGTH
              ),
              expiryDate: op.schedule.expiryDate,
              milestoneType: op.schedule.milestoneType,
              scheduledDate: op.schedule.scheduledDate,
              alarmTime: op.schedule.alarmTime,
              status: op.schedule.status,
              deliveryStatus: op.schedule.deliveryStatus,
              notificationId: null,
              snoozedUntil: null,
              deliveredAt: null,
              cancelledAt: null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.update(ref, op.data);
          }
        }
        try {
          await batch.commit();
        } catch (err) {
          for (const op of chunk) {
            const id = op.type === 'set' ? op.schedule.scheduleId : op.scheduleId;
            scheduleMutationSigRef.current.delete(id);
          }
          setActionError(extractReadableError(err, 'Failed to synchronize reminder schedules.'));
          try {
            handleFirestoreError(err, OperationType.WRITE, 'reminder_schedules');
          } catch {
            // Logged via handleFirestoreError
          }
        }
      }
    };

    void commitScheduleOps();
  }, [
    items,
    user,
    isLiveFirestore,
    schedulesLoaded,
    reminderSchedules,
    settings.alarmTime,
    settings.reminderPreferences,
    settings.remindMissingExpiry,
  ]);

  // Scheduled alarm-clock monitor: checks configured alarmTime, snooze timers, & deep-link ?alarm=1
  useEffect(() => {
    if (!user || !notificationsLoaded || notifications.length === 0) return;

    const markSchedulesDelivered = async (due: AppNotification[]) => {
      if (user.isDemoSession) {
        const mapBySched = new Map(
          due.map((n) => [`sched-${n.itemId}-${n.notificationType}`, n.notificationId])
        );
        setReminderSchedules((prev) =>
          prev.map((s) =>
            mapBySched.has(s.scheduleId)
              ? {
                  ...s,
                  status: 'delivered',
                  deliveryStatus: 'in_app_delivered',
                  notificationId: mapBySched.get(s.scheduleId) ?? null,
                  deliveredAt: new Date().toISOString(),
                }
              : s
          )
        );
        return;
      }

      if (!isLiveFirestore || !schedulesLoaded) return;
      const existingSet = new Set(reminderSchedules.map((s) => s.scheduleId));
      const updates = due.filter((n) => existingSet.has(`sched-${n.itemId}-${n.notificationType}`));
      if (updates.length === 0) return;

      const batch = writeBatch(db);
      for (const n of updates) {
        const schedId = `sched-${n.itemId}-${n.notificationType}`;
        batch.update(doc(db, 'reminder_schedules', schedId), {
          status: 'delivered',
          deliveryStatus: 'in_app_delivered',
          notificationId: n.notificationId,
          deliveredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch {
        // Non-fatal audit sync failure
      }
    };

    if (!urlAlarmTriggeredRef.current && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('alarm') === '1') {
        urlAlarmTriggeredRef.current = true;
        params.delete('alarm');
        const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
        const unread = notifications.filter((n) => !n.isRead);
        if (unread.length > 0 && !isAlarmRinging) {
          setActiveAlarmNotifications(unread.slice(0, 12));
          setIsAlarmRinging(true);
          if (settings.alarmSoundEnabled !== false) {
            startAlarmChime();
          }
          void markSchedulesDelivered(unread.slice(0, 12));
          return;
        }
      }
    }

    const evaluateScheduledAlarm = () => {
      if (isAlarmRinging) return;
      const now = new Date();
      const todayIso = addDaysToTodayISO(0);
      const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const configuredTime = settings.alarmTime ?? '09:00';

      const dueToday = notifications.filter((n) => {
        if (n.isRead) return false;
        if (n.scheduledDate !== todayIso) return false;
        if (n.snoozedUntil && new Date(n.snoozedUntil).getTime() > now.getTime()) {
          return false;
        }
        const snoozeSuffix = n.snoozedUntil ? `:${n.snoozedUntil}` : '';
        const storageKey = `smart-pantry-alarm-fired:${user.userId}:${n.notificationId}:${configuredTime}${snoozeSuffix}`;
        if (firedAlarmIdsRef.current.has(storageKey)) return false;
        try {
          if (typeof window !== 'undefined' && window.localStorage.getItem(storageKey)) {
            return false;
          }
        } catch {
          // ignore storage unavailability
        }
        // Ring once local time passes the configured alarmTime (or when snooze elapsed)
        if (n.snoozedUntil && new Date(n.snoozedUntil).getTime() <= now.getTime()) {
          return true;
        }
        return currentHHMM >= configuredTime;
      });

      if (dueToday.length === 0) return;

      for (const n of dueToday) {
        const snoozeSuffix = n.snoozedUntil ? `:${n.snoozedUntil}` : '';
        const storageKey = `smart-pantry-alarm-fired:${user.userId}:${n.notificationId}:${configuredTime}${snoozeSuffix}`;
        firedAlarmIdsRef.current.add(storageKey);
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(storageKey, '1');
          }
        } catch {
          // ignore
        }
      }

      setActiveAlarmNotifications(dueToday);
      setIsAlarmRinging(true);
      if (settings.alarmSoundEnabled !== false) {
        startAlarmChime();
      }
      void markSchedulesDelivered(dueToday);

      if (settings.notificationEnabled && !sessionTodayAlertSentRef.current) {
        sessionTodayAlertSentRef.current = true;
        const names = dueToday.map((n) => n.productName).slice(0, 4).join(', ');
        showBrowserNotification(
          `Smart Pantry Alarm (${dueToday.length} alert${dueToday.length === 1 ? '' : 's'})`,
          `Check: ${names}`,
          `smart-pantry-alarm-${todayIso}`
        );
      }
    };

    evaluateScheduledAlarm();
    const timer = window.setInterval(evaluateScheduledAlarm, 20_000);
    return () => window.clearInterval(timer);
  }, [
    user,
    isLiveFirestore,
    notifications,
    notificationsLoaded,
    schedulesLoaded,
    reminderSchedules,
    settings.alarmTime,
    settings.alarmSoundEnabled,
    settings.notificationEnabled,
    isAlarmRinging,
  ]);

  const addItem: PantryContextValue['addItem'] = async (draft) => {
    assertWritable();
    setActionError(null);
    const cleanName = sanitizeProductString(draft.productName, VALIDATION_LIMITS.PRODUCT_NAME_MAX);
    const cleanUnit = sanitizeProductString(draft.unit, VALIDATION_LIMITS.UNIT_MAX_LENGTH);
    const itemId = generateSafeDocId('item');
    const isPastDue =
      draft.expiryType !== 'none' &&
      draft.expiryDate &&
      (getDaysUntilExpiry(draft.expiryDate) ?? 0) < 0;
    const initialStatus = isPastDue ? 'expired' : 'active';

    if (isDemoSession) {
      const now = new Date().toISOString();
      setItems((prev) => [
        {
          ...draft,
          productName: cleanName,
          unit: cleanUnit,
          itemId,
          userId,
          status: initialStatus,
          createdAt: now,
          updatedAt: now,
          isDemoSample: false,
        },
        ...prev,
      ]);
      return;
    }

    const payload: Record<string, unknown> = {
      itemId,
      userId,
      productName: cleanName,
      category: draft.category,
      quantity: Math.min(Math.max(0.01, draft.quantity), VALIDATION_LIMITS.MAX_QUANTITY),
      unit: cleanUnit,
      purchaseDate: draft.purchaseDate,
      expiryDate: draft.expiryType === 'none' ? null : draft.expiryDate,
      expiryType: draft.expiryType,
      storageLocation: draft.storageLocation,
      status: initialStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (draft.productImage) payload.productImage = draft.productImage;
    if (draft.price !== undefined) {
      payload.price = Math.min(Math.max(0, draft.price), VALIDATION_LIMITS.MAX_PRICE);
    }
    if (draft.unitPrice !== undefined) {
      payload.unitPrice = Math.min(Math.max(0, draft.unitPrice), VALIDATION_LIMITS.MAX_PRICE);
    }
    if (draft.discount !== undefined) {
      payload.discount = Math.min(Math.max(0, draft.discount), VALIDATION_LIMITS.MAX_PRICE);
    }
    if (draft.freshnessStatus) {
      payload.freshnessStatus = draft.freshnessStatus;
    }

    const path = `pantry_items/${itemId}`;
    try {
      await setDoc(doc(db, 'pantry_items', itemId), payload);
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to save grocery item.'));
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateItem: PantryContextValue['updateItem'] = async (itemId, updates) => {
    assertWritable();
    setActionError(null);
    const existingItem = items.find((i) => i.itemId === itemId);

    // Automatically align status when expiryDate or expiryType is edited on non-consumed items
    let computedStatus = updates.status;
    if (
      computedStatus === undefined &&
      existingItem &&
      existingItem.status !== 'consumed' &&
      (updates.expiryDate !== undefined || updates.expiryType !== undefined)
    ) {
      const nextExpiryType = updates.expiryType ?? existingItem.expiryType;
      const nextExpiryDate =
        nextExpiryType === 'none'
          ? null
          : updates.expiryDate !== undefined
            ? updates.expiryDate
            : existingItem.expiryDate;
      const nextDays = getDaysUntilExpiry(nextExpiryDate);
      computedStatus = nextDays !== null && nextDays < 0 ? 'expired' : 'active';
      if (computedStatus === 'active') {
        expiredSyncAttemptedRef.current.delete(itemId);
      }
    } else if (computedStatus === 'active') {
      expiredSyncAttemptedRef.current.delete(itemId);
    }

    const expiryChanged =
      updates.expiryDate !== undefined || updates.expiryType !== undefined;
    const becomingConsumed = computedStatus === 'consumed' || updates.status === 'consumed';

    if (expiryChanged || becomingConsumed) {
      // Allow new milestones for edited dates to fire fresh alarms
      for (const n of notifications) {
        if (n.itemId === itemId) {
          persistingNotifIdsRef.current.delete(n.notificationId);
          for (const key of Array.from(firedAlarmIdsRef.current)) {
            if (key.includes(n.notificationId)) {
              firedAlarmIdsRef.current.delete(key);
            }
          }
          try {
            if (typeof window !== 'undefined') {
              const prefix = `smart-pantry-alarm-fired:${userId}:${n.notificationId}:`;
              for (let k = window.localStorage.length - 1; k >= 0; k -= 1) {
                const storageKey = window.localStorage.key(k);
                if (storageKey && storageKey.startsWith(prefix)) {
                  window.localStorage.removeItem(storageKey);
                }
              }
            }
          } catch {
            // ignore storage errors
          }
        }
      }
    }

    if (isDemoSession) {
      const now = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) =>
          item.itemId === itemId
            ? {
                ...item,
                ...updates,
                ...(computedStatus !== undefined ? { status: computedStatus } : {}),
                updatedAt: now,
              }
            : item
        )
      );
      if (becomingConsumed) {
        setNotifications((prev) =>
          prev.map((n) => (n.itemId === itemId ? { ...n, isRead: true } : n))
        );
      } else if (expiryChanged) {
        const todayIso = addDaysToTodayISO(0);
        setNotifications((prev) =>
          prev.filter((n) => !(n.itemId === itemId && n.scheduledDate === todayIso))
        );
      }
      if (expiryChanged || becomingConsumed) {
        setActiveAlarmNotifications((prev) => {
          const remaining = prev.filter((n) => n.itemId !== itemId);
          if (remaining.length === 0) {
            stopAlarmChime();
            setIsAlarmRinging(false);
          }
          return remaining;
        });
      }
      return;
    }

    const allowedUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.productName !== undefined) {
      allowedUpdates.productName = sanitizeProductString(
        updates.productName,
        VALIDATION_LIMITS.PRODUCT_NAME_MAX
      );
    }
    if (updates.category !== undefined) allowedUpdates.category = updates.category;
    if (updates.quantity !== undefined) {
      allowedUpdates.quantity = Math.min(
        Math.max(0.01, updates.quantity),
        VALIDATION_LIMITS.MAX_QUANTITY
      );
    }
    if (updates.unit !== undefined) {
      allowedUpdates.unit = sanitizeProductString(
        updates.unit,
        VALIDATION_LIMITS.UNIT_MAX_LENGTH
      );
    }
    if (updates.purchaseDate !== undefined) allowedUpdates.purchaseDate = updates.purchaseDate;
    if (updates.expiryDate !== undefined) allowedUpdates.expiryDate = updates.expiryDate;
    if (updates.expiryType !== undefined) allowedUpdates.expiryType = updates.expiryType;
    if (updates.storageLocation !== undefined) {
      allowedUpdates.storageLocation = updates.storageLocation;
    }
    if ('price' in updates) {
      if (updates.price === undefined) {
        allowedUpdates.price = deleteField();
      } else {
        allowedUpdates.price = Math.min(Math.max(0, updates.price), VALIDATION_LIMITS.MAX_PRICE);
      }
    }
    if ('unitPrice' in updates) {
      if (updates.unitPrice === undefined) {
        allowedUpdates.unitPrice = deleteField();
      } else {
        allowedUpdates.unitPrice = Math.min(
          Math.max(0, updates.unitPrice),
          VALIDATION_LIMITS.MAX_PRICE
        );
      }
    }
    if ('discount' in updates) {
      if (updates.discount === undefined) {
        allowedUpdates.discount = deleteField();
      } else {
        allowedUpdates.discount = Math.min(
          Math.max(0, updates.discount),
          VALIDATION_LIMITS.MAX_PRICE
        );
      }
    }
    if ('freshnessStatus' in updates) {
      if (updates.freshnessStatus === undefined) {
        allowedUpdates.freshnessStatus = deleteField();
      } else {
        allowedUpdates.freshnessStatus = updates.freshnessStatus;
      }
    }
    if (computedStatus !== undefined) allowedUpdates.status = computedStatus;

    const path = `pantry_items/${itemId}`;
    try {
      await updateDoc(doc(db, 'pantry_items', itemId), allowedUpdates);
      if (becomingConsumed) {
        const unreadForItem = notifications.filter((n) => n.itemId === itemId && !n.isRead);
        if (unreadForItem.length > 0) {
          const cleanupBatch = writeBatch(db);
          for (const n of unreadForItem) {
            cleanupBatch.update(doc(db, 'notifications', n.notificationId), { isRead: true });
          }
          await cleanupBatch.commit();
        }
      } else if (expiryChanged) {
        const todayIso = addDaysToTodayISO(0);
        const staleToday = notifications.filter(
          (n) => n.itemId === itemId && n.scheduledDate === todayIso
        );
        if (staleToday.length > 0) {
          const cleanupBatch = writeBatch(db);
          for (const n of staleToday) {
            cleanupBatch.delete(doc(db, 'notifications', n.notificationId));
          }
          await cleanupBatch.commit();
        }
      }
      if (expiryChanged || becomingConsumed) {
        setActiveAlarmNotifications((prev) => {
          const remaining = prev.filter((n) => n.itemId !== itemId);
          if (remaining.length === 0) {
            stopAlarmChime();
            setIsAlarmRinging(false);
          }
          return remaining;
        });
      }
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to update grocery item.'));
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteItem: PantryContextValue['deleteItem'] = async (itemId) => {
    assertWritable();
    setActionError(null);
    if (isDemoSession) {
      setItems((prev) => prev.filter((item) => item.itemId !== itemId));
      setNotifications((prev) => prev.filter((n) => n.itemId !== itemId));
      setReminderSchedules((prev) => prev.filter((s) => s.itemId !== itemId));
      setActiveAlarmNotifications((prev) => {
        const remaining = prev.filter((n) => n.itemId !== itemId);
        if (remaining.length === 0) {
          stopAlarmChime();
          setIsAlarmRinging(false);
        }
        return remaining;
      });
      return;
    }

    const linkedNotifs = notifications.filter((n) => n.itemId === itemId);
    const linkedSchedules = reminderSchedules.filter((s) => s.itemId === itemId);
    const path = `pantry_items/${itemId}`;
    try {
      if (linkedNotifs.length === 0 && linkedSchedules.length === 0) {
        await deleteDoc(doc(db, 'pantry_items', itemId));
      } else {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'pantry_items', itemId));
        for (const notif of linkedNotifs) {
          batch.delete(doc(db, 'notifications', notif.notificationId));
        }
        for (const sched of linkedSchedules) {
          batch.delete(doc(db, 'reminder_schedules', sched.scheduleId));
        }
        await batch.commit();
      }
      setActiveAlarmNotifications((prev) => {
        const remaining = prev.filter((n) => n.itemId !== itemId);
        if (remaining.length === 0) {
          stopAlarmChime();
          setIsAlarmRinging(false);
        }
        return remaining;
      });
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to delete grocery item.'));
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const markConsumed: PantryContextValue['markConsumed'] = async (itemId) => {
    try {
      await updateItem(itemId, { status: 'consumed' });
    } catch {
      // Error surfaced via actionError
    }
  };

  const restoreActive: PantryContextValue['restoreActive'] = async (itemId) => {
    try {
      await updateItem(itemId, { status: 'active' });
    } catch {
      // Error surfaced via actionError
    }
  };

  const adjustQuantity: PantryContextValue['adjustQuantity'] = async (itemId, delta) => {
    const target = items.find((i) => i.itemId === itemId);
    if (!target) return;
    const nextQty = Math.max(0.25, Math.round((target.quantity + delta) * 100) / 100);
    try {
      await updateItem(itemId, { quantity: nextQty });
    } catch {
      // Error surfaced via actionError
    }
  };

  const hasBillNumber = (billNumber: string) => {
    const normalized = billNumber.trim().toLowerCase();
    return receipts.some((r) => r.billNumber.trim().toLowerCase() === normalized);
  };

  const importReceiptItems: PantryContextValue['importReceiptItems'] = async (
    receiptDraft,
    productDrafts
  ) => {
    if (isUnverifiedEmailUser) {
      return {
        ok: false,
        error:
          'Please verify your email address first before importing groceries into Cloud Firestore.',
      };
    }

    if (hasBillNumber(receiptDraft.billNumber)) {
      return {
        ok: false,
        error: `Receipt ${receiptDraft.billNumber} has already been imported into your pantry. Duplicate receipt imports are blocked.`,
      };
    }

    const receiptId = generateSafeDocId('rcpt');

    if (isDemoSession) {
      const now = new Date().toISOString();
      const newReceipt: ReceiptRecord = {
        ...receiptDraft,
        receiptId,
        userId,
        importStatus: 'imported',
        createdAt: now,
        isDemoSample: false,
      };
      const newItems: PantryItem[] = productDrafts.map((draft, idx) => ({
        ...draft,
        itemId: `${generateSafeDocId('item')}-${idx}`,
        userId,
        receiptId,
        status:
          draft.expiryType !== 'none' &&
          draft.expiryDate &&
          (getDaysUntilExpiry(draft.expiryDate) ?? 0) < 0
            ? 'expired'
            : 'active',
        createdAt: now,
        updatedAt: now,
        isDemoSample: false,
      }));
      setReceipts((prev) => [newReceipt, ...prev]);
      setItems((prev) => [...newItems, ...prev]);
      return { ok: true };
    }

    const batch = writeBatch(db);
    const receiptRef = doc(db, 'receipts', receiptId);
    const boundedProducts = productDrafts
      .slice(0, VALIDATION_LIMITS.MAX_RECEIPT_PRODUCTS)
      .map((p) => {
        const cleanName = sanitizeProductString(p.productName, VALIDATION_LIMITS.PRODUCT_NAME_MAX);
        const safeName = cleanName.length >= 2 ? cleanName : `${cleanName} item`.slice(0, 80);
        const entry: Record<string, unknown> = {
          productName: safeName,
          quantity: p.quantity,
          unit: sanitizeProductString(p.unit, VALIDATION_LIMITS.UNIT_MAX_LENGTH) || 'pieces',
          expiryDate: p.expiryType === 'none' ? null : p.expiryDate,
          expiryType: p.expiryType,
          category: p.category,
        };
        if (p.price !== undefined) entry.price = p.price;
        if (p.unitPrice !== undefined) entry.unitPrice = p.unitPrice;
        if (p.discount !== undefined) entry.discount = p.discount;
        return entry;
      });

    const receiptPayload: Record<string, unknown> = {
      receiptId,
      userId,
      storeName: sanitizeProductString(receiptDraft.storeName, VALIDATION_LIMITS.STORE_NAME_MAX) || 'Grocery Store',
      billNumber:
        sanitizeProductString(receiptDraft.billNumber, VALIDATION_LIMITS.BILL_NUMBER_MAX) ||
        `BILL-${Date.now()}`,
      purchaseDate: receiptDraft.purchaseDate,
      products: boundedProducts,
      totalAmount: Math.max(0, receiptDraft.totalAmount),
      importStatus: 'imported',
      createdAt: serverTimestamp(),
    };
    if (receiptDraft.currency) {
      receiptPayload.currency = sanitizeProductString(
        receiptDraft.currency,
        VALIDATION_LIMITS.CURRENCY_MAX_LENGTH
      );
    }
    if (receiptDraft.subtotal !== undefined) {
      receiptPayload.subtotal = Math.max(0, receiptDraft.subtotal);
    }
    if (receiptDraft.discountTotal !== undefined) {
      receiptPayload.discountTotal = Math.max(0, receiptDraft.discountTotal);
    }
    batch.set(receiptRef, receiptPayload);

    for (const [idx, draft] of productDrafts
      .slice(0, VALIDATION_LIMITS.MAX_RECEIPT_PRODUCTS)
      .entries()) {
      const itemId = `${generateSafeDocId('item')}-${idx}`;
      const cleanName = sanitizeProductString(
        draft.productName,
        VALIDATION_LIMITS.PRODUCT_NAME_MAX
      );
      const safeName = cleanName.length >= 2 ? cleanName : `${cleanName} item`.slice(0, 80);
      const isPastDue =
        draft.expiryType !== 'none' &&
        draft.expiryDate &&
        (getDaysUntilExpiry(draft.expiryDate) ?? 0) < 0;

      const itemPayload: Record<string, unknown> = {
        itemId,
        userId,
        productName: safeName,
        category: draft.category,
        quantity: Math.min(Math.max(0.01, draft.quantity), VALIDATION_LIMITS.MAX_QUANTITY),
        unit: sanitizeProductString(draft.unit, VALIDATION_LIMITS.UNIT_MAX_LENGTH) || 'pieces',
        purchaseDate: draft.purchaseDate,
        expiryDate: draft.expiryType === 'none' ? null : draft.expiryDate,
        expiryType: draft.expiryType,
        storageLocation: draft.storageLocation,
        status: isPastDue ? 'expired' : 'active',
        receiptId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (draft.price !== undefined) {
        itemPayload.price = Math.min(Math.max(0, draft.price), VALIDATION_LIMITS.MAX_PRICE);
      }
      if (draft.unitPrice !== undefined) {
        itemPayload.unitPrice = Math.min(Math.max(0, draft.unitPrice), VALIDATION_LIMITS.MAX_PRICE);
      }
      if (draft.discount !== undefined) {
        itemPayload.discount = Math.min(Math.max(0, draft.discount), VALIDATION_LIMITS.MAX_PRICE);
      }
      if (draft.freshnessStatus) {
        itemPayload.freshnessStatus = draft.freshnessStatus;
      }
      batch.set(doc(db, 'pantry_items', itemId), itemPayload);
    }

    try {
      await batch.commit();
      return { ok: true };
    } catch (err) {
      const readable = extractReadableError(err, 'Failed to import receipt items.');
      setActionError(readable);
      try {
        handleFirestoreError(err, OperationType.WRITE, `receipts/${receiptId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      return { ok: false, error: readable };
    }
  };

  const markNotificationRead = async (notificationId: string) => {
    const target = notifications.find((n) => n.notificationId === notificationId);
    const linkedScheduleId = target ? `sched-${target.itemId}-${target.notificationType}` : null;

    setActiveAlarmNotifications((prev) => {
      const remaining = prev.filter((n) => n.notificationId !== notificationId);
      if (remaining.length === 0 && isAlarmRinging) {
        stopAlarmChime();
        setIsAlarmRinging(false);
      }
      return remaining;
    });

    if (isUnverifiedEmailUser) return;
    if (isDemoSession) {
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === notificationId ? { ...n, isRead: true } : n))
      );
      if (linkedScheduleId) {
        setReminderSchedules((prev) =>
          prev.map((s) => (s.scheduleId === linkedScheduleId ? { ...s, status: 'dismissed' } : s))
        );
      }
      return;
    }

    const path = `notifications/${notificationId}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'notifications', notificationId), { isRead: true });
      if (linkedScheduleId && reminderSchedules.some((s) => s.scheduleId === linkedScheduleId)) {
        batch.update(doc(db, 'reminder_schedules', linkedScheduleId), {
          status: 'dismissed',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to update notification.'));
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  };

  const markAllNotificationsRead = async () => {
    if (isUnverifiedEmailUser) return;
    if (isDemoSession) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setReminderSchedules((prev) =>
        prev.map((s) => (s.status !== 'cancelled' ? { ...s, status: 'dismissed' } : s))
      );
      return;
    }

    const unread = notifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;

    const existingScheduleIds = new Set(reminderSchedules.map((s) => s.scheduleId));
    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'notifications', n.notificationId), { isRead: true });
      const schedId = `sched-${n.itemId}-${n.notificationType}`;
      if (existingScheduleIds.has(schedId)) {
        batch.update(doc(db, 'reminder_schedules', schedId), {
          status: 'dismissed',
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to mark notifications read.'));
      try {
        handleFirestoreError(err, OperationType.UPDATE, 'notifications');
      } catch {
        // Logged via handleFirestoreError
      }
    }
  };

  const snoozeNotification = async (notificationId: string, minutes = 60) => {
    const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    const target = notifications.find((n) => n.notificationId === notificationId);
    const linkedScheduleId = target ? `sched-${target.itemId}-${target.notificationType}` : null;

    setActiveAlarmNotifications((prev) => {
      const remaining = prev.filter((n) => n.notificationId !== notificationId);
      if (remaining.length === 0 && isAlarmRinging) {
        stopAlarmChime();
        setIsAlarmRinging(false);
      }
      return remaining;
    });

    if (isUnverifiedEmailUser) return;
    if (isDemoSession) {
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === notificationId ? { ...n, snoozedUntil } : n))
      );
      if (linkedScheduleId) {
        setReminderSchedules((prev) =>
          prev.map((s) =>
            s.scheduleId === linkedScheduleId ? { ...s, status: 'snoozed', snoozedUntil } : s
          )
        );
      }
      return;
    }

    const path = `notifications/${notificationId}`;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'notifications', notificationId), { snoozedUntil });
      if (linkedScheduleId && reminderSchedules.some((s) => s.scheduleId === linkedScheduleId)) {
        batch.update(doc(db, 'reminder_schedules', linkedScheduleId), {
          status: 'snoozed',
          snoozedUntil,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to snooze reminder.'));
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  };

  const triggerAlarmNow = (mode: 'all' | 'expiry' | 'missing' = 'all') => {
    const matching = notifications.filter((n) => {
      if (mode === 'missing') return n.notificationType === 'missing_expiry';
      if (mode === 'expiry') return n.notificationType !== 'missing_expiry';
      return true;
    });
    const list = matching.length > 0 ? matching.slice(0, 12) : notifications.slice(0, 12);
    setActiveAlarmNotifications(list);
    setIsAlarmRinging(true);
    if (settings.alarmSoundEnabled !== false) {
      startAlarmChime();
    }
  };

  const dismissAlarm = async (markRead = true) => {
    stopAlarmChime();
    const toDismiss = activeAlarmNotifications;
    setIsAlarmRinging(false);
    setActiveAlarmNotifications([]);
    if (!markRead || toDismiss.length === 0 || isUnverifiedEmailUser) return;

    if (isDemoSession) {
      const idSet = new Set(toDismiss.map((n) => n.notificationId));
      const schedIdSet = new Set(
        toDismiss.map((n) => `sched-${n.itemId}-${n.notificationType}`)
      );
      setNotifications((prev) =>
        prev.map((n) => (idSet.has(n.notificationId) ? { ...n, isRead: true } : n))
      );
      setReminderSchedules((prev) =>
        prev.map((s) => (schedIdSet.has(s.scheduleId) ? { ...s, status: 'dismissed' } : s))
      );
      return;
    }

    const existingScheduleIds = new Set(reminderSchedules.map((s) => s.scheduleId));
    const batch = writeBatch(db);
    for (const n of toDismiss) {
      batch.update(doc(db, 'notifications', n.notificationId), { isRead: true });
      const schedId = `sched-${n.itemId}-${n.notificationType}`;
      if (existingScheduleIds.has(schedId)) {
        batch.update(doc(db, 'reminder_schedules', schedId), {
          status: 'dismissed',
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to dismiss alarm notifications.'));
    }
  };

  const snoozeActiveAlarm = async (minutes = 60) => {
    stopAlarmChime();
    const toSnooze = activeAlarmNotifications;
    setIsAlarmRinging(false);
    setActiveAlarmNotifications([]);
    const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    if (toSnooze.length === 0 || isUnverifiedEmailUser) return;

    if (isDemoSession) {
      const idSet = new Set(toSnooze.map((n) => n.notificationId));
      const schedIdSet = new Set(
        toSnooze.map((n) => `sched-${n.itemId}-${n.notificationType}`)
      );
      setNotifications((prev) =>
        prev.map((n) => (idSet.has(n.notificationId) ? { ...n, snoozedUntil } : n))
      );
      setReminderSchedules((prev) =>
        prev.map((s) =>
          schedIdSet.has(s.scheduleId) ? { ...s, status: 'snoozed', snoozedUntil } : s
        )
      );
      return;
    }

    const existingScheduleIds = new Set(reminderSchedules.map((s) => s.scheduleId));
    const batch = writeBatch(db);
    for (const n of toSnooze) {
      batch.update(doc(db, 'notifications', n.notificationId), { snoozedUntil });
      const schedId = `sched-${n.itemId}-${n.notificationType}`;
      if (existingScheduleIds.has(schedId)) {
        batch.update(doc(db, 'reminder_schedules', schedId), {
          status: 'snoozed',
          snoozedUntil,
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to snooze alarm notifications.'));
    }
  };

  const updateSettings = async (updates: Partial<UserSettings>) => {
    if (isUnverifiedEmailUser) {
      setActionError('Please verify your email address before saving preferences to Firestore.');
      return;
    }
    const merged: UserSettings = {
      ...settings,
      ...updates,
      reminderPreferences: updates.reminderPreferences
        ? { ...settings.reminderPreferences, ...updates.reminderPreferences }
        : settings.reminderPreferences,
      timezoneOffsetMinutes:
        updates.timezoneOffsetMinutes ?? settings.timezoneOffsetMinutes ?? new Date().getTimezoneOffset(),
    };
    setSettings(merged);

    if (!isLiveFirestore) return;

    const path = `user_settings/${userId}`;
    const safeAlarmTime =
      merged.alarmTime && VALIDATION_LIMITS.ALARM_TIME_PATTERN.test(merged.alarmTime)
        ? merged.alarmTime
        : '09:00';
    try {
      await setDoc(doc(db, 'user_settings', userId), {
        userId,
        reminderPreferences: merged.reminderPreferences,
        notificationEnabled: merged.notificationEnabled,
        defaultStorageLocation: merged.defaultStorageLocation,
        currencySymbol: merged.currencySymbol.slice(0, 4) || '$',
        alarmTime: safeAlarmTime,
        alarmSoundEnabled: merged.alarmSoundEnabled !== false,
        remindMissingExpiry: merged.remindMissingExpiry !== false,
        timezoneOffsetMinutes: merged.timezoneOffsetMinutes ?? new Date().getTimezoneOffset(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setActionError(extractReadableError(err, 'Failed to save preferences.'));
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  };

  const clearDemoSamples = () => {
    if (!isDemoSession) return;
    setItems((prev) => prev.filter((item) => !item.isDemoSample));
    setReceipts((prev) => prev.filter((r) => !r.isDemoSample));
    setNotifications((prev) => prev.filter((n) => !n.isDemoSample));
    setReminderSchedules((prev) => prev.filter((s) => !s.isDemoSample));
  };

  const loadDemoSamples = () => {
    if (!isDemoSession) return;
    const demoItems = buildSampleDemoProducts(userId);
    const demoReceipts = buildSampleDemoReceipts(userId);
    setItems((prev) => {
      const userOwned = prev.filter((item) => !item.isDemoSample);
      return [...userOwned, ...demoItems];
    });
    setReceipts((prev) => {
      const userOwned = prev.filter((r) => !r.isDemoSample);
      return [...userOwned, ...demoReceipts];
    });
  };

  return (
    <PantryContext.Provider
      value={{
        items,
        receipts,
        notifications,
        reminderSchedules,
        settings,
        activeAlarmNotifications,
        isAlarmRinging,
        isSyncing,
        actionError,
        clearActionError,
        addItem,
        updateItem,
        deleteItem,
        markConsumed,
        restoreActive,
        adjustQuantity,
        importReceiptItems,
        hasBillNumber,
        markNotificationRead,
        markAllNotificationsRead,
        snoozeNotification,
        triggerAlarmNow,
        dismissAlarm,
        snoozeActiveAlarm,
        updateSettings,
        clearDemoSamples,
        loadDemoSamples,
      }}
    >
      {children}
    </PantryContext.Provider>
  );
};

export function usePantry() {
  const ctx = useContext(PantryContext);
  if (!ctx) {
    throw new Error('usePantry must be used inside PantryProvider');
  }
  return ctx;
}
