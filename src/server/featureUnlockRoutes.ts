import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { persistDb, queryAll, queryOne, runSql, runTransaction, writeAuditLog } from './chessDb.ts';
import { isUserProActive, makeId } from './auth.ts';
import type { AcademyUser } from '../chess/types.ts';

interface GateAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface FeatureUnlockRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  getBearerToken: (req: Request) => string | null;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, user: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
}

const STREAK_FREEZE_COST_PTS = 120;

const updateGateSchema = z.object({
  locked: z.boolean().optional(),
  requiredPoints: z.number().int().min(0).max(50000).optional(),
  premiumIncluded: z.boolean().optional(),
  label: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(240).optional(),
});

const bulkGateSchema = z.object({
  action: z.enum(['lock_all', 'unlock_all', 'premium_on', 'premium_off', 'reset_defaults']),
});

const grantSchema = z.object({
  email: z.string().trim().email().max(160),
  action: z.enum(['grant', 'revoke']).default('grant'),
});

function getActor(userId: string): { roleId: string; permissions: string[]; name: string } | null {
  const row = queryOne<{ role: string; rbac_role: string; name: string }>(
    'SELECT role, rbac_role, name FROM academy_users WHERE id = ?',
    [userId]
  );
  if (!row) return null;
  const effectiveRoleId = row.role === 'admin' ? 'super_admin' : row.rbac_role || 'learner';
  const roleRow = queryOne<{ permissions_json: string }>(
    'SELECT permissions_json FROM rbac_roles WHERE id = ?',
    [effectiveRoleId]
  );
  let permissions: string[] = [];
  if (roleRow) {
    try {
      permissions = JSON.parse(roleRow.permissions_json) as string[];
    } catch {
      permissions = [];
    }
  } else if (row.role === 'admin') {
    permissions = ['*'];
  }
  return { roleId: effectiveRoleId, permissions, name: row.name };
}

function mapGateRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    label: String(r.label),
    description: String(r.description || ''),
    category: String(r.category || 'training'),
    locked: Boolean(r.locked),
    requiredPoints: Number(r.required_points ?? 250),
    premiumIncluded: Boolean(r.premium_included),
    updatedAt: String(r.updated_at || ''),
  };
}

export function createFeatureUnlockRouter(deps: FeatureUnlockRouterDeps): Router {
  const router = Router();
  const { requireAuth, getBearerToken, loadUserState, saveUserStateToDb } = deps;

  const requirePerm = (perm: string) => [
    requireAuth,
    (req: GateAuthedRequest, res: Response, next: NextFunction) => {
      if (!req.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const actor = getActor(req.userId);
      if (!actor || (!actor.permissions.includes('*') && !actor.permissions.includes(perm))) {
        res.status(403).json({ error: `Missing permission: ${perm}` });
        return;
      }
      next();
    },
  ];

  // Public + optional-auth catalog returning all gates & caller's effective unlocked IDs
  router.get('/api/features/catalog', (req, res) => {
    const gates = queryAll<Record<string, unknown>>(
      'SELECT * FROM feature_gates ORDER BY category ASC, id ASC'
    ).map(mapGateRow);

    let userId: string | null = null;
    const token = getBearerToken(req);
    if (token) {
      const s = queryOne<{ user_id: string; expires_at: string }>(
        'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
        [token]
      );
      if (s && new Date(s.expires_at).getTime() > Date.now()) {
        userId = s.user_id;
      }
    }

    let pointsBalance = 0;
    let isPremium = false;
    let isAdmin = false;
    const ownedSet = new Set<string>();

    if (userId) {
      const u = queryOne<{ role: string; points_balance: number; state_json: string }>(
        'SELECT role, points_balance, state_json FROM academy_users WHERE id = ?',
        [userId]
      );
      if (u) {
        pointsBalance = Number(u.points_balance || 0);
        isAdmin = u.role === 'admin';
        try {
          const parsed = JSON.parse(u.state_json || '{}') as Partial<AcademyUser>;
          isPremium = isUserProActive(parsed, u.role);
        } catch {
          isPremium = false;
        }
      }
      const unlocks = queryAll<{ feature_id: string }>(
        'SELECT feature_id FROM user_feature_unlocks WHERE user_id = ?',
        [userId]
      );
      for (const ul of unlocks) ownedSet.add(ul.feature_id);
    }

    const unlockedIds: string[] = [];
    for (const g of gates) {
      if (
        !g.locked ||
        isAdmin ||
        ownedSet.has(g.id) ||
        (g.premiumIncluded && isPremium)
      ) {
        unlockedIds.push(g.id);
      }
    }

    res.json({
      gates,
      unlockedIds,
      ownedIds: Array.from(ownedSet),
      pointsBalance,
      streakFreezeCost: STREAK_FREEZE_COST_PTS,
      isAdmin,
    });
  });

  // Unlock a specific feature atomically with points
  router.post('/api/features/:id/unlock', requireAuth, (req: GateAuthedRequest, res) => {
    const featureId = String(req.params.id);
    const gateRow = queryOne<Record<string, unknown>>(
      'SELECT * FROM feature_gates WHERE id = ?',
      [featureId]
    );
    if (!gateRow) {
      res.status(404).json({ error: 'Feature not found.' });
      return;
    }
    const gate = mapGateRow(gateRow);
    if (!gate.locked || req.userRole === 'admin') {
      res.json({ ok: true, alreadyUnlocked: true });
      return;
    }

    const userId = req.userId!;
    const result = runTransaction(() => {
      const existing = queryOne<{ id: string }>(
        'SELECT id FROM user_feature_unlocks WHERE user_id = ? AND feature_id = ?',
        [userId, featureId]
      );
      if (existing) {
        return { ok: true as const, status: 200, alreadyUnlocked: true, pointsBalance: 0 };
      }
      const u = queryOne<{ points_balance: number; points_spent: number }>(
        'SELECT points_balance, points_spent FROM academy_users WHERE id = ?',
        [userId]
      );
      if (!u) {
        return { ok: false as const, status: 404, error: 'Account not found.' };
      }
      const bal = Number(u.points_balance || 0);
      const cost = gate.requiredPoints;
      if (bal < cost) {
        return {
          ok: false as const,
          status: 400,
          error: `Need ${cost} pts to unlock ${gate.label} (${cost - bal} more pts needed).`,
        };
      }
      const nextBal = bal - cost;
      const nextSpent = Number(u.points_spent || 0) + cost;
      const now = new Date().toISOString();

      runSql(
        'UPDATE academy_users SET points_balance = ?, points_spent = ?, updated_at = ? WHERE id = ?',
        [nextBal, nextSpent, now, userId]
      );
      runSql(
        `INSERT INTO user_feature_unlocks (id, user_id, feature_id, unlock_source, points_spent, unlocked_at)
         VALUES (?, ?, ?, 'points', ?, ?)`,
        [makeId('ful'), userId, featureId, cost, now]
      );
      runSql(
        `INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, 'spend', ?, ?)`,
        [makeId('ptx'), userId, `feat_${featureId}_${Date.now()}`, -cost, nextBal, `Unlocked ${gate.label}`, now]
      );
      return { ok: true as const, status: 200, alreadyUnlocked: false, pointsBalance: nextBal };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    // If unlocking streak_freezes for the first time, grant 1 starter freeze!
    if (featureId === 'streak_freezes' && !result.alreadyUnlocked) {
      const state = loadUserState(userId);
      const roleRow = queryOne<{ role: 'learner' | 'admin' }>('SELECT role FROM academy_users WHERE id = ?', [userId]);
      if (state && roleRow && !(state.streakFreezes && state.streakFreezes > 0)) {
        state.streakFreezes = 1;
        saveUserStateToDb(userId, state, roleRow.role);
      }
    }

    persistDb();
    res.json({ ok: true, featureId, pointsBalance: result.pointsBalance });
  });

  // Buy an extra Streak Freeze with points
  router.post('/api/features/streak-freeze/buy', requireAuth, (req: GateAuthedRequest, res) => {
    const userId = req.userId!;
    const result = runTransaction(() => {
      const u = queryOne<{ points_balance: number; points_spent: number; role: 'learner' | 'admin' }>(
        'SELECT points_balance, points_spent, role FROM academy_users WHERE id = ?',
        [userId]
      );
      if (!u) return { ok: false as const, status: 404, error: 'Account not found.' };
      const bal = Number(u.points_balance || 0);
      if (bal < STREAK_FREEZE_COST_PTS) {
        return { ok: false as const, status: 400, error: `Need ${STREAK_FREEZE_COST_PTS} pts to buy a Streak Freeze.` };
      }
      const nextBal = bal - STREAK_FREEZE_COST_PTS;
      const now = new Date().toISOString();
      runSql(
        'UPDATE academy_users SET points_balance = ?, points_spent = ?, updated_at = ? WHERE id = ?',
        [nextBal, Number(u.points_spent || 0) + STREAK_FREEZE_COST_PTS, now, userId]
      );
      runSql(
        `INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, 'spend', ?, ?)`,
        [makeId('ptx'), userId, `freeze_${Date.now()}`, -STREAK_FREEZE_COST_PTS, nextBal, 'Purchased Streak Freeze', now]
      );
      return { ok: true as const, status: 200, role: u.role, pointsBalance: nextBal };
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const state = loadUserState(userId);
    if (state) {
      state.streakFreezes = Math.min(5, (state.streakFreezes || 0) + 1);
      const saved = saveUserStateToDb(userId, state, result.role);
      persistDb();
      res.json({ ok: true, user: saved, pointsBalance: result.pointsBalance });
      return;
    }
    res.json({ ok: true, pointsBalance: result.pointsBalance });
  });

  // =========================================================================
  // ADMIN CONTROLS: Full Lock / Unlock All, Pricing, & Per-User Grant
  // =========================================================================
  router.get('/api/admin/feature-gates', ...requirePerm('settings.manage'), (_req, res) => {
    const counts = queryAll<{ feature_id: string; c: number }>(
      'SELECT feature_id, COUNT(*) as c FROM user_feature_unlocks GROUP BY feature_id'
    );
    const countMap = new Map(counts.map((c) => [c.feature_id, Number(c.c || 0)]));
    const gates = queryAll<Record<string, unknown>>(
      'SELECT * FROM feature_gates ORDER BY category ASC, id ASC'
    ).map((r) => {
      const g = mapGateRow(r);
      return { ...g, unlockCount: countMap.get(g.id) || 0 };
    });
    res.json({ gates });
  });

  router.patch('/api/admin/feature-gates/:id', ...requirePerm('settings.manage'), (req: GateAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM feature_gates WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Feature gate not found.' });
      return;
    }
    const parsed = updateGateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid feature gate update.' });
      return;
    }
    const locked = parsed.data.locked !== undefined ? (parsed.data.locked ? 1 : 0) : Number(existing.locked);
    const requiredPoints = parsed.data.requiredPoints ?? Number(existing.required_points);
    const premiumIncluded =
      parsed.data.premiumIncluded !== undefined ? (parsed.data.premiumIncluded ? 1 : 0) : Number(existing.premium_included);
    const label = parsed.data.label ?? String(existing.label);
    const description = parsed.data.description ?? String(existing.description || '');
    const now = new Date().toISOString();

    runSql(
      'UPDATE feature_gates SET locked = ?, required_points = ?, premium_included = ?, label = ?, description = ?, updated_at = ? WHERE id = ?',
      [locked, requiredPoints, premiumIncluded, label, description, now, id]
    );
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(
      req.userId!,
      actor?.name || 'Admin',
      'feature_gate.updated',
      id,
      `locked=${Boolean(locked)}, pts=${requiredPoints}, pro=${Boolean(premiumIncluded)}`
    );
    res.json({ ok: true });
  });

  router.post('/api/admin/feature-gates/bulk', ...requirePerm('settings.manage'), (req: GateAuthedRequest, res) => {
    const parsed = bulkGateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk action.' });
      return;
    }
    const now = new Date().toISOString();
    const { action } = parsed.data;
    if (action === 'lock_all') {
      runSql('UPDATE feature_gates SET locked = 1, updated_at = ?', [now]);
    } else if (action === 'unlock_all') {
      runSql('UPDATE feature_gates SET locked = 0, updated_at = ?', [now]);
    } else if (action === 'premium_on') {
      runSql('UPDATE feature_gates SET premium_included = 1, updated_at = ?', [now]);
    } else if (action === 'premium_off') {
      runSql('UPDATE feature_gates SET premium_included = 0, updated_at = ?', [now]);
    } else if (action === 'reset_defaults') {
      const defaults: Record<string, number> = {
        pgn_importer: 350,
        chess_clocks: 300,
        support_form: 150,
        activity_heatmap: 200,
        streak_freezes: 250,
        certificates: 400,
        voice_coach: 250,
        keyboard_shortcuts: 150,
        pwa_install: 200,
        trap_gauntlet: 1200,
        endgame_mastery: 1500,
        opening_matchmaker: 900,
        weakness_radar: 1400,
        repertoire_audit: 1250,
        strategy_flashcards: 850,
        repertoire_export: 1000,
        ai_personalities: 1600,
      };
      runTransaction(() => {
        for (const [id, pts] of Object.entries(defaults)) {
          runSql(
            'UPDATE feature_gates SET locked = 1, required_points = ?, premium_included = 1, updated_at = ? WHERE id = ?',
            [pts, now, id]
          );
        }
      });
    }
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'feature_gate.bulk', 'all', `action=${action}`);
    res.json({ ok: true, action });
  });

  router.post('/api/admin/feature-gates/:id/grant', ...requirePerm('users.manage'), (req: GateAuthedRequest, res) => {
    const featureId = String(req.params.id);
    if (!queryOne('SELECT id FROM feature_gates WHERE id = ?', [featureId])) {
      res.status(404).json({ error: 'Feature not found.' });
      return;
    }
    const parsed = grantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid user email.' });
      return;
    }
    const userRow = queryOne<{ id: string; name: string }>(
      'SELECT id, name FROM academy_users WHERE LOWER(email) = LOWER(?)',
      [parsed.data.email]
    );
    if (!userRow) {
      res.status(404).json({ error: 'No member found with that email.' });
      return;
    }
    const now = new Date().toISOString();
    if (parsed.data.action === 'revoke') {
      runSql('DELETE FROM user_feature_unlocks WHERE user_id = ? AND feature_id = ?', [userRow.id, featureId]);
    } else {
      runSql(
        `INSERT OR IGNORE INTO user_feature_unlocks (id, user_id, feature_id, unlock_source, points_spent, unlocked_at)
         VALUES (?, ?, ?, 'admin', 0, ?)`,
        [makeId('ful'), userRow.id, featureId, now]
      );
    }
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', `feature_gate.${parsed.data.action}`, `${featureId}:${userRow.id}`, parsed.data.email);
    res.json({ ok: true, userName: userRow.name });
  });

  return router;
}
