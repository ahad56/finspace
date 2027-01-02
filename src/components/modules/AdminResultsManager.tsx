'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, Check, RefreshCw, Save, Search, Users } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { YEAR_SEMESTER_OPTIONS, getSemesterLabel } from '@/lib/academic-options';

interface StudentRow {
  uid: string;
  studentId: string;
  fullName: string;
  currentSemesterId: string;
}

interface DraftEntry {
  gpa: string;
  credits: string;
  remarks: string;
}

export function AdminResultsManager() {
  const { firebaseUser } = useAuth();
  const [resultSem, setResultSem] = useState(YEAR_SEMESTER_OPTIONS[0].id);
  const [filterSem, setFilterSem] = useState('ALL');
  const [search, setSearch] = useState('');

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [savedMap, setSavedMap] = useState<Record<string, { gpa: number; credits: number; remarks: string }>>({});
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [loading, setLoading] = useState(true);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadResults = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch(
        `/api/results?mode=admin&semesterId=${resultSem}&filterSem=${filterSem}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.ok) {
        const data = await res.json();
        const stList: StudentRow[] = data.students ?? [];
        const rMap = data.resultsByUid ?? {};
        setStudents(stList);
        setSavedMap(rMap);

        const nextDrafts: Record<string, DraftEntry> = {};
        stList.forEach((s) => {
          const ex = rMap[s.uid];
          nextDrafts[s.uid] = {
            gpa: ex ? String(ex.gpa) : '',
            credits: ex && ex.credits > 0 ? String(ex.credits) : '',
            remarks: ex?.remarks ?? '',
          };
        });
        setDrafts(nextDrafts);
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, resultSem, filterSem]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const updateDraft = (uid: string, patch: Partial<DraftEntry>) => {
    setDrafts((prev) => ({
      ...prev,
      [uid]: { ...(prev[uid] || { gpa: '', credits: '', remarks: '' }), ...patch },
    }));
  };

  const saveOne = async (st: StudentRow) => {
    if (!firebaseUser) return;
    const d = drafts[st.uid];
    const gpaNum = Number(d?.gpa);
    if (!d?.gpa || !Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > 4) {
      setMsg(`Enter valid GPA (0.00 - 4.00) for ${st.fullName}`);
      return;
    }

    setSavingUid(st.uid);
    setMsg(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          semesterId: resultSem,
          entries: [
            {
              uid: st.uid,
              gpa: gpaNum,
              credits: Number(d.credits || 0),
              remarks: d.remarks || '',
            },
          ],
        }),
      });
      if (!res.ok) throw new Error('Failed to save result');
      setMsg(`Saved GPA ${gpaNum.toFixed(2)} for ${st.fullName}!`);
      await loadResults();
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingUid(null);
    }
  };

  const saveAllFilled = async () => {
    if (!firebaseUser) return;
    const entries = students
      .map((s) => {
        const d = drafts[s.uid];
        const gpaNum = Number(d?.gpa);
        if (!d?.gpa || !Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > 4) return null;
        return {
          uid: s.uid,
          gpa: gpaNum,
          credits: Number(d.credits || 0),
          remarks: d.remarks || '',
        };
      })
      .filter(Boolean);

    if (entries.length === 0) {
      setMsg('Enter at least one valid GPA (0.00 - 4.00) before saving.');
      return;
    }

    setSavingAll(true);
    setMsg(null);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ semesterId: resultSem, entries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setMsg(`Saved ${data.savedCount} student result(s) for ${getSemesterLabel(resultSem)}!`);
      await loadResults();
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : 'Bulk save failed');
    } finally {
      setSavingAll(false);
    }
  };

  const filtered = students.filter(
    (s) =>
      s.fullName.toLowerCase().includes(search.toLowerCase()) ||
      s.studentId.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Card className="overflow-hidden border-[#0D7366]/30">
      <div className="bg-[#0A2259] px-4 sm:px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Award size={17} />
          <div>
            <h3 className="text-sm font-extrabold">Publish Student Results (GPA / CGPA)</h3>
            <p className="text-[11px] text-white/80">
              Select semester and enter GPA directly next to each student&apos;s name
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={savingAll || students.length === 0}
          onClick={saveAllFilled}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-slate-900 text-xs font-bold shadow-sm disabled:opacity-50"
        >
          <Save size={13} className="text-[#0D7366]" />
          {savingAll ? 'Saving All...' : 'Save All Entered'}
        </button>
      </div>

      <div className="p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Result For Semester
            </label>
            <select
              value={resultSem}
              onChange={(e) => setResultSem(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
            >
              {YEAR_SEMESTER_OPTIONS.map((y) => (
                <option key={y.id} value={y.id}>{y.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Filter Student Batch
            </label>
            <select
              value={filterSem}
              onChange={(e) => setFilterSem(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="ALL">All Students</option>
              {YEAR_SEMESTER_OPTIONS.map((y) => (
                <option key={y.id} value={y.id}>{y.id}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Search Student
            </label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                placeholder="Name or Student ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        </div>

        {msg && (
          <p className="text-xs font-semibold text-[#0D7366] bg-[#E6F4F1] px-3 py-2 rounded-xl">
            {msg}
          </p>
        )}

        {loading ? (
          <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            <Users size={20} className="mx-auto mb-1.5 text-slate-400" />
            No active students found.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {filtered.map((st) => {
              const draft = drafts[st.uid] || { gpa: '', credits: '', remarks: '' };
              const isSaved = Boolean(savedMap[st.uid]);
              const isBusy = savingUid === st.uid;

              return (
                <div
                  key={st.uid}
                  className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {st.fullName}
                      </p>
                      <Badge variant={isSaved ? 'paid' : 'inactive'}>
                        {isSaved ? `SAVED: ${savedMap[st.uid].gpa.toFixed(2)}` : 'NOT ADDED'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      ID: {st.studentId} • {st.currentSemesterId}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="4"
                      placeholder="GPA (e.g. 3.75)"
                      value={draft.gpa}
                      onChange={(e) => updateDraft(st.uid, { gpa: e.target.value })}
                      className="w-28 px-2.5 py-1.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      placeholder="Credits"
                      value={draft.credits}
                      onChange={(e) => updateDraft(st.uid, { credits: e.target.value })}
                      className="w-20 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl tabular-nums hidden sm:block"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => saveOne(st)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0D7366] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {isBusy ? <RefreshCw size={12} className="animate-spin" /> : <Check size={12} />}
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
