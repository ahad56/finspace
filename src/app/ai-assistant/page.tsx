'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Bot,
  BookOpen,
  Calculator,
  FileCheck2,
  FileText,
  Gamepad2,
  History,
  Layers,
  MessageSquarePlus,
  Send,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { AiResponseView, type MultiModeResult } from '@/components/modules/AiResponseView';
import { AiStudyGame, type InteractiveSimData } from '@/components/modules/AiStudyGame';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface CourseOpt {
  id: string;
  code: string;
  title: string;
}
interface MaterialOpt {
  id: string;
  title: string;
  courseId: string;
}
interface AiHistoryItem {
  id: string;
  prompt: string;
  answer: string;
  mode: string;
  createdAt?: { seconds: number };
}

type LearningMode =
  | 'visual_notes'
  | 'eli10'
  | 'exam_ready'
  | 'materials_based'
  | 'smart_summary'
  | 'interactive_sim'
  | 'math_solver';

const MODES: { id: LearningMode; label: string; short: string; icon: React.ReactNode }[] = [
  { id: 'visual_notes', label: 'Visualized Notes', short: 'Diagrams & Mind Maps', icon: <Sparkles size={15} /> },
  { id: 'eli10', label: '🎈 ELI10 Method', short: 'সহজ গল্প + Exam Ans', icon: <Bot size={15} /> },
  { id: 'exam_ready', label: 'Exam Ready Answer', short: '2 / 5 / 10 / 15 Marks', icon: <FileCheck2 size={15} /> },
  { id: 'materials_based', label: 'Materials-Based', short: 'Strict Source Only', icon: <FileText size={15} /> },
  { id: 'smart_summary', label: 'Smart Summary', short: 'Revision & Key Points', icon: <Layers size={15} /> },
  { id: 'interactive_sim', label: '🎮 Interactive Sim', short: 'Decision & Math Lab', icon: <Gamepad2 size={15} /> },
  { id: 'math_solver', label: 'Math Solver', short: '7-Step Quantitative', icon: <Calculator size={15} /> },
];

export default function AiAssistantPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [materials, setMaterials] = useState<MaterialOpt[]>([]);
  const [history, setHistory] = useState<AiHistoryItem[]>([]);
  const [fetching, setFetching] = useState(true);

  // Active Chat vs History view
  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<AiHistoryItem | null>(null);
  const [sessionTurns, setSessionTurns] = useState<{ prompt: string; mode: string }[]>([]);

  const [courseId, setCourseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [mode, setMode] = useState<LearningMode>('eli10');
  const [lang, setLang] = useState<'en' | 'bn' | 'mix'>('mix');
  const [marks, setMarks] = useState<2 | 5 | 10 | 15>(10);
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

  const openHistoryItem = (item: AiHistoryItem) => {
    setSelectedHistoryItem(item);
  };

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !prompt.trim()) return;

    const currentQuestion = prompt.trim();

    // Remove previous question/response from active screen (it is already in History!)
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
        id: Date.now().toString(),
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
        {/* Top Action Navigation: Active Chat | History | + New Chat */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setView('chat');
                setSelectedHistoryItem(null);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                view === 'chat'
                  ? 'bg-[#0A2259] text-white border-[#0A2259]'
                  : 'bg-white text-slate-700 border-slate-200'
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
                view === 'history'
                  ? 'bg-[#0A2259] text-white border-[#0A2259]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <History size={15} /> History ({history.length})
            </button>
          </div>

          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#6D4AFF] hover:bg-[#5B38F2] text-white text-xs font-bold shadow-sm active:scale-95 transition-all"
          >
            <MessageSquarePlus size={15} /> New Chat
          </button>
        </div>

        {/* VIEW 1: ACTIVE CHAT */}
        {view === 'chat' && (
          <div className="space-y-5 animate-fs-in">
            <Card className="overflow-hidden">
              <div className="bg-[#0A2259] px-5 py-3.5 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-1.5 rounded-lg bg-white/15"><Bot size={18} /></div>
                  <div>
                    <h2 className="text-sm font-bold">FinSpace Multi-Mode AI Tutor</h2>
                    <p className="text-[11px] text-white/80">
                      {sessionTurns.length > 0
                        ? `Session active (${sessionTurns.length} question${sessionTurns.length > 1 ? 's' : ''}) — previous ones saved in History`
                        : 'Start a fresh learning session'}
                    </p>
                  </div>
                </div>
                <Badge variant="active">READY</Badge>
              </div>

              <form onSubmit={askAi} className="p-4 sm:p-5 space-y-4">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Choose Learning Mode
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {MODES.map((m) => {
                      const active = mode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMode(m.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all active:scale-95 ${
                            active
                              ? 'bg-[#6D4AFF] text-white border-[#6D4AFF] shadow-sm'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-[#6D4AFF]/50'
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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

                {mode === 'exam_ready' && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-xs font-bold text-slate-700 mr-1">Target Exam Marks:</span>
                    {([2, 5, 10, 15] as const).map((mk) => (
                      <button
                        key={mk}
                        type="button"
                        onClick={() => setMarks(mk)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                          marks === mk ? 'bg-[#6D4AFF] text-white border-[#6D4AFF]' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {mk} Marks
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

                {mode === 'materials_based' && (
                  <textarea
                    rows={2}
                    placeholder="Optional: Paste paragraph/notes from your slide or PDF here..."
                    value={pastedMaterialText}
                    onChange={(e) => setPastedMaterialText(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                )}

                {mode === 'math_solver' && (
                  <input
                    placeholder="Optional: Write your own attempt here to check mistakes..."
                    value={studentAttempt}
                    onChange={(e) => setStudentAttempt(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                  />
                )}

                <textarea
                  rows={3}
                  required
                  placeholder={
                    mode === 'interactive_sim'
                      ? 'Enter a topic for an interactive simulation (e.g. Capital Budgeting NPV, Monetary Policy, Break-Even Analysis)...'
                      : mode === 'math_solver'
                      ? 'Paste your numerical/math problem with all given numbers...'
                      : mode === 'eli10'
                      ? 'Ask anything (e.g. What is EBIT?) — সহজ বাংলা গল্প দিয়ে বুঝিয়ে তারপর English Exam উত্তর দেবে...'
                      : 'Ask your question or enter a topic...'
                  }
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full px-3.5 py-3 text-sm sm:text-base bg-slate-50/70 border border-slate-200 rounded-xl"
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

            {/* Current Active Question & Answer ONLY */}
            {busy && (
              <Card className="p-5 space-y-3">
                <p className="text-xs font-bold text-[#6D4AFF]">Q: {activePrompt}</p>
                <Skeleton className="h-6 w-52" />
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-20 w-full" />
              </Card>
            )}

            {simData && !busy && (
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#0A2259]">Q: {activePrompt}</p>
                  <Badge variant="active">ACTIVE SIM</Badge>
                </div>
                <AiStudyGame sim={simData} />
              </Card>
            )}

            {result && !busy && (
              <Card className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <p className="text-sm font-bold text-[#0A2259]">Q: {activePrompt}</p>
                  <Badge variant={sources.length > 0 ? 'paid' : 'waived'}>
                    {sources.length > 0 ? `Sources: ${sources.join(', ')}` : (result.modeType || mode).replace('_', ' ').toUpperCase()}
                  </Badge>
                </div>
                <AiResponseView data={result} />
              </Card>
            )}
          </div>
        )}

        {/* VIEW 2: DEDICATED HISTORY FUNCTION */}
        {view === 'history' && (
          <div className="space-y-4 animate-fs-in">
            {selectedHistoryItem ? (
              <Card className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedHistoryItem(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700"
                  >
                    <ArrowLeft size={14} /> Back to History List
                  </button>
                  <Badge variant="inactive">{selectedHistoryItem.mode.toUpperCase()}</Badge>
                </div>
                <p className="text-sm sm:text-base font-bold text-[#0A2259]">
                  Q: {selectedHistoryItem.prompt}
                </p>
                {renderParsedHistory(selectedHistoryItem)}
              </Card>
            ) : (
              <Card className="overflow-hidden">
                <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History size={16} className="text-[#6D4AFF]" />
                    <h3 className="text-sm font-bold text-[#0A2259]">
                      Saved Learning History ({history.length})
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500">Tap any question to open</span>
                </div>

                {fetching ? (
                  <div className="p-4 space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
                ) : history.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen size={18} />}
                    title="No history yet"
                    description="Questions you ask in Active Chat automatically move here when you ask the next one."
                  />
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
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => openHistoryItem(h)}
                          className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-bold text-slate-900 truncate">{h.prompt}</p>
                            <p className="text-[11px] text-slate-500">{dateText}</p>
                          </div>
                          <Badge variant="waived">{h.mode.replace('_', ' ').toUpperCase()}</Badge>
                        </button>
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
