import type { BoardArrow, ColorSide, TutorialLesson } from './types.ts';

export interface TutorialWalkthroughStep {
  label: string;
  fen: string;
  caption: string;
  highlightSquares?: string[];
  dangerSquares?: string[];
  successSquares?: string[];
  arrows?: BoardArrow[];
}

export interface TutorialDrillChallenge {
  id: string;
  title: string;
  prompt: string;
  fen: string;
  orientation: ColorSide;
  /** Accepted SAN (without check/mate normalization issues) OR UCI (e.g. e2e4). */
  acceptedMoves: string[];
  /** Canonical SAN shown on reveal/hint. */
  solutionSan: string;
  /** Optional opponent response played automatically after solving! */
  replySan?: string;
  hint: string;
  explanation: string;
  highlightSquares?: string[];
  arrows?: BoardArrow[];
}

export interface TutorialQuizItem {
  question: string;
  options: string[];
  answer: string;
  explanation: string;
}

export interface TutorialLabConfig {
  id: string;
  tagline: string;
  keyRule: string;
  orientation: ColorSide;
  takeaways: string[];
  steps: TutorialWalkthroughStep[];
  drills: TutorialDrillChallenge[];
  bonusQuizzes: TutorialQuizItem[];
}

export const TUTORIAL_LABS: Record<string, TutorialLabConfig> = {
  tut_center_control: {
    id: 'tut_center_control',
    tagline: 'Own the four golden squares and watch your pieces dominate the board.',
    keyRule: 'Control e4, d4, e5, and d5 early — every piece gains more legal moves near the center.',
    orientation: 'w',
    takeaways: [
      'A knight on d5 controls 8 squares; on a1 it controls only 2.',
      'Central pawns restrict enemy knights from comfortable developing squares.',
      'When your opponent ignores the center, occupy both e4 and d4 immediately.',
    ],
    steps: [
      {
        label: 'The Golden Four',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        caption: 'Before moving a single piece, spot the four central squares: e4, d4, e5, and d5. These are the high ground of chess.',
        highlightSquares: ['e4', 'd4', 'e5', 'd5'],
      },
      {
        label: 'Claim Space with 1.e4',
        fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        caption: 'Pushing e4 clamps down on d5, opens diagonals for the f1 bishop and queen, and stakes an immediate central claim.',
        highlightSquares: ['e4'],
        successSquares: ['d5', 'f5'],
        arrows: [
          { from: 'e4', to: 'd5', color: '#22C55E' },
          { from: 'f1', to: 'c4', color: '#E5B85C' },
        ],
      },
      {
        label: 'Build the Ideal Duo',
        fen: 'rnbqkbnr/pppp1pp1/7p/4p3/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 2',
        caption: 'If Black plays slowly (like 1...h6?), grab BOTH center squares with e4 and d4! Two side-by-side pawns wall out enemy pieces.',
        successSquares: ['e4', 'd4', 'c5', 'd5', 'e5', 'f5'],
        arrows: [
          { from: 'd4', to: 'e5', color: '#22C55E' },
          { from: 'e4', to: 'd5', color: '#22C55E' },
        ],
      },
      {
        label: 'Challenge the Center',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        caption: 'Now pieces back up the pawns. White’s knight defends e4 and attacks e5 — controlling the center creates instant energy.',
        highlightSquares: ['e4', 'e5'],
        arrows: [{ from: 'f3', to: 'e5', color: '#E5B85C' }],
      },
    ],
    drills: [
      {
        id: 'cc_1',
        title: 'Punish a Slow Move',
        prompt: 'Black played 1...a6? ignoring the center. Build the classic central pawn duo!',
        fen: 'rnbqkbnr/1ppppppp/p7/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        orientation: 'w',
        acceptedMoves: ['d4', 'd2d4'],
        solutionSan: 'd4',
        hint: 'Advance the queen’s pawn two squares to stand right beside e4.',
        explanation: '2.d4 grabs the full center (e4 + d4), opening both bishops and restricting Black’s knights.',
        highlightSquares: ['d4', 'e4'],
        arrows: [{ from: 'd2', to: 'd4', color: '#E5B85C' }],
      },
      {
        id: 'cc_2',
        title: 'Strike Back with Tempo',
        prompt: 'Black allows you to claim the center. Advance the f-file? No — hit e5 directly with a knight!',
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        orientation: 'w',
        acceptedMoves: ['Nf3', 'g1f3'],
        solutionSan: 'Nf3',
        replySan: 'Nc6',
        hint: 'Develop your kingside knight toward the center so it attacks e5.',
        explanation: '2.Nf3 controls both d4 and e5 while forcing Black to respond to the attack on e5.',
        highlightSquares: ['f3', 'e5'],
        arrows: [{ from: 'g1', to: 'f3', color: '#E5B85C' }],
      },
      {
        id: 'cc_3',
        title: 'Plant the Central Knight',
        prompt: 'Your bishop and pawn control d5. Bring your queenside knight to its ideal central outpost.',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 3',
        orientation: 'w',
        acceptedMoves: ['Nc3', 'b1c3'],
        solutionSan: 'Nc3',
        hint: 'Develop your b1 knight to support e4 and pressure d5.',
        explanation: 'Nc3 supports the center, develops a new piece, and prepares smooth castling.',
        highlightSquares: ['c3', 'd5', 'e4'],
        arrows: [{ from: 'b1', to: 'c3', color: '#E5B85C' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'Why is a knight on d5 usually stronger than a knight on a4?',
        options: ['It controls 8 squares instead of 4', 'It cannot be captured by pawns', 'It moves diagonally', 'It defends the back rank'],
        answer: 'It controls 8 squares instead of 4',
        explanation: 'A centralized knight radiates pressure in every direction across the board.',
      },
    ],
  },

  tut_piece_dev: {
    id: 'tut_piece_dev',
    tagline: 'Bring your army out fast and make your opponent react to your threats.',
    keyRule: 'Develop a new minor piece every turn — knights before queens, threats before passivity.',
    orientation: 'w',
    takeaways: [
      'Moving the queen too early wastes tempo when enemy minor pieces chase her away.',
      'Developing with tempo combines bringing out a piece with creating an immediate threat.',
      'Avoid moving the same developed piece twice until castling is complete.',
    ],
    steps: [
      {
        label: 'Develop Knights First',
        fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
        caption: '2.Nf3 is the gold standard: it develops a piece, attacks e5 with tempo, and clears a square for castling.',
        highlightSquares: ['f3'],
        dangerSquares: ['e5'],
        arrows: [{ from: 'f3', to: 'e5', color: '#EF4444' }],
      },
      {
        label: 'Follow with Bishops',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
        caption: '3.Bc4 aims directly at the weakest square in Black’s camp (f7) while opening the kingside to castle on the very next move.',
        highlightSquares: ['c4'],
        dangerSquares: ['f7'],
        arrows: [{ from: 'c4', to: 'f7', color: '#E5B85C' }],
      },
      {
        label: 'Punish Early Queen Raids',
        fen: 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3',
        caption: 'Black brought the queen out too soon! After defending e4 with Nc3, White will gain free tempos chasing her with Nf3.',
        highlightSquares: ['c3'],
        dangerSquares: ['h4'],
        arrows: [{ from: 'g1', to: 'f3', color: '#22C55E' }],
      },
    ],
    drills: [
      {
        id: 'pd_1',
        title: 'Chase the Queen with Tempo',
        prompt: 'Black’s queen wandered to h4 early. Develop your knight while forcing her to retreat!',
        fen: 'r1b1kbnr/pppp1ppp/2n5/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3',
        orientation: 'w',
        acceptedMoves: ['Nf3', 'g1f3'],
        solutionSan: 'Nf3',
        replySan: 'Qh5',
        hint: 'Bring out your kingside knight to attack the queen on h4.',
        explanation: 'Nf3 develops a piece, prepares castling, and kicks the queen — pure tempo!',
        highlightSquares: ['f3', 'h4'],
        arrows: [{ from: 'g1', to: 'f3', color: '#E5B85C' }],
      },
      {
        id: 'pd_2',
        title: 'Aim at f7',
        prompt: 'Both knights are in the game. Develop your light-squared bishop to its most active diagonal.',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
        orientation: 'w',
        acceptedMoves: ['Bc4', 'f1c4'],
        solutionSan: 'Bc4',
        hint: 'Target the f7 square directly with your f1 bishop.',
        explanation: '3.Bc4 targets f7, controls d5, and clears the path for kingside castling.',
        highlightSquares: ['c4', 'f7'],
        arrows: [{ from: 'f1', to: 'c4', color: '#E5B85C' }],
      },
      {
        id: 'pd_3',
        title: 'Develop with a Pin!',
        prompt: 'Black defended e5 with d6. Bring your bishop out actively to develop and prepare castling.',
        fen: 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3',
        orientation: 'w',
        acceptedMoves: ['d4', 'd2d4', 'Bc4', 'f1c4', 'Bb5+', 'f1b5'],
        solutionSan: 'd4',
        hint: 'Strike the center with d4 or develop the f1 bishop to c4 or b5 to keep maximum tempo.',
        explanation: '3.d4 immediately challenges Black’s cramped setup while opening both bishops!',
        highlightSquares: ['d4', 'e5'],
        arrows: [{ from: 'd2', to: 'd4', color: '#E5B85C' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'What does "tempo" mean in chess?',
        options: ['A turn of activity or forcing the opponent to react', 'Moving a pawn two squares', 'The chess clock increment', 'Exchanging queens'],
        answer: 'A turn of activity or forcing the opponent to react',
        explanation: 'Gaining a tempo means getting an extra useful developing move while your opponent loses time retreating.',
      },
    ],
  },

  tut_king_safety: {
    id: 'tut_king_safety',
    tagline: 'Tuck your king behind a pawn shield and connect your rooks in one move.',
    keyRule: 'Castle before opening the center — an uncastled king is a permanent tactical target.',
    orientation: 'w',
    takeaways: [
      'Castling accomplishes two huge goals at once: king safety and rook activation.',
      'Avoid pushing the pawns right in front of your castled king without concrete need.',
      'Never castle into a wide-open file already lined with enemy heavy pieces.',
    ],
    steps: [
      {
        label: 'Why the Center Is Dangerous',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
        caption: 'White’s king is still on e1. Notice the clear path toward the e-file where rooks can soon deliver deadly pins and checks.',
        highlightSquares: ['e1', 'g1', 'f1'],
        arrows: [{ from: 'e1', to: 'g1', color: '#22C55E' }],
      },
      {
        label: 'Castle Kingside (O-O)',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4',
        caption: 'One single move shelters the king behind f2-g2-h2 and flies the h1 rook straight into the action on f1!',
        successSquares: ['g1', 'f1', 'f2', 'g2', 'h2'],
        arrows: [{ from: 'f1', to: 'f7', color: '#E5B85C' }],
      },
      {
        label: 'Notice the Rook Connection',
        fen: 'r2q1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
        caption: 'Once the minor pieces step out and both sides castle, the rooks can link up on central files (e1, d1).',
        highlightSquares: ['a1', 'f1', 'd1', 'e1'],
        arrows: [
          { from: 'a1', to: 'd1', color: '#22C55E' },
          { from: 'f1', to: 'e1', color: '#E5B85C' },
        ],
      },
    ],
    drills: [
      {
        id: 'ks_1',
        title: 'Shelter the King Immediately',
        prompt: 'Black is about to play ...d5 and open the center. Secure your king and activate the rook in one move!',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 4 5',
        orientation: 'w',
        acceptedMoves: ['O-O', 'e1g1'],
        solutionSan: 'O-O',
        replySan: 'O-O',
        hint: 'Slide your king two squares toward the h1 rook to castle kingside.',
        explanation: '5.O-O keeps your king safe behind three solid pawns and prepares rook maneuvers to e1.',
        highlightSquares: ['e1', 'g1'],
        arrows: [{ from: 'e1', to: 'g1', color: '#22C55E' }],
      },
      {
        id: 'ks_2',
        title: 'Seize the Open e-File',
        prompt: 'Black left their king uncastled on e8. Add a second attacker down the open e-file with check!',
        fen: 'r1bqk2r/ppp2ppp/2n2n2/2b5/2B5/5N2/PPP2PPP/RNBQR1K1 w kq - 0 8',
        orientation: 'w',
        acceptedMoves: ['Qe2+', 'd1e2'],
        solutionSan: 'Qe2+',
        replySan: 'Be7',
        hint: 'Move your queen from d1 to e2 to line up behind the rook and check the king.',
        explanation: 'Qe2+ attacks the stranded king along the open e-file and forces Black into a passive defense!',
        highlightSquares: ['e1', 'e2', 'e8'],
        arrows: [{ from: 'd1', to: 'e2', color: '#22C55E' }],
      },
      {
        id: 'ks_3',
        title: 'Castle Queenside to Attack',
        prompt: 'Your bishop and queen have cleared the queenside. Castle long (O-O-O) to bring the a1 rook straight to d1!',
        fen: 'r3kbnr/pppqpppp/2n5/3p4/3P4/2NQBP2/PPP3PP/R3K2R w KQkq - 2 9',
        orientation: 'w',
        acceptedMoves: ['O-O-O', 'e1c1'],
        solutionSan: 'O-O-O',
        hint: 'Move the king two squares left from e1 to c1.',
        explanation: 'Queenside castling protects the king while slamming the rook onto the central d-file.',
        highlightSquares: ['e1', 'c1', 'd1'],
        arrows: [{ from: 'e1', to: 'c1', color: '#E5B85C' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'When is castling illegal?',
        options: [
          'When your king moves through or lands in check',
          'When you have already moved your queen',
          'When your opponent has castled already',
          'When a pawn is on the 5th rank',
        ],
        answer: 'When your king moves through or lands in check',
        explanation: 'The king cannot start in check, pass through an attacked square, or end up in check.',
      },
    ],
  },

  tut_f7_weakness: {
    id: 'tut_f7_weakness',
    tagline: 'Spot the softest target in chess — and learn how to exploit or defend it.',
    keyRule: 'Only the king defends f7 and f2 at the start; any second attacker creates instant danger.',
    orientation: 'w',
    takeaways: [
      'A bishop on c4 + knight on g5 (or queen on h5/f3) puts deadly pressure on f7.',
      'Defend f7 attacks by blocking the c4 diagonal (...d5) or developing calmly before ...Ng5 hits.',
      'Beware the Fried Liver / Scholar’s Mate patterns when playing carelessly with either color.',
    ],
    steps: [
      {
        label: 'The Vulnerable Square',
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        caption: 'Look closely at f7 and f2: every other pawn starts defended by a knight, bishop, queen, or rook. Only the king protects f7/f2.',
        dangerSquares: ['f7', 'f2'],
        highlightSquares: ['e8', 'e1'],
      },
      {
        label: 'Two Attackers vs One Defender',
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
        caption: 'White’s bishop on c4 and knight on g5 both aim at f7! Black must block the bishop’s diagonal with 4...d5 immediately.',
        dangerSquares: ['f7'],
        arrows: [
          { from: 'c4', to: 'f7', color: '#EF4444' },
          { from: 'g5', to: 'f7', color: '#EF4444' },
        ],
      },
      {
        label: 'The Winning Fork After 4...h6?',
        fen: 'r1bqkb1r/pppp1pp1/2n2n1p/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5',
        caption: 'If Black mistakenly kicks with 4...h6??, White doesn’t retreat — 5.Nxf7! forks the Black queen on d8 AND the rook on h8!',
        successSquares: ['f7'],
        dangerSquares: ['d8', 'h8'],
        arrows: [
          { from: 'f7', to: 'd8', color: '#22C55E' },
          { from: 'f7', to: 'h8', color: '#22C55E' },
        ],
      },
    ],
    drills: [
      {
        id: 'f7_1',
        title: 'Block the Attack on f7',
        prompt: 'You are playing Black! White threatens Nxf7 or Bxf7+. Block the bishop’s diagonal cleanly.',
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4',
        orientation: 'b',
        acceptedMoves: ['d5', 'd7d5'],
        solutionSan: 'd5',
        replySan: 'exd5',
        hint: 'Push your d-pawn two squares to cut off the bishop on c4.',
        explanation: '4...d5 is the classic theoretical defense that slams the door on the c4 bishop.',
        highlightSquares: ['d5', 'f7'],
        arrows: [{ from: 'd7', to: 'd5', color: '#E5B85C' }],
      },
      {
        id: 'f7_2',
        title: 'Punish 4...h6 with a Royal Fork',
        prompt: 'Black got greedy and played 4...h6?? leaving f7 exposed. Capture and fork the queen and rook!',
        fen: 'r1bqkb1r/pppp1pp1/2n2n1p/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R w KQkq - 0 5',
        orientation: 'w',
        acceptedMoves: ['Nxf7', 'g5f7'],
        solutionSan: 'Nxf7',
        hint: 'Take on f7 with your knight — wait: can the king take back? No, your c4 bishop guards f7!',
        explanation: 'Nxf7 forks the queen on d8 and the rook on h8 while protected by the c4 bishop.',
        highlightSquares: ['f7', 'd8', 'h8'],
        arrows: [{ from: 'g5', to: 'f7', color: '#22C55E' }],
      },
      {
        id: 'f7_3',
        title: 'Spot Scholar’s Mate!',
        prompt: 'Black ignored the threat on f7 with 3...Nf6??. Deliver checkmate in one move!',
        fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
        orientation: 'w',
        acceptedMoves: ['Qxf7#', 'Qxf7', 'h5f7'],
        solutionSan: 'Qxf7#',
        hint: 'Capture on f7 with the queen while the bishop defends her.',
        explanation: 'Qxf7# is checkmate! The Black king has no escape squares and cannot capture the queen.',
        highlightSquares: ['f7', 'c4'],
        arrows: [{ from: 'h5', to: 'f7', color: '#22C55E' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'Which move stops Scholar’s Mate (Qh5 + Bc4) against f7 most accurately after 1.e4 e5 2.Qh5 Nc6 3.Bc4?',
        options: ['3...g6', '3...Nf6', '3...h6', '3...Bc5'],
        answer: '3...g6',
        explanation: '3...g6 blocks the queen’s sight of f7 and immediately attacks the queen!',
      },
    ],
  },

  tut_forks_double_attacks: {
    id: 'tut_forks_double_attacks',
    tagline: 'One move, two threats — watch your opponent scramble to save everything at once.',
    keyRule: 'Look for undefended pieces on the same color square for knight forks, or aligned with the king for checks.',
    orientation: 'w',
    takeaways: [
      'A fork attacking the king (check) is the most forcing — the opponent must answer the check first.',
      'Knights fork pieces sitting on the SAME color square as each other.',
      'Always scan "loose pieces" (undefended pieces) before calculating sacrifices.',
    ],
    steps: [
      {
        label: 'Spot the Royal Fork Geometry',
        fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
        caption: 'Knights attack in an L-shape. From c7, this knight hits BOTH the king on e8 and the rook on a8 — an unstoppable royal fork!',
        highlightSquares: ['d5', 'c7'],
        dangerSquares: ['e8', 'a8'],
        arrows: [
          { from: 'd5', to: 'c7', color: '#22C55E' },
          { from: 'c7', to: 'e8', color: '#EF4444' },
          { from: 'c7', to: 'a8', color: '#EF4444' },
        ],
      },
      {
        label: 'The Pawn Fork Trick',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2P2N2/PP3PPP/RNBQK2R w KQkq - 0 6',
        caption: 'Don’t forget humble pawns! Pushing d4 can strike BOTH the e5 pawn and the c5 bishop at the same time.',
        highlightSquares: ['d4'],
        dangerSquares: ['c5', 'e5'],
        arrows: [{ from: 'd2', to: 'd4', color: '#E5B85C' }],
      },
    ],
    drills: [
      {
        id: 'fk_1',
        title: 'Classic Royal Fork',
        prompt: 'Win the rook instantly with a devastating knight check!',
        fen: 'r3k2r/ppp2ppp/8/3N4/8/8/PPP2PPP/4R1K1 w kq - 0 1',
        orientation: 'w',
        acceptedMoves: ['Nxc7+', 'Nxc7', 'd5c7'],
        solutionSan: 'Nxc7+',
        hint: 'Jump the knight to c7 to attack both the king and the a8 rook.',
        explanation: 'Nxc7+ gives check while attacking the rook on a8 — winning a full rook (and pawn!).',
        highlightSquares: ['c7', 'a8', 'e8'],
        arrows: [{ from: 'd5', to: 'c7', color: '#22C55E' }],
      },
      {
        id: 'fk_2',
        title: 'Queen Fork on the Diagonal',
        prompt: 'Black left the b4 bishop undefended! Launch a queen check that attacks BOTH the king on e8 and the loose bishop on b4.',
        fen: 'rnb1k2r/ppp2ppp/5n2/8/1b2p3/2N2N2/PP3PPP/R1BQK2R w KQkq - 0 7',
        orientation: 'w',
        acceptedMoves: ['Qa4+', 'd1a4'],
        solutionSan: 'Qa4+',
        replySan: 'Nc6',
        hint: 'Bring your queen to a4 — checking e8 along the diagonal while targeting the undefended bishop on b4.',
        explanation: 'Qa4+ double-attacks the king on e8 and the bishop on b4, winning material by force.',
        highlightSquares: ['a4', 'b4', 'e8'],
        arrows: [
          { from: 'd1', to: 'a4', color: '#22C55E' },
          { from: 'a4', to: 'b4', color: '#EF4444' },
          { from: 'a4', to: 'e8', color: '#EF4444' },
        ],
      },
      {
        id: 'fk_3',
        title: 'Family Fork: Queen & Rook',
        prompt: 'Spot the single knight leap that attacks Black’s queen on d8 AND rook on h8 at the exact same time!',
        fen: '3qk2r/8/8/4N3/8/8/8/4K3 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Nf7', 'e5f7'],
        solutionSan: 'Nf7',
        hint: 'Leap the knight from e5 to f7 — targeting both d8 and h8 in one move!',
        explanation: 'Nf7 forks the queen on d8 AND the rook on h8 simultaneously! Always scan same-colored L-shape landings.',
        highlightSquares: ['f7', 'd8', 'h8'],
        arrows: [
          { from: 'e5', to: 'f7', color: '#22C55E' },
          { from: 'f7', to: 'd8', color: '#EF4444' },
          { from: 'f7', to: 'h8', color: '#EF4444' },
        ],
      },
    ],
    bonusQuizzes: [
      {
        question: 'Which property must two pieces share to be forked by a knight?',
        options: ['They must stand on squares of the same color', 'They must be on the same rank', 'They must be defended by pawns', 'They must be on the same file'],
        answer: 'They must stand on squares of the same color',
        explanation: 'A knight always leaps from a light square to dark squares (or vice versa), so all of its targets share one color.',
      },
    ],
  },

  tut_pins_skewers: {
    id: 'tut_pins_skewers',
    tagline: 'Freeze defenders in place and pierce straight through royal lines.',
    keyRule: 'Put pressure on a pinned piece — PP: Put Pressure on the Pinned Piece!',
    orientation: 'w',
    takeaways: [
      'An absolute pin traps a piece against the king (moving it is literally illegal).',
      'A skewer is the reverse of a pin: the more valuable piece is in front and must move, exposing the piece behind.',
      'Attack a pinned piece again with a lower-value piece (especially a pawn!).',
    ],
    steps: [
      {
        label: 'The Absolute Pin',
        fen: 'r1bqk2r/ppp2ppp/2n5/1B6/4n3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 5',
        caption: 'Black’s c6 knight cannot legally move — White’s bishop pins it straight to the king on e8!',
        highlightSquares: ['b5'],
        dangerSquares: ['c6', 'e8'],
        arrows: [{ from: 'b5', to: 'e8', color: '#EF4444' }],
      },
      {
        label: 'The Winning Skewer',
        fen: '4k3/8/8/8/8/8/4r3/4R1K1 w - - 0 1',
        caption: 'When a higher-value piece stands in front of a lower-value one, check forces it to step aside — winning what lies behind!',
        highlightSquares: ['e1'],
        dangerSquares: ['e2', 'e8'],
        arrows: [{ from: 'e1', to: 'e8', color: '#22C55E' }],
      },
    ],
    drills: [
      {
        id: 'ps_1',
        title: 'Pin the Queen to the King',
        prompt: 'Black’s queen stands directly in front of the king on the e-file. Slide your rook to e1 (protected by your king!) to freeze her!',
        fen: '4k3/8/3p4/4q3/8/8/8/3R1K2 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Re1', 'd1e1'],
        solutionSan: 'Re1',
        hint: 'Slide your rook to e1 — defended by the king on f1, it pins the queen straight against her king on e8.',
        explanation: 'Re1 pins Black’s queen to the king on e8! She cannot leave the e-file, and trading Qxe1+ loses the queen to Kxe1.',
        highlightSquares: ['e1', 'e5', 'e8', 'f1'],
        arrows: [{ from: 'd1', to: 'e1', color: '#22C55E' }],
      },
      {
        id: 'ps_2',
        title: 'Bishop Skewer Wins the Rook',
        prompt: 'Black’s king on d5 stands right in front of the rook on a8. Fire your bishop onto the long diagonal to skewer them!',
        fen: 'r7/8/8/3k4/8/8/4B3/6K1 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Bf3+', 'e2f3'],
        solutionSan: 'Bf3+',
        hint: 'Move the bishop from e2 to f3 — giving check to the king on d5 while x-raying the rook on a8!',
        explanation: 'Bf3+ is a razor-sharp diagonal skewer! The Black king must step aside, handing over the rook on a8.',
        highlightSquares: ['f3', 'd5', 'a8'],
        arrows: [
          { from: 'e2', to: 'f3', color: '#22C55E' },
          { from: 'f3', to: 'a8', color: '#EF4444' },
        ],
      },
    ],
    bonusQuizzes: [
      {
        question: 'What is the main difference between a pin and a skewer?',
        options: [
          'In a skewer, the more valuable piece is in front; in a pin, the less valuable piece is in front',
          'A skewer only uses knights',
          'A pin can only happen in the endgame',
          'There is no difference',
        ],
        answer: 'In a skewer, the more valuable piece is in front; in a pin, the less valuable piece is in front',
        explanation: 'Skewering forces the high-value piece to flee, exposing the prize standing directly behind it.',
      },
    ],
  },

  tut_discovered_attacks: {
    id: 'tut_discovered_attacks',
    tagline: 'Unleash hidden ambushes where moving one piece fires another like a sniper.',
    keyRule: 'Whenever your rook, bishop, or queen lines up with the enemy king, scan for discovered checks!',
    orientation: 'w',
    takeaways: [
      'A discovered check lets your moving piece grab a free queen, rook, or bishop while the opponent must deal with the check.',
      'A double check forces the king to move — no piece can block or capture both attackers.',
      'Set up x-rays early by pointing your rooks/bishops toward the enemy king or queen.',
    ],
    steps: [
      {
        label: 'Spot the Hidden Battery',
        fen: 'r2qk2r/ppp2ppp/2n5/3pN3/8/8/PPP2PPP/R2QR1K1 w kq - 0 1',
        caption: 'Your knight on e5 is hiding a loaded rook on e1 pointed straight at Black’s king on e8. Moving the knight unlocks check!',
        highlightSquares: ['e1', 'e5'],
        dangerSquares: ['e8', 'c6'],
        arrows: [
          { from: 'e1', to: 'e8', color: '#EF4444' },
          { from: 'e5', to: 'c6', color: '#22C55E' },
        ],
      },
    ],
    drills: [
      {
        id: 'da_1',
        title: 'Discovered Check Wins the Queen',
        prompt: 'Move your knight off the e-file to unleash rook check AND capture Black’s queen or bishop with tempo!',
        fen: '3qk2r/ppp2ppp/2n5/3pN3/8/8/PPP2PPP/R2QR1K1 w kq - 0 1',
        orientation: 'w',
        acceptedMoves: ['Nxc6+', 'Nxc6', 'e5c6'],
        solutionSan: 'Nxc6+',
        hint: 'Take the knight on c6 with your e5 knight — discovering check AND attacking the queen on d8!',
        explanation: 'Nxc6+ unleashes check from the e1 rook while simultaneously attacking the queen on d8!',
        highlightSquares: ['e1', 'c6', 'd8', 'e8'],
        arrows: [
          { from: 'e5', to: 'c6', color: '#22C55E' },
          { from: 'e1', to: 'e8', color: '#EF4444' },
        ],
      },
      {
        id: 'da_2',
        title: 'Discovered Check Wins the Bishop',
        prompt: 'Unleash check from your e1 rook while jumping your knight to attack the loose bishop on d5!',
        fen: '4k3/8/8/3b4/8/8/4N3/4R1K1 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Nf4+', 'e2f4', 'Nc3+', 'e2c3'],
        solutionSan: 'Nf4+',
        hint: 'Move the e2 knight to f4 (or c3) to uncover rook check AND attack the bishop on d5!',
        explanation: 'Nf4+ discovers check from the rook on e1 while attacking the undefended bishop on d5 — winning a full piece!',
        highlightSquares: ['e1', 'f4', 'd5'],
        arrows: [{ from: 'e2', to: 'f4', color: '#22C55E' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'What is the ONLY legal response to a double check?',
        options: ['Move the king', 'Capture one of the attackers', 'Block one of the checks', 'Offer a draw'],
        answer: 'Move the king',
        explanation: 'No single move can capture or block two attackers coming from different directions.',
      },
    ],
  },

  tut_back_rank: {
    id: 'tut_back_rank',
    tagline: 'Never get trapped behind your own pawns — and strike enemies who forget to make luft.',
    keyRule: 'Always check whether your castled king has an escape square ("luft") once rooks hit the board.',
    orientation: 'w',
    takeaways: [
      'A pawn wall on f7-g7-h7 can turn into a cage if the 8th rank isn’t guarded.',
      'Push h3 (or g3/h6) early enough when heavy pieces remain active to prevent back-rank mates.',
      'Look for back-rank deflections — attacking the last defending rook!',
    ],
    steps: [
      {
        label: 'The Pawn Cage',
        fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
        caption: 'Black’s king looks cozy, but those three pawns trap him completely. One single check on the 8th rank ends the game!',
        dangerSquares: ['f7', 'g7', 'h7', 'g8'],
        arrows: [{ from: 'd1', to: 'd8', color: '#22C55E' }],
      },
      {
        label: 'Creating Luft (Escape Room)',
        fen: '3R2k1/5pp1/7p/8/8/8/5PPP/6K1 b - - 0 1',
        caption: 'One simple pawn push (...h6 or ...g6) gives the king a breathing square on h7 so back-rank checks are harmless.',
        successSquares: ['h7', 'h6'],
      },
    ],
    drills: [
      {
        id: 'br_1',
        title: 'Deliver Back-Rank Mate',
        prompt: 'Black forgot to create luft! Deliver checkmate in one move.',
        fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Rd8#', 'Rd8', 'd1d8'],
        solutionSan: 'Rd8#',
        hint: 'Slide your rook straight up the d-file to the 8th rank.',
        explanation: 'Rd8# is instant checkmate because Black’s own pawns block every escape square.',
        highlightSquares: ['d8', 'g8'],
        arrows: [{ from: 'd1', to: 'd8', color: '#22C55E' }],
      },
      {
        id: 'br_2',
        title: 'Double Rook Back-Rank Strike',
        prompt: 'One rook guards d8 — but you have TWO rooks! Capture to deliver instant checkmate!',
        fen: '3r2k1/5ppp/8/8/8/8/3R1PPP/3R2K1 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Rxd8#', 'Rxd8', 'd2d8'],
        solutionSan: 'Rxd8#',
        hint: 'Capture the defending rook on d8 with your lead rook on d2!',
        explanation: 'Rxd8# wins on the spot because your d1 rook supports the invasion and Black’s pawns trap the king.',
        highlightSquares: ['d8', 'd1'],
        arrows: [{ from: 'd2', to: 'd8', color: '#22C55E' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'What does "luft" mean in chess?',
        options: ['An escape square created for a castled king', 'A gambit pawn sacrifice', 'Trading knights for bishops', 'En passant capture'],
        answer: 'An escape square created for a castled king',
        explanation: 'Luft (German for "air") prevents back-rank checkmates by giving the king breathing room.',
      },
    ],
  },

  tut_open_files_outposts: {
    id: 'tut_open_files_outposts',
    tagline: 'Command open highways with rooks and park unkickable knights on enemy territory.',
    keyRule: 'Rooks belong on open files and the 7th rank; knights love protected outpost squares pawns cannot chase.',
    orientation: 'w',
    takeaways: [
      'An open file has NO pawns from either side — perfect for invading rooks.',
      'A rook on the 7th rank ("pig on the 7th") attacks sideways pawns and ties down the king.',
      'An outpost is a square on the 4th–6th rank that no enemy pawn can ever attack.',
    ],
    steps: [
      {
        label: 'Spot the Open File Highway',
        fen: 'r2q1rk1/pp3ppp/2p5/4n3/4P3/2N5/PP3PPP/R2Q1RK1 w - - 0 1',
        caption: 'Look at the d-file: completely empty of pawns! Bringing a rook to d1 claims this highway before Black can contest it.',
        highlightSquares: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'],
        arrows: [{ from: 'a1', to: 'd1', color: '#22C55E' }],
      },
    ],
    drills: [
      {
        id: 'of_1',
        title: 'Seize the Open d-File',
        prompt: 'Bring a rook straight to the open d-file to pressure Black’s position.',
        fen: 'r3k2r/ppp2ppp/2p5/8/4P3/2N5/PPP2PPP/R3R1K1 w kq - 0 1',
        orientation: 'w',
        acceptedMoves: ['Rad1', 'a1d1'],
        solutionSan: 'Rad1',
        hint: 'Slide your a1 rook one square... wait, three squares right to d1!',
        explanation: 'Rad1 grabs the open d-file with your passive rook while keeping the other rook active on e1.',
        highlightSquares: ['d1', 'd8'],
        arrows: [{ from: 'a1', to: 'd1', color: '#22C55E' }],
      },
      {
        id: 'of_2',
        title: 'Invade the 7th Rank!',
        prompt: 'The c-file is wide open! Invade straight onto the 7th rank to threaten every pawn sideways.',
        fen: '6k1/pp3ppp/8/8/8/8/PP3PPP/2R3K1 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Rc7', 'c1c7'],
        solutionSan: 'Rc7',
        hint: 'Launch your rook up the c-file all the way to c7.',
        explanation: 'Rc7 dominates the 7th rank, attacking b7 and preparing deadly threats against Black’s back rank.',
        highlightSquares: ['c7', 'b7', 'f7'],
        arrows: [
          { from: 'c1', to: 'c7', color: '#22C55E' },
          { from: 'c7', to: 'b7', color: '#E5B85C' },
        ],
      },
    ],
    bonusQuizzes: [
      {
        question: 'What makes a square an ideal knight "outpost"?',
        options: [
          'No enemy pawn can attack it, and your own pawn supports it',
          'It is on the a-file or h-file',
          'It sits on the 1st rank behind your pawns',
          'It is attacked by the enemy rook',
        ],
        answer: 'No enemy pawn can attack it, and your own pawn supports it',
        explanation: 'An unkickable knight deep in enemy territory paralyzes the opponent’s pieces.',
      },
    ],
  },

  tut_pawn_endgame_opposition: {
    id: 'tut_pawn_endgame_opposition',
    tagline: 'In the endgame, your king becomes a ferocious attacking piece — step in front and rule the board.',
    keyRule: 'Get your king IN FRONT of your passed pawn and claim direct opposition (face-to-face with one square between kings).',
    orientation: 'w',
    takeaways: [
      'A king in front of its pawn paves the promotion path; a king behind often draws.',
      'Direct opposition means both kings face each other on the same file/rank with one square between them.',
      'The player who DOES NOT have to move when kings face off holds the opposition (forcing the other king sideways).',
    ],
    steps: [
      {
        label: 'Lead with the King, Not the Pawn',
        fen: '4k3/8/8/4K3/4P3/8/8/8 w - - 0 1',
        caption: 'White wants to keep the king ahead of the pawn! Moving 1.Ke6 takes opposition and threatens to outflank Black’s king.',
        highlightSquares: ['e5', 'e6', 'e8'],
        arrows: [{ from: 'e5', to: 'e6', color: '#22C55E' }],
      },
      {
        label: 'Check the Square of the Pawn',
        fen: '6k1/8/8/3p4/8/8/6K1/8 w - - 0 1',
        caption: 'Count quickly: can the king catch a passed pawn? If moving toward it enters the pawn’s square to the promotion rank, you catch it!',
        highlightSquares: ['d5', 'd1', 'h5', 'h1'],
      },
    ],
    drills: [
      {
        id: 'op_1',
        title: 'Claim Direct Opposition',
        prompt: 'Advance your king directly in front of your pawn to seize opposition and force Black back!',
        fen: '4k3/8/8/4K3/4P3/8/8/8 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['Ke6', 'e5e6'],
        solutionSan: 'Ke6',
        replySan: 'Kd8',
        hint: 'Step forward with your king to e6 — directly facing Black’s king with one empty square between.',
        explanation: '1.Ke6 seizes the opposition! After 1...Kd8 2.Kd6 or 2.Kf7 White wins smoothly.',
        highlightSquares: ['e6', 'e8'],
        arrows: [{ from: 'e5', to: 'e6', color: '#22C55E' }],
      },
      {
        id: 'op_2',
        title: 'Promote with Check!',
        prompt: 'Your pawn reached the 7th rank with your king shielding it. Step aside? No — march right to the 8th rank and queen!',
        fen: '8/4P3/4K3/8/8/8/8/3k4 w - - 0 1',
        orientation: 'w',
        acceptedMoves: ['e8=Q', 'e7e8q', 'e7e8'],
        solutionSan: 'e8=Q',
        hint: 'Push the e7 pawn forward to promote into a Queen.',
        explanation: 'e8=Q promotes cleanly with a decisive Queen vs King endgame.',
        highlightSquares: ['e7', 'e8'],
        arrows: [{ from: 'e7', to: 'e8', color: '#22C55E' }],
      },
    ],
    bonusQuizzes: [
      {
        question: 'In a King + Pawn vs King endgame, who has the advantage when the kings face each other with one square between?',
        options: [
          'The side who just moved (so it is the opponent’s turn to step aside)',
          'The side whose pawn is further behind',
          'The side whose turn it is to move',
          'Neither side can ever win',
        ],
        answer: 'The side who just moved (so it is the opponent’s turn to step aside)',
        explanation: 'Holding the opposition forces the enemy king to give way sideways (zugzwang).',
      },
    ],
  },
};

export function getTutorialLab(tutorial: TutorialLesson): TutorialLabConfig {
  const curated = TUTORIAL_LABS[tutorial.id];
  if (curated) return curated;

  // Fallback interactive lab so admin-created custom tutorials are also fun & interactive!
  const turnSide: ColorSide = tutorial.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  return {
    id: tutorial.id,
    tagline: `Master ${tutorial.category.toLowerCase()} essentials with hands-on board practice.`,
    keyRule: tutorial.contentMd.split('. ')[0] + '.',
    orientation: turnSide,
    takeaways: [
      'Explore the position freely using Sandbox Mode to test ideas before answering.',
      'Re-read the core lesson note and visualize piece activity after every move.',
      'Pass the Quick Check quiz to unlock academy points.',
    ],
    steps: [
      {
        label: 'Study the Key Position',
        fen: tutorial.fen,
        caption: tutorial.contentMd,
      },
    ],
    drills: [],
    bonusQuizzes: [],
  };
}
