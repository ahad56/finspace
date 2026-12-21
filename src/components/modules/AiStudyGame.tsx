'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Briefcase,
  CheckCircle2,
  RotateCcw,
  Sliders,
  Target,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

export interface InteractiveSimData {
  modeType?: string;
  conceptTitle: string;
  simType?: string;
  role?: string;
  objective: string;
  scenarioSetup: string;
  decisions?: {
    id: string;
    prompt: string;
    options: {
      label: string;
      impactScore: number;
      outcomeSummary: string;
      theoryReason: string;
    }[];
  }[];
  simulator?: {
    title: string;
    missionText: string;
    formula: string;
    outputLabel: string;
    outputUnit: string;
    targetMin: number;
    targetMax: number;
    variables: {
      key: string;
      label: string;
      min: number;
      max: number;
      step: number;
      defaultVal: number;
      unit: string;
    }[];
  };
  completionReport?: {
    theoryExplanation: string;
    decisionPrinciples: string[];
    keyFormulas: string[];
    learningRecap: string;
  };
}

function safeEvalFormula(expr: string, vars: Record<string, number>): number {
  try {
    let cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^');
    for (const [k, v] of Object.entries(vars)) {
      cleaned = cleaned.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v));
    }
    const tokens = cleaned.match(/(\d+\.?\d*|\.\d+|[+\-*/^()])/g);
    if (!tokens) return 0;

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr(): number {
      let val = parseTerm();
      while (peek() === '+' || peek() === '-') {
        const op = consume();
        val = op === '+' ? val + parseTerm() : val - parseTerm();
      }
      return val;
    }

    function parseTerm(): number {
      let val = parsePower();
      while (peek() === '*' || peek() === '/') {
        const op = consume();
        const rhs = parsePower();
        val = op === '*' ? val * rhs : rhs === 0 ? 0 : val / rhs;
      }
      return val;
    }

    function parsePower(): number {
      const base = parseFactor();
      if (peek() === '^') {
        consume();
        return Math.pow(base, parsePower());
      }
      return base;
    }

    function parseFactor(): number {
      if (peek() === '-') {
        consume();
        return -parseFactor();
      }
      if (peek() === '(') {
        consume();
        const v = parseExpr();
        if (peek() === ')') consume();
        return v;
      }
      const num = Number(consume());
      return Number.isFinite(num) ? num : 0;
    }

    const res = parseExpr();
    return Number.isFinite(res) ? res : 0;
  } catch {
    return 0;
  }
}

export function AiStudyGame({ sim }: { sim: InteractiveSimData }) {
  const [step, setStep] = useState<'scenario' | 'model' | 'report'>('scenario');
  const [pickedDecisions, setPickedDecisions] = useState<Record<string, number>>({});

  const [vals, setVals] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    sim.simulator?.variables?.forEach((v) => {
      init[v.key] = v.defaultVal;
    });
    return init;
  });

  const decisions = sim.decisions ?? [];
  const allDecisionsPicked = decisions.every((d) => pickedDecisions[d.id] !== undefined);

  const decisionScore = decisions.reduce((sum, d) => {
    const idx = pickedDecisions[d.id];
    if (idx === undefined) return sum;
    return sum + (d.options[idx]?.impactScore ?? 0);
  }, 0);

  const simOutput = useMemo(
    () => safeEvalFormula(sim.simulator?.formula || '0', vals),
    [sim.simulator?.formula, vals]
  );

  const targetMin = sim.simulator?.targetMin ?? 0;
  const targetMax = sim.simulator?.targetMax ?? 0;
  const inTarget = simOutput >= targetMin && simOutput <= targetMax;

  // Dynamic sensitivity bars across the first variable
  const primaryVar = sim.simulator?.variables?.[0];
  const chartPoints = useMemo(() => {
    if (!primaryVar || !sim.simulator?.formula) return [];
    const count = 6;
    const arr: { label: string; value: number; isCurrent: boolean }[] = [];
    for (let i = 0; i < count; i++) {
      const vVal = Math.round(
        primaryVar.min + ((primaryVar.max - primaryVar.min) * i) / (count - 1)
      );
      const out = safeEvalFormula(sim.simulator.formula, { ...vals, [primaryVar.key]: vVal });
      const currentVal = vals[primaryVar.key] ?? primaryVar.defaultVal;
      const dist = Math.abs(currentVal - vVal);
      const threshold = (primaryVar.max - primaryVar.min) / (count * 1.4);
      arr.push({
        label: `${vVal}`,
        value: out,
        isCurrent: dist <= threshold,
      });
    }
    return arr;
  }, [primaryVar, sim.simulator?.formula, vals]);

  const maxChartVal = Math.max(1, targetMax, ...chartPoints.map((p) => p.value));

  const resetExperiment = () => {
    setPickedDecisions({});
    const init: Record<string, number> = {};
    sim.simulator?.variables?.forEach((v) => {
      init[v.key] = v.defaultVal;
    });
    setVals(init);
    setStep('scenario');
  };

  return (
    <div className="space-y-4 animate-fs-in">
      {/* Simulation Briefing Header */}
      <div className="p-4 rounded-2xl bg-[#0A2259] text-white space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-200">
            <Briefcase size={14} /> {sim.role || 'Interactive Simulation'}
          </span>
          <Badge variant="active">{sim.simType || 'VIRTUAL LAB'}</Badge>
        </div>
        <h3 className="text-base sm:text-lg font-extrabold">{sim.conceptTitle}</h3>
        <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
          <strong>Objective:</strong> {sim.objective}
        </p>
      </div>

      {/* Stage Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { id: 'scenario' as const, label: '1. Decision Lab', done: allDecisionsPicked },
          { id: 'model' as const, label: '2. Live Model', done: inTarget },
          { id: 'report' as const, label: '3. Report', done: step === 'report' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStep(t.id)}
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              step === t.id
                ? 'bg-[#6D4AFF] text-white border-[#6D4AFF]'
                : t.done
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300'
                : 'bg-slate-50 dark:bg-[#181624] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
            }`}
          >
            {t.done && <CheckCircle2 size={13} />}
            <span className="truncate">{t.label}</span>
          </button>
        ))}
      </div>

      {/* STAGE 1: REAL-LIFE SCENARIO DECISIONS */}
      {step === 'scenario' && (
        <div className="space-y-4 animate-fs-in">
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
            {sim.scenarioSetup}
          </div>

          {decisions.map((d, dIdx) => {
            const chosenIdx = pickedDecisions[d.id];
            const chosenOpt = chosenIdx !== undefined ? d.options[chosenIdx] : null;
            return (
              <div key={d.id} className="p-4 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-3">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Decision {dIdx + 1}: {d.prompt}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {d.options.map((opt, oIdx) => {
                    const active = chosenIdx === oIdx;
                    return (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => setPickedDecisions((p) => ({ ...p, [d.id]: oIdx }))}
                        className={`p-3 rounded-xl border text-left text-xs sm:text-sm font-semibold transition-all ${
                          active
                            ? 'bg-[#6D4AFF] text-white border-[#6D4AFF]'
                            : 'bg-slate-50 dark:bg-[#1C1A29] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-white/10 hover:border-[#6D4AFF]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {chosenOpt && (
                  <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-[#1D1930] border border-violet-200 dark:border-violet-500/30 space-y-1 text-xs sm:text-sm animate-fs-in">
                    <p className="font-bold text-[#6D4AFF] dark:text-violet-300">
                      Consequence (Impact: +{chosenOpt.impactScore} pts)
                    </p>
                    <p className="text-slate-800 dark:text-slate-100">{chosenOpt.outcomeSummary}</p>
                    <p className="text-slate-600 dark:text-slate-300 text-xs">
                      <strong>Theory Link:</strong> {chosenOpt.theoryReason}
                    </p>
                  </div>
                )}
              </div>
            );
          })}

          {sim.simulator && (
            <button
              type="button"
              onClick={() => setStep('model')}
              className="px-4 py-2.5 rounded-xl bg-[#0A2259] text-white text-xs sm:text-sm font-semibold"
            >
              Proceed to Interactive Variable Model →
            </button>
          )}
        </div>
      )}

      {/* STAGE 2: DYNAMIC INTERACTIVE MODEL & LIVE CHART */}
      {step === 'model' && sim.simulator && (
        <div className="space-y-4 animate-fs-in">
          <div className="p-4 rounded-2xl bg-violet-50 dark:bg-[#1D1930] border border-violet-200 dark:border-violet-500/30 flex items-start gap-2.5">
            <Target size={18} className="text-[#6D4AFF] dark:text-violet-300 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">{sim.simulator.title}</p>
              <p className="text-slate-700 dark:text-slate-200">{sim.simulator.missionText}</p>
              <p className="font-bold text-[#6D4AFF] dark:text-violet-300 tabular-nums">
                Target Range: {sim.simulator.outputUnit}
                {targetMin.toLocaleString()} – {sim.simulator.outputUnit}
                {targetMax.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5">
                <Activity size={14} className="text-[#6D4AFF]" /> {sim.simulator.outputLabel}
              </span>
              <Badge variant={inTarget ? 'paid' : 'partial'}>
                {inTarget ? 'MISSION TARGET ACHIEVED' : 'EXPERIMENT WITH VARIABLES'}
              </Badge>
            </div>

            <p className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              {sim.simulator.outputUnit}
              {simOutput.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </p>

            {/* Live Sensitivity Bar Chart */}
            {chartPoints.length > 0 && (
              <div className="pt-2">
                <p className="text-[11px] font-semibold text-slate-500 mb-2">
                  Live Sensitivity Curve ({primaryVar?.label})
                </p>
                <div className="grid grid-cols-6 gap-2 items-end h-28">
                  {chartPoints.map((pt, i) => {
                    const hPct = Math.max(10, Math.round((Math.max(0, pt.value) / maxChartVal) * 100));
                    return (
                      <div key={i} className="flex flex-col items-center gap-1 h-full justify-end">
                        <div className="w-full max-w-[28px] flex-1 flex items-end bg-slate-200/70 dark:bg-white/10 rounded-t-md overflow-hidden">
                          <div
                            style={{ height: `${hPct}%` }}
                            className={`w-full rounded-t-md transition-all duration-300 ${
                              pt.isCurrent ? 'bg-emerald-500' : 'bg-[#6D4AFF]'
                            }`}
                          />
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500 tabular-nums">{pt.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <p className="text-[11px] font-mono text-slate-500">Formula: {sim.simulator.formula}</p>
          </div>

          <div className="space-y-3">
            {sim.simulator.variables.map((v) => (
              <div key={v.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                    <Sliders size={13} className="text-[#6D4AFF]" /> {v.label}
                  </span>
                  <span className="font-bold text-[#6D4AFF] dark:text-violet-300 tabular-nums">
                    {vals[v.key]} {v.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={v.min}
                  max={v.max}
                  step={v.step}
                  value={vals[v.key] ?? v.defaultVal}
                  onChange={(e) => setVals((p) => ({ ...p, [v.key]: Number(e.target.value) }))}
                  className="w-full accent-[#6D4AFF]"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setStep('report')}
            className="px-4 py-2.5 rounded-xl bg-[#0A2259] text-white text-xs sm:text-sm font-semibold"
          >
            View Simulation Completion Report →
          </button>
        </div>
      )}

      {/* STAGE 3: SIMULATION COMPLETION REPORT */}
      {step === 'report' && (
        <div className="space-y-4 animate-fs-in">
          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Award size={22} className="text-emerald-600 dark:text-emerald-300" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">Simulation Completion Report</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Decision Score: {decisionScore} pts • Model Target: {inTarget ? 'Achieved' : 'Explored'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetExperiment}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#181624] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <RotateCcw size={13} /> Experiment Again
            </button>
          </div>

          {sim.completionReport && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 space-y-1.5">
                <p className="text-xs font-bold uppercase text-[#6D4AFF] dark:text-violet-300">Underlying Academic Theory</p>
                <p className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed">
                  {sim.completionReport.theoryExplanation}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-1.5">
                  <p className="text-xs font-bold uppercase text-slate-500">Decision Principles</p>
                  <ul className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                    {sim.completionReport.decisionPrinciples?.map((p, i) => <li key={i}>• {p}</li>)}
                  </ul>
                </div>

                <div className="p-4 rounded-2xl bg-[#0A2259] text-white space-y-1.5">
                  <p className="text-xs font-bold uppercase text-violet-200">Key Formulas</p>
                  <ul className="space-y-1 font-mono text-xs sm:text-sm">
                    {sim.completionReport.keyFormulas?.map((f, i) => <li key={i}>• {f}</li>)}
                  </ul>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-violet-50 dark:bg-[#1D1930] border border-violet-200 dark:border-violet-500/30 text-sm text-slate-800 dark:text-slate-100">
                <strong className="text-[#6D4AFF] dark:text-violet-300">Learning Recap: </strong>
                {sim.completionReport.learningRecap}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
