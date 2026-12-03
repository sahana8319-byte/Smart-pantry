import React from 'react';
import {
  AlarmClock,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  ChefHat,
  Clock,
  Leaf,
  Package,
  Plus,
  QrCode,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppSection, PantryItem } from '../types/pantry';
import { usePantry } from '../context/PantryContext';
import {
  computePantryMetrics,
  formatReadableDate,
  formatRelativeExpiryLabel,
  getDaysUntilExpiry,
  getEffectiveStatus,
} from '../utils/expiry';
import {
  FRESHNESS_STATUSES,
  getEffectiveProduceFreshnessStatus,
  isProduceItem,
} from '../utils/produceFreshness';

interface DashboardViewProps {
  onNavigate: (section: AppSection) => void;
  onOpenAddModal: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onOpenAddModal,
}) => {
  const { items, receipts, markConsumed, settings, triggerAlarmNow, notifications } = usePantry();
  const metrics = computePantryMetrics(items);

  // Include receipt totals if items lack individual prices on older receipts
  const totalSpending =
    metrics.totalSpending > 0
      ? metrics.totalSpending
      : Math.round(receipts.reduce((sum, r) => sum + (r.totalAmount || 0), 0) * 100) / 100;

  const upcomingReminders = items
    .filter((item) => getEffectiveStatus(item) === 'active' && item.expiryDate)
    .map((item) => ({
      item,
      days: getDaysUntilExpiry(item.expiryDate) ?? 999,
    }))
    .filter((entry) => entry.days >= 0 && entry.days <= 7)
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);

  const missingExpiryItems = items.filter(
    (item) => getEffectiveStatus(item) !== 'consumed' && (!item.expiryDate || item.expiryType === 'none')
  );

  const produceItems = items.filter(
    (item) => getEffectiveStatus(item) !== 'consumed' && isProduceItem(item)
  );
  const produceFreshnessBreakdown = FRESHNESS_STATUSES.map((status) => ({
    status,
    count: produceItems.filter((item) => getEffectiveProduceFreshnessStatus(item) === status)
      .length,
  }));

  const rescueCandidates = items
    .filter((item) => getEffectiveStatus(item) === 'active')
    .map((item) => ({
      item,
      days: getDaysUntilExpiry(item.expiryDate) ?? 999,
      freshness: isProduceItem(item) ? getEffectiveProduceFreshnessStatus(item) : undefined,
    }))
    .filter(
      (entry) =>
        entry.days <= 5 ||
        entry.freshness === 'Needs Attention' ||
        entry.freshness === 'Use Soon'
    )
    .sort((a, b) => a.days - b.days)
    .slice(0, 4);

  const recentlyAdded = [...items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  const unreadAlarmCount = notifications.filter((n) => !n.isRead).length;

  const monthlyTrendData = (() => {
    const map = new Map<string, { month: string; purchased: number; consumed: number }>();
    for (const item of items) {
      const dateStr = item.purchaseDate || item.createdAt.slice(0, 10);
      const [y, m] = dateStr.split('-').map(Number);
      if (!y || !m) continue;
      const d = new Date(y, m - 1, 1);
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const curr = map.get(key) ?? { month: label, purchased: 0, consumed: 0 };
      curr.purchased += 1;
      if (item.status === 'consumed') curr.consumed += 1;
      map.set(key, curr);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => val);
  })();

  const kpiCards = [
    {
      label: 'Total Grocery Products',
      value: String(metrics.total),
      note: `${metrics.active} active · ${metrics.consumed} consumed`,
      icon: Package,
      toneClass: 'text-[#14532D]',
    },
    {
      label: 'Total Grocery Spending',
      value: `${settings.currencySymbol}${totalSpending.toFixed(2)}`,
      note: `${receipts.length} imported bill(s)`,
      icon: Wallet,
      toneClass: 'text-[#14532D]',
    },
    {
      label: 'Expiring Soon (≤7d)',
      value: String(metrics.expiringWithin7Days),
      note: `${metrics.expiringToday} today · ${metrics.expiringWithin3Days} ≤3 days`,
      icon: Clock,
      toneClass: metrics.expiringWithin7Days > 0 ? 'text-amber-700' : 'text-[#4B584E]',
    },
    {
      label: 'Past Estimated / Expired',
      value: String(metrics.expired),
      note: 'Review or discard safely',
      icon: XCircle,
      toneClass: metrics.expired > 0 ? 'text-red-700' : 'text-[#4B584E]',
    },
    {
      label: 'Missing Expiry Dates',
      value: String(metrics.noExpiryInfo),
      note: 'Pending date entry',
      icon: AlertTriangle,
      toneClass: metrics.noExpiryInfo > 0 ? 'text-amber-700' : 'text-[#4B584E]',
    },
    {
      label: 'Active Alarm Queue',
      value: String(unreadAlarmCount),
      note: `Daily alarm at ${settings.alarmTime ?? '09:00'}`,
      icon: CalendarClock,
      toneClass: unreadAlarmCount > 0 ? 'text-[#14532D]' : 'text-[#4B584E]',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
            Smart Pantry Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#4B584E]">
            Live spending, produce freshness, expiry alarms, and zero-waste cooking priorities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D4DDD1] bg-white px-4 py-2 text-sm font-semibold text-[#141D16] hover:bg-[#F0F7F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="h-4 w-4 text-[#14532D]" />
            Scan Bill / Barcode
          </button>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-[#E3E7E1] bg-white p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#4B584E]">{kpi.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${kpi.toneClass}`} />
              </div>
              <div className="mt-3">
                <div className={`font-mono text-2xl font-semibold tabular-nums ${kpi.toneClass}`}>
                  {kpi.value}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6A766D]">{kpi.note}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Produce Freshness + Missing Expiry + Recipe Preview Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Fruits & Vegetables Freshness Status */}
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E3E7E1] pb-3">
            <div className="flex items-center gap-2">
              <Leaf className="h-4 w-4 text-[#14532D]" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#141D16]">
                  Fruits &amp; Vegetables Freshness
                </h2>
                <p className="text-xs text-[#4B584E]">{produceItems.length} tracked produce items</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('expiry')}
              className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {produceFreshnessBreakdown.map((entry) => (
              <div
                key={entry.status}
                className="rounded-lg border border-[#E3E7E1] bg-[#F8F9F7] px-3 py-2.5"
              >
                <div className="text-[#4B584E]">{entry.status}</div>
                <div
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    entry.status === 'Past Estimated Date'
                      ? 'text-red-700'
                      : entry.status === 'Needs Attention'
                        ? 'text-amber-700'
                        : entry.status === 'Use Soon'
                          ? 'text-amber-600'
                          : 'text-[#15803D]'
                  }`}
                >
                  {entry.count}
                </div>
              </div>
            ))}
          </div>

          {missingExpiryItems.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>
                <strong>{missingExpiryItems.length}</strong> product(s) missing expiry date
              </span>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="font-semibold underline cursor-pointer shrink-0"
              >
                Add dates
              </button>
            </div>
          )}
        </div>

        {/* Recipe Suggestions Preview */}
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E7E1] pb-3">
            <div className="flex items-center gap-2">
              <ChefHat className="h-4 w-4 text-[#14532D]" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#141D16]">
                  Use These Before They Expire — Recipe Preview
                </h2>
                <p className="text-xs text-[#4B584E]">
                  Priority ingredients ready to turn into Breakfast, Lunch, Dinner, or Snacks
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('recipes')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] cursor-pointer"
            >
              Generate AI Recipes
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {rescueCandidates.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#6A766D]">
              All active groceries have plenty of shelf life left. Open Recipe Ideas anytime to cook
              with your current stock.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {rescueCandidates.map(({ item, freshness }) => {
                const rel = formatRelativeExpiryLabel(item);
                return (
                  <div
                    key={item.itemId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E3E7E1] bg-[#F8F9F7] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#141D16]">
                        {item.productName}
                      </div>
                      <div className="text-[#6A766D] tabular-nums">
                        {item.quantity} {item.unit}
                        {freshness ? ` · ${freshness}` : ''}
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold text-amber-700 tabular-nums">
                      {rel.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141D16]">
                Grocery Category Breakdown
              </h2>
              <p className="text-xs text-[#4B584E]">
                Active and logged products grouped by pantry category
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              Full reports
            </button>
          </div>

          <div className="mt-4 h-64 w-full">
            {metrics.categoryCounts.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-[#6A766D]">
                Add groceries to see category statistics.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={metrics.categoryCounts}
                  margin={{ top: 8, right: 12, left: -16, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3E7E1" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#4B584E' }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4B584E' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E3E7E1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Products" fill="#14532D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141D16]">
              Monthly Consumption Trend
            </h2>
            <p className="text-xs text-[#4B584E]">
              Purchased vs. marked consumed across recorded months
            </p>
          </div>

          <div className="mt-4 h-64 w-full">
            {monthlyTrendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-[#6A766D]">
                No dated items available yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={monthlyTrendData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3E7E1" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#4B584E' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4B584E' }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E3E7E1',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="purchased"
                    name="Purchased"
                    stroke="#14532D"
                    fill="#14532D"
                    fillOpacity={0.15}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="consumed"
                    name="Consumed"
                    stroke="#15803D"
                    fill="#86EFAC"
                    fillOpacity={0.3}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Lists Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Upcoming Alarm Reminders */}
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E7E1] pb-3.5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141D16]">
                Upcoming Alarm Reminders
              </h2>
              <p className="text-xs text-[#4B584E]">
                Scheduled daily alarm at{' '}
                <span className="font-mono font-semibold text-[#141D16]">
                  {settings.alarmTime ?? '09:00'}
                </span>{' '}
                for items expiring within 7 days
              </p>
            </div>
            <div className="flex items-center gap-3">
              {unreadAlarmCount > 0 && (
                <button
                  type="button"
                  onClick={() => triggerAlarmNow('all')}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  <AlarmClock className="h-3.5 w-3.5" />
                  Ring Alarm
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
              >
                Alarm settings
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {upcomingReminders.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6A766D]">
              No active items expiring in the next 7 days.
            </div>
          ) : (
            <div className="divide-y divide-[#E3E7E1]">
              {upcomingReminders.map(({ item }) => {
                const status = formatRelativeExpiryLabel(item);
                return (
                  <div
                    key={item.itemId}
                    className="flex items-center justify-between gap-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#141D16]">
                          {item.productName}
                        </span>
                        {item.isDemoSample && (
                          <span className="text-[11px] font-medium text-[#6A766D]">
                            · Demo Sample
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#4B584E]">
                        <span className="tabular-nums">
                          {item.quantity} {item.unit}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.storageLocation}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {item.expiryType === 'estimated'
                            ? 'ESTIMATED DATE'
                            : 'Printed date'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          status.tone === 'urgent'
                            ? 'text-red-700'
                            : status.tone === 'warning'
                              ? 'text-amber-700'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {status.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => markConsumed(item.itemId)}
                        className="rounded-lg border border-[#D4DDD1] px-2.5 py-1 text-xs font-medium text-[#14532D] hover:bg-[#F0F7F2] cursor-pointer"
                      >
                        Mark used
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recently Added Groceries */}
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[#E3E7E1] pb-3.5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141D16]">
                Recently Added Groceries
              </h2>
              <p className="text-xs text-[#4B584E]">Latest entries in your household pantry</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pantry')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              View pantry
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentlyAdded.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6A766D]">
              Your pantry is empty. Add items manually, scan a barcode, or upload a bill.
            </div>
          ) : (
            <div className="divide-y divide-[#E3E7E1]">
              {recentlyAdded.map((item: PantryItem) => (
                <div
                  key={item.itemId}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#141D16]">
                      {item.productName}
                    </div>
                    <div className="mt-0.5 text-xs text-[#4B584E]">
                      {item.category} · {item.storageLocation}
                      {item.price !== undefined
                        ? ` · ${settings.currencySymbol}${item.price.toFixed(2)}`
                        : ''}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs font-medium text-[#141D16] tabular-nums">
                      {item.quantity} {item.unit}
                    </div>
                    <div className="text-[11px] text-[#6A766D] tabular-nums">
                      {item.expiryDate ? formatReadableDate(item.expiryDate) : 'Expiry date not set'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
