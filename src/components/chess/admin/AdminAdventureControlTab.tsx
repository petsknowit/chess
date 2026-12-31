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
import {
  Activity,
  Award,
  Bell,
  Coins,
  Compass,
  Download,
  FlaskConical,
  GitFork,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { academyApi, getAcademyToken } from '../../../lib/api.ts';
import {
  LevelsManagerPanel,
  TemplatesManagerPanel,
  WorldsManagerPanel,
  type AdvPerms,
  type AdvWorldAdmin,
} from './AdventureControlWorldsLevels.tsx';
import {
  DiagnosticsSettingsPanel,
  NotificationsPanel,
  PlayersControlPanel,
  RewardsEventsPanel,
} from './AdventureControlOpsPanels.tsx';
import {
  AdventureSimulatorPanel,
  CommandCenterPanel,
  HealthMonitorAndTestsPanel,
  HistoryVersionsBackupsPanel,
} from './AdventureCommandCenterPanels.tsx';
import {
  CalibrationAnalyticsPanel,
  DependencyGraphPanel,
  EconomyAndExperimentsPanel,
  GovernanceSafetyPanel,
  ProgressionInspectorPanel,
} from './AdventureGovernancePanels.tsx';
import type {
  AdventureChallengeTemplate,
  AdventureConfigSnapshot,
  AdventureCustomAchievement,
  AdventureEvent,
  AdventureNotificationTemplate,
  AdventureVisualAsset,
  GlobalAdventureSettings,
} from '../../../chess/types.ts';

type SubTab =
  | 'command'
  | 'simulator'
  | 'health'
  | 'history'
  | 'dependencies'
  | 'inspector'
  | 'analytics'
  | 'economy'
  | 'governance'
  | 'dashboard'
  | 'worlds'
  | 'levels'
  | 'templates'
  | 'rewards'
  | 'notifications'
  | 'players'
  | 'ops';

const PIE_COLORS = ['#10B981', '#F59E0B', '#6366F1'];

export function AdminAdventureControlTab({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [subTab, setSubTab] = useState<SubTab>('command');
  const [loading, setLoading] = useState(true);
  const [perms, setPerms] = useState<AdvPerms>({
    actorName: '',
    roleId: '',
    canView: true,
    canEdit: false,
    canManage: false,
    canAdmin: false,
  });
  const [settings, setSettings] = useState<GlobalAdventureSettings | null>(null);
  const [worlds, setWorlds] = useState<AdvWorldAdmin[]>([]);
  const [templates, setTemplates] = useState<AdventureChallengeTemplate[]>([]);
  const [achievements, setAchievements] = useState<AdventureCustomAchievement[]>([]);
  const [events, setEvents] = useState<AdventureEvent[]>([]);
  const [notifications, setNotifications] = useState<AdventureNotificationTemplate[]>([]);
  const [assets, setAssets] = useState<AdventureVisualAsset[]>([]);
  const [snapshots, setSnapshots] = useState<AdventureConfigSnapshot[]>([]);
  const [recentAudit, setRecentAudit] = useState<
    Array<{ id: string; actorName: string; action: string; target: string; details: string; createdAt: string }>
  >([]);
  const [selectedWorldId, setSelectedWorldId] = useState('');

  // Dashboard filters & data
  const [filters, setFilters] = useState<{
    worldId: string;
    difficulty: string;
    tier: 'all' | 'free' | 'premium';
  }>({ worldId: '', difficulty: '', tier: 'all' });
  const [dashboard, setDashboard] = useState<Awaited<ReturnType<typeof academyApi.adminAdvDashboard>> | null>(null);

  // Global search
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ kind: string; id: string; title: string; subtitle: string; section: string }>
  >([]);

  const loadBootstrap = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminAdvBootstrap();
      setPerms(res.permissions);
      setSettings(res.settings);
      const wList = res.worlds as unknown as AdvWorldAdmin[];
      setWorlds(wList);
      if (!selectedWorldId && wList[0]?.id) setSelectedWorldId(wList[0].id);
      setTemplates(res.templates);
      setAchievements(res.achievements);
      setEvents(res.events);
      setNotifications(res.notifications);
      setAssets(res.assets);
      setSnapshots(res.snapshots);
      setRecentAudit(res.recentAudit);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  const loadDashboard = async (f = filters) => {
    try {
      const res = await academyApi.adminAdvDashboard({
        worldId: f.worldId || undefined,
        difficulty: f.difficulty || undefined,
        tier: f.tier,
      });
      setDashboard(res);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void loadBootstrap();
    void loadDashboard();
  }, []);

  useEffect(() => {
    const q = searchQ.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await academyApi.adminAdvSearch(q);
        setSearchResults(res.results || []);
      } catch {
        setSearchResults([]);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQ]);

  const handleExportCsv = async () => {
    try {
      const url = academyApi.adminAdvExportCsvUrl({
        worldId: filters.worldId || undefined,
        tier: filters.tier !== 'all' ? filters.tier : undefined,
      });
      const tok = getAcademyToken();
      const resp = await fetch(url, {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        credentials: 'include',
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `adventure-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      onNotify('Analytics CSV downloaded');
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const navItems: Array<{ id: SubTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'command', label: 'Command Center', icon: ShieldCheck },
    { id: 'simulator', label: 'Simulator', icon: FlaskConical },
    { id: 'health', label: 'Health & Tests', icon: Activity },
    { id: 'history', label: 'History & Backups', icon: History },
    { id: 'dependencies', label: 'Dependencies', icon: GitFork },
    { id: 'inspector', label: 'Inspector', icon: UserCheck },
    { id: 'analytics', label: 'Calibration & Funnel', icon: TrendingUp },
    { id: 'economy', label: 'Economy & A/B', icon: Coins },
    { id: 'governance', label: 'Safety & RBAC', icon: ShieldAlert },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'worlds', label: 'Worlds', icon: Globe },
    { id: 'levels', label: 'Levels', icon: Layers },
    { id: 'templates', label: 'Templates', icon: Sparkles },
    { id: 'rewards', label: 'Rewards & Events', icon: Award },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'players', label: 'Players', icon: Users },
    { id: 'ops', label: 'Diagnostics & Settings', icon: Wrench },
  ];

  const k = dashboard?.kpis;

  return (
    <div className="space-y-5">
      {/* Header & Global Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
            <Compass className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-[#F8FAFC]">
              Adventure System Control Center
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Manage worlds, levels, chess validation, live events, player overrides, diagnostics &amp; snapshots.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Quick find world, level, event..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-[#F8FAFC]"
            />
            {searchResults.length > 0 && (
              <div className="absolute right-0 top-10 z-40 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#182235]">
                {searchResults.slice(0, 7).map((r) => (
                  <button
                    key={`${r.kind}-${r.id}`}
                    type="button"
                    onClick={() => {
                      if (r.kind === 'world') {
                        setSelectedWorldId(r.id);
                        setSubTab('worlds');
                      } else if (r.kind === 'level' || r.kind === 'template') {
                        setSubTab(r.kind === 'template' ? 'templates' : 'levels');
                      } else if (r.kind === 'achievement' || r.kind === 'event') {
                        setSubTab('rewards');
                      } else {
                        setSubTab('players');
                      }
                      setSearchQ('');
                      setSearchResults([]);
                    }}
                    className="flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{r.title}</span>
                    <span className="text-[10px] text-slate-500">{r.subtitle}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              void loadBootstrap();
              void loadDashboard();
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Sub Navigation */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {navItems.map((it) => {
          const Icon = it.icon;
          const active = subTab === it.id;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => setSubTab(it.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700/70 dark:bg-[#182235] dark:text-[#AAB7C9] dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {it.label}
            </button>
          );
        })}
      </div>

      {/* Sub-tab content */}
      {subTab === 'command' && (
        <CommandCenterPanel
          perms={perms}
          onNotify={onNotify}
          onNavigate={(tab) => setSubTab(tab as SubTab)}
        />
      )}

      {subTab === 'simulator' && (
        <AdventureSimulatorPanel worlds={worlds} onNotify={onNotify} />
      )}

      {subTab === 'health' && <HealthMonitorAndTestsPanel onNotify={onNotify} />}

      {subTab === 'history' && (
        <HistoryVersionsBackupsPanel worlds={worlds} perms={perms} onNotify={onNotify} />
      )}

      {subTab === 'dependencies' && (
        <DependencyGraphPanel perms={perms} onNotify={onNotify} />
      )}

      {subTab === 'inspector' && (
        <ProgressionInspectorPanel perms={perms} onNotify={onNotify} />
      )}

      {subTab === 'analytics' && (
        <CalibrationAnalyticsPanel perms={perms} onNotify={onNotify} />
      )}

      {subTab === 'economy' && (
        <EconomyAndExperimentsPanel perms={perms} onNotify={onNotify} />
      )}

      {subTab === 'governance' && (
        <GovernanceSafetyPanel worlds={worlds} perms={perms} onNotify={onNotify} />
      )}

      {subTab === 'dashboard' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filters.worldId}
                onChange={(e) => {
                  const next = { ...filters, worldId: e.target.value };
                  setFilters(next);
                  void loadDashboard(next);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0F172A]"
              >
                <option value="">All Worlds</option>
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    W{w.worldNumber}: {w.title}
                  </option>
                ))}
              </select>
              <select
                value={filters.difficulty}
                onChange={(e) => {
                  const next = { ...filters, difficulty: e.target.value };
                  setFilters(next);
                  void loadDashboard(next);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0F172A]"
              >
                <option value="">All Difficulties</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="expert">Expert</option>
                <option value="master">Master</option>
                <option value="grandmaster">Grandmaster</option>
              </select>
              <select
                value={filters.tier}
                onChange={(e) => {
                  const next = { ...filters, tier: e.target.value as 'all' | 'free' | 'premium' };
                  setFilters(next);
                  void loadDashboard(next);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0F172A]"
              >
                <option value="all">Free &amp; Premium</option>
                <option value="free">Free Only</option>
                <option value="premium">Premium Only</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV Report
            </button>
          </div>

          {k && (
            <>
              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { label: 'Total Worlds', value: `${k.publishedWorlds}/${k.totalWorlds}`, sub: `${k.unpublishedWorlds} draft` },
                  { label: 'Total Levels', value: k.totalLevels, sub: `${k.activeEventsCount} active events` },
                  { label: 'Adventure Players', value: k.registeredPlayers, sub: `${k.activeAdventurePlayers} active now` },
                  { label: 'Completed Levels', value: k.totalCompletedLevels, sub: `${k.totalCompletedWorlds} worlds cleared` },
                  { label: 'Avg Completion', value: `${k.avgLevelCompletionRatePct}%`, sub: `${k.abandonmentRatePct}% abandoned` },
                  { label: 'Avg Stars', value: `${k.avgStarsEarned}★`, sub: `${k.avgTimeSpentSec}s avg time` },
                  { label: 'XP Awarded', value: k.totalXpAwarded.toLocaleString(), sub: `${k.totalPointsAwarded.toLocaleString()} pts` },
                  { label: 'Achievements', value: k.achievementsEarned, sub: `${k.totalHintsUsed} hints used` },
                  { label: 'Free vs Pro', value: `${k.freeParticipants} / ${k.proParticipants}`, sub: 'Active split' },
                  { label: 'AI Analyses', value: k.analysisUsageCount, sub: 'Gauntlet reviews' },
                ].map((c) => (
                  <div
                    key={c.label}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/70 dark:bg-[#182235]"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                      {c.label}
                    </div>
                    <div className="mt-1 text-xl font-black text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {c.value}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{c.sub}</div>
                  </div>
                ))}
              </div>

              {/* Charts */}
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-2 dark:border-slate-700/70 dark:bg-[#182235]">
                  <h4 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                    <Activity className="h-3.5 w-3.5 text-emerald-500" /> 14-Day Activity (Completions vs Attempts)
                  </h4>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dashboard?.charts.dailySeries || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                        <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5)} fontSize={10} />
                        <YAxis fontSize={10} />
                        <Tooltip />
                        <Area type="monotone" dataKey="completions" stroke="#10B981" fill="#10B981" fillOpacity={0.2} name="Completions" />
                        <Area type="monotone" dataKey="attempts" stroke="#6366F1" fill="#6366F1" fillOpacity={0.15} name="Attempts" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
                  <h4 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                    <Trophy className="h-3.5 w-3.5 text-amber-500" /> Star Distribution
                  </h4>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={dashboard?.charts.starDistribution || []}
                          dataKey="count"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={78}
                          paddingAngle={3}
                        >
                          {(dashboard?.charts.starDistribution || []).map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* World Funnel Bar Chart */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
                <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                  Completions by Adventure World
                </h4>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dashboard?.charts.worldFunnel || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                      <XAxis dataKey="title" fontSize={10} interval={0} tickFormatter={(v) => String(v).slice(0, 14)} />
                      <YAxis fontSize={10} />
                      <Tooltip />
                      <Bar dataKey="completions" fill="#10B981" radius={[6, 6, 0, 0]} name="Completions" />
                      <Bar dataKey="uniquePlayers" fill="#3B82F6" radius={[6, 6, 0, 0]} name="Unique Players" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Highlights */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                    Most Popular Levels
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    {(dashboard?.highlights.mostPopularLevels || []).map((l) => (
                      <div key={l.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#0F172A]">
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                          {l.title} <span className="text-[10px] text-slate-400">({l.worldTitle})</span>
                        </span>
                        <span className="shrink-0 font-bold text-emerald-600 tabular-nums">{l.completions}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                    Hardest Levels (Highest Failure Rate)
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    {(dashboard?.highlights.hardestLevels || []).length === 0 ? (
                      <p className="text-slate-400">No failed attempt data recorded yet.</p>
                    ) : (
                      (dashboard?.highlights.hardestLevels || []).map((l) => (
                        <div key={l.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#0F172A]">
                          <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                            {l.title} <span className="text-[10px] text-slate-400">({l.attempts} att)</span>
                          </span>
                          <span className="shrink-0 font-bold text-rose-500 tabular-nums">{l.failureRatePct}% fail</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'worlds' && (
        <WorldsManagerPanel
          worlds={worlds}
          assets={assets}
          achievements={achievements}
          perms={perms}
          onRefresh={async () => {
            await loadBootstrap();
            await loadDashboard();
          }}
          onNotify={onNotify}
          onSelectWorldForLevels={(wId) => {
            setSelectedWorldId(wId);
            setSubTab('levels');
          }}
        />
      )}

      {subTab === 'levels' && (
        <LevelsManagerPanel
          worlds={worlds}
          selectedWorldId={selectedWorldId}
          onSelectWorldId={setSelectedWorldId}
          perms={perms}
          onNotify={onNotify}
          onRefreshBootstrap={loadBootstrap}
        />
      )}

      {subTab === 'templates' && (
        <TemplatesManagerPanel
          templates={templates}
          worlds={worlds}
          perms={perms}
          onRefresh={loadBootstrap}
          onNotify={onNotify}
        />
      )}

      {subTab === 'rewards' && (
        <RewardsEventsPanel
          achievements={achievements}
          events={events}
          worlds={worlds}
          perms={perms}
          onRefresh={loadBootstrap}
          onNotify={onNotify}
        />
      )}

      {subTab === 'notifications' && (
        <NotificationsPanel
          notifications={notifications}
          perms={perms}
          onRefresh={loadBootstrap}
          onNotify={onNotify}
        />
      )}

      {subTab === 'players' && (
        <PlayersControlPanel
          worlds={worlds}
          achievements={achievements}
          perms={perms}
          onNotify={onNotify}
        />
      )}

      {subTab === 'ops' && settings && (
        <DiagnosticsSettingsPanel
          settings={settings}
          worlds={worlds}
          snapshots={snapshots}
          recentAudit={recentAudit}
          perms={perms}
          onRefresh={async () => {
            await loadBootstrap();
            await loadDashboard();
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
