'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  MessageCircle,
  Users,
  Send,
  Trash2,
  Search,
  ArrowLeft,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';

interface PeerUser {
  uid: string;
  fullName: string;
  studentId: string;
  role: string;
  departmentId: string;
  currentSemesterId: string;
}

interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderStudentId: string;
  senderRole: string;
  text: string;
  createdAtMs: number;
  roomId?: string;
  threadId?: string;
}

export default function MessagesPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<'group' | 'direct'>('group');
  const [groupRoom, setGroupRoom] = useState<'semester' | 'ALL'>('semester');
  const [groupMsgs, setGroupMsgs] = useState<ChatMessage[]>([]);

  const [peers, setPeers] = useState<PeerUser[]>([]);
  const [peerSearch, setPeerSearch] = useState('');
  const [activePeer, setActivePeer] = useState<PeerUser | null>(null);
  const [allDmMsgs, setAllDmMsgs] = useState<ChatMessage[]>([]);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  // Load classmate / member directory
  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/messages/peers', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPeers(data.peers ?? []);
      }
    })();
  }, [firebaseUser, profile]);

  const activeRoomId =
    groupRoom === 'ALL' ? 'ALL' : profile?.currentSemesterId || 'Y1-S1';

  // Real-time Group Chat Listener (Permanent Firestore)
  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    const q = query(
      collection(db, 'group_messages'),
      where('roomId', '==', activeRoomId)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        list.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
        setGroupMsgs(list.slice(-100));
      },
      (err) => setErrMsg(err.message)
    );
    return () => unsub();
  }, [firebaseUser, profile, activeRoomId]);

  // Real-time Direct Message Listener (All threads involving current user)
  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    const q = query(
      collection(db, 'dm_messages'),
      where('participants', 'array-contains', firebaseUser.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChatMessage, 'id'>),
        }));
        list.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
        setAllDmMsgs(list);
      },
      (err) => setErrMsg(err.message)
    );
    return () => unsub();
  }, [firebaseUser, profile]);

  const activeThreadId =
    firebaseUser && activePeer
      ? [firebaseUser.uid, activePeer.uid].sort().join('_')
      : '';

  const currentMessages =
    mode === 'group'
      ? groupMsgs
      : allDmMsgs.filter((m) => m.threadId === activeThreadId).slice(-100);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, mode, activePeer]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !text.trim()) return;
    if (mode === 'direct' && !activePeer) return;

    setSending(true);
    setErrMsg('');
    const bodyText = text.trim();
    setText('');

    try {
      if (mode === 'group') {
        await addDoc(collection(db, 'group_messages'), {
          roomId: activeRoomId,
          senderUid: firebaseUser.uid,
          senderName: profile.fullName,
          senderStudentId: profile.studentId,
          senderRole: profile.role,
          text: bodyText,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
        });
      } else if (activePeer) {
        await addDoc(collection(db, 'dm_messages'), {
          threadId: activeThreadId,
          participants: [firebaseUser.uid, activePeer.uid],
          senderUid: firebaseUser.uid,
          senderName: profile.fullName,
          senderStudentId: profile.studentId,
          senderRole: profile.role,
          text: bodyText,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
        });
      }
    } catch (err: unknown) {
      setText(bodyText);
      setErrMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const deleteMsg = async (msgId: string) => {
    const col = mode === 'group' ? 'group_messages' : 'dm_messages';
    await deleteDoc(doc(db, col, msgId));
  };

  const filteredPeers = peers.filter(
    (p) =>
      p.fullName.toLowerCase().includes(peerSearch.toLowerCase()) ||
      p.studentId.toLowerCase().includes(peerSearch.toLowerCase())
  );

  return (
    <AppShell title="Messages">
      <div className="space-y-4">
        {/* Top Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              onClick={() => setMode('group')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                mode === 'group'
                  ? 'bg-[#0A2259] text-white border-[#0A2259]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Users size={15} /> Group Chat
            </button>
            <button
              onClick={() => setMode('direct')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
                mode === 'direct'
                  ? 'bg-[#0A2259] text-white border-[#0A2259]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <MessageCircle size={15} /> Direct Messages
            </button>
          </div>

          {mode === 'group' && (
            <div className="flex gap-1.5">
              <button
                onClick={() => setGroupRoom('semester')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                  groupRoom === 'semester'
                    ? 'bg-[#0B5ED7] text-white border-transparent'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                My Semester Group
              </button>
              <button
                onClick={() => setGroupRoom('ALL')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                  groupRoom === 'ALL'
                    ? 'bg-[#0B5ED7] text-white border-transparent'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                All FinSpace Lounge
              </button>
            </div>
          )}
        </div>

        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {errMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Peer List (Visible in Direct Mode) */}
          {mode === 'direct' && (
            <Card
              className={`lg:col-span-4 p-3 space-y-3 h-[68vh] flex flex-col ${
                activePeer ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  placeholder="Search name or ID..."
                  value={peerSearch}
                  onChange={(e) => setPeerSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {filteredPeers.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 text-center">No active users found.</p>
                ) : (
                  filteredPeers.map((p) => (
                    <button
                      key={p.uid}
                      onClick={() => setActivePeer(p)}
                      className={`w-full text-left p-3 flex items-center justify-between gap-2 rounded-xl transition-colors ${
                        activePeer?.uid === p.uid ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0A2259] truncate">{p.fullName}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {p.studentId} • {p.currentSemesterId}
                        </p>
                      </div>
                      <Badge variant={p.role === 'super_admin' ? 'active' : 'inactive'}>
                        {p.role === 'super_admin' ? 'ADMIN' : p.role === 'shareholder' ? 'STAFF' : 'STUDENT'}
                      </Badge>
                    </button>
                  ))
                )}
              </div>
            </Card>
          )}

          {/* Chat Window */}
          <Card
            className={`${
              mode === 'direct' ? 'lg:col-span-8' : 'lg:col-span-12'
            } flex flex-col h-[68vh] overflow-hidden ${
              mode === 'direct' && !activePeer ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {/* Chat Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {mode === 'direct' && activePeer && (
                  <button
                    onClick={() => setActivePeer(null)}
                    className="lg:hidden p-1.5 rounded-lg bg-slate-100 text-slate-700"
                  >
                    <ArrowLeft size={16} />
                  </button>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#0A2259] truncate">
                    {mode === 'group'
                      ? groupRoom === 'ALL'
                        ? 'All FinSpace Lounge (Permanent Group)'
                        : `${getSemesterLabel(profile?.currentSemesterId)} Group`
                      : activePeer
                      ? `${activePeer.fullName} (${activePeer.studentId})`
                      : 'Select someone to start chatting'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Messages are permanently saved in FinSpace Cloud
                  </p>
                </div>
              </div>
              <Badge variant="paid">LIVE</Badge>
            </div>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {mode === 'direct' && !activePeer ? (
                <EmptyState
                  icon={<MessageCircle size={20} />}
                  title="Direct Messaging"
                  description="Pick a classmate, Shareholder, or Admin from the list to chat privately."
                />
              ) : currentMessages.length === 0 ? (
                <EmptyState
                  icon={<MessageCircle size={20} />}
                  title="No messages yet"
                  description="Send the first message below—it stays saved permanently for everyone in this chat."
                />
              ) : (
                currentMessages.map((m) => {
                  const isMine = m.senderUid === firebaseUser?.uid;
                  const canDelete = isMine || profile?.role === 'super_admin';
                  const timeStr = m.createdAtMs
                    ? new Date(m.createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';

                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} animate-fs-in`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {isMine ? 'You' : `${m.senderName} (${m.senderStudentId})`}
                        </span>
                        {m.senderRole === 'super_admin' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600">
                            ADMIN
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">{timeStr}</span>
                      </div>

                      <div className="flex items-center gap-1.5 max-w-[85%] sm:max-w-[70%]">
                        {isMine && canDelete && (
                          <button
                            onClick={() => deleteMsg(m.id)}
                            className="p-1 text-slate-400 hover:text-red-500"
                            aria-label="Delete message"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                        <div
                          className={`px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm whitespace-pre-wrap leading-relaxed ${
                            isMine
                              ? 'bg-[#0A2259] text-white rounded-br-sm'
                              : 'bg-slate-100 text-slate-900 rounded-bl-sm'
                          }`}
                        >
                          {m.text}
                        </div>
                        {!isMine && canDelete && (
                          <button
                            onClick={() => deleteMsg(m.id)}
                            className="p-1 text-slate-400 hover:text-red-500"
                            aria-label="Delete message"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            {(mode === 'group' || activePeer) && (
              <form
                onSubmit={sendMessage}
                className="p-3 border-t border-slate-100 flex items-center gap-2"
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={1000}
                  placeholder="Write a message..."
                  className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="p-2.5 px-4 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send size={15} />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
