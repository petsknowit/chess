import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Coins,
  Eye,
  FlaskConical,
  GitFork,
  Lock,
  Play,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Unlock,
  UserCheck,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type { AdvPerms, AdvWorldAdmin } from './AdventureControlWorldsLevels.tsx';

const INPUT_CLS =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-[#F8FAFC]';
const LABEL_CLS =
  'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]';

// ══════════════════════════════════════════════════════════════════════════════
// 1. VISUAL PROGRESSION & DEPENDENCY MANAGER
// ══════════════════════════════════════════════════════════════════════════════

export function DependencyGraphPanel({
  perms,
  onNotify,
}: {
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [graph, setGraph] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsDependencies>> | null>(null);

  const load = async () => {
    try {
      setGraph(await academyApi.adminAdvOpsDependencies());
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (!graph) {
    return <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-500 dark:border-slate-700/70 dark:bg-[#182235]">Loading progression map...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <GitFork className="h-4 w-4 text-emerald-500" /> Visual Progression &amp; Dependency Manager
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Inspect world unlock chains, star/XP/point requirements, and prevent circular prerequisites automatically.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {graph.circularChains.length > 0 && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mr-1.5 inline h-4 w-4" />
          Circular dependency detected: {graph.circularChains.map((c) => c.join(' → ')).join(' | ')}
        </div>
      )}

      {/* Horizontal Journey Pipeline */}
      <div className="flex flex-wrap items-stretch gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/70 dark:bg-[#101827]">
        {graph.nodes.map((n, idx) => (
          <React.Fragment key={n.id}>
            <div
              className={`min-w-[210px] flex-1 rounded-xl border p-3.5 bg-white dark:bg-[#182235] ${
                n.inCycle ? 'border-rose-500' : 'border-slate-200 dark:border-slate-700/70'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-500 dark:text-[#AAB7C9]">W{n.worldNumber} · {n.unlockType.toUpperCase()}</span>
                <span className={n.isPublished ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                  {n.isPublished ? 'LIVE' : 'DRAFT'}
                </span>
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{n.title}</p>
              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                {n.levelsCount} levels
                {n.requiredStars > 0 ? ` · ${n.requiredStars}★ req` : ''}
                {n.requiredXp > 0 ? ` · ${n.requiredXp} XP` : ''}
                {n.pointsCost > 0 ? ` · ${n.pointsCost} pts` : ''}
                {n.isPremium ? ' · Pro' : ''}
              </p>
              {perms.canManage && (
                <div className="mt-2.5">
                  <label className="text-[10px] font-semibold uppercase text-slate-400">Prerequisite World</label>
                  <select
                    value={n.prereqWorldId || ''}
                    onChange={async (e) => {
                      try {
                        await academyApi.adminAdvOpsSetWorldDep(n.id, e.target.value || null);
                        onNotify(`Updated prerequisite for "${n.title}".`);
                        await load();
                      } catch (err) {
                        onNotify((err as Error).message, 'err');
                      }
                    }}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#0F172A] dark:text-[#F8FAFC]"
                  >
                    <option value="">None (Open / Tier-based)</option>
                    {graph.nodes
                      .filter((x) => x.id !== n.id)
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          W{x.worldNumber}: {x.title}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
            {idx < graph.nodes.length - 1 && (
              <div className="hidden items-center self-center text-slate-400 lg:flex">
                <ArrowRight className="h-4 w-4" />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 2. PLAYER PROGRESSION INSPECTOR, IMPERSONATION PREVIEW & COMPENSATION
// ══════════════════════════════════════════════════════════════════════════════

export function ProgressionInspectorPanel({
  perms,
  onNotify,
}: {
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [inspected, setInspected] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsInspectPlayer>> | null>(null);
  const [compXp, setCompXp] = useState(50);
  const [compPts, setCompPts] = useState(25);
  const [compReason, setCompReason] = useState('');

  const searchPlayers = async (q = query) => {
    try {
      const res = await academyApi.adminAdvGetPlayers(q);
      setPlayers(res.players.map((p) => ({ id: p.id, name: p.name, email: p.email })));
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void searchPlayers('');
  }, []);

  const inspect = async (userId: string, impersonate = false) => {
    try {
      const res = await academyApi.adminAdvOpsInspectPlayer(userId, impersonate);
      setInspected(res);
      if (impersonate) {
        onNotify(`Opened read-only Impersonation Preview for ${res.player.name} (logged to audit trail).`);
      }
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const issueComp = async () => {
    if (!inspected || !compReason.trim()) return;
    try {
      await academyApi.adminAdvOpsCompensate({
        userId: inspected.player.id,
        xpDelta: compXp,
        pointsDelta: compPts,
        reason: compReason.trim(),
      });
      onNotify(`Issued compensation (+${compXp} XP, +${compPts} Pts) to ${inspected.player.name}.`);
      setCompReason('');
      await inspect(inspected.player.id, false);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void searchPlayers();
            }}
            placeholder="Search player by name or email..."
            className={`${INPUT_CLS} pl-9`}
          />
        </div>
        <button type="button" onClick={() => void searchPlayers()} className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white dark:bg-emerald-600">
          Find Player
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="max-h-[520px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white text-xs dark:divide-slate-700/60 dark:border-slate-700/70 dark:bg-[#182235]">
          {players.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 p-3">
              <button type="button" onClick={() => void inspect(p.id, false)} className="min-w-0 flex-1 text-left">
                <p className="truncate font-bold text-slate-900 dark:text-[#F8FAFC]">{p.name}</p>
                <p className="truncate text-[10px] text-slate-500">{p.email}</p>
              </button>
              <button
                type="button"
                onClick={() => void inspect(p.id, true)}
                title="Read-only Impersonation Preview"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700 dark:text-slate-300"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-4">
          {!inspected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700/70 dark:bg-[#182235]">
              Select a player to inspect every locked/unlocked world, unmet prerequisite, failed attempts, and compensation options.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 text-xs">
                <div>
                  <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                    <UserCheck className="mr-1.5 inline h-4 w-4 text-indigo-500" />
                    {inspected.player.name} ({inspected.player.subscription.toUpperCase()}) · READ-ONLY PREVIEW
                  </p>
                  <p className="mt-0.5 text-slate-600 tabular-nums dark:text-[#AAB7C9]">
                    {inspected.player.xp.toLocaleString()} XP · {inspected.player.pointsBalance.toLocaleString()} Pts · {inspected.player.totalStars}★ · {inspected.player.completedLevels} levels cleared
                  </p>
                </div>
                {inspected.stuckLevels.length > 0 && (
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    Stuck on {inspected.stuckLevels.length} level(s)
                  </span>
                )}
              </div>

              {perms.canManage && (
                <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/70 dark:bg-[#182235]">
                  <div className="w-24">
                    <label className={LABEL_CLS}>XP Delta</label>
                    <input type="number" value={compXp} onChange={(e) => setCompXp(Number(e.target.value) || 0)} className={INPUT_CLS} />
                  </div>
                  <div className="w-24">
                    <label className={LABEL_CLS}>Pts Delta</label>
                    <input type="number" value={compPts} onChange={(e) => setCompPts(Number(e.target.value) || 0)} className={INPUT_CLS} />
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <label className={LABEL_CLS}>Compensation Reason</label>
                    <input value={compReason} onChange={(e) => setCompReason(e.target.value)} placeholder="e.g., Confirmed level reward glitch" className={INPUT_CLS} />
                  </div>
                  <button type="button" onClick={() => void issueComp()} className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-500">
                    Issue Compensation
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                {inspected.journey.map((w) => (
                  <div key={w.worldId} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                        W{w.worldNumber}: {w.title} ({w.completedCount}/{w.totalCount})
                      </span>
                      <span className={w.unlocked ? 'font-bold text-emerald-600' : 'font-bold text-rose-600'}>
                        {w.unlocked ? 'UNLOCKED' : `LOCKED: ${w.lockReasons.join(', ')}`}
                      </span>
                    </div>
                    <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-700/50">
                      {w.levels.map((l) => (
                        <div key={l.levelId} className="flex flex-wrap items-center justify-between py-1.5">
                          <span>
                            L{l.levelNumber}. {l.title}
                            {!l.unlocked && <span className="ml-2 text-[11px] text-rose-500">({l.lockReason})</span>}
                          </span>
                          <span className="tabular-nums text-slate-600 dark:text-[#AAB7C9]">
                            {l.completed ? `${l.stars}★` : l.failedAttempts > 0 ? `${l.failedAttempts} fails` : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 3. AI CALIBRATION, STUCK DETECTION, LIVE ACTIVITY & JOURNEY ANALYTICS
// ══════════════════════════════════════════════════════════════════════════════

export function CalibrationAnalyticsPanel({
  perms,
  onNotify,
}: {
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [calib, setCalib] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsCalibration>> | null>(null);
  const [stuck, setStuck] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsStuck>> | null>(null);
  const [live, setLive] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsLive>> | null>(null);
  const [journey, setJourney] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsJourneyAnalytics>> | null>(null);
  const [thrDraft, setThrDraft] = useState({ minFailedAttempts: 3, maxAvgDurationSec: 360, minHintsPerAttempt: 2.5, maxAbandonmentRatePct: 40 });

  const load = async () => {
    try {
      const [c, s, l, j] = await Promise.all([
        academyApi.adminAdvOpsCalibration(),
        academyApi.adminAdvOpsStuck(),
        academyApi.adminAdvOpsLive(),
        academyApi.adminAdvOpsJourneyAnalytics(),
      ]);
      setCalib(c);
      setStuck(s);
      setThrDraft(s.thresholds);
      setLive(l);
      setJourney(j);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-5">
      {/* Live Activity */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Activity className="h-4 w-4 text-emerald-500" /> Live Adventure Activity ({live?.activeSessionsCount || 0} active sessions)
          </h3>
          <button type="button" onClick={() => void load()} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold dark:border-slate-700">
            Refresh
          </button>
        </div>
        {!live || live.sessions.length === 0 ? (
          <p className="text-xs text-slate-400">No players are currently mid-match in an active Adventure board.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
            {live.sessions.slice(0, 8).map((s) => (
              <div key={`${s.userId}-${s.levelTitle}`} className="flex flex-wrap justify-between py-1.5">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {s.playerName} · {s.worldTitle} — {s.levelTitle}
                </span>
                <span className="text-slate-500 tabular-nums">{s.hintsUsed} hints · {new Date(s.updatedAt).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Player Journey Funnel */}
      {journey && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Player Journey Funnel (Entered vs Progressed)
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={journey.funnel}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="title" fontSize={10} tickFormatter={(v) => String(v).slice(0, 14)} />
                <YAxis fontSize={10} />
                <Tooltip />
                <Bar dataKey="entered" fill="#6366F1" radius={[6, 6, 0, 0]} name="Entered" />
                <Bar dataKey="progressed" fill="#10B981" radius={[6, 6, 0, 0]} name="Progressed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* AI Difficulty Calibration */}
      {calib && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            AI Difficulty Calibration ({calib.flaggedCount} flagged from real play data)
          </h3>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
            {calib.items.map((it) => (
              <div key={it.levelId} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{it.worldTitle} · {it.title}</span>
                  <span className="ml-2 text-[11px] text-slate-500">Assigned: {it.assignedDifficulty}</span>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{it.recommendation}</p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <span className={`text-[11px] font-bold uppercase ${
                    it.status === 'too_hard' || it.status === 'too_easy' ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}>
                    {it.status.replace('_', ' ')}
                  </span>
                  <p className="text-[10px] text-slate-400">
                    {it.attempts} att · {it.winRatePct !== null ? `${it.winRatePct}% win` : 'No data'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Stuck & Frustration Detection */}
      {stuck && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Player Stuck &amp; Frustration Thresholds
          </h3>
          {perms.canManage && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-28"><label className={LABEL_CLS}>Min Fails</label><input type="number" value={thrDraft.minFailedAttempts} onChange={(e) => setThrDraft({ ...thrDraft, minFailedAttempts: Number(e.target.value) })} className={INPUT_CLS} /></div>
              <div className="w-28"><label className={LABEL_CLS}>Max Sec</label><input type="number" value={thrDraft.maxAvgDurationSec} onChange={(e) => setThrDraft({ ...thrDraft, maxAvgDurationSec: Number(e.target.value) })} className={INPUT_CLS} /></div>
              <div className="w-28"><label className={LABEL_CLS}>Min Hints</label><input type="number" step="0.5" value={thrDraft.minHintsPerAttempt} onChange={(e) => setThrDraft({ ...thrDraft, minHintsPerAttempt: Number(e.target.value) })} className={INPUT_CLS} /></div>
              <div className="w-28"><label className={LABEL_CLS}>Max Drop %</label><input type="number" value={thrDraft.maxAbandonmentRatePct} onChange={(e) => setThrDraft({ ...thrDraft, maxAbandonmentRatePct: Number(e.target.value) })} className={INPUT_CLS} /></div>
              <button
                type="button"
                onClick={async () => {
                  await academyApi.adminAdvOpsSaveStuckThresholds(thrDraft);
                  onNotify('Updated frustration detection thresholds.');
                  await load();
                }}
                className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
              >
                Save Thresholds
              </button>
            </div>
          )}
          <div className="text-xs">
            {stuck.flaggedLevels.length === 0 ? (
              <p className="text-slate-400">No levels exceed your frustration thresholds right now.</p>
            ) : (
              stuck.flaggedLevels.map((f) => (
                <div key={f.levelId} className="border-t border-slate-100 py-2 dark:border-slate-700/60">
                  <span className="font-bold text-rose-600 dark:text-rose-400">{f.title}</span> — {f.flags.join(' · ')}
                  <p className="text-[11px] text-slate-500">{f.suggestion}</p>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. REWARD ECONOMY & A/B TESTING EXPERIMENTS
// ══════════════════════════════════════════════════════════════════════════════

export function EconomyAndExperimentsPanel({
  perms,
  onNotify,
}: {
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [econ, setEcon] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsEconomy>> | null>(null);
  const [exps, setExps] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsExperiments>>['experiments']>([]);
  const [expForm, setExpForm] = useState({ name: '', variantALabel: 'Control', variantBLabel: 'Treatment', metric: 'completion_rate' as const });

  const load = async () => {
    try {
      const [e, x] = await Promise.all([
        academyApi.adminAdvOpsEconomy(),
        academyApi.adminAdvOpsExperiments(),
      ]);
      setEcon(e);
      setExps(x.experiments);
    } catch (err) {
      onNotify((err as Error).message, 'err');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="space-y-5">
      {econ && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Coins className="h-4 w-4 text-amber-500" /> Reward Economy Overview (XP vs Spendable Points)
          </h3>
          <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-700/70 dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="p-3.5"><p className="text-[11px] uppercase text-slate-500">Total XP Earned</p><p className="text-xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">{econ.totalXpEarned.toLocaleString()}</p></div>
            <div className="p-3.5"><p className="text-[11px] uppercase text-slate-500">Adventure Pts Issued</p><p className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{econ.totalPointsIssued.toLocaleString()}</p></div>
            <div className="p-3.5"><p className="text-[11px] uppercase text-slate-500">Adventure Pts Spent</p><p className="text-xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">{econ.totalPointsSpent.toLocaleString()}</p></div>
            <div className="p-3.5"><p className="text-[11px] uppercase text-slate-500">Duplicate Alerts</p><p className={`text-xl font-bold tabular-nums ${econ.duplicateAlerts.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{econ.duplicateAlerts.length}</p></div>
          </div>
        </section>
      )}

      {/* A/B Experiments */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <FlaskConical className="h-4 w-4 text-indigo-500" /> A/B Testing &amp; Experiment Manager
        </h3>
        {perms.canManage && (
          <div className="flex flex-wrap gap-2">
            <input value={expForm.name} onChange={(e) => setExpForm({ ...expForm, name: e.target.value })} placeholder="Experiment name (e.g., Endgame Level 2 XP test)" className={`${INPUT_CLS} flex-1 min-w-[200px]`} />
            <input value={expForm.variantALabel} onChange={(e) => setExpForm({ ...expForm, variantALabel: e.target.value })} placeholder="Variant A" className={`${INPUT_CLS} max-w-[140px]`} />
            <input value={expForm.variantBLabel} onChange={(e) => setExpForm({ ...expForm, variantBLabel: e.target.value })} placeholder="Variant B" className={`${INPUT_CLS} max-w-[140px]`} />
            <button
              type="button"
              onClick={async () => {
                if (!expForm.name.trim()) return;
                await academyApi.adminAdvOpsCreateExperiment({ ...expForm, targetType: 'global' });
                setExpForm({ ...expForm, name: '' });
                onNotify('Started new A/B experiment.');
                await load();
              }}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500"
            >
              Launch Test
            </button>
          </div>
        )}
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
          {exps.length === 0 ? (
            <p className="py-2 text-slate-400">No A/B experiments created yet.</p>
          ) : (
            exps.map((ex) => (
              <div key={ex.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">{ex.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {ex.variantALabel} vs {ex.variantBLabel} · Metric: {ex.metric} · Status: {ex.status.toUpperCase()}
                    {ex.winner ? ` · Winner: ${ex.winner}` : ''}
                  </p>
                </div>
                {perms.canManage && ex.status === 'running' && (
                  <div className="flex gap-1.5">
                    <button type="button" onClick={async () => { await academyApi.adminAdvOpsUpdateExperiment(ex.id, { status: 'completed', winner: 'A' }); await load(); }} className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:border-emerald-500 dark:border-slate-700">Pick A</button>
                    <button type="button" onClick={async () => { await academyApi.adminAdvOpsUpdateExperiment(ex.id, { status: 'completed', winner: 'B' }); await load(); }} className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:border-emerald-500 dark:border-slate-700">Pick B</button>
                    <button type="button" onClick={async () => { await academyApi.adminAdvOpsUpdateExperiment(ex.id, { status: 'paused' }); await load(); }} className="rounded-lg border border-slate-200 px-2.5 py-1 text-slate-500 dark:border-slate-700">Pause</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 5. SAFETY, LOCKDOWNS, TOGGLES, APPROVALS, PERMISSIONS & AUTOMATIONS
// ══════════════════════════════════════════════════════════════════════════════

export function GovernanceSafetyPanel({
  worlds,
  perms,
  onNotify,
}: {
  worlds: AdvWorldAdmin[];
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [toggles, setToggles] = useState<Record<string, boolean>>({});
  const [lockdowns, setLockdowns] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsLockdowns>>['lockdowns']>([]);
  const [approvals, setApprovals] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsApprovals>>['approvals']>([]);
  const [roles, setRoles] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsPermissions>>['roles']>([]);
  const [autoData, setAutoData] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsAutomations>> | null>(null);
  const [lockWorldId, setLockWorldId] = useState(worlds[0]?.id || '');
  const [lockReason, setLockReason] = useState('Scheduled world maintenance');

  const load = async () => {
    try {
      const [t, l, a, au] = await Promise.all([
        academyApi.adminAdvOpsToggles(),
        academyApi.adminAdvOpsLockdowns(),
        academyApi.adminAdvOpsApprovals(),
        academyApi.adminAdvOpsAutomations(),
      ]);
      setToggles(t.toggles);
      setLockdowns(l.lockdowns);
      setApprovals(a.approvals);
      setAutoData(au);
      if (perms.canAdmin) {
        try {
          const pr = await academyApi.adminAdvOpsPermissions();
          setRoles(pr.roles);
        } catch {
          // non-admin cannot read permissions matrix
        }
      }
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void load();
  }, [perms.canAdmin]);

  const toggleLabels: Record<string, string> = {
    hintsEnabled: 'Player Hints',
    gameAnalysisEnabled: 'In-Game AI Analysis',
    levelTimersEnabled: 'Level Timers',
    specialChallengesEnabled: 'Special Challenges & Events',
    streakMultipliersEnabled: 'Streak Multipliers',
    autoHealthChecksEnabled: 'Scheduled Health Checks',
    impersonationPreviewEnabled: 'Admin Impersonation Preview',
    requireApprovalForMajorChanges: 'Require Approval Workflow',
    emergencyLockdownAll: 'Emergency Full Lockdown',
  };

  return (
    <div className="space-y-5">
      {/* Feature Toggle Center */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <Sliders className="h-4 w-4 text-emerald-500" /> Feature Toggle Center
        </h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(toggleLabels).map(([k, label]) => (
            <label key={k} className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700/70">
              <span className={k === 'emergencyLockdownAll' ? 'font-bold text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}>
                {label}
              </span>
              <input
                type="checkbox"
                disabled={!perms.canAdmin}
                checked={Boolean(toggles[k])}
                onChange={async (e) => {
                  try {
                    const res = await academyApi.adminAdvOpsSaveToggles({ [k]: e.target.checked });
                    setToggles(res.toggles);
                    onNotify(`${label} ${e.target.checked ? 'enabled' : 'disabled'}.`);
                  } catch (err) {
                    onNotify((err as Error).message, 'err');
                  }
                }}
              />
            </label>
          ))}
        </div>
      </section>

      {/* Emergency World Lockdowns */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <Lock className="h-4 w-4 text-rose-500" /> Emergency Lockdown Controls
        </h3>
        {perms.canManage && worlds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <select value={lockWorldId} onChange={(e) => setLockWorldId(e.target.value)} className={`${INPUT_CLS} max-w-[220px]`}>
              {worlds.map((w) => <option key={w.id} value={w.id}>W{w.worldNumber}: {w.title}</option>)}
            </select>
            <input value={lockReason} onChange={(e) => setLockReason(e.target.value)} className={`${INPUT_CLS} flex-1 min-w-[200px]`} placeholder="Reason for lockdown" />
            <button
              type="button"
              onClick={async () => {
                const w = worlds.find((x) => x.id === lockWorldId);
                if (!w) return;
                await academyApi.adminAdvOpsCreateLockdown({ scope: 'world', targetId: w.id, targetTitle: w.title, reason: lockReason });
                onNotify(`Locked down ${w.title} without deleting any data.`, 'err');
                await load();
              }}
              className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500"
            >
              Lock World
            </button>
          </div>
        )}
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
          {lockdowns.filter((l) => l.active).length === 0 ? (
            <p className="py-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> No active emergency lockdowns.
            </p>
          ) : (
            lockdowns
              .filter((l) => l.active)
              .map((l) => (
                <div key={l.id} className="flex items-center justify-between py-2">
                  <span>
                    <strong className="text-rose-600">{l.targetTitle}</strong> ({l.scope}) — {l.reason}
                  </span>
                  {perms.canManage && (
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminAdvOpsLiftLockdown(l.id);
                        onNotify(`Lifted lockdown on ${l.targetTitle}.`);
                        await load();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <Unlock className="h-3 w-3" /> Lift
                    </button>
                  )}
                </div>
              ))
          )}
        </div>
      </section>

      {/* Scheduled Automation Manager */}
      {autoData && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <CalendarClock className="h-4 w-4 text-sky-500" /> Scheduled Automation Manager
          </h3>
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
            {autoData.tasks.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{t.name}</p>
                  <p className="text-[11px] text-slate-500">
                    Schedule: {t.scheduleCron} · Last: {t.lastRunAt ? `${new Date(t.lastRunAt).toLocaleString()} (${t.lastStatus})` : 'Never run'}
                  </p>
                </div>
                {perms.canManage && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await academyApi.adminAdvOpsRunAutomation(t.id);
                      onNotify(res.summary, res.status === 'failed' ? 'err' : 'ok');
                      await load();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:border-emerald-500 dark:border-slate-700"
                  >
                    <Play className="h-3 w-3" /> Run Now
                  </button>
                )}
              </div>
            ))}
          </div>
          {autoData.logs.length > 0 && (
            <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-700/60">
              {autoData.logs.slice(0, 4).map((l) => (
                <p key={l.id} className="truncate py-0.5 tabular-nums">
                  [{l.status.toUpperCase()}] {l.taskName}: {l.summary} ({l.durationMs}ms)
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Approval Workflow Queue */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 dark:border-slate-700/70 dark:bg-[#182235]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Approval Workflow Queue</h3>
        {approvals.length === 0 ? (
          <p className="text-xs text-slate-400">No pending approval requests.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
            {approvals.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-bold">{a.targetLabel}</span> · {a.status.toUpperCase()}
                  <p className="text-[11px] text-slate-500">{a.summary} (by {a.requestedBy})</p>
                </div>
                {a.status === 'pending' && perms.canAdmin && (
                  <div className="flex gap-1.5">
                    <button type="button" onClick={async () => { await academyApi.adminAdvOpsDecideApproval(a.id, { decision: 'approved' }); await load(); }} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white">Approve</button>
                    <button type="button" onClick={async () => { await academyApi.adminAdvOpsDecideApproval(a.id, { decision: 'rejected' }); await load(); }} className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white">Reject</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* RBAC Adventure Permissions Matrix */}
      {perms.canAdmin && roles.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Shield className="h-4 w-4 text-emerald-500" /> Adventure RBAC Permissions Manager
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-slate-700">
                <tr>
                  <th className="py-2 pr-3">Role</th>
                  <th className="px-2 py-2">View</th>
                  <th className="px-2 py-2">Edit</th>
                  <th className="px-2 py-2">Manage</th>
                  <th className="px-2 py-2">Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-[#F8FAFC]">{r.name}</td>
                    {(['view', 'edit', 'manage', 'admin'] as const).map((k) => (
                      <td key={k} className="px-2 py-2">
                        <input
                          type="checkbox"
                          disabled={r.wildcard}
                          checked={r.adventurePermissions[k]}
                          onChange={async (e) => {
                            const next = { ...r.adventurePermissions, [k]: e.target.checked };
                            await academyApi.adminAdvOpsUpdatePermission(r.id, next);
                            onNotify(`Updated ${r.name} Adventure permissions.`);
                            await load();
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
