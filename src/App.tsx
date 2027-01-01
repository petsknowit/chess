import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Coins,
  Compass,
  Crown,
  Flame,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Moon,
  Palette,
  Play,
  Puzzle,
  Settings,
  ShieldCheck,
  Sun,
  Target,
  Trophy,
  Users,
  X,
  AlertTriangle,
  Megaphone,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { academyApi, setAcademyToken } from './lib/api.ts';
import { signOutFirebaseClient } from './lib/firebaseClient.ts';
import { getRankForXp, playChessSound } from './chess/ranks.ts';
import type { AcademyUser, Opening, OpeningContinuation, PointsSummary, TrainingPlatformConfig } from './chess/types.ts';
import { DashboardView } from './components/chess/DashboardView.tsx';
import { AuthGate } from './components/chess/AuthGate.tsx';
import { OnboardingFlow } from './components/chess/OnboardingFlow.tsx';
import { CheckoutScreen } from './components/chess/CheckoutScreen.tsx';
import { FeatureUnlockProvider } from './context/FeatureUnlockContext.tsx';
import { AppearanceProvider, useAppearance } from './context/AppearanceContext.tsx';
import { AppearanceThemeModal } from './components/chess/AppearanceSelector.tsx';
import { parseInitialRoute, updateClientSeo } from './lib/seoClient.ts';
import {
  FREE_GUEST_OPENING_LIMIT,
  clearGuestUser,
  getCompletedOpeningIds,
  isGuestUser,
  loadGuestUser,
  loadAccountMirror,
  saveGuestUser,
  saveAccountMirrorFromUser,
} from './chess/guestState.ts';
import { waitForFirebaseAuthUser } from './lib/firebaseClient.ts';
import { loadCloudProgress, saveCloudUserProfile, saveCloudAdventureLevels } from './lib/firestoreSync.ts';

import type { CoachSubTab, PendingAnalyzePayload } from './components/chess/CoachAnalyzerView.tsx';

const OpeningsView = lazy(() => import('./components/chess/OpeningsView.tsx').then((m) => ({ default: m.OpeningsView })));
const PlaySimView = lazy(() => import('./components/chess/PlaySimView.tsx').then((m) => ({ default: m.PlaySimView })));
const TrainerView = lazy(() => import('./components/chess/TrainerView.tsx').then((m) => ({ default: m.TrainerView })));
const ExplorerView = lazy(() => import('./components/chess/ExplorerView.tsx').then((m) => ({ default: m.ExplorerView })));
const CompeteView = lazy(() => import('./components/chess/CompeteView.tsx').then((m) => ({ default: m.CompeteView })));
const StatsView = lazy(() => import('./components/chess/StatsView.tsx').then((m) => ({ default: m.StatsView })));
const AdminView = lazy(() => import('./components/chess/AdminView.tsx').then((m) => ({ default: m.AdminView })));
const ProfileSettingsView = lazy(() => import('./components/chess/ProfileSettingsView.tsx').then((m) => ({ default: m.ProfileSettingsView })));
const RoomsView = lazy(() => import('./components/chess/RoomsView.tsx').then((m) => ({ default: m.RoomsView })));
const BeginnerAcademyView = lazy(() => import('./components/chess/BeginnerAcademyView.tsx').then((m) => ({ default: m.BeginnerAcademyView })));
const LearningHubView = lazy(() => import('./components/chess/LearningHubView.tsx').then((m) => ({ default: m.LearningHubView })));
const CoachAnalyzerView = lazy(() => import('./components/chess/CoachAnalyzerView.tsx').then((m) => ({ default: m.CoachAnalyzerView })));
const AdventureView = lazy(() => import('./components/chess/AdventureView.tsx').then((m) => ({ default: m.AdventureView })));
const CustomizationView = lazy(() => import('./components/chess/CustomizationView.tsx').then((m) => ({ default: m.CustomizationView })));

function FeatureSuspenseFallback({ tab }: { tab?: NavTab }) {
  if (tab === 'admin') {
    return (
      <div className="w-full space-y-4 animate-pulse">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/70 p-6 shadow-sm dark:border-slate-800 dark:bg-[#182235]/60">
          <div className="space-y-2">
            <div className="h-6 w-48 rounded-lg bg-slate-200 dark:bg-slate-700" />
            <div className="h-4 w-72 rounded-md bg-slate-100 dark:bg-slate-800" />
          </div>
          <div className="h-10 w-28 rounded-xl bg-slate-200 dark:bg-slate-700" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-slate-800 dark:bg-[#182235]/60" />
          ))}
        </div>
        <div className="h-96 rounded-2xl border border-slate-200/80 bg-white/70 p-6 dark:border-slate-800 dark:bg-[#182235]/60" />
      </div>
    );
  }

  if (tab === 'play' || tab === 'openings' || tab === 'train' || tab === 'coach' || tab === 'adventure') {
    return (
      <div className="w-full space-y-4 animate-pulse">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Simulated 8x8 Chessboard */}
          <div className="lg:col-span-7 flex flex-col items-center">
            <div className="w-full max-w-[520px] aspect-square rounded-2xl border border-slate-200/80 bg-slate-100 p-2 shadow-sm dark:border-slate-800 dark:bg-[#182235]/60">
              <div className="grid grid-cols-8 grid-rows-8 h-full w-full rounded-xl overflow-hidden">
                {Array.from({ length: 64 }).map((_, i) => {
                  const row = Math.floor(i / 8);
                  const col = i % 8;
                  const isDark = (row + col) % 2 === 1;
                  return (
                    <div
                      key={i}
                      className={isDark ? 'bg-emerald-800/20 dark:bg-emerald-950/40' : 'bg-slate-200/50 dark:bg-slate-800/40'}
                    />
                  );
                })}
              </div>
            </div>
            <div className="mt-3 h-8 w-64 rounded-full bg-slate-200 dark:bg-slate-800" />
          </div>
          {/* Side Panel Controls & Move List */}
          <div className="lg:col-span-5 space-y-4">
            <div className="h-32 rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-slate-800 dark:bg-[#182235]/60" />
            <div className="h-64 rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-slate-800 dark:bg-[#182235]/60" />
            <div className="flex gap-2">
              <div className="h-10 flex-1 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-10 flex-1 rounded-xl bg-slate-200 dark:bg-slate-800" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Cards / Dashboard fallback
  return (
    <div className="w-full space-y-6 animate-pulse">
      <div className="h-36 rounded-2xl border border-slate-200/80 bg-white/70 p-6 dark:border-slate-800 dark:bg-[#182235]/60" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="h-44 rounded-2xl border border-slate-200/80 bg-white/70 p-5 dark:border-slate-800 dark:bg-[#182235]/60" />
        ))}
      </div>
    </div>
  );
}

type NavTab =
  | 'dashboard'
  | 'hub'
  | 'adventure'
  | 'customization'
  | 'coach'
  | 'learn'
  | 'openings'
  | 'play'
  | 'rooms'
  | 'train'
  | 'explorer'
  | 'compete'
  | 'stats'
  | 'admin'
  | 'settings';

const PRIMARY_NAV: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'hub', label: 'Daily Hub', icon: Puzzle },
  { id: 'adventure', label: 'Adventure', icon: MapPin },
  { id: 'customization', label: 'Vault', icon: Sparkles },
  { id: 'coach', label: 'Coach', icon: Bot },
  { id: 'learn', label: 'Learn', icon: GraduationCap },
  { id: 'openings', label: 'Openings', icon: BookOpen },
  { id: 'play', label: 'Play', icon: Play },
  { id: 'train', label: 'Train', icon: Target },
  { id: 'compete', label: 'Compete', icon: Trophy },
];

const HeaderThemeButton = () => {
  const { appearanceMode, openThemeModal } = useAppearance();
  return (
    <button
      type="button"
      onClick={openThemeModal}
      title="Chessboard Theme (Classic / Cartoon)"
      aria-label="Choose chessboard theme"
      className={`rounded-lg p-1.5 transition ${
        appearanceMode === 'cartoon'
          ? 'bg-pink-500/15 text-pink-600 hover:bg-pink-500/25 dark:bg-pink-400/20 dark:text-pink-300'
          : 'text-slate-600 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#182235]'
      }`}
    >
      <Palette className="h-4 w-4" />
    </button>
  );
};

export default function App() {
  const [user, setUser] = useState<AcademyUser | null>(null);
  const [openings, setOpenings] = useState<Opening[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [levelUpBanner, setLevelUpBanner] = useState<{ level: number; title: string } | null>(null);
  const [pointsSummary, setPointsSummary] = useState<PointsSummary | null>(null);
  const [pointsToast, setPointsToast] = useState<string | null>(null);
  const [showRetakeOnboarding, setShowRetakeOnboarding] = useState(false);
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<'monthly' | 'annual' | null>(null);
  const [pendingContinuation, setPendingContinuation] = useState<OpeningContinuation | null>(null);
  const [coachSubTab, setCoachSubTab] = useState<CoachSubTab>('coach');
  const [pendingAnalyze, setPendingAnalyze] = useState<PendingAnalyzePayload | null>(null);
  const [guestThemeSyncOffer, setGuestThemeSyncOffer] = useState<{
    appearanceMode?: 'classic' | 'cartoon';
    cartoonPresetId?: string;
    boardTheme?: string;
    pieceStyle?: string;
    reducedEffects?: boolean;
    enableAnimations?: boolean;
  } | null>(null);
  const promptedLimitRef = useRef(false);
  const [siteConfig, setSiteConfig] = useState<{
    site: {
      siteName?: string;
      footerText?: string;
      maintenanceMode?: boolean;
      maintenanceMessage?: string;
      emergencyLockdown?: boolean;
      featureFlags?: Record<string, boolean>;
    };
    announcements: { id: string; title: string; message: string; severity: string }[];
    trainingConfig?: TrainingPlatformConfig;
  } | null>(null);
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<string[]>([]);

  const saveTimerRef = useRef<number | null>(null);

  const loadSiteConfig = useCallback(async () => {
    try {
      const cfg = await academyApi.getPublicConfig();
      setSiteConfig({ site: cfg.site, announcements: cfg.announcements, trainingConfig: cfg.trainingConfig });
    } catch {
      // keep existing
    }
  }, []);

  const refreshPoints = useCallback(async () => {
    try {
      const res = await academyApi.getPointsSummary();
      setPointsSummary(res.summary);
    } catch {
      // keep existing
    }
  }, []);

  const handlePointsUpdated = useCallback((summary: PointsSummary, message?: string) => {
    setPointsSummary(summary);
    if (message) {
      setPointsToast(message);
      window.setTimeout(() => setPointsToast(null), 4000);
    }
  }, []);

  const handleEarnPoints = useCallback(
    async (ruleId: string, referenceKey?: string, description?: string) => {
      if (isGuestUser(user)) return;
      try {
        const res = await academyApi.earnPoints({ ruleId, referenceKey, description });
        setPointsSummary(res.summary);
        if (res.awarded && res.pointsAwarded > 0) {
          setPointsToast(`+${res.pointsAwarded} pts — ${description || ruleId.replace(/_/g, ' ')}`);
          window.setTimeout(() => setPointsToast(null), 4000);
        }
      } catch {
        // ignore duplicate/offline gracefully
      }
    },
    [user]
  );

  const loadOpenings = useCallback(async () => {
    try {
      const res = await academyApi.getOpenings(false);
      setOpenings(res.openings);
    } catch {
      // keep existing
    }
  }, []);

  useEffect(() => {
    let active = true;
    const roomParam = new URLSearchParams(window.location.search).get('room');
    if (roomParam) {
      setInitialRoomCode(roomParam.trim().toUpperCase());
      setActiveTab('rooms');
    } else {
      const initialRoute = parseInitialRoute(window.location.pathname);
      setActiveTab(initialRoute.tab as NavTab);
      if (initialRoute.openingId) setSelectedOpeningId(initialRoute.openingId);
    }
    (async () => {
      try {
        let sessionRes = await academyApi.restoreSession();
        if (!sessionRes.authenticated) {
          // Check if Firebase Auth has an active session from prior login
          const firebaseUser = await waitForFirebaseAuthUser(2500);
          if (firebaseUser && firebaseUser.email) {
            try {
              const idToken = await firebaseUser.getIdToken();
              const fbAuthRes = await academyApi.loginWithFirebase(idToken);
              if (fbAuthRes && fbAuthRes.token) {
                sessionRes = { authenticated: true, token: fbAuthRes.token, user: fbAuthRes.user };
              }
            } catch {
              // ignore token exchange error
            }
          }
        }

        const [opRes, pubCfg] = await Promise.all([
          academyApi.getOpenings(false),
          academyApi.getPublicConfig().catch(() => null),
        ]);
        if (!active) return;
        setOpenings(opRes.openings);
        if (pubCfg) setSiteConfig({ site: pubCfg.site, announcements: pubCfg.announcements });

        if (sessionRes.authenticated) {
          setAcademyToken(sessionRes.token);
          let currentUser = sessionRes.user;

          // Merge or sync from Firestore cloud progress if available
          try {
            const cloudProg = await loadCloudProgress();
            if (cloudProg.profile) {
              currentUser = {
                ...currentUser,
                name: cloudProg.profile.name || currentUser.name,
                xp: Math.max(currentUser.xp, cloudProg.profile.xp),
                streakDays: Math.max(currentUser.streakDays, cloudProg.profile.streakDays),
                lastActiveDate:
                  cloudProg.profile.lastActiveDate >= (currentUser.lastActiveDate || '')
                    ? cloudProg.profile.lastActiveDate
                    : currentUser.lastActiveDate,
                studyMinutes: Math.max(currentUser.studyMinutes, cloudProg.profile.studyMinutes),
                favorites: Array.from(new Set([...currentUser.favorites, ...cloudProg.profile.favorites])),
                recentOpenings: Array.from(new Set([...currentUser.recentOpenings, ...cloudProg.profile.recentOpenings])),
                preferences: { ...currentUser.preferences, ...(cloudProg.profile.preferences || {}) },
              };
              if (cloudProg.adventureLevels.length > 0) {
                await academyApi.syncAdventureLevels(cloudProg.adventureLevels);
              }
            } else {
              // Seed initial cloud profile or local account mirror if Firestore is empty
              const mirror = loadAccountMirror(currentUser.email || currentUser.id);
              if (mirror) {
                currentUser = {
                  ...currentUser,
                  xp: Math.max(currentUser.xp, mirror.xp),
                  streakDays: Math.max(currentUser.streakDays, mirror.streakDays),
                  studyMinutes: Math.max(currentUser.studyMinutes, mirror.studyMinutes),
                  favorites: Array.from(new Set([...currentUser.favorites, ...mirror.favorites])),
                  recentOpenings: Array.from(new Set([...currentUser.recentOpenings, ...mirror.recentOpenings])),
                  preferences: { ...currentUser.preferences, ...(mirror.preferences || {}) },
                };
                if (mirror.adventureLevels && Object.keys(mirror.adventureLevels).length > 0) {
                  await academyApi.syncAdventureLevels(Object.values(mirror.adventureLevels));
                }
              }
              void saveCloudUserProfile(currentUser, { force: true });
            }
          } catch {
            // non-fatal cloud sync error
          }

          setUser(currentUser);
          saveAccountMirrorFromUser(currentUser);
          void academyApi.getPointsSummary().then((r) => active && setPointsSummary(r.summary)).catch(() => {});
        } else {
          // Let visitors use Gambit Academy immediately without logging in first
          setUser(loadGuestUser());
        }
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : 'Unable to connect to Gambit Academy.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = useCallback(
    (token: string, nextUser: AcademyUser) => {
      // Offer to sync guest's chosen chessboard theme before clearing local visitor state
      const priorGuest = loadGuestUser();
      const guestPicked = priorGuest.preferences;
      const acctPrefs = nextUser.preferences;
      const guestMode = guestPicked?.appearanceMode ?? 'cartoon';
      const acctMode = acctPrefs.appearanceMode ?? 'cartoon';
      const differs =
        guestPicked &&
        (guestMode !== acctMode ||
          (guestPicked.cartoonPresetId &&
            guestPicked.cartoonPresetId !== (acctPrefs.cartoonPresetId || 'candy_pop')) ||
          (guestMode === 'classic' && guestPicked.boardTheme !== acctPrefs.boardTheme));
      if (differs) {
        setGuestThemeSyncOffer({
          appearanceMode: guestPicked.appearanceMode,
          cartoonPresetId: guestPicked.cartoonPresetId,
          boardTheme: guestPicked.boardTheme,
          pieceStyle: guestPicked.pieceStyle,
          reducedEffects: guestPicked.reducedEffects,
          enableAnimations: guestPicked.enableAnimations,
        });
      }

      setAcademyToken(token);
      clearGuestUser();
      setAuthModalReason(null);
      promptedLimitRef.current = false;
      setUser(nextUser);
      setLoadError(null);
      if (initialRoomCode) {
        setActiveTab('rooms');
      }
      void refreshPoints();
      void loadOpenings();
    },
    [initialRoomCode, loadOpenings, refreshPoints]
  );

  const handleSignOut = useCallback(async () => {
    try {
      await Promise.all([academyApi.logout(), signOutFirebaseClient()]);
    } catch {
      // clear local state regardless
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setAcademyToken(null);
    setPointsSummary(null);
    setUser(loadGuestUser());
    setActiveTab('dashboard');
  }, []);

  useEffect(() => {
    if (user?.id && !isGuestUser(user)) {
      void refreshPoints();
    }
  }, [user?.id, user?.subscription, refreshPoints]);

  // Apply Dark/Light theme class on document root
  useEffect(() => {
    const mode = user?.preferences.themeMode || 'dark';
    document.documentElement.classList.toggle('dark', mode === 'dark');
  }, [user?.preferences.themeMode]);

  // Keep browser title, canonical URL, and social meta synced to active view
  useEffect(() => {
    const activeOp = selectedOpeningId ? openings.find((o) => o.id === selectedOpeningId) || null : null;
    updateClientSeo(activeTab, activeOp);
  }, [activeTab, selectedOpeningId, openings]);

  // Support browser back/forward navigation on clean URLs
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseInitialRoute(window.location.pathname);
      setActiveTab(parsed.tab as NavTab);
      setSelectedOpeningId(parsed.openingId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const queuePersist = useCallback((nextUser: AcademyUser) => {
    if (isGuestUser(nextUser)) {
      saveGuestUser(nextUser);
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      academyApi.saveState(nextUser).catch(() => {});
    }, 650);
  }, []);

  const handleUpdateUser = useCallback(
    (updater: (prev: AcademyUser) => AcademyUser, xpGain = 0) => {
      setUser((prev) => {
        if (!prev) return prev;
        const oldRank = getRankForXp(prev.xp).current;
        const updated = updater(prev);
        const today = new Date().toISOString().slice(0, 10);

        let nextXp = updated.xp + xpGain;
        let nextDailyXp = updated.dailyXpEarned + xpGain;
        let nextActivity = [...updated.activityLog];
        if (xpGain > 0) {
          const idx = nextActivity.findIndex((a) => a.date === today);
          if (idx >= 0) {
            nextActivity[idx] = { ...nextActivity[idx], xp: nextActivity[idx].xp + xpGain };
          } else {
            nextActivity = [...nextActivity, { date: today, xp: xpGain, lessons: 1 }].slice(-30);
          }
        }

        // Check simple achievement unlocks
        const masteryVals = Object.values(updated.mastery);
        const achievements = updated.achievements.map((a) => {
          if (a.unlocked) return a;
          let shouldUnlock = false;
          if (a.id === 'first_lesson' && masteryVals.some((m) => m.lessonCompleted)) shouldUnlock = true;
          if (a.id === 'streak_3' && updated.streakDays >= 3) shouldUnlock = true;
          if (a.id === 'memory_ace' && masteryVals.some((m) => m.memoryAccuracy >= 90)) shouldUnlock = true;
          if (a.id === 'quiz_perfect' && updated.quizHistory.some((q) => q.scorePct === 100)) shouldUnlock = true;
          if (a.id === 'ai_victory' && updated.games.some((g) => g.result === 'win')) shouldUnlock = true;
          if (a.id === 'mastery_100' && masteryVals.some((m) => m.masteryScore >= 90)) shouldUnlock = true;
          if (shouldUnlock) {
            nextXp += a.xpBonus;
            return { ...a, unlocked: true, unlockedAt: new Date().toISOString() };
          }
          return a;
        });

        const nextUser: AcademyUser = {
          ...updated,
          xp: nextXp,
          dailyXpEarned: nextDailyXp,
          lastActiveDate: today,
          activityLog: nextActivity,
          achievements,
        };

        const newRank = getRankForXp(nextUser.xp).current;
        if (newRank.level > oldRank.level) {
          playChessSound('levelup', nextUser.preferences.soundEnabled);
          setLevelUpBanner({ level: newRank.level, title: newRank.title });
          setTimeout(() => setLevelUpBanner(null), 4500);
        }

        queuePersist(nextUser);
        return nextUser;
      });
    },
    [queuePersist]
  );

  const navigate = (tab: string, openingId?: string) => {
    const isGuest = isGuestUser(user);
    if (isGuest && (tab === 'rooms' || tab === 'admin' || tab === 'settings')) {
      setAuthModalReason(
        tab === 'rooms'
          ? 'Sign in with Google, iCloud, or email to play live multiplayer rooms.'
          : tab === 'admin'
            ? 'Sign in with an administrator account to access the Admin Console.'
            : 'Sign in with Google, iCloud, or email to manage your account and Pro membership.'
      );
      setMobileMenuOpen(false);
      return;
    }
    setActiveTab(tab as NavTab);
    if (openingId) {
      setSelectedOpeningId(openingId);
    } else if (tab !== 'openings') {
      setSelectedOpeningId(null);
    }
    const nextPath =
      tab === 'dashboard'
        ? '/'
        : tab === 'openings' && openingId
          ? `/openings/${encodeURIComponent(openingId)}`
          : `/${tab}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#101827] text-[#F8FAFC]">
        <div className="text-center">
          <Crown className="mx-auto h-10 w-10 text-[#E5B85C]" />
          <p className="mt-3 text-sm font-medium text-[#AAB7C9]">Preparing Gambit Academy...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#101827] p-6 text-center text-[#F8FAFC]">
        <div className="max-w-md rounded-2xl border border-slate-700 bg-[#202D42] p-6">
          <h1 className="text-lg font-bold">Unable to load Gambit Academy</h1>
          <p className="mt-2 text-sm text-[#AAB7C9]">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onAuthenticated={handleAuthenticated} inviteRoomCode={initialRoomCode} />;
  }

  const isGuest = isGuestUser(user);
  const guestCompletedIds = isGuest ? getCompletedOpeningIds(user) : [];

  // Only show full-page login immediately if joining a specific multiplayer room invite link
  if (isGuest && initialRoomCode) {
    return <AuthGate onAuthenticated={handleAuthenticated} inviteRoomCode={initialRoomCode} />;
  }

  // First-time user Welcome & Assessment Onboarding (allow manual retake anytime; visitors jump straight into the app or retake from Learn)
  if ((!isGuest && !user.onboarding && !initialRoomCode) || showRetakeOnboarding) {
    return (
      <OnboardingFlow
        preferences={user.preferences}
        initialState={user.onboarding}
        onStartTutorial={(nextOnboarding) => {
          handleUpdateUser((prev) => ({ ...prev, onboarding: nextOnboarding }));
          setShowRetakeOnboarding(false);
          setActiveTab('learn');
        }}
        onSkipToDashboard={(nextOnboarding) => {
          handleUpdateUser((prev) => ({ ...prev, onboarding: nextOnboarding }));
          setShowRetakeOnboarding(false);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  const toggleTheme = () => {
    handleUpdateUser((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        themeMode: prev.preferences.themeMode === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  const siteName = siteConfig?.site?.siteName || 'Gambit Academy';
  const flags = siteConfig?.site?.featureFlags || {};
  const visiblePrimaryNav = PRIMARY_NAV.filter((item) => flags[item.id] !== false);
  const activeAnnouncements = (siteConfig?.announcements || []).filter(
    (a) => !dismissedAnnouncements.includes(a.id)
  );

  // Enforce Maintenance Mode / Emergency Lockdown for non-admins (admins always bypass)
  if (
    activeTab !== 'admin' &&
    user.role !== 'admin' &&
    (siteConfig?.site?.emergencyLockdown || siteConfig?.site?.maintenanceMode)
  ) {
    const isLockdown = Boolean(siteConfig?.site?.emergencyLockdown);
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-[#101827]">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xl dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/15">
            <AlertTriangle className="h-6 w-6 text-amber-600 dark:text-[#E5B85C]" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
            {isLockdown ? 'Platform Temporarily Restricted' : `${siteName} Maintenance`}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-[#AAB7C9]">
            {isLockdown
              ? 'Access is temporarily paused while administrators complete a security review.'
              : siteConfig?.site?.maintenanceMessage ||
                'We are making improvements to the chess academy. Please check back shortly.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadSiteConfig()}
              className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]"
            >
              Check Status
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === 'admin') {
    return (
      <AppearanceProvider preferences={user.preferences} subscription={user.subscription} role={user.role}>
        <AdminView
          user={user}
          onRefreshOpenings={loadOpenings}
          onRefreshSiteConfig={() => void loadSiteConfig()}
          onReplaceUser={(nextUser) => setUser(nextUser)}
          onOwnPointsChanged={(summary, pointsBalance) => {
            handlePointsUpdated(summary);
            void saveCloudUserProfile(user, { pointsBalance, force: true }).catch(() => {});
          }}
          onExitAdmin={() => {
            void loadSiteConfig();
            navigate('dashboard');
          }}
          onToggleTheme={toggleTheme}
        />
      </AppearanceProvider>
    );
  }

  return (
    <AppearanceProvider preferences={user.preferences} subscription={user.subscription} role={user.role}>
    <FeatureUnlockProvider
      userId={user.id}
      role={user.role}
      subscription={user.subscription}
      pointsHint={pointsSummary?.balance ?? null}
      isGuest={isGuest}
      onOpenCheckout={(plan = 'annual') => {
        if (isGuest) {
          setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
          return;
        }
        setCheckoutPlan(plan);
      }}
      onRequireAuth={(reason) => setAuthModalReason(reason)}
      onRefreshPoints={() => void refreshPoints()}
    >
    <div className="min-h-screen overflow-x-clip text-slate-900 transition-colors dark:text-[#F8FAFC]">
      {/* Single-Row Sticky Top Navigation with Responsive Dropdowns */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#101827]/95">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-2.5 sm:h-14 sm:gap-3 sm:px-6">
          {/* Left: Brand */}
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex min-w-0 shrink items-center gap-1.5 whitespace-nowrap text-left sm:shrink-0 sm:gap-2"
          >
            <Crown className="h-5 w-5 shrink-0 text-[#C6922B] dark:text-[#E5B85C]" />
            <span className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-[#F8FAFC]">
              {siteName}
            </span>
          </button>

          {/* Center: Primary Navigation (Responsive Overflow + More Dropdown) */}
          <nav className="hidden items-center gap-0.5 md:flex lg:gap-1">
            {PRIMARY_NAV.slice(0, 5).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition lg:px-2.5 ${
                  activeTab === id
                    ? 'bg-[#E5B85C] text-[#101827]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#182235] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}

            {/* More Navigation Dropdown */}
            <div className="relative group">
              <button
                type="button"
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold transition lg:px-2.5 ${
                  PRIMARY_NAV.slice(5).some((i) => i.id === activeTab)
                    ? 'bg-[#E5B85C] text-[#101827]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:bg-[#182235] dark:hover:text-white'
                }`}
              >
                <span>More</span>
                <span className="text-[10px]">▼</span>
              </button>
              <div className="absolute left-0 top-full mt-1 hidden w-44 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg group-hover:block dark:border-slate-800 dark:bg-[#182235]">
                {PRIMARY_NAV.slice(5).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-left transition ${
                      activeTab === id
                        ? 'bg-[#E5B85C]/20 text-[#B7821B] dark:text-[#E5B85C]'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </nav>

          {/* Right: Compact Utility Actions & Profile Dropdown */}
          <div className="flex shrink-0 items-center gap-1 whitespace-nowrap sm:gap-2">
            {isGuest ? (
              <button
                type="button"
                onClick={() =>
                  setAuthModalReason(
                    'Sign in with Google, iCloud, or email to save your progress and unlock the full academy.'
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#E5B85C] px-2.5 py-1.5 text-[11px] font-bold text-[#101827] transition hover:bg-[#d9ab4f] sm:gap-1.5 sm:px-3 sm:text-xs"
              >
                <span>Sign In</span>
                <span className="hidden sm:inline">({guestCompletedIds.length}/{FREE_GUEST_OPENING_LIMIT})</span>
              </button>
            ) : (
              <span className="hidden items-center gap-1.5 font-mono text-xs font-semibold text-slate-700 tabular-nums sm:inline-flex dark:text-[#E5B85C]">
                <Flame className="h-3.5 w-3.5 text-[#E5B85C]" />
                {user.streakDays}d · {user.xp} XP
                {pointsSummary && (
                  <>
                    <span className="text-slate-400">·</span>
                    <Coins className="h-3.5 w-3.5 text-[#E5B85C]" />
                    {pointsSummary.balance}
                  </>
                )}
              </span>
            )}

            <HeaderThemeButton />
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 sm:min-h-0 sm:min-w-0 dark:text-[#AAB7C9] dark:hover:bg-[#182235]"
              aria-label="Toggle color theme"
            >
              {user.preferences.themeMode === 'dark' ? (
                <Sun className="h-4 w-4 text-[#E5B85C]" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {/* Profile & Settings Dropdown */}
            <div className="relative group">
              <button
                type="button"
                className={`inline-flex items-center gap-1 rounded-lg p-1.5 transition ${
                  ['stats', 'admin', 'settings'].includes(activeTab)
                    ? 'bg-[#E5B85C]/20 text-[#B7821B] dark:text-[#E5B85C]'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#182235]'
                }`}
                aria-label="User menu"
              >
                <Settings className="h-4 w-4" />
              </button>
              <div className="absolute right-0 top-full mt-1 hidden w-48 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg group-hover:block dark:border-slate-800 dark:bg-[#182235]">
                <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{user.name}</p>
                  <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">{user.email || 'Guest Player'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('stats')}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 text-left dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white"
                >
                  <BarChart3 className="h-4 w-4 text-sky-500" />
                  <span>Statistics</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('admin')}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 text-left dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white"
                >
                  <ShieldCheck className="h-4 w-4 text-[#C6922B] dark:text-[#E5B85C]" />
                  <span>Admin Console</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('settings')}
                  className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 text-left dark:text-[#AAB7C9] dark:hover:bg-[#202D42] dark:hover:text-white"
                >
                  <Settings className="h-4 w-4 text-slate-400" />
                  <span>Settings & Profile</span>
                </button>
              </div>
            </div>

            {/* Mobile Menu Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 md:hidden dark:text-[#AAB7C9] dark:hover:bg-[#182235]"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-slate-200 bg-white px-3 py-3 shadow-xl md:hidden dark:border-slate-800 dark:bg-[#182235]">
            <div className="grid grid-cols-2 gap-2">
              {[
                ...PRIMARY_NAV,
                { id: 'stats' as NavTab, label: 'Statistics', icon: BarChart3 },
                { id: 'admin' as NavTab, label: 'Admin', icon: ShieldCheck },
                { id: 'settings' as NavTab, label: 'Settings', icon: Settings },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    navigate(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                    activeTab === id
                      ? 'bg-[#E5B85C] text-[#101827]'
                      : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-[#101827]/60 dark:text-[#AAB7C9] dark:hover:bg-[#202D42]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Live Site Announcement Banners */}
      {activeAnnouncements.length > 0 && (
        <div className="space-y-0">
          {activeAnnouncements.map((a) => (
            <div
              key={a.id}
              className={`border-b px-4 py-2 text-xs ${
                a.severity === 'critical'
                  ? 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-200'
                  : a.severity === 'warning'
                    ? 'border-amber-500/30 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : a.severity === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : 'border-[#E5B85C]/30 bg-[#E5B85C]/10 text-slate-800 dark:text-[#F8FAFC]'
              }`}
            >
              <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
                <p className="flex items-center gap-2">
                  <Megaphone className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    <strong className="font-bold">{a.title}:</strong> {a.message}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => setDismissedAnnouncements((prev) => [...prev, a.id])}
                  className="rounded p-0.5 opacity-70 hover:opacity-100"
                  aria-label="Dismiss announcement"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Guest-to-Account Theme Sync Offer */}
      {guestThemeSyncOffer && !isGuest && (
        <div className="border-b border-pink-300/60 bg-gradient-to-r from-pink-50 via-violet-50 to-sky-50 px-4 py-2 text-xs dark:border-pink-500/30 dark:from-[#261C45] dark:via-[#1F1B42] dark:to-[#18294A]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <p className="font-medium text-slate-800 dark:text-[#F8FAFC]">
              Want to apply the chessboard theme you picked as a guest to your account?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  handleUpdateUser((prev) => ({
                    ...prev,
                    preferences: {
                      ...prev.preferences,
                      appearanceMode: guestThemeSyncOffer.appearanceMode ?? prev.preferences.appearanceMode,
                      cartoonPresetId: guestThemeSyncOffer.cartoonPresetId ?? prev.preferences.cartoonPresetId,
                      boardTheme: (guestThemeSyncOffer.boardTheme as AcademyUser['preferences']['boardTheme']) ?? prev.preferences.boardTheme,
                      pieceStyle: (guestThemeSyncOffer.pieceStyle as AcademyUser['preferences']['pieceStyle']) ?? prev.preferences.pieceStyle,
                      reducedEffects: guestThemeSyncOffer.reducedEffects ?? prev.preferences.reducedEffects,
                      enableAnimations: guestThemeSyncOffer.enableAnimations ?? prev.preferences.enableAnimations,
                    },
                  }));
                  setGuestThemeSyncOffer(null);
                  setPointsToast('Board theme synced to your account!');
                  window.setTimeout(() => setPointsToast(null), 3500);
                }}
                className="rounded-lg bg-pink-500 px-3 py-1 font-bold text-white hover:bg-pink-400"
              >
                Save to Account
              </button>
              <button
                type="button"
                onClick={() => setGuestThemeSyncOffer(null)}
                className="rounded-lg border border-slate-300 px-3 py-1 font-semibold text-slate-600 dark:border-slate-600 dark:text-[#AAB7C9]"
              >
                Keep Current
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Level-Up Celebration Banner */}
      {levelUpBanner && (
        <div className="animate-levelup fixed inset-x-3 bottom-20 z-50 flex items-center gap-3 rounded-3xl border-2 border-amber-300 bg-gradient-to-r from-[#1E1B42] via-[#312E81] to-[#701A75] px-4 py-3 text-[#F8FAFC] shadow-2xl sm:inset-x-auto sm:right-4 sm:px-5 sm:py-3.5 lg:bottom-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20">
            <Award className="h-6 w-6 text-amber-300" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">Level Up!</p>
            <p className="truncate text-sm font-extrabold">
              Level {levelUpBanner.level} · {levelUpBanner.title}
            </p>
          </div>
        </div>
      )}

      {/* Points Reward Toast */}
      {pointsToast && (
        <div className="animate-xp-toast fixed inset-x-3 bottom-20 z-50 flex items-center gap-2.5 rounded-2xl border border-[#E5B85C]/70 bg-[#182235] px-4 py-3 text-xs font-semibold text-[#F8FAFC] shadow-2xl sm:inset-x-auto sm:left-4 lg:bottom-4">
          <Coins className="h-4 w-4 shrink-0 text-[#E5B85C]" />
          <span className="truncate">{pointsToast}</span>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-2.5 py-2 sm:px-6 sm:py-6">
        <Suspense fallback={<FeatureSuspenseFallback tab={activeTab} />}>
          {activeTab === 'dashboard' && (
            <DashboardView
              user={user}
              openings={openings}
              onNavigate={navigate}
              onOpenCoach={(sub) => {
                setCoachSubTab(sub);
                navigate('coach');
              }}
            />
          )}
          {activeTab === 'hub' && (
            <LearningHubView
              user={user}
              isGuest={isGuest}
              onNavigate={(tab, opId) => navigate(tab, opId)}
              onRequireAuth={(reason) => setAuthModalReason(reason)}
              onOpenCheckout={() => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan('annual');
              }}
              onPointsChanged={(_balance, xp) => {
                if (typeof xp === 'number') {
                  setUser((prev) => (prev ? { ...prev, xp } : prev));
                }
                void refreshPoints();
              }}
            />
          )}
          {activeTab === 'adventure' && (
            <AdventureView
              user={user}
              isGuest={isGuest}
              onRequireAuth={(reason) => setAuthModalReason(reason)}
              onOpenCheckout={() => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan('annual');
              }}
              onPointsUpdated={(_newBal) => void refreshPoints()}
              onUserProgressUpdated={() => {
                void refreshPoints();
                if (!isGuest) {
                  void academyApi.restoreSession().then((res) => {
                    if (res.authenticated && res.user) setUser(res.user);
                  }).catch(() => undefined);
                }
              }}
              onToast={(msg) => {
                setPointsToast(msg);
                window.setTimeout(() => setPointsToast(null), 3500);
              }}
            />
          )}
          {activeTab === 'customization' && (
            <CustomizationView
              user={user}
              isGuest={isGuest}
              onRequireAuth={(reason) => setAuthModalReason(reason)}
              onOpenCheckout={() => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan('annual');
              }}
              onPointsUpdated={(_newBal) => void refreshPoints()}
              onToast={(msg) => {
                setPointsToast(msg);
                window.setTimeout(() => setPointsToast(null), 3500);
              }}
            />
          )}
          {activeTab === 'coach' && (
            <CoachAnalyzerView
              user={user}
              isGuest={isGuest}
              initialSubTab={coachSubTab}
              pendingAnalyze={pendingAnalyze}
              onClearPendingAnalyze={() => setPendingAnalyze(null)}
              onNavigate={(tab, opId) => navigate(tab, opId)}
              onRequireAuth={(reason) => setAuthModalReason(reason)}
              onOpenCheckout={() => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan('annual');
              }}
              onPointsChanged={(_balance, xp) => {
                if (typeof xp === 'number') {
                  setUser((prev) => (prev ? { ...prev, xp } : prev));
                }
                void refreshPoints();
              }}
            />
          )}
          {activeTab === 'learn' && (
            <BeginnerAcademyView
              user={user}
              onUpdateOnboarding={(nextOnboarding, xpGain = 0) =>
                handleUpdateUser((prev) => ({ ...prev, onboarding: nextOnboarding }), xpGain)
              }
              onRetakeAssessment={() => setShowRetakeOnboarding(true)}
              onNavigate={navigate}
              onEarnPoints={(ruleId, refKey, desc) => void handleEarnPoints(ruleId, refKey, desc)}
            />
          )}
          {activeTab === 'openings' && (
            <OpeningsView
              user={user}
              openings={openings}
              initialOpeningId={selectedOpeningId}
              pointsSummary={pointsSummary}
              isGuest={isGuest}
              guestCompletedIds={guestCompletedIds}
              guestLimit={FREE_GUEST_OPENING_LIMIT}
              continuationEnabled={siteConfig?.trainingConfig?.openingContinuationEnabled ?? true}
              onContinuePlaying={(ctx) => {
                setPendingContinuation(ctx);
                navigate('play');
              }}
              onRequireAuth={(reason) => setAuthModalReason(reason)}
              onPointsUpdated={handlePointsUpdated}
              onEarnPoints={(ruleId, refKey, desc) => void handleEarnPoints(ruleId, refKey, desc)}
              onUpdateUser={handleUpdateUser}
              onOpenSettings={() => navigate('settings')}
              onOpenCheckout={(plan = 'annual') => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan(plan);
              }}
            />
          )}
          {activeTab === 'play' && (
            <PlaySimView
              user={user}
              openings={openings}
              initialContinuation={pendingContinuation}
              onClearContinuation={() => setPendingContinuation(null)}
              onNavigate={navigate}
              onOpenDeepAnalyzer={(payload) => {
                setPendingAnalyze(payload);
                setCoachSubTab('analyzer');
                navigate('coach');
              }}
              trainingConfig={siteConfig?.trainingConfig}
              onUpdateUser={handleUpdateUser}
            />
          )}
          {activeTab === 'rooms' && (
            <RoomsView
              user={user}
              initialRoomCode={initialRoomCode}
              onClearInitialRoomCode={() => setInitialRoomCode(null)}
              onUpdateUser={handleUpdateUser}
              onReplaceUser={(nextUser) => setUser(nextUser)}
            />
          )}
          {activeTab === 'train' && (
            <TrainerView
              user={user}
              openings={openings}
              trainingConfig={siteConfig?.trainingConfig}
              onUpdateUser={handleUpdateUser}
              onOpenOpening={(id) => navigate('openings', id)}
            />
          )}
          {activeTab === 'explorer' && (
            <ExplorerView
              user={user}
              openings={openings}
              onOpenOpening={(id) => navigate('openings', id)}
            />
          )}
          {activeTab === 'compete' && (
            <CompeteView
              user={user}
              openings={openings}
              isGuest={isGuest}
              onRequireAuth={(reason) => setAuthModalReason(reason)}
              onOpenCheckout={() => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan('annual');
              }}
              onPointsUpdated={() => void refreshPoints()}
              onToast={(msg) => {
                setPointsToast(msg);
                window.setTimeout(() => setPointsToast(null), 3500);
              }}
            />
          )}
          {activeTab === 'stats' && (
            <StatsView
              user={user}
              openings={openings}
              onReplaceUser={(nextUser) => setUser(nextUser)}
              onOpenWeeklyReport={() => {
                setCoachSubTab('reports');
                navigate('coach');
              }}
            />
          )}
          {activeTab === 'settings' && (
            <ProfileSettingsView
              user={user}
              onUpdateUser={(updater) => handleUpdateUser(updater)}
              onReplaceUser={(nextUser) => setUser(nextUser)}
              onOpenCheckout={(plan) => {
                if (isGuest) {
                  setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
                  return;
                }
                setCheckoutPlan(plan);
              }}
              onSignOut={handleSignOut}
            />
          )}
        </Suspense>
      </main>

      {checkoutPlan && (
        <CheckoutScreen
          user={user}
          initialPlan={checkoutPlan}
          isGuest={isGuest}
          onRequireAuth={(reason) => {
            setCheckoutPlan(null);
            setAuthModalReason(reason);
          }}
          onSuccess={(updatedUser) => {
            setUser(updatedUser);
            void refreshPoints();
          }}
          onGoToOpenings={() => navigate('openings')}
          onClose={() => setCheckoutPlan(null)}
        />
      )}

      <footer className="border-t border-slate-200 bg-white/50 pt-6 pb-24 text-xs text-slate-500 lg:pb-6 dark:border-slate-800 dark:bg-[#0D1422] dark:text-[#AAB7C9]">
        <div className="mx-auto max-w-7xl space-y-4 px-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <nav aria-label="Academy sections" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {[
                { href: '/learn', tab: 'learn', label: 'Beginner Academy' },
                { href: '/openings', tab: 'openings', label: 'Openings' },
                { href: '/play', tab: 'play', label: 'Practice Arena' },
                { href: '/train', tab: 'train', label: 'Tactics & Endgames' },
                { href: '/explorer', tab: 'explorer', label: 'Explorer' },
                { href: '/compete', tab: 'compete', label: 'Leaderboards' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(link.tab);
                  }}
                  className="font-medium transition hover:text-amber-600 dark:hover:text-[#E5B85C]"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <span className="text-[11px] text-slate-400">
              {siteConfig?.site?.footerText || `${siteName} — Learn chess openings step by step.`}
            </span>
          </div>
          {openings.length > 0 && (
            <nav aria-label="Popular chess openings" className="flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-200/70 pt-3 text-[11px] dark:border-slate-800/80">
              {openings.slice(0, 10).map((op) => (
                <a
                  key={op.id}
                  href={`/openings/${encodeURIComponent(op.id)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('openings', op.id);
                  }}
                  className="text-slate-500 transition hover:text-amber-600 dark:text-[#8E9DB5] dark:hover:text-[#E5B85C]"
                >
                  {op.name} ({op.eco})
                </a>
              ))}
            </nav>
          )}
        </div>
      </footer>

      {authModalReason && (
        <AuthGate
          overlay
          onAuthenticated={handleAuthenticated}
          title={guestCompletedIds.length >= FREE_GUEST_OPENING_LIMIT ? 'Sign In to Continue' : 'Sign In to Gambit Academy'}
          subtitle={authModalReason}
          onClose={() => setAuthModalReason(null)}
        />
      )}
      <AppearanceThemeModal
        preferences={user.preferences}
        subscription={user.subscription}
        role={user.role}
        onUpdatePreferences={(patch) => {
          handleUpdateUser((prev) => ({
            ...prev,
            preferences: { ...prev.preferences, ...patch },
          }));
        }}
        onUpgradeClick={() => {
          if (isGuest) {
            setAuthModalReason('Sign in with Google, iCloud, or email before upgrading to Gambit Pro.');
            return;
          }
          setCheckoutPlan('annual');
        }}
      />
      {/* Fixed Thumb-Friendly Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-[#101827]/95"
      >
        <div className="grid grid-cols-5">
          {[
            { id: 'dashboard' as NavTab, label: 'Home', icon: LayoutDashboard },
            { id: 'hub' as NavTab, label: 'Daily', icon: Puzzle },
            { id: 'openings' as NavTab, label: 'Openings', icon: BookOpen },
            { id: 'play' as NavTab, label: 'Play', icon: Play },
            { id: 'train' as NavTab, label: 'Train', icon: Target },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition ${
                  active
                    ? 'text-pink-600 dark:text-[#E5B85C]'
                    : 'text-slate-500 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-white'
                }`}
              >
                <span
                  className={`flex h-6 w-9 items-center justify-center rounded-xl transition ${
                    active ? 'bg-pink-500/15 dark:bg-[#E5B85C]/20' : ''
                  }`}
                >
                  <Icon className="h-[17px] w-[17px]" />
                </span>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
    </FeatureUnlockProvider>
    </AppearanceProvider>
  );
}
