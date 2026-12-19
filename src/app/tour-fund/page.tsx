'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { collection, query, where, orderBy, getDocs } from 'firebase/firestore';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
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
          getDocs(
            query(
              collection(db, 'tour_dues'),
              where('userId', '==', firebaseUser.uid),
              orderBy('month', 'desc')
            )
          ),
          getDocs(
            query(
              collection(db, 'tour_transactions'),
              where('userId', '==', firebaseUser.uid),
              orderBy('createdAt', 'desc')
            )
          ),
        ]);
        setDues(dueSnap.docs.map((d) => d.data() as TourDueItem));
        setTxs(txSnap.docs.map((d) => d.data() as TourTransactionItem));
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

  return (
    <AppShell title="Tour Fund">
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0A2259]">
              My Tour Fund Account
            </h2>
            <p className="text-xs text-slate-500">
              Linked to FinSpace Student ID: <strong>{profile?.studentId ?? '—'}</strong> (Read-only personal ledger)
            </p>
          </div>
          {currentDue && <Badge variant={currentDue.status}>{currentDue.status.toUpperCase()}</Badge>}
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] text-slate-500">Total Deposited</p>
            <p className="text-lg font-bold text-[#0A2259] mt-1">৳{totalDeposited.toLocaleString()}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] text-slate-500">Total Due</p>
            <p className="text-lg font-bold text-red-600 mt-1">৳{totalDue.toLocaleString()}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] text-slate-500">Current Month Expected</p>
            <p className="text-lg font-bold text-slate-800 mt-1">
              ৳{(currentDue?.expectedAmount ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] text-slate-500">Current Month Paid</p>
            <p className="text-lg font-bold text-emerald-700 mt-1">
              ৳{(currentDue?.paidAmount ?? 0).toLocaleString()}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
            <p className="text-[11px] text-slate-500">Month Remaining Due</p>
            <p className="text-lg font-bold text-amber-700 mt-1">
              ৳{(currentDue?.remainingAmount ?? 0).toLocaleString()}
            </p>
          </div>
        </div>

        {/* Month-wise Dues */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-[#0A2259]">Month-wise Status</h3>
          </div>
          {fetching ? (
            <p className="p-4 text-xs text-slate-500">Loading records...</p>
          ) : dues.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No monthly due records assigned yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Month</th>
                    <th className="px-4 py-2.5">Expected</th>
                    <th className="px-4 py-2.5">Paid</th>
                    <th className="px-4 py-2.5">Remaining</th>
                    <th className="px-4 py-2.5">Due Date</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dues.map((d) => (
                    <tr key={d.dueId}>
                      <td className="px-4 py-2.5 font-medium">{d.month}</td>
                      <td className="px-4 py-2.5">৳{d.expectedAmount.toLocaleString()}</td>
                      <td className="px-4 py-2.5 text-emerald-700">৳{d.paidAmount.toLocaleString()}</td>
                      <td className="px-4 py-2.5 text-red-600">৳{d.remainingAmount.toLocaleString()}</td>
                      <td className="px-4 py-2.5">{d.dueDate}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={d.status}>{d.status.toUpperCase()}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Payment History */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-[#0A2259]">Payment History</h3>
          </div>
          {txs.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Month</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Reference</th>
                    <th className="px-4 py-2.5">Recorded By</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {txs.map((t) => (
                    <tr key={t.transactionId}>
                      <td className="px-4 py-2.5">{t.paymentDate}</td>
                      <td className="px-4 py-2.5">{t.month}</td>
                      <td className="px-4 py-2.5 font-semibold">৳{t.amount.toLocaleString()}</td>
                      <td className="px-4 py-2.5">{t.reference}</td>
                      <td className="px-4 py-2.5">{t.createdByName}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={t.status === 'completed' ? 'paid' : 'cancelled'}>
                          {t.status.toUpperCase()}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
