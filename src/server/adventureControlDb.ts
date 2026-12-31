import { Chess } from 'chess.js';
import { getSetting, queryAll, queryOne, runSql, runTransaction, setSetting, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import type {
  AcademyUser,
  AdventureChallengeTemplate,
  AdventureConfigSnapshot,
  AdventureCustomAchievement,
  AdventureDiagnosticIssue,
  AdventureEvent,
  AdventureLearningContent,
  AdventureNotificationTemplate,
  AdventureStarRulesOverride,
  AdventureSubChallenge,
  AdventureVisualAsset,
  AdventureWorldVisualConfig,
  EndgameStarRules,
  GlobalAdventureSettings,
} from '../chess/types.ts';

export const DEFAULT_WORLD_VISUAL_CONFIG: AdventureWorldVisualConfig = {
  mapTheme: 'cartoon_vibrant',
  pathStyle: 'winding',
  markerStyle: 'shield',
  backgroundStyle: 'gradient',
  backgroundImage: '',
  introArtwork: '',
  completionArtwork: '',
  iconName: 'Compass',
  accentColor: '#10B981',
  soundTheme: 'cartoon_pop',
  musicEnabled: true,
  animationEffect: 'sparkle',
  completionEffect: 'confetti_crown',
  loadingMessage: 'Preparing chess kingdom battlefield...',
};

export const DEFAULT_GLOBAL_ADVENTURE_SETTINGS: GlobalAdventureSettings = {
  enabled: true,
  maintenanceMode: false,
  maintenanceMessage: 'Adventure Mode is currently undergoing scheduled maintenance. Please check back shortly!',
  xpMultiplier: 1.0,
  pointsMultiplier: 1.0,
  defaultUnlockBehavior: 'sequential',
  allowSequentialOverride: true,
  defaultFreeWorldsLimit: 3,
  defaultTimeLimitSec: 0,
  defaultHintLimit: 3,
  defaultAnalysisAvailability: 'both',
  defaultAnalysisDepth: 2,
  freeDailyAnalysisLimit: 5,
  proUnlimitedAnalysis: true,
  defaultAiDifficulty: 'intermediate',
  defaultAiStyle: 'balanced',
  defaultAiThinkMs: 450,
  defaultStarRules: {
    twoStarMinAccuracy: 65,
    twoStarMaxHints: 2,
    threeStarMinAccuracy: 84,
    threeStarMaxHints: 1,
  },
  dataRetentionDays: 365,
  emailNotificationsEnabled: true,
  defaultSoundEnabled: true,
  defaultMusicEnabled: true,
  defaultVisualTheme: 'cartoon_vibrant',
};

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function csvCellSafe(value: unknown): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

// ── Safe Incremental Schema Migrations ────────────────────────────────────────

function ensureTableColumns(tableName: string, additions: Array<[string, string]>): void {
  const cols = queryAll<{ name: string }>(`PRAGMA table_info(${tableName})`);
  const existing = new Set(cols.map((c) => c.name));
  for (const [col, def] of additions) {
    if (!existing.has(col)) {
      runSql(`ALTER TABLE ${tableName} ADD COLUMN ${col} ${def}`);
    }
  }
}

export function initAdventureControlDb(): void {
  // Extend adventure_worlds safely without dropping or resetting existing worlds
  ensureTableColumns('adventure_worlds', [
    ['icon', "TEXT NOT NULL DEFAULT 'Compass'"],
    ['difficulty_level', "TEXT NOT NULL DEFAULT 'Progressive'"],
    ['recommended_skill', "TEXT NOT NULL DEFAULT 'All Levels'"],
    ['intro_title', "TEXT NOT NULL DEFAULT ''"],
    ['intro_body', "TEXT NOT NULL DEFAULT ''"],
    ['intro_image', "TEXT NOT NULL DEFAULT ''"],
    ['completion_reward_xp', 'INTEGER NOT NULL DEFAULT 150'],
    ['completion_reward_points', 'INTEGER NOT NULL DEFAULT 75'],
    ['unlock_type', "TEXT NOT NULL DEFAULT 'sequential'"],
    ['points_cost', 'INTEGER NOT NULL DEFAULT 0'],
    ['required_xp', 'INTEGER NOT NULL DEFAULT 0'],
    ['required_achievement_id', 'TEXT DEFAULT NULL'],
    ['prereq_world_id', 'TEXT DEFAULT NULL'],
    ['is_secret', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_active', 'INTEGER NOT NULL DEFAULT 1'],
    ['starts_at', 'TEXT DEFAULT NULL'],
    ['ends_at', 'TEXT DEFAULT NULL'],
    ['visual_config_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['global_override_json', "TEXT NOT NULL DEFAULT '{}'"],
  ]);

  // Extend adventure_levels safely without touching existing puzzles or AI games
  ensureTableColumns('adventure_levels', [
    ['time_limit_sec', 'INTEGER NOT NULL DEFAULT 0'],
    ['move_limit', 'INTEGER NOT NULL DEFAULT 0'],
    ['difficulty_tier', "TEXT NOT NULL DEFAULT 'Standard'"],
    ['mistake_allowance', 'INTEGER NOT NULL DEFAULT 3'],
    ['ai_style', "TEXT NOT NULL DEFAULT 'balanced'"],
    ['ai_depth_override', 'INTEGER NOT NULL DEFAULT 0'],
    ['ai_think_ms', 'INTEGER NOT NULL DEFAULT 450'],
    ['star_rules_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['unlock_conditions_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['sub_challenges_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['visual_config_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['learning_content_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['is_hidden', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_bonus', 'INTEGER NOT NULL DEFAULT 0'],
    ['completion_message', "TEXT NOT NULL DEFAULT ''"],
    ['level_type', "TEXT NOT NULL DEFAULT 'tactical'"],
    ['tutorial_text', "TEXT NOT NULL DEFAULT ''"],
  ]);

  // Extend adventure_attempt_logs & adventure_progress for real duration/abandonment telemetry
  ensureTableColumns('adventure_attempt_logs', [
    ['duration_sec', 'INTEGER NOT NULL DEFAULT 0'],
    ['abandoned', 'INTEGER NOT NULL DEFAULT 0'],
  ]);
  ensureTableColumns('adventure_progress', [
    ['duration_sec', 'INTEGER NOT NULL DEFAULT 0'],
    ['attempts_count', 'INTEGER NOT NULL DEFAULT 1'],
  ]);

  // Reusable Challenge Templates
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_challenge_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'tactical',
      difficulty TEXT NOT NULL DEFAULT 'Beginner',
      fen TEXT NOT NULL,
      player_color TEXT NOT NULL DEFAULT 'w',
      solution_moves_json TEXT NOT NULL DEFAULT '[]',
      acceptable_lines_json TEXT NOT NULL DEFAULT '[]',
      objective TEXT NOT NULL DEFAULT '',
      explanation TEXT NOT NULL DEFAULT '',
      hints_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  // Custom Adventure Achievements
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_custom_achievements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'Trophy',
      condition_type TEXT NOT NULL DEFAULT 'levels_completed',
      condition_target_id TEXT DEFAULT NULL,
      condition_threshold INTEGER NOT NULL DEFAULT 1,
      xp_reward INTEGER NOT NULL DEFAULT 100,
      points_reward INTEGER NOT NULL DEFAULT 50,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )
  `);

  // User custom achievement grants (idempotency guard against duplicate XP/points!)
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_user_custom_achievements (
      user_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      granted_via TEXT NOT NULL DEFAULT 'auto',
      granted_at TEXT NOT NULL,
      PRIMARY KEY (user_id, achievement_id)
    )
  `);

  // Adventure Events & Seasonal Campaigns
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      event_type TEXT NOT NULL DEFAULT 'bonus_multiplier',
      description TEXT NOT NULL DEFAULT '',
      world_id TEXT DEFAULT NULL,
      xp_multiplier REAL NOT NULL DEFAULT 1.0,
      points_multiplier REAL NOT NULL DEFAULT 1.0,
      bonus_xp INTEGER NOT NULL DEFAULT 0,
      bonus_points INTEGER NOT NULL DEFAULT 0,
      exclusive_achievement_id TEXT DEFAULT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )
  `);

  // Adventure Notifications & Messaging Templates
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_notifications (
      id TEXT PRIMARY KEY,
      trigger_event TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      deliver_in_game INTEGER NOT NULL DEFAULT 1,
      deliver_email INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )
  `);

  // Delivered player Adventure notifications (for in-game display + read tracking)
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_user_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_user_notif ON adventure_user_notifications(user_id, is_read, created_at)');

  // Per-level Access Overrides
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_level_access_overrides (
      user_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      access_mode TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, level_id)
    )
  `);

  // Admin Player Notes
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_user_notes (
      user_id TEXT PRIMARY KEY,
      note TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT 'Admin',
      updated_at TEXT NOT NULL
    )
  `);

  // Player Progress Snapshots (created before admin reset/mutation for rollback)
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_progress_snapshots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT 'Pre-reset snapshot',
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_prog_snap ON adventure_progress_snapshots(user_id, created_at)');

  // Adventure Config & World/Level Snapshots for System Rollback
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_config_snapshots (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  // Visual Assets uploaded for worlds, maps, banners & intros
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_visual_assets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'world_banner',
      data_url TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL
    )
  `);

  seedAdventureControlDefaults();
}

function seedAdventureControlDefaults(): void {
  const now = new Date().toISOString();

  // Seed challenge templates only if empty
  const tplCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_challenge_templates');
  if (!tplCount || tplCount.c === 0) {
    const tpls = [
      {
        id: 'tpl_back_rank_mate',
        name: 'Back-Rank Rook Checkmate',
        category: 'checkmate',
        difficulty: 'Beginner',
        fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
        playerColor: 'w',
        solutionMoves: ['Re8#'],
        acceptableLines: [['Re8#']],
        objective: 'Deliver checkmate along the open 8th rank.',
        explanation: 'White uses the open e-file and Black’s boxed-in pawns to execute a clean back-rank checkmate.',
        hints: ['Look at Black’s back rank.', 'Your rook controls the e-file.', 'Play Re8#.'],
        tags: ['checkmate', 'rook', 'back-rank'],
      },
      {
        id: 'tpl_lucena_bridge',
        name: 'Lucena Rook Bridge',
        category: 'endgame',
        difficulty: 'Expert',
        fen: '1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1',
        playerColor: 'w',
        solutionMoves: ['Re4'],
        acceptableLines: [['Re4']],
        objective: 'Prepare the Lucena bridge maneuver to shield the King and promote the pawn.',
        explanation: 'Lifting the rook to the 4th rank allows the White King to step out while blocking vertical rook checks later.',
        hints: ['Your pawn is blocked by your own king.', 'Lift the rook to the 4th rank first.', 'Play Re4.'],
        tags: ['endgame', 'rook', 'lucena'],
      },
      {
        id: 'tpl_knight_royal_fork',
        name: 'Royal Knight Fork',
        category: 'tactical',
        difficulty: 'Intermediate',
        fen: '4k3/8/q7/3N4/8/8/8/4K3 w - - 0 1',
        playerColor: 'w',
        solutionMoves: ['Nc7+'],
        acceptableLines: [['Nc7+']],
        objective: 'Attack both the King and Queen simultaneously with your Knight.',
        explanation: 'Nc7+ delivers check while attacking the Queen on a6, winning decisive material.',
        hints: ['Find a square attacking e8 and a6.', 'Knights excel at L-shaped forks.', 'Play Nc7+.'],
        tags: ['fork', 'knight', 'tactics'],
      },
    ];
    for (const t of tpls) {
      runSql(
        `INSERT INTO adventure_challenge_templates (
          id, name, category, difficulty, fen, player_color, solution_moves_json, acceptable_lines_json,
          objective, explanation, hints_json, tags_json, usage_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          t.id, t.name, t.category, t.difficulty, t.fen, t.playerColor,
          JSON.stringify(t.solutionMoves), JSON.stringify(t.acceptableLines),
          t.objective, t.explanation, JSON.stringify(t.hints), JSON.stringify(t.tags),
          now, now,
        ]
      );
    }
  }

  // Seed notification templates if empty
  const notifCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_notifications');
  if (!notifCount || notifCount.c === 0) {
    const defs = [
      ['notif_world_unlock', 'world_unlocked', 'New Kingdom Unlocked: {{worldTitle}}', 'You have unlocked {{worldTitle}}! Step inside and claim new stars and rewards.', 1, 0],
      ['notif_level_unlock', 'level_unlocked', 'Next Stage Ready: {{levelTitle}}', '{{levelTitle}} is now open in {{worldTitle}}.', 1, 0],
      ['notif_ach_earned', 'achievement_earned', 'Achievement Unlocked: {{achievementTitle}}', 'Congratulations! You earned {{achievementTitle}} (+{{xp}} XP, +{{points}} Pts).', 1, 1],
      ['notif_reward', 'reward_granted', 'Adventure Reward Credited', 'You received +{{xp}} XP and +{{points}} Points for your Adventure progress!', 1, 0],
      ['notif_world_done', 'world_completed', 'Kingdom Conquered: {{worldTitle}}!', 'Incredible mastery! You completed all levels in {{worldTitle}}.', 1, 1],
      ['notif_trial_fail', 'trial_failed', 'Regroup & Analyze {{levelTitle}}', 'Close match! Review hints or use Analyze Game to sharpen your strategy before retrying.', 1, 0],
      ['notif_reminder', 'challenge_reminder', 'Your Next Adventure Awaits', 'Continue your journey in {{worldTitle}} to keep your streak alive.', 1, 1],
      ['notif_event', 'event_started', 'Special Event Live: {{eventTitle}}', '{{eventTitle}} is active now with bonus Adventure rewards!', 1, 1],
      ['notif_promo', 'special_promo', 'Unlock All Premium Kingdoms', 'Upgrade to Academy Pro for instant access to elite Adventure worlds and deep analysis.', 1, 0],
    ] as const;

    for (const d of defs) {
      runSql(
        `INSERT INTO adventure_notifications (id, trigger_event, title, body, deliver_in_game, deliver_email, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        [d[0], d[1], d[2], d[3], d[4], d[5], now]
      );
    }
  }

  // Seed a sample custom achievement if none exist
  const customAchCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_custom_achievements');
  if (!customAchCount || customAchCount.c === 0) {
    runSql(
      `INSERT INTO adventure_custom_achievements (
        id, title, description, icon, condition_type, condition_target_id, condition_threshold, xp_reward, points_reward, active, created_at
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, 1, ?)`,
      [
        'cach_star_collector_15',
        'Star Voyager',
        'Earn 15 total Adventure stars across any Chess Kingdoms.',
        'Sparkles',
        'stars_earned',
        15,
        120,
        60,
        now,
      ]
    );
  }
}

// ── Global Adventure Settings Helpers ─────────────────────────────────────────

export function getGlobalAdventureSettings(): GlobalAdventureSettings {
  const saved = getSetting<Record<string, unknown>>('phase3_config', {});
  const adv = (saved.adventureControl || {}) as Partial<GlobalAdventureSettings>;
  const existingStarRules = (saved.endgameStarRules || {}) as Partial<EndgameStarRules>;
  const existingSov = (saved.sovereignAnalysis || {}) as Record<string, unknown>;

  return {
    ...DEFAULT_GLOBAL_ADVENTURE_SETTINGS,
    ...adv,
    enabled: saved.adventureModeEnabled !== undefined ? Boolean(saved.adventureModeEnabled) : (adv.enabled ?? true),
    defaultFreeWorldsLimit:
      typeof saved.freeWorldsLimit === 'number'
        ? saved.freeWorldsLimit
        : (adv.defaultFreeWorldsLimit ?? DEFAULT_GLOBAL_ADVENTURE_SETTINGS.defaultFreeWorldsLimit),
    defaultAnalysisDepth:
      typeof existingSov.analysisDepth === 'number'
        ? existingSov.analysisDepth
        : (adv.defaultAnalysisDepth ?? DEFAULT_GLOBAL_ADVENTURE_SETTINGS.defaultAnalysisDepth),
    freeDailyAnalysisLimit:
      typeof existingSov.freeDailyLimit === 'number'
        ? existingSov.freeDailyLimit
        : (adv.freeDailyAnalysisLimit ?? DEFAULT_GLOBAL_ADVENTURE_SETTINGS.freeDailyAnalysisLimit),
    proUnlimitedAnalysis:
      typeof existingSov.unlimitedForPro === 'boolean'
        ? existingSov.unlimitedForPro
        : (adv.proUnlimitedAnalysis ?? DEFAULT_GLOBAL_ADVENTURE_SETTINGS.proUnlimitedAnalysis),
    defaultStarRules: {
      ...DEFAULT_GLOBAL_ADVENTURE_SETTINGS.defaultStarRules,
      ...existingStarRules,
      ...(adv.defaultStarRules || {}),
    },
  };
}

export function saveGlobalAdventureSettings(next: GlobalAdventureSettings): GlobalAdventureSettings {
  const saved = getSetting<Record<string, unknown>>('phase3_config', {});
  const existingSov = (saved.sovereignAnalysis || {}) as Record<string, unknown>;
  const mergedSov = {
    ...existingSov,
    enabled: next.defaultAnalysisAvailability !== 'disabled',
    analysisDepth: next.defaultAnalysisDepth,
    freeDailyLimit: next.freeDailyAnalysisLimit,
    unlimitedForPro: next.proUnlimitedAnalysis,
  };

  const merged = {
    ...saved,
    adventureModeEnabled: next.enabled,
    freeWorldsLimit: next.defaultFreeWorldsLimit,
    endgameStarRules: next.defaultStarRules,
    sovereignAnalysis: mergedSov,
    adventureControl: next,
  };
  setSetting('phase3_config', merged);
  return next;
}

// ── Event Multipliers & Scheduling ────────────────────────────────────────────

export function getComputedEventStatus(ev: { active: number | boolean; starts_at?: string; startsAt?: string; ends_at?: string; endsAt?: string }): 'scheduled' | 'active' | 'expired' | 'disabled' {
  if (!ev.active) return 'disabled';
  const now = Date.now();
  const s = new Date(ev.starts_at || ev.startsAt || 0).getTime();
  const e = new Date(ev.ends_at || ev.endsAt || 0).getTime();
  if (now < s) return 'scheduled';
  if (now > e) return 'expired';
  return 'active';
}

export function getActiveAdventureMultipliers(worldId?: string): { xpMultiplier: number; pointsMultiplier: number; activeEvents: AdventureEvent[] } {
  const globalCfg = getGlobalAdventureSettings();
  let xpMult = Math.max(0.5, Number(globalCfg.xpMultiplier || 1));
  let ptsMult = Math.max(0.5, Number(globalCfg.pointsMultiplier || 1));

  const rows = queryAll<Record<string, unknown>>('SELECT * FROM adventure_events WHERE active = 1 ORDER BY starts_at DESC');
  const activeEvents: AdventureEvent[] = [];

  for (const r of rows) {
    const status = getComputedEventStatus({
      active: Number(r.active || 0),
      starts_at: String(r.starts_at || ''),
      ends_at: String(r.ends_at || ''),
    });
    if (status !== 'active') continue;
    const evWorldId = r.world_id ? String(r.world_id) : null;
    if (worldId && evWorldId && evWorldId !== worldId) continue;

    xpMult = Math.max(xpMult, xpMult * Math.max(1, Number(r.xp_multiplier || 1)));
    ptsMult = Math.max(ptsMult, ptsMult * Math.max(1, Number(r.points_multiplier || 1)));

    activeEvents.push({
      id: String(r.id),
      title: String(r.title),
      eventType: String(r.event_type) as AdventureEvent['eventType'],
      description: String(r.description || ''),
      worldId: evWorldId,
      xpMultiplier: Number(r.xp_multiplier || 1),
      pointsMultiplier: Number(r.points_multiplier || 1),
      bonusXp: Number(r.bonus_xp || 0),
      bonusPoints: Number(r.bonus_points || 0),
      exclusiveAchievementId: r.exclusive_achievement_id ? String(r.exclusive_achievement_id) : null,
      startsAt: String(r.starts_at),
      endsAt: String(r.ends_at),
      active: Boolean(r.active),
      computedStatus: 'active',
      createdAt: String(r.created_at),
    });
  }

  return {
    xpMultiplier: Math.min(5, Math.round(xpMult * 100) / 100),
    pointsMultiplier: Math.min(5, Math.round(ptsMult * 100) / 100),
    activeEvents,
  };
}

// ── Notifications Delivery Helper ─────────────────────────────────────────────

export function dispatchAdventureNotification(input: {
  userId: string;
  triggerEvent: AdventureNotificationTemplate['triggerEvent'];
  vars?: Record<string, string | number>;
}): void {
  const globalSettings = getGlobalAdventureSettings();
  const tpl = queryOne<{
    id: string;
    title: string;
    body: string;
    deliver_in_game: number;
    deliver_email: number;
    active: number;
  }>('SELECT * FROM adventure_notifications WHERE trigger_event = ? AND active = 1', [input.triggerEvent]);

  if (!tpl) return;

  const replaceVars = (str: string) => {
    let out = str;
    for (const [k, v] of Object.entries(input.vars || {})) {
      out = out.replaceAll(`{{${k}}}`, String(v));
    }
    return out;
  };

  const title = replaceVars(tpl.title);
  const body = replaceVars(tpl.body);
  const now = new Date().toISOString();

  if (tpl.deliver_in_game) {
    runSql(
      `INSERT INTO adventure_user_notifications (id, user_id, trigger_event, title, body, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [makeId('advn'), input.userId, input.triggerEvent, title.slice(0, 140), body.slice(0, 400), now]
    );
  }

  // Respect platform email toggle AND user preference (`emailNotifications`) before queueing campaign log
  if (tpl.deliver_email && globalSettings.emailNotificationsEnabled) {
    const userRow = queryOne<{ email: string; name: string; state_json: string }>(
      'SELECT email, name, state_json FROM academy_users WHERE id = ?',
      [input.userId]
    );
    if (userRow) {
      const state = safeJsonParse<Partial<AcademyUser>>(userRow.state_json, {});
      const userEmailOptIn = (state as { emailNotifications?: boolean }).emailNotifications !== false;
      if (userEmailOptIn) {
        try {
          runSql(
            `INSERT INTO comm_campaigns (
              id, kind, subject, body, audience, status, sent_at, recipients_count, delivered_count, created_by, created_at
            ) VALUES (?, 'adventure_email', ?, ?, ?, 'sent', ?, 1, 1, 'Adventure System', ?)`,
            [makeId('cmp'), title.slice(0, 160), body.slice(0, 1000), userRow.email, now, now]
          );
        } catch {
          // comm_campaigns optional if enterpriseDb differs
        }
      }
    }
  }
}

// ── Custom Achievement Evaluator (Duplicate-Reward Guarded) ───────────────────

export function evaluateCustomAdventureAchievements(userId: string): Array<{
  id: string;
  title: string;
  xpReward: number;
  pointsReward: number;
}> {
  const customRows = queryAll<{
    id: string;
    title: string;
    condition_type: string;
    condition_target_id: string | null;
    condition_threshold: number;
    xp_reward: number;
    points_reward: number;
  }>('SELECT * FROM adventure_custom_achievements WHERE active = 1');

  if (customRows.length === 0) return [];

  const progRows = queryAll<{ level_id: string; world_id: string; stars: number }>(
    'SELECT level_id, world_id, stars FROM adventure_progress WHERE user_id = ? AND stars > 0',
    [userId]
  );
  const totalLevels = progRows.length;
  const totalStars = progRows.reduce((s, r) => s + (r.stars || 0), 0);
  const threeStarCount = progRows.filter((r) => r.stars >= 3).length;
  const aiWinsRow = queryOne<{ c: number }>(
    "SELECT COUNT(*) as c FROM adventure_attempt_logs WHERE user_id = ? AND outcome = 'win'",
    [userId]
  );
  const aiWins = aiWinsRow?.c || 0;

  const alreadyRows = queryAll<{ achievement_id: string }>(
    'SELECT achievement_id FROM adventure_user_custom_achievements WHERE user_id = ?',
    [userId]
  );
  const alreadySet = new Set(alreadyRows.map((r) => r.achievement_id));

  const newlyUnlocked: Array<{ id: string; title: string; xpReward: number; pointsReward: number }> = [];
  const now = new Date().toISOString();

  runTransaction(() => {
    for (const ach of customRows) {
      if (alreadySet.has(ach.id)) continue;
      let qualifies = false;

      if (ach.condition_type === 'levels_completed') {
        qualifies = totalLevels >= ach.condition_threshold;
      } else if (ach.condition_type === 'stars_earned') {
        qualifies = totalStars >= ach.condition_threshold;
      } else if (ach.condition_type === 'perfect_three_stars') {
        qualifies = threeStarCount >= ach.condition_threshold;
      } else if (ach.condition_type === 'ai_wins') {
        qualifies = aiWins >= ach.condition_threshold;
      } else if (ach.condition_type === 'world_completed' && ach.condition_target_id) {
        const pubCount =
          queryOne<{ c: number }>(
            'SELECT COUNT(*) as c FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1',
            [ach.condition_target_id]
          )?.c || 0;
        const userWorldDone = progRows.filter((r) => r.world_id === ach.condition_target_id).length;
        qualifies = pubCount > 0 && userWorldDone >= pubCount;
      }

      if (!qualifies) continue;

      // Double guard via primary key INSERT OR IGNORE
      const insertCheck = queryOne<{ achievement_id: string }>(
        'SELECT achievement_id FROM adventure_user_custom_achievements WHERE user_id = ? AND achievement_id = ?',
        [userId, ach.id]
      );
      if (insertCheck) continue;

      runSql(
        'INSERT INTO adventure_user_custom_achievements (user_id, achievement_id, granted_via, granted_at) VALUES (?, ?, ?, ?)',
        [userId, ach.id, 'auto', now]
      );

      if (ach.xp_reward > 0 || ach.points_reward > 0) {
        const u = queryOne<{ xp: number; points_balance: number; points_earned: number }>(
          'SELECT xp, points_balance, points_earned FROM academy_users WHERE id = ?',
          [userId]
        );
        if (u) {
          const nextXp = (u.xp || 0) + Math.max(0, ach.xp_reward);
          const nextBal = (u.points_balance || 0) + Math.max(0, ach.points_reward);
          const nextEarned = (u.points_earned || 0) + Math.max(0, ach.points_reward);
          runSql('UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?', [
            nextXp, nextBal, nextEarned, now, userId,
          ]);
          if (ach.points_reward > 0) {
            runSql(
              `INSERT OR IGNORE INTO point_transactions (
                id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'earn', ?, ?)`,
              [
                makeId('pt'),
                userId,
                'adventure_custom_achievement',
                `adv_ach:${userId}:${ach.id}`,
                ach.points_reward,
                nextBal,
                `Adventure Achievement: ${ach.title}`,
                now,
              ]
            );
          }
        }
      }

      newlyUnlocked.push({
        id: ach.id,
        title: ach.title,
        xpReward: ach.xp_reward,
        pointsReward: ach.points_reward,
      });
    }
  });

  for (const item of newlyUnlocked) {
    dispatchAdventureNotification({
      userId,
      triggerEvent: 'achievement_earned',
      vars: { achievementTitle: item.title, xp: item.xpReward, points: item.pointsReward },
    });
  }

  return newlyUnlocked;
}

// ── World & Level Admin Reads & Mutations ─────────────────────────────────────

export interface AdminWorldRecord {
  id: string;
  worldNumber: number;
  title: string;
  subtitle: string;
  description: string;
  themeColor: string;
  bannerImage: string;
  icon: string;
  difficultyLevel: string;
  recommendedSkill: string;
  introTitle: string;
  introBody: string;
  introImage: string;
  completionRewardXp: number;
  completionRewardPoints: number;
  requiredStars: number;
  isPremium: boolean;
  isPublished: boolean;
  isActive: boolean;
  isSecret: boolean;
  unlockType: string;
  pointsCost: number;
  requiredXp: number;
  requiredAchievementId: string | null;
  prereqWorldId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  levelsCount: number;
  publishedLevelsCount: number;
  completionsCount: number;
  visualConfig: AdventureWorldVisualConfig;
  createdAt: string;
}

export function listAllWorldsAdmin(): AdminWorldRecord[] {
  const rows = queryAll<Record<string, unknown>>('SELECT * FROM adventure_worlds ORDER BY sort_order ASC, world_number ASC');
  return rows.map((w) => {
    const levelsStats = queryOne<{ total: number; pub: number }>(
      'SELECT COUNT(*) as total, SUM(CASE WHEN COALESCE(is_published, 1) = 1 THEN 1 ELSE 0 END) as pub FROM adventure_levels WHERE world_id = ?',
      [String(w.id)]
    );
    const compStats = queryOne<{ c: number }>(
      'SELECT COUNT(*) as c FROM adventure_progress WHERE world_id = ? AND stars > 0',
      [String(w.id)]
    );
    const parsedVis = safeJsonParse<Partial<AdventureWorldVisualConfig>>(String(w.visual_config_json || '{}'), {});
    return {
      id: String(w.id),
      worldNumber: Number(w.world_number || 1),
      title: String(w.title),
      subtitle: String(w.subtitle || ''),
      description: String(w.description || ''),
      themeColor: String(w.theme_color || '#10B981'),
      bannerImage: String(w.banner_image || ''),
      icon: String(w.icon || 'Compass'),
      difficultyLevel: String(w.difficulty_level || 'Progressive'),
      recommendedSkill: String(w.recommended_skill || 'All Levels'),
      introTitle: String(w.intro_title || ''),
      introBody: String(w.intro_body || ''),
      introImage: String(w.intro_image || ''),
      completionRewardXp: Number(w.completion_reward_xp ?? 150),
      completionRewardPoints: Number(w.completion_reward_points ?? 75),
      requiredStars: Number(w.required_stars ?? 0),
      isPremium: Boolean(w.is_premium),
      isPublished: w.is_published !== 0,
      isActive: w.is_active !== 0,
      isSecret: Boolean(w.is_secret),
      unlockType: String(w.unlock_type || 'sequential'),
      pointsCost: Number(w.points_cost ?? 0),
      requiredXp: Number(w.required_xp ?? 0),
      requiredAchievementId: w.required_achievement_id ? String(w.required_achievement_id) : null,
      prereqWorldId: w.prereq_world_id ? String(w.prereq_world_id) : null,
      startsAt: w.starts_at ? String(w.starts_at) : null,
      endsAt: w.ends_at ? String(w.ends_at) : null,
      sortOrder: Number(w.sort_order ?? 0),
      levelsCount: levelsStats?.total || 0,
      publishedLevelsCount: levelsStats?.pub || 0,
      completionsCount: compStats?.c || 0,
      visualConfig: { ...DEFAULT_WORLD_VISUAL_CONFIG, ...parsedVis },
      createdAt: String(w.created_at || ''),
    };
  });
}

export interface AdminLevelRecord {
  id: string;
  worldId: string;
  levelNumber: number;
  title: string;
  concept: string;
  lore: string;
  learningObjective: string;
  fenStart: string;
  playerColor: 'w' | 'b';
  solutionMoves: string[];
  acceptableLines: string[][];
  hints: string[];
  explanation: string;
  xpReward: number;
  pointsReward: number;
  unlockItemId: string | null;
  sortOrder: number;
  playMode: 'puzzle' | 'ai_game';
  levelType: string;
  difficultyRank: string;
  difficultyTier: string;
  aiDifficulty: string;
  aiStyle: string;
  aiDepthOverride: number;
  aiThinkMs: number;
  objectiveType: 'win' | 'defend';
  timeLimitSec: number;
  moveLimit: number;
  mistakeAllowance: number;
  isPublished: boolean;
  isHidden: boolean;
  isBonus: boolean;
  completionMessage: string;
  tutorialText: string;
  briefing: Record<string, unknown> | null;
  postgame: Record<string, unknown> | null;
  starRulesOverride: AdventureStarRulesOverride;
  unlockConditions: { requiredLevelIds: string[]; requiredStars: number; manualOnly: boolean };
  subChallenges: AdventureSubChallenge[];
  learningContent: AdventureLearningContent;
  completionsCount: number;
  avgStars: number;
}

export function listWorldLevelsAdmin(worldId?: string): AdminLevelRecord[] {
  const rows = worldId
    ? queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_levels WHERE world_id = ? ORDER BY sort_order ASC, level_number ASC',
        [worldId]
      )
    : queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_levels ORDER BY world_id ASC, sort_order ASC, level_number ASC'
      );

  return rows.map((l) => {
    const pStats = queryOne<{ c: number; avgS: number }>(
      'SELECT COUNT(*) as c, AVG(stars) as avgS FROM adventure_progress WHERE level_id = ? AND stars > 0',
      [String(l.id)]
    );
    const defaultLearning: AdventureLearningContent = {
      introTitle: String(l.title || ''),
      introBody: String(l.lore || ''),
      chessConcepts: l.concept ? [String(l.concept)] : [],
      objectives: l.learning_objective ? [String(l.learning_objective)] : [],
      strategicTips: [],
      tacticalNotes: String(l.explanation || ''),
      endgameNotes: '',
      mistakeFeedback: 'Review your piece safety and tactical threats before trying again.',
      postGameSummary: String(l.explanation || ''),
      completionMessage: String(l.completion_message || ''),
      hintTiers: {
        tier1Strategic: '',
        tier2Positional: '',
        tier3Tactical: '',
        tier4Move: '',
      },
    };
    const starOverride = safeJsonParse<Partial<AdventureStarRulesOverride>>(String(l.star_rules_json || '{}'), {});
    const unlockCond = safeJsonParse<{ requiredLevelIds?: string[]; requiredStars?: number; manualOnly?: boolean }>(
      String(l.unlock_conditions_json || '{}'),
      {}
    );
    const parsedLearning = safeJsonParse<Partial<AdventureLearningContent>>(String(l.learning_content_json || '{}'), {});

    return {
      id: String(l.id),
      worldId: String(l.world_id),
      levelNumber: Number(l.level_number || 1),
      title: String(l.title),
      concept: String(l.concept || ''),
      lore: String(l.lore || ''),
      learningObjective: String(l.learning_objective || ''),
      fenStart: String(l.fen_start),
      playerColor: l.player_color === 'b' ? 'b' : 'w',
      solutionMoves: safeJsonParse<string[]>(String(l.solution_moves_json || '[]'), []),
      acceptableLines: safeJsonParse<string[][]>(String(l.acceptable_lines_json || '[]'), []),
      hints: safeJsonParse<string[]>(String(l.hints_json || '[]'), []),
      explanation: String(l.explanation || ''),
      xpReward: Number(l.xp_reward ?? 35),
      pointsReward: Number(l.points_reward ?? 15),
      unlockItemId: l.unlock_item_id ? String(l.unlock_item_id) : null,
      sortOrder: Number(l.sort_order ?? 0),
      playMode: l.play_mode === 'ai_game' ? 'ai_game' : 'puzzle',
      levelType: String(l.level_type || (l.play_mode === 'ai_game' ? 'ai_game' : 'tactical')),
      difficultyRank: String(l.difficulty_rank || ''),
      difficultyTier: String(l.difficulty_tier || 'Standard'),
      aiDifficulty: String(l.ai_difficulty || 'beginner'),
      aiStyle: String(l.ai_style || 'balanced'),
      aiDepthOverride: Number(l.ai_depth_override ?? 0),
      aiThinkMs: Number(l.ai_think_ms ?? 450),
      objectiveType: l.objective_type === 'defend' ? 'defend' : 'win',
      timeLimitSec: Number(l.time_limit_sec ?? 0),
      moveLimit: Number(l.move_limit ?? 0),
      mistakeAllowance: Number(l.mistake_allowance ?? 3),
      isPublished: l.is_published !== 0,
      isHidden: Boolean(l.is_hidden),
      isBonus: Boolean(l.is_bonus),
      completionMessage: String(l.completion_message || ''),
      tutorialText: String(l.tutorial_text || ''),
      briefing: safeJsonParse<Record<string, unknown> | null>(String(l.briefing_json || 'null'), null),
      postgame: safeJsonParse<Record<string, unknown> | null>(String(l.postgame_json || 'null'), null),
      starRulesOverride: {
        enabled: Boolean(starOverride.enabled),
        twoStarMinAccuracy: starOverride.twoStarMinAccuracy ?? 65,
        twoStarMaxHints: starOverride.twoStarMaxHints ?? 2,
        threeStarMinAccuracy: starOverride.threeStarMinAccuracy ?? 84,
        threeStarMaxHints: starOverride.threeStarMaxHints ?? 1,
        maxMovesForThreeStar: starOverride.maxMovesForThreeStar ?? null,
        timeLimitBonusSec: starOverride.timeLimitBonusSec ?? null,
        mistakeAllowance: starOverride.mistakeAllowance ?? 3,
        bonusObjectiveText: starOverride.bonusObjectiveText ?? '',
      },
      unlockConditions: {
        requiredLevelIds: unlockCond.requiredLevelIds || [],
        requiredStars: unlockCond.requiredStars ?? 0,
        manualOnly: Boolean(unlockCond.manualOnly),
      },
      subChallenges: safeJsonParse<AdventureSubChallenge[]>(String(l.sub_challenges_json || '[]'), []),
      learningContent: {
        ...defaultLearning,
        ...parsedLearning,
        hintTiers: {
          ...defaultLearning.hintTiers,
          ...(parsedLearning.hintTiers || {}),
        },
      },
      completionsCount: pStats?.c || 0,
      avgStars: Math.round((pStats?.avgS || 0) * 10) / 10,
    };
  });
}

// ── Chess Position & Legal Move Verification ──────────────────────────────────

export function validateChessPositionAndLines(input: {
  fen: string;
  solutionMoves?: string[];
  acceptableLines?: string[][];
}): {
  valid: boolean;
  fen: string;
  turn?: 'w' | 'b';
  legalMoves?: string[];
  pieceCount?: number;
  inCheck?: boolean;
  isGameOver?: boolean;
  moveValidationErrors: string[];
  error?: string;
} {
  try {
    const c = new Chess(input.fen.trim());
    const legalMoves = c.moves();
    const board = c.board();
    let pieceCount = 0;
    for (const row of board) {
      for (const cell of row) {
        if (cell) pieceCount++;
      }
    }

    const errors: string[] = [];
    const testLine = (moves: string[], label: string) => {
      if (!moves || moves.length === 0) return;
      const sim = new Chess(input.fen.trim());
      for (let i = 0; i < moves.length; i++) {
        const san = String(moves[i] || '').trim();
        if (!san) continue;
        try {
          const mv = sim.move(san);
          if (!mv) errors.push(`${label} ply ${i + 1}: "${san}" is illegal.`);
        } catch {
          errors.push(`${label} ply ${i + 1}: "${san}" is illegal.`);
        }
      }
    };

    if (input.solutionMoves && input.solutionMoves.length > 0) {
      testLine(input.solutionMoves, 'Primary solution');
    }
    if (input.acceptableLines && input.acceptableLines.length > 0) {
      input.acceptableLines.forEach((line, idx) => testLine(line, `Acceptable line #${idx + 1}`));
    }

    return {
      valid: errors.length === 0,
      fen: c.fen(),
      turn: c.turn(),
      legalMoves,
      pieceCount,
      inCheck: c.inCheck(),
      isGameOver: c.isGameOver(),
      moveValidationErrors: errors,
      error: errors.length > 0 ? errors[0] : undefined,
    };
  } catch (err) {
    return {
      valid: false,
      fen: input.fen,
      moveValidationErrors: [(err as Error).message || 'Invalid FEN string'],
      error: (err as Error).message || 'Invalid FEN string',
    };
  }
}

// ── Automated Diagnostics Scanner ─────────────────────────────────────────────

export function runAdventureDiagnostics(): AdventureDiagnosticIssue[] {
  const issues: AdventureDiagnosticIssue[] = [];
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const worldMap = new Map(worlds.map((w) => [w.id, w]));
  const levelMap = new Map(levels.map((l) => [l.id, l]));
  const customAssets = new Set(
    queryAll<{ id: string; data_url: string }>('SELECT id, data_url FROM adventure_visual_assets').map((a) => a.id)
  );

  // Check Worlds
  for (const w of worlds) {
    if (w.isPublished && w.publishedLevelsCount === 0) {
      issues.push({
        id: `diag_w_empty_${w.id}`,
        severity: 'error',
        category: 'publish',
        targetType: 'world',
        targetId: w.id,
        targetTitle: w.title,
        message: 'Published world has 0 published levels.',
        suggestion: 'Publish at least one level or unpublish this world until ready.',
      });
    }
    if (w.prereqWorldId && !worldMap.has(w.prereqWorldId)) {
      issues.push({
        id: `diag_w_prereq_${w.id}`,
        severity: 'warning',
        category: 'prerequisite',
        targetType: 'world',
        targetId: w.id,
        targetTitle: w.title,
        message: `References missing prerequisite world "${w.prereqWorldId}".`,
        suggestion: 'Select an existing prerequisite world or clear the prerequisite field.',
      });
    }
    if (w.prereqWorldId === w.id) {
      issues.push({
        id: `diag_w_self_${w.id}`,
        severity: 'error',
        category: 'prerequisite',
        targetType: 'world',
        targetId: w.id,
        targetTitle: w.title,
        message: 'World lists itself as its own prerequisite (circular lock).',
        suggestion: 'Remove self-reference from prerequisite world setting.',
      });
    }
    for (const imgField of [w.bannerImage, w.introImage, w.visualConfig.backgroundImage]) {
      if (imgField && imgField.startsWith('asset:') && !customAssets.has(imgField.slice(6))) {
        issues.push({
          id: `diag_w_asset_${w.id}_${imgField}`,
          severity: 'warning',
          category: 'asset',
          targetType: 'world',
          targetId: w.id,
          targetTitle: w.title,
          message: `Missing uploaded visual asset reference (${imgField}).`,
          suggestion: 'Re-upload or select a valid asset in Visual Customization.',
        });
      }
    }
  }

  // Check Levels
  for (const lvl of levels) {
    const parentWorld = worldMap.get(lvl.worldId);
    if (!parentWorld) {
      issues.push({
        id: `diag_l_orphan_${lvl.id}`,
        severity: 'error',
        category: 'prerequisite',
        targetType: 'level',
        targetId: lvl.id,
        targetTitle: lvl.title,
        message: `Level points to non-existent world "${lvl.worldId}".`,
        suggestion: 'Reassign to a valid world or delete orphaned record.',
      });
    }

    const fenCheck = validateChessPositionAndLines({
      fen: lvl.fenStart,
      solutionMoves: lvl.playMode === 'puzzle' ? lvl.solutionMoves : [],
      acceptableLines: lvl.playMode === 'puzzle' ? lvl.acceptableLines : [],
    });
    if (!fenCheck.valid) {
      issues.push({
        id: `diag_l_fen_${lvl.id}`,
        severity: 'error',
        category: fenCheck.moveValidationErrors.length > 0 && !fenCheck.turn ? 'fen' : 'moves',
        targetType: 'level',
        targetId: lvl.id,
        targetTitle: `${parentWorld?.title || lvl.worldId} · ${lvl.title}`,
        message: fenCheck.error || 'Invalid FEN or illegal move sequence.',
        suggestion: 'Open Position & Challenge Editor and verify FEN and solution line with chess.js.',
      });
    }

    if (lvl.playMode === 'puzzle' && lvl.solutionMoves.length === 0) {
      issues.push({
        id: `diag_l_nosol_${lvl.id}`,
        severity: 'warning',
        category: 'moves',
        targetType: 'level',
        targetId: lvl.id,
        targetTitle: `${parentWorld?.title || lvl.worldId} · ${lvl.title}`,
        message: 'Puzzle level has no solution moves defined.',
        suggestion: 'Add at least 1 solution move or convert Play Mode to AI Match.',
      });
    }

    if (!lvl.learningObjective || lvl.learningObjective.trim().length < 8) {
      issues.push({
        id: `diag_l_obj_${lvl.id}`,
        severity: 'info',
        category: 'content',
        targetType: 'level',
        targetId: lvl.id,
        targetTitle: `${parentWorld?.title || lvl.worldId} · ${lvl.title}`,
        message: 'Missing or very short learning objective.',
        suggestion: 'Add a clear tactical or strategic objective in Hint & Learning Content.',
      });
    }

    if (!lvl.hints || lvl.hints.length === 0) {
      issues.push({
        id: `diag_l_hints_${lvl.id}`,
        severity: 'info',
        category: 'content',
        targetType: 'level',
        targetId: lvl.id,
        targetTitle: `${parentWorld?.title || lvl.worldId} · ${lvl.title}`,
        message: 'No player hints configured.',
        suggestion: 'Configure at least 1 strategic hint for struggling learners.',
      });
    }

    // Check prerequisite levels exist
    for (const reqId of lvl.unlockConditions.requiredLevelIds) {
      if (!levelMap.has(reqId)) {
        issues.push({
          id: `diag_l_req_${lvl.id}_${reqId}`,
          severity: 'warning',
          category: 'prerequisite',
          targetType: 'level',
          targetId: lvl.id,
          targetTitle: lvl.title,
          message: `Prerequisite level "${reqId}" does not exist.`,
          suggestion: 'Update unlock prerequisites for this level.',
        });
      }
    }

    // Check sub-challenges
    for (const sub of lvl.subChallenges) {
      const subCheck = validateChessPositionAndLines({
        fen: sub.fen,
        solutionMoves: sub.solutionMoves,
        acceptableLines: sub.acceptableLines,
      });
      if (!subCheck.valid) {
        issues.push({
          id: `diag_l_sub_${lvl.id}_${sub.id}`,
          severity: 'error',
          category: 'fen',
          targetType: 'level',
          targetId: lvl.id,
          targetTitle: `${lvl.title} -> ${sub.title}`,
          message: `Sub-challenge error: ${subCheck.error}`,
          suggestion: 'Fix sub-challenge FEN or moves inside Level Builder.',
        });
      }
    }
  }

  return issues;
}

// ── Dashboard & Analytics (100% Real DB Metrics) ──────────────────────────────

export interface AdventureAnalyticsFilter {
  dateFrom?: string;
  dateTo?: string;
  worldId?: string;
  levelId?: string;
  difficulty?: string;
  tier?: 'all' | 'free' | 'premium';
  userId?: string;
}

export function getAdventureDashboardAndAnalytics(filters: AdventureAnalyticsFilter = {}) {
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin(filters.worldId || undefined);

  const whereProg: string[] = ['ap.stars > 0'];
  const paramsProg: Array<string | number> = [];

  const whereAtt: string[] = ['1=1'];
  const paramsAtt: Array<string | number> = [];

  if (filters.dateFrom) {
    whereProg.push('ap.completed_at >= ?');
    paramsProg.push(filters.dateFrom);
    whereAtt.push('aa.created_at >= ?');
    paramsAtt.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    whereProg.push('ap.completed_at <= ?');
    paramsProg.push(`${filters.dateTo}T23:59:59.999Z`);
    whereAtt.push('aa.created_at <= ?');
    paramsAtt.push(`${filters.dateTo}T23:59:59.999Z`);
  }
  if (filters.worldId) {
    whereProg.push('ap.world_id = ?');
    paramsProg.push(filters.worldId);
    whereAtt.push('aa.world_id = ?');
    paramsAtt.push(filters.worldId);
  }
  if (filters.levelId) {
    whereProg.push('ap.level_id = ?');
    paramsProg.push(filters.levelId);
    whereAtt.push('aa.level_id = ?');
    paramsAtt.push(filters.levelId);
  }
  if (filters.difficulty) {
    whereAtt.push('LOWER(aa.ai_difficulty) = LOWER(?)');
    paramsAtt.push(filters.difficulty);
  }
  if (filters.userId) {
    whereProg.push('ap.user_id = ?');
    paramsProg.push(filters.userId);
    whereAtt.push('aa.user_id = ?');
    paramsAtt.push(filters.userId);
  }

  const allUserTierMap = new Map<string, 'free' | 'premium'>();
  const userTierRows = queryAll<{ id: string; role: string; state_json: string }>(
    'SELECT id, role, state_json FROM academy_users'
  );
  for (const ur of userTierRows) {
    const st = safeJsonParse<Partial<AcademyUser>>(ur.state_json, {});
    const isPro = st.subscription === 'premium' || ur.role === 'admin';
    allUserTierMap.set(ur.id, isPro ? 'premium' : 'free');
  }

  const rawProgRows = queryAll<{
    user_id: string;
    world_id: string;
    level_id: string;
    stars: number;
    score: number;
    hints_used: number;
    moves_taken: number;
    duration_sec: number;
    completed_at: string;
    xp_reward: number;
    points_reward: number;
  }>(
    `SELECT ap.*, COALESCE(al.xp_reward, 35) as xp_reward, COALESCE(al.points_reward, 15) as points_reward
     FROM adventure_progress ap
     LEFT JOIN adventure_levels al ON al.id = ap.level_id
     WHERE ${whereProg.join(' AND ')}`,
    paramsProg
  );

  const rawAttemptRows = queryAll<{
    user_id: string;
    world_id: string;
    level_id: string;
    ai_difficulty: string;
    outcome: string;
    stars: number;
    accuracy: number;
    hints_used: number;
    moves_taken: number;
    duration_sec: number;
    abandoned: number;
    created_at: string;
  }>(
    `SELECT aa.*
     FROM adventure_attempt_logs aa
     WHERE ${whereAtt.join(' AND ')}`,
    paramsAtt
  );

  const progRows = rawProgRows
    .map((r) => ({ ...r, subscription_status: allUserTierMap.get(r.user_id) || 'free' }))
    .filter((r) => !filters.tier || filters.tier === 'all' || r.subscription_status === filters.tier);

  const attemptRows = rawAttemptRows
    .map((r) => ({ ...r, subscription_status: allUserTierMap.get(r.user_id) || 'free' }))
    .filter((r) => !filters.tier || filters.tier === 'all' || r.subscription_status === filters.tier);

  const activeGamesCount = queryOne<{ c: number }>('SELECT COUNT(DISTINCT user_id) as c FROM adventure_active_games')?.c || 0;
  const recentPlayers24h =
    queryOne<{ c: number }>(
      'SELECT COUNT(DISTINCT user_id) as c FROM adventure_progress WHERE completed_at >= ?',
      [new Date(Date.now() - 86400000).toISOString()]
    )?.c || 0;
  const registeredAdventurePlayers =
    queryOne<{ c: number }>('SELECT COUNT(DISTINCT user_id) as c FROM adventure_progress')?.c || 0;

  // Completed worlds calculation
  const worldPubLevelCounts = new Map<string, number>();
  for (const w of worlds) worldPubLevelCounts.set(w.id, Math.max(1, w.publishedLevelsCount));

  const userWorldDone = new Map<string, Set<string>>();
  for (const r of progRows) {
    const k = `${r.user_id}::${r.world_id}`;
    if (!userWorldDone.has(k)) userWorldDone.set(k, new Set());
    userWorldDone.get(k)!.add(r.level_id);
  }
  let totalCompletedWorlds = 0;
  for (const [k, doneSet] of userWorldDone.entries()) {
    const wId = k.split('::')[1];
    if (doneSet.size >= (worldPubLevelCounts.get(wId) || 999)) totalCompletedWorlds++;
  }

  const totalStars = progRows.reduce((s, r) => s + (r.stars || 0), 0);
  const avgStarsEarned = progRows.length > 0 ? Math.round((totalStars / progRows.length) * 100) / 100 : 0;
  const totalXpAwarded = progRows.reduce((s, r) => s + (r.xp_reward || 35), 0);
  const totalPointsAwarded = progRows.reduce((s, r) => s + (r.points_reward || 15), 0);

  const starDistribution = [
    { label: '1 Star', stars: 1, count: progRows.filter((r) => r.stars === 1).length },
    { label: '2 Stars', stars: 2, count: progRows.filter((r) => r.stars === 2).length },
    { label: '3 Stars', stars: 3, count: progRows.filter((r) => r.stars >= 3).length },
  ];

  // Adventure achievements earned (built-in eg_/sg_ + custom)
  let advAchievementsEarned = 0;
  for (const u of userTierRows) {
    const st = safeJsonParse<Partial<AcademyUser>>(u.state_json, {});
    const earned = (st.achievements || []).filter(
      (a) => a.unlocked && (a.id.startsWith('eg_') || a.id.startsWith('sg_'))
    ).length;
    advAchievementsEarned += earned;
  }
  advAchievementsEarned +=
    queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_user_custom_achievements')?.c || 0;

  // Free vs Pro split
  const freePlayersSet = new Set(progRows.filter((r) => r.subscription_status !== 'premium').map((r) => r.user_id));
  const proPlayersSet = new Set(progRows.filter((r) => r.subscription_status === 'premium').map((r) => r.user_id));

  // Level-by-level breakdown
  const levelBreakdown = levels.map((lvl) => {
    const lvlProgs = progRows.filter((r) => r.level_id === lvl.id);
    const lvlAtts = attemptRows.filter((a) => a.level_id === lvl.id);
    const wins = lvlAtts.filter((a) => a.outcome === 'win').length;
    const draws = lvlAtts.filter((a) => a.outcome === 'draw').length;
    const losses = lvlAtts.filter((a) => a.outcome === 'loss').length;
    const abandoned = lvlAtts.filter((a) => a.abandoned === 1).length;
    const totalAttempts = Math.max(lvlAtts.length, lvlProgs.length);
    const failureRatePct = totalAttempts > 0 ? Math.round(((losses + abandoned) / totalAttempts) * 100) : 0;
    const completionRatePct =
      totalAttempts > 0 ? Math.round((lvlProgs.length / Math.max(totalAttempts, lvlProgs.length)) * 100) : 0;
    const durations = [
      ...lvlProgs.filter((p) => p.duration_sec > 0).map((p) => p.duration_sec),
      ...lvlAtts.filter((a) => a.duration_sec > 0).map((a) => a.duration_sec),
    ];
    const avgDurationSec =
      durations.length > 0 ? Math.round(durations.reduce((s, x) => s + x, 0) / durations.length) : 0;
    const avgAccuracy =
      lvlAtts.length > 0 ? Math.round(lvlAtts.reduce((s, a) => s + (a.accuracy || 0), 0) / lvlAtts.length) : 0;
    const hintsTotal =
      lvlProgs.reduce((s, p) => s + (p.hints_used || 0), 0) +
      lvlAtts.reduce((s, a) => s + (a.hints_used || 0), 0);

    return {
      levelId: lvl.id,
      worldId: lvl.worldId,
      worldTitle: worlds.find((w) => w.id === lvl.worldId)?.title || lvl.worldId,
      levelNumber: lvl.levelNumber,
      title: lvl.title,
      difficultyRank: lvl.difficultyRank || lvl.difficultyTier || 'Standard',
      aiDifficulty: lvl.aiDifficulty || 'puzzle',
      completions: lvlProgs.length,
      attempts: totalAttempts,
      wins,
      draws,
      losses,
      abandoned,
      avgStars: lvlProgs.length > 0 ? Math.round((lvlProgs.reduce((s, p) => s + p.stars, 0) / lvlProgs.length) * 10) / 10 : 0,
      avgAccuracy,
      avgDurationSec,
      hintsUsedTotal: hintsTotal,
      failureRatePct,
      completionRatePct,
    };
  });

  // World-by-world popularity & retention funnel
  const worldFunnel = worlds.map((w) => {
    const wProgs = progRows.filter((p) => p.world_id === w.id);
    const uniquePlayers = new Set(wProgs.map((p) => p.user_id)).size;
    const completedWorldUsers = Array.from(userWorldDone.entries()).filter(
      ([k, set]) => k.endsWith(`::${w.id}`) && set.size >= (worldPubLevelCounts.get(w.id) || 999)
    ).length;
    const totalWAtt = attemptRows.filter((a) => a.world_id === w.id).length;
    return {
      worldId: w.id,
      worldNumber: w.worldNumber,
      title: w.title,
      isPublished: w.isPublished,
      isPremium: w.isPremium,
      levelsCount: w.levelsCount,
      completions: wProgs.length,
      attempts: totalWAtt,
      uniquePlayers,
      worldCompletions: completedWorldUsers,
      completionRatePct: uniquePlayers > 0 ? Math.round((completedWorldUsers / uniquePlayers) * 100) : 0,
      avgStars: wProgs.length > 0 ? Math.round((wProgs.reduce((s, p) => s + p.stars, 0) / wProgs.length) * 10) / 10 : 0,
    };
  });

  // Time series (last 14 dates present or trailing 14 days)
  const dayBuckets = new Map<string, { date: string; completions: number; attempts: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    dayBuckets.set(d, { date: d, completions: 0, attempts: 0 });
  }
  for (const p of progRows) {
    const day = (p.completed_at || '').slice(0, 10);
    const b = dayBuckets.get(day);
    if (b) b.completions++;
  }
  for (const a of attemptRows) {
    const day = (a.created_at || '').slice(0, 10);
    const b = dayBuckets.get(day);
    if (b) b.attempts++;
  }

  const analysisLogsCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM sovereign_analysis_logs')?.c || 0;
  const totalHintsUsed =
    progRows.reduce((s, p) => s + (p.hints_used || 0), 0) +
    attemptRows.reduce((s, a) => s + (a.hints_used || 0), 0);

  const avgTimeSpentSec = (() => {
    const allDur = [
      ...progRows.filter((p) => p.duration_sec > 0).map((p) => p.duration_sec),
      ...attemptRows.filter((a) => a.duration_sec > 0).map((a) => a.duration_sec),
    ];
    return allDur.length > 0 ? Math.round(allDur.reduce((s, x) => s + x, 0) / allDur.length) : 0;
  })();

  const totalAttemptsAll = Math.max(attemptRows.length, progRows.length);
  const abandonedCount = attemptRows.filter((a) => a.abandoned === 1).length;
  const avgLevelCompletionRatePct =
    totalAttemptsAll > 0 ? Math.min(100, Math.round((progRows.length / totalAttemptsAll) * 100)) : 0;
  const abandonmentRatePct =
    totalAttemptsAll > 0 ? Math.round((abandonedCount / totalAttemptsAll) * 100) : 0;

  const sortedPopularWorlds = [...worldFunnel].sort((a, b) => b.completions - a.completions);
  const sortedPopularLevels = [...levelBreakdown].sort((a, b) => b.completions - a.completions);
  const sortedHardestLevels = [...levelBreakdown]
    .filter((l) => l.attempts > 0)
    .sort((a, b) => b.failureRatePct - a.failureRatePct || a.avgAccuracy - b.avgAccuracy);

  const totalUsersCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;
  const activeEventsCount = queryAll<Record<string, unknown>>('SELECT * FROM adventure_events WHERE active = 1').filter(
    (e) => getComputedEventStatus({ active: Number(e.active), starts_at: String(e.starts_at), ends_at: String(e.ends_at) }) === 'active'
  ).length;

  return {
    kpis: {
      totalWorlds: worlds.length,
      publishedWorlds: worlds.filter((w) => w.isPublished).length,
      unpublishedWorlds: worlds.filter((w) => !w.isPublished).length,
      totalLevels: levels.length,
      registeredPlayers: registeredAdventurePlayers,
      totalPlatformUsers: totalUsersCount,
      activeAdventurePlayers: Math.max(activeGamesCount, recentPlayers24h),
      totalCompletedLevels: progRows.length,
      totalCompletedWorlds,
      avgLevelCompletionRatePct,
      avgStarsEarned,
      avgTimeSpentSec,
      totalXpAwarded,
      totalPointsAwarded,
      achievementsEarned: advAchievementsEarned,
      freeParticipants: freePlayersSet.size,
      proParticipants: proPlayersSet.size,
      abandonmentRatePct,
      analysisUsageCount: analysisLogsCount,
      totalHintsUsed,
      activeEventsCount,
    },
    highlights: {
      mostPopularWorlds: sortedPopularWorlds.slice(0, 5),
      mostPopularLevels: sortedPopularLevels.slice(0, 5),
      hardestLevels: sortedHardestLevels.slice(0, 5),
      highestFailureLevels: sortedHardestLevels.slice(0, 5),
    },
    charts: {
      dailySeries: Array.from(dayBuckets.values()),
      starDistribution,
      worldFunnel,
      tierSplit: [
        { name: 'Free Players', value: freePlayersSet.size },
        { name: 'Premium Players', value: proPlayersSet.size },
      ],
    },
    levelBreakdown,
    worldFunnel,
  };
}

export function buildAdventureAnalyticsCsv(filters: AdventureAnalyticsFilter = {}): string {
  const data = getAdventureDashboardAndAnalytics(filters);
  const headers = [
    'Level ID',
    'World',
    'Level #',
    'Title',
    'Difficulty',
    'AI Mode',
    'Completions',
    'Attempts',
    'Wins',
    'Draws',
    'Losses',
    'Abandoned',
    'Avg Stars',
    'Avg Accuracy %',
    'Avg Duration Sec',
    'Hints Used',
    'Failure Rate %',
    'Completion Rate %',
  ];
  const lines = [headers.map(csvCellSafe).join(',')];
  for (const row of data.levelBreakdown) {
    lines.push(
      [
        row.levelId,
        row.worldTitle,
        row.levelNumber,
        row.title,
        row.difficultyRank,
        row.aiDifficulty,
        row.completions,
        row.attempts,
        row.wins,
        row.draws,
        row.losses,
        row.abandoned,
        row.avgStars,
        row.avgAccuracy,
        row.avgDurationSec,
        row.hintsUsedTotal,
        row.failureRatePct,
        row.completionRatePct,
      ]
        .map(csvCellSafe)
        .join(',')
    );
  }
  return lines.join('\n');
}

// ── Star & Reward Simulator ───────────────────────────────────────────────────

export function simulateAdventureScoring(input: {
  levelId?: string;
  accuracy: number;
  hintsUsed: number;
  movesTaken: number;
  elapsedSec: number;
  mistakesCount: number;
  isFirstCompletion: boolean;
  prevBestStars: number;
  worldId?: string;
}) {
  const globalCfg = getGlobalAdventureSettings();
  const lvl = input.levelId
    ? listWorldLevelsAdmin().find((l) => l.id === input.levelId)
    : undefined;

  const rules = lvl?.starRulesOverride?.enabled ? lvl.starRulesOverride : {
    enabled: true,
    ...globalCfg.defaultStarRules,
    maxMovesForThreeStar: null,
    timeLimitBonusSec: null,
    mistakeAllowance: lvl?.mistakeAllowance ?? 3,
    bonusObjectiveText: '',
  };

  let starsEarned = 1;
  const meets3Moves = !rules.maxMovesForThreeStar || input.movesTaken <= rules.maxMovesForThreeStar;
  const meets3Mistakes = input.mistakesCount <= (rules.mistakeAllowance ?? 3);

  if (
    input.hintsUsed <= rules.threeStarMaxHints &&
    input.accuracy >= rules.threeStarMinAccuracy &&
    meets3Moves &&
    meets3Mistakes
  ) {
    starsEarned = 3;
  } else if (
    input.hintsUsed <= rules.twoStarMaxHints &&
    input.accuracy >= rules.twoStarMinAccuracy
  ) {
    starsEarned = 2;
  }

  const baseXp = lvl?.xpReward ?? 35;
  const basePts = lvl?.pointsReward ?? 15;
  const mults = getActiveAdventureMultipliers(input.worldId || lvl?.worldId);

  let rawXp = 0;
  let rawPts = 0;
  if (input.isFirstCompletion) {
    rawXp += baseXp;
    rawPts += basePts;
  }
  if (starsEarned === 3 && input.prevBestStars < 3) {
    rawXp += 20;
    rawPts += 10;
  }
  if (rules.timeLimitBonusSec && input.elapsedSec > 0 && input.elapsedSec <= rules.timeLimitBonusSec) {
    rawXp += 15;
    rawPts += 10;
  }

  return {
    starsEarned,
    xpMultiplierApplied: mults.xpMultiplier,
    pointsMultiplierApplied: mults.pointsMultiplier,
    xpAwarded: Math.round(rawXp * mults.xpMultiplier),
    pointsAwarded: Math.round(rawPts * mults.pointsMultiplier),
    rulesUsed: rules,
    activeEventTitles: mults.activeEvents.map((e) => e.title),
  };
}

// ── Progress Snapshots & Player Inspection ────────────────────────────────────

export function createAdventurePlayerSnapshot(userId: string, actorName: string, reason: string): string {
  const progress = queryAll<Record<string, unknown>>('SELECT level_id, world_id, stars, score, hints_used, moves_taken, created_at, updated_at FROM adventure_progress WHERE user_id = ?', [userId]);
  const activeGames = queryAll<Record<string, unknown>>('SELECT * FROM adventure_active_games WHERE user_id = ?', [userId]);
  const worldOverrides = queryAll<Record<string, unknown>>(
    'SELECT * FROM adventure_world_access_overrides WHERE user_id = ?',
    [userId]
  );
  const levelOverrides = queryAll<Record<string, unknown>>(
    'SELECT * FROM adventure_level_access_overrides WHERE user_id = ?',
    [userId]
  );

  const id = makeId('apsnap');
  runSql(
    `INSERT INTO adventure_progress_snapshots (id, user_id, actor_name, reason, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      actorName,
      reason.slice(0, 160),
      JSON.stringify({ progress, activeGames, worldOverrides, levelOverrides }),
      new Date().toISOString(),
    ]
  );
  return id;
}

export function restoreAdventurePlayerSnapshot(snapshotId: string, actorName: string): { userId: string; restoredRows: number } {
  const snap = queryOne<{ user_id: string; payload_json: string }>(
    'SELECT user_id, payload_json FROM adventure_progress_snapshots WHERE id = ?',
    [snapshotId]
  );
  if (!snap) throw new Error('Snapshot not found');

  const payload = safeJsonParse<{
    progress: Array<Record<string, unknown>>;
    activeGames: Array<Record<string, unknown>>;
    worldOverrides: Array<Record<string, unknown>>;
    levelOverrides: Array<Record<string, unknown>>;
  }>(snap.payload_json, { progress: [], activeGames: [], worldOverrides: [], levelOverrides: [] });

  let restoredRows = 0;
  runTransaction(() => {
    // Back up current state before restoring
    createAdventurePlayerSnapshot(snap.user_id, actorName, `Auto-backup before restoring ${snapshotId}`);

    runSql('DELETE FROM adventure_progress WHERE user_id = ?', [snap.user_id]);
    runSql('DELETE FROM adventure_active_games WHERE user_id = ?', [snap.user_id]);
    runSql('DELETE FROM adventure_world_access_overrides WHERE user_id = ?', [snap.user_id]);
    runSql('DELETE FROM adventure_level_access_overrides WHERE user_id = ?', [snap.user_id]);

    for (const p of payload.progress || []) {
      runSql(
        `INSERT INTO adventure_progress (id, user_id, world_id, level_id, stars, score, hints_used, moves_taken, completed_at, duration_sec, attempts_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(p.id),
          String(p.user_id),
          String(p.world_id),
          String(p.level_id),
          Number(p.stars || 0),
          Number(p.score || 0),
          Number(p.hints_used || 0),
          Number(p.moves_taken || 0),
          String(p.completed_at || new Date().toISOString()),
          Number(p.duration_sec || 0),
          Number(p.attempts_count || 1),
        ]
      );
      restoredRows++;
    }
    for (const g of payload.activeGames || []) {
      runSql(
        `INSERT INTO adventure_active_games (user_id, level_id, world_id, fen, moves_json, eval_history_json, hints_used, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          String(g.user_id),
          String(g.level_id),
          String(g.world_id),
          String(g.fen),
          String(g.moves_json || '[]'),
          String(g.eval_history_json || '[]'),
          Number(g.hints_used || 0),
          String(g.updated_at || new Date().toISOString()),
        ]
      );
    }
    for (const ov of payload.worldOverrides || []) {
      runSql(
        `INSERT INTO adventure_world_access_overrides (user_id, world_id, access_mode, updated_at)
         VALUES (?, ?, ?, ?)`,
        [String(ov.user_id), String(ov.world_id), String(ov.access_mode), String(ov.updated_at || new Date().toISOString())]
      );
    }
    for (const lo of payload.levelOverrides || []) {
      runSql(
        `INSERT INTO adventure_level_access_overrides (user_id, level_id, access_mode, updated_at)
         VALUES (?, ?, ?, ?)`,
        [String(lo.user_id), String(lo.level_id), String(lo.access_mode), String(lo.updated_at || new Date().toISOString())]
      );
    }
  });

  writeAuditLog('admin', actorName, 'adventure.player_snapshot_restored', snap.user_id, `Restored snapshot ${snapshotId}`);
  return { userId: snap.user_id, restoredRows };
}

export function createConfigSnapshot(label: string, actorName: string): AdventureConfigSnapshot {
  const id = makeId('acsnap');
  const now = new Date().toISOString();
  const payload = {
    phase3Config: getSetting('phase3_config', {}),
    worlds: queryAll('SELECT * FROM adventure_worlds ORDER BY sort_order ASC'),
    levels: queryAll('SELECT * FROM adventure_levels ORDER BY world_id ASC, sort_order ASC'),
    achievements: queryAll('SELECT * FROM adventure_custom_achievements'),
    events: queryAll('SELECT * FROM adventure_events'),
    notifications: queryAll('SELECT * FROM adventure_notifications'),
  };
  runSql(
    'INSERT INTO adventure_config_snapshots (id, label, actor_name, payload_json, created_at) VALUES (?, ?, ?, ?, ?)',
    [id, label.slice(0, 120), actorName, JSON.stringify(payload), now]
  );
  return { id, label, actorName, createdAt: now };
}

export function restoreConfigSnapshot(snapshotId: string, actorName: string): { restored: boolean } {
  const snap = queryOne<{ label: string; payload_json: string }>(
    'SELECT label, payload_json FROM adventure_config_snapshots WHERE id = ?',
    [snapshotId]
  );
  if (!snap) throw new Error('Config snapshot not found');
  const payload = safeJsonParse<{ phase3Config?: Record<string, unknown> }>(snap.payload_json, {});
  createConfigSnapshot(`Auto-backup before rollback to "${snap.label}"`, actorName);
  if (payload.phase3Config) {
    setSetting('phase3_config', payload.phase3Config);
  }
  writeAuditLog('admin', actorName, 'adventure.config_rollback', snapshotId, `Restored config snapshot "${snap.label}"`);
  return { restored: true };
}

export function searchAdventureAdmin(q: string) {
  const term = q.trim().toLowerCase();
  if (!term) return { results: [] };

  const results: Array<{ kind: string; id: string; title: string; subtitle: string; section: string }> = [];

  for (const w of listAllWorldsAdmin()) {
    if (w.title.toLowerCase().includes(term) || w.subtitle.toLowerCase().includes(term)) {
      results.push({ kind: 'world', id: w.id, title: w.title, subtitle: `World ${w.worldNumber} · ${w.levelsCount} levels`, section: 'worlds' });
    }
  }
  for (const l of listWorldLevelsAdmin()) {
    if (l.title.toLowerCase().includes(term) || l.concept.toLowerCase().includes(term) || l.id.toLowerCase().includes(term)) {
      results.push({ kind: 'level', id: l.id, title: l.title, subtitle: `${l.worldId} · Level ${l.levelNumber}`, section: 'levels' });
    }
  }
  const tpls = queryAll<{ id: string; name: string; category: string }>('SELECT id, name, category FROM adventure_challenge_templates');
  for (const t of tpls) {
    if (t.name.toLowerCase().includes(term) || t.category.toLowerCase().includes(term)) {
      results.push({ kind: 'template', id: t.id, title: t.name, subtitle: `Template · ${t.category}`, section: 'levels' });
    }
  }
  const achs = queryAll<{ id: string; title: string; condition_type: string }>('SELECT id, title, condition_type FROM adventure_custom_achievements');
  for (const a of achs) {
    if (a.title.toLowerCase().includes(term)) {
      results.push({ kind: 'achievement', id: a.id, title: a.title, subtitle: `Achievement · ${a.condition_type}`, section: 'rewards' });
    }
  }
  const evs = queryAll<{ id: string; title: string; event_type: string }>('SELECT id, title, event_type FROM adventure_events');
  for (const e of evs) {
    if (e.title.toLowerCase().includes(term)) {
      results.push({ kind: 'event', id: e.id, title: e.title, subtitle: `Event · ${e.event_type}`, section: 'events' });
    }
  }
  const users = queryAll<{ id: string; name: string; email: string }>(
    'SELECT id, name, email FROM academy_users WHERE LOWER(name) LIKE ? OR LOWER(email) LIKE ? LIMIT 10',
    [`%${term}%`, `%${term}%`]
  );
  for (const u of users) {
    results.push({ kind: 'player', id: u.id, title: u.name, subtitle: u.email, section: 'players' });
  }

  return { results: results.slice(0, 25) };
}
