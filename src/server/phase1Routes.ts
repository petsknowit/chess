import express, { Request, Response, NextFunction } from 'express';
import { Chess } from 'chess.js';
import { z } from 'zod';
import { getAllOpenings, queryAll, queryOne, runSql, runTransaction, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import {
  DEFAULT_PHASE1_CONFIG,
  PHASE1_ACHIEVEMENTS,
  SKILL_CATEGORIES,
  getPhase1Config,
  savePhase1Config,
  type LearningPathModule,
  type Phase1Config,
  type SkillCategoryId,
} from './phase1Db.ts';
import type { AcademyUser } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface RouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, state: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
}

function getOptionalUser(req: AuthedRequest, loadUserState: (id: string) => AcademyUser | null): {
  userId: string;
  role: 'learner' | 'admin';
  user: AcademyUser;
} | null {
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

function dateDiffDays(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  return Math.round((db - da) / 86400000);
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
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

function spendPoints(userId: string, referenceKey: string, amount: number, description: string): boolean {
  if (amount <= 0) return false;
  const bal = getPointsBalance(userId);
  if (bal < amount) return false;
  const nextBal = bal - amount;
  runSql(
    'INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?)',
    [makeId('pt'), userId, referenceKey, -amount, nextBal, 'spend', description, new Date().toISOString()]
  );
  return true;
}

function recordMeaningfulActivity(userId: string): { currentStreak: number; bestStreak: number } {
  const today = utcToday();
  const row = queryOne<{
    current_streak: number;
    best_streak: number;
    last_activity_date: string | null;
    streak_freeze_count: number;
    history_json: string;
  }>('SELECT * FROM user_learning_streaks WHERE user_id = ?', [userId]);

  const now = new Date().toISOString();
  if (!row) {
    runSql(
      `INSERT INTO user_learning_streaks (user_id, current_streak, best_streak, last_activity_date, streak_freeze_count, history_json, updated_at)
       VALUES (?, 1, 1, ?, 0, ?, ?)`,
      [userId, today, JSON.stringify([today]), now]
    );
    return { currentStreak: 1, bestStreak: 1 };
  }

  let history: string[] = [];
  try {
    history = JSON.parse(row.history_json || '[]') as string[];
  } catch {
    history = [];
  }
  if (!history.includes(today)) history.push(today);
  history = history.slice(-60);

  let nextStreak = row.current_streak;
  if (row.last_activity_date === today) {
    return { currentStreak: row.current_streak, bestStreak: row.best_streak };
  } else if (row.last_activity_date) {
    const gap = dateDiffDays(row.last_activity_date, today);
    if (gap === 1) {
      nextStreak = row.current_streak + 1;
    } else if (gap === 2 && row.streak_freeze_count > 0) {
      nextStreak = row.current_streak + 1;
      runSql('UPDATE user_learning_streaks SET streak_freeze_count = streak_freeze_count - 1 WHERE user_id = ?', [userId]);
    } else {
      nextStreak = 1;
    }
  } else {
    nextStreak = 1;
  }

  const nextBest = Math.max(row.best_streak, nextStreak);
  runSql(
    'UPDATE user_learning_streaks SET current_streak = ?, best_streak = ?, last_activity_date = ?, history_json = ?, updated_at = ? WHERE user_id = ?',
    [nextStreak, nextBest, today, JSON.stringify(history), now, userId]
  );
  return { currentStreak: nextStreak, bestStreak: nextBest };
}

function getLevelForScore(score: number, config: Phase1Config): string {
  const t = config.skillThresholds;
  if (score >= t.expert) return 'Expert';
  if (score >= t.advanced) return 'Advanced';
  if (score >= t.intermediate) return 'Intermediate';
  if (score >= t.developing) return 'Developing';
  return 'Beginner';
}

function mapPuzzleCategoryToSkill(category: string): SkillCategoryId {
  const c = category.toLowerCase();
  if (c.includes('mate')) return 'checkmate_knowledge';
  if (c.includes('defen') || c.includes('saving')) return 'defensive_awareness';
  if (c.includes('endgame')) return 'endgame_knowledge';
  if (c.includes('opening')) return 'opening_knowledge';
  if (c.includes('discovered') || c.includes('combination')) return 'calculation_planning';
  return 'tactical_awareness';
}

function applySkillEvent(
  userId: string,
  category: SkillCategoryId,
  eventKey: string,
  delta: number,
  sourceType: string
): { applied: boolean; overallScore: number; overallLevel: string } {
  const config = getPhase1Config();
  const profileRow = queryOne<{ skills_json: string; history_json: string }>(
    'SELECT skills_json, history_json FROM user_skill_profiles WHERE user_id = ?',
    [userId]
  );
  let skills: Record<SkillCategoryId, number> = {} as Record<SkillCategoryId, number>;
  let history: { date: string; overall: number }[] = [];
  for (const sc of SKILL_CATEGORIES) skills[sc.id] = 10;
  if (profileRow) {
    try {
      skills = { ...skills, ...(JSON.parse(profileRow.skills_json || '{}') as Partial<Record<SkillCategoryId, number>>) };
      history = JSON.parse(profileRow.history_json || '[]') as { date: string; overall: number }[];
    } catch {
      // keep defaults
    }
  }

  const existingEvent = queryOne<{ id: string }>(
    'SELECT id FROM skill_events WHERE user_id = ? AND category = ? AND event_key = ?',
    [userId, category, eventKey]
  );
  const currentOverall = Math.round(
    SKILL_CATEGORIES.reduce((sum, sc) => sum + (skills[sc.id] || 0), 0) / SKILL_CATEGORIES.length
  );
  if (existingEvent) {
    return { applied: false, overallScore: currentOverall, overallLevel: getLevelForScore(currentOverall, config) };
  }

  const nextVal = Math.max(0, Math.min(100, (skills[category] ?? 10) + delta));
  skills[category] = nextVal;
  const overall = Math.round(
    SKILL_CATEGORIES.reduce((sum, sc) => sum + (skills[sc.id] || 0), 0) / SKILL_CATEGORIES.length
  );
  const level = getLevelForScore(overall, config);
  const today = utcToday();
  const now = new Date().toISOString();

  runSql(
    'INSERT INTO skill_events (id, user_id, category, event_key, delta, score_after, source_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [makeId('ske'), userId, category, eventKey, delta, nextVal, sourceType, now]
  );

  const histIdx = history.findIndex((h) => h.date === today);
  if (histIdx >= 0) history[histIdx].overall = overall;
  else history.push({ date: today, overall });
  history = history.slice(-30);

  runSql(
    `INSERT INTO user_skill_profiles (user_id, overall_score, overall_level, skills_json, history_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET overall_score=excluded.overall_score, overall_level=excluded.overall_level, skills_json=excluded.skills_json, history_json=excluded.history_json, updated_at=excluded.updated_at`,
    [userId, overall, level, JSON.stringify(skills), JSON.stringify(history), now]
  );
  return { applied: true, overallScore: overall, overallLevel: level };
}

function syncSkillProfileFromExistingData(userId: string, user: AcademyUser): void {
  // Sync real existing mastery/games/lessons into skill_events idempotently so nothing inflates on refresh
  for (const [opId, m] of Object.entries(user.mastery || {})) {
    if (m?.lessonCompleted) {
      applySkillEvent(userId, 'opening_knowledge', `op_lesson_${opId}`, 6, 'opening_lesson');
    }
    if ((m?.masteryScore || 0) >= 85) {
      applySkillEvent(userId, 'strategic_understanding', `op_master_${opId}`, 6, 'opening_mastery');
    }
  }
  for (const lid of user.onboarding?.completedLessonIds || []) {
    applySkillEvent(userId, 'piece_movement', `onb_lesson_${lid}`, 5, 'beginner_lesson');
    applySkillEvent(userId, 'board_awareness', `onb_board_${lid}`, 4, 'beginner_lesson');
  }
  const gameCount = user.games?.length || 0;
  if (gameCount > 0) {
    for (let i = 0; i < Math.min(gameCount, 6); i++) {
      applySkillEvent(userId, 'game_analysis', `game_played_${user.games[i]?.id || i}`, 5, 'game');
    }
  }
}

function ensureWeeklyGoals(userId: string, config: Phase1Config) {
  const wk = isoWeekKey();
  const now = new Date().toISOString();
  for (const tpl of config.weeklyGoalTemplates) {
    runSql(
      `INSERT OR IGNORE INTO user_weekly_goals (id, user_id, week_key, goal_key, label, target, progress, reward_xp, reward_points, claimed, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?)`,
      [makeId('wg'), userId, wk, tpl.goalKey, tpl.label, tpl.target, tpl.rewardXp, tpl.rewardPoints, now]
    );
  }
  return wk;
}

function incrementWeeklyGoal(userId: string, goalKey: string, amount = 1): void {
  const config = getPhase1Config();
  const wk = ensureWeeklyGoals(userId, config);
  runSql(
    'UPDATE user_weekly_goals SET progress = MIN(target, progress + ?), updated_at = ? WHERE user_id = ? AND week_key = ? AND goal_key = ?',
    [amount, new Date().toISOString(), userId, wk, goalKey]
  );
}

function checkAndUnlockAchievements(
  userId: string,
  user: AcademyUser,
  role: 'learner' | 'admin',
  saveUserStateToDb: RouterDeps['saveUserStateToDb']
): { id: string; title: string; rewardXp: number; rewardPoints: number }[] {
  const solvedRow = queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM daily_puzzle_attempts WHERE user_id = ? AND solved = 1', [userId]);
  const noHintRow = queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM daily_puzzle_attempts WHERE user_id = ? AND solved = 1 AND hints_used = 0', [userId]);
  const streakRow = queryOne<{ best_streak: number }>('SELECT best_streak FROM user_learning_streaks WHERE user_id = ?', [userId]);
  const lessonRow = queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM user_learning_path_progress WHERE user_id = ?', [userId]);
  const skillRow = queryOne<{ overall_score: number }>('SELECT overall_score FROM user_skill_profiles WHERE user_id = ?', [userId]);
  const dailyBonusRow = queryOne<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM point_transactions WHERE user_id = ? AND rule_id = 'daily_puzzle_sweep'",
    [userId]
  );

  // Check if any learning path is 100% completed
  const paths = queryAll<{ id: string; modules_json: string }>('SELECT id, modules_json FROM learning_paths WHERE published = 1');
  let completedAnyPath = false;
  for (const p of paths) {
    const mods = JSON.parse(p.modules_json || '[]') as LearningPathModule[];
    const totalLessons = mods.reduce((s, m) => s + m.lessons.length, 0);
    if (totalLessons === 0) continue;
    const doneRow = queryOne<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM user_learning_path_progress WHERE user_id = ? AND path_id = ?',
      [userId, p.id]
    );
    if ((doneRow?.cnt || 0) >= totalLessons) {
      completedAnyPath = true;
      break;
    }
  }

  const solvedCount = solvedRow?.cnt || 0;
  const noHintCount = noHintRow?.cnt || 0;
  const bestStreak = streakRow?.best_streak || 0;
  const lessonCount = lessonRow?.cnt || 0;
  const overallScore = skillRow?.overall_score || 0;
  const dailySweeps = dailyBonusRow?.cnt || 0;

  const unlocked: { id: string; title: string; rewardXp: number; rewardPoints: number }[] = [];
  let xpBonus = 0;

  for (const def of PHASE1_ACHIEVEMENTS) {
    let earned = false;
    if (def.id === 'p1_first_puzzle' && solvedCount >= 1) earned = true;
    if (def.id === 'p1_five_puzzles' && solvedCount >= 5) earned = true;
    if (def.id === 'p1_no_hint_master' && noHintCount >= 3) earned = true;
    if (def.id === 'p1_daily_sweep' && dailySweeps >= 1) earned = true;
    if (def.id === 'p1_streak_3' && bestStreak >= 3) earned = true;
    if (def.id === 'p1_streak_7' && bestStreak >= 7) earned = true;
    if (def.id === 'p1_first_path_lesson' && lessonCount >= 1) earned = true;
    if (def.id === 'p1_complete_path' && completedAnyPath) earned = true;
    if (def.id === 'p1_skill_developing' && overallScore >= 35) earned = true;
    if (def.id === 'p1_skill_intermediate' && overallScore >= 55) earned = true;
    if (!earned) continue;

    const already = queryOne<{ achievement_id: string }>(
      'SELECT achievement_id FROM user_phase1_achievements WHERE user_id = ? AND achievement_id = ?',
      [userId, def.id]
    );
    if (already) continue;

    runSql(
      'INSERT INTO user_phase1_achievements (user_id, achievement_id, unlocked_at, reward_xp, reward_points) VALUES (?, ?, ?, ?, ?)',
      [userId, def.id, new Date().toISOString(), def.rewardXp, def.rewardPoints]
    );
    creditPointsOnce(userId, 'phase1_achievement', def.id, def.rewardPoints, `Achievement unlocked: ${def.title}`);
    xpBonus += def.rewardXp;
    unlocked.push({ id: def.id, title: def.title, rewardXp: def.rewardXp, rewardPoints: def.rewardPoints });
  }

  if (xpBonus > 0) {
    saveUserStateToDb(
      userId,
      { ...user, xp: (user.xp || 0) + xpBonus, dailyXpEarned: (user.dailyXpEarned || 0) + xpBonus },
      role
    );
  }
  return unlocked;
}

function normalizeSan(san: string): string {
  return san.trim().replace(/[+#?!]+$/g, '');
}

interface PuzzleRow {
  id: string;
  title: string;
  theme: string;
  category: string;
  difficulty: string;
  fen: string;
  solution_san: string;
  alt_solutions_json: string;
  hint: string;
  explanation: string;
  is_daily: number;
  active: number;
  access_tier: string;
  estimated_seconds: number;
  reward_xp: number;
  reward_points: number;
  attempts: number;
  solved: number;
}

function getDailyScheduledPuzzles(dateStr: string): PuzzleRow[] {
  const all = queryAll<PuzzleRow>(
    'SELECT * FROM chess_puzzles WHERE active = 1 ORDER BY is_daily DESC, id ASC'
  );
  if (all.length === 0) return [];
  // Deterministic daily rotation so every user sees the same fresh daily collection
  const seed = hashSeed(`gambit-daily-${dateStr}`);
  const freePool = all.filter((p) => (p.access_tier || 'free') === 'free');
  const proPool = all.filter((p) => p.access_tier === 'premium');
  const rotate = <T,>(arr: T[], offset: number) =>
    arr.length === 0 ? [] : arr.map((_, i) => arr[(i + offset) % arr.length]);
  return [...rotate(freePool, seed % Math.max(1, freePool.length)), ...rotate(proPool, seed % Math.max(1, proPool.length))];
}

function buildWrongMoveFeedback(fen: string, playedSan: string, expectedSan: string): string {
  try {
    const c = new Chess(fen);
    const mv = c.move(playedSan);
    if (!mv) return 'That move is not legal in this position.';
    if (c.isStalemate()) return 'Careful! That move results in stalemate (a draw) instead of winning.';
    if (mv.captured) {
      return `Capturing on ${mv.to} looks tempting, but there is a stronger tactical continuation. Look for checks or material forks!`;
    }
    if (expectedSan.includes('#')) {
      return `${playedSan} doesn’t deliver checkmate right away. Look for a move that traps the enemy king completely!`;
    }
    if (expectedSan.includes('+')) {
      return `${playedSan} doesn't create the most forcing check or skewer. Look for a knight or bishop check that targets multiple enemy pieces!`;
    }
    return `${playedSan} isn’t the most accurate tactical move here. Scan checks, captures, and hanging pieces before trying again.`;
  } catch {
    return 'Not quite! Double-check the tactical threat and look for a stronger forcing move.';
  }
}

export function createPhase1Router(deps: RouterDeps) {
  const { requireAuth, requireAdmin, loadUserState, saveUserStateToDb } = deps;
  const router = express.Router();

  // ── 1. DAILY PUZZLES ────────────────────────────────────────────────────────
  router.get('/api/puzzles/daily', (req: AuthedRequest, res: Response) => {
    const config = getPhase1Config();
    const today = utcToday();
    const authed = getOptionalUser(req, loadUserState);
    const isPro = authed ? isPremiumOrAdmin(authed.user, authed.role) : false;
    const allowance = isPro ? config.premiumDailyPuzzles : config.freeDailyPuzzles;

    const scheduled = getDailyScheduledPuzzles(today);
    const totalAvailable = Math.min(scheduled.length, config.premiumDailyPuzzles);

    const attemptsMap = new Map<string, {
      solved: number;
      hints_used: number;
      attempts_count: number;
      first_try: number;
      reward_xp: number;
      reward_points: number;
      completed_at: string | null;
    }>();

    let solvedAllTime = 0;
    let totalAttemptsAllTime = 0;
    let historyRows: {
      puzzle_id: string;
      puzzle_date: string;
      solved: number;
      hints_used: number;
      attempts_count: number;
      reward_xp: number;
      reward_points: number;
      completed_at: string | null;
    }[] = [];

    if (authed) {
      const todayRows = queryAll<{
        puzzle_id: string;
        solved: number;
        hints_used: number;
        attempts_count: number;
        first_try: number;
        reward_xp: number;
        reward_points: number;
        completed_at: string | null;
      }>('SELECT * FROM daily_puzzle_attempts WHERE user_id = ? AND puzzle_date = ?', [authed.userId, today]);
      for (const r of todayRows) attemptsMap.set(r.puzzle_id, r);

      const agg = queryOne<{ total_a: number; total_s: number }>(
        'SELECT COALESCE(SUM(attempts_count), 0) as total_a, COALESCE(SUM(solved), 0) as total_s FROM daily_puzzle_attempts WHERE user_id = ?',
        [authed.userId]
      );
      totalAttemptsAllTime = agg?.total_a || 0;
      solvedAllTime = agg?.total_s || 0;

      historyRows = queryAll(
        'SELECT puzzle_id, puzzle_date, solved, hints_used, attempts_count, reward_xp, reward_points, completed_at FROM daily_puzzle_attempts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20',
        [authed.userId]
      );
    }

    const titleById = new Map(scheduled.map((p) => [p.id, p.title]));
    const puzzles = scheduled.slice(0, totalAvailable).map((p, idx) => {
      const locked = idx >= allowance;
      const att = attemptsMap.get(p.id);
      const solved = Boolean(att?.solved);
      return {
        id: p.id,
        slotNumber: idx + 1,
        title: p.title,
        theme: p.theme,
        category: p.category || p.theme,
        difficulty: p.difficulty,
        fen: p.fen,
        estimatedSeconds: p.estimated_seconds || 25,
        rewardXp: p.reward_xp || config.puzzleBaseXp,
        rewardPoints: p.reward_points || config.puzzleBasePoints,
        accessTier: p.access_tier || 'free',
        locked,
        solved,
        hintsUsed: att?.hints_used || 0,
        attemptsCount: att?.attempts_count || 0,
        hint: !locked && (att?.hints_used || 0) > 0 ? p.hint : null,
        solutionSan: !locked && solved ? p.solution_san : null,
        explanation: !locked && solved ? p.explanation : null,
      };
    });

    const dailySolvedCount = puzzles.filter((p) => !p.locked && p.solved).length;
    const dailyTargetCount = puzzles.filter((p) => !p.locked).length;
    const streakRow = authed
      ? queryOne<{ current_streak: number; best_streak: number }>(
          'SELECT current_streak, best_streak FROM user_learning_streaks WHERE user_id = ?',
          [authed.userId]
        )
      : null;

    res.json({
      date: today,
      isAuthenticated: Boolean(authed),
      isPremium: isPro,
      allowance,
      freeDailyPuzzles: config.freeDailyPuzzles,
      premiumDailyPuzzles: config.premiumDailyPuzzles,
      puzzleNoHintBonusXp: config.puzzleNoHintBonusXp,
      dailyCompleteBonusXp: config.dailyCompleteBonusXp,
      dailyCompleteBonusPoints: config.dailyCompleteBonusPoints,
      dailySolvedCount,
      dailyTargetCount,
      puzzles,
      stats: {
        solvedAllTime,
        totalAttemptsAllTime,
        accuracy: totalAttemptsAllTime > 0 ? Math.min(100, Math.round((solvedAllTime / totalAttemptsAllTime) * 100)) : 0,
        currentStreak: streakRow?.current_streak || 0,
        bestStreak: streakRow?.best_streak || 0,
      },
      history: historyRows.map((h) => ({
        puzzleId: h.puzzle_id,
        title: titleById.get(h.puzzle_id) || h.puzzle_id,
        date: h.puzzle_date,
        solved: Boolean(h.solved),
        hintsUsed: h.hints_used,
        attemptsCount: h.attempts_count,
        rewardXp: h.reward_xp,
        rewardPoints: h.reward_points,
        completedAt: h.completed_at,
      })),
    });
  });

  router.post('/api/puzzles/:id/hint', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const puzzle = queryOne<PuzzleRow>('SELECT * FROM chess_puzzles WHERE id = ? AND active = 1', [req.params.id]);
    if (!puzzle) {
      res.status(404).json({ error: 'Puzzle not found' });
      return;
    }
    const today = utcToday();
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO daily_puzzle_attempts (id, user_id, puzzle_id, puzzle_date, solved, hints_used, attempts_count, first_try, reward_xp, reward_points, played_moves_json, updated_at)
       VALUES (?, ?, ?, ?, 0, 1, 0, 0, 0, 0, '[]', ?)
       ON CONFLICT(user_id, puzzle_id, puzzle_date) DO UPDATE SET hints_used = hints_used + 1, updated_at = excluded.updated_at`,
      [makeId('dpa'), userId, puzzle.id, today, now]
    );
    res.json({ hint: puzzle.hint });
  });

  const attemptSchema = z.object({
    san: z.string().min(1).max(20),
    revealSolution: z.boolean().optional(),
  });

  router.post('/api/puzzles/:id/attempt', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const role = req.userRole || 'learner';
    const user = loadUserState(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const parsed = attemptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid move submission' });
      return;
    }

    const config = getPhase1Config();
    const today = utcToday();
    const puzzle = queryOne<PuzzleRow>('SELECT * FROM chess_puzzles WHERE id = ? AND active = 1', [req.params.id]);
    if (!puzzle) {
      res.status(404).json({ error: 'Puzzle not found' });
      return;
    }

    const isPro = isPremiumOrAdmin(user, role);
    const allowance = isPro ? config.premiumDailyPuzzles : config.freeDailyPuzzles;
    const scheduled = getDailyScheduledPuzzles(today);
    const slotIdx = scheduled.findIndex((p) => p.id === puzzle.id);
    if (slotIdx >= allowance && !isPro) {
      res.status(403).json({ error: 'Daily free puzzle allowance reached. Upgrade to Gambit Pro for more daily puzzles!' });
      return;
    }

    // Verify move legality with chess.js
    let playedSanNormalized = '';
    try {
      const c = new Chess(puzzle.fen);
      const mv = c.move(parsed.data.san);
      if (!mv) {
        res.status(400).json({ error: 'Illegal move for this puzzle position.' });
        return;
      }
      playedSanNormalized = mv.san;
    } catch {
      res.status(400).json({ error: 'Illegal move for this puzzle position.' });
      return;
    }

    let altList: string[] = [];
    try {
      altList = JSON.parse(puzzle.alt_solutions_json || '[]') as string[];
    } catch {
      altList = [];
    }
    const accepted = [puzzle.solution_san, ...altList].map(normalizeSan);
    const isCorrect = accepted.includes(normalizeSan(playedSanNormalized));
    const now = new Date().toISOString();

    const result = runTransaction(() => {
      const existing = queryOne<{
        id: string;
        solved: number;
        hints_used: number;
        attempts_count: number;
        played_moves_json: string;
      }>(
        'SELECT id, solved, hints_used, attempts_count, played_moves_json FROM daily_puzzle_attempts WHERE user_id = ? AND puzzle_id = ? AND puzzle_date = ?',
        [userId, puzzle.id, today]
      );

      let playedMoves: string[] = [];
      try {
        playedMoves = JSON.parse(existing?.played_moves_json || '[]') as string[];
      } catch {
        playedMoves = [];
      }
      playedMoves.push(playedSanNormalized);

      const alreadySolvedToday = Boolean(existing?.solved);
      const priorAttempts = existing?.attempts_count || 0;
      const hintsUsed = existing?.hints_used || 0;
      const nextAttempts = priorAttempts + 1;
      const firstTry = isCorrect && priorAttempts === 0 ? 1 : 0;

      runSql('UPDATE chess_puzzles SET attempts = attempts + 1, solved = solved + ? WHERE id = ?', [
        isCorrect && !alreadySolvedToday ? 1 : 0,
        puzzle.id,
      ]);

      if (!isCorrect) {
        runSql(
          `INSERT INTO daily_puzzle_attempts (id, user_id, puzzle_id, puzzle_date, solved, hints_used, attempts_count, first_try, reward_xp, reward_points, played_moves_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
           ON CONFLICT(user_id, puzzle_id, puzzle_date) DO UPDATE SET attempts_count = ?, played_moves_json = ?, updated_at = ?`,
          [makeId('dpa'), userId, puzzle.id, today, alreadySolvedToday ? 1 : 0, hintsUsed, nextAttempts, JSON.stringify(playedMoves), now, nextAttempts, JSON.stringify(playedMoves), now]
        );
        return {
          correct: false,
          alreadySolved: alreadySolvedToday,
          rewardXp: 0,
          rewardPoints: 0,
          bonusSweepXp: 0,
          bonusSweepPoints: 0,
          hintsUsed,
          feedback: buildWrongMoveFeedback(puzzle.fen, playedSanNormalized, puzzle.solution_san),
          solutionSan: null,
          explanation: null,
        };
      }

      // Prevent farming: rewards only awarded on FIRST EVER solve of this puzzle
      const everSolved = queryOne<{ id: string }>(
        'SELECT id FROM daily_puzzle_attempts WHERE user_id = ? AND puzzle_id = ? AND solved = 1 LIMIT 1',
        [userId, puzzle.id]
      );

      let rewardXp = 0;
      let rewardPoints = 0;
      let bonusSweepXp = 0;
      let bonusSweepPoints = 0;

      if (!everSolved) {
        const baseXp = puzzle.reward_xp || config.puzzleBaseXp;
        const noHintXp = hintsUsed === 0 ? config.puzzleNoHintBonusXp : 0;
        rewardXp = baseXp + noHintXp;
        rewardPoints = puzzle.reward_points || config.puzzleBasePoints;
        creditPointsOnce(userId, 'daily_puzzle_solve', puzzle.id, rewardPoints, `Solved puzzle: ${puzzle.title}`);
        applySkillEvent(
          userId,
          mapPuzzleCategoryToSkill(puzzle.category || puzzle.theme),
          `puzzle_${puzzle.id}`,
          hintsUsed === 0 ? 5 : 3,
          'daily_puzzle'
        );
        incrementWeeklyGoal(userId, 'puzzles_week', 1);
        recordMeaningfulActivity(userId);
      }

      runSql(
        `INSERT INTO daily_puzzle_attempts (id, user_id, puzzle_id, puzzle_date, solved, hints_used, attempts_count, first_try, reward_xp, reward_points, played_moves_json, completed_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, puzzle_id, puzzle_date) DO UPDATE SET
           solved = 1,
           attempts_count = ?,
           first_try = CASE WHEN solved = 0 THEN ? ELSE first_try END,
           reward_xp = CASE WHEN reward_xp = 0 THEN ? ELSE reward_xp END,
           reward_points = CASE WHEN reward_points = 0 THEN ? ELSE reward_points END,
           played_moves_json = ?,
           completed_at = COALESCE(completed_at, ?),
           updated_at = ?`,
        [
          makeId('dpa'),
          userId,
          puzzle.id,
          today,
          hintsUsed,
          nextAttempts,
          firstTry,
          rewardXp,
          rewardPoints,
          JSON.stringify(playedMoves),
          now,
          nextAttempts,
          firstTry,
          rewardXp,
          rewardPoints,
          JSON.stringify(playedMoves),
          now,
          now,
        ]
      );

      // Check daily sweep bonus
      const freeSlots = scheduled.slice(0, config.freeDailyPuzzles);
      const solvedTodayIds = new Set(
        queryAll<{ puzzle_id: string }>(
          'SELECT puzzle_id FROM daily_puzzle_attempts WHERE user_id = ? AND puzzle_date = ? AND solved = 1',
          [userId, today]
        ).map((r) => r.puzzle_id)
      );
      if (freeSlots.length > 0 && freeSlots.every((p) => solvedTodayIds.has(p.id))) {
        const credited = creditPointsOnce(
          userId,
          'daily_puzzle_sweep',
          today,
          config.dailyCompleteBonusPoints,
          `Daily Puzzle Sweep Bonus (${today})`
        );
        if (credited) {
          bonusSweepXp = config.dailyCompleteBonusXp;
          bonusSweepPoints = config.dailyCompleteBonusPoints;
          incrementWeeklyGoal(userId, 'milestone_week', 1);
        }
      }

      if (rewardXp + bonusSweepXp > 0) {
        const totalXp = rewardXp + bonusSweepXp;
        saveUserStateToDb(
          userId,
          { ...user, xp: (user.xp || 0) + totalXp, dailyXpEarned: (user.dailyXpEarned || 0) + totalXp },
          role
        );
      }

      return {
        correct: true,
        alreadySolved: Boolean(everSolved),
        rewardXp,
        rewardPoints,
        bonusSweepXp,
        bonusSweepPoints,
        hintsUsed,
        feedback: `Brilliant! ${playedSanNormalized} solves "${puzzle.title}".`,
        solutionSan: puzzle.solution_san,
        explanation: puzzle.explanation,
      };
    });

    const refreshed = loadUserState(userId) || user;
    const newAchievements = result.correct
      ? checkAndUnlockAchievements(userId, refreshed, role, saveUserStateToDb)
      : [];

    res.json({
      ...result,
      newAchievements,
      newBalance: getPointsBalance(userId),
      userXp: (loadUserState(userId) || refreshed).xp,
    });
  });

  // ── 2. PERSONAL CHESS SKILL RATING ──────────────────────────────────────────
  router.get('/api/skills/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const user = loadUserState(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    syncSkillProfileFromExistingData(userId, user);
    const config = getPhase1Config();
    const row = queryOne<{
      overall_score: number;
      overall_level: string;
      skills_json: string;
      history_json: string;
      updated_at: string;
    }>('SELECT * FROM user_skill_profiles WHERE user_id = ?', [userId]);

    const skillsMap: Record<string, number> = {};
    for (const c of SKILL_CATEGORIES) skillsMap[c.id] = 10;
    if (row) {
      try {
        Object.assign(skillsMap, JSON.parse(row.skills_json || '{}'));
      } catch {
        // default
      }
    }

    const recentEvents = queryAll<{ category: string; delta: number; created_at: string }>(
      'SELECT category, delta, created_at FROM skill_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 40',
      [userId]
    );
    const recentDeltaMap = new Map<string, number>();
    for (const ev of recentEvents) {
      recentDeltaMap.set(ev.category, (recentDeltaMap.get(ev.category) || 0) + ev.delta);
    }

    const skills = SKILL_CATEGORIES.map((c) => {
      const score = Number(skillsMap[c.id] ?? 10);
      return {
        id: c.id,
        label: c.label,
        description: c.description,
        score,
        level: getLevelForScore(score, config),
        recentDelta: recentDeltaMap.get(c.id) || 0,
      };
    });

    const overallScore = Math.round(skills.reduce((s, x) => s + x.score, 0) / skills.length);
    const overallLevel = getLevelForScore(overallScore, config);

    const improving = [...skills].filter((s) => s.recentDelta > 0).sort((a, b) => b.recentDelta - a.recentDelta).slice(0, 3);
    const weakAreas = [...skills].sort((a, b) => a.score - b.score).slice(0, 3);

    const recommendations = weakAreas.map((w) => {
      let actionTab: 'hub' | 'openings' | 'learn' | 'play' | 'train' = 'hub';
      let cta = 'Practice Daily Puzzles';
      let reason = `Boost your ${w.label} (${w.score}/100) with focused exercises.`;
      if (w.id === 'opening_knowledge' || w.id === 'strategic_understanding') {
        actionTab = 'openings';
        cta = 'Study an Opening';
        reason = 'Explore opening principles and typical plans in the Opening Library.';
      } else if (w.id === 'piece_movement' || w.id === 'board_awareness') {
        actionTab = 'learn';
        cta = 'Open Beginner Academy';
        reason = 'Interactive board drills quickly strengthen piece geometry and vision.';
      } else if (w.id === 'endgame_knowledge') {
        actionTab = 'train';
        cta = 'Train Endgames';
        reason = 'Review pawn promotion and basic mating nets to win more endgames.';
      } else if (w.id === 'game_analysis') {
        actionTab = 'play';
        cta = 'Play & Review a Game';
        reason = 'Complete a practice game and step through the move evaluation report.';
      }
      return { skillId: w.id, skillLabel: w.label, score: w.score, actionTab, cta, reason };
    });

    let history: { date: string; overall: number }[] = [];
    try {
      history = row ? (JSON.parse(row.history_json || '[]') as { date: string; overall: number }[]) : [];
    } catch {
      history = [];
    }

    res.json({
      overallScore,
      overallLevel,
      thresholds: config.skillThresholds,
      skills,
      improving,
      weakAreas,
      recommendations,
      history: history.length > 0 ? history : [{ date: utcToday(), overall: overallScore }],
    });
  });

  // ── 3. LEARNING PATHS ───────────────────────────────────────────────────────
  router.get('/api/learning-paths', (req: AuthedRequest, res: Response) => {
    const authed = getOptionalUser(req, loadUserState);
    const isPro = authed ? isPremiumOrAdmin(authed.user, authed.role) : false;

    const rows = queryAll<{
      id: string;
      slug: string;
      title: string;
      description: string;
      difficulty: string;
      color: string;
      sort_order: number;
      access_tier: string;
      reward_xp: number;
      reward_points: number;
      prerequisite_path_id: string | null;
      modules_json: string;
      published: number;
    }>('SELECT * FROM learning_paths WHERE published = 1 ORDER BY sort_order ASC, title ASC');

    const completedSet = new Set<string>();
    if (authed) {
      const doneRows = queryAll<{ path_id: string; lesson_id: string }>(
        'SELECT path_id, lesson_id FROM user_learning_path_progress WHERE user_id = ?',
        [authed.userId]
      );
      for (const r of doneRows) completedSet.add(`${r.path_id}:${r.lesson_id}`);
    }

    const pathCompletionMap = new Map<string, boolean>();
    for (const r of rows) {
      const mods = JSON.parse(r.modules_json || '[]') as LearningPathModule[];
      const allLessons = mods.flatMap((m) => m.lessons);
      const doneCount = allLessons.filter((l) => completedSet.has(`${r.id}:${l.id}`)).length;
      pathCompletionMap.set(r.id, allLessons.length > 0 && doneCount >= allLessons.length);
    }

    let nextRecommended: { pathId: string; pathTitle: string; lessonId: string; lessonTitle: string } | null = null;
    const paths = rows.map((r) => {
      const mods = JSON.parse(r.modules_json || '[]') as LearningPathModule[];
      const allLessons = mods.flatMap((m) => m.lessons);
      const completedCount = allLessons.filter((l) => completedSet.has(`${r.id}:${l.id}`)).length;
      const totalLessons = allLessons.length;
      const pct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
      const lockedByPremium = r.access_tier === 'premium' && !isPro;
      const prereqDone = !r.prerequisite_path_id || Boolean(pathCompletionMap.get(r.prerequisite_path_id));
      const lockedByPrereq = !prereqDone && !isPro;

      const enrichedModules = mods.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => {
          const completed = completedSet.has(`${r.id}:${l.id}`);
          if (!completed && !lockedByPremium && !lockedByPrereq && !nextRecommended) {
            nextRecommended = { pathId: r.id, pathTitle: r.title, lessonId: l.id, lessonTitle: l.title };
          }
          return { ...l, completed };
        }),
      }));

      return {
        id: r.id,
        slug: r.slug,
        title: r.title,
        description: r.description,
        difficulty: r.difficulty,
        color: r.color,
        accessTier: r.access_tier,
        rewardXp: r.reward_xp,
        rewardPoints: r.reward_points,
        prerequisitePathId: r.prerequisite_path_id,
        lockedByPremium,
        lockedByPrereq,
        completedCount,
        totalLessons,
        completionPct: pct,
        completed: pct === 100 && totalLessons > 0,
        modules: enrichedModules,
      };
    });

    res.json({ isAuthenticated: Boolean(authed), isPremium: isPro, paths, nextRecommended });
  });

  router.post('/api/learning-paths/:pathId/lessons/:lessonId/complete', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const role = req.userRole || 'learner';
    const user = loadUserState(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const row = queryOne<{
      id: string;
      title: string;
      access_tier: string;
      reward_xp: number;
      reward_points: number;
      modules_json: string;
    }>('SELECT id, title, access_tier, reward_xp, reward_points, modules_json FROM learning_paths WHERE id = ? AND published = 1', [
      req.params.pathId,
    ]);
    if (!row) {
      res.status(404).json({ error: 'Learning path not found' });
      return;
    }
    if (row.access_tier === 'premium' && !isPremiumOrAdmin(user, role)) {
      res.status(403).json({ error: 'Gambit Pro membership required for this learning path.' });
      return;
    }

    const mods = JSON.parse(row.modules_json || '[]') as LearningPathModule[];
    const allLessons = mods.flatMap((m) => m.lessons);
    const lesson = allLessons.find((l) => l.id === req.params.lessonId);
    if (!lesson) {
      res.status(404).json({ error: 'Lesson not found in path' });
      return;
    }

    const now = new Date().toISOString();
    const outcome = runTransaction(() => {
      const already = queryOne<{ lesson_id: string }>(
        'SELECT lesson_id FROM user_learning_path_progress WHERE user_id = ? AND path_id = ? AND lesson_id = ?',
        [userId, row.id, lesson.id]
      );
      if (already) {
        return { alreadyCompleted: true, rewardXp: 0, rewardPoints: 0, pathBonusXp: 0, pathBonusPoints: 0 };
      }

      runSql(
        'INSERT INTO user_learning_path_progress (user_id, path_id, lesson_id, score, completed_at) VALUES (?, ?, ?, 100, ?)',
        [userId, row.id, lesson.id, now]
      );
      creditPointsOnce(userId, 'path_lesson', `${row.id}:${lesson.id}`, lesson.rewardPoints, `Completed lesson: ${lesson.title}`);
      applySkillEvent(userId, lesson.skillCategory, `path_lesson_${row.id}_${lesson.id}`, 4, 'learning_path');
      incrementWeeklyGoal(userId, 'lessons_week', 1);
      recordMeaningfulActivity(userId);

      // Check path completion bonus
      const doneRow = queryOne<{ cnt: number }>(
        'SELECT COUNT(*) as cnt FROM user_learning_path_progress WHERE user_id = ? AND path_id = ?',
        [userId, row.id]
      );
      let pathBonusXp = 0;
      let pathBonusPoints = 0;
      if ((doneRow?.cnt || 0) >= allLessons.length && allLessons.length > 0) {
        const credited = creditPointsOnce(userId, 'path_complete', row.id, row.reward_points, `Completed Learning Path: ${row.title}`);
        if (credited) {
          pathBonusXp = row.reward_xp;
          pathBonusPoints = row.reward_points;
        }
      }

      const totalXp = lesson.rewardXp + pathBonusXp;
      saveUserStateToDb(
        userId,
        { ...user, xp: (user.xp || 0) + totalXp, dailyXpEarned: (user.dailyXpEarned || 0) + totalXp },
        role
      );

      return {
        alreadyCompleted: false,
        rewardXp: lesson.rewardXp,
        rewardPoints: lesson.rewardPoints,
        pathBonusXp,
        pathBonusPoints,
      };
    });

    const refreshed = loadUserState(userId) || user;
    const newAchievements = !outcome.alreadyCompleted
      ? checkAndUnlockAchievements(userId, refreshed, role, saveUserStateToDb)
      : [];

    res.json({ ...outcome, newAchievements, newBalance: getPointsBalance(userId) });
  });

  // ── 4. DAILY REWARDS, STREAKS, WEEKLY GOALS, ACHIEVEMENTS, OPENING OF WEEK ──
  router.get('/api/engagement/summary', (req: AuthedRequest, res: Response) => {
    const config = getPhase1Config();
    const today = utcToday();
    const weekKey = isoWeekKey();
    const authed = getOptionalUser(req, loadUserState);

    // Deterministic Opening of the Week from real DB openings (previewable without consuming allowance)
    const openings = getAllOpenings(false);
    const openingOfTheWeek =
      openings.length > 0 ? openings[hashSeed(`ootw-${weekKey}`) % openings.length] : null;

    if (!authed) {
      res.json({
        isAuthenticated: false,
        weekKey,
        streakFreezeCostPoints: config.streakFreezeCostPoints,
        dailyRewards: {
          claimedToday: false,
          cycleDay: 1,
          calendar: config.dailyRewardCalendar.map((s) => ({ ...s, claimed: false })),
        },
        streak: { currentStreak: 0, bestStreak: 0, lastActivityDate: null, freezeCount: 0, history: [] },
        weeklyGoals: config.weeklyGoalTemplates.map((t) => ({
          goalKey: t.goalKey,
          label: t.label,
          target: t.target,
          progress: 0,
          rewardXp: t.rewardXp,
          rewardPoints: t.rewardPoints,
          claimed: false,
        })),
        achievements: PHASE1_ACHIEVEMENTS.map((a) => ({ ...a, unlocked: false, unlockedAt: null })),
        openingOfTheWeek: openingOfTheWeek
          ? {
              id: openingOfTheWeek.id,
              name: openingOfTheWeek.name,
              eco: openingOfTheWeek.eco,
              difficulty: openingOfTheWeek.difficulty,
              summary: openingOfTheWeek.summary,
              moves: openingOfTheWeek.variations[0]?.moves.slice(0, 8).map((m) => m.san) || [],
              side: openingOfTheWeek.side,
            }
          : null,
      });
      return;
    }

    const userId = authed.userId;
    ensureWeeklyGoals(userId, config);

    const claims = queryAll<{ claim_date: string; cycle_day: number }>(
      'SELECT claim_date, cycle_day FROM daily_reward_claims WHERE user_id = ? ORDER BY claim_date DESC LIMIT 7',
      [userId]
    );
    const claimedToday = claims.some((c) => c.claim_date === today);
    const lastClaim = claims[0];
    let nextCycleDay = 1;
    if (claimedToday && lastClaim) {
      nextCycleDay = lastClaim.cycle_day;
    } else if (lastClaim && dateDiffDays(lastClaim.claim_date, today) === 1) {
      nextCycleDay = (lastClaim.cycle_day % 7) + 1;
    }

    const streakRow = queryOne<{
      current_streak: number;
      best_streak: number;
      last_activity_date: string | null;
      streak_freeze_count: number;
      history_json: string;
    }>('SELECT * FROM user_learning_streaks WHERE user_id = ?', [userId]);

    let streakHistory: string[] = [];
    try {
      streakHistory = streakRow ? (JSON.parse(streakRow.history_json || '[]') as string[]) : [];
    } catch {
      streakHistory = [];
    }

    const goalsRows = queryAll<{
      goal_key: string;
      label: string;
      target: number;
      progress: number;
      reward_xp: number;
      reward_points: number;
      claimed: number;
    }>('SELECT * FROM user_weekly_goals WHERE user_id = ? AND week_key = ? ORDER BY rowid ASC', [userId, weekKey]);

    const achRows = queryAll<{ achievement_id: string; unlocked_at: string }>(
      'SELECT achievement_id, unlocked_at FROM user_phase1_achievements WHERE user_id = ?',
      [userId]
    );
    const achMap = new Map(achRows.map((a) => [a.achievement_id, a.unlocked_at]));

    res.json({
      isAuthenticated: true,
      weekKey,
      balance: getPointsBalance(userId),
      streakFreezeCostPoints: config.streakFreezeCostPoints,
      dailyRewards: {
        claimedToday,
        cycleDay: nextCycleDay,
        calendar: config.dailyRewardCalendar.map((s) => ({
          ...s,
          claimed: claimedToday ? s.day <= nextCycleDay : s.day < nextCycleDay,
          isToday: s.day === nextCycleDay,
        })),
      },
      streak: {
        currentStreak: streakRow?.current_streak || 0,
        bestStreak: streakRow?.best_streak || 0,
        lastActivityDate: streakRow?.last_activity_date || null,
        freezeCount: streakRow?.streak_freeze_count || 0,
        history: streakHistory,
      },
      weeklyGoals: goalsRows.map((g) => ({
        goalKey: g.goal_key,
        label: g.label,
        target: g.target,
        progress: g.progress,
        rewardXp: g.reward_xp,
        rewardPoints: g.reward_points,
        claimed: Boolean(g.claimed),
      })),
      achievements: PHASE1_ACHIEVEMENTS.map((a) => ({
        ...a,
        unlocked: achMap.has(a.id),
        unlockedAt: achMap.get(a.id) || null,
      })),
      openingOfTheWeek: openingOfTheWeek
        ? {
            id: openingOfTheWeek.id,
            name: openingOfTheWeek.name,
            eco: openingOfTheWeek.eco,
            difficulty: openingOfTheWeek.difficulty,
            summary: openingOfTheWeek.summary,
            moves: openingOfTheWeek.variations[0]?.moves.slice(0, 8).map((m) => m.san) || [],
            side: openingOfTheWeek.side,
          }
        : null,
    });
  });

  router.post('/api/engagement/daily-reward/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const role = req.userRole || 'learner';
    const user = loadUserState(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const config = getPhase1Config();
    const today = utcToday();

    const claimed = runTransaction(() => {
      const existing = queryOne<{ id: string }>(
        'SELECT id FROM daily_reward_claims WHERE user_id = ? AND claim_date = ?',
        [userId, today]
      );
      if (existing) return null;

      const last = queryOne<{ claim_date: string; cycle_day: number }>(
        'SELECT claim_date, cycle_day FROM daily_reward_claims WHERE user_id = ? ORDER BY claim_date DESC LIMIT 1',
        [userId]
      );
      const nextDay = last && dateDiffDays(last.claim_date, today) === 1 ? (last.cycle_day % 7) + 1 : 1;
      const slot = config.dailyRewardCalendar.find((s) => s.day === nextDay) || config.dailyRewardCalendar[0];

      runSql(
        'INSERT INTO daily_reward_claims (id, user_id, claim_date, cycle_day, reward_xp, reward_points, badge_label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [makeId('drc'), userId, today, nextDay, slot.xp, slot.points, slot.badgeLabel || null, new Date().toISOString()]
      );
      creditPointsOnce(userId, 'daily_login_reward', today, slot.points, `Daily Login Reward (Day ${nextDay})`);
      saveUserStateToDb(
        userId,
        { ...user, xp: (user.xp || 0) + slot.xp, dailyXpEarned: (user.dailyXpEarned || 0) + slot.xp },
        role
      );
      return { cycleDay: nextDay, xp: slot.xp, points: slot.points, badgeLabel: slot.badgeLabel || null };
    });

    if (!claimed) {
      res.status(409).json({ error: 'You already claimed today’s reward. Come back tomorrow!' });
      return;
    }
    res.json({ claimed, newBalance: getPointsBalance(userId) });
  });

  router.post('/api/engagement/weekly-goals/:goalKey/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const role = req.userRole || 'learner';
    const user = loadUserState(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const wk = isoWeekKey();
    const outcome = runTransaction(() => {
      const row = queryOne<{
        id: string;
        label: string;
        target: number;
        progress: number;
        reward_xp: number;
        reward_points: number;
        claimed: number;
      }>('SELECT * FROM user_weekly_goals WHERE user_id = ? AND week_key = ? AND goal_key = ?', [
        userId,
        wk,
        req.params.goalKey,
      ]);
      if (!row) return { error: 'Weekly goal not found', status: 404 };
      if (row.claimed) return { error: 'Reward already claimed', status: 409 };
      if (row.progress < row.target) return { error: 'Complete this weekly goal first to claim your reward.', status: 400 };

      runSql('UPDATE user_weekly_goals SET claimed = 1, updated_at = ? WHERE id = ?', [new Date().toISOString(), row.id]);
      creditPointsOnce(userId, 'weekly_goal', `${wk}:${req.params.goalKey}`, row.reward_points, `Weekly Goal: ${row.label}`);
      saveUserStateToDb(
        userId,
        { ...user, xp: (user.xp || 0) + row.reward_xp, dailyXpEarned: (user.dailyXpEarned || 0) + row.reward_xp },
        role
      );
      return { ok: true, rewardXp: row.reward_xp, rewardPoints: row.reward_points };
    });
    if ('error' in outcome) {
      res.status(outcome.status || 400).json({ error: outcome.error });
      return;
    }
    res.json({ ...outcome, newBalance: getPointsBalance(userId) });
  });

  router.post('/api/engagement/streak/recover', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;
    const config = getPhase1Config();
    const ok = runTransaction(() => {
      const spent = spendPoints(userId, `streak_freeze_${utcToday()}`, config.streakFreezeCostPoints, 'Streak Freeze Token');
      if (!spent) return false;
      const now = new Date().toISOString();
      runSql(
        `INSERT INTO user_learning_streaks (user_id, current_streak, best_streak, last_activity_date, streak_freeze_count, history_json, updated_at)
         VALUES (?, 0, 0, NULL, 1, '[]', ?)
         ON CONFLICT(user_id) DO UPDATE SET streak_freeze_count = streak_freeze_count + 1, updated_at = excluded.updated_at`,
        [userId, now]
      );
      return true;
    });
    if (!ok) {
      res.status(400).json({ error: `Not enough points. Need ${config.streakFreezeCostPoints} points for a Streak Freeze.` });
      return;
    }
    const row = queryOne<{ streak_freeze_count: number }>('SELECT streak_freeze_count FROM user_learning_streaks WHERE user_id = ?', [userId]);
    res.json({ ok: true, freezeCount: row?.streak_freeze_count || 1, newBalance: getPointsBalance(userId) });
  });

  // ── 5. ADMIN: LEARNING & ENGAGEMENT MANAGEMENT ──────────────────────────────
  router.get('/api/admin/phase1/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const config = getPhase1Config();
    const puzzles = queryAll<PuzzleRow>('SELECT * FROM chess_puzzles ORDER BY is_daily DESC, difficulty ASC, title ASC');
    const paths = queryAll<{
      id: string;
      title: string;
      difficulty: string;
      access_tier: string;
      published: number;
      reward_xp: number;
      reward_points: number;
      modules_json: string;
    }>('SELECT id, title, difficulty, access_tier, published, reward_xp, reward_points, modules_json FROM learning_paths ORDER BY sort_order ASC');

    const puzzleStats = queryOne<{ totalAttempts: number; totalSolved: number; uniqueSolvers: number }>(
      'SELECT COUNT(*) as totalAttempts, COALESCE(SUM(solved), 0) as totalSolved, COUNT(DISTINCT user_id) as uniqueSolvers FROM daily_puzzle_attempts'
    );
    const claimStats = queryOne<{ claims: number }>('SELECT COUNT(*) as claims FROM daily_reward_claims');
    const avgStreak = queryOne<{ avgS: number }>('SELECT COALESCE(ROUND(AVG(current_streak), 1), 0) as avgS FROM user_learning_streaks');
    const lessonCompletions = queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM user_learning_path_progress');

    res.json({
      config,
      analytics: {
        totalPuzzles: puzzles.length,
        totalAttempts: puzzleStats?.totalAttempts || 0,
        totalSolved: puzzleStats?.totalSolved || 0,
        uniqueSolvers: puzzleStats?.uniqueSolvers || 0,
        dailyRewardClaims: claimStats?.claims || 0,
        avgStreak: avgStreak?.avgS || 0,
        lessonCompletions: lessonCompletions?.cnt || 0,
      },
      puzzles: puzzles.map((p) => ({
        id: p.id,
        title: p.title,
        theme: p.theme,
        category: p.category || p.theme,
        difficulty: p.difficulty,
        fen: p.fen,
        solutionSan: p.solution_san,
        hint: p.hint,
        explanation: p.explanation,
        isDaily: Boolean(p.is_daily),
        active: Boolean(p.active),
        accessTier: p.access_tier || 'free',
        rewardXp: p.reward_xp || 25,
        rewardPoints: p.reward_points || 15,
        attempts: p.attempts || 0,
        solved: p.solved || 0,
      })),
      paths: paths.map((p) => {
        const mods = JSON.parse(p.modules_json || '[]') as LearningPathModule[];
        return {
          id: p.id,
          title: p.title,
          difficulty: p.difficulty,
          accessTier: p.access_tier,
          published: Boolean(p.published),
          rewardXp: p.reward_xp,
          rewardPoints: p.reward_points,
          lessonCount: mods.reduce((s, m) => s + m.lessons.length, 0),
        };
      }),
    });
  });

  const adminConfigSchema = z.object({
    freeDailyPuzzles: z.number().int().min(1).max(30).optional(),
    premiumDailyPuzzles: z.number().int().min(1).max(50).optional(),
    puzzleBaseXp: z.number().int().min(0).max(500).optional(),
    puzzleNoHintBonusXp: z.number().int().min(0).max(200).optional(),
    puzzleBasePoints: z.number().int().min(0).max(500).optional(),
    dailyCompleteBonusXp: z.number().int().min(0).max(1000).optional(),
    dailyCompleteBonusPoints: z.number().int().min(0).max(1000).optional(),
    streakFreezeCostPoints: z.number().int().min(0).max(2000).optional(),
    skillThresholds: z
      .object({
        developing: z.number().int().min(1).max(90),
        intermediate: z.number().int().min(5).max(95),
        advanced: z.number().int().min(10).max(98),
        expert: z.number().int().min(20).max(100),
      })
      .optional(),
  });

  router.put('/api/admin/phase1/config', requireAdmin, (req: AuthedRequest, res: Response) => {
    const parsed = adminConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid configuration values' });
      return;
    }
    const prev = getPhase1Config();
    const next: Phase1Config = {
      ...prev,
      ...parsed.data,
      skillThresholds: parsed.data.skillThresholds ? parsed.data.skillThresholds : prev.skillThresholds,
    };
    savePhase1Config(next);
    writeAuditLog(req.userId || 'admin', 'Admin', 'phase1.config.update', 'phase1_config', JSON.stringify(parsed.data));
    res.json({ config: next });
  });

  const adminCreatePuzzleSchema = z.object({
    title: z.string().min(3).max(80),
    category: z.string().min(2).max(50),
    difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
    fen: z.string().min(10).max(120),
    solutionSan: z.string().min(1).max(20),
    hint: z.string().min(4).max(240),
    explanation: z.string().min(6).max(500),
    accessTier: z.enum(['free', 'premium']).default('free'),
    rewardXp: z.number().int().min(0).max(500).default(30),
    rewardPoints: z.number().int().min(0).max(500).default(20),
    isDaily: z.boolean().default(true),
  });

  router.post('/api/admin/phase1/puzzles', requireAdmin, (req: AuthedRequest, res: Response) => {
    const parsed = adminCreatePuzzleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all puzzle fields accurately.' });
      return;
    }
    try {
      const c = new Chess(parsed.data.fen);
      const mv = c.move(parsed.data.solutionSan);
      if (!mv) throw new Error('Invalid move');
    } catch {
      res.status(400).json({ error: 'Invalid FEN or illegal solution move (validated by chess.js).' });
      return;
    }
    const id = makeId('pz');
    const now = new Date().toISOString();
    runSql(
      `INSERT INTO chess_puzzles
        (id, title, theme, category, difficulty, fen, solution_san, alt_solutions_json, hint, explanation, is_daily, active, access_tier, estimated_seconds, reward_xp, reward_points, attempts, solved, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, 1, ?, 25, ?, ?, 0, 0, ?, ?)`,
      [
        id,
        parsed.data.title,
        parsed.data.category,
        parsed.data.category,
        parsed.data.difficulty,
        parsed.data.fen,
        parsed.data.solutionSan,
        parsed.data.hint,
        parsed.data.explanation,
        parsed.data.isDaily ? 1 : 0,
        parsed.data.accessTier,
        parsed.data.rewardXp,
        parsed.data.rewardPoints,
        now,
        now,
      ]
    );
    writeAuditLog(req.userId || 'admin', 'Admin', 'phase1.puzzle.create', id, parsed.data.title);
    res.status(201).json({ id, ok: true });
  });

  router.delete('/api/admin/phase1/puzzles/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    runSql('UPDATE chess_puzzles SET active = 0, updated_at = ? WHERE id = ?', [new Date().toISOString(), req.params.id]);
    writeAuditLog(req.userId || 'admin', 'Admin', 'phase1.puzzle.archive', req.params.id, 'Archived puzzle');
    res.json({ ok: true });
  });

  router.put('/api/admin/phase1/learning-paths/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const schema = z.object({
      accessTier: z.enum(['free', 'premium']).optional(),
      published: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid path update' });
      return;
    }
    const existing = queryOne<{ access_tier: string; published: number }>('SELECT access_tier, published FROM learning_paths WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Learning path not found' });
      return;
    }
    runSql('UPDATE learning_paths SET access_tier = ?, published = ?, updated_at = ? WHERE id = ?', [
      parsed.data.accessTier ?? existing.access_tier,
      parsed.data.published !== undefined ? (parsed.data.published ? 1 : 0) : existing.published,
      new Date().toISOString(),
      req.params.id,
    ]);
    writeAuditLog(req.userId || 'admin', 'Admin', 'phase1.path.update', req.params.id, JSON.stringify(parsed.data));
    res.json({ ok: true });
  });

  // Reset helper export so admin/tests can read defaults
  router.get('/api/admin/phase1/defaults', requireAdmin, (_req, res) => {
    res.json({ defaults: DEFAULT_PHASE1_CONFIG });
  });

  return router;
}
