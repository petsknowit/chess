import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Gift,
  Lightbulb,
  Lock,
  Puzzle,
  RotateCcw,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { ChessBoard } from './ChessBoard.tsx';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import type { AcademyUser } from '../../chess/types.ts';

type HubTab = 'puzzles' | 'skills' | 'paths' | 'rewards';

interface LearningHubViewProps {
  user: AcademyUser;
  isGuest: boolean;
  initialSubTab?: HubTab;
  onNavigate: (tab: 'dashboard' | 'learn' | 'openings' | 'play' | 'train' | 'hub', openingId?: string) => void;
  onRequireAuth: (reason: string) => void;
  onOpenCheckout: () => void;
  onPointsChanged: (balance?: number, xp?: number) => void;
}

type DailyResponse = Awaited<ReturnType<typeof academyApi.getDailyPuzzles>>;
type SkillResponse = Awaited<ReturnType<typeof academyApi.getSkillProfile>>;
type PathsResponse = Awaited<ReturnType<typeof academyApi.getLearningPaths>>;
type EngagementResponse = Awaited<ReturnType<typeof academyApi.getEngagementSummary>>;

export const LearningHubView: React.FC<LearningHubViewProps> = ({
  user,
  isGuest,
  initialSubTab = 'puzzles',
  onNavigate,
  onRequireAuth,
  onOpenCheckout,
  onPointsChanged,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';

  const [subTab, setSubTab] = useState<HubTab>(initialSubTab);
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [skills, setSkills] = useState<SkillResponse | null>(null);
  const [pathsData, setPathsData] = useState<PathsResponse | null>(null);
  const [engagement, setEngagement] = useState<EngagementResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Puzzle board state
  const [selectedPuzzleId, setSelectedPuzzleId] = useState<string | null>(null);
  const [boardFen, setBoardFen] = useState<string>('start');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [puzzleFeedback, setPuzzleFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [activeHint, setActiveHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Expanded learning path
  const [expandedPathId, setExpandedPathId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, pRes, eRes] = await Promise.all([
        academyApi.getDailyPuzzles(),
        academyApi.getLearningPaths(),
        academyApi.getEngagementSummary(),
      ]);
      setDaily(dRes);
      setPathsData(pRes);
      setEngagement(eRes);
      if (pRes.paths.length > 0 && !expandedPathId) {
        setExpandedPathId(pRes.nextRecommended?.pathId || pRes.paths[0].id);
      }
      if (!selectedPuzzleId && dRes.puzzles.length > 0) {
        const firstUnsolved = dRes.puzzles.find((p) => !p.locked && !p.solved) || dRes.puzzles[0];
        setSelectedPuzzleId(firstUnsolved.id);
        setBoardFen(firstUnsolved.fen);
        setActiveHint(firstUnsolved.hint);
      }
      if (!isGuest) {
        try {
          const sRes = await academyApi.getSkillProfile();
          setSkills(sRes);
        } catch {
          // ignore for guests or transient
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load Daily Hub.');
    } finally {
      setLoading(false);
    }
  }, [isGuest, expandedPathId, selectedPuzzleId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activePuzzle = useMemo(() => {
    if (!daily?.puzzles.length) return null;
    return daily.puzzles.find((p) => p.id === selectedPuzzleId) || daily.puzzles[0];
  }, [daily, selectedPuzzleId]);

  const selectPuzzle = (pId: string) => {
    const p = daily?.puzzles.find((x) => x.id === pId);
    if (!p) return;
    setSelectedPuzzleId(p.id);
    setBoardFen(p.fen);
    setLastMove(null);
    setPuzzleFeedback(p.solved && p.explanation ? { ok: true, text: p.explanation } : null);
    setActiveHint(p.hint);
  };

  const handleRestartPuzzle = () => {
    if (!activePuzzle) return;
    setBoardFen(activePuzzle.fen);
    setLastMove(null);
    setPuzzleFeedback(null);
  };

  const handleAskHint = async () => {
    if (!activePuzzle || activePuzzle.locked) return;
    if (isGuest) {
      onRequireAuth('Sign in to unlock puzzle hints, track accuracy, and earn XP & points!');
      return;
    }
    try {
      const res = await academyApi.getPuzzleHint(activePuzzle.id);
      setActiveHint(res.hint);
      showToast('Hint revealed — no-hint bonus disabled for this puzzle.');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not load hint.');
    }
  };

  const submitPuzzleMove = async (playedSan: string, nextFen: string, from: string, to: string) => {
    if (!activePuzzle || activePuzzle.locked) return;
    setBoardFen(nextFen);
    setLastMove({ from, to });

    if (isGuest) {
      showToast('Nice try! Sign in to verify solutions, save your streak, and earn rewards.');
      onRequireAuth('Sign in to submit Daily Puzzle answers and earn XP & points!');
      return;
    }

    setSubmitting(true);
    try {
      const res = await academyApi.submitPuzzleAttempt(activePuzzle.id, playedSan);
      if (res.correct) {
        setPuzzleFeedback({
          ok: true,
          text: `${res.feedback} ${res.explanation || ''}`.trim(),
        });
        const rewardNote = res.alreadySolved
          ? 'Already solved before — great review!'
          : `Earned +${res.rewardXp} XP & +${res.rewardPoints} pts${
              res.bonusSweepXp > 0 ? ` + Daily Sweep Bonus (+${res.bonusSweepXp} XP, +${res.bonusSweepPoints} pts)!` : '!'
            }`;
        showToast(rewardNote);
        onPointsChanged(res.newBalance, res.userXp);
        const [dRes, eRes, sRes] = await Promise.all([
          academyApi.getDailyPuzzles(),
          academyApi.getEngagementSummary(),
          academyApi.getSkillProfile(),
        ]);
        setDaily(dRes);
        setEngagement(eRes);
        setSkills(sRes);
      } else {
        setPuzzleFeedback({ ok: false, text: res.feedback });
        window.setTimeout(() => {
          setBoardFen(activePuzzle.fen);
          setLastMove(null);
        }, 700);
      }
    } catch (e) {
      setPuzzleFeedback({ ok: false, text: e instanceof Error ? e.message : 'Move check failed.' });
      setBoardFen(activePuzzle.fen);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePuzzleMove = (from: string, to: string, promotion?: string): boolean => {
    if (!activePuzzle || activePuzzle.locked || submitting) return false;
    try {
      const chess = new Chess(activePuzzle.fen);
      const promo = promotion === 'r' || promotion === 'b' || promotion === 'n' ? promotion : 'q';
      const mv = chess.move({ from, to, promotion: promo });
      if (!mv) return false;
      void submitPuzzleMove(mv.san, chess.fen(), from, to);
      return true;
    } catch {
      return false;
    }
  };

  const handleCompleteLesson = async (pathId: string, lessonId: string) => {
    if (isGuest) {
      onRequireAuth('Sign in to track Learning Path progress and earn completion rewards.');
      return;
    }
    setBusyKey(`${pathId}:${lessonId}`);
    try {
      const res = await academyApi.completePathLesson(pathId, lessonId);
      if (!res.alreadyCompleted) {
        showToast(
          `Lesson complete! +${res.rewardXp} XP & +${res.rewardPoints} pts${
            res.pathBonusXp > 0 ? ` + Path Bonus (+${res.pathBonusXp} XP, +${res.pathBonusPoints} pts)!` : ''
          }`
        );
        onPointsChanged(res.newBalance);
      }
      const [pRes, eRes, sRes] = await Promise.all([
        academyApi.getLearningPaths(),
        academyApi.getEngagementSummary(),
        academyApi.getSkillProfile(),
      ]);
      setPathsData(pRes);
      setEngagement(eRes);
      setSkills(sRes);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Unable to complete lesson.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimDaily = async () => {
    if (isGuest) {
      onRequireAuth('Sign in to claim your 7-day Daily Login Rewards!');
      return;
    }
    setBusyKey('daily_reward');
    try {
      const res = await academyApi.claimDailyReward();
      showToast(`Day ${res.claimed.cycleDay} claimed: +${res.claimed.xp} XP & +${res.claimed.points} pts!`);
      onPointsChanged(res.newBalance);
      const eRes = await academyApi.getEngagementSummary();
      setEngagement(eRes);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Already claimed today.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClaimGoal = async (goalKey: string) => {
    if (isGuest) {
      onRequireAuth('Sign in to claim Weekly Goal rewards!');
      return;
    }
    setBusyKey(`goal:${goalKey}`);
    try {
      const res = await academyApi.claimWeeklyGoal(goalKey);
      showToast(`Goal reward claimed: +${res.rewardXp} XP & +${res.rewardPoints} pts!`);
      onPointsChanged(res.newBalance);
      const eRes = await academyApi.getEngagementSummary();
      setEngagement(eRes);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Goal not ready to claim.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBuyStreakFreeze = async () => {
    if (isGuest) {
      onRequireAuth('Sign in to protect your learning streak.');
      return;
    }
    setBusyKey('freeze');
    try {
      const res = await academyApi.recoverLearningStreak();
      showToast(`Streak Freeze added! (${res.freezeCount} ready)`);
      onPointsChanged(res.newBalance);
      const eRes = await academyApi.getEngagementSummary();
      setEngagement(eRes);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Not enough points.');
    } finally {
      setBusyKey(null);
    }
  };

  const cardCls = isCartoon
    ? 'rounded-3xl border-2 border-violet-200/80 bg-white shadow-[0_12px_32px_-12px_rgba(124,58,237,0.18)] dark:border-violet-500/30 dark:bg-[#1E1B42]'
    : 'rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-700/60 dark:bg-[#182235]';

  const turnColor = useMemo(() => {
    if (!activePuzzle) return 'w';
    try {
      return new Chess(activePuzzle.fen).turn();
    } catch {
      return 'w';
    }
  }, [activePuzzle]);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-[#F8FAFC]">
            Daily Hub &amp; Learning Progress
          </h1>
          <p className="text-xs text-slate-600 sm:text-sm dark:text-[#AAB7C9]">
            Daily puzzles, your 10-skill rating profile, guided learning paths, streaks, and rewards.
          </p>
        </div>
        {daily && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-amber-700 dark:text-[#E5B85C]">
              <Flame className="h-3.5 w-3.5" /> {daily.stats.currentStreak}d Streak
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-emerald-700 dark:text-emerald-300">
              <Puzzle className="h-3.5 w-3.5" /> {daily.dailySolvedCount}/{daily.dailyTargetCount} Today
            </span>
          </div>
        )}
      </div>

      {toast && (
        <div className="animate-xp-toast flex items-center gap-2 rounded-2xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-700/60 dark:bg-[#182235]">
        {(
          [
            { id: 'puzzles', label: 'Daily Puzzles', icon: Puzzle },
            { id: 'skills', label: 'Skill Profile', icon: BarChart3 },
            { id: 'paths', label: 'Learning Paths', icon: Target },
            { id: 'rewards', label: 'Rewards & Goals', icon: Gift },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === id
                ? isCartoon
                  ? 'bg-gradient-to-r from-pink-500 via-violet-500 to-indigo-500 text-white shadow-sm'
                  : 'bg-[#E5B85C] text-[#101827]'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {loading && !daily ? (
        <div className={`${cardCls} p-10 text-center text-sm text-slate-500 dark:text-[#AAB7C9]`}>
          Loading your daily chess challenges...
        </div>
      ) : null}

      {/* ── TAB 1: DAILY PUZZLES ─────────────────────────────────────────────── */}
      {subTab === 'puzzles' && daily && (
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
          {/* Interactive Board */}
          <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:mx-0">
            {activePuzzle ? (
              <>
                <div className={`${cardCls} p-3 sm:p-4`}>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold tracking-wide text-pink-600 uppercase dark:text-[#E5B85C]">
                        {activePuzzle.category} · {activePuzzle.difficulty}
                      </p>
                      <h2 className="truncate text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        #{activePuzzle.slotNumber} {activePuzzle.title}
                      </h2>
                    </div>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:bg-[#101827] dark:text-[#CBD5E1]">
                      {turnColor === 'w' ? 'White to move' : 'Black to move'}
                    </span>
                  </div>

                  {activePuzzle.locked ? (
                    <div className="flex aspect-square flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/70 p-6 text-center dark:border-violet-500/40 dark:bg-[#14122B]">
                      <Lock className="h-10 w-10 text-violet-500" />
                      <h3 className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
                        Daily Free Limit Reached ({daily.freeDailyPuzzles} / day)
                      </h3>
                      <p className="mt-1 max-w-xs text-xs text-slate-600 dark:text-[#CBD5E1]">
                        Upgrade to Gambit Pro to unlock up to {daily.premiumDailyPuzzles} fresh puzzles daily with bonus XP &amp; advanced tactics.
                      </p>
                      <button
                        type="button"
                        onClick={onOpenCheckout}
                        className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-pink-500 px-5 text-xs font-extrabold text-white shadow-md hover:brightness-105"
                      >
                        <Crown className="h-4 w-4" /> Unlock Gambit Pro
                      </button>
                    </div>
                  ) : (
                    <ChessBoard
                      fen={boardFen}
                      orientation={turnColor}
                      interactive={!activePuzzle.solved && !submitting}
                      onMove={handlePuzzleMove}
                      preferences={user.preferences}
                      lastMove={lastMove}
                    />
                  )}

                  {!activePuzzle.locked && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                        <span className="font-mono font-bold text-amber-600 dark:text-[#E5B85C]">
                          +{activePuzzle.rewardXp} XP
                        </span>
                        <span>·</span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300">
                          +{activePuzzle.rewardPoints} pts
                        </span>
                        <span className="hidden sm:inline text-[11px] opacity-75">
                          (+{daily.puzzleNoHintBonusXp} no-hint bonus)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleAskHint}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                        >
                          <Lightbulb className="h-3.5 w-3.5" /> Hint
                        </button>
                        <button
                          type="button"
                          onClick={handleRestartPuzzle}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-600 dark:text-[#CBD5E1]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reset
                        </button>
                      </div>
                    </div>
                  )}

                  {activeHint && !activePuzzle.locked && (
                    <div className="mt-3 rounded-xl border border-amber-300/60 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100">
                      <strong className="font-bold">Hint:</strong> {activeHint}
                    </div>
                  )}

                  {puzzleFeedback && (
                    <div
                      className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                        puzzleFeedback.ok
                          ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-900 dark:text-emerald-100'
                          : 'border-rose-400/60 bg-rose-500/15 text-rose-900 dark:text-rose-100'
                      }`}
                    >
                      <strong className="font-bold">{puzzleFeedback.ok ? 'Solved! ' : 'Try Again: '}</strong>
                      {puzzleFeedback.text}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>

          {/* Puzzle Queue, Stats & History */}
          <div className="min-w-0 space-y-4 lg:col-span-6">
            <div className={`${cardCls} p-4`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Today&apos;s Collection ({daily.date})
                </h3>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-[#AAB7C9]">
                  Sweep bonus: +{daily.dailyCompleteBonusXp} XP / +{daily.dailyCompleteBonusPoints} pts
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {daily.puzzles.map((p) => {
                  const selected = activePuzzle?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPuzzle(p.id)}
                      className={`flex min-h-[54px] items-center justify-between gap-2 rounded-2xl border p-3 text-left transition ${
                        selected
                          ? isCartoon
                            ? 'border-pink-400 bg-pink-50 dark:border-pink-400 dark:bg-pink-500/15'
                            : 'border-[#E5B85C] bg-[#E5B85C]/10'
                          : 'border-slate-200 hover:border-violet-300 dark:border-slate-700/70 dark:hover:border-violet-400/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                          #{p.slotNumber} {p.title}
                        </p>
                        <p className="truncate text-[10px] text-slate-500 dark:text-[#AAB7C9]">
                          {p.category} · {p.difficulty}
                        </p>
                      </div>
                      {p.locked ? (
                        <Lock className="h-4 w-4 shrink-0 text-violet-500" />
                      ) : p.solved ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                      ) : (
                        <span className="shrink-0 font-mono text-[10px] font-bold text-amber-600 dark:text-[#E5B85C]">
                          +{p.rewardXp}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className={`${cardCls} p-3 text-center`}>
                <p className="font-mono text-lg font-extrabold text-emerald-600 dark:text-emerald-300">
                  {daily.stats.solvedAllTime}
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Solved</p>
              </div>
              <div className={`${cardCls} p-3 text-center`}>
                <p className="font-mono text-lg font-extrabold text-sky-600 dark:text-sky-300">
                  {daily.stats.accuracy}%
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Accuracy</p>
              </div>
              <div className={`${cardCls} p-3 text-center`}>
                <p className="font-mono text-lg font-extrabold text-amber-600 dark:text-[#E5B85C]">
                  {daily.stats.bestStreak}d
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Best Streak</p>
              </div>
            </div>

            {daily.history.length > 0 && (
              <div className={`${cardCls} p-4`}>
                <h3 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-[#AAB7C9]">
                  Recent Attempts
                </h3>
                <div className="mt-2.5 space-y-1.5">
                  {daily.history.slice(0, 6).map((h, i) => (
                    <div
                      key={`${h.puzzleId}-${h.date}-${i}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]/70"
                    >
                      <div className="min-w-0">
                        <span className="truncate font-semibold text-slate-800 dark:text-[#F8FAFC]">{h.title}</span>
                        <span className="ml-2 text-[10px] text-slate-400">{h.date}</span>
                      </div>
                      <span
                        className={`shrink-0 font-bold ${
                          h.solved ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {h.solved ? `+${h.rewardXp} XP` : `${h.attemptsCount} tries`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 2: PERSONAL CHESS SKILL RATING ───────────────────────────────── */}
      {subTab === 'skills' && (
        <div className="space-y-4">
          {isGuest || !skills ? (
            <div className={`${cardCls} p-8 text-center`}>
              <BarChart3 className="mx-auto h-10 w-10 text-violet-500" />
              <h2 className="mt-3 text-lg font-extrabold text-slate-900 dark:text-white">
                Track All 10 Chess Skills (0–100)
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-[#CBD5E1]">
                Sign in to build your personal Skill Profile from real puzzle accuracy, opening mastery, lessons, and games — with zero inflation from replays.
              </p>
              <button
                type="button"
                onClick={() => onRequireAuth('Sign in to unlock your personal 10-category Chess Skill Profile!')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#E5B85C] px-5 text-xs font-bold text-[#101827]"
              >
                Sign In to Track Skills
              </button>
            </div>
          ) : (
            <>
              <div className="grid gap-4 lg:grid-cols-12">
                <div className={`${cardCls} flex flex-col items-center justify-center p-6 text-center lg:col-span-4`}>
                  <div className="flex h-28 w-28 items-center justify-center rounded-full border-[6px] border-pink-400/70 bg-gradient-to-br from-pink-50 to-violet-50 dark:from-pink-500/20 dark:to-violet-500/20">
                    <div>
                      <p className="font-mono text-3xl font-black text-slate-900 dark:text-white">
                        {skills.overallScore}
                      </p>
                      <p className="text-[10px] font-bold text-slate-500 uppercase dark:text-[#CBD5E1]">/ 100</p>
                    </div>
                  </div>
                  <p className="mt-3 text-base font-extrabold text-slate-900 dark:text-white">
                    {skills.overallLevel} Level
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
                    Overall Chess Knowledge Score
                  </p>
                </div>

                <div className={`${cardCls} p-4 sm:p-5 lg:col-span-8`}>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    <TrendingUp className="h-4 w-4 text-emerald-500" /> Personalized Recommendations
                  </h3>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                    {skills.recommendations.map((rec) => (
                      <div
                        key={rec.skillId}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700/60 dark:bg-[#101827]/70"
                      >
                        <div>
                          <p className="text-[11px] font-bold text-pink-600 dark:text-[#E5B85C]">
                            Focus · {rec.score}/100
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white">{rec.skillLabel}</p>
                          <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-[#AAB7C9]">
                            {rec.reason}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (rec.actionTab === 'hub') setSubTab('puzzles');
                            else onNavigate(rec.actionTab);
                          }}
                          className="mt-3 min-h-[34px] rounded-xl bg-slate-900 px-3 text-[11px] font-bold text-white hover:opacity-90 dark:bg-[#E5B85C] dark:text-[#101827]"
                        >
                          {rec.cta}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className={`${cardCls} p-4 sm:p-5`}>
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">10 Skill Categories</h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {skills.skills.map((s) => (
                    <div key={s.id} className="space-y-1.5 rounded-xl bg-slate-50 p-3 dark:bg-[#101827]/60">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{s.label}</span>
                        <span className="font-mono font-bold tabular-nums text-slate-700 dark:text-[#E5B85C]">
                          {s.score}/100 · {s.level}
                          {s.recentDelta > 0 && (
                            <span className="ml-1.5 text-emerald-500">+{s.recentDelta}</span>
                          )}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-500 to-pink-500 transition-all duration-300"
                          style={{ width: `${Math.max(4, s.score)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{s.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── TAB 3: LEARNING PATHS ────────────────────────────────────────────── */}
      {subTab === 'paths' && pathsData && (
        <div className="space-y-4">
          {pathsData.nextRecommended && (
            <div className="flex flex-col gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/35 dark:bg-amber-500/10">
              <div>
                <p className="text-[11px] font-bold text-amber-700 uppercase dark:text-[#E5B85C]">
                  Next Recommended Milestone
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {pathsData.nextRecommended.pathTitle} — {pathsData.nextRecommended.lessonTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandedPathId(pathsData.nextRecommended!.pathId)}
                className="min-h-[38px] shrink-0 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827]"
              >
                Open Path
              </button>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {pathsData.paths.map((path) => {
              const expanded = expandedPathId === path.id;
              return (
                <div key={path.id} className={`${cardCls} overflow-hidden`}>
                  <button
                    type="button"
                    onClick={() => setExpandedPathId(expanded ? null : path.id)}
                    className="flex w-full items-start justify-between gap-3 p-4 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                          {path.difficulty}
                        </span>
                        {path.accessTier === 'premium' && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                            <Crown className="h-2.5 w-2.5" /> Pro
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">{path.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">{path.description}</p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-black text-emerald-600 dark:text-emerald-300">
                      {path.completionPct}%
                    </span>
                  </button>

                  <div className="px-4 pb-3">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#101827]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-500 transition-all"
                        style={{ width: `${path.completionPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                      <span>{path.completedCount}/{path.totalLessons} lessons</span>
                      <span>Completion bonus: +{path.rewardXp} XP / +{path.rewardPoints} pts</span>
                    </div>
                  </div>

                  {expanded && (
                    <div className="space-y-3 border-t border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#101827]/50">
                      {path.lockedByPremium ? (
                        <div className="text-center">
                          <p className="text-xs text-slate-600 dark:text-[#CBD5E1]">
                            Unlock this advanced path with Gambit Pro.
                          </p>
                          <button
                            type="button"
                            onClick={onOpenCheckout}
                            className="mt-2 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-xs font-bold text-white"
                          >
                            <Crown className="h-3.5 w-3.5" /> Upgrade to Pro
                          </button>
                        </div>
                      ) : (
                        path.modules.map((m) => (
                          <div key={m.id} className="space-y-2">
                            <p className="text-xs font-bold text-slate-900 dark:text-white">{m.title}</p>
                            {m.lessons.map((l) => (
                              <div
                                key={l.id}
                                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/60 dark:bg-[#182235]"
                              >
                                <div className="min-w-0">
                                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                                    {l.completed && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                                    <span className="truncate">{l.title}</span>
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                                    {l.tip}
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {l.actionTab && l.actionTab !== 'hub' && (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate(l.actionTab!)}
                                      className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-600 dark:text-[#CBD5E1]"
                                    >
                                      Practice
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={l.completed || busyKey === `${path.id}:${l.id}`}
                                    onClick={() => void handleCompleteLesson(path.id, l.id)}
                                    className={`min-h-[34px] rounded-lg px-3 text-[11px] font-bold ${
                                      l.completed
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-[#E5B85C] text-[#101827] hover:bg-[#f0ca75]'
                                    }`}
                                  >
                                    {l.completed ? 'Done' : `+${l.rewardXp} XP`}
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── TAB 4: REWARDS, STREAKS, WEEKLY GOALS & ACHIEVEMENTS ────────────── */}
      {subTab === 'rewards' && engagement && (
        <div className="space-y-4">
          {/* 7-Day Daily Login Reward Calendar */}
          <div className={`${cardCls} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-pink-500" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">7-Day Daily Reward Calendar</h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    Come back each day for escalating XP, points, and milestone badges.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={engagement.dailyRewards.claimedToday || busyKey === 'daily_reward'}
                onClick={() => void handleClaimDaily()}
                className="min-h-[40px] rounded-xl bg-gradient-to-r from-amber-400 to-pink-500 px-4 text-xs font-extrabold text-white shadow-sm disabled:opacity-50"
              >
                {engagement.dailyRewards.claimedToday ? 'Claimed Today!' : `Claim Day ${engagement.dailyRewards.cycleDay}`}
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {engagement.dailyRewards.calendar.map((slot) => (
                <div
                  key={slot.day}
                  className={`rounded-2xl border p-2.5 text-center ${
                    slot.claimed
                      ? 'border-emerald-400/60 bg-emerald-500/10'
                      : slot.isToday
                        ? 'border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/40'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-700/60 dark:bg-[#101827]/70'
                  }`}
                >
                  <p className="text-[10px] font-bold text-slate-500 uppercase dark:text-[#AAB7C9]">Day {slot.day}</p>
                  <p className="mt-1 font-mono text-xs font-extrabold text-amber-600 dark:text-[#E5B85C]">
                    +{slot.xp} XP
                  </p>
                  <p className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                    +{slot.points} pts
                  </p>
                  {slot.badgeLabel && (
                    <p className="mt-1 truncate text-[9px] font-bold text-pink-600 dark:text-pink-300">
                      {slot.badgeLabel}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Learning Streak & Freeze */}
            <div className={`${cardCls} p-4 sm:p-5 lg:col-span-5`}>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Flame className="h-4 w-4 text-amber-500" /> Learning Streak
              </h3>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-amber-500/10 p-3">
                  <p className="font-mono text-xl font-black text-amber-600 dark:text-[#E5B85C]">
                    {engagement.streak.currentStreak}d
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-[#AAB7C9]">Current</p>
                </div>
                <div className="rounded-xl bg-violet-500/10 p-3">
                  <p className="font-mono text-xl font-black text-violet-600 dark:text-violet-300">
                    {engagement.streak.bestStreak}d
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-[#AAB7C9]">Best</p>
                </div>
                <div className="rounded-xl bg-sky-500/10 p-3">
                  <p className="font-mono text-xl font-black text-sky-600 dark:text-sky-300">
                    {engagement.streak.freezeCount}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-[#AAB7C9]">Freezes</p>
                </div>
              </div>
              <p className="mt-3 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                Streaks count days with real learning (solving puzzles or finishing lessons).
              </p>
              <button
                type="button"
                disabled={busyKey === 'freeze'}
                onClick={() => void handleBuyStreakFreeze()}
                className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 text-xs font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
              >
                <Shield className="h-3.5 w-3.5" />
                Buy Streak Freeze ({engagement.streakFreezeCostPoints} pts)
              </button>
            </div>

            {/* Opening of the Week (Free Preview!) */}
            {engagement.openingOfTheWeek && (
              <div className={`${cardCls} p-4 sm:p-5 lg:col-span-7`}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <MiniChessPreview
                    moves={engagement.openingOfTheWeek.moves}
                    orientation={engagement.openingOfTheWeek.side === 'Black' ? 'b' : 'w'}
                    className="h-28 w-28 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-pink-600 uppercase dark:text-pink-300">
                      Opening of the Week · {engagement.openingOfTheWeek.eco} · {engagement.openingOfTheWeek.difficulty}
                    </p>
                    <h3 className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white">
                      {engagement.openingOfTheWeek.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-[#CBD5E1]">
                      {engagement.openingOfTheWeek.summary}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('openings', engagement.openingOfTheWeek!.id)}
                      className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827]"
                    >
                      <BookOpen className="h-3.5 w-3.5" /> Explore Opening
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Weekly Goals */}
          <div className={`${cardCls} p-4 sm:p-5`}>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <Target className="h-4 w-4 text-emerald-500" /> Weekly Goals ({engagement.weekKey})
            </h3>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {engagement.weeklyGoals.map((g) => {
                const pct = Math.min(100, Math.round((g.progress / Math.max(1, g.target)) * 100));
                const ready = g.progress >= g.target && !g.claimed;
                return (
                  <div key={g.goalKey} className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]/70">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{g.label}</span>
                      <span className="font-mono font-bold text-slate-500 dark:text-[#AAB7C9]">
                        {g.progress}/{g.target}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-[#AAB7C9]">
                        <Coins className="h-3 w-3 text-[#E5B85C]" /> +{g.rewardXp} XP / +{g.rewardPoints} pts
                      </span>
                      {g.claimed ? (
                        <span className="font-bold text-emerald-600 dark:text-emerald-300">Claimed</span>
                      ) : ready ? (
                        <button
                          type="button"
                          disabled={busyKey === `goal:${g.goalKey}`}
                          onClick={() => void handleClaimGoal(g.goalKey)}
                          className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Claim
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Phase 1 Achievements */}
          <div className={`${cardCls} p-4 sm:p-5`}>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <Award className="h-4 w-4 text-[#E5B85C]" /> Achievements
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {engagement.achievements.map((a) => (
                <div
                  key={a.id}
                  className={`rounded-2xl border p-3 ${
                    a.unlocked
                      ? 'border-amber-400/60 bg-amber-500/10'
                      : 'border-slate-200 bg-slate-50 opacity-75 dark:border-slate-700/60 dark:bg-[#101827]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">{a.title}</span>
                    {a.unlocked ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-[#AAB7C9]">{a.description}</p>
                  <p className="mt-1.5 font-mono text-[10px] font-bold text-amber-600 dark:text-[#E5B85C]">
                    +{a.rewardXp} XP · +{a.rewardPoints} pts
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
