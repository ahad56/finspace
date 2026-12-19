'use client';

import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function Card({
  children,
  className = '',
  hover = false,
}: {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return (
    <div
      className={`bg-white border border-slate-200/90 rounded-2xl shadow-sm ${
        hover
          ? 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-[#0B5ED7]/30 active:scale-[0.99]'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon,
  accent = 'navy',
}: {
  label: string;
  value: string;
  subtext?: string;
  icon: React.ReactNode;
  accent?: 'navy' | 'blue' | 'cyan' | 'danger' | 'success';
}) {
  const iconStyles = {
    navy: 'bg-[#0A2259]/8 text-[#0A2259]',
    blue: 'bg-blue-50 text-[#0B5ED7]',
    cyan: 'bg-sky-50 text-[#00A8E8]',
    danger: 'bg-red-50 text-red-600',
    success: 'bg-emerald-50 text-emerald-700',
  }[accent];

  return (
    <Card hover className="p-4 group">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {label}
          </p>
          <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums truncate">
            {value}
          </p>
          {subtext && <p className="text-xs text-slate-500 mt-1 truncate">{subtext}</p>}
        </div>
        <div className={`p-2.5 rounded-xl shrink-0 transition-transform duration-200 group-hover:scale-105 ${iconStyles}`}>
          {icon}
        </div>
      </div>
    </Card>
  );
}

export function ProgressBar({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  label?: string;
}) {
  const [width, setWidth] = useState(0);
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;

  useEffect(() => {
    const id = requestAnimationFrame(() => setWidth(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);

  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600">{label}</span>
          <span className="font-bold text-[#0A2259] tabular-nums">{pct}%</span>
        </div>
      )}
      <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-[#0A2259] rounded-full transition-all duration-700 ease-out"
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

export function RingGauge({
  percent,
  label,
  sublabel,
  color = '#0B5ED7',
}: {
  percent: number;
  label: string;
  sublabel: string;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const [animated, setAnimated] = useState(0);
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (animated / 100) * circumference;

  useEffect(() => {
    const t = setTimeout(() => setAnimated(clamped), 80);
    return () => clearTimeout(t);
  }, [clamped]);

  return (
    <div className="flex items-center gap-3.5 p-3 rounded-xl bg-slate-50/80 border border-slate-200/70">
      <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
        <svg className="h-20 w-20 -rotate-90" viewBox="0 0 76 76">
          <circle
            cx="38"
            cy="38"
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="7"
          />
          <circle
            cx="38"
            cy="38"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <span className="absolute text-sm font-bold text-[#0A2259] tabular-nums">
          {clamped}%
        </span>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold text-slate-900 truncate">{label}</p>
        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{sublabel}</p>
      </div>
    </div>
  );
}

export function BarMiniChart({
  bars,
}: {
  bars: { label: string; value: number; highlight?: boolean }[];
}) {
  const maxVal = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className="grid grid-cols-6 gap-2 items-end h-28 pt-3 px-1">
      {bars.map((b, idx) => {
        const hPct = b.value > 0 ? Math.max(18, Math.round((b.value / maxVal) * 100)) : 8;
        return (
          <div key={b.label} className="flex flex-col items-center gap-1.5 h-full justify-end">
            <span className="text-[10px] font-bold text-slate-500 tabular-nums">
              {b.value}
            </span>
            <div className="w-full max-w-[26px] flex-1 flex items-end bg-slate-100/80 rounded-t-md overflow-hidden">
              <div
                style={{
                  height: `${hPct}%`,
                  animationDelay: `${idx * 65}ms`,
                }}
                className={`w-full rounded-t-md animate-fs-bar ${
                  b.highlight
                    ? 'bg-[#00A8E8]'
                    : b.value > 0
                    ? 'bg-[#0A2259]'
                    : 'bg-slate-200'
                }`}
              />
            </div>
            <span className="text-[10px] font-semibold text-slate-600">{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function CollapsibleSection({
  title,
  subtitle,
  defaultOpen = false,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-slate-50/80 transition-colors"
      >
        <div>
          <h3 className="text-sm font-bold text-[#0A2259]">{title}</h3>
          {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
        </div>
        <span
          className={`p-1.5 rounded-lg bg-slate-100 text-slate-600 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        >
          <ChevronDown size={16} />
        </span>
      </button>
      {open && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-100 animate-fs-in">
          {children}
        </div>
      )}
    </Card>
  );
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div className={`animate-pulse bg-slate-200/80 rounded-xl ${className}`} />;
}

export function EmptyState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="py-8 px-4 text-center flex flex-col items-center justify-center">
      <div className="h-11 w-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mb-2.5">
        {icon}
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-xs">{description}</p>
    </div>
  );
}
