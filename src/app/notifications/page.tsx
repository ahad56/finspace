'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Bell, CheckCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt?: { seconds: number };
}

export default function NotificationsPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const load = useCallback(async () => {
    if (!firebaseUser || profile?.status !== 'active') return;
    setFetching(true);
    try {
      const token = await firebaseUser.getIdToken();
      await fetch('/api/tour-fund/check-reminders', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => null);

      const snap = await getDocs(
        query(collection(db, 'notifications'), where('userId', '==', firebaseUser.uid))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<NotificationItem, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      setItems(list);
    } finally {
      setFetching(false);
    }
  }, [firebaseUser, profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') load();
  }, [loading, firebaseUser, profile, router, load]);

  const markRead = async (id: string) => {
    await updateDoc(doc(db, 'notifications', id), {
      read: true,
      readAt: serverTimestamp(),
    });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  return (
    <AppShell title="Notifications">
      <Card className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-[#0A2259]" />
            <h2 className="text-sm font-bold text-[#0A2259]">Unified FinSpace Notifications</h2>
          </div>
          <Badge variant={items.some((i) => !i.read) ? 'pending' : 'inactive'}>
            {items.filter((i) => !i.read).length} UNREAD
          </Badge>
        </div>

        {fetching ? (
          <div className="p-4 space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell size={18} />}
            title="All caught up"
            description="Academic alerts, routine changes, and Tour Fund reminders will appear here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                  n.read ? 'bg-white' : 'bg-sky-50/40'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={n.read ? 'inactive' : 'active'}>
                      {n.category.replace('_', ' ').toUpperCase()}
                    </Badge>
                    <p className="text-sm font-bold text-slate-900">{n.title}</p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  {n.link && (
                    <Link href={n.link} className="inline-block text-xs text-[#0B5ED7] font-semibold hover:underline">
                      Open Module →
                    </Link>
                  )}
                </div>
                {!n.read && (
                  <button
                    onClick={() => markRead(n.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    <CheckCheck size={13} /> Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </AppShell>
  );
}
