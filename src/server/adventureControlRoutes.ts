import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { queryAll, queryOne, runSql, runTransaction, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import {
  buildAdventureAnalyticsCsv,
  createAdventurePlayerSnapshot,
  createConfigSnapshot,
  DEFAULT_WORLD_VISUAL_CONFIG,
  dispatchAdventureNotification,
  getAdventureDashboardAndAnalytics,
  getComputedEventStatus,
  getGlobalAdventureSettings,
  listAllWorldsAdmin,
  listWorldLevelsAdmin,
  restoreAdventurePlayerSnapshot,
  restoreConfigSnapshot,
  runAdventureDiagnostics,
  saveGlobalAdventureSettings,
  searchAdventureAdmin,
  simulateAdventureScoring,
  validateChessPositionAndLines,
} from './adventureControlDb.ts';
import { getAdventureLevelsForWorld, getAdventureWorldsForUser, getPhase3Config, savePhase3Config } from './phase3Db.ts';
import {
  computeSha256,
  findUploadBySha256,
  getStorageConfig,
  registerUploadRecord,
  verifyImageMagicBytes,
} from './storageAuditService.ts';
import type { AcademyUser, AdventureEvent, GlobalAdventureSettings } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface AdventureControlRouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
}

type AdvPermLevel = 'view' | 'edit' | 'manage' | 'admin';

function getAdventurePermissionsForUser(userId: string): {
  actorName: string;
  roleId: string;
  canView: boolean;
  canEdit: boolean;
  canManage: boolean;
  canAdmin: boolean;
} | null {
  const row = queryOne<{ name: string; role: string; rbac_role: string }>(
    'SELECT name, role, rbac_role FROM academy_users WHERE id = ?',
    [userId]
  );
  if (!row) return null;
  if (row.role === 'admin') {
    return {
      actorName: row.name,
      roleId: 'super_admin',
      canView: true,
      canEdit: true,
      canManage: true,
      canAdmin: true,
    };
  }
  const effectiveRoleId = row.rbac_role || 'learner';
  const roleRow = queryOne<{ permissions_json: string }>(
    'SELECT permissions_json FROM rbac_roles WHERE id = ?',
    [effectiveRoleId]
  );
  let perms: string[] = [];
  if (roleRow) {
    try {
      perms = JSON.parse(roleRow.permissions_json || '[]') as string[];
    } catch {
      perms = [];
    }
  }
  const isWildcard = perms.includes('*') || perms.includes('adventure.admin');
  const canAdmin = isWildcard;
  const canManage = canAdmin || perms.includes('adventure.manage') || perms.includes('settings.manage');
  const canEdit = canManage || perms.includes('adventure.edit') || perms.includes('tutorials.manage');
  const canView = canEdit || perms.includes('adventure.view');
  return {
    actorName: row.name,
    roleId: effectiveRoleId,
    canView,
    canEdit,
    canManage,
    canAdmin,
  };
}

export function createAdventureControlRouter(deps: AdventureControlRouterDeps): express.Router {
  const router = express.Router();
  const { requireAuth } = deps;

  const requireAdvPerm = (level: AdvPermLevel) => (req: AuthedRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      const info = getAdventurePermissionsForUser(req.userId!);
      if (!info) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }
      const ok =
        (level === 'view' && info.canView) ||
        (level === 'edit' && info.canEdit) ||
        (level === 'manage' && info.canManage) ||
        (level === 'admin' && info.canAdmin);
      if (!ok) {
        res.status(403).json({ error: `Adventure Control permission required: adventure.${level}` });
        return;
      }
      (req as AuthedRequest & { actorName?: string }).actorName = info.actorName;
      next();
    });
  };

  const actorName = (req: AuthedRequest) => (req as AuthedRequest & { actorName?: string }).actorName || 'Admin';

  // ── Bootstrap & Global Search ────────────────────────────────────────────────

  router.get('/api/admin/adventure-control/bootstrap', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const permInfo = getAdventurePermissionsForUser(req.userId!);
      const settings = getGlobalAdventureSettings();
      const worlds = listAllWorldsAdmin();
      const templates = queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_challenge_templates ORDER BY updated_at DESC'
      ).map((t) => ({
        id: String(t.id),
        name: String(t.name),
        category: String(t.category),
        difficulty: String(t.difficulty),
        fen: String(t.fen),
        playerColor: t.player_color === 'b' ? 'b' : 'w',
        solutionMoves: JSON.parse(String(t.solution_moves_json || '[]')),
        acceptableLines: JSON.parse(String(t.acceptable_lines_json || '[]')),
        objective: String(t.objective || ''),
        explanation: String(t.explanation || ''),
        hints: JSON.parse(String(t.hints_json || '[]')),
        tags: JSON.parse(String(t.tags_json || '[]')),
        usageCount: Number(t.usage_count || 0),
        createdAt: String(t.created_at),
        updatedAt: String(t.updated_at),
      }));

      const achievements = queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_custom_achievements ORDER BY created_at DESC'
      ).map((a) => {
        const earned =
          queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_user_custom_achievements WHERE achievement_id = ?', [
            String(a.id),
          ])?.c || 0;
        return {
          id: String(a.id),
          title: String(a.title),
          description: String(a.description),
          icon: String(a.icon || 'Trophy'),
          conditionType: String(a.condition_type),
          conditionTargetId: a.condition_target_id ? String(a.condition_target_id) : null,
          conditionThreshold: Number(a.condition_threshold || 1),
          xpReward: Number(a.xp_reward || 0),
          pointsReward: Number(a.points_reward || 0),
          active: Boolean(a.active),
          earnedCount: earned,
          createdAt: String(a.created_at),
        };
      });

      const events = queryAll<Record<string, unknown>>('SELECT * FROM adventure_events ORDER BY starts_at DESC').map((e) => ({
        id: String(e.id),
        title: String(e.title),
        eventType: String(e.event_type) as AdventureEvent['eventType'],
        description: String(e.description || ''),
        worldId: e.world_id ? String(e.world_id) : null,
        xpMultiplier: Number(e.xp_multiplier || 1),
        pointsMultiplier: Number(e.points_multiplier || 1),
        bonusXp: Number(e.bonus_xp || 0),
        bonusPoints: Number(e.bonus_points || 0),
        exclusiveAchievementId: e.exclusive_achievement_id ? String(e.exclusive_achievement_id) : null,
        startsAt: String(e.starts_at),
        endsAt: String(e.ends_at),
        active: Boolean(e.active),
        computedStatus: getComputedEventStatus({
          active: Number(e.active),
          starts_at: String(e.starts_at),
          ends_at: String(e.ends_at),
        }),
        createdAt: String(e.created_at),
      }));

      const notifications = queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_notifications ORDER BY id ASC'
      ).map((n) => ({
        id: String(n.id),
        triggerEvent: String(n.trigger_event),
        title: String(n.title),
        body: String(n.body),
        deliverInGame: Boolean(n.deliver_in_game),
        deliverEmail: Boolean(n.deliver_email),
        active: Boolean(n.active),
        updatedAt: String(n.updated_at),
      }));

      const assets = queryAll<Record<string, unknown>>(
        'SELECT id, name, category, data_url, mime_type, size_bytes, created_by, created_at FROM adventure_visual_assets ORDER BY created_at DESC'
      ).map((a) => ({
        id: String(a.id),
        name: String(a.name),
        category: String(a.category),
        dataUrl: String(a.data_url),
        mimeType: String(a.mime_type),
        sizeBytes: Number(a.size_bytes || 0),
        createdBy: String(a.created_by || 'Admin'),
        createdAt: String(a.created_at),
      }));

      const snapshots = queryAll<Record<string, unknown>>(
        'SELECT id, label, actor_name, created_at FROM adventure_config_snapshots ORDER BY created_at DESC LIMIT 20'
      ).map((s) => ({
        id: String(s.id),
        label: String(s.label),
        actorName: String(s.actor_name),
        createdAt: String(s.created_at),
      }));

      const recentAudit = queryAll<Record<string, unknown>>(
        "SELECT id, actor_name, action, target, details, created_at FROM admin_audit_log WHERE action LIKE 'adventure.%' OR action LIKE 'endgame_world.%' ORDER BY created_at DESC LIMIT 40"
      ).map((a) => ({
        id: String(a.id),
        actorName: String(a.actor_name),
        action: String(a.action),
        target: String(a.target),
        details: String(a.details),
        createdAt: String(a.created_at),
      }));

      res.json({
        permissions: permInfo,
        settings,
        worlds,
        templates,
        achievements,
        events,
        notifications,
        assets,
        snapshots,
        recentAudit,
      });
    } catch (err) {
      console.error('[AdventureControl] bootstrap error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-control/search', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const q = String(req.query.q || '');
      res.json(searchAdventureAdmin(q));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Dashboard & Analytics ───────────────────────────────────────────────────

  router.get('/api/admin/adventure-control/dashboard', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const data = getAdventureDashboardAndAnalytics({
        dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
        dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
        worldId: req.query.worldId ? String(req.query.worldId) : undefined,
        levelId: req.query.levelId ? String(req.query.levelId) : undefined,
        difficulty: req.query.difficulty ? String(req.query.difficulty) : undefined,
        tier: (req.query.tier as 'all' | 'free' | 'premium') || 'all',
        userId: req.query.userId ? String(req.query.userId) : undefined,
      });
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-control/analytics/export', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const csv = buildAdventureAnalyticsCsv({
        dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
        dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
        worldId: req.query.worldId ? String(req.query.worldId) : undefined,
        difficulty: req.query.difficulty ? String(req.query.difficulty) : undefined,
        tier: (req.query.tier as 'all' | 'free' | 'premium') || 'all',
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="adventure-analytics-report.csv"');
      res.send(csv);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Worlds CRUD, Duplication & Drag-and-Drop Reorder ────────────────────────

  const WorldPayloadSchema = z.object({
    title: z.string().trim().min(2).max(120),
    subtitle: z.string().trim().max(180).default(''),
    description: z.string().trim().max(1200).default(''),
    themeColor: z.string().trim().max(24).default('#10B981'),
    bannerImage: z.string().max(400).default(''),
    icon: z.string().max(40).default('Compass'),
    difficultyLevel: z.string().max(40).default('Progressive'),
    recommendedSkill: z.string().max(60).default('All Levels'),
    introTitle: z.string().max(160).default(''),
    introBody: z.string().max(1200).default(''),
    introImage: z.string().max(400).default(''),
    completionRewardXp: z.number().int().min(0).max(50000).default(150),
    completionRewardPoints: z.number().int().min(0).max(50000).default(75),
    requiredStars: z.number().int().min(0).max(1000).default(0),
    isPremium: z.boolean().default(false),
    isPublished: z.boolean().default(true),
    isActive: z.boolean().default(true),
    isSecret: z.boolean().default(false),
    unlockType: z.enum(['free', 'premium', 'points', 'stars', 'xp', 'achievement', 'manual', 'sequential']).default('sequential'),
    pointsCost: z.number().int().min(0).max(100000).default(0),
    requiredXp: z.number().int().min(0).max(500000).default(0),
    requiredAchievementId: z.string().max(120).nullable().optional(),
    prereqWorldId: z.string().max(120).nullable().optional(),
    startsAt: z.string().max(60).nullable().optional(),
    endsAt: z.string().max(60).nullable().optional(),
    visualConfig: z.record(z.string(), z.unknown()).optional(),
  });

  router.post('/api/admin/adventure-control/worlds', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const b = WorldPayloadSchema.parse(req.body);
      const stats = queryOne<{ maxNum: number; maxSort: number }>(
        'SELECT COALESCE(MAX(world_number), 0) as maxNum, COALESCE(MAX(sort_order), 0) as maxSort FROM adventure_worlds'
      );
      const slug = b.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32) || 'world';
      const id = `world_${slug}_${Date.now().toString(36).slice(-4)}`;
      const now = new Date().toISOString();
      const vis = JSON.stringify({ ...DEFAULT_WORLD_VISUAL_CONFIG, ...(b.visualConfig || {}) });

      runSql(
        `INSERT INTO adventure_worlds (
          id, world_number, title, subtitle, description, theme_color, banner_image,
          required_stars, is_premium, is_published, sort_order, created_at,
          icon, difficulty_level, recommended_skill, intro_title, intro_body, intro_image,
          completion_reward_xp, completion_reward_points, unlock_type, points_cost,
          required_xp, required_achievement_id, prereq_world_id, is_secret, is_active,
          starts_at, ends_at, visual_config_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          (stats?.maxNum || 0) + 1,
          b.title,
          b.subtitle,
          b.description,
          b.themeColor,
          b.bannerImage,
          b.requiredStars,
          b.isPremium ? 1 : 0,
          b.isPublished ? 1 : 0,
          (stats?.maxSort || 0) + 1,
          now,
          b.icon,
          b.difficultyLevel,
          b.recommendedSkill,
          b.introTitle,
          b.introBody,
          b.introImage,
          b.completionRewardXp,
          b.completionRewardPoints,
          b.unlockType,
          b.pointsCost,
          b.requiredXp,
          b.requiredAchievementId || null,
          b.prereqWorldId || null,
          b.isSecret ? 1 : 0,
          b.isActive ? 1 : 0,
          b.startsAt || null,
          b.endsAt || null,
          vis,
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.world_created', id, `Created world "${b.title}"`);
      res.status(201).json({ success: true, id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-control/worlds/:worldId', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const existing = queryOne<Record<string, unknown>>('SELECT * FROM adventure_worlds WHERE id = ?', [worldId]);
      if (!existing) {
        res.status(404).json({ error: 'World not found' });
        return;
      }
      const b = WorldPayloadSchema.partial().parse(req.body);
      const currVis = existing.visual_config_json ? JSON.parse(String(existing.visual_config_json)) : {};
      const nextVis = b.visualConfig ? JSON.stringify({ ...DEFAULT_WORLD_VISUAL_CONFIG, ...currVis, ...b.visualConfig }) : String(existing.visual_config_json || '{}');

      runSql(
        `UPDATE adventure_worlds SET
          title = COALESCE(?, title),
          subtitle = COALESCE(?, subtitle),
          description = COALESCE(?, description),
          theme_color = COALESCE(?, theme_color),
          banner_image = COALESCE(?, banner_image),
          required_stars = COALESCE(?, required_stars),
          is_premium = COALESCE(?, is_premium),
          is_published = COALESCE(?, is_published),
          icon = COALESCE(?, icon),
          difficulty_level = COALESCE(?, difficulty_level),
          recommended_skill = COALESCE(?, recommended_skill),
          intro_title = COALESCE(?, intro_title),
          intro_body = COALESCE(?, intro_body),
          intro_image = COALESCE(?, intro_image),
          completion_reward_xp = COALESCE(?, completion_reward_xp),
          completion_reward_points = COALESCE(?, completion_reward_points),
          unlock_type = COALESCE(?, unlock_type),
          points_cost = COALESCE(?, points_cost),
          required_xp = COALESCE(?, required_xp),
          required_achievement_id = ?,
          prereq_world_id = ?,
          is_secret = COALESCE(?, is_secret),
          is_active = COALESCE(?, is_active),
          starts_at = ?,
          ends_at = ?,
          visual_config_json = ?
         WHERE id = ?`,
        [
          b.title ?? null,
          b.subtitle ?? null,
          b.description ?? null,
          b.themeColor ?? null,
          b.bannerImage ?? null,
          b.requiredStars ?? null,
          b.isPremium !== undefined ? (b.isPremium ? 1 : 0) : null,
          b.isPublished !== undefined ? (b.isPublished ? 1 : 0) : null,
          b.icon ?? null,
          b.difficultyLevel ?? null,
          b.recommendedSkill ?? null,
          b.introTitle ?? null,
          b.introBody ?? null,
          b.introImage ?? null,
          b.completionRewardXp ?? null,
          b.completionRewardPoints ?? null,
          b.unlockType ?? null,
          b.pointsCost ?? null,
          b.requiredXp ?? null,
          b.requiredAchievementId !== undefined
            ? b.requiredAchievementId
            : existing.required_achievement_id != null
              ? String(existing.required_achievement_id)
              : null,
          b.prereqWorldId !== undefined
            ? b.prereqWorldId
            : existing.prereq_world_id != null
              ? String(existing.prereq_world_id)
              : null,
          b.isSecret !== undefined ? (b.isSecret ? 1 : 0) : null,
          b.isActive !== undefined ? (b.isActive ? 1 : 0) : null,
          b.startsAt !== undefined
            ? b.startsAt
            : existing.starts_at != null
              ? String(existing.starts_at)
              : null,
          b.endsAt !== undefined
            ? b.endsAt
            : existing.ends_at != null
              ? String(existing.ends_at)
              : null,
          nextVis,
          worldId,
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.world_updated', worldId, `Updated world "${b.title || existing.title}"`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/worlds/:worldId/duplicate', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const src = queryOne<Record<string, unknown>>('SELECT * FROM adventure_worlds WHERE id = ?', [worldId]);
      if (!src) {
        res.status(404).json({ error: 'World not found' });
        return;
      }
      const stats = queryOne<{ maxNum: number; maxSort: number }>(
        'SELECT COALESCE(MAX(world_number), 0) as maxNum, COALESCE(MAX(sort_order), 0) as maxSort FROM adventure_worlds'
      );
      const newWorldId = `${worldId}_copy_${Date.now().toString(36).slice(-4)}`;
      const now = new Date().toISOString();

      runTransaction(() => {
        runSql(
          `INSERT INTO adventure_worlds (
            id, world_number, title, subtitle, description, theme_color, banner_image,
            required_stars, is_premium, is_published, sort_order, created_at,
            icon, difficulty_level, recommended_skill, intro_title, intro_body, intro_image,
            completion_reward_xp, completion_reward_points, unlock_type, points_cost,
            required_xp, required_achievement_id, prereq_world_id, is_secret, is_active,
            starts_at, ends_at, visual_config_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newWorldId,
            (stats?.maxNum || 0) + 1,
            `${String(src.title)} (Copy)`,
            String(src.subtitle || ''),
            String(src.description || ''),
            String(src.theme_color || '#10B981'),
            String(src.banner_image || ''),
            Number(src.required_stars || 0),
            Number(src.is_premium || 0),
            (stats?.maxSort || 0) + 1,
            now,
            String(src.icon || 'Compass'),
            String(src.difficulty_level || 'Progressive'),
            String(src.recommended_skill || 'All Levels'),
            String(src.intro_title || ''),
            String(src.intro_body || ''),
            String(src.intro_image || ''),
            Number(src.completion_reward_xp ?? 150),
            Number(src.completion_reward_points ?? 75),
            String(src.unlock_type || 'sequential'),
            Number(src.points_cost ?? 0),
            Number(src.required_xp ?? 0),
            src.required_achievement_id ? String(src.required_achievement_id) : null,
            src.prereq_world_id ? String(src.prereq_world_id) : null,
            Number(src.is_secret || 0),
            Number(src.is_active ?? 1),
            src.starts_at ? String(src.starts_at) : null,
            src.ends_at ? String(src.ends_at) : null,
            String(src.visual_config_json || '{}'),
          ]
        );

        const srcLevels = queryAll<Record<string, unknown>>(
          'SELECT * FROM adventure_levels WHERE world_id = ? ORDER BY sort_order ASC',
          [worldId]
        );
        for (const l of srcLevels) {
          const newLvlId = `${String(l.id)}_cp_${Date.now().toString(36).slice(-3)}`;
          runSql(
            `INSERT INTO adventure_levels (
              id, world_id, level_number, title, concept, lore, learning_objective, fen_start,
              player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation,
              xp_reward, points_reward, unlock_item_id, sort_order, created_at,
              play_mode, difficulty_rank, ai_difficulty, objective_type, is_published, briefing_json, postgame_json,
              time_limit_sec, move_limit, difficulty_tier, mistake_allowance, ai_style, ai_depth_override, ai_think_ms,
              star_rules_json, unlock_conditions_json, sub_challenges_json, learning_content_json,
              is_hidden, is_bonus, completion_message, level_type, tutorial_text
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              newLvlId,
              newWorldId,
              Number(l.level_number || 1),
              String(l.title),
              String(l.concept || ''),
              String(l.lore || ''),
              String(l.learning_objective || ''),
              String(l.fen_start),
              String(l.player_color || 'w'),
              String(l.solution_moves_json || '[]'),
              String(l.acceptable_lines_json || '[]'),
              String(l.hints_json || '[]'),
              String(l.explanation || ''),
              Number(l.xp_reward ?? 35),
              Number(l.points_reward ?? 15),
              l.unlock_item_id ? String(l.unlock_item_id) : null,
              Number(l.sort_order ?? 0),
              now,
              String(l.play_mode || 'puzzle'),
              String(l.difficulty_rank || ''),
              String(l.ai_difficulty || ''),
              String(l.objective_type || 'win'),
              Number(l.is_published ?? 1),
              String(l.briefing_json || '{}'),
              String(l.postgame_json || '{}'),
              Number(l.time_limit_sec ?? 0),
              Number(l.move_limit ?? 0),
              String(l.difficulty_tier || 'Standard'),
              Number(l.mistake_allowance ?? 3),
              String(l.ai_style || 'balanced'),
              Number(l.ai_depth_override ?? 0),
              Number(l.ai_think_ms ?? 450),
              String(l.star_rules_json || '{}'),
              String(l.unlock_conditions_json || '{}'),
              String(l.sub_challenges_json || '[]'),
              String(l.learning_content_json || '{}'),
              Number(l.is_hidden || 0),
              Number(l.is_bonus || 0),
              String(l.completion_message || ''),
              String(l.level_type || 'tactical'),
              String(l.tutorial_text || ''),
            ]
          );
        }
      });

      writeAuditLog(req.userId!, actorName(req), 'adventure.world_duplicated', newWorldId, `Duplicated ${worldId} -> ${newWorldId}`);
      res.status(201).json({ success: true, id: newWorldId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/worlds/reorder', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { worldIds } = z.object({ worldIds: z.array(z.string().min(1)).min(1) }).parse(req.body);
      runTransaction(() => {
        worldIds.forEach((wId, idx) => {
          runSql('UPDATE adventure_worlds SET sort_order = ?, world_number = ? WHERE id = ?', [idx + 1, idx + 1, wId]);
        });
      });
      writeAuditLog(req.userId!, actorName(req), 'adventure.worlds_reordered', 'adventure_worlds', `Reordered ${worldIds.length} worlds`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/adventure-control/worlds/:worldId', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const force = req.query.force === 'true';
      const existing = queryOne<{ id: string; title: string }>('SELECT id, title FROM adventure_worlds WHERE id = ?', [worldId]);
      if (!existing) {
        res.status(404).json({ error: 'World not found' });
        return;
      }
      const levelsCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_levels WHERE world_id = ?', [worldId])?.c || 0;
      const progressCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_progress WHERE world_id = ?', [worldId])?.c || 0;
      const dependents = queryAll<{ id: string; title: string }>('SELECT id, title FROM adventure_worlds WHERE prereq_world_id = ?', [worldId]);

      if (!force && (levelsCount > 0 || progressCount > 0 || dependents.length > 0)) {
        res.status(409).json({
          error: 'World has dependent levels, player progress, or downstream prerequisites. Confirm force delete to proceed.',
          dependencies: {
            levelsCount,
            progressCount,
            dependentWorlds: dependents,
          },
        });
        return;
      }

      runTransaction(() => {
        runSql('UPDATE adventure_worlds SET prereq_world_id = NULL WHERE prereq_world_id = ?', [worldId]);
        runSql('DELETE FROM adventure_active_games WHERE world_id = ?', [worldId]);
        runSql('DELETE FROM adventure_world_access_overrides WHERE world_id = ?', [worldId]);
        runSql('DELETE FROM adventure_progress WHERE world_id = ?', [worldId]);
        runSql('DELETE FROM adventure_levels WHERE world_id = ?', [worldId]);
        runSql('DELETE FROM adventure_worlds WHERE id = ?', [worldId]);
      });
      writeAuditLog(req.userId!, actorName(req), 'adventure.world_deleted', worldId, `Deleted world "${existing.title}" (force=${force})`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Levels & Challenge Builder ──────────────────────────────────────────────

  router.get('/api/admin/adventure-control/worlds/:worldId/levels', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const levels = listWorldLevelsAdmin(req.params.worldId);
      res.json({ levels });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  const LevelPayloadSchema = z.object({
    worldId: z.string().min(1).optional(),
    title: z.string().trim().min(2).max(140),
    concept: z.string().trim().max(160).default(''),
    lore: z.string().trim().max(1500).default(''),
    learningObjective: z.string().trim().max(1000).default(''),
    fenStart: z.string().trim().min(8).max(200),
    playerColor: z.enum(['w', 'b']).default('w'),
    solutionMoves: z.array(z.string()).default([]),
    acceptableLines: z.array(z.array(z.string())).default([]),
    hints: z.array(z.string()).default([]),
    explanation: z.string().max(2500).default(''),
    xpReward: z.number().int().min(0).max(20000).default(50),
    pointsReward: z.number().int().min(0).max(20000).default(25),
    unlockItemId: z.string().max(120).nullable().optional(),
    playMode: z.enum(['puzzle', 'ai_game']).default('puzzle'),
    levelType: z.string().max(40).default('tactical'),
    difficultyRank: z.string().max(40).default('Beginner'),
    difficultyTier: z.string().max(40).default('Standard'),
    aiDifficulty: z.string().max(40).default('intermediate'),
    aiStyle: z.string().max(40).default('balanced'),
    aiDepthOverride: z.number().int().min(0).max(6).default(0),
    aiThinkMs: z.number().int().min(50).max(5000).default(450),
    objectiveType: z.enum(['win', 'defend']).default('win'),
    timeLimitSec: z.number().int().min(0).max(7200).default(0),
    moveLimit: z.number().int().min(0).max(300).default(0),
    mistakeAllowance: z.number().int().min(0).max(50).default(3),
    isPublished: z.boolean().default(true),
    isHidden: z.boolean().default(false),
    isBonus: z.boolean().default(false),
    completionMessage: z.string().max(600).default(''),
    tutorialText: z.string().max(2500).default(''),
    briefing: z.record(z.string(), z.unknown()).nullable().optional(),
    postgame: z.record(z.string(), z.unknown()).nullable().optional(),
    starRulesOverride: z.record(z.string(), z.unknown()).optional(),
    unlockConditions: z.record(z.string(), z.unknown()).optional(),
    subChallenges: z.array(z.record(z.string(), z.unknown())).optional(),
    learningContent: z.record(z.string(), z.unknown()).optional(),
  });

  router.post('/api/admin/adventure-control/worlds/:worldId/levels', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const b = LevelPayloadSchema.parse(req.body);
      const check = validateChessPositionAndLines({
        fen: b.fenStart,
        solutionMoves: b.playMode === 'puzzle' ? b.solutionMoves : [],
        acceptableLines: b.playMode === 'puzzle' ? b.acceptableLines : [],
      });
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Invalid FEN or illegal move sequence' });
        return;
      }

      const stats = queryOne<{ maxNum: number; maxSort: number }>(
        'SELECT COALESCE(MAX(level_number), 0) as maxNum, COALESCE(MAX(sort_order), 0) as maxSort FROM adventure_levels WHERE world_id = ?',
        [worldId]
      );
      const id = `adv_lvl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const now = new Date().toISOString();

      runSql(
        `INSERT INTO adventure_levels (
          id, world_id, level_number, title, concept, lore, learning_objective, fen_start,
          player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation,
          xp_reward, points_reward, unlock_item_id, sort_order, created_at,
          play_mode, difficulty_rank, ai_difficulty, objective_type, is_published, briefing_json, postgame_json,
          time_limit_sec, move_limit, difficulty_tier, mistake_allowance, ai_style, ai_depth_override, ai_think_ms,
          star_rules_json, unlock_conditions_json, sub_challenges_json, learning_content_json,
          is_hidden, is_bonus, completion_message, level_type, tutorial_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          worldId,
          (stats?.maxNum || 0) + 1,
          b.title,
          b.concept,
          b.lore,
          b.learningObjective,
          check.fen,
          b.playerColor,
          JSON.stringify(b.solutionMoves),
          JSON.stringify(b.acceptableLines),
          JSON.stringify(b.hints),
          b.explanation,
          b.xpReward,
          b.pointsReward,
          b.unlockItemId || null,
          (stats?.maxSort || 0) + 1,
          now,
          b.playMode,
          b.difficultyRank,
          b.aiDifficulty,
          b.objectiveType,
          b.isPublished ? 1 : 0,
          JSON.stringify(b.briefing || {}),
          JSON.stringify(b.postgame || {}),
          b.timeLimitSec,
          b.moveLimit,
          b.difficultyTier,
          b.mistakeAllowance,
          b.aiStyle,
          b.aiDepthOverride,
          b.aiThinkMs,
          JSON.stringify(b.starRulesOverride || {}),
          JSON.stringify(b.unlockConditions || {}),
          JSON.stringify(b.subChallenges || []),
          JSON.stringify(b.learningContent || {}),
          b.isHidden ? 1 : 0,
          b.isBonus ? 1 : 0,
          b.completionMessage,
          b.levelType,
          b.tutorialText,
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.level_created', id, `Created level "${b.title}" in ${worldId}`);
      res.status(201).json({ success: true, id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-control/levels/:levelId', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { levelId } = req.params;
      const existing = queryOne<Record<string, unknown>>('SELECT * FROM adventure_levels WHERE id = ?', [levelId]);
      if (!existing) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }
      const b = LevelPayloadSchema.partial().parse(req.body);
      const nextFen = b.fenStart ?? String(existing.fen_start);
      const nextPlayMode = b.playMode ?? (existing.play_mode === 'ai_game' ? 'ai_game' : 'puzzle');
      const nextSolMoves = b.solutionMoves ?? JSON.parse(String(existing.solution_moves_json || '[]'));
      const nextAccLines = b.acceptableLines ?? JSON.parse(String(existing.acceptable_lines_json || '[]'));

      const check = validateChessPositionAndLines({
        fen: nextFen,
        solutionMoves: nextPlayMode === 'puzzle' ? nextSolMoves : [],
        acceptableLines: nextPlayMode === 'puzzle' ? nextAccLines : [],
      });
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Invalid chess position or illegal move' });
        return;
      }

      runSql(
        `UPDATE adventure_levels SET
          title = COALESCE(?, title),
          concept = COALESCE(?, concept),
          lore = COALESCE(?, lore),
          learning_objective = COALESCE(?, learning_objective),
          fen_start = ?,
          player_color = COALESCE(?, player_color),
          solution_moves_json = ?,
          acceptable_lines_json = ?,
          hints_json = COALESCE(?, hints_json),
          explanation = COALESCE(?, explanation),
          xp_reward = COALESCE(?, xp_reward),
          points_reward = COALESCE(?, points_reward),
          unlock_item_id = ?,
          play_mode = ?,
          level_type = COALESCE(?, level_type),
          difficulty_rank = COALESCE(?, difficulty_rank),
          difficulty_tier = COALESCE(?, difficulty_tier),
          ai_difficulty = COALESCE(?, ai_difficulty),
          ai_style = COALESCE(?, ai_style),
          ai_depth_override = COALESCE(?, ai_depth_override),
          ai_think_ms = COALESCE(?, ai_think_ms),
          objective_type = COALESCE(?, objective_type),
          time_limit_sec = COALESCE(?, time_limit_sec),
          move_limit = COALESCE(?, move_limit),
          mistake_allowance = COALESCE(?, mistake_allowance),
          is_published = COALESCE(?, is_published),
          is_hidden = COALESCE(?, is_hidden),
          is_bonus = COALESCE(?, is_bonus),
          completion_message = COALESCE(?, completion_message),
          tutorial_text = COALESCE(?, tutorial_text),
          briefing_json = COALESCE(?, briefing_json),
          postgame_json = COALESCE(?, postgame_json),
          star_rules_json = COALESCE(?, star_rules_json),
          unlock_conditions_json = COALESCE(?, unlock_conditions_json),
          sub_challenges_json = COALESCE(?, sub_challenges_json),
          learning_content_json = COALESCE(?, learning_content_json)
         WHERE id = ?`,
        [
          b.title ?? null,
          b.concept ?? null,
          b.lore ?? null,
          b.learningObjective ?? null,
          check.fen,
          b.playerColor ?? null,
          JSON.stringify(nextSolMoves),
          JSON.stringify(nextAccLines),
          b.hints ? JSON.stringify(b.hints) : null,
          b.explanation ?? null,
          b.xpReward ?? null,
          b.pointsReward ?? null,
          b.unlockItemId !== undefined
            ? b.unlockItemId
            : existing.unlock_item_id != null
              ? String(existing.unlock_item_id)
              : null,
          nextPlayMode,
          b.levelType ?? null,
          b.difficultyRank ?? null,
          b.difficultyTier ?? null,
          b.aiDifficulty ?? null,
          b.aiStyle ?? null,
          b.aiDepthOverride ?? null,
          b.aiThinkMs ?? null,
          b.objectiveType ?? null,
          b.timeLimitSec ?? null,
          b.moveLimit ?? null,
          b.mistakeAllowance ?? null,
          b.isPublished !== undefined ? (b.isPublished ? 1 : 0) : null,
          b.isHidden !== undefined ? (b.isHidden ? 1 : 0) : null,
          b.isBonus !== undefined ? (b.isBonus ? 1 : 0) : null,
          b.completionMessage ?? null,
          b.tutorialText ?? null,
          b.briefing !== undefined ? JSON.stringify(b.briefing || {}) : null,
          b.postgame !== undefined ? JSON.stringify(b.postgame || {}) : null,
          b.starRulesOverride !== undefined ? JSON.stringify(b.starRulesOverride) : null,
          b.unlockConditions !== undefined ? JSON.stringify(b.unlockConditions) : null,
          b.subChallenges !== undefined ? JSON.stringify(b.subChallenges) : null,
          b.learningContent !== undefined ? JSON.stringify(b.learningContent) : null,
          levelId,
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.level_updated', levelId, `Updated level "${b.title || existing.title}"`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/levels/:levelId/duplicate', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const src = queryOne<Record<string, unknown>>('SELECT * FROM adventure_levels WHERE id = ?', [req.params.levelId]);
      if (!src) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }
      const worldId = String(src.world_id);
      const stats = queryOne<{ maxNum: number; maxSort: number }>(
        'SELECT COALESCE(MAX(level_number), 0) as maxNum, COALESCE(MAX(sort_order), 0) as maxSort FROM adventure_levels WHERE world_id = ?',
        [worldId]
      );
      const newId = `adv_lvl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const now = new Date().toISOString();

      runSql(
        `INSERT INTO adventure_levels (
          id, world_id, level_number, title, concept, lore, learning_objective, fen_start,
          player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation,
          xp_reward, points_reward, unlock_item_id, sort_order, created_at,
          play_mode, difficulty_rank, ai_difficulty, objective_type, is_published, briefing_json, postgame_json,
          time_limit_sec, move_limit, difficulty_tier, mistake_allowance, ai_style, ai_depth_override, ai_think_ms,
          star_rules_json, unlock_conditions_json, sub_challenges_json, learning_content_json,
          is_hidden, is_bonus, completion_message, level_type, tutorial_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newId,
          worldId,
          (stats?.maxNum || 0) + 1,
          `${String(src.title)} (Copy)`,
          String(src.concept || ''),
          String(src.lore || ''),
          String(src.learning_objective || ''),
          String(src.fen_start),
          String(src.player_color || 'w'),
          String(src.solution_moves_json || '[]'),
          String(src.acceptable_lines_json || '[]'),
          String(src.hints_json || '[]'),
          String(src.explanation || ''),
          Number(src.xp_reward ?? 35),
          Number(src.points_reward ?? 15),
          src.unlock_item_id ? String(src.unlock_item_id) : null,
          (stats?.maxSort || 0) + 1,
          now,
          String(src.play_mode || 'puzzle'),
          String(src.difficulty_rank || ''),
          String(src.ai_difficulty || ''),
          String(src.objective_type || 'win'),
          String(src.briefing_json || '{}'),
          String(src.postgame_json || '{}'),
          Number(src.time_limit_sec ?? 0),
          Number(src.move_limit ?? 0),
          String(src.difficulty_tier || 'Standard'),
          Number(src.mistake_allowance ?? 3),
          String(src.ai_style || 'balanced'),
          Number(src.ai_depth_override ?? 0),
          Number(src.ai_think_ms ?? 450),
          String(src.star_rules_json || '{}'),
          String(src.unlock_conditions_json || '{}'),
          String(src.sub_challenges_json || '[]'),
          String(src.learning_content_json || '{}'),
          Number(src.is_hidden || 0),
          Number(src.is_bonus || 0),
          String(src.completion_message || ''),
          String(src.level_type || 'tactical'),
          String(src.tutorial_text || ''),
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.level_duplicated', newId, `Duplicated ${req.params.levelId}`);
      res.status(201).json({ success: true, id: newId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/worlds/:worldId/levels/reorder', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const { levelIds } = z.object({ levelIds: z.array(z.string().min(1)).min(1) }).parse(req.body);
      runTransaction(() => {
        levelIds.forEach((id, idx) => {
          runSql('UPDATE adventure_levels SET sort_order = ?, level_number = ? WHERE id = ? AND world_id = ?', [
            idx + 1,
            idx + 1,
            id,
            worldId,
          ]);
        });
      });
      writeAuditLog(req.userId!, actorName(req), 'adventure.levels_reordered', worldId, `Reordered ${levelIds.length} levels`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/adventure-control/levels/:levelId', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { levelId } = req.params;
      const lvl = queryOne<{ id: string; title: string; world_id: string }>('SELECT id, title, world_id FROM adventure_levels WHERE id = ?', [
        levelId,
      ]);
      if (!lvl) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }
      runTransaction(() => {
        runSql('DELETE FROM adventure_active_games WHERE level_id = ?', [levelId]);
        runSql('DELETE FROM adventure_level_access_overrides WHERE level_id = ?', [levelId]);
        runSql('DELETE FROM adventure_progress WHERE level_id = ?', [levelId]);
        runSql('DELETE FROM adventure_levels WHERE id = ?', [levelId]);
      });
      writeAuditLog(req.userId!, actorName(req), 'adventure.level_deleted', levelId, `Deleted level "${lvl.title}"`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Chess Position & Legal Solution Validator ───────────────────────────────

  router.post('/api/admin/adventure-control/validate-chess', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const body = z
        .object({
          fen: z.string(),
          solutionMoves: z.array(z.string()).optional(),
          acceptableLines: z.array(z.array(z.string())).optional(),
        })
        .parse(req.body);
      res.json(validateChessPositionAndLines(body));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Challenge Templates CRUD & Instantiate ──────────────────────────────────

  const TemplateSchema = z.object({
    name: z.string().trim().min(2).max(120),
    category: z.enum(['tactical', 'endgame', 'checkmate', 'defensive', 'puzzle', 'ai_game']).default('tactical'),
    difficulty: z.enum(['Beginner', 'Intermediate', 'Expert', 'Master', 'Grandmaster']).default('Beginner'),
    fen: z.string().trim().min(8).max(200),
    playerColor: z.enum(['w', 'b']).default('w'),
    solutionMoves: z.array(z.string()).default([]),
    acceptableLines: z.array(z.array(z.string())).default([]),
    objective: z.string().max(500).default(''),
    explanation: z.string().max(1200).default(''),
    hints: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
  });

  router.post('/api/admin/adventure-control/templates', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const b = TemplateSchema.parse(req.body);
      const check = validateChessPositionAndLines({
        fen: b.fen,
        solutionMoves: b.solutionMoves,
        acceptableLines: b.acceptableLines,
      });
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Invalid template FEN or moves' });
        return;
      }
      const id = `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const now = new Date().toISOString();
      runSql(
        `INSERT INTO adventure_challenge_templates (
          id, name, category, difficulty, fen, player_color, solution_moves_json, acceptable_lines_json,
          objective, explanation, hints_json, tags_json, usage_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          id,
          b.name,
          b.category,
          b.difficulty,
          check.fen,
          b.playerColor,
          JSON.stringify(b.solutionMoves),
          JSON.stringify(b.acceptableLines),
          b.objective,
          b.explanation,
          JSON.stringify(b.hints),
          JSON.stringify(b.tags),
          now,
          now,
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.template_created', id, `Created template "${b.name}"`);
      res.status(201).json({ success: true, id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/adventure-control/templates/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      runSql('DELETE FROM adventure_challenge_templates WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/templates/:id/instantiate', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const tpl = queryOne<Record<string, unknown>>('SELECT * FROM adventure_challenge_templates WHERE id = ?', [
        req.params.id,
      ]);
      if (!tpl) {
        res.status(404).json({ error: 'Template not found' });
        return;
      }
      const { worldId } = z.object({ worldId: z.string().min(1) }).parse(req.body);
      const stats = queryOne<{ maxNum: number; maxSort: number }>(
        'SELECT COALESCE(MAX(level_number), 0) as maxNum, COALESCE(MAX(sort_order), 0) as maxSort FROM adventure_levels WHERE world_id = ?',
        [worldId]
      );
      const id = `adv_lvl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const now = new Date().toISOString();
      const cat = String(tpl.category || 'tactical');
      const playMode = cat === 'ai_game' ? 'ai_game' : 'puzzle';

      runTransaction(() => {
        runSql(
          `INSERT INTO adventure_levels (
            id, world_id, level_number, title, concept, lore, learning_objective, fen_start,
            player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation,
            xp_reward, points_reward, sort_order, created_at, play_mode, difficulty_rank, level_type
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 45, 20, ?, ?, ?, ?, ?)`,
          [
            id,
            worldId,
            (stats?.maxNum || 0) + 1,
            String(tpl.name),
            String(tpl.category),
            String(tpl.objective || ''),
            String(tpl.objective || ''),
            String(tpl.fen),
            String(tpl.player_color || 'w'),
            String(tpl.solution_moves_json || '[]'),
            String(tpl.acceptable_lines_json || '[]'),
            String(tpl.hints_json || '[]'),
            String(tpl.explanation || ''),
            (stats?.maxSort || 0) + 1,
            now,
            playMode,
            String(tpl.difficulty || 'Beginner'),
            cat,
          ]
        );
        runSql('UPDATE adventure_challenge_templates SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?', [
          now,
          req.params.id,
        ]);
      });

      writeAuditLog(req.userId!, actorName(req), 'adventure.template_instantiated', id, `Instantiated template ${req.params.id} into ${worldId}`);
      res.status(201).json({ success: true, levelId: id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Custom Achievements CRUD ────────────────────────────────────────────────

  const AchievementSchema = z.object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(400),
    icon: z.string().max(40).default('Trophy'),
    conditionType: z.enum(['levels_completed', 'world_completed', 'stars_earned', 'perfect_three_stars', 'ai_wins', 'custom_manual']),
    conditionTargetId: z.string().max(120).nullable().optional(),
    conditionThreshold: z.number().int().min(1).max(10000).default(1),
    xpReward: z.number().int().min(0).max(20000).default(100),
    pointsReward: z.number().int().min(0).max(20000).default(50),
    active: z.boolean().default(true),
  });

  router.post('/api/admin/adventure-control/achievements', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const b = AchievementSchema.parse(req.body);
      const id = `cach_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      runSql(
        `INSERT INTO adventure_custom_achievements (
          id, title, description, icon, condition_type, condition_target_id, condition_threshold, xp_reward, points_reward, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          b.title,
          b.description,
          b.icon,
          b.conditionType,
          b.conditionTargetId || null,
          b.conditionThreshold,
          b.xpReward,
          b.pointsReward,
          b.active ? 1 : 0,
          new Date().toISOString(),
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.achievement_created', id, `Created achievement "${b.title}"`);
      res.status(201).json({ success: true, id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-control/achievements/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const b = AchievementSchema.partial().parse(req.body);
      runSql(
        `UPDATE adventure_custom_achievements SET
          title = COALESCE(?, title),
          description = COALESCE(?, description),
          icon = COALESCE(?, icon),
          condition_type = COALESCE(?, condition_type),
          condition_threshold = COALESCE(?, condition_threshold),
          xp_reward = COALESCE(?, xp_reward),
          points_reward = COALESCE(?, points_reward),
          active = COALESCE(?, active)
         WHERE id = ?`,
        [
          b.title ?? null,
          b.description ?? null,
          b.icon ?? null,
          b.conditionType ?? null,
          b.conditionThreshold ?? null,
          b.xpReward ?? null,
          b.pointsReward ?? null,
          b.active !== undefined ? (b.active ? 1 : 0) : null,
          req.params.id,
        ]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/adventure-control/achievements/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      runTransaction(() => {
        runSql('DELETE FROM adventure_user_custom_achievements WHERE achievement_id = ?', [req.params.id]);
        runSql('DELETE FROM adventure_custom_achievements WHERE id = ?', [req.params.id]);
      });
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Scoring Simulator & Persona Progression Preview ─────────────────────────

  router.post('/api/admin/adventure-control/simulate-scoring', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const body = z
        .object({
          levelId: z.string().optional(),
          worldId: z.string().optional(),
          accuracy: z.number().min(0).max(100).default(85),
          hintsUsed: z.number().int().min(0).default(0),
          movesTaken: z.number().int().min(1).default(18),
          elapsedSec: z.number().int().min(0).default(90),
          mistakesCount: z.number().int().min(0).default(0),
          isFirstCompletion: z.boolean().default(true),
          prevBestStars: z.number().int().min(0).max(3).default(0),
        })
        .parse(req.body);
      res.json(simulateAdventureScoring(body));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-control/preview-persona', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const persona = String(req.query.persona || 'new_player');
      let worlds = [];
      if (persona === 'free_user') {
        worlds = getAdventureWorldsForUser(null, false, false, false);
      } else if (persona === 'premium_user') {
        worlds = getAdventureWorldsForUser(null, true, false, false);
      } else if (persona === 'returning_player') {
        // Pick an active learner with progress if one exists, otherwise null
        const sampleLearner = queryOne<{ user_id: string }>(
          'SELECT user_id FROM adventure_progress GROUP BY user_id ORDER BY COUNT(*) DESC LIMIT 1'
        );
        worlds = getAdventureWorldsForUser(sampleLearner?.user_id || null, false, false, false);
      } else {
        worlds = getAdventureWorldsForUser(null, false, false, false);
      }
      res.json({ persona, worlds });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Events & Seasonal Campaigns ─────────────────────────────────────────────

  const EventSchema = z.object({
    title: z.string().trim().min(2).max(140),
    eventType: z.enum([
      'limited_world',
      'weekend_challenge',
      'seasonal_campaign',
      'ai_tournament',
      'bonus_multiplier',
      'exclusive_achievement',
      'community_challenge',
    ]),
    description: z.string().max(600).default(''),
    worldId: z.string().max(120).nullable().optional(),
    xpMultiplier: z.number().min(1).max(5).default(1),
    pointsMultiplier: z.number().min(1).max(5).default(1),
    bonusXp: z.number().int().min(0).max(10000).default(0),
    bonusPoints: z.number().int().min(0).max(10000).default(0),
    exclusiveAchievementId: z.string().max(120).nullable().optional(),
    startsAt: z.string(),
    endsAt: z.string(),
    active: z.boolean().default(true),
  });

  router.post('/api/admin/adventure-control/events', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const b = EventSchema.parse(req.body);
      const id = `aevt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      runSql(
        `INSERT INTO adventure_events (
          id, title, event_type, description, world_id, xp_multiplier, points_multiplier,
          bonus_xp, bonus_points, exclusive_achievement_id, starts_at, ends_at, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          b.title,
          b.eventType,
          b.description,
          b.worldId || null,
          b.xpMultiplier,
          b.pointsMultiplier,
          b.bonusXp,
          b.bonusPoints,
          b.exclusiveAchievementId || null,
          b.startsAt,
          b.endsAt,
          b.active ? 1 : 0,
          new Date().toISOString(),
        ]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.event_created', id, `Created event "${b.title}"`);
      res.status(201).json({ success: true, id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-control/events/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const b = EventSchema.partial().parse(req.body);
      runSql(
        `UPDATE adventure_events SET
          title = COALESCE(?, title),
          event_type = COALESCE(?, event_type),
          description = COALESCE(?, description),
          xp_multiplier = COALESCE(?, xp_multiplier),
          points_multiplier = COALESCE(?, points_multiplier),
          starts_at = COALESCE(?, starts_at),
          ends_at = COALESCE(?, ends_at),
          active = COALESCE(?, active)
         WHERE id = ?`,
        [
          b.title ?? null,
          b.eventType ?? null,
          b.description ?? null,
          b.xpMultiplier ?? null,
          b.pointsMultiplier ?? null,
          b.startsAt ?? null,
          b.endsAt ?? null,
          b.active !== undefined ? (b.active ? 1 : 0) : null,
          req.params.id,
        ]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/adventure-control/events/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      runSql('DELETE FROM adventure_events WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Notifications Templates & Dispatch ──────────────────────────────────────

  router.put('/api/admin/adventure-control/notifications/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const b = z
        .object({
          title: z.string().trim().min(2).max(160),
          body: z.string().trim().min(2).max(800),
          deliverInGame: z.boolean(),
          deliverEmail: z.boolean(),
          active: z.boolean(),
        })
        .parse(req.body);
      runSql(
        `UPDATE adventure_notifications SET title = ?, body = ?, deliver_in_game = ?, deliver_email = ?, active = ?, updated_at = ? WHERE id = ?`,
        [b.title, b.body, b.deliverInGame ? 1 : 0, b.deliverEmail ? 1 : 0, b.active ? 1 : 0, new Date().toISOString(), req.params.id]
      );
      writeAuditLog(req.userId!, actorName(req), 'adventure.notification_updated', req.params.id, `Updated template "${b.title}"`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Visual Assets Upload (Strict Image Validation) ──────────────────────────

  const AssetUploadSchema = z.object({
    name: z.string().trim().min(1).max(120),
    category: z.enum(['world_banner', 'world_bg', 'intro_art', 'icon', 'completion_art']).default('world_banner'),
    dataUrl: z.string().min(20).max(2_200_000),
  });

  router.post('/api/admin/adventure-control/assets', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const b = AssetUploadSchema.parse(req.body);
      const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(b.dataUrl.trim());
      if (!match) {
        res.status(400).json({ error: 'Only PNG, JPEG, or WebP base64 image uploads are permitted.' });
        return;
      }
      const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      const rawBuffer = Buffer.from(match[2], 'base64');
      const approxBytes = rawBuffer.length;
      const storageCfg = getStorageConfig();
      if (approxBytes > storageCfg.maxUploadBytes) {
        res.status(400).json({ error: `Image size exceeds ${(storageCfg.maxUploadBytes / 1_000_000).toFixed(1)} MB limit.` });
        return;
      }
      if (!verifyImageMagicBytes(rawBuffer, mimeType)) {
        res.status(400).json({ error: 'File contents do not match the declared PNG, JPEG, or WebP image format.' });
        return;
      }
      const sha256 = computeSha256(rawBuffer);
      if (storageCfg.deduplicateUploads) {
        const dup = findUploadBySha256(sha256);
        if (dup) {
          const existingAsset = queryOne<{
            id: string;
            name: string;
            category: string;
            data_url: string;
            mime_type: string;
            size_bytes: number;
            created_by: string;
            created_at: string;
          }>('SELECT * FROM adventure_visual_assets WHERE id = ?', [dup.id]);
          if (existingAsset) {
            res.status(200).json({
              success: true,
              deduplicated: true,
              canonicalPath: dup.canonicalPath,
              asset: {
                id: existingAsset.id,
                name: existingAsset.name,
                category: existingAsset.category,
                dataUrl: existingAsset.data_url,
                mimeType: existingAsset.mime_type,
                sizeBytes: existingAsset.size_bytes,
                createdBy: existingAsset.created_by,
                createdAt: existingAsset.created_at,
              },
            });
            return;
          }
        }
      }
      const id = `adv_ast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const now = new Date().toISOString();
      runSql(
        `INSERT INTO adventure_visual_assets (id, name, category, data_url, mime_type, size_bytes, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, b.name, b.category, b.dataUrl.trim(), mimeType, approxBytes, actorName(req), now]
      );
      const reg = registerUploadRecord({
        assetId: id,
        folder: b.category === 'icon' ? 'uploads' : 'worlds',
        originalName: b.name,
        mimeType,
        sizeBytes: approxBytes,
        sha256,
        visibility: storageCfg.defaultUploadVisibility,
        sourceFeature: `adventure_${b.category}`,
        storageBackend: 'sqlite_temp',
        uploadedBy: actorName(req),
      });
      writeAuditLog(req.userId!, actorName(req), 'adventure.asset_uploaded', id, `Uploaded asset "${b.name}" (${mimeType}, ${approxBytes}B, ${reg.canonicalPath})`);
      res.status(201).json({
        success: true,
        canonicalPath: reg.canonicalPath,
        asset: { id, name: b.name, category: b.category, dataUrl: b.dataUrl.trim(), mimeType, sizeBytes: approxBytes, createdBy: actorName(req), createdAt: now },
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.delete('/api/admin/adventure-control/assets/:id', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      runSql('DELETE FROM adventure_visual_assets WHERE id = ?', [req.params.id]);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Player Management, Access Overrides, Progress Resets & Snapshots ─────────

  router.get('/api/admin/adventure-control/players', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const users = queryAll<{
        id: string;
        name: string;
        email: string;
        role: string;
        xp: number;
        points_balance: number;
        last_seen_at: string;
        state_json: string;
      }>(
        q
          ? 'SELECT id, name, email, role, xp, points_balance, last_seen_at, state_json FROM academy_users WHERE LOWER(name) LIKE ? OR LOWER(email) LIKE ? ORDER BY last_seen_at DESC LIMIT 60'
          : 'SELECT id, name, email, role, xp, points_balance, last_seen_at, state_json FROM academy_users ORDER BY last_seen_at DESC LIMIT 60',
        q ? [`%${q}%`, `%${q}%`] : []
      );

      const players = users.map((u) => {
        let sub = 'free';
        try {
          const parsed = JSON.parse(u.state_json || '{}') as { subscription?: string };
          sub = parsed.subscription === 'premium' || u.role === 'admin' ? 'premium' : 'free';
        } catch {
          sub = u.role === 'admin' ? 'premium' : 'free';
        }
        const prog = queryOne<{ completed: number; stars: number; avgDur: number; lastComp: string }>(
          'SELECT COUNT(*) as completed, COALESCE(SUM(stars), 0) as stars, COALESCE(AVG(NULLIF(duration_sec, 0)), 0) as avgDur, MAX(completed_at) as lastComp FROM adventure_progress WHERE user_id = ? AND stars > 0',
          [u.id]
        );
        const fails = queryOne<{ c: number }>(
          "SELECT COUNT(*) as c FROM adventure_attempt_logs WHERE user_id = ? AND outcome = 'loss'",
          [u.id]
        )?.c || 0;
        const activeLvl = queryOne<{ level_id: string }>(
          'SELECT level_id FROM adventure_active_games WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1',
          [u.id]
        )?.level_id || null;

        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          subscription: sub,
          xp: u.xp || 0,
          pointsBalance: u.points_balance || 0,
          completedLevels: prog?.completed || 0,
          totalStars: prog?.stars || 0,
          failedAttempts: fails,
          avgDurationSec: Math.round(prog?.avgDur || 0),
          activeLevelId: activeLvl,
          lastActivityAt: prog?.lastComp || u.last_seen_at,
        };
      });

      res.json({ players });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-control/players/:userId', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const u = queryOne<{
        id: string;
        name: string;
        email: string;
        role: string;
        xp: number;
        points_balance: number;
        state_json: string;
        last_seen_at: string;
      }>('SELECT * FROM academy_users WHERE id = ?', [userId]);
      if (!u) {
        res.status(404).json({ error: 'Player not found' });
        return;
      }

      const isAdmin = u.role === 'admin';
      let userSub = isAdmin ? 'premium' : 'free';
      try {
        const parsed = JSON.parse(u.state_json || '{}') as { subscription?: string };
        if (parsed.subscription === 'premium') userSub = 'premium';
      } catch {
        // default fallback
      }
      const isPro = userSub === 'premium' || isAdmin;
      const worlds = getAdventureWorldsForUser(userId, isPro, false, true);
      const progress = queryAll<Record<string, unknown>>(
        `SELECT ap.*, al.title as level_title, al.level_number, aw.title as world_title
         FROM adventure_progress ap
         LEFT JOIN adventure_levels al ON al.id = ap.level_id
         LEFT JOIN adventure_worlds aw ON aw.id = ap.world_id
         WHERE ap.user_id = ?
         ORDER BY ap.completed_at DESC`,
        [userId]
      );
      const attempts = queryAll<Record<string, unknown>>(
        `SELECT aa.*, al.title as level_title
         FROM adventure_attempt_logs aa
         LEFT JOIN adventure_levels al ON al.id = aa.level_id
         WHERE aa.user_id = ?
         ORDER BY aa.created_at DESC LIMIT 40`,
        [userId]
      );
      const levelOverrides = queryAll<{ level_id: string; access_mode: string }>(
        'SELECT level_id, access_mode FROM adventure_level_access_overrides WHERE user_id = ?',
        [userId]
      );
      const customAch = queryAll<{ achievement_id: string; granted_via: string; granted_at: string }>(
        'SELECT achievement_id, granted_via, granted_at FROM adventure_user_custom_achievements WHERE user_id = ?',
        [userId]
      );
      const snapshots = queryAll<{ id: string; actor_name: string; reason: string; created_at: string }>(
        'SELECT id, actor_name, reason, created_at FROM adventure_progress_snapshots WHERE user_id = ? ORDER BY created_at DESC LIMIT 15',
        [userId]
      );
      const noteRow = queryOne<{ note: string; updated_by: string; updated_at: string }>(
        'SELECT note, updated_by, updated_at FROM adventure_user_notes WHERE user_id = ?',
        [userId]
      );

      res.json({
        player: {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          subscription: userSub,
          xp: u.xp || 0,
          pointsBalance: u.points_balance || 0,
          lastSeenAt: u.last_seen_at,
        },
        worlds,
        progress,
        attempts,
        levelOverrides,
        customAchievementsEarned: customAch,
        snapshots,
        note: noteRow || { note: '', updated_by: '', updated_at: '' },
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/players/:userId/world-access', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const { worldId, mode } = z
        .object({ worldId: z.string().min(1), mode: z.enum(['grant', 'revoke', 'clear']) })
        .parse(req.body);
      if (mode === 'clear') {
        runSql('DELETE FROM adventure_world_access_overrides WHERE user_id = ? AND world_id = ?', [userId, worldId]);
      } else {
        runSql(
          `INSERT INTO adventure_world_access_overrides (user_id, world_id, access_mode, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, world_id) DO UPDATE SET access_mode = excluded.access_mode, updated_at = excluded.updated_at`,
          [userId, worldId, mode, new Date().toISOString()]
        );
        if (mode === 'grant') {
          const w = queryOne<{ title: string }>('SELECT title FROM adventure_worlds WHERE id = ?', [worldId]);
          dispatchAdventureNotification({ userId, triggerEvent: 'world_unlocked', vars: { worldTitle: w?.title || worldId } });
        }
      }
      writeAuditLog(req.userId!, actorName(req), 'adventure.player_world_access', `${userId}:${worldId}`, `mode=${mode}`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/players/:userId/level-access', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const { levelId, mode } = z
        .object({ levelId: z.string().min(1), mode: z.enum(['grant', 'revoke', 'clear']) })
        .parse(req.body);
      if (mode === 'clear') {
        runSql('DELETE FROM adventure_level_access_overrides WHERE user_id = ? AND level_id = ?', [userId, levelId]);
      } else {
        runSql(
          `INSERT INTO adventure_level_access_overrides (user_id, level_id, access_mode, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id, level_id) DO UPDATE SET access_mode = excluded.access_mode, updated_at = excluded.updated_at`,
          [userId, levelId, mode, new Date().toISOString()]
        );
      }
      writeAuditLog(req.userId!, actorName(req), 'adventure.player_level_access', `${userId}:${levelId}`, `mode=${mode}`);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/players/:userId/grant-achievement', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const { achievementId } = z.object({ achievementId: z.string().min(1) }).parse(req.body);
      const ach = queryOne<{ id: string; title: string; xp_reward: number; points_reward: number }>(
        'SELECT id, title, xp_reward, points_reward FROM adventure_custom_achievements WHERE id = ?',
        [achievementId]
      );
      if (!ach) {
        res.status(404).json({ error: 'Achievement not found' });
        return;
      }
      const already = queryOne('SELECT 1 FROM adventure_user_custom_achievements WHERE user_id = ? AND achievement_id = ?', [
        userId,
        achievementId,
      ]);
      if (already) {
        res.status(409).json({ error: 'Player already owns this achievement (duplicate reward prevented).' });
        return;
      }

      const now = new Date().toISOString();
      runTransaction(() => {
        runSql(
          'INSERT INTO adventure_user_custom_achievements (user_id, achievement_id, granted_via, granted_at) VALUES (?, ?, ?, ?)',
          [userId, achievementId, 'admin_manual', now]
        );
        const u = queryOne<{ xp: number; points_balance: number; points_earned: number }>(
          'SELECT xp, points_balance, points_earned FROM academy_users WHERE id = ?',
          [userId]
        );
        if (u) {
          const nextBal = (u.points_balance || 0) + (ach.points_reward || 0);
          runSql('UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?', [
            (u.xp || 0) + (ach.xp_reward || 0),
            nextBal,
            (u.points_earned || 0) + (ach.points_reward || 0),
            now,
            userId,
          ]);
          if (ach.points_reward > 0) {
            runSql(
              `INSERT OR IGNORE INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at)
               VALUES (?, ?, 'adventure_admin_ach', ?, ?, ?, 'earn', ?, ?)`,
              [makeId('pt'), userId, `adv_ach:${userId}:${achievementId}`, ach.points_reward, nextBal, `Admin granted Achievement: ${ach.title}`, now]
            );
          }
        }
      });
      dispatchAdventureNotification({
        userId,
        triggerEvent: 'achievement_earned',
        vars: { achievementTitle: ach.title, xp: ach.xp_reward, points: ach.points_reward },
      });
      writeAuditLog(req.userId!, actorName(req), 'adventure.achievement_granted', `${userId}:${achievementId}`, ach.title);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/players/:userId/grant-reward', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const { xpDelta, pointsDelta, reason } = z
        .object({
          xpDelta: z.number().int().min(-50000).max(50000),
          pointsDelta: z.number().int().min(-50000).max(50000),
          reason: z.string().trim().min(2).max(200),
        })
        .parse(req.body);
      const u = queryOne<{ xp: number; points_balance: number; points_earned: number }>(
        'SELECT xp, points_balance, points_earned FROM academy_users WHERE id = ?',
        [userId]
      );
      if (!u) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      const nextXp = Math.max(0, (u.xp || 0) + xpDelta);
      const nextBal = Math.max(0, (u.points_balance || 0) + pointsDelta);
      const nextEarned = pointsDelta > 0 ? (u.points_earned || 0) + pointsDelta : u.points_earned || 0;
      const now = new Date().toISOString();

      runTransaction(() => {
        runSql('UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?', [
          nextXp,
          nextBal,
          nextEarned,
          now,
          userId,
        ]);
        if (pointsDelta !== 0) {
          runSql(
            `INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at)
             VALUES (?, ?, 'adventure_admin_adjust', ?, ?, ?, ?, ?, ?)`,
            [
              makeId('pt'),
              userId,
              `adv_adj:${Date.now()}`,
              pointsDelta,
              nextBal,
              pointsDelta >= 0 ? 'earn' : 'spend',
              `Adventure Admin: ${reason}`,
              now,
            ]
          );
        }
      });
      if (xpDelta > 0 || pointsDelta > 0) {
        dispatchAdventureNotification({
          userId,
          triggerEvent: 'reward_granted',
          vars: { xp: Math.max(0, xpDelta), points: Math.max(0, pointsDelta) },
        });
      }
      writeAuditLog(req.userId!, actorName(req), 'adventure.reward_adjusted', userId, `XP ${xpDelta >= 0 ? '+' : ''}${xpDelta}, Pts ${pointsDelta >= 0 ? '+' : ''}${pointsDelta} (${reason})`);
      res.json({ success: true, xp: nextXp, pointsBalance: nextBal });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/players/:userId/reset-progress', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const { scope, targetId } = z
        .object({
          scope: z.enum(['level', 'world', 'all']),
          targetId: z.string().optional(),
        })
        .parse(req.body);

      const snapshotId = createAdventurePlayerSnapshot(
        userId,
        actorName(req),
        `Auto-snapshot before ${scope} reset${targetId ? ` (${targetId})` : ''}`
      );

      runTransaction(() => {
        if (scope === 'level' && targetId) {
          runSql('DELETE FROM adventure_progress WHERE user_id = ? AND level_id = ?', [userId, targetId]);
          runSql('DELETE FROM adventure_active_games WHERE user_id = ? AND level_id = ?', [userId, targetId]);
        } else if (scope === 'world' && targetId) {
          runSql('DELETE FROM adventure_progress WHERE user_id = ? AND world_id = ?', [userId, targetId]);
          runSql('DELETE FROM adventure_active_games WHERE user_id = ? AND world_id = ?', [userId, targetId]);
        } else if (scope === 'all') {
          runSql('DELETE FROM adventure_progress WHERE user_id = ?', [userId]);
          runSql('DELETE FROM adventure_active_games WHERE user_id = ?', [userId]);
        }
      });

      writeAuditLog(
        req.userId!,
        actorName(req),
        'adventure.player_progress_reset',
        userId,
        `Reset scope=${scope} target=${targetId || 'all'} (snapshot=${snapshotId})`
      );
      res.json({ success: true, snapshotId });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/players/restore-snapshot', requireAdvPerm('manage'), (req: AuthedRequest, res: Response) => {
    try {
      const { snapshotId } = z.object({ snapshotId: z.string().min(1) }).parse(req.body);
      const out = restoreAdventurePlayerSnapshot(snapshotId, actorName(req));
      res.json({ success: true, ...out });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-control/players/:userId/note', requireAdvPerm('edit'), (req: AuthedRequest, res: Response) => {
    try {
      const { userId } = req.params;
      const { note } = z.object({ note: z.string().max(2000) }).parse(req.body);
      runSql(
        `INSERT INTO adventure_user_notes (user_id, note, updated_by, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
        [userId, note, actorName(req), new Date().toISOString()]
      );
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Diagnostics Scanner & Sandbox Verification ──────────────────────────────

  router.post('/api/admin/adventure-control/diagnostics/run', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const issues = runAdventureDiagnostics();
      res.json({
        scannedAt: new Date().toISOString(),
        totalIssues: issues.length,
        errorsCount: issues.filter((i) => i.severity === 'error').length,
        warningsCount: issues.filter((i) => i.severity === 'warning').length,
        issues,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/sandbox/simulate-run', requireAdvPerm('view'), (req: AuthedRequest, res: Response) => {
    try {
      const body = z
        .object({
          levelId: z.string().min(1),
          playedMoves: z.array(z.string()).default([]),
          hintsUsed: z.number().int().min(0).default(0),
          elapsedSec: z.number().int().min(0).default(60),
        })
        .parse(req.body);
      const lvl = listWorldLevelsAdmin().find((l) => l.id === body.levelId);
      if (!lvl) {
        res.status(404).json({ error: 'Level not found' });
        return;
      }
      const check = validateChessPositionAndLines({
        fen: lvl.fenStart,
        solutionMoves: body.playedMoves,
      });
      const scoring = simulateAdventureScoring({
        levelId: lvl.id,
        worldId: lvl.worldId,
        accuracy: check.valid ? 95 : 55,
        hintsUsed: body.hintsUsed,
        movesTaken: Math.max(1, body.playedMoves.length),
        elapsedSec: body.elapsedSec,
        mistakesCount: check.moveValidationErrors.length,
        isFirstCompletion: true,
        prevBestStars: 0,
      });
      res.json({
        sandboxOnly: true,
        mutatedDatabase: false,
        levelTitle: lvl.title,
        moveValidation: check,
        scoringPreview: scoring,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Global Settings & Config Rollback Snapshots ─────────────────────────────

  router.put('/api/admin/adventure-control/settings', requireAdvPerm('admin'), (req: AuthedRequest, res: Response) => {
    try {
      const current = getGlobalAdventureSettings();
      const next: GlobalAdventureSettings = {
        ...current,
        ...(req.body as Partial<GlobalAdventureSettings>),
        xpMultiplier: Math.max(0.5, Math.min(5, Number((req.body as Partial<GlobalAdventureSettings>)?.xpMultiplier ?? current.xpMultiplier))),
        pointsMultiplier: Math.max(0.5, Math.min(5, Number((req.body as Partial<GlobalAdventureSettings>)?.pointsMultiplier ?? current.pointsMultiplier))),
      };
      createConfigSnapshot('Auto-snapshot before settings update', actorName(req));
      const saved = saveGlobalAdventureSettings(next);
      const p3 = getPhase3Config();
      savePhase3Config({ ...p3, adventureModeEnabled: saved.enabled, freeWorldsLimit: saved.defaultFreeWorldsLimit });
      writeAuditLog(req.userId!, actorName(req), 'adventure.global_settings_updated', 'phase3_config', `XP x${saved.xpMultiplier}, Pts x${saved.pointsMultiplier}, Maint=${saved.maintenanceMode}`);
      res.json({ success: true, settings: saved });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/snapshots', requireAdvPerm('admin'), (req: AuthedRequest, res: Response) => {
    try {
      const { label } = z.object({ label: z.string().trim().min(2).max(120) }).parse(req.body);
      const snap = createConfigSnapshot(label, actorName(req));
      writeAuditLog(req.userId!, actorName(req), 'adventure.config_snapshot_created', snap.id, label);
      res.status(201).json({ success: true, snapshot: snap });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-control/snapshots/:id/restore', requireAdvPerm('admin'), (req: AuthedRequest, res: Response) => {
    try {
      const result = restoreConfigSnapshot(req.params.id, actorName(req));
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Player-facing Notifications & Points Unlock Endpoints ───────────────────

  router.get('/api/adventure/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const rows = queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_user_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
        [req.userId!]
      ).map((r) => ({
        id: String(r.id),
        triggerEvent: String(r.trigger_event),
        title: String(r.title),
        body: String(r.body),
        isRead: Boolean(r.is_read),
        createdAt: String(r.created_at),
      }));
      res.json({ notifications: rows, unreadCount: rows.filter((x) => !x.isRead).length });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/adventure/notifications/read', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      runSql('UPDATE adventure_user_notifications SET is_read = 1 WHERE user_id = ?', [req.userId!]);
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/adventure/worlds/:worldId/unlock-with-points', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const { worldId } = req.params;
      const userId = req.userId!;
      const w = queryOne<{ id: string; title: string; unlock_type: string; points_cost: number }>(
        'SELECT id, title, unlock_type, points_cost FROM adventure_worlds WHERE id = ?',
        [worldId]
      );
      if (!w) {
        res.status(404).json({ error: 'World not found' });
        return;
      }
      if (w.points_cost <= 0) {
        res.status(400).json({ error: 'This world cannot be purchased with points.' });
        return;
      }
      const existingOv = queryOne<{ access_mode: string }>(
        'SELECT access_mode FROM adventure_world_access_overrides WHERE user_id = ? AND world_id = ?',
        [userId, worldId]
      );
      if (existingOv?.access_mode === 'grant') {
        res.status(400).json({ error: 'World already unlocked.' });
        return;
      }
      const u = queryOne<{ points_balance: number; points_spent: number }>(
        'SELECT points_balance, points_spent FROM academy_users WHERE id = ?',
        [userId]
      );
      if (!u || (u.points_balance || 0) < w.points_cost) {
        res.status(400).json({ error: `Need ${w.points_cost} points to unlock ${w.title}.` });
        return;
      }
      const now = new Date().toISOString();
      const nextBal = u.points_balance - w.points_cost;
      runTransaction(() => {
        runSql('UPDATE academy_users SET points_balance = ?, points_spent = ?, updated_at = ? WHERE id = ?', [
          nextBal,
          (u.points_spent || 0) + w.points_cost,
          now,
          userId,
        ]);
        runSql(
          `INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at)
           VALUES (?, ?, 'adventure_world_unlock', ?, ?, ?, 'spend', ?, ?)`,
          [makeId('pt'), userId, `adv_world_buy:${userId}:${worldId}`, -w.points_cost, nextBal, `Unlocked Adventure World: ${w.title}`, now]
        );
        runSql(
          `INSERT INTO adventure_world_access_overrides (user_id, world_id, access_mode, updated_at)
           VALUES (?, ?, 'grant', ?)
           ON CONFLICT(user_id, world_id) DO UPDATE SET access_mode = 'grant', updated_at = excluded.updated_at`,
          [userId, worldId, now]
        );
      });
      dispatchAdventureNotification({ userId, triggerEvent: 'world_unlocked', vars: { worldTitle: w.title } });
      res.json({ success: true, newBalance: nextBal });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  return router;
}
