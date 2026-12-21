'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Camera, KeyRound, Save, Trash2, UserCircle } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { auth, db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';

function compressProfileImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 220;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas not supported'));
          return;
        }

        // Center-crop to square
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        URL.revokeObjectURL(objectUrl);
        if (dataUrl.length > 140000) {
          reject(new Error('Compressed image is still too large. Try another photo.'));
          return;
        }
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read selected image.'));
    };
    img.src = objectUrl;
  });
}

export default function ProfilePage() {
  const { firebaseUser, profile, loading, refreshProfile } = useAuth();
  const { setLang } = useLanguage();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mobile, setMobile] = useState('');
  const [language, setLanguage] = useState<'en' | 'bn'>('en');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile) {
      setMobile(profile.mobile ?? '');
      setLanguage(profile.language ?? 'en');
    }
  }, [loading, firebaseUser, profile, router]);

  if (!profile) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setPhotoBusy(true);
    setMsg(null);
    try {
      const compressedDataUrl = await compressProfileImage(file);
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        photoURL: compressedDataUrl,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      setMsg({ ok: true, text: 'Profile picture updated!' });
    } catch (err: unknown) {
      setMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to upload profile photo.',
      });
    } finally {
      setPhotoBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    if (!firebaseUser) return;
    setPhotoBusy(true);
    setMsg(null);
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        photoURL: '',
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      setMsg({ ok: true, text: 'Profile picture removed.' });
    } catch (err: unknown) {
      setMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Could not remove photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setMsg(null);
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        mobile: mobile.trim(),
        language,
        updatedAt: serverTimestamp(),
      });
      setLang(language);
      await refreshProfile();
      setMsg({ ok: true, text: 'Profile settings saved.' });
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Update failed' });
    }
  };

  const handlePasswordReset = async () => {
    setMsg(null);
    await sendPasswordResetEmail(auth, profile.email);
    setMsg({ ok: true, text: `Password reset link sent to ${profile.email}.` });
  };

  return (
    <AppShell title="My Profile">
      <Card className="max-w-xl p-5 sm:p-6 space-y-5">
        {/* Avatar + Identity Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              {profile.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.fullName}
                  className="h-16 w-16 rounded-full object-cover border-2 border-[#6D4AFF]/40 shadow-sm"
                />
              ) : (
                <div className="h-16 w-16 rounded-full bg-[#0A2259] text-white flex items-center justify-center">
                  <UserCircle size={34} />
                </div>
              )}

              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-[#6D4AFF] text-white border-2 border-white dark:border-[#111018] flex items-center justify-center shadow-sm active:scale-95 disabled:opacity-50"
                aria-label="Change profile picture"
              >
                <Camera size={13} />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </div>

            <div>
              <h2 className="text-base font-bold text-[#0A2259]">{profile.fullName}</h2>
              <p className="text-xs text-slate-500">
                ID: {profile.studentId} • Role: {profile.role.replace('_', ' ')}
              </p>
              <div className="flex items-center gap-2 mt-1.5">
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] font-semibold text-[#6D4AFF] dark:text-violet-300 hover:underline"
                >
                  {photoBusy ? 'Uploading...' : profile.photoURL ? 'Change Photo' : 'Add Photo'}
                </button>
                {profile.photoURL && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={handleRemovePhoto}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-red-500 hover:underline"
                  >
                    <Trash2 size={11} /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <Badge variant={profile.status as BadgeVariant}>{profile.status.toUpperCase()}</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200/70 p-3.5 rounded-xl">
          <div>
            <span className="text-slate-400 block">Email</span>
            <strong className="text-slate-800">{profile.email}</strong>
          </div>
          <div>
            <span className="text-slate-400 block">Department</span>
            <strong className="text-slate-800">{profile.departmentId}</strong>
          </div>
          <div className="sm:col-span-2">
            <span className="text-slate-400 block">Year &amp; Semester</span>
            <strong className="text-slate-800">{getSemesterLabel(profile.currentSemesterId)}</strong>
          </div>
        </div>

        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mobile Number (Editable)
            </label>
            <input
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Preferred Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en' | 'bn')}
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            >
              <option value="en">English</option>
              <option value="bn">বাংলা (Bangla)</option>
            </select>
          </div>
          {msg && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium ${
                msg.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {msg.text}
            </div>
          )}
          <div className="flex flex-wrap gap-2.5">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A2259] text-white text-xs font-semibold"
            >
              <Save size={14} /> Save Changes
            </button>
            <button
              type="button"
              onClick={handlePasswordReset}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <KeyRound size={14} /> Reset Password via Email
            </button>
          </div>
        </form>
      </Card>
    </AppShell>
  );
}
