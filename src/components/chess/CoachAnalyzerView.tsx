import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crown,
  Flag,
  Gift,
  Handshake,
  RotateCcw,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { academyApi } from '../../lib/api.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { ChessBoard } from './ChessBoard.tsx';
import { CoachHistoryDisplay } from './CoachHistoryDisplay.tsx';
import { pairCoachMessages } from '../../chess/coachHistory.ts';
import {
  clearEndedGameCoachData,
  createGameSessionId,
  detectChessGameEnd,
  ENDED_GAME_EVENT_NAME,
  isGameSessionEnded,
  type EndedGameCoachEventDetail,
  type GameEndCondition,
} from '../../chess/gameEndDetector.ts';
import {
  computeLastMovedPiecesFromMoves,
  computeLastMovedPiecesFromSteps,
  EMPTY_LAST_MOVED_PIECES,
} from '../../chess/lastMovedPieces.ts';
import type { AcademyUser, BoardArrow } from '../../chess/types.ts';

export type CoachSubTab = 'coach' | 'analyzer' | 'reports' | 'recommendations';

export interface PendingAnalyzePayload {
  pgn?: string;
  moves?: string[];
  playerColor?: 'w' | 'b';
  title?: string;
}

interface CoachAnalyzerViewProps {
  user: AcademyUser;
  isGuest: boolean;
  initialSubTab?: CoachSubTab;
  pendingAnalyze?: PendingAnalyzePayload | null;
  onClearPendingAnalyze?: () => void;
  onNavigate: (
    tab: 'dashboard' | 'hub' | 'learn' | 'openings' | 'play' | 'train' | 'coach' | 'stats',
    openingId?: string
  ) => void;
  onRequireAuth: (reason: string) => void;
  onOpenCheckout: () => void;
  onPointsChanged: (balance?: number, xp?: number) => void;
}

type CoachSessionsRes = Awaited<ReturnType<typeof academyApi.getCoachSessions>>;
type AnalyzedGamesRes = Awaited<ReturnType<typeof academyApi.getAnalyzedGames>>;
type AnalyzedGameDetailRes = Awaited<ReturnType<typeof academyApi.getAnalyzedGameDetail>>;
type WeeklyReportRes = Awaited<ReturnType<typeof academyApi.getWeeklyReport>>;
type RecommendationsRes = Awaited<ReturnType<typeof academyApi.getRecommendations>>;

type CoachMode =
  | 'general'
  | 'explain_position'
  | 'suggest_plan'
  | 'review_mistake'
  | 'compare_moves'
  | 'endgame_plan';

const COACH_MODES: { id: CoachMode; label: string; samplePrompt: string }[] = [
  { id: 'explain_position', label: 'Explain Position', samplePrompt: 'Explain the key imbalances, piece activity, and threats in this position.' },
  { id: 'suggest_plan', label: 'Suggest Plan', samplePrompt: 'What concrete 2-3 move plan should the side to move pursue next?' },
  { id: 'review_mistake', label: 'Spot Traps', samplePrompt: 'What tactical blunder or trap should I watch out for right now?' },
  { id: 'compare_moves', label: 'Compare Moves', samplePrompt: 'Compare the top two candidate moves here and explain the trade-offs.' },
  { id: 'endgame_plan', label: 'Endgame Plan', samplePrompt: 'If this simplifies toward an endgame, how should I position my king and pawns?' },
  { id: 'general', label: 'Open Q&A', samplePrompt: 'What should I prioritize first in this position?' },
];

const SAMPLE_PGN = `[Event "Club Rapid"]
[White "Learner"]
[Black "Club Opponent"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3 Nce7 11. O-O O-O 12. Rfe1 c6 13. Ne5 Qb6 14. Qxb6 axb6 15. Ne4 Be6 16. Nd6 1-0`;

const CLS_BADGE: Record<string, { label: string; tone: string }> = {
  best: { label: 'Best', tone: 'text-emerald-600 dark:text-emerald-400' },
  good: { label: 'Good', tone: 'text-sky-600 dark:text-sky-400' },
  inaccuracy: { label: 'Inaccuracy', tone: 'text-amber-600 dark:text-amber-400' },
  mistake: { label: 'Mistake', tone: 'text-orange-600 dark:text-orange-400' },
  blunder: { label: 'Blunder', tone: 'text-rose-600 dark:text-rose-400' },
};

export const CoachAnalyzerView: React.FC<CoachAnalyzerViewProps> = ({
  user,
  isGuest,
  initialSubTab = 'coach',
  pendingAnalyze,
  onClearPendingAnalyze,
  onNavigate,
  onRequireAuth,
  onOpenCheckout,
  onPointsChanged,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';

  const [subTab, setSubTab] = useState<CoachSubTab>(initialSubTab);
  const [toast, setToast] = useState<string | null>(null);

  // Coach state
  const [coachData, setCoachData] = useState<CoachSessionsRes | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [coachMessages, setCoachMessages] = useState<
    { role: 'user' | 'assistant'; content: string; mode?: string; createdAt: string }[]
  >([]);
  const [coachFen, setCoachFen] = useState<string>(
    'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
  );
  const [coachMoves, setCoachMoves] = useState<string[]>(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']);
  const [coachOpeningName, setCoachOpeningName] = useState<string>('Italian Game (Giuoco Piano)');
  const [coachMode, setCoachMode] = useState<CoachMode>('explain_position');
  const [coachQuestion, setCoachQuestion] = useState<string>('');
  const [pendingCoachQuestion, setPendingCoachQuestion] = useState<string | null>(null);
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [studyGameSessionId, setStudyGameSessionId] = useState<string | null>(null);
  const [coachResetNotice, setCoachResetNotice] = useState<string | null>(null);
  const initializedCoachRef = useRef(false);
  const initializedAnalyzerRef = useRef(false);
  const coachAbortRef = useRef<AbortController | null>(null);
  const coachReqGenRef = useRef<number>(0);

  // Analyzer state
  const [analyzerList, setAnalyzerList] = useState<AnalyzedGamesRes | null>(null);
  const [activeDetail, setActiveDetail] = useState<AnalyzedGameDetailRes | null>(null);
  const [replayPly, setReplayPly] = useState<number>(0);
  const [pgnInput, setPgnInput] = useState<string>('');
  const [gameTitleInput, setGameTitleInput] = useState<string>('');
  const [playerColorInput, setPlayerColorInput] = useState<'w' | 'b'>('w');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzerError, setAnalyzerError] = useState<string | null>(null);
  const [aiReviewBusy, setAiReviewBusy] = useState(false);

  // Reports & Recommendations state
  const [weeklyData, setWeeklyData] = useState<WeeklyReportRes | null>(null);
  const [recsData, setRecsData] = useState<RecommendationsRes | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    initializedCoachRef.current = false;
    initializedAnalyzerRef.current = false;
    coachReqGenRef.current += 1;
    coachAbortRef.current?.abort();
    coachAbortRef.current = null;
    setActiveSessionId(undefined);
    setCoachMessages([]);
    setPendingCoachQuestion(null);
    setCoachResetNotice(null);
  }, [user.id, isGuest]);

  useEffect(() => {
    return () => {
      coachReqGenRef.current += 1;
      coachAbortRef.current?.abort();
      coachAbortRef.current = null;
    };
  }, []);

  // Listen for ended-game cleanup events from Play Arena / Multiplayer Rooms
  useEffect(() => {
    const handleGlobalGameEnd = (event: Event) => {
      const detail = (event as CustomEvent<EndedGameCoachEventDetail>).detail;
      if (!detail?.gameSessionId) return;
      setCoachData((prev) => {
        if (!prev) return prev;
        const nextSessions = prev.sessions.filter((s) => s.gameSessionId !== detail.gameSessionId);
        if (nextSessions.length === prev.sessions.length) return prev;
        return { ...prev, sessions: nextSessions };
      });
      if (studyGameSessionId && detail.gameSessionId === studyGameSessionId) {
        coachReqGenRef.current += 1;
        coachAbortRef.current?.abort();
        coachAbortRef.current = null;
        setActiveSessionId(undefined);
        setCoachMessages([]);
        setPendingCoachQuestion(null);
        setCoachBusy(false);
        setCoachError(null);
        setCoachQuestion('');
        setCoachResetNotice(`${detail.reason || 'Game ended'} — ended-game Coach data cleared.`);
      }
    };
    window.addEventListener(ENDED_GAME_EVENT_NAME, handleGlobalGameEnd);
    return () => window.removeEventListener(ENDED_GAME_EVENT_NAME, handleGlobalGameEnd);
  }, [studyGameSessionId]);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const recRes = await academyApi.getRecommendations();
      setRecsData(recRes);
    } catch {
      // ignore
    }

    if (isGuest) return;

    try {
      const [cRes, aRes, wRes] = await Promise.all([
        academyApi.getCoachSessions(),
        academyApi.getAnalyzedGames(),
        academyApi.getWeeklyReport(),
      ]);
      const visibleSessions = cRes.sessions.filter(
        (s) => !s.gameSessionId || !isGameSessionEnded(s.gameSessionId)
      );
      setCoachData({ ...cRes, sessions: visibleSessions });
      if (visibleSessions.length > 0 && !initializedCoachRef.current) {
        initializedCoachRef.current = true;
        setActiveSessionId(visibleSessions[0].id);
        setCoachMessages(visibleSessions[0].messages || []);
        setStudyGameSessionId(visibleSessions[0].gameSessionId || null);
        if (visibleSessions[0].fen) setCoachFen(visibleSessions[0].fen);
        if (visibleSessions[0].openingName) setCoachOpeningName(visibleSessions[0].openingName);
      } else {
        initializedCoachRef.current = true;
      }
      setAnalyzerList(aRes);
      if (aRes.games.length > 0 && !initializedAnalyzerRef.current) {
        initializedAnalyzerRef.current = true;
        const det = await academyApi.getAnalyzedGameDetail(aRes.games[0].id);
        setActiveDetail(det);
        setReplayPly(0);
      }
      setWeeklyData(wRes);
    } catch {
      // handled per section
    }
  }, [isGuest]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Handle incoming game from PlaySimView
  useEffect(() => {
    if (!pendingAnalyze) return;
    setSubTab('analyzer');
    if (pendingAnalyze.pgn) setPgnInput(pendingAnalyze.pgn);
    else if (pendingAnalyze.moves?.length) {
      const c = new Chess();
      for (const m of pendingAnalyze.moves) {
        try {
          c.move(m);
        } catch {
          break;
        }
      }
      setPgnInput(c.pgn());
    }
    if (pendingAnalyze.playerColor) setPlayerColorInput(pendingAnalyze.playerColor);
    if (pendingAnalyze.title) setGameTitleInput(pendingAnalyze.title);
    onClearPendingAnalyze?.();
  }, [pendingAnalyze, onClearPendingAnalyze]);

  // ── Coach Handlers ──────────────────────────────────────────────────────────
  const clearEndedStudyGame = useCallback(
    async (condition: GameEndCondition, reason: string) => {
      coachReqGenRef.current += 1;
      coachAbortRef.current?.abort();
      coachAbortRef.current = null;

      const endedSessionId = studyGameSessionId || createGameSessionId('study');
      const freshBoard = new Chess();
      setCoachFen(freshBoard.fen());
      setCoachMoves([]);
      setCoachOpeningName('Starting Position');
      setActiveSessionId(undefined);
      setCoachMessages([]);
      setPendingCoachQuestion(null);
      setCoachBusy(false);
      setCoachError(null);
      setCoachQuestion('');
      setStudyGameSessionId(createGameSessionId('study'));
      setCoachResetNotice(`${reason || 'Game ended'} — ended-game Coach data cleared.`);
      showToast(`${reason || 'Game ended'} — AI Coach cleared and ready.`);

      clearEndedGameCoachData(endedSessionId, condition, reason);
      if (!isGuest) {
        setCoachData((prev) =>
          prev ? { ...prev, sessions: prev.sessions.filter((s) => s.gameSessionId !== endedSessionId) } : prev
        );
        try {
          await academyApi.clearEndedGameCoach(endedSessionId);
          const refreshed = await academyApi.getCoachSessions();
          setCoachData({
            ...refreshed,
            sessions: refreshed.sessions.filter((s) => !s.gameSessionId || !isGameSessionEnded(s.gameSessionId)),
          });
        } catch {
          // ignore network errors during cleanup
        }
      }
    },
    [studyGameSessionId, isGuest, showToast]
  );

  const studyChess = useMemo(() => {
    try {
      return new Chess(coachFen);
    } catch {
      return null;
    }
  }, [coachFen]);

  const studyClaimableDraw: GameEndCondition | null = studyChess
    ? studyChess.isThreefoldRepetition()
      ? 'threefold_repetition'
      : typeof studyChess.isDrawByFiftyMoves === 'function' && studyChess.isDrawByFiftyMoves()
      ? 'fifty_move_rule'
      : null
    : null;

  const handleCoachBoardMove = (from: string, to: string, promotion?: string): boolean => {
    try {
      const c = new Chess(coachFen);
      const promo = promotion === 'r' || promotion === 'b' || promotion === 'n' ? promotion : 'q';
      const mv = c.move({ from, to, promotion: promo });
      if (!mv) return false;
      setCoachResetNotice(null);
      if (!studyGameSessionId) {
        setStudyGameSessionId(createGameSessionId('study'));
      }
      const endInfo = detectChessGameEnd(c);
      if (endInfo.isEnded) {
        void clearEndedStudyGame(endInfo.condition || 'automatic_draw', endInfo.reason);
        return true;
      }
      setCoachFen(c.fen());
      setCoachMoves((prev) => [...prev, mv.san]);
      return true;
    } catch {
      return false;
    }
  };

  const coachExchanges = useMemo(() => pairCoachMessages(coachMessages), [coachMessages]);

  const handleAskCoach = async (customPrompt?: string) => {
    const q = (customPrompt ?? coachQuestion).trim();
    if (!q || coachBusy) return;
    if (isGuest) {
      onRequireAuth('Sign in to chat with the AI Chess Coach and save your coaching sessions.');
      return;
    }

    const myGen = ++coachReqGenRef.current;
    coachAbortRef.current?.abort();
    const controller = new AbortController();
    coachAbortRef.current = controller;

    setCoachError(null);
    setCoachResetNotice(null);
    setPendingCoachQuestion(q);
    if (!customPrompt) setCoachQuestion('');
    setCoachBusy(true);
    try {
      const res = await academyApi.askCoachSession(
        {
          sessionId: activeSessionId,
          gameSessionId: studyGameSessionId,
          question: q,
          mode: coachMode,
          fen: coachFen,
          moves: coachMoves,
          openingName: coachOpeningName,
        },
        controller.signal
      );
      if (myGen !== coachReqGenRef.current || controller.signal.aborted) {
        return;
      }
      setActiveSessionId(res.sessionId);
      setCoachMessages(res.messages);
      const refreshed = await academyApi.getCoachSessions();
      if (myGen !== coachReqGenRef.current || controller.signal.aborted) {
        return;
      }
      setCoachData({
        ...refreshed,
        sessions: refreshed.sessions.filter((s) => !s.gameSessionId || !isGameSessionEnded(s.gameSessionId)),
      });
    } catch (e) {
      if (
        (e instanceof DOMException && e.name === 'AbortError') ||
        (e instanceof Error && e.name === 'AbortError') ||
        myGen !== coachReqGenRef.current
      ) {
        return;
      }
      if (!customPrompt) setCoachQuestion(q);
      setCoachError(e instanceof Error ? e.message : 'Unable to reach AI Coach.');
    } finally {
      if (coachAbortRef.current === controller) {
        coachAbortRef.current = null;
      }
      if (myGen === coachReqGenRef.current) {
        setPendingCoachQuestion(null);
        setCoachBusy(false);
      }
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await academyApi.deleteCoachSession(id);
      if (activeSessionId === id) {
        setActiveSessionId(undefined);
        setCoachMessages([]);
      }
      const refreshed = await academyApi.getCoachSessions();
      setCoachData({
        ...refreshed,
        sessions: refreshed.sessions.filter((s) => !s.gameSessionId || !isGameSessionEnded(s.gameSessionId)),
      });
    } catch {
      // ignore
    }
  };

  // ── Game Analyzer Handlers ──────────────────────────────────────────────────
  const runServerAnalysis = async (payload: { pgn?: string; moves?: string[]; playerColor?: 'w' | 'b'; title?: string }) => {
    if (isGuest) {
      onRequireAuth('Sign in to analyze games, track accuracy, and earn analysis XP.');
      return;
    }
    setAnalyzerError(null);
    setAnalyzing(true);
    try {
      const res = await academyApi.analyzeGame(payload);
      setActiveDetail(res);
      setReplayPly(0);
      const list = await academyApi.getAnalyzedGames();
      setAnalyzerList(list);
      onPointsChanged(res.newBalance, res.userXp);
      if (res.awardedXp > 0) {
        showToast(`Game analyzed! +${res.awardedXp} XP & +${res.awardedPoints} pts`);
      } else {
        showToast('Game analysis ready (no duplicate reward for identical game).');
      }
    } catch (e) {
      setAnalyzerError(e instanceof Error ? e.message : 'Unable to analyze this game.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRequestAiDebrief = async () => {
    if (!activeDetail || aiReviewBusy) return;
    setAnalyzerError(null);
    setAiReviewBusy(true);
    try {
      const res = await academyApi.requestAiGameSummary(activeDetail.id);
      setActiveDetail({ ...activeDetail, aiFeedbackText: res.aiFeedbackText });
      showToast('AI Coach debrief saved!');
    } catch (e) {
      setAnalyzerError(e instanceof Error ? e.message : 'AI Coach debrief failed.');
    } finally {
      setAiReviewBusy(false);
    }
  };

  const activeReplayFen = useMemo(() => {
    if (!activeDetail || activeDetail.moves.length === 0) return new Chess().fen();
    if (replayPly <= 0) return activeDetail.moves[0].fenBefore;
    const step = activeDetail.moves[Math.min(replayPly - 1, activeDetail.moves.length - 1)];
    return step?.fenAfter || new Chess().fen();
  }, [activeDetail, replayPly]);

  const activeStep = useMemo(() => {
    if (!activeDetail || replayPly <= 0) return null;
    return activeDetail.moves[Math.min(replayPly - 1, activeDetail.moves.length - 1)] || null;
  }, [activeDetail, replayPly]);

  const studyLastMovedPieces = useMemo(() => {
    if (coachMoves.length === 0) return EMPTY_LAST_MOVED_PIECES;
    try {
      const probe = new Chess();
      for (const san of coachMoves) {
        if (!probe.move(san)) return EMPTY_LAST_MOVED_PIECES;
      }
      if (probe.fen().split(' ')[0] !== coachFen.split(' ')[0]) {
        return EMPTY_LAST_MOVED_PIECES;
      }
      return computeLastMovedPiecesFromMoves(coachMoves);
    } catch {
      return EMPTY_LAST_MOVED_PIECES;
    }
  }, [coachMoves, coachFen]);

  const analyzerLastMovedPieces = useMemo(() => {
    if (!activeDetail) return EMPTY_LAST_MOVED_PIECES;
    return computeLastMovedPiecesFromSteps(activeDetail.moves, replayPly);
  }, [activeDetail, replayPly]);

  const evalCurveData = useMemo(() => {
    if (!activeDetail) return [];
    return activeDetail.moves.map((m) => ({
      ply: m.ply,
      eval: Number((Math.max(-900, Math.min(900, m.evalAfterCp)) / 100).toFixed(2)),
    }));
  }, [activeDetail]);

  const analyzerArrows: BoardArrow[] = useMemo(() => {
    if (!activeStep || activeStep.bestSan === activeStep.san) return [];
    return [{ from: activeStep.bestFrom, to: activeStep.bestTo, color: '#22C55E' }];
  }, [activeStep]);

  // ── Weekly Report Claim ─────────────────────────────────────────────────────
  const handleClaimWeeklyBonus = async () => {
    if (isGuest) {
      onRequireAuth('Sign in to claim your weekly progress check-in bonus.');
      return;
    }
    setBusyKey('weekly_claim');
    try {
      const res = await academyApi.claimWeeklyReportBonus();
      onPointsChanged(res.newBalance, res.userXp);
      const updated = await academyApi.getWeeklyReport();
      setWeeklyData(updated);
      showToast(
        res.rewardedXp > 0
          ? `Weekly Check-In claimed! +${res.rewardedXp} XP & +${res.rewardedPoints} pts`
          : 'Weekly report snapshot updated!'
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Unable to claim weekly bonus.');
    } finally {
      setBusyKey(null);
    }
  };

  // ── Recommendations Actions ─────────────────────────────────────────────────
  const handleRecAction = async (key: string, status: 'completed' | 'dismissed') => {
    if (isGuest) return;
    try {
      await academyApi.updateRecommendationStatus(key, status);
      const recRes = await academyApi.getRecommendations();
      setRecsData(recRes);
    } catch {
      // ignore
    }
  };

  const cardClass = isCartoon
    ? 'rounded-3xl border-2 border-violet-200/80 bg-white shadow-sm dark:border-violet-500/30 dark:bg-[#1E1B42]'
    : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#182235]';

  const subCardClass = isCartoon
    ? 'rounded-2xl border border-violet-200/70 bg-violet-50/40 dark:border-violet-500/25 dark:bg-[#141132]'
    : 'rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-700/60 dark:bg-[#101827]';

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed inset-x-3 bottom-20 z-50 flex items-center gap-2 rounded-2xl border border-amber-400/60 bg-[#182235] px-4 py-3 text-xs font-semibold text-white shadow-2xl sm:inset-x-auto sm:right-5 lg:bottom-5">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="truncate">{toast}</span>
        </div>
      )}

      {/* Header & Sub-Navigation */}
      <section className={`p-4 sm:p-6 ${cardClass}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-bold text-pink-600 dark:text-[#E5B85C]">
              Personal Coaching Studio
            </p>
            <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              AI Coach, Game Analyzer &amp; Weekly Insights
            </h1>
            <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">
              Inspect positions with grounded coaching, grade your PGNs move by move, review weekly progress, and follow your next best steps.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'coach', label: 'AI Coach', icon: Bot },
                { id: 'analyzer', label: 'Game Analyzer', icon: Activity },
                { id: 'reports', label: 'Weekly Reports', icon: BarChart3 },
                { id: 'recommendations', label: 'For You Plan', icon: Compass },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = subTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-bold transition ${
                    active
                      ? isCartoon
                        ? 'bg-gradient-to-r from-pink-500 to-violet-500 text-white shadow-sm'
                        : 'bg-[#E5B85C] text-[#101827]'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:bg-[#101827] dark:text-[#AAB7C9]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── SUB-TAB 1: AI CHESS COACH ── */}
      {subTab === 'coach' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className={`space-y-4 p-4 sm:p-5 lg:col-span-5 ${cardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                  Interactive Study Board
                </h2>
                <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  {coachOpeningName || 'Play moves or paste a FEN below'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const c = new Chess();
                  setCoachFen(c.fen());
                  setCoachMoves([]);
                  setCoachOpeningName('Starting Position');
                  setStudyGameSessionId(createGameSessionId('study'));
                  setCoachResetNotice(null);
                }}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>

            <div className="mx-auto w-full trainer-stage-width">
              <ChessBoard
                fen={coachFen}
                orientation="w"
                interactive
                onMove={handleCoachBoardMove}
                preferences={user.preferences}
                lastMovedPieces={studyLastMovedPieces}
              />
            </div>

            {studyGameSessionId && coachMoves.length > 0 && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void clearEndedStudyGame(
                      studyClaimableDraw || 'draw_agreement',
                      studyClaimableDraw === 'threefold_repetition'
                        ? 'Threefold repetition (Draw claimed)'
                        : studyClaimableDraw === 'fifty_move_rule'
                        ? 'Fifty-move rule (Draw claimed)'
                        : 'Draw by agreement'
                    )
                  }
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
                >
                  <Handshake className="h-3 w-3" />
                  {studyClaimableDraw ? 'Claim Draw' : 'End Draw'}
                </button>
                <button
                  type="button"
                  onClick={() => void clearEndedStudyGame('resignation', 'Game resigned')}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-300/70 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
                >
                  <Flag className="h-3 w-3" /> End / Resign Game
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-[#AAB7C9]">
                Board Position (FEN)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={coachFen}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCoachFen(val);
                  }}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    try {
                      new Chess(coachFen);
                      showToast('Valid FEN loaded on board.');
                    } catch {
                      showToast('Invalid FEN string.');
                    }
                  }}
                  className="shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
                >
                  Verify
                </button>
              </div>
            </div>
          </div>

          <div className={`flex flex-col justify-between space-y-4 p-4 sm:p-5 lg:col-span-7 ${cardClass}`}>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-700/60">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-amber-500 dark:text-[#E5B85C]" />
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Grounded Position Coach
                  </h2>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                  {isGuest ? (
                    <span>Sign in to chat</span>
                  ) : coachData?.isUnlimited ? (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Unlimited · Pro</span>
                  ) : (
                    <span className="font-mono tabular-nums">
                      Today: {coachData?.usedToday ?? 0}/{coachData?.dailyLimit ?? 5}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      coachReqGenRef.current += 1;
                      coachAbortRef.current?.abort();
                      coachAbortRef.current = null;
                      setActiveSessionId(undefined);
                      setStudyGameSessionId(null);
                      setCoachMessages([]);
                      setPendingCoachQuestion(null);
                      setCoachError(null);
                      setCoachResetNotice(null);
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
                  >
                    New Chat
                  </button>
                </div>
              </div>

              {/* Coach Mode Selector */}
              <div className="flex flex-wrap gap-1.5">
                {COACH_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCoachMode(m.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      coachMode === m.id
                        ? 'bg-slate-900 text-white dark:bg-[#E5B85C] dark:text-[#101827]'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#AAB7C9]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {coachResetNotice && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50/80 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span>{coachResetNotice}</span>
                </div>
              )}

              {/* Single Visible Latest Response + Collapsible Archived History Dropdowns */}
              <div className={coachExchanges.length === 0 && !coachBusy ? `p-3 ${subCardClass}` : 'min-w-0'}>
                <CoachHistoryDisplay
                  exchanges={coachExchanges}
                  pendingQuestion={coachBusy ? pendingCoachQuestion : null}
                  sessionKey={activeSessionId || 'new-chat'}
                  emptyState={
                    <div className="space-y-2 py-4 text-center text-xs text-slate-500 dark:text-[#AAB7C9]">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        Ask your AI Coach anything about the board on the left.
                      </p>
                      <p>
                        Every reply is verified against legal chess moves in the live FEN and tailored to your personal skill profile.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          const preset = COACH_MODES.find((m) => m.id === coachMode);
                          if (preset) void handleAskCoach(preset.samplePrompt);
                        }}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-bold text-[#101827]"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Run "{COACH_MODES.find((m) => m.id === coachMode)?.label}"
                      </button>
                    </div>
                  }
                />
              </div>

              {coachError && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                  <span className="flex items-center gap-1.5">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {coachError}
                  </span>
                  {coachError.toLowerCase().includes('upgrade') && (
                    <button
                      type="button"
                      onClick={onOpenCheckout}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                    >
                      <Crown className="h-3 w-3" /> Upgrade
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAskCoach();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={coachQuestion}
                  onChange={(e) => setCoachQuestion(e.target.value)}
                  placeholder="Ask about plans, candidate moves, king safety, or pawn breaks..."
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={coachBusy || !coachQuestion.trim()}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" /> Ask
                </button>
              </form>

              {!isGuest && coachData && coachData.sessions.length > 0 && (
                <div className="border-t border-slate-200/80 pt-3 dark:border-slate-700/60">
                  <p className="mb-1.5 text-[11px] font-bold text-slate-500 dark:text-[#AAB7C9]">
                    Recent Coaching Threads
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {coachData.sessions.slice(0, 6).map((s) => (
                      <div
                        key={s.id}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${
                          activeSessionId === s.id
                            ? 'border-[#E5B85C] bg-[#E5B85C]/15 font-bold text-slate-900 dark:text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-[#101827] dark:text-[#AAB7C9]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSessionId(s.id);
                            setStudyGameSessionId(s.gameSessionId || null);
                            setCoachMessages(s.messages || []);
                            setPendingCoachQuestion(null);
                            setCoachError(null);
                            setCoachResetNotice(null);
                            if (s.fen) setCoachFen(s.fen);
                            if (s.openingName) setCoachOpeningName(s.openingName);
                          }}
                          className="max-w-[160px] truncate"
                        >
                          {s.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSession(s.id)}
                          aria-label="Delete coaching session"
                          className="opacity-60 hover:text-rose-500 hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── SUB-TAB 2: GAME ANALYZER ── */}
      {subTab === 'analyzer' && (
        <div className="space-y-6">
          {/* Top Input + Saved Games Strip */}
          <div className={`grid gap-5 p-4 sm:p-5 lg:grid-cols-12 ${cardClass}`}>
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Analyze Any Chess Game (PGN)
                </h2>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                  {analyzerList?.isUnlimited ? (
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">Unlimited · Pro</span>
                  ) : (
                    <span className="font-mono tabular-nums">
                      Free Today: {analyzerList?.usedToday ?? 0}/{analyzerList?.dailyLimit ?? 2}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPgnInput(SAMPLE_PGN);
                      setGameTitleInput('Italian Game Rapid Sample');
                      setPlayerColorInput('w');
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
                  >
                    Load Sample PGN
                  </button>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={gameTitleInput}
                  onChange={(e) => setGameTitleInput(e.target.value)}
                  placeholder="Optional game title"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
                <select
                  value={playerColorInput}
                  onChange={(e) => setPlayerColorInput(e.target.value === 'b' ? 'b' : 'w')}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                >
                  <option value="w">Your Side: White</option>
                  <option value="b">Your Side: Black</option>
                </select>
              </div>

              <textarea
                rows={4}
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                placeholder="Paste PGN notation (e.g. 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ...)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-white"
              />

              {analyzerError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{analyzerError}</p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  Move-by-move validation, centipawn curve, best moves &amp; +{analyzerList?.rewardXp ?? 25} XP first time per game.
                </span>
                <button
                  type="button"
                  disabled={analyzing || !pgnInput.trim()}
                  onClick={() =>
                    void runServerAnalysis({
                      pgn: pgnInput,
                      playerColor: playerColorInput,
                      title: gameTitleInput || undefined,
                    })
                  }
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] disabled:opacity-40"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {analyzing ? 'Analyzing Moves...' : 'Run Full Analysis'}
                </button>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Quick-Analyze Your Recorded Practice Games
              </h3>
              <div className={`max-h-48 space-y-1.5 overflow-y-auto p-2.5 ${subCardClass}`}>
                {user.games.length === 0 ? (
                  <p className="p-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                    No local practice games played yet — play in Arena or load the Sample PGN on the left!
                  </p>
                ) : (
                  user.games.slice(0, 8).map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700/60 dark:bg-[#1E293B]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">{g.openingName}</p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                          {g.result.toUpperCase()} · {g.moves.length} plies · {g.playerColor === 'w' ? 'White' : 'Black'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() =>
                          void runServerAnalysis({
                            moves: g.moves,
                            playerColor: g.playerColor,
                            title: `${g.openingName} (${g.result.toUpperCase()})`,
                          })
                        }
                        className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white dark:bg-[#E5B85C] dark:text-[#101827]"
                      >
                        Analyze
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Active Analyzed Game Report + Interactive Replay */}
          {activeDetail && (
            <div className={`grid gap-6 p-4 sm:p-5 lg:grid-cols-12 ${cardClass}`}>
              <div className="space-y-3 lg:col-span-5">
                <div className="mx-auto w-full trainer-stage-width">
                  <ChessBoard
                    fen={activeReplayFen}
                    orientation={activeDetail.playerColor}
                    interactive={false}
                    preferences={user.preferences}
                    lastMove={activeStep ? { from: activeStep.from, to: activeStep.to } : null}
                    lastMovedPieces={analyzerLastMovedPieces}
                    recommendedArrows={analyzerArrows}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={replayPly <= 0}
                    onClick={() => setReplayPly((p) => Math.max(0, p - 1))}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold disabled:opacity-40 dark:border-slate-700 dark:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" /> Prev
                  </button>
                  <span className="font-mono text-xs font-bold tabular-nums text-slate-700 dark:text-[#E5B85C]">
                    Ply {replayPly} / {activeDetail.moves.length}
                  </span>
                  <button
                    type="button"
                    disabled={replayPly >= activeDetail.moves.length}
                    onClick={() => setReplayPly((p) => Math.min(activeDetail.moves.length, p + 1))}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold disabled:opacity-40 dark:border-slate-700 dark:text-white"
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {activeStep && (
                  <div className={`space-y-1.5 p-3 text-xs ${subCardClass}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {activeStep.moveNumber}
                        {activeStep.side === 'w' ? '.' : '...'} {activeStep.san}
                      </span>
                      <span className={`font-bold ${CLS_BADGE[activeStep.classification]?.tone || ''}`}>
                        {CLS_BADGE[activeStep.classification]?.label || activeStep.classification}
                        {activeStep.cpLoss > 18 ? ` (-${(activeStep.cpLoss / 100).toFixed(1)})` : ''}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-[#AAB7C9]">{activeStep.comment}</p>
                    {activeStep.bestSan !== activeStep.san && (
                      <button
                        type="button"
                        onClick={() => {
                          setCoachFen(activeStep.fenBefore);
                          setCoachOpeningName(activeDetail.openingName);
                          setCoachMode('review_mistake');
                          setSubTab('coach');
                        }}
                        className="inline-flex items-center gap-1 pt-1 text-[11px] font-bold text-amber-600 hover:underline dark:text-[#E5B85C]"
                      >
                        <Bot className="h-3.5 w-3.5" /> Ask AI Coach why {activeStep.bestSan} was stronger
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                      {activeDetail.openingName}
                      {activeDetail.eco ? ` · ${activeDetail.eco}` : ''} · Result {activeDetail.result}
                    </p>
                    <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{activeDetail.title}</h3>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                      {activeDetail.playerAccuracy}%
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Your Accuracy</p>
                  </div>
                </div>

                {/* Phase Grades */}
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className={`p-2.5 ${subCardClass}`}>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Opening</p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {activeDetail.openingAccuracy}%
                    </p>
                  </div>
                  <div className={`p-2.5 ${subCardClass}`}>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Middlegame</p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {activeDetail.middlegameAccuracy}%
                    </p>
                  </div>
                  <div className={`p-2.5 ${subCardClass}`}>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Endgame</p>
                    <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {activeDetail.endgameAccuracy}%
                    </p>
                  </div>
                </div>

                {/* Evaluation Graph */}
                <div className={`h-40 p-3 ${subCardClass}`}>
                  <p className="mb-1 text-[11px] font-bold text-slate-600 dark:text-[#AAB7C9]">
                    Evaluation Advantage (Pawns, + White / - Black)
                  </p>
                  <ResponsiveContainer width="100%" height="84%">
                    <AreaChart data={evalCurveData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis dataKey="ply" tick={{ fontSize: 10 }} stroke="#94A3B8" />
                      <YAxis tick={{ fontSize: 10 }} stroke="#94A3B8" />
                      <Tooltip />
                      <Area type="monotone" dataKey="eval" stroke="#E5B85C" fill="#E5B85C" fillOpacity={0.28} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Key Turning Points */}
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Key Turning Points &amp; Mistake Breakdown
                  </p>
                  {activeDetail.keyMoments.length === 0 ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      Clean game — no critical mistakes or blunders detected!
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {activeDetail.keyMoments.map((km) => (
                        <button
                          key={km.ply}
                          type="button"
                          onClick={() => setReplayPly(km.ply)}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition hover:border-amber-400 ${subCardClass}`}
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              Move {km.moveNumber}
                              {km.side === 'w' ? '.' : '...'} {km.san}
                            </span>
                            <span className="mx-1.5 text-slate-400">·</span>
                            <span className="text-emerald-600 dark:text-emerald-400">Best: {km.bestSan}</span>
                            <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                              {km.explanation}
                            </p>
                          </div>
                          <span className={`shrink-0 font-bold ${CLS_BADGE[km.classification]?.tone || ''}`}>
                            {CLS_BADGE[km.classification]?.label || km.classification}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* AI Coach Debrief */}
                <div className={`space-y-2 p-3.5 ${subCardClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" /> AI Coach Post-Game Debrief
                    </span>
                    <button
                      type="button"
                      disabled={aiReviewBusy}
                      onClick={() => void handleRequestAiDebrief()}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-50 dark:bg-[#E5B85C] dark:text-[#101827]"
                    >
                      {aiReviewBusy ? 'Writing Review...' : activeDetail.aiFeedbackText ? 'Refresh AI Review' : 'Generate AI Review'}
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-[#E2E8F0]">
                    {activeDetail.aiFeedbackText || activeDetail.summaryText}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Saved Analyzed Games History */}
          {!isGuest && analyzerList && analyzerList.games.length > 0 && (
            <section className={`p-4 sm:p-5 ${cardClass}`}>
              <h3 className="mb-3 text-sm font-extrabold text-slate-900 dark:text-white">
                Analyzed Game Library ({analyzerList.stats.totalGames} games · {analyzerList.stats.avgAccuracy}% avg accuracy)
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {analyzerList.games.map((g) => (
                  <div
                    key={g.id}
                    className={`flex items-center justify-between gap-2 p-3 text-xs ${
                      activeDetail?.id === g.id
                        ? 'rounded-xl border-2 border-[#E5B85C] bg-[#E5B85C]/10'
                        : subCardClass
                    }`}
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        const det = await academyApi.getAnalyzedGameDetail(g.id);
                        setActiveDetail(det);
                        setReplayPly(0);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-bold text-slate-900 dark:text-white">{g.title}</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                        {g.playerAccuracy}% acc · {g.counts.blunder} blunders · {g.result}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete analyzed game"
                      onClick={async () => {
                        await academyApi.deleteAnalyzedGame(g.id);
                        const list = await academyApi.getAnalyzedGames();
                        setAnalyzerList(list);
                        if (activeDetail?.id === g.id) setActiveDetail(null);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ── SUB-TAB 3: WEEKLY PROGRESS REPORTS ── */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          {isGuest ? (
            <div className={`p-8 text-center ${cardClass}`}>
              <BarChart3 className="mx-auto h-10 w-10 text-amber-500" />
              <h2 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white">
                Weekly Progress Reports
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-[#AAB7C9]">
                Sign in to get weekly breakdowns of your puzzle accuracy, game analysis grades, improving skills, and weekly bonus rewards.
              </p>
              <button
                type="button"
                onClick={() => onRequireAuth('Sign in to unlock your Weekly Progress Reports!')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#E5B85C] px-5 text-xs font-bold text-[#101827]"
              >
                Sign In to View Reports
              </button>
            </div>
          ) : weeklyData ? (
            <>
              <section className={`space-y-5 p-4 sm:p-6 ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-[#AAB7C9]">
                      Week {weeklyData.currentReport.weekKey} · Since {weeklyData.currentReport.weekStart}
                    </p>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      Your Weekly Chess Report Card
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === 'weekly_claim'}
                    onClick={() => void handleClaimWeeklyBonus()}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
                      weeklyData.currentReport.claimedBonus
                        ? 'border border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[#E5B85C] text-[#101827] hover:brightness-105'
                    }`}
                  >
                    {weeklyData.currentReport.claimedBonus ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> Weekly Bonus Claimed (Refresh Snapshot)
                      </>
                    ) : (
                      <>
                        <Gift className="h-4 w-4" /> Claim Weekly Bonus (+{weeklyData.bonusXp} XP · +{weeklyData.bonusPoints} pts)
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: 'Puzzles Solved', val: `${weeklyData.currentReport.puzzlesSolved}`, sub: `${weeklyData.currentReport.puzzleAccuracy}% accuracy` },
                    { label: 'Games Analyzed', val: `${weeklyData.currentReport.gamesAnalyzed}`, sub: `${weeklyData.currentReport.avgGameAccuracy}% avg acc` },
                    { label: 'Path Lessons', val: `${weeklyData.currentReport.lessonsCompleted}`, sub: `${weeklyData.currentReport.goalCompletionPct}% weekly goals` },
                    { label: 'XP & Points', val: `+${weeklyData.currentReport.xpEarnedThisWeek} XP`, sub: `+${weeklyData.currentReport.pointsEarnedThisWeek} pts earned` },
                  ].map((m) => (
                    <div key={m.label} className={`p-3.5 ${subCardClass}`}>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{m.label}</p>
                      <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {m.val}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{m.sub}</p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <div className={`p-3.5 ${subCardClass}`}>
                    <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Award className="h-4 w-4" /> Strongest Skill
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                      {weeklyData.currentReport.strongestSkill?.label}
                    </p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                      Score {weeklyData.currentReport.strongestSkill?.score}/100
                    </p>
                  </div>
                  <div className={`p-3.5 ${subCardClass}`}>
                    <p className="flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400">
                      <TrendingUp className="h-4 w-4" /> Top Improving
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                      {weeklyData.currentReport.topImproving?.label}
                    </p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                      +{weeklyData.currentReport.topImproving?.weeklyDelta} this week
                    </p>
                  </div>
                  <div className={`p-3.5 ${subCardClass}`}>
                    <p className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                      <Target className="h-4 w-4" /> Biggest Opportunity
                    </p>
                    <p className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                      {weeklyData.currentReport.weakestSkill?.label}
                    </p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                      Score {weeklyData.currentReport.weakestSkill?.score}/100
                    </p>
                  </div>
                </div>

                <div className={`p-4 ${subCardClass}`}>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                    <Calendar className="h-4 w-4 text-amber-500" /> Recommended Focus for Next Week
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-[#E2E8F0]">
                    {weeklyData.currentReport.nextFocus.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono font-bold text-amber-600 dark:text-[#E5B85C]">0{idx + 1}.</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {weeklyData.pastReports.length > 0 && (
                <section className={`p-4 sm:p-5 ${cardClass}`}>
                  <h3 className="mb-3 text-sm font-extrabold text-slate-900 dark:text-white">
                    Saved Weekly Report Snapshots
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {weeklyData.pastReports.map((pr) => (
                      <div key={pr.weekKey} className={`p-3 text-xs ${subCardClass}`}>
                        <p className="font-mono font-bold text-slate-900 dark:text-white">{pr.weekKey}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                          Puzzles: {String(pr.summary.puzzlesSolved ?? 0)} · Games: {String(pr.summary.gamesAnalyzed ?? 0)}
                        </p>
                        <p className="mt-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {pr.claimedBonus ? 'Check-in completed' : 'Saved'}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : (
            <div className={`p-6 text-xs text-slate-500 ${cardClass}`}>Loading weekly report...</div>
          )}
        </div>
      )}

      {/* ── SUB-TAB 4: PERSONALIZED RECOMMENDATIONS ── */}
      {subTab === 'recommendations' && (
        <section className={`space-y-4 p-4 sm:p-6 ${cardClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Personalized Next Steps For You
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
                Generated dynamically from your skill ratings, game accuracy, spaced-repetition queue, and learning paths.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stats')}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
            >
              View Full Stats
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {(recsData?.items || []).map((item) => (
              <div
                key={item.key}
                className={`flex flex-col justify-between gap-3 p-4 ${
                  item.status === 'completed' ? 'opacity-65 ' : ''
                }${subCardClass}`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    <span>
                      {item.category} ·{' '}
                      <strong
                        className={
                          item.priority === 'high'
                            ? 'text-rose-600 dark:text-rose-400'
                            : item.priority === 'medium'
                              ? 'text-amber-600 dark:text-[#E5B85C]'
                              : ''
                        }
                      >
                        {item.priority === 'high' ? 'High Priority' : item.priority === 'medium' ? 'Recommended' : 'Suggested'}
                      </strong>
                    </span>
                    {!isGuest && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRecAction(item.key, 'completed')}
                          className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          {item.status === 'completed' ? 'Done' : 'Mark Done'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRecAction(item.key, 'dismissed')}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                        >
                          Hide
                        </button>
                      </div>
                    )}
                  </div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">{item.reason}</p>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (item.targetTab === 'coach' && item.targetSubTab === 'analyzer') {
                        setSubTab('analyzer');
                      } else {
                        onNavigate(item.targetTab, item.targetOpeningId);
                      }
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 text-xs font-bold text-[#101827] hover:brightness-105"
                  >
                    {item.actionLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
