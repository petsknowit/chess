import express, { NextFunction, Request, Response } from 'express';
import { queryAll, queryOne } from './chessDb.ts';
import { isUserProActive } from './auth.ts';
import { getPhase1Config } from './phase1Db.ts';
import { getPhase2Config } from './phase2Db.ts';
import { getPhase3Config, getUserTotalAdventureStars } from './phase3Db.ts';
import { getPhase4Config } from './phase4Db.ts';
import { buildOpeningAllowanceSummary, getFreeAllowanceConfig } from './openingEntitlementRoutes.ts';
import type { AcademyUser } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface RouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
}

function getOptionalUser(
  req: Request,
  loadUserState: (userId: string) => AcademyUser | null
): { userId: string; role: 'learner' | 'admin'; user: AcademyUser } | null {
  const raw = req.headers.authorization;
  if (!raw || !raw.startsWith('Bearer ')) return null;
  const token = raw.slice(7).trim();
  if (!token) return null;
  const s = queryOne<{ user_id: string; expires_at: string }>(
    'SELECT user_id, expires_at FROM academy_sessions WHERE token = ?',
    [token]
  );
  if (!s || new Date(s.expires_at).getTime() <= Date.now()) return null;
  const row = queryOne<{ id: string; role: string }>('SELECT id, role FROM academy_users WHERE id = ?', [
    s.user_id,
  ]);
  const user = loadUserState(s.user_id);
  if (!row || !user) return null;
  return { userId: row.id, role: row.role === 'admin' ? 'admin' : 'learner', user };
}

function rangeStartIso(range: string): string | null {
  const now = Date.now();
  if (range === '7d') return new Date(now - 7 * 86400_000).toISOString();
  if (range === '30d') return new Date(now - 30 * 86400_000).toISOString();
  if (range === '90d') return new Date(now - 90 * 86400_000).toISOString();
  return null;
}

export function createPhase5Router({ requireAdmin, loadUserState }: RouterDeps) {
  const router = express.Router();

  /**
   * GET /api/entitlements/overview
   * Unified Free vs Pro entitlement & live quota status reflecting current Admin configs.
   * Preserves independent unlocks (point purchases, free opening selections, admin grants).
   */
  router.get('/api/entitlements/overview', (req: Request, res: Response) => {
    try {
      const opt = getOptionalUser(req, loadUserState);
      const p1Cfg = getPhase1Config();
      const p2Cfg = getPhase2Config();
      const p3Cfg = getPhase3Config();
      const p4Cfg = getPhase4Config();
      const openAllowanceCfg = getFreeAllowanceConfig();

      const today = new Date().toISOString().slice(0, 10);
      const isPro = opt ? isUserProActive(opt.user, opt.role) : false;
      const isExpiredSub = Boolean(
        opt?.user &&
          opt.user.subscription === 'premium' &&
          opt.user.subscriptionEndsAt &&
          new Date(opt.user.subscriptionEndsAt).getTime() <= Date.now()
      );

      let puzzlesUsedToday = 0;
      let coachUsedToday = 0;
      let analysesUsedToday = 0;
      let unlockedCosmeticsCount = 0;
      let unlockedOpeningsCount = 0;
      let unlockedToolsCount = 0;
      let adventureStars = 0;
      let openingAllowance: ReturnType<typeof buildOpeningAllowanceSummary> | null = null;

      if (opt) {
        puzzlesUsedToday =
          queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM daily_puzzle_attempts WHERE user_id = ? AND puzzle_date = ? AND solved = 1',
            [opt.userId, today]
          )?.c || 0;

        coachUsedToday =
          queryOne<{ total: number }>(
            'SELECT COALESCE(SUM(question_count), 0) as total FROM coach_conversations WHERE user_id = ? AND daily_date = ?',
            [opt.userId, today]
          )?.total || 0;

        analysesUsedToday =
          queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM analyzed_games WHERE user_id = ? AND daily_date = ?',
            [opt.userId, today]
          )?.c || 0;

        unlockedCosmeticsCount =
          queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM user_unlocked_customizations WHERE user_id = ?',
            [opt.userId]
          )?.c || 0;

        unlockedOpeningsCount =
          queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM user_opening_unlocks WHERE user_id = ?',
            [opt.userId]
          )?.c || 0;

        unlockedToolsCount =
          queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM user_feature_unlocks WHERE user_id = ?',
            [opt.userId]
          )?.c || 0;

        adventureStars = getUserTotalAdventureStars(opt.userId);
        openingAllowance = buildOpeningAllowanceSummary(opt.userId);
      }

      const activePlans = queryAll<{
        id: string;
        name: string;
        interval: string;
        price_cents: number;
        trial_days: number;
      }>('SELECT id, name, interval, price_cents, trial_days FROM subscription_plans WHERE active = 1 ORDER BY price_cents ASC');

      const totalWorlds =
        queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_worlds WHERE is_published = 1')?.c || 6;
      const totalCosmetics =
        queryOne<{ c: number }>('SELECT COUNT(*) as c FROM customization_items WHERE is_active = 1')?.c || 40;

      res.json({
        isAuthenticated: Boolean(opt),
        tier: isPro ? 'premium' : 'free',
        subscriptionPlan: opt?.user.subscriptionPlan || null,
        subscriptionEndsAt: opt?.user.subscriptionEndsAt || null,
        isExpiredSubscription: isExpiredSub,
        allowances: {
          dailyPuzzles: {
            used: puzzlesUsedToday,
            limit: isPro ? p1Cfg.premiumDailyPuzzles : p1Cfg.freeDailyPuzzles,
            freeLimit: p1Cfg.freeDailyPuzzles,
            proLimit: p1Cfg.premiumDailyPuzzles,
          },
          aiCoach: {
            used: coachUsedToday,
            limit: isPro ? null : p2Cfg.freeDailyCoachQuestions,
            freeLimit: p2Cfg.freeDailyCoachQuestions,
            unlimitedForPro: true,
          },
          gameAnalyzer: {
            used: analysesUsedToday,
            limit: isPro ? null : p2Cfg.freeDailyGameAnalyses,
            freeLimit: p2Cfg.freeDailyGameAnalyses,
            unlimitedForPro: true,
          },
          openings: {
            beginnerLimit: openAllowanceCfg.Beginner,
            intermediateLimit: openAllowanceCfg.Intermediate,
            advancedLimit: openAllowanceCfg.Advanced,
            summary: openingAllowance,
          },
          adventureWorlds: {
            freeWorldsLimit: p3Cfg.freeWorldsLimit,
            totalWorlds,
            adventureStars,
          },
          tournaments: {
            enabled: p4Cfg.tournamentsEnabled,
            equalScoringFairness: true,
          },
        },
        permanentUnlocks: {
          unlockedCosmeticsCount,
          totalCosmetics,
          unlockedOpeningsCount,
          unlockedToolsCount,
          freeSelectedOpeningsCount: openingAllowance?.totalUniqueAccessed ?? 0,
        },
        liveFeatureMatrix: [
          {
            feature: 'Daily Tactical Puzzles',
            free: `${p1Cfg.freeDailyPuzzles} puzzles/day`,
            pro: `${p1Cfg.premiumDailyPuzzles} puzzles/day + bonus lines`,
          },
          {
            feature: 'AI Chess Coach',
            free: `${p2Cfg.freeDailyCoachQuestions} questions/day`,
            pro: 'Unlimited position-aware coaching',
          },
          {
            feature: 'Post-Game Analyzer',
            free: `${p2Cfg.freeDailyGameAnalyses} analyses/day`,
            pro: 'Unlimited deep move analysis & AI notes',
          },
          {
            feature: 'Opening Library & Practice',
            free: `${openAllowanceCfg.Beginner} Beg · ${openAllowanceCfg.Intermediate} Int · ${openAllowanceCfg.Advanced} Adv (unlimited replay)`,
            pro: 'Full library + unlimited new variations',
          },
          {
            feature: 'Chess Adventure Worlds',
            free: `First ${p3Cfg.freeWorldsLimit} worlds free`,
            pro: `All ${totalWorlds} fantasy worlds unlocked`,
          },
          {
            feature: 'Avatar & Theme Vault',
            free: 'Earnable with Points, XP & Stars',
            pro: 'All Pro avatars, crowns & deluxe themes included',
          },
          {
            feature: 'Weekly Tournaments',
            free: 'All public tournaments · Fair equal scoring',
            pro: 'All public + Pro Invitational tournaments',
          },
        ],
        plans: activePlans.map((p) => ({
          id: p.id,
          name: p.name,
          interval: p.interval,
          priceCents: p.price_cents,
          trialDays: p.trial_days,
        })),
      });
    } catch (err: unknown) {
      console.error('[Phase5] GET /api/entitlements/overview error:', err);
      res.status(500).json({ error: (err as Error).message || 'Failed to inspect entitlements' });
    }
  });

  /**
   * GET /api/admin/phase5/analytics?range=7d|30d|90d|all
   * Complete Module 13 #11 Analytics Dashboard + Free vs Pro Comparison + Operational Monitor.
   */
  router.get('/api/admin/phase5/analytics', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const range = String(req.query.range || '30d');
      const sinceIso = rangeStartIso(range);

      const nowMs = Date.now();
      const dayAgo = new Date(nowMs - 86400_000).toISOString();
      const weekAgo = new Date(nowMs - 7 * 86400_000).toISOString();
      const monthAgo = new Date(nowMs - 30 * 86400_000).toISOString();

      const allUsers = queryAll<{
        id: string;
        role: string;
        state_json: string;
        xp: number;
        streak_days: number;
        created_at: string;
        updated_at: string;
      }>('SELECT id, role, state_json, xp, streak_days, created_at, updated_at FROM academy_users');

      let freeUsers = 0;
      let premiumUsers = 0;
      let activeMrrCents = 0;
      const proUserIds = new Set<string>();

      for (const u of allUsers) {
        let parsed: Partial<AcademyUser> = {};
        try {
          parsed = JSON.parse(u.state_json || '{}');
        } catch {
          parsed = {};
        }
        const pro = isUserProActive(parsed, u.role);
        if (pro) {
          premiumUsers++;
          proUserIds.add(u.id);
          if (u.role !== 'admin') {
            activeMrrCents += parsed.subscriptionPlan === 'annual' ? Math.round(3999 / 12) : 499;
          }
        } else {
          freeUsers++;
        }
      }

      const dau = allUsers.filter((u) => u.updated_at >= dayAgo).length;
      const wau = allUsers.filter((u) => u.updated_at >= weekAgo).length;
      const mau = allUsers.filter((u) => u.updated_at >= monthAgo).length;
      const newUsersInRange = sinceIso
        ? allUsers.filter((u) => u.created_at >= sinceIso).length
        : allUsers.length;
      const retention7dPct =
        allUsers.length > 0 ? Math.round((wau / allUsers.length) * 100) : 0;
      const freeToPaidConversionPct =
        allUsers.length > 0 ? Math.round((premiumUsers / allUsers.length) * 1000) / 10 : 0;

      // Helper for date filtering
      const whereSince = (col: string) => (sinceIso ? `${col} >= ?` : '1=1');
      const paramsSince = () => (sinceIso ? [sinceIso] : []);

      // Puzzles
      const puzzleAttemptsInRange =
        queryOne<{ c: number }>(
          `SELECT COALESCE(SUM(attempts_count), 0) as c FROM daily_puzzle_attempts WHERE ${whereSince('updated_at')}`,
          paramsSince()
        )?.c || 0;
      const puzzleSolvedInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM daily_puzzle_attempts WHERE solved = 1 AND ${whereSince('updated_at')}`,
          paramsSince()
        )?.c || 0;
      const puzzleTotalRows =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM daily_puzzle_attempts WHERE ${whereSince('updated_at')}`,
          paramsSince()
        )?.c || 0;
      const puzzleAccuracyPct =
        puzzleTotalRows > 0 ? Math.round((puzzleSolvedInRange / puzzleTotalRows) * 100) : 0;

      // Learning paths & Streaks
      const pathCompletionsInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM user_learning_path_progress WHERE ${whereSince('completed_at')}`,
          paramsSince()
        )?.c || 0;
      const streakStats = queryOne<{ avg_streak: number; active_streakers: number }>(
        'SELECT COALESCE(AVG(current_streak), 0) as avg_streak, SUM(CASE WHEN current_streak > 0 THEN 1 ELSE 0 END) as active_streakers FROM user_learning_streaks'
      );

      // AI Coach & Game Analyzer
      const coachQuestionsInRange =
        queryOne<{ total: number }>(
          `SELECT COALESCE(SUM(question_count), 0) as total FROM coach_conversations WHERE ${whereSince('updated_at')}`,
          paramsSince()
        )?.total || 0;
      const coachConversationsTotal =
        queryOne<{ c: number }>('SELECT COUNT(*) as c FROM coach_conversations')?.c || 0;
      const gamesAnalyzedInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM analyzed_games WHERE ${whereSince('created_at')}`,
          paramsSince()
        )?.c || 0;
      const avgGameAccuracy = Math.round(
        queryOne<{ avg_acc: number }>(
          `SELECT COALESCE(AVG(player_accuracy), 0) as avg_acc FROM analyzed_games WHERE ${whereSince('created_at')}`,
          paramsSince()
        )?.avg_acc || 0
      );

      // Phase 3 Adventure & Customization
      const adventurePlaysInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM adventure_progress WHERE ${whereSince('completed_at')}`,
          paramsSince()
        )?.c || 0;
      const adventureStarsTotal =
        queryOne<{ total: number }>('SELECT COALESCE(SUM(stars), 0) as total FROM adventure_progress')?.total || 0;
      const customizationUnlocksInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM user_unlocked_customizations WHERE ${whereSince('unlocked_at')}`,
          paramsSince()
        )?.c || 0;

      // Phase 4 Tournaments
      const tournamentEntriesInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM tournament_registrations WHERE ${whereSince('registered_at')}`,
          paramsSince()
        )?.c || 0;
      const tournamentRunsInRange =
        queryOne<{ c: number }>(
          `SELECT COUNT(*) as c FROM tournament_runs WHERE ${whereSince('started_at')}`,
          paramsSince()
        )?.c || 0;
      const flaggedEntriesCount =
        queryOne<{ c: number }>(
          'SELECT COUNT(*) as c FROM tournament_registrations WHERE flagged_reason IS NOT NULL AND is_disqualified = 0'
        )?.c || 0;

      // Revenue in range
      const revenueInRangeCents =
        queryOne<{ total: number }>(
          `SELECT COALESCE(SUM(amount_cents), 0) as total FROM billing_events WHERE event_type != 'refund' AND ${whereSince('created_at')}`,
          paramsSince()
        )?.total || 0;

      // Free vs Premium feature usage comparison
      const bucketCount = (rows: { user_id: string; val?: number }[]) => {
        let free = 0;
        let pro = 0;
        for (const r of rows) {
          const v = Number(r.val ?? 1);
          if (proUserIds.has(r.user_id)) pro += v;
          else free += v;
        }
        return { free, pro };
      };

      const puzzleBuckets = bucketCount(
        queryAll<{ user_id: string; val: number }>(
          `SELECT user_id, COUNT(*) as val FROM daily_puzzle_attempts WHERE solved = 1 AND ${whereSince('updated_at')} GROUP BY user_id`,
          paramsSince()
        )
      );
      const coachBuckets = bucketCount(
        queryAll<{ user_id: string; val: number }>(
          `SELECT user_id, COALESCE(SUM(question_count), 0) as val FROM coach_conversations WHERE ${whereSince('updated_at')} GROUP BY user_id`,
          paramsSince()
        )
      );
      const analyzerBuckets = bucketCount(
        queryAll<{ user_id: string; val: number }>(
          `SELECT user_id, COUNT(*) as val FROM analyzed_games WHERE ${whereSince('created_at')} GROUP BY user_id`,
          paramsSince()
        )
      );
      const adventureBuckets = bucketCount(
        queryAll<{ user_id: string; val: number }>(
          `SELECT user_id, COUNT(*) as val FROM adventure_progress WHERE stars > 0 AND ${whereSince('completed_at')} GROUP BY user_id`,
          paramsSince()
        )
      );
      const tournamentBuckets = bucketCount(
        queryAll<{ user_id: string; val: number }>(
          `SELECT user_id, COUNT(*) as val FROM tournament_runs WHERE ${whereSince('started_at')} GROUP BY user_id`,
          paramsSince()
        )
      );
      const openingBuckets = bucketCount(
        queryAll<{ user_id: string; val: number }>(
          'SELECT user_id, COUNT(*) as val FROM user_opening_entitlements GROUP BY user_id'
        )
      );

      // Operational Monitoring
      let dbIntegrity = 'healthy';
      try {
        queryOne<{ ok: number }>('SELECT 1 as ok');
      } catch {
        dbIntegrity = 'error';
      }
      const openTickets =
        queryOne<{ c: number }>("SELECT COUNT(*) as c FROM support_tickets WHERE status IN ('open', 'in_progress')")
          ?.c || 0;
      const openQualityIssues =
        queryOne<{ c: number }>("SELECT COUNT(*) as c FROM quality_issues WHERE status = 'open'")?.c || 0;
      const activeSessions =
        queryOne<{ c: number }>(
          'SELECT COUNT(*) as c FROM academy_sessions WHERE expires_at > ?',
          [new Date().toISOString()]
        )?.c || 0;

      const geminiConfigured = Boolean((process.env['GEMINI_API_KEY'] || '').trim());
      const p2Cfg = getPhase2Config();
      const mem = process.memoryUsage();

      const recentAudit = queryAll<{
        id: string;
        actor_name: string;
        action: string;
        target: string;
        details: string;
        created_at: string;
      }>('SELECT id, actor_name, action, target, details, created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT 8');

      res.json({
        range,
        users: {
          totalUsers: allUsers.length,
          freeUsers,
          premiumUsers,
          newUsersInRange,
          dau,
          wau,
          mau,
          retention7dPct,
          freeToPaidConversionPct,
        },
        revenue: {
          mrrCents: activeMrrCents,
          arrCents: activeMrrCents * 12,
          revenueInRangeCents,
        },
        learning: {
          puzzleAttemptsInRange,
          puzzleSolvedInRange,
          puzzleAccuracyPct,
          pathCompletionsInRange,
          avgLearningStreak: Math.round((streakStats?.avg_streak || 0) * 10) / 10,
          activeStreakers: streakStats?.active_streakers || 0,
          coachQuestionsInRange,
          coachConversationsTotal,
          gamesAnalyzedInRange,
          avgGameAccuracy,
          adventurePlaysInRange,
          adventureStarsTotal,
          customizationUnlocksInRange,
          tournamentEntriesInRange,
          tournamentRunsInRange,
        },
        featureUsageByTier: [
          { feature: 'Puzzles', free: puzzleBuckets.free, pro: puzzleBuckets.pro },
          { feature: 'AI Coach', free: coachBuckets.free, pro: coachBuckets.pro },
          { feature: 'Analyzer', free: analyzerBuckets.free, pro: analyzerBuckets.pro },
          { feature: 'Adventure', free: adventureBuckets.free, pro: adventureBuckets.pro },
          { feature: 'Tournaments', free: tournamentBuckets.free, pro: tournamentBuckets.pro },
          { feature: 'Openings', free: openingBuckets.free, pro: openingBuckets.pro },
        ],
        operations: {
          dbIntegrity,
          uptimeSec: Math.round(process.uptime()),
          memoryRssMb: Math.round(mem.rss / 1024 / 1024),
          activeSessions,
          geminiConfigured,
          aiCoachEnabled: p2Cfg.aiCoachEnabled,
          aiCoachModel: p2Cfg.aiCoachModel,
          flaggedTournamentEntries: flaggedEntriesCount,
          openSupportTickets: openTickets,
          openQualityIssues,
        },
        recentAudit: recentAudit.map((a) => ({
          id: a.id,
          actorName: a.actor_name,
          action: a.action,
          target: a.target,
          details: a.details,
          createdAt: a.created_at,
        })),
      });
    } catch (err: unknown) {
      console.error('[Phase5] GET /api/admin/phase5/analytics error:', err);
      res.status(500).json({ error: (err as Error).message || 'Analytics query failed' });
    }
  });

  return router;
}
