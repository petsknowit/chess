import {
  DEFAULT_PREFERENCES,
  type AcademyUser,
  type FreeAllowanceConfig,
  type Opening,
  type OpeningAllowanceSummary,
  type OpeningDifficulty,
  type OpeningEntitlementStatus,
  type UserOpeningEntitlement,
} from './types.ts';

export const GUEST_USER_ID = 'visitor_local';

export const FREE_GUEST_ALLOWANCE: FreeAllowanceConfig = {
  Beginner: 6,
  Intermediate: 2,
  Advanced: 2,
};

export const FREE_GUEST_OPENING_LIMIT =
  FREE_GUEST_ALLOWANCE.Beginner + FREE_GUEST_ALLOWANCE.Intermediate + FREE_GUEST_ALLOWANCE.Advanced;

const GUEST_STATE_KEY = 'gambit_visitor_state_v1';
const GUEST_ENTITLEMENTS_KEY = 'gambit_visitor_opening_entitlements_v1';

export function isGuestUser(user: AcademyUser | null | undefined): boolean {
  return !user || user.id === GUEST_USER_ID;
}

export function createInitialGuestUser(): AcademyUser {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  return {
    id: GUEST_USER_ID,
    name: 'Guest Player',
    email: '',
    role: 'learner',
    subscription: 'free',
    subscriptionPlan: null,
    subscriptionEndsAt: null,
    xp: 0,
    streakDays: 1,
    lastActiveDate: today,
    studyMinutes: 0,
    dailyGoalXp: 100,
    dailyXpEarned: 0,
    publicProfile: false,
    favorites: [],
    recentOpenings: [],
    activityLog: [],
    challengeStats: { correct: 0, incorrect: 0, totalMs: 0 },
    quizHistory: [],
    mastery: {},
    reviewQueue: [],
    achievements: [],
    games: [],
    preferences: { ...DEFAULT_PREFERENCES },
    dailyChallengeDoneDate: null,
    createdAt: now,
  };
}

const GUEST_CARTOON_DEFAULT_FLAG = 'gambit_cartoon_default_v1';

export function loadGuestUser(): AcademyUser {
  try {
    const raw = window.localStorage.getItem(GUEST_STATE_KEY);
    if (!raw) {
      window.localStorage.setItem(GUEST_CARTOON_DEFAULT_FLAG, '1');
      return createInitialGuestUser();
    }
    const parsed = JSON.parse(raw) as Partial<AcademyUser>;
    const mergedPrefs = { ...DEFAULT_PREFERENCES, ...(parsed.preferences || {}) };
    if (!window.localStorage.getItem(GUEST_CARTOON_DEFAULT_FLAG)) {
      window.localStorage.setItem(GUEST_CARTOON_DEFAULT_FLAG, '1');
      if (!parsed.preferences?.appearanceMode || parsed.preferences.appearanceMode === 'classic') {
        mergedPrefs.appearanceMode = 'cartoon';
        mergedPrefs.cartoonPresetId = mergedPrefs.cartoonPresetId || 'candy_pop';
        mergedPrefs.pieceStyle = 'cartoon';
      }
    }
    return {
      ...createInitialGuestUser(),
      ...parsed,
      id: GUEST_USER_ID,
      role: 'learner',
      subscription: 'free',
      preferences: mergedPrefs,
    };
  } catch {
    return createInitialGuestUser();
  }
}

export function saveGuestUser(user: AcademyUser): void {
  try {
    window.localStorage.setItem(GUEST_STATE_KEY, JSON.stringify({ ...user, id: GUEST_USER_ID, role: 'learner' }));
  } catch {
    // ignore storage quota errors
  }
}

export function clearGuestUser(): void {
  try {
    window.localStorage.removeItem(GUEST_STATE_KEY);
    window.localStorage.removeItem(GUEST_ENTITLEMENTS_KEY);
  } catch {
    // ignore
  }
}

export function loadGuestEntitlements(): Record<string, UserOpeningEntitlement> {
  try {
    const raw = window.localStorage.getItem(GUEST_ENTITLEMENTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, UserOpeningEntitlement>;
  } catch {
    return {};
  }
}

export function saveGuestEntitlements(map: Record<string, UserOpeningEntitlement>): void {
  try {
    window.localStorage.setItem(GUEST_ENTITLEMENTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getAllowanceExhaustedMessage(difficulty: OpeningDifficulty): string {
  if (difficulty === 'Beginner') {
    return "You've explored all six of your free beginner openings! You can continue practicing those openings as often as you like. Upgrade to Premium to discover more beginner openings and additional learning material.";
  }
  if (difficulty === 'Intermediate') {
    return "You've used your two free intermediate opening selections. Your existing intermediate openings are still available for unlimited practice. Upgrade to explore more intermediate openings.";
  }
  return "You've explored your two free advanced openings! Keep practicing the ones you've selected or upgrade to access the full advanced opening library.";
}

export function getGuestAllowanceSummary(
  user: AcademyUser | null | undefined,
  openings: Opening[]
): OpeningAllowanceSummary {
  const stored = loadGuestEntitlements();
  const merged: Record<string, UserOpeningEntitlement> = { ...stored };
  const opMap = new Map(openings.map((o) => [o.id, o]));
  const now = new Date().toISOString();

  // Preserve any previously practiced guest openings without resetting progress
  if (user?.mastery) {
    for (const [id, m] of Object.entries(user.mastery)) {
      if (!merged[id] && (m?.lessonCompleted || (m?.variationsCompleted?.length || 0) > 0 || (m?.masteryScore || 0) > 0)) {
        const op = opMap.get(id);
        merged[id] = {
          openingId: id,
          difficulty: op?.difficulty || 'Beginner',
          accessSource: 'free_allowance',
          firstAccessedAt: m?.lastPracticedAt || now,
          lastPracticedAt: m?.lastPracticedAt || now,
          practiceSessions: 1,
          replayCount: 0,
          completed: Boolean(m?.lessonCompleted),
          classifiedUncertain: !op,
        };
      }
    }
  }

  const byDifficulty: OpeningAllowanceSummary['byDifficulty'] = {
    Beginner: { difficulty: 'Beginner', limit: FREE_GUEST_ALLOWANCE.Beginner, used: 0, remaining: FREE_GUEST_ALLOWANCE.Beginner, selectedOpeningIds: [] },
    Intermediate: { difficulty: 'Intermediate', limit: FREE_GUEST_ALLOWANCE.Intermediate, used: 0, remaining: FREE_GUEST_ALLOWANCE.Intermediate, selectedOpeningIds: [] },
    Advanced: { difficulty: 'Advanced', limit: FREE_GUEST_ALLOWANCE.Advanced, used: 0, remaining: FREE_GUEST_ALLOWANCE.Advanced, selectedOpeningIds: [] },
  };

  let totalPracticeSessions = 0;
  let totalReplays = 0;

  for (const ent of Object.values(merged)) {
    totalPracticeSessions += ent.practiceSessions || 0;
    totalReplays += ent.replayCount || 0;
    const bucket = byDifficulty[ent.difficulty];
    if (bucket && ent.accessSource === 'free_allowance') {
      bucket.selectedOpeningIds.push(ent.openingId);
    }
  }

  for (const diff of ['Beginner', 'Intermediate', 'Advanced'] as const) {
    const b = byDifficulty[diff];
    b.used = b.selectedOpeningIds.length;
    b.remaining = Math.max(0, b.limit - b.used);
  }

  const statuses: Record<string, OpeningEntitlementStatus> = {};
  for (const op of openings) {
    if (merged[op.id]) {
      statuses[op.id] = 'already_selected';
    } else if (byDifficulty[op.difficulty].remaining > 0) {
      statuses[op.id] = 'available_free';
    } else {
      statuses[op.id] = op.premium ? 'premium_only' : 'locked';
    }
  }

  return {
    config: { ...FREE_GUEST_ALLOWANCE },
    byDifficulty,
    totalUniqueAccessed: Object.keys(merged).length,
    totalPracticeSessions,
    totalReplays,
    isPremium: false,
    isAdmin: false,
    entitlements: merged,
    statuses,
  };
}

export function selectGuestOpening(
  opening: Opening,
  user: AcademyUser | null | undefined,
  openings: Opening[]
): { ok: true; alreadySelected: boolean; summary: OpeningAllowanceSummary } | { ok: false; message: string; summary: OpeningAllowanceSummary } {
  const summary = getGuestAllowanceSummary(user, openings);
  const current = { ...summary.entitlements };
  const now = new Date().toISOString();

  if (current[opening.id]) {
    current[opening.id] = {
      ...current[opening.id],
      lastPracticedAt: now,
      practiceSessions: (current[opening.id].practiceSessions || 0) + 1,
      replayCount: (current[opening.id].replayCount || 0) + 1,
    };
    saveGuestEntitlements(current);
    return { ok: true, alreadySelected: true, summary: getGuestAllowanceSummary(user, openings) };
  }

  const bucket = summary.byDifficulty[opening.difficulty];
  if (bucket.remaining <= 0) {
    return { ok: false, message: getAllowanceExhaustedMessage(opening.difficulty), summary };
  }

  current[opening.id] = {
    openingId: opening.id,
    difficulty: opening.difficulty,
    accessSource: 'free_allowance',
    firstAccessedAt: now,
    lastPracticedAt: now,
    practiceSessions: 1,
    replayCount: 0,
    completed: false,
    classifiedUncertain: false,
  };
  saveGuestEntitlements(current);
  return { ok: true, alreadySelected: false, summary: getGuestAllowanceSummary(user, openings) };
}

export function recordGuestReplay(openingId: string, completed = false): void {
  const current = loadGuestEntitlements();
  const ent = current[openingId];
  if (!ent) return;
  current[openingId] = {
    ...ent,
    lastPracticedAt: new Date().toISOString(),
    replayCount: (ent.replayCount || 0) + 1,
    completed: ent.completed || completed,
  };
  saveGuestEntitlements(current);
}

export function getCompletedOpeningIds(user: AcademyUser | null | undefined): string[] {
  if (!user?.mastery) return [];
  return Object.entries(user.mastery)
    .filter(([, m]) => m?.lessonCompleted || (m?.variationsCompleted?.length || 0) > 0)
    .map(([id]) => id);
}

// ── Guest & Account Mirror Adventure/Progress Persistence ──────────────────

export interface StoredAdventureLevelProgress {
  levelId: string;
  worldId: string;
  stars: number;
  score: number;
  hintsUsed: number;
  movesTaken: number;
  completedAt: string;
}

export interface StoredAccountProgressMirror {
  email: string;
  name: string;
  xp: number;
  pointsBalance: number;
  streakDays: number;
  lastActiveDate: string;
  studyMinutes: number;
  dailyGoalXp: number;
  dailyXpEarned: number;
  dailyChallengeDoneDate: string;
  favorites: string[];
  recentOpenings: string[];
  completedOpeningIds: string[];
  unlockedCustomizationIds: string[];
  solvedPuzzleIds: string[];
  achievementIds: string[];
  preferences: AcademyUser['preferences'];
  adventureLevels: Record<string, StoredAdventureLevelProgress>;
  updatedAt: string;
}

const GUEST_ADVENTURE_KEY = 'gambit_guest_adventure_v1';
const ACCOUNT_MIRROR_PREFIX = 'gambit_account_mirror_v1:';

export function loadGuestAdventureProgress(): Record<string, StoredAdventureLevelProgress> {
  try {
    const raw = window.localStorage.getItem(GUEST_ADVENTURE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredAdventureLevelProgress>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveGuestAdventureLevel(entry: StoredAdventureLevelProgress): Record<string, StoredAdventureLevelProgress> {
  const current = loadGuestAdventureProgress();
  const prev = current[entry.levelId];
  const next: StoredAdventureLevelProgress = {
    levelId: entry.levelId,
    worldId: entry.worldId,
    stars: Math.max(prev?.stars || 0, Math.max(1, Math.min(3, Math.round(entry.stars || 1)))),
    score: Math.max(prev?.score || 0, Math.max(0, Math.round(entry.score || 0))),
    hintsUsed:
      prev && prev.stars > entry.stars
        ? prev.hintsUsed
        : Math.max(0, Math.round(entry.hintsUsed || 0)),
    movesTaken:
      prev && prev.stars > entry.stars
        ? prev.movesTaken
        : Math.max(1, Math.round(entry.movesTaken || 1)),
    completedAt: prev?.completedAt || entry.completedAt || new Date().toISOString(),
  };
  const updated = { ...current, [entry.levelId]: next };
  try {
    window.localStorage.setItem(GUEST_ADVENTURE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return updated;
}

export function clearGuestAdventureProgress(): void {
  try {
    window.localStorage.removeItem(GUEST_ADVENTURE_KEY);
  } catch {
    // ignore
  }
}

function mirrorStorageKey(emailOrUserId: string): string {
  return `${ACCOUNT_MIRROR_PREFIX}${emailOrUserId.trim().toLowerCase()}`;
}

export function loadAccountMirror(emailOrUserId: string | null | undefined): StoredAccountProgressMirror | null {
  if (!emailOrUserId) return null;
  try {
    const raw = window.localStorage.getItem(mirrorStorageKey(emailOrUserId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAccountProgressMirror;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAccountMirrorFromUser(
  user: AcademyUser,
  extras?: {
    pointsBalance?: number;
    adventureLevels?: Record<string, StoredAdventureLevelProgress>;
    unlockedCustomizationIds?: string[];
    solvedPuzzleIds?: string[];
  }
): StoredAccountProgressMirror | null {
  if (isGuestUser(user)) return null;
  const keyId = (user.email || user.id || '').trim().toLowerCase();
  if (!keyId) return null;

  const existing = loadAccountMirror(keyId);
  const completedOpeningIds = Array.from(
    new Set([...(existing?.completedOpeningIds || []), ...getCompletedOpeningIds(user)])
  );
  const achievementIds = Array.from(
    new Set([
      ...(existing?.achievementIds || []),
      ...(user.achievements || []).filter((a) => a.unlocked).map((a) => a.id),
    ])
  );
  const mergedAdventure: Record<string, StoredAdventureLevelProgress> = {
    ...(existing?.adventureLevels || {}),
  };
  if (extras?.adventureLevels) {
    for (const [lvlId, lvl] of Object.entries(extras.adventureLevels)) {
      const prev = mergedAdventure[lvlId];
      mergedAdventure[lvlId] = {
        ...lvl,
        stars: Math.max(prev?.stars || 0, lvl.stars || 0),
        score: Math.max(prev?.score || 0, lvl.score || 0),
        completedAt: prev?.completedAt || lvl.completedAt,
      };
    }
  }

  const next: StoredAccountProgressMirror = {
    email: user.email || existing?.email || '',
    name: user.name || existing?.name || 'Player',
    xp: Math.max(existing?.xp || 0, user.xp || 0),
    pointsBalance: Math.max(existing?.pointsBalance || 0, extras?.pointsBalance || 0),
    streakDays: Math.max(existing?.streakDays || 0, user.streakDays || 0),
    lastActiveDate:
      (user.lastActiveDate || '') >= (existing?.lastActiveDate || '')
        ? user.lastActiveDate || ''
        : existing?.lastActiveDate || '',
    studyMinutes: Math.max(existing?.studyMinutes || 0, user.studyMinutes || 0),
    dailyGoalXp: user.dailyGoalXp || existing?.dailyGoalXp || 100,
    dailyXpEarned:
      user.lastActiveDate === existing?.lastActiveDate
        ? Math.max(existing?.dailyXpEarned || 0, user.dailyXpEarned || 0)
        : user.dailyXpEarned || 0,
    dailyChallengeDoneDate:
      (user.dailyChallengeDoneDate || '') >= (existing?.dailyChallengeDoneDate || '')
        ? user.dailyChallengeDoneDate || ''
        : existing?.dailyChallengeDoneDate || '',
    favorites: Array.from(new Set([...(user.favorites || []), ...(existing?.favorites || [])])).slice(0, 100),
    recentOpenings: Array.from(new Set([...(user.recentOpenings || []), ...(existing?.recentOpenings || [])])).slice(0, 50),
    completedOpeningIds: completedOpeningIds.slice(0, 100),
    unlockedCustomizationIds: Array.from(
      new Set([...(existing?.unlockedCustomizationIds || []), ...(extras?.unlockedCustomizationIds || [])])
    ).slice(0, 200),
    solvedPuzzleIds: Array.from(
      new Set([...(existing?.solvedPuzzleIds || []), ...(extras?.solvedPuzzleIds || [])])
    ).slice(0, 500),
    achievementIds: achievementIds.slice(0, 50),
    preferences: { ...DEFAULT_PREFERENCES, ...(existing?.preferences || {}), ...(user.preferences || {}) },
    adventureLevels: mergedAdventure,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(mirrorStorageKey(keyId), JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function saveAccountAdventureLevel(
  user: AcademyUser | null | undefined,
  entry: StoredAdventureLevelProgress
): void {
  if (!user || isGuestUser(user)) return;
  saveAccountMirrorFromUser(user, {
    adventureLevels: { [entry.levelId]: entry },
  });
}
