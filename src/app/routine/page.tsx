'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Calendar, Clock, MapPin, Trash2, Upload } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS, getSemesterLabel } from '@/lib/academic-options';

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

interface BulkCourseInput {
  code: string;
  title: string;
  teacherName: string;
  departmentId?: string;
  creditHours?: number;
}

interface BulkRoutineInput {
  day: string;
  startTime: string;
  endTime: string;
  courseName: string;
  teacherName: string;
  room: string;
}

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

function formatTime12h(t: string): string {
  const [hStr, mStr] = t.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h) || !mStr) return t;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export default function RoutinePage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();

  const [viewSem, setViewSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);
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

  // Bulk JSON Importer
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkJson, setBulkJson] = useState('');
  const [bulkMsg, setBulkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const isAdmin = profile?.role === 'super_admin';
  const canEdit =
    isAdmin ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('routines.edit'));

  useEffect(() => {
    if (!profile) return;
    const initSem =
      profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN'
        ? profile.currentSemesterId
        : 'Y2-S2';
    setViewSem(initSem);
    setSemesterId(initSem);
  }, [profile]);

  const load = useCallback(async () => {
    if (!profile || profile.status !== 'active' || !viewSem) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'routines'), where('semesterId', '==', viewSem))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RoutineSlot, 'id'>),
      }));
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
      setSlots(list);
    } finally {
      setFetching(false);
    }
  }, [profile, viewSem]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') load();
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
    if (viewSem !== semesterId) setViewSem(semesterId);
    else await load();
  };

  const handleBulkImport = async () => {
    if (!bulkJson.trim()) return;
    setBulkBusy(true);
    setBulkMsg(null);
    try {
      const parsed = JSON.parse(bulkJson) as {
        semesterId: string;
        departmentId?: string;
        courses?: BulkCourseInput[];
        routines?: BulkRoutineInput[];
      };

      const targetSem = parsed.semesterId || semesterId;
      let courseCount = 0;
      let slotCount = 0;

      if (isAdmin && Array.isArray(parsed.courses)) {
        for (const c of parsed.courses) {
          const cleanId = c.code.replace(/\s+/g, '-').toUpperCase();
          await setDoc(
            doc(db, 'courses', cleanId),
            {
              id: cleanId,
              code: c.code.trim().toUpperCase(),
              title: c.title.trim(),
              name: c.title.trim(),
              departmentId: c.departmentId || parsed.departmentId || 'FIN',
              semesterId: targetSem,
              teacherName: c.teacherName.trim(),
              creditHours: c.creditHours ?? 3,
              updatedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
            },
            { merge: true }
          );
          courseCount++;
        }
      }

      if (Array.isArray(parsed.routines)) {
        for (const r of parsed.routines) {
          const key = `${targetSem}_${r.day}_${r.startTime.replace(':', '')}_${r.courseName
            .slice(0, 12)
            .replace(/[^a-zA-Z0-9]/g, '')}`;
          await setDoc(
            doc(db, 'routines', key),
            {
              semesterId: targetSem,
              day: r.day,
              courseName: r.courseName.trim(),
              teacherName: r.teacherName.trim(),
              room: String(r.room).trim(),
              startTime: r.startTime,
              endTime: r.endTime,
              status: 'active',
              updatedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
            },
            { merge: true }
          );
          slotCount++;
        }
      }

      setBulkMsg({
        ok: true,
        text: `Successfully imported ${courseCount} course(s) and ${slotCount} routine slot(s) for ${getSemesterLabel(targetSem)}!`,
      });
      setBulkJson('');
      if (viewSem !== targetSem) setViewSem(targetSem);
      else await load();
    } catch (err: unknown) {
      setBulkMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Invalid JSON format.',
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleStatus = async (s: RoutineSlot) => {
    const nextStatus =
      s.status === 'active' ? 'cancelled' : s.status === 'cancelled' ? 'pending' : 'active';
    await updateDoc(doc(db, 'routines', s.id), { status: nextStatus });
    setSlots((prev) => prev.map((x) => (x.id === s.id ? { ...x, status: nextStatus } : x)));
  };

  const deleteSlot = async (id: string) => {
    await deleteDoc(doc(db, 'routines', id));
    setSlots((prev) => prev.filter((x) => x.id !== id));
  };

  return (
    <AppShell title="Class Routine">
      <div className="space-y-5">
        {/* Top Semester Header */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-2.5 bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366]/25">
          <div>
            <h2 className="text-sm font-bold text-[#0A2259]">
              {getSemesterLabel(viewSem)}
            </h2>
            <p className="text-xs text-slate-600">Weekly Class Schedule ({slots.length} classes)</p>
          </div>
          {isAdmin && (
            <select
              value={viewSem}
              onChange={(e) => setViewSem(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-xl"
            >
              {YEAR_SEMESTER_OPTIONS.map((y) => (
                <option key={y.id} value={y.id}>{y.label}</option>
              ))}
            </select>
          )}
        </Card>

        {/* Admin / Authorized Editor Controls */}
        {canEdit && (
          <Card className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0A2259]">Manage Class Routine</h3>
              <button
                type="button"
                onClick={() => setBulkOpen(!bulkOpen)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0D7366] text-white text-xs font-semibold"
              >
                <Upload size={13} /> {bulkOpen ? 'Close Bulk Import' : 'Bulk Import (JSON)'}
              </button>
            </div>

            {bulkOpen && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 animate-fs-in">
                <p className="text-xs font-bold text-[#0D7366]">
                  Paste Bulk Routine &amp; Courses JSON (1-Click Import):
                </p>
                <textarea
                  rows={5}
                  value={bulkJson}
                  onChange={(e) => setBulkJson(e.target.value)}
                  placeholder='Paste your JSON here ({"semesterId":"Y2-S2","courses":[...],"routines":[...]})'
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-xl"
                />
                {bulkMsg && (
                  <div
                    className={`p-2.5 rounded-lg text-xs font-medium border ${
                      bulkMsg.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {bulkMsg.text}
                  </div>
                )}
                <button
                  type="button"
                  disabled={bulkBusy || !bulkJson.trim()}
                  onClick={handleBulkImport}
                  className="px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {bulkBusy ? 'Importing All Classes...' : 'Import All Courses & Classes'}
                </button>
              </div>
            )}

            <form onSubmit={addSlot} className="space-y-3 pt-1 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500">Or add a single class slot:</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl col-span-2 sm:col-span-3">
                  {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
                <select value={day} onChange={(e) => setDay(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <input required placeholder="Course Code & Name" value={courseName} onChange={(e) => setCourseName(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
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
                  <div className="px-4 py-2.5 bg-[#0A2259] text-white text-xs font-bold flex items-center justify-between">
                    <span>{d}</span>
                    <span className="text-[11px] font-normal text-white/80">{daySlots.length} class(es)</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {daySlots.map((s) => (
                      <div key={s.id} className="p-3.5 flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <p className="text-sm font-bold text-slate-900">{s.courseName}</p>
                          <p className="text-xs text-slate-600">{s.teacherName}</p>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1 tabular-nums font-medium text-[#0D7366]">
                              <Clock size={12} /> {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={12} /> Room {s.room}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!canEdit}
                            onClick={() => canEdit && toggleStatus(s)}
                            title={canEdit ? 'Tap to change class status' : undefined}
                          >
                            <Badge variant={s.status as BadgeVariant}>
                              {s.status === 'pending' ? 'RESCHEDULED' : s.status.toUpperCase()}
                            </Badge>
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => deleteSlot(s.id)}
                              className="p-1 rounded text-slate-400 hover:text-red-500"
                              aria-label="Delete slot"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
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
