'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, deleteDoc, doc, getDocs, query, where } from 'firebase/firestore';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Check,
  Copy,
  FileSearch,
  FileText,
  History,
  ListChecks,
  Printer,
  Repeat,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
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

interface TopicPriorityRow {
  topic: string;
  rank: 'A' | 'B' | 'C';
  timesAsked: string;
  usualMarks: string;
  reason: string;
  source: string;
}

interface RepeatedQ {
  question: string;
  years: string;
  marks: string;
  type: string;
  note: string;
}

interface ProbableGroup {
  marksGroup: string;
  questions: {
    number: number;
    question: string;
    tag: string;
    topic: string;
    source: string;
  }[];
}

interface MathBlock {
  topic: string;
  formula: string;
  problemTypes: string[];
  workedExample?: {
    problem: string;
    steps: string[];
    finalAnswer: string;
  };
}

interface StudyPlanRow {
  rank: 'A' | 'B' | 'C';
  topic: string;
  pagesOrSlides: string;
  actionNote: string;
}

interface NewAnalysisResult {
  summary: {
    course: string;
    exam: string;
    scope: string;
    materialsUsed: string[];
    flaggedMaterials?: string[];
    confidence: 'High' | 'Medium' | 'Low';
    theoryMathRatio?: string;
    disclaimer?: string;
  };
  topicPriorityTable: TopicPriorityRow[];
  repeatedQuestions?: RepeatedQ[];
  probableQuestionsByMarks: ProbableGroup[];
  mathSection?: MathBlock[] | null;
  studyPlan: StudyPlanRow[];
  gaps?: string[];
}

interface SavedAnalysisRow {
  id: string;
  courseName: string;
  examType: string;
  documentTitles: string[];
  analysis: NewAnalysisResult;
  createdAtMs: number;
}

const RANK_BADGE: Record<'A' | 'B' | 'C', { label: string; variant: BadgeVariant }> = {
  A: { label: 'RANK A • MUST PREPARE', variant: 'due' },
  B: { label: 'RANK B • IMPORTANT', variant: 'active' },
  C: { label: 'RANK C • IF TIME PERMITS', variant: 'waived' },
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
  const [docCategoryForUpload, setDocCategoryForUpload] = useState('prev_question');
  const [examScope, setExamScope] = useState('');
  const [markDistribution, setMarkDistribution] = useState('');
  const [teacherHints, setTeacherHints] = useState('');

  const [selectedDocs, setSelectedDocs] = useState<ReadyDocument[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [analysis, setAnalysis] = useState<NewAnalysisResult | null>(null);

  const [rankFilter, setRankFilter] = useState<'ALL' | 'A' | 'B' | 'C'>('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [answeringQuestion, setAnsweringQuestion] = useState<string | null>(null);
  const [answerMarks, setAnswerMarks] = useState<number>(10);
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
    return m.courseId.toUpperCase() === activeCourse.code.toUpperCase() || m.courseId === activeCourse.id;
  });

  const deleteSavedAnalysis = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'question_analyses', id));
    } catch {
      // ignore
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
    if (selectedDocs.some((d) => d.key === key)) {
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
        prev.map((d) => (d.key === key ? { ...d, status: 'ready', pageCount: data.pageCount, text: data.text } : d))
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Extraction failed';
      setSelectedDocs((prev) => prev.map((d) => (d.key === key ? { ...d, status: 'error', error: msg } : d)));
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
          throw new Error('File > 3 MB direct limit. Add via Public Google Drive link in Materials.');
        }
        const b64 = await fileToBase64(file);
        const res = await fetch('/api/question-analyzer/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ mode: 'upload', fileName: file.name, mimeType: file.type || 'application/pdf', fileBase64: b64 }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload OCR failed');

        setSelectedDocs((prev) =>
          prev.map((d) => (d.key === key ? { ...d, status: 'ready', pageCount: data.pageCount, text: data.text } : d))
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to extract file';
        setSelectedDocs((prev) => prev.map((d) => (d.key === key ? { ...d, status: 'error', error: msg } : d)));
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
          examScope,
          markDistribution,
          teacherHints,
          documents: readyDocs.map((d) => ({ title: d.title, category: d.category, text: d.text! })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Analysis failed.');
      setAnalysis(data.analysis as NewAnalysisResult);
      setPastAnalyses((prev) => [
        {
          id: data.id || Date.now().toString(),
          courseName: cName,
          examType,
          documentTitles: readyDocs.map((d) => d.title),
          analysis: data.analysis as NewAnalysisResult,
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

  const generateQuestionAnswer = async (questionText: string, marksLabel: string) => {
    if (!firebaseUser) return;
    const mNum = parseInt(marksLabel, 10);
    const cleanMarks = [2, 3, 5, 7, 10].includes(mNum) ? mNum : 10;
    setAnswerMarks(cleanMarks);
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
          marks: cleanMarks,
          outputLanguage: 'mix',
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

  const filteredPriority = (analysis?.topicPriorityTable ?? []).filter((r) => {
    if (rankFilter !== 'ALL' && r.rank !== rankFilter) return false;
    if (searchQ.trim() && !r.topic.toLowerCase().includes(searchQ.toLowerCase()) && !r.reason.toLowerCase().includes(searchQ.toLowerCase())) {
      return false;
    }
    return true;
  });

  const copyAllProbable = () => {
    if (!analysis?.probableQuestionsByMarks) return;
    const text = analysis.probableQuestionsByMarks
      .map((grp) => `${grp.marksGroup}\n${grp.questions.map((q) => `${q.number}. [${q.tag}] ${q.question}`).join('\n')}`)
      .join('\n\n');
    copyText('ALL', text);
  };

  return (
    <AppShell title="Question Analyzer">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('analyze')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border ${
                tab === 'analyze' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <FileSearch size={15} /> New Analysis
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border ${
                tab === 'history' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <History size={15} /> Saved Analyses ({pastAnalyses.length})
            </button>
          </div>
        </div>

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
                      if (row.analysis && 'topicPriorityTable' in row.analysis) {
                        setAnalysis(row.analysis);
                        setTab('analyze');
                      }
                    }}
                    className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#0A2259] truncate">{row.courseName}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {row.examType} • {row.documentTitles.length} doc(s) • {new Date(row.createdAtMs).toLocaleDateString()}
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
            <div className="rounded-2xl overflow-hidden border border-[#0D7366]/25 bg-[#E6F4F1] dark:bg-[#0D211E] shadow-sm print:hidden">
              <div className="bg-[#0A2259] px-5 py-4 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-white/15 shrink-0"><FileSearch size={20} /></div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold">Fin Space Question Analyzer</h2>
                    <p className="text-[11px] sm:text-xs text-white/85">
                      Evidence-based Topic Ranking (A/B/C), Repeated Questions &amp; Study Plan
                    </p>
                  </div>
                </div>
                <Badge variant="active">EVIDENCE AI</Badge>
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
                            courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#0D7366] mb-1">B. Examination Type</label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['Midterm 1', 'Midterm 2', 'Final Examination'] as const).map((ex) => (
                            <button
                              key={ex}
                              type="button"
                              onClick={() => setExamType(ex)}
                              className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition-all ${
                                examType === ex ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {ex === 'Final Examination' ? 'Final' : ex}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 p-3.5 rounded-2xl bg-white/95 dark:bg-[#0C1715] border border-slate-200/80">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0D7366]">
                          C. Study Materials (Select Existing &amp;/or Upload PDFs)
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
                                  picked ? 'bg-[#0D7366]/12 border-[#0D7366] text-slate-900' : 'bg-slate-50 border-slate-200 text-slate-700'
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
                          <option value="prev_question">Past Questions</option>
                          <option value="slide">Lecture Slides</option>
                          <option value="lecture_note">Class Notes</option>
                          <option value="syllabus">Syllabus</option>
                          <option value="reference">Book Chapter</option>
                        </select>

                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D7366]/10 border border-[#0D7366]/30 text-xs font-bold text-[#0D7366] cursor-pointer">
                          <Upload size={14} /> Upload PDFs / Scans (≤ 3 MB)
                          <input type="file" multiple accept=".pdf,image/*,.txt" onChange={handleUploadNewFiles} className="hidden" />
                        </label>
                      </div>

                      {selectedDocs.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {selectedDocs.map((d) => (
                            <div key={d.key} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 truncate">{d.title}</p>
                                {d.status === 'loading' && <p className="text-[11px] text-[#0D7366]">Extracting text / OCR...</p>}
                                {d.status === 'ready' && <p className="text-[11px] text-emerald-600">Ready ({d.pageCount ?? 1} page/chunk)</p>}
                                {d.status === 'error' && <p className="text-[11px] text-red-500">{d.error}</p>}
                              </div>
                              <button type="button" onClick={() => setSelectedDocs((p) => p.filter((x) => x.key !== d.key))} className="p-1 text-slate-400 hover:text-red-500">
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Optional Exam Scope, Mark Distribution & Teacher Hints */}
                    <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-[#0C1715] border border-slate-200/80 space-y-2">
                      <p className="text-xs font-bold text-[#0D7366]">D. Optional Context (Improves Scope &amp; Rank Accuracy)</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input placeholder="Exam Scope (e.g. Ch 1–4)" value={examScope} onChange={(e) => setExamScope(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                        <input placeholder="Mark Pattern (e.g. 2+5+10)" value={markDistribution} onChange={(e) => setMarkDistribution(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                        <input placeholder="Teacher's Hints (optional)" value={teacherHints} onChange={(e) => setTeacherHints(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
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
                        ? 'Running 7-Step Analysis...'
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
                <Skeleton className="h-28 w-full" />
              </Card>
            )}

            {/* 7-SECTION RESULT DASHBOARD */}
            {analysis && !analyzing && (
              <div className="space-y-5 animate-fs-in">
                {/* 1. Summary Card */}
                <Card className="p-4 sm:p-5 space-y-3 bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366]/30">
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-[#0A2259]">
                          {analysis.summary.course} — {analysis.summary.exam}
                        </h3>
                        <Badge
                          variant={
                            analysis.summary.confidence === 'High'
                              ? 'paid'
                              : analysis.summary.confidence === 'Medium'
                              ? 'partial'
                              : 'due'
                          }
                        >
                          CONFIDENCE: {analysis.summary.confidence.toUpperCase()}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200">
                        <strong>Scope:</strong> {analysis.summary.scope}
                        {analysis.summary.theoryMathRatio ? ` • ${analysis.summary.theoryMathRatio}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        <strong>Materials Used:</strong> {analysis.summary.materialsUsed.join(', ')}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 print:hidden">
                      <button type="button" onClick={copyAllProbable} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700">
                        {copiedId === 'ALL' ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                        Copy Questions
                      </button>
                      <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
                        <Printer size={13} /> Print / PDF
                      </button>
                    </div>
                  </div>

                  {analysis.summary.flaggedMaterials && analysis.summary.flaggedMaterials.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      <strong>Flagged Materials:</strong> {analysis.summary.flaggedMaterials.join(' • ')}
                    </div>
                  )}

                  <p className="text-[11px] font-semibold text-[#0D7366] flex items-center gap-1.5">
                    <ShieldAlert size={13} />
                    {analysis.summary.disclaimer || 'These are predictions based on the uploaded materials, not a guarantee.'}
                  </p>
                </Card>

                {/* 2. Topic Priority Table (Rank A / B / C) */}
                <Card className="overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <h4 className="text-sm font-bold text-[#0A2259]">
                      Topic Priority Table (Rank A / B / C)
                    </h4>
                    <div className="flex flex-wrap items-center gap-2 print:hidden">
                      <div className="relative">
                        <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
                        <input
                          placeholder="Search topics..."
                          value={searchQ}
                          onChange={(e) => setSearchQ(e.target.value)}
                          className="pl-7 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      {(['ALL', 'A', 'B', 'C'] as const).map((rk) => (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => setRankFilter(rk)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            rankFilter === rk ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {rk === 'ALL' ? 'All' : `Rank ${rk}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {filteredPriority.map((row, i) => {
                      const rm = RANK_BADGE[row.rank] ?? RANK_BADGE.B;
                      return (
                        <div key={i} className="p-4 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900">{row.topic}</span>
                            <div className="flex items-center gap-1.5">
                              <Badge variant={rm.variant}>{rm.label}</Badge>
                              <Badge variant="waived">{row.usualMarks}</Badge>
                            </div>
                          </div>
                          <p className="text-xs text-slate-700 leading-relaxed">{row.reason}</p>
                          <p className="text-[11px] text-slate-500">
                            <strong>Asked:</strong> {row.timesAsked} • <strong>Source:</strong> {row.source}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                {/* 3. Repeated Questions */}
                {analysis.repeatedQuestions && analysis.repeatedQuestions.length > 0 && (
                  <Card className="p-4 sm:p-5 space-y-3">
                    <h4 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
                      <Repeat size={15} className="text-[#0D7366]" /> Repeated Questions
                    </h4>
                    <div className="space-y-2.5">
                      {analysis.repeatedQuestions.map((rq, idx) => (
                        <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="active">{rq.years}</Badge>
                            <Badge variant="waived">{rq.marks}</Badge>
                            <Badge variant="inactive">{rq.type}</Badge>
                          </div>
                          <p className="text-sm font-bold text-slate-900">{rq.question}</p>
                          <p className="text-xs text-slate-600">{rq.note}</p>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* 4. Probable Questions Grouped by Marks */}
                <div className="space-y-3">
                  <h4 className="text-sm font-bold text-[#0A2259]">
                    Probable Questions (Grouped by Marks)
                  </h4>
                  {analysis.probableQuestionsByMarks?.map((grp, gIdx) => (
                    <Card key={gIdx} className="overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#0A2259] text-white text-xs font-bold flex items-center justify-between">
                        <span>{grp.marksGroup}</span>
                        <span>{grp.questions.length} Question(s)</span>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {grp.questions.map((q) => (
                          <div key={q.number} className="p-4 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant={q.tag.toLowerCase().includes('past') ? 'paid' : 'pending'}>
                                  {q.tag}
                                </Badge>
                                <Badge variant="waived">{q.topic}</Badge>
                              </div>
                              <button
                                type="button"
                                onClick={() => copyText(`pq_${gIdx}_${q.number}`, q.question)}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 print:hidden"
                              >
                                {copiedId === `pq_${gIdx}_${q.number}` ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                              </button>
                            </div>
                            <p className="text-sm font-bold text-slate-900 leading-snug">
                              {q.number}. {q.question}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span>Source: {q.source}</span>
                              <button
                                type="button"
                                onClick={() => generateQuestionAnswer(q.question, grp.marksGroup)}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#0D7366] text-white font-semibold print:hidden"
                              >
                                <Sparkles size={11} /> Write {grp.marksGroup} Answer
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  ))}
                </div>

                {/* 5. Math / Problem Section (If Relevant) */}
                {analysis.mathSection && analysis.mathSection.length > 0 && (
                  <Card className="p-4 sm:p-5 space-y-3">
                    <h4 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
                      <Calculator size={16} className="text-[#0D7366]" /> Math &amp; Problem Section (English Step-by-Step)
                    </h4>
                    <div className="space-y-3">
                      {analysis.mathSection.map((m, i) => (
                        <div key={i} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <p className="text-sm font-bold text-[#0D7366]">{m.topic}</p>
                          <p className="p-2.5 rounded-lg bg-[#0A2259] text-white font-mono text-xs sm:text-sm font-bold text-center">
                            {m.formula}
                          </p>
                          <p className="text-xs text-slate-600">
                            <strong>Problem Types:</strong> {m.problemTypes.join(' • ')}
                          </p>
                          {m.workedExample && (
                            <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1 text-xs font-mono text-slate-800">
                              <p className="font-sans font-bold text-slate-900">{m.workedExample.problem}</p>
                              {m.workedExample.steps.map((st, sIdx) => <p key={sIdx}>{st}</p>)}
                              <p className="font-bold text-emerald-700 pt-1">Answer: {m.workedExample.finalAnswer}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* 6. Study Plan (Ordered A -> B -> C) */}
                {analysis.studyPlan && analysis.studyPlan.length > 0 && (
                  <Card className="p-4 sm:p-5 space-y-3">
                    <h4 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
                      <ListChecks size={16} className="text-[#0D7366]" /> Recommended Study Plan (A → B → C)
                    </h4>
                    <div className="space-y-2">
                      {analysis.studyPlan.map((sp, i) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <Badge variant={RANK_BADGE[sp.rank]?.variant || 'active'}>Rank {sp.rank}</Badge>
                              <strong className="text-sm text-slate-900">{sp.topic}</strong>
                            </div>
                            <p className="text-slate-600">{sp.actionNote}</p>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-[#0D7366] shrink-0">
                            {sp.pagesOrSlides}
                          </span>
                        </div>
                      ))}
                    </div>
                  </Card>
                )}

                {/* 7. Gaps (What to upload for a better analysis) */}
                {analysis.gaps && analysis.gaps.length > 0 && (
                  <Card className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 space-y-1.5">
                    <h4 className="text-xs font-bold uppercase text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <BookOpen size={14} /> Gaps — Upload These for Higher Confidence
                    </h4>
                    {analysis.gaps.map((g, i) => (
                      <p key={i} className="text-xs text-slate-700">• {g}</p>
                    ))}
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
                <div>
                  <Badge variant="paid">{answerMarks} MARKS EXAM ANSWER</Badge>
                  <p className="text-sm font-bold text-[#0A2259] mt-1">{answeringQuestion}</p>
                </div>
                <button type="button" onClick={() => setAnsweringQuestion(null)} className="p-1.5 rounded-lg bg-slate-100 text-slate-600">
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
