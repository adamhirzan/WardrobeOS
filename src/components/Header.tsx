import { Sparkles, Layers, PlusSquare, BarChart3, Ruler } from 'lucide-react';
import { AppTab, HealthStatus } from '../types';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  health: HealthStatus | null;
  itemCount: number;
}

const TABS: { id: AppTab; label: string; icon: typeof Layers }[] = [
  { id: 'studio', label: 'Outfit Studio', icon: Layers },
  { id: 'catalog', label: 'Snap & Catalog', icon: PlusSquare },
  { id: 'analytics', label: 'OOTD & CPW', icon: BarChart3 },
  { id: 'sizes', label: 'Size Registry', icon: Ruler },
];

export function Header({ activeTab, onSelectTab, health, itemCount }: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E0D8] bg-[#FAF8F5]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <div className="flex items-baseline gap-3">
          <button
            type="button"
            onClick={() => onSelectTab('studio')}
            className="text-left focus:outline-none"
          >
            <span className="font-editorial text-2xl font-medium tracking-tight text-[#1A1918] sm:text-[26px]">
              Wardrobe<span className="italic">OS</span>
            </span>
          </button>
          <span className="hidden text-[11px] font-medium uppercase tracking-[0.18em] text-[#6B655D] sm:inline">
            Archive · {itemCount} Pieces
          </span>
        </div>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium tracking-wide transition-colors ${
                  active
                    ? 'bg-[#1A1918] text-[#FAF8F5]'
                    : 'text-[#6B655D] hover:bg-[#F3EFE9] hover:text-[#1A1918]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {health ? (
            health.hasApiKey ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1A1918]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#3D6B4F]" />
                <Sparkles className="h-3 w-3 text-[#3D6B4F]" />
                <span className="hidden sm:inline">Gemini Flash Ready</span>
                <span className="sm:hidden">AI Ready</span>
              </div>
            ) : (
              <div
                title="Add GEMINI_API_KEY to .env and restart the server to enable AI features"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#D4A753]/50 bg-[#FDF8EC] px-2.5 py-1 text-[11px] font-medium text-[#7A5617]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#C68A1E]" />
                <span className="hidden sm:inline">Set GEMINI_API_KEY in .env</span>
                <span className="sm:hidden">API Key Needed</span>
              </div>
            )
          ) : null}
        </div>
      </div>
    </header>
  );
}
