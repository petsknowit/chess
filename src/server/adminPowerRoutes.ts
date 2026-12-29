import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  getDb,
  persistDb,
  queryAll,
  queryOne,
  runSql,
  runTransaction,
  writeAuditLog,
} from './chessDb.ts';
import { makeId } from './auth.ts';
import type { AcademyUser, SubscriptionPlanDef } from '../chess/types.ts';

interface PowerAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface PowerRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, user: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
}

const INSPECTABLE_TABLES = new Set([
  'academy_users',
  'subscription_plans',
  'plan_price_history',
  'checkout_sessions',
  'billing_events',
  'coupons',
  'discount_codes',
  'feature_flags',
  'support_tickets',
  'admin_webhooks',
  'openings',
  'tutorials',
  'chess_puzzles',
  'game_library',
  'studio_lessons',
  'admin_audit_log',
  'admin_login_events',
  'academy_sessions',
  'point_transactions',
  'user_opening_unlocks',
  'refund_records',
]);

const MASKED_COLUMNS = new Set([
  'password_hash',
  'token',
  'token_hash',
  'session_token',
  'secret',
  'api_key',
]);

const CORE_PLAN_IDS = new Set(['free', 'monthly', 'annual']);

function getActor(userId: string): { roleId: string; permissions: string[]; name: string; email: string } | null {
  const row = queryOne<{ role: string; rbac_role: string; name: string; email: string }>(
    'SELECT role, rbac_role, name, email FROM academy_users WHERE id = ?',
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
  return { roleId: effectiveRoleId, permissions, name: row.name, email: row.email };
}

function isSafeWebhookUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      return false;
    }
    if (/^127\./.test(host)) return false;
    if (/^10\./.test(host)) return false;
    if (/^169\.254\./.test(host)) return false;
    if (/^192\.168\./.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const keys = Object.keys(rows[0]);
  const header = keys.map(csvCell).join(',');
  const lines = rows.map((r) => keys.map((k) => csvCell(r[k])).join(','));
  return [header, ...lines].join('\n');
}

function mapPlanRow(p: Record<string, unknown>): SubscriptionPlanDef {
  let features: string[] = [];
  try {
    features = JSON.parse(String(p.features_json || '[]')) as string[];
  } catch {
    features = [];
  }
  return {
    id: String(p.id),
    name: String(p.name),
    interval: p.interval as SubscriptionPlanDef['interval'],
    priceCents: Number(p.price_cents || 0),
    trialDays: Number(p.trial_days || 0),
    features,
    active: Boolean(p.active),
    updatedAt: String(p.updated_at || ''),
  };
}

const updatePlanSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  interval: z.enum(['free', 'monthly', 'annual', 'lifetime']).optional(),
  priceCents: z.number().int().min(0).max(999900).optional(),
  trialDays: z.number().int().min(0).max(365).optional(),
  features: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  active: z.boolean().optional(),
  note: z.string().trim().max(240).optional(),
});

const createPlanSchema = z.object({
  id: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{2,32}$/),
  name: z.string().trim().min(2).max(60),
  interval: z.enum(['free', 'monthly', 'annual', 'lifetime']),
  priceCents: z.number().int().min(0).max(999900),
  trialDays: z.number().int().min(0).max(365).default(0),
  features: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  active: z.boolean().default(true),
});

const overrideSubSchema = z.object({
  plan: z.enum(['free', 'monthly', 'annual']),
  grantDays: z.number().int().min(1).max(3650).optional(),
  note: z.string().trim().max(200).optional(),
});

const createFlagSchema = z.object({
  key: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{2,48}$/),
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).default(''),
  category: z.enum(['general', 'learning', 'billing', 'growth', 'ai', 'social', 'security']).default('general'),
  enabled: z.boolean().default(true),
  rolloutPct: z.number().int().min(0).max(100).default(100),
  audience: z.enum(['all', 'guests', 'free', 'premium', 'admins']).default('all'),
});

const updateFlagSchema = z.object({
  label: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(240).optional(),
  category: z.enum(['general', 'learning', 'billing', 'growth', 'ai', 'social', 'security']).optional(),
  enabled: z.boolean().optional(),
  rolloutPct: z.number().int().min(0).max(100).optional(),
  audience: z.enum(['all', 'guests', 'free', 'premium', 'admins']).optional(),
});

const publicTicketSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  category: z.enum(['general', 'billing', 'bug', 'feature', 'account', 'content']).default('general'),
  message: z.string().trim().min(10).max(2000),
});

const adminCreateTicketSchema = publicTicketSchema.extend({
  userEmail: z.string().trim().email().max(120),
  userName: z.string().trim().min(1).max(80).default('Member'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
});

const updateTicketSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  assignedTo: z.string().trim().max(80).nullable().optional(),
  adminNotes: z.string().trim().max(2000).optional(),
  replyText: z.string().trim().min(1).max(2000).optional(),
});

const bulkGrantSchema = z.object({
  cohort: z.enum(['all', 'free', 'premium', 'inactive_30d']),
  grantType: z.enum(['xp', 'points', 'trial_days']),
  amount: z.number().int().min(1).max(50000),
  reason: z.string().trim().min(3).max(160),
});

const webhookSchema = z.object({
  name: z.string().trim().min(2).max(60),
  url: z.string().trim().url().max(300),
  events: z.array(z.string().trim().min(2).max(64)).min(1).max(20),
  active: z.boolean().default(true),
});

export function createAdminPowerRouter(deps: PowerRouterDeps): Router {
  const router = Router();
  const { requireAuth, loadUserState, saveUserStateToDb } = deps;

  const requirePerm = (perm: string) => [
    requireAuth,
    (req: PowerAuthedRequest, res: Response, next: NextFunction) => {
      if (!req.userId) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const actor = getActor(req.userId);
      if (!actor) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (actor.permissions.includes('*') || actor.permissions.includes(perm)) {
        next();
        return;
      }
      res.status(403).json({ error: `Missing permission: ${perm}` });
    },
  ];

  // --- Public live feature flags (boolean map only) ---
  router.get('/api/config/features', (_req, res) => {
    const rows = queryAll<{ key: string; enabled: number; rollout_pct: number }>(
      'SELECT key, enabled, rollout_pct FROM feature_flags'
    );
    const flags: Record<string, boolean> = {};
    for (const r of rows) {
      flags[r.key] = Boolean(r.enabled) && Number(r.rollout_pct ?? 100) > 0;
    }
    res.json({ flags });
  });

  // =========================================================================
  // 1. DEDICATED SUBSCRIPTION PRICING & SUBSCRIBER MANAGEMENT
  // =========================================================================
  router.get('/api/admin/pricing/overview', ...requirePerm('billing.manage'), (_req, res) => {
    const planRows = queryAll<Record<string, unknown>>(
      'SELECT * FROM subscription_plans ORDER BY price_cents ASC'
    );
    const plans = planRows.map(mapPlanRow);
    const monthlyPlan = plans.find((p) => p.id === 'monthly') || plans.find((p) => p.interval === 'monthly');
    const annualPlan = plans.find((p) => p.id === 'annual') || plans.find((p) => p.interval === 'annual');
    const monthlyCents = monthlyPlan?.priceCents ?? 499;
    const annualCents = annualPlan?.priceCents ?? 3999;

    const userRows = queryAll<{
      id: string;
      name: string;
      email: string;
      role: string;
      state_json: string;
      created_at: string;
      updated_at: string;
    }>('SELECT id, name, email, role, state_json, created_at, updated_at FROM academy_users ORDER BY updated_at DESC');

    let freeCount = 0;
    let monthlyCount = 0;
    let annualCount = 0;
    const subscribers: {
      id: string;
      name: string;
      email: string;
      subscription: string;
      planId: string;
      endsAt: string | null;
      xp: number;
      updatedAt: string;
    }[] = [];

    for (const u of userRows) {
      let parsed: Partial<AcademyUser> = {};
      try {
        parsed = JSON.parse(u.state_json || '{}') as Partial<AcademyUser>;
      } catch {
        parsed = {};
      }
      const isPro = parsed.subscription === 'premium';
      const planId = isPro ? String(parsed.subscriptionPlan || 'monthly') : 'free';
      if (!isPro) freeCount += 1;
      else if (planId === 'annual') annualCount += 1;
      else monthlyCount += 1;

      subscribers.push({
        id: u.id,
        name: u.name,
        email: u.email,
        subscription: isPro ? 'premium' : 'free',
        planId,
        endsAt: parsed.subscriptionEndsAt ? String(parsed.subscriptionEndsAt) : null,
        xp: Number(parsed.xp || 0),
        updatedAt: u.updated_at,
      });
    }

    const projectedMrrCents =
      monthlyCount * monthlyCents + Math.round((annualCount * annualCents) / 12);
    const projectedArrCents = projectedMrrCents * 12;

    const priceHistory = queryAll<Record<string, unknown>>(
      'SELECT * FROM plan_price_history ORDER BY changed_at DESC LIMIT 50'
    );
    const receipts = queryAll<Record<string, unknown>>(
      `SELECT cs.id, cs.user_id, cs.plan_id, cs.provider, cs.amount_cents, cs.original_amount_cents,
              cs.discount_cents, cs.coupon_code, cs.billing_email, cs.status, cs.created_at, cs.completed_at,
              u.name as user_name
       FROM checkout_sessions cs
       LEFT JOIN academy_users u ON u.id = cs.user_id
       ORDER BY cs.created_at DESC
       LIMIT 50`
    );

    const stripeConfigured = Boolean((process.env['STRIPE_SECRET_KEY'] || '').trim().length > 10);

    res.json({
      mode: stripeConfigured ? 'stripe' : 'sandbox',
      plans,
      stats: {
        totalUsers: userRows.length,
        freeCount,
        monthlyCount,
        annualCount,
        proCount: monthlyCount + annualCount,
        mrrCents: projectedMrrCents,
        arrCents: projectedArrCents,
      },
      priceHistory,
      subscribers: subscribers.slice(0, 150),
      receipts,
    });
  });

  router.put('/api/admin/pricing/plans/:id', ...requirePerm('billing.manage'), (req: PowerAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>(
      'SELECT * FROM subscription_plans WHERE id = ?',
      [id]
    );
    if (!existing) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const parsed = updatePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan fields.', details: parsed.error.flatten() });
      return;
    }
    const actor = getActor(req.userId!);
    const name = parsed.data.name ?? String(existing.name);
    const interval = parsed.data.interval ?? String(existing.interval);
    const oldPriceCents = Number(existing.price_cents || 0);
    const priceCents = parsed.data.priceCents ?? oldPriceCents;
    const oldTrialDays = Number(existing.trial_days || 0);
    const trialDays = parsed.data.trialDays ?? oldTrialDays;
    const features =
      parsed.data.features ??
      (JSON.parse(String(existing.features_json || '[]')) as string[]);
    const active =
      parsed.data.active !== undefined ? (parsed.data.active ? 1 : 0) : Number(existing.active || 0);
    const now = new Date().toISOString();

    runTransaction(() => {
      runSql(
        'UPDATE subscription_plans SET name = ?, interval = ?, price_cents = ?, trial_days = ?, features_json = ?, active = ?, updated_at = ? WHERE id = ?',
        [name, interval, priceCents, trialDays, JSON.stringify(features), active, now, id]
      );
      if (priceCents !== oldPriceCents || trialDays !== oldTrialDays) {
        runSql(
          'INSERT INTO plan_price_history (id, plan_id, old_price_cents, new_price_cents, old_trial_days, new_trial_days, changed_by, note, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            makeId('ph'),
            id,
            oldPriceCents,
            priceCents,
            oldTrialDays,
            trialDays,
            actor?.name || actor?.email || 'Admin',
            parsed.data.note || null,
            now,
          ]
        );
      }
    });
    persistDb();

    writeAuditLog(
      req.userId!,
      actor?.name || 'Admin',
      'plan.pricing_updated',
      id,
      `${name}: $${(oldPriceCents / 100).toFixed(2)} -> $${(priceCents / 100).toFixed(2)} (${trialDays}d trial, active=${Boolean(active)})`
    );

    const updated = queryOne<Record<string, unknown>>(
      'SELECT * FROM subscription_plans WHERE id = ?',
      [id]
    );
    res.json({ plan: updated ? mapPlanRow(updated) : null });
  });

  router.post('/api/admin/pricing/plans', ...requirePerm('billing.manage'), (req: PowerAuthedRequest, res) => {
    const parsed = createPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid plan ID (lowercase letters, numbers, -/_), name, and price.' });
      return;
    }
    const { id, name, interval, priceCents, trialDays, features, active } = parsed.data;
    if (queryOne('SELECT id FROM subscription_plans WHERE id = ?', [id])) {
      res.status(409).json({ error: 'A plan with that ID already exists.' });
      return;
    }
    const now = new Date().toISOString();
    const actor = getActor(req.userId!);
    runSql(
      'INSERT INTO subscription_plans (id, name, interval, price_cents, trial_days, features_json, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, name, interval, priceCents, trialDays, JSON.stringify(features), active ? 1 : 0, now]
    );
    runSql(
      'INSERT INTO plan_price_history (id, plan_id, old_price_cents, new_price_cents, old_trial_days, new_trial_days, changed_by, note, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [makeId('ph'), id, 0, priceCents, 0, trialDays, actor?.name || 'Admin', 'Initial tier created', now]
    );
    persistDb();
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'plan.created', id, `${name} ($${(priceCents / 100).toFixed(2)}/${interval})`);
    res.status(201).json({ plan: { id, name, interval, priceCents, trialDays, features, active, updatedAt: now } });
  });

  router.delete('/api/admin/pricing/plans/:id', ...requirePerm('billing.manage'), (req: PowerAuthedRequest, res) => {
    const id = String(req.params.id);
    if (CORE_PLAN_IDS.has(id)) {
      res.status(400).json({ error: 'Core plans (free, monthly, annual) cannot be deleted — pause or edit their price instead.' });
      return;
    }
    if (!queryOne('SELECT id FROM subscription_plans WHERE id = ?', [id])) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    runSql('DELETE FROM subscription_plans WHERE id = ?', [id]);
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'plan.deleted', id, 'Removed custom subscription tier');
    res.json({ ok: true });
  });

  router.post(
    '/api/admin/pricing/subscribers/:userId/override',
    ...requirePerm('billing.manage'),
    (req: PowerAuthedRequest, res) => {
      const targetUserId = String(req.params.userId);
      const parsed = overrideSubSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subscription override payload.' });
        return;
      }
      const userRow = queryOne<{ role: 'learner' | 'admin' }>(
        'SELECT role FROM academy_users WHERE id = ?',
        [targetUserId]
      );
      const targetState = loadUserState(targetUserId);
      if (!userRow || !targetState) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const now = new Date();
      let endsAt: string | null = null;
      if (parsed.data.plan === 'free') {
        endsAt = null;
      } else if (parsed.data.grantDays) {
        const base =
          targetState.subscriptionEndsAt && new Date(targetState.subscriptionEndsAt) > now
            ? new Date(targetState.subscriptionEndsAt)
            : now;
        endsAt = new Date(base.getTime() + parsed.data.grantDays * 86_400_000).toISOString();
      } else {
        const days = parsed.data.plan === 'annual' ? 365 : 30;
        endsAt = new Date(now.getTime() + days * 86_400_000).toISOString();
      }

      const nextState: AcademyUser = {
        ...targetState,
        subscription: parsed.data.plan === 'free' ? 'free' : 'premium',
        subscriptionPlan: parsed.data.plan === 'free' ? null : parsed.data.plan,
        subscriptionEndsAt: endsAt,
      };
      saveUserStateToDb(targetUserId, nextState, userRow.role);

      runSql(
        'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, NULL, ?, 0, NULL, ?)',
        [
          makeId('bev'),
          targetUserId,
          parsed.data.plan,
          parsed.data.plan === 'free' ? 'cancellation' : 'admin_grant',
          now.toISOString(),
        ]
      );
      persistDb();
      const actor = getActor(req.userId!);
      writeAuditLog(
        req.userId!,
        actor?.name || 'Admin',
        'subscription.override',
        targetUserId,
        `plan=${parsed.data.plan}${parsed.data.grantDays ? `, +${parsed.data.grantDays}d` : ''}${parsed.data.note ? ` · ${parsed.data.note}` : ''}`
      );
      res.json({ ok: true, subscription: nextState.subscription, planId: nextState.subscriptionPlan, endsAt: nextState.subscriptionEndsAt || null });
    }
  );

  // =========================================================================
  // 2. FEATURE FLAGS & ROLLOUT CONTROLS
  // =========================================================================
  router.get('/api/admin/feature-flags', ...requirePerm('settings.manage'), (_req, res) => {
    const flags = queryAll<Record<string, unknown>>(
      'SELECT * FROM feature_flags ORDER BY category ASC, key ASC'
    ).map((r) => ({
      key: String(r.key),
      label: String(r.label),
      description: String(r.description || ''),
      category: String(r.category || 'general'),
      enabled: Boolean(r.enabled),
      rolloutPct: Number(r.rollout_pct ?? 100),
      audience: String(r.audience || 'all'),
      updatedBy: r.updated_by ? String(r.updated_by) : null,
      updatedAt: String(r.updated_at || ''),
    }));
    res.json({ flags });
  });

  router.post('/api/admin/feature-flags', ...requirePerm('settings.manage'), (req: PowerAuthedRequest, res) => {
    const parsed = createFlagSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Use a lowercase snake_case key (2-48 chars) and valid fields.' });
      return;
    }
    const { key, label, description, category, enabled, rolloutPct, audience } = parsed.data;
    if (queryOne('SELECT key FROM feature_flags WHERE key = ?', [key])) {
      res.status(409).json({ error: 'Feature flag key already exists.' });
      return;
    }
    const now = new Date().toISOString();
    const actor = getActor(req.userId!);
    runSql(
      'INSERT INTO feature_flags (key, label, description, category, enabled, rollout_pct, audience, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [key, label, description, category, enabled ? 1 : 0, rolloutPct, audience, actor?.name || 'Admin', now]
    );
    persistDb();
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'feature_flag.created', key, `${label} (${enabled ? 'ON' : 'OFF'}, ${rolloutPct}%)`);
    res.status(201).json({ flag: { key, label, description, category, enabled, rolloutPct, audience, updatedBy: actor?.name || 'Admin', updatedAt: now } });
  });

  router.patch('/api/admin/feature-flags/:key', ...requirePerm('settings.manage'), (req: PowerAuthedRequest, res) => {
    const key = String(req.params.key);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM feature_flags WHERE key = ?', [key]);
    if (!existing) {
      res.status(404).json({ error: 'Feature flag not found.' });
      return;
    }
    const parsed = updateFlagSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid feature flag update.' });
      return;
    }
    const actor = getActor(req.userId!);
    const label = parsed.data.label ?? String(existing.label);
    const description = parsed.data.description ?? String(existing.description || '');
    const category = parsed.data.category ?? String(existing.category || 'general');
    const enabled = parsed.data.enabled !== undefined ? (parsed.data.enabled ? 1 : 0) : Number(existing.enabled);
    const rolloutPct = parsed.data.rolloutPct ?? Number(existing.rollout_pct ?? 100);
    const audience = parsed.data.audience ?? String(existing.audience || 'all');
    const now = new Date().toISOString();

    runSql(
      'UPDATE feature_flags SET label = ?, description = ?, category = ?, enabled = ?, rollout_pct = ?, audience = ?, updated_by = ?, updated_at = ? WHERE key = ?',
      [label, description, category, enabled, rolloutPct, audience, actor?.name || 'Admin', now, key]
    );
    persistDb();
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'feature_flag.updated', key, `enabled=${Boolean(enabled)}, rollout=${rolloutPct}%, audience=${audience}`);
    res.json({ ok: true });
  });

  router.delete('/api/admin/feature-flags/:key', ...requirePerm('settings.manage'), (req: PowerAuthedRequest, res) => {
    const key = String(req.params.key);
    if (!queryOne('SELECT key FROM feature_flags WHERE key = ?', [key])) {
      res.status(404).json({ error: 'Feature flag not found.' });
      return;
    }
    runSql('DELETE FROM feature_flags WHERE key = ?', [key]);
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'feature_flag.deleted', key, 'Deleted feature flag');
    res.json({ ok: true });
  });

  // =========================================================================
  // 3. SUPPORT TICKETS & FEEDBACK DESK
  // =========================================================================
  router.post('/api/support/tickets', requireAuth, (req: PowerAuthedRequest, res) => {
    const parsed = publicTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please include a subject (3+ chars) and message (10+ chars).' });
      return;
    }
    const u = queryOne<{ name: string; email: string }>('SELECT name, email FROM academy_users WHERE id = ?', [req.userId!]);
    const id = makeId('tkt');
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO support_tickets (id, user_id, user_email, user_name, subject, category, priority, status, message, admin_notes, replies_json, assigned_to, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'normal', 'open', ?, '', '[]', NULL, ?, ?)`,
      [id, req.userId!, u?.email || '', u?.name || 'Member', parsed.data.subject, parsed.data.category, parsed.data.message, now, now]
    );
    persistDb();
    res.status(201).json({ id, status: 'open', createdAt: now });
  });

  router.get('/api/admin/support/tickets', ...requirePerm('moderation.manage'), (req, res) => {
    const status = String(req.query.status || 'all');
    const priority = String(req.query.priority || 'all');
    const search = String(req.query.q || '').trim().toLowerCase();

    const rows = queryAll<Record<string, unknown>>(
      'SELECT * FROM support_tickets ORDER BY updated_at DESC'
    ).map((r) => {
      let replies: { author: string; text: string; createdAt: string }[] = [];
      try {
        replies = JSON.parse(String(r.replies_json || '[]')) as typeof replies;
      } catch {
        replies = [];
      }
      return {
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        userEmail: String(r.user_email),
        userName: String(r.user_name),
        subject: String(r.subject),
        category: String(r.category),
        priority: String(r.priority),
        status: String(r.status),
        message: String(r.message),
        adminNotes: String(r.admin_notes || ''),
        replies,
        assignedTo: r.assigned_to ? String(r.assigned_to) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });

    const summary = {
      total: rows.length,
      open: rows.filter((t) => t.status === 'open').length,
      inProgress: rows.filter((t) => t.status === 'in_progress').length,
      urgent: rows.filter((t) => t.priority === 'urgent' && t.status !== 'closed' && t.status !== 'resolved').length,
      resolved: rows.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
    };

    const filtered = rows.filter((t) => {
      if (status !== 'all' && t.status !== status) return false;
      if (priority !== 'all' && t.priority !== priority) return false;
      if (search) {
        return (
          t.subject.toLowerCase().includes(search) ||
          t.userEmail.toLowerCase().includes(search) ||
          t.userName.toLowerCase().includes(search) ||
          t.message.toLowerCase().includes(search)
        );
      }
      return true;
    });

    res.json({ tickets: filtered, summary });
  });

  router.post('/api/admin/support/tickets', ...requirePerm('moderation.manage'), (req: PowerAuthedRequest, res) => {
    const parsed = adminCreateTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid email, subject, and message.' });
      return;
    }
    const id = makeId('tkt');
    const now = new Date().toISOString();
    const userMatch = queryOne<{ id: string }>('SELECT id FROM academy_users WHERE LOWER(email) = LOWER(?)', [parsed.data.userEmail]);
    runSql(
      `INSERT INTO support_tickets (id, user_id, user_email, user_name, subject, category, priority, status, message, admin_notes, replies_json, assigned_to, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, '', '[]', NULL, ?, ?)`,
      [
        id,
        userMatch?.id || null,
        parsed.data.userEmail,
        parsed.data.userName,
        parsed.data.subject,
        parsed.data.category,
        parsed.data.priority,
        parsed.data.message,
        now,
        now,
      ]
    );
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'ticket.created', id, `${parsed.data.userEmail}: ${parsed.data.subject}`);
    res.status(201).json({ id });
  });

  router.patch('/api/admin/support/tickets/:id', ...requirePerm('moderation.manage'), (req: PowerAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM support_tickets WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    const parsed = updateTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket update.' });
      return;
    }
    const actor = getActor(req.userId!);
    let replies: { author: string; text: string; createdAt: string }[] = [];
    try {
      replies = JSON.parse(String(existing.replies_json || '[]')) as typeof replies;
    } catch {
      replies = [];
    }
    const now = new Date().toISOString();
    if (parsed.data.replyText) {
      replies.push({ author: actor?.name || 'Admin', text: parsed.data.replyText, createdAt: now });
    }
    const status = parsed.data.status ?? String(existing.status);
    const priority = parsed.data.priority ?? String(existing.priority);
    const assignedTo = parsed.data.assignedTo !== undefined ? parsed.data.assignedTo : (existing.assigned_to ? String(existing.assigned_to) : null);
    const adminNotes = parsed.data.adminNotes ?? String(existing.admin_notes || '');

    runSql(
      'UPDATE support_tickets SET status = ?, priority = ?, assigned_to = ?, admin_notes = ?, replies_json = ?, updated_at = ? WHERE id = ?',
      [status, priority, assignedTo, adminNotes, JSON.stringify(replies), now, id]
    );
    persistDb();
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'ticket.updated', id, `status=${status}, priority=${priority}${parsed.data.replyText ? ' (replied)' : ''}`);
    res.json({ ok: true });
  });

  router.delete('/api/admin/support/tickets/:id', ...requirePerm('moderation.manage'), (req: PowerAuthedRequest, res) => {
    const id = String(req.params.id);
    if (!queryOne('SELECT id FROM support_tickets WHERE id = ?', [id])) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    runSql('DELETE FROM support_tickets WHERE id = ?', [id]);
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'ticket.deleted', id, 'Deleted support ticket');
    res.json({ ok: true });
  });

  // =========================================================================
  // 4. BULK GRANTS, DIAGNOSTICS, DB INSPECTOR & EXPORTS
  // =========================================================================
  router.post('/api/admin/bulk/grant', ...requirePerm('users.manage'), (req: PowerAuthedRequest, res) => {
    const parsed = bulkGrantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk grant request.' });
      return;
    }
    const { cohort, grantType, amount, reason } = parsed.data;
    const cutoffMs = Date.now() - 30 * 86_400_000;
    const rows = queryAll<{ id: string; role: 'learner' | 'admin'; state_json: string; updated_at: string }>(
      'SELECT id, role, state_json, updated_at FROM academy_users'
    );

    const now = new Date();
    const nowIso = now.toISOString();
    let affected = 0;

    runTransaction(() => {
      for (const r of rows) {
        let state: AcademyUser;
        try {
          state = JSON.parse(r.state_json) as AcademyUser;
        } catch {
          continue;
        }
        const isPro = state.subscription === 'premium';
        const isInactive = new Date(r.updated_at).getTime() < cutoffMs;
        const match =
          cohort === 'all' ||
          (cohort === 'free' && !isPro) ||
          (cohort === 'premium' && isPro) ||
          (cohort === 'inactive_30d' && isInactive);
        if (!match) continue;

        if (grantType === 'xp') {
          state.xp = Math.max(0, (state.xp || 0) + amount);
          saveUserStateToDb(r.id, state, r.role);
        } else if (grantType === 'trial_days') {
          const base = state.subscriptionEndsAt && new Date(state.subscriptionEndsAt) > now
            ? new Date(state.subscriptionEndsAt)
            : now;
          state.subscription = 'premium';
          state.subscriptionPlan = state.subscriptionPlan === 'annual' ? 'annual' : 'monthly';
          state.subscriptionEndsAt = new Date(base.getTime() + amount * 86_400_000).toISOString();
          saveUserStateToDb(r.id, state, r.role);
        } else if (grantType === 'points') {
          const acct = queryOne<{ points_balance: number; points_earned: number }>(
            'SELECT points_balance, points_earned FROM academy_users WHERE id = ?',
            [r.id]
          );
          const nextBal = (acct?.points_balance || 0) + amount;
          const nextEarned = (acct?.points_earned || 0) + amount;
          runSql(
            'UPDATE academy_users SET points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?',
            [nextBal, nextEarned, nowIso, r.id]
          );
          runSql(
            'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [makeId('ptx'), r.id, 'bulk_grant', makeId('ref'), amount, nextBal, 'admin_bonus', reason, nowIso]
          );
        }
        affected += 1;
      }
    });
    persistDb();

    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'bulk.grant', cohort, `${grantType} +${amount} to ${affected} user(s) · ${reason}`);
    res.json({ ok: true, affected });
  });

  router.get('/api/admin/diagnostics', ...requirePerm('dashboard.view'), (_req, res) => {
    const db = getDb();
    let integrity = 'unknown';
    try {
      const check = db.exec('PRAGMA integrity_check');
      integrity = String(check[0]?.values?.[0]?.[0] || 'unknown');
    } catch {
      integrity = 'error';
    }

    const tables: { name: string; rows: number }[] = [];
    for (const tableName of INSPECTABLE_TABLES) {
      try {
        const count = queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM ${tableName}`);
        tables.push({ name: tableName, rows: Number(count?.c || 0) });
      } catch {
        // table may not exist in older snapshots
      }
    }

    const mem = process.memoryUsage();
    const envReadiness = [
      { key: 'GEMINI_API_KEY', label: 'AI Chess Coach (Gemini)', configured: Boolean((process.env['GEMINI_API_KEY'] || '').trim()) },
      { key: 'STRIPE_SECRET_KEY', label: 'Live Stripe Checkout', configured: Boolean((process.env['STRIPE_SECRET_KEY'] || '').trim().length > 10) },
      { key: 'FIREBASE_CONFIG', label: 'Firebase Auth Configured', configured: true },
    ];

    const expiredSessions = queryOne<{ c: number }>(
      'SELECT COUNT(*) as c FROM academy_sessions WHERE expires_at < ?',
      [new Date().toISOString()]
    );
    const staleCheckouts = queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM checkout_sessions WHERE status = 'pending' AND created_at < ?",
      [new Date(Date.now() - 24 * 3_600_000).toISOString()]
    );

    res.json({
      integrity,
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryMb: {
        rss: Math.round(mem.rss / 1_048_576),
        heapUsed: Math.round(mem.heapUsed / 1_048_576),
        heapTotal: Math.round(mem.heapTotal / 1_048_576),
      },
      tables: tables.sort((a, b) => b.rows - a.rows),
      envReadiness,
      cleanupCandidates: {
        expiredSessions: Number(expiredSessions?.c || 0),
        staleCheckouts: Number(staleCheckouts?.c || 0),
      },
    });
  });

  router.get('/api/admin/diagnostics/table/:name', ...requirePerm('security.manage'), (req, res) => {
    const name = String(req.params.name);
    if (!INSPECTABLE_TABLES.has(name)) {
      res.status(400).json({ error: 'Table is not in the safe inspection allowlist.' });
      return;
    }
    const rawRows = queryAll<Record<string, unknown>>(`SELECT * FROM ${name} LIMIT 25`);
    const rows = rawRows.map((row) => {
      const safe: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (MASKED_COLUMNS.has(k.toLowerCase())) {
          safe[k] = '••••••••';
        } else if (typeof v === 'string' && v.length > 160) {
          safe[k] = `${v.slice(0, 160)}…`;
        } else {
          safe[k] = v;
        }
      }
      return safe;
    });
    res.json({ table: name, rows });
  });

  router.post('/api/admin/diagnostics/cleanup', ...requirePerm('security.manage'), (req: PowerAuthedRequest, res) => {
    const nowIso = new Date().toISOString();
    const staleIso = new Date(Date.now() - 24 * 3_600_000).toISOString();
    const exp = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_sessions WHERE expires_at < ?', [nowIso]);
    const stale = queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM checkout_sessions WHERE status = 'pending' AND created_at < ?",
      [staleIso]
    );
    runSql('DELETE FROM academy_sessions WHERE expires_at < ?', [nowIso]);
    runSql("DELETE FROM checkout_sessions WHERE status = 'pending' AND created_at < ?", [staleIso]);
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'system.cleanup', 'database', `Removed ${exp?.c || 0} expired sessions & ${stale?.c || 0} stale checkouts`);
    res.json({ ok: true, removedSessions: Number(exp?.c || 0), removedCheckouts: Number(stale?.c || 0) });
  });

  router.get('/api/admin/export/:dataset', ...requirePerm('audit.view'), (req: PowerAuthedRequest, res) => {
    const dataset = String(req.params.dataset);
    const format = req.query.format === 'csv' ? 'csv' : 'json';

    let rows: Record<string, unknown>[] = [];
    if (dataset === 'users') {
      rows = queryAll<Record<string, unknown>>(
        'SELECT id, name, email, role, rbac_role, xp, streak_days, openings_mastered, puzzle_accuracy, created_at, updated_at FROM academy_users ORDER BY created_at DESC'
      );
    } else if (dataset === 'receipts') {
      rows = queryAll<Record<string, unknown>>(
        'SELECT id, user_id, plan_id, provider, amount_cents, original_amount_cents, discount_cents, coupon_code, status, billing_email, created_at, completed_at FROM checkout_sessions ORDER BY created_at DESC'
      );
    } else if (dataset === 'billing_events') {
      rows = queryAll<Record<string, unknown>>('SELECT * FROM billing_events ORDER BY created_at DESC LIMIT 2000');
    } else if (dataset === 'tickets') {
      rows = queryAll<Record<string, unknown>>(
        'SELECT id, user_name, user_email, subject, category, priority, status, assigned_to, created_at, updated_at FROM support_tickets ORDER BY created_at DESC'
      );
    } else if (dataset === 'feature_flags') {
      rows = queryAll<Record<string, unknown>>('SELECT * FROM feature_flags ORDER BY key ASC');
    } else if (dataset === 'price_history') {
      rows = queryAll<Record<string, unknown>>('SELECT * FROM plan_price_history ORDER BY changed_at DESC');
    } else if (dataset === 'audit_log') {
      rows = queryAll<Record<string, unknown>>('SELECT * FROM admin_audit_log ORDER BY created_at DESC LIMIT 2000');
    } else {
      res.status(400).json({ error: 'Unknown export dataset.' });
      return;
    }

    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'data.exported', dataset, `format=${format}, rows=${rows.length}`);

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="gambit-${dataset}.csv"`);
      res.send(toCsv(rows));
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gambit-${dataset}.json"`);
    res.send(JSON.stringify({ dataset, exportedAt: new Date().toISOString(), rows }, null, 2));
  });

  // =========================================================================
  // 5. OUTBOUND WEBHOOKS HUB (with SSRF protection)
  // =========================================================================
  router.get('/api/admin/webhooks', ...requirePerm('security.manage'), (_req, res) => {
    const webhooks = queryAll<Record<string, unknown>>(
      'SELECT * FROM admin_webhooks ORDER BY created_at DESC'
    ).map((r) => {
      let events: string[] = [];
      try {
        events = JSON.parse(String(r.events_json || '[]')) as string[];
      } catch {
        events = [];
      }
      return {
        id: String(r.id),
        name: String(r.name),
        url: String(r.url),
        events,
        active: Boolean(r.active),
        lastStatus: r.last_status ? String(r.last_status) : null,
        lastTriggeredAt: r.last_triggered_at ? String(r.last_triggered_at) : null,
        createdAt: String(r.created_at),
      };
    });
    res.json({ webhooks });
  });

  router.post('/api/admin/webhooks', ...requirePerm('security.manage'), (req: PowerAuthedRequest, res) => {
    const parsed = webhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid webhook name, URL, and at least one event.' });
      return;
    }
    if (!isSafeWebhookUrl(parsed.data.url)) {
      res.status(400).json({ error: 'Webhook URL must be a public http(s) endpoint (private/localhost addresses are blocked).' });
      return;
    }
    const id = makeId('wh');
    const now = new Date().toISOString();
    runSql(
      'INSERT INTO admin_webhooks (id, name, url, events_json, active, last_status, last_triggered_at, created_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)',
      [id, parsed.data.name, parsed.data.url, JSON.stringify(parsed.data.events), parsed.data.active ? 1 : 0, now]
    );
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'webhook.created', id, `${parsed.data.name} -> ${parsed.data.url}`);
    res.status(201).json({ id, createdAt: now });
  });

  router.patch('/api/admin/webhooks/:id', ...requirePerm('security.manage'), (req: PowerAuthedRequest, res) => {
    const id = String(req.params.id);
    if (!queryOne('SELECT id FROM admin_webhooks WHERE id = ?', [id])) {
      res.status(404).json({ error: 'Webhook not found.' });
      return;
    }
    const active = Boolean(req.body?.active);
    runSql('UPDATE admin_webhooks SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'webhook.updated', id, `active=${active}`);
    res.json({ ok: true });
  });

  router.delete('/api/admin/webhooks/:id', ...requirePerm('security.manage'), (req: PowerAuthedRequest, res) => {
    const id = String(req.params.id);
    if (!queryOne('SELECT id FROM admin_webhooks WHERE id = ?', [id])) {
      res.status(404).json({ error: 'Webhook not found.' });
      return;
    }
    runSql('DELETE FROM admin_webhooks WHERE id = ?', [id]);
    persistDb();
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'webhook.deleted', id, 'Deleted webhook');
    res.json({ ok: true });
  });

  return router;
}
