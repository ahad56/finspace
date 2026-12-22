'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  FileText,
  FolderOpen,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { YEAR_SEMESTER_OPTIONS, getSemesterLabel } from '@/lib/academic-options';

interface CourseItem {
  id: string;
  code: string;
  title: string;
  teacherName?: string;
}

interface MaterialRow {
  id: string;
  title: string;
  courseId: string;
  courseTitle?: string;
  category: string;
  externalUrl: string;
  uploadedByUid?: string;
  uploadedByName: string;
  extractionStatus?: 'pending' | 'indexed' | 'failed' | 'not_applicable';
  extractionError?: string;
  pageCount?: number;
  createdAt?: { seconds: number };
}

const CATEGORY_LABELS: Record<string, string> = {
  lecture_note: 'Lecture Note',
  slide: 'Class Slide',
  prev_question: 'Previous Question',
  solved: 'Solved Question',
  handwritten: 'Handwritten Note',
  reference: 'Reference',
  suggestion: 'Suggestion',
};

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

  const [viewSemesterId, setViewSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [items, setItems] = useState<MaterialRow[]>([]);
  const [viewCourses, setViewCourses] = useState<CourseItem[]>([]);
  const [fetching, setFetching] = useState(true);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [collapsedCourses, setCollapsedCourses] = useState<Record<string, boolean>>({});

  // Publish Form States (Courses loaded dynamically for the selected semesterId!)
  const [title, setTitle] = useState('');
  const [semesterId, setSemesterId] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [formCourses, setFormCourses] = useState<CourseItem[]>([]);
  const [formCoursesLoading, setFormCoursesLoading] = useState(false);
  const [selectedCourseDocId, setSelectedCourseDocId] = useState('');
  const [category, setCategory] = useState('lecture_note');
  const [url, setUrl] = useState('');
  const [aiSourceMode, setAiSourceMode] = useState<'url' | 'file' | 'text'>('url');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [busy, setBusy] = useState(false);
  const [indexingId, setIndexingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isAdmin = profile?.role === 'super_admin';
  const canUpload =
    isAdmin ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('materials.upload'));

  // Set initial viewing/form semester from user profile
  useEffect(() => {
    if (!profile) return;
    const initialSem =
      profile.currentSemesterId && profile.currentSemesterId !== 'ADMIN'
        ? profile.currentSemesterId
        : YEAR_SEMESTER_OPTIONS[0].id;
    setViewSemesterId(initialSem);
    setSemesterId(initialSem);
  }, [profile]);

  // Load Materials + Courses for the currently viewed Year & Semester
  const loadViewData = useCallback(async () => {
    if (!profile || profile.status !== 'active' || !viewSemesterId) return;
    setFetching(true);
    try {
      const [mSnap, cSnap] = await Promise.allSettled([
        getDocs(query(collection(db, 'materials'), where('semesterId', '==', viewSemesterId))),
        getDocs(query(collection(db, 'courses'), where('semesterId', '==', viewSemesterId))),
      ]);

      if (mSnap.status === 'fulfilled') {
        const list = mSnap.value.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MaterialRow, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setItems(list);
      }

      if (cSnap.status === 'fulfilled') {
        const cList = cSnap.value.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CourseItem, 'id'>),
        }));
        setViewCourses(cList);
      }
      setCourseFilter('all');
    } finally {
      setFetching(false);
    }
  }, [profile, viewSemesterId]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') loadViewData();
  }, [loading, firebaseUser, profile, router, loadViewData]);

  // Dynamically load existing courses whenever Publish Form's Year & Semester changes!
  useEffect(() => {
    if (!canUpload || !semesterId) return;
    (async () => {
      setFormCoursesLoading(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'courses'), where('semesterId', '==', semesterId))
        );
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CourseItem, 'id'>),
        }));
        list.sort((a, b) => a.title.localeCompare(b.title));
        setFormCourses(list);
        setSelectedCourseDocId(list[0]?.id ?? '');
      } finally {
        setFormCoursesLoading(false);
      }
    })();
  }, [canUpload, semesterId]);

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

    const chosenCourse = formCourses.find((c) => c.id === selectedCourseDocId);
    if (!chosenCourse) {
      setMsg({
        ok: false,
        text: 'Please select an existing course. Add courses in FinSpace Admin if none exist for this semester.',
      });
      return;
    }

    if (aiSourceMode === 'file' && selectedFile && selectedFile.size > 3 * 1024 * 1024) {
      setMsg({
        ok: false,
        text: 'Direct file for AI indexing must be ≤ 3 MB. For larger files, use a Public Google Drive link or paste text.',
      });
      return;
    }

    setBusy(true);
    try {
      const docRef = await addDoc(collection(db, 'materials'), {
        title: title.trim(),
        courseId: chosenCourse.code.trim().toUpperCase(),
        courseDocId: chosenCourse.id,
        courseTitle: chosenCourse.title,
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
          setMsg({
            ok: true,
            text: `Saved under "${chosenCourse.title}" & Indexed ${idxRes.pageCount} page(s) for AI!`,
          });
        } else if (aiSourceMode === 'text' && pastedText.trim()) {
          const idxRes = await indexMaterialForAi(docRef.id, {
            sourceMode: 'text',
            rawText: pastedText,
          });
          setMsg({
            ok: true,
            text: `Saved under "${chosenCourse.title}" & Indexed ${idxRes.pageCount} section(s) for AI!`,
          });
        } else if (aiSourceMode === 'url' && url.trim()) {
          const idxRes = await indexMaterialForAi(docRef.id, {
            sourceMode: 'url',
            url: url.trim(),
          });
          setMsg({
            ok: true,
            text: `Saved under "${chosenCourse.title}" & Auto-Extracted ${idxRes.pageCount} page(s)!`,
          });
        }
      } catch (idxErr: unknown) {
        setMsg({
          ok: false,
          text: `Material saved under "${chosenCourse.title}", but AI extraction failed: ${
            idxErr instanceof Error ? idxErr.message : 'Unknown error'
          }`,
        });
      }

      setTitle('');
      setUrl('');
      setSelectedFile(null);
      setPastedText('');

      if (viewSemesterId !== semesterId) {
        setViewSemesterId(semesterId);
      } else {
        await loadViewData();
      }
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
      await loadViewData();
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not extract from link.' });
      await loadViewData();
    } finally {
      setIndexingId(null);
    }
  };

  const handleDeleteMaterial = async (m: MaterialRow) => {
    try {
      await deleteDoc(doc(db, 'materials', m.id));
      setItems((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not delete material.' });
    }
  };

  const courseMap = useMemo(() => {
    const map: Record<string, CourseItem> = {};
    viewCourses.forEach((c) => {
      map[c.code.toUpperCase()] = c;
    });
    return map;
  }, [viewCourses]);

  const availableCourseCodes = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => set.add(i.courseId.toUpperCase()));
    return Array.from(set).sort();
  }, [items]);

  const filtered = items.filter((i) => {
    const cCode = i.courseId.toUpperCase();
    const cTitle = courseMap[cCode]?.title || i.courseTitle || '';
    const matchesSearch =
      i.title.toLowerCase().includes(search.toLowerCase()) ||
      cCode.toLowerCase().includes(search.toLowerCase()) ||
      cTitle.toLowerCase().includes(search.toLowerCase());
    const matchesCat = catFilter === 'all' || i.category === catFilter;
    const matchesCourse = courseFilter === 'all' || cCode === courseFilter;
    return matchesSearch && matchesCat && matchesCourse;
  });

  const groupedByCourse = useMemo(() => {
    const groups: Record<string, MaterialRow[]> = {};
    filtered.forEach((m) => {
      const code = m.courseId.toUpperCase() || 'GENERAL';
      if (!groups[code]) groups[code] = [];
      groups[code].push(m);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  return (
    <AppShell title="Materials Library">
      <div className="space-y-5">
        {/* Admin Semester Switcher (So Admin can view/manage ANY semester's courses & materials) */}
        {isAdmin && (
          <Card className="p-3.5 flex flex-wrap items-center justify-between gap-2.5 bg-[#E6F4F1] dark:bg-[#0D211E] border-[#0D7366]/25">
            <span className="text-xs font-bold text-[#0D7366]">
              Viewing Year &amp; Semester:
            </span>
            <select
              value={viewSemesterId}
              onChange={(e) => setViewSemesterId(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-xl"
            >
              {YEAR_SEMESTER_OPTIONS.map((y) => (
                <option key={y.id} value={y.id}>{y.label}</option>
              ))}
            </select>
          </Card>
        )}

        {/* Publish Material Card (Shows Existing Courses Dynamically for Chosen Semester) */}
        {canUpload && (
          <Card className="overflow-hidden">
            <div className="bg-[#0A2259] px-4 sm:px-5 py-3 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Upload size={16} />
                <h2 className="text-sm font-bold">Publish Study Material &amp; Index for AI</h2>
              </div>
              <Badge variant="active">EXISTING COURSES ONLY</Badge>
            </div>

            <form onSubmit={handlePublish} className="p-4 sm:p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Year &amp; Semester
                  </label>
                  <select
                    value={semesterId}
                    onChange={(e) => setSemesterId(e.target.value)}
                    disabled={!isAdmin && profile?.role === 'shareholder' && !profile?.assignedSemesterIds?.length}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    {YEAR_SEMESTER_OPTIONS.map((y) => (
                      <option key={y.id} value={y.id}>{y.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Select Existing Course
                  </label>
                  <select
                    required
                    value={selectedCourseDocId}
                    onChange={(e) => setSelectedCourseDocId(e.target.value)}
                    disabled={formCoursesLoading || formCourses.length === 0}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl disabled:opacity-60"
                  >
                    {formCoursesLoading ? (
                      <option value="">Loading courses...</option>
                    ) : formCourses.length === 0 ? (
                      <option value="">No courses added for this semester yet</option>
                    ) : (
                      formCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.code})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {formCourses.length === 0 && !formCoursesLoading && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  No existing courses found for <strong>{getSemesterLabel(semesterId)}</strong>. Add courses in <strong>FinSpace Admin → Courses &amp; Academics</strong> first.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  required
                  placeholder="Material Title (e.g. Chapter 3 Lecture Notes)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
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
                type="url"
                required={aiSourceMode === 'url'}
                placeholder="Google Drive / PDF Link (Set Drive to 'Anyone with the link')"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <p className="text-[11px] font-bold uppercase text-[#0D7366]">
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
                          ? 'bg-[#0D7366] text-white border-[#0D7366]'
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
                    placeholder="Paste lecture text, notes, or syllabus here..."
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                )}
              </div>

              {msg && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium border ${
                    msg.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {msg.text}
                </div>
              )}

              <button
                disabled={busy || formCourses.length === 0 || !selectedCourseDocId}
                className="px-4 py-2 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Publishing & Indexing...' : 'Publish & Index Material'}
              </button>
            </form>
          </Card>
        )}

        {/* Search, Category Filter & Course Filter Pills */}
        <Card className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                placeholder="Search material title or course name..."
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
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>

          {availableCourseCodes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setCourseFilter('all')}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all ${
                  courseFilter === 'all'
                    ? 'bg-[#0D7366] text-white border-[#0D7366]'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                All Courses ({items.length})
              </button>
              {availableCourseCodes.map((code) => {
                const count = items.filter((i) => i.courseId.toUpperCase() === code).length;
                const courseTitle = courseMap[code]?.title || code;
                const active = courseFilter === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setCourseFilter(code)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all ${
                      active
                        ? 'bg-[#0D7366] text-white border-[#0D7366]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0D7366]/50'
                    }`}
                  >
                    {courseTitle} ({count})
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Course-Wise Separated Folder Cards */}
        {fetching ? (
          <div className="space-y-4">
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
          </div>
        ) : groupedByCourse.length === 0 ? (
          <Card>
            <EmptyState
              icon={<FolderOpen size={20} />}
              title="No materials found"
              description={`No study materials uploaded yet for ${getSemesterLabel(viewSemesterId)}.`}
            />
          </Card>
        ) : (
          <div className="space-y-4">
            {groupedByCourse.map(([code, courseMaterials]) => {
              const courseInfo = courseMap[code];
              const displayTitle =
                courseInfo?.title || courseMaterials[0]?.courseTitle || `${code} Materials`;
              const indexedCount = courseMaterials.filter((m) => m.extractionStatus === 'indexed').length;
              const isCollapsed = collapsedCourses[code] ?? false;

              return (
                <Card key={code} className="overflow-hidden border-[#0D7366]/20 animate-fs-in">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedCourses((prev) => ({ ...prev, [code]: !isCollapsed }))
                    }
                    className="w-full px-4 sm:px-5 py-3.5 bg-[#E6F4F1] dark:bg-[#0F2723] border-b border-slate-200/80 flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-[#0D7366] text-white flex items-center justify-center shrink-0 shadow-sm">
                        <BookOpen size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold px-2 py-0.5 rounded-md bg-white dark:bg-[#0C1715] text-[#0D7366] border border-[#0D7366]/25">
                            {code}
                          </span>
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                            {displayTitle}
                          </h3>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                          {courseInfo?.teacherName ? `${courseInfo.teacherName} • ` : ''}
                          {courseMaterials.length} file(s) • {indexedCount} AI Ready
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant="active">{courseMaterials.length} FILES</Badge>
                      <span
                        className={`p-1.5 rounded-lg bg-white/80 dark:bg-white/10 text-slate-600 transition-transform duration-200 ${
                          isCollapsed ? '' : 'rotate-180'
                        }`}
                      >
                        <ChevronDown size={15} />
                      </span>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="p-3.5 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                      {courseMaterials.map((m) => {
                        const canDelete =
                          isAdmin ||
                          (profile?.role === 'shareholder' &&
                            (profile.permissions?.includes('materials.edit_all') ||
                              (profile.permissions?.includes('materials.edit_own') &&
                                m.uploadedByUid === firebaseUser?.uid)));

                        return (
                          <div
                            key={m.id}
                            className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 flex flex-col justify-between gap-3 hover:border-[#0D7366]/45 transition-all"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="p-2 rounded-xl bg-white border border-slate-200/80 text-[#0D7366] shrink-0">
                                <FileText size={17} />
                              </div>
                              <div className="min-w-0 space-y-1.5 flex-1">
                                <p className="text-sm font-bold text-slate-900 leading-snug line-clamp-2">
                                  {m.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge variant="waived">
                                    {CATEGORY_LABELS[m.category] ?? m.category}
                                  </Badge>
                                  <Badge
                                    variant={
                                      m.extractionStatus === 'indexed'
                                        ? 'paid'
                                        : m.extractionStatus === 'failed'
                                        ? 'due'
                                        : 'pending'
                                    }
                                  >
                                    {m.extractionStatus === 'indexed'
                                      ? `AI READY (${m.pageCount ?? 1}p)`
                                      : m.extractionStatus === 'failed'
                                      ? 'AI FAILED'
                                      : 'LINK ONLY'}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  Uploaded by {m.uploadedByName}
                                </p>
                                {m.extractionStatus === 'failed' && m.extractionError && (
                                  <p className="text-[10px] text-red-500 leading-snug">
                                    {m.extractionError}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                              <div className="flex items-center gap-1.5">
                                {canUpload && m.extractionStatus !== 'indexed' && (
                                  <button
                                    type="button"
                                    disabled={indexingId === m.id}
                                    onClick={() => handleQuickReindex(m)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D7366] text-white text-[11px] font-semibold disabled:opacity-50"
                                  >
                                    <Sparkles size={11} />
                                    {indexingId === m.id ? 'Indexing...' : 'Index for AI'}
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMaterial(m)}
                                    className="p-1.5 rounded-lg border border-slate-200 text-red-500 hover:bg-red-50"
                                    aria-label="Delete material"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                              </div>

                              <a
                                href={m.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#0D7366] hover:border-[#0D7366]"
                              >
                                Open File <ExternalLink size={12} />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
