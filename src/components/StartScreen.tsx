import { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  LogIn,
  LogOut,
  PenLine,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  LEVEL_OPTIONS,
  START_PRIVACY_NOTICE,
  STEP_INFO,
} from '../constants';
import type { DiaryRecord, ScaffoldingLevel } from '../types';
import {
  buildMonthCells,
  formatDiaryDateShort,
  formatMonthTitle,
  getTodayDateString,
  parseDateString,
} from '../utils/dateUtils';

interface StartScreenProps {
  userName: string | null;
  userEmail: string | null;
  isTeacher: boolean;
  authLoading: boolean;
  authError: string | null;
  level: ScaffoldingLevel;
  selectedDate: string;
  existingDiaryForDate: DiaryRecord | null;
  savedDatesSet: Set<string>;
  onSelectDate: (dateStr: string) => void;
  onSelectLevel: (level: ScaffoldingLevel) => void;
  onLogin: () => void;
  onLogout: () => void;
  onOpenDiary: () => void;
  onOpenRecords: () => void;
  onOpenTeacherView: () => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export function StartScreen({
  userName,
  userEmail,
  isTeacher,
  authLoading,
  authError,
  level,
  selectedDate,
  existingDiaryForDate,
  savedDatesSet,
  onSelectDate,
  onSelectLevel,
  onLogin,
  onLogout,
  onOpenDiary,
  onOpenRecords,
  onOpenTeacherView,
}: StartScreenProps) {
  const todayStr = getTodayDateString();
  const initialDate = parseDateString(selectedDate || todayStr);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calYear, setCalYear] = useState(initialDate.getFullYear());
  const [calMonth, setCalMonth] = useState(initialDate.getMonth());

  const cells = buildMonthCells(calYear, calMonth);

  const prevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  return (
    <main className="max-w-[960px] mx-auto px-4 sm:px-8 py-7 sm:py-10 space-y-8">
      {/* Diary Notebook Cover (Static, No Animations) */}
      <section
        aria-label="Diary notebook cover"
        className="relative diary-cover-texture border-2 border-[#C4B5FD] rounded-l-[14px] rounded-r-[28px] diary-card-shadow overflow-hidden"
      >
        {/* Left Stitched Notebook Spine */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-4 sm:w-6 bg-[#D5CCF7] border-r-2 border-dashed border-[#8B74E8]"
        />

        {/* Right Vertical Elastic Band Decoration */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-4 sm:right-6 w-3.5 sm:w-4 bg-[#5B3EE0] opacity-90 pointer-events-none"
        />

        {/* Cover Content */}
        <div className="pl-8 sm:pl-12 pr-11 sm:pr-14 py-6 sm:py-8 space-y-7">
          {/* Top Cover Row: Date Tag + Sticker Badge */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="px-4 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#C4B5FD] text-[1.125rem] font-bold text-[#1F2937] inline-flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#5B3EE0]" />
              <span>{formatDiaryDateShort(todayStr)}</span>
            </div>

            <div className="px-4 py-1.5 rounded-xl bg-[#DFF4EB] border-2 border-[#6EE7B7] text-[1.125rem] font-extrabold text-[#135D47] inline-flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#135D47]" />
              <span>CEFR A2 Diary</span>
            </div>
          </div>

          {/* Clear Cover Bookplate Label Area */}
          <div className="bg-[#FFFDF9] border-2 border-[#C4B5FD] rounded-[20px] p-6 sm:p-7 space-y-3 shadow-sm">
            <h1 className="font-display text-[2rem] sm:text-[2.25rem] font-extrabold text-[#1F2937] tracking-tight leading-[1.2]">
              Wriary
            </h1>
            <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
              Write about your day in five simple steps. Get one focused hint
              from Diary Partner, then rewrite your diary yourself.
            </p>
          </div>

          {/* Cover Grid: Date, Level & Open Diary (Left) + Account & Privacy Notice (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-[#FFFDF9] border border-[#D1D5DB] rounded-[20px] p-5 sm:p-6 space-y-6">
              {/* Date Selector After Login */}
              {userName && (
                <div className="bg-[#F9FAFB] border-2 border-[#E5E7EB] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[1.125rem] font-bold text-[#1F2937]">
                      Which day is this diary for?
                    </span>
                    <button
                      type="button"
                      onClick={() => setCalendarOpen((v) => !v)}
                      className="min-h-[48px] px-4 py-2 rounded-xl bg-[#F3F0FF] hover:bg-[#E7E0FF] border-2 border-[#C4B5FD] text-[#4C30C9] text-[1.125rem] font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Calendar className="w-5 h-5" />
                      <span>
                        {selectedDate === todayStr
                          ? `Today · ${formatDiaryDateShort(selectedDate)}`
                          : formatDiaryDateShort(selectedDate)}
                      </span>
                    </button>
                  </div>

                  {existingDiaryForDate && (
                    <p className="text-[1.125rem] font-bold text-[#135D47]">
                      A diary already exists for this day. Opening it will show
                      your saved notebook.
                    </p>
                  )}

                  {calendarOpen && (
                    <div className="pt-3 border-t border-[#E5E7EB] space-y-3">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={prevMonth}
                          aria-label="Previous month"
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] text-[#1F2937] inline-flex items-center justify-center cursor-pointer"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <span className="text-[1.125rem] font-bold text-[#1F2937]">
                          {formatMonthTitle(calYear, calMonth)}
                        </span>
                        <button
                          type="button"
                          onClick={nextMonth}
                          aria-label="Next month"
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] text-[#1F2937] inline-flex items-center justify-center cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-7 gap-1 text-center">
                        {WEEKDAYS.map((w, i) => (
                          <span
                            key={`${w}-${i}`}
                            className="text-[1.125rem] font-bold text-[#374151] py-1"
                          >
                            {w}
                          </span>
                        ))}
                        {cells.map((cell, idx) => {
                          if (!cell.dateStr || !cell.dayNumber) {
                            return <div key={`e-${idx}`} className="h-11" />;
                          }
                          const isFuture = cell.dateStr > todayStr;
                          const isSelected = cell.dateStr === selectedDate;
                          const hasEntry = savedDatesSet.has(cell.dateStr);
                          return (
                            <button
                              key={cell.dateStr}
                              type="button"
                              disabled={isFuture}
                              onClick={() => {
                                if (!isFuture && cell.dateStr) {
                                  onSelectDate(cell.dateStr);
                                  setCalendarOpen(false);
                                }
                              }}
                              className={`h-11 rounded-xl text-[1.125rem] font-bold tabular-nums ${
                                isFuture
                                  ? 'text-[#9CA3AF] bg-[#F3F4F6] cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-[#5B3EE0] text-white cursor-pointer'
                                  : hasEntry
                                  ? 'bg-[#DFF4EB] text-[#135D47] hover:bg-[#CCEEDF] cursor-pointer'
                                  : 'text-[#1F2937] hover:bg-[#F3F0FF] cursor-pointer'
                              }`}
                            >
                              {cell.dayNumber}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Level Selector */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                    Choose your writing level
                  </h2>
                  <span className="text-[1.125rem] font-bold text-[#4C30C9] tabular-nums">
                    Level {level}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {LEVEL_OPTIONS.map((opt) => {
                    const isSelected = level === opt.level;
                    return (
                      <button
                        key={opt.level}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => onSelectLevel(opt.level)}
                        className={`w-full min-h-[64px] text-left p-4 rounded-2xl border-2 cursor-pointer flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-[#F3F0FF] border-[#5B3EE0]'
                            : 'bg-white border-[#E5E7EB] hover:border-[#C4B5FD]'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="text-[1.125rem] font-bold text-[#1F2937]">
                            {opt.title} · {opt.subtitle.split(' · ')[1]}
                          </div>
                          <div className="text-[1.125rem] text-[#374151] leading-[1.5]">
                            {opt.subtitle.split(' · ')[0]} — {opt.description}
                          </div>
                        </div>
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-1 border-2 ${
                            isSelected
                              ? 'bg-[#5B3EE0] border-[#5B3EE0] text-white'
                              : 'bg-white border-[#D1D5DB] text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cover Primary Action Buttons */}
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenDiary}
                  className="w-full min-h-[54px] px-6 py-3 rounded-2xl bg-[#5B3EE0] hover:bg-[#4C30C9] text-white font-bold text-[1.125rem] inline-flex items-center justify-center gap-2.5 cursor-pointer whitespace-nowrap"
                >
                  <PenLine className="w-5 h-5" />
                  <span>
                    {existingDiaryForDate ? 'View Saved Diary' : 'Open Diary'}
                  </span>
                </button>

                {!userName ? (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={onLogin}
                    className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-[#DFF4EB] hover:bg-[#CCEEDF] border-2 border-[#6EE7B7] text-[#135D47] font-bold text-[1.125rem] inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <LogIn className="w-5 h-5" />
                    <span>
                      {authLoading ? 'Signing in...' : 'Log in with Google'}
                    </span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onOpenRecords}
                      className="flex-1 min-h-[50px] px-4 py-2.5 rounded-2xl bg-[#DFF4EB] hover:bg-[#CCEEDF] border-2 border-[#6EE7B7] text-[#135D47] font-bold text-[1.125rem] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <BookOpen className="w-5 h-5" />
                      <span>My Records</span>
                    </button>
                    {isTeacher && (
                      <button
                        type="button"
                        onClick={onOpenTeacherView}
                        className="flex-1 min-h-[50px] px-4 py-2.5 rounded-2xl bg-[#F3F0FF] hover:bg-[#E7E0FF] border-2 border-[#C4B5FD] text-[#4C30C9] font-bold text-[1.125rem] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                      >
                        <GraduationCap className="w-5 h-5" />
                        <span>Teacher View</span>
                      </button>
                    )}
                  </div>
                )}

                {authError && (
                  <p
                    role="alert"
                    className="text-[1.125rem] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 font-semibold"
                  >
                    {authError}
                  </p>
                )}
              </div>
            </div>

            {/* Right Cover Column: Account Info + Privacy Notice */}
            <aside className="lg:col-span-5 flex flex-col gap-5">
              <div className="bg-[#FFFDF9] border border-[#D1D5DB] rounded-[20px] p-6 space-y-4">
                <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                  {userName ? 'Your Account' : 'Student Account'}
                </h2>
                {userName ? (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <p className="text-[1.125rem] font-bold text-[#1F2937]">
                        {userName}
                      </p>
                      <p className="text-[1.125rem] text-[#374151] break-all">
                        {userEmail}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E7EB] text-[1.125rem] text-[#1F2937]">
                      <span>
                        Selected:{' '}
                        <strong className="tabular-nums">Level {level}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={onLogout}
                        className="min-h-[44px] px-3 py-1.5 rounded-xl text-[#1F2937] hover:bg-[#F3F4F6] inline-flex items-center gap-1.5 font-bold cursor-pointer"
                      >
                        <LogOut className="w-5 h-5" />
                        <span>Sign out</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                    Log in with Google to pick a diary date, save your entries,
                    and revisit your calendar in My Records.
                  </p>
                )}
              </div>

              <div
                role="note"
                className="bg-[#FEF9C3] border-2 border-[#F59E0B] rounded-[20px] p-6 space-y-2"
              >
                <div className="flex items-center gap-2 text-[#1F2937] font-bold text-[1.125rem]">
                  <ShieldAlert className="w-5 h-5 text-[#B45309] shrink-0" />
                  <span>Privacy Notice</span>
                </div>
                <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                  {START_PRIVACY_NOTICE}
                </p>
              </div>

              {/* 5-Step Bookmark Summary on Cover */}
              <div className="bg-[#FFFDF9] border border-[#D1D5DB] rounded-[20px] p-6 space-y-3">
                <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                  Five Steps in Wriary
                </h2>
                <ol className="space-y-1.5 text-[1.125rem] text-[#1F2937]">
                  {STEP_INFO.map((item) => (
                    <li
                      key={item.step}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="font-bold text-[#4C30C9]">
                        {item.step}. {item.label}
                      </span>
                      <span className="text-[#374151]">{item.labelKo}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </main>
  );
}
