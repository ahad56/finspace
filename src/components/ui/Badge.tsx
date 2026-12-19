import React from 'react';

export type BadgeVariant =
  | 'active'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'paid'
  | 'partial'
  | 'due'
  | 'waived'
  | 'completed'
  | 'cancelled'
  | 'inactive';

const STYLES: Record<BadgeVariant, { pill: string; dot: string }> = {
  active:    { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  approved:  { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  paid:      { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  completed: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80', dot: 'bg-emerald-500' },
  pending:   { pill: 'bg-amber-50 text-amber-800 border-amber-200/80',       dot: 'bg-amber-500' },
  partial:   { pill: 'bg-amber-50 text-amber-800 border-amber-200/80',       dot: 'bg-amber-500' },
  due:       { pill: 'bg-red-50 text-red-700 border-red-200/80',             dot: 'bg-red-500' },
  rejected:  { pill: 'bg-red-50 text-red-700 border-red-200/80',             dot: 'bg-red-500' },
  cancelled: { pill: 'bg-red-50 text-red-700 border-red-200/80',             dot: 'bg-red-500' },
  waived:    { pill: 'bg-sky-50 text-sky-700 border-sky-200/80',             dot: 'bg-sky-500' },
  inactive:  { pill: 'bg-slate-100 text-slate-600 border-slate-200',         dot: 'bg-slate-400' },
};

export function Badge({
  variant,
  children,
}: {
  variant: BadgeVariant;
  children: React.ReactNode;
}) {
  const s = STYLES[variant] ?? STYLES.inactive;
  return (
    <span
      className={`inline-flex items-center gap-1.5 h-5 px-2 text-[11px] font-medium tracking-wide rounded-full border leading-none whitespace-nowrap ${s.pill}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {children}
    </span>
  );
}
