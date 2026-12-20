'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { Calendar, Clock, MapPin } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS } from '@/lib/academic-options';

interface RoutineSlot {
  id: string;
  day: string;
  courseName: string;
  teacherName: string;
  room: string;
  startTime: string;
  endTime: string;
  status: 'active' | 'cancelled' | 'pending';
}

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

export default function RoutinePage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [fetching, setFetching] = useState(true);
  const [day, setDay] = useState('Sunday');
  const [semesterId, setSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [courseName, setCourseName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [room, setRoom] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [slotStatus, setSlotStatus] = useState<'active' | 'cancelled' | 'pending'>('active');

  const canEdit =
    profile?.role === 'super_admin' ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('routines.edit'));

  const load = useCallback(async () => {
    if (!profile?.currentSemesterId) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'routines'), where('semesterId', '==', profile.currentSemesterId))
      );
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoutineSlot, 'id'>) }));
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
      setSlots(list);
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') {
      if (profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN') setSemesterId(profile.currentSemesterId);
      load();
    }
  }, [loading, firebaseUser, profile, router, load]);

  const addSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    await addDoc(collection(db, 'routines'), {
      semesterId,
      day,
      courseName: courseName.trim(),
      teacherName: teacherName.trim(),
      room: room.trim(),
      startTime,
      endTime,
      status: slotStatus,
      createdAt: serverTimestamp(),
    });
    setCourseName('');
    await load();
  };

  return (
    <AppShell title="Class Routine">
      <div className="space-y-5">
        {canEdit && (
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0A2259]">Add / Update Class Routine Slot</h2>
            <form onSubmit={addSlot} className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl col-span-2 sm:col-span-3">
                  {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
                <select value={day} onChange={(e) => setDay(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input required placeholder="Course Name" value={courseName} onChange={(e) => setCourseName(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Teacher Name" value={teacherName} onChange={(e) => setTeacherName(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Room No." value={room} onChange={(e) => setRoom(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <select value={slotStatus} onChange={(e) => setSlotStatus(e.target.value as typeof slotStatus)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  <option value="active">Active Class</option>
                  <option value="pending">Rescheduled / Special</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <button className="px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">Save Routine Slot</button>
              </div>
            </form>
          </Card>
        )}

        {fetching ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
        ) : slots.length === 0 ? (
          <Card><EmptyState icon={<Calendar size={20} />} title="No routine published yet" description="Schedules for your Year & Semester will appear here." /></Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {DAYS.map((d) => {
              const daySlots = slots.filter((s) => s.day === d);
              if (daySlots.length === 0) return null;
              return (
                <Card key={d} className="overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#0A2259] text-white text-xs font-bold">{d}</div>
                  <div className="divide-y divide-slate-100">
                    {daySlots.map((s) => (
                      <div key={s.id} className="p-3.5 flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-slate-900">{s.courseName}</p>
                          <p className="text-xs text-slate-600">{s.teacherName}</p>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1 tabular-nums"><Clock size={12} /> {s.startTime} – {s.endTime}</span>
                            <span className="inline-flex items-center gap-1"><MapPin size={12} /> Room {s.room}</span>
                          </div>
                        </div>
                        <Badge variant={s.status as BadgeVariant}>{s.status.toUpperCase()}</Badge>
                      </div>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
