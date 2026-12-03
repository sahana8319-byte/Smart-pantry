import {
  AppNotification,
  NotificationIntervalType,
  PantryItem,
  ReceiptRecord,
  ReminderPreferences,
  ReminderSchedule,
} from '../types/pantry';
import { addDaysToTodayISO } from '../utils/expiry';

export function buildSampleDemoProducts(userId: string): PantryItem[] {
  const nowIso = new Date().toISOString();
  const today = addDaysToTodayISO(0);
  const twoDaysAgo = addDaysToTodayISO(-2);
  const fourDaysAgo = addDaysToTodayISO(-4);

  return [
    {
      itemId: 'demo-item-milk',
      userId,
      productName: 'Fresh Whole Milk',
      productImage: '/src/assets/images/pantry_dairy_staples_1795351069712.jpg',
      category: 'Dairy',
      quantity: 1,
      unit: 'litre',
      purchaseDate: twoDaysAgo,
      expiryDate: addDaysToTodayISO(2),
      expiryType: 'manufacturer',
      storageLocation: 'Refrigerator',
      price: 2.8,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-apples',
      userId,
      productName: 'Red Apples',
      productImage: '/src/assets/images/pantry_fresh_produce_1795351070283.jpg',
      category: 'Fruits',
      quantity: 6,
      unit: 'pieces',
      purchaseDate: today,
      expiryDate: addDaysToTodayISO(5),
      expiryType: 'estimated',
      storageLocation: 'Refrigerator',
      price: 4.5,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-biscuits',
      userId,
      productName: 'Whole Wheat Biscuits',
      category: 'Snacks',
      quantity: 2,
      unit: 'packets',
      purchaseDate: fourDaysAgo,
      expiryDate: addDaysToTodayISO(20),
      expiryType: 'manufacturer',
      storageLocation: 'Kitchen shelf',
      price: 3.2,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-tomatoes',
      userId,
      productName: 'Vine Tomatoes',
      productImage: '/src/assets/images/pantry_fresh_produce_1795351070283.jpg',
      category: 'Vegetables',
      quantity: 1,
      unit: 'kg',
      purchaseDate: today,
      expiryDate: addDaysToTodayISO(4),
      expiryType: 'estimated',
      storageLocation: 'Refrigerator',
      price: 2.9,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-rice',
      userId,
      productName: 'Aged Basmati Rice',
      productImage: '/src/assets/images/pantry_dairy_staples_1795351069712.jpg',
      category: 'Grains and cereals',
      quantity: 5,
      unit: 'kg',
      purchaseDate: fourDaysAgo,
      expiryDate: addDaysToTodayISO(180),
      expiryType: 'manufacturer',
      storageLocation: 'Pantry',
      price: 12.5,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-curd',
      userId,
      productName: 'Natural Curd (Yogurt)',
      productImage: '/src/assets/images/pantry_dairy_staples_1795351069712.jpg',
      category: 'Dairy',
      quantity: 500,
      unit: 'g',
      purchaseDate: twoDaysAgo,
      expiryDate: addDaysToTodayISO(3),
      expiryType: 'manufacturer',
      storageLocation: 'Refrigerator',
      price: 1.9,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-bread',
      userId,
      productName: 'Multigrain Bread Loaf',
      productImage: '/src/assets/images/pantry_dairy_staples_1795351069712.jpg',
      category: 'Grains and cereals',
      quantity: 1,
      unit: 'packet',
      purchaseDate: today,
      expiryDate: addDaysToTodayISO(4),
      expiryType: 'manufacturer',
      storageLocation: 'Kitchen shelf',
      price: 2.4,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
    {
      itemId: 'demo-item-bananas',
      userId,
      productName: 'Ripe Bananas',
      productImage: '/src/assets/images/pantry_fresh_produce_1795351070283.jpg',
      category: 'Fruits',
      quantity: 6,
      unit: 'pieces',
      purchaseDate: today,
      expiryDate: addDaysToTodayISO(3),
      expiryType: 'estimated',
      storageLocation: 'Kitchen shelf',
      price: 1.8,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: true,
    },
  ];
}

export function buildSampleDemoReceipts(userId: string): ReceiptRecord[] {
  return [
    {
      receiptId: 'demo-rcpt-001',
      userId,
      storeName: 'Greenfield Fresh Market',
      billNumber: 'GFM-2026-8419',
      purchaseDate: addDaysToTodayISO(0),
      products: [
        {
          productName: 'Red Apples',
          quantity: 6,
          unit: 'pieces',
          price: 4.5,
          expiryDate: addDaysToTodayISO(5),
          expiryType: 'estimated',
          category: 'Fruits',
        },
        {
          productName: 'Vine Tomatoes',
          quantity: 1,
          unit: 'kg',
          price: 2.9,
          expiryDate: addDaysToTodayISO(4),
          expiryType: 'estimated',
          category: 'Vegetables',
        },
      ],
      totalAmount: 7.4,
      importStatus: 'imported',
      createdAt: new Date().toISOString(),
      isDemoSample: true,
    },
  ];
}

export function buildSampleReceiptQRPayload() {
  return {
    format: 'SMART_PANTRY_RECEIPT_V1',
    storeName: 'Greenfield Fresh Market',
    billNumber: `GFM-${Math.floor(100000 + Math.random() * 899999)}`,
    purchaseDate: addDaysToTodayISO(0),
    currency: 'USD',
    items: [
      {
        productName: 'Greek Yogurt',
        category: 'Dairy',
        quantity: 400,
        unit: 'g',
        price: 3.4,
        expiryDate: addDaysToTodayISO(6),
        expiryType: 'manufacturer',
        storageLocation: 'Refrigerator',
      },
      {
        productName: 'Baby Spinach',
        category: 'Vegetables',
        quantity: 250,
        unit: 'g',
        price: 2.6,
        expiryDate: addDaysToTodayISO(3),
        expiryType: 'estimated',
        storageLocation: 'Refrigerator',
      },
      {
        productName: 'Orange Juice',
        category: 'Beverages',
        quantity: 1,
        unit: 'litre',
        price: 4.2,
        expiryDate: addDaysToTodayISO(10),
        expiryType: 'manufacturer',
        storageLocation: 'Refrigerator',
      },
      {
        productName: 'Rolled Oats',
        category: 'Grains and cereals',
        quantity: 1,
        unit: 'kg',
        price: 3.9,
        expiryDate: addDaysToTodayISO(120),
        expiryType: 'manufacturer',
        storageLocation: 'Pantry',
      },
    ],
  };
}

export function syncNotificationsFromItems(
  items: PantryItem[],
  existing: AppNotification[],
  userId: string,
  reminderPrefs?: ReminderPreferences,
  options?: {
    alarmTime?: string;
    remindMissingExpiry?: boolean;
  }
): AppNotification[] {
  const prefs: ReminderPreferences = reminderPrefs ?? {
    sevenDaysBefore: true,
    threeDaysBefore: true,
    oneDayBefore: true,
    onExpiryDate: true,
  };
  const remindMissingExpiry = options?.remindMissingExpiry ?? true;
  const alarmTime = options?.alarmTime ?? '09:00';
  const existingKeys = new Set(
    existing.map((n) => `${n.itemId}::${n.notificationType}::${n.scheduledDate}`)
  );
  const generated: AppNotification[] = [...existing];
  const todayIso = addDaysToTodayISO(0);

  for (const item of items) {
    if (item.status === 'consumed') continue;

    if (!item.expiryDate || item.expiryType === 'none') {
      if (remindMissingExpiry) {
        const key = `${item.itemId}::missing_expiry::${todayIso}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          generated.unshift({
            notificationId: `notif-${item.itemId}-missing_expiry-${todayIso}`,
            userId,
            itemId: item.itemId,
            productName: item.productName,
            message: `${item.productName} (${item.quantity} ${item.unit}) is missing an expiry date. Add a printed or estimated date.`,
            scheduledDate: todayIso,
            notificationType: 'missing_expiry',
            alarmTime,
            isRead: false,
            createdAt: new Date().toISOString(),
            isDemoSample: item.isDemoSample,
          });
        }
      }
      continue;
    }

    const parts = item.expiryDate.split('-').map(Number);
    if (parts.length !== 3) continue;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    target.setHours(0, 0, 0, 0);
    const days = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    let type: AppNotification['notificationType'] | null = null;
    let message = '';
    if (days < 0) {
      type = 'expired';
      message = `${item.productName} expired ${Math.abs(days)} day(s) ago (${item.quantity} ${item.unit}). Check before discarding.`;
    } else if (days === 0 && prefs.onExpiryDate) {
      type = 'expiry_day';
      message = `${item.productName} expires today (${item.quantity} ${item.unit}).`;
    } else if (days === 1 && prefs.oneDayBefore) {
      type = '1_day';
      message = `${item.productName} expires tomorrow (${item.quantity} ${item.unit}). Plan a meal or store safely.`;
    } else if (days > 1 && days <= 3 && prefs.threeDaysBefore) {
      type = '3_days';
      message = `${item.productName} expires in ${days} days (${item.expiryType === 'estimated' ? 'estimated freshness' : 'printed date'}).`;
    } else if (days > 3 && days <= 7 && prefs.sevenDaysBefore) {
      type = '7_days';
      message = `${item.productName} is approaching expiry in ${days} days.`;
    }

    if (type) {
      const key = `${item.itemId}::${type}::${todayIso}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        generated.unshift({
          notificationId: `notif-${item.itemId}-${type}-${todayIso}`,
          userId,
          itemId: item.itemId,
          productName: item.productName,
          message,
          scheduledDate: todayIso,
          notificationType: type,
          alarmTime,
          isRead: false,
          createdAt: new Date().toISOString(),
          isDemoSample: item.isDemoSample,
        });
      }
    }
  }

  return generated;
}

function shiftIsoDate(baseIso: string, deltaDays: number): string | null {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildExpectedSchedulesForItem(
  item: PantryItem,
  userId: string,
  options?: {
    reminderPreferences?: ReminderPreferences;
    alarmTime?: string;
    remindMissingExpiry?: boolean;
  }
): ReminderSchedule[] {
  if (item.status === 'consumed') return [];

  const prefs: ReminderPreferences = options?.reminderPreferences ?? {
    sevenDaysBefore: true,
    threeDaysBefore: true,
    oneDayBefore: true,
    onExpiryDate: true,
  };
  const alarmTime =
    options?.alarmTime && /^\d{2}:\d{2}$/.test(options.alarmTime) ? options.alarmTime : '09:00';
  const remindMissingExpiry = options?.remindMissingExpiry ?? true;
  const todayIso = addDaysToTodayISO(0);
  const nowIso = new Date().toISOString();
  const cleanName = item.productName.trim().slice(0, 80) || 'Grocery item';

  if (!item.expiryDate || item.expiryType === 'none') {
    if (!remindMissingExpiry) return [];
    return [
      {
        scheduleId: `sched-${item.itemId}-missing_expiry`.slice(0, 128),
        userId,
        itemId: item.itemId,
        productName: cleanName,
        expiryDate: null,
        milestoneType: 'missing_expiry',
        scheduledDate: todayIso,
        alarmTime,
        status: 'scheduled',
        deliveryStatus: 'pending',
        notificationId: null,
        snoozedUntil: null,
        deliveredAt: null,
        cancelledAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        isDemoSample: item.isDemoSample,
      },
    ];
  }

  const expiryIso = item.expiryDate;
  const schedules: ReminderSchedule[] = [];

  if (expiryIso < todayIso) {
    schedules.push({
      scheduleId: `sched-${item.itemId}-expired`.slice(0, 128),
      userId,
      itemId: item.itemId,
      productName: cleanName,
      expiryDate: expiryIso,
      milestoneType: 'expired',
      scheduledDate: todayIso,
      alarmTime,
      status: 'scheduled',
      deliveryStatus: 'pending',
      notificationId: null,
      snoozedUntil: null,
      deliveredAt: null,
      cancelledAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: item.isDemoSample,
    });
    return schedules;
  }

  const candidates: Array<{
    enabled: boolean;
    offsetDays: number;
    milestoneType: NotificationIntervalType;
  }> = [
    { enabled: prefs.sevenDaysBefore !== false, offsetDays: -7, milestoneType: '7_days' },
    { enabled: prefs.threeDaysBefore !== false, offsetDays: -3, milestoneType: '3_days' },
    { enabled: prefs.oneDayBefore !== false, offsetDays: -1, milestoneType: '1_day' },
    { enabled: prefs.onExpiryDate !== false, offsetDays: 0, milestoneType: 'expiry_day' },
  ];

  for (const c of candidates) {
    if (!c.enabled) continue;
    const schedDate = shiftIsoDate(expiryIso, c.offsetDays);
    if (!schedDate || schedDate < todayIso) continue;
    schedules.push({
      scheduleId: `sched-${item.itemId}-${c.milestoneType}`.slice(0, 128),
      userId,
      itemId: item.itemId,
      productName: cleanName,
      expiryDate: expiryIso,
      milestoneType: c.milestoneType,
      scheduledDate: schedDate,
      alarmTime,
      status: 'scheduled',
      deliveryStatus: 'pending',
      notificationId: null,
      snoozedUntil: null,
      deliveredAt: null,
      cancelledAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      isDemoSample: item.isDemoSample,
    });
  }

  return schedules;
}
