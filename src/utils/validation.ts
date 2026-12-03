export const VALIDATION_LIMITS = {
  ID_MAX_LENGTH: 128,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  NAME_MAX_LENGTH: 80,
  EMAIL_MAX_LENGTH: 160,
  PRODUCT_NAME_MIN: 2,
  PRODUCT_NAME_MAX: 80,
  UNIT_MAX_LENGTH: 24,
  STORE_NAME_MAX: 100,
  BILL_NUMBER_MAX: 64,
  NOTIFICATION_MSG_MAX: 280,
  ISO_DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  ALARM_TIME_PATTERN: /^\d{2}:\d{2}$/,
  CURRENCY_MAX_LENGTH: 12,
  MAX_QUANTITY: 100000,
  MAX_PRICE: 100000,
  MAX_RECEIPT_PRODUCTS: 100,
} as const;

export function generateSafeDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'doc';
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}-${Date.now()}-${rand}`.slice(0, VALIDATION_LIMITS.ID_MAX_LENGTH);
}

export function sanitizeProductString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}
