import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, Plus, RefreshCw, Shield, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminProtectionTabProps {
  onNotify: (msg: string) => void;
}

export const AdminProtectionTab: React.FC<AdminProtectionTabProps> = ({ onNotify }) => {
  const [policy, setPolicy] = useState<Record<string, unknown>>({});
  const [allowlist, setAllowlist] = useState<Record<string, unknown>[]>([]);
  const [approvals, setApprovals] = useState<Record<string, unknown>[]>([]);
  const [failedLogins, setFailedLogins] = useState<Record<string, unknown>[]>([]);
  const [backups, setBackups] = useState<Record<string, unknown>[]>([]);
  const [verifyResult, setVerifyResult] = useState<{ id: string; valid: boolean; msg: string } | null>(null);
  const [ipInput, setIpInput] = useState('');
  const [ipLabel, setIpLabel] = useState('');
  const [aprType, setAprType] = useState('bulk_user_delete');
  const [aprTarget, setAprTarget] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminProtection();
      setPolicy(res.policy);
      setAllowlist(res.allowlist);
      setApprovals(res.approvals);
      setFailedLogins(res.failedLogins);
      setBackups(res.backups);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load protection settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const savePolicy = async (patch: Record<string, unknown>) => {
    try {
      const res = await academyApi.adminSaveProtectionPolicy(patch);
      setPolicy(res.policy);
      onNotify('Protection policy updated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleAddIp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await academyApi.adminAddIpAllowlist(ipInput.trim(), ipLabel.trim());
      setIpInput('');
      setIpLabel('');
      onNotify('Approved IP added.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid IP');
    }
  };

  const handleVerifyBackup = async (id: string) => {
    try {
      const res = await academyApi.adminVerifyBackup(id);
      if (res.valid) {
        setVerifyResult({ id, valid: true, msg: `Verified restore integrity: ${res.tablesCount} tables, ${res.totalRows} rows valid.` });
        onNotify('Backup integrity verified!');
      } else {
        setVerifyResult({ id, valid: false, msg: res.error || 'Snapshot corrupt' });
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-[#E5B85C]" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Advanced Website Protection</h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Rate limiting, spam &amp; content shields, IP allowlists, approval workflows, suspicious login alerts, and backup verification.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Shields Grid */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[
          { key: 'rateLimitEnabled', label: 'Rate Limiting', desc: 'Block excessive auth & report bursts' },
          { key: 'spamShieldEnabled', label: 'Spam Registration Shield', desc: 'Throttle automated account signups' },
          { key: 'contentProtectionEnabled', label: 'Content Protection', desc: 'Guard against unsafe HTML & URL schemes' },
          { key: 'requireApprovalForSensitive', label: 'Sensitive Action Approvals', desc: 'Queue destructive changes for review' },
          { key: 'ipRestrictionEnabled', label: 'Admin IP Allowlist Gate', desc: 'Restrict admin access to approved IPs' },
        ].map((item) => {
          const on = Boolean(policy[item.key]);
          return (
            <div key={item.key} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{item.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#AAB7C9]">{item.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => void savePolicy({ [item.key]: !on })}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  on ? 'bg-[#22C55E] text-[#101827]' : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {on ? 'ON' : 'OFF'}
              </button>
            </div>
          );
        })}
      </div>

      {/* IP Allowlist & Backup Verification */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Approved Admin IP Allowlist</h3>
          <form onSubmit={handleAddIp} className="flex flex-wrap gap-2">
            <input
              required
              placeholder="IP or CIDR (e.g. 203.0.113.5)"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              className="flex-1 min-w-[160px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <input
              placeholder="Label (Office)"
              value={ipLabel}
              onChange={(e) => setIpLabel(e.target.value)}
              className="w-32 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <button type="submit" className="inline-flex items-center gap-1 rounded-xl bg-[#E5B85C] px-3 py-1.5 text-xs font-bold text-[#101827]">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
          <div className="space-y-1.5">
            {allowlist.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">No IP restrictions configured yet.</p>
            ) : (
              allowlist.map((ip) => (
                <div key={String(ip.id)} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]">
                  <span className="font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {String(ip.ip_cidr)} <span className="font-sans text-slate-500">{String(ip.label || '')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void academyApi.adminDeleteIpAllowlist(String(ip.id)).then(load)}
                    className="text-slate-400 hover:text-red-500"
                    aria-label="Remove IP"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <Database className="h-4 w-4 text-[#E5B85C]" /> Backup Restoration Verification
          </h3>
          {verifyResult && (
            <div className={`rounded-xl p-3 text-xs font-medium ${verifyResult.valid ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#22C55E]' : 'bg-red-500/15 text-red-500'}`}>
              {verifyResult.valid ? <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5" /> : <XCircle className="mr-1.5 inline h-3.5 w-3.5" />}
              {verifyResult.msg}
            </div>
          )}
          <div className="space-y-1.5">
            {backups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Create a backup in Database &amp; Backups to verify restore integrity.</p>
            ) : (
              backups.slice(0, 6).map((b) => (
                <div key={String(b.id)} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{String(b.label)}</p>
                    <p className="text-[10px] text-slate-500">{String(b.created_at).slice(0, 16).replace('T', ' ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleVerifyBackup(String(b.id))}
                    className="shrink-0 rounded-lg border border-emerald-500/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/10 dark:text-[#22C55E]"
                  >
                    Verify
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Admin Approval Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            <ShieldCheck className="h-4 w-4 text-[#E5B85C]" /> Sensitive Action Approval Workflow
          </h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={aprType}
              onChange={(e) => setAprType(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              <option value="bulk_user_delete">Bulk user delete</option>
              <option value="pricing_change">Pricing change</option>
              <option value="database_restore">Database restore</option>
              <option value="role_elevation">Role elevation</option>
            </select>
            <input
              placeholder="Target description"
              value={aprTarget}
              onChange={(e) => setAprTarget(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <button
              type="button"
              onClick={async () => {
                if (!aprTarget.trim()) return;
                await academyApi.adminCreateApproval({ actionType: aprType, targetLabel: aprTarget.trim() });
                setAprTarget('');
                onNotify('Approval request logged.');
                await load();
              }}
              className="rounded-lg bg-[#E5B85C] px-3 py-1 text-xs font-bold text-[#101827]"
            >
              Request
            </button>
          </div>
        </div>
        <div className="space-y-1.5">
          {approvals.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">No pending approval requests.</p>
          ) : (
            approvals.map((a) => (
              <div key={String(a.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-[#101827]">
                <div>
                  <span className="font-mono font-semibold text-amber-700 dark:text-[#E5B85C]">{String(a.action_type)}</span>
                  <span className="ml-2 font-medium text-slate-900 dark:text-[#F8FAFC]">{String(a.target_label)}</span>
                  <span className="ml-2 text-slate-500">by {String(a.requested_by)}</span>
                </div>
                {String(a.status) === 'pending' ? (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => void academyApi.adminDecideApproval(String(a.id), 'approved').then(load)}
                      className="rounded-md bg-[#22C55E] px-2 py-0.5 text-[11px] font-bold text-[#101827]"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void academyApi.adminDecideApproval(String(a.id), 'rejected').then(load)}
                      className="rounded-md bg-red-500/20 px-2 py-0.5 text-[11px] font-bold text-red-500"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-bold capitalize text-slate-500">{String(a.status)}</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Suspicious Failed Logins */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 dark:border-slate-700/60 dark:bg-[#182235]">
        <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Recent Failed Login Attempts</h3>
        {failedLogins.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">Zero failed logins recorded.</p>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-1 text-xs">
            {failedLogins.map((f) => (
              <div key={String(f.id)} className="flex justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-[#101827]">
                <span className="truncate font-mono text-slate-800 dark:text-[#F8FAFC]">{String(f.email)}</span>
                <span className="shrink-0 text-slate-500">{String(f.ip_hint || '—')} · {String(f.created_at).slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
