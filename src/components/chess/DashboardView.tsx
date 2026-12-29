import React from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Compass,
  Flame,
  Gift,
  GraduationCap,
  MapPin,
  Palette,
  Play,
  Puzzle,
  RefreshCw,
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

  const activityMap = new Map(user.activityLog.map((a) => [a.date, a.xp]));
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (13 - i));
    const iso = d.toISOString().slice(0, 10);
    return { iso, label: d.toLocaleDateString('en-US', { weekday: 'narrow' }), xp: activityMap.get(iso) || 0 };
  });

  const unlockedAchievements = user.achievements.filter((a) => a.unlocked);
  const obCompleted = user.onboarding?.completedLessonIds?.length || 0;
  const obDone = obCompleted >= 10;

  const diffAccent = (diff: Opening['difficulty']) => {
    if (diff === 'Beginner') return 'text-emerald-600 dark:text-emerald-400';
    if (diff === 'Intermediate') return 'text-sky-600 dark:text-sky-400';
    return 'text-violet-600 dark:text-violet-400';
  };

  return (
    <div className="space-y-6">
      {/* Beginner Academy Quick Banner */}
      <section
        className={`flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center ${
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
      <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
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
      <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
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
      <section className="grid gap-2.5 sm:grid-cols-3">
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
        className={`relative overflow-hidden p-4 sm:p-6 ${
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
      <section className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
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

      {/* Main Split Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Opening Mastery Breakdown */}
        <section
          className={`p-5 lg:col-span-2 ${
            isCartoon
              ? 'rounded-3xl border-2 border-slate-200/80 bg-white shadow-sm dark:border-violet-500/25 dark:bg-[#1E1B42]'
              : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className={`h-4 w-4 ${isCartoon ? 'text-pink-500' : 'text-[#C6922B] dark:text-[#E5B85C]'}`} />
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Opening Mastery</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('openings')}
              className={`text-xs font-semibold hover:underline ${
                isCartoon ? 'text-violet-600 dark:text-violet-300' : 'text-[#B7821B] dark:text-[#E5B85C]'
              }`}
            >
              View all openings
            </button>
          </div>
          <div className="space-y-3">
            {openings.slice(0, 6).map((op) => {
              const m = user.mastery[op.id];
              const score = m?.masteryScore ?? 0;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onNavigate('openings', op.id)}
                  className={`flex w-full items-center gap-3 p-3 text-left transition ${
                    isCartoon
                      ? 'rounded-2xl border border-slate-200 bg-slate-50/70 hover:-translate-y-0.5 hover:border-pink-400 hover:bg-white hover:shadow-sm dark:border-violet-500/20 dark:bg-[#26214D] dark:hover:border-pink-400'
                      : 'rounded-xl border border-slate-200 bg-slate-50 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235]'
                  }`}
                >
                  {isCartoon && (
                    <MiniChessPreview
                      moves={op.variations[0]?.moves.slice(0, 4).map((mv) => mv.san) || []}
                      orientation={op.side === 'Black' ? 'b' : 'w'}
                      className="h-11 w-11 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0 truncate">
                        <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{op.name}</span>
                        <span className="ml-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                          {op.eco} · {op.side} ·{' '}
                          <span className={diffAccent(op.difficulty)}>{op.difficulty}</span>
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-700 tabular-nums dark:text-[#E5B85C]">
                        {score}%
                      </span>
                    </div>
                    <div className={`mt-2 w-full overflow-hidden rounded-full ${isCartoon ? 'h-2 bg-violet-100 dark:bg-[#12102A]' : 'h-1.5 bg-slate-200 dark:bg-[#101827]'}`}>
                      <div
                        className={`h-full rounded-full transition-all ${
                          score >= 85
                            ? 'bg-emerald-500'
                            : isCartoon
                              ? 'bg-gradient-to-r from-sky-400 to-violet-500'
                              : 'bg-[#E5B85C]'
                        }`}
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right Column: Daily Challenge + Activity + Achievements */}
        <div className="space-y-6">
          <section
            className={`p-5 ${
              isCartoon
                ? 'rounded-3xl border-2 border-pink-200 bg-gradient-to-br from-pink-50 via-white to-amber-50 dark:border-pink-400/35 dark:from-[#2C1C45] dark:via-[#1E1B42] dark:to-[#2B2040]'
                : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Daily Challenge</h2>
              <span
                className={`text-xs font-bold ${
                  dailyDone ? 'text-emerald-500' : isCartoon ? 'text-pink-600 dark:text-pink-300' : 'text-[#B7821B] dark:text-[#E5B85C]'
                }`}
              >
                {dailyDone ? 'Completed' : '+75 XP'}
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-[#F8FAFC]">{daily.title}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">{daily.openingName}</p>
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className={`mt-4 inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold transition ${
                isCartoon
                  ? 'rounded-2xl bg-gradient-to-r from-pink-500 to-orange-400 text-white shadow-md hover:brightness-105'
                  : 'rounded-xl bg-[#101827] text-[#F8FAFC] hover:bg-slate-800 dark:bg-[#E5B85C] dark:text-[#101827] dark:hover:bg-[#f0c975]'
              }`}
            >
              {dailyDone ? 'Replay Challenge' : 'Solve Today’s Move'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>

          <section
            className={`p-5 ${
              isCartoon
                ? 'rounded-3xl border-2 border-slate-200/80 bg-white dark:border-violet-500/25 dark:bg-[#1E1B42]'
                : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
            }`}
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">14-Day Study Calendar</h2>
            <div className="mt-3 grid grid-cols-7 gap-1.5">
              {last14.map((d) => {
                const intensity =
                  d.xp === 0
                    ? 'bg-slate-100 text-slate-400 dark:bg-[#101827] dark:text-slate-600'
                    : d.xp >= 80
                      ? isCartoon
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-[#22C55E] text-[#101827]'
                      : d.xp >= 40
                        ? isCartoon
                          ? 'bg-pink-400 text-white'
                          : 'bg-[#E5B85C] text-[#101827]'
                        : isCartoon
                          ? 'bg-violet-300 text-slate-900'
                          : 'bg-[#E5B85C]/45 text-slate-900 dark:text-white';
                return (
                  <div
                    key={d.iso}
                    title={`${d.iso}: ${d.xp} XP`}
                    className={`flex aspect-square flex-col items-center justify-center text-[10px] font-bold tabular-nums ${
                      isCartoon ? 'rounded-xl' : 'rounded-md'
                    } ${intensity}`}
                  >
                    <span>{d.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section
            className={`p-5 ${
              isCartoon
                ? 'rounded-3xl border-2 border-slate-200/80 bg-white dark:border-violet-500/25 dark:bg-[#1E1B42]'
                : 'rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className={`h-4 w-4 ${isCartoon ? 'text-amber-500' : 'text-[#C6922B] dark:text-[#E5B85C]'}`} />
                <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Achievements</h2>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                {unlockedAchievements.length}/{user.achievements.length}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {user.achievements.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className={`border px-3 py-2 text-xs ${
                    isCartoon ? 'rounded-2xl' : 'rounded-lg'
                  } ${
                    a.unlocked
                      ? 'border-emerald-400/50 bg-emerald-500/10 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>{a.title}</span>
                    <span className="font-mono tabular-nums">+{a.xpBonus} XP</span>
                  </div>
                  <p className="mt-0.5 opacity-80">{a.description}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
