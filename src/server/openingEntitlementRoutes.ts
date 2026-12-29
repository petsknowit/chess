import express, { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { getAllOpenings, getSetting, queryAll, queryOne, runSql, runTransaction, setSetting, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import type {
  AcademyUser,
  FreeAllowanceConfig,
  Opening,
  OpeningAllowanceSummary,
  OpeningDifficulty,
  OpeningEntitlementStatus,
  UserOpeningEntitlement,
} from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface RouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
}

export const DEFAULT_FREE_ALLOWANCE_CONFIG: FreeAllowanceConfig = {
  Beginner: 6,
  Intermediate: 2,
  Advanced: 2,
};


export function normalizeDifficulty(val: unknown): OpeningDifficulty {
  if (val === 'Intermediate') return 'Intermediate';
  if (val === 'Advanced') return 'Advanced';
  return 'Beginner';
}

export function getFreeAllowanceConfig(): FreeAllowanceConfig {
  const saved = getSetting<Partial<FreeAllowanceConfig>>('free_opening_allowance', DEFAULT_FREE_ALLOWANCE_CONFIG);
  return {
    Beginner: Math.max(0, Math.min(100, Math.round(Number(saved?.Beginner ?? DEFAULT_FREE_ALLOWANCE_CONFIG.Beginner)))),
    Intermediate: Math.max(0, Math.min(100, Math.round(Number(saved?.Intermediate ?? DEFAULT_FREE_ALLOWANCE_CONFIG.Intermediate)))),
    Advanced: Math.max(0, Math.min(100, Math.round(Number(saved?.Advanced ?? DEFAULT_FREE_ALLOWANCE_CONFIG.Advanced)))),
  };
}

export function isSubscriptionActiveFromState(stateJson: string | null | undefined): boolean {
  try {
    const parsed = JSON.parse(stateJson || '{}') as Partial<AcademyUser>;
    if (parsed.subscription !== 'premium') return false;
    if (parsed.subscriptionEndsAt) {
      const endMs = new Date(parsed.subscriptionEndsAt).getTime();
      if (Number.isFinite(endMs) && endMs <= Date.now()) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function getExhaustedMessage(difficulty: OpeningDifficulty, limit: number): string {
  if (difficulty === 'Beginner') {
    return `You've explored all ${limit} of your free beginner openings! You can continue practicing those openings as often as you like. Upgrade to Premium to discover more beginner openings and additional learning material.`;
  }
  if (difficulty === 'Intermediate') {
    return `You've used your ${limit} free intermediate opening selections. Your existing intermediate openings are still available for unlimited practice. Upgrade to explore more intermediate openings.`;
  }
  return `You've explored your ${limit} free advanced openings! Keep practicing the ones you've selected or upgrade to access the full advanced opening library.`;
}

interface EntitlementRow {
  id: string;
  user_id: string;
  opening_id: string;
  difficulty: string;
  access_source: string;
  first_accessed_at: string;
  last_practiced_at: string;
  practice_sessions: number;
  replay_count: number;
  completed: number;
  classified_uncertain: number;
}

function mapEntitlementRow(row: EntitlementRow): UserOpeningEntitlement {
  const src =
    row.access_source === 'points' || row.access_source === 'admin' || row.access_source === 'subscription'
      ? row.access_source
      : 'free_allowance';
  return {
    openingId: row.opening_id,
    difficulty: normalizeDifficulty(row.difficulty),
    accessSource: src,
    firstAccessedAt: row.first_accessed_at,
    lastPracticedAt: row.last_practiced_at,
    practiceSessions: Number(row.practice_sessions || 0),
    replayCount: Number(row.replay_count || 0),
    completed: Boolean(row.completed),
    classifiedUncertain: Boolean(row.classified_uncertain),
  };
}

export function buildOpeningAllowanceSummary(userId: string): OpeningAllowanceSummary {
  const config = getFreeAllowanceConfig();
  const userRow = queryOne<{ role: string; state_json: string }>(
    'SELECT role, state_json FROM academy_users WHERE id = ?',
    [userId]
  );
  const isAdmin = userRow?.role === 'admin';
  const isPremium = isAdmin || isSubscriptionActiveFromState(userRow?.state_json);

  const openings = getAllOpenings(false);
  const rows = queryAll<EntitlementRow>(
    'SELECT * FROM user_opening_entitlements WHERE user_id = ?',
    [userId]
  );
  const unlockRows = queryAll<{ opening_id: string; unlock_source: string; expires_at: string | null }>(
    'SELECT opening_id, unlock_source, expires_at FROM user_opening_unlocks WHERE user_id = ?',
    [userId]
  );
  const nowMs = Date.now();
  const permanentUnlockIds = new Set(
    unlockRows
      .filter((u) => !u.expires_at || new Date(u.expires_at).getTime() > nowMs)
      .filter((u) => u.unlock_source === 'points' || u.unlock_source === 'admin_grant' || u.unlock_source === 'promo')
      .map((u) => u.opening_id)
  );

  const entitlements: Record<string, UserOpeningEntitlement> = {};
  const byDifficulty: OpeningAllowanceSummary['byDifficulty'] = {
    Beginner: { difficulty: 'Beginner', limit: config.Beginner, used: 0, remaining: config.Beginner, selectedOpeningIds: [] },
    Intermediate: { difficulty: 'Intermediate', limit: config.Intermediate, used: 0, remaining: config.Intermediate, selectedOpeningIds: [] },
    Advanced: { difficulty: 'Advanced', limit: config.Advanced, used: 0, remaining: config.Advanced, selectedOpeningIds: [] },
  };

  let totalPracticeSessions = 0;
  let totalReplays = 0;

  for (const row of rows) {
    const ent = mapEntitlementRow(row);
    // Subscription-only entitlements do not count as permanent free slots after expiration
    if (ent.accessSource === 'subscription' && !isPremium) {
      continue;
    }
    entitlements[ent.openingId] = ent;
    totalPracticeSessions += ent.practiceSessions;
    totalReplays += ent.replayCount;
    if (ent.accessSource === 'free_allowance') {
      byDifficulty[ent.difficulty].selectedOpeningIds.push(ent.openingId);
    }
  }

  for (const diff of ['Beginner', 'Intermediate', 'Advanced'] as const) {
    const b = byDifficulty[diff];
    b.used = b.selectedOpeningIds.length;
    b.remaining = Math.max(0, b.limit - b.used);
  }

  const statuses: Record<string, OpeningEntitlementStatus> = {};
  for (const op of openings) {
    const ent = entitlements[op.id];
    if (permanentUnlockIds.has(op.id) || ent?.accessSource === 'points' || ent?.accessSource === 'admin') {
      statuses[op.id] = 'permanently_unlocked';
    } else if (ent?.accessSource === 'free_allowance') {
      statuses[op.id] = 'already_selected';
    } else if (isAdmin || isPremium) {
      statuses[op.id] = ent ? 'already_selected' : 'available_free';
    } else if (byDifficulty[op.difficulty].remaining > 0) {
      statuses[op.id] = 'available_free';
    } else {
      statuses[op.id] = op.premium ? 'premium_only' : 'locked';
    }
  }

  return {
    config,
    byDifficulty,
    totalUniqueAccessed: Object.keys(entitlements).length,
    totalPracticeSessions,
    totalReplays,
    isPremium,
    isAdmin,
    entitlements,
    statuses,
  };
}

export function createOpeningEntitlementRouter(deps: RouterDeps) {
  const router = express.Router();
  const { requireAuth, requireAdmin } = deps;

  // Authenticated user's opening entitlements & difficulty allowances
  router.get('/api/openings/entitlements', requireAuth, (req: AuthedRequest, res) => {
    res.json({ summary: buildOpeningAllowanceSummary(req.userId!) });
  });

  // Select or replay an opening safely (atomic transaction, UNIQUE(user_id, opening_id))
  router.post('/api/openings/:id/select', requireAuth, (req: AuthedRequest, res) => {
    const openingId = String(req.params.id);
    const isReplay = Boolean(req.body?.isReplay);
    const opRow = queryOne<{ id: string; difficulty: string; published: number; payload_json: string }>(
      'SELECT id, difficulty, published, payload_json FROM openings WHERE id = ?',
      [openingId]
    );
    if (!opRow || !opRow.published) {
      res.status(404).json({ error: 'Opening not found.' });
      return;
    }
    const opening = JSON.parse(opRow.payload_json) as Opening;
    const difficulty = normalizeDifficulty(opRow.difficulty || opening.difficulty);

    const userRow = queryOne<{ role: string; state_json: string }>(
      'SELECT role, state_json FROM academy_users WHERE id = ?',
      [req.userId!]
    );
    const isAdmin = userRow?.role === 'admin';
    const isPremium = isAdmin || isSubscriptionActiveFromState(userRow?.state_json);
    const config = getFreeAllowanceConfig();
    const now = new Date().toISOString();

    try {
      const outcome = runTransaction(() => {
        const existing = queryOne<EntitlementRow>(
          'SELECT * FROM user_opening_entitlements WHERE user_id = ? AND opening_id = ?',
          [req.userId!, openingId]
        );

        // Existing permanent or free allowance entitlement -> ALWAYS allow unlimited replays
        if (existing && (existing.access_source !== 'subscription' || isPremium)) {
          runSql(
            `UPDATE user_opening_entitlements
             SET last_practiced_at = ?,
                 practice_sessions = practice_sessions + ?,
                 replay_count = replay_count + ?
             WHERE user_id = ? AND opening_id = ?`,
            [now, isReplay ? 0 : 1, 1, req.userId!, openingId]
          );
          return { ok: true as const, alreadySelected: true, newlySelected: false };
        }

        // Active point/admin unlock record without entitlement row yet -> promote cleanly
        const unlockRow = queryOne<{ unlock_source: string; expires_at: string | null }>(
          'SELECT unlock_source, expires_at FROM user_opening_unlocks WHERE user_id = ? AND opening_id = ?',
          [req.userId!, openingId]
        );
        if (unlockRow && (!unlockRow.expires_at || new Date(unlockRow.expires_at).getTime() > Date.now())) {
          const src = unlockRow.unlock_source === 'admin_grant' ? 'admin' : 'points';
          runSql(
            `INSERT INTO user_opening_entitlements
             (id, user_id, opening_id, difficulty, access_source, first_accessed_at, last_practiced_at, practice_sessions, replay_count, completed, classified_uncertain)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0)
             ON CONFLICT(user_id, opening_id) DO UPDATE SET access_source = excluded.access_source, last_practiced_at = excluded.last_practiced_at, replay_count = replay_count + 1`,
            [makeId('ent'), req.userId!, openingId, difficulty, src, now, now]
          );
          return { ok: true as const, alreadySelected: true, newlySelected: false };
        }

        // Admin or active Premium subscriber -> never consumes free allowance slots
        if (isAdmin || isPremium) {
          runSql(
            `INSERT INTO user_opening_entitlements
             (id, user_id, opening_id, difficulty, access_source, first_accessed_at, last_practiced_at, practice_sessions, replay_count, completed, classified_uncertain)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0)
             ON CONFLICT(user_id, opening_id) DO UPDATE SET last_practiced_at = excluded.last_practiced_at, practice_sessions = practice_sessions + 1, replay_count = replay_count + 1`,
            [makeId('ent'), req.userId!, openingId, difficulty, isAdmin ? 'admin' : 'subscription', now, now]
          );
          return { ok: true as const, alreadySelected: Boolean(existing), newlySelected: !existing };
        }

        // Free user -> check independent difficulty allowance ONLY
        const usedRow = queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM user_opening_entitlements
           WHERE user_id = ? AND difficulty = ? AND access_source = 'free_allowance'`,
          [req.userId!, difficulty]
        );
        const used = Number(usedRow?.c || 0);
        const limit = config[difficulty];
        if (used >= limit) {
          return {
            ok: false as const,
            difficulty,
            limit,
            used,
            message: getExhaustedMessage(difficulty, limit),
          };
        }

        // Insert uniquely (if race condition occurred, INSERT OR IGNORE keeps it safe)
        runSql(
          `INSERT OR IGNORE INTO user_opening_entitlements
           (id, user_id, opening_id, difficulty, access_source, first_accessed_at, last_practiced_at, practice_sessions, replay_count, completed, classified_uncertain)
           VALUES (?, ?, ?, ?, 'free_allowance', ?, ?, 1, 0, 0, 0)`,
          [makeId('ent'), req.userId!, openingId, difficulty, now, now]
        );
        return { ok: true as const, alreadySelected: false, newlySelected: true };
      });

      const summary = buildOpeningAllowanceSummary(req.userId!);
      if (!outcome.ok) {
        res.status(403).json({
          error: outcome.message,
          code: 'ALLOWANCE_EXHAUSTED',
          difficulty: outcome.difficulty,
          limit: outcome.limit,
          used: outcome.used,
          summary,
        });
        return;
      }

      res.json({
        ok: true,
        alreadySelected: outcome.alreadySelected,
        newlySelected: outcome.newlySelected,
        entitlement: summary.entitlements[openingId] || null,
        summary,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to select opening.' });
    }
  });

  // Record replay / completion — NEVER consumes an opening slot
  router.post('/api/openings/:id/record-replay', requireAuth, (req: AuthedRequest, res) => {
    const openingId = String(req.params.id);
    const completed = Boolean(req.body?.completed);
    const now = new Date().toISOString();
    const existing = queryOne<EntitlementRow>(
      'SELECT * FROM user_opening_entitlements WHERE user_id = ? AND opening_id = ?',
      [req.userId!, openingId]
    );
    if (existing) {
      runSql(
        `UPDATE user_opening_entitlements
         SET last_practiced_at = ?,
             replay_count = replay_count + 1,
             completed = CASE WHEN ? = 1 THEN 1 ELSE completed END
         WHERE user_id = ? AND opening_id = ?`,
        [now, completed ? 1 : 0, req.userId!, openingId]
      );
    }
    res.json({ ok: true, summary: buildOpeningAllowanceSummary(req.userId!) });
  });

  // --- ADMIN: Free Allowance Configuration & Safe Migration Corrections ---

  router.get('/api/admin/opening-allowance/config', requireAdmin, (_req, res) => {
    res.json({ config: getFreeAllowanceConfig() });
  });

  const configSchema = z.object({
    Beginner: z.number().int().min(0).max(50),
    Intermediate: z.number().int().min(0).max(50),
    Advanced: z.number().int().min(0).max(50),
  });

  router.patch('/api/admin/opening-allowance/config', requireAdmin, (req: AuthedRequest, res) => {
    const parsed = configSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid integer limits (0–50) for Beginner, Intermediate, and Advanced.' });
      return;
    }
    setSetting('free_opening_allowance', parsed.data);
    writeAuditLog(
      req.userId || 'admin',
      'Admin',
      'opening_allowance.config_updated',
      'free_opening_allowance',
      JSON.stringify(parsed.data)
    );
    res.json({ ok: true, config: getFreeAllowanceConfig() });
  });

  router.get('/api/admin/opening-allowance/overview', requireAdmin, (_req, res) => {
    const totals = queryOne<{ total_rows: number; total_sessions: number; total_replays: number; uncertain_count: number }>(
      `SELECT COUNT(*) as total_rows,
              COALESCE(SUM(practice_sessions), 0) as total_sessions,
              COALESCE(SUM(replay_count), 0) as total_replays,
              COALESCE(SUM(CASE WHEN classified_uncertain = 1 THEN 1 ELSE 0 END), 0) as uncertain_count
       FROM user_opening_entitlements`
    );
    const byDifficultyRows = queryAll<{ difficulty: string; c: number }>(
      `SELECT difficulty, COUNT(*) as c FROM user_opening_entitlements GROUP BY difficulty`
    );
    const uncertainRows = queryAll<{
      id: string;
      user_id: string;
      opening_id: string;
      difficulty: string;
      access_source: string;
      first_accessed_at: string;
    }>(
      'SELECT id, user_id, opening_id, difficulty, access_source, first_accessed_at FROM user_opening_entitlements WHERE classified_uncertain = 1 LIMIT 50'
    );
    const userRows = queryAll<{ id: string; name: string; email: string; role: string }>(
      'SELECT id, name, email, role FROM academy_users ORDER BY name ASC LIMIT 100'
    );
    const users = userRows.map((u) => {
      const s = buildOpeningAllowanceSummary(u.id);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        isPremium: s.isPremium,
        beginnerUsed: s.byDifficulty.Beginner.used,
        intermediateUsed: s.byDifficulty.Intermediate.used,
        advancedUsed: s.byDifficulty.Advanced.used,
        totalUnique: s.totalUniqueAccessed,
        totalReplays: s.totalReplays,
      };
    });

    res.json({
      config: getFreeAllowanceConfig(),
      totals: {
        totalEntitlements: Number(totals?.total_rows || 0),
        totalSessions: Number(totals?.total_sessions || 0),
        totalReplays: Number(totals?.total_replays || 0),
        uncertainCount: Number(totals?.uncertain_count || 0),
      },
      byDifficulty: byDifficultyRows,
      uncertainRows,
      users,
    });
  });

  router.get('/api/admin/opening-allowance/user/:userId', requireAdmin, (req, res) => {
    const userId = String(req.params.userId);
    res.json({ summary: buildOpeningAllowanceSummary(userId) });
  });

  const correctSchema = z.object({
    openingId: z.string().min(1).max(120),
    action: z.enum(['upsert', 'remove']),
    difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).optional(),
    accessSource: z.enum(['free_allowance', 'points', 'admin', 'subscription']).optional(),
  });

  router.post('/api/admin/opening-allowance/user/:userId/correct', requireAdmin, (req: AuthedRequest, res) => {
    const userId = String(req.params.userId);
    const parsed = correctSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid correction payload.' });
      return;
    }
    const { openingId, action, difficulty, accessSource } = parsed.data;
    const now = new Date().toISOString();

    if (action === 'remove') {
      runSql('DELETE FROM user_opening_entitlements WHERE user_id = ? AND opening_id = ?', [userId, openingId]);
    } else {
      const opRow = queryOne<{ difficulty: string }>('SELECT difficulty FROM openings WHERE id = ?', [openingId]);
      const diff = normalizeDifficulty(difficulty || opRow?.difficulty || 'Beginner');
      const src = accessSource || 'admin';
      runSql(
        `INSERT INTO user_opening_entitlements
         (id, user_id, opening_id, difficulty, access_source, first_accessed_at, last_practiced_at, practice_sessions, replay_count, completed, classified_uncertain)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0)
         ON CONFLICT(user_id, opening_id) DO UPDATE SET
           difficulty = excluded.difficulty,
           access_source = excluded.access_source,
           classified_uncertain = 0,
           last_practiced_at = excluded.last_practiced_at`,
        [makeId('ent'), userId, openingId, diff, src, now, now]
      );
    }

    writeAuditLog(
      req.userId || 'admin',
      'Admin',
      'opening_allowance.corrected',
      `${userId}:${openingId}`,
      JSON.stringify(parsed.data)
    );
    res.json({ ok: true, summary: buildOpeningAllowanceSummary(userId) });
  });

  router.post('/api/admin/opening-allowance/reclassify-opening', requireAdmin, (req: AuthedRequest, res) => {
    const schema = z.object({
      openingId: z.string().min(1).max(120),
      difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
      syncExistingEntitlements: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reclassification payload.' });
      return;
    }
    const { openingId, difficulty, syncExistingEntitlements } = parsed.data;
    const row = queryOne<{ payload_json: string }>('SELECT payload_json FROM openings WHERE id = ?', [openingId]);
    if (!row) {
      res.status(404).json({ error: 'Opening not found.' });
      return;
    }
    const op = JSON.parse(row.payload_json) as Opening;
    op.difficulty = difficulty;
    const now = new Date().toISOString();
    runSql('UPDATE openings SET difficulty = ?, payload_json = ?, updated_at = ? WHERE id = ?', [
      difficulty,
      JSON.stringify(op),
      now,
      openingId,
    ]);
    if (syncExistingEntitlements !== false) {
      runSql(
        'UPDATE user_opening_entitlements SET difficulty = ?, classified_uncertain = 0 WHERE opening_id = ?',
        [difficulty, openingId]
      );
    }
    writeAuditLog(
      req.userId || 'admin',
      'Admin',
      'opening_allowance.reclassified_opening',
      openingId,
      difficulty
    );
    res.json({ ok: true, opening: op });
  });

  return router;
}
