import { Chess, type Square } from 'chess.js';

export interface LastMovedPieces {
  w: Square | null;
  b: Square | null;
}

export interface MoveStepInput {
  color?: 'w' | 'b';
  side?: 'w' | 'b';
  from: string;
  to: string;
  flags?: string;
}

export const EMPTY_LAST_MOVED_PIECES: LastMovedPieces = {
  w: null,
  b: null,
};

/**
 * Updates the tracked last-moved destination squares for White and Black
 * after a single legal chess move.
 *
 * - Castling naturally passes the King's destination square (`g1`/`c1`/`g8`/`c8`),
 *   so the King is highlighted as the last-moved piece.
 * - Pawn promotion naturally passes the destination square where the promoted piece sits.
 * - Captures (including en passant) clear the opponent's last-moved highlight if
 *   their previously moved piece was the one just captured.
 */
export function applyMoveToLastMovedPieces(
  prev: LastMovedPieces,
  move: MoveStepInput
): LastMovedPieces {
  const color = move.color ?? move.side;
  if (color !== 'w' && color !== 'b') return prev;
  if (!move.to || move.to.length !== 2) return prev;

  const opp: 'w' | 'b' = color === 'w' ? 'b' : 'w';
  let oppSquare = prev[opp];

  // Clear opponent's highlight if their last-moved piece was directly captured
  if (oppSquare && oppSquare === move.to) {
    oppSquare = null;
  }

  // Clear opponent's highlight if their last-moved pawn was captured en passant
  if (
    oppSquare &&
    move.from &&
    move.from.length === 2 &&
    (move.flags?.includes('e') || (move.from[0] !== move.to[0] && oppSquare === `${move.to[0]}${move.from[1]}`))
  ) {
    const epSq = `${move.to[0]}${move.from[1]}`;
    if (oppSquare === epSq) {
      oppSquare = null;
    }
  }

  return {
    w: color === 'w' ? (move.to as Square) : oppSquare,
    b: color === 'b' ? (move.to as Square) : oppSquare,
  };
}

/**
 * Ensures both White and Black highlights match actual pieces present on the board.
 * Guards against out-of-sync FEN loads, captures not annotated with flags, or custom setups.
 */
export function syncLastMovedWithPosition(
  chess: Chess,
  candidate?: { w?: string | null; b?: string | null } | null
): LastMovedPieces {
  if (!candidate) return { w: null, b: null };

  const validate = (sq: string | null | undefined, color: 'w' | 'b'): Square | null => {
    if (!sq || sq.length !== 2) return null;
    try {
      const piece = chess.get(sq as Square);
      if (piece && piece.color === color) {
        return sq as Square;
      }
    } catch {
      return null;
    }
    return null;
  };

  return {
    w: validate(candidate.w, 'w'),
    b: validate(candidate.b, 'b'),
  };
}

/**
 * Replays up to `maxPlies` SAN moves from `initialFen` (or standard start) and
 * returns the exact last-moved piece square for both White and Black at that ply.
 */
export function computeLastMovedPiecesFromMoves(
  moves: readonly string[],
  initialFen?: string,
  maxPlies?: number
): LastMovedPieces {
  if (!Array.isArray(moves) || moves.length === 0 || maxPlies === 0) {
    return { w: null, b: null };
  }

  let chess: Chess;
  try {
    chess = initialFen ? new Chess(initialFen) : new Chess();
  } catch {
    return { w: null, b: null };
  }

  const limit =
    typeof maxPlies === 'number'
      ? Math.min(Math.max(0, maxPlies), moves.length)
      : moves.length;

  let tracked: LastMovedPieces = { w: null, b: null };
  for (let i = 0; i < limit; i++) {
    const san = moves[i];
    if (!san) break;
    try {
      const mv = chess.move(san);
      if (!mv) break;
      tracked = applyMoveToLastMovedPieces(tracked, {
        color: mv.color,
        from: mv.from,
        to: mv.to,
        flags: mv.flags,
      });
    } catch {
      break;
    }
  }

  return syncLastMovedWithPosition(chess, tracked);
}

/**
 * Computes White and Black last-moved squares from pre-parsed move step objects
 * (used in post-game server analysis and sovereign review timelines).
 */
export function computeLastMovedPiecesFromSteps(
  steps: ReadonlyArray<{
    side?: 'w' | 'b';
    color?: 'w' | 'b';
    from: string;
    to: string;
    fenAfter?: string;
  }>,
  maxCount?: number
): LastMovedPieces {
  if (!Array.isArray(steps) || steps.length === 0 || maxCount === 0) {
    return { w: null, b: null };
  }

  const limit =
    typeof maxCount === 'number'
      ? Math.min(Math.max(0, maxCount), steps.length)
      : steps.length;

  if (limit === 0) return { w: null, b: null };

  let tracked: LastMovedPieces = { w: null, b: null };
  for (let i = 0; i < limit; i++) {
    const step = steps[i];
    if (!step) break;
    tracked = applyMoveToLastMovedPieces(tracked, step);
  }

  const lastFen = steps[limit - 1]?.fenAfter;
  if (lastFen) {
    try {
      return syncLastMovedWithPosition(new Chess(lastFen), tracked);
    } catch {
      return tracked;
    }
  }

  return tracked;
}
