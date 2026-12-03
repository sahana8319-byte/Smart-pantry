export type PantryCategory =
  | 'Fruits'
  | 'Vegetables'
  | 'Dairy'
  | 'Snacks'
  | 'Beverages'
  | 'Grains and cereals'
  | 'Frozen foods'
  | 'Meat and poultry'
  | 'Other groceries';

export type StorageLocation =
  | 'Refrigerator'
  | 'Freezer'
  | 'Kitchen shelf'
  | 'Pantry'
  | 'Other';

export type ExpiryInfoType = 'manufacturer' | 'estimated' | 'none';

export type ProductStatus = 'active' | 'consumed' | 'expired';

export type ProduceFreshnessStatus =
  | 'Fresh'
  | 'Use Soon'
  | 'Needs Attention'
  | 'Past Estimated Date';

export interface PantryItem {
  itemId: string;
  userId: string;
  productName: string;
  productImage?: string;
  category: PantryCategory;
  quantity: number;
  unit: string;
  purchaseDate: string; // YYYY-MM-DD
  expiryDate: string | null; // YYYY-MM-DD or null
  expiryType: ExpiryInfoType;
  storageLocation: StorageLocation;
  price?: number;
  unitPrice?: number;
  discount?: number;
  freshnessStatus?: ProduceFreshnessStatus;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
  isDemoSample?: boolean;
  receiptId?: string;
}

export interface ReceiptProductDraft {
  id: string;
  productName: string;
  category: PantryCategory;
  quantity: number;
  unit: string;
  unitPrice?: number;
  price?: number;
  discount?: number;
  purchaseDate: string;
  expiryDate: string | null;
  expiryType: ExpiryInfoType;
  storageLocation: StorageLocation;
  uncertain?: boolean;
  notes?: string;
  selected: boolean;
}

export interface ReceiptRecord {
  receiptId: string;
  userId: string;
  storeName: string;
  billNumber: string;
  purchaseDate: string;
  currency?: string;
  subtotal?: number;
  discountTotal?: number;
  products: Array<{
    productName: string;
    quantity: number;
    unit: string;
    unitPrice?: number;
    price?: number;
    discount?: number;
    expiryDate: string | null;
    expiryType: ExpiryInfoType;
    category: PantryCategory;
  }>;
  totalAmount: number;
  importStatus: 'imported' | 'pending';
  createdAt: string;
  isDemoSample?: boolean;
}

export type NotificationIntervalType =
  | '7_days'
  | '3_days'
  | '1_day'
  | 'expiry_day'
  | 'expired'
  | 'missing_expiry';

export interface AppNotification {
  notificationId: string;
  userId: string;
  itemId: string;
  productName: string;
  message: string;
  scheduledDate: string;
  notificationType: NotificationIntervalType;
  isRead: boolean;
  alarmTime?: string;
  snoozedUntil?: string;
  createdAt: string;
  isDemoSample?: boolean;
}

export type ScheduleStatus =
  | 'scheduled'
  | 'delivered'
  | 'snoozed'
  | 'dismissed'
  | 'cancelled';

export type ScheduleDeliveryStatus =
  | 'pending'
  | 'in_app_delivered'
  | 'push_sent'
  | 'push_failed'
  | 'cancelled';

export interface ReminderSchedule {
  scheduleId: string;
  userId: string;
  itemId: string;
  productName: string;
  expiryDate: string | null;
  milestoneType: NotificationIntervalType;
  scheduledDate: string;
  alarmTime: string;
  status: ScheduleStatus;
  deliveryStatus: ScheduleDeliveryStatus;
  notificationId?: string | null;
  snoozedUntil?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  isDemoSample?: boolean;
}

export interface ReminderPreferences {
  sevenDaysBefore: boolean;
  threeDaysBefore: boolean;
  oneDayBefore: boolean;
  onExpiryDate: boolean;
}

export interface UserSettings {
  userId: string;
  reminderPreferences: ReminderPreferences;
  notificationEnabled: boolean;
  defaultStorageLocation: StorageLocation;
  currencySymbol: string;
  alarmTime?: string; // HH:MM (24-hour)
  alarmSoundEnabled?: boolean;
  remindMissingExpiry?: boolean;
  timezoneOffsetMinutes?: number;
}

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  photoUrl?: string;
  authProvider: 'email' | 'google' | 'demo';
  emailVerified?: boolean;
  createdAt: string;
  isDemoSession: boolean;
}

export type AppSection =
  | 'dashboard'
  | 'pantry'
  | 'scanner'
  | 'expiry'
  | 'recipes'
  | 'notifications'
  | 'analytics'
  | 'settings';

export type AuthScreenMode = 'login' | 'register' | 'forgot-password';
