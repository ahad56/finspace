'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Eye, EyeOff, Lock, Mail, ArrowRight } from 'lucide-react';
import { auth } from '@/lib/firebase-client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.replace('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen fs-grid-bg flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[410px] bg-white border border-slate-200/90 rounded-2xl shadow-md overflow-hidden animate-fs-in">
        <div className="h-1.5 w-full bg-[#0A2259]" />

        <div className="p-6 sm:p-8">
          <div className="flex flex-col items-center mb-6">
            <img
              src="/brand/finspace-logo-full.png"
              alt="FinSpace"
              className="h-20 w-auto object-contain mb-2"
            />
            <p className="text-xs font-medium text-slate-500 text-center">
              University Academic &amp; Management Platform
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                University Email
              </label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-3 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A2259]/20 focus:border-[#0A2259] transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-3 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A2259]/20 focus:border-[#0A2259] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle Password Visibility"
                >
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0A2259] hover:bg-[#11327A] active:scale-[0.99] text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              <span>{busy ? 'Signing in...' : 'Sign in to FinSpace'}</span>
              {!busy && <ArrowRight size={15} />}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 text-center">
            <p className="text-xs text-slate-600">
              New student?{' '}
              <Link href="/register" className="text-[#0B5ED7] font-semibold hover:underline">
                Create Student Account
              </Link>
            </p>
          </div>
        </div>
      </div>

      <p className="mt-5 text-[11px] text-slate-400">
        FinSpace Unified Student, Shareholder &amp; Admin Portal
      </p>
    </div>
  );
}
