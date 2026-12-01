import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  PenLine,
} from 'lucide-react';
import { MOOD_STICKERS } from '../constants';
import type { DiaryRecord } from '../types';
import {
  buildMonthCells,
  formatDiaryDateShort,
  formatMonthTitle,
  getTodayDateString,
} from '../utils/dateUtils';

interface RecordsViewProps {
  records: DiaryRecord[];
  loading: boolean;
  onBackHome: () => void;
  onOpenDiaryForDate: (dateStr: string) => void;
  onOpenNotebook: (diaryId: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function RecordsView({
  records,
  loading,
  onBackHome,
  onOpenDiaryForDate,
  onOpenNotebook,
}: RecordsViewProps) {
  const todayStr = getTodayDateString();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [emptyDatePrompt, setEmptyDatePrompt] = useState<string | null>(null);

  const cells = buildMonthCells(viewYear, viewMonth);

  const diaryByDate = new Map<string, DiaryRecord>();
  for (const rec of records) {
    if (!diaryByDate.has(rec.date)) {
      diaryByDate.set(rec.date, rec);
    }
  }

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const monthCount = records.filter((r) => r.date.startsWith(monthPrefix)).length;

  const goPrevMonth = () => {
    setEmptyDatePrompt(null);
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setEmptyDatePrompt(null);
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <main className="max-w-[960px] mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] text-[1rem] font-bold text-[#4B5563] hover:text-[#1F2937] inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
          <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937]">
            My Records
          </h1>
          <p className="text-[1.125rem] text-[#135D47] font-bold">
            You wrote {monthCount} {monthCount === 1 ? 'diary' : 'diaries'} this
            month.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenDiaryForDate(todayStr)}
          className="min-h-[50px] px-5 py-2.5 rounded-2xl bg-[#5B3EE0] hover:bg-[#4C30C9] text-white text-[1rem] font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <PenLine className="w-5 h-5" />
          <span>
            {diaryByDate.has(todayStr)
              ? "Open Today's Diary"
              : "Write Today's Diary"}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-8 diary-card-shadow text-center text-[1.125rem] text-[#4B5563]">
          Loading your diary calendar...
        </div>
      ) : (
        <section className="bg-white border border-[#E5E7EB] rounded-[20px] p-5 sm:p-7 diary-card-shadow space-y-5">
          {/* Month Header Controls */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] text-[#1F2937] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <h2 className="font-display text-[1.375rem] sm:text-[1.5rem] font-extrabold text-[#1F2937]">
              {formatMonthTitle(viewYear, viewMonth)}
            </h2>

            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] text-[#1F2937] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
            {WEEKDAYS.map((day) => (
              <div
                key={day}
                className="py-1 text-[1rem] font-bold text-[#4B5563]"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {cells.map((cell, idx) => {
              if (!cell.dateStr || !cell.dayNumber) {
                return <div key={`empty-${idx}`} className="min-h-[64px] sm:min-h-[76px]" />;
              }

              const dateStr = cell.dateStr;
              const isFuture = dateStr > todayStr;
              const isToday = dateStr === todayStr;
              const savedDiary = diaryByDate.get(dateStr);
              const sticker = savedDiary?.moodSticker
                ? MOOD_STICKERS.find((s) => s.label === savedDiary.moodSticker)
                : undefined;

              return (
                <button
                  key={dateStr}
                  type="button"
                  disabled={isFuture}
                  onClick={() => {
                    if (savedDiary) {
                      setEmptyDatePrompt(null);
                      onOpenNotebook(savedDiary.id);
                    } else if (!isFuture) {
                      setEmptyDatePrompt(dateStr);
                    }
                  }}
                  aria-label={`${formatDiaryDateShort(dateStr)}${
                    savedDiary ? ', diary saved' : isFuture ? ', future date' : ', no diary yet'
                  }`}
                  className={`min-h-[64px] sm:min-h-[78px] p-1.5 sm:p-2 rounded-2xl border-2 flex flex-col items-center justify-between transition-all ${
                    isFuture
                      ? 'bg-[#F9FAFB] border-[#F3F4F6] text-[#9CA3AF] cursor-not-allowed'
                      : savedDiary
                      ? 'bg-[#DFF4EB] border-[#34D399] hover:border-[#059669] text-[#1F2937] cursor-pointer'
                      : isToday
                      ? 'bg-[#F3F0FF] border-[#5B3EE0] hover:bg-[#E7E0FF] text-[#1F2937] cursor-pointer'
                      : 'bg-[#FFFDF9] border-[#E5E7EB] hover:border-[#5B3EE0] text-[#1F2937] cursor-pointer'
                  }`}
                >
                  <span
                    className={`text-[1rem] font-bold tabular-nums ${
                      isToday ? 'text-[#5B3EE0]' : ''
                    }`}
                  >
                    {cell.dayNumber}
                  </span>

                  {savedDiary ? (
                    <span
                      title={
                        sticker ? `${sticker.label} stamp` : 'Diary saved'
                      }
                      className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white border border-[#9FDAC2] text-[1rem]"
                    >
                      {sticker ? (
                        sticker.emoji
                      ) : (
                        <Check className="w-4 h-4 text-[#135D47]" />
                      )}
                    </span>
                  ) : isToday ? (
                    <span className="text-[0.875rem] font-bold text-[#5B3EE0] leading-none">
                      Today
                    </span>
                  ) : (
                    <span className="h-5" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Empty Past/Today Date Prompt */}
          {emptyDatePrompt && (
            <div className="bg-[#F3F0FF] border-2 border-[#5B3EE0] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-[1.125rem] font-bold text-[#1F2937]">
                  No diary yet. Write one for this day?
                </p>
                <p className="text-[1rem] text-[#374151]">
                  {formatDiaryDateShort(emptyDatePrompt)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEmptyDatePrompt(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D1D5DB] bg-white text-[#1F2937] text-[1rem] font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDiaryForDate(emptyDatePrompt)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#5B3EE0] hover:bg-[#4C30C9] text-white text-[1rem] font-bold cursor-pointer"
                >
                  Write diary
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
