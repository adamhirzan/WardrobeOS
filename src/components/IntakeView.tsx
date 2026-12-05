import { useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  Check,
  Search,
  Plus,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Edit3,
  Wand2,
} from 'lucide-react';
import {
  Category,
  DuplicateCheck,
  MatchedItemPreview,
  WardrobeItem,
} from '../types';
import {
  CATEGORIES,
  compressImageFile,
  formatCpw,
  formatCurrency,
  formatDate,
} from '../lib/format';
import { api } from '../lib/api';
import { ItemDetailModal } from './ItemDetailModal';

interface IntakeViewProps {
  items: WardrobeItem[];
  onItemAdded: (item: WardrobeItem) => void;
  onItemUpdated: (item: WardrobeItem) => void;
  onItemDeleted: (id: string) => void;
}

interface DraftItem {
  imageDataUrl: string;
  name: string;
  category: Category;
  brand: string;
  color: string;
  fabric: string;
  size: string;
  price: string;
  purchaseDate: string;
  notes: string;
  needsStudioClean: boolean;
  studioImageUrl: string | null;
  originalImageUrl: string | null;
  previewMode: 'after' | 'before';
  imageHash: string | null;
  duplicateCheck: DuplicateCheck | null;
  matchedItem: MatchedItemPreview | null;
  duplicateDismissed: boolean;
}

export function IntakeView({
  items,
  onItemAdded,
  onItemUpdated,
  onItemDeleted,
}: IntakeViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cleaningDraft, setCleaningDraft] = useState(false);
  const [cleanError, setCleanError] = useState<string | null>(null);
  const [cleaningItemId, setCleaningItemId] = useState<string | null>(null);
  const [cardBeforeMap, setCardBeforeMap] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftItem | null>(null);
  const [activeFilter, setActiveFilter] = useState<'All' | Category>('All');
  const [search, setSearch] = useState('');
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 3500);
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setError(null);
    setCleanError(null);
    setScanning(true);

    try {
      const { dataUrl } = await compressImageFile(file);
      const today = new Date().toISOString().slice(0, 10);

      try {
        const res = await api.catalogImage(dataUrl);
        const { extracted } = res;
        setDraft({
          imageDataUrl: dataUrl,
          name: extracted.name,
          category: extracted.category,
          brand: extracted.brand,
          color: extracted.color,
          fabric: extracted.fabric,
          size: extracted.size,
          price: String(extracted.price),
          purchaseDate: today,
          notes: extracted.notes || '',
          needsStudioClean: Boolean(extracted.needsStudioClean),
          studioImageUrl: null,
          originalImageUrl: null,
          previewMode: 'after',
          imageHash: res.imageHash || null,
          duplicateCheck: res.duplicateCheck || null,
          matchedItem: res.matchedItem || null,
          duplicateDismissed: false,
        });
      } catch (aiErr) {
        // Still open confirmation card with photo so user can edit manually if AI fails
        setError(
          aiErr instanceof Error
            ? `${aiErr.message} You can still fill in the confirmation card below and save.`
            : 'AI extraction failed. Fill in the details below to save.'
        );
        setDraft({
          imageDataUrl: dataUrl,
          name: '',
          category: 'Tops',
          brand: '',
          color: '',
          fabric: '',
          size: 'M',
          price: '65',
          purchaseDate: today,
          notes: '',
          needsStudioClean: true,
          studioImageUrl: null,
          originalImageUrl: null,
          previewMode: 'after',
          imageHash: null,
          duplicateCheck: null,
          matchedItem: null,
          duplicateDismissed: false,
        });
      }
    } catch (readErr) {
      setError(readErr instanceof Error ? readErr.message : 'Could not read image');
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleStudioCleanDraft() {
    if (!draft || cleaningDraft) return;
    setCleanError(null);
    setCleaningDraft(true);
    try {
      const hint = [draft.brand, draft.name, draft.color].filter(Boolean).join(' ');
      const res = await api.studioClean({
        imageDataUrl: draft.imageDataUrl,
        existingOriginalImageUrl: draft.originalImageUrl || undefined,
        garmentHint: hint || undefined,
      });
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              studioImageUrl: res.studioImageUrl,
              originalImageUrl: res.originalImageUrl,
              previewMode: 'after',
            }
          : null
      );
      showToast('Studio flat-lay ready — toggle Before / After to compare');
    } catch (err) {
      setCleanError(
        err instanceof Error
          ? err.message
          : 'Studio-Clean failed. Your original photo and metadata are preserved.'
      );
    } finally {
      setCleaningDraft(false);
    }
  }

  async function handleStudioCleanExistingItem(item: WardrobeItem) {
    if (cleaningItemId) return;
    setCleaningItemId(item.id);
    try {
      const res = await api.studioClean({ itemId: item.id });
      if (res.item) {
        onItemUpdated(res.item);
        setCardBeforeMap((prev) => ({ ...prev, [item.id]: false }));
        showToast(`Studio-Cleaned "${res.item.name}"`);
      }
    } catch (err) {
      showToast(
        err instanceof Error
          ? `${err.message} (original photo kept)`
          : 'Studio-Clean failed — original photo kept'
      );
    } finally {
      setCleaningItemId(null);
    }
  }

  async function handleConfirmSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const useStudioImage = Boolean(
        draft.studioImageUrl && draft.previewMode === 'after'
      );
      const { item } = await api.createItem({
        ...(useStudioImage
          ? {
              imageUrl: draft.studioImageUrl!,
              originalImageUrl: draft.originalImageUrl || undefined,
            }
          : {
              imageDataUrl: draft.imageDataUrl,
            }),
        imageHash: draft.imageHash || undefined,
        name: draft.name || 'Untitled Garment',
        category: draft.category,
        brand: draft.brand || 'Unbranded',
        color: draft.color || 'Neutral',
        fabric: draft.fabric || 'Cotton Blend',
        size: draft.size || 'M',
        price: Number(draft.price) || 0,
        purchaseDate: draft.purchaseDate,
        notes: draft.notes,
        wears: 0,
      });
      onItemAdded(item);
      setDraft(null);
      setCleanError(null);
      showToast(`Cataloged "${item.name}" (${item.brand} · Size ${item.size})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save garment');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickWear(item: WardrobeItem) {
    try {
      const { item: updated } = await api.incrementItemWear(item.id, 1);
      onItemUpdated(updated);
      showToast(`Logged +1 wear on ${updated.name} (${updated.wears} wears)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to increment wear');
    }
  }

  const filteredItems = items.filter((item) => {
    if (activeFilter !== 'All' && item.category !== activeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.brand.toLowerCase().includes(q) ||
      item.color.toLowerCase().includes(q) ||
      item.fabric.toLowerCase().includes(q)
    );
  });

  const draftPreviewSrc = draft
    ? draft.studioImageUrl && draft.previewMode === 'after'
      ? draft.studioImageUrl
      : draft.imageDataUrl
    : '';

  const duplicateWarningActive = Boolean(
    draft?.duplicateCheck?.isDuplicate && !draft.duplicateDismissed
  );

  return (
    <div className="space-y-8">
      <section className="border-b border-[#E5E0D8] pb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#6B655D]">
          Gemini Vision Intake &amp; Nano Banana Studio-Clean
        </p>
        <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight text-[#1A1918] sm:text-4xl">
          Snap &amp; Auto-Catalog
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#6B655D]">
          Upload or photograph a garment or retail price tag. Gemini Flash reads category, brand, color, fabric, size, and price—and Nano Banana can strip hands or room clutter into a crisp studio flat-lay.
        </p>
      </section>

      {toast ? (
        <div className="rounded-xl border border-[#3D6B4F]/30 bg-[#EFF5F1] px-4 py-2.5 text-xs font-medium text-[#274C36]">
          {toast}
        </div>
      ) : null}

      {/* Upload / Dropzone or Confirmation Card */}
      {!draft ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          className="rounded-2xl border border-dashed border-[#C9C1B6] bg-white p-6 text-center transition-colors hover:border-[#1A1918] sm:p-10"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />

          <div className="mx-auto flex max-w-md flex-col items-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E5E0D8] bg-[#FAF8F5] text-[#1A1918]">
              {scanning ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Sparkles className="h-6 w-6" />
              )}
            </div>

            <h2 className="mt-4 font-editorial text-2xl font-medium text-[#1A1918]">
              {scanning ? 'Extracting Garment Details...' : 'Drop a Garment or Price Tag Photo'}
            </h2>
            <p className="mt-1 text-xs text-[#6B655D]">
              {scanning
                ? 'Gemini Flash Vision is identifying brand, fabric, color, size, and price.'
                : 'Works with flat-lays, hangers, handheld shots, or close-up store tags.'}
            </p>

            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-full bg-[#1A1918] px-5 py-2.5 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E] disabled:opacity-50"
              >
                <Camera className="h-4 w-4" />
                <span>Snap / Upload Photo</span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-4 py-2.5 text-xs font-medium text-[#1A1918] hover:border-[#1A1918]">
                <Upload className="h-4 w-4" />
                <span>Browse File</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFileSelected(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </div>
      ) : (
        /* Quick Confirmation Card */
        <form
          onSubmit={handleConfirmSave}
          className="rounded-2xl border border-[#1A1918] bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D8] pb-4">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#3D6B4F]">
                Quick Confirmation Card
              </p>
              <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
                Verify Price, Size &amp; Purchase Date
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError(null);
                setCleanError(null);
              }}
              className="text-xs font-medium text-[#6B655D] underline underline-offset-4 hover:text-[#1A1918]"
            >
              Cancel &amp; Re-snap
            </button>
          </div>

          {error ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#D4A753]/60 bg-[#FDF8EC] p-3 text-xs text-[#7A5617]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          ) : null}

          {duplicateWarningActive && draft.duplicateCheck ? (
            <div className="mt-4 rounded-xl border border-amber-400/70 bg-amber-50 p-4 text-amber-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-900">
                    Possible Duplicate Detected
                  </span>
                </div>
                <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-800">
                  {draft.duplicateCheck.confidence === 'exact'
                    ? 'Exact Match'
                    : draft.duplicateCheck.confidence === 'high'
                    ? 'High Confidence'
                    : 'Possible Match'}
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {draft.matchedItem ? (
                  <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-white p-2.5">
                    <img
                      src={draft.matchedItem.imageUrl}
                      alt={draft.matchedItem.name}
                      className="h-12 w-12 shrink-0 rounded border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B655D]">
                        {draft.matchedItem.brand} · Size {draft.matchedItem.size}
                      </p>
                      <p className="truncate text-xs font-medium text-[#1A1918]">
                        {draft.matchedItem.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-amber-900">
                        {draft.duplicateCheck.reason}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-amber-900">{draft.duplicateCheck.reason}</p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(null);
                      setError(null);
                      setCleanError(null);
                      showToast('Discarded duplicate item');
                    }}
                    className="rounded-full bg-amber-900 px-4 py-2 text-xs font-medium text-white hover:bg-amber-950"
                  >
                    Discard Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) =>
                        prev ? { ...prev, duplicateDismissed: true } : null
                      )
                    }
                    className="rounded-full border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-amber-950 hover:border-amber-700"
                  >
                    Add Anyway (Keep Both)
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
            {/* Left column: Photo preview + Studio-Clean button + Before/After toggle */}
            <div className="space-y-3 md:col-span-4">
              <div className="relative aspect-square overflow-hidden rounded-xl border border-[#E5E0D8] bg-[#F4F4F2]">
                <img
                  src={draftPreviewSrc}
                  alt="Scanned garment preview"
                  className="h-full w-full object-cover"
                />

                {cleaningDraft ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#FAF8F5]/88 p-4 text-center backdrop-blur-[2px]">
                    <Loader2 className="h-6 w-6 animate-spin text-[#1A1918]" />
                    <p className="text-xs font-medium text-[#1A1918]">
                      Removing background &amp; creating studio flat-lay...
                    </p>
                  </div>
                ) : null}

                {draft.studioImageUrl && !cleaningDraft ? (
                  <span className="absolute top-2.5 left-2.5 rounded-full border border-[#E5E0D8] bg-white/95 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#1A1918]">
                    {draft.previewMode === 'after' ? 'After · Studio' : 'Before · Raw'}
                  </span>
                ) : null}
              </div>

              {/* Suggestion badge when Vision detects clutter */}
              {draft.needsStudioClean && !draft.studioImageUrl && !cleaningDraft ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-[#D4A753]/40 bg-[#FDF8EC] px-3 py-2 text-[11px] font-medium text-[#7A5617]">
                  <Wand2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Background clutter detected — Studio-Clean suggested</span>
                </div>
              ) : null}

              {/* Before / After toggle once cleaned */}
              {draft.studioImageUrl ? (
                <div className="grid grid-cols-2 rounded-full border border-[#E5E0D8] bg-[#FAF8F5] p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, previewMode: 'before' })}
                    className={`rounded-full py-1.5 transition-colors ${
                      draft.previewMode === 'before'
                        ? 'bg-[#1A1918] text-[#FAF8F5]'
                        : 'text-[#6B655D] hover:text-[#1A1918]'
                    }`}
                  >
                    Before (Raw)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, previewMode: 'after' })}
                    className={`rounded-full py-1.5 transition-colors ${
                      draft.previewMode === 'after'
                        ? 'bg-[#1A1918] text-[#FAF8F5]'
                        : 'text-[#6B655D] hover:text-[#1A1918]'
                    }`}
                  >
                    After (Studio)
                  </button>
                </div>
              ) : null}

              <button
                type="button"
                disabled={cleaningDraft || saving}
                onClick={handleStudioCleanDraft}
                className={`flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                  draft.needsStudioClean && !draft.studioImageUrl
                    ? 'bg-[#1A1918] text-[#FAF8F5] hover:bg-[#33312E]'
                    : 'border border-[#1A1918] bg-white text-[#1A1918] hover:bg-[#1A1918] hover:text-[#FAF8F5]'
                }`}
              >
                {cleaningDraft ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Studio-Cleaning...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {draft.studioImageUrl ? 'Re-run Studio-Clean' : 'Studio-Clean Photo'}
                    </span>
                  </>
                )}
              </button>

              {cleanError ? (
                <div className="flex items-start gap-2 rounded-xl border border-[#D4A753]/60 bg-[#FDF8EC] p-3 text-[11px] text-[#7A5617]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <p>{cleanError}</p>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-8">
              {/* Highlighted editable triad: Price, Size, Purchase Date */}
              <label className="block rounded-xl border border-[#1A1918]/20 bg-[#FAF8F5] p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1A1918]">
                  Price (USD) *
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={draft.price}
                  onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                  className="font-tabular mt-1 w-full rounded border border-[#E5E0D8] bg-white px-2.5 py-1.5 text-sm font-medium text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <label className="block rounded-xl border border-[#1A1918]/20 bg-[#FAF8F5] p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1A1918]">
                  Size *
                </span>
                <input
                  type="text"
                  required
                  value={draft.size}
                  onChange={(e) => setDraft({ ...draft, size: e.target.value })}
                  className="font-tabular mt-1 w-full rounded border border-[#E5E0D8] bg-white px-2.5 py-1.5 text-sm font-medium text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <label className="block rounded-xl border border-[#1A1918]/20 bg-[#FAF8F5] p-3 sm:col-span-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1A1918]">
                  Purchase Date *
                </span>
                <input
                  type="date"
                  required
                  value={draft.purchaseDate}
                  onChange={(e) => setDraft({ ...draft, purchaseDate: e.target.value })}
                  className="font-tabular mt-1 w-full rounded border border-[#E5E0D8] bg-white px-2.5 py-1.5 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                  Item Name
                </span>
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g., Relaxed Linen Overshirt"
                  className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                  Category
                </span>
                <select
                  value={draft.category}
                  onChange={(e) =>
                    setDraft({ ...draft, category: e.target.value as Category })
                  }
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
                  value={draft.brand}
                  onChange={(e) => setDraft({ ...draft, brand: e.target.value })}
                  placeholder="e.g., Uniqlo"
                  className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                  Primary Color
                </span>
                <input
                  type="text"
                  value={draft.color}
                  onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#6B655D]">
                  Estimated Fabric
                </span>
                <input
                  type="text"
                  value={draft.fabric}
                  onChange={(e) => setDraft({ ...draft, fabric: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-2 text-sm text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
                />
              </label>

              <div className="flex justify-end pt-2 sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving || cleaningDraft}
                  className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-medium disabled:opacity-50 ${
                    duplicateWarningActive
                      ? 'bg-amber-800 text-white hover:bg-amber-900'
                      : 'bg-[#1A1918] text-[#FAF8F5] hover:bg-[#33312E]'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  <span>
                    {saving
                      ? 'Saving to Wardrobe...'
                      : duplicateWarningActive
                      ? 'Save Anyway as Duplicate'
                      : 'Save to Wardrobe'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Wardrobe Catalog Grid */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {(['All', ...CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveFilter(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeFilter === cat
                    ? 'bg-[#1A1918] text-[#FAF8F5]'
                    : 'border border-[#E5E0D8] bg-white text-[#6B655D] hover:text-[#1A1918]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9288]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand, fabric, color..."
              className="w-full rounded-full border border-[#E5E0D8] bg-white py-1.5 pr-4 pl-8 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => {
            const isCleaningThis = cleaningItemId === item.id;
            const showingBefore = Boolean(cardBeforeMap[item.id] && item.originalImageUrl);
            const displaySrc = showingBefore ? item.originalImageUrl! : item.imageUrl;

            return (
              <article
                key={item.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5E0D8] bg-white transition-colors hover:border-[#1A1918]"
              >
                <div className="relative aspect-square overflow-hidden border-b border-[#E5E0D8] bg-[#F5F2EC]">
                  <img
                    src={displaySrc}
                    alt={item.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />

                  {isCleaningThis ? (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#FAF8F5]/88 p-4 text-center backdrop-blur-[2px]">
                      <Loader2 className="h-6 w-6 animate-spin text-[#1A1918]" />
                      <p className="text-xs font-medium text-[#1A1918]">
                        Removing background &amp; creating studio flat-lay...
                      </p>
                    </div>
                  ) : null}

                  <span className="absolute top-3 left-3 rounded-full border border-[#E5E0D8] bg-white/95 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#1A1918]">
                    {item.category}
                  </span>

                  <button
                    type="button"
                    onClick={() => setEditingItem(item)}
                    aria-label={`Edit ${item.name}`}
                    className="absolute top-3 right-3 rounded-full border border-[#E5E0D8] bg-white/95 p-1.5 text-[#6B655D] hover:text-[#1A1918]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>

                  <div className="absolute right-3 bottom-3 left-3 flex items-center justify-between gap-2">
                    {item.originalImageUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setCardBeforeMap((prev) => ({
                            ...prev,
                            [item.id]: !prev[item.id],
                          }))
                        }
                        className="rounded-full border border-[#E5E0D8] bg-white/95 px-2.5 py-1 text-[10px] font-medium text-[#1A1918] shadow-sm hover:border-[#1A1918]"
                      >
                        {showingBefore ? 'Viewing: Before' : 'Before / After'}
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      disabled={Boolean(cleaningItemId)}
                      onClick={() => handleStudioCleanExistingItem(item)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#1A1918]/20 bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-[#1A1918] shadow-sm backdrop-blur-sm transition-colors hover:border-[#1A1918] hover:bg-[#1A1918] hover:text-[#FAF8F5] disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Studio Clean</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B655D]">
                        {item.brand}
                      </span>
                      <span className="font-tabular rounded border border-[#E5E0D8] bg-[#FAF8F5] px-1.5 py-0.5 text-[10px] font-medium text-[#1A1918]">
                        Size {item.size}
                      </span>
                    </div>

                    <h3 className="mt-1 font-editorial text-xl font-medium text-[#1A1918]">
                      {item.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6B655D]">
                      {item.color} · {item.fabric}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#E5E0D8] pt-3">
                    <div>
                      <p className="font-tabular text-sm font-medium text-[#1A1918]">
                        {formatCurrency(item.price)} ·{' '}
                        <span className="text-xs font-normal text-[#6B655D]">
                          {formatCpw(item.price, item.wears)}
                        </span>
                      </p>
                      <p className="font-tabular text-[10px] text-[#9A9288]">
                        {item.wears} wears · Bought {formatDate(item.purchaseDate)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleQuickWear(item)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-medium text-[#1A1918] hover:border-[#1A1918] hover:bg-[#1A1918] hover:text-white"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Wear</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {editingItem ? (
        <ItemDetailModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSaved={(updated) => {
            onItemUpdated(updated);
            showToast(`Updated "${updated.name}"`);
          }}
          onDeleted={(id) => {
            onItemDeleted(id);
            showToast('Removed piece from archive');
          }}
        />
      ) : null}
    </div>
  );
}
