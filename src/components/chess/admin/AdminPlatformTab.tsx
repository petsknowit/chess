import React, { useEffect, useState } from 'react';
import { Bot, Cpu, CreditCard, Sparkles, Tag } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';
import type {
  AiCoachSettings,
  CouponDef,
  EngineSettings,
  OnboardingSettings,
  SubscriptionPlanDef,
  TrainingPlatformConfig,
} from '../../../chess/types.ts';

interface AdminPlatformTabProps {
  onNotify: (msg: string) => void;
  onOpenPricing?: () => void;
}

export const AdminPlatformTab: React.FC<AdminPlatformTabProps> = ({ onNotify, onOpenPricing }) => {
  const [section, setSection] = useState<'ai' | 'engine' | 'billing'>('ai');
  const [ai, setAi] = useState<AiCoachSettings | null>(null);
  const [aiKeyReady, setAiKeyReady] = useState(false);
  const [aiTestOut, setAiTestOut] = useState<string | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [engine, setEngine] = useState<EngineSettings | null>(null);
  const [trainingCfg, setTrainingCfg] = useState<TrainingPlatformConfig | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingSettings | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanDef[]>([]);
  const [coupons, setCoupons] = useState<CouponDef[]>([]);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponPct, setNewCouponPct] = useState('15');
  const [newCouponMax, setNewCouponMax] = useState('100');

  const load = async () => {
    try {
      const [s, b, tc] = await Promise.all([
        academyApi.adminSettings(),
        academyApi.adminBilling(),
        academyApi.adminGetTrainingConfig(),
      ]);
      setAi(s.aiCoach);
      setAiKeyReady(s.aiCoachKeyConfigured);
      setEngine(s.engine);
      setOnboarding(s.onboarding);
      setTrainingCfg(tc.config as TrainingPlatformConfig);
      setPlans(b.plans);
      setCoupons(b.coupons);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load platform settings.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestOut(null);
    try {
      const res = await academyApi.adminTestAiCoach();
      setAiTestOut(res.ok ? `Live response: "${res.sample}"` : res.error || 'Test failed');
    } catch (err) {
      setAiTestOut(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTestingAi(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await academyApi.adminCreateCoupon({
        code: newCouponCode,
        discountPct: Number(newCouponPct),
        maxUses: Number(newCouponMax),
      });
      setNewCouponCode('');
      onNotify('Created coupon code.');
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create coupon.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {(
          [
            { id: 'ai', label: 'AI Chess Coach', icon: Bot },
            { id: 'engine', label: 'Engine & Onboarding', icon: Cpu },
            { id: 'billing', label: 'Plans & Coupons', icon: CreditCard },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              section === id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* AI Chess Coach Management */}
      {section === 'ai' && ai && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
                <Bot className="h-4 w-4 text-[#E5B85C]" /> AI Chess Coach Configuration
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                Server key status: {aiKeyReady ? 'Configured (server-side)' : 'Not set on server'}
              </p>
            </div>
            <button
              type="button"
              disabled={testingAi}
              onClick={() => void handleTestAi()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5B85C]/60 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-[#E5B85C]/10 dark:text-[#E5B85C]"
            >
              <Sparkles className="h-3.5 w-3.5" /> {testingAi ? 'Testing...' : 'Test Live Coach'}
            </button>
          </div>
          {aiTestOut && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-[#101827] dark:text-slate-200">
              {aiTestOut}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500">Personality</span>
              <select value={ai.personality} onChange={(e) => setAi({ ...ai, personality: e.target.value as AiCoachSettings['personality'] })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                <option value="encouraging">Encouraging</option>
                <option value="concise_gm">Concise Grandmaster</option>
                <option value="socratic">Socratic Guide</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Explanation Style</span>
              <select value={ai.explanationStyle} onChange={(e) => setAi({ ...ai, explanationStyle: e.target.value as AiCoachSettings['explanationStyle'] })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                <option value="beginner">Beginner</option>
                <option value="balanced">Balanced</option>
                <option value="advanced">Advanced</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Free Daily Limit</span>
              <input type="number" value={ai.freeDailyLimit} onChange={(e) => setAi({ ...ai, freeDailyLimit: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500">Premium Daily Limit</span>
              <input type="number" value={ai.premiumDailyLimit} onChange={(e) => setAi({ ...ai, premiumDailyLimit: Number(e.target.value) })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            </label>
          </div>
          <input
            value={ai.fallbackMessage}
            onChange={(e) => setAi({ ...ai, fallbackMessage: e.target.value })}
            placeholder="Fallback message when AI Coach is unavailable"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex gap-4">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={ai.enabled} onChange={(e) => setAi({ ...ai, enabled: e.target.checked })} /> Enabled</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={ai.hintsEnabled} onChange={(e) => setAi({ ...ai, hintsEnabled: e.target.checked })} /> Hints Enabled</label>
            </div>
            <button
              type="button"
              onClick={async () => {
                await academyApi.adminSaveSettings('ai_coach', ai as unknown as Record<string, unknown>);
                onNotify('Saved AI Coach settings.');
              }}
              className="rounded-lg bg-[#E5B85C] px-4 py-1.5 font-semibold text-[#101827]"
            >
              Save AI Settings
            </button>
          </div>
        </div>
      )}

      {/* Engine & Onboarding */}
      {section === 'engine' && (
      <div className="grid gap-4 lg:grid-cols-2">
        {engine && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#202D42]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#E5B85C]" /> AI Opponent &amp; Engine
            </h3>
            <label className="block space-y-1">
              <span className="text-slate-500">Max Allowed Difficulty</span>
              <select value={engine.maxDifficulty} onChange={(e) => setEngine({ ...engine, maxDifficulty: e.target.value as EngineSettings['maxDifficulty'] })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]">
                <option value="beginner">Beginner</option>
                <option value="easy">Easy</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
                <option value="expert">Expert</option>
              </select>
            </label>
            <div className="flex gap-4">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={engine.enabled} onChange={(e) => setEngine({ ...engine, enabled: e.target.checked })} /> Engine Enabled</label>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={engine.beginnerAssist} onChange={(e) => setEngine({ ...engine, beginnerAssist: e.target.checked })} /> Beginner Assist</label>
            </div>
            <button
              type="button"
              onClick={async () => {
                await academyApi.adminSaveSettings('engine', engine as unknown as Record<string, unknown>);
                onNotify('Saved Engine settings.');
              }}
              className="rounded-lg bg-[#E5B85C] px-4 py-1.5 font-semibold text-[#101827]"
            >
              Save Engine
            </button>
          </div>
        )}

        {onboarding && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs dark:border-slate-700/60 dark:bg-[#202D42]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Beginner Onboarding</h3>
            <input value={onboarding.welcomeTitle} onChange={(e) => setOnboarding({ ...onboarding, welcomeTitle: e.target.value })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input value={onboarding.welcomeSubtitle} onChange={(e) => setOnboarding({ ...onboarding, welcomeSubtitle: e.target.value })} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={onboarding.allowSkip} onChange={(e) => setOnboarding({ ...onboarding, allowSkip: e.target.checked })} /> Allow Skip</label>
              <button
                type="button"
                onClick={async () => {
                  await academyApi.adminSaveSettings('onboarding', onboarding as unknown as Record<string, unknown>);
                  onNotify('Saved Onboarding settings.');
                }}
                className="rounded-lg bg-[#E5B85C] px-4 py-1.5 font-semibold text-[#101827]"
              >
                Save Onboarding
              </button>
            </div>
          </div>
        )}

        {trainingCfg && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs lg:col-span-2 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Opening-to-Endgame Game Modes &amp; Analysis Controls
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  Enable or disable practice modes, cap engine strength/depth, and gate post-game analysis.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await academyApi.adminSaveTrainingConfig(trainingCfg as unknown as Record<string, unknown>);
                  onNotify('Saved game mode & engine training settings.');
                }}
                className="rounded-lg bg-[#E5B85C] px-4 py-1.5 font-semibold text-[#101827]"
              >
                Save Training Controls
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-slate-500">Max Engine Difficulty</span>
                <select
                  value={trainingCfg.engineMaxDifficulty}
                  onChange={(e) =>
                    setTrainingCfg({
                      ...trainingCfg,
                      engineMaxDifficulty: e.target.value as TrainingPlatformConfig['engineMaxDifficulty'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                >
                  <option value="beginner">Beginner</option>
                  <option value="easy">Easy</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                  <option value="expert">Expert</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Engine Thinking Depth (1–4 plies)</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={trainingCfg.engineThinkingDepth}
                  onChange={(e) =>
                    setTrainingCfg({
                      ...trainingCfg,
                      engineThinkingDepth: Math.max(1, Math.min(4, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              {(
                [
                  ['ai_play', 'Play vs AI'],
                  ['local_2p', 'Local 2-Player'],
                  ['online_multiplayer', 'Online Rooms'],
                  ['free_play', 'Free Play'],
                  ['middlegame', 'Middlegame Mode'],
                  ['endgame', 'Endgame Trainer'],
                  ['analysis', 'Post-Game Analysis'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={trainingCfg.gameModes[key]}
                    onChange={(e) =>
                      setTrainingCfg({
                        ...trainingCfg,
                        gameModes: { ...trainingCfg.gameModes, [key]: e.target.checked },
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-4 border-t border-slate-200 pt-3 dark:border-slate-700/60">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={trainingCfg.openingContinuationEnabled}
                  onChange={(e) => setTrainingCfg({ ...trainingCfg, openingContinuationEnabled: e.target.checked })}
                />
                Allow Opening Continuation
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={trainingCfg.analysisEnabled}
                  onChange={(e) => setTrainingCfg({ ...trainingCfg, analysisEnabled: e.target.checked })}
                />
                Engine Move Check Enabled
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={trainingCfg.premiumAnalysisOnly}
                  onChange={(e) => setTrainingCfg({ ...trainingCfg, premiumAnalysisOnly: e.target.checked })}
                />
                Lock Deep Analysis to Pro
              </label>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Subscription Plans & Coupons */}
      {section === 'billing' && (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#E5B85C]" /> Subscription Plans
            </h3>
            {onOpenPricing && (
              <button
                type="button"
                onClick={onOpenPricing}
                className="text-[11px] font-semibold text-amber-700 hover:underline dark:text-[#E5B85C]"
              >
                Full Pricing Manager →
              </button>
            )}
          </div>
          {plans.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
              <div>
                <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{p.name}</p>
                <p className="text-[11px] text-slate-500 capitalize">{p.interval} · {p.trialDays}d trial</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={(p.priceCents / 100).toFixed(2)}
                  step="0.01"
                  onChange={(e) => setPlans((prev) => prev.map((x) => (x.id === p.id ? { ...x, priceCents: Math.round(Number(e.target.value) * 100) } : x)))}
                  className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await academyApi.adminUpdatePlan(p.id, { priceCents: p.priceCents, trialDays: p.trialDays });
                    onNotify(`Updated ${p.name} pricing.`);
                  }}
                  className="rounded-lg bg-[#E5B85C] px-2.5 py-1 font-semibold text-[#101827]"
                >
                  Save
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#E5B85C]" /> Discount Coupons
          </h3>
          <form onSubmit={handleCreateCoupon} className="flex flex-wrap gap-2 text-xs">
            <input value={newCouponCode} onChange={(e) => setNewCouponCode(e.target.value)} required placeholder="CODE25" className="flex-1 min-w-[90px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 uppercase dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input type="number" min={1} max={100} value={newCouponPct} onChange={(e) => setNewCouponPct(e.target.value)} placeholder="%" className="w-16 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <input type="number" min={1} value={newCouponMax} onChange={(e) => setNewCouponMax(e.target.value)} placeholder="Max" className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 tabular-nums dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]" />
            <button type="submit" className="rounded-lg bg-[#E5B85C] px-3 py-1.5 font-semibold text-[#101827]">Add</button>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {coupons.map((c) => (
              <div key={c.code} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F8FAFC]">{c.code}</span>
                  <span className="ml-2 text-slate-500 tabular-nums">{c.discountPct}% off · {c.usedCount}/{c.maxUses} used</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await academyApi.adminToggleCoupon(c.code, !c.active);
                    onNotify(`${c.code} ${c.active ? 'paused' : 'activated'}.`);
                    await load();
                  }}
                  className={`font-semibold ${c.active ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-slate-400'}`}
                >
                  {c.active ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
