import { Chess, type Square } from 'chess.js';
import type { BoardArrow, ColorSide, Opening, ReviewItem } from './types.ts';

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const CENTER_BONUS = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

/**
 * Fast synchronous position evaluation (centipawns, positive = White better).
 */
export function evaluatePositionSimple(fen: string): number {
  let c: Chess;
  try {
    c = new Chess(fen);
  } catch {
    return 0;
  }
  if (c.isCheckmate()) return c.turn() === 'w' ? -9900 : 9900;
  if (c.isDraw() || c.isStalemate()) return 0;

  let score = 0;
  const board = c.board();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (!p) continue;
      const sq = `${files[f]}${8 - r}`;
      let val = PIECE_VALUES[p.type] || 0;
      if (p.type === 'p' || p.type === 'n' || p.type === 'b') {
        if (CENTER_BONUS.has(sq)) val += 22;
        else if (EXTENDED_CENTER.has(sq)) val += 8;
      }
      if (p.type === 'p') {
        const advance = p.color === 'w' ? 6 - r : r - 1;
        val += Math.max(0, advance * 6);
      }
      score += p.color === 'w' ? val : -val;
    }
  }
  if (c.inCheck()) {
    score += c.turn() === 'w' ? -35 : 35;
  }
  return Math.round(score);
}

export function formatEvalCp(cp: number): string {
  if (Math.abs(cp) >= 9000) return cp > 0 ? '+M' : '-M';
  return `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
}

/**
 * Compute red arrows showing the opponent's sharpest immediate threats
 * (checks, captures of undefended or higher-value pieces).
 */
export function computeThreatArrows(fen: string, maxArrows = 3): BoardArrow[] {
  let c: Chess;
  try {
    c = new Chess(fen);
  } catch {
    return [];
  }
  const parts = fen.split(' ');
  const oppColor: ColorSide = c.turn() === 'w' ? 'b' : 'w';
  parts[1] = oppColor;
  parts[3] = '-';

  let oppChess: Chess;
  try {
    oppChess = new Chess(parts.join(' '));
  } catch {
    return [];
  }

  const moves = oppChess.moves({ verbose: true });
  const scored: { arrow: BoardArrow; score: number }[] = [];

  for (const m of moves) {
    let score = 0;
    if (m.captured) {
      const capVal = PIECE_VALUES[m.captured] || 0;
      const attVal = PIECE_VALUES[m.piece] || 0;
      if (capVal > attVal) score += capVal - attVal + 120;
      else if (capVal >= 300) score += 90;
    }
    if (m.san.includes('#')) score += 2000;
    else if (m.san.includes('+')) score += 70;
    if (score >= 70) {
      scored.push({
        arrow: { from: m.from, to: m.to, color: '#EF4444' },
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const out: BoardArrow[] = [];
  for (const s of scored) {
    const key = `${s.arrow.from}-${s.arrow.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s.arrow);
    if (out.length >= maxArrows) break;
  }
  return out;
}

/**
 * Derive directional arrow for a SAN move in a given FEN position.
 */
export function buildMoveArrow(fen: string, san: string, color = '#22C55E'): BoardArrow | null {
  try {
    const c = new Chess(fen);
    const clean = san.replace(/[!?+#]/g, '');
    const moves = c.moves({ verbose: true });
    const match =
      moves.find((m) => m.san === san) ||
      moves.find((m) => m.san.replace(/[!?+#]/g, '') === clean);
    if (!match) return null;
    return { from: match.from, to: match.to, color };
  } catch {
    return null;
  }
}

export interface RefutationResult {
  wrongSan: string;
  replySan: string;
  afterWrongFen: string;
  arrow: BoardArrow;
  reason: string;
  swingCp: number;
}

/**
 * Explains "Why not?" by playing the user's wrong move and finding
 * the opponent's sharpest concrete reply.
 */
export function computeRefutation(fen: string, wrongSan: string): RefutationResult | null {
  let c: Chess;
  try {
    c = new Chess(fen);
  } catch {
    return null;
  }
  const mover = c.turn();
  const baseEval = evaluatePositionSimple(fen);
  let played;
  try {
    played = c.move(wrongSan);
  } catch {
    return null;
  }
  if (!played) return null;

  const afterWrongFen = c.fen();
  const moves = c.moves({ verbose: true });
  if (moves.length === 0) return null;

  let bestMove = moves[0];
  let bestScoreForOpp = -Infinity;

  for (const m of moves) {
    const clone = new Chess(afterWrongFen);
    clone.move(m);
    const ev = evaluatePositionSimple(clone.fen());
    const scoreForOpp = mover === 'w' ? -ev : ev;
    if (scoreForOpp > bestScoreForOpp) {
      bestScoreForOpp = scoreForOpp;
      bestMove = m;
    }
  }

  const evalForMoverBefore = mover === 'w' ? baseEval : -baseEval;
  const evalForMoverAfter = -bestScoreForOpp;
  const swingCp = Math.max(0, evalForMoverBefore - evalForMoverAfter);

  let reason = `Opponent replies ${bestMove.san}`;
  if (bestMove.san.includes('#')) {
    reason = `Allows checkmate after ${bestMove.san}!`;
  } else if (bestMove.captured && (PIECE_VALUES[bestMove.captured] || 0) >= 300) {
    const names: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
    reason = `Drops the ${names[bestMove.captured] || 'piece'} to ${bestMove.san} (${(swingCp / 100).toFixed(1)} swing).`;
  } else if (bestMove.san.includes('+')) {
    reason = `Opponent seizes the initiative with check: ${bestMove.san}.`;
  } else {
    reason = `Gives opponent a strong reply: ${bestMove.san} (${swingCp > 0 ? `-${(swingCp / 100).toFixed(1)}` : 'better position'}).`;
  }

  return {
    wrongSan: played.san,
    replySan: bestMove.san,
    afterWrongFen,
    arrow: { from: bestMove.from, to: bestMove.to, color: '#EF4444' },
    reason,
    swingCp,
  };
}

/**
 * Extract up to 3 worst player mistakes/blunders from a finished game
 * and convert them into spaced-repetition ReviewItem entries.
 */
export function extractGameBlunders(
  moves: string[],
  evalHistory: number[],
  playerColor: ColorSide,
  openingId: string | null,
  openingName: string
): ReviewItem[] {
  if (moves.length < 4 || evalHistory.length < 2) return [];
  const replay = new Chess();
  const candidates: { item: ReviewItem; dropCp: number }[] = [];

  for (let i = 0; i < moves.length; i++) {
    const mover = replay.turn();
    const fenBefore = replay.fen();
    const san = moves[i];
    let mv;
    try {
      mv = replay.move(san);
    } catch {
      break;
    }
    if (!mv || mover !== playerColor) continue;

    const beforeCp = evalHistory[i];
    const afterCp = evalHistory[i + 1];
    if (typeof beforeCp !== 'number' || typeof afterCp !== 'number') continue;

    const dropCp = playerColor === 'w' ? beforeCp - afterCp : afterCp - beforeCp;
    if (dropCp < 180) continue;

    // Pick a better legal move using fast 1-ply evaluation
    const legal = new Chess(fenBefore).moves({ verbose: true });
    let bestSan = san;
    let bestVal = -Infinity;
    for (const lm of legal) {
      const next = new Chess(fenBefore);
      next.move(lm);
      const ev = evaluatePositionSimple(next.fen());
      const score = playerColor === 'w' ? ev : -ev;
      if (score > bestVal) {
        bestVal = score;
        bestSan = lm.san;
      }
    }
    if (bestSan === san) continue;

    const moveNum = Math.floor(i / 2) + 1;
    candidates.push({
      dropCp,
      item: {
        id: `blunder_${Date.now()}_${i}`,
        openingId: openingId || 'practice_game',
        variationId: 'game_mistake',
        fen: fenBefore,
        expectedSan: bestSan,
        prompt: `From ${openingName} (move ${moveNum}): You played ${san} (${(dropCp / 100).toFixed(1)} drop). Find the stronger move!`,
        intervalDays: 1,
        easeFactor: 2.5,
        repetitions: 0,
        dueAt: new Date().toISOString(),
        lapses: 0,
        source: 'blunder',
        label: `Blunder · Move ${moveNum}`,
      },
    });
  }

  candidates.sort((a, b) => b.dropCp - a.dropCp);
  return candidates.slice(0, 3).map((c) => c.item);
}

export interface RushPuzzle {
  id: string;
  title: string;
  category: string;
  fen: string;
  expectedSan: string;
  hint: string;
  explanation: string;
}

/**
 * Combines studio trainer exercises + key positions from the 38-opening
 * library into a deep, shuffled, legality-verified puzzle rush bank.
 */
export function buildPuzzleRushBank(
  exercises: {
    id: string;
    title: string;
    trainer_type: string;
    fen: string;
    solutionMoves: string[];
    hint: string;
    explanation: string;
  }[],
  openings: Opening[]
): RushPuzzle[] {
  const bank: RushPuzzle[] = [];

  for (const ex of exercises) {
    const move = ex.solutionMoves[0];
    if (!move) continue;
    try {
      const c = new Chess(ex.fen);
      if (c.move(move)) {
        bank.push({
          id: `ex_${ex.id}`,
          title: ex.title,
          category: ex.trainer_type,
          fen: ex.fen,
          expectedSan: move,
          hint: ex.hint,
          explanation: ex.explanation || `Best move: ${move}`,
        });
      }
    } catch {
      // skip invalid FEN/move
    }
  }

  for (const op of openings) {
    const v = op.variations[0];
    if (!v || v.moves.length < 2) continue;
    const c = new Chess();
    for (let i = 0; i < Math.min(v.moves.length, 8); i++) {
      const fenBefore = c.fen();
      const annot = v.moves[i];
      if (annot.isChallenge || (i >= 2 && i % 2 === (op.side === 'White' ? 0 : 1))) {
        try {
          const check = new Chess(fenBefore);
          if (check.move(annot.san)) {
            bank.push({
              id: `op_${op.id}_${i}`,
              title: `${op.name} · Move ${Math.floor(i / 2) + 1}`,
              category: 'opening',
              fen: fenBefore,
              expectedSan: annot.san,
              hint: annot.challengeHint || annot.beginnerTip || `Recall the key idea in ${op.name}.`,
              explanation: annot.whyThisMove || `${annot.san} is the key move here.`,
            });
          }
        } catch {
          // ignore
        }
      }
      try {
        c.move(annot.san);
      } catch {
        break;
      }
    }
  }

  // Deterministic Fisher-Yates shuffle
  for (let i = bank.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bank[i], bank[j]] = [bank[j], bank[i]];
  }
  return bank;
}

export function isLightSquare(sq: string): boolean {
  const f = 'abcdefgh'.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return (f + r) % 2 === 1;
}

export function getKnightMovesFrom(sq: Square): Square[] {
  const f = 'abcdefgh'.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  const deltas = [
    [1, 2], [2, 1], [-1, 2], [-2, 1],
    [1, -2], [2, -1], [-1, -2], [-2, -1],
  ];
  const out: Square[] = [];
  for (const [df, dr] of deltas) {
    const nf = f + df;
    const nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      out.push(`${'abcdefgh'[nf]}${nr + 1}` as Square);
    }
  }
  return out;
}
