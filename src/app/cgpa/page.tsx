'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Award, BarChart3, Calculator, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, EmptyState, Skeleton } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { getSemesterLabel } from '@/lib/academic-options';

interface PublishedResult {
  id: string;
  semesterId: string;
  gpa: number;
  credits: number;
  remarks: string;
}

function getStanding(cgpa: number, hasData: boolean) {
  if (!hasData) return { label: 'NO RESULTS YET', variant: 'inactive' as const };
  if (cgpa >= 3.75) return { label: 'FIRST CLASS DISTINCTION', variant: 'paid' as const };
  if (cgpa >= 3.25) return { label: 'FIRST CLASS MERIT', variant: 'active' as const };
  if (cgpa >= 3.0) return { label: 'FIRST CLASS', variant: 'waived' as const };
  if (cgpa >= 2.0) return { label: 'GOOD STANDING', variant: 'partial' as const };
  return { label: 'NEEDS IMPROVEMENT', variant: 'due' as const };
}

export default function ResultsPage() {
  const { firebaseUser, profile, loading } = useAuth();
  const router = useRouter();
  const [results, setResults] = useState<PublishedResult[]>([]);
  const [cgpa, setCgpa] = useState(0);
  const [animCgpa, setAnimCgpa] = useState(0);
  const [fetching, setFetching] = useState(true);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    if (!loading && !firebaseUser) router.replace('/login');
  }, [loading, firebaseUser, router]);

  useEffect(() => {
    if (!firebaseUser || profile?.status !== 'active') return;
    (async () => {
      setFetching(true);
      setErrMsg('');
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/results', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load results.');
        }
        setResults(data.results ?? []);
        setCgpa(Number(data.cgpa ?? 0));
      } catch (err: unknown) {
        setErrMsg(err instanceof Error ? err.message : 'Unable to load results.');
      } finally {
        setFetching(false);
      }
    })();
  }, [firebaseUser, profile]);

  useEffect(() => {
    let frame = 0;
    const steps = 26;
    const timer = setInterval(() => {
      frame++;
      const progress = Math.min(1, frame / steps);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimCgpa(cgpa * eased);
      if (frame >= steps) clearInterval(timer);
    }, 18);
    return () => clearInterval(timer);
  }, [cgpa]);

  const standing = getStanding(cgpa, results.length > 0);
  const arcRadius = 76;
  const arcLength = Math.PI * arcRadius;
  const clampedAnim = Math.max(0, Math.min(4, animCgpa));
  const arcOffset = arcLength - (clampedAnim / 4.0) * arcLength;
  const theta = Math.PI * (1 - clampedAnim / 4.0);
  const dotX = 100 + arcRadius * Math.cos(theta);
  const dotY = 100 - arcRadius * Math.sin(theta);

  return (
    <AppShell title="Academic Results">
      <div className="space-y-5">
        {errMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {errMsg}
          </div>
        )}

        <Card className="p-4 flex flex-wrap items-center justify-between gap-2.5 animate-fs-stagger-1">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0A2259]">
              Official Semester Results &amp; CGPA
            </h2>
            <p className="text-xs text-slate-500">
              {profile?.fullName} • ID: {profile?.studentId}
            </p>
          </div>
          <Badge variant={standing.variant}>{standing.label}</Badge>
        </Card>

        {fetching ? (
          <div className="space-y-3"><Skeleton className="h-44" /><Skeleton className="h-32" /></div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fs-stagger-2">
            {/* CGPA Gauge */}
            <Card className="lg:col-span-5 p-5 flex flex-col items-center justify-between space-y-3">
              <div className="w-full flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A2259]">
                  <Sparkles size={14} className="text-[#0D7366]" /> Cumulative CGPA
                </span>
                <span className="text-xs font-semibold text-slate-500">
                  {results.length} Semester(s)
                </span>
              </div>

              <div className="relative w-full max-w-[230px] pt-2">
                <svg viewBox="0 0 200 118" className="w-full overflow-visible">
                  <defs>
                    <linearGradient id="resArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#0D7366" />
                      <stop offset="100%" stopColor="#10B981" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 24 100 A 76 76 0 0 1 176 100"
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-200 dark:text-white/10"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 24 100 A 76 76 0 0 1 176 100"
                    fill="none"
                    stroke="url(#resArcGrad)"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={arcLength}
                    strokeDashoffset={arcOffset}
                  />
                  <circle cx={dotX} cy={dotY} r="6" fill="#FFFFFF" stroke="#0D7366" strokeWidth="3" />
                </svg>
                <div className="absolute inset-x-0 bottom-3 text-center">
                  <p className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                    {animCgpa.toFixed(2)}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500">out of 4.00</p>
                </div>
              </div>
            </Card>

            {/* Semester-by-Semester GPA List */}
            <Card className="lg:col-span-7 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <BarChart3 size={16} className="text-[#0D7366]" />
                <h3 className="text-sm font-bold text-[#0A2259]">Published Semester GPAs</h3>
              </div>

              {results.length === 0 ? (
                <EmptyState
                  icon={<Calculator size={18} />}
                  title="No results published yet"
                  description="Once Admin adds your semester GPA, your results and CGPA will appear here automatically."
                />
              ) : (
                <div className="space-y-2.5">
                  {results.map((r) => (
                    <div
                      key={r.id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <Award size={14} className="text-[#0D7366]" />
                          {getSemesterLabel(r.semesterId)}
                        </p>
                        {r.credits > 0 && (
                          <p className="text-[11px] text-slate-500">Credits: {r.credits}</p>
                        )}
                      </div>
                      <Badge variant={r.gpa >= 3.0 ? 'paid' : 'partial'}>
                        GPA {r.gpa.toFixed(2)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
