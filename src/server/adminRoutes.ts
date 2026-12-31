import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  ALL_PERMISSIONS,
  DEFAULT_AI_SETTINGS,
  DEFAULT_ENGINE_SETTINGS,
  DEFAULT_ONBOARDING_SETTINGS,
  getAllOpenings,
  getSetting,
  queryAll,
  queryOne,
  runSql,
  runTransaction,
  setSetting,
  writeAuditLog,
} from './chessDb.ts';
import { makeId } from './auth.ts';
import { buildOpeningAllowanceSummary, isSubscriptionActiveFromState } from './openingEntitlementRoutes.ts';
import { validateMoves } from '../chess/openings.ts';
import type {
  AcademyUser,
  AdminRevenueMetrics,
  AdminUserRow,
  AiCoachSettings,
  AuditLogEntry,
  CouponDef,
  EngineSettings,
  OnboardingSettings,
  Opening,
  OpeningUnlockRecord,
  PointRule,
  PointsSummary,
  PointTransaction,
  RbacRole,
  SubscriptionPlanDef,
  TutorialLesson,
} from '../chess/types.ts';

export interface ExtensionAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
  token?: string;
}

interface ExtensionDeps {
  requireAuth: (req: ExtensionAuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, state: AcademyUser, authoritativeRole: 'learner' | 'admin') => AcademyUser;
}

function getUserPermissions(userId: string): { roleId: string; permissions: string[]; name: string; status: string } | null {
  const row = queryOne<{ role: string; rbac_role: string; name: string; status: string }>(
    'SELECT role, rbac_role, name, status FROM academy_users WHERE id = ?',
    [userId]
  );
  if (!row) return null;
  const effectiveRoleId = row.role === 'admin' ? 'super_admin' : row.rbac_role || 'learner';
  const roleRow = queryOne<{ permissions_json: string }>('SELECT permissions_json FROM rbac_roles WHERE id = ?', [
    effectiveRoleId,
  ]);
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
  return { roleId: effectiveRoleId, permissions, name: row.name, status: row.status || 'active' };
}

function hasPerm(permissions: string[], needed: string): boolean {
  return permissions.includes('*') || permissions.includes(needed);
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function mapPointRule(r: Record<string, unknown>): PointRule {
  return {
    id: String(r.id),
    label: String(r.label),
    category: String(r.category),
    points: Number(r.points || 0),
    repeatable: Boolean(r.repeatable),
    enabled: Boolean(r.enabled),
    description: String(r.description || ''),
    updatedAt: String(r.updated_at || ''),
  };
}

function mapPointTx(r: Record<string, unknown>): PointTransaction {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    ruleId: r.rule_id ? String(r.rule_id) : null,
    referenceKey: String(r.reference_key || ''),
    amount: Number(r.amount || 0),
    balanceAfter: Number(r.balance_after || 0),
    kind: (r.kind as PointTransaction['kind']) || 'earn',
    description: String(r.description || ''),
    createdAt: String(r.created_at || ''),
  };
}

function mapTutorial(r: Record<string, unknown>): TutorialLesson {
  let quizOptions: string[] = [];
  try {
    quizOptions = JSON.parse(String(r.quiz_options_json || '[]')) as string[];
  } catch {
    quizOptions = [];
  }
  return {
    id: String(r.id),
    title: String(r.title),
    category: String(r.category),
    difficulty: (r.difficulty as TutorialLesson['difficulty']) || 'Beginner',
    orderIndex: Number(r.order_index || 1),
    durationMinutes: Number(r.duration_minutes || 5),
    fen: String(r.fen),
    contentMd: String(r.content_md || ''),
    quizQuestion: String(r.quiz_question || ''),
    quizOptions,
    quizAnswer: String(r.quiz_answer || ''),
    prerequisiteId: r.prerequisite_id ? String(r.prerequisite_id) : null,
    published: Boolean(r.published),
    scheduledAt: r.scheduled_at ? String(r.scheduled_at) : null,
    rewardPoints: Number(r.reward_points || 100),
    updatedAt: String(r.updated_at || ''),
  };
}

function mapAdminUserRow(r: Record<string, unknown>): AdminUserRow {
  let subscription: 'free' | 'premium' = 'free';
  let subscriptionPlan: string | null = null;
  try {
    const st = JSON.parse(String(r.state_json || '{}')) as Partial<AcademyUser>;
    subscription = st.subscription === 'premium' ? 'premium' : 'free';
    subscriptionPlan = st.subscriptionPlan || null;
  } catch {
    subscription = 'free';
  }
  return {
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    role: String(r.role),
    rbacRole: String(r.rbac_role || (r.role === 'admin' ? 'super_admin' : 'learner')),
    status: (r.status as AdminUserRow['status']) || 'active',
    banReason: r.ban_reason ? String(r.ban_reason) : null,
    subscription,
    subscriptionPlan,
    xp: Number(r.xp || 0),
    pointsBalance: Number(r.points_balance || 0),
    pointsEarned: Number(r.points_earned || 0),
    pointsSpent: Number(r.points_spent || 0),
    streakDays: Number(r.streak_days || 0),
    openingsMastered: Number(r.openings_mastered || 0),
    referralCode: r.referral_code ? String(r.referral_code) : null,
    referredBy: r.referred_by ? String(r.referred_by) : null,
    createdAt: String(r.created_at || r.updated_at || ''),
    lastSeenAt: String(r.last_seen_at || r.updated_at || ''),
    adminNotes: String(r.admin_notes || ''),
  };
}

export function buildPointsSummaryForUser(userId: string): PointsSummary {
  const userRow = queryOne<{ points_balance: number; points_earned: number; points_spent: number; role: string; state_json: string }>(
    'SELECT points_balance, points_earned, points_spent, role, state_json FROM academy_users WHERE id = ?',
    [userId]
  );
  const balance = Number(userRow?.points_balance || 0);
  const earned = Number(userRow?.points_earned || 0);
  const spent = Number(userRow?.points_spent || 0);
  const isAdmin = userRow?.role === 'admin';
  const isPremium = isAdmin || isSubscriptionActiveFromState(userRow?.state_json);
  const openingAllowance = buildOpeningAllowanceSummary(userId);

  const txRows = queryAll('SELECT * FROM point_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 60', [userId]);
  const ruleRows = queryAll('SELECT * FROM point_rules ORDER BY category ASC, id ASC');
  const unlockRows = queryAll<{ opening_id: string; unlock_source: string; points_spent: number; expires_at: string | null; unlocked_at: string }>(
    'SELECT opening_id, unlock_source, points_spent, expires_at, unlocked_at FROM user_opening_unlocks WHERE user_id = ?',
    [userId]
  );
  const nowMs = Date.now();
  const activeUnlocks: OpeningUnlockRecord[] = unlockRows
    .filter((u) => !u.expires_at || new Date(u.expires_at).getTime() > nowMs)
    .map((u) => ({
      openingId: u.opening_id,
      unlockSource: (u.unlock_source as OpeningUnlockRecord['unlockSource']) || 'points',
      pointsSpent: Number(u.points_spent || 0),
      expiresAt: u.expires_at,
      unlockedAt: u.unlocked_at,
    }));

  const unlockSet = new Set(activeUnlocks.map((u) => u.openingId));
  const openings = getAllOpenings(false);
  const unlockedOpeningIds = openings
    .filter((op) => {
      if (isAdmin || isPremium) return true;
      if (unlockSet.has(op.id)) return true;
      const status = openingAllowance.statuses[op.id];
      return status === 'already_selected' || status === 'permanently_unlocked';
    })
    .map((op) => op.id);

  const locked = openings
    .filter((op) => !unlockedOpeningIds.includes(op.id) && !op.hiddenUntilUnlocked)
    .sort((a, b) => (a.requiredPoints ?? 0) - (b.requiredPoints ?? 0));
  const next = locked[0] ?? null;

  return {
    balance,
    earned,
    spent,
    transactions: txRows.map(mapPointTx),
    rules: ruleRows.map(mapPointRule),
    unlocks: activeUnlocks,
    unlockedOpeningIds,
    nextUnlock: next
      ? {
          openingId: next.id,
          name: next.name,
          requiredPoints: next.requiredPoints ?? 0,
          remaining: Math.max(0, (next.requiredPoints ?? 0) - balance),
        }
      : null,
    openingAllowance,
  };
}

export function createAcademyExtensionRouter(deps: ExtensionDeps) {
  const router = express.Router();
  const { requireAuth, loadUserState, saveUserStateToDb } = deps;

  function requirePermission(perm: string) {
    return (req: ExtensionAuthedRequest, res: Response, next: NextFunction): void => {
      requireAuth(req, res, () => {
        const info = getUserPermissions(req.userId!);
        if (!info || info.status !== 'active') {
          res.status(403).json({ error: 'Account is not active.' });
          return;
        }
        if (!hasPerm(info.permissions, perm)) {
          res.status(403).json({ error: `Missing permission: ${perm}` });
          return;
        }
        next();
      });
    };
  }

  // --- USER-FACING: Points, Unlocks, Tutorials, Coupons, Onboarding ---

  router.get('/api/points/summary', requireAuth, (req: ExtensionAuthedRequest, res) => {
    res.json({ summary: buildPointsSummaryForUser(req.userId!) });
  });

  const earnSchema = z.object({
    ruleId: z.string().trim().min(2).max(64),
    referenceKey: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(180).optional(),
  });

  router.post('/api/points/earn', requireAuth, (req: ExtensionAuthedRequest, res) => {
    const parsed = earnSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid point activity payload.' });
      return;
    }
    const { ruleId, description } = parsed.data;
    const rule = queryOne<Record<string, unknown>>('SELECT * FROM point_rules WHERE id = ?', [ruleId]);
    if (!rule || !rule.enabled) {
      res.json({ awarded: false, pointsAwarded: 0, reason: 'Rule disabled or unavailable', summary: buildPointsSummaryForUser(req.userId!) });
      return;
    }
    const points = Math.max(0, Math.round(Number(rule.points || 0)));
    const repeatable = Boolean(rule.repeatable);
    const refKey = parsed.data.referenceKey
      ? parsed.data.referenceKey
      : repeatable
        ? makeId('act')
        : ruleId;

    try {
      const outcome = runTransaction(() => {
        if (!repeatable || parsed.data.referenceKey) {
          const dup = queryOne<{ id: string }>(
            "SELECT id FROM point_transactions WHERE user_id = ? AND rule_id = ? AND reference_key = ? AND kind = 'earn'",
            [req.userId!, ruleId, refKey]
          );
          if (dup) {
            return { awarded: false, pointsAwarded: 0, reason: 'Reward already claimed for this activity.' };
          }
        }
        const u = queryOne<{ points_balance: number; points_earned: number }>(
          'SELECT points_balance, points_earned FROM academy_users WHERE id = ?',
          [req.userId!]
        );
        if (!u) throw new Error('User not found');
        const nextBalance = Number(u.points_balance || 0) + points;
        const nextEarned = Number(u.points_earned || 0) + points;
        const now = new Date().toISOString();
        runSql('UPDATE academy_users SET points_balance = ?, points_earned = ?, last_seen_at = ? WHERE id = ?', [
          nextBalance,
          nextEarned,
          now,
          req.userId!,
        ]);
        runSql(
          'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            makeId('ptx'),
            req.userId!,
            ruleId,
            refKey,
            points,
            nextBalance,
            'earn',
            description || String(rule.label),
            now,
          ]
        );
        return { awarded: true, pointsAwarded: points, reason: null };
      });
      res.json({ ...outcome, summary: buildPointsSummaryForUser(req.userId!) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not award points';
      res.status(409).json({ error: msg, summary: buildPointsSummaryForUser(req.userId!) });
    }
  });

  // Atomic Opening Unlock via Points
  router.post('/api/openings/:id/unlock', requireAuth, (req: ExtensionAuthedRequest, res) => {
    const openingId = String(req.params.id);
    const row = queryOne<{ payload_json: string; published: number }>('SELECT payload_json, published FROM openings WHERE id = ?', [
      openingId,
    ]);
    if (!row || !row.published) {
      res.status(404).json({ error: 'Opening not found.' });
      return;
    }
    const opening = JSON.parse(row.payload_json) as Opening;
    const cost = Math.max(0, Math.round(opening.requiredPoints ?? 0));
    if (opening.premium && cost === 0) {
      res.status(403).json({
        error: 'This opening requires an active Gambit Pro membership. Upgrade to unlock it.',
      });
      return;
    }

    try {
      const result = runTransaction(() => {
        const existingUnlock = queryOne<{ id: string; expires_at: string | null }>(
          'SELECT id, expires_at FROM user_opening_unlocks WHERE user_id = ? AND opening_id = ?',
          [req.userId!, openingId]
        );
        if (existingUnlock && (!existingUnlock.expires_at || new Date(existingUnlock.expires_at).getTime() > Date.now())) {
          return { ok: false, status: 409, error: 'Opening is already unlocked.' };
        }

        // Check prerequisite
        if (opening.prerequisiteOpeningId) {
          const pre = queryOne<{ payload_json: string }>('SELECT payload_json FROM openings WHERE id = ?', [
            opening.prerequisiteOpeningId,
          ]);
          const preOp = pre ? (JSON.parse(pre.payload_json) as Opening) : null;
          const userState = loadUserState(req.userId!);
          const preUnlocked =
            preOp?.availableToAll ||
            Boolean(
              queryOne<{ id: string }>(
                'SELECT id FROM user_opening_unlocks WHERE user_id = ? AND opening_id = ?',
                [req.userId!, opening.prerequisiteOpeningId]
              )
            ) ||
            Boolean(userState?.mastery?.[opening.prerequisiteOpeningId]?.lessonCompleted);
          if (!preUnlocked) {
            return {
              ok: false,
              status: 400,
              error: `Unlock or complete "${preOp?.name || opening.prerequisiteOpeningId}" first.`,
            };
          }
        }

        const u = queryOne<{ points_balance: number; points_spent: number }>(
          'SELECT points_balance, points_spent FROM academy_users WHERE id = ?',
          [req.userId!]
        );
        if (!u) return { ok: false, status: 404, error: 'User not found.' };

        const balance = Number(u.points_balance || 0);
        if (balance < cost) {
          return {
            ok: false,
            status: 400,
            error: `Need ${cost} pts to unlock (${cost - balance} pts more required).`,
          };
        }

        const nextBalance = balance - cost;
        const nextSpent = Number(u.points_spent || 0) + cost;
        const now = new Date().toISOString();
        const expiresAt =
          opening.accessDurationDays && opening.accessDurationDays > 0
            ? new Date(Date.now() + opening.accessDurationDays * 86400000).toISOString()
            : null;

        runSql('UPDATE academy_users SET points_balance = ?, points_spent = ?, updated_at = ? WHERE id = ?', [
          nextBalance,
          nextSpent,
          now,
          req.userId!,
        ]);

        if (cost > 0) {
          runSql(
            'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)',
            [
              makeId('ptx'),
              req.userId!,
              `unlock_${openingId}_${Date.now()}`,
              -cost,
              nextBalance,
              'spend',
              `Unlocked opening: ${opening.name}`,
              now,
            ]
          );
        }

        runSql(
          `INSERT INTO user_opening_unlocks (id, user_id, opening_id, unlock_source, points_spent, expires_at, unlocked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, opening_id) DO UPDATE SET unlock_source = excluded.unlock_source, points_spent = excluded.points_spent, expires_at = excluded.expires_at, unlocked_at = excluded.unlocked_at`,
          [makeId('unl'), req.userId!, openingId, cost === 0 ? 'free_default' : 'points', cost, expiresAt, now]
        );

        return { ok: true, status: 200, spent: cost, expiresAt };
      });

      if (!result.ok) {
        res.status(result.status!).json({ error: result.error, summary: buildPointsSummaryForUser(req.userId!) });
        return;
      }
      res.json({ ok: true, opening, spent: result.spent, summary: buildPointsSummaryForUser(req.userId!) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unlock transaction failed.' });
    }
  });

  // Tutorials (learner)
  router.get('/api/tutorials', requireAuth, (req: ExtensionAuthedRequest, res) => {
    const nowIso = new Date().toISOString();
    const rows = queryAll<Record<string, unknown>>(
      'SELECT * FROM tutorials WHERE published = 1 AND (scheduled_at IS NULL OR scheduled_at <= ?) ORDER BY order_index ASC, title ASC',
      [nowIso]
    );
    const completedRows = queryAll<{ reference_key: string }>(
      "SELECT reference_key FROM point_transactions WHERE user_id = ? AND rule_id = 'complete_tutorial' AND kind = 'earn'",
      [req.userId!]
    );
    const completedIds = completedRows.map((r) => r.reference_key);
    const todayKey = new Date().toISOString().slice(0, 10);
    const dailyRow = queryOne<{ id: string }>(
      "SELECT id FROM point_transactions WHERE user_id = ? AND rule_id = 'tutorial_daily_drill' AND reference_key = ? AND kind = 'earn'",
      [req.userId!, todayKey]
    );
    res.json({ tutorials: rows.map(mapTutorial), completedIds, dailyBonusClaimedToday: Boolean(dailyRow) });
  });

  router.post('/api/tutorials/practice-bonus', requireAuth, (req: ExtensionAuthedRequest, res) => {
    const schema = z.object({
      drillsCompleted: z.number().int().min(1).max(50),
      accuracyPct: z.number().min(0).max(100),
      mode: z.enum(['mix', 'speedrun']).default('mix'),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid practice session payload.' });
      return;
    }
    const { drillsCompleted, accuracyPct, mode } = parsed.data;
    if (drillsCompleted < 2 || accuracyPct < 50) {
      res.json({ ok: true, awarded: false, pointsAwarded: 0, dailyBonusClaimedToday: false, summary: buildPointsSummaryForUser(req.userId!) });
      return;
    }
    const todayKey = new Date().toISOString().slice(0, 10);
    const bonusPts = 30;
    const outcome = runTransaction(() => {
      const dup = queryOne<{ id: string }>(
        "SELECT id FROM point_transactions WHERE user_id = ? AND rule_id = 'tutorial_daily_drill' AND reference_key = ? AND kind = 'earn'",
        [req.userId!, todayKey]
      );
      if (dup) return { awarded: false, pointsAwarded: 0 };
      const u = queryOne<{ points_balance: number; points_earned: number }>(
        'SELECT points_balance, points_earned FROM academy_users WHERE id = ?',
        [req.userId!]
      );
      if (!u) return { awarded: false, pointsAwarded: 0 };
      const nextBalance = Number(u.points_balance || 0) + bonusPts;
      const nextEarned = Number(u.points_earned || 0) + bonusPts;
      const now = new Date().toISOString();
      runSql('UPDATE academy_users SET points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?', [
        nextBalance,
        nextEarned,
        now,
        req.userId!,
      ]);
      runSql(
        'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          makeId('ptx'),
          req.userId!,
          'tutorial_daily_drill',
          todayKey,
          bonusPts,
          nextBalance,
          'earn',
          `Daily tutorial ${mode === 'mix' ? 'practice mix' : 'speed run'} bonus`,
          now,
        ]
      );
      return { awarded: true, pointsAwarded: bonusPts };
    });
    res.json({
      ok: true,
      ...outcome,
      dailyBonusClaimedToday: true,
      summary: buildPointsSummaryForUser(req.userId!),
    });
  });

  router.post('/api/tutorials/:id/complete', requireAuth, (req: ExtensionAuthedRequest, res) => {
    const tutorialId = String(req.params.id);
    const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
    const tutRow = queryOne<Record<string, unknown>>('SELECT * FROM tutorials WHERE id = ? AND published = 1', [tutorialId]);
    if (!tutRow) {
      res.status(404).json({ error: 'Tutorial not found.' });
      return;
    }
    const tut = mapTutorial(tutRow);
    if (tut.quizAnswer && answer !== tut.quizAnswer) {
      res.status(400).json({ error: 'Incorrect quiz answer. Review the lesson and try again.' });
      return;
    }

    const rule = queryOne<{ points: number; enabled: number }>("SELECT points, enabled FROM point_rules WHERE id = 'complete_tutorial'");
    const reward = rule?.enabled ? Math.max(0, Number(tut.rewardPoints || rule.points || 100)) : 0;

    const outcome = runTransaction(() => {
      const dup = queryOne<{ id: string }>(
        "SELECT id FROM point_transactions WHERE user_id = ? AND rule_id = 'complete_tutorial' AND reference_key = ? AND kind = 'earn'",
        [req.userId!, tutorialId]
      );
      if (dup) {
        return { awarded: false, pointsAwarded: 0 };
      }
      if (reward <= 0) return { awarded: false, pointsAwarded: 0 };
      const u = queryOne<{ points_balance: number; points_earned: number }>(
        'SELECT points_balance, points_earned FROM academy_users WHERE id = ?',
        [req.userId!]
      );
      if (!u) return { awarded: false, pointsAwarded: 0 };
      const nextBalance = Number(u.points_balance || 0) + reward;
      const nextEarned = Number(u.points_earned || 0) + reward;
      const now = new Date().toISOString();
      runSql('UPDATE academy_users SET points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?', [
        nextBalance,
        nextEarned,
        now,
        req.userId!,
      ]);
      runSql(
        'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [makeId('ptx'), req.userId!, 'complete_tutorial', tutorialId, reward, nextBalance, 'earn', `Completed tutorial: ${tut.title}`, now]
      );
      return { awarded: true, pointsAwarded: reward };
    });

    res.json({ ok: true, ...outcome, summary: buildPointsSummaryForUser(req.userId!) });
  });

  // Public coupon validation & onboarding config
  router.post('/api/coupons/validate', requireAuth, (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const row = queryOne<{ code: string; discount_pct: number; max_uses: number; used_count: number; expires_at: string | null; active: number }>(
      'SELECT * FROM coupons WHERE UPPER(code) = ?',
      [code]
    );
    if (!row || !row.active) {
      res.status(404).json({ error: 'Invalid or inactive coupon code.' });
      return;
    }
    if (row.used_count >= row.max_uses) {
      res.status(400).json({ error: 'Coupon usage limit reached.' });
      return;
    }
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'This coupon has expired.' });
      return;
    }
    res.json({ valid: true, code: row.code, discountPct: row.discount_pct });
  });

  router.get('/api/onboarding/config', (_req, res) => {
    res.json({
      onboarding: getSetting<OnboardingSettings>('onboarding', DEFAULT_ONBOARDING_SETTINGS),
      engine: getSetting<EngineSettings>('engine', DEFAULT_ENGINE_SETTINGS),
      aiCoach: {
        enabled: getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS).enabled,
        hintsEnabled: getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS).hintsEnabled,
      },
      plans: queryAll<Record<string, unknown>>('SELECT * FROM subscription_plans WHERE active = 1 ORDER BY price_cents ASC').map((p) => ({
        id: String(p.id),
        name: String(p.name),
        interval: p.interval as SubscriptionPlanDef['interval'],
        priceCents: Number(p.price_cents || 0),
        trialDays: Number(p.trial_days || 0),
        features: JSON.parse(String(p.features_json || '[]')) as string[],
        active: Boolean(p.active),
        updatedAt: String(p.updated_at || ''),
      })),
    });
  });

  // --- ADMIN: My Permissions ---
  router.get('/api/admin/my-permissions', requireAuth, (req: ExtensionAuthedRequest, res) => {
    const info = getUserPermissions(req.userId!);
    res.json({ roleId: info?.roleId || 'learner', permissions: info?.permissions || [], allPermissions: ALL_PERMISSIONS });
  });

  // --- ADMIN: Overview Dashboard ---
  router.get('/api/admin/dashboard', requirePermission('dashboard.view'), (_req, res) => {
    const now = Date.now();
    const dayAgo = new Date(now - 86400000).toISOString();
    const weekAgo = new Date(now - 7 * 86400000).toISOString();
    const monthAgo = new Date(now - 30 * 86400000).toISOString();

    const users = queryAll<Record<string, unknown>>('SELECT * FROM academy_users ORDER BY created_at DESC');
    let totalGames = 0;
    let totalMasterySum = 0;
    let totalMasteryCount = 0;
    let premiumUsers = 0;
    let dau = 0;
    let wau = 0;
    let mau = 0;

    for (const u of users) {
      const seen = String(u.last_seen_at || u.updated_at || '');
      if (seen >= dayAgo) dau++;
      if (seen >= weekAgo) wau++;
      if (seen >= monthAgo) mau++;
      try {
        const st = JSON.parse(String(u.state_json || '{}')) as AcademyUser;
        if (st.subscription === 'premium') premiumUsers++;
        totalGames += Array.isArray(st.games) ? st.games.length : 0;
        const mVals = Object.values(st.mastery || {});
        for (const m of mVals) {
          totalMasterySum += Number(m.masteryScore || 0);
          totalMasteryCount++;
        }
      } catch {
        // ignore bad json
      }
    }

    const tutorialsCompleted = Number(
      queryOne<{ c: number }>("SELECT COUNT(*) as c FROM point_transactions WHERE rule_id = 'complete_tutorial' AND kind = 'earn'")?.c || 0
    );
    const activeRooms = Number(queryOne<{ c: number }>("SELECT COUNT(*) as c FROM chess_rooms WHERE status IN ('waiting', 'playing')")?.c || 0);
    const activeSessions = Number(
      queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_sessions WHERE expires_at > ?', [new Date().toISOString()])?.c || 0
    );
    const planPrices: Record<string, number> = {};
    for (const p of queryAll<{ id: string; price_cents: number; interval: string }>('SELECT id, price_cents, interval FROM subscription_plans')) {
      planPrices[p.id] = p.interval === 'annual' ? Math.round(p.price_cents / 12) : p.price_cents;
    }
    let mrrCents = 0;
    for (const u of users) {
      try {
        const st = JSON.parse(String(u.state_json || '{}')) as AcademyUser;
        if (st.subscription === 'premium') {
          mrrCents += planPrices[st.subscriptionPlan || 'monthly'] ?? 499;
        }
      } catch {
        // skip
      }
    }

    const recentRegistrations = users.slice(0, 6).map(mapAdminUserRow);
    const recentAudit = queryAll<Record<string, unknown>>('SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT 8').map((a) => ({
      id: String(a.id),
      actorId: String(a.actor_id),
      actorName: String(a.actor_name),
      action: String(a.action),
      target: String(a.target),
      details: String(a.details),
      createdAt: String(a.created_at),
    }));

    res.json({
      stats: {
        totalUsers: users.length,
        premiumUsers,
        freeUsers: Math.max(0, users.length - premiumUsers),
        dau,
        wau,
        mau,
        activeSessions,
        activeRooms,
        tutorialsCompleted,
        totalGames,
        avgProgressPct: totalMasteryCount > 0 ? Math.round(totalMasterySum / totalMasteryCount) : 0,
        mrrCents,
        retention7dPct: users.length > 0 ? Math.round((wau / users.length) * 100) : 0,
      },
      recentRegistrations,
      recentAudit,
      systemHealth: {
        database: 'healthy',
        websocketRooms: activeRooms,
        aiCoachConfigured: Boolean(process.env.GEMINI_API_KEY),
        aiCoachEnabled: getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS).enabled,
      },
    });
  });

  // --- ADMIN: Dedicated Business & Revenue Dashboard (all 14 metrics) ---
  router.get('/api/admin/revenue', requirePermission('revenue.view'), (req, res) => {
    const rawRange = String(req.query.range || '30d');
    const range: AdminRevenueMetrics['range'] = rawRange === '90d' || rawRange === 'all' ? rawRange : '30d';
    const cutoffIso =
      range === 'all'
        ? '1970-01-01T00:00:00.000Z'
        : new Date(Date.now() - (range === '90d' ? 90 : 30) * 86400000).toISOString();

    const users = queryAll<Record<string, unknown>>('SELECT * FROM academy_users');
    const userNames: Record<string, string> = {};
    const payingUserIds = new Set<string>();
    let freeUsers = 0;
    let premiumUsers = 0;
    let mrrCents = 0;
    let active7d = 0;
    let active30d = 0;
    let referralRegistrations = 0;
    let referralConversions = 0;

    const nowMs = Date.now();
    const d7 = new Date(nowMs - 7 * 86400000).toISOString();
    const d30 = new Date(nowMs - 30 * 86400000).toISOString();

    const planRows = queryAll<{ id: string; price_cents: number; interval: string }>('SELECT id, price_cents, interval FROM subscription_plans');
    const monthlyValue: Record<string, number> = { free: 0, monthly: 499, annual: Math.round(3999 / 12) };
    for (const p of planRows) {
      monthlyValue[p.id] = p.interval === 'annual' ? Math.round(p.price_cents / 12) : p.price_cents;
    }

    const masteryAgg: Record<string, { sum: number; count: number }> = {};

    for (const u of users) {
      userNames[String(u.id)] = String(u.name);
      const seen = String(u.last_seen_at || u.updated_at || '');
      if (seen >= d7) active7d++;
      if (seen >= d30) active30d++;
      let isPrem = false;
      try {
        const st = JSON.parse(String(u.state_json || '{}')) as AcademyUser;
        if (st.subscription === 'premium') {
          isPrem = true;
          premiumUsers++;
          payingUserIds.add(String(u.id));
          mrrCents += monthlyValue[st.subscriptionPlan || 'monthly'] ?? 499;
        } else {
          freeUsers++;
        }
        for (const [opId, m] of Object.entries(st.mastery || {})) {
          if (!masteryAgg[opId]) masteryAgg[opId] = { sum: 0, count: 0 };
          masteryAgg[opId].sum += Number(m.masteryScore || 0);
          masteryAgg[opId].count++;
        }
      } catch {
        freeUsers++;
      }
      if (u.referred_by) {
        referralRegistrations++;
        if (isPrem) referralConversions++;
      }
    }

    const events = queryAll<Record<string, unknown>>(
      'SELECT * FROM billing_events WHERE created_at >= ? ORDER BY created_at DESC',
      [cutoffIso]
    );
    const allTrialsStarted = Number(
      queryOne<{ c: number }>("SELECT COUNT(*) as c FROM billing_events WHERE event_type = 'trial_started' AND created_at >= ?", [cutoffIso])?.c || 0
    );
    const trialsConverted = Number(
      queryOne<{ c: number }>("SELECT COUNT(*) as c FROM billing_events WHERE event_type = 'trial_converted' AND created_at >= ?", [cutoffIso])?.c || 0
    );

    let newSubscriptions = 0;
    let cancellations = 0;
    let failedPayments = 0;
    let totalRevenueCents = 0;
    const courseAgg: Record<string, { purchases: number; revenueCents: number }> = {};

    const seriesBuckets: Record<string, { revenueDollars: number; signups: number }> = {};
    const bucketDays = range === '90d' ? 14 : 7;
    for (let i = bucketDays - 1; i >= 0; i--) {
      const dt = new Date(nowMs - i * 86400000 * (range === '90d' ? 6 : 1)).toISOString().slice(0, 10);
      seriesBuckets[dt] = { revenueDollars: 0, signups: 0 };
    }
    const bucketKeys = Object.keys(seriesBuckets).sort();
    const nearestBucket = (iso: string) => {
      const day = iso.slice(0, 10);
      for (const k of bucketKeys) {
        if (day <= k) return k;
      }
      return bucketKeys[bucketKeys.length - 1];
    };

    for (const ev of events) {
      const type = String(ev.event_type);
      const amount = Number(ev.amount_cents || 0);
      const createdAt = String(ev.created_at || '');
      if (type === 'subscription_new' || type === 'trial_converted') {
        newSubscriptions++;
        totalRevenueCents += amount;
        payingUserIds.add(String(ev.user_id));
      } else if (type === 'renewal') {
        totalRevenueCents += amount;
        payingUserIds.add(String(ev.user_id));
      } else if (type === 'course_purchase') {
        totalRevenueCents += amount;
        payingUserIds.add(String(ev.user_id));
        const opId = ev.opening_id ? String(ev.opening_id) : 'unknown';
        if (!courseAgg[opId]) courseAgg[opId] = { purchases: 0, revenueCents: 0 };
        courseAgg[opId].purchases++;
        courseAgg[opId].revenueCents += amount;
      } else if (type === 'cancellation') {
        cancellations++;
      } else if (type === 'payment_failed') {
        failedPayments++;
      }

      if (amount > 0 && type !== 'payment_failed' && bucketKeys.length > 0) {
        const bk = nearestBucket(createdAt);
        seriesBuckets[bk].revenueDollars = Math.round((seriesBuckets[bk].revenueDollars + amount / 100) * 100) / 100;
      }
    }

    for (const u of users) {
      const createdAt = String(u.created_at || '');
      if (createdAt >= cutoffIso && bucketKeys.length > 0) {
        const bk = nearestBucket(createdAt);
        seriesBuckets[bk].signups += 1;
      }
    }

    const allOpenings = getAllOpenings(true);
    const opNameMap: Record<string, string> = {};
    for (const op of allOpenings) opNameMap[op.id] = op.name;

    const unlockAggRows = queryAll<{ opening_id: string; c: number }>(
      'SELECT opening_id, COUNT(*) as c FROM user_opening_unlocks GROUP BY opening_id ORDER BY c DESC'
    );
    const unlockCountMap: Record<string, number> = {};
    for (const r of unlockAggRows) unlockCountMap[r.opening_id] = Number(r.c || 0);

    const popularPremiumOpenings = allOpenings
      .filter((o) => o.premium)
      .map((o) => ({
        openingId: o.id,
        name: o.name,
        unlocks: (unlockCountMap[o.id] || 0) + (courseAgg[o.id]?.purchases || 0),
        masteryAvg: masteryAgg[o.id]?.count ? Math.round(masteryAgg[o.id].sum / masteryAgg[o.id].count) : 0,
      }))
      .sort((a, b) => b.unlocks - a.unlocks);

    const courseRevenue = Object.entries(courseAgg)
      .map(([openingId, agg]) => ({
        openingId,
        name: opNameMap[openingId] || openingId,
        purchases: agg.purchases,
        revenueCents: agg.revenueCents,
      }))
      .sort((a, b) => b.revenueCents - a.revenueCents);

    const totalUsers = users.length;
    const arppuDenom = Math.max(1, payingUserIds.size);
    const metrics: AdminRevenueMetrics = {
      range,
      totalUsers,
      freeUsers,
      premiumUsers,
      newSubscriptions,
      mrrCents,
      arrCents: mrrCents * 12,
      cancellations,
      failedPayments,
      freeToPaidConversionPct: totalUsers > 0 ? Math.round((premiumUsers / totalUsers) * 1000) / 10 : 0,
      arppuCents: Math.round(totalRevenueCents / arppuDenom),
      trialToPaidConversionPct: allTrialsStarted > 0 ? Math.round((trialsConverted / allTrialsStarted) * 1000) / 10 : 0,
      retention7dPct: totalUsers > 0 ? Math.round((active7d / totalUsers) * 1000) / 10 : 0,
      retention30dPct: totalUsers > 0 ? Math.round((active30d / totalUsers) * 1000) / 10 : 0,
      referralRegistrations,
      referralConversions,
      totalRevenueCents,
      popularPremiumOpenings,
      courseRevenue,
      revenueSeries: bucketKeys.map((date) => ({
        date: date.slice(5),
        revenueDollars: seriesBuckets[date].revenueDollars,
        signups: seriesBuckets[date].signups,
      })),
      recentBillingEvents: events.slice(0, 20).map((e) => ({
        id: String(e.id),
        userId: String(e.user_id),
        userName: userNames[String(e.user_id)] || String(e.user_id),
        eventType: String(e.event_type),
        amountCents: Number(e.amount_cents || 0),
        planId: e.plan_id ? String(e.plan_id) : null,
        openingId: e.opening_id ? String(e.opening_id) : null,
        referralCode: e.referral_code ? String(e.referral_code) : null,
        createdAt: String(e.created_at),
      })),
    };

    res.json({ metrics });
  });

  // --- ADMIN: Users Management ---
  router.get('/api/admin/users', requirePermission('users.manage'), (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const status = String(req.query.status || 'all');
    const tier = String(req.query.tier || 'all');
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM academy_users ORDER BY created_at DESC');
    let list = rows.map(mapAdminUserRow);
    if (q) {
      list = list.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.id.toLowerCase().includes(q));
    }
    if (status !== 'all') list = list.filter((u) => u.status === status);
    if (tier !== 'all') list = list.filter((u) => u.subscription === tier);
    res.json({ users: list });
  });

  router.get('/api/admin/users/export.csv', requirePermission('users.manage'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM academy_users ORDER BY created_at DESC').map(mapAdminUserRow);
    const header = ['ID', 'Name', 'Email', 'Role', 'RBAC Role', 'Status', 'Subscription', 'XP', 'Points Balance', 'Points Earned', 'Points Spent', 'Streak', 'Referral Code', 'Referred By', 'Created At'].map(csvCell).join(',');
    const lines = rows.map((u) =>
      [u.id, u.name, u.email, u.role, u.rbacRole, u.status, u.subscription, u.xp, u.pointsBalance, u.pointsEarned, u.pointsSpent, u.streakDays, u.referralCode || '', u.referredBy || '', u.createdAt].map(csvCell).join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gambit-academy-users.csv"');
    res.send([header, ...lines].join('\n'));
  });

  router.get('/api/admin/users/:id', requirePermission('users.manage'), (req, res) => {
    const id = String(req.params.id);
    const row = queryOne<Record<string, unknown>>('SELECT * FROM academy_users WHERE id = ?', [id]);
    if (!row) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const state = loadUserState(id);
    const points = buildPointsSummaryForUser(id);
    const billing = queryAll('SELECT * FROM billing_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 20', [id]);
    res.json({ user: mapAdminUserRow(row), state, points, billing });
  });

  const patchUserSchema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    role: z.enum(['learner', 'admin']).optional(),
    rbacRole: z.string().trim().min(2).max(40).optional(),
    status: z.enum(['active', 'suspended', 'banned']).optional(),
    banReason: z.string().max(240).nullable().optional(),
    subscription: z.enum(['free', 'premium']).optional(),
    subscriptionPlan: z.enum(['monthly', 'annual']).nullable().optional(),
    adminNotes: z.string().max(1500).optional(),
    resetProgress: z.boolean().optional(),
  });

  router.patch('/api/admin/users/:id', requirePermission('users.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const parsed = patchUserSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user update payload.' });
      return;
    }
    const row = queryOne<Record<string, unknown>>('SELECT * FROM academy_users WHERE id = ?', [id]);
    if (!row) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const actor = getUserPermissions(req.userId!);
    const data = parsed.data;

    if ((data.role || data.rbacRole) && !hasPerm(actor?.permissions || [], 'roles.manage')) {
      res.status(403).json({ error: 'Only users with roles.manage permission can change roles.' });
      return;
    }

    // Prevent self-ban / self-demotion from super_admin
    if (id === req.userId && data.status && data.status !== 'active') {
      res.status(400).json({ error: 'You cannot suspend or ban your own active admin account.' });
      return;
    }

    const nextRole: 'learner' | 'admin' = data.role ?? (row.role === 'admin' ? 'admin' : 'learner');
    const nextRbac = data.rbacRole ?? (data.role === 'admin' ? 'super_admin' : String(row.rbac_role || 'learner'));
    const nextStatus = data.status ?? String(row.status || 'active');
    const nextReason = data.banReason !== undefined ? data.banReason : (row.ban_reason ? String(row.ban_reason) : null);
    const nextNotes = data.adminNotes !== undefined ? data.adminNotes : String(row.admin_notes || '');

    const state = loadUserState(id);
    if (state) {
      if (data.name) state.name = data.name;
      if (data.subscription) {
        state.subscription = data.subscription;
        state.subscriptionPlan = data.subscription === 'premium' ? data.subscriptionPlan || state.subscriptionPlan || 'monthly' : null;
        state.subscriptionEndsAt =
          data.subscription === 'premium' ? new Date(Date.now() + 30 * 86400000).toISOString() : null;
      }
      if (data.resetProgress) {
        state.mastery = {};
        state.xp = 0;
        state.dailyXpEarned = 0;
        state.quizHistory = [];
        state.reviewQueue = [];
      }
      saveUserStateToDb(id, state, nextRole);
    }

    runSql(
      'UPDATE academy_users SET name = COALESCE(?, name), role = ?, rbac_role = ?, status = ?, ban_reason = ?, admin_notes = ?, updated_at = ? WHERE id = ?',
      [data.name ?? null, nextRole, nextRbac, nextStatus, nextReason, nextNotes, new Date().toISOString(), id]
    );

    if (nextStatus !== 'active') {
      runSql('DELETE FROM academy_sessions WHERE user_id = ?', [id]);
    }
    if (data.subscription === 'premium' && state?.subscription === 'premium') {
      runSql(
        'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, NULL, ?, 0, NULL, ?)',
        [makeId('bev'), id, state.subscriptionPlan || 'monthly', 'admin_grant', new Date().toISOString()]
      );
    }

    writeAuditLog(req.userId!, actor?.name || 'Admin', 'user.updated', id, JSON.stringify(data));
    const updated = queryOne<Record<string, unknown>>('SELECT * FROM academy_users WHERE id = ?', [id]);
    res.json({ user: updated ? mapAdminUserRow(updated) : null });
  });

  router.post('/api/admin/users/:id/points', requirePermission('points.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const rawAmount = Number(req.body?.amount);
    if (!Number.isFinite(rawAmount)) {
      res.status(400).json({ error: 'Enter a valid numeric point adjustment.' });
      return;
    }
    const amount = Math.round(rawAmount);
    const reason = String(req.body?.reason || 'Admin manual adjustment').trim().slice(0, 180) || 'Admin manual adjustment';
    if (!amount || Math.abs(amount) > 100000) {
      res.status(400).json({ error: 'Enter a non-zero point adjustment (up to ±100,000).' });
      return;
    }

    const result = runTransaction(() => {
      const u = queryOne<{ points_balance: number; points_earned: number; points_spent: number }>(
        'SELECT points_balance, points_earned, points_spent FROM academy_users WHERE id = ?',
        [id]
      );
      if (!u) return null;
      const prevBalance = Number(u.points_balance || 0);
      const nextBalance = Math.max(0, prevBalance + amount);
      const actualDelta = nextBalance - prevBalance;
      const nextEarned = actualDelta > 0 ? Number(u.points_earned || 0) + actualDelta : Number(u.points_earned || 0);
      const nextSpent = actualDelta < 0 ? Number(u.points_spent || 0) + Math.abs(actualDelta) : Number(u.points_spent || 0);
      const now = new Date().toISOString();
      runSql('UPDATE academy_users SET points_balance = ?, points_earned = ?, points_spent = ?, updated_at = ? WHERE id = ?', [
        nextBalance,
        nextEarned,
        nextSpent,
        now,
        id,
      ]);
      runSql(
        'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)',
        [makeId('ptx'), id, `adj_${Date.now()}`, actualDelta, nextBalance, 'adjust', reason, now]
      );
      return { nextBalance, actualDelta };
    });

    if (result === null) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(
      req.userId!,
      actor?.name || 'Admin',
      'user.points_adjusted',
      id,
      `${result.actualDelta > 0 ? '+' : ''}${result.actualDelta} pts (${reason})`
    );
    res.json({ ok: true, pointsBalance: result.nextBalance, summary: buildPointsSummaryForUser(id) });
  });

  router.post('/api/admin/users/:id/unlock-opening', requirePermission('users.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const openingId = String(req.body?.openingId || '');
    const action = req.body?.action === 'revoke' ? 'revoke' : 'grant';
    const opening = queryOne<{ name: string }>('SELECT name FROM openings WHERE id = ?', [openingId]);
    if (!opening) {
      res.status(404).json({ error: 'Opening not found.' });
      return;
    }
    const actor = getUserPermissions(req.userId!);
    if (action === 'revoke') {
      runSql('DELETE FROM user_opening_unlocks WHERE user_id = ? AND opening_id = ?', [id, openingId]);
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'user.opening_revoked', id, opening.name);
    } else {
      runSql(
        `INSERT INTO user_opening_unlocks (id, user_id, opening_id, unlock_source, points_spent, expires_at, unlocked_at)
         VALUES (?, ?, ?, 'admin_grant', 0, NULL, ?)
         ON CONFLICT(user_id, opening_id) DO UPDATE SET unlock_source = 'admin_grant', expires_at = NULL, unlocked_at = excluded.unlocked_at`,
        [makeId('unl'), id, openingId, new Date().toISOString()]
      );
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'user.opening_granted', id, opening.name);
    }
    res.json({ ok: true, summary: buildPointsSummaryForUser(id) });
  });

  router.post('/api/admin/users/bulk', requirePermission('users.manage'), (req: ExtensionAuthedRequest, res) => {
    const userIds = Array.isArray(req.body?.userIds) ? (req.body.userIds as string[]).filter(Boolean) : [];
    const action = String(req.body?.action || '');
    if (userIds.length === 0) {
      res.status(400).json({ error: 'Select at least one user.' });
      return;
    }
    const actor = getUserPermissions(req.userId!);
    let updated = 0;
    for (const id of userIds) {
      if (id === req.userId && (action === 'suspend' || action === 'ban')) continue;
      if (action === 'suspend' || action === 'ban' || action === 'activate') {
        const next = action === 'activate' ? 'active' : action === 'suspend' ? 'suspended' : 'banned';
        runSql('UPDATE academy_users SET status = ?, updated_at = ? WHERE id = ?', [next, new Date().toISOString(), id]);
        if (next !== 'active') runSql('DELETE FROM academy_sessions WHERE user_id = ?', [id]);
        updated++;
      } else if (action === 'grant_premium' || action === 'revoke_premium') {
        const st = loadUserState(id);
        const r = queryOne<{ role: string }>('SELECT role FROM academy_users WHERE id = ?', [id]);
        if (st && r) {
          st.subscription = action === 'grant_premium' ? 'premium' : 'free';
          st.subscriptionPlan = action === 'grant_premium' ? 'monthly' : null;
          saveUserStateToDb(id, st, r.role === 'admin' ? 'admin' : 'learner');
          updated++;
        }
      }
    }
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'users.bulk_action', `${updated} users`, action);
    res.json({ ok: true, updated });
  });

  router.delete('/api/admin/users/:id', requirePermission('users.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    if (id === req.userId) {
      res.status(400).json({ error: 'You cannot delete your own account.' });
      return;
    }
    const target = queryOne<{ role: string; email: string }>('SELECT role, email FROM academy_users WHERE id = ?', [id]);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.role === 'admin') {
      const adminCount = Number(queryOne<{ c: number }>("SELECT COUNT(*) as c FROM academy_users WHERE role = 'admin'")?.c || 0);
      if (adminCount <= 1) {
        res.status(400).json({ error: 'Cannot delete the last administrator account.' });
        return;
      }
    }
    runTransaction(() => {
      runSql('DELETE FROM academy_sessions WHERE user_id = ?', [id]);
      runSql('DELETE FROM point_transactions WHERE user_id = ?', [id]);
      runSql('DELETE FROM user_opening_unlocks WHERE user_id = ?', [id]);
      runSql('DELETE FROM academy_users WHERE id = ?', [id]);
    });
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'user.deleted', id, target.email);
    res.json({ ok: true });
  });

  // --- ADMIN: RBAC Roles ---
  router.get('/api/admin/roles', requirePermission('users.manage'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM rbac_roles ORDER BY is_system DESC, name ASC');
    const roles: RbacRole[] = rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description),
      permissions: JSON.parse(String(r.permissions_json || '[]')) as string[],
      isSystem: Boolean(r.is_system),
    }));
    res.json({ roles, allPermissions: ALL_PERMISSIONS });
  });

  router.post('/api/admin/roles', requirePermission('roles.manage'), (req: ExtensionAuthedRequest, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const description = String(req.body?.description || '').trim().slice(0, 180);
    const permissions = Array.isArray(req.body?.permissions)
      ? (req.body.permissions as string[]).filter((p) => ALL_PERMISSIONS.includes(p))
      : [];
    if (!name) {
      res.status(400).json({ error: 'Role name is required.' });
      return;
    }
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32) || makeId('role');
    if (queryOne('SELECT id FROM rbac_roles WHERE id = ?', [id])) {
      res.status(409).json({ error: 'A role with that ID already exists.' });
      return;
    }
    runSql('INSERT INTO rbac_roles (id, name, description, permissions_json, is_system) VALUES (?, ?, ?, ?, 0)', [
      id,
      name,
      description,
      JSON.stringify(permissions),
    ]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'role.created', id, name);
    res.status(201).json({ role: { id, name, description, permissions, isSystem: false } });
  });

  router.patch('/api/admin/roles/:id', requirePermission('roles.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    if (id === 'super_admin') {
      res.status(400).json({ error: 'Super Administrator permissions cannot be restricted.' });
      return;
    }
    const existing = queryOne<{ name: string }>('SELECT name FROM rbac_roles WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }
    const permissions = Array.isArray(req.body?.permissions)
      ? (req.body.permissions as string[]).filter((p) => ALL_PERMISSIONS.includes(p))
      : [];
    runSql('UPDATE rbac_roles SET permissions_json = ? WHERE id = ?', [JSON.stringify(permissions), id]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'role.updated', id, permissions.join(', '));
    res.json({ ok: true });
  });

  // --- ADMIN: Point Rules ---
  router.get('/api/admin/point-rules', requirePermission('points.manage'), (_req, res) => {
    const rows = queryAll('SELECT * FROM point_rules ORDER BY category ASC, id ASC');
    res.json({ rules: rows.map(mapPointRule) });
  });

  router.patch('/api/admin/point-rules/:id', requirePermission('points.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM point_rules WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Point rule not found.' });
      return;
    }
    const points = req.body?.points !== undefined ? Math.max(0, Math.min(10000, Math.round(Number(req.body.points)))) : Number(existing.points);
    const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : Boolean(existing.enabled);
    const repeatable = req.body?.repeatable !== undefined ? Boolean(req.body.repeatable) : Boolean(existing.repeatable);
    const label = req.body?.label ? String(req.body.label).trim().slice(0, 80) : String(existing.label);
    const now = new Date().toISOString();
    runSql('UPDATE point_rules SET label = ?, points = ?, repeatable = ?, enabled = ?, updated_at = ? WHERE id = ?', [
      label,
      points,
      repeatable ? 1 : 0,
      enabled ? 1 : 0,
      now,
      id,
    ]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'point_rule.updated', id, `${points} pts, enabled=${enabled}, repeatable=${repeatable}`);
    const updated = queryOne<Record<string, unknown>>('SELECT * FROM point_rules WHERE id = ?', [id]);
    res.json({ rule: mapPointRule(updated!) });
  });

  // --- ADMIN: Opening Progression & Access Configuration ---
  const openingConfigSchema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    summary: z.string().trim().min(6).max(500).optional(),
    category: z.string().trim().min(2).max(80).optional(),
    difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).optional(),
    requiredPoints: z.number().min(0).max(50000).optional(),
    premium: z.boolean().optional(),
    availableToAll: z.boolean().optional(),
    hiddenUntilUnlocked: z.boolean().optional(),
    allowPreview: z.boolean().optional(),
    prerequisiteOpeningId: z.string().max(80).nullable().optional(),
    promoTag: z.string().max(40).nullable().optional(),
    accessDurationDays: z.number().min(1).max(3650).nullable().optional(),
    coursePriceCents: z.number().min(0).max(500000).nullable().optional(),
    published: z.boolean().optional(),
  });

  router.patch('/api/admin/openings/:id/config', requirePermission('openings.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const parsed = openingConfigSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid opening configuration.' });
      return;
    }
    const row = queryOne<{ payload_json: string }>('SELECT payload_json FROM openings WHERE id = ?', [id]);
    if (!row) {
      res.status(404).json({ error: 'Opening not found.' });
      return;
    }
    const op = JSON.parse(row.payload_json) as Opening;
    const d = parsed.data;
    if (d.name !== undefined) op.name = d.name;
    if (d.summary !== undefined) op.summary = d.summary;
    if (d.category !== undefined) op.category = d.category;
    if (d.difficulty !== undefined) op.difficulty = d.difficulty;
    if (d.requiredPoints !== undefined) op.requiredPoints = Math.round(d.requiredPoints);
    if (d.premium !== undefined) op.premium = d.premium;
    if (d.availableToAll !== undefined) op.availableToAll = d.availableToAll;
    if (d.hiddenUntilUnlocked !== undefined) op.hiddenUntilUnlocked = d.hiddenUntilUnlocked;
    if (d.allowPreview !== undefined) op.allowPreview = d.allowPreview;
    if (d.prerequisiteOpeningId !== undefined) op.prerequisiteOpeningId = d.prerequisiteOpeningId || null;
    if (d.promoTag !== undefined) op.promoTag = d.promoTag || null;
    if (d.accessDurationDays !== undefined) op.accessDurationDays = d.accessDurationDays;
    if (d.coursePriceCents !== undefined) op.coursePriceCents = d.coursePriceCents;
    if (d.published !== undefined) {
      if (d.published) {
        for (const v of op.variations) {
          const check = validateMoves(v.moves.map((m) => m.san));
          if (!check.valid) {
            res.status(400).json({ error: `Cannot publish "${op.name}" — ${v.name}: ${check.error}` });
            return;
          }
        }
      }
      op.published = d.published;
    }
    runSql('UPDATE openings SET name = ?, difficulty = ?, published = ?, payload_json = ?, updated_at = ? WHERE id = ?', [
      op.name,
      op.difficulty,
      op.published ? 1 : 0,
      JSON.stringify(op),
      new Date().toISOString(),
      id,
    ]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'opening.configured', id, `${op.name} (${op.requiredPoints ?? 0} pts, premium=${Boolean(op.premium)})`);
    res.json({ opening: op });
  });

  // --- ADMIN: Tutorials CMS ---
  const tutorialSchema = z.object({
    title: z.string().trim().min(3).max(120),
    category: z.string().trim().min(2).max(60).default('Foundations'),
    difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
    orderIndex: z.number().int().min(1).max(999).default(1),
    durationMinutes: z.number().int().min(1).max(120).default(6),
    fen: z.string().trim().min(10).max(120).default('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'),
    contentMd: z.string().trim().min(10).max(4000),
    quizQuestion: z.string().trim().min(5).max(300),
    quizOptions: z.array(z.string().trim().min(1).max(160)).min(2).max(6),
    quizAnswer: z.string().trim().min(1).max(160),
    prerequisiteId: z.string().max(80).nullable().optional(),
    published: z.boolean().default(false),
    scheduledAt: z.string().max(40).nullable().optional(),
    rewardPoints: z.number().int().min(0).max(5000).default(100),
  });

  router.get('/api/admin/tutorials', requirePermission('tutorials.manage'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM tutorials ORDER BY order_index ASC, title ASC');
    res.json({ tutorials: rows.map(mapTutorial) });
  });

  router.post('/api/admin/tutorials', requirePermission('tutorials.manage'), (req: ExtensionAuthedRequest, res) => {
    const parsed = tutorialSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Check all tutorial fields and quiz options.' });
      return;
    }
    const d = parsed.data;
    const id = makeId('tut');
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO tutorials (id, title, category, difficulty, order_index, duration_minutes, fen, content_md, quiz_question, quiz_options_json, quiz_answer, prerequisite_id, published, scheduled_at, reward_points, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, d.title, d.category, d.difficulty, d.orderIndex, d.durationMinutes, d.fen, d.contentMd, d.quizQuestion, JSON.stringify(d.quizOptions), d.quizAnswer, d.prerequisiteId || null, d.published ? 1 : 0, d.scheduledAt || null, d.rewardPoints, now]
    );
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'tutorial.created', id, d.title);
    const row = queryOne<Record<string, unknown>>('SELECT * FROM tutorials WHERE id = ?', [id]);
    res.status(201).json({ tutorial: mapTutorial(row!) });
  });

  router.patch('/api/admin/tutorials/:id', requirePermission('tutorials.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM tutorials WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Tutorial not found.' });
      return;
    }
    const cur = mapTutorial(existing);
    const merged = tutorialSchema.safeParse({
      ...cur,
      ...req.body,
    });
    if (!merged.success) {
      res.status(400).json({ error: 'Invalid tutorial update fields.' });
      return;
    }
    const d = merged.data;
    const now = new Date().toISOString();
    runSql(
      `UPDATE tutorials SET title = ?, category = ?, difficulty = ?, order_index = ?, duration_minutes = ?, fen = ?, content_md = ?, quiz_question = ?, quiz_options_json = ?, quiz_answer = ?, prerequisite_id = ?, published = ?, scheduled_at = ?, reward_points = ?, updated_at = ? WHERE id = ?`,
      [d.title, d.category, d.difficulty, d.orderIndex, d.durationMinutes, d.fen, d.contentMd, d.quizQuestion, JSON.stringify(d.quizOptions), d.quizAnswer, d.prerequisiteId || null, d.published ? 1 : 0, d.scheduledAt || null, d.rewardPoints, now, id]
    );
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'tutorial.updated', id, d.title);
    const row = queryOne<Record<string, unknown>>('SELECT * FROM tutorials WHERE id = ?', [id]);
    res.json({ tutorial: mapTutorial(row!) });
  });

  router.post('/api/admin/tutorials/:id/duplicate', requirePermission('tutorials.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM tutorials WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Tutorial not found.' });
      return;
    }
    const cur = mapTutorial(existing);
    const copyId = makeId('tut');
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO tutorials (id, title, category, difficulty, order_index, duration_minutes, fen, content_md, quiz_question, quiz_options_json, quiz_answer, prerequisite_id, published, scheduled_at, reward_points, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      [copyId, `${cur.title} (Copy)`, cur.category, cur.difficulty, cur.orderIndex + 1, cur.durationMinutes, cur.fen, cur.contentMd, cur.quizQuestion, JSON.stringify(cur.quizOptions), cur.quizAnswer, cur.prerequisiteId, cur.rewardPoints, now]
    );
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'tutorial.duplicated', copyId, `From ${id}`);
    const row = queryOne<Record<string, unknown>>('SELECT * FROM tutorials WHERE id = ?', [copyId]);
    res.status(201).json({ tutorial: mapTutorial(row!) });
  });

  router.delete('/api/admin/tutorials/:id', requirePermission('tutorials.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM tutorials WHERE id = ?', [id]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'tutorial.deleted', id, 'Removed tutorial');
    res.json({ ok: true });
  });

  // --- ADMIN: Platform Settings (AI Coach, Engine, Onboarding) ---
  router.get('/api/admin/settings', requirePermission('dashboard.view'), (_req, res) => {
    res.json({
      aiCoach: getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS),
      engine: getSetting<EngineSettings>('engine', DEFAULT_ENGINE_SETTINGS),
      onboarding: getSetting<OnboardingSettings>('onboarding', DEFAULT_ONBOARDING_SETTINGS),
      aiCoachKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  router.put('/api/admin/settings/:section', requirePermission('ai.manage'), (req: ExtensionAuthedRequest, res) => {
    const section = String(req.params.section);
    if (!['ai_coach', 'engine', 'onboarding'].includes(section)) {
      res.status(400).json({ error: 'Unknown settings section.' });
      return;
    }
    const actor = getUserPermissions(req.userId!);
    if (section === 'ai_coach') {
      const cur = getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS);
      const next: AiCoachSettings = {
        enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : cur.enabled,
        personality: ['encouraging', 'concise_gm', 'socratic'].includes(req.body?.personality) ? req.body.personality : cur.personality,
        explanationStyle: ['beginner', 'balanced', 'advanced'].includes(req.body?.explanationStyle) ? req.body.explanationStyle : cur.explanationStyle,
        freeDailyLimit: Math.max(0, Math.min(500, Math.round(Number(req.body?.freeDailyLimit ?? cur.freeDailyLimit)))),
        premiumDailyLimit: Math.max(0, Math.min(2000, Math.round(Number(req.body?.premiumDailyLimit ?? cur.premiumDailyLimit)))),
        hintsEnabled: req.body?.hintsEnabled !== undefined ? Boolean(req.body.hintsEnabled) : cur.hintsEnabled,
        fallbackMessage: String(req.body?.fallbackMessage ?? cur.fallbackMessage).slice(0, 400),
      };
      setSetting('ai_coach', next);
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'settings.ai_coach', 'ai_coach', `enabled=${next.enabled}, style=${next.explanationStyle}`);
      res.json({ aiCoach: next });
      return;
    }
    if (section === 'engine') {
      const cur = getSetting<EngineSettings>('engine', DEFAULT_ENGINE_SETTINGS);
      const next: EngineSettings = {
        enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : cur.enabled,
        maxDifficulty: ['beginner', 'easy', 'intermediate', 'advanced', 'expert'].includes(req.body?.maxDifficulty) ? req.body.maxDifficulty : cur.maxDifficulty,
        beginnerAssist: req.body?.beginnerAssist !== undefined ? Boolean(req.body.beginnerAssist) : cur.beginnerAssist,
        allowedTimeControls: Array.isArray(req.body?.allowedTimeControls) ? req.body.allowedTimeControls : cur.allowedTimeControls,
      };
      setSetting('engine', next);
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'settings.engine', 'engine', `max=${next.maxDifficulty}`);
      res.json({ engine: next });
      return;
    }
    const cur = getSetting<OnboardingSettings>('onboarding', DEFAULT_ONBOARDING_SETTINGS);
    const next: OnboardingSettings = {
      enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : cur.enabled,
      welcomeTitle: String(req.body?.welcomeTitle ?? cur.welcomeTitle).slice(0, 120),
      welcomeSubtitle: String(req.body?.welcomeSubtitle ?? cur.welcomeSubtitle).slice(0, 240),
      allowSkip: req.body?.allowSkip !== undefined ? Boolean(req.body.allowSkip) : cur.allowSkip,
      requiredTutorialIds: Array.isArray(req.body?.requiredTutorialIds) ? req.body.requiredTutorialIds : cur.requiredTutorialIds,
      skillLevels: Array.isArray(req.body?.skillLevels) ? req.body.skillLevels : cur.skillLevels,
    };
    setSetting('onboarding', next);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'settings.onboarding', 'onboarding', next.welcomeTitle);
    res.json({ onboarding: next });
  });

  // Live Gemini test endpoint (server-side only, never exposes API key)
  router.post('/api/admin/ai-coach/test', requirePermission('ai.manage'), async (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({ ok: false, error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }
    const cfg = getSetting<AiCoachSettings>('ai_coach', DEFAULT_AI_SETTINGS);
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `Personality: ${cfg.personality}. Style: ${cfg.explanationStyle}. Reply in one crisp sentence.`,
        input: 'Briefly explain the main idea behind 1.e4 e5 2.Nf3 Nc6 3.Bc4 (Italian Game).',
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const sample = interaction.output_text?.trim();
      if (!sample) {
        res.status(502).json({ ok: false, error: 'Empty response from AI Coach.' });
        return;
      }
      res.json({ ok: true, sample });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'AI Coach test failed.' });
    }
  });

  // --- ADMIN: Billing, Plans & Coupons ---
  router.get('/api/admin/billing', requirePermission('billing.manage'), (_req, res) => {
    const plans: SubscriptionPlanDef[] = queryAll<Record<string, unknown>>('SELECT * FROM subscription_plans ORDER BY price_cents ASC').map((p) => ({
      id: String(p.id),
      name: String(p.name),
      interval: p.interval as SubscriptionPlanDef['interval'],
      priceCents: Number(p.price_cents || 0),
      trialDays: Number(p.trial_days || 0),
      features: JSON.parse(String(p.features_json || '[]')) as string[],
      active: Boolean(p.active),
      updatedAt: String(p.updated_at || ''),
    }));
    const coupons: CouponDef[] = queryAll<Record<string, unknown>>('SELECT * FROM coupons ORDER BY created_at DESC').map((c) => ({
      code: String(c.code),
      discountPct: Number(c.discount_pct || 0),
      maxUses: Number(c.max_uses || 100),
      usedCount: Number(c.used_count || 0),
      expiresAt: c.expires_at ? String(c.expires_at) : null,
      active: Boolean(c.active),
      createdAt: String(c.created_at || ''),
    }));
    res.json({ plans, coupons });
  });

  router.patch('/api/admin/plans/:id', requirePermission('billing.manage'), (req: ExtensionAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM subscription_plans WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const name = req.body?.name ? String(req.body.name).trim().slice(0, 60) : String(existing.name);
    const priceCents = req.body?.priceCents !== undefined ? Math.max(0, Math.round(Number(req.body.priceCents))) : Number(existing.price_cents);
    const trialDays = req.body?.trialDays !== undefined ? Math.max(0, Math.min(90, Math.round(Number(req.body.trialDays)))) : Number(existing.trial_days);
    const features = Array.isArray(req.body?.features) ? req.body.features : JSON.parse(String(existing.features_json || '[]'));
    const active = req.body?.active !== undefined ? Boolean(req.body.active) : Boolean(existing.active);
    const now = new Date().toISOString();
    runSql('UPDATE subscription_plans SET name = ?, price_cents = ?, trial_days = ?, features_json = ?, active = ?, updated_at = ? WHERE id = ?', [
      name,
      priceCents,
      trialDays,
      JSON.stringify(features),
      active ? 1 : 0,
      now,
      id,
    ]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'plan.updated', id, `${name} ($${(priceCents / 100).toFixed(2)}, ${trialDays}d trial)`);
    res.json({ ok: true });
  });

  router.post('/api/admin/coupons', requirePermission('billing.manage'), (req: ExtensionAuthedRequest, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
    const discountPct = Math.max(1, Math.min(100, Math.round(Number(req.body?.discountPct || 0))));
    const maxUses = Math.max(1, Math.min(100000, Math.round(Number(req.body?.maxUses || 100))));
    const expiresAt = req.body?.expiresAt ? String(req.body.expiresAt) : null;
    if (!code) {
      res.status(400).json({ error: 'Enter a valid alphanumeric coupon code.' });
      return;
    }
    if (queryOne('SELECT code FROM coupons WHERE code = ?', [code])) {
      res.status(409).json({ error: 'Coupon code already exists.' });
      return;
    }
    const now = new Date().toISOString();
    runSql('INSERT INTO coupons (code, discount_pct, max_uses, used_count, expires_at, active, created_at) VALUES (?, ?, ?, 0, ?, 1, ?)', [
      code,
      discountPct,
      maxUses,
      expiresAt,
      now,
    ]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'coupon.created', code, `${discountPct}% off (max ${maxUses})`);
    res.status(201).json({ coupon: { code, discountPct, maxUses, usedCount: 0, expiresAt, active: true, createdAt: now } });
  });

  router.patch('/api/admin/coupons/:code', requirePermission('billing.manage'), (req: ExtensionAuthedRequest, res) => {
    const code = String(req.params.code).toUpperCase();
    const active = Boolean(req.body?.active);
    runSql('UPDATE coupons SET active = ? WHERE UPPER(code) = ?', [active ? 1 : 0, code]);
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'coupon.updated', code, `active=${active}`);
    res.json({ ok: true });
  });

  router.post('/api/admin/billing/events', requirePermission('billing.manage'), (req: ExtensionAuthedRequest, res) => {
    const userId = String(req.body?.userId || '').trim();
    const eventType = String(req.body?.eventType || '');
    const amountCents = Math.max(0, Math.round(Number(req.body?.amountCents || 0)));
    const planId = req.body?.planId ? String(req.body.planId) : null;
    const openingId = req.body?.openingId ? String(req.body.openingId) : null;
    const referralCode = req.body?.referralCode ? String(req.body.referralCode).toUpperCase() : null;
    const allowed = ['subscription_new', 'trial_started', 'trial_converted', 'renewal', 'course_purchase', 'cancellation', 'payment_failed'];
    if (!userId || !allowed.includes(eventType)) {
      res.status(400).json({ error: 'Provide a valid user and billing event type.' });
      return;
    }
    const id = makeId('bev');
    runSql(
      'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, userId, planId, openingId, eventType, amountCents, referralCode, new Date().toISOString()]
    );
    const actor = getUserPermissions(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'billing.event_logged', id, `${eventType} $${(amountCents / 100).toFixed(2)}`);
    res.status(201).json({ ok: true, id });
  });

  // --- ADMIN: Audit Log ---
  router.get('/api/admin/audit-log', requirePermission('audit.view'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT 100');
    const entries: AuditLogEntry[] = rows.map((r) => ({
      id: String(r.id),
      actorId: String(r.actor_id),
      actorName: String(r.actor_name),
      action: String(r.action),
      target: String(r.target),
      details: String(r.details),
      createdAt: String(r.created_at),
    }));
    res.json({ entries });
  });

  return router;
}
