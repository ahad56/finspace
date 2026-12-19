'use client';

import React, { useState } from 'react';
import Link from 'next/link';

export default function RegisterPage() {
  const [form, setForm] = useState({
    fullName: '',
    studentId: '',
    email: '',
    mobile: '',
    password: '',
    departmentId: 'FIN',
    batchId: 'BATCH-01',
    academicYear: '2026',
    currentSemesterId: 'SEM-1',
  });
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/register-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      setMsg({ type: 'ok', text: data.message });
    } catch (err: any) {
      setMsg({ type: 'err', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
        <div className="flex flex-col items-center mb-5">
          <img
            src="/brand/finspace-logo-full.png"
            alt="FinSpace"
            className="h-16 w-auto object-contain mb-2"
          />
          <h1 className="text-base font-semibold text-[#0A2259]">
            FinSpace Student Registration
          </h1>
        </div>

        {msg && (
          <div
            className={`mb-4 p-3 rounded-lg text-xs border ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {msg.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input required value={form.fullName} onChange={set('fullName')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Student ID</label>
            <input required value={form.studentId} onChange={set('studentId')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
            <input required value={form.mobile} onChange={set('mobile')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
            <input type="email" required value={form.email} onChange={set('email')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <input required value={form.departmentId} onChange={set('departmentId')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Batch</label>
            <input required value={form.batchId} onChange={set('batchId')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
            <input required value={form.academicYear} onChange={set('academicYear')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Current Semester</label>
            <input required value={form.currentSemesterId} onChange={set('currentSemesterId')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
            <input type="password" minLength={6} required value={form.password} onChange={set('password')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="sm:col-span-2 py-2.5 rounded-lg bg-[#0A2259] hover:bg-[#11327A] text-white text-sm font-medium disabled:opacity-60"
          >
            {busy ? 'Creating Account...' : 'Submit Registration'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-600">
          Already registered?{' '}
          <Link href="/login" className="text-[#0B5ED7] font-medium hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
