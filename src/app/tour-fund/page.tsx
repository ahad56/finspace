'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  PieChart,
  Receipt,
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
  StatCard,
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

  // Smooth count-up animation for the Settlement Arc
  useEffect(() => {
    let step = 0;
    const steps = 26;
    const timer = setInterval(() => {
      step++;
      const p = Math.min(1, step / steps);
      const eased = 1 - Math.pow(1 - p, 3);
      setAnimPct(Math.round(settledPct * eased));
      if (step >= steps) clearInterval(timer);
    }, 18);
    return () => clearInterval(timer);
  }, [settledPct]);

  // Arc Math (180-deg speedometer)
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

  // Cumulative Savings Trend Points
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
    { label: 'Waived', count: dues.filter((d) => d.status === 'waived').length, color: '#6D4AFF', dot: 'bg-[#6D4AFF]' },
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

        {/* Header */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3 animate-fs-stagger-1">
          <div className="space-y-0.5">
            <h2 className="text-sm sm:text-base font-bold text-[#0A2259]">
              Integrated Student Tour Fund Analytics
            </h2>
            <p className="text-xs text-slate-500">
              ID: <strong className="text-slate-700">{profile?.studentId ?? '—'}</strong> •{' '}
              {getSemesterLabel(profile?.currentSemesterId)} • Last Payment:{' '}
              <strong className="text-slate-700">{lastPaymentDate}</strong>
            </p>
          </div>
          {currentDue ? (
            <Badge variant={currentDue.status}>{currentDue.status.toUpperCase()}</Badge>
          ) : (
            <Badge variant="inactive">NO CURRENT DUE</Badge>
          )}
        </Card>

        {/* Top 4 KPI Cards */}
        {fetching ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 animate-fs-stagger-1">
            <StatCard
              label="Total Deposited"
              value={`৳${totalDeposited.toLocaleString()}`}
              subtext="Verified lifetime total"
              icon={<Wallet size={18} />}
              accent="navy"
            />
            <StatCard
              label="Total Due"
              value={`৳${totalDue.toLocaleString()}`}
              subtext={totalDue === 0 ? 'All clear' : 'Outstanding balance'}
              icon={<Receipt size={18} />}
              accent={totalDue > 0 ? 'danger' : 'success'}
            />
            <StatCard
              label="This Month Paid"
              value={`৳${(currentDue?.paidAmount ?? 0).toLocaleString()}`}
              subtext={`Expected: ৳${(currentDue?.expectedAmount ?? 0).toLocaleString()}`}
              icon={<CheckCircle2 size={18} />}
              accent="success"
            />
            <StatCard
              label="Month Remaining"
              value={`৳${(currentDue?.remainingAmount ?? 0).toLocaleString()}`}
              subtext={`Due Date: ${currentDue?.dueDate ?? '—'}`}
              icon={<Calendar size={18} />}
              accent="blue"
            />
          </div>
        )}

        {/* VISUALIZATION SUITE ROW 1: Arc Gauge + Monthly Expected vs Paid Bar Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fs-stagger-2">
          {/* Settlement Ratio Arc Gauge */}
          <Card className="lg:col-span-5 p-5 flex flex-col items-center justify-between space-y-3">
            <div className="w-full flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A2259]">
                <Sparkles size={14} className="text-[#6D4AFF]" /> Settlement Ratio
              </span>
              <Badge variant={totalDue === 0 ? 'paid' : 'partial'}>
                {totalDue === 0 ? '100% SETTLED' : 'IN PROGRESS'}
              </Badge>
            </div>

            <div className="relative w-full max-w-[220px] pt-2">
              <svg viewBox="0 0 200 116" className="w-full overflow-visible">
                <defs>
                  <linearGradient id="tourArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#6D4AFF" />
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
                  stroke="url(#tourArcGrad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={arcLen}
                  strokeDashoffset={arcOffset}
                />
                <circle cx={dotX} cy={dotY} r="5.5" fill="#FFFFFF" stroke="#10B981" strokeWidth="3" />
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
                  label={`Current Month (${currentMonth})`}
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

          {/* Monthly Expected vs Paid Grouped Bar Chart */}
          <Card className="lg:col-span-7 p-5 flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 size={16} className="text-[#6D4AFF]" />
                <h3 className="text-sm font-bold text-[#0A2259]">Monthly Expected vs Paid</h3>
              </div>
              <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-slate-300 dark:bg-white/25" /> Expected
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-[#6D4AFF]" /> Paid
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
                                : 'bg-[#6D4AFF]'
                            }`}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            isSel ? 'bg-[#0A2259] text-white' : 'text-slate-500'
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
                    <span className="font-bold text-[#0A2259]">{activeDueDetail.month}</span>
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

        {/* VISUALIZATION SUITE ROW 2: Cumulative Trend Area + Donut Status & Pool */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-fs-stagger-3">
          {/* Cumulative Savings Area Chart */}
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
                <linearGradient id="tourGrowthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path d={trendArea} fill="url(#tourGrowthGrad)" />
              <path
                d={trendLine}
                fill="none"
                stroke="#10B981"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-fs-draw"
              />
              {trendCoords.map((c, i) => (
                <circle key={i} cx={c.x} cy={c.y} r="3.5" fill="#FFFFFF" stroke="#10B981" strokeWidth="2.2" />
              ))}
            </svg>
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 px-1">
              {trendPoints.map((p, i) => (
                <span key={i}>{p.label}</span>
              ))}
            </div>
          </Card>

          {/* Donut Status Breakdown + Semester Pool Summary */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PieChart size={16} className="text-[#6D4AFF]" />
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
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                <div>
                  <span className="text-slate-400 block">Semester Pool</span>
                  <strong className="text-slate-900">৳{pool.totalContributions.toLocaleString()}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Expenses</span>
                  <strong className="text-red-500">৳{pool.totalExpenses.toLocaleString()}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Available</span>
                  <strong className="text-emerald-600">৳{pool.availableBalance.toLocaleString()}</strong>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Month-wise Breakdown Table */}
        <Card className="overflow-hidden animate-fs-stagger-4">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0A2259]">Month-wise Status</h3>
            <span className="text-[11px] text-slate-400">Read-only record</span>
          </div>
          {fetching ? (
            <div className="p-4 space-y-2"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
          ) : dues.length === 0 ? (
            <EmptyState
              icon={<Calendar size={18} />}
              title="No monthly dues yet"
              description="Monthly Tour Fund targets set by Admin will appear here."
            />
          ) : (
            <>
              <div className="sm:hidden divide-y divide-slate-100">
                {dues.map((d) => (
                  <div key={d.dueId} className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0A2259]">{d.month}</span>
                      <Badge variant={d.status}>{d.status.toUpperCase()}</Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 p-2 rounded-lg tabular-nums">
                      <div><span className="text-slate-400 block">Expected</span><strong>৳{d.expectedAmount.toLocaleString()}</strong></div>
                      <div><span className="text-slate-400 block">Paid</span><strong className="text-emerald-600">৳{d.paidAmount.toLocaleString()}</strong></div>
                      <div><span className="text-slate-400 block">Due</span><strong className="text-red-500">৳{d.remainingAmount.toLocaleString()}</strong></div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="px-4 py-3">Month</th>
                      <th className="px-4 py-3">Expected</th>
                      <th className="px-4 py-3">Paid</th>
                      <th className="px-4 py-3">Remaining</th>
                      <th className="px-4 py-3">Due Date</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dues.map((d) => (
                      <tr key={d.dueId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">{d.month}</td>
                        <td className="px-4 py-3">৳{d.expectedAmount.toLocaleString()}</td>
                        <td className="px-4 py-3 font-medium text-emerald-600">৳{d.paidAmount.toLocaleString()}</td>
                        <td className="px-4 py-3 font-medium text-red-500">৳{d.remainingAmount.toLocaleString()}</td>
                        <td className="px-4 py-3 text-slate-500">{d.dueDate}</td>
                        <td className="px-4 py-3"><Badge variant={d.status}>{d.status.toUpperCase()}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>

        {/* Transaction History */}
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-[#0A2259]">Transaction History</h3>
          </div>
          {fetching ? (
            <div className="p-4 space-y-2"><Skeleton className="h-10" /></div>
          ) : txs.length === 0 ? (
            <EmptyState
              icon={<Receipt size={18} />}
              title="No payments recorded"
              description="Your verified contributions will show up here with reference IDs."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {txs.map((t) => (
                <div key={t.transactionId} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-slate-900">
                      {t.month} • Ref: <span className="text-[#0B5ED7]">{t.reference}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {t.paymentDate} • Recorded by {t.createdByName}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="text-sm font-bold text-[#0A2259] tabular-nums">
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
