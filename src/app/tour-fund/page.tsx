'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  PieChart,
  Receipt,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import {
  Card,
  EmptyState,
  ProgressBar,
  Skeleton,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';
import type { TourDueItem, TourTransactionItem } from '@/types/database';

interface PoolSummary {
  semesterId: string;
  totalContributions: number;
  totalExpenses: number;
  availableBalance: number;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export default function TourFundPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [dues, setDues] = useState<TourDueItem[]>([]);
  const [txs, setTxs] = useState<TourTransactionItem[]>([]);
  const [pool, setPool] = useState<PoolSummary | null>(null);
  const [fetching, setFetching] = useState(true);
  const [errMsg, setErrMsg] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [animPct, setAnimPct] = useState(0);
  const [animDeposited, setAnimDeposited] = useState(0);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      setErrMsg('');
      try {
        const semId = profile.currentSemesterId;
        const [dueRes, txRes, poolRes] = await Promise.allSettled([
          getDocs(query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'tour_transactions'), where('userId', '==', firebaseUser.uid))),
          semId && semId !== 'ADMIN' ? getDoc(doc(db, 'tour_fund_summary', semId)) : Promise.resolve(null),
        ]);

        if (dueRes.status === 'fulfilled') {
          const dueList = dueRes.value.docs.map((d) => d.data() as TourDueItem);
          dueList.sort((a, b) => b.month.localeCompare(a.month));
          setDues(dueList);
          if (dueList[0]) setSelectedMonth(dueList[0].month);
        } else {
          setErrMsg(dueRes.reason?.message || 'Unable to load Tour Fund dues.');
        }

        if (txRes.status === 'fulfilled') {
          const txList = txRes.value.docs.map((d) => d.data() as TourTransactionItem);
          txList.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
          setTxs(txList);
        }

        if (poolRes.status === 'fulfilled' && poolRes.value && poolRes.value.exists()) {
          setPool(poolRes.value.data() as PoolSummary);
        }
      } catch (err: unknown) {
        setErrMsg(err instanceof Error ? err.message : 'Unable to load Tour Fund records.');
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const currentDue = dues.find((d) => d.month === currentMonth);
  const totalDeposited = txs
    .filter((t) => t.status === 'completed' && t.type === 'contribution')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalDue = dues
    .filter((d) => d.status !== 'waived')
    .reduce((acc, d) => acc + (d.remainingAmount ?? 0), 0);
  const lastPaymentDate = txs[0]?.paymentDate ?? '—';

  const totalObligation = totalDeposited + totalDue;
  const settledPct =
    totalObligation > 0
      ? Math.round((totalDeposited / totalObligation) * 100)
      : totalDeposited > 0
      ? 100
      : 0;

  // Smooth count-up animation for Hero Deposited & Settlement %
  useEffect(() => {
    let step = 0;
    const steps = 28;
    const timer = setInterval(() => {
      step++;
      const p = Math.min(1, step / steps);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimPct(Math.round(settledPct * eased));
      setAnimDeposited(Math.round(totalDeposited * eased));
      if (step >= steps) clearInterval(timer);
    }, 18);
    return () => clearInterval(timer);
  }, [settledPct, totalDeposited]);

  // Arc Math
  const arcR = 72;
  const arcLen = Math.PI * arcR;
  const arcOffset = arcLen - (Math.min(100, animPct) / 100) * arcLen;
  const theta = Math.PI * (1 - Math.min(100, animPct) / 100);
  const dotX = 100 + arcR * Math.cos(theta);
  const dotY = 100 - arcR * Math.sin(theta);

  // Chronological monthly chart series (up to last 6 months)
  const chronoDues = [...dues].sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
  const maxBarAmt = Math.max(
    100,
    ...chronoDues.map((d) => Math.max(d.expectedAmount || 0, d.paidAmount || 0))
  );
  const activeDueDetail = dues.find((d) => d.month === selectedMonth) ?? chronoDues[chronoDues.length - 1];

  // Cumulative Savings Trend
  const rawGrowth =
    chronoDues.length > 0
      ? chronoDues.reduce<{ label: string; value: number }[]>((acc, d) => {
          const prev = acc[acc.length - 1]?.value ?? 0;
          acc.push({ label: d.month.slice(5), value: prev + (d.paidAmount || 0) });
          return acc;
        }, [])
      : [{ label: 'Now', value: totalDeposited }];

  const trendPoints =
    rawGrowth.length >= 2 ? rawGrowth : [{ label: 'Start', value: 0 }, ...rawGrowth];
  const trendMax = Math.max(100, ...trendPoints.map((p) => p.value));
  const svgW = 300;
  const svgH = 96;
  const trendCoords = trendPoints.map((p, idx) => ({
    x: 14 + (idx / (trendPoints.length - 1)) * (svgW - 28),
    y: svgH - 14 - (p.value / trendMax) * (svgH - 28),
    ...p,
  }));
  const trendLine = trendCoords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const trendArea = `${trendLine} L ${trendCoords[trendCoords.length - 1].x} ${svgH - 14} L ${trendCoords[0].x} ${svgH - 14} Z`;

  // Donut Status Breakdown
  const statusCounts = [
    { label: 'Paid', count: dues.filter((d) => d.status === 'paid').length, color: '#10B981', dot: 'bg-emerald-500' },
    { label: 'Partial', count: dues.filter((d) => d.status === 'partial').length, color: '#F59E0B', dot: 'bg-amber-500' },
    { label: 'Due', count: dues.filter((d) => d.status === 'due').length, color: '#EF4444', dot: 'bg-red-500' },
    { label: 'Waived', count: dues.filter((d) => d.status === 'waived').length, color: '#0D7366', dot: 'bg-[#0D7366]' },
  ];
  const totalMonths = Math.max(1, dues.length);
  const donutR = 32;
  const donutC = 2 * Math.PI * donutR;
  let runningOffset = 0;

  return (
    <AppShell title="Tour Fund">
      <div className="space-y-5">
        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {errMsg}
          </div>
        )}

        {/* 1. Executive Digital Tour Pass Hero Card */}
        <div className="bg-[#0A2259] text-white rounded-2xl p-5 sm:p-6 shadow-md relative overflow-hidden animate-fs-stagger-1">
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-white/15">
                  <Wallet size={16} />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/80">
                    FINSPACE TOUR FUND PASS
                  </p>
                  <p className="text-xs font-semibold text-white/95">
                    {profile?.fullName} • ID: {profile?.studentId ?? '—'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold">
                <ShieldCheck size={12} /> {totalDue === 0 && totalDeposited > 0 ? 'ALL CLEAR' : `${dues.length} MONTH(S)`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 tabular-nums">
              <div className="p-3 rounded-xl bg-white/10 border border-white/10">
                <p className="text-[10px] uppercase text-white/75 font-semibold">Total Deposited</p>
                <p className="text-xl sm:text-2xl font-extrabold mt-0.5">৳{animDeposited.toLocaleString()}</p>
              </div>
              <div className="p-3 rounded-xl bg-white/10 border border-white/10">
                <p className="text-[10px] uppercase text-white/75 font-semibold">Total Due</p>
                <p className="text-xl sm:text-2xl font-extrabold mt-0.5 text-amber-200">৳{totalDue.toLocaleString()}</p>
              </div>
              <div className="p-3 rounded-xl bg-white/10 border border-white/10">
                <p className="text-[10px] uppercase text-white/75 font-semibold">This Month Paid</p>
                <p className="text-lg sm:text-xl font-bold mt-0.5">
                  ৳{(currentDue?.paidAmount ?? 0).toLocaleString()}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-white/10 border border-white/10">
                <p className="text-[10px] uppercase text-white/75 font-semibold">Last Payment</p>
                <p className="text-sm sm:text-base font-bold mt-1">{lastPaymentDate}</p>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/85 font-medium">
                  Overall Settlement Progress ({getSemesterLabel(profile?.currentSemesterId)})
                </span>
                <span className="font-extrabold tabular-nums">{animPct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-black/25 overflow-hidden relative">
                <div
                  className="h-full rounded-full bg-white transition-all duration-700 relative overflow-hidden"
                  style={{ width: `${animPct}%` }}
                >
                  <div className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-teal-200/50 to-transparent animate-fs-sheen" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Interactive Visual Month-by-Month Payment Tracker (Paid vs Unpaid Clarity) */}
        <Card className="p-4 sm:p-5 space-y-3.5 animate-fs-stagger-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
                <Calendar size={16} className="text-[#0D7366]" /> Month-by-Month Payment Status
              </h3>
              <p className="text-[11px] text-slate-500">
                Clear breakdown of which months are paid, partial, or still due
              </p>
            </div>
            <Badge variant={currentDue ? currentDue.status : 'inactive'}>
              {currentDue ? `CURRENT: ${currentDue.status.toUpperCase()}` : 'READ-ONLY LEDGER'}
            </Badge>
          </div>

          {fetching ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
          ) : dues.length === 0 ? (
            <EmptyState
              icon={<Calendar size={18} />}
              title="No monthly records assigned yet"
              description="Monthly Tour Fund targets set by Admin will appear here as interactive cards."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {dues.map((d, idx) => {
                const isSelected = selectedMonth === d.month;
                const pct =
                  d.expectedAmount > 0
                    ? Math.min(100, Math.round((d.paidAmount / d.expectedAmount) * 100))
                    : d.paidAmount > 0
                    ? 100
                    : 0;

                return (
                  <button
                    key={d.dueId}
                    type="button"
                    onClick={() => setSelectedMonth(d.month)}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className={`text-left p-3.5 rounded-2xl border transition-all animate-fs-in ${
                      isSelected
                        ? 'bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366] shadow-sm'
                        : 'bg-slate-50/90 border-slate-200/80 hover:border-[#0D7366]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {formatMonthLabel(d.month)}
                      </span>
                      <Badge variant={d.status}>{d.status.toUpperCase()}</Badge>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] tabular-nums">
                        <span className="text-slate-500">
                          Paid: <strong className="text-emerald-600">৳{d.paidAmount.toLocaleString()}</strong> / ৳{d.expectedAmount.toLocaleString()}
                        </span>
                        <span className="font-bold text-[#0D7366]">{pct}%</span>
                      </div>

                      <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full transition-all duration-700 ${
                            d.status === 'paid'
                              ? 'bg-emerald-500'
                              : d.status === 'partial'
                              ? 'bg-amber-500'
                              : d.status === 'waived'
                              ? 'bg-[#0D7366]'
                              : 'bg-red-500'
                          }`}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={10} /> Due: {d.dueDate}
                        </span>
                        {d.remainingAmount > 0 ? (
                          <strong className="text-red-500">Remaining: ৳{d.remainingAmount.toLocaleString()}</strong>
                        ) : (
                          <strong className="text-emerald-600 inline-flex items-center gap-0.5">
                            <CheckCircle2 size={10} /> Settled
                          </strong>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* 3. Animated Charts Row 1: Settlement Arc + Monthly Expected vs Paid Bar Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fs-stagger-3">
          <Card className="lg:col-span-5 p-5 flex flex-col items-center justify-between space-y-3">
            <div className="w-full flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A2259]">
                <Sparkles size={14} className="text-[#0D7366]" /> Settlement Meter
              </span>
              <Badge variant={totalDue === 0 ? 'paid' : 'partial'}>
                {totalDue === 0 ? '100% SETTLED' : 'IN PROGRESS'}
              </Badge>
            </div>

            <div className="relative w-full max-w-[220px] pt-2">
              <svg viewBox="0 0 200 116" className="w-full overflow-visible">
                <defs>
                  <linearGradient id="tourTealArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#0D7366" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                </defs>
                <path
                  d="M 28 100 A 72 72 0 0 1 172 100"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-white/10"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <path
                  d="M 28 100 A 72 72 0 0 1 172 100"
                  fill="none"
                  stroke="url(#tourTealArcGrad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={arcLen}
                  strokeDashoffset={arcOffset}
                />
                <circle cx={dotX} cy={dotY} r="5.5" fill="#FFFFFF" stroke="#0D7366" strokeWidth="3" />
              </svg>
              <div className="absolute inset-x-0 bottom-2 text-center">
                <p className="text-3xl font-extrabold text-slate-900 tabular-nums">{animPct}%</p>
                <p className="text-[11px] text-slate-500">Deposited vs Total</p>
              </div>
            </div>

            {currentDue ? (
              <div className="w-full pt-1">
                <ProgressBar
                  value={currentDue.paidAmount}
                  max={currentDue.expectedAmount}
                  label={`Current Month (${formatMonthLabel(currentMonth)})`}
                />
              </div>
            ) : (
              <div className="w-full grid grid-cols-2 gap-2 text-center text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200/70 tabular-nums">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Deposited</span>
                  <strong className="text-emerald-600">৳{totalDeposited.toLocaleString()}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Remaining</span>
                  <strong className="text-amber-600">৳{totalDue.toLocaleString()}</strong>
                </div>
              </div>
            )}
          </Card>

          <Card className="lg:col-span-7 p-5 flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 size={16} className="text-[#0D7366]" />
                <h3 className="text-sm font-bold text-[#0A2259]">Monthly Expected vs Paid</h3>
              </div>
              <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-slate-300 dark:bg-white/25" /> Expected
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-[#0D7366]" /> Paid
                </span>
              </div>
            </div>

            {chronoDues.length === 0 ? (
              <EmptyState
                icon={<BarChart3 size={18} />}
                title="No monthly chart data yet"
                description="Once Admin sets monthly dues or records payments, animated bars will appear here."
              />
            ) : (
              <>
                <div className="grid grid-cols-6 gap-2 items-end h-36 pt-4">
                  {chronoDues.map((d, idx) => {
                    const expH = Math.max(10, Math.round(((d.expectedAmount || 0) / maxBarAmt) * 100));
                    const paidH = d.paidAmount > 0 ? Math.max(12, Math.round((d.paidAmount / maxBarAmt) * 100)) : 4;
                    const isSel = activeDueDetail?.month === d.month;

                    return (
                      <button
                        key={d.dueId}
                        type="button"
                        onClick={() => setSelectedMonth(d.month)}
                        className="flex flex-col items-center gap-1.5 h-full justify-end group focus:outline-none"
                      >
                        <div className="w-full flex items-end justify-center gap-1 flex-1">
                          <div
                            style={{ height: `${expH}%`, animationDelay: `${idx * 60}ms` }}
                            className="w-2.5 sm:w-3 rounded-t bg-slate-300 dark:bg-white/20 animate-fs-bar"
                          />
                          <div
                            style={{ height: `${paidH}%`, animationDelay: `${idx * 60 + 60}ms` }}
                            className={`w-2.5 sm:w-3 rounded-t animate-fs-bar ${
                              d.status === 'paid'
                                ? 'bg-emerald-500'
                                : d.status === 'partial'
                                ? 'bg-amber-500'
                                : 'bg-[#0D7366]'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            isSel ? 'bg-[#0D7366] text-white' : 'text-slate-500'
                          }`}
                        >
                          {d.month.slice(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeDueDetail && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-bold text-[#0A2259]">{formatMonthLabel(activeDueDetail.month)}</span>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-slate-500">Expected: <strong>৳{activeDueDetail.expectedAmount.toLocaleString()}</strong></span>
                      <span className="text-emerald-600">Paid: <strong>৳{activeDueDetail.paidAmount.toLocaleString()}</strong></span>
                      <span className="text-red-500">Due: <strong>৳{activeDueDetail.remainingAmount.toLocaleString()}</strong></span>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>

        {/* 4. Animated Charts Row 2: Cumulative Savings Curve + Status Donut & Pool */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fs-stagger-3">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-emerald-500" />
                <h3 className="text-sm font-bold text-[#0A2259]">Cumulative Savings Growth</h3>
              </div>
              <span className="text-xs font-bold text-emerald-600 tabular-nums">
                ৳{totalDeposited.toLocaleString()}
              </span>
            </div>

            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-28 overflow-visible">
              <defs>
                <linearGradient id="tourTealGrowthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0D9488" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#0D9488" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path d={trendArea} fill="url(#tourTealGrowthGrad)" />
              <path
                d={trendLine}
                fill="none"
                stroke="#0D9488"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-fs-draw"
              />
              {trendCoords.map((c, i) => (
                <circle key={i} cx={c.x} cy={c.y} r="3.5" fill="#FFFFFF" stroke="#0D9488" strokeWidth="2.2" />
              ))}
            </svg>
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 px-1">
              {trendPoints.map((p, i) => (
                <span key={i}>{p.label}</span>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PieChart size={16} className="text-[#0D7366]" />
                <h3 className="text-sm font-bold text-[#0A2259]">Status Breakdown &amp; Pool</h3>
              </div>
              <span className="text-[11px] text-slate-500">{dues.length} month(s)</span>
            </div>

            <div className="flex items-center gap-5">
              <div className="relative h-24 w-24 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 84 84" className="h-24 w-24 -rotate-90">
                  <circle cx="42" cy="42" r={donutR} fill="none" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="10" />
                  {dues.length > 0 &&
                    statusCounts.map((seg) => {
                      if (seg.count === 0) return null;
                      const segLen = (seg.count / totalMonths) * donutC;
                      const el = (
                        <circle
                          key={seg.label}
                          cx="42"
                          cy="42"
                          r={donutR}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="10"
                          strokeDasharray={`${segLen} ${donutC - segLen}`}
                          strokeDashoffset={-runningOffset}
                          className="transition-all duration-700"
                        />
                      );
                      runningOffset += segLen;
                      return el;
                    })}
                </svg>
                <span className="absolute text-xs font-bold text-[#0A2259] tabular-nums">
                  {dues.length} mo
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 flex-1 text-xs">
                {statusCounts.map((s) => (
                  <div key={s.label} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                      {s.label}
                    </span>
                    <strong className="tabular-nums text-slate-900">{s.count}</strong>
                  </div>
                ))}
              </div>
            </div>

            {pool && (
              <div className="p-3 rounded-xl bg-[#E6F4F1] dark:bg-[#0D211E] border border-[#0D7366]/25 grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-500 block">Semester Pool</span>
                  <strong className="text-slate-900">৳{pool.totalContributions.toLocaleString()}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Expenses</span>
                  <strong className="text-red-500">৳{pool.totalExpenses.toLocaleString()}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Available</span>
                  <strong className="text-emerald-600">৳{pool.availableBalance.toLocaleString()}</strong>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* 5. Digital Receipt Timeline (Transaction History) */}
        <Card className="overflow-hidden animate-fs-stagger-4">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0A2259] flex items-center gap-1.5">
              <Receipt size={15} className="text-[#0D7366]" /> Payment Receipts &amp; History
            </h3>
            <span className="text-[11px] text-slate-400">{txs.length} transaction(s)</span>
          </div>
          {fetching ? (
            <div className="p-4 space-y-2"><Skeleton className="h-12" /></div>
          ) : txs.length === 0 ? (
            <EmptyState
              icon={<Receipt size={18} />}
              title="No payments recorded"
              description="Your verified contributions will show up here as digital receipts."
            />
          ) : (
            <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3">
              {txs.map((t) => (
                <div
                  key={t.transactionId}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-[#0D7366]">
                        {formatMonthLabel(t.month)}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-slate-700">
                        Ref: {t.reference}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {t.paymentDate} • By {t.createdByName}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="text-base font-extrabold text-[#0A2259] tabular-nums">
                      ৳{t.amount.toLocaleString()}
                    </p>
                    <Badge variant={t.status === 'completed' ? 'paid' : 'cancelled'}>
                      {t.status.toUpperCase()}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
