import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  Database,
  Power,
  RefreshCw,
  ShieldAlert,
  Trophy,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminControlRoomTabProps {
  onNotify: (msg: string) => void;
  onNavigateTab: (tab: string) => void;
  onRefreshSiteConfig?: () => void;
}

const CONTROL_ITEMS: { key: string; label: string; desc: string; danger?: boolean; invert?: boolean }[] = [
  { key: 'registrationEnabled', label: 'User Registrations', desc: 'Allow new learners to sign up' },
  { key: 'commentsEnabled', label: 'Comments & Discussions', desc: 'Community posting across lessons' },
  { key: 'submissionsEnabled', label: 'Content Submissions', desc: 'Allow learner & contributor submissions' },
  { key: 'tournamentsEnabled', label: 'Tournaments & Events', desc: 'Weekly & monthly competitive events' },
  { key: 'maintenanceMode', label: 'Maintenance Mode', desc: 'Show maintenance page to non-admins', danger: true, invert: true },
  { key: 'emergencyLockdown', label: 'Emergency Lockdown', desc: 'Immediate site-wide safety lock', danger: true, invert: true },
  { key: 'recoveryMode', label: 'Recovery Mode', desc: 'Safe fallback mode for diagnostics', danger: true, invert: true },
];

export const AdminControlRoomTab: React.FC<AdminControlRoomTabProps> = ({
  onNotify,
  onNavigateTab,
  onRefreshSiteConfig,
}) => {
  const [data, setData] = useState<Awaited<ReturnType<typeof academyApi.adminControlRoom>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminControlRoom();
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Control Room');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleToggle = async (key: string, nextValue: boolean) => {
    setToggling(key);
    try {
      await academyApi.adminToggleControl(key, nextValue);
      onNotify(`${key} updated to ${nextValue ? 'ON' : 'OFF'}.`);
      onRefreshSiteConfig?.();
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Toggle failed');
    } finally {
      setToggling(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]">
        Loading live Control Room telemetry...
      </div>
    );
  }

  if (!data) return null;

  const { live, health, controls, recentAudit, recentOps, recentActivity, alerts } = data;

  const kpis = [
    { label: 'Active Sessions', value: live.activeSessions, sub: `${live.activeUsersToday} active today`, icon: Users, tone: 'text-emerald-600 dark:text-[#22C55E]' },
    { label: 'New Signups (24h)', value: live.newRegistrations24h, sub: `${live.newRegistrations7d} last 7d`, icon: UserPlus, tone: 'text-sky-600 dark:text-sky-400' },
    { label: 'Lessons Completed (7d)', value: live.lessonsCompletedRecent, sub: `${health.openingsCount} total openings`, icon: BookOpen, tone: 'text-amber-600 dark:text-[#E5B85C]' },
    { label: 'Active Events', value: live.activeTournaments, sub: 'Tournaments & seasons', icon: Trophy, tone: 'text-violet-600 dark:text-violet-400' },
    { label: 'Pending Approvals', value: live.pendingApprovals, sub: `AI ${live.pendingBreakdown.aiDrafts} · Mod ${live.pendingBreakdown.moderation} · WF ${live.pendingBreakdown.workflows}`, icon: Bell, tone: live.pendingApprovals > 0 ? 'text-amber-600 dark:text-[#E5B85C]' : 'text-slate-500' },
    { label: 'Security Warnings', value: live.securityWarnings24h, sub: 'Failed logins (24h)', icon: ShieldAlert, tone: live.securityWarnings24h > 0 ? 'text-red-500' : 'text-emerald-600 dark:text-[#22C55E]' },
    { label: 'System Ops Alerts', value: live.failedOps24h, sub: `${live.openQualityIssues} open quality flags`, icon: AlertTriangle, tone: live.failedOps24h > 0 ? 'text-red-500' : 'text-slate-500' },
    { label: 'Database Health', value: health.database.toUpperCase(), sub: `RSS ${health.memoryMb} MB · Up ${Math.round(health.uptimeSec / 60)}m`, icon: Database, tone: 'text-emerald-600 dark:text-[#22C55E]' },
  ];

  return (
    <div className="space-y-5">
      {/* Header Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Chess Platform Control Room</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Live oversight across learners, events, approvals, security signals, and emergency feature switches.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('quality')}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
          >
            Quality Scanner ({live.openQualityIssues})
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('communications')}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
          >
            Inbox ({live.unreadInbox})
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-1.5 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Live KPI Grid */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, sub, icon: Icon, tone }) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                {label}
              </span>
              <Icon className={`h-4 w-4 ${tone}`} />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
              {value}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-[#AAB7C9]">{sub}</p>
          </div>
        ))}
      </div>

      {/* Global Emergency Controls */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="mb-3 flex items-center gap-2">
          <Power className="h-4 w-4 text-[#C6922B] dark:text-[#E5B85C]" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Global Emergency & Feature Controls</h3>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {CONTROL_ITEMS.map((item) => {
            const val = Boolean((controls as Record<string, boolean>)[item.key]);
            const isAlertState = item.invert ? val : !val;
            return (
              <div
                key={item.key}
                className={`flex items-start justify-between gap-2 rounded-xl border p-3 ${
                  isAlertState
                    ? 'border-red-500/40 bg-red-500/10'
                    : 'border-slate-200 bg-slate-50 dark:border-slate-700/60 dark:bg-[#101827]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{item.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#AAB7C9]">{item.desc}</p>
                </div>
                <button
                  type="button"
                  disabled={toggling === item.key}
                  onClick={() => void handleToggle(item.key, !val)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    val
                      ? item.danger
                        ? 'bg-red-600 text-white'
                        : 'bg-[#22C55E] text-[#101827]'
                      : 'bg-slate-300 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
                  }`}
                >
                  {val ? 'ON' : 'OFF'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Feeds */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mb-3 flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#E5B85C]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Important Alerts</h3>
          </div>
          <div className="space-y-2">
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">All clear — no alerts right now.</p>
            ) : (
              alerts.map((a) => {
                const sev = String(a.severity || 'info');
                return (
                  <div key={String(a.id)} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700/60 dark:bg-[#101827]">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-bold ${sev === 'critical' ? 'text-red-500' : sev === 'warning' ? 'text-amber-600 dark:text-[#E5B85C]' : 'text-sky-600 dark:text-sky-400'}`}>
                        {String(a.title)}
                      </span>
                      <span className="text-[10px] text-slate-400">{String(a.created_at).slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-[#AAB7C9]">{String(a.message)}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#22C55E]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Recent Admin & System Activity</h3>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {recentAudit.map((r) => (
              <div key={String(r.id)} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#101827]">
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-amber-700 dark:text-[#E5B85C]">{String(r.action)}</span>
                  <span className="ml-1.5 text-slate-700 dark:text-[#F8FAFC]">{String(r.actor_name)}</span>
                  <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{String(r.details)}</p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-400">{String(r.created_at).slice(11, 16)}</span>
              </div>
            ))}
            {recentOps.slice(0, 4).map((o) => (
              <div key={String(o.id)} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#101827]">
                <span className="flex items-center gap-1.5 truncate">
                  {String(o.status) === 'ok' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  )}
                  <span className="font-mono text-slate-800 dark:text-[#F8FAFC]">{String(o.operation)}</span>
                  <span className="truncate text-slate-500 dark:text-[#AAB7C9]">{String(o.details)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Live Learning Feed */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
        <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Live Learner Point Events</h3>
        {recentActivity.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">No recent point awards logged yet.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recentActivity.map((ev) => (
              <div key={String(ev.id)} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700/60 dark:bg-[#101827]">
                <div className="flex justify-between gap-2">
                  <span className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{String(ev.rule_id)}</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-[#22C55E]">+{String(ev.points)} pts</span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{String(ev.description)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
