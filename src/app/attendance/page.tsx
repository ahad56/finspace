'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { ClipboardCheck, CheckCircle2, Calendar } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton, StatCard } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface AttendanceRecord {
  id: string;
  userId: string;
  studentId: string;
  courseCode: string;
  date: string;
  status: 'present' | 'absent';
}

export default function AttendancePage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [fetching, setFetching] = useState(true);

  const [targetUid, setTargetUid] = useState('');
  const [studentId, setStudentId] = useState('');
  const [courseCode, setCourseCode] = useState('FIN-101');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<'present' | 'absent'>('present');
  const [msg, setMsg] = useState('');

  const isAdmin = profile?.role === 'super_admin';

  const load = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setFetching(true);
    try {
      const q = isAdmin
        ? query(collection(db, 'attendance'))
        : query(collection(db, 'attendance'), where('userId', '==', firebaseUser.uid));
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AttendanceRecord, 'id'>),
      }));
      list.sort((a, b) => b.date.localeCompare(a.date));
      setRecords(list);
    } finally {
      setFetching(false);
    }
  }, [firebaseUser, profile, isAdmin]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') load();
  }, [loading, firebaseUser, profile, router, load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await addDoc(collection(db, 'attendance'), {
        userId: targetUid.trim(),
        studentId: studentId.trim().toUpperCase(),
        courseCode: courseCode.trim().toUpperCase(),
        date,
        status: attStatus,
        createdAt: serverTimestamp(),
      });
      setMsg('Attendance recorded successfully.');
      await load();
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : 'Failed to save');
    }
  };

  const total = records.length;
  const present = records.filter((r) => r.status === 'present').length;
  const pct = total > 0 ? Math.round((present / total) * 100) : 0;

  return (
    <AppShell title="Attendance">
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <StatCard label="Total Classes" value={`${total}`} icon={<Calendar size={18} />} accent="navy" />
          <StatCard label="Attended" value={`${present}`} icon={<CheckCircle2 size={18} />} accent="success" />
          <StatCard label="Attendance Rate" value={`${pct}%`} icon={<ClipboardCheck size={18} />} accent="blue" />
        </div>

        {isAdmin && (
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0A2259]">Record Attendance (Admin Only)</h2>
            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input required placeholder="Student Firebase UID" value={targetUid} onChange={(e) => setTargetUid(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Student ID" value={studentId} onChange={(e) => setStudentId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Course Code" value={courseCode} onChange={(e) => setCourseCode(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <select value={attStatus} onChange={(e) => setAttStatus(e.target.value as 'present' | 'absent')} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              {msg && <p className="text-xs font-medium text-emerald-700">{msg}</p>}
              <button className="px-4 py-2 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold">
                Save Attendance
              </button>
            </form>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0A2259]">Attendance History</h3>
            <span className="text-[11px] text-slate-400">Read-only student record</span>
          </div>
          {fetching ? (
            <div className="p-4 space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
          ) : records.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck size={18} />}
              title="No attendance logs yet"
              description="Course attendance marked by authorized staff will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {records.map((r) => (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between text-xs hover:bg-slate-50/70">
                  <div>
                    <p className="font-bold text-slate-900">{r.courseCode} • <span className="font-medium text-slate-500">{r.date}</span></p>
                    {isAdmin && <p className="text-[11px] text-slate-500">Student ID: {r.studentId}</p>}
                  </div>
                  <Badge variant={r.status === 'present' ? 'active' : 'rejected'}>
                    {r.status.toUpperCase()}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
