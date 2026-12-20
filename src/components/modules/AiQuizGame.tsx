'use client';

import React, { useState } from 'react';
import { CheckCircle2, XCircle, Trophy, Flame, RotateCcw, ArrowRight } from 'lucide-react';

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export function AiQuizGame({
  questions,
  onRestart,
}: {
  questions: QuizQuestion[];
  onRestart?: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [finished, setFinished] = useState(false);

  if (!questions || questions.length === 0) return null;

  const current = questions[idx];
  const pct = Math.round(((idx + (finished ? 1 : 0)) / questions.length) * 100);

  const pickOption = (optIdx: number) => {
    if (selected !== null) return;
    setSelected(optIdx);
    if (optIdx === current.correctIndex) {
      setScore((s) => s + 20);
      setStreak((st) => st + 1);
    } else {
      setStreak(0);
    }
  };

  const nextQuestion = () => {
    if (idx + 1 >= questions.length) {
      setFinished(true);
    } else {
      setIdx((i) => i + 1);
      setSelected(null);
    }
  };

  const replay = () => {
    setIdx(0);
    setSelected(null);
    setScore(0);
    setStreak(0);
    setFinished(false);
    if (onRestart) onRestart();
  };

  if (finished) {
    return (
      <div className="p-6 text-center space-y-4 animate-fs-in">
        <div className="h-14 w-14 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
          <Trophy size={28} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-[#0A2259]">Round Complete!</h3>
          <p className="text-xs text-slate-500 mt-1">
            You scored <strong className="text-emerald-600">{score} XP</strong> out of {questions.length * 20} XP
          </p>
        </div>
        <button
          onClick={replay}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A2259] text-white text-xs font-semibold"
        >
          <RotateCcw size={14} /> Play Again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fs-in">
      {/* Top Game HUD */}
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-slate-500 tabular-nums">
          Question {idx + 1} / {questions.length}
        </span>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold">
            <Flame size={13} /> Streak {streak}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold tabular-nums">
            <Trophy size={13} /> {score} XP
          </span>
        </div>
      </div>

      {/* Animated Game Progress Bar */}
      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-sky-500 dark:bg-emerald-500 transition-all duration-500 rounded-full"
          style={{ width: `${pct}%` }}
        />
      </div>

      <h4 className="text-sm sm:text-base font-bold text-slate-900 leading-snug pt-1">
        {current.question}
      </h4>

      <div className="space-y-2">
        {current.options.map((opt, i) => {
          const isPicked = selected === i;
          const isCorrect = i === current.correctIndex;
          let style = 'border-slate-200 bg-slate-50/70 hover:border-sky-400';
          if (selected !== null) {
            if (isCorrect) style = 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200';
            else if (isPicked) style = 'border-red-400 bg-red-50/80 dark:bg-red-950/40 text-red-800 dark:text-red-300';
          }
          return (
            <button
              key={i}
              type="button"
              disabled={selected !== null}
              onClick={() => pickOption(i)}
              className={`w-full text-left p-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-all active:scale-[0.99] ${style}`}
            >
              <span>{opt}</span>
              {selected !== null && isCorrect && <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />}
              {selected !== null && isPicked && !isCorrect && <XCircle size={16} className="text-red-500 shrink-0" />}
            </button>
          );
        })}
      </div>

      {selected !== null && (
        <div className="p-3.5 rounded-xl bg-sky-50/80 dark:bg-emerald-950/40 border border-sky-200 dark:border-emerald-800/50 space-y-2.5 animate-fs-in">
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong>Explanation:</strong> {current.explanation}
          </p>
          <button
            type="button"
            onClick={nextQuestion}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A2259] text-white text-xs font-semibold"
          >
            <span>{idx + 1 >= questions.length ? 'Finish Round' : 'Next Question'}</span>
            <ArrowRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
