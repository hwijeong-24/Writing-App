import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NotebookView } from './components/NotebookView';
import { RecordsView } from './components/RecordsView';
import { StartScreen } from './components/StartScreen';
import { TeacherView } from './components/TeacherView';
import { TopBar } from './components/TopBar';
import { WritingFlow } from './components/WritingFlow';
import { FIELD_LIMITS, TEACHER_EMAIL } from './constants';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AppView,
  CoachHintResponse,
  DiaryRecord,
  EvaluateRewriteResponse,
  Level1Starter,
  MoodStickerLabel,
  PlanAnswers,
  ScaffoldingLevel,
  WritingStep,
} from './types';
import { getTodayDateString } from './utils/dateUtils';
import { loadDevicePhotos, saveDevicePhotos } from './utils/photoUtils';
import { checkPrivacy } from './utils/privacyCheck';

function makeDiaryDocId(userId: string, dateStr: string): string {
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeDate = dateStr.replace(/[^0-9-]/g, '');
  return `diary_${safeUid}_${safeDate}`;
}

const EMPTY_PLAN: PlanAnswers = {
  day: '',
  did: '',
  feel: '',
  tomorrow: '',
};

function WriaryApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [studentRecords, setStudentRecords] = useState<DiaryRecord[]>([]);
  const [firestorePhotosByDiary, setFirestorePhotosByDiary] = useState<
    Record<string, string[]>
  >({});
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [activeNotebookId, setActiveNotebookId] = useState<string>('');

  const [view, setView] = useState<AppView>('start');
  const [level, setLevel] = useState<ScaffoldingLevel>(2);
  const userPickedLevelRef = useRef(false);
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [draftDate, setDraftDate] = useState<string>(getTodayDateString());
  const [step, setStep] = useState<WritingStep>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<WritingStep>(1);

  const [topic, setTopic] = useState("Today's Diary");
  const [moodSticker, setMoodSticker] = useState<MoodStickerLabel | null>(null);
  const [planAnswers, setPlanAnswers] = useState<PlanAnswers>(EMPTY_PLAN);
  const [level1Starter, setLevel1Starter] = useState<Level1Starter>('I felt');
  const [level1Blanks, setLevel1Blanks] = useState<string[]>([
    '',
    '',
    '',
    '',
    '',
  ]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [photosDeviceOnly, setPhotosDeviceOnly] = useState(false);
  const [firstDraft, setFirstDraft] = useState('');
  const [lastHintedDraft, setLastHintedDraft] = useState('');
  const [rewrittenDraft, setRewrittenDraft] = useState('');
  const [whatIChanged, setWhatIChanged] = useState('');

  const [hintData, setHintData] = useState<CoachHintResponse | null>(null);
  const [hintsUsed, setHintsUsed] = useState<0 | 1 | 2 | 3>(1);
  const [activeHintView, setActiveHintView] = useState<1 | 2 | 3>(1);
  const [loadingHint, setLoadingHint] = useState(false);

  const [evalData, setEvalData] = useState<EvaluateRewriteResponse | null>(null);
  const [loadingEval, setLoadingEval] = useState(false);

  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isTeacher = Boolean(
    user?.email &&
      user.emailVerified &&
      user.email.toLowerCase() === TEACHER_EMAIL.toLowerCase()
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        const userDocPath = `users/${nextUser.uid}`;
        try {
          const userRef = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(userRef);
          const safeName = (nextUser.displayName || 'Student').slice(
            0,
            FIELD_LIMITS.displayNameMax
          );
          if (snap.exists()) {
            const data = snap.data();
            if (userPickedLevelRef.current) {
              await updateDoc(userRef, {
                currentLevel: level,
                displayName: safeName,
                updatedAt: serverTimestamp(),
              });
            } else {
              const savedLevel = data.currentLevel;
              if (savedLevel === 1 || savedLevel === 2 || savedLevel === 3) {
                setLevel(savedLevel);
              }
            }
          } else {
            const safeEmail = (nextUser.email || '').slice(0, 200);
            const initialLevel = userPickedLevelRef.current ? level : 2;
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: safeName,
              email: safeEmail,
              currentLevel: initialLevel,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setLevel(initialLevel);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, userDocPath);
        }
      } else {
        setStudentRecords([]);
        setRecordsLoading(false);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load only the signed-in student's own diary records for date-check, calendar, and notebook
  useEffect(() => {
    if (!user) return;
    setRecordsLoading(true);
    const path = 'diaries';
    const q = query(collection(db, path), where('userId', '==', user.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: DiaryRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const createdMillis =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: docSnap.id,
            userId: String(data.userId || ''),
            studentName: String(data.studentName || ''),
            date: String(data.date || ''),
            topic: String(data.topic || "Today's Diary"),
            level: (data.level === 1 || data.level === 3 ? data.level : 2) as
              | 1
              | 2
              | 3,
            nextLevel: (data.nextLevel === 1 || data.nextLevel === 3
              ? data.nextLevel
              : 2) as 1 | 2 | 3,
            hintsUsed: Number(data.hintsUsed ?? 1),
            firstDraft: String(data.firstDraft || ''),
            finalDiary: String(data.finalDiary || ''),
            whatIChanged: String(data.whatIChanged || ''),
            moodSticker: data.moodSticker ? String(data.moodSticker) : undefined,
            createdAtMillis: createdMillis,
          };
        });
        items.sort((a, b) => b.createdAtMillis - a.createdAtMillis);
        setStudentRecords(items);
        setRecordsLoading(false);
      },
      (error) => {
        setRecordsLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // Load only the signed-in student's private diary photos (never visible in Teacher View)
  useEffect(() => {
    if (!user) {
      setFirestorePhotosByDiary({});
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'users', user.uid, 'diaryPhotos'),
      (snapshot) => {
        const map: Record<string, string[]> = {};
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data();
          if (Array.isArray(data.photos)) {
            map[docSnap.id] = data.photos
              .filter((p): p is string => typeof p === 'string')
              .slice(0, 2);
          }
        });
        setFirestorePhotosByDiary(map);
      },
      (error) => {
        console.warn('Diary photos cloud sync unavailable, using device storage:', error);
      }
    );

    return () => unsubscribe();
  }, [user]);

  const studentRecordsWithPhotos = useMemo(() => {
    if (!user) return studentRecords;
    return studentRecords.map((rec) => {
      const cloudPhotos = firestorePhotosByDiary[rec.id];
      if (cloudPhotos && cloudPhotos.length > 0) {
        return { ...rec, photos: cloudPhotos, photosDeviceOnly: false };
      }
      const localPhotos = loadDevicePhotos(user.uid, rec.id);
      if (localPhotos && localPhotos.photos.length > 0) {
        return {
          ...rec,
          photos: localPhotos.photos,
          photosDeviceOnly: localPhotos.deviceOnly,
        };
      }
      return rec;
    });
  }, [studentRecords, firestorePhotosByDiary, user]);

  const savedDatesSet = useMemo(
    () => new Set(studentRecords.map((r) => r.date)),
    [studentRecords]
  );

  const existingDiaryForDate = useMemo(
    () => studentRecordsWithPhotos.find((r) => r.date === selectedDate) ?? null,
    [studentRecordsWithPhotos, selectedDate]
  );

  const handleSelectLevel = async (nextLevel: ScaffoldingLevel) => {
    userPickedLevelRef.current = true;
    setLevel(nextLevel);

    if (user) {
      const userDocPath = `users/${user.uid}`;
      try {
        const safeName = (user.displayName || 'Student').slice(
          0,
          FIELD_LIMITS.displayNameMax
        );
        await updateDoc(doc(db, 'users', user.uid), {
          currentLevel: nextLevel,
          displayName: safeName,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userDocPath);
      }
    }
  };

  const handleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google sign-in error:', err);
      setAuthError('Could not complete Google sign-in. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    userPickedLevelRef.current = false;
    await signOut(auth);
    setView('start');
  };

  const resetForNewDiary = (
    nextDiaryLevel: ScaffoldingLevel,
    targetDate: string = getTodayDateString()
  ) => {
    setLevel(nextDiaryLevel);
    setSelectedDate(targetDate);
    setDraftDate(targetDate);
    setStep(1);
    setMaxReachedStep(1);
    setTopic("Today's Diary");
    setMoodSticker(null);
    setPlanAnswers(EMPTY_PLAN);
    setLevel1Starter('I felt');
    setLevel1Blanks(['', '', '', '', '']);
    setPhotos([]);
    setPhotosDeviceOnly(false);
    setFirstDraft('');
    setLastHintedDraft('');
    setRewrittenDraft('');
    setWhatIChanged('');
    setHintData(null);
    setHintsUsed(1);
    setActiveHintView(1);
    setEvalData(null);
    setSavedSuccess(false);
    setSaveError(null);
    setView('write');
  };

  const handleOpenDiaryFromStart = () => {
    if (existingDiaryForDate) {
      setActiveNotebookId(existingDiaryForDate.id);
      setView('notebook');
      return;
    }
    if (savedSuccess || draftDate !== selectedDate) {
      resetForNewDiary(level, selectedDate);
      return;
    }
    setStep(1);
    setView('write');
  };

  const handleOpenDiaryForDateFromCalendar = (dateStr: string) => {
    const existing = studentRecords.find((r) => r.date === dateStr);
    if (existing) {
      setActiveNotebookId(existing.id);
      setView('notebook');
      return;
    }
    resetForNewDiary(level, dateStr);
  };

  const fetchHint = async (
    targetHintStep: 1 | 2 | 3,
    previousHighlight?: string
  ) => {
    if (checkPrivacy(firstDraft).hasPrivateInfo) {
      return;
    }

    setLoadingHint(true);
    try {
      // Note: moodSticker is NEVER sent to the AI
      const res = await fetch('/api/coach/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draft: firstDraft,
          level,
          hintStep: targetHintStep,
          planAnswers,
          previousHighlight,
          selectedDate,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Coach unavailable');
      }

      const received = data as CoachHintResponse;
      const isNoError = Boolean(
        received.noErrors || received.errorCategory === 'none'
      );
      setHintData(received);
      setHintsUsed(isNoError ? 0 : targetHintStep);
      setActiveHintView(isNoError ? 1 : targetHintStep);
      setLastHintedDraft(firstDraft);
    } catch {
      const sentences = (firstDraft.match(/[^.!?]+[.!?]?/g) || [firstDraft])
        .map((s) => s.trim())
        .filter(Boolean);
      const firstSentence = sentences[0] || firstDraft.trim();
      const hasMissingArticle =
        /\b(?:was|is|had|have|saw|watched)\s+(?:busy|fun|great|good|bad|nice|hard|long|math|english|new|big)\s+(?:day|test|exam|movie|book|game)\b/i.test(
          firstDraft
        );
      const hasMissingPrep =
        /\b(?:went|go|walked|walk)\s+(?:school|park|library|cafe|store)\b|\b(?:listen|listened)\s+music\b/i.test(
          firstDraft
        );
      const hasUncountable = /\bhomeworks\b/i.test(firstDraft);
      const allLookClean =
        !hasMissingArticle &&
        !hasMissingPrep &&
        !hasUncountable &&
        sentences.length > 0 &&
        sentences.every(
          (s) =>
            s.split(/\s+/).length >= 3 &&
            /\b(was|were|am|is|are|will|had|went|felt|did|studied|played|ate|watched|visited|took|read|wrote|made)\b/i.test(
              s
            )
        );

      if (allLookClean) {
        setHintData({
          highlightedSentence: '',
          timeline: 'past',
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
        });
        setHintsUsed(0);
        setActiveHintView(1);
        setLastHintedDraft(firstDraft);
      } else {
        const fallbackExample = hasMissingPrep
          ? /listen/i.test(firstSentence)
            ? 'She listened to a happy song.'
            : 'After lunch, he walked to the park.'
          : hasUncountable
          ? 'She had a lot of homework yesterday.'
          : 'Yesterday was a great day.';

        const fallbackExampleKo = hasMissingPrep
          ? '동작 뒤에 알맞은 전치사(작은 연결 단어)를 넣은 예시예요.'
          : hasUncountable
          ? '‘homework’처럼 셀 수 없는 명사는 -s 없이 쓰는 예시예요.'
          : '‘a great day’처럼 단수 명사 앞에 작은 단어(관사)를 넣은 예시예요.';

        const backupLadder = {
          1: {
            praise: 'Great job sharing your day in English!',
            fix: 'Please look at the highlighted sentence.',
            question: 'Read it again. Does it sound natural?',
            koreanHelp: {
              praiseKo: '영어로 오늘 하루를 잘 적어 주었어요!',
              fixKo: '강조된 문장을 천천히 살펴보세요.',
              questionKo: '다시 읽어 볼까요? 자연스럽게 들리나요?',
            },
          },
          2: {
            praise: 'Your ideas are easy to follow.',
            fix: hasMissingPrep
              ? 'I think a small connecting word may be missing.'
              : hasUncountable
              ? 'Check how we count that noun in English.'
              : 'I think a small word may be missing here.',
            question: 'Which small word or ending can fit there?',
            koreanHelp: {
              praiseKo: '글의 흐름이 이해하기 쉬워요.',
              fixKo: '작은 단어나 연결 단어가 빠지지 않았는지 확인해 보세요.',
              questionKo: '그 자리에 어떤 작은 단어나 표현이 들어가면 좋을까요?',
            },
          },
          3: {
            praise: 'Great effort polishing your writing!',
            fix: 'Try using the same pattern as the example below.',
            question: 'Can you use the same pattern in your sentence?',
            koreanHelp: {
              praiseKo: '글을 다듬으려는 노력이 정말 멋져요!',
              fixKo: '아래 예시 문장의 패턴을 내 문장에 써 보세요.',
              questionKo: '같은 패턴을 내 문장에 써 볼까요?',
              exampleKo: fallbackExampleKo,
            },
            examplePattern: fallbackExample,
          },
        };
        const activeBackup = backupLadder[targetHintStep];
        setHintData({
          highlightedSentence: firstSentence,
          timeline: 'past',
          errorCategory: 'missing_small_word',
          noErrors: false,
          praise: activeBackup.praise,
          fix: activeBackup.fix,
          question: activeBackup.question,
          koreanHelp: activeBackup.koreanHelp,
          examplePattern: fallbackExample,
          ladder: backupLadder,
          isUncertain: true,
          usedFallback: true,
        });
        setHintsUsed(targetHintStep);
        setActiveHintView(targetHintStep);
        setLastHintedDraft(firstDraft);
      }
    } finally {
      setLoadingHint(false);
    }
  };

  const evaluateAndProceedToFinish = async () => {
    if (checkPrivacy(rewrittenDraft).hasPrivateInfo) {
      return;
    }

    const isNoErrors = Boolean(
      hintData?.noErrors || hintData?.errorCategory === 'none'
    );

    setLoadingEval(true);
    try {
      const res = await fetch('/api/coach/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstDraft,
          rewrittenDraft,
          highlightedSentence: hintData?.highlightedSentence || '',
          fixFocus: hintData?.fix || '',
          level,
          hintsUsed,
          noErrors: isNoErrors,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Eval error');
      }
      setEvalData(data as EvaluateRewriteResponse);
    } catch {
      const changed = rewrittenDraft.trim() !== firstDraft.trim();
      if (isNoErrors) {
        setEvalData({
          fixed: true,
          encouragement: changed
            ? 'Great job adding a fun detail to your clear diary!'
            : 'Your diary is already clear and accurate. Well done!',
          encouragementKo: changed
            ? '이미 깔끔한 일기에 멋진 내용을 더해 주었어요!'
            : '일기가 이미 정확하고 자연스러워요. 아주 잘했어요!',
          nextLevel: Math.min(3, level + 1) as ScaffoldingLevel,
          usedFallback: true,
        });
      } else {
        const nextLv: ScaffoldingLevel =
          changed && hintsUsed === 1
            ? (Math.min(3, level + 1) as ScaffoldingLevel)
            : !changed && hintsUsed >= 3
            ? (Math.max(1, level - 1) as ScaffoldingLevel)
            : level;
        setEvalData({
          fixed: changed,
          encouragement: changed
            ? 'Great job revising your diary!'
            : 'Good effort! Keep practicing each step.',
          encouragementKo: changed
            ? '일기를 스스로 멋지게 고쳐 썼어요!'
            : '좋은 시도였어요! 다음 일기에서도 함께 연습해요.',
          nextLevel: nextLv,
          usedFallback: true,
        });
      }
    } finally {
      setLoadingEval(false);
      setStep(5);
      setMaxReachedStep((prev) => (prev < 5 ? 5 : prev));
    }
  };

  const handleNext = async () => {
    if (step === 1) {
      setStep(2);
      setMaxReachedStep((prev) => (prev < 2 ? 2 : prev));
      return;
    }

    if (step === 2) {
      if (checkPrivacy(firstDraft).hasPrivateInfo) return;
      if (
        lastHintedDraft &&
        lastHintedDraft !== firstDraft &&
        rewrittenDraft === lastHintedDraft
      ) {
        setRewrittenDraft(firstDraft);
      }
      setStep(3);
      setMaxReachedStep((prev) => (prev < 3 ? 3 : prev));
      if (!hintData || lastHintedDraft !== firstDraft) {
        await fetchHint(1);
      }
      return;
    }

    if (step === 3) {
      if (!rewrittenDraft.trim()) {
        setRewrittenDraft(firstDraft);
      }
      setStep(4);
      setMaxReachedStep((prev) => (prev < 4 ? 4 : prev));
      return;
    }

    if (step === 4) {
      await evaluateAndProceedToFinish();
    }
  };

  const handleBack = () => {
    if (step === 1) {
      setView('start');
      return;
    }
    setStep((prev) => (prev > 1 ? ((prev - 1) as WritingStep) : 1));
  };

  const handleRequestMoreHint = async () => {
    const nextHint = Math.min(3, hintsUsed + 1) as 1 | 2 | 3;
    if (hintData?.ladder?.[nextHint]) {
      const nextStepData = hintData.ladder[nextHint];
      const step3Example =
        (
          hintData.ladder[3]?.examplePattern ||
          hintData.examplePattern ||
          'Yesterday was a great day.'
        ).trim();
      setHintData({
        ...hintData,
        praise: nextStepData.praise,
        fix: nextStepData.fix,
        question: nextStepData.question,
        koreanHelp: nextStepData.koreanHelp,
        examplePattern: step3Example,
      });
      setHintsUsed(nextHint);
      setActiveHintView(nextHint);
      return;
    }
    await fetchHint(nextHint, hintData?.highlightedSentence);
  };

  const handleSave = async () => {
    if (!user) return;
    if (savedDatesSet.has(selectedDate)) {
      setSaveError('Only one diary per date is allowed. This date already has a saved diary.');
      return;
    }

    setSaving(true);
    setSaveError(null);

    const safeTopic = (topic.trim() || "Today's Diary").slice(
      0,
      FIELD_LIMITS.topicMax
    );
    const safeFirstDraft = firstDraft.trim().slice(0, FIELD_LIMITS.draftMax);
    const safeFinalDiary = rewrittenDraft.trim().slice(0, FIELD_LIMITS.draftMax);
    const safeWhatChanged = whatIChanged
      .trim()
      .slice(0, FIELD_LIMITS.whatIChangedMax);
    const safeStudentName = (user.displayName || 'Student').slice(
      0,
      FIELD_LIMITS.displayNameMax
    );
    const recommendedNextLevel = evalData?.nextLevel ?? level;

    const diaryId = makeDiaryDocId(user.uid, selectedDate);
    const diaryPath = `diaries/${diaryId}`;
    const userPath = `users/${user.uid}`;

    const diaryPayload: Record<string, unknown> = {
      userId: user.uid,
      studentName: safeStudentName,
      date: selectedDate,
      topic: safeTopic,
      level,
      nextLevel: recommendedNextLevel,
      hintsUsed,
      firstDraft: safeFirstDraft,
      finalDiary: safeFinalDiary,
      whatIChanged: safeWhatChanged,
      createdAt: serverTimestamp(),
    };

    if (moodSticker) {
      diaryPayload.moodSticker = moodSticker;
    }

    try {
      await setDoc(doc(db, 'diaries', diaryId), diaryPayload);

      await updateDoc(doc(db, 'users', user.uid), {
        currentLevel: recommendedNextLevel,
        displayName: safeStudentName,
        updatedAt: serverTimestamp(),
      });

      if (photos.length > 0) {
        saveDevicePhotos(user.uid, diaryId, photos, false);
        try {
          await setDoc(doc(db, 'users', user.uid, 'diaryPhotos', diaryId), {
            userId: user.uid,
            diaryId,
            photos,
            createdAt: serverTimestamp(),
          });
          setPhotosDeviceOnly(false);
        } catch {
          saveDevicePhotos(user.uid, diaryId, photos, true);
          setPhotosDeviceOnly(true);
        }
      }

      setLevel(recommendedNextLevel);
      setSavedSuccess(true);
    } catch (error) {
      setSaveError('Could not save your diary. Please try again.');
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `${diaryPath} & ${userPath}`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#1F2937]">
      <TopBar
        view={view === 'notebook' ? 'records' : view}
        currentStep={step}
        level={level}
        isSignedIn={Boolean(user)}
        isTeacher={isTeacher}
        onGoHome={() => setView('start')}
        onOpenRecords={() => setView('records')}
        onOpenTeacherView={() => {
          if (isTeacher) setView('teacher');
        }}
        onJumpToStep={(target) => {
          if (target <= maxReachedStep) setStep(target);
        }}
        maxReachedStep={maxReachedStep}
      />

      {!authReady ? (
        <div className="max-w-md mx-auto py-20 px-4 text-center text-[1.125rem] text-[#4B5563]">
          Opening your diary...
        </div>
      ) : view === 'start' ? (
        <StartScreen
          userName={user?.displayName || null}
          userEmail={user?.email || null}
          isTeacher={isTeacher}
          authLoading={authLoading}
          authError={authError}
          level={level}
          selectedDate={selectedDate}
          existingDiaryForDate={existingDiaryForDate}
          savedDatesSet={savedDatesSet}
          onSelectDate={(dateStr) => {
            setSelectedDate(dateStr);
          }}
          onSelectLevel={handleSelectLevel}
          onLogin={handleLogin}
          onLogout={handleLogout}
          onOpenDiary={handleOpenDiaryFromStart}
          onOpenRecords={() => setView('records')}
          onOpenTeacherView={() => {
            if (isTeacher) setView('teacher');
          }}
        />
      ) : view === 'records' && user ? (
        <RecordsView
          records={studentRecordsWithPhotos}
          loading={recordsLoading}
          onBackHome={() => setView('start')}
          onOpenDiaryForDate={handleOpenDiaryForDateFromCalendar}
          onOpenNotebook={(diaryId) => {
            setActiveNotebookId(diaryId);
            setView('notebook');
          }}
        />
      ) : view === 'notebook' && user ? (
        <NotebookView
          records={studentRecordsWithPhotos}
          activeDiaryId={activeNotebookId}
          onSelectDiaryId={(id) => setActiveNotebookId(id)}
          onBackToCalendar={() => setView('records')}
        />
      ) : view === 'teacher' && isTeacher ? (
        <TeacherView onBackHome={() => setView('start')} />
      ) : (
        <WritingFlow
          step={step}
          level={level}
          selectedDate={selectedDate}
          topic={topic}
          onTopicChange={setTopic}
          moodSticker={moodSticker}
          onMoodStickerChange={setMoodSticker}
          planAnswers={planAnswers}
          onPlanChange={(key, val) =>
            setPlanAnswers((prev) => ({ ...prev, [key]: val }))
          }
          level1Starter={level1Starter}
          onLevel1StarterChange={setLevel1Starter}
          level1Blanks={level1Blanks}
          onLevel1BlanksChange={setLevel1Blanks}
          photos={photos}
          photosDeviceOnly={photosDeviceOnly}
          onPhotosChange={setPhotos}
          firstDraft={firstDraft}
          onFirstDraftChange={setFirstDraft}
          rewrittenDraft={rewrittenDraft}
          onRewrittenDraftChange={setRewrittenDraft}
          whatIChanged={whatIChanged}
          onWhatIChangedChange={setWhatIChanged}
          hintData={hintData}
          hintsUsed={hintsUsed}
          activeHintView={activeHintView}
          onSelectHintView={(viewStep) => {
            if (viewStep <= hintsUsed) {
              setActiveHintView(viewStep);
            }
          }}
          loadingHint={loadingHint}
          evalData={evalData}
          loadingEval={loadingEval}
          saving={saving}
          savedSuccess={savedSuccess}
          saveError={saveError}
          isSignedIn={Boolean(user)}
          onBack={handleBack}
          onNext={handleNext}
          onRequestMoreHint={handleRequestMoreHint}
          onSave={handleSave}
          onLogin={handleLogin}
          onOpenRecords={() => setView('records')}
          onStartNewDiary={() =>
            resetForNewDiary(evalData?.nextLevel ?? level, getTodayDateString())
          }
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WriaryApp />
    </ErrorBoundary>
  );
}
