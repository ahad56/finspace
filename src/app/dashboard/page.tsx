'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Wallet, BookOpen, Bot, Bell, ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import type { TourDueItem } from '@/types/database';

export default function DashboardPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [totalPaid, setTotalPaid] = useState(0);
  const [totalDue, setTotalDue] = useState(0);

  useEffect(() => {
    if (!loading && !firebaseUser) {
      router.replace('/login');
    }
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      const snap = await getDocs(
        query(collection(db, 'tour_dues'), where('userId', '==', firebaseUser.uid))
      );
      let paid = 0;
      let due = 0;
      snap.forEach((d) => {
        const item = d.data() as TourDueItem;
        paid += item.paidAmount ?? 0;
        if (item.status !== 'waived') due += item.remainingAmount ?? 0;
      });
      setTotalPaid(paid);
      setTotalDue(due);
    })();
  }, [firebaseUser, profile]);

  if (loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading FinSpace Dashboard...
      </div>
    );
  }

  if (profile.status !== 'active') {
    return (
      <AppShell title="Account Pending">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-lg mx-auto text-center space-y-3">
          <Badge variant="pending">{profile.status.toUpperCase()}</Badge>
          <h2 className="text-lg font-semibold text-[#0A2259]">
            Welcome, {profile.fullName}
          </h2>
          <p className="text-sm text-slate-600">
            Your FinSpace account (Student ID: <strong>{profile.studentId}</strong>) is awaiting Super Admin approval.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Dashboard">
      <div className="space-y-5">
        {/* Welcome Banner */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h2 className="text-lg font-semibold text-[#0A2259]">
                Welcome back, {profile.fullName}
              </h2>
              <Badge variant="active">Active</Badge>
            </div>
            <p className="text-xs text-slate-600">
              ID: {profile.studentId} • Dept: {profile.departmentId} • Batch: {profile.batchId} • Semester: {profile.currentSemesterId}
            </p>
          </div>
          <Link
            href="/tour-fund"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0A2259] text-white text-xs font-medium hover:bg-[#11327A] self-start sm:self-auto"
          >
            <Wallet size={15} />
            Open Tour Fund
          </Link>
        </section>

        {/* Summary Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            href="/tour-fund"
            className="bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B5ED7] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>Tour Fund Deposited</span>
              <Wallet size={16} className="text-[#0A2259]" />
            </div>
            <p className="text-xl font-bold text-[#0A2259]">৳{totalPaid.toLocaleString()}</p>
            <p className="text-xs text-slate-500 mt-1">
              Remaining Due: <strong className="text-red-600">৳{totalDue.toLocaleString()}</strong>
            </p>
          </Link>

          <Link
            href="/courses"
            className="bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B5ED7] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>My Courses</span>
              <BookOpen size={16} className="text-[#0B5ED7]" />
            </div>
            <p className="text-sm font-semibold text-slate-800">Semester Courses &amp; Notes</p>
            <span className="inline-flex items-center gap-1 text-xs text-[#0B5ED7] mt-2">
              Browse <ArrowRight size={12} />
            </span>
          </Link>

          <Link
            href="/ai-assistant"
            className="bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B5ED7] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>FinSpace AI Study</span>
              <Bot size={16} className="text-[#00A8E8]" />
            </div>
            <p className="text-sm font-semibold text-slate-800">Ask Academic Questions</p>
            <span className="inline-flex items-center gap-1 text-xs text-[#0B5ED7] mt-2">
              Start Session <ArrowRight size={12} />
            </span>
          </Link>

          <Link
            href="/notifications"
            className="bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0B5ED7] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
              <span>Notices &amp; Reminders</span>
              <Bell size={16} className="text-[#0A2259]" />
            </div>
            <p className="text-sm font-semibold text-slate-800">Unified Alerts</p>
            <span className="inline-flex items-center gap-1 text-xs text-[#0B5ED7] mt-2">
              View All <ArrowRight size={12} />
            </span>
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
