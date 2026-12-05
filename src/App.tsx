import { useEffect, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { AppTab, HealthStatus, OotdLog, Outfit, WardrobeItem } from './types';
import { api } from './lib/api';
import { Header } from './components/Header';
import { MobileNav } from './components/MobileNav';
import { StudioView } from './components/StudioView';
import { IntakeView } from './components/IntakeView';
import { AnalyticsOotdView } from './components/AnalyticsOotdView';
import { SizeRegistryView } from './components/SizeRegistryView';

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('studio');
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [ootdLogs, setOotdLogs] = useState<OotdLog[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [wardrobeRes, healthRes] = await Promise.all([
          api.getWardrobe(),
          api.getHealth(),
        ]);
        if (cancelled) return;
        setItems(wardrobeRes.items);
        setOutfits(wardrobeRes.outfits);
        setOotdLogs(wardrobeRes.ootdLogs);
        setHealth(healthRes);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Failed to load WardrobeOS data'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleResetDemo() {
    try {
      const data = await api.resetWardrobe();
      setItems(data.items);
      setOutfits(data.outfits);
      setOotdLogs(data.ootdLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset wardrobe');
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-24 text-[#1A1918] md:pb-12">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        health={health}
        itemCount={items.length}
      />

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {loading ? (
          <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-[#1A1918]" />
            <p className="text-xs uppercase tracking-[0.2em] text-[#6B655D]">
              Opening Digital Archive...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-[#E5E0D8] bg-white p-8 text-center">
            <p className="font-editorial text-2xl text-[#1A1918]">
              Connection Issue
            </p>
            <p className="mt-1 text-sm text-[#6B655D]">{error}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-full bg-[#1A1918] px-5 py-2 text-xs font-medium text-[#FAF8F5]"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'studio' ? (
              <StudioView
                items={items}
                outfits={outfits}
                focusedItemId={focusedItemId}
                onClearFocusedItem={() => setFocusedItemId(null)}
                onItemsUpdated={setItems}
                onOutfitsUpdated={setOutfits}
                onNavigateTab={setActiveTab}
              />
            ) : null}

            {activeTab === 'catalog' ? (
              <IntakeView
                items={items}
                onItemAdded={(newItem) => setItems((prev) => [newItem, ...prev])}
                onItemUpdated={(updated) =>
                  setItems((prev) =>
                    prev.map((it) => (it.id === updated.id ? updated : it))
                  )
                }
                onItemDeleted={(id) => {
                  setItems((prev) => prev.filter((it) => it.id !== id));
                  setOutfits((prev) =>
                    prev.map((o) => ({
                      ...o,
                      itemIds: o.itemIds.filter((itemId) => itemId !== id),
                    }))
                  );
                }}
              />
            ) : null}

            {activeTab === 'analytics' ? (
              <AnalyticsOotdView
                items={items}
                ootdLogs={ootdLogs}
                onItemsUpdated={setItems}
                onOotdCreated={(entry, updatedItems) => {
                  setOotdLogs((prev) => [entry, ...prev]);
                  setItems(updatedItems);
                }}
                onOotdUpdated={(entry, updatedItems) => {
                  setOotdLogs((prev) =>
                    prev.map((l) => (l.id === entry.id ? entry : l))
                  );
                  setItems(updatedItems);
                }}
                onOotdDeleted={(id, updatedItems) => {
                  setOotdLogs((prev) => prev.filter((l) => l.id !== id));
                  setItems(updatedItems);
                }}
                onStyleItemInStudio={(itemId) => {
                  setFocusedItemId(itemId);
                  setActiveTab('studio');
                }}
              />
            ) : null}

            {activeTab === 'sizes' ? <SizeRegistryView items={items} /> : null}
          </>
        )}
      </main>

      <footer className="mx-auto mt-8 flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-[#E5E0D8] px-4 pt-5 text-[11px] text-[#6B655D] sm:px-6">
        <span>
          WardrobeOS · Powered by Gemini Flash ({health?.model || 'gemini-3.5-flash-lite'})
        </span>
        <button
          type="button"
          onClick={handleResetDemo}
          className="inline-flex items-center gap-1 text-[#6B655D] hover:text-[#1A1918]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset Starter Seed</span>
        </button>
      </footer>

      <MobileNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
