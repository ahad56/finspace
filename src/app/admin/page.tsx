'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, getDocs } from 'firebase/firestore';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import type { PermissionKey, UserProfile } from '@/types/database';

const ALL_PERMS: { key: PermissionKey; label: string }[] = [
  { key: 'materials.upload', label: 'Upload Materials' },
  { key: 'materials.edit_own', label: 'Edit Own Materials' },
  { key: 'courses.manage_assigned', label: 'Manage Assigned Courses' },
  { key: 'notices.publish', label: 'Publish Notices' },
  { key: 'routines.edit', label: 'Edit Routines' },
  { key: 'tour_fund.add_contribution', label: 'Add Tour Contributions' },
  { key: 'tour_fund.manage_dues', label: 'Manage Monthly Dues' },
  { key: 'tour_fund.record_expense', label: 'Record Tour Expenses' },
  { key: 'tour_fund.view_reports', label: 'View Tour Reports' },
];

export default function AdminPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<'users' | 'tour' | 'academics'>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [summaries, setSummaries] = useState<{ batchId: string; totalContributions: number; totalExpenses: number; availableBalance: number }[]>([]);
  const [msg, setMsg] = useState('');
  const [search, setSearch] = useState('');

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

  const [acType, setAcType] = useState<'departments' | 'batches' | 'semesters' | 'courses'>('courses');
  const [acId, setAcId] = useState('');
  const [acTitle, setAcTitle] = useState('');
  const [acExtra, setAcExtra] = useState('');

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    const token = await firebaseUser.getIdToken();
    const res = await fetch('/api/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users ?? []);
    }
    const sumSnap = await getDocs(collection(db, 'tour_fund_summary'));
    setSummaries(sumSnap.docs.map((d) => d.data() as { batchId: string; totalContributions: number; totalExpenses: number; availableBalance: number }));
  }, [firebaseUser]);

  useEffect(() => {
    if (!loading && (!firebaseUser || profile?.role !== 'super_admin')) {
      router.replace('/dashboard');
    } else if (profile?.role === 'super_admin') {
      loadData();
    }
  }, [loading, firebaseUser, profile, router, loadData]);

  const callApi = async (url: string, method: string, body: unknown) => {
    if (!firebaseUser) return;
    setMsg('');
    const token = await firebaseUser.getIdToken();
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(`Error: ${data.error}`);
    } else {
      setMsg('Saved successfully.');
      await loadData();
    }
  };

  const filteredUsers = users.filter(
    (u) =>
      u.fullName.toLowerCase().includes(search.toLowerCase()) ||
      u.studentId.toLowerCase().includes(search.toLowerCase())
  );

  const students = users.filter((u) => u.role === 'student' && u.status === 'active');

  if (loading || profile?.role !== 'super_admin') {
    return <div className="p-6 text-sm text-slate-500">Checking FinSpace Admin permissions...</div>;
  }

  return (
    <AppShell title="FinSpace Admin">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'users', label: `Users (${users.length})` },
            { id: 'tour', label: 'Tour Fund Management' },
            { id: 'academics', label: 'Academic Structure' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-lg text-xs font-medium border ${
                tab === t.id ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {msg && <div className="p-3 rounded-lg bg-slate-900 text-white text-xs">{msg}</div>}

        {tab === 'users' && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <input
              placeholder="Search by Name or Student ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:max-w-sm px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="space-y-3">
              {filteredUsers.map((u) => (
                <div key={u.uid} className="border border-slate-200 rounded-xl p-3 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0A2259]">
                        {u.fullName} <span className="text-xs font-normal text-slate-500">({u.studentId})</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {u.email} • Batch: {u.batchId} • Role: {u.role}
                      </p>
                    </div>
                    <Badge variant={u.status as BadgeVariant}>{u.status.toUpperCase()}</Badge>
                  </div>

                  {u.role !== 'super_admin' && (
                    <div className="flex flex-wrap gap-2">
                      {u.status !== 'active' && (
                        <button
                          onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, status: 'active' })}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                        >
                          Approve / Activate
                        </button>
                      )}
                      {u.status === 'active' && (
                        <button
                          onClick={() => callApi('/api/admin/users', 'PATCH', { targetUid: u.uid, status: 'suspended' })}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium"
                        >
                          Suspend
                        </button>
                      )}
                      <button
                        onClick={() =>
                          callApi('/api/admin/users', 'PATCH', {
                            targetUid: u.uid,
                            role: u.role === 'student' ? 'shareholder' : 'student',
                            assignedBatchIds: [u.batchId],
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                      >
                        Switch to {u.role === 'student' ? 'Shareholder' : 'Student'}
                      </button>
                    </div>
                  )}

                  {u.role === 'shareholder' && (
                    <div className="pt-2 border-t border-slate-100">
                      <p className="text-[11px] font-medium text-slate-600 mb-1.5">Shareholder Permissions:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {ALL_PERMS.map((p) => {
                          const has = u.permissions?.includes(p.key);
                          return (
                            <button
                              key={p.key}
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
          </div>
        )}

        {tab === 'tour' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {summaries.map((s) => (
                <div key={s.batchId} className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-[#0A2259] mb-1">Batch: {s.batchId}</p>
                  <p className="text-xs text-slate-600">Collected: <strong>৳{s.totalContributions.toLocaleString()}</strong></p>
                  <p className="text-xs text-slate-600">Expenses: <strong>৳{s.totalExpenses.toLocaleString()}</strong></p>
                  <p className="text-sm font-bold text-emerald-700 mt-1">Available: ৳{s.availableBalance.toLocaleString()}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#0A2259]">Add Student Contribution</h3>
                <select value={selectedUid} onChange={(e) => setSelectedUid(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg">
                  <option value="">Select Active Student...</option>
                  {students.map((s) => (
                    <option key={s.uid} value={s.uid}>{s.studentId} — {s.fullName}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" placeholder="Amount (BDT)" value={amount} onChange={(e) => setAmount(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                  <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                  <input placeholder="Unique Reference (e.g. TXN-101)" value={reference} onChange={(e) => setReference(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
                <input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                <button
                  onClick={() => callApi('/api/tour-fund/contribute', 'POST', { targetUid: selectedUid, amount, month, paymentDate, reference, note })}
                  className="w-full py-2 rounded-lg bg-[#0A2259] text-white text-xs font-medium"
                >
                  Record Contribution
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-[#0A2259]">Set Monthly Expected Due</h3>
                  <select value={selectedUid} onChange={(e) => setSelectedUid(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg">
                    <option value="">Select Student...</option>
                    {students.map((s) => (
                      <option key={s.uid} value={s.uid}>{s.studentId} — {s.fullName}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-2 py-2 text-xs border border-slate-300 rounded-lg" />
                    <input type="number" placeholder="Expected ৳" value={dueExpected} onChange={(e) => setDueExpected(e.target.value)} className="px-2 py-2 text-xs border border-slate-300 rounded-lg" />
                    <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="px-2 py-2 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <button
                    onClick={() => callApi('/api/tour-fund/dues', 'POST', { targetUid: selectedUid, month, expectedAmount: dueExpected, dueDate })}
                    className="w-full py-2 rounded-lg bg-[#0B5ED7] text-white text-xs font-medium"
                  >
                    Save Monthly Due
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-[#0A2259]">Record Fund Expense</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input placeholder="Batch (e.g. BATCH-01)" value={expBatch} onChange={(e) => setExpBatch(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                    <input type="number" placeholder="Expense ৳" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                  </div>
                  <input placeholder="Expense Description" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                  <button
                    onClick={() => callApi('/api/tour-fund/expenses', 'POST', { batchId: expBatch, amount: expAmount, description: expDesc })}
                    className="w-full py-2 rounded-lg bg-slate-800 text-white text-xs font-medium"
                  >
                    Record Expense
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'academics' && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 max-w-lg">
            <h3 className="text-sm font-semibold text-[#0A2259]">Add Academic Entity</h3>
            <select value={acType} onChange={(e) => setAcType(e.target.value as typeof acType)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg">
              <option value="departments">Department</option>
              <option value="batches">Batch</option>
              <option value="semesters">Semester</option>
              <option value="courses">Course</option>
            </select>
            <input placeholder="Code / ID (e.g. FIN-101 or BATCH-01)" value={acId} onChange={(e) => setAcId(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <input placeholder="Name / Title" value={acTitle} onChange={(e) => setAcTitle(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <input placeholder="Parent Batch/Dept or Teacher Name" value={acExtra} onChange={(e) => setAcExtra(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
            <button
              onClick={() =>
                callApi('/api/admin/academics', 'POST', {
                  type: acType,
                  data: { id: acId, code: acId, title: acTitle, name: acTitle, batchId: 'BATCH-01', semesterId: 'SEM-1', teacherName: acExtra },
                })
              }
              className="w-full py-2 rounded-lg bg-[#0A2259] text-white text-xs font-medium"
            >
              Save {acType}
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
