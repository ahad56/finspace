'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs } from 'firebase/firestore';
import { Pencil, Trash2, CheckCircle2, AlertCircle, X, BellRing, Send, KeyRound } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import {
  DEPARTMENT_OPTIONS,
  YEAR_SEMESTER_OPTIONS,
  getSemesterLabel,
} from '@/lib/academic-options';
import type { PermissionKey, UserProfile } from '@/types/database';

const ALL_PERMS: { key: PermissionKey; label: string }[] = [
  { key: 'materials.upload', label: 'Upload Materials' },
  { key: 'materials.edit_own', label: 'Edit Own Materials' },
  { key: 'materials.edit_all', label: 'Edit All Materials' },
  { key: 'courses.manage_assigned', label: 'Manage Assigned Courses' },
  { key: 'notices.publish', label: 'Publish Notices' },
  { key: 'routines.edit', label: 'Edit Routines' },
  { key: 'tour_fund.add_contribution', label: 'Add Tour Contributions' },
  { key: 'tour_fund.manage_dues', label: 'Manage Monthly Dues' },
  { key: 'tour_fund.record_expense', label: 'Record Tour Expenses' },
  { key: 'tour_fund.view_reports', label: 'View Tour Reports' },
];

type AcademicType = 'courses' | 'departments' | 'semesters' | 'universities';

interface AcademicRow {
  id: string;
  code?: string;
  title?: string;
  name?: string;
  departmentId?: string;
  semesterId?: string;
  teacherName?: string;
  teacherDesignation?: string;
  teacherEmail?: string;
  teacherPhone?: string;
  teacherRoom?: string;
  syllabusSummary?: string;
  creditHours?: number;
}

export default function AdminPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<'users' | 'academics' | 'tour' | 'alerts'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [summaries, setSummaries] = useState<
    { semesterId: string; totalContributions: number; totalExpenses: number; availableBalance: number }[]
  >([]);
  const [academics, setAcademics] = useState<Record<AcademicType, AcademicRow[]>>({
    courses: [],
    departments: [],
    semesters: [],
    universities: [],
  });
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState('');

  const [editUserUid, setEditUserUid] = useState<string | null>(null);
  const [editDept, setEditDept] = useState(DEPARTMENT_OPTIONS[0].id);
  const [editSem, setEditSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);

  const [selectedUid, setSelectedUid] = useState('');
  const [amount, setAmount] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [dueExpected, setDueExpected] = useState('500');
  const [dueDate, setDueDate] = useState(`${new Date().toISOString().slice(0, 7)}-10`);
  const [monthlyRows, setMonthlyRows] = useState<{ uid: string; fullName: string; studentId: string; currentSemesterId: string; paid: boolean }[]>([]);
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [monthlySavingUid, setMonthlySavingUid] = useState<string | null>(null);
  const [monthlySearch, setMonthlySearch] = useState('');
  const [expSem, setExpSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  const [acType, setAcType] = useState<AcademicType>('courses');
  const [editingAcId, setEditingAcId] = useState<string | null>(null);
  const [acId, setAcId] = useState('');
  const [acTitle, setAcTitle] = useState('');
  const [acDept, setAcDept] = useState(DEPARTMENT_OPTIONS[0].id);
  const [acSem, setAcSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [acTeacher, setAcTeacher] = useState('');
  const [acDesignation, setAcDesignation] = useState('');
  const [acTeacherEmail, setAcTeacherEmail] = useState('');
  const [acTeacherPhone, setAcTeacherPhone] = useState('');
  const [acTeacherRoom, setAcTeacherRoom] = useState('');
  const [acSyllabus, setAcSyllabus] = useState('');
  const [acCredits, setAcCredits] = useState('3');

  // Push Broadcast States
  const [alertSem, setAlertSem] = useState('ALL');
  const [classDay, setClassDay] = useState<'today' | 'tomorrow'>('tomorrow');
  const [customTitle, setCustomTitle] = useState('');
  const [customMsg, setCustomMsg] = useState('');
  const [vapidInfo, setVapidInfo] = useState<{
    configured: boolean;
    generatedPublicKey?: string;
    generatedPrivateKey?: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setFetching(true);
    try {
      const token = await firebaseUser.getIdToken();
      const [uRes, aRes, sumSnap, vRes] = await Promise.all([
        fetch('/api/admin/users', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/academics', { headers: { Authorization: `Bearer ${token}` } }),
        getDocs(collection(db, 'tour_fund_summary')),
        fetch('/api/admin/notifications/broadcast', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (uRes.ok) {
        const uData = await uRes.json();
        setUsers(uData.users ?? []);
      }
      if (aRes.ok) {
        const aData = await aRes.json();
        setAcademics({
          courses: aData.courses ?? [],
          departments: aData.departments ?? [],
          semesters: aData.semesters ?? [],
          universities: aData.universities ?? [],
        });
      }
      if (vRes.ok) {
        setVapidInfo(await vRes.json());
      }
      setSummaries(
        sumSnap.docs.map(
          (d) =>
            d.data() as {
              semesterId: string;
              totalContributions: number;
              totalExpenses: number;
              availableBalance: number;
            }
        )
      );
    } finally {
      setFetching(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!loading && (!firebaseUser || profile?.role !== 'super_admin')) {
      router.replace('/dashboard');
    } else if (profile?.role === 'super_admin') {
      loadData();
    }
  }, [loading, firebaseUser, profile, router, loadData]);

  const callApi = async (url: string, method: string, body: unknown, onSuccess?: () => void) => {
    if (!firebaseUser) return;
    setBusy(true);
    setToast(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ ok: false, text: data.error || 'Operation failed.' });
      } else {
        setToast({ ok: true, text: 'Saved & updated successfully!' });
        if (onSuccess) onSuccess();
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  };

  const sendBroadcast = async (
    mode: 'class_reminder' | 'tour_due_reminder' | 'custom'
  ) => {
    if (!firebaseUser) return;
    setBusy(true);
    setToast(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/notifications/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode,
          semesterId: alertSem,
          targetDay: classDay,
          title: customTitle,
          message: customMsg,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ ok: false, text: data.error || 'Broadcast failed.' });
      } else {
        setToast({
          ok: true,
          text: `Sent! In-App: ${data.inAppCount} | Phone Push Sent: ${data.pushSent} (Subscribed devices: ${data.subscribedDevices})`,
        });
        if (mode === 'custom') {
          setCustomTitle('');
          setCustomMsg('');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const loadMonthlyChecklist = useCallback(async () => {
    if (!firebaseUser) return;
    setMonthlyLoading(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch(`/api/tour-fund/monthly-checklist?month=${encodeURIComponent(month)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load monthly list.');
      setMonthlyRows(data.students ?? []);
    } catch (error) {
      setToast({ ok: false, text: error instanceof Error ? error.message : 'Could not load monthly list.' });
    } finally {
      setMonthlyLoading(false);
    }
  }, [firebaseUser, month]);

  useEffect(() => {
    if (tab === 'tour' && firebaseUser) loadMonthlyChecklist();
  }, [tab, firebaseUser, loadMonthlyChecklist]);

  const toggleMonthlyPayment = async (uid: string, paid: boolean) => {
    if (!firebaseUser || monthlySavingUid) return;
    const previous = monthlyRows;
    setMonthlyRows(rows => rows.map(row => row.uid === uid ? { ...row, paid } : row));
    setMonthlySavingUid(uid);
    setToast(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/tour-fund/monthly-checklist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUid: uid, month, paid }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment update failed.');
      setToast({ ok: true, text: paid ? '৳350 payment added.' : 'Payment marked as due.' });
      await Promise.all([loadMonthlyChecklist(), loadData()]);
    } catch (error) {
      setMonthlyRows(previous);
      setToast({ ok: false, text: error instanceof Error ? error.message : 'Payment update failed.' });
    } finally {
      setMonthlySavingUid(null);
    }
  };

  const resetAcademicForm = () => {
    setEditingAcId(null);
    setAcId('');
    setAcTitle('');
    setAcTeacher('');
    setAcDesignation('');
    setAcTeacherEmail('');
    setAcTeacherPhone('');
    setAcTeacherRoom('');
    setAcSyllabus('');
    setAcCredits('3');
  };

  const startEditAcademic = (row: AcademicRow) => {
    setEditingAcId(row.id);
    setAcId(row.code ?? row.id);
    setAcTitle(row.title ?? row.name ?? '');
    setAcDept(row.departmentId ?? DEPARTMENT_OPTIONS[0].id);
    setAcSem(row.semesterId ?? YEAR_SEMESTER_OPTIONS[0].id);
    setAcTeacher(row.teacherName ?? '');
    setAcDesignation(row.teacherDesignation ?? '');
    setAcTeacherEmail(row.teacherEmail ?? '');
    setAcTeacherPhone(row.teacherPhone ?? '');
    setAcTeacherRoom(row.teacherRoom ?? '');
    setAcSyllabus(row.syllabusSummary ?? '');
    setAcCredits(String(row.creditHours ?? 3));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveAcademic = (e: React.FormEvent) => {
    e.preventDefault();
    callApi(
      '/api/admin/academics',
      'POST',
      {
        type: acType,
        data: {
          id: editingAcId || acId,
          code: acId.trim().toUpperCase(),
          title: acTitle.trim(),
          name: acTitle.trim(),
          departmentId: acDept,
          semesterId: acSem,
          teacherName: acTeacher.trim(),
          teacherDesignation: acDesignation.trim(),
          teacherEmail: acTeacherEmail.trim(),
          teacherPhone: acTeacherPhone.trim(),
          teacherRoom: acTeacherRoom.trim(),
          syllabusSummary: acSyllabus.trim(),
          creditHours: Number(acCredits || 3),
        },
      },
      resetAcademicForm
    );
  };

  const filteredUsers = users.filter(
    (u) =>
      u.fullName.toLowerCase().includes(search.toLowerCase()) ||
      u.studentId.toLowerCase().includes(search.toLowerCase())
  );
  const students = users.filter((u) => u.role === 'student' && u.status === 'active');
  const currentAcList = academics[acType] ?? [];

  if (loading || profile?.role !== 'super_admin') {
    return <div className="p-6 text-sm text-slate-500">Checking FinSpace Admin permissions...</div>;
  }

  return (
    <AppShell title="FinSpace Admin">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'users', label: `Users (${users.length})` },
            { id: 'academics', label: `Courses & Academics (${academics.courses.length})` },
            { id: 'tour', label: 'Tour Fund Management' },
            { id: 'alerts', label: '🔔 Alerts & Push' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border ${
                tab === t.id
                  ? 'bg-[#0A2259] text-white border-[#0A2259]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {toast && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 border ${
              toast.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {toast.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{toast.text}</span>
          </div>
        )}

        {tab === 'users' && (
          <Card className="p-4 space-y-4">
            <input
              placeholder="Search by Name or Student ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:max-w-sm px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            />
            {fetching ? (
              <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
            ) : (
              <div className="space-y-3">
                {filteredUsers.map((u) => (
                  <div key={u.uid} className="border border-slate-200 rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        {u.photoURL ? (
                          <img src={u.photoURL} alt={u.fullName} className="h-10 w-10 rounded-full object-cover border border-slate-200 shrink-0" />
                        ) : (
                          <span className="h-10 w-10 rounded-full bg-[#0A2259] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {u.fullName.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0A2259] truncate">
                            {u.fullName} <span className="text-xs font-normal text-slate-500">({u.studentId})</span>
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {u.email} • Dept: {u.departmentId} • {getSemesterLabel(u.currentSemesterId)} • Role: {u.role}
                          </p>
                        </div>
                      </div>
                      <Badge variant={u.status as BadgeVariant}>{u.status.toUpperCase()}</Badge>
                    </div>

                    {u.role !== 'super_admin' && (
                      <div className="flex flex-wrap gap-2">
                        {u.status !== 'active' && (
                          <button disabled={busy} onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, status: 'active' })} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                            Approve / Activate
                          </button>
                        )}
                        {u.status === 'active' && (
                          <button disabled={busy} onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, status: 'suspended' })} className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold">
                            Suspend
                          </button>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, role: u.role === 'student' ? 'shareholder' : 'student', assignedSemesterIds: [u.currentSemesterId] })}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                          Switch to {u.role === 'student' ? 'Shareholder' : 'Student'}
                        </button>
                        <button
                          onClick={() => {
                            setEditUserUid(editUserUid === u.uid ? null : u.uid);
                            setEditDept(u.departmentId || DEPARTMENT_OPTIONS[0].id);
                            setEditSem(u.currentSemesterId || YEAR_SEMESTER_OPTIONS[0].id);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0D7366]"
                        >
                          Change Year/Semester
                        </button>
                      </div>
                    )}

                    {editUserUid === u.uid && (
                      <div className="p-3 bg-slate-50 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <select value={editDept} onChange={(e) => setEditDept(e.target.value)} className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg">
                          {DEPARTMENT_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                        </select>
                        <select value={editSem} onChange={(e) => setEditSem(e.target.value)} className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg">
                          {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                        </select>
                        <button disabled={busy} onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, departmentId: editDept, currentSemesterId: editSem }, () => setEditUserUid(null))} className="px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold">
                          Save Year/Sem
                        </button>
                      </div>
                    )}

                    {u.role === 'shareholder' && (
                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-[11px] font-semibold text-slate-600 mb-1.5">Shareholder Permissions:</p>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_PERMS.map((p) => {
                            const has = u.permissions?.includes(p.key);
                            return (
                              <button
                                key={p.key}
                                disabled={busy}
                                onClick={() => {
                                  const next = has ? u.permissions.filter((x) => x !== p.key) : [...(u.permissions ?? []), p.key];
                                  callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, permissions: next });
                                }}
                                className={`px-2 py-1 rounded-md text-[11px] border ${has ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                              >
                                {p.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {tab === 'academics' && (
          <div className="space-y-4">
            <Card className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0A2259]">
                  {editingAcId ? `Editing ${acType.slice(0, -1)}: ${editingAcId}` : 'Add or Edit Course'}
                </h3>
                {editingAcId && (
                  <button onClick={resetAcademicForm} className="inline-flex items-center gap-1 text-xs text-slate-500">
                    <X size={14} /> Cancel Edit
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['courses', 'departments', 'semesters', 'universities'] as AcademicType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => { setAcType(type); resetAcademicForm(); }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                      acType === type ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {type} ({academics[type]?.length ?? 0})
                  </button>
                ))}
              </div>

              <form onSubmit={handleSaveAcademic} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input required disabled={Boolean(editingAcId)} placeholder="Course Code / ID (e.g. FIN-101)" value={acId} onChange={(e) => setAcId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-60" />
                  <input required placeholder="Title / Name" value={acTitle} onChange={(e) => setAcTitle(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select value={acDept} onChange={(e) => setAcDept(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                    {DEPARTMENT_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </select>
                  <select value={acSem} onChange={(e) => setAcSem(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                    {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                  </select>
                  <input type="number" step="0.5" placeholder="Credits" value={acCredits} onChange={(e) => setAcCredits(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                </div>

                {acType === 'courses' && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                    <p className="text-[11px] font-bold uppercase text-[#0D7366]">Instructor Details &amp; Syllabus</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input placeholder="Teacher Name" value={acTeacher} onChange={(e) => setAcTeacher(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl" />
                      <input placeholder="Designation" value={acDesignation} onChange={(e) => setAcDesignation(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl" />
                      <input type="email" placeholder="Teacher Email (optional)" value={acTeacherEmail} onChange={(e) => setAcTeacherEmail(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl" />
                      <input placeholder="Teacher Phone (optional)" value={acTeacherPhone} onChange={(e) => setAcTeacherPhone(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl" />
                    </div>
                    <input placeholder="Office Room / Counseling Hours" value={acTeacherRoom} onChange={(e) => setAcTeacherRoom(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl" />
                    <textarea rows={2} placeholder="Syllabus Summary (optional)" value={acSyllabus} onChange={(e) => setAcSyllabus(e.target.value)} className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl" />
                  </div>
                )}

                <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold disabled:opacity-60">
                  {busy ? 'Saving...' : editingAcId ? 'Update Item' : `Save ${acType.slice(0, -1)}`}
                </button>
              </form>
            </Card>

            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <h4 className="text-sm font-bold text-[#0A2259] capitalize">Saved {acType} ({currentAcList.length})</h4>
              </div>
              {currentAcList.length === 0 ? (
                <EmptyState icon={<Pencil size={18} />} title={`No ${acType} yet`} description="Add items above to edit or delete them here." />
              ) : (
                <div className="divide-y divide-slate-100">
                  {currentAcList.map((item) => (
                    <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0A2259] truncate">{item.code ?? item.id} — {item.title ?? item.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{item.departmentId || '—'} • {getSemesterLabel(item.semesterId)}{item.teacherName ? ` • ${item.teacherName}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button onClick={() => startEditAcademic(item)} className="p-2 rounded-lg border border-slate-200 text-[#0D7366] hover:bg-slate-50"><Pencil size={14} /></button>
                        <button disabled={busy} onClick={() => callApi('/api/admin/academics', 'DELETE', { type: acType, id: item.id })} className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === 'tour' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {summaries.map((s, idx) => (
                <Card key={s.semesterId || idx} className="p-4">
                  <p className="text-xs font-bold text-[#0A2259] mb-1">{getSemesterLabel(s.semesterId)}</p>
                  <p className="text-xs text-slate-600">Collected: <strong>৳{s.totalContributions.toLocaleString()}</strong></p>
                  <p className="text-xs text-slate-600">Expenses: <strong>৳{s.totalExpenses.toLocaleString()}</strong></p>
                  <p className="text-sm font-bold text-emerald-700 mt-1">Available: ৳{s.availableBalance.toLocaleString()}</p>
                </Card>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#0A2259]">Add Student Contribution</h3>
                <select value={selectedUid} onChange={(e) => setSelectedUid(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  <option value="">Select Active Student...</option>
                  {students.map((s) => <option key={s.uid} value={s.uid}>{s.studentId} — {s.fullName}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Amount (BDT)" value={amount} onChange={(e) => setAmount(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input placeholder="Unique Reference" value={reference} onChange={(e) => setReference(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                </div>
                <input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <button disabled={busy} onClick={() => callApi('/api/tour-fund/contribute', 'POST', { targetUid: selectedUid, amount, month, paymentDate, reference, note })} className="w-full py-2.5 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
                  Record Contribution
                </button>
              </Card>

              <div className="space-y-4">
                <Card className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#0A2259]">Monthly Tour Fund Collection</h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">একবার টিক দিলেই ৳350 জমা হবে। টিক তুলে দিলে Due হবে।</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">৳350 / student</span>
                  </div>
                  <div className="flex gap-2">
                    <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="min-w-0 flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                    <input value={monthlySearch} onChange={(e) => setMonthlySearch(e.target.value)} placeholder="Search name / ID" className="min-w-0 flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-slate-50 p-2">
                      <p className="text-[10px] text-slate-500">Students</p>
                      <p className="text-sm font-bold text-slate-800">{monthlyRows.length}</p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2">
                      <p className="text-[10px] text-emerald-700">Paid</p>
                      <p className="text-sm font-bold text-emerald-800">{monthlyRows.filter(row => row.paid).length}</p>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2">
                      <p className="text-[10px] text-amber-700">Collected</p>
                      <p className="text-sm font-bold text-amber-800">৳{(monthlyRows.filter(row => row.paid).length * 350).toLocaleString()}</p>
                    </div>
                  </div>
                  <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-xl">
                    {monthlyLoading ? (
                      <div className="p-5 text-center text-xs text-slate-500">Loading student list...</div>
                    ) : monthlyRows.filter(row => `${row.fullName} ${row.studentId}`.toLowerCase().includes(monthlySearch.toLowerCase())).length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500">No students found.</div>
                    ) : monthlyRows.filter(row => `${row.fullName} ${row.studentId}`.toLowerCase().includes(monthlySearch.toLowerCase())).map((row, index) => (
                      <label key={row.uid} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-slate-50 cursor-pointer">
                        <span className="flex items-center gap-3 min-w-0">
                          <span className="w-6 text-right text-[11px] text-slate-400 tabular-nums">{index + 1}.</span>
                          <span className="min-w-0">
                            <span className="block text-xs font-semibold text-slate-800 truncate">{row.fullName}</span>
                            <span className="block text-[10px] text-slate-500">{row.studentId || row.currentSemesterId}</span>
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] font-bold ${row.paid ? 'text-emerald-700' : 'text-amber-700'}`}>{row.paid ? 'PAID' : 'DUE'}</span>
                          <input
                            type="checkbox"
                            checked={row.paid}
                            disabled={monthlySavingUid !== null}
                            onChange={(event) => toggleMonthlyPayment(row.uid, event.target.checked)}
                            className="h-5 w-5 accent-emerald-600"
                          />
                        </span>
                      </label>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400">Checkbox পরিবর্তন Firebase-এ সঙ্গে সঙ্গে সংরক্ষিত হয়।</p>
                </Card>

                <Card className="p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#0A2259]">Record Fund Expense</h3>
                  <select value={expSem} onChange={(e) => setExpSem(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                    {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                  </select>
                  <input type="number" placeholder="Expense Amount (BDT)" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input placeholder="Expense Description" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <button disabled={busy} onClick={() => callApi('/api/tour-fund/expenses', 'POST', { semesterId: expSem, amount: expAmount, description: expDesc })} className="w-full py-2.5 rounded-xl bg-slate-800 text-white text-xs font-semibold">
                    Record Expense
                  </button>
                </Card>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ONE-CLICK PHONE PUSH ALERTS & VAPID HELPER */}
        {tab === 'alerts' && (
          <div className="space-y-4">
            {vapidInfo && !vapidInfo.configured && (
              <Card className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                  <KeyRound size={15} /> First-Time Phone Push Setup (Add these 2 keys to Vercel → Environment Variables, then Redeploy)
                </div>
                <div className="space-y-1.5 text-[11px] font-mono bg-white dark:bg-[#0C1715] p-3 rounded-xl border border-amber-200/80 break-all">
                  <p><strong>NEXT_PUBLIC_VAPID_PUBLIC_KEY</strong> = {vapidInfo.generatedPublicKey}</p>
                  <p><strong>VAPID_PRIVATE_KEY</strong> = {vapidInfo.generatedPrivateKey}</p>
                </div>
              </Card>
            )}

            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BellRing size={17} className="text-[#0D7366]" />
                  <h3 className="text-sm font-bold text-[#0A2259]">Target Audience</h3>
                </div>
                <Badge variant={vapidInfo?.configured ? 'paid' : 'pending'}>
                  {vapidInfo?.configured ? 'PHONE PUSH READY' : 'IN-APP ONLY (ADD VAPID KEYS FOR PHONE PUSH)'}
                </Badge>
              </div>

              <select
                value={alertSem}
                onChange={(e) => setAlertSem(e.target.value)}
                className="w-full sm:max-w-sm px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="ALL">All Active Students (All Semesters)</option>
                {YEAR_SEMESTER_OPTIONS.map((y) => (
                  <option key={y.id} value={y.id}>{y.label}</option>
                ))}
              </select>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 1-Click Class Reminder */}
              <Card className="p-4 space-y-3">
                <h4 className="text-sm font-bold text-[#0A2259]">1. One-Click Class Routine Alert</h4>
                <p className="text-xs text-slate-500">
                  Automatically reads scheduled classes for each student&apos;s semester and sends an instant alert to their phones.
                </p>
                <div className="flex gap-2">
                  {(['today', 'tomorrow'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setClassDay(d)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                        classDay === d ? 'bg-[#0D7366] text-white border-[#0D7366]' : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {d}&apos;s Classes
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sendBroadcast('class_reminder')}
                  className="w-full py-2.5 rounded-xl bg-[#0A2259] text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? 'Sending...' : `📢 Send ${classDay === 'tomorrow' ? "Tomorrow's" : "Today's"} Class Alert Now`}
                </button>
              </Card>

              {/* 1-Click Tour Fund Due Reminder */}
              <Card className="p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-[#0A2259]">2. One-Click Tour Fund Due Alert</h4>
                  <p className="text-xs text-slate-500">
                    Finds every student with an unpaid/partial Tour Fund balance and pushes their exact remaining amount to their phone.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sendBroadcast('tour_due_reminder')}
                  className="w-full py-2.5 rounded-xl bg-[#0D7366] text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? 'Sending...' : '💰 Send Tour Fund Due Alert Now'}
                </button>
              </Card>
            </div>

            {/* Custom Broadcast */}
            <Card className="p-4 space-y-3">
              <h4 className="text-sm font-bold text-[#0A2259]">3. Custom Phone Push Broadcast</h4>
              <input
                placeholder="Notification Title (e.g. Urgent Class Notice)"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
              <textarea
                rows={3}
                placeholder="Write message to send to everyone's phone..."
                value={customMsg}
                onChange={(e) => setCustomMsg(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
              <button
                type="button"
                disabled={busy || !customTitle.trim() || !customMsg.trim()}
                onClick={() => sendBroadcast('custom')}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0A2259] text-white text-xs font-bold disabled:opacity-50"
              >
                <Send size={14} /> Send Custom Push to Phones
              </button>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
