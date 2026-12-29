import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getAllOpenings, persistDb, queryAll, queryOne, runSql, writeAuditLog } from './chessDb.ts';
import { computeCompleteness, OPENING_BREAKDOWNS, validateBreakdownMoves } from '../chess/openingBreakdowns.ts';
import type { OpeningBreakdown } from '../chess/types.ts';

interface BreakdownAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface OpeningBreakdownRouterDeps {
  requireAuth: (req: Request, res: Response, next: NextFunction) => void;
}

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

const mistakeSchema = z.object({
  title: z.string().trim().min(2).max(160),
  badMove: z.string().trim().max(120).optional(),
  whyBad: z.string().trim().min(4).max(600),
  opponentPunishment: z.string().trim().max(600).optional(),
  howToAvoid: z.string().trim().max(600).optional(),
  demoMoves: z.array(z.string().trim().min(1).max(16)).max(40).optional(),
});

const variationGuideSchema = z.object({
  name: z.string().trim().min(2).max(120),
  moves: z.array(z.string().trim().min(1).max(16)).min(1).max(50),
  difference: z.string().trim().min(4).max(400),
  objective: z.string().trim().min(4).max(400),
  pros: z.string().trim().min(2).max(300),
  cons: z.string().trim().min(2).max(300),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  beginnerRecommended: z.boolean(),
});

const exampleGameSchema = z
  .object({
    isHistorical: z.boolean(),
    title: z.string().trim().min(2).max(160),
    players: z.string().trim().min(2).max(160),
    event: z.string().trim().min(2).max(160),
    year: z.number().int().min(1400).max(2100).optional(),
    result: z.string().trim().max(24).optional(),
    moves: z.array(z.string().trim().min(1).max(16)).min(2).max(120),
    turningPointMove: z.number().int().min(1).max(120),
    keyLesson: z.string().trim().min(4).max(600),
    notes: z.string().trim().max(600),
  })
  .nullable()
  .optional();

const comparisonItemSchema = z.object({
  openingId: z.string().trim().min(1).max(80),
  similarity: z.string().trim().min(2).max(300),
  difference: z.string().trim().min(2).max(300),
  moreAggressive: z.string().trim().min(2).max(100),
  easierForBeginners: z.string().trim().min(2).max(100),
  moreMemorization: z.string().trim().min(2).max(100),
  morePositional: z.string().trim().min(2).max(100),
});

const breakdownUpdateSchema = z.object({
  alternativeNames: z.array(z.string().trim().min(1).max(80)).max(12),
  playingStyle: z.string().trim().min(2).max(120),
  styleTags: z
    .array(z.enum(['attacking', 'positional', 'tactical', 'solid', 'counterattacking', 'gambit', 'system']))
    .min(1)
    .max(5),
  difficultyRating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  estimatedLearningMinutes: z.number().int().min(5).max(300),
  essentialMovesCount: z.number().int().min(2).max(30),
  strategyPreview: z.string().trim().min(10).max(360),
  whatIsItAbout: z.string().trim().min(20).max(2000),
  strategy: z.object({
    whitePlan: z.string().trim().min(5).max(800),
    blackPlan: z.string().trim().min(5).max(800),
    centralSquares: z.array(z.string().trim().min(2).max(4)).max(12),
    developmentOrder: z.string().trim().min(4).max(400),
    piecePlacement: z.string().trim().min(4).max(500),
    attackTiming: z.string().trim().min(4).max(400),
    castlingAndKingSafety: z.string().trim().min(4).max(500),
    pawnStructure: z.string().trim().min(4).max(500),
    longTermObjectives: z.string().trim().min(4).max(500),
  }),
  advantages: z.array(z.string().trim().min(4).max(300)).min(1).max(12),
  disadvantages: z.array(z.string().trim().min(4).max(300)).min(1).max(12),
  whoShouldPlay: z.object({
    idealPlayer: z.string().trim().min(4).max(400),
    beginnerFriendly: z.boolean(),
    stylePreference: z.string().trim().min(4).max(300),
    memorizationLoad: z.enum(['Low', 'Moderate', 'High', 'Very High']),
    mistakeForgiveness: z.enum(['High', 'Moderate', 'Low']),
    recommendedFor: z.string().trim().min(4).max(300),
    considerInstead: z.string().trim().min(4).max(300),
  }),
  middlegamePlans: z.object({
    white: z.array(z.string().trim().min(4).max(300)).min(1).max(8),
    black: z.array(z.string().trim().min(4).max(300)).min(1).max(8),
    pawnBreaks: z.array(z.string().trim().min(2).max(80)).max(12),
    typicalExchanges: z.string().trim().min(4).max(500),
    weaknessesToTarget: z.string().trim().min(4).max(500),
  }),
  mistakesToAvoid: z.array(mistakeSchema).min(1).max(12),
  variationGuides: z.array(variationGuideSchema).min(1).max(12),
  exampleGame: exampleGameSchema,
  prerequisites: z.array(z.string().trim().min(2).max(160)).max(10),
  comparisons: z.array(comparisonItemSchema).max(8),
  nextOpenings: z.array(z.string().trim().min(1).max(80)).max(8),
  theoryNotes: z.string().trim().max(800).optional(),
  status: z.enum(['published', 'draft']).default('published'),
});

interface DbBreakdownRow {
  opening_id: string;
  payload_json: string;
  status: string;
  completeness: string;
  views_count: number;
  practice_sessions: number;
  updated_at: string;
}

export function createOpeningBreakdownRouter(deps: OpeningBreakdownRouterDeps): Router {
  const router = Router();
  const { requireAuth } = deps;

  const requirePerm = (perm: string) => [
    requireAuth,
    (req: BreakdownAuthedRequest, res: Response, next: NextFunction) => {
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

  // Public summary list for opening cards (lightweight)
  router.get('/api/opening-breakdowns', (_req, res) => {
    const rows = queryAll<DbBreakdownRow>(
      'SELECT opening_id, payload_json, status, completeness, views_count, practice_sessions, updated_at FROM opening_breakdowns ORDER BY opening_id ASC'
    );
    const summaries = rows.map((row) => {
      let parsed: OpeningBreakdown | null = null;
      try {
        parsed = JSON.parse(row.payload_json) as OpeningBreakdown;
      } catch {
        parsed = OPENING_BREAKDOWNS[row.opening_id] ?? null;
      }
      return {
        openingId: row.opening_id,
        strategyPreview: parsed?.strategyPreview || '',
        playingStyle: parsed?.playingStyle || '',
        styleTags: parsed?.styleTags || [],
        difficultyRating: parsed?.difficultyRating ?? 2,
        estimatedLearningMinutes: parsed?.estimatedLearningMinutes ?? 25,
        memorizationLoad: parsed?.whoShouldPlay?.memorizationLoad || 'Moderate',
        beginnerFriendly: Boolean(parsed?.whoShouldPlay?.beginnerFriendly),
        status: row.status === 'draft' ? 'draft' : 'published',
        completeness: row.completeness,
        viewsCount: Number(row.views_count || 0),
        practiceSessions: Number(row.practice_sessions || 0),
        updatedAt: row.updated_at,
      };
    });
    res.json({ summaries });
  });

  // Public single breakdown + increment view count
  router.get('/api/opening-breakdowns/:id', (req, res) => {
    const openingId = String(req.params.id || '').trim().slice(0, 80);
    if (!openingId) {
      res.status(400).json({ error: 'Invalid opening ID.' });
      return;
    }
    const row = queryOne<DbBreakdownRow>(
      'SELECT opening_id, payload_json, status, completeness, views_count, practice_sessions, updated_at FROM opening_breakdowns WHERE opening_id = ?',
      [openingId]
    );
    if (!row) {
      const fallback = OPENING_BREAKDOWNS[openingId];
      if (!fallback) {
        res.status(404).json({ error: 'Opening breakdown not found.' });
        return;
      }
      res.json({ breakdown: fallback, viewsCount: 0, practiceSessions: 0, status: 'published', completeness: computeCompleteness(fallback) });
      return;
    }

    runSql('UPDATE opening_breakdowns SET views_count = views_count + 1 WHERE opening_id = ?', [openingId]);
    let parsed: OpeningBreakdown;
    try {
      parsed = JSON.parse(row.payload_json) as OpeningBreakdown;
    } catch {
      parsed = OPENING_BREAKDOWNS[openingId];
    }

    res.json({
      breakdown: {
        ...parsed,
        openingId: row.opening_id,
        published: row.status !== 'draft',
        completenessStatus: (row.completeness as OpeningBreakdown['completenessStatus']) || 'complete',
        updatedAt: row.updated_at,
      },
      status: row.status,
      completeness: row.completeness,
      viewsCount: Number(row.views_count || 0) + 1,
      practiceSessions: Number(row.practice_sessions || 0),
    });
  });

  // Track when a user jumps from a strategy guide into active practice
  router.post('/api/opening-breakdowns/:id/practice', (req, res) => {
    const openingId = String(req.params.id || '').trim().slice(0, 80);
    if (!openingId) {
      res.status(400).json({ error: 'Invalid opening ID.' });
      return;
    }
    const exists = queryOne<{ opening_id: string }>(
      'SELECT opening_id FROM opening_breakdowns WHERE opening_id = ?',
      [openingId]
    );
    if (!exists) {
      res.status(404).json({ error: 'Opening breakdown not found.' });
      return;
    }
    runSql('UPDATE opening_breakdowns SET practice_sessions = practice_sessions + 1 WHERE opening_id = ?', [openingId]);
    persistDb();
    res.json({ ok: true });
  });

  // Admin: list all 38 openings with breakdown details, metrics, and legal-move validation status
  router.get('/api/admin/opening-breakdowns', ...requirePerm('openings.manage'), (_req, res) => {
    const openings = getAllOpenings(true);
    const rows = queryAll<DbBreakdownRow>(
      'SELECT opening_id, payload_json, status, completeness, views_count, practice_sessions, updated_at FROM opening_breakdowns'
    );
    const rowMap = new Map(rows.map((r) => [r.opening_id, r]));

    const items = openings.map((op) => {
      const row = rowMap.get(op.id);
      let breakdown: OpeningBreakdown | null = null;
      if (row) {
        try {
          breakdown = JSON.parse(row.payload_json) as OpeningBreakdown;
        } catch {
          breakdown = OPENING_BREAKDOWNS[op.id] ?? null;
        }
      } else {
        breakdown = OPENING_BREAKDOWNS[op.id] ?? null;
      }

      const validation = breakdown ? validateBreakdownMoves(breakdown) : null;
      return {
        openingId: op.id,
        name: op.name,
        eco: op.eco,
        side: op.side,
        category: op.category,
        difficulty: op.difficulty,
        status: row ? row.status : breakdown ? 'published' : 'draft',
        completeness: breakdown ? computeCompleteness(breakdown) : 'needs_review',
        viewsCount: row ? Number(row.views_count || 0) : 0,
        practiceSessions: row ? Number(row.practice_sessions || 0) : 0,
        updatedAt: row?.updated_at || breakdown?.updatedAt || '',
        validationValid: validation ? validation.valid : false,
        validationIssueCount: validation ? validation.issues.length : 0,
        totalLinesChecked: validation ? validation.totalLinesChecked : 0,
        breakdown,
      };
    });

    res.json({ items });
  });

  // Admin: validate all embedded move sequences for an opening breakdown
  router.post('/api/admin/opening-breakdowns/:id/validate', ...requirePerm('openings.manage'), (req: BreakdownAuthedRequest, res) => {
    const openingId = String(req.params.id || '').trim().slice(0, 80);
    const candidate = req.body?.breakdown as OpeningBreakdown | undefined;
    let breakdown: OpeningBreakdown | null = null;

    if (candidate && typeof candidate === 'object') {
      breakdown = { ...candidate, openingId };
    } else {
      const row = queryOne<DbBreakdownRow>('SELECT payload_json FROM opening_breakdowns WHERE opening_id = ?', [openingId]);
      if (row) {
        try {
          breakdown = JSON.parse(row.payload_json) as OpeningBreakdown;
        } catch {
          breakdown = null;
        }
      }
      if (!breakdown) breakdown = OPENING_BREAKDOWNS[openingId] ?? null;
    }

    if (!breakdown) {
      res.status(404).json({ error: 'Opening breakdown not found.' });
      return;
    }

    const result = validateBreakdownMoves(breakdown);
    res.json(result);
  });

  // Admin: save / publish / save draft for an opening breakdown
  router.put('/api/admin/opening-breakdowns/:id', ...requirePerm('openings.manage'), (req: BreakdownAuthedRequest, res) => {
    const openingId = String(req.params.id || '').trim().slice(0, 80);
    const openingExists = queryOne<{ id: string; name: string }>('SELECT id, name FROM openings WHERE id = ?', [openingId]);
    if (!openingExists) {
      res.status(404).json({ error: 'Opening not found.' });
      return;
    }

    const parsed = breakdownUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid opening breakdown payload.', issues: parsed.error.issues });
      return;
    }

    const { status, ...fields } = parsed.data;
    const now = new Date().toISOString();
    const breakdown: OpeningBreakdown = {
      ...fields,
      openingId,
      completenessStatus: 'complete',
      published: status === 'published',
      updatedAt: now,
    };

    const validation = validateBreakdownMoves(breakdown);
    if (status === 'published' && !validation.valid) {
      res.status(400).json({
        error: 'Cannot publish breakdown with illegal chess moves. Fix highlighted lines or save as draft.',
        validation,
      });
      return;
    }

    const completeness = computeCompleteness(breakdown);
    breakdown.completenessStatus = completeness;

    const existing = queryOne<{ opening_id: string }>(
      'SELECT opening_id FROM opening_breakdowns WHERE opening_id = ?',
      [openingId]
    );

    if (existing) {
      runSql(
        'UPDATE opening_breakdowns SET payload_json = ?, status = ?, completeness = ?, updated_at = ? WHERE opening_id = ?',
        [JSON.stringify(breakdown), status, completeness, now, openingId]
      );
    } else {
      runSql(
        'INSERT INTO opening_breakdowns (opening_id, payload_json, status, completeness, views_count, practice_sessions, updated_at) VALUES (?, ?, ?, ?, 0, 0, ?)',
        [openingId, JSON.stringify(breakdown), status, completeness, now]
      );
    }

    if (req.userId) {
      const actor = getActor(req.userId);
      writeAuditLog(
        req.userId,
        actor?.name || 'Admin',
        'opening_breakdown.update',
        openingId,
        `${status === 'published' ? 'Published' : 'Saved draft'} strategy guide for ${openingExists.name} (${completeness})`
      );
    }
    persistDb();

    res.json({ ok: true, breakdown, status, completeness, validation });
  });

  return router;
}
