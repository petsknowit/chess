import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Bot, CheckCircle2, RefreshCw, Save } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

type Phase2Overview = Awaited<ReturnType<typeof academyApi.adminGetPhase2Overview>>;

export const AdminPhase2Tab: React.FC = () => {
  const [data, setData] = useState<Phase2Overview | null>(null);
  const [config, setConfig] = useState<Phase2Overview['config'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await academyApi.adminGetPhase2Overview();
      setData(res);
      setConfig(res.config);
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : 'Unable to load Coach & Analyzer overview.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setNotice(null);
    try {
      await academyApi.adminUpdatePhase2Config(config);
      setNotice({ ok: true, text: 'Coach, Game Analyzer, and Weekly Report settings saved.' });
      await loadOverview();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : 'Failed to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-xs text-slate-500 dark:text-[#AAB7C9]">Loading Coach &amp; Analyzer metrics...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            AI Coach, Game Analyzer &amp; Reports Control
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            Manage daily allowances, Gemini coach model, anti-farm analysis rewards, and weekly report bonuses.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:text-[#AAB7C9]"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            notice.ok
              ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-400/50 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Telemetry KPIs */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            { label: 'Coach Threads', val: data.stats.coachConversations },
            { label: 'Coach Questions', val: data.stats.coachQuestionsTotal },
            { label: 'Games Analyzed', val: data.stats.analyzedGamesTotal },
            { label: 'Avg Player Accuracy', val: `${data.stats.avgAnalyzedAccuracy}%` },
            { label: 'Weekly Reports Saved', val: data.stats.weeklyReportsSaved },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700/60 dark:bg-[#182235]"
            >
              <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">{k.label}</p>
              <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {k.val}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Configuration Form */}
      {config && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-amber-500" />
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Quotas, Model &amp; Rewards</h3>
            </div>
            <span
              className={`text-xs font-semibold ${
                data?.geminiConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              Gemini Server Key: {data?.geminiConfigured ? 'Active in Secrets' : 'Not configured in Secrets'}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">AI Coach Model</span>
              <select
                value={config.aiCoachModel}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    aiCoachModel: e.target.value === 'gemini-4-hydrogen' ? 'gemini-4-hydrogen' : 'gemini-helium',
                  })
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
              >
                <option value="gemini-helium">Gemini Helium (Fast)</option>
                <option value="gemini-4-hydrogen">Gemini Hydrogen</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Free Coach Questions / Day</span>
              <input
                type="number"
                min={0}
                max={100}
                value={config.freeDailyCoachQuestions}
                onChange={(e) => setConfig({ ...config, freeDailyCoachQuestions: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Free Game Analyses / Day</span>
              <input
                type="number"
                min={0}
                max={50}
                value={config.freeDailyGameAnalyses}
                onChange={(e) => setConfig({ ...config, freeDailyGameAnalyses: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Analysis Reward XP / Pts</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={config.gameAnalysisRewardXp}
                  onChange={(e) => setConfig({ ...config, gameAnalysisRewardXp: Number(e.target.value) || 0 })}
                  aria-label="Analysis Reward XP"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={config.gameAnalysisRewardPoints}
                  onChange={(e) => setConfig({ ...config, gameAnalysisRewardPoints: Number(e.target.value) || 0 })}
                  aria-label="Analysis Reward Points"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
              </div>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-[#AAB7C9]">Weekly Report Bonus XP / Pts</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={config.weeklyReportBonusXp}
                  onChange={(e) => setConfig({ ...config, weeklyReportBonusXp: Number(e.target.value) || 0 })}
                  aria-label="Weekly Report Bonus XP"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={config.weeklyReportBonusPoints}
                  onChange={(e) => setConfig({ ...config, weeklyReportBonusPoints: Number(e.target.value) || 0 })}
                  aria-label="Weekly Report Bonus Points"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-white"
                />
              </div>
            </label>

            <label className="flex items-center gap-2 pt-4 text-xs font-semibold text-slate-800 dark:text-white">
              <input
                type="checkbox"
                checked={config.aiCoachEnabled}
                onChange={(e) => setConfig({ ...config, aiCoachEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#E5B85C]"
              />
              Enable AI Chess Coach
            </label>

            <label className="flex items-center gap-2 pt-4 text-xs font-semibold text-slate-800 dark:text-white">
              <input
                type="checkbox"
                checked={config.recommendationsEnabled}
                onChange={(e) => setConfig({ ...config, recommendationsEnabled: e.target.checked })}
                className="h-4 w-4 accent-[#E5B85C]"
              />
              Enable Personalized Recommendations
            </label>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Phase 2 Configuration'}
          </button>
        </section>
      )}

      {/* Recent Analyzed Games Audit */}
      {data && data.recentGames.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Recent Analyzed Games</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-700 dark:text-[#AAB7C9]">
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Opening</th>
                  <th className="py-2 pr-3">Player Accuracy</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody>
                {data.recentGames.map((g) => (
                  <tr key={g.id} className="border-b border-slate-100 dark:border-slate-800/70">
                    <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">{g.title}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-[#AAB7C9]">{g.opening_name}</td>
                    <td className="py-2 pr-3 font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {g.player_accuracy}%
                    </td>
                    <td className="py-2 font-mono text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                      {g.created_at.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
