import React, { useMemo, useState } from 'react';
import { Award, Flame, Printer, Shield, Snowflake, Target } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FeatureLockGate } from './FeatureLockGate.tsx';
import { WeaknessRadarPanel } from './WeaknessRadarPanel.tsx';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';
import { academyApi } from '../../lib/api.ts';
import { getRankForXp } from '../../chess/ranks.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface StatsViewProps {
  user: AcademyUser;
  openings: Opening[];
  onReplaceUser?: (nextUser: AcademyUser) => void;
  onOpenWeeklyReport?: () => void;
}

export const StatsView: React.FC<StatsViewProps> = ({ user, openings, onReplaceUser, onOpenWeeklyReport }) => {
  const { streakFreezeCost, pointsBalance, isGuest, refresh: refreshUnlocks, requireAuth } =
    useFeatureUnlocks();
  const [buyingFreeze, setBuyingFreeze] = useState(false);
  const [freezeMsg, setFreezeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const masteryData = openings.map((op) => ({
    name: op.name.split(' ')[0],
    score: user.mastery[op.id]?.masteryScore ?? 0,
  }));

  const sortedMastery = [...openings].sort(
    (a, b) => (user.mastery[b.id]?.masteryScore ?? 0) - (user.mastery[a.id]?.masteryScore ?? 0)
  );
  const strongest = sortedMastery[0];
  const weakest = sortedMastery[sortedMastery.length - 1];

  const wins = user.games.filter((g) => g.result === 'win').length;
  const losses = user.games.filter((g) => g.result === 'loss').length;
  const draws = user.games.filter((g) => g.result === 'draw').length;
  const gamePie = [
    { name: 'Wins', value: wins, color: '#22C55E' },
    { name: 'Losses', value: losses, color: '#EF4444' },
    { name: 'Draws', value: draws, color: '#E5B85C' },
  ].filter((d) => d.value > 0);

  const avgQuiz =
    user.quizHistory.length > 0
      ? Math.round(user.quizHistory.reduce((acc, q) => acc + q.scorePct, 0) / user.quizHistory.length)
      : 0;

  const masteredCount = openings.filter(
    (op) => (user.mastery[op.id]?.masteryScore ?? 0) >= 80 || user.mastery[op.id]?.lessonCompleted
  ).length;
  const rankInfo = getRankForXp(user.xp).current;
  const dailyGoalXp = Math.max(50, user.dailyGoalXp || 100);
  const dailyPct = Math.min(100, Math.round(((user.dailyXpEarned || 0) / dailyGoalXp) * 100));
  const freezes = user.streakFreezes ?? 0;

  // Build 70-day activity heatmap from user.activityLog
  const heatmapDays = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of user.activityLog || []) {
      map.set(entry.date, (map.get(entry.date) || 0) + (entry.xp || 0));
    }
    const days: { date: string; xp: number }[] = [];
    const now = new Date();
    for (let i = 69; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      days.push({ date: iso, xp: map.get(iso) || 0 });
    }
    return days;
  }, [user.activityLog]);

  const handleBuyFreeze = async () => {
    if (isGuest) {
      requireAuth('Sign in to purchase Streak Freezes with academy points.');
      return;
    }
    setBuyingFreeze(true);
    setFreezeMsg(null);
    try {
      const res = await academyApi.buyStreakFreeze();
      if (res.user && onReplaceUser) onReplaceUser(res.user);
      await refreshUnlocks();
      setFreezeMsg({ ok: true, text: 'Streak Freeze added to your account!' });
    } catch (err) {
      setFreezeMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to purchase Streak Freeze.',
      });
    } finally {
      setBuyingFreeze(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Personal Statistics
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            Analytics derived directly from your recorded lessons, drills, quizzes, and practice games.
          </p>
        </div>
        {onOpenWeeklyReport && (
          <button
            type="button"
            onClick={onOpenWeeklyReport}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:brightness-105"
          >
            Open Weekly Progress Report
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Study Time</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {user.studyMinutes}m
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Avg. Quiz Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#22C55E] tabular-nums">{avgQuiz}%</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Strongest Opening</p>
          <p className="mt-1 truncate text-base font-bold text-slate-900 dark:text-[#E5B85C]">
            {strongest?.name || '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Needs Focus</p>
          <p className="mt-1 truncate text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
            {weakest?.name || '—'}
          </p>
        </div>
      </div>

      {/* Gated: Activity Heatmap & Daily XP Goal */}
      <FeatureLockGate featureId="activity_heatmap">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                70-Day Consistency Heatmap &amp; Daily Goal
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums dark:text-[#E5B85C]">
              Today: {user.dailyXpEarned || 0} / {dailyGoalXp} XP ({dailyPct}%)
            </span>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#101827]">
            <div
              className="h-full rounded-full bg-[#E5B85C] transition-all"
              style={{ width: `${dailyPct}%` }}
            />
          </div>

          <div className="mt-4 grid grid-cols-10 gap-1 sm:grid-cols-14 sm:gap-1.5">
            {heatmapDays.map((day) => {
              const tone =
                day.xp === 0
                  ? 'bg-slate-100 dark:bg-[#101827]'
                  : day.xp < 40
                    ? 'bg-[#E5B85C]/30'
                    : day.xp < 100
                      ? 'bg-[#E5B85C]/65'
                      : 'bg-[#E5B85C]';
              return (
                <div
                  key={day.date}
                  title={`${day.date}: ${day.xp} XP`}
                  className={`aspect-square rounded-[4px] ${tone}`}
                />
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-[#AAB7C9]">
            <span>10 weeks ago</span>
            <span className="flex items-center gap-1">
              Less
              <span className="h-2.5 w-2.5 rounded-[2px] bg-slate-100 dark:bg-[#101827]" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E5B85C]/30" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E5B85C]/65" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E5B85C]" />
              More
            </span>
            <span>Today</span>
          </div>
        </section>
      </FeatureLockGate>

      {/* Gated: Streak Freezes */}
      <FeatureLockGate featureId="streak_freezes">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15">
                <Snowflake className="h-5 w-5 text-sky-500" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Streak Freezes
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">
                  Automatically protects your <strong className="font-mono">{user.streakDays}-day</strong> streak if you miss a day of study. Hold up to 5 freezes at once.
                </p>
                <div className="mt-2 flex items-center gap-1.5">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border text-xs ${
                        idx < freezes
                          ? 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-300'
                          : 'border-slate-200 bg-slate-50 text-slate-300 dark:border-slate-700 dark:bg-[#101827] dark:text-slate-600'
                      }`}
                    >
                      <Shield className="h-3.5 w-3.5" />
                    </span>
                  ))}
                  <span className="ml-2 font-mono text-xs font-semibold text-slate-700 tabular-nums dark:text-[#F8FAFC]">
                    {freezes} / 5 armed
                  </span>
                </div>
                {freezeMsg && (
                  <p
                    className={`mt-2 text-xs font-medium ${
                      freezeMsg.ok ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {freezeMsg.text}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={buyingFreeze || freezes >= 5 || (!isGuest && pointsBalance < streakFreezeCost)}
              onClick={() => void handleBuyFreeze()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Flame className="h-3.5 w-3.5" />
              {freezes >= 5 ? 'Max Armed' : buyingFreeze ? 'Buying…' : `Buy Freeze (${streakFreezeCost} pts)`}
            </button>
          </div>
        </section>
      </FeatureLockGate>

      {/* Gated: Weakness Radar & 7-Day Study Plan */}
      <FeatureLockGate featureId="weakness_radar">
        <WeaknessRadarPanel user={user} openings={openings} />
      </FeatureLockGate>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Recent XP Activity
          </h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={user.activityLog}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#94A3B8" />
                <YAxis tick={{ fontSize: 10 }} stroke="#94A3B8" />
                <Tooltip />
                <Bar dataKey="xp" fill="#E5B85C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Mastery by Opening (%)
          </h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={masteryData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#94A3B8" />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} stroke="#94A3B8" />
                <Tooltip />
                <Bar dataKey="score" fill="#22C55E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
          Practice Game Outcomes ({user.games.length} total)
        </h2>
        {gamePie.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-[#AAB7C9]">
            Play games in the Practice Arena to populate your win/loss/draw chart.
          </p>
        ) : (
          <div className="flex flex-col items-center gap-6 sm:flex-row">
            <div className="h-44 w-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={gamePie} dataKey="value" nameKey="name" innerRadius={40} outerRadius={68}>
                    {gamePie.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex gap-6 font-mono text-sm tabular-nums">
              <span className="text-[#22C55E]">Wins: {wins}</span>
              <span className="text-[#EF4444]">Losses: {losses}</span>
              <span className="text-[#E5B85C]">Draws: {draws}</span>
            </div>
          </div>
        )}
      </section>

      {/* Gated: Printable Mastery Certificate */}
      <FeatureLockGate featureId="certificates">
        <section className="print-certificate rounded-2xl border-2 border-[#E5B85C]/60 bg-white p-6 dark:bg-[#182235]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-amber-700 dark:text-[#E5B85C]">
                <Award className="h-5 w-5" />
                <span className="text-xs font-bold tracking-widest uppercase">
                  Gambit Academy Certificate
                </span>
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                {user.name}
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
                Has achieved rank <strong>Level {rankInfo.level} · {rankInfo.title}</strong> with{' '}
                <strong className="font-mono">{user.xp.toLocaleString()} XP</strong>, completing{' '}
                <strong className="font-mono">{masteredCount}</strong> of{' '}
                <strong className="font-mono">{openings.length}</strong> openings at an average quiz accuracy of{' '}
                <strong className="font-mono">{avgQuiz}%</strong>.
              </p>
              <p className="pt-2 font-mono text-[11px] text-slate-400">
                Issued {new Date().toLocaleDateString()} · Gambit Academy Official Training Record
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975]"
            >
              <Printer className="h-3.5 w-3.5" /> Print / Save PDF
            </button>
          </div>
        </section>
      </FeatureLockGate>
    </div>
  );
};

