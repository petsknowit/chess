import React, { useState } from 'react';
import { Coins, Crown, Lock } from 'lucide-react';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';

interface FeatureLockGateProps {
  featureId: string;
  title?: string;
  description?: string;
  compact?: boolean;
  onUnlocked?: () => void;
  children: React.ReactNode;
}

export const FeatureLockGate: React.FC<FeatureLockGateProps> = ({
  featureId,
  title,
  description,
  compact = false,
  onUnlocked,
  children,
}) => {
  const { isUnlocked, getGate, pointsBalance, isGuest, unlock, openCheckout, requireAuth } =
    useFeatureUnlocks();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (isUnlocked(featureId)) {
    return <>{children}</>;
  }

  const gate = getGate(featureId);
  const label = title || gate?.label || 'Unlockable Feature';
  const desc = description || gate?.description || 'Unlock this tool permanently with academy points or Gambit Pro.';
  const cost = gate?.requiredPoints ?? 200;
  const premiumIncluded = gate?.premiumIncluded ?? true;
  const canAfford = !isGuest && pointsBalance >= cost;

  const handleUnlock = async () => {
    if (isGuest) {
      requireAuth(`Sign in to unlock ${label} with ${cost} points or Gambit Pro.`);
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await unlock(featureId);
    setBusy(false);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) onUnlocked?.();
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-500/35 bg-amber-50/70 px-3 py-2 text-xs dark:border-[#E5B85C]/30 dark:bg-[#182235]">
        <div className="flex min-w-0 items-center gap-2">
          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-[#E5B85C]" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{label}</p>
            {feedback && (
              <p className={feedback.ok ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-600 dark:text-red-400'}>
                {feedback.text}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUnlock()}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
              canAfford || isGuest
                ? 'bg-[#E5B85C] text-[#101827] hover:bg-[#f0c975]'
                : 'border border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-[#202D42] dark:text-[#AAB7C9]'
            } disabled:opacity-50`}
          >
            <Coins className="h-3 w-3" />
            {busy ? 'Unlocking…' : `${cost} pts`}
          </button>
          {premiumIncluded && (
            <button
              type="button"
              onClick={() => openCheckout('annual')}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5B85C]/60 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 transition hover:bg-[#E5B85C]/10 dark:bg-[#101827] dark:text-[#E5B85C]"
            >
              <Crown className="h-3 w-3" />
              Pro
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-500/35 bg-white p-5 dark:border-[#E5B85C]/30 dark:bg-[#202D42]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15">
            <Lock className="h-5 w-5 text-amber-600 dark:text-[#E5B85C]" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{label}</h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">{desc}</p>
            <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
              {isGuest
                ? `Sign in to unlock for ${cost} pts${premiumIncluded ? ' or included with Pro' : ''}.`
                : `Cost: ${cost} pts · Your balance: ${pointsBalance} pts`}
            </p>
            {feedback && (
              <p
                className={`mt-1.5 text-xs font-medium ${
                  feedback.ok ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || (!isGuest && !canAfford)}
            onClick={() => void handleUnlock()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Coins className="h-3.5 w-3.5" />
            {busy ? 'Unlocking…' : isGuest ? `Sign in · ${cost} pts` : `Unlock with ${cost} pts`}
          </button>
          {premiumIncluded && (
            <button
              type="button"
              onClick={() => openCheckout('annual')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5B85C]/60 bg-transparent px-4 py-2 text-xs font-semibold text-amber-700 transition hover:bg-[#E5B85C]/10 dark:text-[#E5B85C]"
            >
              <Crown className="h-3.5 w-3.5" />
              Upgrade to Pro
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
