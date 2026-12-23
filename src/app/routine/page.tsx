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
import {
  Calendar,
  CalendarDays,
  Clock,
  LayoutGrid,
  List,
  MapPin,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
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

const SEVEN_DAYS = [
  { full: 'Saturday', short: 'Sat' },
  { full: 'Sunday', short: 'Sun' },
  { full: 'Monday', short: 'Mon' },
  { full: 'Tuesday', short: 'Tue' },
  { full: 'Wednesday', short: 'Wed' },
  { full: 'Thursday', short: 'Thu' },
  { full: 'Friday', short: 'Fri' },
];

function formatTime12h(t: string): string {
  const [hStr, mStr] = t.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h) || !mStr) return t;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export default function RoutinePage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const [viewSem, setViewSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [fetching, setFetching] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'timeline' | 'calendar' | 'all'>('timeline');
  const [selectedDay, setSelectedDay] = useState<string>(todayName);

  const [day, setDay] = useState('Sunday');
  const [semesterId, setSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [courseName, setCourseName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [room, setRoom] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [slotStatus, setSlotStatus] = useState<'active' | 'cancelled' | 'pending'>('active');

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
        text: `Imported ${courseCount} course(s) and ${slotCount} routine slot(s) for ${getSemesterLabel(targetSem)}!`,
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

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const dayCounts = SEVEN_DAYS.map((d) => ({
    ...d,
    count: slots.filter((s) => s.day === d.full).length,
    isToday: d.full === todayName,
  }));
  const maxDayCount = Math.max(1, ...dayCounts.map((d) => d.count));
  const activeDaySlots = slots.filter((s) => s.day === selectedDay);

  const getSlotLiveTag = (s: RoutineSlot) => {
    if (s.day !== todayName || s.status === 'cancelled') return null;
    const start = toMinutes(s.startTime);
    const end = toMinutes(s.endTime);
    if (nowMinutes >= start && nowMinutes <= end) return 'LIVE NOW';
    if (nowMinutes < start) return 'UPCOMING';
    return 'DONE';
  };

  return (
    <AppShell title="Class Routine">
      <div className="space-y-5">
        {/* Stylish Hero Header */}
        <div className="bg-[#0A2259] text-white rounded-2xl p-5 shadow-md space-y-3 animate-fs-stagger-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-white/80">
                <CalendarDays size={13} /> 7-DAY ACADEMIC TIMETABLE
              </span>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5">
                {getSemesterLabel(viewSem)}
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                {slots.length} weekly classes • Today is {todayName}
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
        </div>

        {/* 7-Day Animated Weekly Chart & Interactive Day Selector */}
        <Card className="p-4 sm:p-5 space-y-4 animate-fs-stagger-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp size={16} className="text-[#0D7366]" />
              <h3 className="text-sm font-bold text-[#0A2259]">7-Day Weekly Class Load</h3>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {[
                { id: 'timeline' as const, label: 'Day View', icon: <List size={13} /> },
                { id: 'calendar' as const, label: 'Calendar', icon: <CalendarDays size={13} /> },
                { id: 'all' as const, label: 'All Days', icon: <LayoutGrid size={13} /> },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLayoutMode(m.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                    layoutMode === m.id
                      ? 'bg-[#0D7366] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 7-Day Animated Chart Bars (Tap any bar to switch day!) */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 items-end h-28 pt-2">
            {dayCounts.map((d, idx) => {
              const hPct = d.count > 0 ? Math.max(20, Math.round((d.count / maxDayCount) * 100)) : 8;
              const isSelected = selectedDay === d.full && layoutMode === 'timeline';
              return (
                <button
                  key={d.full}
                  type="button"
                  onClick={() => {
                    setSelectedDay(d.full);
                    setLayoutMode('timeline');
                  }}
                  className="flex flex-col items-center gap-1.5 h-full justify-end group focus:outline-none"
                >
                  <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                    {d.count}
                  </span>
                  <div className="w-full max-w-[30px] flex-1 flex items-end bg-slate-100 rounded-t-lg overflow-hidden p-0.5">
                    <div
                      style={{ height: `${hPct}%`, animationDelay: `${idx * 55}ms` }}
                      className={`w-full rounded-t-md animate-fs-bar transition-all ${
                        isSelected
                          ? 'bg-[#0D7366]'
                          : d.isToday
                          ? 'bg-emerald-500'
                          : d.count > 0
                          ? 'bg-[#0D7366]/55 group-hover:bg-[#0D7366]'
                          : 'bg-slate-200 dark:bg-white/10'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md transition-colors ${
                      isSelected
                        ? 'bg-[#0D7366] text-white'
                        : d.isToday
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'text-slate-600'
                    }`}
                  >
                    {d.short}
                  </span>
                </button>
              );
            })}
          </div>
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
                  placeholder='Paste JSON here ({"semesterId":"Y2-S2","courses":[...],"routines":[...]})'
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
                  {SEVEN_DAYS.map((d) => <option key={d.full} value={d.full}>{d.full}</option>)}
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

        {/* VIEW 1: INTERACTIVE DAY TIMELINE */}
        {fetching ? (
          <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
        ) : layoutMode === 'timeline' ? (
          <Card className="p-4 sm:p-5 space-y-4 animate-fs-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#0A2259]">
                  {selectedDay} {selectedDay === todayName ? '(Today)' : ''}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeDaySlots.length > 0 ? `${activeDaySlots.length} class(es) scheduled` : 'No classes scheduled'}
                </p>
              </div>
              {selectedDay !== todayName && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(todayName)}
                  className="px-3 py-1.5 rounded-lg bg-[#E6F4F1] text-[#0D7366] text-xs font-bold"
                >
                  Jump to Today
                </button>
              )}
            </div>

            {activeDaySlots.length === 0 ? (
              <EmptyState
                icon={<Calendar size={20} />}
                title={`No classes on ${selectedDay}`}
                description="Enjoy your break or revise notes from the Materials Library."
              />
            ) : (
              <div className="relative pl-5 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-white/15">
                {activeDaySlots.map((s) => {
                  const liveTag = getSlotLiveTag(s);
                  return (
                    <div
                      key={s.id}
                      className={`relative p-3.5 rounded-xl border transition-all ${
                        liveTag === 'LIVE NOW'
                          ? 'bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366]'
                          : 'bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <span
                        className={`absolute -left-[18px] top-4 h-3 w-3 rounded-full border-2 border-white ${
                          liveTag === 'LIVE NOW'
                            ? 'bg-emerald-500 animate-ping'
                            : liveTag === 'UPCOMING'
                            ? 'bg-[#0D7366]'
                            : 'bg-slate-400'
                        }`}
                      />
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold text-[#0D7366] tabular-nums inline-flex items-center gap-1">
                              <Clock size={12} /> {formatTime12h(s.startTime)} – {formatTime12h(s.endTime)}
                            </span>
                            {liveTag && (
                              <Badge variant={liveTag === 'LIVE NOW' ? 'paid' : liveTag === 'UPCOMING' ? 'active' : 'inactive'}>
                                {liveTag}
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm sm:text-base font-bold text-slate-900">{s.courseName}</p>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                            <span>{s.teacherName}</span>
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <MapPin size={12} className="text-[#0D7366]" /> Room {s.room}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <button type="button" disabled={!canEdit} onClick={() => canEdit && toggleStatus(s)}>
                            <Badge variant={s.status as BadgeVariant}>
                              {s.status === 'pending' ? 'RESCHEDULED' : s.status.toUpperCase()}
                            </Badge>
                          </button>
                          {canEdit && (
                            <button type="button" onClick={() => deleteSlot(s.id)} className="p-1 text-slate-400 hover:text-red-500">
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        ) : layoutMode === 'calendar' ? (
          /* VIEW 2: 7-DAY WEEKLY CALENDAR GRID */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 animate-fs-in">
            {SEVEN_DAYS.map((d) => {
              const daySlots = slots.filter((s) => s.day === d.full);
              const isToday = d.full === todayName;
              return (
                <Card
                  key={d.full}
                  className={`overflow-hidden flex flex-col ${isToday ? 'border-2 border-[#0D7366]' : ''}`}
                >
                  <div className={`px-3 py-2 text-xs font-bold flex items-center justify-between ${isToday ? 'bg-[#0D7366] text-white' : 'bg-slate-100 text-slate-800'}`}>
                    <span>{d.short}</span>
                    {isToday && <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-white/20">Today</span>}
                  </div>
                  <div className="p-2 space-y-2 flex-1">
                    {daySlots.length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-4">Off Day</p>
                    ) : (
                      daySlots.map((s) => (
                        <div key={s.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                          <p className="text-[10px] font-bold text-[#0D7366] tabular-nums">
                            {formatTime12h(s.startTime)}
                          </p>
                          <p className="text-[11px] font-bold text-slate-900 leading-snug line-clamp-2">
                            {s.courseName}
                          </p>
                          <p className="text-[10px] text-slate-500">Rm {s.room}</p>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          /* VIEW 3: ALL DAYS GROUPED CARDS */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-fs-in">
            {SEVEN_DAYS.map((d) => {
              const daySlots = slots.filter((s) => s.day === d.full);
              if (daySlots.length === 0) return null;
              return (
                <Card key={d.full} className="overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#0A2259] text-white text-xs font-bold flex items-center justify-between">
                    <span>{d.full} {d.full === todayName ? '• Today' : ''}</span>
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
                          <button type="button" disabled={!canEdit} onClick={() => canEdit && toggleStatus(s)}>
                            <Badge variant={s.status as BadgeVariant}>
                              {s.status === 'pending' ? 'RESCHEDULED' : s.status.toUpperCase()}
                            </Badge>
                          </button>
                          {canEdit && (
                            <button type="button" onClick={() => deleteSlot(s.id)} className="p-1 text-slate-400 hover:text-red-500">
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
