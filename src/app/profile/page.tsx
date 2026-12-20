'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { KeyRound, Save, UserCircle } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { auth, db } from '@/lib/firebase-client';
import { getSemesterLabel } from '@/lib/academic-options';

export default function ProfilePage() {
  const { firebaseUser, profile, loading, refreshProfile } = useAuth();
  const router = useRouter();
  const [mobile, setMobile] = useState('');
  const [language, setLanguage] = useState<'en' | 'bn'>('en');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
    if (profile) {
      setMobile(profile.mobile ?? '');
      setLanguage(profile.language ?? 'en');
    }
  }, [loading, firebaseUser, profile, router]);

  if (!profile) return null;

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setMsg('');
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        mobile: mobile.trim(),
        language,
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      setMsg('Profile settings saved.');
    } catch (err: unknown) {
      setMsg(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handlePasswordReset = async () => {
    setMsg('');
    await sendPasswordResetEmail(auth, profile.email);
    setMsg(`Password reset link sent to ${profile.email}.`);
  };

  return (
    <AppShell title="My Profile">
      <Card className="max-w-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-full bg-[#0A2259] text-white flex items-center justify-center">
              <UserCircle size={26} />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0A2259]">{profile.fullName}</h2>
              <p className="text-xs text-slate-500">
                ID: {profile.studentId} • Role: {profile.role.replace('_', ' ')}
              </p>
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
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              {msg}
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
