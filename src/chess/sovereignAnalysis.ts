import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type {
  BoardArrow,
  ColorSide,
  EndgameAiDifficulty,
  EndgameDifficultyRank,
  SovereignMoveClassification,
} from './types.ts';

export interface EngineQueryAlternative {
  san: string;
  from?: string;
  to?: string;
  promotion?: string;
  evalCp: number;
  replySan?: string;
  replyFrom?: string;
  replyTo?: string;
}

export interface EngineQueryResult {
  id: string;
  bestMove: string | null;
  from?: string;
  to?: string;
  promotion?: string;
  evalCp: number;
  mateIn?: number;
  alternatives?: EngineQueryAlternative[];
}

export type EngineQueryFn = (params: {
  fen: string;
  difficulty: EndgameAiDifficulty;
  depthOverride?: number;
  maxAlternatives?: number;
  includeReplies?: boolean;
  timeBudgetMs?: number;
}) => Promise<EngineQueryResult>;

export interface SovereignAnalyzedMove {
  ply: number; // 0-indexed ply in moves[]
  moveNumber: number;
  side: ColorSide;
  isPlayerMove: boolean;
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  classification: SovereignMoveClassification;
  evalBeforeCp: number; // White's perspective
  evalAfterCp: number; // White's perspective
  cpLoss: number; // From mover's perspective (>= 0)
  bestSan: string;
  bestFrom?: string;
  bestTo?: string;
  explanation: string;
  teachMeExplanation: string;
  consequences: string;
  arrows: BoardArrow[];
}

export interface SovereignPositionInsights {
  fen: string;
  turn: ColorSide;
  evalCp: number;
  mateIn?: number;
  evalDisplay: string;
  advantageSide: 'White' | 'Black' | 'Equal';
  advantageSummary: string;
  material: {
    whiteCp: number;
    blackCp: number;
    diffPawns: number; // positive = White ahead
    summary: string;
  };
  kingSafety: {
    white: string;
    black: string;
    summary: string;
  };
  pieceActivity: {
    whiteDeveloped: number;
    blackDeveloped: number;
    summary: string;
  };
  pawnStructure: {
    passedWhite: string[];
    passedBlack: string[];
    doubledWhite: number;
    doubledBlack: number;
    isolatedWhite: number;
    isolatedBlack: number;
    summary: string;
  };
  tacticalThreats: string[];
  hangingPieces: Array<{ square: string; piece: string; color: ColorSide }>;
  weakSquares: string[];
  checkmateThreats: string[];
  opportunitiesWhite: string[];
  opportunitiesBlack: string[];
  teachMeSummary: string;
  practicalAdvice: string[];
}

export interface SovereignRecommendedMove {
  rank: number;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  evalCp: number;
  evalDisplay: string;
  previewFen: string;
  replySan?: string;
  replyFrom?: string;
  replyTo?: string;
  whyStrong: string;
  accomplishes: string;
  opponentResponseNote: string;
  strategicBenefit: string;
  teachMeNote: string;
  arrows: BoardArrow[];
}

export type KeyMomentCategory =
  | 'Blunder'
  | 'Mistake'
  | 'Missed Checkmate'
  | 'Missed Capture'
  | 'Hanging Piece'
  | 'Missed Tactical Combination'
  | 'Missed Promotion'
  | 'Poor Exchange'
  | 'Missed Winning / Saving Resource';

export interface SovereignKeyMoment {
  id: string;
  ply: number;
  moveNumber: number;
  side: ColorSide;
  isPlayerMove: boolean;
  san: string;
  bestSan: string;
  category: KeyMomentCategory;
  severity: 'critical' | 'high' | 'medium';
  title: string;
  explanation: string;
  howToHandleBetter: string;
  teachMeTip: string;
}

export interface SovereignGameAnalysisReport {
  analyzedAt: string;
  durationMs: number;
  depthUsed: number;
  playerColor: ColorSide;
  difficultyRank: EndgameDifficultyRank | '';
  totalPlies: number;
  moves: SovereignAnalyzedMove[];
  summaryCounts: {
    playerAccuracy: number;
    aiAccuracy: number;
    byClassification: Record<SovereignMoveClassification, number>;
  };
  positionInsights: SovereignPositionInsights;
  recommendedMoves: SovereignRecommendedMove[];
  keyMoments: SovereignKeyMoment[];
  recurringWeaknesses: string[];
  practicalNextAdvice: string[];
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const ALL_SQUARES: Square[] = [];
for (const rank of ['8', '7', '6', '5', '4', '3', '2', '1']) {
  for (const file of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    ALL_SQUARES.push(`${file}${rank}` as Square);
  }
}

export function formatEvalCp(evalCp: number, mateIn?: number): string {
  if (typeof mateIn === 'number' && mateIn !== 0) {
    return mateIn > 0 ? `+M${mateIn}` : `-M${Math.abs(mateIn)}`;
  }
  if (Math.abs(evalCp) >= 90000) {
    return evalCp > 0 ? '+M' : '-M';
  }
  const pawns = evalCp / 100;
  const sign = pawns > 0.05 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

function getSideName(side: ColorSide, playerColor: ColorSide): string {
  const colorLabel = side === 'w' ? 'White' : 'Black';
  return `${colorLabel} (${side === playerColor ? 'You' : 'AI'})`;
}

function analyzeSquareControl(chess: Chess, square: Square, attackerColor: Color): {
  attackers: number;
  lowestAttackerValue: number;
} {
  try {
    const attackers = chess.attackers(square, attackerColor);
    let lowest = Infinity;
    for (const sq of attackers) {
      const p = chess.get(sq);
      if (p) {
        const val = p.type === 'k' ? 1000 : PIECE_VALUES[p.type];
        if (val < lowest) lowest = val;
      }
    }
    return { attackers: attackers.length, lowestAttackerValue: lowest };
  } catch {
    return { attackers: 0, lowestAttackerValue: Infinity };
  }
}

function findHangingPieces(chess: Chess): Array<{ square: string; piece: string; color: ColorSide; value: number }> {
  const out: Array<{ square: string; piece: string; color: ColorSide; value: number }> = [];
  for (const sq of ALL_SQUARES) {
    const p = chess.get(sq);
    if (!p || p.type === 'k') continue;
    const enemyColor: Color = p.color === 'w' ? 'b' : 'w';
    const enemyAtk = analyzeSquareControl(chess, sq, enemyColor);
    if (enemyAtk.attackers === 0) continue;
    const allyDef = analyzeSquareControl(chess, sq, p.color);
    const val = PIECE_VALUES[p.type];
    if (allyDef.attackers === 0 || enemyAtk.lowestAttackerValue < val) {
      out.push({
        square: sq,
        piece: PIECE_NAMES[p.type],
        color: p.color,
        value: val,
      });
    }
  }
  return out.sort((a, b) => b.value - a.value);
}

function findImmediateMateInOne(chess: Chess): string | null {
  if (chess.isGameOver()) return null;
  const legals = chess.moves({ verbose: true });
  for (const m of legals) {
    chess.move(m);
    const isMate = chess.isCheckmate();
    chess.undo();
    if (isMate) return m.san;
  }
  return null;
}

function findWinningLegalCapture(chess: Chess): { san: string; capturedName: string; netGain: number } | null {
  if (chess.isGameOver()) return null;
  const turn = chess.turn();
  const opp: Color = turn === 'w' ? 'b' : 'w';
  const legals = chess.moves({ verbose: true }).filter((m) => Boolean(m.captured));
  let best: { san: string; capturedName: string; netGain: number } | null = null;
  for (const m of legals) {
    const capturedVal = m.captured ? PIECE_VALUES[m.captured] : 0;
    const pieceVal = PIECE_VALUES[m.piece];
    chess.move(m);
    const oppRecap = analyzeSquareControl(chess, m.to as Square, opp);
    chess.undo();
    const netGain = oppRecap.attackers === 0 ? capturedVal : capturedVal - pieceVal;
    if (netGain >= 180 && (!best || netGain > best.netGain)) {
      best = {
        san: m.san,
        capturedName: m.captured ? PIECE_NAMES[m.captured] : 'piece',
        netGain,
      };
    }
  }
  return best;
}

function findForkOrCheckCapture(chess: Chess): string | null {
  if (chess.isGameOver()) return null;
  const turn = chess.turn();
  const opp: Color = turn === 'w' ? 'b' : 'w';
  const legals = chess.moves({ verbose: true });
  for (const m of legals) {
    if (m.promotion === 'q') return m.san;
    chess.move(m);
    const checksOpp = chess.inCheck();
    // Check if moved piece attacks >= 2 high-value or undefended enemy targets
    let targetsAttacked = checksOpp ? 1 : 0;
    for (const sq of ALL_SQUARES) {
      const target = chess.get(sq);
      if (!target || target.color !== opp || target.type === 'p' || target.type === 'k') continue;
      if (chess.isAttacked(sq, turn)) {
        const defended = analyzeSquareControl(chess, sq, opp);
        if (defended.attackers === 0 || PIECE_VALUES[target.type] > PIECE_VALUES[m.piece]) {
          targetsAttacked++;
        }
      }
    }
    chess.undo();
    if (targetsAttacked >= 2 && PIECE_VALUES[m.piece] <= 500) {
      return m.san;
    }
  }
  return null;
}

export function analyzePositionInsights(params: {
  fen: string;
  evalCp: number;
  mateIn?: number;
  playerColor: ColorSide;
  difficultyRank?: EndgameDifficultyRank | '';
}): SovereignPositionInsights {
  const { fen, evalCp, mateIn, playerColor, difficultyRank } = params;
  const chess = new Chess(fen);
  const turn = chess.turn();
  const board = chess.board();

  let whiteCp = 0;
  let blackCp = 0;
  let whiteKingSq: { r: number; c: number; sq: string } | null = null;
  let blackKingSq: { r: number; c: number; sq: string } | null = null;
  const wPawns: { r: number; c: number; sq: string }[] = [];
  const bPawns: { r: number; c: number; sq: string }[] = [];
  let whiteDeveloped = 0;
  let blackDeveloped = 0;
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const sq = `${files[c]}${8 - r}`;
      if (p.color === 'w') {
        whiteCp += PIECE_VALUES[p.type];
        if (p.type === 'k') whiteKingSq = { r, c, sq };
        if (p.type === 'p') wPawns.push({ r, c, sq });
        if ((p.type === 'n' || p.type === 'b') && r < 7) whiteDeveloped++;
        if (p.type === 'r' && (r < 7 || (c >= 2 && c <= 5))) whiteDeveloped++;
      } else {
        blackCp += PIECE_VALUES[p.type];
        if (p.type === 'k') blackKingSq = { r, c, sq };
        if (p.type === 'p') bPawns.push({ r, c, sq });
        if ((p.type === 'n' || p.type === 'b') && r > 0) blackDeveloped++;
        if (p.type === 'r' && (r > 0 || (c >= 2 && c <= 5))) blackDeveloped++;
      }
    }
  }

  const diffPawns = Math.round(((whiteCp - blackCp) / 100) * 10) / 10;
  const evalDisplay = formatEvalCp(evalCp, mateIn);
  const advantageSide: 'White' | 'Black' | 'Equal' =
    typeof mateIn === 'number' && mateIn !== 0
      ? mateIn > 0
        ? 'White'
        : 'Black'
      : evalCp > 45
        ? 'White'
        : evalCp < -45
          ? 'Black'
          : 'Equal';

  const absPawns = Math.abs(evalCp / 100);
  let advantageSummary = 'The position is finely balanced with roughly equal chances.';
  if (typeof mateIn === 'number' && mateIn !== 0) {
    const winningColor = mateIn > 0 ? 'White' : 'Black';
    advantageSummary = `${winningColor} holds a forced checkmate in ${Math.abs(mateIn)} move${Math.abs(mateIn) === 1 ? '' : 's'}.`;
  } else if (advantageSide !== 'Equal') {
    const degree = absPawns >= 3 ? 'winning' : absPawns >= 1.5 ? 'clear' : 'slight';
    const who =
      (advantageSide === 'White' && playerColor === 'w') || (advantageSide === 'Black' && playerColor === 'b')
        ? `${advantageSide} (You)`
        : `${advantageSide} (AI)`;
    advantageSummary = `${who} holds a ${degree} advantage (${evalDisplay}).`;
  }

  const materialSummary =
    Math.abs(diffPawns) < 0.2
      ? 'Material is completely even.'
      : diffPawns > 0
        ? `White leads in material by +${diffPawns} pawn unit${diffPawns === 1 ? '' : 's'}.`
        : `Black leads in material by +${Math.abs(diffPawns)} pawn unit${Math.abs(diffPawns) === 1 ? '' : 's'}.`;

  // King safety check
  const evaluateKingSafety = (
    king: { r: number; c: number; sq: string } | null,
    color: ColorSide,
    friendlyPawns: { r: number; c: number; sq: string }[]
  ): string => {
    if (!king) return 'Unknown king status';
    const totalNonPawn = (whiteCp + blackCp - (wPawns.length + bPawns.length) * 100) / 100;
    const isEndgame = totalNonPawn <= 18;
    const isInCheck = turn === color && chess.inCheck();
    if (isInCheck) return `King on ${king.sq} is currently in CHECK!`;
    if (isEndgame) {
      const central = king.r >= 2 && king.r <= 5 && king.c >= 2 && king.c <= 5;
      return central
        ? `King on ${king.sq} is well-centralized for endgame activity.`
        : `King on ${king.sq} is on the edge—centralizing it helps control key squares.`;
    }
    const backRank = color === 'w' ? 7 : 0;
    const shieldRank = color === 'w' ? 6 : 1;
    const shieldCount = friendlyPawns.filter(
      (p) => (p.r === shieldRank || p.r === (color === 'w' ? 5 : 2)) && Math.abs(p.c - king.c) <= 1
    ).length;
    if (king.r === backRank && (king.c >= 6 || king.c <= 2)) {
      return shieldCount >= 2
        ? `Safely tucked on ${king.sq} behind a ${shieldCount}-pawn shield.`
        : `Castled on ${king.sq}, though pawn shelter is slightly thinned (${shieldCount} pawns nearby).`;
    }
    if (king.r === backRank && king.c >= 3 && king.c <= 4) {
      return `Still uncastled in the center on ${king.sq}—vulnerable if central files open.`;
    }
    return `Exposed on ${king.sq} away from a corner shelter.`;
  };

  const wKingText = evaluateKingSafety(whiteKingSq, 'w', wPawns);
  const bKingText = evaluateKingSafety(blackKingSq, 'b', bPawns);

  // Pawn structure
  const passedWhite = wPawns
    .filter((wp) => !bPawns.some((bp) => Math.abs(bp.c - wp.c) <= 1 && bp.r < wp.r))
    .map((p) => p.sq);
  const passedBlack = bPawns
    .filter((bp) => !wPawns.some((wp) => Math.abs(wp.c - bp.c) <= 1 && wp.r > bp.r))
    .map((p) => p.sq);

  const countDoubled = (pawns: { c: number }[]) => {
    const counts = new Map<number, number>();
    for (const p of pawns) counts.set(p.c, (counts.get(p.c) || 0) + 1);
    let doubled = 0;
    for (const n of counts.values()) if (n > 1) doubled += n - 1;
    return doubled;
  };
  const countIsolated = (pawns: { c: number }[]) =>
    pawns.filter((p) => !pawns.some((other) => Math.abs(other.c - p.c) === 1)).length;

  const doubledWhite = countDoubled(wPawns);
  const doubledBlack = countDoubled(bPawns);
  const isolatedWhite = countIsolated(wPawns);
  const isolatedBlack = countIsolated(bPawns);

  const pawnParts: string[] = [];
  if (passedWhite.length > 0) pawnParts.push(`White has passed pawn(s) on ${passedWhite.join(', ')}`);
  if (passedBlack.length > 0) pawnParts.push(`Black has passed pawn(s) on ${passedBlack.join(', ')}`);
  if (isolatedWhite > 0) pawnParts.push(`White has ${isolatedWhite} isolated pawn${isolatedWhite > 1 ? 's' : ''}`);
  if (isolatedBlack > 0) pawnParts.push(`Black has ${isolatedBlack} isolated pawn${isolatedBlack > 1 ? 's' : ''}`);
  if (doubledWhite > 0 || doubledBlack > 0) {
    pawnParts.push(`Doubled pawns: White ${doubledWhite}, Black ${doubledBlack}`);
  }
  const pawnSummary =
    pawnParts.length > 0
      ? `${pawnParts.join('. ')}.`
      : 'Both sides maintain intact pawn chains without major structural weaknesses.';

  // Hanging pieces & tactical threats
  const hanging = findHangingPieces(chess);
  const tacticalThreats: string[] = [];
  if (chess.inCheck()) {
    tacticalThreats.push(`${turn === 'w' ? 'White' : 'Black'}'s King is currently in check and must respond immediately.`);
  }
  for (const h of hanging.slice(0, 3)) {
    tacticalThreats.push(`${h.color === 'w' ? 'White' : 'Black'}'s ${h.piece} on ${h.square} is undefended or under-protected.`);
  }

  // Weak outposts / squares
  const weakSquares: string[] = [];
  for (const sq of ['d4', 'e4', 'd5', 'e5', 'c4', 'f4', 'c5', 'f5'] as Square[]) {
    const fileIdx = files.indexOf(sq[0]);
    const rankNum = Number(sq[1]);
    const canWhitePawnGuard = wPawns.some(
      (p) => Math.abs(p.c - fileIdx) === 1 && 8 - p.r < rankNum
    );
    const canBlackPawnGuard = bPawns.some(
      (p) => Math.abs(p.c - fileIdx) === 1 && 8 - p.r > rankNum
    );
    if (!canWhitePawnGuard && rankNum <= 5) weakSquares.push(`${sq} (White outpost gap)`);
    if (!canBlackPawnGuard && rankNum >= 4) weakSquares.push(`${sq} (Black outpost gap)`);
  }

  // Checkmate threats
  const checkmateThreats: string[] = [];
  const immediateMate = findImmediateMateInOne(chess);
  if (immediateMate) {
    checkmateThreats.push(
      `${turn === 'w' ? 'White' : 'Black'} threatens immediate checkmate with ${immediateMate}!`
    );
  } else if (typeof mateIn === 'number' && mateIn !== 0) {
    checkmateThreats.push(
      `${mateIn > 0 ? 'White' : 'Black'} has a forced mating sequence in ${Math.abs(mateIn)} moves.`
    );
  }
  if (checkmateThreats.length === 0) {
    checkmateThreats.push('No forced mate-in-one detected on the current turn, though king safety always matters.');
  }

  // Side opportunities
  const opportunitiesWhite: string[] = [];
  const opportunitiesBlack: string[] = [];
  if (passedWhite.length > 0) opportunitiesWhite.push(`Advance and support the passed pawn on ${passedWhite.join(', ')}.`);
  if (whiteDeveloped < 3) opportunitiesWhite.push('Complete minor-piece development and connect your rooks.');
  if (hanging.some((h) => h.color === 'b')) {
    const bTarget = hanging.find((h) => h.color === 'b')!;
    opportunitiesWhite.push(`Target Black's exposed ${bTarget.piece} on ${bTarget.square}.`);
  }
  if (opportunitiesWhite.length === 0) opportunitiesWhite.push('Improve your worst-placed piece toward central squares.');

  if (passedBlack.length > 0) opportunitiesBlack.push(`Push and escort the passed pawn on ${passedBlack.join(', ')}.`);
  if (blackDeveloped < 3) opportunitiesBlack.push('Bring remaining minor pieces into active central or flank play.');
  if (hanging.some((h) => h.color === 'w')) {
    const wTarget = hanging.find((h) => h.color === 'w')!;
    opportunitiesBlack.push(`Press White's vulnerable ${wTarget.piece} on ${wTarget.square}.`);
  }
  if (opportunitiesBlack.length === 0) opportunitiesBlack.push('Challenge the center and keep the King shielded.');

  const isBeginnerSkill = difficultyRank === 'Beginner' || difficultyRank === 'Intermediate';
  const pieceActivitySummary =
    whiteDeveloped === blackDeveloped
      ? `Both sides have developed roughly ${whiteDeveloped} piece${whiteDeveloped === 1 ? '' : 's'} into active play.`
      : whiteDeveloped > blackDeveloped
        ? `White leads in piece activity (${whiteDeveloped} active pieces vs Black's ${blackDeveloped}).`
        : `Black leads in piece activity (${blackDeveloped} active pieces vs White's ${whiteDeveloped}).`;

  const practicalAdvice: string[] = [];
  const playerHanging = hanging.filter((h) => h.color === playerColor);
  const oppHanging = hanging.filter((h) => h.color !== playerColor);
  if (playerHanging.length > 0) {
    practicalAdvice.push(
      `Protect or move your ${playerHanging[0].piece} on ${playerHanging[0].square} before pushing forward.`
    );
  }
  if (oppHanging.length > 0) {
    practicalAdvice.push(
      `Look for tactics against the opponent's vulnerable ${oppHanging[0].piece} on ${oppHanging[0].square}.`
    );
  }
  if ((playerColor === 'w' && passedWhite.length > 0) || (playerColor === 'b' && passedBlack.length > 0)) {
    practicalAdvice.push('Support your passed pawn with your King or Rooks—passed pawns grow stronger as pieces come off.');
  }
  if (practicalAdvice.length === 0) {
    practicalAdvice.push(
      isBeginnerSkill
        ? 'Check for checks, captures, and threats before every move, and keep your pieces defended.'
        : 'Coordinate your King and active pieces around weak squares while denying the opponent counterplay.'
    );
  }

  const teachMeSummary = isBeginnerSkill
    ? `Think of this position in three questions: (1) Are any pieces undefended? ${hanging.length > 0 ? `Yes—watch ${hanging[0].square}!` : 'No hanging pieces right now.'} (2) Whose King is safer? ${wKingText} (3) Which pawns can become Queens? ${passedWhite.length + passedBlack.length > 0 ? `Watch ${[...passedWhite, ...passedBlack].join(', ')}.` : 'None are passed yet, so fight for central control first.'}`
    : `Evaluated at ${evalDisplay}: ${materialSummary} ${pieceActivitySummary} ${pawnSummary}`;

  return {
    fen,
    turn,
    evalCp,
    mateIn,
    evalDisplay,
    advantageSide,
    advantageSummary,
    material: {
      whiteCp,
      blackCp,
      diffPawns,
      summary: materialSummary,
    },
    kingSafety: {
      white: `White: ${wKingText}`,
      black: `Black: ${bKingText}`,
      summary: `${wKingText} ${bKingText}`,
    },
    pieceActivity: {
      whiteDeveloped,
      blackDeveloped,
      summary: pieceActivitySummary,
    },
    pawnStructure: {
      passedWhite,
      passedBlack,
      doubledWhite,
      doubledBlack,
      isolatedWhite,
      isolatedBlack,
      summary: pawnSummary,
    },
    tacticalThreats: tacticalThreats.length > 0 ? tacticalThreats : ['No immediate hanging-piece captures detected.'],
    hangingPieces: hanging.map(({ square, piece, color }) => ({ square, piece, color })),
    weakSquares: weakSquares.slice(0, 4),
    checkmateThreats,
    opportunitiesWhite,
    opportunitiesBlack,
    teachMeSummary,
    practicalAdvice,
  };
}

function describeRecommendedCandidate(
  chessBefore: Chess,
  alt: EngineQueryAlternative,
  rank: number
): SovereignRecommendedMove | null {
  if (!alt.from || !alt.to) return null;
  const copy = new Chess(chessBefore.fen());
  let moved: Move;
  try {
    moved = copy.move({
      from: alt.from,
      to: alt.to,
      promotion: (alt.promotion || 'q') as 'q' | 'r' | 'b' | 'n',
    });
  } catch {
    return null;
  }

  const pieceName = PIECE_NAMES[moved.piece];
  const reasons: string[] = [];
  const accomplishesParts: string[] = [];

  if (copy.isCheckmate()) {
    reasons.push('Delivers immediate checkmate!');
    accomplishesParts.push('Wins the game on the spot.');
  } else if (copy.inCheck()) {
    reasons.push('Gives a forcing check, seizing tempo.');
    accomplishesParts.push('Forces the opponent King to react immediately.');
  }

  if (moved.captured) {
    const capName = PIECE_NAMES[moved.captured];
    reasons.push(`Captures the opponent's ${capName} on ${moved.to}.`);
    accomplishesParts.push(`Wins or exchanges material on ${moved.to}.`);
  }
  if (moved.san.startsWith('O-O')) {
    reasons.push('Tucks the King into safety and activates a Rook.');
    accomplishesParts.push('Improves King safety while connecting Rooks.');
  }
  if (moved.promotion) {
    reasons.push('Promotes a pawn into a decisive new piece.');
    accomplishesParts.push('Creates massive material advantage.');
  }
  if (moved.piece === 'p' && ['d4', 'e4', 'd5', 'e5', 'c4', 'c5'].includes(moved.to)) {
    reasons.push(`Claims central space on ${moved.to}.`);
    accomplishesParts.push('Restricts enemy pieces and opens lines for development.');
  }
  if ((moved.piece === 'n' || moved.piece === 'b') && ['1', '8'].includes(moved.from[1])) {
    reasons.push(`Develops the ${pieceName} from its starting square to ${moved.to}.`);
    accomplishesParts.push('Increases piece activity and central influence.');
  }
  if (reasons.length === 0) {
    reasons.push(`Places the ${pieceName} on a stronger square (${moved.to}), maintaining optimal engine evaluation.`);
    accomplishesParts.push('Improves coordination and prepares the next positional or tactical push.');
  }

  const evalDisplay = formatEvalCp(alt.evalCp);
  const opponentResponseNote = alt.replySan
    ? `Opponent's strongest reply is likely ${alt.replySan}, leading to a balanced or favorable continuation (${evalDisplay}).`
    : 'Restricts opponent counterplay and leaves no strong immediate reply.';

  const arrows: BoardArrow[] = [{ from: moved.from, to: moved.to, color: rank === 1 ? '#10B981' : '#38BDF8' }];
  if (alt.replyFrom && alt.replyTo) {
    arrows.push({ from: alt.replyFrom, to: alt.replyTo, color: '#F59E0B' });
  }

  return {
    rank,
    san: moved.san,
    from: moved.from,
    to: moved.to,
    promotion: moved.promotion,
    evalCp: alt.evalCp,
    evalDisplay,
    previewFen: copy.fen(),
    replySan: alt.replySan,
    replyFrom: alt.replyFrom,
    replyTo: alt.replyTo,
    whyStrong: reasons.join(' '),
    accomplishes: accomplishesParts.join(' '),
    opponentResponseNote,
    strategicBenefit: `Keeps evaluation at ${evalDisplay} while strengthening control around ${moved.to}.`,
    teachMeNote: `Candidate #${rank} (${moved.san}): Look at how moving your ${pieceName} to ${moved.to} ${accomplishesParts[0]?.toLowerCase() || 'improves piece harmony'}${alt.replySan ? ` Watch out for ${alt.replySan} in reply!` : ''}`,
    arrows,
  };
}

export async function runFullSovereignAnalysis(params: {
  fenStart: string;
  moves: string[];
  playerColor: ColorSide;
  difficultyRank?: EndgameDifficultyRank | '';
  analysisDepth: number;
  engineStrength: EndgameAiDifficulty;
  recommendedMovesCount: number;
  queryEngine: EngineQueryFn;
  onProgress?: (done: number, total: number) => void;
  isCancelled?: () => boolean;
}): Promise<SovereignGameAnalysisReport> {
  const {
    fenStart,
    moves,
    playerColor,
    difficultyRank = '',
    analysisDepth,
    engineStrength,
    recommendedMovesCount,
    queryEngine,
    onProgress,
    isCancelled,
  } = params;

  const startedAt = Date.now();
  const clampedDepth = Math.min(4, Math.max(1, Math.round(analysisDepth)));
  const scanDepth = moves.length > 36 ? Math.min(clampedDepth, 2) : clampedDepth;
  const cache = new Map<string, EngineQueryResult>();

  const queryCached = async (
    targetFen: string,
    depth: number,
    maxAlts = 3,
    includeReplies = false,
    timeBudgetMs = 420
  ): Promise<EngineQueryResult> => {
    const key = `${targetFen}|${depth}|${maxAlts}|${includeReplies ? 1 : 0}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const res = await queryEngine({
      fen: targetFen,
      difficulty: engineStrength,
      depthOverride: depth,
      maxAlternatives: maxAlts,
      includeReplies,
      timeBudgetMs,
    });
    cache.set(key, res);
    return res;
  };

  // Build exact fen timeline from fenStart + moves[]
  const chess = new Chess(fenStart);
  const plies: Array<{
    ply: number;
    side: ColorSide;
    move: Move;
    fenBefore: string;
    fenAfter: string;
  }> = [];

  for (let i = 0; i < moves.length; i++) {
    const fenBefore = chess.fen();
    const side = chess.turn();
    const played = chess.move(moves[i]);
    if (!played) break;
    plies.push({
      ply: i,
      side,
      move: played,
      fenBefore,
      fenAfter: chess.fen(),
    });
  }

  const totalWork = plies.length + 1;
  onProgress?.(0, totalWork);

  // Evaluate each position fen[0..plies.length]
  const positionEvals: EngineQueryResult[] = [];
  for (let idx = 0; idx <= plies.length; idx++) {
    if (isCancelled?.()) break;
    const targetFen = idx < plies.length ? plies[idx].fenBefore : chess.fen();
    const isFinalPos = idx === plies.length;
    const res = await queryCached(
      targetFen,
      isFinalPos ? Math.min(4, clampedDepth + 1) : scanDepth,
      isFinalPos ? Math.min(5, Math.max(1, recommendedMovesCount)) : 3,
      isFinalPos,
      isFinalPos ? 1100 : 380
    );
    positionEvals.push(res);
    onProgress?.(idx + 1, totalWork);
  }

  const analyzedMoves: SovereignAnalyzedMove[] = [];
  const keyMoments: SovereignKeyMoment[] = [];
  const byClassification: Record<SovereignMoveClassification, number> = {
    'Brilliant Move': 0,
    'Best Move': 0,
    'Excellent Move': 0,
    'Good Move': 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
    'Missed Opportunity': 0,
  };

  let playerLossSum = 0;
  let playerMoveTotal = 0;
  let aiLossSum = 0;
  let aiMoveTotal = 0;

  let missedCapturesCount = 0;
  let hangingMistakesCount = 0;
  let openingDelayCount = 0;
  let mateMissCount = 0;

  for (let i = 0; i < plies.length; i++) {
    const p = plies[i];
    const preEvalRes = positionEvals[i];
    const postEvalRes = positionEvals[i + 1];
    if (!preEvalRes || !postEvalRes) break;

    const sideSign = p.side === 'w' ? 1 : -1;
    const preCp = preEvalRes.evalCp;
    const postCp = postEvalRes.evalCp;
    const beforeMover = sideSign * preCp;
    const afterMover = sideSign * postCp;
    const bestAlt = preEvalRes.alternatives?.[0];
    const secondAlt = preEvalRes.alternatives?.[1];
    const bestSan = bestAlt?.san || preEvalRes.bestMove || p.move.san;
    const bestFrom = bestAlt?.from;
    const bestTo = bestAlt?.to;
    const playedIsBest = p.move.san === bestSan;
    const rawLoss = Math.max(0, beforeMover - afterMover);
    const cpLoss = playedIsBest ? 0 : Math.min(1200, rawLoss);

    const chessBefore = new Chess(p.fenBefore);
    const chessAfter = new Chess(p.fenAfter);
    const mateInOneMissed = findImmediateMateInOne(chessBefore);
    const winningCaptureAvail = findWinningLegalCapture(chessBefore);
    const tacticalForkAvail = findForkOrCheckCapture(chessBefore);

    const missedForcedMate =
      (typeof preEvalRes.mateIn === 'number' &&
        Math.sign(preEvalRes.mateIn) === sideSign &&
        !chessAfter.isCheckmate() &&
        (!postEvalRes.mateIn || Math.sign(postEvalRes.mateIn) !== sideSign)) ||
      (Boolean(mateInOneMissed) && !chessAfter.isCheckmate());

    // Detect sacrifice brilliance
    const movedPieceVal = PIECE_VALUES[p.move.piece];
    const oppColor: Color = p.side === 'w' ? 'b' : 'w';
    const movedUnderAttack = analyzeSquareControl(chessAfter, p.move.to as Square, oppColor);
    const movedDefended = analyzeSquareControl(chessAfter, p.move.to as Square, p.side);
    const capturedVal = p.move.captured ? PIECE_VALUES[p.move.captured] : 0;
    const isMaterialSacrifice =
      movedPieceVal >= 320 &&
      movedUnderAttack.attackers > 0 &&
      (movedDefended.attackers === 0 || movedUnderAttack.lowestAttackerValue < movedPieceVal) &&
      capturedVal < movedPieceVal;

    const altGap =
      bestAlt && secondAlt ? sideSign * (bestAlt.evalCp - secondAlt.evalCp) : 0;

    let classification: SovereignMoveClassification = 'Good Move';
    if (missedForcedMate) {
      classification = 'Missed Opportunity';
      mateMissCount++;
    } else if (
      playedIsBest &&
      afterMover >= -20 &&
      (isMaterialSacrifice || (altGap >= 110 && !p.move.captured))
    ) {
      classification = 'Brilliant Move';
    } else if (playedIsBest || cpLoss <= 8) {
      classification = 'Best Move';
    } else if (cpLoss <= 25) {
      classification = 'Excellent Move';
    } else if (cpLoss <= 65) {
      classification = 'Good Move';
    } else if (
      (winningCaptureAvail && p.move.san !== winningCaptureAvail.san && cpLoss >= 120) ||
      (tacticalForkAvail && p.move.san !== tacticalForkAvail && cpLoss >= 130)
    ) {
      classification = 'Missed Opportunity';
    } else if (cpLoss <= 130) {
      classification = 'Inaccuracy';
    } else if (cpLoss <= 270) {
      classification = 'Mistake';
    } else {
      classification = 'Blunder';
    }

    byClassification[classification]++;
    if (p.side === playerColor) {
      playerLossSum += Math.min(400, cpLoss);
      playerMoveTotal++;
      if (i < 16 && p.move.piece === 'p' && bestAlt?.san && /^[NBRQ]/.test(bestAlt.san) && cpLoss >= 60) {
        openingDelayCount++;
      }
    } else {
      aiLossSum += Math.min(400, cpLoss);
      aiMoveTotal++;
    }

    const moveNumber = Math.floor(i / 2) + 1;
    const isPlayerMove = p.side === playerColor;
    const preEvalFmt = formatEvalCp(preCp, preEvalRes.mateIn);
    const postEvalFmt = formatEvalCp(postCp, postEvalRes.mateIn);
    const pawnLossFmt = (cpLoss / 100).toFixed(2);
    const moverLabel = getSideName(p.side, playerColor);

    let explanation = '';
    let teachMeExplanation = '';
    let consequences = '';

    if (classification === 'Brilliant Move') {
      explanation = `${moverLabel} found ${p.move.san}, a sharp tactical or positional resource${isMaterialSacrifice ? ' sacrificing material for decisive initiative' : ' far outperforming alternatives'}.`;
      teachMeExplanation = `Brilliant! You spotted a hidden strength with ${p.move.san}. Even though it looked risky, calculation proves it keeps control (${postEvalFmt}).`;
      consequences = `Evaluation holds at ${postEvalFmt}; opponent is forced onto the defensive.`;
    } else if (classification === 'Best Move') {
      explanation = `${p.move.san} matches the engine's strongest choice (${preEvalFmt} → ${postEvalFmt}).`;
      teachMeExplanation = `${p.move.san} is the top move! It improves piece coordination without giving away counterplay.`;
      consequences = `Preserves optimal position evaluation at ${postEvalFmt}.`;
    } else if (classification === 'Excellent Move') {
      explanation = `${p.move.san} is a very strong practical move (${preEvalFmt} → ${postEvalFmt}, only ${pawnLossFmt} pawn difference vs ${bestSan}).`;
      teachMeExplanation = `Great move! ${p.move.san} keeps almost all of the advantage; ${bestSan} was only marginally sharper.`;
      consequences = `Maintains strong piece harmony at ${postEvalFmt}.`;
    } else if (classification === 'Good Move') {
      explanation = `${p.move.san} keeps a sound, playable game (${preEvalFmt} → ${postEvalFmt}).`;
      teachMeExplanation = `Solid choice. ${p.move.san} develops or defends sensibly, though ${bestSan} offered slightly more pressure.`;
      consequences = `Position remains stable at ${postEvalFmt}.`;
    } else if (classification === 'Missed Opportunity') {
      if (missedForcedMate) {
        explanation = `${p.move.san} missed a forced checkmate${mateInOneMissed ? ` (${mateInOneMissed})` : ''}! (${preEvalFmt} → ${postEvalFmt}).`;
        teachMeExplanation = `Checkmate alert! Always scan every check first—${mateInOneMissed || bestSan} ended the game immediately.`;
        consequences = `Allows the opponent to survive instead of ending the game.`;
      } else if (winningCaptureAvail) {
        missedCapturesCount++;
        explanation = `${p.move.san} overlooked a clean winning capture (${winningCaptureAvail.san} winning the ${winningCaptureAvail.capturedName}).`;
        teachMeExplanation = `Before moving quietly, check captures! ${winningCaptureAvail.san} could have captured an under-protected ${winningCaptureAvail.capturedName}.`;
        consequences = `Drops roughly ${pawnLossFmt} pawns of winning potential (${postEvalFmt}).`;
      } else {
        explanation = `${p.move.san} missed a strong tactical resource (${bestSan}), costing ${pawnLossFmt} pawns.`;
        teachMeExplanation = `There was a sharp tactical tactic (${bestSan}) here—look for moves that attack two pieces or create checks.`;
        consequences = `Shift from ${preEvalFmt} to ${postEvalFmt}.`;
      }
    } else if (classification === 'Inaccuracy') {
      explanation = `${p.move.san} slightly loosens the position (${preEvalFmt} → ${postEvalFmt}, -${pawnLossFmt}). ${bestSan} kept tighter control.`;
      teachMeExplanation = `A small slip. ${bestSan} helped your pieces work better together; ${p.move.san} gives the opponent a little breathing room.`;
      consequences = `Minor evaluation drift of ${pawnLossFmt} pawns.`;
    } else if (classification === 'Mistake') {
      explanation = `${p.move.san} surrenders meaningful advantage or allows active counterplay (${preEvalFmt} → ${postEvalFmt}, -${pawnLossFmt}). ${bestSan} was noticeably stronger.`;
      teachMeExplanation = `Watch out: ${p.move.san} creates a target or misses a key threat. Slow down and check opponent replies before committing—${bestSan} kept things safe.`;
      consequences = `Evaluation shifts significantly to ${postEvalFmt}.`;
    } else {
      explanation = `${p.move.san} is a serious blunder dropping ${pawnLossFmt} pawns (${preEvalFmt} → ${postEvalFmt}). ${bestSan} was urgently needed.`;
      teachMeExplanation = `Big turning point! Always perform a "blunder check" on your destination square and your own pieces before letting go—${bestSan} avoided this loss.`;
      consequences = `Major material or tactical concession (${preEvalFmt} → ${postEvalFmt}).`;
    }

    const arrows: BoardArrow[] = [{ from: p.move.from, to: p.move.to, color: playedIsBest ? '#10B981' : '#38BDF8' }];
    if (!playedIsBest && bestFrom && bestTo && (cpLoss >= 50 || classification === 'Missed Opportunity')) {
      arrows.push({ from: bestFrom, to: bestTo, color: '#F59E0B' });
    }

    analyzedMoves.push({
      ply: i,
      moveNumber,
      side: p.side,
      isPlayerMove,
      san: p.move.san,
      from: p.move.from,
      to: p.move.to,
      fenBefore: p.fenBefore,
      fenAfter: p.fenAfter,
      classification,
      evalBeforeCp: preCp,
      evalAfterCp: postCp,
      cpLoss,
      bestSan,
      bestFrom,
      bestTo,
      explanation,
      teachMeExplanation,
      consequences,
      arrows,
    });

    // Key Moment Extraction (Mistake & Opportunity Detection)
    const hangingAfter = findHangingPieces(chessAfter).filter((h) => h.color === p.side);
    const createdHangingPiece =
      hangingAfter.some((h) => h.value >= 300) &&
      !findHangingPieces(chessBefore).some((b) => b.color === p.side && b.square === hangingAfter[0]?.square);

    if (createdHangingPiece && isPlayerMove) hangingMistakesCount++;

    if (missedForcedMate) {
      keyMoments.push({
        id: `km_${i}_mate`,
        ply: i,
        moveNumber,
        side: p.side,
        isPlayerMove,
        san: p.move.san,
        bestSan: mateInOneMissed || bestSan,
        category: 'Missed Checkmate',
        severity: 'critical',
        title: `Move ${moveNumber}: Missed Checkmate (${mateInOneMissed || bestSan})`,
        explanation,
        howToHandleBetter: `Look at forcing checks first: ${mateInOneMissed || bestSan} finishes the game immediately.`,
        teachMeTip: 'In any sharp attack, list every legal check before picking a quiet move.',
      });
    } else if (classification === 'Blunder') {
      const cat: KeyMomentCategory = createdHangingPiece
        ? 'Hanging Piece'
        : winningCaptureAvail && p.move.san !== winningCaptureAvail.san
          ? 'Missed Capture'
          : p.move.captured
            ? 'Poor Exchange'
            : 'Blunder';
      keyMoments.push({
        id: `km_${i}_blunder`,
        ply: i,
        moveNumber,
        side: p.side,
        isPlayerMove,
        san: p.move.san,
        bestSan,
        category: cat,
        severity: 'critical',
        title: `Move ${moveNumber}: ${cat} (${p.move.san})`,
        explanation,
        howToHandleBetter: `Play ${bestSan} instead to preserve safety and avoid dropping ${pawnLossFmt} pawns.`,
        teachMeTip:
          cat === 'Hanging Piece'
            ? `Your ${hangingAfter[0]?.piece} on ${hangingAfter[0]?.square} was left undefended. Count attackers vs defenders!`
            : 'Do a quick safety check on every forcing capture or check your opponent has next.',
      });
    } else if (classification === 'Missed Opportunity') {
      const cat: KeyMomentCategory =
        bestSan.includes('=Q') || bestSan.includes('=R')
          ? 'Missed Promotion'
          : winningCaptureAvail
            ? 'Missed Capture'
            : 'Missed Tactical Combination';
      keyMoments.push({
        id: `km_${i}_opp`,
        ply: i,
        moveNumber,
        side: p.side,
        isPlayerMove,
        san: p.move.san,
        bestSan,
        category: cat,
        severity: 'high',
        title: `Move ${moveNumber}: ${cat} (${bestSan})`,
        explanation,
        howToHandleBetter: `${bestSan} seized the initiative cleanly rather than ${p.move.san}.`,
        teachMeTip: 'Checks, captures, and pawn pushes to promotion are the fastest ways to spot winning tactics.',
      });
    } else if (classification === 'Mistake' || (createdHangingPiece && cpLoss >= 90)) {
      const cat: KeyMomentCategory = createdHangingPiece
        ? 'Hanging Piece'
        : beforeMover < -120 && bestAlt && sideSign * bestAlt.evalCp >= -60
          ? 'Missed Winning / Saving Resource'
          : 'Mistake';
      keyMoments.push({
        id: `km_${i}_mistake`,
        ply: i,
        moveNumber,
        side: p.side,
        isPlayerMove,
        san: p.move.san,
        bestSan,
        category: cat,
        severity: 'medium',
        title: `Move ${moveNumber}: ${cat} (${p.move.san})`,
        explanation,
        howToHandleBetter: `${bestSan} held much stronger control (${preEvalFmt}).`,
        teachMeTip: 'Ask what your opponent wants to play next—often the best move stops their main threat first.',
      });
    }
  }

  const currentPosEval = positionEvals[positionEvals.length - 1] || {
    id: 'final',
    bestMove: null,
    evalCp: 0,
    alternatives: [],
  };
  const currentChess = new Chess(chess.fen());
  const positionInsights = analyzePositionInsights({
    fen: chess.fen(),
    evalCp: currentPosEval.evalCp,
    mateIn: currentPosEval.mateIn,
    playerColor,
    difficultyRank,
  });

  const recommendedMoves: SovereignRecommendedMove[] = [];
  const alts = currentPosEval.alternatives || [];
  for (let idx = 0; idx < Math.min(recommendedMovesCount, alts.length); idx++) {
    const built = describeRecommendedCandidate(currentChess, alts[idx], idx + 1);
    if (built) recommendedMoves.push(built);
  }

  const playerAccuracy =
    playerMoveTotal > 0
      ? Math.max(20, Math.min(100, Math.round(100 * Math.exp(-0.004 * (playerLossSum / playerMoveTotal)))))
      : 100;
  const aiAccuracy =
    aiMoveTotal > 0
      ? Math.max(20, Math.min(100, Math.round(100 * Math.exp(-0.004 * (aiLossSum / aiMoveTotal)))))
      : 100;

  const recurringWeaknesses: string[] = [];
  if (hangingMistakesCount > 0) {
    recurringWeaknesses.push(
      `Leaving pieces undefended (${hangingMistakesCount} instance${hangingMistakesCount > 1 ? 's' : ''}): verify every piece has protection after moving.`
    );
  }
  if (missedCapturesCount > 0) {
    recurringWeaknesses.push(
      `Overlooked free or winning captures (${missedCapturesCount} time${missedCapturesCount > 1 ? 's' : ''}): scan all enemy undefended pieces each turn.`
    );
  }
  if (openingDelayCount > 0) {
    recurringWeaknesses.push(
      'Delayed piece development in the opening: prioritize Knights, Bishops, and castling before extra pawn moves.'
    );
  }
  if (mateMissCount > 0) {
    recurringWeaknesses.push(
      'Missed forcing checkmate patterns: always evaluate every check on the opponent King.'
    );
  }
  if (recurringWeaknesses.length === 0) {
    recurringWeaknesses.push(
      playerAccuracy >= 82
        ? 'High consistency so far—no glaring recurring tactical pattern detected.'
        : 'Keep focusing on forcing moves (checks & captures) and protecting loose pieces before attacking.'
    );
  }

  // Sort key moments with player critical mistakes/opportunities prioritized first
  keyMoments.sort((a, b) => {
    const sevWeight = { critical: 3, high: 2, medium: 1 };
    const pA = sevWeight[a.severity] + (a.isPlayerMove ? 0.5 : 0);
    const pB = sevWeight[b.severity] + (b.isPlayerMove ? 0.5 : 0);
    return pB - pA || a.ply - b.ply;
  });

  return {
    analyzedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    depthUsed: clampedDepth,
    playerColor,
    difficultyRank,
    totalPlies: plies.length,
    moves: analyzedMoves,
    summaryCounts: {
      playerAccuracy,
      aiAccuracy,
      byClassification,
    },
    positionInsights,
    recommendedMoves,
    keyMoments: keyMoments.slice(0, 12),
    recurringWeaknesses,
    practicalNextAdvice: positionInsights.practicalAdvice,
  };
}
