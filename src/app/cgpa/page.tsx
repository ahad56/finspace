'use client';

import React, { useState } from 'react';
import { Calculator, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge } from '@/components/ui/Badge';
import { Card, StatCard } from '@/components/ui/Primitives';

const GRADING_SCALE = [
  { grade: 'A+', gp: 4.0 },
  { grade: 'A',  gp: 3.75 },
  { grade: 'A-', gp: 3.5 },
  { grade: 'B+', gp: 3.25 },
  { grade: 'B',  gp: 3.0 },
  { grade: 'B-', gp: 2.75 },
  { grade: 'C+', gp: 2.5 },
  { grade: 'C',  gp: 2.25 },
  { grade: 'D',  gp: 2.0 },
  { grade: 'F',  gp: 0.0 },
];

interface CourseRow {
  id: string;
  name: string;
  credits: number;
  gp: number;
}

export default function CgpaPage() {
  const [rows, setRows] = useState<CourseRow[]>([
    { id: '1', name: 'Course 1', credits: 3, gp: 3.75 },
    { id: '2', name: 'Course 2', credits: 3, gp: 3.5 },
    { id: '3', name: 'Course 3', credits: 3, gp: 4.0 },
  ]);
  const [prevCredits, setPrevCredits] = useState(0);
  const [prevCgpa, setPrevCgpa] = useState(0);

  const semCredits = rows.reduce((a, r) => a + Number(r.credits || 0), 0);
  const semPoints = rows.reduce((a, r) => a + Number(r.credits || 0) * Number(r.gp), 0);
  const semGpa = semCredits > 0 ? semPoints / semCredits : 0;

  const totalCredits = semCredits + Number(prevCredits || 0);
  const totalPoints = semPoints + Number(prevCredits || 0) * Number(prevCgpa || 0);
  const overallCgpa = totalCredits > 0 ? totalPoints / totalCredits : 0;

  const addRow = () =>
    setRows((p) => [...p, { id: Date.now().toString(), name: `Course ${p.length + 1}`, credits: 3, gp: 3.5 }]);

  return (
    <AppShell title="CGPA Calculator">
      <div className="space-y-5">
        <Card className="p-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0A2259]">Semester GPA &amp; Overall CGPA Estimator</h2>
            <p className="text-xs text-slate-500">Uses standard 4.00 UGC university grading scale</p>
          </div>
          <Badge variant="pending">ESTIMATED CALCULATION (NOT OFFICIAL)</Badge>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <StatCard label="Semester GPA" value={semGpa.toFixed(2)} subtext={`${semCredits} credits this semester`} icon={<Calculator size={18} />} accent="navy" />
          <StatCard label="Projected CGPA" value={overallCgpa.toFixed(2)} subtext={`${totalCredits} total credits`} icon={<Calculator size={18} />} accent="blue" />
          <StatCard label="Total Credits" value={`${totalCredits}`} subtext="Completed + current" icon={<Calculator size={18} />} accent="cyan" />
        </div>

        <Card className="p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Previous Semesters (Optional)</h3>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Completed Credits</label>
              <input type="number" min={0} value={prevCredits} onChange={(e) => setPrevCredits(Number(e.target.value))} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Previous CGPA</label>
              <input type="number" step="0.01" min={0} max={4} value={prevCgpa} onChange={(e) => setPrevCgpa(Number(e.target.value))} className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl" />
            </div>
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0A2259]">Current Semester Courses</h3>
            <div className="flex gap-2">
              <button onClick={() => setRows([{ id: '1', name: 'Course 1', credits: 3, gp: 3.75 }])} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600">
                <RotateCcw size={12} /> Reset
              </button>
              <button onClick={addRow} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0A2259] text-white text-xs font-semibold">
                <Plus size={13} /> Add Course
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {rows.map((r) => (
              <div key={r.id} className="grid grid-cols-12 gap-2 items-center">
                <input
                  value={r.name}
                  onChange={(e) => setRows((p) => p.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)))}
                  placeholder="Course name"
                  className="col-span-5 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={r.credits}
                  onChange={(e) => setRows((p) => p.map((x) => (x.id === r.id ? { ...x, credits: Number(e.target.value) } : x)))}
                  className="col-span-3 px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                />
                <select
                  value={r.gp}
                  onChange={(e) => setRows((p) => p.map((x) => (x.id === r.id ? { ...x, gp: Number(e.target.value) } : x)))}
                  className="col-span-3 px-2 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                >
                  {GRADING_SCALE.map((g) => (
                    <option key={g.grade} value={g.gp}>{g.grade} ({g.gp.toFixed(2)})</option>
                  ))}
                </select>
                <button
                  onClick={() => setRows((p) => p.filter((x) => x.id !== r.id))}
                  className="col-span-1 p-2 text-slate-400 hover:text-red-600 flex justify-center"
                  aria-label="Remove course"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
