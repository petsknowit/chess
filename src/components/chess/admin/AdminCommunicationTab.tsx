import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Mail, RefreshCw, Send, Trash2 } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminCommunicationTabProps {
  onNotify: (msg: string) => void;
  onNavigateTab?: (tab: string) => void;
}

const CAMPAIGN_KINDS = [
  { id: 'announcement', label: 'Announcement to All Users' },
  { id: 'direct_message', label: 'Message Selected Users' },
  { id: 'email_campaign', label: 'Automated Email Campaign' },
  { id: 'newsletter', label: 'Scheduled Newsletter' },
  { id: 'lesson_recommendation', label: 'Lesson Recommendation' },
  { id: 'inactivity_reminder', label: 'Inactivity Reminder' },
  { id: 'welcome_sequence', label: 'Welcome Email Sequence' },
  { id: 'emergency_notice', label: 'Emergency Website Notification' },
  { id: 'targeted_group', label: 'Targeted Group Notification' },
];

export const AdminCommunicationTab: React.FC<AdminCommunicationTabProps> = ({ onNotify, onNavigateTab }) => {
  const [sub, setSub] = useState<'campaigns' | 'inbox' | 'reports'>('campaigns');
  const [campaigns, setCampaigns] = useState<Record<string, unknown>[]>([]);
  const [inbox, setInbox] = useState<Record<string, unknown>[]>([]);
  const [reports, setReports] = useState({ sent: 0, delivered: 0, bounced: 0, opened: 0 });
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    kind: 'announcement',
    subject: '',
    body: '',
    audience: 'all',
    scheduledAt: '',
    sendNow: true,
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminCommunications();
      setCampaigns(res.campaigns);
      setInbox(res.inbox);
      setReports(res.reports);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load Communication Center');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const unreadCount = inbox.filter((m) => !m.is_read).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await academyApi.adminCreateCampaign({
        ...form,
        scheduledAt: form.sendNow ? null : form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
      });
      onNotify(res.status === 'sent' ? `Sent to ${res.delivered} recipients.` : `Campaign saved (${res.status}).`);
      setForm({ ...form, subject: '', body: '', scheduledAt: '' });
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create campaign');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="flex items-center gap-2.5">
          <Mail className="h-5 w-5 text-[#E5B85C]" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Advanced Communication Center</h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Broadcast announcements, schedule newsletters, manage automated campaigns, and check admin inbox alerts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-[#101827]">
            {[
              { id: 'campaigns' as const, label: 'Campaigns' },
              { id: 'inbox' as const, label: `Admin Inbox (${unreadCount})` },
              { id: 'reports' as const, label: 'Delivery Reports' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSub(t.id)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  sub === t.id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
            aria-label="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {sub === 'campaigns' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Send className="h-4 w-4 text-[#E5B85C]" /> Compose Message / Campaign
            </h3>
            <div className="grid gap-3 md:grid-cols-3">
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              >
                {CAMPAIGN_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>{k.label}</option>
                ))}
              </select>
              <select
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              >
                <option value="all">Audience: All Users</option>
                <option value="free">Free Users</option>
                <option value="premium">Pro Subscribers</option>
                <option value="new_users">New Registrations</option>
                <option value="inactive_7d">Inactive (7+ Days)</option>
                <option value="selected">Selected Users</option>
                <option value="admins">Admins Only</option>
              </select>
              <input
                type="datetime-local"
                disabled={form.sendNow}
                value={form.scheduledAt}
                onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 disabled:opacity-40 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
              />
            </div>
            <input
              required
              placeholder="Subject / Notification Title"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <textarea
              required
              rows={3}
              placeholder="Write your announcement, newsletter, recommendation, or emergency alert..."
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-[#AAB7C9]">
                <input
                  type="checkbox"
                  checked={form.sendNow}
                  onChange={(e) => setForm({ ...form, sendNow: e.target.checked })}
                  className="accent-[#E5B85C]"
                />
                Send immediately (also publishes live banner for Announcements &amp; Emergency Notices)
              </label>
              <button type="submit" className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] hover:bg-[#d9ab4f]">
                {form.sendNow ? 'Send Now' : 'Schedule / Save Draft'}
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {campaigns.map((c) => (
              <div key={String(c.id)} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold uppercase tracking-wide text-amber-600 dark:text-[#E5B85C]">
                      {String(c.kind).replace(/_/g, ' ')}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-[#AAB7C9]">{String(c.audience)}</span>
                    <span className="text-slate-400">·</span>
                    <span className={`font-bold capitalize ${String(c.status) === 'sent' ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-slate-500'}`}>
                      {String(c.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{String(c.subject)}</p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">{String(c.body)}</p>
                  <p className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    Recipients: {String(c.recipients_count)} · Delivered: {String(c.delivered_count)} · Bounced: {String(c.bounced_count)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void academyApi.adminDeleteCampaign(String(c.id)).then(load)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                  aria-label="Delete campaign"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'inbox' && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Bell className="h-4 w-4 text-[#E5B85C]" /> Internal Administrator Inbox
            </h3>
            <button
              type="button"
              onClick={() => void academyApi.adminMarkAllInboxRead().then(load)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
            </button>
          </div>
          <div className="space-y-2">
            {inbox.map((m) => (
              <div
                key={String(m.id)}
                className={`rounded-xl border p-3.5 text-xs ${
                  m.is_read
                    ? 'border-slate-200 bg-slate-50 opacity-75 dark:border-slate-700/40 dark:bg-[#101827]'
                    : 'border-[#E5B85C]/50 bg-[#E5B85C]/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{String(m.title)}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-500">{String(m.created_at).slice(0, 16).replace('T', ' ')}</span>
                    {!m.is_read && (
                      <button
                        type="button"
                        onClick={() => void academyApi.adminMarkInboxRead(String(m.id)).then(load)}
                        className="font-semibold text-amber-700 hover:underline dark:text-[#E5B85C]"
                      >
                        Mark read
                      </button>
                    )}
                    {Boolean(m.link_tab) && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(String(m.link_tab))}
                        className="font-semibold text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Open
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-slate-600 dark:text-[#AAB7C9]">{String(m.message)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'reports' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total Sent', value: reports.sent, color: 'text-slate-900 dark:text-[#F8FAFC]' },
            { label: 'Delivered', value: reports.delivered, color: 'text-emerald-600 dark:text-[#22C55E]' },
            { label: 'Bounced', value: reports.bounced, color: 'text-red-500' },
            { label: 'Opened', value: reports.opened, color: 'text-amber-600 dark:text-[#E5B85C]' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">{stat.label}</p>
              <p className={`mt-2 font-mono text-3xl font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
