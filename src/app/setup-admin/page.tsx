'use client';

import React, { useState } from 'react';
import Link from 'next/link';

export default function SetupAdminPage() {
  const [form, setForm] = useState({
    setupSecret: '',
    fullName: '',
    studentId: 'ADMIN-01',
    email: '',
    mobile: '',
    password: '',
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Setup failed');
      setMsg({ ok: true, text: data.message });
    } catch (err: unknown) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Setup failed' });
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((p) => ({ ...p, [k]: e.target.value }));

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col items-center mb-5">
          <img src="/brand/finspace-logo-full.png" alt="FinSpace" className="h-16 w-auto object-contain mb-2" />
          <h1 className="text-base font-semibold text-[#0A2259]">FinSpace First Admin Setup</h1>
          <p className="text-xs text-slate-500 text-center">One-time initialization using your server CRON_SECRET</p>
        </div>

        {msg && (
          <div className={`mb-4 p-3 rounded-lg text-xs border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
            {msg.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input type="password" required placeholder="Server CRON_SECRET" value={form.setupSecret} onChange={set('setupSecret')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input required placeholder="Full Name" value={form.fullName} onChange={set('fullName')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input required placeholder="Admin ID (e.g. ADMIN-01)" value={form.studentId} onChange={set('studentId')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input type="email" required placeholder="Admin Email" value={form.email} onChange={set('email')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input placeholder="Mobile Number" value={form.mobile} onChange={set('mobile')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <input type="password" minLength={6} required placeholder="Password (min 6 chars)" value={form.password} onChange={set('password')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <button disabled={busy} className="w-full py-2.5 rounded-lg bg-[#0A2259] text-white text-sm font-medium disabled:opacity-60">
            {busy ? 'Creating Admin...' : 'Initialize Super Admin'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs">
          <Link href="/login" className="text-[#0B5ED7] hover:underline">Go to Login</Link>
        </p>
      </div>
    </div>
  );
}
