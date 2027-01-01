import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Coins,
  Crown,
  Flag,
  HelpCircle,
  Lightbulb,
  Microscope,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Swords,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { ChessBoard } from './ChessBoard.tsx';
import { EvalBar } from './EvalBar.tsx';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import { MoveStreakBadge } from './MoveStreakBadge.tsx';
import { SovereignAnalysisPanel } from './SovereignAnalysisPanel.tsx';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import {
  buildEndgamePostGameSummary,
  buildStrategicHint,
  classifyEndgameMove,
  clearLocalActiveEndgame,
  loadLocalActiveEndgame,
  saveLocalActiveEndgame,
  type EndgameMoveReview,
  type EndgamePostGameSummary,
} from '../../chess/endgameHelpers.ts';
import type { EngineQueryResult } from '../../chess/sovereignAnalysis.ts';
import { computeLastMovedPiecesFromMoves } from '../../chess/lastMovedPieces.ts';
import {
  applyEvaluatedMoveToStreak,
  INITIAL_MOVE_STREAK,
  mapEndgameCategoryToQuality,
  restoreMoveStreak,
  toPersistedMoveStreak,
  type MoveStreakState,
  type PersistedMoveStreak,
} from '../../chess/moveStreaks.ts';
import { evaluatePositionSimple } from '../../chess/trainingHelpers.ts';
import {
  saveAccountAdventureLevel,
  saveGuestAdventureLevel,
} from '../../chess/guestState.ts';
import { saveCloudAdventureLevels } from '../../lib/firestoreSync.ts';
import type {
  AcademyUser,
  BoardArrow,
  BoardPreferences,
  ColorSide,
  EndgameAiDifficulty,
  EndgameBriefing,
  EndgameDifficultyRank,
  EndgamePostGameNotes,
  EndgameStarRules,
  SovereignAnalysisAccessInfo,
} from '../../chess/types.ts';

export interface EndgameLevelItem {
  id: string;
  worldId: string;
  levelNumber: number;
  title: string;
  concept: string;
  lore: string;
  learningObjective: string;
  fenStart: string;
  playerColor: ColorSide;
  hints: string[];
  explanation: string;
  xpReward: number;
  pointsReward: number;
  sortOrder: number;
  playMode?: 'puzzle' | 'ai_game';
  difficultyRank?: EndgameDifficultyRank | '';
  aiDifficulty?: EndgameAiDifficulty | '';
  objectiveType?: 'win' | 'defend';
  briefing?: EndgameBriefing | null;
  postgame?: EndgamePostGameNotes | null;
  userStars: number;
  userScore: number;
  userCompleted: boolean;
}

interface EndgameWorldArenaProps {
  level: EndgameLevelItem;
  nextLevel: EndgameLevelItem | null;
  starRules?: EndgameStarRules | null;
  user: AcademyUser | null;
  isGuest: boolean;
  onClose: () => void;
  onCompleted: (result: {
    levelId: string;
    starsEarned: number;
    xpAwarded: number;
    pointsAwarded: number;
    userXp?: number;
    pointsBalance?: number;
    totalStars?: number;
    newlyUnlockedAchievements?: Array<{ id: string; title: string; xpBonus: number }>;
    unlockedTitleName?: string | null;
  }) => void;
  onSelectNextLevel: (lvl: EndgameLevelItem) => void;
  onToast?: (msg: string) => void;
}

interface WorkerResponse {
  id: string;
  bestMove: string | null;
  from?: string;
  to?: string;
  promotion?: string;
  evalCp: number;
  mateIn?: number;
  alternatives?: Array<{
    san: string;
    from?: string;
    to?: string;
    promotion?: string;
    evalCp: number;
    replySan?: string;
    replyFrom?: string;
    replyTo?: string;
  }>;
}

const DEFAULT_ANALYSIS_ACCESS: SovereignAnalysisAccessInfo = {
  config: {
    enabled: true,
    analysisDepth: 2,
    engineStrength: 'master',
    recommendedMovesCount: 3,
    freeDailyLimit: 5,
    unlimitedForPro: true,
    premiumDailyLimit: 50,
    freeFeatures: {
      moveByMove: true,
      positionInsights: true,
      recommendedMoves: true,
      keyMoments: true,
      teachMe: true,
    },
    premiumFeatures: {
      moveByMove: true,
      positionInsights: true,
      recommendedMoves: true,
      keyMoments: true,
      teachMe: true,
    },
  },
  tier: 'free',
  allowed: true,
  usedToday: 0,
  dailyLimit: 5,
  remainingToday: 5,
  features: {
    moveByMove: true,
    positionInsights: true,
    recommendedMoves: true,
    keyMoments: true,
    teachMe: true,
  },
};

const DEFAULT_PREFERENCES: BoardPreferences = {
  boardTheme: 'cartoon_candy',
  pieceStyle: 'cartoon',
  showCoordinates: true,
  showLegalMoves: true,
  showAttackedSquares: false,
  showDefendedPieces: false,
  showThreatenedPieces: true,
  showCenterControl: false,
  showRecommendedArrows: true,
  soundEnabled: true,
  animationSpeedMs: 220,
  themeMode: 'dark',
  appearanceMode: 'cartoon',
  cartoonPresetId: 'candy_pop',
  enableAnimations: true,
};

const RANK_BADGE_COLORS: Record<string, string> = {
  Beginner: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
  Intermediate: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
  Expert: 'border-violet-400/50 bg-violet-500/15 text-violet-300',
  Master: 'border-amber-400/50 bg-amber-500/15 text-amber-300',
  Grandmaster: 'border-rose-400/50 bg-rose-500/15 text-rose-300',
};

export const EndgameWorldArena: React.FC<EndgameWorldArenaProps> = ({
  level,
  nextLevel,
  starRules,
  user,
  isGuest,
  onClose,
  onCompleted,
  onSelectNextLevel,
  onToast,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const prefs = user?.preferences || DEFAULT_PREFERENCES;

  const [phase, setPhase] = useState<'briefing' | 'playing' | 'postgame'>('briefing');
  const [loadingResume, setLoadingResume] = useState(true);
  const [savedResume, setSavedResume] = useState<{
    fen: string;
    moves: string[];
    evalHistory: number[];
    hintsUsed: number;
    moveStreak?: PersistedMoveStreak;
  } | null>(null);

  // Live board state
  const [fen, setFen] = useState(level.fenStart);
  const [moves, setMoves] = useState<string[]>([]);
  const [evalHistory, setEvalHistory] = useState<number[]>(() => [
    evaluatePositionSimple(level.fenStart),
  ]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [moveReviews, setMoveReviews] = useState<EndgameMoveReview[]>([]);
  const [moveStreak, setMoveStreak] = useState<MoveStreakState>(INITIAL_MOVE_STREAK);
  const moveStreakRef = useRef<MoveStreakState>(INITIAL_MOVE_STREAK);
  const [statusBanner, setStatusBanner] = useState<string>(level.learningObjective);

  const updateMoveStreak = useCallback((next: MoveStreakState) => {
    moveStreakRef.current = next;
    setMoveStreak(next);
  }, []);

  const endgameLastMovedPieces = useMemo(
    () => computeLastMovedPiecesFromMoves(moves, level.fenStart),
    [moves, level.fenStart]
  );

  // Pre-move engine baseline for the current player turn
  const turnBaselineRef = useRef<{
    fen: string;
    evalCp: number;
    bestMove: string | null;
    bestFrom?: string;
    bestTo?: string;
  }>({
    fen: level.fenStart,
    evalCp: evaluatePositionSimple(level.fenStart),
    bestMove: null,
  });

  // Post-game summary + server reward payload
  const [postGame, setPostGame] = useState<EndgamePostGameSummary | null>(null);
  const [rewardPayload, setRewardPayload] = useState<{
    xpAwarded: number;
    pointsAwarded: number;
    starsEarned: number;
    newlyUnlockedAchievements: Array<{ id: string; title: string; xpBonus: number }>;
    unlockedTitleName: string | null;
  } | null>(null);
  const [submittingResult, setSubmittingResult] = useState(false);

  // Sovereign Gauntlet AI Analysis state
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisAccess, setAnalysisAccess] = useState<SovereignAnalysisAccessInfo>(DEFAULT_ANALYSIS_ACCESS);
  const pausedForAnalysisRef = useRef(false);
  const aiMoveTimerRef = useRef<number | null>(null);

  // Worker reference
  const workerRef = useRef<Worker | null>(null);
  const pendingWorkerRef = useRef<Map<string, (data: WorkerResponse) => void>>(new Map());
  const cancelledRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    const worker = new Worker(new URL('../../workers/engineWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (evt: MessageEvent<WorkerResponse>) => {
      const cb = pendingWorkerRef.current.get(evt.data.id);
      if (cb) {
        pendingWorkerRef.current.delete(evt.data.id);
        cb(evt.data);
      }
    };
    workerRef.current = worker;

    return () => {
      cancelledRef.current = true;
      if (aiMoveTimerRef.current !== null) {
        window.clearTimeout(aiMoveTimerRef.current);
        aiMoveTimerRef.current = null;
      }
      pendingWorkerRef.current.clear();
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const queryEngine = useCallback(
    (
      targetFen: string,
      difficulty: EndgameAiDifficulty | 'expert' | 'master' = 'intermediate',
      depthOverride?: number,
      extra?: {
        maxAlternatives?: number;
        includeReplies?: boolean;
        timeBudgetMs?: number;
      }
    ): Promise<WorkerResponse> => {
      return new Promise((resolve) => {
        const w = workerRef.current;
        if (!w) {
          resolve({ id: 'fallback', bestMove: null, evalCp: evaluatePositionSimple(targetFen) });
          return;
        }
        const id = `eg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const timer = window.setTimeout(() => {
          if (pendingWorkerRef.current.has(id)) {
            pendingWorkerRef.current.delete(id);
            resolve({ id, bestMove: null, evalCp: evaluatePositionSimple(targetFen) });
          }
        }, 4500);
        pendingWorkerRef.current.set(id, (resp) => {
          window.clearTimeout(timer);
          resolve(resp);
        });
        w.postMessage({
          id,
          fen: targetFen,
          difficulty,
          depthOverride,
          maxAlternatives: extra?.maxAlternatives,
          includeReplies: extra?.includeReplies,
          timeBudgetMs: extra?.timeBudgetMs,
        });
      });
    },
    []
  );

  const queryEngineForAnalysis = useCallback(
    async (params: {
      fen: string;
      difficulty: EndgameAiDifficulty;
      depthOverride?: number;
      maxAlternatives?: number;
      includeReplies?: boolean;
      timeBudgetMs?: number;
    }): Promise<EngineQueryResult> => {
      return queryEngine(params.fen, params.difficulty, params.depthOverride, {
        maxAlternatives: params.maxAlternatives,
        includeReplies: params.includeReplies,
        timeBudgetMs: params.timeBudgetMs,
      });
    },
    [queryEngine]
  );

  // Load Sovereign Gauntlet Analysis access config
  useEffect(() => {
    if (level.worldId !== 'world_sovereign_gauntlet' && !level.fenStart.startsWith('rnbqkbnr/pppppppp/')) {
      return;
    }
    let active = true;
    api
      .getSovereignAnalysisConfig()
      .then((res) => {
        if (!active) return;
        // Double-ensure admins are always unrestricted
        if (user?.role === 'admin') {
          setAnalysisAccess({
            ...res,
            tier: 'admin',
            allowed: true,
            dailyLimit: null,
            remainingToday: null,
            features: {
              moveByMove: true,
              positionInsights: true,
              recommendedMoves: true,
              keyMoments: true,
              teachMe: true,
            },
          });
        } else {
          setAnalysisAccess(res);
        }
      })
      .catch(() => {
        // Keep safe default fallback
      });
    return () => {
      active = false;
    };
  }, [level.id, level.worldId, level.fenStart, user?.role]);

  // Load any saved mid-game progress when level opens
  useEffect(() => {
    let active = true;
    pausedForAnalysisRef.current = false;
    setAnalysisOpen(false);
    const loadSaved = async () => {
      setLoadingResume(true);
      setPhase('briefing');
      setPostGame(null);
      setRewardPayload(null);
      setHintText(null);
      setHintArrow(null);
      setMoveReviews([]);

      const localSaved = loadLocalActiveEndgame(level.id, user?.id);
      if (!isGuest) {
        try {
          const detail = await api.getAdventureLevel(level.id);
          if (!active) return;
          if (detail.activeGame && detail.activeGame.moves.length > 0) {
            setSavedResume(detail.activeGame);
            setLoadingResume(false);
            return;
          }
        } catch {
          // fallback to local
        }
      }
      if (!active) return;
      if (localSaved && localSaved.moves.length > 0) {
        setSavedResume(localSaved);
      } else {
        setSavedResume(null);
      }
      setLoadingResume(false);
    };
    void loadSaved();
    return () => {
      active = false;
    };
  }, [level.id, isGuest, user?.id]);

  const refreshPlayerBaseline = useCallback(
    async (targetFen: string) => {
      const res = await queryEngine(targetFen, 'master', 3);
      if (cancelledRef.current) return;
      const top = res.alternatives && res.alternatives[0];
      turnBaselineRef.current = {
        fen: targetFen,
        evalCp: res.evalCp,
        bestMove: top?.san || res.bestMove,
        bestFrom: top?.from || res.from,
        bestTo: top?.to || res.to,
      };
    },
    [queryEngine]
  );

  const persistActiveState = useCallback(
    (
      nextFen: string,
      nextMoves: string[],
      nextEvals: number[],
      nextHints: number,
      streakOverride?: MoveStreakState
    ) => {
      saveLocalActiveEndgame(
        level.id,
        {
          fen: nextFen,
          moves: nextMoves,
          evalHistory: nextEvals,
          hintsUsed: nextHints,
          moveStreak: toPersistedMoveStreak(streakOverride || moveStreakRef.current),
          updatedAt: new Date().toISOString(),
        },
        user?.id
      );
      if (!isGuest) {
        void api
          .saveAdventureLevelState(level.id, {
            fen: nextFen,
            moves: nextMoves,
            evalHistory: nextEvals,
            hintsUsed: nextHints,
          })
          .catch(() => undefined);
      }
    },
    [level.id, isGuest, user?.id]
  );

  const finishGame = useCallback(
    async (
      outcome: 'win' | 'draw' | 'loss',
      reason: string,
      finalReviews: EndgameMoveReview[],
      totalMovesCount: number,
      usedHints: number
    ) => {
      setAiThinking(false);
      clearLocalActiveEndgame(level.id, user?.id);

      const summary = buildEndgamePostGameSummary({
        outcome,
        reason,
        reviews: finalReviews,
        hintsUsed: usedHints,
        objectiveType: level.objectiveType || 'win',
        difficultyRank: level.difficultyRank,
        postgameNotes: level.postgame,
        starRules,
      });

      setPostGame(summary);
      setPhase('postgame');

      if (!summary.didComplete) {
        if (!isGuest) {
          void api
            .logAdventureLevelAttempt(level.id, {
              aiDifficulty: level.aiDifficulty || 'beginner',
              outcome,
              accuracy: summary.accuracy,
              hintsUsed: usedHints,
              movesTaken: totalMovesCount,
            })
            .catch(() => undefined);
        }
        return;
      }

      // Level Completed -> persist locally & submit to server
      const score = Math.max(
        100,
        Math.round(summary.accuracy * 10) + summary.starsEarned * 100 - usedHints * 50
      );

      if (isGuest) {
        saveGuestAdventureLevel({
          levelId: level.id,
          worldId: level.worldId,
          stars: summary.starsEarned,
          score,
          hintsUsed: usedHints,
          movesTaken: Math.max(1, totalMovesCount),
          completedAt: new Date().toISOString(),
        });
        setRewardPayload({
          xpAwarded: level.xpReward,
          pointsAwarded: level.pointsReward,
          starsEarned: summary.starsEarned,
          newlyUnlockedAchievements: [],
          unlockedTitleName: null,
        });
        onCompleted({
          levelId: level.id,
          starsEarned: summary.starsEarned,
          xpAwarded: level.xpReward,
          pointsAwarded: level.pointsReward,
        });
        return;
      }

      saveAccountAdventureLevel(user, {
        levelId: level.id,
        worldId: level.worldId,
        stars: summary.starsEarned,
        score,
        hintsUsed: usedHints,
        movesTaken: Math.max(1, totalMovesCount),
        completedAt: new Date().toISOString(),
      });

      if (user) {
        void saveCloudAdventureLevels(user, [
          {
            levelId: level.id,
            worldId: level.worldId,
            stars: summary.starsEarned,
            score,
            hintsUsed: usedHints,
            movesTaken: Math.max(1, totalMovesCount),
          },
        ]);
      }

      try {
        setSubmittingResult(true);
        const res = await api.completeAdventureLevel(level.id, {
          stars: summary.starsEarned,
          hintsUsed: usedHints,
          movesTaken: Math.max(1, totalMovesCount),
          accuracy: summary.accuracy,
          outcome: outcome === 'draw' ? 'draw' : 'win',
        });

        setRewardPayload({
          xpAwarded: res.xpAwarded,
          pointsAwarded: res.pointsAwarded,
          starsEarned: res.starsEarned,
          newlyUnlockedAchievements: res.newlyUnlockedAchievements || [],
          unlockedTitleName: res.unlockedTitleName || null,
        });
        setPostGame((prev) => (prev ? { ...prev, starsEarned: res.starsEarned } : prev));
        onCompleted({
          levelId: level.id,
          starsEarned: res.starsEarned,
          xpAwarded: res.xpAwarded,
          pointsAwarded: res.pointsAwarded,
          userXp: res.userXp,
          pointsBalance: res.pointsBalance,
          totalStars: res.totalStars,
          newlyUnlockedAchievements: res.newlyUnlockedAchievements,
          unlockedTitleName: res.unlockedTitleName,
        });
      } catch (err) {
        console.error('Endgame World completion sync error:', err);
        onToast?.('Progress saved locally, server sync will retry shortly.');
      } finally {
        setSubmittingResult(false);
      }
    },
    [level, user, isGuest, starRules, onCompleted, onToast]
  );

  const triggerAiTurn = useCallback(
    async (
      afterPlayerFen: string,
      nextMoves: string[],
      nextEvals: number[],
      nextReviews: EndgameMoveReview[],
      currentHints: number
    ) => {
      setAiThinking(true);
      setStatusBanner(`Opponent (${level.difficultyRank || 'AI'}) is thinking...`);

      const aiDiff = (level.aiDifficulty || 'intermediate') as EndgameAiDifficulty;
      const aiRes = await queryEngine(afterPlayerFen, aiDiff);
      if (cancelledRef.current) return;

      // Also grade player's previous move using the true eval returned before AI makes its move
      const prevBaseline = turnBaselineRef.current;
      const lastSan = nextMoves[nextMoves.length - 1];
      let updatedReviews = nextReviews;
      let latestStreak = moveStreakRef.current;
      if (lastSan && prevBaseline.fen !== afterPlayerFen) {
        const graded = classifyEndgameMove({
          ply: nextMoves.length - 1,
          playerColor: level.playerColor,
          san: lastSan,
          bestSan: prevBaseline.bestMove || lastSan,
          bestFrom: prevBaseline.bestFrom,
          bestTo: prevBaseline.bestTo,
          preEvalCp: prevBaseline.evalCp,
          postEvalCp: aiRes.evalCp,
          difficultyRank: level.difficultyRank,
        });
        updatedReviews = [...nextReviews, graded];
        setMoveReviews(updatedReviews);

        const quality = mapEndgameCategoryToQuality(
          graded.category,
          graded.cpLoss,
          graded.san,
          graded.bestSan
        );
        const { next } = applyEvaluatedMoveToStreak(moveStreakRef.current, {
          quality,
          cpLoss: graded.cpLoss,
          san: graded.san,
          bestSan: graded.bestSan || null,
        });
        latestStreak = next;
        updateMoveStreak(next);
      }

      if (!aiRes.bestMove) {
        // Should not happen if not game over, fallback to random legal move
        const c = new Chess(afterPlayerFen);
        const legals = c.moves({ verbose: true });
        if (legals.length === 0) {
          const outcome = c.isCheckmate() ? 'win' : 'draw';
          await finishGame(
            outcome,
            outcome === 'win' ? 'Checkmate!' : 'Game drawn.',
            updatedReviews,
            Math.ceil(nextMoves.length / 2),
            currentHints
          );
          return;
        }
        aiRes.bestMove = legals[0].san;
      }

      // Natural response cadence
      aiMoveTimerRef.current = window.setTimeout(async () => {
        aiMoveTimerRef.current = null;
        if (cancelledRef.current || pausedForAnalysisRef.current) {
          setAiThinking(false);
          return;
        }
        const c = new Chess(afterPlayerFen);
        const played = c.move(aiRes.bestMove!);
        if (!played) {
          setAiThinking(false);
          return;
        }

        const postAiFen = c.fen();
        const postAiMoves = [...nextMoves, played.san];
        const postAiEval = evaluatePositionSimple(postAiFen);
        const postAiEvals = [...nextEvals, aiRes.evalCp ?? postAiEval];

        setFen(postAiFen);
        setMoves(postAiMoves);
        setEvalHistory(postAiEvals);
        setLastMove({ from: played.from, to: played.to });
        setAiThinking(false);

        if (c.isGameOver()) {
          if (c.isCheckmate()) {
            await finishGame(
              'loss',
              `Checkmate by AI (${played.san}).`,
              updatedReviews,
              Math.ceil(postAiMoves.length / 2),
              currentHints
            );
          } else {
            const drawReason = c.isStalemate()
              ? 'Stalemate'
              : c.isInsufficientMaterial()
                ? 'Insufficient material'
                : c.isThreefoldRepetition()
                  ? 'Threefold repetition'
                  : '50-move draw rule';
            await finishGame(
              'draw',
              `Game ended in a draw (${drawReason}).`,
              updatedReviews,
              Math.ceil(postAiMoves.length / 2),
              currentHints
            );
          }
          return;
        }

        setStatusBanner(level.learningObjective);
        persistActiveState(postAiFen, postAiMoves, postAiEvals, currentHints, latestStreak);
        void refreshPlayerBaseline(postAiFen);
      }, 260);
    },
    [level, queryEngine, finishGame, persistActiveState, refreshPlayerBaseline, updateMoveStreak]
  );

  const startMatch = useCallback(
    (resumeData: typeof savedResume | null) => {
      const startFen = resumeData?.fen || level.fenStart;
      const startMoves = resumeData?.moves || [];
      const startEvals = resumeData?.evalHistory?.length
        ? resumeData.evalHistory
        : [evaluatePositionSimple(startFen)];
      const startHints = resumeData?.hintsUsed || 0;

      setFen(startFen);
      setMoves(startMoves);
      setEvalHistory(startEvals);
      setHintsUsed(startHints);
      setHintText(null);
      setHintArrow(null);
      setLastMove(null);
      setMoveReviews([]);
      updateMoveStreak(restoreMoveStreak(resumeData?.moveStreak));
      setPostGame(null);
      setRewardPayload(null);
      setPhase('playing');

      const c = new Chess(startFen);
      if (c.turn() !== level.playerColor) {
        void triggerAiTurn(startFen, startMoves, startEvals, [], startHints);
      } else {
        setStatusBanner(level.learningObjective);
        void refreshPlayerBaseline(startFen);
      }
    },
    [level, triggerAiTurn, refreshPlayerBaseline, updateMoveStreak]
  );

  const handleResetMatch = () => {
    clearLocalActiveEndgame(level.id, user?.id);
    if (!isGuest) {
      void api.resetAdventureLevelState(level.id).catch(() => undefined);
    }
    setSavedResume(null);
    startMatch(null);
  };

  const handleOpenAnalysis = async () => {
    try {
      const latest = await api.getSovereignAnalysisConfig();
      const effective =
        user?.role === 'admin'
          ? {
              ...latest,
              tier: 'admin' as const,
              allowed: true,
              dailyLimit: null,
              remainingToday: null,
              features: {
                moveByMove: true,
                positionInsights: true,
                recommendedMoves: true,
                keyMoments: true,
                teachMe: true,
              },
            }
          : latest;
      setAnalysisAccess(effective);
      if (!effective.allowed) {
        onToast?.(effective.reason || 'Game analysis limit reached.');
        return;
      }
    } catch {
      // Fallback to cached access info if offline
      if (!analysisAccess.allowed && user?.role !== 'admin') {
        onToast?.(analysisAccess.reason || 'Game analysis is unavailable.');
        return;
      }
    }

    if (aiMoveTimerRef.current !== null) {
      window.clearTimeout(aiMoveTimerRef.current);
      aiMoveTimerRef.current = null;
    }
    pausedForAnalysisRef.current = true;
    setAiThinking(false);
    setAnalysisOpen(true);
  };

  const handleReturnFromAnalysis = () => {
    pausedForAnalysisRef.current = false;
    setAnalysisOpen(false);
    if (phase === 'playing') {
      const c = new Chess(fen);
      if (!c.isGameOver() && c.turn() !== level.playerColor) {
        void triggerAiTurn(fen, moves, evalHistory, moveReviews, hintsUsed);
      } else {
        setAiThinking(false);
      }
    }
  };

  const handleBoardMove = (from: string, to: string, promotion?: string): boolean => {
    if (aiThinking || phase !== 'playing' || analysisOpen) return false;
    const c = new Chess(fen);
    if (c.turn() !== level.playerColor) return false;

    let moved;
    try {
      moved = c.move({ from, to, promotion: (promotion || 'q') as 'q' | 'r' | 'b' | 'n' });
    } catch {
      return false;
    }
    if (!moved) return false;

    const afterFen = c.fen();
    const nextMoves = [...moves, moved.san];
    const quickEval = evaluatePositionSimple(afterFen);
    const nextEvals = [...evalHistory, quickEval];

    setFen(afterFen);
    setMoves(nextMoves);
    setEvalHistory(nextEvals);
    setLastMove({ from: moved.from, to: moved.to });
    setHintArrow(null);

    if (c.isGameOver()) {
      const prevBaseline = turnBaselineRef.current;
      const winEval = c.isCheckmate() ? (level.playerColor === 'w' ? 9900 : -9900) : 0;
      const finalReview = classifyEndgameMove({
        ply: nextMoves.length - 1,
        playerColor: level.playerColor,
        san: moved.san,
        bestSan: prevBaseline.bestMove || moved.san,
        bestFrom: prevBaseline.bestFrom,
        bestTo: prevBaseline.bestTo,
        preEvalCp: prevBaseline.evalCp,
        postEvalCp: winEval,
        difficultyRank: level.difficultyRank,
      });
      const allReviews = [...moveReviews, finalReview];
      setMoveReviews(allReviews);
      const finalQuality = mapEndgameCategoryToQuality(
        finalReview.category,
        finalReview.cpLoss,
        finalReview.san,
        finalReview.bestSan
      );
      const { next: finalStreak } = applyEvaluatedMoveToStreak(moveStreakRef.current, {
        quality: finalQuality,
        cpLoss: finalReview.cpLoss,
        san: finalReview.san,
        bestSan: finalReview.bestSan || null,
      });
      updateMoveStreak(finalStreak);

      if (c.isCheckmate()) {
        void finishGame(
          'win',
          `Checkmate! You delivered ${moved.san}.`,
          allReviews,
          Math.ceil(nextMoves.length / 2),
          hintsUsed
        );
      } else {
        const reason = c.isStalemate()
          ? 'Stalemate!'
          : c.isInsufficientMaterial()
            ? 'Insufficient material draw.'
            : c.isThreefoldRepetition()
              ? 'Threefold repetition draw.'
              : 'Draw reached by chess rules.';
        void finishGame(
          'draw',
          reason,
          allReviews,
          Math.ceil(nextMoves.length / 2),
          hintsUsed
        );
      }
      return true;
    }

    persistActiveState(afterFen, nextMoves, nextEvals, hintsUsed);
    void triggerAiTurn(afterFen, nextMoves, nextEvals, moveReviews, hintsUsed);
    return true;
  };

  const handleRequestHint = async () => {
    if (aiThinking || phase !== 'playing') return;
    const nextCount = hintsUsed + 1;
    setHintsUsed(nextCount);

    let bestSan = turnBaselineRef.current.bestMove;
    let bestFrom = turnBaselineRef.current.bestFrom;
    let bestTo = turnBaselineRef.current.bestTo;

    if (!bestSan || turnBaselineRef.current.fen !== fen) {
      const res = await queryEngine(fen, 'master', 3);
      const top = res.alternatives && res.alternatives[0];
      bestSan = top?.san || res.bestMove;
      bestFrom = top?.from || res.from;
      bestTo = top?.to || res.to;
      turnBaselineRef.current = {
        fen,
        evalCp: res.evalCp,
        bestMove: bestSan,
        bestFrom,
        bestTo,
      };
    }

    const built = buildStrategicHint({
      fen,
      bestMove: bestSan,
      bestFrom,
      bestTo,
      levelHints: level.hints || [],
      nextHintCount: nextCount,
      difficultyRank: level.difficultyRank,
    });
    setHintText(built.text);
    setHintArrow(built.arrow);
    persistActiveState(fen, moves, evalHistory, nextCount);
  };

  const handleClaimFortressDraw = async () => {
    if (aiThinking || phase !== 'playing') return;
    const latestCp = evalHistory[evalHistory.length - 1] ?? 0;
    const fromPlayer = level.playerColor === 'w' ? latestCp : -latestCp;
    if (fromPlayer < -150) {
      onToast?.('Your position is still under heavy pressure—hold the defense tighter first!');
      return;
    }
    await finishGame(
      'draw',
      'Fortress Held! You neutralized the opponent pawn advantage into a theoretical draw.',
      moveReviews,
      Math.max(1, Math.ceil(moves.length / 2)),
      hintsUsed
    );
  };

  const currentEvalCp = evalHistory[evalHistory.length - 1] ?? 0;
  const playerMoveCount = Math.ceil(moves.length / 2);
  const canClaimFortress =
    level.objectiveType === 'defend' &&
    playerMoveCount >= 12 &&
    (level.playerColor === 'w' ? currentEvalCp : -currentEvalCp) >= -140;

  const movePairs = useMemo(() => {
    const pairs: Array<{ num: number; white?: string; black?: string }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return pairs;
  }, [moves]);

  const rankBadgeClass =
    RANK_BADGE_COLORS[level.difficultyRank || 'Beginner'] || RANK_BADGE_COLORS.Beginner;
  const isFullGame =
    level.worldId === 'world_sovereign_gauntlet' ||
    level.fenStart.startsWith('rnbqkbnr/pppppppp/');

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/85 p-1.5 backdrop-blur-md sm:items-center sm:p-5">
      <div
        className={`relative my-auto flex max-h-[96vh] w-full flex-col overflow-y-auto border bg-slate-900 text-white shadow-2xl sm:max-h-[94vh] ${
          analysisOpen ? 'max-w-6xl' : 'max-w-5xl'
        } ${isCartoon ? 'rounded-2xl border-purple-500/40 sm:rounded-3xl' : 'rounded-xl border-slate-700 sm:rounded-2xl'}`}
      >
        {/* Top Arena Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/75 px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={analysisOpen ? handleReturnFromAnalysis : onClose}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition hover:bg-slate-800 hover:text-white sm:h-10 sm:w-10 sm:rounded-xl"
              title={
                analysisOpen
                  ? 'Return to Trial'
                  : isFullGame
                    ? 'Back to Sovereign Gauntlet'
                    : 'Back to Endgame World'
              }
            >
              <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 overflow-hidden sm:flex-wrap sm:gap-2">
                <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider sm:px-2 sm:text-[10px] ${rankBadgeClass}`}>
                  {level.difficultyRank || 'Endgame'}
                </span>
                <span className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:text-[11px]">
                  Lvl {level.levelNumber} · {(level.aiDifficulty || 'beginner').toUpperCase()}
                </span>
                {level.objectiveType === 'defend' && (
                  <span className="hidden rounded-md bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300 sm:inline">
                    Defend / Hold Draw
                  </span>
                )}
              </div>
              <h2 className="truncate text-xs font-black text-white sm:text-base">{level.title}</h2>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs font-bold sm:gap-3">
            {isFullGame && phase === 'playing' && !analysisOpen && (analysisAccess.config.enabled || user?.role === 'admin') && (
              <button
                type="button"
                onClick={() => void handleOpenAnalysis()}
                className="flex min-h-[32px] items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-black text-white shadow hover:bg-cyan-500 sm:min-h-[36px] sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-xs"
              >
                <Microscope className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span className="sm:hidden">Analyze</span>
                <span className="hidden sm:inline">Analyze Game</span>
              </button>
            )}
            <span className="hidden items-center gap-1 text-amber-400 tabular-nums sm:flex">
              <Coins className="h-3.5 w-3.5" /> +{level.pointsReward} Pts
            </span>
            <span className="hidden items-center gap-1 text-pink-400 tabular-nums sm:flex">
              <Sparkles className="h-3.5 w-3.5" /> +{level.xpReward} XP
            </span>
          </div>
        </div>

        {/* ── SOVEREIGN GAUNTLET LIVE GAME ANALYSIS OVERLAY ── */}
        {analysisOpen && (
          <SovereignAnalysisPanel
            levelId={level.id}
            levelTitle={level.title}
            difficultyRank={level.difficultyRank || ''}
            fenStart={level.fenStart}
            liveFen={fen}
            moves={moves}
            playerColor={level.playerColor}
            preferences={prefs}
            accessInfo={analysisAccess}
            queryEngine={queryEngineForAnalysis}
            onLogUsage={(stats) => {
              if (!isGuest) {
                void api
                  .recordSovereignAnalysisUsage({
                    levelId: level.id,
                    ...stats,
                  })
                  .then((res) => {
                    if (res?.access && user?.role !== 'admin') {
                      setAnalysisAccess(res.access);
                    }
                  })
                  .catch(() => undefined);
              }
            }}
            onReturnToTrial={handleReturnFromAnalysis}
          />
        )}

        {/* ── PHASE 1: PRE-GAME LEARNING BRIEFING ── */}
        {!analysisOpen && phase === 'briefing' && (
          <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12 sm:p-7">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-950/60 p-5 lg:col-span-5">
              <div className="w-full max-w-[260px]">
                <MiniChessPreview
                  fen={level.fenStart}
                  boardTheme={prefs.boardTheme}
                  pieceStyle={prefs.pieceStyle}
                  className="w-full shadow-2xl"
                />
              </div>
              <p className="mt-3 text-center text-xs italic text-slate-400">"{level.lore}"</p>

              <div className="mt-4 w-full rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-xs">
                <p className="font-bold uppercase tracking-wider text-amber-400 text-[10px]">
                  Star Rating Requirements
                </p>
                <ul className="mt-1.5 space-y-1 text-slate-300">
                  <li>★ 1 Star: {level.objectiveType === 'defend' ? 'Win or hold a draw' : isFullGame ? 'Win the full match' : 'Win the endgame'}</li>
                  <li>
                    ★★ 2 Stars: ≥{starRules?.twoStarMinAccuracy ?? 65}% accuracy, ≤{starRules?.twoStarMaxHints ?? 2} hints
                  </li>
                  <li>
                    ★★★ 3 Stars: ≥{starRules?.threeStarMinAccuracy ?? 84}% accuracy, ≤{starRules?.threeStarMaxHints ?? 1} hint
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex flex-col justify-between space-y-4 lg:col-span-7">
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-300">
                    <BookOpen className="h-3.5 w-3.5 text-pink-400" />
                    {isFullGame ? 'Match Format' : 'Endgame Type'}: {level.briefing?.endgameType || level.concept}
                  </p>
                  <p className="mt-2 text-sm font-semibold text-white">
                    {level.briefing?.goal || level.learningObjective}
                  </p>
                  {level.briefing?.concepts && level.briefing.concepts.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {level.briefing.concepts.map((c) => (
                        <span
                          key={c}
                          className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {level.briefing?.commonMistakes && level.briefing.commonMistakes.length > 0 && (
                  <div className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                      Common Mistakes to Avoid
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-rose-100/90">
                      {level.briefing.commonMistakes.map((m: string, idx: number) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {level.briefing?.tips && level.briefing.tips.length > 0 && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      <Lightbulb className="h-3.5 w-3.5" /> Strategic Tips
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-emerald-100/90">
                      {level.briefing.tips.map((t, idx) => (
                        <li key={idx}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                {loadingResume ? (
                  <div className="h-11 w-full animate-pulse rounded-xl bg-slate-800" />
                ) : savedResume ? (
                  <>
                    <button
                      type="button"
                      onClick={() => startMatch(savedResume)}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-5 py-3 text-sm font-black text-white shadow-lg transition hover:opacity-95"
                    >
                      <Play className="h-4 w-4 fill-white" />
                      <span>Resume Match (Move {Math.ceil(savedResume.moves.length / 2)})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startMatch(null)}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Start Fresh</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => startMatch(null)}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 px-6 py-3 text-sm font-black text-white shadow-lg transition hover:opacity-95"
                  >
                    <Swords className="h-4 w-4" />
                    <span>{isFullGame ? 'Begin Full Match' : 'Begin Endgame Match'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── PHASE 2: LIVE AI CHESS ARENA ── */}
        {!analysisOpen && phase === 'playing' && (
          <div className="grid grid-cols-1 gap-3 p-2.5 sm:gap-5 sm:p-6 lg:grid-cols-12">
            <div className="flex flex-col items-center gap-2 lg:col-span-7">
              <MoveStreakBadge
                streak={moveStreak}
                rewardsActive
                forceDark
                className="order-2 w-full max-w-[460px] sm:order-1"
              />
              <div className="order-1 flex w-full max-w-[460px] items-stretch gap-2 sm:order-2 sm:gap-2.5">
                <EvalBar evalCp={currentEvalCp} orientation={level.playerColor} />
                <div className="relative aspect-square flex-1 overflow-hidden rounded-2xl shadow-2xl">
                  <ChessBoard
                    fen={fen}
                    orientation={level.playerColor}
                    interactive={!aiThinking}
                    onMove={handleBoardMove}
                    preferences={prefs}
                    lastMove={lastMove}
                    lastMovedPieces={endgameLastMovedPieces}
                    recommendedArrows={hintArrow ? [hintArrow] : []}
                  />
                </div>
              </div>

              {/* Action controls */}
              <div className="order-3 mt-0.5 flex w-full max-w-[460px] flex-wrap items-center justify-between gap-2 sm:mt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRequestHint()}
                    disabled={aiThinking}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-900/40 disabled:opacity-40"
                  >
                    <HelpCircle className="h-4 w-4 text-amber-400" />
                    <span>Strategic Hint ({hintsUsed})</span>
                  </button>

                  {isFullGame && (analysisAccess.config.enabled || user?.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => void handleOpenAnalysis()}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-950/40 px-3.5 py-2 text-xs font-black text-cyan-300 transition hover:bg-cyan-900/50"
                    >
                      <Microscope className="h-4 w-4 text-cyan-400" />
                      <span>Analyze Game</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {canClaimFortress && (
                    <button
                      type="button"
                      onClick={() => void handleClaimFortressDraw()}
                      disabled={aiThinking}
                      className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-sky-500"
                    >
                      <Shield className="h-4 w-4" />
                      <span>Claim Fortress Draw</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetMatch}
                    disabled={aiThinking}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                  >
                    <RotateCcw className="h-4 w-4 text-sky-400" />
                    <span>Restart</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Sidebar: Status, Hint, Move Log */}
            <div className="flex flex-col space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5 text-pink-400" />
                    Mission Status
                  </span>
                  <span className="tabular-nums text-slate-300">Move {Math.max(1, playerMoveCount)}</span>
                </div>
                <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-100">
                  {statusBanner}
                </p>
                {aiThinking && (
                  <div className="mt-2.5 flex items-center gap-2 text-xs font-bold text-amber-300">
                    <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
                    <span>{isFullGame ? 'Calculating response...' : 'Evaluating endgame response...'}</span>
                  </div>
                )}
              </div>

              {hintText && (
                <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 text-xs text-amber-100">
                  <p className="flex items-center gap-1.5 font-bold text-amber-300">
                    <Lightbulb className="h-4 w-4" /> Coach Guidance
                  </p>
                  <p className="mt-1 leading-relaxed">{hintText}</p>
                </div>
              )}

              {/* Move List */}
              <div className="flex-1 rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Move History</span>
                  <span className="text-[10px] text-emerald-400">Auto-Saved</span>
                </div>
                {movePairs.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500">
                    Make your first move as {level.playerColor === 'w' ? 'White' : 'Black'} to begin!
                  </p>
                ) : (
                  <div className="mt-2 max-h-[220px] overflow-y-auto pr-1 space-y-1 text-xs font-mono">
                    {movePairs.map((pair) => (
                      <div
                        key={pair.num}
                        className="grid grid-cols-12 rounded-lg bg-slate-900/60 px-2.5 py-1 text-slate-200"
                      >
                        <span className="col-span-2 text-slate-500 tabular-nums">{pair.num}.</span>
                        <span className="col-span-5 font-semibold">{pair.white || ''}</span>
                        <span className="col-span-5 text-slate-300">{pair.black || ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {level.objectiveType === 'win' && playerMoveCount >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    void finishGame(
                      'loss',
                      'Match resigned.',
                      moveReviews,
                      playerMoveCount,
                      hintsUsed
                    )
                  }
                  disabled={aiThinking}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2 text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Resign & Review Game</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ── PHASE 3: POST-GAME LEARNING BREAKDOWN ── */}
        {!analysisOpen && phase === 'postgame' && postGame && (
          <div className="space-y-5 p-5 sm:p-7">
            {/* Result Header Card */}
            <div
              className={`rounded-2xl border p-5 text-center ${
                postGame.didComplete
                  ? 'border-amber-400/50 bg-gradient-to-br from-amber-950/50 via-purple-950/50 to-slate-950'
                  : 'border-rose-500/40 bg-gradient-to-br from-rose-950/40 to-slate-950'
              }`}
            >
              <div className="flex items-center justify-center gap-2">
                {postGame.didComplete ? (
                  [1, 2, 3].map((idx) => (
                    <Star
                      key={idx}
                      className={`h-8 w-8 ${
                        idx <= (rewardPayload?.starsEarned ?? postGame.starsEarned)
                          ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_10px_rgba(251,191,36,0.75)]'
                          : 'text-slate-600'
                      }`}
                    />
                  ))
                ) : (
                  <XCircle className="h-10 w-10 text-rose-400" />
                )}
              </div>

              <h3 className="mt-2 text-xl font-black text-white">
                {postGame.didComplete
                  ? postGame.outcome === 'draw'
                    ? 'Defensive Objective Achieved!'
                    : isFullGame
                      ? 'Championship Victory!'
                      : 'Endgame Victory!'
                  : 'Match Complete — Keep Practicing'}
              </h3>
              <p className="mt-1 text-xs text-slate-300">{postGame.reason}</p>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs font-bold tabular-nums">
                <span className="rounded-lg bg-slate-900/80 px-3 py-1.5 text-sky-300">
                  Accuracy: {postGame.accuracy}%
                </span>
                <span className="rounded-lg bg-slate-900/80 px-3 py-1.5 text-slate-300">
                  Hints Used: {hintsUsed}
                </span>
                {moveStreak.best > 0 && (
                  <span className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-amber-300">
                    Best Streak: {moveStreak.best}
                    {moveStreak.totalBonusXp > 0 ? ` (+${moveStreak.totalBonusXp} XP)` : ''}
                  </span>
                )}
                {rewardPayload && rewardPayload.xpAwarded > 0 && (
                  <span className="rounded-lg bg-pink-500/20 px-3 py-1.5 text-pink-300">
                    +{rewardPayload.xpAwarded} XP
                  </span>
                )}
                {rewardPayload && rewardPayload.pointsAwarded > 0 && (
                  <span className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-amber-300">
                    +{rewardPayload.pointsAwarded} Points
                  </span>
                )}
              </div>

              {/* Exclusive Achievements & Endgame Grandmaster Title Unlocks */}
              {rewardPayload &&
                (rewardPayload.unlockedTitleName ||
                  rewardPayload.newlyUnlockedAchievements.length > 0) && (
                  <div className="mt-4 flex flex-col items-center gap-2">
                    {rewardPayload.unlockedTitleName && (
                      <div className="inline-flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2 text-xs font-black text-amber-200">
                        <Crown className="h-4 w-4 text-amber-300" />
                        <span>Special Title Unlocked: {rewardPayload.unlockedTitleName}!</span>
                      </div>
                    )}
                    {rewardPayload.newlyUnlockedAchievements.map((ach) => (
                      <div
                        key={ach.id}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-200"
                      >
                        <Award className="h-4 w-4 text-emerald-300" />
                        <span>
                          Achievement Unlocked: {ach.title} (+{ach.xpBonus} XP)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
            </div>

            {/* Post-Game Analysis Grid */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> What You Did Well
                </h4>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">{postGame.didWellText}</p>
                {postGame.goodMoves.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {postGame.goodMoves.map((m) => (
                      <span
                        key={`${m.ply}-${m.san}`}
                        className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-200"
                      >
                        {m.moveNumber}. {m.san}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-amber-500/30 bg-amber-950/15 p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-300">
                  <TrendingUp className="h-4 w-4" /> Mistakes & Better Alternatives
                </h4>
                <p className="mt-2 text-xs leading-relaxed text-slate-200">
                  {postGame.improvementText}
                </p>
                {postGame.mistakes.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {postGame.mistakes.slice(0, 3).map((m) => (
                      <div
                        key={`${m.ply}-${m.san}`}
                        className="flex items-center justify-between rounded-lg bg-slate-900/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-mono text-rose-300">
                          Move {m.moveNumber}: {m.san} ({m.category})
                        </span>
                        <span className="font-mono font-bold text-emerald-300">
                          Best: {m.bestSan}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-purple-500/30 bg-purple-950/20 p-4">
              <p className="text-[11px] font-black uppercase tracking-wider text-purple-300">
                What to Learn Before Your Next Level
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                {postGame.nextLevelPrep}
              </p>
            </div>

            {/* Footer Action Buttons */}
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                {isFullGame ? 'Back to Gauntlet Map' : 'Back to Endgame Map'}
              </button>
              <button
                type="button"
                onClick={handleResetMatch}
                disabled={submittingResult}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-950/40 px-4 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-900/50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Replay Level</span>
              </button>
              {isFullGame && (analysisAccess.config.enabled || user?.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => void handleOpenAnalysis()}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-950/40 px-4 py-2.5 text-xs font-black text-cyan-200 hover:bg-cyan-900/50"
                >
                  <Microscope className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Analyze Full Game</span>
                </button>
              )}
              {postGame.didComplete && nextLevel && (
                <button
                  type="button"
                  onClick={() => onSelectNextLevel(nextLevel)}
                  disabled={submittingResult}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 px-4 py-2.5 text-xs font-black text-white shadow-lg hover:opacity-95"
                >
                  <span>Next: {nextLevel.title} →</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
