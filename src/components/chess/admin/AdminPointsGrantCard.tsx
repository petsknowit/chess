import React, { useMemo, useState } from 'react';
import { Coins, Plus, Sparkles } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type { AdminUserRow, PointsSummary } from '../../../chess/types.ts';

interface AdminPointsGrantCardProps {
  users: AdminUserRow[];
  currentUserId: string;
  onNotify: (msg: string) => void;
  onAdjusted: () => void | Promise<void>;
  onOwnPointsChanged?: (summary: PointsSummary, pointsBalance: number) => void;
}

const PRESET_AMOUNTS = [100, 500, 1000, 5000];

export const AdminPointsGrantCard: React.FC<AdminPointsGrantCardProps> = ({
  users,
  currentUserId,
  onNotify,
  onAdjusted,
  onOwnPointsChanged,
}) => {
  const [selectedUserId, setSelectedUserId] = useState<string>(currentUserId);
  const [searchText, setSearchText] = useState('');
  const [amountInput, setAmountInput] = useState('500');
  const [reason, setReason] = useState('Admin points grant');
  const [submitting, setSubmitting] = useState(false);

  const adminUser = useMemo(
    () => users.find((u) => u.id === currentUserId) || null,
    [users, currentUserId]
  );

  const sortedFilteredUsers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = users.filter((u) => {
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (a.id === currentUserId) return -1;
      if (b.id === currentUserId) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [users, searchText, currentUserId]);

  const effectiveTargetId = useMemo(() => {
    if (sortedFilteredUsers.some((u) => u.id === selectedUserId)) return selectedUserId;
    if (users.some((u) => u.id === selectedUserId)) return selectedUserId;
    return currentUserId;
  }, [sortedFilteredUsers, users, selectedUserId, currentUserId]);

  const targetUser = useMemo(
    () => users.find((u) => u.id === effectiveTargetId) || null,
    [users, effectiveTargetId]
  );

  const applyAdjustment = async (targetId: string, rawAmount: number, customReason?: string) => {
    if (!Number.isFinite(rawAmount)) {
      onNotify('Enter a valid number of points.');
      return;
    }
    const amt = Math.round(rawAmount);
    if (!amt || Math.abs(amt) > 100000) {
      onNotify('Enter a non-zero point amount (up to ±100,000).');
      return;
    }
    const labelReason = (customReason ?? reason).trim().slice(0, 180) || 'Admin points grant';
    setSubmitting(true);
    try {
      const res = await academyApi.adminAdjustUserPoints(targetId, amt, labelReason);
      const userName = users.find((u) => u.id === targetId)?.name || 'user';
      if (targetId === currentUserId) {
        onOwnPointsChanged?.(res.summary, res.pointsBalance);
        onNotify(`Added ${amt > 0 ? `+${amt}` : amt} pts to your admin profile (now ${res.pointsBalance.toLocaleString()} pts).`);
      } else {
        onNotify(`Adjusted ${userName} by ${amt > 0 ? `+${amt}` : amt} pts (now ${res.pointsBalance.toLocaleString()} pts).`);
      }
      await onAdjusted();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Points adjustment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await applyAdjustment(effectiveTargetId, Number(amountInput));
  };

  return (
    <div className="rounded-2xl border border-[#E5B85C]/40 bg-gradient-to-br from-amber-50/90 via-white to-white p-4 shadow-sm dark:border-[#E5B85C]/30 dark:from-[#1f293d] dark:via-[#182235] dark:to-[#182235]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: My Admin Profile Quick Top-Up */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E5B85C]/20 text-amber-700 dark:text-[#E5B85C]">
              <Coins className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                Points Manager
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                Your admin balance:{' '}
                <span className="font-mono font-bold tabular-nums text-amber-700 dark:text-[#E5B85C]">
                  {adminUser ? adminUser.pointsBalance.toLocaleString() : '—'} pts
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-[#AAB7C9] mr-1">
              Quick add to me:
            </span>
            {PRESET_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                disabled={submitting}
                onClick={() => void applyAdjustment(currentUserId, amt, 'Admin self top-up')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5B85C]/50 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 transition hover:bg-[#E5B85C] hover:text-[#101827] disabled:opacity-50 dark:bg-[#101827] dark:text-[#E5B85C] dark:hover:bg-[#E5B85C] dark:hover:text-[#101827]"
              >
                <Sparkles className="h-3 w-3" />+{amt.toLocaleString()}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Grant / Adjust Any User (including self) */}
        <form onSubmit={handleSubmit} className="grid flex-1 gap-2 sm:grid-cols-12 lg:max-w-2xl">
          <div className="sm:col-span-5 flex flex-col gap-1">
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter users..."
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <select
              value={effectiveTargetId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              aria-label="Select user to award points"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              {!users.some((u) => u.id === currentUserId) && (
                <option value={currentUserId}>[My Profile] Admin</option>
              )}
              {sortedFilteredUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id === currentUserId ? `[My Profile] ${u.name}` : u.name} ({u.pointsBalance.toLocaleString()} pts)
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3 flex flex-col gap-1">
            <input
              type="number"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="+/- points"
              min={-100000}
              max={100000}
              step={1}
              required
              aria-label="Points amount"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <span className="truncate text-[10px] text-slate-500 dark:text-[#AAB7C9]">
              {targetUser ? `Balance: ${targetUser.pointsBalance.toLocaleString()} pts` : 'Negative deducts'}
            </span>
          </div>

          <div className="sm:col-span-4 flex flex-col gap-1">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (optional)"
              maxLength={180}
              aria-label="Reason for point adjustment"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <button
              type="submit"
              disabled={submitting || !effectiveTargetId}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-bold text-[#101827] transition hover:brightness-105 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {submitting ? 'Applying...' : effectiveTargetId === currentUserId ? 'Add to My Profile' : 'Apply Points'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
