'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  Wallet,
  BookOpen,
  Calendar,
  FileText,
  Sparkles,
  AlertCircle,
  Megaphone,
  ClipboardList,
  Award,
  Calculator,
  ClipboardCheck,
  NotebookPen,
  HelpCircle,
  TrendingUp,
  ChevronRight,
  ExternalLink,
  MessageCircle,
  Bell,
  Bot,
  CheckSquare,
  Square,
  ArrowRight,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import {
  BarMiniChart,
  Card,
  CollapsibleSection,
  EmptyState,
  ProgressBar,
  Skeleton,
  TrendAreaChart,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';
import type { TourDueItem } from '@/types/database';

interface RoutineItem {
  id: string;
  day: string;
  courseName: string;
  room: string;
  startTime: string;
  endTime: string;
}

interface MaterialItem {
  id: string;
  title: string;
  courseId: string;
  category?: string;
  externalUrl: string;
  createdAt?: { seconds: number };
}

interface NoteTask {
  id: string;
  title: string;
  done: boolean;
}

interface ExamRow {
  id: string;
  courseCode: string;
  examType: string;
  date: string;
}

const WEEK_DAYS = [
  { full: 'Saturday', short: 'Sat' },
  { full: 'Sunday', short: 'Sun' },
  { full: 'Monday', short: 'Mon' },
  { full: 'Tuesday', short: 'Tue' },
  { full: 'Wednesday', short: 'Wed' },
  { full: 'Thursday', short: 'Thu' },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning,';
  if (hour < 17) return 'Good Afternoon,';
  return 'Good Evening,';
}

export default function DashboardPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [fetching, setFetching] = useState(true);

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
          let paid = 0;
          let due = 0;
          let mExp = 0;
          let mPaid = 0;
          const duesArr: TourDueItem[] = [];
          dueRes.value.forEach((d) => {
            const item = d.data() as TourDueItem;
            duesArr.push(item);
            paid += item.paidAmount ?? 0;
            if (item.status !== 'waived') due += item.remainingAmount ?? 0;
            if (item.month === currentMonth) {
              mExp = item.expectedAmount ?? 0;
              mPaid = item.paidAmount ?? 0;
            }
          });
          duesArr.sort((a, b) => a.month.localeCompare(b.month));
          setTrendPoints(duesArr.slice(-6).map((d) => ({ label: d.month.slice(5), value: d.paidAmount })));
          setTotalPaid(paid);
          setTotalDue(due);
          setMonthExpected(mExp);
          setMonthPaid(mPaid);
        }

        if (courseRes.status === 'fulfilled') setCourseCount(courseRes.value.size);
        if (noticeRes.status === 'fulfilled') setNoticeCount(noticeRes.value.size);

        if (matRes.status === 'fulfilled') {
          const mats = matRes.value.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MaterialItem, 'id'>),
          }));
          mats.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setRecentMaterials(mats);
        }

        if (attRes.status === 'fulfilled' && attRes.value.size > 0) {
          setHasAttendance(true);
          let p = 0;
          attRes.value.forEach((a) => {
            if (a.data().status === 'present') p++;
          });
          setAttendancePct(Math.round((p / attRes.value.size) * 100));
        }

        if (routineRes.status === 'fulfilled') {
          const slots = routineRes.value.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RoutineItem, 'id'>),
          }));
          slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
          setAllRoutines(slots);
        }

        if (noteRes.status === 'fulfilled') {
          const list = noteRes.value.docs.map((d) => ({
            id: d.id,
            title: String(d.data().title ?? ''),
            done: Boolean(d.data().done),
          }));
          setTasks(list.slice(0, 3));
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
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (profile.status !== 'active') {
    return (
      <AppShell title="Account Status">
        <Card className="p-6 max-w-lg mx-auto text-center space-y-3">
          <div className="h-11 w-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle size={22} />
          </div>
          <Badge variant="pending">{profile.status.toUpperCase()}</Badge>
          <h2 className="text-lg font-bold text-[#0A2259]">Welcome, {profile.fullName}</h2>
          <p className="text-xs text-slate-600">
            Your FinSpace account (ID: <strong>{profile.studentId}</strong>) is awaiting Super Admin approval.
          </p>
        </Card>
      </AppShell>
    );
  }

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todayClasses = allRoutines.filter((s) => s.day === todayName);

  const tourMonthPct =
    monthExpected > 0
      ? Math.min(100, Math.round((monthPaid / monthExpected) * 100))
      : totalPaid > 0 && totalDue === 0
      ? 100
      : 0;

  const headlinePct = hasAttendance ? attendancePct : tourMonthPct;
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (headlinePct / 100) * ringC;

  const weeklyBars = WEEK_DAYS.map((d) => ({
    label: d.short,
    value: allRoutines.filter((r) => r.day === d.full).length,
    highlight: d.full === todayName,
  }));

  const GRID_SHORTCUTS = [
    {
      href: '/materials',
      title: 'Materials',
      sub: 'Notes, PDFs & more',
      icon: <FileText size={18} />,
    },
    {
      href: '/routine',
      title: 'Class Routine',
      sub: `${todayClasses.length} classes today`,
      icon: <Calendar size={18} />,
    },
    {
      href: '/messages',
      title: 'Messages',
      sub: 'Group & voice chat',
      icon: <MessageCircle size={18} />,
    },
    {
      href: '/tour-fund',
      title: 'Tour Fund',
      sub: `Paid ৳${totalPaid.toLocaleString()}`,
      icon: <Wallet size={18} />,
    },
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
        {/* 1. Greeting Header (Matches Mockup Top) */}
        <section className="px-0.5 space-y-1 animate-fs-stagger-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <span>
                {getTimeGreeting()} {profile.fullName}
              </span>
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

        {/* 2. Featured Hero Banner -> FinSpace AI (Exact Hero Spot from Mockup) */}
        <section className="animate-fs-stagger-1">
          <div className="bg-[#0A2259] text-white rounded-2xl p-5 sm:p-6 relative overflow-hidden shadow-md">
            <div className="relative z-10 max-w-md space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-white/80">
                <Bot size={13} /> FINSPACE AI TUTOR
              </span>

              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
                ELI10 • Visuals • Simulations
              </h3>

              <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
                Simple Bangla stories, exam-ready English scripts, math graphs &amp; interactive labs.
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-2">
                <Link
                  href="/ai-assistant"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95"
                >
                  <Sparkles size={14} className="text-[#6D4AFF]" />
                  <span>Open FinSpace AI</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>

            {/* Subtle Decorative Stacked Books SVG on Right (Preserves Mockup Silhouette) */}
            <div className="hidden xs:block sm:block absolute right-3 bottom-2 opacity-25 pointer-events-none">
              <svg viewBox="0 0 120 96" className="w-28 h-24 sm:w-36 sm:h-28">
                <circle cx="84" cy="48" r="40" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.4" />
                <rect x="24" y="56" width="76" height="17" rx="4" fill="#FFFFFF" opacity="0.45" />
                <rect x="24" y="56" width="14" height="17" rx="3" fill="#FFFFFF" />
                <rect x="30" y="34" width="70" height="17" rx="4" fill="#FFFFFF" opacity="0.7" />
                <rect x="30" y="34" width="14" height="17" rx="3" fill="#FFFFFF" />
              </svg>
            </div>
          </div>
        </section>

        {/* 3. "Your Progress" Card (Matches Mockup Ring + Progress Bar) */}
        <section className="space-y-2.5 animate-fs-stagger-2">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-sm font-bold text-slate-900">Your Progress</h3>
            <Link href="/tour-fund" className="text-xs font-semibold text-[#0B5ED7] hover:underline">
              This Semester ▾
            </Link>
          </div>

          <Card className="p-4 flex items-center gap-4">
            {/* Compact Circular Ring */}
            <div className="relative h-16 w-16 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
                <circle
                  cx="32"
                  cy="32"
                  r={ringR}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-white/10"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={ringR}
                  fill="none"
                  stroke="#6D4AFF"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <span className="absolute text-xs font-extrabold text-slate-900 tabular-nums">
                {headlinePct}%
              </span>
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <p className="text-sm font-bold text-slate-900">Overall Progress</p>
                <p className="text-xs text-slate-500 truncate tabular-nums">
                  {courseCount} courses • Paid ৳{totalPaid.toLocaleString()} • Due ৳{totalDue.toLocaleString()}
                </p>
              </div>
              <ProgressBar
                value={hasAttendance ? attendancePct : monthPaid}
                max={hasAttendance ? 100 : Math.max(1, monthExpected || totalPaid || 1)}
              />
            </div>
          </Card>
        </section>

        {/* 4. 2x2 Feature Grid (Matches Mockup 4 Wide Shortcut Cards) */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-3 animate-fs-stagger-2">
          {GRID_SHORTCUTS.map((item) => (
            <Link key={item.href} href={item.href} className="group">
              <Card hover className="p-3 sm:p-3.5 flex items-center justify-between gap-2 h-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-slate-100 text-[#0B5ED7] flex items-center justify-center shrink-0">
                    {item.icon}
                  </div>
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

        {/* 5. Side-by-Side Bottom Cards (Matches Mockup Recent Files | Today's Tasks & Reminder) */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5 animate-fs-stagger-3">
          {/* Left: Recent Files */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent Files</h3>
              <Link href="/materials" className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0B5ED7] hover:underline">
                View All <ArrowRight size={12} />
              </Link>
            </div>

            {fetching ? (
              <div className="space-y-2"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            ) : recentMaterials.length === 0 ? (
              <EmptyState
                icon={<FileText size={16} />}
                title="No files yet"
                description="Materials uploaded for your semester appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {recentMaterials.slice(0, 3).map((m) => (
                  <a
                    key={m.id}
                    href={m.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-slate-100 text-[#0B5ED7] flex items-center justify-center shrink-0">
                        <FileText size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{m.title}</p>
                        <p className="text-[10px] text-slate-500 truncate">{m.courseId}</p>
                      </div>
                    </div>
                    <ExternalLink size={13} className="text-slate-400 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </Card>

          {/* Right: Today's Tasks & Upcoming Exam Reminder */}
          <Card className="p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                  <Calendar size={15} className="text-[#0B5ED7]" /> Today&apos;s Tasks
                </h3>
                <Link href="/workspace" className="text-[11px] font-semibold text-[#0B5ED7] hover:underline">
                  Workspace →
                </Link>
              </div>

              {tasks.length > 0 ? (
                <div className="space-y-2">
                  {tasks.map((t) => (
                    <Link key={t.id} href="/workspace" className="flex items-center gap-2 text-xs text-slate-700 hover:text-slate-900">
                      {t.done ? (
                        <CheckSquare size={14} className="text-[#6D4AFF] shrink-0" />
                      ) : (
                        <Square size={14} className="text-slate-400 shrink-0" />
                      )}
                      <span className={`truncate ${t.done ? 'line-through text-slate-400' : ''}`}>
                        {t.title}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : todayClasses.length > 0 ? (
                <div className="space-y-1.5">
                  {todayClasses.slice(0, 3).map((c) => (
                    <div key={c.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50">
                      <span className="font-semibold text-slate-800 truncate">{c.courseName}</span>
                      <span className="text-[11px] text-[#0B5ED7] tabular-nums shrink-0">{c.startTime}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Add study goals in Workspace or check your Class Routine.
                </p>
              )}
            </div>

            <Link
              href="/exams"
              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 hover:border-[#6D4AFF]/40 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#0B5ED7] shrink-0">
                  <Bell size={14} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">Exam Reminder</p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {nextExam ? `${nextExam.courseCode} (${nextExam.examType}) — ${nextExam.date}` : 'View examination schedule'}
                  </p>
                </div>
              </div>
              <ChevronRight size={14} className="text-slate-400 shrink-0" />
            </Link>
          </Card>
        </section>

        {/* 6. Existing Weekly Class Chart & Tour Fund Trend (Preserved Intact) */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fs-stagger-4">
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-[#0B5ED7]" />
                <h3 className="text-sm font-bold text-[#0A2259]">Weekly Class Overview</h3>
              </div>
              <Link href="/routine" className="text-xs font-semibold text-[#0B5ED7] hover:underline">
                Full Routine →
              </Link>
            </div>
            <BarMiniChart bars={weeklyBars} />
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A2259]">Tour Contribution Trend</h3>
              <Link href="/tour-fund" className="text-xs font-semibold text-[#0B5ED7] hover:underline">
                Tour Ledger →
              </Link>
            </div>
            <TrendAreaChart points={trendPoints} />
          </Card>
        </section>

        {/* 7. More Academic & Personal Tools (Preserved Intact) */}
        <section className="animate-fs-stagger-4">
          <CollapsibleSection
            title="More Academic & Personal Tools"
            subtitle="Courses, Notices, Assignments, Exams, CGPA Calculator, Attendance, Workspace & Help"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              {SECONDARY_TOOLS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 hover:border-[#0B5ED7]/50 transition-all"
                >
                  <div className="p-2 rounded-lg bg-white border border-slate-200/70 text-[#0B5ED7] shrink-0">
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">{item.label}</p>
                    <p className="text-[10px] text-slate-500 truncate">{item.desc}</p>
                  </div>
                </Link>
              ))}
            </div>
          </CollapsibleSection>
        </section>
      </div>
    </AppShell>
  );
}
