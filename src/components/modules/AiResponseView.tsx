'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Languages,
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
  examAnswer?: {
    english?: string;
    difficultWords?: { word: string; meaningBn: string }[];
  } | null;
  takeaways?: string[];
  examTip?: string;
}

function parseStudyPayload(input: string | StructuredStudyData): StructuredStudyData | null {
  if (typeof input === 'object' && input !== null) return input;
  try {
    const parsed = JSON.parse(input);
    if (
      parsed &&
      typeof parsed === 'object' &&
      ('summary' in parsed || 'steps' in parsed || 'title' in parsed)
    ) {
      return parsed as StructuredStudyData;
    }
  } catch {
    return null;
  }
  return null;
}

export function AiResponseView({
  data,
  isEli10 = false,
}: {
  data: string | StructuredStudyData;
  isEli10?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [copiedExam, setCopiedExam] = useState(false);
  const structured = parseStudyPayload(data);

  const handleCopy = async () => {
    const textToCopy = structured
      ? `${structured.title ?? ''}\n\n${structured.analogy ?? ''}\n\n${structured.summary ?? ''}\n\n${
          structured.steps?.map((s, i) => `${i + 1}. ${s.heading}: ${s.detail}`).join('\n') ?? ''
        }\n\nExam Answer:\n${structured.examAnswer?.english ?? ''}`
      : String(data);
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyExam = async () => {
    if (!structured?.examAnswer?.english) return;
    await navigator.clipboard.writeText(structured.examAnswer.english);
    setCopiedExam(true);
    setTimeout(() => setCopiedExam(false), 1800);
  };

  if (!structured) {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-[15px] sm:text-base text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-[1.75]">
        {String(data)}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Copy */}
      <div className="flex items-start justify-between gap-3 animate-fs-in">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl bg-violet-100 dark:bg-violet-500/20 text-[#6D4AFF] dark:text-violet-300 shrink-0">
            <BookOpen size={18} />
          </span>
          <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-snug">
            {structured.title || 'Visual Concept Guide'}
          </h3>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#181624] text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0"
        >
          {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy All'}
        </button>
      </div>

      {/* ELI10 Mode: Super Simple Story FIRST */}
      {isEli10 && structured.analogy && (
        <div className="p-4 sm:p-5 rounded-2xl bg-violet-50 dark:bg-[#1D1930] border-l-4 border-[#6D4AFF] border border-violet-200/80 dark:border-violet-500/35 flex items-start gap-3 animate-fs-stagger-1">
          <Sparkles size={20} className="text-[#6D4AFF] dark:text-violet-300 shrink-0 mt-1" />
          <div className="text-[15px] sm:text-base text-slate-900 dark:text-slate-100 leading-[1.85]">
            <span className="font-bold text-[#6D4AFF] dark:text-violet-300 block mb-1 text-xs uppercase tracking-wider">
              🎈 একদম সহজ গল্প ও টাকার হিসাব দিয়ে শুরু
            </span>
            {structured.analogy}
          </div>
        </div>
      )}

      {/* Summary Box */}
      {structured.summary && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200/90 dark:border-white/10 text-[15px] sm:text-base text-slate-800 dark:text-slate-100 leading-[1.85] animate-fs-stagger-1">
          {structured.summary}
        </div>
      )}

      {/* Analogy Box in standard modes */}
      {!isEli10 && structured.analogy && (
        <div className="p-4 sm:p-5 rounded-2xl bg-violet-50 dark:bg-[#1D1930] border border-violet-200/80 dark:border-violet-500/30 flex items-start gap-3 animate-fs-stagger-1">
          <Sparkles size={18} className="text-[#6D4AFF] dark:text-violet-300 shrink-0 mt-1" />
          <div className="text-[15px] sm:text-base text-slate-900 dark:text-slate-100 leading-[1.8]">
            <span className="font-bold text-[#6D4AFF] dark:text-violet-300 block mb-1 text-xs uppercase tracking-wider">
              Real-World Example (সহজ উদাহরণ)
            </span>
            {structured.analogy}
          </div>
        </div>
      )}

      {/* Visual Diagram / Flowchart Box */}
      {structured.diagram?.nodes && structured.diagram.nodes.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200/90 dark:border-white/10 space-y-3.5 animate-fs-stagger-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
            {structured.diagram.title || 'Visual Flow Diagram'}
          </p>
          <div className="flex flex-col md:flex-row md:items-stretch gap-2.5">
            {structured.diagram.nodes.map((node, idx) => (
              <React.Fragment key={idx}>
                <div
                  style={{ animationDelay: `${idx * 80}ms` }}
                  className="flex-1 p-3.5 rounded-xl bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10 flex flex-col justify-between animate-fs-in"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="h-6 w-6 rounded-full bg-[#6D4AFF] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{node.label}</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{node.detail}</p>
                </div>
                {idx < (structured.diagram?.nodes?.length ?? 0) - 1 && (
                  <div className="flex items-center justify-center text-[#6D4AFF] dark:text-violet-300 shrink-0 py-0.5">
                    <ArrowDown size={17} className="md:hidden" />
                    <ArrowRight size={18} className="hidden md:block" />
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* Formula & Variable Legend Box */}
      {structured.formula?.expression && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#0A2259] text-white space-y-3.5 animate-fs-stagger-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-200">
            <Sigma size={16} /> Formula &amp; Meaning
          </div>
          <div className="p-3.5 rounded-xl bg-black/30 border border-white/15 font-mono text-base sm:text-lg font-bold text-center tracking-wide text-white">
            {structured.formula.expression}
          </div>
          {structured.formula.variables && structured.formula.variables.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {structured.formula.variables.map((v, i) => (
                <div key={i} className="px-3 py-2 rounded-xl bg-white/10 text-sm flex items-center gap-2">
                  <span className="font-mono font-bold text-amber-300 shrink-0">{v.symbol}</span>
                  <span className="text-white/95">= {v.meaning}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step-by-Step Worked Cards */}
      {structured.steps && structured.steps.length > 0 && (
        <div className="space-y-3 animate-fs-stagger-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isEli10 ? 'ধাপে ধাপে সহজ হিসাব' : 'Step-by-Step Explanation'}
          </p>
          {structured.steps.map((step, i) => (
            <div
              key={i}
              style={{ animationDelay: `${i * 70}ms` }}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200/80 dark:border-white/10 space-y-2 animate-fs-in"
            >
              <div className="flex items-center gap-3">
                <span className="h-7 w-7 rounded-full bg-[#6D4AFF] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">{step.heading}</h4>
              </div>
              <p className="text-[15px] sm:text-base text-slate-800 dark:text-slate-100 leading-[1.85] pl-10">
                {step.detail}
              </p>
              {step.example && (
                <div className="ml-10 p-3 rounded-xl bg-white dark:bg-[#111018] border border-slate-200/80 dark:border-white/10 text-xs sm:text-sm font-mono text-[#6D4AFF] dark:text-violet-300 leading-relaxed">
                  {step.example}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Pure English Exam-Ready Answer Box */}
      {structured.examAnswer?.english && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141724] border-2 border-[#6D4AFF]/40 dark:border-violet-500/45 space-y-3.5 animate-fs-stagger-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
              <FileCheck2 size={16} /> Exam-Ready Answer (English Only)
            </span>
            <button
              type="button"
              onClick={handleCopyExam}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
            >
              {copiedExam ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
              {copiedExam ? 'Copied' : 'Copy English'}
            </button>
          </div>

          <p className="p-4 rounded-xl bg-slate-50 dark:bg-[#1C2032] border border-slate-200/80 dark:border-white/10 text-[15px] sm:text-base text-slate-900 dark:text-white leading-[1.85] font-medium">
            {structured.examAnswer.english}
          </p>

          {!isEli10 &&
            structured.examAnswer.difficultWords &&
            structured.examAnswer.difficultWords.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <Languages size={14} className="text-[#6D4AFF] dark:text-violet-300" />
                  কঠিন ইংরেজি শব্দের বাংলা অর্থ:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {structured.examAnswer.difficultWords.map((dw, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#1B1829] border border-slate-200/80 dark:border-white/10 text-xs sm:text-sm"
                    >
                      <strong className="text-[#6D4AFF] dark:text-violet-300">{dw.word}:</strong>{' '}
                      <span className="text-slate-800 dark:text-slate-100">{dw.meaningBn}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      )}

      {/* Key Takeaways & Exam Tip */}
      {(structured.takeaways?.length || structured.examTip) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 animate-fs-stagger-4">
          {structured.takeaways && structured.takeaways.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200/80 dark:border-emerald-500/30 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 size={15} /> Key Takeaways
              </p>
              <ul className="space-y-1.5 text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {structured.takeaways.map((t, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-emerald-500 font-bold mt-0.5">•</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {structured.examTip && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-[#221D11] border border-amber-200/80 dark:border-amber-500/30 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Lightbulb size={15} /> Exam Tip
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {structured.examTip}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
