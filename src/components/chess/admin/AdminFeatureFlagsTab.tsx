import React, { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminFeatureFlagsTabProps {
  onNotify: (msg: string) => void;
}

type FlagItem = Awaited<ReturnType<typeof academyApi.adminFeatureFlags>>['flags'][number];

const CATEGORIES = ['all', 'general', 'learning', 'billing', 'growth', 'ai', 'social', 'security'] as const;

export const AdminFeatureFlagsTab: React.FC<AdminFeatureFlagsTabProps> = ({ onNotify }) => {
  const [flags, setFlags] = useState<FlagItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('general');
  const [newAudience, setNewAudience] = useState('all');
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminFeatureFlags();
      setFlags(res.flags);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load feature flags.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flags.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (q && !f.key.toLowerCase().includes(q) && !f.label.toLowerCase().includes(q) && !f.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [flags, category, search]);

  const handlePatch = async (key: string, patch: Partial<Pick<FlagItem, 'enabled' | 'rolloutPct' | 'audience'>>) => {
    setFlags((prev) => prev.map((f) => (f.key === key ? { ...f, ...patch } : f)));
    try {
      await academyApi.adminUpdateFeatureFlag(key, patch);
      onNotify(`Updated flag "${key}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.');
      await load();
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = newKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (key.length < 2 || newLabel.trim().length < 2) {
      onNotify('Provide a valid snake_case key and label.');
      return;
    }
    setCreating(true);
    try {
      await academyApi.adminCreateFeatureFlag({
        key,
        label: newLabel.trim(),
        description: newDesc.trim(),
        category: newCat,
        enabled: true,
        rolloutPct: 100,
        audience: newAudience,
      });
      setShowCreate(false);
      setNewKey('');
      setNewLabel('');
      setNewDesc('');
      onNotify(`Created feature flag "${key}".`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create flag.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (key: string) => {
    try {
      await academyApi.adminDeleteFeatureFlag(key);
      onNotify(`Deleted flag "${key}".`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete flag.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Feature Flags & Rollouts</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Toggle live platform capabilities, adjust rollout percentages, and target specific member segments without redeploying.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d8ab4e]"
          >
            <Plus className="h-3.5 w-3.5" /> New Flag
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-[#E5B85C]/50 bg-white p-5 space-y-3 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Add Feature Flag</h3>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="key_name"
              required
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Human-readable label"
              required
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              {CATEGORIES.filter((c) => c !== 'all').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={newAudience}
              onChange={(e) => setNewAudience(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              <option value="all">All Users</option>
              <option value="guests">Guests</option>
              <option value="free">Free Tier</option>
              <option value="premium">Pro Tier</option>
              <option value="admins">Admins Only</option>
            </select>
          </div>
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="What does this flag control?"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={creating} className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827]">
              {creating ? 'Saving...' : 'Create Flag'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search flags..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize ${
                category === c
                  ? 'bg-[#E5B85C] text-[#101827]'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#182235]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 dark:border-slate-700/60 dark:bg-[#182235]">
          No feature flags match your filter.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700/60 dark:bg-[#182235]">
          {filtered.map((f) => (
            <div key={f.key} className="flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-[220px] flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{f.label}</p>
                  <span className="font-mono text-[10px] text-slate-400">{f.key}</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-[#E5B85C]">
                    {f.category}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#AAB7C9]">{f.description || 'No description'}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={f.audience}
                  onChange={(e) => void handlePatch(f.key, { audience: e.target.value })}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                >
                  <option value="all">All</option>
                  <option value="guests">Guests</option>
                  <option value="free">Free</option>
                  <option value="premium">Pro</option>
                  <option value="admins">Admins</option>
                </select>

                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={f.rolloutPct}
                    onChange={(e) => void handlePatch(f.key, { rolloutPct: Number(e.target.value) })}
                    className="w-20 accent-[#E5B85C]"
                  />
                  <span className="w-8 text-right font-semibold tabular-nums">{f.rolloutPct}%</span>
                </label>

                <button
                  type="button"
                  onClick={() => void handlePatch(f.key, { enabled: !f.enabled })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    f.enabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-[#101827] dark:text-[#AAB7C9]'
                  }`}
                >
                  {f.enabled ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleDelete(f.key)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                  title="Delete flag"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
