'use client';

import React, { useEffect, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  GraduationCap,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, RingGauge, StatCard } from '@/components/ui/Primitives';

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
  { id: 'S1', title: '1st Semester', subtitle: '1st Year 1st Semester' },
  { id: 'S2', title: '2nd Semester', subtitle: '1st Year 2nd Semester' },
  { id: 'S3', title: '3rd Semester', subtitle: '2nd Year 1st Semester' },
  { id: 'S4', title: '4th Semester', subtitle: '2nd Year 2nd Semester' },
  { id: 'S5', title: '5th Semester', subtitle: '3rd Year 1st Semester' },
  { id: 'S6', title: '6th Semester', subtitle: '3rd Year 2nd Semester' },
  { id: 'S7', title: '7th Semester', subtitle: '4th Year 1st Semester' },
  { id: 'S8', title: '8th Semester', subtitle: '4th Year 2nd Semester' },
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

export default function CgpaPage() {
  const [semData, setSemData] = useState<SemesterMap>(INITIAL_DATA);
  const [openSem, setOpenSem] = useState<string>('S1');
  const [hydrated, setHydrated] = useState(false);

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
      // ignore storage quota errors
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
  const cgpaPercent = (currentCgpa / 4.0) * 100;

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
        {/* Header Card */}
        <Card className="p-4 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0A2259]">
              8-Semester CGPA Planner &amp; Calculator
            </h2>
            <p className="text-xs text-slate-500">
              Only semesters with added courses count toward your Current CGPA. Saved automatically.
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

        {/* Live Overall Stats + Animated Gauge */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatCard
              label="Current CGPA"
              value={currentCgpa.toFixed(2)}
              subtext="Out of 4.00 scale"
              icon={<Calculator size={18} />}
              accent="navy"
            />
            <StatCard
              label="Completed Credits"
              value={`${totalCredits}`}
              subtext="Across added semesters"
              icon={<GraduationCap size={18} />}
              accent="blue"
            />
            <StatCard
              label="Semesters Added"
              value={`${addedSemesters.length} / 8`}
              subtext="Remaining ignored"
              icon={<Calculator size={18} />}
              accent="success"
            />
          </div>

          <Card className="lg:col-span-5 p-3 flex flex-col justify-center">
            <RingGauge
              percent={cgpaPercent}
              label={`Overall CGPA: ${currentCgpa.toFixed(2)} / 4.00`}
              sublabel={
                addedSemesters.length > 0
                  ? `Calculated from ${addedSemesters.length} active semester(s)`
                  : 'Add courses in any semester below'
              }
              color="#6D4AFF"
            />
          </Card>
        </div>

        {/* 8 Semesters Accordion List */}
        <div className="space-y-3">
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
                            <div
                              key={c.id}
                              className="grid grid-cols-12 gap-2 items-center"
                            >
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
