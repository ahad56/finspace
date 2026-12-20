'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Lightbulb,
  Sigma,
  Sparkles,
} from 'lucide-react';

export interface StructuredStudyData {
  title?: string;
  summary?: string;
  analogy?: string;
  diagram?: {
    type?: string;
    title?: string;
    nodes?: { label: string; detail: string }[];
  };
  formula?: {
    expression?: string | null;
    variables?: { symbol: string; meaning: string }[];
  } | null;
  steps?: { heading: string; detail: string; example?: string }[];
  takeaways?: string[];
  examTip?: string;
}

function parseStudyPayload(input: string | StructuredStudyData): StructuredStudyData | null {
  if (typeof input === 'object' && input !== null) return input;
  try {
    const parsed = JSON.parse(input);
    if (parsed && typeof parsed === 'object' && ('summary' in parsed || 'steps' in parsed || 'title' in parsed)) {
      return parsed as StructuredStudyData;
    }
  } catch {
    return null;
  }
  return null;
}

export function AiResponseView({ data }: { data: string | StructuredStudyData }) {
  const [copied, setCopied] = useState(false);
  const structured = parseStudyPayload(data);

  const handleCopy = async () => {
    const textToCopy = structured
      ? `${structured.title ?? ''}\n\n${structured.summary ?? ''}\n\n${
          structured.steps?.map((s, i) => `${i + 1}. ${s.heading}: ${s.detail}`).join('\n') ?? ''
        }`
      : String(data);
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!structured) {
    return (
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
        {String(data)}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Copy */}
      <div className="flex items-start justify-between gap-2 animate-fs-in">
        <div className="flex items-center gap-2">
          <span className="p-1.5 rounded-lg bg-violet-100 text-[#6D4AFF] dark:bg-violet-500/15 dark:text-violet-300">
            <BookOpen size={15} />
          </span>
          <h3 className="text-sm sm:text-base font-bold text-[#0A2259]">
            {structured.title || 'Visual Concept Guide'}
          </h3>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 shrink-0"
        >
          {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      {/* 1. Core Summary Box */}
      {structured.summary && (
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 text-xs sm:text-sm text-slate-800 leading-relaxed animate-fs-stagger-1">
          {structured.summary}
        </div>
      )}

      {/* 2. Real-Life Analogy Box */}
      {structured.analogy && (
        <div className="p-3.5 rounded-2xl bg-violet-50/70 dark:bg-violet-500/10 border border-violet-200/80 dark:border-violet-500/30 flex items-start gap-2.5 animate-fs-stagger-1">
          <Sparkles size={16} className="text-[#6D4AFF] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-[13px] text-slate-800 leading-relaxed">
            <span className="font-bold text-[#6D4AFF] dark:text-violet-300 block mb-0.5">
              Real-World Analogy (সহজ উদাহরণ)
            </span>
            {structured.analogy}
          </div>
        </div>
      )}

      {/* 3. Visual Diagram / Flowchart Box */}
      {structured.diagram?.nodes && structured.diagram.nodes.length > 0 && (
        <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-3 animate-fs-stagger-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
            {structured.diagram.title || 'Visual Concept Diagram'}
          </p>
          <div className="flex flex-col md:flex-row md:items-stretch gap-2">
            {structured.diagram.nodes.map((node, idx) => (
              <React.Fragment key={idx}>
                <div
                  style={{ animationDelay: `${idx * 80}ms` }}
                  className="flex-1 p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between animate-fs-in"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="h-5 w-5 rounded-full bg-[#6D4AFF] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-900">{node.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">{node.detail}</p>
                </div>
                {idx < (structured.diagram?.nodes?.length ?? 0) - 1 && (
                  <div className="flex items-center justify-center text-[#6D4AFF] shrink-0 py-0.5">
                    <ArrowDown size={15} className="md:hidden" />
                    <ArrowRight size={16} className="hidden md:block" />
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* 4. Formula & Variable Legend Box */}
      {structured.formula?.expression && (
        <div className="p-4 rounded-2xl bg-[#0A2259] text-white space-y-3 animate-fs-stagger-2">
          <div className="flex items-center gap-2 text-xs font-bold text-violet-200">
            <Sigma size={15} /> Mathematical Formula
          </div>
          <div className="p-3 rounded-xl bg-black/25 border border-white/15 font-mono text-sm sm:text-base font-bold text-center tracking-wide">
            {structured.formula.expression}
          </div>
          {structured.formula.variables && structured.formula.variables.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {structured.formula.variables.map((v, i) => (
                <div key={i} className="px-2.5 py-1.5 rounded-lg bg-white/10 text-xs flex items-center gap-2">
                  <span className="font-mono font-bold text-amber-300 shrink-0">{v.symbol}</span>
                  <span className="text-white/85">= {v.meaning}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. Step-by-Step Worked Cards */}
      {structured.steps && structured.steps.length > 0 && (
        <div className="space-y-2.5 animate-fs-stagger-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Step-by-Step Breakdown
          </p>
          {structured.steps.map((step, i) => (
            <div
              key={i}
              style={{ animationDelay: `${i * 70}ms` }}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 animate-fs-in"
            >
              <div className="flex items-center gap-2.5">
                <span className="h-6 w-6 rounded-full bg-[#6D4AFF] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">{step.heading}</h4>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed pl-8">
                {step.detail}
              </p>
              {step.example && (
                <div className="ml-8 p-2.5 rounded-lg bg-white border border-slate-200/70 text-[11px] font-mono text-[#6D4AFF] dark:text-violet-300">
                  {step.example}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 6. Key Takeaways & Exam Tip */}
      {(structured.takeaways?.length || structured.examTip) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-fs-stagger-4">
          {structured.takeaways && structured.takeaways.length > 0 && (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 space-y-1.5">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Key Takeaways
              </p>
              <ul className="space-y-1 text-xs text-slate-700">
                {structured.takeaways.map((t, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="text-emerald-500 mt-0.5">•</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {structured.examTip && (
            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/30 space-y-1.5">
              <p className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Lightbulb size={14} /> Exam Tip
              </p>
              <p className="text-xs text-slate-700 leading-relaxed">{structured.examTip}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
