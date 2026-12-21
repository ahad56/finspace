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
  Search,
  Clock,
  MapPin,
  ExternalLink,
  MessageCircle,
  BarChart3,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import {
  BarMiniChart,
  Card,
  CollapsibleSection,
  EmptyState,
  ProgressBar,
  RingGauge,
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
  const [searchQuery, setSearchQuery] = useState('');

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

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const currentMonth = new Date().toISOString().slice(0, 7);
        const sem = profile.currentSemesterId;

        const [dueRes, courseRes, matRes, attRes, routineRes, noticeRes] = await Promise.allSettled([
          getDocs(query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'courses'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'materials'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'attendance'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'routines'), where('semesterId', '==', sem))),
          getDocs(query(collection(db, 'notices'), where('semesterId', '==', sem))),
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
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen p-6 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-32 w-full" />
        <div className="grid grid-cols-4 gap-2.5">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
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
          <p className="text-xs text-slate-600">
            Your FinSpace account (ID: <strong>{profile.studentId}</strong>) is awaiting Super Admin approval.
          </p>
        </Card>
      </AppShell>
    );
  }

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todayMonthShort = new Date().toLocaleDateString('en-US', { month: 'short' });
  const todayDayNum = new Date().getDate();

  const todayClasses = allRoutines.filter((s) => s.day === todayName);
  const upcomingList = (todayClasses.length > 0 ? todayClasses : allRoutines).filter((c) =>
    !searchQuery.trim()
      ? true
      : c.courseName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.room.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredMaterials = recentMaterials.filter((m) =>
    !searchQuery.trim()
      ? true
      : m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.courseId.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const tourMonthPct =
    monthExpected > 0
      ? Math.min(100, Math.round((monthPaid / monthExpected) * 100))
      : totalPaid > 0 && totalDue === 0
      ? 100
      : 0;

  const headlinePct = hasAttendance ? attendancePct : tourMonthPct;

  const weeklyBars = WEEK_DAYS.map((d) => ({
    label: d.short,
    value: allRoutines.filter((r) => r.day === d.full).length,
    highlight: d.full === todayName,
  }));

  const QUICK_ACTIONS = [
    { href: '/courses', label: 'My Classes', icon: <BookOpen size={20} /> },
    { href: '/materials', label: 'Materials', icon: <FileText size={20} /> },
    { href: '/messages', label: 'Messages', icon: <MessageCircle size={20} /> },
    { href: '/tour-fund', label: 'Tour Fund', icon: <Wallet size={20} /> },
  ];

  const SECONDARY_TOOLS = [
    { href: '/routine', label: 'Class Routine', desc: `${todayClasses.length} today`, icon: <Calendar size={16} /> },
    { href: '/notices', label: 'Notice Board', desc: `${noticeCount} updates`, icon: <Megaphone size={16} /> },
    { href: '/assignments', label: 'Assignments', desc: 'Tasks & submissions', icon: <ClipboardList size={16} /> },
    { href: '/exams', label: 'Examinations', desc: 'Schedule & seat plan', icon: <Award size={16} /> },
    { href: '/cgpa', label: 'CGPA Calculator', desc: '8-sem estimator', icon: <Calculator size={16} /> },
    { href: '/attendance', label: 'Attendance', desc: 'Class presence log', icon: <ClipboardCheck size={16} /> },
    { href: '/workspace', label: 'Workspace', desc: 'Private study notes', icon: <NotebookPen size={16} /> },
    { href: '/help', label: 'Help Center', desc: 'FAQs & support', icon: <HelpCircle size={16} /> },
  ];

  return (
    <AppShell title="Home">
      <div className="space-y-5">
        {/* 1. Greeting Block (Matches Reference Mockup Top) */}
        <section className="px-0.5 space-y-1 animate-fs-stagger-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs sm:text-sm font-medium text-slate-500">
              {getTimeGreeting()}
            </p>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-600">
              {profile.departmentId} • {profile.studentId}
            </span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
            <span>{profile.fullName}</span>
            <span aria-hidden="true">👋</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Ready to learn, grow, and achieve more? • {getSemesterLabel(profile.currentSemesterId)}
          </p>
        </section>

        {/* 2. Search Bar */}
        <section className="animate-fs-stagger-1">
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-3 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for classes, materials, or anything..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200/90 rounded-2xl shadow-sm focus:outline-none focus:border-[#6D4AFF]"
            />
          </div>
        </section>

        {/* 3. Featured Progress Card (Matches Mockup Card + Book Graphic) */}
        <section className="animate-fs-stagger-2">
          <Card className="p-4 sm:p-5 relative overflow-hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-2.5 flex-1 min-w-0 z-10">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {hasAttendance ? 'Attendance & Progress' : 'Monthly Tour Fund Progress'}
                </p>

                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                    {headlinePct}%
                  </span>
                  <span className="text-xs sm:text-sm font-medium text-slate-500">
                    of this semester
                  </span>
                </div>

                <ProgressBar
                  value={hasAttendance ? attendancePct : monthPaid}
                  max={hasAttendance ? 100 : Math.max(1, monthExpected || totalPaid || 1)}
                />

                <Link
                  href="/tour-fund"
                  className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-[#0B5ED7] pt-0.5"
                >
                  <span className="p-1 rounded-md bg-slate-100 text-[#0B5ED7]">
                    <BarChart3 size={13} />
                  </span>
                  <span className="truncate tabular-nums">
                    {courseCount} courses • Paid ৳{totalPaid.toLocaleString()} • Due ৳{totalDue.toLocaleString()}
                  </span>
                  <ChevronRight size={14} className="shrink-0" />
                </Link>
              </div>

              {/* Clean Subtle Stacked Books SVG Accent */}
              <div className="hidden xs:flex sm:flex items-center justify-center shrink-0 pr-1 opacity-90">
                <svg viewBox="0 0 110 90" className="w-24 h-20 sm:w-28 sm:h-24">
                  <path
                    d="M15 72 C35 66, 75 66, 98 72 L98 80 C75 84, 35 84, 15 80 Z"
                    fill="currentColor"
                    className="text-slate-200 dark:text-white/10"
                  />
                  <rect x="20" y="48" width="68" height="16" rx="4" fill="#6D4AFF" opacity="0.22" />
                  <rect x="20" y="48" width="12" height="16" rx="3" fill="#6D4AFF" />
                  <rect x="26" y="28" width="64" height="16" rx="4" fill="#6D4AFF" opacity="0.45" />
                  <rect x="26" y="28" width="12" height="16" rx="3" fill="#6D4AFF" />
                  <line x1="44" y1="36" x2="80" y2="36" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
                  <line x1="38" y1="56" x2="78" y2="56" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
                </svg>
              </div>
            </div>
          </Card>
        </section>

        {/* 4. Quick Actions (4-Column Crisp Tiles like Mockup) */}
        <section className="space-y-2.5 animate-fs-stagger-2">
          <h3 className="text-sm font-bold text-slate-900 px-0.5">Quick Actions</h3>
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            {QUICK_ACTIONS.map((qa) => (
              <Link key={qa.href} href={qa.href} className="group">
                <Card
                  hover
                  className="py-3 px-1.5 sm:p-4 flex flex-col items-center justify-center text-center gap-2 h-full"
                >
                  <div className="text-slate-700 dark:text-slate-200 group-hover:text-[#0B5ED7] transition-colors">
                    {qa.icon}
                  </div>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-700 truncate w-full">
                    {qa.label}
                  </span>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        {/* 5. Upcoming Classes (Matches Mockup Date Box + Course + Time/Room + Chevron) */}
        <section className="space-y-2.5 animate-fs-stagger-3">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-sm font-bold text-slate-900">Upcoming Classes</h3>
            <Link
              href="/routine"
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0B5ED7] hover:underline"
            >
              View All <ChevronRight size={14} />
            </Link>
          </div>

          {fetching ? (
            <div className="space-y-2.5"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
          ) : upcomingList.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Calendar size={18} />}
                title="No classes scheduled"
                description="Class schedules added for your Year & Semester will appear here."
              />
            </Card>
          ) : (
            <div className="space-y-2.5">
              {upcomingList.slice(0, 3).map((cls) => (
                <Link key={cls.id} href="/routine" className="block group">
                  <Card hover className="p-3 sm:p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-center shrink-0">
                        <span className="block text-[10px] font-semibold uppercase text-slate-500">
                          {cls.day === todayName ? todayMonthShort : cls.day.slice(0, 3)}
                        </span>
                        <span className="block text-sm font-extrabold text-slate-900 leading-tight tabular-nums">
                          {cls.day === todayName ? todayDayNum : cls.day.slice(0, 2).toUpperCase()}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-0.5 border-l border-slate-200/80 pl-3">
                        <p className="text-sm font-bold text-slate-900 group-hover:text-[#0B5ED7] truncate">
                          {cls.courseName}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} /> {cls.startTime} – {cls.endTime}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} /> Room {cls.room}
                          </span>
                        </div>
                      </div>
                    </div>

                    <ChevronRight size={16} className="text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* 6. Recent Materials (Matches Mockup File List + Action Icon) */}
        <section className="space-y-2.5 animate-fs-stagger-3">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-sm font-bold text-slate-900">Recent Materials</h3>
            <Link
              href="/materials"
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0B5ED7] hover:underline"
            >
              View All <ChevronRight size={14} />
            </Link>
          </div>

          <Card className="divide-y divide-slate-100 overflow-hidden">
            {fetching ? (
              <div className="p-3 space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
            ) : filteredMaterials.length === 0 ? (
              <EmptyState
                icon={<FileText size={18} />}
                title="No study materials yet"
                description="Uploaded lecture slides, notes, and PDFs will appear here."
              />
            ) : (
              filteredMaterials.slice(0, 3).map((mat) => (
                <div
                  key={mat.id}
                  className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 rounded-xl bg-slate-100 text-[#0B5ED7] flex items-center justify-center shrink-0">
                      <FileText size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {mat.title}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {mat.courseId} • {(mat.category || 'material').replace('_', ' ')}
                      </p>
                    </div>
                  </div>
                  <a
                    href={mat.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 w-9 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-600 hover:text-[#0B5ED7] shrink-0"
                    aria-label={`Open ${mat.title}`}
                  >
                    <ExternalLink size={15} />
                  </a>
                </div>
              ))
            )}
          </Card>
        </section>

        {/* 7. FinSpace AI Featured Card (Matches Mockup Bottom AI Banner) */}
        <section className="animate-fs-stagger-4">
          <Card className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 rounded-2xl bg-[#0A2259] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles size={20} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900">FinSpace AI</h3>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                    AI Assistant
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 line-clamp-2">
                  Ask questions, summarize materials, or get study help anytime.
                </p>
              </div>
            </div>

            <Link
              href="/ai-assistant"
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold shrink-0 transition-all active:scale-95"
            >
              <span>Ask Now</span>
              <ChevronRight size={14} />
            </Link>
          </Card>
        </section>

        {/* 8. Existing Animated Analytics & Secondary Tools (Preserved Intact) */}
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

          <Card className="p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A2259]">Progress &amp; Tour Fund Trend</h3>
              <Link href="/tour-fund" className="text-xs font-semibold text-[#0B5ED7] hover:underline">
                Tour Ledger →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <RingGauge
                percent={tourMonthPct}
                label="Monthly Tour Fund"
                sublabel={`৳${monthPaid.toLocaleString()} / ৳${monthExpected.toLocaleString()}`}
                color="#6D4AFF"
              />
              <RingGauge
                percent={hasAttendance ? attendancePct : 0}
                label="Attendance"
                sublabel={hasAttendance ? 'Verified rate' : 'No logs yet'}
                color="#10B981"
              />
            </div>
            <TrendAreaChart points={trendPoints} />
          </Card>
        </section>

        <section className="animate-fs-stagger-4">
          <CollapsibleSection
            title="More Academic & Personal Tools"
            subtitle="Routine, Notices, Assignments, Exams, CGPA Calculator, Attendance, Workspace & Help"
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
