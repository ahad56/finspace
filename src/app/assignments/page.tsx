'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { ClipboardList, ExternalLink, Plus, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface AssignmentItem {
  id: string;
  title: string;
  courseCode: string;
  instructions: string;
  deadline: string;
  attachmentUrl?: string;
}

interface SubmissionItem {
  id: string;
  assignmentId: string;
  fileUrl: string;
  submittedAtText: string;
  late?: boolean;
  marks?: number;
  feedback?: string;
}

export default function AssignmentsPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [submissions, setSubmissions] = useState<Record<string, SubmissionItem>>({});
  const [fetching, setFetching] = useState(true);

  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('FIN-101');
  const [deadline, setDeadline] = useState('');
  const [instructions, setInstructions] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');

  const [activeAssignId, setActiveAssignId] = useState<string | null>(null);
  const [subUrl, setSubUrl] = useState('');
  const [subNote, setSubNote] = useState('');

  const canCreate =
    profile?.role === 'super_admin' ||
    (profile?.role === 'shareholder' && profile.permissions?.includes('courses.manage_assigned'));

  const load = useCallback(async () => {
    if (!firebaseUser || !profile?.batchId) return;
    setFetching(true);
    try {
      const [aSnap, sSnap] = await Promise.all([
        getDocs(query(collection(db, 'assignments'), where('batchId', '==', profile.batchId))),
        getDocs(query(collection(db, 'submissions'), where('userId', '==', firebaseUser.uid))),
      ]);
      const aList = aSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AssignmentItem, 'id'>),
      }));
      aList.sort((a, b) => a.deadline.localeCompare(b.deadline));
      setAssignments(aList);

      const subMap: Record<string, SubmissionItem> = {};
      sSnap.forEach((d) => {
        const data = d.data() as Omit<SubmissionItem, 'id'>;
        subMap[data.assignmentId] = { id: d.id, ...data };
      });
      setSubmissions(subMap);
    } finally {
      setFetching(false);
    }
  }, [firebaseUser, profile]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') load();
  }, [loading, firebaseUser, profile, router, load]);

  const createAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    await addDoc(collection(db, 'assignments'), {
      title: title.trim(),
      courseCode: courseCode.trim().toUpperCase(),
      deadline,
      instructions: instructions.trim(),
      attachmentUrl: attachmentUrl.trim(),
      batchId: profile.batchId,
      createdAt: serverTimestamp(),
    });
    setTitle('');
    setInstructions('');
    setAttachmentUrl('');
    await load();
  };

  const submitWork = async (e: React.FormEvent, assign: AssignmentItem) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const today = new Date().toISOString().slice(0, 10);
    await addDoc(collection(db, 'submissions'), {
      assignmentId: assign.id,
      userId: firebaseUser.uid,
      studentId: profile.studentId,
      fileUrl: subUrl.trim(),
      note: subNote.trim(),
      submittedAtText: today,
      late: Boolean(assign.deadline && today > assign.deadline),
      createdAt: serverTimestamp(),
    });
    setActiveAssignId(null);
    setSubUrl('');
    setSubNote('');
    await load();
  };

  return (
    <AppShell title="Assignments">
      <div className="space-y-5">
        {canCreate && (
          <Card className="p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Plus size={16} className="text-[#0A2259]" />
              <h2 className="text-sm font-bold text-[#0A2259]">Create Course Assignment</h2>
            </div>
            <form onSubmit={createAssignment} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input required placeholder="Assignment Title" value={title} onChange={(e) => setTitle(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required placeholder="Course Code" value={courseCode} onChange={(e) => setCourseCode(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                <input required type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
              </div>
              <textarea required rows={2} placeholder="Assignment instructions..." value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
              <input type="url" placeholder="Attachment URL (optional)" value={attachmentUrl} onChange={(e) => setAttachmentUrl(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
              <button className="px-4 py-2 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold">
                Publish Assignment
              </button>
            </form>
          </Card>
        )}

        {fetching ? (
          <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
        ) : assignments.length === 0 ? (
          <Card>
            <EmptyState
              icon={<ClipboardList size={20} />}
              title="No active assignments"
              description="Course assignments published for your batch will appear here."
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {assignments.map((a) => {
              const sub = submissions[a.id];
              return (
                <Card key={a.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="waived">{a.courseCode}</Badge>
                        <span className="text-xs font-medium text-slate-500">Due: {a.deadline}</span>
                      </div>
                      <h3 className="text-sm font-bold text-[#0A2259]">{a.title}</h3>
                    </div>
                    <Badge variant={sub ? (sub.late ? 'partial' : 'completed') : 'pending'}>
                      {sub ? (sub.late ? 'LATE SUBMITTED' : 'SUBMITTED') : 'PENDING'}
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{a.instructions}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    {a.attachmentUrl ? (
                      <a href={a.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5ED7] hover:underline">
                        View Brief <ExternalLink size={12} />
                      </a>
                    ) : <span />}

                    {sub ? (
                      <div className="flex items-center gap-3 text-xs">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 size={14} /> Submitted {sub.submittedAtText}
                        </span>
                        {sub.marks !== undefined && (
                          <Badge variant="paid">Marks: {sub.marks}</Badge>
                        )}
                      </div>
                    ) : (
                      <button
                        onClick={() => setActiveAssignId(activeAssignId === a.id ? null : a.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold"
                      >
                        Submit Work
                      </button>
                    )}
                  </div>

                  {activeAssignId === a.id && !sub && (
                    <form onSubmit={(e) => submitWork(e, a)} className="pt-3 border-t border-slate-100 space-y-2.5">
                      <input required type="url" placeholder="Submission File / Drive Link (https://...)" value={subUrl} onChange={(e) => setSubUrl(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                      <input placeholder="Optional note for instructor" value={subNote} onChange={(e) => setSubNote(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
                      <button className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">
                        Confirm Submission
                      </button>
                    </form>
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
