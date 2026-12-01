export type ScaffoldingLevel = 1 | 2 | 3;

export type WritingStep = 1 | 2 | 3 | 4 | 5;

export type AppView = 'start' | 'write' | 'records' | 'notebook' | 'teacher';

export type TimelineCategory = 'past' | 'today' | 'future';

export type Level1Starter = 'It was' | 'I felt';

export type MoodStickerLabel =
  | 'Happy'
  | 'Excited'
  | 'Proud'
  | 'Calm'
  | 'Tired'
  | 'Stressed'
  | 'Sad'
  | 'Angry';

export interface PlanAnswers {
  day: string;
  did: string;
  feel: string;
  tomorrow: string;
}

export interface KoreanHelp {
  praiseKo: string;
  fixKo: string;
  questionKo: string;
  exampleKo?: string;
}

export type HintErrorCategory =
  | 'meaning_or_missing_core'
  | 'missing_small_word'
  | 'grammar'
  | 'word_choice'
  | 'spelling'
  | 'none';

export interface SingleHintStep {
  praise: string;
  fix: string;
  question: string;
  koreanHelp: KoreanHelp;
  examplePattern?: string;
}

export interface CoachHintResponse {
  highlightedSentence: string;
  timeline: TimelineCategory;
  errorCategory?: HintErrorCategory;
  noErrors?: boolean;
  praise: string;
  fix: string;
  question: string;
  koreanHelp: KoreanHelp;
  examplePattern: string;
  ladder?: {
    1: SingleHintStep;
    2: SingleHintStep;
    3: SingleHintStep;
  };
  isUncertain: boolean;
  usedFallback?: boolean;
}

export interface EvaluateRewriteResponse {
  fixed: boolean;
  encouragement: string;
  encouragementKo: string;
  nextLevel: ScaffoldingLevel;
  usedFallback?: boolean;
}

export interface DiaryRecord {
  id: string;
  userId: string;
  studentName: string;
  date: string;
  topic: string;
  level: ScaffoldingLevel;
  nextLevel: ScaffoldingLevel;
  hintsUsed: number;
  firstDraft: string;
  finalDiary: string;
  whatIChanged: string;
  moodSticker?: string;
  photos?: string[];
  photosDeviceOnly?: boolean;
  createdAtMillis: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  currentLevel: ScaffoldingLevel;
}
