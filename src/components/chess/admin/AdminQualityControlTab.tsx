import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, EyeOff, RefreshCw, SearchCheck, ShieldAlert } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminQualityControlTabProps {
  onNotify: (msg: string) => void;
}

export const AdminQualityControlTab: React.FC<AdminQualityControlTabProps> = ({ onNotify }) => {
  const [issues, setIssues] = useState<Record<string, unknown>[]>([]);
  const [summary, setSummary] = useState({ open: 0, critical: 0, warning: 0, resolved: 0 });
  const [filterCat, setFilterCat] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'open' | 'resolved' | 'ignored' | 'all'>('open');
  const [scanning, setScanning] = useState(false);

  const load = async () => {
    try {
      const res = await academyApi.adminQualityIssues();
      setIssues(res.issues);
      setSummary(res.summary);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load quality issues');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const res = await academyApi.adminRunQualityScan();
      onNotify(`Scan complete: ${res.scannedOpenings} openings, ${res.scannedLessons} lessons, ${res.scannedTrainers} trainers — ${res.issuesFound} items flagged.`);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Quality scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleStatus = async (id: string, status: 'open' | 'resolved' | 'ignored') => {
    await academyApi.adminUpdateQualityIssue(id, status);
    onNotify(`Marked ${status}`);
    await load();
  };

  const categories = Array.from(new Set(issues.map((i) => String(i.category))));
  const filtered = issues.filter((i) => {
    if (filterStatus !== 'all' && String(i.status) !== filterStatus) return false;
    if (filterCat !== 'all' && String(i.category) !== filterCat) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="flex items-center gap-2.5">
          <SearchCheck className="h-5 w-5 text-[#E5B85C]" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">Content Quality Control Center</h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Automatically scans openings, visual lessons, trainers, and SEO for illegal moves, broken FENs, missing explanations, duplicates, and abandonment.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={scanning}
          onClick={() => void handleRunScan()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] hover:bg-[#d9ab4f] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning Chess Engine...' : 'Run Full Quality Scan'}
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Open Flags', value: summary.open, tone: 'text-slate-900 dark:text-[#F8FAFC]' },
          { label: 'Critical (Illegal/Broken)', value: summary.critical, tone: summary.critical > 0 ? 'text-red-500' : 'text-emerald-600 dark:text-[#22C55E]' },
          { label: 'Warnings', value: summary.warning, tone: 'text-amber-600 dark:text-[#E5B85C]' },
          { label: 'Resolved', value: summary.resolved, tone: 'text-emerald-600 dark:text-[#22C55E]' },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">{s.label}</p>
            <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${s.tone}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(['open', 'resolved', 'ignored', 'all'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize ${
              filterStatus === st
                ? 'bg-[#E5B85C] text-[#101827]'
                : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
            }`}
          >
            {st}
          </button>
        ))}
        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          className="ml-auto rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </div>

      {/* Results */}
      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]">
            No flagged items matching this filter. Click &ldquo;Run Full Quality Scan&rdquo; to inspect all content with the chess rules engine.
          </div>
        ) : (
          filtered.map((q) => {
            const sev = String(q.severity);
            return (
              <div key={String(q.id)} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#182235]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {sev === 'critical' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-red-500"><ShieldAlert className="h-3.5 w-3.5" /> Critical</span>
                    ) : sev === 'warning' ? (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-[#E5B85C]"><AlertTriangle className="h-3.5 w-3.5" /> Warning</span>
                    ) : (
                      <span className="font-semibold text-sky-600 dark:text-sky-400">Info</span>
                    )}
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500">{String(q.category).replace(/_/g, ' ')}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 capitalize">{String(q.entity_type)}</span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{String(q.entity_title)}</p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">{String(q.message)}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {String(q.status) !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(String(q.id), 'resolved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-[#22C55E]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                    </button>
                  )}
                  {String(q.status) === 'open' && (
                    <button
                      type="button"
                      onClick={() => void handleStatus(String(q.id), 'ignored')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Ignore
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
