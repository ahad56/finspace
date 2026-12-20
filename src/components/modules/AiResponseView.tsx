'use client';

import React, { useState } from 'react';
import { Check, Copy, Lightbulb } from 'lucide-react';

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-[#0A2259]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function AiResponseView({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const lines = text.split('\n');
  let stepCounter = 0;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 transition-colors"
        >
          {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy Answer'}
        </button>
      </div>

      <div className="space-y-2.5">
        {lines.map((raw, i) => {
          const line = raw.trim();
          if (!line) return null;

          const delay = `${Math.min(i * 45, 550)}ms`;

          if (/^#{1,3}\s+/.test(line)) {
            const clean = line.replace(/^#{1,3}\s+/, '');
            return (
              <div
                key={i}
                style={{ animationDelay: delay }}
                className="pt-2 pb-1 border-b border-slate-200/80 flex items-center gap-2 animate-fs-in"
              >
                <span className="w-1 h-4 rounded-full bg-emerald-500" />
                <h4 className="text-sm font-bold text-[#0A2259]">{renderInline(clean)}</h4>
              </div>
            );
          }

          if (line.startsWith('>')) {
            const clean = line.replace(/^>\s*/, '');
            return (
              <div
                key={i}
                style={{ animationDelay: delay }}
                className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border-l-4 border-emerald-500 text-xs sm:text-[13px] text-slate-800 flex items-start gap-2.5 animate-fs-in"
              >
                <Lightbulb size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="leading-relaxed">{renderInline(clean)}</div>
              </div>
            );
          }

          const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
          if (numMatch) {
            stepCounter++;
            return (
              <div
                key={i}
                style={{ animationDelay: delay }}
                className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 flex items-start gap-3 animate-fs-in hover:border-emerald-500/40 transition-colors"
              >
                <span className="h-6 w-6 rounded-full bg-[#0A2259] text-emerald-300 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {numMatch[1] || stepCounter}
                </span>
                <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                  {renderInline(numMatch[2])}
                </p>
              </div>
            );
          }

          if (/^[-*]\s+/.test(line)) {
            const clean = line.replace(/^[-*]\s+/, '');
            return (
              <div
                key={i}
                style={{ animationDelay: delay }}
                className="pl-2 flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 animate-fs-in"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2 shrink-0" />
                <p className="leading-relaxed">{renderInline(clean)}</p>
              </div>
            );
          }

          return (
            <p
              key={i}
              style={{ animationDelay: delay }}
              className="text-xs sm:text-sm text-slate-700 leading-relaxed animate-fs-in"
            >
              {renderInline(line)}
            </p>
          );
        })}
      </div>
    </div>
  );
}
