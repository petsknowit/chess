import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CreditCard,
  Crown,
  History,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type { SubscriptionPlanDef } from '../../../chess/types.ts';

interface AdminPricingTabProps {
  onNotify: (msg: string) => void;
}

type PlanDraft = {
  name: string;
  interval: SubscriptionPlanDef['interval'];
  priceDollars: string;
  trialDays: string;
  features: string[];
  active: boolean;
  note: string;
};

type PricingData = Awaited<ReturnType<typeof academyApi.adminPricingOverview>>;

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const CORE_PLAN_IDS = new Set(['free', 'monthly', 'annual']);

export const AdminPricingTab: React.FC<AdminPricingTabProps> = ({ onNotify }) => {
  const [data, setData] = useState<PricingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'plans' | 'subscribers' | 'history' | 'receipts'>('plans');

  const [drafts, setDrafts] = useState<Record<string, PlanDraft>>({});
  const [newFeatureText, setNewFeatureText] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createId, setCreateId] = useState('');
  const [createName, setCreateName] = useState('');
  const [createInterval, setCreateInterval] = useState<SubscriptionPlanDef['interval']>('monthly');
  const [createPrice, setCreatePrice] = useState('9.99');
  const [createTrial, setCreateTrial] = useState('7');
  const [createFeatures, setCreateFeatures] = useState('All premium openings\nHigher AI coach limits');
  const [creating, setCreating] = useState(false);

  const [subSearch, setSubSearch] = useState('');
  const [subFilter, setSubFilter] = useState<'all' | 'premium' | 'free'>('all');
  const [overridingId, setOverridingId] = useState<string | null>(null);

  const syncDrafts = (plans: SubscriptionPlanDef[]) => {
    const next: Record<string, PlanDraft> = {};
    for (const p of plans) {
      next[p.id] = {
        name: p.name,
        interval: p.interval,
        priceDollars: (p.priceCents / 100).toFixed(2),
        trialDays: String(p.trialDays || 0),
        features: [...p.features],
        active: p.active,
        note: '',
      };
    }
    setDrafts(next);
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await academyApi.adminPricingOverview();
      setData(res);
      syncDrafts(res.plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pricing overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const projection = useMemo(() => {
    if (!data) return null;
    const mDraft = drafts['monthly'];
    const aDraft = drafts['annual'];
    const mCents = mDraft
      ? Math.max(0, Math.round(Number(mDraft.priceDollars || 0) * 100))
      : data.plans.find((p) => p.id === 'monthly')?.priceCents ?? 0;
    const aCents = aDraft
      ? Math.max(0, Math.round(Number(aDraft.priceDollars || 0) * 100))
      : data.plans.find((p) => p.id === 'annual')?.priceCents ?? 0;

    const projMrr = data.stats.monthlyCount * mCents + Math.round((data.stats.annualCount * aCents) / 12);
    const projArr = projMrr * 12;
    const mrrDelta = projMrr - data.stats.mrrCents;
    const annualFullYear = mCents * 12;
    const savingsPct =
      annualFullYear > 0 && aCents < annualFullYear
        ? Math.round(((annualFullYear - aCents) / annualFullYear) * 100)
        : 0;
    return { projMrr, projArr, mrrDelta, savingsPct, mCents, aCents };
  }, [data, drafts]);

  const updateDraft = (id: string, patch: Partial<PlanDraft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const addFeature = (id: string) => {
    const text = (newFeatureText[id] || '').trim();
    if (!text) return;
    const current = drafts[id]?.features ?? [];
    if (current.length >= 20) return;
    updateDraft(id, { features: [...current, text] });
    setNewFeatureText((prev) => ({ ...prev, [id]: '' }));
  };

  const removeFeature = (id: string, idx: number) => {
    const current = drafts[id]?.features ?? [];
    updateDraft(id, { features: current.filter((_, i) => i !== idx) });
  };

  const savePlan = async (plan: SubscriptionPlanDef) => {
    const d = drafts[plan.id];
    if (!d) return;
    const parsedPrice = Number(d.priceDollars);
    const parsedTrial = Number(d.trialDays);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      onNotify('Enter a valid non-negative price.');
      return;
    }
    if (!Number.isFinite(parsedTrial) || parsedTrial < 0 || parsedTrial > 365) {
      onNotify('Trial days must be between 0 and 365.');
      return;
    }
    setSavingId(plan.id);
    try {
      await academyApi.adminUpdatePricingPlan(plan.id, {
        name: d.name.trim(),
        interval: d.interval,
        priceCents: Math.round(parsedPrice * 100),
        trialDays: Math.round(parsedTrial),
        features: d.features.map((f) => f.trim()).filter(Boolean),
        active: d.active,
        note: d.note.trim() || undefined,
      });
      onNotify(`Updated ${d.name.trim()} — live checkout prices synced immediately.`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update plan.');
    } finally {
      setSavingId(null);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = createId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    if (cleanId.length < 2 || createName.trim().length < 2) {
      onNotify('Provide a plan ID and display name.');
      return;
    }
    const priceCents = Math.max(0, Math.round(Number(createPrice || 0) * 100));
    const trialDays = Math.max(0, Math.min(365, Math.round(Number(createTrial || 0))));
    const features = createFeatures
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    setCreating(true);
    try {
      await academyApi.adminCreatePricingPlan({
        id: cleanId,
        name: createName.trim(),
        interval: createInterval,
        priceCents,
        trialDays,
        features,
        active: true,
      });
      setShowCreate(false);
      setCreateId('');
      setCreateName('');
      onNotify(`Created subscription tier "${createName.trim()}".`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create plan.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeletePlan = async (id: string) => {
    try {
      await academyApi.adminDeletePricingPlan(id);
      onNotify(`Removed custom plan "${id}".`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete plan.');
    }
  };

  const handleOverride = async (
    userId: string,
    payload: { plan: 'free' | 'monthly' | 'annual'; grantDays?: number; note?: string }
  ) => {
    setOverridingId(userId);
    try {
      await academyApi.adminOverrideSubscriber(userId, payload);
      onNotify(
        payload.plan === 'free'
          ? 'Switched account to Free plan.'
          : `Updated subscriber to ${payload.plan}${payload.grantDays ? ` (+${payload.grantDays}d)` : ''}.`
      );
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update subscriber.');
    } finally {
      setOverridingId(null);
    }
  };

  const filteredSubs = useMemo(() => {
    if (!data) return [];
    const q = subSearch.trim().toLowerCase();
    return data.subscribers.filter((s) => {
      if (subFilter === 'premium' && s.subscription !== 'premium') return false;
      if (subFilter === 'free' && s.subscription === 'premium') return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, subSearch, subFilter]);

  if (loading && !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#182235]" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
        {error || 'Unable to load subscriptions.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
            Subscriptions & Pricing Manager
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Adjust plan prices, free trials, feature lists, and subscriber access. Changes update the live checkout screen immediately.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d8ab4e]"
          >
            <Plus className="h-3.5 w-3.5" /> New Tier
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC] dark:hover:bg-[#1f2c43]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Projected MRR
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {fmtUsd(projection?.projMrr ?? data.stats.mrrCents)}
          </p>
          {projection && projection.mrrDelta !== 0 ? (
            <p className={`mt-1 text-[11px] font-semibold tabular-nums ${projection.mrrDelta > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-[#E5B85C]'}`}>
              {projection.mrrDelta > 0 ? '+' : ''}{fmtUsd(projection.mrrDelta)}/mo vs saved
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
              Current live rate
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Projected ARR
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {fmtUsd(projection?.projArr ?? data.stats.arrCents)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
            Annual savings: {projection?.savingsPct ?? 0}% vs monthly
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Paying Pro Members
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {data.stats.proCount}
            <span className="ml-1.5 text-xs font-normal text-slate-400">/ {data.stats.totalUsers}</span>
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
            {data.stats.monthlyCount} monthly · {data.stats.annualCount} annual
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
            Checkout Provider
          </p>
          <p className="mt-1 text-2xl font-bold capitalize text-slate-900 dark:text-[#F8FAFC]">
            {data.mode}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {data.mode === 'stripe' ? 'Live Stripe keys active' : 'Test sandbox checkout ready'}
          </p>
        </div>
      </div>

      {/* Create custom plan drawer */}
      {showCreate && (
        <form
          onSubmit={handleCreatePlan}
          className="rounded-2xl border border-[#E5B85C]/50 bg-white p-5 space-y-4 dark:bg-[#182235]"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Create Custom Subscription Tier</h3>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Plan ID</span>
              <input
                value={createId}
                onChange={(e) => setCreateId(e.target.value)}
                placeholder="pro_plus"
                required
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Display Name</span>
              <input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="Grandmaster Club"
                required
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Billing Cycle</span>
              <select
                value={createInterval}
                onChange={(e) => setCreateInterval(e.target.value as SubscriptionPlanDef['interval'])}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              >
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
                <option value="lifetime">Lifetime</option>
                <option value="free">Free</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Price (USD)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={createPrice}
                onChange={(e) => setCreatePrice(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Free Trial Days</span>
              <input
                type="number"
                min="0"
                max="365"
                value={createTrial}
                onChange={(e) => setCreateTrial(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </label>
          </div>
          <label className="block text-xs">
            <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Features (one per line)</span>
            <textarea
              rows={3}
              value={createFeatures}
              onChange={(e) => setCreateFeatures(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827] disabled:opacity-60"
            >
              {creating ? 'Creating...' : 'Create Tier'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-navigation */}
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {(
          [
            { id: 'plans', label: `Plans & Pricing (${data.plans.length})`, icon: CreditCard },
            { id: 'subscribers', label: `Subscribers (${data.subscribers.length})`, icon: Users },
            { id: 'history', label: `Price History (${data.priceHistory.length})`, icon: History },
            { id: 'receipts', label: `Receipts (${data.receipts.length})`, icon: Receipt },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === id
                ? 'bg-[#E5B85C] text-[#101827]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Plans & Pricing editor grid */}
      {subTab === 'plans' && (
        <div className="grid gap-4 lg:grid-cols-3">
          {data.plans.map((plan) => {
            const d = drafts[plan.id];
            if (!d) return null;
            const isCore = CORE_PLAN_IDS.has(plan.id);
            const numericCents = Math.round(Number(d.priceDollars || 0) * 100);
            const dirty =
              d.name !== plan.name ||
              d.interval !== plan.interval ||
              numericCents !== plan.priceCents ||
              Math.round(Number(d.trialDays || 0)) !== plan.trialDays ||
              d.active !== plan.active ||
              JSON.stringify(d.features) !== JSON.stringify(plan.features);

            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-2xl border bg-white p-5 space-y-4 dark:bg-[#182235] ${
                  dirty ? 'border-[#E5B85C]' : 'border-slate-200 dark:border-slate-700/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase text-slate-400">
                        {plan.id}
                      </span>
                      {isCore && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-[#E5B85C]">
                          Core
                        </span>
                      )}
                    </div>
                    <input
                      value={d.name}
                      onChange={(e) => updateDraft(plan.id, { name: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-transparent bg-transparent px-0 py-0.5 text-base font-bold text-slate-900 focus:border-slate-300 focus:bg-slate-50 focus:px-2 dark:text-[#F8FAFC] dark:focus:border-slate-600 dark:focus:bg-[#101827]"
                    />
                  </div>
                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-[#AAB7C9]">
                    <input
                      type="checkbox"
                      checked={d.active}
                      onChange={(e) => updateDraft(plan.id, { active: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#E5B85C]"
                    />
                    {d.active ? 'Active' : 'Paused'}
                  </label>
                </div>

                {/* Price + Trial + Interval */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="block text-[11px]">
                    <span className="font-semibold text-slate-500 dark:text-[#AAB7C9]">Price ($)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={d.priceDollars}
                      onChange={(e) => updateDraft(plan.id, { priceDollars: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-bold tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    />
                  </label>
                  <label className="block text-[11px]">
                    <span className="font-semibold text-slate-500 dark:text-[#AAB7C9]">Trial (d)</span>
                    <input
                      type="number"
                      min="0"
                      max="365"
                      value={d.trialDays}
                      onChange={(e) => updateDraft(plan.id, { trialDays: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    />
                  </label>
                  <label className="block text-[11px]">
                    <span className="font-semibold text-slate-500 dark:text-[#AAB7C9]">Cycle</span>
                    <select
                      value={d.interval}
                      onChange={(e) =>
                        updateDraft(plan.id, { interval: e.target.value as SubscriptionPlanDef['interval'] })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    >
                      <option value="free">Free</option>
                      <option value="monthly">Monthly</option>
                      <option value="annual">Annual</option>
                      <option value="lifetime">Lifetime</option>
                    </select>
                  </label>
                </div>

                {/* Live summary line */}
                {plan.id === 'annual' && projection && projection.savingsPct > 0 && (
                  <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                    Equivalent to {fmtUsd(Math.round(numericCents / 12))}/mo ({projection.savingsPct}% savings vs monthly)
                  </p>
                )}

                {/* Feature bullet editor */}
                <div className="flex-1 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-[#AAB7C9]">
                    Included Benefits ({d.features.length})
                  </p>
                  <ul className="space-y-1.5">
                    {d.features.map((feat, idx) => (
                      <li key={idx} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#E5B85C]" />
                        <span className="min-w-0 flex-1 truncate">{feat}</span>
                        <button
                          type="button"
                          onClick={() => removeFeature(plan.id, idx)}
                          className="text-slate-400 hover:text-red-500"
                          aria-label="Remove feature"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-1.5 pt-1">
                    <input
                      value={newFeatureText[plan.id] || ''}
                      onChange={(e) => setNewFeatureText((p) => ({ ...p, [plan.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addFeature(plan.id);
                        }
                      }}
                      placeholder="Add benefit bullet..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    />
                    <button
                      type="button"
                      onClick={() => addFeature(plan.id)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-[#AAB7C9]"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Change note + Save */}
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <input
                    value={d.note}
                    onChange={(e) => updateDraft(plan.id, { note: e.target.value })}
                    placeholder="Optional reason for price change log..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-[#101827] dark:text-slate-300"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingId === plan.id}
                      onClick={() => void savePlan(plan)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] px-3 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d8ab4e] disabled:opacity-60"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingId === plan.id ? 'Saving...' : dirty ? 'Save Price Changes' : 'Save Plan'}
                    </button>
                    {!isCore && (
                      <button
                        type="button"
                        onClick={() => void handleDeletePlan(plan.id)}
                        className="rounded-xl border border-red-200 p-2 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
                        title="Delete custom tier"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Subscribers override roster */}
      {subTab === 'subscribers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={subSearch}
                onChange={(e) => setSubSearch(e.target.value)}
                placeholder="Search subscriber by name or email..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
              />
            </div>
            {(['all', 'premium', 'free'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setSubFilter(f)}
                className={`rounded-xl px-3 py-2 text-xs font-semibold capitalize ${
                  subFilter === f
                    ? 'bg-[#E5B85C] text-[#101827]'
                    : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#182235]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Member</th>
                  <th className="px-4 py-3 font-semibold">Plan</th>
                  <th className="px-4 py-3 font-semibold">Renews / Ends</th>
                  <th className="px-4 py-3 font-semibold text-right">Quick Override</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSubs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      No matching subscribers found.
                    </td>
                  </tr>
                ) : (
                  filteredSubs.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{s.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{s.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold capitalize ${
                            s.subscription === 'premium'
                              ? 'text-amber-700 dark:text-[#E5B85C]'
                              : 'text-slate-500 dark:text-[#AAB7C9]'
                          }`}
                        >
                          {s.subscription === 'premium' && <Crown className="h-3 w-3" />}
                          {s.planId}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                        {s.endsAt ? new Date(s.endsAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={overridingId === s.id}
                            onClick={() =>
                              void handleOverride(s.id, { plan: 'monthly', grantDays: 30, note: 'Admin +30d comp' })
                            }
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                          >
                            +30d Pro
                          </button>
                          <button
                            type="button"
                            disabled={overridingId === s.id}
                            onClick={() =>
                              void handleOverride(s.id, { plan: 'annual', grantDays: 365, note: 'Admin annual grant' })
                            }
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                          >
                            Annual
                          </button>
                          {s.subscription === 'premium' && (
                            <button
                              type="button"
                              disabled={overridingId === s.id}
                              onClick={() =>
                                void handleOverride(s.id, { plan: 'free', note: 'Admin downgrade' })
                              }
                              className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/40 dark:text-red-400"
                            >
                              Set Free
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Price Change Audit History */}
      {subTab === 'history' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#182235]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Price Change</th>
                <th className="px-4 py-3 font-semibold">Trial Change</th>
                <th className="px-4 py-3 font-semibold">Changed By</th>
                <th className="px-4 py-3 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.priceHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No price adjustments logged yet. Edit any plan price above to create the first audit entry.
                  </td>
                </tr>
              ) : (
                data.priceHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-3 tabular-nums text-slate-500 whitespace-nowrap dark:text-[#AAB7C9]">
                      {new Date(h.changed_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-amber-700 dark:text-[#E5B85C]">
                      {h.plan_id}
                    </td>
                    <td className="px-4 py-3 tabular-nums font-medium text-slate-900 dark:text-[#F8FAFC]">
                      {fmtUsd(h.old_price_cents)} → {fmtUsd(h.new_price_cents)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                      {h.old_trial_days}d → {h.new_trial_days}d
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{h.changed_by}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-[#AAB7C9]">{h.note || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Checkout Receipts */}
      {subTab === 'receipts' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#182235]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Member</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Amount</th>
                <th className="px-4 py-3 font-semibold">Coupon</th>
                <th className="px-4 py-3 font-semibold">Provider</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.receipts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No checkout sessions recorded yet.
                  </td>
                </tr>
              ) : (
                data.receipts.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 tabular-nums text-slate-500 whitespace-nowrap dark:text-[#AAB7C9]">
                      {new Date(r.completed_at || r.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-[#F8FAFC]">{r.user_name || 'Member'}</p>
                      <p className="text-[11px] text-slate-400">{r.billing_email || r.user_id}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-amber-700 dark:text-[#E5B85C]">{r.plan_id}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                      {fmtUsd(r.amount_cents)}
                      {r.discount_cents > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
                          (-{fmtUsd(r.discount_cents)})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 dark:text-[#AAB7C9]">{r.coupon_code || '—'}</td>
                    <td className="px-4 py-3 capitalize text-slate-500 dark:text-[#AAB7C9]">{r.provider}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold capitalize ${
                          r.status === 'completed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-[#E5B85C]'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
