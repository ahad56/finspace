'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Wallet, FileText, Calendar } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import type { UserProfile } from '@/types/database';

export default function ShareholderPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [targetUid, setTargetUid] = useState('');
  const [amount, setAmount] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [msg, setMsg] = useState('');

  const perms = profile?.permissions ?? [];
  const canAddTour = perms.includes('tour_fund.add_contribution');

  useEffect(() => {
    if (!loading && (!firebaseUser || profile?.role !== 'shareholder')) {
      router.replace('/dashboard');
    }
  }, [loading, firebaseUser, profile, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.role !== 'shareholder' || !canAddTour) return;
    (async () => {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setStudents(
          (data.users ?? []).filter(
            (u: UserProfile) => u.role === 'student' && u.status === 'active'
          )
        );
      }
    })();
  }, [firebaseUser, profile, canAddTour]);

  const submitContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setMsg('');
    const token = await firebaseUser.getIdToken();
    const res = await fetch('/api/tour-fund/contribute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetUid, amount, month, paymentDate, reference }),
    });
    const data = await res.json();
    setMsg(res.ok ? `Recorded! Remaining due: ৳${data.remaining}` : `Error: ${data.error}`);
  };

  if (!profile || profile.role !== 'shareholder') return null;

  return (
    <AppShell title="FinSpace Shareholder">
      <div className="space-y-5">
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-[#0A2259]" />
            <h2 className="text-sm font-bold text-[#0A2259]">Assigned Shareholder Permissions</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {perms.length === 0 ? (
              <span className="text-xs text-slate-500">No special permissions assigned yet.</span>
            ) : (
              perms.map((p) => <Badge key={p} variant="active">{p}</Badge>)
            )}
          </div>
          <div className="flex flex-wrap gap-2.5 pt-2">
            {perms.includes('materials.upload') && (
              <Link href="/materials" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
                <FileText size={14} /> Upload Materials
              </Link>
            )}
            {perms.includes('routines.edit') && (
              <Link href="/routine" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B5ED7] text-white text-xs font-semibold">
                <Calendar size={14} /> Manage Routine
              </Link>
            )}
          </div>
        </Card>

        {canAddTour && (
          <Card className="p-5 max-w-lg space-y-3">
            <div className="flex items-center gap-2">
              <Wallet size={17} className="text-[#0A2259]" />
              <h3 className="text-sm font-bold text-[#0A2259]">
                Tour Fund Collection (Assigned Batch Only)
              </h3>
            </div>
            <form onSubmit={submitContribution} className="space-y-3">
              <select
                required
                value={targetUid}
                onChange={(e) => setTargetUid(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              >
                <option value="">Select Active Student...</option>
                {students.map((s) => (
                  <option key={s.uid} value={s.uid}>{s.studentId} — {s.fullName}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2.5">
                <input type="number" required placeholder="Amount (BDT)" value={amount} onChange={(e) => setAmount(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input type="month" required value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Unique Reference" value={reference} onChange={(e) => setReference(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
              </div>
              {msg && <p className="text-xs text-[#0A2259] font-semibold">{msg}</p>}
              <button className="px-4 py-2.5 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold">
                Submit Contribution
              </button>
            </form>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
