import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Leaf, Loader2, X } from 'lucide-react';
import {
  ExpiryInfoType,
  PantryCategory,
  PantryItem,
  ProduceFreshnessStatus,
  StorageLocation,
} from '../types/pantry';
import {
  addDaysToTodayISO,
  formatReadableDate,
  PANTRY_CATEGORIES,
  STORAGE_LOCATIONS,
} from '../utils/expiry';
import {
  analyzeProduceItem,
  computeAutoProduceFreshness,
  FRESHNESS_STATUSES,
  getStorageDisplayLabel,
} from '../utils/produceFreshness';

interface ProductFormModalProps {
  isOpen: boolean;
  editingItem?: PantryItem | null;
  defaultStorageLocation: StorageLocation;
  onClose: () => void;
  onSave: (
    data: Omit<PantryItem, 'itemId' | 'userId' | 'createdAt' | 'updatedAt' | 'status'>
  ) => Promise<void> | void;
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  isOpen,
  editingItem,
  defaultStorageLocation,
  onClose,
  onSave,
}) => {
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState<PantryCategory>('Vegetables');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pieces');
  const [purchaseDate, setPurchaseDate] = useState(addDaysToTodayISO(0));
  const [expiryType, setExpiryType] = useState<ExpiryInfoType>('manufacturer');
  const [expiryDate, setExpiryDate] = useState('');
  const [leavePending, setLeavePending] = useState(false);
  const [storageLocation, setStorageLocation] =
    useState<StorageLocation>(defaultStorageLocation);
  const [price, setPrice] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [freshnessStatus, setFreshnessStatus] = useState<ProduceFreshnessStatus>('Fresh');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (editingItem) {
      setProductName(editingItem.productName);
      setCategory(editingItem.category);
      setQuantity(String(editingItem.quantity));
      setUnit(editingItem.unit);
      setPurchaseDate(editingItem.purchaseDate);
      setExpiryType(editingItem.expiryType);
      setExpiryDate(editingItem.expiryDate ?? '');
      setLeavePending(editingItem.expiryType === 'none' || !editingItem.expiryDate);
      setStorageLocation(editingItem.storageLocation);
      setPrice(editingItem.price !== undefined ? String(editingItem.price) : '');
      setUnitPrice(editingItem.unitPrice !== undefined ? String(editingItem.unitPrice) : '');
      setFreshnessStatus(
        editingItem.freshnessStatus ?? computeAutoProduceFreshness(editingItem.expiryDate)
      );
    } else {
      setProductName('');
      setCategory('Vegetables');
      setQuantity('1');
      setUnit('kg');
      setPurchaseDate(addDaysToTodayISO(0));
      setExpiryType('manufacturer');
      setExpiryDate('');
      setLeavePending(false);
      setStorageLocation(defaultStorageLocation);
      setPrice('');
      setUnitPrice('');
      setFreshnessStatus('Fresh');
    }
  }, [isOpen, editingItem, defaultStorageLocation]);

  const produceAnalysis = useMemo(
    () => analyzeProduceItem(productName, category, storageLocation, purchaseDate),
    [productName, category, storageLocation, purchaseDate]
  );

  if (!isOpen) return null;

  const handleApplyEstimatedProduceDate = () => {
    setLeavePending(false);
    setExpiryType('estimated');
    setExpiryDate(produceAnalysis.suggestedUseByDate);
    setFreshnessStatus(computeAutoProduceFreshness(produceAnalysis.suggestedUseByDate));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmedName = productName.trim();
    const parsedQty = Number(quantity);
    const parsedPrice = price.trim() === '' ? undefined : Number(price);
    const parsedUnitPrice = unitPrice.trim() === '' ? undefined : Number(unitPrice);

    if (trimmedName.length < 2) {
      setFormError('Product name must be at least 2 characters.');
      return;
    }
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      setFormError('Quantity must be greater than 0.');
      return;
    }
    if (!unit.trim()) {
      setFormError('Please enter a unit (e.g. kg, litre, pieces, packets).');
      return;
    }

    const effectiveExpiryType: ExpiryInfoType = leavePending ? 'none' : expiryType;
    if (effectiveExpiryType !== 'none' && !expiryDate) {
      setFormError(
        'Please enter the product expiry date, or check "Leave expiry date pending" so Smart Pantry reminds you later.'
      );
      return;
    }
    if (parsedPrice !== undefined && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      setFormError('Total price must be a valid non-negative number.');
      return;
    }
    if (parsedUnitPrice !== undefined && (Number.isNaN(parsedUnitPrice) || parsedUnitPrice < 0)) {
      setFormError('Unit price must be a valid non-negative number.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        productName: trimmedName,
        productImage: editingItem?.productImage,
        category,
        quantity: parsedQty,
        unit: unit.trim(),
        purchaseDate,
        expiryDate: effectiveExpiryType === 'none' ? null : expiryDate,
        expiryType: effectiveExpiryType,
        storageLocation,
        price: parsedPrice,
        unitPrice: parsedUnitPrice,
        discount: editingItem?.discount,
        freshnessStatus: produceAnalysis.isProduce ? freshnessStatus : undefined,
      });
      onClose();
    } catch (err) {
      let msg = 'Could not save product. Please try again.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          msg = parsed?.error || err.message;
        } catch {
          msg = err.message;
        }
      }
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#E3E7E1] bg-white shadow-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#E3E7E1] px-6 py-4">
          <h2 id="product-modal-title" className="font-display text-lg font-bold text-[#141D16]">
            {editingItem ? 'Edit Grocery Product' : 'Add Grocery Product'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#4B584E] hover:bg-[#F3F5F2] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor="prod-name"
              className="block text-xs font-semibold text-[#141D16] mb-1.5"
            >
              Product Name
            </label>
            <input
              id="prod-name"
              type="text"
              required
              maxLength={80}
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="e.g. Fresh Spinach, Vine Tomatoes, Organic Whole Milk"
              className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prod-category"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Category
              </label>
              <select
                id="prod-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as PantryCategory)}
                className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
              >
                {PANTRY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="prod-location"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Storage Condition / Location
              </label>
              <select
                id="prod-location"
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value as StorageLocation)}
                className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
              >
                {STORAGE_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {getStorageDisplayLabel(loc)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Intelligent Fruits & Vegetables Assistant */}
          {produceAnalysis.isProduce && (
            <div className="rounded-xl border border-[#C6DEC9] bg-[#F3FAF4] p-3.5 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#14532D]">
                  <Leaf className="h-4 w-4 shrink-0" />
                  <span>
                    {produceAnalysis.produceKind} Freshness Guide · {produceAnalysis.matchedLabel}
                  </span>
                </div>
                <span className="font-mono font-semibold text-[#14532D] tabular-nums">
                  ~{produceAnalysis.estimatedDays} days in{' '}
                  {storageLocation === 'Kitchen shelf' ? 'room temp' : storageLocation}
                </span>
              </div>

              <p className="text-[#3C4D40] leading-relaxed">{produceAnalysis.guidance}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D7E9DA] pt-2">
                <div className="text-[#141D16]">
                  Suggested Use-By:{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {formatReadableDate(produceAnalysis.suggestedUseByDate)}
                  </span>{' '}
                  <span className="font-semibold text-amber-800">(ESTIMATED DATE)</span>
                </div>
                <button
                  type="button"
                  onClick={handleApplyEstimatedProduceDate}
                  className="inline-flex items-center gap-1 rounded-md bg-[#14532D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#166534] cursor-pointer"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Apply Estimated Date
                </button>
              </div>

              <p className="text-[11px] font-medium text-amber-900">
                Estimate only — not a guaranteed food-safety expiry date; inspect produce before
                consuming.
              </p>

              {produceAnalysis.recommendedStorage !== storageLocation && (
                <div className="text-[11px] text-[#14532D]">
                  Tip: Recommended storage is{' '}
                  <button
                    type="button"
                    onClick={() => setStorageLocation(produceAnalysis.recommendedStorage)}
                    className="font-semibold underline cursor-pointer"
                  >
                    {getStorageDisplayLabel(produceAnalysis.recommendedStorage)}
                  </button>{' '}
                  for optimal freshness.
                </div>
              )}

              <div>
                <label
                  htmlFor="prod-freshness-status"
                  className="block text-[11px] font-semibold text-[#141D16] mb-1"
                >
                  Produce Freshness Status (Editable)
                </label>
                <select
                  id="prod-freshness-status"
                  value={freshnessStatus}
                  onChange={(e) =>
                    setFreshnessStatus(e.target.value as ProduceFreshnessStatus)
                  }
                  className="w-full rounded-lg border border-[#C6DEC9] bg-white px-2.5 py-1.5 text-xs font-medium text-[#141D16]"
                >
                  {FRESHNESS_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label
                htmlFor="prod-qty"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Quantity
              </label>
              <input
                id="prod-qty"
                type="number"
                step="any"
                min="0.1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm tabular-nums focus:border-[#14532D] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="prod-unit"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Unit
              </label>
              <input
                id="prod-unit"
                type="text"
                required
                maxLength={24}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg, litre, pcs"
                className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="prod-unit-price"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Unit Price
              </label>
              <input
                id="prod-unit-price"
                type="number"
                step="0.01"
                min="0"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm tabular-nums focus:border-[#14532D] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="prod-price"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Total Price
              </label>
              <input
                id="prod-price"
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm tabular-nums focus:border-[#14532D] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prod-purchase"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Purchase Date
              </label>
              <input
                id="prod-purchase"
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border border-[#D4DDD1] px-3 py-2 text-sm tabular-nums focus:border-[#14532D] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="prod-expiry-type"
                className="block text-xs font-semibold text-[#141D16] mb-1.5"
              >
                Expiry Date Source
              </label>
              <select
                id="prod-expiry-type"
                value={leavePending ? 'none' : expiryType}
                onChange={(e) => {
                  const val = e.target.value as ExpiryInfoType;
                  setExpiryType(val);
                  setLeavePending(val === 'none');
                }}
                className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-sm focus:border-[#14532D] focus:outline-none"
              >
                <option value="manufacturer">Manufacturer printed date</option>
                <option value="estimated">ESTIMATED DATE (Freshness estimate)</option>
                <option value="none">Expiry date not set (remind me later)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[#E3E7E1] bg-[#F8F9F7] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="prod-expiry-date"
                className="text-xs font-semibold text-[#141D16]"
              >
                {leavePending
                  ? 'Expiry date not set (Pending)'
                  : expiryType === 'estimated'
                    ? 'Suggested Use-By Date — ESTIMATED DATE (Editable)'
                    : 'Printed Expiry / Best-Before Date'}
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B584E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={leavePending}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setLeavePending(checked);
                    if (checked) {
                      setExpiryType('none');
                    } else if (expiryType === 'none') {
                      setExpiryType(produceAnalysis.isProduce ? 'estimated' : 'manufacturer');
                    }
                  }}
                  className="h-3.5 w-3.5 accent-[#14532D]"
                />
                Leave expiry pending (remind me later)
              </label>
            </div>

            {!leavePending ? (
              <input
                id="prod-expiry-date"
                type="date"
                required={!leavePending}
                value={expiryDate}
                onChange={(e) => {
                  setExpiryDate(e.target.value);
                  if (produceAnalysis.isProduce) {
                    setFreshnessStatus(computeAutoProduceFreshness(e.target.value));
                  }
                }}
                className="w-full rounded-lg border border-[#D4DDD1] bg-white px-3 py-2 text-sm tabular-nums focus:border-[#14532D] focus:outline-none"
              />
            ) : (
              <p className="text-[11px] text-amber-800">
                Saved as <strong>Expiry date not set</strong>. Smart Pantry will add this item to
                your missing-expiry reminder queue so you can enter the date later without any
                guessed expiry date.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E3E7E1] pt-4">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="rounded-lg border border-[#D4DDD1] px-4 py-2 text-sm font-medium text-[#4B584E] hover:bg-[#F3F5F2] disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-5 py-2 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-60 cursor-pointer"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSaving ? 'Saving...' : editingItem ? 'Save Changes' : 'Add to Pantry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
