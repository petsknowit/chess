import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Plus, Puzzle, Save, Target, Trash2 } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

type AdminOverview = Awaited<ReturnType<typeof academyApi.adminGetPhase1Overview>>;

export const AdminLearningEngagementTab: React.FC = () => {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [cfg, setCfg] = useState<AdminOverview['config'] | null>(null);
  const [newPz, setNewPz] = useState({
    title: '',
    category: 'Checkmate in 1',
    difficulty: 'Beginner' as 'Beginner' | 'Intermediate' | 'Advanced',
    fen: '',
    solutionSan: '',
    hint: '',
    explanation: '',
    accessTier: 'free' as 'free' | 'premium',
    rewardXp: 30,
    rewardPoints: 20,
    isDaily: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await academyApi.adminGetPhase1Overview();
      setData(res);
      setCfg(res.config);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load Learning & Engagement settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveConfig = async () => {
    if (!cfg) return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await academyApi.adminUpdatePhase1Config(cfg);
      setNotice('Daily puzzle limits, rewards, and skill thresholds saved!');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePuzzle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await academyApi.adminCreatePhase1Puzzle(newPz);
      setNotice('Puzzle verified with chess.js and added to the library!');
      setNewPz({
        title: '',
        category: 'Checkmate in 1',
        difficulty: 'Beginner',
        fen: '',
        solutionSan: '',
        hint: '',
        explanation: '',
        accessTier: 'free',
        rewardXp: 30,
        rewardPoints: 20,
        isDaily: true,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid puzzle FEN or solution.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePath = async (id: string, patch: { accessTier?: 'free' | 'premium'; published?: boolean }) => {
    try {
      await academyApi.adminUpdateLearningPath(id, patch);
      setNotice('Learning path updated.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update path.');
    }
  };

  const handleArchivePuzzle = async (id: string) => {
    try {
      await academyApi.adminDeletePhase1Puzzle(id);
      setNotice('Puzzle archived.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to archive puzzle.');
    }
  };

  if (loading && !data) {
    return <div className="rounded-2xl border border-slate-700/60 bg-[#182235] p-6 text-xs text-slate-400">Loading Learning &amp; Engagement...</div>;
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Learning &amp; Engagement Management</h2>
        <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
          Configure Daily Puzzles, rewards, streak freezes, skill thresholds, and Learning Paths.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Active Puzzles</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 dark:text-white">{data.analytics.totalPuzzles}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Puzzle Solves</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-emerald-500">{data.analytics.totalSolved}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Daily Reward Claims</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-amber-500">{data.analytics.dailyRewardClaims}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Avg Learning Streak</p>
            <p className="mt-1 font-mono text-xl font-extrabold text-sky-400">{data.analytics.avgStreak}d</p>
          </div>
        </div>
      )}

      {cfg && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Allowances, Rewards &amp; Skill Thresholds</h3>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveConfig()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> Save Config
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['freeDailyPuzzles', 'Free Daily Puzzles'],
              ['premiumDailyPuzzles', 'Pro Daily Puzzles'],
              ['puzzleBaseXp', 'Puzzle Base XP'],
              ['puzzleNoHintBonusXp', 'No-Hint Bonus XP'],
              ['puzzleBasePoints', 'Puzzle Base Points'],
              ['dailyCompleteBonusXp', 'Daily Sweep XP'],
              ['dailyCompleteBonusPoints', 'Daily Sweep Pts'],
              ['streakFreezeCostPoints', 'Streak Freeze Cost'],
            ].map(([key, label]) => (
              <label key={key} className="block space-y-1 text-[11px] font-semibold text-slate-600 dark:text-[#AAB7C9]">
                <span>{label}</span>
                <input
                  type="number"
                  value={Number((cfg as unknown as Record<string, number>)[key] ?? 0)}
                  onChange={(e) => setCfg({ ...cfg, [key]: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Learning Paths Controls */}
      {data && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Target className="h-4 w-4 text-[#E5B85C]" /> Learning Paths Access
          </h3>
          <div className="mt-3 space-y-2">
            {data.paths.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700/60 dark:bg-[#101827]"
              >
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{p.title}</span>
                  <span className="ml-2 text-slate-500 dark:text-[#AAB7C9]">
                    {p.difficulty} · {p.lessonCount} lessons
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTogglePath(p.id, { accessTier: p.accessTier === 'premium' ? 'free' : 'premium' })}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      p.accessTier === 'premium' ? 'bg-violet-500/20 text-violet-300' : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    {p.accessTier === 'premium' && <Crown className="h-3 w-3" />}
                    {p.accessTier === 'premium' ? 'Pro' : 'Free'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTogglePath(p.id, { published: !p.published })}
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-600 dark:text-[#CBD5E1]"
                  >
                    {p.published ? 'Published' : 'Hidden'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Verified Chess Puzzle */}
      <form
        onSubmit={handleCreatePuzzle}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/60 dark:bg-[#182235]"
      >
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Plus className="h-4 w-4 text-emerald-400" /> Add Verified Puzzle (chess.js validated)
        </h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <input
            required
            placeholder="Puzzle Title"
            value={newPz.title}
            onChange={(e) => setNewPz({ ...newPz, title: e.target.value })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          />
          <input
            required
            placeholder="Category (e.g. Forks, Pins)"
            value={newPz.category}
            onChange={(e) => setNewPz({ ...newPz, category: e.target.value })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          />
          <select
            value={newPz.difficulty}
            onChange={(e) => setNewPz({ ...newPz, difficulty: e.target.value as 'Beginner' | 'Intermediate' | 'Advanced' })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          >
            <option>Beginner</option>
            <option>Intermediate</option>
            <option>Advanced</option>
          </select>
          <input
            required
            placeholder="Starting FEN"
            value={newPz.fen}
            onChange={(e) => setNewPz({ ...newPz, fen: e.target.value })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          />
          <input
            required
            placeholder="Solution SAN (e.g. Qxf7#)"
            value={newPz.solutionSan}
            onChange={(e) => setNewPz({ ...newPz, solutionSan: e.target.value })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          />
          <input
            required
            placeholder="Hint"
            value={newPz.hint}
            onChange={(e) => setNewPz({ ...newPz, hint: e.target.value })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          />
          <select
            value={newPz.accessTier}
            onChange={(e) => setNewPz({ ...newPz, accessTier: e.target.value as 'free' | 'premium' })}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
          >
            <option value="free">Free</option>
            <option value="premium">Premium</option>
          </select>
        </div>
        <textarea
          required
          rows={2}
          placeholder="Explanation after solving..."
          value={newPz.explanation}
          onChange={(e) => setNewPz({ ...newPz, explanation: e.target.value })}
          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" /> Validate &amp; Publish Puzzle
        </button>
      </form>

      {/* Puzzle List */}
      {data && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Puzzle className="h-4 w-4 text-pink-400" /> Puzzle Library ({data.puzzles.filter((p) => p.active).length} active)
          </h3>
          <div className="mt-3 max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {data.puzzles
              .filter((p) => p.active)
              .map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900 dark:text-white">{p.title}</span>
                    <span className="ml-2 text-slate-500 dark:text-[#AAB7C9]">
                      {p.category} · {p.difficulty} · <code className="text-amber-500">{p.solutionSan}</code>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-slate-400">
                      {p.solved}/{p.attempts} solved
                    </span>
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 font-bold uppercase dark:bg-slate-800 dark:text-slate-300">
                      {p.accessTier}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleArchivePuzzle(p.id)}
                      className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                      title="Archive puzzle"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
