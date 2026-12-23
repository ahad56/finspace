'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Hand,
  ImagePlus,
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
  ZoomIn,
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
  photoURL?: string;
  isAnonAlias?: boolean;
}

interface MaterialShareRef {
  id: string;
  title: string;
  courseId: string;
  externalUrl: string;
}

interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderStudentId: string;
  senderRole: string;
  isAnonymous?: boolean;
  text: string;
  audioData?: string;
  durationSec?: number;
  waveform?: number[];
  imageData?: string;
  materialRef?: MaterialShareRef | null;
  replyTo?: { id: string; senderName: string; preview: string } | null;
  reactions?: Record<string, string[]>;
  createdAtMs: number;
  roomId?: string;
  threadId?: string;
}

interface HandRaiseItem {
  id: string;
  messageId: string;
  roomId: string;
  questionPreview: string;
  questionSenderUid: string;
  isAnonymousQuestion: boolean;
  helperUid: string;
  helperName: string;
  helperStudentId: string;
  status: 'pending' | 'accepted' | 'declined';
  threadId: string;
  createdAtMs: number;
}

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🔥', '👍', '🎉', '👏', '📚', '💡', '💯'];
const REACTION_CHOICES = ['👍', '❤️', '😂', '🔥', '👏'];
const MAX_VOICE_SEC = 25;

function compressChatImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 640;
        const scale = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', 0.76);
        URL.revokeObjectURL(url);
        if (out.length > 340000) {
          reject(new Error('Image too large after compression. Try another photo.'));
          return;
        }
        resolve(out);
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read image'));
    };
    img.src = url;
  });
}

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
  const bars =
    waveform && waveform.length > 0
      ? waveform
      : [30, 55, 75, 45, 85, 60, 40, 70, 90, 50, 35, 65, 80, 45, 30];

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
          isMine ? 'bg-white/25 text-white' : 'bg-[#0D7366] text-white'
        }`}
      >
        {playing ? <Pause size={14} /> : <Play size={14} className="ml-0.5" />}
      </button>
      <div className="flex items-center gap-[3px] flex-1 h-7">
        {bars.map((val, idx) => {
          const active = (idx / bars.length) * 100 <= progress;
          return (
            <span
              key={idx}
              style={{ height: `${Math.max(22, val)}%` }}
              className={`w-1 rounded-full ${playing ? 'animate-pulse' : ''} ${
                isMine
                  ? active ? 'bg-white' : 'bg-white/40'
                  : active ? 'bg-[#0D7366]' : 'bg-slate-300 dark:bg-white/25'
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

  const [materials, setMaterials] = useState<MaterialShareRef[]>([]);
  const [showMaterialPicker, setShowMaterialPicker] = useState(false);

  const [isAnonymous, setIsAnonymous] = useState(false);
  const [text, setText] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const [reactTargetId, setReactTargetId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ id: string; senderName: string; preview: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const [incomingRaises, setIncomingRaises] = useState<HandRaiseItem[]>([]);
  const [myRaises, setMyRaises] = useState<HandRaiseItem[]>([]);

  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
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
      const [peerRes, matSnap] = await Promise.allSettled([
        fetch('/api/messages/peers', { headers: { Authorization: `Bearer ${token}` } }),
        getDocs(query(collection(db, 'materials'), where('semesterId', '==', profile.currentSemesterId))),
      ]);
      if (peerRes.status === 'fulfilled' && peerRes.value.ok) {
        const data = await peerRes.value.json();
        setPeers(data.peers ?? []);
      }
      if (matSnap.status === 'fulfilled') {
        setMaterials(
          matSnap.value.docs.map((d) => ({
            id: d.id,
            title: String(d.data().title ?? ''),
            courseId: String(d.data().courseId ?? ''),
            externalUrl: String(d.data().externalUrl ?? ''),
          }))
        );
      }
    })();
  }, [firebaseUser, profile]);

  const peerMap = useMemo(() => {
    const map: Record<string, PeerUser> = {};
    peers.forEach((p) => {
      map[p.uid] = p;
    });
    return map;
  }, [peers]);

  const activeRoomId = groupRoom === 'ALL' ? 'ALL' : profile?.currentSemesterId || 'Y1-S1';

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    const q = query(collection(db, 'group_messages'), where('roomId', '==', activeRoomId));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
        list.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
        setGroupMsgs(list.slice(-100));
      },
      (err) => setErrMsg(err.message)
    );
  }, [firebaseUser, profile, activeRoomId]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    const q = query(collection(db, 'dm_messages'), where('participants', 'array-contains', firebaseUser.uid));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }));
        list.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
        setAllDmMsgs(list);
      },
      (err) => setErrMsg(err.message)
    );
  }, [firebaseUser, profile]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    const qIn = query(collection(db, 'hand_raises'), where('questionSenderUid', '==', firebaseUser.uid));
    const qOut = query(collection(db, 'hand_raises'), where('helperUid', '==', firebaseUser.uid));

    const unsub1 = onSnapshot(qIn, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HandRaiseItem, 'id'>) }));
      list.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      setIncomingRaises(list);
    });
    const unsub2 = onSnapshot(qOut, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HandRaiseItem, 'id'>) }));
      list.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
      setMyRaises(list);
    });

    return () => {
      unsub1();
      unsub2();
    };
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

  const dispatchPayload = async (payload: {
    text: string;
    audioData?: string;
    durationSec?: number;
    waveform?: number[];
    imageData?: string;
    materialRef?: MaterialShareRef;
  }) => {
    if (!firebaseUser || !profile) return;
    setSending(true);
    setErrMsg('');
    try {
      const anonActive = mode === 'group' && isAnonymous;
      const base = {
        senderUid: firebaseUser.uid,
        senderName: anonActive ? 'Anonymous' : profile.fullName,
        senderStudentId: anonActive ? 'HIDDEN' : profile.studentId,
        senderRole: anonActive ? 'anonymous' : profile.role,
        isAnonymous: anonActive,
        text: payload.text,
        ...(payload.audioData ? { audioData: payload.audioData, durationSec: payload.durationSec, waveform: payload.waveform } : {}),
        ...(payload.imageData ? { imageData: payload.imageData } : {}),
        ...(payload.materialRef ? { materialRef: payload.materialRef } : {}),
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
          isAnonymous: false,
          senderName: profile.fullName,
          senderStudentId: profile.studentId,
          senderRole: profile.role,
          threadId: activeThreadId,
          participants: [firebaseUser.uid, activePeer.uid],
        });
      }
      setReplyTo(null);
      setShowEmojis(false);
      setShowMaterialPicker(false);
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

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSending(true);
    setErrMsg('');
    try {
      const imageData = await compressChatImage(file);
      await dispatchPayload({ text: '', imageData });
    } catch (err: unknown) {
      setErrMsg(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setSending(false);
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const handleRaiseHand = async (m: ChatMessage) => {
    if (!firebaseUser || !profile || m.senderUid === firebaseUser.uid) return;
    const already = myRaises.some((r) => r.messageId === m.id && r.status !== 'declined');
    if (already) return;
    await addDoc(collection(db, 'hand_raises'), {
      messageId: m.id,
      roomId: activeRoomId,
      questionPreview: m.audioData ? 'Voice Question' : m.imageData ? 'Image Question' : m.text.slice(0, 60),
      questionSenderUid: m.senderUid,
      isAnonymousQuestion: Boolean(m.isAnonymous),
      helperUid: firebaseUser.uid,
      helperName: profile.fullName,
      helperStudentId: profile.studentId,
      status: 'pending',
      threadId: '',
      createdAtMs: Date.now(),
    });
  };

  const handleAcceptHandRaise = async (hr: HandRaiseItem) => {
    if (!firebaseUser || !profile) return;
    const threadId = [hr.questionSenderUid, hr.helperUid].sort().join('_');

    await updateDoc(doc(db, 'hand_raises', hr.id), { status: 'accepted', threadId });

    await addDoc(collection(db, 'dm_messages'), {
      threadId,
      participants: [hr.questionSenderUid, hr.helperUid],
      senderUid: firebaseUser.uid,
      senderName: hr.isAnonymousQuestion ? 'Anonymous Asker' : profile.fullName,
      senderStudentId: hr.isAnonymousQuestion ? 'HIDDEN' : profile.studentId,
      senderRole: hr.isAnonymousQuestion ? 'anonymous' : profile.role,
      text: `✋ Hand raise accepted! Discussing: "${hr.questionPreview}"`,
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });

    const helperPeer = peers.find((p) => p.uid === hr.helperUid) ?? {
      uid: hr.helperUid,
      fullName: hr.helperName,
      studentId: hr.helperStudentId,
      role: 'student',
      departmentId: '',
      currentSemesterId: '',
    };
    setActivePeer(helperPeer);
    setMode('direct');
  };

  const handleDeclineHandRaise = async (hr: HandRaiseItem) => {
    await updateDoc(doc(db, 'hand_raises', hr.id), { status: 'declined' });
  };

  const openAcceptedHelperDm = (hr: HandRaiseItem) => {
    const askerPeer: PeerUser = hr.isAnonymousQuestion
      ? {
          uid: hr.questionSenderUid,
          fullName: 'Anonymous Asker',
          studentId: 'HIDDEN',
          role: 'anonymous',
          departmentId: '',
          currentSemesterId: '',
          isAnonAlias: true,
        }
      : peers.find((p) => p.uid === hr.questionSenderUid) ?? {
          uid: hr.questionSenderUid,
          fullName: 'Classmate',
          studentId: '',
          role: 'student',
          departmentId: '',
          currentSemesterId: '',
        };
    setActivePeer(askerPeer);
    setMode('direct');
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
      setErrMsg('Voice recording not supported on this browser.');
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
        if (elapsed >= MAX_VOICE_SEC) stopAndSendVoice(elapsed);
      }, 1000);
    } catch {
      setErrMsg('Microphone access denied.');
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
          setErrMsg('Voice note too large. Keep it under 20 seconds.');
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
    const updatedUsers = exists ? users.filter((u) => u !== firebaseUser.uid) : [...users, firebaseUser.uid];
    if (updatedUsers.length === 0) delete currentMap[emoji];
    else currentMap[emoji] = updatedUsers;
    setReactTargetId(null);
    await updateDoc(doc(db, col, msg.id), { reactions: currentMap });
  };

  const deleteMsg = async (msgId: string) => {
    const col = mode === 'group' ? 'group_messages' : 'dm_messages';
    await deleteDoc(doc(db, col, msgId));
  };

  const renderUserAvatar = (
    photoURL: string | undefined,
    fallbackName: string,
    isAnon = false,
    sizeClass = 'h-8 w-8'
  ) => {
    if (isAnon) {
      return (
        <span className={`${sizeClass} rounded-full bg-[#0D7366]/15 text-[#0D7366] flex items-center justify-center shrink-0`}>
          <EyeOff size={14} />
        </span>
      );
    }
    if (photoURL) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewImage(photoURL);
          }}
          className={`${sizeClass} rounded-full overflow-hidden shrink-0 border border-slate-200 dark:border-white/20 focus:outline-none`}
          title="View profile photo"
        >
          <img src={photoURL} alt={fallbackName} className="h-full w-full object-cover" />
        </button>
      );
    }
    return (
      <span className={`${sizeClass} rounded-full bg-[#0A2259] text-white text-[11px] font-bold flex items-center justify-center shrink-0`}>
        {fallbackName.slice(0, 2).toUpperCase()}
      </span>
    );
  };

  const pendingIncoming = incomingRaises.filter((r) => r.status === 'pending');
  const acceptedOutgoing = myRaises.filter((r) => r.status === 'accepted');

  const filteredPeers = peers.filter(
    (p) =>
      p.fullName.toLowerCase().includes(peerSearch.toLowerCase()) ||
      p.studentId.toLowerCase().includes(peerSearch.toLowerCase())
  );

  return (
    <AppShell title="Messages">
      <div className="space-y-3.5">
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
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                  groupRoom === 'semester' ? 'bg-[#0B5ED7] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                My Semester Group
              </button>
              <button
                onClick={() => setGroupRoom('ALL')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border ${
                  groupRoom === 'ALL' ? 'bg-[#0B5ED7] text-white border-transparent' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                All FinSpace Lounge
              </button>
            </div>
          )}
        </div>

        {pendingIncoming.length > 0 && (
          <Card className="p-3 border-l-4 border-[#0D7366] space-y-2 animate-fs-in">
            <p className="text-xs font-bold text-[#0D7366] flex items-center gap-1.5">
              <Hand size={14} /> Someone raised a hand to help with your question!
            </p>
            {pendingIncoming.slice(0, 3).map((hr) => (
              <div key={hr.id} className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">
                    {hr.helperName} <span className="text-slate-500 font-normal">({hr.helperStudentId})</span>
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">Re: &ldquo;{hr.questionPreview}&rdquo;</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button onClick={() => handleAcceptHandRaise(hr)} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold">
                    Accept &amp; Open DM
                  </button>
                  <button onClick={() => handleDeclineHandRaise(hr)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600">
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </Card>
        )}

        {acceptedOutgoing.length > 0 && mode === 'group' && (
          <Card className="p-3 border-l-4 border-emerald-500 flex flex-wrap items-center justify-between gap-2 animate-fs-in">
            <div className="text-xs">
              <strong className="text-emerald-700 dark:text-emerald-300">✋ Hand Raise Accepted!</strong>
              <span className="text-slate-600 ml-1.5">You can now chat directly about &ldquo;{acceptedOutgoing[0].questionPreview}&rdquo;.</span>
            </div>
            <button onClick={() => openAcceptedHelperDm(acceptedOutgoing[0])} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
              Enter Direct Chat →
            </button>
          </Card>
        )}

        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {errMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Peers List with Live Profile Photos */}
          {mode === 'direct' && (
            <Card className={`lg:col-span-4 p-3 space-y-3 h-[68vh] flex flex-col ${activePeer ? 'hidden lg:flex' : 'flex'}`}>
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
                    <div
                      key={p.uid}
                      onClick={() => setActivePeer(p)}
                      className={`w-full text-left p-3 flex items-center justify-between gap-2 rounded-xl transition-colors cursor-pointer ${
                        activePeer?.uid === p.uid ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {renderUserAvatar(p.photoURL, p.fullName, false, 'h-9 w-9')}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0A2259] truncate">{p.fullName}</p>
                          <p className="text-[11px] text-slate-500 truncate">{p.studentId} • {p.currentSemesterId}</p>
                        </div>
                      </div>
                      <Badge variant={p.role === 'super_admin' ? 'active' : 'inactive'}>
                        {p.role === 'super_admin' ? 'ADMIN' : p.role === 'shareholder' ? 'STAFF' : 'STUDENT'}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}

          {/* Chat Window */}
          <Card className={`${mode === 'direct' ? 'lg:col-span-8' : 'lg:col-span-12'} flex flex-col h-[68vh] overflow-hidden ${mode === 'direct' && !activePeer ? 'hidden lg:flex' : 'flex'}`}>
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {mode === 'direct' && activePeer && (
                  <>
                    <button onClick={() => setActivePeer(null)} className="lg:hidden p-1.5 rounded-lg bg-slate-100 text-slate-700">
                      <ArrowLeft size={16} />
                    </button>
                    {renderUserAvatar(activePeer.photoURL, activePeer.fullName, activePeer.isAnonAlias, 'h-8 w-8')}
                  </>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#0A2259] truncate">
                    {mode === 'group'
                      ? groupRoom === 'ALL'
                        ? 'All FinSpace Lounge'
                        : `${getSemesterLabel(profile?.currentSemesterId)} Group`
                      : activePeer
                      ? `${activePeer.fullName}${activePeer.studentId && activePeer.studentId !== 'HIDDEN' ? ` (${activePeer.studentId})` : ''}`
                      : 'Select someone to start chatting'}
                  </h2>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Text • Voice • Photos • Study Materials
                  </p>
                </div>
              </div>
              <Badge variant="paid">LIVE</Badge>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5">
              {mode === 'direct' && !activePeer ? (
                <EmptyState icon={<MessageCircle size={20} />} title="Direct Messaging" description="Pick a classmate or accept a Hand Raise to chat privately." />
              ) : currentMessages.length === 0 ? (
                <EmptyState icon={<MessageCircle size={20} />} title="Start the conversation" description="Send text, voice notes, photos, materials, or post anonymously!" />
              ) : (
                currentMessages.map((m) => {
                  const isMine = m.senderUid === firebaseUser?.uid;
                  const canDelete = isMine || profile?.role === 'super_admin';
                  const timeStr = m.createdAtMs
                    ? new Date(m.createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    : '';
                  const reactionEntries = Object.entries(m.reactions ?? {}).filter(([, list]) => list.length > 0);
                  const myRaised = myRaises.find((r) => r.messageId === m.id);
                  const senderPhoto = m.isAnonymous
                    ? undefined
                    : isMine
                    ? profile?.photoURL
                    : peerMap[m.senderUid]?.photoURL;

                  return (
                    <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} animate-fs-in group`}>
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        {!isMine && renderUserAvatar(senderPhoto, m.senderName, Boolean(m.isAnonymous), 'h-5 w-5')}
                        {m.isAnonymous ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D7366]">
                            {isMine ? 'You (Anonymous)' : 'Anonymous Member'}
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-600">
                            {isMine ? 'You' : `${m.senderName} (${m.senderStudentId})`}
                          </span>
                        )}
                        {!m.isAnonymous && m.senderRole === 'super_admin' && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600">ADMIN</span>
                        )}
                        <span className="text-[10px] text-slate-400">{timeStr}</span>
                        {isMine && renderUserAvatar(senderPhoto, m.senderName, Boolean(m.isAnonymous), 'h-5 w-5')}
                      </div>

                      <div className="flex items-end gap-1.5 max-w-[88%] sm:max-w-[74%]">
                        {isMine && (
                          <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button onClick={() => setReactTargetId(reactTargetId === m.id ? null : m.id)} className="p-1 text-slate-400 hover:text-[#0D7366]"><Smile size={13} /></button>
                            <button onClick={() => setReplyTo({ id: m.id, senderName: m.isAnonymous ? 'Anonymous' : m.senderName, preview: m.audioData ? '🎙️ Voice Note' : m.imageData ? '🖼️ Photo' : m.materialRef ? `📚 ${m.materialRef.title}` : m.text.slice(0, 45) })} className="p-1 text-slate-400 hover:text-[#0D7366]"><Reply size={13} /></button>
                            {canDelete && <button onClick={() => deleteMsg(m.id)} className="p-1 text-slate-400 hover:text-red-500"><Trash2 size={13} /></button>}
                          </div>
                        )}

                        <div
                          className={`px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm space-y-2 ${
                            isMine
                              ? 'bg-[#0A2259] text-white rounded-br-sm shadow-sm'
                              : m.isAnonymous
                              ? 'bg-violet-50 border border-violet-200 text-slate-900 rounded-bl-sm'
                              : 'bg-slate-100 text-slate-900 rounded-bl-sm'
                          }`}
                        >
                          {m.replyTo && (
                            <div className={`px-2.5 py-1.5 rounded-lg text-[11px] border-l-2 ${isMine ? 'bg-white/15 border-white/60 text-white/90' : 'bg-white/80 border-[#0D7366] text-slate-600'}`}>
                              <span className="font-bold block">{m.replyTo.senderName}</span>
                              <span className="truncate block">{m.replyTo.preview}</span>
                            </div>
                          )}

                          {m.audioData && <VoiceNotePlayer src={m.audioData} durationSec={m.durationSec} waveform={m.waveform} isMine={isMine} />}

                          {m.imageData && (
                            <button
                              type="button"
                              onClick={() => setPreviewImage(m.imageData!)}
                              className="relative block group/img rounded-xl overflow-hidden focus:outline-none"
                              aria-label="Open full photo"
                            >
                              <img
                                src={m.imageData}
                                alt="Shared photo"
                                className="rounded-xl max-h-56 w-auto object-cover border border-white/20 transition-transform duration-200 group-hover/img:scale-[1.02]"
                              />
                              <span className="absolute bottom-2 right-2 px-2 py-1 rounded-full bg-black/60 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                                <ZoomIn size={11} /> Tap to view
                              </span>
                            </button>
                          )}

                          {m.materialRef && (
                            <a
                              href={m.materialRef.externalUrl}
                              target="_blank"
                              rel="noreferrer"
                              className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${
                                isMine ? 'bg-white/15 border-white/25 text-white' : 'bg-white border-slate-200 text-slate-900'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText size={16} className="shrink-0" />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold truncate">{m.materialRef.title}</p>
                                  <p className="text-[10px] opacity-80">{m.materialRef.courseId}</p>
                                </div>
                              </div>
                              <ExternalLink size={13} className="shrink-0" />
                            </a>
                          )}

                          {m.text && <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>}

                          {mode === 'group' && !isMine && (
                            <div className="pt-1">
                              {myRaised ? (
                                myRaised.status === 'accepted' ? (
                                  <button
                                    type="button"
                                    onClick={() => openAcceptedHelperDm(myRaised)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold"
                                  >
                                    ✓ Accepted • Open DM →
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                    ✋ Hand Raised ({myRaised.status})
                                  </span>
                                )
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleRaiseHand(m)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#101F1C] border border-slate-200 text-[10px] font-bold text-[#0D7366]"
                                >
                                  <Hand size={11} /> Raise Hand to Answer
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {!isMine && (
                          <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                            <button onClick={() => setReactTargetId(reactTargetId === m.id ? null : m.id)} className="p-1 text-slate-400 hover:text-[#0D7366]"><Smile size={13} /></button>
                            <button onClick={() => setReplyTo({ id: m.id, senderName: m.isAnonymous ? 'Anonymous' : m.senderName, preview: m.audioData ? '🎙️ Voice Note' : m.imageData ? '🖼️ Photo' : m.materialRef ? `📚 ${m.materialRef.title}` : m.text.slice(0, 45) })} className="p-1 text-slate-400 hover:text-[#0D7366]"><Reply size={13} /></button>
                            {canDelete && <button onClick={() => deleteMsg(m.id)} className="p-1 text-slate-400 hover:text-red-500"><Trash2 size={13} /></button>}
                          </div>
                        )}
                      </div>

                      {reactTargetId === m.id && (
                        <div className="mt-1 px-2 py-1 rounded-full bg-white border border-slate-200 shadow-md flex items-center gap-1.5 animate-fs-in">
                          {REACTION_CHOICES.map((em) => (
                            <button key={em} type="button" onClick={() => toggleReaction(m, em)} className="text-sm hover:scale-125 transition-transform px-0.5">
                              {em}
                            </button>
                          ))}
                        </div>
                      )}

                      {reactionEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1 px-1">
                          {reactionEntries.map(([em, users]) => {
                            const iReacted = firebaseUser ? users.includes(firebaseUser.uid) : false;
                            return (
                              <button
                                key={em}
                                type="button"
                                onClick={() => toggleReaction(m, em)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                                  iReacted ? 'bg-violet-100 border-violet-300 text-[#0D7366]' : 'bg-slate-50 border-slate-200 text-slate-600'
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

            {(mode === 'group' || activePeer) && (
              <div className="border-t border-slate-100 p-3 space-y-2">
                {mode === 'group' && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAnonymous(!isAnonymous)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
                        isAnonymous ? 'bg-[#0A2259] text-white border-[#0A2259]' : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      <EyeOff size={12} />
                      {isAnonymous ? 'Anonymous Mode: ON' : 'Send Anonymously'}
                    </button>
                    <span className="text-[10px] text-slate-400">Free photo, voice &amp; material sharing</span>
                  </div>
                )}

                {replyTo && (
                  <div className="px-3 py-2 rounded-xl bg-slate-50 border-l-4 border-[#0D7366] flex items-center justify-between gap-2 text-xs animate-fs-in">
                    <div className="min-w-0">
                      <span className="font-bold text-[#0D7366] block">Replying to {replyTo.senderName}</span>
                      <span className="text-slate-500 truncate block">{replyTo.preview}</span>
                    </div>
                    <button onClick={() => setReplyTo(null)} className="p-1 text-slate-400"><X size={14} /></button>
                  </div>
                )}

                {showMaterialPicker && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 max-h-40 overflow-y-auto animate-fs-in">
                    <div className="flex items-center justify-between text-xs font-bold text-[#0A2259]">
                      <span>Share Existing Study Material</span>
                      <button onClick={() => setShowMaterialPicker(false)}><X size={14} /></button>
                    </div>
                    {materials.length === 0 ? (
                      <p className="text-[11px] text-slate-500">No uploaded materials for your semester yet.</p>
                    ) : (
                      materials.map((mat) => (
                        <button
                          key={mat.id}
                          type="button"
                          onClick={() => dispatchPayload({ text: '', materialRef: mat })}
                          className="w-full text-left p-2 rounded-lg bg-white border border-slate-200 text-xs flex items-center justify-between gap-2"
                        >
                          <span className="font-semibold truncate">{mat.title}</span>
                          <span className="text-[10px] text-[#0D7366] shrink-0">{mat.courseId}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {showEmojis && (
                  <div className="flex flex-wrap gap-2 px-2 py-1.5 rounded-xl bg-slate-50 border border-slate-200 animate-fs-in">
                    {QUICK_EMOJIS.map((em) => (
                      <button key={em} type="button" onClick={() => setText((t) => `${t}${em}`)} className="text-lg hover:scale-125 transition-transform">
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {recording ? (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 animate-fs-in">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
                      <span className="text-xs font-bold text-red-600 tabular-nums">
                        Recording 0:{String(recSec).padStart(2, '0')} / 0:{MAX_VOICE_SEC}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={cancelVoiceRecording} className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600"><X size={14} /></button>
                      <button type="button" onClick={() => stopAndSendVoice()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold">
                        <Square size={12} /> Send Voice
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={sendTextMessage} className="flex items-center gap-1.5">
                    <button type="button" onClick={() => setShowEmojis(!showEmojis)} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 shrink-0" aria-label="Emojis"><Smile size={16} /></button>
                    <button type="button" onClick={() => imgInputRef.current?.click()} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 shrink-0" aria-label="Send Photo"><ImagePlus size={16} /></button>
                    <button type="button" onClick={() => setShowMaterialPicker(!showMaterialPicker)} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 shrink-0" aria-label="Share Material"><FileText size={16} /></button>
                    <input ref={imgInputRef} type="file" accept="image/*" onChange={handleImagePick} className="hidden" />

                    <input
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      maxLength={1000}
                      placeholder={isAnonymous ? 'Ask anonymously...' : 'Write a message...'}
                      className="flex-1 min-w-0 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                    />

                    {text.trim() ? (
                      <button type="submit" disabled={sending} className="p-2.5 px-3 rounded-xl bg-[#0A2259] text-white text-xs font-semibold shrink-0 disabled:opacity-50"><Send size={15} /></button>
                    ) : (
                      <button type="button" onClick={startVoiceRecording} className="p-2.5 px-3 rounded-xl bg-[#0A2259] text-white text-xs font-semibold shrink-0" aria-label="Record Voice"><Mic size={16} /></button>
                    )}
                  </form>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>

      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 animate-fs-in"
          onClick={() => setPreviewImage(null)}
        >
          <div className="w-full max-w-2xl flex items-center justify-between gap-2 pb-3" onClick={(e) => e.stopPropagation()}>
            <a
              href={previewImage}
              download={`finspace-photo-${Date.now()}.jpg`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
            >
              <Download size={14} /> Download Photo
            </a>
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="h-9 w-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
              aria-label="Close photo"
            >
              <X size={18} />
            </button>
          </div>
          <img
            src={previewImage}
            alt="Full view"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </AppShell>
  );
}
