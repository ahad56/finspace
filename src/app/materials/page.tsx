'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { ExternalLink, FileText, Search, Sparkles, Upload } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS } from '@/lib/academic-options';

interface MaterialRow {
  id: string;
  title: string;
  courseId: string;
  category: string;
  externalUrl: string;
  uploadedByName: string;
  extractionStatus?: 'pending' | 'indexed' | 'failed' | 'not_applicable';
  extractionError?: string;
  pageCount?: number;
  createdAt?: { seconds: number };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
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
  const [semesterId, setSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [category, setCategory] = useState('lecture_note');
  const [url, setUrl] = useState('');
  const [aiSourceMode, setAiSourceMode] = useState<'url' | 'file' | 'text'>('url');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [busy, setBusy] = useState(false);
  const [indexingId, setIndexingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const canUpload =
    profile?.role === 'super_admin' ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('materials.upload'));

  const load = useCallback(async () => {
    if (!profile?.currentSemesterId) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'materials'), where('semesterId', '==', profile.currentSemesterId))
      );
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MaterialRow, 'id'>) }));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      setItems(list);
    } finally {
      setFetching(false);
    }
  }, [profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') {
      if (profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN') {
        setSemesterId(profile.currentSemesterId);
      }
      load();
    }
  }, [loading, firebaseUser, profile, router, load]);

  const indexMaterialForAi = async (
    materialId: string,
    payload: { sourceMode: 'url' | 'file' | 'text'; url?: string; fileBase64?: string; mimeType?: string; rawText?: string }
  ) => {
    if (!firebaseUser) return;
    const token = await firebaseUser.getIdToken();
    const res = await fetch('/api/materials/index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ materialId, ...payload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'AI indexing failed.');
    return data;
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setMsg(null);

    if (aiSourceMode === 'file' && selectedFile && selectedFile.size > 3 * 1024 * 1024) {
      setMsg({ ok: false, text: 'Direct file for AI indexing must be ≤ 3 MB. For larger files, use a Public Google Drive link or paste text.' });
      return;
    }

    setBusy(true);
    try {
      const docRef = await addDoc(collection(db, 'materials'), {
        title: title.trim(),
        courseId: courseId.trim().toUpperCase(),
        category,
        externalUrl: url.trim() || 'https://finspace-seven.vercel.app/materials',
        semesterId,
        uploadedByUid: firebaseUser.uid,
        uploadedByName: profile.fullName,
        extractionStatus: 'pending',
        createdAt: serverTimestamp(),
      });

      try {
        if (aiSourceMode === 'file' && selectedFile) {
          const b64 = await fileToBase64(selectedFile);
          const idxRes = await indexMaterialForAi(docRef.id, {
            sourceMode: 'file',
            fileBase64: b64,
            mimeType: selectedFile.type || 'application/pdf',
          });
          setMsg({ ok: true, text: `Published & Indexed ${idxRes.pageCount} page(s) for FinSpace AI!` });
        } else if (aiSourceMode === 'text' && pastedText.trim()) {
          const idxRes = await indexMaterialForAi(docRef.id, {
            sourceMode: 'text',
            rawText: pastedText,
          });
          setMsg({ ok: true, text: `Published & Indexed ${idxRes.pageCount} section(s) for FinSpace AI!` });
        } else if (aiSourceMode === 'url' && url.trim()) {
          const idxRes = await indexMaterialForAi(docRef.id, {
            sourceMode: 'url',
            url: url.trim(),
          });
          setMsg({ ok: true, text: `Published & Auto-Extracted ${idxRes.pageCount} page(s) from link for AI!` });
        }
      } catch (idxErr: unknown) {
        setMsg({
          ok: false,
          text: `Material link saved, but AI extraction failed: ${idxErr instanceof Error ? idxErr.message : 'Unknown error'}`,
        });
      }

      setTitle('');
      setUrl('');
      setSelectedFile(null);
      setPastedText('');
      await load();
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Upload failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickReindex = async (m: MaterialRow) => {
    setIndexingId(m.id);
    setMsg(null);
    try {
      const idxRes = await indexMaterialForAi(m.id, { sourceMode: 'url', url: m.externalUrl });
      setMsg({ ok: true, text: `"${m.title}" indexed (${idxRes.pageCount} pages) for FinSpace AI!` });
      await load();
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not extract from link.' });
      await load();
    } finally {
      setIndexingId(null);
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
          <Card className="p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Upload size={16} className="text-[#6D4AFF]" />
              <h2 className="text-sm font-bold text-[#0A2259]">
                Publish Study Material &amp; Index for AI
              </h2>
            </div>

            <form onSubmit={handlePublish} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input required placeholder="Material Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Course Code" value={courseId} onChange={(e) => setCourseId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <select value={semesterId} onChange={(e) => setSemesterId(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
                  {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
                </select>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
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
                type="url"
                required={aiSourceMode === 'url'}
                placeholder="Google Drive / PDF Link (Make sure Drive is 'Anyone with the link')"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />

              {/* How AI will read this material */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <p className="text-[11px] font-bold uppercase text-[#6D4AFF]">
                  How should FinSpace AI read this material?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'url' as const, label: 'Auto-Read Public Drive/PDF Link' },
                    { id: 'file' as const, label: 'Extract from PDF / Photo (≤ 3 MB)' },
                    { id: 'text' as const, label: 'Paste Notes Text Directly' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAiSourceMode(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                        aiSourceMode === opt.id
                          ? 'bg-[#6D4AFF] text-white border-[#6D4AFF]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {aiSourceMode === 'file' && (
                  <input
                    type="file"
                    accept=".pdf,.txt,image/*"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs"
                  />
                )}

                {aiSourceMode === 'text' && (
                  <textarea
                    rows={3}
                    placeholder="Paste lecture text, notes, or syllabus here so FinSpace AI can answer strictly from it..."
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                )}
              </div>

              {msg && (
                <div className={`p-3 rounded-xl text-xs font-medium border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                  {msg.text}
                </div>
              )}

              <button
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold disabled:opacity-60"
              >
                {busy ? 'Publishing & Indexing for AI...' : 'Publish & Index Material'}
              </button>
            </form>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input placeholder="Search title or course code..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl">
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
            <EmptyState icon={<FileText size={18} />} title="No materials found" description="Notes, slides, and question banks for your Year & Semester will appear here." />
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((m) => (
                <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-violet-100 dark:bg-violet-500/20 text-[#6D4AFF] dark:text-violet-300 shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">{m.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <Badge variant="waived">{m.courseId}</Badge>
                        <Badge variant={m.extractionStatus === 'indexed' ? 'paid' : m.extractionStatus === 'failed' ? 'due' : 'pending'}>
                          {m.extractionStatus === 'indexed'
                            ? `AI INDEXED (${m.pageCount ?? 1}p)`
                            : m.extractionStatus === 'failed'
                            ? 'AI INDEX FAILED'
                            : 'NOT INDEXED FOR AI'}
                        </Badge>
                        <span>• By {m.uploadedByName}</span>
                      </div>
                      {m.extractionStatus === 'failed' && m.extractionError && (
                        <p className="text-[11px] text-red-500">{m.extractionError}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {canUpload && m.extractionStatus !== 'indexed' && (
                      <button
                        type="button"
                        disabled={indexingId === m.id}
                        onClick={() => handleQuickReindex(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#6D4AFF] text-white text-xs font-semibold disabled:opacity-50"
                      >
                        <Sparkles size={12} />
                        {indexingId === m.id ? 'Indexing...' : 'Index for AI'}
                      </button>
                    )}
                    <a
                      href={m.externalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B5ED7]"
                    >
                      Open <ExternalLink size={12} />
                    </a>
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
