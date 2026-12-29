import React, { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  LogOut,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
  Plus,
  Coins,
  Unlock,
  Lock,
} from 'lucide-react';
import { academyApi, getAcademyToken } from '../../../lib/api.ts';
import { AdminPointsGrantCard } from './AdminPointsGrantCard.tsx';
import type { AcademyUser, AdminUserRow, Opening, PointsSummary, RbacRole } from '../../../chess/types.ts';

interface AdminUsersTabProps {
  openings: Opening[];
  currentUserId: string;
  onNotify: (msg: string) => void;
  onOwnPointsChanged?: (summary: PointsSummary, pointsBalance: number) => void;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  openings,
  currentUserId,
  onNotify,
  onOwnPointsChanged,
}) => {
  const [subTab, setSubTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<RbacRole[]>([]);
  const [allPerms, setAllPerms] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // User inspector drawer state
  const [inspectUser, setInspectUser] = useState<AdminUserRow | null>(null);
  const [inspectPoints, setInspectPoints] = useState<PointsSummary | null>(null);
  const [impersonateData, setImpersonateData] = useState<{
    user: AcademyUser;
    pointsBalance: number;
    unlockedOpenings: string[];
  } | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [editBanReason, setEditBanReason] = useState('');
  const [ptsAmount, setPtsAmount] = useState('100');
  const [ptsReason, setPtsReason] = useState('Admin reward adjustment');

  // New custom role state
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<string[]>(['dashboard.view']);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [uRes, rRes] = await Promise.all([
        academyApi.adminUsers({ q, status: statusFilter, tier: tierFilter }),
        academyApi.adminRoles(),
      ]);
      setUsers(uRes.users);
      setRoles(rRes.roles);
      setAllPerms(rRes.allPermissions);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [statusFilter, tierFilter]);

  const openInspector = async (u: AdminUserRow) => {
    setInspectUser(u);
    setEditNotes(u.adminNotes || '');
    setEditBanReason(u.banReason || '');
    try {
      const d = await academyApi.adminUserDetail(u.id);
      setInspectUser(d.user);
      setInspectPoints(d.points);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to inspect user.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await fetch('/api/admin/users/export.csv', {
        headers: { Authorization: `Bearer ${getAcademyToken() || ''}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gambit-academy-users.csv';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Exported users CSV.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'CSV export failed.');
    }
  };

  const handleBulk = async (action: string) => {
    if (selectedIds.length === 0) return;
    try {
      const res = await academyApi.adminBulkUsers(selectedIds, action);
      setSelectedIds([]);
      onNotify(`Bulk action (${action}) updated ${res.updated} user(s).`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk action failed.');
    }
  };

  const handleUpdateUser = async (payload: Record<string, unknown>, label: string) => {
    if (!inspectUser) return;
    try {
      const res = await academyApi.adminUpdateUser(inspectUser.id, payload);
      if (res.user) setInspectUser(res.user);
      onNotify(label);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleAdjustPoints = async (overrideAmount?: number) => {
    if (!inspectUser) return;
    const raw = overrideAmount !== undefined ? overrideAmount : Number(ptsAmount);
    if (!Number.isFinite(raw)) {
      onNotify('Enter a valid point amount.');
      return;
    }
    const amt = Math.round(raw);
    if (!amt || Math.abs(amt) > 100000) {
      onNotify('Enter a non-zero point amount (up to ±100,000).');
      return;
    }
    try {
      const res = await academyApi.adminAdjustUserPoints(inspectUser.id, amt, ptsReason);
      setInspectPoints(res.summary);
      setInspectUser({ ...inspectUser, pointsBalance: res.pointsBalance });
      if (inspectUser.id === currentUserId) {
        onOwnPointsChanged?.(res.summary, res.pointsBalance);
      }
      onNotify(`Adjusted points by ${amt > 0 ? '+' : ''}${amt}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Points adjustment failed.');
    }
  };

  const handleOpeningAccess = async (openingId: string, action: 'grant' | 'revoke') => {
    if (!inspectUser) return;
    try {
      const res = await academyApi.adminUserOpeningAccess(inspectUser.id, openingId, action);
      setInspectPoints(res.summary);
      onNotify(`Opening ${action === 'grant' ? 'granted' : 'revoked'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Access update failed.');
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await academyApi.adminDeleteUser(id);
      setInspectUser(null);
      onNotify('User account removed.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await academyApi.adminCreateRole({ name: newRoleName, description: newRoleDesc, permissions: newRolePerms });
      setNewRoleName('');
      setNewRoleDesc('');
      onNotify('Created custom RBAC role.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Role creation failed.');
    }
  };

  const toggleRolePerm = async (role: RbacRole, perm: string) => {
    if (role.id === 'super_admin') return;
    const next = role.permissions.includes(perm)
      ? role.permissions.filter((p) => p !== perm)
      : [...role.permissions, perm];
    try {
      await academyApi.adminUpdateRole(role.id, next);
      setRoles((prev) => prev.map((r) => (r.id === role.id ? { ...r, permissions: next } : r)));
      onNotify(`Updated ${role.name} permissions.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'users' ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <UserCog className="h-3.5 w-3.5" /> Users ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('roles')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              subTab === 'roles' ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Roles &amp; Permissions ({roles.length})
          </button>
        </div>

        {subTab === 'users' && (
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        )}
      </div>

      {subTab === 'users' ? (
        <div className="space-y-4">
          <AdminPointsGrantCard
            users={users}
            currentUserId={currentUserId}
            onNotify={onNotify}
            onAdjusted={loadAll}
            onOwnPointsChanged={onOwnPointsChanged}
          />
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadAll()}
                placeholder="Search by name, email, or ID..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="banned">Banned</option>
            </select>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
            >
              <option value="all">All Tiers</option>
              <option value="free">Free</option>
              <option value="premium">Premium</option>
            </select>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="rounded-xl bg-[#E5B85C] px-3 py-2 text-xs font-semibold text-[#101827]"
            >
              Apply
            </button>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5B85C]/40 bg-[#E5B85C]/10 px-4 py-2 text-xs">
              <span className="font-semibold text-amber-800 dark:text-[#E5B85C]">
                {selectedIds.length} selected:
              </span>
              <button type="button" onClick={() => void handleBulk('grant_premium')} className="underline">Grant Pro</button>
              <button type="button" onClick={() => void handleBulk('revoke_premium')} className="underline">Revoke Pro</button>
              <button type="button" onClick={() => void handleBulk('activate')} className="underline">Activate</button>
              <button type="button" onClick={() => void handleBulk('suspend')} className="underline text-red-500">Suspend</button>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/60 dark:bg-[#202D42]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={selectedIds.length > 0 && selectedIds.length === users.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? users.map((u) => u.id) : [])}
                    />
                  </th>
                  <th className="p-3 font-semibold">User</th>
                  <th className="p-3 font-semibold">Role</th>
                  <th className="p-3 font-semibold">Status</th>
                  <th className="p-3 font-semibold">Tier</th>
                  <th className="p-3 font-semibold text-right">Points</th>
                  <th className="p-3 font-semibold text-right">XP</th>
                  <th className="p-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr><td colSpan={8} className="p-6 text-center text-slate-500">Loading users...</td></tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-[#182235]/60">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(u.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                            )
                          }
                        />
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {u.id === currentUserId && (
                            <span className="text-[10px] font-bold uppercase tracking-wide text-amber-600 dark:text-[#E5B85C]">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{u.email}</div>
                      </td>
                      <td className="p-3 text-slate-600 dark:text-[#AAB7C9]">{u.rbacRole}</td>
                      <td className="p-3">
                        <span
                          className={`font-medium capitalize ${
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-[#22C55E]'
                              : 'text-red-500 dark:text-[#EF4444]'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="p-3 capitalize font-medium text-amber-600 dark:text-[#E5B85C]">{u.subscription}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-slate-900 dark:text-[#F8FAFC]">{u.pointsBalance.toLocaleString()}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-slate-600 dark:text-[#AAB7C9]">{u.xp}</td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openInspector(u)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E5B85C]/50 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-[#E5B85C] hover:text-[#101827] dark:text-[#E5B85C] dark:hover:text-[#101827]"
                          >
                            <Coins className="h-3 w-3" /> Points
                          </button>
                          <button
                            type="button"
                            onClick={() => void openInspector(u)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                          >
                            Manage
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Create Custom Role */}
          <form onSubmit={handleCreateRole} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-[#E5B85C]" /> Create Custom Role
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="Role name (e.g. Coach Reviewer)"
                required
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
              <input
                value={newRoleDesc}
                onChange={(e) => setNewRoleDesc(e.target.value)}
                placeholder="Short description"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {allPerms.map((p) => (
                <label key={p} className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-[#AAB7C9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRolePerms.includes(p)}
                    onChange={(e) =>
                      setNewRolePerms((prev) => (e.target.checked ? [...prev, p] : prev.filter((x) => x !== p)))
                    }
                  />
                  {p}
                </label>
              ))}
            </div>
            <button type="submit" className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827]">
              Create Role
            </button>
          </form>

          {/* Existing Roles Matrix */}
          <div className="grid gap-3">
            {roles.map((r) => (
              <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">
                      {r.name} <span className="font-mono text-[11px] font-normal text-slate-400">({r.id})</span>
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">{r.description}</p>
                  </div>
                  {r.isSystem && <span className="text-[11px] text-slate-400">System</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.permissions.includes('*') ? (
                    <span className="text-xs font-medium text-amber-600 dark:text-[#E5B85C]">
                      All permissions granted (*)
                    </span>
                  ) : (
                    allPerms.map((p) => {
                      const active = r.permissions.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => void toggleRolePerm(r, p)}
                          className={`rounded-md px-2 py-1 text-[11px] font-medium border transition ${
                            active
                              ? 'border-[#E5B85C] bg-[#E5B85C]/20 text-amber-700 dark:text-[#E5B85C]'
                              : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* User Inspector Modal */}
      {inspectUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-[#2C3E57] dark:bg-[#182235] space-y-5">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">{inspectUser.name}</h3>
                <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                  {inspectUser.email} · ID: {inspectUser.id} · Referral: {inspectUser.referralCode || '—'}
                </p>
              </div>
              <button type="button" onClick={() => setInspectUser(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Role / Status / Subscription */}
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-500">RBAC Role</label>
                <select
                  value={inspectUser.rbacRole}
                  onChange={(e) =>
                    void handleUpdateUser(
                      { rbacRole: e.target.value, role: e.target.value === 'super_admin' || e.target.value === 'admin' ? 'admin' : 'learner' },
                      'Updated role.'
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Account Status</label>
                <select
                  value={inspectUser.status}
                  onChange={(e) =>
                    void handleUpdateUser({ status: e.target.value, banReason: editBanReason || null }, `Account set to ${e.target.value}.`)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="banned">Banned</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Subscription</label>
                <div className="mt-1 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleUpdateUser({ subscription: inspectUser.subscription === 'premium' ? 'free' : 'premium', subscriptionPlan: 'monthly' }, 'Updated subscription tier.')}
                    className="flex-1 rounded-lg bg-[#E5B85C] px-2.5 py-1.5 font-semibold text-[#101827]"
                  >
                    {inspectUser.subscription === 'premium' ? 'Revoke Pro' : 'Grant Pro'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateUser({ resetProgress: true }, 'Progress reset.')}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* Manual Points Adjust */}
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-[#F8FAFC]">
                  <Coins className="h-4 w-4 text-[#E5B85C]" /> Points Balance: <span className="font-mono tabular-nums text-amber-600 dark:text-[#E5B85C]">{inspectUser.pointsBalance}</span>
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  Earned {inspectUser.pointsEarned} · Spent {inspectUser.pointsSpent}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[100, 500, 1000, -100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => void handleAdjustPoints(preset)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                      preset > 0
                        ? 'border-[#E5B85C]/50 text-amber-700 hover:bg-[#E5B85C] hover:text-[#101827] dark:text-[#E5B85C]'
                        : 'border-slate-300 text-slate-600 hover:bg-slate-200 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset > 0 ? `+${preset}` : preset}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="number"
                  value={ptsAmount}
                  onChange={(e) => setPtsAmount(e.target.value)}
                  className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  placeholder="+/- pts"
                />
                <input
                  value={ptsReason}
                  onChange={(e) => setPtsReason(e.target.value)}
                  className="flex-1 min-w-[160px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
                  placeholder="Reason"
                />
                <button
                  type="button"
                  onClick={() => void handleAdjustPoints()}
                  className="rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827]"
                >
                  Apply Points
                </button>
              </div>
            </div>

            {/* Individual Opening Access Override */}
            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] mb-2">Individual Opening Access</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {openings.map((op) => {
                  const hasGrant = inspectPoints?.unlocks.some((u) => u.openingId === op.id);
                  return (
                    <div key={op.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">
                      <span className="truncate pr-2 text-slate-800 dark:text-slate-200">{op.name}</span>
                      <button
                        type="button"
                        onClick={() => void handleOpeningAccess(op.id, hasGrant ? 'revoke' : 'grant')}
                        className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                          hasGrant ? 'text-red-500' : 'text-emerald-600 dark:text-[#22C55E]'
                        }`}
                      >
                        {hasGrant ? <><Lock className="h-3 w-3" /> Revoke</> : <><Unlock className="h-3 w-3" /> Grant</>}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Admin Notes & Ban Reason */}
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="text-[11px] text-slate-500">Ban / Suspension Reason</label>
                <input
                  value={editBanReason}
                  onChange={(e) => setEditBanReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  placeholder="Optional reason shown to user"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Internal Admin Notes</label>
                <input
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  placeholder="Private staff notes"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const data = await academyApi.adminImpersonateUser(inspectUser.id);
                      setImpersonateData({
                        user: data.user,
                        pointsBalance: data.pointsBalance,
                        unlockedOpenings: data.unlockedOpenings,
                      });
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'Preview unavailable.');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                >
                  <Eye className="h-3.5 w-3.5" /> View as User
                </button>
                {inspectUser.id !== currentUserId && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await academyApi.adminRevokeUserSessions(inspectUser.id);
                        onNotify(`Signed out all sessions for ${inspectUser.name}.`);
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'Unable to revoke sessions.');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-[#E5B85C]"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign Out Sessions
                  </button>
                )}
                {inspectUser.id !== currentUserId ? (
                  confirmDeleteUser ? (
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteUser(false);
                          void handleDeleteUser(inspectUser.id);
                        }}
                        className="rounded-lg bg-red-600 px-2.5 py-1.5 font-semibold text-white"
                      >
                        Confirm Delete
                      </button>
                      <button type="button" onClick={() => setConfirmDeleteUser(false)} className="text-slate-500">
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteUser(true)}
                      className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  )
                ) : (
                  <span className="text-[11px] text-slate-400">Active admin session</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleUpdateUser({ adminNotes: editNotes, banReason: editBanReason || null }, 'Saved notes.')}
                className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827]"
              >
                Save Notes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Read-Only View as User Modal */}
      {impersonateData && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E5B85C]/50 bg-white p-5 shadow-2xl space-y-4 dark:bg-[#182235]">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3 dark:border-slate-700">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-[#E5B85C]">
                  Read-Only Preview (Logged)
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{impersonateData.user.name}</h3>
                <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">{impersonateData.user.email}</p>
              </div>
              <button type="button" onClick={() => setImpersonateData(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
                <p className="text-[11px] text-slate-500">Tier</p>
                <p className="mt-0.5 font-bold capitalize text-slate-900 dark:text-[#F8FAFC]">{impersonateData.user.subscription}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
                <p className="text-[11px] text-slate-500">XP / Streak</p>
                <p className="mt-0.5 font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">{impersonateData.user.xp} / {impersonateData.user.streakDays}d</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
                <p className="text-[11px] text-slate-500">Points</p>
                <p className="mt-0.5 font-bold tabular-nums text-amber-600 dark:text-[#E5B85C]">{impersonateData.pointsBalance}</p>
              </div>
            </div>
            <div className="text-xs space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Unlocked Openings ({impersonateData.unlockedOpenings.length})
              </p>
              <p className="text-slate-500 dark:text-[#AAB7C9]">
                {impersonateData.unlockedOpenings.length > 0 ? impersonateData.unlockedOpenings.join(', ') : 'None yet (using free openings)'}
              </p>
              <p className="pt-2 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Onboarding Completed Lessons ({impersonateData.user.onboarding?.completedLessonIds?.length || 0})
              </p>
              <p className="text-slate-500 dark:text-[#AAB7C9]">
                Skill track: {impersonateData.user.onboarding?.level || 'Not assessed yet'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setImpersonateData(null)}
              className="w-full rounded-xl bg-[#E5B85C] py-2 text-xs font-semibold text-[#101827]"
            >
              Close Read-Only Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
