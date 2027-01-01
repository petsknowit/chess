import type { ColorSide } from './types.ts';

export type MoveQualityTier =
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export type MoveStreakEvent = 'none' | 'increment' | 'hold' | 'reset';

export interface StreakTierInfo {
  id: 'idle' | 'spark' | 'roll' | 'hot' | 'unstoppable' | 'grandmaster';
  label: string;
  multiplier: number;
  minStreak: number;
}

export interface MoveStreakState {
  current: number;
  best: number;
  totalBonusXp: number;
  strongMovesCount: number;
  mistakesCount: number;
  lastMoveQuality: MoveQualityTier | null;
  lastCpLoss: number | null;
  lastXpEarned: number;
  lastBestSan: string | null;
  lastEvaluatedSan: string | null;
  lastEvent: MoveStreakEvent;
  brokenFrom: number;
  isAnalyzing: boolean;
}

export interface PersistedMoveStreak {
  current: number;
  best: number;
  totalBonusXp: number;
  strongMovesCount: number;
  mistakesCount: number;
}

export const INITIAL_MOVE_STREAK: MoveStreakState = {
  current: 0,
  best: 0,
  totalBonusXp: 0,
  strongMovesCount: 0,
  mistakesCount: 0,
  lastMoveQuality: null,
  lastCpLoss: null,
  lastXpEarned: 0,
  lastBestSan: null,
  lastEvaluatedSan: null,
  lastEvent: 'none',
  brokenFrom: 0,
  isAnalyzing: false,
};

/** Thresholds (centipawns lost from the mover's perspective). */
export const MOVE_QUALITY_THRESHOLDS = {
  BEST_MAX_LOSS: 10,
  EXCELLENT_MAX_LOSS: 25,
  GOOD_MAX_LOSS: 50,
  INACCURACY_MAX_LOSS: 105,
  MISTAKE_MAX_LOSS: 220,
} as const;

export const STREAK_TIERS: readonly StreakTierInfo[] = [
  { id: 'grandmaster', label: 'Grandmaster Flow', multiplier: 3, minStreak: 12 },
  { id: 'unstoppable', label: 'Unstoppable', multiplier: 2.5, minStreak: 8 },
  { id: 'hot', label: 'Hot Streak', multiplier: 2, minStreak: 5 },
  { id: 'roll', label: 'On a Roll', multiplier: 1.5, minStreak: 3 },
  { id: 'spark', label: 'Warming Up', multiplier: 1, minStreak: 1 },
  { id: 'idle', label: 'Ready', multiplier: 1, minStreak: 0 },
];

export function getStreakTier(streakCount: number): StreakTierInfo {
  const safe = Math.max(0, Math.floor(streakCount));
  for (const tier of STREAK_TIERS) {
    if (safe >= tier.minStreak) return tier;
  }
  return STREAK_TIERS[STREAK_TIERS.length - 1];
}

/**
 * Escalating XP reward granted for each consecutive strong move.
 * Longer streaks unlock higher multipliers (×1.5 at 3, ×2 at 5, ×2.5 at 8, ×3 at 12+).
 */
export function getStreakMoveXpReward(nextStreakCount: number, quality: MoveQualityTier): number {
  if (nextStreakCount <= 0 || !isStrongMoveQuality(quality)) return 0;

  const tier = getStreakTier(nextStreakCount);
  // Base scales smoothly with streak length so every consecutive strong move feels better
  const baseByStreak =
    nextStreakCount === 1
      ? 2
      : nextStreakCount === 2
        ? 4
        : nextStreakCount <= 4
          ? 6
          : nextStreakCount <= 7
            ? 8
            : nextStreakCount <= 11
              ? 10
              : 12;

  const precisionBonus = quality === 'best' ? 2 : quality === 'excellent' ? 1 : 0;
  return Math.round((baseByStreak + precisionBonus) * tier.multiplier);
}

export function isStrongMoveQuality(quality: MoveQualityTier): boolean {
  return quality === 'best' || quality === 'excellent' || quality === 'good';
}

export function isStreakBreakingQuality(quality: MoveQualityTier): boolean {
  return quality === 'mistake' || quality === 'blunder';
}

export function getMoveQualityLabel(quality: MoveQualityTier): string {
  switch (quality) {
    case 'best':
      return 'Best';
    case 'excellent':
      return 'Excellent';
    case 'good':
      return 'Good';
    case 'inaccuracy':
      return 'Inaccuracy';
    case 'mistake':
      return 'Mistake';
    case 'blunder':
      return 'Blunder';
  }
}

export interface EngineMoveClassification {
  quality: MoveQualityTier;
  cpLoss: number;
  san: string;
  bestSan: string | null;
}

/**
 * Classifies a player's move strictly from real engine evaluations (in centipawns,
 * White's perspective). Correctly handles mate scores and exact best-move matches.
 */
export function classifyMoveFromEngine(params: {
  side: ColorSide;
  san: string;
  bestSan: string | null;
  preEvalCp: number;
  postEvalCp: number;
}): EngineMoveClassification {
  const { side, san, bestSan, preEvalCp, postEvalCp } = params;
  const normalizeSan = (s: string) => s.replace(/[!?+#]+$/g, '');
  const matchedBest = Boolean(bestSan && normalizeSan(san) === normalizeSan(bestSan));

  if (matchedBest) {
    return { quality: 'best', cpLoss: 0, san, bestSan };
  }

  const beforeForMover = side === 'w' ? preEvalCp : -preEvalCp;
  const afterForMover = side === 'w' ? postEvalCp : -postEvalCp;

  // Handle forced-mate score bands (> 80000 in engineWorker) cleanly
  const isMateBefore = Math.abs(beforeForMover) >= 80000;
  const isMateAfter = Math.abs(afterForMover) >= 80000;

  let cpLoss = 0;
  if (isMateBefore && beforeForMover > 0 && isMateAfter && afterForMover > 0) {
    // Both deliver mate; slight delay is at most an inaccuracy unless drastically slower
    cpLoss = Math.max(0, beforeForMover - afterForMover) > 150 ? 60 : 5;
  } else if (isMateBefore && beforeForMover > 0 && (!isMateAfter || afterForMover <= 0)) {
    cpLoss = afterForMover >= 300 ? 180 : 650;
  } else if (isMateAfter && afterForMover < 0) {
    cpLoss = 800;
  } else {
    cpLoss = Math.max(0, Math.min(900, Math.round(beforeForMover - afterForMover)));
  }

  let quality: MoveQualityTier;
  if (cpLoss <= MOVE_QUALITY_THRESHOLDS.BEST_MAX_LOSS) {
    quality = 'best';
  } else if (cpLoss <= MOVE_QUALITY_THRESHOLDS.EXCELLENT_MAX_LOSS) {
    quality = 'excellent';
  } else if (cpLoss <= MOVE_QUALITY_THRESHOLDS.GOOD_MAX_LOSS) {
    quality = 'good';
  } else if (cpLoss <= MOVE_QUALITY_THRESHOLDS.INACCURACY_MAX_LOSS) {
    quality = 'inaccuracy';
  } else if (cpLoss <= MOVE_QUALITY_THRESHOLDS.MISTAKE_MAX_LOSS) {
    quality = 'mistake';
  } else {
    quality = 'blunder';
  }

  return { quality, cpLoss, san, bestSan };
}

/**
 * Pure state transition for updating a player's move streak after an engine evaluation.
 * - Strong moves (`best` / `excellent` / `good`): increment streak & award escalating XP.
 * - Minor inaccuracies: hold the current streak without resetting or rewarding.
 * - Significant mistakes (`mistake` / `blunder`): reset streak to 0.
 */
export function applyEvaluatedMoveToStreak(
  prev: MoveStreakState,
  classification: EngineMoveClassification,
  options?: { awardXp?: boolean }
): { next: MoveStreakState; xpAwarded: number; tier: StreakTierInfo } {
  const allowXp = options?.awardXp !== false;
  const { quality, cpLoss, san, bestSan } = classification;

  if (isStrongMoveQuality(quality)) {
    const nextCount = prev.current + 1;
    const xpAwarded = allowXp ? getStreakMoveXpReward(nextCount, quality) : 0;
    const nextTier = getStreakTier(nextCount);
    return {
      xpAwarded,
      tier: nextTier,
      next: {
        current: nextCount,
        best: Math.max(prev.best, nextCount),
        totalBonusXp: prev.totalBonusXp + xpAwarded,
        strongMovesCount: prev.strongMovesCount + 1,
        mistakesCount: prev.mistakesCount,
        lastMoveQuality: quality,
        lastCpLoss: cpLoss,
        lastXpEarned: xpAwarded,
        lastBestSan: bestSan,
        lastEvaluatedSan: san,
        lastEvent: 'increment',
        brokenFrom: 0,
        isAnalyzing: false,
      },
    };
  }

  if (isStreakBreakingQuality(quality)) {
    const brokenFrom = prev.current;
    return {
      xpAwarded: 0,
      tier: getStreakTier(0),
      next: {
        current: 0,
        best: prev.best,
        totalBonusXp: prev.totalBonusXp,
        strongMovesCount: prev.strongMovesCount,
        mistakesCount: prev.mistakesCount + 1,
        lastMoveQuality: quality,
        lastCpLoss: cpLoss,
        lastXpEarned: 0,
        lastBestSan: bestSan,
        lastEvaluatedSan: san,
        lastEvent: brokenFrom > 0 ? 'reset' : 'none',
        brokenFrom,
        isAnalyzing: false,
      },
    };
  }

  // Minor inaccuracy: preserve streak without incrementing or awarding bonus XP
  return {
    xpAwarded: 0,
    tier: getStreakTier(prev.current),
    next: {
      ...prev,
      lastMoveQuality: quality,
      lastCpLoss: cpLoss,
      lastXpEarned: 0,
      lastBestSan: bestSan,
      lastEvaluatedSan: san,
      lastEvent: 'hold',
      brokenFrom: 0,
      isAnalyzing: false,
    },
  };
}

export function restoreMoveStreak(saved?: PersistedMoveStreak | null): MoveStreakState {
  if (!saved) return INITIAL_MOVE_STREAK;
  const current = Math.max(0, Math.floor(saved.current || 0));
  const best = Math.max(current, Math.floor(saved.best || 0));
  return {
    ...INITIAL_MOVE_STREAK,
    current,
    best,
    totalBonusXp: Math.max(0, Math.floor(saved.totalBonusXp || 0)),
    strongMovesCount: Math.max(0, Math.floor(saved.strongMovesCount || 0)),
    mistakesCount: Math.max(0, Math.floor(saved.mistakesCount || 0)),
  };
}

export function toPersistedMoveStreak(state: MoveStreakState): PersistedMoveStreak {
  return {
    current: state.current,
    best: state.best,
    totalBonusXp: state.totalBonusXp,
    strongMovesCount: state.strongMovesCount,
    mistakesCount: state.mistakesCount,
  };
}

/** Map EndgameWorldArena review categories to the shared MoveQualityTier. */
export function mapEndgameCategoryToQuality(
  category: 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder',
  cpLoss: number,
  san: string,
  bestSan?: string
): MoveQualityTier {
  if (category === 'excellent') {
    const clean = (s: string) => s.replace(/[!?+#]+$/g, '');
    if ((bestSan && clean(san) === clean(bestSan)) || cpLoss <= MOVE_QUALITY_THRESHOLDS.BEST_MAX_LOSS) {
      return 'best';
    }
    return 'excellent';
  }
  return category;
}
