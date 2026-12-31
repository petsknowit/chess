import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Gift,
  GraduationCap,
  Lock,
  MapPin,
  Palette,
  Play,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { getRankForXp } from '../../chess/ranks.ts';
import { getTodayDailyChallenge } from '../../chess/openings.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface DashboardViewProps {
  user: AcademyUser;
  openings: Opening[];
  onNavigate: (tab: string, openingId?: string) => void;
  onOpenCoach?: (subTab: 'coach' | 'analyzer' | 'reports' | 'recommendations') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ user, openings, onNavigate, onOpenCoach }) => {
  const { appearanceMode, activeBoardTheme, openThemeModal } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';

  const rank = getRankForXp(user.xp);
  const daily = getTodayDailyChallenge();
  const dailyDone = user.dailyChallengeDoneDate === new Date().toISOString().slice(0, 10);
  const dueReviews = user.reviewQueue.filter((item) => new Date(item.dueAt).getTime() <= Date.now()).length;
  const totalGoalPct = Math.min(100, Math.round((user.dailyXpEarned / Math.max(1, user.dailyGoalXp)) * 100));

  const masteryValues = Object.values(user.mastery);
  const masteredCount = masteryValues.filter((m) => m.masteryScore >= 85).length;
  const totalChallenges = user.challengeStats.correct + user.challengeStats.incorrect;
  const challengeAccuracy =
    totalChallenges > 0 ? Math.round((user.challengeStats.correct / totalChallenges) * 100) : 0;

  const recommendedOpening =
    openings.find((o) => (user.mastery[o.id]?.masteryScore ?? 0) < 85 && o.difficulty === 'Beginner') ||
    openings.find((o) => (user.mastery[o.id]?.masteryScore ?? 0) < 85) ||
    openings[0];

  const todayIso = new Date().toISOString().slice(0, 10);
  const [selectedCalendarIso, setSelectedCalendarIso] = useState<string>(todayIso);
  const [openingFilter, setOpeningFilter] = useState<'all' | 'in_progress' | 'mastered'>('all');
  const [achievementFilter, setAchievementFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [showAllAchievements, setShowAllAchievements] = useState<boolean>(false);
  const [showAllOpenings, setShowAllOpenings] = useState<boolean>(false);

  const activityMap = useMemo(() => new Map(user.activityLog.map((a) => [a.date, a.xp])), [user.activityLog]);

  const last14 = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - (13 - i));
      const iso = d.toISOString().slice(0, 10);
      const isToday = iso === todayIso;
      const xp = activityMap.get(iso) || 0;
      return {
        iso,
        dayNumber: d.getUTCDate(),
        weekdayNarrow: d.toLocaleDateString('en-US', { weekday: 'narrow' }),
        weekdayShort: d.toLocaleDateString('en-US', { weekday: 'short' }),
        fullDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isToday,
        xp,
      };
    });
  }, [activityMap, todayIso]);

  const activeDaysLast14 = last14.filter((d) => d.xp > 0).length;
  const totalXpLast14 = last14.reduce((sum, d) => sum + d.xp, 0);
  const selectedDay = last14.find((d) => d.iso === selectedCalendarIso) || last14[last14.length - 1];

  const filteredOpenings = useMemo(() => {
    if (openingFilter === 'in_progress') {
      const inProg = openings.filter((op) => {
        const score = user.mastery[op.id]?.masteryScore ?? 0;
        return score > 0 && score < 85;
      });
      return inProg.length > 0 ? inProg : openings.filter((op) => (user.mastery[op.id]?.masteryScore ?? 0) < 85);
    }
    if (openingFilter === 'mastered') {
      return openings.filter((op) => (user.mastery[op.id]?.masteryScore ?? 0) >= 85);
    }
    return openings;
  }, [openings, openingFilter, user.mastery]);

  const displayedOpenings = showAllOpenings ? filteredOpenings : filteredOpenings.slice(0, 6);

  const unlockedAchievements = user.achievements.filter((a) => a.unlocked);

  const filteredAchievements = useMemo(() => {
    if (achievementFilter === 'unlocked') {
      return user.achievements.filter((a) => a.unlocked);
    }
    if (achievementFilter === 'locked') {
      return user.achievements.filter((a) => !a.unlocked);
    }
    return user.achievements;
  }, [user.achievements, achievementFilter]);

  const displayedAchievements = showAllAchievements
    ? filteredAchievements
    : filteredAchievements.slice(0, 4);

  const achievementPct = Math.round(
    (unlockedAchievements.length / Math.max(1, user.achievements.length)) * 100
  );
  const obCompleted = user.onboarding?.completedLessonIds?.length || 0;
  const obDone = obCompleted >= 10;

  const diffAccent = (diff: Opening['difficulty']) => {
    if (diff === 'Beginner') return 'text-emerald-600 dark:text-emerald-400';
    if (diff === 'Intermediate') return 'text-sky-600 dark:text-sky-400';
    return 'text-violet-600 dark:text-violet-400';
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Beginner Academy Quick Banner */}
      <section
        className={`order-2 md:order-1 flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center ${
          isCartoon
            ? 'rounded-3xl border-2 border-amber-300/70 bg-gradient-to-r from-amber-50 via-pink-50 to-sky-50 shadow-sm dark:border-amber-400/40 dark:from-[#261E45] dark:via-[#2B1D42] dark:to-[#18294A]'
            : 'rounded-2xl border border-[#E5B85C]/35 bg-[#E5B85C]/8 dark:bg-[#182235]'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center ${
              isCartoon
                ? 'rounded-2xl bg-gradient-to-br from-amber-400 to-pink-500 text-white shadow-md'
                : 'rounded-xl bg-[#E5B85C]/15 text-[#B7821B] dark:text-[#E5B85C]'
            }`}
          >
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              {obDone
                ? 'Beginner Academy Complete (10/10)'
                : obCompleted > 0
                  ? `Beginner Academy · ${obCompleted}/10 lessons completed`
                  : 'New to chess? Start the interactive Beginner Academy'}
            </p>
            <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
              {obDone
                ? 'Revisit any piece movement, special move, or notation lesson anytime.'
                : 'Guided 10-lesson course covering piece moves, captures, checkmate, castling, strategy, and notation.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('learn')}
          className={`inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-xs font-bold transition ${
            isCartoon
              ? 'rounded-2xl bg-gradient-to-r from-pink-500 to-violet-500 text-white shadow-md hover:brightness-110'
              : 'rounded-xl bg-[#E5B85C] text-[#101827] hover:bg-[#f0c975]'
          }`}
        >
          {obCompleted > 0 && !obDone ? 'Resume Lessons' : obDone ? 'Review Lessons' : 'Start Tutorial'}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </section>

      {/* Phase 1 Daily Hub Quick Strip */}
      <section className="order-3 md:order-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Daily Puzzles', sub: '3 fresh free puzzles daily', icon: Puzzle, tone: 'from-pink-500 to-rose-500' },
          { label: 'Skill Profile', sub: '10 categories scored 0–100', icon: TrendingUp, tone: 'from-sky-500 to-indigo-500' },
          { label: 'Learning Paths', sub: '6 guided paths + bonuses', icon: Target, tone: 'from-emerald-500 to-teal-500' },
          { label: 'Daily Rewards', sub: '7-day calendar & goals', icon: Gift, tone: 'from-amber-400 to-orange-500' },
        ].map(({ label, sub, icon: Icon, tone }) => (
          <button
            key={label}
            type="button"
            onClick={() => onNavigate('hub')}
            className={`group flex items-center gap-3 p-3.5 text-left transition hover:-translate-y-0.5 ${
              isCartoon
                ? 'rounded-2xl border-2 border-violet-200/80 bg-white shadow-sm hover:border-pink-300 dark:border-violet-500/30 dark:bg-[#1E1B42]'
                : 'rounded-xl border border-slate-200 bg-white hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
            }`}
          >
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tone} text-white shadow-sm`}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">{label}</p>
              <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{sub}</p>
            </div>
          </button>
        ))}
      </section>

      {/* Phase 2 Coaching & Analysis Quick Strip */}
      <section className="order-4 md:order-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { sub: 'coach' as const, label: 'AI Chess Coach', subLabel: 'Ask live FEN & plan questions', icon: Bot },
          { sub: 'analyzer' as const, label: 'Game Analyzer', subLabel: 'Move-by-move accuracy & blunders', icon: Activity },
          { sub: 'reports' as const, label: 'Weekly Reports', subLabel: 'Weekly stats & check-in bonus', icon: BarChart3 },
          { sub: 'recommendations' as const, label: 'For You Plan', subLabel: 'Personalized next steps', icon: Compass },
        ].map(({ sub, label, subLabel, icon: Icon }) => (
          <button
            key={sub}
            type="button"
            onClick={() => (onOpenCoach ? onOpenCoach(sub) : onNavigate('coach'))}
            className={`group flex items-center gap-3 p-3.5 text-left transition hover:-translate-y-0.5 ${
              isCartoon
                ? 'rounded-2xl border-2 border-sky-200/80 bg-white shadow-sm hover:border-amber-300 dark:border-sky-500/30 dark:bg-[#1E1B42]'
                : 'rounded-xl border border-slate-200 bg-white hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-[#E5B85C] dark:bg-[#E5B85C]/15">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">{label}</p>
              <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{subLabel}</p>
            </div>
          </button>
        ))}
      </section>

      {/* Phase 3 & 4: Adventure, Vault & Tournaments Quick Strip */}
      <section className="order-5 md:order-4 grid gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('adventure')}
          className={`group flex items-center justify-between p-4 text-left transition hover:-translate-y-0.5 ${
            isCartoon
              ? 'rounded-3xl border-2 border-emerald-300/80 bg-gradient-to-r from-emerald-50/80 via-teal-50/60 to-white shadow-sm hover:border-emerald-400 dark:border-emerald-500/30 dark:from-[#132E27] dark:to-[#182235]'
              : 'rounded-2xl border border-slate-200 bg-white hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md">
              <MapPin className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-emerald-600 uppercase dark:text-emerald-400">Progression Map</p>
              <h4 className="truncate text-sm font-black text-slate-900 dark:text-white">Adventure Mode</h4>
              <p className="truncate text-xs text-slate-500 dark:text-[#AAB7C9]">6 fantasy worlds · 30 levels</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-emerald-500" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customization')}
          className={`group flex items-center justify-between p-4 text-left transition hover:-translate-y-0.5 ${
            isCartoon
              ? 'rounded-3xl border-2 border-pink-300/80 bg-gradient-to-r from-pink-50/80 via-purple-50/60 to-white shadow-sm hover:border-pink-400 dark:border-pink-500/30 dark:from-[#2A1835] dark:to-[#182235]'
              : 'rounded-2xl border border-slate-200 bg-white hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 to-purple-600 text-white shadow-md">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-pink-600 uppercase dark:text-pink-400">Identity Vault</p>
              <h4 className="truncate text-sm font-black text-slate-900 dark:text-white">Avatars &amp; Themes</h4>
              <p className="truncate text-xs text-slate-500 dark:text-[#AAB7C9]">Avatars, frames, titles &amp; boards</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-pink-500" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('compete')}
          className={`group flex items-center justify-between p-4 text-left transition hover:-translate-y-0.5 ${
            isCartoon
              ? 'rounded-3xl border-2 border-amber-300/80 bg-gradient-to-r from-amber-50/80 via-orange-50/60 to-white shadow-sm hover:border-amber-400 dark:border-amber-500/30 dark:from-[#2B2014] dark:to-[#182235]'
              : 'rounded-2xl border border-slate-200 bg-white hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md">
              <Trophy className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-amber-600 uppercase dark:text-amber-400">Divisions Arena</p>
              <h4 className="truncate text-sm font-black text-slate-900 dark:text-white">Weekly Tournaments</h4>
              <p className="truncate text-xs text-slate-500 dark:text-[#AAB7C9]">Verified brackets &amp; prize claims</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-amber-500" />
        </button>
      </section>

      {/* Main Hero Banner */}
      <section
        className={`order-1 md:order-5 relative overflow-hidden p-4 sm:p-6 ${
          isCartoon
            ? 'rounded-3xl border-2 border-violet-200/80 bg-white shadow-[0_14px_38px_-14px_rgba(124,58,237,0.22)] dark:border-violet-500/35 dark:bg-[#1E1B42]'
            : 'rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-700/60 dark:bg-[#182235]'
        }`}
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex-1 space-y-2.5">
            <p
              className={`text-xs font-bold ${
                isCartoon ? 'text-pink-600 dark:text-pink-300' : 'text-[#B7821B] dark:text-[#E5B85C]'
              }`}
            >
              Level {rank.current.level} · {rank.current.title}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-[#F8FAFC]">
              Welcome back, {user.name.split(' ')[0]}
            </h1>
            <p className="max-w-xl text-sm text-slate-600 dark:text-[#AAB7C9]">
              Master openings with interactive move coaching, playful challenges, spaced repetition, and friendly AI sparring.
            </p>

            <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap sm:gap-2.5">
              {recommendedOpening && (
                <button
                  type="button"
                  onClick={() => onNavigate('openings', recommendedOpening.id)}
                  className={`inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold transition sm:w-auto ${
                    isCartoon
                      ? 'rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 text-white shadow-md hover:-translate-y-0.5 hover:brightness-105'
                      : 'rounded-xl bg-[#E5B85C] text-[#101827] hover:bg-[#f0c975]'
                  }`}
                >
                  <BookOpen className="h-4 w-4 shrink-0" />
                  <span className="truncate">Study {recommendedOpening.name}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('play')}
                className={`inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition sm:w-auto ${
                  isCartoon
                    ? 'rounded-2xl border-2 border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 dark:border-sky-400/50 dark:bg-sky-500/15 dark:text-sky-100'
                    : 'rounded-xl border border-slate-300 bg-white text-slate-800 hover:border-[#E5B85C] dark:border-slate-600/70 dark:bg-[#202D42] dark:text-[#F8FAFC]'
                }`}
              >
                <Play className="h-4 w-4" />
                Play vs Engine
              </button>
              <button
                type="button"
                onClick={() => onNavigate('rooms')}
                className={`inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition sm:w-auto ${
                  isCartoon
                    ? 'rounded-2xl border-2 border-violet-300 bg-violet-50 text-violet-900 hover:bg-violet-100 dark:border-violet-400/50 dark:bg-violet-500/15 dark:text-violet-100'
                    : 'rounded-xl border border-slate-300 bg-white text-slate-800 hover:border-[#E5B85C] dark:border-slate-600/70 dark:bg-[#202D42] dark:text-[#F8FAFC]'
                }`}
              >
                <Users className="h-4 w-4" />
                Play a Friend
              </button>
              <button
                type="button"
                onClick={openThemeModal}
                className={`inline-flex w-full items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-bold transition sm:w-auto ${
                  isCartoon
                    ? 'rounded-2xl border-2 border-pink-300 bg-pink-50 text-pink-800 hover:bg-pink-100 dark:border-pink-400/50 dark:bg-pink-500/15 dark:text-pink-100'
                    : 'rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                {isCartoon ? `Cartoon · ${activeBoardTheme.name}` : 'Switch Theme'}
              </button>
            </div>
          </div>

          {/* Live Featured Mini Board Preview */}
          {recommendedOpening && (
            <button
              type="button"
              onClick={() => onNavigate('openings', recommendedOpening.id)}
              className="group hidden shrink-0 flex-col items-center gap-2 lg:flex"
            >
              <div className="transition-transform duration-200 group-hover:scale-105">
                <MiniChessPreview
                  moves={recommendedOpening.variations[0]?.moves.slice(0, 6).map((m) => m.san) || []}
                  orientation={recommendedOpening.side === 'Black' ? 'b' : 'w'}
                  className="h-32 w-32 shadow-lg"
                />
              </div>
              <span className="text-[11px] font-semibold text-slate-500 group-hover:text-pink-500 dark:text-[#AAB7C9]">
                Featured: {recommendedOpening.name}
              </span>
            </button>
          )}
        </div>

        {/* XP Rank Progress Bar */}
        <div
          className={`mt-6 p-4 ${
            isCartoon
              ? 'rounded-2xl border border-violet-200/80 bg-gradient-to-r from-violet-50 via-white to-pink-50 dark:border-violet-500/30 dark:from-[#261F4D] dark:via-[#1E1B42] dark:to-[#2D1E45]'
              : 'rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-bold text-slate-800 dark:text-[#F8FAFC]">
              {rank.current.title} Progress
            </span>
            <span className="font-mono text-slate-600 tabular-nums dark:text-[#AAB7C9]">
              {user.xp.toLocaleString()} XP
              {rank.current.nextXp ? ` / ${rank.current.nextXp.toLocaleString()} XP (${rank.xpNeededForNext} to next level)` : ' · Max Rank'}
            </span>
          </div>
          <div
            className={`w-full overflow-hidden rounded-full ${
              isCartoon ? 'h-3.5 bg-violet-100 dark:bg-[#12102A]' : 'h-2.5 bg-slate-200 dark:bg-[#101827]'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isCartoon
                  ? 'bg-gradient-to-r from-sky-400 via-violet-500 to-pink-500'
                  : 'bg-gradient-to-r from-[#C89632] to-[#E5B85C]'
              }`}
              style={{ width: `${Math.max(rank.progressPct, isCartoon ? 3 : 0)}%` }}
            />
          </div>
        </div>
      </section>

      {/* Key Metrics */}
      <section className="order-6 grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <div
          className={`p-3 sm:p-4 ${
            isCartoon
              ? 'rounded-3xl border-2 border-amber-200 bg-amber-50/70 dark:border-amber-400/35 dark:bg-[#281F3D]'
              : 'rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#AAB7C9]">
            <span>Daily Streak</span>
            <Flame className="h-4 w-4 text-orange-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {user.streakDays} {user.streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
            Goal: {user.dailyXpEarned}/{user.dailyGoalXp} XP ({totalGoalPct}%)
          </p>
        </div>

        <div
          className={`p-4 ${
            isCartoon
              ? 'rounded-3xl border-2 border-emerald-200 bg-emerald-50/70 dark:border-emerald-400/35 dark:bg-[#192E3B]'
              : 'rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#AAB7C9]">
            <span>Reviews Due</span>
            <RefreshCw className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {dueReviews}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('train')}
            className={`mt-1 text-xs font-semibold hover:underline ${
              isCartoon ? 'text-emerald-700 dark:text-emerald-300' : 'text-[#B7821B] dark:text-[#E5B85C]'
            }`}
          >
            {dueReviews > 0 ? 'Start spaced review' : 'All caught up'}
          </button>
        </div>

        <div
          className={`p-4 ${
            isCartoon
              ? 'rounded-3xl border-2 border-violet-200 bg-violet-50/70 dark:border-violet-400/35 dark:bg-[#231D47]'
              : 'rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#AAB7C9]">
            <span>Openings Mastered</span>
            <Trophy className="h-4 w-4 text-violet-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {masteredCount} / {openings.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">Weighted 85%+ threshold</p>
        </div>

        <div
          className={`p-4 ${
            isCartoon
              ? 'rounded-3xl border-2 border-sky-200 bg-sky-50/70 dark:border-sky-400/35 dark:bg-[#192847]'
              : 'rounded-xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#AAB7C9]">
            <span>Challenge Accuracy</span>
            <Target className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {challengeAccuracy}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
            {user.challengeStats.correct} correct · {user.challengeStats.incorrect} missed
          </p>
        </div>
      </section>

      {/* Main Split Grid — Mobile-First Responsive Layout */}
      <div className="order-7 grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
        {/* 1. Daily Challenge: Priority Action on Mobile, Top-Right on Desktop */}
        <section
          className={`order-1 lg:order-2 lg:col-span-1 p-4 sm:p-5 flex flex-col justify-between ${
            isCartoon
              ? 'rounded-3xl border-2 border-pink-200 bg-gradient-to-br from-pink-50 via-white to-amber-50 shadow-sm dark:border-pink-400/35 dark:from-[#2C1C45] dark:via-[#1E1B42] dark:to-[#2B2040]'
              : 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    isCartoon ? 'bg-pink-500 text-white shadow-xs' : 'bg-[#E5B85C]/20 text-[#B7821B] dark:text-[#E5B85C]'
                  }`}
                >
                  <Target className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Daily Challenge</h2>
                  <p className="text-[10px] text-slate-500 dark:text-[#AAB7C9]">Solve today's key move</p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-full ${
                  dailyDone
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : isCartoon
                      ? 'bg-pink-500/15 text-pink-600 dark:text-pink-300'
                      : 'bg-[#B7821B]/15 text-[#B7821B] dark:text-[#E5B85C]'
                }`}
              >
                {dailyDone ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Completed</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>+75 XP</span>
                  </>
                )}
              </span>
            </div>

            {/* Mobile Board Preview + Contextual Header */}
            <div className="mt-3.5 flex items-center gap-3 rounded-2xl bg-slate-50/90 p-3 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-700/50">
              <MiniChessPreview
                fen={daily.fen}
                className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl shadow-xs"
              />
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                  {daily.openingName}
                </span>
                <p className="mt-0.5 text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 dark:text-[#F8FAFC]">
                  {daily.title}
                </p>
                {daily.hint && (
                  <p className="mt-1 text-[11px] text-pink-600 dark:text-pink-300 font-medium truncate">
                    💡 {daily.hint}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 px-4 py-3 text-xs sm:text-sm font-bold transition active:scale-[0.98] ${
                isCartoon
                  ? 'rounded-2xl bg-gradient-to-r from-pink-500 to-orange-400 text-white shadow-md hover:brightness-105'
                  : 'rounded-xl bg-[#101827] text-[#F8FAFC] hover:bg-slate-800 dark:bg-[#E5B85C] dark:text-[#101827] dark:hover:bg-[#f0c975]'
              }`}
            >
              {dailyDone ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>Replay Challenge</span>
                </>
              ) : (
                <>
                  <span>Solve Today’s Move</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
            <p className="mt-2 text-center text-[10px] text-slate-500 dark:text-slate-400">
              Resets at 00:00 UTC · Streaks extend upon completion
            </p>
          </div>
        </section>

        {/* 2. 14-Day Study Calendar: Touch-Interactive Habit Tracking */}
        <section
          className={`order-2 lg:order-3 lg:col-span-1 p-4 sm:p-5 flex flex-col justify-between ${
            isCartoon
              ? 'rounded-3xl border-2 border-slate-200/80 bg-white shadow-sm dark:border-violet-500/25 dark:bg-[#1E1B42]'
              : 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    isCartoon ? 'bg-violet-500 text-white shadow-xs' : 'bg-[#E5B85C]/20 text-[#B7821B] dark:text-[#E5B85C]'
                  }`}
                >
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC]">14-Day Study Calendar</h2>
                  <p className="text-[10px] text-slate-500 dark:text-[#AAB7C9]">Tap any day to see study stats</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full tabular-nums">
                {activeDaysLast14}/14 Active
              </span>
            </div>

            {/* 7-column Touch-Friendly Calendar Grid */}
            <div className="mt-3.5 grid grid-cols-7 gap-1.5 sm:gap-2">
              {last14.map((d) => {
                const isSelected = d.iso === selectedCalendarIso;
                const intensity =
                  d.xp === 0
                    ? 'bg-slate-100 text-slate-400 dark:bg-[#101827] dark:text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-800'
                    : d.xp >= 80
                      ? isCartoon
                        ? 'bg-emerald-400 text-slate-950 font-black shadow-xs'
                        : 'bg-[#22C55E] text-[#101827] font-black shadow-xs'
                      : d.xp >= 40
                        ? isCartoon
                          ? 'bg-pink-400 text-white font-bold'
                          : 'bg-[#E5B85C] text-[#101827] font-bold'
                        : isCartoon
                          ? 'bg-violet-300 text-slate-900 font-semibold'
                          : 'bg-[#E5B85C]/45 text-slate-900 dark:text-white font-semibold';

                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setSelectedCalendarIso(d.iso)}
                    aria-label={`${d.fullDate}: ${d.xp} XP earned`}
                    className={`relative flex min-h-[44px] flex-col items-center justify-center rounded-xl p-1 text-center transition-all active:scale-95 ${
                      isSelected
                        ? isCartoon
                          ? 'ring-2 ring-violet-500 ring-offset-2 dark:ring-offset-[#1E1B42] scale-105 shadow-sm z-10'
                          : 'ring-2 ring-[#E5B85C] ring-offset-2 dark:ring-offset-[#202D42] scale-105 shadow-sm z-10'
                        : ''
                    } ${intensity}`}
                  >
                    <span className="text-[9px] font-semibold uppercase leading-none opacity-80">
                      {d.weekdayNarrow}
                    </span>
                    <span className="mt-1 text-xs sm:text-sm font-extrabold tabular-nums leading-none">
                      {d.dayNumber}
                    </span>
                    {d.isToday && (
                      <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75"></span>
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-violet-600"></span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Interactive Selected Day Details Drawer */}
            <div className="mt-3.5 flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/90 px-3.5 py-2.5 text-xs dark:border-slate-700/60 dark:bg-slate-800/50">
              <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                <span>{selectedDay.fullDate}</span>
                {selectedDay.isToday && (
                  <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                    Today
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                {selectedDay.xp > 0 ? (
                  <span className="flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                    <Flame className="h-3.5 w-3.5 text-orange-500" />
                    +{selectedDay.xp} XP
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">Rest Day (0 XP)</span>
                )}
              </div>
            </div>
          </div>

          {/* Legend & 14-day total */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-700" />
                <span>0 XP</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-violet-400 dark:bg-violet-500" />
                <span>40+</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400 dark:bg-emerald-500" />
                <span>80+</span>
              </span>
            </div>
            <span className="font-semibold tabular-nums">+{totalXpLast14} XP total</span>
          </div>
        </section>

        {/* 3. Opening Mastery: Ergonomic Touch Cards with Filters & 2-Line Layout */}
        <section
          className={`order-3 lg:order-1 lg:col-span-2 lg:row-span-3 p-4 sm:p-5 flex flex-col justify-between ${
            isCartoon
              ? 'rounded-3xl border-2 border-slate-200/80 bg-white shadow-sm dark:border-violet-500/25 dark:bg-[#1E1B42]'
              : 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div>
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    isCartoon ? 'bg-pink-500 text-white shadow-xs' : 'bg-[#E5B85C]/20 text-[#B7821B] dark:text-[#E5B85C]'
                  }`}
                >
                  <TrendingUp className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Opening Mastery
                  </h2>
                  <span className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    {masteredCount} of {openings.length} Mastered (85%+ score)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('openings')}
                className={`inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold hover:underline ${
                  isCartoon ? 'text-violet-600 dark:text-violet-300' : 'text-[#B7821B] dark:text-[#E5B85C]'
                }`}
              >
                <span>View all ({openings.length})</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Mobile Filter Segmented Bar */}
            <div className="mb-3.5 flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-xs font-medium dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setOpeningFilter('all')}
                className={`min-h-[36px] flex-1 rounded-lg px-2.5 py-1.5 text-center font-bold transition whitespace-nowrap ${
                  openingFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                All ({openings.length})
              </button>
              <button
                type="button"
                onClick={() => setOpeningFilter('in_progress')}
                className={`min-h-[36px] flex-1 rounded-lg px-2.5 py-1.5 text-center font-bold transition whitespace-nowrap ${
                  openingFilter === 'in_progress'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                In Progress
              </button>
              <button
                type="button"
                onClick={() => setOpeningFilter('mastered')}
                className={`min-h-[36px] flex-1 rounded-lg px-2.5 py-1.5 text-center font-bold transition whitespace-nowrap ${
                  openingFilter === 'mastered'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Mastered ({masteredCount})
              </button>
            </div>

            {/* Openings List Optimized for Touch & Mobile Viewports */}
            <div className="space-y-2.5">
              {displayedOpenings.map((op) => {
                const m = user.mastery[op.id];
                const score = m?.masteryScore ?? 0;
                const isMastered = score >= 85;

                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => onNavigate('openings', op.id)}
                    className={`flex w-full items-center gap-3 p-3 sm:p-3.5 text-left transition active:scale-[0.99] ${
                      isCartoon
                        ? 'rounded-2xl border border-slate-200/90 bg-slate-50/70 hover:border-pink-400 hover:bg-white hover:shadow-sm dark:border-violet-500/20 dark:bg-[#26214D] dark:hover:border-pink-400'
                        : 'rounded-xl border border-slate-200 bg-slate-50 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
                    }`}
                  >
                    <MiniChessPreview
                      moves={op.variations[0]?.moves.slice(0, 4).map((mv) => mv.san) || []}
                      orientation={op.side === 'Black' ? 'b' : 'w'}
                      className="h-12 w-12 sm:h-14 sm:w-14 shrink-0 rounded-xl shadow-xs"
                    />

                    <div className="min-w-0 flex-1">
                      {/* Line 1: Title and Score */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                          {op.name}
                        </span>
                        {isMastered ? (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            <Check className="h-3 w-3" />
                            <span>{score}%</span>
                          </span>
                        ) : (
                          <span className="shrink-0 font-mono text-xs sm:text-sm font-bold text-slate-700 tabular-nums dark:text-[#E5B85C]">
                            {score}%
                          </span>
                        )}
                      </div>

                      {/* Line 2: Responsive Clean Metadata */}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#AAB7C9]">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">{op.eco}</span>
                        <span>·</span>
                        <span>{op.side}</span>
                        <span>·</span>
                        <span className={diffAccent(op.difficulty)}>{op.difficulty}</span>
                        {m?.reviewCount ? (
                          <>
                            <span className="hidden sm:inline">·</span>
                            <span className="hidden sm:inline">{m.reviewCount} reviews</span>
                          </>
                        ) : null}
                      </div>

                      {/* Line 3: Progress Bar */}
                      <div
                        className={`mt-2 w-full overflow-hidden rounded-full ${
                          isCartoon ? 'h-2 bg-violet-100 dark:bg-[#12102A]' : 'h-1.5 bg-slate-200 dark:bg-[#101827]'
                        }`}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isMastered
                              ? 'bg-emerald-500'
                              : isCartoon
                                ? 'bg-gradient-to-r from-sky-400 to-violet-500'
                                : 'bg-[#E5B85C]'
                          }`}
                          style={{ width: `${Math.max(score, 3)}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expand/Collapse Openings Button on Mobile */}
          {filteredOpenings.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllOpenings(!showAllOpenings)}
              className="mt-3.5 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>{showAllOpenings ? 'Show Fewer Openings' : `Show All (${filteredOpenings.length})`}</span>
              {showAllOpenings ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </section>

        {/* 4. Achievements: Milestones & Goals with Progress & Expand Toggle */}
        <section
          className={`order-4 lg:order-4 lg:col-span-1 p-4 sm:p-5 flex flex-col justify-between ${
            isCartoon
              ? 'rounded-3xl border-2 border-slate-200/80 bg-white shadow-sm dark:border-violet-500/25 dark:bg-[#1E1B42]'
              : 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    isCartoon ? 'bg-amber-500 text-white shadow-xs' : 'bg-[#E5B85C]/20 text-[#B7821B] dark:text-[#E5B85C]'
                  }`}
                >
                  <Award className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Achievements</h2>
                  <p className="text-[10px] text-slate-500 dark:text-[#AAB7C9]">Milestones & bonus XP</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full tabular-nums">
                {unlockedAchievements.length}/{user.achievements.length} Unlocked
              </span>
            </div>

            {/* Overall Achievement Completion Bar */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>Milestone Journey</span>
                <span className="font-mono tabular-nums">{achievementPct}% Complete</span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isCartoon ? 'bg-gradient-to-r from-amber-400 to-pink-500' : 'bg-[#E5B85C]'
                  }`}
                  style={{ width: `${Math.max(achievementPct, 3)}%` }}
                />
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="mt-3 flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs font-medium dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setAchievementFilter('all')}
                className={`min-h-[32px] flex-1 rounded-lg px-2.5 py-1 text-center font-bold transition ${
                  achievementFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                All ({user.achievements.length})
              </button>
              <button
                type="button"
                onClick={() => setAchievementFilter('unlocked')}
                className={`min-h-[32px] flex-1 rounded-lg px-2.5 py-1 text-center font-bold transition ${
                  achievementFilter === 'unlocked'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Unlocked ({unlockedAchievements.length})
              </button>
              <button
                type="button"
                onClick={() => setAchievementFilter('locked')}
                className={`min-h-[32px] flex-1 rounded-lg px-2.5 py-1 text-center font-bold transition ${
                  achievementFilter === 'locked'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Locked
              </button>
            </div>

            {/* Achievement Cards */}
            <div className="mt-3 space-y-2">
              {displayedAchievements.map((a) => (
                <div
                  key={a.id}
                  className={`flex items-start gap-3 rounded-2xl border p-3 transition ${
                    a.unlocked
                      ? isCartoon
                        ? 'border-emerald-400/50 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/20'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-slate-200/90 bg-slate-50/80 text-slate-500 dark:border-slate-700/60 dark:bg-[#182235]/60 dark:text-[#AAB7C9]'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      a.unlocked
                        ? 'bg-gradient-to-br from-amber-400 to-emerald-500 text-white shadow-xs'
                        : 'bg-slate-200/80 text-slate-400 dark:bg-slate-800'
                    }`}
                  >
                    {a.unlocked ? <Trophy className="h-4 w-4" /> : <Lock className="h-3.5 w-3.5" />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs sm:text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {a.title}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                        +{a.xpBonus} XP
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500 dark:text-[#AAB7C9] line-clamp-2">
                      {a.description}
                    </p>
                    {a.unlocked && (
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3 w-3" />
                        <span>Completed</span>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Expand/Collapse Achievements Button on Mobile */}
          {filteredAchievements.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllAchievements(!showAllAchievements)}
              className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>
                {showAllAchievements
                  ? 'Show Fewer Achievements'
                  : `View All (${filteredAchievements.length}) Achievements`}
              </span>
              {showAllAchievements ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </section>
      </div>
    </div>
  );
};
