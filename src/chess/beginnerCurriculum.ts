import type {
  OnboardingAssessmentAnswers,
  OnboardingFamiliarity,
  OnboardingLevel,
} from './types.ts';

export type PieceType = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';

export interface PieceGuide {
  type: PieceType;
  name: string;
  startCount: string;
  points: string;
  moveSummary: string;
  whyUseful: string;
  demoFenPieces: Record<string, { type: PieceType; color: 'w' | 'b' }>;
  demoTargets: string[];
}

export interface BeginnerLessonMeta {
  id: number;
  title: string;
  shortTitle: string;
  summary: string;
  minutes: number;
  xpReward: number;
}

export const FAMILIARITY_OPTIONS: {
  id: OnboardingFamiliarity;
  label: string;
  sub: string;
}[] = [
  {
    id: 'completely_new',
    label: "I'm completely new to chess.",
    sub: 'Start from square one with friendly step-by-step guidance.',
  },
  {
    id: 'know_pieces',
    label: "I know what the pieces are but don't know how they move.",
    sub: 'Skip introductions and practice moving every piece interactively.',
  },
  {
    id: 'know_moves',
    label: "I know how the pieces move, but I don't understand the rules very well.",
    sub: 'Master captures, check, checkmate, castling, and special rules.',
  },
  {
    id: 'know_how_to_play',
    label: 'I know how to play chess but want to improve.',
    sub: 'Sharpen your strategy, endgame awareness, and opening fundamentals.',
  },
  {
    id: 'experienced_openings',
    label: 'I already play chess and want to learn openings and strategies.',
    sub: 'Fast-track straight into key principles, notation, and openings.',
  },
];

export interface AssessmentQuestionDef {
  key: keyof OnboardingAssessmentAnswers;
  title: string;
  options: { value: string; label: string }[];
  gentleFeedback?: Record<string, string>;
  previewPieces?: Record<string, { type: PieceType; color: 'w' | 'b' }>;
  previewHighlights?: string[];
  previewArrows?: { from: string; to: string; color?: string }[];
}

export const ASSESSMENT_QUESTIONS: AssessmentQuestionDef[] = [
  {
    key: 'q1_piece_names',
    title: 'Do you know the names of the six different chess pieces?',
    options: [
      { value: 'all', label: 'Yes, all of them.' },
      { value: 'some', label: 'I know some of them.' },
      { value: 'none', label: "No, I'm completely new." },
    ],
    previewPieces: {
      b2: { type: 'k', color: 'w' },
      c2: { type: 'q', color: 'w' },
      d2: { type: 'r', color: 'w' },
      e2: { type: 'b', color: 'w' },
      f2: { type: 'n', color: 'w' },
      g2: { type: 'p', color: 'w' },
    },
    previewHighlights: ['b2', 'c2', 'd2', 'e2', 'f2', 'g2'],
  },
  {
    key: 'q2_piece_moves',
    title: 'Do you know how the different chess pieces move?',
    options: [
      { value: 'all', label: 'Yes, I know how they all move.' },
      { value: 'some', label: 'I know how some pieces move.' },
      { value: 'none', label: 'No, I need to learn.' },
    ],
    previewPieces: {
      d4: { type: 'n', color: 'w' },
    },
    previewHighlights: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'],
    previewArrows: [
      { from: 'd4', to: 'e6', color: '#E5B85C' },
      { from: 'd4', to: 'f5', color: '#22C55E' },
    ],
  },
  {
    key: 'q3_objective',
    title: 'Do you know the objective of chess?',
    options: [
      { value: 'checkmate', label: 'Yes, I know that the goal is to checkmate the opponent.' },
      { value: 'capture_king', label: 'I know you have to capture the king.' },
      { value: 'not_sure', label: "I'm not sure." },
    ],
    gentleFeedback: {
      capture_king:
        "Good guess! In chess, the king is never actually captured. The real objective is checkmate — trapping the opponent's king so it has no legal escape.",
    },
    previewPieces: {
      g8: { type: 'k', color: 'b' },
      f7: { type: 'p', color: 'b' },
      g7: { type: 'p', color: 'b' },
      h7: { type: 'p', color: 'b' },
      e8: { type: 'r', color: 'w' },
    },
    previewHighlights: ['g8'],
    previewArrows: [{ from: 'e8', to: 'g8', color: '#EF4444' }],
  },
  {
    key: 'q4_check_mate',
    title: 'Do you understand check and checkmate?',
    options: [
      { value: 'both', label: 'Yes, I understand both.' },
      { value: 'check_only', label: 'I understand check but not checkmate.' },
      { value: 'none', label: 'No, please explain.' },
    ],
    previewPieces: {
      e8: { type: 'k', color: 'b' },
      e2: { type: 'r', color: 'w' },
      e1: { type: 'k', color: 'w' },
    },
    previewHighlights: ['e8', 'e3', 'e4', 'e5', 'e6', 'e7'],
    previewArrows: [{ from: 'e2', to: 'e8', color: '#E5B85C' }],
  },
  {
    key: 'q5_promotion',
    title: 'Do you know what happens when a pawn reaches the other side of the board?',
    options: [
      { value: 'yes', label: 'Yes, it can be promoted.' },
      { value: 'no', label: "No, I don't know." },
    ],
    previewPieces: {
      e7: { type: 'p', color: 'w' },
    },
    previewHighlights: ['e8'],
    previewArrows: [{ from: 'e7', to: 'e8', color: '#22C55E' }],
  },
  {
    key: 'q6_played_games',
    title: 'Have you ever played a complete game of chess?',
    options: [
      { value: 'many', label: 'Yes, many times.' },
      { value: 'few', label: 'A few times.' },
      { value: 'never', label: 'Never.' },
    ],
  },
  {
    key: 'q7_goal',
    title: 'What would you most like to learn?',
    options: [
      { value: 'from_beginning', label: 'How to play chess from the beginning.' },
      { value: 'piece_movement', label: 'How to move and use each piece.' },
      { value: 'rules_special', label: 'Chess rules and special moves.' },
      { value: 'openings', label: 'Chess openings.' },
      { value: 'defeat_opponents', label: 'How to defeat opponents.' },
      { value: 'everything', label: 'Everything from beginner to advanced.' },
    ],
  },
];

export const BEGINNER_LESSONS: BeginnerLessonMeta[] = [
  {
    id: 1,
    title: 'Introduction to Chess',
    shortTitle: 'The Board',
    summary: 'Explore the 64 squares, colors, ranks, files, and turn order.',
    minutes: 3,
    xpReward: 40,
  },
  {
    id: 2,
    title: 'Learn the Chess Pieces',
    shortTitle: 'Meet Pieces',
    summary: 'Click all six piece types to learn counts, value, and roles.',
    minutes: 4,
    xpReward: 50,
  },
  {
    id: 3,
    title: 'How Each Chess Piece Moves',
    shortTitle: 'Piece Moves',
    summary: 'Move the Queen, Rook, Bishop, Knight, Pawn, and King yourself.',
    minutes: 7,
    xpReward: 90,
  },
  {
    id: 4,
    title: 'Capturing Opponent Pieces',
    shortTitle: 'Captures',
    summary: 'Learn how each piece captures enemy pieces and knight jumping.',
    minutes: 4,
    xpReward: 60,
  },
  {
    id: 5,
    title: 'Understanding Check',
    shortTitle: 'Check',
    summary: 'Spot attacks on the king and escape by moving, capturing, or blocking.',
    minutes: 4,
    xpReward: 60,
  },
  {
    id: 6,
    title: 'Understanding Checkmate',
    shortTitle: 'Checkmate',
    summary: 'Tell Safe, Check, and Checkmate apart with real examples.',
    minutes: 4,
    xpReward: 70,
  },
  {
    id: 7,
    title: 'Special Chess Moves',
    shortTitle: 'Special Rules',
    summary: 'Master Castling, En Passant, and Pawn Promotion interactively.',
    minutes: 5,
    xpReward: 80,
  },
  {
    id: 8,
    title: 'Other Ways a Game Can End',
    shortTitle: 'Draws & Endings',
    summary: 'Understand stalemate, threefold repetition, 50-move rule, and draws.',
    minutes: 4,
    xpReward: 60,
  },
  {
    id: 9,
    title: 'Basic Chess Strategy',
    shortTitle: 'Strategy',
    summary: 'Learn the 8 essential principles to play smart, safe chess.',
    minutes: 5,
    xpReward: 75,
  },
  {
    id: 10,
    title: 'Notation & Your First Complete Game',
    shortTitle: 'First Game',
    summary: 'Practice algebraic notation and play your first full guided game against a friendly beginner AI.',
    minutes: 8,
    xpReward: 100,
  },
];

export const PIECE_GUIDES: PieceGuide[] = [
  {
    type: 'k',
    name: 'King',
    startCount: '1 per player',
    points: 'Invaluable (Game)',
    moveSummary: 'Moves 1 square in any direction, but never into check.',
    whyUseful: 'Your most important piece. If your king is checkmated, the game ends.',
    demoFenPieces: { e4: { type: 'k', color: 'w' } },
    demoTargets: ['d5', 'e5', 'f5', 'd4', 'f4', 'd3', 'e3', 'f3'],
  },
  {
    type: 'q',
    name: 'Queen',
    startCount: '1 per player',
    points: '9 points',
    moveSummary: 'Moves any distance horizontally, vertically, or diagonally.',
    whyUseful: 'The most powerful piece — great for attacking, defending, and checkmating.',
    demoFenPieces: { d4: { type: 'q', color: 'w' } },
    demoTargets: [
      'd5', 'd6', 'd7', 'd8', 'd3', 'd2', 'd1',
      'a4', 'b4', 'c4', 'e4', 'f4', 'g4', 'h4',
      'a7', 'b6', 'c5', 'e3', 'f2', 'g1',
      'a1', 'b2', 'c3', 'e5', 'f6', 'g7', 'h8',
    ],
  },
  {
    type: 'r',
    name: 'Rook',
    startCount: '2 per player',
    points: '5 points',
    moveSummary: 'Moves any number of squares straight up, down, left, or right.',
    whyUseful: 'Controls open files and ranks, protects your king during castling, and dominates endgames.',
    demoFenPieces: { d4: { type: 'r', color: 'w' } },
    demoTargets: ['d5', 'd6', 'd7', 'd8', 'd3', 'd2', 'd1', 'a4', 'b4', 'c4', 'e4', 'f4', 'g4', 'h4'],
  },
  {
    type: 'b',
    name: 'Bishop',
    startCount: '2 per player',
    points: '3 points',
    moveSummary: 'Moves any number of squares diagonally on its starting color.',
    whyUseful: 'Slices across long diagonals to target weak squares and enemy kings.',
    demoFenPieces: { d4: { type: 'b', color: 'w' } },
    demoTargets: ['a7', 'b6', 'c5', 'e3', 'f2', 'g1', 'a1', 'b2', 'c3', 'e5', 'f6', 'g7', 'h8'],
  },
  {
    type: 'n',
    name: 'Knight',
    startCount: '2 per player',
    points: '3 points',
    moveSummary: 'Moves in an L-shape (2 + 1) and can jump right over other pieces!',
    whyUseful: 'Excels in crowded positions and can surprise opponents with forks.',
    demoFenPieces: { d4: { type: 'n', color: 'w' } },
    demoTargets: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'],
  },
  {
    type: 'p',
    name: 'Pawn',
    startCount: '8 per player',
    points: '1 point',
    moveSummary: 'Moves forward 1 square (or 2 on its first move) and captures 1 square diagonally.',
    whyUseful: 'Forms your defensive shield, controls the center, and can promote into a Queen!',
    demoFenPieces: { e2: { type: 'p', color: 'w' } },
    demoTargets: ['e3', 'e4'],
  },
];

export interface LearningPathResult {
  score: number;
  level: OnboardingLevel;
  levelLabel: string;
  heading: string;
  message: string;
  recommendedLessonIds: number[];
}

export function computeLearningPath(
  familiarity: OnboardingFamiliarity,
  answers: OnboardingAssessmentAnswers
): LearningPathResult {
  let score = 0;

  if (familiarity === 'know_pieces') score += 12;
  if (familiarity === 'know_moves') score += 28;
  if (familiarity === 'know_how_to_play') score += 45;
  if (familiarity === 'experienced_openings') score += 60;

  if (answers.q1_piece_names === 'all') score += 10;
  else if (answers.q1_piece_names === 'some') score += 5;

  if (answers.q2_piece_moves === 'all') score += 12;
  else if (answers.q2_piece_moves === 'some') score += 6;

  if (answers.q3_objective === 'checkmate') score += 8;
  if (answers.q4_check_mate === 'both') score += 10;
  else if (answers.q4_check_mate === 'check_only') score += 5;

  if (answers.q5_promotion === 'yes') score += 5;
  if (answers.q6_played_games === 'many') score += 10;
  else if (answers.q6_played_games === 'few') score += 5;

  const finalScore = Math.max(0, Math.min(100, Math.round((score / 110) * 100)));

  let level: OnboardingLevel = 'complete_beginner';
  if (finalScore >= 72 || familiarity === 'experienced_openings') {
    level = 'experienced_beginner';
  } else if (finalScore >= 46 || familiarity === 'know_how_to_play') {
    level = 'basics_builder';
  } else if (finalScore >= 20 || familiarity === 'know_pieces') {
    level = 'piece_explorer';
  }

  const recommended = new Set<number>();
  if (level === 'complete_beginner') {
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].forEach((id) => recommended.add(id));
  } else if (level === 'piece_explorer') {
    [3, 4, 5, 6, 7, 8, 9, 10].forEach((id) => recommended.add(id));
    if (answers.q1_piece_names !== 'all') recommended.add(2);
  } else if (level === 'basics_builder') {
    [7, 8, 9, 10].forEach((id) => recommended.add(id));
    if (answers.q4_check_mate !== 'both') {
      recommended.add(5);
      recommended.add(6);
    }
    if (answers.q2_piece_moves !== 'all') recommended.add(3);
  } else {
    [9, 10].forEach((id) => recommended.add(id));
    if (answers.q5_promotion !== 'yes') recommended.add(7);
  }

  if (answers.q7_goal === 'from_beginning' || answers.q7_goal === 'everything') {
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].forEach((id) => recommended.add(id));
  } else if (answers.q7_goal === 'piece_movement') {
    [2, 3, 4].forEach((id) => recommended.add(id));
  } else if (answers.q7_goal === 'rules_special') {
    [5, 6, 7, 8].forEach((id) => recommended.add(id));
  }

  const recommendedLessonIds = Array.from(recommended).sort((a, b) => a - b);

  const copyMap: Record<OnboardingLevel, { label: string; heading: string; message: string }> = {
    complete_beginner: {
      label: 'Complete Beginner',
      heading: "You're starting your chess journey!",
      message:
        "You're starting your chess journey! We'll teach you everything from identifying the pieces to playing your first complete game.",
    },
    piece_explorer: {
      label: 'Piece Explorer',
      heading: 'Great start — you know the pieces!',
      message:
        "Great! You already know the chess pieces. Let's strengthen your understanding of movement, rules, and strategy.",
    },
    basics_builder: {
      label: 'Basics Builder',
      heading: "You're ready to sharpen the rules!",
      message:
        "You're already familiar with chess. We'll help you improve your understanding of special moves, opening principles, and practical gameplay.",
    },
    experienced_beginner: {
      label: 'Experienced Beginner',
      heading: "You're ready to take things further!",
      message:
        "You're ready to take things further! Let's focus on opening strategies, tactical awareness, and improving your game.",
    },
  };

  return {
    score: finalScore,
    level,
    levelLabel: copyMap[level].label,
    heading: copyMap[level].heading,
    message: copyMap[level].message,
    recommendedLessonIds,
  };
}
