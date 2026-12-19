'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  Wallet,
  BookOpen,
  Bot,
  Calendar,
  ArrowRight,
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
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import {
  BarMiniChart,
  Card,
  CollapsibleSection,
  EmptyState,
  RingGauge,
  Skeleton,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import type { TourDueItem } from '@/types/database';

interface RoutineItem {
  id: string;
  day: string;
  courseName: string;
  room: string;
  startTime: string;
  endTime: string;
}

const WEEK_DAYS = [
  { full: 'Saturday', short: 'Sat' },
  { full: 'Sunday', short: 'Sun' },
  { full: 'Monday', short: 'Mon' },
  { full: 'Tuesday', short: 'Tue' },
  { full: 'Wednesday', short: 'Wed' },
  { full: 'Thursday', short: 'Thu' },
];

export default function DashboardPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [fetching, setFetching] = useState(true);
  const [totalPaid, setTotalPaid] = useState(0);
  const [totalDue, setTotalDue] = useState(0);
  const [monthExpected, setMonthExpected] = useState(0);
  const [monthPaid, setMonthPaid] = useState(0);
  const [courseCount, setCourseCount] = useState(0);
  const [materialCount, setMaterialCount] = useState(0);
  const [noticeCount, setNoticeCount] = useState(0);
  const [attendancePct, setAttendancePct] = useState(0);
  const [hasAttendance, setHasAttendance] = useState(false);
  const [allRoutines, setAllRoutines] = useState<RoutineItem[]>([]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const currentMonth = new Date().toISOString().slice(0, 7);

        const [dueRes, courseRes, matRes, attRes, routineRes, noticeRes] = await Promise.allSettled([
          getDocs(query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'courses'), where('batchId', '==', profile.batchId))),
          getDocs(query(collection(db, 'materials'), where('batchId', '==', profile.batchId))),
          getDocs(query(collection(db, 'attendance'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'routines'), where('batchId', '==', profile.batchId))),
          getDocs(query(collection(db, 'notices'), where('batchId', '==', profile.batchId))),
        ]);

        if (dueRes.status === 'fulfilled') {
          let paid = 0;
          let due = 0;
          let mExp = 0;
          let mPaid = 0;
          dueRes.value.forEach((d) => {
            const item = d.data() as TourDueItem;
            paid += item.paidAmount ?? 0;
            if (item.status !== 'waived') due += item.remainingAmount ?? 0;
            if (item.month === currentMonth) {
              mExp = item.expectedAmount ?? 0;
              mPaid = item.paidAmount ?? 0;
            }
          });
          setTotalPaid(paid);
          setTotalDue(due);
          setMonthExpected(mExp);
          setMonthPaid(mPaid);
        }

        if (courseRes.status === 'fulfilled') setCourseCount(courseRes.value.size);
        if (matRes.status === 'fulfilled') setMaterialCount(matRes.value.size);
        if (noticeRes.status === 'fulfilled') setNoticeCount(noticeRes.value.size);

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
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-6 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-28 w-full" />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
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
          <p className="text-xs text-slate-600 leading-relaxed">
            Your FinSpace account (Student ID: <strong>{profile.studentId}</strong>) is awaiting Super Admin approval.
          </p>
        </Card>
      </AppShell>
    );
  }

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todayClasses = allRoutines.filter((s) => s.day === todayName);
  const tourMonthPct = monthExpected > 0 ? Math.min(100, Math.round((monthPaid / monthExpected) * 100)) : 0;

  const weeklyBars = WEEK_DAYS.map((d) => ({
    label: d.short,
    value: allRoutines.filter((r) => r.day === d.full).length,
    highlight: d.full === todayName,
  }));

  const ESSENTIAL_TOOLS = [
    {
      href: '/courses',
      title: 'Courses',
      meta: `${courseCount} active courses`,
      icon: <BookOpen size={19} />,
      color: 'bg-[#0A2259]/8 text-[#0A2259]',
      badge: profile.currentSemesterId,
    },
    {
      href: '/materials',
      title: 'Study Materials',
      meta: `${materialCount} notes & files`,
      icon: <FileText size={19} />,
      color: 'bg-blue-50 text-[#0B5ED7]',
      badge: 'Library',
    },
    {
      href: '/routine',
      title: 'Class Routine',
      meta: `${todayClasses.length} classes today`,
      icon: <Calendar size={19} />,
      color: 'bg-sky-50 text-[#00A8E8]',
      badge: todayName.slice(0, 3),
    },
    {
      href: '/ai-assistant',
      title: 'FinSpace AI Study',
      meta: 'Ask, summarize & MCQs',
      icon: <Bot size={19} />,
      color: 'bg-[#0A2259] text-white',
      badge: 'AI',
    },
    {
      href: '/tour-fund',
      title: 'Tour Fund',
      meta: `Paid ৳${totalPaid.toLocaleString()} • Due ৳${totalDue.toLocaleString()}`,
      icon: <Wallet size={19} />,
      color: 'bg-emerald-50 text-emerald-700',
      badge: totalDue > 0 ? 'Due' : 'Clear',
    },
    {
      href: '/notices',
      title: 'Notice Board',
      meta: `${noticeCount} batch notices`,
      icon: <Megaphone size={19} />,
      color: 'bg-amber-50 text-amber-700',
      badge: 'Updates',
    },
  ];

  const SECONDARY_TOOLS = [
    { href: '/assignments', label: 'Assignments', desc: 'Tasks & submissions', icon: <ClipboardList size={16} /> },
    { href: '/exams', label: 'Examinations', desc: 'Schedule & seat plan', icon: <Award size={16} /> },
    { href: '/cgpa', label: 'CGPA Calculator', desc: 'GPA estimator', icon: <Calculator size={16} /> },
    { href: '/attendance', label: 'Attendance', desc: 'Class presence log', icon: <ClipboardCheck size={16} /> },
    { href: '/workspace', label: 'Workspace', desc: 'Private study notes', icon: <NotebookPen size={16} /> },
    { href: '/help', label: 'Help Center', desc: 'FAQs & support', icon: <HelpCircle size={16} /> },
  ];

  return (
    <AppShell title="Dashboard">
      <div className="space-y-5">
        {/* Compact FinSpace Welcome Header */}
        <Card className="overflow-hidden animate-fs-stagger-1">
          <div className="bg-[#0A2259] px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="h-2 w-2 rounded-full bg-[#00A8E8] animate-pulse" />
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  {profile.fullName}
                </h2>
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-white/15 text-sky-200">
                  {profile.studentId}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                {profile.departmentId} • Batch {profile.batchId} • Semester {profile.currentSemesterId}
              </p>
            </div>

            <Link
              href="/ai-assistant"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#00A8E8] hover:bg-[#0096D1] text-white text-xs font-semibold transition-all active:scale-95 shrink-0"
            >
              <Sparkles size={14} /> Open AI Study Assistant
            </Link>
          </div>
        </Card>

        {/* SECTION 1: PRIORITY ESSENTIAL TOOLS (FRONT & CENTER) */}
        <section className="space-y-2.5 animate-fs-stagger-2">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0A2259]">
              Essential Tools
            </h3>
            <span className="text-[11px] text-slate-500">Quick Academic &amp; Fund Access</span>
          </div>

          {fetching ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {ESSENTIAL_TOOLS.map((tool) => (
                <Link key={tool.href} href={tool.href} className="group">
                  <Card hover className="p-3.5 sm:p-4 h-full flex flex-col justify-between space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className={`p-2.5 rounded-xl transition-transform duration-200 group-hover:scale-105 ${tool.color}`}>
                        {tool.icon}
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                        {tool.badge}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <h4 className="text-sm font-bold text-slate-900 group-hover:text-[#0B5ED7] transition-colors truncate">
                          {tool.title}
                        </h4>
                        <ArrowRight size={13} className="text-slate-300 group-hover:text-[#0B5ED7] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate tabular-nums">
                        {tool.meta}
                      </p>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* SECTION 2: ANIMATED VISUALIZATIONS & TODAY'S CLASSES */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fs-stagger-3">
          {/* Weekly Class Schedule Visualization + Today's Classes */}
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

            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-500 mb-2">
                Today ({todayName})
              </p>
              {todayClasses.length === 0 ? (
                <EmptyState
                  icon={<Calendar size={16} />}
                  title="No classes scheduled today"
                  description="Tap Full Routine above to view your weekly timetable."
                />
              ) : (
                <div className="space-y-2">
                  {todayClasses.slice(0, 3).map((c) => (
                    <div key={c.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{c.courseName}</p>
                        <p className="text-[11px] text-slate-500">Room {c.room}</p>
                      </div>
                      <span className="font-semibold text-[#0A2259] tabular-nums shrink-0">
                        {c.startTime} – {c.endTime}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Animated Ring Visualizations (Tour Fund + Attendance) */}
          <Card className="p-4 space-y-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A2259]">Progress Visualizations</h3>
              <Link href="/tour-fund" className="text-xs font-semibold text-[#0B5ED7] hover:underline">
                Tour Ledger →
              </Link>
            </div>

            <div className="space-y-3">
              <RingGauge
                percent={tourMonthPct}
                label="Monthly Tour Fund Target"
                sublabel={`Paid ৳${monthPaid.toLocaleString()} of ৳${monthExpected.toLocaleString()} • Total Deposited ৳${totalPaid.toLocaleString()}`}
                color="#0A2259"
              />
              <RingGauge
                percent={hasAttendance ? attendancePct : 0}
                label="Academic Attendance Rate"
                sublabel={hasAttendance ? 'Verified class attendance percentage' : 'No attendance logs recorded yet'}
                color="#00A8E8"
              />
            </div>
          </Card>
        </section>

        {/* SECTION 3: SECONDARY & PERSONAL TOOLS (TUCKED CLEANLY IN ONE SECTION) */}
        <section className="animate-fs-stagger-4">
          <CollapsibleSection
            title="More Academic & Personal Tools"
            subtitle="Assignments, Exams, CGPA Calculator, Attendance, Private Workspace & Help"
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
              {SECONDARY_TOOLS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 hover:border-[#0B5ED7]/50 hover:bg-blue-50/30 transition-all active:scale-[0.98]"
                >
                  <div className="p-2 rounded-lg bg-white border border-slate-200/70 text-[#0A2259] shrink-0">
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
