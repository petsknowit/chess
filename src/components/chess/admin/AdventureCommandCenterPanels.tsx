import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  Coins,
  FlaskConical,
  GitBranch,
  History,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TestTube2,
  Unlock,
  Users,
  XCircle,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import { MiniChessPreview } from '../MiniChessPreview.tsx';
import type { AdvPerms, AdvWorldAdmin } from './AdventureControlWorldsLevels.tsx';

const INPUT_CLS =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-[#F8FAFC]';
const LABEL_CLS =
  'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]';

function statusTone(s: 'green' | 'yellow' | 'red') {
  if (s === 'green') {
    return {
      label: 'HEALTHY',
      bg: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      dot: 'bg-emerald-500',
    };
  }
  if (s === 'yellow') {
    return {
      label: 'NEEDS REVIEW',
      bg: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
      dot: 'bg-amber-500',
    };
  }
  return {
    label: 'ACTION REQUIRED',
    bg: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30',
    dot: 'bg-rose-500',
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// 1. COMMAND CENTER (Central Executive Oversight Screen)
// ══════════════════════════════════════════════════════════════════════════════

export function CommandCenterPanel({
  onNavigate,
  onNotify,
  perms,
}: {
  onNavigate: (tab: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
  perms: AdvPerms;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsCommandCenter>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setData(await academyApi.adminAdvOpsCommandCenter());
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleQuickBackup = async () => {
    setBusy('backup');
    try {
      const res = await academyApi.adminAdvOpsCreateBackup({
        label: `Quick Command Center Backup`,
        scope: 'full_config',
      });
      onNotify(`Verified backup created (${res.backup.checksum}).`);
      await load();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleQuickTests = async () => {
    setBusy('tests');
    try {
      const res = await academyApi.adminAdvOpsRunTests();
      onNotify(`Automated tests done: ${res.passedCount} pass, ${res.warningCount} warn, ${res.failedCount} fail.`);
      await load();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setBusy(null);
    }
  };

  const handleToggleLockdownAll = async () => {
    if (!data) return;
    setBusy('lock');
    try {
      await academyApi.adminAdvOpsSaveToggles({ emergencyLockdownAll: !data.emergencyLockdownAll });
      onNotify(
        !data.emergencyLockdownAll
          ? 'Emergency lockdown enabled for Adventure Mode.'
          : 'Emergency lockdown lifted.',
        !data.emergencyLockdownAll ? 'err' : 'ok'
      );
      await load();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-700/70 dark:bg-[#182235] dark:text-[#AAB7C9]">
        Scanning Adventure System status...
      </div>
    );
  }

  if (!data) return null;
  const overall = statusTone(data.overallStatus);

  return (
    <div className="space-y-4">
      {/* Overall System Status Bar */}
      <div className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${overall.bg}`}>
        <div className="flex items-start gap-3">
          {data.overallStatus === 'green' ? (
            <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0" />
          ) : (
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0" />
          )}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider">
              System Status · {overall.label}
              {data.emergencyLockdownAll ? ' · EMERGENCY LOCKDOWN ACTIVE' : ''}
            </p>
            <p className="mt-0.5 text-xs opacity-90 tabular-nums">
              {data.counts.errors} critical errors · {data.counts.warnings} warnings ·{' '}
              {data.counts.worldsNeedingReview}/{data.counts.totalWorlds} worlds needing review ·{' '}
              {data.counts.activePlayersNow} players active now
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('simulator')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Open Simulator
          </button>
          <button
            type="button"
            disabled={busy === 'tests'}
            onClick={() => void handleQuickTests()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-current/30 bg-white/70 px-3 py-1.5 text-xs font-semibold hover:bg-white dark:bg-slate-900/50 dark:hover:bg-slate-900"
          >
            <TestTube2 className="h-3.5 w-3.5" /> {busy === 'tests' ? 'Testing...' : 'Run Tests'}
          </button>
          {perms.canManage && (
            <button
              type="button"
              disabled={busy === 'backup'}
              onClick={() => void handleQuickBackup()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-current/30 bg-white/70 px-3 py-1.5 text-xs font-semibold hover:bg-white dark:bg-slate-900/50 dark:hover:bg-slate-900"
            >
              <Archive className="h-3.5 w-3.5" /> {busy === 'backup' ? 'Backing up...' : 'Backup Now'}
            </button>
          )}
          {perms.canAdmin && (
            <button
              type="button"
              disabled={busy === 'lock'}
              onClick={() => void handleToggleLockdownAll()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                data.emergencyLockdownAll ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {data.emergencyLockdownAll ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {data.emergencyLockdownAll ? 'Lift Lockdown' : 'Lockdown'}
            </button>
          )}
        </div>
      </div>

      {/* Unified Key Metrics Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-5 sm:divide-x sm:divide-y-0 dark:divide-slate-700/70 dark:border-slate-700/70 dark:bg-[#182235]">
        {[
          { label: 'Active Warnings', val: data.counts.errors + data.counts.warnings, tab: 'health', tone: data.counts.errors > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400' },
          { label: 'Failed Auto Tests', val: data.counts.failedAutoTests, tab: 'health', tone: data.counts.failedAutoTests > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Stuck Players', val: data.counts.stuckPlayers, tab: 'analytics', tone: 'text-slate-900 dark:text-[#F8FAFC]' },
          { label: 'Pending Approvals', val: data.counts.pendingApprovals, tab: 'governance', tone: 'text-slate-900 dark:text-[#F8FAFC]' },
          { label: 'Active Lockdowns', val: data.counts.activeLockdowns, tab: 'governance', tone: data.counts.activeLockdowns > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-[#F8FAFC]' },
        ].map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => onNavigate(m.tab)}
            className="p-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#1E2B42]"
          >
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
              {m.label}
            </p>
            <p className={`mt-1 text-2xl font-bold tabular-nums ${m.tone}`}>{m.val}</p>
          </button>
        ))}
      </div>

      {/* Per-World Traffic Light Health Grid */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
            World Health Matrix
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('health')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
          >
            Full Health Monitor <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.worldHealth.map((w) => {
            const t = statusTone(w.status);
            return (
              <div
                key={w.worldId}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/70 dark:bg-[#182235]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <span className={`h-2.5 w-2.5 rounded-full ${t.dot}`} />
                    <span className="text-slate-500 dark:text-[#AAB7C9]">W{w.worldNumber} · {t.label}</span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {w.title}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                    {w.publishedLevelsCount}/{w.levelsCount} levels · {w.errors} err · {w.warnings} warn
                    {w.lockedDown ? ' · LOCKED' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('simulator')}
                  className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:text-slate-200"
                >
                  Simulate
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Two-Column Action Feed */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
              Top Warnings Requiring Attention
            </h4>
            <button
              type="button"
              onClick={() => onNavigate('health')}
              className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Inspect All
            </button>
          </div>
          {data.topWarnings.length === 0 ? (
            <p className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Zero active warnings — every world and level looks healthy!
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
              {data.topWarnings.map((iss) => (
                <div key={iss.id} className="py-2 first:pt-0 last:pb-0">
                  <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    <span className={iss.severity === 'error' ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}>
                      [{iss.severity.toUpperCase()}]
                    </span>{' '}
                    {iss.targetTitle}
                  </p>
                  <p className="text-slate-600 dark:text-[#AAB7C9]">{iss.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
              Recent Admin Changes &amp; Scheduled Tasks
            </h4>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Rollback Center
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
            {data.recentAudit.slice(0, 5).map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-2 py-2 first:pt-0">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800 dark:text-slate-200">
                    {a.action.replace('adventure.', '')} · {a.target}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    {a.actorName} — {a.details}
                  </p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                  {new Date(a.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
            {data.automations.slice(0, 2).map((au) => (
              <div key={au.id} className="flex items-center justify-between py-2 text-[11px]">
                <span className="text-slate-600 dark:text-[#AAB7C9]">
                  Task: <strong className="text-slate-800 dark:text-slate-200">{au.name}</strong> ({au.scheduleCron})
                </span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {au.lastStatus ? au.lastStatus.toUpperCase() : 'READY'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 2. ADVENTURE SYSTEM SIMULATOR (Zero-Mutation Full Player Journey Preview)
// ══════════════════════════════════════════════════════════════════════════════

export function AdventureSimulatorPanel({
  worlds,
  onNotify,
}: {
  worlds: AdvWorldAdmin[];
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [persona, setPersona] = useState<'beginner' | 'intermediate' | 'master' | 'grandmaster'>('beginner');
  const [subscription, setSubscription] = useState<'free' | 'premium'>('free');
  const [startingXp, setStartingXp] = useState(0);
  const [startingPoints, setStartingPoints] = useState(0);
  const [xpMult, setXpMult] = useState(1);
  const [ptsMult, setPtsMult] = useState(1);
  const [aiOverride, setAiOverride] = useState('');
  const [accuracy, setAccuracy] = useState(82);
  const [hints, setHints] = useState(1);
  const [ignorePremium, setIgnorePremium] = useState(false);
  const [ignoreSeq, setIgnoreSeq] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsSimulateJourney>> | null>(null);
  const [selectedFen, setSelectedFen] = useState<{ title: string; fen: string; info: string } | null>(null);

  const runSim = async () => {
    setRunning(true);
    try {
      const res = await academyApi.adminAdvOpsSimulateJourney({
        persona,
        subscription,
        startingXp,
        startingPoints,
        xpMultiplierOverride: xpMult,
        pointsMultiplierOverride: ptsMult,
        aiDifficultyOverride: aiOverride || undefined,
        ignorePremiumLock: ignorePremium,
        ignoreSequentialLock: ignoreSeq,
        simulatedAccuracy: accuracy,
        simulatedHints: hints,
      });
      setResult(res);
      const firstLvl = res.worlds[0]?.levels[0];
      if (firstLvl) {
        setSelectedFen({
          title: firstLvl.title,
          fen: firstLvl.fenStart,
          info: `AI: ${firstLvl.aiDifficultyEffective} · Est. Win ${firstLvl.winChanceEstimatePct}%`,
        });
      }
      onNotify(`Simulation complete — ${res.totals.levelsCompleted} levels cleared (zero real accounts affected).`);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    void runSim();
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/5 px-4 py-3 text-xs text-indigo-800 dark:text-indigo-200">
        <span className="flex items-center gap-2 font-semibold">
          <FlaskConical className="h-4 w-4 shrink-0" />
          Safe Sandbox Simulator — Preview unlock rules, rewards, AI difficulties &amp; achievements with zero effect on live accounts.
        </span>
        <span className="tabular-nums font-medium">{worlds.length} worlds loaded</span>
      </div>

      {/* Simulation Controls */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-700/70 dark:bg-[#182235]">
        <div>
          <label className={LABEL_CLS}>Player Skill Persona</label>
          <select value={persona} onChange={(e) => setPersona(e.target.value as typeof persona)} className={INPUT_CLS}>
            <option value="beginner">Beginner (New Player)</option>
            <option value="intermediate">Intermediate Club</option>
            <option value="master">Master Contender</option>
            <option value="grandmaster">Grandmaster</option>
          </select>
        </div>
        <div>
          <label className={LABEL_CLS}>Account Tier</label>
          <select value={subscription} onChange={(e) => setSubscription(e.target.value as typeof subscription)} className={INPUT_CLS}>
            <option value="free">Free Player</option>
            <option value="premium">Academy Pro (Premium)</option>
          </select>
        </div>
        <div>
          <label className={LABEL_CLS}>Override AI Difficulty</label>
          <select value={aiOverride} onChange={(e) => setAiOverride(e.target.value)} className={INPUT_CLS}>
            <option value="">Use Each Level’s Default</option>
            <option value="beginner">Force Beginner AI</option>
            <option value="intermediate">Force Intermediate AI</option>
            <option value="expert">Force Expert AI</option>
            <option value="master">Force Master AI</option>
            <option value="grandmaster">Force Grandmaster AI</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={LABEL_CLS}>XP Mult</label>
            <input type="number" step="0.25" min="0.5" max="5" value={xpMult} onChange={(e) => setXpMult(Number(e.target.value) || 1)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Pts Mult</label>
            <input type="number" step="0.25" min="0.5" max="5" value={ptsMult} onChange={(e) => setPtsMult(Number(e.target.value) || 1)} className={INPUT_CLS} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={LABEL_CLS}>Start XP</label>
            <input type="number" min="0" value={startingXp} onChange={(e) => setStartingXp(Number(e.target.value) || 0)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Start Pts</label>
            <input type="number" min="0" value={startingPoints} onChange={(e) => setStartingPoints(Number(e.target.value) || 0)} className={INPUT_CLS} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={LABEL_CLS}>Accuracy %</label>
            <input type="number" min="0" max="100" value={accuracy} onChange={(e) => setAccuracy(Number(e.target.value) || 0)} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Hints / Lvl</label>
            <input type="number" min="0" max="10" value={hints} onChange={(e) => setHints(Number(e.target.value) || 0)} className={INPUT_CLS} />
          </div>
        </div>
        <div className="flex flex-col justify-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={ignorePremium} onChange={(e) => setIgnorePremium(e.target.checked)} />
            Simulate unlocking Premium worlds
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={ignoreSeq} onChange={(e) => setIgnoreSeq(e.target.checked)} />
            Bypass sequential prerequisites
          </label>
        </div>
        <div className="flex items-end">
          <button
            type="button"
            disabled={running}
            onClick={() => void runSim()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> {running ? 'Simulating...' : 'Run Journey Simulation'}
          </button>
        </div>
      </div>

      {/* Results */}
      {result && (
        <>
          <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-5 sm:divide-x sm:divide-y-0 dark:divide-slate-700/70 dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="p-3.5">
              <p className="text-[11px] uppercase text-slate-500 dark:text-[#AAB7C9]">Worlds Cleared</p>
              <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                {result.totals.worldsCompleted} / {result.totals.totalWorlds}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] uppercase text-slate-500 dark:text-[#AAB7C9]">Levels Cleared</p>
              <p className="text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {result.totals.levelsCompleted} / {result.totals.totalPublishedLevels}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] uppercase text-slate-500 dark:text-[#AAB7C9]">Stars Earned</p>
              <p className="flex items-center gap-1 text-xl font-bold tabular-nums text-amber-500">
                <Star className="h-4 w-4 fill-amber-400" /> {result.totals.starsEarned}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] uppercase text-slate-500 dark:text-[#AAB7C9]">XP Gained</p>
              <p className="text-xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                +{result.totals.xpGained.toLocaleString()}
              </p>
            </div>
            <div className="p-3.5">
              <p className="text-[11px] uppercase text-slate-500 dark:text-[#AAB7C9]">Points Gained</p>
              <p className="flex items-center gap-1 text-xl font-bold tabular-nums text-amber-600 dark:text-[#E5B85C]">
                <Coins className="h-4 w-4" /> +{result.totals.pointsGained.toLocaleString()}
              </p>
            </div>
          </div>

          {result.achievementsUnlocked.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="font-semibold">Achievements triggered:</span>
              {result.achievementsUnlocked.map((a) => (
                <span key={a.id} className="font-medium">
                  {a.title} (+{a.xp} XP / +{a.points} Pts)
                </span>
              ))}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[1fr_290px]">
            <div className="space-y-3">
              {result.worlds.map((w) => (
                <div
                  key={w.worldId}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-700/60">
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                        W{w.worldNumber}: {w.title}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                        {w.unlocked
                          ? w.worldCompleted
                            ? `CLEARED · Bonus +${w.worldBonusXp} XP / +${w.worldBonusPts} Pts`
                            : 'UNLOCKED'
                          : `LOCKED · ${w.lockReasons.join('; ')}`}
                      </span>
                    </div>
                    <span className={`text-[11px] font-bold ${w.unlocked ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {w.levels.filter((l) => l.simulatedOutcome === 'completed').length}/{w.levels.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/50">
                    {w.levels.map((l) => (
                      <button
                        key={l.levelId}
                        type="button"
                        onClick={() =>
                          setSelectedFen({
                            title: l.title,
                            fen: l.fenStart,
                            info: `AI: ${l.aiDifficultyEffective} · Est. Win ${l.winChanceEstimatePct}%${l.lockReason ? ` · ${l.lockReason}` : ''}`,
                          })
                        }
                        className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1E2B42]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            L{l.levelNumber}. {l.title}
                          </span>
                          <span className="ml-2 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                            {l.aiDifficultyEffective} · Est. Win {l.winChanceEstimatePct}%
                          </span>
                          {l.lockReason && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">{l.lockReason}</p>
                          )}
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                          {l.simulatedOutcome === 'completed'
                            ? `${l.starsEarned}★ · +${l.xpEarned} XP · +${l.pointsEarned} Pts`
                            : l.simulatedOutcome.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Live Selected Level Board Preview */}
            <div className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:sticky lg:top-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                Level Position Preview
              </h4>
              {selectedFen ? (
                <>
                  <MiniChessPreview fen={selectedFen.fen} className="mx-auto h-56 w-56" />
                  <p className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{selectedFen.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{selectedFen.info}</p>
                  <p className="break-all font-mono text-[10px] text-slate-400">{selectedFen.fen}</p>
                </>
              ) : (
                <p className="text-xs text-slate-400">Select any simulated level row to inspect its starting board.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 3. HEALTH MONITOR & AUTOMATED LEVEL TESTING
// ══════════════════════════════════════════════════════════════════════════════

export function HealthMonitorAndTestsPanel({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [health, setHealth] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsHealth>> | null>(null);
  const [testRun, setTestRun] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsRunTests>> | null>(null);
  const [testHistory, setTestHistory] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsTestHistory>>['runs']>([]);
  const [running, setRunning] = useState(false);

  const load = async () => {
    try {
      const [h, hist] = await Promise.all([
        academyApi.adminAdvOpsHealth(),
        academyApi.adminAdvOpsTestHistory(),
      ]);
      setHealth(h);
      setTestHistory(hist.runs);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const runTests = async () => {
    setRunning(true);
    try {
      const res = await academyApi.adminAdvOpsRunTests();
      setTestRun(res);
      onNotify(`Tested ${res.totalLevels} levels in ${res.durationMs}ms: ${res.passedCount} pass, ${res.failedCount} fail.`);
      await load();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            System Health Monitor &amp; Automated Level Tests
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Live verification for FEN validity, legal solutions, unlock dependencies, duplicate rewards, and missing assets.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Re-scan
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => void runTests()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <TestTube2 className="h-3.5 w-3.5" /> {running ? 'Running Suite...' : 'Run All Level Tests'}
          </button>
        </div>
      </div>

      {health && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {health.worldHealth.map((w) => {
            const t = statusTone(w.status);
            return (
              <div key={w.worldId} className={`rounded-xl border p-3.5 ${t.bg}`}>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span>W{w.worldNumber} · {t.label}</span>
                  <span className="tabular-nums">{w.errors} err / {w.warnings} warn</span>
                </div>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{w.title}</p>
                <p className="text-[11px] opacity-80 tabular-nums">
                  {w.publishedLevelsCount}/{w.levelsCount} published levels {w.lockedDown ? '· EMERGENCY LOCKED' : ''}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {health && health.issues.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="border-b border-slate-100 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:border-slate-700/60 dark:text-[#AAB7C9]">
            Detected Issues &amp; Recommended Fixes ({health.issues.length})
          </div>
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
            {health.issues.map((i) => (
              <div key={i.id} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className={`font-bold ${i.severity === 'error' ? 'text-rose-600' : i.severity === 'warning' ? 'text-amber-600' : 'text-sky-600'}`}>
                    {i.severity.toUpperCase()}
                  </span>
                  <span className="ml-2 font-semibold text-slate-900 dark:text-[#F8FAFC]">{i.targetTitle}</span>
                  <p className="text-slate-600 dark:text-[#AAB7C9]">{i.message}</p>
                </div>
                <p className="text-[11px] italic text-slate-500 dark:text-[#AAB7C9] sm:max-w-xs sm:text-right">{i.suggestion}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {testRun && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs dark:border-slate-700/60">
            <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
              Latest Automated Test Results ({testRun.durationMs}ms)
            </span>
            <span className="font-semibold tabular-nums">
              <span className="text-emerald-600">{testRun.passedCount} pass</span> ·{' '}
              <span className="text-amber-600">{testRun.warningCount} warn</span> ·{' '}
              <span className="text-rose-600">{testRun.failedCount} fail</span>
            </span>
          </div>
          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-700/60">
            {testRun.results.map((r) => (
              <div key={r.levelId} className="px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {r.worldTitle} · {r.title}
                  </span>
                  <span className={`inline-flex items-center gap-1 font-bold uppercase text-[10px] ${
                    r.status === 'pass' ? 'text-emerald-600' : r.status === 'warning' ? 'text-amber-600' : 'text-rose-600'
                  }`}>
                    {r.status === 'pass' ? <CheckCircle2 className="h-3.5 w-3.5" /> : r.status === 'warning' ? <AlertTriangle className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {r.status}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  {r.checks.map((c) => (
                    <span key={c.name} className={c.ok ? '' : 'font-semibold text-rose-600 dark:text-rose-400'}>
                      {c.ok ? '✓' : '✗'} {c.name}: {c.detail}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {testHistory.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
          <h4 className="mb-2 font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
            Test Run History
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {testHistory.slice(0, 6).map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between py-1.5 tabular-nums">
                <span className="text-slate-700 dark:text-slate-200">
                  {new Date(h.createdAt).toLocaleString()} · {h.triggeredBy}
                </span>
                <span>
                  <span className="text-emerald-600 font-semibold">{h.passedCount} pass</span> ·{' '}
                  <span className="text-amber-600">{h.warningCount} warn</span> ·{' '}
                  <span className="text-rose-600">{h.failedCount} fail</span> ({h.durationMs}ms)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. CHANGE HISTORY, VERSION CONTROL & VERIFIED BACKUPS
// ══════════════════════════════════════════════════════════════════════════════

export function HistoryVersionsBackupsPanel({
  worlds,
  perms,
  onNotify,
}: {
  worlds: AdvWorldAdmin[];
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [history, setHistory] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsHistory>>['history']>([]);
  const [versions, setVersions] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsVersions>>['versions']>([]);
  const [backups, setBackups] = useState<Awaited<ReturnType<typeof academyApi.adminAdvOpsBackups>>['backups']>([]);
  const [backupLabel, setBackupLabel] = useState('Pre-release safety backup');
  const [backupScope, setBackupScope] = useState<'full_config' | 'worlds_only' | 'levels_only'>('full_config');
  const [verWorldId, setVerWorldId] = useState(worlds[0]?.id || '');
  const [verLabel, setVerLabel] = useState('');
  const [restoreWorldId, setRestoreWorldId] = useState(worlds[0]?.id || '');

  const load = async () => {
    try {
      const [h, v, b] = await Promise.all([
        academyApi.adminAdvOpsHistory(),
        academyApi.adminAdvOpsVersions(),
        academyApi.adminAdvOpsBackups(),
      ]);
      setHistory(h.history);
      setVersions(v.versions);
      setBackups(b.backups);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createBackup = async () => {
    try {
      await academyApi.adminAdvOpsCreateBackup({ label: backupLabel || 'Manual backup', scope: backupScope });
      onNotify('Verified backup created successfully.');
      await load();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const createDraftVersion = async () => {
    if (!verWorldId || !verLabel.trim()) return;
    try {
      const res = await academyApi.adminAdvOpsCreateVersion({
        entityType: 'world',
        entityId: verWorldId,
        label: verLabel.trim(),
      });
      onNotify(`Saved draft v${res.versionNumber}: ${verLabel}`);
      setVerLabel('');
      await load();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-5">
      {/* Verified Backups */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Archive className="h-4 w-4 text-emerald-500" /> Verified Backups &amp; Scoped Recovery
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Restoring a configuration backup automatically creates a safety backup and never overwrites unrelated player progress.
            </p>
          </div>
        </div>
        {perms.canManage && (
          <div className="flex flex-wrap gap-2">
            <input value={backupLabel} onChange={(e) => setBackupLabel(e.target.value)} placeholder="Backup label" className={`${INPUT_CLS} max-w-xs`} />
            <select value={backupScope} onChange={(e) => setBackupScope(e.target.value as typeof backupScope)} className={`${INPUT_CLS} max-w-[180px]`}>
              <option value="full_config">Full Config</option>
              <option value="worlds_only">Worlds Only</option>
              <option value="levels_only">Levels Only</option>
            </select>
            <button type="button" onClick={() => void createBackup()} className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500">
              Create Backup
            </button>
          </div>
        )}
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
          {backups.length === 0 ? (
            <p className="py-2 text-slate-400">No backups created yet. Click Create Backup to snapshot your Adventure configuration.</p>
          ) : (
            backups.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {b.label} <span className="font-normal text-slate-500">({b.scope})</span>
                  </p>
                  <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                    {new Date(b.createdAt).toLocaleString()} · {Math.round(b.sizeBytes / 1024)} KB · {b.checksum} · {b.verified ? 'VERIFIED' : 'CHECK NEEDED'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const v = await academyApi.adminAdvOpsVerifyBackup(b.id);
                      onNotify(v.valid ? `Checksum verified: ${v.computedChecksum}` : 'Integrity check failed!', v.valid ? 'ok' : 'err');
                      await load();
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:text-slate-200"
                  >
                    Verify
                  </button>
                  {perms.canAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await academyApi.adminAdvOpsRestoreBackup(b.id, { restoreTarget: 'config_only' });
                          onNotify('Restored global config only (player data untouched).');
                          await load();
                        }}
                        className="rounded-lg border border-amber-500/40 px-2.5 py-1 font-semibold text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                      >
                        Restore Config
                      </button>
                      {worlds.length > 0 && (
                        <div className="flex items-center gap-1">
                          <select value={restoreWorldId} onChange={(e) => setRestoreWorldId(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#0F172A]">
                            {worlds.map((w) => <option key={w.id} value={w.id}>W{w.worldNumber}</option>)}
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await academyApi.adminAdvOpsRestoreBackup(b.id, { restoreTarget: 'single_world', targetId: restoreWorldId });
                                onNotify('Restored selected world configuration.');
                              } catch (e) {
                                onNotify((e as Error).message, 'err');
                              }
                            }}
                            className="rounded-lg border border-slate-200 px-2 py-1 font-semibold text-slate-700 hover:border-emerald-500 dark:border-slate-700 dark:text-slate-200"
                          >
                            Restore W
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Draft Version Control */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <GitBranch className="h-4 w-4 text-indigo-500" /> Draft Version Control &amp; Releases
        </h3>
        {perms.canEdit && worlds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <select value={verWorldId} onChange={(e) => setVerWorldId(e.target.value)} className={`${INPUT_CLS} max-w-[220px]`}>
              {worlds.map((w) => (
                <option key={w.id} value={w.id}>W{w.worldNumber}: {w.title}</option>
              ))}
            </select>
            <input value={verLabel} onChange={(e) => setVerLabel(e.target.value)} placeholder="Version release note..." className={`${INPUT_CLS} max-w-xs`} />
            <button type="button" onClick={() => void createDraftVersion()} className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-500">
              Snapshot Draft Version
            </button>
          </div>
        )}
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
          {versions.length === 0 ? (
            <p className="py-2 text-slate-400">No versioned releases saved yet.</p>
          ) : (
            versions.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">v{v.versionNumber} · {v.label}</span>
                  <span className="ml-2 text-[11px] uppercase text-slate-500">{v.status} · {v.entityType}:{v.entityId}</span>
                </div>
                {v.status === 'draft' && perms.canManage && (
                  <button
                    type="button"
                    onClick={async () => {
                      await academyApi.adminAdvOpsPublishVersion(v.id);
                      onNotify(`Published v${v.versionNumber}.`);
                      await load();
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-500"
                  >
                    Publish Release
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Change History & One-Click Rollback */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/70 dark:bg-[#182235]">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <History className="h-4 w-4 text-amber-500" /> Change History &amp; One-Click Rollback
        </h3>
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-700/60">
          {history.length === 0 ? (
            <p className="py-2 text-slate-400">Changes to toggles, dependencies, and versions will appear here with rollback support.</p>
          ) : (
            history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {h.entityTitle} <span className="font-normal text-slate-500">· {h.action} by {h.actorName}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    {h.note || 'No note'} · {new Date(h.createdAt).toLocaleString()}
                  </p>
                </div>
                {h.before && perms.canAdmin && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await academyApi.adminAdvOpsRollbackHistory(h.id);
                        onNotify(`Reverted "${h.entityTitle}" to previous version.`);
                        await load();
                      } catch (e) {
                        onNotify((e as Error).message, 'err');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 font-semibold text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                  >
                    <RotateCcw className="h-3 w-3" /> Rollback
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
