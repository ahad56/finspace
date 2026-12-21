'use client';

import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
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
  // visual_notes
  definition?: string;
  diagram?: { title?: string; nodes?: { label: string; detail: string }[] };
  mindMap?: { branch: string; points: string[] }[];
  comparisonTable?: { title?: string; headers?: string[]; rows?: string[][] } | null;
  formula?: { expression?: string | null; variables?: { symbol: string; meaning: string }[] } | null;
  takeaways?: string[];
  // eli10
  story?: string;
  steps?: { heading: string; detail: string; example?: string }[];
  whatItMeans?: string;
  simpleExample?: string;
  mostImportant?: string;
  examAnswerEnglish?: string;
  // exam_ready
  marks?: number;
  introduction?: string;
  sections?: { heading: string; points: string[] }[];
  conclusion?: string | null;
  keyTerms?: string[];
  // materials_based
  sourceName?: string;
  foundInSource?: boolean;
  missingNotice?: string;
  directAnswer?: string;
  preservedTerms?: { term: string; sourceMeaning: string }[];
  citations?: string[];
  // smart_summary
  summaryType?: string;
  coreDefinitions?: { term: string; definition: string }[];
  formulas?: string[];
  keyPoints?: string[];
  examples?: string[];
  examHighlights?: string[];
  // math_solver
  given?: { symbol: string; value: string }[];
  toFind?: string;
  whyFormula?: string;
  substitution?: string;
  calculations?: { step: string; expression: string; result: string }[];
  finalAnswer?: string;
  verification?: string;
  mistakeAnalysis?: string | null;
  // legacy fallback
  summary?: string;
  analogy?: string;
  examAnswer?: { english?: string } | null;
}

function parseResult(input: string | MultiModeResult): MultiModeResult {
  if (typeof input === 'object' && input !== null) return input;
  try {
    const p = JSON.parse(input);
    if (p && typeof p === 'object') return p as MultiModeResult;
  } catch {
    // plain text fallback
  }
  return { modeType: 'fallback', title: 'Study Note', rawText: String(input) };
}

export function AiResponseView({ data }: { data: string | MultiModeResult }) {
  const { firebaseUser } = useAuth();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const res = parseResult(data);

  const buildPlainText = () => {
    if (res.rawText) return res.rawText;
    if (res.modeType === 'exam_ready') {
      return `${res.title}\n\n${res.introduction ?? ''}\n\n${
        res.sections?.map((s) => `${s.heading}\n${s.points.join('\n')}`).join('\n\n') ?? ''
      }\n\n${res.conclusion ?? ''}`;
    }
    if (res.modeType === 'math_solver') {
      return `${res.title}\nFormula: ${res.formula ?? ''}\n${
        res.calculations?.map((c) => `${c.step}: ${c.expression} = ${c.result}`).join('\n') ?? ''
      }\nFinal Answer: ${res.finalAnswer ?? ''}`;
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
    <div className="space-y-4">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 animate-fs-in">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-violet-100 dark:bg-violet-500/20 text-[#6D4AFF] dark:text-violet-300 shrink-0">
            <BookOpen size={18} />
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
            {res.title || 'FinSpace AI Study Output'}
          </h3>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {firebaseUser && (
            <button
              type="button"
              onClick={handleSaveToWorkspace}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#181624] text-xs font-semibold text-[#6D4AFF] dark:text-violet-300"
            >
              {saved ? <Check size={13} /> : <BookmarkPlus size={13} />}
              {saved ? 'Saved' : 'Save Note'}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#181624] text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* MODE 1: VISUALIZED NOTES */}
      {res.modeType === 'visual_notes' && (
        <div className="space-y-4">
          {res.definition && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-[15px] sm:text-base text-slate-800 dark:text-slate-100 leading-[1.8]">
              {res.definition}
            </div>
          )}

          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
                {res.diagram.title || 'Visual Flowchart'}
              </p>
              <div className="flex flex-col md:flex-row md:items-stretch gap-2">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-3.5 rounded-xl bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="h-6 w-6 rounded-full bg-[#6D4AFF] text-white text-xs font-bold flex items-center justify-center shrink-0">{idx + 1}</span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{n.label}</span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{n.detail}</p>
                    </div>
                    {idx < (res.diagram?.nodes?.length ?? 0) - 1 && (
                      <div className="flex items-center justify-center text-[#6D4AFF] dark:text-violet-300">
                        <ArrowDown size={16} className="md:hidden" />
                        <ArrowRight size={16} className="hidden md:block" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {res.mindMap && res.mindMap.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {res.mindMap.map((b, i) => (
                <div key={i} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border-l-4 border-[#6D4AFF] border border-slate-200 dark:border-white/10 space-y-2">
                  <p className="text-sm font-bold text-[#6D4AFF] dark:text-violet-300 flex items-center gap-1.5">
                    <GitBranch size={14} /> {b.branch}
                  </p>
                  <ul className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                    {b.points.map((pt, j) => <li key={j}>• {pt}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {res.comparisonTable?.headers && res.comparisonTable.rows && res.comparisonTable.rows.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 dark:bg-[#1C1A29] text-slate-900 dark:text-white font-bold">
                  <tr>{res.comparisonTable.headers.map((h, i) => <th key={i} className="px-4 py-2.5">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                  {res.comparisonTable.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="bg-white dark:bg-[#14121E]">
                      {row.map((cell, cIdx) => <td key={cIdx} className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {res.formula?.expression && (
            <div className="p-4 rounded-2xl bg-[#0A2259] text-white space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-violet-200"><Sigma size={15} /> Key Formula</div>
              <p className="font-mono text-base font-bold text-center p-2.5 rounded-xl bg-black/25">{res.formula.expression}</p>
            </div>
          )}

          {res.takeaways && res.takeaways.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 space-y-1.5">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Key Revision Points</p>
              {res.takeaways.map((t, i) => <p key={i} className="text-sm text-slate-800 dark:text-slate-100">• {t}</p>)}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: ELI10 EXPLANATION */}
      {res.modeType === 'eli10' && (
        <div className="space-y-4">
          {res.story && (
            <div className="p-4 sm:p-5 rounded-2xl bg-violet-50 dark:bg-[#1D1930] border-l-4 border-[#6D4AFF] text-[15px] sm:text-base text-slate-900 dark:text-slate-100 leading-[1.85]">
              <span className="text-xs font-bold uppercase text-[#6D4AFF] dark:text-violet-300 block mb-1">
                🎈 সহজ গল্প দিয়ে বুঝি
              </span>
              {res.story}
            </div>
          )}

          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-3">
              <p className="text-xs font-bold text-[#6D4AFF] dark:text-violet-300">{res.diagram.title}</p>
              <div className="flex flex-col md:flex-row gap-2">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10">
                      <p className="text-xs font-bold text-[#6D4AFF] dark:text-violet-300">{n.label}</p>
                      <p className="text-sm text-slate-800 dark:text-slate-100 mt-1">{n.detail}</p>
                    </div>
                    {idx < (res.diagram?.nodes?.length ?? 0) - 1 && (
                      <div className="flex items-center justify-center text-[#6D4AFF]"><ArrowDown size={15} className="md:hidden" /><ArrowRight size={15} className="hidden md:block" /></div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {res.steps?.map((st, i) => (
            <div key={i} className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 space-y-1.5">
              <p className="text-sm font-bold text-slate-900 dark:text-white">{i + 1}. {st.heading}</p>
              <p className="text-[15px] text-slate-800 dark:text-slate-100 leading-[1.8]">{st.detail}</p>
              {st.example && <p className="text-xs sm:text-sm font-mono text-[#6D4AFF] dark:text-violet-300 bg-white dark:bg-[#111018] p-2.5 rounded-xl">{st.example}</p>}
            </div>
          ))}

          {/* Required ELI10 3-Part Ending */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {res.whatItMeans && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100">
                <strong className="block text-xs text-[#6D4AFF] dark:text-violet-300 mb-1">1. What it means</strong>
                {res.whatItMeans}
              </div>
            )}
            {res.simpleExample && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100">
                <strong className="block text-xs text-emerald-600 dark:text-emerald-300 mb-1">2. Simple Example</strong>
                {res.simpleExample}
              </div>
            )}
            {res.mostImportant && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 text-sm text-slate-800 dark:text-slate-100">
                <strong className="block text-xs text-amber-700 dark:text-amber-300 mb-1">3. Remember This!</strong>
                {res.mostImportant}
              </div>
            )}
          </div>

          {res.examAnswerEnglish && (
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141724] border-2 border-[#6D4AFF]/40 space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-[#6D4AFF] dark:text-violet-300">
                <FileCheck2 size={15} /> Exam-Ready Answer (English Only)
              </span>
              <p className="text-[15px] sm:text-base text-slate-900 dark:text-white leading-[1.85]">{res.examAnswerEnglish}</p>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: EXAM READY ANSWER */}
      {res.modeType === 'exam_ready' && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#14121E] border-2 border-[#6D4AFF]/35 space-y-4">
          <div className="flex items-center justify-between">
            <Badge variant="paid">{res.marks ?? 10} MARKS SCRIPT</Badge>
            <span className="text-xs text-slate-500 dark:text-slate-400">University Exam Format</span>
          </div>
          {res.introduction && (
            <p className="text-[15px] sm:text-base text-slate-900 dark:text-slate-100 leading-[1.85] font-medium">
              {res.introduction}
            </p>
          )}
          {res.sections?.map((sec, i) => (
            <div key={i} className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-white/10">
              <h4 className="text-sm sm:text-base font-bold text-[#6D4AFF] dark:text-violet-300">{sec.heading}</h4>
              <ul className="space-y-1 text-[15px] text-slate-800 dark:text-slate-100 leading-[1.8]">
                {sec.points.map((pt, j) => <li key={j}>• {pt}</li>)}
              </ul>
            </div>
          ))}
          {res.conclusion && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-[15px] text-slate-800 dark:text-slate-100 leading-[1.8]">
              <strong>Conclusion:</strong> {res.conclusion}
            </div>
          )}
        </div>
      )}

      {/* MODE 4: MATERIALS-BASED ANSWER */}
      {res.modeType === 'materials_based' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">Source: {res.sourceName}</span>
            <Badge variant={res.foundInSource ? 'paid' : 'due'}>
              {res.foundInSource ? 'GROUNDED IN MATERIAL' : 'MISSING IN SOURCE'}
            </Badge>
          </div>
          {!res.foundInSource && res.missingNotice && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
              <p>{res.missingNotice}</p>
            </div>
          )}
          {res.directAnswer && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 text-[15px] sm:text-base text-slate-900 dark:text-slate-100 leading-[1.85]">
              {res.directAnswer}
            </div>
          )}
          {res.preservedTerms && res.preservedTerms.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {res.preservedTerms.map((t, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm">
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
        <div className="space-y-3.5">
          <Badge variant="waived">{res.summaryType || 'SMART SUMMARY'}</Badge>
          {res.coreDefinitions && res.coreDefinitions.length > 0 && (
            <div className="space-y-2">
              {res.coreDefinitions.map((d, i) => (
                <div key={i} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm sm:text-[15px] text-slate-800 dark:text-slate-100">
                  <strong className="text-[#6D4AFF] dark:text-violet-300">{d.term}:</strong> {d.definition}
                </div>
              ))}
            </div>
          )}
          {res.formulas && res.formulas.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#0A2259] text-white space-y-1.5 font-mono text-sm">
              {res.formulas.map((f, i) => <p key={i}>• {f}</p>)}
            </div>
          )}
          {res.keyPoints && res.keyPoints.length > 0 && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-1.5">
              <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1.5"><Layers size={14} /> High-Yield Points</p>
              {res.keyPoints.map((kp, i) => <p key={i} className="text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed">• {kp}</p>)}
            </div>
          )}
          {res.examHighlights && res.examHighlights.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 space-y-1">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><Sparkles size={14} /> Exam-Important Highlights</p>
              {res.examHighlights.map((eh, i) => <p key={i} className="text-sm text-slate-800 dark:text-slate-100">✓ {eh}</p>)}
            </div>
          )}
        </div>
      )}

      {/* MODE 7: MATHEMATICAL PROBLEM SOLVER */}
      {res.modeType === 'math_solver' && (
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 space-y-1.5">
              <p className="text-xs font-bold uppercase text-[#6D4AFF] dark:text-violet-300">1. Given Information</p>
              {res.given?.map((g, i) => (
                <p key={i} className="text-sm font-mono text-slate-800 dark:text-slate-100">{g.symbol} = <strong>{g.value}</strong></p>
              ))}
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 space-y-1.5">
              <p className="text-xs font-bold uppercase text-[#6D4AFF] dark:text-violet-300">2. Required to Find</p>
              <p className="text-sm text-slate-800 dark:text-slate-100">{res.toFind}</p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0A2259] text-white space-y-1.5">
            <p className="text-xs font-bold uppercase text-violet-200 flex items-center gap-1.5"><Calculator size={14} /> 3. Selected Formula</p>
            <p className="font-mono text-base font-bold p-2.5 rounded-xl bg-black/25 text-center">{String(res.formula ?? '')}</p>
            {res.whyFormula && <p className="text-xs text-white/85">{res.whyFormula}</p>}
          </div>

          {res.substitution && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm font-mono text-slate-800 dark:text-slate-100">
              <strong className="font-sans text-xs uppercase text-slate-500 block mb-1">4. Substitution</strong>
              {res.substitution}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase text-slate-500">5. Step-by-Step Calculation</p>
            {res.calculations?.map((c, i) => (
              <div key={i} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-sm font-mono">
                <span className="font-sans font-bold text-[#6D4AFF] dark:text-violet-300">{c.step}:</span>
                <span className="text-slate-800 dark:text-slate-100">{c.expression} = <strong>{c.result}</strong></span>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-[#11221B] border-2 border-emerald-500/40 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 size={16} /> 6. Final Verified Answer
            </span>
            <span className="text-lg font-extrabold font-mono text-emerald-800 dark:text-emerald-200">{res.finalAnswer}</span>
          </div>

          {res.verification && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300"><strong>Verification:</strong> {res.verification}</p>
          )}
          {res.mistakeAnalysis && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 text-sm text-amber-900 dark:text-amber-200">
              <strong>Attempt Check:</strong> {res.mistakeAnalysis}
            </div>
          )}
        </div>
      )}

      {/* Legacy / Plain Text Fallback */}
      {(res.modeType === 'fallback' || (!res.modeType && (res.summary || res.rawText))) && (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-[15px] text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-[1.8]">
          {res.rawText || res.summary}
          {res.examAnswer?.english ? `\n\nExam Answer:\n${res.examAnswer.english}` : ''}
        </div>
      )}
    </div>
  );
}
