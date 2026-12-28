'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface ConceptHintProps {
  readonly term: string;
  readonly summary: string;
  readonly impact?: string;
  readonly tone?: 'brand' | 'owner';
  readonly compact?: boolean;
}

/**
 * Clickable / hoverable concept explainer popover (DADS v2.18.5 compliant).
 * Works cleanly on both Desktop (click or hover) and Mobile (tap toggle).
 */
export default function ConceptHint({
  term,
  summary,
  impact,
  tone = 'brand',
  compact = false,
}: ConceptHintProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  const accentBorder = tone === 'owner' ? 'border-[#6f23d0]' : 'border-[#0066be]';
  const accentText = tone === 'owner' ? 'text-[#5109ad]' : 'text-[#00428c]';
  const accentSoft = tone === 'owner' ? 'bg-[#f1eafa]' : 'bg-[#f0f9ff]';
  const activeBtn =
    tone === 'owner'
      ? 'bg-[#5109ad] border-[#5109ad] text-white'
      : 'bg-[#00428c] border-[#00428c] text-white';

  return (
    <span ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`${term}の解説を表示`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center gap-1 rounded-full border font-bold cursor-pointer transition-colors ${
          compact ? 'min-h-[26px] px-2 text-[10px]' : 'min-h-[30px] px-2.5 text-[11px]'
        } ${
          open
            ? activeBtn
            : `bg-white ${accentBorder} ${accentText} hover:${accentSoft}`
        }`}
      >
        <HelpCircle className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} aria-hidden="true" />
        <span>解説</span>
      </button>

      {open && (
        <div
          id={popoverId}
          role="region"
          aria-label={`${term}の解説`}
          className={`absolute left-0 top-full mt-1.5 z-40 w-[290px] sm:w-[320px] rounded-lg bg-white border-2 ${accentBorder} shadow-lg p-3.5 text-left space-y-2`}
        >
          <div className="flex items-start justify-between gap-2">
            <span className={`text-[12px] font-bold ${accentText} leading-snug`}>
              {term}とは？
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="解説を閉じる"
              className="min-w-[28px] min-h-[28px] -mt-1 -mr-1 rounded border border-[#949494] bg-white hover:bg-[#f2f2f2] text-[#1a1a1a] inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[12px] text-[#1a1a1a] leading-relaxed font-normal">{summary}</p>
          {impact && (
            <div className={`rounded px-2.5 py-1.5 ${accentSoft} border ${accentBorder} text-[11px] text-[#1a1a1a] leading-relaxed font-normal`}>
              <strong className={accentText}>査定への影響: </strong>
              {impact}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
