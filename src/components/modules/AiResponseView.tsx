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

/** Strips #, $, LaTeX commands, stray backticks & renders bold + clean math superscripts */
function sanitizeSymbols(raw: string): string {
  return String(raw ?? '')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\approx/g, '≈')
    .replace(/\\neq/g, '≠')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^}]*)\}/g, '$1')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) / ($2)')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
    .replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/`+/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\s*\*\s*/g, ' × ')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/->/g, '→')
    .trim();
}

function renderClean(raw?: string | null): React.ReactNode {
  if (!raw) return null;
  // Preserve **bold** segments before cleaning math * symbols
  const boldSegments = String(raw).split(/(\*\*[^*]+\*\*)/g);
  return boldSegments.map((seg, sIdx) => {
    if (seg.startsWith('**') && seg.endsWith('**')) {
      const inner = sanitizeSymbols(seg.slice(2, -2));
      return (
        <strong key={sIdx} className="font-bold text-slate-900 dark:text-white">
          {renderSuperscripts(inner)}
        </strong>
      );
    }
    const cleaned = sanitizeSymbols(seg).replace(/\*/g, '');
    return <React.Fragment key={sIdx}>{renderSuperscripts(cleaned)}</React.Fragment>;
  });
}

function renderSuperscripts(text: string): React.ReactNode {
  const parts = text.split(/(\^\{[^}]+\}|\^\([^)]+\)|\^[a-zA-Z0-9.-]+)/g);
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
    if (res.rawText) return sanitizeSymbols(res.rawText);
    if (res.modeType === 'exam_ready') {
      return `${sanitizeSymbols(res.title || '')}\n\n${sanitizeSymbols(res.introduction || '')}\n\n${
        res.sections
          ?.map((s) => `${sanitizeSymbols(s.heading)}\n${s.points.map(sanitizeSymbols).join(' ')}`)
          .join('\n\n') ?? ''
      }\n\n${res.conclusion ? `Conclusion: ${sanitizeSymbols(res.conclusion)}` : ''}`;
    }
    if (res.modeType === 'math_solver') {
      return `${sanitizeSymbols(res.title || '')}\nGiven:\n${
        res.given?.map((g) => `${sanitizeSymbols(g.symbol)} = ${sanitizeSymbols(g.value)}`).join('\n') ?? ''
      }\nWe know, ${sanitizeSymbols(formulaString)}\n\n${
        res.calculations
          ?.map((c) => sanitizeSymbols(`${c.expression}${c.result && !c.expression.includes(c.result) ? ' = ' + c.result : ''}`))
          .join('\n') ?? ''
      }\n\nAnswer: ${sanitizeSymbols(res.finalAnswer || '')}`;
    }
    return sanitizeSymbols(JSON.stringify(res, null, 2));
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
      title: `[AI] ${sanitizeSymbols(res.title || 'Study Note')}`,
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
            {renderClean(res.title || 'FinSpace AI Study')}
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
              {renderClean(res.definition)}
            </div>
          )}

          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
                {renderClean(res.diagram.title || 'Visual Flowchart')}
              </p>
              <div className="flex flex-col md:flex-row md:items-stretch gap-1.5">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="h-5 w-5 rounded-full bg-[#6D4AFF] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{renderClean(n.label)}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-snug">{renderClean(n.detail)}</p>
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
                    <GitBranch size={13} /> {renderClean(b.branch)}
                  </p>
                  <div className="space-y-1 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                    {b.points.map((pt, j) => <p key={j}>• {renderClean(pt)}</p>)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {res.comparisonTable?.headers && res.comparisonTable.rows && res.comparisonTable.rows.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 dark:bg-[#1C1A29] text-slate-900 dark:text-white font-bold">
                  <tr>{res.comparisonTable.headers.map((h, i) => <th key={i} className="px-3 py-2">{renderClean(h)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                  {res.comparisonTable.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="bg-white dark:bg-[#14121E]">
                      {row.map((cell, cIdx) => <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-200">{renderClean(cell)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {formulaString && (
            <div className="p-3 rounded-xl bg-[#0A2259] text-white space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-200"><Sigma size={14} /> Formula</div>
              <p className="text-sm sm:text-base font-bold text-center p-2 rounded-lg bg-black/25">
                {renderClean(formulaString)}
              </p>
            </div>
          )}

          {res.takeaways && res.takeaways.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 space-y-1">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Key Revision Points</p>
              {res.takeaways.map((t, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">• {renderClean(t)}</p>)}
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
              {renderClean(res.story)}
            </div>
          )}

          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-2">
              <p className="text-xs font-bold text-[#6D4AFF] dark:text-violet-300">{renderClean(res.diagram.title)}</p>
              <div className="flex flex-col md:flex-row gap-1.5">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-2.5 rounded-lg bg-slate-50 dark:bg-[#1C1A29] border border-slate-200/80 dark:border-white/10">
                      <p className="text-[11px] font-bold text-[#6D4AFF] dark:text-violet-300">{renderClean(n.label)}</p>
                      <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 mt-0.5 leading-snug">{renderClean(n.detail)}</p>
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
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{i + 1}. {renderClean(st.heading)}</p>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">{renderClean(st.detail)}</p>
              {st.example && (
                <p className="text-xs sm:text-sm font-semibold text-[#6D4AFF] dark:text-violet-300 bg-white dark:bg-[#111018] px-2.5 py-1.5 rounded-lg">
                  {renderClean(st.example)}
                </p>
              )}
            </div>
          ))}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {res.whatItMeans && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                <strong className="block text-[11px] text-[#6D4AFF] dark:text-violet-300 mb-0.5">1. What it means</strong>
                {renderClean(res.whatItMeans)}
              </div>
            )}
            {res.simpleExample && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                <strong className="block text-[11px] text-emerald-600 dark:text-emerald-300 mb-0.5">2. Simple Example</strong>
                {renderClean(res.simpleExample)}
              </div>
            )}
            {res.mostImportant && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">
                <strong className="block text-[11px] text-amber-700 dark:text-amber-300 mb-0.5">3. Remember This!</strong>
                {renderClean(res.mostImportant)}
              </div>
            )}
          </div>

          {res.examAnswerEnglish && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#141724] border-2 border-[#6D4AFF]/40 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#6D4AFF] dark:text-violet-300">
                <FileCheck2 size={14} /> Exam-Ready Answer (পরীক্ষার খাতায় লেখার জন্য)
              </span>
              <p className="text-sm sm:text-[15px] text-slate-900 dark:text-white leading-relaxed">{renderClean(res.examAnswerEnglish)}</p>
            </div>
          )}
        </div>
      )}

      {/* MODE 3: EXAM READY ANSWER (Clean Exam Script Sheet — Looks just like an Answer Paper!) */}
      {res.modeType === 'exam_ready' && (
        <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#13121C] border border-slate-300 dark:border-white/15 space-y-3.5 shadow-sm">
          <div className="flex items-center justify-between border-b-2 border-slate-200 dark:border-white/15 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
              University Exam Script Format
            </span>
            <Badge variant="paid">{res.marks ?? 10} MARKS</Badge>
          </div>

          {res.introduction && (
            <p className="text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed">
              {renderClean(res.introduction)}
            </p>
          )}

          {formulaString && (
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#1B1928] border-l-4 border-[#6D4AFF] text-sm font-bold text-slate-900 dark:text-white text-center">
              {renderClean(formulaString)}
            </div>
          )}

          <div className="space-y-3">
            {res.sections?.map((sec, i) => (
              <div key={i} className="space-y-1">
                <h4 className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white underline decoration-[#6D4AFF]/50 underline-offset-4">
                  {renderClean(sec.heading)}
                </h4>
                <p className="text-sm sm:text-[15px] text-slate-800 dark:text-slate-200 leading-relaxed">
                  {sec.points.map((pt, j) => (
                    <React.Fragment key={j}>
                      {j > 0 && ' '}
                      {renderClean(pt)}
                    </React.Fragment>
                  ))}
                </p>
              </div>
            ))}
          </div>

          {res.conclusion && (
            <div className="pt-2 border-t border-slate-200 dark:border-white/10 text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed">
              <strong className="text-[#6D4AFF] dark:text-violet-300">Conclusion: </strong>
              {renderClean(res.conclusion)}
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
              <p>{renderClean(res.missingNotice)}</p>
            </div>
          )}
          {res.directAnswer && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed">
              {renderClean(res.directAnswer)}
            </div>
          )}
          {res.preservedTerms && res.preservedTerms.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {res.preservedTerms.map((t, i) => (
                <div key={i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-xs sm:text-sm">
                  <strong className="text-[#6D4AFF] dark:text-violet-300">{renderClean(t.term)}:</strong>{' '}
                  <span className="text-slate-800 dark:text-slate-100">{renderClean(t.sourceMeaning)}</span>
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
                  <strong className="text-[#6D4AFF] dark:text-violet-300">{renderClean(d.term)}:</strong> {renderClean(d.definition)}
                </div>
              ))}
            </div>
          )}
          {res.formulas && res.formulas.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0A2259] text-white space-y-1 text-xs sm:text-sm">
              {res.formulas.map((f, i) => <p key={i}>• {renderClean(f)}</p>)}
            </div>
          )}
          {res.keyPoints && res.keyPoints.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14121E] border border-slate-200 dark:border-white/10 space-y-1">
              <p className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5"><Layers size={13} /> Key Points</p>
              {res.keyPoints.map((kp, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-snug">• {renderClean(kp)}</p>)}
            </div>
          )}
          {res.examHighlights && res.examHighlights.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-[#11221B] border border-emerald-200 dark:border-emerald-500/30 space-y-1">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5"><Sparkles size={13} /> Exam Focus</p>
              {res.examHighlights.map((eh, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">✓ {renderClean(eh)}</p>)}
            </div>
          )}
        </div>
      )}

      {/* MODE 7: MATHEMATICAL PROBLEM SOLVER (Authentic Single Exam-Notebook Sheet) */}
      {res.modeType === 'math_solver' && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#13121C] border border-slate-300 dark:border-white/15 space-y-3 shadow-sm">
          {/* Given section like exam paper */}
          <div className="border-b border-slate-200 dark:border-white/10 pb-2.5 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#6D4AFF] dark:text-violet-300">
              Given (দেওয়া আছে):
            </p>
            <div className="space-y-0.5 text-sm text-slate-900 dark:text-slate-100 pl-2">
              {res.given?.map((g, i) => (
                <p key={i} className="leading-snug">
                  {renderClean(g.symbol)} = <strong>{renderClean(g.value)}</strong>
                </p>
              ))}
              {res.toFind && (
                <p className="leading-snug font-bold text-[#6D4AFF] dark:text-violet-300 pt-0.5">
                  To find: {renderClean(res.toFind)}
                </p>
              )}
            </div>
          </div>

          {/* Formula line */}
          {formulaString && (
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">We know,</p>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#1B1928] border-l-4 border-[#6D4AFF] text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {renderClean(formulaString)}
              </div>
              {res.whyFormula && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {renderClean(res.whyFormula)}
                </p>
              )}
            </div>
          )}

          {/* Continuous Line-by-Line Calculation (Wraps cleanly on phone, zero horizontal clipping) */}
          <div className="space-y-1 pt-1">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Calculation (সমাধান):
            </p>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#181624] border border-slate-200/80 dark:border-white/10 space-y-1.5 text-sm text-slate-900 dark:text-slate-100">
              {res.calculations?.map((c, i) => {
                const lineText =
                  c.result && !c.expression.includes(c.result)
                    ? `${c.expression} = ${c.result}`
                    : c.expression;
                const startsWithEq = lineText.trim().startsWith('=');
                return (
                  <p
                    key={i}
                    className={`leading-snug break-words ${
                      startsWithEq ? 'pl-4 sm:pl-6' : 'font-semibold'
                    }`}
                  >
                    {renderClean(lineText)}
                  </p>
                );
              })}
            </div>
          </div>

          {/* Final Answer Box */}
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-[#11221B] border-l-4 border-emerald-500 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
              ∴ Answer:
            </span>
            <span className="text-sm sm:text-base font-extrabold text-emerald-800 dark:text-emerald-200">
              {renderClean(res.finalAnswer || '')}
            </span>
          </div>

          {res.verification && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>Check:</strong> {renderClean(res.verification)}
            </p>
          )}

          {res.mistakeAnalysis && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-[#221D11] border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
              <strong>Mistake Check:</strong> {renderClean(res.mistakeAnalysis)}
            </div>
          )}
        </div>
      )}

      {/* Fallback */}
      {(res.modeType === 'fallback' || (!res.modeType && (res.summary || res.rawText))) && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#181624] border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
          {renderClean(res.rawText || res.summary)}
          {res.examAnswer?.english ? (
            <div className="mt-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <strong>Exam Answer:</strong> {renderClean(res.examAnswer.english)}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
