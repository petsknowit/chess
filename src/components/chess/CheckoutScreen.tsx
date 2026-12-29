import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  ExternalLink,
  Lock,
  Receipt,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import type { AcademyUser, SubscriptionPlanDef } from '../../chess/types.ts';

interface CheckoutScreenProps {
  user: AcademyUser;
  initialPlan?: 'monthly' | 'annual';
  isGuest?: boolean;
  onRequireAuth?: (reason: string) => void;
  onSuccess: (updatedUser: AcademyUser) => void;
  onClose: () => void;
  onGoToOpenings?: () => void;
}

interface ReceiptData {
  sessionId: string;
  provider: string;
  planName: string;
  interval: string;
  amountCents: number;
  originalAmountCents: number;
  discountCents: number;
  couponCode: string | null;
  trialDays: number;
  renewsAt: string | null;
  completedAt: string | null;
}

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export const CheckoutScreen: React.FC<CheckoutScreenProps> = ({
  user,
  initialPlan = 'annual',
  isGuest = false,
  onRequireAuth,
  onSuccess,
  onClose,
  onGoToOpenings,
}) => {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'stripe' | 'sandbox'>('sandbox');
  const [plans, setPlans] = useState<SubscriptionPlanDef[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<'monthly' | 'annual'>(initialPlan);
  const [billingName, setBillingName] = useState(user.name || '');
  const [billingEmail, setBillingEmail] = useState(user.email || '');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    label: string;
    discountCents: number;
    totalCents: number;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [confirmSandbox, setConfirmSandbox] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stripePending, setStripePending] = useState<{
    sessionId: string;
    checkoutUrl: string;
  } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [liveMatrix, setLiveMatrix] = useState<{ feature: string; free: string; pro: string }[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      academyApi.getPaymentConfig(),
      academyApi.getEntitlementsOverview().catch(() => null),
    ])
      .then(([cfg, ent]) => {
        if (!active) return;
        setMode(cfg.mode);
        setPlans(cfg.plans || []);
        if (ent?.liveFeatureMatrix) setLiveMatrix(ent.liveFeatureMatrix);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Could not load pricing plans right now. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const paidPlans = useMemo(
    () => plans.filter((p) => p.id === 'monthly' || p.id === 'annual'),
    [plans]
  );

  const activePlan =
    paidPlans.find((p) => p.id === selectedPlanId) ||
    paidPlans[0] || {
      id: selectedPlanId,
      name: selectedPlanId === 'annual' ? 'Academy Pro Annual' : 'Academy Pro Monthly',
      interval: selectedPlanId,
      priceCents: selectedPlanId === 'annual' ? 3999 : 499,
      trialDays: selectedPlanId === 'annual' ? 14 : 7,
      features: [
        'All 15 Gambit Pro openings unlocked',
        'Royal Marble & Midnight Blue board themes',
        'Deep post-game engine analysis',
        'Higher AI Coach daily limit',
      ],
      active: true,
      updatedAt: '',
    };

  const subtotalCents = activePlan.priceCents;
  const discountCents = appliedCoupon ? appliedCoupon.discountCents : 0;
  const totalCents = Math.max(0, subtotalCents - discountCents);

  const handlePlanSwitch = (nextId: 'monthly' | 'annual') => {
    setSelectedPlanId(nextId);
    setAppliedCoupon(null);
    setCouponError(null);
  };

  const handleApplyCoupon = async () => {
    if (isGuest) {
      onRequireAuth?.('Sign in with Google, iCloud, or email before applying a promo code and upgrading.');
      return;
    }
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCheckingCoupon(true);
    setCouponError(null);
    try {
      const res = await academyApi.previewCheckoutCoupon(selectedPlanId, code);
      setAppliedCoupon({
        code: res.code,
        label: res.label,
        discountCents: res.discountCents,
        totalCents: res.totalCents,
      });
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'Invalid promo code.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      onRequireAuth?.('Sign in with Google, iCloud, or email to complete your Gambit Pro upgrade.');
      return;
    }
    if (!billingEmail.trim()) {
      setErrorMsg('Please enter a billing email for your receipt.');
      return;
    }
    if (mode === 'sandbox' && !confirmSandbox) {
      setErrorMsg('Please confirm the sandbox preview checkbox to continue.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const session = await academyApi.createCheckoutSession({
        planId: selectedPlanId,
        couponCode: appliedCoupon?.code || undefined,
        billingName: billingName.trim() || user.name,
        billingEmail: billingEmail.trim(),
      });

      if (session.mode === 'stripe' && session.checkoutUrl && session.checkoutUrl.startsWith('https://')) {
        setStripePending({
          sessionId: session.sessionId,
          checkoutUrl: session.checkoutUrl,
        });
        setSubmitting(false);
        return;
      }

      const completed = await academyApi.completeCheckoutSession({
        sessionId: session.sessionId,
        confirmSandbox: true,
      });
      setReceipt(completed.receipt);
      onSuccess(completed.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment could not be completed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyStripe = async () => {
    if (!stripePending) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const completed = await academyApi.completeCheckoutSession({
        sessionId: stripePending.sessionId,
      });
      setStripePending(null);
      setReceipt(completed.receipt);
      onSuccess(completed.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment not completed yet.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/75 backdrop-blur-sm">
      <div className="mx-auto flex min-h-full max-w-4xl items-center justify-center p-4 sm:p-6">
        <div className="w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-[#2C3E57] dark:bg-[#101827]">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4 sm:px-7 dark:border-slate-800 dark:bg-[#182235]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-200 dark:border-slate-700 dark:text-[#AAB7C9] dark:hover:bg-[#202D42]"
                aria-label="Back"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg dark:text-[#F8FAFC]">
                  <Crown className="h-4 w-4 text-[#E5B85C]" />
                  {receipt ? 'Payment Confirmed' : 'Upgrade to Gambit Pro'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  {mode === 'stripe'
                    ? 'Secure checkout powered by Stripe'
                    : 'Sandbox preview checkout · No real credit card is charged'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-200 dark:text-[#AAB7C9] dark:hover:bg-[#202D42]"
              aria-label="Close payment screen"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {loading ? (
            <div className="px-6 py-16 text-center text-sm text-slate-500 dark:text-[#AAB7C9]">
              Loading checkout details...
            </div>
          ) : receipt ? (
            /* ===== RECEIPT / CONFIRMATION SCREEN ===== */
            <div className="space-y-6 p-6 text-center sm:p-10">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#22C55E]/15 text-[#22C55E]">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <div>
                <h3 className="text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Welcome to Gambit Pro!
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-[#AAB7C9]">
                  Your membership is now active and all Pro openings, board themes, and deep analysis tools are unlocked.
                </p>
              </div>

              <div className="mx-auto max-w-md space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-left text-xs dark:border-slate-700/60 dark:bg-[#182235]">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2 font-bold text-slate-900 dark:border-slate-700 dark:text-[#F8FAFC]">
                  <Receipt className="h-4 w-4 text-[#E5B85C]" /> Payment Receipt
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-[#AAB7C9]">Transaction ID</span>
                  <span className="font-mono text-slate-900 dark:text-[#F8FAFC]">{receipt.sessionId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-[#AAB7C9]">Plan</span>
                  <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{receipt.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-[#AAB7C9]">Payment Mode</span>
                  <span className="capitalize text-slate-900 dark:text-[#F8FAFC]">
                    {receipt.provider === 'stripe' ? 'Stripe' : 'Sandbox Preview (No Charge)'}
                  </span>
                </div>
                {receipt.discountCents > 0 && (
                  <div className="flex justify-between text-[#22C55E]">
                    <span>Discount ({receipt.couponCode})</span>
                    <span className="font-mono">-{fmtUsd(receipt.discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900 dark:border-slate-700 dark:text-[#F8FAFC]">
                  <span>Amount</span>
                  <span className="font-mono">{fmtUsd(receipt.amountCents)}</span>
                </div>
                {receipt.renewsAt && (
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                    <span>Active through</span>
                    <span>{new Date(receipt.renewsAt).toLocaleDateString()}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-center gap-3">
                {onGoToOpenings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onGoToOpenings();
                    }}
                    className="rounded-xl bg-[#E5B85C] px-5 py-2.5 text-sm font-bold text-[#101827] hover:bg-[#f0c975]"
                  >
                    Explore Pro Openings
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-[#E2E8F0] dark:hover:bg-[#182235]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : stripePending ? (
            /* ===== STRIPE HOSTED CHECKOUT HANDOFF ===== */
            <div className="space-y-5 p-8 text-center">
              <ShieldCheck className="mx-auto h-12 w-12 text-[#22C55E]" />
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Complete Payment on Stripe
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-600 dark:text-[#AAB7C9]">
                  Open the secure Stripe Checkout page in a new tab, finish entering your payment details, then click Verify below to unlock Gambit Pro immediately.
                </p>
              </div>
              {errorMsg && (
                <p className="mx-auto max-w-md rounded-xl bg-red-500/15 px-4 py-2.5 text-xs font-medium text-red-500">
                  {errorMsg}
                </p>
              )}
              <div className="flex flex-wrap justify-center gap-3">
                <a
                  href={stripePending.checkoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#E5B85C] px-5 py-2.5 text-sm font-bold text-[#101827]"
                >
                  Open Stripe Checkout <ExternalLink className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleVerifyStripe()}
                  className="rounded-xl border border-[#22C55E] px-5 py-2.5 text-sm font-semibold text-[#22C55E] disabled:opacity-50"
                >
                  {submitting ? 'Verifying...' : 'Verify & Unlock'}
                </button>
              </div>
            </div>
          ) : (
            /* ===== MAIN PAYMENT SCREEN ===== */
            <form onSubmit={handlePaySubmit} className="grid gap-6 p-5 sm:p-7 lg:grid-cols-12">
              {/* Left: Plan Picker + Billing + Payment Method */}
              <div className="space-y-5 lg:col-span-7">
                {/* Plan Selection */}
                <div>
                  <p className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-[#AAB7C9]">
                    1. Choose Your Plan
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(['annual', 'monthly'] as const).map((pid) => {
                      const p = paidPlans.find((x) => x.id === pid);
                      const price = p ? p.priceCents : pid === 'annual' ? 3999 : 499;
                      const trial = p ? p.trialDays : pid === 'annual' ? 14 : 7;
                      const active = selectedPlanId === pid;
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => handlePlanSwitch(pid)}
                          className={`rounded-2xl border p-4 text-left transition ${
                            active
                              ? 'border-[#E5B85C] bg-[#E5B85C]/10 ring-1 ring-[#E5B85C]'
                              : 'border-slate-200 bg-white hover:border-[#E5B85C]/50 dark:border-slate-700/60 dark:bg-[#182235]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                              {pid === 'annual' ? 'Annual Pro' : 'Monthly Pro'}
                            </span>
                            {pid === 'annual' && (
                              <span className="rounded-md bg-[#22C55E]/20 px-2 py-0.5 text-[10px] font-bold text-[#22C55E]">
                                SAVE 33%
                              </span>
                            )}
                          </div>
                          <div className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-[#E5B85C]">
                            {fmtUsd(price)}
                            <span className="text-xs font-normal text-slate-500 dark:text-[#AAB7C9]">
                              /{pid === 'annual' ? 'yr' : 'mo'}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                            {trial > 0 ? `Includes ${trial}-day free trial` : 'Cancel anytime'}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Billing Details */}
                <div className="space-y-3">
                  <p className="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-[#AAB7C9]">
                    2. Billing Details
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-600 dark:text-[#AAB7C9]">Full Name</span>
                      <input
                        required
                        value={billingName}
                        onChange={(e) => setBillingName(e.target.value)}
                        placeholder="Your name"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-600 dark:text-[#AAB7C9]">Receipt Email</span>
                      <input
                        required
                        type="email"
                        value={billingEmail}
                        onChange={(e) => setBillingEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-[#182235] dark:text-[#F8FAFC]"
                      />
                    </label>
                  </div>
                </div>

                {/* Payment Method */}
                <div className="space-y-3">
                  <p className="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-[#AAB7C9]">
                    3. Payment Method
                  </p>
                  {mode === 'stripe' ? (
                    <div className="flex items-start gap-3 rounded-2xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-4 text-xs">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                      <div>
                        <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                          Hosted Stripe Checkout
                        </p>
                        <p className="mt-0.5 text-slate-600 dark:text-[#CBD5E1]">
                          You&apos;ll enter your card or Apple Pay / Google Pay securely on Stripe&apos;s encrypted checkout page. We never store your card number.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-bold text-slate-900 dark:text-[#F8FAFC]">
                          <CreditCard className="h-4 w-4 text-[#E5B85C]" />
                          Preview Test Card •••• 4242
                        </span>
                        <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-[#E5B85C]">
                          SANDBOX
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-[#CBD5E1]">
                        Live Stripe billing isn&apos;t connected yet, so this checkout runs in Sandbox Preview mode. No real card is requested or charged, and your Pro access activates immediately with a receipt recorded in Admin Revenue.
                      </p>
                      <label className="flex cursor-pointer items-start gap-2 pt-1 text-slate-800 dark:text-[#E2E8F0]">
                        <input
                          type="checkbox"
                          checked={confirmSandbox}
                          onChange={(e) => setConfirmSandbox(e.target.checked)}
                          className="mt-0.5 accent-[#E5B85C]"
                        />
                        <span>Confirm sandbox preview order (no real payment processed)</span>
                      </label>
                    </div>
                  )}
                </div>

                {errorMsg && (
                  <p className="rounded-xl bg-red-500/15 px-4 py-2.5 text-xs font-medium text-red-600 dark:text-[#EF4444]">
                    {errorMsg}
                  </p>
                )}
              </div>

              {/* Right: Order Summary + Coupon + Features */}
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:col-span-5 dark:border-slate-700/60 dark:bg-[#182235]">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Order Summary</h3>

                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-[#CBD5E1]">
                  {(liveMatrix.length > 0
                    ? liveMatrix.map((m) => `${m.feature}: ${m.pro}`)
                    : activePlan.features
                  ).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  Your existing free opening selections, earned cosmetics, and point unlocks always remain yours permanently.
                </p>

                {/* Promo Code */}
                <div className="space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-700">
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-[#AAB7C9]">
                    <Tag className="h-3.5 w-3.5 text-[#E5B85C]" /> Promo Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="e.g. OPENING20"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs uppercase text-slate-900 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                    />
                    <button
                      type="button"
                      disabled={checkingCoupon || !couponInput.trim()}
                      onClick={() => void handleApplyCoupon()}
                      className="rounded-lg border border-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-[#E5B85C]/10 disabled:opacity-45 dark:text-[#E5B85C]"
                    >
                      {checkingCoupon ? '...' : 'Apply'}
                    </button>
                  </div>
                  {appliedCoupon && (
                    <p className="text-[11px] font-semibold text-[#22C55E]">
                      Applied {appliedCoupon.code} ({appliedCoupon.label}) — saving {fmtUsd(appliedCoupon.discountCents)}!
                    </p>
                  )}
                  {couponError && <p className="text-[11px] text-red-500">{couponError}</p>}
                </div>

                {/* Totals */}
                <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs dark:border-slate-700">
                  <div className="flex justify-between text-slate-600 dark:text-[#AAB7C9]">
                    <span>{activePlan.name}</span>
                    <span className="font-mono">{fmtUsd(subtotalCents)}</span>
                  </div>
                  {discountCents > 0 && (
                    <div className="flex justify-between text-[#22C55E]">
                      <span>Discount</span>
                      <span className="font-mono">-{fmtUsd(discountCents)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900 dark:border-slate-700 dark:text-[#F8FAFC]">
                    <span>Total</span>
                    <span className="font-mono text-[#E5B85C]">{fmtUsd(totalCents)}</span>
                  </div>
                  {activePlan.trialDays > 0 && (
                    <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                      Includes {activePlan.trialDays}-day free trial · Cancel anytime.
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E5B85C] py-3 text-sm font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" />
                  {submitting
                    ? 'Processing...'
                    : mode === 'stripe'
                      ? `Continue to Checkout (${fmtUsd(totalCents)})`
                      : `Complete Upgrade (${fmtUsd(totalCents)})`}
                </button>

                <p className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500 dark:text-[#AAB7C9]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
                  Encrypted checkout · Instant unlock
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
