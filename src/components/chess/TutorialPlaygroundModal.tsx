import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Flame,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Star,
  Target,
  Timer,
  Undo2,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import { playChessSound } from '../../chess/ranks.ts';
import {
  getTutorialLab,
  type TutorialDrillChallenge,
} from '../../chess/tutorialLabs.ts';
import {
  computeMasteryStars,
  formatTimer,
  type TutorialLocalStats,
} from '../../chess/tutorialProgress.ts';
import {
  InteractiveLessonBoard,
  type BoardPieceMap,
} from './InteractiveLessonBoard.tsx';
import type {
  BoardArrow,
  BoardPreferences,
  ColorSide,
  PointsSummary,
  TutorialLesson,
} from '../../chess/types.ts';

export type PlaygroundTab = 'learn' | 'drill' | 'quiz' | 'speedrun';

interface MixDrillEntry extends TutorialDrillChallenge {
  sourceTitle: string;
  sourceTutorialId: string;
}

interface TutorialPlaygroundModalProps {
  /** Single tutorial mode when provided; null/undefined when running a Practice Mix. */
  tutorial: TutorialLesson | null;
  /** Optional shuffled drill list when launched as a Quick Practice Mix. */
  mixDrills?: MixDrillEntry[] | null;
  initialTab?: PlaygroundTab;
  alreadyCompleted: boolean;
  localStats?: TutorialLocalStats;
  dailyBonusClaimedToday: boolean;
  preferences: BoardPreferences;
  soundEnabled: boolean;
  onClose: () => void;
  onPointsUpdated: (summary: PointsSummary, message?: string) => void;
  onTutorialCompleted: (tutorialId: string) => void;
  onDailyBonusClaimed: () => void;
  onWalkthroughFinished: (tutorialId: string) => void;
  onDrillSolved: (tutorialId: string, drillId: string, combo: number) => void;
  onSpeedRunFinished: (opts: {
    tutorialId: string | null;
    elapsedSec: number;
    accuracyPct: number;
    stars: number;
    drillsSolved: number;
    mode: 'mix' | 'speedrun';
  }) => void;
  onNextTutorial?: () => void;
  onShuffleMix?: () => void;
}

function fenToPieceMap(fen: string): BoardPieceMap {
  const map: BoardPieceMap = {};
  try {
    const g = new Chess(fen);
    const board = g.board();
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f];
        if (piece) {
          map[`${files[f]}${8 - r}`] = { type: piece.type, color: piece.color };
        }
      }
    }
  } catch {
    // ignore malformed fen
  }
  return map;
}

function normalizeSan(san: string): string {
  return san.replace(/[+#!?]+$/g, '').trim().toLowerCase();
}

function moveMatchesAccepted(
  accepted: string[],
  moveSan: string,
  from: string,
  to: string,
  promotion?: string
): boolean {
  const sanNorm = normalizeSan(moveSan);
  const uci = `${from}${to}${promotion || ''}`.toLowerCase();
  const uciBase = `${from}${to}`.toLowerCase();
  return accepted.some((a) => {
    const norm = normalizeSan(a);
    return norm === sanNorm || norm === uci || norm === uciBase;
  });
}

export const TutorialPlaygroundModal: React.FC<TutorialPlaygroundModalProps> = ({
  tutorial,
  mixDrills,
  initialTab = 'learn',
  alreadyCompleted,
  localStats,
  dailyBonusClaimedToday,
  preferences,
  soundEnabled: initialSound,
  onClose,
  onPointsUpdated,
  onTutorialCompleted,
  onDailyBonusClaimed,
  onWalkthroughFinished,
  onDrillSolved,
  onSpeedRunFinished,
  onNextTutorial,
  onShuffleMix,
}) => {
  const isMixMode = Boolean(mixDrills && mixDrills.length > 0 && !tutorial);
  const lab = useMemo(() => (tutorial ? getTutorialLab(tutorial) : null), [tutorial]);

  const activeDrills: MixDrillEntry[] = useMemo(() => {
    if (isMixMode && mixDrills) return mixDrills;
    if (!tutorial || !lab) return [];
    return lab.drills.map((d) => ({
      ...d,
      sourceTitle: tutorial.title,
      sourceTutorialId: tutorial.id,
    }));
  }, [isMixMode, mixDrills, tutorial, lab]);

  const [tab, setTab] = useState<PlaygroundTab>(isMixMode ? 'speedrun' : initialTab);
  const [soundOn, setSoundOn] = useState(initialSound);
  const [flipped, setFlipped] = useState(false);

  // Walkthrough state
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [sandboxMode, setSandboxMode] = useState(false);
  const [sandboxFen, setSandboxFen] = useState<string>(tutorial?.fen || 'start');
  const [sandboxHistory, setSandboxHistory] = useState<string[]>([]);
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);

  // Drill & Speed Run state
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillFen, setDrillFen] = useState<string>('');
  const [drillSolved, setDrillSolved] = useState(false);
  const [drillRevealed, setDrillRevealed] = useState(false);
  const [drillFeedback, setDrillFeedback] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [combo, setCombo] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [correctMoves, setCorrectMoves] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [solvedInSession, setSolvedInSession] = useState<string[]>([]);

  // Quiz state
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [quizPassedLocal, setQuizPassedLocal] = useState(alreadyCompleted);
  const [bonusIdx, setBonusIdx] = useState<number | null>(null);
  const [bonusFeedback, setBonusFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Timer & Speed Run / Mix summary
  const [elapsedSec, setElapsedSec] = useState(0);
  const [runDone, setRunDone] = useState(false);
  const [runResult, setRunResult] = useState<{
    stars: number;
    accuracyPct: number;
    elapsedSec: number;
    isNewBest: boolean;
    bonusAwarded: number;
  } | null>(null);
  const replyTimeoutRef = useRef<number | null>(null);

  // Reset drill board when drill index or mode changes
  const currentDrill = activeDrills[drillIdx] || null;
  const currentStep = lab?.steps[stepIdx] || null;

  useEffect(() => {
    setQuizPassedLocal(alreadyCompleted);
  }, [alreadyCompleted]);

  useEffect(() => {
    if (currentDrill) {
      setDrillFen(currentDrill.fen);
      setDrillSolved(false);
      setDrillRevealed(false);
      setDrillFeedback(null);
      setShowHint(false);
      setSelectedSq(null);
      setLastMove(null);
    }
  }, [currentDrill?.id, drillIdx, tab]);

  useEffect(() => {
    if (currentStep) {
      setSandboxFen(currentStep.fen);
      setSandboxHistory([]);
      setSelectedSq(null);
      setLastMove(null);
    }
  }, [currentStep?.fen, stepIdx, tab]);

  useEffect(() => {
    return () => {
      if (replyTimeoutRef.current) window.clearTimeout(replyTimeoutRef.current);
    };
  }, []);

  // Auto-play walkthrough
  useEffect(() => {
    if (tab !== 'learn' || !autoPlaying || !lab || sandboxMode) return;
    const id = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev + 1 >= lab.steps.length) {
          setAutoPlaying(false);
          if (tutorial) onWalkthroughFinished(tutorial.id);
          return prev;
        }
        return prev + 1;
      });
    }, 2600);
    return () => window.clearInterval(id);
  }, [tab, autoPlaying, lab, sandboxMode, tutorial, onWalkthroughFinished]);

  // Speed Run / Mix stopwatch
  useEffect(() => {
    if ((tab !== 'speedrun' && !isMixMode) || runDone) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [tab, isMixMode, runDone]);

  // Determine active board state
  const boardFen = useMemo(() => {
    if (tab === 'learn') return sandboxMode ? sandboxFen : currentStep?.fen || tutorial?.fen || '';
    if (tab === 'drill' || tab === 'speedrun') return drillFen || currentDrill?.fen || tutorial?.fen || '';
    return sandboxMode ? sandboxFen : tutorial?.fen || '';
  }, [tab, sandboxMode, sandboxFen, currentStep, drillFen, currentDrill, tutorial]);

  const baseOrientation: ColorSide = useMemo(() => {
    if ((tab === 'drill' || tab === 'speedrun') && currentDrill) return currentDrill.orientation;
    return lab?.orientation || 'w';
  }, [tab, currentDrill, lab]);

  const effectiveOrientation: ColorSide = flipped
    ? baseOrientation === 'w'
      ? 'b'
      : 'w'
    : baseOrientation;

  const pieceMap = useMemo(() => fenToPieceMap(boardFen), [boardFen]);

  const boardTurn: ColorSide = useMemo(() => {
    const parts = boardFen.split(' ');
    return parts[1] === 'b' ? 'b' : 'w';
  }, [boardFen]);

  const legalTargets = useMemo(() => {
    if (!selectedSq) return [];
    const canMove =
      sandboxMode || ((tab === 'drill' || tab === 'speedrun') && Boolean(currentDrill) && !drillSolved && !runDone);
    if (!canMove) return [];
    try {
      const g = new Chess(boardFen);
      const moves = g.moves({ square: selectedSq as never, verbose: true });
      return moves.map((m) => m.to);
    } catch {
      return [];
    }
  }, [selectedSq, sandboxMode, tab, currentDrill, drillSolved, runDone, boardFen]);

  const boardHighlights = useMemo(() => {
    if (sandboxMode) return { hl: [], danger: [], success: [], arrows: [] as BoardArrow[] };
    if (tab === 'learn' && currentStep) {
      return {
        hl: currentStep.highlightSquares || [],
        danger: currentStep.dangerSquares || [],
        success: currentStep.successSquares || [],
        arrows: currentStep.arrows || [],
      };
    }
    if ((tab === 'drill' || tab === 'speedrun') && currentDrill) {
      if (drillSolved || drillRevealed) {
        return {
          hl: currentDrill.highlightSquares || [],
          danger: [],
          success: lastMove ? [lastMove.from, lastMove.to] : [],
          arrows: currentDrill.arrows || [],
        };
      }
      if (showHint) {
        return {
          hl: currentDrill.highlightSquares || [],
          danger: [],
          success: [],
          arrows: currentDrill.arrows || [],
        };
      }
    }
    return { hl: [], danger: [], success: [], arrows: [] as BoardArrow[] };
  }, [sandboxMode, tab, currentStep, currentDrill, drillSolved, drillRevealed, showHint, lastMove]);

  const handleSquareClick = useCallback(
    (sq: string) => {
      const interactiveNow =
        sandboxMode ||
        ((tab === 'drill' || tab === 'speedrun') && Boolean(currentDrill) && !drillSolved && !runDone);
      if (!interactiveNow) return;
      if (pieceMap[sq]) {
        if (selectedSq === sq) {
          setSelectedSq(null);
        } else if (pieceMap[sq].color === boardTurn) {
          setSelectedSq(sq);
        } else {
          setSelectedSq(null);
        }
      } else {
        setSelectedSq(null);
      }
    },
    [sandboxMode, tab, currentDrill, drillSolved, runDone, pieceMap, selectedSq, boardTurn]
  );

  const handleAttemptMove = useCallback(
    (from: string, to: string) => {
      setSelectedSq(null);
      if (!boardFen) return;

      const game = new Chess();
      try {
        game.load(boardFen);
      } catch {
        return;
      }

      // Check pawn promotion automatically to Queen
      const piece = game.get(from as never);
      const isPromo = piece?.type === 'p' && ((piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1'));

      let moved;
      try {
        moved = game.move({ from, to, promotion: isPromo ? 'q' : undefined });
      } catch {
        return;
      }
      if (!moved) return;

      // Sandbox free play
      if (sandboxMode) {
        setSandboxHistory((h) => [...h, boardFen]);
        setSandboxFen(game.fen());
        setLastMove({ from, to });
        playChessSound(moved.captured ? 'capture' : moved.san.includes('+') ? 'check' : moved.san.startsWith('O-') ? 'castle' : 'move', soundOn);
        return;
      }

      // Drill / Speed Run grading
      if ((tab !== 'drill' && tab !== 'speedrun') || !currentDrill || drillSolved || runDone) return;

      setAttempts((a) => a + 1);
      const ok = moveMatchesAccepted(currentDrill.acceptedMoves, moved.san, from, to, moved.promotion);

      if (ok) {
        setCorrectMoves((c) => c + 1);
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setDrillFen(game.fen());
        setLastMove({ from, to });
        setDrillSolved(true);
        setSolvedInSession((prev) => (prev.includes(currentDrill.id) ? prev : [...prev, currentDrill.id]));
        playChessSound('success', soundOn);
        setDrillFeedback({
          kind: 'ok',
          text: `${moved.san}! ${currentDrill.explanation}`,
        });
        onDrillSolved(currentDrill.sourceTutorialId, currentDrill.id, nextCombo);

        if (currentDrill.replySan) {
          replyTimeoutRef.current = window.setTimeout(() => {
            try {
              const gReply = new Chess(game.fen());
              const r = gReply.move(currentDrill.replySan!);
              if (r) {
                setDrillFen(gReply.fen());
                setLastMove({ from: r.from, to: r.to });
                playChessSound(r.captured ? 'capture' : 'move', soundOn);
              }
            } catch {
              // ignore invalid optional reply
            }
          }, 550);
        }
      } else {
        setCombo(0);
        playChessSound('error', soundOn);
        setDrillFeedback({
          kind: 'err',
          text: `${moved.san} isn’t the key move here. Try again or tap Hint for a nudge!`,
        });
      }
    },
    [boardFen, sandboxMode, tab, currentDrill, drillSolved, runDone, soundOn, combo, onDrillSolved]
  );

  const handleRevealSolution = () => {
    if (!currentDrill || drillSolved) return;
    setHintsUsed((h) => h + 1);
    setCombo(0);
    try {
      const g = new Chess(currentDrill.fen);
      const m = g.move(currentDrill.solutionSan);
      if (m) {
        setDrillFen(g.fen());
        setLastMove({ from: m.from, to: m.to });
        setDrillRevealed(true);
        setDrillSolved(true);
        setDrillFeedback({
          kind: 'info',
          text: `Solution: ${currentDrill.solutionSan}. ${currentDrill.explanation}`,
        });
      }
    } catch {
      // ignore
    }
  };

  const handleResetDrill = () => {
    if (!currentDrill) return;
    if (replyTimeoutRef.current) window.clearTimeout(replyTimeoutRef.current);
    setDrillFen(currentDrill.fen);
    setDrillSolved(false);
    setDrillRevealed(false);
    setDrillFeedback(null);
    setSelectedSq(null);
    setLastMove(null);
  };

  const finishSpeedRun = async (finalCorrect: number, finalAttempts: number, finalDrillsSolved: number) => {
    const accuracyPct = finalAttempts > 0 ? Math.round((finalCorrect / finalAttempts) * 100) : 100;
    const stars = computeMasteryStars({
      accuracyPct,
      elapsedSec,
      hintsUsed,
      targetFastSec: Math.max(45, activeDrills.length * 22),
    });
    const isNewBest =
      !isMixMode &&
      Boolean(tutorial) &&
      (stars > (localStats?.bestStars ?? 0) ||
        localStats?.bestTimeSec === null ||
        localStats?.bestTimeSec === undefined ||
        elapsedSec < localStats.bestTimeSec);

    let bonusAwarded = 0;
    if (!dailyBonusClaimedToday && finalDrillsSolved >= 2 && accuracyPct >= 50) {
      try {
        const res = await academyApi.claimTutorialPracticeBonus({
          drillsCompleted: finalDrillsSolved,
          accuracyPct,
          mode: isMixMode ? 'mix' : 'speedrun',
        });
        if (res.awarded) {
          bonusAwarded = res.pointsAwarded;
          onPointsUpdated(res.summary, `Daily practice bonus! +${res.pointsAwarded} pts earned.`);
          onDailyBonusClaimed();
        }
      } catch {
        // non-blocking bonus check
      }
    }

    playChessSound('levelup', soundOn);
    setRunDone(true);
    setRunResult({
      stars,
      accuracyPct,
      elapsedSec,
      isNewBest,
      bonusAwarded,
    });
    onSpeedRunFinished({
      tutorialId: tutorial?.id || null,
      elapsedSec,
      accuracyPct,
      stars,
      drillsSolved: finalDrillsSolved,
      mode: isMixMode ? 'mix' : 'speedrun',
    });
  };

  const handleAdvanceDrill = () => {
    if (drillIdx + 1 < activeDrills.length) {
      setDrillIdx((i) => i + 1);
      return;
    }
    if (tab === 'speedrun' || isMixMode) {
      void finishSpeedRun(correctMoves, attempts, solvedInSession.length);
    } else {
      if (tutorial && lab && lab.drills.length > 0) {
        setTab('quiz');
      }
    }
  };

  const handleRestartSpeedRun = () => {
    setDrillIdx(0);
    setElapsedSec(0);
    setCombo(0);
    setAttempts(0);
    setCorrectMoves(0);
    setHintsUsed(0);
    setSolvedInSession([]);
    setRunDone(false);
    setRunResult(null);
    setDrillFeedback(null);
    setDrillSolved(false);
    setDrillRevealed(false);
  };

  const handleSubmitQuiz = async () => {
    if (!tutorial || !selectedAnswer) return;
    setQuizSubmitting(true);
    setQuizFeedback(null);
    try {
      const res = await academyApi.completeTutorial(tutorial.id, selectedAnswer);
      setQuizPassedLocal(true);
      onTutorialCompleted(tutorial.id);
      playChessSound('levelup', soundOn);
      onPointsUpdated(
        res.summary,
        res.awarded ? `Tutorial complete! +${res.pointsAwarded} pts earned.` : 'Tutorial reviewed.'
      );
      setQuizFeedback({
        kind: 'ok',
        text: res.awarded
          ? `Spot on! +${res.pointsAwarded} unlock points added to your balance.`
          : 'Correct! You already claimed the one-time reward for this tutorial — try Speed Run to chase 3 Mastery Stars!',
      });
    } catch (err) {
      playChessSound('error', soundOn);
      setQuizFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Not quite right — review the key rule and try again!',
      });
    } finally {
      setQuizSubmitting(false);
    }
  };

  const switchTab = (next: PlaygroundTab) => {
    setTab(next);
    setAutoPlaying(false);
    setSandboxMode(false);
    if (next === 'speedrun') {
      handleRestartSpeedRun();
    } else if (next === 'drill') {
      setDrillIdx(0);
      setDrillFeedback(null);
      setDrillSolved(false);
      setDrillRevealed(false);
    }
  };

  const liveAccuracy = attempts > 0 ? Math.round((correctMoves / attempts) * 100) : 100;
  const headerTitle = isMixMode ? 'Quick Practice Mix' : tutorial?.title || 'Tutorial';
  const headerMeta = isMixMode
    ? `${activeDrills.length} shuffled board challenges · Daily bonus ${dailyBonusClaimedToday ? 'claimed' : '+30 pts'}`
    : `${tutorial?.category} · ${tutorial?.difficulty} · +${tutorial?.rewardPoints} pts`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-2 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#2C3E57] dark:bg-[#141D2E]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5 dark:border-[#2C3E57]">
          <div className="min-w-0">
            <p className="text-xs font-medium text-amber-600 dark:text-[#E5B85C] truncate">
              {headerMeta}
            </p>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
              {headerTitle}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(tab === 'speedrun' || isMixMode) && !runDone && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                <Timer className="h-3.5 w-3.5 text-amber-500" />
                {formatTimer(elapsedSec)}
              </span>
            )}
            {combo >= 2 && (
              <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold text-amber-600 dark:text-[#E5B85C] tabular-nums">
                <Flame className="h-3.5 w-3.5" /> {combo}x
              </span>
            )}
            <button
              type="button"
              onClick={() => setSoundOn((s) => !s)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white"
              aria-label={soundOn ? 'Mute sound' : 'Enable sound'}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white"
              aria-label="Close tutorial"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher Tabs (single tutorial mode only) */}
        {!isMixMode && (
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-4 py-2 sm:px-5 dark:border-[#2C3E57] dark:bg-[#101827]/70">
            {(
              [
                { id: 'learn', label: 'Guided Lab', icon: BookOpen },
                { id: 'drill', label: `Board Drills (${activeDrills.length})`, icon: Target },
                { id: 'quiz', label: quizPassedLocal ? 'Quick Check ✓' : 'Quick Check', icon: Coins },
                { id: 'speedrun', label: 'Speed Run', icon: Zap },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#E5B85C] text-[#101827]'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Two-Zone Interactive Stage */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-4 sm:p-5 lg:grid-cols-[minmax(300px,430px)_1fr]">
          {/* Left Zone: Live Interactive Chessboard */}
          <div className="flex flex-col items-center gap-3">
            <div className="w-full max-w-[420px]">
              <InteractiveLessonBoard
                pieces={pieceMap}
                preferences={preferences}
                orientation={effectiveOrientation}
                selectedSquare={selectedSq}
                legalTargets={legalTargets}
                highlightSquares={boardHighlights.hl}
                dangerSquares={boardHighlights.danger}
                successSquares={boardHighlights.success}
                arrows={boardHighlights.arrows}
                lastMove={lastMove}
                interactive={
                  sandboxMode ||
                  ((tab === 'drill' || tab === 'speedrun') && Boolean(currentDrill) && !drillSolved && !runDone)
                }
                onSquareClick={handleSquareClick}
                onPieceMove={handleAttemptMove}
              />
            </div>

            {/* Compact Board Controls */}
            <div className="flex w-full max-w-[420px] flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-600 dark:text-[#AAB7C9]">
                {boardTurn === 'w' ? 'White to move' : 'Black to move'}
                {sandboxMode ? ' · Free Sandbox' : ''}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#AAB7C9] dark:hover:text-white"
                  title="Flip board perspective"
                >
                  <Compass className="h-3.5 w-3.5" /> Flip
                </button>
                {(tab === 'learn' || tab === 'quiz') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSandboxMode((prev) => {
                        const next = !prev;
                        if (next) {
                          setAutoPlaying(false);
                          setSandboxFen(tab === 'learn' && currentStep ? currentStep.fen : tutorial?.fen || '');
                          setSandboxHistory([]);
                          setLastMove(null);
                        }
                        return next;
                      });
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                      sandboxMode
                        ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-amber-700 dark:text-[#E5B85C]'
                        : 'border-slate-200 text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#AAB7C9]'
                    }`}
                  >
                    {sandboxMode ? 'Exit Sandbox' : 'Try Moves'}
                  </button>
                )}
                {sandboxMode && sandboxHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSandboxHistory((h) => {
                        const prev = h[h.length - 1];
                        if (prev) setSandboxFen(prev);
                        return h.slice(0, -1);
                      });
                      setLastMove(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#AAB7C9]"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                  </button>
                )}
                {sandboxMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setSandboxFen(tab === 'learn' && currentStep ? currentStep.fen : tutorial?.fen || '');
                      setSandboxHistory([]);
                      setLastMove(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#AAB7C9]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Zone: Control & Concept Deck */}
          <div className="flex flex-col justify-between gap-4">
            {/* TAB: LEARN */}
            {tab === 'learn' && lab && tutorial && (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9] tabular-nums">
                    Step {stepIdx + 1} of {lab.steps.length} · {currentStep?.label}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                    {currentStep?.caption}
                  </p>
                </div>

                {/* Step Progress Bar + Controls */}
                <div className="space-y-2.5">
                  <div className="flex gap-1.5">
                    {lab.steps.map((s, idx) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => {
                          setStepIdx(idx);
                          setSandboxMode(false);
                          setAutoPlaying(false);
                          if (idx === lab.steps.length - 1) onWalkthroughFinished(tutorial.id);
                        }}
                        className={`h-2 flex-1 rounded-full transition-colors ${
                          idx === stepIdx
                            ? 'bg-[#E5B85C]'
                            : idx < stepIdx
                              ? 'bg-emerald-500/70'
                              : 'bg-slate-200 dark:bg-[#2C3E57]'
                        }`}
                        aria-label={`Go to step ${idx + 1}: ${s.label}`}
                      />
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={stepIdx === 0}
                      onClick={() => {
                        setStepIdx((i) => Math.max(0, i - 1));
                        setAutoPlaying(false);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] disabled:opacity-40 dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Prev
                    </button>
                    {lab.steps.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSandboxMode(false);
                          setAutoPlaying((a) => !a);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                      >
                        {autoPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        {autoPlaying ? 'Pause' : 'Auto-Play'}
                      </button>
                    )}
                    {stepIdx + 1 < lab.steps.length ? (
                      <button
                        type="button"
                        onClick={() => {
                          const next = stepIdx + 1;
                          setStepIdx(next);
                          setAutoPlaying(false);
                          if (next === lab.steps.length - 1) onWalkthroughFinished(tutorial.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
                      >
                        Next Step <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onWalkthroughFinished(tutorial.id);
                          switchTab(activeDrills.length > 0 ? 'drill' : 'quiz');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        {activeDrills.length > 0 ? 'Start Board Drills' : 'Take Quick Check'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Key Rule & Golden Takeaways */}
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 dark:bg-[#E5B85C]/10">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-[#E5B85C]">
                    Key Principle
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-900 dark:text-[#F8FAFC]">
                    {lab.keyRule}
                  </p>
                </div>

                <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-[#2C3E57]">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Remember These Takeaways
                  </p>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                    {lab.takeaways.map((tip) => (
                      <li key={tip} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* TAB: DRILL or SPEEDRUN / MIX */}
            {(tab === 'drill' || tab === 'speedrun') && (
              <div className="space-y-4">
                {runDone && runResult ? (
                  <div className="space-y-4 rounded-xl border border-amber-500/35 bg-amber-500/5 p-5 text-center dark:bg-[#E5B85C]/10">
                    <div className="mx-auto flex items-center justify-center gap-1.5">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-8 w-8 transition-transform ${
                            s <= runResult.stars
                              ? 'fill-amber-400 text-amber-400 scale-105'
                              : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                    <div>
                      <h4 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {runResult.stars === 3
                          ? 'Flawless Mastery!'
                          : runResult.stars === 2
                            ? 'Sharp Tactics!'
                            : 'Solid Run!'}
                      </h4>
                      <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">
                        {runResult.isNewBest ? 'New personal best recorded!' : 'Beat your time with 0 hints to lock in 3 stars.'}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white py-3 dark:divide-[#2C3E57] dark:border-[#2C3E57] dark:bg-[#101827]">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Time</p>
                        <p className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] tabular-nums">
                          {formatTimer(runResult.elapsedSec)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Accuracy</p>
                        <p className="text-base font-bold text-emerald-600 dark:text-[#22C55E] tabular-nums">
                          {runResult.accuracyPct}%
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Bonus</p>
                        <p className="text-base font-bold text-amber-600 dark:text-[#E5B85C] tabular-nums">
                          {runResult.bonusAwarded > 0 ? `+${runResult.bonusAwarded} pts` : dailyBonusClaimedToday ? 'Claimed' : '—'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleRestartSpeedRun}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Beat Your Best
                      </button>
                      {onShuffleMix && (
                        <button
                          type="button"
                          onClick={onShuffleMix}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                        >
                          <Shuffle className="h-3.5 w-3.5" /> Shuffle New Mix
                        </button>
                      )}
                      {onNextTutorial && !isMixMode && (
                        <button
                          type="button"
                          onClick={onNextTutorial}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
                        >
                          Next Tutorial <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : activeDrills.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 dark:border-[#2C3E57] dark:bg-[#101827] dark:text-[#AAB7C9]">
                    <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      No preset board drills on this custom lesson yet.
                    </p>
                    <p className="mt-1 text-xs">
                      Use the Guided Lab sandbox to explore moves freely, then complete the Quick Check to earn your points!
                    </p>
                    <button
                      type="button"
                      onClick={() => switchTab('quiz')}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827]"
                    >
                      Go to Quick Check <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : currentDrill ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                      <span className="font-semibold uppercase tracking-wide tabular-nums">
                        {isMixMode || tab === 'speedrun' ? 'Speed Run' : 'Board Drill'} {drillIdx + 1} / {activeDrills.length}
                      </span>
                      <span className="tabular-nums">
                        Accuracy {liveAccuracy}% · Combo {combo}x
                      </span>
                    </div>

                    <div>
                      {isMixMode && (
                        <p className="text-[11px] font-medium text-amber-600 dark:text-[#E5B85C]">
                          {currentDrill.sourceTitle}
                        </p>
                      )}
                      <h4 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {currentDrill.title}
                      </h4>
                      <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                        {currentDrill.prompt}
                      </p>
                      <p className="mt-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                        Click or drag the {currentDrill.orientation === 'w' ? 'White' : 'Black'} piece right on the board to make your move.
                      </p>
                    </div>

                    {showHint && !drillSolved && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-[#E5B85C]">
                        <span className="font-semibold">Hint:</span> {currentDrill.hint}
                      </div>
                    )}

                    {drillFeedback && (
                      <div
                        className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium leading-relaxed ${
                          drillFeedback.kind === 'ok'
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-[#4ADE80]'
                            : drillFeedback.kind === 'err'
                              ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-[#FCA5A5]'
                              : 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300'
                        }`}
                      >
                        {drillFeedback.kind === 'ok' ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        ) : drillFeedback.kind === 'err' ? (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        ) : (
                          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
                        )}
                        <span>{drillFeedback.text}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {!drillSolved ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (!showHint) {
                                setHintsUsed((h) => h + 1);
                                setShowHint(true);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                          >
                            <Lightbulb className="h-3.5 w-3.5 text-amber-500" /> Hint
                          </button>
                          <button
                            type="button"
                            onClick={handleRevealSolution}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:border-slate-400 dark:border-[#2C3E57] dark:text-[#AAB7C9]"
                          >
                            Show Move
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={handleResetDrill}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Retry
                          </button>
                          <button
                            type="button"
                            onClick={handleAdvanceDrill}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
                          >
                            {drillIdx + 1 < activeDrills.length
                              ? 'Next Drill'
                              : tab === 'speedrun' || isMixMode
                                ? 'Finish & Score Run'
                                : 'Take Quick Check'}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    {/* Progress Dots */}
                    <div className="flex gap-1.5 pt-2">
                      {activeDrills.map((d, idx) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            if (tab !== 'speedrun' && !isMixMode) setDrillIdx(idx);
                          }}
                          className={`h-2 flex-1 rounded-full transition-colors ${
                            solvedInSession.includes(d.id)
                              ? 'bg-emerald-500'
                              : idx === drillIdx
                                ? 'bg-[#E5B85C]'
                                : 'bg-slate-200 dark:bg-[#2C3E57]'
                          }`}
                          aria-label={`Drill ${idx + 1}: ${d.title}`}
                        />
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            )}

            {/* TAB: QUICK CHECK QUIZ */}
            {tab === 'quiz' && tutorial && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                    Unlock Reward Quiz
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-[#E5B85C] tabular-nums">
                    <Coins className="h-3.5 w-3.5" />
                    {quizPassedLocal ? 'Reward Claimed' : `+${tutorial.rewardPoints} pts`}
                  </span>
                </div>

                <h4 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {tutorial.quizQuestion}
                </h4>

                <div className="grid grid-cols-1 gap-2">
                  {tutorial.quizOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setSelectedAnswer(opt);
                        setQuizFeedback(null);
                      }}
                      className={`rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                        selectedAnswer === opt
                          ? 'border-[#E5B85C] bg-[#E5B85C]/15 font-semibold text-slate-900 dark:text-[#F8FAFC]'
                          : 'border-slate-200 text-slate-700 hover:border-slate-400 dark:border-[#2C3E57] dark:text-[#AAB7C9] dark:hover:text-white'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>

                {quizFeedback && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium leading-relaxed ${
                      quizFeedback.kind === 'ok'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-[#4ADE80]'
                        : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-[#FCA5A5]'
                    }`}
                  >
                    {quizFeedback.kind === 'ok' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <span>{quizFeedback.text}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!selectedAnswer || quizSubmitting}
                    onClick={() => void handleSubmitQuiz()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f] disabled:opacity-50"
                  >
                    <Award className="h-3.5 w-3.5" />
                    {quizSubmitting ? 'Checking...' : quizPassedLocal ? 'Verify Answer' : `Check & Claim +${tutorial.rewardPoints} pts`}
                  </button>

                  {quizPassedLocal && activeDrills.length > 0 && (
                    <button
                      type="button"
                      onClick={() => switchTab('speedrun')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#F8FAFC]"
                    >
                      <Zap className="h-3.5 w-3.5 text-amber-500" /> Chase 3 Stars
                    </button>
                  )}
                </div>

                {/* Bonus Warmup Question for Replays */}
                {lab && lab.bonusQuizzes.length > 0 && (
                  <div className="space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-[#2C3E57]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                      Bonus Brain Teaser
                    </p>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {lab.bonusQuizzes[0].question}
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {lab.bonusQuizzes[0].options.map((opt, idx) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setBonusIdx(idx);
                            const right = opt === lab.bonusQuizzes[0].answer;
                            playChessSound(right ? 'success' : 'error', soundOn);
                            setBonusFeedback({
                              kind: right ? 'ok' : 'err',
                              text: right
                                ? `Nice! ${lab.bonusQuizzes[0].explanation}`
                                : 'Close — think about the core rule and pick another!',
                            });
                          }}
                          className={`rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                            bonusIdx === idx
                              ? opt === lab.bonusQuizzes[0].answer
                                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-[#4ADE80]'
                                : 'border-red-500 bg-red-500/10 text-red-700 dark:text-[#FCA5A5]'
                              : 'border-slate-200 text-slate-600 hover:border-slate-400 dark:border-[#2C3E57] dark:text-[#AAB7C9]'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                    {bonusFeedback && (
                      <p
                        className={`text-xs ${
                          bonusFeedback.kind === 'ok'
                            ? 'text-emerald-700 dark:text-[#4ADE80]'
                            : 'text-red-600 dark:text-[#FCA5A5]'
                        }`}
                      >
                        {bonusFeedback.text}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Footer Strip with Personal Best / Next Tutorial */}
            {!isMixMode && tutorial && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-[#2C3E57] dark:text-[#AAB7C9]">
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          s <= (localStats?.bestStars || 0)
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    ))}
                  </span>
                  {localStats?.bestTimeSec != null && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> Best {formatTimer(localStats.bestTimeSec)}
                    </span>
                  )}
                  {(localStats?.playCount || 0) > 0 && (
                    <span>Played {localStats?.playCount}×</span>
                  )}
                </div>
                {onNextTutorial && (
                  <button
                    type="button"
                    onClick={onNextTutorial}
                    className="inline-flex items-center gap-1 font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]"
                  >
                    Next Tutorial <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
