import { Chess, type Move } from 'chess.js';
import type { EngineDifficulty } from '../chess/types.ts';

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (a8 = 0 ... h1 = 63)
const PST_PAWN = [
  0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5,  5, 10, 28, 28, 10,  5,  5,
  0,  0,  0, 24, 24,  0,  0,  0,
  5, -5,-10,  0,  0,-10, -5,  5,
  5, 10, 10,-20,-20, 10, 10,  5,
  0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_PAWN_ENDGAME = [
  0,  0,  0,  0,  0,  0,  0,  0,
  80, 80, 80, 80, 80, 80, 80, 80,
  50, 50, 50, 50, 50, 50, 50, 50,
  30, 30, 30, 30, 30, 30, 30, 30,
  18, 18, 18, 22, 22, 18, 18, 18,
  8,  8,  8,  10, 10, 8,  8,  8,
  0,  0,  0,  0,  0,  0,  0,  0,
  0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_KNIGHT = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 10, 15, 15, 10,  0,-30,
 -30,  5, 15, 20, 20, 15,  5,-30,
 -30,  0, 15, 20, 20, 15,  0,-30,
 -30,  5, 10, 15, 15, 10,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const PST_BISHOP = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5, 10, 10,  5,  0,-10,
 -10,  5,  5, 10, 10,  5,  5,-10,
 -10,  0, 10, 10, 10, 10,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  5,  0,  0,  0,  0,  5,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const PST_ROOK = [
  0,  0,  0,  0,  0,  0,  0,  0,
  5, 10, 10, 10, 10, 10, 10,  5,
 -5,  0,  0,  0,  0,  0,  0, -5,
 -5,  0,  0,  0,  0,  0,  0, -5,
 -5,  0,  0,  0,  0,  0,  0, -5,
 -5,  0,  0,  0,  0,  0,  0, -5,
 -5,  0,  0,  0,  0,  0,  0, -5,
  0,  0,  0,  5,  5,  0,  0,  0,
];

const PST_QUEEN = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
   0,  0,  5,  5,  5,  5,  0, -5,
 -10,  5,  5,  5,  5,  5,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const PST_KING = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20,
];

const PST_KING_ENDGAME = [
 -40,-30,-20,-15,-15,-20,-30,-40,
 -25,-10,  5, 10, 10,  5,-10,-25,
 -15, 10, 24, 30, 30, 24, 10,-15,
 -10, 15, 32, 42, 42, 32, 15,-10,
 -10, 15, 32, 42, 42, 32, 15,-10,
 -15, 10, 22, 28, 28, 22, 10,-15,
 -25,-10,  5,  8,  8,  5,-10,-25,
 -40,-30,-20,-15,-15,-20,-30,-40,
];

function getPst(type: string, row: number, col: number, color: 'w' | 'b', endgameWeight: number): number {
  const idx = color === 'w' ? row * 8 + col : (7 - row) * 8 + col;
  switch (type) {
    case 'p':
      return PST_PAWN[idx] * (1 - endgameWeight) + PST_PAWN_ENDGAME[idx] * endgameWeight;
    case 'n':
      return PST_KNIGHT[idx];
    case 'b':
      return PST_BISHOP[idx];
    case 'r':
      return PST_ROOK[idx];
    case 'q':
      return PST_QUEEN[idx];
    case 'k':
      return PST_KING[idx] * (1 - endgameWeight) + PST_KING_ENDGAME[idx] * endgameWeight;
    default:
      return 0;
  }
}

function evaluateBoard(chess: Chess, plyFromRoot = 0): number {
  if (chess.isCheckmate()) {
    const mateScore = 99000 - plyFromRoot * 50;
    return chess.turn() === 'w' ? -mateScore : mateScore;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) {
    return 0;
  }

  const board = chess.board();
  let nonPawnMaterial = 0;
  let wKing: { r: number; c: number } | null = null;
  let bKing: { r: number; c: number } | null = null;
  const wPawns: { r: number; c: number }[] = [];
  const bPawns: { r: number; c: number }[] = [];
  const wRooks: { r: number; c: number }[] = [];
  const bRooks: { r: number; c: number }[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.type !== 'k' && piece.type !== 'p') {
        nonPawnMaterial += PIECE_VALUES[piece.type];
      }
      if (piece.type === 'k') {
        if (piece.color === 'w') wKing = { r, c };
        else bKing = { r, c };
      } else if (piece.type === 'p') {
        if (piece.color === 'w') wPawns.push({ r, c });
        else bPawns.push({ r, c });
      } else if (piece.type === 'r') {
        if (piece.color === 'w') wRooks.push({ r, c });
        else bRooks.push({ r, c });
      }
    }
  }

  // Full middlegame >= 3200 non-pawn material; pure endgame <= 1600
  const endgameWeight = Math.max(0, Math.min(1, (3200 - nonPawnMaterial) / 2400));

  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const val = PIECE_VALUES[piece.type] + getPst(piece.type, r, c, piece.color, endgameWeight);
      score += piece.color === 'w' ? val : -val;
    }
  }

  // Endgame positional heuristics: passed pawns, rook behind passer, king proximity & opposition
  if (endgameWeight > 0.15) {
    for (const wp of wPawns) {
      const isPassed = !bPawns.some((bp) => Math.abs(bp.c - wp.c) <= 1 && bp.r < wp.r);
      if (isPassed) {
        const rankFromBottom = 7 - wp.r; // 1..6
        const passedBonus = [0, 15, 25, 42, 70, 115, 195, 0][rankFromBottom] || 20;
        score += passedBonus * endgameWeight;
        if (wKing) {
          const dist = Math.max(Math.abs(wKing.r - wp.r), Math.abs(wKing.c - wp.c));
          score += (5 - dist) * 7 * endgameWeight;
          if (wKing.r < wp.r && Math.abs(wKing.c - wp.c) <= 1) {
            score += 18 * endgameWeight; // King in front of passed pawn
          }
        }
        if (bKing) {
          const enemyDist = Math.max(Math.abs(bKing.r - wp.r), Math.abs(bKing.c - wp.c));
          score += enemyDist * 6 * endgameWeight;
        }
        for (const wr of wRooks) {
          if (wr.c === wp.c && wr.r > wp.r) score += 28 * endgameWeight; // Rook behind passed pawn
        }
      }
    }

    for (const bp of bPawns) {
      const isPassed = !wPawns.some((wp) => Math.abs(wp.c - bp.c) <= 1 && wp.r > bp.r);
      if (isPassed) {
        const rankFromTop = bp.r; // 1..6
        const passedBonus = [0, 15, 25, 42, 70, 115, 195, 0][rankFromTop] || 20;
        score -= passedBonus * endgameWeight;
        if (bKing) {
          const dist = Math.max(Math.abs(bKing.r - bp.r), Math.abs(bKing.c - bp.c));
          score -= (5 - dist) * 7 * endgameWeight;
          if (bKing.r > bp.r && Math.abs(bKing.c - bp.c) <= 1) {
            score -= 18 * endgameWeight;
          }
        }
        if (wKing) {
          const enemyDist = Math.max(Math.abs(wKing.r - bp.r), Math.abs(wKing.c - bp.c));
          score -= enemyDist * 6 * endgameWeight;
        }
        for (const br of bRooks) {
          if (br.c === bp.c && br.r < bp.r) score -= 28 * endgameWeight;
        }
      }
    }

    // Encourage pushing losing King to the edge when materially ahead in low-piece endgames
    if (wKing && bKing && Math.abs(score) > 250) {
      const kingDist = Math.abs(wKing.r - bKing.r) + Math.abs(wKing.c - bKing.c);
      if (score > 250) {
        const bEdge = Math.max(Math.abs(3.5 - bKing.r), Math.abs(3.5 - bKing.c));
        score += bEdge * 10 * endgameWeight + (14 - kingDist) * 4 * endgameWeight;
      } else if (score < -250) {
        const wEdge = Math.max(Math.abs(3.5 - wKing.r), Math.abs(3.5 - wKing.c));
        score -= wEdge * 10 * endgameWeight + (14 - kingDist) * 4 * endgameWeight;
      }
    }
  }

  return Math.round(score);
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => {
    const scoreA =
      (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) +
      (a.promotion ? 900 : 0) +
      (a.san.includes('+') ? 55 : 0);
    const scoreB =
      (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) +
      (b.promotion ? 900 : 0) +
      (b.san.includes('+') ? 55 : 0);
    return scoreB - scoreA;
  });
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  color: number,
  qDepth: number,
  plyFromRoot: number
): number {
  const standPat = color * evaluateBoard(chess, plyFromRoot);
  if (qDepth <= 0 || chess.isGameOver()) return standPat;
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;

  const tacticalMoves = orderMoves(
    chess.moves({ verbose: true }).filter((m) => Boolean(m.captured || m.promotion))
  );
  for (const m of tacticalMoves) {
    chess.move(m);
    const score = -quiescence(chess, -beta, -alpha, -color, qDepth - 1, plyFromRoot + 1);
    chess.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  color: number,
  qDepth: number,
  plyFromRoot: number,
  deadlineMs: number
): number {
  if (chess.isGameOver()) {
    return color * evaluateBoard(chess, plyFromRoot);
  }
  if (depth <= 0 || Date.now() > deadlineMs) {
    return qDepth > 0
      ? quiescence(chess, alpha, beta, color, qDepth, plyFromRoot)
      : color * evaluateBoard(chess, plyFromRoot);
  }
  const moves = orderMoves(chess.moves({ verbose: true }));
  let best = -Infinity;
  for (const m of moves) {
    chess.move(m);
    const score = -negamax(chess, depth - 1, -beta, -alpha, -color, qDepth, plyFromRoot + 1, deadlineMs);
    chess.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function countTotalPieces(chess: Chess): number {
  let n = 0;
  for (const row of chess.board()) {
    for (const sq of row) if (sq) n++;
  }
  return n;
}

interface WorkerRequest {
  id: string;
  fen: string;
  difficulty: EngineDifficulty;
  bookMoves?: string[];
  depthOverride?: number;
  maxAlternatives?: number;
  includeReplies?: boolean;
  timeBudgetMs?: number;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, fen, difficulty, bookMoves, depthOverride, maxAlternatives, includeReplies, timeBudgetMs } = event.data;
  try {
    const chess = new Chess(fen);
    const legalMoves = orderMoves(chess.moves({ verbose: true }));
    if (legalMoves.length === 0) {
      const termEval = evaluateBoard(chess);
      self.postMessage({
        id,
        bestMove: null,
        evalCp: termEval,
        mateIn: chess.isCheckmate() ? 0 : undefined,
        alternatives: [],
      });
      return;
    }

    // Use opening book naturally for higher difficulties or guided simulator
    if (bookMoves && bookMoves.length > 0 && (difficulty !== 'beginner' || Math.random() < 0.7)) {
      const candidateSan = bookMoves[Math.floor(Math.random() * bookMoves.length)];
      const match = legalMoves.find((m) => m.san === candidateSan);
      if (match) {
        chess.move(match);
        const evalCp = evaluateBoard(chess);
        chess.undo();
        self.postMessage({
          id,
          bestMove: match.san,
          from: match.from,
          to: match.to,
          promotion: match.promotion,
          evalCp,
          source: 'opening_book',
          alternatives: bookMoves.slice(0, maxAlternatives || 3).map((san) => ({ san, evalCp })),
        });
        return;
      }
    }

    const totalPieces = countTotalPieces(chess);
    const depthMap: Record<EngineDifficulty, number> = {
      beginner: 1,
      easy: 1,
      intermediate: 2,
      advanced: 3,
      expert: 3,
      master: legalMoves.length <= 28 ? 4 : 3,
      grandmaster: totalPieces <= 10 && legalMoves.length <= 24 ? 5 : legalMoves.length <= 32 ? 4 : 3,
    };
    const qDepthMap: Record<EngineDifficulty, number> = {
      beginner: 0,
      easy: 0,
      intermediate: 0,
      advanced: 1,
      expert: 2,
      master: 3,
      grandmaster: 4,
    };
    const noiseMap: Record<EngineDifficulty, number> = {
      beginner: 210,
      easy: 110,
      intermediate: 35,
      advanced: 8,
      expert: 0,
      master: 0,
      grandmaster: 0,
    };

    const baseDepth = depthMap[difficulty] ?? 2;
    const depth =
      typeof depthOverride === 'number' && depthOverride >= 1
        ? Math.min(5, Math.max(1, Math.round(depthOverride)))
        : baseDepth;
    const qDepth = qDepthMap[difficulty] ?? 0;
    const noise = noiseMap[difficulty] ?? 30;
    const color = chess.turn() === 'w' ? 1 : -1;
    const defaultBudget = difficulty === 'grandmaster' ? 1800 : difficulty === 'master' ? 1400 : 1000;
    const deadlineMs = Date.now() + (typeof timeBudgetMs === 'number' && timeBudgetMs >= 100 ? timeBudgetMs : defaultBudget);

    const scored: { move: Move; rawScore: number; noisyScore: number }[] = [];
    for (const m of legalMoves) {
      chess.move(m);
      const raw = -negamax(chess, Math.max(0, depth - 1), -Infinity, Infinity, -color, qDepth, 1, deadlineMs);
      chess.undo();
      const jitter = noise > 0 ? (Math.random() - 0.5) * noise : 0;
      scored.push({ move: m, rawScore: raw, noisyScore: raw + jitter });
    }

    scored.sort((a, b) => b.noisyScore - a.noisyScore);
    const pick =
      difficulty === 'beginner' && scored.length > 2
        ? scored[Math.floor(Math.random() * Math.min(4, scored.length))]
        : scored[0];

    const bestTrue = [...scored].sort((a, b) => b.rawScore - a.rawScore);
    const whiteEvalCp = Math.round(color * bestTrue[0].rawScore);

    let mateIn: number | undefined;
    if (Math.abs(bestTrue[0].rawScore) > 90000) {
      const plyToMate = Math.max(1, Math.round((99000 - Math.abs(bestTrue[0].rawScore)) / 50));
      const fullMoves = Math.max(1, Math.ceil(plyToMate / 2));
      mateIn = whiteEvalCp >= 0 ? fullMoves : -fullMoves;
    }

    const altLimit = Math.min(5, Math.max(1, Math.round(maxAlternatives || 3)));
    const topAlts = bestTrue.slice(0, altLimit).map((s) => {
      let replySan: string | undefined;
      let replyFrom: string | undefined;
      let replyTo: string | undefined;

      if (includeReplies) {
        chess.move(s.move);
        if (!chess.isGameOver()) {
          const replies = orderMoves(chess.moves({ verbose: true }));
          let bestRep: Move | null = null;
          let bestRepScore = -Infinity;
          const replyDeadline = Date.now() + 260;
          const replyDepth = Math.min(2, Math.max(1, depth - 1));
          for (const rm of replies.slice(0, 18)) {
            chess.move(rm);
            const rScore = -negamax(chess, replyDepth - 1, -Infinity, Infinity, color, Math.min(1, qDepth), 2, replyDeadline);
            chess.undo();
            if (rScore > bestRepScore) {
              bestRepScore = rScore;
              bestRep = rm;
            }
          }
          if (bestRep) {
            replySan = bestRep.san;
            replyFrom = bestRep.from;
            replyTo = bestRep.to;
          }
        }
        chess.undo();
      }

      return {
        san: s.move.san,
        from: s.move.from,
        to: s.move.to,
        promotion: s.move.promotion,
        evalCp: Math.round(color * s.rawScore),
        replySan,
        replyFrom,
        replyTo,
      };
    });

    self.postMessage({
      id,
      bestMove: pick.move.san,
      from: pick.move.from,
      to: pick.move.to,
      promotion: pick.move.promotion,
      evalCp: whiteEvalCp,
      mateIn,
      source: 'engine',
      alternatives: topAlts,
    });
  } catch (err) {
    self.postMessage({ id, bestMove: null, evalCp: 0, error: String(err), alternatives: [] });
  }
};

