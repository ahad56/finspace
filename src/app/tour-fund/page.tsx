'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Wallet, Receipt, Calendar, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, ProgressBar, Skeleton, StatCard } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import type { TourDueItem, TourTransactionItem } from '@/types/database';

export default function TourFundPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [dues, setDues] = useState<TourDueItem[]>([]);
  const [txs, setTxs] = useState<TourTransactionItem[]>([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser) return;
    (async () => {
      setFetching(true);
      try {
        const [dueSnap, txSnap] = await Promise.all([
          getDocs(query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'tour_transactions'), where('userId', '==', firebaseUser.uid))),
        ]);
        const dueList = dueSnap.docs.map((d) => d.data() as TourDueItem);
        dueList.sort((a, b) => b.month.localeCompare(a.month));

        const txList = txSnap.docs.map((d) => d.data() as TourTransactionItem);
        txList.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

        setDues(dueList);
        setTxs(txList);
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser]);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const currentDue = dues.find((d) => d.month === currentMonth);
  const totalDeposited = txs
    .filter((t) => t.status === 'completed' && t.type === 'contribution')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalDue = dues
    .filter((d) => d.status !== 'waived')
    .reduce((acc, d) => acc + (d.remainingAmount ?? 0), 0);
  const lastPaymentDate = txs[0]?.paymentDate ?? '—';

  return (
    <AppShell title="Tour Fund">
      <div className="space-y-5">
        {/* Account Header */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm sm:text-base font-bold text-[#0A2259]">
              Integrated Student Tour Fund Ledger
            </h2>
            <p className="text-xs text-slate-500">
              Account ID: <strong className="text-slate-700">{profile?.studentId ?? '—'}</strong> • Last Payment: <strong className="text-slate-700">{lastPaymentDate}</strong>
            </p>
          </div>
          {currentDue ? (
            <Badge variant={currentDue.status}>{currentDue.status.toUpperCase()}</Badge>
          ) : (
            <Badge variant="inactive">NO CURRENT DUE</Badge>
          )}
        </Card>

        {/* KPI Grid */}
        {fetching ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              label="Total Deposited"
              value={`৳${totalDeposited.toLocaleString()}`}
              subtext="Verified contributions"
              icon={<Wallet size={18} />}
              accent="navy"
            />
            <StatCard
              label="Total Due"
              value={`৳${totalDue.toLocaleString()}`}
              subtext={totalDue === 0 ? 'Fully settled' : 'Remaining across months'}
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

        {/* Current Month Progress */}
        {currentDue && (
          <Card className="p-4">
            <ProgressBar
              value={currentDue.paidAmount}
              max={currentDue.expectedAmount}
              label={`Contribution Progress for ${currentMonth}`}
            />
          </Card>
        )}

        {/* Month-wise Breakdown */}
        <Card className="overflow-hidden">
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
              {/* Mobile Card View */}
              <div className="sm:hidden divide-y divide-slate-100">
                {dues.map((d) => (
                  <div key={d.dueId} className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0A2259]">{d.month}</span>
                      <Badge variant={d.status}>{d.status.toUpperCase()}</Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 p-2 rounded-lg tabular-nums">
                      <div><span className="text-slate-400 block">Expected</span><strong>৳{d.expectedAmount.toLocaleString()}</strong></div>
                      <div><span className="text-slate-400 block">Paid</span><strong className="text-emerald-700">৳{d.paidAmount.toLocaleString()}</strong></div>
                      <div><span className="text-slate-400 block">Due</span><strong className="text-red-600">৳{d.remainingAmount.toLocaleString()}</strong></div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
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
                        <td className="px-4 py-3 font-medium text-emerald-700">৳{d.paidAmount.toLocaleString()}</td>
                        <td className="px-4 py-3 font-medium text-red-600">৳{d.remainingAmount.toLocaleString()}</td>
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

        {/* Payment History */}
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
