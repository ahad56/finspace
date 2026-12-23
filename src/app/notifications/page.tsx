'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Bell, BellRing, CheckCheck, Smartphone } from 'lucide-react';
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

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function NotificationsPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [needsIosHomeScreen, setNeedsIosHomeScreen] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isIos && !isStandalone) {
      setNeedsIosHomeScreen(true);
    }

    if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
      setPushSupported(true);
      if (Notification.permission === 'granted') {
        navigator.serviceWorker.getRegistration('/sw.js').then((reg) => {
          reg?.pushManager.getSubscription().then((sub) => {
            if (sub) setPushEnabled(true);
          });
        });
      }
    }
  }, []);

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

  const enablePhonePush = async () => {
    if (!firebaseUser) return;
    setPushBusy(true);
    setPushMsg('');
    try {
      const keyRes = await fetch('/api/notifications/subscribe');
      const { publicKey } = await keyRes.json();
      if (!publicKey) {
        throw new Error('Admin has not added VAPID Push keys to Vercel yet.');
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error('Notification permission was denied in browser settings.');
      }

      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const token = await firebaseUser.getIdToken();
      const saveRes = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ subscription }),
      });
      if (!saveRes.ok) throw new Error('Failed to save push subscription.');

      setPushEnabled(true);
      setPushMsg('Phone lock-screen notifications are now ACTIVE on this device!');
    } catch (err: unknown) {
      setPushMsg(err instanceof Error ? err.message : 'Could not enable push notifications.');
    } finally {
      setPushBusy(false);
    }
  };

  const markRead = async (id: string) => {
    await updateDoc(doc(db, 'notifications', id), {
      read: true,
      readAt: serverTimestamp(),
    });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  return (
    <AppShell title="Notifications">
      <div className="space-y-4">
        {/* Phone Lock-Screen Push Opt-In Banner */}
        <Card className="p-4 bg-[#E6F4F1] dark:bg-[#0D211E] border border-[#0D7366]/30 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[#0D7366] text-white shrink-0">
                <BellRing size={17} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Phone Lock-Screen Alerts</h2>
                <p className="text-[11px] text-slate-600">
                  Receive Class &amp; Tour Fund alerts directly on your phone even when FinSpace is closed
                </p>
              </div>
            </div>

            {pushEnabled ? (
              <Badge variant="paid">ENABLED ON THIS PHONE</Badge>
            ) : pushSupported ? (
              <button
                type="button"
                disabled={pushBusy}
                onClick={enablePhonePush}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                <Smartphone size={14} />
                {pushBusy ? 'Enabling...' : 'Enable Phone Alerts'}
              </button>
            ) : null}
          </div>

          {needsIosHomeScreen && (
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 p-2.5 rounded-xl border border-amber-200 dark:border-amber-500/30">
              <strong>iPhone Users:</strong> Tap Safari&apos;s <strong>Share (↑) → Add to Home Screen</strong> first, open the FinSpace app icon from your Home Screen, and then tap <strong>Enable Phone Alerts</strong>.
            </p>
          )}

          {pushMsg && (
            <p className="text-xs font-semibold text-[#0D7366] dark:text-teal-300">{pushMsg}</p>
          )}
        </Card>

        {/* Unified Notification Feed */}
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell size={16} className="text-[#0A2259]" />
              <h2 className="text-sm font-bold text-[#0A2259]">Notification History</h2>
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
              description="Class alerts, notices, and Tour Fund reminders will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {items.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                    n.read ? 'bg-white' : 'bg-[#E6F4F1]/40 dark:bg-[#0D211E]/50'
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
                      <Link href={n.link} className="inline-block text-xs text-[#0D7366] font-semibold hover:underline">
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
      </div>
    </AppShell>
  );
}
