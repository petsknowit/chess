import React from 'react';
import { Award, Flame, Loader2, RotateCcw, Sparkles, Zap } from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import {
  getMoveQualityLabel,
  getStreakTier,
  type MoveQualityTier,
  type MoveStreakState,
} from '../../chess/moveStreaks.ts';

interface MoveStreakBadgeProps {
  streak: MoveStreakState;
  /** Whether streak XP bonuses are actively awarded in the current mode. */
  rewardsActive?: boolean;
  /** Optional compact label when in free/2P mode (e.g. "Analysis Mode"). */
  modeLabel?: string;
  /** Force dark-surface styling (e.g. Endgame World modal). */
  forceDark?: boolean;
  className?: string;
}

const QUALITY_STYLES: Record<MoveQualityTier, { light: string; dark: string }> = {
  best: {
    light: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/35',
    dark: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  excellent: {
    light: 'bg-teal-500/15 text-teal-700 border-teal-500/35',
    dark: 'bg-teal-500/15 text-teal-300 border-teal-500/35',
  },
  good: {
    light: 'bg-sky-500/15 text-sky-700 border-sky-500/35',
    dark: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  inaccuracy: {
    light: 'bg-amber-500/15 text-amber-700 border-amber-500/35',
    dark: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  mistake: {
    light: 'bg-orange-500/15 text-orange-700 border-orange-500/40',
    dark: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  },
  blunder: {
    light: 'bg-rose-500/15 text-rose-700 border-rose-500/40',
    dark: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  },
};

export const MoveStreakBadge: React.FC<MoveStreakBadgeProps> = ({
  streak,
  rewardsActive = true,
  modeLabel,
  forceDark = false,
  className = '',
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const tier = getStreakTier(streak.current);

  const isReset = streak.lastEvent === 'reset' && streak.brokenFrom > 0;
  const isHot = streak.current >= 5;
  const isRoll = streak.current >= 3;

  const containerTone = forceDark
    ? isReset
      ? 'border-rose-500/45 bg-rose-950/35 text-rose-100'
      : streak.current >= 12
        ? 'border-cyan-400/55 bg-gradient-to-r from-cyan-950/60 via-slate-900/90 to-amber-950/50 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
        : streak.current >= 8
          ? 'border-orange-400/55 bg-gradient-to-r from-orange-950/60 to-amber-950/50 text-orange-100 shadow-[0_0_14px_rgba(249,115,22,0.2)]'
          : isHot
            ? 'border-amber-400/50 bg-amber-950/45 text-amber-100'
            : isRoll
              ? 'border-amber-500/35 bg-slate-900/80 text-slate-100'
              : 'border-slate-700/70 bg-slate-900/70 text-slate-200'
    : isReset
      ? 'border-rose-400/50 bg-rose-50 text-rose-900 dark:border-rose-500/45 dark:bg-rose-950/35 dark:text-rose-100'
      : streak.current >= 12
        ? 'border-cyan-500/50 bg-cyan-50/90 text-cyan-950 shadow-[0_0_16px_rgba(34,211,238,0.18)] dark:border-cyan-400/55 dark:bg-gradient-to-r dark:from-cyan-950/60 dark:via-[#182235] dark:to-amber-950/45 dark:text-cyan-100'
        : streak.current >= 8
          ? 'border-orange-500/50 bg-orange-50/90 text-orange-950 shadow-[0_0_14px_rgba(249,115,22,0.18)] dark:border-orange-400/55 dark:bg-gradient-to-r dark:from-orange-950/60 dark:to-amber-950/45 dark:text-orange-100'
          : isHot
            ? 'border-amber-500/45 bg-amber-50/90 text-amber-950 dark:border-amber-400/50 dark:bg-amber-950/40 dark:text-amber-100'
            : isRoll
              ? 'border-amber-400/45 bg-white text-slate-900 dark:border-amber-500/40 dark:bg-[#202D42] dark:text-[#F8FAFC]'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#CBD5E1]';

  const iconColor =
    streak.current >= 12
      ? 'text-cyan-500 dark:text-cyan-300'
      : streak.current >= 8
        ? 'text-orange-500 dark:text-orange-400'
        : isHot
          ? 'text-amber-500 dark:text-amber-400'
          : isRoll
            ? 'text-amber-500 dark:text-[#E5B85C]'
            : isReset
              ? 'text-rose-500 dark:text-rose-400'
              : 'text-slate-400 dark:text-slate-500';

  const qualityStyle = streak.lastMoveQuality
    ? forceDark
      ? QUALITY_STYLES[streak.lastMoveQuality].dark
      : `${QUALITY_STYLES[streak.lastMoveQuality].light} dark:${QUALITY_STYLES[streak.lastMoveQuality].dark}`
    : '';

  return (
    <div
      data-testid="move-streak-badge"
      data-streak-count={streak.current}
      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] transition-all duration-200 sm:px-3 sm:text-xs ${
        isCartoon ? 'rounded-2xl border-2' : 'rounded-xl border'
      } ${containerTone} ${className}`}
    >
      {/* Left: Streak flame + count + multiplier */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <span className={`inline-flex shrink-0 items-center ${iconColor}`}>
          {streak.isAnalyzing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin sm:h-4 sm:w-4" />
          ) : isReset ? (
            <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          ) : streak.current >= 12 ? (
            <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          ) : streak.current >= 3 ? (
            <Flame className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          ) : (
            <Zap className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          )}
        </span>

        <span className="truncate font-bold tracking-tight">
          {streak.isAnalyzing ? (
            <span className="font-semibold opacity-80">Analyzing move…</span>
          ) : isReset ? (
            <span>
              Streak reset{' '}
              <span className="font-mono text-[10px] font-semibold opacity-80">
                (was {streak.brokenFrom})
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span>
                Streak{' '}
                <strong className="font-mono text-xs font-black tabular-nums sm:text-sm">
                  {streak.current}
                </strong>
              </span>
              {tier.multiplier > 1 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black leading-none tabular-nums ${
                    streak.current >= 12
                      ? 'bg-cyan-500/20 text-cyan-700 dark:bg-cyan-400/25 dark:text-cyan-200'
                      : streak.current >= 8
                        ? 'bg-orange-500/20 text-orange-700 dark:bg-orange-400/25 dark:text-orange-200'
                        : 'bg-amber-500/20 text-amber-800 dark:bg-[#E5B85C]/25 dark:text-[#E5B85C]'
                  }`}
                >
                  ×{tier.multiplier}
                </span>
              )}
            </span>
          )}
        </span>

        {/* Last move quality tag */}
        {!streak.isAnalyzing && streak.lastMoveQuality && (
          <span
            className={`hidden shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none sm:inline-flex ${qualityStyle}`}
            title={
              streak.lastCpLoss !== null && streak.lastCpLoss > 0
                ? `${streak.lastEvaluatedSan || 'Move'} (-${(streak.lastCpLoss / 100).toFixed(2)})${
                    streak.lastBestSan && streak.lastBestSan !== streak.lastEvaluatedSan
                      ? ` · Best: ${streak.lastBestSan}`
                      : ''
                  }`
                : `${streak.lastEvaluatedSan || 'Move'} matches top engine line`
            }
          >
            {getMoveQualityLabel(streak.lastMoveQuality)}
            {streak.lastEvent === 'reset' && streak.lastBestSan && streak.lastBestSan !== streak.lastEvaluatedSan ? (
              <span className="opacity-80">· {streak.lastBestSan}</span>
            ) : null}
          </span>
        )}
      </div>

      {/* Right: Last XP earned / Best streak / mode note */}
      <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] tabular-nums sm:text-[11px]">
        {!streak.isAnalyzing && streak.lastXpEarned > 0 && rewardsActive && (
          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-black text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            +{streak.lastXpEarned} XP
          </span>
        )}

        {streak.best > 0 ? (
          <span
            className="inline-flex items-center gap-1 font-semibold opacity-75"
            title={`Best streak this game: ${streak.best}${
              rewardsActive && streak.totalBonusXp > 0
                ? ` · Total streak bonus: +${streak.totalBonusXp} XP`
                : ''
            }`}
          >
            <Award className="h-3 w-3 text-amber-500 dark:text-[#E5B85C]" />
            <span>{streak.best}</span>
          </span>
        ) : modeLabel ? (
          <span className="text-[10px] font-medium opacity-60">{modeLabel}</span>
        ) : (
          <span className="hidden text-[10px] font-medium opacity-55 sm:inline">
            {rewardsActive ? 'Engine graded' : 'Analysis only'}
          </span>
        )}
      </div>
    </div>
  );
};
