export type BoardThemeId =
  | 'classic_wood'
  | 'modern_dark'
  | 'green_tournament'
  | 'marble'
  | 'royal_blue'
  | 'candy_pop'
  | 'tropical'
  | 'arcade'
  | 'soft_cartoon'
  | 'sunset'
  | 'ocean'
  | 'lavender_dream'
  | 'neon_galaxy'
  | (string & {});
export type PieceStyleId = 'staunton' | 'neo' | 'classic_serif' | 'cartoon';
export type AppearanceMode = 'classic' | 'cartoon';
export type DifficultyLevel = 'beginner' | 'easy' | 'intermediate' | 'advanced' | 'expert';
export type EndgameDifficultyRank = 'Beginner' | 'Intermediate' | 'Expert' | 'Master' | 'Grandmaster';
export type EndgameAiDifficulty = 'beginner' | 'intermediate' | 'expert' | 'master' | 'grandmaster';
export type EngineDifficulty = DifficultyLevel | EndgameAiDifficulty;
export type ColorSide = 'w' | 'b';

export interface BoardArrow {
  from: string;
  to: string;
  color?: string;
}

export interface MoveAnnotation {
  san: string;
  whyThisMove: string;
  squaresControlled: string[];
  strategicObjective: string;
  beginnerTip: string;
  watchFor: string;
  arrows?: BoardArrow[];
  highlightSquares?: string[];
  category?: 'theory' | 'alternative' | 'trap' | 'mistake';
  isChallenge?: boolean;
  challengePrompt?: string;
  challengeHint?: string;
}

export interface VariationLine {
  id: string;
  name: string;
  eco: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  kind: 'Mainline' | 'Alternative' | 'Trap' | 'Beginner Line' | 'Advanced Line';
  objective: string;
  description: string;
  premium?: boolean;
  moves: MoveAnnotation[];
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'true_false' | 'identify_opening' | 'move_piece';
  question: string;
  fen?: string;
  options?: string[];
  correctAnswer: string;
  correctSan?: string;
  explanation: string;
}

export interface Opening {
  id: string;
  name: string;
  eco: string;
  side: 'White' | 'Black';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  category: string;
  summary: string;
  keyIdeas: string[];
  tags: string[];
  premium?: boolean;
  published: boolean;
  popularityNote: string;
  requiredPoints?: number;
  availableToAll?: boolean;
  hiddenUntilUnlocked?: boolean;
  allowPreview?: boolean;
  prerequisiteOpeningId?: string | null;
  promoTag?: string | null;
  accessDurationDays?: number | null;
  coursePriceCents?: number | null;
  variations: VariationLine[];
  quizzes: QuizQuestion[];
  breakdown?: OpeningBreakdown;
}

export interface OpeningMistakeExample {
  title: string;
  badMove?: string;
  whyBad: string;
  opponentPunishment?: string;
  howToAvoid?: string;
  demoMoves?: string[];
}

export interface OpeningVariationGuide {
  name: string;
  moves: string[];
  difference: string;
  objective: string;
  pros: string;
  cons: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  beginnerRecommended: boolean;
}

export interface OpeningExampleGame {
  isHistorical: boolean;
  title: string;
  players: string;
  event: string;
  year?: number;
  result?: string;
  moves: string[];
  turningPointMove: number;
  keyLesson: string;
  notes: string;
}

export interface OpeningComparisonItem {
  openingId: string;
  similarity: string;
  difference: string;
  moreAggressive: string;
  easierForBeginners: string;
  moreMemorization: string;
  morePositional: string;
}

export interface OpeningBreakdown {
  openingId: string;
  alternativeNames: string[];
  playingStyle: string;
  styleTags: ('attacking' | 'positional' | 'tactical' | 'solid' | 'counterattacking' | 'gambit' | 'system')[];
  difficultyRating: 1 | 2 | 3 | 4 | 5;
  estimatedLearningMinutes: number;
  essentialMovesCount: number;
  strategyPreview: string;
  whatIsItAbout: string;
  strategy: {
    whitePlan: string;
    blackPlan: string;
    centralSquares: string[];
    developmentOrder: string;
    piecePlacement: string;
    attackTiming: string;
    castlingAndKingSafety: string;
    pawnStructure: string;
    longTermObjectives: string;
  };
  advantages: string[];
  disadvantages: string[];
  whoShouldPlay: {
    idealPlayer: string;
    beginnerFriendly: boolean;
    stylePreference: string;
    memorizationLoad: 'Low' | 'Moderate' | 'High' | 'Very High';
    mistakeForgiveness: 'High' | 'Moderate' | 'Low';
    recommendedFor: string;
    considerInstead: string;
  };
  middlegamePlans: {
    white: string[];
    black: string[];
    pawnBreaks: string[];
    typicalExchanges: string;
    weaknessesToTarget: string;
  };
  mistakesToAvoid: OpeningMistakeExample[];
  variationGuides: OpeningVariationGuide[];
  exampleGame?: OpeningExampleGame | null;
  prerequisites: string[];
  comparisons: OpeningComparisonItem[];
  nextOpenings: string[];
  theoryNotes?: string;
  completenessStatus: 'complete' | 'verified' | 'needs_review';
  published?: boolean;
  updatedAt?: string;
}

export interface PlayingStyleProfile {
  experience: 'beginner' | 'casual' | 'intermediate' | 'advanced';
  style: 'attacking' | 'positional' | 'balanced' | 'counterattacking';
  tempo: 'tactical' | 'patient' | 'flexible';
  memorizationComfort: 'low' | 'medium' | 'high';
  updatedAt: string;
}

export interface BoardPreferences {
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showAttackedSquares: boolean;
  showDefendedPieces: boolean;
  showThreatenedPieces: boolean;
  showCenterControl: boolean;
  showRecommendedArrows: boolean;
  showLastMovedPieces?: boolean;
  soundEnabled: boolean;
  animationSpeedMs: number;
  themeMode: 'dark' | 'light';
  appearanceMode?: AppearanceMode;
  cartoonPresetId?: string;
  enableAnimations?: boolean;
  reducedEffects?: boolean;
}

export interface OpeningMastery {
  openingId: string;
  lessonCompleted: boolean;
  variationsCompleted: string[];
  moveAccuracy: number; // 0-100
  memoryAccuracy: number; // 0-100
  quizScore: number; // 0-100
  practiceWins: number;
  practiceGames: number;
  reviewCount: number;
  masteryScore: number; // weighted 0-100
  lastPracticedAt: string;
}

export interface ReviewItem {
  id: string;
  openingId: string;
  variationId: string;
  fen: string;
  expectedSan: string;
  prompt: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  dueAt: string;
  lapses: number;
  source?: 'opening' | 'blunder';
  label?: string;
  refutationSan?: string;
}

export interface OpeningContinuation {
  fen: string;
  history: string[];
  openingId: string | null;
  openingName: string;
  variationName?: string;
  playerColor: ColorSide;
  autoStartMode?: 'ai_play' | 'local_2p' | 'free_play' | 'middlegame' | 'replay';
}

export interface ActiveGameSave {
  gameSessionId?: string;
  fen: string;
  pgn: string;
  history: string[];
  evalHistory: number[];
  mode: 'ai_play' | 'simulator' | 'local_2p' | 'free_play' | 'middlegame';
  playerColor: ColorSide;
  difficulty: DifficultyLevel;
  openingId: string | null;
  openingName: string;
  variationName?: string;
  moveStreak?: {
    current: number;
    best: number;
    totalBonusXp: number;
    strongMovesCount: number;
    mistakesCount: number;
  };
  updatedAt: string;
}

export interface TrainingPlatformConfig {
  gameModes: {
    ai_play: boolean;
    local_2p: boolean;
    online_multiplayer: boolean;
    free_play: boolean;
    middlegame: boolean;
    endgame: boolean;
    analysis: boolean;
  };
  engineMaxDifficulty: DifficultyLevel;
  engineThinkingDepth: number;
  analysisEnabled: boolean;
  openingContinuationEnabled: boolean;
  premiumAnalysisOnly: boolean;
}

export interface SavedGame {
  id: string;
  openingId: string | null;
  openingName: string;
  variationName?: string;
  playerColor: ColorSide;
  difficulty: DifficultyLevel;
  mode: 'ai_play' | 'simulator' | 'local_2p' | 'free_play' | 'middlegame';
  result: 'win' | 'loss' | 'draw';
  resultReason?: string;
  pgn: string;
  moves: string[];
  evalHistory: number[];
  openingAccuracy: number;
  middlegameAccuracy?: number;
  endgameAccuracy?: number;
  inaccuracies?: number;
  mistakes?: number;
  blunders?: number;
  missedOpportunities?: number;
  bestMovesCount?: number;
  bestStreak?: number;
  streakBonusXp?: number;
  bestMove: string;
  biggestMistake: string;
  recommendation: string;
  createdAt: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  xpBonus: number;
  unlocked: boolean;
  unlockedAt?: string;
}

export type OnboardingFamiliarity =
  | 'completely_new'
  | 'know_pieces'
  | 'know_moves'
  | 'know_how_to_play'
  | 'experienced_openings';

export type OnboardingLevel =
  | 'complete_beginner'
  | 'piece_explorer'
  | 'basics_builder'
  | 'experienced_beginner';

export interface OnboardingAssessmentAnswers {
  q1_piece_names?: 'all' | 'some' | 'none';
  q2_piece_moves?: 'all' | 'some' | 'none';
  q3_objective?: 'checkmate' | 'capture_king' | 'not_sure';
  q4_check_mate?: 'both' | 'check_only' | 'none';
  q5_promotion?: 'yes' | 'no';
  q6_played_games?: 'many' | 'few' | 'never';
  q7_goal?:
    | 'from_beginning'
    | 'piece_movement'
    | 'rules_special'
    | 'openings'
    | 'defeat_opponents'
    | 'everything';
}

export interface OnboardingState {
  status: 'completed' | 'skipped' | 'in_progress';
  familiarity?: OnboardingFamiliarity;
  answers?: OnboardingAssessmentAnswers;
  knowledgeScore?: number;
  level?: OnboardingLevel;
  recommendedLessonIds: number[];
  completedLessonIds: number[];
  skippedLessonIds: number[];
  currentLessonId?: number;
  updatedAt: string;
  completedAt?: string | null;
}

export interface AcademyUser {
  id: string;
  name: string;
  email: string;
  role: 'learner' | 'admin';
  authProvider?: 'email' | 'google' | 'apple';
  subscription: 'free' | 'premium';
  subscriptionPlan?: 'monthly' | 'annual' | null;
  subscriptionEndsAt?: string | null;
  xp: number;
  streakDays: number;
  streakFreezes?: number;
  playingStyle?: PlayingStyleProfile | null;
  lastActiveDate: string;
  studyMinutes: number;
  dailyGoalXp: number;
  dailyXpEarned: number;
  publicProfile: boolean;
  favorites: string[];
  recentOpenings: string[];
  activityLog: { date: string; xp: number; lessons: number }[];
  challengeStats: { correct: number; incorrect: number; totalMs: number };
  quizHistory: { id: string; openingId: string; scorePct: number; correct: number; total: number; createdAt: string }[];
  mastery: Record<string, OpeningMastery>;
  reviewQueue: ReviewItem[];
  repertoireIds?: string[];
  achievements: Achievement[];
  games: SavedGame[];
  activeGame?: ActiveGameSave | null;
  trainerStats?: {
    attempted: number;
    solved: number;
    middlegameSolved: number;
    endgameSolved: number;
    checkmateSolved: number;
    completedIds: string[];
  };
  preferences: BoardPreferences;
  dailyChallengeDoneDate: string | null;
  onboarding?: OnboardingState;
  createdAt: string;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  xp: number;
  rank: string;
  openingsMastered: number;
  streakDays: number;
  puzzleAccuracy: number;
  weeklyPoints: number;
}

export interface FriendChallenge {
  id: string;
  code: string;
  creatorName: string;
  openingId: string;
  openingName: string;
  mode: 'speed_run' | 'identify_opening' | 'accuracy_duel' | 'memory_sequence';
  targetScore: number;
  createdAt: string;
  bestAttempt?: { player: string; score: number };
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: 'gemini' | 'engine_grounded';
  createdAt: string;
}

export interface BoardThemeDef {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  border: string;
  coordLight: string;
  coordDark: string;
  accent?: string;
  selectedBg?: string;
  lastMoveBg?: string;
  legalDot?: string;
  category?: 'classic' | 'cartoon';
  gradient?: string;
  description?: string;
  isCustom?: boolean;
  premium?: boolean;
}

export interface AppearanceEffectsConfig {
  moveSlide: boolean;
  capturePop: boolean;
  checkPulse: boolean;
  celebrationConfetti: boolean;
  legalGlow: boolean;
}

export interface AppearancePlatformConfig {
  enableClassicMode: boolean;
  enableCartoonMode: boolean;
  defaultAppearanceMode: AppearanceMode;
  defaultCartoonPresetId: string;
  cartoonAccess: 'free' | 'premium';
  extraPresetsAccess: 'free' | 'premium';
  animationsEnabled: boolean;
  effects: AppearanceEffectsConfig;
  customPresets: BoardThemeDef[];
  disabledPresetIds: string[];
  customPieceArt: Record<string, string>;
}

export const BOARD_THEMES: Record<string, BoardThemeDef> = {
  modern_dark: {
    id: 'modern_dark',
    name: 'Modern Dark',
    light: '#475569',
    dark: '#233044',
    border: '#1E293B',
    coordLight: '#CBD5E1',
    coordDark: '#94A3B8',
    category: 'classic',
  },
  classic_wood: {
    id: 'classic_wood',
    name: 'Classic Wood',
    light: '#E9D2A6',
    dark: '#A46D42',
    border: '#5C3A21',
    coordLight: '#5C3A21',
    coordDark: '#F7E7C8',
    category: 'classic',
  },
  green_tournament: {
    id: 'green_tournament',
    name: 'Tournament Green',
    light: '#EEEED2',
    dark: '#769656',
    border: '#3F542A',
    coordLight: '#4F6636',
    coordDark: '#EEEED2',
    category: 'classic',
  },
  marble: {
    id: 'marble',
    name: 'Royal Marble',
    light: '#E2E8F0',
    dark: '#64748B',
    border: '#334155',
    coordLight: '#334155',
    coordDark: '#F1F5F9',
    category: 'classic',
    premium: true,
  },
  royal_blue: {
    id: 'royal_blue',
    name: 'Midnight Blue',
    light: '#D8E3F0',
    dark: '#3D608C',
    border: '#1E3A5F',
    coordLight: '#284569',
    coordDark: '#E2ECF7',
    category: 'classic',
    premium: true,
  },
  candy_pop: {
    id: 'candy_pop',
    name: 'Candy Pop',
    light: '#FFF0F6',
    dark: '#C4B5FD',
    border: '#FF85B3',
    coordLight: '#9D174D',
    coordDark: '#4C1D95',
    accent: '#FF5C9E',
    selectedBg: 'rgba(255, 198, 92, 0.72)',
    lastMoveBg: 'rgba(125, 211, 252, 0.48)',
    legalDot: '#EC4899',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #FF85B3 0%, #A78BFA 50%, #7DD3FC 100%)',
    description: 'Pastel pink, lavender, sky blue, and warm peach.',
  },
  tropical: {
    id: 'tropical',
    name: 'Tropical',
    light: '#E6FFF5',
    dark: '#2DD4BF',
    border: '#FF7A59',
    coordLight: '#0F766E',
    coordDark: '#134E4A',
    accent: '#FF6B4A',
    selectedBg: 'rgba(253, 224, 71, 0.75)',
    lastMoveBg: 'rgba(251, 146, 60, 0.36)',
    legalDot: '#EA580C',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #34D399 0%, #22D3EE 55%, #FDE047 100%)',
    description: 'Mint green, bright turquoise, coral, and sunny yellow.',
  },
  arcade: {
    id: 'arcade',
    name: 'Arcade',
    light: '#60A5FA',
    dark: '#312E81',
    border: '#F472B6',
    coordLight: '#1E1B4B',
    coordDark: '#E0E7FF',
    accent: '#EC4899',
    selectedBg: 'rgba(250, 204, 21, 0.72)',
    lastMoveBg: 'rgba(244, 114, 182, 0.42)',
    legalDot: '#FDE047',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #3B82F6 0%, #7C3AED 55%, #EC4899 100%)',
    description: 'Electric blue, purple, vibrant pink, and deep navy.',
  },
  soft_cartoon: {
    id: 'soft_cartoon',
    name: 'Soft Cartoon',
    light: '#FFF7ED',
    dark: '#93C5FD',
    border: '#86B89A',
    coordLight: '#3B5F7A',
    coordDark: '#1E3A5F',
    accent: '#FB923C',
    selectedBg: 'rgba(253, 186, 116, 0.72)',
    lastMoveBg: 'rgba(134, 239, 172, 0.48)',
    legalDot: '#2563EB',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #BAE6FD 0%, #FEF3C7 55%, #BBF7D0 100%)',
    description: 'Sky blue, cream, peach, and soft sage green.',
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    light: '#FEF3C7',
    dark: '#FB7185',
    border: '#D97706',
    coordLight: '#9A3412',
    coordDark: '#FFFBEB',
    accent: '#F59E0B',
    selectedBg: 'rgba(253, 224, 71, 0.78)',
    lastMoveBg: 'rgba(251, 146, 60, 0.42)',
    legalDot: '#9F1239',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #FDE68A 0%, #FB923C 50%, #F43F5E 100%)',
    description: 'Golden amber, peach skies, and warm coral glow.',
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean',
    light: '#E0F2FE',
    dark: '#0284C7',
    border: '#0369A1',
    coordLight: '#0C4A6E',
    coordDark: '#E0F2FE',
    accent: '#06B6D4',
    selectedBg: 'rgba(103, 232, 249, 0.72)',
    lastMoveBg: 'rgba(56, 189, 248, 0.4)',
    legalDot: '#0E7490',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #67E8F9 0%, #38BDF8 50%, #1D4ED8 100%)',
    description: 'Crisp seafoam, bright wave blue, and reef teal.',
  },
  lavender_dream: {
    id: 'lavender_dream',
    name: 'Lavender Dream',
    light: '#F5F3FF',
    dark: '#A78BFA',
    border: '#7C3AED',
    coordLight: '#5B21B6',
    coordDark: '#FFFFFF',
    accent: '#8B5CF6',
    selectedBg: 'rgba(253, 186, 116, 0.68)',
    lastMoveBg: 'rgba(196, 181, 253, 0.55)',
    legalDot: '#6D28D9',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #DDD6FE 0%, #C4B5FD 50%, #F9A8D4 100%)',
    description: 'Dreamy lilac cream, violet squares, and rosy trim.',
  },
  neon_galaxy: {
    id: 'neon_galaxy',
    name: 'Neon Galaxy',
    light: '#818CF8',
    dark: '#1E1B4B',
    border: '#C084FC',
    coordLight: '#1E1B4B',
    coordDark: '#E9D5FF',
    accent: '#A855F7',
    selectedBg: 'rgba(34, 211, 238, 0.62)',
    lastMoveBg: 'rgba(192, 132, 252, 0.4)',
    legalDot: '#38BDF8',
    category: 'cartoon',
    gradient: 'linear-gradient(135deg, #312E81 0%, #7E22CE 52%, #06B6D4 100%)',
    description: 'Cosmic indigo, nebula violet, and starlight aqua.',
  },
};

export const DEFAULT_PREFERENCES: BoardPreferences = {
  boardTheme: 'classic_wood',
  pieceStyle: 'cartoon',
  showCoordinates: true,
  showLegalMoves: true,
  showAttackedSquares: false,
  showDefendedPieces: false,
  showThreatenedPieces: true,
  showCenterControl: false,
  showRecommendedArrows: true,
  showLastMovedPieces: true,
  soundEnabled: true,
  animationSpeedMs: 180,
  themeMode: 'dark',
  appearanceMode: 'cartoon',
  cartoonPresetId: 'candy_pop',
  enableAnimations: true,
  reducedEffects: false,
};

export type TimeControlId = 'untimed' | 'blitz_3_2' | 'blitz_5_0' | 'rapid_10_0' | 'rapid_15_10';
export type RoomColorChoice = 'w' | 'b' | 'random';
export type RoomStatus = 'waiting' | 'playing' | 'finished';

export interface TimeControlDef {
  id: TimeControlId;
  label: string;
  baseMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: Record<TimeControlId, TimeControlDef> = {
  untimed: { id: 'untimed', label: 'Untimed', baseMs: 0, incrementMs: 0 },
  blitz_3_2: { id: 'blitz_3_2', label: '3+2 Blitz', baseMs: 180_000, incrementMs: 2_000 },
  blitz_5_0: { id: 'blitz_5_0', label: '5+0 Blitz', baseMs: 300_000, incrementMs: 0 },
  rapid_10_0: { id: 'rapid_10_0', label: '10+0 Rapid', baseMs: 600_000, incrementMs: 0 },
  rapid_15_10: { id: 'rapid_15_10', label: '15+10 Rapid', baseMs: 900_000, incrementMs: 10_000 },
};

export interface RoomPlayer {
  userId: string;
  name: string;
  connected: boolean;
  clientId?: string;
}

export interface RoomChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface GameRoomState {
  id: string;
  code: string;
  name: string;
  isPrivate: boolean;
  hostId: string;
  hostName: string;
  timeControl: TimeControlId;
  baseMs: number;
  incrementMs: number;
  status: RoomStatus;
  fen: string;
  moves: string[];
  lastMove: { from: string; to: string } | null;
  white: RoomPlayer | null;
  black: RoomPlayer | null;
  spectatorsCount: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  turnStartedAt: number | null;
  result: 'white_win' | 'black_win' | 'draw' | null;
  resultReason: string | null;
  drawOfferBy: 'w' | 'b' | null;
  chat: RoomChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface RoomSummary {
  id: string;
  code: string;
  name: string;
  hostId: string;
  hostName: string;
  timeControl: TimeControlId;
  status: RoomStatus;
  whiteName: string | null;
  blackName: string | null;
  spectatorsCount: number;
  moveCount: number;
  createdAt: string;
}

export interface PointRule {
  id: string;
  label: string;
  category: string;
  points: number;
  repeatable: boolean;
  enabled: boolean;
  description: string;
  updatedAt: string;
}

export interface PointTransaction {
  id: string;
  userId: string;
  ruleId: string | null;
  referenceKey: string;
  amount: number;
  balanceAfter: number;
  kind: 'earn' | 'spend' | 'adjust' | 'refund';
  description: string;
  createdAt: string;
}

export interface OpeningUnlockRecord {
  openingId: string;
  unlockSource: 'points' | 'admin_grant' | 'free_default' | 'promo';
  pointsSpent: number;
  expiresAt: string | null;
  unlockedAt: string;
}

export type OpeningDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface FreeAllowanceConfig {
  Beginner: number;
  Intermediate: number;
  Advanced: number;
}

export type OpeningEntitlementStatus =
  | 'already_selected'
  | 'permanently_unlocked'
  | 'available_free'
  | 'premium_only'
  | 'locked';

export interface UserOpeningEntitlement {
  openingId: string;
  difficulty: OpeningDifficulty;
  accessSource: 'free_allowance' | 'points' | 'admin' | 'subscription';
  firstAccessedAt: string;
  lastPracticedAt: string;
  practiceSessions: number;
  replayCount: number;
  completed: boolean;
  classifiedUncertain: boolean;
}

export interface DifficultyAllowanceSummary {
  difficulty: OpeningDifficulty;
  limit: number;
  used: number;
  remaining: number;
  selectedOpeningIds: string[];
}

export interface OpeningAllowanceSummary {
  config: FreeAllowanceConfig;
  byDifficulty: Record<OpeningDifficulty, DifficultyAllowanceSummary>;
  totalUniqueAccessed: number;
  totalPracticeSessions: number;
  totalReplays: number;
  isPremium: boolean;
  isAdmin: boolean;
  entitlements: Record<string, UserOpeningEntitlement>;
  statuses: Record<string, OpeningEntitlementStatus>;
}

export interface PointsSummary {
  balance: number;
  earned: number;
  spent: number;
  transactions: PointTransaction[];
  rules: PointRule[];
  unlocks: OpeningUnlockRecord[];
  unlockedOpeningIds: string[];
  nextUnlock: { openingId: string; name: string; requiredPoints: number; remaining: number } | null;
  openingAllowance?: OpeningAllowanceSummary;
}

export interface TutorialLesson {
  id: string;
  title: string;
  category: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  orderIndex: number;
  durationMinutes: number;
  fen: string;
  contentMd: string;
  quizQuestion: string;
  quizOptions: string[];
  quizAnswer: string;
  prerequisiteId: string | null;
  published: boolean;
  scheduledAt: string | null;
  rewardPoints: number;
  updatedAt: string;
}

export interface RbacRole {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
}

export interface SubscriptionPlanDef {
  id: string;
  name: string;
  interval: 'free' | 'monthly' | 'annual';
  priceCents: number;
  trialDays: number;
  features: string[];
  active: boolean;
  updatedAt: string;
}

export interface CouponDef {
  code: string;
  discountPct: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface AiCoachSettings {
  enabled: boolean;
  personality: 'encouraging' | 'concise_gm' | 'socratic';
  explanationStyle: 'beginner' | 'balanced' | 'advanced';
  freeDailyLimit: number;
  premiumDailyLimit: number;
  hintsEnabled: boolean;
  fallbackMessage: string;
}

export interface EngineSettings {
  enabled: boolean;
  maxDifficulty: DifficultyLevel;
  beginnerAssist: boolean;
  allowedTimeControls: TimeControlId[];
}

export interface OnboardingSettings {
  enabled: boolean;
  welcomeTitle: string;
  welcomeSubtitle: string;
  allowSkip: boolean;
  requiredTutorialIds: string[];
  skillLevels: string[];
}

export interface AdminRevenueMetrics {
  range: '30d' | '90d' | 'all';
  totalUsers: number;
  freeUsers: number;
  premiumUsers: number;
  newSubscriptions: number;
  mrrCents: number;
  arrCents: number;
  cancellations: number;
  failedPayments: number;
  freeToPaidConversionPct: number;
  arppuCents: number;
  trialToPaidConversionPct: number;
  retention7dPct: number;
  retention30dPct: number;
  referralRegistrations: number;
  referralConversions: number;
  totalRevenueCents: number;
  popularPremiumOpenings: { openingId: string; name: string; unlocks: number; masteryAvg: number }[];
  courseRevenue: { openingId: string; name: string; purchases: number; revenueCents: number }[];
  revenueSeries: { date: string; revenueDollars: number; signups: number }[];
  recentBillingEvents: {
    id: string;
    userId: string;
    userName: string;
    eventType: string;
    amountCents: number;
    planId: string | null;
    openingId: string | null;
    referralCode: string | null;
    createdAt: string;
  }[];
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  rbacRole: string;
  status: 'active' | 'suspended' | 'banned';
  banReason: string | null;
  subscription: 'free' | 'premium';
  subscriptionPlan: string | null;
  xp: number;
  pointsBalance: number;
  pointsEarned: number;
  pointsSpent: number;
  streakDays: number;
  openingsMastered: number;
  referralCode: string | null;
  referredBy: string | null;
  createdAt: string;
  lastSeenAt: string;
  adminNotes: string;
}

export interface EndgameBriefing {
  endgameType: string;
  concepts: string[];
  goal: string;
  commonMistakes: string[];
  tips: string[];
}

export interface EndgamePostGameNotes {
  goodPlayNote: string;
  watchOutNote: string;
  nextLevelPrep: string;
}

export interface EndgameStarRules {
  twoStarMaxHints: number;
  threeStarMaxHints: number;
  twoStarMinAccuracy: number;
  threeStarMinAccuracy: number;
}

export interface SovereignAnalysisTierFeatures {
  moveByMove: boolean;
  positionInsights: boolean;
  recommendedMoves: boolean;
  keyMoments: boolean;
  teachMe: boolean;
}

export interface SovereignAnalysisConfig {
  enabled: boolean;
  analysisDepth: number; // 1-4
  engineStrength: EndgameAiDifficulty;
  recommendedMovesCount: number; // 1-5
  freeDailyLimit: number; // 0 = blocked unless pro/admin
  unlimitedForPro: boolean;
  premiumDailyLimit: number;
  freeFeatures: SovereignAnalysisTierFeatures;
  premiumFeatures: SovereignAnalysisTierFeatures;
}

export interface SovereignAnalysisAccessInfo {
  config: SovereignAnalysisConfig;
  tier: 'admin' | 'pro' | 'free' | 'guest';
  allowed: boolean;
  reason?: string;
  usedToday: number;
  dailyLimit: number | null; // null = unlimited
  remainingToday: number | null; // null = unlimited
  features: SovereignAnalysisTierFeatures;
}

export type SovereignMoveClassification =
  | 'Brilliant Move'
  | 'Best Move'
  | 'Excellent Move'
  | 'Good Move'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Blunder'
  | 'Missed Opportunity';

// ── Adventure System Control Center Types ───────────────────────────────────

export type AdventureUnlockType =
  | 'free'
  | 'premium'
  | 'points'
  | 'stars'
  | 'xp'
  | 'achievement'
  | 'manual'
  | 'sequential';

export type AdventureAiStyle =
  | 'balanced'
  | 'aggressive'
  | 'defensive'
  | 'positional'
  | 'tactical';

export type AdventureChallengeType =
  | 'tactical'
  | 'endgame'
  | 'checkmate'
  | 'defensive'
  | 'puzzle'
  | 'ai_game';

export interface AdventureWorldVisualConfig {
  mapTheme: 'cartoon_vibrant' | 'classic_royal' | 'cosmic' | 'emerald_forest' | 'crimson_citadel' | 'frost_peak';
  pathStyle: 'winding' | 'stepping_stones' | 'constellation' | 'linear';
  markerStyle: 'shield' | 'castle' | 'gem' | 'star_node';
  backgroundStyle: 'gradient' | 'artwork' | 'pattern';
  backgroundImage: string;
  introArtwork: string;
  completionArtwork: string;
  iconName: string;
  accentColor: string;
  soundTheme: 'cartoon_pop' | 'classic_wood' | 'orchestral' | 'ambient_space';
  musicEnabled: boolean;
  animationEffect: 'sparkle' | 'pulse' | 'float' | 'minimal';
  completionEffect: 'confetti_crown' | 'golden_burst' | 'fireworks' | 'subtle_banner';
  loadingMessage: string;
}

export interface AdventureSubChallenge {
  id: string;
  title: string;
  type: AdventureChallengeType;
  fen: string;
  playerColor: 'w' | 'b';
  solutionMoves: string[];
  acceptableLines: string[][];
  objective: string;
  explanation: string;
}

export interface AdventureStarRulesOverride {
  enabled: boolean;
  twoStarMinAccuracy: number;
  twoStarMaxHints: number;
  threeStarMinAccuracy: number;
  threeStarMaxHints: number;
  maxMovesForThreeStar: number | null;
  timeLimitBonusSec: number | null;
  mistakeAllowance: number;
  bonusObjectiveText: string;
}

export interface AdventureLearningContent {
  introTitle: string;
  introBody: string;
  chessConcepts: string[];
  objectives: string[];
  strategicTips: string[];
  tacticalNotes: string;
  endgameNotes: string;
  mistakeFeedback: string;
  postGameSummary: string;
  completionMessage: string;
  hintTiers: {
    tier1Strategic: string;
    tier2Positional: string;
    tier3Tactical: string;
    tier4Move: string;
  };
}

export interface GlobalAdventureSettings {
  enabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  xpMultiplier: number;
  pointsMultiplier: number;
  defaultUnlockBehavior: AdventureUnlockType;
  allowSequentialOverride: boolean;
  defaultFreeWorldsLimit: number;
  defaultTimeLimitSec: number;
  defaultHintLimit: number;
  defaultAnalysisAvailability: 'during' | 'after' | 'both' | 'disabled';
  defaultAnalysisDepth: number;
  freeDailyAnalysisLimit: number;
  proUnlimitedAnalysis: boolean;
  defaultAiDifficulty: EndgameAiDifficulty;
  defaultAiStyle: AdventureAiStyle;
  defaultAiThinkMs: number;
  defaultStarRules: EndgameStarRules;
  dataRetentionDays: number;
  emailNotificationsEnabled: boolean;
  defaultSoundEnabled: boolean;
  defaultMusicEnabled: boolean;
  defaultVisualTheme: string;
}

export interface AdventureChallengeTemplate {
  id: string;
  name: string;
  category: AdventureChallengeType;
  difficulty: EndgameDifficultyRank;
  fen: string;
  playerColor: 'w' | 'b';
  solutionMoves: string[];
  acceptableLines: string[][];
  objective: string;
  explanation: string;
  hints: string[];
  tags: string[];
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdventureCustomAchievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  conditionType: 'levels_completed' | 'world_completed' | 'stars_earned' | 'perfect_three_stars' | 'ai_wins' | 'custom_manual';
  conditionTargetId: string | null;
  conditionThreshold: number;
  xpReward: number;
  pointsReward: number;
  active: boolean;
  earnedCount?: number;
  createdAt: string;
}

export interface AdventureEvent {
  id: string;
  title: string;
  eventType: 'limited_world' | 'weekend_challenge' | 'seasonal_campaign' | 'ai_tournament' | 'bonus_multiplier' | 'exclusive_achievement' | 'community_challenge';
  description: string;
  worldId: string | null;
  xpMultiplier: number;
  pointsMultiplier: number;
  bonusXp: number;
  bonusPoints: number;
  exclusiveAchievementId: string | null;
  startsAt: string;
  endsAt: string;
  active: boolean;
  computedStatus?: 'scheduled' | 'active' | 'expired' | 'disabled';
  createdAt: string;
}

export interface AdventureNotificationTemplate {
  id: string;
  triggerEvent:
    | 'world_unlocked'
    | 'level_unlocked'
    | 'achievement_earned'
    | 'reward_granted'
    | 'world_completed'
    | 'trial_failed'
    | 'challenge_reminder'
    | 'event_started'
    | 'special_promo';
  title: string;
  body: string;
  deliverInGame: boolean;
  deliverEmail: boolean;
  active: boolean;
  updatedAt: string;
}

export interface AdventureDiagnosticIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category: 'fen' | 'moves' | 'asset' | 'prerequisite' | 'content' | 'publish';
  targetType: 'world' | 'level' | 'template' | 'event';
  targetId: string;
  targetTitle: string;
  message: string;
  suggestion: string;
}

export interface AdventureVisualAsset {
  id: string;
  name: string;
  category: 'world_banner' | 'world_bg' | 'intro_art' | 'icon' | 'completion_art';
  dataUrl: string;
  mimeType: string;
  sizeBytes: number;
  createdBy: string;
  createdAt: string;
}

export interface AdventureConfigSnapshot {
  id: string;
  label: string;
  actorName: string;
  createdAt: string;
}





