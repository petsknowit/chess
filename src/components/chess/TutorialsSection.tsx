import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  Lock,
  Shuffle,
  Star,
  Target,
  Zap,
} from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import { getTutorialLab, type TutorialDrillChallenge } from '../../chess/tutorialLabs.ts';
import {
  effectiveStreakDays,
  formatTimer,
  getTutorialStats,
  loadTutorialHubProgress,
  saveTutorialHubProgress,
  todayIsoDate,
  updateTutorialStats,
  type TutorialHubProgress,
} from '../../chess/tutorialProgress.ts';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import { TutorialPlaygroundModal, type PlaygroundTab } from './TutorialPlaygroundModal.tsx';
import type {
  BoardPreferences,
  BoardThemeId,
  PieceStyleId,
  PointsSummary,
  TutorialLesson,
} from '../../chess/types.ts';

interface TutorialsSectionProps {
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  userId?: string;
  isAdmin?: boolean;
  soundEnabled?: boolean;
  preferences?: BoardPreferences;
  onPointsUpdated: (summary: PointsSummary, message?: string) => void;
}

interface MixDrillEntry extends TutorialDrillChallenge {
  sourceTitle: string;
  sourceTutorialId: string;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const TutorialsSection: React.FC<TutorialsSectionProps> = ({
  boardTheme,
  pieceStyle,
  userId,
  isAdmin = false,
  soundEnabled = true,
  preferences,
  onPointsUpdated,
}) => {
  const [tutorials, setTutorials] = useState<TutorialLesson[]>([]);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [dailyBonusClaimed, setDailyBonusClaimed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [progress, setProgress] = useState<TutorialHubProgress>(() => loadTutorialHubProgress(userId));
  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'completed' | 'mastered'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Active modal state
  const [activeTutorial, setActiveTutorial] = useState<TutorialLesson | null>(null);
  const [activeTab, setActiveTab] = useState<PlaygroundTab>('learn');
  const [mixDrills, setMixDrills] = useState<MixDrillEntry[] | null>(null);

  const effectivePreferences: BoardPreferences = useMemo(
    () =>
      preferences || {
        boardTheme,
        pieceStyle,
        showCoordinates: true,
        showLegalMoves: true,
        showAttackedSquares: false,
        showDefendedPieces: false,
        showThreatenedPieces: false,
        showCenterControl: false,
        showRecommendedArrows: true,
        soundEnabled,
        animationSpeedMs: 180,
        themeMode: 'dark',
      },
    [preferences, boardTheme, pieceStyle, soundEnabled]
  );

  useEffect(() => {
    setProgress(loadTutorialHubProgress(userId));
  }, [userId]);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await academyApi.getTutorials();
      setTutorials(res.tutorials);
      setCompletedIds(res.completedIds);
      setDailyBonusClaimed(Boolean(res.dailyBonusClaimedToday));
    } catch {
      setLoadError('Could not load tutorials right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    tutorials.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return ['All', ...Array.from(set)];
  }, [tutorials]);

  const isUnlocked = (t: TutorialLesson) =>
    isAdmin || !t.prerequisiteId || completedIds.includes(t.prerequisiteId);

  const statsSummary = useMemo(() => {
    const totalStars = tutorials.reduce(
      (sum, t) => sum + getTutorialStats(progress, t.id).bestStars,
      0
    );
    const earnedPts = tutorials.reduce(
      (sum, t) => sum + (completedIds.includes(t.id) ? t.rewardPoints : 0),
      0
    );
    const remainingPts = tutorials.reduce(
      (sum, t) => sum + (completedIds.includes(t.id) ? 0 : t.rewardPoints),
      0
    );
    return {
      completedCount: completedIds.length,
      totalCount: tutorials.length,
      totalStars,
      maxStars: tutorials.length * 3,
      earnedPts,
      remainingPts,
      streak: effectiveStreakDays(progress),
    };
  }, [tutorials, progress, completedIds]);

  const recommended = useMemo(() => {
    const nextUnfinished = tutorials.find((t) => !completedIds.includes(t.id) && isUnlocked(t));
    if (nextUnfinished) return nextUnfinished;
    const unmastered = tutorials.find((t) => getTutorialStats(progress, t.id).bestStars < 3);
    return unmastered || tutorials[0] || null;
  }, [tutorials, completedIds, progress, isAdmin]);

  const filteredTutorials = useMemo(() => {
    return tutorials.filter((t) => {
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      const done = completedIds.includes(t.id);
      const stars = getTutorialStats(progress, t.id).bestStars;
      if (statusFilter === 'todo') return !done;
      if (statusFilter === 'completed') return done;
      if (statusFilter === 'mastered') return stars >= 3;
      return true;
    });
  }, [tutorials, categoryFilter, statusFilter, completedIds, progress]);

  const openTutorial = (t: TutorialLesson, tab: PlaygroundTab = 'learn') => {
    setMixDrills(null);
    setActiveTab(tab);
    setActiveTutorial(t);
  };

  const launchPracticeMix = () => {
    const pool: MixDrillEntry[] = [];
    tutorials.forEach((t) => {
      if (!isUnlocked(t)) return;
      const lab = getTutorialLab(t);
      lab.drills.forEach((d) => {
        pool.push({ ...d, sourceTitle: t.title, sourceTutorialId: t.id });
      });
    });
    if (pool.length === 0) return;
    const picked = shuffleArray(pool).slice(0, Math.min(4, pool.length));
    setActiveTutorial(null);
    setMixDrills(picked);
  };

  const launchSurpriseSpeedRun = () => {
    const unlocked = tutorials.filter((t) => isUnlocked(t) && getTutorialLab(t).drills.length > 0);
    if (unlocked.length === 0) return;
    const picked = unlocked[Math.floor(Math.random() * unlocked.length)];
    openTutorial(picked, 'speedrun');
  };

  const handleWalkthroughFinished = (tutorialId: string) => {
    setProgress((prev) =>
      updateTutorialStats(
        prev,
        tutorialId,
        (cur) => ({ ...cur, walkthroughDone: true, lastPlayedAt: new Date().toISOString() }),
        userId
      )
    );
  };

  const handleDrillSolved = (tutorialId: string, drillId: string, combo: number) => {
    setProgress((prev) => {
      const updated = updateTutorialStats(
        prev,
        tutorialId,
        (cur) => ({
          ...cur,
          drillsSolvedIds: cur.drillsSolvedIds.includes(drillId)
            ? cur.drillsSolvedIds
            : [...cur.drillsSolvedIds, drillId],
          lastPlayedAt: new Date().toISOString(),
        }),
        userId
      );
      const withCounters: TutorialHubProgress = {
        ...updated,
        totalDrillsSolved: updated.totalDrillsSolved + 1,
        bestCombo: Math.max(updated.bestCombo, combo),
      };
      saveTutorialHubProgress(withCounters, userId);
      return withCounters;
    });
  };

  const handleSpeedRunFinished = (opts: {
    tutorialId: string | null;
    elapsedSec: number;
    accuracyPct: number;
    stars: number;
    drillsSolved: number;
    mode: 'mix' | 'speedrun';
  }) => {
    setProgress((prev) => {
      if (opts.tutorialId) {
        const next = updateTutorialStats(
          prev,
          opts.tutorialId,
          (cur) => ({
            ...cur,
            bestStars: Math.max(cur.bestStars, opts.stars),
            bestTimeSec:
              cur.bestTimeSec === null ? opts.elapsedSec : Math.min(cur.bestTimeSec, opts.elapsedSec),
            bestAccuracy: Math.max(cur.bestAccuracy, opts.accuracyPct),
            playCount: cur.playCount + 1,
            lastPlayedAt: new Date().toISOString(),
          }),
          userId
        );
        return next;
      }
      const next: TutorialHubProgress = {
        ...prev,
        dailyMixesCompleted: prev.dailyMixesCompleted + 1,
        lastPracticeDate: todayIsoDate(),
      };
      saveTutorialHubProgress(next, userId);
      return next;
    });
  };

  const handleNextTutorial = () => {
    if (!activeTutorial) return;
    const idx = tutorials.findIndex((t) => t.id === activeTutorial.id);
    const next = tutorials.slice(idx + 1).find((t) => isUnlocked(t)) || tutorials[0];
    if (next) openTutorial(next, 'learn');
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 dark:border-[#2C3E57] dark:bg-[#202D42] dark:text-[#AAB7C9]">
        Loading academy tutorials...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-5 text-sm text-red-700 dark:text-[#FCA5A5]">
        <span>{loadError}</span>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold hover:bg-red-500/10"
        >
          Retry
        </button>
      </div>
    );
  }

  const recStats = recommended ? getTutorialStats(progress, recommended.id) : null;
  const recLab = recommended ? getTutorialLab(recommended) : null;

  return (
    <div className="space-y-5">
      {/* Header & Quick Replay CTAs */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
            Foundation Tutorials
          </h3>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-[#AAB7C9]">
            Complete guided chess tutorials and pass the quick check to earn unlock points.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={launchSurpriseSpeedRun}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#E5B85C] dark:border-[#2C3E57] dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <Zap className="h-3.5 w-3.5 text-amber-500" /> Surprise Speed Run
          </button>
          <button
            type="button"
            onClick={launchPracticeMix}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] transition-colors hover:bg-[#d9ab4f]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Quick Practice Mix
            {!dailyBonusClaimed && <span className="font-bold opacity-80">· +30 pts</span>}
          </button>
        </div>
      </div>

      {/* Unified Progress & Streak Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#2C3E57] dark:border-[#2C3E57] dark:bg-[#202D42]">
        <div className="p-3.5 sm:px-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Completed
          </p>
          <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {statsSummary.completedCount} / {statsSummary.totalCount}
          </p>
        </div>
        <div className="p-3.5 sm:px-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Points Available
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-lg font-bold text-amber-600 tabular-nums dark:text-[#E5B85C]">
            <Coins className="h-4 w-4" />
            {statsSummary.remainingPts > 0 ? `+${statsSummary.remainingPts}` : 'All Earned'}
          </p>
        </div>
        <div className="p-3.5 sm:px-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Mastery Stars
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
            {statsSummary.totalStars} / {statsSummary.maxStars}
          </p>
        </div>
        <div className="p-3.5 sm:px-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Practice Streak
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-lg font-bold text-emerald-600 tabular-nums dark:text-[#22C55E]">
            <Flame className="h-4 w-4" />
            {statsSummary.streak} {statsSummary.streak === 1 ? 'day' : 'days'}
          </p>
        </div>
      </div>

      {/* Recommended Next Spotlight */}
      {recommended && recStats && recLab && (
        <div className="flex flex-col gap-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.04] p-4 sm:flex-row sm:items-center dark:border-[#E5B85C]/30 dark:bg-[#1B273D]">
          <button
            type="button"
            onClick={() => openTutorial(recommended, completedIds.includes(recommended.id) ? 'speedrun' : 'learn')}
            className="shrink-0 self-start transition-transform hover:scale-[1.03]"
            aria-label={`Open ${recommended.title}`}
          >
            <MiniChessPreview
              fen={recommended.fen}
              boardTheme={boardTheme}
              pieceStyle={pieceStyle}
              className="h-24 w-24 sm:h-28 sm:w-28"
            />
          </button>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-amber-700 dark:text-[#E5B85C]">
              <span className="font-bold uppercase tracking-wider">
                {completedIds.includes(recommended.id) ? 'Up Next · Mastery Replay' : 'Recommended Next'}
              </span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600 dark:text-[#AAB7C9]">
                {recommended.category} · {recommended.difficulty} · {recLab.drills.length} interactive drills
              </span>
            </div>
            <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
              {recommended.title}
            </h4>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
              {recLab.tagline}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => openTutorial(recommended, 'learn')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {completedIds.includes(recommended.id) ? 'Replay Guided Lab' : 'Start Interactive Lab'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              {recLab.drills.length > 0 && (
                <button
                  type="button"
                  onClick={() => openTutorial(recommended, 'drill')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:bg-[#202D42] dark:text-[#F8FAFC]"
                >
                  <Target className="h-3.5 w-3.5 text-emerald-500" />
                  Jump to Drills ({recStats.drillsSolvedIds.length}/{recLab.drills.length})
                </button>
              )}
              <span className="text-xs font-semibold text-amber-600 tabular-nums dark:text-[#E5B85C]">
                {completedIds.includes(recommended.id)
                  ? `Best: ${recStats.bestStars}★${recStats.bestTimeSec != null ? ` · ${formatTimer(recStats.bestTimeSec)}` : ''}`
                  : `+${recommended.rewardPoints} pts reward`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#2C3E57]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'todo', label: 'To Do' },
              { id: 'completed', label: 'Completed' },
              { id: 'mastered', label: '3-Star Mastered' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#E5B85C] text-[#101827]'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:bg-[#202D42] dark:text-[#AAB7C9]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-[#101827]'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#202D42]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Tutorial Grid */}
      {filteredTutorials.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 dark:border-[#2C3E57] dark:bg-[#202D42] dark:text-[#AAB7C9]">
          No tutorials match these filters.{' '}
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setCategoryFilter('All');
            }}
            className="font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]"
          >
            Show all tutorials
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredTutorials.map((t) => {
            const done = completedIds.includes(t.id);
            const unlocked = isUnlocked(t);
            const st = getTutorialStats(progress, t.id);
            const lab = getTutorialLab(t);
            const prereq = t.prerequisiteId
              ? tutorials.find((x) => x.id === t.prerequisiteId)
              : null;

            return (
              <div
                key={t.id}
                className="flex flex-col gap-3.5 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-amber-400/60 dark:border-[#2C3E57] dark:bg-[#202D42] dark:hover:border-[#E5B85C]/50"
              >
                <div className="flex gap-4">
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => openTutorial(t, 'learn')}
                    className="shrink-0 disabled:cursor-not-allowed disabled:opacity-60"
                    aria-label={`Preview ${t.title}`}
                  >
                    <MiniChessPreview
                      fen={t.fen}
                      boardTheme={boardTheme}
                      pieceStyle={pieceStyle}
                      className="h-24 w-24"
                    />
                  </button>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                      <span>
                        {t.category} · {t.difficulty} ·{' '}
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          <Clock className="h-3 w-3" /> {t.durationMinutes}m
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`h-3 w-3 ${
                              s <= st.bestStars
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        ))}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] leading-snug">
                      {t.title}
                    </h4>
                    <p className="line-clamp-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                      {lab.tagline}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                      <span className={st.walkthroughDone ? 'font-medium text-emerald-600 dark:text-[#22C55E]' : ''}>
                        Lab {st.walkthroughDone ? '✓' : '·'}
                      </span>
                      <span
                        className={
                          lab.drills.length > 0 && st.drillsSolvedIds.length >= lab.drills.length
                            ? 'font-medium text-emerald-600 dark:text-[#22C55E]'
                            : ''
                        }
                      >
                        Drills {st.drillsSolvedIds.length}/{lab.drills.length}
                      </span>
                      <span className={done ? 'font-medium text-emerald-600 dark:text-[#22C55E]' : ''}>
                        Quiz {done ? '✓' : '·'}
                      </span>
                      {st.bestTimeSec != null && <span>Best {formatTimer(st.bestTimeSec)}</span>}
                    </div>
                  </div>
                </div>

                {/* Card Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#2C3E57]/80">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 tabular-nums dark:text-[#E5B85C]">
                    {done ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#22C55E]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Reward Claimed
                      </span>
                    ) : (
                      <>
                        <Coins className="h-3.5 w-3.5" /> +{t.rewardPoints} pts
                      </>
                    )}
                  </span>

                  {!unlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (prereq) openTutorial(prereq, 'learn');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-amber-600 dark:text-[#AAB7C9] dark:hover:text-[#E5B85C]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      {prereq ? `Finish "${prereq.title.split('(')[0].trim()}"` : 'Finish prior lesson'}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      {lab.drills.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openTutorial(t, done ? 'speedrun' : 'drill')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-[#2C3E57] dark:text-[#AAB7C9] dark:hover:text-white"
                        >
                          {done ? (
                            <>
                              <Zap className="h-3.5 w-3.5 text-amber-500" /> Speed Run
                            </>
                          ) : (
                            <>
                              <Target className="h-3.5 w-3.5 text-emerald-500" /> Drill
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openTutorial(t, 'learn')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827] transition-colors hover:bg-[#d9ab4f]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        {done ? 'Replay' : 'Start Tutorial'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Playground Modal (Single Tutorial OR Shuffled Practice Mix) */}
      {(activeTutorial || (mixDrills && mixDrills.length > 0)) && (
        <TutorialPlaygroundModal
          tutorial={activeTutorial}
          mixDrills={mixDrills}
          initialTab={activeTab}
          alreadyCompleted={activeTutorial ? completedIds.includes(activeTutorial.id) : false}
          localStats={activeTutorial ? getTutorialStats(progress, activeTutorial.id) : undefined}
          dailyBonusClaimedToday={dailyBonusClaimed}
          preferences={effectivePreferences}
          soundEnabled={soundEnabled}
          onClose={() => {
            setActiveTutorial(null);
            setMixDrills(null);
          }}
          onPointsUpdated={onPointsUpdated}
          onTutorialCompleted={(tutId) =>
            setCompletedIds((prev) => (prev.includes(tutId) ? prev : [...prev, tutId]))
          }
          onDailyBonusClaimed={() => setDailyBonusClaimed(true)}
          onWalkthroughFinished={handleWalkthroughFinished}
          onDrillSolved={handleDrillSolved}
          onSpeedRunFinished={handleSpeedRunFinished}
          onNextTutorial={handleNextTutorial}
          onShuffleMix={launchPracticeMix}
        />
      )}
    </div>
  );
};
