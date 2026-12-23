'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  Wallet, BookOpen, Calendar, FileText, Sparkles, AlertCircle, Megaphone,
  ClipboardList, Award, Calculator, ClipboardCheck, NotebookPen, HelpCircle,
  TrendingUp, ChevronRight, ExternalLink, MessageCircle, Bell, Bot,
  CheckSquare, Square, ArrowRight, FileSearch, Clock, MapPin,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import {
  BarMiniChart, Card, CollapsibleSection, EmptyState,
  ProgressBar, Skeleton, TrendAreaChart,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';
import type { TourDueItem } from '@/types/database';

interface RoutineItem {
  id: string;
  day: string;
  courseName: string;
  teacherName?: string;
  room: string;
  startTime: string;
  endTime: string;
  status?: string;
}
interface MaterialItem { id: string; title: string; courseId: string; category?: string; externalUrl: string; createdAt?: { seconds: number }; }
interface NoteTask { id: string; title: string; done: boolean; }
interface ExamRow { id: string; courseCode: string; examType: string; date: string; }

const WEEK_DAYS = [
  { full: 'Saturday', short: 'Sat' },
  { full: 'Sunday', short: 'Sun' },
  { full: 'Monday', short: 'Mon' },
  { full: 'Tuesday', short: 'Tue' },
  { full: 'Wednesday', short: 'Wed' },
  { full: 'Thursday', short: 'Thu' },
];

const JS_DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning,';
  if (hour < 17) return 'Good Afternoon,';
  return 'Good Evening,';
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatTime12h(t: string): string {
  const [hStr, mStr] = t.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h) || !mStr) return t;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export default function DashboardPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [fetching, setFetching] = useState(true);
  const [nowTick, setNowTick] = useState(() => new Date());

  const [totalPaid, setTotalPaid] = useState(0);
  const [totalDue, setTotalDue] = useState(0);
  const [monthExpected, setMonthExpected] = useState(0);
  const [monthPaid, setMonthPaid] = useState(0);
  const [trendPoints, setTrendPoints] = useState<{ label: string; value: number }[]>([]);
  const [courseCount, setCourseCount] = useState(0);
  const [noticeCount, setNoticeCount] = useState(0);
  const [attendancePct, setAttendancePct] = useState(0);
  const [hasAttendance, setHasAttendance] = useState(false);
  const [allRoutines, setAllRoutines] = useState<RoutineItem[]>([]);
  const [recentMaterials, setRecentMaterials] = useState<MaterialItem[]>([]);
  const [tasks, setTasks] = useState<NoteTask[]>([]);
  const [nextExam, setNextExam] = useState<ExamRow | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowTick(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const currentMonth = new Date().toISOString().slice(0, 7);
        const todayIso = new Date().toISOString().slice(0, 10);
        const sem = profile.currentSemesterId;

        const [dueRes, courseRes, matRes, attRes, routineRes, noticeRes, noteRes, examRes] =
          await Promise.allSettled([
            getDocs(query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))),
            getDocs(query(collection(db, 'courses'), where('semesterId', '==', sem))),
            getDocs(query(collection(db, 'materials'), where('semesterId', '==', sem))),
            getDocs(query(collection(db, 'attendance'), where('userId', '==', firebaseUser.uid))),
            getDocs(query(collection(db, 'routines'), where('semesterId', '==', sem))),
            getDocs(query(collection(db, 'notices'), where('semesterId', '==', sem))),
            getDocs(query(collection(db, 'personal_notes'), where('userId', '==', firebaseUser.uid))),
            getDocs(query(collection(db, 'exams'), where('semesterId', '==', sem))),
          ]);

        if (dueRes.status === 'fulfilled') {
          let paid = 0, due = 0, mExp = 0, mPaid = 0;
          const duesArr: TourDueItem[] = [];
          dueRes.value.forEach((d) => {
            const item = d.data() as TourDueItem;
            duesArr.push(item);
            paid += item.paidAmount ?? 0;
            if (item.status !== 'waived') due += item.remainingAmount ?? 0;
            if (item.month === currentMonth) { mExp = item.expectedAmount ?? 0; mPaid = item.paidAmount ?? 0; }
          });
          duesArr.sort((a, b) => a.month.localeCompare(b.month));
          setTrendPoints(duesArr.slice(-6).map((d) => ({ label: d.month.slice(5), value: d.paidAmount })));
          setTotalPaid(paid); setTotalDue(due); setMonthExpected(mExp); setMonthPaid(mPaid);
        }

        if (courseRes.status === 'fulfilled') setCourseCount(courseRes.value.size);
        if (noticeRes.status === 'fulfilled') setNoticeCount(noticeRes.value.size);

        if (matRes.status === 'fulfilled') {
          const mats = matRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialItem, 'id'>) }));
          mats.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setRecentMaterials(mats);
        }

        if (attRes.status === 'fulfilled' && attRes.value.size > 0) {
          setHasAttendance(true);
          let p = 0;
          attRes.value.forEach((a) => { if (a.data().status === 'present') p++; });
          setAttendancePct(Math.round((p / attRes.value.size) * 100));
        }

        if (routineRes.status === 'fulfilled') {
          const slots = routineRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutineItem, 'id'>) }));
          slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
          setAllRoutines(slots);
        }

        if (noteRes.status === 'fulfilled') {
          setTasks(noteRes.value.docs.map((d) => ({ id: d.id, title: String(d.data().title ?? ''), done: Boolean(d.data().done) })).slice(0, 3));
        }

        if (examRes.status === 'fulfilled') {
          const upcoming = examRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamRow, 'id'>) }))
            .filter((ex) => ex.date >= todayIso)
            .sort((a, b) => a.date.localeCompare(b.date));
          setNextExam(upcoming[0] ?? null);
        }
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen p-6 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (profile.status !== 'active') {
    return (
      <AppShell title="Account Status">
        <Card className="p-6 max-w-lg mx-auto text-center space-y-3">
          <div className="h-11 w-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto"><AlertCircle size={22} /></div>
          <Badge variant="pending">{profile.status.toUpperCase()}</Badge>
          <h2 className="text-lg font-bold text-[#0A2259]">Welcome, {profile.fullName}</h2>
          <p className="text-xs text-slate-600">Your FinSpace account (ID: <strong>{profile.studentId}</strong>) is awaiting Super Admin approval.</p>
        </Card>
      </AppShell>
    );
  }

  // Smart Next / Upcoming Class Reminder Logic (Live -> Later Today -> Tomorrow / Next Class Day)
  const nowDayIdx = nowTick.getDay();
  const nowMin = nowTick.getHours() * 60 + nowTick.getMinutes();
  const todayName = JS_DAY_NAMES[nowDayIdx];

  let nextSchedule: { offset: number; dayLabel: string; dayName: string; classes: RoutineItem[] } | null = null;
  for (let offset = 0; offset < 7; offset++) {
    const checkDayName = JS_DAY_NAMES[(nowDayIdx + offset) % 7];
    const daySlots = allRoutines.filter((r) => {
      if (r.day !== checkDayName || r.status === 'cancelled') return false;
      if (offset === 0) return toMinutes(r.endTime) > nowMin;
      return true;
    });
    if (daySlots.length > 0) {
      nextSchedule = {
        offset,
        dayLabel: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : checkDayName,
        dayName: checkDayName,
        classes: daySlots,
      };
      break;
    }
  }

  const nextFirstClass = nextSchedule?.classes[0] ?? null;
  let reminderBadgeText = '';
  let isLiveClass = false;
  if (nextSchedule && nextFirstClass) {
    const minsUntil = nextSchedule.offset * 1440 + (toMinutes(nextFirstClass.startTime) - nowMin);
    if (minsUntil <= 0) {
      isLiveClass = true;
      const minsLeft = Math.max(1, toMinutes(nextFirstClass.endTime) - nowMin);
      reminderBadgeText = `LIVE NOW • ${minsLeft}m left`;
    } else if (minsUntil < 60) {
      reminderBadgeText = `Starts in ${minsUntil}m`;
    } else {
      const h = Math.floor(minsUntil / 60);
      const m = minsUntil % 60;
      reminderBadgeText = `Starts in ${h}h ${m}m`;
    }
  }

  const todayClasses = allRoutines.filter((s) => s.day === todayName);
  const overallObligation = totalPaid + totalDue;
  const tourPct =
    monthExpected > 0
      ? Math.min(100, Math.round((monthPaid / monthExpected) * 100))
      : overallObligation > 0
      ? Math.min(100, Math.round((totalPaid / overallObligation) * 100))
      : 0;
  const headlinePct = hasAttendance ? attendancePct : tourPct;
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (headlinePct / 100) * ringC;

  const weeklyBars = WEEK_DAYS.map((d) => ({ label: d.short, value: allRoutines.filter((r) => r.day === d.full).length, highlight: d.full === todayName }));

  const GRID_SHORTCUTS = [
    { href: '/materials', title: 'Materials', sub: 'Notes, PDFs & more', icon: <FileText size={18} /> },
    { href: '/routine', title: 'Class Routine', sub: `${todayClasses.length} classes today`, icon: <Calendar size={18} /> },
    { href: '/messages', title: 'Messages', sub: 'Group, anon & voice', icon: <MessageCircle size={18} /> },
    { href: '/tour-fund', title: 'Tour Fund', sub: `Paid ৳${totalPaid.toLocaleString()}`, icon: <Wallet size={18} /> },
  ];

  const SECONDARY_TOOLS = [
    { href: '/courses', label: 'Courses', desc: `${courseCount} active`, icon: <BookOpen size={16} /> },
    { href: '/notices', label: 'Notice Board', desc: `${noticeCount} updates`, icon: <Megaphone size={16} /> },
    { href: '/assignments', label: 'Assignments', desc: 'Tasks & submissions', icon: <ClipboardList size={16} /> },
    { href: '/exams', label: 'Examinations', desc: 'Schedule & seat plan', icon: <Award size={16} /> },
    { href: '/cgpa', label: 'CGPA Calculator', desc: '8-sem estimator', icon: <Calculator size={16} /> },
    { href: '/attendance', label: 'Attendance', desc: 'Class presence log', icon: <ClipboardCheck size={16} /> },
    { href: '/workspace', label: 'My Workspace', desc: 'Private study notes', icon: <NotebookPen size={16} /> },
    { href: '/help', label: 'Help Center', desc: 'FAQs & support', icon: <HelpCircle size={16} /> },
  ];

  return (
    <AppShell title="Home">
      <div className="space-y-5">
        <section className="px-0.5 space-y-1 animate-fs-stagger-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <span>{getTimeGreeting()} {profile.fullName}</span>
              <span aria-hidden="true">👋</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600">
              {profile.departmentId} • {profile.studentId}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500">
            Ready to make progress today? • {getSemesterLabel(profile.currentSemesterId)}
          </p>
        </section>

        {/* Hero Section: FinSpace AI Study Partner + Question Analyzer */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 animate-fs-stagger-1">
          <div className="lg:col-span-7 bg-[#0A2259] text-white rounded-2xl p-5 sm:p-6 relative overflow-hidden shadow-md">
            <div className="relative z-10 space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-white/80">
                <Bot size={13} /> FINSPACE AI STUDY ASSISTANT
              </span>
              <h3 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.025em] leading-[1.15]">
                Meet Your <span className="italic font-semibold text-teal-100 underline decoration-white/30 underline-offset-4">AI Study Partner</span>
              </h3>
              <p className="text-xs sm:text-sm text-white/85 leading-relaxed max-w-md">
                Simple Bangla stories, exam-ready English scripts, math graphs &amp; interactive labs.
              </p>
              <Link href="/ai-assistant" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95">
                <Sparkles size={14} className="text-[#0D7366]" />
                <span>Open FinSpace AI</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          <Link href="/question-analyzer" className="lg:col-span-5 group">
            <div className="h-full p-5 rounded-2xl bg-[#E4F3F0] dark:bg-[#0F2723] border-2 border-[#0D7366]/35 shadow-sm flex flex-col justify-between space-y-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="h-11 w-11 rounded-2xl bg-[#0D7366] text-white flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 shadow-sm">
                  <FileSearch size={22} />
                </div>
                <Badge variant="active">NEW AI</Badge>
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white group-hover:text-[#0D7366] dark:group-hover:text-teal-300 transition-colors">
                  Question Analyzer
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Analyze your study materials and discover the most important exam questions with AI.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0D7366] dark:text-teal-300">
                Analyze Materials <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </Link>
        </section>

        {/* Smart Upcoming Class Reminder (Shows Live / Today / Tomorrow until class time) */}
        {nextSchedule && nextFirstClass && (
          <section className="animate-fs-stagger-2">
            <Card className="p-4 bg-[#E6F4F1] dark:bg-[#0D211E] border border-[#0D7366]/35 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D7366]">
                  <Bell size={14} className={isLiveClass ? 'animate-bounce' : ''} />
                  Upcoming Class Reminder ({nextSchedule.dayLabel})
                </span>
                <Badge variant={isLiveClass ? 'paid' : 'active'}>{reminderBadgeText}</Badge>
              </div>

              <div className="space-y-2">
                {nextSchedule.classes.slice(0, 2).map((cls) => (
                  <Link
                    key={cls.id}
                    href="/routine"
                    className="p-3 rounded-xl bg-white dark:bg-[#0C1715] border border-slate-200/80 flex items-center justify-between gap-3 hover:border-[#0D7366] transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {cls.courseName}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0D7366] tabular-nums">
                          <Clock size={11} /> {formatTime12h(cls.startTime)} – {formatTime12h(cls.endTime)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={11} /> Room {cls.room}
                        </span>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-slate-400 shrink-0" />
                  </Link>
                ))}
              </div>
            </Card>
          </section>
        )}

        <section className="space-y-2.5 animate-fs-stagger-2">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-sm font-bold text-slate-900">Your Progress</h3>
            <Link href="/tour-fund" className="text-xs font-semibold text-[#0D7366] hover:underline">This Semester ▾</Link>
          </div>
          <Card className="p-4 flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
                <circle cx="32" cy="32" r={ringR} fill="none" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="6" />
                <circle cx="32" cy="32" r={ringR} fill="none" stroke="#0D7366" strokeWidth="6" strokeLinecap="round" strokeDasharray={ringC} strokeDashoffset={ringOffset} className="transition-all duration-700 ease-out" />
              </svg>
              <span className="absolute text-xs font-extrabold text-slate-900 tabular-nums">{headlinePct}%</span>
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="text-sm font-bold text-slate-900">Overall Progress</p>
                <p className="text-xs text-slate-500 truncate tabular-nums">{courseCount} courses • Paid ৳{totalPaid.toLocaleString()} • Due ৳{totalDue.toLocaleString()}</p>
              </div>
              <ProgressBar value={headlinePct} max={100} />
            </div>
          </Card>
        </section>

        <section className="grid grid-cols-2 gap-2.5 sm:gap-3 animate-fs-stagger-2">
          {GRID_SHORTCUTS.map((item) => (
            <Link key={item.href} href={item.href} className="group">
              <Card hover className="p-3 sm:p-3.5 flex items-center justify-between gap-2 h-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-slate-100 text-[#0D7366] flex items-center justify-center shrink-0">{item.icon}</div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{item.title}</p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 truncate tabular-nums">{item.sub}</p>
                  </div>
                </div>
                <ChevronRight size={15} className="text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </Card>
            </Link>
          ))}
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5 animate-fs-stagger-3">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent Files</h3>
              <Link href="/materials" className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0D7366] hover:underline">View All <ArrowRight size={12} /></Link>
            </div>
            {fetching ? <div className="space-y-2"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : recentMaterials.length === 0 ? (
              <EmptyState icon={<FileText size={16} />} title="No files yet" description="Materials uploaded for your semester appear here." />
            ) : (
              <div className="space-y-2.5">
                {recentMaterials.slice(0, 3).map((m) => (
                  <a key={m.id} href={m.externalUrl} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-slate-100 text-[#0D7366] flex items-center justify-center shrink-0"><FileText size={15} /></div>
                      <div className="min-w-0"><p className="text-xs font-bold text-slate-900 truncate">{m.title}</p><p className="text-[10px] text-slate-500 truncate">{m.courseId}</p></div>
                    </div>
                    <ExternalLink size={13} className="text-slate-400 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5"><Calendar size={15} className="text-[#0D7366]" /> Today&apos;s Tasks</h3>
                <Link href="/workspace" className="text-[11px] font-semibold text-[#0D7366] hover:underline">Workspace →</Link>
              </div>
              {tasks.length > 0 ? (
                <div className="space-y-2">
                  {tasks.map((t) => (
                    <Link key={t.id} href="/workspace" className="flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900">
                      {t.done ? <CheckSquare size={14} className="text-[#0D7366] shrink-0" /> : <Square size={14} className="text-slate-400 shrink-0" />}
                      <span className={`truncate ${t.done ? 'line-through text-slate-400' : ''}`}>{t.title}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Add study goals in Workspace or check your Class Routine.</p>
              )}
            </div>
            <Link href="/exams" className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 hover:border-[#0D7366]/40 transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#0D7366] shrink-0"><Bell size={14} /></div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">Exam Reminder</p>
                  <p className="text-[10px] text-slate-500 truncate">{nextExam ? `${nextExam.courseCode} (${nextExam.examType}) — ${nextExam.date}` : 'View examination schedule'}</p>
                </div>
              </div>
              <ChevronRight size={14} className="text-slate-400 shrink-0" />
            </Link>
          </Card>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fs-stagger-4">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2"><TrendingUp size={16} className="text-[#0D7366]" /><h3 className="text-sm font-bold text-[#0A2259]">Weekly Class Overview</h3></div>
              <Link href="/routine" className="text-xs font-semibold text-[#0D7366] hover:underline">Full Routine →</Link>
            </div>
            <BarMiniChart bars={weeklyBars} />
          </Card>
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A2259]">Tour Contribution Trend</h3>
              <Link href="/tour-fund" className="text-xs font-semibold text-[#0D7366] hover:underline">Tour Ledger →</Link>
            </div>
            <TrendAreaChart points={trendPoints} />
          </Card>
        </section>

        <section className="animate-fs-stagger-4">
          <CollapsibleSection title="More Academic & Personal Tools" subtitle="Courses, Notices, Assignments, Exams, CGPA Calculator, Attendance, Workspace & Help">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              {SECONDARY_TOOLS.map((item) => (
                <Link key={item.href} href={item.href} className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 hover:border-[#0D7366]/50 transition-all">
                  <div className="p-2 rounded-lg bg-white border border-slate-200/70 text-[#0D7366] shrink-0">{item.icon}</div>
                  <div className="min-w-0"><p className="text-xs font-bold text-slate-800 truncate">{item.label}</p><p className="text-[10px] text-slate-500 truncate">{item.desc}</p></div>
                </Link>
              ))}
            </div>
          </CollapsibleSection>
        </section>
      </div>
    </AppShell>
  );
}
