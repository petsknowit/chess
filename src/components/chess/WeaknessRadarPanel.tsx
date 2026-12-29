import React, { useMemo } from 'react';
import { Activity, Calendar, Target } from 'lucide-react';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface WeaknessRadarPanelProps {
  user: AcademyUser;
  openings: Opening[];
}

export const WeaknessRadarPanel: React.FC<WeaknessRadarPanelProps> = ({ user, openings }) => {
  const analysis = useMemo(() => {
    const practiced = openings
      .map((op) => ({ op, m: user.mastery[op.id] }))
      .filter((x) => Boolean(x.m));

    const avgMove =
      practiced.length > 0
        ? Math.round(practiced.reduce((acc, x) => acc + (x.m?.moveAccuracy ?? 0), 0) / practiced.length)
        : 0;
    const avgMemory =
      practiced.length > 0
        ? Math.round(practiced.reduce((acc, x) => acc + (x.m?.memoryAccuracy ?? 0), 0) / practiced.length)
        : 0;
    const avgQuiz =
      user.quizHistory.length > 0
        ? Math.round(user.quizHistory.reduce((acc, q) => acc + q.scorePct, 0) / user.quizHistory.length)
        : practiced.length > 0
          ? Math.round(practiced.reduce((acc, x) => acc + (x.m?.quizScore ?? 0), 0) / practiced.length)
          : 0;
    const winRate =
      user.games.length > 0
        ? Math.round((user.games.filter((g) => g.result === 'win').length / user.games.length) * 100)
        : 0;

    const weakest = [...openings]
      .sort((a, b) => (user.mastery[a.id]?.masteryScore ?? 0) - (user.mastery[b.id]?.masteryScore ?? 0))
      .slice(0, 4);

    const dueCount = (user.reviewQueue || []).filter((r) => new Date(r.dueAt).getTime() <= Date.now()).length;
    const blunderCount = (user.reviewQueue || []).filter((r) => r.source === 'blunder').length;

    const plan = [
      { day: 'Day 1', task: dueCount > 0 ? `Clear ${dueCount} due spaced-repetition reviews` : `Complete tutorial: ${weakest[0]?.name || 'Italian Game'}`, focus: 'Recall' },
      { day: 'Day 2', task: `Memory drill on ${weakest[0]?.name || 'your lowest opening'} (aim for 85%+)`, focus: 'Memory' },
      { day: 'Day 3', task: 'Run 10 Trap Gauntlet drills to sharpen opening punishment tactics', focus: 'Tactics' },
      { day: 'Day 4', task: `Read Strategy Guide & take Quiz: ${weakest[1]?.name || 'Sicilian Defense'}`, focus: 'Strategy' },
      { day: 'Day 5', task: blunderCount > 0 ? `Review ${blunderCount} saved game blunders vs engine` : 'Play 2 Rapid games vs AI Personality Lab', focus: 'Play' },
      { day: 'Day 6', task: 'Complete 3 Endgame Mastery Drills (opposition & rook checks)', focus: 'Endgame' },
      { day: 'Day 7', task: 'Audit Repertoire Gaps & retake weakest opening quiz', focus: 'Review' },
    ];

    return { avgMove, avgMemory, avgQuiz, winRate, weakest, dueCount, blunderCount, plan };
  }, [user, openings]);

  const bars = [
    { label: 'Tutorial Move Accuracy', value: analysis.avgMove, color: 'bg-[#E5B85C]' },
    { label: 'Memory Recall', value: analysis.avgMemory, color: 'bg-sky-500' },
    { label: 'Quiz Understanding', value: analysis.avgQuiz, color: 'bg-[#22C55E]' },
    { label: 'Practice Win Rate', value: analysis.winRate, color: 'bg-violet-500' },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5 dark:border-slate-700/60 dark:bg-[#202D42]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#E5B85C]" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Weakness Radar &amp; 7-Day Study Plan
          </h2>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#AAB7C9]">
          {analysis.dueCount} due · {analysis.blunderCount} game mistakes queued
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-xs font-semibold text-slate-700 dark:text-[#CBD5E1]">Skill Pillar Breakdown</p>
          {bars.map((b) => (
            <div key={b.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-[#AAB7C9]">{b.label}</span>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">{b.value}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#101827]">
                <div className={`h-full rounded-full ${b.color}`} style={{ width: `${Math.min(100, b.value)}%` }} />
              </div>
            </div>
          ))}

          <div className="pt-2">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#CBD5E1]">
              <Target className="h-3.5 w-3.5 text-[#E5B85C]" /> Priority Openings to Strengthen
            </p>
            <div className="grid grid-cols-2 gap-2">
              {analysis.weakest.map((op) => (
                <div
                  key={op.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#182235]"
                >
                  <span className="truncate text-slate-800 dark:text-[#F8FAFC]">{op.name}</span>
                  <span className="ml-2 shrink-0 font-mono font-semibold tabular-nums text-amber-600 dark:text-[#E5B85C]">
                    {user.mastery[op.id]?.masteryScore ?? 0}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-[#CBD5E1]">
            <Calendar className="h-3.5 w-3.5 text-[#E5B85C]" /> Personalized 7-Day Queue
          </p>
          <div className="space-y-1.5">
            {analysis.plan.map((item) => (
              <div
                key={item.day}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-700/60 dark:bg-[#182235]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-11 shrink-0 font-mono text-[11px] font-bold text-amber-700 dark:text-[#E5B85C]">
                    {item.day}
                  </span>
                  <span className="truncate text-slate-800 dark:text-[#F8FAFC]">{item.task}</span>
                </div>
                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {item.focus}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
