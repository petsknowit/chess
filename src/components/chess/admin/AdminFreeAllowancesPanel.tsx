import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Save, ShieldCheck, Users } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type { FreeAllowanceConfig, Opening, OpeningDifficulty } from '../../../chess/types.ts';

interface AdminFreeAllowancesPanelProps {
  openings: Opening[];
  onRefreshOpenings: () => void;
  onNotify: (msg: string) => void;
}

interface OverviewData {
  config: FreeAllowanceConfig;
  totals: { totalEntitlements: number; totalSessions: number; totalReplays: number; uncertainCount: number };
  uncertainRows: { id: string; user_id: string; opening_id: string; difficulty: string; access_source: string; first_accessed_at: string }[];
  users: {
    id: string;
    name: string;
    email: string;
    isPremium: boolean;
    beginnerUsed: number;
    intermediateUsed: number;
    advancedUsed: number;
    totalUnique: number;
    totalReplays: number;
  }[];
}

export const AdminFreeAllowancesPanel: React.FC<AdminFreeAllowancesPanelProps> = ({
  openings,
  onRefreshOpenings,
  onNotify,
}) => {
  const [data, setData] = useState<OverviewData | null>(null);
  const [draft, setDraft] = useState<FreeAllowanceConfig>({ Beginner: 6, Intermediate: 2, Advanced: 2 });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reclassOpId, setReclassOpId] = useState<string>(openings[0]?.id || 'italian_game');
  const [reclassDiff, setReclassDiff] = useState<OpeningDifficulty>('Beginner');

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminOpeningAllowanceOverview();
      setData(res);
      setDraft(res.config);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load free opening allowance overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await academyApi.adminUpdateFreeAllowanceConfig(draft);
      setDraft(res.config);
      await load();
      onNotify(`Saved free allowance limits: ${res.config.Beginner}B / ${res.config.Intermediate}I / ${res.config.Advanced}A.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save allowance limits.');
    } finally {
      setSaving(false);
    }
  };

  const handleReclassify = async () => {
    try {
      await academyApi.adminReclassifyOpening(reclassOpId, reclassDiff, true);
      onRefreshOpenings();
      await load();
      onNotify(`Reclassified ${reclassOpId} as ${reclassDiff} and synced existing entitlements.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Reclassification failed.');
    }
  };

  const handleFixUncertain = async (
    userId: string,
    openingId: string,
    difficulty: OpeningDifficulty
  ) => {
    try {
      await academyApi.adminCorrectUserEntitlement(userId, {
        openingId,
        action: 'upsert',
        difficulty,
        accessSource: 'free_allowance',
      });
      await load();
      onNotify(`Verified classification for ${openingId} (${difficulty}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update entitlement.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Global Free Allowance Config */}
      <form
        onSubmit={handleSaveLimits}
        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#202D42]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <ShieldCheck className="h-4 w-4 text-[#E5B85C]" />
              Free Membership Difficulty Allowances
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#AAB7C9]">
              Each difficulty tier is independent. Selected openings include unlimited replays forever.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {(['Beginner', 'Intermediate', 'Advanced'] as const).map((tier) => (
            <label key={tier} className="space-y-1 text-xs">
              <span className="font-semibold text-slate-700 dark:text-[#F8FAFC]">{tier} Free Slots</span>
              <input
                type="number"
                min={0}
                max={50}
                value={draft[tier]}
                onChange={(e) => setDraft({ ...draft, [tier]: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono font-bold tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
            Total unique free openings per learner: <strong>{draft.Beginner + draft.Intermediate + draft.Advanced}</strong>
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] hover:bg-[#f0c975] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Allowance Limits'}
          </button>
        </div>
      </form>

      {/* Summary Stats */}
      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Unique Selections</p>
            <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
              {data.totals.totalEntitlements}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Total Sessions</p>
            <p className="font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-[#22C55E]">
              {data.totals.totalSessions}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Total Replays</p>
            <p className="font-mono text-xl font-bold tabular-nums text-[#E5B85C]">
              {data.totals.totalReplays}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Needs Review</p>
            <p className={`font-mono text-xl font-bold tabular-nums ${data.totals.uncertainCount > 0 ? 'text-amber-500' : 'text-slate-900 dark:text-[#F8FAFC]'}`}>
              {data.totals.uncertainCount}
            </p>
          </div>
        </div>
      )}

      {/* Reclassify Opening Difficulty */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          Reclassify Opening Difficulty
        </h3>
        <div className="flex flex-wrap gap-2">
          <select
            value={reclassOpId}
            onChange={(e) => {
              setReclassOpId(e.target.value);
              const found = openings.find((o) => o.id === e.target.value);
              if (found) setReclassDiff(found.difficulty);
            }}
            className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          >
            {openings.map((op) => (
              <option key={op.id} value={op.id}>
                {op.name} ({op.difficulty})
              </option>
            ))}
          </select>
          <select
            value={reclassDiff}
            onChange={(e) => setReclassDiff(e.target.value as OpeningDifficulty)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          >
            <option value="Beginner">Beginner</option>
            <option value="Intermediate">Intermediate</option>
            <option value="Advanced">Advanced</option>
          </select>
          <button
            type="button"
            onClick={() => void handleReclassify()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#E5B85C] dark:text-[#101827]"
          >
            Apply &amp; Sync Users
          </button>
        </div>
      </div>

      {/* Uncertain Migration Rows */}
      {data && data.uncertainRows.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-50/70 p-4 space-y-2.5 dark:bg-amber-950/20">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-[#E5B85C]">
            <AlertTriangle className="h-4 w-4" />
            Uncertain Migrated Classifications ({data.uncertainRows.length})
          </div>
          <div className="space-y-2">
            {data.uncertainRows.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5 text-xs dark:bg-[#182235]">
                <span className="font-mono text-slate-800 dark:text-[#F8FAFC]">
                  User {row.user_id.slice(0, 8)} · <strong>{row.opening_id}</strong> ({row.difficulty})
                </span>
                <div className="flex gap-1.5">
                  {(['Beginner', 'Intermediate', 'Advanced'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => void handleFixUncertain(row.user_id, row.opening_id, d)}
                      className="rounded border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                    >
                      Set {d}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* User Allowance Usage Table */}
      {data && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900 dark:border-slate-700/60 dark:text-[#F8FAFC]">
            <Users className="h-4 w-4 text-[#E5B85C]" />
            Per-User Free Allowance Usage ({data.users.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase dark:bg-[#182235] dark:text-[#AAB7C9]">
                <tr>
                  <th className="px-4 py-2">Member</th>
                  <th className="px-3 py-2">Tier</th>
                  <th className="px-3 py-2 font-mono">Beginner</th>
                  <th className="px-3 py-2 font-mono">Intermediate</th>
                  <th className="px-3 py-2 font-mono">Advanced</th>
                  <th className="px-3 py-2 font-mono">Total Replays</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2">
                      <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{u.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{u.email}</p>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`font-semibold ${u.isPremium ? 'text-[#E5B85C]' : 'text-slate-500 dark:text-[#AAB7C9]'}`}>
                        {u.isPremium ? 'Pro' : 'Free'}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">{u.beginnerUsed}/{data.config.Beginner}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">{u.intermediateUsed}/{data.config.Intermediate}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">{u.advancedUsed}/{data.config.Advanced}</td>
                    <td className="px-3 py-2 font-mono tabular-nums text-emerald-600 dark:text-[#22C55E]">{u.totalReplays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
