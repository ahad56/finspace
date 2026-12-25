'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Calculator,
  Check,
  FileCheck2,
  FileQuestion,
  FileText,
  Gamepad2,
  GraduationCap,
  History,
  Layers,
  MessageSquare,
  MessageSquarePlus,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Sparkles,
  Trash2,
  Users,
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
interface PeerItem {
  uid: string;
  fullName: string;
  studentId: string;
  currentSemesterId: string;
  photoURL?: string;
  funOptOut?: boolean;
}
interface AiHistoryItem {
  id: string;
  prompt: string;
  answer: string;
  primaryMode?: PrimaryExperience;
  mode: string;
  createdAt?: { seconds: number };
}

type PrimaryExperience = 'study' | 'independent' | 'fun';
type StudyTool = 'exam_ready' | 'math_solver' | 'materials_based' | 'question_bank' | 'smart_summary' | 'interactive_sim';
type AnswerStyle = 'standard' | 'eli10' | 'visual_notes';
type FunCategory = 'friendly_roast' | 'funny_qa' | 'funny_situation' | 'group_fun' | 'custom_fun';

const STUDY_TOOLS: { id: StudyTool; label: string; short: string; icon: React.ReactNode }[] = [
  { id: 'exam_ready', label: 'Exam Ready', short: '2 / 3 / 5 / 7 / 10 Marks', icon: <FileCheck2 size={15} /> },
  { id: 'math_solver', label: 'Math & Stats', short: 'Steps, Tables & Graphs', icon: <Calculator size={15} /> },
  { id: 'materials_based', label: 'Slide / Note', short: 'Source-based answers', icon: <FileText size={15} /> },
  { id: 'question_bank', label: 'Question Bank', short: 'Past exam solutions', icon: <FileQuestion size={15} /> },
  { id: 'smart_summary', label: 'Smart Summary', short: 'Revision & formulas', icon: <Layers size={15} /> },
  { id: 'interactive_sim', label: 'Simulation', short: 'Interactive decisions', icon: <Gamepad2 size={15} /> },
];

const FUN_CATEGORIES: { id: FunCategory; label: string }[] = [
  { id: 'friendly_roast', label: 'Friendly Roast' },
  { id: 'funny_qa', label: 'Funny Q&A' },
  { id: 'funny_situation', label: 'Funny Situations' },
  { id: 'group_fun', label: 'Group Fun' },
  { id: 'custom_fun', label: 'Custom Fun Chat' },
];

export default function AiAssistantPage() {
  const { firebaseUser, profile, loading, refreshProfile } = useAuth();
  const router = useRouter();

  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [materials, setMaterials] = useState<MaterialOpt[]>([]);
  const [peers, setPeers] = useState<PeerItem[]>([]);
  const [history, setHistory] = useState<AiHistoryItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const [view, setView] = useState<'chat' | 'history'>('chat');
  const [historyFilter, setHistoryFilter] = useState<'all' | PrimaryExperience>('all');
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<AiHistoryItem | null>(null);

  // 3 Primary Experiences
  const [primaryMode, setPrimaryMode] = useState<PrimaryExperience>('study');

  // Study AI Controls
  const [studyTool, setStudyTool] = useState<StudyTool>('exam_ready');
  const [answerStyle, setAnswerStyle] = useState<AnswerStyle>('eli10');
  const [courseId, setCourseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [marks, setMarks] = useState<2 | 3 | 5 | 7 | 10>(10);
  const [summaryType, setSummaryType] = useState('Topic Summary');
  const [pastedMaterialText, setPastedMaterialText] = useState('');
  const [studentAttempt, setStudentAttempt] = useState('');
  const [lang, setLang] = useState<'en' | 'bn' | 'mix'>('mix');

  // Fun AI Controls
  const [funCategory, setFunCategory] = useState<FunCategory>('friendly_roast');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [optOutBusy, setOptOutBusy] = useState(false);

  // Mode-Isolated Chat Sessions & Active Results
  const [prompt, setPrompt] = useState('');
  const [sessionTurnsByMode, setSessionTurnsByMode] = useState<
    Record<PrimaryExperience, { prompt: string; mode: string }[]>
  >({ study: [], independent: [], fun: [] });
  const [activeOutputByMode, setActiveOutputByMode] = useState<
    Record<
      PrimaryExperience,
      {
        activePrompt: string;
        result: MultiModeResult | null;
        simData: InteractiveSimData | null;
        sources: string[];
      }
    >
  >({
    study: { activePrompt: '', result: null, simData: null, sources: [] },
    independent: { activePrompt: '', result: null, simData: null, sources: [] },
    fun: { activePrompt: '', result: null, simData: null, sources: [] },
  });

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const sem = profile.currentSemesterId;
        const token = await firebaseUser.getIdToken();
        const [cSnap, mSnap, hSnap, pRes] = await Promise.allSettled([
          getDocs(query(collection(db, 'courses'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'materials'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'ai_history'), where('userId', '==', firebaseUser.uid))),
          fetch('/api/messages/peers', { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (cSnap.status === 'fulfilled') setCourses(cSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseOpt, 'id'>) })));
        if (mSnap.status === 'fulfilled') setMaterials(mSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialOpt, 'id'>) })));
        if (hSnap.status === 'fulfilled') {
          const list = hSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AiHistoryItem, 'id'>) }));
          list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setHistory(list);
        }
        if (pRes.status === 'fulfilled' && pRes.value.ok) {
          const pData = await pRes.value.json();
          setPeers(pData.peers ?? []);
        }
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  // Registered members of same Year & Semester who have NOT opted out of Fun AI
  const eligibleFunMembers = useMemo(() => {
    if (!profile) return [];
    const list = [
      ...(!profile.funOptOut
        ? [
            {
              uid: profile.uid,
              fullName: `${profile.fullName} (You)`,
              studentId: profile.studentId,
              currentSemesterId: profile.currentSemesterId,
              photoURL: profile.photoURL,
              funOptOut: false,
            },
          ]
        : []),
      ...peers.filter(
        (p) =>
          !p.funOptOut &&
          (profile.role === 'super_admin' || p.currentSemesterId === profile.currentSemesterId)
      ),
    ];
    return list.filter(
      (m) =>
        m.fullName.toLowerCase().includes(memberSearch.toLowerCase()) ||
        m.studentId.toLowerCase().includes(memberSearch.toLowerCase())
    );
  }, [peers, profile, memberSearch]);

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid].slice(-6)
    );
  };

  const toggleFunOptOut = async () => {
    if (!firebaseUser || !profile) return;
    setOptOutBusy(true);
    try {
      const next = !Boolean(profile.funOptOut);
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        funOptOut: next,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
    } finally {
      setOptOutBusy(false);
    }
  };

  const startNewChat = () => {
    setView('chat');
    setSelectedHistoryItem(null);
    setError('');
    setPrompt('');
    setStudentAttempt('');
    setSessionTurnsByMode((p) => ({ ...p, [primaryMode]: [] }));
    setActiveOutputByMode((p) => ({
      ...p,
      [primaryMode]: { activePrompt: '', result: null, simData: null, sources: [] },
    }));
  };

  const deleteHistoryItem = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, 'ai_history', id));
    } catch {
      // ignore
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
    if (primaryMode === 'fun' && selectedUids.length === 0) {
      setError('Select at least one classmate below for Fun AI.');
      return;
    }

    const currentQuestion = prompt.trim();
    const requestMode = primaryMode === 'study' ? studyTool : primaryMode;

    setView('chat');
    setSelectedHistoryItem(null);
    setBusy(true);
    setError('');
    setPrompt('');
    setActiveOutputByMode((p) => ({
      ...p,
      [primaryMode]: { activePrompt: currentQuestion, result: null, simData: null, sources: [] },
    }));

    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/ai/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          primaryMode,
          prompt: currentQuestion,
          courseId: primaryMode === 'study' ? courseId : '',
          materialId: primaryMode === 'study' ? materialId : '',
          pastedMaterialText: primaryMode === 'study' ? pastedMaterialText : '',
          mode: requestMode,
          answerStyle: primaryMode === 'study' ? answerStyle : 'standard',
          outputLanguage: lang,
          marks,
          summaryType,
          studentAttempt: primaryMode === 'study' ? studentAttempt : '',
          funCategory,
          selectedMemberUids: primaryMode === 'fun' ? selectedUids : [],
          sessionHistory: sessionTurnsByMode[primaryMode].slice(-4),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI request failed');

      const isSim = data.result?.modeType === 'interactive_sim';
      setActiveOutputByMode((p) => ({
        ...p,
        [primaryMode]: {
          activePrompt: currentQuestion,
          result: isSim ? null : (data.result as MultiModeResult),
          simData: isSim ? (data.result as InteractiveSimData) : null,
          sources: data.sourcesUsed ?? [],
        },
      }));

      const newHistoryEntry: AiHistoryItem = {
        id: data.id || Date.now().toString(),
        prompt: currentQuestion,
        answer: JSON.stringify(data.result),
        primaryMode,
        mode: primaryMode === 'study' ? studyTool : primaryMode === 'fun' ? `fun_${funCategory}` : 'independent',
        createdAt: { seconds: Math.floor(Date.now() / 1000) },
      };

      setHistory((prev) => [newHistoryEntry, ...prev]);
      setSessionTurnsByMode((p) => ({
        ...p,
        [primaryMode]: [...p[primaryMode], { prompt: currentQuestion, mode: newHistoryEntry.mode }],
      }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setPrompt(currentQuestion);
    } finally {
      setBusy(false);
    }
  };

  const currentOut = activeOutputByMode[primaryMode];

  const getItemPrimaryMode = (item: AiHistoryItem): PrimaryExperience => {
    if (item.primaryMode) return item.primaryMode;
    if (item.mode === 'independent') return 'independent';
    if (item.mode.startsWith('fun_')) return 'fun';
    return 'study';
  };

  const filteredHistory = history.filter((h) =>
    historyFilter === 'all' ? true : getItemPrimaryMode(h) === historyFilter
  );

  const renderParsedHistory = (item: AiHistoryItem) => {
    try {
      const parsed = JSON.parse(item.answer);
      if (parsed?.modeType === 'interactive_sim') return <AiStudyGame sim={parsed as InteractiveSimData} />;
      return <AiResponseView data={parsed as MultiModeResult} />;
    } catch {
      return <AiResponseView data={item.answer} />;
    }
  };

  const firstSelectedName =
    eligibleFunMembers.find((m) => m.uid === selectedUids[0])?.fullName.replace(' (You)', '') || 'your friend';

  const funPromptSuggestions =
    funCategory === 'group_fun'
      ? [
          'Create a funny group chat before tomorrow’s finance exam',
          'Imagine our group got lost on the university tour bus',
        ]
      : [
          `What would ${firstSelectedName} do if they forgot their calculator in the exam hall?`,
          `What if ${firstSelectedName} became the University VC for one day?`,
          `Write a friendly joke about ${firstSelectedName} during a 9 AM class`,
        ];

  return (
    <AppShell title="FinSpace AI">
      <div className="space-y-4">
        {/* Top Action Navigation */}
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
            {/* 3 PRIMARY EXPERIENCE CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: 'study' as const,
                  title: 'Study AI',
                  desc: 'University learning, exams, math & simulations',
                  icon: <GraduationCap size={18} />,
                },
                {
                  id: 'independent' as const,
                  title: 'Independent AI',
                  desc: 'General assistant for anything & creative chat',
                  icon: <MessageSquare size={18} />,
                },
                {
                  id: 'fun' as const,
                  title: 'Fun AI',
                  desc: 'Friendly humor & stories with batch classmates',
                  icon: <Smile size={18} />,
                },
              ].map((card) => {
                const active = primaryMode === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      setPrimaryMode(card.id);
                      setError('');
                    }}
                    className={`p-3.5 rounded-2xl border text-left transition-all active:scale-[0.99] flex items-start gap-3 ${
                      active
                        ? 'bg-[#0A2259] text-white border-[#0A2259] shadow-md'
                        : 'bg-white text-slate-900 border-slate-200 hover:border-[#0D7366]/50'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        active ? 'bg-white/15 text-white' : 'bg-[#E6F4F1] text-[#0D7366]'
                      }`}
                    >
                      {card.icon}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-extrabold">{card.title}</h2>
                      <p className={`text-[11px] leading-snug mt-0.5 ${active ? 'text-white/80' : 'text-slate-500'}`}>
                        {card.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* MODE-SPECIFIC WORKSPACE */}
            <Card className="p-4 sm:p-5">
              <form onSubmit={askAi} className="space-y-4">
                {/* --- STUDY AI CONTROLS --- */}
                {primaryMode === 'study' && (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#0D7366]">
                        1. Academic Tool
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {STUDY_TOOLS.map((t) => {
                          const active = studyTool === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setStudyTool(t.id)}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                active
                                  ? 'bg-[#0D7366] text-white border-[#0D7366]'
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-[#0D7366]/40'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 text-xs font-bold truncate">
                                {t.icon}
                                <span className="truncate">{t.label}</span>
                              </div>
                              <p className={`text-[10px] mt-0.5 truncate ${active ? 'text-white/85' : 'text-slate-500'}`}>
                                {t.short}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {studyTool !== 'interactive_sim' && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          2. Answer Style
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: 'standard' as const, label: 'Standard Academic' },
                            { id: 'eli10' as const, label: 'ELI10 (Simple)' },
                            { id: 'visual_notes' as const, label: 'Visual Notes' },
                          ].map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setAnswerStyle(st.id)}
                              className={`py-2 px-2.5 rounded-xl border text-[11px] sm:text-xs font-bold transition-all ${
                                answerStyle === st.id
                                  ? 'bg-[#0A2259] text-white border-[#0A2259]'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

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

                    {(studyTool === 'exam_ready' || studyTool === 'question_bank') && (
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

                    {studyTool === 'smart_summary' && (
                      <select value={summaryType} onChange={(e) => setSummaryType(e.target.value)} className="w-full sm:max-w-xs px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl">
                        <option>Topic Summary</option>
                        <option>Full Chapter Summary</option>
                        <option>Lecture Slide Summary</option>
                        <option>Last-Minute Revision Notes</option>
                        <option>Key Points Summary</option>
                      </select>
                    )}

                    {(studyTool === 'materials_based' || studyTool === 'question_bank') && (
                      <textarea
                        rows={2}
                        placeholder="Optional: Paste slide notes or question bank excerpt here..."
                        value={pastedMaterialText}
                        onChange={(e) => setPastedMaterialText(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    )}

                    {studyTool === 'math_solver' && (
                      <input
                        placeholder="Optional: Write your own calculation attempt to check mistakes..."
                        value={studentAttempt}
                        onChange={(e) => setStudentAttempt(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    )}
                  </>
                )}

                {/* --- INDEPENDENT AI CONTROLS --- */}
                {primaryMode === 'independent' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Write a short poem about university life',
                        'Explain AI in simple everyday words',
                        'Suggest 5 clean captions for a group tour photo',
                      ].map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setPrompt(sug)}
                          className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-600 hover:border-[#0D7366]"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                    <select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'bn' | 'mix')} className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                      <option value="mix">Mix (EN/বাংলা)</option>
                      <option value="en">English</option>
                      <option value="bn">বাংলা</option>
                    </select>
                  </div>
                )}

                {/* --- FUN AI CONTROLS --- */}
                {primaryMode === 'fun' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#E6F4F1] dark:bg-[#0D211E] border border-[#0D7366]/25">
                      <span className="text-xs font-bold text-[#0D7366] inline-flex items-center gap-1.5">
                        <ShieldCheck size={14} /> Friendly Batch Fun — Respectful &amp; Safe
                      </span>
                      <button
                        type="button"
                        disabled={optOutBusy}
                        onClick={toggleFunOptOut}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C1715] border border-slate-200 text-[11px] font-semibold text-slate-700"
                      >
                        {profile?.funOptOut ? 'Opted Out (Tap to Rejoin)' : 'Opt Out of Fun AI'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {FUN_CATEGORIES.map((fc) => (
                        <button
                          key={fc.id}
                          type="button"
                          onClick={() => setFunCategory(fc.id)}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${
                            funCategory === fc.id ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {fc.label}
                        </button>
                      ))}
                    </div>

                    {/* Dynamic Registered Member Picker */}
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                          <Users size={14} className="text-[#0D7366]" /> Select Classmate(s) ({selectedUids.length} selected)
                        </span>
                        <div className="relative w-full sm:w-52">
                          <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
                          <input
                            placeholder="Search classmate..."
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            className="w-full pl-7 pr-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
                          />
                        </div>
                      </div>

                      {eligibleFunMembers.length === 0 ? (
                        <p className="text-xs text-slate-500">No active opted-in classmates found in your semester.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                          {eligibleFunMembers.map((m) => {
                            const picked = selectedUids.includes(m.uid);
                            return (
                              <button
                                key={m.uid}
                                type="button"
                                onClick={() => toggleMember(m.uid)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition-all ${
                                  picked ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
                                }`}
                              >
                                {picked && <Check size={12} />}
                                <span>{m.fullName}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Quick Fun Prompts */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {funPromptSuggestions.map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            onClick={() => setPrompt(sp)}
                            className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-600 hover:border-[#0D7366]"
                          >
                            {sp}
                          </button>
                        ))}
                      </div>
                      <select value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'bn' | 'mix')} className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                        <option value="mix">Mix (EN/বাংলা)</option>
                        <option value="bn">বাংলা</option>
                        <option value="en">English</option>
                      </select>
                    </div>
                  </div>
                )}

                <textarea
                  rows={3}
                  required
                  placeholder={
                    primaryMode === 'independent'
                      ? 'Ask anything — general knowledge, stories, code, captions, or casual chat...'
                      : primaryMode === 'fun'
                      ? 'Write a funny prompt or pick a suggestion above...'
                      : studyTool === 'interactive_sim'
                      ? 'Enter an academic concept for a real-life simulation (e.g. Capital Budgeting NPV, Monetary Policy)...'
                      : studyTool === 'math_solver'
                      ? 'Paste your Math / Statistics / Finance problem...'
                      : 'Ask your academic question or enter a topic...'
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
                  <Send size={14} />
                  {busy ? 'Generating...' : primaryMode === 'fun' ? 'Generate Fun' : primaryMode === 'independent' ? 'Send Message' : 'Ask Study AI'}
                </button>
              </form>
            </Card>

            {/* Active Output Area (Isolated per Primary Mode) */}
            {busy && (
              <Card className="p-4 space-y-3">
                <p className="text-xs font-bold text-[#0D7366]">Q: {currentOut.activePrompt}</p>
                <Skeleton className="h-6 w-52" />
                <Skeleton className="h-24 w-full" />
              </Card>
            )}

            {currentOut.simData && !busy && (
              <Card className="p-4 space-y-3">
                <div className="pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#0A2259]">Q: {currentOut.activePrompt}</p>
                  <Badge variant="active">SIMULATION</Badge>
                </div>
                <AiStudyGame sim={currentOut.simData} />
              </Card>
            )}

            {currentOut.result && !busy && (
              <Card className="p-3.5 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <p className="text-xs sm:text-sm font-bold text-[#0A2259]">Q: {currentOut.activePrompt}</p>
                  <Badge variant={currentOut.sources.length > 0 ? 'paid' : 'waived'}>
                    {currentOut.sources.length > 0
                      ? `Sources: ${currentOut.sources.join(', ')}`
                      : primaryMode.toUpperCase()}
                  </Badge>
                </div>
                <AiResponseView data={currentOut.result} />
              </Card>
            )}
          </div>
        )}

        {/* HISTORY VIEW (With Mode Filter Badges, Delete & Clear All) */}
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
                    <Badge variant="active">{getItemPrimaryMode(selectedHistoryItem).toUpperCase()} AI</Badge>
                    <button
                      type="button"
                      onClick={(e) => deleteHistoryItem(e, selectedHistoryItem.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-xs font-semibold text-red-600"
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
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History size={16} className="text-[#0D7366]" />
                    <h3 className="text-sm font-bold text-[#0A2259]">Chat History ({filteredHistory.length})</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['all', 'study', 'independent', 'fun'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setHistoryFilter(f)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border ${
                          historyFilter === f ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                    {history.length > 0 && (
                      <button
                        type="button"
                        onClick={clearAllHistory}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-[11px] font-semibold text-red-600"
                      >
                        <Trash2 size={12} /> Clear All
                      </button>
                    )}
                  </div>
                </div>

                {fetching ? (
                  <div className="p-4 space-y-2"><Skeleton className="h-14" /></div>
                ) : filteredHistory.length === 0 ? (
                  <EmptyState icon={<BookOpen size={18} />} title="No history in this mode" description="Your Study, Independent, and Fun conversations appear here." />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredHistory.map((h) => {
                      const pMode = getItemPrimaryMode(h);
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
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge variant={pMode === 'study' ? 'active' : pMode === 'independent' ? 'waived' : 'pending'}>
                              {pMode.toUpperCase()}
                            </Badge>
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
