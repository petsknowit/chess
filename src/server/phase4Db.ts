import { Chess } from 'chess.js';
import { getAllOpenings, getSetting, queryAll, queryOne, runSql, setSetting } from './chessDb.ts';

export type TournamentType =
  | 'daily_puzzle'
  | 'weekly_puzzles'
  | 'opening_knowledge'
  | 'checkmate_challenge'
  | 'tactical_challenge'
  | 'ai_practice'
  | 'seasonal_event';

export type TournamentStatus = 'scheduled' | 'active' | 'ended' | 'cancelled';
export type DivisionName = 'Beginner' | 'Intermediate' | 'Advanced';

export interface ScoringConfig {
  pointsPerCorrect: number;
  noHintBonus: number;
  speedBonusMax: number;
  streakStepBonus: number;
}

export interface TournamentRecord {
  id: string;
  title: string;
  type: TournamentType;
  description: string;
  rulesText: string;
  difficulty: 'All' | DivisionName;
  status: TournamentStatus;
  startsAt: string;
  endsAt: string;
  minXp: number;
  isPremiumOnly: boolean;
  maxAttempts: number;
  questionsPerRun: number;
  xpRewardTop1: number;
  pointsRewardTop1: number;
  xpRewardTop3: number;
  pointsRewardTop3: number;
  xpRewardParticipation: number;
  pointsRewardParticipation: number;
  rewardItemId: string | null;
  rewardTitleId: string | null;
  scoringConfig: ScoringConfig;
  isFeatured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Phase4Config {
  tournamentsEnabled: boolean;
  antiCheatMinMsPerQuestion: number;
  autoAssignDivisions: boolean;
  beginnerMaxXp: number;
  intermediateMaxXp: number;
}

export const DEFAULT_PHASE4_CONFIG: Phase4Config = {
  tournamentsEnabled: true,
  antiCheatMinMsPerQuestion: 900,
  autoAssignDivisions: true,
  beginnerMaxXp: 350,
  intermediateMaxXp: 1500,
};

export function getPhase4Config(): Phase4Config {
  const saved = getSetting<Partial<Phase4Config>>('phase4_config', {});
  return {
    ...DEFAULT_PHASE4_CONFIG,
    ...saved,
  };
}

export function savePhase4Config(next: Phase4Config): void {
  setSetting('phase4_config', next);
}

export function initPhase4Db(): void {
  runSql(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'weekly_puzzles',
      description TEXT NOT NULL,
      rules_text TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'All',
      status TEXT NOT NULL DEFAULT 'active',
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      min_xp INTEGER NOT NULL DEFAULT 0,
      is_premium_only INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      questions_per_run INTEGER NOT NULL DEFAULT 5,
      xp_reward_top1 INTEGER NOT NULL DEFAULT 150,
      points_reward_top1 INTEGER NOT NULL DEFAULT 100,
      xp_reward_top3 INTEGER NOT NULL DEFAULT 90,
      points_reward_top3 INTEGER NOT NULL DEFAULT 55,
      xp_reward_participation INTEGER NOT NULL DEFAULT 30,
      points_reward_participation INTEGER NOT NULL DEFAULT 15,
      reward_item_id TEXT DEFAULT NULL,
      reward_title_id TEXT DEFAULT NULL,
      scoring_config_json TEXT NOT NULL DEFAULT '{}',
      is_featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments(status, starts_at, ends_at)');

  runSql(`
    CREATE TABLE IF NOT EXISTS tournament_registrations (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      division TEXT NOT NULL DEFAULT 'Beginner',
      registered_at TEXT NOT NULL,
      best_score INTEGER NOT NULL DEFAULT 0,
      best_accuracy INTEGER NOT NULL DEFAULT 0,
      best_time_ms INTEGER NOT NULL DEFAULT 0,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      flagged_reason TEXT DEFAULT NULL,
      is_disqualified INTEGER NOT NULL DEFAULT 0,
      reward_claimed INTEGER NOT NULL DEFAULT 0,
      reward_rank INTEGER DEFAULT NULL,
      reward_xp_awarded INTEGER NOT NULL DEFAULT 0,
      reward_points_awarded INTEGER NOT NULL DEFAULT 0,
      reward_item_awarded TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(tournament_id, user_id)
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_tour_reg_tour ON tournament_registrations(tournament_id, division, best_score DESC)');
  runSql('CREATE INDEX IF NOT EXISTS idx_tour_reg_user ON tournament_registrations(user_id)');

  runSql(`
    CREATE TABLE IF NOT EXISTS tournament_runs (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      division TEXT NOT NULL,
      challenge_seed_json TEXT NOT NULL DEFAULT '[]',
      answers_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'in_progress',
      score INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      total_count INTEGER NOT NULL DEFAULT 0,
      accuracy_pct INTEGER NOT NULL DEFAULT 0,
      elapsed_ms INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      completed_at TEXT DEFAULT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_tour_runs_user ON tournament_runs(tournament_id, user_id, started_at)');

  seedDefaultTournaments();
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function seedDefaultTournaments(): void {
  const existing = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM tournaments');
  if (existing && existing.c > 0) return;

  const now = new Date().toISOString();
  const defaultScoring: ScoringConfig = {
    pointsPerCorrect: 100,
    noHintBonus: 25,
    speedBonusMax: 50,
    streakStepBonus: 20,
  };

  const defaults: Array<{
    id: string;
    title: string;
    type: TournamentType;
    description: string;
    rulesText: string;
    difficulty: 'All' | DivisionName;
    status: TournamentStatus;
    startsAt: string;
    endsAt: string;
    minXp: number;
    isPremiumOnly: boolean;
    maxAttempts: number;
    questionsPerRun: number;
    xpTop1: number;
    ptsTop1: number;
    xpTop3: number;
    ptsTop3: number;
    xpPart: number;
    ptsPart: number;
    rewardItemId: string | null;
    rewardTitleId: string | null;
    featured: boolean;
  }> = [
    {
      id: 'tour_daily_puzzle_sprint',
      title: 'Daily Puzzle Sprint',
      type: 'daily_puzzle',
      description: 'Fast-paced 5-puzzle tactical rush refreshed for daily division rankings. Accuracy and speed determine the crown!',
      rulesText:
        'Solve 5 curated chess puzzles in one timed round. Earn 100 base points per solve, +25 accuracy bonus without hints, and up to +50 speed bonus. Max 3 attempts per tournament.',
      difficulty: 'All',
      status: 'active',
      startsAt: addDaysIso(-1),
      endsAt: addDaysIso(2),
      minXp: 0,
      isPremiumOnly: false,
      maxAttempts: 3,
      questionsPerRun: 5,
      xpTop1: 120,
      ptsTop1: 75,
      xpTop3: 75,
      ptsTop3: 45,
      xpPart: 25,
      ptsPart: 15,
      rewardItemId: null,
      rewardTitleId: 'title_speed_demon',
      featured: false,
    },
    {
      id: 'tour_weekly_tactical_champ',
      title: 'Weekly Tactical Championship',
      type: 'weekly_puzzles',
      description: 'Our marquee weekly multi-division championship testing pins, forks, skewers, and endgame precision.',
      rulesText:
        'Compete fairly inside your verified division (Beginner, Intermediate, or Advanced). Play up to 3 attempts of 6 server-verified tactical positions; only your highest valid round counts.',
      difficulty: 'All',
      status: 'active',
      startsAt: addDaysIso(-2),
      endsAt: addDaysIso(5),
      minXp: 0,
      isPremiumOnly: false,
      maxAttempts: 3,
      questionsPerRun: 6,
      xpTop1: 250,
      ptsTop1: 160,
      xpTop3: 150,
      ptsTop3: 90,
      xpPart: 45,
      ptsPart: 25,
      rewardItemId: 'avatar_tactics_fox',
      rewardTitleId: 'title_tactical_wizard',
      featured: true,
    },
    {
      id: 'tour_opening_knowledge_cup',
      title: 'Opening Theory Showdown',
      type: 'opening_knowledge',
      description: 'Prove your opening repertoire mastery! Find the exact classical book moves across Italian, Sicilian, Ruy Lopez, and Queen’s Gambit lines.',
      rulesText:
        'Six real positions from the Gambit Academy Opening Library. Play the exact theoretical continuation directly on the board without hints for maximum streak bonuses.',
      difficulty: 'Intermediate',
      status: 'active',
      startsAt: addDaysIso(-1),
      endsAt: addDaysIso(6),
      minXp: 0,
      isPremiumOnly: false,
      maxAttempts: 3,
      questionsPerRun: 6,
      xpTop1: 180,
      ptsTop1: 120,
      xpTop3: 110,
      ptsTop3: 70,
      xpPart: 35,
      ptsPart: 20,
      rewardItemId: 'avatar_wizard_alchemist',
      rewardTitleId: null,
      featured: false,
    },
    {
      id: 'tour_checkmate_hunt',
      title: 'Royal Checkmate Hunt',
      type: 'checkmate_challenge',
      description: 'Spot crisp mating nets, back-rank mates, and smothered finishes before time slips away.',
      rulesText:
        'Deliver decisive checkmates across 5 tactical boards. Back-to-back clean solves unlock combo streak points.',
      difficulty: 'Beginner',
      status: 'active',
      startsAt: addDaysIso(-1),
      endsAt: addDaysIso(4),
      minXp: 0,
      isPremiumOnly: false,
      maxAttempts: 3,
      questionsPerRun: 5,
      xpTop1: 160,
      ptsTop1: 110,
      xpTop3: 100,
      ptsTop3: 60,
      xpPart: 30,
      ptsPart: 20,
      rewardItemId: 'frame_flame',
      rewardTitleId: null,
      featured: false,
    },
    {
      id: 'tour_ai_practice_cup',
      title: 'Tactical & AI Sparring Cup',
      type: 'ai_practice',
      description: 'High-pressure tactical & calculation gauntlet designed to sharpen live game decision speed.',
      rulesText:
        'Evaluate sharp middlegame & tactical calculations cleanly. Verified division placement keeps beginners competing alongside fellow beginners.',
      difficulty: 'All',
      status: 'active',
      startsAt: addDaysIso(-1),
      endsAt: addDaysIso(7),
      minXp: 0,
      isPremiumOnly: false,
      maxAttempts: 2,
      questionsPerRun: 5,
      xpTop1: 200,
      ptsTop1: 130,
      xpTop3: 120,
      ptsTop3: 75,
      xpPart: 40,
      ptsPart: 20,
      rewardItemId: 'frame_gold',
      rewardTitleId: null,
      featured: false,
    },
    {
      id: 'tour_seasonal_winter_invitational',
      title: 'Winter Grandmaster Invitational',
      type: 'seasonal_event',
      description: 'Upcoming marquee seasonal tournament with double championship points and exclusive Royal Lion cosmetics.',
      rulesText:
        'Special seasonal championship across all skill divisions. Register early once active to compete for the Royal Lion avatar and massive XP boosts.',
      difficulty: 'Advanced',
      status: 'scheduled',
      startsAt: addDaysIso(3),
      endsAt: addDaysIso(10),
      minXp: 100,
      isPremiumOnly: false,
      maxAttempts: 3,
      questionsPerRun: 6,
      xpTop1: 350,
      ptsTop1: 250,
      xpTop3: 200,
      ptsTop3: 140,
      xpPart: 60,
      ptsPart: 35,
      rewardItemId: 'avatar_golden_lion',
      rewardTitleId: 'title_king_of_the_board',
      featured: true,
    },
  ];

  for (const t of defaults) {
    runSql(
      `INSERT INTO tournaments (
        id, title, type, description, rules_text, difficulty, status, starts_at, ends_at,
        min_xp, is_premium_only, max_attempts, questions_per_run,
        xp_reward_top1, points_reward_top1, xp_reward_top3, points_reward_top3,
        xp_reward_participation, points_reward_participation, reward_item_id, reward_title_id,
        scoring_config_json, is_featured, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        t.id,
        t.title,
        t.type,
        t.description,
        t.rulesText,
        t.difficulty,
        t.status,
        t.startsAt,
        t.endsAt,
        t.minXp,
        t.isPremiumOnly ? 1 : 0,
        t.maxAttempts,
        t.questionsPerRun,
        t.xpTop1,
        t.ptsTop1,
        t.xpTop3,
        t.ptsTop3,
        t.xpPart,
        t.ptsPart,
        t.rewardItemId,
        t.rewardTitleId,
        JSON.stringify(defaultScoring),
        t.featured ? 1 : 0,
        now,
        now,
      ]
    );
  }
}

export function mapTournamentRow(r: Record<string, unknown>): TournamentRecord {
  let scoringConfig: ScoringConfig = {
    pointsPerCorrect: 100,
    noHintBonus: 25,
    speedBonusMax: 50,
    streakStepBonus: 20,
  };
  try {
    const parsed = JSON.parse(String(r.scoring_config_json || '{}'));
    scoringConfig = { ...scoringConfig, ...parsed };
  } catch {
    // fallback default
  }

  return {
    id: String(r.id),
    title: String(r.title),
    type: (r.type as TournamentType) || 'weekly_puzzles',
    description: String(r.description || ''),
    rulesText: String(r.rules_text || ''),
    difficulty: (r.difficulty as 'All' | DivisionName) || 'All',
    status: (r.status as TournamentStatus) || 'active',
    startsAt: String(r.starts_at),
    endsAt: String(r.ends_at),
    minXp: Number(r.min_xp || 0),
    isPremiumOnly: Boolean(r.is_premium_only),
    maxAttempts: Number(r.max_attempts || 3),
    questionsPerRun: Number(r.questions_per_run || 5),
    xpRewardTop1: Number(r.xp_reward_top1 || 150),
    pointsRewardTop1: Number(r.points_reward_top1 || 100),
    xpRewardTop3: Number(r.xp_reward_top3 || 90),
    pointsRewardTop3: Number(r.points_reward_top3 || 55),
    xpRewardParticipation: Number(r.xp_reward_participation || 30),
    pointsRewardParticipation: Number(r.points_reward_participation || 15),
    rewardItemId: r.reward_item_id ? String(r.reward_item_id) : null,
    rewardTitleId: r.reward_title_id ? String(r.reward_title_id) : null,
    scoringConfig,
    isFeatured: Boolean(r.is_featured),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

/**
 * Computes verified skill division from real user skill ratings, XP, and mastered openings.
 */
export function computeVerifiedDivision(userId: string): {
  division: DivisionName;
  avgSkill: number;
  xp: number;
  openingsMastered: number;
} {
  const userRow = queryOne<{ xp: number; openings_mastered: number }>(
    'SELECT xp, openings_mastered FROM academy_users WHERE id = ?',
    [userId]
  );
  const skillRow = queryOne<{ avg_score: number }>(
    'SELECT AVG(score) as avg_score FROM user_skill_profiles WHERE user_id = ?',
    [userId]
  );

  const cfg = getPhase4Config();
  const xp = userRow?.xp || 0;
  const openingsMastered = userRow?.openings_mastered || 0;
  const avgSkill = Math.round(skillRow?.avg_score || 35);

  let division: DivisionName = 'Beginner';
  if (avgSkill >= 68 || xp >= cfg.intermediateMaxXp || openingsMastered >= 10) {
    division = 'Advanced';
  } else if (avgSkill >= 44 || xp >= cfg.beginnerMaxXp || openingsMastered >= 4) {
    division = 'Intermediate';
  }

  return { division, avgSkill, xp, openingsMastered };
}

export interface ChallengeSeedItem {
  index: number;
  sourceId: string;
  kind: 'puzzle' | 'opening_move';
  title: string;
  prompt: string;
  fen: string;
  playerColor: 'w' | 'b';
  solutionMoves: string[];
  acceptableLines: string[][];
  hint: string;
  explanation: string;
}

/**
 * Builds server-validated Chess.js challenge questions tailored to tournament type & division.
 */
export function buildTournamentChallengeDeck(
  type: TournamentType,
  division: DivisionName,
  count: number
): ChallengeSeedItem[] {
  const deck: ChallengeSeedItem[] = [];

  if (type === 'opening_knowledge') {
    const openings = getAllOpenings(false);
    const shuffled = [...openings].sort(() => Math.random() - 0.5);

    for (const op of shuffled) {
      if (deck.length >= count) break;
      const v = op.variations[0];
      if (!v || v.moves.length < 4) continue;

      const chess = new Chess();
      const targetIdx = Math.min(v.moves.length - 1, division === 'Beginner' ? 2 : division === 'Intermediate' ? 4 : 5);
      let ok = true;
      for (let i = 0; i < targetIdx; i++) {
        if (!chess.move(v.moves[i].san)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      const expected = v.moves[targetIdx];
      const testNext = new Chess(chess.fen());
      if (!testNext.move(expected.san)) continue;

      deck.push({
        index: deck.length,
        sourceId: op.id,
        kind: 'opening_move',
        title: `${op.name} (${op.eco})`,
        prompt: `Play the main theoretical continuation for ${chess.turn() === 'w' ? 'White' : 'Black'} in the ${op.name}.`,
        fen: chess.fen(),
        playerColor: chess.turn(),
        solutionMoves: [expected.san],
        acceptableLines: [[expected.san]],
        hint: expected.challengeHint || expected.beginnerTip || `Look for a principled ${op.name} development move.`,
        explanation: `${expected.san} is the classical continuation in the ${op.name}: ${expected.whyThisMove || op.keyIdeas?.[0] || op.summary}`,
      });
    }
  }

  // Fill remaining (or all) slots from validated chess_puzzles table
  if (deck.length < count) {
    const puzzles = queryAll<{
      id: string;
      title: string;
      theme: string;
      difficulty: string;
      fen: string;
      solution_san: string;
      alt_solutions_json: string;
      explanation: string;
      hint: string;
    }>(
      'SELECT id, title, theme, difficulty, fen, solution_san, alt_solutions_json, explanation, hint FROM chess_puzzles WHERE active = 1'
    );

    // Prioritize matching category/type and division difficulty
    const scored = puzzles
      .map((p) => {
        let relevance = Math.random() * 5;
        const th = (p.theme || '').toLowerCase();
        if (type === 'checkmate_challenge' && th.includes('mate')) relevance += 20;
        if (type === 'tactical_challenge' && (th.includes('fork') || th.includes('pin') || th.includes('skewer') || th.includes('tactic'))) {
          relevance += 15;
        }
        if (division === 'Beginner' && p.difficulty === 'Beginner') relevance += 8;
        if (division === 'Intermediate' && p.difficulty === 'Intermediate') relevance += 8;
        if (division === 'Advanced' && p.difficulty === 'Advanced') relevance += 8;
        return { p, relevance };
      })
      .sort((a, b) => b.relevance - a.relevance);

    for (const { p } of scored) {
      if (deck.length >= count) break;
      if (deck.some((d) => d.sourceId === p.id)) continue;

      const primarySan = (p.solution_san || '').trim();
      if (!primarySan) continue;
      const solutionMoves: string[] = [primarySan];
      let altSols: string[] = [];
      try {
        const parsedAlt = JSON.parse(p.alt_solutions_json || '[]');
        if (Array.isArray(parsedAlt)) {
          altSols = parsedAlt.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
        }
      } catch {
        altSols = [];
      }

      // Validate FEN + solution move via chess.js
      try {
        const c = new Chess(p.fen);
        const turn = c.turn();
        if (!c.move(primarySan)) continue;

        const acceptableLines: string[][] = [solutionMoves];
        for (const alt of altSols) {
          const altCheck = new Chess(p.fen);
          if (altCheck.move(alt)) {
            acceptableLines.push([alt]);
          }
        }

        deck.push({
          index: deck.length,
          sourceId: p.id,
          kind: 'puzzle',
          title: p.title,
          prompt: `${p.theme || 'Tactical Puzzle'}: Find the strongest continuation for ${turn === 'w' ? 'White' : 'Black'}.`,
          fen: p.fen,
          playerColor: turn,
          solutionMoves,
          acceptableLines,
          hint: p.hint || 'Check checks, captures, and undefended pieces first.',
          explanation: p.explanation || `Best play: ${solutionMoves.join(' ')}.`,
        });
      } catch {
        continue;
      }
    }
  }

  return deck;
}
