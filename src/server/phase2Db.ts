import crypto from 'crypto';
import { Chess, type Move } from 'chess.js';
import { getAllOpenings, getSetting, queryOne, runSql, setSetting } from './chessDb.ts';

export interface Phase2Config {
  aiCoachEnabled: boolean;
  aiCoachModel: 'gemini-helium' | 'gemini-4-hydrogen';
  freeDailyCoachQuestions: number;
  freeDailyGameAnalyses: number;
  gameAnalysisRewardXp: number;
  gameAnalysisRewardPoints: number;
  weeklyReportBonusXp: number;
  weeklyReportBonusPoints: number;
  recommendationsEnabled: boolean;
}

export const DEFAULT_PHASE2_CONFIG: Phase2Config = {
  aiCoachEnabled: true,
  aiCoachModel: 'gemini-helium',
  freeDailyCoachQuestions: 5,
  freeDailyGameAnalyses: 2,
  gameAnalysisRewardXp: 25,
  gameAnalysisRewardPoints: 15,
  weeklyReportBonusXp: 40,
  weeklyReportBonusPoints: 25,
  recommendationsEnabled: true,
};

export function getPhase2Config(): Phase2Config {
  const saved = getSetting<Partial<Phase2Config>>('phase2_config', {});
  return {
    ...DEFAULT_PHASE2_CONFIG,
    ...saved,
    aiCoachModel: saved?.aiCoachModel === 'gemini-4-hydrogen' ? 'gemini-4-hydrogen' : 'gemini-helium',
  };
}

export function savePhase2Config(next: Phase2Config): void {
  setSetting('phase2_config', next);
}

export function initPhase2Db(): void {
  runSql(`
    CREATE TABLE IF NOT EXISTS coach_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      context_type TEXT NOT NULL DEFAULT 'general',
      fen TEXT NOT NULL DEFAULT '',
      opening_name TEXT NOT NULL DEFAULT '',
      messages_json TEXT NOT NULL DEFAULT '[]',
      daily_date TEXT NOT NULL,
      question_count INTEGER NOT NULL DEFAULT 0,
      game_session_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  try {
    runSql('ALTER TABLE coach_conversations ADD COLUMN game_session_id TEXT');
  } catch {
    // column already exists
  }
  runSql('CREATE INDEX IF NOT EXISTS idx_coach_conv_user ON coach_conversations(user_id, daily_date, updated_at)');
  runSql('CREATE INDEX IF NOT EXISTS idx_coach_conv_game ON coach_conversations(user_id, game_session_id)');

  runSql(`
    CREATE TABLE IF NOT EXISTS analyzed_games (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      pgn TEXT NOT NULL,
      white_name TEXT NOT NULL DEFAULT 'White',
      black_name TEXT NOT NULL DEFAULT 'Black',
      player_color TEXT NOT NULL DEFAULT 'w',
      result TEXT NOT NULL DEFAULT '*',
      opening_id TEXT,
      opening_name TEXT NOT NULL DEFAULT 'Unclassified Opening',
      eco TEXT NOT NULL DEFAULT '',
      accuracy_white INTEGER NOT NULL DEFAULT 80,
      accuracy_black INTEGER NOT NULL DEFAULT 80,
      player_accuracy INTEGER NOT NULL DEFAULT 80,
      opening_accuracy INTEGER NOT NULL DEFAULT 80,
      middlegame_accuracy INTEGER NOT NULL DEFAULT 80,
      endgame_accuracy INTEGER NOT NULL DEFAULT 80,
      counts_json TEXT NOT NULL DEFAULT '{}',
      moves_analysis_json TEXT NOT NULL DEFAULT '[]',
      key_moments_json TEXT NOT NULL DEFAULT '[]',
      summary_text TEXT NOT NULL DEFAULT '',
      ai_feedback_text TEXT NOT NULL DEFAULT '',
      game_hash TEXT NOT NULL,
      daily_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_analyzed_games_user ON analyzed_games(user_id, created_at)');
  runSql('CREATE INDEX IF NOT EXISTS idx_analyzed_games_hash ON analyzed_games(user_id, game_hash)');

  runSql(`
    CREATE TABLE IF NOT EXISTS weekly_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      week_key TEXT NOT NULL,
      summary_json TEXT NOT NULL DEFAULT '{}',
      claimed_bonus INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, week_key)
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS user_recommendation_actions (
      user_id TEXT NOT NULL,
      rec_key TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      updated_at TEXT NOT NULL,
      PRIMARY KEY(user_id, rec_key)
    )
  `);
}

// ── Server-Side Deterministic Chess Game Analyzer ──────────────────────────────

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const CORE_CENTER = new Set(['d4', 'e4', 'd5', 'e5']);
const RING_CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

export type MoveClassification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface AnalyzedMoveStep {
  ply: number;
  moveNumber: number;
  side: 'w' | 'b';
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  bestSan: string;
  bestFrom: string;
  bestTo: string;
  bestEvalCp: number;
  cpLoss: number;
  classification: MoveClassification;
  phase: 'opening' | 'middlegame' | 'endgame';
  comment: string;
}

export interface KeyMoment {
  ply: number;
  moveNumber: number;
  side: 'w' | 'b';
  san: string;
  bestSan: string;
  classification: MoveClassification;
  cpLoss: number;
  fenBefore: string;
  explanation: string;
}

export interface GameAnalysisResult {
  title: string;
  pgn: string;
  whiteName: string;
  blackName: string;
  result: string;
  playerColor: 'w' | 'b';
  openingId: string | null;
  openingName: string;
  eco: string;
  accuracyWhite: number;
  accuracyBlack: number;
  playerAccuracy: number;
  openingAccuracy: number;
  middlegameAccuracy: number;
  endgameAccuracy: number;
  counts: {
    best: number;
    good: number;
    inaccuracy: number;
    mistake: number;
    blunder: number;
  };
  moves: AnalyzedMoveStep[];
  keyMoments: KeyMoment[];
  summaryText: string;
  gameHash: string;
}

function evaluateStaticCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -9800 : 9800;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition() || chess.isInsufficientMaterial()) {
    return 0;
  }

  let score = 0;
  const board = chess.board();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  let wMinorOffBack = 0;
  let bMinorOffBack = 0;
  let totalMinorMajor = 0;

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (!p) continue;
      if (p.type !== 'p' && p.type !== 'k') totalMinorMajor++;
      const sq = `${files[f]}${8 - r}`;
      let val = PIECE_VALUES[p.type] || 0;

      if (p.type === 'p' || p.type === 'n' || p.type === 'b') {
        if (CORE_CENTER.has(sq)) val += 22;
        else if (RING_CENTER.has(sq)) val += 8;
      }

      if (p.type === 'n' || p.type === 'b') {
        const backRank = p.color === 'w' ? 7 : 0;
        if (r !== backRank) {
          val += 14;
          if (p.color === 'w') wMinorOffBack++;
          else bMinorOffBack++;
        }
      }

      if (p.type === 'p') {
        const adv = p.color === 'w' ? 6 - r : r - 1;
        val += Math.max(0, adv * 6);
      }

      if (p.type === 'k') {
        if (p.color === 'w' && r === 7 && (f === 6 || f === 1 || f === 2)) val += 26;
        if (p.color === 'b' && r === 0 && (f === 6 || f === 1 || f === 2)) val += 26;
      }

      score += p.color === 'w' ? val : -val;
    }
  }

  // Slight discincentive for premature queen excursions before minor pieces develop
  if (totalMinorMajor >= 10) {
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const p = board[r][f];
        if (!p || p.type !== 'q') continue;
        if (p.color === 'w' && r <= 4 && wMinorOffBack < 2) score -= 18;
        if (p.color === 'b' && r >= 3 && bMinorOffBack < 2) score += 18;
      }
    }
  }

  if (chess.inCheck()) {
    score += chess.turn() === 'w' ? -25 : 25;
  }

  return Math.round(score);
}

function orderMovesForSearch(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => {
    const sa =
      (a.san.includes('#') ? 2000 : 0) +
      (a.san.includes('+') ? 120 : 0) +
      (a.captured ? (PIECE_VALUES[a.captured] || 0) - (PIECE_VALUES[a.piece] || 0) * 0.25 + 150 : 0) +
      (a.promotion ? 400 : 0) +
      (a.san === 'O-O' || a.san === 'O-O-O' ? 75 : 0) +
      (CORE_CENTER.has(a.to) ? 28 : 0);
    const sb =
      (b.san.includes('#') ? 2000 : 0) +
      (b.san.includes('+') ? 120 : 0) +
      (b.captured ? (PIECE_VALUES[b.captured] || 0) - (PIECE_VALUES[b.piece] || 0) * 0.25 + 150 : 0) +
      (b.promotion ? 400 : 0) +
      (b.san === 'O-O' || b.san === 'O-O-O' ? 75 : 0) +
      (CORE_CENTER.has(b.to) ? 28 : 0);
    return sb - sa;
  });
}

function evaluateAfterReplyWithRecapture(chessAfterOppReply: Chess, captureSquare?: string): number {
  if (chessAfterOppReply.isCheckmate()) {
    return chessAfterOppReply.turn() === 'w' ? -9800 : 9800;
  }
  if (
    chessAfterOppReply.isDraw() ||
    chessAfterOppReply.isStalemate() ||
    chessAfterOppReply.isThreefoldRepetition() ||
    chessAfterOppReply.isInsufficientMaterial()
  ) {
    return 0;
  }

  let bestScore = evaluateStaticCp(chessAfterOppReply);
  if (!captureSquare) return bestScore;

  // Quiescence 1-ply recapture check on captureSquare so defended captures aren't treated as free pieces
  const sideToRecapture = chessAfterOppReply.turn();
  const recaptures = chessAfterOppReply
    .moves({ verbose: true })
    .filter((m) => m.to === captureSquare)
    .sort((a, b) => (PIECE_VALUES[a.piece] || 0) - (PIECE_VALUES[b.piece] || 0))
    .slice(0, 3);

  for (const rec of recaptures) {
    const clone = new Chess(chessAfterOppReply.fen());
    clone.move(rec);
    const ev = evaluateStaticCp(clone);
    if (sideToRecapture === 'w') {
      if (ev > bestScore) bestScore = ev;
    } else {
      if (ev < bestScore) bestScore = ev;
    }
  }
  return bestScore;
}

function evaluateWithReplyLookahead(chessAfterMove: Chess, mover: 'w' | 'b'): number {
  if (chessAfterMove.isCheckmate()) return mover === 'w' ? 9800 : -9800;
  if (chessAfterMove.isDraw() || chessAfterMove.isStalemate()) return 0;

  const allOppMoves = chessAfterMove.moves({ verbose: true });
  if (allOppMoves.length === 0) return evaluateStaticCp(chessAfterMove);

  // Include ALL tactical replies (checks, captures, promotions) plus top 8 quiet replies
  const tactical = allOppMoves.filter((m) => m.captured || m.san.includes('+') || m.san.includes('#') || m.promotion);
  const quiet = orderMovesForSearch(allOppMoves.filter((m) => !m.captured && !m.san.includes('+') && !m.san.includes('#') && !m.promotion)).slice(0, 8);
  const oppMoves = [...orderMovesForSearch(tactical).slice(0, 14), ...quiet];

  // Opponent picks their best reply (min White score if mover==='w', max White score if mover==='b')
  let bestReplyWhiteEval = mover === 'w' ? Infinity : -Infinity;
  for (const rep of oppMoves) {
    const clone = new Chess(chessAfterMove.fen());
    clone.move(rep);
    const ev = evaluateAfterReplyWithRecapture(clone, rep.captured ? rep.to : undefined);
    if (mover === 'w') {
      if (ev < bestReplyWhiteEval) bestReplyWhiteEval = ev;
    } else {
      if (ev > bestReplyWhiteEval) bestReplyWhiteEval = ev;
    }
  }
  return bestReplyWhiteEval;
}

function classifyLoss(cpLoss: number): MoveClassification {
  if (cpLoss <= 22) return 'best';
  if (cpLoss <= 62) return 'good';
  if (cpLoss <= 130) return 'inaccuracy';
  if (cpLoss <= 250) return 'mistake';
  return 'blunder';
}

function buildMoveComment(
  side: 'w' | 'b',
  san: string,
  bestSan: string,
  cls: MoveClassification,
  cpLoss: number,
  phase: 'opening' | 'middlegame' | 'endgame',
  missedMate: boolean,
  bookOpening?: string | null
): string {
  const actor = side === 'w' ? 'White' : 'Black';
  if (bookOpening) {
    return `Standard opening theory (${bookOpening}).`;
  }
  if (cls === 'best') {
    if (san.includes('#')) return `${actor} delivers checkmate with ${san}!`;
    if (san === 'O-O' || san === 'O-O-O') return `${actor} castles cleanly to tuck the king away and connect rooks.`;
    if (san.includes('+')) return `Sharp forcing check ${san} — maintains top pressure.`;
    return `Strongest practical move in this ${phase} position.`;
  }
  if (cls === 'good') {
    return bestSan !== san
      ? `Solid ${phase} choice; ${bestSan} was slightly sharper.`
      : `Solid, principled continuation.`;
  }
  if (missedMate) {
    return `${actor} missed an immediate checkmate with ${bestSan} instead of ${san}.`;
  }
  const swing = (cpLoss / 100).toFixed(1);
  if (cls === 'inaccuracy') {
    return `Minor slip (${swing} pawns). ${bestSan} kept better piece coordination or center control.`;
  }
  if (cls === 'mistake') {
    return `Mistake (${swing} pawns lost). Playing ${bestSan} instead of ${san} avoids conceding counterplay.`;
  }
  return `Critical blunder (${swing} pawns swing). ${bestSan} was essential here instead of ${san}.`;
}

function cpLossToAccuracy(losses: number[]): number {
  if (losses.length === 0) return 88;
  const avg = losses.reduce((a, b) => a + b, 0) / losses.length;
  return Math.round(Math.max(20, Math.min(99, 98.5 * Math.exp(-0.0042 * avg))));
}

let cachedBookPrefixMap: Map<string, Map<string, string>> | null = null;

function getBookPrefixMap(): Map<string, Map<string, string>> {
  if (cachedBookPrefixMap) return cachedBookPrefixMap;
  const map = new Map<string, Map<string, string>>();
  const addLine = (sans: string[], openingName: string) => {
    for (let i = 0; i < Math.min(sans.length, 12); i++) {
      const prefix = sans.slice(0, i).join(' ');
      let nextMap = map.get(prefix);
      if (!nextMap) {
        nextMap = new Map<string, string>();
        map.set(prefix, nextMap);
      }
      if (!nextMap.has(sans[i])) {
        nextMap.set(sans[i], openingName);
      }
    }
  };

  try {
    const all = getAllOpenings(false);
    for (const op of all) {
      for (const v of op.variations) {
        addLine(v.moves.map((m) => m.san), op.name);
      }
    }
  } catch {
    // Fallback if openings not yet seeded
  }

  // Standard classical opening book baselines
  addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+'], 'Italian Game: Giuoco Piano');
  addLine(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O'], 'Ruy Lopez');
  addLine(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], 'Sicilian Defense: Najdorf');
  addLine(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6'], "Queen's Gambit Declined");
  addLine(['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'], "King's Indian Defense");
  addLine(['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'c5', 'c3'], 'London System');

  cachedBookPrefixMap = map;
  return map;
}

function detectOpeningFromMoves(sans: string[]): { openingId: string | null; openingName: string; eco: string } {
  const all = getAllOpenings(false);
  let bestMatch: { id: string; name: string; eco: string; len: number } | null = null;
  for (const op of all) {
    for (const v of op.variations) {
      const line = v.moves.map((m) => m.san);
      if (line.length === 0) continue;
      let matchLen = 0;
      for (let i = 0; i < Math.min(line.length, sans.length); i++) {
        if (line[i] === sans[i]) matchLen++;
        else break;
      }
      if (matchLen >= 3 && (!bestMatch || matchLen > bestMatch.len)) {
        bestMatch = { id: op.id, name: op.name, eco: op.eco, len: matchLen };
      }
    }
  }
  if (bestMatch) {
    return { openingId: bestMatch.id, openingName: bestMatch.name, eco: bestMatch.eco };
  }
  if (sans[0] === 'e4' && sans[1] === 'e5') return { openingId: null, openingName: "King's Pawn Game", eco: 'C20' };
  if (sans[0] === 'e4' && sans[1] === 'c5') return { openingId: null, openingName: 'Sicilian Defense', eco: 'B20' };
  if (sans[0] === 'd4' && sans[1] === 'd5') return { openingId: null, openingName: "Queen's Pawn Game", eco: 'D00' };
  if (sans[0] === 'd4' && sans[1] === 'Nf6') return { openingId: null, openingName: 'Indian Defense', eco: 'A45' };
  if (sans[0] === 'c4') return { openingId: null, openingName: 'English Opening', eco: 'A10' };
  return { openingId: null, openingName: 'Custom Chess Game', eco: '' };
}

export function computeGameHash(pgnOrMoves: string, playerColor: string): string {
  return crypto.createHash('sha256').update(`${playerColor}:${pgnOrMoves.trim()}`).digest('hex').slice(0, 24);
}

export function analyzeGameServer(input: {
  pgn?: string;
  moves?: string[];
  playerColor?: 'w' | 'b';
  title?: string;
}): GameAnalysisResult {
  const chess = new Chess();
  let whiteName = 'White';
  let blackName = 'Black';
  let result = '*';
  let headerOpening = '';

  if (input.pgn && input.pgn.trim().length > 0) {
    chess.loadPgn(input.pgn.trim());
    const headers = chess.getHeaders();
    if (headers.White) whiteName = headers.White;
    if (headers.Black) blackName = headers.Black;
    if (headers.Result) result = headers.Result;
    if (headers.Opening) headerOpening = headers.Opening;
  } else if (input.moves && input.moves.length > 0) {
    for (const san of input.moves) {
      const m = chess.move(san);
      if (!m) throw new Error(`Illegal move in game list: ${san}`);
    }
  } else {
    throw new Error('Provide a valid PGN or move list to analyze.');
  }

  const fullHistory = chess.history({ verbose: true });
  if (fullHistory.length < 2) {
    throw new Error('Game must contain at least 2 moves to analyze.');
  }
  if (fullHistory.length > 160) {
    // Safety cap to keep analysis responsive
    fullHistory.length = 160;
  }

  if (result === '*') {
    if (chess.isCheckmate()) result = chess.turn() === 'w' ? '0-1' : '1-0';
    else if (chess.isDraw()) result = '1/2-1/2';
  }

  const playerColor: 'w' | 'b' = input.playerColor === 'b' ? 'b' : 'w';
  const replay = new Chess();
  const analyzedMoves: AnalyzedMoveStep[] = [];
  const keyMoments: KeyMoment[] = [];
  const bookMap = getBookPrefixMap();
  const playedSans: string[] = [];

  const whiteLosses: number[] = [];
  const blackLosses: number[] = [];
  const playerPhaseLosses = { opening: [] as number[], middlegame: [] as number[], endgame: [] as number[] };
  const playerCounts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };

  let prevWhiteEval = 15;

  for (let i = 0; i < fullHistory.length; i++) {
    const moveObj = fullHistory[i];
    const side = replay.turn();
    const fenBefore = replay.fen();
    const moveNumber = Math.floor(i / 2) + 1;

    // Determine game phase from move index & piece count
    const pieceCount = replay
      .board()
      .flat()
      .filter((p) => p && p.type !== 'p' && p.type !== 'k').length;
    const phase: 'opening' | 'middlegame' | 'endgame' =
      i < 14 && pieceCount >= 10 ? 'opening' : pieceCount <= 6 ? 'endgame' : 'middlegame';

    // Evaluate candidate moves (tactical moves + top 12 positional + played move)
    const allLegal = replay.moves({ verbose: true });
    const tacticalCands = allLegal.filter((m) => m.captured || m.san.includes('+') || m.san.includes('#') || m.promotion);
    const quietCands = orderMovesForSearch(allLegal.filter((m) => !m.captured && !m.san.includes('+') && !m.san.includes('#') && !m.promotion)).slice(0, 12);
    const candidates = [...orderMovesForSearch(tacticalCands).slice(0, 10), ...quietCands];
    if (!candidates.some((m) => m.san === moveObj.san)) {
      candidates.push(moveObj);
    }

    let bestCandidate = candidates[0];
    let bestScoreForMover = -Infinity;
    let bestWhiteEval = 0;
    let playedWhiteEval = 0;

    for (const cand of candidates) {
      const sim = new Chess(fenBefore);
      sim.move(cand);
      const whiteEval = evaluateWithReplyLookahead(sim, side);
      const moverScore = side === 'w' ? whiteEval : -whiteEval;
      if (moverScore > bestScoreForMover) {
        bestScoreForMover = moverScore;
        bestCandidate = cand;
        bestWhiteEval = whiteEval;
      }
      if (cand.san === moveObj.san) {
        playedWhiteEval = whiteEval;
      }
    }

    const prefixKey = playedSans.join(' ');
    const bookMatchName = i < 12 ? bookMap.get(prefixKey)?.get(moveObj.san) || null : null;

    const playedMove = replay.move(moveObj.san);
    playedSans.push(playedMove.san);
    const fenAfter = replay.fen();

    const evalForMoverPlayed = side === 'w' ? playedWhiteEval : -playedWhiteEval;
    const rawCpLoss = Math.max(0, Math.round(bestScoreForMover - evalForMoverPlayed));
    const missedMate = bestCandidate.san.includes('#') && !playedMove.san.includes('#');
    const isSafeBookMove = Boolean(bookMatchName && !missedMate && rawCpLoss <= 170);
    const finalLoss = missedMate ? Math.max(rawCpLoss, 500) : isSafeBookMove ? 0 : rawCpLoss;
    const classification: MoveClassification = isSafeBookMove ? 'best' : classifyLoss(finalLoss);

    if (side === 'w') whiteLosses.push(finalLoss);
    else blackLosses.push(finalLoss);

    if (side === playerColor) {
      playerCounts[classification]++;
      playerPhaseLosses[phase].push(finalLoss);
    }

    const effectiveBestSan = isSafeBookMove ? playedMove.san : bestCandidate.san;
    const effectiveBestFrom = isSafeBookMove ? playedMove.from : bestCandidate.from;
    const effectiveBestTo = isSafeBookMove ? playedMove.to : bestCandidate.to;
    const comment = buildMoveComment(
      side,
      playedMove.san,
      effectiveBestSan,
      classification,
      finalLoss,
      phase,
      missedMate,
      isSafeBookMove ? bookMatchName : null
    );

    analyzedMoves.push({
      ply: i + 1,
      moveNumber,
      side,
      san: playedMove.san,
      from: playedMove.from,
      to: playedMove.to,
      fenBefore,
      fenAfter,
      evalBeforeCp: prevWhiteEval,
      evalAfterCp: playedWhiteEval,
      bestSan: effectiveBestSan,
      bestFrom: effectiveBestFrom,
      bestTo: effectiveBestTo,
      bestEvalCp: isSafeBookMove ? playedWhiteEval : bestWhiteEval,
      cpLoss: finalLoss,
      classification,
      phase,
      comment,
    });

    if (classification === 'mistake' || classification === 'blunder' || (classification === 'inaccuracy' && finalLoss >= 90)) {
      keyMoments.push({
        ply: i + 1,
        moveNumber,
        side,
        san: playedMove.san,
        bestSan: effectiveBestSan,
        classification,
        cpLoss: finalLoss,
        fenBefore,
        explanation: comment,
      });
    }

    prevWhiteEval = playedWhiteEval;
  }

  keyMoments.sort((a, b) => {
    const scoreA = a.cpLoss * (a.side === playerColor ? 1.35 : 1);
    const scoreB = b.cpLoss * (b.side === playerColor ? 1.35 : 1);
    return scoreB - scoreA;
  });
  const topMoments = keyMoments.slice(0, 6).sort((a, b) => a.ply - b.ply);

  const accuracyWhite = cpLossToAccuracy(whiteLosses);
  const accuracyBlack = cpLossToAccuracy(blackLosses);
  const playerAccuracy = playerColor === 'w' ? accuracyWhite : accuracyBlack;
  const openingAccuracy = cpLossToAccuracy(playerPhaseLosses.opening);
  const middlegameAccuracy = cpLossToAccuracy(playerPhaseLosses.middlegame);
  const endgameAccuracy = cpLossToAccuracy(playerPhaseLosses.endgame);

  const openingMatch = detectOpeningFromMoves(fullHistory.map((m) => m.san));
  const openingName = headerOpening || openingMatch.openingName;
  const canonicalPgn = chess.pgn();
  const gameTitle =
    input.title?.trim() ||
    `${openingName} (${whiteName} vs ${blackName})`;

  const worstPlayerMoment = topMoments.find((m) => m.side === playerColor);
  const summaryParts = [
    `Analyzed ${fullHistory.length} plies (${openingName}${openingMatch.eco ? ` · ${openingMatch.eco}` : ''}).`,
    `Your accuracy as ${playerColor === 'w' ? 'White' : 'Black'}: ${playerAccuracy}% (Opening ${openingAccuracy}%, Middlegame ${middlegameAccuracy}%, Endgame ${endgameAccuracy}%).`,
    `Move breakdown: ${playerCounts.best} best, ${playerCounts.good} good, ${playerCounts.inaccuracy} inaccuracies, ${playerCounts.mistake} mistakes, ${playerCounts.blunder} blunders.`,
    worstPlayerMoment
      ? `Biggest turning point was Move ${worstPlayerMoment.moveNumber} (${worstPlayerMoment.san}): ${worstPlayerMoment.bestSan} would have saved ${(worstPlayerMoment.cpLoss / 100).toFixed(1)} pawns.`
      : 'Very clean play — no major blunders or critical mistakes detected!',
  ];

  return {
    title: gameTitle.slice(0, 140),
    pgn: canonicalPgn,
    whiteName,
    blackName,
    result,
    playerColor,
    openingId: openingMatch.openingId,
    openingName,
    eco: openingMatch.eco,
    accuracyWhite,
    accuracyBlack,
    playerAccuracy,
    openingAccuracy,
    middlegameAccuracy,
    endgameAccuracy,
    counts: playerCounts,
    moves: analyzedMoves,
    keyMoments: topMoments,
    summaryText: summaryParts.join(' '),
    gameHash: computeGameHash(canonicalPgn, playerColor),
  };
}

export function getAnalyzedGameCountToday(userId: string, today: string): number {
  const row = queryOne<{ c: number }>(
    'SELECT COUNT(*) as c FROM analyzed_games WHERE user_id = ? AND daily_date = ?',
    [userId, today]
  );
  return row?.c || 0;
}
