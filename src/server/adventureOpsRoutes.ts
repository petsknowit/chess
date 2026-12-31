import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { queryAll, queryOne, runSql, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import {
  createVerifiedBackup,
  getAiCalibrationReport,
  getCommandCenterOverview,
  getDependencyGraph,
  getFeatureToggles,
  getJourneyAnalytics,
  getLiveActivitySnapshot,
  getRewardEconomyOverview,
  getStuckDetectionReport,
  getStuckThresholds,
  inspectPlayerJourney,
  issuePlayerCompensation,
  listChangeHistory,
  listTestRuns,
  listVerifiedBackups,
  recordChangeHistory,
  restoreBackupSafely,
  rollbackChangeHistoryEntry,
  runAutomatedLevelTests,
  runAutomationTask,
  runFullHealthMonitor,
  saveFeatureToggles,
  saveStuckThresholds,
  simulatePlayerJourney,
  updateWorldDependency,
  verifyBackupIntegrity,
} from './adventureOpsDb.ts';
import type { AcademyUser } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
  actorName?: string;
}

interface AdventureOpsRouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
}

type AdvPermLevel = 'view' | 'edit' | 'manage' | 'admin';

function checkAdvPerm(userId: string): { actorName: string; canView: boolean; canEdit: boolean; canManage: boolean; canAdmin: boolean } | null {
  const row = queryOne<{ name: string; role: string; rbac_role: string }>(
    'SELECT name, role, rbac_role FROM academy_users WHERE id = ?',
    [userId]
  );
  if (!row) return null;
  if (row.role === 'admin') {
    return { actorName: row.name, canView: true, canEdit: true, canManage: true, canAdmin: true };
  }
  const roleRow = queryOne<{ permissions_json: string }>('SELECT permissions_json FROM rbac_roles WHERE id = ?', [
    row.rbac_role || 'learner',
  ]);
  let perms: string[] = [];
  if (roleRow) {
    try {
      perms = JSON.parse(roleRow.permissions_json || '[]') as string[];
    } catch {
      perms = [];
    }
  }
  const canAdmin = perms.includes('*') || perms.includes('adventure.admin');
  const canManage = canAdmin || perms.includes('adventure.manage') || perms.includes('settings.manage');
  const canEdit = canManage || perms.includes('adventure.edit') || perms.includes('tutorials.manage');
  const canView = canEdit || perms.includes('adventure.view');
  return { actorName: row.name, canView, canEdit, canManage, canAdmin };
}

export function createAdventureOpsRouter(deps: AdventureOpsRouterDeps): express.Router {
  const router = express.Router();
  const { requireAuth } = deps;

  const requirePerm = (level: AdvPermLevel) => (req: AuthedRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      const info = checkAdvPerm(req.userId!);
      const ok =
        info &&
        ((level === 'view' && info.canView) ||
          (level === 'edit' && info.canEdit) ||
          (level === 'manage' && info.canManage) ||
          (level === 'admin' && info.canAdmin));
      if (!ok) {
        res.status(403).json({ error: `Permission required: adventure.${level}` });
        return;
      }
      req.actorName = info.actorName;
      next();
    });
  };

  // ── Command Center Unified Overview ─────────────────────────────────────────
  router.get('/api/admin/adventure-ops/command-center', requirePerm('view'), (_req, res) => {
    try {
      res.json(getCommandCenterOverview());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Adventure System Journey Simulator (Read-Only, Zero DB Mutation) ────────
  router.post('/api/admin/adventure-ops/simulator/journey', requirePerm('view'), (req, res) => {
    try {
      const schema = z.object({
        persona: z.enum(['beginner', 'intermediate', 'master', 'grandmaster']).default('beginner'),
        subscription: z.enum(['free', 'premium']).default('free'),
        startingXp: z.number().int().min(0).max(500000).default(0),
        startingPoints: z.number().int().min(0).max(500000).default(0),
        xpMultiplierOverride: z.number().min(0.5).max(5).optional(),
        pointsMultiplierOverride: z.number().min(0.5).max(5).optional(),
        aiDifficultyOverride: z.string().max(40).optional(),
        ignorePremiumLock: z.boolean().optional(),
        ignoreSequentialLock: z.boolean().optional(),
        simulatedAccuracy: z.number().min(0).max(100).optional(),
        simulatedHints: z.number().int().min(0).max(20).optional(),
        simulatedElapsedSec: z.number().int().min(5).max(7200).optional(),
        autoCompleteWorldIds: z.array(z.string()).optional(),
        levelOverrides: z
          .record(
            z.string(),
            z.object({
              xpReward: z.number().int().min(0).max(50000).optional(),
              pointsReward: z.number().int().min(0).max(50000).optional(),
              aiDifficulty: z.string().max(40).optional(),
            })
          )
          .optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulation parameters.' });
        return;
      }
      res.json(simulatePlayerJourney(parsed.data));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Health Monitor & Automated Level Testing ────────────────────────────────
  router.get('/api/admin/adventure-ops/health', requirePerm('view'), (_req, res) => {
    try {
      res.json(runFullHealthMonitor());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/tests/run', requirePerm('view'), (req: AuthedRequest, res) => {
    try {
      const result = runAutomatedLevelTests(req.actorName || 'Admin');
      writeAuditLog(
        req.userId!,
        req.actorName || 'Admin',
        'adventure.automated_tests_run',
        result.id,
        `${result.passedCount} pass, ${result.warningCount} warn, ${result.failedCount} fail`
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/tests/history', requirePerm('view'), (_req, res) => {
    try {
      res.json({ runs: listTestRuns() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Change History, Rollback & Draft Version Control ────────────────────────
  router.get('/api/admin/adventure-ops/history', requirePerm('view'), (req, res) => {
    try {
      const entityType = req.query.entityType ? String(req.query.entityType) : undefined;
      res.json({ history: listChangeHistory(80, entityType) });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/history/:id/rollback', requirePerm('admin'), (req: AuthedRequest, res) => {
    try {
      res.json(rollbackChangeHistoryEntry(req.params.id, req.userId!, req.actorName || 'Admin'));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/versions', requirePerm('view'), (_req, res) => {
    try {
      const rows = queryAll<Record<string, unknown>>('SELECT * FROM adventure_draft_versions ORDER BY created_at DESC LIMIT 40').map((r) => ({
        id: String(r.id),
        entityType: String(r.entity_type),
        entityId: String(r.entity_id),
        versionNumber: Number(r.version_number || 1),
        label: String(r.label),
        status: String(r.status),
        authorName: String(r.author_name),
        notes: String(r.notes || ''),
        scheduledPublishAt: r.scheduled_publish_at ? String(r.scheduled_publish_at) : null,
        publishedAt: r.published_at ? String(r.published_at) : null,
        createdAt: String(r.created_at),
      }));
      res.json({ versions: rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/versions', requirePerm('edit'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          entityType: z.enum(['world', 'level']),
          entityId: z.string().min(1),
          label: z.string().trim().min(2).max(120),
          notes: z.string().max(400).default(''),
          scheduledPublishAt: z.string().max(60).nullable().optional(),
        })
        .parse(req.body);
      const tbl = d.entityType === 'world' ? 'adventure_worlds' : 'adventure_levels';
      const snap = queryOne<Record<string, unknown>>(`SELECT * FROM ${tbl} WHERE id = ?`, [d.entityId]);
      if (!snap) {
        res.status(404).json({ error: `${d.entityType} not found` });
        return;
      }
      const nextNum =
        (queryOne<{ m: number }>('SELECT COALESCE(MAX(version_number), 0) as m FROM adventure_draft_versions WHERE entity_type = ? AND entity_id = ?', [
          d.entityType,
          d.entityId,
        ])?.m || 0) + 1;
      const id = makeId('aver');
      const now = new Date().toISOString();
      runSql(
        `INSERT INTO adventure_draft_versions (id, entity_type, entity_id, version_number, label, status, payload_json, author_name, notes, scheduled_publish_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
        [id, d.entityType, d.entityId, nextNum, d.label, JSON.stringify(snap), req.actorName || 'Admin', d.notes, d.scheduledPublishAt || null, now]
      );
      recordChangeHistory({
        entityType: d.entityType,
        entityId: d.entityId,
        entityTitle: String(snap.title || d.entityId),
        action: 'draft_created',
        actorId: req.userId!,
        actorName: req.actorName || 'Admin',
        note: `Draft v${nextNum}: ${d.label}`,
      });
      res.status(201).json({ id, versionNumber: nextNum });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/versions/:id/publish', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const v = queryOne<Record<string, unknown>>('SELECT * FROM adventure_draft_versions WHERE id = ?', [req.params.id]);
      if (!v) {
        res.status(404).json({ error: 'Version not found' });
        return;
      }
      const now = new Date().toISOString();
      runSql("UPDATE adventure_draft_versions SET status = 'archived' WHERE entity_type = ? AND entity_id = ? AND status = 'published'", [
        String(v.entity_type),
        String(v.entity_id),
      ]);
      runSql("UPDATE adventure_draft_versions SET status = 'published', published_at = ? WHERE id = ?", [now, req.params.id]);
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.version_published', String(v.entity_id), `Published ${v.label} (v${v.version_number})`);
      res.json({ ok: true, publishedAt: now });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Automated Verified Backups & Scoped Recovery ────────────────────────────
  router.get('/api/admin/adventure-ops/backups', requirePerm('view'), (_req, res) => {
    try {
      res.json({ backups: listVerifiedBackups() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/backups', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          label: z.string().trim().min(2).max(120),
          scope: z.enum(['full_config', 'worlds_only', 'levels_only']).default('full_config'),
        })
        .parse(req.body);
      res.status(201).json({ backup: createVerifiedBackup(d.label, d.scope, req.actorName || 'Admin', req.userId!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/backups/:id/verify', requirePerm('view'), (req, res) => {
    try {
      res.json(verifyBackupIntegrity(req.params.id));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/backups/:id/restore', requirePerm('admin'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          restoreTarget: z.enum(['config_only', 'single_world', 'single_level']),
          targetId: z.string().optional(),
        })
        .parse(req.body);
      res.json(
        restoreBackupSafely({
          backupId: req.params.id,
          restoreTarget: d.restoreTarget,
          targetId: d.targetId,
          actorId: req.userId!,
          actorName: req.actorName || 'Admin',
        })
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Visual Dependency Graph & Circular Check ────────────────────────────────
  router.get('/api/admin/adventure-ops/dependencies', requirePerm('view'), (_req, res) => {
    try {
      res.json(getDependencyGraph());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-ops/dependencies/world/:worldId', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const { prereqWorldId } = z.object({ prereqWorldId: z.string().nullable() }).parse(req.body);
      res.json(updateWorldDependency(req.params.worldId, prereqWorldId, req.userId!, req.actorName || 'Admin'));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Player Progression Inspector & Read-Only Impersonation Preview ──────────
  router.get('/api/admin/adventure-ops/inspector/:userId', requirePerm('view'), (req: AuthedRequest, res) => {
    try {
      const logPreview = req.query.impersonate === 'true';
      res.json(inspectPlayerJourney(req.params.userId, req.userId!, req.actorName || 'Admin', logPreview));
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  // ── AI Calibration, Stuck Detection, Live Activity & Journey Analytics ──────
  router.get('/api/admin/adventure-ops/calibration', requirePerm('view'), (_req, res) => {
    try {
      res.json(getAiCalibrationReport());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/stuck', requirePerm('view'), (_req, res) => {
    try {
      res.json(getStuckDetectionReport());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/adventure-ops/stuck/thresholds', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const parsed = z
        .object({
          minFailedAttempts: z.number().int().min(1).max(50).optional(),
          maxAvgDurationSec: z.number().int().min(30).max(7200).optional(),
          minHintsPerAttempt: z.number().min(0.5).max(20).optional(),
          maxAbandonmentRatePct: z.number().min(5).max(100).optional(),
        })
        .parse(req.body);
      res.json({ thresholds: saveStuckThresholds(parsed, req.actorName || 'Admin', req.userId!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/live', requirePerm('view'), (_req, res) => {
    try {
      res.json(getLiveActivitySnapshot());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/journey-analytics', requirePerm('view'), (_req, res) => {
    try {
      res.json(getJourneyAnalytics());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Reward Economy & Player Compensation ────────────────────────────────────
  router.get('/api/admin/adventure-ops/economy', requirePerm('view'), (_req, res) => {
    try {
      res.json(getRewardEconomyOverview());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/compensations', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          userId: z.string().min(1),
          xpDelta: z.number().int().min(-10000).max(25000).default(0),
          pointsDelta: z.number().int().min(-10000).max(25000).default(0),
          reason: z.string().trim().min(3).max(300),
          referenceIssue: z.string().max(120).optional(),
        })
        .parse(req.body);
      res.status(201).json(
        issuePlayerCompensation({ ...d, actorId: req.userId!, actorName: req.actorName || 'Admin' })
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── A/B Testing & Experiments ───────────────────────────────────────────────
  router.get('/api/admin/adventure-ops/experiments', requirePerm('view'), (_req, res) => {
    try {
      const rows = queryAll<Record<string, unknown>>('SELECT * FROM adventure_experiments ORDER BY updated_at DESC').map((r) => ({
        id: String(r.id),
        name: String(r.name),
        targetType: String(r.target_type),
        targetId: String(r.target_id),
        metric: String(r.metric),
        status: String(r.status),
        variantALabel: String(r.variant_a_label),
        variantAConfig: JSON.parse(String(r.variant_a_config_json || '{}')),
        variantBLabel: String(r.variant_b_label),
        variantBConfig: JSON.parse(String(r.variant_b_config_json || '{}')),
        winner: r.winner ? String(r.winner) : null,
        notes: String(r.notes || ''),
        createdBy: String(r.created_by),
        createdAt: String(r.created_at),
      }));
      res.json({ experiments: rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/experiments', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          name: z.string().trim().min(3).max(120),
          targetType: z.enum(['level', 'world', 'global']).default('level'),
          targetId: z.string().max(120).default(''),
          metric: z.enum(['completion_rate', 'avg_stars', 'retention', 'avg_duration']).default('completion_rate'),
          variantALabel: z.string().min(1).max(60).default('Control'),
          variantBLabel: z.string().min(1).max(60).default('Variant B'),
          variantAConfig: z.record(z.string(), z.unknown()).default({}),
          variantBConfig: z.record(z.string(), z.unknown()).default({}),
          notes: z.string().max(400).default(''),
        })
        .parse(req.body);
      const id = makeId('aexp');
      const now = new Date().toISOString();
      runSql(
        `INSERT INTO adventure_experiments (id, name, target_type, target_id, metric, status, variant_a_label, variant_a_config_json, variant_b_label, variant_b_config_json, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, d.name, d.targetType, d.targetId, d.metric, d.variantALabel, JSON.stringify(d.variantAConfig), d.variantBLabel, JSON.stringify(d.variantBConfig), d.notes, req.actorName || 'Admin', now, now]
      );
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.experiment_created', id, d.name);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.patch('/api/admin/adventure-ops/experiments/:id', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          status: z.enum(['draft', 'running', 'paused', 'completed', 'archived']).optional(),
          winner: z.enum(['A', 'B', 'tie']).nullable().optional(),
        })
        .parse(req.body);
      const now = new Date().toISOString();
      runSql('UPDATE adventure_experiments SET status = COALESCE(?, status), winner = COALESCE(?, winner), updated_at = ? WHERE id = ?', [
        d.status ?? null,
        d.winner ?? null,
        now,
        req.params.id,
      ]);
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.experiment_updated', req.params.id, JSON.stringify(d));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ── Feature Toggles, Lockdowns, Approvals, RBAC Permissions & Automations ───
  router.get('/api/admin/adventure-ops/toggles', requirePerm('view'), (_req, res) => {
    res.json({ toggles: getFeatureToggles() });
  });

  router.put('/api/admin/adventure-ops/toggles', requirePerm('admin'), (req: AuthedRequest, res) => {
    try {
      const parsed = z.record(z.string(), z.boolean()).parse(req.body || {});
      res.json({ toggles: saveFeatureToggles(parsed, req.userId!, req.actorName || 'Admin') });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/lockdowns', requirePerm('view'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM adventure_lockdowns ORDER BY active DESC, created_at DESC').map((l) => ({
      id: String(l.id),
      scope: String(l.scope),
      targetId: String(l.target_id),
      targetTitle: String(l.target_title),
      reason: String(l.reason || ''),
      active: Boolean(l.active),
      lockedBy: String(l.locked_by),
      createdAt: String(l.created_at),
    }));
    res.json({ lockdowns: rows });
  });

  router.post('/api/admin/adventure-ops/lockdowns', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          scope: z.enum(['all', 'world', 'level', 'events']),
          targetId: z.string().min(1),
          targetTitle: z.string().min(1).max(120),
          reason: z.string().max(300).default('Emergency maintenance hold'),
        })
        .parse(req.body);
      const id = makeId('alock');
      const now = new Date().toISOString();
      runSql(
        `INSERT INTO adventure_lockdowns (id, scope, target_id, target_title, reason, active, locked_by, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [id, d.scope, d.targetId, d.targetTitle, d.reason, req.actorName || 'Admin', now]
      );
      if (d.scope === 'all') {
        saveFeatureToggles({ emergencyLockdownAll: true }, req.userId!, req.actorName || 'Admin');
      }
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.lockdown_enabled', d.targetId, `${d.scope}: ${d.reason}`);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/lockdowns/:id/lift', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const row = queryOne<{ scope: string; target_id: string }>('SELECT scope, target_id FROM adventure_lockdowns WHERE id = ?', [req.params.id]);
      if (!row) {
        res.status(404).json({ error: 'Lockdown not found' });
        return;
      }
      runSql('UPDATE adventure_lockdowns SET active = 0 WHERE id = ?', [req.params.id]);
      if (row.scope === 'all') {
        saveFeatureToggles({ emergencyLockdownAll: false }, req.userId!, req.actorName || 'Admin');
      }
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.lockdown_lifted', row.target_id, `Lifted ${req.params.id}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/approvals', requirePerm('view'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM adventure_approvals ORDER BY created_at DESC LIMIT 40').map((a) => ({
      id: String(a.id),
      actionType: String(a.action_type),
      targetLabel: String(a.target_label),
      summary: String(a.summary),
      status: String(a.status),
      requestedBy: String(a.requested_by),
      reviewedBy: a.reviewed_by ? String(a.reviewed_by) : null,
      reviewNote: String(a.review_note || ''),
      createdAt: String(a.created_at),
      reviewedAt: a.reviewed_at ? String(a.reviewed_at) : null,
    }));
    res.json({ approvals: rows });
  });

  router.post('/api/admin/adventure-ops/approvals', requirePerm('edit'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          actionType: z.string().min(2).max(60),
          targetLabel: z.string().min(2).max(120),
          summary: z.string().min(3).max(400),
          payload: z.record(z.string(), z.unknown()).default({}),
        })
        .parse(req.body);
      const id = makeId('aapr');
      runSql(
        `INSERT INTO adventure_approvals (id, action_type, target_label, summary, payload_json, status, requested_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [id, d.actionType, d.targetLabel, d.summary, JSON.stringify(d.payload), req.actorName || 'Admin', new Date().toISOString()]
      );
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.approval_requested', id, `${d.actionType}: ${d.targetLabel}`);
      res.status(201).json({ id });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/api/admin/adventure-ops/approvals/:id/decide', requirePerm('admin'), (req: AuthedRequest, res) => {
    try {
      const d = z
        .object({
          decision: z.enum(['approved', 'rejected']),
          reviewNote: z.string().max(300).default(''),
        })
        .parse(req.body);
      runSql(
        'UPDATE adventure_approvals SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = ? WHERE id = ?',
        [d.decision, req.actorName || 'Admin', d.reviewNote, new Date().toISOString(), req.params.id]
      );
      writeAuditLog(req.userId!, req.actorName || 'Admin', `adventure.approval_${d.decision}`, req.params.id, d.reviewNote || d.decision);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/permissions', requirePerm('admin'), (_req, res) => {
    const roles = queryAll<{ id: string; name: string; description: string; permissions_json: string; is_system: number }>(
      'SELECT * FROM rbac_roles ORDER BY is_system DESC, name ASC'
    ).map((r) => {
      let perms: string[] = [];
      try {
        perms = JSON.parse(r.permissions_json || '[]') as string[];
      } catch {
        perms = [];
      }
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        isSystem: Boolean(r.is_system),
        adventurePermissions: {
          view: perms.includes('*') || perms.includes('adventure.view'),
          edit: perms.includes('*') || perms.includes('adventure.edit'),
          manage: perms.includes('*') || perms.includes('adventure.manage'),
          admin: perms.includes('*') || perms.includes('adventure.admin'),
        },
        wildcard: perms.includes('*'),
      };
    });
    res.json({ roles });
  });

  router.put('/api/admin/adventure-ops/permissions/:roleId', requirePerm('admin'), (req: AuthedRequest, res) => {
    try {
      const role = queryOne<{ id: string; name: string; permissions_json: string }>('SELECT * FROM rbac_roles WHERE id = ?', [
        req.params.roleId,
      ]);
      if (!role) {
        res.status(404).json({ error: 'Role not found' });
        return;
      }
      const d = z
        .object({
          view: z.boolean(),
          edit: z.boolean(),
          manage: z.boolean(),
          admin: z.boolean(),
        })
        .parse(req.body);
      let cur: string[] = [];
      try {
        cur = JSON.parse(role.permissions_json || '[]') as string[];
      } catch {
        cur = [];
      }
      const nonAdv = cur.filter((p) => !p.startsWith('adventure.'));
      const nextAdv: string[] = [];
      if (d.view || d.edit || d.manage || d.admin) nextAdv.push('adventure.view');
      if (d.edit || d.manage || d.admin) nextAdv.push('adventure.edit');
      if (d.manage || d.admin) nextAdv.push('adventure.manage');
      if (d.admin) nextAdv.push('adventure.admin');
      const merged = Array.from(new Set([...nonAdv, ...nextAdv]));
      runSql('UPDATE rbac_roles SET permissions_json = ? WHERE id = ?', [JSON.stringify(merged), role.id]);
      writeAuditLog(req.userId!, req.actorName || 'Admin', 'adventure.permissions_updated', role.id, `${role.name}: ${nextAdv.join(', ') || 'none'}`);
      res.json({ ok: true, adventurePermissions: d });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/api/admin/adventure-ops/automations', requirePerm('view'), (_req, res) => {
    const tasks = queryAll<Record<string, unknown>>('SELECT * FROM adventure_automations ORDER BY name ASC').map((a) => ({
      id: String(a.id),
      name: String(a.name),
      taskType: String(a.task_type),
      scheduleCron: String(a.schedule_cron),
      enabled: Boolean(a.enabled),
      lastRunAt: a.last_run_at ? String(a.last_run_at) : null,
      lastStatus: a.last_status ? String(a.last_status) : null,
    }));
    const logs = queryAll<Record<string, unknown>>('SELECT * FROM adventure_automation_logs ORDER BY created_at DESC LIMIT 25').map((l) => ({
      id: String(l.id),
      automationId: String(l.automation_id),
      taskName: String(l.task_name),
      status: String(l.status),
      summary: String(l.summary),
      durationMs: Number(l.duration_ms || 0),
      triggeredBy: String(l.triggered_by),
      createdAt: String(l.created_at),
    }));
    res.json({ tasks, logs });
  });

  router.post('/api/admin/adventure-ops/automations/:id/run', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      res.json(runAutomationTask(req.params.id, req.actorName || 'Admin'));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.patch('/api/admin/adventure-ops/automations/:id', requirePerm('manage'), (req: AuthedRequest, res) => {
    try {
      const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
      runSql('UPDATE adventure_automations SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, req.params.id]);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  return router;
}
