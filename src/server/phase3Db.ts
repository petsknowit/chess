import { Chess } from 'chess.js';
import { getSetting, queryAll, queryOne, runSql, setSetting } from './chessDb.ts';
import {
  ENDGAME_DEFAULT_STAR_RULES,
  ENDGAME_LEVELS_SEED,
  ENDGAME_TITLE_ITEM,
  ENDGAME_WORLD_ID,
  SOVEREIGN_GAUNTLET_LEVELS_SEED,
  SOVEREIGN_GAUNTLET_WORLD_ID,
  SOVEREIGN_TITLE_ITEM,
} from './endgameWorldData.ts';
import type {
  AcademyUser,
  AdventureLearningContent,
  AdventureStarRulesOverride,
  AdventureSubChallenge,
  AdventureWorldVisualConfig,
  EndgameAiDifficulty,
  EndgameBriefing,
  EndgameDifficultyRank,
  EndgamePostGameNotes,
  EndgameStarRules,
  SovereignAnalysisAccessInfo,
  SovereignAnalysisConfig,
} from '../chess/types.ts';
import {
  DEFAULT_WORLD_VISUAL_CONFIG,
  getActiveAdventureMultipliers,
  initAdventureControlDb,
} from './adventureControlDb.ts';

export type CustomizationType = 'avatar' | 'frame' | 'title' | 'theme_preset' | 'piece_style' | 'sound';
export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type UnlockType = 'free' | 'points' | 'stars' | 'xp' | 'achievement' | 'adventure' | 'pro';

export interface CustomizationItem {
  id: string;
  type: CustomizationType;
  name: string;
  description: string;
  rarity: ItemRarity;
  category: string;
  iconOrImage: string;
  pointsCost: number;
  isPremium: boolean;
  unlockType: UnlockType;
  unlockThreshold: number;
  isActive: boolean;
  sortOrder: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface UserProfileCustomization {
  userId: string;
  avatarId: string;
  frameId: string;
  titleId: string;
  boardTheme: string;
  pieceStyle: string;
  soundEffect: string;
  updatedAt: string;
}

export interface AdventureWorld {
  id: string;
  worldNumber: number;
  title: string;
  subtitle: string;
  description: string;
  themeColor: string;
  bannerImage: string;
  requiredStars: number;
  isPremium: boolean;
  isPublished: boolean;
  sortOrder: number;
  icon?: string;
  difficultyLevel?: string;
  recommendedSkill?: string;
  introTitle?: string;
  introBody?: string;
  introImage?: string;
  completionRewardXp?: number;
  completionRewardPoints?: number;
  unlockType?: string;
  pointsCost?: number;
  requiredXp?: number;
  requiredAchievementId?: string | null;
  prereqWorldId?: string | null;
  isSecret?: boolean;
  isActive?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  visualConfig?: AdventureWorldVisualConfig;
  levelsCount?: number;
  userStars?: number;
  userCompletedCount?: number;
  isUnlocked?: boolean;
  accessOverride?: 'grant' | 'revoke' | null;
}

export interface AdventureLevel {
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
  acceptableLines?: string[][];
  hints: string[];
  explanation: string;
  xpReward: number;
  pointsReward: number;
  unlockItemId?: string | null;
  sortOrder: number;
  playMode?: 'puzzle' | 'ai_game';
  levelType?: string;
  difficultyRank?: EndgameDifficultyRank | '';
  difficultyTier?: string;
  aiDifficulty?: EndgameAiDifficulty | '';
  aiStyle?: string;
  aiDepthOverride?: number;
  aiThinkMs?: number;
  objectiveType?: 'win' | 'defend';
  timeLimitSec?: number;
  moveLimit?: number;
  mistakeAllowance?: number;
  isPublished?: boolean;
  isHidden?: boolean;
  isBonus?: boolean;
  completionMessage?: string;
  tutorialText?: string;
  briefing?: EndgameBriefing | null;
  postgame?: EndgamePostGameNotes | null;
  starRulesOverride?: AdventureStarRulesOverride;
  unlockConditions?: { requiredLevelIds: string[]; requiredStars: number; manualOnly: boolean };
  subChallenges?: AdventureSubChallenge[];
  learningContent?: AdventureLearningContent;
  accessOverride?: 'grant' | 'revoke' | null;
  userStars?: number;
  userScore?: number;
  userCompleted?: boolean;
}

export interface Phase3Config {
  adventureModeEnabled: boolean;
  customizationEnabled: boolean;
  freeWorldsLimit: number;
  starsPerWorldUnlock: number[];
  levelCompletionXpBonus: number;
  levelCompletionPointsBonus: number;
  threeStarBonusXp: number;
  threeStarBonusPoints: number;
  endgameWorldEnabled: boolean;
  endgameWorldRequiredStars: number;
  endgameStarRules: EndgameStarRules;
  sovereignAnalysis: SovereignAnalysisConfig;
}

export const DEFAULT_SOVEREIGN_ANALYSIS_CONFIG: SovereignAnalysisConfig = {
  enabled: true,
  analysisDepth: 2,
  engineStrength: 'master',
  recommendedMovesCount: 3,
  freeDailyLimit: 5,
  unlimitedForPro: true,
  premiumDailyLimit: 50,
  freeFeatures: {
    moveByMove: true,
    positionInsights: true,
    recommendedMoves: true,
    keyMoments: true,
    teachMe: true,
  },
  premiumFeatures: {
    moveByMove: true,
    positionInsights: true,
    recommendedMoves: true,
    keyMoments: true,
    teachMe: true,
  },
};

export const DEFAULT_PHASE3_CONFIG: Phase3Config = {
  adventureModeEnabled: true,
  customizationEnabled: true,
  freeWorldsLimit: 3, // Worlds 1, 2, 3 free; 4, 5, 6 require Pro or special stars
  starsPerWorldUnlock: [0, 8, 18, 28, 38, 50],
  levelCompletionXpBonus: 35,
  levelCompletionPointsBonus: 15,
  threeStarBonusXp: 20,
  threeStarBonusPoints: 10,
  endgameWorldEnabled: true,
  endgameWorldRequiredStars: 25,
  endgameStarRules: { ...ENDGAME_DEFAULT_STAR_RULES },
  sovereignAnalysis: { ...DEFAULT_SOVEREIGN_ANALYSIS_CONFIG },
};

export function getPhase3Config(): Phase3Config {
  const saved = getSetting<Partial<Phase3Config>>('phase3_config', {});
  const savedAnalysis: Partial<SovereignAnalysisConfig> = saved.sovereignAnalysis || {};
  return {
    ...DEFAULT_PHASE3_CONFIG,
    ...saved,
    endgameStarRules: {
      ...ENDGAME_DEFAULT_STAR_RULES,
      ...(saved.endgameStarRules || {}),
    },
    sovereignAnalysis: {
      ...DEFAULT_SOVEREIGN_ANALYSIS_CONFIG,
      ...savedAnalysis,
      freeFeatures: {
        ...DEFAULT_SOVEREIGN_ANALYSIS_CONFIG.freeFeatures,
        ...(savedAnalysis.freeFeatures || {}),
      },
      premiumFeatures: {
        ...DEFAULT_SOVEREIGN_ANALYSIS_CONFIG.premiumFeatures,
        ...(savedAnalysis.premiumFeatures || {}),
      },
    },
  };
}

export function savePhase3Config(next: Phase3Config): void {
  setSetting('phase3_config', next);
}

// ── Database Initialization ────────────────────────────────────────────────────

export function initPhase3Db(): void {
  runSql(`
    CREATE TABLE IF NOT EXISTS customization_items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      rarity TEXT NOT NULL DEFAULT 'common',
      category TEXT NOT NULL DEFAULT 'general',
      icon_or_image TEXT NOT NULL,
      points_cost INTEGER NOT NULL DEFAULT 0,
      is_premium INTEGER NOT NULL DEFAULT 0,
      unlock_type TEXT NOT NULL DEFAULT 'free',
      unlock_threshold INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_custom_items_type ON customization_items(type, is_active, sort_order)');

  runSql(`
    CREATE TABLE IF NOT EXISTS user_unlocked_customizations (
      user_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      unlocked_via TEXT NOT NULL DEFAULT 'starter',
      unlocked_at TEXT NOT NULL,
      PRIMARY KEY (user_id, item_id)
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_user_unlocked_cust ON user_unlocked_customizations(user_id)');

  runSql(`
    CREATE TABLE IF NOT EXISTS user_profile_customizations (
      user_id TEXT PRIMARY KEY,
      avatar_id TEXT NOT NULL DEFAULT 'avatar_pawn_scout',
      frame_id TEXT NOT NULL DEFAULT 'frame_wood',
      title_id TEXT NOT NULL DEFAULT 'title_pawn_pioneer',
      board_theme TEXT NOT NULL DEFAULT 'cartoon_candy',
      piece_style TEXT NOT NULL DEFAULT 'cartoon',
      sound_effect TEXT NOT NULL DEFAULT 'cartoon_pop',
      updated_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_worlds (
      id TEXT PRIMARY KEY,
      world_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      theme_color TEXT NOT NULL DEFAULT '#10B981',
      banner_image TEXT NOT NULL DEFAULT '',
      required_stars INTEGER NOT NULL DEFAULT 0,
      is_premium INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_worlds_sort ON adventure_worlds(sort_order)');

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_levels (
      id TEXT PRIMARY KEY,
      world_id TEXT NOT NULL,
      level_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      concept TEXT NOT NULL,
      lore TEXT NOT NULL,
      learning_objective TEXT NOT NULL,
      fen_start TEXT NOT NULL,
      player_color TEXT NOT NULL DEFAULT 'w',
      solution_moves_json TEXT NOT NULL DEFAULT '[]',
      acceptable_lines_json TEXT NOT NULL DEFAULT '[]',
      hints_json TEXT NOT NULL DEFAULT '[]',
      explanation TEXT NOT NULL,
      xp_reward INTEGER NOT NULL DEFAULT 35,
      points_reward INTEGER NOT NULL DEFAULT 15,
      unlock_item_id TEXT DEFAULT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_levels_world ON adventure_levels(world_id, sort_order)');

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      world_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      stars INTEGER NOT NULL DEFAULT 0,
      score INTEGER NOT NULL DEFAULT 0,
      hints_used INTEGER NOT NULL DEFAULT 0,
      moves_taken INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT NOT NULL,
      UNIQUE(user_id, level_id)
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_prog_user ON adventure_progress(user_id, world_id)');

  ensureAdventureLevelColumns();

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_world_access_overrides (
      user_id TEXT NOT NULL,
      world_id TEXT NOT NULL,
      access_mode TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, world_id)
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_active_games (
      user_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      world_id TEXT NOT NULL,
      fen TEXT NOT NULL,
      moves_json TEXT NOT NULL DEFAULT '[]',
      eval_history_json TEXT NOT NULL DEFAULT '[]',
      hints_used INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, level_id)
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_attempt_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      world_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      ai_difficulty TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL,
      stars INTEGER NOT NULL DEFAULT 0,
      accuracy INTEGER NOT NULL DEFAULT 0,
      hints_used INTEGER NOT NULL DEFAULT 0,
      moves_taken INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_attempts_world ON adventure_attempt_logs(world_id, level_id, created_at)');

  runSql(`
    CREATE TABLE IF NOT EXISTS sovereign_analysis_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      moves_analyzed INTEGER NOT NULL DEFAULT 0,
      depth_used INTEGER NOT NULL DEFAULT 2,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      tier TEXT NOT NULL DEFAULT 'free',
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_sov_analysis_user_day ON sovereign_analysis_logs(user_id, created_at)');

  seedPhase3Defaults();
  initAdventureControlDb();
}

function ensureAdventureLevelColumns(): void {
  const cols = queryAll<{ name: string }>('PRAGMA table_info(adventure_levels)');
  const existing = new Set(cols.map((c) => c.name));
  const additions: Array<[string, string]> = [
    ['play_mode', "TEXT NOT NULL DEFAULT 'puzzle'"],
    ['difficulty_rank', "TEXT NOT NULL DEFAULT ''"],
    ['ai_difficulty', "TEXT NOT NULL DEFAULT ''"],
    ['objective_type', "TEXT NOT NULL DEFAULT 'win'"],
    ['is_published', 'INTEGER NOT NULL DEFAULT 1'],
    ['briefing_json', "TEXT NOT NULL DEFAULT '{}'"],
    ['postgame_json', "TEXT NOT NULL DEFAULT '{}'"],
  ];
  for (const [col, def] of additions) {
    if (!existing.has(col)) {
      runSql(`ALTER TABLE adventure_levels ADD COLUMN ${col} ${def}`);
    }
  }
}

// ── Default Seed Data ──────────────────────────────────────────────────────────

function seedPhase3Defaults(): void {
  const existingItems = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM customization_items');
  if (!existingItems || existingItems.c === 0) {
    const now = new Date().toISOString();

    const items: Array<{
      id: string;
      type: CustomizationType;
      name: string;
      description: string;
      rarity: ItemRarity;
      category: string;
      iconOrImage: string;
      pointsCost: number;
      isPremium: boolean;
      unlockType: UnlockType;
      unlockThreshold: number;
      sortOrder: number;
    }> = [
      // ── Avatars (18) ──────────────────────────────────
      {
        id: 'avatar_pawn_scout',
        type: 'avatar',
        name: 'Pawn Scout',
        description: 'Eager novice warrior equipped with wooden armor and a trusty shield.',
        rarity: 'common',
        category: 'pieces',
        iconOrImage: '/src/assets/images/avatar_pawn_scout_1798515161456.jpg',
        pointsCost: 0,
        isPremium: false,
        unlockType: 'free',
        unlockThreshold: 0,
        sortOrder: 1,
      },
      {
        id: 'avatar_knight_valiant',
        type: 'avatar',
        name: 'Sir Gallant Knight',
        description: 'Brave blue-armored steed rider who leaps over obstacles and forks opponents.',
        rarity: 'rare',
        category: 'pieces',
        iconOrImage: '/src/assets/images/avatar_knight_valiant_1798515161903.jpg',
        pointsCost: 150,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 8,
        sortOrder: 2,
      },
      {
        id: 'avatar_rook_golem',
        type: 'avatar',
        name: 'Citadel Golem',
        description: 'Ancient fortress tower brought to life, master of open files and sieges.',
        rarity: 'rare',
        category: 'pieces',
        iconOrImage: '/src/assets/images/avatar_rook_golem_1798515162536.jpg',
        pointsCost: 200,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 18,
        sortOrder: 3,
      },
      {
        id: 'avatar_queen_regina',
        type: 'avatar',
        name: 'Queen Regina',
        description: 'Empress of the chessboard possessing unlimited diagonal and linear power.',
        rarity: 'legendary',
        category: 'pieces',
        iconOrImage: '/src/assets/images/avatar_queen_regina_1798515162122.jpg',
        pointsCost: 500,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 4,
      },
      {
        id: 'avatar_mystic_bishop',
        type: 'avatar',
        name: 'Mystic Bishop',
        description: 'Keeper of diagonal sanctuaries who pins opposing pieces from afar.',
        rarity: 'rare',
        category: 'pieces',
        iconOrImage: 'svg_bishop',
        pointsCost: 175,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 28,
        sortOrder: 5,
      },
      {
        id: 'avatar_king_zenith',
        type: 'avatar',
        name: 'King Zenith',
        description: 'Crowned sovereign and commander of all tactical maneuvers.',
        rarity: 'epic',
        category: 'pieces',
        iconOrImage: 'svg_king',
        pointsCost: 350,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 45,
        sortOrder: 6,
      },
      {
        id: 'avatar_tactics_fox',
        type: 'avatar',
        name: 'Clever Kitsune',
        description: 'Sharp-eyed tactician skilled in spotting hidden forks and skewers.',
        rarity: 'epic',
        category: 'animals',
        iconOrImage: 'svg_fox',
        pointsCost: 250,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 250,
        sortOrder: 7,
      },
      {
        id: 'avatar_wise_owl',
        type: 'avatar',
        name: 'Grandmaster Owl',
        description: 'Scholarly grandmaster who calculates five moves deep in every position.',
        rarity: 'epic',
        category: 'animals',
        iconOrImage: 'svg_owl',
        pointsCost: 280,
        isPremium: false,
        unlockType: 'xp',
        unlockThreshold: 500,
        sortOrder: 8,
      },
      {
        id: 'avatar_cyber_knight',
        type: 'avatar',
        name: 'Cybernetic Steed',
        description: 'Neon-infused mechanical knight powered by silicon algorithms.',
        rarity: 'legendary',
        category: 'mythic',
        iconOrImage: 'svg_cyber',
        pointsCost: 600,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 9,
      },
      {
        id: 'avatar_flame_dragon',
        type: 'avatar',
        name: 'Dragon Sicilian',
        description: 'Fierce winged beast representing fiery pawn storms and kingside attacks.',
        rarity: 'legendary',
        category: 'mythic',
        iconOrImage: 'svg_dragon',
        pointsCost: 650,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 650,
        sortOrder: 10,
      },
      {
        id: 'avatar_polar_bear',
        type: 'avatar',
        name: 'Blizzard King',
        description: 'Heavyweight guardian of cold, solid defensive structures.',
        rarity: 'common',
        category: 'animals',
        iconOrImage: 'svg_bear',
        pointsCost: 0,
        isPremium: false,
        unlockType: 'free',
        unlockThreshold: 0,
        sortOrder: 11,
      },
      {
        id: 'avatar_cosmic_star',
        type: 'avatar',
        name: 'Cosmic Tactician',
        description: 'Astral wanderer navigating infinite constellations of opening variations.',
        rarity: 'epic',
        category: 'mythic',
        iconOrImage: 'svg_star',
        pointsCost: 320,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 320,
        sortOrder: 12,
      },
      {
        id: 'avatar_golden_lion',
        type: 'avatar',
        name: 'Royal Lion',
        description: 'Noble predator ruling the center with dignity and fierce precision.',
        rarity: 'rare',
        category: 'animals',
        iconOrImage: 'svg_lion',
        pointsCost: 180,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 180,
        sortOrder: 13,
      },
      {
        id: 'avatar_clockwork_automaton',
        type: 'avatar',
        name: 'The Turk Reborn',
        description: 'Mechanical chess engine with brass gears and clockwork precision.',
        rarity: 'legendary',
        category: 'mythic',
        iconOrImage: 'svg_gear',
        pointsCost: 700,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 14,
      },
      {
        id: 'avatar_forest_sprite',
        type: 'avatar',
        name: 'Nimzo Sprite',
        description: 'Nimble forest spirit that binds enemy knights in subtle pins.',
        rarity: 'common',
        category: 'mythic',
        iconOrImage: 'svg_sprite',
        pointsCost: 0,
        isPremium: false,
        unlockType: 'free',
        unlockThreshold: 0,
        sortOrder: 15,
      },
      {
        id: 'avatar_samurai_ronin',
        type: 'avatar',
        name: 'Ronin Blade',
        description: 'Masterless warrior known for lightning counter-attacks and gambits.',
        rarity: 'epic',
        category: 'grandmasters',
        iconOrImage: 'svg_samurai',
        pointsCost: 380,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 380,
        sortOrder: 16,
      },
      {
        id: 'avatar_wizard_alchemist',
        type: 'avatar',
        name: 'Opening Alchemist',
        description: 'Mystic researcher concocting surprising opening novelties in deep lab sessions.',
        rarity: 'rare',
        category: 'grandmasters',
        iconOrImage: 'svg_alchemist',
        pointsCost: 220,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 220,
        sortOrder: 17,
      },
      {
        id: 'avatar_space_emperor',
        type: 'avatar',
        name: 'Cosmic Emperor',
        description: 'Supreme ruler of the galaxy, awarded to Space Chess champions.',
        rarity: 'legendary',
        category: 'mythic',
        iconOrImage: 'svg_space',
        pointsCost: 1000,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 90,
        sortOrder: 18,
      },
      {
        id: 'title_galactic_grandmaster',
        type: 'title',
        name: 'Galactic Grandmaster',
        description: 'Elite title for conquering both Chess Kingdoms and Space Chess.',
        rarity: 'legendary',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 1200,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 90,
        sortOrder: 13,
      },
      {
        id: 'avatar_champion_phoenix',
        type: 'avatar',
        name: 'Phoenix Resurgent',
        description: 'Legendary firebird rising from lost positions to clutch miracle swindles.',
        rarity: 'legendary',
        category: 'mythic',
        iconOrImage: 'svg_phoenix',
        pointsCost: 800,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 75,
        sortOrder: 18,
      },

      // ── Profile Frames (10) ──────────────────────────
      {
        id: 'frame_wood',
        type: 'frame',
        name: 'Wooden Boarder',
        description: 'Classic carved oak frame for all aspiring students.',
        rarity: 'common',
        category: 'classic',
        iconOrImage: 'frame_wood',
        pointsCost: 0,
        isPremium: false,
        unlockType: 'free',
        unlockThreshold: 0,
        sortOrder: 1,
      },
      {
        id: 'frame_bronze_knight',
        type: 'frame',
        name: 'Bronze Knight Crest',
        description: 'Sturdy bronze trim with engraved knight insignias.',
        rarity: 'rare',
        category: 'classic',
        iconOrImage: 'frame_bronze',
        pointsCost: 100,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 10,
        sortOrder: 2,
      },
      {
        id: 'frame_silver_rook',
        type: 'frame',
        name: 'Silver Rook Bastion',
        description: 'Polished silver ramparts that guard against back-rank tactics.',
        rarity: 'rare',
        category: 'classic',
        iconOrImage: 'frame_silver',
        pointsCost: 150,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 20,
        sortOrder: 3,
      },
      {
        id: 'frame_gold_crown',
        type: 'frame',
        name: 'Golden Regal Crown',
        description: 'Gleaming 24k gold border set with royal crests.',
        rarity: 'epic',
        category: 'classic',
        iconOrImage: 'frame_gold',
        pointsCost: 300,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 300,
        sortOrder: 4,
      },
      {
        id: 'frame_neon_arcade',
        type: 'frame',
        name: 'Neon Cyber Glow',
        description: 'Pulsing electric cyan and magenta outline for retro gamers.',
        rarity: 'epic',
        category: 'arcade',
        iconOrImage: 'frame_neon',
        pointsCost: 250,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 250,
        sortOrder: 5,
      },
      {
        id: 'frame_grandmaster_laurel',
        type: 'frame',
        name: 'Grandmaster Laurel',
        description: 'Golden laurel wreath honoring superior tactical wisdom.',
        rarity: 'legendary',
        category: 'classic',
        iconOrImage: 'frame_laurel',
        pointsCost: 500,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 6,
      },
      {
        id: 'frame_mystic_violet',
        type: 'frame',
        name: 'Mystic Amethyst',
        description: 'Deep violet aura shimmering with magical particles.',
        rarity: 'rare',
        category: 'arcade',
        iconOrImage: 'frame_amethyst',
        pointsCost: 180,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 180,
        sortOrder: 7,
      },
      {
        id: 'frame_emerald_forest',
        type: 'frame',
        name: 'Emerald Vine',
        description: 'Living emerald leafy boughs representing steady organic growth.',
        rarity: 'common',
        category: 'arcade',
        iconOrImage: 'frame_emerald',
        pointsCost: 80,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 80,
        sortOrder: 8,
      },
      {
        id: 'frame_diamond_glory',
        type: 'frame',
        name: 'Diamond Champion',
        description: 'Radiant multifaceted diamond prism with brilliant refractive shine.',
        rarity: 'legendary',
        category: 'classic',
        iconOrImage: 'frame_diamond',
        pointsCost: 600,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 9,
      },
      {
        id: 'frame_flame_aura',
        type: 'frame',
        name: 'Inferno Aura',
        description: 'Crackling flame border for players with relentless aggressive drive.',
        rarity: 'epic',
        category: 'arcade',
        iconOrImage: 'frame_flame',
        pointsCost: 350,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 50,
        sortOrder: 10,
      },

      // ── Chess Titles (12) ────────────────────────────
      {
        id: 'title_pawn_pioneer',
        type: 'title',
        name: 'Pawn Pioneer',
        description: 'Taking the first brave steps on the 64 squares.',
        rarity: 'common',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 0,
        isPremium: false,
        unlockType: 'free',
        unlockThreshold: 0,
        sortOrder: 1,
      },
      {
        id: 'title_tactics_apprentice',
        type: 'title',
        name: 'Tactics Apprentice',
        description: 'Always looking for pins, forks, and double attacks.',
        rarity: 'common',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 50,
        isPremium: false,
        unlockType: 'xp',
        unlockThreshold: 150,
        sortOrder: 2,
      },
      {
        id: 'title_knight_rider',
        type: 'title',
        name: 'Knight Rider',
        description: 'Master of octagonal knight hops and unexpected royal forks.',
        rarity: 'rare',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 100,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 10,
        sortOrder: 3,
      },
      {
        id: 'title_castle_defender',
        type: 'title',
        name: 'Castle Defender',
        description: 'Impenetrable guardian of king safety and fortress endgames.',
        rarity: 'rare',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 120,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 20,
        sortOrder: 4,
      },
      {
        id: 'title_bishop_of_light',
        type: 'title',
        name: 'Bishop of Light',
        description: 'Striking across long light and dark complex diagonals.',
        rarity: 'rare',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 140,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 30,
        sortOrder: 5,
      },
      {
        id: 'title_queens_strategist',
        type: 'title',
        name: "Queen's Strategist",
        description: 'Orchestrating devastating multi-piece queen assaults.',
        rarity: 'epic',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 250,
        isPremium: false,
        unlockType: 'adventure',
        unlockThreshold: 40,
        sortOrder: 6,
      },
      {
        id: 'title_tactical_wizard',
        type: 'title',
        name: 'Tactical Wizard',
        description: 'Conjuring surprising combinations and queen sacrifices.',
        rarity: 'epic',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 300,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 300,
        sortOrder: 7,
      },
      {
        id: 'title_endgame_virtuoso',
        type: 'title',
        name: 'Endgame Virtuoso',
        description: 'Converting micro-advantages into clean theoretical victories.',
        rarity: 'epic',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 350,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 55,
        sortOrder: 8,
      },
      {
        id: 'title_adventure_conqueror',
        type: 'title',
        name: 'Adventure Conqueror',
        description: 'Triumphant traveler of all six chess fantasy worlds.',
        rarity: 'legendary',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 500,
        isPremium: false,
        unlockType: 'stars',
        unlockThreshold: 75,
        sortOrder: 9,
      },
      {
        id: 'title_speed_demon',
        type: 'title',
        name: 'Speed Demon',
        description: 'Making decisive, accurate moves in the blink of an eye.',
        rarity: 'rare',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 160,
        isPremium: false,
        unlockType: 'points',
        unlockThreshold: 160,
        sortOrder: 10,
      },
      {
        id: 'title_grandmaster_prodigy',
        type: 'title',
        name: 'Grandmaster Prodigy',
        description: 'Elite student demonstrating master-class positional understanding.',
        rarity: 'legendary',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 600,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 11,
      },
      {
        id: 'title_king_of_the_board',
        type: 'title',
        name: 'King of the Board',
        description: 'Supreme chess sovereign respected across all platforms.',
        rarity: 'legendary',
        category: 'titles',
        iconOrImage: 'title_icon',
        pointsCost: 750,
        isPremium: true,
        unlockType: 'pro',
        unlockThreshold: 0,
        sortOrder: 12,
      },
    ];

    for (const item of items) {
      runSql(
        `INSERT INTO customization_items (
          id, type, name, description, rarity, category, icon_or_image, points_cost, is_premium, unlock_type, unlock_threshold, is_active, sort_order, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '{}', ?)`,
        [
          item.id,
          item.type,
          item.name,
          item.description,
          item.rarity,
          item.category,
          item.iconOrImage,
          item.pointsCost,
          item.isPremium ? 1 : 0,
          item.unlockType,
          item.unlockThreshold,
          item.sortOrder,
          now,
        ]
      );
    }
  }

  // ── Seed Adventure Worlds & Levels ────────────────────────
  const existingWorlds = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_worlds');
  if (!existingWorlds || existingWorlds.c === 0) {
    const now = new Date().toISOString();

    const worlds: Array<{
      id: string;
      worldNumber: number;
      title: string;
      subtitle: string;
      description: string;
      themeColor: string;
      requiredStars: number;
      isPremium: boolean;
      levels: Array<{
        id: string;
        levelNumber: number;
        title: string;
        concept: string;
        lore: string;
        learningObjective: string;
        fenStart: string;
        playerColor: 'w' | 'b';
        solutionMoves: string[];
        hints: string[];
        explanation: string;
        xpReward: number;
        pointsReward: number;
        unlockItemId?: string;
      }>;
    }> = [
      // ── WORLD 1: Pawn Village ─────────────────────────
      {
        id: 'world_pawn_village',
        worldNumber: 1,
        title: 'Pawn Village',
        subtitle: 'Foundations & Pawn March',
        description: 'Begin your journey in the tranquil village where every grandmaster starts. Learn pawn advances, captures, and the glory of promotion.',
        themeColor: '#10B981', // Emerald green
        requiredStars: 0,
        isPremium: false,
        levels: [
          {
            id: 'w1_l1_first_step',
            levelNumber: 1,
            title: 'First Step Forward',
            concept: 'Pawn Double-Step',
            lore: 'Elder Pierre welcomes you to Pawn Village. Every pawn can take a bold two-square leap on its first move!',
            learningObjective: 'Advance your e-pawn two squares to stake an immediate claim on the board center.',
            fenStart: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
            playerColor: 'w',
            solutionMoves: ['e4'],
            hints: ['Look at the pawn in front of your King on e2.', 'Click e2 then click e4 to jump two squares!'],
            explanation: '1. e4 takes control of key central squares (d5 and f5) and opens diagonal highways for your Queen and Bishop.',
            xpReward: 30,
            pointsReward: 15,
          },
          {
            id: 'w1_l2_diagonal_capture',
            levelNumber: 2,
            title: 'The Diagonal Strike',
            concept: 'Pawn Capturing',
            lore: 'Pawns march straight, but strike diagonally! An enemy pawn has wandered into your crosshairs.',
            learningObjective: 'Capture Black’s unprotected d5 pawn with your e4 pawn.',
            fenStart: 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
            playerColor: 'w',
            solutionMoves: ['exd5'],
            hints: ['Pawns capture one square forward diagonally.', 'Move your e4 pawn to d5 to take the black pawn.'],
            explanation: 'exd5 captures the enemy pawn and maintains a central pawn structure for White.',
            xpReward: 30,
            pointsReward: 15,
          },
          {
            id: 'w1_l3_center_control',
            levelNumber: 3,
            title: 'The Royal Pawn Center',
            concept: 'Dual Pawn Center',
            lore: 'Two pawns side by side form a mighty wall. Occupy both central files!',
            learningObjective: 'Push your d-pawn to d4 to establish the ideal two-pawn center.',
            fenStart: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
            playerColor: 'w',
            solutionMoves: ['d4'],
            hints: ['Strike at the center immediately.', 'Push d2-d4 to challenge Black’s e5 pawn.'],
            explanation: 'Establishing pawns on e4 and d4 controls the four critical central squares and cramps Black’s pieces.',
            xpReward: 35,
            pointsReward: 15,
          },
          {
            id: 'w1_l4_pawn_breakthrough',
            levelNumber: 4,
            title: 'The Breakthrough',
            concept: 'Passed Pawn Creation',
            lore: 'A passed pawn has no opposing pawns in its way. Push forward to victory!',
            learningObjective: 'Push your b6 pawn forward to b7 to prepare an unstoppable promotion.',
            fenStart: '8/8/1P6/8/8/k7/8/K7 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['b7'],
            hints: ['Your pawn is only two steps away from becoming a Queen!', 'Push b6 to b7.'],
            explanation: 'b7 is unstoppable; on the next move, your pawn safely promotes on b8.',
            xpReward: 35,
            pointsReward: 15,
          },
          {
            id: 'w1_l5_village_promotion',
            levelNumber: 5,
            title: 'Coronation in the Village',
            concept: 'Pawn Promotion',
            lore: 'The ultimate dream of every pawn: reach the 8th rank and transform into a mighty Queen!',
            learningObjective: 'Promote your e7 pawn to a Queen on e8 to deliver checkmate!',
            fenStart: 'k7/pp2P3/8/8/8/8/8/4K3 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['e8=Q#'],
            hints: ['Push e7 to e8 and choose the Queen from the promotion menu.', 'With Black’s King trapped on a8 behind its pawns, e8=Q# delivers instant checkmate!'],
            explanation: '1. e8=Q# promotes the brave pawn and delivers an immediate coronation checkmate!',
            xpReward: 50,
            pointsReward: 25,
            unlockItemId: 'avatar_pawn_scout',
          },
        ],
      },

      // ── WORLD 2: Knight's Forest ──────────────────────
      {
        id: 'world_knights_forest',
        worldNumber: 2,
        title: "Knight's Forest",
        subtitle: 'The L-Shape & Royal Forks',
        description: 'Venture into the ancient enchanted woods where noble steeds leap through the thickest canopy and execute deadly forks.',
        themeColor: '#0EA5E9', // Sky blue
        requiredStars: 8,
        isPremium: false,
        levels: [
          {
            id: 'w2_l1_knight_leap',
            levelNumber: 1,
            title: 'The L-Shape Leap',
            concept: 'Knight Movement & Obstacle Jumping',
            lore: 'Sir Gallant shows you the secret of the steed: knights are the only pieces that can jump over friends and foes!',
            learningObjective: 'Hop your knight from g1 to f3 to develop and attack the center.',
            fenStart: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
            playerColor: 'w',
            solutionMoves: ['Nf3'],
            hints: ['The knight moves 2 squares forward and 1 square sideways.', 'Move your king’s knight to f3.'],
            explanation: 'Nf3 develops a minor piece toward the center while immediately threatening Black’s undefended e5 pawn.',
            xpReward: 35,
            pointsReward: 15,
          },
          {
            id: 'w2_l2_royal_fork',
            levelNumber: 2,
            title: 'The Royal Fork',
            concept: 'Knight Fork Attack',
            lore: 'A single knight can strike multiple royal targets at the exact same moment. Black left their King, Queen, and Rook aligned!',
            learningObjective: 'Play the devastating knight fork Nc7+ to attack the King, Queen, and Rook.',
            fenStart: 'r3k2r/pp1b1ppp/2n1q3/3N4/8/8/PPPP1PPP/R1BQ1RK1 w kq - 0 9',
            playerColor: 'w',
            solutionMoves: ['Nc7+'],
            hints: ['Look at your centralized knight on d5.', 'Jump to c7 with check, forking the King on e8, Queen on e6, and Rook on a8!'],
            explanation: '1. Nc7+ is a crushing royal fork, attacking Black’s King, Queen, and Rook simultaneously.',
            xpReward: 35,
            pointsReward: 15,
          },
          {
            id: 'w2_l3_fork_king_rook',
            levelNumber: 3,
            title: 'The Fork on c7',
            concept: 'Forking King & Rook',
            lore: 'The square c7 is Black’s greatest vulnerability. Jump in and claim their heavy artillery!',
            learningObjective: 'Jump to c7 with check, attacking both the King on e8 and the Rook on a8.',
            fenStart: 'r3k2r/pppb1ppp/2n5/3Np3/8/8/PPPP1PPP/R1B1KB1R w KQkq - 0 9',
            playerColor: 'w',
            solutionMoves: ['Nxc7+'],
            hints: ['Look at White’s knight on d5.', 'Jump to c7 with check!'],
            explanation: '1. Nxc7+ forks King on e8 and Rook on a8. After the King moves, White captures the corner rook!',
            xpReward: 40,
            pointsReward: 18,
          },
          {
            id: 'w2_l4_outpost_dominance',
            levelNumber: 4,
            title: 'The Forest Outpost',
            concept: 'Knight Outpost',
            lore: 'A knight anchored on a protected central square becomes as powerful as a rook!',
            learningObjective: 'Pin Black’s f6 knight to the Queen with Bg5 so it can no longer contest the center.',
            fenStart: 'r1bqk2r/ppp2ppp/2n1pn2/3p4/3P4/2N2N2/PPP1PPPP/R1BQKB1R w KQkq - 0 5',
            playerColor: 'w',
            solutionMoves: ['Bg5'],
            hints: ['Pin the enemy knight on f6 before leaping to d5.', 'Move your dark-square bishop to g5.'],
            explanation: 'Bg5 pins the defender of d5, clearing the way for complete knight dominance in the forest.',
            xpReward: 40,
            pointsReward: 18,
          },
          {
            id: 'w2_l5_forest_duel',
            levelNumber: 5,
            title: 'Smothered Checkmate',
            concept: 'Smothered Mate',
            lore: 'The ultimate knight masterpiece: when an enemy King is completely trapped by its own loyal soldiers!',
            learningObjective: 'Deliver the legendary smothered checkmate with your knight on f7!',
            fenStart: '6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Nf7#'],
            hints: ['Black’s King on h8 is boxed in by its own rook and pawns.', 'Jump from e5 to f7 for checkmate!'],
            explanation: '1. Nf7# delivers the classic smothered checkmate—finishing the forest trials!',
            xpReward: 50,
            pointsReward: 25,
            unlockItemId: 'avatar_knight_valiant',
          },
        ],
      },

      // ── WORLD 3: Rook Fortress ────────────────────────
      {
        id: 'world_rook_fortress',
        worldNumber: 3,
        title: 'Rook Fortress',
        subtitle: 'Open Files & Back-Rank Siege',
        description: 'Scale the stone ramparts of Citadel Bastion. Commanded by Citadel Golem, master open files, 7th-rank infiltration, and back-rank checkmates.',
        themeColor: '#6366F1', // Indigo
        requiredStars: 18,
        isPremium: false,
        levels: [
          {
            id: 'w3_l1_open_file',
            levelNumber: 1,
            title: 'Seizing the Open File',
            concept: 'Rook on Open File',
            lore: 'Rooks love highways free of pawns. Seize the open d-file with both hands!',
            learningObjective: 'Castle queenside (O-O-O) to shelter your King and rush your Rook directly onto the open d-file.',
            fenStart: 'r4rk1/pp1b1ppp/2n1pn2/8/8/2N2N2/PPP2PPP/R3KB1R w KQ - 0 10',
            playerColor: 'w',
            solutionMoves: ['O-O-O'],
            hints: ['Castle queenside to bring King to safety and Rook directly to d1!', 'Move your King from e1 to c1 (O-O-O).'],
            explanation: 'Queenside castling activates the rook on the open d-file with maximum efficiency.',
            xpReward: 35,
            pointsReward: 18,
          },
          {
            id: 'w3_l2_back_rank_strike',
            levelNumber: 2,
            title: 'The Back-Rank Drop',
            concept: 'Back-Rank Mate',
            lore: 'When pawns trap their own King on the back rank, a single rook can deliver checkmate!',
            learningObjective: 'Drop your rook to d8 to deliver a swift back-rank checkmate.',
            fenStart: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Rd8#'],
            hints: ['The black King has no escape squares because of f7, g7, and h7 pawns.', 'Move your rook from d1 all the way to d8.'],
            explanation: '1. Rd8# is a classic back-rank mate. Black’s own pawns prevent the King from fleeing forward.',
            xpReward: 40,
            pointsReward: 20,
          },
          {
            id: 'w3_l3_seventh_rank_pigs',
            levelNumber: 3,
            title: 'Pigs on the Seventh',
            concept: 'Rook on the 7th Rank',
            lore: 'Rooks on the seventh rank are called "pigs" because they devour everything in sight!',
            learningObjective: 'Infiltrate the 7th rank with Rd7 to attack Black’s unshielded pawns.',
            fenStart: '5rk1/pp3ppp/8/8/8/8/PPP2PPP/3R2K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Rd7'],
            hints: ['Move your rook deep into enemy territory on d7.', 'Attack both b7 and f7 simultaneously.'],
            explanation: 'Rooks on the 7th rank dominate the board and tie down opposing defenders.',
            xpReward: 40,
            pointsReward: 20,
          },
          {
            id: 'w3_l4_rook_battery',
            levelNumber: 4,
            title: 'The Rook Skewer',
            concept: 'Rook Skewer',
            lore: 'A rook can pierce straight through a King to claim the treasure hiding behind it!',
            learningObjective: 'Deliver check with Rh8+ to skewer the Black King on e8 and win the undefended rook on a8.',
            fenStart: 'r3k3/ppp5/8/8/8/8/PPP5/6KR w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Rh8+', 'Ke7', 'Rxa8'],
            hints: [
              'Look along the open h-file for a devastating back-rank check.',
              'Play Rh8+! When Black’s King steps aside, capture the rook on a8.',
            ],
            explanation: '1. Rh8+ skewers the Black King and Rook along the 8th rank. After 1...Ke7, 2. Rxa8 wins a full rook!',
            xpReward: 45,
            pointsReward: 20,
          },
          {
            id: 'w3_l5_citadel_siege',
            levelNumber: 5,
            title: 'Citadel Siege Duel',
            concept: 'Rook Cutoff in Endgame',
            lore: 'Citadel Golem challenges you to cut off the enemy King and push it to the edge.',
            learningObjective: 'Check the Black King with Ra6+ to force it back toward the edge of the board.',
            fenStart: '8/8/4k3/R7/4K3/8/8/8 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Ra6+'],
            hints: ['Check the enemy king and push it back toward the 8th rank.', 'Play Ra6+.'],
            explanation: 'Rook checks push the opposing King to the edge, sealing victory in the Fortress trials.',
            xpReward: 55,
            pointsReward: 28,
            unlockItemId: 'avatar_rook_golem',
          },
        ],
      },

      // ── WORLD 4: Bishop's Temple ──────────────────────
      {
        id: 'world_bishops_temple',
        worldNumber: 4,
        title: "Bishop's Temple",
        subtitle: 'Diagonals, Pins & Fianchetto',
        description: 'Ascend the marble spires of the Sanctuary. Master long diagonal snipes, devastating absolute pins, and the power of the bishop pair.',
        themeColor: '#A855F7', // Purple
        requiredStars: 28,
        isPremium: false,
        levels: [
          {
            id: 'w4_l1_absolute_pin',
            levelNumber: 1,
            title: 'The Absolute Pin',
            concept: 'Pinning to the King',
            lore: 'The Mystic Bishop teaches the law of the sanctuary: a piece pinned to its King is frozen in fear!',
            learningObjective: 'Pin Black’s knight to the King by playing Bb5.',
            fenStart: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
            playerColor: 'w',
            solutionMoves: ['Bb5'],
            hints: ['The Ruy Lopez move!', 'Place your light-squared bishop on b5.'],
            explanation: 'Bb5 applies intense pressure on the c6 knight, which cannot move without exposing check.',
            xpReward: 40,
            pointsReward: 20,
          },
          {
            id: 'w4_l2_fianchetto_power',
            levelNumber: 2,
            title: 'The Great Diagonal',
            concept: 'Fianchetto Bishop Sniper',
            lore: 'Stationed on the long diagonal, a fianchettoed bishop surveys the whole board.',
            learningObjective: 'Fianchetto your bishop on g2 to target the long h1-a8 highway.',
            fenStart: 'rnbqkbnr/pppppp1p/6p1/8/3P4/6P1/PPP1PP1P/RNBQKBNR w KQkq - 0 2',
            playerColor: 'w',
            solutionMoves: ['Bg2'],
            hints: ['Place your bishop right behind your g3 pawn.', 'Move Bf1 to g2.'],
            explanation: 'Bg2 commands the longest diagonal on the board, slicing directly into Black’s queenside.',
            xpReward: 40,
            pointsReward: 20,
          },
          {
            id: 'w4_l3_skewer_tactic',
            levelNumber: 3,
            title: 'The Temple Skewer',
            concept: 'Bishop Skewer',
            lore: 'Unlike a pin, a skewer hits the more valuable piece in front, forcing it to run and forfeit what lies behind!',
            learningObjective: 'Play Bf3+ to skewer the King on a8 and win the Black Rook behind it on h1.',
            fenStart: 'k7/8/8/8/8/8/K3B3/7r w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Bf3+'],
            hints: ['Look at the long a8–h1 diagonal.', 'Move your bishop from e2 to f3 with check!'],
            explanation: '1. Bf3+ creates a deadly diagonal skewer—Black’s King must flee check, leaving the h1 rook undefended!',
            xpReward: 45,
            pointsReward: 22,
          },
          {
            id: 'w4_l4_bad_vs_good_bishop',
            levelNumber: 4,
            title: 'Freeing the Bishop',
            concept: 'Good vs Bad Bishop',
            lore: 'A bishop trapped behind its own pawns is like a tall pawn. Develop it actively outside the pawn chain!',
            learningObjective: 'Develop your dark-squared bishop outside your pawn chain to g5 before closing the center.',
            fenStart: 'rnbqk2r/ppp2ppp/4pn2/3p4/3P4/2P2N2/PP2PPPP/RNBQKB1R w KQkq - 0 4',
            playerColor: 'w',
            solutionMoves: ['Bg5'],
            hints: ['Find an active square for your c1 bishop outside your pawns.', 'Play Bg5 to pin Black’s f6 knight.'],
            explanation: 'Active piece play outside your pawn chain is the hallmark of master-level bishop strategy.',
            xpReward: 45,
            pointsReward: 22,
          },
          {
            id: 'w4_l5_temple_mastery',
            levelNumber: 5,
            title: 'Bishops of Opposite Colors',
            concept: 'Opposite Color Bishop Attack',
            lore: 'When bishops travel on different colors, the attacker on their color complex is essentially a piece ahead!',
            learningObjective: 'Deliver checkmate along the long diagonal with Bb2#!',
            fenStart: '7k/5B1p/8/8/8/8/8/2B3K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Bb2#'],
            hints: ['Look at the long diagonal leading to h8.', 'Move your c1 bishop to b2!'],
            explanation: '1. Bb2# delivers an inescapable temple checkmate with the bishop pair!',
            xpReward: 60,
            pointsReward: 30,
            unlockItemId: 'avatar_mystic_bishop',
          },
        ],
      },

      // ── WORLD 5: Queen's Kingdom ──────────────────────
      {
        id: 'world_queens_kingdom',
        worldNumber: 5,
        title: "Queen's Kingdom",
        subtitle: 'Royal Raids & Mating Nets',
        description: 'Enter the royal palace of Queen Regina. Unleash the most devastating attacker on the board while avoiding early blunders and traps.',
        themeColor: '#EC4899', // Pink
        requiredStars: 38,
        isPremium: false,
        levels: [
          {
            id: 'w5_l1_queen_coordination',
            levelNumber: 1,
            title: 'The Royal Battery',
            concept: 'Queen + Bishop Battery',
            lore: 'Queen Regina never rides alone. Line up your Queen and Bishop to aim directly at Black’s King!',
            learningObjective: 'Castle kingside (O-O) to shelter your King before launching your royal Queen assault.',
            fenStart: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/3P4/2PB1N2/P1P2PPP/R1BQK2R w KQ - 0 8',
            playerColor: 'w',
            solutionMoves: ['O-O'],
            hints: ['Secure your King first before opening the royal barrage.', 'Castle kingside (O-O).'],
            explanation: 'King safety is essential before unleashing full Queen attacks.',
            xpReward: 45,
            pointsReward: 22,
          },
          {
            id: 'w5_l2_queen_fork',
            levelNumber: 2,
            title: 'The Double Royal Strike',
            concept: 'Queen Fork',
            lore: 'The Queen moves like a rook and bishop combined. Fork two targets across opposite sides of the board!',
            learningObjective: 'Play Qe4 to eye the kingside h7 square while simultaneously attacking Black’s loose knight on a4.',
            fenStart: 'r4rk1/ppp2ppp/4b3/8/n7/8/PPP1QPPP/R1B1KB1R w KQ - 0 12',
            playerColor: 'w',
            solutionMoves: ['Qe4'],
            hints: ['Centralize your Queen to attack both flanks at once.', 'Move Qe2 to e4 to attack the loose knight on a4 and aim at h7!'],
            explanation: 'Double threats with the Queen across both wings are nearly impossible for defenders to parry.',
            xpReward: 50,
            pointsReward: 25,
          },
          {
            id: 'w5_l3_queen_safety',
            levelNumber: 3,
            title: 'The Golden Rule of Queen Safety',
            concept: 'Avoiding Premature Queen Attacks',
            lore: 'A reckless Queen gets chased by minor pieces. Reposition with tempo when attacked!',
            learningObjective: 'Retreat your Queen safely to e3 while attacking Black’s overextended knight on e4.',
            fenStart: 'r1bqk2r/pppp1ppp/2n5/4p3/2B1n3/2Q2N2/PPPP1PPP/R1B1K2R w KQkq - 0 6',
            playerColor: 'w',
            solutionMoves: ['Qe3'],
            hints: ['Centralize and attack the overextended knight on e4.', 'Move Qc3 to e3.'],
            explanation: 'Qe3 defends and attacks, punishing Black’s premature knight leap.',
            xpReward: 50,
            pointsReward: 25,
          },
          {
            id: 'w5_l4_mating_net',
            levelNumber: 4,
            title: 'Weaving the Mating Net',
            concept: 'Queen Mating Net',
            lore: 'Close the trap around the opposing monarch. Leave no exit open!',
            learningObjective: 'Deliver checkmate on g7 with your Queen supported by your bishop.',
            fenStart: '5rk1/5p1p/8/4Q3/8/8/1B3PPP/6K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Qg7#'],
            hints: ['Your bishop on b2 aims straight at g7.', 'Move your Queen from e5 to g7 for checkmate!'],
            explanation: '1. Qg7# weaves a clean Queen-and-Bishop checkmate!',
            xpReward: 55,
            pointsReward: 28,
          },
          {
            id: 'w5_l5_queens_coronation',
            levelNumber: 5,
            title: "Queen Regina's Final Challenge",
            concept: 'Queen Sacrifice for Mate',
            lore: 'The boldest players know when to give up the Queen for the ultimate victory: Checkmate!',
            learningObjective: 'Deliver checkmate on the back rank.',
            fenStart: '6k1/5ppp/8/8/8/8/5PPP/4Q1K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Qe8#'],
            hints: ['Slide your Queen all the way to e8!'],
            explanation: '1. Qe8# conquers the Queen’s Kingdom and unlocks the royal crown!',
            xpReward: 70,
            pointsReward: 35,
            unlockItemId: 'avatar_queen_regina',
          },
        ],
      },

      // ── WORLD 6: Grandmaster Castle ───────────────────
      {
        id: 'world_grandmaster_castle',
        worldNumber: 6,
        title: 'Grandmaster Castle',
        subtitle: 'Strategy, Calculation & Mastery',
        description: 'Climb the frozen mountain peak to Grandmaster Castle. Face deep calculation trials, legendary opening swindles, and the final boss of the realm.',
        themeColor: '#F59E0B', // Amber
        requiredStars: 50,
        isPremium: true,
        levels: [
          {
            id: 'w6_l1_deep_calculation',
            levelNumber: 1,
            title: 'The Three-Ply Horizon',
            concept: 'Deep Candidate Move Calculation',
            lore: 'Grandmaster Zenith tests your foresight: look beyond the obvious check and find the forcing continuation.',
            learningObjective: 'Find the winning tactic by sacrificing the exchange on d8.',
            fenStart: '3r2k1/ppp2ppp/8/8/8/8/PPP2PPP/3R2K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Rxd8#'],
            hints: ['Deliver back-rank checkmate.'],
            explanation: 'Clean tactical vision is the foundation of master calculation.',
            xpReward: 55,
            pointsReward: 28,
          },
          {
            id: 'w6_l2_prophylaxis',
            levelNumber: 2,
            title: 'The Art of Prophylaxis',
            concept: 'Prophylactic Thinking',
            lore: 'Before executing your own plan, ask: "What is my opponent trying to do?" Stop their counterplay first!',
            learningObjective: 'Play h3 or a3 to eliminate back-rank weakness and take away key hopping squares.',
            fenStart: 'r4rk1/ppp2ppp/2n1pn2/8/8/2N2N2/PPP2PPP/R4RK1 w - - 0 11',
            playerColor: 'w',
            solutionMoves: ['a3'],
            hints: ['Prevent enemy knights or bishops from landing on b4.'],
            explanation: 'Prophylactic pawn moves shut down opponent counter-initiatives before they begin.',
            xpReward: 60,
            pointsReward: 30,
          },
          {
            id: 'w6_l3_king_march',
            levelNumber: 3,
            title: 'The Active King',
            concept: 'Endgame King Activity',
            lore: 'In the opening, the King hides. In the endgame, the King becomes an aggressive attacking beast!',
            learningObjective: 'March your King toward the center with Ke2 to support your pawns.',
            fenStart: '4k3/pp3ppp/8/8/8/4P3/PPP2PPP/4K3 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Ke2'],
            hints: ['Activate your King toward the center.', 'Step Ke1 to e2.'],
            explanation: 'In pawn endgames, the player with the more active King almost always triumphs.',
            xpReward: 60,
            pointsReward: 30,
          },
          {
            id: 'w6_l4_minority_attack',
            levelNumber: 4,
            title: 'The Minority Attack',
            concept: 'Pawn Structure Exploitation',
            lore: 'Attack Black’s pawn structure to create permanent backward weaknesses.',
            learningObjective: 'Release the central tension with dxc5 to open the c-file against Black’s queenside pawns.',
            fenStart: 'r4rk1/pp1b1ppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R4RK1 w - - 0 10',
            playerColor: 'w',
            solutionMoves: ['dxc5'],
            hints: ['Cash in on the center pawn tension.', 'Capture d4xc5.'],
            explanation: 'Exploiting pawn imbalances creates winning long-term positional pressure.',
            xpReward: 65,
            pointsReward: 32,
          },
          {
            id: 'w6_l5_zenith_boss',
            levelNumber: 5,
            title: 'The Grandmaster Zenith Duel',
            concept: 'Master Synthesis & Victory',
            lore: 'Grandmaster Zenith draws his blade for the ultimate showdown. Prove that you have truly conquered all 64 squares!',
            learningObjective: 'Execute the final mating combination to become the supreme Adventure Champion!',
            fenStart: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Ra8#'],
            hints: ['The final checkmate on the back rank!'],
            explanation: 'Checkmate! You have conquered the Grandmaster Castle and mastered the entire Chess Kingdom!',
            xpReward: 100,
            pointsReward: 50,
            unlockItemId: 'avatar_champion_phoenix',
          },
        ],
      },

      // ── WORLD 7: Space Chess (Post-Kingdoms Expansion) ──
      {
        id: 'world_space_chess',
        worldNumber: 7,
        title: 'Space Chess',
        subtitle: 'Galactic Grandmaster Trial',
        description: 'The Chess Kingdoms were only the beginning. Travel beyond the stars and prove your mastery in the ultimate cosmic chess adventure.',
        themeColor: '#8B5CF6', // Vivid violet / cosmic purple
        requiredStars: 75, // Requires completing all 6 previous worlds (15 levels * 5 = 75 stars max)
        isPremium: false,
        levels: [
          {
            id: 'space_l1_asteroid_field',
            levelNumber: 1,
            title: 'Asteroid Field',
            concept: 'Tactical Survival & Royal Fork',
            lore: 'Navigate a dangerous asteroid field where every move matters. Calculate sharp tactical blows under intense cosmic pressure!',
            learningObjective: 'Jump into the cosmic fray with Nc7+ to deliver a royal fork and win Black’s Queen!',
            fenStart: '4k3/pp3ppp/q7/3N4/8/8/PPP2PPP/4K3 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Nc7+', 'Kd8', 'Nxa6'],
            hints: [
              'Look at the vulnerable c7 square and Black’s loose Queen on a6.',
              'Play 1. Nc7+! After the Black King steps aside, capture the Queen with 2. Nxa6.',
            ],
            explanation: '1. Nc7+ delivers a devastating royal fork against Black’s King on e8 and Queen on a6. After 1...Kd8, 2. Nxa6 wins decisive material!',
            xpReward: 80,
            pointsReward: 40,
          },
          {
            id: 'space_l2_nebula_fortress',
            levelNumber: 2,
            title: 'Nebula Fortress',
            concept: 'Strategic Deflection & Opera Mate',
            lore: 'Defend and conquer a futuristic cosmic fortress through deep positional coordination and sacrifice.',
            learningObjective: 'Sacrifice your Queen with Qb8+ to deflect Black’s defending knight and deliver the historic Opera checkmate!',
            fenStart: '4kb1r/p2n1ppp/4p3/4P1B1/8/1Q6/PP3PPP/3R2K1 w k - 0 1',
            playerColor: 'w',
            solutionMoves: ['Qb8+', 'Nxb8', 'Rd8#'],
            hints: [
              'Black’s King is pinned to the back rank. How can you deflect the knight on d7?',
              'Play the immortal sacrifice 1. Qb8+! When 1...Nxb8 recaptures, strike with 2. Rd8#.',
            ],
            explanation: '1. Qb8+! is Paul Morphy’s legendary Opera deflection sacrifice. Black’s knight is forced to capture 1...Nxb8, allowing 2. Rd8# supported by the dark-squared bishop!',
            xpReward: 90,
            pointsReward: 45,
          },
          {
            id: 'space_l3_black_hole',
            levelNumber: 3,
            title: 'Black Hole',
            concept: 'Calculation Chamber & Forced Decisive Blow',
            lore: 'Survive the gravitational pull of a supermassive black hole where one inaccurate move drops you past the event horizon.',
            learningObjective: 'Execute the forced Queen sacrifice 1. Qxe8+ to pull Black’s queen into the gravitational trap and finish with 2. Rxe8#.',
            fenStart: '3qr1k1/5ppp/8/8/4Q3/8/5PPP/4R1K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Qxe8+', 'Qxe8', 'Rxe8#'],
            hints: [
              'Calculate the forced capture sequence on e8.',
              'Play 1. Qxe8+! Black must play 1...Qxe8, leaving 2. Rxe8# as checkmate.',
            ],
            explanation: '1. Qxe8+! drags Black’s Queen into a forced back-rank deflection. After 1...Qxe8, 2. Rxe8# delivers inescapable checkmate!',
            xpReward: 100,
            pointsReward: 50,
          },
          {
            id: 'space_l4_galactic_warzone',
            levelNumber: 4,
            title: 'Galactic Warzone',
            concept: 'Advanced Endgame Technique & Pawn Race',
            lore: 'Win difficult interstellar battles with limited material and precise calculation in a critical promotion race.',
            learningObjective: 'Advance your passed pawn with 1. a7 and promote with check on 2. a8=Q+ before Black can queen.',
            fenStart: '7k/8/P7/8/8/7p/8/K7 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['a7', 'h2', 'a8=Q+'],
            hints: [
              'Every tempo in a pawn race matters. Push your a-pawn immediately!',
              'Push 1. a7! When Black pushes 1...h2, play 2. a8=Q+ with check to dominate the board.',
            ],
            explanation: '1. a7! initiates the decisive pawn race. When Black races with 1...h2, 2. a8=Q+ promotes with check, giving White complete mastery of the board.',
            xpReward: 120,
            pointsReward: 60,
          },
          {
            id: 'space_l5_final_frontier',
            levelNumber: 5,
            title: 'The Final Frontier',
            concept: 'Grandmaster Master Trial & King Smother',
            lore: 'The ultimate test of everything you have learned across the universe. Claim your title as Galactic Grandmaster!',
            learningObjective: 'Unleash the decisive royal breakthrough with 1. Qxf7+ Kh8 followed by 2. Qxe8# to conquer Space Chess!',
            fenStart: '4r1k1/ppp2ppp/8/4N2Q/8/8/PPP2PPP/4R1K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Qxf7+', 'Kh8', 'Qxe8#'],
            hints: [
              'Strike at Black’s weakest point: the f7 pawn, supported by your knight on e5.',
              'Play 1. Qxf7+! Black’s King is forced to h8. Finish with 2. Qxe8# for checkmate!',
            ],
            explanation: '1. Qxf7+ Kh8 2. Qxe8# combines queen and knight coordination with open e-file domination. You have conquered Space Chess, earned the Galactic Grandmaster title, and mastered the cosmos!',
            xpReward: 200,
            pointsReward: 100,
            unlockItemId: 'avatar_space_emperor',
          },
        ],
      },
    ];

    let worldSort = 1;
    for (const w of worlds) {
      runSql(
        `INSERT INTO adventure_worlds (
          id, world_number, title, subtitle, description, theme_color, banner_image, required_stars, is_premium, is_published, sort_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          w.id,
          w.worldNumber,
          w.title,
          w.subtitle,
          w.description,
          w.themeColor,
          '/src/assets/images/adventure_overworld_map_1798515162404.jpg',
          w.requiredStars,
          w.isPremium ? 1 : 0,
          worldSort++,
          now,
        ]
      );

      let levelSort = 1;
      for (const lvl of w.levels) {
        // Validate solution moves with chess.js
        try {
          const testChess = new Chess(lvl.fenStart);
          for (const m of lvl.solutionMoves) {
            const mv = testChess.move(m);
            if (!mv) {
              console.warn(`[phase3Db] Warning: Invalid move ${m} for level ${lvl.id}`);
            }
          }
        } catch (err) {
          console.warn(`[phase3Db] FEN validation error for level ${lvl.id}:`, err);
        }

        runSql(
          `INSERT INTO adventure_levels (
            id, world_id, level_number, title, concept, lore, learning_objective, fen_start, player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation, xp_reward, points_reward, unlock_item_id, sort_order, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?)`,
          [
            lvl.id,
            w.id,
            lvl.levelNumber,
            lvl.title,
            lvl.concept,
            lvl.lore,
            lvl.learningObjective,
            lvl.fenStart,
            lvl.playerColor,
            JSON.stringify(lvl.solutionMoves),
            JSON.stringify(lvl.hints),
            lvl.explanation,
            lvl.xpReward,
            lvl.pointsReward,
            lvl.unlockItemId || null,
            levelSort++,
            now,
          ]
        );
      }
    }
  }

  repairSeededAdventureLevels();
  ensureSpaceChessSeeded();
  ensureEndgameWorldSeeded();
  ensureSovereignGauntletSeeded();
}

function ensureEndgameWorldSeeded(): void {
  const now = new Date().toISOString();

  // Seed Endgame Grandmaster special title customization item if missing
  const existingTitle = queryOne<{ id: string }>('SELECT id FROM customization_items WHERE id = ?', [
    ENDGAME_TITLE_ITEM.id,
  ]);
  if (!existingTitle) {
    runSql(
      `INSERT INTO customization_items (
        id, type, name, description, rarity, category, icon_or_image, points_cost, is_premium, unlock_type, unlock_threshold, is_active, sort_order, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '{}', ?)`,
      [
        ENDGAME_TITLE_ITEM.id,
        ENDGAME_TITLE_ITEM.type,
        ENDGAME_TITLE_ITEM.name,
        ENDGAME_TITLE_ITEM.description,
        ENDGAME_TITLE_ITEM.rarity,
        ENDGAME_TITLE_ITEM.category,
        ENDGAME_TITLE_ITEM.iconOrImage,
        ENDGAME_TITLE_ITEM.pointsCost,
        ENDGAME_TITLE_ITEM.isPremium ? 1 : 0,
        ENDGAME_TITLE_ITEM.unlockType,
        ENDGAME_TITLE_ITEM.unlockThreshold,
        ENDGAME_TITLE_ITEM.sortOrder,
        now,
      ]
    );
  }

  // Seed Endgame World record if missing
  const existingWorld = queryOne<{ id: string }>('SELECT id FROM adventure_worlds WHERE id = ?', [ENDGAME_WORLD_ID]);
  if (!existingWorld) {
    runSql(
      `INSERT INTO adventure_worlds (
        id, world_number, title, subtitle, description, theme_color, banner_image, required_stars, is_premium, is_published, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        ENDGAME_WORLD_ID,
        8,
        'Endgame World',
        '5-Rank Endgame Mastery Campaign',
        'Compete in full live chess games from curated endgame positions across 5 difficulty ranks—Beginner through Grandmaster.',
        '#F59E0B',
        '/src/assets/images/adventure_overworld_map_1798515162404.jpg',
        25,
        0,
        8,
        now,
      ]
    );
  }

  // Seed all 10 Endgame World levels without overwriting existing admin edits
  for (const lvl of ENDGAME_LEVELS_SEED) {
    const existing = queryOne<{ id: string }>('SELECT id FROM adventure_levels WHERE id = ?', [lvl.id]);
    if (!existing) {
      try {
        new Chess(lvl.fenStart);
      } catch (err) {
        console.warn(`[phase3Db] Invalid FEN for endgame level ${lvl.id}:`, err);
        continue;
      }
      runSql(
        `INSERT INTO adventure_levels (
          id, world_id, level_number, title, concept, lore, learning_objective, fen_start, player_color,
          solution_moves_json, acceptable_lines_json, hints_json, explanation, xp_reward, points_reward,
          unlock_item_id, sort_order, created_at, play_mode, difficulty_rank, ai_difficulty, objective_type,
          is_published, briefing_json, postgame_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, 'ai_game', ?, ?, ?, 1, ?, ?)`,
        [
          lvl.id,
          lvl.worldId,
          lvl.levelNumber,
          lvl.title,
          lvl.concept,
          lvl.lore,
          lvl.learningObjective,
          lvl.fenStart,
          lvl.playerColor,
          JSON.stringify(lvl.solutionMoves),
          JSON.stringify(lvl.hints),
          lvl.explanation,
          lvl.xpReward,
          lvl.pointsReward,
          lvl.unlockItemId,
          lvl.levelNumber,
          now,
          lvl.difficultyRank,
          lvl.aiDifficulty,
          lvl.objectiveType,
          JSON.stringify(lvl.briefing),
          JSON.stringify(lvl.postgame),
        ]
      );
    } else if (lvl.id === 'eg_l10_ultimate_challenge' && lvl.unlockItemId === null) {
      runSql(
        "UPDATE adventure_levels SET unlock_item_id = NULL WHERE id = 'eg_l10_ultimate_challenge' AND unlock_item_id = 'title_endgame_grandmaster'"
      );
    }
  }
}

function ensureSovereignGauntletSeeded(): void {
  const now = new Date().toISOString();

  // Seed Sovereign of the 64 special title item if missing
  const existingTitle = queryOne<{ id: string }>('SELECT id FROM customization_items WHERE id = ?', [
    SOVEREIGN_TITLE_ITEM.id,
  ]);
  if (!existingTitle) {
    runSql(
      `INSERT INTO customization_items (
        id, type, name, description, rarity, category, icon_or_image, points_cost, is_premium, unlock_type, unlock_threshold, is_active, sort_order, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '{}', ?)`,
      [
        SOVEREIGN_TITLE_ITEM.id,
        SOVEREIGN_TITLE_ITEM.type,
        SOVEREIGN_TITLE_ITEM.name,
        SOVEREIGN_TITLE_ITEM.description,
        SOVEREIGN_TITLE_ITEM.rarity,
        SOVEREIGN_TITLE_ITEM.category,
        SOVEREIGN_TITLE_ITEM.iconOrImage,
        SOVEREIGN_TITLE_ITEM.pointsCost,
        SOVEREIGN_TITLE_ITEM.isPremium ? 1 : 0,
        SOVEREIGN_TITLE_ITEM.unlockType,
        SOVEREIGN_TITLE_ITEM.unlockThreshold,
        SOVEREIGN_TITLE_ITEM.sortOrder,
        now,
      ]
    );
  }

  // Seed World 9: The Sovereign Gauntlet if missing
  const existingWorld = queryOne<{ id: string }>('SELECT id FROM adventure_worlds WHERE id = ?', [
    SOVEREIGN_GAUNTLET_WORLD_ID,
  ]);
  if (!existingWorld) {
    runSql(
      `INSERT INTO adventure_worlds (
        id, world_number, title, subtitle, description, theme_color, banner_image, required_stars, is_premium, is_published, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        SOVEREIGN_GAUNTLET_WORLD_ID,
        9,
        'The Sovereign Gauntlet',
        'Final 3-Match Championship Trials',
        'Unlocks after conquering Endgame World. Battle Beginner, Master, and Grandmaster AI in three complete full-board chess matches from Move 1 to Checkmate.',
        '#E11D48',
        '/src/assets/images/adventure_overworld_map_1798515162404.jpg',
        0,
        0,
        9,
        now,
      ]
    );
  }

  // Seed the 3 full-game trials idempotently
  for (const lvl of SOVEREIGN_GAUNTLET_LEVELS_SEED) {
    const existing = queryOne<{ id: string }>('SELECT id FROM adventure_levels WHERE id = ?', [lvl.id]);
    if (!existing) {
      runSql(
        `INSERT INTO adventure_levels (
          id, world_id, level_number, title, concept, lore, learning_objective, fen_start, player_color,
          solution_moves_json, acceptable_lines_json, hints_json, explanation, xp_reward, points_reward,
          unlock_item_id, sort_order, created_at, play_mode, difficulty_rank, ai_difficulty, objective_type,
          is_published, briefing_json, postgame_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, 'ai_game', ?, ?, ?, 1, ?, ?)`,
        [
          lvl.id,
          lvl.worldId,
          lvl.levelNumber,
          lvl.title,
          lvl.concept,
          lvl.lore,
          lvl.learningObjective,
          lvl.fenStart,
          lvl.playerColor,
          JSON.stringify(lvl.solutionMoves),
          JSON.stringify(lvl.hints),
          lvl.explanation,
          lvl.xpReward,
          lvl.pointsReward,
          lvl.unlockItemId,
          lvl.levelNumber,
          now,
          lvl.difficultyRank,
          lvl.aiDifficulty,
          lvl.objectiveType,
          JSON.stringify(lvl.briefing),
          JSON.stringify(lvl.postgame),
        ]
      );
    }
  }
}

function ensureSpaceChessSeeded(): void {
  const now = new Date().toISOString();
  // Ensure world_space_chess exists in adventure_worlds with reachable required_stars
  const spaceWorld = queryOne<{ id: string; required_stars: number }>(
    "SELECT id, required_stars FROM adventure_worlds WHERE id = 'world_space_chess'"
  );
  if (!spaceWorld) {
    runSql(
      `INSERT INTO adventure_worlds (
        id, world_number, title, subtitle, description, theme_color, banner_image, required_stars, is_premium, is_published, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        'world_space_chess',
        7,
        'Space Chess',
        'Galactic Grandmaster Trial',
        'The Chess Kingdoms were only the beginning. Travel beyond the stars and prove your mastery in the ultimate cosmic chess adventure.',
        '#8B5CF6',
        '/src/assets/images/adventure_overworld_map_1798515162404.jpg',
        25,
        0,
        7,
        now,
      ]
    );
  } else if (spaceWorld.required_stars > 25) {
    runSql("UPDATE adventure_worlds SET required_stars = 25 WHERE id = 'world_space_chess'");
  }

  // Ensure all 5 levels for world_space_chess are seeded
  const spaceLevels = [
    {
      id: 'space_l1_asteroid_field',
      worldId: 'world_space_chess',
      levelNumber: 1,
      title: 'Asteroid Field',
      concept: 'Tactical Survival & Royal Fork',
      lore: 'Navigate a dangerous asteroid field where every move matters. Calculate sharp tactical blows under intense cosmic pressure!',
      learningObjective: 'Jump into the cosmic fray with Nc7+ to deliver a royal fork and win Black’s Queen!',
      fenStart: '4k3/pp3ppp/q7/3N4/8/8/PPP2PPP/4K3 w - - 0 1',
      playerColor: 'w' as const,
      solutionMoves: ['Nc7+', 'Kd8', 'Nxa6'],
      hints: [
        'Look at the vulnerable c7 square and Black’s loose Queen on a6.',
        'Play 1. Nc7+! After the Black King steps aside, capture the Queen with 2. Nxa6.',
      ],
      explanation: '1. Nc7+ delivers a devastating royal fork against Black’s King on e8 and Queen on a6. After 1...Kd8, 2. Nxa6 wins decisive material!',
      xpReward: 80,
      pointsReward: 40,
      unlockItemId: null,
    },
    {
      id: 'space_l2_nebula_fortress',
      worldId: 'world_space_chess',
      levelNumber: 2,
      title: 'Nebula Fortress',
      concept: 'Strategic Deflection & Opera Mate',
      lore: 'Defend and conquer a futuristic cosmic fortress through deep positional coordination and sacrifice.',
      learningObjective: 'Sacrifice your Queen with Qb8+ to deflect Black’s defending knight and deliver the historic Opera checkmate!',
      fenStart: '4kb1r/p2n1ppp/4p3/4P1B1/8/1Q6/PP3PPP/3R2K1 w k - 0 1',
      playerColor: 'w' as const,
      solutionMoves: ['Qb8+', 'Nxb8', 'Rd8#'],
      hints: [
        'Black’s King is pinned to the back rank. How can you deflect the knight on d7?',
        'Play the immortal sacrifice 1. Qb8+! When 1...Nxb8 recaptures, strike with 2. Rd8#.',
      ],
      explanation: '1. Qb8+! is Paul Morphy’s legendary Opera deflection sacrifice. Black’s knight is forced to capture 1...Nxb8, allowing 2. Rd8# supported by the dark-squared bishop!',
      xpReward: 90,
      pointsReward: 45,
      unlockItemId: null,
    },
    {
      id: 'space_l3_black_hole',
      worldId: 'world_space_chess',
      levelNumber: 3,
      title: 'Black Hole',
      concept: 'Calculation Chamber & Forced Decisive Blow',
      lore: 'Survive the gravitational pull of a supermassive black hole where one inaccurate move drops you past the event horizon.',
      learningObjective: 'Execute the forced Queen sacrifice 1. Qxe8+ to pull Black’s queen into the gravitational trap and finish with 2. Rxe8#.',
      fenStart: '3qr1k1/5ppp/8/8/4Q3/8/5PPP/4R1K1 w - - 0 1',
      playerColor: 'w' as const,
      solutionMoves: ['Qxe8+', 'Qxe8', 'Rxe8#'],
      hints: [
        'Calculate the forced capture sequence on e8.',
        'Play 1. Qxe8+! Black must play 1...Qxe8, leaving 2. Rxe8# as checkmate.',
      ],
      explanation: '1. Qxe8+! drags Black’s Queen into a forced back-rank deflection. After 1...Qxe8, 2. Rxe8# delivers inescapable checkmate!',
      xpReward: 100,
      pointsReward: 50,
      unlockItemId: null,
    },
    {
      id: 'space_l4_galactic_warzone',
      worldId: 'world_space_chess',
      levelNumber: 4,
      title: 'Galactic Warzone',
      concept: 'Advanced Endgame Technique & Pawn Race',
      lore: 'Win difficult interstellar battles with limited material and precise calculation in a critical promotion race.',
      learningObjective: 'Advance your passed pawn with 1. a7 and promote with check on 2. a8=Q+ before Black can queen.',
      fenStart: '7k/8/P7/8/8/7p/8/K7 w - - 0 1',
      playerColor: 'w' as const,
      solutionMoves: ['a7', 'h2', 'a8=Q+'],
      hints: [
        'Every tempo in a pawn race matters. Push your a-pawn immediately!',
        'Push 1. a7! When Black pushes 1...h2, play 2. a8=Q+ with check to dominate the board.',
      ],
      explanation: '1. a7! initiates the decisive pawn race. When Black races with 1...h2, 2. a8=Q+ promotes with check, giving White complete mastery of the board.',
      xpReward: 120,
      pointsReward: 60,
      unlockItemId: null,
    },
    {
      id: 'space_l5_final_frontier',
      worldId: 'world_space_chess',
      levelNumber: 5,
      title: 'The Final Frontier',
      concept: 'Grandmaster Master Trial & King Smother',
      lore: 'The ultimate test of everything you have learned across the universe. Claim your title as Galactic Grandmaster!',
      learningObjective: 'Unleash the decisive royal breakthrough with 1. Qxf7+ Kh8 followed by 2. Qxe8# to conquer Space Chess!',
      fenStart: '4r1k1/ppp2ppp/8/4N2Q/8/8/PPP2PPP/4R1K1 w - - 0 1',
      playerColor: 'w' as const,
      solutionMoves: ['Qxf7+', 'Kh8', 'Qxe8#'],
      hints: [
        'Strike at Black’s weakest point: the f7 pawn, supported by your knight on e5.',
        'Play 1. Qxf7+! Black’s King is forced to h8. Finish with 2. Qxe8# for checkmate!',
      ],
      explanation: '1. Qxf7+ Kh8 2. Qxe8# combines queen and knight coordination with open e-file domination. You have conquered Space Chess, earned the Galactic Grandmaster title, and mastered the cosmos!',
      xpReward: 200,
      pointsReward: 100,
      unlockItemId: 'avatar_space_emperor',
    },
  ];

  for (const lvl of spaceLevels) {
    const existing = queryOne<{ id: string }>('SELECT id FROM adventure_levels WHERE id = ?', [lvl.id]);
    if (!existing) {
      runSql(
        `INSERT INTO adventure_levels (
          id, world_id, level_number, title, concept, lore, learning_objective, fen_start, player_color, solution_moves_json, acceptable_lines_json, hints_json, explanation, xp_reward, points_reward, unlock_item_id, sort_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?)`,
        [
          lvl.id,
          lvl.worldId,
          lvl.levelNumber,
          lvl.title,
          lvl.concept,
          lvl.lore,
          lvl.learningObjective,
          lvl.fenStart,
          lvl.playerColor,
          JSON.stringify(lvl.solutionMoves),
          JSON.stringify(lvl.hints),
          lvl.explanation,
          lvl.xpReward,
          lvl.pointsReward,
          lvl.unlockItemId,
          lvl.levelNumber,
          now,
        ]
      );
    } else {
      runSql(
        `UPDATE adventure_levels
         SET title = ?, concept = ?, lore = ?, learning_objective = ?, fen_start = ?, solution_moves_json = ?, hints_json = ?, explanation = ?, xp_reward = ?, points_reward = ?, unlock_item_id = ?
         WHERE id = ?`,
        [
          lvl.title,
          lvl.concept,
          lvl.lore,
          lvl.learningObjective,
          lvl.fenStart,
          JSON.stringify(lvl.solutionMoves),
          JSON.stringify(lvl.hints),
          lvl.explanation,
          lvl.xpReward,
          lvl.pointsReward,
          lvl.unlockItemId,
          lvl.id,
        ]
      );
    }
  }
}

function repairSeededAdventureLevels(): void {
  const repairs: Array<{
    id: string;
    matchFen?: string;
    matchFens?: string[];
    matchSolutions?: string[];
    matchTitle?: string;
    matchObjectivePrefix?: string;
    matchObjectivePrefixes?: string[];
    title?: string;
    concept?: string;
    lore?: string;
    learningObjective: string;
    fenStart: string;
    solutionMoves: string[];
    hints: string[];
    explanation: string;
  }> = [
    {
      id: 'w1_l5_village_promotion',
      matchFen: '4k3/4P3/8/8/8/8/8/4K2R w - - 0 1',
      learningObjective: 'Promote your e7 pawn to a Queen on e8 to deliver checkmate!',
      fenStart: 'k7/pp2P3/8/8/8/8/8/4K3 w - - 0 1',
      solutionMoves: ['e8=Q#'],
      hints: [
        'Push e7 to e8 and choose the Queen from the promotion menu.',
        'With Black’s King trapped on a8 behind its pawns, e8=Q# delivers instant checkmate!',
      ],
      explanation: '1. e8=Q# promotes the brave pawn and delivers an immediate coronation checkmate!',
    },
    {
      id: 'w2_l2_royal_fork',
      matchFen: 'r1b1k2r/pppp1ppp/2n5/4q3/8/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 8',
      matchObjectivePrefix: 'Play the devastating knight fork Nc7+',
      learningObjective: 'Play the devastating knight fork Nc7+ to attack the King, Queen, and Rook.',
      fenStart: 'r3k2r/pp1b1ppp/2n1q3/3N4/8/8/PPPP1PPP/R1BQ1RK1 w kq - 0 9',
      solutionMoves: ['Nc7+'],
      hints: [
        'Look at your centralized knight on d5.',
        'Jump to c7 with check, forking the King on e8, Queen on e6, and Rook on a8!',
      ],
      explanation: '1. Nc7+ is a crushing royal fork, attacking Black’s King, Queen, and Rook simultaneously.',
    },
    {
      id: 'w2_l4_outpost_dominance',
      matchObjectivePrefix: 'Plant your knight on the dominant d5 outpost',
      learningObjective: 'Pin Black’s f6 knight to the Queen with Bg5 so it can no longer contest the center.',
      fenStart: 'r1bqk2r/ppp2ppp/2n1pn2/3p4/3P4/2N2N2/PPP1PPPP/R1BQKB1R w KQkq - 0 5',
      solutionMoves: ['Bg5'],
      hints: ['Pin the enemy knight on f6 before leaping to d5.', 'Move your dark-square bishop to g5.'],
      explanation: 'Bg5 pins the defender of d5, clearing the way for complete knight dominance in the forest.',
    },
    {
      id: 'w2_l5_forest_duel',
      matchFen: '6k1/5ppp/8/8/8/5N2/5PPP/4N1K1 w - - 0 1',
      learningObjective: 'Deliver the legendary smothered checkmate with your knight on f7!',
      fenStart: '6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1',
      solutionMoves: ['Nf7#'],
      hints: ['Black’s King on h8 is boxed in by its own rook and pawns.', 'Jump from e5 to f7 for checkmate!'],
      explanation: '1. Nf7# delivers the classic smothered checkmate—finishing the forest trials!',
    },
    {
      id: 'w3_l1_open_file',
      matchObjectivePrefix: 'Slide your rook from a1 to d1',
      learningObjective: 'Castle queenside (O-O-O) to shelter your King and rush your Rook directly onto the open d-file.',
      fenStart: 'r4rk1/pp1b1ppp/2n1pn2/8/8/2N2N2/PPP2PPP/R3KB1R w KQ - 0 10',
      solutionMoves: ['O-O-O'],
      hints: ['Castle queenside to bring King to safety and Rook directly to d1!', 'Move your King from e1 to c1 (O-O-O).'],
      explanation: 'Queenside castling activates the rook on the open d-file with maximum efficiency.',
    },
    {
      id: 'w3_l4_rook_battery',
      matchTitle: 'The Fortress Battery',
      matchFens: [
        '3r2k1/ppp2ppp/8/8/8/3R4/PPP2PPP/R5K1 w - - 0 1',
        '3r2k1/8/8/8/8/3R4/8/6K1 w - - 0 1',
      ],
      matchSolutions: ['["Rxd8+"]', '["Rxd8"]'],
      matchObjectivePrefixes: [
        'Double your rooks on the d-file',
        'Win the open d-file',
        'Capture Black’s defending rook',
      ],
      title: 'The Rook Skewer',
      concept: 'Rook Skewer',
      lore: 'A rook can pierce straight through a King to claim the treasure hiding behind it!',
      learningObjective: 'Deliver check with Rh8+ to skewer the Black King on e8 and win the undefended rook on a8.',
      fenStart: 'r3k3/ppp5/8/8/8/8/PPP5/6KR w - - 0 1',
      solutionMoves: ['Rh8+', 'Ke7', 'Rxa8'],
      hints: [
        'Look along the open h-file for a devastating back-rank check.',
        'Play Rh8+! When Black’s King steps aside, capture the rook on a8.',
      ],
      explanation: '1. Rh8+ skewers the Black King and Rook along the 8th rank. After 1...Ke7, 2. Rxa8 wins a full rook!',
    },
    {
      id: 'w3_l5_citadel_siege',
      matchObjectivePrefix: 'Cut off the Black King along the 5th rank with Ra5',
      learningObjective: 'Check the Black King with Ra6+ to force it back toward the edge of the board.',
      fenStart: '8/8/4k3/R7/4K3/8/8/8 w - - 0 1',
      solutionMoves: ['Ra6+'],
      hints: ['Check the enemy king and push it back toward the 8th rank.', 'Play Ra6+.'],
      explanation: 'Rook checks push the opposing King to the edge, sealing victory in the Fortress trials.',
    },
    {
      id: 'w4_l3_skewer_tactic',
      matchFen: 'k7/8/8/8/8/8/8/4B1KR w - - 0 1',
      learningObjective: 'Play Bf3+ to skewer the King on a8 and win the Black Rook behind it on h1.',
      fenStart: 'k7/8/8/8/8/8/K3B3/7r w - - 0 1',
      solutionMoves: ['Bf3+'],
      hints: ['Look at the long a8–h1 diagonal.', 'Move your bishop from e2 to f3 with check!'],
      explanation: '1. Bf3+ creates a deadly diagonal skewer—Black’s King must flee check, leaving the h1 rook undefended!',
    },
    {
      id: 'w4_l4_bad_vs_good_bishop',
      matchObjectivePrefix: 'Play e4 to blow open the center diagonals',
      learningObjective: 'Develop your dark-squared bishop outside your pawn chain to g5 before closing the center.',
      fenStart: 'rnbqk2r/ppp2ppp/4pn2/3p4/3P4/2P2N2/PP2PPPP/RNBQKB1R w KQkq - 0 4',
      solutionMoves: ['Bg5'],
      hints: ['Find an active square for your c1 bishop outside your pawns.', 'Play Bg5 to pin Black’s f6 knight.'],
      explanation: 'Active piece play outside your pawn chain is the hallmark of master-level bishop strategy.',
    },
    {
      id: 'w4_l5_temple_mastery',
      matchObjectivePrefix: 'Deliver checkmate on the dark squares with Bd4# or Bc3#',
      learningObjective: 'Deliver checkmate along the long diagonal with Bb2#!',
      fenStart: '7k/5B1p/8/8/8/8/8/2B3K1 w - - 0 1',
      solutionMoves: ['Bb2#'],
      hints: ['Look at the long diagonal leading to h8.', 'Move your c1 bishop to b2!'],
      explanation: '1. Bb2# delivers an inescapable temple checkmate with the bishop pair!',
    },
    {
      id: 'w5_l1_queen_coordination',
      matchObjectivePrefix: 'Form a battery targeting h7 with Qd3',
      learningObjective: 'Castle kingside (O-O) to shelter your King before launching your royal Queen assault.',
      fenStart: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/3P4/2PB1N2/P1P2PPP/R1BQK2R w KQ - 0 8',
      solutionMoves: ['O-O'],
      hints: ['Secure your King first before opening the royal barrage.', 'Castle kingside (O-O).'],
      explanation: 'King safety is essential before unleashing full Queen attacks.',
    },
    {
      id: 'w5_l2_queen_fork',
      matchFen: 'r4rk1/ppp2ppp/4b3/8/n7/8/PPP1QPPP/R1B1KB1R w KQ - 0 12',
      learningObjective: 'Play Qe4 to eye the kingside h7 square while simultaneously attacking Black’s loose knight on a4.',
      fenStart: 'r4rk1/ppp2ppp/4b3/8/n7/8/PPP1QPPP/R1B1KB1R w KQ - 0 12',
      solutionMoves: ['Qe4'],
      hints: ['Centralize your Queen to attack both flanks at once.', 'Move Qe2 to e4 to attack the loose knight on a4 and aim at h7!'],
      explanation: 'Double threats with the Queen across both wings are nearly impossible for defenders to parry.',
    },
    {
      id: 'w5_l3_queen_safety',
      matchObjectivePrefix: 'Safely tuck your queen away on g3 or c2',
      learningObjective: 'Retreat your Queen safely to e3 while attacking Black’s overextended knight on e4.',
      fenStart: 'r1bqk2r/pppp1ppp/2n5/4p3/2B1n3/2Q2N2/PPPP1PPP/R1B1K2R w KQkq - 0 6',
      solutionMoves: ['Qe3'],
      hints: ['Centralize and attack the overextended knight on e4.', 'Move Qc3 to e3.'],
      explanation: 'Qe3 defends and attacks, punishing Black’s premature knight leap.',
    },
    {
      id: 'w5_l4_mating_net',
      matchFen: '5rk1/5ppp/8/8/8/6B1/5PPP/4Q1K1 w - - 0 1',
      learningObjective: 'Deliver checkmate on g7 with your Queen supported by your bishop.',
      fenStart: '5rk1/5p1p/8/4Q3/8/8/1B3PPP/6K1 w - - 0 1',
      solutionMoves: ['Qg7#'],
      hints: ['Your bishop on b2 aims straight at g7.', 'Move your Queen from e5 to g7 for checkmate!'],
      explanation: '1. Qg7# weaves a clean Queen-and-Bishop checkmate!',
    },
    {
      id: 'w6_l3_king_march',
      matchFen: '8/pp3ppp/8/8/8/4P3/PPP2PPP/4K3 w - - 0 1',
      learningObjective: 'March your King toward the center with Ke2 to support your pawns.',
      fenStart: '4k3/pp3ppp/8/8/8/4P3/PPP2PPP/4K3 w - - 0 1',
      solutionMoves: ['Ke2'],
      hints: ['Activate your King toward the center.', 'Step Ke1 to e2.'],
      explanation: 'In pawn endgames, the player with the more active King almost always triumphs.',
    },
    {
      id: 'w6_l4_minority_attack',
      matchObjectivePrefix: 'Push b4 to prepare the minority attack',
      learningObjective: 'Release the central tension with dxc5 to open the c-file against Black’s queenside pawns.',
      fenStart: 'r4rk1/pp1b1ppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R4RK1 w - - 0 10',
      solutionMoves: ['dxc5'],
      hints: ['Cash in on the center pawn tension.', 'Capture d4xc5.'],
      explanation: 'Exploiting pawn imbalances creates winning long-term positional pressure.',
    },
  ];

  for (const r of repairs) {
    const existing = queryOne<{
      title: string;
      concept: string;
      lore: string;
      fen_start: string;
      learning_objective: string;
      solution_moves_json: string;
    }>(
      'SELECT title, concept, lore, fen_start, learning_objective, solution_moves_json FROM adventure_levels WHERE id = ?',
      [r.id]
    );
    if (!existing) continue;

    const fenNeedsRepair =
      (r.matchFen && existing.fen_start === r.matchFen) ||
      (r.matchFens && r.matchFens.includes(existing.fen_start));
    const titleNeedsRepair = r.matchTitle && existing.title === r.matchTitle;
    const solutionNeedsRepair =
      r.matchSolutions && r.matchSolutions.includes(existing.solution_moves_json);
    const objNeedsRepair =
      (r.matchObjectivePrefix && existing.learning_objective.startsWith(r.matchObjectivePrefix)) ||
      (r.matchObjectivePrefixes &&
        r.matchObjectivePrefixes.some((p) => existing.learning_objective.startsWith(p)));
    const w5l2NeedsRepair = r.id === 'w5_l2_queen_fork' && existing.solution_moves_json === '["Qb5"]';

    if (fenNeedsRepair || titleNeedsRepair || solutionNeedsRepair || objNeedsRepair || w5l2NeedsRepair) {
      runSql(
        `UPDATE adventure_levels
         SET title = ?, concept = ?, lore = ?, learning_objective = ?, fen_start = ?, solution_moves_json = ?, hints_json = ?, explanation = ?
         WHERE id = ?`,
        [
          r.title ?? existing.title,
          r.concept ?? existing.concept,
          r.lore ?? existing.lore,
          r.learningObjective,
          r.fenStart,
          JSON.stringify(r.solutionMoves),
          JSON.stringify(r.hints),
          r.explanation,
          r.id,
        ]
      );
    }
  }
}

// ── Customization Queries & Actions ───────────────────────────────────────────

export function getAllCustomizationItems(includeInactive = false): CustomizationItem[] {
  const where = includeInactive ? '' : 'WHERE is_active = 1';
  const rows = queryAll<{
    id: string;
    type: string;
    name: string;
    description: string;
    rarity: string;
    category: string;
    icon_or_image: string;
    points_cost: number;
    is_premium: number;
    unlock_type: string;
    unlock_threshold: number;
    is_active: number;
    sort_order: number;
    metadata_json: string;
    created_at: string;
  }>(`SELECT * FROM customization_items ${where} ORDER BY type ASC, sort_order ASC, name ASC`);

  return rows.map((r) => ({
    id: r.id,
    type: r.type as CustomizationType,
    name: r.name,
    description: r.description,
    rarity: r.rarity as ItemRarity,
    category: r.category,
    iconOrImage: r.icon_or_image,
    pointsCost: r.points_cost,
    isPremium: Boolean(r.is_premium),
    unlockType: r.unlock_type as UnlockType,
    unlockThreshold: r.unlock_threshold,
    isActive: Boolean(r.is_active),
    sortOrder: r.sort_order,
    metadata: JSON.parse(r.metadata_json || '{}'),
    createdAt: r.created_at,
  }));
}

export function getUserUnlockedItemIds(userId: string): Set<string> {
  const rows = queryAll<{ item_id: string }>(
    'SELECT item_id FROM user_unlocked_customizations WHERE user_id = ?',
    [userId]
  );
  return new Set(rows.map((r) => r.item_id));
}

export function unlockItemForUser(
  userId: string,
  itemId: string,
  unlockedVia: string = 'starter'
): boolean {
  const existing = queryOne<{ item_id: string }>(
    'SELECT item_id FROM user_unlocked_customizations WHERE user_id = ? AND item_id = ?',
    [userId, itemId]
  );
  if (existing) return false;
  runSql(
    'INSERT INTO user_unlocked_customizations (user_id, item_id, unlocked_via, unlocked_at) VALUES (?, ?, ?, ?)',
    [userId, itemId, unlockedVia, new Date().toISOString()]
  );
  return true;
}

export function revokeItemFromUser(userId: string, itemId: string): boolean {
  runSql('DELETE FROM user_unlocked_customizations WHERE user_id = ? AND item_id = ?', [userId, itemId]);
  return true;
}

export function getUserProfileCustomization(userId: string): UserProfileCustomization {
  const row = queryOne<{
    user_id: string;
    avatar_id: string;
    frame_id: string;
    title_id: string;
    board_theme: string;
    piece_style: string;
    sound_effect: string;
    updated_at: string;
  }>('SELECT * FROM user_profile_customizations WHERE user_id = ?', [userId]);

  if (row) {
    return {
      userId: row.user_id,
      avatarId: row.avatar_id,
      frameId: row.frame_id,
      titleId: row.title_id,
      boardTheme: row.board_theme,
      pieceStyle: row.piece_style,
      soundEffect: row.sound_effect,
      updatedAt: row.updated_at,
    };
  }

  // Fallback default
  return {
    userId,
    avatarId: 'avatar_pawn_scout',
    frameId: 'frame_wood',
    titleId: 'title_pawn_pioneer',
    boardTheme: 'cartoon_candy',
    pieceStyle: 'cartoon',
    soundEffect: 'cartoon_pop',
    updatedAt: new Date().toISOString(),
  };
}

export function saveUserProfileCustomization(
  userId: string,
  data: Partial<Omit<UserProfileCustomization, 'userId' | 'updatedAt'>>
): UserProfileCustomization {
  const current = getUserProfileCustomization(userId);
  const updated: UserProfileCustomization = {
    userId,
    avatarId: data.avatarId ?? current.avatarId,
    frameId: data.frameId ?? current.frameId,
    titleId: data.titleId ?? current.titleId,
    boardTheme: data.boardTheme ?? current.boardTheme,
    pieceStyle: data.pieceStyle ?? current.pieceStyle,
    soundEffect: data.soundEffect ?? current.soundEffect,
    updatedAt: new Date().toISOString(),
  };

  runSql(
    `INSERT INTO user_profile_customizations (
      user_id, avatar_id, frame_id, title_id, board_theme, piece_style, sound_effect, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      avatar_id = excluded.avatar_id,
      frame_id = excluded.frame_id,
      title_id = excluded.title_id,
      board_theme = excluded.board_theme,
      piece_style = excluded.piece_style,
      sound_effect = excluded.sound_effect,
      updated_at = excluded.updated_at`,
    [
      updated.userId,
      updated.avatarId,
      updated.frameId,
      updated.titleId,
      updated.boardTheme,
      updated.pieceStyle,
      updated.soundEffect,
      updated.updatedAt,
    ]
  );

  return updated;
}

// ── Adventure Mode Queries & Actions ──────────────────────────────────────────

export function getUserTotalAdventureStars(userId: string): number {
  const row = queryOne<{ total: number }>(
    'SELECT SUM(stars) as total FROM adventure_progress WHERE user_id = ?',
    [userId]
  );
  return row?.total || 0;
}

export function getAdventureWorldsForUser(
  userId: string | null,
  isPremiumUser: boolean,
  isAdminUser = false,
  includeDisabled = false
): AdventureWorld[] {
  const worldsQuery =
    isAdminUser || includeDisabled
      ? 'SELECT * FROM adventure_worlds ORDER BY sort_order ASC, world_number ASC'
      : 'SELECT * FROM adventure_worlds WHERE is_published = 1 ORDER BY sort_order ASC, world_number ASC';
  const worlds = queryAll<Record<string, unknown>>(worldsQuery);

  const userStarsTotal = userId ? getUserTotalAdventureStars(userId) : 0;
  const userRow = userId
    ? queryOne<{ xp: number; state_json: string }>('SELECT xp, state_json FROM academy_users WHERE id = ?', [userId])
    : null;
  const userXpTotal = userRow?.xp || 0;
  const userUnlockedAchievements = new Set<string>();
  if (userId && userRow?.state_json) {
    try {
      const parsed = JSON.parse(userRow.state_json) as { achievements?: Array<{ id: string; unlocked: boolean }> };
      for (const a of parsed.achievements || []) {
        if (a.unlocked) userUnlockedAchievements.add(a.id);
      }
    } catch {
      // ignore
    }
    const customAch = queryAll<{ achievement_id: string }>(
      'SELECT achievement_id FROM adventure_user_custom_achievements WHERE user_id = ?',
      [userId]
    );
    for (const c of customAch) userUnlockedAchievements.add(c.achievement_id);
  }
  const config = getPhase3Config();

  const userClearedZenith = userId
    ? Boolean(
        queryOne<{ c: number }>(
          "SELECT COUNT(*) as c FROM adventure_progress WHERE user_id = ? AND (level_id = 'w6_l5_zenith_boss' OR world_id = 'world_grandmaster_castle') AND stars > 0",
          [userId]
        )?.c
      )
    : false;

  const userClearedSpaceChess = userId
    ? Boolean(
        queryOne<{ c: number }>(
          "SELECT COUNT(*) as c FROM adventure_progress WHERE user_id = ? AND level_id = 'space_l5_final_frontier' AND stars > 0",
          [userId]
        )?.c
      )
    : false;

  let userCompletedEndgameWorld = false;
  if (userId) {
    const pubEg = queryOne<{ c: number }>(
      'SELECT COUNT(*) as c FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1',
      [ENDGAME_WORLD_ID]
    );
    const doneEg = queryOne<{ c: number }>(
      `SELECT COUNT(DISTINCT ap.level_id) as c
       FROM adventure_progress ap
       JOIN adventure_levels al ON al.id = ap.level_id
       WHERE ap.user_id = ? AND ap.world_id = ? AND ap.stars > 0 AND COALESCE(al.is_published, 1) = 1`,
      [userId, ENDGAME_WORLD_ID]
    );
    userCompletedEndgameWorld = (pubEg?.c || 0) > 0 && (doneEg?.c || 0) >= (pubEg?.c || 0);
  }

  const overrides = new Map<string, 'grant' | 'revoke'>();
  if (userId) {
    const ovRows = queryAll<{ world_id: string; access_mode: string }>(
      'SELECT world_id, access_mode FROM adventure_world_access_overrides WHERE user_id = ?',
      [userId]
    );
    for (const ov of ovRows) {
      if (ov.access_mode === 'grant' || ov.access_mode === 'revoke') {
        overrides.set(ov.world_id, ov.access_mode);
      }
    }
  }

  const completedWorldsSet = new Set<string>();
  if (userId) {
    for (const wItem of worlds) {
      const wId = String(wItem.id);
      const totalL =
        queryOne<{ c: number }>(
          'SELECT COUNT(*) as c FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1',
          [wId]
        )?.c || 0;
      const doneL =
        queryOne<{ c: number }>(
          'SELECT COUNT(DISTINCT level_id) as c FROM adventure_progress WHERE user_id = ? AND world_id = ? AND stars > 0',
          [userId, wId]
        )?.c || 0;
      if (totalL > 0 && doneL >= totalL) completedWorldsSet.add(wId);
    }
  }

  let prevWorldCompleted = true;
  const nowMs = Date.now();

  const mapped: AdventureWorld[] = [];
  for (const w of worlds) {
    const worldId = String(w.id);
    const isActive = w.is_active === undefined || w.is_active === null ? true : Boolean(w.is_active);
    const startsAt = w.starts_at ? String(w.starts_at) : null;
    const endsAt = w.ends_at ? String(w.ends_at) : null;

    if (!isAdminUser && !includeDisabled) {
      if (!isActive) continue;
      if (startsAt && new Date(startsAt).getTime() > nowMs) continue;
      if (endsAt && new Date(endsAt).getTime() < nowMs) continue;
      if (worldId === ENDGAME_WORLD_ID && !config.endgameWorldEnabled) continue;
    }

    const levelStats = queryOne<{ count: number }>(
      isAdminUser || includeDisabled
        ? 'SELECT COUNT(*) as count FROM adventure_levels WHERE world_id = ?'
        : 'SELECT COUNT(*) as count FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1',
      [worldId]
    );

    let userStars = 0;
    let userCompletedCount = 0;
    if (userId) {
      const prog = queryOne<{ stars: number; comp: number }>(
        'SELECT SUM(stars) as stars, COUNT(*) as comp FROM adventure_progress WHERE user_id = ? AND world_id = ? AND stars > 0',
        [userId, worldId]
      );
      userStars = prog?.stars || 0;
      userCompletedCount = prog?.comp || 0;
    }

    const worldNumber = Number(w.world_number || 1);
    const isPremium = Boolean(w.is_premium);
    const unlockType = String(w.unlock_type || 'sequential');
    const requiredXp = Number(w.required_xp || 0);
    const requiredAch = w.required_achievement_id ? String(w.required_achievement_id) : null;
    const prereqWorldId = w.prereq_world_id ? String(w.prereq_world_id) : null;
    const effectiveReqStars =
      worldId === ENDGAME_WORLD_ID ? config.endgameWorldRequiredStars : Number(w.required_stars || 0);
    const meetsStars = userStarsTotal >= effectiveReqStars;
    const meetsPremium = !isPremium || isPremiumUser || worldNumber <= config.freeWorldsLimit;
    const meetsXp = requiredXp <= 0 || userXpTotal >= requiredXp;
    const meetsAch = !requiredAch || userUnlockedAchievements.has(requiredAch);
    const meetsPrereq = !prereqWorldId || completedWorldsSet.has(prereqWorldId);

    let isUnlocked = false;
    if (isAdminUser) {
      isUnlocked = true;
    } else if (unlockType === 'manual') {
      isUnlocked = false;
    } else if (unlockType === 'free') {
      isUnlocked = meetsPrereq && meetsXp && meetsAch && meetsStars;
    } else if (unlockType === 'premium') {
      isUnlocked = isPremiumUser && meetsPrereq;
    } else if (unlockType === 'xp') {
      isUnlocked = meetsXp && meetsPrereq && meetsPremium;
    } else if (unlockType === 'achievement') {
      isUnlocked = meetsAch && meetsPrereq && meetsPremium;
    } else if (worldNumber === 1) {
      isUnlocked = true;
    } else if (worldId === 'world_space_chess' || worldNumber === 7) {
      isUnlocked = userClearedZenith || isPremiumUser || meetsStars || userStarsTotal >= 20;
    } else if (worldId === ENDGAME_WORLD_ID || worldNumber === 8) {
      isUnlocked =
        (meetsStars || userClearedSpaceChess || userClearedZenith || isPremiumUser) &&
        meetsPremium &&
        meetsPrereq;
    } else if (worldId === SOVEREIGN_GAUNTLET_WORLD_ID || worldNumber === 9) {
      isUnlocked = userCompletedEndgameWorld;
    } else {
      isUnlocked = (meetsStars || prevWorldCompleted || isPremiumUser) && meetsPremium && meetsPrereq && meetsXp && meetsAch;
    }

    const accessOverride = overrides.get(worldId) ?? null;
    if (!isAdminUser) {
      if (accessOverride === 'grant') isUnlocked = true;
      if (accessOverride === 'revoke') isUnlocked = false;
    }

    // Secret worlds hidden until unlocked unless admin or user already has override/progress
    if (Boolean(w.is_secret) && !isUnlocked && !isAdminUser && !includeDisabled) {
      continue;
    }

    prevWorldCompleted = userCompletedCount >= (levelStats?.count || 1);

    let parsedVis = { ...DEFAULT_WORLD_VISUAL_CONFIG };
    try {
      const v = JSON.parse(String(w.visual_config_json || '{}'));
      parsedVis = { ...DEFAULT_WORLD_VISUAL_CONFIG, ...v };
    } catch {
      // keep default
    }

    mapped.push({
      id: worldId,
      worldNumber,
      title: String(w.title),
      subtitle: String(w.subtitle || ''),
      description: String(w.description || ''),
      themeColor: String(w.theme_color || '#10B981'),
      bannerImage: String(w.banner_image || ''),
      requiredStars: effectiveReqStars,
      isPremium,
      isPublished: Boolean(w.is_published),
      sortOrder: Number(w.sort_order || 0),
      icon: String(w.icon || 'Compass'),
      difficultyLevel: String(w.difficulty_level || 'Progressive'),
      recommendedSkill: String(w.recommended_skill || 'All Levels'),
      introTitle: String(w.intro_title || ''),
      introBody: String(w.intro_body || ''),
      introImage: String(w.intro_image || ''),
      completionRewardXp: Number(w.completion_reward_xp ?? 150),
      completionRewardPoints: Number(w.completion_reward_points ?? 75),
      unlockType,
      pointsCost: Number(w.points_cost ?? 0),
      requiredXp,
      requiredAchievementId: requiredAch,
      prereqWorldId,
      isSecret: Boolean(w.is_secret),
      isActive,
      startsAt,
      endsAt,
      visualConfig: parsedVis,
      levelsCount: levelStats?.count || 0,
      userStars,
      userCompletedCount,
      isUnlocked,
      accessOverride,
    });
  }

  return mapped;
}

export function getAdventureLevelsForWorld(
  worldId: string,
  userId: string | null,
  includeUnpublished = false
): AdventureLevel[] {
  const publishFilter = includeUnpublished ? '' : 'AND COALESCE(is_published, 1) = 1';
  const levels = queryAll<Record<string, unknown>>(
    `SELECT * FROM adventure_levels WHERE world_id = ? ${publishFilter} ORDER BY sort_order ASC, level_number ASC`,
    [worldId]
  );

  const userProgressMap = new Map<string, { stars: number; score: number }>();
  const levelOverrideMap = new Map<string, 'grant' | 'revoke'>();
  if (userId) {
    const progs = queryAll<{ level_id: string; stars: number; score: number }>(
      'SELECT level_id, stars, score FROM adventure_progress WHERE user_id = ? AND world_id = ?',
      [userId, worldId]
    );
    for (const p of progs) {
      userProgressMap.set(p.level_id, { stars: p.stars, score: p.score });
    }
    const loRows = queryAll<{ level_id: string; access_mode: string }>(
      'SELECT level_id, access_mode FROM adventure_level_access_overrides WHERE user_id = ?',
      [userId]
    );
    for (const lo of loRows) {
      if (lo.access_mode === 'grant' || lo.access_mode === 'revoke') {
        levelOverrideMap.set(lo.level_id, lo.access_mode);
      }
    }
  }

  return levels.map((lvl) => {
    const id = String(lvl.id);
    const prog = userProgressMap.get(id);
    let briefing: EndgameBriefing | null = null;
    let postgame: EndgamePostGameNotes | null = null;
    try {
      const parsedB = JSON.parse(String(lvl.briefing_json || '{}'));
      if (parsedB && parsedB.endgameType) briefing = parsedB as EndgameBriefing;
    } catch {
      briefing = null;
    }
    try {
      const parsedP = JSON.parse(String(lvl.postgame_json || '{}'));
      if (parsedP && parsedP.goodPlayNote) postgame = parsedP as EndgamePostGameNotes;
    } catch {
      postgame = null;
    }
    let starRulesOverride: AdventureStarRulesOverride | undefined;
    try {
      const s = JSON.parse(String(lvl.star_rules_json || '{}'));
      if (s && s.enabled) starRulesOverride = s as AdventureStarRulesOverride;
    } catch {
      starRulesOverride = undefined;
    }
    let unlockConditions: { requiredLevelIds: string[]; requiredStars: number; manualOnly: boolean } | undefined;
    try {
      const u = JSON.parse(String(lvl.unlock_conditions_json || '{}'));
      if (u && (u.requiredLevelIds?.length || u.requiredStars || u.manualOnly)) {
        unlockConditions = {
          requiredLevelIds: u.requiredLevelIds || [],
          requiredStars: u.requiredStars || 0,
          manualOnly: Boolean(u.manualOnly),
        };
      }
    } catch {
      unlockConditions = undefined;
    }
    let subChallenges: AdventureSubChallenge[] = [];
    try {
      const sc = JSON.parse(String(lvl.sub_challenges_json || '[]'));
      if (Array.isArray(sc)) subChallenges = sc;
    } catch {
      subChallenges = [];
    }
    let learningContent: AdventureLearningContent | undefined;
    try {
      const lc = JSON.parse(String(lvl.learning_content_json || '{}'));
      if (lc && Object.keys(lc).length > 0) learningContent = lc as AdventureLearningContent;
    } catch {
      learningContent = undefined;
    }

    return {
      id,
      worldId: String(lvl.world_id),
      levelNumber: Number(lvl.level_number || 1),
      title: String(lvl.title),
      concept: String(lvl.concept || ''),
      lore: String(lvl.lore || ''),
      learningObjective: String(lvl.learning_objective || ''),
      fenStart: String(lvl.fen_start),
      playerColor: (lvl.player_color === 'b' ? 'b' : 'w') as 'w' | 'b',
      solutionMoves: JSON.parse(String(lvl.solution_moves_json || '[]')),
      acceptableLines: JSON.parse(String(lvl.acceptable_lines_json || '[]')),
      hints: JSON.parse(String(lvl.hints_json || '[]')),
      explanation: String(lvl.explanation || ''),
      xpReward: Number(lvl.xp_reward ?? 35),
      pointsReward: Number(lvl.points_reward ?? 15),
      unlockItemId: lvl.unlock_item_id ? String(lvl.unlock_item_id) : null,
      sortOrder: Number(lvl.sort_order ?? 0),
      playMode: (lvl.play_mode === 'ai_game' ? 'ai_game' : 'puzzle') as 'puzzle' | 'ai_game',
      levelType: String(lvl.level_type || ''),
      difficultyRank: (lvl.difficulty_rank || '') as EndgameDifficultyRank | '',
      difficultyTier: String(lvl.difficulty_tier || ''),
      aiDifficulty: (lvl.ai_difficulty || '') as EndgameAiDifficulty | '',
      aiStyle: String(lvl.ai_style || 'balanced'),
      aiDepthOverride: Number(lvl.ai_depth_override ?? 0),
      aiThinkMs: Number(lvl.ai_think_ms ?? 450),
      objectiveType: (lvl.objective_type === 'defend' ? 'defend' : 'win') as 'win' | 'defend',
      timeLimitSec: Number(lvl.time_limit_sec ?? 0),
      moveLimit: Number(lvl.move_limit ?? 0),
      mistakeAllowance: Number(lvl.mistake_allowance ?? 3),
      isPublished: lvl.is_published !== 0,
      isHidden: Boolean(lvl.is_hidden),
      isBonus: Boolean(lvl.is_bonus),
      completionMessage: String(lvl.completion_message || ''),
      tutorialText: String(lvl.tutorial_text || ''),
      briefing,
      postgame,
      starRulesOverride,
      unlockConditions,
      subChallenges,
      learningContent,
      accessOverride: levelOverrideMap.get(id) ?? null,
      userStars: prog?.stars ?? 0,
      userScore: prog?.score ?? 0,
      userCompleted: (prog?.stars ?? 0) > 0,
    };
  });
}

export function computeEndgameStars(
  accuracy: number,
  hintsUsed: number,
  rules: EndgameStarRules = getPhase3Config().endgameStarRules
): number {
  if (hintsUsed <= rules.threeStarMaxHints && accuracy >= rules.threeStarMinAccuracy) return 3;
  if (hintsUsed <= rules.twoStarMaxHints && accuracy >= rules.twoStarMinAccuracy) return 2;
  return 1;
}

export function recordAdventureLevelAttempt(input: {
  userId: string;
  worldId: string;
  levelId: string;
  starsEarned: number;
  hintsUsed: number;
  movesTaken: number;
  accuracy?: number;
  durationSec?: number;
}): {
  isFirstCompletion: boolean;
  improvedStars: number;
  xpAwarded: number;
  pointsAwarded: number;
  unlockedItemName: string | null;
} {
  const existing = queryOne<{ stars: number }>(
    'SELECT stars FROM adventure_progress WHERE user_id = ? AND level_id = ?',
    [input.userId, input.levelId]
  );

  const prevStars = existing?.stars || 0;
  const isFirstCompletion = prevStars === 0 && input.starsEarned > 0;
  const improvedStars = Math.max(0, input.starsEarned - prevStars);
  const now = new Date().toISOString();

  const level = queryOne<{
    xp_reward: number;
    points_reward: number;
    unlock_item_id: string | null;
  }>('SELECT xp_reward, points_reward, unlock_item_id FROM adventure_levels WHERE id = ?', [input.levelId]);

  const config = getPhase3Config();
  let xpAwarded = 0;
  let pointsAwarded = 0;
  let unlockedItemName: string | null = null;

  const mults = getActiveAdventureMultipliers(input.worldId);

  if (isFirstCompletion) {
    xpAwarded += Math.round((level?.xp_reward || config.levelCompletionXpBonus) * mults.xpMultiplier);
    pointsAwarded += Math.round((level?.points_reward || config.levelCompletionPointsBonus) * mults.pointsMultiplier);
  }
  if (input.starsEarned === 3 && prevStars < 3) {
    xpAwarded += Math.round(config.threeStarBonusXp * mults.xpMultiplier);
    pointsAwarded += Math.round(config.threeStarBonusPoints * mults.pointsMultiplier);
  }

  // Update or insert progress
  const finalStars = Math.max(prevStars, input.starsEarned);
  const calcScore =
    typeof input.accuracy === 'number' && input.accuracy > 0
      ? Math.max(100, Math.round(input.accuracy * 10) + finalStars * 100 - input.hintsUsed * 50)
      : Math.max(100, 1000 - input.hintsUsed * 150 - Math.max(0, input.movesTaken - 5) * 50);

  runSql(
    `INSERT INTO adventure_progress (
      id, user_id, world_id, level_id, stars, score, hints_used, moves_taken, duration_sec, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, level_id) DO UPDATE SET
      stars = MAX(stars, excluded.stars),
      score = MAX(score, excluded.score),
      hints_used = MIN(hints_used, excluded.hints_used),
      moves_taken = MIN(moves_taken, excluded.moves_taken),
      duration_sec = CASE WHEN excluded.duration_sec > 0 AND (duration_sec = 0 OR excluded.duration_sec < duration_sec) THEN excluded.duration_sec ELSE duration_sec END,
      attempts_count = COALESCE(attempts_count, 1) + 1,
      completed_at = excluded.completed_at`,
    [
      `adv_${input.userId}_${input.levelId}`,
      input.userId,
      input.worldId,
      input.levelId,
      finalStars,
      calcScore,
      input.hintsUsed,
      input.movesTaken,
      Math.max(0, Math.round(input.durationSec || 0)),
      now,
    ]
  );

  // If milestone level unlocks an item, unlock it idempotently
  if (level?.unlock_item_id && input.starsEarned > 0) {
    const unlockedNow = unlockItemForUser(input.userId, level.unlock_item_id, 'adventure_star');
    if (unlockedNow || isFirstCompletion) {
      const it = queryOne<{ name: string }>('SELECT name FROM customization_items WHERE id = ?', [level.unlock_item_id]);
      if (it) unlockedItemName = it.name;
    }
  }

  return {
    isFirstCompletion,
    improvedStars,
    xpAwarded,
    pointsAwarded,
    unlockedItemName,
  };
}

export function saveAdventureActiveGame(input: {
  userId: string;
  levelId: string;
  worldId: string;
  fen: string;
  moves: string[];
  evalHistory: number[];
  hintsUsed: number;
}): void {
  const now = new Date().toISOString();
  runSql(
    `INSERT INTO adventure_active_games (
      user_id, level_id, world_id, fen, moves_json, eval_history_json, hints_used, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, level_id) DO UPDATE SET
      fen = excluded.fen,
      moves_json = excluded.moves_json,
      eval_history_json = excluded.eval_history_json,
      hints_used = excluded.hints_used,
      updated_at = excluded.updated_at`,
    [
      input.userId,
      input.levelId,
      input.worldId,
      input.fen,
      JSON.stringify(input.moves),
      JSON.stringify(input.evalHistory),
      Math.max(0, input.hintsUsed),
      now,
    ]
  );
}

export function getAdventureActiveGame(
  userId: string,
  levelId: string
): { fen: string; moves: string[]; evalHistory: number[]; hintsUsed: number; updatedAt: string } | null {
  const row = queryOne<{
    fen: string;
    moves_json: string;
    eval_history_json: string;
    hints_used: number;
    updated_at: string;
  }>('SELECT fen, moves_json, eval_history_json, hints_used, updated_at FROM adventure_active_games WHERE user_id = ? AND level_id = ?', [
    userId,
    levelId,
  ]);
  if (!row) return null;
  return {
    fen: row.fen,
    moves: JSON.parse(row.moves_json || '[]'),
    evalHistory: JSON.parse(row.eval_history_json || '[]'),
    hintsUsed: row.hints_used || 0,
    updatedAt: row.updated_at,
  };
}

export function deleteAdventureActiveGame(userId: string, levelId: string): void {
  runSql('DELETE FROM adventure_active_games WHERE user_id = ? AND level_id = ?', [userId, levelId]);
}

export function logAdventureAttempt(input: {
  userId: string;
  worldId: string;
  levelId: string;
  aiDifficulty: string;
  outcome: 'win' | 'draw' | 'loss';
  stars: number;
  accuracy: number;
  hintsUsed: number;
  movesTaken: number;
  durationSec?: number;
  abandoned?: boolean;
}): void {
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  runSql(
    `INSERT INTO adventure_attempt_logs (
      id, user_id, world_id, level_id, ai_difficulty, outcome, stars, accuracy, hints_used, moves_taken, duration_sec, abandoned, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.userId,
      input.worldId,
      input.levelId,
      input.aiDifficulty,
      input.outcome,
      input.stars,
      Math.max(0, Math.min(100, Math.round(input.accuracy))),
      Math.max(0, input.hintsUsed),
      Math.max(0, input.movesTaken),
      Math.max(0, Math.round(input.durationSec || 0)),
      input.abandoned ? 1 : 0,
      new Date().toISOString(),
    ]
  );
}

export function evaluateEndgameAchievementsAndTitle(
  userId: string,
  loadUserState: (id: string) => AcademyUser | null,
  saveUserStateToDb: (id: string, state: AcademyUser, role: 'learner' | 'admin') => AcademyUser
): {
  newlyUnlockedAchievements: Array<{ id: string; title: string; xpBonus: number }>;
  unlockedTitleName: string | null;
} {
  const completedRows = queryAll<{ level_id: string; stars: number }>(
    'SELECT level_id, stars FROM adventure_progress WHERE user_id = ? AND world_id = ? AND stars > 0',
    [userId, ENDGAME_WORLD_ID]
  );
  const completedIds = new Set(completedRows.map((r) => r.level_id));
  const publishedEndgameLvls = queryAll<{ id: string }>(
    'SELECT id FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1',
    [ENDGAME_WORLD_ID]
  );

  const earnedKeys = new Set<string>();
  if (completedIds.size >= 1) earnedKeys.add('eg_apprentice');
  if (completedIds.has('eg_l1_king_pawn') && completedIds.has('eg_l5_advanced_pawns')) {
    earnedKeys.add('eg_pawn_master');
  }
  if (completedIds.has('eg_l2_rook_intro') && completedIds.has('eg_l6_advanced_rooks')) {
    earnedKeys.add('eg_rook_specialist');
  }
  if (
    ['eg_l1_king_pawn', 'eg_l2_rook_intro', 'eg_l3_knight_bishop', 'eg_l4_material_advantage', 'eg_l5_advanced_pawns', 'eg_l6_advanced_rooks'].every(
      (id) => completedIds.has(id)
    )
  ) {
    earnedKeys.add('eg_expert');
  }
  if (completedIds.has('eg_l8_defensive_mastery')) {
    earnedKeys.add('eg_master_defender');
  }
  if (completedIds.has('eg_l9_gm_calculation') && completedIds.has('eg_l10_ultimate_challenge')) {
    earnedKeys.add('eg_gm_champion');
  }
  const allCompleted =
    publishedEndgameLvls.length > 0 && publishedEndgameLvls.every((l) => completedIds.has(l.id));
  if (allCompleted) {
    earnedKeys.add('eg_world_conqueror');
  }

  let unlockedTitleName: string | null = null;
  if (allCompleted) {
    const unlockedNow = unlockItemForUser(userId, ENDGAME_TITLE_ITEM.id, 'endgame_world_conqueror');
    if (unlockedNow) unlockedTitleName = ENDGAME_TITLE_ITEM.name;
  }

  const user = loadUserState(userId);
  if (!user) return { newlyUnlockedAchievements: [], unlockedTitleName };

  const now = new Date().toISOString();
  const newlyUnlockedAchievements: Array<{ id: string; title: string; xpBonus: number }> = [];
  let bonusXpTotal = 0;

  const updatedAchievements = (user.achievements || []).map((a) => {
    if (earnedKeys.has(a.id) && !a.unlocked) {
      newlyUnlockedAchievements.push({ id: a.id, title: a.title, xpBonus: a.xpBonus });
      bonusXpTotal += a.xpBonus || 0;
      return { ...a, unlocked: true, unlockedAt: now };
    }
    return a;
  });

  if (newlyUnlockedAchievements.length > 0) {
    user.achievements = updatedAchievements;
    user.xp = (user.xp || 0) + bonusXpTotal;
    saveUserStateToDb(userId, user, user.role);
  }

  return { newlyUnlockedAchievements, unlockedTitleName };
}

export function evaluateSovereignGauntletRewards(
  userId: string,
  loadUserState: (id: string) => AcademyUser | null,
  saveUserStateToDb: (id: string, state: AcademyUser, role: 'learner' | 'admin') => void
): {
  newlyUnlockedAchievements: Array<{ id: string; title: string; xpBonus: number }>;
  unlockedTitleName: string | null;
} {
  const completedRows = queryAll<{ level_id: string }>(
    'SELECT level_id FROM adventure_progress WHERE user_id = ? AND world_id = ? AND stars > 0',
    [userId, SOVEREIGN_GAUNTLET_WORLD_ID]
  );
  const completedIds = new Set(completedRows.map((r) => r.level_id));
  const publishedLvls = queryAll<{ id: string }>(
    'SELECT id FROM adventure_levels WHERE world_id = ? AND COALESCE(is_published, 1) = 1',
    [SOVEREIGN_GAUNTLET_WORLD_ID]
  );
  const allCompleted = publishedLvls.length > 0 && publishedLvls.every((l) => completedIds.has(l.id));
  if (!allCompleted) return { newlyUnlockedAchievements: [], unlockedTitleName: null };

  let unlockedTitleName: string | null = null;
  const unlockedNow = unlockItemForUser(userId, SOVEREIGN_TITLE_ITEM.id, 'sovereign_gauntlet_champion');
  if (unlockedNow) unlockedTitleName = SOVEREIGN_TITLE_ITEM.name;

  const user = loadUserState(userId);
  if (!user) return { newlyUnlockedAchievements: [], unlockedTitleName };

  const now = new Date().toISOString();
  const newlyUnlockedAchievements: Array<{ id: string; title: string; xpBonus: number }> = [];
  let bonusXpTotal = 0;

  const updatedAchievements = (user.achievements || []).map((a) => {
    if (a.id === 'sg_gauntlet_victor' && !a.unlocked) {
      newlyUnlockedAchievements.push({ id: a.id, title: a.title, xpBonus: a.xpBonus });
      bonusXpTotal += a.xpBonus || 0;
      return { ...a, unlocked: true, unlockedAt: now };
    }
    return a;
  });

  if (newlyUnlockedAchievements.length > 0) {
    user.achievements = updatedAchievements;
    user.xp = (user.xp || 0) + bonusXpTotal;
    saveUserStateToDb(userId, user, user.role);
  }

  return { newlyUnlockedAchievements, unlockedTitleName };
}

export function getEndgameWorldAdminOverview(): {
  config: Phase3Config;
  world: AdventureWorld | null;
  levels: AdventureLevel[];
  analytics: {
    totalCompletions: number;
    totalAttempts: number;
    uniquePlayers: number;
    avgAccuracy: number;
    levelStats: Array<{
      levelId: string;
      title: string;
      levelNumber: number;
      aiDifficulty: string;
      completedUsers: number;
      avgStars: number;
      attempts: number;
      wins: number;
      draws: number;
      losses: number;
      winRatePct: number;
      avgAccuracy: number;
    }>;
    difficultyStats: Array<{
      aiDifficulty: string;
      attempts: number;
      wins: number;
      draws: number;
      losses: number;
      winRatePct: number;
      avgAccuracy: number;
    }>;
    playerStats: Array<{
      userId: string;
      name: string;
      email: string;
      completedCount: number;
      starsTotal: number;
      attemptsCount: number;
      avgAccuracy: number;
      hasTitle: boolean;
      accessOverride: 'grant' | 'revoke' | null;
    }>;
  };
} {
  const config = getPhase3Config();
  const worldRow = queryOne<{
    id: string;
    world_number: number;
    title: string;
    subtitle: string;
    description: string;
    theme_color: string;
    banner_image: string;
    required_stars: number;
    is_premium: number;
    is_published: number;
    sort_order: number;
  }>('SELECT * FROM adventure_worlds WHERE id = ?', [ENDGAME_WORLD_ID]);

  const levels = getAdventureLevelsForWorld(ENDGAME_WORLD_ID, null, true);

  const totalCompRow = queryOne<{ c: number }>(
    'SELECT COUNT(*) as c FROM adventure_progress WHERE world_id = ? AND stars > 0',
    [ENDGAME_WORLD_ID]
  );
  const totalAttRow = queryOne<{ c: number; avgAcc: number }>(
    'SELECT COUNT(*) as c, COALESCE(AVG(accuracy), 0) as avgAcc FROM adventure_attempt_logs WHERE world_id = ?',
    [ENDGAME_WORLD_ID]
  );
  const uniquePlayersRow = queryOne<{ c: number }>(
    `SELECT COUNT(DISTINCT user_id) as c FROM (
      SELECT user_id FROM adventure_progress WHERE world_id = ?
      UNION
      SELECT user_id FROM adventure_attempt_logs WHERE world_id = ?
    )`,
    [ENDGAME_WORLD_ID, ENDGAME_WORLD_ID]
  );

  const levelStats = levels.map((lvl) => {
    const progRow = queryOne<{ comp: number; avgStars: number }>(
      'SELECT COUNT(*) as comp, COALESCE(AVG(stars), 0) as avgStars FROM adventure_progress WHERE level_id = ? AND stars > 0',
      [lvl.id]
    );
    const attRow = queryOne<{
      att: number;
      wins: number;
      draws: number;
      losses: number;
      avgAcc: number;
    }>(
      `SELECT
        COUNT(*) as att,
        SUM(CASE WHEN outcome = 'win' THEN 1 ELSE 0 END) as wins,
        SUM(CASE WHEN outcome = 'draw' THEN 1 ELSE 0 END) as draws,
        SUM(CASE WHEN outcome = 'loss' THEN 1 ELSE 0 END) as losses,
        COALESCE(AVG(accuracy), 0) as avgAcc
       FROM adventure_attempt_logs WHERE level_id = ?`,
      [lvl.id]
    );
    const attCount = attRow?.att || 0;
    const wins = attRow?.wins || 0;
    const draws = attRow?.draws || 0;
    const losses = attRow?.losses || 0;
    const successCount = lvl.objectiveType === 'defend' ? wins + draws : wins;
    return {
      levelId: lvl.id,
      title: lvl.title,
      levelNumber: lvl.levelNumber,
      aiDifficulty: lvl.aiDifficulty || 'beginner',
      completedUsers: progRow?.comp || 0,
      avgStars: Math.round((progRow?.avgStars || 0) * 10) / 10,
      attempts: attCount,
      wins,
      draws,
      losses,
      winRatePct: attCount > 0 ? Math.round((successCount / attCount) * 100) : 0,
      avgAccuracy: Math.round(attRow?.avgAcc || 0),
    };
  });

  const diffRows = queryAll<{
    ai_difficulty: string;
    att: number;
    wins: number;
    draws: number;
    losses: number;
    avgAcc: number;
  }>(
    `SELECT
      COALESCE(NULLIF(ai_difficulty, ''), 'unspecified') as ai_difficulty,
      COUNT(*) as att,
      SUM(CASE WHEN outcome = 'win' THEN 1 ELSE 0 END) as wins,
      SUM(CASE WHEN outcome = 'draw' THEN 1 ELSE 0 END) as draws,
      SUM(CASE WHEN outcome = 'loss' THEN 1 ELSE 0 END) as losses,
      COALESCE(AVG(accuracy), 0) as avgAcc
     FROM adventure_attempt_logs
     WHERE world_id = ?
     GROUP BY ai_difficulty`,
    [ENDGAME_WORLD_ID]
  );

  const playerRows = queryAll<{
    id: string;
    name: string;
    email: string;
  }>('SELECT id, name, email FROM academy_users ORDER BY updated_at DESC LIMIT 50');

  const playerStats = playerRows.map((u) => {
    const prog = queryOne<{ comp: number; stars: number }>(
      'SELECT COUNT(*) as comp, COALESCE(SUM(stars), 0) as stars FROM adventure_progress WHERE user_id = ? AND world_id = ? AND stars > 0',
      [u.id, ENDGAME_WORLD_ID]
    );
    const att = queryOne<{ c: number; avgAcc: number }>(
      'SELECT COUNT(*) as c, COALESCE(AVG(accuracy), 0) as avgAcc FROM adventure_attempt_logs WHERE user_id = ? AND world_id = ?',
      [u.id, ENDGAME_WORLD_ID]
    );
    const titleOwned = Boolean(
      queryOne('SELECT item_id FROM user_unlocked_customizations WHERE user_id = ? AND item_id = ?', [
        u.id,
        ENDGAME_TITLE_ITEM.id,
      ])
    );
    const ov = queryOne<{ access_mode: string }>(
      'SELECT access_mode FROM adventure_world_access_overrides WHERE user_id = ? AND world_id = ?',
      [u.id, ENDGAME_WORLD_ID]
    );
    return {
      userId: u.id,
      name: u.name,
      email: u.email,
      completedCount: prog?.comp || 0,
      starsTotal: prog?.stars || 0,
      attemptsCount: att?.c || 0,
      avgAccuracy: Math.round(att?.avgAcc || 0),
      hasTitle: titleOwned,
      accessOverride: (ov?.access_mode === 'grant' || ov?.access_mode === 'revoke' ? ov.access_mode : null) as
        | 'grant'
        | 'revoke'
        | null,
    };
  });

  return {
    config,
    world: worldRow
      ? {
          id: worldRow.id,
          worldNumber: worldRow.world_number,
          title: worldRow.title,
          subtitle: worldRow.subtitle,
          description: worldRow.description,
          themeColor: worldRow.theme_color,
          bannerImage: worldRow.banner_image,
          requiredStars: config.endgameWorldRequiredStars,
          isPremium: Boolean(worldRow.is_premium),
          isPublished: config.endgameWorldEnabled && Boolean(worldRow.is_published),
          sortOrder: worldRow.sort_order,
          levelsCount: levels.length,
        }
      : null,
    levels,
    analytics: {
      totalCompletions: totalCompRow?.c || 0,
      totalAttempts: totalAttRow?.c || 0,
      uniquePlayers: uniquePlayersRow?.c || 0,
      avgAccuracy: Math.round(totalAttRow?.avgAcc || 0),
      levelStats,
      difficultyStats: diffRows.map((d) => ({
        aiDifficulty: d.ai_difficulty,
        attempts: d.att,
        wins: d.wins,
        draws: d.draws,
        losses: d.losses,
        winRatePct: d.att > 0 ? Math.round(((d.wins + d.draws) / d.att) * 100) : 0,
        avgAccuracy: Math.round(d.avgAcc || 0),
      })),
      playerStats,
    },
  };
}

export { ENDGAME_WORLD_ID };

export function setEndgameWorldUserAccessOverride(
  userId: string,
  mode: 'grant' | 'revoke' | 'clear'
): void {
  if (mode === 'clear') {
    runSql('DELETE FROM adventure_world_access_overrides WHERE user_id = ? AND world_id = ?', [
      userId,
      ENDGAME_WORLD_ID,
    ]);
    return;
  }
  const now = new Date().toISOString();
  runSql(
    `INSERT INTO adventure_world_access_overrides (user_id, world_id, access_mode, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, world_id) DO UPDATE SET
       access_mode = excluded.access_mode,
       updated_at = excluded.updated_at`,
    [userId, ENDGAME_WORLD_ID, mode, now]
  );
}

export function resetUserEndgameWorldProgress(
  userId: string,
  levelId?: string,
  loadUserState?: (id: string) => AcademyUser | null,
  saveUserStateToDb?: (id: string, state: AcademyUser, role: 'learner' | 'admin') => AcademyUser
): void {
  if (levelId) {
    runSql('DELETE FROM adventure_progress WHERE user_id = ? AND world_id = ? AND level_id = ?', [
      userId,
      ENDGAME_WORLD_ID,
      levelId,
    ]);
    runSql('DELETE FROM adventure_active_games WHERE user_id = ? AND world_id = ? AND level_id = ?', [
      userId,
      ENDGAME_WORLD_ID,
      levelId,
    ]);
    runSql('DELETE FROM adventure_attempt_logs WHERE user_id = ? AND world_id = ? AND level_id = ?', [
      userId,
      ENDGAME_WORLD_ID,
      levelId,
    ]);
  } else {
    runSql('DELETE FROM adventure_progress WHERE user_id = ? AND world_id = ?', [userId, ENDGAME_WORLD_ID]);
    runSql('DELETE FROM adventure_active_games WHERE user_id = ? AND world_id = ?', [userId, ENDGAME_WORLD_ID]);
    runSql('DELETE FROM adventure_attempt_logs WHERE user_id = ? AND world_id = ?', [userId, ENDGAME_WORLD_ID]);
    revokeItemFromUser(userId, ENDGAME_TITLE_ITEM.id);
    if (loadUserState && saveUserStateToDb) {
      const user = loadUserState(userId);
      if (user) {
        user.achievements = (user.achievements || []).map((a) =>
          a.id.startsWith('eg_') ? { ...a, unlocked: false, unlockedAt: undefined } : a
        );
        saveUserStateToDb(userId, user, user.role);
      }
    }
  }
}

export function getSovereignAnalysisAccessForUser(
  userId: string | null,
  role: 'learner' | 'admin' | null | undefined,
  isPremium: boolean
): SovereignAnalysisAccessInfo {
  const config = getPhase3Config().sovereignAnalysis;
  const isAdminUser = role === 'admin';
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const usedRow = userId
    ? queryOne<{ c: number }>(
        'SELECT COUNT(*) as c FROM sovereign_analysis_logs WHERE user_id = ? AND created_at >= ?',
        [userId, `${todayPrefix}T00:00:00`]
      )
    : { c: 0 };
  const usedToday = usedRow?.c || 0;

  if (isAdminUser) {
    return {
      config,
      tier: 'admin',
      allowed: true,
      usedToday,
      dailyLimit: null,
      remainingToday: null,
      features: {
        moveByMove: true,
        positionInsights: true,
        recommendedMoves: true,
        keyMoments: true,
        teachMe: true,
      },
    };
  }

  if (!config.enabled) {
    return {
      config,
      tier: isPremium ? 'pro' : userId ? 'free' : 'guest',
      allowed: false,
      reason: 'Game analysis is currently disabled by an administrator.',
      usedToday,
      dailyLimit: 0,
      remainingToday: 0,
      features: isPremium ? config.premiumFeatures : config.freeFeatures,
    };
  }

  if (isPremium) {
    const dailyLimit = config.unlimitedForPro ? null : Math.max(0, config.premiumDailyLimit);
    const remainingToday = dailyLimit === null ? null : Math.max(0, dailyLimit - usedToday);
    const allowed = remainingToday === null || remainingToday > 0;
    return {
      config,
      tier: 'pro',
      allowed,
      reason: allowed ? undefined : `Daily Pro analysis limit reached (${dailyLimit}/day).`,
      usedToday,
      dailyLimit,
      remainingToday,
      features: config.premiumFeatures,
    };
  }

  const freeLimit = Math.max(0, config.freeDailyLimit);
  const remainingToday = Math.max(0, freeLimit - usedToday);
  const allowed = freeLimit > 0 && remainingToday > 0;
  return {
    config,
    tier: userId ? 'free' : 'guest',
    allowed,
    reason:
      freeLimit === 0
        ? 'Sovereign Gauntlet game analysis requires a Pro subscription.'
        : allowed
          ? undefined
          : `Free daily analysis limit reached (${freeLimit}/day). Upgrade to Pro for expanded access.`,
    usedToday,
    dailyLimit: freeLimit,
    remainingToday,
    features: config.freeFeatures,
  };
}

export function recordSovereignAnalysisUsage(params: {
  userId: string;
  role: 'learner' | 'admin' | null | undefined;
  isPremium: boolean;
  levelId: string;
  movesAnalyzed: number;
  depthUsed: number;
  durationMs: number;
}): { ok: boolean; access: SovereignAnalysisAccessInfo } {
  const access = getSovereignAnalysisAccessForUser(params.userId, params.role, params.isPremium);
  if (!access.allowed) {
    return { ok: false, access };
  }
  const id = `sov_an_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  runSql(
    `INSERT INTO sovereign_analysis_logs (id, user_id, level_id, moves_analyzed, depth_used, duration_ms, tier, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.userId,
      params.levelId,
      Math.max(0, Math.round(params.movesAnalyzed)),
      Math.max(1, Math.min(4, Math.round(params.depthUsed))),
      Math.max(0, Math.round(params.durationMs)),
      access.tier,
      now,
    ]
  );
  return {
    ok: true,
    access: getSovereignAnalysisAccessForUser(params.userId, params.role, params.isPremium),
  };
}

export function getSovereignAnalysisAdminOverview(): {
  config: SovereignAnalysisConfig;
  metrics: {
    totalAnalyses: number;
    analysesToday: number;
    uniquePlayers: number;
    avgDurationMs: number;
    avgMovesAnalyzed: number;
    freeCount: number;
    proCount: number;
    adminCount: number;
  };
  recentLogs: Array<{
    id: string;
    userId: string;
    userName: string;
    userEmail: string;
    levelId: string;
    movesAnalyzed: number;
    depthUsed: number;
    durationMs: number;
    tier: string;
    createdAt: string;
  }>;
} {
  const config = getPhase3Config().sovereignAnalysis;
  const todayPrefix = new Date().toISOString().slice(0, 10);

  const totals = queryOne<{
    c: number;
    uniq: number;
    avgMs: number;
    avgMoves: number;
    freeC: number;
    proC: number;
    adminC: number;
  }>(
    `SELECT
      COUNT(*) as c,
      COUNT(DISTINCT user_id) as uniq,
      COALESCE(AVG(duration_ms), 0) as avgMs,
      COALESCE(AVG(moves_analyzed), 0) as avgMoves,
      SUM(CASE WHEN tier IN ('free', 'guest') THEN 1 ELSE 0 END) as freeC,
      SUM(CASE WHEN tier = 'pro' THEN 1 ELSE 0 END) as proC,
      SUM(CASE WHEN tier = 'admin' THEN 1 ELSE 0 END) as adminC
    FROM sovereign_analysis_logs`
  );
  const todayRow = queryOne<{ c: number }>(
    'SELECT COUNT(*) as c FROM sovereign_analysis_logs WHERE created_at >= ?',
    [`${todayPrefix}T00:00:00`]
  );
  const logRows = queryAll<{
    id: string;
    user_id: string;
    user_name: string | null;
    user_email: string | null;
    level_id: string;
    moves_analyzed: number;
    depth_used: number;
    duration_ms: number;
    tier: string;
    created_at: string;
  }>(
    `SELECT l.*, u.name as user_name, u.email as user_email
     FROM sovereign_analysis_logs l
     LEFT JOIN academy_users u ON u.id = l.user_id
     ORDER BY l.created_at DESC
     LIMIT 30`
  );

  return {
    config,
    metrics: {
      totalAnalyses: totals?.c || 0,
      analysesToday: todayRow?.c || 0,
      uniquePlayers: totals?.uniq || 0,
      avgDurationMs: Math.round(totals?.avgMs || 0),
      avgMovesAnalyzed: Math.round((totals?.avgMoves || 0) * 10) / 10,
      freeCount: totals?.freeC || 0,
      proCount: totals?.proC || 0,
      adminCount: totals?.adminC || 0,
    },
    recentLogs: logRows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name || r.user_id,
      userEmail: r.user_email || '',
      levelId: r.level_id,
      movesAnalyzed: r.moves_analyzed,
      depthUsed: r.depth_used,
      durationMs: r.duration_ms,
      tier: r.tier,
      createdAt: r.created_at,
    })),
  };
}

