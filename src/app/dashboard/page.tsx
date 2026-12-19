'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import {
  Wallet,
  BookOpen,
  Bot,
  Bell,
  ArrowRight,
  Calendar,
  ClipboardCheck,
  FileText,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, ProgressBar, Skeleton, StatCard } from '@/components/ui/Primitives';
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

export default function DashboardPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [fetching, setFetching] = useState(true);
  const [totalPaid, setTotalPaid] = useState(0);
  const [totalDue, setTotalDue] = useState(0);
  const [monthExpected, setMonthExpected] = useState(0);
  const [monthPaid, setMonthPaid] = useState(0);
  const [courseCount, setCourseCount] = useState(0);
  const [attendancePct, setAttendancePct] = useState<number | null>(null);
  const [todayClasses, setTodayClasses] = useState<RoutineItem[]>([]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const currentMonth = new Date().toISOString().slice(0, 7);
        const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });

        const [dueRes, courseRes, attRes, routineRes] = await Promise.allSettled([
          getDocs(query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'courses'), where('batchId', '==', profile.batchId))),
          getDocs(query(collection(db, 'attendance'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'routines'), where('batchId', '==', profile.batchId))),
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

        if (attRes.status === 'fulfilled' && attRes.value.size > 0) {
          let p = 0;
          attRes.value.forEach((a) => {
            if (a.data().status === 'present') p++;
          });
          setAttendancePct(Math.round((p / attRes.value.size) * 100));
        }

        if (routineRes.status === 'fulfilled') {
          const slots = routineRes.value.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<RoutineItem, 'id'>) }))
            .filter((s) => s.day === todayName);
          setTodayClasses(slots);
        }
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] p-6 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-28 w-full rounded-xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-24" />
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
            Your FinSpace account (Student ID: <strong>{profile.studentId}</strong>) is awaiting Super Admin approval. Once approved, all academic and Tour Fund modules will unlock automatically.
          </p>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell title="Dashboard">
      <div className="space-y-5">
        {/* Hero Welcome Card */}
        <Card className="overflow-hidden border-slate-200">
          <div className="bg-[#0A2259] px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  Welcome back, {profile.fullName}
                </h2>
                <span className="inline-flex items-center h-5 px-2 text-[10px] font-semibold rounded-full bg-white/15 text-sky-200">
                  {profile.studentId}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                <span>Dept: <strong className="text-white">{profile.departmentId}</strong></span>
                <span>•</span>
                <span>Batch: <strong className="text-white">{profile.batchId}</strong></span>
                <span>•</span>
                <span>Semester: <strong className="text-white">{profile.currentSemesterId}</strong></span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/ai-assistant"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00A8E8] hover:bg-[#0096D1] text-white text-xs font-semibold transition-colors"
              >
                <Sparkles size={14} /> AI Study
              </Link>
              <Link
                href="/tour-fund"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#0A2259] hover:bg-slate-100 text-xs font-semibold transition-colors"
              >
                <Wallet size={14} /> Tour Fund
              </Link>
            </div>
          </div>

          {/* Quick Navigation Strip */}
          <div className="px-5 py-3 bg-white grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <Link href="/courses" className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 text-slate-700 font-medium">
              <BookOpen size={15} className="text-[#0B5ED7]" /> Courses
            </Link>
            <Link href="/materials" className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 text-slate-700 font-medium">
              <FileText size={15} className="text-[#0A2259]" /> Study Library
            </Link>
            <Link href="/routine" className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 text-slate-700 font-medium">
              <Calendar size={15} className="text-[#0B5ED7]" /> Class Routine
            </Link>
            <Link href="/notifications" className="flex items-center gap-2 p-2 rounded-lg hover:bg-slate-50 text-slate-700 font-medium">
              <Bell size={15} className="text-[#00A8E8]" /> Notifications
            </Link>
          </div>
        </Card>

        {/* KPI Cards */}
        {fetching ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              label="Tour Deposited"
              value={`৳${totalPaid.toLocaleString()}`}
              subtext="Verified lifetime total"
              icon={<Wallet size={18} />}
              accent="navy"
            />
            <StatCard
              label="Tour Due"
              value={`৳${totalDue.toLocaleString()}`}
              subtext={totalDue === 0 ? 'All clear' : 'Outstanding balance'}
              icon={<Wallet size={18} />}
              accent={totalDue > 0 ? 'danger' : 'success'}
            />
            <StatCard
              label="Batch Courses"
              value={`${courseCount}`}
              subtext={`Semester ${profile.currentSemesterId}`}
              icon={<BookOpen size={18} />}
              accent="blue"
            />
            <StatCard
              label="Attendance"
              value={attendancePct !== null ? `${attendancePct}%` : '—'}
              subtext={attendancePct !== null ? 'Overall rate' : 'No logs yet'}
              icon={<ClipboardCheck size={18} />}
              accent="cyan"
            />
          </div>
        )}

        {/* Two-Column Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Today's Classes */}
          <Card className="p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[#0A2259]">Today&apos;s Classes</h3>
                <Link href="/routine" className="text-xs font-semibold text-[#0B5ED7] inline-flex items-center gap-1 hover:underline">
                  Full Routine <ArrowRight size={12} />
                </Link>
              </div>
              {todayClasses.length === 0 ? (
                <EmptyState
                  icon={<Calendar size={18} />}
                  title="No classes scheduled today"
                  description="Check the full weekly routine for upcoming sessions."
                />
              ) : (
                <div className="space-y-2">
                  {todayClasses.map((c) => (
                    <div key={c.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold text-slate-900">{c.courseName}</p>
                        <p className="text-[11px] text-slate-500">Room: {c.room}</p>
                      </div>
                      <span className="text-xs font-semibold text-[#0A2259] tabular-nums">
                        {c.startTime} – {c.endTime}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          {/* Integrated Tour Fund Card */}
          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#0A2259]">Monthly Tour Fund Progress</h3>
                <p className="text-xs text-slate-500">Linked to {profile.studentId}</p>
              </div>
              <Link href="/tour-fund" className="text-xs font-semibold text-[#0B5ED7] inline-flex items-center gap-1 hover:underline">
                Open Ledger <ArrowRight size={12} />
              </Link>
            </div>

            <ProgressBar
              value={monthPaid}
              max={monthExpected}
              label={`This Month: ৳${monthPaid.toLocaleString()} / ৳${monthExpected.toLocaleString()}`}
            />

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-600">
                <Bot size={16} className="text-[#00A8E8]" />
                <span>Need exam prep help?</span>
              </div>
              <Link href="/ai-assistant" className="font-semibold text-[#0A2259] hover:underline">
                Ask FinSpace AI →
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
