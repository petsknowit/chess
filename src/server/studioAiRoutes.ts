import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { Chess } from 'chess.js';
import { GoogleGenAI } from '@google/genai';
import { getAllOpenings, queryAll, queryOne, runSql, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';

interface StudioAuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
  token?: string;
}

interface StudioRouterDeps {
  requireAuth: (req: StudioAuthedRequest, res: Response, next: NextFunction) => void;
}

const DEFAULT_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function getActor(userId: string): { permissions: string[]; name: string } | null {
  const row = queryOne<{ role: string; rbac_role: string; name: string }>(
    'SELECT role, rbac_role, name FROM academy_users WHERE id = ?',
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
  return { permissions, name: row.name };
}

function hasPerm(perms: string[], needed: string): boolean {
  return perms.includes('*') || perms.includes(needed);
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function validateFenStrict(fen: string): { valid: boolean; error?: string; turn?: 'w' | 'b'; isCheck?: boolean; isCheckmate?: boolean } {
  try {
    const chess = new Chess(fen.trim());
    const board = chess.board();
    let whiteKings = 0;
    let blackKings = 0;
    for (const row of board) {
      for (const sq of row) {
        if (sq?.type === 'k') {
          if (sq.color === 'w') whiteKings++;
          else blackKings++;
        }
      }
    }
    if (whiteKings !== 1 || blackKings !== 1) {
      return { valid: false, error: `Invalid king count (White: ${whiteKings}, Black: ${blackKings}).` };
    }
    return { valid: true, turn: chess.turn(), isCheck: chess.isCheck(), isCheckmate: chess.isCheckmate() };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid FEN syntax.' };
  }
}

function validateMoveSequenceStrict(
  startingFen: string,
  movesSan: string[]
): {
  valid: boolean;
  error?: string;
  endFen?: string;
  isCheckmate?: boolean;
  isCheck?: boolean;
  validatedMoves: { san: string; fen: string; from: string; to: string }[];
} {
  const fenCheck = validateFenStrict(startingFen);
  if (!fenCheck.valid) {
    return { valid: false, error: fenCheck.error, validatedMoves: [] };
  }
  const chess = new Chess(startingFen.trim());
  const validatedMoves: { san: string; fen: string; from: string; to: string }[] = [];
  for (let i = 0; i < movesSan.length; i++) {
    const raw = movesSan[i].replace(/^\d+\.+/, '').replace(/[!?]+$/g, '').trim();
    if (!raw) continue;
    try {
      const m = chess.move(raw);
      if (!m) {
        return { valid: false, error: `Illegal move "${movesSan[i]}" at step ${i + 1}.`, validatedMoves };
      }
      validatedMoves.push({ san: m.san, fen: chess.fen(), from: m.from, to: m.to });
    } catch {
      return { valid: false, error: `Illegal move "${movesSan[i]}" at step ${i + 1}.`, validatedMoves };
    }
  }
  return {
    valid: true,
    endFen: chess.fen(),
    isCheckmate: chess.isCheckmate(),
    isCheck: chess.isCheck(),
    validatedMoves,
  };
}

function parseJsonSafe<T>(text: string | undefined): T | null {
  if (!text) return null;
  try {
    const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```\s*$/, '');
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

function jaccardSimilarity(a: string, b: string): number {
  const sa = new Set(a.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  const sb = new Set(b.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const w of sa) if (sb.has(w)) inter++;
  return inter / (sa.size + sb.size - inter);
}

export function createStudioAiRouter(deps: StudioRouterDeps) {
  const router = express.Router();

  const requirePerm = (perm: string) => (req: StudioAuthedRequest, res: Response, next: NextFunction) => {
    deps.requireAuth(req, res, () => {
      const actor = getActor(req.userId!);
      if (!actor || !hasPerm(actor.permissions, perm)) {
        res.status(403).json({ error: `Permission required: ${perm}` });
        return;
      }
      next();
    });
  };

  /* ================= PUBLIC STUDIO FEEDS (FOR LEARNERS) ================= */
  router.get('/api/studio/trainers', (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const rows = type
      ? queryAll<Record<string, unknown>>(
          'SELECT * FROM trainer_exercises WHERE published = 1 AND trainer_type = ? ORDER BY created_at DESC',
          [type]
        )
      : queryAll<Record<string, unknown>>('SELECT * FROM trainer_exercises WHERE published = 1 ORDER BY trainer_type ASC, created_at DESC');
    res.json({ exercises: rows });
  });

  router.get('/api/studio/lessons', (_req, res) => {
    const rows = queryAll<Record<string, unknown>>(
      "SELECT * FROM studio_lessons WHERE status = 'published' ORDER BY updated_at DESC"
    );
    res.json({ lessons: rows });
  });

  /* ================= CHESS ENGINE VALIDATION & PGN EDITOR ================= */
  router.post('/api/admin/studio/validate-moves', requirePerm('tutorials.manage'), (req, res) => {
    const parsed = z
      .object({
        startingFen: z.string().min(10).max(120).default(DEFAULT_START_FEN),
        movesSan: z.array(z.string().max(20)).max(120).default([]),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid FEN and moves array.' });
      return;
    }
    const result = validateMoveSequenceStrict(parsed.data.startingFen, parsed.data.movesSan);
    res.json(result);
  });

  router.post('/api/admin/studio/pgn/validate', requirePerm('games.manage'), (req, res) => {
    const pgn = String(req.body?.pgn || '').trim();
    if (!pgn) {
      res.status(400).json({ error: 'Paste a PGN game to validate.' });
      return;
    }
    try {
      const chess = new Chess();
      chess.loadPgn(pgn);
      const history = chess.history({ verbose: true });
      const replay = new Chess();
      const positions = [replay.fen()];
      for (const m of history) {
        replay.move(m.san);
        positions.push(replay.fen());
      }
      res.json({
        valid: true,
        headers: chess.getHeaders(),
        moves: history.map((m) => m.san),
        positions,
        finalFen: chess.fen(),
        isCheckmate: chess.isCheckmate(),
      });
    } catch (err) {
      res.json({
        valid: false,
        error: err instanceof Error ? err.message : 'Unable to parse PGN.',
        moves: [],
        positions: [],
      });
    }
  });

  /* ================= POSITION LIBRARY & FEN MANAGER ================= */
  router.get('/api/admin/studio/positions', requirePerm('tutorials.manage'), (_req, res) => {
    res.json({
      positions: queryAll<Record<string, unknown>>('SELECT * FROM saved_positions ORDER BY updated_at DESC'),
    });
  });

  router.post('/api/admin/studio/positions', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(120),
        category: z.string().trim().min(1).max(40).default('General'),
        tags: z.string().max(200).default(''),
        fen: z.string().trim().min(10).max(120),
        notes: z.string().max(1500).default(''),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a title and FEN position.' });
      return;
    }
    const check = validateFenStrict(parsed.data.fen);
    if (!check.valid) {
      res.status(400).json({ error: `Invalid chess position: ${check.error}` });
      return;
    }
    const id = makeId('pos');
    const now = new Date().toISOString();
    const actor = getActor(req.userId!);
    runSql(
      'INSERT INTO saved_positions (id, title, category, tags, fen, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, parsed.data.title, parsed.data.category, parsed.data.tags, parsed.data.fen, parsed.data.notes, actor?.name || 'Admin', now, now]
    );
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'position.created', id, parsed.data.title);
    res.status(201).json({ id });
  });

  router.post('/api/admin/studio/positions/import', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    const raw = String(req.body?.lines || '');
    const category = String(req.body?.category || 'Imported').slice(0, 40);
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 50);
    const now = new Date().toISOString();
    const actor = getActor(req.userId!);
    let imported = 0;
    const rejected: string[] = [];
    for (const line of lines) {
      const [fenPart, titlePart] = line.includes('|') ? line.split('|') : [line, `Imported Position ${imported + 1}`];
      const fen = fenPart.trim();
      const title = (titlePart || `Imported Position ${imported + 1}`).trim().slice(0, 120);
      if (validateFenStrict(fen).valid) {
        runSql(
          'INSERT INTO saved_positions (id, title, category, tags, fen, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [makeId('pos'), title, category, 'imported', fen, '', actor?.name || 'Admin', now, now]
        );
        imported++;
      } else {
        rejected.push(fen.slice(0, 40));
      }
    }
    res.json({ imported, rejected });
  });

  router.get('/api/admin/studio/positions/export', requirePerm('tutorials.manage'), (req, res) => {
    const format = req.query.format === 'fen' ? 'fen' : 'json';
    const rows = queryAll<{ id: string; title: string; category: string; fen: string; tags: string; notes: string }>(
      'SELECT id, title, category, fen, tags, notes FROM saved_positions ORDER BY updated_at DESC'
    );
    if (format === 'fen') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="gambit-positions.fen"');
      res.send(rows.map((r) => `${r.fen} | ${r.title}`).join('\n'));
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="gambit-positions.json"');
    res.json(rows);
  });

  router.delete('/api/admin/studio/positions/:id', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM saved_positions WHERE id = ?', [id]);
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'position.deleted', id, 'Removed saved position');
    res.json({ ok: true });
  });

  /* ================= VISUAL NO-CODE LESSON BUILDER ================= */
  router.get('/api/admin/studio/lessons', requirePerm('tutorials.manage'), (_req, res) => {
    res.json({
      lessons: queryAll<Record<string, unknown>>('SELECT * FROM studio_lessons ORDER BY updated_at DESC'),
    });
  });

  const lessonStepSchema = z.object({
    id: z.string(),
    moveSan: z.string(),
    fen: z.string(),
    title: z.string().max(120),
    explanation: z.string().max(1200),
    arrowFrom: z.string().max(4).optional(),
    arrowTo: z.string().max(4).optional(),
    highlightSquares: z.array(z.string().max(4)).optional(),
    variations: z
      .array(
        z.object({
          label: z.string().max(80),
          movesSan: z.array(z.string().max(16)).max(20),
          note: z.string().max(400),
        })
      )
      .optional(),
  });

  router.post('/api/admin/studio/lessons', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    const parsed = z
      .object({
        id: z.string().optional(),
        title: z.string().trim().min(2).max(140),
        category: z.string().trim().min(1).max(60).default('Openings'),
        difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
        startingFen: z.string().trim().default(DEFAULT_START_FEN),
        summary: z.string().max(600).default(''),
        steps: z.array(lessonStepSchema).max(60),
        quiz: z
          .array(
            z.object({
              question: z.string().max(300),
              options: z.array(z.string().max(120)).min(2).max(6),
              answer: z.string().max(120),
            })
          )
          .max(10)
          .default([]),
        status: z.enum(['draft', 'pending_approval', 'published']).default('draft'),
        rewardPoints: z.number().int().min(0).max(1000).default(40),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Check lesson fields before saving.' });
      return;
    }

    // Strictly validate starting position and full move sequence with chess.js
    const seqCheck = validateMoveSequenceStrict(
      parsed.data.startingFen,
      parsed.data.steps.map((s) => s.moveSan).filter(Boolean)
    );
    if (!seqCheck.valid) {
      res.status(400).json({ error: `Move validation failed: ${seqCheck.error}` });
      return;
    }

    const now = new Date().toISOString();
    const id = parsed.data.id || makeId('sl');
    const existing = queryOne('SELECT id FROM studio_lessons WHERE id = ?', [id]);
    if (existing) {
      runSql(
        `UPDATE studio_lessons
         SET title = ?, category = ?, difficulty = ?, starting_fen = ?, summary = ?, steps_json = ?, quiz_json = ?, status = ?, reward_points = ?, updated_at = ?
         WHERE id = ?`,
        [
          parsed.data.title,
          parsed.data.category,
          parsed.data.difficulty,
          parsed.data.startingFen,
          parsed.data.summary,
          JSON.stringify(parsed.data.steps),
          JSON.stringify(parsed.data.quiz),
          parsed.data.status,
          parsed.data.rewardPoints,
          now,
          id,
        ]
      );
    } else {
      runSql(
        `INSERT INTO studio_lessons (id, title, category, difficulty, starting_fen, summary, steps_json, quiz_json, status, ai_generated, reward_points, engagement_views, engagement_completions, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?)`,
        [
          id,
          parsed.data.title,
          parsed.data.category,
          parsed.data.difficulty,
          parsed.data.startingFen,
          parsed.data.summary,
          JSON.stringify(parsed.data.steps),
          JSON.stringify(parsed.data.quiz),
          parsed.data.status,
          parsed.data.rewardPoints,
          now,
          now,
        ]
      );
    }
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', existing ? 'studio_lesson.updated' : 'studio_lesson.created', id, `${parsed.data.title} (${parsed.data.status})`);
    res.status(existing ? 200 : 201).json({ id, validated: true });
  });

  router.delete('/api/admin/studio/lessons/:id', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql('DELETE FROM studio_lessons WHERE id = ?', [id]);
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'studio_lesson.deleted', id, 'Deleted studio lesson');
    res.json({ ok: true });
  });

  /* ================= TRAINER EXERCISES CRUD ================= */
  router.get('/api/admin/studio/trainers', requirePerm('tutorials.manage'), (_req, res) => {
    res.json({
      exercises: queryAll<Record<string, unknown>>('SELECT * FROM trainer_exercises ORDER BY trainer_type ASC, created_at DESC'),
    });
  });

  router.post('/api/admin/studio/trainers', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    const parsed = z
      .object({
        trainerType: z.enum(['opening', 'middlegame', 'endgame', 'checkmate', 'blunder', 'strategy']),
        title: z.string().trim().min(2).max(120),
        difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
        fen: z.string().trim().min(10).max(120),
        solutionMoves: z.array(z.string().trim().min(1).max(20)).min(1).max(12),
        blunderSan: z.string().max(24).optional().default(''),
        mateIn: z.number().int().min(1).max(5).nullable().optional(),
        hint: z.string().max(300).default(''),
        explanation: z.string().max(800).default(''),
        published: z.boolean().default(true),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Check exercise fields before saving.' });
      return;
    }
    const check = validateMoveSequenceStrict(parsed.data.fen, parsed.data.solutionMoves);
    if (!check.valid) {
      res.status(400).json({ error: `Engine check failed: ${check.error}` });
      return;
    }
    const id = makeId('tx');
    runSql(
      `INSERT INTO trainer_exercises (id, trainer_type, title, difficulty, fen, solution_moves_json, blunder_san, mate_in, hint, explanation, published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        parsed.data.trainerType,
        parsed.data.title,
        parsed.data.difficulty,
        parsed.data.fen,
        JSON.stringify(check.validatedMoves.map((m) => m.san)),
        parsed.data.blunderSan,
        parsed.data.mateIn ?? null,
        parsed.data.hint,
        parsed.data.explanation,
        parsed.data.published ? 1 : 0,
        new Date().toISOString(),
      ]
    );
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'trainer_exercise.created', id, `${parsed.data.trainerType}: ${parsed.data.title}`);
    res.status(201).json({ id, isCheckmate: check.isCheckmate });
  });

  router.delete('/api/admin/studio/trainers/:id', requirePerm('tutorials.manage'), (req: StudioAuthedRequest, res) => {
    runSql('DELETE FROM trainer_exercises WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  /* ================= AI ADMIN ASSISTANT (GEMINI INTERACTIONS API) ================= */
  router.get('/api/admin/ai/drafts', requirePerm('ai.manage'), (_req, res) => {
    res.json({
      drafts: queryAll<Record<string, unknown>>('SELECT * FROM ai_drafts ORDER BY created_at DESC LIMIT 60'),
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  router.post('/api/admin/ai/generate-lesson', requirePerm('ai.manage'), async (req: StudioAuthedRequest, res) => {
    const parsed = z
      .object({
        topic: z.string().trim().min(3).max(160),
        difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
        category: z.string().max(60).default('Openings'),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a lesson topic (3+ characters).' });
      return;
    }
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI Assistant requires GEMINI_API_KEY in Settings > Secrets.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a Grandmaster chess educator creating verified interactive chess lessons. Always begin from the standard starting position unless a completely standard legal FEN is specified. Output STRICT JSON matching the schema with 3 to 6 strictly legal consecutive SAN moves starting from startingFen.',
        input: `Create an interactive chess lesson on "${parsed.data.topic}" for ${parsed.data.difficulty} students in category "${parsed.data.category}".`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              startingFen: { type: 'string' },
              moves: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    san: { type: 'string' },
                    title: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['san', 'title', 'explanation'],
                },
              },
              quiz: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  answer: { type: 'string' },
                },
                required: ['question', 'options', 'answer'],
              },
            },
            required: ['title', 'summary', 'startingFen', 'moves', 'quiz'],
          },
        },
      });
      const data = parseJsonSafe<{
        title: string;
        summary: string;
        startingFen: string;
        moves: { san: string; title: string; explanation: string }[];
        quiz: { question: string; options: string[]; answer: string };
      }>(interaction.output_text);
      if (!data) {
        res.status(502).json({ error: 'AI returned an unreadable lesson structure. Please try again.' });
        return;
      }

      const startFen = validateFenStrict(data.startingFen).valid ? data.startingFen : DEFAULT_START_FEN;
      const check = validateMoveSequenceStrict(startFen, (data.moves || []).map((m) => m.san));
      const steps = check.validatedMoves.map((vm, idx) => ({
        id: `ai_st_${idx + 1}`,
        moveSan: vm.san,
        fen: vm.fen,
        title: data.moves[idx]?.title || `Move ${idx + 1}: ${vm.san}`,
        explanation: data.moves[idx]?.explanation || '',
        arrowFrom: vm.from,
        arrowTo: vm.to,
        highlightSquares: [vm.to],
        variations: [],
      }));

      const draftPayload = {
        title: data.title,
        category: parsed.data.category,
        difficulty: parsed.data.difficulty,
        startingFen: startFen,
        summary: data.summary,
        steps,
        quiz: data.quiz ? [data.quiz] : [],
      };
      const id = makeId('aid');
      const actor = getActor(req.userId!);
      runSql(
        'INSERT INTO ai_drafts (id, kind, title, payload_json, validation_status, validation_notes, status, model_used, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          id,
          'lesson',
          data.title.slice(0, 140),
          JSON.stringify(draftPayload),
          check.valid ? 'valid' : 'invalid',
          check.valid ? `All ${steps.length} moves verified legal by chess.js.` : check.error || 'Move legality error.',
          'pending',
          'gemini-helium',
          actor?.name || 'Admin',
          new Date().toISOString(),
        ]
      );
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'ai.lesson_generated', id, data.title);
      res.status(201).json({
        draftId: id,
        validationStatus: check.valid ? 'valid' : 'invalid',
        validationNotes: check.valid ? `Verified ${steps.length} legal moves.` : check.error,
        payload: draftPayload,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI generation failed.' });
    }
  });

  router.post('/api/admin/ai/generate-puzzle', requirePerm('ai.manage'), async (req: StudioAuthedRequest, res) => {
    const parsed = z
      .object({
        theme: z.string().trim().min(2).max(80).default('Back-rank checkmate'),
        difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a puzzle theme.' });
      return;
    }
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI Assistant requires GEMINI_API_KEY in Settings > Secrets.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a chess puzzle composer. Output STRICT JSON for a classic, 100% legal tactical puzzle with exact piece coordinates, a legal FEN containing exactly one white king and one black king, and a strictly legal winning SAN move (solutionSan). Prefer simple, crystal-clear winning tactics or mates in 1 where solutionSan is unambiguously legal.',
        input: `Compose a ${parsed.data.difficulty} chess puzzle with theme "${parsed.data.theme}". Double-check every square and piece placement so solutionSan is legal.`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              theme: { type: 'string' },
              fen: { type: 'string' },
              solutionSan: { type: 'string' },
              hint: { type: 'string' },
              explanation: { type: 'string' },
            },
            required: ['title', 'theme', 'fen', 'solutionSan', 'hint', 'explanation'],
          },
        },
      });
      const data = parseJsonSafe<{
        title: string;
        theme: string;
        fen: string;
        solutionSan: string;
        hint: string;
        explanation: string;
      }>(interaction.output_text);
      if (!data) {
        res.status(502).json({ error: 'AI returned invalid puzzle data. Please retry.' });
        return;
      }

      const check = validateMoveSequenceStrict(data.fen, [data.solutionSan]);
      const id = makeId('aid');
      const actor = getActor(req.userId!);
      const validationNotes = check.valid
        ? `FEN & move "${check.validatedMoves[0]?.san}" verified legal${check.isCheckmate ? ' (Checkmate!)' : check.isCheck ? ' (Check)' : ''}.`
        : `Engine check failed: ${check.error}`;
      runSql(
        'INSERT INTO ai_drafts (id, kind, title, payload_json, validation_status, validation_notes, status, model_used, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          id,
          'puzzle',
          data.title.slice(0, 140),
          JSON.stringify({ ...data, difficulty: parsed.data.difficulty }),
          check.valid ? 'valid' : 'invalid',
          validationNotes,
          'pending',
          'gemini-helium',
          actor?.name || 'Admin',
          new Date().toISOString(),
        ]
      );
      writeAuditLog(req.userId!, actor?.name || 'Admin', 'ai.puzzle_generated', id, data.title);
      res.status(201).json({
        draftId: id,
        validationStatus: check.valid ? 'valid' : 'invalid',
        validationNotes,
        payload: { ...data, difficulty: parsed.data.difficulty },
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Puzzle generation failed.' });
    }
  });

  router.post('/api/admin/ai/explain-move', requirePerm('ai.manage'), async (req, res) => {
    const parsed = z
      .object({
        fen: z.string().min(10).max(120),
        moveSan: z.string().min(1).max(20),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a FEN and SAN move.' });
      return;
    }
    const check = validateMoveSequenceStrict(parsed.data.fen, [parsed.data.moveSan]);
    if (!check.valid) {
      res.status(400).json({ error: `Illegal move rejected by chess.js: ${check.error}` });
      return;
    }
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI Assistant requires GEMINI_API_KEY in Settings > Secrets.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: 'You are a concise chess instructor. Explain the strategic and tactical purpose of the verified legal move in 3-4 clear sentences.',
        input: `Position FEN: ${parsed.data.fen}\nMove: ${check.validatedMoves[0].san}\nResulting FEN: ${check.endFen}\nExplain why this move matters, what it threatens, and what the opponent should watch for.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      res.json({ explanation: interaction.output_text || '', validatedMove: check.validatedMoves[0].san, resultingFen: check.endFen });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Move explanation failed.' });
    }
  });

  router.post('/api/admin/ai/check-grammar', requirePerm('ai.manage'), async (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (text.length < 10) {
      res.status(400).json({ error: 'Paste at least 10 characters of article or lesson text.' });
      return;
    }
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI Assistant requires GEMINI_API_KEY in Settings > Secrets.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: 'Proofread chess educational copy. Return concise bullet corrections for spelling, grammar, and clarity, followed by a polished version.',
        input: text.slice(0, 6000),
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      res.json({ result: interaction.output_text || '' });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Proofreading failed.' });
    }
  });

  router.post('/api/admin/ai/generate-seo', requirePerm('ai.manage'), async (req, res) => {
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Enter a page or lesson title.' });
      return;
    }
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI Assistant requires GEMINI_API_KEY in Settings > Secrets.' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: 'Generate clean SEO metadata for a chess learning platform. Return strict JSON.',
        input: `Title: ${title}\nContent summary: ${content.slice(0, 2000)}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              seoTitle: { type: 'string' },
              metaDescription: { type: 'string' },
              slug: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
            },
            required: ['seoTitle', 'metaDescription', 'slug', 'keywords'],
          },
        },
      });
      const data = parseJsonSafe(interaction.output_text);
      res.json({ seo: data || { raw: interaction.output_text } });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'SEO generation failed.' });
    }
  });

  router.post('/api/admin/ai/audit-duplicates', requirePerm('ai.manage'), (_req, res) => {
    const openings = getAllOpenings(true).map((o) => ({ id: o.id, kind: 'Opening', title: o.name, text: `${o.name} ${o.summary}` }));
    const tutorials = queryAll<{ id: string; title: string; content_md: string }>('SELECT id, title, content_md FROM tutorials').map((t) => ({ id: t.id, kind: 'Tutorial', title: t.title, text: `${t.title} ${t.content_md}` }));
    const studio = queryAll<{ id: string; title: string; summary: string }>('SELECT id, title, summary FROM studio_lessons').map((s) => ({ id: s.id, kind: 'Studio Lesson', title: s.title, text: `${s.title} ${s.summary}` }));
    const puzzles = queryAll<{ id: string; title: string; fen: string }>('SELECT id, title, fen FROM chess_puzzles');

    const all = [...openings, ...tutorials, ...studio];
    const duplicates: { a: string; b: string; kind: string; scorePct: number; reason: string }[] = [];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const sim = jaccardSimilarity(all[i].text, all[j].text);
        if (sim >= 0.42) {
          duplicates.push({
            a: `${all[i].kind}: ${all[i].title}`,
            b: `${all[j].kind}: ${all[j].title}`,
            kind: 'Text Similarity',
            scorePct: Math.round(sim * 100),
            reason: 'High keyword/copy overlap detected.',
          });
        }
      }
    }
    for (let i = 0; i < puzzles.length; i++) {
      for (let j = i + 1; j < puzzles.length; j++) {
        if (puzzles[i].fen.trim() === puzzles[j].fen.trim()) {
          duplicates.push({
            a: `Puzzle: ${puzzles[i].title}`,
            b: `Puzzle: ${puzzles[j].title}`,
            kind: 'Exact FEN Match',
            scorePct: 100,
            reason: 'Identical chessboard position.',
          });
        }
      }
    }
    res.json({ scanned: all.length + puzzles.length, duplicates });
  });

  router.post('/api/admin/ai/insights', requirePerm('ai.manage'), async (req, res) => {
    const mode = String(req.body?.mode || 'engagement');
    const question = String(req.body?.question || '').trim();
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'AI Assistant requires GEMINI_API_KEY in Settings > Secrets.' });
      return;
    }

    const totalUsers = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;
    const openings = getAllOpenings(true).map((o) => o.name);
    const tutorials = queryAll<{ title: string; category: string; difficulty: string }>('SELECT title, category, difficulty FROM tutorials');
    const studioLessons = queryAll<{ title: string; engagement_views: number; engagement_completions: number; status: string }>(
      'SELECT title, engagement_views, engagement_completions, status FROM studio_lessons'
    );
    const failedLogins = queryAll<{ email: string; outcome: string; created_at: string }>(
      "SELECT email, outcome, created_at FROM admin_login_events WHERE outcome = 'failed' ORDER BY created_at DESC LIMIT 20"
    );
    const recentAudit = queryAll<{ action: string; actor_name: string; target: string; created_at: string }>(
      'SELECT action, actor_name, target, created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT 20'
    );
    const pendingReports = queryOne<{ c: number }>("SELECT COUNT(*) as c FROM community_items WHERE status = 'flagged' OR reported_count > 0")?.c || 0;

    const context = JSON.stringify({
      mode,
      totalUsers,
      openingsCount: openings.length,
      openingsSample: openings.slice(0, 12),
      tutorials,
      studioLessons,
      failedLoginsCount: failedLogins.length,
      failedLoginsSample: failedLogins.slice(0, 5),
      pendingReports,
      recentAuditActions: recentAudit.slice(0, 10),
    });

    const prompts: Record<string, string> = {
      engagement: 'Analyze which lessons/tutorials appear under-engaging or lacking completions and give 4 concrete improvements.',
      related: `Suggest closely related lessons and smart cross-links based on the user focus: "${question || 'Beginner openings'}".`,
      topics: 'Recommend 6 high-impact new chess educational topics, trainers, or lesson series missing from this catalog.',
      student_summary: 'Summarize overall student progress, mastery gaps, and recommended coaching focus for this academy.',
      anomalies: 'Review failed logins, reported items, and recent admin audit actions. Flag any unusual patterns or confirm things look healthy.',
      troubleshoot: `Help the administrator troubleshoot this platform error or question clearly step-by-step: ${question || 'General platform health check.'}`,
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: 'You are the AI Admin Assistant inside Gambit Academy (Chess Master Admin). Provide crisp, practical, data-grounded advice based strictly on the provided live database metrics. Use short headings and bullet points. Never fabricate user names or unverified metrics.',
        input: `Live Academy Snapshot:\n${context}\n\nAdmin Request:\n${prompts[mode] || prompts.engagement}`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      res.json({ result: interaction.output_text || '' });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI analysis failed.' });
    }
  });

  router.post('/api/admin/ai/drafts/:id/approve', requirePerm('ai.manage'), (req: StudioAuthedRequest, res) => {
    const id = String(req.params.id);
    const draft = queryOne<{ id: string; kind: string; title: string; payload_json: string; validation_status: string; status: string }>(
      'SELECT * FROM ai_drafts WHERE id = ?',
      [id]
    );
    if (!draft) {
      res.status(404).json({ error: 'Draft not found.' });
      return;
    }
    if (draft.validation_status === 'invalid') {
      res.status(400).json({ error: 'Cannot publish an AI draft that failed chess.js move validation. Fix or regenerate it first.' });
      return;
    }
    const payload = JSON.parse(draft.payload_json) as Record<string, unknown>;
    const now = new Date().toISOString();

    if (draft.kind === 'lesson') {
      const lessonId = makeId('sl');
      runSql(
        `INSERT INTO studio_lessons (id, title, category, difficulty, starting_fen, summary, steps_json, quiz_json, status, ai_generated, reward_points, engagement_views, engagement_completions, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', 1, 50, 0, 0, ?, ?)`,
        [
          lessonId,
          String(payload.title || draft.title),
          String(payload.category || 'Openings'),
          String(payload.difficulty || 'Beginner'),
          String(payload.startingFen || DEFAULT_START_FEN),
          String(payload.summary || ''),
          JSON.stringify(payload.steps || []),
          JSON.stringify(payload.quiz || []),
          now,
          now,
        ]
      );
    } else if (draft.kind === 'puzzle') {
      const check = validateMoveSequenceStrict(String(payload.fen || ''), [String(payload.solutionSan || '')]);
      if (!check.valid) {
        res.status(400).json({ error: `Re-validation failed: ${check.error}` });
        return;
      }
      runSql(
        'INSERT INTO chess_puzzles (id, title, theme, difficulty, fen, solution_san, hint, explanation, is_daily, active, attempts, solved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, 0, 0, ?, ?)',
        [
          makeId('pz'),
          String(payload.title || draft.title),
          String(payload.theme || 'Tactics'),
          String(payload.difficulty || 'Beginner'),
          String(payload.fen),
          check.validatedMoves[0].san,
          String(payload.hint || ''),
          String(payload.explanation || ''),
          now,
          now,
        ]
      );
    }

    runSql("UPDATE ai_drafts SET status = 'approved', reviewed_at = ? WHERE id = ?", [now, id]);
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'ai.draft_approved', id, `Published ${draft.kind}: ${draft.title}`);
    res.json({ ok: true, kind: draft.kind });
  });

  router.post('/api/admin/ai/drafts/:id/reject', requirePerm('ai.manage'), (req: StudioAuthedRequest, res) => {
    const id = String(req.params.id);
    runSql("UPDATE ai_drafts SET status = 'rejected', reviewed_at = ? WHERE id = ?", [new Date().toISOString(), id]);
    const actor = getActor(req.userId!);
    writeAuditLog(req.userId!, actor?.name || 'Admin', 'ai.draft_rejected', id, 'Rejected AI draft');
    res.json({ ok: true });
  });

  router.delete('/api/admin/ai/drafts/:id', requirePerm('ai.manage'), (req, res) => {
    runSql('DELETE FROM ai_drafts WHERE id = ?', [String(req.params.id)]);
    res.json({ ok: true });
  });

  return router;
}
