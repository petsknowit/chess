import React, { useEffect, useState } from 'react';
import { Award, Plus, RefreshCw, Trash2, Trophy } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminEngagementTabProps {
  onNotify: (msg: string) => void;
}

const KINDS = [
  { id: 'all', label: 'All Items' },
  { id: 'daily_challenge', label: 'Daily Challenges' },
  { id: 'weekly_competition', label: 'Weekly Competitions' },
  { id: 'monthly_tournament', label: 'Monthly Tournaments' },
  { id: 'daily_login', label: 'Daily Login Rewards' },
  { id: 'streak_reward', label: 'Streak Rewards' },
  { id: 'badge', label: 'Achievement Badges' },
  { id: 'ranking_rule', label: 'Ranking Rules' },
  { id: 'global_leaderboard', label: 'Global Leaderboards' },
  { id: 'private_leaderboard', label: 'Private Leaderboards' },
  { id: 'referral_reward', label: 'Referral Rewards' },
  { id: 'certificate', label: 'Certificates' },
  { id: 'learning_milestone', label: 'Milestones' },
  { id: 'learning_path', label: 'Learning Paths' },
  { id: 'seasonal_event', label: 'Seasonal Events' },
];

export const AdminEngagementTab: React.FC<AdminEngagementTabProps> = ({ onNotify }) => {
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [filterKind, setFilterKind] = useState('all');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    kind: 'daily_challenge',
    title: '',
    description: '',
    rewardPoints: 50,
    xpBonus: 75,
    eligibility: 'all',
    expiresAt: '',
    rulesJson: '{"streakEligible": true}',
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminEngagement();
      setItems(res.items);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load engagement rules');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await academyApi.adminCreateEngagement({
        ...form,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      });
      onNotify(`Created ${form.title}`);
      setForm({ ...form, title: '', description: '', expiresAt: '' });
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create item');
    }
  };

  const handleToggle = async (id: string, active: boolean) => {
    try {
      await academyApi.adminUpdateEngagement(id, { active });
      onNotify(active ? 'Activated' : 'Paused');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await academyApi.adminDeleteEngagement(id);
      onNotify('Deleted item');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const filtered = filterKind === 'all' ? items : items.filter((i) => String(i.kind) === filterKind);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="flex items-center gap-2.5">
          <Trophy className="h-5 w-5 text-[#E5B85C]" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Engagement, Events & Competitions</h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Configure challenges, tournaments, badges, certificates, streaks, leaderboards, referrals, and seasonal events.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Create Form */}
      <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <Plus className="h-4 w-4 text-[#E5B85C]" /> Add New Rule / Competition / Reward
        </h3>
        <div className="grid gap-3 md:grid-cols-3">
          <select
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          >
            {KINDS.filter((k) => k.id !== 'all').map((k) => (
              <option key={k.id} value={k.id}>{k.label}</option>
            ))}
          </select>
          <input
            required
            placeholder="Title (e.g., Spring Blitz Championship)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <select
            value={form.eligibility}
            onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          >
            <option value="all">Eligibility: Everyone</option>
            <option value="free">Free Users</option>
            <option value="premium">Pro Members Only</option>
            <option value="beginners">Beginners Only</option>
            <option value="invite_only">Invite Only</option>
          </select>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <input
            placeholder="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <input
            type="number"
            min={0}
            placeholder="Points"
            value={form.rewardPoints}
            onChange={(e) => setForm({ ...form, rewardPoints: Number(e.target.value) })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <input
            type="date"
            value={form.expiresAt}
            onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            title="Optional expiration date"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={form.rulesJson}
            onChange={(e) => setForm({ ...form, rulesJson: e.target.value })}
            placeholder='Rules JSON e.g. {"timeControl":"5+3"}'
            className="flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <button type="submit" className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] hover:bg-[#d9ab4f]">
            Save Configuration
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => setFilterKind(k.id)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
              filterKind === k.id
                ? 'bg-[#E5B85C] text-[#101827]'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {/* Cards */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((item) => {
          const active = Boolean(item.active);
          return (
            <div key={String(item.id)} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-[#E5B85C]">
                    <Award className="h-3.5 w-3.5" /> {String(item.kind).replace(/_/g, ' ')}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-[#AAB7C9]">
                    {String(item.eligibility)}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{String(item.title)}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">{String(item.description)}</p>
                <div className="mt-2.5 flex flex-wrap gap-3 font-mono text-[11px] text-slate-600 dark:text-[#AAB7C9]">
                  <span>+{String(item.reward_points)} pts</span>
                  <span>+{String(item.xp_bonus)} XP</span>
                  {item.expires_at ? <span>Exp: {String(item.expires_at).slice(0, 10)}</span> : <span>No expiry</span>}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-700/60">
                <button
                  type="button"
                  onClick={() => void handleToggle(String(item.id), !active)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    active ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#22C55E]' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                  }`}
                >
                  {active ? 'Active' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(String(item.id))}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                  aria-label="Delete item"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
