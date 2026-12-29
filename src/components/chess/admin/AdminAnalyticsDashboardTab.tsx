import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  CreditCard,
  Database,
  Flame,
  MapPin,
  Puzzle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { api } from '../../../lib/api.ts';

type AnalyticsRes = Awaited<ReturnType<typeof api.adminGetPhase5Analytics>>;

interface AdminAnalyticsDashboardTabProps {
  onNavigateTab?: (tab: string) => void;
}

export const AdminAnalyticsDashboardTab: React.FC<AdminAnalyticsDashboardTabProps> = ({
  onNavigateTab,
}) => {
  const [range, setRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d');
  const [data, setData] = useState<AnalyticsRes | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (r: '7d' | '30d' | '90d' | 'all' = range) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetPhase5Analytics(r);
      setData(res);
    } catch (err: unknown) {
      setError((err as Error).message || 'Unable to load cross-phase analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(range);
  }, [range]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]">
        Loading platform-wide analytics &amp; telemetry...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs font-semibold text-rose-600 dark:text-rose-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { users, revenue, learning, featureUsageByTier, operations, recentAudit } = data;

  return (
    <div className="space-y-6">
      {/* Header + Date Range Picker */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-700/60 dark:bg-[#182235]">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
            Unified Learning, Engagement &amp; Monetization Analytics
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Live activity across Puzzles, AI Coach, Game Analyzer, Adventure Mode, Tournaments, and Pro Subscriptions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#101827]">
            {(
              [
                ['7d', '7D'],
                ['30d', '30D'],
                ['90d', '90D'],
                ['all', 'All Time'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setRange(val)}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  range === val
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1E293B] dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void load(range)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#101827] dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {[
          {
            label: 'DAU / WAU / MAU',
            value: `${users.dau} / ${users.wau} / ${users.mau}`,
            sub: `${users.retention7dPct}% 7-day retention · +${users.newUsersInRange} joined`,
            icon: Users,
          },
          {
            label: 'Pro Conversion & MRR',
            value: `$${(revenue.mrrCents / 100).toFixed(2)}`,
            sub: `${users.premiumUsers} Pro / ${users.freeUsers} Free (${users.freeToPaidConversionPct}%)`,
            icon: CreditCard,
          },
          {
            label: 'Daily Puzzles & Accuracy',
            value: `${learning.puzzleSolvedInRange.toLocaleString()} solved`,
            sub: `${learning.puzzleAccuracyPct}% accuracy · ${learning.puzzleAttemptsInRange.toLocaleString()} attempts`,
            icon: Puzzle,
          },
          {
            label: 'Learning Streaks',
            value: `${learning.avgLearningStreak}d avg`,
            sub: `${learning.activeStreakers} active streaks · ${learning.pathCompletionsInRange} path lessons`,
            icon: Flame,
          },
          {
            label: 'AI Chess Coach',
            value: `${learning.coachQuestionsInRange.toLocaleString()} queries`,
            sub: `${learning.coachConversationsTotal} threads · ${operations.aiCoachModel}`,
            icon: Bot,
          },
          {
            label: 'Game Analyzer',
            value: `${learning.gamesAnalyzedInRange.toLocaleString()} games`,
            sub: `${learning.avgGameAccuracy}% avg player accuracy`,
            icon: Activity,
          },
          {
            label: 'Adventure & Vault',
            value: `${learning.adventureStarsTotal.toLocaleString()} stars`,
            sub: `${learning.adventurePlaysInRange} clears · ${learning.customizationUnlocksInRange} cosmetic unlocks`,
            icon: MapPin,
          },
          {
            label: 'Tournaments & Arena',
            value: `${learning.tournamentEntriesInRange.toLocaleString()} entries`,
            sub: `${learning.tournamentRunsInRange} rounds · ${operations.flaggedTournamentEntries} fair-play flags`,
            icon: Trophy,
          },
        ].map(({ label, value, sub, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-[#AAB7C9]">{label}</span>
              <Icon className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
              {value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]/80">{sub}</p>
          </div>
        ))}
      </div>

      {/* Free vs Pro Usage Chart + Operational Monitor */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                Feature Usage: Free vs Gambit Pro
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                Completed actions by account tier across core platform modules ({range.toUpperCase()})
              </p>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('pricing')}
                className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]"
              >
                Adjust Plans →
              </button>
            )}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={featureUsageByTier}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="feature" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="free" name="Free Accounts" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pro" name="Gambit Pro" fill="#E5B85C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Operational Monitoring & Quick Governance */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Database className="h-4 w-4 text-emerald-500" />
              <span>Operational Monitoring</span>
            </h3>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              Up {Math.round(operations.uptimeSec / 60)}m · {operations.memoryRssMb} MB
            </span>
          </div>

          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {[
              {
                label: 'SQLite Core Storage',
                status: operations.dbIntegrity === 'healthy' ? 'Healthy' : 'Check Needed',
                ok: operations.dbIntegrity === 'healthy',
                tab: 'ops_tools',
              },
              {
                label: 'Gemini AI Coach Service',
                status: operations.geminiConfigured
                  ? operations.aiCoachEnabled
                    ? `Active (${operations.aiCoachModel})`
                    : 'Paused by Admin'
                  : 'API Key Missing',
                ok: operations.geminiConfigured && operations.aiCoachEnabled,
                tab: 'coach_analyzer',
              },
              {
                label: 'Active Member Sessions',
                status: `${operations.activeSessions} sessions live`,
                ok: true,
                tab: 'security',
              },
              {
                label: 'Tournament Fair-Play Queue',
                status:
                  operations.flaggedTournamentEntries > 0
                    ? `${operations.flaggedTournamentEntries} awaiting review`
                    : 'All clear',
                ok: operations.flaggedTournamentEntries === 0,
                tab: 'tournaments',
              },
              {
                label: 'Support & Quality Queue',
                status: `${operations.openSupportTickets} tickets · ${operations.openQualityIssues} content flags`,
                ok: operations.openSupportTickets === 0 && operations.openQualityIssues === 0,
                tab: 'support',
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2.5">
                <span className="text-slate-600 dark:text-[#AAB7C9]">{row.label}</span>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.(row.tab)}
                  className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                    row.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {row.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                  <span>{row.status}</span>
                </button>
              </div>
            ))}
          </div>

          {onNavigateTab && (
            <div className="pt-2">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Learning &amp; Monetization Controls
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { id: 'learning_engagement', label: 'Puzzles & Paths', icon: Puzzle },
                  { id: 'coach_analyzer', label: 'AI Coach & Analyzer', icon: Bot },
                  { id: 'phase3_gamification', label: 'Avatars & Worlds', icon: Sparkles },
                  { id: 'tournaments', label: 'Tournaments', icon: Trophy },
                  { id: 'pricing', label: 'Plans & Pricing', icon: CreditCard },
                  { id: 'feature_unlocks', label: 'Feature Gates', icon: ShieldAlert },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onNavigateTab(id)}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left font-semibold text-slate-700 transition hover:border-amber-400 dark:border-slate-700 dark:bg-[#101827] dark:text-slate-200"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Staff Audit Entries */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Recent Administrative Actions
          </h3>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="text-xs font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]"
            >
              Full Audit Trail →
            </button>
          )}
        </div>
        {recentAudit.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">No admin actions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-[#AAB7C9]">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Time</th>
                  <th className="py-2 pr-3 font-semibold">Actor</th>
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentAudit.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-400 tabular-nums">
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 font-semibold text-slate-800 dark:text-white">
                      {a.actorName}
                    </td>
                    <td className="py-2 pr-3 font-mono text-amber-700 dark:text-[#E5B85C]">{a.action}</td>
                    <td className="py-2 text-slate-600 dark:text-[#AAB7C9]">{a.details}</td>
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
