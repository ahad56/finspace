'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { BookOpen, GraduationCap, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';

interface CourseItem {
  id: string;
  code: string;
  title: string;
  teacherName?: string;
  semesterId?: string;
  creditHours?: number;
}

export default function CoursesPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [search, setSearch] = useState('');
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!profile?.currentSemesterId || profile.status !== 'active') return;
    (async () => {
      setFetching(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'courses'), where('semesterId', '==', profile.currentSemesterId))
        );
        setCourses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourseItem, 'id'>) })));
      } finally {
        setFetching(false);
      }
    })();
  }, [profile]);

  const filtered = courses.filter(
    (c) =>
      c.title?.toLowerCase().includes(search.toLowerCase()) ||
      c.code?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AppShell title="Courses">
      <div className="space-y-4">
        <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0A2259]">
              {getSemesterLabel(profile?.currentSemesterId)}
            </h2>
            <p className="text-xs text-slate-500">
              Department: {profile?.departmentId} • Managed by FinSpace Admin
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              placeholder="Filter by code or title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A2259]/20"
            />
          </div>
        </Card>

        {fetching ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              icon={<GraduationCap size={20} />}
              title="No courses found"
              description="Courses added in FinSpace Admin for your Year & Semester will appear here."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((c) => (
              <Card key={c.id} hover className="p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="waived">{c.code}</Badge>
                    <div className="p-1.5 rounded-lg bg-slate-100 text-[#0A2259]">
                      <BookOpen size={15} />
                    </div>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">{c.title}</h3>
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{c.teacherName || 'Instructor TBA'}</span>
                  <span className="font-semibold text-[#0A2259]">{c.creditHours ?? 3} Credits</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
