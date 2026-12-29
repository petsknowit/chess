import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { academyApi } from '../lib/api.ts';

export interface FeatureGateInfo {
  id: string;
  label: string;
  description: string;
  category: string;
  locked: boolean;
  requiredPoints: number;
  premiumIncluded: boolean;
  updatedAt: string;
}

interface FeatureUnlockContextValue {
  gates: FeatureGateInfo[];
  unlockedIds: string[];
  ownedIds: string[];
  pointsBalance: number;
  streakFreezeCost: number;
  loading: boolean;
  isGuest: boolean;
  isUnlocked: (featureId: string) => boolean;
  getGate: (featureId: string) => FeatureGateInfo | undefined;
  unlock: (featureId: string) => Promise<{ ok: boolean; message: string; pointsBalance?: number }>;
  refresh: () => Promise<void>;
  openCheckout: (plan?: 'monthly' | 'annual') => void;
  requireAuth: (reason: string) => void;
}

const FeatureUnlockContext = createContext<FeatureUnlockContextValue | null>(null);

interface FeatureUnlockProviderProps {
  userId?: string | null;
  role?: string | null;
  subscription?: string | null;
  pointsHint?: number | null;
  isGuest: boolean;
  onOpenCheckout: (plan?: 'monthly' | 'annual') => void;
  onRequireAuth: (reason: string) => void;
  onRefreshPoints?: () => void;
  children: React.ReactNode;
}

export const FeatureUnlockProvider: React.FC<FeatureUnlockProviderProps> = ({
  userId,
  role,
  subscription,
  pointsHint,
  isGuest,
  onOpenCheckout,
  onRequireAuth,
  onRefreshPoints,
  children,
}) => {
  const isAdmin = role === 'admin';
  const [gates, setGates] = useState<FeatureGateInfo[]>([]);
  const [unlockedIds, setUnlockedIds] = useState<string[]>([]);
  const [ownedIds, setOwnedIds] = useState<string[]>([]);
  const [pointsBalance, setPointsBalance] = useState<number>(pointsHint ?? 0);
  const [streakFreezeCost, setStreakFreezeCost] = useState<number>(120);
  const [loading, setLoading] = useState<boolean>(true);

  const refresh = useCallback(async () => {
    try {
      const res = await academyApi.getFeatureCatalog();
      setGates(res.gates || []);
      setUnlockedIds(res.unlockedIds || []);
      setOwnedIds(res.ownedIds || []);
      setPointsBalance(res.pointsBalance ?? 0);
      setStreakFreezeCost(res.streakFreezeCost ?? 120);
    } catch {
      // keep existing catalog on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [userId, role, subscription, pointsHint, isGuest, refresh]);

  const isUnlocked = useCallback(
    (featureId: string) => {
      if (isAdmin) return true;
      if (unlockedIds.includes(featureId)) return true;
      const gate = gates.find((g) => g.id === featureId);
      // Fail open only before catalog loads if no gate entry exists; once loaded, respect locked flag.
      if (!gate) return !loading ? false : false;
      return !gate.locked;
    },
    [isAdmin, gates, unlockedIds, loading]
  );

  const getGate = useCallback(
    (featureId: string) => gates.find((g) => g.id === featureId),
    [gates]
  );

  const unlock = useCallback(
    async (featureId: string) => {
      if (isGuest) {
        onRequireAuth('Sign in with Google, iCloud, or email to unlock features with points or Pro.');
        return { ok: false, message: 'Sign in required.' };
      }
      try {
        const res = await academyApi.unlockFeature(featureId);
        await refresh();
        onRefreshPoints?.();
        const gate = gates.find((g) => g.id === featureId);
        return {
          ok: true,
          message: `Unlocked ${gate?.label || 'feature'}!`,
          pointsBalance: res.pointsBalance,
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Could not unlock feature.',
        };
      }
    },
    [gates, isGuest, onRefreshPoints, onRequireAuth, refresh]
  );

  const value = useMemo<FeatureUnlockContextValue>(
    () => ({
      gates,
      unlockedIds,
      ownedIds,
      pointsBalance,
      streakFreezeCost,
      loading,
      isGuest,
      isUnlocked,
      getGate,
      unlock,
      refresh,
      openCheckout: onOpenCheckout,
      requireAuth: onRequireAuth,
    }),
    [
      gates,
      unlockedIds,
      ownedIds,
      pointsBalance,
      streakFreezeCost,
      loading,
      isGuest,
      isUnlocked,
      getGate,
      unlock,
      refresh,
      onOpenCheckout,
      onRequireAuth,
    ]
  );

  return <FeatureUnlockContext.Provider value={value}>{children}</FeatureUnlockContext.Provider>;
};

export function useFeatureUnlocks(): FeatureUnlockContextValue {
  const ctx = useContext(FeatureUnlockContext);
  if (!ctx) {
    return {
      gates: [],
      unlockedIds: [],
      ownedIds: [],
      pointsBalance: 0,
      streakFreezeCost: 120,
      loading: false,
      isGuest: true,
      isUnlocked: () => false,
      getGate: () => undefined,
      unlock: async () => ({ ok: false, message: 'Unavailable' }),
      refresh: async () => {},
      openCheckout: () => {},
      requireAuth: () => {},
    };
  }
  return ctx;
}
