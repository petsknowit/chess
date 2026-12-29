import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { queryAll, queryOne, runSql, runTransaction, writeAuditLog } from './chessDb.ts';
import { isUserProActive, makeId } from './auth.ts';
import { unlockItemForUser } from './phase3Db.ts';
import {
  buildTournamentChallengeDeck,
  computeVerifiedDivision,
  getPhase4Config,
  mapTournamentRow,
  savePhase4Config,
  type ChallengeSeedItem,
  type DivisionName,
  type Phase4Config,
  type TournamentStatus,
} from './phase4Db.ts';
import type { AcademyUser } from '../chess/types.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface Phase4RouterDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  loadUserState: (userId: string) => AcademyUser | null;
  saveUserStateToDb: (userId: string, state: AcademyUser, role: 'learner' | 'admin') => AcademyUser;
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
  if (!session || new Date(session.expires_at) <= new Date()) return null;
  const row = queryOne<{ role: 'learner' | 'admin' }>('SELECT role FROM academy_users WHERE id = ?', [session.user_id]);
  if (!row) return null;
  const user = loadUserState(session.user_id);
  if (!user) return null;
  return { userId: session.user_id, role: row.role, user };
}

function normalizeSan(san: string): string {
  return san.replace(/[+#!?]+$/g, '').trim();
}

function getDivisionLeaderboard(tournamentId: string, divisionFilter: string) {
  const hasDiv = divisionFilter === 'Beginner' || divisionFilter === 'Intermediate' || divisionFilter === 'Advanced';
  const where = hasDiv
    ? 'WHERE tr.tournament_id = ? AND tr.division = ? AND tr.is_disqualified = 0'
    : 'WHERE tr.tournament_id = ? AND tr.is_disqualified = 0';
  const params = hasDiv ? [tournamentId, divisionFilter] : [tournamentId];

  const rows = queryAll<{
    registration_id: string;
    user_id: string;
    user_name: string;
    user_xp: number;
    division: string;
    best_score: number;
    best_accuracy: number;
    best_time_ms: number;
    attempts_count: number;
    flagged_reason: string | null;
    avatar_id: string | null;
    frame_id: string | null;
    title_name: string | null;
  }>(
    `SELECT
      tr.id as registration_id,
      tr.user_id,
      u.name as user_name,
      u.xp as user_xp,
      tr.division,
      tr.best_score,
      tr.best_accuracy,
      tr.best_time_ms,
      tr.attempts_count,
      tr.flagged_reason,
      upc.avatar_id,
      upc.frame_id,
      ci.name as title_name
    FROM tournament_registrations tr
    JOIN academy_users u ON u.id = tr.user_id
    LEFT JOIN user_profile_customizations upc ON upc.user_id = tr.user_id
    LEFT JOIN customization_items ci ON ci.id = upc.title_id
    ${where}
    ORDER BY tr.best_score DESC, tr.best_accuracy DESC, CASE WHEN tr.best_time_ms = 0 THEN 99999999 ELSE tr.best_time_ms END ASC
    LIMIT 100`,
    params
  );

  return rows.map((r, index) => ({
    rank: index + 1,
    registrationId: r.registration_id,
    userId: r.user_id,
    name: r.user_name,
    xp: r.user_xp,
    division: r.division as DivisionName,
    bestScore: r.best_score,
    bestAccuracy: r.best_accuracy,
    bestTimeMs: r.best_time_ms,
    attemptsCount: r.attempts_count,
    flagged: Boolean(r.flagged_reason),
    avatarId: r.avatar_id || 'avatar_pawn_scout',
    frameId: r.frame_id || 'frame_wood',
    titleName: r.title_name || 'Pawn Pioneer',
  }));
}

function getRewardItemNames(rewardItemId: string | null, rewardTitleId: string | null) {
  const rewardItem = rewardItemId
    ? queryOne<{ id: string; name: string; rarity: string; type: string }>(
        'SELECT id, name, rarity, type FROM customization_items WHERE id = ?',
        [rewardItemId]
      )
    : null;
  const rewardTitle = rewardTitleId
    ? queryOne<{ id: string; name: string; rarity: string }>(
        'SELECT id, name, rarity FROM customization_items WHERE id = ?',
        [rewardTitleId]
      )
    : null;
  return { rewardItem, rewardTitle };
}

export function createPhase4Router(deps: Phase4RouterDeps): express.Router {
  const router = express.Router();
  const { requireAuth, requireAdmin, loadUserState } = deps;

  /**
   * GET /api/tournaments
   * Lists tournaments with participant stats and current user registration/division preview.
   */
  router.get('/api/tournaments', (req: AuthedRequest, res: Response) => {
    try {
      const cfg = getPhase4Config();
      const opt = getOptionalUser(req, loadUserState);
      const userDivInfo = opt ? computeVerifiedDivision(opt.userId) : null;

      const rows = queryAll<Record<string, unknown>>(
        `SELECT * FROM tournaments
         WHERE status != 'cancelled'
         ORDER BY is_featured DESC, CASE status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END ASC, starts_at ASC`
      );

      const tournaments = rows.map((row) => {
        const t = mapTournamentRow(row);
        const countRow = queryOne<{ c: number }>(
          'SELECT COUNT(*) as c FROM tournament_registrations WHERE tournament_id = ? AND is_disqualified = 0',
          [t.id]
        );
        const divRows = queryAll<{ division: string; c: number }>(
          'SELECT division, COUNT(*) as c FROM tournament_registrations WHERE tournament_id = ? AND is_disqualified = 0 GROUP BY division',
          [t.id]
        );
        const divCounts: Record<DivisionName, number> = { Beginner: 0, Intermediate: 0, Advanced: 0 };
        for (const dr of divRows) {
          if (dr.division === 'Beginner' || dr.division === 'Intermediate' || dr.division === 'Advanced') {
            divCounts[dr.division] = dr.c;
          }
        }

        let userRegistration = null;
        if (opt) {
          const reg = queryOne<{
            id: string;
            division: string;
            best_score: number;
            best_accuracy: number;
            best_time_ms: number;
            attempts_count: number;
            flagged_reason: string | null;
            is_disqualified: number;
            reward_claimed: number;
            reward_rank: number | null;
          }>('SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?', [t.id, opt.userId]);
          if (reg) {
            const lb = getDivisionLeaderboard(t.id, reg.division);
            const myEntry = lb.find((e) => e.userId === opt.userId);
            userRegistration = {
              id: reg.id,
              division: reg.division as DivisionName,
              bestScore: reg.best_score,
              bestAccuracy: reg.best_accuracy,
              bestTimeMs: reg.best_time_ms,
              attemptsCount: reg.attempts_count,
              flaggedReason: reg.flagged_reason,
              isDisqualified: Boolean(reg.is_disqualified),
              rewardClaimed: Boolean(reg.reward_claimed),
              currentRank: myEntry?.rank || null,
            };
          }
        }

        const rewards = getRewardItemNames(t.rewardItemId, t.rewardTitleId);

        return {
          ...t,
          participantCount: countRow?.c || 0,
          divisionCounts: divCounts,
          rewardItemName: rewards.rewardItem?.name || null,
          rewardTitleName: rewards.rewardTitle?.name || null,
          userRegistration,
        };
      });

      res.json({
        enabled: cfg.tournamentsEnabled || opt?.role === 'admin',
        userDivision: userDivInfo,
        tournaments,
      });
    } catch (err: unknown) {
      console.error('[Phase4] GET /api/tournaments error:', err);
      res.status(500).json({ error: (err as Error).message || 'Failed to load tournaments' });
    }
  });

  /**
   * GET /api/tournaments/:id
   * Detailed rules, division leaderboard, and user registration info.
   */
  router.get('/api/tournaments/:id', (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const divisionParam = String(req.query.division || 'All');
      const row = queryOne<Record<string, unknown>>('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (!row) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }

      const t = mapTournamentRow(row);
      const opt = getOptionalUser(req, loadUserState);
      const leaderboard = getDivisionLeaderboard(id, divisionParam);
      const rewards = getRewardItemNames(t.rewardItemId, t.rewardTitleId);

      let userRegistration = null;
      let userRuns: Array<{
        id: string;
        score: number;
        correctCount: number;
        totalCount: number;
        accuracyPct: number;
        elapsedMs: number;
        status: string;
        completedAt: string | null;
      }> = [];

      if (opt) {
        const reg = queryOne<{
          id: string;
          division: string;
          best_score: number;
          best_accuracy: number;
          best_time_ms: number;
          attempts_count: number;
          flagged_reason: string | null;
          is_disqualified: number;
          reward_claimed: number;
          reward_rank: number | null;
        }>('SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?', [id, opt.userId]);
        if (reg) {
          const divLb = getDivisionLeaderboard(id, reg.division);
          const myRank = divLb.find((e) => e.userId === opt.userId)?.rank || null;
          userRegistration = {
            id: reg.id,
            division: reg.division as DivisionName,
            bestScore: reg.best_score,
            bestAccuracy: reg.best_accuracy,
            bestTimeMs: reg.best_time_ms,
            attemptsCount: reg.attempts_count,
            flaggedReason: reg.flagged_reason,
            isDisqualified: Boolean(reg.is_disqualified),
            rewardClaimed: Boolean(reg.reward_claimed),
            currentRank: myRank,
          };
        }

        const runRows = queryAll<{
          id: string;
          score: number;
          correct_count: number;
          total_count: number;
          accuracy_pct: number;
          elapsed_ms: number;
          status: string;
          completed_at: string | null;
        }>(
          'SELECT id, score, correct_count, total_count, accuracy_pct, elapsed_ms, status, completed_at FROM tournament_runs WHERE tournament_id = ? AND user_id = ? ORDER BY started_at DESC LIMIT 10',
          [id, opt.userId]
        );
        userRuns = runRows.map((rr) => ({
          id: rr.id,
          score: rr.score,
          correctCount: rr.correct_count,
          totalCount: rr.total_count,
          accuracyPct: rr.accuracy_pct,
          elapsedMs: rr.elapsed_ms,
          status: rr.status,
          completedAt: rr.completed_at,
        }));
      }

      res.json({
        tournament: {
          ...t,
          rewardItemName: rewards.rewardItem?.name || null,
          rewardTitleName: rewards.rewardTitle?.name || null,
        },
        leaderboard,
        userRegistration,
        userRuns,
      });
    } catch (err: unknown) {
      console.error('[Phase4] GET /api/tournaments/:id error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/tournaments/:id/register
   * Verifies eligibility and assigns verified division automatically.
   */
  router.post('/api/tournaments/:id/register', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const userId = req.userId!;
      const row = queryOne<Record<string, unknown>>('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (!row) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }

      const t = mapTournamentRow(row);
      if (t.status !== 'active') {
        res.status(400).json({
          error: t.status === 'scheduled' ? 'Registration opens when this tournament starts.' : 'This tournament is no longer accepting entries.',
        });
        return;
      }

      const user = loadUserState(userId);
      const isPremium = isUserProActive(user, req.userRole);
      if (t.isPremiumOnly && !isPremium) {
        res.status(403).json({ error: 'This tournament is exclusive to Gambit Pro members.' });
        return;
      }

      const divInfo = computeVerifiedDivision(userId);
      if (divInfo.xp < t.minXp) {
        res.status(400).json({ error: `Requires at least ${t.minXp} XP to enter (you have ${divInfo.xp} XP).` });
        return;
      }

      const existing = queryOne<{ id: string; division: string }>(
        'SELECT id, division FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?',
        [id, userId]
      );
      if (existing) {
        res.json({ success: true, alreadyRegistered: true, division: existing.division });
        return;
      }

      const now = new Date().toISOString();
      const regId = makeId('treg');
      runSql(
        `INSERT INTO tournament_registrations (
          id, tournament_id, user_id, division, registered_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [regId, id, userId, divInfo.division, now, now]
      );

      res.json({
        success: true,
        registrationId: regId,
        division: divInfo.division,
        avgSkill: divInfo.avgSkill,
      });
    } catch (err: unknown) {
      console.error('[Phase4] POST /api/tournaments/:id/register error:', err);
      res.status(400).json({ error: (err as Error).message || 'Registration failed' });
    }
  });

  /**
   * POST /api/tournaments/:id/runs/start
   * Starts a server-timed competitive tournament round.
   */
  router.post('/api/tournaments/:id/runs/start', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const userId = req.userId!;

      const tRow = queryOne<Record<string, unknown>>('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (!tRow) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }
      const t = mapTournamentRow(tRow);
      if (t.status !== 'active') {
        res.status(400).json({ error: 'Tournament is not currently active.' });
        return;
      }

      const user = loadUserState(userId);
      if (t.isPremiumOnly && !isUserProActive(user, req.userRole)) {
        res.status(403).json({ error: 'An active Gambit Pro membership is required to start rounds in this Pro event.' });
        return;
      }

      const reg = queryOne<{
        id: string;
        division: string;
        attempts_count: number;
        is_disqualified: number;
      }>('SELECT id, division, attempts_count, is_disqualified FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?', [
        id,
        userId,
      ]);

      if (!reg) {
        res.status(400).json({ error: 'Please register for the tournament before starting a round.' });
        return;
      }
      if (reg.is_disqualified) {
        res.status(403).json({ error: 'Your tournament entry has been disqualified by an administrator.' });
        return;
      }
      if (reg.attempts_count >= t.maxAttempts) {
        res.status(400).json({ error: `You have already completed all ${t.maxAttempts} allowed attempts.` });
        return;
      }

      const deck = buildTournamentChallengeDeck(t.type, reg.division as DivisionName, t.questionsPerRun);
      if (deck.length === 0) {
        res.status(500).json({ error: 'No validated chess positions available for this tournament.' });
        return;
      }

      const runId = makeId('trun');
      const now = new Date().toISOString();

      runSql(
        `INSERT INTO tournament_runs (
          id, tournament_id, user_id, division, challenge_seed_json, answers_json,
          status, score, correct_count, total_count, accuracy_pct, elapsed_ms, started_at
        ) VALUES (?, ?, ?, ?, ?, '[]', 'in_progress', 0, 0, ?, 0, 0, ?)`,
        [runId, id, userId, reg.division, JSON.stringify(deck), deck.length, now]
      );

      // Strip solution moves from client payload so users cannot inspect answers
      const clientChallenges = deck.map((item) => ({
        index: item.index,
        kind: item.kind,
        title: item.title,
        prompt: item.prompt,
        fen: item.fen,
        playerColor: item.playerColor,
        expectedMovesCount: Math.ceil(item.solutionMoves.length / 2),
        hint: item.hint,
      }));

      res.json({
        runId,
        division: reg.division,
        attemptNumber: reg.attempts_count + 1,
        maxAttempts: t.maxAttempts,
        challenges: clientChallenges,
      });
    } catch (err: unknown) {
      console.error('[Phase4] POST /api/tournaments/:id/runs/start error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/tournaments/:id/runs/:runId/step
   * Server validates each interactive move played during a tournament challenge.
   */
  const StepSchema = z.object({
    questionIndex: z.number().int().min(0),
    stepIndex: z.number().int().min(0),
    playedSan: z.string().min(1),
    hintsUsed: z.number().int().min(0).default(0),
  });

  router.post('/api/tournaments/:id/runs/:runId/step', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const runId = String(req.params.runId);
      const userId = req.userId!;
      const { questionIndex, stepIndex, playedSan, hintsUsed } = StepSchema.parse(req.body);

      const tRow = queryOne<Record<string, unknown>>('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (!tRow) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }
      const t = mapTournamentRow(tRow);

      const runRow = queryOne<{
        id: string;
        challenge_seed_json: string;
        answers_json: string;
        status: string;
        score: number;
        correct_count: number;
      }>('SELECT * FROM tournament_runs WHERE id = ? AND tournament_id = ? AND user_id = ?', [runId, id, userId]);

      if (!runRow || runRow.status !== 'in_progress') {
        res.status(400).json({ error: 'Active tournament run not found.' });
        return;
      }

      const seed = JSON.parse(runRow.challenge_seed_json || '[]') as ChallengeSeedItem[];
      const answers = JSON.parse(runRow.answers_json || '[]') as Array<{
        questionIndex: number;
        correct: boolean;
        pointsEarned: number;
      }>;

      const item = seed[questionIndex];
      if (!item) {
        res.status(404).json({ error: 'Challenge question not found' });
        return;
      }

      // Prevent duplicate submission for the same question index
      if (answers.some((a) => a.questionIndex === questionIndex)) {
        res.status(400).json({ error: 'This challenge has already been scored.' });
        return;
      }

      const expectedSan = item.solutionMoves[stepIndex];
      if (!expectedSan) {
        res.status(400).json({ error: 'Invalid move step index' });
        return;
      }

      const normPlayed = normalizeSan(playedSan);
      const isStepCorrect =
        normPlayed === normalizeSan(expectedSan) ||
        (Array.isArray(item.acceptableLines) &&
          item.acceptableLines.some(
            (line) => line[stepIndex] && normalizeSan(line[stepIndex]) === normPlayed
          ));
      if (!isStepCorrect) {
        // Competitive strictness: wrong move ends this board and reveals solution explanation
        answers.push({ questionIndex, correct: false, pointsEarned: 0 });
        runSql('UPDATE tournament_runs SET answers_json = ? WHERE id = ?', [JSON.stringify(answers), runId]);
        res.json({
          stepCorrect: false,
          questionCompleted: true,
          questionCorrect: false,
          pointsEarned: 0,
          opponentReplySan: null,
          nextStepIndex: stepIndex,
          solutionMoves: item.solutionMoves,
          explanation: item.explanation,
          totalScore: runRow.score,
        });
        return;
      }

      const nextIdx = stepIndex + 1;
      // More moves left in sequence -> check if there's an opponent reply
      if (nextIdx < item.solutionMoves.length) {
        const oppReply = item.solutionMoves[nextIdx];
        const afterOppIdx = nextIdx + 1;

        // If line ends right after opponent reply or user still has follow-up
        if (afterOppIdx < item.solutionMoves.length) {
          res.json({
            stepCorrect: true,
            questionCompleted: false,
            questionCorrect: false,
            pointsEarned: 0,
            opponentReplySan: oppReply,
            nextStepIndex: afterOppIdx,
            totalScore: runRow.score,
          });
          return;
        }
      }

      // Question completely solved! Calculate score with streak & no-hint bonus
      const consecutiveCorrect = (() => {
        let streak = 1;
        for (let i = answers.length - 1; i >= 0; i--) {
          if (answers[i].correct) streak++;
          else break;
        }
        return streak;
      })();

      const sc = t.scoringConfig;
      const pts =
        sc.pointsPerCorrect +
        (hintsUsed === 0 ? sc.noHintBonus : 0) +
        (consecutiveCorrect >= 2 ? sc.streakStepBonus * Math.min(3, consecutiveCorrect - 1) : 0);

      answers.push({ questionIndex, correct: true, pointsEarned: pts });
      const newScore = runRow.score + pts;
      const newCorrect = runRow.correct_count + 1;

      runSql('UPDATE tournament_runs SET answers_json = ?, score = ?, correct_count = ? WHERE id = ?', [
        JSON.stringify(answers),
        newScore,
        newCorrect,
        runId,
      ]);

      res.json({
        stepCorrect: true,
        questionCompleted: true,
        questionCorrect: true,
        pointsEarned: pts,
        opponentReplySan: null,
        nextStepIndex: stepIndex,
        solutionMoves: item.solutionMoves,
        explanation: item.explanation,
        totalScore: newScore,
      });
    } catch (err: unknown) {
      console.error('[Phase4] POST /api/tournaments/:id/runs/:runId/step error:', err);
      res.status(400).json({ error: (err as Error).message || 'Step verification failed' });
    }
  });

  /**
   * POST /api/tournaments/:id/runs/:runId/finish
   * Computes final server elapsed time, speed bonus, anti-cheat speed checks, and updates standings.
   */
  router.post('/api/tournaments/:id/runs/:runId/finish', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const runId = String(req.params.runId);
      const userId = req.userId!;
      const cfg = getPhase4Config();

      const tRow = queryOne<Record<string, unknown>>('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (!tRow) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }
      const t = mapTournamentRow(tRow);

      const runRow = queryOne<{
        id: string;
        status: string;
        score: number;
        correct_count: number;
        total_count: number;
        started_at: string;
        division: string;
      }>('SELECT * FROM tournament_runs WHERE id = ? AND tournament_id = ? AND user_id = ?', [runId, id, userId]);

      if (!runRow) {
        res.status(404).json({ error: 'Tournament run not found' });
        return;
      }
      if (runRow.status !== 'in_progress') {
        res.json({
          alreadyFinished: true,
          score: runRow.score,
          correctCount: runRow.correct_count,
          totalCount: runRow.total_count,
        });
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const elapsedMs = Math.max(500, now.getTime() - new Date(runRow.started_at).getTime());
      const accuracyPct =
        runRow.total_count > 0 ? Math.round((runRow.correct_count / runRow.total_count) * 100) : 0;

      // Speed bonus scaled cleanly (only if >= 50% solved cleanly & within 180s)
      let speedBonus = 0;
      if (runRow.correct_count > 0 && accuracyPct >= 50 && elapsedMs <= 180_000) {
        const ratio = Math.max(0, 1 - elapsedMs / 180_000);
        speedBonus = Math.round(t.scoringConfig.speedBonusMax * ratio * (accuracyPct / 100));
      }
      const finalScore = runRow.score + speedBonus;

      // Anti-cheat timing check: impossibly fast 100% score gets flagged for admin review
      const minExpectedMs = runRow.total_count * cfg.antiCheatMinMsPerQuestion;
      const suspiciousSpeed = accuracyPct === 100 && elapsedMs < minExpectedMs;
      const flaggedReason = suspiciousSpeed
        ? `Anomalous solve speed (${elapsedMs}ms for ${runRow.total_count} positions)`
        : null;
      const runStatus = suspiciousSpeed ? 'flagged' : 'completed';

      const reg = queryOne<{
        id: string;
        best_score: number;
        best_accuracy: number;
        best_time_ms: number;
        attempts_count: number;
      }>('SELECT id, best_score, best_accuracy, best_time_ms, attempts_count FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?', [
        id,
        userId,
      ]);

      let xpAwarded = 0;
      let pointsAwarded = 0;
      const isFirstAttempt = (reg?.attempts_count || 0) === 0;

      runTransaction(() => {
        runSql(
          `UPDATE tournament_runs
           SET status = ?, score = ?, accuracy_pct = ?, elapsed_ms = ?, completed_at = ?
           WHERE id = ?`,
          [runStatus, finalScore, accuracyPct, elapsedMs, nowIso, runId]
        );

        if (reg) {
          const isBetter =
            finalScore > reg.best_score ||
            (finalScore === reg.best_score && (reg.best_time_ms === 0 || elapsedMs < reg.best_time_ms));
          const nextBestScore = isBetter ? finalScore : reg.best_score;
          const nextBestAcc = isBetter ? accuracyPct : reg.best_accuracy;
          const nextBestTime = isBetter ? elapsedMs : reg.best_time_ms;

          runSql(
            `UPDATE tournament_registrations
             SET best_score = ?, best_accuracy = ?, best_time_ms = ?,
                 attempts_count = attempts_count + 1,
                 flagged_reason = COALESCE(?, flagged_reason),
                 updated_at = ?
             WHERE id = ?`,
            [nextBestScore, nextBestAcc, nextBestTime, flaggedReason, nowIso, reg.id]
          );
        }

        // Participation XP & Points awarded strictly once on first completed round
        if (isFirstAttempt && !suspiciousSpeed) {
          xpAwarded = t.xpRewardParticipation;
          pointsAwarded = t.pointsRewardParticipation;
          const uRow = queryOne<{ xp: number; points_balance: number; points_earned: number }>(
            'SELECT xp, points_balance, points_earned FROM academy_users WHERE id = ?',
            [userId]
          );
          const newXp = (uRow?.xp || 0) + xpAwarded;
          const newBalance = (uRow?.points_balance || 0) + pointsAwarded;
          const newEarned = (uRow?.points_earned || 0) + pointsAwarded;

          runSql(
            'UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?',
            [newXp, newBalance, newEarned, nowIso, userId]
          );

          if (pointsAwarded > 0) {
            runSql(
              `INSERT INTO point_transactions (
                id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'earn', ?, ?)`,
              [
                makeId('pt'),
                userId,
                'tournament_participation',
                `tour_part:${id}:${userId}`,
                pointsAwarded,
                newBalance,
                `Completed round in ${t.title}`,
                nowIso,
              ]
            );
          }
        }
      });

      const lb = getDivisionLeaderboard(id, runRow.division);
      const myRank = lb.find((e) => e.userId === userId)?.rank || null;

      res.json({
        success: true,
        score: finalScore,
        speedBonus,
        correctCount: runRow.correct_count,
        totalCount: runRow.total_count,
        accuracyPct,
        elapsedMs,
        divisionRank: myRank,
        flagged: suspiciousSpeed,
        xpAwarded,
        pointsAwarded,
      });
    } catch (err: unknown) {
      console.error('[Phase4] POST /api/tournaments/:id/runs/:runId/finish error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  /**
   * POST /api/tournaments/:id/claim
   * Claims placement prizes (Top 1 / Top 3 + Cosmetic item/title) once a tournament ends.
   */
  router.post('/api/tournaments/:id/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const userId = req.userId!;

      const tRow = queryOne<Record<string, unknown>>('SELECT * FROM tournaments WHERE id = ?', [id]);
      if (!tRow) {
        res.status(404).json({ error: 'Tournament not found' });
        return;
      }
      const t = mapTournamentRow(tRow);
      if (t.status !== 'ended') {
        res.status(400).json({ error: 'Placement prizes can be claimed once the tournament concludes.' });
        return;
      }

      const reg = queryOne<{
        id: string;
        division: string;
        attempts_count: number;
        is_disqualified: number;
        reward_claimed: number;
      }>('SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?', [id, userId]);

      if (!reg || reg.attempts_count === 0) {
        res.status(400).json({ error: 'You did not complete a scored round in this tournament.' });
        return;
      }
      if (reg.is_disqualified) {
        res.status(403).json({ error: 'Disqualified entries are ineligible for rewards.' });
        return;
      }
      if (reg.reward_claimed) {
        res.status(400).json({ error: 'You have already claimed your prize for this tournament.' });
        return;
      }

      const lb = getDivisionLeaderboard(id, reg.division);
      const myEntry = lb.find((e) => e.userId === userId);
      const rank = myEntry?.rank || lb.length;

      let xpPrize = 0;
      let pointsPrize = 0;
      let unlockedCosmetic: string | null = null;

      if (rank === 1) {
        xpPrize = t.xpRewardTop1;
        pointsPrize = t.pointsRewardTop1;
      } else if (rank <= 3) {
        xpPrize = t.xpRewardTop3;
        pointsPrize = t.pointsRewardTop3;
      } else {
        // Bonus completion wrap-up
        xpPrize = Math.round(t.xpRewardParticipation / 2);
        pointsPrize = Math.round(t.pointsRewardParticipation / 2);
      }

      const now = new Date().toISOString();

      runTransaction(() => {
        const uRow = queryOne<{ xp: number; points_balance: number; points_earned: number }>(
          'SELECT xp, points_balance, points_earned FROM academy_users WHERE id = ?',
          [userId]
        );
        const newXp = (uRow?.xp || 0) + xpPrize;
        const newBalance = (uRow?.points_balance || 0) + pointsPrize;
        const newEarned = (uRow?.points_earned || 0) + pointsPrize;

        runSql(
          'UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?',
          [newXp, newBalance, newEarned, now, userId]
        );

        if (pointsPrize > 0) {
          runSql(
            `INSERT INTO point_transactions (
              id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'earn', ?, ?)`,
            [
              makeId('pt'),
              userId,
              'tournament_prize',
              `tour_prize:${id}:${userId}`,
              pointsPrize,
              newBalance,
              `Rank #${rank} (${reg.division}) in ${t.title}`,
              now,
            ]
          );
        }

        if (rank <= 3) {
          if (t.rewardItemId) {
            unlockItemForUser(userId, t.rewardItemId, 'tournament_prize');
            unlockedCosmetic = t.rewardItemId;
          }
          if (t.rewardTitleId && rank === 1) {
            unlockItemForUser(userId, t.rewardTitleId, 'tournament_winner');
            unlockedCosmetic = unlockedCosmetic || t.rewardTitleId;
          }
        }

        runSql(
          `UPDATE tournament_registrations
           SET reward_claimed = 1, reward_rank = ?, reward_xp_awarded = ?,
               reward_points_awarded = ?, reward_item_awarded = ?, updated_at = ?
           WHERE id = ?`,
          [rank, xpPrize, pointsPrize, unlockedCosmetic, now, reg.id]
        );
      });

      res.json({
        success: true,
        rank,
        division: reg.division,
        xpAwarded: xpPrize,
        pointsAwarded: pointsPrize,
        unlockedCosmetic,
      });
    } catch (err: unknown) {
      console.error('[Phase4] POST /api/tournaments/:id/claim error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════════
  // ADMIN TOURNAMENT MANAGEMENT
  // ══════════════════════════════════════════════════════════════════════════════

  router.get('/api/admin/tournaments/overview', requireAdmin, (_req: AuthedRequest, res: Response) => {
    try {
      const config = getPhase4Config();
      const rows = queryAll<Record<string, unknown>>(
        'SELECT * FROM tournaments ORDER BY created_at DESC'
      );
      const tournaments = rows.map((r) => {
        const t = mapTournamentRow(r);
        const regCount = queryOne<{ c: number }>(
          'SELECT COUNT(*) as c FROM tournament_registrations WHERE tournament_id = ?',
          [t.id]
        );
        const runCount = queryOne<{ c: number }>(
          'SELECT COUNT(*) as c FROM tournament_runs WHERE tournament_id = ?',
          [t.id]
        );
        return {
          ...t,
          registrationsCount: regCount?.c || 0,
          runsCount: runCount?.c || 0,
        };
      });

      const totalRegistrations = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM tournament_registrations')?.c || 0;
      const totalRuns = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM tournament_runs')?.c || 0;

      const flaggedEntries = queryAll<{
        reg_id: string;
        tournament_id: string;
        tournament_title: string;
        user_id: string;
        user_name: string;
        user_email: string;
        division: string;
        best_score: number;
        best_time_ms: number;
        flagged_reason: string;
        is_disqualified: number;
      }>(`
        SELECT
          tr.id as reg_id,
          tr.tournament_id,
          t.title as tournament_title,
          tr.user_id,
          u.name as user_name,
          u.email as user_email,
          tr.division,
          tr.best_score,
          tr.best_time_ms,
          tr.flagged_reason,
          tr.is_disqualified
        FROM tournament_registrations tr
        JOIN tournaments t ON t.id = tr.tournament_id
        JOIN academy_users u ON u.id = tr.user_id
        WHERE tr.flagged_reason IS NOT NULL
        ORDER BY tr.updated_at DESC
        LIMIT 50
      `);

      res.json({
        config,
        stats: {
          totalTournaments: tournaments.length,
          activeTournaments: tournaments.filter((t) => t.status === 'active').length,
          totalRegistrations,
          totalRuns,
          flaggedCount: flaggedEntries.filter((f) => !f.is_disqualified).length,
        },
        tournaments,
        flaggedEntries,
      });
    } catch (err: unknown) {
      console.error('[Phase4] GET /api/admin/tournaments/overview error:', err);
      res.status(500).json({ error: (err as Error).message });
    }
  });

  const CreateTournamentSchema = z.object({
    title: z.string().min(3).max(100),
    type: z.enum([
      'daily_puzzle',
      'weekly_puzzles',
      'opening_knowledge',
      'checkmate_challenge',
      'tactical_challenge',
      'ai_practice',
      'seasonal_event',
    ]),
    description: z.string().min(5).max(500),
    rulesText: z.string().optional().default('Standard division-verified tournament rules apply.'),
    difficulty: z.enum(['All', 'Beginner', 'Intermediate', 'Advanced']).default('All'),
    status: z.enum(['scheduled', 'active', 'ended', 'cancelled']).default('active'),
    durationDays: z.number().int().min(1).max(60).default(7),
    minXp: z.number().int().min(0).default(0),
    isPremiumOnly: z.boolean().default(false),
    maxAttempts: z.number().int().min(1).max(20).default(3),
    questionsPerRun: z.number().int().min(3).max(15).default(5),
    xpRewardTop1: z.number().int().min(0).default(200),
    pointsRewardTop1: z.number().int().min(0).default(120),
    xpRewardTop3: z.number().int().min(0).default(120),
    pointsRewardTop3: z.number().int().min(0).default(70),
    xpRewardParticipation: z.number().int().min(0).default(30),
    pointsRewardParticipation: z.number().int().min(0).default(15),
    rewardItemId: z.string().nullable().optional(),
    rewardTitleId: z.string().nullable().optional(),
    isFeatured: z.boolean().default(false),
  });

  router.post('/api/admin/tournaments', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const p = CreateTournamentSchema.parse(req.body);
      const id = makeId('tour');
      const now = new Date();
      const ends = new Date(now.getTime() + p.durationDays * 86400_000);
      const defaultScoring = { pointsPerCorrect: 100, noHintBonus: 25, speedBonusMax: 50, streakStepBonus: 20 };

      runSql(
        `INSERT INTO tournaments (
          id, title, type, description, rules_text, difficulty, status, starts_at, ends_at,
          min_xp, is_premium_only, max_attempts, questions_per_run,
          xp_reward_top1, points_reward_top1, xp_reward_top3, points_reward_top3,
          xp_reward_participation, points_reward_participation, reward_item_id, reward_title_id,
          scoring_config_json, is_featured, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          p.title,
          p.type,
          p.description,
          p.rulesText,
          p.difficulty,
          p.status,
          now.toISOString(),
          ends.toISOString(),
          p.minXp,
          p.isPremiumOnly ? 1 : 0,
          p.maxAttempts,
          p.questionsPerRun,
          p.xpRewardTop1,
          p.pointsRewardTop1,
          p.xpRewardTop3,
          p.pointsRewardTop3,
          p.xpRewardParticipation,
          p.pointsRewardParticipation,
          p.rewardItemId || null,
          p.rewardTitleId || null,
          JSON.stringify(defaultScoring),
          p.isFeatured ? 1 : 0,
          now.toISOString(),
          now.toISOString(),
        ]
      );

      writeAuditLog(req.userId || 'admin', 'Admin', 'tournament.created', id, `Created tournament ${p.title}`);
      res.json({ success: true, id });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message || 'Invalid tournament payload' });
    }
  });

  const StatusSchema = z.object({
    status: z.enum(['scheduled', 'active', 'ended', 'cancelled']),
  });

  router.post('/api/admin/tournaments/:id/status', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const id = String(req.params.id);
      const { status } = StatusSchema.parse(req.body);
      const now = new Date().toISOString();
      runSql('UPDATE tournaments SET status = ?, updated_at = ? WHERE id = ?', [status, now, id]);
      writeAuditLog(req.userId || 'admin', 'Admin', 'tournament.status_changed', id, `Changed tournament ${id} status to ${status}`);
      res.json({ success: true, status: status as TournamentStatus });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  const ReviewEntrySchema = z.object({
    action: z.enum(['clear', 'disqualify']),
  });

  router.post('/api/admin/tournaments/:id/entries/:regId/review', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const regId = String(req.params.regId);
      const { action } = ReviewEntrySchema.parse(req.body);
      const now = new Date().toISOString();

      if (action === 'clear') {
        runSql(
          'UPDATE tournament_registrations SET flagged_reason = NULL, is_disqualified = 0, updated_at = ? WHERE id = ?',
          [now, regId]
        );
      } else {
        runSql(
          'UPDATE tournament_registrations SET is_disqualified = 1, updated_at = ? WHERE id = ?',
          [now, regId]
        );
      }
      writeAuditLog(req.userId || 'admin', 'Admin', `tournament.entry_${action}`, regId, `${action} entry ${regId}`);
      res.json({ success: true });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/api/admin/tournaments/config', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const current = getPhase4Config();
      const updated: Phase4Config = { ...current, ...req.body };
      savePhase4Config(updated);
      writeAuditLog(req.userId || 'admin', 'Admin', 'phase4.config_updated', 'phase4_config', 'Updated Phase 4 tournament config');
      res.json({ success: true, config: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  return router;
}
