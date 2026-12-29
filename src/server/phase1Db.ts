import { Chess } from 'chess.js';
import { getSetting, queryAll, queryOne, runSql, setSetting } from './chessDb.ts';

export const SKILL_CATEGORIES = [
  { id: 'opening_knowledge', label: 'Opening Knowledge', description: 'Principles, traps, and main-line recall.' },
  { id: 'tactical_awareness', label: 'Tactical Awareness', description: 'Spotting forks, pins, skewers, and combinations.' },
  { id: 'piece_movement', label: 'Piece Movement', description: 'Accurate piece geometry and safe squares.' },
  { id: 'checkmate_knowledge', label: 'Checkmate Knowledge', description: 'Delivering mating nets and back-rank mates.' },
  { id: 'defensive_awareness', label: 'Defensive Awareness', description: 'Stopping threats and saving hanging pieces.' },
  { id: 'strategic_understanding', label: 'Strategic Understanding', description: 'Pawn structure, center control, and piece coordination.' },
  { id: 'endgame_knowledge', label: 'Endgame Knowledge', description: 'Promotions, opposition, and mating technique.' },
  { id: 'calculation_planning', label: 'Calculation & Planning', description: 'Thinking ahead accurately without hints.' },
  { id: 'board_awareness', label: 'Board Awareness', description: 'Recognizing attacks, checks, and undefended squares.' },
  { id: 'game_analysis', label: 'Game Analysis', description: 'Reviewing completed games and spotting errors.' },
] as const;

export type SkillCategoryId = (typeof SKILL_CATEGORIES)[number]['id'];

export interface DailyRewardSlot {
  day: number;
  label: string;
  xp: number;
  points: number;
  badgeLabel?: string;
}

export interface WeeklyGoalTemplate {
  goalKey: string;
  label: string;
  target: number;
  rewardXp: number;
  rewardPoints: number;
}

export interface Phase1Config {
  freeDailyPuzzles: number;
  premiumDailyPuzzles: number;
  puzzleBaseXp: number;
  puzzleNoHintBonusXp: number;
  puzzleBasePoints: number;
  dailyCompleteBonusXp: number;
  dailyCompleteBonusPoints: number;
  streakFreezeCostPoints: number;
  skillThresholds: {
    developing: number;
    intermediate: number;
    advanced: number;
    expert: number;
  };
  dailyRewardCalendar: DailyRewardSlot[];
  weeklyGoalTemplates: WeeklyGoalTemplate[];
}

export const DEFAULT_PHASE1_CONFIG: Phase1Config = {
  freeDailyPuzzles: 3,
  premiumDailyPuzzles: 12,
  puzzleBaseXp: 25,
  puzzleNoHintBonusXp: 15,
  puzzleBasePoints: 15,
  dailyCompleteBonusXp: 60,
  dailyCompleteBonusPoints: 40,
  streakFreezeCostPoints: 50,
  skillThresholds: {
    developing: 25,
    intermediate: 45,
    advanced: 68,
    expert: 85,
  },
  dailyRewardCalendar: [
    { day: 1, label: 'Day 1 Kickoff', xp: 20, points: 10 },
    { day: 2, label: 'Day 2 Focus', xp: 25, points: 15 },
    { day: 3, label: 'Day 3 Tactician', xp: 30, points: 20, badgeLabel: '3-Day Spark' },
    { day: 4, label: 'Day 4 Momentum', xp: 40, points: 20 },
    { day: 5, label: 'Day 5 Strategist', xp: 45, points: 30 },
    { day: 6, label: 'Day 6 Contender', xp: 55, points: 35, badgeLabel: 'Rising Star' },
    { day: 7, label: 'Day 7 Champion', xp: 100, points: 75, badgeLabel: 'Weekly Crown' },
  ],
  weeklyGoalTemplates: [
    { goalKey: 'puzzles_week', label: 'Solve 10 Daily Puzzles', target: 10, rewardXp: 80, rewardPoints: 50 },
    { goalKey: 'lessons_week', label: 'Complete 3 Path Lessons', target: 3, rewardXp: 90, rewardPoints: 55 },
    { goalKey: 'games_week', label: 'Play 3 Practice Games', target: 3, rewardXp: 70, rewardPoints: 45 },
    { goalKey: 'openings_week', label: 'Practice 2 Openings', target: 2, rewardXp: 75, rewardPoints: 45 },
    { goalKey: 'milestone_week', label: 'Earn 1 Daily Bonus', target: 1, rewardXp: 60, rewardPoints: 40 },
  ],
};

export function getPhase1Config(): Phase1Config {
  const saved = getSetting<Partial<Phase1Config>>('phase1_config', {});
  return {
    ...DEFAULT_PHASE1_CONFIG,
    ...saved,
    skillThresholds: {
      ...DEFAULT_PHASE1_CONFIG.skillThresholds,
      ...(saved?.skillThresholds || {}),
    },
    dailyRewardCalendar:
      Array.isArray(saved?.dailyRewardCalendar) && saved.dailyRewardCalendar.length === 7
        ? saved.dailyRewardCalendar
        : DEFAULT_PHASE1_CONFIG.dailyRewardCalendar,
    weeklyGoalTemplates:
      Array.isArray(saved?.weeklyGoalTemplates) && saved.weeklyGoalTemplates.length > 0
        ? saved.weeklyGoalTemplates
        : DEFAULT_PHASE1_CONFIG.weeklyGoalTemplates,
  };
}

export function savePhase1Config(next: Phase1Config): void {
  setSetting('phase1_config', next);
}

export interface Phase1AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardXp: number;
  rewardPoints: number;
  category: 'puzzles' | 'streak' | 'paths' | 'skills' | 'daily';
}

export const PHASE1_ACHIEVEMENTS: Phase1AchievementDef[] = [
  { id: 'p1_first_puzzle', title: 'First Spark', description: 'Solve your first daily puzzle.', rewardXp: 30, rewardPoints: 20, category: 'puzzles' },
  { id: 'p1_five_puzzles', title: 'Sharp Eyes', description: 'Solve 5 daily puzzles.', rewardXp: 60, rewardPoints: 40, category: 'puzzles' },
  { id: 'p1_no_hint_master', title: 'Solo Tactician', description: 'Solve 3 puzzles without using hints.', rewardXp: 75, rewardPoints: 50, category: 'puzzles' },
  { id: 'p1_daily_sweep', title: 'Daily Sweep', description: 'Complete every puzzle in your daily allowance.', rewardXp: 80, rewardPoints: 50, category: 'daily' },
  { id: 'p1_streak_3', title: 'Three-Day Spark', description: 'Reach a 3-day learning streak.', rewardXp: 50, rewardPoints: 30, category: 'streak' },
  { id: 'p1_streak_7', title: 'Unstoppable Week', description: 'Reach a 7-day learning streak.', rewardXp: 120, rewardPoints: 80, category: 'streak' },
  { id: 'p1_first_path_lesson', title: 'Pathfinder', description: 'Complete your first Learning Path lesson.', rewardXp: 35, rewardPoints: 20, category: 'paths' },
  { id: 'p1_complete_path', title: 'Path Champion', description: 'Complete an entire Learning Path.', rewardXp: 180, rewardPoints: 120, category: 'paths' },
  { id: 'p1_skill_developing', title: 'Rising Mind', description: 'Reach an overall skill score of 35+.', rewardXp: 60, rewardPoints: 40, category: 'skills' },
  { id: 'p1_skill_intermediate', title: 'Club Tactician', description: 'Reach an overall skill score of 55+.', rewardXp: 120, rewardPoints: 80, category: 'skills' },
];

export interface SeedPuzzle {
  id: string;
  title: string;
  theme: string;
  category: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  fen: string;
  solutionSan: string;
  altSolutions?: string[];
  hint: string;
  explanation: string;
  estimatedSeconds: number;
  rewardXp: number;
  rewardPoints: number;
  isDaily: boolean;
  accessTier: 'free' | 'premium';
}

const VERIFIED_PUZZLES: SeedPuzzle[] = [
  {
    id: 'pz1_scholars',
    title: "Scholar's Mate Strike",
    theme: 'Checkmate in 1',
    category: 'Checkmate in 1',
    difficulty: 'Beginner',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solutionSan: 'Qxf7#',
    hint: 'Look at the weak f7 pawn — both your queen and bishop aim right at it.',
    explanation: 'Qxf7# delivers instant checkmate because the White bishop on c4 guards the queen, leaving the Black king with no escape squares.',
    estimatedSeconds: 20,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_backrank',
    title: 'Back-Rank Trap',
    theme: 'Checkmate in 1',
    category: 'Checkmate in 1',
    difficulty: 'Beginner',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solutionSan: 'Re8#',
    hint: 'Black’s pawns block their own king from stepping forward. Check the 8th rank.',
    explanation: 'Re8# is back-rank checkmate! Black’s king is trapped behind its own f7, g7, and h7 pawns — always remember to make "luft" (an escape square) in your own games.',
    estimatedSeconds: 15,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_fork_royal',
    title: 'Royal Queen Fork',
    theme: 'Forks',
    category: 'Forks',
    difficulty: 'Beginner',
    fen: '4k3/8/q7/3N4/8/8/8/4K3 w - - 0 1',
    solutionSan: 'Nc7+',
    hint: 'Find a safe square where your knight checks the king AND attacks the queen.',
    explanation: 'Nc7+ delivers a devastating royal fork, attacking the Black king on e8 and the queen on a6 simultaneously. Black must move the king, letting you capture the queen next turn.',
    estimatedSeconds: 25,
    rewardXp: 30,
    rewardPoints: 20,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_smothered',
    title: 'Smothered Mate Finale',
    theme: 'Checkmate in 1',
    category: 'Checkmate in 1',
    difficulty: 'Intermediate',
    fen: '6rk/6pp/7N/8/8/8/8/6K1 w - - 0 1',
    solutionSan: 'Nf7#',
    hint: 'The Black king is completely surrounded by its own rook and pawns.',
    explanation: 'Nf7# is a classic smothered mate! Even though only a single knight attacks the king, Black’s rook and pawns box it in completely.',
    estimatedSeconds: 25,
    rewardXp: 35,
    rewardPoints: 20,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_arabian',
    title: 'Arabian Mate Pattern',
    theme: 'Checkmate in 1',
    category: 'Checkmate in 1',
    difficulty: 'Intermediate',
    fen: '7k/6R1/5N2/8/8/8/8/6K1 w - - 0 1',
    solutionSan: 'Rh7#',
    hint: 'Your knight on f6 guards the h7 square right next to the king.',
    explanation: 'Rh7# is the timeless Arabian Mate pattern: the rook stands directly adjacent to the king, protected by the knight, which also cuts off the g8 escape square.',
    estimatedSeconds: 25,
    rewardXp: 35,
    rewardPoints: 20,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_def_scholar',
    title: 'Defend Against Scholar’s Mate',
    theme: 'Defensive moves',
    category: 'Defensive moves',
    difficulty: 'Beginner',
    fen: 'r1bqkb1r/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 4 4',
    solutionSan: 'g6',
    altSolutions: ['Qe7', 'Nh6'],
    hint: 'Block the White queen’s diagonal to f7 while attacking the queen!',
    explanation: 'g6 blocks the queen’s path to f7 and gains a tempo by attacking it. Watch out for Qf3 afterward — meeting it with Nf6 seals the mate threat completely.',
    estimatedSeconds: 20,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_fork_k_r',
    title: 'Knight Fork on the Rook',
    theme: 'Forks',
    category: 'Forks',
    difficulty: 'Beginner',
    fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
    solutionSan: 'Nc7+',
    hint: 'Can your knight hit both the king and the rook on a8?',
    explanation: 'Nc7+ wins the rook cleanly with a knight fork. Knights excel at attacking pieces placed on squares of the same color.',
    estimatedSeconds: 20,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_pin_rook',
    title: 'Central File Pin',
    theme: 'Pins',
    category: 'Pins',
    difficulty: 'Beginner',
    fen: '4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1',
    solutionSan: 'Rxe7+',
    hint: 'The Black rook sits on the same file right in front of its king.',
    explanation: 'Rxe7+ captures the pinned rook with check! Look for straight-line alignments between enemy kings and undefended pieces.',
    estimatedSeconds: 15,
    rewardXp: 20,
    rewardPoints: 12,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_pin_q_win',
    title: 'Break the Pin',
    theme: 'Pins',
    category: 'Pins',
    difficulty: 'Intermediate',
    fen: 'r3k3/8/8/1b6/8/8/4Q3/4K3 w - - 0 1',
    solutionSan: 'Qxb5+',
    hint: 'Your queen attacks the undefended bishop with check!',
    explanation: 'Qxb5+ wins a free bishop with check while stepping away from any counterplay. Checks are forcing moves that limit your opponent’s replies.',
    estimatedSeconds: 25,
    rewardXp: 35,
    rewardPoints: 20,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_skewer_q',
    title: 'Back-Rank Capture Check',
    theme: 'Skewers',
    category: 'Skewers',
    difficulty: 'Intermediate',
    fen: '4k3/8/8/8/8/8/8/R3r1K1 w - - 0 1',
    solutionSan: 'Rxe1+',
    hint: 'Eliminate the checking rook on e1 with check of your own!',
    explanation: 'Rxe1+ removes the attacker with check, keeping full initiative and transitioning into a winning rook endgame.',
    estimatedSeconds: 20,
    rewardXp: 30,
    rewardPoints: 18,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_disc_attack',
    title: 'Discovered Attack on the Queen',
    theme: 'Discovered attacks',
    category: 'Discovered attacks',
    difficulty: 'Intermediate',
    fen: '4k3/4q3/8/8/4B3/8/8/4R1K1 w - - 0 1',
    solutionSan: 'Bc6+',
    hint: 'Move the bishop with check so your rook behind it attacks the Black queen!',
    explanation: 'Bc6+ is a classic discovered attack: the bishop checks the Black king while the White rook simultaneously targets the pinned queen on e7.',
    estimatedSeconds: 30,
    rewardXp: 40,
    rewardPoints: 25,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_disc_rook',
    title: 'Discovered Check vs Rook',
    theme: 'Discovered attacks',
    category: 'Discovered attacks',
    difficulty: 'Advanced',
    fen: '3rk3/8/8/3B4/8/8/8/3RK3 w - - 0 1',
    solutionSan: 'Bc6+',
    hint: 'Slide the bishop to give check while unmasking your rook on d1.',
    explanation: 'Bc6+ delivers a sharp check while uncovering the d1 rook directly against Black’s rook on d8 — winning the rook on the next move!',
    estimatedSeconds: 35,
    rewardXp: 50,
    rewardPoints: 30,
    isDaily: true,
    accessTier: 'premium',
  },
  {
    id: 'pz1_open_f7',
    title: 'Italian f7 Tactical Strike',
    theme: 'Opening tactics',
    category: 'Opening tactics',
    difficulty: 'Intermediate',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 2 4',
    solutionSan: 'Nxf7',
    altSolutions: ['Bxf7+'],
    hint: 'Count how many White pieces attack f7 versus how many defend it.',
    explanation: 'Nxf7 crashes straight into Black’s vulnerable f7 square, forking the Black queen on d8 and rook on h8! This is the famous Fried Liver Attack threat.',
    estimatedSeconds: 25,
    rewardXp: 35,
    rewardPoints: 22,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_promo',
    title: 'Crowning Promotion',
    theme: 'Endgame puzzles',
    category: 'Endgame puzzles',
    difficulty: 'Beginner',
    fen: '8/4P3/4k3/8/8/8/8/4K3 w - - 0 1',
    solutionSan: 'e8=Q+',
    hint: 'Push the passed pawn to the 8th rank and promote to a queen with check.',
    explanation: 'e8=Q+ promotes the pawn directly into a queen with check, turning an endgame pawn advantage into an overwhelming win.',
    estimatedSeconds: 15,
    rewardXp: 20,
    rewardPoints: 12,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_ladder',
    title: 'Ladder Checkmate',
    theme: 'Endgame puzzles',
    category: 'Endgame puzzles',
    difficulty: 'Beginner',
    fen: '7k/R7/8/8/8/8/1R6/6K1 w - - 0 1',
    solutionSan: 'Rb8#',
    hint: 'Your rook on a7 already guards the 7th rank — deliver mate on the 8th rank!',
    explanation: 'Rb8# completes the ladder (lawnmower) checkmate! Two rooks working together easily march the enemy king to the edge of the board.',
    estimatedSeconds: 15,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_save_piece',
    title: 'Punish the Early Queen',
    theme: 'Saving a threatened piece',
    category: 'Saving a threatened piece',
    difficulty: 'Beginner',
    fen: 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solutionSan: 'Nxh4',
    hint: 'Black moved the queen out too early — is it completely hanging?',
    explanation: 'Nxh4 wins the enemy queen for free! Always check whether your opponent left a high-value piece undefended before moving defensively.',
    estimatedSeconds: 15,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
  {
    id: 'pz1_backrank_q',
    title: 'Queen Back-Rank Decisive Blow',
    theme: 'Tactical combinations',
    category: 'Tactical combinations',
    difficulty: 'Advanced',
    fen: '3r2k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1',
    solutionSan: 'Qxd8#',
    hint: 'Your queen dominates the d-file — capture the defender on d8!',
    explanation: 'Qxd8# wins the rook AND delivers instant back-rank checkmate. Always inspect forcing captures on the back rank.',
    estimatedSeconds: 20,
    rewardXp: 45,
    rewardPoints: 28,
    isDaily: true,
    accessTier: 'premium',
  },
  {
    id: 'pz1_mate_k_q',
    title: 'Queen Support Mate',
    theme: 'Checkmate in 1',
    category: 'Checkmate in 1',
    difficulty: 'Beginner',
    fen: '6k1/5Q2/6K1/8/8/8/8/8 w - - 0 1',
    solutionSan: 'Qg7#',
    hint: 'Your king protects the g7 square — move the queen right in front of Black’s king.',
    explanation: 'Qg7# is checkmate supported by the king on g6. Never stalemate when you have a supported mate right next to the enemy king!',
    estimatedSeconds: 15,
    rewardXp: 25,
    rewardPoints: 15,
    isDaily: true,
    accessTier: 'free',
  },
];

export interface LearningPathModule {
  id: string;
  title: string;
  summary: string;
  lessons: {
    id: string;
    title: string;
    durationMin: number;
    skillCategory: SkillCategoryId;
    rewardXp: number;
    rewardPoints: number;
    actionTab?: 'learn' | 'openings' | 'play' | 'train' | 'hub';
    tip: string;
  }[];
}

const SEED_PATHS: {
  id: string;
  slug: string;
  title: string;
  description: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  color: string;
  sortOrder: number;
  accessTier: 'free' | 'premium';
  rewardXp: number;
  rewardPoints: number;
  prerequisitePathId: string | null;
  modules: LearningPathModule[];
}[] = [
  {
    id: 'path_beginner',
    slug: 'complete-beginner',
    title: 'Complete Beginner',
    description: 'Master board setup, piece movement, captures, check, checkmate, and special chess rules.',
    difficulty: 'Beginner',
    color: 'amber',
    sortOrder: 1,
    accessTier: 'free',
    rewardXp: 150,
    rewardPoints: 80,
    prerequisitePathId: null,
    modules: [
      {
        id: 'm_beg_1',
        title: 'Board & Piece Basics',
        summary: 'Learn the board coordinates and how every piece moves.',
        lessons: [
          { id: 'beg_setup', title: 'Board Setup & Coordinates', durationMin: 4, skillCategory: 'board_awareness', rewardXp: 30, rewardPoints: 15, actionTab: 'learn', tip: 'Light square on the right corner! Files are a–h, ranks are 1–8.' },
          { id: 'beg_pieces', title: 'How Every Piece Moves', durationMin: 6, skillCategory: 'piece_movement', rewardXp: 35, rewardPoints: 20, actionTab: 'learn', tip: 'Knights jump in L-shapes and love the center; bishops slice diagonals.' },
          { id: 'beg_captures', title: 'Safe Captures & Piece Values', durationMin: 5, skillCategory: 'defensive_awareness', rewardXp: 35, rewardPoints: 20, actionTab: 'learn', tip: 'Pawn 1, Knight/Bishop 3, Rook 5, Queen 9 — always count defenders!' },
        ],
      },
      {
        id: 'm_beg_2',
        title: 'Winning the Game',
        summary: 'Understand check, checkmate, stalemate, and castling.',
        lessons: [
          { id: 'beg_check', title: 'Check vs Checkmate', durationMin: 5, skillCategory: 'checkmate_knowledge', rewardXp: 40, rewardPoints: 20, actionTab: 'hub', tip: 'Escape check three ways: Move the king, Block the path, or Capture the attacker.' },
          { id: 'beg_special', title: 'Castling, En Passant & Promotion', durationMin: 5, skillCategory: 'piece_movement', rewardXp: 40, rewardPoints: 20, actionTab: 'learn', tip: 'Castle early to tuck your king behind pawns and connect your rooks.' },
        ],
      },
    ],
  },
  {
    id: 'path_fundamentals',
    slug: 'chess-fundamentals',
    title: 'Chess Fundamentals',
    description: 'Build strong habits: opening principles, center control, development, and king safety.',
    difficulty: 'Beginner',
    color: 'sky',
    sortOrder: 2,
    accessTier: 'free',
    rewardXp: 180,
    rewardPoints: 100,
    prerequisitePathId: null,
    modules: [
      {
        id: 'm_fund_1',
        title: 'Opening Principles',
        summary: 'Win the opening without memorizing endless moves.',
        lessons: [
          { id: 'fund_center', title: 'Control the Center (e4, d4, e5, d5)', durationMin: 5, skillCategory: 'opening_knowledge', rewardXp: 35, rewardPoints: 20, actionTab: 'openings', tip: 'Pawns in the center control key squares and open lines for your bishops.' },
          { id: 'fund_dev', title: 'Knights Before Bishops & Rapid Development', durationMin: 5, skillCategory: 'opening_knowledge', rewardXp: 35, rewardPoints: 20, actionTab: 'openings', tip: 'Develop every minor piece once before launching early queen raids.' },
          { id: 'fund_safety', title: 'King Safety & Early Castling', durationMin: 4, skillCategory: 'defensive_awareness', rewardXp: 35, rewardPoints: 20, actionTab: 'play', tip: 'Aim to castle within your first 8–10 moves in open games.' },
        ],
      },
      {
        id: 'm_fund_2',
        title: 'Simple Tactics & Endgames',
        summary: 'Turn solid positions into wins.',
        lessons: [
          { id: 'fund_tactics', title: 'Checks, Captures & Threats Checklist', durationMin: 6, skillCategory: 'board_awareness', rewardXp: 40, rewardPoints: 25, actionTab: 'hub', tip: 'Before every move, scan checks, captures, and threats for BOTH sides.' },
          { id: 'fund_endgame', title: 'Ladder & Queen Checkmates', durationMin: 6, skillCategory: 'endgame_knowledge', rewardXp: 40, rewardPoints: 25, actionTab: 'train', tip: 'Box the enemy king steadily toward the edge of the board — avoid stalemate!' },
        ],
      },
    ],
  },
  {
    id: 'path_tactical',
    slug: 'tactical-player',
    title: 'Tactical Player',
    description: 'Sharpen your vision with forks, pins, skewers, discovered attacks, and combos.',
    difficulty: 'Intermediate',
    color: 'pink',
    sortOrder: 3,
    accessTier: 'free',
    rewardXp: 220,
    rewardPoints: 120,
    prerequisitePathId: null,
    modules: [
      {
        id: 'm_tac_1',
        title: 'Core Tactical Motifs',
        summary: 'Recognize instant winning patterns in seconds.',
        lessons: [
          { id: 'tac_forks', title: 'Knight & Queen Forks', durationMin: 6, skillCategory: 'tactical_awareness', rewardXp: 40, rewardPoints: 25, actionTab: 'hub', tip: 'Look for undefended targets sitting on the same knight jump color.' },
          { id: 'tac_pins', title: 'Absolute & Relative Pins', durationMin: 6, skillCategory: 'tactical_awareness', rewardXp: 40, rewardPoints: 25, actionTab: 'hub', tip: 'Pile up pressure on a pinned piece with pawns before capturing it.' },
          { id: 'tac_skewers', title: 'Skewers & X-Ray Attacks', durationMin: 6, skillCategory: 'calculation_planning', rewardXp: 45, rewardPoints: 25, actionTab: 'hub', tip: 'A skewer hits the valuable piece in front so it must step aside.' },
          { id: 'tac_disc', title: 'Discovered Attacks & Checks', durationMin: 7, skillCategory: 'calculation_planning', rewardXp: 50, rewardPoints: 30, actionTab: 'hub', tip: 'Discovered checks are deadly because the moving piece gets a free tempo!' },
        ],
      },
    ],
  },
  {
    id: 'path_openings',
    slug: 'opening-specialist',
    title: 'Opening Specialist',
    description: 'Connect classic opening traps, Italian/Ruy Lopez plans, and sharp defenses.',
    difficulty: 'Intermediate',
    color: 'emerald',
    sortOrder: 4,
    accessTier: 'free',
    rewardXp: 240,
    rewardPoints: 130,
    prerequisitePathId: 'path_fundamentals',
    modules: [
      {
        id: 'm_open_1',
        title: 'Building a Repertoire',
        summary: 'Master reliable lines with both White and Black.',
        lessons: [
          { id: 'open_italian', title: 'Italian Game & Attacking f7', durationMin: 7, skillCategory: 'opening_knowledge', rewardXp: 45, rewardPoints: 25, actionTab: 'openings', tip: 'Develop Bc4 and Nf3 quickly to pressure Black’s weakest starting pawn.' },
          { id: 'open_london', title: 'London System Setup', durationMin: 6, skillCategory: 'strategic_understanding', rewardXp: 45, rewardPoints: 25, actionTab: 'openings', tip: 'Solid pyramid with d4, Bf4, e3, and c3 works against almost any setup.' },
          { id: 'open_traps', title: 'Spotting Common Opening Traps', durationMin: 7, skillCategory: 'board_awareness', rewardXp: 50, rewardPoints: 30, actionTab: 'hub', tip: 'Never grab a poisoned pawn while your king is still stuck in the center.' },
        ],
      },
    ],
  },
  {
    id: 'path_strategic',
    slug: 'strategic-player',
    title: 'Strategic Player',
    description: 'Master pawn structures, weak squares, open files, and long-term positional planning.',
    difficulty: 'Intermediate',
    color: 'violet',
    sortOrder: 5,
    accessTier: 'premium',
    rewardXp: 280,
    rewardPoints: 160,
    prerequisitePathId: 'path_fundamentals',
    modules: [
      {
        id: 'm_str_1',
        title: 'Positional Foundations',
        summary: 'Outplay opponents even when no immediate tactic exists.',
        lessons: [
          { id: 'str_pawns', title: 'Pawn Structures & Chains', durationMin: 8, skillCategory: 'strategic_understanding', rewardXp: 55, rewardPoints: 30, actionTab: 'openings', tip: 'Attack the base of an opponent’s pawn chain to collapse their center.' },
          { id: 'str_files', title: 'Rooks on Open & Half-Open Files', durationMin: 7, skillCategory: 'strategic_understanding', rewardXp: 55, rewardPoints: 30, actionTab: 'play', tip: 'Double rooks on the 7th rank to sweep pawns and trap the enemy king.' },
          { id: 'str_outposts', title: 'Weak Squares & Knight Outposts', durationMin: 8, skillCategory: 'calculation_planning', rewardXp: 60, rewardPoints: 35, actionTab: 'play', tip: 'An outpost guarded by a pawn where enemy pawns can’t chase your knight is pure gold.' },
        ],
      },
    ],
  },
  {
    id: 'path_advanced',
    slug: 'advanced-player',
    title: 'Advanced Player',
    description: 'Deep calculation, endgame technique, game analysis, and tournament-level mastery.',
    difficulty: 'Advanced',
    color: 'indigo',
    sortOrder: 6,
    accessTier: 'premium',
    rewardXp: 350,
    rewardPoints: 200,
    prerequisitePathId: 'path_tactical',
    modules: [
      {
        id: 'm_adv_1',
        title: 'Mastery & Precision',
        summary: 'Eliminate blunders and convert small edges into victories.',
        lessons: [
          { id: 'adv_calc', title: 'Candidate Moves & Deep Calculation', durationMin: 10, skillCategory: 'calculation_planning', rewardXp: 70, rewardPoints: 40, actionTab: 'train', tip: 'Always compare 2–3 candidate moves before committing to the first appealing idea.' },
          { id: 'adv_endgame', title: 'Key Endgame Technique', durationMin: 10, skillCategory: 'endgame_knowledge', rewardXp: 70, rewardPoints: 40, actionTab: 'train', tip: 'In the endgame, your king becomes a powerful fighting piece — activate it!' },
          { id: 'adv_review', title: 'Objective Game Review', durationMin: 8, skillCategory: 'game_analysis', rewardXp: 65, rewardPoints: 40, actionTab: 'play', tip: 'Review your worst mistake from every game and ask what threat you missed.' },
        ],
      },
    ],
  },
];

function safeAddColumn(table: string, colName: string, definition: string): void {
  const cols = queryAll<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === colName)) {
    runSql(`ALTER TABLE ${table} ADD COLUMN ${colName} ${definition}`);
  }
}

export function initPhase1Db(): void {
  // Extend existing chess_puzzles table safely without losing any existing rows
  safeAddColumn('chess_puzzles', 'category', "TEXT NOT NULL DEFAULT 'Tactical combinations'");
  safeAddColumn('chess_puzzles', 'alt_solutions_json', "TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn('chess_puzzles', 'reward_xp', 'INTEGER NOT NULL DEFAULT 25');
  safeAddColumn('chess_puzzles', 'reward_points', 'INTEGER NOT NULL DEFAULT 15');
  safeAddColumn('chess_puzzles', 'access_tier', "TEXT NOT NULL DEFAULT 'free'");
  safeAddColumn('chess_puzzles', 'estimated_seconds', 'INTEGER NOT NULL DEFAULT 25');

  runSql(`
    CREATE TABLE IF NOT EXISTS daily_puzzle_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      puzzle_id TEXT NOT NULL,
      puzzle_date TEXT NOT NULL,
      solved INTEGER NOT NULL DEFAULT 0,
      hints_used INTEGER NOT NULL DEFAULT 0,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      first_try INTEGER NOT NULL DEFAULT 0,
      reward_xp INTEGER NOT NULL DEFAULT 0,
      reward_points INTEGER NOT NULL DEFAULT 0,
      played_moves_json TEXT NOT NULL DEFAULT '[]',
      completed_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, puzzle_id, puzzle_date)
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_dpa_user_date ON daily_puzzle_attempts(user_id, puzzle_date)');

  runSql(`
    CREATE TABLE IF NOT EXISTS user_skill_profiles (
      user_id TEXT PRIMARY KEY,
      overall_score INTEGER NOT NULL DEFAULT 0,
      overall_level TEXT NOT NULL DEFAULT 'Beginner',
      skills_json TEXT NOT NULL,
      history_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS skill_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      event_key TEXT NOT NULL,
      delta INTEGER NOT NULL,
      score_after INTEGER NOT NULL,
      source_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, category, event_key)
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_skill_events_user ON skill_events(user_id, created_at)');

  runSql(`
    CREATE TABLE IF NOT EXISTS learning_paths (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT 'amber',
      sort_order INTEGER NOT NULL DEFAULT 0,
      access_tier TEXT NOT NULL DEFAULT 'free',
      reward_xp INTEGER NOT NULL DEFAULT 150,
      reward_points INTEGER NOT NULL DEFAULT 80,
      prerequisite_path_id TEXT,
      modules_json TEXT NOT NULL,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS user_learning_path_progress (
      user_id TEXT NOT NULL,
      path_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 100,
      completed_at TEXT NOT NULL,
      PRIMARY KEY(user_id, path_id, lesson_id)
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS daily_reward_claims (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      claim_date TEXT NOT NULL,
      cycle_day INTEGER NOT NULL,
      reward_xp INTEGER NOT NULL,
      reward_points INTEGER NOT NULL,
      badge_label TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, claim_date)
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS user_learning_streaks (
      user_id TEXT PRIMARY KEY,
      current_streak INTEGER NOT NULL DEFAULT 0,
      best_streak INTEGER NOT NULL DEFAULT 0,
      last_activity_date TEXT,
      streak_freeze_count INTEGER NOT NULL DEFAULT 0,
      history_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS user_weekly_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      week_key TEXT NOT NULL,
      goal_key TEXT NOT NULL,
      label TEXT NOT NULL,
      target INTEGER NOT NULL,
      progress INTEGER NOT NULL DEFAULT 0,
      reward_xp INTEGER NOT NULL DEFAULT 50,
      reward_points INTEGER NOT NULL DEFAULT 30,
      claimed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, week_key, goal_key)
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS user_phase1_achievements (
      user_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      unlocked_at TEXT NOT NULL,
      reward_xp INTEGER NOT NULL DEFAULT 0,
      reward_points INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(user_id, achievement_id)
    )
  `);

  // Seed verified chess.js-validated puzzles idempotently
  const now = new Date().toISOString();
  // Repair legacy pz_fork_knight FEN where White's king started in check
  runSql(
    `UPDATE chess_puzzles
     SET fen = ?, hint = ?, explanation = ?, updated_at = ?
     WHERE id = 'pz_fork_knight' AND fen = '4k3/8/8/3N4/8/8/8/4K2q w - - 0 1'`,
    [
      '4k3/8/q7/3N4/8/8/8/4K3 w - - 0 1',
      'Jump the knight to attack both the king and queen at once.',
      'Nc7+ delivers a classic royal knight fork, attacking the black king on e8 and winning the queen on a6.',
      now,
    ]
  );
  for (const p of VERIFIED_PUZZLES) {
    const existing = queryOne<{ id: string }>('SELECT id FROM chess_puzzles WHERE id = ?', [p.id]);
    if (existing) continue;
    try {
      const check = new Chess(p.fen);
      const mv = check.move(p.solutionSan);
      if (!mv) continue;
      if (p.altSolutions?.length) {
        for (const alt of p.altSolutions) {
          const altCheck = new Chess(p.fen);
          if (!altCheck.move(alt)) throw new Error(`Invalid alt move ${alt} for ${p.id}`);
        }
      }
    } catch {
      continue;
    }
    runSql(
      `INSERT INTO chess_puzzles
        (id, title, theme, category, difficulty, fen, solution_san, alt_solutions_json, hint, explanation, is_daily, active, access_tier, estimated_seconds, reward_xp, reward_points, attempts, solved, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [
        p.id,
        p.title,
        p.theme,
        p.category,
        p.difficulty,
        p.fen,
        p.solutionSan,
        JSON.stringify(p.altSolutions || []),
        p.hint,
        p.explanation,
        p.isDaily ? 1 : 0,
        p.accessTier,
        p.estimatedSeconds,
        p.rewardXp,
        p.rewardPoints,
        now,
        now,
      ]
    );
  }

  // Seed structured learning paths idempotently
  for (const pathDef of SEED_PATHS) {
    const existing = queryOne<{ id: string }>('SELECT id FROM learning_paths WHERE id = ?', [pathDef.id]);
    if (existing) continue;
    runSql(
      `INSERT INTO learning_paths
        (id, slug, title, description, difficulty, color, sort_order, access_tier, reward_xp, reward_points, prerequisite_path_id, modules_json, published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        pathDef.id,
        pathDef.slug,
        pathDef.title,
        pathDef.description,
        pathDef.difficulty,
        pathDef.color,
        pathDef.sortOrder,
        pathDef.accessTier,
        pathDef.rewardXp,
        pathDef.rewardPoints,
        pathDef.prerequisitePathId,
        JSON.stringify(pathDef.modules),
        now,
        now,
      ]
    );
  }
}
