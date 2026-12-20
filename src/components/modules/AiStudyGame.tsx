'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Flame,
  Lightbulb,
  Send,
  Sliders,
  Target,
  Trophy,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';

export interface ConceptLabData {
  conceptTitle: string;
  coreInsight: string;
  stage1_sequence: {
    instruction: string;
    correctSteps: string[];
    whyItMatters: string;
  };
  stage2_simulator: {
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
    insight: string;
  };
  stage3_case: {
    scenario: string;
    hints: string[];
    idealExplanation: string;
  };
}

// Safe recursive-descent math parser (no eval!)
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

    const result = parseExpr();
    return Number.isFinite(result) ? result : 0;
  } catch {
    return 0;
  }
}

export function AiStudyGame({
  lab,
  authToken,
  outputLanguage,
}: {
  lab: ConceptLabData;
  authToken: string;
  outputLanguage: 'en' | 'bn' | 'mix';
}) {
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [xp, setXp] = useState(0);

  // Stage 1: Sequence Ordering
  const [order, setOrder] = useState<string[]>(() => {
    const copy = [...(lab.stage1_sequence?.correctSteps ?? [])];
    return copy.length > 1 ? [copy[copy.length - 1], ...copy.slice(0, -1)].reverse() : copy;
  });
  const [s1Solved, setS1Solved] = useState(false);
  const [s1Msg, setS1Msg] = useState('');

  // Stage 2: Simulator Sliders
  const [vals, setVals] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    lab.stage2_simulator?.variables?.forEach((v) => {
      init[v.key] = v.defaultVal;
    });
    return init;
  });
  const [s2Solved, setS2Solved] = useState(false);

  // Stage 3: Open Case Solver
  const [hintIdx, setHintIdx] = useState(0);
  const [solution, setSolution] = useState('');
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalRes, setEvalRes] = useState<{
    scoreOutOf10: number;
    verdict: string;
    feedback: string;
    modelTakeaway: string;
  } | null>(null);

  const moveStep = (i: number, dir: -1 | 1) => {
    if (s1Solved) return;
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  };

  const checkStage1 = () => {
    const correct = lab.stage1_sequence.correctSteps;
    const match = order.every((item, idx) => item === correct[idx]);
    if (match) {
      setS1Solved(true);
      setXp((x) => x + 30);
      setS1Msg('Perfect logical sequence! +30 XP');
    } else {
      setS1Msg('Not quite in order yet—think about which step must happen before the next!');
    }
  };

  const simOutput = useMemo(
    () => safeEvalFormula(lab.stage2_simulator?.formula || '0', vals),
    [lab.stage2_simulator?.formula, vals]
  );

  const inTarget =
    simOutput >= (lab.stage2_simulator?.targetMin ?? 0) &&
    simOutput <= (lab.stage2_simulator?.targetMax ?? 0);

  const verifyStage2 = () => {
    if (inTarget && !s2Solved) {
      setS2Solved(true);
      setXp((x) => x + 40);
    }
  };

  const submitCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!solution.trim()) return;
    setEvalBusy(true);
    try {
      const res = await fetch('/api/ai/study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          mode: 'evaluate_case',
          casePrompt: lab.stage3_case.scenario,
          userSolution: solution,
          outputLanguage,
        }),
      });
      const data = await res.json();
      if (data.evaluation) {
        setEvalRes(data.evaluation);
        setXp((x) => x + (data.evaluation.scoreOutOf10 ?? 5) * 3);
      }
    } finally {
      setEvalBusy(false);
    }
  };

  const simPct = Math.min(
    100,
    Math.max(4, Math.round((simOutput / Math.max(1, lab.stage2_simulator?.targetMax * 1.2)) * 100))
  );

  return (
    <div className="space-y-4 animate-fs-in">
      {/* Lab HUD */}
      <div className="p-3.5 rounded-2xl bg-[#0A2259] text-white flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold">{lab.conceptTitle}</p>
          <p className="text-[11px] text-white/80">{lab.coreInsight}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-amber-300 text-xs font-bold">
            <Trophy size={13} /> {xp} XP
          </span>
        </div>
      </div>

      {/* Stage Switcher */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { num: 1 as const, label: '1. Logic Chain', done: s1Solved },
          { num: 2 as const, label: '2. Math Simulator', done: s2Solved },
          { num: 3 as const, label: '3. Case Solver', done: Boolean(evalRes) },
        ].map((st) => (
          <button
            key={st.num}
            type="button"
            onClick={() => setStage(st.num)}
            className={`p-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all ${
              stage === st.num
                ? 'bg-[#6D4AFF] text-white border-[#6D4AFF]'
                : st.done
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {st.done && <CheckCircle2 size={13} />}
            <span className="truncate">{st.label}</span>
          </button>
        ))}
      </div>

      {/* STAGE 1: LOGICAL SEQUENCE BUILDER */}
      {stage === 1 && (
        <div className="space-y-3 animate-fs-in">
          <p className="text-xs font-semibold text-slate-700">{lab.stage1_sequence.instruction}</p>
          <div className="space-y-2">
            {order.map((stepText, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-6 w-6 rounded-full bg-[#6D4AFF] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <p className="text-xs sm:text-sm text-slate-800">{stepText}</p>
                </div>
                {!s1Solved && (
                  <div className="flex gap-1 shrink-0">
                    <button type="button" onClick={() => moveStep(idx, -1)} className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600">
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" onClick={() => moveStep(idx, 1)} className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600">
                      <ArrowDown size={13} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {s1Msg && (
            <div className={`p-3 rounded-xl text-xs font-medium border ${s1Solved ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              {s1Msg}
              {s1Solved && <p className="mt-1 text-slate-700">{lab.stage1_sequence.whyItMatters}</p>}
            </div>
          )}

          <div className="flex gap-2">
            {!s1Solved ? (
              <button type="button" onClick={checkStage1} className="px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold">
                Verify Logic Order
              </button>
            ) : (
              <button type="button" onClick={() => setStage(2)} className="px-4 py-2 rounded-xl bg-[#6D4AFF] text-white text-xs font-semibold">
                Proceed to Interactive Simulator →
              </button>
            )}
          </div>
        </div>
      )}

      {/* STAGE 2: LIVE MATHEMATICAL / THEORY SIMULATOR */}
      {stage === 2 && (
        <div className="space-y-4 animate-fs-in">
          <div className="p-3.5 rounded-xl bg-violet-50/70 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 flex items-start gap-2.5">
            <Target size={16} className="text-[#6D4AFF] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-bold text-[#0A2259]">{lab.stage2_simulator.title}</p>
              <p className="text-slate-700">{lab.stage2_simulator.missionText}</p>
              <p className="font-semibold text-[#6D4AFF] dark:text-violet-300 tabular-nums">
                Target Zone: {lab.stage2_simulator.outputUnit}
                {lab.stage2_simulator.targetMin.toLocaleString()} – {lab.stage2_simulator.outputUnit}
                {lab.stage2_simulator.targetMax.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Live Output & Animated Bar */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                {lab.stage2_simulator.outputLabel}
              </span>
              <Badge variant={inTarget ? 'paid' : 'partial'}>
                {inTarget ? 'TARGET REACHED' : 'ADJUST SLIDERS'}
              </Badge>
            </div>
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {lab.stage2_simulator.outputUnit}
              {simOutput.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </p>
            <div className="h-3 w-full bg-slate-200/70 dark:bg-white/10 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  inTarget ? 'bg-emerald-500' : 'bg-[#6D4AFF]'
                }`}
                style={{ width: `${simPct}%` }}
              />
            </div>
            <p className="text-[11px] font-mono text-slate-500">
              Formula: {lab.stage2_simulator.formula}
            </p>
          </div>

          {/* Interactive Sliders */}
          <div className="space-y-3">
            {lab.stage2_simulator.variables.map((v) => (
              <div key={v.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                    <Sliders size={12} className="text-[#6D4AFF]" /> {v.label}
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
                  onChange={(e) =>
                    setVals((prev) => ({ ...prev, [v.key]: Number(e.target.value) }))
                  }
                  className="w-full accent-[#6D4AFF]"
                />
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-600">{lab.stage2_simulator.insight}</p>

          <div className="flex gap-2">
            {!s2Solved ? (
              <button
                type="button"
                disabled={!inTarget}
                onClick={verifyStage2}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40"
              >
                Lock In Target (+40 XP)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStage(3)}
                className="px-4 py-2 rounded-xl bg-[#6D4AFF] text-white text-xs font-semibold"
              >
                Final Stage: Solve Case Challenge →
              </button>
            )}
          </div>
        </div>
      )}

      {/* STAGE 3: THOUGHTFUL CASE / NUMERICAL SOLVER */}
      {stage === 3 && (
        <div className="space-y-3 animate-fs-in">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-[#6D4AFF]">
              <Flame size={13} /> Think &amp; Solve Challenge
            </span>
            <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
              {lab.stage3_case.scenario}
            </p>
          </div>

          {hintIdx > 0 && (
            <div className="space-y-1.5">
              {lab.stage3_case.hints.slice(0, hintIdx).map((h, i) => (
                <div key={i} className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 text-xs text-slate-700 flex items-start gap-2">
                  <Lightbulb size={14} className="text-amber-500 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={submitCase} className="space-y-2.5">
            <textarea
              rows={3}
              required
              value={solution}
              onChange={(e) => setSolution(e.target.value)}
              placeholder="Write your step-by-step calculation or reasoning here..."
              className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={evalBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold disabled:opacity-60"
              >
                <Send size={13} /> {evalBusy ? 'Mentor Reviewing...' : 'Submit to AI Mentor'}
              </button>
              {hintIdx < (lab.stage3_case.hints?.length ?? 0) && (
                <button
                  type="button"
                  onClick={() => setHintIdx((i) => i + 1)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  <Lightbulb size={13} /> Show Hint
                </button>
              )}
            </div>
          </form>

          {evalRes && (
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 space-y-2 animate-fs-in">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {evalRes.verdict}
                </span>
                <Badge variant="paid">Score: {evalRes.scoreOutOf10} / 10</Badge>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{evalRes.feedback}</p>
              <div className="p-2.5 rounded-xl bg-white border border-slate-200/70 text-xs text-slate-700">
                <strong>Model Answer:</strong> {evalRes.modelTakeaway}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
