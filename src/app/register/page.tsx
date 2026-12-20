'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { DEPARTMENT_OPTIONS, YEAR_SEMESTER_OPTIONS } from '@/lib/academic-options';

export default function RegisterPage() {
  const [form, setForm] = useState({
    fullName: '',
    studentId: '',
    email: '',
    mobile: '',
    password: '',
    departmentId: DEPARTMENT_OPTIONS[0].id,
    currentSemesterId: YEAR_SEMESTER_OPTIONS[0].id,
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
        body: JSON.stringify({
          ...form,
          academicYear: new Date().getFullYear().toString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      setMsg({ type: 'ok', text: data.message });
    } catch (err: unknown) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Registration failed' });
    } finally {
      setBusy(false);
    }
  };

  const setField = (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <div className="min-h-screen fs-grid-bg flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200/90 rounded-2xl shadow-md overflow-hidden animate-fs-in">
        <div className="h-1.5 w-full bg-[#0A2259]" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-col items-center mb-5">
            <img src="/brand/finspace-logo-full.png" alt="FinSpace" className="h-16 w-auto object-contain mb-2" />
            <h1 className="text-base font-bold text-[#0A2259]">FinSpace Student Registration</h1>
            <p className="text-xs text-slate-500">Create your unified academic &amp; Tour Fund account</p>
          </div>

          {msg && (
            <div className={`mb-4 p-3 rounded-xl text-xs font-medium border ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
              {msg.text}
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
              <input required value={form.fullName} onChange={setField('fullName')} placeholder="Your full name" className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Student ID</label>
              <input required value={form.studentId} onChange={setField('studentId')} placeholder="e.g. 2026101" className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
              <input required value={form.mobile} onChange={setField('mobile')} placeholder="01XXXXXXXXX" className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
              <input type="email" required value={form.email} onChange={setField('email')} placeholder="student@university.edu" className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
              <select value={form.departmentId} onChange={setField('departmentId')} className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl">
                {DEPARTMENT_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Year &amp; Semester</label>
              <select value={form.currentSemesterId} onChange={setField('currentSemesterId')} className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl">
                {YEAR_SEMESTER_OPTIONS.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input type="password" minLength={6} required value={form.password} onChange={setField('password')} placeholder="Minimum 6 characters" className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <button type="submit" disabled={busy} className="sm:col-span-2 py-2.5 rounded-xl bg-[#0A2259] hover:bg-[#11327A] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
              <span>{busy ? 'Creating Account...' : 'Submit Registration'}</span>
              {!busy && <ArrowRight size={15} />}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-600">
            Already registered? <Link href="/login" className="text-[#0B5ED7] font-semibold hover:underline">Sign In</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
