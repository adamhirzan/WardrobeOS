import { useState } from 'react';
import { X, Trash2, Check, Sparkles, Loader2 } from 'lucide-react';
import { Category, WardrobeItem } from '../types';
import { CATEGORIES, formatCpw } from '../lib/format';
import { api } from '../lib/api';

interface ItemDetailModalProps {
  item: WardrobeItem;
  onClose: () => void;
  onSaved: (updated: WardrobeItem) => void;
  onDeleted: (id: string) => void;
}

export function ItemDetailModal({
  item,
  onClose,
  onSaved,
  onDeleted,
}: ItemDetailModalProps) {
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState<Category>(item.category);
  const [brand, setBrand] = useState(item.brand);
  const [color, setColor] = useState(item.color);
  const [fabric, setFabric] = useState(item.fabric);
  const [size, setSize] = useState(item.size);
  const [price, setPrice] = useState(String(item.price));
  const [purchaseDate, setPurchaseDate] = useState(item.purchaseDate);
  const [wears, setWears] = useState(String(item.wears));
  const [notes, setNotes] = useState(item.notes || '');
  const [currentImageUrl, setCurrentImageUrl] = useState(item.imageUrl);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(
    item.originalImageUrl || null
  );
  const [showingOriginal, setShowingOriginal] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStudioClean() {
    if (cleaning || saving) return;
    setCleaning(true);
    setError(null);
    try {
      const res = await api.studioClean({ itemId: item.id });
      setCurrentImageUrl(res.studioImageUrl);
      setOriginalImageUrl(res.originalImageUrl);
      setShowingOriginal(false);
      if (res.item) {
        onSaved(res.item);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (Your original photo and details are preserved.)`
          : 'Studio-Clean failed. Your original photo is preserved.'
      );
    } finally {
      setCleaning(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { item: updated } = await api.updateItem(item.id, {
        name,
        category,
        brand,
        color,
        fabric,
        size,
        price: Number(price) || 0,
        purchaseDate,
        wears: Math.max(0, Math.round(Number(wears) || 0)),
        notes,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update item');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await api.deleteItem(item.id);
      onDeleted(item.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete item');
      setSaving(false);
    }
  }

  const displayedPhoto =
    showingOriginal && originalImageUrl ? originalImageUrl : currentImageUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1A1918]/45 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-[#E5E0D8] bg-[#FAF8F5] shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#E5E0D8] px-5 py-4">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#6B655D]">
              Archive Record · {formatCpw(Number(price) || 0, Number(wears) || 0)}
            </p>
            <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
              Edit Garment Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#E5E0D8] bg-white p-2 text-[#6B655D] hover:text-[#1A1918]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5E0D8] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-[#E5E0D8] bg-[#F4F4F2]">
                <img
                  src={displayedPhoto}
                  alt={item.name}
                  className="h-full w-full object-cover"
                />
                {cleaning ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#FAF8F5]/85">
                    <Loader2 className="h-5 w-5 animate-spin text-[#1A1918]" />
                  </div>
                ) : null}
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-[#6B655D]">
                  {brand}
                </p>
                <p className="font-editorial text-xl font-medium text-[#1A1918]">
                  {name}
                </p>
                {cleaning ? (
                  <p className="mt-1 text-[11px] font-medium text-[#3D6B4F]">
                    Removing background &amp; creating studio flat-lay...
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {originalImageUrl ? (
                <div className="inline-flex rounded-full border border-[#E5E0D8] bg-[#FAF8F5] p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setShowingOriginal(true)}
                    className={`rounded-full px-2.5 py-1 transition-colors ${
                      showingOriginal
                        ? 'bg-[#1A1918] text-[#FAF8F5]'
                        : 'text-[#6B655D] hover:text-[#1A1918]'
                    }`}
                  >
                    Before
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowingOriginal(false)}
                    className={`rounded-full px-2.5 py-1 transition-colors ${
                      !showingOriginal
                        ? 'bg-[#1A1918] text-[#FAF8F5]'
                        : 'text-[#6B655D] hover:text-[#1A1918]'
                    }`}
                  >
                    After
                  </button>
                </div>
              ) : null}

              <button
                type="button"
                disabled={cleaning || saving}
                onClick={handleStudioClean}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#1A1918] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1A1918] transition-colors hover:bg-[#1A1918] hover:text-[#FAF8F5] disabled:opacity-50"
              >
                {cleaning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>
                  {cleaning
                    ? 'Cleaning...'
                    : originalImageUrl
                    ? 'Re-run Studio Clean'
                    : 'Studio Clean'}
                </span>
              </button>
            </div>
          </div>

          {error ? (
            <p className="rounded-lg bg-[#FDF2F0] px-3 py-2 text-xs text-[#9E3F35]">
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Item Name
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Category
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Brand
              </span>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Primary Color
              </span>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Fabric
              </span>
              <input
                type="text"
                value={fabric}
                onChange={(e) => setFabric(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Size
              </span>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                className="font-tabular mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Price (USD)
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="font-tabular mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Purchase Date
              </span>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="font-tabular mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Logged Wears
              </span>
              <input
                type="number"
                min="0"
                value={wears}
                onChange={(e) => setWears(e.target.value)}
                className="font-tabular mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                Notes
              </span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-between border-t border-[#E5E0D8] pt-4">
            <button
              type="button"
              disabled={saving || cleaning}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] px-3.5 py-2 text-xs font-medium text-[#9E3F35] hover:border-[#9E3F35] hover:bg-[#FDF2F0]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </button>

            <button
              type="submit"
              disabled={saving || cleaning}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1A1918] px-5 py-2 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
