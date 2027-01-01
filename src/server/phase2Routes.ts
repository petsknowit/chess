import express, { NextFunction, Request, Response } from 'express';
import { Chess } from 'chess.js';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { getAllOpenings, getSetting, queryAll, queryOne, runSql, runTransaction, setSetting, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import { SKILL_CATEGORIES, getPhase1Config, type SkillCategoryId } from './phase1Db.ts';
import {
  DEFAULT_PHASE2_CONFIG,
  analyzeGameServer,
  getAnalyzedGameCountToday,
  getPhase2Config,
  savePhase2Config,
} from './phase2Db.ts';
import type { AcademyUser } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface Phase2RouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, state: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
}

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function weekStartIso(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function getOptionalUser(
  req: AuthedRequest,
  loadUserState: (id: string) => AcademyUser | null
): { userId: string; role: 'learner' | 'admin'; user: AcademyUser } | null {
  const auth = req.headers.authorization;
  const cookieToken = typeof req.cookies?.gambit_session === 'string' ? req.cookies.gambit_session : null;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : cookieToken;
  if (!token) return null;
  const session = queryOne<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
    [token]
  );
  if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;
  const userRow = queryOne<{ role: string; status: string }>(
    'SELECT role, status FROM academy_users WHERE id = ?',
    [session.user_id]
  );
  if (!userRow || (userRow.status && userRow.status !== 'active')) return null;
  const user = loadUserState(session.user_id);
  if (!user) return null;
  return { userId: session.user_id, role: userRow.role === 'admin' ? 'admin' : 'learner', user };
}

function isPremiumOrAdmin(user: AcademyUser, role: 'learner' | 'admin'): boolean {
  if (role === 'admin') return true;
  if (user.subscription !== 'premium') return false;
  if (user.subscriptionEndsAt && new Date(user.subscriptionEndsAt).getTime() < Date.now()) return false;
  return true;
}

function getPointsBalance(userId: string): number {
  const row = queryOne<{ balance_after: number }>(
    'SELECT balance_after FROM point_transactions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
    [userId]
  );
  return row ? Number(row.balance_after) : 0;
}

function creditPointsOnce(
  userId: string,
  ruleId: string,
  referenceKey: string,
  amount: number,
  description: string
): boolean {
  if (amount <= 0) return false;
  const existing = queryOne<{ id: string }>(
    "SELECT id FROM point_transactions WHERE user_id = ? AND rule_id = ? AND reference_key = ? AND kind = 'earn'",
    [userId, ruleId, referenceKey]
  );
  if (existing) return false;
  const nextBal = getPointsBalance(userId) + amount;
  runSql(
    'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [makeId('pt'), userId, ruleId, referenceKey, amount, nextBal, 'earn', description, new Date().toISOString()]
  );
  return true;
}

function getLevelForScore(score: number): string {
  const t = getPhase1Config().skillThresholds;
  if (score >= t.expert) return 'Expert';
  if (score >= t.advanced) return 'Advanced';
  if (score >= t.intermediate) return 'Intermediate';
  if (score >= t.developing) return 'Developing';
  return 'Beginner';
}

function applySkillEventSafe(
  userId: string,
  category: SkillCategoryId,
  eventKey: string,
  delta: number,
  sourceType: string
): boolean {
  const existing = queryOne<{ id: string }>(
    'SELECT id FROM skill_events WHERE user_id = ? AND event_key = ?',
    [userId, eventKey]
  );
  if (existing) return false;

  const profileRow = queryOne<{ skills_json: string; history_json: string }>(
    'SELECT skills_json, history_json FROM user_skill_profiles WHERE user_id = ?',
    [userId]
  );
  const skills: Record<string, number> = {};
  for (const sc of SKILL_CATEGORIES) skills[sc.id] = 10;
  let history: { date: string; overall: number }[] = [];

  if (profileRow) {
    try {
      Object.assign(skills, JSON.parse(profileRow.skills_json || '{}'));
    } catch {
      // keep defaults
    }
    try {
      history = JSON.parse(profileRow.history_json || '[]') as { date: string; overall: number }[];
    } catch {
      history = [];
    }
  }

  skills[category] = Math.max(0, Math.min(100, (skills[category] ?? 10) + delta));
  const vals = Object.values(skills);
  const overall = Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length));
  const level = getLevelForScore(overall);
  const today = utcToday();
  const idx = history.findIndex((h) => h.date === today);
  if (idx >= 0) history[idx].overall = overall;
  else history.push({ date: today, overall });
  history = history.slice(-30);

  const now = new Date().toISOString();
  runSql(
    'INSERT INTO skill_events (id, user_id, category, event_key, delta, source_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [makeId('ske'), userId, category, eventKey, delta, sourceType, now]
  );

  if (profileRow) {
    runSql(
      'UPDATE user_skill_profiles SET skills_json = ?, overall_score = ?, overall_level = ?, history_json = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(skills), overall, level, JSON.stringify(history), now, userId]
    );
  } else {
    runSql(
      'INSERT INTO user_skill_profiles (user_id, skills_json, overall_score, overall_level, history_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, JSON.stringify(skills), overall, level, JSON.stringify(history), now]
    );
  }
  return true;
}

function bumpStreakDay(userId: string): void {
  const today = utcToday();
  const now = new Date().toISOString();
  const row = queryOne<{
    current_streak: number;
    best_streak: number;
    last_activity_date: string | null;
    history_json: string;
  }>('SELECT current_streak, best_streak, last_activity_date, history_json FROM user_learning_streaks WHERE user_id = ?', [userId]);

  if (!row) {
    runSql(
      'INSERT INTO user_learning_streaks (user_id, current_streak, best_streak, last_activity_date, streak_freeze_count, history_json, updated_at) VALUES (?, 1, 1, ?, 0, ?, ?)',
      [userId, today, JSON.stringify([today]), now]
    );
    return;
  }
  if (row.last_activity_date === today) return;
  let history: string[] = [];
  try {
    history = JSON.parse(row.history_json || '[]') as string[];
  } catch {
    history = [];
  }
  if (!history.includes(today)) history.push(today);
  history = history.slice(-60);

  const prevMs = row.last_activity_date ? Date.parse(`${row.last_activity_date}T00:00:00Z`) : 0;
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  const diff = prevMs ? Math.round((todayMs - prevMs) / 86400000) : 99;
  const nextStreak = diff === 1 ? row.current_streak + 1 : 1;
  const best = Math.max(row.best_streak, nextStreak);
  runSql(
    'UPDATE user_learning_streaks SET current_streak = ?, best_streak = ?, last_activity_date = ?, history_json = ?, updated_at = ? WHERE user_id = ?',
    [nextStreak, best, today, JSON.stringify(history), now, userId]
  );
}

function getCoachQuestionsUsedToday(userId: string, today: string): number {
  const row = queryOne<{ total: number }>(
    'SELECT COALESCE(SUM(question_count), 0) as total FROM coach_conversations WHERE user_id = ? AND daily_date = ?',
    [userId, today]
  );
  const archivedCleared = getSetting<number>(`coach_cleared_daily:${userId}:${today}`, 0) || 0;
  return (row?.total || 0) + archivedCleared;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function computeWeeklyReportData(userId: string, user: AcademyUser) {
  const weekKey = isoWeekKey();
  const weekStart = weekStartIso();

  const puzzleAgg = queryOne<{ attempts: number; solved: number; no_hint: number }>(
    `SELECT COALESCE(SUM(attempts_count), 0) as attempts,
            COALESCE(SUM(solved), 0) as solved,
            COALESCE(SUM(CASE WHEN solved = 1 AND hints_used = 0 THEN 1 ELSE 0 END), 0) as no_hint
     FROM daily_puzzle_attempts
     WHERE user_id = ? AND puzzle_date >= ?`,
    [userId, weekStart]
  );

  const lessonsAgg = queryOne<{ c: number }>(
    'SELECT COUNT(*) as c FROM user_learning_path_progress WHERE user_id = ? AND completed_at >= ?',
    [userId, weekStart]
  );

  const gamesRows = queryAll<{
    id: string;
    opening_name: string;
    player_accuracy: number;
    counts_json: string;
    created_at: string;
  }>(
    'SELECT id, opening_name, player_accuracy, counts_json, created_at FROM analyzed_games WHERE user_id = ? AND daily_date >= ? ORDER BY created_at DESC',
    [userId, weekStart]
  );

  const pointsWeek = queryOne<{ pts: number }>(
    "SELECT COALESCE(SUM(amount), 0) as pts FROM point_transactions WHERE user_id = ? AND kind = 'earn' AND created_at >= ?",
    [userId, weekStart]
  );

  const xpWeek = (user.activityLog || [])
    .filter((a) => a.date >= weekStart)
    .reduce((acc, a) => acc + (a.xp || 0), 0);

  const profileRow = queryOne<{ skills_json: string; overall_score: number; overall_level: string }>(
    'SELECT skills_json, overall_score, overall_level FROM user_skill_profiles WHERE user_id = ?',
    [userId]
  );
  const skillScores: Record<string, number> = {};
  for (const sc of SKILL_CATEGORIES) skillScores[sc.id] = 10;
  if (profileRow) {
    try {
      Object.assign(skillScores, JSON.parse(profileRow.skills_json || '{}'));
    } catch {
      // ignore
    }
  }

  const skillDeltas = queryAll<{ category: string; delta: number }>(
    'SELECT category, COALESCE(SUM(delta), 0) as delta FROM skill_events WHERE user_id = ? AND created_at >= ? GROUP BY category',
    [userId, weekStart]
  );
  const deltaMap = new Map(skillDeltas.map((d) => [d.category, d.delta]));

  const sortedSkills = SKILL_CATEGORIES.map((sc) => ({
    id: sc.id,
    label: sc.label,
    score: skillScores[sc.id] ?? 10,
    weeklyDelta: deltaMap.get(sc.id) || 0,
  })).sort((a, b) => b.score - a.score);

  const topImproving = [...sortedSkills].sort((a, b) => b.weeklyDelta - a.weeklyDelta)[0] || sortedSkills[0];
  const strongestSkill = sortedSkills[0];
  const weakestSkill = sortedSkills[sortedSkills.length - 1];

  let mistakesTotal = 0;
  let blundersTotal = 0;
  for (const g of gamesRows) {
    try {
      const c = JSON.parse(g.counts_json || '{}') as { mistake?: number; blunder?: number };
      mistakesTotal += c.mistake || 0;
      blundersTotal += c.blunder || 0;
    } catch {
      // ignore
    }
  }

  const avgGameAccuracy =
    gamesRows.length > 0
      ? Math.round(gamesRows.reduce((s, g) => s + (g.player_accuracy || 0), 0) / gamesRows.length)
      : 0;

  const streakRow = queryOne<{ current_streak: number; best_streak: number }>(
    'SELECT current_streak, best_streak FROM user_learning_streaks WHERE user_id = ?',
    [userId]
  );

  const goals = queryAll<{ label: string; progress: number; target: number; claimed: number }>(
    'SELECT label, progress, target, claimed FROM user_weekly_goals WHERE user_id = ? AND week_key = ?',
    [userId, weekKey]
  );
  const goalCompletionPct =
    goals.length > 0
      ? Math.round(
          (goals.reduce((acc, g) => acc + Math.min(1, g.progress / Math.max(1, g.target)), 0) / goals.length) * 100
        )
      : 0;

  const puzzlesSolved = puzzleAgg?.solved || 0;
  const puzzleAttempts = puzzleAgg?.attempts || 0;
  const puzzleAccuracy = puzzleAttempts > 0 ? Math.min(100, Math.round((puzzlesSolved / puzzleAttempts) * 100)) : 0;

  const nextFocus: string[] = [];
  if (weakestSkill) {
    nextFocus.push(`Boost ${weakestSkill.label} (currently ${weakestSkill.score}/100) with focused daily exercises.`);
  }
  if (blundersTotal > 0) {
    nextFocus.push(`Review the ${blundersTotal} blunder${blundersTotal > 1 ? 's' : ''} spotted in your analyzed games this week.`);
  }
  if (puzzlesSolved < 5) {
    nextFocus.push('Solve at least 3 Daily Puzzles daily without hints to accelerate pattern recognition.');
  }
  if (nextFocus.length === 0) {
    nextFocus.push('Keep your momentum! Tackle an Intermediate or Advanced opening variation and analyze your games.');
  }

  const existingClaim = queryOne<{ claimed_bonus: number }>(
    'SELECT claimed_bonus FROM weekly_reports WHERE user_id = ? AND week_key = ?',
    [userId, weekKey]
  );

  return {
    weekKey,
    weekStart,
    overallSkillScore: profileRow?.overall_score || 10,
    overallSkillLevel: profileRow?.overall_level || 'Beginner',
    puzzlesSolved,
    puzzleAccuracy,
    noHintSolves: puzzleAgg?.no_hint || 0,
    lessonsCompleted: lessonsAgg?.c || 0,
    gamesAnalyzed: gamesRows.length,
    avgGameAccuracy,
    mistakesThisWeek: mistakesTotal,
    blundersThisWeek: blundersTotal,
    xpEarnedThisWeek: xpWeek,
    pointsEarnedThisWeek: pointsWeek?.pts || 0,
    currentStreak: streakRow?.current_streak || user.streakDays || 0,
    bestStreak: streakRow?.best_streak || user.streakDays || 0,
    goalCompletionPct,
    strongestSkill,
    weakestSkill,
    topImproving,
    nextFocus,
    claimedBonus: Boolean(existingClaim?.claimed_bonus),
  };
}

export function createPhase2Router(deps: Phase2RouterDeps) {
  const { requireAuth, requireAdmin, loadUserState, saveUserStateToDb } = deps;
  const router = express.Router();

  // ── 1. PERSISTENT AI CHESS COACH ──────────────────────────────────────────
  router.get('/api/coach/sessions', requireAuth, (req: AuthedRequest, res: Response) => {
    const config = getPhase2Config();
    const user = loadUserState(req.userId!);
    const isPro = user ? isPremiumOrAdmin(user, req.userRole || 'learner') : false;
    const today = utcToday();
    const usedToday = getCoachQuestionsUsedToday(req.userId!, today);

    const rows = queryAll<{
      id: string;
      title: string;
      context_type: string;
      fen: string;
      opening_name: string;
      messages_json: string;
      question_count: number;
      game_session_id?: string | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM coach_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50', [req.userId!]);

    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY),
      aiCoachEnabled: config.aiCoachEnabled || req.userRole === 'admin',
      model: config.aiCoachModel,
      isUnlimited: isPro,
      dailyLimit: config.freeDailyCoachQuestions,
      usedToday,
      sessions: rows.map((r) => ({
        id: r.id,
        title: r.title,
        contextType: r.context_type,
        fen: r.fen,
        openingName: r.opening_name,
        questionCount: r.question_count,
        gameSessionId: r.game_session_id || null,
        messages: (() => {
          try {
            return JSON.parse(r.messages_json || '[]');
          } catch {
            return [];
          }
        })(),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  });

  router.post('/api/coach/ask', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        sessionId: z.string().max(80).optional(),
        gameSessionId: z.string().max(100).optional().nullable(),
        question: z.string().trim().min(2).max(1200),
        mode: z
          .enum([
            'general',
            'explain_position',
            'review_mistake',
            'suggest_plan',
            'compare_moves',
            'endgame_plan',
          ])
          .default('general'),
        fen: z.string().trim().min(10).max(140),
        moves: z.array(z.string().max(24)).max(200).default([]),
        openingName: z.string().max(120).optional().default(''),
        evalCp: z.number().optional(),
        bestMove: z.string().max(24).optional().nullable(),
      })
      .safeParse(req.body || {});

    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid question and FEN position.' });
      return;
    }

    const config = getPhase2Config();
    if (!config.aiCoachEnabled && req.userRole !== 'admin') {
      res.status(503).json({ error: 'AI Chess Coach is currently paused by an administrator.' });
      return;
    }

    const user = loadUserState(req.userId!);
    const isPro = user ? isPremiumOrAdmin(user, req.userRole || 'learner') : false;
    const today = utcToday();
    const usedToday = getCoachQuestionsUsedToday(req.userId!, today);

    if (!isPro && usedToday >= config.freeDailyCoachQuestions) {
      res.status(403).json({
        error: `Daily free AI Coach limit reached (${usedToday}/${config.freeDailyCoachQuestions} questions today). Upgrade to Gambit Pro for unlimited coaching.`,
        limitReached: true,
      });
      return;
    }

    let chess: Chess;
    try {
      chess = new Chess(parsed.data.fen);
    } catch {
      res.status(400).json({ error: 'The provided FEN position is invalid.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Chess Coach requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const legalMoves = chess.moves();
    const turnLabel = chess.turn() === 'w' ? 'White' : 'Black';

    // Pull user's weakest 2 skills so coaching adapts to the student
    const prof = queryOne<{ skills_json: string; overall_level: string }>(
      'SELECT skills_json, overall_level FROM user_skill_profiles WHERE user_id = ?',
      [req.userId!]
    );
    let weakNote = 'Learner level: Developing';
    if (prof) {
      try {
        const sMap = JSON.parse(prof.skills_json || '{}') as Record<string, number>;
        const weakTwo = [...SKILL_CATEGORIES]
          .sort((a, b) => (sMap[a.id] ?? 10) - (sMap[b.id] ?? 10))
          .slice(0, 2)
          .map((c) => `${c.label} (${sMap[c.id] ?? 10}/100)`);
        weakNote = `Student level: ${prof.overall_level}. Focus areas: ${weakTwo.join(', ')}.`;
      } catch {
        // ignore
      }
    }

    const modeDirectives: Record<string, string> = {
      explain_position: 'Explain the imbalances, pawn structure, king safety, and key squares clearly.',
      review_mistake: 'Focus on why the last move or candidate move loses tempo, material, or safety and how to spot that pattern.',
      suggest_plan: 'Outline 2 concrete middlegame/endgame plans and piece maneuvers for the side to move.',
      compare_moves: 'Compare 2 legal candidate moves, weighing pros, cons, and opponent replies.',
      endgame_plan: 'Focus on king activity, passed pawns, opposition, and precise conversion or defense.',
      general: 'Answer the player directly, practically, and clearly.',
    };

    const evalStr =
      typeof parsed.data.evalCp === 'number'
        ? `${parsed.data.evalCp >= 0 ? '+' : ''}${(parsed.data.evalCp / 100).toFixed(2)} (positive favors White)`
        : 'Not supplied';

    let existingSession:
      | {
          id: string;
          messages_json: string;
          title: string;
          question_count: number;
          daily_date: string;
        }
      | null
      | undefined = null;
    let prevMsgs: { role?: string; content?: string }[] = [];

    if (parsed.data.sessionId) {
      existingSession = queryOne<{
        id: string;
        messages_json: string;
        title: string;
        question_count: number;
        daily_date: string;
      }>('SELECT * FROM coach_conversations WHERE id = ? AND user_id = ?', [
        parsed.data.sessionId,
        req.userId!,
      ]);
      if (existingSession) {
        try {
          const raw = JSON.parse(existingSession.messages_json || '[]');
          if (Array.isArray(raw)) prevMsgs = raw;
        } catch {
          prevMsgs = [];
        }
      }
    }

    const recentContextLines = prevMsgs
      .slice(-12)
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .map((m) => `${m.role === 'user' ? 'Student' : 'Coach'}: ${m.content!.trim()}`);

    const prompt = [
      `Coaching Mode: ${parsed.data.mode} — ${modeDirectives[parsed.data.mode]}`,
      weakNote,
      `Opening / Context: ${parsed.data.openingName || 'Open game position'}`,
      `Side to Move: ${turnLabel}`,
      `Current FEN: ${parsed.data.fen}`,
      `Moves Played: ${parsed.data.moves.length > 0 ? parsed.data.moves.join(' ') : '(starting or custom position)'}`,
      `Position Evaluation: ${evalStr}`,
      `Candidate Best Move: ${parsed.data.bestMove || 'None specified'}`,
      `Legal Moves (${legalMoves.length}): ${legalMoves.slice(0, 45).join(', ')}`,
      ...(recentContextLines.length > 0
        ? ['', 'Previous Conversation Context (newest last):', ...recentContextLines]
        : []),
      '',
      `Student Question: ${parsed.data.question}`,
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: config.aiCoachModel,
        system_instruction:
          'You are an encouraging, crystal-clear Grandmaster chess coach in Gambit Academy. Every move or square you mention MUST be strictly legal in the provided FEN. Never hallucinate pieces or illegal captures. Keep explanations clear, friendly, and structured with 2–4 concise bullets or short paragraphs (max 170 words).',
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'AI Coach returned an empty response. Please try again.' });
        return;
      }

      const now = new Date().toISOString();
      const userTurn = { role: 'user', content: parsed.data.question, mode: parsed.data.mode, createdAt: now };
      const coachTurn = { role: 'assistant', content: answer, createdAt: now };

      let sessionId = existingSession?.id;
      let updatedMessages: unknown[] = [userTurn, coachTurn];
      let sessionTitle = parsed.data.openingName
        ? `${parsed.data.openingName}: ${parsed.data.question.slice(0, 38)}`
        : parsed.data.question.slice(0, 56);

      if (sessionId && existingSession) {
        updatedMessages = [...prevMsgs, userTurn, coachTurn];
        sessionTitle = existingSession.title;
        runSql(
          `UPDATE coach_conversations
           SET fen = ?, opening_name = ?, messages_json = ?, daily_date = ?, question_count = question_count + 1, updated_at = ?
           WHERE id = ? AND user_id = ?`,
          [parsed.data.fen, parsed.data.openingName, JSON.stringify(updatedMessages), today, now, sessionId, req.userId!]
        );
      }

      if (!sessionId) {
        sessionId = makeId('coach');
        runSql(
          `INSERT INTO coach_conversations
            (id, user_id, title, context_type, fen, opening_name, messages_json, daily_date, question_count, game_session_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          [
            sessionId,
            req.userId!,
            sessionTitle,
            parsed.data.mode,
            parsed.data.fen,
            parsed.data.openingName,
            JSON.stringify(updatedMessages),
            today,
            parsed.data.gameSessionId || null,
            now,
            now,
          ]
        );
      }

      applySkillEventSafe(req.userId!, 'strategic_understanding', `coach_study:${today}`, 2, 'ai_coach');
      bumpStreakDay(req.userId!);

      res.json({
        sessionId,
        gameSessionId: parsed.data.gameSessionId || null,
        title: sessionTitle,
        answer,
        messages: updatedMessages,
        usedToday: usedToday + 1,
        dailyLimit: config.freeDailyCoachQuestions,
        isUnlimited: isPro,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI Coach request failed. Please try again.',
      });
    }
  });

  router.post('/api/coach/clear-ended-game', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        gameSessionId: z.string().trim().min(1).max(100),
      })
      .safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid gameSessionId is required.' });
      return;
    }

    const { gameSessionId } = parsed.data;
    const today = utcToday();
    const matching = queryAll<{ id: string; daily_date: string; question_count: number }>(
      'SELECT id, daily_date, question_count FROM coach_conversations WHERE user_id = ? AND game_session_id = ?',
      [req.userId!, gameSessionId]
    );

    if (matching.length > 0) {
      const todayCount = matching
        .filter((r) => r.daily_date === today)
        .reduce((sum, r) => sum + (r.question_count || 0), 0);
      if (todayCount > 0) {
        const key = `coach_cleared_daily:${req.userId!}:${today}`;
        const prev = getSetting<number>(key, 0) || 0;
        setSetting(key, prev + todayCount);
      }
      runSql('DELETE FROM coach_conversations WHERE user_id = ? AND game_session_id = ?', [
        req.userId!,
        gameSessionId,
      ]);
    }

    res.json({ ok: true, clearedCount: matching.length });
  });

  router.delete('/api/coach/sessions/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    runSql('DELETE FROM coach_conversations WHERE id = ? AND user_id = ?', [String(req.params.id), req.userId!]);
    res.json({ ok: true });
  });

  // ── 2. GAME ANALYZER ──────────────────────────────────────────────────────
  router.get('/api/analyzer/games', requireAuth, (req: AuthedRequest, res: Response) => {
    const config = getPhase2Config();
    const user = loadUserState(req.userId!);
    const isPro = user ? isPremiumOrAdmin(user, req.userRole || 'learner') : false;
    const today = utcToday();
    const usedToday = getAnalyzedGameCountToday(req.userId!, today);

    const rows = queryAll<{
      id: string;
      title: string;
      white_name: string;
      black_name: string;
      player_color: string;
      result: string;
      opening_id: string | null;
      opening_name: string;
      eco: string;
      accuracy_white: number;
      accuracy_black: number;
      player_accuracy: number;
      opening_accuracy: number;
      middlegame_accuracy: number;
      endgame_accuracy: number;
      counts_json: string;
      summary_text: string;
      ai_feedback_text: string;
      created_at: string;
    }>(
      `SELECT id, title, white_name, black_name, player_color, result, opening_id, opening_name, eco,
              accuracy_white, accuracy_black, player_accuracy, opening_accuracy, middlegame_accuracy, endgame_accuracy,
              counts_json, summary_text, ai_feedback_text, created_at
       FROM analyzed_games WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
      [req.userId!]
    );

    let blunderTotal = 0;
    let bestAcc = 0;
    const games = rows.map((r) => {
      let counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
      try {
        counts = { ...counts, ...(JSON.parse(r.counts_json || '{}') as typeof counts) };
      } catch {
        // ignore
      }
      blunderTotal += counts.blunder || 0;
      if (r.player_accuracy > bestAcc) bestAcc = r.player_accuracy;
      return {
        id: r.id,
        title: r.title,
        whiteName: r.white_name,
        blackName: r.black_name,
        playerColor: r.player_color as 'w' | 'b',
        result: r.result,
        openingId: r.opening_id,
        openingName: r.opening_name,
        eco: r.eco,
        accuracyWhite: r.accuracy_white,
        accuracyBlack: r.accuracy_black,
        playerAccuracy: r.player_accuracy,
        openingAccuracy: r.opening_accuracy,
        middlegameAccuracy: r.middlegame_accuracy,
        endgameAccuracy: r.endgame_accuracy,
        counts,
        summaryText: r.summary_text,
        aiFeedbackText: r.ai_feedback_text,
        createdAt: r.created_at,
      };
    });

    const avgAccuracy =
      games.length > 0 ? Math.round(games.reduce((acc, g) => acc + g.playerAccuracy, 0) / games.length) : 0;

    res.json({
      isUnlimited: isPro,
      dailyLimit: config.freeDailyGameAnalyses,
      usedToday,
      rewardXp: config.gameAnalysisRewardXp,
      rewardPoints: config.gameAnalysisRewardPoints,
      stats: {
        totalGames: games.length,
        avgAccuracy,
        bestAccuracy: bestAcc,
        totalBlunders: blunderTotal,
      },
      games,
    });
  });

  router.post('/api/analyzer/analyze', requireAuth, (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        pgn: z.string().max(15000).optional(),
        moves: z.array(z.string().max(24)).max(200).optional(),
        playerColor: z.enum(['w', 'b']).default('w'),
        title: z.string().max(140).optional(),
      })
      .safeParse(req.body || {});

    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid PGN or move list.' });
      return;
    }

    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const config = getPhase2Config();
    const isPro = isPremiumOrAdmin(user, req.userRole || 'learner');
    const today = utcToday();
    const usedToday = getAnalyzedGameCountToday(req.userId!, today);

    if (!isPro && usedToday >= config.freeDailyGameAnalyses) {
      res.status(403).json({
        error: `Daily free Game Analyzer limit reached (${usedToday}/${config.freeDailyGameAnalyses} today). Upgrade to Gambit Pro for unlimited deep analyses.`,
        limitReached: true,
      });
      return;
    }

    let analysis;
    try {
      analysis = analyzeGameServer(parsed.data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to parse or analyze game.' });
      return;
    }

    const existingAnalysis = queryOne<{ id: string; ai_feedback_text: string; created_at: string }>(
      'SELECT id, ai_feedback_text, created_at FROM analyzed_games WHERE user_id = ? AND game_hash = ? ORDER BY created_at DESC LIMIT 1',
      [req.userId!, analysis.gameHash]
    );
    if (existingAnalysis) {
      res.status(200).json({
        id: existingAnalysis.id,
        ...analysis,
        aiFeedbackText: existingAnalysis.ai_feedback_text || '',
        createdAt: existingAnalysis.created_at,
        awardedXp: 0,
        awardedPoints: 0,
        newBalance: getPointsBalance(req.userId!),
        userXp: user.xp,
        reusedExisting: true,
      });
      return;
    }

    const id = makeId('ag');
    const now = new Date().toISOString();
    let awardedXp = 0;
    let awardedPoints = 0;

    runTransaction(() => {
      runSql(
        `INSERT INTO analyzed_games
          (id, user_id, title, pgn, white_name, black_name, player_color, result, opening_id, opening_name, eco,
           accuracy_white, accuracy_black, player_accuracy, opening_accuracy, middlegame_accuracy, endgame_accuracy,
           counts_json, moves_analysis_json, key_moments_json, summary_text, ai_feedback_text, game_hash, daily_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`,
        [
          id,
          req.userId!,
          analysis.title,
          analysis.pgn,
          analysis.whiteName,
          analysis.blackName,
          analysis.playerColor,
          analysis.result,
          analysis.openingId,
          analysis.openingName,
          analysis.eco,
          analysis.accuracyWhite,
          analysis.accuracyBlack,
          analysis.playerAccuracy,
          analysis.openingAccuracy,
          analysis.middlegameAccuracy,
          analysis.endgameAccuracy,
          JSON.stringify(analysis.counts),
          JSON.stringify(analysis.moves),
          JSON.stringify(analysis.keyMoments),
          analysis.summaryText,
          analysis.gameHash,
          today,
          now,
        ]
      );

      // Award XP & points once per unique game hash (prevents reward farming)
      const rewarded = creditPointsOnce(
        req.userId!,
        'game_analysis_reward',
        analysis.gameHash,
        config.gameAnalysisRewardPoints,
        `Game Analysis: ${analysis.title}`
      );
      if (rewarded) {
        awardedPoints = config.gameAnalysisRewardPoints;
        awardedXp = config.gameAnalysisRewardXp;
        user.xp = (user.xp || 0) + awardedXp;
        saveUserStateToDb(req.userId!, user, req.userRole || 'learner');
      }

      applySkillEventSafe(req.userId!, 'game_analysis', `game_analyzed:${analysis.gameHash}`, 5, 'game_analyzer');
      if (analysis.openingId) {
        applySkillEventSafe(
          req.userId!,
          'opening_knowledge',
          `game_opening:${analysis.gameHash}`,
          analysis.openingAccuracy >= 75 ? 3 : 1,
          'game_analyzer'
        );
      }
      bumpStreakDay(req.userId!);
    });

    res.status(201).json({
      id,
      ...analysis,
      aiFeedbackText: '',
      createdAt: now,
      awardedXp,
      awardedPoints,
      newBalance: getPointsBalance(req.userId!),
      userXp: user.xp,
    });
  });

  router.get('/api/analyzer/games/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const row = queryOne<Record<string, unknown>>(
      'SELECT * FROM analyzed_games WHERE id = ? AND user_id = ?',
      [String(req.params.id), req.userId!]
    );
    if (!row) {
      res.status(404).json({ error: 'Analyzed game not found.' });
      return;
    }
    res.json({
      id: row.id,
      title: row.title,
      pgn: row.pgn,
      whiteName: row.white_name,
      blackName: row.black_name,
      playerColor: row.player_color,
      result: row.result,
      openingId: row.opening_id,
      openingName: row.opening_name,
      eco: row.eco,
      accuracyWhite: row.accuracy_white,
      accuracyBlack: row.accuracy_black,
      playerAccuracy: row.player_accuracy,
      openingAccuracy: row.opening_accuracy,
      middlegameAccuracy: row.middlegame_accuracy,
      endgameAccuracy: row.endgame_accuracy,
      counts: JSON.parse(String(row.counts_json || '{}')),
      moves: JSON.parse(String(row.moves_analysis_json || '[]')),
      keyMoments: JSON.parse(String(row.key_moments_json || '[]')),
      summaryText: row.summary_text,
      aiFeedbackText: row.ai_feedback_text,
      createdAt: row.created_at,
    });
  });

  router.post('/api/analyzer/games/:id/ai-summary', requireAuth, async (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const row = queryOne<Record<string, unknown>>(
      'SELECT * FROM analyzed_games WHERE id = ? AND user_id = ?',
      [id, req.userId!]
    );
    if (!row) {
      res.status(404).json({ error: 'Analyzed game not found.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Game Review requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const config = getPhase2Config();
    const keyMoments = JSON.parse(String(row.key_moments_json || '[]')) as {
      moveNumber: number;
      side: string;
      san: string;
      bestSan: string;
      classification: string;
      cpLoss: number;
      explanation: string;
    }[];

    const momentsText =
      keyMoments.length > 0
        ? keyMoments
            .map(
              (m) =>
                `Move ${m.moveNumber} (${m.side === 'w' ? 'White' : 'Black'}): played ${m.san} [${m.classification}, -${(m.cpLoss / 100).toFixed(1)}], better was ${m.bestSan}.`
            )
            .join('\n')
        : 'No major blunders or mistakes detected.';

    try {
      const interaction = await ai.interactions.create({
        model: config.aiCoachModel,
        system_instruction:
          'You are a friendly, insightful chess coach summarizing a completed student game. Base every observation strictly on the verified metrics and key moments below. Give: 1) What went well, 2) Top mistake theme to fix, 3) One concrete training drill for next week. Keep it under 180 words.',
        input: [
          `Title: ${row.title}`,
          `Opening: ${row.opening_name} (${row.eco || 'N/A'})`,
          `Student Side: ${row.player_color === 'w' ? 'White' : 'Black'} | Result: ${row.result}`,
          `Accuracy: Overall ${row.player_accuracy}% (Opening ${row.opening_accuracy}%, Middlegame ${row.middlegame_accuracy}%, Endgame ${row.endgame_accuracy}%)`,
          `Key Moments:\n${momentsText}`,
        ].join('\n'),
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const feedback = interaction.output_text?.trim();
      if (!feedback) {
        res.status(502).json({ error: 'AI returned an empty game summary.' });
        return;
      }

      runSql('UPDATE analyzed_games SET ai_feedback_text = ? WHERE id = ? AND user_id = ?', [
        feedback,
        id,
        req.userId!,
      ]);
      res.json({ aiFeedbackText: feedback });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to generate AI game review.',
      });
    }
  });

  router.delete('/api/analyzer/games/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    runSql('DELETE FROM analyzed_games WHERE id = ? AND user_id = ?', [String(req.params.id), req.userId!]);
    res.json({ ok: true });
  });

  // ── 3. WEEKLY PROGRESS REPORTS ────────────────────────────────────────────
  router.get('/api/reports/weekly', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const config = getPhase2Config();
    const currentReport = computeWeeklyReportData(req.userId!, user);
    const pastRows = queryAll<{ week_key: string; summary_json: string; claimed_bonus: number; updated_at: string }>(
      'SELECT week_key, summary_json, claimed_bonus, updated_at FROM weekly_reports WHERE user_id = ? ORDER BY week_key DESC LIMIT 8',
      [req.userId!]
    );

    res.json({
      bonusXp: config.weeklyReportBonusXp,
      bonusPoints: config.weeklyReportBonusPoints,
      currentReport,
      pastReports: pastRows.map((r) => ({
        weekKey: r.week_key,
        claimedBonus: Boolean(r.claimed_bonus),
        updatedAt: r.updated_at,
        summary: (() => {
          try {
            return JSON.parse(r.summary_json || '{}');
          } catch {
            return {};
          }
        })(),
      })),
    });
  });

  router.post('/api/reports/weekly/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = loadUserState(req.userId!);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const config = getPhase2Config();
    const report = computeWeeklyReportData(req.userId!, user);
    const now = new Date().toISOString();

    let rewardedXp = 0;
    let rewardedPoints = 0;

    runTransaction(() => {
      const existing = queryOne<{ id: string; claimed_bonus: number }>(
        'SELECT id, claimed_bonus FROM weekly_reports WHERE user_id = ? AND week_key = ?',
        [req.userId!, report.weekKey]
      );
      if (existing) {
        runSql('UPDATE weekly_reports SET summary_json = ?, claimed_bonus = 1, updated_at = ? WHERE id = ?', [
          JSON.stringify(report),
          now,
          existing.id,
        ]);
      } else {
        runSql(
          'INSERT INTO weekly_reports (id, user_id, week_key, summary_json, claimed_bonus, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)',
          [makeId('wr'), req.userId!, report.weekKey, JSON.stringify(report), now, now]
        );
      }

      const granted = creditPointsOnce(
        req.userId!,
        'weekly_report_checkin',
        report.weekKey,
        config.weeklyReportBonusPoints,
        `Weekly Report Check-In (${report.weekKey})`
      );
      if (granted) {
        rewardedPoints = config.weeklyReportBonusPoints;
        rewardedXp = config.weeklyReportBonusXp;
        user.xp = (user.xp || 0) + rewardedXp;
        saveUserStateToDb(req.userId!, user, req.userRole || 'learner');
      }
      bumpStreakDay(req.userId!);
    });

    res.json({
      claimed: true,
      weekKey: report.weekKey,
      rewardedXp,
      rewardedPoints,
      newBalance: getPointsBalance(req.userId!),
      userXp: user.xp,
    });
  });

  // ── 4. PERSONALIZED RECOMMENDATIONS ENGINE ────────────────────────────────
  router.get('/api/recommendations', (req: AuthedRequest, res: Response) => {
    const config = getPhase2Config();
    if (!config.recommendationsEnabled) {
      res.json({ enabled: false, items: [] });
      return;
    }

    const authed = getOptionalUser(req, loadUserState);
    const openings = getAllOpenings(false);
    const items: {
      key: string;
      priority: 'high' | 'medium' | 'normal';
      category: string;
      title: string;
      reason: string;
      actionLabel: string;
      targetTab: 'hub' | 'learn' | 'openings' | 'play' | 'train' | 'coach';
      targetOpeningId?: string;
      targetSubTab?: string;
      status: 'active' | 'completed' | 'dismissed';
    }[] = [];

    if (!authed) {
      const starterOpening = openings.find((o) => o.difficulty === 'Beginner') || openings[0];
      items.push(
        {
          key: 'guest_daily_puzzles',
          priority: 'high',
          category: 'Daily Puzzles',
          title: 'Solve Today’s 3 Free Chess Puzzles',
          reason: 'Sharpen your pattern recognition with Checkmate & Fork challenges.',
          actionLabel: 'Open Daily Puzzles',
          targetTab: 'hub',
          status: 'active',
        },
        {
          key: 'guest_beginner_academy',
          priority: 'high',
          category: 'Fundamentals',
          title: 'Explore the 10-Lesson Beginner Academy',
          reason: 'Build a rock-solid foundation in piece movement, captures, and castling.',
          actionLabel: 'Start Beginner Course',
          targetTab: 'learn',
          status: 'active',
        },
        {
          key: 'guest_starter_opening',
          priority: 'medium',
          category: 'Opening Study',
          title: `Learn ${starterOpening?.name || 'Italian Game'}`,
          reason: 'Master one classic beginner opening with step-by-step explanations.',
          actionLabel: 'Study Opening',
          targetTab: 'openings',
          targetOpeningId: starterOpening?.id,
          status: 'active',
        }
      );
      res.json({ enabled: true, isAuthenticated: false, items });
      return;
    }

    const { userId, user } = authed;
    const actionRows = queryAll<{ rec_key: string; status: string }>(
      'SELECT rec_key, status FROM user_recommendation_actions WHERE user_id = ?',
      [userId]
    );
    const statusMap = new Map(actionRows.map((a) => [a.rec_key, a.status as 'completed' | 'dismissed' | 'active']));
    const getStatus = (key: string) => statusMap.get(key) || 'active';

    // 1) Today's daily puzzles remaining
    const today = utcToday();
    const solvedToday =
      queryOne<{ c: number }>(
        'SELECT COUNT(*) as c FROM daily_puzzle_attempts WHERE user_id = ? AND puzzle_date = ? AND solved = 1',
        [userId, today]
      )?.c || 0;
    const phase1Cfg = getPhase1Config();
    if (solvedToday < phase1Cfg.freeDailyPuzzles) {
      items.push({
        key: `daily_puzzles_${today}`,
        priority: 'high',
        category: 'Daily Practice',
        title: `Finish Today’s Daily Puzzles (${solvedToday}/${phase1Cfg.freeDailyPuzzles} done)`,
        reason: 'Earn no-hint XP bonuses and keep your learning streak alive today.',
        actionLabel: 'Solve Puzzles',
        targetTab: 'hub',
        status: getStatus(`daily_puzzles_${today}`),
      });
    }

    // 2) Spaced repetition due items
    const dueCount = (user.reviewQueue || []).filter((r) => new Date(r.dueAt).getTime() <= Date.now()).length;
    if (dueCount > 0) {
      items.push({
        key: 'due_reviews',
        priority: 'high',
        category: 'Memory Retention',
        title: `Clear ${dueCount} Due Spaced-Repetition Drill${dueCount > 1 ? 's' : ''}`,
        reason: 'Reviewing moves right before you forget them locks opening lines into long-term memory.',
        actionLabel: 'Start Memory Review',
        targetTab: 'train',
        status: getStatus('due_reviews'),
      });
    }

    // 3) Recent analyzed game blunder / low accuracy
    const latestGame = queryOne<{
      id: string;
      opening_name: string;
      player_accuracy: number;
      endgame_accuracy: number;
      opening_accuracy: number;
      counts_json: string;
    }>(
      'SELECT id, opening_name, player_accuracy, endgame_accuracy, opening_accuracy, counts_json FROM analyzed_games WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
      [userId]
    );
    if (latestGame) {
      let counts = { mistake: 0, blunder: 0 };
      try {
        counts = JSON.parse(latestGame.counts_json || '{}');
      } catch {
        // ignore
      }
      if ((counts.blunder || 0) > 0 || latestGame.player_accuracy < 75) {
        const key = `review_game_${latestGame.id}`;
        items.push({
          key,
          priority: 'high',
          category: 'Game Review',
          title: `Review Key Mistakes in ${latestGame.opening_name} (${latestGame.player_accuracy}% accuracy)`,
          reason: `Our Game Analyzer flagged ${counts.blunder || 0} blunder(s) and ${counts.mistake || 0} mistake(s). Review the turning points with AI Coach.`,
          actionLabel: 'Open Game Analyzer',
          targetTab: 'coach',
          targetSubTab: 'analyzer',
          status: getStatus(key),
        });
      }
    } else {
      items.push({
        key: 'first_game_analysis',
        priority: 'medium',
        category: 'Game Analyzer',
        title: 'Analyze Your First Game (PGN or Practice Match)',
        reason: 'Get move-by-move accuracy, blunder detection, and phase grades — plus +25 XP on your first unique game.',
        actionLabel: 'Open Game Analyzer',
        targetTab: 'coach',
        targetSubTab: 'analyzer',
        status: getStatus('first_game_analysis'),
      });
    }

    // 4) Weakest Skill Category from Phase 1 profile
    const prof = queryOne<{ skills_json: string }>('SELECT skills_json FROM user_skill_profiles WHERE user_id = ?', [
      userId,
    ]);
    if (prof) {
      try {
        const sMap = JSON.parse(prof.skills_json || '{}') as Record<string, number>;
        const weakest = [...SKILL_CATEGORIES].sort((a, b) => (sMap[a.id] ?? 10) - (sMap[b.id] ?? 10))[0];
        if (weakest) {
          const targetTab: 'hub' | 'learn' | 'openings' | 'play' | 'train' | 'coach' =
            weakest.id === 'opening_knowledge'
              ? 'openings'
              : weakest.id === 'endgame_knowledge'
                ? 'train'
                : weakest.id === 'game_analysis'
                  ? 'coach'
                  : 'hub';
          items.push({
            key: `weak_skill_${weakest.id}`,
            priority: 'medium',
            category: 'Skill Focus',
            title: `Train ${weakest.label} (Score: ${sMap[weakest.id] ?? 10}/100)`,
            reason: weakest.description,
            actionLabel: 'Train Skill',
            targetTab,
            status: getStatus(`weak_skill_${weakest.id}`),
          });
        }
      } catch {
        // ignore
      }
    }

    // 5) Weakest / Unstarted Beginner Opening
    const weakOpening =
      openings
        .filter((o) => (user.mastery[o.id]?.masteryScore ?? 0) < 70)
        .sort((a, b) => (user.mastery[a.id]?.masteryScore ?? 0) - (user.mastery[b.id]?.masteryScore ?? 0))[0] ||
      openings[0];
    if (weakOpening) {
      const score = user.mastery[weakOpening.id]?.masteryScore ?? 0;
      items.push({
        key: `study_opening_${weakOpening.id}`,
        priority: 'normal',
        category: 'Opening Repertoire',
        title: `${score > 0 ? 'Strengthen' : 'Explore'} ${weakOpening.name} (${score}% mastery)`,
        reason: `Read the Strategy Guide and practice the main line moves (${weakOpening.difficulty}).`,
        actionLabel: 'Open Strategy Guide',
        targetTab: 'openings',
        targetOpeningId: weakOpening.id,
        status: getStatus(`study_opening_${weakOpening.id}`),
      });
    }

    // 6) Incomplete Learning Path
    const completedLessons = new Set(
      queryAll<{ lesson_id: string }>('SELECT lesson_id FROM user_learning_path_progress WHERE user_id = ?', [
        userId,
      ]).map((r) => r.lesson_id)
    );
    const nextPath = queryOne<{ id: string; title: string; modules_json: string }>(
      'SELECT id, title, modules_json FROM learning_paths WHERE published = 1 ORDER BY sort_order ASC LIMIT 1'
    );
    if (nextPath) {
      items.push({
        key: `path_${nextPath.id}`,
        priority: 'normal',
        category: 'Learning Path',
        title: `Continue "${nextPath.title}" (${completedLessons.size} path lessons done)`,
        reason: 'Structured step-by-step modules award extra skill points and path completion bonuses.',
        actionLabel: 'Open Learning Paths',
        targetTab: 'hub',
        targetSubTab: 'paths',
        status: getStatus(`path_${nextPath.id}`),
      });
    }

    res.json({
      enabled: true,
      isAuthenticated: true,
      items: items.filter((i) => i.status !== 'dismissed'),
    });
  });

  router.post('/api/recommendations/:key/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const recKey = String(req.params.key).slice(0, 100);
    const status = req.body?.status === 'dismissed' ? 'dismissed' : req.body?.status === 'active' ? 'active' : 'completed';
    const now = new Date().toISOString();
    const existing = queryOne<{ rec_key: string }>(
      'SELECT rec_key FROM user_recommendation_actions WHERE user_id = ? AND rec_key = ?',
      [req.userId!, recKey]
    );
    if (existing) {
      runSql('UPDATE user_recommendation_actions SET status = ?, updated_at = ? WHERE user_id = ? AND rec_key = ?', [
        status,
        now,
        req.userId!,
        recKey,
      ]);
    } else {
      runSql('INSERT INTO user_recommendation_actions (user_id, rec_key, status, updated_at) VALUES (?, ?, ?, ?)', [
        req.userId!,
        recKey,
        status,
        now,
      ]);
    }
    res.json({ ok: true, recKey, status });
  });

  // ── 5. ADMIN PHASE 2 MANAGEMENT ───────────────────────────────────────────
  router.get('/api/admin/phase2/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const config = getPhase2Config();
    const coachSessions = queryOne<{ c: number; q: number }>(
      'SELECT COUNT(*) as c, COALESCE(SUM(question_count), 0) as q FROM coach_conversations'
    );
    const analyzedStats = queryOne<{ c: number; avgAcc: number }>(
      'SELECT COUNT(*) as c, COALESCE(AVG(player_accuracy), 0) as avgAcc FROM analyzed_games'
    );
    const reportStats = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM weekly_reports');
    const recentGames = queryAll<{
      id: string;
      user_id: string;
      title: string;
      opening_name: string;
      player_accuracy: number;
      created_at: string;
    }>(
      'SELECT id, user_id, title, opening_name, player_accuracy, created_at FROM analyzed_games ORDER BY created_at DESC LIMIT 12'
    );

    res.json({
      config,
      defaults: DEFAULT_PHASE2_CONFIG,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      stats: {
        coachConversations: coachSessions?.c || 0,
        coachQuestionsTotal: coachSessions?.q || 0,
        analyzedGamesTotal: analyzedStats?.c || 0,
        avgAnalyzedAccuracy: Math.round(analyzedStats?.avgAcc || 0),
        weeklyReportsSaved: reportStats?.c || 0,
      },
      recentGames,
    });
  });

  router.put('/api/admin/phase2/config', requireAdmin, (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        aiCoachEnabled: z.boolean(),
        aiCoachModel: z.enum(['gemini-helium', 'gemini-4-hydrogen']),
        freeDailyCoachQuestions: z.number().int().min(0).max(100),
        freeDailyGameAnalyses: z.number().int().min(0).max(50),
        gameAnalysisRewardXp: z.number().int().min(0).max(500),
        gameAnalysisRewardPoints: z.number().int().min(0).max(500),
        weeklyReportBonusXp: z.number().int().min(0).max(500),
        weeklyReportBonusPoints: z.number().int().min(0).max(500),
        recommendationsEnabled: z.boolean(),
      })
      .safeParse(req.body || {});

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Phase 2 configuration values.' });
      return;
    }

    savePhase2Config(parsed.data);
    writeAuditLog(
      req.userId!,
      'Admin',
      'phase2.config_updated',
      'phase2_config',
      `Model=${parsed.data.aiCoachModel}, FreeCoach=${parsed.data.freeDailyCoachQuestions}/d, FreeAnalyzer=${parsed.data.freeDailyGameAnalyses}/d`
    );
    res.json({ config: parsed.data });
  });

  return router;
}
