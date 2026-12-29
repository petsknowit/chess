import React, { useEffect, useState } from 'react';
import { MessageSquare, Plus, RefreshCw, Search, Send, Trash2, X } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminSupportTabProps {
  onNotify: (msg: string) => void;
}

type TicketData = Awaited<ReturnType<typeof academyApi.adminSupportTickets>>;
type TicketItem = TicketData['tickets'][number];

export const AdminSupportTab: React.FC<AdminSupportTabProps> = ({ onNotify }) => {
  const [data, setData] = useState<TicketData>({
    tickets: [],
    summary: { total: 0, open: 0, inProgress: 0, urgent: 0, resolved: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [cEmail, setCEmail] = useState('');
  const [cName, setCName] = useState('');
  const [cSubject, setCSubject] = useState('');
  const [cCat, setCCat] = useState('general');
  const [cPriority, setCPriority] = useState('normal');
  const [cMessage, setCMessage] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminSupportTickets({
        status: statusFilter,
        priority: priorityFilter,
        q: search,
      });
      setData(res);
      if (selectedId && !res.tickets.some((t) => t.id === selectedId)) {
        setSelectedId(res.tickets[0]?.id ?? null);
      } else if (!selectedId && res.tickets[0]) {
        setSelectedId(res.tickets[0].id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load support tickets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [statusFilter, priorityFilter]);

  const selected: TicketItem | null =
    data.tickets.find((t) => t.id === selectedId) ?? null;

  useEffect(() => {
    setNotesDraft(selected?.adminNotes ?? '');
    setReplyText('');
  }, [selected?.id]);

  const handleUpdate = async (patch: { status?: string; priority?: string; adminNotes?: string; replyText?: string }) => {
    if (!selected) return;
    setSaving(true);
    try {
      await academyApi.adminUpdateSupportTicket(selected.id, patch);
      if (patch.replyText) setReplyText('');
      onNotify(patch.replyText ? 'Reply added to ticket.' : 'Ticket updated.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await academyApi.adminCreateSupportTicket({
        userEmail: cEmail.trim(),
        userName: cName.trim() || 'Member',
        subject: cSubject.trim(),
        category: cCat,
        priority: cPriority,
        message: cMessage.trim(),
      });
      setShowCreate(false);
      setCEmail('');
      setCName('');
      setCSubject('');
      setCMessage('');
      setSelectedId(res.id);
      onNotify('Created support ticket.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create ticket.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await academyApi.adminDeleteSupportTicket(id);
      onNotify('Deleted ticket.');
      setSelectedId(null);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete ticket.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">Support Desk</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Triage member questions, billing requests, bug reports, and internal follow-up notes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827]"
          >
            <Plus className="h-3.5 w-3.5" /> Log Ticket
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Open', value: data.summary.open },
          { label: 'In Progress', value: data.summary.inProgress },
          { label: 'Urgent Active', value: data.summary.urgent },
          { label: 'Resolved', value: data.summary.resolved },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">{k.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">{k.value}</p>
          </div>
        ))}
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-[#E5B85C]/50 bg-white p-5 space-y-3 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Log New Support Ticket</h3>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Member name" required className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="member@email.com" required className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <select value={cCat} onChange={(e) => setCCat(e.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
              <option value="general">General</option>
              <option value="billing">Billing</option>
              <option value="bug">Bug Report</option>
              <option value="feature">Feature Request</option>
              <option value="account">Account</option>
              <option value="content">Content</option>
            </select>
            <select value={cPriority} onChange={(e) => setCPriority(e.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <input value={cSubject} onChange={(e) => setCSubject(e.target.value)} placeholder="Subject" required className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
          <textarea rows={3} value={cMessage} onChange={(e) => setCMessage(e.target.value)} placeholder="Describe the member issue (10+ characters)..." required className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
          <div className="flex justify-end">
            <button type="submit" className="rounded-lg bg-[#E5B85C] px-4 py-1.5 text-xs font-semibold text-[#101827]">Create Ticket</button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void load(); }}
            placeholder="Search tickets..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]">
          <option value="all">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]">
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="normal">Normal</option>
          <option value="low">Low</option>
        </select>
      </div>

      {/* Split Pane */}
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden dark:border-slate-700/60 dark:bg-[#182235]">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading tickets...</div>
          ) : data.tickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              <MessageSquare className="mx-auto mb-2 h-6 w-6 opacity-40" />
              No support tickets yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto dark:divide-slate-800">
              {data.tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full text-left p-3.5 transition ${
                    selectedId === t.id
                      ? 'bg-amber-50/70 dark:bg-[#E5B85C]/10'
                      : 'hover:bg-slate-50 dark:hover:bg-[#1f2c43]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">{t.subject}</span>
                    <span className="shrink-0 text-[10px] font-semibold uppercase text-amber-700 dark:text-[#E5B85C]">{t.priority}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{t.userName} · {t.status.replace('_', ' ')}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          {!selected ? (
            <div className="flex h-48 items-center justify-center text-xs text-slate-400">
              Select a ticket to view details and reply.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{selected.subject}</h3>
                  <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                    {selected.userName} ({selected.userEmail}) · {selected.category} · {new Date(selected.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={selected.status}
                    onChange={(e) => void handleUpdate({ status: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <select
                    value={selected.priority}
                    onChange={(e) => void handleUpdate({ priority: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selected.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                    title="Delete ticket"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:bg-[#101827] dark:text-slate-200 whitespace-pre-wrap">
                {selected.message}
              </div>

              {selected.replies.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Replies</p>
                  {selected.replies.map((r, i) => (
                    <div key={i} className="rounded-xl border border-slate-100 bg-white p-3 text-xs dark:border-slate-800 dark:bg-[#101827]/60">
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span className="font-semibold text-amber-700 dark:text-[#E5B85C]">{r.author}</span>
                        <span className="tabular-nums">{new Date(r.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{r.text}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Reply</label>
                <div className="flex gap-2">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a response..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  />
                  <button
                    type="button"
                    disabled={saving || !replyText.trim()}
                    onClick={() => void handleUpdate({ replyText: replyText.trim() })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-semibold text-[#101827] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" /> Send
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Internal Admin Notes</label>
                <textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Private staff notes..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleUpdate({ adminNotes: notesDraft })}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-[#F8FAFC]"
                >
                  Save Notes
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
