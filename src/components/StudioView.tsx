import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Mic,
  Shuffle,
  Bookmark,
  CheckCircle2,
  Trash2,
  Plus,
  EyeOff,
  Eye,
  Sparkles,
} from 'lucide-react';
import {
  AppTab,
  Category,
  Outfit,
  StylistRecommendation,
  WardrobeItem,
} from '../types';
import { CATEGORIES, computeCpw, formatCpw, formatCurrency } from '../lib/format';
import { api } from '../lib/api';
import { VoiceStylistModal } from './VoiceStylistModal';

interface StudioViewProps {
  items: WardrobeItem[];
  outfits: Outfit[];
  focusedItemId: string | null;
  onClearFocusedItem: () => void;
  onItemsUpdated: (items: WardrobeItem[]) => void;
  onOutfitsUpdated: (outfits: Outfit[]) => void;
  onNavigateTab: (tab: AppTab) => void;
}

type CategorySelection = Record<Category, number>;
type CategoryEnabled = Record<Category, boolean>;

export function StudioView({
  items,
  outfits,
  focusedItemId,
  onClearFocusedItem,
  onItemsUpdated,
  onOutfitsUpdated,
  onNavigateTab,
}: StudioViewProps) {
  const [indices, setIndices] = useState<CategorySelection>({
    Headwear: 0,
    Tops: 0,
    Bottoms: 0,
    Footwear: 0,
    Accessories: 0,
  });

  const [enabled, setEnabled] = useState<CategoryEnabled>({
    Headwear: true,
    Tops: true,
    Bottoms: true,
    Footwear: true,
    Accessories: true,
  });

  const [stylistOpen, setStylistOpen] = useState(false);
  const [lastStylistRec, setLastStylistRec] = useState<StylistRecommendation | null>(null);
  const [outfitName, setOutfitName] = useState('');
  const [outfitOccasion, setOutfitOccasion] = useState('');
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [loggingWorn, setLoggingWorn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const touchStartX = useRef<number | null>(null);

  const itemsByCategory: Record<Category, WardrobeItem[]> = {
    Headwear: items.filter((i) => i.category === 'Headwear'),
    Tops: items.filter((i) => i.category === 'Tops'),
    Bottoms: items.filter((i) => i.category === 'Bottoms'),
    Footwear: items.filter((i) => i.category === 'Footwear'),
    Accessories: items.filter((i) => i.category === 'Accessories'),
  };

  // Clamp indices when item list changes
  useEffect(() => {
    setIndices((prev) => {
      const next = { ...prev };
      for (const cat of CATEGORIES) {
        const len = itemsByCategory[cat].length;
        if (len === 0) next[cat] = 0;
        else if (next[cat] >= len) next[cat] = len - 1;
      }
      return next;
    });
  }, [items]);

  // Handle "Style in Studio" jump from CPW dashboard
  useEffect(() => {
    if (!focusedItemId) return;
    const target = items.find((i) => i.id === focusedItemId);
    if (target) {
      const list = itemsByCategory[target.category];
      const idx = list.findIndex((i) => i.id === target.id);
      if (idx !== -1) {
        setIndices((prev) => ({ ...prev, [target.category]: idx }));
        setEnabled((prev) => ({ ...prev, [target.category]: true }));
        showToast(`Loaded "${target.name}" into ${target.category} carousel`);
      }
    }
    onClearFocusedItem();
  }, [focusedItemId]);

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }

  function stepCategory(category: Category, delta: number) {
    const list = itemsByCategory[category];
    if (list.length <= 1) return;
    setIndices((prev) => ({
      ...prev,
      [category]: (prev[category] + delta + list.length) % list.length,
    }));
  }

  function toggleCategory(category: Category) {
    setEnabled((prev) => ({ ...prev, [category]: !prev[category] }));
  }

  function shuffleLook() {
    const nextIndices = { ...indices };
    const nextEnabled = { ...enabled };
    for (const cat of CATEGORIES) {
      const list = itemsByCategory[cat];
      if (list.length > 0) {
        nextIndices[cat] = Math.floor(Math.random() * list.length);
        nextEnabled[cat] = true;
      }
    }
    setIndices(nextIndices);
    setEnabled(nextEnabled);
    setLastStylistRec(null);
  }

  function applyItemIdsToCarousels(itemIds: string[]) {
    const idSet = new Set(itemIds);
    const nextIndices = { ...indices };
    const nextEnabled = { ...enabled };

    for (const cat of CATEGORIES) {
      const list = itemsByCategory[cat];
      const foundIdx = list.findIndex((it) => idSet.has(it.id));
      if (foundIdx !== -1) {
        nextIndices[cat] = foundIdx;
        nextEnabled[cat] = true;
      } else {
        nextEnabled[cat] = false;
      }
    }

    setIndices(nextIndices);
    setEnabled(nextEnabled);
  }

  function handleApplyStylist(rec: StylistRecommendation) {
    applyItemIdsToCarousels(rec.selectedItemIds);
    setLastStylistRec(rec);
    setOutfitName(rec.outfitName);
    setOutfitOccasion(rec.location || rec.transcript);
    showToast(`Applied stylist look: ${rec.outfitName}`);
  }

  const activeItems: WardrobeItem[] = CATEGORIES.map((cat) => {
    if (!enabled[cat]) return null;
    const list = itemsByCategory[cat];
    if (list.length === 0) return null;
    return list[indices[cat]] || list[0];
  }).filter((it): it is WardrobeItem => Boolean(it));

  const totalValue = activeItems.reduce((sum, it) => sum + it.price, 0);
  const cpwValues = activeItems
    .map((it) => computeCpw(it.price, it.wears))
    .filter((v): v is number => v !== null);
  const avgOutfitCpw =
    cpwValues.length > 0
      ? cpwValues.reduce((a, b) => a + b, 0) / cpwValues.length
      : null;

  async function handleSaveOutfit(e: React.FormEvent) {
    e.preventDefault();
    if (activeItems.length === 0) return;
    const cleanName = outfitName.trim() || `Studio Look #${outfits.length + 1}`;
    setSavingOutfit(true);
    try {
      const { outfit } = await api.createOutfit({
        name: cleanName,
        occasion: outfitOccasion.trim(),
        itemIds: activeItems.map((it) => it.id),
      });
      onOutfitsUpdated([outfit, ...outfits]);
      setOutfitName('');
      setOutfitOccasion('');
      showToast(`Saved "${outfit.name}" to Lookbook`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save outfit');
    } finally {
      setSavingOutfit(false);
    }
  }

  async function handleLogCurrentWorn() {
    if (activeItems.length === 0) return;
    setLoggingWorn(true);
    try {
      const { items: updated } = await api.logItemsWorn(activeItems.map((i) => i.id));
      onItemsUpdated(updated);
      showToast(`Logged +1 wear across ${activeItems.length} pieces`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log wear');
    } finally {
      setLoggingWorn(false);
    }
  }

  async function handleLogSavedOutfitWorn(outfit: Outfit) {
    try {
      const { items: updated } = await api.logOutfitWorn(outfit.id);
      onItemsUpdated(updated);
      showToast(`Logged +1 wear for "${outfit.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log outfit');
    }
  }

  async function handleDeleteOutfit(id: string) {
    try {
      await api.deleteOutfit(id);
      onOutfitsUpdated(outfits.filter((o) => o.id !== id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete outfit');
    }
  }

  return (
    <div className="space-y-8">
      {/* Top editorial bar + Voice Stylist CTA */}
      <section className="flex flex-col justify-between gap-4 border-b border-[#E5E0D8] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#6B655D]">
            Interactive Mix & Match
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight text-[#1A1918] sm:text-4xl">
            Outfit Studio
          </h1>
          <p className="mt-1 max-w-xl text-sm text-[#6B655D]">
            Swipe or arrow through each garment row to compose your silhouette, or ask Gemini Voice Stylist for weather-grounded recommendations from your archive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={shuffleLook}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] bg-white px-4 py-2.5 text-xs font-medium text-[#1A1918] transition-colors hover:border-[#1A1918]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            onClick={() => setStylistOpen(true)}
            className="inline-flex items-center gap-2 rounded-full bg-[#1A1918] px-5 py-2.5 text-xs font-medium text-[#FAF8F5] shadow-sm transition-transform hover:scale-[1.02] hover:bg-[#2F2D2A]"
          >
            <Mic className="h-3.5 w-3.5" />
            <span>Ask Stylist</span>
          </button>
        </div>
      </section>

      {toast ? (
        <div className="rounded-xl border border-[#3D6B4F]/30 bg-[#EFF5F1] px-4 py-2.5 text-xs font-medium text-[#274C36]">
          {toast}
        </div>
      ) : null}

      {lastStylistRec ? (
        <div className="rounded-xl border border-[#E5E0D8] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#3D6B4F]" />
              <span className="text-xs font-semibold uppercase tracking-[0.15em] text-[#1A1918]">
                Stylist Active: {lastStylistRec.outfitName}
              </span>
            </div>
            <span className="rounded-full bg-[#F3EFE9] px-3 py-1 text-[11px] text-[#6B655D]">
              {lastStylistRec.weatherSummary}
            </span>
          </div>
          <p className="mt-2 text-sm text-[#6B655D]">{lastStylistRec.reasoning}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left/Main: Vertical Stack of 5 Horizontal Carousels */}
        <div className="space-y-4 lg:col-span-8">
          {CATEGORIES.map((category, rowIdx) => {
            const list = itemsByCategory[category];
            const isEnabled = enabled[category];
            const activeIndex = list.length > 0 ? Math.min(indices[category], list.length - 1) : 0;
            const current = list[activeIndex];
            const rowCode = String(rowIdx + 1).padStart(2, '0');

            return (
              <div
                key={category}
                className={`rounded-2xl border transition-opacity ${
                  isEnabled
                    ? 'border-[#E5E0D8] bg-white'
                    : 'border-dashed border-[#E5E0D8] bg-[#F3EFE9]/60 opacity-75'
                }`}
              >
                {/* Row header */}
                <div className="flex items-center justify-between border-b border-[#E5E0D8]/80 px-4 py-2.5 sm:px-5">
                  <div className="flex items-center gap-2.5">
                    <span className="font-tabular text-[11px] text-[#6B655D]">{rowCode}</span>
                    <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1A1918]">
                      {category}
                    </h2>
                    {list.length > 0 && isEnabled ? (
                      <span className="font-tabular rounded-full bg-[#F3EFE9] px-2 py-0.5 text-[10px] text-[#6B655D]">
                        {activeIndex + 1} / {list.length}
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleCategory(category)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-medium text-[#6B655D] hover:border-[#1A1918] hover:text-[#1A1918]"
                  >
                    {isEnabled ? (
                      <>
                        <Eye className="h-3 w-3" />
                        <span>Included</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3 w-3" />
                        <span>Skipped</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Carousel stage */}
                {!isEnabled ? (
                  <div className="flex items-center justify-between px-5 py-4 text-xs text-[#6B655D]">
                    <span>{category} layer omitted from this look.</span>
                    <button
                      type="button"
                      onClick={() => toggleCategory(category)}
                      className="font-medium text-[#1A1918] underline underline-offset-4"
                    >
                      Include {category}
                    </button>
                  </div>
                ) : list.length === 0 ? (
                  <div className="flex flex-col items-center justify-between gap-3 px-5 py-6 text-center sm:flex-row sm:text-left">
                    <div>
                      <p className="text-sm font-medium text-[#1A1918]">
                        No {category.toLowerCase()} cataloged yet
                      </p>
                      <p className="text-xs text-[#6B655D]">
                        Snap a photo or price tag to add a piece to this slot.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('catalog')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#1A1918] px-3.5 py-1.5 text-xs font-medium text-[#1A1918] hover:bg-[#1A1918] hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add {category}</span>
                    </button>
                  </div>
                ) : (
                  <div
                    className="relative flex items-center gap-2 p-3 sm:gap-4 sm:p-4"
                    onTouchStart={(e) => {
                      touchStartX.current = e.touches[0].clientX;
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartX.current === null) return;
                      const delta = e.changedTouches[0].clientX - touchStartX.current;
                      touchStartX.current = null;
                      if (Math.abs(delta) > 36) {
                        stepCategory(category, delta < 0 ? 1 : -1);
                      }
                    }}
                  >
                    <button
                      type="button"
                      disabled={list.length <= 1}
                      onClick={() => stepCategory(category, -1)}
                      aria-label={`Previous ${category}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E0D8] bg-[#FAF8F5] text-[#1A1918] transition-colors hover:border-[#1A1918] disabled:opacity-30"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>

                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-[#E5E0D8] bg-[#F5F2EC] sm:h-28 sm:w-28">
                        <img
                          src={current.imageUrl}
                          alt={current.name}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6B655D]">
                            {current.brand}
                          </span>
                          <span className="font-tabular rounded border border-[#E5E0D8] bg-[#FAF8F5] px-1.5 py-0.5 text-[10px] text-[#1A1918]">
                            Size {current.size}
                          </span>
                        </div>

                        <h3 className="mt-1 truncate font-editorial text-xl font-medium text-[#1A1918] sm:text-2xl">
                          {current.name}
                        </h3>

                        <p className="mt-0.5 truncate text-xs text-[#6B655D]">
                          {current.color} · {current.fabric}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-tabular font-medium text-[#1A1918]">
                            {formatCurrency(current.price)}
                          </span>
                          <span className="text-[#E5E0D8]">|</span>
                          <span className="font-tabular text-[#6B655D]">
                            {current.wears} wears
                          </span>
                          <span className="font-tabular rounded-full bg-[#F3EFE9] px-2 py-0.5 text-[10px] font-medium text-[#1A1918]">
                            {formatCpw(current.price, current.wears)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={list.length <= 1}
                      onClick={() => stepCategory(category, 1)}
                      aria-label={`Next ${category}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E0D8] bg-[#FAF8F5] text-[#1A1918] transition-colors hover:border-[#1A1918] disabled:opacity-30"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Quick dot/thumbnail selector when > 1 item in category */}
                {isEnabled && list.length > 1 ? (
                  <div className="flex items-center gap-1.5 overflow-x-auto border-t border-[#E5E0D8]/60 px-4 py-2 no-scrollbar">
                    {list.map((it, idx) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() =>
                          setIndices((prev) => ({ ...prev, [category]: idx }))
                        }
                        className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap transition-colors ${
                          idx === activeIndex
                            ? 'border-[#1A1918] bg-[#1A1918] text-[#FAF8F5]'
                            : 'border-[#E5E0D8] bg-[#FAF8F5] text-[#6B655D] hover:text-[#1A1918]'
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
                        <span>{it.brand}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Right Sidebar: Active Look Summary + Save Outfit + Saved Outfits */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="sticky top-20 space-y-5">
            <div className="rounded-2xl border border-[#E5E0D8] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#6B655D]">
                    Current Composition
                  </p>
                  <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
                    Look Summary
                  </h2>
                </div>
                <span className="font-tabular rounded-full bg-[#F3EFE9] px-2.5 py-1 text-xs font-medium text-[#1A1918]">
                  {activeItems.length} pcs
                </span>
              </div>

              {activeItems.length > 0 ? (
                <>
                  <div className="mt-4 grid grid-cols-5 gap-1.5">
                    {activeItems.map((it) => (
                      <div
                        key={it.id}
                        title={`${it.brand} ${it.name}`}
                        className="aspect-square overflow-hidden rounded-lg border border-[#E5E0D8] bg-[#F5F2EC]"
                      >
                        <img
                          src={it.imageUrl}
                          alt={it.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#FAF8F5] p-3.5">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#6B655D]">
                        Outfit Value
                      </p>
                      <p className="font-tabular mt-0.5 text-base font-medium text-[#1A1918]">
                        {formatCurrency(totalValue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-[#6B655D]">
                        Avg Piece CPW
                      </p>
                      <p className="font-tabular mt-0.5 text-base font-medium text-[#1A1918]">
                        {avgOutfitCpw !== null ? `$${avgOutfitCpw.toFixed(2)}` : '—'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={loggingWorn}
                    onClick={handleLogCurrentWorn}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-[#1A1918] bg-white px-4 py-2.5 text-xs font-medium text-[#1A1918] transition-colors hover:bg-[#1A1918] hover:text-[#FAF8F5] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {loggingWorn ? 'Logging...' : 'Log Current Look Worn (+1 Wear)'}
                    </span>
                  </button>

                  <form onSubmit={handleSaveOutfit} className="mt-4 space-y-2.5 border-t border-[#E5E0D8] pt-4">
                    <label className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#6B655D]">
                      Save Named Outfit
                    </label>
                    <input
                      type="text"
                      value={outfitName}
                      onChange={(e) => setOutfitName(e.target.value)}
                      placeholder="e.g., Singapore Evening Minimal"
                      className="w-full rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={outfitOccasion}
                      onChange={(e) => setOutfitOccasion(e.target.value)}
                      placeholder="Occasion (optional)"
                      className="w-full rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-3 py-2 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingOutfit}
                      className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#1A1918] px-4 py-2.5 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E] disabled:opacity-50"
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>{savingOutfit ? 'Saving...' : 'Save to Lookbook'}</span>
                    </button>
                  </form>
                </>
              ) : (
                <p className="mt-4 text-xs text-[#6B655D]">
                  Include at least one garment row to compose an outfit.
                </p>
              )}
            </div>

            {/* Saved Outfits */}
            <div className="rounded-2xl border border-[#E5E0D8] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
                <h2 className="font-editorial text-xl font-medium text-[#1A1918]">
                  Saved Looks
                </h2>
                <span className="font-tabular text-xs text-[#6B655D]">
                  {outfits.length}
                </span>
              </div>

              {outfits.length === 0 ? (
                <p className="mt-3 text-xs text-[#6B655D]">
                  No saved outfits yet. Compose a look above and save it.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {outfits.map((outfit) => {
                    const lookItems = outfit.itemIds
                      .map((id) => items.find((i) => i.id === id))
                      .filter((i): i is WardrobeItem => Boolean(i));

                    return (
                      <div
                        key={outfit.id}
                        className="rounded-xl border border-[#E5E0D8] bg-[#FAF8F5] p-3 transition-colors hover:border-[#1A1918]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              applyItemIdsToCarousels(outfit.itemIds);
                              showToast(`Loaded "${outfit.name}" into Studio`);
                            }}
                            className="text-left focus:outline-none"
                          >
                            <p className="text-sm font-medium text-[#1A1918]">
                              {outfit.name}
                            </p>
                            {outfit.occasion ? (
                              <p className="text-[11px] text-[#6B655D]">
                                {outfit.occasion}
                              </p>
                            ) : null}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteOutfit(outfit.id)}
                            aria-label={`Delete ${outfit.name}`}
                            className="rounded p-1 text-[#9A9288] hover:text-[#9E3F35]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <div className="flex -space-x-1.5">
                            {lookItems.map((it) => (
                              <img
                                key={it.id}
                                src={it.imageUrl}
                                alt={it.name}
                                className="h-8 w-8 rounded-full border border-white bg-[#F5F2EC] object-cover"
                              />
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => applyItemIdsToCarousels(outfit.itemIds)}
                              className="rounded-full border border-[#E5E0D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1A1918] hover:border-[#1A1918]"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLogSavedOutfitWorn(outfit)}
                              className="rounded-full bg-[#1A1918] px-2.5 py-1 text-[11px] font-medium text-[#FAF8F5] hover:bg-[#33312E]"
                            >
                              +1 Wear
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      <VoiceStylistModal
        open={stylistOpen}
        onClose={() => setStylistOpen(false)}
        items={items}
        onApplyOutfit={handleApplyStylist}
      />
    </div>
  );
}
