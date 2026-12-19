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

const STYLES: Record<BadgeVariant, string> = {
  active:    'bg-emerald-50 text-emerald-700 border-emerald-200',
  approved:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  paid:      'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending:   'bg-amber-50 text-amber-800 border-amber-200',
  partial:   'bg-amber-50 text-amber-800 border-amber-200',
  due:       'bg-red-50 text-red-700 border-red-200',
  rejected:  'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
  waived:    'bg-sky-50 text-sky-700 border-sky-200',
  inactive:  'bg-slate-100 text-slate-600 border-slate-200',
};

export function Badge({
  variant,
  children,
}: {
  variant: BadgeVariant;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center h-5 px-2 text-[11px] font-medium rounded-full border leading-none whitespace-nowrap ${STYLES[variant]}`}
    >
      {children}
    </span>
  );
}
