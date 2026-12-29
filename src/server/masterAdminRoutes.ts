import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { buildSitemapXml, resolveSeoBaseUrl } from './seoMiddleware.ts';
import {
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
import type { AcademyUser } from '../chess/types.ts';

interface MasterAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
  token?: string;
}

interface MasterRouterDeps {
  requireAuth: (req: MasterAuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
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

function hasPermission(perms: string[], needed: string): boolean {
  return perms.includes('*') || perms.includes(needed);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function csvCell(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function createMasterAdminRouter(deps: MasterRouterDeps) {
  const router = express.Router();

  const requirePerm = (perm: string) => (req: MasterAuthedRequest, res: Response, next: NextFunction) => {
    deps.requireAuth(req, res, () => {
      const actor = getActorInfo(req.userId!);
      if (!actor || !hasPermission(actor.permissions, perm)) {
        res.status(403).json({ error: `Permission required: ${perm}` });
        return;
      }
      next();
    });
  };

  /* ================= PUBLIC LIVE CONFIG & SEO ================= */
  router.get('/api/public/config', (_req, res) => {
    const site = getSetting<Record<string, unknown>>('site_global', { siteName: 'Gambit Academy' });
    const seo = getSetting<Record<string, unknown>>('seo_global', {});
    const nowIso = new Date().toISOString();
    const activeAnnouncements = queryAll<{
      id: string;
      title: string;
      message: string;
      severity: string;
      starts_at: string | null;
      expires_at: string | null;
    }>(
      `SELECT id, title, message, severity, starts_at, expires_at
       FROM announcements
       WHERE active = 1
         AND (starts_at IS NULL OR starts_at <= ?)
         AND (expires_at IS NULL OR expires_at >= ?)
       ORDER BY created_at DESC LIMIT 3`,
      [nowIso, nowIso]
    );
    const trainingConfig = getSetting<Record<string, unknown>>('training_config', {
      gameModes: {
        ai_play: true,
        local_2p: true,
        online_multiplayer: true,
        free_play: true,
        middlegame: true,
        endgame: true,
        analysis: true,
      },
      engineMaxDifficulty: 'expert',
      engineThinkingDepth: 3,
      analysisEnabled: true,
      openingContinuationEnabled: true,
      premiumAnalysisOnly: false,
    });
    res.json({
      site,
      seo: {
        metaTitle: seo.metaTitle || 'Gambit Academy',
        metaDescription: seo.metaDescription || '',
        canonicalUrl: seo.canonicalUrl || '',
        ogImageUrl: seo.ogImageUrl || '',
      },
      announcements: activeAnnouncements,
      trainingConfig,
    });
  });

  router.get('/robots.txt', (_req, res) => {
    const seo = getSetting<{ robotsTxt?: string }>('seo_global', {});
    const base = resolveSeoBaseUrl();
    const defaultRules = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /auth/',
      'Disallow: /admin',
      'Disallow: /settings',
      'Disallow: /rooms',
    ].join('\n');
    const custom = (seo.robotsTxt || '').trim();
    const txt = `${custom ? custom : defaultRules}\nSitemap: ${base}/sitemap.xml\n`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(txt);
  });

  router.get('/sitemap.xml', (_req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapXml());
  });

  router.get('/api/games/library', deps.requireAuth, (req: MasterAuthedRequest, res) => {
    const user = deps.loadUserState(req.userId!);
    const isFull = user?.role === 'admin' || user?.subscription === 'premium';
    const rows = isFull
      ? queryAll<Record<string, unknown>>('SELECT * FROM game_library ORDER BY featured DESC, created_at DESC')
      : queryAll<Record<string, unknown>>("SELECT * FROM game_library WHERE access_tier = 'free' ORDER BY featured DESC, created_at DESC");
    res.json({ games: rows });
  });

  router.post('/api/community/report', deps.requireAuth, (req: MasterAuthedRequest, res) => {
    const parsed = z
      .object({
        kind: z.enum(['comment', 'discussion', 'guide', 'report']).default('comment'),
        targetRef: z.string().max(120).optional().default(''),
        body: z.string().trim().min(2).max(2000),
        reportReason: z.string().max(240).optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid submission.' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    const rules = queryAll<{ pattern: string; action: string }>('SELECT pattern, action FROM moderation_rules WHERE active = 1');
    let status: 'pending' | 'flagged' | 'rejected' = parsed.data.kind === 'report' ? 'flagged' : 'pending';
    const lower = parsed.data.body.toLowerCase();
    for (const r of rules) {
      if (r.pattern && lower.includes(r.pattern.toLowerCase())) {
        status = r.action === 'reject' ? 'rejected' : 'flagged';
        break;
      }
    }
    const now = new Date().toISOString();
    const id = makeId('com');
    runSql(
      `INSERT INTO community_items (id, kind, author_name, author_id, target_ref, body, status, report_reason, reported_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, parsed.data.kind, actor?.name || 'User', req.userId!, parsed.data.targetRef, parsed.data.body, status, parsed.data.reportReason || null, parsed.data.kind === 'report' ? 1 : 0, now, now]
    );
    res.status(201).json({ id, status });
  });

  /* ================= MASTER OVERVIEW & CUSTOM WIDGETS ================= */
  router.get('/api/admin/master-overview', requirePerm('dashboard.view'), (_req, res) => {
    const now = Date.now();
    const dayAgo = new Date(now - 86400_000).toISOString();
    const weekAgo = new Date(now - 7 * 86400_000).toISOString();
    const monthAgo = new Date(now - 30 * 86400_000).toISOString();

    const totalUsers = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;
    const activeToday = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE last_seen_at >= ?', [dayAgo])?.c || 0;
    const activeWeek = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE last_seen_at >= ?', [weekAgo])?.c || 0;
    const activeMonth = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE last_seen_at >= ?', [monthAgo])?.c || 0;
    const newRegs7d = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users WHERE created_at >= ?', [weekAgo])?.c || 0;
    const totalLessons = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM tutorials')?.c || 0;
    const totalPuzzles = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM chess_puzzles')?.c || 0;
    const totalGamesLib = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM game_library')?.c || 0;
    const pendingApprovals = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM community_items WHERE status = 'pending'")?.c || 0;
    const reportedItems = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM community_items WHERE status = 'flagged' OR reported_count > 0")?.c || 0;
    const failedLogins24h = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM admin_login_events WHERE outcome = 'failed' AND created_at >= ?", [dayAgo])?.c || 0;
    const totalBackups = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM db_backups')?.c || 0;

    const openings = getAllOpenings(true);
    const popularOpenings = openings.slice(0, 5).map((o) => {
      const unlocks = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM user_opening_unlocks WHERE opening_id = ?', [o.id])?.c || 0;
      return { id: o.id, name: o.name, eco: o.eco, premium: Boolean(o.premium), unlocks };
    });

    const topTutorials = queryAll<{ id: string; title: string; category: string; difficulty: string; published: number }>(
      'SELECT id, title, category, difficulty, published FROM tutorials ORDER BY order_index ASC LIMIT 5'
    ).map((t) => ({
      ...t,
      published: Boolean(t.published),
      completions: queryOne<{ c: number }>("SELECT COUNT(*) as c FROM point_transactions WHERE rule_id = 'complete_tutorial' AND reference_key = ?", [t.id])?.c || 0,
    }));

    const seo = getSetting<Record<string, unknown>>('seo_global', {});
    const widgets = getSetting<Record<string, boolean>>('dashboard_widgets', {});
    const site = getSetting<Record<string, unknown>>('site_global', {});

    const missingMeta = openings.filter((o) => !o.summary || o.summary.length < 20).length;

    res.json({
      stats: {
        totalUsers,
        activeToday,
        activeWeek,
        activeMonth,
        newRegs7d,
        totalOpenings: openings.length,
        totalLessons,
        totalPuzzles,
        totalGamesLib,
        pendingApprovals,
        reportedItems,
        failedLogins24h,
        totalBackups,
        missingMeta,
        indexedPages: Number(seo.indexedPages || openings.length + totalLessons + 4),
      },
      popularOpenings,
      topTutorials,
      widgets,
      siteStatus: {
        maintenanceMode: Boolean(site.maintenanceMode),
        emergencyLockdown: Boolean(site.emergencyLockdown),
        registrationEnabled: site.registrationEnabled !== false,
      },
    });
  });

  router.put('/api/admin/dashboard-widgets', requirePerm('dashboard.view'), (req: MasterAuthedRequest, res) => {
    const incoming = req.body?.widgets;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Invalid widgets payload.' });
      return;
    }
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
      clean[k.slice(0, 40)] = Boolean(v);
    }
    setSetting('dashboard_widgets', clean);
    res.json({ widgets: clean });
  });

  /* ================= GLOBAL ADMIN SEARCH ================= */
  router.get('/api/admin/global-search', requirePerm('dashboard.view'), (req: MasterAuthedRequest, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) {
      res.json({ results: [] });
      return;
    }
    const like = `%${q}%`;
    const actor = getActorInfo(req.userId!);
    const perms = actor?.permissions || [];
    const results: { type: string; id: string; title: string; subtitle: string; tab: string }[] = [];

    if (hasPermission(perms, 'users.manage')) {
      for (const u of queryAll<{ id: string; name: string; email: string }>('SELECT id, name, email FROM academy_users WHERE LOWER(name) LIKE ? OR LOWER(email) LIKE ? LIMIT 5', [like, like])) {
        results.push({ type: 'user', id: u.id, title: u.name, subtitle: u.email, tab: 'users' });
      }
    }
    if (hasPermission(perms, 'openings.manage')) {
      for (const o of getAllOpenings(true).filter((op) => op.name.toLowerCase().includes(q) || op.eco.toLowerCase().includes(q)).slice(0, 5)) {
        results.push({ type: 'opening', id: o.id, title: o.name, subtitle: `ECO ${o.eco}`, tab: 'openings' });
      }
    }
    if (hasPermission(perms, 'tutorials.manage')) {
      for (const t of queryAll<{ id: string; title: string; category: string }>('SELECT id, title, category FROM tutorials WHERE LOWER(title) LIKE ? OR LOWER(category) LIKE ? LIMIT 5', [like, like])) {
        results.push({ type: 'lesson', id: t.id, title: t.title, subtitle: t.category, tab: 'tutorials' });
      }
    }
    if (hasPermission(perms, 'puzzles.manage')) {
      for (const p of queryAll<{ id: string; title: string; theme: string }>('SELECT id, title, theme FROM chess_puzzles WHERE LOWER(title) LIKE ? OR LOWER(theme) LIKE ? LIMIT 5', [like, like])) {
        results.push({ type: 'puzzle', id: p.id, title: p.title, subtitle: p.theme, tab: 'puzzles' });
      }
    }
    if (hasPermission(perms, 'games.manage')) {
      for (const g of queryAll<{ id: string; title: string; white_player: string; black_player: string }>('SELECT id, title, white_player, black_player FROM game_library WHERE LOWER(title) LIKE ? OR LOWER(white_player) LIKE ? OR LOWER(black_player) LIKE ? LIMIT 5', [like, like, like])) {
        results.push({ type: 'game', id: g.id, title: g.title, subtitle: `${g.white_player} vs ${g.black_player}`, tab: 'games' });
      }
    }
    if (hasPermission(perms, 'moderation.manage')) {
      for (const c of queryAll<{ id: string; body: string; author_name: string }>('SELECT id, body, author_name FROM community_items WHERE LOWER(body) LIKE ? OR LOWER(author_name) LIKE ? LIMIT 5', [like, like])) {
        results.push({ type: 'comment', id: c.id, title: c.body.slice(0, 60), subtitle: `by ${c.author_name}`, tab: 'moderation' });
      }
    }
    res.json({ results });
  });

  /* ================= CHESS PUZZLES MANAGER ================= */
  router.get('/api/admin/puzzles', requirePerm('puzzles.manage'), (_req, res) => {
    const rows = queryAll<Record<string, unknown>>('SELECT * FROM chess_puzzles ORDER BY is_daily DESC, created_at DESC');
    res.json({ puzzles: rows });
  });

  router.post('/api/admin/puzzles', requirePerm('puzzles.manage'), (req: MasterAuthedRequest, res) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(120),
        theme: z.string().trim().min(2).max(60),
        difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
        fen: z.string().trim().min(10).max(120),
        solutionSan: z.string().trim().min(2).max(20),
        hint: z.string().max(300).optional().default(''),
        explanation: z.string().max(600).optional().default(''),
        active: z.boolean().default(true),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid puzzle details.' });
      return;
    }
    const id = makeId('pz');
    const now = new Date().toISOString();
    runSql(
      'INSERT INTO chess_puzzles (id, title, theme, difficulty, fen, solution_san, hint, explanation, is_daily, active, attempts, solved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?)',
      [id, parsed.data.title, parsed.data.theme, parsed.data.difficulty, parsed.data.fen, parsed.data.solutionSan, parsed.data.hint, parsed.data.explanation, parsed.data.active ? 1 : 0, now, now]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'puzzle.created', id, parsed.data.title);
    res.status(201).json({ id });
  });

  router.patch('/api/admin/puzzles/:id', requirePerm('puzzles.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const cur = queryOne<Record<string, unknown>>('SELECT * FROM chess_puzzles WHERE id = ?', [id]);
    if (!cur) {
      res.status(404).json({ error: 'Puzzle not found.' });
      return;
    }
    const body = req.body || {};
    runSql(
      'UPDATE chess_puzzles SET title = ?, theme = ?, difficulty = ?, fen = ?, solution_san = ?, hint = ?, explanation = ?, active = ?, updated_at = ? WHERE id = ?',
      [
        String(body.title ?? cur.title).slice(0, 120),
        String(body.theme ?? cur.theme).slice(0, 60),
        String(body.difficulty ?? cur.difficulty),
        String(body.fen ?? cur.fen),
        String(body.solutionSan ?? cur.solution_san),
        String(body.hint ?? cur.hint),
        String(body.explanation ?? cur.explanation),
        typeof body.active === 'boolean' ? (body.active ? 1 : 0) : Number(cur.active),
        new Date().toISOString(),
        id,
      ]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'puzzle.updated', id, String(body.title ?? cur.title));
    res.json({ ok: true });
  });

  router.post('/api/admin/puzzles/:id/set-daily', requirePerm('puzzles.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    runTransaction(() => {
      runSql('UPDATE chess_puzzles SET is_daily = 0', []);
      runSql('UPDATE chess_puzzles SET is_daily = 1, active = 1, updated_at = ? WHERE id = ?', [new Date().toISOString(), id]);
    });
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'puzzle.daily_set', id, 'Set as Puzzle of the Day');
    res.json({ ok: true });
  });

  router.post('/api/admin/puzzles/randomize-daily', requirePerm('puzzles.manage'), (req: MasterAuthedRequest, res) => {
    const active = queryAll<{ id: string; title: string }>('SELECT id, title FROM chess_puzzles WHERE active = 1');
    if (active.length === 0) {
      res.status(400).json({ error: 'No active puzzles available.' });
      return;
    }
    const pick = active[Math.floor(Math.random() * active.length)];
    runTransaction(() => {
      runSql('UPDATE chess_puzzles SET is_daily = 0', []);
      runSql('UPDATE chess_puzzles SET is_daily = 1, updated_at = ? WHERE id = ?', [new Date().toISOString(), pick.id]);
    });
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'puzzle.daily_randomized', pick.id, pick.title);
    res.json({ ok: true, puzzle: pick });
  });

  router.delete('/api/admin/puzzles/:id', requirePerm('puzzles.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM chess_puzzles WHERE id = ?', [id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'puzzle.deleted', id, 'Deleted puzzle');
    res.json({ ok: true });
  });

  /* ================= GAME LIBRARY (PGN) ================= */
  router.get('/api/admin/games', requirePerm('games.manage'), (_req, res) => {
    res.json({ games: queryAll<Record<string, unknown>>('SELECT * FROM game_library ORDER BY featured DESC, created_at DESC') });
  });

  router.post('/api/admin/games', requirePerm('games.manage'), (req: MasterAuthedRequest, res) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(140),
        whitePlayer: z.string().trim().min(1).max(80),
        blackPlayer: z.string().trim().min(1).max(80),
        event: z.string().max(100).optional().default(''),
        year: z.number().int().min(1400).max(2100).optional().default(new Date().getFullYear()),
        result: z.string().max(16).optional().default('*'),
        openingEco: z.string().max(12).optional().default(''),
        pgn: z.string().trim().min(4).max(15000),
        notes: z.string().max(2000).optional().default(''),
        featured: z.boolean().default(false),
        accessTier: z.enum(['free', 'premium']).default('free'),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid PGN game details.' });
      return;
    }
    const id = makeId('gm');
    const now = new Date().toISOString();
    runSql(
      'INSERT INTO game_library (id, title, white_player, black_player, event, year, result, opening_eco, pgn, notes, featured, access_tier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, parsed.data.title, parsed.data.whitePlayer, parsed.data.blackPlayer, parsed.data.event, parsed.data.year, parsed.data.result, parsed.data.openingEco, parsed.data.pgn, parsed.data.notes, parsed.data.featured ? 1 : 0, parsed.data.accessTier, now]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'game.created', id, parsed.data.title);
    res.status(201).json({ id });
  });

  router.patch('/api/admin/games/:id', requirePerm('games.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const cur = queryOne<Record<string, unknown>>('SELECT * FROM game_library WHERE id = ?', [id]);
    if (!cur) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const b = req.body || {};
    runSql(
      'UPDATE game_library SET featured = ?, access_tier = ?, notes = ? WHERE id = ?',
      [
        typeof b.featured === 'boolean' ? (b.featured ? 1 : 0) : Number(cur.featured),
        b.accessTier === 'premium' ? 'premium' : b.accessTier === 'free' ? 'free' : String(cur.access_tier),
        typeof b.notes === 'string' ? b.notes.slice(0, 2000) : String(cur.notes || ''),
        id,
      ]
    );
    res.json({ ok: true });
  });

  router.delete('/api/admin/games/:id', requirePerm('games.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM game_library WHERE id = ?', [id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'game.deleted', id, 'Deleted game from library');
    res.json({ ok: true });
  });

  /* ================= COMMUNITY & MODERATION ================= */
  router.get('/api/admin/moderation', requirePerm('moderation.manage'), (_req, res) => {
    res.json({
      items: queryAll<Record<string, unknown>>('SELECT * FROM community_items ORDER BY created_at DESC LIMIT 100'),
      rules: queryAll<Record<string, unknown>>('SELECT * FROM moderation_rules ORDER BY created_at DESC'),
      history: queryAll<Record<string, unknown>>('SELECT * FROM moderation_history ORDER BY created_at DESC LIMIT 60'),
    });
  });

  router.patch('/api/admin/moderation/items/:id', requirePerm('moderation.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const parsed = z.object({ status: z.enum(['approved', 'rejected', 'flagged', 'pending']), notes: z.string().max(400).optional().default('') }).safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const now = new Date().toISOString();
    runSql('UPDATE community_items SET status = ?, updated_at = ? WHERE id = ?', [parsed.data.status, now, id]);
    const actor = getActorInfo(req.userId!);
    runSql(
      'INSERT INTO moderation_history (id, item_id, actor_id, actor_name, action, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [makeId('mh'), id, req.userId!, actor?.name || 'Moderator', `status.${parsed.data.status}`, parsed.data.notes, now]
    );
    writeAuditLog(req.userId!, actor?.name || 'Moderator', 'moderation.updated', id, `status=${parsed.data.status}`);
    res.json({ ok: true });
  });

  router.post('/api/admin/moderation/rules', requirePerm('moderation.manage'), (req: MasterAuthedRequest, res) => {
    const parsed = z.object({ pattern: z.string().trim().min(2).max(100), action: z.enum(['flag', 'reject']).default('flag') }).safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid filter rule.' });
      return;
    }
    const id = makeId('mr');
    runSql('INSERT INTO moderation_rules (id, pattern, action, active, created_at) VALUES (?, ?, ?, 1, ?)', [id, parsed.data.pattern, parsed.data.action, new Date().toISOString()]);
    res.status(201).json({ id });
  });

  router.delete('/api/admin/moderation/rules/:id', requirePerm('moderation.manage'), (req, res) => {
    runSql('DELETE FROM moderation_rules WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  /* ================= ANNOUNCEMENTS ================= */
  router.get('/api/admin/announcements', requirePerm('announcements.manage'), (_req, res) => {
    res.json({ announcements: queryAll<Record<string, unknown>>('SELECT * FROM announcements ORDER BY created_at DESC') });
  });

  router.post('/api/admin/announcements', requirePerm('announcements.manage'), (req: MasterAuthedRequest, res) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(120),
        message: z.string().trim().min(2).max(500),
        severity: z.enum(['info', 'success', 'warning', 'critical']).default('info'),
        active: z.boolean().default(true),
        startsAt: z.string().nullable().optional(),
        expiresAt: z.string().nullable().optional(),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid announcement.' });
      return;
    }
    const id = makeId('ann');
    runSql(
      'INSERT INTO announcements (id, title, message, severity, active, starts_at, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, parsed.data.title, parsed.data.message, parsed.data.severity, parsed.data.active ? 1 : 0, parsed.data.startsAt || null, parsed.data.expiresAt || null, new Date().toISOString()]
    );
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'announcement.created', id, parsed.data.title);
    res.status(201).json({ id });
  });

  router.patch('/api/admin/announcements/:id', requirePerm('announcements.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const active = Boolean(req.body?.active);
    runSql('UPDATE announcements SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'announcement.toggled', id, `active=${active}`);
    res.json({ ok: true });
  });

  router.delete('/api/admin/announcements/:id', requirePerm('announcements.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM announcements WHERE id = ?', [id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'announcement.deleted', id, 'Deleted announcement');
    res.json({ ok: true });
  });

  /* ================= SEO MANAGEMENT ================= */
  router.get('/api/admin/seo', requirePerm('seo.manage'), (_req, res) => {
    const seo = getSetting<Record<string, unknown>>('seo_global', {});
    const redirects = queryAll<Record<string, unknown>>('SELECT * FROM seo_redirects ORDER BY created_at DESC');
    const openings = getAllOpenings(true);
    const missingMeta = openings.filter((o) => !o.summary || o.summary.trim().length < 25).map((o) => ({ id: o.id, name: o.name, issue: 'Short/missing description' }));
    const tutorials = queryAll<{ id: string; title: string; content_md: string }>('SELECT id, title, content_md FROM tutorials');
    const missingTutorialDesc = tutorials.filter((t) => !t.content_md || t.content_md.trim().length < 30).map((t) => ({ id: t.id, name: t.title, issue: 'Short lesson copy' }));
    res.json({ seo, redirects, issues: [...missingMeta, ...missingTutorialDesc] });
  });

  router.put('/api/admin/seo', requirePerm('seo.manage'), (req: MasterAuthedRequest, res) => {
    const body = req.body || {};
    const cur = getSetting<Record<string, unknown>>('seo_global', {});
    const next = {
      ...cur,
      metaTitle: String(body.metaTitle ?? cur.metaTitle ?? '').slice(0, 120),
      metaDescription: String(body.metaDescription ?? cur.metaDescription ?? '').slice(0, 320),
      canonicalUrl: String(body.canonicalUrl ?? cur.canonicalUrl ?? '').slice(0, 300),
      ogImageUrl: String(body.ogImageUrl ?? cur.ogImageUrl ?? '').slice(0, 400),
      robotsTxt: String(body.robotsTxt ?? cur.robotsTxt ?? '').slice(0, 2000),
      schemaOrgType: String(body.schemaOrgType ?? cur.schemaOrgType ?? 'EducationalOrganization').slice(0, 60),
    };
    setSetting('seo_global', next);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'seo.updated', 'seo_global', next.metaTitle);
    res.json({ seo: next });
  });

  router.post('/api/admin/seo/redirects', requirePerm('seo.manage'), (req: MasterAuthedRequest, res) => {
    const parsed = z.object({ fromPath: z.string().trim().startsWith('/'), toPath: z.string().trim().startsWith('/'), statusCode: z.enum(['301', '302']).optional().default('301') }).safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Paths must start with /' });
      return;
    }
    const id = makeId('red');
    runSql('INSERT OR REPLACE INTO seo_redirects (id, from_path, to_path, status_code, created_at) VALUES (?, ?, ?, ?, ?)', [id, parsed.data.fromPath, parsed.data.toPath, Number(parsed.data.statusCode), new Date().toISOString()]);
    res.status(201).json({ id });
  });

  router.delete('/api/admin/seo/redirects/:id', requirePerm('seo.manage'), (req, res) => {
    runSql('DELETE FROM seo_redirects WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  /* ================= MEDIA LIBRARY ================= */
  router.get('/api/admin/media', requirePerm('media.manage'), (_req, res) => {
    res.json({ assets: queryAll<Record<string, unknown>>('SELECT * FROM media_assets ORDER BY created_at DESC') });
  });

  router.post('/api/admin/media', requirePerm('media.manage'), (req: MasterAuthedRequest, res) => {
    const parsed = z.object({ name: z.string().trim().min(1).max(120), kind: z.enum(['image', 'diagram', 'document']).default('image'), url: z.string().trim().url().max(600), altText: z.string().max(240).optional().default(''), tags: z.string().max(200).optional().default('') }).safeParse(req.body || {});
    if (!parsed.success || (!parsed.data.url.startsWith('https://') && !parsed.data.url.startsWith('http://'))) {
      res.status(400).json({ error: 'Provide a valid HTTP/HTTPS asset URL.' });
      return;
    }
    const id = makeId('med');
    runSql('INSERT INTO media_assets (id, name, kind, url, alt_text, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, parsed.data.name, parsed.data.kind, parsed.data.url, parsed.data.altText, parsed.data.tags, new Date().toISOString()]);
    res.status(201).json({ id });
  });

  router.delete('/api/admin/media/:id', requirePerm('media.manage'), (req, res) => {
    runSql('DELETE FROM media_assets WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  /* ================= EMAIL TEMPLATES ================= */
  router.get('/api/admin/emails', requirePerm('emails.manage'), (_req, res) => {
    res.json({ templates: queryAll<Record<string, unknown>>('SELECT * FROM email_templates ORDER BY key ASC') });
  });

  router.put('/api/admin/emails/:key', requirePerm('emails.manage'), (req: MasterAuthedRequest, res) => {
    const key = String(req.params.key);
    const parsed = z.object({ subject: z.string().trim().min(2).max(180), body: z.string().trim().min(2).max(4000), enabled: z.boolean() }).safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email template.' });
      return;
    }
    runSql('UPDATE email_templates SET subject = ?, body = ?, enabled = ?, updated_at = ? WHERE key = ?', [parsed.data.subject, parsed.data.body, parsed.data.enabled ? 1 : 0, new Date().toISOString(), key]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'email_template.updated', key, parsed.data.subject);
    res.json({ ok: true });
  });

  /* ================= AUTOMATION RULES ================= */
  router.get('/api/admin/automations', requirePerm('automations.manage'), (_req, res) => {
    res.json({ rules: queryAll<Record<string, unknown>>('SELECT * FROM automation_rules ORDER BY created_at ASC') });
  });

  router.patch('/api/admin/automations/:id', requirePerm('automations.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const enabled = Boolean(req.body?.enabled);
    runSql('UPDATE automation_rules SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'automation.toggled', id, `enabled=${enabled}`);
    res.json({ ok: true });
  });

  router.post('/api/admin/automations/:id/run', requirePerm('automations.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const now = new Date().toISOString();
    let result = 'Rule executed.';
    if (id === 'auto_daily_puzzle') {
      const active = queryAll<{ id: string; title: string }>('SELECT id, title FROM chess_puzzles WHERE active = 1');
      if (active.length > 0) {
        const pick = active[Math.floor(Math.random() * active.length)];
        runTransaction(() => {
          runSql('UPDATE chess_puzzles SET is_daily = 0', []);
          runSql('UPDATE chess_puzzles SET is_daily = 1, updated_at = ? WHERE id = ?', [now, pick.id]);
        });
        result = `Published Puzzle of the Day: ${pick.title}`;
      }
    } else if (id === 'auto_archive_notices') {
      runSql('UPDATE announcements SET active = 0 WHERE active = 1 AND expires_at IS NOT NULL AND expires_at < ?', [now]);
      result = 'Archived any expired announcements.';
    } else {
      result = 'Checked rules and logged execution.';
    }
    runSql('UPDATE automation_rules SET last_run_at = ?, run_count = run_count + 1 WHERE id = ?', [now, id]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'automation.executed', id, result);
    res.json({ ok: true, result });
  });

  /* ================= SECURITY, SESSIONS & IMPERSONATION ================= */
  router.get('/api/admin/security', requirePerm('security.manage'), (_req, res) => {
    const policy = getSetting<Record<string, unknown>>('security_policy', {});
    const sessions = queryAll<{ token: string; user_id: string; expires_at: string; name: string; email: string; role: string }>(
      `SELECT s.token, s.user_id, s.expires_at, u.name, u.email, u.role
       FROM academy_sessions s JOIN academy_users u ON u.id = s.user_id
       ORDER BY s.expires_at DESC LIMIT 40`
    ).map((s) => ({
      tokenPreview: `${s.token.slice(0, 6)}…${s.token.slice(-4)}`,
      userId: s.user_id,
      name: s.name,
      email: s.email,
      role: s.role,
      expiresAt: s.expires_at,
    }));
    const loginEvents = queryAll<Record<string, unknown>>('SELECT * FROM admin_login_events ORDER BY created_at DESC LIMIT 50');
    res.json({ policy, sessions, loginEvents });
  });

  router.put('/api/admin/security/policy', requirePerm('security.manage'), (req: MasterAuthedRequest, res) => {
    const b = req.body || {};
    const next = {
      requireAdmin2FA: Boolean(b.requireAdmin2FA),
      sessionTimeoutHours: Math.max(1, Math.min(720, Number(b.sessionTimeoutHours) || 336)),
      maxFailedLogins: Math.max(3, Math.min(20, Number(b.maxFailedLogins) || 5)),
      allowImpersonation: Boolean(b.allowImpersonation),
      autoBackupSchedule: ['off', 'daily', 'weekly'].includes(b.autoBackupSchedule) ? b.autoBackupSchedule : 'weekly',
    };
    setSetting('security_policy', next);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'security.policy_updated', 'security_policy', `2FA=${next.requireAdmin2FA}, maxFailed=${next.maxFailedLogins}`);
    res.json({ policy: next });
  });

  router.post('/api/admin/sessions/revoke-user/:userId', requirePerm('security.manage'), (req: MasterAuthedRequest, res) => {
    const targetId = String(req.params.userId);
    runSql('DELETE FROM academy_sessions WHERE user_id = ?', [targetId]);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'security.sessions_revoked', targetId, 'Revoked all sessions for user');
    res.json({ ok: true });
  });

  router.post('/api/admin/sessions/revoke-all-other', requirePerm('security.manage'), (req: MasterAuthedRequest, res) => {
    if (req.token) {
      runSql('DELETE FROM academy_sessions WHERE token != ?', [req.token]);
    }
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'security.all_other_sessions_revoked', 'academy_sessions', 'Signed out all other active sessions');
    res.json({ ok: true });
  });

  // Read-only "View as User" snapshot (strictly logged, never replaces admin session!)
  router.get('/api/admin/impersonate/:userId', requirePerm('impersonate.view'), (req: MasterAuthedRequest, res) => {
    const policy = getSetting<{ allowImpersonation?: boolean }>('security_policy', { allowImpersonation: true });
    if (policy.allowImpersonation === false) {
      res.status(403).json({ error: 'Read-only View as User is disabled in Security Policy.' });
      return;
    }
    const targetId = String(req.params.userId);
    const target = deps.loadUserState(targetId);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'admin.impersonate_view', targetId, `Read-only preview of ${target.email}`);
    const unlocks = queryAll<{ opening_id: string }>('SELECT opening_id FROM user_opening_unlocks WHERE user_id = ?', [targetId]).map((u) => u.opening_id);
    const balance = queryOne<{ points_balance: number }>('SELECT points_balance FROM academy_users WHERE id = ?', [targetId])?.points_balance || 0;
    res.json({
      readOnly: true,
      user: target,
      pointsBalance: balance,
      unlockedOpenings: unlocks,
    });
  });

  /* ================= DATABASE BACKUPS & EXPORT ================= */
  router.get('/api/admin/backups', requirePerm('backups.manage'), (_req, res) => {
    const rows = queryAll<{ id: string; label: string; size_bytes: number; actor_name: string; created_at: string }>(
      'SELECT id, label, size_bytes, actor_name, created_at FROM db_backups ORDER BY created_at DESC'
    );
    res.json({ backups: rows });
  });

  router.post('/api/admin/backups', requirePerm('backups.manage'), (req: MasterAuthedRequest, res) => {
    const label = String(req.body?.label || `Snapshot ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`).slice(0, 80);
    const snapshot = {
      createdAt: new Date().toISOString(),
      openings: queryAll('SELECT * FROM openings'),
      tutorials: queryAll('SELECT * FROM tutorials'),
      point_rules: queryAll('SELECT * FROM point_rules'),
      chess_puzzles: queryAll('SELECT * FROM chess_puzzles'),
      game_library: queryAll('SELECT * FROM game_library'),
      announcements: queryAll('SELECT * FROM announcements'),
      platform_settings: queryAll('SELECT * FROM platform_settings'),
      seo_redirects: queryAll('SELECT * FROM seo_redirects'),
    };
    const json = JSON.stringify(snapshot);
    const id = makeId('bkp');
    const actor = getActorInfo(req.userId!);
    runSql(
      'INSERT INTO db_backups (id, label, size_bytes, snapshot_json, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, label, Buffer.byteLength(json, 'utf8'), json, actor?.name || 'Admin', snapshot.createdAt]
    );
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'backup.created', id, `${label} (${Buffer.byteLength(json, 'utf8')} bytes)`);
    res.status(201).json({ id, label, sizeBytes: Buffer.byteLength(json, 'utf8') });
  });

  router.post('/api/admin/backups/:id/restore', requirePerm('backups.manage'), (req: MasterAuthedRequest, res) => {
    const id = String(req.params.id);
    const row = queryOne<{ label: string; snapshot_json: string }>('SELECT label, snapshot_json FROM db_backups WHERE id = ?', [id]);
    if (!row) {
      res.status(404).json({ error: 'Backup not found.' });
      return;
    }
    const snap = JSON.parse(row.snapshot_json) as Record<string, Record<string, unknown>[]>;
    runTransaction(() => {
      if (Array.isArray(snap.platform_settings)) {
        runSql('DELETE FROM platform_settings', []);
        for (const r of snap.platform_settings) {
          runSql('INSERT INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, ?)', [String(r.key), String(r.value_json), String(r.updated_at)]);
        }
      }
      if (Array.isArray(snap.announcements)) {
        runSql('DELETE FROM announcements', []);
        for (const r of snap.announcements) {
          runSql('INSERT INTO announcements (id, title, message, severity, active, starts_at, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [String(r.id), String(r.title), String(r.message), String(r.severity), Number(r.active), r.starts_at ? String(r.starts_at) : null, r.expires_at ? String(r.expires_at) : null, String(r.created_at)]);
        }
      }
      if (Array.isArray(snap.chess_puzzles)) {
        runSql('DELETE FROM chess_puzzles', []);
        for (const r of snap.chess_puzzles) {
          runSql('INSERT INTO chess_puzzles (id, title, theme, difficulty, fen, solution_san, hint, explanation, is_daily, active, attempts, solved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [String(r.id), String(r.title), String(r.theme), String(r.difficulty), String(r.fen), String(r.solution_san), String(r.hint || ''), String(r.explanation || ''), Number(r.is_daily || 0), Number(r.active ?? 1), Number(r.attempts || 0), Number(r.solved || 0), String(r.created_at), String(r.updated_at)]);
        }
      }
    });
    const actor = getActorInfo(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'backup.restored', id, `Restored ${row.label}`);
    res.json({ ok: true, label: row.label });
  });

  router.get('/api/admin/backups/:id/download', requirePerm('backups.manage'), (req, res) => {
    const id = String(req.params.id);
    const row = queryOne<{ label: string; snapshot_json: string }>('SELECT label, snapshot_json FROM db_backups WHERE id = ?', [id]);
    if (!row) {
      res.status(404).json({ error: 'Backup not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="gambit-backup-${id}.json"`);
    res.send(row.snapshot_json);
  });

  router.get('/api/admin/export/:entity', requirePerm('backups.manage'), (req, res) => {
    const entity = String(req.params.entity);
    if (entity === 'users') {
      const rows = queryAll<Record<string, unknown>>('SELECT id, name, email, role, rbac_role, status, xp, points_balance, created_at FROM academy_users');
      const header = ['id', 'name', 'email', 'role', 'rbac_role', 'status', 'xp', 'points_balance', 'created_at'].join(',');
      const csv = [header, ...rows.map((r) => ['id', 'name', 'email', 'role', 'rbac_role', 'status', 'xp', 'points_balance', 'created_at'].map((k) => csvCell(r[k])).join(','))].join('\n');
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="gambit-users.csv"');
      res.send(csv);
      return;
    }
    if (entity === 'puzzles') {
      res.json(queryAll('SELECT * FROM chess_puzzles'));
      return;
    }
    if (entity === 'games') {
      res.json(queryAll('SELECT * FROM game_library'));
      return;
    }
    if (entity === 'openings') {
      res.json(getAllOpenings(true));
      return;
    }
    res.status(400).json({ error: 'Unsupported export entity.' });
  });

  /* ================= GLOBAL WEBSITE SETTINGS ================= */
  router.get('/api/admin/site-settings', requirePerm('settings.manage'), (_req, res) => {
    res.json({ site: getSetting<Record<string, unknown>>('site_global', {}) });
  });

  router.put('/api/admin/site-settings', requirePerm('settings.manage'), (req: MasterAuthedRequest, res) => {
    const b = req.body || {};
    const cur = getSetting<Record<string, unknown>>('site_global', {});
    const next = {
      ...cur,
      siteName: String(b.siteName ?? cur.siteName ?? 'Gambit Academy').slice(0, 60),
      tagline: String(b.tagline ?? cur.tagline ?? '').slice(0, 140),
      logoUrl: String(b.logoUrl ?? cur.logoUrl ?? '').slice(0, 400),
      primaryAccent: String(b.primaryAccent ?? cur.primaryAccent ?? '#E5B85C').slice(0, 20),
      footerText: String(b.footerText ?? cur.footerText ?? '').slice(0, 200),
      registrationEnabled: typeof b.registrationEnabled === 'boolean' ? b.registrationEnabled : cur.registrationEnabled !== false,
      maintenanceMode: typeof b.maintenanceMode === 'boolean' ? b.maintenanceMode : Boolean(cur.maintenanceMode),
      maintenanceMessage: String(b.maintenanceMessage ?? cur.maintenanceMessage ?? '').slice(0, 300),
      emergencyLockdown: typeof b.emergencyLockdown === 'boolean' ? b.emergencyLockdown : Boolean(cur.emergencyLockdown),
      featureFlags: typeof b.featureFlags === 'object' && b.featureFlags ? b.featureFlags : cur.featureFlags || {},
    };
    setSetting('site_global', next);
    const actor = getActorInfo(req.userId!);
    writeAuditLog(
      req.userId!,
      actor?.name || 'Admin',
      'site_settings.updated',
      'site_global',
      `name=${next.siteName}, maintenance=${next.maintenanceMode}, lockdown=${next.emergencyLockdown}`
    );
    res.json({ site: next });
  });

  return router;
}
