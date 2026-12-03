import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PantryCategory, PantryItem, ProduceFreshnessStatus, StorageLocation } from '../types/pantry';
import { useAuth } from '../context/AuthContext';
import { usePantry } from '../context/PantryContext';
import {
  formatReadableDate,
  formatRelativeExpiryLabel,
  getDaysUntilExpiry,
  getEffectiveStatus,
  PANTRY_CATEGORIES,
  STORAGE_LOCATIONS,
} from '../utils/expiry';
import {
  FRESHNESS_STATUSES,
  getEffectiveProduceFreshnessStatus,
  isProduceItem,
} from '../utils/produceFreshness';

interface PantryViewProps {
  onOpenAddModal: () => void;
  onEditItem: (item: PantryItem) => void;
}

export const PantryView: React.FC<PantryViewProps> = ({
  onOpenAddModal,
  onEditItem,
}) => {
  const { user } = useAuth();
  const {
    items,
    updateItem,
    deleteItem,
    markConsumed,
    restoreActive,
    adjustQuantity,
    clearDemoSamples,
    loadDemoSamples,
    settings,
  } = usePantry();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PantryCategory | 'all'>('all');
  const [locationFilter, setLocationFilter] = useState<StorageLocation | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'consumed' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'expiry-asc' | 'name-asc' | 'recent'>('expiry-asc');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedItem = useMemo(
    () => (selectedItemId ? items.find((i) => i.itemId === selectedItemId) ?? null : null),
    [items, selectedItemId]
  );

  const hasDemoItems = items.some((i) => i.isDemoSample);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return items
      .filter((item) => {
        const eff = getEffectiveStatus(item);
        if (statusFilter === 'active' && eff === 'consumed') return false;
        if (statusFilter === 'consumed' && eff !== 'consumed') return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (locationFilter !== 'all' && item.storageLocation !== locationFilter) return false;
        if (
          query &&
          !item.productName.toLowerCase().includes(query) &&
          !item.category.toLowerCase().includes(query) &&
          !item.storageLocation.toLowerCase().includes(query)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name-asc') {
          return a.productName.localeCompare(b.productName);
        }
        if (sortBy === 'recent') {
          return b.createdAt.localeCompare(a.createdAt);
        }
        const da = getDaysUntilExpiry(a.expiryDate);
        const db = getDaysUntilExpiry(b.expiryDate);
        if (da === null && db === null) return 0;
        if (da === null) return 1;
        if (db === null) return -1;
        return da - db;
      });
  }, [items, searchQuery, categoryFilter, locationFilter, statusFilter, sortBy]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#141D16]">
            My Pantry
          </h1>
          <p className="mt-1 text-sm text-[#4B584E]">
            Manage active groceries, adjust quantities, and track printed, estimated, or pending
            expiry dates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user?.isDemoSession &&
            (hasDemoItems ? (
              <button
                type="button"
                onClick={clearDemoSamples}
                className="rounded-lg border border-[#D4DDD1] bg-white px-3.5 py-2 text-xs font-semibold text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
              >
                Clear Sample Data
              </button>
            ) : (
              <button
                type="button"
                onClick={loadDemoSamples}
                className="rounded-lg border border-[#D4DDD1] bg-white px-3.5 py-2 text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2] cursor-pointer"
              >
                Load Sample Products
              </button>
            ))}
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-xl border border-[#E3E7E1] bg-white p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6A766D]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products, categories, or storage locations..."
              className="w-full rounded-lg border border-[#D4DDD1] bg-white pl-9 pr-3 py-2 text-sm text-[#141D16] placeholder:text-[#8B978E] focus:border-[#14532D] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-[#F3F5F2] p-1">
              {(['active', 'consumed', 'all'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white text-[#141D16] shadow-xs'
                      : 'text-[#4B584E] hover:text-[#141D16]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as PantryCategory | 'all')}
              className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16] focus:border-[#14532D] focus:outline-none"
            >
              <option value="all">All Categories</option>
              {PANTRY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by storage location"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value as StorageLocation | 'all')}
              className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16] focus:border-[#14532D] focus:outline-none"
            >
              <option value="all">All Locations</option>
              {STORAGE_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'expiry-asc' | 'name-asc' | 'recent')
              }
              className="rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-xs font-medium text-[#141D16] focus:border-[#14532D] focus:outline-none"
            >
              <option value="expiry-asc">Sort: Nearest Expiry</option>
              <option value="name-asc">Sort: Name (A–Z)</option>
              <option value="recent">Sort: Recently Added</option>
            </select>
          </div>
        </div>
      </div>

      {/* Product Grid */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-[#E3E7E1] bg-white p-12 text-center">
          <p className="font-display text-base font-semibold text-[#141D16]">
            No matching pantry products found
          </p>
          <p className="mt-1 text-sm text-[#4B584E]">
            Try clearing your search filters, adding a product manually, or loading the sample
            demonstration items.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAddModal}
              className="rounded-lg bg-[#14532D] px-4 py-2 text-sm font-semibold text-white hover:bg-[#166534] cursor-pointer"
            >
              Add Grocery Product
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const rel = formatRelativeExpiryLabel(item);
            const effStatus = getEffectiveStatus(item);
            const produce = isProduceItem(item);
            const produceStatus = produce ? getEffectiveProduceFreshnessStatus(item) : null;

            return (
              <div
                key={item.itemId}
                className="flex flex-col justify-between rounded-xl border border-[#E3E7E1] bg-white p-5 transition-colors hover:border-[#C2CEC0]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-[#141D16]">
                        {item.productName}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#4B584E]">
                        {item.category} · {item.storageLocation}
                        {item.price !== undefined
                          ? ` · ${settings.currencySymbol}${item.price.toFixed(2)}`
                          : ''}
                        {item.isDemoSample ? ' · Demo Sample' : ''}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 text-xs font-semibold tabular-nums ${
                        rel.tone === 'urgent'
                          ? 'text-red-700'
                          : rel.tone === 'warning'
                            ? 'text-amber-700'
                            : rel.tone === 'fresh'
                              ? 'text-[#15803D]'
                              : 'text-[#4B584E]'
                      }`}
                    >
                      {rel.label}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#E3E7E1] pt-3 text-xs">
                    <div>
                      <span className="text-[#6A766D]">Quantity</span>
                      <div className="mt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => adjustQuantity(item.itemId, -1)}
                          aria-label={`Decrease quantity for ${item.productName}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#D4DDD1] text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="font-mono font-semibold text-[#141D16] tabular-nums">
                          {item.quantity} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustQuantity(item.itemId, 1)}
                          aria-label={`Increase quantity for ${item.productName}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#D4DDD1] text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="text-[#6A766D]">
                        {item.expiryType === 'estimated'
                          ? 'ESTIMATED DATE'
                          : item.expiryType === 'manufacturer'
                            ? 'Printed Expiry'
                            : 'Expiry Date'}
                      </span>
                      <div className="mt-1 font-mono font-medium text-[#141D16] tabular-nums">
                        {item.expiryType === 'none' || !item.expiryDate ? (
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            className="font-sans font-semibold text-amber-700 hover:underline cursor-pointer"
                          >
                            Expiry date not set — Add date
                          </button>
                        ) : (
                          formatReadableDate(item.expiryDate)
                        )}
                      </div>
                    </div>
                  </div>

                  {produce && effStatus !== 'consumed' && (
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[#F8F9F7] px-2.5 py-1.5 text-xs">
                      <span className="font-medium text-[#4B584E]">Condition:</span>
                      <select
                        aria-label={`Freshness status for ${item.productName}`}
                        value={produceStatus ?? 'Fresh'}
                        onChange={(e) =>
                          void updateItem(item.itemId, {
                            freshnessStatus: e.target.value as ProduceFreshnessStatus,
                          })
                        }
                        className="rounded border border-[#D4DDD1] bg-white px-2 py-0.5 text-xs font-semibold text-[#141D16]"
                      >
                        {FRESHNESS_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E7E1] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedItemId(item.itemId)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditItem(item)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    {confirmDeleteId === item.itemId ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmDeleteId(null);
                            try {
                              await deleteItem(item.itemId);
                            } catch {
                              // Surfaced via AppShell actionError banner
                            }
                          }}
                          className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-[#D4DDD1] px-2 py-1 text-[11px] font-medium text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.itemId)}
                        aria-label={`Delete ${item.productName}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {effStatus === 'consumed' ? (
                    <button
                      type="button"
                      onClick={() => restoreActive(item.itemId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DDD1] px-2.5 py-1.5 text-xs font-semibold text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => markConsumed(item.itemId)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F0F7F2] px-2.5 py-1.5 text-xs font-semibold text-[#14532D] hover:bg-[#DCFCE7] cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Consumed
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Detail Drawer Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E3E7E1] bg-white p-6 shadow-lg">
            <div className="flex items-start justify-between gap-4 border-b border-[#E3E7E1] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141D16]">
                  {selectedItem.productName}
                </h2>
                <p className="text-xs text-[#4B584E]">
                  {selectedItem.category}
                  {selectedItem.isDemoSample ? ' · Demonstration Sample Product' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItemId(null)}
                aria-label="Close details"
                className="rounded-lg p-1.5 text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Product ID</dt>
                <dd className="font-mono text-[#141D16]">{selectedItem.itemId}</dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Quantity</dt>
                <dd className="font-mono font-semibold text-[#141D16] tabular-nums">
                  {selectedItem.quantity} {selectedItem.unit}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Storage Location</dt>
                <dd className="font-medium text-[#141D16]">{selectedItem.storageLocation}</dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Purchase Date</dt>
                <dd className="font-mono text-[#141D16] tabular-nums">
                  {formatReadableDate(selectedItem.purchaseDate)}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Expiry Date</dt>
                <dd className="font-mono text-[#141D16] tabular-nums">
                  {formatReadableDate(selectedItem.expiryDate)}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Expiry Information Type</dt>
                <dd className="font-medium text-[#141D16] capitalize">
                  {selectedItem.expiryType === 'manufacturer'
                    ? 'Manufacturer printed'
                    : selectedItem.expiryType === 'estimated'
                      ? 'Estimated freshness'
                      : 'Expiry date not set'}
                </dd>
              </div>
              <div className="flex justify-between py-1 border-b border-[#F3F5F2]">
                <dt className="text-[#6A766D]">Price</dt>
                <dd className="font-mono text-[#141D16] tabular-nums">
                  {selectedItem.price !== undefined
                    ? `${settings.currencySymbol}${selectedItem.price.toFixed(2)}`
                    : 'Not recorded'}
                </dd>
              </div>
              <div className="flex justify-between py-1">
                <dt className="text-[#6A766D]">Status</dt>
                <dd className="font-semibold text-[#14532D] capitalize">
                  {getEffectiveStatus(selectedItem)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
};
