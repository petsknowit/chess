import express, { NextFunction, Request, Response } from 'express';
import { Chess } from 'chess.js';
import { z } from 'zod';
import {
  getAllOpenings,
  getSetting,
  queryAll,
  queryOne,
  runSql,
  setSetting,
  writeAuditLog,
} from './chessDb.ts';
import { makeId } from './auth.ts';
import type { Opening } from '../chess/types.ts';

interface EnterpriseAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
  token?: string;
}

interface EnterpriseRouterDeps {
  requireAuth: (req: EnterpriseAuthedRequest, res: Response, next: NextFunction) => void;
}

function getActorInfo(userId: string): { roleId: string; permissions: string[]; name: string; email: string } | null {
  const row = queryOne<{ role: string; rbac_role: string; name: string; email: string }>(
    'SELECT role, rbac_role, name, email FROM academy_users WHERE id = ?',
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
  return { roleId: effectiveRoleId, permissions, name: row.name, email: row.email };
}

function hasPerm(perms: string[], needed: string): boolean {
  return perms.includes('*') || perms.includes(needed);
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function logSystemOp(operation: string, status: 'ok' | 'warning' | 'failed', details = ''): void {
  try {
    runSql(
      'INSERT INTO system_ops_log (id, operation, status, details, created_at) VALUES (?, ?, ?, ?, ?)',
      [makeId('sop'), operation.slice(0, 80), status, details.slice(0, 500), new Date().toISOString()]
    );
  } catch {
    // non-fatal
  }
}

export function pushAdminInbox(
  severity: 'info' | 'warning' | 'critical',
  category: string,
  title: string,
  message: string,
  linkTab?: string
): void {
  try {
    runSql(
      'INSERT INTO admin_inbox (id, severity, category, title, message, link_tab, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
      [makeId('inb'), severity, category, title.slice(0, 140), message.slice(0, 600), linkTab ?? null, new Date().toISOString()]
    );
  } catch {
    // non-fatal
  }
}

// Simple in-memory sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();
export function createSimpleRateLimiter(windowMs: number, maxRequests: number, label: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const policy = getSetting<{ rateLimitEnabled?: boolean; rateLimitMaxPerMin?: number }>('protection_policy', {
      rateLimitEnabled: true,
      rateLimitMaxPerMin: maxRequests,
    });
    if (policy.rateLimitEnabled === false) {
      next();
      return;
    }
    const effectiveMax = Math.max(10, Number(policy.rateLimitMaxPerMin || maxRequests));
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const key = `${label}:${ip}`;
    const now = Date.now();
    const arr = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= effectiveMax) {
      logSystemOp(`rate_limit.${label}`, 'warning', `Blocked ${ip} (${arr.length} req in window)`);
      res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
      return;
    }
    arr.push(now);
    rateBuckets.set(key, arr);
    next();
  };
}

export function createEnterpriseAdminRouter(deps: EnterpriseRouterDeps) {
  const router = express.Router();

  const requirePerm = (perm: string) => (req: EnterpriseAuthedRequest, res: Response, next: NextFunction) => {
    deps.requireAuth(req, res, () => {
      const actor = getActorInfo(req.userId!);
      if (!actor || !hasPerm(actor.permissions, perm)) {
        res.status(403).json({ error: `Permission required: ${perm}` });
        return;
      }
      next();
    });
  };

  /* ================= PUBLIC ENGAGEMENT ENDPOINT ================= */
  router.get('/api/engagement/active', (_req, res) => {
    const nowIso = new Date().toISOString();
    const items = queryAll<{
      id: string; kind: string; title: string; description: string;
      reward_points: number; xp_bonus: number; eligibility: string;
      rules_json: string; starts_at: string | null; expires_at: string | null;
      participants_count: number;
    }>(
      `SELECT id, kind, title, description, reward_points, xp_bonus, eligibility, rules_json, starts_at, expires_at, participants_count
       FROM engagement_items
       WHERE active = 1 AND (expires_at IS NULL OR expires_at >= ?)
       ORDER BY created_at DESC`,
      [nowIso]
    );
    res.json({
      items: items.map((i) => ({
        ...i,
        rules: JSON.parse(i.rules_json || '{}'),
      })),
    });
  });

  /* ================= 11. CONTROL ROOM ================= */
  router.get('/api/admin/control-room', requirePerm('dashboard.view'), (_req, res) => {
    const now = Date.now();
    const h24 = new Date(now - 86400000).toISOString();
    const d7 = new Date(now - 7 * 86400000).toISOString();
    const nowIso = new Date(now).toISOString();

    const activeSessions = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_sessions WHERE expires_at > ?', [nowIso])?.c || 0;
    const activeUsersToday = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE last_seen_at >= ?', [h24])?.c || 0;
    const newRegistrations24h = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE created_at >= ?', [h24])?.c || 0;
    const newRegistrations7d = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE created_at >= ?', [d7])?.c || 0;
    const totalUsers = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;
    const lessonsCompletedRecent = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM point_transactions WHERE rule_id IN ('complete_lesson','complete_opening_lesson','complete_tutorial') AND created_at >= ?", [d7])?.c || 0;
    const activeTournaments = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM engagement_items WHERE kind IN ('weekly_competition','monthly_tournament','seasonal_event') AND active = 1")?.c || 0;
    const pendingAiDrafts = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM ai_drafts WHERE status = 'pending'")?.c || 0;
    const pendingModeration = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM community_items WHERE status = 'pending'")?.c || 0;
    const pendingWorkflows = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM admin_approvals WHERE status = 'pending'")?.c || 0;
    const securityWarnings24h = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM admin_login_events WHERE outcome = 'failed' AND created_at >= ?", [h24])?.c || 0;
    const failedOps24h = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM system_ops_log WHERE status IN ('failed','warning') AND created_at >= ?", [h24])?.c || 0;
    const openQualityIssues = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM quality_issues WHERE status = 'open'")?.c || 0;
    const unreadInbox = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM admin_inbox WHERE is_read = 0')?.c || 0;

    const siteGlobal = getSetting<Record<string, unknown>>('site_global', {
      registrationEnabled: true,
      commentsEnabled: true,
      submissionsEnabled: true,
      tournamentsEnabled: true,
      maintenanceMode: false,
      emergencyLockdown: false,
      recoveryMode: false,
    });

    const recentAudit = queryAll('SELECT id, actor_name, action, target, details, created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT 12');
    const recentOps = queryAll('SELECT id, operation, status, details, created_at FROM system_ops_log ORDER BY created_at DESC LIMIT 10');
    const recentLogins = queryAll('SELECT id, email, outcome, provider, ip as ip_hint, created_at FROM admin_login_events ORDER BY created_at DESC LIMIT 10');
    const alerts = queryAll('SELECT id, severity, category, title, message, link_tab, is_read, created_at FROM admin_inbox ORDER BY created_at DESC LIMIT 8');

    const recentActivity = queryAll<{ id: string; user_id: string; rule_id: string; description: string; points: number; created_at: string }>(
      'SELECT id, user_id, rule_id, description, amount as points, created_at FROM point_transactions ORDER BY created_at DESC LIMIT 12'
    );

    res.json({
      live: {
        totalUsers,
        activeSessions,
        activeUsersToday,
        newRegistrations24h,
        newRegistrations7d,
        lessonsCompletedRecent,
        activeTournaments,
        pendingApprovals: pendingAiDrafts + pendingModeration + pendingWorkflows,
        pendingBreakdown: { aiDrafts: pendingAiDrafts, moderation: pendingModeration, workflows: pendingWorkflows },
        securityWarnings24h,
        failedOps24h,
        openQualityIssues,
        unreadInbox,
      },
      health: {
        database: 'healthy',
        openingsCount: getAllOpenings(true).length,
        uptimeSec: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        checkedAt: nowIso,
      },
      controls: {
        registrationEnabled: siteGlobal.registrationEnabled !== false,
        commentsEnabled: siteGlobal.commentsEnabled !== false,
        submissionsEnabled: siteGlobal.submissionsEnabled !== false,
        tournamentsEnabled: siteGlobal.tournamentsEnabled !== false,
        maintenanceMode: Boolean(siteGlobal.maintenanceMode),
        emergencyLockdown: Boolean(siteGlobal.emergencyLockdown),
        recoveryMode: Boolean(siteGlobal.recoveryMode),
      },
      recentAudit,
      recentOps,
      recentLogins,
      recentActivity,
      alerts,
    });
  });

  router.patch('/api/admin/control-room/toggle', requirePerm('settings.manage'), (req: EnterpriseAuthedRequest, res) => {
    const schema = z.object({
      key: z.enum([
        'registrationEnabled',
        'commentsEnabled',
        'submissionsEnabled',
        'tournamentsEnabled',
        'maintenanceMode',
        'emergencyLockdown',
        'recoveryMode',
      ]),
      value: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid control toggle payload' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const current = getSetting<Record<string, unknown>>('site_global', {});
    const before = JSON.stringify({ [parsed.data.key]: current[parsed.data.key] });
    const next = { ...current, [parsed.data.key]: parsed.data.value };
    setSetting('site_global', next);

    runSql(
      `INSERT INTO content_revisions (id, entity_type, entity_id, entity_title, before_json, after_json, actor_name, note, restored, created_at)
       VALUES (?, 'site_setting', ?, ?, ?, ?, ?, ?, 0, ?)`,
      [makeId('rev'), parsed.data.key, `Global Control: ${parsed.data.key}`, before, JSON.stringify({ [parsed.data.key]: parsed.data.value }), actor?.name || 'Admin', `Toggled ${parsed.data.key} to ${parsed.data.value}`, new Date().toISOString()]
    );
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'emergency.toggle', parsed.data.key, `${parsed.data.key}=${parsed.data.value}`);
    logSystemOp(`control.${parsed.data.key}`, parsed.data.key === 'emergencyLockdown' && parsed.data.value ? 'warning' : 'ok', `Set to ${parsed.data.value} by ${actor?.name || 'Admin'}`);
    if (parsed.data.key === 'emergencyLockdown' || parsed.data.key === 'recoveryMode') {
      pushAdminInbox(parsed.data.value ? 'critical' : 'info', 'security', `${parsed.data.key} ${parsed.data.value ? 'ACTIVATED' : 'Deactivated'}`, `Changed by ${actor?.name || 'Admin'} in Control Room.`, 'control_room');
    }
    res.json({ ok: true, key: parsed.data.key, value: parsed.data.value });
  });

  /* ================= 4. ENGAGEMENT & COMPETITIONS ================= */
  router.get('/api/admin/engagement', requirePerm('points.manage'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM engagement_items ORDER BY kind ASC, created_at DESC');
    res.json({
      items: rows.map((r) => ({
        ...r,
        active: Boolean(r.active),
        rules: JSON.parse(String(r.rules_json || '{}')),
      })),
    });
  });

  const engagementSchema = z.object({
    kind: z.enum([
      'daily_challenge',
      'weekly_competition',
      'monthly_tournament',
      'daily_login',
      'streak_reward',
      'badge',
      'ranking_rule',
      'global_leaderboard',
      'private_leaderboard',
      'referral_reward',
      'certificate',
      'learning_milestone',
      'learning_path',
      'seasonal_event',
    ]),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).default(''),
    rewardPoints: z.number().min(0).max(50000).default(0),
    xpBonus: z.number().min(0).max(50000).default(0),
    eligibility: z.enum(['all', 'free', 'premium', 'beginners', 'invite_only']).default('all'),
    rulesJson: z.string().max(4000).default('{}'),
    startsAt: z.string().nullable().optional(),
    expiresAt: z.string().nullable().optional(),
    active: z.boolean().default(true),
  });

  router.post('/api/admin/engagement', requirePerm('points.manage'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = engagementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid engagement configuration' });
      return;
    }
    let cleanRules = '{}';
    try {
      cleanRules = JSON.stringify(JSON.parse(parsed.data.rulesJson || '{}'));
    } catch {
      res.status(400).json({ error: 'Rules must be valid JSON' });
      return;
    }
    const id = makeId('eng');
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO engagement_items (id, kind, title, description, reward_points, xp_bonus, eligibility, rules_json, starts_at, expires_at, active, participants_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, parsed.data.kind, parsed.data.title, parsed.data.description, Math.round(parsed.data.rewardPoints), Math.round(parsed.data.xpBonus), parsed.data.eligibility, cleanRules, parsed.data.startsAt ?? now, parsed.data.expiresAt ?? null, parsed.data.active ? 1 : 0, now, now]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'engagement.created', id, `${parsed.data.kind}: ${parsed.data.title}`);
    res.status(201).json({ id });
  });

  router.patch('/api/admin/engagement/:id', requirePerm('points.manage'), (req: EnterpriseAuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = queryOne<Record<string, unknown>>('SELECT * FROM engagement_items WHERE id = ?', [id]);
    if (!existing) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    const patch = z.object({
      title: z.string().trim().min(2).max(120).optional(),
      description: z.string().trim().max(500).optional(),
      rewardPoints: z.number().min(0).max(50000).optional(),
      xpBonus: z.number().min(0).max(50000).optional(),
      eligibility: z.enum(['all', 'free', 'premium', 'beginners', 'invite_only']).optional(),
      expiresAt: z.string().nullable().optional(),
      active: z.boolean().optional(),
      rulesJson: z.string().max(4000).optional(),
    }).safeParse(req.body);
    if (!patch.success) {
      res.status(400).json({ error: 'Invalid update payload' });
      return;
    }
    const d = patch.data;
    let rules = String(existing.rules_json || '{}');
    if (d.rulesJson !== undefined) {
      try {
        rules = JSON.stringify(JSON.parse(d.rulesJson));
      } catch {
        res.status(400).json({ error: 'Rules must be valid JSON' });
        return;
      }
    }
    runSql(
      `UPDATE engagement_items SET title = ?, description = ?, reward_points = ?, xp_bonus = ?, eligibility = ?, rules_json = ?, expires_at = ?, active = ?, updated_at = ? WHERE id = ?`,
      [
        d.title ?? String(existing.title),
        d.description ?? String(existing.description),
        d.rewardPoints !== undefined ? Math.round(d.rewardPoints) : Number(existing.reward_points),
        d.xpBonus !== undefined ? Math.round(d.xpBonus) : Number(existing.xp_bonus),
        d.eligibility ?? String(existing.eligibility),
        rules,
        d.expiresAt !== undefined ? d.expiresAt : (existing.expires_at ? String(existing.expires_at) : null),
        d.active !== undefined ? (d.active ? 1 : 0) : Number(existing.active),
        new Date().toISOString(),
        id,
      ]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'engagement.updated', id, d.title || String(existing.title));
    res.json({ ok: true });
  });

  router.delete('/api/admin/engagement/:id', requirePerm('points.manage'), (req: EnterpriseAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM engagement_items WHERE id = ?', [id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'engagement.deleted', id, 'Deleted engagement item');
    res.json({ ok: true });
  });

  /* ================= 5. ADVANCED COMMUNICATION CENTER ================= */
  router.get('/api/admin/communications', requirePerm('emails.manage'), (_req, res) => {
    const campaigns = queryAll('SELECT * FROM comm_campaigns ORDER BY created_at DESC LIMIT 100');
    const inbox = queryAll('SELECT * FROM admin_inbox ORDER BY created_at DESC LIMIT 100');
    const templates = queryAll('SELECT key, subject, body, updated_at FROM email_templates ORDER BY key ASC');
    const totals = queryOne<{ sent: number; delivered: number; bounced: number; opened: number }>(
      `SELECT COALESCE(SUM(recipients_count),0) as sent, COALESCE(SUM(delivered_count),0) as delivered, COALESCE(SUM(bounced_count),0) as bounced, COALESCE(SUM(opened_count),0) as opened FROM comm_campaigns`
    );
    res.json({
      campaigns,
      inbox: inbox.map((m) => ({ ...m, is_read: Boolean((m as Record<string, unknown>).is_read) })),
      templates,
      reports: totals || { sent: 0, delivered: 0, bounced: 0, opened: 0 },
    });
  });

  router.post('/api/admin/communications/campaigns', requirePerm('emails.manage'), (req: EnterpriseAuthedRequest, res) => {
    const schema = z.object({
      kind: z.enum([
        'announcement',
        'direct_message',
        'email_campaign',
        'newsletter',
        'lesson_recommendation',
        'inactivity_reminder',
        'welcome_sequence',
        'emergency_notice',
        'targeted_group',
      ]),
      subject: z.string().trim().min(2).max(160),
      body: z.string().trim().min(2).max(4000),
      audience: z.enum(['all', 'free', 'premium', 'new_users', 'inactive_7d', 'selected', 'admins']).default('all'),
      scheduledAt: z.string().nullable().optional(),
      sendNow: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid campaign details' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const now = new Date().toISOString();
    const id = makeId('cmp');
    let recipients = 0;
    let delivered = 0;
    let status = parsed.data.scheduledAt ? 'scheduled' : 'draft';
    let sentAt: string | null = null;

    if (parsed.data.sendNow) {
      status = 'sent';
      sentAt = now;
      if (parsed.data.audience === 'all') {
        recipients = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;
      } else if (parsed.data.audience === 'admins') {
        recipients = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM academy_users WHERE role = 'admin'")?.c || 0;
      } else {
        recipients = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;
      }
      delivered = recipients;
      if (parsed.data.kind === 'emergency_notice' || parsed.data.kind === 'announcement') {
        runSql(
          `INSERT INTO announcements (id, title, message, severity, active, starts_at, expires_at, created_at)
           VALUES (?, ?, ?, ?, 1, ?, NULL, ?)`,
          [makeId('ann'), parsed.data.subject, parsed.data.body.slice(0, 400), parsed.data.kind === 'emergency_notice' ? 'warning' : 'info', now, now]
        );
      }
      pushAdminInbox(
        parsed.data.kind === 'emergency_notice' ? 'critical' : 'info',
        'communication',
        `Campaign sent: ${parsed.data.subject}`,
        `Delivered to ${delivered} recipients (${parsed.data.audience}).`,
        'communications'
      );
    }

    runSql(
      `INSERT INTO comm_campaigns (id, kind, subject, body, audience, status, scheduled_at, sent_at, recipients_count, delivered_count, bounced_count, opened_count, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [id, parsed.data.kind, parsed.data.subject, parsed.data.body, parsed.data.audience, status, parsed.data.scheduledAt ?? null, sentAt, recipients, delivered, actor?.name || 'Admin', now]
    );
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'comm.campaign_created', id, `${parsed.data.kind}: ${parsed.data.subject} (${status})`);
    res.status(201).json({ id, status, recipients, delivered });
  });

  router.delete('/api/admin/communications/campaigns/:id', requirePerm('emails.manage'), (req: EnterpriseAuthedRequest, res) => {
    runSql('DELETE FROM comm_campaigns WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.patch('/api/admin/inbox/:id/read', requirePerm('dashboard.view'), (req, res) => {
    runSql('UPDATE admin_inbox SET is_read = 1 WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.post('/api/admin/inbox/read-all', requirePerm('dashboard.view'), (_req, res) => {
    runSql('UPDATE admin_inbox SET is_read = 1');
    res.json({ ok: true });
  });

  /* ================= 6. ADVANCED WEBSITE PROTECTION ================= */
  router.get('/api/admin/protection', requirePerm('security.manage'), (_req, res) => {
    const policy = getSetting<Record<string, unknown>>('protection_policy', {
      rateLimitEnabled: true,
      rateLimitMaxPerMin: 60,
      spamShieldEnabled: true,
      contentProtectionEnabled: true,
      requireApprovalForSensitive: true,
      ipRestrictionEnabled: false,
      failedLoginAlertThreshold: 5,
    });
    const allowlist = queryAll('SELECT * FROM security_ip_allowlist ORDER BY created_at DESC');
    const approvals = queryAll('SELECT * FROM admin_approvals ORDER BY created_at DESC LIMIT 50');
    const opsLog = queryAll('SELECT * FROM system_ops_log ORDER BY created_at DESC LIMIT 30');
    const failedLogins = queryAll("SELECT id, email, provider, ip as ip_hint, user_agent, created_at FROM admin_login_events WHERE outcome = 'failed' ORDER BY created_at DESC LIMIT 25");
    const backups = queryAll('SELECT id, label, size_bytes, created_by, created_at FROM db_backups ORDER BY created_at DESC LIMIT 15');
    res.json({ policy, allowlist, approvals, opsLog, failedLogins, backups });
  });

  router.put('/api/admin/protection/policy', requirePerm('security.manage'), (req: EnterpriseAuthedRequest, res) => {
    const schema = z.object({
      rateLimitEnabled: z.boolean().optional(),
      rateLimitMaxPerMin: z.number().min(10).max(500).optional(),
      spamShieldEnabled: z.boolean().optional(),
      contentProtectionEnabled: z.boolean().optional(),
      requireApprovalForSensitive: z.boolean().optional(),
      ipRestrictionEnabled: z.boolean().optional(),
      failedLoginAlertThreshold: z.number().min(2).max(50).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid protection policy' });
      return;
    }
    const prev = getSetting<Record<string, unknown>>('protection_policy', {});
    const next = { ...prev, ...parsed.data };
    setSetting('protection_policy', next);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'protection.policy_updated', 'protection_policy', JSON.stringify(parsed.data));
    res.json({ policy: next });
  });

  router.post('/api/admin/protection/ip-allowlist', requirePerm('security.manage'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({ ipCidr: z.string().trim().min(3).max(64), label: z.string().trim().max(120).default('') }).safeParse(req.body);
    if (!parsed.success || !/^[0-9a-fA-F.:/]+$/.test(parsed.data.ipCidr)) {
      res.status(400).json({ error: 'Enter a valid IPv4/IPv6 address or CIDR range' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const id = makeId('ip');
    try {
      runSql(
        'INSERT INTO security_ip_allowlist (id, ip_cidr, label, added_by, created_at) VALUES (?, ?, ?, ?, ?)',
        [id, parsed.data.ipCidr, parsed.data.label, actor?.name || 'Admin', new Date().toISOString()]
      );
    } catch {
      res.status(409).json({ error: 'IP already in allowlist' });
      return;
    }
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'security.ip_added', id, parsed.data.ipCidr);
    res.status(201).json({ id });
  });

  router.delete('/api/admin/protection/ip-allowlist/:id', requirePerm('security.manage'), (req: EnterpriseAuthedRequest, res) => {
    runSql('DELETE FROM security_ip_allowlist WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.post('/api/admin/protection/approvals', requirePerm('security.manage'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({
      actionType: z.string().trim().min(2).max(80),
      targetLabel: z.string().trim().min(2).max(160),
      reason: z.string().trim().max(400).default(''),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval request' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const id = makeId('apr');
    runSql(
      `INSERT INTO admin_approvals (id, action_type, target_label, payload_json, reason, requested_by, status, created_at)
       VALUES (?, ?, ?, '{}', ?, ?, 'pending', ?)`,
      [id, parsed.data.actionType, parsed.data.targetLabel, parsed.data.reason, actor?.name || 'Admin', new Date().toISOString()]
    );
    pushAdminInbox('warning', 'security', `Approval requested: ${parsed.data.actionType}`, parsed.data.targetLabel, 'protection');
    res.status(201).json({ id });
  });

  router.patch('/api/admin/protection/approvals/:id', requirePerm('security.manage'), (req: EnterpriseAuthedRequest, res) => {
    const id = String(req.params.id);
    const parsed = z.object({ decision: z.enum(['approved', 'rejected']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Decision must be approved or rejected' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    runSql(
      'UPDATE admin_approvals SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?',
      [parsed.data.decision, actor?.name || 'Admin', new Date().toISOString(), id]
    );
    writeAuditLog(req.userId!, actor?.name || 'Admin', `approval.${parsed.data.decision}`, id, `Approval ${parsed.data.decision}`);
    res.json({ ok: true });
  });

  router.post('/api/admin/protection/verify-backup/:id', requirePerm('backups.manage'), (req: EnterpriseAuthedRequest, res) => {
    const id = String(req.params.id);
    const row = queryOne<{ id: string; label: string; snapshot_json: string; size_bytes: number }>(
      'SELECT id, label, snapshot_json, size_bytes FROM db_backups WHERE id = ?',
      [id]
    );
    if (!row) {
      res.status(404).json({ error: 'Backup not found' });
      return;
    }
    try {
      const snap = JSON.parse(row.snapshot_json) as Record<string, unknown[]>;
      const tables = Object.keys(snap);
      const counts: Record<string, number> = {};
      let totalRows = 0;
      for (const t of tables) {
        const c = Array.isArray(snap[t]) ? snap[t].length : 0;
        counts[t] = c;
        totalRows += c;
      }
      logSystemOp('backup.verify', 'ok', `Verified ${row.label}: ${tables.length} tables, ${totalRows} rows`);
      res.json({ valid: true, label: row.label, tablesCount: tables.length, totalRows, counts, checkedAt: new Date().toISOString() });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Corrupt snapshot JSON';
      logSystemOp('backup.verify', 'failed', `Backup ${row.label} invalid: ${msg}`);
      res.json({ valid: false, error: msg, checkedAt: new Date().toISOString() });
    }
  });

  /* ================= 7. REVENUE EXTENSIONS (DISCOUNTS, REFUNDS, TRIALS) ================= */
  router.get('/api/admin/revenue/extras', requirePerm('revenue.view'), (_req, res) => {
    const discounts = queryAll('SELECT * FROM discount_codes ORDER BY created_at DESC');
    const refunds = queryAll('SELECT * FROM refund_records ORDER BY created_at DESC LIMIT 50');
    const recentPayments = queryAll('SELECT * FROM billing_events ORDER BY created_at DESC LIMIT 50');
    res.json({
      discounts: discounts.map((d) => ({ ...d, active: Boolean((d as Record<string, unknown>).active) })),
      refunds,
      recentPayments,
    });
  });

  router.post('/api/admin/revenue/discounts', requirePerm('revenue.view'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({
      code: z.string().trim().min(3).max(24).regex(/^[A-Za-z0-9_-]+$/),
      discountType: z.enum(['percent', 'fixed_cents']),
      discountValue: z.number().min(1).max(50000),
      appliesTo: z.enum(['all', 'monthly', 'annual', 'courses']).default('all'),
      maxUses: z.number().min(1).max(100000).nullable().optional(),
      expiresAt: z.string().nullable().optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid discount code' });
      return;
    }
    const id = makeId('dsc');
    const cleanCode = parsed.data.code.toUpperCase();
    try {
      runSql(
        `INSERT INTO discount_codes (id, code, discount_type, discount_value, applies_to, max_uses, used_count, expires_at, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?)`,
        [id, cleanCode, parsed.data.discountType, Math.round(parsed.data.discountValue), parsed.data.appliesTo, parsed.data.maxUses ?? null, parsed.data.expiresAt ?? null, new Date().toISOString()]
      );
    } catch {
      res.status(409).json({ error: 'Discount code already exists' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'discount.created', id, cleanCode);
    res.status(201).json({ id, code: cleanCode });
  });

  router.patch('/api/admin/revenue/discounts/:id', requirePerm('revenue.view'), (req: EnterpriseAuthedRequest, res) => {
    const id = String(req.params.id);
    const active = Boolean(req.body?.active);
    runSql('UPDATE discount_codes SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
    res.json({ ok: true });
  });

  router.delete('/api/admin/revenue/discounts/:id', requirePerm('revenue.view'), (req: EnterpriseAuthedRequest, res) => {
    runSql('DELETE FROM discount_codes WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.post('/api/admin/revenue/refunds', requirePerm('revenue.view'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({
      billingEventId: z.string().nullable().optional(),
      userId: z.string().trim().min(1),
      amountCents: z.number().min(1).max(1000000),
      reason: z.string().trim().min(2).max(400),
      providerStatus: z.enum(['pending', 'submitted_to_provider', 'refunded', 'declined']).default('submitted_to_provider'),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid refund record' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const id = makeId('ref');
    runSql(
      `INSERT INTO refund_records (id, billing_event_id, user_id, amount_cents, reason, provider_status, processed_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, parsed.data.billingEventId ?? null, parsed.data.userId, Math.round(parsed.data.amountCents), parsed.data.reason, parsed.data.providerStatus, actor?.name || 'Admin', new Date().toISOString()]
    );
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'refund.logged', id, `$${(parsed.data.amountCents / 100).toFixed(2)} (${parsed.data.providerStatus})`);
    res.status(201).json({ id });
  });

  router.post('/api/admin/revenue/grant-trial', requirePerm('revenue.view'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({ email: z.string().trim().email(), days: z.number().min(1).max(90).default(14) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid user email and trial length (1–90 days)' });
      return;
    }
    const userRow = queryOne<{ id: string; state_json: string; role: string }>('SELECT id, state_json, role FROM academy_users WHERE LOWER(email) = LOWER(?)', [parsed.data.email]);
    if (!userRow) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const state = JSON.parse(userRow.state_json) as Record<string, unknown>;
    state.subscription = 'premium';
    state.subscriptionPlan = 'trial';
    state.subscriptionEndsAt = new Date(Date.now() + parsed.data.days * 86400000).toISOString();
    runSql('UPDATE academy_users SET state_json = ?, updated_at = ? WHERE id = ?', [JSON.stringify(state), new Date().toISOString(), userRow.id]);
    runSql(
      'INSERT INTO billing_events (id, user_id, plan_id, opening_id, event_type, amount_cents, referral_code, created_at) VALUES (?, ?, ?, NULL, ?, 0, NULL, ?)',
      [makeId('bev'), userRow.id, `trial_${parsed.data.days}d`, 'trial_started', new Date().toISOString()]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'trial.granted', userRow.id, `${parsed.data.days} days for ${parsed.data.email}`);
    res.json({ ok: true, endsAt: state.subscriptionEndsAt });
  });

  /* ================= 8. CONTENT QUALITY CONTROL SCANNER ================= */
  router.get('/api/admin/quality-issues', requirePerm('tutorials.manage'), (_req, res) => {
    const issues = queryAll('SELECT * FROM quality_issues ORDER BY CASE severity WHEN \'critical\' THEN 0 WHEN \'warning\' THEN 1 ELSE 2 END, detected_at DESC');
    const summary = {
      open: issues.filter((i) => (i as Record<string, unknown>).status === 'open').length,
      critical: issues.filter((i) => (i as Record<string, unknown>).status === 'open' && (i as Record<string, unknown>).severity === 'critical').length,
      warning: issues.filter((i) => (i as Record<string, unknown>).status === 'open' && (i as Record<string, unknown>).severity === 'warning').length,
      resolved: issues.filter((i) => (i as Record<string, unknown>).status === 'resolved').length,
    };
    res.json({ issues, summary });
  });

  router.post('/api/admin/quality-scan/run', requirePerm('tutorials.manage'), (req: EnterpriseAuthedRequest, res) => {
    const now = new Date().toISOString();
    // Clear old open issues before fresh scan (preserve resolved/ignored history)
    runSql("DELETE FROM quality_issues WHERE status = 'open'");
    const found: { category: string; severity: 'critical' | 'warning' | 'info'; entityType: string; entityId: string; entityTitle: string; message: string }[] = [];

    // 1. Scan all openings for illegal moves, missing explanations, thin content, duplicates
    const openings = getAllOpenings(true);
    const nameCounts = new Map<string, number>();
    for (const op of openings) {
      const k = op.name.trim().toLowerCase();
      nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
      if ((op.summary || '').trim().length < 40) {
        found.push({ category: 'thin_content', severity: 'warning', entityType: 'opening', entityId: op.id, entityTitle: op.name, message: 'Opening summary is very short (< 40 characters).' });
      }
      if (!op.keyIdeas || op.keyIdeas.length < 2) {
        found.push({ category: 'missing_explanation', severity: 'info', entityType: 'opening', entityId: op.id, entityTitle: op.name, message: 'Less than 2 key strategic ideas documented.' });
      }
      if (!op.quizzes || op.quizzes.length === 0) {
        found.push({ category: 'missing_quiz', severity: 'warning', entityType: 'opening', entityId: op.id, entityTitle: op.name, message: 'No quiz questions attached to this opening.' });
      }
      if (!op.variations || op.variations.length === 0) {
        found.push({ category: 'thin_content', severity: 'critical', entityType: 'opening', entityId: op.id, entityTitle: op.name, message: 'Opening has zero move variations.' });
      } else {
        for (const v of op.variations) {
          const chess = new Chess();
          let missingWhy = 0;
          for (let i = 0; i < v.moves.length; i++) {
            const mv = v.moves[i];
            if (!mv.whyThisMove || mv.whyThisMove.trim().length < 10) missingWhy++;
            try {
              const ok = chess.move(mv.san);
              if (!ok) {
                found.push({ category: 'illegal_move', severity: 'critical', entityType: 'opening', entityId: op.id, entityTitle: `${op.name} (${v.name})`, message: `Illegal move "${mv.san}" at ply ${i + 1}.` });
                break;
              }
            } catch {
              found.push({ category: 'illegal_move', severity: 'critical', entityType: 'opening', entityId: op.id, entityTitle: `${op.name} (${v.name})`, message: `Invalid SAN move "${mv.san}" at ply ${i + 1}.` });
              break;
            }
          }
          if (missingWhy > 0) {
            found.push({ category: 'missing_explanation', severity: 'warning', entityType: 'opening', entityId: op.id, entityTitle: `${op.name} (${v.name})`, message: `${missingWhy} move(s) lack detailed explanations.` });
          }
        }
      }
      if (op.variations.length > 0 && !op.variations[0].moves.some((m) => (m.arrows && m.arrows.length > 0) || (m.highlightSquares && m.highlightSquares.length > 0))) {
        found.push({ category: 'missing_diagram', severity: 'info', entityType: 'opening', entityId: op.id, entityTitle: op.name, message: 'No visual board arrows or highlighted squares configured on mainline moves.' });
      }
    }
    for (const [name, c] of nameCounts) {
      if (c > 1) {
        found.push({ category: 'duplicate_content', severity: 'warning', entityType: 'opening', entityId: name, entityTitle: name, message: `${c} openings share the same title.` });
      }
    }

    // 2. Scan visual lessons (studio_lessons) for broken FENs, missing explanations, high abandonment
    const lessons = queryAll<{ id: string; title: string; starting_fen: string; steps_json: string; engagement_views: number; engagement_completions: number; updated_at: string }>(
      'SELECT id, title, starting_fen, steps_json, engagement_views, engagement_completions, updated_at FROM studio_lessons'
    );
    for (const l of lessons) {
      try {
        new Chess(l.starting_fen);
      } catch {
        found.push({ category: 'broken_fen', severity: 'critical', entityType: 'studio_lesson', entityId: l.id, entityTitle: l.title, message: `Invalid starting FEN: ${l.starting_fen}` });
      }
      if (l.engagement_views >= 20 && l.engagement_completions / Math.max(1, l.engagement_views) < 0.35) {
        found.push({ category: 'high_abandonment', severity: 'warning', entityType: 'studio_lesson', entityId: l.id, entityTitle: l.title, message: `Completion rate is ${Math.round((l.engagement_completions / l.engagement_views) * 100)}% (${l.engagement_completions}/${l.engagement_views}).` });
      }
      const ageDays = (Date.now() - new Date(l.updated_at).getTime()) / 86400000;
      if (ageDays > 180) {
        found.push({ category: 'outdated', severity: 'info', entityType: 'studio_lesson', entityId: l.id, entityTitle: l.title, message: `Last updated ${Math.round(ageDays)} days ago.` });
      }
    }

    // 3. Scan trainer exercises for broken FENs & illegal solutions
    const trainers = queryAll<{ id: string; title: string; fen: string; solution_moves_json: string }>('SELECT id, title, fen, solution_moves_json FROM trainer_exercises');
    for (const t of trainers) {
      try {
        const c = new Chess(t.fen);
        const sol = JSON.parse(t.solution_moves_json || '[]') as string[];
        for (const san of sol) {
          if (!c.move(san)) {
            found.push({ category: 'illegal_move', severity: 'critical', entityType: 'trainer', entityId: t.id, entityTitle: t.title, message: `Solution move "${san}" is illegal.` });
            break;
          }
        }
      } catch {
        found.push({ category: 'broken_fen', severity: 'critical', entityType: 'trainer', entityId: t.id, entityTitle: t.title, message: `Broken trainer FEN or solution.` });
      }
    }

    // 4. Scan SEO meta gaps
    const seoGlobal = getSetting<{ metaTitle?: string; metaDescription?: string }>('seo_global', {});
    if (!seoGlobal.metaTitle?.trim() || !seoGlobal.metaDescription?.trim()) {
      found.push({ category: 'missing_seo', severity: 'warning', entityType: 'seo', entityId: '/', entityTitle: 'Home (seo_global)', message: 'Global SEO title or meta description is missing.' });
    }
    const tutorialRows = queryAll<{ id: string; title: string; summary: string }>('SELECT id, title, content_md as summary FROM tutorials WHERE published = 1');
    for (const tut of tutorialRows) {
      if (!tut.title?.trim() || !tut.summary?.trim()) {
        found.push({ category: 'missing_seo', severity: 'warning', entityType: 'seo', entityId: tut.id, entityTitle: tut.title || tut.id, message: 'Published tutorial is missing SEO title or summary.' });
      }
    }

    for (const f of found) {
      runSql(
        `INSERT INTO quality_issues (id, category, severity, entity_type, entity_id, entity_title, message, status, detected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
        [makeId('qi'), f.category, f.severity, f.entityType, f.entityId, f.entityTitle, f.message, now]
      );
    }

    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'quality.scan_run', 'all', `Found ${found.length} issues`);
    logSystemOp('quality.scan', found.some((x) => x.severity === 'critical') ? 'warning' : 'ok', `Scanned ${openings.length} openings, ${lessons.length} lessons, ${trainers.length} trainers — ${found.length} flagged`);
    res.json({ scannedOpenings: openings.length, scannedLessons: lessons.length, scannedTrainers: trainers.length, issuesFound: found.length });
  });

  router.patch('/api/admin/quality-issues/:id', requirePerm('tutorials.manage'), (req, res) => {
    const id = String(req.params.id);
    const parsed = z.object({ status: z.enum(['open', 'resolved', 'ignored']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    runSql('UPDATE quality_issues SET status = ?, resolved_at = ? WHERE id = ?', [
      parsed.data.status,
      parsed.data.status === 'resolved' ? new Date().toISOString() : null,
      id,
    ]);
    res.json({ ok: true });
  });

  /* ================= 9. ADMIN PRODUCTIVITY TOOLS ================= */
  router.get('/api/admin/productivity', requirePerm('dashboard.view'), (_req, res) => {
    const calendar = queryAll('SELECT * FROM calendar_items ORDER BY scheduled_date ASC');
    const tasks = queryAll('SELECT * FROM admin_tasks ORDER BY created_at DESC');
    const revisions = queryAll('SELECT * FROM content_revisions ORDER BY created_at DESC LIMIT 40');
    const documents = queryAll('SELECT * FROM admin_documents ORDER BY created_at DESC');
    res.json({ calendar, tasks, revisions, documents });
  });

  router.post('/api/admin/productivity/calendar', requirePerm('tutorials.manage'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({
      title: z.string().trim().min(2).max(140),
      kind: z.enum(['lesson', 'article', 'newsletter', 'tournament', 'event', 'release']).default('lesson'),
      scheduledDate: z.string().trim().min(4).max(32),
      status: z.enum(['planned', 'scheduled', 'published']).default('planned'),
      notes: z.string().trim().max(400).default(''),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid calendar item' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const id = makeId('cal');
    runSql(
      'INSERT INTO calendar_items (id, title, kind, scheduled_date, status, owner_name, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, parsed.data.title, parsed.data.kind, parsed.data.scheduledDate, parsed.data.status, actor?.name || 'Admin', parsed.data.notes, new Date().toISOString()]
    );
    res.status(201).json({ id });
  });

  router.delete('/api/admin/productivity/calendar/:id', requirePerm('tutorials.manage'), (req, res) => {
    runSql('DELETE FROM calendar_items WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.post('/api/admin/productivity/tasks', requirePerm('dashboard.view'), (req: EnterpriseAuthedRequest, res) => {
    const parsed = z.object({
      title: z.string().trim().min(2).max(140),
      description: z.string().trim().max(500).default(''),
      assignee: z.string().trim().max(80).default('Unassigned'),
      priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
      dueDate: z.string().nullable().optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid task' });
      return;
    }
    const id = makeId('tsk');
    runSql(
      `INSERT INTO admin_tasks (id, title, description, assignee, priority, status, due_date, created_at)
       VALUES (?, ?, ?, ?, ?, 'todo', ?, ?)`,
      [id, parsed.data.title, parsed.data.description, parsed.data.assignee, parsed.data.priority, parsed.data.dueDate ?? null, new Date().toISOString()]
    );
    res.status(201).json({ id });
  });

  router.patch('/api/admin/productivity/tasks/:id', requirePerm('dashboard.view'), (req, res) => {
    const parsed = z.object({ status: z.enum(['todo', 'in_progress', 'done']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    runSql('UPDATE admin_tasks SET status = ? WHERE id = ?', [parsed.data.status, String(req.params.id)]);
    res.json({ ok: true });
  });

  router.delete('/api/admin/productivity/tasks/:id', requirePerm('dashboard.view'), (req, res) => {
    runSql('DELETE FROM admin_tasks WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.post('/api/admin/productivity/revisions/:id/restore', requirePerm('settings.manage'), (req: EnterpriseAuthedRequest, res) => {
    const id = String(req.params.id);
    const rev = queryOne<{ id: string; entity_type: string; entity_id: string; before_json: string | null; entity_title: string }>(
      'SELECT id, entity_type, entity_id, before_json, entity_title FROM content_revisions WHERE id = ?',
      [id]
    );
    if (!rev || !rev.before_json) {
      res.status(404).json({ error: 'No previous state available to restore' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    try {
      if (rev.entity_type === 'site_setting') {
        const beforeObj = JSON.parse(rev.before_json) as Record<string, unknown>;
        const current = getSetting<Record<string, unknown>>('site_global', {});
        setSetting('site_global', { ...current, ...beforeObj });
      } else if (rev.entity_type === 'opening') {
        const beforeOp = JSON.parse(rev.before_json) as Opening;
        runSql('UPDATE openings SET payload_json = ?, published = ?, updated_at = ? WHERE id = ?', [
          JSON.stringify(beforeOp),
          beforeOp.published ? 1 : 0,
          new Date().toISOString(),
          rev.entity_id,
        ]);
      } else {
        res.status(400).json({ error: 'Restore not supported for this entity type' });
        return;
      }
      runSql('UPDATE content_revisions SET restored = 1 WHERE id = ?', [id]);
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'revision.restored', rev.entity_id, rev.entity_title);
      logSystemOp('revision.restore', 'ok', `Restored ${rev.entity_title}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  router.post('/api/admin/productivity/documents', requirePerm('media.manage'), (req, res) => {
    const parsed = z.object({
      title: z.string().trim().min(2).max(140),
      category: z.enum(['guide', 'worksheet', 'pdf', 'image', 'download', 'resource']).default('guide'),
      fileType: z.string().trim().max(16).default('pdf'),
      url: z.string().trim().min(1).max(600),
      sizeLabel: z.string().trim().max(32).default('External'),
      tags: z.string().trim().max(200).default(''),
    }).safeParse(req.body);
    if (!parsed.success || !isSafeUrl(parsed.data.url)) {
      res.status(400).json({ error: 'Invalid document or unsafe URL (use http://, https://, or /path)' });
      return;
    }
    const id = makeId('doc');
    runSql(
      'INSERT INTO admin_documents (id, title, category, file_type, url, size_label, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, parsed.data.title, parsed.data.category, parsed.data.fileType, parsed.data.url, parsed.data.sizeLabel, parsed.data.tags, new Date().toISOString()]
    );
    res.status(201).json({ id });
  });

  router.delete('/api/admin/productivity/documents/:id', requirePerm('media.manage'), (req, res) => {
    runSql('DELETE FROM admin_documents WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  router.get('/api/admin/productivity/export/:dataset', requirePerm('backups.manage'), (req, res) => {
    const dataset = String(req.params.dataset);
    const allowed: Record<string, string> = {
      engagement: 'SELECT id, kind, title, reward_points, xp_bonus, eligibility, active, expires_at FROM engagement_items',
      campaigns: 'SELECT id, kind, subject, audience, status, recipients_count, delivered_count, bounced_count, created_at FROM comm_campaigns',
      quality: 'SELECT id, category, severity, entity_type, entity_title, message, status, detected_at FROM quality_issues',
      tasks: 'SELECT id, title, assignee, priority, status, due_date, created_at FROM admin_tasks',
      discounts: 'SELECT id, code, discount_type, discount_value, applies_to, used_count, active, expires_at FROM discount_codes',
      refunds: 'SELECT id, user_id, amount_cents, reason, provider_status, processed_by, created_at FROM refund_records',
    };
    const sql = allowed[dataset];
    if (!sql) {
      res.status(400).json({ error: 'Unknown export dataset' });
      return;
    }
    const rows = queryAll<Record<string, unknown>>(sql);
    const cols = rows.length ? Object.keys(rows[0]) : [];
    const csv = [cols.map(csvCell).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gambit_${dataset}_${Date.now()}.csv"`);
    res.send(csv);
  });

  /* ================= 10. TRAINING, GAME MODES & ENGINE CONTROLS ================= */
  const DEFAULT_TRAINING_CFG = {
    gameModes: {
      ai_play: true,
      local_2p: true,
      online_multiplayer: true,
      free_play: true,
      middlegame: true,
      endgame: true,
      analysis: true,
    },
    engineMaxDifficulty: 'expert' as const,
    engineThinkingDepth: 3,
    analysisEnabled: true,
    openingContinuationEnabled: true,
    premiumAnalysisOnly: false,
  };

  router.get('/api/admin/training-config', requirePerm('settings.manage'), (_req, res) => {
    const row = queryOne<{ value_json: string }>("SELECT value_json FROM platform_settings WHERE key = 'training_config'");
    let cfg = DEFAULT_TRAINING_CFG;
    if (row?.value_json) {
      try {
        cfg = { ...DEFAULT_TRAINING_CFG, ...(JSON.parse(row.value_json) as Record<string, unknown>) };
      } catch {
        cfg = DEFAULT_TRAINING_CFG;
      }
    }
    res.json({ config: cfg });
  });

  router.put('/api/admin/training-config', requirePerm('settings.manage'), (req: EnterpriseAuthedRequest, res) => {
    const schema = z.object({
      gameModes: z.object({
        ai_play: z.boolean(),
        local_2p: z.boolean(),
        online_multiplayer: z.boolean(),
        free_play: z.boolean(),
        middlegame: z.boolean(),
        endgame: z.boolean(),
        analysis: z.boolean(),
      }),
      engineMaxDifficulty: z.enum(['beginner', 'easy', 'intermediate', 'advanced', 'expert']),
      engineThinkingDepth: z.number().int().min(1).max(4),
      analysisEnabled: z.boolean(),
      openingContinuationEnabled: z.boolean(),
      premiumAnalysisOnly: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid training configuration' });
      return;
    }
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO platform_settings (key, value_json, updated_at)
       VALUES ('training_config', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      [JSON.stringify(parsed.data), now]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'training_config.updated', 'training_config', `maxDiff=${parsed.data.engineMaxDifficulty} depth=${parsed.data.engineThinkingDepth}`);
    res.json({ config: parsed.data });
  });

  return router;
}
