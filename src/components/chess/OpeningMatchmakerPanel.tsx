import React, { useMemo, useState } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import { PlayingStyleAssessment } from './PlayingStyleAssessment.tsx';
import { computeStyleMatch, getOpeningBreakdown } from '../../chess/openingBreakdowns.ts';
import type { AcademyUser, Opening, PlayingStyleProfile } from '../../chess/types.ts';

interface OpeningMatchmakerPanelProps {
  user: AcademyUser;
  openings: Opening[];
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
  onOpenOpening?: (openingId: string) => void;
}

export const OpeningMatchmakerPanel: React.FC<OpeningMatchmakerPanelProps> = ({
  user,
  openings,
  onUpdateUser,
  onOpenOpening,
}) => {
  const [showQuiz, setShowQuiz] = useState(false);
  const [sideFilter, setSideFilter] = useState<'All' | 'White' | 'Black'>('All');
  const [diffFilter, setDiffFilter] = useState<'All' | 'Beginner' | 'Intermediate' | 'Advanced'>('All');
  const [memoFilter, setMemoFilter] = useState<'All' | 'Low' | 'Moderate' | 'High'>('All');

  const activeProfile: PlayingStyleProfile = user.playingStyle || {
    experience: 'beginner',
    style: 'balanced',
    tempo: 'flexible',
    memorizationComfort: 'low',
    updatedAt: '',
  };

  const ranked = useMemo(() => {
    return openings
      .map((op) => {
        const bd = getOpeningBreakdown(op.id);
        if (!bd) return null;
        const match = computeStyleMatch(activeProfile, bd);
        if (!match) return null;
        return { op, bd, match };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .filter(({ op }) => sideFilter === 'All' || op.side === sideFilter)
      .filter(({ op }) => diffFilter === 'All' || op.difficulty === diffFilter)
      .filter(({ bd }) => {
        if (memoFilter === 'All') return true;
        const load = bd.whoShouldPlay.memorizationLoad;
        if (memoFilter === 'High') return load === 'High' || load === 'Very High';
        return load === memoFilter;
      })
      .sort((a, b) => b.match.score - a.match.score);
  }, [openings, activeProfile, sideFilter, diffFilter, memoFilter]);

  const handleSaveProfile = (profile: PlayingStyleProfile) => {
    onUpdateUser((prev) => ({ ...prev, playingStyle: profile }));
    setShowQuiz(false);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-amber-700 dark:text-[#E5B85C]">
              <Compass className="h-4 w-4" />
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                Opening Matchmaker
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">
              {user.playingStyle
                ? `Ranked for a ${user.playingStyle.experience} ${user.playingStyle.style} player (${user.playingStyle.tempo} tempo, ${user.playingStyle.memorizationComfort} theory).`
                : 'Take the 4-question style assessment to personalize compatibility rankings across all 38 openings.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQuiz(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] hover:bg-[#f0c975]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {user.playingStyle ? 'Retake Style Quiz' : 'Take Style Quiz'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <select
            value={sideFilter}
            onChange={(e) => setSideFilter(e.target.value as typeof sideFilter)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <option value="All">Side: White &amp; Black</option>
            <option value="White">Side: White Only</option>
            <option value="Black">Side: Black Only</option>
          </select>
          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value as typeof diffFilter)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <option value="All">Difficulty: All</option>
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
          <select
            value={memoFilter}
            onChange={(e) => setMemoFilter(e.target.value as typeof memoFilter)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <option value="All">Memorization: All</option>
            <option value="Low">Low Theory</option>
            <option value="Moderate">Moderate Theory</option>
            <option value="High">High / Very High Theory</option>
          </select>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {ranked.slice(0, 12).map(({ op, bd, match }) => (
          <div
            key={op.id}
            className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]"
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                    {op.eco} · {op.side} · {op.difficulty}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{op.name}</h3>
                </div>
                <span
                  className={`font-mono text-sm font-bold tabular-nums ${
                    match.score >= 82
                      ? 'text-[#22C55E]'
                      : match.score >= 65
                        ? 'text-amber-600 dark:text-[#E5B85C]'
                        : 'text-slate-500 dark:text-[#AAB7C9]'
                  }`}
                >
                  {match.score}%
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-[#CBD5E1]">{match.label} · {bd.whoShouldPlay.memorizationLoad} theory</p>
              <ul className="space-y-0.5 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                {match.reasons.slice(0, 2).map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>
            {onOpenOpening && (
              <button
                type="button"
                onClick={() => onOpenOpening(op.id)}
                className="self-start text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]"
              >
                Open Strategy Guide →
              </button>
            )}
          </div>
        ))}
      </div>

      {showQuiz && (
        <PlayingStyleAssessment
          isModal
          initialProfile={user.playingStyle}
          onSave={handleSaveProfile}
          onClose={() => setShowQuiz(false)}
        />
      )}
    </div>
  );
};
