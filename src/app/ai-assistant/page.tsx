'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  Bot,
  BookOpen,
  Calculator,
  FileCheck2,
  FileText,
  Gamepad2,
  History,
  Layers,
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

interface CourseOpt { id: string; code: string; title: string; }
interface MaterialOpt { id: string; title: string; courseId: string; }
interface AiHistoryItem { id: string; prompt: string; answer: string; mode: string; createdAt?: { seconds: number }; }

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

  const [courseId, setCourseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [mode, setMode] = useState<LearningMode>('eli10');
  const [lang, setLang] = useState<'en' | 'bn' | 'mix'>('mix');
  const [marks, setMarks] = useState<2 | 5 | 10 | 15>(10);
  const [summaryType, setSummaryType] = useState('Topic Summary');
  const [pastedMaterialText, setPastedMaterialText] = useState('');
  const [studentAttempt, setStudentAttempt] = useState('');

  const [prompt, setPrompt] = useState('');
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
        if (cSnap.status === 'fulfilled') setCourses(cSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseOpt, 'id'>) })));
        if (mSnap.status === 'fulfilled') setMaterials(mSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialOpt, 'id'>) })));
        if (hSnap.status === 'fulfilled') {
          const list = hSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AiHistoryItem, 'id'>) }));
          list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setHistory(list.slice(0, 8));
        }
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !prompt.trim()) return;
    setBusy(true);
    setError('');
    setResult(null);
    setSimData(null);

    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/ai/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          prompt,
          courseId,
          materialId,
          pastedMaterialText,
          mode,
          outputLanguage: lang,
          marks,
          summaryType,
          studentAttempt,
          sessionHistory: history.slice(0, 4).map((h) => ({ prompt: h.prompt, mode: h.mode })),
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
      setHistory((prev) => [
        { id: Date.now().toString(), prompt, answer: JSON.stringify(data.result), mode },
        ...prev,
      ]);
      setPrompt('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="FinSpace AI Study">
      <div className="space-y-5">
        <Card className="overflow-hidden">
          <div className="bg-[#0A2259] px-5 py-3.5 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-white/15"><Bot size={18} /></div>
              <div>
                <h2 className="text-sm font-bold">FinSpace Multi-Mode AI Tutor</h2>
                <p className="text-[11px] text-white/80">7 Specialized Learning &amp; Simulation Modes</p>
              </div>
            </div>
            <Badge variant="active">AI TUTOR</Badge>
          </div>

          <form onSubmit={askAi} className="p-4 sm:p-5 space-y-4">
            {/* Mode Selector Grid */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                1. Choose Learning Mode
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

            {/* Course, Material & Language Row */}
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

            {/* Mode-Specific Controls */}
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
                placeholder="Optional: Paste paragraph/notes from your slide or PDF here for 100% strict source grounding..."
                value={pastedMaterialText}
                onChange={(e) => setPastedMaterialText(e.target.value)}
                className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
              />
            )}

            {mode === 'math_solver' && (
              <input
                placeholder="Optional: Write your own attempt/answer here so AI can check where a mistake happened..."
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
                  : 'Enter your topic, question, or syllabus point...'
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
              {busy ? 'Generating...' : mode === 'interactive_sim' ? 'Launch Simulation' : 'Run FinSpace AI'}
            </button>
          </form>
        </Card>

        {busy && (
          <Card className="p-5 space-y-3">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-20 w-full" />
          </Card>
        )}

        {simData && !busy && (
          <Card className="p-4 sm:p-5 space-y-3">
            <AiStudyGame sim={simData} />
          </Card>
        )}

        {result && !busy && (
          <Card className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <span className="text-xs font-bold uppercase tracking-wider text-[#6D4AFF]">
                Mode: {(result.modeType || mode).replace('_', ' ')}
              </span>
              <Badge variant={sources.length > 0 ? 'paid' : 'waived'}>
                {sources.length > 0 ? `Sources: ${sources.join(', ')}` : 'FinSpace Academic AI'}
              </Badge>
            </div>
            <AiResponseView data={result} />
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
            <History size={15} className="text-[#0A2259]" />
            <h3 className="text-sm font-bold text-[#0A2259]">My Learning Session History</h3>
          </div>
          {fetching ? <div className="p-4 space-y-2"><Skeleton className="h-14" /></div> : history.length === 0 ? (
            <EmptyState icon={<BookOpen size={18} />} title="No AI history yet" description="Your saved visual notes, math solutions, and study sessions appear here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((h) => (
                <div key={h.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#0A2259]">Q: {h.prompt}</p>
                    <Badge variant="inactive">{h.mode.toUpperCase()}</Badge>
                  </div>
                  <AiResponseView data={h.answer} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
