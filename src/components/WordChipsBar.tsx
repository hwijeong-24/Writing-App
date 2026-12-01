import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { MOOD_STICKERS, WORD_CHIP_TABS } from '../constants';
import type { MoodStickerLabel } from '../types';

interface WordChipsBarProps {
  moodSticker: MoodStickerLabel | null;
}

export function WordChipsBar({ moodSticker }: WordChipsBarProps) {
  const [activeTabId, setActiveTabId] = useState<
    'day' | 'when' | 'doing' | 'feelings' | 'linking' | 'tomorrow'
  >('day');
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeTab =
    WORD_CHIP_TABS.find((t) => t.id === activeTabId) || WORD_CHIP_TABS[0];

  const chipsToDisplay = (() => {
    if (activeTab.id !== 'feelings' || !moodSticker) {
      return activeTab.chips;
    }
    const stickerObj = MOOD_STICKERS.find((s) => s.label === moodSticker);
    if (!stickerObj) return activeTab.chips;
    const related = stickerObj.relatedWords;
    const rest = activeTab.chips.filter((w) => !related.includes(w));
    return [...related, ...rest];
  })();

  return (
    <section
      aria-label="Word ideas"
      className="bg-white border border-[#E5E7EB] rounded-[20px] p-5 sm:p-6 diary-card-shadow space-y-4"
    >
      {/* Header: collapsible on narrow screens, always open on lg+ */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[1.125rem] font-bold text-[#1F2937]">
          Word ideas (type them yourself)
        </h2>
        <button
          type="button"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((v) => !v)}
          className="lg:hidden min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#F3F0FF] border border-[#C4B5FD] text-[#4C30C9] text-[1rem] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <span>{mobileOpen ? 'Hide' : 'Word ideas'}</span>
          {mobileOpen ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      <div className={`space-y-3.5 ${mobileOpen ? 'block' : 'hidden lg:block'}`}>
        {/* 6 Clickable Category Tabs */}
        <div
          role="tablist"
          aria-label="Word idea categories"
          className="flex flex-wrap gap-1.5 p-1.5 bg-[#F3F4F6] rounded-xl"
        >
          {WORD_CHIP_TABS.map((tab) => {
            const isActive = tab.id === activeTabId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTabId(tab.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-[1rem] font-bold cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#5B3EE0] text-white shadow-sm'
                    : 'text-[#374151] hover:text-[#1F2937] hover:bg-white/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Display-Only Word Chips (no click, tap, or copy action; >= 16px) */}
        <div className="flex flex-wrap gap-2">
          {chipsToDisplay.map((word) => (
            <span
              key={word}
              className="inline-flex items-center min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1F2937] text-white text-[1rem] font-bold select-none whitespace-nowrap"
            >
              {word}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
