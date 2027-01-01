import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Cpu,
  Flag,
  FlipVertical,
  Handshake,
  History,
  Lightbulb,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChessBoard } from './ChessBoard.tsx';
import { CoachPanel } from './CoachPanel.tsx';
import { EvalBar } from './EvalBar.tsx';
import { FeatureLockGate } from './FeatureLockGate.tsx';
import { MoveStreakBadge } from './MoveStreakBadge.tsx';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';
import { useChessShortcuts } from '../../hooks/useChessShortcuts.ts';
import { academyApi, getAcademyToken } from '../../lib/api.ts';
import {
  clearEndedGameCoachData,
  createGameSessionId,
  detectChessGameEnd,
  type ExplicitGameTermination,
} from '../../chess/gameEndDetector.ts';
import { OPENING_BOOK_REPLIES } from '../../chess/openings.ts';
import {
  applyMoveToLastMovedPieces,
  computeLastMovedPiecesFromMoves,
  EMPTY_LAST_MOVED_PIECES,
  syncLastMovedWithPosition,
  type LastMovedPieces,
} from '../../chess/lastMovedPieces.ts';
import {
  applyEvaluatedMoveToStreak,
  classifyMoveFromEngine,
  INITIAL_MOVE_STREAK,
  restoreMoveStreak,
  toPersistedMoveStreak,
  type MoveStreakState,
} from '../../chess/moveStreaks.ts';
import { playChessSound } from '../../chess/ranks.ts';
import { evaluatePositionSimple, extractGameBlunders } from '../../chess/trainingHelpers.ts';
import type {
  AcademyUser,
  ActiveGameSave,
  BoardArrow,
  ColorSide,
  DifficultyLevel,
  Opening,
  OpeningContinuation,
  SavedGame,
  TrainingPlatformConfig,
} from '../../chess/types.ts';

interface PlaySimViewProps {
  user: AcademyUser;
  openings: Opening[];
  initialContinuation?: OpeningContinuation | null;
  onClearContinuation?: () => void;
  onNavigate?: (tab: string) => void;
  onOpenDeepAnalyzer?: (payload: { moves?: string[]; playerColor?: 'w' | 'b'; title?: string }) => void;
  trainingConfig?: TrainingPlatformConfig;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

type PlayMode = 'ai_play' | 'local_2p' | 'free_play' | 'middlegame' | 'simulator' | 'replay';

interface EngineResponse {
  id: string;
  bestMove: string | null;
  from?: string;
  to?: string;
  evalCp: number;
  source?: string;
  alternatives: { san: string; evalCp: number }[];
}

const DIFFICULTY_ORDER: DifficultyLevel[] = ['beginner', 'easy', 'intermediate', 'advanced', 'expert'];

type AiPersonalityId = 'solid' | 'trickster' | 'gambit' | 'endgame' | 'professor';

const AI_PERSONALITIES: { id: AiPersonalityId; label: string; tip: string }[] = [
  { id: 'solid', label: 'Solid Positional', tip: 'Prioritizes harmony, safe king, and steady top engine moves.' },
  { id: 'trickster', label: 'Tactical Trickster', tip: 'Favors forcing checks, captures, and sharp counterplay.' },
  { id: 'gambit', label: 'Hyper-Aggressive Gambit', tip: 'Loves initiative, pawn pushes, and attacking piece activity.' },
  { id: 'endgame', label: 'Endgame Grinder', tip: 'Steers toward quiet simplifications and trading pieces.' },
  { id: 'professor', label: 'Theory Professor', tip: 'Plays principled book theory and classical responses.' },
];

function choosePersonalityMove(res: EngineResponse, personality: AiPersonalityId): string | null {
  if (!res.bestMove) return null;
  if (personality === 'solid' || res.alternatives.length < 2) return res.bestMove;
  if (personality === 'professor' && res.source === 'opening_book') return res.bestMove;

  const baseEval = res.evalCp;
  const reasonable = res.alternatives.filter((a) => Math.abs(a.evalCp - baseEval) <= 130);
  if (reasonable.length <= 1) return res.bestMove;

  const scoreMove = (san: string): number => {
    if (personality === 'trickster') {
      return (san.includes('+') ? 3 : 0) + (san.includes('x') ? 2 : 0) + (san.startsWith('N') || san.startsWith('Q') ? 1 : 0);
    }
    if (personality === 'gambit') {
      return (san.includes('+') ? 2 : 0) + (san.includes('x') ? 2 : 0) + (/^[a-h][45]/.test(san) ? 2 : 0);
    }
    if (personality === 'endgame') {
      return (san.includes('x') ? 3 : 0) + (san.includes('Q') ? 1 : 0) + (san.includes('+') ? -1 : 0);
    }
    return 0;
  };

  let best = reasonable[0];
  let bestScore = scoreMove(best.san);
  for (const alt of reasonable.slice(1)) {
    const s = scoreMove(alt.san);
    if (s > bestScore) {
      best = alt;
      bestScore = s;
    }
  }
  return best.san || res.bestMove;
}

const DEFAULT_TRAINING_CONFIG: TrainingPlatformConfig = {
  gameModes: {
    ai_play: true,
    local_2p: true,
    online_multiplayer: true,
    free_play: true,
    middlegame: true,
    endgame: true,
    analysis: true,
  },
  engineMaxDifficulty: 'expert',
  engineThinkingDepth: 3,
  analysisEnabled: true,
  openingContinuationEnabled: true,
  premiumAnalysisOnly: false,
};

const STARTING_CHESS = new Chess();
const STARTING_FEN = STARTING_CHESS.fen();
const STARTING_LEGAL_MOVES = STARTING_CHESS.moves();

function computeGameReport(moves: string[], evals: number[], playerColor: ColorSide) {
  let inaccuracies = 0;
  let mistakes = 0;
  let blunders = 0;
  let missedOpportunities = 0;
  let bestMovesCount = 0;
  let biggestDrop = 0;
  let mistakeMove = 'None detected';

  const phaseDrops = { opening: [] as number[], middlegame: [] as number[], endgame: [] as number[] };

  for (let i = 1; i < evals.length; i++) {
    const isPlayerMove = playerColor === 'w' ? i % 2 === 1 : i % 2 === 0;
    const prevWhite = evals[i - 1] ?? 0;
    const curWhite = evals[i] ?? prevWhite;
    const deltaForPlayer = playerColor === 'w' ? curWhite - prevWhite : prevWhite - curWhite;
    const moveNum = Math.ceil(i / 2);
    const san = moves[i - 1] || '';

    if (isPlayerMove) {
      const loss = Math.max(0, -deltaForPlayer);
      if (i <= 12) phaseDrops.opening.push(loss);
      else if (i <= 40) phaseDrops.middlegame.push(loss);
      else phaseDrops.endgame.push(loss);

      if (loss >= 250) blunders++;
      else if (loss >= 120) mistakes++;
      else if (loss >= 60) inaccuracies++;
      else if (deltaForPlayer >= -15) bestMovesCount++;

      if (deltaForPlayer < biggestDrop) {
        biggestDrop = deltaForPlayer;
        mistakeMove = san ? `Move ${moveNum}: ${san} (${(deltaForPlayer / 100).toFixed(2)})` : 'Opening phase';
      }
    } else if (deltaForPlayer >= 180) {
      missedOpportunities++;
    }
  }

  const avgLossToAcc = (arr: number[], fallback: number) => {
    if (arr.length === 0) return fallback;
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    return Math.round(Math.max(35, Math.min(99, 98 - avg * 0.22)));
  };

  return {
    openingAccuracy: avgLossToAcc(phaseDrops.opening, 88),
    middlegameAccuracy: avgLossToAcc(phaseDrops.middlegame, 82),
    endgameAccuracy: avgLossToAcc(phaseDrops.endgame, 85),
    inaccuracies,
    mistakes,
    blunders,
    missedOpportunities,
    bestMovesCount,
    biggestMistake: mistakeMove,
  };
}

function getGameEndReason(game: Chess): string {
  if (game.isCheckmate()) return 'Checkmate';
  if (game.isStalemate()) return 'Stalemate (Draw)';
  if (game.isThreefoldRepetition()) return 'Threefold repetition (Draw)';
  if (game.isInsufficientMaterial()) return 'Insufficient material (Draw)';
  if (game.isDraw()) return '50-move rule / Draw';
  return 'Completed';
}

export const PlaySimView: React.FC<PlaySimViewProps> = ({
  user,
  openings,
  initialContinuation,
  onClearContinuation,
  onNavigate,
  onOpenDeepAnalyzer,
  trainingConfig,
  onUpdateUser,
}) => {
  const cfg = trainingConfig || DEFAULT_TRAINING_CONFIG;
  const maxDiffIdx = DIFFICULTY_ORDER.indexOf(cfg.engineMaxDifficulty || 'expert');
  const allowedDifficulties =
    user.role === 'admin'
      ? DIFFICULTY_ORDER
      : DIFFICULTY_ORDER.slice(0, maxDiffIdx >= 0 ? maxDiffIdx + 1 : 5);
  const analysisLockedByPro =
    cfg.premiumAnalysisOnly && user.subscription !== 'premium' && user.role !== 'admin';
  const { isUnlocked } = useFeatureUnlocks();
  const clocksUnlocked = isUnlocked('chess_clocks');
  const shortcutsUnlocked = isUnlocked('keyboard_shortcuts');
  const personalitiesUnlocked = isUnlocked('ai_personalities');

  const [mode, setMode] = useState<PlayMode>('ai_play');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(
    allowedDifficulties.includes('easy') ? 'easy' : allowedDifficulties[0]
  );
  const [aiPersonality, setAiPersonality] = useState<AiPersonalityId>('solid');
  const [playerColor, setPlayerColor] = useState<ColorSide>('w');
  const [selectedOpeningId, setSelectedOpeningId] = useState<string>(openings[0]?.id || 'italian_game');
  const [activeOpeningCtx, setActiveOpeningCtx] = useState<{
    openingId: string | null;
    openingName: string;
    variationName?: string;
  } | null>(null);

  const [fen, setFen] = useState<string>(new Chess().fen());
  const [history, setHistory] = useState<string[]>([]);
  const [evalHistory, setEvalHistory] = useState<number[]>([0]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [evalCp, setEvalCp] = useState<number>(0);
  const [thinking, setThinking] = useState<boolean>(false);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [showThreats, setShowThreats] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('Make your first move on the board.');
  const [gameSaved, setGameSaved] = useState<boolean>(false);
  const [simMatches, setSimMatches] = useState<number>(0);
  const [simMoves, setSimMoves] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [gameSessionId, setGameSessionId] = useState<string>(() => createGameSessionId('arena'));
  const [explicitTermination, setExplicitTermination] = useState<ExplicitGameTermination | null>(null);
  const [confirmResign, setConfirmResign] = useState<boolean>(false);
  const [hintBestSan, setHintBestSan] = useState<string | null>(null);
  const [coachResetNotice, setCoachResetNotice] = useState<string | null>(null);
  const [moveStreak, setMoveStreak] = useState<MoveStreakState>(INITIAL_MOVE_STREAK);

  // Replay / Analysis mode state
  const [selectedGameId, setSelectedGameId] = useState<string | null>(user.games[0]?.id || null);
  const [replayStep, setReplayStep] = useState<number>(0);
  const [replaySuggestion, setReplaySuggestion] = useState<{ san: string; evalCp: number } | null>(null);
  const [analyzingReplay, setAnalyzingReplay] = useState(false);

  // PGN Importer state
  const [pgnInput, setPgnInput] = useState('');
  const [pgnStatus, setPgnStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Playable Chess Clocks state (seconds)
  const [timeControl, setTimeControl] = useState<'none' | '3+2' | '5+0' | '10+0' | '15+10'>('none');
  const [whiteClock, setWhiteClock] = useState<number>(300);
  const [blackClock, setBlackClock] = useState<number>(300);
  const [clockFlagged, setClockFlagged] = useState<'w' | 'b' | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, (res: EngineResponse) => void>>(new Map());
  const consumedContinuationRef = useRef<string | null>(null);
  const hintReqGenRef = useRef<number>(0);
  const engineReqGenRef = useRef<number>(0);
  const clearedEndedSessionRef = useRef<Set<string>>(new Set());
  const moveStreakRef = useRef<MoveStreakState>(INITIAL_MOVE_STREAK);
  const streakBaselineRef = useRef<{ fen: string; evalCp: number; bestMove: string | null } | null>(null);
  const streakHistoryRef = useRef<MoveStreakState[]>([]);
  const awardedPliesRef = useRef<Set<number>>(new Set());

  const updateMoveStreak = (next: MoveStreakState) => {
    moveStreakRef.current = next;
    setMoveStreak(next);
  };

  const resetMoveStreakState = (next: MoveStreakState = INITIAL_MOVE_STREAK) => {
    moveStreakRef.current = next;
    setMoveStreak(next);
    streakBaselineRef.current = null;
    streakHistoryRef.current = [];
    awardedPliesRef.current = new Set();
  };

  const getTcConfig = (tc: typeof timeControl): { base: number; inc: number } => {
    if (tc === '3+2') return { base: 180, inc: 2 };
    if (tc === '5+0') return { base: 300, inc: 0 };
    if (tc === '10+0') return { base: 600, inc: 0 };
    if (tc === '15+10') return { base: 900, inc: 10 };
    return { base: 0, inc: 0 };
  };

  const formatClock = (secs: number): string => {
    const s = Math.max(0, Math.floor(secs));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, '0')}`;
  };

  const applyTimeControl = (tc: typeof timeControl) => {
    setTimeControl(tc);
    const { base } = getTcConfig(tc);
    setWhiteClock(base || 300);
    setBlackClock(base || 300);
    setClockFlagged(null);
  };

  useEffect(() => {
    const worker = new Worker(new URL('../../workers/engineWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<EngineResponse>) => {
      const resolver = pendingRef.current.get(event.data.id);
      if (resolver) {
        pendingRef.current.delete(event.data.id);
        resolver(event.data);
      }
    };
    workerRef.current = worker;
    // Pre-warm baseline evaluation for the starting board so Move 1 is graded immediately
    const startGen = engineReqGenRef.current;
    const initTimer = window.setTimeout(() => {
      if (startGen === engineReqGenRef.current && history.length === 0) {
        refreshStreakBaseline(fen, startGen);
      }
    }, 120);
    return () => {
      window.clearTimeout(initTimer);
      worker.terminate();
      workerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const askEngine = (
    targetFen: string,
    diff: DifficultyLevel,
    options?: { useBook?: boolean; depthOverride?: number; timeBudgetMs?: number }
  ): Promise<EngineResponse> => {
    return new Promise((resolve) => {
      if (!workerRef.current) {
        resolve({ id: 'none', bestMove: null, evalCp: 0, alternatives: [] });
        return;
      }
      const id = `eng_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const key = targetFen.split(' ').slice(0, 4).join(' ');
      const bookMoves = options?.useBook === false ? undefined : OPENING_BOOK_REPLIES[key] || [];
      pendingRef.current.set(id, resolve);
      workerRef.current.postMessage({
        id,
        fen: targetFen,
        difficulty: diff,
        bookMoves,
        depthOverride: options?.depthOverride ?? cfg.engineThinkingDepth,
        timeBudgetMs: options?.timeBudgetMs,
      });
    });
  };

  const analyzePositionTrueEval = (targetFen: string): Promise<EngineResponse> =>
    askEngine(targetFen, 'advanced', {
      useBook: false,
      depthOverride: 2,
      timeBudgetMs: 750,
    });

  const refreshStreakBaseline = (targetFen: string, myGen: number) => {
    void analyzePositionTrueEval(targetFen).then((res) => {
      if (myGen !== engineReqGenRef.current) return;
      if (!res.bestMove && res.alternatives.length === 0) return;
      streakBaselineRef.current = {
        fen: targetFen,
        evalCp: res.evalCp,
        bestMove: res.alternatives[0]?.san || res.bestMove,
      };
    });
  };

  const evaluateMoveForStreak = async (params: {
    fenBefore: string;
    fenAfter: string;
    san: string;
    side: ColorSide;
    plyIndex: number;
    myGen: number;
    awardXp: boolean;
    knownAfterRes?: EngineResponse | null;
    isCheckmate?: boolean;
    isDraw?: boolean;
  }): Promise<MoveStreakState> => {
    const {
      fenBefore,
      fenAfter,
      san,
      side,
      plyIndex,
      myGen,
      awardXp,
      knownAfterRes,
      isCheckmate,
      isDraw,
    } = params;

    updateMoveStreak({ ...moveStreakRef.current, isAnalyzing: true });

    let baseline = streakBaselineRef.current;
    if (!baseline || baseline.fen !== fenBefore) {
      const preRes = await analyzePositionTrueEval(fenBefore);
      if (myGen !== engineReqGenRef.current) return moveStreakRef.current;
      baseline = {
        fen: fenBefore,
        evalCp: preRes.evalCp,
        bestMove: preRes.alternatives[0]?.san || preRes.bestMove,
      };
      streakBaselineRef.current = baseline;
    }

    let postEvalCp: number;
    if (isCheckmate) {
      postEvalCp = side === 'w' ? 99000 : -99000;
    } else if (isDraw) {
      postEvalCp = 0;
    } else if (knownAfterRes && knownAfterRes.source === 'engine') {
      postEvalCp = knownAfterRes.evalCp;
    } else {
      const postRes = await analyzePositionTrueEval(fenAfter);
      if (myGen !== engineReqGenRef.current) return moveStreakRef.current;
      postEvalCp = postRes.evalCp;
    }

    if (myGen !== engineReqGenRef.current) return moveStreakRef.current;

    const classification = classifyMoveFromEngine({
      side,
      san,
      bestSan: baseline.bestMove,
      preEvalCp: baseline.evalCp,
      postEvalCp,
    });

    const canAwardXp = awardXp && !awardedPliesRef.current.has(plyIndex);
    streakHistoryRef.current.push(moveStreakRef.current);
    const { next, xpAwarded } = applyEvaluatedMoveToStreak(
      moveStreakRef.current,
      classification,
      { awardXp: canAwardXp }
    );
    updateMoveStreak(next);

    if (xpAwarded > 0) {
      awardedPliesRef.current.add(plyIndex);
      onUpdateUser((prev) => prev, xpAwarded);
    }
    return next;
  };

  // Load exact opening continuation without resetting the board
  useEffect(() => {
    if (!initialContinuation) return;
    const sig = `${initialContinuation.fen}|${initialContinuation.history.join(',')}`;
    if (consumedContinuationRef.current === sig) return;
    consumedContinuationRef.current = sig;

    let safeChess: Chess;
    try {
      safeChess = new Chess(initialContinuation.fen);
    } catch {
      safeChess = new Chess();
    }

    const nextMode: PlayMode = initialContinuation.autoStartMode || 'ai_play';
    engineReqGenRef.current += 1;
    hintReqGenRef.current += 1;
    const myGen = engineReqGenRef.current;
    setGameSessionId(createGameSessionId('arena'));
    setExplicitTermination(null);
    setConfirmResign(false);
    setHintBestSan(null);
    setCoachResetNotice(null);
    setClockFlagged(null);
    resetMoveStreakState();
    setMode(nextMode);
    setPlayerColor(initialContinuation.playerColor);
    setFlipped(initialContinuation.playerColor === 'b');
    setFen(safeChess.fen());
    setHistory(initialContinuation.history);
    setEvalHistory(new Array(initialContinuation.history.length + 1).fill(0));
    setLastMove(null);
    setEvalCp(0);
    setHintArrow(null);
    setGameSaved(false);
    setActiveOpeningCtx({
      openingId: initialContinuation.openingId,
      openingName: initialContinuation.openingName,
      variationName: initialContinuation.variationName,
    });
    if (initialContinuation.openingId) {
      setSelectedOpeningId(initialContinuation.openingId);
    }
    const turnLabel = safeChess.turn() === 'w' ? 'White' : 'Black';
    setStatusMsg(
      `Continuing ${initialContinuation.openingName}${
        initialContinuation.variationName ? ` (${initialContinuation.variationName})` : ''
      } — ${turnLabel} to move with full rights preserved.`
    );

    // If playing vs AI and it is the engine's turn immediately, let AI reply cleanly
    if ((nextMode === 'ai_play' || nextMode === 'middlegame') && safeChess.turn() !== initialContinuation.playerColor && !safeChess.isGameOver()) {
      setThinking(true);
      void askEngine(safeChess.fen(), difficulty).then((res) => {
        if (myGen !== engineReqGenRef.current) return;
        if (res.bestMove) {
          const after = new Chess(safeChess.fen());
          const aiMove = after.move(res.bestMove);
          if (aiMove) {
            setFen(after.fen());
            setHistory([...initialContinuation.history, aiMove.san]);
            setLastMove({ from: aiMove.from, to: aiMove.to });
            setEvalCp(res.evalCp);
            setEvalHistory((prev) => [...prev, res.evalCp]);
            setStatusMsg(`Continuing ${initialContinuation.openingName} — AI played ${aiMove.san}. Your turn.`);
            refreshStreakBaseline(after.fen(), myGen);
          }
        }
        setThinking(false);
      });
    } else if (!safeChess.isGameOver()) {
      refreshStreakBaseline(safeChess.fen(), myGen);
    }

    onClearContinuation?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialContinuation]);

  const activeOpening = useMemo(
    () => openings.find((o) => o.id === selectedOpeningId) || openings[0],
    [openings, selectedOpeningId]
  );

  const chess = useMemo(() => new Chess(fen), [fen]);
  const clockTermination: ExplicitGameTermination | null = useMemo(
    () =>
      clockFlagged
        ? {
            type: 'timeout',
            winner: clockFlagged === 'w' ? 'b' : 'w',
            reason: clockFlagged === 'w' ? 'White ran out of time' : 'Black ran out of time',
          }
        : null,
    [clockFlagged]
  );
  const gameEnd = useMemo(
    () => detectChessGameEnd(chess, explicitTermination || clockTermination),
    [chess, explicitTermination, clockTermination]
  );
  const isOver = gameEnd.isEnded;
  const claimableDrawCondition =
    chess.isThreefoldRepetition()
      ? 'threefold_repetition'
      : typeof chess.isDrawByFiftyMoves === 'function' && chess.isDrawByFiftyMoves()
      ? 'fifty_move_rule'
      : null;

  // Countdown chess clock when unlocked and active
  useEffect(() => {
    if (!clocksUnlocked || timeControl === 'none' || mode === 'replay' || mode === 'free_play') return;
    if (isOver || history.length === 0) return;
    const turn = chess.turn();
    const timer = window.setInterval(() => {
      if (turn === 'w') {
        setWhiteClock((prev) => {
          if (prev <= 1) {
            setClockFlagged('w');
            setStatusMsg('Time out! White ran out of time — Black wins.');
            return 0;
          }
          return prev - 1;
        });
      } else {
        setBlackClock((prev) => {
          if (prev <= 1) {
            setClockFlagged('b');
            setStatusMsg('Time out! Black ran out of time — White wins.');
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clocksUnlocked, timeControl, mode, fen, history.length, isOver]);

  const persistActiveGame = (
    nextFen: string,
    nextHistory: string[],
    nextEvals: number[],
    nextMode: PlayMode,
    nextColor: ColorSide,
    streakOverride?: MoveStreakState
  ) => {
    if (nextMode === 'replay' || nextHistory.length === 0) return;
    const c = new Chess(nextFen);
    if (detectChessGameEnd(c, explicitTermination || clockTermination).isEnded) return;
    const save: ActiveGameSave = {
      gameSessionId,
      fen: nextFen,
      pgn: c.pgn(),
      history: nextHistory,
      evalHistory: nextEvals,
      mode: nextMode,
      playerColor: nextColor,
      difficulty,
      openingId: activeOpeningCtx?.openingId || (nextMode === 'simulator' ? activeOpening?.id || null : null),
      openingName:
        activeOpeningCtx?.openingName || (nextMode === 'simulator' ? activeOpening?.name || 'Opening Simulator' : 'Practice Arena'),
      variationName: activeOpeningCtx?.variationName,
      moveStreak: toPersistedMoveStreak(streakOverride || moveStreakRef.current),
      updatedAt: new Date().toISOString(),
    };
    onUpdateUser((prev) => ({ ...prev, activeGame: save }));
  };

  const handleResumeSaved = () => {
    const saved = user.activeGame;
    if (!saved) return;
    try {
      const c = new Chess(saved.fen);
      engineReqGenRef.current += 1;
      hintReqGenRef.current += 1;
      const myGen = engineReqGenRef.current;
      setGameSessionId(saved.gameSessionId || createGameSessionId('arena'));
      setExplicitTermination(null);
      setConfirmResign(false);
      setHintBestSan(null);
      setCoachResetNotice(null);
      setClockFlagged(null);
      resetMoveStreakState(restoreMoveStreak(saved.moveStreak));
      setMode(saved.mode);
      setPlayerColor(saved.playerColor);
      setDifficulty(saved.difficulty);
      setFlipped(saved.playerColor === 'b');
      setFen(c.fen());
      setHistory(saved.history);
      setEvalHistory(saved.evalHistory.length ? saved.evalHistory : [0]);
      setLastMove(null);
      setHintArrow(null);
      setGameSaved(false);
      setActiveOpeningCtx({
        openingId: saved.openingId,
        openingName: saved.openingName,
        variationName: saved.variationName,
      });
      setStatusMsg(`Resumed ${saved.openingName} at move ${Math.ceil((saved.history.length + 1) / 2)}.`);
      if (!c.isGameOver()) {
        refreshStreakBaseline(c.fen(), myGen);
      }
    } catch {
      onUpdateUser((prev) => ({ ...prev, activeGame: null }));
    }
  };

  const finalizeGameIfOver = (
    gameChess: Chess,
    moves: string[],
    evals: number[],
    terminationOverride?: ExplicitGameTermination | null
  ) => {
    const endInfo = detectChessGameEnd(gameChess, terminationOverride);
    if (!endInfo.isEnded || gameSaved) return;
    setGameSaved(true);
    const reason = endInfo.reason || getGameEndReason(gameChess);
    let result: 'win' | 'loss' | 'draw' = 'draw';
    if (endInfo.winner === 'w' || endInfo.winner === 'b') {
      result = endInfo.winner === playerColor ? 'win' : 'loss';
      if (endInfo.condition === 'checkmate') {
        setStatusMsg(result === 'win' ? 'Checkmate! You win the game.' : 'Checkmate! Opponent wins this round.');
      } else {
        const winnerLabel = endInfo.winner === 'w' ? 'White' : 'Black';
        setStatusMsg(`Game over — ${reason}. ${winnerLabel} wins.`);
      }
    } else {
      setStatusMsg(`Game over — ${reason}.`);
    }

    const report = computeGameReport(moves, evals, playerColor);
    const simAcc = mode === 'simulator' && simMoves > 0 ? Math.round((simMatches / simMoves) * 100) : report.openingAccuracy;

    const saved: SavedGame = {
      id: `gm_${Date.now()}`,
      openingId: activeOpeningCtx?.openingId || (mode === 'simulator' ? activeOpening?.id || null : null),
      openingName:
        activeOpeningCtx?.openingName ||
        (mode === 'simulator' ? activeOpening?.name || 'Custom Opening' : mode === 'local_2p' ? 'Local 2-Player' : mode === 'free_play' ? 'Free Play' : 'Practice vs AI'),
      variationName: activeOpeningCtx?.variationName,
      playerColor,
      difficulty,
      mode: mode === 'replay' ? 'ai_play' : mode,
      result,
      resultReason: reason,
      pgn: gameChess.pgn(),
      moves,
      evalHistory: evals,
      openingAccuracy: Math.min(100, Math.max(0, simAcc)),
      middlegameAccuracy: report.middlegameAccuracy,
      endgameAccuracy: report.endgameAccuracy,
      inaccuracies: report.inaccuracies,
      mistakes: report.mistakes,
      blunders: report.blunders,
      missedOpportunities: report.missedOpportunities,
      bestMovesCount: report.bestMovesCount,
      bestStreak: moveStreakRef.current.best,
      streakBonusXp: moveStreakRef.current.totalBonusXp,
      bestMove: moves[0] || '—',
      biggestMistake: report.biggestMistake,
      recommendation:
        result === 'win'
          ? 'Strong conversion! Review the analysis report and consider stepping up one difficulty tier.'
          : 'Inspect your largest swing in Game Analysis and try the middlegame or endgame drills for that phase.',
      createdAt: new Date().toISOString(),
    };

    const extractedBlunders = extractGameBlunders(
      moves,
      evals,
      playerColor,
      saved.openingId,
      saved.openingName
    );
    if (extractedBlunders.length > 0) {
      setSavedNotice(
        `${extractedBlunders.length} mistake${extractedBlunders.length === 1 ? '' : 's'} saved to your Review queue!`
      );
    }

    onUpdateUser((prev) => {
      const updatedMastery = { ...prev.mastery };
      if (saved.openingId && updatedMastery[saved.openingId]) {
        const cur = updatedMastery[saved.openingId];
        updatedMastery[saved.openingId] = {
          ...cur,
          practiceGames: cur.practiceGames + 1,
          practiceWins: cur.practiceWins + (result === 'win' ? 1 : 0),
        };
      }
      const existingFens = new Set(prev.reviewQueue.map((r) => r.fen));
      const newItems = extractedBlunders.filter((b) => !existingFens.has(b.fen));
      const nextQueue = [...newItems, ...prev.reviewQueue].slice(0, 60);
      return {
        ...prev,
        activeGame: null,
        mastery: updatedMastery,
        reviewQueue: nextQueue,
        games: [saved, ...prev.games].slice(0, 30),
      };
    }, result === 'win' ? 100 : 35);
    setSelectedGameId(saved.id);
    setReplayStep(0);
  };

  // Finalize clock-flag timeout cleanly into official game history
  useEffect(() => {
    if (!clockFlagged || gameSaved) return;
    finalizeGameIfOver(chess, history, evalHistory, clockTermination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clockFlagged]);

  // Automatically clear all ended-game data from the AI Chess Coach when a game officially ends
  useEffect(() => {
    if (!gameEnd.isEnded) return;
    hintReqGenRef.current += 1;
    engineReqGenRef.current += 1;
    setThinking(false);
    setHintArrow(null);
    setHintBestSan(null);
    setShowThreats(false);
    setConfirmResign(false);

    if (clearedEndedSessionRef.current.has(gameSessionId)) return;
    clearedEndedSessionRef.current.add(gameSessionId);

    clearEndedGameCoachData(gameSessionId, gameEnd.condition || 'automatic_draw', gameEnd.reason);
    if (getAcademyToken()) {
      void academyApi.clearEndedGameCoach(gameSessionId).catch(() => {});
    }
    setCoachResetNotice(
      `${gameEnd.reason || 'Game ended'} — ended-game Coach data cleared and ready for a new game.`
    );
  }, [gameEnd.isEnded, gameEnd.condition, gameEnd.reason, gameSessionId]);

  const resetGame = (color = playerColor, diff = difficulty, clearCtx = true) => {
    const start = new Chess();
    engineReqGenRef.current += 1;
    hintReqGenRef.current += 1;
    const myGen = engineReqGenRef.current;
    setGameSessionId(createGameSessionId('arena'));
    setExplicitTermination(null);
    setConfirmResign(false);
    setHintBestSan(null);
    setCoachResetNotice(null);
    resetMoveStreakState();
    setFen(start.fen());
    setHistory([]);
    setEvalHistory([0]);
    setLastMove(null);
    setEvalCp(0);
    setHintArrow(null);
    setThinking(false);
    setGameSaved(false);
    setSimMatches(0);
    setSimMoves(0);
    if (clearCtx) setActiveOpeningCtx(null);
    setFlipped(color === 'b');
    setClockFlagged(null);
    const tcCfg = getTcConfig(timeControl);
    if (tcCfg.base > 0) {
      setWhiteClock(tcCfg.base);
      setBlackClock(tcCfg.base);
    }
    onUpdateUser((prev) => ({ ...prev, activeGame: null }));
    setStatusMsg(
      mode === 'local_2p' || mode === 'free_play'
        ? 'White to move on the board.'
        : color === 'w'
          ? 'Your turn as White.'
          : 'Engine is making White’s first move...'
    );

    if ((mode === 'ai_play' || mode === 'simulator' || mode === 'middlegame') && color === 'b') {
      setThinking(true);
      setTimeout(async () => {
        const res = await askEngine(start.fen(), diff);
        if (myGen !== engineReqGenRef.current) return;
        if (res.bestMove) {
          const c = new Chess(start.fen());
          const m = c.move(res.bestMove);
          if (m) {
            setFen(c.fen());
            setHistory([m.san]);
            setLastMove({ from: m.from, to: m.to });
            setEvalCp(res.evalCp);
            setEvalHistory([0, res.evalCp]);
            setStatusMsg(`AI played ${m.san}${res.source === 'opening_book' ? ' (theory)' : ''}. Your turn.`);
            playChessSound('move', user.preferences.soundEnabled);
            refreshStreakBaseline(c.fen(), myGen);
          }
        }
        setThinking(false);
      }, 280);
    } else {
      refreshStreakBaseline(start.fen(), myGen);
    }
  };

  const handleResign = () => {
    if (isOver) return;
    const loserSide: ColorSide =
      mode === 'local_2p' || mode === 'free_play' ? chess.turn() : playerColor;
    const winnerSide: ColorSide = loserSide === 'w' ? 'b' : 'w';
    const termination: ExplicitGameTermination = {
      type: 'resignation',
      winner: winnerSide,
      reason: `${loserSide === 'w' ? 'White' : 'Black'} resigned`,
    };
    setConfirmResign(false);
    setExplicitTermination(termination);
    finalizeGameIfOver(chess, history, evalHistory, termination);
  };

  const handleAgreeOrClaimDraw = () => {
    if (isOver) return;
    const termination: ExplicitGameTermination = claimableDrawCondition
      ? {
          type: claimableDrawCondition,
          reason:
            claimableDrawCondition === 'threefold_repetition'
              ? 'Threefold repetition (Draw claimed)'
              : 'Fifty-move rule (Draw claimed)',
        }
      : {
          type: 'draw_agreement',
          reason: 'Draw by agreement',
        };
    setConfirmResign(false);
    setExplicitTermination(termination);
    finalizeGameIfOver(chess, history, evalHistory, termination);
  };

  const handlePlayerMove = (from: string, to: string, promotion?: string): boolean => {
    if (thinking || isOver) return false;
    const bothSidesManual = mode === 'local_2p' || mode === 'free_play';
    if (!bothSidesManual && chess.turn() !== playerColor) return false;

    const next = new Chess(fen);
    let moved;
    try {
      moved = next.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;

    const myGen = engineReqGenRef.current;
    setHintArrow(null);
    setHintBestSan(null);
    playChessSound(moved.captured ? 'capture' : next.inCheck() ? 'check' : 'move', user.preferences.soundEnabled);

    const newHistory = [...history, moved.san];
    const approxEvals = [...evalHistory, evalCp];
    setFen(next.fen());
    setHistory(newHistory);
    setLastMove({ from: moved.from, to: moved.to });

    // Apply clock increment for the side that just moved
    if (clocksUnlocked && timeControl !== 'none') {
      const { inc } = getTcConfig(timeControl);
      if (inc > 0) {
        if (moved.color === 'w') setWhiteClock((c) => c + inc);
        else setBlackClock((c) => c + inc);
      }
    }

    const fenBeforeMove = fen;
    const plyIndex = history.length;

    if (next.isGameOver()) {
      void evaluateMoveForStreak({
        fenBefore: fenBeforeMove,
        fenAfter: next.fen(),
        san: moved.san,
        side: moved.color,
        plyIndex,
        myGen,
        awardXp: !bothSidesManual,
        isCheckmate: next.isCheckmate(),
        isDraw: next.isDraw() || next.isStalemate(),
      }).finally(() => {
        finalizeGameIfOver(next, newHistory, approxEvals);
      });
      return true;
    }

    if (bothSidesManual) {
      const turnLabel = next.turn() === 'w' ? 'White' : 'Black';
      setStatusMsg(`${moved.san} played. ${turnLabel} to move.`);
      // Quick non-blocking true engine eval refresh + streak check (no XP farm in local/free play)
      void analyzePositionTrueEval(next.fen()).then(async (res) => {
        if (myGen !== engineReqGenRef.current) return;
        setEvalCp(res.evalCp);
        const updatedEvals = [...evalHistory, res.evalCp];
        setEvalHistory(updatedEvals);
        const nextStreak = await evaluateMoveForStreak({
          fenBefore: fenBeforeMove,
          fenAfter: next.fen(),
          san: moved.san,
          side: moved.color,
          plyIndex,
          myGen,
          awardXp: false,
          knownAfterRes: res,
        });
        if (myGen !== engineReqGenRef.current) return;
        streakBaselineRef.current = {
          fen: next.fen(),
          evalCp: res.evalCp,
          bestMove: res.alternatives[0]?.san || res.bestMove,
        };
        persistActiveGame(next.fen(), newHistory, updatedEvals, mode, playerColor, nextStreak);
      });
      return true;
    }

    if (mode === 'simulator' && history.length < 10) {
      const bookKey = fen.split(' ').slice(0, 4).join(' ');
      const book = OPENING_BOOK_REPLIES[bookKey] || [];
      setSimMoves((n) => n + 1);
      if (book.includes(moved.san)) {
        setSimMatches((n) => n + 1);
        setStatusMsg(`Book move ${moved.san}! Continuing ${activeOpening?.name}.`);
      } else {
        setStatusMsg(`${moved.san} leaves book theory — exploring deviation freely!`);
      }
    } else if (mode === 'middlegame') {
      setStatusMsg(`Played ${moved.san}. Engine evaluating plan...`);
    } else {
      setStatusMsg(`You played ${moved.san}. Engine thinking...`);
    }

    setThinking(true);
    void askEngine(next.fen(), difficulty).then(async (res) => {
      if (myGen !== engineReqGenRef.current) {
        setThinking(false);
        return;
      }
      const nextStreak = await evaluateMoveForStreak({
        fenBefore: fenBeforeMove,
        fenAfter: next.fen(),
        san: moved.san,
        side: moved.color,
        plyIndex,
        myGen,
        awardXp: true,
        knownAfterRes:
          res.source === 'engine' && (difficulty === 'advanced' || difficulty === 'expert')
            ? res
            : null,
      });
      if (myGen !== engineReqGenRef.current) {
        setThinking(false);
        return;
      }

      const chosenSan = personalitiesUnlocked ? choosePersonalityMove(res, aiPersonality) : res.bestMove;
      if (chosenSan) {
        const afterAi = new Chess(next.fen());
        const aiMove = afterAi.move(chosenSan);
        if (aiMove) {
          const updatedHistory = [...newHistory, aiMove.san];
          const updatedEvals = [...evalHistory, res.evalCp, res.evalCp];
          setFen(afterAi.fen());
          setHistory(updatedHistory);
          setLastMove({ from: aiMove.from, to: aiMove.to });
          setEvalCp(res.evalCp);
          setEvalHistory(updatedEvals);
          playChessSound(aiMove.captured ? 'capture' : afterAi.inCheck() ? 'check' : 'move', user.preferences.soundEnabled);
          const pLabel = personalitiesUnlocked && aiPersonality !== 'solid'
            ? ` (${AI_PERSONALITIES.find((p) => p.id === aiPersonality)?.label})`
            : '';
          setStatusMsg(`AI${pLabel} played ${aiMove.san}${res.source === 'opening_book' ? ' (book)' : ''}. Your turn.`);
          if (afterAi.isGameOver()) {
            finalizeGameIfOver(afterAi, updatedHistory, updatedEvals);
          } else {
            persistActiveGame(afterAi.fen(), updatedHistory, updatedEvals, mode, playerColor, nextStreak);
            refreshStreakBaseline(afterAi.fen(), myGen);
          }
        }
      }
      setThinking(false);
    });
    return true;
  };

  const handleUndo = () => {
    const step = mode === 'local_2p' || mode === 'free_play' ? 1 : 2;
    if (history.length < step || thinking || isOver) return;
    const baseFen = activeOpeningCtx ? new Chess().fen() : new Chess().fen();
    const replay = new Chess(baseFen);
    const target = history.slice(0, -step);
    let ok = true;
    for (const san of target) {
      try {
        replay.move(san);
      } catch {
        ok = false;
        break;
      }
    }
    if (!ok) {
      setStatusMsg('Cannot undo past a custom loaded position.');
      return;
    }
    engineReqGenRef.current += 1;
    const myGen = engineReqGenRef.current;
    const prevStreak = streakHistoryRef.current.pop();
    if (prevStreak) {
      updateMoveStreak({ ...prevStreak, isAnalyzing: false });
    }
    setFen(replay.fen());
    setHistory(target);
    setEvalHistory((prev) => prev.slice(0, Math.max(1, target.length + 1)));
    setLastMove(null);
    setHintArrow(null);
    setHintBestSan(null);
    setStatusMsg(`Undid last ${step === 1 ? 'move' : 'turn'}.`);
    refreshStreakBaseline(replay.fen(), myGen);
  };

  const handleHint = async () => {
    if (thinking || isOver) return;
    const myHintGen = ++hintReqGenRef.current;
    const res = await askEngine(fen, allowedDifficulties[allowedDifficulties.length - 1] || 'expert');
    if (myHintGen !== hintReqGenRef.current) return;
    if (res.from && res.to && res.bestMove) {
      setHintArrow({ from: res.from, to: res.to, color: '#38BDF8' });
      setHintBestSan(res.bestMove);
      const alts = res.alternatives.slice(1, 3).map((a) => a.san).join(', ');
      setStatusMsg(
        `Best move: ${res.bestMove} (${(res.evalCp / 100).toFixed(2)})${alts ? ` · Alternatives: ${alts}` : ''}`
      );
    }
  };

  const handleManualSave = () => {
    persistActiveGame(fen, history, evalHistory, mode, playerColor);
    setSavedNotice('Game saved — resume anytime!');
    setTimeout(() => setSavedNotice(null), 2600);
  };

  const whiteBarPct = Math.min(95, Math.max(5, 50 + (evalCp / 800) * 45));

  const liveLastMovedPieces = useMemo(
    () => computeLastMovedPiecesFromMoves(history),
    [history]
  );

  const activeReplayGame = user.games.find((g) => g.id === selectedGameId) || user.games[0] || null;
  const replayTimeline = useMemo(() => {
    if (!activeReplayGame) {
      return {
        fens: [new Chess().fen()],
        lastMoves: [null] as ({ from: string; to: string } | null)[],
        lastMovedPieces: [EMPTY_LAST_MOVED_PIECES] as LastMovedPieces[],
      };
    }
    const c = new Chess();
    const fens = [c.fen()];
    const lastMoves: ({ from: string; to: string } | null)[] = [null];
    const lastMovedPieces: LastMovedPieces[] = [EMPTY_LAST_MOVED_PIECES];
    let tracked: LastMovedPieces = EMPTY_LAST_MOVED_PIECES;
    for (const san of activeReplayGame.moves) {
      try {
        const m = c.move(san);
        if (!m) break;
        tracked = syncLastMovedWithPosition(
          c,
          applyMoveToLastMovedPieces(tracked, {
            color: m.color,
            from: m.from,
            to: m.to,
            flags: m.flags,
          })
        );
        fens.push(c.fen());
        lastMoves.push({ from: m.from, to: m.to });
        lastMovedPieces.push(tracked);
      } catch {
        break;
      }
    }
    return { fens, lastMoves, lastMovedPieces };
  }, [activeReplayGame]);

  const evalChartData = useMemo(() => {
    const src = mode === 'replay' && activeReplayGame ? activeReplayGame.evalHistory : evalHistory;
    return src.map((cp, idx) => ({ ply: idx, eval: Number((cp / 100).toFixed(2)) }));
  }, [mode, activeReplayGame, evalHistory]);

  const handleAnalyzeReplayPly = async () => {
    if (!activeReplayGame || !cfg.analysisEnabled || analysisLockedByPro) return;
    const targetFen = replayTimeline.fens[Math.min(replayStep, replayTimeline.fens.length - 1)];
    setAnalyzingReplay(true);
    const res = await askEngine(targetFen, allowedDifficulties[allowedDifficulties.length - 1] || 'expert');
    setAnalyzingReplay(false);
    if (res.bestMove) {
      setReplaySuggestion({ san: res.bestMove, evalCp: res.evalCp });
    }
  };

  const handleImportPgn = () => {
    const raw = pgnInput.trim();
    if (!raw) return;
    const loader = new Chess();
    try {
      loader.loadPgn(raw);
    } catch {
      setPgnStatus({ ok: false, text: 'Could not parse PGN. Check move notation and headers.' });
      return;
    }
    const moves = loader.history();
    if (moves.length === 0) {
      setPgnStatus({ ok: false, text: 'No moves found in the pasted PGN.' });
      return;
    }

    const headerMap = loader.getHeaders();
    const walk = new Chess();
    const evals: number[] = [evaluatePositionSimple(walk.fen())];
    for (const san of moves) {
      try {
        walk.move(san);
        evals.push(evaluatePositionSimple(walk.fen()));
      } catch {
        break;
      }
    }

    const resultHeader = headerMap.Result || '*';
    const result: 'win' | 'loss' | 'draw' =
      resultHeader === '1-0' ? 'win' : resultHeader === '0-1' ? 'loss' : 'draw';
    const report = computeGameReport(moves, evals, 'w');
    const title =
      headerMap.Opening ||
      (headerMap.White && headerMap.Black
        ? `${headerMap.White} vs ${headerMap.Black}`
        : `Imported Game (${moves.length} plies)`);
    const newGame: SavedGame = {
      id: `pgn_${Date.now()}`,
      createdAt: new Date().toISOString(),
      mode: 'free_play',
      openingId: null,
      openingName: title,
      result,
      resultReason: resultHeader !== '*' ? `PGN Result: ${resultHeader}` : 'Imported PGN',
      playerColor: 'w',
      difficulty: 'intermediate',
      moves,
      pgn: raw,
      evalHistory: evals,
      openingAccuracy: report.openingAccuracy,
      middlegameAccuracy: report.middlegameAccuracy,
      endgameAccuracy: report.endgameAccuracy,
      inaccuracies: report.inaccuracies,
      mistakes: report.mistakes,
      blunders: report.blunders,
      missedOpportunities: report.missedOpportunities,
      bestMovesCount: report.bestMovesCount,
      biggestMistake: report.biggestMistake,
      bestMove: moves[0] || '',
      recommendation: 'Step through the evaluation curve and review any blunders added to your queue.',
    };

    const blunders = extractGameBlunders(moves, evals, 'w', null, title);
    onUpdateUser((prev) => ({
      ...prev,
      games: [newGame, ...prev.games].slice(0, 40),
      reviewQueue: [...blunders, ...(prev.reviewQueue || [])].slice(0, 30),
    }));
    setSelectedGameId(newGame.id);
    setReplayStep(0);
    setReplaySuggestion(null);
    setPgnInput('');
    setPgnStatus({
      ok: true,
      text: `Imported "${title}" (${moves.length} plies${blunders.length > 0 ? `, ${blunders.length} blunders queued` : ''}).`,
    });
  };

  useChessShortcuts({
    enabled: shortcutsUnlocked,
    onPrev: () => {
      if (mode === 'replay') {
        setReplayStep((s) => Math.max(0, s - 1));
        setReplaySuggestion(null);
      } else {
        handleUndo();
      }
    },
    onNext: () => {
      if (mode === 'replay' && activeReplayGame) {
        setReplayStep((s) => Math.min(activeReplayGame.moves.length, s + 1));
        setReplaySuggestion(null);
      }
    },
    onFlip: () => setFlipped((f) => !f),
    onHint: () => {
      if (mode !== 'replay') void handleHint();
    },
    onToggleThreats: () => setShowThreats((v) => !v),
  });

  const modeTabs: { id: PlayMode; label: string; icon: typeof Cpu; enabled: boolean }[] = (
    [
      { id: 'ai_play', label: 'vs AI', icon: Cpu, enabled: cfg.gameModes.ai_play },
      { id: 'local_2p', label: 'Local 2P', icon: Users, enabled: cfg.gameModes.local_2p },
      { id: 'free_play', label: 'Free Play', icon: Compass, enabled: cfg.gameModes.free_play },
      { id: 'middlegame', label: 'Middlegame', icon: Wand2, enabled: cfg.gameModes.middlegame },
      { id: 'simulator', label: 'Opening Sim', icon: Play, enabled: true },
      { id: 'replay', label: 'Analysis', icon: History, enabled: cfg.gameModes.analysis },
    ] as { id: PlayMode; label: string; icon: typeof Cpu; enabled: boolean }[]
  ).filter((t) => t.enabled);

  const liveReport = useMemo(() => {
    if (!activeReplayGame) return null;
    const computed = computeGameReport(activeReplayGame.moves, activeReplayGame.evalHistory, activeReplayGame.playerColor);
    return {
      opening: activeReplayGame.openingAccuracy ?? computed.openingAccuracy,
      middlegame: activeReplayGame.middlegameAccuracy ?? computed.middlegameAccuracy,
      endgame: activeReplayGame.endgameAccuracy ?? computed.endgameAccuracy,
      inaccuracies: activeReplayGame.inaccuracies ?? computed.inaccuracies,
      mistakes: activeReplayGame.mistakes ?? computed.mistakes,
      blunders: activeReplayGame.blunders ?? computed.blunders,
      missedOpportunities: activeReplayGame.missedOpportunities ?? computed.missedOpportunities,
      bestMovesCount: activeReplayGame.bestMovesCount ?? computed.bestMovesCount,
    };
  }, [activeReplayGame]);

  return (
    <div className="space-y-2.5 sm:space-y-5">
      <div className="flex flex-col gap-1.5 sm:gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-[#F8FAFC]">
            Practice &amp; Analysis Arena
          </h1>
          <p className="hidden text-xs text-slate-600 sm:block dark:text-[#AAB7C9]">
            Continue directly from any opening, play vs engine or local 2-player, save unfinished games, and run full post-game reports.
          </p>
        </div>

        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none] sm:flex-wrap sm:gap-1.5 dark:border-slate-700/60 dark:bg-[#182235]">
          {modeTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setReplaySuggestion(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-semibold transition sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs ${
                mode === id
                  ? 'bg-[#E5B85C] text-[#101827]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              {label}
            </button>
          ))}
          {cfg.gameModes.online_multiplayer && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-[#E5B85C] sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-xs dark:border-slate-700 dark:text-[#E5B85C]"
            >
              Online Rooms
            </button>
          )}
        </div>
      </div>

      {/* Resume Unfinished Game Banner */}
      {user.activeGame && history.length === 0 && mode !== 'replay' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5B85C]/40 bg-[#E5B85C]/10 px-3 py-2 text-[11px] sm:gap-3 sm:px-4 sm:py-3 sm:text-xs">
          <div className="min-w-0">
            <p className="truncate font-bold text-slate-900 dark:text-[#F8FAFC]">
              Resume · {user.activeGame.openingName}
            </p>
            <p className="hidden text-slate-600 sm:block dark:text-[#CBD5E1]">
              {user.activeGame.history.length} moves saved ({user.activeGame.mode.replace('_', ' ')}). Resume from the exact position.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleResumeSaved}
              className="rounded-lg bg-[#E5B85C] px-3.5 py-1.5 font-bold text-[#101827]"
            >
              Resume Game
            </button>
            <button
              type="button"
              onClick={() => onUpdateUser((prev) => ({ ...prev, activeGame: null }))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 dark:border-slate-600 dark:text-[#CBD5E1]"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {mode === 'replay' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
            {activeReplayGame ? (
              <>
                <ChessBoard
                  fen={replayTimeline.fens[Math.min(replayStep, replayTimeline.fens.length - 1)]}
                  orientation={activeReplayGame.playerColor}
                  interactive={false}
                  preferences={user.preferences}
                  lastMove={replayTimeline.lastMoves[Math.min(replayStep, replayTimeline.lastMoves.length - 1)]}
                  lastMovedPieces={
                    replayTimeline.lastMovedPieces[
                      Math.min(replayStep, replayTimeline.lastMovedPieces.length - 1)
                    ]
                  }
                  showThreats={showThreats}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 dark:border-slate-700/60 dark:bg-[#202D42]">
                  <button
                    type="button"
                    onClick={() => {
                      setReplayStep((s) => Math.max(0, s - 1));
                      setReplaySuggestion(null);
                    }}
                    className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-[#182235]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-[#F8FAFC]">
                    Move {replayStep} / {activeReplayGame.moves.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={analyzingReplay || !cfg.analysisEnabled || analysisLockedByPro}
                      onClick={() => void handleAnalyzeReplayPly()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5B85C]/60 px-2.5 py-1 text-[11px] font-semibold text-[#B7821B] disabled:opacity-45 dark:text-[#E5B85C]"
                    >
                      <Sparkles className="h-3 w-3" />
                      {analysisLockedByPro ? 'Pro Only' : analyzingReplay ? 'Checking...' : 'Check Best Move'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReplayStep((s) => Math.min(activeReplayGame.moves.length, s + 1));
                        setReplaySuggestion(null);
                      }}
                      className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-[#182235]"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {replaySuggestion && (
                  <p className="rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-2 text-xs text-slate-800 dark:text-[#F8FAFC]">
                    Engine top move here: <strong className="font-mono">{replaySuggestion.san}</strong> (eval{' '}
                    {(replaySuggestion.evalCp / 100).toFixed(2)})
                  </p>
                )}
              </>
            ) : (
              <div className="flex aspect-square flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-700/60 dark:bg-[#202D42]">
                <History className="h-10 w-10 text-slate-400" />
                <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-[#F8FAFC]">No saved games yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
                  Finish a game in Practice Arena to unlock phase-by-phase evaluation replay.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4 lg:col-span-6">
            {activeReplayGame && liveReport && (
              <>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        Post-Game Report · {activeReplayGame.openingName}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                        {activeReplayGame.variationName ? `${activeReplayGame.variationName} · ` : ''}
                        {activeReplayGame.resultReason || activeReplayGame.result} · {activeReplayGame.difficulty}
                      </p>
                    </div>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold capitalize text-slate-900 dark:bg-[#182235] dark:text-[#E5B85C]">
                      {activeReplayGame.result}
                    </span>
                  </div>

                  {/* Phase Accuracy Breakdown */}
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#182235]">
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Opening</p>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#22C55E]">{liveReport.opening}%</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#182235]">
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Middlegame</p>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#E5B85C]">{liveReport.middlegame}%</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#182235]">
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Endgame</p>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-sky-400">{liveReport.endgame}%</p>
                    </div>
                  </div>

                  {/* Move Quality Counts */}
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[11px] sm:grid-cols-5">
                    <div className="rounded-lg bg-emerald-500/10 px-1.5 py-2">
                      <p className="font-mono font-bold text-[#22C55E]">{liveReport.bestMovesCount}</p>
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Best</p>
                    </div>
                    <div className="rounded-lg bg-sky-500/10 px-1.5 py-2">
                      <p className="font-mono font-bold text-sky-400">{liveReport.inaccuracies}</p>
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Inacc.</p>
                    </div>
                    <div className="rounded-lg bg-amber-500/10 px-1.5 py-2">
                      <p className="font-mono font-bold text-[#E5B85C]">{liveReport.mistakes}</p>
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Mistake</p>
                    </div>
                    <div className="rounded-lg bg-rose-500/10 px-1.5 py-2">
                      <p className="font-mono font-bold text-[#EF4444]">{liveReport.blunders}</p>
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Blunder</p>
                    </div>
                    <div className="rounded-lg bg-purple-500/10 px-1.5 py-2">
                      <p className="font-mono font-bold text-purple-400">{liveReport.missedOpportunities}</p>
                      <p className="text-slate-500 dark:text-[#AAB7C9]">Missed</p>
                    </div>
                  </div>

                  {typeof activeReplayGame.bestStreak === 'number' && activeReplayGame.bestStreak > 0 && (
                    <div className="mt-2.5 flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px]">
                      <span className="font-semibold text-amber-800 dark:text-amber-200">
                        Best Move Streak: <strong className="font-mono font-black tabular-nums">{activeReplayGame.bestStreak}</strong>
                      </span>
                      {typeof activeReplayGame.streakBonusXp === 'number' && activeReplayGame.streakBonusXp > 0 && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                          +{activeReplayGame.streakBonusXp} XP bonus
                        </span>
                      )}
                    </div>
                  )}

                  <p className="mt-3 text-xs text-slate-600 dark:text-[#AAB7C9]">
                    <strong className="text-slate-900 dark:text-[#F8FAFC]">Largest swing:</strong> {activeReplayGame.biggestMistake}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">
                    <strong className="text-slate-900 dark:text-[#F8FAFC]">Next step:</strong> {activeReplayGame.recommendation}
                  </p>
                  {onOpenDeepAnalyzer && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDeepAnalyzer({
                          moves: activeReplayGame.moves,
                          playerColor: activeReplayGame.playerColor,
                          title: `${activeReplayGame.openingName} (${activeReplayGame.result})`,
                        })
                      }
                      className="mt-3 w-full rounded-xl bg-[#E5B85C] py-2 text-xs font-bold text-[#101827] hover:brightness-105"
                    >
                      Run Deep Server Analysis &amp; AI Debrief
                    </button>
                  )}
                </div>

                <div className="h-44 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
                  <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-[#F8FAFC]">Evaluation Curve (pawns)</p>
                  <ResponsiveContainer width="100%" height="85%">
                    <AreaChart data={evalChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis dataKey="ply" tick={{ fontSize: 10 }} stroke="#94A3B8" />
                      <YAxis tick={{ fontSize: 10 }} stroke="#94A3B8" />
                      <Tooltip />
                      <Area type="monotone" dataKey="eval" stroke="#E5B85C" fill="#E5B85C" fillOpacity={0.25} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
              <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">Saved Games</h3>
              <div className="max-h-52 space-y-1.5 overflow-y-auto">
                {user.games.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">No completed games recorded yet.</p>
                ) : (
                  user.games.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSelectedGameId(g.id);
                        setReplayStep(0);
                        setReplaySuggestion(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                        activeReplayGame?.id === g.id
                          ? 'border-[#E5B85C] bg-[#E5B85C]/10'
                          : 'border-slate-200 dark:border-slate-700/60'
                      }`}
                    >
                      <span className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{g.openingName}</span>
                      <span className="shrink-0 font-mono capitalize text-slate-500 dark:text-[#AAB7C9]">
                        {g.result} · {g.moves.length} plies
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Gated: PGN Game Importer */}
            <FeatureLockGate featureId="pgn_importer">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
                <div className="mb-2 flex items-center gap-2">
                  <Upload className="h-4 w-4 text-[#E5B85C]" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Import PGN Game
                  </h3>
                </div>
                <textarea
                  rows={3}
                  value={pgnInput}
                  onChange={(e) => setPgnInput(e.target.value)}
                  placeholder="Paste any PGN (e.g. 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ...)"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
                {pgnStatus && (
                  <p
                    className={`mt-1.5 text-xs font-medium ${
                      pgnStatus.ok ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {pgnStatus.text}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleImportPgn}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975]"
                >
                  <Upload className="h-3.5 w-3.5" /> Analyze &amp; Save PGN
                </button>
              </div>
            </FeatureLockGate>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="mx-auto flex w-full min-w-0 trainer-stage-width gap-2 lg:col-span-6 lg:mx-0">
            <EvalBar evalCp={evalCp} orientation={flipped ? 'b' : 'w'} variant="vertical" className="hidden sm:flex" />

            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:gap-2.5">
              <EvalBar evalCp={evalCp} orientation={flipped ? 'b' : 'w'} variant="horizontal" className="order-1 sm:hidden" />
              <div className="order-3 sm:order-1">
                <MoveStreakBadge
                  streak={moveStreak}
                  rewardsActive={mode !== 'local_2p' && mode !== 'free_play'}
                  modeLabel={mode === 'free_play' ? 'Free Play' : mode === 'local_2p' ? '2-Player' : undefined}
                />
              </div>
              <div className="order-2">
                <ChessBoard
                  fen={fen}
                  orientation={flipped ? 'b' : 'w'}
                  interactive={!thinking && !isOver && (mode === 'local_2p' || mode === 'free_play' || chess.turn() === playerColor)}
                  onMove={handlePlayerMove}
                  preferences={user.preferences}
                  lastMove={lastMove}
                  lastMovedPieces={liveLastMovedPieces}
                  showThreats={showThreats}
                  recommendedArrows={hintArrow ? [hintArrow] : []}
                />
              </div>

              {/* Gated: Playable Chess Clocks */}
              {mode !== 'free_play' && (
                <div className="order-4">
                <FeatureLockGate featureId="chess_clocks" compact>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700/60 dark:bg-[#202D42]">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#E5B85C]" />
                      <select
                        value={timeControl}
                        onChange={(e) => applyTimeControl(e.target.value as typeof timeControl)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                      >
                        <option value="none">Untimed</option>
                        <option value="3+2">3+2 Blitz</option>
                        <option value="5+0">5+0 Blitz</option>
                        <option value="10+0">10+0 Rapid</option>
                        <option value="15+10">15+10 Classical</option>
                      </select>
                    </div>
                    {timeControl !== 'none' && (
                      <div className="flex items-center gap-2 font-mono text-xs font-bold tabular-nums">
                        <span
                          className={`rounded-md px-2 py-0.5 ${
                            chess.turn() === 'w' && !isOver && history.length > 0
                              ? 'bg-[#E5B85C] text-[#101827]'
                              : 'bg-slate-100 text-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]'
                          }`}
                        >
                          W {formatClock(whiteClock)}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 ${
                            chess.turn() === 'b' && !isOver && history.length > 0
                              ? 'bg-[#E5B85C] text-[#101827]'
                              : 'bg-slate-100 text-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]'
                          }`}
                        >
                          B {formatClock(blackClock)}
                        </span>
                      </div>
                    )}
                  </div>
                </FeatureLockGate>
                </div>
              )}

              <div className="order-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-[#202D42]">
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-[#E5B85C]">
                  Eval: {evalCp >= 0 ? '+' : ''}{(evalCp / 100).toFixed(2)}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowThreats((v) => !v)}
                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      showThreats
                        ? 'border-[#EF4444]/60 bg-[#EF4444]/10 text-[#EF4444]'
                        : 'border-slate-200 text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]'
                    }`}
                  >
                    Threats
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHint()}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                  >
                    <Lightbulb className="h-3.5 w-3.5 text-[#E5B85C]" /> Hint
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] sm:min-h-[34px] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                  </button>
                  <button
                    type="button"
                    disabled={history.length === 0 || isOver}
                    onClick={handleManualSave}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] disabled:opacity-40 sm:min-h-[34px] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                  >
                    <Save className="h-3.5 w-3.5" /> Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] sm:min-h-[34px] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                  >
                    <FlipVertical className="h-3.5 w-3.5" /> Flip
                  </button>
                  {!isOver && history.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={handleAgreeOrClaimDraw}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#E5B85C] sm:min-h-[34px] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                      >
                        <Handshake className="h-3.5 w-3.5" />
                        {claimableDrawCondition ? 'Claim Draw' : 'Draw'}
                      </button>
                      {confirmResign ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleResign}
                            className="inline-flex min-h-[38px] items-center rounded-lg bg-[#EF4444] px-2.5 py-1 text-xs font-semibold text-white sm:min-h-[34px]"
                          >
                            Confirm Resign
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResign(false)}
                            className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-600 sm:min-h-[34px] dark:border-slate-600 dark:text-[#AAB7C9]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmResign(true)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-red-300/70 px-2.5 py-1 text-xs font-medium text-[#EF4444] hover:bg-red-500/10 sm:min-h-[34px]"
                        >
                          <Flag className="h-3.5 w-3.5" /> Resign
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => resetGame(playerColor, difficulty, true)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#E5B85C] px-2.5 py-1 text-xs font-semibold text-[#101827] sm:min-h-[34px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> New
                  </button>
                </div>
              </div>
              {savedNotice && (
                <p className="text-center text-xs font-semibold text-[#22C55E]">{savedNotice}</p>
              )}
            </div>
          </div>

          <div className="w-full min-w-0 space-y-4 lg:col-span-6">
            {activeOpeningCtx && (
              <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-2.5 text-xs">
                <span className="font-bold text-[#22C55E]">Continued from Opening:</span>{' '}
                <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {activeOpeningCtx.openingName}
                  {activeOpeningCtx.variationName ? ` — ${activeOpeningCtx.variationName}` : ''}
                </span>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                    Engine Strength
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  >
                    {allowedDifficulties.map((d) => (
                      <option key={d} value={d} className="capitalize">
                        {d.charAt(0).toUpperCase() + d.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                    Play As
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {(['w', 'b'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => {
                          setPlayerColor(side);
                          resetGame(side, difficulty, false);
                        }}
                        className={`rounded-lg py-2 text-xs font-semibold transition ${
                          playerColor === side
                            ? 'bg-[#E5B85C] text-[#101827]'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#AAB7C9]'
                        }`}
                      >
                        {side === 'w' ? 'White' : 'Black'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {(mode === 'ai_play' || mode === 'simulator' || mode === 'middlegame') && (
                <div className="mt-3">
                  <FeatureLockGate featureId="ai_personalities" compact>
                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700/60 dark:bg-[#182235]">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold uppercase text-slate-500 dark:text-[#AAB7C9]">
                          AI Personality Lab
                        </label>
                        <select
                          value={aiPersonality}
                          onChange={(e) => setAiPersonality(e.target.value as AiPersonalityId)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                        >
                          {AI_PERSONALITIES.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-[#AAB7C9]">
                        {AI_PERSONALITIES.find((p) => p.id === aiPersonality)?.tip}
                      </p>
                    </div>
                  </FeatureLockGate>
                </div>
              )}

              {mode === 'simulator' && (
                <div className="mt-3">
                  <label className="text-[11px] font-semibold text-slate-500 uppercase dark:text-[#AAB7C9]">
                    Target Opening Repertoire
                  </label>
                  <select
                    value={selectedOpeningId}
                    onChange={(e) => setSelectedOpeningId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  >
                    {openings.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.eco} · {o.side})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {mode === 'middlegame' && (
                <p className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-slate-800 dark:text-[#E2E8F0]">
                  <strong>Middlegame Guide:</strong> Look for unguarded pieces, open files for rooks, pawn breaks in the center, and king safety before pushing flank pawns. Use Hint anytime for engine alternatives.
                </p>
              )}

              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]">
                {statusMsg}
              </p>

              {isOver && cfg.gameModes.analysis && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setMode('replay')}
                    className="flex-1 rounded-lg bg-[#22C55E] py-2 text-xs font-bold text-[#101827]"
                  >
                    Open Post-Game Report
                  </button>
                  {onOpenDeepAnalyzer && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDeepAnalyzer({
                          moves: history,
                          playerColor,
                          title: activeOpeningCtx?.openingName || 'Practice Arena Game',
                        })
                      }
                      className="flex-1 rounded-lg bg-[#E5B85C] py-2 text-xs font-bold text-[#101827]"
                    >
                      Deep Server Analyzer
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Move History</span>
                <span className="font-mono text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                  {history.length} plies · FEN {chess.turn() === 'w' ? 'White' : 'Black'}
                </span>
              </div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto font-mono text-xs">
                {history.length === 0 ? (
                  <span className="text-slate-400">No moves played yet.</span>
                ) : (
                  history.map((m, i) => (
                    <span
                      key={`${m}-${i}`}
                      className="rounded bg-slate-100 px-1.5 py-0.5 tabular-nums text-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]"
                    >
                      {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}
                      {m}
                    </span>
                  ))
                )}
              </div>
            </div>

            <CoachPanel
              fen={isOver ? STARTING_FEN : fen}
              moves={isOver ? [] : history}
              legalMoves={isOver ? STARTING_LEGAL_MOVES : chess.moves()}
              openingName={
                isOver
                  ? 'New Coaching Session'
                  : activeOpeningCtx?.openingName || (mode === 'simulator' ? activeOpening?.name : 'Practice Arena')
              }
              evalCp={isOver ? undefined : evalCp}
              bestMove={isOver ? null : hintBestSan}
              gameSessionId={gameSessionId}
              isLiveGame
              isGameEnded={isOver}
              endedNotice={isOver ? coachResetNotice : null}
            />
          </div>
        </div>
      )}
    </div>
  );
};
