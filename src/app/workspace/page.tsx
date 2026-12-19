'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDoc, collection, deleteDoc, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { NotebookPen, Plus, Trash2, CheckSquare, Square } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

interface PersonalNote {
  id: string;
  title: string;
  content: string;
  done: boolean;
  createdAt?: { seconds: number };
}

export default function WorkspacePage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [notes, setNotes] = useState<PersonalNote[]>([]);
  const [fetching, setFetching] = useState(true);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    setFetching(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'personal_notes'), where('userId', '==', firebaseUser.uid))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PersonalNote, 'id'>),
      }));
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      setNotes(list);
    } finally {
      setFetching(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile?.status === 'active') load();
  }, [loading, firebaseUser, profile, router, load]);

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !title.trim()) return;
    await addDoc(collection(db, 'personal_notes'), {
      userId: firebaseUser.uid,
      title: title.trim(),
      content: content.trim(),
      done: false,
      createdAt: serverTimestamp(),
    });
    setTitle('');
    setContent('');
    await load();
  };

  const toggleDone = async (n: PersonalNote) => {
    await updateDoc(doc(db, 'personal_notes', n.id), { done: !n.done });
    setNotes((p) => p.map((x) => (x.id === n.id ? { ...x, done: !x.done } : x)));
  };

  const removeNote = async (id: string) => {
    await deleteDoc(doc(db, 'personal_notes', id));
    setNotes((p) => p.filter((x) => x.id !== id));
  };

  return (
    <AppShell title="Personal Workspace">
      <div className="space-y-5">
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <NotebookPen size={16} className="text-[#0A2259]" />
              <h2 className="text-sm font-bold text-[#0A2259]">Private Study Notes &amp; Planner</h2>
            </div>
            <Badge variant="active">PRIVATE TO YOU</Badge>
          </div>

          <form onSubmit={addNote} className="space-y-2.5">
            <input required placeholder="Study goal or note title..." value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            <textarea rows={2} placeholder="Details, key formulas, or reminders..." value={content} onChange={(e) => setContent(e.target.value)} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            <button className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
              <Plus size={14} /> Save Private Note
            </button>
          </form>
        </Card>

        {fetching ? (
          <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
        ) : notes.length === 0 ? (
          <Card>
            <EmptyState
              icon={<NotebookPen size={18} />}
              title="Your private workspace is empty"
              description="Save study goals, reading checklists, and personal notes visible only to your account."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {notes.map((n) => (
              <Card key={n.id} className="p-4 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <button onClick={() => toggleDone(n)} className="mt-0.5 text-[#0A2259] shrink-0">
                    {n.done ? <CheckSquare size={17} /> : <Square size={17} />}
                  </button>
                  <div className="min-w-0">
                    <p className={`text-sm font-bold ${n.done ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                      {n.title}
                    </p>
                    {n.content && <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap">{n.content}</p>}
                  </div>
                </div>
                <button onClick={() => removeNote(n.id)} className="text-slate-400 hover:text-red-600 shrink-0">
                  <Trash2 size={15} />
                </button>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
