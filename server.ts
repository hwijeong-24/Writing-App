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

interface HintPayload {
  highlightedSentence: string;
  timeline: 'past' | 'today' | 'future';
  praise: string;
  fix: string;
  question: string;
  koreanHelp: {
    praiseKo: string;
    fixKo: string;
    questionKo: string;
  };
  examplePattern: string;
  isUncertain: boolean;
  usedFallback?: boolean;
}

type FallbackIssueType =
  | 'missing_object'
  | 'missing_particle'
  | 'missing_verb'
  | 'past_tense'
  | 'future_tense'
  | 'general';

function analyzeSentenceForFallback(s: string): FallbackIssueType | null {
  if (/\b(watched|played|ate|read|bought|visited|saw|made)\s+(with|at|in|on|to|because|and)\b/i.test(s)) {
    return 'missing_object';
  }
  if (
    /\b(?:went|go)\s+(?:school|park|library|cafe|hospital|store|church|bed|work)\b/i.test(s) ||
    /\b(?:listen|listened)\s+(?:music|songs?|radio|my|the|a)\b/i.test(s) ||
    /\b(?:talk|talked)\s+(?:my|the|her|his|a)\s+(?:friend|friends|mom|dad|teacher|sister|brother)\b/i.test(s) ||
    /\b(?:wait|waited)\s+(?:my|the|a)\s+(?:friend|bus|train|teacher)\b/i.test(s) ||
    /\b(?:arrived|arrive)\s+(?:school|the\s+park|the\s+station|korea|seoul)\b/i.test(s) ||
    /\b(?:a\s+)?lot\s+(?:homework|fun|friends|time|people|books|things)\b/i.test(s)
  ) {
    return 'missing_particle';
  }
  if (
    /\b(?:had|have|saw|see|watched|watch|bought|buy|ate|eat|made|make)\s+(?:(?:math|english|science|big|fun|good|new|small)\s+)?(?:test|exam|movie|book|game|apple|sandwich|present|gift|mistake)\b/i.test(s)
  ) {
    return 'missing_particle';
  }
  if (
    /^\s*(?:i|it|today)\s+(?:happy|tired|sad|excited|busy|fun|good|great|hard|hungry|sleepy|angry|proud|bored|interesting)\b/i.test(s)
  ) {
    return 'missing_verb';
  }
  if (
    /\btomorrow\b/i.test(s) &&
    !/\b(will|'ll|going\s+to|gonna)\b/i.test(s)
  ) {
    return 'future_tense';
  }
  // Flag past tense ONLY when there is a real bare present/copula verb not preceded by to/will/did/didn't/can/could
  const hasPastTimeWord = /\b(yesterday|last\s+night|this\s+morning|after\s+school|earlier|ago)\b/i.test(s);
  const strippedInfinitives = s
    .replace(/\b(?:to|will|did\s+not|didn't|did|can|could|would|should)\s+[a-z]+\b/gi, '')
    .replace(/\bgoing\s+to\s+[a-z]+\b/gi, '');
  if (
    hasPastTimeWord &&
    !/\b(tomorrow|will|going\s+to)\b/i.test(s) &&
    /\b(is|are|am|go|eat|see|feel|play|study|watch|visit|have|make|buy|meet)\b/i.test(strippedInfinitives)
  ) {
    return 'past_tense';
  }
  return null;
}

function buildFallbackHint(
  draft: string,
  hintStep: 1 | 2 | 3,
  previousHighlight?: string
): HintPayload {
  const sentences = splitSentences(draft);
  let target = previousHighlight && draft.includes(previousHighlight) ? previousHighlight : '';
  let issueType: FallbackIssueType = 'general';

  if (target) {
    issueType = analyzeSentenceForFallback(target) ?? 'general';
  } else {
    for (const s of sentences) {
      const detected = analyzeSentenceForFallback(s);
      if (detected) {
        target = s;
        issueType = detected;
        break;
      }
    }
  }

  if (!target) {
    target = sentences[Math.min(1, Math.max(0, sentences.length - 1))] || draft.trim();
  }

  const timeline = detectTimeline(target);

  if (issueType === 'missing_object') {
    if (hintStep === 1) {
      return {
        highlightedSentence: target,
        timeline,
        praise: 'Great start sharing your day clearly! 😊',
        fix: 'Look closely at what comes after the action verb.',
        question: 'What did you do, watch, or eat there?',
        koreanHelp: {
          praiseKo: '오늘 하루를 분명하게 잘 시작했어요.',
          fixKo: '행동 동사 바로 뒤에 오는 말을 살펴보세요.',
          questionKo: '무엇을 했는지 또는 보았는지 단어를 넣어 볼까요?',
        },
        examplePattern: 'Yesterday, I watched a fun movie with my sister.',
        isUncertain: false,
        usedFallback: true,
      };
    }
    if (hintStep === 2) {
      return {
        highlightedSentence: target,
        timeline,
        praise: 'Your story ideas are clear and friendly.',
        fix: 'A noun after the action verb is missing.',
        question: 'Can you add a noun right after the action?',
        koreanHelp: {
          praiseKo: '글의 내용이 자연스럽고 친근해요.',
          fixKo: '동사 뒤에 무엇을 했는지 대상(명사)이 빠져 있어요.',
          questionKo: '동사 바로 뒤에 알맞은 단어를 하나 넣어 볼까요?',
        },
        examplePattern: 'Yesterday, I watched a fun movie with my sister.',
        isUncertain: false,
        usedFallback: true,
      };
    }
    return {
      highlightedSentence: target,
      timeline,
      praise: 'You kept trying and that helps you grow!',
      fix: 'Add the missing object right after the verb.',
      question: 'How does this pattern fit your sentence?',
      koreanHelp: {
        praiseKo: '계속 고쳐 보려는 모습이 정말 좋아요.',
        fixKo: '동사 뒤에 대상을 넣어 문장을 완성해 보세요.',
        questionKo: '아래 다른 예시 문장의 패턴을 내 문장에 적용해 볼까요?',
      },
      examplePattern: 'Yesterday, I watched a fun movie with my sister.',
      isUncertain: false,
      usedFallback: true,
    };
  }

  if (issueType === 'missing_particle') {
    if (hintStep === 1) {
      return {
        highlightedSentence: target,
        timeline,
        praise: 'Your verb and ideas are very clear! 😊',
        fix: 'One small connecting word seems missing here.',
        question: 'Can a small word like "to", "a", or "of" fit?',
        koreanHelp: {
          praiseKo: '동사와 문장의 뜻이 아주 분명해요.',
          fixKo: '이 문장에 작은 연결 단어(전치사나 관사)가 하나 빠져 있어요.',
          questionKo: '어디에 "to", "a", "of" 같은 작은 단어가 필요할까요?',
        },
        examplePattern: 'After school, I went to the library with a friend.',
        isUncertain: false,
        usedFallback: true,
      };
    }
    if (hintStep === 2) {
      return {
        highlightedSentence: target,
        timeline,
        praise: 'Nice work sharing what happened!',
        fix: 'Check the space right before the place or noun.',
        question: 'Which preposition or article belongs before that noun?',
        koreanHelp: {
          praiseKo: '일어난 일을 자연스럽게 잘 썼어요.',
          fixKo: '장소나 명사 바로 앞부분을 확인해 보세요.',
          questionKo: '그 명사 앞에 어떤 전치사(to/at/of)나 관사(a/the)가 필요할까요?',
        },
        examplePattern: 'After school, I went to the library with a friend.',
        isUncertain: false,
        usedFallback: true,
      };
    }
    return {
      highlightedSentence: target,
      timeline,
      praise: 'Great effort polishing your sentence!',
      fix: 'Add the missing small word before the noun.',
      question: 'Can you add a connecting word like this example?',
      koreanHelp: {
        praiseKo: '문장을 다듬으려는 노력이 멋져요.',
        fixKo: '명사 앞에 빠진 작은 단어를 넣어 보세요.',
        questionKo: '아래 예시 문장처럼 작은 연결 단어를 넣어 볼까요?',
      },
      examplePattern: 'After school, I went to the library with a friend.',
      isUncertain: false,
      usedFallback: true,
    };
  }

  if (issueType === 'missing_verb') {
    return {
      highlightedSentence: target,
      timeline,
      praise: 'You picked great words to describe your day! 😊',
      fix:
        hintStep === 1
          ? 'This sentence needs a verb after the subject.'
          : 'Add a verb like "was" or "felt" after the subject.',
      question: 'Which verb connects the subject and feeling?',
      koreanHelp: {
        praiseKo: '하루를 표현하는 단어를 정말 잘 골랐어요.',
        fixKo: '주어 뒤에 문장을 이어 주는 동사(was, felt 등)가 필요해요.',
        questionKo: '주어와 기분을 이어 줄 동사를 하나 넣어 볼까요?',
      },
      examplePattern: 'Today was busy, and I felt tired at night.',
      isUncertain: false,
      usedFallback: true,
    };
  }

  if (issueType === 'past_tense') {
    if (hintStep === 1) {
      return {
        highlightedSentence: target,
        timeline: 'past',
        praise: 'You connected your ideas nicely in this diary! ✨',
        fix: 'Check the time word in the highlighted sentence.',
        question: 'Did this happen already in the past?',
        koreanHelp: {
          praiseKo: '문장의 생각을 자연스럽게 잘 연결했어요.',
          fixKo: '강조된 문장의 시제(시간 표현)를 확인해 보세요.',
          questionKo: '이 일은 이미 지나간 과거의 일인가요?',
        },
        examplePattern: 'I felt happy because the game was exciting.',
        isUncertain: false,
        usedFallback: true,
      };
    }
    if (hintStep === 2) {
      return {
        highlightedSentence: target,
        timeline: 'past',
        praise: 'Your feelings and reasons are very clear.',
        fix: 'One verb looks like present tense, not past.',
        question: 'Which verb can change to show past time?',
        koreanHelp: {
          praiseKo: '감정과 이유를 아주 잘 표현했어요.',
          fixKo: '동사 하나가 과거형이 아니라 현재형으로 쓰여 있어요.',
          questionKo: '어떤 동사를 과거형으로 바꾸면 좋을까요?',
        },
        examplePattern: 'I felt happy because the game was exciting.',
        isUncertain: false,
        usedFallback: true,
      };
    }
    return {
      highlightedSentence: target,
      timeline: 'past',
      praise: 'Great effort polishing your diary!',
      fix: 'Match the verb to past time.',
      question: 'Can you change your verb like this example?',
      koreanHelp: {
        praiseKo: '글을 다듬으려는 노력이 멋져요.',
        fixKo: '과거의 일에 맞게 동사의 모양을 바꾸어 보세요.',
        questionKo: '아래 예시 문장처럼 동사를 과거형으로 고쳐 볼까요?',
      },
      examplePattern: 'I felt happy because the game was exciting.',
      isUncertain: false,
      usedFallback: true,
    };
  }

  if (issueType === 'future_tense') {
    return {
      highlightedSentence: target,
      timeline: 'future',
      praise: 'It is great that you wrote about tomorrow! 😊',
      fix:
        hintStep === 1
          ? 'Check how you show a future plan here.'
          : 'Use "will" or "be going to" for tomorrow.',
      question: 'Which future word fits before the main verb?',
      koreanHelp: {
        praiseKo: '내일 계획까지 적어 주어서 정말 좋아요.',
        fixKo: '내일 계획을 나타낼 때 쓰는 미래 표현을 확인해 보세요.',
        questionKo: '동사 앞에 "will"이나 "be going to"를 넣어 볼까요?',
      },
      examplePattern: 'Tomorrow, I am going to read an English book.',
      isUncertain: false,
      usedFallback: true,
    };
  }

  return {
    highlightedSentence: target,
    timeline,
    praise: 'Nice work writing clearly about your day! 😊',
    fix:
      hintStep === 1
        ? 'I think you can check small words or add one detail.'
        : 'Look at spelling, connecting words, or extra details.',
    question:
      hintStep === 3
        ? 'Can you add one detail using a pattern like this?'
        : 'Is every word clear and complete in this sentence?',
    koreanHelp: {
      praiseKo: '오늘 하루에 대해 영어로 분명하게 잘 적어 주었어요.',
      fixKo: '작은 단어나 철자를 확인하거나 짧은 설명을 하나 더해 볼 수 있어요.',
      questionKo: '이 문장에 빠진 단어나 더 쓰고 싶은 내용이 있나요?',
    },
    examplePattern:
      timeline === 'future'
        ? 'Tomorrow, I am going to read an English book.'
        : 'After school, I played basketball because it was sunny.',
    isUncertain: true,
    usedFallback: true,
  };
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
    res.json(buildFallbackHint(draft, safeHintStep, typeof previousHighlight === 'string' ? previousHighlight : undefined));
    return;
  }

  const systemInstruction = `You are "Diary Partner", a kind, accurate English writing coach for Korean Grade 3 middle school students (CEFR A2).

Step 1 — ANALYZE FIRST before writing any feedback:
- Carefully examine every sentence in the student's draft and identify ONLY errors that truly exist:
  1. Unclear meaning or missing core parts (missing subject, verb, or object, e.g., "I watched with my friend").
  2. Missing function words: prepositions, particles, or articles (e.g., missing "to" in "I went school", missing "in/at/of/for", missing "a/an/the").
  3. Grammar, agreement, or word order (e.g., "I very like it", "It fun").
  4. Genuine verb tense mismatches ONLY when a verb actually has the wrong tense for its timeframe (treat ${safeDateLabel} as "today": today's completed events use past tense; tomorrow's plans use will / be going to).
  5. Wrong word choice or unnatural collocation.
  6. Spelling or punctuation.

Step 2 — NEVER INVENT ERRORS:
- Check whether the verb tense in the sentence is ALREADY correct (for example, "I went school" already has the correct past tense verb "went" — its real issue is the missing preposition "to", NOT verb tense!).
- If the verb tense is already correct, you MUST set verbTenseAlreadyCorrect=true and NEVER mention verb tense, past tense, future tense, or changing the verb's time in praise, fix, question, or koreanHelp.
- If a sentence has no real grammar/spelling errors, do NOT invent one; set chosenCategory to "none", praise the accurate sentence, and invite one optional detail.

Step 3 — PRIORITIZE THE MOST IMPORTANT ERROR:
- If there are multiple errors in the draft or within one sentence, prioritize the most critical error that affects meaning or core sentence structure first (meaning/missing core words > missing prepositions/articles/particles > grammar/word order > genuine verb tense mismatch > word choice > spelling).

Strict coaching & formatting rules:
- Do NOT rewrite the student's text or show any corrected version of the student's sentence.
- Do NOT ask for personal information.
- Give exactly 1 specific praise, 1 point to fix grounded in the real chosen error, and 1 guiding question about that same real error.
- Keep every English sentence easy (CEFR A2) and UNDER 15 words per sentence.
- Use at most ONE emoji across the whole response.
- Never use the words "wrong", "bad", "mistake", "error", or numeric scores.
- Never judge the student's feelings or private life.
- End the question field with a question mark (?).
- If you are not sure about what the student meant, start the fix with "I think..." and tell them to check a dictionary or textbook, and set isUncertain to true.
- Select ONE exact sentence or clause from the student's draft as highlightedSentence (if previousHighlight is provided and still in the draft, keep focusing on it unless it already has no real errors).
- For timeline: classify whether highlightedSentence talks about "past", "today", or "future" relative to the selected diary date.
- Hint ladder behavior (always matching the ACTUAL error category):
  - hintStep 1: Mark the sentence and give Praise + gentle Fix + Question pointing to the real error type.
  - hintStep 2: Name the specific real problem clearly (e.g., missing preposition "to"/"in"/"of", missing article "a"/"the", missing object, word order, spelling, OR tense ONLY if chosenCategory is verb_tense) with a sharper Question, still NO corrected sentence.
  - hintStep 3: Provide examplePattern showing the same grammar/writing pattern (e.g., proper preposition or article usage if that is the real error) using a COMPLETELY DIFFERENT topic/sentence (never reuse the student's exact words or write their corrected sentence).
- Provide easy, warm Korean translations in koreanHelp (praiseKo, fixKo, questionKo) matching the exact real error without giving away the English answer.`;

  const prompt = `Selected Diary Date ("Today"): ${safeDateLabel}
Student Level: Level ${safeLevel}
Hint Step: ${safeHintStep} of 3
${previousHighlight ? `Previous Highlighted Sentence: "${previousHighlight}"` : ''}
${planAnswers ? `Student's Plan Notes: ${JSON.stringify(planAnswers)}` : ''}

Student's Draft:
"""
${draft}
"""`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: {
              type: Type.OBJECT,
              description: 'Analyze every sentence for real errors BEFORE writing any feedback.',
              properties: {
                candidateIssues: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sentence: {
                        type: Type.STRING,
                        description: 'Exact sentence from the draft.',
                      },
                      errorCategory: {
                        type: Type.STRING,
                        enum: [
                          'meaning_or_missing_object',
                          'missing_preposition_article_or_particle',
                          'word_order_or_grammar',
                          'verb_tense',
                          'word_choice',
                          'spelling',
                          'none',
                        ],
                      },
                      verbTenseAlreadyCorrect: {
                        type: Type.BOOLEAN,
                        description: 'True if the verb tense in this sentence already matches its timeframe.',
                      },
                      evidence: {
                        type: Type.STRING,
                        description: 'Exact phrase or missing spot proving this real error exists.',
                      },
                      priorityRank: {
                        type: Type.INTEGER,
                        description: '1 = most critical error; higher = less critical.',
                      },
                    },
                    required: [
                      'sentence',
                      'errorCategory',
                      'verbTenseAlreadyCorrect',
                      'evidence',
                      'priorityRank',
                    ],
                  },
                },
                chosenCategory: {
                  type: Type.STRING,
                  enum: [
                    'meaning_or_missing_object',
                    'missing_preposition_article_or_particle',
                    'word_order_or_grammar',
                    'verb_tense',
                    'word_choice',
                    'spelling',
                    'none',
                  ],
                },
                chosenSentenceHasCorrectVerbTense: {
                  type: Type.BOOLEAN,
                  description: 'True if the chosen sentence already uses the right verb tense.',
                },
                chosenEvidence: {
                  type: Type.STRING,
                  description: 'Specific description of the real error selected for feedback.',
                },
              },
              required: [
                'candidateIssues',
                'chosenCategory',
                'chosenSentenceHasCorrectVerbTense',
                'chosenEvidence',
              ],
            },
            highlightedSentence: {
              type: Type.STRING,
              description: 'Exact substring sentence from the student draft to highlight.',
            },
            timeline: {
              type: Type.STRING,
              enum: ['past', 'today', 'future'],
              description: 'Which time the highlighted sentence talks about.',
            },
            praise: {
              type: Type.STRING,
              description: 'One specific praise in easy A2 English under 15 words.',
            },
            fix: {
              type: Type.STRING,
              description: 'One point to fix matching analysis.chosenCategory in easy A2 English under 15 words without giving the answer. Must NOT mention tense if chosenSentenceHasCorrectVerbTense is true.',
            },
            question: {
              type: Type.STRING,
              description: 'One guiding question about analysis.chosenEvidence ending with ? under 15 words.',
            },
            koreanHelp: {
              type: Type.OBJECT,
              properties: {
                praiseKo: { type: Type.STRING },
                fixKo: { type: Type.STRING },
                questionKo: { type: Type.STRING },
              },
              required: ['praiseKo', 'fixKo', 'questionKo'],
            },
            examplePattern: {
              type: Type.STRING,
              description: 'A completely different example sentence showing the same pattern (never the student sentence).',
            },
            isUncertain: {
              type: Type.BOOLEAN,
              description: 'True if the student meaning is unclear and coach uses "I think...".',
            },
          },
          required: [
            'analysis',
            'highlightedSentence',
            'timeline',
            'praise',
            'fix',
            'question',
            'koreanHelp',
            'examplePattern',
            'isUncertain',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    const parsed = JSON.parse(rawText) as HintPayload & {
      analysis?: {
        chosenCategory?: string;
        chosenSentenceHasCorrectVerbTense?: boolean;
      };
    };

    const matchedHighlight = findBestSentenceMatch(
      draft,
      previousHighlight && draft.includes(previousHighlight)
        ? previousHighlight
        : parsed.highlightedSentence || ''
    );

    const rawFix = parsed.fix || 'Look closely at the highlighted sentence.';
    const rawQuestion = parsed.question || 'Can you check this highlighted part?';

    // Guard against accidental tense mention when analysis explicitly verified tense was already correct
    const tenseWasVerifiedCorrect =
      parsed.analysis?.chosenCategory !== 'verb_tense' &&
      parsed.analysis?.chosenSentenceHasCorrectVerbTense === true;
    const mentionsTenseInappropriately =
      tenseWasVerifiedCorrect &&
      /\b(verb\s+tense|past\s+tense|future\s+tense|present\s+tense)\b/i.test(
        `${rawFix} ${rawQuestion}`
      );

    if (mentionsTenseInappropriately) {
      res.json(
        buildFallbackHint(
          draft,
          safeHintStep,
          matchedHighlight
        )
      );
      return;
    }

    const sanitized = limitEmojis(
      sanitizeCoachText(parsed.praise || 'You wrote clearly about your day.'),
      sanitizeCoachText(rawFix),
      ensureQuestionEndsWithMark(sanitizeCoachText(rawQuestion))
    );

    const safeTimeline: 'past' | 'today' | 'future' =
      parsed.timeline === 'past' || parsed.timeline === 'future' || parsed.timeline === 'today'
        ? parsed.timeline
        : detectTimeline(matchedHighlight);

    res.json({
      highlightedSentence: matchedHighlight,
      timeline: safeTimeline,
      praise: sanitized.praise,
      fix: sanitized.fix,
      question: sanitized.question,
      koreanHelp: {
        praiseKo: parsed.koreanHelp?.praiseKo || '오늘 일기를 잘 작성했어요.',
        fixKo: parsed.koreanHelp?.fixKo || '강조된 부분을 살펴보세요.',
        questionKo: parsed.koreanHelp?.questionKo || '강조된 부분의 단어와 문장을 다시 확인해 볼까요?',
      },
      examplePattern:
        parsed.examplePattern || 'Yesterday, I visited a bookstore with my cousin.',
      isUncertain: Boolean(parsed.isUncertain),
      usedFallback: false,
    });
  } catch (err) {
    console.error('Gemini hint error, serving prepared fallback hint:', err);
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
  hintsUsed: number
) {
  const changed = rewrittenDraft.trim() !== firstDraft.trim();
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
  const { firstDraft, rewrittenDraft, highlightedSentence, fixFocus, level, hintsUsed } =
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
  const safeHintsUsed = typeof hintsUsed === 'number' && hintsUsed >= 1 ? Math.min(3, hintsUsed) : 1;

  if (!ai) {
    res.json(
      buildFallbackEvaluation(
        firstDraft,
        rewrittenDraft,
        typeof highlightedSentence === 'string' ? highlightedSentence : '',
        safeLevel,
        safeHintsUsed
      )
    );
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Original Draft:\n"""\n${firstDraft}\n"""\n\nHighlighted Target Sentence:\n"${highlightedSentence || ''}"\n\nCoach Fix Hint Given:\n"${fixFocus || ''}"\n\nStudent's Rewritten Diary:\n"""\n${rewrittenDraft}\n"""`,
      config: {
        systemInstruction: `You are "Diary Partner", a kind English coach for Korean middle school students (CEFR A2).
Compare the Original Draft (specifically the Highlighted Target Sentence) with the Student's Rewritten Diary.
Determine if the student fixed the targeted writing point shown in Coach Fix Hint Given (for example, added a missing preposition/article/object, fixed word choice or word order, fixed spelling, or fixed verb tense if tense was the target).
Keep encouragement under 15 words in easy A2 English, never use "wrong/bad/mistake/score", and do NOT output a full corrected paragraph.`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fixed: {
              type: Type.BOOLEAN,
              description: 'True if the student meaningfully fixed the targeted issue in their rewrite.',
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

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      fixed?: boolean;
      encouragement?: string;
      encouragementKo?: string;
    };

    const fixed = Boolean(parsed.fixed) && rewrittenDraft.trim() !== firstDraft.trim();
    let nextLevel: 1 | 2 | 3 = safeLevel;
    if (fixed && safeHintsUsed === 1) {
      nextLevel = Math.min(3, safeLevel + 1) as 1 | 2 | 3;
    } else if (!fixed && safeHintsUsed >= 3) {
      nextLevel = Math.max(1, safeLevel - 1) as 1 | 2 | 3;
    }

    res.json({
      fixed,
      encouragement: sanitizeCoachText(
        parsed.encouragement ||
          (fixed
            ? 'Awesome! You fixed the sentence by yourself.'
            : 'Nice try! Let us keep practicing together.')
      ),
      encouragementKo:
        parsed.encouragementKo ||
        (fixed
          ? '스스로 문장을 아주 잘 고쳤어요!'
          : '좋은 시도였어요! 다음 일기에서도 함께 연습해요.'),
      nextLevel,
      usedFallback: false,
    });
  } catch (err) {
    console.error('Gemini evaluate error, using fallback:', err);
    res.json(
      buildFallbackEvaluation(
        firstDraft,
        rewrittenDraft,
        typeof highlightedSentence === 'string' ? highlightedSentence : '',
        safeLevel,
        safeHintsUsed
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
