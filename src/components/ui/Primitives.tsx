import React from 'react';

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
      className={`bg-white border border-slate-200/90 rounded-xl shadow-sm ${
        hover ? 'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300' : ''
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
    <Card hover className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            {label}
          </p>
          <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums truncate">
            {value}
          </p>
          {subtext && <p className="text-xs text-slate-500 mt-1 truncate">{subtext}</p>}
        </div>
        <div className={`p-2 rounded-lg shrink-0 ${iconStyles}`}>{icon}</div>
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
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600">{label}</span>
          <span className="font-semibold text-[#0A2259] tabular-nums">{pct}%</span>
        </div>
      )}
      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-[#0A2259] rounded-full transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <div className={`animate-pulse bg-slate-200/80 rounded-lg ${className}`} />;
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
    <div className="py-10 px-4 text-center flex flex-col items-center justify-center">
      <div className="h-11 w-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
        {icon}
      </div>
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-xs">{description}</p>
    </div>
  );
}
