import { useState } from 'react';
import { Clock } from 'lucide-react';
import type { ScaffoldingLevel, TimelineCategory } from '../types';

interface TimelineWidgetProps {
  level: ScaffoldingLevel;
  timeline: TimelineCategory;
}

export function TimelineWidget({ level, timeline }: TimelineWidgetProps) {
  const [isOpenForLevel2, setIsOpenForLevel2] = useState(false);

  // Level 3: Timeline is NOT provided at all
  if (level === 3) {
    return null;
  }

  // Level 2: Hidden by default; opens only when student taps "Show timeline"
  if (level === 2 && !isOpenForLevel2) {
    return (
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setIsOpenForLevel2(true)}
          className="min-h-[48px] px-5 py-2.5 rounded-xl border-2 border-[#D1D5DB] bg-white text-[#1F2937] hover:bg-[#F3F0FF] hover:border-[#5B3EE0] text-[1rem] font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Clock className="w-5 h-5 text-[#5B3EE0]" />
          <span>Show timeline</span>
        </button>
      </div>
    );
  }

  const isTodayActive = timeline === 'past' || timeline === 'today';
  const isTomorrowActive = timeline === 'future';

  return (
    <div
      aria-label="Timeline guide"
      className="bg-[#F8FAFC] border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[1rem] font-bold text-[#1F2937] inline-flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#5B3EE0]" />
          <span>Timeline guide</span>
        </span>
        {level === 2 && (
          <button
            type="button"
            onClick={() => setIsOpenForLevel2(false)}
            className="min-h-[36px] px-2 text-[1rem] font-semibold text-[#4B5563] hover:text-[#1F2937] cursor-pointer"
          >
            Hide
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div
          className={`flex-1 text-center py-3 px-3 rounded-xl border-2 text-[1rem] font-bold transition-colors ${
            isTodayActive
              ? 'bg-[#5B3EE0] border-[#5B3EE0] text-white'
              : 'bg-white border-[#E5E7EB] text-[#374151]'
          }`}
        >
          Today (Past)
        </div>

        <span
          aria-hidden="true"
          className="text-[1.25rem] font-bold text-[#4B5563] shrink-0"
        >
          ➔
        </span>

        <div
          className={`flex-1 text-center py-3 px-3 rounded-xl border-2 text-[1rem] font-bold transition-colors ${
            isTomorrowActive
              ? 'bg-[#5B3EE0] border-[#5B3EE0] text-white'
              : 'bg-white border-[#E5E7EB] text-[#374151]'
          }`}
        >
          Tomorrow (Future)
        </div>
      </div>

      <p className="text-[1rem] text-[#374151] leading-[1.6]">
        Use past tense for what already happened today, and future tense for
        tomorrow&apos;s plan.
      </p>
    </div>
  );
}
