import { Chess } from 'chess.js';
import type { OpeningBreakdown, PlayingStyleProfile } from './types.ts';
import { BREAKDOWNS_A } from './breakdownsA.ts';
import { BREAKDOWNS_B } from './breakdownsB.ts';
import { BREAKDOWNS_C } from './breakdownsC.ts';
import { RARE_ADVANCED_BREAKDOWNS } from './rareAdvancedBreakdowns.ts';

export const OPENING_BREAKDOWNS: Record<string, OpeningBreakdown> = {
  ...BREAKDOWNS_A,
  ...BREAKDOWNS_B,
  ...BREAKDOWNS_C,
  ...RARE_ADVANCED_BREAKDOWNS,
};

export function getOpeningBreakdown(openingId: string): OpeningBreakdown | null {
  return OPENING_BREAKDOWNS[openingId] ?? null;
}

export interface MoveValidationIssue {
  section: string;
  label: string;
  moveIndex: number;
  san: string;
  message: string;
}

export interface BreakdownValidationResult {
  openingId: string;
  valid: boolean;
  totalLinesChecked: number;
  issues: MoveValidationIssue[];
}

function checkMoveSequence(
  moves: string[] | undefined,
  section: string,
  label: string,
  issues: MoveValidationIssue[]
): boolean {
  if (!moves || moves.length === 0) return false;
  const chess = new Chess();
  for (let i = 0; i < moves.length; i++) {
    const raw = moves[i]?.trim();
    if (!raw) continue;
    try {
      const result = chess.move(raw);
      if (!result) {
        issues.push({
          section,
          label,
          moveIndex: i + 1,
          san: raw,
          message: `Illegal move "${raw}" at ply ${i + 1}`,
        });
        return true;
      }
    } catch {
      issues.push({
        section,
        label,
        moveIndex: i + 1,
        san: raw,
        message: `Illegal move "${raw}" at ply ${i + 1}`,
      });
      return true;
    }
  }
  return true;
}

export function validateBreakdownMoves(breakdown: OpeningBreakdown): BreakdownValidationResult {
  const issues: MoveValidationIssue[] = [];
  let totalLinesChecked = 0;

  for (const mistake of breakdown.mistakesToAvoid || []) {
    if (mistake.demoMoves && mistake.demoMoves.length > 0) {
      if (checkMoveSequence(mistake.demoMoves, 'mistakesToAvoid', mistake.title, issues)) {
        totalLinesChecked++;
      }
    }
  }

  for (const variation of breakdown.variationGuides || []) {
    if (variation.moves && variation.moves.length > 0) {
      if (checkMoveSequence(variation.moves, 'variationGuides', variation.name, issues)) {
        totalLinesChecked++;
      }
    }
  }

  if (breakdown.exampleGame?.moves && breakdown.exampleGame.moves.length > 0) {
    if (checkMoveSequence(breakdown.exampleGame.moves, 'exampleGame', breakdown.exampleGame.title, issues)) {
      totalLinesChecked++;
    }
  }

  return {
    openingId: breakdown.openingId,
    valid: issues.length === 0,
    totalLinesChecked,
    issues,
  };
}

export function computeCompleteness(breakdown: OpeningBreakdown): 'verified' | 'complete' | 'needs_review' {
  const validation = validateBreakdownMoves(breakdown);
  if (!validation.valid) return 'needs_review';

  const hasCore =
    Boolean(breakdown.strategyPreview?.trim()) &&
    Boolean(breakdown.whatIsItAbout?.trim()) &&
    Boolean(breakdown.strategy?.whitePlan?.trim()) &&
    Boolean(breakdown.strategy?.blackPlan?.trim()) &&
    (breakdown.advantages?.length ?? 0) >= 3 &&
    (breakdown.disadvantages?.length ?? 0) >= 2 &&
    (breakdown.mistakesToAvoid?.length ?? 0) >= 5 &&
    (breakdown.variationGuides?.length ?? 0) >= 2;

  if (!hasCore) return 'needs_review';
  return 'verified';
}

export interface StyleMatchResult {
  score: number; // 0-100
  label: 'Strong Match' | 'Good Fit' | 'Worth Exploring' | 'Stretch Goal';
  reasons: string[];
}

export function computeStyleMatch(
  profile: PlayingStyleProfile | null | undefined,
  breakdown: OpeningBreakdown
): StyleMatchResult | null {
  if (!profile) return null;

  let score = 50;
  const reasons: string[] = [];

  // Experience vs difficulty rating (1-5)
  const expIdeal: Record<PlayingStyleProfile['experience'], number> = {
    beginner: 1.5,
    casual: 2.3,
    intermediate: 3.3,
    advanced: 4.5,
  };
  const diffGap = Math.abs(breakdown.difficultyRating - expIdeal[profile.experience]);
  if (diffGap <= 0.8) {
    score += 20;
    reasons.push(`Difficulty (${breakdown.difficultyRating}/5) matches your ${profile.experience} level.`);
  } else if (diffGap <= 1.6) {
    score += 8;
    reasons.push(`Manageable challenge for a ${profile.experience} player.`);
  } else {
    score -= 12;
    reasons.push(
      breakdown.difficultyRating > expIdeal[profile.experience]
        ? `Rated ${breakdown.difficultyRating}/5 — more complex than your current level.`
        : `Straightforward ${breakdown.difficultyRating}/5 opening below your experience tier.`
    );
  }

  // Playing style tags
  const tags = new Set(breakdown.styleTags);
  if (profile.style === 'attacking' && (tags.has('attacking') || tags.has('gambit'))) {
    score += 18;
    reasons.push('Matches your love for attacking initiative.');
  } else if (profile.style === 'positional' && (tags.has('positional') || tags.has('solid') || tags.has('system'))) {
    score += 18;
    reasons.push('Fits your preference for positional control.');
  } else if (profile.style === 'counterattacking' && tags.has('counterattacking')) {
    score += 20;
    reasons.push('Built for counterattacking players like you.');
  } else if (profile.style === 'balanced' && ((tags.has('positional') && tags.has('attacking')) || tags.has('solid'))) {
    score += 15;
    reasons.push('Offers balanced plans combining structure and activity.');
  }

  // Tempo preference
  if (profile.tempo === 'tactical' && (tags.has('tactical') || tags.has('gambit'))) {
    score += 10;
    reasons.push('Creates sharp tactical opportunities.');
  } else if (profile.tempo === 'patient' && (tags.has('solid') || tags.has('system') || tags.has('positional'))) {
    score += 10;
    reasons.push('Rewards patient maneuvering over frantic calculation.');
  } else if (profile.tempo === 'flexible') {
    score += 6;
    reasons.push('Adaptable across both quiet and sharp games.');
  }

  // Memorization comfort
  const mem = breakdown.whoShouldPlay.memorizationLoad;
  if (profile.memorizationComfort === 'low') {
    if (mem === 'Low') {
      score += 10;
      reasons.push('Low memorization load keeps study quick.');
    } else if (mem === 'High' || mem === 'Very High') {
      score -= 16;
      reasons.push(`${mem} memorization load may feel heavy.`);
    }
  } else if (profile.memorizationComfort === 'medium') {
    if (mem === 'Low' || mem === 'Moderate') score += 5;
    if (mem === 'Very High') score -= 8;
  } else if (profile.memorizationComfort === 'high' && (mem === 'High' || mem === 'Very High')) {
    score += 8;
    reasons.push('Rewards deep theoretical preparation.');
  }

  const clamped = Math.max(15, Math.min(99, Math.round(score)));
  const label: StyleMatchResult['label'] =
    clamped >= 82 ? 'Strong Match' : clamped >= 65 ? 'Good Fit' : clamped >= 48 ? 'Worth Exploring' : 'Stretch Goal';

  return { score: clamped, label, reasons: reasons.slice(0, 3) };
}
