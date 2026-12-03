import {
  PantryCategory,
  PantryItem,
  ProduceFreshnessStatus,
  StorageLocation,
} from '../types/pantry';
import { addDaysToTodayISO, getDaysUntilExpiry } from './expiry';

export const FRESHNESS_STATUSES: ProduceFreshnessStatus[] = [
  'Fresh',
  'Use Soon',
  'Needs Attention',
  'Past Estimated Date',
];

interface ProduceRule {
  keywords: string[];
  kind: 'Fruit' | 'Vegetable';
  displayName: string;
  recommendedStorage: StorageLocation;
  shelfLifeDays: Record<StorageLocation, number>;
  guidance: string;
}

const PRODUCE_RULES: ProduceRule[] = [
  {
    keywords: ['apple', 'apples'],
    kind: 'Fruit',
    displayName: 'Apples',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 21,
      'Kitchen shelf': 7,
      Pantry: 10,
      Freezer: 180,
      Other: 7,
    },
    guidance: 'Crispest in the refrigerator crisper (about 21 days) vs. 7 days at room temperature.',
  },
  {
    keywords: ['banana', 'bananas'],
    kind: 'Fruit',
    displayName: 'Bananas',
    recommendedStorage: 'Kitchen shelf',
    shelfLifeDays: {
      'Kitchen shelf': 4,
      Refrigerator: 6,
      Pantry: 4,
      Freezer: 90,
      Other: 4,
    },
    guidance: 'Best kept at room temperature (~4 days); peel and freeze once overripe.',
  },
  {
    keywords: ['orange', 'oranges', 'mandarin', 'tangerine', 'citrus'],
    kind: 'Fruit',
    displayName: 'Oranges',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 21,
      'Kitchen shelf': 7,
      Pantry: 10,
      Freezer: 120,
      Other: 7,
    },
    guidance: 'Last ~7 days on a cool kitchen counter or up to 21 days refrigerated.',
  },
  {
    keywords: ['grape', 'grapes'],
    kind: 'Fruit',
    displayName: 'Grapes',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 7,
      'Kitchen shelf': 2,
      Pantry: 2,
      Freezer: 90,
      Other: 2,
    },
    guidance: 'Keep unwashed in the refrigerator (~7 days); wash right before eating.',
  },
  {
    keywords: ['tomato', 'tomatoes'],
    kind: 'Vegetable',
    displayName: 'Tomatoes',
    recommendedStorage: 'Kitchen shelf',
    shelfLifeDays: {
      'Kitchen shelf': 5,
      Refrigerator: 7,
      Pantry: 5,
      Freezer: 90,
      Other: 5,
    },
    guidance: 'Ripen at room temperature (~5 days) for flavor; refrigerate ripe ones up to 7 days.',
  },
  {
    keywords: ['potato', 'potatoes'],
    kind: 'Vegetable',
    displayName: 'Potatoes',
    recommendedStorage: 'Pantry',
    shelfLifeDays: {
      Pantry: 21,
      'Kitchen shelf': 14,
      Refrigerator: 14,
      Freezer: 180,
      Other: 14,
    },
    guidance: 'Store in a cool, dark, ventilated pantry (~21 days) away from onions.',
  },
  {
    keywords: ['onion', 'onions', 'shallot'],
    kind: 'Vegetable',
    displayName: 'Onions',
    recommendedStorage: 'Pantry',
    shelfLifeDays: {
      Pantry: 28,
      'Kitchen shelf': 21,
      Refrigerator: 14,
      Freezer: 120,
      Other: 14,
    },
    guidance: 'Whole onions stay dry and firm in a ventilated pantry (~28 days).',
  },
  {
    keywords: ['carrot', 'carrots'],
    kind: 'Vegetable',
    displayName: 'Carrots',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 21,
      'Kitchen shelf': 4,
      Pantry: 5,
      Freezer: 180,
      Other: 4,
    },
    guidance: 'Refrigerate in a sealed crisper bag (~21 days); tops wilt quickly at room temp.',
  },
  {
    keywords: ['spinach', 'palak', 'kale', 'lettuce', 'coriander', 'cilantro', 'greens', 'mint'],
    kind: 'Vegetable',
    displayName: 'Spinach & Leafy Greens',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 4,
      'Kitchen shelf': 1,
      Pantry: 1,
      Freezer: 120,
      Other: 1,
    },
    guidance: 'Highly perishable—refrigerate wrapped in dry paper towel (~4 days).',
  },
  {
    keywords: ['bean', 'beans', 'green beans', 'french beans'],
    kind: 'Vegetable',
    displayName: 'Beans',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 6,
      'Kitchen shelf': 2,
      Pantry: 2,
      Freezer: 180,
      Other: 2,
    },
    guidance: 'Store dry in a breathable bag inside the refrigerator (~6 days).',
  },
  {
    keywords: ['strawberry', 'strawberries', 'blueberry', 'blueberries', 'berry', 'berries', 'raspberry'],
    kind: 'Fruit',
    displayName: 'Berries',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 4,
      'Kitchen shelf': 1,
      Pantry: 1,
      Freezer: 180,
      Other: 1,
    },
    guidance: 'Refrigerate unwashed (~4 days) or freeze for smoothies.',
  },
  {
    keywords: ['mango', 'mangoes'],
    kind: 'Fruit',
    displayName: 'Mangoes',
    recommendedStorage: 'Kitchen shelf',
    shelfLifeDays: {
      'Kitchen shelf': 5,
      Refrigerator: 7,
      Pantry: 5,
      Freezer: 180,
      Other: 5,
    },
    guidance: 'Ripen on counter (~5 days), then refrigerate once soft for up to 7 days.',
  },
  {
    keywords: ['avocado', 'avocados'],
    kind: 'Fruit',
    displayName: 'Avocados',
    recommendedStorage: 'Kitchen shelf',
    shelfLifeDays: {
      'Kitchen shelf': 4,
      Refrigerator: 7,
      Pantry: 4,
      Freezer: 90,
      Other: 4,
    },
    guidance: 'Ripen at room temperature (~4 days); refrigerate ripe fruit to slow browning.',
  },
  {
    keywords: ['cucumber', 'cucumbers'],
    kind: 'Vegetable',
    displayName: 'Cucumbers',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 7,
      'Kitchen shelf': 3,
      Pantry: 3,
      Freezer: 30,
      Other: 3,
    },
    guidance: 'Best kept cool in the fridge (~7 days) away from ethylene-producing fruits.',
  },
  {
    keywords: ['pepper', 'capsicum', 'bell pepper'],
    kind: 'Vegetable',
    displayName: 'Bell Peppers',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 8,
      'Kitchen shelf': 3,
      Pantry: 3,
      Freezer: 180,
      Other: 3,
    },
    guidance: 'Keep dry in the crisper drawer (~8 days) vs. ~3 days at room temperature.',
  },
  {
    keywords: ['broccoli', 'cauliflower', 'cabbage'],
    kind: 'Vegetable',
    displayName: 'Cruciferous Vegetables',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 7,
      'Kitchen shelf': 2,
      Pantry: 2,
      Freezer: 180,
      Other: 2,
    },
    guidance: 'Refrigerate loosely wrapped (~7 days) to keep florets crisp.',
  },
  {
    keywords: ['lemon', 'lemons', 'lime', 'limes'],
    kind: 'Fruit',
    displayName: 'Lemons / Limes',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 21,
      'Kitchen shelf': 7,
      Pantry: 7,
      Freezer: 120,
      Other: 7,
    },
    guidance: 'Stay juicy up to 21 days in the fridge or ~7 days on the counter.',
  },
  {
    keywords: ['garlic', 'ginger'],
    kind: 'Vegetable',
    displayName: 'Garlic / Ginger',
    recommendedStorage: 'Pantry',
    shelfLifeDays: {
      Pantry: 30,
      'Kitchen shelf': 21,
      Refrigerator: 14,
      Freezer: 180,
      Other: 21,
    },
    guidance: 'Keep whole garlic/ginger in a cool dry pantry (~30 days).',
  },
  {
    keywords: ['mushroom', 'mushrooms'],
    kind: 'Vegetable',
    displayName: 'Mushrooms',
    recommendedStorage: 'Refrigerator',
    shelfLifeDays: {
      Refrigerator: 4,
      'Kitchen shelf': 1,
      Pantry: 1,
      Freezer: 90,
      Other: 1,
    },
    guidance: 'Store in a paper bag in the fridge (~4 days); avoid sealing in wet plastic.',
  },
];

export interface ProduceFreshnessSuggestion {
  isProduce: boolean;
  produceKind: 'Fruit' | 'Vegetable' | null;
  matchedLabel: string;
  estimatedDays: number;
  suggestedUseByDate: string;
  recommendedStorage: StorageLocation;
  guidance: string;
}

function addDaysToIsoDate(baseIso: string, offsetDays: number): string {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return addDaysToTodayISO(offsetDays);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function analyzeProduceItem(
  productName: string,
  category?: PantryCategory,
  storageLocation: StorageLocation = 'Refrigerator',
  purchaseDate?: string
): ProduceFreshnessSuggestion {
  const lower = productName.toLowerCase();
  const matched = PRODUCE_RULES.find((rule) =>
    rule.keywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower) || lower.includes(kw))
  );

  const baseDate = purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)
    ? purchaseDate
    : addDaysToTodayISO(0);

  if (matched) {
    const days = matched.shelfLifeDays[storageLocation] ?? matched.shelfLifeDays.Refrigerator;
    return {
      isProduce: true,
      produceKind: matched.kind,
      matchedLabel: matched.displayName,
      estimatedDays: days,
      suggestedUseByDate: addDaysToIsoDate(baseDate, days),
      recommendedStorage: matched.recommendedStorage,
      guidance: matched.guidance,
    };
  }

  if (category === 'Fruits' || category === 'Vegetables') {
    const kind = category === 'Fruits' ? 'Fruit' : 'Vegetable';
    const fallbackDaysByStorage: Record<StorageLocation, number> = {
      Refrigerator: kind === 'Fruit' ? 6 : 7,
      'Kitchen shelf': 3,
      Pantry: 4,
      Freezer: 120,
      Other: 3,
    };
    const days = fallbackDaysByStorage[storageLocation] ?? 5;
    return {
      isProduce: true,
      produceKind: kind,
      matchedLabel: `Fresh ${kind}`,
      estimatedDays: days,
      suggestedUseByDate: addDaysToIsoDate(baseDate, days),
      recommendedStorage: 'Refrigerator',
      guidance: `General ${kind.toLowerCase()} freshness estimate for ${
        storageLocation === 'Kitchen shelf' ? 'room temperature' : storageLocation.toLowerCase()
      }. Adjust date based on ripeness.`,
    };
  }

  return {
    isProduce: false,
    produceKind: null,
    matchedLabel: 'Packaged / Non-Produce',
    estimatedDays: 0,
    suggestedUseByDate: baseDate,
    recommendedStorage: storageLocation,
    guidance: 'Enter the printed expiry date from packaging or leave pending.',
  };
}

export function isProduceItem(item: Pick<PantryItem, 'productName' | 'category'>): boolean {
  if (item.category === 'Fruits' || item.category === 'Vegetables') return true;
  const lower = item.productName.toLowerCase();
  return PRODUCE_RULES.some((rule) =>
    rule.keywords.some((kw) => lower.includes(kw))
  );
}

export function computeAutoProduceFreshness(
  expiryDate: string | null
): ProduceFreshnessStatus {
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) return 'Fresh';
  if (days < 0) return 'Past Estimated Date';
  if (days <= 1) return 'Needs Attention';
  if (days <= 3) return 'Use Soon';
  return 'Fresh';
}

export function getEffectiveProduceFreshnessStatus(
  item: PantryItem
): ProduceFreshnessStatus {
  if (item.freshnessStatus) return item.freshnessStatus;
  return computeAutoProduceFreshness(item.expiryDate);
}

export function getStorageDisplayLabel(loc: StorageLocation): string {
  if (loc === 'Kitchen shelf') return 'Room temperature (Kitchen shelf)';
  return loc;
}
