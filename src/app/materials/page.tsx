'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { ExternalLink, FileText, Search, Upload } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface MaterialRow {
  id: string;
  title: string;
  courseId: string;
  category: string;
  externalUrl: string;
  uploadedByName: string;
  createdAt?: { seconds: number };
}

export default function MaterialsPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<MaterialRow[]>([]);
  const [fetching, setFetching] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState('FIN-101');
  const [category, setCategory] = useState('lecture_note');
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');

  const canUpload =
    profile?.role === 'super_admin' ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('materials.upload'));

  const load = useCallback(async () => {
    if (!profile?.batchId) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'materials'), where('batchId', '==', profile.batchId))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MaterialRow, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      setItems(list);
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') load();
  }, [loading, firebaseUser, profile, router, load]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setMsg('');
    try {
      await addDoc(collection(db, 'materials'), {
        title: title.trim(),
        courseId: courseId.trim().toUpperCase(),
        category,
        externalUrl: url.trim(),
        batchId: profile.batchId,
        semesterId: profile.currentSemesterId,
        uploadedByUid: firebaseUser.uid,
        uploadedByName: profile.fullName,
        extractionStatus: 'not_applicable',
        createdAt: serverTimestamp(),
      });
      setTitle('');
      setUrl('');
      setMsg('Material published to FinSpace Library.');
      await load();
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const filtered = items.filter((i) => {
    const matchesSearch =
      i.title.toLowerCase().includes(search.toLowerCase()) ||
      i.courseId.toLowerCase().includes(search.toLowerCase());
    const matchesCat = catFilter === 'all' || i.category === catFilter;
    return matchesSearch && matchesCat;
  });

  return (
    <AppShell title="Materials Library">
      <div className="space-y-5">
        {canUpload && (
          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Upload size={16} className="text-[#0A2259]" />
              <h2 className="text-sm font-bold text-[#0A2259]">
                Publish Study Material Link
              </h2>
            </div>
            <form onSubmit={handlePublish} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  required
                  placeholder="Material Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <input
                  required
                  placeholder="Course Code (e.g. FIN-101)"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <option value="lecture_note">Lecture Note</option>
                  <option value="slide">Class Slide</option>
                  <option value="prev_question">Previous Question</option>
                  <option value="solved">Solved Question</option>
                  <option value="handwritten">Handwritten Note</option>
                  <option value="reference">Reference Material</option>
                  <option value="suggestion">Exam Suggestion</option>
                </select>
              </div>
              <input
                required
                type="url"
                placeholder="PDF / Google Drive / Resource Link (https://...)"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
              {msg && <p className="text-xs font-medium text-emerald-700">{msg}</p>}
              <button className="px-4 py-2 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold transition-colors">
                Publish Material
              </button>
            </form>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                placeholder="Search title or course code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="all">All Categories</option>
              <option value="lecture_note">Lecture Notes</option>
              <option value="slide">Class Slides</option>
              <option value="prev_question">Previous Questions</option>
              <option value="solved">Solved Questions</option>
              <option value="handwritten">Handwritten Notes</option>
              <option value="reference">References</option>
              <option value="suggestion">Suggestions</option>
            </select>
          </div>

          {fetching ? (
            <div className="p-4 space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<FileText size={18} />}
              title="No materials found"
              description="Lecture notes, slides, and question banks uploaded for your batch will appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <div key={m.id} className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-[#0A2259]/8 text-[#0A2259] shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">{m.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <Badge variant="waived">{m.courseId}</Badge>
                        <span>{m.category.replace('_', ' ')}</span>
                        <span>• By {m.uploadedByName}</span>
                      </div>
                    </div>
                  </div>
                  <a
                    href={m.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B5ED7] hover:border-[#0B5ED7] shrink-0 transition-colors"
                  >
                    Open <ExternalLink size={12} />
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
