import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  CalendarClock,
  CheckCircle2,
  History,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type {
  AdventureConfigSnapshot,
  AdventureCustomAchievement,
  AdventureDiagnosticIssue,
  AdventureEvent,
  AdventureNotificationTemplate,
  GlobalAdventureSettings,
} from '../../../chess/types.ts';
import type { AdvPerms, AdvWorldAdmin } from './AdventureControlWorldsLevels.tsx';

const INPUT_CLS =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0F172A] dark:text-[#F8FAFC]';
const LABEL_CLS = 'block text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9] mb-1';

// ══════════════════════════════════════════════════════════════════════════════
// 1. REWARDS (CUSTOM ACHIEVEMENTS) & EVENTS
// ══════════════════════════════════════════════════════════════════════════════
export function RewardsEventsPanel({
  achievements,
  events,
  worlds,
  perms,
  onRefresh,
  onNotify,
}: {
  achievements: AdventureCustomAchievement[];
  events: AdventureEvent[];
  worlds: AdvWorldAdmin[];
  perms: AdvPerms;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [showAchForm, setShowAchForm] = useState(false);
  const [achForm, setAchForm] = useState({
    title: '',
    description: '',
    icon: 'Trophy',
    conditionType: 'levels_completed',
    conditionThreshold: 5,
    xpReward: 150,
    pointsReward: 75,
  });

  const [showEvForm, setShowEvForm] = useState(false);
  const [evForm, setEvForm] = useState({
    title: '',
    eventType: 'bonus_multiplier',
    description: '',
    worldId: '',
    xpMultiplier: 2,
    pointsMultiplier: 1.5,
    startsAt: new Date().toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
  });

  const createAchievement = async () => {
    try {
      await academyApi.adminAdvCreateAchievement({ ...achForm, active: true });
      onNotify(`Created achievement "${achForm.title}"`);
      setShowAchForm(false);
      setAchForm({ title: '', description: '', icon: 'Trophy', conditionType: 'levels_completed', conditionThreshold: 5, xpReward: 150, pointsReward: 75 });
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const deleteAchievement = async (id: string) => {
    try {
      await academyApi.adminAdvDeleteAchievement(id);
      onNotify('Achievement deleted');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const createEvent = async () => {
    try {
      await academyApi.adminAdvCreateEvent({
        ...evForm,
        worldId: evForm.worldId || null,
        startsAt: new Date(evForm.startsAt).toISOString(),
        endsAt: new Date(evForm.endsAt).toISOString(),
        active: true,
      });
      onNotify(`Created event "${evForm.title}"`);
      setShowEvForm(false);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const toggleEvent = async (ev: AdventureEvent) => {
    try {
      await academyApi.adminAdvUpdateEvent(ev.id, { active: !ev.active });
      onNotify(`${ev.title} ${!ev.active ? 'enabled' : 'disabled'}`);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const deleteEvent = async (id: string) => {
    try {
      await academyApi.adminAdvDeleteEvent(id);
      onNotify('Event deleted');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-6">
      {/* Events */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <CalendarClock className="h-4 w-4 text-amber-500" /> Live Events &amp; Multipliers ({events.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Active events automatically boost player XP/points awards and display banners on the Adventure hub.
            </p>
          </div>
          {perms.canManage && (
            <button
              type="button"
              onClick={() => setShowEvForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-500"
            >
              <Plus className="h-3.5 w-3.5" /> New Event
            </button>
          )}
        </div>

        {showEvForm && (
          <div className="grid gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLS}>Event Title *</label>
              <input value={evForm.title} onChange={(e) => setEvForm({ ...evForm, title: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Event Type</label>
              <select value={evForm.eventType} onChange={(e) => setEvForm({ ...evForm, eventType: e.target.value })} className={INPUT_CLS}>
                <option value="bonus_multiplier">Bonus Multiplier</option>
                <option value="weekend_challenge">Weekend Challenge</option>
                <option value="seasonal_campaign">Seasonal Campaign</option>
                <option value="limited_world">Limited World</option>
                <option value="ai_tournament">AI Tournament</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={LABEL_CLS}>XP Mult (x)</label>
                <input type="number" step="0.25" min={1} max={5} value={evForm.xpMultiplier} onChange={(e) => setEvForm({ ...evForm, xpMultiplier: Number(e.target.value) })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Points Mult (x)</label>
                <input type="number" step="0.25" min={1} max={5} value={evForm.pointsMultiplier} onChange={(e) => setEvForm({ ...evForm, pointsMultiplier: Number(e.target.value) })} className={INPUT_CLS} />
              </div>
            </div>
            <div>
              <label className={LABEL_CLS}>Target World (Blank = All)</label>
              <select value={evForm.worldId} onChange={(e) => setEvForm({ ...evForm, worldId: e.target.value })} className={INPUT_CLS}>
                <option value="">All Adventure Worlds</option>
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>W{w.worldNumber}: {w.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Starts At</label>
              <input type="datetime-local" value={evForm.startsAt} onChange={(e) => setEvForm({ ...evForm, startsAt: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Ends At</label>
              <input type="datetime-local" value={evForm.endsAt} onChange={(e) => setEvForm({ ...evForm, endsAt: e.target.value })} className={INPUT_CLS} />
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button type="button" onClick={() => setShowEvForm(false)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">Cancel</button>
              <button type="button" onClick={() => void createEvent()} className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">Create Event</button>
            </div>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {events.length === 0 && (
            <div className="md:col-span-2 rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              No seasonal events or multiplier campaigns yet.
            </div>
          )}
          {events.map((ev) => (
            <div key={ev.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{ev.title}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      ev.computedStatus === 'active'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : ev.computedStatus === 'scheduled'
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'bg-slate-500/15 text-slate-500'
                    }`}>
                      {ev.computedStatus || (ev.active ? 'active' : 'disabled')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
                    {ev.xpMultiplier}x XP · {ev.pointsMultiplier}x Points · {ev.startsAt.slice(0, 10)} → {ev.endsAt.slice(0, 10)}
                  </p>
                </div>
                {perms.canManage && (
                  <div className="flex gap-1">
                    <button type="button" onClick={() => void toggleEvent(ev)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold dark:border-slate-700">
                      {ev.active ? 'Pause' : 'Enable'}
                    </button>
                    <button type="button" onClick={() => void deleteEvent(ev.id)} className="rounded-lg border border-rose-200 p-1 text-rose-500 dark:border-rose-900/50">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Custom Achievements */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Award className="h-4 w-4 text-emerald-500" /> Custom Adventure Achievements ({achievements.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Automatically evaluated on level completion and awardable manually per player.
            </p>
          </div>
          {perms.canManage && (
            <button
              type="button"
              onClick={() => setShowAchForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <Plus className="h-3.5 w-3.5" /> New Achievement
            </button>
          )}
        </div>

        {showAchForm && (
          <div className="grid gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-4 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLS}>Title *</label>
              <input value={achForm.title} onChange={(e) => setAchForm({ ...achForm, title: e.target.value })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Condition</label>
              <select value={achForm.conditionType} onChange={(e) => setAchForm({ ...achForm, conditionType: e.target.value })} className={INPUT_CLS}>
                <option value="levels_completed">Levels Completed</option>
                <option value="stars_earned">Stars Earned</option>
                <option value="perfect_three_stars">Perfect 3-Star Levels</option>
                <option value="ai_wins">AI Match Wins</option>
                <option value="world_completed">World Completed</option>
                <option value="custom_manual">Manual Grant Only</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Description</label>
              <input value={achForm.description} onChange={(e) => setAchForm({ ...achForm, description: e.target.value })} className={INPUT_CLS} />
            </div>
            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <div>
                <label className={LABEL_CLS}>Threshold</label>
                <input type="number" min={1} value={achForm.conditionThreshold} onChange={(e) => setAchForm({ ...achForm, conditionThreshold: Number(e.target.value) })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>XP Reward</label>
                <input type="number" min={0} value={achForm.xpReward} onChange={(e) => setAchForm({ ...achForm, xpReward: Number(e.target.value) })} className={INPUT_CLS} />
              </div>
              <div>
                <label className={LABEL_CLS}>Points Reward</label>
                <input type="number" min={0} value={achForm.pointsReward} onChange={(e) => setAchForm({ ...achForm, pointsReward: Number(e.target.value) })} className={INPUT_CLS} />
              </div>
            </div>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAchForm(false)} className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">Cancel</button>
              <button type="button" onClick={() => void createAchievement()} className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Create</button>
            </div>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {achievements.map((a) => (
            <div key={a.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{a.title}</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    {a.earnedCount ?? 0} earned
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#AAB7C9]">{a.description}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {a.conditionType} ≥ {a.conditionThreshold} · +{a.xpReward} XP / +{a.pointsReward} pts
                </p>
              </div>
              {perms.canManage && (
                <button type="button" onClick={() => void deleteAchievement(a.id)} className="rounded-lg border border-rose-200 p-1.5 text-rose-500 dark:border-rose-900/50">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 2. NOTIFICATION TEMPLATES
// ══════════════════════════════════════════════════════════════════════════════
export function NotificationsPanel({
  notifications,
  perms,
  onRefresh,
  onNotify,
}: {
  notifications: AdventureNotificationTemplate[];
  perms: AdvPerms;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, AdventureNotificationTemplate>>({});

  useEffect(() => {
    const map: Record<string, AdventureNotificationTemplate> = {};
    for (const n of notifications) map[n.id] = { ...n };
    setDrafts(map);
  }, [notifications]);

  const saveNotif = async (id: string) => {
    const d = drafts[id];
    if (!d) return;
    try {
      await academyApi.adminAdvUpdateNotification(id, {
        title: d.title,
        body: d.body,
        deliverInGame: d.deliverInGame,
        deliverEmail: d.deliverEmail,
        active: d.active,
      });
      onNotify(`Saved notification template "${d.triggerEvent}"`);
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
          <Bell className="h-4 w-4 text-sky-500" /> Adventure Notification Templates ({notifications.length})
        </h3>
        <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
          Placeholders supported: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{worldTitle}'}</code>{' '}
          <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{levelTitle}'}</code>{' '}
          <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{totalStars}'}</code>
        </p>
      </div>
      <div className="space-y-3">
        {notifications.map((n) => {
          const d = drafts[n.id] || n;
          return (
            <div key={n.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-sky-700 dark:text-sky-300">
                  {n.triggerEvent}
                </span>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={d.active}
                      onChange={(e) => setDrafts({ ...drafts, [n.id]: { ...d, active: e.target.checked } })}
                    />
                    Active
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={d.deliverInGame}
                      onChange={(e) => setDrafts({ ...drafts, [n.id]: { ...d, deliverInGame: e.target.checked } })}
                    />
                    In-Game
                  </label>
                  <label className="inline-flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={d.deliverEmail}
                      onChange={(e) => setDrafts({ ...drafts, [n.id]: { ...d, deliverEmail: e.target.checked } })}
                    />
                    Email
                  </label>
                </div>
              </div>
              <input
                value={d.title}
                onChange={(e) => setDrafts({ ...drafts, [n.id]: { ...d, title: e.target.value } })}
                className={INPUT_CLS}
              />
              <textarea
                rows={2}
                value={d.body}
                onChange={(e) => setDrafts({ ...drafts, [n.id]: { ...d, body: e.target.value } })}
                className={INPUT_CLS}
              />
              {perms.canManage && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void saveNotif(n.id)}
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Template
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 3. PLAYERS, OVERRIDES & SNAPSHOTS
// ══════════════════════════════════════════════════════════════════════════════
export function PlayersControlPanel({
  worlds,
  achievements,
  perms,
  onNotify,
}: {
  worlds: AdvWorldAdmin[];
  achievements: AdventureCustomAchievement[];
  perms: AdvPerms;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<Array<{
    id: string; name: string; email: string; role: string; subscription: string;
    xp: number; pointsBalance: number; completedLevels: number; totalStars: number;
    failedAttempts: number; avgDurationSec: number; activeLevelId: string | null; lastActivityAt: string;
  }>>([]);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof academyApi.adminAdvGetPlayerDetail>> | null>(null);
  const [xpDelta, setXpDelta] = useState(0);
  const [ptsDelta, setPtsDelta] = useState(0);
  const [reason, setReason] = useState('Admin adjustment');
  const [noteDraft, setNoteDraft] = useState('');

  const loadPlayers = async (q = query) => {
    try {
      const res = await academyApi.adminAdvGetPlayers(q);
      setPlayers(res.players);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  useEffect(() => {
    void loadPlayers('');
  }, []);

  const openPlayer = async (userId: string) => {
    try {
      const res = await academyApi.adminAdvGetPlayerDetail(userId);
      setDetail(res);
      setNoteDraft(res.note?.note || '');
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const setWorldOverride = async (worldId: string, mode: 'grant' | 'revoke' | 'clear') => {
    if (!detail) return;
    try {
      await academyApi.adminAdvSetPlayerWorldAccess(detail.player.id, worldId, mode);
      onNotify(`World access set to ${mode}`);
      await openPlayer(detail.player.id);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const grantReward = async () => {
    if (!detail) return;
    try {
      await academyApi.adminAdvGrantPlayerReward(detail.player.id, { xpDelta, pointsDelta: ptsDelta, reason });
      onNotify('Adjusted player XP/points');
      setXpDelta(0);
      setPtsDelta(0);
      await openPlayer(detail.player.id);
      await loadPlayers();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const grantAch = async (achId: string) => {
    if (!detail) return;
    try {
      await academyApi.adminAdvGrantPlayerAchievement(detail.player.id, achId);
      onNotify('Achievement granted');
      await openPlayer(detail.player.id);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const resetProgress = async (scope: 'all' | 'world', worldId?: string) => {
    if (!detail) return;
    try {
      const res = await academyApi.adminAdvResetPlayerProgress(detail.player.id, {
        scope,
        worldId,
        reason: `Admin reset (${scope})`,
      });
      onNotify(`Progress reset. Auto-snapshot saved (${res.snapshotId.slice(0, 10)})`);
      await openPlayer(detail.player.id);
      await loadPlayers();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const restoreSnap = async (snapId: string) => {
    if (!detail) return;
    try {
      await academyApi.adminAdvRestorePlayerSnapshot(snapId);
      onNotify('Restored player snapshot');
      await openPlayer(detail.player.id);
      await loadPlayers();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const saveNote = async () => {
    if (!detail) return;
    try {
      await academyApi.adminAdvSavePlayerNote(detail.player.id, noteDraft);
      onNotify('Saved admin note');
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void loadPlayers(query)}
            placeholder="Search player name or email..."
            className={`${INPUT_CLS} pl-9`}
          />
        </div>
        <button
          type="button"
          onClick={() => void loadPlayers(query)}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
        >
          Search
        </button>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
            <tr>
              <th className="p-3 font-semibold">Player</th>
              <th className="p-3 font-semibold">Tier</th>
              <th className="p-3 font-semibold">Levels</th>
              <th className="p-3 font-semibold">Stars</th>
              <th className="p-3 font-semibold">Fails</th>
              <th className="p-3 font-semibold">XP / Pts</th>
              <th className="p-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {players.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="p-3">
                  <div className="font-bold text-slate-900 dark:text-[#F8FAFC]">{p.name}</div>
                  <div className="text-[11px] text-slate-400">{p.email}</div>
                </td>
                <td className="p-3">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    p.subscription === 'premium' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}>
                    {p.role === 'admin' ? 'Admin' : p.subscription}
                  </span>
                </td>
                <td className="p-3 tabular-nums">{p.completedLevels}</td>
                <td className="p-3 tabular-nums font-bold text-amber-500">{p.totalStars}★</td>
                <td className="p-3 tabular-nums">{p.failedAttempts}</td>
                <td className="p-3 tabular-nums">{p.xp} / {p.pointsBalance}</td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => void openPlayer(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Users className="h-3 w-3" /> Manage
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Player detail modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#182235]">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <div>
                <h4 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{detail.player.name}</h4>
                <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                  {detail.player.email} · {detail.player.xp} XP · {detail.player.pointsBalance} pts
                </p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* World access overrides */}
              <div>
                <h5 className={LABEL_CLS}>World Access Overrides</h5>
                <div className="space-y-1.5">
                  {worlds.map((w) => {
                    const dw = detail.worlds.find((x) => String(x.id) === w.id);
                    const ovr = dw?.accessOverride as string | undefined;
                    return (
                      <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          W{w.worldNumber}: {w.title}
                          {ovr && (
                            <span className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${ovr === 'grant' ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'}`}>
                              {ovr}
                            </span>
                          )}
                        </span>
                        {perms.canManage && (
                          <div className="flex gap-1">
                            <button type="button" onClick={() => void setWorldOverride(w.id, 'grant')} className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">Grant</button>
                            <button type="button" onClick={() => void setWorldOverride(w.id, 'revoke')} className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">Revoke</button>
                            <button type="button" onClick={() => void setWorldOverride(w.id, 'clear')} className="rounded border border-slate-300 px-2 py-0.5 text-[10px] dark:border-slate-600">Clear</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* XP / Points Adjustment & Achievements */}
              {perms.canManage && (
                <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-700 dark:bg-[#0F172A]">
                  <div className="space-y-2">
                    <div className={LABEL_CLS}>Adjust XP / Points</div>
                    <div className="grid grid-cols-2 gap-2">
                      <input type="number" value={xpDelta} onChange={(e) => setXpDelta(Number(e.target.value))} placeholder="XP +/-" className={INPUT_CLS} />
                      <input type="number" value={ptsDelta} onChange={(e) => setPtsDelta(Number(e.target.value))} placeholder="Pts +/-" className={INPUT_CLS} />
                    </div>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason..." className={INPUT_CLS} />
                    <button type="button" onClick={() => void grantReward()} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Apply Adjustment</button>
                  </div>
                  <div className="space-y-2">
                    <div className={LABEL_CLS}>Grant Custom Achievement</div>
                    <div className="flex flex-wrap gap-1.5">
                      {achievements.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => void grantAch(a.id)}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          + {a.title}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Snapshots & Reset */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className={LABEL_CLS}>Progress Snapshots &amp; Safe Reset</h5>
                  {perms.canManage && (
                    <button
                      type="button"
                      onClick={() => void resetProgress('all')}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset All (Auto-Snapshot)
                    </button>
                  )}
                </div>
                {detail.snapshots.length === 0 ? (
                  <p className="text-xs text-slate-400">No snapshots yet.</p>
                ) : (
                  <div className="space-y-1">
                    {detail.snapshots.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] dark:border-slate-700">
                        <span>{s.reason} · {s.actor_name} · {new Date(s.created_at).toLocaleString()}</span>
                        {perms.canManage && (
                          <button type="button" onClick={() => void restoreSnap(s.id)} className="font-bold text-sky-600 hover:underline dark:text-sky-400">
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Admin Note */}
              <div className="space-y-2">
                <h5 className={LABEL_CLS}>Internal Admin Note</h5>
                <textarea rows={2} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} className={INPUT_CLS} />
                {perms.canEdit && (
                  <button type="button" onClick={() => void saveNote()} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700">
                    Save Note
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// 4. DIAGNOSTICS, SIMULATOR, PERSONA PREVIEW, SETTINGS & SNAPSHOTS
// ══════════════════════════════════════════════════════════════════════════════
export function DiagnosticsSettingsPanel({
  settings,
  worlds,
  snapshots,
  recentAudit,
  perms,
  onRefresh,
  onNotify,
}: {
  settings: GlobalAdventureSettings;
  worlds: AdvWorldAdmin[];
  snapshots: AdventureConfigSnapshot[];
  recentAudit: Array<{ id: string; actorName: string; action: string; target: string; details: string; createdAt: string }>;
  perms: AdvPerms;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [draft, setDraft] = useState<GlobalAdventureSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [diag, setDiag] = useState<{ scannedAt: string; totalIssues: number; criticalCount: number; warningCount: number; issues: AdventureDiagnosticIssue[] } | null>(null);
  const [persona, setPersona] = useState<'new_player' | 'free_user' | 'premium_user' | 'returning_player'>('new_player');
  const [personaPreview, setPersonaPreview] = useState<Awaited<ReturnType<typeof academyApi.adminAdvPreviewPersona>> | null>(null);
  const [simForm, setSimForm] = useState({ accuracy: 86, hintsUsed: 1, movesTaken: 24, isFirstCompletion: true });
  const [simResult, setSimResult] = useState<Awaited<ReturnType<typeof academyApi.adminAdvSimulateScoring>> | null>(null);
  const [snapLabel, setSnapLabel] = useState('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      await academyApi.adminAdvSaveSettings(draft);
      onNotify('Saved global Adventure settings (auto-snapshot created)');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const runDiag = async () => {
    try {
      const res = await academyApi.adminAdvRunDiagnostics();
      setDiag(res);
      onNotify(`Diagnostics complete: ${res.totalIssues} issue(s) found`);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const runPersona = async () => {
    try {
      const res = await academyApi.adminAdvPreviewPersona(persona);
      setPersonaPreview(res);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const runSim = async () => {
    try {
      const res = await academyApi.adminAdvSimulateScoring({
        worldId: worlds[0]?.id,
        accuracy: simForm.accuracy,
        hintsUsed: simForm.hintsUsed,
        movesTaken: simForm.movesTaken,
        isFirstCompletion: simForm.isFirstCompletion,
      });
      setSimResult(res);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const createSnapshot = async () => {
    if (!snapLabel.trim()) return;
    try {
      await academyApi.adminAdvCreateSnapshot(snapLabel.trim());
      setSnapLabel('');
      onNotify('Configuration snapshot created');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const restoreConfigSnap = async (id: string) => {
    try {
      await academyApi.adminAdvRestoreSnapshot(id);
      onNotify('Configuration restored from snapshot');
      await onRefresh();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  return (
    <div className="space-y-6">
      {/* Diagnostics & Persona / Scoring Simulators */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Activity className="h-4 w-4 text-emerald-500" /> System Diagnostics Scanner
            </h4>
            <button type="button" onClick={() => void runDiag()} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500">
              <Play className="h-3 w-3" /> Run Scan
            </button>
          </div>
          {diag && (
            <div className="space-y-2 text-xs">
              <div className="flex gap-2 font-bold">
                <span className="text-rose-500">{diag.criticalCount} Critical</span>
                <span className="text-amber-500">{diag.warningCount} Warnings</span>
                <span className="text-slate-400">{diag.totalIssues} Total</span>
              </div>
              {diag.issues.length === 0 ? (
                <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" /> All worlds, levels, FENs, and prerequisites are healthy!
                </div>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {diag.issues.map((iss) => (
                    <div key={iss.id} className="rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                      <div className="flex items-center gap-1.5 font-bold">
                        <ShieldAlert className={`h-3 w-3 ${iss.severity === 'error' ? 'text-rose-500' : iss.severity === 'warning' ? 'text-amber-500' : 'text-sky-500'}`} />
                        <span>{iss.targetTitle}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{iss.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Sparkles className="h-4 w-4 text-amber-500" /> Scoring &amp; Multiplier Simulator
          </h4>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={LABEL_CLS}>Accuracy %</label>
              <input type="number" min={0} max={100} value={simForm.accuracy} onChange={(e) => setSimForm({ ...simForm, accuracy: Number(e.target.value) })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Hints</label>
              <input type="number" min={0} value={simForm.hintsUsed} onChange={(e) => setSimForm({ ...simForm, hintsUsed: Number(e.target.value) })} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>Moves</label>
              <input type="number" min={1} value={simForm.movesTaken} onChange={(e) => setSimForm({ ...simForm, movesTaken: Number(e.target.value) })} className={INPUT_CLS} />
            </div>
          </div>
          <button type="button" onClick={() => void runSim()} className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-500">
            Simulate Reward
          </button>
          {simResult && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-[#0F172A]">
              <div className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                Result: {simResult.stars}★ · {simResult.xpFinal} XP ({simResult.xpMultiplier}x) · {simResult.pointsFinal} pts ({simResult.pointsMultiplier}x)
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Score: {simResult.score} · Active events: {simResult.activeEvents.length > 0 ? simResult.activeEvents.join(', ') : 'None'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Persona Preview */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <UserCheck className="h-4 w-4 text-sky-500" /> Player Persona Preview
          </h4>
          <div className="flex items-center gap-2">
            <select value={persona} onChange={(e) => setPersona(e.target.value as typeof persona)} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-[#0F172A]">
              <option value="new_player">New Player</option>
              <option value="free_user">Free Player</option>
              <option value="premium_user">Premium Player</option>
              <option value="returning_player">Returning Player</option>
            </select>
            <button type="button" onClick={() => void runPersona()} className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white">Preview</button>
          </div>
        </div>
        {personaPreview && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {personaPreview.worlds.map((pw) => (
              <div key={pw.id} className="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                <div className="flex items-center justify-between">
                  <span className="font-bold">W{pw.worldNumber}: {pw.title}</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${pw.wouldBeUnlocked ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'}`}>
                    {pw.wouldBeUnlocked ? 'Open' : 'Locked'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">{pw.lockReason || pw.unlockType}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Global Settings */}
      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Global Adventure System Settings</h4>
          {perms.canAdmin && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveSettings()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Global Settings'}
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-xs font-semibold dark:border-slate-700">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
            Adventure Mode Enabled
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-500/5 p-3 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:text-amber-300">
            <input type="checkbox" checked={draft.maintenanceMode} onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })} />
            Maintenance Mode
          </label>
          <div>
            <label className={LABEL_CLS}>Global XP Multiplier</label>
            <input type="number" step="0.25" min={0.5} max={5} value={draft.xpMultiplier} onChange={(e) => setDraft({ ...draft, xpMultiplier: Number(e.target.value) })} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Global Points Multiplier</label>
            <input type="number" step="0.25" min={0.5} max={5} value={draft.pointsMultiplier} onChange={(e) => setDraft({ ...draft, pointsMultiplier: Number(e.target.value) })} className={INPUT_CLS} />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className={LABEL_CLS}>Maintenance Message</label>
            <input value={draft.maintenanceMessage} onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Default Time Limit (s)</label>
            <input type="number" min={0} value={draft.defaultTimeLimitSec} onChange={(e) => setDraft({ ...draft, defaultTimeLimitSec: Number(e.target.value) })} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Default Hint Limit</label>
            <input type="number" min={0} value={draft.defaultHintLimit} onChange={(e) => setDraft({ ...draft, defaultHintLimit: Number(e.target.value) })} className={INPUT_CLS} />
          </div>
          <div>
            <label className={LABEL_CLS}>Analysis Availability</label>
            <select value={draft.defaultAnalysisAvailability} onChange={(e) => setDraft({ ...draft, defaultAnalysisAvailability: e.target.value as GlobalAdventureSettings['defaultAnalysisAvailability'] })} className={INPUT_CLS}>
              <option value="both">During &amp; After</option>
              <option value="during">During Only</option>
              <option value="after">After Only</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLS}>Free Daily Analysis Limit</label>
            <input type="number" min={0} value={draft.freeDailyAnalysisLimit} onChange={(e) => setDraft({ ...draft, freeDailyAnalysisLimit: Number(e.target.value) })} className={INPUT_CLS} />
          </div>
        </div>
      </div>

      {/* Config Snapshots & Audit Log */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <h4 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <History className="h-4 w-4 text-purple-500" /> Configuration Snapshots
          </h4>
          {perms.canAdmin && (
            <div className="flex gap-2">
              <input value={snapLabel} onChange={(e) => setSnapLabel(e.target.value)} placeholder="Snapshot label..." className={INPUT_CLS} />
              <button type="button" onClick={() => void createSnapshot()} className="shrink-0 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-bold text-white">Save</button>
            </div>
          )}
          <div className="max-h-56 space-y-1.5 overflow-y-auto">
            {snapshots.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{s.label}</div>
                  <div className="text-[10px] text-slate-400">{s.actorName} · {new Date(s.createdAt).toLocaleString()}</div>
                </div>
                {perms.canAdmin && (
                  <button type="button" onClick={() => void restoreConfigSnap(s.id)} className="text-[11px] font-bold text-purple-600 hover:underline dark:text-purple-400">
                    Restore
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
          <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Recent Adventure Audit Log</h4>
          <div className="max-h-64 space-y-1.5 overflow-y-auto text-[11px]">
            {recentAudit.map((a) => (
              <div key={a.id} className="rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
                <div className="flex justify-between font-semibold text-slate-700 dark:text-slate-200">
                  <span>{a.action}</span>
                  <span className="text-slate-400">{new Date(a.createdAt).toLocaleDateString()}</span>
                </div>
                <div className="text-slate-500 dark:text-[#AAB7C9]">{a.actorName} · {a.details}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
