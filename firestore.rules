'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs } from 'firebase/firestore';
import { Pencil, Trash2, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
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

type AcademicType = 'universities' | 'departments' | 'batches' | 'semesters' | 'courses';

interface AcademicRow {
  id: string;
  code?: string;
  title?: string;
  name?: string;
  departmentId?: string;
  batchId?: string;
  semesterId?: string;
  teacherName?: string;
  creditHours?: number;
}

export default function AdminPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<'users' | 'tour' | 'academics'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [summaries, setSummaries] = useState<{ batchId: string; totalContributions: number; totalExpenses: number; availableBalance: number }[]>([]);
  const [academics, setAcademics] = useState<Record<AcademicType, AcademicRow[]>>({
    universities: [],
    departments: [],
    batches: [],
    semesters: [],
    courses: [],
  });
  const [busy, setBusy] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [search, setSearch] = useState('');

  // User inline batch edit
  const [editUserUid, setEditUserUid] = useState<string | null>(null);
  const [editDept, setEditDept] = useState('');
  const [editBatch, setEditBatch] = useState('');
  const [editSem, setEditSem] = useState('');

  // Tour Fund forms
  const [selectedUid, setSelectedUid] = useState('');
  const [amount, setAmount] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [dueExpected, setDueExpected] = useState('500');
  const [dueDate, setDueDate] = useState(`${new Date().toISOString().slice(0, 7)}-10`);
  const [expBatch, setExpBatch] = useState('BATCH-01');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');

  // Academic form (supports both Create & Edit!)
  const [acType, setAcType] = useState<AcademicType>('courses');
  const [editingAcId, setEditingAcId] = useState<string | null>(null);
  const [acId, setAcId] = useState('');
  const [acTitle, setAcTitle] = useState('');
  const [acDept, setAcDept] = useState('FIN');
  const [acBatch, setAcBatch] = useState('BATCH-01');
  const [acSem, setAcSem] = useState('SEM-1');
  const [acTeacher, setAcTeacher] = useState('');
  const [acCredits, setAcCredits] = useState('3');

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setFetching(true);
    try {
      const token = await firebaseUser.getIdToken();
      const [uRes, aRes, sumSnap] = await Promise.all([
        fetch('/api/admin/users', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/academics', { headers: { Authorization: `Bearer ${token}` } }),
        getDocs(collection(db, 'tour_fund_summary')),
      ]);

      if (uRes.ok) {
        const uData = await uRes.json();
        setUsers(uData.users ?? []);
      }
      if (aRes.ok) {
        const aData = await aRes.json();
        setAcademics({
          universities: aData.universities ?? [],
          departments: aData.departments ?? [],
          batches: aData.batches ?? [],
          semesters: aData.semesters ?? [],
          courses: aData.courses ?? [],
        });
      }
      setSummaries(
        sumSnap.docs.map((d) => d.data() as { batchId: string; totalContributions: number; totalExpenses: number; availableBalance: number })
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

  const resetAcademicForm = () => {
    setEditingAcId(null);
    setAcId('');
    setAcTitle('');
    setAcTeacher('');
    setAcCredits('3');
  };

  const startEditAcademic = (row: AcademicRow) => {
    setEditingAcId(row.id);
    setAcId(row.code ?? row.id);
    setAcTitle(row.title ?? row.name ?? '');
    setAcDept(row.departmentId ?? 'FIN');
    setAcBatch(row.batchId ?? 'BATCH-01');
    setAcSem(row.semesterId ?? 'SEM-1');
    setAcTeacher(row.teacherName ?? '');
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
          departmentId: acDept.trim().toUpperCase(),
          batchId: acBatch.trim().toUpperCase(),
          semesterId: acSem.trim().toUpperCase(),
          teacherName: acTeacher.trim(),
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
        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'users', label: `Users (${users.length})` },
            { id: 'academics', label: `Courses & Academics (${academics.courses.length})` },
            { id: 'tour', label: 'Tour Fund Management' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                tab === t.id
                  ? 'bg-[#0A2259] text-white border-[#0A2259] shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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

        {/* TAB 1: USERS */}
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
                      <div>
                        <p className="text-sm font-bold text-[#0A2259]">
                          {u.fullName} <span className="text-xs font-normal text-slate-500">({u.studentId})</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {u.email} • Dept: {u.departmentId} • Batch: {u.batchId} • Sem: {u.currentSemesterId} • Role: {u.role}
                        </p>
                      </div>
                      <Badge variant={u.status as BadgeVariant}>{u.status.toUpperCase()}</Badge>
                    </div>

                    {u.role !== 'super_admin' && (
                      <div className="flex flex-wrap gap-2">
                        {u.status !== 'active' && (
                          <button
                            disabled={busy}
                            onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, status: 'active' })}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            Approve / Activate
                          </button>
                        )}
                        {u.status === 'active' && (
                          <button
                            disabled={busy}
                            onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, status: 'suspended' })}
                            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            Suspend
                          </button>
                        )}
                        <button
                          disabled={busy}
                          onClick={() =>
                            callApi('/api/admin/users', 'PATCH', {
                              targetUid: u.uid,
                              role: u.role === 'student' ? 'shareholder' : 'student',
                              assignedBatchIds: [u.batchId],
                            })
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                          Switch to {u.role === 'student' ? 'Shareholder' : 'Student'}
                        </button>
                        <button
                          onClick={() => {
                            setEditUserUid(editUserUid === u.uid ? null : u.uid);
                            setEditDept(u.departmentId);
                            setEditBatch(u.batchId);
                            setEditSem(u.currentSemesterId);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B5ED7]"
                        >
                          Edit Dept/Batch
                        </button>
                      </div>
                    )}

                    {editUserUid === u.uid && (
                      <div className="p-3 bg-slate-50 rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input value={editDept} onChange={(e) => setEditDept(e.target.value)} placeholder="Dept" className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" />
                        <input value={editBatch} onChange={(e) => setEditBatch(e.target.value)} placeholder="Batch" className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" />
                        <input value={editSem} onChange={(e) => setEditSem(e.target.value)} placeholder="Semester" className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" />
                        <button
                          disabled={busy}
                          onClick={() =>
                            callApi(
                              '/api/admin/users',
                              'PATCH',
                              {
                                targetUid: u.uid,
                                departmentId: editDept.trim().toUpperCase(),
                                batchId: editBatch.trim().toUpperCase(),
                                currentSemesterId: editSem.trim().toUpperCase(),
                              },
                              () => setEditUserUid(null)
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold"
                        >
                          Save Info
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
                                  const next = has
                                    ? u.permissions.filter((x) => x !== p.key)
                                    : [...(u.permissions ?? []), p.key];
                                  callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, permissions: next });
                                }}
                                className={`px-2 py-1 rounded-md text-[11px] border ${
                                  has ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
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

        {/* TAB 2: COURSES & ACADEMIC STRUCTURE (CREATE + EDIT + DELETE + LIVE LIST) */}
        {tab === 'academics' && (
          <div className="space-y-4">
            <Card className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0A2259]">
                  {editingAcId ? `Editing ${acType.slice(0, -1)}: ${editingAcId}` : 'Add or Edit Academic Item'}
                </h3>
                {editingAcId && (
                  <button onClick={resetAcademicForm} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
                    <X size={14} /> Cancel Edit
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['courses', 'batches', 'semesters', 'departments', 'universities'] as AcademicType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setAcType(type);
                      resetAcademicForm();
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                      acType === type
                        ? 'bg-[#0B5ED7] text-white border-[#0B5ED7]'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    {type} ({academics[type]?.length ?? 0})
                  </button>
                ))}
              </div>

              <form onSubmit={handleSaveAcademic} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    required
                    disabled={Boolean(editingAcId)}
                    placeholder="Code / ID (e.g. FIN-101, BATCH-01)"
                    value={acId}
                    onChange={(e) => setAcId(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-60"
                  />
                  <input
                    required
                    placeholder="Title / Name (e.g. Corporate Finance)"
                    value={acTitle}
                    onChange={(e) => setAcTitle(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <input placeholder="Department (e.g. FIN)" value={acDept} onChange={(e) => setAcDept(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input placeholder="Batch (e.g. BATCH-01)" value={acBatch} onChange={(e) => setAcBatch(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input placeholder="Semester (e.g. SEM-1)" value={acSem} onChange={(e) => setAcSem(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input type="number" step="0.5" placeholder="Credits" value={acCredits} onChange={(e) => setAcCredits(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                </div>

                {acType === 'courses' && (
                  <input
                    placeholder="Course Teacher Name"
                    value={acTeacher}
                    onChange={(e) => setAcTeacher(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {busy ? 'Saving...' : editingAcId ? 'Update Item' : `Create ${acType.slice(0, -1)}`}
                </button>
              </form>
            </Card>

            {/* Live List with Edit & Delete */}
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <h4 className="text-sm font-bold text-[#0A2259] capitalize">
                  Saved {acType} ({currentAcList.length})
                </h4>
              </div>
              {currentAcList.length === 0 ? (
                <EmptyState
                  icon={<Pencil size={18} />}
                  title={`No ${acType} created yet`}
                  description="Use the form above to add items. Saved items will appear here for editing."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {currentAcList.map((item) => (
                    <div key={item.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0A2259] truncate">
                          {item.code ?? item.id} — {item.title ?? item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          Dept: {item.departmentId || '—'} • Batch: {item.batchId || '—'} • Sem: {item.semesterId || '—'}
                          {item.teacherName ? ` • Teacher: ${item.teacherName}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => startEditAcademic(item)}
                          className="p-2 rounded-lg border border-slate-200 text-[#0B5ED7] hover:bg-blue-50"
                          aria-label="Edit"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => callApi('/api/admin/academics', 'DELETE', { type: acType, id: item.id })}
                          className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50"
                          aria-label="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* TAB 3: TOUR FUND MANAGEMENT */}
        {tab === 'tour' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {summaries.map((s) => (
                <Card key={s.batchId} className="p-4">
                  <p className="text-xs font-bold text-[#0A2259] mb-1">Batch: {s.batchId}</p>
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
                  {students.map((s) => (
                    <option key={s.uid} value={s.uid}>{s.studentId} — {s.fullName}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Amount (BDT)" value={amount} onChange={(e) => setAmount(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <input placeholder="Unique Reference (e.g. TXN-101)" value={reference} onChange={(e) => setReference(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                </div>
                <input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <button
                  disabled={busy}
                  onClick={() => callApi('/api/tour-fund/contribute', 'POST', { targetUid: selectedUid, amount, month, paymentDate, reference, note })}
                  className="w-full py-2.5 rounded-xl bg-[#0A2259] text-white text-xs font-semibold"
                >
                  Record Contribution
                </button>
              </Card>

              <div className="space-y-4">
                <Card className="p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#0A2259]">Set Monthly Expected Due</h3>
                  <select value={selectedUid} onChange={(e) => setSelectedUid(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                    <option value="">Select Student...</option>
                    {students.map((s) => (
                      <option key={s.uid} value={s.uid}>{s.studentId} — {s.fullName}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                    <input type="number" placeholder="Expected ৳" value={dueExpected} onChange={(e) => setDueExpected(e.target.value)} className="px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  </div>
                  <button
                    disabled={busy}
                    onClick={() => callApi('/api/tour-fund/dues', 'POST', { targetUid: selectedUid, month, expectedAmount: dueExpected, dueDate })}
                    className="w-full py-2.5 rounded-xl bg-[#0B5ED7] text-white text-xs font-semibold"
                  >
                    Save Monthly Due
                  </button>
                </Card>

                <Card className="p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[#0A2259]">Record Fund Expense</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="Batch (e.g. BATCH-01)" value={expBatch} onChange={(e) => setExpBatch(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                    <input type="number" placeholder="Expense ৳" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  </div>
                  <input placeholder="Expense Description" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                  <button
                    disabled={busy}
                    onClick={() => callApi('/api/tour-fund/expenses', 'POST', { batchId: expBatch, amount: expAmount, description: expDesc })}
                    className="w-full py-2.5 rounded-xl bg-slate-800 text-white text-xs font-semibold"
                  >
                    Record Expense
                  </button>
                </Card>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
