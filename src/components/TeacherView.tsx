import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { ArrowLeft, Lock, Search } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DiaryRecord } from '../types';

interface TeacherViewProps {
  onBackHome: () => void;
}

export function TeacherView({ onBackHome }: TeacherViewProps) {
  const [records, setRecords] = useState<DiaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | '1' | '2' | '3'>('all');

  useEffect(() => {
    const path = 'diaries';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));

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
            studentName: String(data.studentName || 'Student'),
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
            createdAtMillis: createdMillis,
          };
        });
        setRecords(items);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return () => unsubscribe();
  }, []);

  const filteredRecords = records.filter((rec) => {
    const matchesSearch =
      !searchTerm.trim() ||
      rec.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      rec.topic.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLevel =
      levelFilter === 'all' || String(rec.level) === levelFilter;
    return matchesSearch && matchesLevel;
  });

  return (
    <main className="max-w-[960px] mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBackHome}
            className="min-h-[44px] text-[1rem] font-bold text-[#4B5563] hover:text-[#1F2937] inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[1.75rem] sm:text-[2.25rem] font-extrabold text-[#1F2937]">
              Teacher View
            </h1>
            <span className="text-[1rem] font-semibold text-[#4B5563] inline-flex items-center gap-1.5">
              <Lock className="w-4 h-4" />
              Read-only
            </span>
          </div>
          <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
            All students&apos; saved diary records for teacher review only.
          </p>
        </div>

        {/* Read-only filter controls */}
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter by student or topic..."
              aria-label="Filter student records"
              className="w-full min-h-[46px] pl-10 pr-3 py-2 bg-white border border-[#D1D5DB] rounded-xl text-[1rem] text-[#1F2937] placeholder:text-[#6B7280] focus:outline-none focus:border-[#5B3EE0]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F3F4F6] border border-[#E5E7EB] rounded-xl">
            {(['all', '1', '2', '3'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`min-h-[38px] px-3 py-1 rounded-lg text-[1rem] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  levelFilter === lvl
                    ? 'bg-white text-[#1F2937] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#1F2937]'
                }`}
              >
                {lvl === 'all' ? 'All' : `Lv ${lvl}`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-8 diary-card-shadow text-center text-[1.125rem] text-[#4B5563]">
          Loading student learning records...
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-[20px] p-8 diary-card-shadow text-center text-[1.125rem] text-[#374151]">
          No matching student diary records found.
        </div>
      ) : (
        <div className="space-y-5">
          {filteredRecords.map((rec) => (
            <article
              key={rec.id}
              className="bg-white border border-[#E5E7EB] rounded-[20px] p-6 sm:p-7 diary-card-shadow space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F3F4F6]">
                <div className="flex flex-wrap items-center gap-2 text-[1.125rem]">
                  <span className="font-display font-bold text-[#1F2937]">
                    {rec.studentName}
                  </span>
                  <span aria-hidden="true" className="text-[#9CA3AF]">
                    ·
                  </span>
                  <span className="text-[#374151]">{rec.topic}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[1rem] text-[#4B5563] tabular-nums">
                  <span>{rec.date}</span>
                  <span aria-hidden="true">·</span>
                  <span>Level {rec.level}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {rec.hintsUsed} {rec.hintsUsed === 1 ? 'hint' : 'hints'} used
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#FFFDF9] border border-[#E5E7EB] rounded-2xl p-5 space-y-2">
                  <div className="text-[1rem] font-bold text-[#4B5563]">
                    First Draft
                  </div>
                  <p className="text-[1.125rem] text-[#374151] leading-[1.6] whitespace-pre-wrap">
                    {rec.firstDraft}
                  </p>
                </div>

                <div className="bg-[#DFF4EB]/55 border border-[#9FDAC2] rounded-2xl p-5 space-y-2">
                  <div className="text-[1rem] font-bold text-[#135D47]">
                    Final Text
                  </div>
                  <p className="text-[1.125rem] text-[#1F2937] leading-[1.6] whitespace-pre-wrap">
                    {rec.finalDiary}
                  </p>
                </div>
              </div>

              {rec.whatIChanged && (
                <div className="text-[1rem] text-[#374151] pt-1 leading-[1.6]">
                  <span className="font-bold text-[#1F2937]">
                    Student note:{' '}
                  </span>
                  <span>{rec.whatIChanged}</span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
