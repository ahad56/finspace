'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Bot, Send, Sparkles, BookOpen, History, Gamepad2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { AiResponseView } from '@/components/modules/AiResponseView';
import { AiQuizGame, type QuizQuestion } from '@/components/modules/AiQuizGame';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface CourseOpt { id: string; code: string; title: string; }
interface MaterialOpt { id: string; title: string; courseId: string; }
interface AiHistoryItem { id: string; prompt: string; answer: string; mode: string; createdAt?: { seconds: number }; }

export default function AiAssistantPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [materials, setMaterials] = useState<MaterialOpt[]>([]);
  const [history, setHistory] = useState<AiHistoryItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const [courseId, setCourseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [mode, setMode] = useState('ask');
  const [lang, setLang] = useState<'en' | 'bn' | 'mix'>('mix');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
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
          setHistory(list.slice(0, 10));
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
    setAnswer('');
    setQuiz(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/ai/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt, courseId, materialId, mode, outputLanguage: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI request failed');
      setSources(data.sourcesUsed ?? []);
      if (data.quiz) {
        setQuiz(data.quiz);
      } else {
        setAnswer(data.answer);
        setHistory((prev) => [{ id: Date.now().toString(), prompt, answer: data.answer, mode }, ...prev]);
      }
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
              <div className="p-1.5 rounded-lg bg-white/10"><Bot size={18} className="text-sky-300 dark:text-emerald-300" /></div>
              <div>
                <h2 className="text-sm font-bold">FinSpace AI Study Assistant</h2>
                <p className="text-[11px] text-slate-300">English • বাংলা • Mix • Interactive Quiz Game</p>
              </div>
            </div>
            <Badge variant="active">SMART STUDY</Badge>
          </div>

          <form onSubmit={askAi} className="p-4 sm:p-5 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                <option value="">All Courses (General)</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
              </select>
              <select value={materialId} onChange={(e) => setMaterialId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                <option value="">No Specific Material</option>
                {materials.filter((m) => !courseId || m.courseId === courseId).map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
              <select value={mode} onChange={(e) => setMode(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                <option value="ask">Ask Academic Question</option>
                <option value="explain">Step-by-Step Explanation</option>
                <option value="exam_answer">Exam-Ready Answer</option>
                <option value="game_quiz">🎮 Interactive Quiz Game</option>
                <option value="short_notes">Short Notes</option>
                <option value="summarize">Summarize Material</option>
              </select>
              <select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'bn' | 'mix')} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                <option value="mix">English + বাংলা Mix (Recommended)</option>
                <option value="en">English Only</option>
                <option value="bn">বাংলা Only</option>
              </select>
            </div>

            <textarea
              rows={3}
              required
              placeholder={mode === 'game_quiz' ? 'Write a topic to start a 5-question study game (e.g. Time Value of Money)...' : 'Ask a question, paste a math problem, or request a summary...'}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50/70 border border-slate-200 rounded-xl"
            />
            {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">{error}</div>}
            <button type="submit" disabled={busy} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold disabled:opacity-60">
              {mode === 'game_quiz' ? <Gamepad2 size={15} /> : <Send size={14} />}
              {busy ? 'Preparing...' : mode === 'game_quiz' ? 'Start Study Game' : 'Ask FinSpace AI'}
            </button>
          </form>
        </Card>

        {busy && <Card className="p-5 space-y-3"><Skeleton className="h-5 w-48" /><Skeleton className="h-14 w-full" /></Card>}

        {quiz && !busy && (
          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Gamepad2 size={16} className="text-sky-600 dark:text-emerald-400" />
              <span className="text-xs font-bold text-[#0A2259]">Interactive FinSpace Study Game</span>
            </div>
            <AiQuizGame questions={quiz} />
          </Card>
        )}

        {answer && !busy && (
          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A2259]"><Sparkles size={14} className="text-sky-500 dark:text-emerald-400" /> FinSpace AI Response</span>
              <Badge variant={sources.length > 0 ? 'paid' : 'waived'}>{sources.length > 0 ? `Sources: ${sources.join(', ')}` : 'General Knowledge'}</Badge>
            </div>
            <AiResponseView text={answer} />
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2"><History size={15} className="text-[#0A2259]" /><h3 className="text-sm font-bold text-[#0A2259]">My Private AI History</h3></div>
          {fetching ? <div className="p-4 space-y-2"><Skeleton className="h-14" /></div> : history.length === 0 ? (
            <EmptyState icon={<BookOpen size={18} />} title="No AI history yet" description="Your personal academic questions and answers stay private here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((h) => (
                <div key={h.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-[#0A2259]">Q: {h.prompt}</p><Badge variant="inactive">{h.mode.toUpperCase()}</Badge></div>
                  <AiResponseView text={h.answer} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
