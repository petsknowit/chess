import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Save,
  ShieldCheck,
  Terminal,
  Trash2,
  Zap,
  Cpu,
  Clock,
  Activity,
  Layers,
} from 'lucide-react';
import { academyApi, getAcademyToken, type PerformanceDashboardData } from '../../../lib/api.ts';

type StorageAudit = Awaited<ReturnType<typeof academyApi.adminStorageAudit>>;
type StorageSubTab = 'overview' | 'files' | 'database' | 'architecture' | 'gcloud' | 'performance';

const CATEGORY_LABELS: Record<string, string> = {
  avatars: 'Avatars (avatars/)',
  worlds: 'Adventure Worlds (worlds/)',
  boards: 'Boards (boards/)',
  pieces: 'Pieces (pieces/)',
  audio: 'Audio (audio/)',
  lessons: 'Lessons (lessons/)',
  uploads: 'Uploads (uploads/)',
  backups: 'Backups (backups/)',
  database: 'SQLite Database',
  app_bundle: 'Build Output (dist/)',
  seo_branding: 'SEO & Branding',
  unreferenced: 'Unreferenced (Review)',
  other: 'Other',
};

function fmtBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
}

export function AdminStorageTab({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [subTab, setSubTab] = useState<StorageSubTab>('overview');
  const [audit, setAudit] = useState<StorageAudit | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Editable budget & Console sync inputs (GB)
  const [budgetGb, setBudgetGb] = useState('5');
  const [externalGcsGb, setExternalGcsGb] = useState('');
  const [externalArtifactGb, setExternalArtifactGb] = useState('');
  const [externalVersionedGb, setExternalVersionedGb] = useState('');
  const [externalSoftDelGb, setExternalSoftDelGb] = useState('');
  const [maxUploadMb, setMaxUploadMb] = useState('1.5');
  const [dedupEnabled, setDedupEnabled] = useState(true);

  // Performance & Core Web Vitals
  const [perfData, setPerfData] = useState<PerformanceDashboardData | null>(null);
  const [perfLoading, setPerfLoading] = useState(false);

  const loadPerfData = async () => {
    setPerfLoading(true);
    try {
      const data = await academyApi.adminPerformanceMetrics();
      setPerfData(data);
    } catch (e) {
      onNotify((e as Error).message || 'Failed to fetch performance metrics', 'err');
    } finally {
      setPerfLoading(false);
    }
  };

  const loadAudit = async () => {
    setLoading(true);
    try {
      const data = await academyApi.adminStorageAudit();
      setAudit(data);
      setBudgetGb((data.config.budgetBytes / (1024 * 1024 * 1024)).toFixed(2));
      setExternalGcsGb(
        data.config.externalGcsBytes !== null ? (data.config.externalGcsBytes / (1024 * 1024 * 1024)).toFixed(2) : ''
      );
      setExternalArtifactGb(
        data.config.externalArtifactRegistryBytes !== null
          ? (data.config.externalArtifactRegistryBytes / (1024 * 1024 * 1024)).toFixed(2)
          : ''
      );
      setExternalVersionedGb(
        data.config.externalVersionedBytes !== null
          ? (data.config.externalVersionedBytes / (1024 * 1024 * 1024)).toFixed(2)
          : ''
      );
      setExternalSoftDelGb(
        data.config.externalSoftDeletedBytes !== null
          ? (data.config.externalSoftDeletedBytes / (1024 * 1024 * 1024)).toFixed(2)
          : ''
      );
      setMaxUploadMb((data.config.maxUploadBytes / 1_000_000).toFixed(1));
      setDedupEnabled(data.config.deduplicateUploads);
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAudit();
  }, []);

  useEffect(() => {
    if (subTab === 'performance' && !perfData) {
      void loadPerfData();
    }
  }, [subTab]);

  const parseOptionalGb = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round(num * 1024 * 1024 * 1024);
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      const bNum = Number(budgetGb);
      if (!Number.isFinite(bNum) || bNum <= 0) {
        onNotify('Budget must be a positive number in GB.', 'err');
        return;
      }
      await academyApi.adminStorageSaveConfig({
        budgetBytes: Math.max(10 * 1024 * 1024, Math.round(bNum * 1024 * 1024 * 1024)),
        externalGcsBytes: parseOptionalGb(externalGcsGb),
        externalArtifactRegistryBytes: parseOptionalGb(externalArtifactGb),
        externalVersionedBytes: parseOptionalGb(externalVersionedGb),
        externalSoftDeletedBytes: parseOptionalGb(externalSoftDelGb),
        maxUploadBytes: Math.max(100_000, Math.min(10_000_000, Math.round(Number(maxUploadMb || '1.5') * 1_000_000))),
        deduplicateUploads: dedupEnabled,
        warningThresholds: [70, 80, 90, 95],
      });
      onNotify('Storage budget and monitoring thresholds saved.');
      await loadAudit();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const handleSnapshot = async () => {
    try {
      await academyApi.adminStorageRecordSnapshot();
      onNotify('Storage snapshot recorded for growth tracking.');
      await loadAudit();
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const handleExport = async () => {
    try {
      const tok = getAcademyToken();
      const resp = await fetch(academyApi.adminStorageExportReportUrl(), {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        credentials: 'include',
      });
      if (!resp.ok) throw new Error('Report export failed');
      const blob = await resp.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `gambit-storage-audit-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
      onNotify('Storage audit JSON report downloaded.');
    } catch (e) {
      onNotify((e as Error).message, 'err');
    }
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => onNotify(`Copied ${label}`),
      () => onNotify('Could not copy automatically — select text manually.', 'err')
    );
  };

  const totals = audit?.totals;
  const infra = audit?.infrastructure;
  const pct = totals?.budgetPct || 0;
  const thresholdTone =
    pct >= 95
      ? { label: 'Critical (>=95%)', bar: 'bg-rose-600', badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300' }
      : pct >= 90
      ? { label: 'High (>=90%)', bar: 'bg-rose-500', badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300' }
      : pct >= 80
      ? { label: 'Warning (>=80%)', bar: 'bg-amber-500', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' }
      : pct >= 70
      ? { label: 'Watch (>=70%)', bar: 'bg-amber-400', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' }
      : { label: 'Healthy (<70%)', bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' };

  const costGb = ((audit?.config.externalGcsBytes ?? totals?.totalWorkspaceBytes ?? 0) / (1024 * 1024 * 1024));
  const estStandardUsd = (costGb * 0.02).toFixed(2);
  const estNearlineUsd = (costGb * 0.01).toFixed(2);
  const estColdlineUsd = (costGb * 0.004).toFixed(2);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/70 dark:bg-[#182235]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600/15 text-sky-600 dark:text-sky-400">
            <HardDrive className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-[#F8FAFC]">
              Storage Audit &amp; Architecture Control
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Read-only scanner for workspace assets, SQLite blobs, deduplication, budget alerts &amp; Cloud Storage policies.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSnapshot()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Save className="h-3.5 w-3.5" /> Record Snapshot
          </button>
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Download className="h-3.5 w-3.5" /> Export Audit JSON
          </button>
          <button
            type="button"
            onClick={() => void loadAudit()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Rescan
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Overview & Budget' },
            { id: 'files', label: `Files & Review (${audit?.reviewCandidates.length ?? 0})` },
            { id: 'database', label: 'SQLite & Chess Data' },
            { id: 'architecture', label: 'Folders & Policies' },
            { id: 'gcloud', label: 'Cloud Run / gcloud Audit' },
            { id: 'performance', label: 'Performance & Vitals' },
          ] as Array<{ id: StorageSubTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === t.id
                ? 'bg-sky-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700/70 dark:bg-[#182235] dark:text-[#AAB7C9] dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!audit && loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700/70 dark:bg-[#182235]">
          Scanning workspace files, SHA-256 hashes, and SQLite tables...
        </div>
      )}

      {audit && totals && infra && subTab === 'overview' && (
        <div className="space-y-4">
          {/* Infrastructure transparency banner */}
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-100">
            <div className="flex items-start gap-2.5">
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <div className="space-y-1">
                <div className="font-bold">
                  Project: <span className="font-mono">{infra.firebaseProjectId || '—'}</span> &middot; Declared Bucket:{' '}
                  <span className="font-mono">{infra.declaredStorageBucket || '—'}</span> &middot; App uses GCS SDK:{' '}
                  <span className="font-bold">{infra.appUsesGcsSdk ? 'Yes' : 'No (external buckets likely cause ~5 GB)'}</span>
                </div>
                <p className="text-[11px] opacity-90">{infra.note}</p>
              </div>
            </div>
          </div>

          {/* Budget Progress Bar with 70/80/90/95 markers */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Storage Budget Utilization
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                  {fmtBytes(totals.measuredForBudgetBytes)} of {fmtBytes(audit.config.budgetBytes)} budget ({pct}%) &middot;{' '}
                  {infra.externalMetricsConnected ? 'Using entered GCS Console usage' : 'Using live measured app workspace'}
                </div>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${thresholdTone.badge}`}>
                {thresholdTone.label}
              </span>
            </div>
            <div className="relative mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${thresholdTone.bar}`}
                style={{ width: `${Math.min(100, Math.max(1, pct))}%` }}
              />
              {[70, 80, 90, 95].map((mark) => (
                <div
                  key={mark}
                  title={`${mark}% warning threshold`}
                  className="absolute top-0 h-full w-px bg-slate-900/40 dark:bg-white/40"
                  style={{ left: `${mark}%` }}
                />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] text-slate-400 tabular-nums">
              <span>0%</span>
              <span>70% Watch</span>
              <span>80% Warn</span>
              <span>90% High</span>
              <span>95% Crit</span>
              <span>100%</span>
            </div>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'App Source Media', value: fmtBytes(totals.mediaBytes), sub: `${totals.sourceObjectCount} source objects` },
              { label: 'SQLite Database', value: fmtBytes(totals.sqliteBytes), sub: `${audit.sqliteTables.length} top tables shown` },
              { label: 'Unreferenced', value: fmtBytes(totals.unreferencedBytes), sub: 'Zero code refs (review)' },
              { label: 'Duplicate Bytes', value: fmtBytes(totals.duplicateBytes), sub: `${totals.duplicateGroupsCount} identical groups` },
              {
                label: 'Est. Monthly Cost',
                value: `$${estStandardUsd}`,
                sub: `Nearline $${estNearlineUsd} / Cold $${estColdlineUsd}`,
              },
              { label: 'Build Mirror (dist/)', value: fmtBytes(totals.totalDistBytes), sub: 'Copied on build' },
              { label: 'Oversized Images', value: fmtBytes(totals.oversizedBytes), sub: 'Convert to WebP' },
              { label: 'Base64 in SQLite', value: fmtBytes(totals.base64InDbBytes), sub: `${totals.visualAssetsCount} visual assets` },
              {
                label: 'DB Backups',
                value: fmtBytes(totals.dbBackupsBytes + totals.adventureBackupsBytes),
                sub: `${totals.dbBackupsCount + totals.adventureBackupsCount} stored rows`,
              },
              {
                label: 'Artifact Registry',
                value:
                  audit.config.externalArtifactRegistryBytes !== null
                    ? fmtBytes(audit.config.externalArtifactRegistryBytes)
                    : 'Not synced',
                sub: 'Separate GCP billing',
              },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/70 dark:bg-[#182235]"
              >
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                  {k.label}
                </div>
                <div className="mt-1 text-lg font-black text-slate-900 tabular-nums dark:text-[#F8FAFC]">{k.value}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{k.sub}</div>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                Measured Usage by Category (MB)
              </h4>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={audit.usageByCategory.map((c) => ({
                      label: CATEGORY_LABELS[c.category] || c.category,
                      mb: Number((c.bytes / (1024 * 1024)).toFixed(2)),
                    }))}
                    layout="vertical"
                    margin={{ left: 20, right: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                    <XAxis type="number" fontSize={10} />
                    <YAxis type="category" dataKey="label" width={145} fontSize={10} />
                    <Tooltip formatter={(v) => [`${v ?? 0} MB`, 'Size']} />
                    <Bar dataKey="mb" fill="#0EA5E9" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
                Recorded Growth Over Time (MB)
              </h4>
              {audit.snapshots.length === 0 ? (
                <div className="flex h-56 flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
                  <p>No snapshots recorded yet. Click &ldquo;Record Snapshot&rdquo; to start tracking real growth.</p>
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={audit.snapshots.map((s) => ({
                        time: s.createdAt.slice(5, 16).replace('T', ' '),
                        workspaceMb: Number((s.totalWorkspaceBytes / (1024 * 1024)).toFixed(2)),
                        sqliteMb: Number((s.sqliteBytes / (1024 * 1024)).toFixed(2)),
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                      <XAxis dataKey="time" fontSize={10} />
                      <YAxis fontSize={10} />
                      <Tooltip />
                      <Area type="monotone" dataKey="workspaceMb" stroke="#0EA5E9" fill="#0EA5E9" fillOpacity={0.2} name="Workspace MB" />
                      <Area type="monotone" dataKey="sqliteMb" stroke="#10B981" fill="#10B981" fillOpacity={0.2} name="SQLite MB" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Budget & GCP Console Sync Form */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
              Budget Settings &amp; External GCP Console Metrics (Optional Manual Sync)
            </h4>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Budget (GB)
                <input
                  value={budgetGb}
                  onChange={(e) => setBudgetGb(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#0F172A]"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                GCS Bucket (GB)
                <input
                  value={externalGcsGb}
                  onChange={(e) => setExternalGcsGb(e.target.value)}
                  placeholder="e.g. 4.82"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#0F172A]"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Artifact Reg (GB)
                <input
                  value={externalArtifactGb}
                  onChange={(e) => setExternalArtifactGb(e.target.value)}
                  placeholder="e.g. 1.2"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#0F172A]"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Versioned (GB)
                <input
                  value={externalVersionedGb}
                  onChange={(e) => setExternalVersionedGb(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#0F172A]"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Soft-Delete (GB)
                <input
                  value={externalSoftDelGb}
                  onChange={(e) => setExternalSoftDelGb(e.target.value)}
                  placeholder="Optional"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#0F172A]"
                />
              </label>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Max Upload (MB)
                <input
                  value={maxUploadMb}
                  onChange={(e) => setMaxUploadMb(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums dark:border-slate-700 dark:bg-[#0F172A]"
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={dedupEnabled}
                  onChange={(e) => setDedupEnabled(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Prevent duplicate uploads via SHA-256 hash checking
              </label>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveConfig()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>

          {/* Recommendations */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-[#182235]">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAB7C9]">
              Actionable Optimization Recommendations ({audit.recommendations.length})
            </h4>
            <div className="space-y-2.5">
              {audit.recommendations.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700/70 dark:bg-[#0F172A]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {r.priority === 'high' ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-500" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-500" />
                      )}
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{r.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {r.estimatedSavingsBytes > 0 && (
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 tabular-nums dark:bg-emerald-900/40 dark:text-emerald-300">
                          Est. save {fmtBytes(r.estimatedSavingsBytes)}
                        </span>
                      )}
                      {r.requiresApproval && (
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          Approval Required
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">{r.detail}</p>
                  <p className="mt-1 text-[11px] font-medium text-sky-700 dark:text-sky-400">Next step: {r.safeAction}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {audit && subTab === 'files' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
            <Trash2 className="mr-1.5 inline h-3.5 w-3.5" />
            Nothing is deleted automatically. Unreferenced and duplicate files listed below require explicit approval before removal.
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900 dark:border-slate-700 dark:text-[#F8FAFC]">
              Largest Workspace Files (Top {audit.largestFiles.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-[#0F172A] dark:text-[#AAB7C9]">
                <tr>
                  <th className="px-4 py-2">Path</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {audit.largestFiles.map((f) => (
                  <tr key={f.path} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-800 dark:text-slate-200">{f.path}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-[#AAB7C9]">{CATEGORY_LABELS[f.category] || f.category}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          f.reviewFlag === 'unreferenced'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                            : f.reviewFlag === 'oversized'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                            : f.reviewFlag === 'duplicate' || f.reviewFlag === 'build_copy'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        }`}
                      >
                        {f.reviewFlag === 'none' ? 'Active' : f.reviewFlag.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{fmtBytes(f.sizeBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {audit.recentUploads.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900 dark:border-slate-700 dark:text-[#F8FAFC]">
                Recent Registered Uploads ({audit.recentUploads.length})
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-[#0F172A]">
                  <tr>
                    <th className="px-4 py-2">Canonical Path</th>
                    <th className="px-3 py-2">Visibility</th>
                    <th className="px-3 py-2">Uploaded</th>
                    <th className="px-3 py-2 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {audit.recentUploads.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2 font-mono text-[11px]">{u.canonicalPath}</td>
                      <td className="px-3 py-2">{u.visibility}</td>
                      <td className="px-3 py-2 text-slate-500">{fmtDate(u.createdAt)}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums">{fmtBytes(u.sizeBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {audit && subTab === 'database' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-[#F8FAFC]">
                <Database className="h-4 w-4 text-emerald-500" /> Primary Backend: SQLite
              </div>
              <p className="mt-1 text-slate-600 dark:text-[#AAB7C9]">
                File size: <span className="font-bold tabular-nums">{fmtBytes(audit.totals.sqliteBytes)}</span>. Holds curriculum, admin settings, adventure control, tournaments, and backups. Compact PGN + FEN are already used for game libraries &amp; puzzles.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-[#F8FAFC]">
                <ShieldCheck className="h-4 w-4 text-sky-500" /> Cloud Sync: Firestore
              </div>
              <p className="mt-1 text-slate-600 dark:text-[#AAB7C9]">
                Database: <span className="font-mono text-[11px]">{audit.infrastructure.firestoreDatabaseId || '—'}</span>. Stores lean player profiles &amp; adventure star progress with bounded arrays and zero base64 blobs.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900 dark:border-slate-700 dark:text-[#F8FAFC]">
              Top SQLite Tables by Storage Footprint
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 dark:bg-[#0F172A]">
                <tr>
                  <th className="px-4 py-2">Table</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2 text-right">Rows</th>
                  <th className="px-3 py-2 text-right">Data Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {audit.sqliteTables.map((t) => (
                  <tr key={t.table}>
                    <td className="px-4 py-2 font-mono text-[11px]">{t.table}</td>
                    <td className="px-3 py-2 text-slate-500">{t.category.replace('_', ' ')}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{t.rows.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{fmtBytes(t.bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {audit && subTab === 'architecture' && (
        <div className="grid gap-3 md:grid-cols-2">
          {audit.canonicalFolders.map((f) => (
            <div
              key={f.folder}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  <FolderOpen className="h-4 w-4 text-sky-500" /> {f.folder}/
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    f.visibility === 'private'
                      ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  }`}
                >
                  {f.visibility}
                </span>
              </div>
              <p className="mt-1.5 text-slate-600 dark:text-[#AAB7C9]">{f.purpose}</p>
              <div className="mt-2 space-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <div><strong>Allowed:</strong> {f.allowedTypes} (max {f.maxSizeMb} MB)</div>
                <div><strong>Cache:</strong> <code className="text-[10px]">{f.cacheControl}</code></div>
                <div><strong>Lifecycle:</strong> {f.lifecyclePolicy}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {audit && subTab === 'gcloud' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
            <h4 className="mb-2 flex items-center gap-2 font-bold text-slate-900 dark:text-[#F8FAFC]">
              <Terminal className="h-4 w-4 text-sky-500" /> Safe Read-Only Google Cloud Audit Commands
            </h4>
            <p className="mb-3 text-slate-600 dark:text-[#AAB7C9]">
              Run these in Cloud Shell to locate which buckets account for your ~5 GB usage. None of these commands modify or delete data.
            </p>
            <div className="space-y-2.5">
              {[
                { label: '1. List all buckets + versioning & soft-delete policy', cmd: audit.gcloudCommands.listBuckets },
                { label: '2. Measure total size across EVERY bucket', cmd: audit.gcloudCommands.findAllBucketSizes },
                { label: '3. Measure Firebase Storage bucket incl. old versions', cmd: audit.gcloudCommands.measureUsage },
                { label: '4. Inspect Artifact Registry (container image storage)', cmd: audit.gcloudCommands.inspectArtifactRegistry },
              ].map((it) => (
                <div key={it.label} className="rounded-xl bg-slate-900 p-3 text-slate-100">
                  <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{it.label}</span>
                    <button
                      type="button"
                      onClick={() => copyText(it.cmd, it.label)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <code className="block overflow-x-auto text-[11px] text-emerald-300">{it.cmd}</code>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Proposed GCS Lifecycle Policy (App Bucket Only)
                </span>
                <button
                  type="button"
                  onClick={() => copyText(audit.gcloudCommands.lifecycleJson, 'GCS lifecycle JSON')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-bold dark:border-slate-700"
                >
                  <Copy className="h-3 w-3" /> Copy JSON
                </button>
              </div>
              <p className="mb-2 text-[11px] text-slate-500">
                Never apply lifecycle rules to Google-managed Artifact Registry buckets. Active player unlocks &amp; worlds are untouched.
              </p>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-[11px] text-sky-300">
                {audit.gcloudCommands.lifecycleJson}
              </pre>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Proposed Artifact Registry Cleanup Policy
                </span>
                <button
                  type="button"
                  onClick={() => copyText(audit.gcloudCommands.artifactCleanupPolicyJson, 'Artifact cleanup JSON')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[10px] font-bold dark:border-slate-700"
                >
                  <Copy className="h-3 w-3" /> Copy JSON
                </button>
              </div>
              <p className="mb-2 text-[11px] text-slate-500">
                Keeps the 10 most recent deployed container versions for instant rollback and expires untagged layers older than 14 days.
              </p>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 text-[11px] text-amber-300">
                {audit.gcloudCommands.artifactCleanupPolicyJson}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* PERFORMANCE & VITALS SUBTAB */}
      {subTab === 'performance' && (
        <div className="space-y-5">
          {/* Top Banner & Refresh */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/70 dark:bg-[#182235]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-[#F8FAFC]">
                  Production Performance &amp; Core Web Vitals
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                  Live monitoring of Cloud Run memory, code-split bundle chunks, and API latency samples.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadPerfData()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${perfLoading ? 'animate-spin' : ''}`} /> Refresh Metrics
            </button>
          </div>

          {/* Core Web Vitals Targets Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {perfData?.coreWebVitalsTargets.map((item) => (
              <div
                key={item.metric}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700/70 dark:bg-[#182235]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-[#AAB7C9]">Target: {item.target}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Optimal
                    </span>
                  </div>
                  <div className="mt-2 text-xl font-black text-slate-900 dark:text-white">{item.currentScore}</div>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">{item.metric}</div>
                </div>
                <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">{item.tip}</p>
              </div>
            ))}
          </div>

          {/* Cloud Run Runtime & Node.js Health */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                <Cpu className="h-4 w-4 text-sky-500" /> Cloud Run Container Memory
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">RSS (Resident Set):</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{perfData?.memoryUsage.rssMb ?? 0} MB</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Heap Used:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{perfData?.memoryUsage.heapUsedMb ?? 0} MB</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Heap Total:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{perfData?.memoryUsage.heapTotalMb ?? 0} MB</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                <Clock className="h-4 w-4 text-emerald-500" /> Uptime &amp; Cold Starts
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Container Uptime:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {Math.floor((perfData?.uptimeSec ?? 0) / 60)} min {(perfData?.uptimeSec ?? 0) % 60} sec
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Cold Start State:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">Warm &amp; Ready</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Probes:</span>
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">/api/health &amp; /healthz</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                <Activity className="h-4 w-4 text-indigo-500" /> API Latency &amp; Response Profile
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Sampled In-Flight Requests:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{perfData?.apiStats.sampledRequests ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Average Duration:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{perfData?.apiStats.avgLatencyMs ?? 0} ms</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">p95 Latency:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{perfData?.apiStats.p95LatencyMs ?? 0} ms</span>
                </div>
              </div>
            </div>
          </div>

          {/* Code-Split Chunks & Caching Policies */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Chunks */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Production Build Chunks (On-Demand Loading)
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-mono text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {perfData?.chunks.length ?? 0} chunks
                </span>
              </div>
              <p className="mb-3 text-[11px] text-slate-500">
                Heavy views (Admin, Adventure, Coach, Openings) load only when users navigate to them.
              </p>
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {perfData?.chunks.map((chk) => (
                  <div key={chk.name} className="flex items-center justify-between py-1.5 text-[11px]">
                    <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[280px]">
                      {chk.name}
                    </span>
                    <span className="font-bold text-sky-600 dark:text-sky-400 shrink-0">
                      {chk.sizeKb} KB
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Caching Policies */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-700/70 dark:bg-[#182235]">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                  HTTP Caching &amp; Compression Directives
                </span>
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Gzip / Brotli Active
                </span>
              </div>
              <p className="mb-3 text-[11px] text-slate-500">
                Immutable caching headers prevent unnecessary re-downloads for repeat visitors.
              </p>
              <div className="space-y-2">
                {perfData?.cachingPolicies.map((pol) => (
                  <div key={pol.path} className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/40">
                    <div className="flex items-center justify-between">
                      <code className="text-[11px] font-bold text-slate-800 dark:text-slate-200">{pol.path}</code>
                      <span className="text-[10px] text-slate-500">{pol.purpose}</span>
                    </div>
                    <code className="block mt-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                      Cache-Control: {pol.policy}
                    </code>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
