import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { DollarSign, Download, Plus, RefreshCw, TrendingUp, Users, AlertTriangle, Share2 } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type { AdminRevenueMetrics, Opening } from '../../../chess/types.ts';

interface AdminRevenueTabProps {
  openings: Opening[];
  onOpenPricing?: () => void;
}

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const AdminRevenueTab: React.FC<AdminRevenueTabProps> = ({ openings, onOpenPricing }) => {
  const [range, setRange] = useState<'30d' | '90d' | 'all'>('30d');
  const [metrics, setMetrics] = useState<AdminRevenueMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showLogForm, setShowLogForm] = useState(false);
  const [evUserId, setEvUserId] = useState('');
  const [evType, setEvType] = useState('course_purchase');
  const [evDollars, setEvDollars] = useState('19.99');
  const [evOpeningId, setEvOpeningId] = useState('');
  const [evRef, setEvRef] = useState('');
  const [savingEv, setSavingEv] = useState(false);

  const load = async (r: '30d' | '90d' | 'all' = range) => {
    setLoading(true);
    setError(null);
    try {
      const res = await academyApi.adminRevenue(r);
      setMetrics(res.metrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load revenue metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(range);
  }, [range]);

  const handleLogEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEv(true);
    try {
      const cents = Math.max(0, Math.round(Number(evDollars || 0) * 100));
      await academyApi.adminLogBillingEvent({
        userId: evUserId.trim(),
        eventType: evType,
        amountCents: cents,
        planId: evType.includes('sub') || evType.includes('trial') || evType === 'renewal' ? 'monthly' : null,
        openingId: evType === 'course_purchase' ? evOpeningId || null : null,
        referralCode: evRef.trim() || null,
      });
      setShowLogForm(false);
      await load(range);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log billing event.');
    } finally {
      setSavingEv(false);
    }
  };

  if (loading && !metrics) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]">
        Loading Business &amp; Revenue analytics...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-600 dark:text-[#EF4444]">
        {error}
      </div>
    );
  }

  if (!metrics) return null;

  const kpis: { label: string; value: string; sub?: string; tone?: 'gold' | 'green' | 'red' | 'default' }[] = [
    { label: 'Total Registered Users', value: metrics.totalUsers.toLocaleString(), tone: 'default' },
    { label: 'Free vs Premium Users', value: `${metrics.freeUsers} / ${metrics.premiumUsers}`, sub: `${metrics.premiumUsers} paying`, tone: 'gold' },
    { label: 'New Subscriptions', value: metrics.newSubscriptions.toLocaleString(), sub: `Range: ${range}`, tone: 'green' },
    { label: 'Monthly Recurring Revenue', value: fmtUsd(metrics.mrrCents), tone: 'gold' },
    { label: 'Annual Recurring Revenue', value: fmtUsd(metrics.arrCents), tone: 'gold' },
    { label: 'Subscription Cancellations', value: metrics.cancellations.toLocaleString(), tone: metrics.cancellations > 0 ? 'red' : 'default' },
    { label: 'Failed Payments', value: metrics.failedPayments.toLocaleString(), tone: metrics.failedPayments > 0 ? 'red' : 'default' },
    { label: 'Free-to-Paid Conversion', value: `${metrics.freeToPaidConversionPct}%`, tone: 'green' },
    { label: 'Avg Revenue / Paying User', value: fmtUsd(metrics.arppuCents), tone: 'default' },
    { label: 'Trial-to-Paid Conversion', value: `${metrics.trialToPaidConversionPct}%`, tone: 'green' },
    { label: 'User Retention (7d / 30d)', value: `${metrics.retention7dPct}% / ${metrics.retention30dPct}%`, tone: 'default' },
    { label: 'Referral Reg / Conversions', value: `${metrics.referralRegistrations} / ${metrics.referralConversions}`, tone: 'default' },
  ];

  const handleExportBillingCsv = () => {
    if (!metrics) return;
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ['Date', 'User', 'Event', 'Plan', 'Opening', 'Referral', 'Amount USD'].map(esc).join(',');
    const rows = metrics.recentBillingEvents.map((e) =>
      [new Date(e.createdAt).toISOString().slice(0, 10), e.userName, e.eventType, e.planId || '', e.openingId || '', e.referralCode || '', (e.amountCents / 100).toFixed(2)].map(esc).join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambit-revenue-${metrics.range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tierMixData = [
    { name: 'Free', value: metrics.freeUsers },
    { name: 'Premium', value: metrics.premiumUsers },
  ];

  const courseChartData = metrics.courseRevenue.map((c) => ({
    name: c.name.length > 16 ? `${c.name.slice(0, 16)}…` : c.name,
    revenue: Number((c.revenueCents / 100).toFixed(2)),
    purchases: c.purchases,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-[#E5B85C]" /> Business &amp; Revenue Dashboard
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Live subscription, course revenue, conversion, retention, and referral metrics from the academy database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenPricing && (
            <button
              type="button"
              onClick={onOpenPricing}
              className="rounded-xl bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827] hover:bg-[#d8ab4e]"
            >
              Adjust Prices
            </button>
          )}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
            {(['30d', '90d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold uppercase transition ${
                  range === r ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportBillingCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => void load(range)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowLogForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
          >
            <Plus className="h-3.5 w-3.5" /> Log Event
          </button>
        </div>
      </div>

      {showLogForm && (
        <form
          onSubmit={handleLogEvent}
          className="grid gap-3 rounded-2xl border border-[#E5B85C]/40 bg-white p-4 sm:grid-cols-5 dark:bg-[#202D42]"
        >
          <input
            value={evUserId}
            onChange={(e) => setEvUserId(e.target.value)}
            placeholder="User ID"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <select
            value={evType}
            onChange={(e) => setEvType(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          >
            <option value="course_purchase">Course Purchase</option>
            <option value="subscription_new">New Subscription</option>
            <option value="trial_started">Trial Started</option>
            <option value="trial_converted">Trial Converted</option>
            <option value="renewal">Renewal</option>
            <option value="cancellation">Cancellation</option>
            <option value="payment_failed">Failed Payment</option>
          </select>
          <input
            type="number"
            step="0.01"
            value={evDollars}
            onChange={(e) => setEvDollars(e.target.value)}
            placeholder="Amount USD"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          {evType === 'course_purchase' ? (
            <select
              value={evOpeningId}
              onChange={(e) => setEvOpeningId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              <option value="">Select Opening...</option>
              {openings.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
          ) : (
            <input
              value={evRef}
              onChange={(e) => setEvRef(e.target.value)}
              placeholder="Referral code (opt)"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
          )}
          <button
            type="submit"
            disabled={savingEv}
            className="rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f] disabled:opacity-50"
          >
            {savingEv ? 'Saving...' : 'Save Event'}
          </button>
        </form>
      )}

      {/* KPI Grid (12 cards covering 14 metrics alongside the 2 opening/course tables below) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]"
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9]">{k.label}</p>
            <p
              className={`mt-1 text-xl font-bold tabular-nums ${
                k.tone === 'gold'
                  ? 'text-amber-600 dark:text-[#E5B85C]'
                  : k.tone === 'green'
                    ? 'text-emerald-600 dark:text-[#22C55E]'
                    : k.tone === 'red'
                      ? 'text-red-600 dark:text-[#EF4444]'
                      : 'text-slate-900 dark:text-[#F8FAFC]'
              }`}
            >
              {k.value}
            </p>
            {k.sub && <p className="mt-0.5 text-[11px] text-slate-400">{k.sub}</p>}
          </div>
        ))}
      </div>

      {/* Revenue & Tier Mix Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#E5B85C]" /> Period Revenue Trend
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                Total collected in selected window: <span className="font-mono font-semibold text-emerald-600 dark:text-[#22C55E] tabular-nums">{fmtUsd(metrics.totalRevenueCents)}</span>
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
              <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-[#E5B85C]" /> {metrics.referralRegistrations} referred</span>
              <span className="inline-flex items-center gap-1"><Share2 className="h-3.5 w-3.5 text-[#22C55E]" /> {metrics.referralConversions} converted</span>
              {metrics.failedPayments > 0 && (
                <span className="inline-flex items-center gap-1 text-red-500"><AlertTriangle className="h-3.5 w-3.5" /> {metrics.failedPayments} failed</span>
              )}
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.revenueSeries}>
                <defs>
                  <linearGradient id="revGold" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#E5B85C" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#E5B85C" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} tickFormatter={(v) => `$${v}`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#101827', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                  formatter={(val: unknown, name: unknown) =>
                    name === 'revenueDollars' ? [`$${Number(val).toFixed(2)}`, 'Revenue'] : [String(val), 'Signups']
                  }
                />
                <Area type="monotone" dataKey="revenueDollars" stroke="#E5B85C" strokeWidth={2} fill="url(#revGold)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Course Revenue Share</h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Individual opening course sales</p>
          {courseChartData.length > 0 ? (
            <div className="h-56 w-full mt-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseChartData} layout="vertical" margin={{ left: 4, right: 12 }}>
                  <XAxis type="number" tick={{ fill: '#94A3B8', fontSize: 10 }} tickFormatter={(v) => `$${v}`} />
                  <YAxis type="category" dataKey="name" width={92} tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#101827', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                    formatter={(val: unknown) => [`$${Number(val).toFixed(2)}`, 'Revenue']}
                  />
                  <Bar dataKey="revenue" fill="#E5B85C" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center">
              <div className="h-40 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={tierMixData} dataKey="value" nameKey="name" innerRadius={38} outerRadius={58} paddingAngle={3}>
                      <Cell fill="#475569" />
                      <Cell fill="#E5B85C" />
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#101827', borderColor: '#334155', borderRadius: 10, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[11px] text-slate-400">No course sales in this range</p>
            </div>
          )}
        </div>
      </div>

      {/* Popular Premium Openings & Revenue by Individual Course */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] mb-3">
            Most Popular Premium Openings
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {metrics.popularPremiumOpenings.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No premium openings configured.</p>
            ) : (
              metrics.popularPremiumOpenings.map((item) => (
                <div key={item.openingId} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{item.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Avg mastery: {item.masteryAvg}%</p>
                  </div>
                  <span className="font-mono font-bold text-amber-600 tabular-nums dark:text-[#E5B85C]">
                    {item.unlocks} unlocks
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] mb-3">
            Revenue Generated by Individual Course
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {metrics.courseRevenue.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No individual course sales in this range.</p>
            ) : (
              metrics.courseRevenue.map((c) => (
                <div key={c.openingId} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{c.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9] tabular-nums">{c.purchases} purchase(s)</p>
                  </div>
                  <span className="font-mono font-bold text-emerald-600 tabular-nums dark:text-[#22C55E]">
                    {fmtUsd(c.revenueCents)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Billing Events */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] mb-3">
          Recent Billing &amp; Subscription Events
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
              <tr>
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">User</th>
                <th className="py-2 pr-3 font-semibold">Event</th>
                <th className="py-2 pr-3 font-semibold">Plan / Opening</th>
                <th className="py-2 pr-3 font-semibold">Referral</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {metrics.recentBillingEvents.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2 pr-3 text-slate-500 tabular-nums">{new Date(ev.createdAt).toLocaleDateString()}</td>
                  <td className="py-2 pr-3 font-medium text-slate-900 dark:text-[#F8FAFC]">{ev.userName}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`font-medium ${
                        ev.eventType === 'payment_failed' || ev.eventType === 'cancellation'
                          ? 'text-red-500 dark:text-[#EF4444]'
                          : ev.eventType === 'trial_converted' || ev.eventType === 'course_purchase'
                            ? 'text-emerald-600 dark:text-[#22C55E]'
                            : 'text-slate-600 dark:text-[#AAB7C9]'
                      }`}
                    >
                      {ev.eventType.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-slate-500 dark:text-[#AAB7C9]">{ev.openingId || ev.planId || '—'}</td>
                  <td className="py-2 pr-3 font-mono text-slate-500 dark:text-[#AAB7C9]">{ev.referralCode || '—'}</td>
                  <td className="py-2 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                    {ev.amountCents > 0 ? fmtUsd(ev.amountCents) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
