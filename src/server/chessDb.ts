import fs from 'fs';
import path from 'path';
import initSqlJs, { Database, SqlValue } from 'sql.js';
import { hashPassword } from './auth.ts';
import { initEnterpriseDb } from './enterpriseDb.ts';
import { INITIAL_OPENINGS } from '../chess/openings.ts';
import { OPENING_BREAKDOWNS, computeCompleteness } from '../chess/openingBreakdowns.ts';
import {
  DEFAULT_PREFERENCES,
  type AcademyUser,
  type Achievement,
  type AiCoachSettings,
  type EngineSettings,
  type FriendChallenge,
  type OnboardingSettings,
  type Opening,
  type PointRule,
  type RbacRole,
  type SubscriptionPlanDef,
  type TutorialLesson,
} from '../chess/types.ts';

const DB_PATH = process.env.CHESS_DB_PATH || path.resolve(process.cwd(), 'data', 'chess_academy.sqlite');

let dbInstance: Database | null = null;
let inTransaction = false;

export const DEFAULT_ACHIEVEMENTS: Achievement[] = [
  { id: 'first_lesson', title: 'First Opening Move', description: 'Complete your first interactive opening lesson.', xpBonus: 50, unlocked: false },
  { id: 'streak_3', title: '3-Day Tactician', description: 'Study chess openings 3 consecutive days.', xpBonus: 100, unlocked: false },
  { id: 'memory_ace', title: 'Sharp Memory', description: 'Finish an opening memory drill with 90%+ accuracy.', xpBonus: 120, unlocked: false },
  { id: 'quiz_perfect', title: 'Theory Scholar', description: 'Score 100% on any opening quiz.', xpBonus: 150, unlocked: false },
  { id: 'ai_victory', title: 'Engine Slayer', description: 'Defeat the AI opponent in a full practice game.', xpBonus: 200, unlocked: false },
  { id: 'mastery_100', title: 'Opening Master', description: 'Reach 90%+ mastery in any opening.', xpBonus: 250, unlocked: false },
  { id: 'eg_apprentice', title: 'Endgame Apprentice', description: 'Complete your first challenge in Endgame World.', xpBonus: 75, unlocked: false },
  { id: 'eg_pawn_master', title: 'Pawn Master', description: 'Master Basic King & Pawn and Advanced Pawn Structure endgames.', xpBonus: 120, unlocked: false },
  { id: 'eg_rook_specialist', title: 'Rook Specialist', description: 'Conquer both Rook Endgame Introduction and Advanced Rook Endgames.', xpBonus: 150, unlocked: false },
  { id: 'eg_expert', title: 'Endgame Expert', description: 'Complete all levels through the Expert rank in Endgame World.', xpBonus: 200, unlocked: false },
  { id: 'eg_master_defender', title: 'Master Defender', description: 'Hold a fortress or escape to victory in Defensive Endgame Mastery.', xpBonus: 250, unlocked: false },
  { id: 'eg_gm_champion', title: 'Grandmaster Endgame Champion', description: 'Defeat both Grandmaster-rank challenges in Endgame World.', xpBonus: 350, unlocked: false },
  { id: 'eg_world_conqueror', title: 'Endgame World Conqueror', description: 'Complete all 10 levels in Endgame World and earn the Endgame Grandmaster title.', xpBonus: 500, unlocked: false },
  { id: 'sg_gauntlet_victor', title: 'Sovereign Gauntlet Champion', description: 'Conquer all three full-game trials in The Sovereign Gauntlet (Beginner, Master & Grandmaster).', xpBonus: 750, unlocked: false },
];

export const DEFAULT_POINT_RULES: Omit<PointRule, 'updatedAt'>[] = [
  { id: 'complete_lesson', label: 'Complete a lesson', category: 'Learning', points: 20, repeatable: true, enabled: true, description: 'Finish an individual chess lesson or variation step.' },
  { id: 'pass_quiz', label: 'Pass a quiz', category: 'Assessment', points: 15, repeatable: true, enabled: true, description: 'Score 60% or higher on an opening quiz.' },
  { id: 'complete_tutorial', label: 'Complete a tutorial', category: 'Onboarding', points: 100, repeatable: false, enabled: true, description: 'One-time reward per completed academy tutorial.' },
  { id: 'complete_opening_lesson', label: 'Complete an opening lesson', category: 'Openings', points: 30, repeatable: false, enabled: true, description: 'One-time reward per opening mainline completed.' },
  { id: 'complete_opening_challenge', label: 'Complete an opening challenge', category: 'Practice', points: 50, repeatable: true, enabled: true, description: 'Finish a Memory Trainer or accuracy drill.' },
  { id: 'win_ai_game', label: 'Win an eligible AI game', category: 'Games', points: 25, repeatable: true, enabled: true, description: 'Checkmate or beat the computer engine.' },
  { id: 'complete_daily_challenge', label: 'Complete a daily challenge', category: 'Streaks', points: 40, repeatable: false, enabled: true, description: 'One-time reward per calendar day.' },
  { id: 'streak_7_day', label: 'Maintain a 7-day streak', category: 'Streaks', points: 100, repeatable: false, enabled: true, description: 'One-time milestone per 7-day streak cycle.' },
  { id: 'learning_milestone', label: 'Reach a learning milestone', category: 'Milestones', points: 150, repeatable: false, enabled: true, description: 'Major repertoire mastery milestone reward.' },
  { id: 'win_live_match', label: 'Win a live room match', category: 'Multiplayer', points: 35, repeatable: true, enabled: true, description: 'Defeat another player in a live room.' },
];

export const DEFAULT_OPENING_PROGRESSION: Record<string, { requiredPoints: number; premium: boolean; availableToAll: boolean; allowPreview: boolean; prerequisiteOpeningId: string | null; promoTag: string | null; coursePriceCents: number }> = {
  italian_game: { requiredPoints: 0, premium: false, availableToAll: true, allowPreview: true, prerequisiteOpeningId: null, promoTag: 'Starter Free', coursePriceCents: 0 },
  london_system: { requiredPoints: 150, premium: false, availableToAll: false, allowPreview: true, prerequisiteOpeningId: null, promoTag: null, coursePriceCents: 999 },
  scandinavian_defense: { requiredPoints: 220, premium: false, availableToAll: false, allowPreview: true, prerequisiteOpeningId: null, promoTag: null, coursePriceCents: 999 },
  queens_gambit: { requiredPoints: 350, premium: false, availableToAll: false, allowPreview: true, prerequisiteOpeningId: 'italian_game', promoTag: null, coursePriceCents: 1499 },
  ruy_lopez: { requiredPoints: 500, premium: true, availableToAll: false, allowPreview: true, prerequisiteOpeningId: 'italian_game', promoTag: 'Popular', coursePriceCents: 1999 },
  sicilian_defense: { requiredPoints: 650, premium: true, availableToAll: false, allowPreview: true, prerequisiteOpeningId: null, promoTag: 'Best Seller', coursePriceCents: 2499 },
  french_defense: { requiredPoints: 800, premium: true, availableToAll: false, allowPreview: true, prerequisiteOpeningId: 'scandinavian_defense', promoTag: null, coursePriceCents: 1799 },
  caro_kann: { requiredPoints: 950, premium: true, availableToAll: false, allowPreview: true, prerequisiteOpeningId: null, promoTag: 'GM Pick', coursePriceCents: 1999 },
  stafford_gambit: { requiredPoints: 0, premium: false, availableToAll: true, allowPreview: true, prerequisiteOpeningId: null, promoTag: 'Fan Favorite', coursePriceCents: 0 },
};

export const ALL_PERMISSIONS = [
  'dashboard.view',
  'revenue.view',
  'analytics.view',
  'users.manage',
  'roles.manage',
  'openings.manage',
  'points.manage',
  'tutorials.manage',
  'puzzles.manage',
  'games.manage',
  'moderation.manage',
  'seo.manage',
  'announcements.manage',
  'media.manage',
  'emails.manage',
  'ai.manage',
  'billing.manage',
  'security.manage',
  'backups.manage',
  'automations.manage',
  'settings.manage',
  'impersonate.view',
  'audit.view',
  'adventure.view',
  'adventure.edit',
  'adventure.manage',
  'adventure.admin',
];

export const DEFAULT_ROLES: RbacRole[] = [
  { id: 'super_admin', name: 'Super Administrator', description: 'Unrestricted platform & security control.', permissions: ['*'], isSystem: true },
  {
    id: 'admin',
    name: 'Administrator',
    description: 'Full operational management of users, content, and settings.',
    permissions: [
      'dashboard.view', 'revenue.view', 'analytics.view', 'users.manage', 'openings.manage', 'points.manage',
      'tutorials.manage', 'puzzles.manage', 'games.manage', 'moderation.manage', 'seo.manage',
      'announcements.manage', 'media.manage', 'emails.manage', 'ai.manage', 'billing.manage',
      'automations.manage', 'settings.manage', 'audit.view',
      'adventure.view', 'adventure.edit', 'adventure.manage', 'adventure.admin',
    ],
    isSystem: true,
  },
  { id: 'adventure_super_admin', name: 'Adventure Super Admin', description: 'Unrestricted Adventure Mode control center, snapshots, players & settings.', permissions: ['dashboard.view', 'adventure.view', 'adventure.edit', 'adventure.manage', 'adventure.admin'], isSystem: true },
  { id: 'adventure_manager', name: 'Adventure Manager', description: 'Manage Adventure worlds, levels, players, events, rewards & notifications.', permissions: ['dashboard.view', 'adventure.view', 'adventure.edit', 'adventure.manage'], isSystem: true },
  { id: 'adventure_editor', name: 'Adventure Editor', description: 'Create and edit Adventure worlds, levels, positions, templates & hints.', permissions: ['dashboard.view', 'adventure.view', 'adventure.edit'], isSystem: true },
  { id: 'adventure_viewer', name: 'Adventure Viewer', description: 'Read-only Adventure dashboard, analytics, diagnostics & inspection.', permissions: ['dashboard.view', 'adventure.view'], isSystem: true },
  { id: 'content_manager', name: 'Content Manager', description: 'Manage lessons, guides, articles, openings, SEO, and announcements.', permissions: ['dashboard.view', 'openings.manage', 'tutorials.manage', 'seo.manage', 'media.manage', 'announcements.manage', 'adventure.view', 'adventure.edit'], isSystem: true },
  { id: 'chess_editor', name: 'Chess Editor', description: 'Chess lessons, openings, tactical puzzles, and PGN game analysis.', permissions: ['dashboard.view', 'openings.manage', 'tutorials.manage', 'puzzles.manage', 'games.manage', 'adventure.view', 'adventure.edit'], isSystem: true },
  { id: 'finance_manager', name: 'Finance Manager', description: 'Subscriptions, revenue analytics, and coupons.', permissions: ['dashboard.view', 'revenue.view', 'analytics.view', 'billing.manage'], isSystem: true },
  { id: 'support_agent', name: 'Support Agent', description: 'Assist learners and inspect account status.', permissions: ['dashboard.view', 'users.manage', 'impersonate.view', 'adventure.view'], isSystem: true },
  { id: 'moderator', name: 'Moderator', description: 'Users, reports, comments, and discussions.', permissions: ['dashboard.view', 'users.manage', 'moderation.manage', 'audit.view'], isSystem: true },
  { id: 'analyst', name: 'Analyst', description: 'Read-only access to statistics, analytics, and reports.', permissions: ['dashboard.view', 'revenue.view', 'analytics.view', 'audit.view', 'adventure.view'], isSystem: true },
  { id: 'learner', name: 'Learner', description: 'Standard academy member.', permissions: [], isSystem: true },
];

export const DEFAULT_PLANS: Omit<SubscriptionPlanDef, 'updatedAt'>[] = [
  { id: 'free', name: 'Free Starter', interval: 'free', priceCents: 0, trialDays: 0, features: ['Starter openings', 'Points progression unlocks', 'Live multiplayer rooms', 'Daily challenges'], active: true },
  { id: 'monthly', name: 'Academy Pro Monthly', interval: 'monthly', priceCents: 499, trialDays: 7, features: ['All premium openings unlocked', 'Higher AI Coach daily limit', 'Royal Marble & Midnight Blue boards', 'Deep sideline repertoire'], active: true },
  { id: 'annual', name: 'Academy Pro Annual', interval: 'annual', priceCents: 3999, trialDays: 14, features: ['Save 33% vs monthly', 'All premium openings unlocked', 'Unlimited AI Coach insights', 'Priority tournament badges'], active: true },
];

export const DEFAULT_TUTORIALS: Omit<TutorialLesson, 'updatedAt'>[] = [
  {
    id: 'tut_center_control',
    title: 'Mastering the Center (e4, d4, e5, d5)',
    category: 'Foundations',
    difficulty: 'Beginner',
    orderIndex: 1,
    durationMinutes: 6,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    contentMd: 'The four center squares (e4, d4, e5, d5) act like the high ground of the chessboard. Placing pawns and developing pieces toward the center grants maximum mobility and restricts your opponent.',
    quizQuestion: 'Which four squares make up the central battlefield?',
    quizOptions: ['e4, d4, e5, d5', 'a1, h1, a8, h8', 'c3, f3, c6, f6', 'a4, h4, a5, h5'],
    quizAnswer: 'e4, d4, e5, d5',
    prerequisiteId: null,
    published: true,
    scheduledAt: null,
    rewardPoints: 100,
  },
  {
    id: 'tut_piece_dev',
    title: 'Rapid Piece Development & Tempo',
    category: 'Foundations',
    difficulty: 'Beginner',
    orderIndex: 2,
    durationMinutes: 8,
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    contentMd: 'Aim to bring knights and bishops off the back rank early, avoid moving the same piece twice without a strong reason, and develop with tempo by creating threats like 2.Nf3 attacking e5.',
    quizQuestion: 'Why is 2.Nf3 considered a developing move with tempo after 1.e4 e5?',
    quizOptions: ['It attacks Black’s e5 pawn immediately', 'It defends the a2 pawn', 'It traps Black’s queen', 'It prevents castling permanently'],
    quizAnswer: 'It attacks Black’s e5 pawn immediately',
    prerequisiteId: 'tut_center_control',
    published: true,
    scheduledAt: null,
    rewardPoints: 100,
  },
  {
    id: 'tut_king_safety',
    title: 'King Safety & Early Castling',
    category: 'Opening Principles',
    difficulty: 'Beginner',
    orderIndex: 3,
    durationMinutes: 7,
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 4 5',
    contentMd: 'Leaving your king stranded in the center invites tactical sacrifices along the e-file. Castling tucks your king safely behind a pawn shield while connecting your rooks for the middlegame.',
    quizQuestion: 'What two goals does castling achieve in a single move?',
    quizOptions: ['King safety and rook activation', 'Pawn promotion and center control', 'Pinning the opponent’s bishop', 'Forcing a queen trade'],
    quizAnswer: 'King safety and rook activation',
    prerequisiteId: 'tut_piece_dev',
    published: true,
    scheduledAt: null,
    rewardPoints: 100,
  },
  {
    id: 'tut_f7_weakness',
    title: 'Recognizing the Weak f7 / f2 Square',
    category: 'Tactics',
    difficulty: 'Intermediate',
    orderIndex: 4,
    durationMinutes: 9,
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
    contentMd: 'At the start of the game, f7 (for Black) and f2 (for White) are defended only by the king. Active bishops on c4/c5 paired with knights on g5/g4 frequently create decisive threats against this vulnerable point.',
    quizQuestion: 'Which piece is the ONLY defender of f7 in the starting position?',
    quizOptions: ['The Black king', 'The Black queen', 'The dark-squared bishop', 'The f8 rook'],
    quizAnswer: 'The Black king',
    prerequisiteId: 'tut_king_safety',
    published: true,
    scheduledAt: null,
    rewardPoints: 100,
  },
  {
    id: 'tut_forks_double_attacks',
    title: 'Knight & Queen Forks (Double Attacks)',
    category: 'Tactics',
    difficulty: 'Beginner',
    orderIndex: 5,
    durationMinutes: 7,
    fen: 'r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/4R1K1 w kq - 0 1',
    contentMd: 'A fork attacks two or more valuable targets in a single move. Knights excel at forks because they jump over pieces and strike targets sharing the same square color — especially the king and rook or queen.',
    quizQuestion: 'Which property must two pieces share to be forked by a knight?',
    quizOptions: [
      'They must stand on squares of the same color',
      'They must stand on the same file',
      'They must be defended by a pawn',
      'They must be on the back rank',
    ],
    quizAnswer: 'They must stand on squares of the same color',
    prerequisiteId: null,
    published: true,
    scheduledAt: null,
    rewardPoints: 120,
  },
  {
    id: 'tut_back_rank',
    title: 'Back-Rank Tactics & Luft',
    category: 'Tactics',
    difficulty: 'Beginner',
    orderIndex: 6,
    durationMinutes: 6,
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    contentMd: 'When a castled king remains trapped behind an unmoved pawn shield on f7-g7-h7, a single rook or queen check on the 8th rank delivers checkmate. Always create "luft" (an escape square) once heavy pieces hit open files.',
    quizQuestion: 'What does "luft" mean in chess?',
    quizOptions: [
      'An escape square created for a castled king',
      'A pawn sacrifice in the opening',
      'Trading rooks for knights',
      'Capturing en passant',
    ],
    quizAnswer: 'An escape square created for a castled king',
    prerequisiteId: null,
    published: true,
    scheduledAt: null,
    rewardPoints: 120,
  },
  {
    id: 'tut_pins_skewers',
    title: 'Pins, Skewers & X-Ray Pressure',
    category: 'Tactics',
    difficulty: 'Intermediate',
    orderIndex: 7,
    durationMinutes: 8,
    fen: '4k3/8/3p4/4q3/8/8/8/3R1K2 w - - 0 1',
    contentMd: 'Bishops, rooks, and queens create lethal straight-line pressure. A pin traps a lesser piece in front of a royal target, while a skewer forces the high-value piece to flee and exposes the piece behind it.',
    quizQuestion: 'How does a skewer differ from a pin?',
    quizOptions: [
      'In a skewer, the more valuable piece stands in front',
      'A skewer can only be executed by a knight',
      'Pins are illegal in tournament play',
      'Skewers only happen with pawns',
    ],
    quizAnswer: 'In a skewer, the more valuable piece stands in front',
    prerequisiteId: 'tut_forks_double_attacks',
    published: true,
    scheduledAt: null,
    rewardPoints: 125,
  },
  {
    id: 'tut_discovered_attacks',
    title: 'Discovered Attacks & Checks',
    category: 'Tactics',
    difficulty: 'Intermediate',
    orderIndex: 8,
    durationMinutes: 9,
    fen: '3qk2r/ppp2ppp/2n5/3pN3/8/8/PPP2PPP/R2QR1K1 w kq - 0 1',
    contentMd: 'A discovered attack unleashes a hidden rook, bishop, or queen when another piece steps out of its line of fire. Discovered checks are especially devastating because the moving piece can grab material while the opponent must answer the check.',
    quizQuestion: 'What is the ONLY legal response to a double check?',
    quizOptions: [
      'Move the king',
      'Capture one of the checking pieces',
      'Block one of the lines',
      'Castle out of check',
    ],
    quizAnswer: 'Move the king',
    prerequisiteId: 'tut_pins_skewers',
    published: true,
    scheduledAt: null,
    rewardPoints: 150,
  },
  {
    id: 'tut_open_files_outposts',
    title: 'Open Files, Outposts & 7th Rank Rooks',
    category: 'Strategy',
    difficulty: 'Intermediate',
    orderIndex: 9,
    durationMinutes: 8,
    fen: 'r3k2r/ppp2ppp/2p5/8/4P3/2N5/PPP2PPP/R3R1K1 w kq - 0 1',
    contentMd: 'Without tactical blunders, games are won by superior piece placement. Place rooks on open files and invade the 7th rank to attack enemy pawns sideways, and anchor knights on protected outposts no enemy pawn can kick away.',
    quizQuestion: 'Why is the 7th rank such a powerful square for an active rook?',
    quizOptions: [
      'It attacks sideways enemy pawns and traps the king',
      'It automatically promotes pawns',
      'It stops knights from jumping',
      'It lets the rook move diagonally',
    ],
    quizAnswer: 'It attacks sideways enemy pawns and traps the king',
    prerequisiteId: 'tut_center_control',
    published: true,
    scheduledAt: null,
    rewardPoints: 140,
  },
  {
    id: 'tut_pawn_endgame_opposition',
    title: 'King Activity & Pawn Opposition',
    category: 'Endgames',
    difficulty: 'Advanced',
    orderIndex: 10,
    durationMinutes: 10,
    fen: '4k3/8/8/4K3/4P3/8/8/8 w - - 0 1',
    contentMd: 'Once queens leave the board, the king transforms into a powerhouse! March your king in front of your passed pawn and seize direct opposition (face-to-face with one empty square between) to force the enemy king to give way.',
    quizQuestion: 'When kings face each other with one empty square between, who holds the opposition?',
    quizOptions: [
      'The player who just moved (opponent must move next)',
      'The player whose turn it is to move',
      'The player with the pawn closer to the edge',
      'Neither player can benefit from opposition',
    ],
    quizAnswer: 'The player who just moved (opponent must move next)',
    prerequisiteId: 'tut_open_files_outposts',
    published: true,
    scheduledAt: null,
    rewardPoints: 175,
  },
];

export const DEFAULT_AI_SETTINGS: AiCoachSettings = {
  enabled: true,
  personality: 'encouraging',
  explanationStyle: 'balanced',
  freeDailyLimit: 10,
  premiumDailyLimit: 100,
  hintsEnabled: true,
  fallbackMessage: 'The AI Coach is temporarily unavailable. Check your live engine evaluation and legal move hints while we reconnect.',
};

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  enabled: true,
  maxDifficulty: 'expert',
  beginnerAssist: true,
  allowedTimeControls: ['untimed', 'blitz_3_2', 'blitz_5_0', 'rapid_10_0', 'rapid_15_10'],
};

export const DEFAULT_ONBOARDING_SETTINGS: OnboardingSettings = {
  enabled: true,
  welcomeTitle: 'Master chess openings one move at a time',
  welcomeSubtitle: 'Learn the ideas behind every move, earn points, and unlock your custom repertoire.',
  allowSkip: true,
  requiredTutorialIds: ['tut_center_control', 'tut_piece_dev'],
  skillLevels: ['Complete Beginner', 'Casual Player', 'Intermediate Club Player', 'Advanced'],
};

export function makeDefaultUserState(id: string, name: string, email: string, role: 'learner' | 'admin' = 'learner'): AcademyUser {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id,
    name,
    email,
    role,
    subscription: role === 'admin' ? 'premium' : 'free',
    subscriptionPlan: role === 'admin' ? 'annual' : null,
    subscriptionEndsAt: null,
    xp: role === 'admin' ? 2850 : 320,
    streakDays: role === 'admin' ? 14 : 3,
    lastActiveDate: today,
    studyMinutes: role === 'admin' ? 420 : 48,
    dailyGoalXp: 100,
    dailyXpEarned: 45,
    publicProfile: true,
    favorites: ['italian_game', 'london_system'],
    recentOpenings: ['italian_game'],
    activityLog: [
      { date: dayOffset(-5), xp: 60, lessons: 1 },
      { date: dayOffset(-3), xp: 85, lessons: 2 },
      { date: dayOffset(-2), xp: 90, lessons: 1 },
      { date: dayOffset(-1), xp: 40, lessons: 1 },
      { date: today, xp: 45, lessons: 1 },
    ],
    challengeStats: { correct: 6, incorrect: 1, totalMs: 29400 },
    quizHistory: [],
    mastery: {
      italian_game: {
        openingId: 'italian_game',
        lessonCompleted: true,
        variationsCompleted: ['italian_giuoco_piano'],
        moveAccuracy: 88,
        memoryAccuracy: 72,
        quizScore: 67,
        practiceWins: 1,
        practiceGames: 2,
        reviewCount: 1,
        masteryScore: 62,
        lastPracticedAt: new Date().toISOString(),
      },
      london_system: {
        openingId: 'london_system',
        lessonCompleted: false,
        variationsCompleted: [],
        moveAccuracy: 78,
        memoryAccuracy: 0,
        quizScore: 0,
        practiceWins: 0,
        practiceGames: 0,
        reviewCount: 0,
        masteryScore: 12,
        lastPracticedAt: new Date().toISOString(),
      },
    },
    reviewQueue: [
      {
        id: 'rev_seed_1',
        openingId: 'italian_game',
        variationId: 'italian_two_knights',
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        expectedSan: 'Ng5',
        prompt: 'Two Knights Defense: Black left f7 lightly guarded. What sharp move creates a double attack on f7?',
        intervalDays: 1,
        easeFactor: 2.5,
        repetitions: 0,
        dueAt: new Date().toISOString(),
        lapses: 0,
      },
    ],
    achievements: DEFAULT_ACHIEVEMENTS.map((a) =>
      a.id === 'first_lesson' || a.id === 'streak_3'
        ? { ...a, unlocked: true, unlockedAt: new Date().toISOString() }
        : { ...a }
    ),
    games: [],
    preferences: { ...DEFAULT_PREFERENCES },
    dailyChallengeDoneDate: null,
    createdAt: new Date().toISOString(),
  };
}

function dayOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString();
}

export function getDb(): Database {
  if (!dbInstance) throw new Error('Database not initialized');
  return dbInstance;
}

export function persistDb(): void {
  if (!dbInstance || inTransaction) return;
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, Buffer.from(dbInstance.export()));
}

export function queryAll<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T[] {
  if (!dbInstance) throw new Error('Database not initialized');
  const stmt = dbInstance.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) rows.push(stmt.getAsObject() as T);
  stmt.free();
  return rows;
}

export function queryOne<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): T | null {
  return queryAll<T>(sql, params)[0] ?? null;
}

export function runSql(sql: string, params: SqlValue[] = []): void {
  if (!dbInstance) throw new Error('Database not initialized');
  dbInstance.run(sql, params);
  persistDb();
}

/**
 * Atomic SQLite transaction wrapper ensuring point deductions and opening unlocks
 * always succeed together or roll back completely.
 */
export function runTransaction<T>(fn: () => T): T {
  if (!dbInstance) throw new Error('Database not initialized');
  if (inTransaction) return fn();
  inTransaction = true;
  dbInstance.run('BEGIN IMMEDIATE TRANSACTION');
  try {
    const result = fn();
    dbInstance.run('COMMIT');
    inTransaction = false;
    persistDb();
    return result;
  } catch (err) {
    try {
      dbInstance.run('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    inTransaction = false;
    throw err;
  }
}

function ensureColumn(table: string, col: string, definition: string): void {
  const cols = queryAll<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === col)) {
    dbInstance!.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
  }
}

export function getSetting<T>(key: string, fallback: T): T {
  const row = queryOne<{ value_json: string }>('SELECT value_json FROM platform_settings WHERE key = ?', [key]);
  if (!row) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(row.value_json) as T) };
  } catch {
    return fallback;
  }
}

export function setSetting<T>(key: string, value: T): void {
  runSql(
    `INSERT INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), new Date().toISOString()]
  );
}

export function writeAuditLog(actorId: string, actorName: string, action: string, target: string, details: string): void {
  runSql(
    'INSERT INTO admin_audit_log (id, actor_id, actor_name, action, target, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [`aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, actorId, actorName, action, target, details, new Date().toISOString()]
  );
}

export async function initChessDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_PATH)) {
    dbInstance = new SQL.Database(new Uint8Array(fs.readFileSync(DB_PATH)));
  } else {
    dbInstance = new SQL.Database();
  }

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS academy_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'learner',
      xp INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 1,
      openings_mastered INTEGER NOT NULL DEFAULT 0,
      puzzle_accuracy INTEGER NOT NULL DEFAULT 0,
      public_profile INTEGER NOT NULL DEFAULT 1,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academy_sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS openings (
      id TEXT PRIMARY KEY,
      eco TEXT NOT NULL,
      name TEXT NOT NULL,
      side TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 1,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS friend_challenges (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      creator_name TEXT NOT NULL,
      opening_id TEXT NOT NULL,
      opening_name TEXT NOT NULL,
      mode TEXT NOT NULL,
      target_score INTEGER NOT NULL,
      best_player TEXT,
      best_score INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chess_rooms (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      is_private INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'waiting',
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS point_rules (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      category TEXT NOT NULL,
      points INTEGER NOT NULL,
      repeatable INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS point_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      rule_id TEXT,
      reference_key TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      kind TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_point_tx_unique_once
      ON point_transactions(user_id, rule_id, reference_key)
      WHERE rule_id IS NOT NULL AND kind = 'earn';

    CREATE TABLE IF NOT EXISTS user_opening_unlocks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      opening_id TEXT NOT NULL,
      unlock_source TEXT NOT NULL,
      points_spent INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      unlocked_at TEXT NOT NULL,
      UNIQUE(user_id, opening_id)
    );

    CREATE TABLE IF NOT EXISTS user_opening_entitlements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      opening_id TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      access_source TEXT NOT NULL DEFAULT 'free_allowance',
      first_accessed_at TEXT NOT NULL,
      last_practiced_at TEXT NOT NULL,
      practice_sessions INTEGER NOT NULL DEFAULT 1,
      replay_count INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      classified_uncertain INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, opening_id)
    );

    CREATE INDEX IF NOT EXISTS idx_user_opening_ent_user
      ON user_opening_entitlements(user_id);

    CREATE TABLE IF NOT EXISTS subscription_plans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      interval TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      trial_days INTEGER NOT NULL DEFAULT 0,
      features_json TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY,
      discount_pct INTEGER NOT NULL,
      max_uses INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS billing_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan_id TEXT,
      opening_id TEXT,
      event_type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      referral_code TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS checkout_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'sandbox',
      provider_session_id TEXT,
      amount_cents INTEGER NOT NULL,
      original_amount_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      coupon_code TEXT,
      coupon_source TEXT,
      currency TEXT NOT NULL DEFAULT 'usd',
      billing_name TEXT,
      billing_email TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS plan_price_history (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      old_price_cents INTEGER NOT NULL,
      new_price_cents INTEGER NOT NULL,
      old_trial_days INTEGER NOT NULL DEFAULT 0,
      new_trial_days INTEGER NOT NULL DEFAULT 0,
      changed_by TEXT NOT NULL,
      note TEXT,
      changed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feature_flags (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'general',
      enabled INTEGER NOT NULL DEFAULT 1,
      rollout_pct INTEGER NOT NULL DEFAULT 100,
      audience TEXT NOT NULL DEFAULT 'all',
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      user_email TEXT NOT NULL,
      user_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general',
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'open',
      message TEXT NOT NULL,
      admin_notes TEXT NOT NULL DEFAULT '',
      replies_json TEXT NOT NULL DEFAULT '[]',
      assigned_to TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_webhooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      events_json TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      last_status TEXT,
      last_triggered_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feature_gates (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'training',
      locked INTEGER NOT NULL DEFAULT 1,
      required_points INTEGER NOT NULL DEFAULT 250,
      premium_included INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_feature_unlocks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      feature_id TEXT NOT NULL,
      unlock_source TEXT NOT NULL DEFAULT 'points',
      points_spent INTEGER NOT NULL DEFAULT 0,
      unlocked_at TEXT NOT NULL,
      UNIQUE(user_id, feature_id)
    );

    CREATE TABLE IF NOT EXISTS opening_breakdowns (
      opening_id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      completeness TEXT NOT NULL DEFAULT 'verified',
      views_count INTEGER NOT NULL DEFAULT 0,
      practice_sessions INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tutorials (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      order_index INTEGER NOT NULL DEFAULT 1,
      duration_minutes INTEGER NOT NULL DEFAULT 5,
      fen TEXT NOT NULL,
      content_md TEXT NOT NULL,
      quiz_question TEXT NOT NULL,
      quiz_options_json TEXT NOT NULL,
      quiz_answer TEXT NOT NULL,
      prerequisite_id TEXT,
      published INTEGER NOT NULL DEFAULT 1,
      scheduled_at TEXT,
      reward_points INTEGER NOT NULL DEFAULT 100,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rbac_roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Safe in-place migrations for existing academy_users rows
  ensureColumn('academy_users', 'status', "TEXT NOT NULL DEFAULT 'active'");
  ensureColumn('academy_users', 'ban_reason', 'TEXT');
  ensureColumn('academy_users', 'points_balance', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('academy_users', 'points_earned', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('academy_users', 'points_spent', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('academy_users', 'admin_notes', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('academy_users', 'referral_code', 'TEXT');
  ensureColumn('academy_users', 'referred_by', 'TEXT');
  ensureColumn('academy_users', 'last_seen_at', 'TEXT');
  ensureColumn('academy_users', 'created_at', 'TEXT');
  ensureColumn('academy_users', 'rbac_role', "TEXT NOT NULL DEFAULT 'learner'");
  ensureColumn('academy_users', 'auth_provider', "TEXT NOT NULL DEFAULT 'email'");
  ensureColumn('academy_users', 'provider_sub', 'TEXT');

  const now = new Date().toISOString();

  // Seed openings with progression defaults
  const opCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM openings');
  if (!opCount || opCount.c === 0) {
    for (const op of INITIAL_OPENINGS) {
      const prog = DEFAULT_OPENING_PROGRESSION[op.id];
      const enriched: Opening = {
        ...op,
        requiredPoints: prog?.requiredPoints ?? 250,
        premium: prog?.premium ?? Boolean(op.premium),
        availableToAll: prog?.availableToAll ?? op.id === 'italian_game',
        hiddenUntilUnlocked: false,
        allowPreview: prog?.allowPreview ?? true,
        prerequisiteOpeningId: prog?.prerequisiteOpeningId ?? null,
        promoTag: prog?.promoTag ?? null,
        accessDurationDays: null,
        coursePriceCents: prog?.coursePriceCents ?? 999,
      };
      dbInstance.run(
        'INSERT INTO openings (id, eco, name, side, difficulty, published, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [enriched.id, enriched.eco, enriched.name, enriched.side, enriched.difficulty, enriched.published ? 1 : 0, JSON.stringify(enriched), now]
      );
    }
  } else {
    // Backfill progression defaults on existing openings without overwriting admin edits
    const existingOps = queryAll<{ id: string; payload_json: string }>('SELECT id, payload_json FROM openings');
    const existingIds = new Set(existingOps.map((r) => r.id));
    for (const row of existingOps) {
      const op = JSON.parse(row.payload_json) as Opening;
      if (typeof op.requiredPoints === 'undefined') {
        const prog = DEFAULT_OPENING_PROGRESSION[op.id];
        op.requiredPoints = prog?.requiredPoints ?? 250;
        op.premium = prog?.premium ?? Boolean(op.premium);
        op.availableToAll = prog?.availableToAll ?? op.id === 'italian_game';
        op.hiddenUntilUnlocked = false;
        op.allowPreview = prog?.allowPreview ?? true;
        op.prerequisiteOpeningId = prog?.prerequisiteOpeningId ?? null;
        op.promoTag = prog?.promoTag ?? null;
        op.accessDurationDays = null;
        op.coursePriceCents = prog?.coursePriceCents ?? 999;
        dbInstance.run('UPDATE openings SET payload_json = ? WHERE id = ?', [JSON.stringify(op), row.id]);
      }
    }

    // Incrementally insert any new openings added to INITIAL_OPENINGS without resetting existing ones
    for (const op of INITIAL_OPENINGS) {
      if (existingIds.has(op.id)) continue;
      const prog = DEFAULT_OPENING_PROGRESSION[op.id];
      const enriched: Opening = {
        ...op,
        requiredPoints: prog?.requiredPoints ?? op.requiredPoints ?? 0,
        premium: prog?.premium ?? Boolean(op.premium),
        availableToAll: prog?.availableToAll ?? op.availableToAll ?? !op.premium,
        hiddenUntilUnlocked: op.hiddenUntilUnlocked ?? false,
        allowPreview: prog?.allowPreview ?? op.allowPreview ?? true,
        prerequisiteOpeningId: prog?.prerequisiteOpeningId ?? op.prerequisiteOpeningId ?? null,
        promoTag: prog?.promoTag ?? op.promoTag ?? (op.premium ? 'Pro' : 'Free'),
        accessDurationDays: op.accessDurationDays ?? null,
        coursePriceCents: prog?.coursePriceCents ?? op.coursePriceCents ?? (op.premium ? 1299 : 0),
      };
      dbInstance.run(
        'INSERT INTO openings (id, eco, name, side, difficulty, published, payload_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [enriched.id, enriched.eco, enriched.name, enriched.side, enriched.difficulty, enriched.published ? 1 : 0, JSON.stringify(enriched), now]
      );
      existingIds.add(enriched.id);
    }
  }

  // Purge any legacy demo (@gambit.academy) or guest (@guest.gambit.local) accounts and related records
  const legacyDemoFilter = "LOWER(email) LIKE '%@gambit.academy' OR LOWER(email) LIKE '%@guest.gambit.local'";
  dbInstance.run(`DELETE FROM academy_sessions WHERE user_id IN (SELECT id FROM academy_users WHERE ${legacyDemoFilter})`);
  dbInstance.run(`DELETE FROM point_transactions WHERE user_id IN (SELECT id FROM academy_users WHERE ${legacyDemoFilter}) OR id LIKE 'ptx_seed_%'`);
  dbInstance.run(`DELETE FROM user_opening_unlocks WHERE user_id IN (SELECT id FROM academy_users WHERE ${legacyDemoFilter}) OR id IN ('unl_1','unl_2','unl_3','unl_4','unl_5','unl_6','unl_7')`);
  dbInstance.run(`DELETE FROM billing_events WHERE user_id IN (SELECT id FROM academy_users WHERE ${legacyDemoFilter}) OR id LIKE 'bev_%'`);
  dbInstance.run(`DELETE FROM admin_audit_log WHERE id = 'aud_init'`);
  dbInstance.run(`DELETE FROM academy_users WHERE ${legacyDemoFilter}`);

  // Ensure existing real accounts have rbac_role, referral_code, created_at, and owner admin promotion
  const ownerEmail = (process.env['ADMIN_EMAIL'] || 'petsknowit@gmail.com').trim().toLowerCase();
  const existingUsers = queryAll<{ id: string; email: string; role: string; rbac_role: string; name: string; created_at: string | null }>(
    'SELECT id, email, role, rbac_role, name, created_at FROM academy_users'
  );
  for (const u of existingUsers) {
    const isOwner = u.email.trim().toLowerCase() === ownerEmail;
    const nextRole = isOwner ? 'admin' : u.role;
    const targetRbac = isOwner || nextRole === 'admin' ? 'super_admin' : u.rbac_role || 'learner';
    const refCode = u.name.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase().padEnd(3, 'G') + u.id.slice(-2).toUpperCase();
    const createdAt = u.created_at || now;
    dbInstance.run(
      'UPDATE academy_users SET role = ?, rbac_role = ?, referral_code = COALESCE(referral_code, ?), created_at = ?, last_seen_at = COALESCE(last_seen_at, ?) WHERE id = ?',
      [nextRole, targetRbac, refCode, createdAt, now, u.id]
    );
  }

  // Seed point_rules
  const prCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM point_rules');
  if (!prCount || prCount.c === 0) {
    for (const r of DEFAULT_POINT_RULES) {
      dbInstance.run(
        'INSERT INTO point_rules (id, label, category, points, repeatable, enabled, description, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [r.id, r.label, r.category, r.points, r.repeatable ? 1 : 0, r.enabled ? 1 : 0, r.description, now]
      );
    }
  }

  // Seed RBAC roles
  const roleCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM rbac_roles');
  if (!roleCount || roleCount.c === 0) {
    for (const role of DEFAULT_ROLES) {
      dbInstance.run(
        'INSERT INTO rbac_roles (id, name, description, permissions_json, is_system) VALUES (?, ?, ?, ?, ?)',
        [role.id, role.name, role.description, JSON.stringify(role.permissions), role.isSystem ? 1 : 0]
      );
    }
  }

  // Seed subscription plans
  const planCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM subscription_plans');
  if (!planCount || planCount.c === 0) {
    for (const p of DEFAULT_PLANS) {
      dbInstance.run(
        'INSERT INTO subscription_plans (id, name, interval, price_cents, trial_days, features_json, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [p.id, p.name, p.interval, p.priceCents, p.trialDays, JSON.stringify(p.features), p.active ? 1 : 0, now]
      );
    }
  }

  // Seed coupon
  const couponCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM coupons');
  if (!couponCount || couponCount.c === 0) {
    dbInstance.run(
      'INSERT INTO coupons (code, discount_pct, max_uses, used_count, expires_at, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
      ['OPENING20', 20, 250, 14, isoDaysAgo(-60), now]
    );
  }

  // Seed live feature flags
  const flagSeeds = [
    ['guest_free_openings_gate', 'Guest 2-Free-Opening Gate', 'Allow new visitors to complete 2 openings before requiring sign-in.', 'growth', 1, 100, 'guests'],
    ['opening_auto_reply_default', 'Opening Auto-Reply Default', 'Automatically move the opponent piece by default inside opening tutorials.', 'learning', 1, 100, 'all'],
    ['opening_continuation_bar', 'Continue Playing After Opening', 'Show the Continue Playing button once an opening line is completed.', 'learning', 1, 100, 'all'],
    ['checkout_promo_codes', 'Checkout Promo Codes', 'Allow learners to redeem coupon and promo codes on the payment screen.', 'billing', 1, 100, 'all'],
    ['annual_savings_badge', 'Annual Plan Savings Callout', 'Highlight percentage savings on the annual subscription option.', 'billing', 1, 100, 'all'],
    ['ai_coach_quick_prompts', 'AI Coach Quick Prompts', 'Show suggested one-tap questions inside the embedded AI Chess Coach.', 'ai', 1, 100, 'all'],
    ['beginner_onboarding_modal', 'Beginner Welcome Assessment', 'Present the interactive placement quiz to first-time academy learners.', 'learning', 1, 100, 'free'],
    ['live_multiplayer_rooms', 'Live Multiplayer Rooms', 'Enable WebSocket room creation and invite links for live matches.', 'social', 1, 100, 'all'],
  ] as const;
  for (const [key, label, description, category, enabled, rollout, audience] of flagSeeds) {
    if (!queryOne('SELECT key FROM feature_flags WHERE key = ?', [key])) {
      dbInstance.run(
        'INSERT INTO feature_flags (key, label, description, category, enabled, rollout_pct, audience, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [key, label, description, category, enabled, rollout, audience, 'system', now]
      );
    }
  }

  // Seed tutorials incrementally so existing DBs gain new interactive lessons without losing progress
  for (const t of DEFAULT_TUTORIALS) {
    const exists = queryOne<{ id: string }>('SELECT id FROM tutorials WHERE id = ?', [t.id]);
    if (!exists) {
      dbInstance.run(
        `INSERT INTO tutorials (id, title, category, difficulty, order_index, duration_minutes, fen, content_md, quiz_question, quiz_options_json, quiz_answer, prerequisite_id, published, scheduled_at, reward_points, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [t.id, t.title, t.category, t.difficulty, t.orderIndex, t.durationMinutes, t.fen, t.contentMd, t.quizQuestion, JSON.stringify(t.quizOptions), t.quizAnswer, t.prerequisiteId, t.published ? 1 : 0, t.scheduledAt, t.rewardPoints, now]
      );
    }
  }

  // Seed default platform settings
  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['ai_coach'])) {
    setSetting('ai_coach', DEFAULT_AI_SETTINGS);
  }
  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['engine'])) {
    setSetting('engine', DEFAULT_ENGINE_SETTINGS);
  }
  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['onboarding'])) {
    setSetting('onboarding', DEFAULT_ONBOARDING_SETTINGS);
  }

  // Seed friend challenges
  const chCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM friend_challenges');
  if (!chCount || chCount.c === 0) {
    const seeds: FriendChallenge[] = [
      { id: 'ch_1', code: 'ITAL-94', creatorName: 'Sofia Chen', openingId: 'italian_game', openingName: 'Italian Game', mode: 'accuracy_duel', targetScore: 94, createdAt: now, bestAttempt: { player: 'Sofia Chen', score: 94 } },
      { id: 'ch_2', code: 'LOND-88', creatorName: 'Mateo Novak', openingId: 'london_system', openingName: 'London System', mode: 'memory_sequence', targetScore: 88, createdAt: now, bestAttempt: { player: 'Mateo Novak', score: 88 } },
    ];
    for (const c of seeds) {
      dbInstance.run(
        'INSERT INTO friend_challenges (id, code, creator_name, opening_id, opening_name, mode, target_score, best_player, best_score, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [c.id, c.code, c.creatorName, c.openingId, c.openingName, c.mode, c.targetScore, c.bestAttempt?.player ?? null, c.bestAttempt?.score ?? null, c.createdAt]
      );
    }
  }

  // Master Admin tables
  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS chess_puzzles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      theme TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      fen TEXT NOT NULL,
      solution_san TEXT NOT NULL,
      hint TEXT NOT NULL DEFAULT '',
      explanation TEXT NOT NULL DEFAULT '',
      is_daily INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      attempts INTEGER NOT NULL DEFAULT 0,
      solved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_library (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      white_player TEXT NOT NULL,
      black_player TEXT NOT NULL,
      event TEXT NOT NULL DEFAULT '',
      year INTEGER,
      result TEXT NOT NULL DEFAULT '*',
      opening_eco TEXT NOT NULL DEFAULT '',
      pgn TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      access_tier TEXT NOT NULL DEFAULT 'free',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_items (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_id TEXT,
      target_ref TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      report_reason TEXT,
      reported_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moderation_rules (
      id TEXT PRIMARY KEY,
      pattern TEXT NOT NULL,
      action TEXT NOT NULL DEFAULT 'flag',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moderation_history (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      active INTEGER NOT NULL DEFAULT 1,
      starts_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_revisions (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seo_redirects (
      id TEXT PRIMARY KEY,
      from_path TEXT UNIQUE NOT NULL,
      to_path TEXT NOT NULL,
      status_code INTEGER NOT NULL DEFAULT 301,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      action_summary TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      run_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'image',
      url TEXT NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_templates (
      key TEXT PRIMARY KEY,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_login_events (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      email TEXT NOT NULL,
      provider TEXT NOT NULL,
      outcome TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS db_backups (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      snapshot_json TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Ensure new system roles exist cleanly (including chess_editor)
  for (const role of DEFAULT_ROLES) {
    if (!queryOne('SELECT id FROM rbac_roles WHERE id = ?', [role.id])) {
      dbInstance.run(
        'INSERT INTO rbac_roles (id, name, description, permissions_json, is_system) VALUES (?, ?, ?, ?, ?)',
        [role.id, role.name, role.description, JSON.stringify(role.permissions), role.isSystem ? 1 : 0]
      );
    } else if (role.id !== 'super_admin' && role.id !== 'learner') {
      dbInstance.run('UPDATE rbac_roles SET permissions_json = ? WHERE id = ? AND is_system = 1', [
        JSON.stringify(role.permissions),
        role.id,
      ]);
    }
  }

  // Seed tactical chess puzzles
  const pzCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM chess_puzzles');
  if (!pzCount || pzCount.c === 0) {
    const seedPuzzles = [
      ['pz_backrank', 'Back-Rank Checkmate', 'Back Rank', 'Beginner', '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', 'Re8#', 'Look straight up the open e-file.', 'The rook invades the 8th rank and checkmates the trapped black king.', 1],
      ['pz_fork_knight', 'Royal Knight Fork', 'Fork', 'Beginner', '4k3/8/q7/3N4/8/8/8/4K3 w - - 0 1', 'Nc7+', 'Jump the knight to attack both the king and queen at once.', 'Nc7+ delivers a classic royal knight fork, attacking the black king on e8 and winning the queen on a6.', 0],
      ['pz_pin_rook', 'Central File Pin', 'Pin', 'Intermediate', '4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1', 'Rxe7+', 'Direct pressure down the e-file.', 'The rook trades down the open file with check.', 0],
      ['pz_mate_queen', 'Queen Support Mate', 'Checkmate', 'Beginner', '6k1/5Q2/6K1/8/8/8/8/8 w - - 0 1', 'Qg7#', 'Bring the queen right in front of the king.', 'The white king defends g7 so Qg7# is unstoppable checkmate.', 0],
      ['pz_promote', 'Winning Pawn Promotion', 'Endgame', 'Beginner', '8/4P3/4k3/8/8/8/8/4K3 w - - 0 1', 'e8=Q+', 'Promote to the strongest piece.', 'Promoting to a queen immediately creates a decisive winning advantage.', 0],
      ['pz_skewer', 'Diagonal Skewer', 'Skewer', 'Intermediate', '6k1/8/8/3B4/8/8/8/r5K1 w - - 0 1', 'Kh2', 'Step away safely from check first.', 'Always resolve check immediately before launching your counterattack.', 0],
    ];
    for (const p of seedPuzzles) {
      dbInstance.run(
        'INSERT INTO chess_puzzles (id, title, theme, difficulty, fen, solution_san, hint, explanation, is_daily, active, attempts, solved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?)',
        [p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], now, now]
      );
    }
  }

  // Seed famous annotated historical games
  const gmCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM game_library');
  if (!gmCount || gmCount.c === 0) {
    const seedGames = [
      ['gm_opera', 'The Opera Game', 'Paul Morphy', 'Duke of Brunswick & Count Isouard', 'Paris Opera', 1858, '1-0', 'C41', '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#', 'Classic textbook lesson in rapid development, central control, and sacrificing material to attack an uncastled king.', 1, 'free'],
      ['gm_immortal', 'The Immortal Game (Excerpt)', 'Adolf Anderssen', 'Lionel Kieseritzky', 'London', 1851, '1-0', 'C33', '1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3', 'Famous romantic-era attacking masterpiece showing initiative and piece coordination.', 1, 'free'],
      ['gm_scholars_ref', 'Defending Against Scholar’s Mate', 'Academy Guide', 'Early Attack', 'Training Game', 2026, '0-1', 'C20', '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6 5. Qb3 Nd4 6. Bxf7+ Ke7', 'Demonstrates how calm development neutralizes an early queen raid.', 0, 'premium'],
    ];
    for (const g of seedGames) {
      dbInstance.run(
        'INSERT INTO game_library (id, title, white_player, black_player, event, year, result, opening_eco, pgn, notes, featured, access_tier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [...g, now]
      );
    }
  }

  // Seed moderation rules
  const modRuleCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM moderation_rules');
  if (!modRuleCount || modRuleCount.c === 0) {
    dbInstance.run(
      'INSERT INTO moderation_rules (id, pattern, action, active, created_at) VALUES (?, ?, ?, 1, ?)',
      ['mr_spam_link', 'http://free-coins', 'flag', now]
    );
    dbInstance.run(
      'INSERT INTO moderation_rules (id, pattern, action, active, created_at) VALUES (?, ?, ?, 1, ?)',
      ['mr_scam', 'guaranteed rating hack', 'reject', now]
    );
  }

  // Seed automation rules
  const autoCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM automation_rules');
  if (!autoCount || autoCount.c === 0) {
    const rules = [
      ['auto_daily_puzzle', 'Auto-Publish Daily Puzzle', 'daily_00_00_utc', 'Rotate and publish one active puzzle as Puzzle of the Day.', 1],
      ['auto_archive_notices', 'Archive Expired Announcements', 'hourly_check', 'Disable announcements whose expiration date has passed.', 1],
      ['auto_flag_links', 'Flag Suspicious Spam Content', 'on_comment_submit', 'Check new comments against active moderation block patterns.', 1],
      ['auto_lesson_notify', 'Notify Users of New Lessons', 'on_lesson_publish', 'Record notification broadcast when a lesson is published.', 0],
      ['auto_inactive_remind', 'Inactive Learner Reminder', 'weekly_digest', 'Queue reminder emails for students inactive over 7 days.', 0],
    ];
    for (const r of rules) {
      dbInstance.run(
        'INSERT INTO automation_rules (id, name, trigger_event, action_summary, enabled, last_run_at, run_count, created_at) VALUES (?, ?, ?, ?, ?, NULL, 0, ?)',
        [...r, now]
      );
    }
  }

  // Seed email templates
  const emCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM email_templates');
  if (!emCount || emCount.c === 0) {
    const templates = [
      ['welcome', 'Welcome to Gambit Academy!', 'Hi {{name}}, welcome to Gambit Academy. Start your personalized beginner path or study your first opening today.', 1],
      ['weekly_reminder', 'Keep your chess streak alive!', 'Hi {{name}}, you are just one quick lesson away from extending your learning streak.', 1],
      ['lesson_published', 'New interactive chess lesson available', 'Hi {{name}}, we just published {{lessonTitle}}. Jump in and earn bonus Academy points!', 1],
      ['security_alert', 'Security alert on your account', 'We noticed a new sign-in or password change on your account. Contact support if this was not you.', 1],
    ];
    for (const t of templates) {
      dbInstance.run(
        'INSERT INTO email_templates (key, subject, body, enabled, updated_at) VALUES (?, ?, ?, ?, ?)',
        [...t, now]
      );
    }
  }

  // Seed global website, SEO, widget, and security settings
  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['site_global'])) {
    setSetting('site_global', {
      siteName: 'Gambit Academy',
      tagline: 'Interactive Chess Opening & Strategy Academy',
      logoUrl: '',
      faviconUrl: '/favicon.ico',
      primaryAccent: '#E5B85C',
      fontFamily: 'Inter',
      footerText: '© Gambit Academy. Learn chess one move at a time.',
      registrationEnabled: true,
      maintenanceMode: false,
      maintenanceMessage: 'Gambit Academy is undergoing scheduled maintenance. Please check back shortly.',
      emergencyLockdown: false,
      featureFlags: {
        openings: true,
        beginnerAcademy: true,
        liveRooms: true,
        aiCoach: true,
        trainer: true,
        explorer: true,
        compete: true,
        puzzles: true,
        gameLibrary: true,
      },
    });
  }

  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['seo_global'])) {
    setSetting('seo_global', {
      metaTitle: 'Gambit Academy — Interactive Chess Learning Platform',
      metaDescription: 'Learn chess from beginner fundamentals to opening mastery with interactive lessons, engine practice, and live rooms.',
      canonicalUrl: 'https://ais-pre-kml7gbspeolfbmy7vcrhps-553454977069.us-east5.run.app',
      ogImageUrl: '',
      robotsTxt: 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/',
      schemaOrgType: 'EducationalOrganization',
      indexedPages: 18,
    });
  }

  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['dashboard_widgets'])) {
    setSetting('dashboard_widgets', {
      kpis: true,
      activeBreakdown: true,
      revenueChart: true,
      popularOpenings: true,
      topTutorials: true,
      moderationQueue: true,
      seoSummary: true,
      systemHealth: true,
      recentRegistrations: true,
      recentAudit: true,
    });
  }

  if (!queryOne('SELECT key FROM platform_settings WHERE key = ?', ['security_policy'])) {
    setSetting('security_policy', {
      requireAdmin2FA: false,
      sessionTimeoutHours: 336,
      maxFailedLogins: 5,
      allowImpersonation: true,
      autoBackupSchedule: 'weekly',
    });
  }

  // Chess Education Studio & AI Admin Assistant tables
  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS saved_positions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      tags TEXT NOT NULL DEFAULT '',
      fen TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS studio_lessons (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Openings',
      difficulty TEXT NOT NULL DEFAULT 'Beginner',
      starting_fen TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      steps_json TEXT NOT NULL,
      quiz_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      ai_generated INTEGER NOT NULL DEFAULT 0,
      reward_points INTEGER NOT NULL DEFAULT 40,
      engagement_views INTEGER NOT NULL DEFAULT 0,
      engagement_completions INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trainer_exercises (
      id TEXT PRIMARY KEY,
      trainer_type TEXT NOT NULL,
      title TEXT NOT NULL,
      difficulty TEXT NOT NULL DEFAULT 'Beginner',
      fen TEXT NOT NULL,
      solution_moves_json TEXT NOT NULL,
      blunder_san TEXT NOT NULL DEFAULT '',
      mate_in INTEGER,
      hint TEXT NOT NULL DEFAULT '',
      explanation TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_drafts (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      validation_status TEXT NOT NULL DEFAULT 'unverified',
      validation_notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      model_used TEXT NOT NULL DEFAULT 'gemini-helium',
      created_by TEXT NOT NULL DEFAULT 'admin',
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Seed Position Library (FEN Manager)
  const posCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM saved_positions');
  if (!posCount || posCount.c === 0) {
    const seedPositions = [
      ['pos_start', 'Standard Starting Position', 'General', 'start,basics', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'The starting position for every standard game of chess.'],
      ['pos_italian', 'Italian Game Tabiya', 'Opening', 'italian,e4,c50', 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', 'After 1.e4 e5 2.Nf3 Nc6 3.Bc4, White targets f7 and prepares rapid castling.'],
      ['pos_lucena', 'Lucena Bridge Endgame', 'Endgame', 'rook,winning,bridge', '1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1', 'Classic winning rook endgame pattern built around constructing a bridge with the rook.'],
      ['pos_philidor', 'Philidor Defensive Setup', 'Endgame', 'rook,draw,defense', '4k3/8/8/4P3/4K3/8/5r2/R7 b - - 0 1', 'Famous drawing technique using the third/sixth rank rook defense.'],
      ['pos_backrank', 'Back-Rank Vulnerability', 'Tactics', 'checkmate,rook', '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', 'Without luft (an escape square), the king is exposed to a back-rank checkmate.'],
      ['pos_opposition', 'King & Pawn Opposition', 'Endgame', 'king,pawn,opposition', '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', 'Fundamental concept of direct opposition in king and pawn endgames.'],
    ];
    for (const p of seedPositions) {
      dbInstance.run(
        'INSERT INTO saved_positions (id, title, category, tags, fen, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [p[0], p[1], p[2], p[3], p[4], p[5], 'Academy Library', now, now]
      );
    }
  }

  // Seed Visual Studio Interactive Lessons
  const slCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM studio_lessons');
  if (!slCount || slCount.c === 0) {
    const italianSteps = [
      {
        id: 'st_1',
        moveSan: 'e4',
        fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
        title: 'Claim the Center',
        explanation: '1. e4 opens lines for your queen and light-squared bishop while controlling d5 and f5.',
        arrowFrom: 'e2',
        arrowTo: 'e4',
        highlightSquares: ['d5', 'f5'],
        variations: [{ label: 'Sicilian alternative', movesSan: ['c5'], note: 'Black fights for d4 asymmetrically.' }],
      },
      {
        id: 'st_2',
        moveSan: 'e5',
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2',
        title: 'Black Mirrors',
        explanation: 'Black responds in kind to fight directly for central space.',
        arrowFrom: 'e7',
        arrowTo: 'e5',
        highlightSquares: ['d4', 'f4'],
        variations: [],
      },
      {
        id: 'st_3',
        moveSan: 'Nf3',
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
        title: 'Develop with Tempo',
        explanation: 'Developing the knight attacks Black’s undefended e5 pawn immediately.',
        arrowFrom: 'g1',
        arrowTo: 'f3',
        highlightSquares: ['e5'],
        variations: [],
      },
      {
        id: 'st_4',
        moveSan: 'Nc6',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        title: 'Solid Defense',
        explanation: 'Black develops the knight naturally and protects the e5 pawn.',
        arrowFrom: 'b8',
        arrowTo: 'c6',
        highlightSquares: ['e5'],
        variations: [],
      },
      {
        id: 'st_5',
        moveSan: 'Bc4',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
        title: 'The Italian Bishop',
        explanation: 'Bc4 eyes the vulnerable f7 square and clears the path for kingside castling.',
        arrowFrom: 'f1',
        arrowTo: 'c4',
        highlightSquares: ['f7'],
        variations: [{ label: 'Ruy Lopez', movesSan: ['Bb5'], note: 'Pins/pressures the knight on c6 instead.' }],
      },
    ];
    dbInstance.run(
      `INSERT INTO studio_lessons (id, title, category, difficulty, starting_fen, summary, steps_json, quiz_json, status, ai_generated, reward_points, engagement_views, engagement_completions, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', 0, 50, 142, 98, ?, ?)`,
      [
        'sl_italian_intro',
        'Italian Game First Principles',
        'Openings',
        'Beginner',
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        'Step through the first five moves of the Italian Game with interactive coaching notes and branching variations.',
        JSON.stringify(italianSteps),
        JSON.stringify([
          { question: 'Which weak square does Bc4 target?', options: ['f7', 'a7', 'h7', 'e6'], answer: 'f7' },
        ]),
        now,
        now,
      ]
    );
  }

  // Seed Trainer Exercises incrementally across Opening, Middlegame, Endgame, Checkmate, Blunder, and Strategy
  const seedTrainers: [string, string, string, string, string, string[], string, number | null, string, string][] = [
    ['tx_op_1', 'opening', 'Italian Bishop Development', 'Beginner', 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', ['Bc4'], '', null, 'Point a bishop at f7.', '3. Bc4 is the defining move of the Italian Game, preparing castling and pressuring f7.'],
    // Middlegame training (tactics & strategy)
    ['tx_mid_1', 'middlegame', 'Royal Knight Fork', 'Beginner', 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['Nc7+'], '', null, 'Look for a square attacking both the king and the rook.', 'Nc7+ delivers a classic royal fork, attacking both e8 and a8 simultaneously.'],
    ['tx_mid_2', 'middlegame', 'Pin on the e-File', 'Intermediate', '4k3/4r3/8/8/8/8/8/4RK2 w - - 0 1', ['Rxe7+'], '', null, 'Exploit the absolute pin along the e-file.', 'Rxe7+ captures the rook cleanly because it cannot flee the king’s line.'],
    ['tx_mid_3', 'middlegame', 'Bishop Skewer on the Diagonal', 'Intermediate', '6k1/8/8/3q4/8/8/6B1/6K1 w - - 0 1', ['Bxd5+'], '', null, 'Use the long light-squared diagonal to strike the queen with check.', 'Bxd5+ wins the black queen right off the long diagonal.'],
    ['tx_mid_4', 'middlegame', 'Central Pawn Break', 'Intermediate', 'r1bqk2r/ppp2ppp/2n5/3pp3/3PP3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 0 6', ['dxe5'], '', null, 'Challenge Black’s central pawn chain with a capture.', 'Opening the center with dxe5 activates White’s pieces while Black’s king is still uncastled.'],
    ['tx_mid_5', 'middlegame', 'Double Attack with Queen', 'Beginner', 'r3k3/ppp2ppp/8/8/8/3Q4/PPP2PPP/4K3 w - - 0 1', ['Qe4+'], '', null, 'Check the king and target the open rook or central squares.', 'Qe4+ seizes the center with tempo and prepares to infiltrate.'],
    // Endgame training (pawn, rook, bishop, knight, queen, opposition, promotion)
    ['tx_end_1', 'endgame', 'Pawn: Promote the Passed Pawn', 'Beginner', '8/4P3/4k3/8/8/8/8/4K3 w - - 0 1', ['e8=Q+'], '', null, 'Push the pawn to the 8th rank.', 'Promoting to a queen delivers check and converts the king and pawn endgame immediately.'],
    ['tx_end_2', 'endgame', 'Pawn: Opposition Key Square', 'Intermediate', '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', ['Kd6'], '', null, 'Advance your king carefully to stay ahead of the pawn.', 'Kd6 keeps the initiative toward the promotion path while denying Black easy equality.'],
    ['tx_end_3', 'endgame', 'Rook: Cut Off the Enemy King', 'Intermediate', '8/8/8/3k4/8/4K3/8/R7 w - - 0 1', ['Ra5+'], '', null, 'Use your rook to push the black king back.', 'Ra5+ forces the king away from the center and activates the rook along the 5th rank.'],
    ['tx_end_4', 'endgame', 'Bishop: Active Long Diagonal', 'Intermediate', '6k1/5p2/6p1/8/8/2B5/5PPP/6K1 w - - 0 1', ['Bf6'], '', null, 'Restrict the enemy king on the dark squares.', 'Bf6 clamps down on g7 and e7, sealing the black king behind its own pawns.'],
    ['tx_end_5', 'endgame', 'Knight: Stop the Passed Pawn', 'Intermediate', '8/8/8/8/4p3/8/2N5/4K1k1 w - - 0 1', ['Ne3'], '', null, 'Blockade the pawn with your knight on the square directly ahead of it.', 'Ne3 blockades the e4 pawn cleanly and prevents it from advancing toward promotion.'],
    ['tx_end_6', 'endgame', 'Queen: Centralize and Check', 'Beginner', '6k1/8/8/8/8/8/5Q2/6K1 w - - 0 1', ['Qa7'], '', null, 'Drive the king toward the back rank.', 'Qa7 cuts off escape toward the center so the white king can approach for checkmate.'],
    // Checkmate patterns
    ['tx_mate_1', 'checkmate', 'Back-Rank Mate in 1', 'Beginner', '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', ['Re8#'], '', 1, 'The black king has no escape square.', '1. Re8# traps the black king behind its own pawns.'],
    ['tx_mate_2', 'checkmate', 'Queen & King Mate in 1', 'Beginner', '6k1/5Q2/6K1/8/8/8/8/8 w - - 0 1', ['Qg7#'], '', 1, 'Support your queen directly next to the enemy king.', '1. Qg7# is defended by the white king on g6.'],
    ['tx_mate_3', 'checkmate', 'Ladder Mate in 2', 'Intermediate', '6k1/8/8/8/8/8/1R6/R5K1 w - - 0 1', ['Ra8+', 'Kf7', 'Rb7+'], '', 2, 'Cut off the ranks with alternating rooks.', 'Driving the king to the edge with coordinated rooks forces checkmate.'],
    ['tx_mate_4', 'checkmate', 'Rook & King Corner Mate', 'Beginner', '7k/5R2/6K1/8/8/8/8/8 w - - 0 1', ['Rf8#'], '', 1, 'Deliver check along the 8th rank while your king guards g7 and h7.', '1. Rf8# is checkmate because the white king controls the escape squares.'],
    // Blunder & Strategy
    ['tx_blunder_1', 'blunder', 'Spot the Hanging Queen', 'Beginner', '4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1', ['Rxd5'], 'Qd5??', null, 'Black left a high-value piece undefended on the d-file.', 'Rxd5 captures the undefended black queen immediately.'],
    ['tx_strat_1', 'strategy', 'Control the Open File', 'Intermediate', 'r3k3/ppp2ppp/8/8/8/8/PPP2PPP/3R2K1 w - - 0 1', ['Re1+'], '', null, 'Seize the open e-file with check.', 'Placing your rook on an open central file activates your piece with tempo.'],
  ];
  for (const t of seedTrainers) {
    dbInstance.run(
      `INSERT OR IGNORE INTO trainer_exercises (id, trainer_type, title, difficulty, fen, solution_moves_json, blunder_san, mate_in, hint, explanation, published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [t[0], t[1], t[2], t[3], t[4], JSON.stringify(t[5]), t[6], t[7], t[8], t[9], now]
    );
  }

  // Seed unlockable feature gates (unlockable with points OR Gambit Pro; admin can lock/unlock all)
  const seedFeatureGates: [string, string, string, string, number, number, number][] = [
    ['pgn_importer', 'PGN Game Importer', 'Paste games from Chess.com or Lichess to auto-analyze eval swings and import blunders into Review.', 'analysis', 1, 350, 1],
    ['chess_clocks', 'Playable Chess Clocks', 'Unlock blitz and rapid time controls (3+2, 5+0, 10+0, 15+10) with increments in Practice Arena.', 'play', 1, 300, 1],
    ['support_form', 'In-App Support Desk', 'Send support requests, billing questions, and bug reports straight to the admin inbox.', 'account', 1, 150, 1],
    ['activity_heatmap', 'Activity Heatmap & Goals', 'Track your 70-day study consistency heatmap and daily XP progress inside Statistics.', 'progress', 1, 200, 1],
    ['streak_freezes', 'Streak Freezes', 'Protect your daily learning streak automatically with earnable streak freezes.', 'progress', 1, 250, 1],
    ['certificates', 'Mastery Certificates', 'Print or save clean Gambit Academy completion certificates for mastered openings and lessons.', 'progress', 1, 400, 1],
    ['voice_coach', 'Read-Aloud Voice Coach', 'Listen to move-by-move explanations hands-free in Opening Tutorial and Beginner Academy.', 'learning', 1, 250, 1],
    ['keyboard_shortcuts', 'Keyboard Shortcuts', 'Step moves with Left/Right arrows, F to flip, H for hints, and T to toggle threats.', 'learning', 1, 150, 1],
    ['pwa_install', 'Installable Mobile App', 'Install Gambit Academy to your phone home screen with offline shell caching.', 'mobile', 1, 200, 1],
    ['trap_gauntlet', 'Opening Trap Gauntlet', 'Rapid-fire interactive board drills built from verified traps and mistakes across all 38 openings.', 'pro_lab', 1, 1200, 1],
    ['endgame_mastery', 'Endgame Mastery Drills', 'Playable endgame challenges covering opposition, Lucena, Philidor, rook mates, and passed pawns.', 'pro_lab', 1, 1500, 1],
    ['opening_matchmaker', 'Opening Matchmaker', 'Ranked compatibility finder across all 38 openings tailored to your playing style and prep comfort.', 'pro_lab', 1, 900, 1],
    ['weakness_radar', 'Weakness Radar & 7-Day Plan', 'Diagnostic breakdown of your weakest openings, accuracy gaps, and prioritized weekly study plan.', 'progress', 1, 1400, 1],
    ['repertoire_audit', 'Repertoire Gap Checker', 'Scan your saved repertoire to detect missing answers against major White and Black defenses.', 'pro_lab', 1, 1250, 1],
    ['strategy_flashcards', 'Strategy Flashcards', 'Interactive spaced-recall flip cards covering plans, pawn breaks, and traps for all 38 openings.', 'learning', 1, 850, 1],
    ['repertoire_export', 'Printable Study Sheets & PGN', 'Download clean PGN opening packs and printable strategy study sheets for offline prep.', 'pro_lab', 1, 1000, 1],
    ['ai_personalities', 'AI Opponent Personality Lab', 'Spar against 5 custom AI styles: Solid, Trickster, Gambit Attacker, Endgame Grinder, and Professor.', 'play', 1, 1600, 1],
  ];
  for (const fg of seedFeatureGates) {
    dbInstance.run(
      `INSERT OR IGNORE INTO feature_gates (id, label, description, category, locked, required_points, premium_included, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [fg[0], fg[1], fg[2], fg[3], fg[4], fg[5], fg[6], now]
    );
  }

  // Seed comprehensive Opening Breakdowns & Strategy Guides for all 38 openings
  for (const [openingId, breakdown] of Object.entries(OPENING_BREAKDOWNS)) {
    const completeness = computeCompleteness(breakdown);
    const status = breakdown.published === false ? 'draft' : 'published';
    dbInstance.run(
      `INSERT OR IGNORE INTO opening_breakdowns (opening_id, payload_json, status, completeness, views_count, practice_sessions, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, ?)`,
      [openingId, JSON.stringify({ ...breakdown, completenessStatus: completeness, published: status === 'published', updatedAt: now }), status, completeness, now]
    );
  }

  // Seed default difficulty-based free opening allowance (6 Beginner, 2 Intermediate, 2 Advanced)
  dbInstance.run(
    `INSERT OR IGNORE INTO platform_settings (key, value_json, updated_at) VALUES (?, ?, ?)`,
    ['free_opening_allowance', JSON.stringify({ Beginner: 6, Intermediate: 2, Advanced: 2 }), now]
  );

  // Safely migrate existing users' previously unlocked/practiced openings into user_opening_entitlements
  // Never resets or deletes any progress, mastery, points, or unlocks.
  const openingDiffRows = queryAll<{ id: string; difficulty: string }>('SELECT id, difficulty FROM openings');
  const openingDiffMap = new Map(openingDiffRows.map((r) => [r.id, r.difficulty]));
  const allUsersForMig = queryAll<{ id: string; state_json: string }>('SELECT id, state_json FROM academy_users');
  for (const u of allUsersForMig) {
    let parsedState: Partial<AcademyUser> = {};
    try {
      parsedState = JSON.parse(u.state_json || '{}') as Partial<AcademyUser>;
    } catch {
      parsedState = {};
    }

    // 1. Migrate permanent point/admin unlocks
    const unlockRows = queryAll<{ opening_id: string; unlock_source: string; unlocked_at: string; expires_at: string | null }>(
      'SELECT opening_id, unlock_source, unlocked_at, expires_at FROM user_opening_unlocks WHERE user_id = ?',
      [u.id]
    );
    for (const ul of unlockRows) {
      if (ul.expires_at && new Date(ul.expires_at).getTime() <= Date.now()) continue;
      const rawDiff = openingDiffMap.get(ul.opening_id);
      const validDiff = rawDiff === 'Beginner' || rawDiff === 'Intermediate' || rawDiff === 'Advanced';
      const src =
        ul.unlock_source === 'admin_grant'
          ? 'admin'
          : ul.unlock_source === 'points'
            ? 'points'
            : ul.unlock_source === 'subscription'
              ? 'subscription'
              : 'free_allowance';
      const entId = `ent_${u.id}_${ul.opening_id}`.slice(0, 120);
      dbInstance.run(
        `INSERT OR IGNORE INTO user_opening_entitlements
         (id, user_id, opening_id, difficulty, access_source, first_accessed_at, last_practiced_at, practice_sessions, replay_count, completed, classified_uncertain)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?)`,
        [entId, u.id, ul.opening_id, validDiff ? rawDiff : 'Beginner', src, ul.unlocked_at || now, ul.unlocked_at || now, validDiff ? 0 : 1]
      );
    }

    // 2. Migrate any opening previously accessed/practiced in mastery
    const mastery = parsedState.mastery || {};
    for (const [opId, m] of Object.entries(mastery)) {
      if (!m) continue;
      const hasActivity =
        Boolean(m.lessonCompleted) ||
        (m.variationsCompleted?.length || 0) > 0 ||
        (m.practiceGames || 0) > 0 ||
        (m.masteryScore || 0) > 0;
      if (!hasActivity) continue;
      const rawDiff = openingDiffMap.get(opId);
      const validDiff = rawDiff === 'Beginner' || rawDiff === 'Intermediate' || rawDiff === 'Advanced';
      const ts = m.lastPracticedAt || now;
      const entId = `ent_${u.id}_${opId}`.slice(0, 120);
      dbInstance.run(
        `INSERT OR IGNORE INTO user_opening_entitlements
         (id, user_id, opening_id, difficulty, access_source, first_accessed_at, last_practiced_at, practice_sessions, replay_count, completed, classified_uncertain)
         VALUES (?, ?, ?, ?, 'free_allowance', ?, ?, ?, 0, ?, ?)`,
        [entId, u.id, opId, validDiff ? rawDiff : 'Beginner', ts, ts, Math.max(1, m.practiceGames || 1), m.lessonCompleted ? 1 : 0, validDiff ? 0 : 1]
      );
    }
  }

  initEnterpriseDb(dbInstance);
  persistDb();
  return dbInstance;
}

export function getAllOpenings(includeUnpublished = false): Opening[] {
  const rows = queryAll<{ payload_json: string }>(
    includeUnpublished
      ? 'SELECT payload_json FROM openings ORDER BY name ASC'
      : 'SELECT payload_json FROM openings WHERE published = 1 ORDER BY name ASC'
  );
  return rows.map((r) => JSON.parse(r.payload_json) as Opening);
}
