import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_PREFERENCES, type AcademyUser, type BoardPreferences, type PieceStyleId } from '../chess/types.ts';
import { firebaseAuth, firestoreDb } from './firebaseClient.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth?.currentUser?.uid,
      email: firebaseAuth?.currentUser?.email,
      emailVerified: firebaseAuth?.currentUser?.emailVerified,
      isAnonymous: firebaseAuth?.currentUser?.isAnonymous,
      tenantId: firebaseAuth?.currentUser?.tenantId,
      providerInfo:
        firebaseAuth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface CloudUserPreferences {
  appearanceMode: 'classic' | 'cartoon';
  boardTheme: string;
  pieceStyle: PieceStyleId;
  cartoonPresetId: string;
  themeMode: 'dark' | 'light';
  soundEnabled: boolean;
  showCoordinates: boolean;
  showLegalMoves: boolean;
}

export interface CloudUserProfile {
  uid: string;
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
  adventureStarsTotal: number;
  favorites: string[];
  recentOpenings: string[];
  completedOpeningIds: string[];
  unlockedCustomizationIds: string[];
  solvedPuzzleIds: string[];
  achievementIds: string[];
  preferences: CloudUserPreferences;
}

export interface CloudAdventureLevel {
  uid: string;
  levelId: string;
  worldId: string;
  stars: number;
  score: number;
  hintsUsed: number;
  movesTaken: number;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

function isSafeId(val: unknown): val is string {
  return typeof val === 'string' && val.length >= 1 && val.length <= 128 && VALID_ID_REGEX.test(val);
}

function clampInt(val: unknown, min: number, max: number, fallback = min): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(min, Math.min(max, num));
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const str = typeof val === 'string' ? val : fallback;
  return str.slice(0, maxLen);
}

function cleanStringList(val: unknown, maxItems: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 128);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizePreferences(prefs?: Partial<BoardPreferences> | null): CloudUserPreferences {
  const merged = { ...DEFAULT_PREFERENCES, ...(prefs || {}) };
  return {
    appearanceMode: merged.appearanceMode === 'classic' ? 'classic' : 'cartoon',
    boardTheme: clampStr(merged.boardTheme || 'cartoon_candy', 64, 'cartoon_candy') || 'cartoon_candy',
    pieceStyle: clampStr(merged.pieceStyle || 'cartoon', 64, 'cartoon') as 'staunton' | 'neo' | 'classic_serif' | 'cartoon',
    cartoonPresetId: clampStr(merged.cartoonPresetId || 'candy_pop', 64, 'candy_pop'),
    themeMode: merged.themeMode === 'light' ? 'light' : 'dark',
    soundEnabled: Boolean(merged.soundEnabled),
    showCoordinates: Boolean(merged.showCoordinates),
    showLegalMoves: Boolean(merged.showLegalMoves),
  };
}

export function canUseFirestoreSync(): { uid: string; email: string } | null {
  if (!firestoreDb || !firebaseAuth?.currentUser) return null;
  const cu = firebaseAuth.currentUser;
  if (!cu.emailVerified || !isSafeId(cu.uid)) return null;
  return {
    uid: cu.uid,
    email: clampStr(cu.email || '', 160),
  };
}

export function buildCloudProfilePayload(
  uid: string,
  email: string,
  user: AcademyUser,
  extras?: {
    pointsBalance?: number;
    adventureStarsTotal?: number;
    unlockedCustomizationIds?: string[];
    solvedPuzzleIds?: string[];
  }
): CloudUserProfile {
  const completedOpeningIds = Object.entries(user.mastery || {})
    .filter(([, m]) => Boolean(m?.lessonCompleted) || (m?.variationsCompleted?.length || 0) > 0)
    .map(([id]) => id);
  const achievementIds = (user.achievements || [])
    .filter((a) => a.unlocked)
    .map((a) => a.id);

  return {
    uid,
    email: clampStr(user.email || email, 160),
    name: clampStr((user.name || 'Player').trim() || 'Player', 80, 'Player'),
    xp: clampInt(user.xp, 0, 10_000_000, 0),
    pointsBalance: clampInt(extras?.pointsBalance, 0, 10_000_000, 0),
    streakDays: clampInt(user.streakDays, 0, 36_500, 1),
    lastActiveDate: clampStr(user.lastActiveDate || new Date().toISOString().slice(0, 10), 32),
    studyMinutes: clampInt(user.studyMinutes, 0, 10_000_000, 0),
    dailyGoalXp: clampInt(user.dailyGoalXp, 0, 100_000, 100),
    dailyXpEarned: clampInt(user.dailyXpEarned, 0, 1_000_000, 0),
    dailyChallengeDoneDate: clampStr(user.dailyChallengeDoneDate || '', 32),
    adventureStarsTotal: clampInt(extras?.adventureStarsTotal, 0, 10_000, 0),
    favorites: cleanStringList(user.favorites, 100),
    recentOpenings: cleanStringList(user.recentOpenings, 50),
    completedOpeningIds: cleanStringList(completedOpeningIds, 100),
    unlockedCustomizationIds: cleanStringList(extras?.unlockedCustomizationIds || [], 200),
    solvedPuzzleIds: cleanStringList(extras?.solvedPuzzleIds || [], 500),
    achievementIds: cleanStringList(achievementIds, 50),
    preferences: sanitizePreferences(user.preferences),
  };
}

function mergeStringLists(a: string[], b: string[], maxItems: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const list of [a, b]) {
    for (const item of list) {
      if (!item || seen.has(item)) continue;
      seen.add(item);
      out.push(item);
      if (out.length >= maxItems) return out;
    }
  }
  return out;
}

function stableProfileDigest(p: CloudUserProfile): string {
  return JSON.stringify({
    email: p.email,
    name: p.name,
    xp: p.xp,
    pointsBalance: p.pointsBalance,
    streakDays: p.streakDays,
    lastActiveDate: p.lastActiveDate,
    studyMinutes: p.studyMinutes,
    dailyGoalXp: p.dailyGoalXp,
    dailyXpEarned: p.dailyXpEarned,
    dailyChallengeDoneDate: p.dailyChallengeDoneDate,
    adventureStarsTotal: p.adventureStarsTotal,
    favorites: p.favorites,
    recentOpenings: p.recentOpenings,
    completedOpeningIds: p.completedOpeningIds,
    unlockedCustomizationIds: p.unlockedCustomizationIds,
    solvedPuzzleIds: p.solvedPuzzleIds,
    achievementIds: p.achievementIds,
    preferences: p.preferences,
  });
}

let lastWrittenDigest = '';

export async function loadCloudProgress(): Promise<{
  profile: CloudUserProfile | null;
  adventureLevels: CloudAdventureLevel[];
}> {
  const ctx = canUseFirestoreSync();
  if (!ctx || !firestoreDb) {
    return { profile: null, adventureLevels: [] };
  }

  const profilePath = `users/${ctx.uid}`;
  let profile: CloudUserProfile | null = null;
  try {
    const snap = await getDoc(doc(firestoreDb, 'users', ctx.uid));
    if (snap.exists()) {
      profile = snap.data() as CloudUserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  if (!profile) {
    return { profile: null, adventureLevels: [] };
  }

  const levelsPath = `users/${ctx.uid}/adventureLevels`;
  const adventureLevels: CloudAdventureLevel[] = [];
  try {
    const q = query(
      collection(firestoreDb, 'users', ctx.uid, 'adventureLevels'),
      where('uid', '==', ctx.uid),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as CloudAdventureLevel;
      if (isSafeId(data.levelId) && isSafeId(data.worldId)) {
        adventureLevels.push({
          uid: ctx.uid,
          levelId: data.levelId,
          worldId: data.worldId,
          stars: clampInt(data.stars, 1, 3, 1),
          score: clampInt(data.score, 0, 100_000, 0),
          hintsUsed: clampInt(data.hintsUsed, 0, 500, 0),
          movesTaken: clampInt(data.movesTaken, 1, 1000, 1),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, levelsPath);
  }

  return { profile, adventureLevels };
}

export async function saveCloudUserProfile(
  user: AcademyUser,
  extras?: {
    pointsBalance?: number;
    adventureStarsTotal?: number;
    unlockedCustomizationIds?: string[];
    solvedPuzzleIds?: string[];
    force?: boolean;
  }
): Promise<void> {
  const ctx = canUseFirestoreSync();
  if (!ctx || !firestoreDb) return;

  const userRef = doc(firestoreDb, 'users', ctx.uid);
  const path = `users/${ctx.uid}`;
  const incoming = buildCloudProfilePayload(ctx.uid, ctx.email, user, extras);

  const incomingDigest = stableProfileDigest(incoming);
  if (!extras?.force && incomingDigest === lastWrittenDigest) {
    return;
  }

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(userRef, {
        ...incoming,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      lastWrittenDigest = incomingDigest;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  const prev = existingSnap.data() as Partial<CloudUserProfile>;
  const merged: CloudUserProfile = {
    uid: ctx.uid,
    email: incoming.email || prev.email || ctx.email,
    name: incoming.name || prev.name || 'Player',
    xp: Math.max(clampInt(prev.xp, 0, 10_000_000, 0), incoming.xp),
    pointsBalance: Math.max(clampInt(prev.pointsBalance, 0, 10_000_000, 0), incoming.pointsBalance),
    streakDays: Math.max(clampInt(prev.streakDays, 0, 36_500, 0), incoming.streakDays),
    lastActiveDate:
      incoming.lastActiveDate >= (prev.lastActiveDate || '')
        ? incoming.lastActiveDate
        : prev.lastActiveDate || incoming.lastActiveDate,
    studyMinutes: Math.max(clampInt(prev.studyMinutes, 0, 10_000_000, 0), incoming.studyMinutes),
    dailyGoalXp: incoming.dailyGoalXp,
    dailyXpEarned:
      incoming.lastActiveDate === prev.lastActiveDate
        ? Math.max(clampInt(prev.dailyXpEarned, 0, 1_000_000, 0), incoming.dailyXpEarned)
        : incoming.dailyXpEarned,
    dailyChallengeDoneDate:
      incoming.dailyChallengeDoneDate >= (prev.dailyChallengeDoneDate || '')
        ? incoming.dailyChallengeDoneDate
        : prev.dailyChallengeDoneDate || '',
    adventureStarsTotal: Math.max(
      clampInt(prev.adventureStarsTotal, 0, 10_000, 0),
      incoming.adventureStarsTotal
    ),
    favorites: mergeStringLists(incoming.favorites, cleanStringList(prev.favorites, 100), 100),
    recentOpenings: mergeStringLists(incoming.recentOpenings, cleanStringList(prev.recentOpenings, 50), 50),
    completedOpeningIds: mergeStringLists(
      incoming.completedOpeningIds,
      cleanStringList(prev.completedOpeningIds, 100),
      100
    ),
    unlockedCustomizationIds: mergeStringLists(
      incoming.unlockedCustomizationIds,
      cleanStringList(prev.unlockedCustomizationIds, 200),
      200
    ),
    solvedPuzzleIds: mergeStringLists(
      incoming.solvedPuzzleIds,
      cleanStringList(prev.solvedPuzzleIds, 500),
      500
    ),
    achievementIds: mergeStringLists(
      incoming.achievementIds,
      cleanStringList(prev.achievementIds, 50),
      50
    ),
    preferences: incoming.preferences,
  };

  const mergedDigest = stableProfileDigest(merged);
  const prevAsProfile: CloudUserProfile = {
    uid: ctx.uid,
    email: prev.email || '',
    name: prev.name || 'Player',
    xp: clampInt(prev.xp, 0, 10_000_000, 0),
    pointsBalance: clampInt(prev.pointsBalance, 0, 10_000_000, 0),
    streakDays: clampInt(prev.streakDays, 0, 36_500, 0),
    lastActiveDate: prev.lastActiveDate || '',
    studyMinutes: clampInt(prev.studyMinutes, 0, 10_000_000, 0),
    dailyGoalXp: clampInt(prev.dailyGoalXp, 0, 100_000, 100),
    dailyXpEarned: clampInt(prev.dailyXpEarned, 0, 1_000_000, 0),
    dailyChallengeDoneDate: prev.dailyChallengeDoneDate || '',
    adventureStarsTotal: clampInt(prev.adventureStarsTotal, 0, 10_000, 0),
    favorites: cleanStringList(prev.favorites, 100),
    recentOpenings: cleanStringList(prev.recentOpenings, 50),
    completedOpeningIds: cleanStringList(prev.completedOpeningIds, 100),
    unlockedCustomizationIds: cleanStringList(prev.unlockedCustomizationIds, 200),
    solvedPuzzleIds: cleanStringList(prev.solvedPuzzleIds, 500),
    achievementIds: cleanStringList(prev.achievementIds, 50),
    preferences: sanitizePreferences(prev.preferences),
  };

  if (mergedDigest === stableProfileDigest(prevAsProfile)) {
    lastWrittenDigest = mergedDigest;
    return;
  }

  try {
    await updateDoc(userRef, {
      email: merged.email,
      name: merged.name,
      xp: merged.xp,
      pointsBalance: merged.pointsBalance,
      streakDays: merged.streakDays,
      lastActiveDate: merged.lastActiveDate,
      studyMinutes: merged.studyMinutes,
      dailyGoalXp: merged.dailyGoalXp,
      dailyXpEarned: merged.dailyXpEarned,
      dailyChallengeDoneDate: merged.dailyChallengeDoneDate,
      adventureStarsTotal: merged.adventureStarsTotal,
      favorites: merged.favorites,
      recentOpenings: merged.recentOpenings,
      completedOpeningIds: merged.completedOpeningIds,
      unlockedCustomizationIds: merged.unlockedCustomizationIds,
      solvedPuzzleIds: merged.solvedPuzzleIds,
      achievementIds: merged.achievementIds,
      preferences: merged.preferences,
      updatedAt: serverTimestamp(),
    });
    lastWrittenDigest = mergedDigest;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveCloudAdventureLevels(
  user: AcademyUser,
  levels: Array<{
    levelId: string;
    worldId: string;
    stars: number;
    score?: number;
    hintsUsed?: number;
    movesTaken?: number;
  }>,
  adventureStarsTotal?: number
): Promise<void> {
  const ctx = canUseFirestoreSync();
  if (!ctx || !firestoreDb || levels.length === 0) return;

  const validLevels = levels.filter((l) => isSafeId(l.levelId) && isSafeId(l.worldId));
  if (validLevels.length === 0) return;

  // Ensure parent user document exists first so subcollection rules satisfy Master Gate
  const userRef = doc(firestoreDb, 'users', ctx.uid);
  const userPath = `users/${ctx.uid}`;
  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const batch = writeBatch(firestoreDb);
  if (!userSnap.exists()) {
    const profilePayload = buildCloudProfilePayload(ctx.uid, ctx.email, user, {
      adventureStarsTotal: adventureStarsTotal ?? validLevels.reduce((s, l) => s + clampInt(l.stars, 1, 3, 1), 0),
    });
    batch.set(userRef, {
      ...profilePayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (typeof adventureStarsTotal === 'number') {
    const prevStars = clampInt((userSnap.data() as Partial<CloudUserProfile>).adventureStarsTotal, 0, 10_000, 0);
    if (adventureStarsTotal > prevStars) {
      batch.update(userRef, {
        adventureStarsTotal: clampInt(adventureStarsTotal, 0, 10_000, 0),
        updatedAt: serverTimestamp(),
      });
    }
  }

  for (const lvl of validLevels) {
    const lvlRef = doc(firestoreDb, 'users', ctx.uid, 'adventureLevels', lvl.levelId);
    const lvlPath = `users/${ctx.uid}/adventureLevels/${lvl.levelId}`;
    let existingLvl;
    try {
      existingLvl = await getDoc(lvlRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, lvlPath);
    }

    const stars = clampInt(lvl.stars, 1, 3, 1);
    const score = clampInt(lvl.score, 0, 100_000, stars * 100);
    const hintsUsed = clampInt(lvl.hintsUsed, 0, 500, 0);
    const movesTaken = clampInt(lvl.movesTaken, 1, 1000, 1);

    if (!existingLvl.exists()) {
      batch.set(lvlRef, {
        uid: ctx.uid,
        levelId: lvl.levelId,
        worldId: lvl.worldId,
        stars,
        score,
        hintsUsed,
        movesTaken,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const prev = existingLvl.data() as Partial<CloudAdventureLevel>;
      const nextStars = Math.max(clampInt(prev.stars, 1, 3, 1), stars);
      const nextScore = Math.max(clampInt(prev.score, 0, 100_000, 0), score);
      if (nextStars > (prev.stars || 0) || nextScore > (prev.score || 0)) {
        batch.update(lvlRef, {
          stars: nextStars,
          score: nextScore,
          hintsUsed: nextStars > (prev.stars || 0) ? hintsUsed : clampInt(prev.hintsUsed, 0, 500, hintsUsed),
          movesTaken: nextStars > (prev.stars || 0) ? movesTaken : clampInt(prev.movesTaken, 1, 1000, movesTaken),
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${ctx.uid}/adventureLevels`);
  }
}
