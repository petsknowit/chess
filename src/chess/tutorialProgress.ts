export interface TutorialLocalStats {
  walkthroughDone: boolean;
  drillsSolvedIds: string[];
  quizPassed: boolean;
  bestStars: number; // 0..3
  bestTimeSec: number | null;
  bestAccuracy: number; // 0..100
  playCount: number;
  lastPlayedAt: string | null;
}

export interface TutorialHubProgress {
  byTutorial: Record<string, TutorialLocalStats>;
  streakDays: number;
  lastPracticeDate: string | null;
  totalDrillsSolved: number;
  bestCombo: number;
  dailyMixesCompleted: number;
  lastDailyBonusDate: string | null;
}

const DEFAULT_HUB: TutorialHubProgress = {
  byTutorial: {},
  streakDays: 0,
  lastPracticeDate: null,
  totalDrillsSolved: 0,
  bestCombo: 0,
  dailyMixesCompleted: 0,
  lastDailyBonusDate: null,
};

export const EMPTY_TUTORIAL_STATS: TutorialLocalStats = {
  walkthroughDone: false,
  drillsSolvedIds: [],
  quizPassed: false,
  bestStars: 0,
  bestTimeSec: null,
  bestAccuracy: 0,
  playCount: 0,
  lastPlayedAt: null,
};

function storageKey(userId?: string): string {
  return `gambit_tutorial_progress_v1:${userId || 'guest'}`;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayIsoDate(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function loadTutorialHubProgress(userId?: string): TutorialHubProgress {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ...DEFAULT_HUB, byTutorial: {} };
    const parsed = JSON.parse(raw) as Partial<TutorialHubProgress>;
    return {
      byTutorial: parsed.byTutorial && typeof parsed.byTutorial === 'object' ? parsed.byTutorial : {},
      streakDays: Number(parsed.streakDays || 0),
      lastPracticeDate: typeof parsed.lastPracticeDate === 'string' ? parsed.lastPracticeDate : null,
      totalDrillsSolved: Number(parsed.totalDrillsSolved || 0),
      bestCombo: Number(parsed.bestCombo || 0),
      dailyMixesCompleted: Number(parsed.dailyMixesCompleted || 0),
      lastDailyBonusDate: typeof parsed.lastDailyBonusDate === 'string' ? parsed.lastDailyBonusDate : null,
    };
  } catch {
    return { ...DEFAULT_HUB, byTutorial: {} };
  }
}

export function saveTutorialHubProgress(progress: TutorialHubProgress, userId?: string): void {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
}

export function getTutorialStats(progress: TutorialHubProgress, tutorialId: string): TutorialLocalStats {
  const cur = progress.byTutorial[tutorialId];
  if (!cur) return { ...EMPTY_TUTORIAL_STATS, drillsSolvedIds: [] };
  return {
    walkthroughDone: Boolean(cur.walkthroughDone),
    drillsSolvedIds: Array.isArray(cur.drillsSolvedIds) ? cur.drillsSolvedIds : [],
    quizPassed: Boolean(cur.quizPassed),
    bestStars: Math.min(3, Math.max(0, Number(cur.bestStars || 0))),
    bestTimeSec: typeof cur.bestTimeSec === 'number' && Number.isFinite(cur.bestTimeSec) ? cur.bestTimeSec : null,
    bestAccuracy: Math.min(100, Math.max(0, Number(cur.bestAccuracy || 0))),
    playCount: Math.max(0, Number(cur.playCount || 0)),
    lastPlayedAt: typeof cur.lastPlayedAt === 'string' ? cur.lastPlayedAt : null,
  };
}

export function bumpPracticeStreak(progress: TutorialHubProgress): TutorialHubProgress {
  const today = todayIsoDate();
  if (progress.lastPracticeDate === today) {
    return progress;
  }
  const nextStreak = progress.lastPracticeDate === yesterdayIsoDate() ? Math.max(1, progress.streakDays + 1) : 1;
  return {
    ...progress,
    streakDays: nextStreak,
    lastPracticeDate: today,
  };
}

export function effectiveStreakDays(progress: TutorialHubProgress): number {
  const today = todayIsoDate();
  if (progress.lastPracticeDate === today || progress.lastPracticeDate === yesterdayIsoDate()) {
    return progress.streakDays;
  }
  return 0;
}

export function updateTutorialStats(
  progress: TutorialHubProgress,
  tutorialId: string,
  updater: (current: TutorialLocalStats) => TutorialLocalStats,
  userId?: string
): TutorialHubProgress {
  const current = getTutorialStats(progress, tutorialId);
  const updated = updater(current);
  const withStreak = bumpPracticeStreak({
    ...progress,
    byTutorial: {
      ...progress.byTutorial,
      [tutorialId]: updated,
    },
  });
  saveTutorialHubProgress(withStreak, userId);
  return withStreak;
}

export function computeMasteryStars(opts: {
  accuracyPct: number;
  elapsedSec: number;
  hintsUsed: number;
  targetFastSec?: number;
}): number {
  const fastTarget = opts.targetFastSec ?? 60;
  if (opts.accuracyPct >= 90 && opts.hintsUsed === 0 && opts.elapsedSec <= fastTarget) {
    return 3;
  }
  if (opts.accuracyPct >= 75 && opts.hintsUsed <= 1) {
    return 2;
  }
  return 1;
}

export function formatTimer(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
