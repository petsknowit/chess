import { Chess, type Move } from 'chess.js';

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

function getPst(type: string, row: number, col: number, color: 'w' | 'b'): number {
  const idx = color === 'w' ? row * 8 + col : (7 - row) * 8 + col;
  switch (type) {
    case 'p': return PST_PAWN[idx];
    case 'n': return PST_KNIGHT[idx];
    case 'b': return PST_BISHOP[idx];
    case 'r': return PST_ROOK[idx];
    case 'q': return PST_QUEEN[idx];
    case 'k': return PST_KING[idx];
    default: return 0;
  }
}

function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }
  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const val = PIECE_VALUES[piece.type] + getPst(piece.type, r, c, piece.color);
      score += piece.color === 'w' ? val : -val;
    }
  }
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => {
    const scoreA = (a.captured ? PIECE_VALUES[a.captured] * 10 - PIECE_VALUES[a.piece] : 0) + (a.promotion ? 800 : 0) + (a.san.includes('+') ? 40 : 0);
    const scoreB = (b.captured ? PIECE_VALUES[b.captured] * 10 - PIECE_VALUES[b.piece] : 0) + (b.promotion ? 800 : 0) + (b.san.includes('+') ? 40 : 0);
    return scoreB - scoreA;
  });
}

function negamax(chess: Chess, depth: number, alpha: number, beta: number, color: number): number {
  if (depth === 0 || chess.isGameOver()) {
    return color * evaluateBoard(chess);
  }
  const moves = orderMoves(chess.moves({ verbose: true }));
  let best = -Infinity;
  for (const m of moves) {
    chess.move(m);
    const score = -negamax(chess, depth - 1, -beta, -alpha, -color);
    chess.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

interface WorkerRequest {
  id: string;
  fen: string;
  difficulty: 'beginner' | 'easy' | 'intermediate' | 'advanced' | 'expert';
  bookMoves?: string[];
  depthOverride?: number;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, fen, difficulty, bookMoves, depthOverride } = event.data;
  try {
    const chess = new Chess(fen);
    const legalMoves = orderMoves(chess.moves({ verbose: true }));
    if (legalMoves.length === 0) {
      self.postMessage({ id, bestMove: null, evalCp: evaluateBoard(chess), alternatives: [] });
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
          evalCp,
          source: 'opening_book',
          alternatives: bookMoves.slice(0, 3).map((san) => ({ san, evalCp })),
        });
        return;
      }
    }

    const depthMap = {
      beginner: 1,
      easy: 1,
      intermediate: 2,
      advanced: 3,
      expert: 3,
    };
    const noiseMap = {
      beginner: 220,
      easy: 110,
      intermediate: 35,
      advanced: 8,
      expert: 0,
    };

    const baseDepth = depthMap[difficulty] ?? 2;
    const depth =
      typeof depthOverride === 'number' && depthOverride >= 1
        ? Math.min(4, Math.max(1, Math.min(baseDepth, Math.round(depthOverride))))
        : baseDepth;
    const noise = noiseMap[difficulty] ?? 30;
    const color = chess.turn() === 'w' ? 1 : -1;

    const scored: { move: Move; score: number }[] = [];
    for (const m of legalMoves) {
      chess.move(m);
      const raw = -negamax(chess, Math.max(0, depth - 1), -Infinity, Infinity, -color);
      chess.undo();
      const jitter = noise > 0 ? (Math.random() - 0.5) * noise : 0;
      scored.push({ move: m, score: raw + jitter });
    }

    scored.sort((a, b) => b.score - a.score);
    const pick =
      difficulty === 'beginner' && scored.length > 2
        ? scored[Math.floor(Math.random() * Math.min(4, scored.length))]
        : scored[0];

    const whiteEvalCp = Math.round(color * scored[0].score);

    self.postMessage({
      id,
      bestMove: pick.move.san,
      from: pick.move.from,
      to: pick.move.to,
      evalCp: whiteEvalCp,
      source: 'engine',
      alternatives: scored.slice(0, 3).map((s) => ({
        san: s.move.san,
        evalCp: Math.round(color * s.score),
      })),
    });
  } catch (err) {
    self.postMessage({ id, bestMove: null, evalCp: 0, error: String(err), alternatives: [] });
  }
};
