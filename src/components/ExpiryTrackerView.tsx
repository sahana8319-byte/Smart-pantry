import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Leaf,
  List,
  Pencil,
  Search,
} from 'lucide-react';
import {
  PantryCategory,
  PantryItem,
  ProduceFreshnessStatus,
  StorageLocation,
} from '../types/pantry';
import { usePantry } from '../context/PantryContext';
import {
  ExpiryBucket,
  formatLocalDateISO,
  formatReadableDate,
  formatRelativeExpiryLabel,
  getDaysUntilExpiry,
  getEffectiveStatus,
  getExpiryBucket,
  PANTRY_CATEGORIES,
  STORAGE_LOCATIONS,
} from '../utils/expiry';
import {
  analyzeProduceItem,
  computeAutoProduceFreshness,
  FRESHNESS_STATUSES,
  getEffectiveProduceFreshnessStatus,
  getStorageDisplayLabel,
  isProduceItem,
} from '../utils/produceFreshness';

interface ExpiryTrackerViewProps {
  onEditItem: (item: PantryItem) => void;
}

const BUCKET_META: Array<{
  key: ExpiryBucket;
  title: string;
  subtitle: string;
  tone: string;
}> = [
  {
    key: 'today',
    title: 'Expiring Today',
    subtitle: 'Consume, cook, or freeze today',
    tone: 'text-red-700',
  },
  {
    key: 'tomorrow',
    title: 'Expiring Tomorrow',
    subtitle: 'Plan into tomorrow’s meals',
    tone: 'text-amber-700',
  },
  {
    key: 'within3',
    title: 'Expiring Within 3 Days',
    subtitle: 'High-priority pantry items',
    tone: 'text-amber-700',
  },
  {
    key: 'within7',
    title: 'Expiring Within 7 Days',
    subtitle: 'Upcoming weekly reminders',
    tone: 'text-[#14532D]',
  },
  {
    key: 'later',
    title: 'Expiring Later (> 7 Days)',
    subtitle: 'Longer-term pantry, fridge, and freezer stock',
    tone: 'text-[#15803D]',
  },
  {
    key: 'expired',
    title: 'Past Estimated / Expired Products',
    subtitle: 'Inspect carefully and remove if spoiled',
    tone: 'text-red-700',
  },
  {
    key: 'none',
    title: 'Products With Missing Expiry Dates (Pending)',
    subtitle: 'Add a printed or estimated date to enable reminders',
    tone: 'text-amber-800',
  },
];

export const ExpiryTrackerView: React.FC<ExpiryTrackerViewProps> = ({ onEditItem }) => {
  const { items, markConsumed, updateItem } = usePantry();

  const [viewMode, setViewMode] = useState<'list' | 'produce' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PantryCategory | 'all'>('all');
  const [freshnessFilter, setFreshnessFilter] = useState<ProduceFreshnessStatus | 'all'>('all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Consumed products are automatically removed from active expiry monitoring
  const monitoredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => getEffectiveStatus(item) !== 'consumed')
      .filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (q && !item.productName.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const da = getDaysUntilExpiry(a.expiryDate) ?? 9999;
        const db = getDaysUntilExpiry(b.expiryDate) ?? 9999;
        return sortOrder === 'asc' ? da - db : db - da;
      });
  }, [items, search, categoryFilter, sortOrder]);

  const produceItems = useMemo(() => {
    return monitoredItems
      .filter((item) => isProduceItem(item))
      .filter((item) => {
        if (freshnessFilter === 'all') return true;
        return getEffectiveProduceFreshnessStatus(item) === freshnessFilter;
      });
  }, [monitoredItems, freshnessFilter]);

  const produceStatusCounts = useMemo(() => {
    const counts: Record<ProduceFreshnessStatus, number> = {
      Fresh: 0,
      'Use Soon': 0,
      'Needs Attention': 0,
      'Past Estimated Date': 0,
    };
    for (const item of monitoredItems.filter((i) => isProduceItem(i))) {
      counts[getEffectiveProduceFreshnessStatus(item)] += 1;
    }
    return counts;
  }, [monitoredItems]);

  const groupedByBucket = useMemo(() => {
    const map = new Map<ExpiryBucket, PantryItem[]>();
    for (const meta of BUCKET_META) map.set(meta.key, []);
    for (const item of monitoredItems) {
      const b = getExpiryBucket(item);
      if (map.has(b)) {
        map.get(b)!.push(item);
      }
    }
    return map;
  }, [monitoredItems]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ dateIso: string | null; dayNum: number | null; items: PantryItem[] }> =
      [];

    for (let i = 0; i < firstDayIndex; i++) {
      cells.push({ dateIso: null, dayNum: null, items: [] });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateIso = formatLocalDateISO(new Date(year, month, d));
      const dayItems = monitoredItems.filter((item) => item.expiryDate === dateIso);
      cells.push({ dateIso, dayNum: d, items: dayItems });
    }

    return cells;
  }, [calendarMonth, monitoredItems]);

  const monthLabel = calendarMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
            Expiry &amp; Produce Freshness Tracker
          </h1>
          <p className="mt-1 text-sm text-[#4B584E]">
            Monitor upcoming deadlines, adjust storage-based fruit &amp; vegetable freshness
            estimates, or inspect your expiry calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EEF2EC] p-1 self-start">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'list' ? 'bg-white text-[#141D16] shadow-xs' : 'text-[#4B584E]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('produce')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'produce' ? 'bg-white text-[#141D16] shadow-xs' : 'text-[#4B584E]'
            }`}
          >
            <Leaf className="h-3.5 w-3.5" />
            Fruits &amp; Vegetables
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'calendar' ? 'bg-white text-[#141D16] shadow-xs' : 'text-[#4B584E]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Calendar View
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E3E7E1] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A766D]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter monitored products..."
            className="w-full rounded-lg border border-[#D4DDD1] pl-9 pr-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {viewMode === 'produce' ? (
            <select
              aria-label="Freshness status filter"
              value={freshnessFilter}
              onChange={(e) =>
                setFreshnessFilter(e.target.value as ProduceFreshnessStatus | 'all')
              }
              className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16]"
            >
              <option value="all">All Freshness States</option>
              {FRESHNESS_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st} ({produceStatusCounts[st]})
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Category filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as PantryCategory | 'all')}
              className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16]"
            >
              <option value="all">All Categories</option>
              {PANTRY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Sort expiry"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'asc' | 'desc')}
            className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16]"
          >
            <option value="asc">Soonest Expiry First</option>
            <option value="desc">Furthest Expiry First</option>
          </select>
        </div>
      </div>

      {viewMode === 'list' ? (
        <div className="space-y-4">
          {BUCKET_META.map((bucket) => {
            const list = groupedByBucket.get(bucket.key) ?? [];
            return (
              <section
                key={bucket.key}
                className="rounded-xl border border-[#E3E7E1] bg-white p-5"
              >
                <div className="flex items-center justify-between border-b border-[#E3E7E1] pb-3">
                  <div>
                    <h2 className={`font-display text-base font-bold ${bucket.tone}`}>
                      {bucket.title}
                    </h2>
                    <p className="text-xs text-[#4B584E]">{bucket.subtitle}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#141D16] tabular-nums">
                    {list.length} {list.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                {list.length === 0 ? (
                  <p className="pt-4 text-xs text-[#6A766D]">
                    No products in this window right now.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E3E7E1]">
                    {list.map((item) => {
                      const rel = formatRelativeExpiryLabel(item);
                      return (
                        <div
                          key={item.itemId}
                          className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-[#141D16]">
                                {item.productName}
                              </span>
                              <span className="text-xs text-[#6A766D]">
                                · {item.quantity} {item.unit} · {item.storageLocation}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#4B584E]">
                              {item.expiryType === 'manufacturer'
                                ? 'Manufacturer-printed date'
                                : item.expiryType === 'estimated'
                                  ? 'ESTIMATED DATE (Freshness estimate)'
                                  : 'Expiry date not set — edit to add'}
                              {item.expiryDate ? ` · ${formatReadableDate(item.expiryDate)}` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={`text-xs font-semibold tabular-nums ${
                                rel.tone === 'urgent'
                                  ? 'text-red-700'
                                  : rel.tone === 'warning'
                                    ? 'text-amber-700'
                                    : 'text-[#4B584E]'
                              }`}
                            >
                              {rel.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => onEditItem(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD1] px-2.5 py-1 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit date
                            </button>
                            <button
                              type="button"
                              onClick={() => markConsumed(item.itemId)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#F0F7F2] px-2.5 py-1 text-xs font-semibold text-[#14532D] hover:bg-[#DCFCE7] cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Consumed
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : viewMode === 'produce' ? (
        <div className="space-y-5">
          {/* Produce Status Summary Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FRESHNESS_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFreshnessFilter((prev) => (prev === st ? 'all' : st))}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  freshnessFilter === st
                    ? 'border-[#14532D] bg-[#F0F7F2]'
                    : 'border-[#E3E7E1] bg-white hover:border-[#C2CEC0]'
                }`}
              >
                <div className="text-xs font-medium text-[#4B584E]">{st}</div>
                <div
                  className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                    st === 'Past Estimated Date'
                      ? 'text-red-700'
                      : st === 'Needs Attention'
                        ? 'text-amber-700'
                        : st === 'Use Soon'
                          ? 'text-amber-600'
                          : 'text-[#15803D]'
                  }`}
                >
                  {produceStatusCounts[st]}
                </div>
              </button>
            ))}
          </div>

          <section className="rounded-xl border border-[#E3E7E1] bg-white p-5 space-y-4">
            <div className="border-b border-[#E3E7E1] pb-3 space-y-1.5">
              <h2 className="font-display text-base font-bold text-[#141D16]">
                Fruits &amp; Vegetables Freshness Manager ({produceItems.length})
              </h2>
              <p className="text-xs text-[#4B584E]">
                Switch storage conditions (Refrigerator vs. Room Temperature) to recalculate
                item-specific estimated use-by dates, or manually update freshness condition.
              </p>
              <p className="text-[11px] font-medium text-amber-900">
                Estimate only — not a guaranteed food-safety expiry date; always inspect fresh
                produce before consuming.
              </p>
            </div>

            {produceItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6A766D]">
                No fruits or vegetables match this freshness filter.
              </p>
            ) : (
              <div className="divide-y divide-[#E3E7E1]">
                {produceItems.map((item) => {
                  const analysis = analyzeProduceItem(
                    item.productName,
                    item.category,
                    item.storageLocation,
                    item.purchaseDate
                  );
                  const currentStatus = getEffectiveProduceFreshnessStatus(item);
                  return (
                    <div
                      key={item.itemId}
                      className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#141D16]">
                            {item.productName}
                          </span>
                          <span className="text-xs font-semibold text-[#14532D]">
                            · {analysis.produceKind ?? 'Produce'}
                          </span>
                          <span className="text-xs text-[#6A766D] tabular-nums">
                            · {item.quantity} {item.unit}
                          </span>
                        </div>

                        <p className="text-xs text-[#4B584E]">{analysis.guidance}</p>

                        <div className="text-xs text-[#4B584E]">
                          Current date:{' '}
                          <strong className="font-mono text-[#141D16]">
                            {item.expiryDate
                              ? formatReadableDate(item.expiryDate)
                              : 'Expiry date not set'}
                          </strong>{' '}
                          {item.expiryType === 'estimated' && (
                            <span className="font-semibold text-amber-800">(ESTIMATED DATE)</span>
                          )}{' '}
                          · Suggested for{' '}
                          {item.storageLocation === 'Kitchen shelf'
                            ? 'room temperature'
                            : item.storageLocation.toLowerCase()}
                          :{' '}
                          <strong className="font-mono">
                            {formatReadableDate(analysis.suggestedUseByDate)}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Storage condition for ${item.productName}`}
                          value={item.storageLocation}
                          onChange={(e) => {
                            const nextLoc = e.target.value as StorageLocation;
                            const nextAnalysis = analyzeProduceItem(
                              item.productName,
                              item.category,
                              nextLoc,
                              item.purchaseDate
                            );
                            void updateItem(item.itemId, {
                              storageLocation: nextLoc,
                              expiryDate: nextAnalysis.suggestedUseByDate,
                              expiryType: 'estimated',
                              freshnessStatus: computeAutoProduceFreshness(
                                nextAnalysis.suggestedUseByDate
                              ),
                            });
                          }}
                          className="rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141D16]"
                        >
                          {STORAGE_LOCATIONS.map((loc) => (
                            <option key={loc} value={loc}>
                              {getStorageDisplayLabel(loc)}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`Condition status for ${item.productName}`}
                          value={currentStatus}
                          onChange={(e) =>
                            void updateItem(item.itemId, {
                              freshnessStatus: e.target.value as ProduceFreshnessStatus,
                            })
                          }
                          className="rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#141D16]"
                        >
                          {FRESHNESS_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        {item.expiryDate !== analysis.suggestedUseByDate && (
                          <button
                            type="button"
                            onClick={() =>
                              void updateItem(item.itemId, {
                                expiryDate: analysis.suggestedUseByDate,
                                expiryType: 'estimated',
                                freshnessStatus: computeAutoProduceFreshness(
                                  analysis.suggestedUseByDate
                                ),
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[#14532D] bg-[#F0F7F2] px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#DCFCE7] cursor-pointer"
                          >
                            <CalendarPlus className="h-3.5 w-3.5" />
                            Apply Estimated
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onEditItem(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D4DDD1] px-2.5 py-1.5 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
          <div className="flex items-center justify-between pb-4">
            <h2 className="font-display text-lg font-bold text-[#141D16]">{monthLabel}</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                  )
                }
                aria-label="Previous month"
                className="rounded-lg border border-[#D4DDD1] p-1.5 hover:bg-[#F3F5F2] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                  )
                }
                aria-label="Next month"
                className="rounded-lg border border-[#D4DDD1] p-1.5 hover:bg-[#F3F5F2] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[640px] grid grid-cols-7 gap-px bg-[#E3E7E1] border border-[#E3E7E1] rounded-lg overflow-hidden text-xs">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div
                  key={d}
                  className="bg-[#F8F9F7] py-2 text-center font-semibold text-[#4B584E]"
                >
                  {d}
                </div>
              ))}

              {calendarDays.map((cell, idx) => (
                <div
                  key={cell.dateIso ?? `empty-${idx}`}
                  className="min-h-[92px] bg-white p-2 align-top"
                >
                  {cell.dayNum !== null && (
                    <>
                      <div className="font-mono text-[11px] font-semibold text-[#4B584E] tabular-nums">
                        {cell.dayNum}
                      </div>
                      <div className="mt-1 space-y-1">
                        {cell.items.map((item) => {
                          const rel = formatRelativeExpiryLabel(item);
                          return (
                            <button
                              key={item.itemId}
                              type="button"
                              onClick={() => onEditItem(item)}
                              className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium cursor-pointer ${
                                rel.tone === 'urgent'
                                  ? 'bg-red-50 text-red-800'
                                  : rel.tone === 'warning'
                                    ? 'bg-amber-50 text-amber-900'
                                    : 'bg-[#F0F7F2] text-[#14532D]'
                              }`}
                            >
                              {item.productName}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
