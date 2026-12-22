'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, deleteDoc, doc, getDocs, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSearch,
  FileText,
  History,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton, StatCard } from '@/components/ui/Primitives';
import { AiResponseView, type MultiModeResult } from '@/components/modules/AiResponseView';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface CourseDoc {
  id: string;
  code: string;
  title: string;
}

interface MaterialDoc {
  id: string;
  title: string;
  courseId: string;
  category: string;
  externalUrl: string;
  extractionStatus?: string;
}

interface ReadyDocument {
  key: string;
  title: string;
  category: string;
  source: 'existing' | 'uploaded';
  status: 'loading' | 'ready' | 'error';
  pageCount?: number;
  text?: string;
  error?: string;
}

interface ImportantQuestion {
  number: number;
  question: string;
  chapter: string;
  importance: 'very_important' | 'important' | 'moderately_important' | 'additional_practice';
  sourceDocument: string;
  sourceLocation: string;
  previousYears?: string | null;
  repetitionCount?: number | null;
  whyImportant: string;
}

interface PotentialQuestion {
  number: number;
  question: string;
  chapter: string;
  supportingMaterial: string;
  reason: string;
}

interface AnalysisResult {
  overview: {
    courseName: string;
    examType: string;
    totalDocuments: number;
    totalQuestionsIdentified: number;
    importantTopicsCount: number;
    repeatedQuestionsCount: number;
    scopeNote?: string;
  };
  importantQuestions: ImportantQuestion[];
  potentialNewQuestions: PotentialQuestion[];
  topicAnalysis: {
    mostImportantChapters: string[];
    frequentlyRepeatedTopics: string[];
    teacherEmphasizedTopics: string[];
    numericalTopics: string[];
    topicsNeedingExtraPrep: string[];
  };
}

interface SavedAnalysisRow {
  id: string;
  courseName: string;
  examType: string;
  documentTitles: string[];
  analysis: AnalysisResult;
  createdAtMs: number;
}

const IMPORTANCE_META: Record<
  ImportantQuestion['importance'],
  { label: string; variant: BadgeVariant }
> = {
  very_important: { label: 'VERY IMPORTANT', variant: 'due' },
  important: { label: 'IMPORTANT', variant: 'active' },
  moderately_important: { label: 'MODERATELY IMPORTANT', variant: 'partial' },
  additional_practice: { label: 'ADDITIONAL PRACTICE', variant: 'waived' },
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export default function QuestionAnalyzerPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();

  const [tab, setTab] = useState<'analyze' | 'history'>('analyze');
  const [courses, setCourses] = useState<CourseDoc[]>([]);
  const [materials, setMaterials] = useState<MaterialDoc[]>([]);
  const [pastAnalyses, setPastAnalyses] = useState<SavedAnalysisRow[]>([]);
  const [fetchingInit, setFetchingInit] = useState(true);

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [showAllSemMats, setShowAllSemMats] = useState(false);
  const [examType, setExamType] = useState<'Midterm 1' | 'Midterm 2' | 'Final Examination'>('Midterm 1');
  const [outputLanguage, setOutputLanguage] = useState<'en' | 'bn' | 'mix'>('en');
  const [docCategoryForUpload, setDocCategoryForUpload] = useState('prev_question');

  const [selectedDocs, setSelectedDocs] = useState<ReadyDocument[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  const [filterImp, setFilterImp] = useState<'all' | ImportantQuestion['importance']>('all');
  const [filterChapter, setFilterChapter] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [expandedMap, setExpandedMap] = useState<Record<number, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [answeringQuestion, setAnsweringQuestion] = useState<string | null>(null);
  const [answerLoading, setAnswerLoading] = useState(false);
  const [generatedAnswer, setGeneratedAnswer] = useState<MultiModeResult | null>(null);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetchingInit(true);
      try {
        const sem = profile.currentSemesterId;
        const [cSnap, mSnap, hSnap] = await Promise.allSettled([
          getDocs(query(collection(db, 'courses'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'materials'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'question_analyses'), where('userId', '==', firebaseUser.uid))),
        ]);

        if (cSnap.status === 'fulfilled') {
          const list = cSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseDoc, 'id'>) }));
          setCourses(list);
          if (list[0]) setSelectedCourseId(list[0].id);
        }
        if (mSnap.status === 'fulfilled') {
          setMaterials(mSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialDoc, 'id'>) })));
        }
        if (hSnap.status === 'fulfilled') {
          const hist = hSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedAnalysisRow, 'id'>) }));
          hist.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
          setPastAnalyses(hist);
        }
      } finally {
        setFetchingInit(false);
      }
    })();
  }, [firebaseUser, profile]);

  const activeCourse = courses.find((c) => c.id === selectedCourseId);

  const visibleMaterials = materials.filter((m) => {
    if (showAllSemMats || !activeCourse) return true;
    return (
      m.courseId.toUpperCase() === activeCourse.code.toUpperCase() ||
      m.courseId === activeCourse.id
    );
  });

  const deleteSavedAnalysis = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'question_analyses', id));
    } catch {
      // ignore if local fallback id
    }
    setPastAnalyses((prev) => prev.filter((row) => row.id !== id));
  };

  const clearAllSavedAnalyses = async () => {
    if (pastAnalyses.length === 0) return;
    await Promise.allSettled(pastAnalyses.map((r) => deleteDoc(doc(db, 'question_analyses', r.id))));
    setPastAnalyses([]);
  };

  const toggleExistingMaterial = async (mat: MaterialDoc) => {
    const key = `existing_${mat.id}`;
    const exists = selectedDocs.some((d) => d.key === key);
    if (exists) {
      setSelectedDocs((prev) => prev.filter((d) => d.key !== key));
      return;
    }

    setSelectedDocs((prev) => [
      ...prev,
      { key, title: mat.title, category: mat.category, source: 'existing', status: 'loading' },
    ]);

    try {
      const token = await firebaseUser!.getIdToken();
      const res = await fetch('/api/question-analyzer/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mode: 'existing', materialId: mat.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not extract document');

      setSelectedDocs((prev) =>
        prev.map((d) =>
          d.key === key ? { ...d, status: 'ready', pageCount: data.pageCount, text: data.text } : d
        )
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Extraction failed';
      setSelectedDocs((prev) =>
        prev.map((d) => (d.key === key ? { ...d, status: 'error', error: msg } : d))
      );
    }
  };

  const handleUploadNewFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0 || !firebaseUser) return;

    const token = await firebaseUser.getIdToken();

    for (const file of files) {
      const key = `upload_${file.name}_${Date.now()}_${Math.random()}`;
      setSelectedDocs((prev) => [
        ...prev,
        { key, title: file.name, category: docCategoryForUpload, source: 'uploaded', status: 'loading' },
      ]);

      try {
        if (file.size > 3.1 * 1024 * 1024) {
          throw new Error('File > 3 MB direct upload limit. Add via Public Google Drive link in Materials instead.');
        }
        const b64 = await fileToBase64(file);
        const res = await fetch('/api/question-analyzer/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            mode: 'upload',
            fileName: file.name,
            mimeType: file.type || 'application/pdf',
            fileBase64: b64,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload OCR failed');

        setSelectedDocs((prev) =>
          prev.map((d) =>
            d.key === key ? { ...d, status: 'ready', pageCount: data.pageCount, text: data.text } : d
          )
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to extract file';
        setSelectedDocs((prev) =>
          prev.map((d) => (d.key === key ? { ...d, status: 'error', error: msg } : d))
        );
      }
    }
    e.target.value = '';
  };

  const readyDocs = selectedDocs.filter((d) => d.status === 'ready' && d.text);
  const hasLoadingDocs = selectedDocs.some((d) => d.status === 'loading');

  const runAnalysis = async () => {
    if (!firebaseUser || readyDocs.length === 0 || analyzing) return;
    setAnalyzing(true);
    setErrorMsg('');
    setAnalysis(null);

    try {
      const token = await firebaseUser.getIdToken();
      const cName = activeCourse ? `${activeCourse.code} — ${activeCourse.title}` : 'Selected Course';
      const res = await fetch('/api/question-analyzer/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          courseId: activeCourse?.id ?? null,
          courseName: cName,
          examType,
          outputLanguage,
          documents: readyDocs.map((d) => ({ title: d.title, category: d.category, text: d.text! })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed.');
      setAnalysis(data.analysis as AnalysisResult);
      setPastAnalyses((prev) => [
        {
          id: data.id || Date.now().toString(),
          courseName: cName,
          examType,
          documentTitles: readyDocs.map((d) => d.title),
          analysis: data.analysis as AnalysisResult,
          createdAtMs: Date.now(),
        },
        ...prev,
      ]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const generateQuestionAnswer = async (questionText: string) => {
    if (!firebaseUser) return;
    setAnsweringQuestion(questionText);
    setAnswerLoading(true);
    setGeneratedAnswer(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/ai/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          prompt: questionText,
          courseId: activeCourse?.id ?? '',
          mode: 'exam_ready',
          marks: 10,
          outputLanguage,
        }),
      });
      const data = await res.json();
      if (data.result) setGeneratedAnswer(data.result as MultiModeResult);
    } finally {
      setAnswerLoading(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const chapters = analysis
    ? Array.from(new Set(analysis.importantQuestions.map((q) => q.chapter).filter(Boolean)))
    : [];

  const filteredQuestions = (analysis?.importantQuestions ?? []).filter((q) => {
    if (filterImp !== 'all' && q.importance !== filterImp) return false;
    if (filterChapter !== 'all' && q.chapter !== filterChapter) return false;
    if (searchQ.trim() && !q.question.toLowerCase().includes(searchQ.toLowerCase()) && !q.chapter.toLowerCase().includes(searchQ.toLowerCase())) {
      return false;
    }
    return true;
  });

  const copyAllImportant = () => {
    if (!analysis) return;
    const text = filteredQuestions
      .map((q) => `${q.number}. [${IMPORTANCE_META[q.importance].label}] ${q.question} (${q.chapter})`)
      .join('\n\n');
    copyText('ALL', text);
  };

  return (
    <AppShell title="Question Analyzer">
      <div className="space-y-5">
        {/* Top Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('analyze')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                tab === 'analyze' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <FileSearch size={15} /> New Analysis
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                tab === 'history' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <History size={15} /> Saved Analyses ({pastAnalyses.length})
            </button>
          </div>
        </div>

        {/* SAVED ANALYSES HISTORY WITH DELETE & CLEAR ALL */}
        {tab === 'history' && (
          <Card className="overflow-hidden print:hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0A2259]">Previous Question Analyses ({pastAnalyses.length})</h2>
              {pastAnalyses.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllSavedAnalyses}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={12} /> Clear All
                </button>
              )}
            </div>
            {pastAnalyses.length === 0 ? (
              <EmptyState icon={<History size={18} />} title="No saved analyses yet" description="Completed exam analyses appear here automatically." />
            ) : (
              <div className="divide-y divide-slate-100">
                {pastAnalyses.map((row) => (
                  <div
                    key={row.id}
                    onClick={() => {
                      setAnalysis(row.analysis);
                      setTab('analyze');
                    }}
                    className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#0A2259] truncate">{row.courseName}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {row.examType} • {row.documentTitles.length} doc(s) •{' '}
                        {new Date(row.createdAtMs).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="active">OPEN</Badge>
                      <button
                        type="button"
                        onClick={(e) => deleteSavedAnalysis(e, row.id)}
                        className="p-1.5 rounded-lg border border-slate-200 text-red-500 hover:bg-red-50"
                        aria-label="Delete saved analysis"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === 'analyze' && (
          <>
            {/* Colored Filled Question Analyzer Setup Card */}
            <div className="rounded-2xl overflow-hidden border border-[#0D7366]/25 bg-[#E6F4F1] dark:bg-[#0D211E] shadow-sm print:hidden">
              {/* Rich Filled Deep Teal Banner */}
              <div className="bg-[#0A2259] px-5 py-4 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-white/15 shrink-0">
                    <FileSearch size={20} />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold">AI-Powered Exam Question Analyzer</h2>
                    <p className="text-[11px] sm:text-xs text-white/85">
                      Select course, combine multiple PDFs &amp; slides, pick exam type — one-click analysis.
                    </p>
                  </div>
                </div>
                <Badge variant="active">AUTO ANALYST</Badge>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                {fetchingInit ? (
                  <Skeleton className="h-24" />
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-white/95 dark:bg-[#0C1715] border border-slate-200/80">
                      <div>
                        <label className="block text-xs font-bold text-[#0D7366] mb-1">A. Select Course</label>
                        <select
                          value={selectedCourseId}
                          onChange={(e) => setSelectedCourseId(e.target.value)}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                        >
                          {courses.length === 0 ? (
                            <option value="">No courses found in Admin yet</option>
                          ) : (
                            courses.map((c) => (
                              <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                            ))
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#0D7366] mb-1">Output Language</label>
                        <select
                          value={outputLanguage}
                          onChange={(e) => setOutputLanguage(e.target.value as 'en' | 'bn' | 'mix')}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                        >
                          <option value="en">Academic English</option>
                          <option value="mix">English + বাংলা Explanations</option>
                          <option value="bn">বাংলা (Bangla)</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-3 p-3.5 rounded-2xl bg-white/95 dark:bg-[#0C1715] border border-slate-200/80">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0D7366]">
                          B. Study Materials (Select Existing &amp;/or Upload New PDFs)
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                          <input type="checkbox" checked={showAllSemMats} onChange={(e) => setShowAllSemMats(e.target.checked)} />
                          Show all semester files
                        </label>
                      </div>

                      {visibleMaterials.length === 0 ? (
                        <p className="text-xs text-slate-500">No saved materials found for this course—upload PDFs below.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                          {visibleMaterials.map((mat) => {
                            const key = `existing_${mat.id}`;
                            const picked = selectedDocs.some((d) => d.key === key);
                            return (
                              <button
                                key={mat.id}
                                type="button"
                                onClick={() => toggleExistingMaterial(mat)}
                                className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-all ${
                                  picked
                                    ? 'bg-[#0D7366]/12 border-[#0D7366] text-slate-900'
                                    : 'bg-slate-50 border-slate-200 text-slate-700'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText size={14} className="text-[#0D7366] shrink-0" />
                                  <div className="min-w-0">
                                    <p className="font-bold truncate">{mat.title}</p>
                                    <p className="text-[10px] text-slate-500">{mat.courseId} • {mat.category.replace('_', ' ')}</p>
                                  </div>
                                </div>
                                <Badge variant={picked ? 'active' : 'inactive'}>{picked ? 'SELECTED' : 'SELECT'}</Badge>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
                        <select
                          value={docCategoryForUpload}
                          onChange={(e) => setDocCategoryForUpload(e.target.value)}
                          className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                        >
                          <option value="prev_question">Question Bank</option>
                          <option value="slide">Lecture Slides</option>
                          <option value="lecture_note">Teacher&apos;s Notes / Sheet</option>
                          <option value="syllabus">Course Syllabus</option>
                          <option value="reference">Reference Book</option>
                          <option value="suggestion">Teacher Suggestions</option>
                        </select>

                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D7366]/10 border border-[#0D7366]/30 text-xs font-bold text-[#0D7366] cursor-pointer hover:bg-[#0D7366]/20">
                          <Upload size={14} /> Upload PDFs / Scans (≤ 3 MB each)
                          <input type="file" multiple accept=".pdf,image/*,.txt" onChange={handleUploadNewFiles} className="hidden" />
                        </label>
                      </div>

                      {selectedDocs.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {selectedDocs.map((d) => (
                            <div key={d.key} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 truncate">{d.title}</p>
                                {d.status === 'loading' && <p className="text-[11px] text-[#0D7366]">Extracting text / running OCR...</p>}
                                {d.status === 'ready' && <p className="text-[11px] text-emerald-600">Ready ({d.pageCount ?? 1} page/chunk)</p>}
                                {d.status === 'error' && <p className="text-[11px] text-red-500">{d.error}</p>}
                              </div>
                              <button
                                type="button"
                                onClick={() => setSelectedDocs((p) => p.filter((x) => x.key !== d.key))}
                                className="p-1 text-slate-400 hover:text-red-500"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-[#0C1715] border border-slate-200/80 space-y-2">
                      <label className="block text-xs font-bold text-[#0D7366]">C. Examination Type</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['Midterm 1', 'Midterm 2', 'Final Examination'] as const).map((ex) => (
                          <button
                            key={ex}
                            type="button"
                            onClick={() => setExamType(ex)}
                            className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all ${
                              examType === ex
                                ? 'bg-[#0D7366] text-white border-[#0D7366] shadow-sm'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {ex}
                          </button>
                        ))}
                      </div>
                    </div>

                    {errorMsg && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
                        <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={analyzing || hasLoadingDocs || readyDocs.length === 0}
                      onClick={runAnalysis}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs sm:text-sm font-bold shadow-sm disabled:opacity-50"
                    >
                      <Sparkles size={16} />
                      {analyzing
                        ? 'Cross-Analyzing All Documents...'
                        : hasLoadingDocs
                        ? 'Extracting PDFs...'
                        : `Analyze Questions (${readyDocs.length} Ready)`}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {analyzing && (
              <Card className="p-5 space-y-3">
                <Skeleton className="h-6 w-64" />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
                <Skeleton className="h-28 w-full" />
              </Card>
            )}

            {analysis && !analyzing && (
              <div className="space-y-5 animate-fs-in">
                <Card className="p-4 flex flex-wrap items-center justify-between gap-2.5 bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366]/30">
                  <div>
                    <h3 className="text-base font-extrabold text-[#0A2259]">
                      {analysis.overview.courseName} — {analysis.overview.examType}
                    </h3>
                    {analysis.overview.scopeNote && (
                      <p className="text-xs text-slate-600 mt-0.5">{analysis.overview.scopeNote}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={copyAllImportant}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700"
                    >
                      {copiedId === 'ALL' ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                      Copy All
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0A2259] text-white text-xs font-semibold"
                    >
                      <Printer size={13} /> Export / Print PDF
                    </button>
                  </div>
                </Card>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <StatCard label="Docs Analyzed" value={`${analysis.overview.totalDocuments}`} icon={<FileText size={17} />} accent="navy" />
                  <StatCard label="Questions Found" value={`${analysis.overview.totalQuestionsIdentified}`} icon={<FileSearch size={17} />} accent="blue" />
                  <StatCard label="Important Topics" value={`${analysis.overview.importantTopicsCount}`} icon={<BookOpen size={17} />} accent="cyan" />
                  <StatCard label="Repeated Found" value={`${analysis.overview.repeatedQuestionsCount}`} icon={<CheckCircle2 size={17} />} accent="success" />
                </div>

                <Card className="p-3.5 flex flex-col sm:flex-row gap-2.5 print:hidden">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      placeholder="Search questions or chapters..."
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <select
                    value={filterImp}
                    onChange={(e) => setFilterImp(e.target.value as typeof filterImp)}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <option value="all">All Importance Levels</option>
                    <option value="very_important">Very Important</option>
                    <option value="important">Important</option>
                    <option value="moderately_important">Moderately Important</option>
                    <option value="additional_practice">Additional Practice</option>
                  </select>
                  <select
                    value={filterChapter}
                    onChange={(e) => setFilterChapter(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <option value="all">All Chapters</option>
                    {chapters.map((ch) => <option key={ch} value={ch}>{ch}</option>)}
                  </select>
                </Card>

                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-[#0A2259]">
                    Important Exam Questions ({filteredQuestions.length})
                  </h4>
                  {filteredQuestions.map((q) => {
                    const meta = IMPORTANCE_META[q.importance] ?? IMPORTANCE_META.important;
                    const expanded = expandedMap[q.number] ?? true;
                    return (
                      <Card key={q.number} className="p-4 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="h-6 px-2 rounded-lg bg-[#0A2259] text-white text-xs font-bold inline-flex items-center">
                              Q{q.number}
                            </span>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            <Badge variant="waived">{q.chapter}</Badge>
                            {q.repetitionCount ? (
                              <Badge variant="active">Repeated {q.repetitionCount}×</Badge>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-1.5 print:hidden">
                            <button
                              type="button"
                              onClick={() => copyText(`q_${q.number}`, q.question)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                              aria-label="Copy question"
                            >
                              {copiedId === `q_${q.number}` ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedMap((p) => ({ ...p, [q.number]: !expanded }))}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                            >
                              {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          </div>
                        </div>

                        <p className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                          {q.question}
                        </p>

                        {expanded && (
                          <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                            <p className="text-slate-700 leading-relaxed">
                              <strong>Why Important:</strong> {q.whyImportant}
                            </p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                              <span><strong>Source:</strong> {q.sourceDocument} ({q.sourceLocation || 'Unavailable'})</span>
                              {q.previousYears && <span><strong>Years:</strong> {q.previousYears}</span>}
                            </div>
                            <button
                              type="button"
                              onClick={() => generateQuestionAnswer(q.question)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D7366] text-white text-xs font-semibold print:hidden"
                            >
                              <Sparkles size={12} /> Generate Exam Answer
                            </button>
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>

                {analysis.potentialNewQuestions?.length > 0 && (
                  <Card className="p-4 sm:p-5 space-y-3 border-2 border-[#0D7366]/30 bg-[#E6F4F1]/40 dark:bg-[#0D211E]/50">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#0D7366]">
                        AI-Generated Potential New Questions
                      </h4>
                      <Badge variant="pending">POTENTIAL / NOT FROM PAST EXAMS</Badge>
                    </div>
                    <div className="space-y-2.5">
                      {analysis.potentialNewQuestions.map((pq) => (
                        <div key={pq.number} className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge variant="waived">{pq.chapter}</Badge>
                            <button
                              type="button"
                              onClick={() => generateQuestionAnswer(pq.question)}
                              className="text-[11px] font-bold text-[#0D7366] hover:underline print:hidden"
                            >
                              Generate Answer →
                            </button>
                          </div>
                          <p className="text-sm font-bold text-slate-900">{pq.number}. {pq.question}</p>
                          <p className="text-xs text-slate-600">
                            <strong>Supporting Material:</strong> {pq.supportingMaterial} — {pq.reason}
                          </p>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {analysis.topicAnalysis && (
                  <Card className="p-4 sm:p-5 space-y-3">
                    <h4 className="text-sm font-bold text-[#0A2259]">Topic &amp; Chapter Analysis</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <p className="font-bold text-[#0D7366]">Most Important Chapters</p>
                        {analysis.topicAnalysis.mostImportantChapters?.map((t, i) => <p key={i}>• {t}</p>)}
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <p className="font-bold text-emerald-700">Frequently Repeated Topics</p>
                        {analysis.topicAnalysis.frequentlyRepeatedTopics?.map((t, i) => <p key={i}>• {t}</p>)}
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <p className="font-bold text-amber-700">Teacher Emphasized &amp; Numericals</p>
                        {analysis.topicAnalysis.teacherEmphasizedTopics?.map((t, i) => <p key={i}>• {t}</p>)}
                        {analysis.topicAnalysis.numericalTopics?.map((t, i) => <p key={`n_${i}`}>• [Math] {t}</p>)}
                      </div>
                    </div>
                  </Card>
                )}
              </div>
            )}
          </>
        )}

        {answeringQuestion && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 print:hidden">
            <Card className="w-full max-w-2xl max-h-[88vh] overflow-y-auto p-4 sm:p-6 space-y-4 rounded-t-2xl sm:rounded-2xl animate-fs-drawer">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <p className="text-sm font-bold text-[#0A2259]">Answer: {answeringQuestion}</p>
                <button
                  type="button"
                  onClick={() => setAnsweringQuestion(null)}
                  className="p-1.5 rounded-lg bg-slate-100 text-slate-600"
                >
                  <X size={16} />
                </button>
              </div>
              {answerLoading ? (
                <div className="space-y-3"><Skeleton className="h-6 w-44" /><Skeleton className="h-32 w-full" /></div>
              ) : generatedAnswer ? (
                <AiResponseView data={generatedAnswer} />
              ) : null}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
