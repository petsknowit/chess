import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Play,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { api } from '../../../lib/api.ts';

type AdminTournamentsOverview = Awaited<ReturnType<typeof api.adminGetTournamentsOverview>>;

const TOURNAMENT_TYPES = [
  { value: 'weekly_puzzles', label: 'Weekly Championship (Puzzles)' },
  { value: 'daily_puzzle', label: 'Daily Puzzle Sprint' },
  { value: 'opening_knowledge', label: 'Opening Theory Cup' },
  { value: 'checkmate_challenge', label: 'Checkmate Hunt' },
  { value: 'tactical_challenge', label: 'Tactical Duel' },
  { value: 'ai_practice', label: 'AI Sparring Cup' },
  { value: 'seasonal_event', label: 'Seasonal Invitational' },
] as const;

const STATUS_BADGES: Record<string, string> = {
  active: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  scheduled: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  ended: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  cancelled: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

export const AdminPhase4Tab: React.FC<{ onNotify?: (msg: string) => void }> = ({ onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<AdminTournamentsOverview | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Config state
  const [savingConfig, setSavingConfig] = useState(false);
  const [configForm, setConfigForm] = useState({
    tournamentsEnabled: true,
    autoAssignDivisions: true,
    antiCheatMinMsPerQuestion: 1200,
    beginnerMaxXp: 350,
    intermediateMaxXp: 1200,
  });

  // Create tournament form
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: '',
    type: 'weekly_puzzles' as (typeof TOURNAMENT_TYPES)[number]['value'],
    description: '',
    rulesText: 'Solve timed verified chess positions. Division matched by skill & XP.',
    difficulty: 'All' as 'All' | 'Beginner' | 'Intermediate' | 'Advanced',
    status: 'active' as 'scheduled' | 'active',
    durationDays: 7,
    minXp: 0,
    isPremiumOnly: false,
    maxAttempts: 3,
    questionsPerRun: 5,
    xpRewardTop1: 250,
    pointsRewardTop1: 150,
    xpRewardTop3: 140,
    pointsRewardTop3: 80,
    xpRewardParticipation: 35,
    pointsRewardParticipation: 15,
    rewardItemId: '',
    rewardTitleId: '',
    isFeatured: false,
  });

  const notify = (msg: string) => {
    setFeedback(msg);
    onNotify?.(msg);
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const fetchOverview = async () => {
    try {
      setLoading(true);
      const res = await api.adminGetTournamentsOverview();
      setOverview(res);
      setConfigForm({
        tournamentsEnabled: res.config.tournamentsEnabled,
        autoAssignDivisions: res.config.autoAssignDivisions,
        antiCheatMinMsPerQuestion: res.config.antiCheatMinMsPerQuestion,
        beginnerMaxXp: res.config.beginnerMaxXp,
        intermediateMaxXp: res.config.intermediateMaxXp,
      });
    } catch (err: unknown) {
      notify((err as Error).message || 'Failed to load tournament overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchOverview();
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingConfig(true);
      await api.adminUpdatePhase4Config(configForm);
      notify('Tournament divisions & anti-cheat configuration saved.');
      await fetchOverview();
    } catch (err: unknown) {
      notify((err as Error).message || 'Failed to save configuration');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createForm.title.trim().length < 3 || createForm.description.trim().length < 5) {
      notify('Enter a valid tournament title (min 3 chars) and description (min 5 chars).');
      return;
    }
    try {
      setCreating(true);
      await api.adminCreateTournament({
        ...createForm,
        title: createForm.title.trim(),
        description: createForm.description.trim(),
        rewardItemId: createForm.rewardItemId || null,
        rewardTitleId: createForm.rewardTitleId || null,
      });
      notify(`Created tournament "${createForm.title.trim()}"!`);
      setCreateForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        isFeatured: false,
        isPremiumOnly: false,
      }));
      await fetchOverview();
    } catch (err: unknown) {
      notify((err as Error).message || 'Failed to create tournament');
    } finally {
      setCreating(false);
    }
  };

  const handleSetStatus = async (
    tournamentId: string,
    status: 'scheduled' | 'active' | 'ended' | 'cancelled'
  ) => {
    try {
      setBusyId(tournamentId);
      await api.adminSetTournamentStatus(tournamentId, status);
      notify(`Tournament status updated to ${status}.`);
      await fetchOverview();
    } catch (err: unknown) {
      notify((err as Error).message || 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewFlagged = async (
    tournamentId: string,
    regId: string,
    action: 'clear' | 'disqualify'
  ) => {
    try {
      setBusyId(regId);
      await api.adminReviewTournamentEntry(tournamentId, regId, action);
      notify(action === 'clear' ? 'Entry flag cleared.' : 'Entry disqualified from standings.');
      await fetchOverview();
    } catch (err: unknown) {
      notify((err as Error).message || 'Failed to review entry');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !overview) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            <Trophy className="h-4 w-4" />
            <span>Phase 4 Administration</span>
          </div>
          <h2 className="text-xl font-black text-slate-900 sm:text-2xl dark:text-white">
            Weekly Tournaments, Divisions & Fair-Play
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Launch verified events, adjust division thresholds, conclude tournaments for prize claims, and audit speed flags.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="flex min-h-[40px] items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          {feedback}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Events</span>
            <Trophy className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {overview?.stats.totalTournaments ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Active Now</span>
            <Flame className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {overview?.stats.activeTournaments ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Player Entries</span>
            <Users className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {overview?.stats.totalRegistrations ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {overview?.stats.totalRuns ?? 0} rounds played
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase tracking-wider">Fair-Play Flags</span>
            <ShieldAlert className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums dark:text-white">
            {overview?.stats.flaggedCount ?? 0}
          </p>
        </div>
      </div>

      {/* Create Tournament + Config Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Create Tournament Form */}
        <div className="lg:col-span-7">
          <form
            onSubmit={handleCreateTournament}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Create New Tournament
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Launch a division-matched competition using validated chess positions and optional cosmetic rewards.
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Tournament Title
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Weekend Checkmate Blitz"
                    value={createForm.title}
                    onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Event Format
                  </label>
                  <select
                    value={createForm.type}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        type: e.target.value as (typeof TOURNAMENT_TYPES)[number]['value'],
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {TOURNAMENT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  type="text"
                  required
                  placeholder="Solve sharp tactical positions across 3 skill divisions..."
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Difficulty
                  </label>
                  <select
                    value={createForm.difficulty}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        difficulty: e.target.value as 'All' | 'Beginner' | 'Intermediate' | 'Advanced',
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="All">All Divisions</option>
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Initial Status
                  </label>
                  <select
                    value={createForm.status}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        status: e.target.value as 'scheduled' | 'active',
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="active">Active Now</option>
                    <option value="scheduled">Scheduled (Upcoming)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Duration (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={createForm.durationDays}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, durationDays: parseInt(e.target.value) || 7 })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Min XP Entry
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={createForm.minXp}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, minXp: parseInt(e.target.value) || 0 })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Boards / Round
                  </label>
                  <input
                    type="number"
                    min={3}
                    max={15}
                    value={createForm.questionsPerRun}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        questionsPerRun: Math.min(15, Math.max(3, parseInt(e.target.value) || 5)),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Max Attempts
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={createForm.maxAttempts}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        maxAttempts: Math.min(20, Math.max(1, parseInt(e.target.value) || 3)),
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    1st Place XP / Pts
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={createForm.xpRewardTop1}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, xpRewardTop1: parseInt(e.target.value) || 0 })
                      }
                      aria-label="1st place XP"
                      className="w-1/2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={createForm.pointsRewardTop1}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          pointsRewardTop1: parseInt(e.target.value) || 0,
                        })
                      }
                      aria-label="1st place points"
                      className="w-1/2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Top 3 XP / Pts
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={createForm.xpRewardTop3}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, xpRewardTop3: parseInt(e.target.value) || 0 })
                      }
                      aria-label="Top 3 XP"
                      className="w-1/2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={createForm.pointsRewardTop3}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          pointsRewardTop3: parseInt(e.target.value) || 0,
                        })
                      }
                      aria-label="Top 3 points"
                      className="w-1/2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Top 3 Cosmetic Prize (Optional)
                  </label>
                  <select
                    value={createForm.rewardItemId}
                    onChange={(e) => setCreateForm({ ...createForm, rewardItemId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">None (XP & Points only)</option>
                    <option value="frame_gold_crown">Frame: Golden Regal Crown</option>
                    <option value="frame_neon_arcade">Frame: Neon Arcade Glow</option>
                    <option value="frame_diamond_glory">Frame: Diamond Champion</option>
                    <option value="frame_flame_aura">Frame: Inferno Aura</option>
                    <option value="avatar_knight_valiant">Avatar: Sir Gallant Knight</option>
                    <option value="avatar_queen_regina">Avatar: Queen Regina</option>
                    <option value="avatar_champion_phoenix">Avatar: Phoenix Resurgent</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    1st Place Title Prize (Optional)
                  </label>
                  <select
                    value={createForm.rewardTitleId}
                    onChange={(e) => setCreateForm({ ...createForm, rewardTitleId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">None</option>
                    <option value="title_tactical_wizard">Title: Tactical Wizard</option>
                    <option value="title_speed_demon">Title: Lightning Tactician</option>
                    <option value="title_grandmaster_prodigy">Title: Grandmaster Prodigy</option>
                    <option value="title_king_of_the_board">Title: King of the Board</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={createForm.isFeatured}
                    onChange={(e) => setCreateForm({ ...createForm, isFeatured: e.target.checked })}
                    className="h-4 w-4 rounded accent-amber-500"
                  />
                  <span>Feature in Arena Hero</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={createForm.isPremiumOnly}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, isPremiumOnly: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-purple-500"
                  />
                  <span className="inline-flex items-center gap-1">
                    <Crown className="h-3.5 w-3.5 text-purple-500" />
                    Pro Members Only
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={creating}
                className="mt-2 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>{creating ? 'Launching Event...' : 'Launch Tournament Event'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Division & Anti-Cheat Config */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSaveConfig}
            className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-sky-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Divisions & Fair-Play Thresholds
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Control server-verified skill bracket cutoffs and anti-cheat solve speed thresholds.
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <label className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Enable Public Tournaments Arena
                </span>
                <input
                  type="checkbox"
                  checked={configForm.tournamentsEnabled}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, tournamentsEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Auto-Assign Verified Skill Divisions
                </span>
                <input
                  type="checkbox"
                  checked={configForm.autoAssignDivisions}
                  onChange={(e) =>
                    setConfigForm({ ...configForm, autoAssignDivisions: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-amber-500"
                />
              </label>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  Anti-Cheat Min Milliseconds / Board
                </label>
                <input
                  type="number"
                  min={300}
                  max={10000}
                  step={100}
                  value={configForm.antiCheatMinMsPerQuestion}
                  onChange={(e) =>
                    setConfigForm({
                      ...configForm,
                      antiCheatMinMsPerQuestion: parseInt(e.target.value) || 1200,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  100% accuracy runs faster than this average speed per puzzle are flagged for staff review.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Beginner Max XP
                  </label>
                  <input
                    type="number"
                    min={50}
                    value={configForm.beginnerMaxXp}
                    onChange={(e) =>
                      setConfigForm({
                        ...configForm,
                        beginnerMaxXp: parseInt(e.target.value) || 350,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300">
                    Intermediate Max XP
                  </label>
                  <input
                    type="number"
                    min={200}
                    value={configForm.intermediateMaxXp}
                    onChange={(e) =>
                      setConfigForm({
                        ...configForm,
                        intermediateMaxXp: parseInt(e.target.value) || 1200,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingConfig}
                className="mt-2 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{savingConfig ? 'Saving...' : 'Save Division & Anti-Cheat Rules'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Tournaments Lifecycle Table */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Active, Scheduled & Concluded Tournaments
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Start upcoming tournaments early or end active tournaments to release division placement prizes.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {overview?.tournaments.length ?? 0} events
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-semibold">Event</th>
                <th className="py-2 pr-3 font-semibold">Type</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 pr-3 font-semibold text-right">Entries</th>
                <th className="py-2 pr-3 font-semibold text-right">Rounds</th>
                <th className="py-2 pr-3 font-semibold">Format</th>
                <th className="py-2 font-semibold text-right">Lifecycle Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {overview?.tournaments.map((t) => (
                <tr key={t.id}>
                  <td className="py-3 pr-3">
                    <div className="font-bold text-slate-900 dark:text-white">{t.title}</div>
                    <div className="text-[11px] text-slate-400 font-mono">{t.id}</div>
                  </td>
                  <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">
                    {TOURNAMENT_TYPES.find((x) => x.value === t.type)?.label || t.type}
                  </td>
                  <td className="py-3 pr-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        STATUS_BADGES[t.status] || STATUS_BADGES.ended
                      }`}
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {t.registrationsCount}
                  </td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {t.runsCount}
                  </td>
                  <td className="py-3 pr-3 text-slate-500 tabular-nums dark:text-slate-400">
                    {t.questionsPerRun} boards · {t.maxAttempts} tries
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {t.status !== 'active' && (
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => void handleSetStatus(t.id, 'active')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
                        >
                          <Play className="h-3 w-3" />
                          <span>Activate</span>
                        </button>
                      )}
                      {t.status === 'active' && (
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => void handleSetStatus(t.id, 'ended')}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300"
                        >
                          <Award className="h-3 w-3" />
                          <span>End & Release Prizes</span>
                        </button>
                      )}
                      {t.status !== 'cancelled' && t.status !== 'ended' && (
                        <button
                          type="button"
                          disabled={busyId === t.id}
                          onClick={() => void handleSetStatus(t.id, 'cancelled')}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-500/25 disabled:opacity-50 dark:text-rose-300"
                        >
                          <Square className="h-3 w-3" />
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fair-Play & Anti-Cheat Review */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Fair-Play & Suspicious Speed Review
          </h3>
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Entries flagged by server timing validation appear here for manual clearance or disqualification.
        </p>

        {!overview?.flaggedEntries || overview.flaggedEntries.length === 0 ? (
          <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span>No flagged tournament entries pending review. Fair-play standings are clean.</span>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Player</th>
                  <th className="py-2 pr-3 font-semibold">Tournament</th>
                  <th className="py-2 pr-3 font-semibold">Division</th>
                  <th className="py-2 pr-3 font-semibold text-right">Score / Time</th>
                  <th className="py-2 pr-3 font-semibold">Flag Reason</th>
                  <th className="py-2 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {overview.flaggedEntries.map((f) => (
                  <tr key={f.reg_id}>
                    <td className="py-3 pr-3">
                      <div className="font-bold text-slate-900 dark:text-white">{f.user_name}</div>
                      <div className="text-[11px] text-slate-400">{f.user_email}</div>
                    </td>
                    <td className="py-3 pr-3 text-slate-700 dark:text-slate-300">{f.tournament_title}</td>
                    <td className="py-3 pr-3 font-semibold text-slate-600 dark:text-slate-300">{f.division}</td>
                    <td className="py-3 pr-3 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {f.best_score} pts · {(f.best_time_ms / 1000).toFixed(1)}s
                    </td>
                    <td className="py-3 pr-3 text-rose-600 dark:text-rose-400">
                      {f.flagged_reason} {f.is_disqualified ? '(DQ)' : ''}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === f.reg_id}
                          onClick={() => void handleReviewFlagged(f.tournament_id, f.reg_id, 'clear')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Clear</span>
                        </button>
                        {!f.is_disqualified && (
                          <button
                            type="button"
                            disabled={busyId === f.reg_id}
                            onClick={() =>
                              void handleReviewFlagged(f.tournament_id, f.reg_id, 'disqualify')
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-500/25 dark:text-rose-300"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>Disqualify</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
