import React, { useEffect, useState } from 'react';
import {
  Coins,
  Crown,
  Lock,
  LockOpen,
  RefreshCw,
  RotateCcw,
  Save,
  UserCheck,
  UserX,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminGateRow {
  id: string;
  label: string;
  description: string;
  category: string;
  locked: boolean;
  requiredPoints: number;
  premiumIncluded: boolean;
  unlockCount: number;
  updatedAt: string;
}

interface AdminFeatureUnlocksTabProps {
  onNotify: (msg: string) => void;
}

export const AdminFeatureUnlocksTab: React.FC<AdminFeatureUnlocksTabProps> = ({ onNotify }) => {
  const [gates, setGates] = useState<AdminGateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pointDrafts, setPointDrafts] = useState<Record<string, string>>({});
  const [grantEmail, setGrantEmail] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminFeatureGates();
      setGates(res.gates || []);
      const drafts: Record<string, string> = {};
      for (const g of res.gates || []) {
        drafts[g.id] = String(g.requiredPoints);
      }
      setPointDrafts(drafts);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load feature unlock gates.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateGate = async (id: string, payload: Record<string, unknown>, msg: string) => {
    setBusyId(id);
    try {
      await academyApi.adminUpdateFeatureGate(id, payload);
      await load();
      onNotify(msg);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const runBulk = async (
    action: 'lock_all' | 'unlock_all' | 'premium_on' | 'premium_off' | 'reset_defaults',
    label: string
  ) => {
    setBusyId('__bulk__');
    try {
      await academyApi.adminBulkFeatureGates(action);
      await load();
      onNotify(label);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleGrant = async (id: string, action: 'grant' | 'revoke') => {
    const email = (grantEmail[id] || '').trim();
    if (!email) {
      onNotify('Enter a user email first.');
      return;
    }
    setBusyId(`grant-${id}`);
    try {
      const res = await academyApi.adminGrantFeatureGate(id, email, action);
      setGrantEmail((prev) => ({ ...prev, [id]: '' }));
      await load();
      onNotify(
        action === 'grant'
          ? `Granted unlock to ${res.userName}.`
          : `Revoked unlock from ${res.userName}.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Grant failed.');
    } finally {
      setBusyId(null);
    }
  };

  const lockedCount = gates.filter((g) => g.locked).length;
  const totalUnlocks = gates.reduce((sum, g) => sum + (g.unlockCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Total Gated Features</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {gates.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Currently Locked</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-[#E5B85C]">
            {lockedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Free for Everyone</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-[#22C55E]">
            {Math.max(0, gates.length - lockedCount)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">Member Unlocks</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {totalUnlocks}
          </p>
        </div>
      </div>

      {/* Bulk Control Toolbar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Bulk Access Controls</h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Lock or unlock all 9 feature gates simultaneously, or toggle Gambit Pro inclusion globally.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyId === '__bulk__'}
              onClick={() => void runBulk('lock_all', 'All feature gates locked.')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" /> Lock All
            </button>
            <button
              type="button"
              disabled={busyId === '__bulk__'}
              onClick={() => void runBulk('unlock_all', 'All feature gates unlocked for everyone.')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <LockOpen className="h-3.5 w-3.5" /> Unlock All
            </button>
            <button
              type="button"
              disabled={busyId === '__bulk__'}
              onClick={() => void runBulk('premium_on', 'All features included in Gambit Pro.')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5B85C]/60 bg-[#E5B85C]/15 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-[#E5B85C]/25 disabled:opacity-50 dark:text-[#E5B85C]"
            >
              <Crown className="h-3.5 w-3.5" /> Include All in Pro
            </button>
            <button
              type="button"
              disabled={busyId === '__bulk__'}
              onClick={() => void runBulk('premium_off', 'Removed features from Pro auto-unlock (points only).')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-slate-400 disabled:opacity-50 dark:border-slate-700 dark:bg-[#202D42] dark:text-[#AAB7C9]"
            >
              Points Only
            </button>
            <button
              type="button"
              disabled={busyId === '__bulk__'}
              onClick={() => void runBulk('reset_defaults', 'Feature unlock defaults restored.')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] disabled:opacity-50 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
            </button>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
              aria-label="Refresh feature gates"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </section>

      {/* Feature Gate Cards */}
      {loading && gates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700/60 dark:bg-[#182235]">
          Loading feature unlock gates…
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {gates.map((g) => {
            const draft = pointDrafts[g.id] ?? String(g.requiredPoints);
            return (
              <div
                key={g.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {g.label}
                      </h3>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {g.category}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">{g.description}</p>
                    <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                      id: {g.id} · {g.unlockCount} member unlocks
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === g.id}
                    onClick={() =>
                      void updateGate(
                        g.id,
                        { locked: !g.locked },
                        `${g.label} is now ${!g.locked ? 'LOCKED' : 'UNLOCKED'}.`
                      )
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      g.locked
                        ? 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-[#E5B85C]'
                        : 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-[#22C55E]'
                    }`}
                  >
                    {g.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                    {g.locked ? 'Locked' : 'Open'}
                  </button>
                </div>

                {/* Points & Pro Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Coins className="h-3.5 w-3.5 text-[#E5B85C]" />
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      step={25}
                      value={draft}
                      onChange={(e) =>
                        setPointDrafts((prev) => ({ ...prev, [g.id]: e.target.value }))
                      }
                      className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    />
                    <span className="text-[11px] text-slate-500">pts</span>
                    <button
                      type="button"
                      disabled={busyId === g.id}
                      onClick={() => {
                        const parsed = Math.max(0, Math.min(10000, Math.round(Number(draft) || 0)));
                        void updateGate(
                          g.id,
                          { requiredPoints: parsed },
                          `Updated ${g.label} cost to ${parsed} pts.`
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
                    >
                      <Save className="h-3 w-3" /> Save
                    </button>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#AAB7C9]">
                    <input
                      type="checkbox"
                      checked={g.premiumIncluded}
                      disabled={busyId === g.id}
                      onChange={(e) =>
                        void updateGate(
                          g.id,
                          { premiumIncluded: e.target.checked },
                          `${g.label} ${e.target.checked ? 'included in' : 'removed from'} Gambit Pro.`
                        )
                      }
                      className="accent-[#E5B85C]"
                    />
                    Included in Pro
                  </label>
                </div>

                {/* Grant / Revoke by Email */}
                <div className="flex items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <input
                    type="email"
                    value={grantEmail[g.id] || ''}
                    onChange={(e) =>
                      setGrantEmail((prev) => ({ ...prev, [g.id]: e.target.value }))
                    }
                    placeholder="Grant or revoke by member email…"
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  />
                  <button
                    type="button"
                    disabled={busyId === `grant-${g.id}`}
                    onClick={() => void handleGrant(g.id, 'grant')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-600/25 dark:text-[#22C55E]"
                    title="Grant unlock"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Grant
                  </button>
                  <button
                    type="button"
                    disabled={busyId === `grant-${g.id}`}
                    onClick={() => void handleGrant(g.id, 'revoke')}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-500/25 dark:text-red-400"
                    title="Revoke unlock"
                  >
                    <UserX className="h-3.5 w-3.5" /> Revoke
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
