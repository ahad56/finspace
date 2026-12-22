'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, deleteDoc, doc, getDocs, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Bot,
  BookOpen,
  Calculator,
  FileCheck2,
  FileQuestion,
  FileText,
  Gamepad2,
  History,
  Layers,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { AiResponseView, type MultiModeResult } from '@/components/modules/AiResponseView';
import { AiStudyGame, type InteractiveSimData } from '@/components/modules/AiStudyGame';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface CourseOpt { id: string; code: string; title: string; }
interface MaterialOpt { id: string; title: string; courseId: string; }
interface AiHistoryItem { id: string; prompt: string; answer: string; mode: string; createdAt?: { seconds: number }; }

type LearningMode =
  | 'visual_notes'
  | 'eli10'
  | 'exam_ready'
  | 'materials_based'
  | 'question_bank'
  | 'smart_summary'
  | 'interactive_sim'
  | 'math_solver';

const MODES: { id: LearningMode; label: string; short: string; icon: React.ReactNode }[] = [
  { id: 'eli10', label: '🎈 ELI10', short: 'সহজ গল্প + Exam', icon: <Bot size={15} /> },
  { id: 'visual_notes', label: 'Visual Notes', short: 'Charts & Mind Map', icon: <Sparkles size={15} /> },
  { id: 'exam_ready', label: 'Exam Ready', short: '2 / 3 / 5 / 7 / 10M', icon: <FileCheck2 size={15} /> },
  { id: 'math_solver', label: 'Math Solver', short: 'Steps, Table & Graph', icon: <Calculator size={15} /> },
  { id: 'materials_based', label: 'Slide / Note', short: 'Strict Source Only', icon: <FileText size={15} /> },
  { id: 'question_bank', label: 'Question Bank', short: 'Past Paper Solver', icon: <FileQuestion size={15} /> },
  { id: 'smart_summary', label: 'Smart Summary', short: 'Quick Revision', icon: <Layers size={15} /> },
  { id: 'interactive_sim', label: '🎮 Simulation', short: 'Play & Experience', icon: <Gamepad2 size={15} /> },
];

export default function AiAssistantPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [materials, setMaterials] = useState<MaterialOpt[]>([]);
  const [history, setHistory] = useState<AiHistoryItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<AiHistoryItem | null>(null);
  const [sessionTurns, setSessionTurns] = useState<{ prompt: string; mode: string }[]>([]);

  const [courseId, setCourseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [mode, setMode] = useState<LearningMode>('eli10');
  const [lang, setLang] = useState<'en' | 'bn' | 'mix'>('mix');
  const [marks, setMarks] = useState<2 | 3 | 5 | 7 | 10>(10);
  const [summaryType, setSummaryType] = useState('Topic Summary');
  const [pastedMaterialText, setPastedMaterialText] = useState('');
  const [studentAttempt, setStudentAttempt] = useState('');

  const [prompt, setPrompt] = useState('');
  const [activePrompt, setActivePrompt] = useState('');
  const [result, setResult] = useState<MultiModeResult | null>(null);
  const [simData, setSimData] = useState<InteractiveSimData | null>(null);
  const [sources, setSources] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || !profile?.currentSemesterId || profile.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const sem = profile.currentSemesterId;
        const [cSnap, mSnap, hSnap] = await Promise.allSettled([
          getDocs(query(collection(db, 'courses'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'materials'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'ai_history'), where('userId', '==', firebaseUser.uid))),
        ]);
        if (cSnap.status === 'fulfilled') {
          setCourses(cSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseOpt, 'id'>) })));
        }
        if (mSnap.status === 'fulfilled') {
          setMaterials(mSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialOpt, 'id'>) })));
        }
        if (hSnap.status === 'fulfilled') {
          const list = hSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AiHistoryItem, 'id'>) }));
          list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setHistory(list);
        }
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  const startNewChat = () => {
    setView('chat');
    setSelectedHistoryItem(null);
    setActivePrompt('');
    setResult(null);
    setSimData(null);
    setSources([]);
    setError('');
    setPrompt('');
    setStudentAttempt('');
    setSessionTurns([]);
  };

  const deleteHistoryItem = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'ai_history', id));
    } catch {
      // ignore if local-only fallback ID
    }
    setHistory((prev) => prev.filter((h) => h.id !== id));
    if (selectedHistoryItem?.id === id) setSelectedHistoryItem(null);
  };

  const clearAllHistory = async () => {
    if (history.length === 0) return;
    await Promise.allSettled(history.map((h) => deleteDoc(doc(db, 'ai_history', h.id))));
    setHistory([]);
    setSelectedHistoryItem(null);
  };

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !prompt.trim()) return;
    const currentQuestion = prompt.trim();

    setView('chat');
    setSelectedHistoryItem(null);
    setBusy(true);
    setError('');
    setResult(null);
    setSimData(null);
    setActivePrompt(currentQuestion);
    setPrompt('');

    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/ai/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          prompt: currentQuestion,
          courseId,
          materialId,
          pastedMaterialText,
          mode,
          outputLanguage: lang,
          marks,
          summaryType,
          studentAttempt,
          sessionHistory: sessionTurns.slice(-4),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI request failed');
      setSources(data.sourcesUsed ?? []);

      if (data.result?.modeType === 'interactive_sim') {
        setSimData(data.result as InteractiveSimData);
      } else if (data.result) {
        setResult(data.result as MultiModeResult);
      }

      const newHistoryEntry: AiHistoryItem = {
        id: data.id || Date.now().toString(),
        prompt: currentQuestion,
        answer: JSON.stringify(data.result),
        mode,
        createdAt: { seconds: Math.floor(Date.now() / 1000) },
      };

      setHistory((prev) => [newHistoryEntry, ...prev]);
      setSessionTurns((prev) => [...prev, { prompt: currentQuestion, mode }]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setPrompt(currentQuestion);
    } finally {
      setBusy(false);
    }
  };

  const renderParsedHistory = (item: AiHistoryItem) => {
    try {
      const parsed = JSON.parse(item.answer);
      if (parsed?.modeType === 'interactive_sim') {
        return <AiStudyGame sim={parsed as InteractiveSimData} />;
      }
      return <AiResponseView data={parsed as MultiModeResult} />;
    } catch {
      return <AiResponseView data={item.answer} />;
    }
  };

  return (
    <AppShell title="FinSpace AI Study">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setView('chat');
                setSelectedHistoryItem(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                view === 'chat' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Bot size={15} /> Active Chat
            </button>
            <button
              type="button"
              onClick={() => {
                setView('history');
                setSelectedHistoryItem(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                view === 'history' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <History size={15} /> History ({history.length})
            </button>
          </div>
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D7366] text-white text-xs font-bold shadow-sm active:scale-95 transition-all"
          >
            <MessageSquarePlus size={15} /> New Chat
          </button>
        </div>

        {view === 'chat' && (
          <div className="space-y-4 animate-fs-in">
            <Card className="overflow-hidden">
              <div className="bg-[#0A2259] px-4 sm:px-5 py-3 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-white/15"><Bot size={17} /></div>
                  <div>
                    <h2 className="text-sm font-bold">FinSpace BBA &amp; Finance AI Tutor</h2>
                    <p className="text-[11px] text-white/80">
                      {sessionTurns.length > 0 ? `Active session (${sessionTurns.length} Q)` : '8 Specialized Academic Modes'}
                    </p>
                  </div>
                </div>
                <Badge variant="active">READY</Badge>
              </div>

              <form onSubmit={askAi} className="p-3.5 sm:p-5 space-y-3.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MODES.map((m) => {
                    const active = mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMode(m.id)}
                        className={`p-2.5 rounded-xl border text-left transition-all active:scale-95 ${
                          active
                            ? 'bg-[#0D7366] text-white border-[#0D7366] shadow-sm'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-[#0D7366]/50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold truncate">
                          {m.icon}
                          <span className="truncate">{m.label}</span>
                        </div>
                        <p className={`text-[10px] mt-0.5 truncate ${active ? 'text-white/85' : 'text-slate-500'}`}>
                          {m.short}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl">
                    <option value="">All Courses (General)</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
                  </select>
                  <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl">
                    <option value="">No Specific Material</option>
                    {materials.filter((m) => !courseId || m.courseId === courseId).map((m) => (
                      <option key={m.id} value={m.id}>{m.title}</option>
                    ))}
                  </select>
                  <select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'bn' | 'mix')} className="px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl">
                    <option value="mix">English + বাংলা Mix</option>
                    <option value="en">English Only</option>
                    <option value="bn">বাংলা Only</option>
                  </select>
                </div>

                {(mode === 'exam_ready' || mode === 'question_bank') && (
                  <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-xs font-bold text-slate-700 mr-1">Marks:</span>
                    {([2, 3, 5, 7, 10] as const).map((mk) => (
                      <button
                        key={mk}
                        type="button"
                        onClick={() => setMarks(mk)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                          marks === mk ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {mk}M
                      </button>
                    ))}
                  </div>
                )}

                {mode === 'smart_summary' && (
                  <select value={summaryType} onChange={(e) => setSummaryType(e.target.value)} className="w-full sm:max-w-xs px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl">
                    <option>Topic Summary</option>
                    <option>Full Chapter Summary</option>
                    <option>Lecture Slide Summary</option>
                    <option>Last-Minute Revision Notes</option>
                    <option>Key Points Summary</option>
                  </select>
                )}

                {(mode === 'materials_based' || mode === 'question_bank') && (
                  <textarea
                    rows={2}
                    placeholder="Optional: Paste slide notes or question bank excerpt here..."
                    value={pastedMaterialText}
                    onChange={(e) => setPastedMaterialText(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                )}

                {mode === 'math_solver' && (
                  <input
                    placeholder="Optional: Write your own calculation attempt here to check mistakes..."
                    value={studentAttempt}
                    onChange={(e) => setStudentAttempt(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                )}

                <textarea
                  rows={3}
                  required
                  placeholder={
                    mode === 'interactive_sim'
                      ? 'Enter a topic for simulation (e.g. Capital Budgeting NPV, Monetary Policy, Break-Even Analysis)...'
                      : mode === 'math_solver'
                      ? 'Paste your Math / Statistics / Finance numerical or graph problem...'
                      : mode === 'question_bank'
                      ? 'Paste previous year question (mention year/chapter if available)...'
                      : mode === 'eli10'
                      ? 'Ask anything (e.g. What is EBIT?) — সহজ বাংলা গল্প দিয়ে বুঝিয়ে তারপর English Exam উত্তর দেবে...'
                      : 'Ask your question or enter a topic...'
                  }
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm sm:text-base bg-slate-50/70 border border-slate-200 rounded-xl"
                />

                {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">{error}</div>}

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
                >
                  {mode === 'interactive_sim' ? <Gamepad2 size={15} /> : <Send size={14} />}
                  {busy ? 'Generating...' : mode === 'interactive_sim' ? 'Launch Simulation' : 'Ask FinSpace AI'}
                </button>
              </form>
            </Card>

            {busy && (
              <Card className="p-4 space-y-3">
                <p className="text-xs font-bold text-[#0D7366]">Q: {activePrompt}</p>
                <Skeleton className="h-6 w-52" />
                <Skeleton className="h-24 w-full" />
              </Card>
            )}

            {simData && !busy && (
              <Card className="p-4 space-y-3">
                <div className="pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#0A2259]">Q: {activePrompt}</p>
                  <Badge variant="active">SIMULATION</Badge>
                </div>
                <AiStudyGame sim={simData} />
              </Card>
            )}

            {result && !busy && (
              <Card className="p-3.5 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <p className="text-xs sm:text-sm font-bold text-[#0A2259]">Q: {activePrompt}</p>
                  <Badge variant={sources.length > 0 ? 'paid' : 'waived'}>
                    {sources.length > 0 ? `Sources: ${sources.join(', ')}` : (result.modeType || mode).replace('_', ' ').toUpperCase()}
                  </Badge>
                </div>
                <AiResponseView data={result} />
              </Card>
            )}
          </div>
        )}

        {view === 'history' && (
          <div className="space-y-4 animate-fs-in">
            {selectedHistoryItem ? (
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedHistoryItem(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    <ArrowLeft size={14} /> Back to History
                  </button>
                  <div className="flex items-center gap-2">
                    <Badge variant="inactive">{selectedHistoryItem.mode.toUpperCase()}</Badge>
                    <button
                      type="button"
                      onClick={(e) => deleteHistoryItem(e, selectedHistoryItem.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>
                </div>
                <p className="text-sm font-bold text-[#0A2259]">Q: {selectedHistoryItem.prompt}</p>
                {renderParsedHistory(selectedHistoryItem)}
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History size={16} className="text-[#0D7366]" />
                    <h3 className="text-sm font-bold text-[#0A2259]">Saved Learning History ({history.length})</h3>
                  </div>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={clearAllHistory}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={12} /> Clear All
                    </button>
                  )}
                </div>
                {fetching ? (
                  <div className="p-4 space-y-2"><Skeleton className="h-14" /></div>
                ) : history.length === 0 ? (
                  <EmptyState icon={<BookOpen size={18} />} title="No history yet" description="Questions you ask move here when you ask the next one." />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {history.map((h) => {
                      const dateText = h.createdAt?.seconds
                        ? new Date(h.createdAt.seconds * 1000).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Recent';
                      return (
                        <div
                          key={h.id}
                          onClick={() => setSelectedHistoryItem(h)}
                          className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 space-y-0.5 flex-1">
                            <p className="text-sm font-bold text-slate-900 truncate">{h.prompt}</p>
                            <p className="text-[11px] text-slate-500">{dateText}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <Badge variant="waived">{h.mode.replace('_', ' ').toUpperCase()}</Badge>
                            <button
                              type="button"
                              onClick={(e) => deleteHistoryItem(e, h.id)}
                              className="p-1.5 rounded-lg border border-slate-200 text-red-500 hover:bg-red-50"
                              aria-label="Delete history item"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
