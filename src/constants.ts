import type { MoodStickerLabel } from './types';

export const TEACHER_EMAIL = 'dailylifehj@gmail.com';

export const PRIVACY_WARNING_TEXT =
  'Please do not write your real name, school, phone number, or address. Rewrite without them.';

export const START_PRIVACY_NOTICE =
  'Please do not write your name, school, phone number, or address. Your teacher can read saved diaries.';

export const SAVE_TEACHER_NOTICE = 'Your teacher can read saved diaries.';

export const AI_DISCLAIMER_TEXT = 'AI can be wrong.';

export const SAMPLE_PARAGRAPH =
  'Today was a wonderful day. After school, I went to a cafe with my best friend. We ate chocolate cake and talked about our favorite music. I felt really happy because I could relax. Tomorrow, I am going to finish my math homework early.';

export const LEVEL_1_FRAME =
  'Today was ___. I ___. I felt ___ because ___. Tomorrow, I will ___.';

export function getLevel1BlankLabels(starter: 'It was' | 'I felt'): readonly [
  string,
  string,
  string,
  string,
  string,
] {
  return [
    'type of day',
    'what I did (past)',
    starter === 'It was' ? 'how it was' : 'feeling',
    'reason',
    "tomorrow's plan",
  ];
}

export const LEVEL_2_HINT_TEXT =
  "Hint: today's mood, activity, feeling, reason, tomorrow's plan";

export interface MoodStickerOption {
  label: MoodStickerLabel;
  emoji: string;
  relatedWords: string[];
}

export const MOOD_STICKERS: MoodStickerOption[] = [
  { label: 'Happy', emoji: '😊', relatedWords: ['happy', 'cheerful', 'glad'] },
  { label: 'Excited', emoji: '🤩', relatedWords: ['excited', 'thrilled', 'eager'] },
  { label: 'Proud', emoji: '😎', relatedWords: ['proud', 'confident', 'pleased'] },
  { label: 'Calm', emoji: '😌', relatedWords: ['calm', 'relaxed', 'peaceful'] },
  { label: 'Tired', emoji: '😴', relatedWords: ['tired', 'sleepy', 'exhausted'] },
  { label: 'Stressed', emoji: '😣', relatedWords: ['stressed', 'worried', 'nervous'] },
  { label: 'Sad', emoji: '😢', relatedWords: ['sad', 'down', 'upset'] },
  { label: 'Angry', emoji: '😠', relatedWords: ['angry', 'annoyed', 'frustrated'] },
];

export interface WordChipTab {
  id: 'day' | 'when' | 'doing' | 'feelings' | 'linking' | 'tomorrow';
  label: string;
  chips: string[];
}

export const WORD_CHIP_TABS: WordChipTab[] = [
  {
    id: 'day',
    label: 'Day',
    chips: ['busy', 'fun', 'quiet', 'boring', 'special', 'long', 'hard', 'interesting'],
  },
  {
    id: 'when',
    label: 'When',
    chips: [
      'this morning',
      'at lunch',
      'after school',
      'in the afternoon',
      'in the evening',
      'last night',
    ],
  },
  {
    id: 'doing',
    label: 'Doing',
    chips: [
      'study',
      'play',
      'meet',
      'eat',
      'watch',
      'go to',
      'have',
      'practice',
      'at home',
      'at the library',
      'with my friends',
      'with my family',
    ],
  },
  {
    id: 'feelings',
    label: 'Feelings',
    chips: [
      'happy',
      'tired',
      'excited',
      'proud',
      'nervous',
      'stressed',
      'relaxed',
      'bored',
    ],
  },
  {
    id: 'linking',
    label: 'Linking',
    chips: ['because', 'but', 'so', 'and', 'then', 'after that'],
  },
  {
    id: 'tomorrow',
    label: 'Tomorrow',
    chips: [
      'tomorrow',
      'tomorrow morning',
      'after school tomorrow',
      'this weekend',
      'will',
      'be going to',
    ],
  },
];

export const LEVEL_OPTIONS = [
  {
    level: 1 as const,
    title: 'Level 1',
    subtitle: 'Beginner · Sentence Frames',
    description: 'Sentence frames with labeled blanks, word chips, and timeline guide.',
  },
  {
    level: 2 as const,
    title: 'Level 2',
    subtitle: 'Intermediate · Keyword Hints',
    description: 'Keyword hints, word chips, and optional timeline guide (no sentence frames).',
  },
  {
    level: 3 as const,
    title: 'Level 3',
    subtitle: 'Advanced · Free Writing',
    description: 'Clean diary writing box with no sentence frames, chips, or timeline.',
  },
] as const;

export const STEP_INFO = [
  { step: 1 as const, label: 'Plan', labelKo: '계획하기' },
  { step: 2 as const, label: 'Draft', labelKo: '초고 쓰기' },
  { step: 3 as const, label: 'Hint', labelKo: 'AI 힌트' },
  { step: 4 as const, label: 'Rewrite', labelKo: '고쳐 쓰기' },
  { step: 5 as const, label: 'Finish', labelKo: '완성 및 저장' },
];

export const PLAN_QUESTIONS = [
  {
    key: 'day' as const,
    question: 'Describe your day.',
    helper: 'How was today? (busy, fun, tiring, peaceful...)',
    placeholder: 'e.g., busy and exciting',
  },
  {
    key: 'did' as const,
    question: 'What did you do?',
    helper: 'Use past tense verbs (went, studied, watched, ate...)',
    placeholder: 'e.g., had a math test and studied at the library',
  },
  {
    key: 'feel' as const,
    question: 'How did you feel?',
    helper: 'Share your feeling and reason with "because"',
    placeholder: 'e.g., tired, but happy because it was easy',
  },
  {
    key: 'tomorrow' as const,
    question: 'What is your plan for tomorrow?',
    helper: 'Use future words ("will" or "be going to")',
    placeholder: 'e.g., I will go to bed early',
  },
];

// Volumetric bounds synchronized with firebase-blueprint.json
export const FIELD_LIMITS = {
  displayNameMax: 120,
  topicMax: 120,
  draftMax: 3000,
  whatIChangedMax: 1000,
} as const;
