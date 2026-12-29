import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  Gift,
  Plus,
  RefreshCw,
  Trash2,
  Webhook,
  Wrench,
  X,
} from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminOpsToolsTabProps {
  onNotify: (msg: string) => void;
}

type Diagnostics = Awaited<ReturnType<typeof academyApi.adminDiagnostics>>;
type WebhookItem = Awaited<ReturnType<typeof academyApi.adminWebhooks>>['webhooks'][number];

const EXPORT_DATASETS = [
  { id: 'users', label: 'Users Roster', desc: 'Accounts, roles, XP, streaks & mastery' },
  { id: 'receipts', label: 'Checkout Receipts', desc: 'Completed & pending payment sessions' },
  { id: 'billing_events', label: 'Billing Events', desc: 'Grants, cancellations & revenue events' },
  { id: 'price_history', label: 'Plan Price History', desc: 'Full audit trail of pricing edits' },
  { id: 'tickets', label: 'Support Tickets', desc: 'Open, in-progress & resolved tickets' },
  { id: 'feature_flags', label: 'Feature Flags', desc: 'Live toggles, audiences & rollouts' },
  { id: 'audit_log', label: 'Admin Audit Log', desc: 'Recent 2,000 administrative actions' },
];

const WEBHOOK_EVENTS = [
  'subscription.created',
  'subscription.cancelled',
  'plan.updated',
  'user.registered',
  'ticket.created',
  'bulk.grant',
];

export const AdminOpsToolsTab: React.FC<AdminOpsToolsTabProps> = ({ onNotify }) => {
  const [sub, setSub] = useState<'bulk' | 'diagnostics' | 'exports' | 'webhooks'>('bulk');

  // Bulk grants
  const [cohort, setCohort] = useState<'all' | 'free' | 'premium' | 'inactive_30d'>('all');
  const [grantType, setGrantType] = useState<'xp' | 'points' | 'trial_days'>('points');
  const [amount, setAmount] = useState('100');
  const [reason, setReason] = useState('Seasonal appreciation bonus');
  const [granting, setGranting] = useState(false);

  // Diagnostics & DB Inspector
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [inspectTable, setInspectTable] = useState<string | null>(null);
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [inspecting, setInspecting] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  // Exports
  const [exporting, setExporting] = useState<string | null>(null);

  // Webhooks
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState<string[]>(['subscription.created', 'ticket.created']);
  const [addingWh, setAddingWh] = useState(false);

  const loadDiagnostics = async () => {
    try {
      setDiag(await academyApi.adminDiagnostics());
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load diagnostics.');
    }
  };

  const loadWebhooks = async () => {
    try {
      const res = await academyApi.adminWebhooks();
      setWebhooks(res.webhooks);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load webhooks.');
    }
  };

  useEffect(() => {
    if (sub === 'diagnostics') void loadDiagnostics();
    if (sub === 'webhooks') void loadWebhooks();
  }, [sub]);

  const handleBulkGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.max(1, Math.min(50000, Math.round(Number(amount || 0))));
    if (reason.trim().length < 3) {
      onNotify('Enter a short reason for the audit log.');
      return;
    }
    setGranting(true);
    try {
      const res = await academyApi.adminBulkGrant({
        cohort,
        grantType,
        amount: num,
        reason: reason.trim(),
      });
      onNotify(`Granted +${num} ${grantType.replace('_', ' ')} to ${res.affected} account(s).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk grant failed.');
    } finally {
      setGranting(false);
    }
  };

  const handleInspect = async (name: string) => {
    setInspectTable(name);
    setInspecting(true);
    try {
      const res = await academyApi.adminInspectTable(name);
      setTableRows(res.rows);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not inspect table.');
      setTableRows([]);
    } finally {
      setInspecting(false);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const res = await academyApi.adminCleanupDb();
      onNotify(`Cleaned ${res.removedSessions} expired session(s) and ${res.removedCheckouts} stale checkout(s).`);
      await loadDiagnostics();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cleanup failed.');
    } finally {
      setCleaning(false);
    }
  };

  const handleExport = async (dataset: string, format: 'csv' | 'json') => {
    setExporting(`${dataset}_${format}`);
    try {
      await academyApi.adminDownloadExport(dataset, format);
      onNotify(`Downloaded gambit-${dataset}.${format}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  };

  const toggleWhEvent = (ev: string) => {
    setWhEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]));
  };

  const handleAddWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (whEvents.length === 0) {
      onNotify('Select at least one webhook event.');
      return;
    }
    setAddingWh(true);
    try {
      await academyApi.adminCreateWebhook({
        name: whName.trim(),
        url: whUrl.trim(),
        events: whEvents,
        active: true,
      });
      setWhName('');
      setWhUrl('');
      onNotify('Added outbound webhook.');
      await loadWebhooks();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add webhook.');
    } finally {
      setAddingWh(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Ops & Diagnostics Suite</h2>
        <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
          Run cohort-wide grants, inspect SQLite health safely, export audited reports, and configure outbound webhooks.
        </p>
      </div>

      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {(
          [
            { id: 'bulk', label: 'Bulk Grants', icon: Gift },
            { id: 'diagnostics', label: 'Diagnostics & DB', icon: Database },
            { id: 'exports', label: 'Export Center', icon: Download },
            { id: 'webhooks', label: 'Webhooks', icon: Webhook },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSub(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              sub === id
                ? 'bg-[#E5B85C] text-[#101827]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* BULK GRANTS */}
      {sub === 'bulk' && (
        <form onSubmit={handleBulkGrant} className="max-w-xl rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Grant XP, Points, or Pro Trial Days</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Audience Cohort</span>
              <select value={cohort} onChange={(e) => setCohort(e.target.value as typeof cohort)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                <option value="all">All Members</option>
                <option value="free">Free Tier Only</option>
                <option value="premium">Pro Tier Only</option>
                <option value="inactive_30d">Inactive 30+ Days</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Grant Type</span>
              <select value={grantType} onChange={(e) => setGrantType(e.target.value as typeof grantType)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                <option value="points">Reward Points</option>
                <option value="xp">Academy XP</option>
                <option value="trial_days">Pro Trial Days</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Amount</span>
              <input type="number" min="1" max="50000" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            </label>
          </div>
          <label className="block text-xs">
            <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Audit Reason</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} required className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
          </label>
          <button
            type="submit"
            disabled={granting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] disabled:opacity-60"
          >
            <Gift className="h-3.5 w-3.5" /> {granting ? 'Applying Grant...' : 'Run Bulk Grant'}
          </button>
        </form>
      )}

      {/* DIAGNOSTICS & DB INSPECTOR */}
      {sub === 'diagnostics' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid flex-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
                <p className="text-[11px] uppercase text-slate-400">SQLite Integrity</p>
                <p className={`mt-1 text-xl font-bold uppercase ${diag?.integrity === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-[#E5B85C]'}`}>
                  {diag?.integrity ?? '...'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
                <p className="text-[11px] uppercase text-slate-400">Process Memory</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                  {diag ? `${diag.memoryMb.rss} MB` : '...'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
                <p className="text-[11px] uppercase text-slate-400">Uptime</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                  {diag ? `${Math.floor(diag.uptimeSeconds / 60)}m` : '...'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Env Readiness & Cleanup */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#182235]">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Environment Readiness</h3>
                <button type="button" onClick={() => void loadDiagnostics()} className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white">
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-2">
                {(diag?.envReadiness || []).map((e) => (
                  <div key={e.key} className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs last:border-0 last:pb-0 dark:border-slate-800">
                    <span className="text-slate-600 dark:text-[#AAB7C9]">{e.label}</span>
                    <span className={`font-semibold ${e.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-[#E5B85C]'}`}>
                      {e.configured ? 'Configured' : 'Not Set'}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
                <div className="text-xs">
                  <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">Cleanup Candidates</p>
                  <p className="text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                    {diag?.cleanupCandidates.expiredSessions ?? 0} expired sessions · {diag?.cleanupCandidates.staleCheckouts ?? 0} stale checkouts
                  </p>
                </div>
                <button
                  type="button"
                  disabled={cleaning}
                  onClick={() => void handleCleanup()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827] disabled:opacity-60"
                >
                  <Wrench className="h-3.5 w-3.5" /> {cleaning ? 'Cleaning...' : 'Run Cleanup'}
                </button>
              </div>
            </div>

            {/* Table row counts */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Safe Table Inspector</h3>
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {(diag?.tables || []).map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => void handleInspect(t.name)}
                    className="flex w-full items-center justify-between py-2 px-1 text-left text-xs hover:bg-slate-50 dark:hover:bg-[#1f2c43]"
                  >
                    <span className="font-mono text-slate-700 dark:text-slate-200">{t.name}</span>
                    <span className="tabular-nums text-slate-500 dark:text-[#AAB7C9]">{t.rows.toLocaleString()} rows</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {inspectTable && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <div className="flex items-center justify-between">
                <h4 className="font-mono text-xs font-bold text-amber-700 dark:text-[#E5B85C]">
                  Preview: {inspectTable} (sensitive columns masked, max 25 rows)
                </h4>
                <button type="button" onClick={() => setInspectTable(null)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {inspecting ? (
                <p className="text-xs text-slate-400">Loading rows...</p>
              ) : tableRows.length === 0 ? (
                <p className="text-xs text-slate-400">Table is empty.</p>
              ) : (
                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                      <tr>
                        {Object.keys(tableRows[0]).map((col) => (
                          <th key={col} className="py-1.5 pr-3 font-mono font-semibold whitespace-nowrap">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {tableRows.map((row, idx) => (
                        <tr key={idx}>
                          {Object.keys(tableRows[0]).map((col) => (
                            <td key={col} className="py-1.5 pr-3 font-mono text-slate-600 whitespace-nowrap dark:text-slate-300">
                              {String(row[col] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* EXPORT CENTER */}
      {sub === 'exports' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXPORT_DATASETS.map((ds) => (
            <div key={ds.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{ds.label}</h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#AAB7C9]">{ds.desc}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={exporting === `${ds.id}_csv`}
                  onClick={() => void handleExport(ds.id, 'csv')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827]"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button
                  type="button"
                  disabled={exporting === `${ds.id}_json`}
                  onClick={() => void handleExport(ds.id, 'json')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-[#F8FAFC]"
                >
                  <Download className="h-3.5 w-3.5" /> JSON
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* WEBHOOKS */}
      {sub === 'webhooks' && (
        <div className="space-y-4">
          <form onSubmit={handleAddWebhook} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Add Outbound Webhook</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <input value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="Webhook name (e.g. Billing Alerts)" required className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
              <input type="url" value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://example.com/webhooks/gambit" required className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            </div>
            <div className="flex flex-wrap gap-2">
              {WEBHOOK_EVENTS.map((ev) => (
                <label key={ev} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-mono text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]">
                  <input type="checkbox" checked={whEvents.includes(ev)} onChange={() => toggleWhEvent(ev)} className="accent-[#E5B85C]" />
                  {ev}
                </label>
              ))}
            </div>
            <button type="submit" disabled={addingWh} className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]">
              <Plus className="h-3.5 w-3.5" /> {addingWh ? 'Adding...' : 'Register Webhook'}
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700/60 dark:bg-[#182235]">
            {webhooks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No outbound webhooks registered yet.</div>
            ) : (
              webhooks.map((w) => (
                <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{w.name}</p>
                    <p className="truncate font-mono text-[11px] text-slate-500 dark:text-[#AAB7C9]">{w.url}</p>
                    <p className="mt-1 font-mono text-[10px] text-amber-700 dark:text-[#E5B85C]">{w.events.join(' · ')}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await academyApi.adminToggleWebhook(w.id, !w.active);
                          await loadWebhooks();
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Failed to toggle webhook.');
                        }
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        w.active ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-[#101827] dark:text-[#AAB7C9]'
                      }`}
                    >
                      {w.active ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await academyApi.adminDeleteWebhook(w.id);
                          await loadWebhooks();
                          onNotify('Removed webhook.');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Delete failed.');
                        }
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
