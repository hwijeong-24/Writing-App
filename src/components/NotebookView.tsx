import { useState } from 'react';
import { ArrowLeft, BookOpen, Calendar, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { MOOD_STICKERS } from '../constants';
import type { DiaryRecord } from '../types';
import { formatDiaryDateLong } from '../utils/dateUtils';
import { TapedPhotos } from './TapedPhotos';

interface NotebookViewProps {
  records: DiaryRecord[];
  activeDiaryId: string;
  onSelectDiaryId: (id: string) => void;
  onBackToCalendar: () => void;
}

export function NotebookView({
  records,
  activeDiaryId,
  onSelectDiaryId,
  onBackToCalendar,
}: NotebookViewProps) {
  const [mobileTab, setMobileTab] = useState<'final' | 'first' | 'changed'>('final');

  // Sort chronologically oldest -> newest so Previous goes earlier, Next goes later
  const ordered = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const currentIndex = ordered.findIndex((r) => r.id === activeDiaryId);
  const diary = currentIndex >= 0 ? ordered[currentIndex] : ordered[0];

  if (!diary) {
    return (
      <main className="max-w-[960px] mx-auto px-5 sm:px-8 py-8 space-y-6">
        <button
          type="button"
          onClick={onBackToCalendar}
          className="min-h-[48px] px-4 py-2 rounded-xl border border-[#D1D5DB] bg-white text-[#1F2937] text-[1rem] font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Back to calendar</span>
        </button>
        <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-8 diary-card-shadow text-[1.125rem] text-[#374151]">
          No saved diary selected.
        </div>
      </main>
    );
  }

  const prevDiary = currentIndex > 0 ? ordered[currentIndex - 1] : null;
  const nextDiary =
    currentIndex >= 0 && currentIndex < ordered.length - 1
      ? ordered[currentIndex + 1]
      : null;

  const stickerObj = diary.moodSticker
    ? MOOD_STICKERS.find((s) => s.label === diary.moodSticker)
    : undefined;

  return (
    <main className="max-w-[960px] mx-auto px-5 sm:px-8 py-6 sm:py-10 space-y-6">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToCalendar}
          className="min-h-[48px] px-4 py-2 rounded-xl border-2 border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] hover:border-[#5B3EE0] text-[#1F2937] text-[1rem] font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-5 h-5 text-[#5B3EE0]" />
          <span>Back to calendar</span>
        </button>

        <div className="flex items-center gap-2 text-[1rem] text-[#4B5563] font-semibold">
          <Lock className="w-4 h-4" />
          <span>Read-only notebook</span>
        </div>
      </div>

      {/* Narrow Screen Tabs (< md) */}
      <div className="md:hidden space-y-4">
        <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-5 diary-card-shadow space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
            <div className="space-y-1">
              <div className="text-[1rem] font-bold text-[#5B3EE0] inline-flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                <span>{formatDiaryDateLong(diary.date)}</span>
              </div>
              <h1 className="font-display text-[1.5rem] font-extrabold text-[#1F2937]">
                {diary.topic}
              </h1>
            </div>
            {stickerObj && (
              <div className="px-3 py-1.5 rounded-xl bg-[#FEF9C3] border border-[#F59E0B] text-[1rem] font-bold text-[#1F2937] shrink-0">
                <span aria-hidden="true" className="mr-1">
                  {stickerObj.emoji}
                </span>
                {stickerObj.label}
              </div>
            )}
          </div>

          {/* Mobile 3-Tab Switcher */}
          <div
            role="tablist"
            aria-label="Diary pages"
            className="grid grid-cols-3 gap-1.5 p-1 bg-[#F3F4F6] rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'final'}
              onClick={() => setMobileTab('final')}
              className={`min-h-[44px] px-2 py-2 rounded-lg text-[1rem] font-bold transition-colors cursor-pointer ${
                mobileTab === 'final'
                  ? 'bg-[#5B3EE0] text-white'
                  : 'text-[#374151] hover:text-[#1F2937]'
              }`}
            >
              Final Diary
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'first'}
              onClick={() => setMobileTab('first')}
              className={`min-h-[44px] px-2 py-2 rounded-lg text-[1rem] font-bold transition-colors cursor-pointer ${
                mobileTab === 'first'
                  ? 'bg-[#5B3EE0] text-white'
                  : 'text-[#374151] hover:text-[#1F2937]'
              }`}
            >
              First Draft
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileTab === 'changed'}
              onClick={() => setMobileTab('changed')}
              className={`min-h-[44px] px-2 py-2 rounded-lg text-[1rem] font-bold transition-colors cursor-pointer ${
                mobileTab === 'changed'
                  ? 'bg-[#5B3EE0] text-white'
                  : 'text-[#374151] hover:text-[#1F2937]'
              }`}
            >
              What I changed
            </button>
          </div>

          {mobileTab === 'final' && (
            <div className="space-y-4">
              {diary.photos && diary.photos.length > 0 && (
                <TapedPhotos
                  photos={diary.photos}
                  deviceOnly={diary.photosDeviceOnly}
                />
              )}
              <div className="diary-lined-paper px-4 rounded-2xl border border-[#E5E7EB]">
                <p className="text-[1.125rem] text-[#1F2937] leading-[2rem] whitespace-pre-wrap">
                  {diary.finalDiary}
                </p>
              </div>
            </div>
          )}

          {mobileTab === 'first' && (
            <div className="bg-[#FFFDF9] border border-[#E5E7EB] rounded-2xl p-4 space-y-2">
              <div className="text-[1rem] font-bold text-[#4B5563]">
                Before (First Draft)
              </div>
              <p className="text-[1.125rem] text-[#374151] leading-[1.6] whitespace-pre-wrap">
                {diary.firstDraft}
              </p>
            </div>
          )}

          {mobileTab === 'changed' && (
            <div className="space-y-4">
              <div className="bg-[#FFFDF9] border border-[#E5E7EB] rounded-2xl p-4 space-y-1.5">
                <div className="text-[1rem] font-bold text-[#374151]">
                  What I changed
                </div>
                <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                  {diary.whatIChanged || 'No reflection note added.'}
                </p>
              </div>

              <div className="bg-[#DFF4EB] border border-[#9FDAC2] rounded-2xl p-4 space-y-1">
                <div className="text-[1rem] font-bold text-[#135D47]">
                  AI helped me with
                </div>
                <p className="text-[1rem] font-bold text-[#1F2937] tabular-nums">
                  Level {diary.level} · {diary.hintsUsed}{' '}
                  {diary.hintsUsed === 1 ? 'hint' : 'hints'} used
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Laptop Two-Page Notebook Spread (md+) */}
      <div className="hidden md:grid md:grid-cols-2 bg-white border-2 border-[#E5E7EB] rounded-[20px] diary-card-shadow overflow-hidden">
        {/* Left Page: Date, Mood Sticker, Topic, Final Diary */}
        <section
          aria-label="Left notebook page"
          className="p-7 lg:p-8 border-r-2 border-[#E5E7EB] bg-[#FFFDF9] flex flex-col justify-between space-y-5"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
              <div className="space-y-1">
                <div className="text-[1rem] font-bold text-[#5B3EE0] inline-flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>{formatDiaryDateLong(diary.date)}</span>
                </div>
                <h1 className="font-display text-[1.625rem] font-extrabold text-[#1F2937]">
                  {diary.topic}
                </h1>
              </div>

              {stickerObj && (
                <div className="px-3.5 py-2 rounded-xl bg-[#FEF9C3] border-2 border-[#F59E0B] text-[1rem] font-bold text-[#1F2937] shrink-0">
                  <span aria-hidden="true" className="mr-1.5">
                    {stickerObj.emoji}
                  </span>
                  {stickerObj.label}
                </div>
              )}
            </div>

            <div className="space-y-3">
              {diary.photos && diary.photos.length > 0 && (
                <TapedPhotos
                  photos={diary.photos}
                  deviceOnly={diary.photosDeviceOnly}
                />
              )}
              <div className="text-[1rem] font-bold text-[#135D47] inline-flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" />
                <span>Final Diary</span>
              </div>
              <div className="diary-lined-paper px-4 rounded-2xl border border-[#E5E7EB] min-h-[260px]">
                <p className="text-[1.25rem] text-[#1F2937] leading-[2rem] whitespace-pre-wrap">
                  {diary.finalDiary}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right Page: What I changed, First Draft, Level, Hints, AI helped me with */}
        <section
          aria-label="Right notebook page"
          className="p-7 lg:p-8 bg-white flex flex-col justify-between space-y-5"
        >
          <div className="space-y-5">
            <div className="bg-[#DFF4EB] border border-[#9FDAC2] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[1rem] font-bold text-[#135D47]">
                  AI helped me with
                </div>
                <div className="text-[1.125rem] font-extrabold text-[#1F2937] tabular-nums">
                  Level {diary.level} · {diary.hintsUsed}{' '}
                  {diary.hintsUsed === 1 ? 'hint' : 'hints'} used
                </div>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-white border border-[#9FDAC2] text-[1rem] font-bold text-[#135D47] tabular-nums">
                Level {diary.level}
              </div>
            </div>

            <div className="bg-[#FFFDF9] border border-[#E5E7EB] rounded-2xl p-4 space-y-1.5">
              <h2 className="font-display text-[1.125rem] font-bold text-[#1F2937]">
                What I changed
              </h2>
              <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
                {diary.whatIChanged || 'No reflection note added.'}
              </p>
            </div>

            <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded-2xl p-4 space-y-1.5">
              <h2 className="font-display text-[1.125rem] font-bold text-[#4B5563]">
                First Draft (Before)
              </h2>
              <p className="text-[1.125rem] text-[#374151] leading-[1.6] whitespace-pre-wrap">
                {diary.firstDraft}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Previous / Next Diary Page Turn Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <button
          type="button"
          disabled={!prevDiary}
          onClick={() => prevDiary && onSelectDiaryId(prevDiary.id)}
          className="min-h-[48px] px-5 py-2.5 rounded-xl border-2 border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] hover:border-[#5B3EE0] disabled:opacity-40 disabled:hover:bg-white disabled:hover:border-[#D1D5DB] text-[#1F2937] text-[1rem] font-bold inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          <ChevronLeft className="w-5 h-5" />
          <span>Previous diary</span>
        </button>

        <span className="text-[1rem] font-semibold text-[#4B5563] tabular-nums">
          {currentIndex + 1} of {ordered.length}
        </span>

        <button
          type="button"
          disabled={!nextDiary}
          onClick={() => nextDiary && onSelectDiaryId(nextDiary.id)}
          className="min-h-[48px] px-5 py-2.5 rounded-xl border-2 border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] hover:border-[#5B3EE0] disabled:opacity-40 disabled:hover:bg-white disabled:hover:border-[#D1D5DB] text-[#1F2937] text-[1rem] font-bold inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          <span>Next diary</span>
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
    </main>
  );
}
