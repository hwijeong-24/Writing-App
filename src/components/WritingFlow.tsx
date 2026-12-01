import { type ChangeEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  Eye,
  HelpCircle,
  ImagePlus,
  Languages,
  LogIn,
  Save,
  Sparkles,
} from 'lucide-react';
import {
  AI_DISCLAIMER_TEXT,
  FIELD_LIMITS,
  getLevel1BlankLabels,
  MOOD_STICKERS,
  PLAN_QUESTIONS,
  PRIVACY_WARNING_TEXT,
  SAMPLE_PARAGRAPH,
  SAVE_TEACHER_NOTICE,
} from '../constants';
import type {
  CoachHintResponse,
  EvaluateRewriteResponse,
  Level1Starter,
  MoodStickerLabel,
  PlanAnswers,
  ScaffoldingLevel,
  WritingStep,
} from '../types';
import { formatDiaryDateLong } from '../utils/dateUtils';
import { MAX_PHOTOS_PER_DIARY, processDiaryPhoto } from '../utils/photoUtils';
import { checkPrivacy } from '../utils/privacyCheck';
import { HighlightedDraft } from './HighlightedDraft';
import { TapedPhotos } from './TapedPhotos';
import { TimelineWidget } from './TimelineWidget';
import { WordChipsBar } from './WordChipsBar';

interface WritingFlowProps {
  step: WritingStep;
  level: ScaffoldingLevel;
  selectedDate: string;
  topic: string;
  onTopicChange: (val: string) => void;
  moodSticker: MoodStickerLabel | null;
  onMoodStickerChange: (val: MoodStickerLabel | null) => void;
  planAnswers: PlanAnswers;
  onPlanChange: (key: keyof PlanAnswers, val: string) => void;
  level1Starter: Level1Starter;
  onLevel1StarterChange: (starter: Level1Starter) => void;
  level1Blanks: string[];
  onLevel1BlanksChange: (blanks: string[]) => void;
  photos: string[];
  photosDeviceOnly: boolean;
  onPhotosChange: (photos: string[]) => void;
  firstDraft: string;
  onFirstDraftChange: (val: string) => void;
  rewrittenDraft: string;
  onRewrittenDraftChange: (val: string) => void;
  whatIChanged: string;
  onWhatIChangedChange: (val: string) => void;
  hintData: CoachHintResponse | null;
  hintsUsed: 0 | 1 | 2 | 3;
  activeHintView: 1 | 2 | 3;
  onSelectHintView: (viewStep: 1 | 2 | 3) => void;
  loadingHint: boolean;
  evalData: EvaluateRewriteResponse | null;
  loadingEval: boolean;
  saving: boolean;
  savedSuccess: boolean;
  saveError: string | null;
  isSignedIn: boolean;
  onBack: () => void;
  onNext: () => void;
  onRequestMoreHint: () => void;
  onSave: () => void;
  onLogin: () => void;
  onOpenRecords: () => void;
  onStartNewDiary: () => void;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const parts = trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  return parts.length;
}

function buildLevel1Text(blanks: string[], starter: Level1Starter): string {
  const b = (idx: number) => blanks[idx]?.trim() || '___';
  return `Today was ${b(0)}. I ${b(1)}. ${starter} ${b(2)} because ${b(3)}. Tomorrow, I will ${b(4)}.`;
}

export function WritingFlow({
  step,
  level,
  selectedDate,
  topic,
  onTopicChange,
  moodSticker,
  onMoodStickerChange,
  planAnswers,
  onPlanChange,
  level1Starter,
  onLevel1StarterChange,
  level1Blanks,
  onLevel1BlanksChange,
  photos,
  photosDeviceOnly,
  onPhotosChange,
  firstDraft,
  onFirstDraftChange,
  rewrittenDraft,
  onRewrittenDraftChange,
  whatIChanged,
  onWhatIChangedChange,
  hintData,
  hintsUsed,
  activeHintView,
  onSelectHintView,
  loadingHint,
  evalData,
  loadingEval,
  saving,
  savedSuccess,
  saveError,
  isSignedIn,
  onBack,
  onNext,
  onRequestMoreHint,
  onSave,
  onLogin,
  onOpenRecords,
  onStartNewDiary,
}: WritingFlowProps) {
  const [showKoreanHelp, setShowKoreanHelp] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [showPlanMobile, setShowPlanMobile] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const draftPrivacy = checkPrivacy(firstDraft);
  const rewritePrivacy = checkPrivacy(rewrittenDraft);
  const planCombined = Object.values(planAnswers).join(' ');
  const planPrivacy = checkPrivacy(planCombined);

  const hasPlanNotes = Object.values(planAnswers).some(
    (v) => v.trim().length > 0
  );

  const selectedStickerObj = moodSticker
    ? MOOD_STICKERS.find((s) => s.label === moodSticker)
    : undefined;

  const level1BlankLabels = getLevel1BlankLabels(level1Starter);

  const handleSelectStarter = (nextStarter: Level1Starter) => {
    if (nextStarter === level1Starter) return;
    onLevel1StarterChange(nextStarter);

    if (firstDraft.trim().length > 0) {
      if (firstDraft === buildLevel1Text(level1Blanks, level1Starter)) {
        onFirstDraftChange(buildLevel1Text(level1Blanks, nextStarter));
      } else {
        const prevRegex = new RegExp(`(^|\\.\\s+)${level1Starter}\\s+`);
        if (prevRegex.test(firstDraft)) {
          onFirstDraftChange(firstDraft.replace(prevRegex, `$1${nextStarter} `));
        }
      }
    }
  };

  const handleUpdateBlank = (index: number, value: string) => {
    const nextBlanks = [...level1Blanks];
    nextBlanks[index] = value;
    onLevel1BlanksChange(nextBlanks);
    onFirstDraftChange(buildLevel1Text(nextBlanks, level1Starter));
  };

  const handlePhotoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (photos.length >= MAX_PHOTOS_PER_DIARY) {
      setPhotoError(`You can add up to ${MAX_PHOTOS_PER_DIARY} photos per diary.`);
      return;
    }

    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const processed = await processDiaryPhoto(file);
      onPhotosChange([...photos, processed].slice(0, MAX_PHOTOS_PER_DIARY));
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Could not add this photo.'
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    onPhotosChange(photos.filter((_, i) => i !== index));
    setPhotoError(null);
  };

  const handlePlanFeelingChip = (word: string) => {
    const current = planAnswers.feel.trim();
    const next = current ? `${current}, ${word}` : word;
    if (next.length <= 400) {
      onPlanChange('feel', next);
    }
  };

  const canGoNext = (() => {
    if (step === 1) return !planPrivacy.hasPrivateInfo;
    if (step === 2) {
      const hasDraftContent =
        level === 1
          ? level1Blanks.some((b) => b.trim().length > 0)
          : firstDraft.trim().length > 0;
      return (
        hasDraftContent &&
        !draftPrivacy.hasPrivateInfo &&
        !loadingHint &&
        !processingPhoto
      );
    }
    if (step === 3) return !loadingHint && Boolean(hintData);
    if (step === 4)
      return (
        rewrittenDraft.trim().length > 0 &&
        !rewritePrivacy.hasPrivateInfo &&
        !loadingEval
      );
    return false;
  })();

  const draftPlaceholder =
    level === 2
      ? 'Write your own 5 sentences using the hint and word ideas...'
      : 'Write freely about your day...';

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col justify-between">
      <main className="max-w-[960px] w-full mx-auto px-5 sm:px-8 py-6 sm:py-9 pb-28 space-y-6">
        {/* Selected Date + Top-Corner Mood Sticker Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
          <div className="text-[1rem] font-bold text-[#374151] inline-flex items-center gap-2">
            <Calendar className="w-5 h-5 text-[#5B3EE0]" />
            <span>{formatDiaryDateLong(selectedDate)}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[1rem] text-[#374151] font-semibold">
              {topic || "Today's Diary"}
            </span>
            {selectedStickerObj && (
              <div
                aria-label={`Selected mood sticker: ${selectedStickerObj.label}`}
                className="px-3 py-1 rounded-xl bg-[#FEF9C3] border border-[#F59E0B] text-[1rem] font-bold text-[#1F2937] inline-flex items-center gap-1.5"
              >
                <span aria-hidden="true">{selectedStickerObj.emoji}</span>
                <span>{selectedStickerObj.label}</span>
              </div>
            )}
          </div>
        </div>

        {/* STEP 1: PLAN */}
        {step === 1 && (
          <section className="space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937] leading-[1.25]">
                  Step 1 · Plan Your Day
                </h1>
                <div className="flex items-center gap-2 text-[1rem] text-[#374151]">
                  <label htmlFor="topic-input" className="font-bold">
                    Topic:
                  </label>
                  <input
                    id="topic-input"
                    type="text"
                    value={topic}
                    maxLength={FIELD_LIMITS.topicMax}
                    onChange={(e) => onTopicChange(e.target.value)}
                    className="min-h-[44px] px-3 py-1.5 bg-white border border-[#D1D5DB] rounded-xl text-[#1F2937] font-semibold text-[1rem] focus:outline-none focus:border-[#5B3EE0]"
                  />
                </div>
              </div>
              <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
                Answer these four short questions with notes before writing your
                diary.
              </p>
            </div>

            {/* Feature 2: Optional Mood Sticker Selector */}
            <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-5 sm:p-6 diary-card-shadow space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                  Pick a mood sticker (optional)
                </h2>
                {moodSticker && (
                  <button
                    type="button"
                    onClick={() => onMoodStickerChange(null)}
                    className="min-h-[36px] px-2.5 text-[1rem] font-semibold text-[#4B5563] hover:text-[#1F2937] cursor-pointer"
                  >
                    Clear sticker
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {MOOD_STICKERS.map((sticker) => {
                  const isChosen = moodSticker === sticker.label;
                  return (
                    <button
                      key={sticker.label}
                      type="button"
                      aria-pressed={isChosen}
                      onClick={() =>
                        onMoodStickerChange(isChosen ? null : sticker.label)
                      }
                      className={`min-h-[48px] px-3 py-2.5 rounded-xl border-2 text-[1rem] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        isChosen
                          ? 'bg-[#FEF9C3] border-[#F59E0B] text-[#1F2937]'
                          : 'bg-[#FFFDF9] border-[#E5E7EB] hover:border-[#5B3EE0] text-[#1F2937]'
                      }`}
                    >
                      <span aria-hidden="true" className="text-[1.25rem]">
                        {sticker.emoji}
                      </span>
                      <span>{sticker.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {planPrivacy.hasPrivateInfo && (
              <div
                role="alert"
                className="bg-[#FEF2F2] border-2 border-[#EF4444] rounded-2xl p-5 flex items-start gap-3 text-[#991B1B] text-[1.125rem]"
              >
                <AlertTriangle className="w-6 h-6 shrink-0 text-[#DC2626] mt-0.5" />
                <p className="font-bold">{PRIVACY_WARNING_TEXT}</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {PLAN_QUESTIONS.map((item, idx) => (
                <div
                  key={item.key}
                  className="bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-3"
                >
                  <label htmlFor={`plan-${item.key}`} className="block space-y-1">
                    <span className="text-[1rem] font-bold text-[#5B3EE0]">
                      Question {idx + 1}
                    </span>
                    <span className="block font-display text-[1.25rem] font-bold text-[#1F2937]">
                      {item.question}
                    </span>
                    <span className="block text-[1rem] text-[#4B5563] leading-[1.5]">
                      {item.helper}
                    </span>
                  </label>

                  {/* Related feeling-word chips for Q3 when a mood sticker is chosen */}
                  {item.key === 'feel' && selectedStickerObj && (
                    <div className="space-y-1.5">
                      <span className="block text-[1rem] font-semibold text-[#374151]">
                        Suggested words for {selectedStickerObj.label}:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {selectedStickerObj.relatedWords.map((word) => (
                          <button
                            key={word}
                            type="button"
                            onClick={() => handlePlanFeelingChip(word)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1F2937] hover:bg-[#5B3EE0] text-white text-[1rem] font-bold cursor-pointer transition-colors"
                          >
                            {word}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <textarea
                    id={`plan-${item.key}`}
                    rows={3}
                    maxLength={400}
                    value={planAnswers[item.key]}
                    onChange={(e) => onPlanChange(item.key, e.target.value)}
                    placeholder={item.placeholder}
                    className="w-full p-4 bg-[#FFFDF9] border border-[#D1D5DB] rounded-2xl text-[1.125rem] text-[#1F2937] leading-[1.6] placeholder:text-[#6B7280] focus:bg-white focus:outline-none focus:border-[#5B3EE0] resize-none"
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* STEP 2: DRAFT */}
        {step === 2 && (
          <section className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937] leading-[1.25]">
                Step 2 · Write Your First Draft
              </h1>
              <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
                Write about 5 sentences about this day and tomorrow&apos;s plan.
              </p>
            </div>

            {draftPrivacy.hasPrivateInfo && (
              <div
                role="alert"
                className="bg-[#FEF2F2] border-2 border-[#EF4444] rounded-2xl p-5 flex items-start gap-3 text-[#991B1B] text-[1.125rem]"
              >
                <AlertTriangle className="w-6 h-6 shrink-0 text-[#DC2626] mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">{PRIVACY_WARNING_TEXT}</p>
                  <p className="text-[1rem] text-[#991B1B]">
                    Your text is not sent to the AI while personal information is
                    present.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Main Diary Page (Left) */}
              <div
                className={`${
                  level === 3 ? 'lg:col-span-8' : 'lg:col-span-7'
                } bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-5`}
              >
                {/* Optional Taped Photos at Top of Diary Page */}
                <div className="space-y-3 pb-3 border-b border-[#F3F4F6]">
                  <TapedPhotos
                    photos={photos}
                    editable
                    onRemove={handleRemovePhoto}
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={
                        photos.length >= MAX_PHOTOS_PER_DIARY || processingPhoto
                      }
                      onClick={() => photoInputRef.current?.click()}
                      className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#C4B5FD] bg-[#F3F0FF] hover:bg-[#E7E0FF] disabled:opacity-55 text-[#4C30C9] text-[1rem] font-bold inline-flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <ImagePlus className="w-5 h-5" />
                      <span>
                        {processingPhoto
                          ? 'Preparing photo...'
                          : photos.length >= MAX_PHOTOS_PER_DIARY
                          ? '2 of 2 photos added'
                          : 'Add a photo'}
                      </span>
                    </button>

                    <p className="flex-1 min-w-[220px] text-[1rem] text-[#374151] leading-[1.5]">
                      Photos stay private. Please do not add photos that show
                      other people&apos;s faces, your school name, or your
                      address.
                    </p>
                  </div>

                  {photoError && (
                    <p
                      role="alert"
                      className="text-[1rem] font-semibold text-[#991B1B]"
                    >
                      {photoError}
                    </p>
                  )}
                </div>

                {/* Level 1 ONLY: Direct Fill-in Sentence Frame (No separate writing box) */}
                {level === 1 && (
                  <div className="space-y-4">
                    <div className="bg-[#F3F0FF] border-2 border-[#C4B5FD] rounded-2xl p-5 space-y-5">
                      <div className="text-[1rem] font-extrabold text-[#4C30C9]">
                        Level 1 · Fill in the blanks
                      </div>

                      <div className="space-y-5 text-[1.25rem] text-[#1F2937] leading-[1.6]">
                        {/* Sentence 1: Today was ___. */}
                        <div className="flex flex-wrap items-start gap-2">
                          <span className="min-h-[44px] inline-flex items-center font-bold shrink-0">
                            Today was
                          </span>
                          <div className="inline-flex flex-col max-w-full">
                            <div className="flex items-center gap-1.5 max-w-full">
                              <div className="inline-grid items-center max-w-full">
                                <span
                                  aria-hidden="true"
                                  className="col-start-1 row-start-1 invisible whitespace-pre px-3 py-1.5 text-[1.25rem] min-w-[8ch] max-w-full overflow-hidden"
                                >
                                  {level1Blanks[0] || '___'}
                                </span>
                                <input
                                  type="text"
                                  value={level1Blanks[0]}
                                  onChange={(e) =>
                                    handleUpdateBlank(0, e.target.value)
                                  }
                                  aria-label={level1BlankLabels[0]}
                                  placeholder="___"
                                  className="col-start-1 row-start-1 w-full min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#D1D5DB] focus:border-[#5B3EE0] focus:outline-none text-[1.25rem] text-[#1F2937]"
                                />
                              </div>
                              <span className="font-bold shrink-0">.</span>
                            </div>
                            <span className="text-[1rem] text-[#4B5563] pl-1 pt-1">
                              {level1BlankLabels[0]}
                            </span>
                          </div>
                        </div>

                        {/* Sentence 2: I ___. */}
                        <div className="flex flex-wrap items-start gap-2">
                          <span className="min-h-[44px] inline-flex items-center font-bold shrink-0">
                            I
                          </span>
                          <div className="inline-flex flex-col max-w-full">
                            <div className="flex items-center gap-1.5 max-w-full">
                              <div className="inline-grid items-center max-w-full">
                                <span
                                  aria-hidden="true"
                                  className="col-start-1 row-start-1 invisible whitespace-pre px-3 py-1.5 text-[1.25rem] min-w-[10ch] max-w-full overflow-hidden"
                                >
                                  {level1Blanks[1] || '___'}
                                </span>
                                <input
                                  type="text"
                                  value={level1Blanks[1]}
                                  onChange={(e) =>
                                    handleUpdateBlank(1, e.target.value)
                                  }
                                  aria-label={level1BlankLabels[1]}
                                  placeholder="___"
                                  className="col-start-1 row-start-1 w-full min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#D1D5DB] focus:border-[#5B3EE0] focus:outline-none text-[1.25rem] text-[#1F2937]"
                                />
                              </div>
                              <span className="font-bold shrink-0">.</span>
                            </div>
                            <span className="text-[1rem] text-[#4B5563] pl-1 pt-1">
                              {level1BlankLabels[1]}
                            </span>
                          </div>
                        </div>

                        {/* Sentence 3: [It was | I felt] ___ because ___. */}
                        <div className="flex flex-wrap items-start gap-2.5">
                          <div
                            role="group"
                            aria-label="Choose sentence starter"
                            className="min-h-[44px] inline-flex items-center rounded-xl border-2 border-[#C4B5FD] bg-white p-0.5 shrink-0"
                          >
                            <button
                              type="button"
                              aria-pressed={level1Starter === 'It was'}
                              onClick={() => handleSelectStarter('It was')}
                              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[1rem] font-bold cursor-pointer whitespace-nowrap ${
                                level1Starter === 'It was'
                                  ? 'bg-[#5B3EE0] text-white'
                                  : 'text-[#374151] hover:text-[#1F2937]'
                              }`}
                            >
                              It was
                            </button>
                            <span
                              aria-hidden="true"
                              className="px-1 text-[#9CA3AF] font-bold select-none"
                            >
                              |
                            </span>
                            <button
                              type="button"
                              aria-pressed={level1Starter === 'I felt'}
                              onClick={() => handleSelectStarter('I felt')}
                              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[1rem] font-bold cursor-pointer whitespace-nowrap ${
                                level1Starter === 'I felt'
                                  ? 'bg-[#5B3EE0] text-white'
                                  : 'text-[#374151] hover:text-[#1F2937]'
                              }`}
                            >
                              I felt
                            </button>
                          </div>

                          <div className="inline-flex flex-col max-w-full">
                            <div className="inline-grid items-center max-w-full">
                              <span
                                aria-hidden="true"
                                className="col-start-1 row-start-1 invisible whitespace-pre px-3 py-1.5 text-[1.25rem] min-w-[8ch] max-w-full overflow-hidden"
                              >
                                {level1Blanks[2] || '___'}
                              </span>
                              <input
                                type="text"
                                value={level1Blanks[2]}
                                onChange={(e) =>
                                  handleUpdateBlank(2, e.target.value)
                                }
                                aria-label={level1BlankLabels[2]}
                                placeholder="___"
                                className="col-start-1 row-start-1 w-full min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#D1D5DB] focus:border-[#5B3EE0] focus:outline-none text-[1.25rem] text-[#1F2937]"
                              />
                            </div>
                            <span className="text-[1rem] text-[#4B5563] pl-1 pt-1">
                              {level1BlankLabels[2]}
                            </span>
                          </div>

                          <span className="min-h-[44px] inline-flex items-center font-bold shrink-0">
                            because
                          </span>

                          <div className="inline-flex flex-col max-w-full">
                            <div className="flex items-center gap-1.5 max-w-full">
                              <div className="inline-grid items-center max-w-full">
                                <span
                                  aria-hidden="true"
                                  className="col-start-1 row-start-1 invisible whitespace-pre px-3 py-1.5 text-[1.25rem] min-w-[10ch] max-w-full overflow-hidden"
                                >
                                  {level1Blanks[3] || '___'}
                                </span>
                                <input
                                  type="text"
                                  value={level1Blanks[3]}
                                  onChange={(e) =>
                                    handleUpdateBlank(3, e.target.value)
                                  }
                                  aria-label={level1BlankLabels[3]}
                                  placeholder="___"
                                  className="col-start-1 row-start-1 w-full min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#D1D5DB] focus:border-[#5B3EE0] focus:outline-none text-[1.25rem] text-[#1F2937]"
                                />
                              </div>
                              <span className="font-bold shrink-0">.</span>
                            </div>
                            <span className="text-[1rem] text-[#4B5563] pl-1 pt-1">
                              {level1BlankLabels[3]}
                            </span>
                          </div>
                        </div>

                        {/* Sentence 4: Tomorrow, I will ___. */}
                        <div className="flex flex-wrap items-start gap-2">
                          <span className="min-h-[44px] inline-flex items-center font-bold shrink-0">
                            Tomorrow, I will
                          </span>
                          <div className="inline-flex flex-col max-w-full">
                            <div className="flex items-center gap-1.5 max-w-full">
                              <div className="inline-grid items-center max-w-full">
                                <span
                                  aria-hidden="true"
                                  className="col-start-1 row-start-1 invisible whitespace-pre px-3 py-1.5 text-[1.25rem] min-w-[10ch] max-w-full overflow-hidden"
                                >
                                  {level1Blanks[4] || '___'}
                                </span>
                                <input
                                  type="text"
                                  value={level1Blanks[4]}
                                  onChange={(e) =>
                                    handleUpdateBlank(4, e.target.value)
                                  }
                                  aria-label={level1BlankLabels[4]}
                                  placeholder="___"
                                  className="col-start-1 row-start-1 w-full min-w-0 min-h-[44px] px-3 py-1.5 rounded-xl bg-white border-2 border-[#D1D5DB] focus:border-[#5B3EE0] focus:outline-none text-[1.25rem] text-[#1F2937]"
                                />
                              </div>
                              <span className="font-bold shrink-0">.</span>
                            </div>
                            <span className="text-[1rem] text-[#4B5563] pl-1 pt-1">
                              {level1BlankLabels[4]}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Word and sentence counter kept directly below Level 1 frame */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[1rem] text-[#374151] tabular-nums">
                      <span className="font-semibold">
                        {countWords(firstDraft)} words ·{' '}
                        {countSentences(firstDraft)}{' '}
                        {countSentences(firstDraft) === 1
                          ? 'sentence'
                          : 'sentences'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Level 2 ONLY: Yellow Hint Card */}
                {level === 2 && (
                  <div className="bg-[#FEF9C3] border-2 border-[#F59E0B] rounded-2xl p-5">
                    <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                      <strong className="font-extrabold">Hint:</strong>{' '}
                      today&apos;s mood, activity, feeling, reason,
                      tomorrow&apos;s plan
                    </p>
                  </div>
                )}

                {/* Level 3 ONLY: Completely Free Writing (no frames, no hints, no word ideas) */}
                {level === 3 && (
                  <div className="text-[1rem] font-semibold text-[#374151]">
                    Level 3 · Free writing mode
                  </div>
                )}

                {/* Separate writing box kept ONLY for Level 2 and Level 3 */}
                {(level === 2 || level === 3) && (
                  <div className="space-y-2.5">
                    <label
                      htmlFor="first-draft-input"
                      className="block text-[1rem] font-bold text-[#1F2937]"
                    >
                      Diary writing box
                    </label>
                    <textarea
                      id="first-draft-input"
                      rows={8}
                      maxLength={FIELD_LIMITS.draftMax}
                      value={firstDraft}
                      onChange={(e) => onFirstDraftChange(e.target.value)}
                      placeholder={draftPlaceholder}
                      className="w-full px-4 diary-lined-paper border border-[#D1D5DB] rounded-2xl text-[1.25rem] text-[#1F2937] placeholder:text-[#6B7280] focus:outline-none focus:border-[#5B3EE0]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[1rem] text-[#374151] tabular-nums">
                      <span className="font-semibold">
                        {countWords(firstDraft)} words ·{' '}
                        {countSentences(firstDraft)}{' '}
                        {countSentences(firstDraft) === 1
                          ? 'sentence'
                          : 'sentences'}
                      </span>
                      <span className="text-[0.875rem] text-[#4B5563]">
                        {firstDraft.length} / {FIELD_LIMITS.draftMax}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Word Ideas (Level 1 & 2) + Plan Notes */}
              <aside
                className={`${
                  level === 3 ? 'lg:col-span-4' : 'lg:col-span-5'
                } space-y-5`}
              >
                {(level === 1 || level === 2) && (
                  <WordChipsBar moodSticker={moodSticker} />
                )}

                <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-5 sm:p-6 diary-card-shadow space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                      Your Plan Notes
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowPlanMobile((v) => !v)}
                      className="lg:hidden min-h-[40px] px-3 text-[1rem] font-bold text-[#5B3EE0] cursor-pointer"
                    >
                      {showPlanMobile ? 'Hide' : 'Show'}
                    </button>
                  </div>

                  <div
                    className={`space-y-3 ${
                      showPlanMobile ? 'block' : 'hidden lg:block'
                    }`}
                  >
                    {!hasPlanNotes ? (
                      <p className="text-[1rem] text-[#4B5563] leading-[1.6]">
                        You can tap Back anytime to jot down notes in Step 1.
                      </p>
                    ) : (
                      PLAN_QUESTIONS.map((q) => {
                        const val = planAnswers[q.key].trim();
                        if (!val) return null;
                        return (
                          <div
                            key={q.key}
                            className="bg-[#FFFDF9] border border-[#E5E7EB] rounded-2xl p-4 space-y-1"
                          >
                            <div className="text-[1rem] font-bold text-[#374151]">
                              {q.question}
                            </div>
                            <div className="text-[1rem] text-[#1F2937] leading-[1.6]">
                              {val}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </section>
        )}

        {/* STEP 3: HINT */}
        {step === 3 && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937] leading-[1.25]">
                  Step 3 · Diary Partner Hint
                </h1>
                <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
                  Read the highlighted sentence and Diary Partner&apos;s question.
                </p>
              </div>
              <span className="text-[0.875rem] font-medium text-[#4B5563]">
                {AI_DISCLAIMER_TEXT}
              </span>
            </div>

            {loadingHint ? (
              <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-8 diary-card-shadow text-center space-y-2">
                <p className="text-[1.125rem] font-bold text-[#1F2937]">
                  Diary Partner is reading your diary...
                </p>
                <p className="text-[1rem] text-[#4B5563]">
                  Preparing one helpful hint for you.
                </p>
              </div>
            ) : hintData ? (
              (() => {
                const isNoError = Boolean(
                  hintData.noErrors || hintData.errorCategory === 'none'
                );
                const currentHint =
                  (!isNoError && hintData.ladder?.[activeHintView]) || {
                    praise: hintData.praise,
                    fix: hintData.fix,
                    question: hintData.question,
                    koreanHelp: hintData.koreanHelp,
                    examplePattern: hintData.examplePattern,
                  };
                const rawExample = (
                  hintData.ladder?.[3]?.examplePattern ||
                  currentHint.examplePattern ||
                  hintData.examplePattern ||
                  ''
                ).trim();
                const currentExample =
                  rawExample || 'Yesterday was a great day.';
                const currentExampleKo = (
                  hintData.ladder?.[3]?.koreanHelp?.exampleKo ||
                  currentHint.koreanHelp.exampleKo ||
                  '이 예시 문장의 문법 패턴을 내 문장에 자연스럽게 적용해 보세요.'
                ).trim();

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Highlighted Draft */}
                    <div className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-5">
                      <div className="flex items-center justify-between gap-2 border-b border-[#F3F4F6] pb-3">
                        <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                          Your Draft
                        </h2>
                        {isNoError ? (
                          <span className="text-[1rem] text-[#135D47] font-bold">
                            Looks great!
                          </span>
                        ) : (
                          <span className="text-[1rem] text-[#B45309] font-bold">
                            Focus here
                          </span>
                        )}
                      </div>
                      <HighlightedDraft
                        draft={firstDraft}
                        highlightedSentence={
                          isNoError ? '' : hintData.highlightedSentence
                        }
                      />

                      {/* Level-gated Timeline Guide */}
                      <TimelineWidget level={level} timeline={hintData.timeline} />
                    </div>

                    {/* AI Coach Feedback Card */}
                    <div className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F3F4F6] pb-3">
                        <div className="space-y-0.5">
                          <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                            Diary Partner
                          </h2>
                          <p className="text-[1rem] text-[#4B5563] tabular-nums">
                            {isNoError ? 'All clear' : `Hint ${activeHintView} of 3`}
                            {hintData.usedFallback ? ' · Prepared coach hint' : ''}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowKoreanHelp((v) => !v)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl border-2 text-[1rem] font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                            showKoreanHelp
                              ? 'bg-[#5B3EE0] border-[#5B3EE0] text-white'
                              : 'bg-[#FFFDF9] border-[#D1D5DB] text-[#1F2937] hover:bg-[#F3F0FF] hover:border-[#5B3EE0]'
                          }`}
                        >
                          <Languages className="w-4 h-4" />
                          <span>한국어 도움</span>
                        </button>
                      </div>

                      {/* Unlocked Hint Switcher (only shows hints already opened when there is an error) */}
                      {!isNoError && hintsUsed > 1 && (
                        <div
                          role="group"
                          aria-label="Opened hints"
                          className="flex flex-wrap items-center gap-2"
                        >
                          {([1, 2, 3] as const)
                            .filter((n) => n <= hintsUsed)
                            .map((n) => (
                              <button
                                key={n}
                                type="button"
                                aria-pressed={activeHintView === n}
                                onClick={() => onSelectHintView(n)}
                                className={`min-h-[38px] px-3.5 py-1 rounded-xl border text-[1rem] font-bold cursor-pointer transition-colors ${
                                  activeHintView === n
                                    ? 'bg-[#5B3EE0] border-[#5B3EE0] text-white'
                                    : 'bg-[#FFFDF9] border-[#D1D5DB] text-[#374151] hover:border-[#5B3EE0]'
                                }`}
                              >
                                Hint {n}
                              </button>
                            ))}
                        </div>
                      )}

                      {/* Praise / Fix / Question */}
                      <div className="space-y-4">
                        <div className="bg-[#DFF4EB] border border-[#9FDAC2] rounded-2xl p-4 space-y-1.5">
                          <div className="text-[1rem] font-extrabold text-[#135D47]">
                            Praise
                          </div>
                          <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                            {currentHint.praise}
                          </p>
                          {showKoreanHelp && (
                            <p className="text-[1rem] text-[#135D47] pt-2 border-t border-[#9FDAC2] leading-[1.6]">
                              {currentHint.koreanHelp.praiseKo}
                            </p>
                          )}
                        </div>

                        <div className="bg-[#FEF9C3] border border-[#F59E0B] rounded-2xl p-4 space-y-1.5">
                          <div className="text-[1rem] font-extrabold text-[#92400E]">
                            Fix
                          </div>
                          <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                            {currentHint.fix}
                          </p>
                          {showKoreanHelp && (
                            <p className="text-[1rem] text-[#78350F] pt-2 border-t border-[#FCD34D] leading-[1.6]">
                              {currentHint.koreanHelp.fixKo}
                            </p>
                          )}
                        </div>

                        <div className="bg-[#F3F0FF] border border-[#C4B5FD] rounded-2xl p-4 space-y-1.5">
                          <div className="text-[1rem] font-extrabold text-[#4C30C9]">
                            Question
                          </div>
                          <p className="text-[1.125rem] text-[#1F2937] font-semibold leading-[1.6]">
                            {currentHint.question}
                          </p>
                          {showKoreanHelp && (
                            <p className="text-[1rem] text-[#4C30C9] pt-2 border-t border-[#C4B5FD] leading-[1.6]">
                              {currentHint.koreanHelp.questionKo}
                            </p>
                          )}
                        </div>

                        {/* Hint 3: Same-pattern different-sentence example (never shown for error-free drafts) */}
                        {!isNoError && activeHintView === 3 && (
                          <div className="bg-[#FFFBEB] border-2 border-[#F59E0B] rounded-2xl p-4 space-y-2">
                            <div className="text-[1rem] font-extrabold text-[#92400E]">
                              Example Pattern
                            </div>
                            <p className="text-[1.125rem] text-[#1F2937] font-semibold leading-[1.6]">
                              &ldquo;{currentExample}&rdquo;
                            </p>
                            {showKoreanHelp && (
                              <p className="text-[1rem] text-[#78350F] pt-2 border-t border-[#FCD34D] leading-[1.6]">
                                {currentExampleKo}
                              </p>
                            )}
                          </div>
                        )}

                        {!isNoError && hintData.isUncertain && activeHintView >= 2 && (
                          <p className="text-[1rem] text-[#374151] bg-[#F9FAFB] border border-[#E5E7EB] rounded-xl px-4 py-3 leading-[1.6]">
                            Tip: If you are unsure about a word, check your English
                            dictionary or textbook.
                          </p>
                        )}
                      </div>

                      {/* Hint Ladder Progression + Disclaimer */}
                      <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#F3F4F6]">
                        {isNoError ? (
                          <span className="text-[1rem] text-[#374151] font-medium">
                            Tap Next to add a detail or keep your draft as it is.
                          </span>
                        ) : hintsUsed < 3 ? (
                          <button
                            type="button"
                            onClick={onRequestMoreHint}
                            className="min-h-[48px] px-5 py-2.5 rounded-xl border-2 border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] hover:border-[#5B3EE0] text-[1rem] font-bold text-[#1F2937] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                          >
                            <HelpCircle className="w-5 h-5 text-[#5B3EE0]" />
                            <span>
                              {hintsUsed === 1
                                ? 'Need Hint 2?'
                                : 'Need Hint 3 (pattern example)?'}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[1rem] text-[#374151] font-medium">
                            Now try rewriting the highlighted part in Step 4!
                          </span>
                        )}
                        <span className="text-[0.875rem] text-[#4B5563]">
                          {AI_DISCLAIMER_TEXT}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : null}
          </section>
        )}

        {/* STEP 4: REWRITE */}
        {step === 4 && (() => {
          const isNoError = Boolean(
            hintData?.noErrors || hintData?.errorCategory === 'none'
          );
          return (
          <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937] leading-[1.25]">
                  Step 4 · Rewrite Yourself
                </h1>
                <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
                  {isNoError
                    ? 'You can add one more detail or keep your draft as it is.'
                    : 'Fix the highlighted part in your own words. You can go Back for another hint if needed.'}
                </p>
              </div>
              <span className="text-[0.875rem] font-medium text-[#4B5563]">
                {AI_DISCLAIMER_TEXT}
              </span>
            </div>

            {rewritePrivacy.hasPrivateInfo && (
              <div
                role="alert"
                className="bg-[#FEF2F2] border-2 border-[#EF4444] rounded-2xl p-5 flex items-start gap-3 text-[#991B1B] text-[1.125rem]"
              >
                <AlertTriangle className="w-6 h-6 shrink-0 text-[#DC2626] mt-0.5" />
                <p className="font-bold">{PRIVACY_WARNING_TEXT}</p>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Highlighted Reference Stays Visible (no highlight if error-free) */}
              <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-4">
                <h2 className="font-display text-[1.25rem] font-bold text-[#1F2937]">
                  {isNoError ? 'Your Draft' : 'Highlight Reference'}
                </h2>
                <HighlightedDraft
                  draft={firstDraft}
                  highlightedSentence={
                    isNoError ? '' : hintData?.highlightedSentence || ''
                  }
                />
                {hintData && (
                  <div className="bg-[#F3F0FF] border border-[#C4B5FD] rounded-2xl p-4 space-y-1">
                    <div className="text-[1rem] font-bold text-[#4C30C9]">
                      Coach Question
                    </div>
                    <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                      {hintData.question}
                    </p>
                  </div>
                )}
              </div>

              {/* Lined Notebook Paper Rewrite Box */}
              <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-3">
                <label
                  htmlFor="rewrite-input"
                  className="block font-display text-[1.25rem] font-bold text-[#1F2937]"
                >
                  Your Rewritten Diary
                </label>
                <textarea
                  id="rewrite-input"
                  rows={8}
                  maxLength={FIELD_LIMITS.draftMax}
                  value={rewrittenDraft}
                  onChange={(e) => onRewrittenDraftChange(e.target.value)}
                  className="w-full px-4 diary-lined-paper border border-[#D1D5DB] rounded-2xl text-[1.25rem] text-[#1F2937] focus:outline-none focus:border-[#5B3EE0]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[1rem] text-[#374151] tabular-nums">
                  <span className="font-semibold">
                    {countWords(rewrittenDraft)} words ·{' '}
                    {countSentences(rewrittenDraft)}{' '}
                    {countSentences(rewrittenDraft) === 1
                      ? 'sentence'
                      : 'sentences'}
                  </span>
                  <span className="text-[0.875rem] text-[#4B5563]">
                    {rewrittenDraft.length} / {FIELD_LIMITS.draftMax}
                  </span>
                </div>
              </div>
            </div>
          </section>
          );
        })()}

        {/* STEP 5: FINISH */}
        {step === 5 && (
          <section className="space-y-6">
            <div className="space-y-2">
              <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937] leading-[1.25]">
                Step 5 · Compare &amp; Save
              </h1>
              <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
                Compare your first draft and final diary, then note what you
                changed.
              </p>
            </div>

            {/* Coach Evaluation & Level Progression Result */}
            {evalData && (
              <div className="bg-[#DFF4EB] border border-[#9FDAC2] rounded-[20px] p-6 diary-card-shadow flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[#135D47] font-bold text-[1.125rem]">
                    <Sparkles className="w-5 h-5" />
                    <span>{evalData.encouragement}</span>
                  </div>
                  <p className="text-[1rem] text-[#135D47]">
                    {evalData.encouragementKo}
                  </p>
                </div>
                <div className="text-[1rem] font-bold text-[#135D47] bg-white border border-[#9FDAC2] rounded-xl px-4 py-2 tabular-nums">
                  {evalData.nextLevel > level
                    ? `Level up! Next diary: Level ${evalData.nextLevel}`
                    : evalData.nextLevel < level
                    ? `Extra support next time: Level ${evalData.nextLevel}`
                    : `Next diary: Level ${evalData.nextLevel}`}
                </div>
              </div>
            )}

            {/* Side-by-Side Before / After */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-2.5">
                <h2 className="font-display text-[1.25rem] font-bold text-[#4B5563]">
                  Before (First Draft)
                </h2>
                <p className="text-[1.125rem] text-[#374151] leading-[1.6] whitespace-pre-wrap">
                  {firstDraft}
                </p>
              </div>

              <div className="bg-white border-2 border-[#6EE7B7] rounded-[20px] p-6 diary-card-shadow space-y-3">
                <h2 className="font-display text-[1.25rem] font-bold text-[#135D47]">
                  After (Final Diary)
                </h2>
                {photos.length > 0 && (
                  <TapedPhotos
                    photos={photos}
                    deviceOnly={savedSuccess && photosDeviceOnly}
                  />
                )}
                <p className="text-[1.125rem] text-[#1F2937] leading-[1.6] whitespace-pre-wrap">
                  {rewrittenDraft}
                </p>
              </div>
            </div>

            {/* Reflection + AI Help Transparency + Sample */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-3">
                <label
                  htmlFor="what-i-changed"
                  className="block font-display text-[1.25rem] font-bold text-[#1F2937]"
                >
                  What I changed
                </label>
                <textarea
                  id="what-i-changed"
                  rows={3}
                  maxLength={FIELD_LIMITS.whatIChangedMax}
                  value={whatIChanged}
                  onChange={(e) => onWhatIChangedChange(e.target.value)}
                  placeholder={
                    hintData?.noErrors || hintData?.errorCategory === 'none'
                      ? 'e.g., My draft had no big problems, or I added one more detail.'
                      : 'e.g., I changed "is" to "was" because the test was in the past.'
                  }
                  className="w-full p-4 bg-[#FFFDF9] border border-[#D1D5DB] rounded-2xl text-[1.125rem] text-[#1F2937] leading-[1.6] placeholder:text-[#6B7280] focus:bg-white focus:outline-none focus:border-[#5B3EE0]"
                />
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-1.5">
                  <div className="text-[1rem] font-bold text-[#4B5563]">
                    AI helped me with
                  </div>
                  <p className="text-[1.125rem] font-bold text-[#1F2937] tabular-nums">
                    Level {level} ·{' '}
                    {hintData?.noErrors || hintData?.errorCategory === 'none'
                      ? 'No errors found (0 hints)'
                      : `${hintsUsed} ${hintsUsed === 1 ? 'hint' : 'hints'} used`}
                  </p>
                </div>

                {/* "See a sample" ONLY on Step 5 */}
                <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowSample((v) => !v)}
                    className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border-2 border-[#D1D5DB] bg-white hover:bg-[#F3F0FF] hover:border-[#5B3EE0] text-[#1F2937] text-[1rem] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Eye className="w-5 h-5 text-[#5B3EE0]" />
                    <span>{showSample ? 'Hide sample' : 'See a sample'}</span>
                  </button>

                  {showSample && (
                    <div className="bg-[#FFFDF9] border border-[#E5E7EB] rounded-2xl p-4 space-y-2">
                      <div className="text-[1rem] font-bold text-[#374151]">
                        Sample Diary (A2)
                      </div>
                      <p className="text-[1.125rem] text-[#1F2937] leading-[1.6]">
                        {SAMPLE_PARAGRAPH}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Save Area with Teacher Notice */}
            <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-4">
              {saveError && (
                <p
                  role="alert"
                  className="text-[1rem] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3"
                >
                  {saveError}
                </p>
              )}

              {savedSuccess ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 text-[#135D47] font-bold text-[1.125rem]">
                    <CheckCircle2 className="w-6 h-6 text-[#10B981]" />
                    <span>Diary saved to My Records!</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={onOpenRecords}
                      className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#DFF4EB] hover:bg-[#CCEEDF] border border-[#9FDAC2] text-[#135D47] text-[1rem] font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <BookOpenCheck className="w-5 h-5" />
                      <span>My Records</span>
                    </button>
                    <button
                      type="button"
                      onClick={onStartNewDiary}
                      className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#5B3EE0] hover:bg-[#4C30C9] text-white text-[1rem] font-bold cursor-pointer"
                    >
                      Write Another Diary
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-[1rem] text-[#374151] font-semibold">
                    {SAVE_TEACHER_NOTICE}
                  </p>

                  {isSignedIn ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={onSave}
                      className="w-full sm:w-auto min-h-[52px] px-7 py-3 rounded-2xl bg-[#5B3EE0] hover:bg-[#4C30C9] text-white text-[1.125rem] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-5 h-5" />
                      <span>{saving ? 'Saving...' : 'Save'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onLogin}
                      className="w-full sm:w-auto min-h-[52px] px-7 py-3 rounded-2xl bg-[#5B3EE0] hover:bg-[#4C30C9] text-white text-[1.125rem] font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <LogIn className="w-5 h-5" />
                      <span>Log in with Google to Save</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Bottom Sticky Navigation Bar (Large Back Left, Large Next Right) */}
      <footer className="sticky bottom-0 z-20 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E5E7EB]">
        <div className="max-w-[960px] mx-auto px-5 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[48px] sm:min-h-[52px] px-6 sm:px-8 rounded-2xl border-2 border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] active:scale-[0.98] text-[#1F2937] text-[1rem] sm:text-[1.125rem] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Back</span>
          </button>

          {step < 5 ? (
            <button
              type="button"
              disabled={!canGoNext}
              onClick={onNext}
              className="min-h-[48px] sm:min-h-[52px] px-7 sm:px-9 rounded-2xl bg-[#5B3EE0] hover:bg-[#4C30C9] active:scale-[0.98] disabled:bg-[#E5E7EB] disabled:text-[#6B7280] text-white text-[1rem] sm:text-[1.125rem] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <span>
                {loadingHint
                  ? 'Getting Hint...'
                  : loadingEval
                  ? 'Checking...'
                  : 'Next'}
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={
                savedSuccess ? onOpenRecords : isSignedIn ? onSave : onLogin
              }
              disabled={saving}
              className="min-h-[48px] sm:min-h-[52px] px-7 sm:px-9 rounded-2xl bg-[#5B3EE0] hover:bg-[#4C30C9] active:scale-[0.98] text-white text-[1rem] sm:text-[1.125rem] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              <span>
                {savedSuccess
                  ? 'My Records'
                  : saving
                  ? 'Saving...'
                  : isSignedIn
                  ? 'Save'
                  : 'Log in to Save'}
              </span>
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
