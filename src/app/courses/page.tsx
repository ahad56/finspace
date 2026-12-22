'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Building2,
  Calendar,
  ChevronRight,
  ClipboardList,
  Clock,
  ExternalLink,
  FileSearch,
  FileText,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Search,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS, getSemesterLabel } from '@/lib/academic-options';

interface CourseItem {
  id: string;
  code: string;
  title: string;
  semesterId?: string;
  departmentId?: string;
  creditHours?: number;
  teacherName?: string;
  teacherDesignation?: string;
  teacherEmail?: string;
  teacherPhone?: string;
  teacherRoom?: string;
  syllabusSummary?: string;
}

interface MaterialItem {
  id: string;
  title: string;
  courseId: string;
  category: string;
  externalUrl: string;
  extractionStatus?: string;
}

interface RoutineItem {
  id: string;
  day: string;
  courseName: string;
  room: string;
  startTime: string;
  endTime: string;
}

interface AssignmentItem {
  id: string;
  title: string;
  courseCode: string;
  deadline: string;
  instructions: string;
}

interface ExamItem {
  id: string;
  examType: string;
  courseCode: string;
  date: string;
  time: string;
  seatPlan: string;
}

export default function CoursesPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();

  const [viewSem, setViewSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [search, setSearch] = useState('');
  const [fetching, setFetching] = useState(true);

  const [selectedCourse, setSelectedCourse] = useState<CourseItem | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'materials' | 'schedule' | 'assignments'>('overview');

  const isAdmin = profile?.role === 'super_admin';

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!profile) return;
    const initSem =
      profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN'
        ? profile.currentSemesterId
        : YEAR_SEMESTER_OPTIONS[0].id;
    setViewSem(initSem);
  }, [profile]);

  const loadAll = useCallback(async () => {
    if (!profile || profile.status !== 'active' || !viewSem) return;
    setFetching(true);
    try {
      const [cRes, mRes, rRes, aRes, eRes] = await Promise.allSettled([
        getDocs(query(collection(db, 'courses'), where('semesterId', '==', viewSem))),
        getDocs(query(collection(db, 'materials'), where('semesterId', '==', viewSem))),
        getDocs(query(collection(db, 'routines'), where('semesterId', '==', viewSem))),
        getDocs(query(collection(db, 'assignments'), where('semesterId', '==', viewSem))),
        getDocs(query(collection(db, 'exams'), where('semesterId', '==', viewSem))),
      ]);

      if (cRes.status === 'fulfilled') {
        const list = cRes.value.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CourseItem, 'id'>),
        }));
        list.sort((a, b) => (a.code || '').localeCompare(b.code || ''));
        setCourses(list);
      }
      if (mRes.status === 'fulfilled') {
        setMaterials(mRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialItem, 'id'>) })));
      }
      if (rRes.status === 'fulfilled') {
        setRoutines(rRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutineItem, 'id'>) })));
      }
      if (aRes.status === 'fulfilled') {
        setAssignments(aRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AssignmentItem, 'id'>) })));
      }
      if (eRes.status === 'fulfilled') {
        setExams(eRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamItem, 'id'>) })));
      }
    } finally {
      setFetching(false);
    }
  }, [profile, viewSem]);

  useEffect(() => {
    if (profile?.status === 'active') loadAll();
  }, [profile, loadAll]);

  const totalCredits = useMemo(
    () => courses.reduce((acc, c) => acc + Number(c.creditHours ?? 3), 0),
    [courses]
  );

  const filteredCourses = courses.filter(
    (c) =>
      c.title?.toLowerCase().includes(search.toLowerCase()) ||
      c.code?.toLowerCase().includes(search.toLowerCase()) ||
      (c.teacherName?.toLowerCase().includes(search.toLowerCase()) ?? false)
  );

  const getInitials = (name?: string) => {
    if (!name?.trim()) return 'TB';
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase();
  };

  // Helper to match related items for a course
  const getCourseStats = (c: CourseItem) => {
    const codeU = (c.code || '').toUpperCase();
    const titleL = (c.title || '').toLowerCase();

    const cMaterials = materials.filter((m) => m.courseId?.toUpperCase() === codeU);
    const cAssignments = assignments.filter((a) => a.courseCode?.toUpperCase() === codeU);
    const cExams = exams.filter((e) => e.courseCode?.toUpperCase() === codeU);
    const cRoutines = routines.filter(
      (r) =>
        r.courseName?.toLowerCase().includes(titleL) ||
        r.courseName?.toUpperCase().includes(codeU)
    );

    return { cMaterials, cAssignments, cExams, cRoutines };
  };

  // COURSE DETAIL HUB VIEW
  if (selectedCourse) {
    const { cMaterials, cAssignments, cExams, cRoutines } = getCourseStats(selectedCourse);
    const teacher = selectedCourse.teacherName?.trim() || 'Instructor TBA';

    return (
      <AppShell title="Course Details">
        <div className="space-y-5 animate-fs-in">
          <button
            type="button"
            onClick={() => {
              setSelectedCourse(null);
              setDetailTab('overview');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-[#0D7366] transition-colors"
          >
            <ArrowLeft size={14} /> Back to All Courses
          </button>

          {/* Hero Banner */}
          <div className="bg-[#0A2259] text-white rounded-2xl p-5 sm:p-6 shadow-md space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-extrabold tracking-wide">
                  {selectedCourse.code}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-semibold">
                  {selectedCourse.creditHours ?? 3} Credits
                </span>
              </div>
              <span className="text-[11px] text-white/80 font-medium">
                {getSemesterLabel(selectedCourse.semesterId || viewSem)}
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">
              {selectedCourse.title}
            </h2>

            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/ai-assistant"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-slate-900 text-xs font-bold shadow-sm hover:bg-slate-100"
              >
                <Sparkles size={13} className="text-[#0D7366]" /> Ask AI About This Course
              </Link>
              <Link
                href="/question-analyzer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 text-white text-xs font-semibold hover:bg-white/25"
              >
                <FileSearch size={13} /> Question Analyzer
              </Link>
            </div>
          </div>

          {/* Course Teacher Details Card */}
          <Card className="p-4 sm:p-5 bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366]/25">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0D7366] mb-3">
              Course Instructor Details (শিক্ষকের তথ্য)
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="h-14 w-14 rounded-2xl bg-[#0D7366] text-white text-base font-extrabold flex items-center justify-center shrink-0 shadow-sm">
                  {getInitials(teacher)}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {teacher}
                  </h3>
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {selectedCourse.teacherDesignation || 'Course Instructor'} • Dept:{' '}
                    {selectedCourse.departmentId || profile?.departmentId}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0C1715] border border-slate-200/80 flex items-center gap-2">
                  <Mail size={14} className="text-[#0D7366] shrink-0" />
                  <span className="truncate text-slate-700 dark:text-slate-200">
                    {selectedCourse.teacherEmail || 'Email not added'}
                  </span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0C1715] border border-slate-200/80 flex items-center gap-2">
                  <Phone size={14} className="text-[#0D7366] shrink-0" />
                  <span className="truncate text-slate-700 dark:text-slate-200">
                    {selectedCourse.teacherPhone || 'Phone not added'}
                  </span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0C1715] border border-slate-200/80 flex items-center gap-2">
                  <Building2 size={14} className="text-[#0D7366] shrink-0" />
                  <span className="truncate text-slate-700 dark:text-slate-200">
                    {selectedCourse.teacherRoom || 'Room TBA'}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* Detail Tabs */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'overview' as const, label: 'Syllabus & Overview' },
              { id: 'materials' as const, label: `Materials (${cMaterials.length})` },
              { id: 'schedule' as const, label: `Classes & Exams (${cRoutines.length + cExams.length})` },
              { id: 'assignments' as const, label: `Assignments (${cAssignments.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDetailTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                  detailTab === t.id
                    ? 'bg-[#0D7366] text-white border-[#0D7366]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Syllabus & Overview */}
          {detailTab === 'overview' && (
            <Card className="p-4 sm:p-5 space-y-3">
              <h4 className="text-sm font-bold text-[#0A2259]">Course Syllabus &amp; Summary</h4>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {selectedCourse.syllabusSummary?.trim() ||
                  'No detailed syllabus summary has been added yet. Admin can add the course syllabus and instructor contact info from FinSpace Admin → Courses & Academics.'}
              </p>
              <div className="grid grid-cols-3 gap-2.5 pt-2 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-lg font-extrabold text-[#0D7366] tabular-nums">{cMaterials.length}</p>
                  <p className="text-[11px] text-slate-500 font-medium">Materials</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-lg font-extrabold text-[#0D7366] tabular-nums">{cAssignments.length}</p>
                  <p className="text-[11px] text-slate-500 font-medium">Assignments</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <p className="text-lg font-extrabold text-[#0D7366] tabular-nums">{cExams.length}</p>
                  <p className="text-[11px] text-slate-500 font-medium">Exams</p>
                </div>
              </div>
            </Card>
          )}

          {/* Tab 2: Materials */}
          {detailTab === 'materials' && (
            <Card className="overflow-hidden">
              {cMaterials.length === 0 ? (
                <EmptyState icon={<FileText size={18} />} title="No materials for this course" description="Slides and notes added in Materials Library for this course will appear here." />
              ) : (
                <div className="divide-y divide-slate-100">
                  {cMaterials.map((m) => (
                    <div key={m.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-bold text-slate-900 truncate">{m.title}</p>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="waived">{m.category.replace('_', ' ')}</Badge>
                          {m.extractionStatus === 'indexed' && <Badge variant="paid">AI READY</Badge>}
                        </div>
                      </div>
                      <a href={m.externalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-[#0D7366] shrink-0">
                        Open <ExternalLink size={12} />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Tab 3: Schedule & Exams */}
          {detailTab === 'schedule' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="p-4 space-y-3">
                <h4 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
                  <Calendar size={15} className="text-[#0D7366]" /> Weekly Class Times
                </h4>
                {cRoutines.length === 0 ? (
                  <p className="text-xs text-slate-500">No routine slots matched for this course yet.</p>
                ) : (
                  <div className="space-y-2">
                    {cRoutines.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                        <div>
                          <p className="font-bold text-slate-900">{r.day}</p>
                          <p className="text-slate-500 inline-flex items-center gap-1"><MapPin size={11} /> Room {r.room}</p>
                        </div>
                        <span className="font-bold text-[#0D7366] inline-flex items-center gap-1 tabular-nums">
                          <Clock size={12} /> {r.startTime} – {r.endTime}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-3">
                <h4 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
                  <Award size={15} className="text-[#0D7366]" /> Examinations
                </h4>
                {cExams.length === 0 ? (
                  <p className="text-xs text-slate-500">No exams scheduled for this course yet.</p>
                ) : (
                  <div className="space-y-2">
                    {cExams.map((ex) => (
                      <div key={ex.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <Badge variant="waived">{ex.examType}</Badge>
                          <span className="font-bold text-[#0D7366] tabular-nums">{ex.date}</span>
                        </div>
                        <p className="text-slate-600">{ex.time} • Seat: {ex.seatPlan}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* Tab 4: Assignments */}
          {detailTab === 'assignments' && (
            <Card className="overflow-hidden">
              {cAssignments.length === 0 ? (
                <EmptyState icon={<ClipboardList size={18} />} title="No assignments" description="Assignments for this course will appear here." />
              ) : (
                <div className="divide-y divide-slate-100">
                  {cAssignments.map((a) => (
                    <div key={a.id} className="p-4 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900">{a.title}</p>
                        <Badge variant="pending">Due: {a.deadline}</Badge>
                      </div>
                      <p className="text-xs text-slate-600">{a.instructions}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </AppShell>
    );
  }

  // COURSE CATALOG LIST VIEW
  return (
    <AppShell title="Courses">
      <div className="space-y-5">
        {/* Stylish Hero Header */}
        <div className="bg-[#0A2259] text-white rounded-2xl p-5 shadow-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-white/80">
                <GraduationCap size={13} /> ACADEMIC COURSE DIRECTORY
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5">
                {getSemesterLabel(viewSem)}
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                {courses.length} Courses • {totalCredits} Total Credits • Tap any course for instructor &amp; materials
              </p>
            </div>

            {isAdmin && (
              <select
                value={viewSem}
                onChange={(e) => setViewSem(e.target.value)}
                className="px-3 py-2 text-xs font-semibold rounded-xl bg-white text-slate-900 border-0"
              >
                {YEAR_SEMESTER_OPTIONS.map((y) => (
                  <option key={y.id} value={y.id}>{y.label}</option>
                ))}
              </select>
            )}
          </div>

          <div className="relative max-w-md">
            <Search size={15} className="absolute left-3.5 top-2.5 text-slate-400" />
            <input
              placeholder="Search course name, code, or teacher..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bg-white text-slate-900 placeholder:text-slate-400 border-0 focus:outline-none"
            />
          </div>
        </div>

        {/* Courses Grid */}
        {fetching ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
            <Skeleton className="h-44" />
          </div>
        ) : filteredCourses.length === 0 ? (
          <Card>
            <EmptyState
              icon={<GraduationCap size={20} />}
              title="No courses found"
              description="Courses added in FinSpace Admin for this Year & Semester will appear here."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCourses.map((c) => {
              const { cMaterials, cAssignments, cExams } = getCourseStats(c);
              const teacher = c.teacherName?.trim() || 'Instructor TBA';
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCourse(c)}
                  className="text-left group focus:outline-none"
                >
                  <Card hover className="h-full overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="h-1.5 w-full bg-[#0D7366]" />
                      <div className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="waived">{c.code}</Badge>
                          <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                            {c.creditHours ?? 3} Credits
                          </span>
                        </div>

                        <h3 className="text-base font-extrabold text-slate-900 group-hover:text-[#0D7366] transition-colors leading-snug line-clamp-2">
                          {c.title}
                        </h3>

                        {/* Teacher Pill */}
                        <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                          <span className="h-8 w-8 rounded-full bg-[#0D7366] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {getInitials(teacher)}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{teacher}</p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {c.teacherDesignation || 'Course Instructor'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-2.5 text-slate-500 font-medium tabular-nums">
                        <span>{cMaterials.length} Files</span>
                        <span>•</span>
                        <span>{cAssignments.length} Tasks</span>
                        <span>•</span>
                        <span>{cExams.length} Exams</span>
                      </div>
                      <span className="inline-flex items-center gap-0.5 font-bold text-[#0D7366]">
                        Details <ChevronRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </Card>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
