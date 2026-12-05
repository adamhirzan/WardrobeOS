import { Layers, PlusSquare, BarChart3, Ruler } from 'lucide-react';
import { AppTab } from '../types';

interface MobileNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const ITEMS: { id: AppTab; label: string; icon: typeof Layers }[] = [
  { id: 'studio', label: 'Studio', icon: Layers },
  { id: 'catalog', label: 'Catalog', icon: PlusSquare },
  { id: 'analytics', label: 'OOTD/CPW', icon: BarChart3 },
  { id: 'sizes', label: 'Sizes', icon: Ruler },
];

export function MobileNav({ activeTab, onSelectTab }: MobileNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E5E0D8] bg-[#FAF8F5]/95 backdrop-blur-md md:hidden"
    >
      <div className="grid grid-cols-4">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#1A1918]' : 'text-[#6B655D]'
              }`}
            >
              <div
                className={`rounded-full px-3 py-1 transition-colors ${
                  active ? 'bg-[#1A1918] text-[#FAF8F5]' : ''
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
