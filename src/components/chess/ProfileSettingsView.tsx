import React, { useEffect, useState } from 'react';
import { Check, Coins, Crown, LifeBuoy, Lock, LockOpen, LogOut, Moon, Palette, Receipt, Send, Sun, UserCheck } from 'lucide-react';
import { type AcademyUser } from '../../chess/types.ts';
import { academyApi, setAcademyToken } from '../../lib/api.ts';
import { AppearanceSelector } from './AppearanceSelector.tsx';
import { OAuthButtons } from './OAuthButtons.tsx';
import { FeatureLockGate } from './FeatureLockGate.tsx';
import { PWAInstallCard } from './PWAInstallCard.tsx';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';

interface ProfileSettingsViewProps {
  user: AcademyUser;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser) => void;
  onReplaceUser: (nextUser: AcademyUser) => void;
  onOpenCheckout?: (plan: 'monthly' | 'annual') => void;
  onSignOut: () => void | Promise<void>;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  user,
  onUpdateUser,
  onReplaceUser,
  onOpenCheckout,
  onSignOut,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receipts, setReceipts] = useState<
    { id: string; plan_id: string; provider: string; amount_cents: number; coupon_code: string | null; completed_at: string }[]
  >([]);
  const [planPrices, setPlanPrices] = useState<{ monthly: number; annual: number }>({
    monthly: 499,
    annual: 3999,
  });
  const [supportSubject, setSupportSubject] = useState('');
  const [supportCategory, setSupportCategory] = useState<'general' | 'billing' | 'bug' | 'feature' | 'account' | 'content'>('general');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportStatus, setSupportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [entitlements, setEntitlements] = useState<Awaited<ReturnType<typeof academyApi.getEntitlementsOverview>> | null>(null);
  const [showCompareMatrix, setShowCompareMatrix] = useState(false);

  useEffect(() => {
    let active = true;
    academyApi
      .getPaymentConfig()
      .then((cfg) => {
        if (!active) return;
        const m = cfg.plans.find((p) => p.id === 'monthly');
        const a = cfg.plans.find((p) => p.id === 'annual');
        setPlanPrices({
          monthly: m ? m.priceCents : 499,
          annual: a ? a.priceCents : 3999,
        });
      })
      .catch(() => {});
    academyApi
      .getPaymentHistory()
      .then((res) => {
        if (active) setReceipts(res.receipts || []);
      })
      .catch(() => {
        // ignore if unauthenticated
      });
    academyApi
      .getEntitlementsOverview()
      .then((res) => {
        if (active) setEntitlements(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user.subscription, user.subscriptionEndsAt]);

  const prefs = user.preferences;

  const setPref = <K extends keyof typeof prefs>(key: K, value: (typeof prefs)[K]) => {
    onUpdateUser((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, [key]: value },
    }));
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    setBusy(true);
    try {
      const res =
        authMode === 'login'
          ? await academyApi.login(email, password)
          : await academyApi.register({ name, email, password });
      setAcademyToken(res.token);
      onReplaceUser(res.user);
      setAuthMsg(`Signed in as ${res.user.name}.`);
      setPassword('');
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlan = async (plan: 'free' | 'monthly' | 'annual') => {
    if (plan === 'monthly' || plan === 'annual') {
      if (onOpenCheckout) {
        onOpenCheckout(plan);
        return;
      }
      setAuthMsg('Checkout screen unavailable right now.');
      return;
    }
    setBusy(true);
    setAuthMsg(null);
    try {
      const res = await academyApi.cancelSubscription();
      onReplaceUser(res.user);
      setAuthMsg('Subscription cancelled — switched back to Free tier.');
    } catch (err) {
      setAuthMsg(err instanceof Error ? err.message : 'Could not update plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    void onSignOut();
  };

  const handleSubmitSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSubject.trim() || !supportMessage.trim()) return;
    setSupportBusy(true);
    setSupportStatus(null);
    try {
      const res = await academyApi.submitSupportTicket({
        subject: supportSubject.trim(),
        category: supportCategory,
        message: supportMessage.trim(),
      });
      setSupportSubject('');
      setSupportMessage('');
      setSupportStatus({
        ok: true,
        text: `Ticket ${res.id.slice(0, 8)} received! Our team will respond in your Support Desk.`,
      });
    } catch (err) {
      setSupportStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to submit ticket.',
      });
    } finally {
      setSupportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
          Board Customization &amp; Account
        </h1>
        <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
          Tailor your chessboard theme, overlays, sound effects, theme mode, subscription, and account.
        </p>
      </div>

      {authMsg && (
        <div className="rounded-xl border border-[#E5B85C]/50 bg-[#E5B85C]/10 px-4 py-3 text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
          {authMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Chessboard & Display Customization */}
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">Chessboard Themes</h2>
            </div>
            <button
              type="button"
              onClick={() => setPref('themeMode', prefs.themeMode === 'dark' ? 'light' : 'dark')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
            >
              {prefs.themeMode === 'dark' ? <Sun className="h-3.5 w-3.5 text-[#E5B85C]" /> : <Moon className="h-3.5 w-3.5" />}
              {prefs.themeMode === 'dark' ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>

          <AppearanceSelector
            preferences={prefs}
            subscription={user.subscription}
            role={user.role}
            onUpdatePreferences={(patch) => {
              onUpdateUser((prev) => ({
                ...prev,
                preferences: { ...prev.preferences, ...patch },
              }));
            }}
            onUpgradeClick={() => onOpenCheckout?.('annual')}
          />

          {/* Visual Overlays */}
          <div>
            <h3 className="mb-2 text-xs font-semibold text-slate-700 uppercase dark:text-[#AAB7C9]">
              Visual Learning Indicators
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['showLastMovedPieces', 'Last-Moved Piece (Both Sides)'],
                  ['showLegalMoves', 'Legal Move Dots'],
                  ['showCoordinates', 'Board Coordinates'],
                  ['showRecommendedArrows', 'Show Me Why Arrows'],
                  ['showThreatenedPieces', 'Threatened Piece Rings'],
                  ['showDefendedPieces', 'Defended Piece Rings'],
                  ['showAttackedSquares', 'Attacked Squares Tint'],
                  ['showCenterControl', 'Center Control Counts'],
                  ['soundEnabled', 'Move Sound Effects'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={
                      key === 'showLastMovedPieces'
                        ? prefs.showLastMovedPieces !== false
                        : Boolean(prefs[key])
                    }
                    onChange={(e) => setPref(key, e.target.checked)}
                    className="accent-[#E5B85C]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-700 dark:text-[#AAB7C9]">
              <span>Animation Speed</span>
              <span className="font-mono tabular-nums">{prefs.animationSpeedMs} ms</span>
            </div>
            <input
              type="range"
              min={60}
              max={420}
              step={20}
              value={prefs.animationSpeedMs}
              onChange={(e) => setPref('animationSpeedMs', Number(e.target.value))}
              className="mt-1 w-full accent-[#E5B85C]"
            />
          </div>
        </section>

        {/* Right Column: Subscription + Auth */}
        <div className="space-y-6 lg:col-span-5">
          {/* Subscription & Checkout */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-[#E5B85C]" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Academy Plan</h2>
              </div>
              <span
                className={`font-mono text-xs font-semibold uppercase ${
                  user.role === 'admin' || user.subscription === 'premium'
                    ? 'text-[#22C55E]'
                    : 'text-slate-500 dark:text-[#AAB7C9]'
                }`}
              >
                {user.role === 'admin'
                  ? 'ADMIN · ALL ACCESS'
                  : user.subscription === 'premium'
                    ? `PRO · ${user.subscriptionPlan || 'active'}`
                    : 'FREE'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
              {user.role === 'admin'
                ? 'Administrator access is active: all adventure worlds, Gambit Pro openings, premium tools, boards, and deep analysis are unlocked.'
                : user.subscription === 'premium'
                  ? `All Gambit Pro openings, boards, and deep engine analysis are unlocked${
                      user.subscriptionEndsAt ? ` through ${new Date(user.subscriptionEndsAt).toLocaleDateString()}.` : '.'
                    }`
                  : 'Essential beginner lessons stay free. Upgrade to unlock all 15 Pro openings, board themes, and deep analysis.'}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePlan('free')}
                className={`rounded-xl border p-2.5 text-center text-xs transition ${
                  user.subscription === 'free'
                    ? 'border-[#E5B85C] bg-[#E5B85C]/15 font-bold'
                    : 'border-slate-200 hover:border-slate-400 dark:border-slate-700/60'
                }`}
              >
                <div className="text-slate-900 dark:text-[#F8FAFC]">Free</div>
                <div className="font-mono text-[10px] text-slate-500">$0</div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePlan('monthly')}
                className={`rounded-xl border p-2.5 text-center text-xs transition ${
                  user.subscription === 'premium' && user.subscriptionPlan === 'monthly'
                    ? 'border-[#E5B85C] bg-[#E5B85C]/15 font-bold'
                    : 'border-slate-200 hover:border-[#E5B85C] dark:border-slate-700/60'
                }`}
              >
                <div className="text-slate-900 dark:text-[#F8FAFC]">Monthly</div>
                <div className="font-mono text-[10px] text-[#E5B85C]">${(planPrices.monthly / 100).toFixed(2)}/mo</div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePlan('annual')}
                className={`rounded-xl border p-2.5 text-center text-xs transition ${
                  user.subscription === 'premium' && user.subscriptionPlan === 'annual'
                    ? 'border-[#E5B85C] bg-[#E5B85C]/15 font-bold'
                    : 'border-slate-200 hover:border-[#E5B85C] dark:border-slate-700/60'
                }`}
              >
                <div className="text-slate-900 dark:text-[#F8FAFC]">Annual</div>
                <div className="font-mono text-[10px] text-[#22C55E]">${(planPrices.annual / 100).toFixed(2)}/yr</div>
              </button>
            </div>

            {onOpenCheckout && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenCheckout(user.subscriptionPlan === 'monthly' ? 'annual' : 'annual')}
                className="mt-3 w-full rounded-xl bg-[#E5B85C] py-2.5 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-50"
              >
                {user.subscription === 'premium' ? 'Manage or Switch Plan (Checkout)' : 'Upgrade to Gambit Pro — Go to Payment'}
              </button>
            )}

            {entitlements && (
              <div className="mt-4 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-700/60">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase text-slate-500 dark:text-[#AAB7C9]">
                    Live Entitlements &amp; Daily Usage
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCompareMatrix((v) => !v)}
                    className="font-semibold text-amber-600 hover:underline dark:text-[#E5B85C]"
                  >
                    {showCompareMatrix ? 'Hide comparison' : 'Compare Free vs Pro'}
                  </button>
                </div>

                {entitlements.isExpiredSubscription && (
                  <p className="rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                    Your Pro subscription has ended. All permanent point unlocks &amp; free opening selections remain accessible.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-[#182235]">
                    <div className="text-slate-500 dark:text-[#AAB7C9]">Daily Puzzles</div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                      {entitlements.allowances.dailyPuzzles.used}/{entitlements.allowances.dailyPuzzles.limit} today
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-[#182235]">
                    <div className="text-slate-500 dark:text-[#AAB7C9]">AI Coach</div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                      {entitlements.allowances.aiCoach.limit === null
                        ? `${entitlements.allowances.aiCoach.used} / Unlimited`
                        : `${entitlements.allowances.aiCoach.used}/${entitlements.allowances.aiCoach.limit} today`}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-[#182235]">
                    <div className="text-slate-500 dark:text-[#AAB7C9]">Game Analyzer</div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                      {entitlements.allowances.gameAnalyzer.limit === null
                        ? `${entitlements.allowances.gameAnalyzer.used} / Unlimited`
                        : `${entitlements.allowances.gameAnalyzer.used}/${entitlements.allowances.gameAnalyzer.limit} today`}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-[#182235]">
                    <div className="text-slate-500 dark:text-[#AAB7C9]">Permanent Unlocks</div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                      {entitlements.permanentUnlocks.unlockedCosmeticsCount} items · {entitlements.permanentUnlocks.freeSelectedOpeningsCount + entitlements.permanentUnlocks.unlockedOpeningsCount} openings
                    </div>
                  </div>
                </div>

                {showCompareMatrix && (
                  <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700/60">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-slate-500 dark:bg-[#182235] dark:text-[#AAB7C9]">
                        <tr>
                          <th className="px-2.5 py-1.5 font-semibold">Feature</th>
                          <th className="px-2.5 py-1.5 font-semibold">Free</th>
                          <th className="px-2.5 py-1.5 font-semibold text-amber-600 dark:text-[#E5B85C]">Pro</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {entitlements.liveFeatureMatrix.map((row) => (
                          <tr key={row.feature}>
                            <td className="px-2.5 py-1.5 font-medium text-slate-800 dark:text-slate-200">{row.feature}</td>
                            <td className="px-2.5 py-1.5 text-slate-500 dark:text-[#AAB7C9]">{row.free}</td>
                            <td className="px-2.5 py-1.5 font-medium text-emerald-700 dark:text-emerald-300">{row.pro}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {receipts.length > 0 && (
              <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700/60">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase text-slate-500 dark:text-[#AAB7C9]">
                  <Receipt className="h-3.5 w-3.5 text-[#E5B85C]" /> Recent Receipts
                </p>
                <div className="space-y-1.5 text-[11px]">
                  {receipts.slice(0, 4).map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-[#182235]">
                      <span className="capitalize text-slate-800 dark:text-[#E2E8F0]">
                        {r.plan_id} · {r.provider === 'stripe' ? 'Stripe' : 'Sandbox'}
                        {r.coupon_code ? ` (${r.coupon_code})` : ''}
                      </span>
                      <span className="font-mono font-semibold text-[#22C55E]">
                        ${(r.amount_cents / 100).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Account & Auth */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#22C55E]" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Account</h2>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#EF4444]"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">
              Signed in as <strong className="text-slate-900 dark:text-[#F8FAFC]">{user.name}</strong> ({user.email} · {user.authProvider === 'apple' ? 'iCloud' : user.authProvider === 'google' ? 'Google' : 'Email'} · {user.role})
            </p>

            <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]">
              <span>Appear on public leaderboards</span>
              <input
                type="checkbox"
                checked={user.publicProfile}
                onChange={(e) => onUpdateUser((prev) => ({ ...prev, publicProfile: e.target.checked }))}
                className="accent-[#E5B85C]"
              />
            </label>

            <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700/60">
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-[#AAB7C9]">
                Switch account
              </p>
              <OAuthButtons
                compact
                disabled={busy}
                onSuccess={(_tok, nextUser) => {
                  onReplaceUser(nextUser);
                  setAuthMsg(`Signed in as ${nextUser.name}.`);
                }}
                onError={setAuthMsg}
              />
            </div>

            <form onSubmit={handleAuth} className="mt-4 space-y-2 border-t border-slate-200 pt-4 dark:border-slate-700/60">
              <div className="flex gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={authMode === 'login' ? 'text-[#E5B85C] underline' : 'text-slate-500'}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={authMode === 'register' ? 'text-[#E5B85C] underline' : 'text-slate-500'}
                >
                  Create account
                </button>
              </div>
              {authMode === 'register' && (
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                />
              )}
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
              />
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#101827] py-2 text-xs font-semibold text-white dark:bg-[#E5B85C] dark:text-[#101827]"
              >
                {authMode === 'login' ? 'Sign In' : 'Register & Save Progress'}
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Gated: Installable Mobile App (PWA) & In-App Support Desk */}
      <div className="grid gap-6 lg:grid-cols-2">
        <FeatureLockGate featureId="pwa_install">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <PWAInstallCard />
          </section>
        </FeatureLockGate>

        <FeatureLockGate featureId="support_form">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="mb-3 flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-[#E5B85C]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">In-App Support Desk</h2>
            </div>
            <form onSubmit={handleSubmitSupport} className="space-y-2.5">
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  required
                  value={supportSubject}
                  onChange={(e) => setSupportSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 sm:col-span-2 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                />
                <select
                  value={supportCategory}
                  onChange={(e) => setSupportCategory(e.target.value as typeof supportCategory)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
                >
                  <option value="general">General</option>
                  <option value="billing">Billing</option>
                  <option value="bug">Bug Report</option>
                  <option value="feature">Feature Idea</option>
                  <option value="account">Account</option>
                  <option value="content">Chess Content</option>
                </select>
              </div>
              <textarea
                required
                rows={3}
                value={supportMessage}
                onChange={(e) => setSupportMessage(e.target.value)}
                placeholder="Describe your question or issue…"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-600/60 dark:bg-[#182235] dark:text-[#F8FAFC]"
              />
              {supportStatus && (
                <p
                  className={`text-xs font-medium ${
                    supportStatus.ok ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {supportStatus.text}
                </p>
              )}
              <button
                type="submit"
                disabled={supportBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {supportBusy ? 'Submitting…' : 'Submit Support Ticket'}
              </button>
            </form>
          </section>
        </FeatureLockGate>
      </div>

      {/* All Unlockable Features Catalog */}
      <FeatureUnlocksCatalogSection />
    </div>
  );
};

const FeatureUnlocksCatalogSection: React.FC = () => {
  const { gates, isUnlocked, pointsBalance, isGuest, unlock, openCheckout, requireAuth } =
    useFeatureUnlocks();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  if (gates.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Academy Upgrades &amp; Feature Unlocks
          </h2>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            Unlock any tool permanently using earned academy points, or get every included upgrade with Gambit Pro.
          </p>
        </div>
        {!isGuest && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C]/15 px-3 py-1 font-mono text-xs font-bold text-amber-800 tabular-nums dark:text-[#E5B85C]">
            <Coins className="h-3.5 w-3.5" />
            {pointsBalance} pts
          </span>
        )}
      </div>

      {notice && (
        <p
          className={`mb-3 rounded-lg px-3 py-2 text-xs font-medium ${
            notice.ok
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-[#22C55E]'
              : 'bg-red-500/10 text-red-700 dark:text-red-400'
          }`}
        >
          {notice.text}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {gates.map((gate) => {
          const unlocked = isUnlocked(gate.id);
          const canAfford = !isGuest && pointsBalance >= gate.requiredPoints;
          return (
            <div
              key={gate.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700/60 dark:bg-[#182235]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {gate.label}
                  </h3>
                  {unlocked ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-[#22C55E]">
                      <LockOpen className="h-3 w-3" /> Open
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-semibold text-amber-700 tabular-nums dark:text-[#E5B85C]">
                      <Lock className="h-3 w-3" /> {gate.requiredPoints} pts
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-[#AAB7C9]">
                  {gate.description}
                </p>
              </div>
              {!unlocked && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === gate.id || (!isGuest && !canAfford)}
                    onClick={async () => {
                      if (isGuest) {
                        requireAuth(`Sign in to unlock ${gate.label}.`);
                        return;
                      }
                      setBusyId(gate.id);
                      const res = await unlock(gate.id);
                      setBusyId(null);
                      setNotice({ ok: res.ok, text: res.message });
                    }}
                    className="flex-1 rounded-lg bg-[#E5B85C] px-2.5 py-1.5 text-[11px] font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {busyId === gate.id ? 'Unlocking…' : `Unlock · ${gate.requiredPoints}`}
                  </button>
                  {gate.premiumIncluded && (
                    <button
                      type="button"
                      onClick={() => openCheckout('annual')}
                      className="rounded-lg border border-[#E5B85C]/50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 dark:text-[#E5B85C]"
                    >
                      Pro
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
