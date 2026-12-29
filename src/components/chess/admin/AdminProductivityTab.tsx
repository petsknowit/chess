import React, { useEffect, useState } from 'react';
import { Calendar, CheckSquare, Download, FileText, GitCompare, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { academyApi, getAcademyToken } from '../../../lib/api.ts';

interface AdminProductivityTabProps {
  onNotify: (msg: string) => void;
}

export const AdminProductivityTab: React.FC<AdminProductivityTabProps> = ({ onNotify }) => {
  const [sub, setSub] = useState<'calendar' | 'tasks' | 'revisions' | 'documents' | 'exports'>('calendar');
  const [calendar, setCalendar] = useState<Record<string, unknown>[]>([]);
  const [tasks, setTasks] = useState<Record<string, unknown>[]>([]);
  const [revisions, setRevisions] = useState<Record<string, unknown>[]>([]);
  const [documents, setDocuments] = useState<Record<string, unknown>[]>([]);
  const [selectedRev, setSelectedRev] = useState<Record<string, unknown> | null>(null);

  const [calForm, setCalForm] = useState({ title: '', kind: 'lesson', scheduledDate: '', status: 'planned', notes: '' });
  const [taskForm, setTaskForm] = useState({ title: '', assignee: 'Super Admin', priority: 'medium', dueDate: '' });
  const [docForm, setDocForm] = useState({ title: '', category: 'guide', fileType: 'pdf', url: '', tags: '' });

  const load = async () => {
    try {
      const res = await academyApi.adminProductivity();
      setCalendar(res.calendar);
      setTasks(res.tasks);
      setRevisions(res.revisions);
      setDocuments(res.documents);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load productivity workspace');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const downloadExport = async (dataset: string) => {
    try {
      const token = getAcademyToken();
      const resp = await fetch(`/api/admin/productivity/export/${encodeURIComponent(dataset)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gambit_${dataset}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Exported ${dataset}.csv`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Admin Productivity Tools</h2>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Content calendar, team task manager, before/after change diff with one-click undo/restore, document manager, and data exports.
          </p>
        </div>
        <div className="flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-[#101827]">
          {[
            { id: 'calendar' as const, label: 'Calendar', icon: Calendar },
            { id: 'tasks' as const, label: 'Tasks', icon: CheckSquare },
            { id: 'revisions' as const, label: 'Diff & Undo', icon: GitCompare },
            { id: 'documents' as const, label: 'Documents', icon: FileText },
            { id: 'exports' as const, label: 'Exports', icon: Download },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSub(id)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                sub === id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {sub === 'calendar' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await academyApi.adminCreateCalendarItem(calForm);
              setCalForm({ title: '', kind: 'lesson', scheduledDate: '', status: 'planned', notes: '' });
              onNotify('Scheduled on content calendar.');
              await load();
            }}
            className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-5 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <input required placeholder="Event or lesson title" value={calForm.title} onChange={(e) => setCalForm({ ...calForm, title: e.target.value })} className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <select value={calForm.kind} onChange={(e) => setCalForm({ ...calForm, kind: e.target.value })} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
              <option value="lesson">Lesson</option>
              <option value="article">Article</option>
              <option value="newsletter">Newsletter</option>
              <option value="tournament">Tournament</option>
              <option value="event">Event</option>
              <option value="release">Release</option>
            </select>
            <input required type="date" value={calForm.scheduledDate} onChange={(e) => setCalForm({ ...calForm, scheduledDate: e.target.value })} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#E5B85C] px-3 py-2 text-xs font-bold text-[#101827]"><Plus className="h-3.5 w-3.5" /> Add</button>
          </form>
          <div className="space-y-2">
            {calendar.map((item) => (
              <div key={String(item.id)} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
                <div>
                  <span className="font-mono font-bold text-amber-600 dark:text-[#E5B85C]">{String(item.scheduled_date)}</span>
                  <span className="ml-2 font-bold text-slate-900 dark:text-[#F8FAFC]">{String(item.title)}</span>
                  <span className="ml-2 text-slate-500 capitalize">{String(item.kind)} · {String(item.status)}</span>
                </div>
                <button type="button" onClick={() => void academyApi.adminDeleteCalendarItem(String(item.id)).then(load)} className="text-slate-400 hover:text-red-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'tasks' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await academyApi.adminCreateTask({ ...taskForm, dueDate: taskForm.dueDate || null });
              setTaskForm({ title: '', assignee: 'Super Admin', priority: 'medium', dueDate: '' });
              onNotify('Task assigned.');
              await load();
            }}
            className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-5 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <input required placeholder="Task title" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input placeholder="Assignee" value={taskForm.assignee} onChange={(e) => setTaskForm({ ...taskForm, assignee: e.target.value })} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <select value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <button type="submit" className="rounded-lg bg-[#E5B85C] px-3 py-2 text-xs font-bold text-[#101827]">Create Task</button>
          </form>
          <div className="space-y-2">
            {tasks.map((t) => (
              <div key={String(t.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
                <div>
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">{String(t.title)}</span>
                  <span className="ml-2 text-slate-500">{String(t.assignee)} · Priority: {String(t.priority)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={String(t.status)}
                    onChange={(e) => void academyApi.adminUpdateTaskStatus(String(t.id), e.target.value as 'todo' | 'in_progress' | 'done').then(load)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                  >
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                  <button type="button" onClick={() => void academyApi.adminDeleteTask(String(t.id)).then(load)} className="text-slate-400 hover:text-red-500">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'revisions' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            {revisions.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]">
                Toggle global emergency controls or edit versioned items to record before/after snapshots for diff inspection and one-click undo.
              </div>
            ) : (
              revisions.map((r) => (
                <div key={String(r.id)} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
                  <button type="button" onClick={() => setSelectedRev(r)} className="min-w-0 flex-1 text-left">
                    <p className="truncate font-bold text-slate-900 dark:text-[#F8FAFC]">{String(r.entity_title)}</p>
                    <p className="text-[11px] text-slate-500">{String(r.actor_name)} · {String(r.created_at).slice(0, 16).replace('T', ' ')}</p>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(r.restored)}
                    onClick={async () => {
                      await academyApi.adminRestoreRevision(String(r.id));
                      onNotify('Restored previous state.');
                      await load();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 disabled:opacity-40 dark:text-[#E5B85C]"
                  >
                    <RotateCcw className="h-3 w-3" /> {r.restored ? 'Restored' : 'Undo'}
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
            <h3 className="mb-2 font-bold text-slate-900 dark:text-[#F8FAFC]">Before / After Change Comparison</h3>
            {selectedRev ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-red-500">Before</p>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-slate-100 p-2 font-mono text-[10px] text-slate-800 dark:bg-[#101827] dark:text-slate-200">
                    {String(selectedRev.before_json || '—')}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase text-emerald-600 dark:text-[#22C55E]">After</p>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-slate-100 p-2 font-mono text-[10px] text-slate-800 dark:bg-[#101827] dark:text-slate-200">
                    {String(selectedRev.after_json || '—')}
                  </pre>
                </div>
              </div>
            ) : (
              <p className="text-slate-500 dark:text-[#AAB7C9]">Select a revision on the left to inspect its diff.</p>
            )}
          </div>
        </div>
      )}

      {sub === 'documents' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await academyApi.adminCreateDocument(docForm);
                setDocForm({ title: '', category: 'guide', fileType: 'pdf', url: '', tags: '' });
                onNotify('Document saved.');
                await load();
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Invalid document URL');
              }
            }}
            className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-4 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <input required placeholder="Document title" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input required placeholder="https:// or /path URL" value={docForm.url} onChange={(e) => setDocForm({ ...docForm, url: e.target.value })} className="md:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <button type="submit" className="rounded-lg bg-[#E5B85C] px-3 py-2 text-xs font-bold text-[#101827]">Add Resource</button>
          </form>
          <div className="grid gap-2 sm:grid-cols-2">
            {documents.map((d) => (
              <div key={String(d.id)} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-700/60 dark:bg-[#182235]">
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900 dark:text-[#F8FAFC]">{String(d.title)}</p>
                  <p className="truncate font-mono text-[10px] text-slate-500">{String(d.url)}</p>
                </div>
                <button type="button" onClick={() => void academyApi.adminDeleteDocument(String(d.id)).then(load)} className="text-slate-400 hover:text-red-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {sub === 'exports' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { id: 'engagement', label: 'Engagement & Tournaments CSV' },
            { id: 'campaigns', label: 'Email & Broadcast Campaigns CSV' },
            { id: 'quality', label: 'Content Quality Audit Report CSV' },
            { id: 'tasks', label: 'Admin Tasks CSV' },
            { id: 'discounts', label: 'Discount Codes CSV' },
            { id: 'refunds', label: 'Provider Refunds CSV' },
          ].map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => void downloadExport(ex.id)}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left text-xs font-bold text-slate-900 transition hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
            >
              <span>{ex.label}</span>
              <Download className="h-4 w-4 text-[#E5B85C]" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
