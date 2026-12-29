import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  Lock,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Zap,
} from 'lucide-react';
import { academyApi, getAcademyToken } from '../../../lib/api.ts';

interface AdminOpsTabProps {
  initialSection?: 'security' | 'backups' | 'automations' | 'settings';
  onNotify: (msg: string) => void;
  onSiteSettingsChanged?: () => void;
}

export const AdminOpsTab: React.FC<AdminOpsTabProps> = ({
  initialSection = 'security',
  onNotify,
  onSiteSettingsChanged,
}) => {
  const [section, setSection] = useState<'security' | 'backups' | 'automations' | 'settings'>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Security
  const [policy, setPolicy] = useState<Record<string, unknown>>({});
  const [sessions, setSessions] = useState<{ tokenPreview: string; userId: string; name: string; email: string; role: string; expiresAt: string }[]>([]);
  const [loginEvents, setLoginEvents] = useState<{ id: string; email: string; outcome: string; provider: string; created_at: string }[]>([]);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  // Backups
  const [backups, setBackups] = useState<{ id: string; label: string; size_bytes: number; actor_name: string; created_at: string }[]>([]);
  const [backupLabel, setBackupLabel] = useState('');
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  // Automations
  const [automations, setAutomations] = useState<{ id: string; name: string; description: string; schedule: string; enabled: number; last_run_at: string | null; run_count: number }[]>([]);

  // Site Settings
  const [site, setSite] = useState<Record<string, unknown>>({});
  const [confirmLockdown, setConfirmLockdown] = useState(false);

  const loadSection = async () => {
    try {
      if (section === 'security') {
        const r = await academyApi.adminSecurity();
        setPolicy(r.policy);
        setSessions(r.sessions);
        setLoginEvents(r.loginEvents as unknown as typeof loginEvents);
      } else if (section === 'backups') {
        const r = await academyApi.adminBackups();
        setBackups(r.backups);
      } else if (section === 'automations') {
        const r = await academyApi.adminAutomations();
        setAutomations(r.rules as unknown as typeof automations);
      } else if (section === 'settings') {
        const r = await academyApi.adminSiteSettings();
        setSite(r.site);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load settings.');
    }
  };

  useEffect(() => {
    void loadSection();
  }, [section]);

  const downloadWithAuth = async (url: string, filename: string) => {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${getAcademyToken() || ''}` } });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(objUrl);
      onNotify(`Downloaded ${filename}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const flags = (site.featureFlags as Record<string, boolean>) || {};

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {[
          { id: 'security', label: 'Security & Sessions', icon: Shield },
          { id: 'backups', label: 'Database & Backups', icon: Database },
          { id: 'automations', label: 'Automations', icon: Zap },
          { id: 'settings', label: 'Global Site Settings', icon: Settings },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id as typeof section)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              section === id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {section === 'security' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Security Policy</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(policy.requireAdmin2FA)}
                  onChange={(e) => setPolicy({ ...policy, requireAdmin2FA: e.target.checked })}
                />
                Require Admin 2FA policy flag
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policy.allowImpersonation !== false}
                  onChange={(e) => setPolicy({ ...policy, allowImpersonation: e.target.checked })}
                />
                Allow read-only &ldquo;View as User&rdquo;
              </label>
              <label className="flex items-center gap-2">
                <span>Max failed logins</span>
                <input
                  type="number"
                  min={3}
                  max={20}
                  value={Number(policy.maxFailedLogins || 5)}
                  onChange={(e) => setPolicy({ ...policy, maxFailedLogins: Number(e.target.value) })}
                  className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-[#101827]"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={async () => {
                await academyApi.adminSaveSecurityPolicy(policy);
                onNotify('Security policy updated.');
              }}
              className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]"
            >
              Save Policy
            </button>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Active Sessions ({sessions.length})</h3>
                {confirmRevokeAll ? (
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminRevokeAllOtherSessions();
                        setConfirmRevokeAll(false);
                        await loadSection();
                        onNotify('Revoked all other sessions.');
                      }}
                      className="rounded-lg bg-red-600 px-2.5 py-1 font-semibold text-white"
                    >
                      Confirm Sign Out All
                    </button>
                    <button type="button" onClick={() => setConfirmRevokeAll(false)} className="text-slate-500">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeAll(true)}
                    className="text-xs font-semibold text-red-500 hover:underline"
                  >
                    Revoke all others
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {sessions.map((s) => (
                  <div key={s.tokenPreview} className="flex items-center justify-between py-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{s.name}</p>
                      <p className="truncate text-[11px] text-slate-500">{s.email} · {s.tokenPreview}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminRevokeUserSessions(s.userId);
                        await loadSection();
                        onNotify(`Signed out ${s.name}.`);
                      }}
                      className="shrink-0 text-[11px] font-semibold text-red-500 hover:underline"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Login History</h3>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {loginEvents.length === 0 ? (
                  <p className="py-4 text-slate-500">No login events recorded yet.</p>
                ) : (
                  loginEvents.map((e) => (
                    <div key={e.id} className="flex items-center justify-between py-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-slate-900 dark:text-[#F8FAFC]">{e.email}</p>
                        <p className="text-[11px] text-slate-400">
                          {e.provider} · {new Date(e.created_at).toLocaleString()}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold capitalize ${
                          e.outcome === 'success' ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-500'
                        }`}
                      >
                        {e.outcome}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'backups' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[240px]">
              <input
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="Snapshot label (optional)"
                className="flex-1 min-w-[180px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]"
              />
              <button
                type="button"
                onClick={async () => {
                  await academyApi.adminCreateBackup(backupLabel || undefined);
                  setBackupLabel('');
                  await loadSection();
                  onNotify('Database snapshot created.');
                }}
                className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]"
              >
                Create Backup
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {['users', 'openings', 'puzzles', 'games'].map((entity) => (
                <button
                  key={entity}
                  type="button"
                  onClick={() =>
                    void downloadWithAuth(
                      `/api/admin/export/${entity}`,
                      entity === 'users' ? 'gambit-users.csv' : `gambit-${entity}.json`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold capitalize hover:border-[#E5B85C] dark:border-slate-700"
                >
                  <Download className="h-3 w-3" /> {entity}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-700/60 dark:bg-[#182235] dark:divide-slate-800">
            {backups.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No backups created yet. Click &ldquo;Create Backup&rdquo; to take a real snapshot.</p>
            ) : (
              backups.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">{b.label}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(b.created_at).toLocaleString()} · {(b.size_bytes / 1024).toFixed(1)} KB · by {b.actor_name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void downloadWithAuth(`/api/admin/backups/${b.id}/download`, `gambit-backup-${b.id}.json`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold dark:border-slate-700"
                    >
                      <Download className="h-3 w-3" /> JSON
                    </button>
                    {confirmRestoreId === b.id ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            await academyApi.adminRestoreBackup(b.id);
                            setConfirmRestoreId(null);
                            onNotify(`Restored snapshot "${b.label}".`);
                          }}
                          className="rounded-lg bg-amber-600 px-2.5 py-1.5 font-semibold text-white"
                        >
                          Confirm Restore
                        </button>
                        <button type="button" onClick={() => setConfirmRestoreId(null)} className="text-slate-500">
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreId(b.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1.5 font-semibold text-amber-700 dark:text-[#E5B85C]"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'automations' && (
        <div className="space-y-3">
          {automations.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
              <div className="min-w-0">
                <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">{a.name}</p>
                <p className="text-slate-500 dark:text-[#AAB7C9]">{a.description}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Schedule: {a.schedule} · Runs: {a.run_count}
                  {a.last_run_at ? ` · Last run ${new Date(a.last_run_at).toLocaleString()}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await academyApi.adminToggleAutomation(a.id, a.enabled !== 1);
                    await loadSection();
                    onNotify(a.enabled === 1 ? 'Automation paused.' : 'Automation enabled.');
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 font-semibold ${
                    a.enabled === 1 ? 'border-emerald-500/40 text-emerald-600 dark:text-[#22C55E]' : 'border-slate-300 text-slate-500'
                  }`}
                >
                  {a.enabled === 1 ? 'Enabled' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await academyApi.adminRunAutomation(a.id);
                    await loadSection();
                    onNotify(res.result);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E5B85C] px-3 py-1.5 font-semibold text-[#101827]"
                >
                  <Play className="h-3 w-3" /> Run Now
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'settings' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Brand &amp; Global Controls</h3>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Website Name</span>
                <input
                  value={String(site.siteName || 'Gambit Academy')}
                  onChange={(e) => setSite({ ...site, siteName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Accent Color</span>
                <input
                  value={String(site.primaryAccent || '#E5B85C')}
                  onChange={(e) => setSite({ ...site, primaryAccent: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono dark:border-slate-700 dark:bg-[#101827]"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-500">Footer Text</span>
                <input
                  value={String(site.footerText || '')}
                  onChange={(e) => setSite({ ...site, footerText: e.target.value })}
                  placeholder="© Gambit Academy"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-500">Maintenance Message</span>
                <input
                  value={String(site.maintenanceMessage || '')}
                  onChange={(e) => setSite({ ...site, maintenanceMessage: e.target.value })}
                  placeholder="We are briefly upgrading our chess servers. Back shortly."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827]"
                />
              </label>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={site.registrationEnabled !== false}
                  onChange={(e) => setSite({ ...site, registrationEnabled: e.target.checked })}
                />
                Allow New Registrations
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(site.maintenanceMode)}
                  onChange={(e) => setSite({ ...site, maintenanceMode: e.target.checked })}
                />
                Maintenance Mode
              </label>
              {['rooms', 'explorer', 'compete', 'train'].map((k) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer capitalize">
                  <input
                    type="checkbox"
                    checked={flags[k] !== false}
                    onChange={(e) =>
                      setSite({ ...site, featureFlags: { ...flags, [k]: e.target.checked } })
                    }
                  />
                  Enable {k}
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={async () => {
                await academyApi.adminSaveSiteSettings(site);
                onSiteSettingsChanged?.();
                onNotify('Global website settings saved and applied live.');
              }}
              className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]"
            >
              Save Global Settings
            </button>
          </div>

          <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-500 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-red-600 dark:text-red-400">Emergency Lockdown</h4>
                <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
                  Immediately restricts non-admin access across the platform. Admins always keep access so you can disable it.
                </p>
              </div>
            </div>
            {site.emergencyLockdown ? (
              <button
                type="button"
                onClick={async () => {
                  const next = { ...site, emergencyLockdown: false };
                  await academyApi.adminSaveSiteSettings(next);
                  setSite(next);
                  onSiteSettingsChanged?.();
                  onNotify('Emergency Lockdown lifted.');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Lift Lockdown
              </button>
            ) : confirmLockdown ? (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={async () => {
                    const next = { ...site, emergencyLockdown: true };
                    await academyApi.adminSaveSiteSettings(next);
                    setSite(next);
                    setConfirmLockdown(false);
                    onSiteSettingsChanged?.();
                    onNotify('Emergency Lockdown engaged.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 font-semibold text-white"
                >
                  <Lock className="h-3.5 w-3.5" /> Confirm Lockdown
                </button>
                <button type="button" onClick={() => setConfirmLockdown(false)} className="text-slate-500">
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmLockdown(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/50 px-4 py-2 text-xs font-semibold text-red-600 dark:text-red-400"
              >
                <Lock className="h-3.5 w-3.5" /> Engage Lockdown
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
