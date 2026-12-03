import React, { useMemo } from 'react';
import { Info } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { usePantry } from '../context/PantryContext';
import { computePantryMetrics, getEffectiveStatus } from '../utils/expiry';

function formatMonthLabel(yearMonth: string): string {
  const parts = yearMonth.split('-').map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) return yearMonth;
  const d = new Date(parts[0], parts[1] - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export const AnalyticsView: React.FC = () => {
  const { items, settings } = usePantry();
  const metrics = computePantryMetrics(items);

  const statusPieData = [
    { name: 'Active', value: metrics.active, color: '#14532D' },
    { name: 'Consumed', value: metrics.consumed, color: '#16A34A' },
    { name: 'Expired', value: metrics.expired, color: '#DC2626' },
  ].filter((d) => d.value > 0);

  const monthlyTrends = useMemo(() => {
    const buckets = new Map<
      string,
      { monthKey: string; label: string; purchased: number; consumed: number; expired: number }
    >();

    for (const item of items) {
      const monthKey =
        item.purchaseDate && /^\d{4}-\d{2}/.test(item.purchaseDate)
          ? item.purchaseDate.slice(0, 7)
          : item.createdAt.slice(0, 7);

      const entry = buckets.get(monthKey) ?? {
        monthKey,
        label: formatMonthLabel(monthKey),
        purchased: 0,
        consumed: 0,
        expired: 0,
      };

      entry.purchased += 1;
      const status = getEffectiveStatus(item);
      if (status === 'consumed') entry.consumed += 1;
      if (status === 'expired') entry.expired += 1;

      buckets.set(monthKey, entry);
    }

    return Array.from(buckets.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [items]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
          Analytics &amp; Waste Reports
        </h1>
        <p className="mt-1 text-sm text-[#4B584E]">
          Calculated dynamically from your pantry history, consumption logs, and recorded prices.
        </p>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
          <div className="text-xs font-medium text-[#4B584E]">Total Grocery Purchases</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#141D16] tabular-nums">
            {metrics.total}
          </div>
          <div className="mt-1 text-xs text-[#6A766D]">Tracked products across all locations</div>
        </div>

        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
          <div className="text-xs font-medium text-[#4B584E]">Products Consumed</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#15803D] tabular-nums">
            {metrics.consumed}
          </div>
          <div className="mt-1 text-xs text-[#6A766D]">Used prior to expiry</div>
        </div>

        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
          <div className="text-xs font-medium text-[#4B584E]">Expired Products</div>
          <div className="mt-2 font-mono text-2xl font-bold text-red-700 tabular-nums">
            {metrics.expired}
          </div>
          <div className="mt-1 text-xs text-[#6A766D]">Potential food waste</div>
        </div>

        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
          <div className="text-xs font-medium text-[#4B584E]">Estimated Value Saved</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#14532D] tabular-nums">
            {settings.currencySymbol}
            {metrics.estimatedSavedAmount.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-[#6A766D]">
            Estimate based on recorded prices of consumed items
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-[#E3E7E1] bg-white p-4 text-xs text-[#4B584E]">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#14532D]" />
        <span>
          Estimated value saved reflects the recorded purchase prices of items you marked as
          consumed. It is an approximation for household tracking, not a verified financial audit.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-7">
          <h2 className="font-display text-base font-bold text-[#141D16]">
            Category-Wise Inventory &amp; Outcomes
          </h2>
          <p className="text-xs text-[#4B584E]">
            Total logged, consumed, and expired products per category
          </p>

          <div className="mt-4 h-72 w-full">
            {metrics.categoryCounts.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#6A766D]">
                No product records available yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={metrics.categoryCounts}
                  margin={{ top: 10, right: 12, left: -16, bottom: 24 }}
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
                  <Tooltip />
                  <Bar dataKey="count" name="Total" fill="#14532D" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="consumed" name="Consumed" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expired" name="Expired" fill="#DC2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#E3E7E1] bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-base font-bold text-[#141D16]">
            Consumption vs. Waste Ratio
          </h2>
          <p className="text-xs text-[#4B584E]">
            Current breakdown of active, consumed, and expired groceries
          </p>

          <div className="mt-4 h-72 w-full">
            {statusPieData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#6A766D]">
                Add groceries to calculate outcome distribution.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {statusPieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-4 text-xs">
            {statusPieData.map((d) => (
              <div key={d.name} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: d.color }}
                />
                <span className="font-medium text-[#141D16]">
                  {d.name}: <span className="font-mono tabular-nums">{d.value}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Monthly Consumption & Food Waste Trends */}
      <div className="rounded-xl border border-[#E3E7E1] bg-white p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#141D16]">
              Monthly Consumption &amp; Food Waste Trends
            </h2>
            <p className="text-xs text-[#4B584E]">
              Groceries grouped by purchase month showing total bought, consumed on time, and
              expired
            </p>
          </div>
          {metrics.estimatedWastedAmount > 0 && (
            <div className="text-xs text-[#4B584E] tabular-nums">
              Estimated expired value:{' '}
              <span className="font-mono font-semibold text-red-700">
                {settings.currencySymbol}
                {metrics.estimatedWastedAmount.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        <div className="mt-4 h-72 w-full">
          {monthlyTrends.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[#6A766D]">
              Add groceries to view monthly purchase, consumption, and waste trends.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyTrends}
                margin={{ top: 10, right: 16, left: -12, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E3E7E1" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#4B584E' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4B584E' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="purchased" name="Purchased" fill="#14532D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="consumed" name="Consumed" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expired" name="Expired" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
};
