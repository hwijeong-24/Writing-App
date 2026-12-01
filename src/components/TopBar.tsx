import { Home, BookOpen, GraduationCap } from 'lucide-react';
import { STEP_INFO } from '../constants';
import type { AppView, ScaffoldingLevel, WritingStep } from '../types';

interface TopBarProps {
  view: AppView;
  currentStep: WritingStep;
  level: ScaffoldingLevel;
  isSignedIn: boolean;
  isTeacher: boolean;
  onGoHome: () => void;
  onOpenRecords: () => void;
  onOpenTeacherView: () => void;
  onJumpToStep?: (step: WritingStep) => void;
  maxReachedStep: WritingStep;
}

export function TopBar({
  view,
  currentStep,
  level,
  isSignedIn,
  isTeacher,
  onGoHome,
  onOpenRecords,
  onOpenTeacherView,
  onJumpToStep,
  maxReachedStep,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#E5E7EB]">
      <div className="max-w-[960px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
        {/* Left: Home button + Brand */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Go to Home screen"
            className="min-h-[44px] px-2.5 sm:px-3 inline-flex items-center gap-2 rounded-xl text-[#1F2937] hover:bg-[#F3F0FF] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5B3EE0]"
          >
            <Home className="w-5 h-5 text-[#5B3EE0] shrink-0" />
            <span className="font-display font-extrabold text-[1.125rem] tracking-tight">
              Wriary
            </span>
          </button>
        </div>

        {/* Center: Clearly visible Step Bar (1-5) when writing */}
        {view === 'write' ? (
          <nav
            aria-label="Writing steps"
            className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar"
          >
            {STEP_INFO.map(({ step, label }) => {
              const isCurrent = step === currentStep;
              const isCompleted = step < currentStep;
              const isClickable =
                step <= maxReachedStep && Boolean(onJumpToStep);

              return (
                <button
                  key={step}
                  type="button"
                  disabled={!isClickable}
                  onClick={() => isClickable && onJumpToStep?.(step)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl text-[1rem] font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? 'bg-[#5B3EE0] text-white shadow-sm'
                      : isCompleted
                      ? 'bg-[#DFF4EB] text-[#135D47] hover:bg-[#CCEEDF] cursor-pointer'
                      : isClickable
                      ? 'text-[#374151] hover:bg-[#F3F4F6] cursor-pointer'
                      : 'text-[#6B7280] cursor-default'
                  }`}
                >
                  <span className="tabular-nums">{step}</span>
                  <span className={isCurrent ? 'inline' : 'hidden md:inline'}>
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        ) : (
          <div className="hidden sm:flex items-center gap-5 text-[1rem] font-bold text-[#374151]">
            {isSignedIn && (
              <button
                type="button"
                onClick={onOpenRecords}
                className={`min-h-[44px] px-2 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
                  view === 'records'
                    ? 'border-[#5B3EE0] text-[#5B3EE0]'
                    : 'border-transparent hover:text-[#1F2937]'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>My Records</span>
              </button>
            )}
            {isTeacher && (
              <button
                type="button"
                onClick={onOpenTeacherView}
                className={`min-h-[44px] px-2 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
                  view === 'teacher'
                    ? 'border-[#5B3EE0] text-[#5B3EE0]'
                    : 'border-transparent hover:text-[#1F2937]'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span>Teacher View</span>
              </button>
            )}
          </div>
        )}

        {/* Right: Level Badge + Teacher Shortcut */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            aria-label={`Current writing level: Level ${level}`}
            className="px-3 py-1.5 rounded-xl bg-[#DFF4EB] border border-[#9FDAC2] text-[#135D47] text-[1rem] font-bold tabular-nums whitespace-nowrap shrink-0"
          >
            Level {level}
          </div>
          {view === 'write' && isTeacher && (
            <button
              type="button"
              onClick={onOpenTeacherView}
              className="hidden sm:inline-flex min-h-[40px] px-3 py-1.5 rounded-xl text-[1rem] font-semibold text-[#374151] hover:text-[#1F2937] hover:bg-[#F3F0FF] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Teacher View
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
