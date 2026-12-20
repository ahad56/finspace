'use client';

import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Calculator,
  ChevronDown,
  GraduationCap,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Primitives';

const GRADING_SCALE = [
  { grade: 'A+', gp: 4.0 },
  { grade: 'A', gp: 3.75 },
  { grade: 'A-', gp: 3.5 },
  { grade: 'B+', gp: 3.25 },
  { grade: 'B', gp: 3.0 },
  { grade: 'B-', gp: 2.75 },
  { grade: 'C+', gp: 2.5 },
  { grade: 'C', gp: 2.25 },
  { grade: 'D', gp: 2.0 },
  { grade: 'F', gp: 0.0 },
];

const EIGHT_SEMESTERS = [
  { id: 'S1', short: 'S1', title: '1st Semester', subtitle: '1st Year 1st Semester' },
  { id: 'S2', short: 'S2', title: '2nd Semester', subtitle: '1st Year 2nd Semester' },
  { id: 'S3', short: 'S3', title: '3rd Semester', subtitle: '2nd Year 1st Semester' },
  { id: 'S4', short: 'S4', title: '4th Semester', subtitle: '2nd Year 2nd Semester' },
  { id: 'S5', short: 'S5', title: '5th Semester', subtitle: '3rd Year 1st Semester' },
  { id: 'S6', short: 'S6', title: '6th Semester', subtitle: '3rd Year 2nd Semester' },
  { id: 'S7', short: 'S7', title: '7th Semester', subtitle: '4th Year 1st Semester' },
  { id: 'S8', short: 'S8', title: '8th Semester', subtitle: '4th Year 2nd Semester' },
];

interface CourseRow {
  id: string;
  name: string;
  credits: number;
  gp: number;
}

type SemesterMap = Record<string, CourseRow[]>;

const STORAGE_KEY = 'finspace_cgpa_8sem_v1';

const INITIAL_DATA: SemesterMap = {
  S1: [
    { id: 's1-1', name: 'Course 101', credits: 3, gp: 3.75 },
    { id: 's1-2', name: 'Course 102', credits: 3, gp: 3.5 },
  ],
  S2: [],
  S3: [],
  S4: [],
  S5: [],
  S6: [],
  S7: [],
  S8: [],
};

function getStanding(cgpa: number, hasData: boolean) {
  if (!hasData) return { label: 'NO DATA YET', variant: 'inactive' as const };
  if (cgpa >= 3.75) return { label: 'FIRST CLASS DISTINCTION', variant: 'paid' as const };
  if (cgpa >= 3.25) return { label: 'FIRST CLASS MERIT', variant: 'active' as const };
  if (cgpa >= 3.0) return { label: 'FIRST CLASS', variant: 'waived' as const };
  if (cgpa >= 2.0) return { label: 'GOOD STANDING', variant: 'partial' as const };
  return { label: 'NEEDS IMPROVEMENT', variant: 'due' as const };
}

export default function CgpaPage() {
  const [semData, setSemData] = useState<SemesterMap>(INITIAL_DATA);
  const [openSem, setOpenSem] = useState<string>('S1');
  const [hydrated, setHydrated] = useState(false);
  const [animCgpa, setAnimCgpa] = useState(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as SemesterMap;
        setSemData({ ...INITIAL_DATA, ...parsed });
      }
    } catch {
      // ignore invalid storage
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(semData));
    } catch {
      // ignore quota errors
    }
  }, [semData, hydrated]);

  const semStats = EIGHT_SEMESTERS.map((sem) => {
    const courses = semData[sem.id] ?? [];
    const credits = courses.reduce((sum, c) => sum + Number(c.credits || 0), 0);
    const points = courses.reduce((sum, c) => sum + Number(c.credits || 0) * Number(c.gp), 0);
    const gpa = credits > 0 ? points / credits : 0;
    return { ...sem, courses, credits, points, gpa, isAdded: courses.length > 0 && credits > 0 };
  });

  const addedSemesters = semStats.filter((s) => s.isAdded);
  const totalCredits = addedSemesters.reduce((sum, s) => sum + s.credits, 0);
  const totalPoints = addedSemesters.reduce((sum, s) => sum + s.points, 0);
  const currentCgpa = totalCredits > 0 ? totalPoints / totalCredits : 0;

  // Smooth count-up animation for the speedometer arc & number
  useEffect(() => {
    let frame = 0;
    const steps = 28;
    const start = 0;
    const timer = setInterval(() => {
      frame++;
      const progress = Math.min(1, frame / steps);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimCgpa(start + (currentCgpa - start) * eased);
      if (frame >= steps) clearInterval(timer);
    }, 18);
    return () => clearInterval(timer);
  }, [currentCgpa]);

  const standing = getStanding(currentCgpa, addedSemesters.length > 0);

  // Arc Gauge Math (radius 76, 180 deg)
  const arcRadius = 76;
  const arcLength = Math.PI * arcRadius;
  const clampedAnim = Math.max(0, Math.min(4, animCgpa));
  const arcOffset = arcLength - (clampedAnim / 4.0) * arcLength;
  const theta = Math.PI * (1 - clampedAnim / 4.0);
  const dotX = 100 + arcRadius * Math.cos(theta);
  const dotY = 100 - arcRadius * Math.sin(theta);

  // Grade Distribution across added courses
  const allAddedCourses = addedSemesters.flatMap((s) => s.courses);
  const totalCourseCount = allAddedCourses.length;
  const gradeBuckets = [
    {
      label: 'A+ / A',
      count: allAddedCourses.filter((c) => c.gp >= 3.75).length,
      barClass: 'bg-emerald-500',
      dotClass: 'bg-emerald-500',
    },
    {
      label: 'A- / B+',
      count: allAddedCourses.filter((c) => c.gp >= 3.25 && c.gp < 3.75).length,
      barClass: 'bg-[#6D4AFF]',
      dotClass: 'bg-[#6D4AFF]',
    },
    {
      label: 'B / B-',
      count: allAddedCourses.filter((c) => c.gp >= 2.75 && c.gp < 3.25).length,
      barClass: 'bg-sky-500',
      dotClass: 'bg-sky-500',
    },
    {
      label: 'C+ to F',
      count: allAddedCourses.filter((c) => c.gp < 2.75).length,
      barClass: 'bg-amber-500',
      dotClass: 'bg-amber-500',
    },
  ];

  // Trend polyline points across all 8 columns (only plotting added ones)
  const chartW = 320;
  const chartH = 110;
  const addedPlotPoints = semStats
    .map((s, idx) => ({
      ...s,
      x: ((idx + 0.5) / 8) * chartW,
      y: chartH - 12 - (s.gpa / 4.0) * (chartH - 28),
    }))
    .filter((s) => s.isAdded);

  const trendPolyline = addedPlotPoints.map((p) => `${p.x},${p.y}`).join(' ');

  const addCourse = (semId: string) => {
    setSemData((prev) => {
      const list = prev[semId] ?? [];
      return {
        ...prev,
        [semId]: [
          ...list,
          { id: `${semId}-${Date.now()}`, name: `Course ${list.length + 1}`, credits: 3, gp: 3.5 },
        ],
      };
    });
    setOpenSem(semId);
  };

  const updateCourse = (semId: string, courseId: string, patch: Partial<CourseRow>) => {
    setSemData((prev) => ({
      ...prev,
      [semId]: (prev[semId] ?? []).map((c) => (c.id === courseId ? { ...c, ...patch } : c)),
    }));
  };

  const removeCourse = (semId: string, courseId: string) => {
    setSemData((prev) => ({
      ...prev,
      [semId]: (prev[semId] ?? []).filter((c) => c.id !== courseId),
    }));
  };

  const clearSemester = (semId: string) => {
    setSemData((prev) => ({ ...prev, [semId]: [] }));
  };

  const resetAll = () => {
    setSemData(INITIAL_DATA);
    setOpenSem('S1');
  };

  return (
    <AppShell title="CGPA Calculator">
      <div className="space-y-5">
        {/* Top Banner */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-2.5 animate-fs-stagger-1">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0A2259]">
              8-Semester Graphical CGPA Analytics
            </h2>
            <p className="text-xs text-slate-500">
              Tap any bar in the chart or semester below to add or edit grades.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="pending">ESTIMATED (NOT OFFICIAL)</Badge>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw size={12} /> Reset
            </button>
          </div>
        </Card>

        {/* Graphical Visualization Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-fs-stagger-2">
          {/* Left: 180-deg Speedometer CGPA Gauge */}
          <Card className="lg:col-span-5 p-5 flex flex-col items-center justify-between space-y-3">
            <div className="w-full flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0A2259]">
                <Sparkles size={14} className="text-[#6D4AFF]" /> Live CGPA Meter
              </span>
              <Badge variant={standing.variant}>{standing.label}</Badge>
            </div>

            <div className="relative w-full max-w-[230px] pt-2">
              <svg viewBox="0 0 200 118" className="w-full overflow-visible">
                <defs>
                  <linearGradient id="cgpaArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#6D4AFF" />
                    <stop offset="55%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                </defs>

                {/* Track */}
                <path
                  d="M 24 100 A 76 76 0 0 1 176 100"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-white/10"
                  strokeWidth="12"
                  strokeLinecap="round"
                />

                {/* Animated Value Arc */}
                <path
                  d="M 24 100 A 76 76 0 0 1 176 100"
                  fill="none"
                  stroke="url(#cgpaArcGrad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={arcLength}
                  strokeDashoffset={arcOffset}
                />

                {/* Glowing Endpoint Dot */}
                <circle
                  cx={dotX}
                  cy={dotY}
                  r="6"
                  fill="#FFFFFF"
                  stroke="#6D4AFF"
                  strokeWidth="3"
                />

                <text x="18" y="116" className="fill-slate-400 text-[9px] font-semibold">0.00</text>
                <text x="92" y="16" className="fill-slate-400 text-[9px] font-semibold">2.00</text>
                <text x="166" y="116" className="fill-slate-400 text-[9px] font-semibold">4.00</text>
              </svg>

              <div className="absolute inset-x-0 bottom-3 text-center">
                <p className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                  {animCgpa.toFixed(2)}
                </p>
                <p className="text-[11px] font-medium text-slate-500">
                  out of 4.00 scale
                </p>
              </div>
            </div>

            <div className="w-full grid grid-cols-3 divide-x divide-slate-100 rounded-xl bg-slate-50 border border-slate-200/80 py-2.5 text-center tabular-nums">
              <div>
                <p className="text-[10px] uppercase text-slate-400 font-semibold">Semesters</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5">{addedSemesters.length} / 8</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-400 font-semibold">Credits</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5">{totalCredits}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase text-slate-400 font-semibold">Courses</p>
                <p className="text-xs font-bold text-slate-900 mt-0.5">{totalCourseCount}</p>
              </div>
            </div>
          </Card>

          {/* Right: 8-Semester Interactive Bar & Trend Chart + Grade Breakdown */}
          <Card className="lg:col-span-7 p-5 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 size={16} className="text-[#6D4AFF]" />
                <h3 className="text-sm font-bold text-[#0A2259]">
                  8-Semester GPA Progression Chart
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">Click bar to edit</span>
            </div>

            {/* Interactive Bar + Trend Overlay */}
            <div className="relative pt-2">
              {addedPlotPoints.length >= 2 && (
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  preserveAspectRatio="none"
                  className="absolute inset-x-0 top-2 h-32 w-full pointer-events-none z-10"
                >
                  <polyline
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={trendPolyline}
                    className="animate-fs-draw"
                  />
                  {addedPlotPoints.map((p) => (
                    <circle
                      key={p.id}
                      cx={p.x}
                      cy={p.y}
                      r="3.5"
                      fill="#FFFFFF"
                      stroke="#10B981"
                      strokeWidth="2.2"
                    />
                  ))}
                </svg>
              )}

              <div className="grid grid-cols-8 gap-1.5 sm:gap-2 items-end h-36 pt-4">
                {semStats.map((s, idx) => {
                  const hPct = s.isAdded ? Math.max(18, Math.round((s.gpa / 4.0) * 100)) : 10;
                  const isSelected = openSem === s.id;
                  const barColor = !s.isAdded
                    ? 'border border-dashed border-slate-300 dark:border-white/20 bg-transparent'
                    : s.gpa >= 3.75
                    ? 'bg-emerald-500'
                    : s.gpa >= 3.25
                    ? 'bg-[#6D4AFF]'
                    : 'bg-amber-500';

                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOpenSem(s.id)}
                      className="flex flex-col items-center gap-1 h-full justify-end group focus:outline-none"
                    >
                      <span className="text-[10px] font-bold tabular-nums text-slate-600">
                        {s.isAdded ? s.gpa.toFixed(2) : '—'}
                      </span>
                      <div className="w-full max-w-[30px] flex-1 flex items-end bg-slate-100 rounded-t-lg overflow-hidden p-0.5">
                        <div
                          style={{ height: `${hPct}%`, animationDelay: `${idx * 60}ms` }}
                          className={`w-full rounded-t-md animate-fs-bar transition-opacity group-hover:opacity-90 ${barColor}`}
                        />
                      </div>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md transition-colors ${
                          isSelected
                            ? 'bg-[#0A2259] text-white'
                            : 'text-slate-500 group-hover:text-slate-900'
                        }`}
                      >
                        {s.short}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grade Distribution Stacked Visual Bar */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#0A2259]">Grade Distribution</span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {totalCourseCount} total course(s)
                </span>
              </div>

              <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex">
                {totalCourseCount > 0 &&
                  gradeBuckets.map((b) => {
                    const pct = (b.count / totalCourseCount) * 100;
                    if (pct === 0) return null;
                    return (
                      <div
                        key={b.label}
                        style={{ width: `${pct}%` }}
                        className={`h-full transition-all duration-700 ${b.barClass}`}
                        title={`${b.label}: ${b.count}`}
                      />
                    );
                  })}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                {gradeBuckets.map((b) => (
                  <span key={b.label} className="inline-flex items-center gap-1.5 text-slate-600 tabular-nums">
                    <span className={`w-2 h-2 rounded-full ${b.dotClass}`} />
                    {b.label}: <strong>{b.count}</strong>
                  </span>
                ))}
              </div>
            </div>
          </Card>
        </div>

        {/* 8 Semesters Accordion */}
        <div className="space-y-3 animate-fs-stagger-3">
          {semStats.map((sem) => {
            const isOpen = openSem === sem.id;
            return (
              <Card key={sem.id} className="overflow-hidden">
                <div
                  onClick={() => setOpenSem(isOpen ? '' : sem.id)}
                  className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <GraduationCap size={15} className="text-[#6D4AFF] shrink-0" />
                      <span className="text-sm font-bold text-[#0A2259]">{sem.title}</span>
                      <span className="text-xs text-slate-500">• {sem.subtitle}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {sem.isAdded
                        ? `${sem.courses.length} course(s) • ${sem.credits} credits`
                        : 'No courses added yet (excluded from CGPA)'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {sem.isAdded ? (
                      <Badge variant="active">GPA {sem.gpa.toFixed(2)}</Badge>
                    ) : (
                      <Badge variant="inactive">NOT ADDED</Badge>
                    )}
                    <span
                      className={`p-1.5 rounded-lg bg-slate-100 text-slate-600 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    >
                      <ChevronDown size={15} />
                    </span>
                  </div>
                </div>

                {isOpen && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3 animate-fs-in">
                    {sem.courses.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center space-y-2">
                        <p className="text-xs text-slate-500">
                          Want to include {sem.title} in your CGPA calculation?
                        </p>
                        <button
                          type="button"
                          onClick={() => addCourse(sem.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold"
                        >
                          <Plus size={14} /> Add First Course
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2">
                          {sem.courses.map((c) => (
                            <div key={c.id} className="grid grid-cols-12 gap-2 items-center">
                              <input
                                value={c.name}
                                onChange={(e) =>
                                  updateCourse(sem.id, c.id, { name: e.target.value })
                                }
                                placeholder="Course name / code"
                                className="col-span-5 px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                              />
                              <input
                                type="number"
                                min={0.5}
                                max={10}
                                step={0.5}
                                value={c.credits}
                                onChange={(e) =>
                                  updateCourse(sem.id, c.id, { credits: Number(e.target.value) })
                                }
                                className="col-span-3 px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl tabular-nums"
                              />
                              <select
                                value={c.gp}
                                onChange={(e) =>
                                  updateCourse(sem.id, c.id, { gp: Number(e.target.value) })
                                }
                                className="col-span-3 px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                              >
                                {GRADING_SCALE.map((g) => (
                                  <option key={g.grade} value={g.gp}>
                                    {g.grade} ({g.gp.toFixed(2)})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => removeCourse(sem.id, c.id)}
                                className="col-span-1 p-1.5 text-slate-400 hover:text-red-500 flex justify-center"
                                aria-label="Remove course"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => addCourse(sem.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold"
                          >
                            <Plus size={13} /> Add Course
                          </button>
                          <button
                            type="button"
                            onClick={() => clearSemester(sem.id)}
                            className="text-xs font-medium text-red-500 hover:underline"
                          >
                            Clear {sem.title}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
