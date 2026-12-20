'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { Megaphone, Pin } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS } from '@/lib/academic-options';

interface NoticeItem {
  id: string;
  title: string;
  description: string;
  category: string;
  pinned?: boolean;
  publishedByName?: string;
  createdAt?: { seconds: number };
}

export default function NoticesPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [fetching, setFetching] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('academic');
  const [semesterId, setSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [pinned, setPinned] = useState(false);

  const canPublish =
    profile?.role === 'super_admin' ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('notices.publish'));

  const load = useCallback(async () => {
    if (!profile?.currentSemesterId) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'notices'), where('semesterId', '==', profile.currentSemesterId))
      );
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NoticeItem, 'id'>) }));
      list.sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
      });
      setNotices(list);
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') {
      if (profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN') setSemesterId(profile.currentSemesterId);
      load();
    }
  }, [loading, firebaseUser, profile, router, load]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    await addDoc(collection(db, 'notices'), {
      title: title.trim(),
      description: description.trim(),
      category,
      pinned,
      semesterId,
      audience: 'semester',
      publishedByName: profile.fullName,
      createdAt: serverTimestamp(),
    });
    setTitle('');
    setDescription('');
    setPinned(false);
    await load();
  };

  return (
    <AppShell title="Notice Board">
      <div className="space-y-5">
        {canPublish && (
          <Card className="p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0A2259]">Publish Official Notice</h2>
            <form onSubmit={handlePublish} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input required placeholder="Notice Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  <option value="general">General</option>
                  <option value="academic">Academic</option>
                  <option value="examination">Examination</option>
                  <option value="assignment">Assignment</option>
                  <option value="emergency">Emergency</option>
                  <option value="event">Event</option>
                </select>
              </div>
              <textarea required rows={3} placeholder="Notice details..." value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Pin notice to top
                </label>
                <button className="px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">Publish Notice</button>
              </div>
            </form>
          </Card>
        )}

        {fetching ? (
          <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
        ) : notices.length === 0 ? (
          <Card><EmptyState icon={<Megaphone size={20} />} title="No notices published" description="Announcements for your Year & Semester will appear here." /></Card>
        ) : (
          <div className="space-y-3">
            {notices.map((n) => (
              <Card key={n.id} hover className={`p-4 space-y-2 ${n.pinned ? 'border-[#0B5ED7]/50' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={n.category === 'emergency' ? 'due' : 'waived'}>{n.category.toUpperCase()}</Badge>
                    {n.pinned && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B5ED7]"><Pin size={12} /> Pinned</span>}
                  </div>
                  <span className="text-[11px] text-slate-400">By {n.publishedByName ?? 'Admin'}</span>
                </div>
                <h3 className="text-sm font-bold text-[#0A2259]">{n.title}</h3>
                <p className="text-xs text-slate-600 whitespace-pre-wrap">{n.description}</p>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
