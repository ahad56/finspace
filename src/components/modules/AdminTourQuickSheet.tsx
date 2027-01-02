'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  RefreshCw,
  Search,
  Square,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { YEAR_SEMESTER_OPTIONS, getSemesterLabel } from '@/lib/academic-options';

const MONTHS = [
  { num: '01', label: 'January' },
  { num: '02', label: 'February' },
  { num: '03', label: 'March' },
  { num: '04', label: 'April' },
  { num: '05', label: 'May' },
  { num: '06', label: 'June' },
  { num: '07', label: 'July' },
  { num: '08', label: 'August' },
  { num: '09', label: 'September' },
  { num: '10', label: 'October' },
  { num: '11', label: 'November' },
  { num: '12', label: 'December' },
];

const YEARS = ['2024', '2025', '2026', '2027', '2028'];

interface SheetStudent {
  uid: string;
  studentId: string;
  fullName: string;
  currentSemesterId: string;
  photoURL?: string;
}

interface DueRecord {
  expectedAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: 'paid' | 'partial' | 'due' | 'waived';
  lastPaymentDate?: string;
}

export function AdminTourQuickSheet({ onUpdated }: { onUpdated?: () => void }) {
  const { firebaseUser } = useAuth();
  const now = new Date();

  const [selectedYear, setSelectedYear] = useState(String(now.getFullYear()));
  const [selectedMonthNum, setSelectedMonthNum] = useState(
    String(now.getMonth() + 1).padStart(2, '0')
  );
  const [semesterId, setSemesterId] = useState('ALL');
  const [defaultAmount, setDefaultAmount] = useState('350');
  const [search, setSearch] = useState('');

  const [students, setStudents] = useState<SheetStudent[]>([]);
  const [duesByUid, setDuesByUid] = useState<Record<string, DueRecord>>({});
  const [overallTotal, setOverallTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [togglingUid, setTogglingUid] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const monthKey = `${selectedYear}-${selectedMonthNum}`;

  const loadSheet = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch(
        `/api/tour-fund/quick-sheet?month=${monthKey}&semesterId=${semesterId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.ok) {
        const data = await res.json();
        setStudents(data.students ?? []);
        setDuesByUid(data.duesByUid ?? {});
        setOverallTotal(Number(data.overallTotalCollected ?? 0));
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, monthKey, semesterId]);

  useEffect(() => {
    loadSheet();
  }, [loadSheet]);

  const parsedDefault = Math.max(1, Number(defaultAmount) || 350);

  const toggleStudent = async (st: SheetStudent, currentlyPaid: boolean) => {
    if (!firebaseUser || togglingUid) return;
    setTogglingUid(st.uid);
    setFeedback(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/tour-fund/quick-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'toggle_paid',
          targetUid: st.uid,
          month: monthKey,
          amount: parsedDefault,
          paid: !currentlyPaid,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');

      await loadSheet();
      if (onUpdated) onUpdated();
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setTogglingUid(null);
    }
  };

  const syncAllUntickedAsDue = async () => {
    if (!firebaseUser || syncing) return;
    setSyncing(true);
    setFeedback(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/tour-fund/quick-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'sync_dues',
          month: monthKey,
          expectedAmount: parsedDefault,
          semesterId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setFeedback(`Updated DUE status for ${data.updatedCount} student(s) in ${monthKey}.`);
      await loadSheet();
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const filteredStudents = useMemo(
    () =>
      students.filter(
        (s) =>
          s.fullName.toLowerCase().includes(search.toLowerCase()) ||
          s.studentId.toLowerCase().includes(search.toLowerCase())
      ),
    [students, search]
  );

  // Live Month Stats
  const stats = useMemo(() => {
    let monthCollected = 0;
    let monthDueTotal = 0;
    let paidCount = 0;
    let dueCount = 0;

    students.forEach((st) => {
      const d = duesByUid[st.uid];
      const isPaid = d?.status === 'paid' || d?.status === 'waived';
      const paidAmt = d?.paidAmount ?? 0;
      monthCollected += paidAmt;

      if (isPaid) {
        paidCount++;
      } else {
        dueCount++;
        const exp = d?.expectedAmount && d.expectedAmount > 0 ? d.expectedAmount : parsedDefault;
        monthDueTotal += Math.max(0, exp - paidAmt);
      }
    });

    return { monthCollected, monthDueTotal, paidCount, dueCount };
  }, [students, duesByUid, parsedDefault]);

  const activeMonthLabel = `${MONTHS.find((m) => m.num === selectedMonthNum)?.label} ${selectedYear}`;

  return (
    <Card className="overflow-hidden border-[#0D7366]/30">
      {/* Header */}
      <div className="bg-[#0A2259] px-4 sm:px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet size={17} />
          <div>
            <h3 className="text-sm font-extrabold">1-Click Monthly Tour Fund Sheet</h3>
            <p className="text-[11px] text-white/80">
              Click any student&apos;s box to add payment for {activeMonthLabel} • Unticked = DUE
            </p>
          </div>
        </div>
        <Badge variant="paid">{activeMonthLabel.toUpperCase()}</Badge>
      </div>

      <div className="p-4 space-y-4">
        {/* Controls: Month, Year, Semester, Default Amount */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Month</label>
            <select
              value={selectedMonthNum}
              onChange={(e) => setSelectedMonthNum(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
            >
              {MONTHS.map((m) => (
                <option key={m.num} value={m.num}>{m.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Year</label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Semester</label>
            <select
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="ALL">All Semesters</option>
              {YEAR_SEMESTER_OPTIONS.map((y) => (
                <option key={y.id} value={y.id}>{y.id}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Monthly Amount (৳)
            </label>
            <input
              type="number"
              min={1}
              value={defaultAmount}
              onChange={(e) => setDefaultAmount(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
            />
          </div>
        </div>

        {/* Live Totals Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80">
            <p className="text-[10px] font-bold uppercase text-emerald-700">Month Collected</p>
            <p className="text-lg font-extrabold text-emerald-700">
              ৳{stats.monthCollected.toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/25 border border-red-200/80">
            <p className="text-[10px] font-bold uppercase text-red-600">Month Due</p>
            <p className="text-lg font-extrabold text-red-600">
              ৳{stats.monthDueTotal.toLocaleString()}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <p className="text-[10px] font-bold uppercase text-slate-500">Paid / Due</p>
            <p className="text-lg font-extrabold text-slate-900">
              <span className="text-emerald-600">{stats.paidCount}</span> /{' '}
              <span className="text-red-500">{stats.dueCount}</span>
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#E6F4F1] dark:bg-[#0D211E] border border-[#0D7366]/25">
            <p className="text-[10px] font-bold uppercase text-[#0D7366]">Grand Total Raised</p>
            <p className="text-lg font-extrabold text-[#0D7366]">
              ৳{overallTotal.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Search & Sync Due Button */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              placeholder="Search student name or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <button
            type="button"
            disabled={syncing || students.length === 0}
            onClick={syncAllUntickedAsDue}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0D7366] text-white text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Syncing...' : 'Set Due for All Unticked'}
          </button>
        </div>

        {feedback && (
          <p className="text-xs font-semibold text-[#0D7366] bg-[#E6F4F1] px-3 py-2 rounded-xl">
            {feedback}
          </p>
        )}

        {/* Students 1-Click Checklist */}
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            <Users size={20} className="mx-auto mb-1.5 text-slate-400" />
            No active students found.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {filteredStudents.map((st) => {
              const due = duesByUid[st.uid];
              const isPaid = due?.status === 'paid' || due?.status === 'waived';
              const isPartial = due?.status === 'partial';
              const paidAmt = due?.paidAmount ?? 0;
              const expAmt = due?.expectedAmount && due.expectedAmount > 0 ? due.expectedAmount : parsedDefault;
              const remAmt = Math.max(0, expAmt - paidAmt);
              const busy = togglingUid === st.uid;

              return (
                <div
                  key={st.uid}
                  onClick={() => !busy && toggleStudent(st, isPaid)}
                  className={`p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isPaid
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/15 hover:bg-emerald-50'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      disabled={busy}
                      className={`shrink-0 transition-transform active:scale-90 ${
                        isPaid ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                      aria-label={`Toggle payment for ${st.fullName}`}
                    >
                      {busy ? (
                        <RefreshCw size={20} className="animate-spin text-[#0D7366]" />
                      ) : isPaid ? (
                        <CheckSquare size={22} />
                      ) : (
                        <Square size={22} />
                      )}
                    </button>

                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {st.fullName}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          ({st.studentId})
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {getSemesterLabel(st.currentSemesterId)}
                        {due?.lastPaymentDate ? ` • Paid: ${due.lastPaymentDate}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span
                      className={`text-xs font-extrabold ${
                        isPaid ? 'text-emerald-600' : 'text-red-500'
                      }`}
                    >
                      {isPaid ? `৳${paidAmt.toLocaleString()}` : `৳${remAmt.toLocaleString()}`}
                    </span>
                    <Badge variant={isPaid ? 'paid' : isPartial ? 'partial' : 'due'}>
                      {isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'DUE'}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
