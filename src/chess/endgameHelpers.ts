import { Chess } from 'chess.js';
import type {
  ColorSide,
  EndgameDifficultyRank,
  EndgamePostGameNotes,
  EndgameStarRules,
} from './types.ts';

export interface EndgameMoveReview {
  ply: number;
  moveNumber: number;
  san: string;
  bestSan: string;
  bestFrom?: string;
  bestTo?: string;
  cpLoss: number;
  category: 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
  note: string;
}

export interface EndgamePostGameSummary {
  outcome: 'win' | 'draw' | 'loss';
  reason: string;
  accuracy: number;
  starsEarned: number;
  didComplete: boolean;
  goodMoves: EndgameMoveReview[];
  mistakes: EndgameMoveReview[];
  keyMoment: EndgameMoveReview | null;
  didWellText: string;
  improvementText: string;
  nextLevelPrep: string;
}

export function classifyEndgameMove(params: {
  ply: number;
  playerColor: ColorSide;
  san: string;
  bestSan: string;
  bestFrom?: string;
  bestTo?: string;
  preEvalCp: number;
  postEvalCp: number;
  difficultyRank?: EndgameDifficultyRank | '';
}): EndgameMoveReview {
  const { ply, playerColor, san, bestSan, bestFrom, bestTo, preEvalCp, postEvalCp, difficultyRank } =
    params;
  const moveNumber = Math.floor(ply / 2) + 1;
  const beforeFromSide = playerColor === 'w' ? preEvalCp : -preEvalCp;
  const afterFromSide = playerColor === 'w' ? postEvalCp : -postEvalCp;
  const rawLoss = Math.max(0, beforeFromSide - afterFromSide);
  const cpLoss = san === bestSan ? 0 : Math.min(800, rawLoss);

  let category: EndgameMoveReview['category'] = 'good';
  if (san === bestSan || cpLoss <= 15) {
    category = 'excellent';
  } else if (cpLoss <= 45) {
    category = 'good';
  } else if (cpLoss <= 105) {
    category = 'inaccuracy';
  } else if (cpLoss <= 220) {
    category = 'mistake';
  } else {
    category = 'blunder';
  }

  const isBeginnerOrInter = difficultyRank === 'Beginner' || difficultyRank === 'Intermediate';
  let note = '';
  if (category === 'excellent') {
    note = isBeginnerOrInter
      ? `${san} keeps full control of the endgame and advances your plan.`
      : `${san} finds the top engine continuation.`;
  } else if (category === 'good') {
    note = `${san} is solid and preserves your evaluation (${bestSan ? `engine also liked ${bestSan}` : 'sound choice'}).`;
  } else if (category === 'inaccuracy') {
    note = `Slightly imprecise (${(cpLoss / 100).toFixed(1)} pawns). ${bestSan ? `${bestSan} kept tighter control.` : ''}`;
  } else if (category === 'mistake') {
    note = `Allowed counterplay (-${(cpLoss / 100).toFixed(1)}). ${bestSan ? `${bestSan} was much stronger here.` : ''}`;
  } else {
    note = `Critical slip (-${(cpLoss / 100).toFixed(1)}) that gave the opponent resources. ${bestSan ? `${bestSan} was required.` : ''}`;
  }

  return {
    ply,
    moveNumber,
    san,
    bestSan,
    bestFrom,
    bestTo,
    cpLoss,
    category,
    note,
  };
}

export function computeEndgameAccuracy(reviews: EndgameMoveReview[]): number {
  if (reviews.length === 0) return 85;
  const weightedLoss =
    reviews.reduce((sum, r) => sum + Math.min(400, r.cpLoss), 0) / reviews.length;
  const acc = Math.round(100 * Math.exp(-0.004 * weightedLoss));
  return Math.max(25, Math.min(100, acc));
}

export function estimateEndgameStars(
  accuracy: number,
  hintsUsed: number,
  rules?: EndgameStarRules | null
): number {
  const twoMin = rules?.twoStarMinAccuracy ?? 65;
  const twoMaxHints = rules?.twoStarMaxHints ?? 2;
  const threeMin = rules?.threeStarMinAccuracy ?? 84;
  const threeMaxHints = rules?.threeStarMaxHints ?? 1;
  if (hintsUsed <= threeMaxHints && accuracy >= threeMin) return 3;
  if (hintsUsed <= twoMaxHints && accuracy >= twoMin) return 2;
  return 1;
}

function pieceNameFromSan(san: string): string {
  if (!san) return 'piece';
  if (san.startsWith('O-O')) return 'King & Rook (Castling)';
  const first = san[0];
  if (first === 'K') return 'King';
  if (first === 'Q') return 'Queen';
  if (first === 'R') return 'Rook';
  if (first === 'B') return 'Bishop';
  if (first === 'N') return 'Knight';
  return 'Pawn';
}

export function buildStrategicHint(params: {
  fen: string;
  bestMove: string | null;
  bestFrom?: string;
  bestTo?: string;
  levelHints: string[];
  nextHintCount: number;
  difficultyRank?: EndgameDifficultyRank | '';
}): { text: string; arrow: { from: string; to: string; color: string } | null } {
  const { fen, bestMove, bestFrom, bestTo, levelHints, nextHintCount, difficultyRank } = params;

  if (nextHintCount === 1) {
    if (levelHints[0]) {
      return { text: levelHints[0], arrow: null };
    }
    try {
      const c = new Chess(fen);
      const piece = pieceNameFromSan(bestMove || '');
      return {
        text: `Look at how your ${piece} can improve activity, support passed pawns, or restrict the opponent's King (${c.moves().length} legal moves available).`,
        arrow: null,
      };
    } catch {
      return { text: 'Improve your King activity and look for passed-pawn or cutoff plans.', arrow: null };
    }
  }

  if (nextHintCount === 2) {
    if (levelHints[1]) {
      return { text: levelHints[1], arrow: null };
    }
    const piece = pieceNameFromSan(bestMove || '');
    return {
      text: `Key piece to focus on: your ${piece}${bestFrom ? ` on ${bestFrom}` : ''}. Calculate what happens if it controls central or 7th-rank squares.`,
      arrow: null,
    };
  }

  const piece = pieceNameFromSan(bestMove || '');
  const arrow =
    bestFrom && bestTo ? { from: bestFrom, to: bestTo, color: '#F59E0B' } : null;
  const suffix =
    difficultyRank === 'Grandmaster' || difficultyRank === 'Master'
      ? 'Verify opponent counterplay before committing!'
      : 'This highlighted idea maintains your best endgame evaluation.';

  return {
    text: `Strategic guide: Move your ${piece} from ${bestFrom || 'its current square'} toward ${bestTo || 'an active square'}. ${suffix}`,
    arrow,
  };
}

export function buildEndgamePostGameSummary(params: {
  outcome: 'win' | 'draw' | 'loss';
  reason: string;
  reviews: EndgameMoveReview[];
  hintsUsed: number;
  objectiveType: 'win' | 'defend';
  difficultyRank?: EndgameDifficultyRank | '';
  postgameNotes?: EndgamePostGameNotes | null;
  starRules?: EndgameStarRules | null;
}): EndgamePostGameSummary {
  const {
    outcome,
    reason,
    reviews,
    hintsUsed,
    objectiveType,
    difficultyRank,
    postgameNotes,
    starRules,
  } = params;

  const accuracy = computeEndgameAccuracy(reviews);
  const didComplete = outcome === 'win' || (objectiveType === 'defend' && outcome === 'draw');
  const starsEarned = didComplete ? estimateEndgameStars(accuracy, hintsUsed, starRules) : 0;

  const goodMoves = reviews.filter((r) => r.category === 'excellent' || r.category === 'good').slice(0, 4);
  const mistakes = reviews
    .filter((r) => r.category === 'inaccuracy' || r.category === 'mistake' || r.category === 'blunder')
    .sort((a, b) => b.cpLoss - a.cpLoss)
    .slice(0, 4);

  const keyMoment =
    mistakes[0] ||
    reviews.find((r) => r.category === 'excellent') ||
    reviews[Math.floor(reviews.length / 2)] ||
    null;

  let didWellText = postgameNotes?.goodPlayNote || '';
  if (goodMoves.length > 0) {
    const sample = goodMoves.slice(0, 2).map((m) => `${m.moveNumber}. ${m.san}`).join(', ');
    didWellText = didWellText
      ? `${didWellText} Strong choices included ${sample} (${accuracy}% overall accuracy).`
      : `Solid technique with ${sample}, achieving ${accuracy}% accuracy.`;
  } else if (!didWellText) {
    didWellText = `Completed ${reviews.length} moves with ${accuracy}% accuracy.`;
  }

  let improvementText = '';
  if (mistakes.length > 0) {
    const worst = mistakes[0];
    improvementText = `Largest turning point was Move ${worst.moveNumber} (${worst.san}): ${worst.note}`;
  } else if (outcome === 'loss') {
    improvementText =
      postgameNotes?.watchOutNote ||
      'Keep your King active and double-check opponent pawn races or rook checks before pushing.';
  } else {
    improvementText =
      postgameNotes?.watchOutNote ||
      'Very clean play! Keep minimizing hint usage to lock in 3-star Grandmaster accuracy.';
  }

  const nextLevelPrep =
    postgameNotes?.nextLevelPrep ||
    (difficultyRank === 'Beginner'
      ? 'Remember: activate your King early and place Rooks behind passed pawns.'
      : 'Calculate forcing replies two moves deeper before releasing pawn tension.');

  return {
    outcome,
    reason,
    accuracy,
    starsEarned,
    didComplete,
    goodMoves,
    mistakes,
    keyMoment,
    didWellText,
    improvementText,
    nextLevelPrep,
  };
}

// Local mid-game persistence fallback (also helpful for guests or offline resilience)
const ACTIVE_ENDGAME_PREFIX = 'gambit_endgame_active_v1:';

export interface StoredActiveEndgame {
  fen: string;
  moves: string[];
  evalHistory: number[];
  hintsUsed: number;
  moveStreak?: {
    current: number;
    best: number;
    totalBonusXp: number;
    strongMovesCount: number;
    mistakesCount: number;
  };
  updatedAt: string;
}

export function loadLocalActiveEndgame(levelId: string, userId?: string): StoredActiveEndgame | null {
  try {
    const raw = window.localStorage.getItem(`${ACTIVE_ENDGAME_PREFIX}${userId || 'guest'}:${levelId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredActiveEndgame;
    return parsed && typeof parsed.fen === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLocalActiveEndgame(
  levelId: string,
  state: StoredActiveEndgame,
  userId?: string
): void {
  try {
    window.localStorage.setItem(
      `${ACTIVE_ENDGAME_PREFIX}${userId || 'guest'}:${levelId}`,
      JSON.stringify(state)
    );
  } catch {
    // ignore
  }
}

export function clearLocalActiveEndgame(levelId: string, userId?: string): void {
  try {
    window.localStorage.removeItem(`${ACTIVE_ENDGAME_PREFIX}${userId || 'guest'}:${levelId}`);
  } catch {
    // ignore
  }
}
