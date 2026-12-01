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

function buildFallbackHint(
  draft: string,
  hintStep: 1 | 2 | 3,
  previousHighlight?: string
): HintPayload {
  const sentences = splitSentences(draft);
  let target = previousHighlight && draft.includes(previousHighlight) ? previousHighlight : '';
  let issueType: 'missing_object' | 'past_tense' | 'future' | 'general' = 'general';

  for (const s of sentences) {
    if (/\b(watched|played|ate|read|bought|visited|saw|made)\s+(with|at|in|on|to)\b/i.test(s)) {
      target = target || s;
      issueType = 'missing_object';
      break;
    }
    if (/\b(because|and|today|after school)\b.*\b(is|are|am|feel|go|have)\b/i.test(s) && !/\b(tomorrow|will|going to)\b/i.test(s)) {
      target = target || s;
      issueType = 'past_tense';
      break;
    }
    if (/\btomorrow\b/i.test(s) && !/\b(will|going to)\b/i.test(s)) {
      target = target || s;
      issueType = 'future';
      break;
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
        timeline: 'past',
        praise: 'Great start sharing your day clearly! 😊',
        fix: 'Look closely at the highlighted sentence.',
        question: 'What did you do or watch there?',
        koreanHelp: {
          praiseKo: '오늘 하루를 분명하게 잘 시작했어요.',
          fixKo: '강조된 문장을 자세히 살펴보세요.',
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
        timeline: 'past',
        praise: 'Your story ideas are clear and friendly.',
        fix: 'A word after the action verb is missing.',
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
      timeline: 'past',
      praise: 'You kept trying and that helps you grow!',
      fix: 'Add the missing object after the verb.',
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

  if (issueType === 'past_tense') {
    if (hintStep === 1) {
      return {
        highlightedSentence: target,
        timeline: 'past',
        praise: 'You connected your ideas nicely in this diary! ✨',
        fix: 'Check the time word in the highlighted sentence.',
        question: 'Did this happen today in the past?',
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

  return {
    highlightedSentence: target,
    timeline,
    praise: 'Nice work writing about your own day! 😊',
    fix:
      hintStep === 1
        ? 'I think one verb or detail can be clearer.'
        : 'Check the verb tense and missing details here.',
    question:
      hintStep === 3
        ? 'Can you check a dictionary and try this pattern?'
        : 'Does the verb match past or future time?',
    koreanHelp: {
      praiseKo: '오늘 하루에 대해 영어로 잘 적어 주었어요.',
      fixKo: '강조된 문장의 동사 시제나 빠진 내용을 사전과 함께 확인해 보세요.',
      questionKo: '동사가 과거 또는 미래 시간에 맞게 쓰였나요?',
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

  const systemInstruction = `You are "Diary Partner", a kind, encouraging English writing coach for Korean Grade 3 middle school students (CEFR A2).
Strict coaching rules:
- Treat the diary's selected date (${safeDateLabel}) as "today". Events on this selected day are in the past (use past tense); plans for the day after this selected day ("tomorrow") are in the future (use will / be going to).
- Do NOT rewrite the student's text or show any corrected version of the student's sentence.
- Do NOT ask for personal information.
- Give exactly 1 specific praise, 1 point to fix (prioritize: meaning > missing parts > grammar > spelling), and 1 guiding question.
- Keep every English sentence easy (CEFR A2) and UNDER 15 words per sentence.
- Use at most ONE emoji across the whole response.
- Never use the words "wrong", "bad", "mistake", "error", or numeric scores.
- Never judge the student's feelings or private life.
- End the question field with a question mark (?).
- If you are not sure about what the student meant, start the fix with "I think..." and tell them to check a dictionary or textbook, and set isUncertain to true.
- Select ONE exact sentence or clause from the student's draft as highlightedSentence (if previousHighlight is provided and still in the draft, keep focusing on it).
- For timeline: classify whether highlightedSentence talks about "past", "today", or "future" relative to the selected diary date.
- Hint ladder behavior:
  - hintStep 1: Mark the place and give Praise + gentle Fix + Question.
  - hintStep 2: Name the specific problem clearly (e.g., missing object, past tense verb, future form) with a sharper Question, still NO corrected sentence.
  - hintStep 3: Provide examplePattern showing the same grammar/writing pattern using a COMPLETELY DIFFERENT topic/sentence (never reuse the student's exact words or write their corrected sentence).
- Provide easy, warm Korean translations in koreanHelp (praiseKo, fixKo, questionKo) without giving away the English answer.`;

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
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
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
              description: 'One point to fix in easy A2 English under 15 words without giving the answer.',
            },
            question: {
              type: Type.STRING,
              description: 'One guiding question ending with ? under 15 words.',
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
    const parsed = JSON.parse(rawText) as HintPayload;

    const matchedHighlight = findBestSentenceMatch(
      draft,
      previousHighlight && draft.includes(previousHighlight)
        ? previousHighlight
        : parsed.highlightedSentence || ''
    );

    const sanitized = limitEmojis(
      sanitizeCoachText(parsed.praise || 'You wrote clearly about your day.'),
      sanitizeCoachText(parsed.fix || 'Look closely at the highlighted sentence.'),
      ensureQuestionEndsWithMark(sanitizeCoachText(parsed.question || 'Can you check the verb here?'))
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
        questionKo: parsed.koreanHelp?.questionKo || '문장의 동사와 단어를 다시 확인해 볼까요?',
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
Determine if the student fixed the targeted writing point (e.g., added the missing object, fixed the past/future verb tense, or clarified meaning).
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
