export interface EndgameDrill {
  id: string;
  title: string;
  category: 'King & Pawn' | 'Rook Endgame' | 'Queen Endgame' | 'Checkmate' | 'Tactical Conversion';
  difficulty: 'Intermediate' | 'Advanced';
  fen: string;
  playerColor: 'w' | 'b';
  goal: string;
  hint: string;
  explanation: string;
  solutionSan: string[];
}

export const ENDGAME_DRILLS: EndgameDrill[] = [
  {
    id: 'eg_rook_mate_1',
    title: 'Back-Rank Rook Mate',
    category: 'Checkmate',
    difficulty: 'Intermediate',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    playerColor: 'w',
    goal: 'Deliver checkmate in 1 move on the back rank.',
    hint: 'Black’s king is trapped behind its own f7, g7, and h7 pawns.',
    explanation: 'Ra8# exploits the classic back-rank weakness immediately because Black has no escape square.',
    solutionSan: ['Ra8#'],
  },
  {
    id: 'eg_skewer_1',
    title: '8th-Rank Rook Skewer',
    category: 'Tactical Conversion',
    difficulty: 'Intermediate',
    fen: '4k2r/8/8/8/8/8/8/R3K3 w - - 0 1',
    playerColor: 'w',
    goal: 'Force a skewer along the 8th rank to win Black’s rook.',
    hint: 'Give check on the a8 square along the empty 8th rank.',
    explanation: 'Ra8+ checks Black’s king and skewers the undefended rook on h8.',
    solutionSan: ['Ra8+'],
  },
  {
    id: 'eg_pawn_square_1',
    title: 'Rule of the Square Sprint',
    category: 'King & Pawn',
    difficulty: 'Intermediate',
    fen: '8/8/8/P7/8/7k/8/4K3 w - - 0 1',
    playerColor: 'w',
    goal: 'Push your passed pawn so Black’s king can never catch it.',
    hint: 'Advance the a-pawn immediately to shrink the square outside Black’s reach.',
    explanation: 'After a6, the pawn promotes before Black’s king on h3 can step inside the square.',
    solutionSan: ['a6'],
  },
  {
    id: 'eg_key_squares_1',
    title: 'Seize Direct Opposition',
    category: 'King & Pawn',
    difficulty: 'Intermediate',
    fen: '8/4k3/8/8/3K4/4P3/8/8 w - - 0 1',
    playerColor: 'w',
    goal: 'Step your king directly opposite Black’s king to seize opposition.',
    hint: 'Move your king onto the e-file right in front of your pawn on e5.',
    explanation: 'Ke5 seizes direct opposition with one square between the kings, forcing Black’s king to give ground to either flank.',
    solutionSan: ['Ke5'],
  },
  {
    id: 'eg_lucena_drive',
    title: 'Drive the Defending King Back',
    category: 'Rook Endgame',
    difficulty: 'Advanced',
    fen: '3K1k2/3P4/8/8/8/8/4r3/3R4 w - - 0 1',
    playerColor: 'w',
    goal: 'Check along the f-file to drive Black’s king away from the center.',
    hint: 'Swing the rook from d1 to f1 with check.',
    explanation: 'Rf1+ forces Black’s king away from the e-file, clearing space to maneuver your king out and support the d7 pawn.',
    solutionSan: ['Rf1+'],
  },
  {
    id: 'eg_rook_behind_pawn',
    title: 'Rook Check Against Passed Pawn',
    category: 'Rook Endgame',
    difficulty: 'Advanced',
    fen: '8/1R6/8/3k4/3p4/8/8/3K4 w - - 0 1',
    playerColor: 'w',
    goal: 'Activate your rook with check to seize the d-file and target the passed pawn.',
    hint: 'Swing the rook from b7 straight onto the d-file with check.',
    explanation: 'Rd7+ gains a critical tempo on Black’s king and hits the d4 pawn down the open d-file.',
    solutionSan: ['Rd7+'],
  },
  {
    id: 'eg_queen_fork_1',
    title: 'Queen Fork on King and Rook',
    category: 'Queen Endgame',
    difficulty: 'Intermediate',
    fen: 'r3k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    playerColor: 'w',
    goal: 'Play a forcing check that simultaneously attacks Black’s king and the rook on a8.',
    hint: 'Slide the queen up the e-file to the long a8–h1 diagonal.',
    explanation: 'Qe4+ checks the king on e8 along the e-file while attacking the undefended rook on a8 along the e4–a8 diagonal.',
    solutionSan: ['Qe4+'],
  },
  {
    id: 'eg_queen_mate_2',
    title: 'Smothered Back-Rank Queen Mate',
    category: 'Checkmate',
    difficulty: 'Intermediate',
    fen: '6k1/5ppp/8/8/8/4Q3/5PPP/6K1 w - - 0 1',
    playerColor: 'w',
    goal: 'Deliver checkmate in 1 move using the open e-file.',
    hint: 'Black’s pawns on f7, g7, and h7 completely block any king escape.',
    explanation: 'Qe8# seals the entire 8th rank for an immediate checkmate.',
    solutionSan: ['Qe8#'],
  },
];
