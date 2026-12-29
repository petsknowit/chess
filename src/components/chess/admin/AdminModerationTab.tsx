import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flag, Plus, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminModerationTabProps {
  onNotify: (msg: string) => void;
}

interface CommunityItem {
  id: string;
  kind: string;
  author_name: string;
  target_ref: string;
  body: string;
  status: 'pending' | 'approved' | 'rejected' | 'flagged';
  report_reason: string | null;
  reported_count: number;
  created_at: string;
}

interface ModRule {
  id: string;
  pattern: string;
  action: 'flag' | 'reject';
  active: number;
}

interface ModHistory {
  id: string;
  item_id: string;
  actor_name: string;
  action: string;
  notes: string;
  created_at: string;
}

export const AdminModerationTab: React.FC<AdminModerationTabProps> = ({ onNotify }) => {
  const [subTab, setSubTab] = useState<'queue' | 'rules' | 'history'>('queue');
  const [items, setItems] = useState<CommunityItem[]>([]);
  const [rules, setRules] = useState<ModRule[]>([]);
  const [history, setHistory] = useState<ModHistory[]>([]);
  const [filter, setFilter] = useState<'all' | 'pending' | 'flagged' | 'approved' | 'rejected'>('all');
  const [pattern, setPattern] = useState('');
  const [ruleAction, setRuleAction] = useState<'flag' | 'reject'>('flag');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminModeration();
      setItems(res.items as unknown as CommunityItem[]);
      setRules(res.rules as unknown as ModRule[]);
      setHistory(res.history as unknown as ModHistory[]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load moderation queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSetStatus = async (id: string, status: 'approved' | 'rejected' | 'flagged') => {
    try {
      await academyApi.adminUpdateModerationItem(id, status, `Set via moderation console`);
      onNotify(`Marked item as ${status}.`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await academyApi.adminCreateModerationRule(pattern, ruleAction);
      setPattern('');
      onNotify('Spam / blocked-word filter added.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add rule.');
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await academyApi.adminDeleteModerationRule(id);
      onNotify('Filter rule removed.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const visibleItems = filter === 'all' ? items : items.filter((i) => i.status === filter);
  const pendingCount = items.filter((i) => i.status === 'pending').length;
  const flaggedCount = items.filter((i) => i.status === 'flagged').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
          {[
            { id: 'queue', label: `Moderation Queue (${pendingCount + flaggedCount})` },
            { id: 'rules', label: `Auto-Filter Rules (${rules.length})` },
            { id: 'history', label: `History (${history.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as 'queue' | 'rules' | 'history')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                subTab === t.id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'queue' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(['all', 'pending', 'flagged', 'approved', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`rounded-lg border px-3 py-1.5 font-semibold capitalize ${
                  filter === st
                    ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-amber-700 dark:text-[#E5B85C]'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-700/60 dark:bg-[#182235] dark:divide-slate-800">
            {loading ? (
              <p className="p-6 text-xs text-slate-500">Loading community items...</p>
            ) : visibleItems.length === 0 ? (
              <div className="p-8 text-center">
                <ShieldAlert className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-xs font-medium text-slate-500 dark:text-[#AAB7C9]">
                  No community items match this filter.
                </p>
              </div>
            ) : (
              visibleItems.map((item) => (
                <div key={item.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{item.author_name}</span>
                      <span className="text-[11px] text-slate-400 capitalize">{item.kind}</span>
                      <span
                        className={`text-[11px] font-semibold capitalize ${
                          item.status === 'approved'
                            ? 'text-emerald-600 dark:text-[#22C55E]'
                            : item.status === 'rejected'
                              ? 'text-red-500'
                              : 'text-amber-600 dark:text-[#E5B85C]'
                        }`}
                      >
                        {item.status}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200">{item.body}</p>
                    {item.report_reason && (
                      <p className="text-[11px] text-red-500">Report reason: {item.report_reason}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleSetStatus(item.id, 'approved')}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-[#22C55E]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSetStatus(item.id, 'flagged')}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 dark:text-[#E5B85C]"
                    >
                      <Flag className="h-3.5 w-3.5" /> Flag
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSetStatus(item.id, 'rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === 'rules' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddRule}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <input
              required
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="Blocked word, phrase, or link fragment..."
              className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <select
              value={ruleAction}
              onChange={(e) => setRuleAction(e.target.value as 'flag' | 'reject')}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            >
              <option value="flag">Auto-flag for review</option>
              <option value="reject">Auto-reject</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Rule
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-700/60 dark:bg-[#182235] dark:divide-slate-800">
            {rules.map((r) => (
              <div key={r.id} className="flex items-center justify-between px-4 py-3 text-xs">
                <div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">{r.pattern}</span>
                  <span className="ml-3 text-[11px] text-slate-500 capitalize">Action: {r.action}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteRule(r.id)}
                  className="p-1 text-slate-400 hover:text-red-500"
                  aria-label="Delete rule"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
              <tr>
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Moderator</th>
                <th className="py-2 pr-3 font-semibold">Action</th>
                <th className="py-2 font-semibold">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    No moderation decisions recorded yet.
                  </td>
                </tr>
              ) : (
                history.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 pr-3 text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(h.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-[#F8FAFC]">{h.actor_name}</td>
                    <td className="py-2.5 pr-3 font-mono text-amber-700 dark:text-[#E5B85C]">{h.action}</td>
                    <td className="py-2.5 text-slate-500 dark:text-[#AAB7C9]">{h.notes || h.item_id}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
