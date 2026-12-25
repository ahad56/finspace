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
  MessageSquare,
  Sigma,
  Smile,
  Sparkles,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/context/AuthContext';
import { db } from '@/lib/firebase-client';

export interface MathGraphData {
  title?: string;
  xLabel: string;
  yLabel: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  curves: { label: string; points: { x: number; y: number }[] }[];
  highlights?: { x: number; y: number; label: string }[];
}

export interface MultiModeResult {
  modeType?: string;
  title?: string;
  rawText?: string;
  // independent
  reply?: string;
  highlights?: string[];
  // fun_ai
  category?: string;
  participants?: string[];
  content?: string;
  dialogue?: { speaker: string; line: string }[];
  disclaimer?: string;
  // eli10_adaptive & eli10
  subjectAngle?: string;
  opening?: string;
  story?: string;
  miniTable?: { title?: string | null; headers?: string[]; rows?: string[][] } | null;
  steps?: { heading: string; detail: string; example?: string | null }[];
  whatItMeans?: string;
  simpleExample?: string;
  mostImportant?: string;
  examAnswerEnglish?: string | null;
  // visual_notes
  definition?: string;
  diagram?: { title?: string | null; nodes?: { label: string; detail: string }[] } | null;
  mindMap?: { branch: string; points: string[] }[];
  comparisonTable?: { title?: string | null; headers?: string[]; rows?: string[][] } | null;
  formula?: { expression?: string | null; variables?: { symbol: string; meaning: string }[] } | string | null;
  takeaways?: string[];
  // exam_ready & question_bank
  marks?: number;
  introduction?: string;
  sections?: { heading: string; points: string[] }[];
  example?: string | null;
  conclusion?: string | null;
  chapter?: string;
  examYear?: string | null;
  // materials_based
  sourceName?: string;
  foundInSource?: boolean;
  missingNotice?: string;
  directAnswer?: string;
  preservedTerms?: { term: string; sourceMeaning: string }[];
  supplementaryNote?: string | null;
  // smart_summary
  summaryType?: string;
  coreDefinitions?: { term: string; definition: string }[];
  formulas?: string[];
  keyPoints?: string[];
  examHighlights?: string[];
  // math_solver
  missingInfoNotice?: string | null;
  given?: { symbol: string; value: string }[];
  toFind?: string;
  whyFormula?: string;
  table?: { title?: string; headers: string[]; rows: string[][] } | null;
  graph?: MathGraphData | null;
  calculations?: { step: string; expression: string; note?: string | null; result?: string }[];
  finalAnswer?: string;
  verification?: string;
  mistakeAnalysis?: string | null;
  // legacy fallback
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
  return { modeType: 'fallback', title: 'Response', rawText: String(input) };
}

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

function renderClean(raw?: string | null): React.ReactNode {
  if (!raw) return null;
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

function MathGraphView({ graph }: { graph: MathGraphData }) {
  const xRange = Math.max(1e-6, (graph.xMax ?? 100) - (graph.xMin ?? 0));
  const yRange = Math.max(1e-6, (graph.yMax ?? 100) - (graph.yMin ?? 0));
  const left = 44;
  const top = 18;
  const plotW = 252;
  const plotH = 148;
  const bottom = top + plotH;

  const mapX = (x: number) => left + ((x - graph.xMin) / xRange) * plotW;
  const mapY = (y: number) => bottom - ((y - graph.yMin) / yRange) * plotH;
  const colors = ['#0D7366', '#0A2259', '#F59E0B', '#EC4899'];

  return (
    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#101F1C] border border-slate-200 dark:border-white/10 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#0D7366] dark:text-teal-300">
          {sanitizeSymbols(graph.title || 'Coordinate Graph')}
        </p>
        <div className="flex flex-wrap gap-2.5 text-[10px] font-semibold">
          {graph.curves.map((c, idx) => (
            <span key={idx} className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
              <span className="w-2.5 h-1 rounded-full" style={{ backgroundColor: colors[idx % colors.length] }} />
              {sanitizeSymbols(c.label)}
            </span>
          ))}
        </div>
      </div>

      <svg viewBox="0 0 320 198" className="w-full max-w-md mx-auto overflow-visible">
        <line x1={left} y1={top} x2={left} y2={bottom} stroke="currentColor" className="text-slate-400" strokeWidth="1.5" />
        <line x1={left} y1={bottom} x2={left + plotW} y2={bottom} stroke="currentColor" className="text-slate-400" strokeWidth="1.5" />
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={left} y1={bottom - f * plotH} x2={left + plotW} y2={bottom - f * plotH} stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeDasharray="3 3" />
        ))}
        {graph.curves.map((c, idx) => {
          const pts = c.points.map((pt) => `${mapX(pt.x)},${mapY(pt.y)}`).join(' ');
          return <polyline key={idx} fill="none" stroke={colors[idx % colors.length]} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" points={pts} />;
        })}
        {graph.highlights?.map((h, i) => {
          const cx = mapX(h.x);
          const cy = mapY(h.y);
          return (
            <g key={i}>
              <line x1={cx} y1={cy} x2={cx} y2={bottom} stroke="#94A3B8" strokeDasharray="2 2" />
              <line x1={left} y1={cy} x2={cx} y2={cy} stroke="#94A3B8" strokeDasharray="2 2" />
              <circle cx={cx} cy={cy} r="4.5" fill="#FFFFFF" stroke="#EF4444" strokeWidth="2.2" />
              <text x={Math.min(235, cx + 6)} y={Math.max(22, cy - 6)} className="fill-slate-800 dark:fill-white text-[9px] font-bold">
                {sanitizeSymbols(h.label)}
              </text>
            </g>
          );
        })}
        <text x={left - 4} y={bottom + 12} className="fill-slate-500 text-[8px]">{graph.xMin}</text>
        <text x={left + plotW - 14} y={bottom + 12} className="fill-slate-500 text-[8px]">{graph.xMax}</text>
        <text x={10} y={top + 6} className="fill-slate-500 text-[8px]">{graph.yMax}</text>
        <text x={left + plotW / 2} y={192} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-bold">{sanitizeSymbols(graph.xLabel)}</text>
        <text x={12} y={top + plotH / 2} transform={`rotate(-90 12 ${top + plotH / 2})`} textAnchor="middle" className="fill-slate-600 dark:fill-slate-300 text-[9px] font-bold">{sanitizeSymbols(graph.yLabel)}</text>
      </svg>
    </div>
  );
}

export function AiResponseView({ data }: { data: string | MultiModeResult }) {
  const { firebaseUser } = useAuth();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const res = parseResult(data);

  const formulaString =
    typeof res.formula === 'string' ? res.formula : res.formula?.expression ?? '';

  const buildPlainText = () => {
    if (res.rawText) return sanitizeSymbols(res.rawText);
    if (res.modeType === 'independent') return `${res.title ?? ''}\n\n${sanitizeSymbols(res.reply || '')}`;
    if (res.modeType === 'fun_ai') {
      const lines = res.dialogue?.map((d) => `${d.speaker}: ${d.line}`).join('\n') ?? '';
      return `${res.title ?? ''}\n\n${sanitizeSymbols(res.content || '')}\n\n${lines}`;
    }
    if (res.modeType === 'exam_ready' || res.modeType === 'question_bank') {
      return `${sanitizeSymbols(res.title || '')}\n\n${sanitizeSymbols(res.introduction || '')}\n\n${
        res.sections?.map((s) => `${sanitizeSymbols(s.heading)}\n${s.points.map(sanitizeSymbols).join(' ')}`).join('\n\n') ?? ''
      }\n\n${res.conclusion ? `Conclusion: ${sanitizeSymbols(res.conclusion)}` : ''}`;
    }
    if (res.modeType === 'math_solver') {
      return `${sanitizeSymbols(res.title || '')}\nGiven:\n${
        res.given?.map((g) => `${sanitizeSymbols(g.symbol)} = ${sanitizeSymbols(g.value)}`).join('\n') ?? ''
      }\nWe know, ${sanitizeSymbols(formulaString)}\n\n${
        res.calculations?.map((c) => sanitizeSymbols(c.expression)).join('\n') ?? ''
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
      title: `[AI] ${sanitizeSymbols(res.title || 'Saved Note')}`,
      content: buildPlainText(),
      done: false,
      createdAt: serverTimestamp(),
    });
    setSaved(true);
  };

  const headerIcon =
    res.modeType === 'independent' ? (
      <MessageSquare size={16} />
    ) : res.modeType === 'fun_ai' ? (
      <Smile size={16} />
    ) : (
      <BookOpen size={16} />
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 animate-fs-in">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-lg bg-[#0D7366]/12 text-[#0D7366] dark:text-teal-300 shrink-0">
            {headerIcon}
          </span>
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
            {renderClean(res.title || 'FinSpace AI')}
          </h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {firebaseUser && res.modeType !== 'fun_ai' && (
            <button type="button" onClick={handleSaveToWorkspace} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 text-[11px] font-semibold text-[#0D7366] dark:text-teal-300">
              {saved ? <Check size={12} /> : <BookmarkPlus size={12} />}
              {saved ? 'Saved' : 'Save'}
            </button>
          )}
          <button type="button" onClick={handleCopy} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* INDEPENDENT AI CONVERSATIONAL VIEW */}
      {res.modeType === 'independent' && (
        <div className="space-y-2.5">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#122320] border border-slate-200 dark:border-white/10 text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {renderClean(res.reply)}
          </div>
          {res.highlights && res.highlights.length > 0 && (
            <div className="p-3 rounded-xl bg-[#E6F4F1] dark:bg-[#0D211E] border border-[#0D7366]/25 space-y-1 text-xs sm:text-sm text-slate-800 dark:text-slate-100">
              {res.highlights.map((h, i) => <p key={i}>• {renderClean(h)}</p>)}
            </div>
          )}
        </div>
      )}

      {/* FUN AI ENTERTAINMENT VIEW */}
      {res.modeType === 'fun_ai' && (
        <div className="space-y-3">
          {res.participants && res.participants.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D7366]">
                <Users size={13} /> Starring:
              </span>
              {res.participants.map((p, i) => <Badge key={i} variant="active">{p}</Badge>)}
            </div>
          )}

          {res.content && (
            <div className="p-4 rounded-xl bg-[#E6F4F1] dark:bg-[#0D211E] border-l-4 border-[#0D7366] text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
              {renderClean(res.content)}
            </div>
          )}

          {res.dialogue && res.dialogue.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#122320] border border-slate-200 space-y-2">
              {res.dialogue.map((line, i) => (
                <div key={i} className="p-2.5 rounded-lg bg-white dark:bg-[#0C1715] border border-slate-200/80 text-xs sm:text-sm">
                  <strong className="text-[#0D7366] dark:text-teal-300">{line.speaker}:</strong>{' '}
                  <span className="text-slate-800 dark:text-slate-100">{renderClean(line.line)}</span>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-500 italic">
            {res.disclaimer || 'Friendly Fictional Humor — Created just for fun among FinSpace classmates.'}
          </p>
        </div>
      )}

      {/* TOPIC-ADAPTIVE ELI10 VIEW */}
      {res.modeType === 'eli10_adaptive' && (
        <div className="space-y-3">
          {res.subjectAngle && <Badge variant="waived">{renderClean(res.subjectAngle)}</Badge>}

          {res.opening && (
            <div className="p-3.5 rounded-xl bg-[#E6F4F1] dark:bg-[#0D211E] border-l-4 border-[#0D7366] text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed">
              {renderClean(res.opening)}
            </div>
          )}

          {res.miniTable?.headers && res.miniTable.rows && res.miniTable.rows.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto">
              {res.miniTable.title && (
                <p className="px-3 py-2 text-xs font-bold bg-slate-50 text-[#0D7366] border-b border-slate-200">{renderClean(res.miniTable.title)}</p>
              )}
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 font-bold">
                  <tr>{res.miniTable.headers.map((h, i) => <th key={i} className="px-3 py-2">{renderClean(h)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {res.miniTable.rows.map((row, rIdx) => (
                    <tr key={rIdx}>{row.map((cell, cIdx) => <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-200">{renderClean(cell)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {res.steps?.map((st, i) => (
            <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#122320] border border-slate-200 space-y-1">
              <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{i + 1}. {renderClean(st.heading)}</p>
              <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">{renderClean(st.detail)}</p>
              {st.example && (
                <p className="text-xs sm:text-sm font-semibold text-[#0D7366] dark:text-teal-300 bg-white dark:bg-[#0C1715] px-2.5 py-1.5 rounded-lg">
                  {renderClean(st.example)}
                </p>
              )}
            </div>
          ))}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {res.whatItMeans && <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 leading-snug"><strong className="block text-[11px] text-[#0D7366] mb-0.5">1. What it means</strong>{renderClean(res.whatItMeans)}</div>}
            {res.simpleExample && <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 leading-snug"><strong className="block text-[11px] text-emerald-600 mb-0.5">2. Example</strong>{renderClean(res.simpleExample)}</div>}
            {res.mostImportant && <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#1E1A12] border border-amber-200 text-xs sm:text-sm text-slate-800 leading-snug"><strong className="block text-[11px] text-amber-700 mb-0.5">3. Remember This</strong>{renderClean(res.mostImportant)}</div>}
          </div>

          {res.examAnswerEnglish && (
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0C1715] border-2 border-[#0D7366]/35 space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase text-[#0D7366]">
                <FileCheck2 size={14} /> Exam-Ready Answer (English)
              </span>
              <p className="text-sm sm:text-[15px] text-slate-900 dark:text-white leading-relaxed">{renderClean(res.examAnswerEnglish)}</p>
            </div>
          )}
        </div>
      )}

      {/* VISUAL NOTES */}
      {res.modeType === 'visual_notes' && (
        <div className="space-y-3">
          {res.definition && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm sm:text-[15px] text-slate-800 leading-relaxed">{renderClean(res.definition)}</div>
          )}
          {res.diagram?.nodes && res.diagram.nodes.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0D7366]">{renderClean(res.diagram.title || 'Visual Flowchart')}</p>
              <div className="flex flex-col md:flex-row md:items-stretch gap-1.5">
                {res.diagram.nodes.map((n, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex-1 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="h-5 w-5 rounded-full bg-[#0D7366] text-white text-[10px] font-bold flex items-center justify-center shrink-0">{idx + 1}</span>
                        <span className="text-xs sm:text-sm font-bold text-slate-900">{renderClean(n.label)}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 leading-snug">{renderClean(n.detail)}</p>
                    </div>
                    {idx < (res.diagram?.nodes?.length ?? 0) - 1 && (
                      <div className="flex items-center justify-center text-[#0D7366]"><ArrowDown size={14} className="md:hidden" /><ArrowRight size={15} className="hidden md:block" /></div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}
          {res.mindMap && res.mindMap.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {res.mindMap.map((b, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 border-l-4 border-[#0D7366] border border-slate-200 space-y-1">
                  <p className="text-xs sm:text-sm font-bold text-[#0D7366] flex items-center gap-1.5"><GitBranch size={13} /> {renderClean(b.branch)}</p>
                  <div className="space-y-1 text-xs sm:text-sm text-slate-800 leading-snug">{b.points.map((pt, j) => <p key={j}>• {renderClean(pt)}</p>)}</div>
                </div>
              ))}
            </div>
          )}
          {res.comparisonTable?.headers && res.comparisonTable.rows && res.comparisonTable.rows.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 font-bold">
                  <tr>{res.comparisonTable.headers.map((h, i) => <th key={i} className="px-3 py-2">{renderClean(h)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {res.comparisonTable.rows.map((row, rIdx) => (
                    <tr key={rIdx}>{row.map((cell, cIdx) => <td key={cIdx} className="px-3 py-2 text-slate-700">{renderClean(cell)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {formulaString && (
            <div className="p-3 rounded-xl bg-[#0A2259] text-white space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-teal-100"><Sigma size={14} /> Formula</div>
              <p className="text-sm sm:text-base font-bold text-center p-2 rounded-lg bg-black/25">{renderClean(formulaString)}</p>
            </div>
          )}
          {res.takeaways && res.takeaways.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
              <p className="text-xs font-bold text-emerald-700">Key Revision Points</p>
              {res.takeaways.map((t, i) => <p key={i} className="text-xs sm:text-sm text-slate-800 leading-snug">• {renderClean(t)}</p>)}
            </div>
          )}
        </div>
      )}

      {/* LEGACY ELI10 (for older saved history) */}
      {res.modeType === 'eli10' && (
        <div className="space-y-3">
          {res.story && <div className="p-3.5 rounded-xl bg-[#E6F4F1] border-l-4 border-[#0D7366] text-sm text-slate-900 leading-relaxed">{renderClean(res.story)}</div>}
          {res.steps?.map((st, i) => (
            <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <p className="text-xs sm:text-sm font-bold text-slate-900">{i + 1}. {renderClean(st.heading)}</p>
              <p className="text-sm text-slate-800 leading-relaxed">{renderClean(st.detail)}</p>
            </div>
          ))}
          {res.examAnswerEnglish && (
            <div className="p-3.5 rounded-xl bg-white border-2 border-[#0D7366]/35 text-sm text-slate-900 leading-relaxed">{renderClean(res.examAnswerEnglish)}</div>
          )}
        </div>
      )}

      {/* EXAM READY & QUESTION BANK */}
      {(res.modeType === 'exam_ready' || res.modeType === 'question_bank') && (
        <div className="p-4 sm:p-5 rounded-xl bg-white border border-slate-300 space-y-3.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-slate-200 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="paid">{res.marks ?? 10} MARKS</Badge>
              {res.chapter && <Badge variant="waived">{renderClean(res.chapter)}</Badge>}
              {res.examYear && <Badge variant="active">{renderClean(res.examYear)}</Badge>}
            </div>
            <span className="text-[11px] font-semibold text-slate-500">University Exam Script</span>
          </div>
          {res.introduction && <p className="text-sm sm:text-[15px] text-slate-900 leading-relaxed">{renderClean(res.introduction)}</p>}
          {formulaString && <div className="p-2.5 rounded-lg bg-slate-50 border-l-4 border-[#0D7366] text-sm font-bold text-slate-900 text-center">{renderClean(formulaString)}</div>}
          <div className="space-y-3">
            {res.sections?.map((sec, i) => (
              <div key={i} className="space-y-1">
                <h4 className="text-sm sm:text-[15px] font-bold text-slate-900 underline decoration-[#0D7366]/50 underline-offset-4">{renderClean(sec.heading)}</h4>
                <p className="text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                  {sec.points.map((pt, j) => <React.Fragment key={j}>{j > 0 && ' '}{renderClean(pt)}</React.Fragment>)}
                </p>
              </div>
            ))}
          </div>
          {res.example && <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800"><strong>Example: </strong>{renderClean(res.example)}</div>}
          {res.conclusion && <div className="pt-2 border-t border-slate-200 text-sm sm:text-[15px] text-slate-900"><strong>Conclusion: </strong>{renderClean(res.conclusion)}</div>}
        </div>
      )}

      {/* MATERIALS BASED */}
      {res.modeType === 'materials_based' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <span className="font-bold text-slate-700 truncate">Source: {res.sourceName}</span>
            <Badge variant={res.foundInSource ? 'paid' : 'due'}>{res.foundInSource ? 'FROM MATERIAL' : 'MISSING IN SOURCE'}</Badge>
          </div>
          {!res.foundInSource && res.missingNotice && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs sm:text-sm text-amber-900"><AlertTriangle size={16} className="shrink-0 mt-0.5" /><p>{renderClean(res.missingNotice)}</p></div>
          )}
          {res.directAnswer && <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-sm sm:text-[15px] text-slate-900 leading-relaxed">{renderClean(res.directAnswer)}</div>}
          {res.preservedTerms && res.preservedTerms.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {res.preservedTerms.map((t, i) => (
                <div key={i} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm"><strong className="text-[#0D7366]">{renderClean(t.term)}:</strong> {renderClean(t.sourceMeaning)}</div>
              ))}
            </div>
          )}
          {res.supplementaryNote && <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs sm:text-sm text-slate-800"><strong className="text-sky-700 block mb-0.5">Supplementary Note:</strong>{renderClean(res.supplementaryNote)}</div>}
        </div>
      )}

      {/* SMART SUMMARY */}
      {res.modeType === 'smart_summary' && (
        <div className="space-y-2.5">
          <Badge variant="waived">{res.summaryType || 'SMART SUMMARY'}</Badge>
          {res.coreDefinitions?.map((d, i) => (
            <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800"><strong className="text-[#0D7366]">{renderClean(d.term)}:</strong> {renderClean(d.definition)}</div>
          ))}
          {res.formulas && res.formulas.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0A2259] text-white space-y-1 text-xs sm:text-sm">{res.formulas.map((f, i) => <p key={i}>• {renderClean(f)}</p>)}</div>
          )}
          {res.keyPoints && res.keyPoints.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1">
              <p className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5"><Layers size={13} /> Key Points</p>
              {res.keyPoints.map((kp, i) => <p key={i} className="text-xs sm:text-sm text-slate-800">• {renderClean(kp)}</p>)}
            </div>
          )}
          {res.examHighlights && res.examHighlights.length > 0 && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
              <p className="text-xs font-bold text-emerald-700 flex items-center gap-1.5"><Sparkles size={13} /> Exam Focus</p>
              {res.examHighlights.map((eh, i) => <p key={i} className="text-xs sm:text-sm text-slate-800">• {renderClean(eh)}</p>)}
            </div>
          )}
        </div>
      )}

      {/* MATH SOLVER */}
      {res.modeType === 'math_solver' && (
        <div className="p-3.5 sm:p-4 rounded-xl bg-white border border-slate-300 space-y-3 shadow-sm">
          {res.missingInfoNotice && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-start gap-2"><AlertTriangle size={16} className="shrink-0 mt-0.5" /><p>{renderClean(res.missingInfoNotice)}</p></div>
          )}
          <div className="border-b border-slate-200 pb-2.5 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0D7366]">Given Information:</p>
            <div className="space-y-0.5 text-sm text-slate-900 pl-2">
              {res.given?.map((g, i) => <p key={i}>{renderClean(g.symbol)} = <strong>{renderClean(g.value)}</strong></p>)}
              {res.toFind && <p className="font-bold text-[#0D7366] pt-0.5">Required: {renderClean(res.toFind)}</p>}
            </div>
          </div>
          {formulaString && (
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-600">We know,</p>
              <div className="p-2.5 rounded-lg bg-slate-50 border-l-4 border-[#0D7366] text-sm sm:text-base font-bold text-slate-900">{renderClean(formulaString)}</div>
              {res.whyFormula && <p className="text-xs text-slate-500">{renderClean(res.whyFormula)}</p>}
            </div>
          )}
          {res.table?.headers && res.table.rows && res.table.rows.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm tabular-nums">
                <thead className="bg-slate-100 font-bold"><tr>{res.table.headers.map((h, i) => <th key={i} className="px-3 py-2">{renderClean(h)}</th>)}</tr></thead>
                <tbody className="divide-y divide-slate-100">{res.table.rows.map((row, rIdx) => <tr key={rIdx}>{row.map((cell, cIdx) => <td key={cIdx} className="px-3 py-2 text-slate-700">{renderClean(cell)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          <div className="space-y-1 pt-1">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Solution:</p>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5 text-sm text-slate-900">
              {res.calculations?.map((c, i) => {
                const lineText = c.result && !c.expression.includes(c.result) ? `${c.expression} = ${c.result}` : c.expression;
                const startsWithEq = lineText.trim().startsWith('=');
                return (
                  <div key={i} className={startsWithEq ? 'pl-4 sm:pl-6' : 'font-semibold'}>
                    <p className="leading-snug break-words">{renderClean(lineText)}</p>
                    {c.note && <p className="text-[11px] font-normal text-slate-500">({renderClean(c.note)})</p>}
                  </div>
                );
              })}
            </div>
          </div>
          {res.graph?.curves && res.graph.curves.length > 0 && <MathGraphView graph={res.graph} />}
          {res.finalAnswer && (
            <div className="p-3 rounded-lg bg-emerald-50 border-l-4 border-emerald-500 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-700">Final Answer:</span>
              <span className="text-sm sm:text-base font-extrabold text-emerald-800">{renderClean(res.finalAnswer)}</span>
            </div>
          )}
          {res.verification && <p className="text-xs text-slate-600"><strong>Check:</strong> {renderClean(res.verification)}</p>}
          {res.mistakeAnalysis && <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"><strong>Attempt Check:</strong> {renderClean(res.mistakeAnalysis)}</div>}
        </div>
      )}

      {/* FALLBACK */}
      {(res.modeType === 'fallback' || (!res.modeType && (res.summary || res.rawText))) && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
          {renderClean(res.rawText || res.summary)}
        </div>
      )}
    </div>
  );
}
