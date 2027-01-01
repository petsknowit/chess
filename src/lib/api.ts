import type {
  AcademyUser,
  AdminRevenueMetrics,
  AdminUserRow,
  AiCoachSettings,
  AppearancePlatformConfig,
  AuditLogEntry,
  BoardThemeDef,
  CouponDef,
  EndgameAiDifficulty,
  EndgameBriefing,
  EndgameDifficultyRank,
  EndgamePostGameNotes,
  EndgameStarRules,
  EngineSettings,
  FreeAllowanceConfig,
  FriendChallenge,
  GameRoomState,
  LeaderboardEntry,
  OnboardingSettings,
  Opening,
  OpeningAllowanceSummary,
  OpeningBreakdown,
  OpeningDifficulty,
  PointRule,
  PointsSummary,
  RbacRole,
  RoomColorChoice,
  RoomSummary,
  SovereignAnalysisAccessInfo,
  SovereignAnalysisConfig,
  SubscriptionPlanDef,
  TimeControlId,
  TutorialLesson,
  AdventureChallengeTemplate,
  AdventureConfigSnapshot,
  AdventureCustomAchievement,
  AdventureDiagnosticIssue,
  AdventureEvent,
  AdventureNotificationTemplate,
  AdventureStarRulesOverride,
  AdventureVisualAsset,
  AdventureWorldVisualConfig,
  GlobalAdventureSettings,
} from '../chess/types.ts';

let token: string | null = null;

export function setAcademyToken(t: string | null): void {
  token = t;
}

export function getAcademyToken(): string | null {
  return token;
}

async function req<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export const academyApi = {
  getAuthProviders: () =>
    req<{
      google: boolean;
      apple: boolean;
      googleMode: 'firebase' | 'oauth' | 'none';
      appleMode: 'oauth' | 'firebase' | 'none';
    }>('/api/auth/providers'),
  getOAuthUrl: (provider: 'google' | 'apple') =>
    req<{ url: string }>(`/api/auth/${provider}/url`),
  loginWithFirebase: (idToken: string) =>
    req<{ token: string; user: AcademyUser }>('/api/auth/firebase', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  restoreSession: () =>
    req<{ authenticated: true; token: string; user: AcademyUser } | { authenticated: false }>(
      '/api/auth/session'
    ),
  login: (email: string, password: string) =>
    req<{ token: string; user: AcademyUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: { name: string; email: string; password: string; referralCode?: string }) =>
    req<{ token: string; user: AcademyUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => req<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getRooms: () => req<{ rooms: RoomSummary[] }>('/api/rooms'),
  getRoom: (code: string) => req<{ room: GameRoomState }>(`/api/rooms/${encodeURIComponent(code)}`),
  createRoom: (payload: {
    name?: string;
    colorChoice: RoomColorChoice;
    timeControl: TimeControlId;
    isPrivate: boolean;
    clientId?: string;
  }) =>
    req<{ room: GameRoomState }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  joinRoom: (code: string, clientId?: string) =>
    req<{
      room: GameRoomState;
      seat: 'w' | 'b' | 'spectator';
      switchedSession?: { token: string; user: AcademyUser };
    }>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: JSON.stringify({ clientId }),
    }),
  deleteRoom: (code: string) =>
    req<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  saveState: (user: AcademyUser) =>
    req<{ user: AcademyUser }>('/api/me/state', {
      method: 'PUT',
      body: JSON.stringify({ user }),
    }),
  changeSubscription: (plan: 'free' | 'monthly' | 'annual', couponCode?: string) =>
    req<{ user: AcademyUser }>('/api/subscription/change', {
      method: 'POST',
      body: JSON.stringify({ plan, couponCode }),
    }),
  validateCoupon: (code: string) =>
    req<{ valid: boolean; code: string; discountPct: number }>('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  getOpenings: (all = false) => req<{ openings: Opening[] }>(`/api/openings${all ? '?all=true' : ''}`),
  getLeaderboards: () => req<{ entries: LeaderboardEntry[] }>('/api/leaderboards'),
  getChallenges: () => req<{ challenges: FriendChallenge[] }>('/api/challenges'),
  createChallenge: (payload: {
    openingId: string;
    openingName: string;
    mode: FriendChallenge['mode'];
    targetScore: number;
  }) =>
    req<{ challenge: FriendChallenge }>('/api/challenges', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  askCoach: (
    payload: {
      question: string;
      fen: string;
      moves: string[];
      openingName?: string;
      evalCp?: number;
      bestMove?: string | null;
      legalMoves: string[];
      history?: { role: 'user' | 'assistant'; content: string }[];
    },
    signal?: AbortSignal
  ) =>
    req<{ answer: string; source: 'gemini' }>('/api/coach', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  // Points & Unlocks & Tutorials
  getPointsSummary: () => req<{ summary: PointsSummary }>('/api/points/summary'),
  earnPoints: (payload: { ruleId: string; referenceKey?: string; description?: string }) =>
    req<{ awarded: boolean; pointsAwarded: number; reason?: string | null; summary: PointsSummary }>(
      '/api/points/earn',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  unlockOpening: (openingId: string) =>
    req<{ ok: boolean; opening: Opening; spent: number; summary: PointsSummary }>(
      `/api/openings/${encodeURIComponent(openingId)}/unlock`,
      { method: 'POST' }
    ),
  getOpeningEntitlements: () =>
    req<{ summary: OpeningAllowanceSummary }>('/api/openings/entitlements'),
  selectOpening: (openingId: string, isReplay = false) =>
    req<{
      ok: boolean;
      alreadySelected: boolean;
      newlySelected: boolean;
      summary: OpeningAllowanceSummary;
    }>(`/api/openings/${encodeURIComponent(openingId)}/select`, {
      method: 'POST',
      body: JSON.stringify({ isReplay }),
    }),
  recordOpeningReplay: (openingId: string, completed = false) =>
    req<{ ok: boolean; summary: OpeningAllowanceSummary }>(
      `/api/openings/${encodeURIComponent(openingId)}/record-replay`,
      { method: 'POST', body: JSON.stringify({ completed }) }
    ),
  adminOpeningAllowanceOverview: () =>
    req<{
      config: FreeAllowanceConfig;
      totals: { totalEntitlements: number; totalSessions: number; totalReplays: number; uncertainCount: number };
      byDifficulty: { difficulty: string; c: number }[];
      uncertainRows: { id: string; user_id: string; opening_id: string; difficulty: string; access_source: string; first_accessed_at: string }[];
      users: {
        id: string;
        name: string;
        email: string;
        isPremium: boolean;
        beginnerUsed: number;
        intermediateUsed: number;
        advancedUsed: number;
        totalUnique: number;
        totalReplays: number;
      }[];
    }>('/api/admin/opening-allowance/overview'),
  adminUpdateFreeAllowanceConfig: (config: FreeAllowanceConfig) =>
    req<{ ok: boolean; config: FreeAllowanceConfig }>('/api/admin/opening-allowance/config', {
      method: 'PATCH',
      body: JSON.stringify(config),
    }),
  adminCorrectUserEntitlement: (
    userId: string,
    payload: {
      openingId: string;
      action: 'upsert' | 'remove';
      difficulty?: OpeningDifficulty;
      accessSource?: 'free_allowance' | 'points' | 'admin' | 'subscription';
    }
  ) =>
    req<{ ok: boolean; summary: OpeningAllowanceSummary }>(
      `/api/admin/opening-allowance/user/${encodeURIComponent(userId)}/correct`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  adminReclassifyOpening: (openingId: string, difficulty: OpeningDifficulty, syncExistingEntitlements = true) =>
    req<{ ok: boolean; opening: Opening }>('/api/admin/opening-allowance/reclassify-opening', {
      method: 'POST',
      body: JSON.stringify({ openingId, difficulty, syncExistingEntitlements }),
    }),
  getTutorials: () =>
    req<{ tutorials: TutorialLesson[]; completedIds: string[]; dailyBonusClaimedToday?: boolean }>('/api/tutorials'),
  completeTutorial: (id: string, answer: string) =>
    req<{ ok: boolean; awarded: boolean; pointsAwarded: number; summary: PointsSummary }>(
      `/api/tutorials/${encodeURIComponent(id)}/complete`,
      { method: 'POST', body: JSON.stringify({ answer }) }
    ),
  claimTutorialPracticeBonus: (payload: { drillsCompleted: number; accuracyPct: number; mode: 'mix' | 'speedrun' }) =>
    req<{ ok: boolean; awarded: boolean; pointsAwarded: number; dailyBonusClaimedToday: boolean; summary: PointsSummary }>(
      '/api/tutorials/practice-bonus',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Admin: Permissions & Overview
  adminMyPermissions: () =>
    req<{ roleId: string; permissions: string[]; allPermissions: string[] }>('/api/admin/my-permissions'),
  adminDashboard: () =>
    req<{
      stats: {
        totalUsers: number;
        premiumUsers: number;
        freeUsers: number;
        dau: number;
        wau: number;
        mau: number;
        activeSessions: number;
        activeRooms: number;
        tutorialsCompleted: number;
        totalGames: number;
        avgProgressPct: number;
        mrrCents: number;
        retention7dPct: number;
      };
      recentRegistrations: AdminUserRow[];
      recentAudit: AuditLogEntry[];
      systemHealth: {
        database: string;
        websocketRooms: number;
        aiCoachConfigured: boolean;
        aiCoachEnabled: boolean;
      };
    }>('/api/admin/dashboard'),
  adminOverview: () =>
    req<{
      openings: Opening[];
      users: { id: string; name: string; email: string; role: string; xp: number; streak_days: number; openings_mastered: number }[];
    }>('/api/admin/overview'),

  // Admin: Business & Revenue Dashboard
  adminRevenue: (range: '30d' | '90d' | 'all' = '30d') =>
    req<{ metrics: AdminRevenueMetrics }>(`/api/admin/revenue?range=${range}`),

  // Admin: Users & RBAC
  adminUsers: (params?: { q?: string; status?: string; tier?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.status) qs.set('status', params.status);
    if (params?.tier) qs.set('tier', params.tier);
    return req<{ users: AdminUserRow[] }>(`/api/admin/users${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  adminUserDetail: (id: string) =>
    req<{
      user: AdminUserRow;
      state: AcademyUser | null;
      points: PointsSummary;
      billing: Record<string, unknown>[];
    }>(`/api/admin/users/${encodeURIComponent(id)}`),
  adminUpdateUser: (id: string, payload: Record<string, unknown>) =>
    req<{ user: AdminUserRow | null }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminAdjustUserPoints: (id: string, amount: number, reason: string) =>
    req<{ ok: boolean; pointsBalance: number; summary: PointsSummary }>(
      `/api/admin/users/${encodeURIComponent(id)}/points`,
      { method: 'POST', body: JSON.stringify({ amount, reason }) }
    ),
  adminUserOpeningAccess: (id: string, openingId: string, action: 'grant' | 'revoke') =>
    req<{ ok: boolean; summary: PointsSummary }>(
      `/api/admin/users/${encodeURIComponent(id)}/unlock-opening`,
      { method: 'POST', body: JSON.stringify({ openingId, action }) }
    ),
  adminBulkUsers: (userIds: string[], action: string) =>
    req<{ ok: boolean; updated: number }>('/api/admin/users/bulk', {
      method: 'POST',
      body: JSON.stringify({ userIds, action }),
    }),
  adminDeleteUser: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminRoles: () => req<{ roles: RbacRole[]; allPermissions: string[] }>('/api/admin/roles'),
  adminCreateRole: (payload: { name: string; description: string; permissions: string[] }) =>
    req<{ role: RbacRole }>('/api/admin/roles', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateRole: (id: string, permissions: string[]) =>
    req<{ ok: boolean }>(`/api/admin/roles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ permissions }),
    }),

  // Admin: Point Rules & Opening Config
  adminPointRules: () => req<{ rules: PointRule[] }>('/api/admin/point-rules'),
  adminUpdatePointRule: (id: string, payload: Partial<PointRule>) =>
    req<{ rule: PointRule }>(`/api/admin/point-rules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminCreateOpening: (payload: {
    name: string;
    eco: string;
    side: 'White' | 'Black';
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    summary: string;
    published: boolean;
    variationName: string;
    movesCsv: string;
    explanation: string;
  }) =>
    req<{ opening: Opening }>('/api/admin/openings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminConfigOpening: (id: string, payload: Partial<Opening>) =>
    req<{ opening: Opening }>(`/api/admin/openings/${encodeURIComponent(id)}/config`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminTogglePublish: (id: string, published: boolean) =>
    req<{ opening: Opening }>(`/api/admin/openings/${encodeURIComponent(id)}/publish`, {
      method: 'PATCH',
      body: JSON.stringify({ published }),
    }),
  adminDeleteOpening: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/openings/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Admin: Tutorials
  adminTutorials: () => req<{ tutorials: TutorialLesson[] }>('/api/admin/tutorials'),
  adminCreateTutorial: (payload: Omit<TutorialLesson, 'id' | 'updatedAt'>) =>
    req<{ tutorial: TutorialLesson }>('/api/admin/tutorials', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateTutorial: (id: string, payload: Partial<TutorialLesson>) =>
    req<{ tutorial: TutorialLesson }>(`/api/admin/tutorials/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDuplicateTutorial: (id: string) =>
    req<{ tutorial: TutorialLesson }>(`/api/admin/tutorials/${encodeURIComponent(id)}/duplicate`, { method: 'POST' }),
  adminDeleteTutorial: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/tutorials/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Admin: Settings, AI Test, Billing, Audit
  adminSettings: () =>
    req<{
      aiCoach: AiCoachSettings;
      engine: EngineSettings;
      onboarding: OnboardingSettings;
      aiCoachKeyConfigured: boolean;
    }>('/api/admin/settings'),
  adminSaveSettings: (section: 'ai_coach' | 'engine' | 'onboarding', payload: Record<string, unknown>) =>
    req<Record<string, unknown>>(`/api/admin/settings/${section}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminTestAiCoach: () =>
    req<{ ok: boolean; sample?: string; error?: string }>('/api/admin/ai-coach/test', { method: 'POST' }),
  adminBilling: () => req<{ plans: SubscriptionPlanDef[]; coupons: CouponDef[] }>('/api/admin/billing'),
  adminUpdatePlan: (id: string, payload: Partial<SubscriptionPlanDef>) =>
    req<{ ok: boolean }>(`/api/admin/plans/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminCreateCoupon: (payload: { code: string; discountPct: number; maxUses: number; expiresAt?: string | null }) =>
    req<{ coupon: CouponDef }>('/api/admin/coupons', { method: 'POST', body: JSON.stringify(payload) }),
  adminToggleCoupon: (code: string, active: boolean) =>
    req<{ ok: boolean }>(`/api/admin/coupons/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  adminLogBillingEvent: (payload: {
    userId: string;
    eventType: string;
    amountCents: number;
    planId?: string | null;
    openingId?: string | null;
    referralCode?: string | null;
  }) => req<{ ok: boolean; id: string }>('/api/admin/billing/events', { method: 'POST', body: JSON.stringify(payload) }),
  adminAuditLog: () => req<{ entries: AuditLogEntry[] }>('/api/admin/audit-log'),

  // Public Live Config, Announcements & Community Reports
  getPublicConfig: () =>
    req<{
      site: {
        siteName?: string;
        tagline?: string;
        logoUrl?: string;
        primaryAccent?: string;
        footerText?: string;
        registrationEnabled?: boolean;
        maintenanceMode?: boolean;
        maintenanceMessage?: string;
        emergencyLockdown?: boolean;
        featureFlags?: Record<string, boolean>;
      };
      seo: { metaTitle: string; metaDescription: string; canonicalUrl: string; ogImageUrl: string };
      announcements: {
        id: string;
        title: string;
        message: string;
        severity: string;
        starts_at: string | null;
        expires_at: string | null;
      }[];
      trainingConfig?: {
        gameModes: {
          ai_play: boolean;
          local_2p: boolean;
          online_multiplayer: boolean;
          free_play: boolean;
          middlegame: boolean;
          endgame: boolean;
          analysis: boolean;
        };
        engineMaxDifficulty: 'beginner' | 'easy' | 'intermediate' | 'advanced' | 'expert';
        engineThinkingDepth: number;
        analysisEnabled: boolean;
        openingContinuationEnabled: boolean;
        premiumAnalysisOnly: boolean;
      };
    }>('/api/public/config'),
  submitCommunityReport: (payload: {
    kind: 'comment' | 'discussion' | 'guide' | 'report';
    targetRef?: string;
    body: string;
    reportReason?: string;
  }) => req<{ id: string; status: string }>('/api/community/report', { method: 'POST', body: JSON.stringify(payload) }),

  // Master Admin Overview, Widgets & Global Search
  adminMasterOverview: () =>
    req<{
      stats: {
        totalUsers: number;
        activeToday: number;
        activeWeek: number;
        activeMonth: number;
        newRegs7d: number;
        totalOpenings: number;
        totalLessons: number;
        totalPuzzles: number;
        totalGamesLib: number;
        pendingApprovals: number;
        reportedItems: number;
        failedLogins24h: number;
        totalBackups: number;
        missingMeta: number;
        indexedPages: number;
      };
      popularOpenings: { id: string; name: string; eco: string; premium: boolean; unlocks: number }[];
      topTutorials: { id: string; title: string; category: string; difficulty: string; published: boolean; completions: number }[];
      widgets: Record<string, boolean>;
      siteStatus: { maintenanceMode: boolean; emergencyLockdown: boolean; registrationEnabled: boolean };
    }>('/api/admin/master-overview'),
  adminSaveWidgets: (widgets: Record<string, boolean>) =>
    req<{ widgets: Record<string, boolean> }>('/api/admin/dashboard-widgets', {
      method: 'PUT',
      body: JSON.stringify({ widgets }),
    }),
  adminGlobalSearch: (q: string) =>
    req<{ results: { type: string; id: string; title: string; subtitle: string; tab: string }[] }>(
      `/api/admin/global-search?q=${encodeURIComponent(q)}`
    ),

  // Chess Puzzles
  adminPuzzles: () => req<{ puzzles: Record<string, unknown>[] }>('/api/admin/puzzles'),
  adminCreatePuzzle: (payload: {
    title: string;
    theme: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    fen: string;
    solutionSan: string;
    hint?: string;
    explanation?: string;
    active?: boolean;
  }) => req<{ id: string }>('/api/admin/puzzles', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdatePuzzle: (id: string, payload: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/puzzles/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminSetDailyPuzzle: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/puzzles/${encodeURIComponent(id)}/set-daily`, { method: 'POST' }),
  adminRandomizeDailyPuzzle: () =>
    req<{ ok: boolean; puzzle: { id: string; title: string } }>('/api/admin/puzzles/randomize-daily', {
      method: 'POST',
    }),
  adminDeletePuzzle: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/puzzles/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Game Library (PGN)
  adminGames: () => req<{ games: Record<string, unknown>[] }>('/api/admin/games'),
  adminCreateGame: (payload: {
    title: string;
    whitePlayer: string;
    blackPlayer: string;
    event?: string;
    year?: number;
    result?: string;
    openingEco?: string;
    pgn: string;
    notes?: string;
    featured?: boolean;
    accessTier?: 'free' | 'premium';
  }) => req<{ id: string }>('/api/admin/games', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateGame: (id: string, payload: { featured?: boolean; accessTier?: 'free' | 'premium'; notes?: string }) =>
    req<{ ok: boolean }>(`/api/admin/games/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteGame: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/games/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Community & Moderation
  adminModeration: () =>
    req<{
      items: Record<string, unknown>[];
      rules: Record<string, unknown>[];
      history: Record<string, unknown>[];
    }>('/api/admin/moderation'),
  adminUpdateModerationItem: (id: string, status: 'approved' | 'rejected' | 'flagged' | 'pending', notes?: string) =>
    req<{ ok: boolean }>(`/api/admin/moderation/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes }),
    }),
  adminCreateModerationRule: (pattern: string, action: 'flag' | 'reject') =>
    req<{ id: string }>('/api/admin/moderation/rules', {
      method: 'POST',
      body: JSON.stringify({ pattern, action }),
    }),
  adminDeleteModerationRule: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/moderation/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Announcements
  adminAnnouncements: () => req<{ announcements: Record<string, unknown>[] }>('/api/admin/announcements'),
  adminCreateAnnouncement: (payload: {
    title: string;
    message: string;
    severity: 'info' | 'success' | 'warning' | 'critical';
    active?: boolean;
    startsAt?: string | null;
    expiresAt?: string | null;
  }) => req<{ id: string }>('/api/admin/announcements', { method: 'POST', body: JSON.stringify(payload) }),
  adminToggleAnnouncement: (id: string, active: boolean) =>
    req<{ ok: boolean }>(`/api/admin/announcements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  adminDeleteAnnouncement: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // SEO Management
  adminSeo: () =>
    req<{
      seo: Record<string, unknown>;
      redirects: Record<string, unknown>[];
      issues: { id: string; name: string; issue: string }[];
    }>('/api/admin/seo'),
  adminSaveSeo: (payload: Record<string, unknown>) =>
    req<{ seo: Record<string, unknown> }>('/api/admin/seo', { method: 'PUT', body: JSON.stringify(payload) }),
  adminCreateRedirect: (fromPath: string, toPath: string, statusCode: '301' | '302' = '301') =>
    req<{ id: string }>('/api/admin/seo/redirects', {
      method: 'POST',
      body: JSON.stringify({ fromPath, toPath, statusCode }),
    }),
  adminDeleteRedirect: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/seo/redirects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Media Library
  adminMedia: () => req<{ assets: Record<string, unknown>[] }>('/api/admin/media'),
  adminCreateMedia: (payload: {
    name: string;
    kind: 'image' | 'diagram' | 'document';
    url: string;
    altText?: string;
    tags?: string;
  }) => req<{ id: string }>('/api/admin/media', { method: 'POST', body: JSON.stringify(payload) }),
  adminDeleteMedia: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/media/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Email Templates
  adminEmails: () => req<{ templates: Record<string, unknown>[] }>('/api/admin/emails'),
  adminSaveEmail: (key: string, payload: { subject: string; body: string; enabled: boolean }) =>
    req<{ ok: boolean }>(`/api/admin/emails/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Automations
  adminAutomations: () => req<{ rules: Record<string, unknown>[] }>('/api/admin/automations'),
  adminToggleAutomation: (id: string, enabled: boolean) =>
    req<{ ok: boolean }>(`/api/admin/automations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  adminRunAutomation: (id: string) =>
    req<{ ok: boolean; result: string }>(`/api/admin/automations/${encodeURIComponent(id)}/run`, {
      method: 'POST',
    }),

  // Security, Sessions & Read-only Impersonation
  adminSecurity: () =>
    req<{
      policy: Record<string, unknown>;
      sessions: { tokenPreview: string; userId: string; name: string; email: string; role: string; expiresAt: string }[];
      loginEvents: Record<string, unknown>[];
    }>('/api/admin/security'),
  adminSaveSecurityPolicy: (payload: Record<string, unknown>) =>
    req<{ policy: Record<string, unknown> }>('/api/admin/security/policy', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminRevokeUserSessions: (userId: string) =>
    req<{ ok: boolean }>(`/api/admin/sessions/revoke-user/${encodeURIComponent(userId)}`, { method: 'POST' }),
  adminRevokeAllOtherSessions: () =>
    req<{ ok: boolean }>('/api/admin/sessions/revoke-all-other', { method: 'POST' }),
  adminImpersonateUser: (userId: string) =>
    req<{ readOnly: true; user: AcademyUser; pointsBalance: number; unlockedOpenings: string[] }>(
      `/api/admin/impersonate/${encodeURIComponent(userId)}`
    ),

  // Backups
  adminBackups: () =>
    req<{ backups: { id: string; label: string; size_bytes: number; actor_name: string; created_at: string }[] }>(
      '/api/admin/backups'
    ),
  adminCreateBackup: (label?: string) =>
    req<{ id: string; label: string; sizeBytes: number }>('/api/admin/backups', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  adminRestoreBackup: (id: string) =>
    req<{ ok: boolean; label: string }>(`/api/admin/backups/${encodeURIComponent(id)}/restore`, { method: 'POST' }),

  // Global Site Settings
  adminSiteSettings: () => req<{ site: Record<string, unknown> }>('/api/admin/site-settings'),
  adminSaveSiteSettings: (payload: Record<string, unknown>) =>
    req<{ site: Record<string, unknown> }>('/api/admin/site-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Public Studio Feeds (Trainers & Visual Lessons)
  getStudioTrainers: (type?: string) =>
    req<{ exercises: Record<string, unknown>[] }>(`/api/studio/trainers${type ? `?type=${encodeURIComponent(type)}` : ''}`),
  getStudioLessons: () => req<{ lessons: Record<string, unknown>[] }>('/api/studio/lessons'),

  // Chess Studio Validation, Positions, Visual Lessons, PGN & Trainers
  adminValidateMoves: (startingFen: string, movesSan: string[]) =>
    req<{
      valid: boolean;
      error?: string;
      endFen?: string;
      isCheckmate?: boolean;
      isCheck?: boolean;
      validatedMoves: { san: string; fen: string; from: string; to: string }[];
    }>('/api/admin/studio/validate-moves', {
      method: 'POST',
      body: JSON.stringify({ startingFen, movesSan }),
    }),
  adminValidatePgn: (pgn: string) =>
    req<{
      valid: boolean;
      error?: string;
      headers?: Record<string, string>;
      moves: string[];
      positions: string[];
      finalFen?: string;
      isCheckmate?: boolean;
    }>('/api/admin/studio/pgn/validate', { method: 'POST', body: JSON.stringify({ pgn }) }),
  adminPositions: () => req<{ positions: Record<string, unknown>[] }>('/api/admin/studio/positions'),
  adminCreatePosition: (payload: { title: string; category: string; tags?: string; fen: string; notes?: string }) =>
    req<{ id: string }>('/api/admin/studio/positions', { method: 'POST', body: JSON.stringify(payload) }),
  adminImportPositions: (lines: string, category: string) =>
    req<{ imported: number; rejected: string[] }>('/api/admin/studio/positions/import', {
      method: 'POST',
      body: JSON.stringify({ lines, category }),
    }),
  adminDeletePosition: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/studio/positions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminStudioLessons: () => req<{ lessons: Record<string, unknown>[] }>('/api/admin/studio/lessons'),
  adminSaveStudioLesson: (payload: Record<string, unknown>) =>
    req<{ id: string; validated: boolean }>('/api/admin/studio/lessons', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteStudioLesson: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/studio/lessons/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminTrainerExercises: () => req<{ exercises: Record<string, unknown>[] }>('/api/admin/studio/trainers'),
  adminCreateTrainerExercise: (payload: {
    trainerType: 'opening' | 'endgame' | 'checkmate' | 'blunder' | 'strategy';
    title: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    fen: string;
    solutionMoves: string[];
    blunderSan?: string;
    mateIn?: number | null;
    hint?: string;
    explanation?: string;
    published?: boolean;
  }) => req<{ id: string; isCheckmate?: boolean }>('/api/admin/studio/trainers', { method: 'POST', body: JSON.stringify(payload) }),
  adminDeleteTrainerExercise: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/studio/trainers/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // AI Admin Assistant
  adminAiDrafts: () =>
    req<{ drafts: Record<string, unknown>[]; configured: boolean }>('/api/admin/ai/drafts'),
  adminAiGenerateLesson: (payload: { topic: string; difficulty: 'Beginner' | 'Intermediate' | 'Advanced'; category: string }) =>
    req<{ draftId: string; validationStatus: string; validationNotes: string; payload: Record<string, unknown> }>(
      '/api/admin/ai/generate-lesson',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  adminAiGeneratePuzzle: (payload: { theme: string; difficulty: 'Beginner' | 'Intermediate' | 'Advanced' }) =>
    req<{ draftId: string; validationStatus: string; validationNotes: string; payload: Record<string, unknown> }>(
      '/api/admin/ai/generate-puzzle',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  adminAiExplainMove: (fen: string, moveSan: string) =>
    req<{ explanation: string; validatedMove: string; resultingFen: string }>('/api/admin/ai/explain-move', {
      method: 'POST',
      body: JSON.stringify({ fen, moveSan }),
    }),
  adminAiCheckGrammar: (text: string) =>
    req<{ result: string }>('/api/admin/ai/check-grammar', { method: 'POST', body: JSON.stringify({ text }) }),
  adminAiGenerateSeo: (title: string, content: string) =>
    req<{ seo: Record<string, unknown> }>('/api/admin/ai/generate-seo', {
      method: 'POST',
      body: JSON.stringify({ title, content }),
    }),
  adminAiAuditDuplicates: () =>
    req<{ scanned: number; duplicates: { a: string; b: string; kind: string; scorePct: number; reason: string }[] }>(
      '/api/admin/ai/audit-duplicates',
      { method: 'POST' }
    ),
  adminAiInsights: (mode: string, question?: string) =>
    req<{ result: string }>('/api/admin/ai/insights', {
      method: 'POST',
      body: JSON.stringify({ mode, question }),
    }),
  adminAiApproveDraft: (id: string) =>
    req<{ ok: boolean; kind: string }>(`/api/admin/ai/drafts/${encodeURIComponent(id)}/approve`, { method: 'POST' }),
  adminAiRejectDraft: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/ai/drafts/${encodeURIComponent(id)}/reject`, { method: 'POST' }),
  adminAiDeleteDraft: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/ai/drafts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Control Room & Emergency Switches
  adminControlRoom: () =>
    req<{
      live: {
        totalUsers: number; activeSessions: number; activeUsersToday: number;
        newRegistrations24h: number; newRegistrations7d: number; lessonsCompletedRecent: number;
        activeTournaments: number; pendingApprovals: number;
        pendingBreakdown: { aiDrafts: number; moderation: number; workflows: number };
        securityWarnings24h: number; failedOps24h: number; openQualityIssues: number; unreadInbox: number;
      };
      health: { database: string; openingsCount: number; uptimeSec: number; memoryMb: number; checkedAt: string };
      controls: {
        registrationEnabled: boolean; commentsEnabled: boolean; submissionsEnabled: boolean;
        tournamentsEnabled: boolean; maintenanceMode: boolean; emergencyLockdown: boolean; recoveryMode: boolean;
      };
      recentAudit: Record<string, unknown>[];
      recentOps: Record<string, unknown>[];
      recentLogins: Record<string, unknown>[];
      recentActivity: Record<string, unknown>[];
      alerts: Record<string, unknown>[];
    }>('/api/admin/control-room'),
  adminToggleControl: (key: string, value: boolean) =>
    req<{ ok: boolean; key: string; value: boolean }>('/api/admin/control-room/toggle', {
      method: 'PATCH',
      body: JSON.stringify({ key, value }),
    }),

  // Engagement, Competitions & Tournaments
  adminEngagement: () => req<{ items: Record<string, unknown>[] }>('/api/admin/engagement'),
  adminCreateEngagement: (payload: Record<string, unknown>) =>
    req<{ id: string }>('/api/admin/engagement', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateEngagement: (id: string, payload: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/engagement/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteEngagement: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/engagement/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Advanced Communication Center & Admin Inbox
  adminCommunications: () =>
    req<{
      campaigns: Record<string, unknown>[];
      inbox: Record<string, unknown>[];
      templates: Record<string, unknown>[];
      reports: { sent: number; delivered: number; bounced: number; opened: number };
    }>('/api/admin/communications'),
  adminCreateCampaign: (payload: Record<string, unknown>) =>
    req<{ id: string; status: string; recipients: number; delivered: number }>(
      '/api/admin/communications/campaigns',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  adminDeleteCampaign: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/communications/campaigns/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminMarkInboxRead: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/inbox/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  adminMarkAllInboxRead: () => req<{ ok: boolean }>('/api/admin/inbox/read-all', { method: 'POST' }),

  // Website Protection & Backup Verification
  adminProtection: () =>
    req<{
      policy: Record<string, unknown>;
      allowlist: Record<string, unknown>[];
      approvals: Record<string, unknown>[];
      opsLog: Record<string, unknown>[];
      failedLogins: Record<string, unknown>[];
      backups: Record<string, unknown>[];
    }>('/api/admin/protection'),
  adminSaveProtectionPolicy: (payload: Record<string, unknown>) =>
    req<{ policy: Record<string, unknown> }>('/api/admin/protection/policy', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminAddIpAllowlist: (ipCidr: string, label: string) =>
    req<{ id: string }>('/api/admin/protection/ip-allowlist', {
      method: 'POST',
      body: JSON.stringify({ ipCidr, label }),
    }),
  adminDeleteIpAllowlist: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/protection/ip-allowlist/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminCreateApproval: (payload: { actionType: string; targetLabel: string; reason?: string }) =>
    req<{ id: string }>('/api/admin/protection/approvals', { method: 'POST', body: JSON.stringify(payload) }),
  adminDecideApproval: (id: string, decision: 'approved' | 'rejected') =>
    req<{ ok: boolean }>(`/api/admin/protection/approvals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ decision }),
    }),
  adminVerifyBackup: (id: string) =>
    req<{
      valid: boolean; label?: string; tablesCount?: number; totalRows?: number;
      counts?: Record<string, number>; error?: string; checkedAt: string;
    }>(`/api/admin/protection/verify-backup/${encodeURIComponent(id)}`, { method: 'POST' }),

  // Revenue Extensions (Discounts, Refunds, Trials)
  adminRevenueExtras: () =>
    req<{
      discounts: Record<string, unknown>[];
      refunds: Record<string, unknown>[];
      recentPayments: Record<string, unknown>[];
    }>('/api/admin/revenue/extras'),
  adminCreateDiscount: (payload: Record<string, unknown>) =>
    req<{ id: string; code: string }>('/api/admin/revenue/discounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminToggleDiscount: (id: string, active: boolean) =>
    req<{ ok: boolean }>(`/api/admin/revenue/discounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  adminDeleteDiscount: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/revenue/discounts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminCreateRefund: (payload: Record<string, unknown>) =>
    req<{ id: string }>('/api/admin/revenue/refunds', { method: 'POST', body: JSON.stringify(payload) }),
  adminGrantTrial: (email: string, days: number) =>
    req<{ ok: boolean; endsAt: string }>('/api/admin/revenue/grant-trial', {
      method: 'POST',
      body: JSON.stringify({ email, days }),
    }),

  // Content Quality Control Scanner
  adminQualityIssues: () =>
    req<{
      issues: Record<string, unknown>[];
      summary: { open: number; critical: number; warning: number; resolved: number };
    }>('/api/admin/quality-issues'),
  adminRunQualityScan: () =>
    req<{ scannedOpenings: number; scannedLessons: number; scannedTrainers: number; issuesFound: number }>(
      '/api/admin/quality-scan/run',
      { method: 'POST' }
    ),
  adminUpdateQualityIssue: (id: string, status: 'open' | 'resolved' | 'ignored') =>
    req<{ ok: boolean }>(`/api/admin/quality-issues/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  // Admin Productivity Tools
  adminProductivity: () =>
    req<{
      calendar: Record<string, unknown>[];
      tasks: Record<string, unknown>[];
      revisions: Record<string, unknown>[];
      documents: Record<string, unknown>[];
    }>('/api/admin/productivity'),
  adminCreateCalendarItem: (payload: Record<string, unknown>) =>
    req<{ id: string }>('/api/admin/productivity/calendar', { method: 'POST', body: JSON.stringify(payload) }),
  adminDeleteCalendarItem: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/productivity/calendar/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminCreateTask: (payload: Record<string, unknown>) =>
    req<{ id: string }>('/api/admin/productivity/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateTaskStatus: (id: string, status: 'todo' | 'in_progress' | 'done') =>
    req<{ ok: boolean }>(`/api/admin/productivity/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  adminDeleteTask: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/productivity/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminRestoreRevision: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/productivity/revisions/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  adminCreateDocument: (payload: Record<string, unknown>) =>
    req<{ id: string }>('/api/admin/productivity/documents', { method: 'POST', body: JSON.stringify(payload) }),
  adminDeleteDocument: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/productivity/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Training, Game Modes & Engine Configuration
  adminGetTrainingConfig: () =>
    req<{
      config: {
        gameModes: {
          ai_play: boolean;
          local_2p: boolean;
          online_multiplayer: boolean;
          free_play: boolean;
          middlegame: boolean;
          endgame: boolean;
          analysis: boolean;
        };
        engineMaxDifficulty: 'beginner' | 'easy' | 'intermediate' | 'advanced' | 'expert';
        engineThinkingDepth: number;
        analysisEnabled: boolean;
        openingContinuationEnabled: boolean;
        premiumAnalysisOnly: boolean;
      };
    }>('/api/admin/training-config'),
  adminSaveTrainingConfig: (config: Record<string, unknown>) =>
    req<{ config: Record<string, unknown> }>('/api/admin/training-config', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),

  // Subscription Checkout & Payment Processing
  getPaymentConfig: () =>
    req<{
      mode: 'stripe' | 'sandbox';
      currency: string;
      plans: SubscriptionPlanDef[];
    }>('/api/payments/config'),
  previewCheckoutCoupon: (planId: 'monthly' | 'annual', couponCode: string) =>
    req<{
      valid: boolean;
      code: string;
      label: string;
      subtotalCents: number;
      discountCents: number;
      totalCents: number;
    }>('/api/payments/coupon/preview', {
      method: 'POST',
      body: JSON.stringify({ planId, couponCode }),
    }),
  createCheckoutSession: (payload: {
    planId: 'monthly' | 'annual';
    couponCode?: string;
    billingName?: string;
    billingEmail?: string;
  }) =>
    req<{
      sessionId: string;
      mode: 'stripe' | 'sandbox';
      checkoutUrl: string | null;
      amountCents: number;
      originalAmountCents: number;
      discountCents: number;
      couponCode: string | null;
      plan: SubscriptionPlanDef;
    }>('/api/payments/checkout/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  completeCheckoutSession: (payload: { sessionId: string; confirmSandbox?: boolean }) =>
    req<{
      user: AcademyUser;
      receipt: {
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
      };
    }>('/api/payments/checkout/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelSubscription: () =>
    req<{ user: AcademyUser }>('/api/payments/cancel', { method: 'POST' }),
  getPaymentHistory: () =>
    req<{
      receipts: {
        id: string;
        plan_id: string;
        provider: string;
        amount_cents: number;
        original_amount_cents: number;
        discount_cents: number;
        coupon_code: string | null;
        status: string;
        created_at: string;
        completed_at: string;
      }[];
    }>('/api/payments/history'),

  // Public feature flags
  getPublicFeatures: () =>
    req<{ flags: Record<string, boolean> }>('/api/config/features'),

  // Dedicated Subscriptions & Pricing Manager
  adminPricingOverview: () =>
    req<{
      mode: 'stripe' | 'sandbox';
      plans: SubscriptionPlanDef[];
      stats: {
        totalUsers: number;
        freeCount: number;
        monthlyCount: number;
        annualCount: number;
        proCount: number;
        mrrCents: number;
        arrCents: number;
      };
      priceHistory: {
        id: string;
        plan_id: string;
        old_price_cents: number;
        new_price_cents: number;
        old_trial_days: number;
        new_trial_days: number;
        changed_by: string;
        note: string | null;
        changed_at: string;
      }[];
      subscribers: {
        id: string;
        name: string;
        email: string;
        subscription: string;
        planId: string;
        endsAt: string | null;
        xp: number;
        updatedAt: string;
      }[];
      receipts: {
        id: string;
        user_id: string;
        user_name: string | null;
        plan_id: string;
        provider: string;
        amount_cents: number;
        original_amount_cents: number;
        discount_cents: number;
        coupon_code: string | null;
        billing_email: string | null;
        status: string;
        created_at: string;
        completed_at: string | null;
      }[];
    }>('/api/admin/pricing/overview'),
  adminUpdatePricingPlan: (
    id: string,
    payload: {
      name?: string;
      interval?: SubscriptionPlanDef['interval'];
      priceCents?: number;
      trialDays?: number;
      features?: string[];
      active?: boolean;
      note?: string;
    }
  ) =>
    req<{ plan: SubscriptionPlanDef | null }>(`/api/admin/pricing/plans/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminCreatePricingPlan: (payload: {
    id: string;
    name: string;
    interval: SubscriptionPlanDef['interval'];
    priceCents: number;
    trialDays: number;
    features: string[];
    active: boolean;
  }) =>
    req<{ plan: SubscriptionPlanDef }>('/api/admin/pricing/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeletePricingPlan: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/pricing/plans/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  adminOverrideSubscriber: (
    userId: string,
    payload: { plan: 'free' | 'monthly' | 'annual'; grantDays?: number; note?: string }
  ) =>
    req<{ ok: boolean; subscription: string; planId: string | null; endsAt: string | null }>(
      `/api/admin/pricing/subscribers/${encodeURIComponent(userId)}/override`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  // Feature Flags
  adminFeatureFlags: () =>
    req<{
      flags: {
        key: string;
        label: string;
        description: string;
        category: string;
        enabled: boolean;
        rolloutPct: number;
        audience: string;
        updatedBy: string | null;
        updatedAt: string;
      }[];
    }>('/api/admin/feature-flags'),
  adminCreateFeatureFlag: (payload: {
    key: string;
    label: string;
    description: string;
    category: string;
    enabled: boolean;
    rolloutPct: number;
    audience: string;
  }) =>
    req<{ flag: Record<string, unknown> }>('/api/admin/feature-flags', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateFeatureFlag: (
    key: string,
    payload: {
      label?: string;
      description?: string;
      category?: string;
      enabled?: boolean;
      rolloutPct?: number;
      audience?: string;
    }
  ) =>
    req<{ ok: boolean }>(`/api/admin/feature-flags/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteFeatureFlag: (key: string) =>
    req<{ ok: boolean }>(`/api/admin/feature-flags/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),

  // Support Tickets
  submitSupportTicket: (payload: { subject: string; category: string; message: string }) =>
    req<{ id: string; status: string; createdAt: string }>('/api/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminSupportTickets: (params?: { status?: string; priority?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.priority && params.priority !== 'all') qs.set('priority', params.priority);
    if (params?.q?.trim()) qs.set('q', params.q.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return req<{
      tickets: {
        id: string;
        userId: string | null;
        userEmail: string;
        userName: string;
        subject: string;
        category: string;
        priority: string;
        status: string;
        message: string;
        adminNotes: string;
        replies: { author: string; text: string; createdAt: string }[];
        assignedTo: string | null;
        createdAt: string;
        updatedAt: string;
      }[];
      summary: { total: number; open: number; inProgress: number; urgent: number; resolved: number };
    }>(`/api/admin/support/tickets${suffix}`);
  },
  adminCreateSupportTicket: (payload: {
    userEmail: string;
    userName: string;
    subject: string;
    category: string;
    priority: string;
    message: string;
  }) =>
    req<{ id: string }>('/api/admin/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateSupportTicket: (
    id: string,
    payload: {
      status?: string;
      priority?: string;
      assignedTo?: string | null;
      adminNotes?: string;
      replyText?: string;
    }
  ) =>
    req<{ ok: boolean }>(`/api/admin/support/tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminDeleteSupportTicket: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/support/tickets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Bulk Grants, Diagnostics, DB Inspector & Authenticated Export
  adminBulkGrant: (payload: {
    cohort: 'all' | 'free' | 'premium' | 'inactive_30d';
    grantType: 'xp' | 'points' | 'trial_days';
    amount: number;
    reason: string;
  }) =>
    req<{ ok: boolean; affected: number }>('/api/admin/bulk/grant', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDiagnostics: () =>
    req<{
      integrity: string;
      uptimeSeconds: number;
      nodeVersion: string;
      memoryMb: { rss: number; heapUsed: number; heapTotal: number };
      tables: { name: string; rows: number }[];
      envReadiness: { key: string; label: string; configured: boolean }[];
      cleanupCandidates: { expiredSessions: number; staleCheckouts: number };
    }>('/api/admin/diagnostics'),
  adminInspectTable: (name: string) =>
    req<{ table: string; rows: Record<string, unknown>[] }>(
      `/api/admin/diagnostics/table/${encodeURIComponent(name)}`
    ),
  adminCleanupDb: () =>
    req<{ ok: boolean; removedSessions: number; removedCheckouts: number }>(
      '/api/admin/diagnostics/cleanup',
      { method: 'POST' }
    ),
  adminDownloadExport: async (dataset: string, format: 'csv' | 'json') => {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(
      `/api/admin/export/${encodeURIComponent(dataset)}?format=${format}`,
      { headers, credentials: 'include' }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Export failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gambit-${dataset}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Outbound Webhooks
  adminWebhooks: () =>
    req<{
      webhooks: {
        id: string;
        name: string;
        url: string;
        events: string[];
        active: boolean;
        lastStatus: string | null;
        lastTriggeredAt: string | null;
        createdAt: string;
      }[];
    }>('/api/admin/webhooks'),
  adminCreateWebhook: (payload: {
    name: string;
    url: string;
    events: string[];
    active: boolean;
  }) =>
    req<{ id: string; createdAt: string }>('/api/admin/webhooks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminToggleWebhook: (id: string, active: boolean) =>
    req<{ ok: boolean }>(`/api/admin/webhooks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    }),
  adminDeleteWebhook: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/webhooks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Feature Unlocks & Streak Freezes
  getFeatureCatalog: () =>
    req<{
      gates: {
        id: string;
        label: string;
        description: string;
        category: string;
        locked: boolean;
        requiredPoints: number;
        premiumIncluded: boolean;
        updatedAt: string;
      }[];
      unlockedIds: string[];
      ownedIds: string[];
      pointsBalance: number;
      streakFreezeCost: number;
    }>('/api/features/catalog'),
  unlockFeature: (id: string) =>
    req<{ ok: boolean; featureId: string; pointsBalance: number }>(
      `/api/features/${encodeURIComponent(id)}/unlock`,
      { method: 'POST' }
    ),
  buyStreakFreeze: () =>
    req<{ ok: boolean; user?: AcademyUser; pointsBalance: number }>(
      '/api/features/streak-freeze/buy',
      { method: 'POST' }
    ),
  adminFeatureGates: () =>
    req<{
      gates: {
        id: string;
        label: string;
        description: string;
        category: string;
        locked: boolean;
        requiredPoints: number;
        premiumIncluded: boolean;
        unlockCount: number;
        updatedAt: string;
      }[];
    }>('/api/admin/feature-gates'),
  adminUpdateFeatureGate: (
    id: string,
    payload: {
      locked?: boolean;
      requiredPoints?: number;
      premiumIncluded?: boolean;
      label?: string;
      description?: string;
    }
  ) =>
    req<{ ok: boolean }>(`/api/admin/feature-gates/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminBulkFeatureGates: (
    action: 'lock_all' | 'unlock_all' | 'premium_on' | 'premium_off' | 'reset_defaults'
  ) =>
    req<{ ok: boolean; action: string }>('/api/admin/feature-gates/bulk', {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
  adminGrantFeatureGate: (id: string, email: string, action: 'grant' | 'revoke' = 'grant') =>
    req<{ ok: boolean; userName: string }>(
      `/api/admin/feature-gates/${encodeURIComponent(id)}/grant`,
      { method: 'POST', body: JSON.stringify({ email, action }) }
    ),

  // Opening Breakdown & Strategy Guides
  getOpeningBreakdownsSummary: () =>
    req<{
      summaries: {
        openingId: string;
        strategyPreview: string;
        playingStyle: string;
        styleTags: string[];
        difficultyRating: 1 | 2 | 3 | 4 | 5;
        estimatedLearningMinutes: number;
        memorizationLoad: string;
        beginnerFriendly: boolean;
        status: 'published' | 'draft';
        completeness: 'verified' | 'complete' | 'needs_review';
        viewsCount: number;
        practiceSessions: number;
        updatedAt: string;
      }[];
    }>('/api/opening-breakdowns'),
  getOpeningBreakdown: (openingId: string) =>
    req<{
      breakdown: OpeningBreakdown;
      status: 'published' | 'draft';
      completeness: 'verified' | 'complete' | 'needs_review';
      viewsCount: number;
      practiceSessions: number;
    }>(`/api/opening-breakdowns/${encodeURIComponent(openingId)}`),
  trackBreakdownPractice: (openingId: string) =>
    req<{ ok: boolean }>(`/api/opening-breakdowns/${encodeURIComponent(openingId)}/practice`, {
      method: 'POST',
    }),
  adminOpeningBreakdowns: () =>
    req<{
      items: {
        openingId: string;
        name: string;
        eco: string;
        side: 'White' | 'Black';
        category: string;
        difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
        status: 'published' | 'draft';
        completeness: 'verified' | 'complete' | 'needs_review';
        viewsCount: number;
        practiceSessions: number;
        updatedAt: string;
        validationValid: boolean;
        validationIssueCount: number;
        totalLinesChecked: number;
        breakdown: OpeningBreakdown | null;
      }[];
    }>('/api/admin/opening-breakdowns'),
  adminSaveOpeningBreakdown: (openingId: string, payload: Record<string, unknown>) =>
    req<{
      ok: boolean;
      breakdown: OpeningBreakdown;
      status: 'published' | 'draft';
      completeness: 'verified' | 'complete' | 'needs_review';
      validation: { valid: boolean; totalLinesChecked: number; issues: { section: string; label: string; moveIndex: number; san: string; message: string }[] };
    }>(`/api/admin/opening-breakdowns/${encodeURIComponent(openingId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminValidateOpeningBreakdown: (openingId: string, breakdown?: OpeningBreakdown) =>
    req<{
      openingId: string;
      valid: boolean;
      totalLinesChecked: number;
      issues: { section: string; label: string; moveIndex: number; san: string; message: string }[];
    }>(`/api/admin/opening-breakdowns/${encodeURIComponent(openingId)}/validate`, {
      method: 'POST',
      body: JSON.stringify(breakdown ? { breakdown } : {}),
    }),
  getAppearanceConfig: () =>
    req<{ config: AppearancePlatformConfig }>('/api/appearance/config'),
  adminGetAppearance: () =>
    req<{
      config: AppearancePlatformConfig;
      builtinClassicIds: string[];
      builtinCartoonIds: string[];
    }>('/api/admin/appearance'),
  adminSaveAppearance: (payload: Partial<AppearancePlatformConfig>) =>
    req<{ ok: boolean; config: AppearancePlatformConfig }>('/api/admin/appearance', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminSaveAppearancePreset: (payload: Partial<BoardThemeDef> & { name: string }) =>
    req<{ ok: boolean; preset: BoardThemeDef; config: AppearancePlatformConfig }>('/api/admin/appearance/presets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteAppearancePreset: (id: string) =>
    req<{ ok: boolean; config: AppearancePlatformConfig }>(`/api/admin/appearance/presets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  adminUploadPieceArt: (pieceKey: string, imageUrl: string) =>
    req<{ ok: boolean; config: AppearancePlatformConfig }>('/api/admin/appearance/piece-art', {
      method: 'POST',
      body: JSON.stringify({ pieceKey, imageUrl }),
    }),
  adminResetPieceArt: (pieceKey: string) =>
    req<{ ok: boolean; config: AppearancePlatformConfig }>(`/api/admin/appearance/piece-art/${encodeURIComponent(pieceKey)}`, {
      method: 'DELETE',
    }),

  // Phase 1: Daily Puzzles, Skill Profile, Learning Paths, Engagement & Admin
  getDailyPuzzles: () =>
    req<{
      date: string;
      isAuthenticated: boolean;
      isPremium: boolean;
      allowance: number;
      freeDailyPuzzles: number;
      premiumDailyPuzzles: number;
      puzzleNoHintBonusXp: number;
      dailyCompleteBonusXp: number;
      dailyCompleteBonusPoints: number;
      dailySolvedCount: number;
      dailyTargetCount: number;
      puzzles: {
        id: string;
        slotNumber: number;
        title: string;
        theme: string;
        category: string;
        difficulty: string;
        fen: string;
        estimatedSeconds: number;
        rewardXp: number;
        rewardPoints: number;
        accessTier: string;
        locked: boolean;
        solved: boolean;
        hintsUsed: number;
        attemptsCount: number;
        hint: string | null;
        solutionSan: string | null;
        explanation: string | null;
      }[];
      stats: {
        solvedAllTime: number;
        totalAttemptsAllTime: number;
        accuracy: number;
        currentStreak: number;
        bestStreak: number;
      };
      history: {
        puzzleId: string;
        title: string;
        date: string;
        solved: boolean;
        hintsUsed: number;
        attemptsCount: number;
        rewardXp: number;
        rewardPoints: number;
        completedAt: string | null;
      }[];
    }>('/api/puzzles/daily'),
  getPuzzleHint: (puzzleId: string) =>
    req<{ hint: string }>(`/api/puzzles/${encodeURIComponent(puzzleId)}/hint`, { method: 'POST' }),
  submitPuzzleAttempt: (puzzleId: string, san: string) =>
    req<{
      correct: boolean;
      alreadySolved: boolean;
      rewardXp: number;
      rewardPoints: number;
      bonusSweepXp: number;
      bonusSweepPoints: number;
      hintsUsed: number;
      feedback: string;
      solutionSan: string | null;
      explanation: string | null;
      newAchievements: { id: string; title: string; rewardXp: number; rewardPoints: number }[];
      newBalance: number;
      userXp: number;
    }>(`/api/puzzles/${encodeURIComponent(puzzleId)}/attempt`, {
      method: 'POST',
      body: JSON.stringify({ san }),
    }),
  getSkillProfile: () =>
    req<{
      overallScore: number;
      overallLevel: string;
      thresholds: { developing: number; intermediate: number; advanced: number; expert: number };
      skills: {
        id: string;
        label: string;
        description: string;
        score: number;
        level: string;
        recentDelta: number;
      }[];
      improving: { id: string; label: string; score: number; recentDelta: number }[];
      weakAreas: { id: string; label: string; score: number; recentDelta: number }[];
      recommendations: {
        skillId: string;
        skillLabel: string;
        score: number;
        actionTab: 'hub' | 'openings' | 'learn' | 'play' | 'train';
        cta: string;
        reason: string;
      }[];
      history: { date: string; overall: number }[];
    }>('/api/skills/profile'),
  getLearningPaths: () =>
    req<{
      isAuthenticated: boolean;
      isPremium: boolean;
      nextRecommended: { pathId: string; pathTitle: string; lessonId: string; lessonTitle: string } | null;
      paths: {
        id: string;
        slug: string;
        title: string;
        description: string;
        difficulty: string;
        color: string;
        accessTier: string;
        rewardXp: number;
        rewardPoints: number;
        prerequisitePathId: string | null;
        lockedByPremium: boolean;
        lockedByPrereq: boolean;
        completedCount: number;
        totalLessons: number;
        completionPct: number;
        completed: boolean;
        modules: {
          id: string;
          title: string;
          summary: string;
          lessons: {
            id: string;
            title: string;
            durationMin: number;
            skillCategory: string;
            rewardXp: number;
            rewardPoints: number;
            actionTab?: 'learn' | 'openings' | 'play' | 'train' | 'hub';
            tip: string;
            completed: boolean;
          }[];
        }[];
      }[];
    }>('/api/learning-paths'),
  completePathLesson: (pathId: string, lessonId: string) =>
    req<{
      alreadyCompleted: boolean;
      rewardXp: number;
      rewardPoints: number;
      pathBonusXp: number;
      pathBonusPoints: number;
      newAchievements: { id: string; title: string; rewardXp: number; rewardPoints: number }[];
      newBalance: number;
    }>(`/api/learning-paths/${encodeURIComponent(pathId)}/lessons/${encodeURIComponent(lessonId)}/complete`, {
      method: 'POST',
    }),
  getEngagementSummary: () =>
    req<{
      isAuthenticated: boolean;
      weekKey: string;
      balance?: number;
      streakFreezeCostPoints: number;
      dailyRewards: {
        claimedToday: boolean;
        cycleDay: number;
        calendar: {
          day: number;
          label: string;
          xp: number;
          points: number;
          badgeLabel?: string;
          claimed: boolean;
          isToday?: boolean;
        }[];
      };
      streak: {
        currentStreak: number;
        bestStreak: number;
        lastActivityDate: string | null;
        freezeCount: number;
        history: string[];
      };
      weeklyGoals: {
        goalKey: string;
        label: string;
        target: number;
        progress: number;
        rewardXp: number;
        rewardPoints: number;
        claimed: boolean;
      }[];
      achievements: {
        id: string;
        title: string;
        description: string;
        rewardXp: number;
        rewardPoints: number;
        category: string;
        unlocked: boolean;
        unlockedAt: string | null;
      }[];
      openingOfTheWeek: {
        id: string;
        name: string;
        eco: string;
        difficulty: string;
        summary: string;
        moves: string[];
        side: 'White' | 'Black';
      } | null;
    }>('/api/engagement/summary'),
  claimDailyReward: () =>
    req<{
      claimed: { cycleDay: number; xp: number; points: number; badgeLabel: string | null };
      newBalance: number;
    }>('/api/engagement/daily-reward/claim', { method: 'POST' }),
  claimWeeklyGoal: (goalKey: string) =>
    req<{ ok: boolean; rewardXp: number; rewardPoints: number; newBalance: number }>(
      `/api/engagement/weekly-goals/${encodeURIComponent(goalKey)}/claim`,
      { method: 'POST' }
    ),
  recoverLearningStreak: () =>
    req<{ ok: boolean; freezeCount: number; newBalance: number }>('/api/engagement/streak/recover', {
      method: 'POST',
    }),
  adminGetPhase1Overview: () =>
    req<{
      config: {
        freeDailyPuzzles: number;
        premiumDailyPuzzles: number;
        puzzleBaseXp: number;
        puzzleNoHintBonusXp: number;
        puzzleBasePoints: number;
        dailyCompleteBonusXp: number;
        dailyCompleteBonusPoints: number;
        streakFreezeCostPoints: number;
        skillThresholds: { developing: number; intermediate: number; advanced: number; expert: number };
      };
      analytics: {
        totalPuzzles: number;
        totalAttempts: number;
        totalSolved: number;
        uniqueSolvers: number;
        dailyRewardClaims: number;
        avgStreak: number;
        lessonCompletions: number;
      };
      puzzles: {
        id: string;
        title: string;
        category: string;
        difficulty: string;
        fen: string;
        solutionSan: string;
        hint: string;
        explanation: string;
        isDaily: boolean;
        active: boolean;
        accessTier: string;
        rewardXp: number;
        rewardPoints: number;
        attempts: number;
        solved: number;
      }[];
      paths: {
        id: string;
        title: string;
        difficulty: string;
        accessTier: string;
        published: boolean;
        rewardXp: number;
        rewardPoints: number;
        lessonCount: number;
      }[];
    }>('/api/admin/phase1/overview'),
  adminUpdatePhase1Config: (payload: Record<string, unknown>) =>
    req<{ config: Record<string, unknown> }>('/api/admin/phase1/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminCreatePhase1Puzzle: (payload: {
    title: string;
    category: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    fen: string;
    solutionSan: string;
    hint: string;
    explanation: string;
    accessTier: 'free' | 'premium';
    rewardXp: number;
    rewardPoints: number;
    isDaily: boolean;
  }) =>
    req<{ id: string; ok: boolean }>('/api/admin/phase1/puzzles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeletePhase1Puzzle: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/phase1/puzzles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminUpdateLearningPath: (id: string, payload: { accessTier?: 'free' | 'premium'; published?: boolean }) =>
    req<{ ok: boolean }>(`/api/admin/phase1/learning-paths/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // ── Phase 2: AI Coach, Game Analyzer, Weekly Reports & Recommendations ──────
  getCoachSessions: () =>
    req<{
      configured: boolean;
      aiCoachEnabled: boolean;
      model: string;
      isUnlimited: boolean;
      dailyLimit: number;
      usedToday: number;
      sessions: {
        id: string;
        title: string;
        contextType: string;
        fen: string;
        openingName: string;
        questionCount: number;
        gameSessionId?: string | null;
        messages: { role: 'user' | 'assistant'; content: string; mode?: string; createdAt: string }[];
        createdAt: string;
        updatedAt: string;
      }[];
    }>('/api/coach/sessions'),
  askCoachSession: (
    payload: {
      sessionId?: string;
      gameSessionId?: string | null;
      question: string;
      mode?: 'general' | 'explain_position' | 'review_mistake' | 'suggest_plan' | 'compare_moves' | 'endgame_plan';
      fen: string;
      moves?: string[];
      openingName?: string;
      evalCp?: number;
      bestMove?: string | null;
    },
    signal?: AbortSignal
  ) =>
    req<{
      sessionId: string;
      gameSessionId?: string | null;
      title: string;
      answer: string;
      messages: { role: 'user' | 'assistant'; content: string; mode?: string; createdAt: string }[];
      usedToday: number;
      dailyLimit: number;
      isUnlimited: boolean;
    }>('/api/coach/ask', { method: 'POST', body: JSON.stringify(payload), signal }),
  clearEndedGameCoach: (gameSessionId: string) =>
    req<{ ok: boolean; clearedCount: number }>('/api/coach/clear-ended-game', {
      method: 'POST',
      body: JSON.stringify({ gameSessionId }),
    }),
  deleteCoachSession: (id: string) =>
    req<{ ok: boolean }>(`/api/coach/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getAnalyzedGames: () =>
    req<{
      isUnlimited: boolean;
      dailyLimit: number;
      usedToday: number;
      rewardXp: number;
      rewardPoints: number;
      stats: { totalGames: number; avgAccuracy: number; bestAccuracy: number; totalBlunders: number };
      games: {
        id: string;
        title: string;
        whiteName: string;
        blackName: string;
        playerColor: 'w' | 'b';
        result: string;
        openingId: string | null;
        openingName: string;
        eco: string;
        accuracyWhite: number;
        accuracyBlack: number;
        playerAccuracy: number;
        openingAccuracy: number;
        middlegameAccuracy: number;
        endgameAccuracy: number;
        counts: { best: number; good: number; inaccuracy: number; mistake: number; blunder: number };
        summaryText: string;
        aiFeedbackText: string;
        createdAt: string;
      }[];
    }>('/api/analyzer/games'),
  analyzeGame: (payload: { pgn?: string; moves?: string[]; playerColor?: 'w' | 'b'; title?: string }) =>
    req<{
      id: string;
      title: string;
      pgn: string;
      whiteName: string;
      blackName: string;
      result: string;
      playerColor: 'w' | 'b';
      openingId: string | null;
      openingName: string;
      eco: string;
      accuracyWhite: number;
      accuracyBlack: number;
      playerAccuracy: number;
      openingAccuracy: number;
      middlegameAccuracy: number;
      endgameAccuracy: number;
      counts: { best: number; good: number; inaccuracy: number; mistake: number; blunder: number };
      moves: {
        ply: number;
        moveNumber: number;
        side: 'w' | 'b';
        san: string;
        from: string;
        to: string;
        fenBefore: string;
        fenAfter: string;
        evalBeforeCp: number;
        evalAfterCp: number;
        bestSan: string;
        bestFrom: string;
        bestTo: string;
        bestEvalCp: number;
        cpLoss: number;
        classification: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
        phase: 'opening' | 'middlegame' | 'endgame';
        comment: string;
      }[];
      keyMoments: {
        ply: number;
        moveNumber: number;
        side: 'w' | 'b';
        san: string;
        bestSan: string;
        classification: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
        cpLoss: number;
        fenBefore: string;
        explanation: string;
      }[];
      summaryText: string;
      aiFeedbackText: string;
      createdAt: string;
      awardedXp: number;
      awardedPoints: number;
      newBalance: number;
      userXp: number;
    }>('/api/analyzer/analyze', { method: 'POST', body: JSON.stringify(payload) }),
  getAnalyzedGameDetail: (id: string) =>
    req<{
      id: string;
      title: string;
      pgn: string;
      whiteName: string;
      blackName: string;
      playerColor: 'w' | 'b';
      result: string;
      openingId: string | null;
      openingName: string;
      eco: string;
      accuracyWhite: number;
      accuracyBlack: number;
      playerAccuracy: number;
      openingAccuracy: number;
      middlegameAccuracy: number;
      endgameAccuracy: number;
      counts: { best: number; good: number; inaccuracy: number; mistake: number; blunder: number };
      moves: {
        ply: number;
        moveNumber: number;
        side: 'w' | 'b';
        san: string;
        from: string;
        to: string;
        fenBefore: string;
        fenAfter: string;
        evalBeforeCp: number;
        evalAfterCp: number;
        bestSan: string;
        bestFrom: string;
        bestTo: string;
        bestEvalCp: number;
        cpLoss: number;
        classification: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
        phase: 'opening' | 'middlegame' | 'endgame';
        comment: string;
      }[];
      keyMoments: {
        ply: number;
        moveNumber: number;
        side: 'w' | 'b';
        san: string;
        bestSan: string;
        classification: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
        cpLoss: number;
        fenBefore: string;
        explanation: string;
      }[];
      summaryText: string;
      aiFeedbackText: string;
      createdAt: string;
    }>(`/api/analyzer/games/${encodeURIComponent(id)}`),
  requestAiGameSummary: (id: string) =>
    req<{ aiFeedbackText: string }>(`/api/analyzer/games/${encodeURIComponent(id)}/ai-summary`, { method: 'POST' }),
  deleteAnalyzedGame: (id: string) =>
    req<{ ok: boolean }>(`/api/analyzer/games/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getWeeklyReport: () =>
    req<{
      bonusXp: number;
      bonusPoints: number;
      currentReport: {
        weekKey: string;
        weekStart: string;
        overallSkillScore: number;
        overallSkillLevel: string;
        puzzlesSolved: number;
        puzzleAccuracy: number;
        noHintSolves: number;
        lessonsCompleted: number;
        gamesAnalyzed: number;
        avgGameAccuracy: number;
        mistakesThisWeek: number;
        blundersThisWeek: number;
        xpEarnedThisWeek: number;
        pointsEarnedThisWeek: number;
        currentStreak: number;
        bestStreak: number;
        goalCompletionPct: number;
        strongestSkill: { id: string; label: string; score: number; weeklyDelta: number };
        weakestSkill: { id: string; label: string; score: number; weeklyDelta: number };
        topImproving: { id: string; label: string; score: number; weeklyDelta: number };
        nextFocus: string[];
        claimedBonus: boolean;
      };
      pastReports: {
        weekKey: string;
        claimedBonus: boolean;
        updatedAt: string;
        summary: Record<string, unknown>;
      }[];
    }>('/api/reports/weekly'),
  claimWeeklyReportBonus: () =>
    req<{
      claimed: boolean;
      weekKey: string;
      rewardedXp: number;
      rewardedPoints: number;
      newBalance: number;
      userXp: number;
    }>('/api/reports/weekly/claim', { method: 'POST' }),

  getRecommendations: () =>
    req<{
      enabled: boolean;
      isAuthenticated: boolean;
      items: {
        key: string;
        priority: 'high' | 'medium' | 'normal';
        category: string;
        title: string;
        reason: string;
        actionLabel: string;
        targetTab: 'hub' | 'learn' | 'openings' | 'play' | 'train' | 'coach';
        targetOpeningId?: string;
        targetSubTab?: string;
        status: 'active' | 'completed' | 'dismissed';
      }[];
    }>('/api/recommendations'),
  updateRecommendationStatus: (key: string, status: 'active' | 'completed' | 'dismissed') =>
    req<{ ok: boolean; recKey: string; status: string }>(
      `/api/recommendations/${encodeURIComponent(key)}/status`,
      { method: 'POST', body: JSON.stringify({ status }) }
    ),

  adminGetPhase2Overview: () =>
    req<{
      config: {
        aiCoachEnabled: boolean;
        aiCoachModel: 'gemini-helium' | 'gemini-4-hydrogen';
        freeDailyCoachQuestions: number;
        freeDailyGameAnalyses: number;
        gameAnalysisRewardXp: number;
        gameAnalysisRewardPoints: number;
        weeklyReportBonusXp: number;
        weeklyReportBonusPoints: number;
        recommendationsEnabled: boolean;
      };
      defaults: Record<string, unknown>;
      geminiConfigured: boolean;
      stats: {
        coachConversations: number;
        coachQuestionsTotal: number;
        analyzedGamesTotal: number;
        avgAnalyzedAccuracy: number;
        weeklyReportsSaved: number;
      };
      recentGames: {
        id: string;
        user_id: string;
        title: string;
        opening_name: string;
        player_accuracy: number;
        created_at: string;
      }[];
    }>('/api/admin/phase2/overview'),
  adminUpdatePhase2Config: (payload: Record<string, unknown>) =>
    req<{ config: Record<string, unknown> }>('/api/admin/phase2/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // ════ Phase 3: Customization & Adventure Mode ════
  getCustomizationsCatalog: () =>
    req<{
      enabled: boolean;
      profile: {
        userId: string;
        avatarId: string;
        frameId: string;
        titleId: string;
        boardTheme: string;
        pieceStyle: string;
        soundEffect: string;
        updatedAt: string;
      };
      catalog: {
        id: string;
        type: 'avatar' | 'frame' | 'title' | 'theme_preset' | 'piece_style' | 'sound';
        name: string;
        description: string;
        rarity: 'common' | 'rare' | 'epic' | 'legendary';
        category: string;
        iconOrImage: string;
        pointsCost: number;
        isPremium: boolean;
        unlockType: 'free' | 'points' | 'stars' | 'xp' | 'achievement' | 'adventure' | 'pro';
        unlockThreshold: number;
        isActive: boolean;
        sortOrder: number;
        isUnlocked: boolean;
        canAfford: boolean;
      }[];
      userStats: {
        pointsBalance: number;
        xp: number;
        adventureStars: number;
        isPremium: boolean;
      } | null;
    }>('/api/customizations/catalog'),

  getUserProfileCustomization: () =>
    req<{
      userId: string;
      avatarId: string;
      frameId: string;
      titleId: string;
      boardTheme: string;
      pieceStyle: string;
      soundEffect: string;
      updatedAt: string;
    }>('/api/customizations/profile'),

  equipCustomization: (payload: {
    avatarId?: string;
    frameId?: string;
    titleId?: string;
    boardTheme?: string;
    pieceStyle?: string;
    soundEffect?: string;
  }) =>
    req<{ success: boolean; profile: Record<string, unknown> }>('/api/customizations/equip', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  buyCustomizationItem: (itemId: string) =>
    req<{ success: boolean; purchasedItem: { id: string; name: string }; newBalance: number }>(
      '/api/customizations/buy',
      {
        method: 'POST',
        body: JSON.stringify({ itemId }),
      }
    ),

  getAdventureOverview: () =>
    req<{
      enabled: boolean;
      maintenanceMode?: boolean;
      maintenanceMessage?: string;
      endgameWorldEnabled?: boolean;
      endgameStarRules?: EndgameStarRules;
      xpMultiplier?: number;
      pointsMultiplier?: number;
      activeEvents?: AdventureEvent[];
      globalSettings?: Partial<GlobalAdventureSettings>;
      totalStars: number;
      maxStars: number;
      worlds: {
        id: string;
        worldNumber: number;
        title: string;
        subtitle: string;
        description: string;
        themeColor: string;
        bannerImage: string;
        requiredStars: number;
        isPremium: boolean;
        isPublished: boolean;
        sortOrder: number;
        levelsCount: number;
        userStars: number;
        userCompletedCount: number;
        isUnlocked: boolean;
        accessOverride?: 'grant' | 'revoke' | null;
        unlockType?: string;
        pointsCost?: number;
        requiredXp?: number;
        requiredAchievementId?: string;
        visualConfig?: AdventureWorldVisualConfig;
      }[];
      nextLevel: {
        worldId: string;
        levelId: string;
        title: string;
        levelNumber: number;
        worldTitle: string;
      } | null;
    }>('/api/adventure/overview'),

  getAdventureWorld: (worldId: string) =>
    req<{
      world: {
        id: string;
        worldNumber: number;
        title: string;
        subtitle: string;
        description: string;
        themeColor: string;
        bannerImage: string;
        requiredStars: number;
        isPremium: boolean;
        isPublished: boolean;
        sortOrder: number;
        levelsCount: number;
        userStars: number;
        userCompletedCount: number;
        isUnlocked: boolean;
        accessOverride?: 'grant' | 'revoke' | null;
      };
      levels: {
        id: string;
        worldId: string;
        levelNumber: number;
        title: string;
        concept: string;
        lore: string;
        learningObjective: string;
        fenStart: string;
        playerColor: 'w' | 'b';
        solutionMoves: string[];
        acceptableLines?: string[][];
        hints: string[];
        explanation: string;
        xpReward: number;
        pointsReward: number;
        unlockItemId?: string | null;
        sortOrder: number;
        playMode?: 'puzzle' | 'ai_game';
        difficultyRank?: EndgameDifficultyRank | '';
        aiDifficulty?: EndgameAiDifficulty | '';
        objectiveType?: 'win' | 'defend';
        isPublished?: boolean;
        briefing?: EndgameBriefing | null;
        postgame?: EndgamePostGameNotes | null;
        userStars: number;
        userScore: number;
        userCompleted: boolean;
      }[];
      endgameStarRules?: EndgameStarRules;
    }>(`/api/adventure/worlds/${encodeURIComponent(worldId)}`),

  getAdventureLevel: (levelId: string) =>
    req<{
      level: {
        id: string;
        worldId: string;
        levelNumber: number;
        title: string;
        concept: string;
        lore: string;
        learningObjective: string;
        fenStart: string;
        playerColor: 'w' | 'b';
        solutionMoves: string[];
        acceptableLines?: string[][];
        hints: string[];
        explanation: string;
        xpReward: number;
        pointsReward: number;
        unlockItemId?: string | null;
        playMode?: 'puzzle' | 'ai_game';
        difficultyRank?: EndgameDifficultyRank | '';
        aiDifficulty?: EndgameAiDifficulty | '';
        objectiveType?: 'win' | 'defend';
        isPublished?: boolean;
        briefing?: EndgameBriefing | null;
        postgame?: EndgamePostGameNotes | null;
        timeLimitSec?: number;
        moveLimit?: number;
        mistakeAllowance?: number;
        completionMessage?: string;
        tutorialText?: string;
        aiStyle?: string;
        aiDepthOverride?: number;
        aiThinkMs?: number;
        starRulesOverride?: AdventureStarRulesOverride | null;
        accessOverride?: 'grant' | 'revoke' | null;
      };
      userProgress: {
        stars: number;
        score: number;
        hints_used: number;
        moves_taken: number;
      } | null;
      activeGame?: {
        fen: string;
        moves: string[];
        evalHistory: number[];
        hintsUsed: number;
        updatedAt: string;
      } | null;
      endgameStarRules?: EndgameStarRules;
    }>(`/api/adventure/levels/${encodeURIComponent(levelId)}`),

  saveAdventureLevelState: (
    levelId: string,
    payload: { fen: string; moves: string[]; evalHistory: number[]; hintsUsed: number }
  ) =>
    req<{ success: boolean }>(`/api/adventure/levels/${encodeURIComponent(levelId)}/state`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  resetAdventureLevelState: (levelId: string) =>
    req<{ success: boolean }>(`/api/adventure/levels/${encodeURIComponent(levelId)}/state`, {
      method: 'DELETE',
    }),

  logAdventureLevelAttempt: (
    levelId: string,
    payload: {
      aiDifficulty: string;
      outcome: 'win' | 'draw' | 'loss';
      accuracy: number;
      hintsUsed: number;
      movesTaken: number;
      durationSec?: number;
      abandoned?: boolean;
    }
  ) =>
    req<{ success: boolean }>(`/api/adventure/levels/${encodeURIComponent(levelId)}/attempt`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  completeAdventureLevel: (
    levelId: string,
    payload: {
      stars?: number;
      hintsUsed: number;
      movesTaken: number;
      accuracy?: number;
      outcome?: 'win' | 'draw';
      durationSec?: number;
    }
  ) =>
    req<{
      success: boolean;
      starsEarned: number;
      isFirstCompletion: boolean;
      improvedStars: number;
      xpAwarded: number;
      pointsAwarded: number;
      unlockedItemName: string | null;
      newlyUnlockedAchievements?: Array<{ id: string; title: string; xpBonus: number }>;
      unlockedTitleName?: string | null;
      userXp?: number;
      pointsBalance?: number;
      totalStars: number;
      nextLevelId: string | null;
      nextLevelTitle: string | null;
      nextWorld?: {
        id: string;
        worldNumber: number;
        title: string;
        subtitle: string;
        requiredStars: number;
        isPremium: boolean;
        isUnlocked: boolean;
        firstLevelId: string | null;
      } | null;
      updatedWorlds?: Array<{
        id: string;
        worldNumber: number;
        title: string;
        subtitle: string;
        description: string;
        themeColor: string;
        bannerImage: string;
        requiredStars: number;
        isPremium: boolean;
        isPublished: boolean;
        sortOrder: number;
        levelsCount: number;
        userStars: number;
        userCompletedCount: number;
        isUnlocked: boolean;
        accessOverride?: 'grant' | 'revoke' | null;
      }>;
    }>(`/api/adventure/levels/${encodeURIComponent(levelId)}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncAdventureLevels: (
    levels: Array<{
      levelId: string;
      worldId?: string;
      stars: number;
      score?: number;
      hintsUsed?: number;
      movesTaken?: number;
      completedAt?: string;
    }>
  ) =>
    req<{
      success: boolean;
      syncedCount: number;
      totalStars: number;
      updatedWorlds: Array<{
        id: string;
        worldNumber: number;
        title: string;
        subtitle: string;
        description: string;
        themeColor: string;
        bannerImage: string;
        requiredStars: number;
        isPremium: boolean;
        isPublished: boolean;
        sortOrder: number;
        levelsCount: number;
        userStars: number;
        userCompletedCount: number;
        isUnlocked: boolean;
      }>;
    }>('/api/adventure/sync', {
      method: 'POST',
      body: JSON.stringify({ levels }),
    }),

  adminGetPhase3Overview: () =>
    req<{
      config: {
        adventureModeEnabled: boolean;
        customizationEnabled: boolean;
        freeWorldsLimit: number;
        starsPerWorldUnlock: number[];
        levelCompletionXpBonus: number;
        levelCompletionPointsBonus: number;
        threeStarBonusXp: number;
        threeStarBonusPoints: number;
      };
      stats: {
        itemsCount: number;
        totalUnlocks: number;
        totalAdventurePlays: number;
        totalStarsEarned: number;
        popularAvatars: { name: string; count: number }[];
        worldCompletions: { title: string; count: number }[];
      };
    }>('/api/admin/phase3/overview'),

  adminUpdatePhase3Config: (payload: Record<string, unknown>) =>
    req<{ success: boolean; config: Record<string, unknown> }>('/api/admin/phase3/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminGrantCustomization: (userIdOrEmail: string, itemId: string) =>
    req<{ success: boolean; grantedTo: string }>('/api/admin/customizations/grant', {
      method: 'POST',
      body: JSON.stringify({ userIdOrEmail, itemId }),
    }),

  adminRevokeCustomization: (userIdOrEmail: string, itemId: string) =>
    req<{ success: boolean; revokedFrom: string }>('/api/admin/customizations/revoke', {
      method: 'POST',
      body: JSON.stringify({ userIdOrEmail, itemId }),
    }),

  adminUpdateAdventureWorld: (worldId: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/adventure/worlds/${encodeURIComponent(worldId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // ════ Admin: Endgame World Management ════
  adminGetEndgameWorld: () =>
    req<{
      config: {
        endgameWorldEnabled: boolean;
        endgameWorldRequiredStars: number;
        endgameStarRules: EndgameStarRules;
        levelCompletionXpBonus: number;
        levelCompletionPointsBonus: number;
        threeStarBonusXp: number;
        threeStarBonusPoints: number;
      };
      world: {
        id: string;
        worldNumber: number;
        title: string;
        subtitle: string;
        description: string;
        themeColor: string;
        requiredStars: number;
        isPremium: boolean;
        isPublished: boolean;
        levelsCount: number;
      } | null;
      levels: Array<{
        id: string;
        worldId: string;
        levelNumber: number;
        title: string;
        concept: string;
        lore: string;
        learningObjective: string;
        fenStart: string;
        playerColor: 'w' | 'b';
        hints: string[];
        explanation: string;
        xpReward: number;
        pointsReward: number;
        sortOrder: number;
        playMode?: 'puzzle' | 'ai_game';
        difficultyRank?: EndgameDifficultyRank | '';
        aiDifficulty?: EndgameAiDifficulty | '';
        objectiveType?: 'win' | 'defend';
        isPublished?: boolean;
        briefing?: EndgameBriefing | null;
        postgame?: EndgamePostGameNotes | null;
      }>;
      analytics: {
        totalCompletions: number;
        totalAttempts: number;
        uniquePlayers: number;
        avgAccuracy: number;
        levelStats: Array<{
          levelId: string;
          title: string;
          levelNumber: number;
          aiDifficulty: string;
          completedUsers: number;
          avgStars: number;
          attempts: number;
          wins: number;
          draws: number;
          losses: number;
          winRatePct: number;
          avgAccuracy: number;
        }>;
        difficultyStats: Array<{
          aiDifficulty: string;
          attempts: number;
          wins: number;
          draws: number;
          losses: number;
          winRatePct: number;
          avgAccuracy: number;
        }>;
        playerStats: Array<{
          userId: string;
          name: string;
          email: string;
          completedCount: number;
          starsTotal: number;
          attemptsCount: number;
          avgAccuracy: number;
          hasTitle: boolean;
          accessOverride: 'grant' | 'revoke' | null;
        }>;
      };
    }>('/api/admin/endgame-world'),

  adminSaveEndgameWorldSettings: (payload: Record<string, unknown>) =>
    req<{ success: boolean; config: Record<string, unknown> }>('/api/admin/endgame-world/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminValidateEndgameFen: (fen: string) =>
    req<{
      valid: boolean;
      fen?: string;
      turn?: 'w' | 'b';
      legalMovesCount?: number;
      pieceCount?: number;
      inCheck?: boolean;
      isGameOver?: boolean;
      error?: string;
    }>('/api/admin/endgame-world/validate-fen', {
      method: 'POST',
      body: JSON.stringify({ fen }),
    }),

  adminCreateEndgameLevel: (payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>('/api/admin/endgame-world/levels', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateEndgameLevel: (levelId: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/endgame-world/levels/${encodeURIComponent(levelId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminReorderEndgameLevels: (levelIds: string[]) =>
    req<{ success: boolean }>('/api/admin/endgame-world/levels/reorder', {
      method: 'POST',
      body: JSON.stringify({ levelIds }),
    }),

  adminDeleteEndgameLevel: (levelId: string) =>
    req<{ success: boolean }>(`/api/admin/endgame-world/levels/${encodeURIComponent(levelId)}`, {
      method: 'DELETE',
    }),

  adminSetEndgameUserAccess: (userIdOrEmail: string, mode: 'grant' | 'revoke' | 'clear') =>
    req<{ success: boolean; email: string; mode: string }>('/api/admin/endgame-world/access', {
      method: 'POST',
      body: JSON.stringify({ userIdOrEmail, mode }),
    }),

  adminResetEndgameUserProgress: (userIdOrEmail: string, levelId?: string) =>
    req<{ success: boolean; email: string }>('/api/admin/endgame-world/reset-user', {
      method: 'POST',
      body: JSON.stringify({ userIdOrEmail, levelId }),
    }),

  // ════ Phase 4: Weekly Tournaments, Divisions & Anti-Cheat ════
  getTournaments: () =>
    req<{
      enabled: boolean;
      userDivision: {
        division: 'Beginner' | 'Intermediate' | 'Advanced';
        avgSkill: number;
        xp: number;
        openingsMastered: number;
      } | null;
      tournaments: {
        id: string;
        title: string;
        type:
          | 'daily_puzzle'
          | 'weekly_puzzles'
          | 'opening_knowledge'
          | 'checkmate_challenge'
          | 'tactical_challenge'
          | 'ai_practice'
          | 'seasonal_event';
        description: string;
        rulesText: string;
        difficulty: 'All' | 'Beginner' | 'Intermediate' | 'Advanced';
        status: 'scheduled' | 'active' | 'ended' | 'cancelled';
        startsAt: string;
        endsAt: string;
        minXp: number;
        isPremiumOnly: boolean;
        maxAttempts: number;
        questionsPerRun: number;
        xpRewardTop1: number;
        pointsRewardTop1: number;
        xpRewardTop3: number;
        pointsRewardTop3: number;
        xpRewardParticipation: number;
        pointsRewardParticipation: number;
        rewardItemName: string | null;
        rewardTitleName: string | null;
        isFeatured: boolean;
        participantCount: number;
        divisionCounts: Record<'Beginner' | 'Intermediate' | 'Advanced', number>;
        userRegistration: {
          id: string;
          division: 'Beginner' | 'Intermediate' | 'Advanced';
          bestScore: number;
          bestAccuracy: number;
          bestTimeMs: number;
          attemptsCount: number;
          flaggedReason: string | null;
          isDisqualified: boolean;
          rewardClaimed: boolean;
          currentRank: number | null;
        } | null;
      }[];
    }>('/api/tournaments'),

  getTournamentDetail: (tournamentId: string, division = 'All') =>
    req<{
      tournament: {
        id: string;
        title: string;
        type: string;
        description: string;
        rulesText: string;
        difficulty: string;
        status: 'scheduled' | 'active' | 'ended' | 'cancelled';
        startsAt: string;
        endsAt: string;
        minXp: number;
        isPremiumOnly: boolean;
        maxAttempts: number;
        questionsPerRun: number;
        xpRewardTop1: number;
        pointsRewardTop1: number;
        xpRewardTop3: number;
        pointsRewardTop3: number;
        xpRewardParticipation: number;
        pointsRewardParticipation: number;
        rewardItemName: string | null;
        rewardTitleName: string | null;
        scoringConfig: {
          pointsPerCorrect: number;
          noHintBonus: number;
          speedBonusMax: number;
          streakStepBonus: number;
        };
      };
      leaderboard: {
        rank: number;
        registrationId: string;
        userId: string;
        name: string;
        xp: number;
        division: 'Beginner' | 'Intermediate' | 'Advanced';
        bestScore: number;
        bestAccuracy: number;
        bestTimeMs: number;
        attemptsCount: number;
        flagged: boolean;
        avatarId: string;
        frameId: string;
        titleName: string;
      }[];
      userRegistration: {
        id: string;
        division: 'Beginner' | 'Intermediate' | 'Advanced';
        bestScore: number;
        bestAccuracy: number;
        bestTimeMs: number;
        attemptsCount: number;
        flaggedReason: string | null;
        isDisqualified: boolean;
        rewardClaimed: boolean;
        currentRank: number | null;
      } | null;
      userRuns: {
        id: string;
        score: number;
        correctCount: number;
        totalCount: number;
        accuracyPct: number;
        elapsedMs: number;
        status: string;
        completedAt: string | null;
      }[];
    }>(`/api/tournaments/${encodeURIComponent(tournamentId)}?division=${encodeURIComponent(division)}`),

  registerTournament: (tournamentId: string) =>
    req<{ success: boolean; alreadyRegistered?: boolean; division: 'Beginner' | 'Intermediate' | 'Advanced' }>(
      `/api/tournaments/${encodeURIComponent(tournamentId)}/register`,
      { method: 'POST' }
    ),

  startTournamentRun: (tournamentId: string) =>
    req<{
      runId: string;
      division: 'Beginner' | 'Intermediate' | 'Advanced';
      attemptNumber: number;
      maxAttempts: number;
      challenges: {
        index: number;
        kind: 'puzzle' | 'opening_move';
        title: string;
        prompt: string;
        fen: string;
        playerColor: 'w' | 'b';
        expectedMovesCount: number;
        hint: string;
      }[];
    }>(`/api/tournaments/${encodeURIComponent(tournamentId)}/runs/start`, { method: 'POST' }),

  submitTournamentStep: (
    tournamentId: string,
    runId: string,
    payload: { questionIndex: number; stepIndex: number; playedSan: string; hintsUsed: number }
  ) =>
    req<{
      stepCorrect: boolean;
      questionCompleted: boolean;
      questionCorrect: boolean;
      pointsEarned: number;
      opponentReplySan: string | null;
      nextStepIndex: number;
      solutionMoves?: string[];
      explanation?: string;
      totalScore: number;
    }>(`/api/tournaments/${encodeURIComponent(tournamentId)}/runs/${encodeURIComponent(runId)}/step`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  finishTournamentRun: (tournamentId: string, runId: string) =>
    req<{
      success: boolean;
      score: number;
      speedBonus: number;
      correctCount: number;
      totalCount: number;
      accuracyPct: number;
      elapsedMs: number;
      divisionRank: number | null;
      flagged: boolean;
      xpAwarded: number;
      pointsAwarded: number;
    }>(`/api/tournaments/${encodeURIComponent(tournamentId)}/runs/${encodeURIComponent(runId)}/finish`, {
      method: 'POST',
    }),

  claimTournamentReward: (tournamentId: string) =>
    req<{
      success: boolean;
      rank: number;
      division: string;
      xpAwarded: number;
      pointsAwarded: number;
      unlockedCosmetic: string | null;
    }>(`/api/tournaments/${encodeURIComponent(tournamentId)}/claim`, { method: 'POST' }),

  adminGetTournamentsOverview: () =>
    req<{
      config: {
        tournamentsEnabled: boolean;
        antiCheatMinMsPerQuestion: number;
        autoAssignDivisions: boolean;
        beginnerMaxXp: number;
        intermediateMaxXp: number;
      };
      stats: {
        totalTournaments: number;
        activeTournaments: number;
        totalRegistrations: number;
        totalRuns: number;
        flaggedCount: number;
      };
      tournaments: {
        id: string;
        title: string;
        type: string;
        difficulty: string;
        status: 'scheduled' | 'active' | 'ended' | 'cancelled';
        startsAt: string;
        endsAt: string;
        maxAttempts: number;
        questionsPerRun: number;
        registrationsCount: number;
        runsCount: number;
        isFeatured: boolean;
      }[];
      flaggedEntries: {
        reg_id: string;
        tournament_id: string;
        tournament_title: string;
        user_id: string;
        user_name: string;
        user_email: string;
        division: string;
        best_score: number;
        best_time_ms: number;
        flagged_reason: string;
        is_disqualified: number;
      }[];
    }>('/api/admin/tournaments/overview'),

  adminCreateTournament: (payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>('/api/admin/tournaments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminSetTournamentStatus: (tournamentId: string, status: 'scheduled' | 'active' | 'ended' | 'cancelled') =>
    req<{ success: boolean; status: string }>(`/api/admin/tournaments/${encodeURIComponent(tournamentId)}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  adminReviewTournamentEntry: (tournamentId: string, regId: string, action: 'clear' | 'disqualify') =>
    req<{ success: boolean }>(
      `/api/admin/tournaments/${encodeURIComponent(tournamentId)}/entries/${encodeURIComponent(regId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      }
    ),

  adminUpdatePhase4Config: (payload: Record<string, unknown>) =>
    req<{ success: boolean; config: Record<string, unknown> }>('/api/admin/tournaments/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // ════ Phase 5: Entitlements Overview & Cross-Phase Admin Analytics ════
  getEntitlementsOverview: () =>
    req<{
      isAuthenticated: boolean;
      tier: 'free' | 'premium';
      subscriptionPlan: string | null;
      subscriptionEndsAt: string | null;
      isExpiredSubscription: boolean;
      allowances: {
        dailyPuzzles: { used: number; limit: number; freeLimit: number; proLimit: number };
        aiCoach: { used: number; limit: number | null; freeLimit: number; unlimitedForPro: boolean };
        gameAnalyzer: { used: number; limit: number | null; freeLimit: number; unlimitedForPro: boolean };
        openings: {
          beginnerLimit: number;
          intermediateLimit: number;
          advancedLimit: number;
          summary: Record<string, unknown> | null;
        };
        adventureWorlds: { freeWorldsLimit: number; totalWorlds: number; adventureStars: number };
        tournaments: { enabled: boolean; equalScoringFairness: boolean };
      };
      permanentUnlocks: {
        unlockedCosmeticsCount: number;
        totalCosmetics: number;
        unlockedOpeningsCount: number;
        unlockedToolsCount: number;
        freeSelectedOpeningsCount: number;
      };
      liveFeatureMatrix: {
        feature: string;
        free: string;
        pro: string;
      }[];
      plans: {
        id: string;
        name: string;
        interval: string;
        priceCents: number;
        trialDays: number;
      }[];
    }>('/api/entitlements/overview'),

  adminGetPhase5Analytics: (range: '7d' | '30d' | '90d' | 'all' = '30d') =>
    req<{
      range: string;
      users: {
        totalUsers: number;
        freeUsers: number;
        premiumUsers: number;
        newUsersInRange: number;
        dau: number;
        wau: number;
        mau: number;
        retention7dPct: number;
        freeToPaidConversionPct: number;
      };
      revenue: {
        mrrCents: number;
        arrCents: number;
        revenueInRangeCents: number;
      };
      learning: {
        puzzleAttemptsInRange: number;
        puzzleSolvedInRange: number;
        puzzleAccuracyPct: number;
        pathCompletionsInRange: number;
        avgLearningStreak: number;
        activeStreakers: number;
        coachQuestionsInRange: number;
        coachConversationsTotal: number;
        gamesAnalyzedInRange: number;
        avgGameAccuracy: number;
        adventurePlaysInRange: number;
        adventureStarsTotal: number;
        customizationUnlocksInRange: number;
        tournamentEntriesInRange: number;
        tournamentRunsInRange: number;
      };
      featureUsageByTier: {
        feature: string;
        free: number;
        pro: number;
      }[];
      operations: {
        dbIntegrity: string;
        uptimeSec: number;
        memoryRssMb: number;
        activeSessions: number;
        geminiConfigured: boolean;
        aiCoachEnabled: boolean;
        aiCoachModel: string;
        flaggedTournamentEntries: number;
        openSupportTickets: number;
        openQualityIssues: number;
      };
      recentAudit: {
        id: string;
        actorName: string;
        action: string;
        target: string;
        details: string;
        createdAt: string;
      }[];
    }>(`/api/admin/phase5/analytics?range=${encodeURIComponent(range)}`),

  // ════ Sovereign Gauntlet AI Analysis ════
  getSovereignAnalysisConfig: () =>
    req<SovereignAnalysisAccessInfo>('/api/adventure/sovereign/analysis-config'),

  recordSovereignAnalysisUsage: (payload: {
    levelId: string;
    movesAnalyzed: number;
    depthUsed: number;
    durationMs: number;
  }) =>
    req<{ ok: boolean; access: SovereignAnalysisAccessInfo }>(
      '/api/adventure/sovereign/analysis-usage',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  adminGetSovereignAnalysis: () =>
    req<{
      config: SovereignAnalysisConfig;
      metrics: {
        totalAnalyses: number;
        analysesToday: number;
        uniquePlayers: number;
        avgDurationMs: number;
        avgMovesAnalyzed: number;
        freeCount: number;
        proCount: number;
        adminCount: number;
      };
      recentLogs: Array<{
        id: string;
        userId: string;
        userName: string;
        userEmail: string;
        levelId: string;
        movesAnalyzed: number;
        depthUsed: number;
        durationMs: number;
        tier: string;
        createdAt: string;
      }>;
    }>('/api/admin/sovereign-analysis'),

  adminUpdateSovereignAnalysis: (payload: SovereignAnalysisConfig) =>
    req<{ success: boolean; config: SovereignAnalysisConfig }>('/api/admin/sovereign-analysis', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // ════ Player Adventure Notifications & Point Unlocks ════
  getAdventureNotifications: () =>
    req<{
      notifications: Array<{
        id: string;
        triggerEvent: string;
        title: string;
        body: string;
        isRead: boolean;
        createdAt: string;
      }>;
      unreadCount: number;
    }>('/api/adventure/notifications'),

  markAdventureNotificationsRead: () =>
    req<{ success: boolean }>('/api/adventure/notifications/read', { method: 'POST' }),

  unlockAdventureWorldWithPoints: (worldId: string) =>
    req<{ success: boolean; newBalance: number; worldTitle: string }>(
      `/api/adventure/worlds/${encodeURIComponent(worldId)}/unlock-with-points`,
      { method: 'POST' }
    ),

  // ════ Adventure System Control Center (Admin) ════
  adminAdvBootstrap: () =>
    req<{
      permissions: { actorName: string; roleId: string; canView: boolean; canEdit: boolean; canManage: boolean; canAdmin: boolean };
      settings: GlobalAdventureSettings;
      worlds: Array<Record<string, unknown>>;
      templates: AdventureChallengeTemplate[];
      achievements: AdventureCustomAchievement[];
      events: AdventureEvent[];
      notifications: AdventureNotificationTemplate[];
      assets: AdventureVisualAsset[];
      snapshots: AdventureConfigSnapshot[];
      recentAudit: Array<{
        id: string;
        actorName: string;
        action: string;
        target: string;
        details: string;
        createdAt: string;
      }>;
    }>('/api/admin/adventure-control/bootstrap'),

  adminAdvSearch: (q: string) =>
    req<{
      results: Array<{ kind: string; id: string; title: string; subtitle: string; section: string }>;
    }>(`/api/admin/adventure-control/search?q=${encodeURIComponent(q)}`),

  adminAdvDashboard: (params: {
    startDate?: string;
    endDate?: string;
    worldId?: string;
    levelId?: string;
    difficulty?: string;
    tier?: 'all' | 'free' | 'premium';
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, String(v));
    });
    return req<{
      kpis: {
        totalWorlds: number;
        publishedWorlds: number;
        unpublishedWorlds: number;
        totalLevels: number;
        registeredPlayers: number;
        totalPlatformUsers: number;
        activeAdventurePlayers: number;
        totalCompletedLevels: number;
        totalCompletedWorlds: number;
        avgLevelCompletionRatePct: number;
        avgStarsEarned: number;
        avgTimeSpentSec: number;
        totalXpAwarded: number;
        totalPointsAwarded: number;
        achievementsEarned: number;
        freeParticipants: number;
        proParticipants: number;
        abandonmentRatePct: number;
        analysisUsageCount: number;
        totalHintsUsed: number;
        activeEventsCount: number;
      };
      highlights: {
        mostPopularWorlds: Array<{ worldId: string; title: string; completions: number; uniquePlayers: number; completionRatePct: number }>;
        mostPopularLevels: Array<{ id: string; title: string; worldTitle: string; completions: number; attempts: number }>;
        hardestLevels: Array<{ id: string; title: string; worldTitle: string; failureRatePct: number; avgAccuracy: number; attempts: number }>;
        highestFailureLevels: Array<{ id: string; title: string; worldTitle: string; failureRatePct: number; attempts: number }>;
      };
      charts: {
        dailySeries: Array<{ date: string; completions: number; attempts: number }>;
        starDistribution: Array<{ label: string; stars: number; count: number }>;
        worldFunnel: Array<{
          worldId: string;
          worldNumber: number;
          title: string;
          themeColor?: string;
          publishedLevels: number;
          completions: number;
          uniquePlayers: number;
          worldCompletions: number;
          completionRatePct: number;
          avgStars: number;
        }>;
        tierSplit: Array<{ name: string; value: number }>;
      };
      levelBreakdown: Array<{
        id: string;
        worldId: string;
        worldTitle: string;
        levelNumber: number;
        title: string;
        difficulty: string;
        completions: number;
        attempts: number;
        wins: number;
        draws: number;
        losses: number;
        abandoned: number;
        failureRatePct: number;
        completionRatePct: number;
        avgStars: number;
        avgAccuracy: number;
        avgDurationSec: number;
      }>;
      worldFunnel: Array<Record<string, unknown>>;
    }>(`/api/admin/adventure-control/dashboard?${qs.toString()}`);
  },

  adminAdvExportCsvUrl: (params: {
    startDate?: string;
    endDate?: string;
    worldId?: string;
    tier?: string;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, String(v));
    });
    return `/api/admin/adventure-control/analytics/export?${qs.toString()}`;
  },

  adminAdvCreateWorld: (payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>('/api/admin/adventure-control/worlds', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvUpdateWorld: (worldId: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/worlds/${encodeURIComponent(worldId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminAdvDuplicateWorld: (worldId: string) =>
    req<{ success: boolean; id: string; title: string }>(
      `/api/admin/adventure-control/worlds/${encodeURIComponent(worldId)}/duplicate`,
      { method: 'POST' }
    ),

  adminAdvReorderWorlds: (worldIds: string[]) =>
    req<{ success: boolean }>('/api/admin/adventure-control/worlds/reorder', {
      method: 'POST',
      body: JSON.stringify({ worldIds }),
    }),

  adminAdvDeleteWorld: (worldId: string, force = false) =>
    req<{ success: boolean; deleted?: boolean; warning?: string; dependencies?: Record<string, number> }>(
      `/api/admin/adventure-control/worlds/${encodeURIComponent(worldId)}${force ? '?force=true' : ''}`,
      { method: 'DELETE' }
    ),

  adminAdvGetWorldLevels: (worldId: string) =>
    req<{ levels: Array<Record<string, unknown>> }>(
      `/api/admin/adventure-control/worlds/${encodeURIComponent(worldId)}/levels`
    ),

  adminAdvCreateLevel: (worldId: string, payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>(
      `/api/admin/adventure-control/worlds/${encodeURIComponent(worldId)}/levels`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  adminAdvUpdateLevel: (levelId: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/levels/${encodeURIComponent(levelId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminAdvDuplicateLevel: (levelId: string) =>
    req<{ success: boolean; id: string }>(
      `/api/admin/adventure-control/levels/${encodeURIComponent(levelId)}/duplicate`,
      { method: 'POST' }
    ),

  adminAdvReorderLevels: (worldId: string, levelIds: string[]) =>
    req<{ success: boolean }>(
      `/api/admin/adventure-control/worlds/${encodeURIComponent(worldId)}/levels/reorder`,
      { method: 'POST', body: JSON.stringify({ levelIds }) }
    ),

  adminAdvDeleteLevel: (levelId: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/levels/${encodeURIComponent(levelId)}`, {
      method: 'DELETE',
    }),

  adminAdvValidateChess: (payload: {
    fen: string;
    solutionMoves?: string[];
    acceptableLines?: string[][];
  }) =>
    req<{
      valid: boolean;
      fen: string;
      turn?: 'w' | 'b';
      legalMoves?: string[];
      pieceCount?: number;
      inCheck?: boolean;
      isGameOver?: boolean;
      moveValidationErrors: string[];
      error?: string;
    }>('/api/admin/adventure-control/validate-chess', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvCreateTemplate: (payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>('/api/admin/adventure-control/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvDeleteTemplate: (id: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminAdvInstantiateTemplate: (templateId: string, worldId: string) =>
    req<{ success: boolean; id: string }>(
      `/api/admin/adventure-control/templates/${encodeURIComponent(templateId)}/instantiate`,
      { method: 'POST', body: JSON.stringify({ worldId }) }
    ),

  adminAdvCreateAchievement: (payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>('/api/admin/adventure-control/achievements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvUpdateAchievement: (id: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/achievements/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminAdvDeleteAchievement: (id: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/achievements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminAdvSimulateScoring: (payload: {
    worldId?: string;
    levelId?: string;
    accuracy: number;
    hintsUsed: number;
    movesTaken: number;
    isFirstCompletion?: boolean;
    prevStars?: number;
  }) =>
    req<{
      stars: number;
      xpBase: number;
      xpFinal: number;
      pointsBase: number;
      pointsFinal: number;
      score: number;
      xpMultiplier: number;
      pointsMultiplier: number;
      activeEvents: string[];
      rulesUsed: Record<string, number>;
    }>('/api/admin/adventure-control/simulate-scoring', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvPreviewPersona: (persona: 'new_player' | 'free_user' | 'premium_user' | 'returning_player') =>
    req<{
      persona: string;
      assumedStars: number;
      assumedXp: number;
      isPremium: boolean;
      worlds: Array<{
        id: string;
        worldNumber: number;
        title: string;
        isPublished: boolean;
        isActive: boolean;
        isSecret: boolean;
        unlockType: string;
        wouldBeUnlocked: boolean;
        lockReason: string;
      }>;
    }>(`/api/admin/adventure-control/preview-persona?persona=${encodeURIComponent(persona)}`),

  adminAdvCreateEvent: (payload: Record<string, unknown>) =>
    req<{ success: boolean; id: string }>('/api/admin/adventure-control/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvUpdateEvent: (id: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/events/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminAdvDeleteEvent: (id: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/events/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminAdvUpdateNotification: (id: string, payload: Record<string, unknown>) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/notifications/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  adminAdvUploadAsset: (payload: {
    name: string;
    category: 'world_banner' | 'world_bg' | 'intro_art' | 'icon' | 'completion_art';
    dataUrl: string;
  }) =>
    req<{ success: boolean; asset: AdventureVisualAsset }>('/api/admin/adventure-control/assets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvDeleteAsset: (id: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/assets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminAdvGetPlayers: (q = '') =>
    req<{
      players: Array<{
        id: string;
        name: string;
        email: string;
        role: string;
        subscription: string;
        xp: number;
        pointsBalance: number;
        completedLevels: number;
        totalStars: number;
        failedAttempts: number;
        avgDurationSec: number;
        activeLevelId: string | null;
        lastActivityAt: string;
      }>;
    }>(`/api/admin/adventure-control/players?q=${encodeURIComponent(q)}`),

  adminAdvGetPlayerDetail: (userId: string) =>
    req<{
      player: {
        id: string;
        name: string;
        email: string;
        role: string;
        subscription: string;
        xp: number;
        pointsBalance: number;
        lastSeenAt: string;
      };
      worlds: Array<Record<string, unknown>>;
      progress: Array<Record<string, unknown>>;
      attempts: Array<Record<string, unknown>>;
      levelOverrides: Array<{ level_id: string; access_mode: string }>;
      customAchievementsEarned: Array<{ achievement_id: string; granted_via: string; granted_at: string }>;
      snapshots: Array<{ id: string; actor_name: string; reason: string; created_at: string }>;
      note: { note: string; updated_by: string; updated_at: string };
    }>(`/api/admin/adventure-control/players/${encodeURIComponent(userId)}`),

  adminAdvSetPlayerWorldAccess: (userId: string, worldId: string, mode: 'grant' | 'revoke' | 'clear') =>
    req<{ success: boolean }>(`/api/admin/adventure-control/players/${encodeURIComponent(userId)}/world-access`, {
      method: 'POST',
      body: JSON.stringify({ worldId, mode }),
    }),

  adminAdvSetPlayerLevelAccess: (userId: string, levelId: string, mode: 'grant' | 'revoke' | 'clear') =>
    req<{ success: boolean }>(`/api/admin/adventure-control/players/${encodeURIComponent(userId)}/level-access`, {
      method: 'POST',
      body: JSON.stringify({ levelId, mode }),
    }),

  adminAdvGrantPlayerAchievement: (userId: string, achievementId: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/players/${encodeURIComponent(userId)}/grant-achievement`, {
      method: 'POST',
      body: JSON.stringify({ achievementId }),
    }),

  adminAdvGrantPlayerReward: (userId: string, payload: { xpDelta: number; pointsDelta: number; reason: string }) =>
    req<{ success: boolean; xp: number; pointsBalance: number }>(
      `/api/admin/adventure-control/players/${encodeURIComponent(userId)}/grant-reward`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  adminAdvResetPlayerProgress: (
    userId: string,
    payload: { scope: 'all' | 'world' | 'level'; worldId?: string; levelId?: string; reason?: string }
  ) =>
    req<{ success: boolean; snapshotId: string }>(
      `/api/admin/adventure-control/players/${encodeURIComponent(userId)}/reset-progress`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  adminAdvRestorePlayerSnapshot: (snapshotId: string) =>
    req<{ success: boolean }>('/api/admin/adventure-control/players/restore-snapshot', {
      method: 'POST',
      body: JSON.stringify({ snapshotId }),
    }),

  adminAdvSavePlayerNote: (userId: string, note: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/players/${encodeURIComponent(userId)}/note`, {
      method: 'PUT',
      body: JSON.stringify({ note }),
    }),

  adminAdvRunDiagnostics: () =>
    req<{
      scannedAt: string;
      totalIssues: number;
      criticalCount: number;
      warningCount: number;
      infoCount: number;
      issues: AdventureDiagnosticIssue[];
    }>('/api/admin/adventure-control/diagnostics/run', { method: 'POST' }),

  adminAdvSandboxSimulateRun: (payload: { levelId: string; moves?: string[] }) =>
    req<{
      success: boolean;
      levelTitle: string;
      playMode: string;
      fenValid: boolean;
      solutionValidation: Record<string, unknown>;
      simulatedMovesApplied: string[];
      invalidMove?: string;
      finalFen?: string;
      inCheck?: boolean;
      isCheckmate?: boolean;
      scoringPreview: Record<string, unknown>;
    }>('/api/admin/adventure-control/sandbox/simulate-run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvSaveSettings: (payload: Partial<GlobalAdventureSettings>) =>
    req<{ success: boolean; settings: GlobalAdventureSettings; snapshotId?: string }>(
      '/api/admin/adventure-control/settings',
      { method: 'PUT', body: JSON.stringify(payload) }
    ),

  adminAdvCreateSnapshot: (label: string) =>
    req<{ success: boolean; snapshot: AdventureConfigSnapshot }>('/api/admin/adventure-control/snapshots', {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),

  adminAdvRestoreSnapshot: (id: string) =>
    req<{ success: boolean }>(`/api/admin/adventure-control/snapshots/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    }),

  // ── Adventure Ops: Command Center, Simulator, Health, Safety & Governance ──
  adminAdvOpsCommandCenter: () =>
    req<{
      overallStatus: 'green' | 'yellow' | 'red';
      emergencyLockdownAll: boolean;
      counts: {
        errors: number;
        warnings: number;
        worldsNeedingReview: number;
        totalWorlds: number;
        stuckLevels: number;
        stuckPlayers: number;
        activeLockdowns: number;
        pendingApprovals: number;
        activePlayersNow: number;
        failedAutoTests: number;
      };
      worldHealth: Array<{
        worldId: string;
        worldNumber: number;
        title: string;
        status: 'green' | 'yellow' | 'red';
        lockedDown: boolean;
        lockedLevelsCount: number;
        levelsCount: number;
        publishedLevelsCount: number;
        errors: number;
        warnings: number;
        issues: Array<{ id: string; severity: string; message: string; suggestion: string; targetTitle: string }>;
      }>;
      topWarnings: Array<{ id: string; severity: string; category: string; targetTitle: string; message: string; suggestion: string }>;
      lastTestRun: { id: string; totalLevels: number; passedCount: number; warningCount: number; failedCount: number; createdAt: string } | null;
      activeLockdowns: Array<{ id: string; scope: string; targetId: string; targetTitle: string; reason: string; lockedBy: string; createdAt: string }>;
      pendingApprovals: Array<{ id: string; actionType: string; targetLabel: string; summary: string; requestedBy: string; createdAt: string }>;
      recentChanges: Array<{ id: string; entityType: string; entityId: string; entityTitle: string; action: string; actorName: string; note: string; createdAt: string }>;
      recentAudit: Array<{ id: string; actorName: string; action: string; target: string; details: string; createdAt: string }>;
      automations: Array<{ id: string; name: string; taskType: string; scheduleCron: string; enabled: boolean; lastRunAt: string | null; lastStatus: string | null }>;
    }>('/api/admin/adventure-ops/command-center'),

  adminAdvOpsSimulateJourney: (payload: {
    persona: 'beginner' | 'intermediate' | 'master' | 'grandmaster';
    subscription: 'free' | 'premium';
    startingXp: number;
    startingPoints: number;
    xpMultiplierOverride?: number;
    pointsMultiplierOverride?: number;
    aiDifficultyOverride?: string;
    ignorePremiumLock?: boolean;
    ignoreSequentialLock?: boolean;
    simulatedAccuracy?: number;
    simulatedHints?: number;
    simulatedElapsedSec?: number;
    autoCompleteWorldIds?: string[];
  }) =>
    req<{
      simulationOnly: true;
      mutatedDatabase: false;
      persona: string;
      subscription: string;
      multipliers: { xpMult: number; ptsMult: number };
      totals: {
        startingXp: number;
        endingXp: number;
        xpGained: number;
        startingPoints: number;
        endingPoints: number;
        pointsGained: number;
        starsEarned: number;
        levelsCompleted: number;
        totalPublishedLevels: number;
        worldsCompleted: number;
        totalWorlds: number;
      };
      achievementsUnlocked: Array<{ id: string; title: string; xp: number; points: number }>;
      worlds: Array<{
        worldId: string;
        worldNumber: number;
        title: string;
        themeColor: string;
        unlocked: boolean;
        lockReasons: string[];
        worldCompleted: boolean;
        worldBonusXp: number;
        worldBonusPts: number;
        levels: Array<{
          levelId: string;
          levelNumber: number;
          title: string;
          playMode: string;
          fenStart: string;
          aiDifficultyEffective: string;
          unlocked: boolean;
          lockReason: string;
          simulatedOutcome: 'completed' | 'locked' | 'skipped';
          starsEarned: number;
          xpEarned: number;
          pointsEarned: number;
          winChanceEstimatePct: number;
        }>;
      }>;
    }>('/api/admin/adventure-ops/simulator/journey', { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsHealth: () =>
    req<{
      checkedAt: string;
      overallStatus: 'green' | 'yellow' | 'red';
      totalErrors: number;
      totalWarnings: number;
      totalInfos: number;
      duplicateRewardsCount: number;
      worldHealth: Array<{
        worldId: string;
        worldNumber: number;
        title: string;
        status: 'green' | 'yellow' | 'red';
        lockedDown: boolean;
        levelsCount: number;
        publishedLevelsCount: number;
        errors: number;
        warnings: number;
      }>;
      issues: Array<{ id: string; severity: string; category: string; targetType: string; targetId: string; targetTitle: string; message: string; suggestion: string }>;
      lastTestRun: { id: string; totalLevels: number; passedCount: number; warningCount: number; failedCount: number; createdAt: string } | null;
    }>('/api/admin/adventure-ops/health'),

  adminAdvOpsRunTests: () =>
    req<{
      id: string;
      totalWorlds: number;
      totalLevels: number;
      passedCount: number;
      warningCount: number;
      failedCount: number;
      durationMs: number;
      triggeredBy: string;
      results: Array<{
        levelId: string;
        worldTitle: string;
        title: string;
        playMode: string;
        status: 'pass' | 'warning' | 'fail';
        checks: Array<{ name: string; ok: boolean; detail: string }>;
      }>;
      createdAt: string;
    }>('/api/admin/adventure-ops/tests/run', { method: 'POST' }),

  adminAdvOpsTestHistory: () =>
    req<{
      runs: Array<{ id: string; totalWorlds: number; totalLevels: number; passedCount: number; warningCount: number; failedCount: number; durationMs: number; triggeredBy: string; createdAt: string }>;
    }>('/api/admin/adventure-ops/tests/history'),

  adminAdvOpsHistory: (entityType?: string) =>
    req<{
      history: Array<{
        id: string;
        entityType: string;
        entityId: string;
        entityTitle: string;
        action: string;
        actorName: string;
        note: string;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
        createdAt: string;
      }>;
    }>(`/api/admin/adventure-ops/history${entityType ? `?entityType=${encodeURIComponent(entityType)}` : ''}`),

  adminAdvOpsRollbackHistory: (id: string) =>
    req<{ reverted: boolean; entityType: string; entityId: string }>(
      `/api/admin/adventure-ops/history/${encodeURIComponent(id)}/rollback`,
      { method: 'POST' }
    ),

  adminAdvOpsVersions: () =>
    req<{
      versions: Array<{
        id: string;
        entityType: string;
        entityId: string;
        versionNumber: number;
        label: string;
        status: string;
        authorName: string;
        notes: string;
        scheduledPublishAt: string | null;
        publishedAt: string | null;
        createdAt: string;
      }>;
    }>('/api/admin/adventure-ops/versions'),

  adminAdvOpsCreateVersion: (payload: { entityType: 'world' | 'level'; entityId: string; label: string; notes?: string; scheduledPublishAt?: string | null }) =>
    req<{ id: string; versionNumber: number }>('/api/admin/adventure-ops/versions', { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsPublishVersion: (id: string) =>
    req<{ ok: boolean; publishedAt: string }>(`/api/admin/adventure-ops/versions/${encodeURIComponent(id)}/publish`, { method: 'POST' }),

  adminAdvOpsBackups: () =>
    req<{
      backups: Array<{
        id: string;
        label: string;
        scope: string;
        checksum: string;
        sizeBytes: number;
        verified: boolean;
        status: string;
        createdBy: string;
        createdAt: string;
      }>;
    }>('/api/admin/adventure-ops/backups'),

  adminAdvOpsCreateBackup: (payload: { label: string; scope: 'full_config' | 'worlds_only' | 'levels_only' }) =>
    req<{ backup: { id: string; label: string; checksum: string; sizeBytes: number } }>('/api/admin/adventure-ops/backups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminAdvOpsVerifyBackup: (id: string) =>
    req<{ backupId: string; label: string; valid: boolean; expectedChecksum: string; computedChecksum: string }>(
      `/api/admin/adventure-ops/backups/${encodeURIComponent(id)}/verify`,
      { method: 'POST' }
    ),

  adminAdvOpsRestoreBackup: (id: string, payload: { restoreTarget: 'config_only' | 'single_world' | 'single_level'; targetId?: string }) =>
    req<{ restored: boolean; scope: string; untouchedPlayerData: boolean }>(
      `/api/admin/adventure-ops/backups/${encodeURIComponent(id)}/restore`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  adminAdvOpsDependencies: () =>
    req<{
      nodes: Array<{
        id: string;
        worldNumber: number;
        title: string;
        themeColor: string;
        unlockType: string;
        isPremium: boolean;
        isPublished: boolean;
        isActive: boolean;
        prereqWorldId: string | null;
        requiredStars: number;
        requiredXp: number;
        pointsCost: number;
        levelsCount: number;
        inCycle: boolean;
      }>;
      edges: Array<{ from: string; to: string; kind: string; valid: boolean; circular: boolean }>;
      circularChains: string[][];
    }>('/api/admin/adventure-ops/dependencies'),

  adminAdvOpsSetWorldDep: (worldId: string, prereqWorldId: string | null) =>
    req<{ circularChains: string[][] }>(`/api/admin/adventure-ops/dependencies/world/${encodeURIComponent(worldId)}`, {
      method: 'PUT',
      body: JSON.stringify({ prereqWorldId }),
    }),

  adminAdvOpsInspectPlayer: (userId: string, impersonate = false) =>
    req<{
      player: { id: string; name: string; email: string; subscription: string; xp: number; pointsBalance: number; totalStars: number; completedLevels: number };
      readOnlyPreview: true;
      stuckLevels: Array<{ levelId: string; title: string; failedAttempts: number }>;
      journey: Array<{
        worldId: string;
        worldNumber: number;
        title: string;
        unlocked: boolean;
        lockReasons: string[];
        completedCount: number;
        totalCount: number;
        levels: Array<{ levelId: string; levelNumber: number; title: string; completed: boolean; stars: number; attempts: number; failedAttempts: number; unlocked: boolean; lockReason: string }>;
      }>;
      recentAttempts: Array<{ id: string; levelId: string; levelTitle: string; outcome: string; stars: number; hintsUsed: number; durationSec: number; abandoned: boolean; createdAt: string }>;
    }>(`/api/admin/adventure-ops/inspector/${encodeURIComponent(userId)}${impersonate ? '?impersonate=true' : ''}`),

  adminAdvOpsCalibration: () =>
    req<{
      generatedAt: string;
      flaggedCount: number;
      items: Array<{
        levelId: string;
        worldTitle: string;
        title: string;
        assignedDifficulty: string;
        difficultyRank: string;
        attempts: number;
        wins: number;
        winRatePct: number | null;
        avgDurationSec: number;
        avgHintsUsed: number;
        status: 'aligned' | 'too_hard' | 'too_easy' | 'insufficient_data';
        recommendation: string;
      }>;
    }>('/api/admin/adventure-ops/calibration'),

  adminAdvOpsStuck: () =>
    req<{
      thresholds: { minFailedAttempts: number; maxAvgDurationSec: number; minHintsPerAttempt: number; maxAbandonmentRatePct: number };
      flaggedLevels: Array<{ levelId: string; worldTitle: string; title: string; attempts: number; fails: number; abandonPct: number; avgDurationSec: number; avgHints: number; flags: string[]; suggestion: string }>;
      stuckPlayers: Array<{ userId: string; playerName: string; levelId: string; levelTitle: string; failedAttempts: number }>;
    }>('/api/admin/adventure-ops/stuck'),

  adminAdvOpsSaveStuckThresholds: (payload: { minFailedAttempts?: number; maxAvgDurationSec?: number; minHintsPerAttempt?: number; maxAbandonmentRatePct?: number }) =>
    req<{ thresholds: Record<string, number> }>('/api/admin/adventure-ops/stuck/thresholds', { method: 'PUT', body: JSON.stringify(payload) }),

  adminAdvOpsLive: () =>
    req<{
      capturedAt: string;
      activeSessionsCount: number;
      worldsActive: Array<{ worldId: string; worldTitle: string; playersNow: number }>;
      sessions: Array<{ userId: string; playerName: string; worldTitle: string; levelTitle: string; hintsUsed: number; updatedAt: string }>;
    }>('/api/admin/adventure-ops/live'),

  adminAdvOpsJourneyAnalytics: () =>
    req<{
      totalPlayers: number;
      funnel: Array<{ worldId: string; title: string; entered: number; progressed: number; completedRatePct: number; abandonRatePct: number; levelsCount: number }>;
    }>('/api/admin/adventure-ops/journey-analytics'),

  adminAdvOpsEconomy: () =>
    req<{
      totalXpEarned: number;
      totalPointsIssued: number;
      totalPointsSpent: number;
      netPointsBalanceImpact: number;
      compensationsCount: number;
      duplicateAlerts: Array<{ user_id: string; reference_key: string; c: number }>;
      byWorld: Array<{ worldId: string; title: string; levelsCount: number; potentialXp: number; potentialPoints: number; completions: number }>;
      recentCompensations: Array<{ id: string; userId: string; playerName: string; xpDelta: number; pointsDelta: number; reason: string; referenceIssue: string; issuedBy: string; createdAt: string }>;
    }>('/api/admin/adventure-ops/economy'),

  adminAdvOpsCompensate: (payload: { userId: string; xpDelta: number; pointsDelta: number; reason: string; referenceIssue?: string }) =>
    req<{ id: string; playerName: string }>('/api/admin/adventure-ops/compensations', { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsExperiments: () =>
    req<{
      experiments: Array<{
        id: string;
        name: string;
        targetType: string;
        targetId: string;
        metric: string;
        status: string;
        variantALabel: string;
        variantBLabel: string;
        winner: string | null;
        notes: string;
        createdBy: string;
        createdAt: string;
      }>;
    }>('/api/admin/adventure-ops/experiments'),

  adminAdvOpsCreateExperiment: (payload: { name: string; targetType: 'level' | 'world' | 'global'; targetId?: string; metric: 'completion_rate' | 'avg_stars' | 'retention' | 'avg_duration'; variantALabel: string; variantBLabel: string; notes?: string }) =>
    req<{ id: string }>('/api/admin/adventure-ops/experiments', { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsUpdateExperiment: (id: string, payload: { status?: 'draft' | 'running' | 'paused' | 'completed' | 'archived'; winner?: 'A' | 'B' | 'tie' | null }) =>
    req<{ ok: boolean }>(`/api/admin/adventure-ops/experiments/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  adminAdvOpsToggles: () => req<{ toggles: Record<string, boolean> }>('/api/admin/adventure-ops/toggles'),
  adminAdvOpsSaveToggles: (payload: Record<string, boolean>) =>
    req<{ toggles: Record<string, boolean> }>('/api/admin/adventure-ops/toggles', { method: 'PUT', body: JSON.stringify(payload) }),

  adminAdvOpsLockdowns: () =>
    req<{
      lockdowns: Array<{ id: string; scope: string; targetId: string; targetTitle: string; reason: string; active: boolean; lockedBy: string; createdAt: string }>;
    }>('/api/admin/adventure-ops/lockdowns'),

  adminAdvOpsCreateLockdown: (payload: { scope: 'all' | 'world' | 'level' | 'events'; targetId: string; targetTitle: string; reason: string }) =>
    req<{ id: string }>('/api/admin/adventure-ops/lockdowns', { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsLiftLockdown: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/adventure-ops/lockdowns/${encodeURIComponent(id)}/lift`, { method: 'POST' }),

  adminAdvOpsApprovals: () =>
    req<{
      approvals: Array<{ id: string; actionType: string; targetLabel: string; summary: string; status: string; requestedBy: string; reviewedBy: string | null; reviewNote: string; createdAt: string }>;
    }>('/api/admin/adventure-ops/approvals'),

  adminAdvOpsCreateApproval: (payload: { actionType: string; targetLabel: string; summary: string }) =>
    req<{ id: string }>('/api/admin/adventure-ops/approvals', { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsDecideApproval: (id: string, payload: { decision: 'approved' | 'rejected'; reviewNote?: string }) =>
    req<{ ok: boolean }>(`/api/admin/adventure-ops/approvals/${encodeURIComponent(id)}/decide`, { method: 'POST', body: JSON.stringify(payload) }),

  adminAdvOpsPermissions: () =>
    req<{
      roles: Array<{
        id: string;
        name: string;
        description: string;
        isSystem: boolean;
        wildcard: boolean;
        adventurePermissions: { view: boolean; edit: boolean; manage: boolean; admin: boolean };
      }>;
    }>('/api/admin/adventure-ops/permissions'),

  adminAdvOpsUpdatePermission: (roleId: string, payload: { view: boolean; edit: boolean; manage: boolean; admin: boolean }) =>
    req<{ ok: boolean }>(`/api/admin/adventure-ops/permissions/${encodeURIComponent(roleId)}`, { method: 'PUT', body: JSON.stringify(payload) }),

  adminAdvOpsAutomations: () =>
    req<{
      tasks: Array<{ id: string; name: string; taskType: string; scheduleCron: string; enabled: boolean; lastRunAt: string | null; lastStatus: string | null }>;
      logs: Array<{ id: string; taskName: string; status: string; summary: string; durationMs: number; triggeredBy: string; createdAt: string }>;
    }>('/api/admin/adventure-ops/automations'),

  adminAdvOpsRunAutomation: (id: string) =>
    req<{ automationId: string; status: string; summary: string; durationMs: number }>(`/api/admin/adventure-ops/automations/${encodeURIComponent(id)}/run`, { method: 'POST' }),

  adminAdvOpsToggleAutomation: (id: string, enabled: boolean) =>
    req<{ ok: boolean }>(`/api/admin/adventure-ops/automations/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),

  // Storage Audit & Management
  adminStorageAudit: () =>
    req<{
      scannedAt: string;
      config: {
        budgetBytes: number;
        warningThresholds: number[];
        externalGcsBytes: number | null;
        externalArtifactRegistryBytes: number | null;
        externalVersionedBytes: number | null;
        externalSoftDeletedBytes: number | null;
        externalLastUpdatedAt: string | null;
        maxUploadBytes: number;
        deduplicateUploads: boolean;
        defaultUploadVisibility: 'private' | 'public-read';
        updatedAt: string;
      };
      infrastructure: {
        firebaseProjectId: string | null;
        firestoreDatabaseId: string | null;
        declaredStorageBucket: string | null;
        appUsesGcsSdk: boolean;
        primaryBackendDb: string;
        cloudSyncDb: string;
        externalMetricsConnected: boolean;
        note: string;
      };
      totals: {
        totalWorkspaceBytes: number;
        totalSourceBytes: number;
        totalDistBytes: number;
        mediaBytes: number;
        sqliteBytes: number;
        unreferencedBytes: number;
        oversizedBytes: number;
        duplicateBytes: number;
        duplicateGroupsCount: number;
        objectCount: number;
        sourceObjectCount: number;
        base64InDbBytes: number;
        visualAssetsCount: number;
        dbBackupsCount: number;
        dbBackupsBytes: number;
        adventureBackupsCount: number;
        adventureBackupsBytes: number;
        duplicateAnalyzedGames: number;
        measuredForBudgetBytes: number;
        budgetPct: number;
        activeThreshold: number | null;
      };
      usageByCategory: Array<{ category: string; bytes: number; count: number }>;
      largestFiles: Array<{
        path: string;
        sizeBytes: number;
        category: string;
        mimeGuess: string;
        sha256: string;
        modifiedAt: string;
        scope: string;
        referenced: boolean;
        reviewFlag: 'none' | 'unreferenced' | 'oversized' | 'duplicate' | 'build_copy';
        recommendation: string;
      }>;
      reviewCandidates: Array<{
        path: string;
        sizeBytes: number;
        category: string;
        reviewFlag: 'none' | 'unreferenced' | 'oversized' | 'duplicate' | 'build_copy';
        recommendation: string;
      }>;
      duplicateGroups: Array<{ sha256: string; sizeBytes: number; paths: string[]; wastedBytes: number }>;
      sqliteTables: Array<{ table: string; rows: number; bytes: number; category: string }>;
      recentUploads: Array<{
        id: string;
        canonicalPath: string;
        folder: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
        sha256: string;
        visibility: 'private' | 'public-read';
        sourceFeature: string;
        storageBackend: 'sqlite_temp' | 'gcs';
        uploadedBy: string;
        createdAt: string;
      }>;
      canonicalFolders: Array<{
        folder: string;
        purpose: string;
        visibility: string;
        cacheControl: string;
        lifecyclePolicy: string;
        allowedTypes: string;
        maxSizeMb: number;
      }>;
      recommendations: Array<{
        id: string;
        priority: 'high' | 'medium' | 'low';
        category: string;
        title: string;
        detail: string;
        estimatedSavingsBytes: number;
        safeAction: string;
        requiresApproval: boolean;
      }>;
      snapshots: Array<{
        id: string;
        totalWorkspaceBytes: number;
        sqliteBytes: number;
        mediaBytes: number;
        unreferencedBytes: number;
        duplicateBytes: number;
        externalGcsBytes: number | null;
        objectCount: number;
        actorName: string;
        createdAt: string;
      }>;
      gcloudCommands: {
        listBuckets: string;
        measureUsage: string;
        findAllBucketSizes: string;
        inspectArtifactRegistry: string;
        lifecycleJson: string;
        artifactCleanupPolicyJson: string;
      };
    }>('/api/admin/storage/audit'),

  adminStorageSaveConfig: (payload: {
    budgetBytes?: number;
    warningThresholds?: number[];
    externalGcsBytes?: number | null;
    externalArtifactRegistryBytes?: number | null;
    externalVersionedBytes?: number | null;
    externalSoftDeletedBytes?: number | null;
    maxUploadBytes?: number;
    deduplicateUploads?: boolean;
    defaultUploadVisibility?: 'private' | 'public-read';
  }) => req<{ ok: boolean }>('/api/admin/storage/config', { method: 'PUT', body: JSON.stringify(payload) }),

  adminStorageRecordSnapshot: () =>
    req<{ snapshot: { id: string; createdAt: string } }>('/api/admin/storage/snapshots', { method: 'POST' }),

  adminStorageExportReportUrl: () => '/api/admin/storage/export-report',

  adminPerformanceMetrics: () =>
    req<PerformanceDashboardData>('/api/admin/performance/metrics'),
};

export interface PerformanceDashboardData {
  uptimeSec: number;
  serverBootTimeIso: string;
  coldStartCompleted: boolean;
  memoryUsage: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
  coreWebVitalsTargets: Array<{
    metric: string;
    target: string;
    status: 'optimal' | 'acceptable' | 'needs_improvement';
    currentScore: string;
    tip: string;
  }>;
  apiStats: {
    sampledRequests: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    slowestEndpoints: Array<{
      path: string;
      calls: number;
      avgMs: number;
      maxMs: number;
    }>;
  };
  chunks: Array<{
    name: string;
    sizeBytes: number;
    sizeKb: number;
  }>;
  cachingPolicies: Array<{
    path: string;
    policy: string;
    purpose: string;
  }>;
}

export const api = academyApi;



