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
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Users,
  X,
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
  audioData?: string;
  durationSec?: number;
  waveform?: number[];
  replyTo?: { id: string; senderName: string; preview: string } | null;
  reactions?: Record<string, string[]>;
  createdAtMs: number;
  roomId?: string;
  threadId?: string;
}

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🔥', '👍', '🎉', '👏', '📚', '💡', '💯'];
const REACTION_CHOICES = ['👍', '❤️', '😂', '🔥', '👏'];
const MAX_VOICE_SEC = 25;

function VoiceNotePlayer({
  src,
  durationSec,
  waveform,
  isMine,
}: {
  src: string;
  durationSec?: number;
  waveform?: number[];
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const bars = waveform && waveform.length > 0 ? waveform : [30, 55, 75, 45, 85, 60, 40, 70, 90, 50, 35, 65, 80, 45, 30];

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.play().catch(() => setPlaying(false));
      setPlaying(true);
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[200px] sm:min-w-[230px]">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onTimeUpdate={() => {
          const a = audioRef.current;
          if (a && a.duration > 0) setProgress((a.currentTime / a.duration) * 100);
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 ${
          isMine ? 'bg-white/25 text-white' : 'bg-[#6D4AFF] text-white'
        }`}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? <Pause size={14} /> : <Play size={14} className="ml-0.5" />}
      </button>

      <div className="flex items-center gap-[3px] flex-1 h-7">
        {bars.map((val, idx) => {
          const barPct = (idx / bars.length) * 100;
          const active = barPct <= progress;
          return (
            <span
              key={idx}
              style={{ height: `${Math.max(22, val)}%` }}
              className={`w-1 rounded-full transition-colors duration-150 ${
                playing ? 'animate-pulse' : ''
              } ${
                isMine
                  ? active
                    ? 'bg-white'
                    : 'bg-white/40'
                  : active
                  ? 'bg-[#6D4AFF]'
                  : 'bg-slate-300 dark:bg-white/25'
              }`}
            />
          );
        })}
      </div>

      <span className={`text-[10px] font-bold tabular-nums shrink-0 ${isMine ? 'text-white/90' : 'text-slate-500'}`}>
        0:{String(durationSec ?? 0).padStart(2, '0')}
      </span>
    </div>
  );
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
  const [showEmojis, setShowEmojis] = useState(false);
  const [reactTargetId, setReactTargetId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; senderName: string; preview: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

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

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    const q = query(collection(db, 'group_messages'), where('roomId', '==', activeRoomId));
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
    firebaseUser && activePeer ? [firebaseUser.uid, activePeer.uid].sort().join('_') : '';

  const currentMessages =
    mode === 'group'
      ? groupMsgs
      : allDmMsgs.filter((m) => m.threadId === activeThreadId).slice(-100);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [currentMessages.length, mode, activePeer]);

  const dispatchPayload = async (payload: { text: string; audioData?: string; durationSec?: number; waveform?: number[] }) => {
    if (!firebaseUser || !profile) return;
    setSending(true);
    setErrMsg('');
    try {
      const base = {
        senderUid: firebaseUser.uid,
        senderName: profile.fullName,
        senderStudentId: profile.studentId,
        senderRole: profile.role,
        text: payload.text,
        ...(payload.audioData ? { audioData: payload.audioData, durationSec: payload.durationSec, waveform: payload.waveform } : {}),
        replyTo: replyTo ?? null,
        reactions: {},
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      };

      if (mode === 'group') {
        await addDoc(collection(db, 'group_messages'), { ...base, roomId: activeRoomId });
      } else if (activePeer) {
        await addDoc(collection(db, 'dm_messages'), {
          ...base,
          threadId: activeThreadId,
          participants: [firebaseUser.uid, activePeer.uid],
        });
      }
      setReplyTo(null);
      setShowEmojis(false);
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const sendTextMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (mode === 'direct' && !activePeer) return;
    const msgText = text.trim();
    setText('');
    await dispatchPayload({ text: msgText });
  };

  const cleanupRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
  };

  const startVoiceRecording = async () => {
    setErrMsg('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrMsg('Voice recording is not supported on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 20000 })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      mediaRecRef.current = rec;
      rec.start();
      setRecording(true);
      setRecSec(0);

      let elapsed = 0;
      timerRef.current = setInterval(() => {
        elapsed += 1;
        setRecSec(elapsed);
        if (elapsed >= MAX_VOICE_SEC) {
          stopAndSendVoice(elapsed);
        }
      }, 1000);
    } catch {
      setErrMsg('Microphone permission denied. Please allow mic access in browser settings.');
    }
  };

  const cancelVoiceRecording = () => {
    if (mediaRecRef.current && mediaRecRef.current.state !== 'inactive') {
      mediaRecRef.current.onstop = null;
      mediaRecRef.current.stop();
    }
    cleanupRecording();
  };

  const stopAndSendVoice = (forcedSec?: number) => {
    const rec = mediaRecRef.current;
    const duration = forcedSec ?? Math.max(1, recSec);
    if (!rec || rec.state === 'inactive') {
      cleanupRecording();
      return;
    }

    rec.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/mp4' });
      cleanupRecording();
      if (blob.size === 0) return;

      const reader = new FileReader();
      reader.onloadend = async () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl || dataUrl.length > 345000) {
          setErrMsg('Voice note is too large for free storage. Keep it under 20 seconds.');
          return;
        }
        const fakeWave = Array.from({ length: 16 }, () => Math.floor(25 + Math.random() * 68));
        await dispatchPayload({ text: '', audioData: dataUrl, durationSec: duration, waveform: fakeWave });
      };
      reader.readAsDataURL(blob);
    };

    rec.stop();
  };

  const toggleReaction = async (msg: ChatMessage, emoji: string) => {
    if (!firebaseUser) return;
    const col = mode === 'group' ? 'group_messages' : 'dm_messages';
    const currentMap = { ...(msg.reactions ?? {}) };
    const users = currentMap[emoji] ?? [];
    const exists = users.includes(firebaseUser.uid);
    const updatedUsers = exists
      ? users.filter((u) => u !== firebaseUser.uid)
      : [...users, firebaseUser.uid];
    if (updatedUsers.length === 0) delete currentMap[emoji];
    else currentMap[emoji] = updatedUsers;

    setReactTargetId(null);
    await updateDoc(doc(db, col, msg.id), { reactions: currentMap });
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
        {/* Top Mode Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button
              onClick={() => setMode('group')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all active:scale-95 ${
                mode === 'group' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Users size={15} /> Group Chat
            </button>
            <button
              onClick={() => setMode('direct')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-all active:scale-95 ${
                mode === 'direct' ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <MessageCircle size={15} /> Direct Messages
            </button>
          </div>

          {mode === 'group' && (
            <div className="flex gap-1.5">
              <button
                onClick={() => setGroupRoom('semester')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                  groupRoom === 'semester' ? 'bg-[#0B5ED7] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                My Semester Group
              </button>
              <button
                onClick={() => setGroupRoom('ALL')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                  groupRoom === 'ALL' ? 'bg-[#0B5ED7] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'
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
          {/* Peers List */}
          {mode === 'direct' && (
            <Card className={`lg:col-span-4 p-3 space-y-3 h-[70vh] flex flex-col ${activePeer ? 'hidden lg:flex' : 'flex'}`}>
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
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-8 w-8 rounded-full bg-[#0A2259] text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {p.fullName.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0A2259] truncate">{p.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{p.studentId} • {p.currentSemesterId}</p>
                        </div>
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
          <Card className={`${mode === 'direct' ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col h-[70vh] overflow-hidden ${mode === 'direct' && !activePeer ? 'hidden lg:flex' : 'flex'}`}>
            {/* Chat Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {mode === 'direct' && activePeer && (
                  <button onClick={() => setActivePeer(null)} className="lg:hidden p-1.5 rounded-lg bg-slate-100 text-slate-700">
                    <ArrowLeft size={16} />
                  </button>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#0A2259] truncate">
                    {mode === 'group'
                      ? groupRoom === 'ALL'
                        ? 'All FinSpace Lounge'
                        : `${getSemesterLabel(profile?.currentSemesterId)} Group`
                      : activePeer
                      ? `${activePeer.fullName} (${activePeer.studentId})`
                      : 'Select someone to start chatting'}
                  </h2>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Permanent Text &amp; Voice Messages
                  </p>
                </div>
              </div>
              <Badge variant="paid">LIVE</Badge>
            </div>

            {/* Feed */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5">
              {mode === 'direct' && !activePeer ? (
                <EmptyState icon={<MessageCircle size={20} />} title="Direct Messaging" description="Pick anyone from the list to send permanent text or voice messages." />
              ) : currentMessages.length === 0 ? (
                <EmptyState icon={<MessageCircle size={20} />} title="Start the conversation" description="Send a text or hold/tap the Mic icon for a voice note!" />
              ) : (
                currentMessages.map((m) => {
                  const isMine = m.senderUid === firebaseUser?.uid;
                  const canDelete = isMine || profile?.role === 'super_admin';
                  const timeStr = m.createdAtMs
                    ? new Date(m.createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';
                  const reactionEntries = Object.entries(m.reactions ?? {}).filter(([, list]) => list.length > 0);

                  return (
                    <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} animate-fs-in group`}>
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <span className="text-[11px] font-semibold text-slate-600">
                          {isMine ? 'You' : `${m.senderName} (${m.senderStudentId})`}
                        </span>
                        {m.senderRole === 'super_admin' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600">ADMIN</span>
                        )}
                        <span className="text-[10px] text-slate-400">{timeStr}</span>
                      </div>

                      <div className="flex items-end gap-1.5 max-w-[88%] sm:max-w-[72%]">
                        {isMine && (
                          <div className="flex items-center gap-0.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => setReactTargetId(reactTargetId === m.id ? null : m.id)}
                              className="p-1 text-slate-400 hover:text-[#6D4AFF]"
                              aria-label="React"
                            >
                              <Smile size={13} />
                            </button>
                            <button
                              onClick={() => setReplyTo({ id: m.id, senderName: m.senderName, preview: m.audioData ? '🎙️ Voice Note' : m.text.slice(0, 45) })}
                              className="p-1 text-slate-400 hover:text-[#6D4AFF]"
                              aria-label="Reply"
                            >
                              <Reply size={13} />
                            </button>
                            {canDelete && (
                              <button onClick={() => deleteMsg(m.id)} className="p-1 text-slate-400 hover:text-red-500" aria-label="Delete">
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        )}

                        <div
                          className={`px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm space-y-1.5 transition-transform ${
                            isMine
                              ? 'bg-[#0A2259] text-white rounded-br-sm shadow-sm'
                              : 'bg-slate-100 text-slate-900 rounded-bl-sm'
                          }`}
                        >
                          {m.replyTo && (
                            <div className={`px-2.5 py-1.5 rounded-lg text-[11px] border-l-2 ${isMine ? 'bg-white/15 border-white/60 text-white/90' : 'bg-white/80 border-[#6D4AFF] text-slate-600'}`}>
                              <span className="font-bold block">{m.replyTo.senderName}</span>
                              <span className="truncate block">{m.replyTo.preview}</span>
                            </div>
                          )}

                          {m.audioData ? (
                            <VoiceNotePlayer src={m.audioData} durationSec={m.durationSec} waveform={m.waveform} isMine={isMine} />
                          ) : (
                            <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                          )}
                        </div>

                        {!isMine && (
                          <div className="flex items-center gap-0.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => setReactTargetId(reactTargetId === m.id ? null : m.id)}
                              className="p-1 text-slate-400 hover:text-[#6D4AFF]"
                              aria-label="React"
                            >
                              <Smile size={13} />
                            </button>
                            <button
                              onClick={() => setReplyTo({ id: m.id, senderName: m.senderName, preview: m.audioData ? '🎙️ Voice Note' : m.text.slice(0, 45) })}
                              className="p-1 text-slate-400 hover:text-[#6D4AFF]"
                              aria-label="Reply"
                            >
                              <Reply size={13} />
                            </button>
                            {canDelete && (
                              <button onClick={() => deleteMsg(m.id)} className="p-1 text-slate-400 hover:text-red-500" aria-label="Delete">
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Reaction Picker Popup */}
                      {reactTargetId === m.id && (
                        <div className="mt-1 px-2 py-1 rounded-full bg-white border border-slate-200 shadow-md flex items-center gap-1.5 animate-fs-in">
                          {REACTION_CHOICES.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => toggleReaction(m, em)}
                              className="text-sm hover:scale-125 transition-transform px-0.5"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Existing Reaction Pills */}
                      {reactionEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1 px-1">
                          {reactionEntries.map(([em, users]) => {
                            const iReacted = firebaseUser ? users.includes(firebaseUser.uid) : false;
                            return (
                              <button
                                key={em}
                                type="button"
                                onClick={() => toggleReaction(m, em)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-all active:scale-95 ${
                                  iReacted
                                    ? 'bg-violet-100 dark:bg-violet-500/25 border-violet-300 text-[#6D4AFF] dark:text-violet-200'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                                }`}
                              >
                                <span>{em}</span>
                                <span className="font-bold tabular-nums">{users.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer Area */}
            {(mode === 'group' || activePeer) && (
              <div className="border-t border-slate-100 p-3 space-y-2">
                {/* Reply Banner */}
                {replyTo && (
                  <div className="px-3 py-2 rounded-xl bg-slate-50 border-l-4 border-[#6D4AFF] flex items-center justify-between gap-2 text-xs animate-fs-in">
                    <div className="min-w-0">
                      <span className="font-bold text-[#6D4AFF] block">Replying to {replyTo.senderName}</span>
                      <span className="text-slate-500 truncate block">{replyTo.preview}</span>
                    </div>
                    <button onClick={() => setReplyTo(null)} className="p-1 text-slate-400 hover:text-slate-700"><X size={14} /></button>
                  </div>
                )}

                {/* Quick Emoji Bar */}
                {showEmojis && (
                  <div className="flex flex-wrap gap-2 px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-200 animate-fs-in">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setText((t) => `${t}${em}`)}
                        className="text-lg hover:scale-125 transition-transform"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {recording ? (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 animate-fs-in">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
                      <span className="text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">
                        Recording 0:{String(recSec).padStart(2, '0')} / 0:{MAX_VOICE_SEC}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={cancelVoiceRecording}
                        className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold"
                      >
                        <X size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => stopAndSendVoice()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold"
                      >
                        <Square size={12} /> Send Voice
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={sendTextMessage} className="flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEmojis(!showEmojis)}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:text-[#6D4AFF] active:scale-95 transition-all shrink-0"
                      aria-label="Emoji picker"
                    >
                      <Smile size={17} />
                    </button>

                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={1000}
                      placeholder="Write a message..."
                      className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                    />

                    {text.trim() ? (
                      <button
                        type="submit"
                        disabled={sending}
                        className="p-2.5 px-3.5 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-all shrink-0 disabled:opacity-50"
                      >
                        <Send size={15} />
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startVoiceRecording}
                        className="p-2.5 px-3.5 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-all shrink-0"
                        aria-label="Record Voice Note"
                      >
                        <Mic size={16} />
                        <span className="hidden sm:inline">Voice</span>
                      </button>
                    )}
                  </form>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
