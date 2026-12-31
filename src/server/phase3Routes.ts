import express, { NextFunction, Request, Response } from 'express';
import { Chess } from 'chess.js';
import { z } from 'zod';
import { queryAll, queryOne, runSql, runTransaction, writeAuditLog } from './chessDb.ts';
import { isUserProActive, makeId } from './auth.ts';
import {
  computeEndgameStars,
  DEFAULT_PHASE3_CONFIG,
  deleteAdventureActiveGame,
  evaluateEndgameAchievementsAndTitle,
  evaluateSovereignGauntletRewards,
  getAdventureActiveGame,
  getAdventureLevelsForWorld,
  getAdventureWorldsForUser,
  getAllCustomizationItems,
  getEndgameWorldAdminOverview,
  getPhase3Config,
  getSovereignAnalysisAccessForUser,
  getSovereignAnalysisAdminOverview,
  getUserProfileCustomization,
  getUserTotalAdventureStars,
  getUserUnlockedItemIds,
  logAdventureAttempt,
  recordAdventureLevelAttempt,
  recordSovereignAnalysisUsage,
  resetUserEndgameWorldProgress,
  revokeItemFromUser,
  saveAdventureActiveGame,
  savePhase3Config,
  saveUserProfileCustomization,
  setEndgameWorldUserAccessOverride,
  unlockItemForUser,
  type CustomizationItem,
  type CustomizationType,
  type ItemRarity,
  type Phase3Config,
  type UnlockType,
} from './phase3Db.ts';
import { ENDGAME_WORLD_ID, SOVEREIGN_GAUNTLET_WORLD_ID } from './endgameWorldData.ts';
import {
  dispatchAdventureNotification,
  evaluateCustomAdventureAchievements,
  getActiveAdventureMultipliers,
  getGlobalAdventureSettings,
} from './adventureControlDb.ts';
import type { AcademyUser } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface Phase3RouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, state: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
}

function getOptionalUser(
  req: AuthedRequest,
  loadUserState: (id: string) => AcademyUser | null
): { userId: string; role: 'learner' | 'admin'; user: AcademyUser } | null {
  const auth = req.headers.authorization;
  const cookieToken = typeof req.cookies?.gambit_session === 'string' ? req.cookies.gambit_session : null;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : cookieToken;
  if (!token) return null;
  const session = queryOne<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
    [token]
  );
  if (!session || new Date(session.expires_at) <= new Date()) return null;
  const row = queryOne<{ role: 'learner' | 'admin' }>('SELECT role FROM academy_users WHERE id = ?', [session.user_id]);
  if (!row) return null;
  const user = loadUserState(session.user_id);
  if (!user) return null;
  return { userId: session.user_id, role: row.role, user };
}

export function createPhase3Router(deps: Phase3RouterDeps): express.Router {
  const router = express.Router();
  const { requireAuth, requireAdmin, loadUserState, saveUserStateToDb } = deps;

  // ══════════════════════════════════════════════════════════════════════════════
  // 1. CUSTOMIZATION & AVATAR SYSTEM
  // ══════════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/customizations/catalog
   * Public or authenticated item gallery with unlock status and equipped profile.
   */
  router.get('/api/customizations/catalog', (req: AuthedRequest, res: Response) => {
    try {
      const config = getPhase3Config();
      const items = getAllCustomizationItems(false);
      const opt = getOptionalUser(req, loadUserState);

      let unlockedSet = new Set<string>();
      let profile = {
        userId: opt?.userId || 'guest',
        avatarId: 'avatar_pawn_scout',
        frameId: 'frame_wood',
        titleId: 'title_pawn_pioneer',
        boardTheme: 'cartoon_candy',
        pieceStyle: 'cartoon',
        soundEffect: 'cartoon_pop',
        updatedAt: new Date().toISOString(),
      };
      let userPoints = 0;
      let userXp = 0;
      let isPremium = false;
      let adventureStars = 0;

      if (opt) {
        unlockedSet = getUserUnlockedItemIds(opt.userId);
        profile = getUserProfileCustomization(opt.userId);
        const uRow = queryOne<{ points_balance: number; xp: number }>(
          'SELECT points_balance, xp FROM academy_users WHERE id = ?',
          [opt.userId]
        );
        userPoints = uRow?.points_balance || 0;
        userXp = uRow?.xp || 0;
        isPremium = isUserProActive(opt.user, opt.role);
        adventureStars = getUserTotalAdventureStars(opt.userId);
      }

      const isAdmin = opt?.role === 'admin';
      // Map item with computed user status
      const catalog = items.map((it) => {
        // Starter/free items are always unlocked; admins unlock every item
        const isFreeStarter = it.unlockType === 'free' && it.pointsCost === 0;
        const explicitlyUnlocked = unlockedSet.has(it.id);
        const unlockedByPro = it.unlockType === 'pro' && isPremium;
        const unlockedByStars = it.unlockType === 'stars' && adventureStars >= it.unlockThreshold;
        const unlockedByXp = it.unlockType === 'xp' && userXp >= it.unlockThreshold;

        const isUnlocked =
          isAdmin || isFreeStarter || explicitlyUnlocked || unlockedByPro || unlockedByStars || unlockedByXp;

        const canAfford = Boolean(opt && userPoints >= it.pointsCost && it.pointsCost > 0);

        return {
          ...it,
          isUnlocked,
          canAfford,
        };
      });

      res.json({
        enabled: config.customizationEnabled,
        profile,
        catalog,
        userStats: opt
          ? {
              pointsBalance: userPoints,
              xp: userXp,
              adventureStars,
              isPremium,
            }
          : null,
      });
    } catch (err: unknown) {
      console.error('[Phase3] GET /api/customizations/catalog error:', err);
      res.status(500).json({ error: (err as Error).message || 'Failed to load catalog' });
    }
  });

  /**
   * GET /api/customizations/profile
   */
  router.get('/api/customizations/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const profile = getUserProfileCustomization(req.userId!);
      res.json(profile);
    } catch (err: unknown) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/customizations/equip
   * Equips avatar, frame, title, board theme, piece style, or sound.
   */
  const EquipSchema = z.object({
    avatarId: z.string().optional(),
    frameId: z.string().optional(),
    titleId: z.string().optional(),
    boardTheme: z.string().optional(),
    pieceStyle: z.string().optional(),
    soundEffect: z.string().optional(),
  });

  router.post('/api/customizations/equip', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const parsed = EquipSchema.parse(req.body);
      const userId = req.userId!;
      const unlockedSet = getUserUnlockedItemIds(userId);
      const user = loadUserState(userId);
      const isPremium = isUserProActive(user, req.userRole);
      const adventureStars = getUserTotalAdventureStars(userId);
      const userXp = user?.xp || 0;

      // Helper to verify item is eligible to equip
      const checkItemCanEquip = (itemId?: string) => {
        if (!itemId) return true;
        if (req.userRole === 'admin') return true;
        const it = queryOne<{
          id: string;
          unlock_type: string;
          unlock_threshold: number;
          points_cost: number;
          is_premium: number;
        }>('SELECT id, unlock_type, unlock_threshold, points_cost, is_premium FROM customization_items WHERE id = ?', [itemId]);
        if (!it) return true; // allow theme string identifiers
        if (it.unlock_type === 'free' && it.points_cost === 0) return true;
        if (unlockedSet.has(itemId)) return true;
        if (it.unlock_type === 'pro' && isPremium) return true;
        if (it.unlock_type === 'stars' && adventureStars >= it.unlock_threshold) return true;
        if (it.unlock_type === 'xp' && userXp >= it.unlock_threshold) return true;
        return false;
      };

      if (parsed.avatarId && !checkItemCanEquip(parsed.avatarId)) {
        res.status(400).json({ error: 'You have not unlocked this avatar yet.' });
        return;
      }
      if (parsed.frameId && !checkItemCanEquip(parsed.frameId)) {
        res.status(400).json({ error: 'You have not unlocked this profile frame yet.' });
        return;
      }
      if (parsed.titleId && !checkItemCanEquip(parsed.titleId)) {
        res.status(400).json({ error: 'You have not unlocked this title yet.' });
        return;
      }

      const updatedProfile = saveUserProfileCustomization(userId, parsed);

      // Sync board preferences into user state if theme or piece style was changed
      if (user && (parsed.boardTheme || parsed.pieceStyle)) {
        user.preferences = {
          ...user.preferences,
          cartoonPresetId: parsed.boardTheme || user.preferences.cartoonPresetId,
          pieceStyle: (parsed.pieceStyle as AcademyUser['preferences']['pieceStyle']) || user.preferences.pieceStyle,
        };
        saveUserStateToDb(userId, user, req.userRole || 'learner');
      }

      res.json({ success: true, profile: updatedProfile });
    } catch (err: unknown) {
      console.error('[Phase3] POST /api/customizations/equip error:', err);
      res.status(400).json({ error: (err as Error).message || 'Invalid equip request' });
    }
  });

  /**
   * POST /api/customizations/buy
   * Purchase an item with points.
   */
  const BuySchema = z.object({
    itemId: z.string().min(1),
  });

  router.post('/api/customizations/buy', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { itemId } = BuySchema.parse(req.body);
      const userId = req.userId!;

      const item = queryOne<{
        id: string;
        name: string;
        points_cost: number;
        is_active: number;
        unlock_type: string;
      }>('SELECT id, name, points_cost, is_active, unlock_type FROM customization_items WHERE id = ?', [itemId]);

      if (!item || !item.is_active) {
        res.status(404).json({ error: 'Item not found or unavailable' });
        return;
      }
      if (item.points_cost <= 0) {
        res.status(400).json({ error: 'This item is free or unlocked via achievements.' });
        return;
      }

      const unlockedSet = getUserUnlockedItemIds(userId);
      if (unlockedSet.has(itemId)) {
        res.status(400).json({ error: 'You already own this item.' });
        return;
      }

      const userRow = queryOne<{ points_balance: number; points_spent: number }>(
        'SELECT points_balance, points_spent FROM academy_users WHERE id = ?',
        [userId]
      );
      const currentBalance = userRow?.points_balance || 0;
      if (currentBalance < item.points_cost) {
        res.status(400).json({
          error: `Insufficient points. You have ${currentBalance} points, but this item costs ${item.points_cost}.`,
        });
        return;
      }

      // Execute purchase in transaction
      const now = new Date().toISOString();
      const newBalance = currentBalance - item.points_cost;
      const newSpent = (userRow?.points_spent || 0) + item.points_cost;

      runTransaction(() => {
        // Deduct points
        runSql(
          'UPDATE academy_users SET points_balance = ?, points_spent = ?, updated_at = ? WHERE id = ?',
          [newBalance, newSpent, now, userId]
        );

        // Record transaction
        runSql(
          `INSERT INTO point_transactions (
            id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at
          ) VALUES (?, ?, NULL, ?, ?, ?, 'spend', ?, ?)`,
          [
            makeId('pt'),
            userId,
            `item:${item.id}`,
            -item.points_cost,
            newBalance,
            `Purchased ${item.name}`,
            now,
          ]
        );

        // Record unlock
        runSql(
          'INSERT INTO user_unlocked_customizations (user_id, item_id, unlocked_via, unlocked_at) VALUES (?, ?, ?, ?)',
          [userId, item.id, 'points_purchase', now]
        );
      });

      res.json({
        success: true,
        purchasedItem: { id: item.id, name: item.name },
        newBalance,
      });
    } catch (err: unknown) {
      console.error('[Phase3] POST /api/customizations/buy error:', err);
      res.status(400).json({ error: (err as Error).message || 'Purchase failed' });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // 2. CHESS ADVENTURE MODE
  // ══════════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/adventure/overview
   * Returns all 6 worlds with user stars, completed levels, unlock statuses, and total star progress.
   */
  router.get('/api/adventure/overview', (req: AuthedRequest, res: Response) => {
    try {
      const config = getPhase3Config();
      const opt = getOptionalUser(req, loadUserState);
      const isAdminUser = opt?.role === 'admin';
      const isPremium = isUserProActive(opt?.user, opt?.role);
      const worlds = getAdventureWorldsForUser(opt?.userId || null, isPremium, isAdminUser, isAdminUser);
      const totalStars = opt?.userId ? getUserTotalAdventureStars(opt.userId) : 0;

      // Find next recommended level
      let nextLevel: { worldId: string; levelId: string; title: string; levelNumber: number; worldTitle: string } | null = null;
      if (opt?.userId) {
        for (const w of worlds) {
          if (!w.isUnlocked) continue;
          const lvls = getAdventureLevelsForWorld(w.id, opt.userId, isAdminUser);
          const firstIncomplete = lvls.find((l) => !l.userCompleted);
          if (firstIncomplete) {
            nextLevel = {
              worldId: w.id,
              levelId: firstIncomplete.id,
              title: firstIncomplete.title,
              levelNumber: firstIncomplete.levelNumber,
              worldTitle: w.title,
            };
            break;
          }
        }
      }

      const globalSettings = getGlobalAdventureSettings();
      const mults = getActiveAdventureMultipliers();
      const isMaintenance = Boolean(globalSettings.maintenanceMode) && !isAdminUser;
      const isEnabled = (config.adventureModeEnabled && globalSettings.enabled && !isMaintenance) || isAdminUser;

      res.json({
        enabled: isEnabled,
        maintenanceMode: Boolean(globalSettings.maintenanceMode),
        maintenanceMessage: globalSettings.maintenanceMessage || '',
        endgameWorldEnabled: config.endgameWorldEnabled || isAdminUser,
        endgameStarRules: config.endgameStarRules,
        xpMultiplier: mults.xpMultiplier,
        pointsMultiplier: mults.pointsMultiplier,
        activeEvents: mults.activeEvents,
        globalSettings: {
          defaultTimeLimitSec: globalSettings.defaultTimeLimitSec,
          defaultHintLimit: globalSettings.defaultHintLimit,
          defaultAnalysisAvailability: globalSettings.defaultAnalysisAvailability,
          defaultSoundEnabled: globalSettings.defaultSoundEnabled,
          defaultMusicEnabled: globalSettings.defaultMusicEnabled,
          defaultVisualTheme: globalSettings.defaultVisualTheme,
          defaultStarRules: globalSettings.defaultStarRules,
        },
        totalStars,
        maxStars: worlds.reduce((acc, w) => acc + (w.levelsCount || 5) * 3, 0),
        worlds,
        nextLevel,
      });
    } catch (err: unknown) {
      console.error('[Phase3] GET /api/adventure/overview error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * GET /api/adventure/worlds/:worldId
   * Levels list for a specific world with player progress.
   */
  router.get('/api/adventure/worlds/:worldId', (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const config = getPhase3Config();
      const opt = getOptionalUser(req, loadUserState);
      const isAdminUser = opt?.role === 'admin';
      const isPremium = isUserProActive(opt?.user, opt?.role);
      const worlds = getAdventureWorldsForUser(opt?.userId || null, isPremium, isAdminUser, isAdminUser);
      const currentWorld = worlds.find((w) => w.id === worldId);

      if (!currentWorld) {
        res.status(404).json({ error: 'World not found' });
        return;
      }

      const levels = getAdventureLevelsForWorld(worldId, opt?.userId || null, isAdminUser);

      res.json({
        world: currentWorld,
        levels,
        endgameStarRules: config.endgameStarRules,
      });
    } catch (err: unknown) {
      console.error('[Phase3] GET /api/adventure/worlds/:worldId error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * GET /api/adventure/levels/:levelId
   * Single level detail for interactive play (including active saved AI match if any).
   */
  router.get('/api/adventure/levels/:levelId', (req: AuthedRequest, res: Response) => {
    try {
      const { levelId } = req.params;
      const config = getPhase3Config();
      const opt = getOptionalUser(req, loadUserState);

      const lvl = queryOne<{
        id: string;
        world_id: string;
        level_number: number;
        title: string;
        concept: string;
        lore: string;
        learning_objective: string;
        fen_start: string;
        player_color: string;
        solution_moves_json: string;
        acceptable_lines_json: string;
        hints_json: string;
        explanation: string;
        xp_reward: number;
        points_reward: number;
        unlock_item_id: string | null;
        sort_order: number;
        play_mode?: string;
        difficulty_rank?: string;
        ai_difficulty?: string;
        objective_type?: string;
        is_published?: number;
        briefing_json?: string;
        postgame_json?: string;
        level_type?: string;
        difficulty_tier?: string;
        ai_style?: string;
        ai_depth_override?: number;
        ai_think_ms?: number;
        time_limit_sec?: number;
        move_limit?: number;
        mistake_allowance?: number;
        is_hidden?: number;
        is_bonus?: number;
        completion_message?: string;
        tutorial_text?: string;
        star_rules_json?: string;
        unlock_conditions_json?: string;
        sub_challenges_json?: string;
        learning_content_json?: string;
      }>('SELECT * FROM adventure_levels WHERE id = ?', [levelId]);

      if (!lvl) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }

      let userProg = null;
      let activeGame = null;
      let accessOverride: string | null = null;
      if (opt) {
        userProg = queryOne<{ stars: number; score: number; hints_used: number; moves_taken: number }>(
          'SELECT stars, score, hints_used, moves_taken FROM adventure_progress WHERE user_id = ? AND level_id = ?',
          [opt.userId, levelId]
        );
        activeGame = getAdventureActiveGame(opt.userId, levelId);
        accessOverride =
          queryOne<{ access_mode: string }>(
            'SELECT access_mode FROM adventure_level_access_overrides WHERE user_id = ? AND level_id = ?',
            [opt.userId, levelId]
          )?.access_mode || null;
      }

      const safeParse = <T,>(raw: string | undefined, fallback: T): T => {
        if (!raw) return fallback;
        try {
          return JSON.parse(raw) as T;
        } catch {
          return fallback;
        }
      };

      const briefingParsed = safeParse<Record<string, unknown> | null>(lvl.briefing_json, null);
      const briefing = briefingParsed && briefingParsed.endgameType ? briefingParsed : null;
      const postgameParsed = safeParse<Record<string, unknown> | null>(lvl.postgame_json, null);
      const postgame = postgameParsed && postgameParsed.goodPlayNote ? postgameParsed : null;

      res.json({
        level: {
          id: lvl.id,
          worldId: lvl.world_id,
          levelNumber: lvl.level_number,
          title: lvl.title,
          concept: lvl.concept,
          lore: lvl.lore,
          learningObjective: lvl.learning_objective,
          fenStart: lvl.fen_start,
          playerColor: lvl.player_color === 'b' ? 'b' : 'w',
          solutionMoves: safeParse<string[]>(lvl.solution_moves_json, []),
          acceptableLines: safeParse<string[][]>(lvl.acceptable_lines_json, []),
          hints: safeParse<string[]>(lvl.hints_json, []),
          explanation: lvl.explanation,
          xpReward: lvl.xp_reward,
          pointsReward: lvl.points_reward,
          unlockItemId: lvl.unlock_item_id,
          playMode: lvl.play_mode === 'ai_game' ? 'ai_game' : 'puzzle',
          difficultyRank: lvl.difficulty_rank || '',
          aiDifficulty: lvl.ai_difficulty || '',
          objectiveType: lvl.objective_type === 'defend' ? 'defend' : 'win',
          isPublished: lvl.is_published !== 0,
          briefing,
          postgame,
          levelType: lvl.level_type || '',
          difficultyTier: lvl.difficulty_tier || '',
          aiStyle: lvl.ai_style || 'balanced',
          aiDepthOverride: Number(lvl.ai_depth_override || 0),
          aiThinkMs: Number(lvl.ai_think_ms || 0),
          timeLimitSec: Number(lvl.time_limit_sec || 0),
          moveLimit: Number(lvl.move_limit || 0),
          mistakeAllowance: Number(lvl.mistake_allowance || 0),
          isHidden: lvl.is_hidden === 1,
          isBonus: lvl.is_bonus === 1,
          completionMessage: lvl.completion_message || '',
          tutorialText: lvl.tutorial_text || '',
          starRulesOverride: safeParse(lvl.star_rules_json, null),
          unlockConditions: safeParse(lvl.unlock_conditions_json, null),
          subChallenges: safeParse(lvl.sub_challenges_json, []),
          learningContent: safeParse(lvl.learning_content_json, null),
          accessOverride,
        },
        userProgress: userProg,
        activeGame,
        endgameStarRules: config.endgameStarRules,
      });
    } catch (err: unknown) {
      console.error('[Phase3] GET /api/adventure/levels/:levelId error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * PUT /api/adventure/levels/:levelId/state
   * Auto-save active mid-game state for Endgame World AI matches.
   */
  const SaveStateSchema = z.object({
    fen: z.string().min(10).max(200),
    moves: z.array(z.string()).max(400),
    evalHistory: z.array(z.number()).max(400).default([]),
    hintsUsed: z.number().int().min(0).default(0),
  });

  router.put('/api/adventure/levels/:levelId/state', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { levelId } = req.params;
      const body = SaveStateSchema.parse(req.body);
      const lvl = queryOne<{ world_id: string }>('SELECT world_id FROM adventure_levels WHERE id = ?', [levelId]);
      if (!lvl) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }
      saveAdventureActiveGame({
        userId: req.userId!,
        levelId,
        worldId: lvl.world_id,
        fen: body.fen,
        moves: body.moves,
        evalHistory: body.evalHistory,
        hintsUsed: body.hintsUsed,
      });
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message || 'Failed to save match state' });
    }
  });

  /**
   * DELETE /api/adventure/levels/:levelId/state
   * Clear saved mid-game state when resetting a match.
   */
  router.delete('/api/adventure/levels/:levelId/state', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      deleteAdventureActiveGame(req.userId!, req.params.levelId);
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/adventure/levels/:levelId/attempt
   * Record failed/drawn Endgame World AI attempts for admin difficulty metrics.
   */
  const LogAttemptSchema = z.object({
    aiDifficulty: z.string().default('beginner'),
    outcome: z.enum(['win', 'draw', 'loss']),
    accuracy: z.number().min(0).max(100).default(0),
    hintsUsed: z.number().int().min(0).default(0),
    movesTaken: z.number().int().min(0).default(0),
    durationSec: z.number().int().min(0).max(86400).optional(),
    abandoned: z.boolean().optional(),
  });

  router.post('/api/adventure/levels/:levelId/attempt', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { levelId } = req.params;
      const body = LogAttemptSchema.parse(req.body);
      const lvl = queryOne<{ world_id: string; ai_difficulty?: string; title?: string }>(
        'SELECT world_id, ai_difficulty, title FROM adventure_levels WHERE id = ?',
        [levelId]
      );
      if (!lvl) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }
      logAdventureAttempt({
        userId: req.userId!,
        worldId: lvl.world_id,
        levelId,
        aiDifficulty: body.aiDifficulty || lvl.ai_difficulty || 'beginner',
        outcome: body.outcome,
        stars: 0,
        accuracy: body.accuracy,
        hintsUsed: body.hintsUsed,
        movesTaken: body.movesTaken,
        durationSec: body.durationSec,
        abandoned: body.abandoned,
      });
      if (body.outcome === 'loss' && !body.abandoned) {
        try {
          dispatchAdventureNotification({
            userId: req.userId!,
            triggerEvent: 'trial_failed',
            vars: { levelTitle: lvl.title || levelId },
          });
        } catch {
          // non-blocking notification
        }
      }
      deleteAdventureActiveGame(req.userId!, levelId);
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/adventure/levels/:levelId/complete
   * Record completion, award XP & points, calculate star rating, and unlock milestone rewards & Endgame achievements/title.
   */
  const CompleteLevelSchema = z.object({
    stars: z.number().int().min(1).max(3).optional(),
    hintsUsed: z.number().int().min(0).default(0),
    movesTaken: z.number().int().min(1).default(1),
    accuracy: z.number().min(0).max(100).optional(),
    outcome: z.enum(['win', 'draw']).optional(),
    durationSec: z.number().int().min(0).max(86400).optional(),
  });

  router.post('/api/adventure/levels/:levelId/complete', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { levelId } = req.params;
      const { stars, hintsUsed, movesTaken, accuracy, outcome, durationSec } = CompleteLevelSchema.parse(req.body);
      const userId = req.userId!;
      const config = getPhase3Config();
      const globalSettings = getGlobalAdventureSettings();
      const isAdminUser = req.userRole === 'admin';

      if (!isAdminUser && (globalSettings.maintenanceMode || !globalSettings.enabled)) {
        res.status(503).json({
          error: globalSettings.maintenanceMessage || 'Adventure Mode is temporarily under maintenance.',
        });
        return;
      }

      const lvl = queryOne<{
        id: string;
        world_id: string;
        title: string;
        play_mode?: string;
        ai_difficulty?: string;
        sort_order: number;
        star_rules_json?: string;
      }>('SELECT id, world_id, title, play_mode, ai_difficulty, sort_order, star_rules_json FROM adventure_levels WHERE id = ?', [
        levelId,
      ]);
      if (!lvl) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }

      const user = loadUserState(userId);
      const isPremium = isUserProActive(user, req.userRole);
      const prevWorlds = getAdventureWorldsForUser(userId, isPremium, isAdminUser, isAdminUser);
      const worldInfo = prevWorlds.find((w) => w.id === lvl.world_id);
      if (worldInfo && !worldInfo.isUnlocked && !isAdminUser) {
        res.status(403).json({ error: 'Unlock this adventure world before completing its levels.' });
        return;
      }

      // Per-level access override check
      const override = queryOne<{ access_mode: string }>(
        'SELECT access_mode FROM adventure_level_access_overrides WHERE user_id = ? AND level_id = ?',
        [userId, levelId]
      )?.access_mode;
      if (override === 'revoke' && !isAdminUser) {
        res.status(403).json({ error: 'Access to this level is currently restricted by an administrator.' });
        return;
      }

      // Enforce sequential level unlock inside Endgame World & Sovereign Gauntlet for non-admins (unless explicitly granted)
      if (
        (lvl.world_id === ENDGAME_WORLD_ID || lvl.world_id === SOVEREIGN_GAUNTLET_WORLD_ID) &&
        !isAdminUser &&
        override !== 'grant'
      ) {
        const orderedLevels = queryAll<{ id: string }>(
          'SELECT id FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1 ORDER BY sort_order ASC, level_number ASC',
          [lvl.world_id]
        );
        const idx = orderedLevels.findIndex((x) => x.id === levelId);
        if (idx > 0) {
          const prevId = orderedLevels[idx - 1].id;
          const prevDone = queryOne<{ stars: number }>(
            'SELECT stars FROM adventure_progress WHERE user_id = ? AND level_id = ?',
            [userId, prevId]
          );
          if (!prevDone || prevDone.stars <= 0) {
            res.status(403).json({ error: 'Complete the previous level first to unlock this stage.' });
            return;
          }
        }
      }

      // Honor per-level star rules override if enabled
      let starRules = config.endgameStarRules;
      if (lvl.star_rules_json) {
        try {
          const sr = JSON.parse(lvl.star_rules_json) as {
            enabled?: boolean;
            threeStarMaxHints?: number;
            threeStarMinAccuracy?: number;
            twoStarMaxHints?: number;
            twoStarMinAccuracy?: number;
          };
          if (sr.enabled) {
            starRules = {
              threeStarMaxHints: typeof sr.threeStarMaxHints === 'number' ? sr.threeStarMaxHints : starRules.threeStarMaxHints,
              threeStarMinAccuracy: typeof sr.threeStarMinAccuracy === 'number' ? sr.threeStarMinAccuracy : starRules.threeStarMinAccuracy,
              twoStarMaxHints: typeof sr.twoStarMaxHints === 'number' ? sr.twoStarMaxHints : starRules.twoStarMaxHints,
              twoStarMinAccuracy: typeof sr.twoStarMinAccuracy === 'number' ? sr.twoStarMinAccuracy : starRules.twoStarMinAccuracy,
            };
          }
        } catch {
          // ignore malformed JSON
        }
      }

      const computedStars =
        lvl.play_mode === 'ai_game' && typeof accuracy === 'number'
          ? computeEndgameStars(accuracy, hintsUsed, starRules)
          : stars ?? 1;

      const result = runTransaction(() => {
        const attemptResult = recordAdventureLevelAttempt({
          userId,
          worldId: lvl.world_id,
          levelId,
          starsEarned: computedStars,
          hintsUsed,
          movesTaken,
          accuracy,
          durationSec,
        });

        // Award XP & Points if applicable (preventing duplicate awards on replays)
        if (attemptResult.xpAwarded > 0 || attemptResult.pointsAwarded > 0) {
          const userRow = queryOne<{ xp: number; points_balance: number; points_earned: number }>(
            'SELECT xp, points_balance, points_earned FROM academy_users WHERE id = ?',
            [userId]
          );
          const newXp = (userRow?.xp || 0) + attemptResult.xpAwarded;
          const newBalance = (userRow?.points_balance || 0) + attemptResult.pointsAwarded;
          const newEarned = (userRow?.points_earned || 0) + attemptResult.pointsAwarded;
          const now = new Date().toISOString();

          runSql(
            'UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?',
            [newXp, newBalance, newEarned, now, userId]
          );

          if (attemptResult.pointsAwarded > 0) {
            const refSuffix = attemptResult.isFirstCompletion ? 'clear' : '3star';
            runSql(
              `INSERT OR IGNORE INTO point_transactions (
                id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'earn', ?, ?)`,
              [
                makeId('pt'),
                userId,
                'adventure_level_complete',
                `adv_lvl:${levelId}:${refSuffix}`,
                attemptResult.pointsAwarded,
                newBalance,
                `Completed Adventure level: ${lvl.title}`,
                now,
              ]
            );
          }
        }

        deleteAdventureActiveGame(userId, levelId);
        if (lvl.play_mode === 'ai_game') {
          logAdventureAttempt({
            userId,
            worldId: lvl.world_id,
            levelId,
            aiDifficulty: lvl.ai_difficulty || 'beginner',
            outcome: outcome || 'win',
            stars: computedStars,
            accuracy: typeof accuracy === 'number' ? accuracy : 80,
            hintsUsed,
            movesTaken,
            durationSec,
          });
        }

        return attemptResult;
      });

      let endgameRewards: {
        newlyUnlockedAchievements: Array<{ id: string; title: string; xpBonus: number }>;
        unlockedTitleName: string | null;
      } = { newlyUnlockedAchievements: [], unlockedTitleName: null };
      if (lvl.world_id === ENDGAME_WORLD_ID) {
        endgameRewards = evaluateEndgameAchievementsAndTitle(userId, loadUserState, saveUserStateToDb);
      } else if (lvl.world_id === SOVEREIGN_GAUNTLET_WORLD_ID) {
        endgameRewards = evaluateSovereignGauntletRewards(userId, loadUserState, saveUserStateToDb);
      }

      let newlyUnlockedCustomAchievements: Array<{ id: string; title: string; xpReward: number; pointsReward: number }> = [];
      try {
        newlyUnlockedCustomAchievements = evaluateCustomAdventureAchievements(userId);
      } catch {
        newlyUnlockedCustomAchievements = [];
      }

      const freshUser = queryOne<{ xp: number; points_balance: number }>(
        'SELECT xp, points_balance FROM academy_users WHERE id = ?',
        [userId]
      );

      // Check next level in the world
      const nextLvl = queryOne<{ id: string; title: string }>(
        'SELECT id, title FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1 AND sort_order > (SELECT sort_order FROM adventure_levels WHERE id = ?) ORDER BY sort_order ASC, level_number ASC LIMIT 1',
        [lvl.world_id, levelId]
      );

      const totalStars = getUserTotalAdventureStars(userId);
      const updatedWorlds = getAdventureWorldsForUser(userId, isPremium, isAdminUser, isAdminUser);
      const currentWorldIdx = updatedWorlds.findIndex((w) => w.id === lvl.world_id);
      const currentWorldNow = currentWorldIdx >= 0 ? updatedWorlds[currentWorldIdx] : null;
      const nextWorldRaw =
        currentWorldIdx >= 0 && currentWorldIdx + 1 < updatedWorlds.length
          ? updatedWorlds[currentWorldIdx + 1]
          : null;
      const firstNextWorldLvl = nextWorldRaw
        ? queryOne<{ id: string }>(
            'SELECT id FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1 ORDER BY sort_order ASC, level_number ASC LIMIT 1',
            [nextWorldRaw.id]
          )
        : null;

      // Dispatch Adventure notifications (non-blocking)
      try {
        if (result.isFirstCompletion && nextLvl) {
          dispatchAdventureNotification({
            userId,
            triggerEvent: 'level_unlocked',
            vars: { levelTitle: nextLvl.title, worldTitle: currentWorldNow?.title || '' },
          });
        }
        if (
          result.isFirstCompletion &&
          currentWorldNow &&
          (currentWorldNow.levelsCount ?? 0) > 0 &&
          (currentWorldNow.userCompletedCount ?? 0) >= (currentWorldNow.levelsCount ?? 0)
        ) {
          dispatchAdventureNotification({
            userId,
            triggerEvent: 'world_completed',
            vars: { worldTitle: currentWorldNow.title, totalStars },
          });
        }
        for (const uw of updatedWorlds) {
          const prevW = prevWorlds.find((pw) => pw.id === uw.id);
          if (uw.isUnlocked && prevW && !prevW.isUnlocked) {
            dispatchAdventureNotification({
              userId,
              triggerEvent: 'world_unlocked',
              vars: { worldTitle: uw.title },
            });
          }
        }
      } catch {
        // non-blocking
      }

      res.json({
        success: true,
        starsEarned: computedStars,
        isFirstCompletion: result.isFirstCompletion,
        improvedStars: result.improvedStars,
        xpAwarded: result.xpAwarded,
        pointsAwarded: result.pointsAwarded,
        unlockedItemName: result.unlockedItemName,
        newlyUnlockedAchievements: endgameRewards.newlyUnlockedAchievements,
        newlyUnlockedCustomAchievements,
        unlockedTitleName: endgameRewards.unlockedTitleName,
        userXp: freshUser?.xp ?? 0,
        pointsBalance: freshUser?.points_balance ?? 0,
        totalStars,
        nextLevelId: nextLvl?.id || null,
        nextLevelTitle: nextLvl?.title || null,
        nextWorld: nextWorldRaw
          ? {
              id: nextWorldRaw.id,
              worldNumber: nextWorldRaw.worldNumber,
              title: nextWorldRaw.title,
              subtitle: nextWorldRaw.subtitle,
              requiredStars: nextWorldRaw.requiredStars,
              isPremium: nextWorldRaw.isPremium,
              isUnlocked: Boolean(nextWorldRaw.isUnlocked),
              firstLevelId: firstNextWorldLvl?.id || null,
            }
          : null,
        updatedWorlds,
      });
    } catch (err: unknown) {
      console.error('[Phase3] POST /api/adventure/levels/:levelId/complete error:', err);
      res.status(400).json({ error: (err as Error).message || 'Failed to complete level' });
    }
  });

  /**
   * POST /api/adventure/sync
   * Idempotently sync multiple completed adventure levels into SQLite.
   * Useful when restoring from Firestore cloud backup or syncing guest progress after login.
   */
  const SyncAdventureSchema = z.object({
    levels: z.array(
      z.object({
        levelId: z.string().min(1).max(128),
        worldId: z.string().min(1).max(128).optional(),
        stars: z.number().int().min(1).max(3),
        score: z.number().int().min(0).default(500),
        hintsUsed: z.number().int().min(0).default(0),
        movesTaken: z.number().int().min(1).default(1),
        completedAt: z.string().optional(),
      })
    ).max(200),
  });

  router.post('/api/adventure/sync', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { levels } = SyncAdventureSchema.parse(req.body);
      const userId = req.userId!;
      const now = new Date().toISOString();
      let syncedCount = 0;

      runTransaction(() => {
        for (const item of levels) {
          const lvl = queryOne<{ world_id: string; title: string }>(
            'SELECT world_id, title FROM adventure_levels WHERE id = ?',
            [item.levelId]
          );
          if (!lvl) continue;
          const worldId = item.worldId || lvl.world_id;
          const completedAt = item.completedAt || now;

          runSql(
            `INSERT INTO adventure_progress (
              id, user_id, world_id, level_id, stars, score, hints_used, moves_taken, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, level_id) DO UPDATE SET
              stars = MAX(adventure_progress.stars, excluded.stars),
              score = MAX(adventure_progress.score, excluded.score),
              hints_used = MIN(adventure_progress.hints_used, excluded.hints_used),
              moves_taken = MIN(adventure_progress.moves_taken, excluded.moves_taken)`,
            [
              `adv_${userId}_${item.levelId}`,
              userId,
              worldId,
              item.levelId,
              item.stars,
              item.score,
              item.hintsUsed,
              item.movesTaken,
              completedAt,
            ]
          );
          syncedCount++;
        }
      });

      const user = loadUserState(userId);
      const isAdminUser = req.userRole === 'admin';
      const isPremium = isUserProActive(user, req.userRole);
      const totalStars = getUserTotalAdventureStars(userId);
      const updatedWorlds = getAdventureWorldsForUser(userId, isPremium, isAdminUser, isAdminUser);

      res.json({
        success: true,
        syncedCount,
        totalStars,
        updatedWorlds,
      });
    } catch (err: unknown) {
      console.error('[Phase3] POST /api/adventure/sync error:', err);
      res.status(400).json({ error: (err as Error).message || 'Failed to sync adventure levels' });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // 3. ADMIN MANAGEMENT ENDPOINTS
  // ══════════════════════════════════════════════════════════════════════════════

  /**
   * GET /api/admin/phase3/overview
   */
  router.get('/api/admin/phase3/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    try {
      const config = getPhase3Config();
      const itemsCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM customization_items');
      const totalUnlocks = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM user_unlocked_customizations');
      const totalAdventurePlays = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_progress');
      const totalStarsEarned = queryOne<{ total: number }>('SELECT SUM(stars) as total FROM adventure_progress');

      const popularAvatars = queryAll<{ name: string; count: number }>(`
        SELECT ci.name, COUNT(u.item_id) as count
        FROM customization_items ci
        JOIN user_unlocked_customizations u ON ci.id = u.item_id
        WHERE ci.type = 'avatar'
        GROUP BY ci.id
        ORDER BY count DESC
        LIMIT 5
      `);

      const worldCompletions = queryAll<{ title: string; count: number }>(`
        SELECT aw.title, COUNT(ap.id) as count
        FROM adventure_worlds aw
        LEFT JOIN adventure_progress ap ON aw.id = ap.world_id AND ap.stars > 0
        GROUP BY aw.id
        ORDER BY aw.sort_order ASC
      `);

      res.json({
        config,
        stats: {
          itemsCount: itemsCount?.c || 0,
          totalUnlocks: totalUnlocks?.c || 0,
          totalAdventurePlays: totalAdventurePlays?.c || 0,
          totalStarsEarned: totalStarsEarned?.total || 0,
          popularAvatars,
          worldCompletions,
        },
      });
    } catch (err: unknown) {
      console.error('[Phase3] GET /api/admin/phase3/overview error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * PUT /api/admin/phase3/config
   */
  router.put('/api/admin/phase3/config', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const current = getPhase3Config();
      const updated: Phase3Config = {
        ...current,
        ...req.body,
      };
      savePhase3Config(updated);
      writeAuditLog(req.userId || 'admin', 'Admin', 'phase3.config_updated', 'phase3_config', 'Updated Phase 3 Gamification settings');
      res.json({ success: true, config: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/admin/customizations/grant
   * Grant any item to any user.
   */
  const GrantSchema = z.object({
    userIdOrEmail: z.string().min(1),
    itemId: z.string().min(1),
  });

  router.post('/api/admin/customizations/grant', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { userIdOrEmail, itemId } = GrantSchema.parse(req.body);
      const user = queryOne<{ id: string; email: string; name: string }>(
        'SELECT id, email, name FROM academy_users WHERE id = ? OR LOWER(email) = LOWER(?)',
        [userIdOrEmail, userIdOrEmail]
      );
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      unlockItemForUser(user.id, itemId, 'admin_grant');
      writeAuditLog(
        req.userId || 'admin',
        'Admin',
        'customization.granted',
        `${user.id}:${itemId}`,
        `Granted item ${itemId} to ${user.email}`
      );
      res.json({ success: true, grantedTo: user.email });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/admin/customizations/revoke
   */
  const RevokeSchema = z.object({
    userIdOrEmail: z.string().min(1),
    itemId: z.string().min(1),
  });

  router.post('/api/admin/customizations/revoke', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { userIdOrEmail, itemId } = RevokeSchema.parse(req.body);
      const user = queryOne<{ id: string; email: string }>(
        'SELECT id, email FROM academy_users WHERE id = ? OR LOWER(email) = LOWER(?)',
        [userIdOrEmail, userIdOrEmail]
      );
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      revokeItemFromUser(user.id, itemId);
      writeAuditLog(
        req.userId || 'admin',
        'Admin',
        'customization.revoked',
        `${user.id}:${itemId}`,
        `Revoked item ${itemId} from ${user.email}`
      );
      res.json({ success: true, revokedFrom: user.email });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  /**
   * PUT /api/admin/adventure/worlds/:id
   */
  router.put('/api/admin/adventure/worlds/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { title, subtitle, description, requiredStars, isPremium, isPublished } = req.body;
      runSql(
        `UPDATE adventure_worlds SET
          title = COALESCE(?, title),
          subtitle = COALESCE(?, subtitle),
          description = COALESCE(?, description),
          required_stars = COALESCE(?, required_stars),
          is_premium = COALESCE(?, is_premium),
          is_published = COALESCE(?, is_published)
        WHERE id = ?`,
        [title, subtitle, description, requiredStars, isPremium !== undefined ? (isPremium ? 1 : 0) : null, isPublished !== undefined ? (isPublished ? 1 : 0) : null, id]
      );
      writeAuditLog(req.userId || 'admin', 'Admin', 'adventure.world_updated', id, `Updated adventure world ${id}`);
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // 4. ADMIN ENDGAME WORLD MANAGEMENT
  // ══════════════════════════════════════════════════════════════════════════════

  router.get('/api/admin/endgame-world', requireAdmin, (_req: AuthedRequest, res: Response) => {
    try {
      res.json(getEndgameWorldAdminOverview());
    } catch (err: unknown) {
      console.error('[Phase3] GET /api/admin/endgame-world error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  const EndgameSettingsSchema = z.object({
    endgameWorldEnabled: z.boolean().optional(),
    endgameWorldRequiredStars: z.number().int().min(0).max(500).optional(),
    endgameStarRules: z
      .object({
        twoStarMinAccuracy: z.number().min(0).max(100),
        twoStarMaxHints: z.number().int().min(0).max(20),
        threeStarMinAccuracy: z.number().min(0).max(100),
        threeStarMaxHints: z.number().int().min(0).max(20),
      })
      .optional(),
    levelCompletionXpBonus: z.number().int().min(0).max(5000).optional(),
    levelCompletionPointsBonus: z.number().int().min(0).max(5000).optional(),
    threeStarBonusXp: z.number().int().min(0).max(5000).optional(),
    threeStarBonusPoints: z.number().int().min(0).max(5000).optional(),
    worldTitle: z.string().min(2).max(120).optional(),
    worldSubtitle: z.string().min(2).max(180).optional(),
    worldDescription: z.string().min(5).max(800).optional(),
    isPremium: z.boolean().optional(),
  });

  router.put('/api/admin/endgame-world/settings', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const body = EndgameSettingsSchema.parse(req.body);
      const current = getPhase3Config();
      const updatedConfig: Phase3Config = {
        ...current,
        endgameWorldEnabled: body.endgameWorldEnabled ?? current.endgameWorldEnabled,
        endgameWorldRequiredStars: body.endgameWorldRequiredStars ?? current.endgameWorldRequiredStars,
        endgameStarRules: body.endgameStarRules ?? current.endgameStarRules,
        levelCompletionXpBonus: body.levelCompletionXpBonus ?? current.levelCompletionXpBonus,
        levelCompletionPointsBonus: body.levelCompletionPointsBonus ?? current.levelCompletionPointsBonus,
        threeStarBonusXp: body.threeStarBonusXp ?? current.threeStarBonusXp,
        threeStarBonusPoints: body.threeStarBonusPoints ?? current.threeStarBonusPoints,
      };
      savePhase3Config(updatedConfig);

      runSql(
        `UPDATE adventure_worlds SET
          title = COALESCE(?, title),
          subtitle = COALESCE(?, subtitle),
          description = COALESCE(?, description),
          required_stars = COALESCE(?, required_stars),
          is_premium = COALESCE(?, is_premium)
        WHERE id = ?`,
        [
          body.worldTitle ?? null,
          body.worldSubtitle ?? null,
          body.worldDescription ?? null,
          body.endgameWorldRequiredStars ?? null,
          body.isPremium !== undefined ? (body.isPremium ? 1 : 0) : null,
          ENDGAME_WORLD_ID,
        ]
      );

      writeAuditLog(
        req.userId || 'admin',
        'Admin',
        'endgame_world.settings_updated',
        ENDGAME_WORLD_ID,
        'Updated Endgame World settings and star scoring thresholds'
      );
      res.json({ success: true, config: updatedConfig });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/endgame-world/validate-fen', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const fen = String(req.body?.fen || '').trim();
      const chess = new Chess(fen);
      const legalMoves = chess.moves();
      let pieceCount = 0;
      for (const row of chess.board()) {
        for (const sq of row) if (sq) pieceCount++;
      }
      res.json({
        valid: true,
        fen: chess.fen(),
        turn: chess.turn(),
        legalMovesCount: legalMoves.length,
        pieceCount,
        inCheck: chess.inCheck(),
        isGameOver: chess.isGameOver(),
      });
    } catch (err: unknown) {
      res.status(400).json({
        valid: false,
        error: (err as Error).message || 'Invalid FEN string',
      });
    }
  });

  const EndgameLevelPayloadSchema = z.object({
    title: z.string().min(2).max(160),
    concept: z.string().min(2).max(160),
    difficultyRank: z.enum(['Beginner', 'Intermediate', 'Expert', 'Master', 'Grandmaster']),
    aiDifficulty: z.enum(['beginner', 'intermediate', 'expert', 'master', 'grandmaster']),
    objectiveType: z.enum(['win', 'defend']).default('win'),
    lore: z.string().min(2).max(1000),
    learningObjective: z.string().min(2).max(1000),
    fenStart: z.string().min(10).max(200),
    playerColor: z.enum(['w', 'b']).default('w'),
    hints: z.array(z.string()).default([]),
    explanation: z.string().default(''),
    xpReward: z.number().int().min(0).max(5000).default(100),
    pointsReward: z.number().int().min(0).max(5000).default(50),
    isPublished: z.boolean().default(true),
    briefing: z
      .object({
        endgameType: z.string(),
        concepts: z.array(z.string()),
        goal: z.string(),
        commonMistakes: z.array(z.string()),
        tips: z.array(z.string()),
      })
      .nullable()
      .optional(),
    postgame: z
      .object({
        goodPlayNote: z.string(),
        watchOutNote: z.string(),
        nextLevelPrep: z.string(),
      })
      .nullable()
      .optional(),
  });

  router.post('/api/admin/endgame-world/levels', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const body = EndgameLevelPayloadSchema.parse(req.body);
      // Strictly validate FEN legality
      const checker = new Chess(body.fenStart.trim());
      if (checker.isGameOver()) {
        res.status(400).json({ error: 'Starting FEN is already game over. Choose an active position.' });
        return;
      }

      const maxRow = queryOne<{ maxNum: number; maxSort: number }>(
        'SELECT COALESCE(MAX(level_number), 0) as maxNum, COALESCE(MAX(sort_order), 0) as maxSort FROM adventure_levels WHERE world_id = ?',
        [ENDGAME_WORLD_ID]
      );
      const levelNumber = (maxRow?.maxNum || 0) + 1;
      const sortOrder = (maxRow?.maxSort || 0) + 1;
      const id = `eg_custom_${Date.now().toString(36)}`;
      const now = new Date().toISOString();

      runSql(
        `INSERT INTO adventure_levels (
          id, world_id, level_number, title, concept, lore, learning_objective, fen_start,
          player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation,
          xp_reward, points_reward, unlock_item_id, sort_order, created_at,
          play_mode, difficulty_rank, ai_difficulty, objective_type, is_published, briefing_json, postgame_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', ?, ?, ?, ?, NULL, ?, ?, 'ai_game', ?, ?, ?, ?, ?, ?)`,
        [
          id,
          ENDGAME_WORLD_ID,
          levelNumber,
          body.title.trim(),
          body.concept.trim(),
          body.lore.trim(),
          body.learningObjective.trim(),
          checker.fen(),
          body.playerColor,
          JSON.stringify(body.hints),
          body.explanation.trim(),
          body.xpReward,
          body.pointsReward,
          sortOrder,
          now,
          body.difficultyRank,
          body.aiDifficulty,
          body.objectiveType,
          body.isPublished ? 1 : 0,
          JSON.stringify(body.briefing || {}),
          JSON.stringify(body.postgame || {}),
        ]
      );

      writeAuditLog(req.userId || 'admin', 'Admin', 'endgame_world.level_created', id, `Created Endgame level "${body.title}"`);
      res.json({ success: true, id });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message || 'Invalid Endgame level payload' });
    }
  });

  router.put('/api/admin/endgame-world/levels/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const existing = queryOne<{ id: string }>('SELECT id FROM adventure_levels WHERE id = ?', [id]);
      if (!existing) {
        res.status(404).json({ error: 'Endgame level not found' });
        return;
      }

      const body = EndgameLevelPayloadSchema.partial().parse(req.body);
      let validatedFen: string | null = null;
      if (body.fenStart !== undefined) {
        const checker = new Chess(body.fenStart.trim());
        if (checker.isGameOver()) {
          res.status(400).json({ error: 'Starting FEN is already game over.' });
          return;
        }
        validatedFen = checker.fen();
      }

      runSql(
        `UPDATE adventure_levels SET
          title = COALESCE(?, title),
          concept = COALESCE(?, concept),
          difficulty_rank = COALESCE(?, difficulty_rank),
          ai_difficulty = COALESCE(?, ai_difficulty),
          objective_type = COALESCE(?, objective_type),
          lore = COALESCE(?, lore),
          learning_objective = COALESCE(?, learning_objective),
          fen_start = COALESCE(?, fen_start),
          player_color = COALESCE(?, player_color),
          hints_json = COALESCE(?, hints_json),
          explanation = COALESCE(?, explanation),
          xp_reward = COALESCE(?, xp_reward),
          points_reward = COALESCE(?, points_reward),
          is_published = COALESCE(?, is_published),
          briefing_json = COALESCE(?, briefing_json),
          postgame_json = COALESCE(?, postgame_json)
        WHERE id = ?`,
        [
          body.title ?? null,
          body.concept ?? null,
          body.difficultyRank ?? null,
          body.aiDifficulty ?? null,
          body.objectiveType ?? null,
          body.lore ?? null,
          body.learningObjective ?? null,
          validatedFen,
          body.playerColor ?? null,
          body.hints !== undefined ? JSON.stringify(body.hints) : null,
          body.explanation ?? null,
          body.xpReward ?? null,
          body.pointsReward ?? null,
          body.isPublished !== undefined ? (body.isPublished ? 1 : 0) : null,
          body.briefing !== undefined ? JSON.stringify(body.briefing || {}) : null,
          body.postgame !== undefined ? JSON.stringify(body.postgame || {}) : null,
          id,
        ]
      );

      writeAuditLog(req.userId || 'admin', 'Admin', 'endgame_world.level_updated', id, `Updated Endgame level ${id}`);
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message || 'Failed to update level' });
    }
  });

  router.post('/api/admin/endgame-world/levels/reorder', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { levelIds } = z.object({ levelIds: z.array(z.string().min(1)).min(1) }).parse(req.body);
      runTransaction(() => {
        levelIds.forEach((lvlId, idx) => {
          runSql(
            'UPDATE adventure_levels SET sort_order = ?, level_number = ? WHERE id = ? AND world_id = ?',
            [idx + 1, idx + 1, lvlId, ENDGAME_WORLD_ID]
          );
        });
      });
      writeAuditLog(req.userId || 'admin', 'Admin', 'endgame_world.reordered', ENDGAME_WORLD_ID, 'Reordered Endgame World levels');
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/endgame-world/levels/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { id } = req.params;
      runTransaction(() => {
        runSql('DELETE FROM adventure_progress WHERE level_id = ?', [id]);
        runSql('DELETE FROM adventure_active_games WHERE level_id = ?', [id]);
        runSql('DELETE FROM adventure_levels WHERE id = ? AND world_id = ?', [id, ENDGAME_WORLD_ID]);
      });
      writeAuditLog(req.userId || 'admin', 'Admin', 'endgame_world.level_deleted', id, `Deleted Endgame level ${id}`);
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/endgame-world/access', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { userIdOrEmail, mode } = z
        .object({
          userIdOrEmail: z.string().min(1),
          mode: z.enum(['grant', 'revoke', 'clear']),
        })
        .parse(req.body);
      const user = queryOne<{ id: string; email: string }>(
        'SELECT id, email FROM academy_users WHERE id = ? OR LOWER(email) = LOWER(?)',
        [userIdOrEmail.trim(), userIdOrEmail.trim()]
      );
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      setEndgameWorldUserAccessOverride(user.id, mode);
      writeAuditLog(
        req.userId || 'admin',
        'Admin',
        'endgame_world.access_override',
        user.email,
        `Set Endgame World access override=${mode} for ${user.email}`
      );
      res.json({ success: true, email: user.email, mode });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/endgame-world/reset-user', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const { userIdOrEmail, levelId } = z
        .object({
          userIdOrEmail: z.string().min(1),
          levelId: z.string().optional(),
        })
        .parse(req.body);
      const user = queryOne<{ id: string; email: string }>(
        'SELECT id, email FROM academy_users WHERE id = ? OR LOWER(email) = LOWER(?)',
        [userIdOrEmail.trim(), userIdOrEmail.trim()]
      );
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      resetUserEndgameWorldProgress(user.id, levelId, loadUserState, saveUserStateToDb);
      writeAuditLog(
        req.userId || 'admin',
        'Admin',
        'endgame_world.progress_reset',
        user.email,
        levelId ? `Reset Endgame level ${levelId} for ${user.email}` : `Reset all Endgame World progress for ${user.email}`
      );
      res.json({ success: true, email: user.email });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // SOVEREIGN GAUNTLET AI GAME ANALYSIS CONFIG, QUOTA & ADMIN CONTROLS
  // ══════════════════════════════════════════════════════════════════════════════

  router.get('/api/adventure/sovereign/analysis-config', (req: AuthedRequest, res: Response) => {
    const opt = getOptionalUser(req, loadUserState);
    const isPremium = opt ? isUserProActive(opt.user, opt.role) : false;
    const access = getSovereignAnalysisAccessForUser(opt?.userId ?? null, opt?.role ?? null, isPremium);
    res.json(access);
  });

  const SovereignUsageSchema = z.object({
    levelId: z.string().min(1).max(128),
    movesAnalyzed: z.number().int().min(0).max(500).default(0),
    depthUsed: z.number().int().min(1).max(4).default(2),
    durationMs: z.number().int().min(0).max(120000).default(0),
  });

  router.post('/api/adventure/sovereign/analysis-usage', (req: AuthedRequest, res: Response) => {
    try {
      const body = SovereignUsageSchema.parse(req.body || {});
      const opt = getOptionalUser(req, loadUserState);
      if (!opt) {
        const guestAccess = getSovereignAnalysisAccessForUser(null, null, false);
        if (!guestAccess.allowed) {
          res.status(403).json({ error: guestAccess.reason || 'Analysis disabled', access: guestAccess });
          return;
        }
        res.json({ ok: true, access: guestAccess });
        return;
      }

      const isPremium = isUserProActive(opt.user, opt.role);
      const outcome = recordSovereignAnalysisUsage({
        userId: opt.userId,
        role: opt.role,
        isPremium,
        levelId: body.levelId,
        movesAnalyzed: body.movesAnalyzed,
        depthUsed: body.depthUsed,
        durationMs: body.durationMs,
      });
      if (!outcome.ok) {
        res.status(403).json({
          error: outcome.access.reason || 'Analysis daily limit reached.',
          access: outcome.access,
        });
        return;
      }
      res.json(outcome);
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message || 'Invalid analysis usage payload' });
    }
  });

  router.get('/api/admin/sovereign-analysis', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json(getSovereignAnalysisAdminOverview());
  });

  const SovereignTierFeaturesSchema = z.object({
    moveByMove: z.boolean(),
    positionInsights: z.boolean(),
    recommendedMoves: z.boolean(),
    keyMoments: z.boolean(),
    teachMe: z.boolean(),
  });

  const SovereignConfigUpdateSchema = z.object({
    enabled: z.boolean(),
    analysisDepth: z.number().int().min(1).max(4),
    engineStrength: z.enum(['beginner', 'intermediate', 'expert', 'master', 'grandmaster']),
    recommendedMovesCount: z.number().int().min(1).max(5),
    freeDailyLimit: z.number().int().min(0).max(500),
    unlimitedForPro: z.boolean(),
    premiumDailyLimit: z.number().int().min(1).max(1000),
    freeFeatures: SovereignTierFeaturesSchema,
    premiumFeatures: SovereignTierFeaturesSchema,
  });

  router.put('/api/admin/sovereign-analysis', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const nextSov = SovereignConfigUpdateSchema.parse(req.body);
      const current = getPhase3Config();
      const updated: Phase3Config = {
        ...current,
        sovereignAnalysis: nextSov,
      };
      savePhase3Config(updated);
      writeAuditLog(
        req.userId || 'admin',
        'Admin',
        'sovereign_analysis.config_updated',
        SOVEREIGN_GAUNTLET_WORLD_ID,
        `Updated Sovereign Analysis config (enabled=${nextSov.enabled}, depth=${nextSov.analysisDepth}, strength=${nextSov.engineStrength}, candidates=${nextSov.recommendedMovesCount}, freeLimit=${nextSov.freeDailyLimit})`
      );
      res.json({ success: true, config: nextSov });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message || 'Invalid Sovereign Analysis configuration' });
    }
  });

  return router;
}
