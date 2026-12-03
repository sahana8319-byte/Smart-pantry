import { PantryCategory, PantryItem, StorageLocation } from '../types/pantry';

export const PANTRY_CATEGORIES: PantryCategory[] = [
  'Fruits',
  'Vegetables',
  'Dairy',
  'Snacks',
  'Beverages',
  'Grains and cereals',
  'Frozen foods',
  'Meat and poultry',
  'Other groceries',
];

export const STORAGE_LOCATIONS: StorageLocation[] = [
  'Refrigerator',
  'Freezer',
  'Kitchen shelf',
  'Pantry',
  'Other',
];

export function formatLocalDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToTodayISO(offsetDays: number): string {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return formatLocalDateISO(date);
}

export function getDaysUntilExpiry(expiryDate: string | null): number | null {
  if (!expiryDate) return null;
  const parts = expiryDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);

  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export type ExpiryBucket =
  | 'today'
  | 'tomorrow'
  | 'within3'
  | 'within7'
  | 'later'
  | 'expired'
  | 'none';

export function getExpiryBucket(item: PantryItem): ExpiryBucket {
  if (!item.expiryDate || item.expiryType === 'none') return 'none';
  const days = getDaysUntilExpiry(item.expiryDate);
  if (days === null) return 'none';
  if (days < 0) return 'expired';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days <= 3) return 'within3';
  if (days <= 7) return 'within7';
  return 'later';
}

export function getEffectiveStatus(item: PantryItem): 'active' | 'consumed' | 'expired' {
  if (item.status === 'consumed') return 'consumed';
  const days = getDaysUntilExpiry(item.expiryDate);
  if (days !== null && days < 0) return 'expired';
  return 'active';
}

export function formatReadableDate(isoDate: string | null): string {
  if (!isoDate) return 'Expiry date not set';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeExpiryLabel(item: PantryItem): {
  label: string;
  tone: 'fresh' | 'warning' | 'urgent' | 'neutral';
} {
  if (item.status === 'consumed') {
    return { label: 'Consumed', tone: 'neutral' };
  }
  const days = getDaysUntilExpiry(item.expiryDate);
  if (days === null) {
    return { label: 'Expiry date not set', tone: 'neutral' };
  }
  if (days < 0) {
    const abs = Math.abs(days);
    return {
      label: abs === 1 ? 'Expired 1 day ago' : `Expired ${abs} days ago`,
      tone: 'urgent',
    };
  }
  if (days === 0) return { label: 'Expires today', tone: 'urgent' };
  if (days === 1) return { label: 'Expires tomorrow', tone: 'warning' };
  if (days <= 3) return { label: `In ${days} days`, tone: 'warning' };
  if (days <= 7) return { label: `In ${days} days`, tone: 'warning' };
  return { label: `In ${days} days`, tone: 'fresh' };
}

export interface PantryMetrics {
  total: number;
  active: number;
  expiringToday: number;
  expiringWithin3Days: number;
  expiringWithin7Days: number;
  expired: number;
  consumed: number;
  noExpiryInfo: number;
  totalSpending: number;
  estimatedSavedAmount: number;
  estimatedWastedAmount: number;
  categoryCounts: Array<{ category: PantryCategory; count: number; consumed: number; expired: number }>;
}

export function computePantryMetrics(items: PantryItem[]): PantryMetrics {
  let active = 0;
  let expiringToday = 0;
  let expiringWithin3Days = 0;
  let expiringWithin7Days = 0;
  let expired = 0;
  let consumed = 0;
  let noExpiryInfo = 0;
  let totalSpending = 0;
  let estimatedSavedAmount = 0;
  let estimatedWastedAmount = 0;

  const categoryMap = new Map<
    PantryCategory,
    { count: number; consumed: number; expired: number }
  >();
  for (const cat of PANTRY_CATEGORIES) {
    categoryMap.set(cat, { count: 0, consumed: 0, expired: 0 });
  }

  for (const item of items) {
    const effective = getEffectiveStatus(item);
    const catStats = categoryMap.get(item.category) ?? {
      count: 0,
      consumed: 0,
      expired: 0,
    };
    catStats.count += 1;
    totalSpending += item.price ?? 0;

    if (effective === 'consumed') {
      consumed += 1;
      catStats.consumed += 1;
      estimatedSavedAmount += item.price ?? 0;
    } else if (effective === 'expired') {
      expired += 1;
      catStats.expired += 1;
      estimatedWastedAmount += item.price ?? 0;
    } else {
      active += 1;
      const days = getDaysUntilExpiry(item.expiryDate);
      if (days === null) {
        noExpiryInfo += 1;
      } else {
        if (days === 0) expiringToday += 1;
        if (days >= 0 && days <= 3) expiringWithin3Days += 1;
        if (days >= 0 && days <= 7) expiringWithin7Days += 1;
      }
    }

    categoryMap.set(item.category, catStats);
  }

  const categoryCounts = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({ category, ...stats }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    total: items.length,
    active,
    expiringToday,
    expiringWithin3Days,
    expiringWithin7Days,
    expired,
    consumed,
    noExpiryInfo,
    totalSpending: Math.round(totalSpending * 100) / 100,
    estimatedSavedAmount: Math.round(estimatedSavedAmount * 100) / 100,
    estimatedWastedAmount: Math.round(estimatedWastedAmount * 100) / 100,
    categoryCounts,
  };
}
