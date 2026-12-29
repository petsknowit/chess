import { Chess } from 'chess.js';
import { getSetting, queryAll, queryOne, runSql, setSetting } from './chessDb.ts';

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
  levelsCount?: number;
  userStars?: number;
  userCompletedCount?: number;
  isUnlocked?: boolean;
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
}

export const DEFAULT_PHASE3_CONFIG: Phase3Config = {
  adventureModeEnabled: true,
  customizationEnabled: true,
  freeWorldsLimit: 3, // Worlds 1, 2, 3 free; 4, 5, 6 require Pro or special stars
  starsPerWorldUnlock: [0, 8, 18, 28, 38, 50],
  levelCompletionXpBonus: 35,
  levelCompletionPointsBonus: 15,
  threeStarBonusXp: 20,
  threeStarBonusPoints: 10,
};

export function getPhase3Config(): Phase3Config {
  const saved = getSetting<Partial<Phase3Config>>('phase3_config', {});
  return {
    ...DEFAULT_PHASE3_CONFIG,
    ...saved,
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

  seedPhase3Defaults();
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
            concept: 'Tactical Survival & Combinations',
            lore: 'Navigate a dangerous asteroid field where every move matters. Calculate sharp tactical blows under intense cosmic pressure!',
            learningObjective: 'Execute the crushing tactical blow Nxf7+ to shatter Black’s cosmic defenses.',
            fenStart: 'r1bqk2r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5',
            playerColor: 'w',
            solutionMoves: ['Nxf7'],
            hints: ['Look at the weak f7 square.', 'Sacrifice the knight on f7 with Nxf7!'],
            explanation: 'Nxf7 forks queen and rook while dragging the king into a fatal mating net.',
            xpReward: 80,
            pointsReward: 40,
          },
          {
            id: 'space_l2_nebula_fortress',
            levelNumber: 2,
            title: 'Nebula Fortress',
            concept: 'Strategic Warfare & Weak Squares',
            lore: 'Defend and conquer a futuristic cosmic fortress through deep positional pawn structure control.',
            learningObjective: 'Establish absolute space control by advancing d5 to clamp Black’s queenside counterplay.',
            fenStart: 'r3rk2/pp1b1ppp/1bn5/3p4/3P4/1BN2N2/PP3PPP/R3R1K1 w - - 0 16',
            playerColor: 'w',
            solutionMoves: [' Nxd5'],
            hints: ['Centralize your knight with Nxd5.'],
            explanation: 'Nxd5 exploits central dynamic tension and firmly cements White’s stellar advantage.',
            xpReward: 90,
            pointsReward: 45,
          },
          {
            id: 'space_l3_black_hole',
            levelNumber: 3,
            title: 'Black Hole',
            concept: 'Calculation Chamber & Forced Lines',
            lore: 'Survive the gravitational pull of a supermassive black hole where one inaccurate move drops you past the event horizon.',
            learningObjective: 'Calculate the accurate multi-move checkmating sequence starting with Re8+.',
            fenStart: '4r1k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Re8+'],
            hints: ['Deliver back-rank checkmate starting with Re8+!'],
            explanation: '1. Re8+ forces Rxe8, followed by checkmate.',
            xpReward: 100,
            pointsReward: 50,
          },
          {
            id: 'space_l4_galactic_warzone',
            levelNumber: 4,
            title: 'Galactic Warzone',
            concept: 'Advanced Endgame Technique',
            lore: 'Win difficult interstellar battles with limited material and precise king opposition.',
            learningObjective: 'Take the vital opposition square with Kd4 to outflank the defending Black King.',
            fenStart: '8/8/3k4/8/3K4/8/8/8 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Ke4'],
            hints: ['Maintain opposition by stepping Ke4.'],
            explanation: 'Taking opposition is the cornerstone of king and pawn endgame conversion.',
            xpReward: 120,
            pointsReward: 60,
          },
          {
            id: 'space_l5_final_frontier',
            levelNumber: 5,
            title: 'The Final Frontier',
            concept: 'Grandmaster Master Trial',
            lore: 'The ultimate test of everything you have learned across the universe. Claim your title as Galactic Grandmaster!',
            learningObjective: 'Deliver the legendary checkmate to conquer Space Chess and earn eternal glory!',
            fenStart: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
            playerColor: 'w',
            solutionMoves: ['Ra8#'],
            hints: ['The final galactic back-rank checkmate with Ra8#!'],
            explanation: 'Checkmate! You have conquered Space Chess, earned the Galactic Grandmaster title, and mastered the cosmos!',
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

export function getAdventureWorldsForUser(userId: string | null, isPremiumUser: boolean): AdventureWorld[] {
  const worlds = queryAll<{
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
  }>('SELECT * FROM adventure_worlds WHERE is_published = 1 ORDER BY sort_order ASC, world_number ASC');

  const userStarsTotal = userId ? getUserTotalAdventureStars(userId) : 0;
  const config = getPhase3Config();

  return worlds.map((w) => {
    const levelStats = queryOne<{ count: number }>(
      'SELECT COUNT(*) as count FROM adventure_levels WHERE world_id = ?',
      [w.id]
    );

    let userStars = 0;
    let userCompletedCount = 0;
    if (userId) {
      const prog = queryOne<{ stars: number; comp: number }>(
        'SELECT SUM(stars) as stars, COUNT(*) as comp FROM adventure_progress WHERE user_id = ? AND world_id = ? AND stars > 0',
        [userId, w.id]
      );
      userStars = prog?.stars || 0;
      userCompletedCount = prog?.comp || 0;
    }

    // World unlock logic:
    // 1. World 1 is always unlocked.
    // 2. Stars threshold must be met.
    // 3. Premium world requires isPremiumUser OR admin config.
    const meetsStars = userStarsTotal >= w.required_stars;
    const meetsPremium = !w.is_premium || isPremiumUser || w.world_number <= config.freeWorldsLimit;
    const isUnlocked = (w.world_number === 1 || meetsStars) && meetsPremium;

    return {
      id: w.id,
      worldNumber: w.world_number,
      title: w.title,
      subtitle: w.subtitle,
      description: w.description,
      themeColor: w.theme_color,
      bannerImage: w.banner_image,
      requiredStars: w.required_stars,
      isPremium: Boolean(w.is_premium),
      isPublished: Boolean(w.is_published),
      sortOrder: w.sort_order,
      levelsCount: levelStats?.count || 0,
      userStars,
      userCompletedCount,
      isUnlocked,
    };
  });
}

export function getAdventureLevelsForWorld(
  worldId: string,
  userId: string | null
): AdventureLevel[] {
  const levels = queryAll<{
    id: string;
    world_id: string;
    level_number: number;
    title: string;
    concept: string;
    lore: string;
    learning_objective: string;
    fen_start: string;
    player_color: string;
    solution_moves_json: string;
    acceptable_lines_json: string;
    hints_json: string;
    explanation: string;
    xp_reward: number;
    points_reward: number;
    unlock_item_id: string | null;
    sort_order: number;
  }>('SELECT * FROM adventure_levels WHERE world_id = ? ORDER BY sort_order ASC, level_number ASC', [worldId]);

  const userProgressMap = new Map<string, { stars: number; score: number }>();
  if (userId) {
    const progs = queryAll<{ level_id: string; stars: number; score: number }>(
      'SELECT level_id, stars, score FROM adventure_progress WHERE user_id = ? AND world_id = ?',
      [userId, worldId]
    );
    for (const p of progs) {
      userProgressMap.set(p.level_id, { stars: p.stars, score: p.score });
    }
  }

  return levels.map((lvl) => {
    const prog = userProgressMap.get(lvl.id);
    return {
      id: lvl.id,
      worldId: lvl.world_id,
      levelNumber: lvl.level_number,
      title: lvl.title,
      concept: lvl.concept,
      lore: lvl.lore,
      learningObjective: lvl.learning_objective,
      fenStart: lvl.fen_start,
      playerColor: (lvl.player_color === 'b' ? 'b' : 'w') as 'w' | 'b',
      solutionMoves: JSON.parse(lvl.solution_moves_json || '[]'),
      acceptableLines: JSON.parse(lvl.acceptable_lines_json || '[]'),
      hints: JSON.parse(lvl.hints_json || '[]'),
      explanation: lvl.explanation,
      xpReward: lvl.xp_reward,
      pointsReward: lvl.points_reward,
      unlockItemId: lvl.unlock_item_id,
      sortOrder: lvl.sort_order,
      userStars: prog?.stars ?? 0,
      userScore: prog?.score ?? 0,
      userCompleted: (prog?.stars ?? 0) > 0,
    };
  });
}

export function recordAdventureLevelAttempt(input: {
  userId: string;
  worldId: string;
  levelId: string;
  starsEarned: number;
  hintsUsed: number;
  movesTaken: number;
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

  if (isFirstCompletion) {
    xpAwarded += level?.xp_reward || config.levelCompletionXpBonus;
    pointsAwarded += level?.points_reward || config.levelCompletionPointsBonus;
  }
  if (input.starsEarned === 3 && prevStars < 3) {
    xpAwarded += config.threeStarBonusXp;
    pointsAwarded += config.threeStarBonusPoints;
  }

  // Update or insert progress
  const finalStars = Math.max(prevStars, input.starsEarned);
  const calcScore = Math.max(100, 1000 - input.hintsUsed * 150 - Math.max(0, input.movesTaken - 5) * 50);

  runSql(
    `INSERT INTO adventure_progress (
      id, user_id, world_id, level_id, stars, score, hints_used, moves_taken, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, level_id) DO UPDATE SET
      stars = MAX(stars, excluded.stars),
      score = MAX(score, excluded.score),
      hints_used = MIN(hints_used, excluded.hints_used),
      moves_taken = MIN(moves_taken, excluded.moves_taken),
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
      now,
    ]
  );

  // If milestone level unlocks an item, unlock it
  if (level?.unlock_item_id && isFirstCompletion) {
    unlockItemForUser(input.userId, level.unlock_item_id, 'adventure_star');
    const it = queryOne<{ name: string }>('SELECT name FROM customization_items WHERE id = ?', [level.unlock_item_id]);
    if (it) unlockedItemName = it.name;
  }

  return {
    isFirstCompletion,
    improvedStars,
    xpAwarded,
    pointsAwarded,
    unlockedItemName,
  };
}
