import { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Sparkles,
  Check,
  Trash2,
  Plus,
  AlertCircle,
  TrendingDown,
  AlertTriangle,
  ArrowUpRight,
  Edit2,
  ChevronDown,
  ChevronUp,
  X,
  Search,
} from 'lucide-react';
import { Category, OotdLog, OotdMatchDetail, WardrobeItem } from '../types';
import {
  compressImageFile,
  computeCpw,
  formatCpw,
  formatCurrency,
  formatDate,
} from '../lib/format';
import { api } from '../lib/api';

interface AnalyticsOotdViewProps {
  items: WardrobeItem[];
  ootdLogs: OotdLog[];
  onItemsUpdated: (items: WardrobeItem[]) => void;
  onOotdCreated: (entry: OotdLog, items: WardrobeItem[]) => void;
  onOotdUpdated: (entry: OotdLog, items: WardrobeItem[]) => void;
  onOotdDeleted: (id: string, items: WardrobeItem[]) => void;
  onStyleItemInStudio: (itemId: string) => void;
}

interface PendingOotdDraft {
  imageDataUrl: string;
  outfitSummary: string;
  caption: string;
  detectedDetails: OotdMatchDetail[];
  manualIds: string[];
  selectedIds: string[];
}

const PICKER_CATEGORIES: ('All' | Category)[] = [
  'All',
  'Tops',
  'Bottoms',
  'Footwear',
  'Headwear',
  'Accessories',
];

type LedgerSort = 'best_value' | 'highest_cpw' | 'most_worn' | 'price_desc';

export function AnalyticsOotdView({
  items,
  ootdLogs,
  onItemsUpdated,
  onOotdCreated,
  onOotdUpdated,
  onOotdDeleted,
  onStyleItemInStudio,
}: AnalyticsOotdViewProps) {
  const selfieInputRef = useRef<HTMLInputElement | null>(null);
  const [caption, setCaption] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<PendingOotdDraft | null>(null);
  const [showAdjustMatches, setShowAdjustMatches] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<'All' | Category>('All');
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editingIds, setEditingIds] = useState<string[]>([]);
  const [editingCaption, setEditingCaption] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [sortBy, setSortBy] = useState<LedgerSort>('best_value');
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 4000);
  }

  async function handleSelfieSelected(file: File | undefined) {
    if (!file) return;
    setError(null);
    setAnalyzing(true);
    try {
      const { dataUrl } = await compressImageFile(file);
      const res = await api.analyzeMirrorSelfie({ imageDataUrl: dataUrl });
      const selectedIds = res.matchedItems.map((m) => m.itemId);
      setPendingDraft({
        imageDataUrl: dataUrl,
        outfitSummary: res.outfitSummary,
        caption: caption.trim(),
        detectedDetails: res.matchedItems,
        manualIds: [],
        selectedIds,
      });
      setPickerSearch('');
      setPickerCategory('All');
      setShowAdjustMatches(res.matchedItems.length === 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze mirror selfie');
    } finally {
      setAnalyzing(false);
      if (selfieInputRef.current) selfieInputRef.current.value = '';
    }
  }

  function toggleDraftItem(itemId: string) {
    setPendingDraft((prev) => {
      if (!prev) return null;
      const exists = prev.selectedIds.includes(itemId);
      return {
        ...prev,
        selectedIds: exists
          ? prev.selectedIds.filter((id) => id !== itemId)
          : [...prev.selectedIds, itemId],
      };
    });
  }

  function addManualDraftItem(itemId: string) {
    setPendingDraft((prev) => {
      if (!prev) return null;
      const manualIds = prev.manualIds.includes(itemId)
        ? prev.manualIds
        : [...prev.manualIds, itemId];
      const selectedIds = prev.selectedIds.includes(itemId)
        ? prev.selectedIds
        : [...prev.selectedIds, itemId];
      return {
        ...prev,
        manualIds,
        selectedIds,
      };
    });
  }

  function handleDiscardDraft() {
    setPendingDraft(null);
    setShowAdjustMatches(false);
    setPickerSearch('');
    setPickerCategory('All');
    setError(null);
  }

  async function handleConfirmOotd() {
    if (!pendingDraft || confirming || pendingDraft.selectedIds.length === 0) return;
    setConfirming(true);
    setError(null);
    try {
      const count = pendingDraft.selectedIds.length;
      const res = await api.confirmOotd({
        imageDataUrl: pendingDraft.imageDataUrl,
        caption: pendingDraft.caption.trim(),
        outfitSummary: pendingDraft.outfitSummary,
        matchedItemIds: pendingDraft.selectedIds,
        matchDetails: pendingDraft.detectedDetails,
      });
      onOotdCreated(res.entry, res.items);
      setPendingDraft(null);
      setCaption('');
      setShowAdjustMatches(false);
      setPickerSearch('');
      setPickerCategory('All');
      showToast(
        `Logged to OOTD Archive & updated ${count} ${count === 1 ? 'piece' : 'pieces'}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log OOTD');
    } finally {
      setConfirming(false);
    }
  }

  function startEditingLog(log: OotdLog) {
    setEditingLogId(log.id);
    setEditingIds([...log.matchedItemIds]);
    setEditingCaption(log.caption || '');
  }

  function toggleEditingItem(itemId: string) {
    setEditingIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  }

  async function saveEditedMatches(logId: string) {
    setSavingEdit(true);
    try {
      const { entry, items: updatedItems } = await api.updateOotdMatches(
        logId,
        editingIds,
        editingCaption
      );
      onOotdUpdated(entry, updatedItems);
      setEditingLogId(null);
      showToast('Updated OOTD entry & recalculated CPW');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update OOTD tags');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteLog(id: string) {
    try {
      const { items: updatedItems } = await api.deleteOotd(id);
      onOotdDeleted(id, updatedItems);
      showToast('Removed OOTD log and adjusted wear counts');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete OOTD log');
    }
  }

  async function handleQuickWear(item: WardrobeItem) {
    try {
      const { item: updated } = await api.incrementItemWear(item.id, 1);
      onItemsUpdated(items.map((it) => (it.id === updated.id ? updated : it)));
      showToast(`+1 wear logged on ${updated.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log wear');
    }
  }

  // Portfolio metrics & CPW rankings
  const metrics = useMemo(() => {
    const totalValue = items.reduce((s, it) => s + it.price, 0);
    const totalWears = items.reduce((s, it) => s + it.wears, 0);
    const wornItems = items.filter((it) => it.wears > 0);
    const avgCpw = totalWears > 0 ? totalValue / totalWears : null;

    const bestValue = [...wornItems]
      .sort((a, b) => {
        const cpwA = computeCpw(a.price, a.wears) ?? Infinity;
        const cpwB = computeCpw(b.price, b.wears) ?? Infinity;
        return cpwA - cpwB;
      })
      .slice(0, 3);

    const underused = [...items]
      .sort((a, b) => {
        const cpwA = computeCpw(a.price, a.wears) ?? a.price * 10;
        const cpwB = computeCpw(b.price, b.wears) ?? b.price * 10;
        return cpwB - cpwA;
      })
      .filter((it) => it.wears <= 3 || (computeCpw(it.price, it.wears) ?? 999) >= 25)
      .slice(0, 3);

    return {
      totalValue,
      totalWears,
      avgCpw,
      underusedCount: items.filter((it) => it.wears <= 2).length,
      bestValue,
      underused,
    };
  }, [items]);

  const sortedLedger = useMemo(() => {
    const copy = [...items];
    copy.sort((a, b) => {
      const cpwA = computeCpw(a.price, a.wears);
      const cpwB = computeCpw(b.price, b.wears);
      if (sortBy === 'best_value') {
        return (cpwA ?? Infinity) - (cpwB ?? Infinity);
      }
      if (sortBy === 'highest_cpw') {
        return (cpwB ?? b.price * 100) - (cpwA ?? a.price * 100);
      }
      if (sortBy === 'most_worn') {
        return b.wears - a.wears;
      }
      return b.price - a.price;
    });
    return copy;
  }, [items, sortBy]);

  const itemMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  const detectedIdSet = useMemo(
    () => new Set((pendingDraft?.detectedDetails || []).map((d) => d.itemId)),
    [pendingDraft]
  );

  const manualIdSet = useMemo(
    () => new Set(pendingDraft?.manualIds || []),
    [pendingDraft]
  );

  const remainingItems = useMemo(
    () => items.filter((it) => !detectedIdSet.has(it.id) && !manualIdSet.has(it.id)),
    [items, detectedIdSet, manualIdSet]
  );

  const filteredRemainingItems = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return remainingItems.filter((it) => {
      if (pickerCategory !== 'All' && it.category !== pickerCategory) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.brand.toLowerCase().includes(q) ||
        it.color.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
      );
    });
  }, [remainingItems, pickerCategory, pickerSearch]);

  return (
    <div className="space-y-8">
      <section className="border-b border-[#E5E0D8] pb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#6B655D]">
          Gemini Vision Mirror Check &amp; Cost-Per-Wear
        </p>
        <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight text-[#1A1918] sm:text-4xl">
          Daily OOTD Auto-Log &amp; CPW Ledger
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[#6B655D]">
          Upload your daily mirror selfie to review Gemini’s detected pieces, adjust matches if needed, and confirm to update your OOTD Archive and Cost-Per-Wear analytics.
        </p>
      </section>

      {toast ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#3D6B4F]/30 bg-[#EFF5F1] px-4 py-2.5 text-xs font-medium text-[#274C36]">
          <Check className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      ) : null}

      {/* 1. Daily Mirror Selfie Upload + Inline Review & Confirm */}
      <section className="rounded-2xl border border-[#E5E0D8] bg-white p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-lg">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F3EFE9] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#1A1918]">
              <Sparkles className="h-3 w-3 text-[#3D6B4F]" />
              <span>Auto-Detect Worn Pieces</span>
            </div>
            <h2 className="mt-2 font-editorial text-2xl font-medium text-[#1A1918]">
              Log Today’s Mirror Selfie
            </h2>
            <p className="mt-1 text-xs text-[#6B655D]">
              Compares your selfie against all {items.length} cataloged pieces in your wardrobe before saving.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            {!pendingDraft ? (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Occasion / note (optional)"
                className="rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-4 py-2 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none sm:w-52"
              />
            ) : null}
            <input
              ref={selfieInputRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={(e) => handleSelfieSelected(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={analyzing || confirming}
              onClick={() => selfieInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1A1918] px-5 py-2.5 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E] disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing Mirror Selfie...</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  <span>
                    {pendingDraft ? 'Upload Different Selfie' : 'Upload Mirror Selfie'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {error ? (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#D4A753]/60 bg-[#FDF8EC] p-3.5 text-xs text-[#7A5617]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        ) : null}

        {/* Inline Review & Confirm Panel */}
        {pendingDraft ? (
          <div className="mt-5 rounded-xl border border-[#1A1918]/25 bg-[#FAF8F5] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D8] pb-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#3D6B4F]">
                  Review &amp; Confirm Before Logging
                </p>
                <p className="text-xs text-[#6B655D]">
                  Verify detected pieces below — wear counts update only after you confirm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdjustMatches((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] bg-white px-3 py-1 text-xs font-medium text-[#1A1918] hover:border-[#1A1918]"
              >
                <Edit2 className="h-3 w-3" />
                <span>Adjust Matches</span>
                {showAdjustMatches ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-5 sm:flex-row">
              <div className="w-full shrink-0 sm:w-40">
                <div className="aspect-[3/4] overflow-hidden rounded-xl border border-[#E5E0D8] bg-white">
                  <img
                    src={pendingDraft.imageDataUrl}
                    alt="Mirror selfie preview"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>

              <div className="flex-1 space-y-4">
                <div className="space-y-2.5">
                  <p className="text-sm leading-relaxed text-[#1A1918]">
                    {pendingDraft.outfitSummary}
                  </p>
                  <label className="block">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#6B655D]">
                      Occasion / Note
                    </span>
                    <input
                      type="text"
                      value={pendingDraft.caption}
                      onChange={(e) =>
                        setPendingDraft((prev) =>
                          prev ? { ...prev, caption: e.target.value } : null
                        )
                      }
                      placeholder="e.g., Studio critique & coffee"
                      className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-white px-3 py-1.5 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
                    />
                  </label>
                </div>

                {/* Gemini-detected + manually added pieces */}
                <div>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6B655D]">
                    Detected Wardrobe Pieces ({pendingDraft.detectedDetails.length + pendingDraft.manualIds.length})
                  </p>

                  {pendingDraft.detectedDetails.length === 0 &&
                  pendingDraft.manualIds.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#E5E0D8] bg-white px-3 py-3 text-xs text-[#6B655D]">
                      Gemini did not find a high-confidence match automatically. Pick any pieces you wore from the catalog picker below.
                    </div>
                  ) : null}

                  <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                    {pendingDraft.detectedDetails.map((detail) => {
                      const piece = itemMap.get(detail.itemId);
                      if (!piece) return null;
                      const checked = pendingDraft.selectedIds.includes(piece.id);
                      const projectedCpw = formatCpw(
                        piece.price,
                        checked ? piece.wears + 1 : piece.wears
                      );

                      return (
                        <label
                          key={piece.id}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 transition-colors ${
                            checked
                              ? 'border-[#1A1918] bg-white'
                              : 'border-[#E5E0D8] bg-white/60 opacity-70'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDraftItem(piece.id)}
                            className="h-4 w-4 accent-[#1A1918]"
                          />
                          <img
                            src={piece.imageUrl}
                            alt={piece.name}
                            className="h-10 w-10 shrink-0 rounded border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-[#1A1918]">
                              {piece.brand} · {piece.name}
                            </p>
                            <p className="truncate text-[10px] text-[#6B655D]">
                              {detail.reason}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <span
                              className={`font-tabular inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                checked
                                  ? 'bg-[#EFF5F1] text-[#274C36]'
                                  : 'bg-[#F3EFE9] text-[#6B655D]'
                              }`}
                            >
                              {checked ? `→ ${projectedCpw}` : projectedCpw}
                            </span>
                          </div>
                        </label>
                      );
                    })}

                    {pendingDraft.manualIds.map((manualId) => {
                      const piece = itemMap.get(manualId);
                      if (!piece) return null;
                      const checked = pendingDraft.selectedIds.includes(piece.id);
                      const projectedCpw = formatCpw(
                        piece.price,
                        checked ? piece.wears + 1 : piece.wears
                      );

                      return (
                        <label
                          key={piece.id}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 transition-colors ${
                            checked
                              ? 'border-[#1A1918] bg-white'
                              : 'border-[#E5E0D8] bg-white/60 opacity-70'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDraftItem(piece.id)}
                            className="h-4 w-4 accent-[#1A1918]"
                          />
                          <img
                            src={piece.imageUrl}
                            alt={piece.name}
                            className="h-10 w-10 shrink-0 rounded border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-[#1A1918]">
                              {piece.brand} · {piece.name}
                            </p>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span className="rounded bg-[#F3EFE9] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#6B655D]">
                                Added manually
                              </span>
                              <span className="truncate text-[10px] text-[#6B655D]">
                                {piece.category}
                              </span>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <span
                              className={`font-tabular inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                checked
                                  ? 'bg-[#EFF5F1] text-[#274C36]'
                                  : 'bg-[#F3EFE9] text-[#6B655D]'
                              }`}
                            >
                              {checked ? `→ ${projectedCpw}` : projectedCpw}
                            </span>
                          </div>
                        </label>
                      );
                    })}

                    {/* Dashed "Add Piece from Catalog" card at end of grid */}
                    {remainingItems.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setShowAdjustMatches((v) => !v)}
                        className="flex min-h-[60px] items-center justify-center gap-2 rounded-lg border border-dashed border-[#C9C1B6] bg-white/70 p-2.5 text-xs font-medium text-[#6B655D] transition-colors hover:border-[#1A1918] hover:bg-white hover:text-[#1A1918]"
                      >
                        <Plus className="h-4 w-4" />
                        <span>
                          {showAdjustMatches
                            ? 'Close Catalog Picker'
                            : 'Add Piece from Catalog'}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Inline Searchable & Category-Filterable Catalog Picker */}
                {showAdjustMatches ? (
                  <div className="space-y-3 rounded-xl border border-[#E5E0D8] bg-white p-3.5">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#1A1918]">
                        Catalog Picker ({remainingItems.length} remaining)
                      </p>
                      <div className="relative w-full sm:w-64">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9288]" />
                        <input
                          type="text"
                          value={pickerSearch}
                          onChange={(e) => setPickerSearch(e.target.value)}
                          placeholder="Search name, brand, color, category..."
                          className="w-full rounded-full border border-[#E5E0D8] bg-[#FAF8F5] py-1.5 pr-3 pl-8 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                      {PICKER_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPickerCategory(cat)}
                          className={`rounded-full px-3 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                            pickerCategory === cat
                              ? 'bg-[#1A1918] text-[#FAF8F5]'
                              : 'border border-[#E5E0D8] bg-[#FAF8F5] text-[#6B655D] hover:text-[#1A1918]'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    {filteredRemainingItems.length === 0 ? (
                      <p className="py-3 text-center text-xs text-[#6B655D]">
                        {remainingItems.length === 0
                          ? 'All wardrobe pieces are already in your review list.'
                          : 'No catalog pieces match your search or category filter.'}
                      </p>
                    ) : (
                      <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
                        {filteredRemainingItems.map((piece) => (
                          <button
                            key={piece.id}
                            type="button"
                            onClick={() => addManualDraftItem(piece.id)}
                            className="flex items-center gap-2.5 rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] p-2 text-left transition-colors hover:border-[#1A1918] hover:bg-white"
                          >
                            <img
                              src={piece.imageUrl}
                              alt={piece.name}
                              className="h-10 w-10 shrink-0 rounded border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-[#1A1918]">
                                {piece.brand} · {piece.name}
                              </p>
                              <p className="truncate text-[10px] text-[#6B655D]">
                                {piece.category} · {piece.color}
                              </p>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#1A1918]/20 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#1A1918]">
                              <Plus className="h-3 w-3" />
                              <span>Add</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Confirm & Discard Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E5E0D8] pt-3">
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={handleDiscardDraft}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] bg-white px-4 py-2 text-xs font-medium text-[#6B655D] hover:border-[#1A1918] hover:text-[#1A1918] disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Discard</span>
                  </button>

                  <button
                    type="button"
                    disabled={confirming || pendingDraft.selectedIds.length === 0}
                    onClick={handleConfirmOotd}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1A1918] px-5 py-2 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E] disabled:opacity-40"
                  >
                    {confirming ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Logging OOTD...</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>
                          Confirm &amp; Log OOTD (+1 Wear to {pendingDraft.selectedIds.length}{' '}
                          {pendingDraft.selectedIds.length === 1 ? 'piece' : 'pieces'})
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. OOTD Mirror Archive (moved directly below Mirror Selfie Upload) */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <div>
            <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
              OOTD Mirror Archive
            </h2>
            <p className="text-xs text-[#6B655D]">
              Visual log of mirror selfies and confirmed worn pieces.
            </p>
          </div>
          <span className="font-tabular text-xs text-[#6B655D]">
            {ootdLogs.length} {ootdLogs.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {ootdLogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E5E0D8] bg-white p-8 text-center">
            <p className="font-editorial text-xl text-[#1A1918]">
              No mirror selfies logged yet
            </p>
            <p className="mt-1 text-xs text-[#6B655D]">
              Upload a mirror selfie above, review the detected pieces, and confirm to start your archive.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {ootdLogs.map((log) => {
              const isEditing = editingLogId === log.id;
              return (
                <article
                  key={log.id}
                  className="overflow-hidden rounded-2xl border border-[#E5E0D8] bg-white"
                >
                  <div className="flex flex-col sm:flex-row">
                    <div className="aspect-[3/4] w-full shrink-0 bg-[#F5F2EC] sm:w-44">
                      <img
                        src={log.imageUrl}
                        alt={log.caption || 'OOTD mirror selfie'}
                        className="h-full w-full object-cover"
                      />
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-tabular text-[10px] uppercase tracking-wider text-[#6B655D]">
                            {formatDate(log.loggedAt)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                isEditing ? setEditingLogId(null) : startEditingLog(log)
                              }
                              className="rounded-full border border-[#E5E0D8] px-2.5 py-0.5 text-[10px] font-medium text-[#1A1918] hover:border-[#1A1918]"
                            >
                              {isEditing ? 'Cancel' : 'Edit Matches'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLog(log.id)}
                              aria-label="Delete OOTD entry"
                              className="rounded p-1 text-[#9A9288] hover:text-[#9E3F35]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {log.caption ? (
                          <p className="mt-1 font-editorial text-lg font-medium text-[#1A1918]">
                            {log.caption}
                          </p>
                        ) : null}

                        <p className="mt-1 text-xs text-[#6B655D]">
                          {log.outfitSummary}
                        </p>

                        {isEditing ? (
                          <div className="mt-3 space-y-2.5 border-t border-[#E5E0D8] pt-3">
                            <label className="block">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1A1918]">
                                OCCASION / NAME
                              </span>
                              <input
                                type="text"
                                value={editingCaption}
                                onChange={(e) => setEditingCaption(e.target.value)}
                                placeholder="e.g., Weekend coffee & gallery"
                                className="mt-1 w-full rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
                              />
                            </label>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#1A1918]">
                              Select pieces worn in this photo:
                            </p>
                            <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                              {items.map((it) => {
                                const checked = editingIds.includes(it.id);
                                return (
                                  <label
                                    key={it.id}
                                    className="flex cursor-pointer items-center gap-2 rounded border border-[#E5E0D8] bg-[#FAF8F5] px-2 py-1 text-[11px]"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleEditingItem(it.id)}
                                      className="accent-[#1A1918]"
                                    />
                                    <span className="truncate font-medium text-[#1A1918]">
                                      {it.brand} — {it.name}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => saveEditedMatches(log.id)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#1A1918] px-3.5 py-1 text-[11px] font-medium text-[#FAF8F5]"
                            >
                              <Check className="h-3 w-3" />
                              <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
                            </button>
                          </div>
                        ) : (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {log.matchedItemIds.length === 0 ? (
                              <span className="text-[11px] italic text-[#9A9288]">
                                No pieces tagged yet
                              </span>
                            ) : (
                              log.matchedItemIds.map((id) => {
                                const piece = itemMap.get(id);
                                if (!piece) return null;
                                return (
                                  <span
                                    key={id}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-2 py-0.5 text-[11px] text-[#1A1918]"
                                  >
                                    <img
                                      src={piece.imageUrl}
                                      alt=""
                                      className="h-4 w-4 rounded-full object-cover"
                                    />
                                    <span>{piece.name}</span>
                                  </span>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B655D]">
            Wardrobe Value
          </p>
          <p className="font-tabular mt-1.5 text-2xl font-medium text-[#1A1918]">
            {formatCurrency(metrics.totalValue)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B655D]">
            Total Logged Wears
          </p>
          <p className="font-tabular mt-1.5 text-2xl font-medium text-[#1A1918]">
            {metrics.totalWears}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B655D]">
            Portfolio Avg CPW
          </p>
          <p className="font-tabular mt-1.5 text-2xl font-medium text-[#1A1918]">
            {metrics.avgCpw !== null ? `$${metrics.avgCpw.toFixed(2)}` : '—'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B655D]">
            Underused (≤2 Wears)
          </p>
          <p className="font-tabular mt-1.5 text-2xl font-medium text-[#8C5B1A]">
            {metrics.underusedCount}
          </p>
        </div>
      </section>

      {/* 4. Best Value & Underused Spotlights */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Best Value */}
        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-5">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <div className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-[#3D6B4F]" />
              <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
                Best Value Pieces
              </h2>
            </div>
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#3D6B4F]">
              Lowest CPW
            </span>
          </div>

          <div className="mt-3.5 space-y-3">
            {metrics.bestValue.map((item, idx) => {
              const cpw = computeCpw(item.price, item.wears);
              return (
                <div
                  key={item.id}
                  className="flex items-center gap-3.5 rounded-xl border border-[#E5E0D8]/80 bg-[#FAF8F5] p-3"
                >
                  <span className="font-tabular text-xs font-semibold text-[#6B655D]">
                    0{idx + 1}
                  </span>
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-14 w-14 shrink-0 rounded-lg border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B655D]">
                      {item.brand}
                    </p>
                    <p className="truncate text-sm font-medium text-[#1A1918]">
                      {item.name}
                    </p>
                    <p className="font-tabular text-[11px] text-[#6B655D]">
                      {formatCurrency(item.price)} ÷ {item.wears} wears
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-tabular inline-block rounded-full bg-[#EFF5F1] px-2.5 py-1 text-xs font-semibold text-[#274C36]">
                      {cpw !== null ? `$${cpw.toFixed(2)}/wear` : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Underused Pieces */}
        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-5">
          <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#C68A1E]" />
              <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
                Underused Pieces
              </h2>
            </div>
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#8C5B1A]">
              Needs Rotation
            </span>
          </div>

          <div className="mt-3.5 space-y-3">
            {metrics.underused.length === 0 ? (
              <p className="py-4 text-xs text-[#6B655D]">
                Every item in your wardrobe has strong rotation.
              </p>
            ) : (
              metrics.underused.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3.5 rounded-xl border border-[#E5E0D8]/80 bg-[#FAF8F5] p-3"
                >
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-14 w-14 shrink-0 rounded-lg border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B655D]">
                      {item.brand} · {item.category}
                    </p>
                    <p className="truncate text-sm font-medium text-[#1A1918]">
                      {item.name}
                    </p>
                    <p className="font-tabular text-[11px] text-[#8C5B1A]">
                      {formatCurrency(item.price)} · {item.wears} wears (
                      {formatCpw(item.price, item.wears)})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStyleItemInStudio(item.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#1A1918] bg-white px-3 py-1.5 text-[11px] font-medium text-[#1A1918] hover:bg-[#1A1918] hover:text-white"
                  >
                    <span>Style</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* 5. Full CPW Ledger */}
      <section className="rounded-2xl border border-[#E5E0D8] bg-white p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-[#E5E0D8] pb-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
              Full Cost-Per-Wear Ledger
            </h2>
            <p className="text-xs text-[#6B655D]">
              Sorted live as you confirm mirror selfies or log quick wears.
            </p>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as LedgerSort)}
            className="rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-3.5 py-1.5 text-xs font-medium text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
          >
            <option value="best_value">Sort: Lowest CPW (Best Value)</option>
            <option value="highest_cpw">Sort: Highest CPW (Underused)</option>
            <option value="most_worn">Sort: Most Worn</option>
            <option value="price_desc">Sort: Highest Price</option>
          </select>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E0D8] text-[10px] uppercase tracking-[0.14em] text-[#6B655D]">
                <th className="py-2.5 pr-3 font-medium">Piece</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Price</th>
                <th className="py-2.5 px-3 font-medium">Wears</th>
                <th className="py-2.5 px-3 font-medium">Cost / Wear</th>
                <th className="py-2.5 pl-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E0D8]/70">
              {sortedLedger.map((item) => {
                const cpw = computeCpw(item.price, item.wears);
                const isBest = cpw !== null && cpw <= 5;
                const isUnder = item.wears <= 2 || (cpw !== null && cpw >= 30);

                return (
                  <tr key={item.id} className="hover:bg-[#FAF8F5]">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-10 w-10 shrink-0 rounded-lg border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                        />
                        <div>
                          <p className="font-medium text-[#1A1918]">{item.name}</p>
                          <p className="text-[11px] text-[#6B655D]">
                            {item.brand} · Size {item.size}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[#6B655D]">{item.category}</td>
                    <td className="font-tabular py-3 px-3 text-[#1A1918]">
                      {formatCurrency(item.price)}
                    </td>
                    <td className="font-tabular py-3 px-3 text-[#1A1918]">
                      {item.wears}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`font-tabular inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          isBest
                            ? 'bg-[#EFF5F1] text-[#274C36]'
                            : isUnder
                            ? 'bg-[#FDF8EC] text-[#8C5B1A]'
                            : 'bg-[#F3EFE9] text-[#1A1918]'
                        }`}
                      >
                        {formatCpw(item.price, item.wears)}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleQuickWear(item)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#E5E0D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1A1918] hover:border-[#1A1918]"
                      >
                        <Plus className="h-3 w-3" />
                        <span>1 Wear</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
