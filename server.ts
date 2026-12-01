import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const PRIVACY_WARNING_TEXT =
  'Please do not write your real name, school, phone number, or address. Rewrite without them.';

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const PHONE_PATTERNS = [
  /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/,
  /\b0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}\b/,
  /\b\d{3}[-.\s]\d{3,4}[-.\s]\d{4}\b/,
  /\b(?:my\s+phone(?:\s+number)?|phone\s+number|call\s+me\s+at)\b/i,
  /전화번호|핸드폰\s*번호/,
];

const NAME_PATTERNS = [
  /\bmy\s+name\s+is\b/i,
  /\bi(?:'m|\s+am)\s+called\b/i,
  /\b(?:i\s+am|i'm)\s+(?:kim|lee|park|choi|jung|kang|cho|yoon|jang|lim|han|oh|seo|shin|kwon|hwang|ahn|song|jeon|hong|yoo|ko|moon|yang|son|bae|baek|heo|nam|noh|sim|ha|kwak|sung|cha|ju)\s+[a-z]{2,}\b/i,
  /\b(?:이름은|제\s*이름)\b/,
  /[가-힣]{2,4}(?:입니다|이에요|예요)/,
];

const SCHOOL_PATTERNS = [
  /\b(?!(?:a|the|my|our|this|that|to|at|in|from|after|before|every|next|last|high|middle|elementary)\b)[a-zA-Z0-9-]+\s+(?:middle|high|elementary)\s+school\b/i,
  /\b(?:my\s+school\s+is|school\s+name\s+is|i\s+attend|i\s+go\s+to\s+[a-z]+\s+school)\b/i,
  /\b(?:at|to|in|from)\s+(?!(?:a|the|my|our|this|that|high|middle|elementary|art|music|cram|summer|night|sunday|after)\b)[A-Z][a-zA-Z]{2,}\s+school\b/,
  /[가-힣]+(?:초등학교|중학교|고등학교)/,
];

const ADDRESS_PATTERNS = [
  /\b(?:i\s+live\s+in|i\s+live\s+at|my\s+address\s+is|live\s+near)\b/i,
  /\b[a-zA-Z]{2,}-(?:dong|gu|si|gun|eup|myeon|ro|gil)\b/i,
  /\b\d{1,4}\s+[a-zA-Z]{2,}\s+(?:street|st|avenue|ave|road|rd|apt|apartment)\b/i,
  /[가-힣]{2,}(?:동|구|시|로|길)\s*\d*/,
];

function containsPrivateInfo(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  return (
    PHONE_PATTERNS.some((re) => re.test(value)) ||
    NAME_PATTERNS.some((re) => re.test(value)) ||
    SCHOOL_PATTERNS.some((re) => re.test(value)) ||
    ADDRESS_PATTERNS.some((re) => re.test(value))
  );
}

function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+[.!?]?/g);
  if (!matches) return [text.trim()].filter(Boolean);
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

function sanitizeCoachText(text: string): string {
  return text
    .replace(/\bwrong\b/gi, 'unclear')
    .replace(/\bbad\b/gi, 'tricky')
    .replace(/\bmistake\b/gi, 'spot to polish')
    .replace(/\berror\b/gi, 'spot')
    .trim();
}

function limitEmojis(
  praise: string,
  fix: string,
  question: string
): { praise: string; fix: string; question: string } {
  const emojiRegex = /\p{Extended_Pictographic}/gu;
  let usedOne = false;
  const stripExtra = (s: string) =>
    s
      .replace(emojiRegex, (match) => {
        if (!usedOne) {
          usedOne = true;
          return match;
        }
        return '';
      })
      .replace(/\s{2,}/g, ' ')
      .trim();

  return {
    praise: stripExtra(praise),
    fix: stripExtra(fix),
    question: stripExtra(question),
  };
}

function ensureQuestionEndsWithMark(q: string): string {
  const trimmed = q.trim();
  if (!trimmed) return 'Can you check this sentence?';
  return trimmed.endsWith('?') ? trimmed : `${trimmed.replace(/[.!]+$/, '')}?`;
}

function findBestSentenceMatch(draft: string, candidate: string): string {
  const trimmedCandidate = candidate.trim();
  if (trimmedCandidate && draft.includes(trimmedCandidate)) {
    return trimmedCandidate;
  }
  const sentences = splitSentences(draft);
  if (sentences.length === 0) return draft.trim();

  const lowerCandidate = trimmedCandidate.toLowerCase();
  const matched = sentences.find(
    (s) =>
      s.toLowerCase().includes(lowerCandidate) ||
      lowerCandidate.includes(s.toLowerCase())
  );
  return matched || sentences[0];
}

function detectTimeline(sentence: string): 'past' | 'today' | 'future' {
  const lower = sentence.toLowerCase();
  if (/\b(tomorrow|will|going to|next week)\b/.test(lower)) {
    return 'future';
  }
  if (/\b(yesterday|last|ago|was|were|had|went|felt|ate|studied|watched|played)\b/.test(lower)) {
    return 'past';
  }
  return 'today';
}

interface KoreanHelp {
  praiseKo: string;
  fixKo: string;
  questionKo: string;
  exampleKo?: string;
}

interface SingleHintStep {
  praise: string;
  fix: string;
  question: string;
  koreanHelp: KoreanHelp;
  examplePattern?: string;
}

type HintErrorCategory =
  | 'meaning_or_missing_core'
  | 'missing_small_word'
  | 'grammar'
  | 'word_choice'
  | 'spelling'
  | 'none';

interface HintPayload {
  highlightedSentence: string;
  timeline: 'past' | 'today' | 'future';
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

type FallbackIssueType =
  | 'missing_object'
  | 'missing_article'
  | 'missing_preposition'
  | 'uncountable_noun'
  | 'missing_verb'
  | 'word_order'
  | 'past_tense'
  | 'future_tense'
  | 'spelling'
  | 'general';

interface FallbackDetection {
  type: FallbackIssueType;
  snippet?: string;
}

function analyzeSentenceForFallback(s: string): FallbackDetection | null {
  const missingObjMatch = s.match(
    /\b(watched|played|ate|read|bought|visited|saw|made)\s+(with|at|in|on|to|because|and)\b/i
  );
  if (missingObjMatch) {
    return { type: 'missing_object', snippet: missingObjMatch[1] };
  }

  const missingPrepMatch = s.match(
    /\b(?:(went|go|walked|walk)\s+(school|park|library|cafe|hospital|store|church|bed|work)|(listened|listen)\s+(music|songs?|radio|my|the|a)|(talked|talk)\s+(?:my|the|her|his|a)\s+(?:friend|friends|mom|dad|teacher|sister|brother)|(waited|wait)\s+(?:my|the|a)\s+(?:friend|bus|train|teacher)|(arrived|arrive)\s+(school|the\s+park|the\s+station|korea|seoul)|(a\s+lot)\s+(?:homework|fun|friends|time|people|books|things))\b/i
  );
  if (missingPrepMatch) {
    const verb =
      missingPrepMatch[1] ||
      missingPrepMatch[3] ||
      missingPrepMatch[5] ||
      missingPrepMatch[7] ||
      missingPrepMatch[9] ||
      missingPrepMatch[11];
    return { type: 'missing_preposition', snippet: verb };
  }

  const missingArticleMatch = s.match(
    /\b(?:was|is|had|have|saw|see|watched|watch|bought|buy|ate|eat|made|make)\s+((?:math|english|science|busy|fun|great|good|bad|nice|hard|long|quiet|special|big|new|small)\s+(?:day|test|exam|movie|book|game|apple|sandwich|present|gift|time))\b/i
  );
  if (missingArticleMatch) {
    return { type: 'missing_article', snippet: missingArticleMatch[1] };
  }

  const singleNounMissingArticle = s.match(
    /\b(?:had|have|saw|see|watched|watch|bought|buy|ate|eat|made|make)\s+(test|exam|movie|book|sandwich|present|gift|mistake)\b/i
  );
  if (singleNounMissingArticle) {
    return { type: 'missing_article', snippet: singleNounMissingArticle[1] };
  }

  const uncountableMatch = s.match(
    /\b(?:many|much|a\s+lot\s+of|some|no|more)?\s*(homeworks|informations|advices|musics|breads|waters)\b/i
  );
  if (uncountableMatch) {
    return { type: 'uncountable_noun', snippet: uncountableMatch[1] };
  }

  if (
    /^\s*(?:i|it|today)\s+(?:happy|tired|sad|excited|busy|fun|good|great|hard|hungry|sleepy|angry|proud|bored|interesting)\b/i.test(
      s
    )
  ) {
    return { type: 'missing_verb' };
  }

  const wordOrderMatch = s.match(/\b(very\s+(?:like|love|enjoy|want|miss|hate))\b/i);
  if (wordOrderMatch) {
    return { type: 'word_order', snippet: wordOrderMatch[1] };
  }

  if (/\btomorrow\b/i.test(s) && !/\b(will|'ll|going\s+to|gonna)\b/i.test(s)) {
    return { type: 'future_tense' };
  }

  const hasPastTimeWord = /\b(yesterday|last\s+night|this\s+morning|after\s+school|earlier|ago)\b/i.test(
    s
  );
  const strippedInfinitives = s
    .replace(/\b(?:to|will|did\s+not|didn't|did|can|could|would|should)\s+[a-z]+\b/gi, '')
    .replace(/\bgoing\s+to\s+[a-z]+\b/gi, '');
  if (
    hasPastTimeWord &&
    !/\b(tomorrow|will|going\s+to)\b/i.test(s) &&
    /\b(is|are|am|go|eat|see|feel|play|study|watch|visit|have|make|buy|meet)\b/i.test(
      strippedInfinitives
    )
  ) {
    return { type: 'past_tense' };
  }

  const spellingMatch = s.match(
    /\b(becuse|becuase|tommorow|tomorow|yesturday|freind|freinds|frends|studed|studyed|hapy|tiired|exited|homewrk)\b/i
  );
  if (spellingMatch) {
    return { type: 'spelling', snippet: spellingMatch[1] };
  }

  return null;
}

function normalizeStep(
  raw: Partial<SingleHintStep> | undefined,
  fallback: SingleHintStep
): SingleHintStep {
  const praise = sanitizeCoachText(raw?.praise?.trim() || fallback.praise);
  const fix = sanitizeCoachText(raw?.fix?.trim() || fallback.fix);
  const question = ensureQuestionEndsWithMark(
    sanitizeCoachText(raw?.question?.trim() || fallback.question)
  );
  const limited = limitEmojis(praise, fix, question);
  const exampleKo =
    raw?.koreanHelp?.exampleKo?.trim() || fallback.koreanHelp.exampleKo;
  return {
    praise: limited.praise,
    fix: limited.fix,
    question: limited.question,
    koreanHelp: {
      praiseKo: raw?.koreanHelp?.praiseKo?.trim() || fallback.koreanHelp.praiseKo,
      fixKo: raw?.koreanHelp?.fixKo?.trim() || fallback.koreanHelp.fixKo,
      questionKo:
        raw?.koreanHelp?.questionKo?.trim() || fallback.koreanHelp.questionKo,
      ...(exampleKo ? { exampleKo } : {}),
    },
    ...(raw?.examplePattern !== undefined || fallback.examplePattern !== undefined
      ? { examplePattern: (raw?.examplePattern ?? fallback.examplePattern ?? '').trim() }
      : {}),
  };
}

function hint1MentionsProblemType(text: string): boolean {
  return /\b(missing|preposition|article|particle|tense|past|future|present|spelling|spell|grammar|plural|singular|uncountable|object|verb|noun|word\s+order)\b/i.test(
    text
  );
}

function isSameAsStudentSentence(example: string, studentSentence: string): boolean {
  const norm = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const a = norm(example);
  const b = norm(studentSentence);
  if (!a || !b) return false;
  if (a === b) return true;
  const wordsA = new Set(a.split(' '));
  const wordsB = b.split(' ');
  const overlap = wordsB.filter((w) => wordsA.has(w)).length;
  return wordsB.length >= 3 && overlap / Math.max(wordsA.size, wordsB.length) >= 0.85;
}

function getPatternFallbackExample(
  category: HintErrorCategory,
  specificPattern: string,
  studentSentence: string,
  timeline: 'past' | 'today' | 'future'
): { examplePattern: string; exampleKo: string } {
  const pickDistinct = (primary: string, backup: string) =>
    isSameAsStudentSentence(primary, studentSentence) ? backup : primary;

  const patternLower = specificPattern.toLowerCase();

  if (category === 'missing_small_word') {
    if (/preposition|connect|went|listen|talk|wait|arrive|of\b/.test(patternLower)) {
      if (/listen/i.test(studentSentence)) {
        return {
          examplePattern: pickDistinct(
            'She listened to a happy song.',
            'He listened to calming music at night.'
          ),
          exampleKo:
            '‘listened to’처럼 동사 뒤에 알맞은 전치사(작은 연결 단어)를 넣은 예시예요.',
        };
      }
      return {
        examplePattern: pickDistinct(
          'After lunch, he walked to the park.',
          'Yesterday morning, she walked to the bus stop.'
        ),
        exampleKo:
          '‘walked to the park’처럼 동작 뒤에 장소를 이어 주는 전치사를 넣은 예시예요.',
      };
    }
    return {
      examplePattern: pickDistinct(
        'Yesterday was a great day.',
        'Last Monday was a sunny day.'
      ),
      exampleKo:
        '‘a great day’처럼 단수 명사 앞에 작은 단어(관사)를 넣은 예시예요.',
    };
  }

  if (category === 'meaning_or_missing_core') {
    if (/verb|linking/.test(patternLower)) {
      return {
        examplePattern: pickDistinct(
          'Yesterday was busy, and I felt tired.',
          'Last Friday was fun, and we felt proud.'
        ),
        exampleKo:
          '주어 뒤에 ‘was’나 ‘felt’ 같은 동사를 넣어 문장을 완성한 예시예요.',
      };
    }
    return {
      examplePattern: pickDistinct(
        'He watched a funny movie with his sister.',
        'She ate sweet strawberries with her cousin.'
      ),
      exampleKo:
        '동사 뒤에 무엇을 했는지 나타내는 대상을 빠짐없이 넣은 예시예요.',
    };
  }

  if (category === 'grammar') {
    if (/uncountable|count|plural|homework/.test(patternLower)) {
      return {
        examplePattern: pickDistinct(
          'She had a lot of homework yesterday.',
          'We drank some cold water after class.'
        ),
        exampleKo:
          '셀 수 없는 명사에는 -s를 붙이지 않고 ‘a lot of’ 등으로 표현한 예시예요.',
      };
    }
    if (/order|very/.test(patternLower)) {
      return {
        examplePattern: pickDistinct(
          'I like soccer very much.',
          'She enjoys reading comics very much.'
        ),
        exampleKo:
          '‘very much’처럼 꾸며 주는 말의 자연스러운 문장 위치를 보여 주는 예시예요.',
      };
    }
    if (timeline === 'future' || /future|tomorrow|will/.test(patternLower)) {
      return {
        examplePattern: pickDistinct(
          'Next Sunday, I will clean my room.',
          'Tomorrow afternoon, I will visit my cousin.'
        ),
        exampleKo:
          '미래의 계획을 말할 때 동사 앞에 ‘will’을 함께 쓴 예시예요.',
      };
    }
    return {
      examplePattern: pickDistinct(
        'Last Friday, I visited my grandmother.',
        'Yesterday, he finished his science project.'
      ),
      exampleKo:
        '문장의 시간과 문법 형태를 알맞게 맞춘 예시 문장이에요.',
    };
  }

  if (category === 'spelling') {
    return {
      examplePattern: pickDistinct(
        'I smiled because the weather was nice.',
        'We laughed because the story was funny.'
      ),
      exampleKo:
        '‘because’처럼 자주 헷갈리는 단어의 철자를 정확히 쓴 예시예요.',
    };
  }

  if (category === 'word_choice') {
    return {
      examplePattern: pickDistinct(
        'After school, I felt very proud of myself.',
        'In the evening, I felt calm and happy.'
      ),
      exampleKo:
        '상황과 느낌에 어울리는 자연스러운 영어 표현을 고른 예시예요.',
    };
  }

  // Already correct ('none') -> show enriching detail pattern matching timeframe
  if (timeline === 'future') {
    return {
      examplePattern: pickDistinct(
        'Next Saturday, I will bake cookies with my brother.',
        'Tomorrow evening, I will read a comic book at home.'
      ),
      exampleKo:
        '미래 계획 문장에 ‘누구와, 어디서’ 같은 구체적인 내용을 더한 예시예요.',
    };
  }

  return {
    examplePattern: pickDistinct(
      'After school, I ate sweet strawberries with my brother.',
      'Yesterday afternoon, we played board games at home.'
    ),
    exampleKo:
      '문법이 맞은 문장에 ‘언제, 무엇을, 누구와’ 같은 세부 내용을 더한 예시예요.',
  };
}

function buildFallbackHint(
  draft: string,
  hintStep: 1 | 2 | 3,
  previousHighlight?: string
): HintPayload {
  const sentences = splitSentences(draft);
  let target =
    previousHighlight && draft.includes(previousHighlight) ? previousHighlight : '';
  let detection: FallbackDetection = { type: 'general' };

  if (target) {
    detection = analyzeSentenceForFallback(target) ?? { type: 'general' };
  } else {
    for (const s of sentences) {
      const detected = analyzeSentenceForFallback(s);
      if (detected) {
        target = s;
        detection = detected;
        break;
      }
    }
  }

  if (!target) {
    target = sentences[0] || draft.trim();
  }

  const timeline = detectTimeline(target);
  const issueType = detection.type;
  const snippet = detection.snippet;

  let errorCategory: HintErrorCategory = 'none';
  let ladder: { 1: SingleHintStep; 2: SingleHintStep; 3: SingleHintStep };

  if (issueType === 'missing_object') {
    errorCategory = 'meaning_or_missing_core';
    const example = 'He watched a funny movie with his sister.';
    ladder = {
      1: {
        praise: 'You wrote about your day clearly! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '오늘 하루를 분명하게 잘 썼어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your story ideas are clear and friendly.',
        fix: snippet
          ? `Something is missing right after "${snippet}".`
          : 'A word after the action verb may be missing.',
        question: 'What did you do, watch, or eat?',
        koreanHelp: {
          praiseKo: '글의 내용이 자연스럽고 친근해요.',
          fixKo: snippet
            ? `"${snippet}" 바로 뒤에 무엇을 했는지 단어가 빠진 것 같아요.`
            : '동사 뒤에 무엇을 했는지 나타내는 단어가 빠진 것 같아요.',
          questionKo: '무엇을 했거나 보았는지 한 단어를 넣어 볼까요?',
        },
      },
      3: {
        praise: 'You kept trying and that helps you grow!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '계속 고쳐 보려는 모습이 정말 좋아요.',
          fixKo: '아래 예시 문장의 패턴을 내 문장에 적용해 보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '‘watched’ 뒤에 무엇을 보았는지(a funny movie) 대상을 넣은 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'missing_article') {
    errorCategory = 'missing_small_word';
    const example = 'Yesterday was a great day.';
    ladder = {
      1: {
        praise: 'You wrote about your day clearly! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '오늘 하루를 분명하게 잘 썼어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your message is easy to understand.',
        fix: snippet
          ? `I think a small word is missing before "${snippet}".`
          : 'I think a small word is missing before the noun.',
        question: 'Which small word can go there?',
        koreanHelp: {
          praiseKo: '문장의 뜻이 아주 잘 전해져요.',
          fixKo: snippet
            ? `"${snippet}" 앞에 작은 단어가 하나 빠진 것 같아요.`
            : '명사 앞에 작은 단어가 하나 빠진 것 같아요.',
          questionKo: '그 자리에 어떤 작은 단어가 들어갈 수 있을까요?',
        },
      },
      3: {
        praise: 'Great effort polishing your diary!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '일기를 다듬으려는 노력이 멋져요!',
          fixKo: '아래 예시 문장의 패턴을 살펴보고 내 문장에 써 보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '‘a great day’처럼 단수 명사 앞에 작은 단어(a/an)를 넣은 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'missing_preposition') {
    errorCategory = 'missing_small_word';
    const example = /listen/i.test(snippet || '')
      ? 'She listened to a happy song.'
      : /lot/i.test(snippet || '')
      ? 'We had a lot of fun at lunch.'
      : 'After lunch, he walked to the park.';
    ladder = {
      1: {
        praise: 'Your verb and ideas are very clear! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '동사와 문장의 뜻이 아주 분명해요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Nice work sharing what happened!',
        fix: snippet
          ? `I think a small connecting word is missing after "${snippet}".`
          : 'I think a small connecting word is missing here.',
        question: 'Which small word can connect these words?',
        koreanHelp: {
          praiseKo: '일어난 일을 잘 적어 주었어요!',
          fixKo: snippet
            ? `"${snippet}" 뒤에 작은 연결 단어가 빠진 것 같아요.`
            : '단어와 단어를 이어 주는 작은 단어가 빠진 것 같아요.',
          questionKo: '어떤 작은 단어를 넣으면 자연스럽게 이어질까요?',
        },
      },
      3: {
        praise: 'Great effort polishing your sentence!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '문장을 다듬으려는 노력이 멋져요!',
          fixKo: '아래 예시 문장의 패턴을 살펴보고 내 문장에 써 보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '동작이나 말 뒤에 작은 연결 단어(전치사 to/of)를 넣은 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'uncountable_noun') {
    errorCategory = 'grammar';
    const example = 'She had a lot of homework yesterday.';
    ladder = {
      1: {
        praise: 'You shared a clear detail about your day! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '하루의 일을 구체적으로 잘 적었어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your sentence meaning is very clear.',
        fix: snippet
          ? `Check how we count "${snippet}" in English.`
          : 'Check how we count this noun in English.',
        question: 'Can this word take "-s", or use a different phrase?',
        koreanHelp: {
          praiseKo: '문장의 뜻이 아주 분명해요.',
          fixKo: snippet
            ? `영어에서 "${snippet}" 같은 단어를 어떻게 세는지 확인해 보세요.`
            : '이 명사를 영어에서 어떻게 세는지 확인해 보세요.',
          questionKo: '이 단어 끝에 -s를 붙일 수 있을까요, 다른 말을 쓸까요?',
        },
      },
      3: {
        praise: 'Nice effort checking your grammar!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '문법을 스스로 확인하는 모습이 좋아요!',
          fixKo: '아래 예시 문장의 패턴을 살펴보고 내 문장에 써 보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '‘homework’처럼 셀 수 없는 명사는 -s 없이 ‘a lot of homework’처럼 쓰는 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'missing_verb') {
    errorCategory = 'meaning_or_missing_core';
    const example = 'Yesterday was busy, and I felt tired.';
    ladder = {
      1: {
        praise: 'You picked great words to describe your day! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '하루를 표현하는 단어를 정말 잘 골랐어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your feeling word is easy to understand.',
        fix: 'An action or linking verb is missing after the subject.',
        question: 'Which verb connects the subject and description?',
        koreanHelp: {
          praiseKo: '기분을 나타내는 단어가 잘 드러나요.',
          fixKo: '주어 뒤에 문장을 이어 주는 동사가 빠져 있어요.',
          questionKo: '주어와 설명을 이어 줄 동사를 하나 넣어 볼까요?',
        },
      },
      3: {
        praise: 'Keep going, you are almost there!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '조금만 더 다듬으면 멋진 문장이 돼요!',
          fixKo: '아래 예시 문장의 패턴을 살펴보고 내 문장에 써 보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '주어 뒤에 ‘was’나 ‘felt’ 같은 동사를 넣어 문장을 완성한 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'word_order') {
    errorCategory = 'grammar';
    const example = 'I like soccer very much.';
    ladder = {
      1: {
        praise: 'You expressed what you like clearly! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '좋아하는 마음을 분명하게 잘 표현했어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your meaning is warm and clear.',
        fix: 'Check the word order around "very" in this sentence.',
        question: 'Where does "very much" usually go in English?',
        koreanHelp: {
          praiseKo: '하고 싶은 말이 따뜻하고 분명해요.',
          fixKo: '이 문장에서 "very"의 단어 순서를 확인해 보세요.',
          questionKo: '영어에서 "very much"는 문장의 어느 자리에 올까요?',
        },
      },
      3: {
        praise: 'Great job checking sentence order!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '문장 순서를 살펴보는 모습이 좋아요!',
          fixKo: '아래 예시 문장의 단어 순서를 살펴보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '‘very much’를 문장 끝부분에 놓아 자연스럽게 만든 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'past_tense') {
    errorCategory = 'grammar';
    const example = 'Last Friday, I visited my grandmother.';
    ladder = {
      1: {
        praise: 'You connected your ideas nicely in this diary! ✨',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '문장의 생각을 자연스럽게 잘 연결했어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your feelings and story are very clear.',
        fix: 'One verb looks like present time, not past time.',
        question: 'Which verb can change to show past time?',
        koreanHelp: {
          praiseKo: '이야기와 느낌이 아주 잘 드러나요.',
          fixKo: '동사 하나가 과거가 아니라 현재형으로 쓰여 있어요.',
          questionKo: '어떤 동사를 과거형으로 바꾸면 좋을까요?',
        },
      },
      3: {
        praise: 'Great effort polishing your diary!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '일기를 다듬으려는 노력이 멋져요!',
          fixKo: '아래 예시 문장의 동사 모양을 살펴보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '이미 일어난 일을 말할 때 동사를 과거형(visited)으로 바꾼 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'future_tense') {
    errorCategory = 'grammar';
    const example = 'Next Sunday, I will clean my room.';
    ladder = {
      1: {
        praise: 'It is great that you wrote about tomorrow! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '내일 계획까지 적어 주어서 정말 좋아요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your plan for tomorrow is clear.',
        fix: 'Check how you show a future plan before the verb.',
        question: 'Which future word fits before the main verb?',
        koreanHelp: {
          praiseKo: '내일 하고 싶은 계획이 분명해요.',
          fixKo: '동사 앞에서 미래 계획을 나타내는 표현을 확인해 보세요.',
          questionKo: '동사 앞에 어떤 미래 표현을 넣으면 좋을까요?',
        },
      },
      3: {
        praise: 'Great job thinking ahead!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '내일 계획까지 잘 이어 썼어요!',
          fixKo: '아래 예시 문장의 미래 표현을 살펴보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo:
            '내일 계획을 말할 때 동사 앞에 ‘will’을 함께 쓴 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else if (issueType === 'spelling') {
    errorCategory = 'spelling';
    const example = 'I smiled because the weather was nice.';
    ladder = {
      1: {
        praise: 'You shared a great thought in your diary! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does everything look right?',
        koreanHelp: {
          praiseKo: '오늘 일기에 좋은 생각을 잘 담았어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 한번 읽어 볼까요? 어색한 곳이 보이나요?',
        },
      },
      2: {
        praise: 'Your sentence reads very smoothly.',
        fix: snippet
          ? `Check the spelling of "${snippet}" closely.`
          : 'One word may have a small spelling slip.',
        question: 'Which letters need a quick check?',
        koreanHelp: {
          praiseKo: '문장의 흐름이 아주 자연스러워요.',
          fixKo: snippet
            ? `"${snippet}" 단어의 철자를 다시 확인해 보세요.`
            : '단어 하나의 철자를 확인해 보세요.',
          questionKo: '어떤 글자를 고쳐 쓰면 좋을까요?',
        },
      },
      3: {
        praise: 'Good eye for checking your words!',
        fix: 'Try checking your spelling with the example below.',
        question: 'Can you check your spelling with this pattern?',
        koreanHelp: {
          praiseKo: '단어를 꼼꼼히 살피는 모습이 멋져요!',
          fixKo: '아래 예시 문장을 참고해 단어 철자를 확인해 보세요.',
          questionKo: '이 문장을 참고해 철자를 다시 확인해 볼까요?',
          exampleKo:
            '‘because’처럼 헷갈리기 쉬운 단어의 철자를 정확히 쓴 예시예요.',
        },
        examplePattern: example,
      },
    };
  } else {
    const looksClean =
      sentences.length > 0 &&
      sentences.every(
        (s) =>
          s.trim().split(/\s+/).length >= 3 &&
          /\b(was|were|am|is|are|will|had|went|felt|did|studied|played|ate|watched|visited|took|read|wrote|made)\b/i.test(
            s
          )
      );

    if (looksClean) {
      return {
        highlightedSentence: '',
        timeline,
        errorCategory: 'none',
        noErrors: true,
        praise: 'Nice work writing clearly about your day! 😊',
        fix: "I did not find a big problem. Let's add one more detail.",
        question: 'Why did you feel that way?',
        koreanHelp: {
          praiseKo: '오늘 하루에 대해 영어로 분명하게 잘 적었어요!',
          fixKo: '큰 문제는 찾지 못했어요. 내용을 하나 더 보태 볼까요?',
          questionKo: '왜 그런 기분이 들었는지 조금 더 적어 볼까요?',
        },
        examplePattern: '',
        isUncertain: false,
        usedFallback: true,
      };
    }

    errorCategory = 'none';
    const detailExample = getPatternFallbackExample(
      'missing_small_word',
      'missing small word',
      target,
      timeline
    );
    ladder = {
      1: {
        praise: 'Nice work writing clearly about your day! 😊',
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: '오늘 하루에 대해 영어로 분명하게 잘 적었어요!',
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      },
      2: {
        praise: 'Your ideas are easy to follow.',
        fix: 'Check each word and any small connecting words here.',
        question: 'Is a small word missing or hard to read?',
        koreanHelp: {
          praiseKo: '글의 흐름이 이해하기 쉬워요.',
          fixKo: '각 단어의 철자와 작은 연결 단어가 빠지지 않았는지 확인해 보세요.',
          questionKo: '빠진 작은 단어나 어색한 부분이 있나요?',
        },
      },
      3: {
        praise: 'Great effort polishing your writing!',
        fix: 'Look at the small word in the example pattern below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '글을 다듬으려는 노력이 정말 멋져요!',
          fixKo: '아래 예시 문장의 작은 단어 쓰임을 살펴보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo: detailExample.exampleKo,
        },
        examplePattern: detailExample.examplePattern,
      },
    };
  }

  const active = ladder[hintStep];
  return {
    highlightedSentence: target,
    timeline: issueType === 'future_tense' ? 'future' : timeline,
    errorCategory,
    noErrors: false,
    praise: active.praise,
    fix: active.fix,
    question: active.question,
    koreanHelp: active.koreanHelp,
    examplePattern: ladder[3].examplePattern || '',
    ladder,
    isUncertain: issueType === 'general',
    usedFallback: true,
  };
}

function parseModelJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

async function generateWithRetry(
  params: Parameters<NonNullable<typeof ai>['models']['generateContent']>[0],
  maxAttempts = 2
) {
  if (!ai) {
    throw new Error('Gemini client not initialized');
  }
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const retryable = status === 429 || status === 503;
      if (!retryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw lastError;
}

const app = express();
app.use(express.json({ limit: '32kb' }));

app.post('/api/coach/hint', async (req: Request, res: Response) => {
  const { draft, level, hintStep, planAnswers, previousHighlight, selectedDate } =
    req.body ?? {};

  if (typeof draft !== 'string' || !draft.trim() || draft.length > 3000) {
    res.status(400).json({ error: 'Please write your diary first (1-3000 characters).' });
    return;
  }

  if (containsPrivateInfo(draft)) {
    res.status(400).json({
      privacyBlocked: true,
      message: PRIVACY_WARNING_TEXT,
    });
    return;
  }

  const safeLevel: 1 | 2 | 3 = level === 1 || level === 3 ? level : 2;
  const safeHintStep: 1 | 2 | 3 = hintStep === 2 || hintStep === 3 ? hintStep : 1;
  const safeDateLabel =
    typeof selectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
      ? selectedDate
      : 'today';

  if (!ai) {
    res.json(
      buildFallbackHint(
        draft,
        safeHintStep,
        typeof previousHighlight === 'string' ? previousHighlight : undefined
      )
    );
    return;
  }

  const systemInstruction = `You are "Diary Partner", a kind, accurate English writing coach for Korean Grade 3 middle school students (CEFR A2).

Your task is to analyze the student's diary ONCE.
- If the draft has ANY real error, select ONE target sentence with the highest-priority real issue and build a coherent 3-step Hint Ladder (hint1, hint2, hint3) about THAT SAME sentence and THAT SAME issue.
- If EVERY sentence in the draft is already grammatically accurate and natural for CEFR A2 (no real errors), "no error" is a valid result! Do NOT invent nitpicks or style errors.

Step 1 — ANALYZE EVERY SENTENCE FIRST before writing feedback:
- Check every sentence in the student's draft and identify ONLY errors that truly exist:
  1. meaning_or_missing_core: Unclear meaning or missing core parts (missing subject, verb, or object, e.g., "I watched with my friend.", "Today busy.").
  2. missing_small_word: Missing articles ("a", "an", "the" as in "Today was busy day."), missing prepositions ("to", "in", "at", "of", "for", "with" as in "I went school."), or missing particles.
  3. grammar: Countable/uncountable errors (e.g., "many homeworks"), word order ("I very like it"), agreement, OR genuine verb tense mismatches ONLY when a verb actually has the wrong tense for its timeframe (treat ${safeDateLabel} as "today": today's completed events use past tense; tomorrow's plans use will / be going to).
  4. word_choice: Wrong word or unnatural collocation.
  5. spelling: Misspelled word or missing punctuation.
  6. none: Every sentence is already grammatically accurate, spelled right, and natural for CEFR A2.

Step 2 — NEVER INVENT ERRORS:
- Check whether the verb tense in the chosen sentence is ALREADY correct! For example:
  - "Today was busy day." ALREADY has past tense "was" -> error is missing article "a", NOT tense!
  - "I had many homeworks." ALREADY has past tense "had" -> error is uncountable noun "homeworks", NOT tense!
  - "I went school." ALREADY has past tense "went" -> error is missing preposition "to", NOT tense!
- If the verb tense is already correct, set chosenSentenceHasCorrectVerbTense=true, and NEVER mention tense, past, future, or time errors in hint1, hint2, or hint3.
- If EVERY sentence in the draft is already correct (like "Today was a busy day. I had a math test, and I studied at the library after school. I felt tired, but I was happy because the test was easy. Tomorrow, I will go to bed early."):
  - Set chosenCategory="none", chosenSentence="", highlightedSentence="", chosenSentenceHasCorrectVerbTense=true, isUncertain=false.
  - Fill ONLY hint1 (omit hint2 and hint3):
    - hint1.praise: 1 specific warm praise mentioning something specific the student actually wrote in this diary (under 15 words).
    - hint1.fix: "I did not find a big problem. Let's add one more detail."
    - hint1.question: 1 short, specific question that helps the student add a detail to their diary (e.g., "Why did you feel that way?", "What subject did you study after the test?").
    - hint1.koreanHelp: Matching Korean translations (praiseKo, fixKo: "큰 문제는 찾지 못했어요. 내용을 하나 더 보태 볼까요?", questionKo).

Step 3 — WHEN THERE IS A REAL ERROR, PRIORITIZE THE MOST IMPORTANT ONE:
- Priority: meaning_or_missing_core > missing_small_word > grammar > word_choice > spelling.
- If previousHighlight is provided and still in the draft, keep focusing on it unless it has no real errors.

Step 4 — BUILD THE 3-STEP HINT LADDER (ONLY WHEN chosenCategory != "none"):
- hint1 (SHOW THE PLACE ONLY — DO NOT NAME THE PROBLEM TYPE):
  - praise: 1 specific warm praise about what the student wrote (A2 English, under 15 words).
  - fix: Point ONLY to the highlighted sentence without naming the error type (e.g., "Please look at the highlighted sentence.").
  - question: One light general question without naming the error type (e.g., "Read it again. Does it sound natural?").
  - NEVER mention words like "missing", "small word", "preposition", "article", "tense", "spelling", "grammar", "plural", or "noun" in hint1!
  - koreanHelp: Warm Korean translation of hint1 ONLY (must not spoil hint2!).

- hint2 (NAME THE PROBLEM WITH A QUESTION — DO NOT GIVE THE ANSWER):
  - praise: 1 short praise (under 15 words).
  - fix: Clearly name the kind of problem and where it is in A2 words (e.g., "I think a small word is missing before 'busy day'.", "I think a small connecting word is missing after 'went'.", "Check how we count 'homeworks' in English.", "Check the spelling of 'becuse' here.").
  - question: One pointing question leading the student to fix it themselves (e.g., "Which small word can go there?").
  - NEVER show the corrected sentence and NEVER give away the exact missing word (never say "add 'a'" or "add 'to'").
  - koreanHelp: Warm Korean matching hint2 without giving the English answer.

- hint3 (SAME PATTERN, DIFFERENT SENTENCE — ALWAYS REQUIRED WHEN chosenCategory != "none"):
  - praise: 1 short encouragement (under 15 words).
  - fix: Tell the student to try the pattern in the Example Pattern box below (e.g., "Try using the same pattern as the example below.").
  - examplePattern: REQUIRED — ONE complete, completely different sentence (different topic, different words) that uses the EXACT SAME grammar pattern as the student's error! NEVER leave blank.
    - Example for "Today was busy day." -> "Yesterday was a great day."
    - Example for "I went school." -> "After lunch, he walked to the park."
    - Example for "I had many homeworks." -> "She had a lot of homework yesterday."
    - Example for "I watched with my friend." -> "He watched a funny movie with his sister."
  - question: Ask the student to try the same pattern in their own sentence (e.g., "Can you use the same pattern in your sentence?").
  - NEVER reuse the student's sentence or show the student's corrected sentence!
  - koreanHelp: Warm Korean matching hint3, PLUS exampleKo explaining in simple Korean how examplePattern demonstrates the grammar pattern.

Strict global formatting rules:
- Easy CEFR A2 English, UNDER 15 words per English sentence.
- At most ONE emoji per hint step.
- Never use the words "wrong", "bad", "mistake", "error", or numeric scores.
- Never show the corrected student sentence before Step 5.
- If unsure what the student meant, start hint2.fix with "I think..." and set isUncertain=true.
- End every question with "?".`;

  const prompt = `Selected Diary Date ("Today"): ${safeDateLabel}
Student Level: Level ${safeLevel}
${previousHighlight ? `Previous Highlighted Sentence: "${previousHighlight}"` : ''}
${planAnswers ? `Student's Plan Notes: ${JSON.stringify(planAnswers)}` : ''}

Student's Draft:
"""
${draft}
"""`;

  try {
    const response = await generateWithRetry({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        abortSignal: AbortSignal.timeout(25000),
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: {
              type: Type.OBJECT,
              description: 'Analyze every sentence mentally, then record the highest-priority real issue.',
              properties: {
                chosenSentence: {
                  type: Type.STRING,
                  description: 'Exact sentence from the draft with the highest-priority issue.',
                },
                chosenCategory: {
                  type: Type.STRING,
                  enum: [
                    'meaning_or_missing_core',
                    'missing_small_word',
                    'grammar',
                    'word_choice',
                    'spelling',
                    'none',
                  ],
                },
                chosenSpecificPattern: {
                  type: Type.STRING,
                  description:
                    'Exact pattern (e.g. missing article before singular noun, missing preposition to, uncountable noun plural, verb tense, spelling, already correct).',
                },
                chosenSentenceHasCorrectVerbTense: { type: Type.BOOLEAN },
                chosenEvidence: { type: Type.STRING },
              },
              required: [
                'chosenSentence',
                'chosenCategory',
                'chosenSpecificPattern',
                'chosenSentenceHasCorrectVerbTense',
                'chosenEvidence',
              ],
            },
            highlightedSentence: {
              type: Type.STRING,
              description:
                'Exact substring sentence from the student draft, or empty string "" if chosenCategory is "none".',
            },
            timeline: {
              type: Type.STRING,
              enum: ['past', 'today', 'future'],
            },
            hint1: {
              type: Type.OBJECT,
              description:
                'When chosenCategory is "none", put specific Praise, Fix ("I did not find a big problem. Let\'s add one more detail."), and detail Question here. Otherwise Hint 1: Show the place only without naming error type.',
              properties: {
                praise: { type: Type.STRING },
                fix: { type: Type.STRING },
                question: { type: Type.STRING },
                koreanHelp: {
                  type: Type.OBJECT,
                  properties: {
                    praiseKo: { type: Type.STRING },
                    fixKo: { type: Type.STRING },
                    questionKo: { type: Type.STRING },
                  },
                  required: ['praiseKo', 'fixKo', 'questionKo'],
                },
              },
              required: ['praise', 'fix', 'question', 'koreanHelp'],
            },
            hint2: {
              type: Type.OBJECT,
              description:
                'Only required when chosenCategory != "none". Hint 2: Name the problem type with a pointing question, NO answer.',
              properties: {
                praise: { type: Type.STRING },
                fix: { type: Type.STRING },
                question: { type: Type.STRING },
                koreanHelp: {
                  type: Type.OBJECT,
                  properties: {
                    praiseKo: { type: Type.STRING },
                    fixKo: { type: Type.STRING },
                    questionKo: { type: Type.STRING },
                  },
                  required: ['praiseKo', 'fixKo', 'questionKo'],
                },
              },
              required: ['praise', 'fix', 'question', 'koreanHelp'],
            },
            hint3: {
              type: Type.OBJECT,
              description:
                'Only required when chosenCategory != "none". Hint 3: Same grammar pattern in a completely different sentence.',
              properties: {
                praise: { type: Type.STRING },
                fix: { type: Type.STRING },
                examplePattern: { type: Type.STRING },
                question: { type: Type.STRING },
                koreanHelp: {
                  type: Type.OBJECT,
                  properties: {
                    praiseKo: { type: Type.STRING },
                    fixKo: { type: Type.STRING },
                    questionKo: { type: Type.STRING },
                    exampleKo: {
                      type: Type.STRING,
                      description: 'Simple Korean explanation of how examplePattern shows the grammar pattern.',
                    },
                  },
                  required: ['praiseKo', 'fixKo', 'questionKo', 'exampleKo'],
                },
              },
              required: ['praise', 'fix', 'examplePattern', 'question', 'koreanHelp'],
            },
            isUncertain: { type: Type.BOOLEAN },
          },
          required: [
            'analysis',
            'highlightedSentence',
            'timeline',
            'hint1',
            'isUncertain',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('Empty model response');
    }

    const parsed = parseModelJson<{
      analysis?: {
        chosenCategory?: HintErrorCategory;
        chosenSpecificPattern?: string;
        chosenSentenceHasCorrectVerbTense?: boolean;
      };
      highlightedSentence?: string;
      timeline?: 'past' | 'today' | 'future';
      hint1?: Partial<SingleHintStep>;
      hint2?: Partial<SingleHintStep>;
      hint3?: Partial<SingleHintStep>;
      isUncertain?: boolean;
    }>(rawText);

    const chosenCategory = parsed.analysis?.chosenCategory ?? 'none';
    const chosenPattern = parsed.analysis?.chosenSpecificPattern ?? '';

    const safeTimeline: 'past' | 'today' | 'future' =
      parsed.timeline === 'past' || parsed.timeline === 'future' || parsed.timeline === 'today'
        ? parsed.timeline
        : detectTimeline(draft);

    // Valid "no real errors" result: NOT a fallback, no highlight, no hint ladder, no Example Pattern box
    if (chosenCategory === 'none') {
      const cleanPraise = sanitizeCoachText(
        parsed.hint1?.praise?.trim() ||
          'You wrote clearly about your day and feelings!'
      );
      const cleanFix =
        "I did not find a big problem. Let's add one more detail.";
      const cleanQuestion = ensureQuestionEndsWithMark(
        sanitizeCoachText(
          parsed.hint1?.question?.trim() || 'Why did you feel that way?'
        )
      );
      const limited = limitEmojis(cleanPraise, cleanFix, cleanQuestion);

      res.json({
        highlightedSentence: '',
        timeline: safeTimeline,
        errorCategory: 'none',
        noErrors: true,
        praise: limited.praise,
        fix: limited.fix,
        question: limited.question,
        koreanHelp: {
          praiseKo:
            parsed.hint1?.koreanHelp?.praiseKo?.trim() ||
            '오늘 하루와 기분을 영어로 정말 잘 썼어요!',
          fixKo: '큰 문제는 찾지 못했어요. 내용을 하나 더 보태 볼까요?',
          questionKo:
            parsed.hint1?.koreanHelp?.questionKo?.trim() ||
            '왜 그런 기분이 들었는지 조금 더 적어 볼까요?',
        },
        examplePattern: '',
        isUncertain: false,
        usedFallback: false,
      });
      return;
    }

    const matchedHighlight = findBestSentenceMatch(
      draft,
      previousHighlight && draft.includes(previousHighlight)
        ? previousHighlight
        : parsed.highlightedSentence || ''
    );

    const fallback = buildFallbackHint(draft, safeHintStep, matchedHighlight);
    const fallbackLadder = fallback.ladder ?? {
      1: {
        praise: fallback.praise,
        fix: fallback.fix,
        question: fallback.question,
        koreanHelp: fallback.koreanHelp,
      },
      2: {
        praise: 'Your ideas are easy to follow.',
        fix: 'Check each word and any small connecting words here.',
        question: 'Is a small word missing or hard to read?',
        koreanHelp: {
          praiseKo: '글의 흐름이 이해하기 쉬워요.',
          fixKo: '작은 단어와 철자를 확인해 보세요.',
          questionKo: '빠진 작은 단어나 어색한 부분이 있나요?',
        },
      },
      3: {
        praise: 'Great effort polishing your writing!',
        fix: 'Try using the same pattern as the example below.',
        question: 'Can you use the same pattern in your sentence?',
        koreanHelp: {
          praiseKo: '글을 다듬으려는 노력이 정말 멋져요!',
          fixKo: '아래 예시 문장의 패턴을 살펴보세요.',
          questionKo: '같은 패턴을 내 문장에 써 볼까요?',
          exampleKo: '단수 명사 앞에 작은 단어(a/an)를 넣은 예시예요.',
        },
        examplePattern: 'Yesterday was a great day.',
      },
    };

    const hint2And3Text = [
      parsed.hint2?.fix,
      parsed.hint2?.question,
      parsed.hint3?.fix,
      parsed.hint3?.question,
    ]
      .filter(Boolean)
      .join(' ');

    const isTensePattern =
      chosenCategory === 'grammar' && /tense|time/i.test(chosenPattern);
    const tenseWasVerifiedCorrect =
      !isTensePattern && parsed.analysis?.chosenSentenceHasCorrectVerbTense === true;
    const mentionsTenseInappropriately =
      tenseWasVerifiedCorrect &&
      /\b(verb\s+tense|past\s+tense|future\s+tense|present\s+tense)\b/i.test(
        hint2And3Text
      );

    if (mentionsTenseInappropriately) {
      res.json(fallback);
      return;
    }

    let step1 = normalizeStep(parsed.hint1, fallbackLadder[1]);
    if (hint1MentionsProblemType(`${step1.fix} ${step1.question}`)) {
      step1 = {
        ...step1,
        fix: 'Please look at the highlighted sentence.',
        question: 'Read it again. Does it sound natural?',
        koreanHelp: {
          praiseKo: step1.koreanHelp.praiseKo,
          fixKo: '강조된 문장을 천천히 살펴보세요.',
          questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
        },
      };
    }

    const step2 = normalizeStep(parsed.hint2, fallbackLadder[2]);
    const step3 = normalizeStep(parsed.hint3, fallbackLadder[3]);

    // Ensure Hint 3 ALWAYS has a valid, pattern-matched examplePattern + exampleKo (never empty, never the student's sentence)
    let safeExample = (parsed.hint3?.examplePattern ?? '').trim();
    let safeExampleKo = (parsed.hint3?.koreanHelp?.exampleKo ?? '').trim();

    if (!safeExample || isSameAsStudentSentence(safeExample, matchedHighlight)) {
      try {
        const retryExampleRes = await generateWithRetry({
          model: 'gemini-4-hydrogen',
          contents: `Student sentence: "${matchedHighlight}"\nError category: ${chosenCategory}\nSpecific pattern: ${chosenPattern || chosenCategory}\nWrite ONE different A2 English example sentence (under 12 words, completely different topic/words, NOT the student's sentence) showing the SAME grammar pattern, plus a short Korean explanation.`,
          config: {
            abortSignal: AbortSignal.timeout(12000),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                examplePattern: { type: Type.STRING },
                exampleKo: { type: Type.STRING },
              },
              required: ['examplePattern', 'exampleKo'],
            },
          },
        });
        const retryParsed = parseModelJson<{
          examplePattern?: string;
          exampleKo?: string;
        }>((retryExampleRes.text ?? '{}').trim());
        const candidate = (retryParsed.examplePattern ?? '').trim();
        if (candidate && !isSameAsStudentSentence(candidate, matchedHighlight)) {
          safeExample = candidate;
          safeExampleKo = (retryParsed.exampleKo ?? '').trim() || safeExampleKo;
        }
      } catch {
        // Fall through to deterministic pattern-matched example
      }
    }

    if (!safeExample || isSameAsStudentSentence(safeExample, matchedHighlight)) {
      const patternFallback = getPatternFallbackExample(
        chosenCategory,
        chosenPattern,
        matchedHighlight,
        safeTimeline
      );
      safeExample = patternFallback.examplePattern;
      if (!safeExampleKo) {
        safeExampleKo = patternFallback.exampleKo;
      }
    }

    if (!safeExampleKo) {
      safeExampleKo = getPatternFallbackExample(
        chosenCategory,
        chosenPattern,
        matchedHighlight,
        safeTimeline
      ).exampleKo;
    }

    const finalStep3: SingleHintStep = {
      ...step3,
      examplePattern: safeExample,
      fix:
        step3.fix && !isSameAsStudentSentence(step3.fix, matchedHighlight)
          ? step3.fix
          : 'Try using the same pattern as the example below.',
      koreanHelp: {
        ...step3.koreanHelp,
        exampleKo: safeExampleKo,
      },
    };

    const ladder = { 1: step1, 2: step2, 3: finalStep3 };
    const active = ladder[safeHintStep];

    res.json({
      highlightedSentence: matchedHighlight,
      timeline: safeTimeline,
      errorCategory: chosenCategory,
      noErrors: false,
      praise: active.praise,
      fix: active.fix,
      question: active.question,
      koreanHelp: active.koreanHelp,
      examplePattern: safeExample,
      ladder,
      isUncertain: Boolean(parsed.isUncertain),
      usedFallback: false,
    });
  } catch (err) {
    const errMessage = err instanceof Error ? err.message : String(err);
    const errStatus = (err as { status?: number })?.status;
    console.warn('Gemini hint unavailable, serving prepared fallback hint:', errStatus ?? 'network', errMessage);
    res.json(
      buildFallbackHint(
        draft,
        safeHintStep,
        typeof previousHighlight === 'string' ? previousHighlight : undefined
      )
    );
  }
});

function buildFallbackEvaluation(
  firstDraft: string,
  rewrittenDraft: string,
  highlightedSentence: string,
  level: 1 | 2 | 3,
  hintsUsed: number,
  noErrors = false
) {
  const changed = rewrittenDraft.trim() !== firstDraft.trim();

  if (noErrors) {
    return {
      fixed: true,
      encouragement: changed
        ? 'Great job adding a fun detail to your clear diary!'
        : 'Your diary is already clear and accurate. Well done!',
      encouragementKo: changed
        ? '이미 깔끔한 일기에 멋진 내용을 더해 주었어요!'
        : '일기가 이미 정확하고 자연스러워요. 아주 잘했어요!',
      nextLevel: Math.min(3, level + 1) as 1 | 2 | 3,
      usedFallback: true,
    };
  }

  const stillIdenticalHighlight =
    Boolean(highlightedSentence) && rewrittenDraft.includes(highlightedSentence);
  const fixed = changed && !stillIdenticalHighlight;

  let nextLevel: 1 | 2 | 3 = level;
  if (fixed && hintsUsed === 1) {
    nextLevel = Math.min(3, level + 1) as 1 | 2 | 3;
  } else if (!fixed && hintsUsed >= 3) {
    nextLevel = Math.max(1, level - 1) as 1 | 2 | 3;
  }

  return {
    fixed,
    encouragement: fixed
      ? 'Great job fixing that part by yourself!'
      : 'Good try! You can check that sentence once more.',
    encouragementKo: fixed
      ? '스스로 문장을 멋지게 고쳐 썼어요!'
      : '좋은 시도예요! 다음에 다시 한 번 연습해 봐요.',
    nextLevel,
    usedFallback: true,
  };
}

app.post('/api/coach/evaluate', async (req: Request, res: Response) => {
  const { firstDraft, rewrittenDraft, highlightedSentence, fixFocus, level, hintsUsed, noErrors } =
    req.body ?? {};

  if (
    typeof firstDraft !== 'string' ||
    typeof rewrittenDraft !== 'string' ||
    !rewrittenDraft.trim() ||
    rewrittenDraft.length > 3000
  ) {
    res.status(400).json({ error: 'Please write your revised diary first.' });
    return;
  }

  if (containsPrivateInfo(rewrittenDraft)) {
    res.status(400).json({
      privacyBlocked: true,
      message: PRIVACY_WARNING_TEXT,
    });
    return;
  }

  const safeLevel: 1 | 2 | 3 = level === 1 || level === 3 ? level : 2;
  const safeHintsUsed =
    typeof hintsUsed === 'number' && hintsUsed >= 0 ? Math.min(3, hintsUsed) : 1;
  const isNoErrors = Boolean(noErrors);

  if (!ai) {
    res.json(
      buildFallbackEvaluation(
        firstDraft,
        rewrittenDraft,
        typeof highlightedSentence === 'string' ? highlightedSentence : '',
        safeLevel,
        safeHintsUsed,
        isNoErrors
      )
    );
    return;
  }

  try {
    const response = await generateWithRetry({
      model: 'gemini-4-hydrogen',
      contents: `Original Draft:\n"""\n${firstDraft}\n"""\n\nNo Errors Found In Draft: ${isNoErrors}\nHighlighted Target Sentence:\n"${highlightedSentence || ''}"\n\nCoach Fix Hint Given:\n"${fixFocus || ''}"\n\nStudent's Final Diary:\n"""\n${rewrittenDraft}\n"""`,
      config: {
        abortSignal: AbortSignal.timeout(25000),
        systemInstruction: `You are "Diary Partner", a kind English coach for Korean middle school students (CEFR A2).
${
  isNoErrors
    ? 'The original draft already had NO grammar or spelling errors. The student was invited to optionally add a detail or keep their draft as is. Praise them warmly whether they added a detail or kept their clear draft unchanged. Set fixed=true.'
    : 'Compare the Original Draft (specifically the Highlighted Target Sentence) with the Student\'s Rewritten Diary. Determine if the student fixed the targeted writing point shown in Coach Fix Hint Given (for example, added a missing preposition/article/object, fixed countable/uncountable noun, fixed word choice or word order, fixed spelling, or fixed verb tense if tense was the target).'
}
Keep encouragement under 15 words in easy A2 English, never use "wrong/bad/mistake/score", and do NOT output a full corrected paragraph.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fixed: {
              type: Type.BOOLEAN,
              description: 'True if the student meaningfully fixed the targeted issue or wrote an error-free draft.',
            },
            encouragement: {
              type: Type.STRING,
              description: 'Short encouraging note under 15 words.',
            },
            encouragementKo: {
              type: Type.STRING,
              description: 'Warm Korean translation of the encouragement.',
            },
          },
          required: ['fixed', 'encouragement', 'encouragementKo'],
        },
      },
    });

    const parsed = parseModelJson<{
      fixed?: boolean;
      encouragement?: string;
      encouragementKo?: string;
    }>((response.text ?? '{}').trim());

    const changed = rewrittenDraft.trim() !== firstDraft.trim();
    const fixed = isNoErrors ? true : Boolean(parsed.fixed) && changed;
    let nextLevel: 1 | 2 | 3 = safeLevel;
    if (isNoErrors || (fixed && safeHintsUsed === 1)) {
      nextLevel = Math.min(3, safeLevel + 1) as 1 | 2 | 3;
    } else if (!fixed && safeHintsUsed >= 3) {
      nextLevel = Math.max(1, safeLevel - 1) as 1 | 2 | 3;
    }

    res.json({
      fixed,
      encouragement: sanitizeCoachText(
        parsed.encouragement ||
          (isNoErrors
            ? 'Great job writing a clear diary!'
            : fixed
            ? 'Awesome! You fixed the sentence by yourself.'
            : 'Nice try! Let us keep practicing together.')
      ),
      encouragementKo:
        parsed.encouragementKo ||
        (isNoErrors
          ? '깔끔하고 정확한 일기를 정말 잘 썼어요!'
          : fixed
          ? '스스로 문장을 아주 잘 고쳤어요!'
          : '좋은 시도였어요! 다음 일기에서도 함께 연습해요.'),
      nextLevel,
      usedFallback: false,
    });
  } catch (err) {
    const errMessage = err instanceof Error ? err.message : String(err);
    const errStatus = (err as { status?: number })?.status;
    console.warn('Gemini evaluate unavailable, using fallback:', errStatus ?? 'network', errMessage);
    res.json(
      buildFallbackEvaluation(
        firstDraft,
        rewrittenDraft,
        typeof highlightedSentence === 'string' ? highlightedSentence : '',
        safeLevel,
        safeHintsUsed,
        isNoErrors
      )
    );
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wriary server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
