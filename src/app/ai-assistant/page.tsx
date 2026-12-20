'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { Award, CalendarClock, MapPin } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS } from '@/lib/academic-options';

interface ExamItem {
  id: string;
  examType: string;
  courseCode: string;
  courseTitle: string;
  date: string;
  time: string;
  seatPlan: string;
  syllabus: string;
}

export default function ExamsPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const [examType, setExamType] = useState('Midterm');
  const [semesterId, setSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [courseCode, setCourseCode] = useState('FIN-101');
  const [courseTitle, setCourseTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00 AM');
  const [seatPlan, setSeatPlan] = useState('');
  const [syllabus, setSyllabus] = useState('');

  const isAdmin = profile?.role === 'super_admin';

  const load = useCallback(async () => {
    if (!profile?.currentSemesterId) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'exams'), where('semesterId', '==', profile.currentSemesterId))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExamItem, 'id'>),
      }));
      list.sort((a, b) => a.date.localeCompare(b.date));
      setExams(list);
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') {
      if (profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN') {
        setSemesterId(profile.currentSemesterId);
      }
      load();
    }
  }, [loading, firebaseUser, profile, router, load]);

  const addExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    await addDoc(collection(db, 'exams'), {
      examType,
      semesterId,
      courseCode: courseCode.trim().toUpperCase(),
      courseTitle: courseTitle.trim(),
      date,
      time,
      seatPlan: seatPlan.trim(),
      syllabus: syllabus.trim(),
      createdAt: serverTimestamp(),
    });
    setCourseTitle('');
    setSyllabus('');
    await load();
  };

  const getCountdown = (examDate: string) => {
    const diff = Math.ceil((new Date(examDate).getTime() - Date.now()) / 86400_000);
    if (diff < 0) return 'Completed';
    if (diff === 0) return 'Today';
    return `${diff}d left`;
  };

  return (
    <AppShell title="Examinations">
      <div className="space-y-5">
        {isAdmin && (
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0A2259]">Publish Examination Schedule</h2>
            <form onSubmit={addExam} className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <select
                  value={semesterId}
                  onChange={(e) => setSemesterId(e.target.value)}
                  className="col-span-2 sm:col-span-4 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                >
                  {YEAR_SEMESTER_OPTIONS.map((y) => (
                    <option key={y.id} value={y.id}>{y.label}</option>
                  ))}
                </select>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option>Midterm</option>
                  <option>Final</option>
                  <option>Class Test</option>
                  <option>Quiz</option>
                  <option>Practical</option>
                </select>
                <input
                  required
                  placeholder="Course Code"
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <input
                  required
                  placeholder="Course Title"
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Time (e.g. 10:00 AM)"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <input
                  required
                  placeholder="Seat Plan / Hall"
                  value={seatPlan}
                  onChange={(e) => setSeatPlan(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <input
                placeholder="Syllabus topics..."
                value={syllabus}
                onChange={(e) => setSyllabus(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
              <button className="px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
                Save Exam Entry
              </button>
            </form>
          </Card>
        )}

        {fetching ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : exams.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Award size={20} />}
              title="No exams scheduled"
              description="Schedules for your Year & Semester will appear here."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {exams.map((ex) => (
              <Card key={ex.id} hover className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="waived">{ex.examType.toUpperCase()}</Badge>
                    <span className="text-xs font-bold text-[#0A2259]">{ex.courseCode}</span>
                  </div>
                  <Badge variant={getCountdown(ex.date) === 'Completed' ? 'completed' : 'pending'}>
                    {getCountdown(ex.date)}
                  </Badge>
                </div>
                <h3 className="text-sm font-bold text-slate-900">{ex.courseTitle}</h3>
                <div className="text-xs text-slate-600 space-y-1">
                  <p className="inline-flex items-center gap-1.5 mr-3">
                    <CalendarClock size={13} className="text-[#0B5ED7]" /> {ex.date} • {ex.time}
                  </p>
                  <p className="inline-flex items-center gap-1.5">
                    <MapPin size={13} className="text-[#0A2259]" /> Seat: {ex.seatPlan}
                  </p>
                </div>
                {ex.syllabus && (
                  <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    <strong>Syllabus:</strong> {ex.syllabus}
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
