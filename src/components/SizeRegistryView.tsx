import { useMemo, useState } from 'react';
import { Search, Ruler } from 'lucide-react';
import { Category, WardrobeItem } from '../types';
import { CATEGORIES } from '../lib/format';

interface SizeRegistryViewProps {
  items: WardrobeItem[];
}

interface BrandGroup {
  brand: string;
  items: WardrobeItem[];
  sizesByCategory: { category: Category; sizes: string[] }[];
}

export function SizeRegistryView({ items }: SizeRegistryViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'alpha' | 'count'>('count');

  const brandGroups: BrandGroup[] = useMemo(() => {
    const map = new Map<string, WardrobeItem[]>();
    for (const item of items) {
      const key = item.brand.trim() || 'Unbranded';
      const existing = map.get(key) || [];
      existing.push(item);
      map.set(key, existing);
    }

    const groups: BrandGroup[] = Array.from(map.entries()).map(([brand, list]) => {
      const sizesByCategory: { category: Category; sizes: string[] }[] = [];
      for (const cat of CATEGORIES) {
        const catItems = list.filter((it) => it.category === cat);
        if (catItems.length > 0) {
          const uniqueSizes = Array.from(new Set(catItems.map((it) => it.size)));
          sizesByCategory.push({ category: cat, sizes: uniqueSizes });
        }
      }
      return { brand, items: list, sizesByCategory };
    });

    groups.sort((a, b) => {
      if (sortBy === 'count' && b.items.length !== a.items.length) {
        return b.items.length - a.items.length;
      }
      return a.brand.localeCompare(b.brand);
    });

    if (!search.trim()) return groups;
    const q = search.toLowerCase();
    return groups.filter(
      (g) =>
        g.brand.toLowerCase().includes(q) ||
        g.items.some(
          (it) =>
            it.size.toLowerCase().includes(q) ||
            it.category.toLowerCase().includes(q) ||
            it.name.toLowerCase().includes(q)
        )
    );
  }, [items, search, sortBy]);

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 border-b border-[#E5E0D8] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#6B655D]">
            Fit & Sizing Reference
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight text-[#1A1918] sm:text-4xl">
            Size Registry by Brand
          </h1>
          <p className="mt-1 max-w-xl text-sm text-[#6B655D]">
            Every garment size you log automatically updates your personal brand fit matrix—handy when shopping online or in-store.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9288]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter brand or size..."
              className="w-full rounded-full border border-[#E5E0D8] bg-white py-1.5 pr-3.5 pl-8 text-xs text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'count' ? 'alpha' : 'count'))}
            className="rounded-full border border-[#E5E0D8] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1A1918] hover:border-[#1A1918]"
          >
            Sort: {sortBy === 'count' ? 'Most Pieces' : 'A–Z'}
          </button>
        </div>
      </section>

      {brandGroups.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E0D8] bg-white p-10 text-center">
          <Ruler className="mx-auto h-6 w-6 text-[#9A9288]" />
          <p className="mt-2 font-editorial text-xl text-[#1A1918]">
            No matching brands found
          </p>
          <p className="mt-1 text-xs text-[#6B655D]">
            Snap & catalog an item or clear your search filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {brandGroups.map((group) => (
            <section
              key={group.brand}
              className="flex flex-col justify-between rounded-2xl border border-[#E5E0D8] bg-white p-5"
            >
              <div>
                <div className="flex items-baseline justify-between border-b border-[#E5E0D8] pb-3">
                  <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
                    {group.brand}
                  </h2>
                  <span className="font-tabular rounded-full bg-[#F3EFE9] px-2.5 py-0.5 text-[11px] font-medium text-[#6B655D]">
                    {group.items.length} {group.items.length === 1 ? 'piece' : 'pieces'}
                  </span>
                </div>

                {/* Category -> Size Matrix */}
                <div className="mt-4 space-y-2.5">
                  {group.sizesByCategory.map(({ category, sizes }) => (
                    <div
                      key={category}
                      className="flex items-center justify-between rounded-xl border border-[#E5E0D8]/70 bg-[#FAF8F5] px-3.5 py-2.5"
                    >
                      <span className="text-xs font-medium uppercase tracking-[0.14em] text-[#6B655D]">
                        {category}
                      </span>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {sizes.map((size) => (
                          <span
                            key={size}
                            className="font-tabular rounded-md border border-[#1A1918]/15 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#1A1918]"
                          >
                            {size}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Piece thumbnails + fabric notes */}
              <div className="mt-4 space-y-2 border-t border-[#E5E0D8] pt-3.5">
                {group.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-10 w-10 shrink-0 rounded-lg border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-[#1A1918]">
                        {item.name}
                      </p>
                      <p className="truncate text-[11px] text-[#6B655D]">
                        {item.fabric} · {item.color}
                      </p>
                    </div>
                    <span className="font-tabular shrink-0 text-xs font-medium text-[#1A1918]">
                      {item.size}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
