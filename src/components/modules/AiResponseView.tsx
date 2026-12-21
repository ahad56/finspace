'use client';

import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  Copy,
  FileCheck2,
  GitBranch,
  Layers,
  Sigma,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

export interface MultiModeResult {
  modeType?: string;
  title?: string;
  rawText?: string;
  definition?: string;
  diagram?: { title?: string; nodes?: { label: string; detail: string }[] };
  mindMap?: { branch: string; points: string[] }[];
  comparisonTable?: { title?: string; headers?: string[]; rows?: string[][] } | null;
  formula?: { expression?: string | null; variables?: { symbol: string; meaning: string }[] } | string | null;
  takeaways?: string[];
  story?: string;
  steps?: { heading: string; detail: string; example?: string }[];
  whatItMeans?: string;
  simpleExample?: string;
  mostImportant?: string;
  examAnswerEnglish?: string;
  marks?: number;
  introduction?: string;
  sections?: { heading: string; points: string[] }[];
  conclusion?: string | null;
  keyTerms?: string[];
  sourceName?: string;
  foundInSource?: boolean;
  missingNotice?: string;
  directAnswer?: string;
  preservedTerms?: { term: string; sourceMeaning: string }[];
  citations?: string[];
  summaryType?: string;
  coreDefinitions?: { term: string; definition: string }[];
  formulas?: string[];
  keyPoints?: string[];
  examples?: string[];
  examHighlights?: string[];
  given?: { symbol: string; value: string }[];
  toFind?: string;
  whyFormula?: string;
  substitution?: string;
  calculations?: { step: string; expression: string; result: string }[];
  finalAnswer?: string;
  verification?: string;
  mistakeAnalysis?: string | null;
  summary?: string;
  examAnswer?: { english?: string } | null;
}

function parseResult(input: string | MultiModeResult): MultiModeResult {
  if (typeof input === 'object' && input !== null) return input;
  try {
    const p = JSON.parse(input);
    if (p && typeof p === 'object') return p as MultiModeResult;
  } catch {
    // fallback
  }
  return { modeType: 'fallback', title: 'Study Note', rawText: String(input) };
}

/** Converts * -> ×, <= -> ≤, >= -> ≥, ^expr -> clean HTML <sup> superscripts */
function renderMath(raw: string): React.ReactNode {
  const normalized = raw
    .replace(/\s*\*\s*/g, ' × ')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/->/g, '→');

  const parts = normalized.split(/(\^\{[^}]+\}|\^\([^)]+\)|\^[a-zA-Z0-9.-]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('^')) {
      const exp = part.slice(1).replace(/^[({]|[)}]$/g, '');
      return (
        <sup key={idx} className="text-[0.72em] font-semibold ml-0.5">
          {exp}
        </sup>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function AiResponseView({ data }: { data: string | MultiModeResult }) {
  const { firebaseUser } = useAuth();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const res = parseResult(data);

  const formulaString =
    typeof res.formula === 'string'
      ? res.formula
      : res.formula?.expression ?? '';

  const buildPlainText = () => {
    if (res.rawText) return res.rawText;
    if (res.modeType === 'exam_ready') {
      return `${res.title}\n\n${res.introduction ?? ''}\n\n${
        res.sections?.map((s) => `${s.heading}\n${s.points.join('\n')}`).join('\n\n') ?? ''
      }\n\n${res.conclusion ?? ''}`;
    }
    if (res.modeType === 'math_solver') {
      return `${res.title}\nGiven:\n${
        res.given?.map((g) => `${g.symbol} = ${g.value}`).join('\n') ?? ''
      }\nFormula: ${formulaString}\n\n${
        res.calculations?.map((c) => `${c.expression}${c.result && !c.expression.includes(c.result) ? ' = ' + c.result : ''}`).join('\n') ?? ''
      }\n\nAnswer: ${res.finalAnswer ?? ''}`;
    }
    return JSON.stringify(res, null, 2);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(buildPlainText());
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSaveToWorkspace = async () => {
    if (!firebaseUser || saved) return;
    await addDoc(collection(db, 'personal_notes'), {
      userId: firebaseUser.uid,
      title: `[AI] ${res.title || 'Study Note'}`,
      content: buildPlainText(),
      done: false,
      createdAt: serverTimestamp(),
    });
    setSaved(true);
  };

  return (
    <div className="space-y-3">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 animate-fs-in">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-lg bg-violet-100 dark:bg-violet-500/20 text-[#6D4AFF] dark:text-violet-300 shrink-0">
            <BookOpen size={16} />
          </span>
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
            {res.title || 'FinSpace AI Study'}
          </h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {firebaseUser && (
            <button
              type="button"
              onClick={handleSaveToWorkspace}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#181624] text-[11px] font-semibold text-[#6D4AFF] dark:text-violet-300"
            >
              {saved ? <Check size={12} /> : <BookmarkPlus size={12} />}
              {saved ? 'Saved' : 'Save'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#181624] text-[11px] font-semibold text-slate-700 dark:text-slate-200"
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* MODE 1: VISUALIZED NOTES */}
      {res.modeType === 'visual_notes' && (
        <div className="space-y-3">
          {res.definition && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed">
              {res.definition}
            </div>
          )}

          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
                {res.diagram.title || 'Visual Flowchart'}
              </p>
              <div className="flex flex-col md:flex-row md:items-stretch gap-1.5">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="h-5 w-5 rounded-full bg-[#6D4AFF] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{n.label}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-snug">{n.detail}</p>
                    </div>
                    {idx < (res.diagram?.nodes?.length ?? 0) - 1 && (
                      <div className="flex items-center justify-center text-[#6D4AFF] dark:text-violet-300">
                        <ArrowDown size={14} className="md:hidden" />
                        <ArrowRight size={15} className="hidden md:block" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {res.mindMap && res.mindMap.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {res.mindMap.map((b, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border-l-4 border-[#6D4AFF] border border-slate-200 dark:border-white/10 space-y-1">
                  <p className="text-xs sm:text-sm font-bold text-[#6D4AFF] dark:text-violet-300 flex items-center gap-1.5">
                    <GitBranch size={13} /> {b.branch}
                  </p>
                  <ul className="space-y-0.5 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                    {b.points.map((pt, j) => <li key={j}>• {pt}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {res.comparisonTable?.headers && res.comparisonTable.rows && res.comparisonTable.rows.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 dark:bg-[#1C1A29] text-slate-900 dark:text-white font-bold">
                  <tr>{res.comparisonTable.headers.map((h, i) => <th key={i} className="px-3 py-2">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                  {res.comparisonTable.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="bg-white dark:bg-[#14121E]">
                      {row.map((cell, cIdx) => <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-200">{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {formulaString && (
            <div className="p-3.5 rounded-xl bg-[#0A2259] text-white space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-200"><Sigma size={14} /> Formula</div>
              <p className="font-mono text-sm sm:text-base font-bold text-center p-2 rounded-lg bg-black/25">
                {renderMath(formulaString)}
              </p>
            </div>
          )}

          {res.takeaways && res.takeaways.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 space-y-1">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Key Revision Points</p>
              {res.takeaways.map((t, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">• {t}</p>)}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: ELI10 EXPLANATION */}
      {res.modeType === 'eli10' && (
        <div className="space-y-3">
          {res.story && (
            <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-[#1D1930] border-l-4 border-[#6D4AFF] text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed">
              <span className="text-[11px] font-bold uppercase text-[#6D4AFF] dark:text-violet-300 block mb-1">
                🎈 সহজ গল্প দিয়ে বুঝি
              </span>
              {res.story}
            </div>
          )}

          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-2">
              <p className="text-xs font-bold text-[#6D4AFF] dark:text-violet-300">{res.diagram.title}</p>
              <div className="flex flex-col md:flex-row gap-1.5">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-2.5 rounded-lg bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10">
                      <p className="text-[11px] font-bold text-[#6D4AFF] dark:text-violet-300">{n.label}</p>
                      <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 mt-0.5 leading-snug">{n.detail}</p>
                    </div>
                    {idx < (res.diagram?.nodes?.length ?? 0) - 1 && (
                      <div className="flex items-center justify-center text-[#6D4AFF]"><ArrowDown size={14} className="md:hidden" /><ArrowRight size={14} className="hidden md:block" /></div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {res.steps?.map((st, i) => (
            <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 space-y-1">
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{i + 1}. {st.heading}</p>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">{st.detail}</p>
              {st.example && (
                <p className="text-xs sm:text-sm font-mono text-[#6D4AFF] dark:text-violet-300 bg-white dark:bg-[#111018] px-2.5 py-1.5 rounded-lg">
                  {renderMath(st.example)}
                </p>
              )}
            </div>
          ))}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {res.whatItMeans && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                <strong className="block text-[11px] text-[#6D4AFF] dark:text-violet-300 mb-0.5">1. What it means</strong>
                {res.whatItMeans}
              </div>
            )}
            {res.simpleExample && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                <strong className="block text-[11px] text-emerald-600 dark:text-emerald-300 mb-0.5">2. Simple Example</strong>
                {res.simpleExample}
              </div>
            )}
            {res.mostImportant && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                <strong className="block text-[11px] text-amber-700 dark:text-amber-300 mb-0.5">3. Remember This!</strong>
                {res.mostImportant}
              </div>
            )}
          </div>

          {res.examAnswerEnglish && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#141724] border-2 border-[#6D4AFF]/40 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#6D4AFF] dark:text-violet-300">
                <FileCheck2 size={14} /> Exam-Ready Answer (English Script)
              </span>
              <p className="text-sm sm:text-[15px] text-slate-900 dark:text-white leading-relaxed">{res.examAnswerEnglish}</p>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: EXAM READY ANSWER (Clean Exam Answer Script Format) */}
      {res.modeType === 'exam_ready' && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#14121E] border-2 border-[#6D4AFF]/35 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-2">
            <Badge variant="paid">{res.marks ?? 10} MARKS SCRIPT</Badge>
            <span className="text-[11px] font-semibold text-slate-500">Write this format in exam</span>
          </div>

          {res.introduction && (
            <p className="text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed font-medium">
              {res.introduction}
            </p>
          )}

          {formulaString && (
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#1C1A29] border-l-4 border-[#6D4AFF] font-mono text-sm font-bold text-slate-900 dark:text-white">
              {renderMath(formulaString)}
            </div>
          )}

          {res.sections?.map((sec, i) => (
            <div key={i} className="space-y-1 pt-1.5">
              <h4 className="text-sm font-bold text-[#6D4AFF] dark:text-violet-300 underline decoration-[#6D4AFF]/30 underline-offset-4">
                {sec.heading}
              </h4>
              <ul className="space-y-1 text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                {sec.points.map((pt, j) => <li key={j}>• {pt}</li>)}
              </ul>
            </div>
          ))}

          {res.conclusion && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
              <strong>Conclusion:</strong> {res.conclusion}
            </div>
          )}
        </div>
      )}

      {/* MODE 4: MATERIALS-BASED ANSWER */}
      {res.modeType === 'materials_based' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200 truncate">Source: {res.sourceName}</span>
            <Badge variant={res.foundInSource ? 'paid' : 'due'}>
              {res.foundInSource ? 'FROM MATERIAL' : 'MISSING IN SOURCE'}
            </Badge>
          </div>
          {!res.foundInSource && res.missingNotice && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 flex items-start gap-2 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <p>{res.missingNotice}</p>
            </div>
          )}
          {res.directAnswer && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed">
              {res.directAnswer}
            </div>
          )}
          {res.preservedTerms && res.preservedTerms.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {res.preservedTerms.map((t, i) => (
                <div key={i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm">
                  <strong className="text-[#6D4AFF] dark:text-violet-300">{t.term}:</strong>{' '}
                  <span className="text-slate-800 dark:text-slate-100">{t.sourceMeaning}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODE 5: SMART SUMMARY */}
      {res.modeType === 'smart_summary' && (
        <div className="space-y-2.5">
          <Badge variant="waived">{res.summaryType || 'SMART SUMMARY'}</Badge>
          {res.coreDefinitions && res.coreDefinitions.length > 0 && (
            <div className="space-y-1.5">
              {res.coreDefinitions.map((d, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                  <strong className="text-[#6D4AFF] dark:text-violet-300">{d.term}:</strong> {d.definition}
                </div>
              ))}
            </div>
          )}
          {res.formulas && res.formulas.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0A2259] text-white space-y-1 font-mono text-xs sm:text-sm">
              {res.formulas.map((f, i) => <p key={i}>• {renderMath(f)}</p>)}
            </div>
          )}
          {res.keyPoints && res.keyPoints.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-1">
              <p className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5"><Layers size={13} /> Key Points</p>
              {res.keyPoints.map((kp, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">• {kp}</p>)}
            </div>
          )}
          {res.examHighlights && res.examHighlights.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 space-y-1">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><Sparkles size={13} /> Exam Focus</p>
              {res.examHighlights.map((eh, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">✓ {eh}</p>)}
            </div>
          )}
        </div>
      )}

      {/* MODE 7: MATHEMATICAL PROBLEM SOLVER (Authentic Notebook / Exam-Paper Sheet) */}
      {res.modeType === 'math_solver' && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/15 space-y-3">
          {/* 1. Given & To Find (Tight Notebook Lines) */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#1A1826] border-l-4 border-[#6D4AFF] space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
              Given (দেওয়া আছে):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100">
              {res.given?.map((g, i) => (
                <p key={i} className="leading-snug">
                  {g.symbol} = <strong>{g.value}</strong>
                </p>
              ))}
              {res.toFind && (
                <p className="leading-snug text-[#6D4AFF] dark:text-violet-300 font-bold">
                  To find: {res.toFind}
                </p>
              )}
            </div>
          </div>

          {/* 2. Formula (We know,) */}
          {formulaString && (
            <div className="space-y-0.5 px-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                We know,
              </p>
              <div className="p-2.5 rounded-lg bg-[#0A2259] text-white font-mono text-sm sm:text-base font-bold text-center">
                {renderMath(formulaString)}
              </div>
              {res.whyFormula && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                  ({res.whyFormula})
                </p>
              )}
            </div>
          )}

          {/* 3. Notebook-Aligned Step-by-Step Calculation */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#181624] border border-slate-200/80 dark:border-white/10 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Calculation (সমাধান):
            </p>
            <div className="space-y-1 font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 overflow-x-auto">
              {res.calculations?.map((c, i) => {
                const lineText =
                  c.result && !c.expression.includes(c.result)
                    ? `${c.expression} = ${c.result}`
                    : c.expression;
                const startsWithEq = lineText.trim().startsWith('=');
                return (
                  <p
                    key={i}
                    className={`leading-snug whitespace-nowrap ${
                      startsWithEq ? 'pl-5 sm:pl-7' : 'font-semibold'
                    }`}
                  >
                    {renderMath(lineText)}
                  </p>
                );
              })}
            </div>
          </div>

          {/* 4. Final Answer Line (∴ Ans) */}
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-[#11221B] border-l-4 border-emerald-500 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
              ∴ Final Answer:
            </span>
            <span className="text-sm sm:text-base font-extrabold font-mono text-emerald-800 dark:text-emerald-200">
              {renderMath(res.finalAnswer || '')}
            </span>
          </div>

          {res.verification && (
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 px-1">
              <strong>Check:</strong> {res.verification}
            </p>
          )}

          {res.mistakeAnalysis && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
              <strong>Mistake Check:</strong> {res.mistakeAnalysis}
            </div>
          )}
        </div>
      )}

      {/* Fallback */}
      {(res.modeType === 'fallback' || (!res.modeType && (res.summary || res.rawText))) && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
          {res.rawText || res.summary}
          {res.examAnswer?.english ? `\n\nExam Answer:\n${res.examAnswer.english}` : ''}
        </div>
      )}
    </div>
  );
}
