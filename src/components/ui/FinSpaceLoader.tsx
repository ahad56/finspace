'use client';

import React, { useEffect, useState } from 'react';

export function FinSpaceLoader({
  label = 'Opening FinSpace...',
}: {
  label?: string;
}) {
  const [slowNet, setSlowNet] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSlowNet(true), 2500);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center p-6 bg-[#F5F9F8] dark:bg-[#060D0C] animate-fs-in">
      <div className="flex flex-col items-center space-y-5 max-w-xs w-full text-center">
        {/* Animated Orbital Ring around Official FinSpace Emblem */}
        <div className="relative h-24 w-24 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-[#0D7366]/15 dark:bg-teal-400/15 animate-pulse" />
          <div
            className="absolute inset-0 rounded-full border-[3px] border-transparent border-t-[#0D7366] border-r-[#14B8A6] animate-spin"
            style={{ animationDuration: '1.1s' }}
          />
          <div className="h-16 w-16 rounded-2xl bg-white dark:bg-[#0C1715] border border-slate-200 dark:border-teal-500/25 shadow-md flex items-center justify-center p-2.5">
            <img
              src="/brand/finspace-emblem.png"
              alt="FinSpace"
              className="h-full w-full object-contain"
            />
          </div>
        </div>

        {/* Brand Wordmark */}
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            FinSpace
          </h2>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#0D7366] dark:text-teal-300">
            Learn • Manage • Grow
          </p>
        </div>

        {/* Animated Shimmer Progress Track */}
        <div className="w-48 h-1.5 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden relative">
          <div
            className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-[#0B6157] via-[#14B8A6] to-[#0B6157] animate-fs-sheen"
          />
        </div>

        {/* Dynamic Status Text */}
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {slowNet ? 'Network is a bit slow — connecting securely...' : label}
        </p>
      </div>
    </div>
  );
}
