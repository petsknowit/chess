import React from 'react';
import type { ColorSide } from '../../chess/types.ts';
import { formatEvalCp } from '../../chess/trainingHelpers.ts';

interface EvalBarProps {
  evalCp: number;
  orientation?: ColorSide;
  variant?: 'vertical' | 'horizontal';
  className?: string;
}

function cpToWhitePct(cp: number): number {
  if (cp >= 9000) return 100;
  if (cp <= -9000) return 0;
  // Smooth sigmoid-like mapping capped between 4% and 96%
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return Math.round(50 + 46 * Math.tanh(clamped / 380));
}

export const EvalBar: React.FC<EvalBarProps> = ({
  evalCp,
  orientation = 'w',
  variant = 'vertical',
  className = '',
}) => {
  const whitePct = cpToWhitePct(evalCp);
  const label = formatEvalCp(evalCp);
  const whiteWinning = evalCp >= 0;

  if (variant === 'horizontal') {
    return (
      <div
        className={`relative h-5 w-full overflow-hidden rounded-lg border border-slate-300 bg-[#101827] dark:border-slate-700 ${className}`}
        title={`Position evaluation: ${label}`}
      >
        <div
          className="h-full bg-[#F8FAFC] transition-all duration-300"
          style={{ width: `${whitePct}%` }}
        />
        <span
          className={`pointer-events-none absolute top-0 bottom-0 flex items-center font-mono text-[10px] font-bold tabular-nums ${
            whiteWinning ? 'left-2 text-[#101827]' : 'right-2 text-[#F8FAFC]'
          }`}
        >
          {label}
        </span>
      </div>
    );
  }

  const whiteOnBottom = orientation === 'w';
  return (
    <div
      className={`relative flex w-6 shrink-0 flex-col overflow-hidden rounded-lg border border-slate-300 bg-[#101827] dark:border-slate-700 ${className}`}
      title={`Position evaluation: ${label}`}
    >
      {whiteOnBottom ? (
        <>
          <div className="bg-[#101827] transition-all duration-300" style={{ height: `${100 - whitePct}%` }} />
          <div className="bg-[#F8FAFC] transition-all duration-300" style={{ height: `${whitePct}%` }} />
        </>
      ) : (
        <>
          <div className="bg-[#F8FAFC] transition-all duration-300" style={{ height: `${whitePct}%` }} />
          <div className="bg-[#101827] transition-all duration-300" style={{ height: `${100 - whitePct}%` }} />
        </>
      )}
      <span
        className={`pointer-events-none absolute inset-x-0 text-center font-mono text-[9px] font-bold leading-none tabular-nums ${
          whiteOnBottom
            ? whiteWinning
              ? 'bottom-1 text-[#101827]'
              : 'top-1 text-[#F8FAFC]'
            : whiteWinning
              ? 'top-1 text-[#101827]'
              : 'bottom-1 text-[#F8FAFC]'
        }`}
      >
        {label}
      </span>
    </div>
  );
};
