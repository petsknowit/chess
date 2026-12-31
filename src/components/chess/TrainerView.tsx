import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Download,
  EyeOff,
  Flame,
  Layers,
  Lightbulb,
  Lock,
  Palette,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Target,
  XCircle,
  Zap,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { EvalBar } from './EvalBar.tsx';
import { PuzzleRushPanel } from './PuzzleRushPanel.tsx';
import { BlindfoldTrainer } from './BlindfoldTrainer.tsx';
import { RepertoireTrainer } from './RepertoireTrainer.tsx';
import { GuidedSessionPanel } from './GuidedSessionPanel.tsx';
import { FeatureLockGate } from './FeatureLockGate.tsx';
import { TrapGauntletPanel } from './TrapGauntletPanel.tsx';
import { EndgameMasteryPanel } from './EndgameMasteryPanel.tsx';
import { OpeningMatchmakerPanel } from './OpeningMatchmakerPanel.tsx';
import { RepertoireAuditPanel } from './RepertoireAuditPanel.tsx';
import { StrategyFlashcardsPanel } from './StrategyFlashcardsPanel.tsx';
import { RepertoireExportPanel } from './RepertoireExportPanel.tsx';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';
import { academyApi } from '../../lib/api.ts';
import { getTodayDailyChallenge } from '../../chess/openings.ts';
import { playChessSound } from '../../chess/ranks.ts';
import {
  buildMoveArrow,
  computeRefutation,
  evaluatePositionSimple,
  type RefutationResult,
} from '../../chess/trainingHelpers.ts';
import type { AcademyUser, BoardArrow, Opening, ReviewItem, TrainingPlatformConfig } from '../../chess/types.ts';

interface TrainerViewProps {
  user: AcademyUser;
  openings: Opening[];
  trainingConfig?: TrainingPlatformConfig;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
  onOpenOpening?: (openingId: string) => void;
}

type TrainerTab =
  | 'daily'
  | 'review'
  | 'rush'
  | 'repertoire'
  | 'blindfold'
  | 'middlegame'
  | 'endgame'
  | 'checkmate'
  | 'trap_gauntlet'
  | 'endgame_mastery'
  | 'opening_matchmaker'
  | 'repertoire_audit'
  | 'strategy_flashcards'
  | 'repertoire_export';

interface DrillExercise {
  id: string;
  trainer_type: string;
  title: string;
  difficulty: string;
  fen: string;
  solutionMoves: string[];
  blunder_san?: string;
  mate_in?: number | null;
  hint: string;
  explanation: string;
}

export const TrainerView: React.FC<TrainerViewProps> = ({
  user,
  openings,
  trainingConfig,
  onUpdateUser,
  onOpenOpening,
}) => {
  const { isUnlocked } = useFeatureUnlocks();
  const daily = useMemo(() => getTodayDailyChallenge(), []);
  const todayIso = new Date().toISOString().slice(0, 10);
  const dailyDone = user.dailyChallengeDoneDate === todayIso;

  const { appearanceMode, activeBoardTheme, openThemeModal } = useAppearance();
  const [tab, setTab] = useState<TrainerTab>('daily');
  const [guidedOpen, setGuidedOpen] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showThreats, setShowThreats] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [refutation, setRefutation] = useState<RefutationResult | null>(null);
  const [showRefutationBoard, setShowRefutationBoard] = useState(false);
  const [activeReviewIdx, setActiveReviewIdx] = useState(0);

  const [allExercises, setAllExercises] = useState<DrillExercise[]>([]);
  const [loadingDrills, setLoadingDrills] = useState(false);
  const [drillIdx, setDrillIdx] = useState(0);
  const [attemptsOnDrill, setAttemptsOnDrill] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadingDrills(true);
    academyApi
      .getStudioTrainers()
      .then((res) => {
        if (!active) return;
        const parsed: DrillExercise[] = (res.exercises || []).map((row) => {
          let moves: string[] = [];
          try {
            const raw = row.solution_moves_json;
            moves = typeof raw === 'string' ? (JSON.parse(raw) as string[]) : Array.isArray(raw) ? (raw as string[]) : [];
          } catch {
            moves = [];
          }
          return {
            id: String(row.id || ''),
            trainer_type: String(row.trainer_type || 'middlegame'),
            title: String(row.title || 'Chess Exercise'),
            difficulty: String(row.difficulty || 'Beginner'),
            fen: String(row.fen || new Chess().fen()),
            solutionMoves: moves,
            blunder_san: row.blunder_san ? String(row.blunder_san) : undefined,
            mate_in: typeof row.mate_in === 'number' ? row.mate_in : null,
            hint: String(row.hint || 'Look for forcing checks, captures, and threats.'),
            explanation: String(row.explanation || ''),
          };
        });
        setAllExercises(parsed);
      })
      .catch(() => {
        // leave empty cleanly
      })
      .finally(() => {
        if (active) setLoadingDrills(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredDrills = useMemo(() => {
    if (tab === 'middlegame') return allExercises.filter((e) => e.trainer_type === 'middlegame' || e.trainer_type === 'strategy');
    if (tab === 'endgame') return allExercises.filter((e) => e.trainer_type === 'endgame');
    if (tab === 'checkmate') return allExercises.filter((e) => e.trainer_type === 'checkmate' || e.trainer_type === 'blunder');
    return [];
  }, [allExercises, tab]);

  const activeDrill = filteredDrills[drillIdx % Math.max(1, filteredDrills.length)] || null;
  const completedIds = useMemo(() => new Set(user.trainerStats?.completedIds || []), [user.trainerStats]);

  const dueQueue = useMemo(
    () => user.reviewQueue.filter((item) => new Date(item.dueAt).getTime() <= Date.now()),
    [user.reviewQueue]
  );
  const activeReview: ReviewItem | null = dueQueue[activeReviewIdx] || dueQueue[0] || null;
  const blunderReviewCount = useMemo(
    () => dueQueue.filter((r) => r.source === 'blunder').length,
    [dueQueue]
  );

  const totalAttempts = user.challengeStats.correct + user.challengeStats.incorrect;
  const accuracy = totalAttempts > 0 ? Math.round((user.challengeStats.correct / totalAttempts) * 100) : 0;

  const baseBoardFen =
    tab === 'daily'
      ? daily.fen
      : tab === 'review'
        ? activeReview?.fen || new Chess().fen()
        : activeDrill?.fen || new Chess().fen();

  const boardFen = showRefutationBoard && refutation ? refutation.afterWrongFen : baseBoardFen;

  const expectedSan =
    tab === 'daily'
      ? daily.expectedSan
      : tab === 'review'
        ? activeReview?.expectedSan || ''
        : activeDrill?.solutionMoves[0] || '';

  const liveEvalCp = useMemo(() => evaluatePositionSimple(boardFen), [boardFen]);

  const orientation = useMemo(() => {
    try {
      return new Chess(baseBoardFen).turn();
    } catch {
      return 'w' as const;
    }
  }, [baseBoardFen]);

  const activeArrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (showRefutationBoard && refutation) {
      out.push(refutation.arrow);
    } else if (showHint && expectedSan) {
      const arr = buildMoveArrow(baseBoardFen, expectedSan, '#38BDF8');
      if (arr) out.push(arr);
    }
    return out;
  }, [showRefutationBoard, refutation, showHint, expectedSan, baseBoardFen]);

  const clearAttemptFeedback = () => {
    setFeedback(null);
    setRefutation(null);
    setShowRefutationBoard(false);
    setShowHint(false);
  };

  const recordWrongMove = (fenForRef: string, playedSan: string, msg: string) => {
    playChessSound('error', user.preferences.soundEnabled);
    const ref = computeRefutation(fenForRef, playedSan);
    setRefutation(ref);
    setShowRefutationBoard(false);
    setFeedback({ ok: false, text: msg });
    onUpdateUser((prev) => ({
      ...prev,
      challengeStats: {
        correct: prev.challengeStats.correct,
        incorrect: prev.challengeStats.incorrect + 1,
        totalMs: prev.challengeStats.totalMs + 5000,
      },
    }));
  };

  const handleDailyMove = (from: string, to: string, promotion?: string): boolean => {
    const c = new Chess(daily.fen);
    try {
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      if (m.san === daily.expectedSan) {
        playChessSound('success', user.preferences.soundEnabled);
        setRefutation(null);
        setShowRefutationBoard(false);
        setFeedback({ ok: true, text: `Correct! ${daily.explanation}` });
        if (!dailyDone) {
          onUpdateUser(
            (prev) => ({
              ...prev,
              dailyChallengeDoneDate: todayIso,
              challengeStats: {
                correct: prev.challengeStats.correct + 1,
                incorrect: prev.challengeStats.incorrect,
                totalMs: prev.challengeStats.totalMs + 4000,
              },
            }),
            75
          );
        }
        return true;
      }
      recordWrongMove(daily.fen, m.san, `You played ${m.san}. Try again or tap "Why not?" to see the reply.`);
      return false;
    } catch {
      return false;
    }
  };

  const handleReviewMove = (from: string, to: string, promotion?: string): boolean => {
    if (!activeReview) return false;
    const c = new Chess(activeReview.fen);
    try {
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const norm = (s: string) => s.replace(/[+#!?]/g, '');
      const isCorrect = m.san === activeReview.expectedSan || norm(m.san) === norm(activeReview.expectedSan);

      if (isCorrect) {
        playChessSound('success', user.preferences.soundEnabled);
        setRefutation(null);
        setShowRefutationBoard(false);
        setFeedback({ ok: true, text: `Great recall! ${m.san} rescheduled via spaced repetition.` });
        onUpdateUser((prev) => {
          const updatedQueue = prev.reviewQueue.map((item) => {
            if (item.id !== activeReview.id) return item;
            const reps = item.repetitions + 1;
            const intervalDays =
              reps === 1 ? 1 : reps === 2 ? 3 : Math.max(4, Math.round(item.intervalDays * item.easeFactor));
            const easeFactor = Math.min(3.0, item.easeFactor + 0.08);
            const dueAt = new Date(Date.now() + intervalDays * 86400000).toISOString();
            return { ...item, repetitions: reps, intervalDays, easeFactor, dueAt };
          });
          const curMastery = prev.mastery[activeReview.openingId];
          const updatedMastery = curMastery
            ? { ...prev.mastery, [activeReview.openingId]: { ...curMastery, reviewCount: curMastery.reviewCount + 1 } }
            : prev.mastery;
          return { ...prev, reviewQueue: updatedQueue, mastery: updatedMastery };
        }, 35);
        setActiveReviewIdx(0);
        setShowHint(false);
        return true;
      }

      playChessSound('error', user.preferences.soundEnabled);
      setRefutation(computeRefutation(activeReview.fen, m.san));
      setShowRefutationBoard(false);
      setFeedback({ ok: false, text: `Played ${m.san}. Review stays due today for reinforcement.` });
      onUpdateUser((prev) => ({
        ...prev,
        reviewQueue: prev.reviewQueue.map((item) =>
          item.id === activeReview.id
            ? { ...item, repetitions: 0, intervalDays: 1, lapses: item.lapses + 1, easeFactor: Math.max(1.3, item.easeFactor - 0.15) }
            : item
        ),
      }));
      return false;
    } catch {
      return false;
    }
  };

  const handleDrillMove = (from: string, to: string, promotion?: string): boolean => {
    if (!activeDrill) return false;
    const expected = activeDrill.solutionMoves[0];
    if (!expected) return false;
    const c = new Chess(activeDrill.fen);
    try {
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const normalize = (s: string) => s.replace(/[+#!?]/g, '');
      const ok = m.san === expected || normalize(m.san) === normalize(expected);

      if (ok) {
        playChessSound('success', user.preferences.soundEnabled);
        setRefutation(null);
        setShowRefutationBoard(false);
        setFeedback({ ok: true, text: `Solved with ${m.san}! ${activeDrill.explanation}` });
        const alreadySolved = completedIds.has(activeDrill.id);
        onUpdateUser(
          (prev) => {
            const st = prev.trainerStats || {
              attempted: 0,
              solved: 0,
              middlegameSolved: 0,
              endgameSolved: 0,
              checkmateSolved: 0,
              completedIds: [],
            };
            const nextDone = alreadySolved ? st.completedIds : [...st.completedIds, activeDrill.id];
            return {
              ...prev,
              challengeStats: {
                correct: prev.challengeStats.correct + 1,
                incorrect: prev.challengeStats.incorrect,
                totalMs: prev.challengeStats.totalMs + 4500,
              },
              trainerStats: {
                attempted: st.attempted + 1,
                solved: alreadySolved ? st.solved : st.solved + 1,
                middlegameSolved:
                  !alreadySolved && (activeDrill.trainer_type === 'middlegame' || activeDrill.trainer_type === 'strategy')
                    ? st.middlegameSolved + 1
                    : st.middlegameSolved,
                endgameSolved:
                  !alreadySolved && activeDrill.trainer_type === 'endgame' ? st.endgameSolved + 1 : st.endgameSolved,
                checkmateSolved:
                  !alreadySolved && (activeDrill.trainer_type === 'checkmate' || activeDrill.trainer_type === 'blunder')
                    ? st.checkmateSolved + 1
                    : st.checkmateSolved,
                completedIds: nextDone,
              },
            };
          },
          alreadySolved ? 0 : 45
        );
        return true;
      }

      const nextAttempts = attemptsOnDrill + 1;
      setAttemptsOnDrill(nextAttempts);
      if (nextAttempts >= 2) setShowHint(true);
      recordWrongMove(
        activeDrill.fen,
        m.san,
        `${m.san} isn't the strongest move here. ${nextAttempts >= 2 ? 'Hint arrow unlocked!' : 'Tap "Why not?" to see the reply.'}`
      );
      return false;
    } catch {
      return false;
    }
  };

  const showMiddlegame = trainingConfig ? trainingConfig.gameModes.middlegame : true;
  const showEndgame = trainingConfig ? trainingConfig.gameModes.endgame : true;

  const tabs: { id: TrainerTab; label: string; icon: typeof Flame; featureId?: string }[] = [
    { id: 'daily', label: 'Daily', icon: Flame },
    { id: 'review', label: `Review (${dueQueue.length})`, icon: RefreshCw },
    { id: 'rush', label: 'Rush', icon: Zap },
    { id: 'repertoire', label: 'Repertoire', icon: BookOpen },
    { id: 'blindfold', label: 'Blindfold', icon: EyeOff },
    ...(showMiddlegame ? [{ id: 'middlegame' as const, label: 'Middlegame', icon: Swords }] : []),
    ...(showEndgame ? [{ id: 'endgame' as const, label: 'Endgame', icon: Crown }] : []),
    { id: 'checkmate', label: 'Mate & Blunders', icon: ShieldAlert },
    { id: 'trap_gauntlet', label: 'Trap Gauntlet', icon: AlertTriangle, featureId: 'trap_gauntlet' },
    { id: 'endgame_mastery', label: 'Endgame Lab', icon: Crown, featureId: 'endgame_mastery' },
    { id: 'opening_matchmaker', label: 'Matchmaker', icon: Compass, featureId: 'opening_matchmaker' },
    { id: 'repertoire_audit', label: 'Gap Checker', icon: ShieldCheck, featureId: 'repertoire_audit' },
    { id: 'strategy_flashcards', label: 'Flashcards', icon: Layers, featureId: 'strategy_flashcards' },
    { id: 'repertoire_export', label: 'Export Pack', icon: Download, featureId: 'repertoire_export' },
  ];

  const switchTab = (next: TrainerTab) => {
    setGuidedOpen(false);
    setTab(next);
    setDrillIdx(0);
    setAttemptsOnDrill(0);
    clearAttemptFeedback();
  };

  const isBoardTab =
    tab === 'daily' || tab === 'review' || tab === 'middlegame' || tab === 'endgame' || tab === 'checkmate';

  return (
    <div className="space-y-4">
      {/* Compact Header + 10-Min Guided Session CTA */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-[#F8FAFC]">
              Training Studio
            </h1>
            <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
              Right-click drag on any board to draw arrows · {accuracy}% accuracy · {dueQueue.length} due
              {blunderReviewCount > 0 ? ` (${blunderReviewCount} game mistakes)` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setGuidedOpen((v) => !v)}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:bg-[#d8ab4e] whitespace-nowrap shrink-0"
        >
          <Clock className="h-3.5 w-3.5" />
          {guidedOpen ? 'Exit 10-Min Session' : 'Start 10-Min Daily Session'}
        </button>
      </div>

      {/* Horizontal scrollable tab strip on mobile */}
      <div className="no-scrollbar flex overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {tabs.map(({ id, label, icon: Icon, featureId }) => {
          const locked = featureId ? !isUnlocked(featureId) : false;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition ${
                !guidedOpen && tab === id
                  ? 'bg-[#E5B85C] text-[#101827]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
              {locked && <Lock className="h-3 w-3 opacity-65" />}
            </button>
          );
        })}
      </div>

      {guidedOpen ? (
        <GuidedSessionPanel
          user={user}
          openings={openings}
          exercises={allExercises}
          onClose={() => setGuidedOpen(false)}
          onUpdateUser={onUpdateUser}
        />
      ) : tab === 'rush' ? (
        <PuzzleRushPanel
          user={user}
          openings={openings}
          exercises={allExercises}
          onUpdateUser={onUpdateUser}
        />
      ) : tab === 'repertoire' ? (
        <RepertoireTrainer user={user} openings={openings} onUpdateUser={onUpdateUser} />
      ) : tab === 'blindfold' ? (
        <BlindfoldTrainer user={user} exercises={allExercises} onUpdateUser={onUpdateUser} />
      ) : tab === 'trap_gauntlet' ? (
        <FeatureLockGate featureId="trap_gauntlet">
          <TrapGauntletPanel user={user} openings={openings} onUpdateUser={onUpdateUser} />
        </FeatureLockGate>
      ) : tab === 'endgame_mastery' ? (
        <FeatureLockGate featureId="endgame_mastery">
          <EndgameMasteryPanel user={user} onUpdateUser={onUpdateUser} />
        </FeatureLockGate>
      ) : tab === 'opening_matchmaker' ? (
        <FeatureLockGate featureId="opening_matchmaker">
          <OpeningMatchmakerPanel
            user={user}
            openings={openings}
            onUpdateUser={onUpdateUser}
            onOpenOpening={onOpenOpening}
          />
        </FeatureLockGate>
      ) : tab === 'repertoire_audit' ? (
        <FeatureLockGate featureId="repertoire_audit">
          <RepertoireAuditPanel user={user} openings={openings} onUpdateUser={onUpdateUser} />
        </FeatureLockGate>
      ) : tab === 'strategy_flashcards' ? (
        <FeatureLockGate featureId="strategy_flashcards">
          <StrategyFlashcardsPanel openings={openings} />
        </FeatureLockGate>
      ) : tab === 'repertoire_export' ? (
        <FeatureLockGate featureId="repertoire_export">
          <RepertoireExportPanel user={user} openings={openings} />
        </FeatureLockGate>
      ) : isBoardTab ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* Mobile-First Board + EvalBar */}
          <div className="mx-auto flex w-full min-w-0 trainer-stage-width gap-2 lg:col-span-6 lg:mx-0">
            <EvalBar evalCp={liveEvalCp} orientation={orientation} variant="vertical" className="hidden sm:flex" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <EvalBar evalCp={liveEvalCp} orientation={orientation} variant="horizontal" className="sm:hidden" />
              <ChessBoard
                fen={boardFen}
                orientation={orientation}
                interactive={
                  showRefutationBoard
                    ? false
                    : tab === 'daily'
                      ? true
                      : tab === 'review'
                        ? Boolean(activeReview)
                        : Boolean(activeDrill)
                }
                onMove={
                  tab === 'daily'
                    ? handleDailyMove
                    : tab === 'review'
                      ? handleReviewMove
                      : handleDrillMove
                }
                preferences={user.preferences}
                showThreats={showThreats}
                recommendedArrows={activeArrows}
                showThemeShortcut={false}
              />
            </div>
          </div>

          {/* Compact Instruction Panel directly beneath board on mobile */}
          <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
              {tab === 'daily' ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#B7821B] dark:text-[#E5B85C]">{daily.openingName}</span>
                    <span className={`font-semibold tabular-nums ${dailyDone ? 'text-[#22C55E]' : 'text-[#E5B85C]'}`}>
                      {dailyDone ? 'Solved today' : '+75 XP'}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{daily.title}</h2>
                  <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
                    {orientation === 'w' ? 'White' : 'Black'} to move. Play the best opening move on the board.
                  </p>
                  {showHint && (
                    <p className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-2.5 text-xs text-slate-800 dark:text-[#F8FAFC]">
                      {daily.hint}
                    </p>
                  )}
                </>
              ) : tab === 'review' ? (
                activeReview ? (
                  <>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#AAB7C9]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#E5B85C]">
                        <Target className="h-3.5 w-3.5" />
                        {activeReview.source === 'blunder'
                          ? activeReview.label || 'Game Mistake'
                          : 'SM-2 Recall'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {activeReview.intervalDays}d · Reps: {activeReview.repetitions}
                      </span>
                    </div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{activeReview.prompt}</h2>
                    {showHint && (
                      <p className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-2.5 font-mono text-xs text-slate-800 dark:text-[#F8FAFC]">
                        Expected move: <strong>{activeReview.expectedSan}</strong>
                      </p>
                    )}
                  </>
                ) : (
                  <div className="py-6 text-center">
                    <CheckCircle2 className="mx-auto h-9 w-9 text-[#22C55E]" />
                    <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Queue Clear!</h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">
                      Finish a vs AI game to auto-import any mistakes here, or try Puzzle Rush next.
                    </p>
                  </div>
                )
              ) : loadingDrills ? (
                <p className="py-6 text-center text-xs text-slate-500">Loading exercises...</p>
              ) : activeDrill ? (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold capitalize text-[#B7821B] dark:text-[#E5B85C]">
                      {activeDrill.trainer_type} · {activeDrill.difficulty}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                      {(drillIdx % filteredDrills.length) + 1} / {filteredDrills.length}
                      {completedIds.has(activeDrill.id) ? ' · Solved' : ' · +45 XP'}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{activeDrill.title}</h2>
                  <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
                    {orientation === 'w' ? 'White' : 'Black'} to move.
                    {activeDrill.blunder_san
                      ? ` Opponent blundered ${activeDrill.blunder_san} — find the punishment!`
                      : ' Find the best move.'}
                    {activeDrill.mate_in ? ` (Mate in ${activeDrill.mate_in})` : ''}
                  </p>
                  {showHint && (
                    <p className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-2.5 text-xs text-slate-800 dark:text-[#F8FAFC]">
                      <strong>Hint:</strong> {activeDrill.hint}
                    </p>
                  )}
                </>
              ) : (
                <p className="py-6 text-center text-xs text-slate-500">No exercises published in this category yet.</p>
              )}

              {/* Compact 44px Action Controls */}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowRefutationBoard(false);
                    setShowHint((h) => !h);
                  }}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                >
                  <Lightbulb className="h-3.5 w-3.5 text-[#E5B85C]" /> {showHint ? 'Hide Hint' : 'Hint'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowThreats((v) => !v)}
                  className={`inline-flex min-h-[42px] items-center justify-center rounded-xl border px-3 text-xs font-semibold ${
                    showThreats
                      ? 'border-[#EF4444]/60 bg-[#EF4444]/10 text-[#EF4444]'
                      : 'border-slate-200 text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]'
                  }`}
                >
                  Threats
                </button>
                {refutation && (
                  <button
                    type="button"
                    onClick={() => setShowRefutationBoard((v) => !v)}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#EF4444]/50 bg-[#EF4444]/10 px-3 text-xs font-semibold text-[#EF4444]"
                  >
                    {showRefutationBoard ? 'Back to Retry' : `Why not ${refutation.wrongSan}?`}
                  </button>
                )}
                {filteredDrills.length > 1 && (tab === 'middlegame' || tab === 'endgame' || tab === 'checkmate') && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrillIdx((i) => (i + 1) % filteredDrills.length);
                      setAttemptsOnDrill(0);
                      clearAttemptFeedback();
                    }}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827]"
                  >
                    Next
                  </button>
                )}
              </div>

              {showRefutationBoard && refutation && (
                <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-slate-900 dark:text-[#F8FAFC]">
                  <strong>After {refutation.wrongSan}:</strong> {refutation.reason}
                </div>
              )}

              {feedback && !showRefutationBoard && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                    feedback.ok
                      ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-slate-900 dark:text-[#F8FAFC]'
                  }`}
                >
                  {feedback.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Drill pack selector on desktop / below fold */}
              {activeDrill && filteredDrills.length > 0 && (tab === 'middlegame' || tab === 'endgame' || tab === 'checkmate') && (
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-[#AAB7C9]">
                    Drill Pack ({filteredDrills.length})
                  </p>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {filteredDrills.map((ex, i) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setDrillIdx(i);
                          setAttemptsOnDrill(0);
                          clearAttemptFeedback();
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          i === drillIdx % filteredDrills.length
                            ? 'border-[#E5B85C] bg-[#E5B85C]/20 text-slate-900 dark:text-[#F8FAFC]'
                            : completedIds.has(ex.id)
                              ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]'
                              : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]'
                        }`}
                      >
                        {ex.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Compact stats row below controls so mobile keeps board & panel above fold */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Accuracy</p>
                <p className="font-mono text-lg font-bold text-[#22C55E] tabular-nums">{accuracy}%</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Middlegame</p>
                <p className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {user.trainerStats?.middlegameSolved || 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Endgames</p>
                <p className="font-mono text-lg font-bold text-[#E5B85C] tabular-nums">
                  {user.trainerStats?.endgameSolved || 0}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700/60 dark:bg-[#202D42]">
              <div className="flex min-w-0 items-center gap-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                <Palette className="h-4 w-4 shrink-0 text-[#E5B85C]" />
                <span className="truncate">
                  Board Theme:{' '}
                  <strong className="text-slate-900 dark:text-[#F8FAFC]">
                    {appearanceMode === 'cartoon' ? `Cartoon · ${activeBoardTheme.name}` : `Classic · ${activeBoardTheme.name}`}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={openThemeModal}
                aria-label="Change chessboard theme"
                className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition touch-manipulation ${
                  appearanceMode === 'cartoon'
                    ? 'border-pink-300 bg-pink-500/12 text-pink-700 hover:bg-pink-500/20 dark:border-pink-400/45 dark:bg-pink-400/15 dark:text-pink-200'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#E5B85C] dark:border-slate-600 dark:bg-[#182235] dark:text-[#F8FAFC]'
                }`}
              >
                Change Theme
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
