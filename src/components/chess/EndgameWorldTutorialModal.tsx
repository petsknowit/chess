import React, { useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Search,
  Shield,
  Star,
  Swords,
  Target,
  X,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import {
  applyMoveToLastMovedPieces,
  EMPTY_LAST_MOVED_PIECES,
  syncLastMovedWithPosition,
  type LastMovedPieces,
} from '../../chess/lastMovedPieces.ts';
import type {
  AcademyUser,
  BoardArrow,
  BoardPreferences,
  ColorSide,
  EndgameStarRules,
} from '../../chess/types.ts';

interface EndgameWorldTutorialModalProps {
  open: boolean;
  isUnlockCelebration?: boolean;
  user: AcademyUser | null;
  starRules?: EndgameStarRules | null;
  onClose: (dontShowAgain?: boolean) => void;
  onStartEndgameWorld?: () => void;
}

interface TutorialStep {
  moveSan: string;
  title: string;
  commentary: string;
  arrows?: BoardArrow[];
  highlightSquares?: string[];
}

interface EndgameTutorialChapter {
  id: string;
  number: string;
  shortTitle: string;
  title: string;
  conceptSubtitle: string;
  orientation: ColorSide;
  fen: string;
  coreIdea: string;
  whyItMatters: string;
  tryItPrompt: string;
  acceptedTryMoves: string[];
  trySuccessText: string;
  introArrows: BoardArrow[];
  introHighlights: string[];
  steps: TutorialStep[];
  hintsAndTips: Array<{ headline: string; detail: string }>;
  mistakesToAvoid: string[];
}

interface CompendiumTip {
  id: string;
  category: 'King & Pawn' | 'Rooks' | 'Minor Pieces' | 'Defense & Calculation';
  title: string;
  hint: string;
  why: string;
}

const DEFAULT_PREFERENCES: BoardPreferences = {
  boardTheme: 'classic_wood',
  pieceStyle: 'staunton',
  showCoordinates: true,
  showLegalMoves: true,
  showAttackedSquares: false,
  showDefendedPieces: false,
  showThreatenedPieces: false,
  showCenterControl: false,
  showRecommendedArrows: true,
  soundEnabled: false,
  animationSpeedMs: 220,
  themeMode: 'dark',
  appearanceMode: 'classic',
  cartoonPresetId: 'candy_pop',
  enableAnimations: true,
};

const TUTORIAL_CHAPTERS: EndgameTutorialChapter[] = [
  {
    id: 'king_activation',
    number: '01',
    shortTitle: 'King Power',
    title: 'Awakening the Fighting King',
    conceptSubtitle: 'How the rules of chess flip once Queens leave the board',
    orientation: 'w',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    coreIdea:
      'In the opening and middlegame, your King hides behind castled pawns to survive tactical attacks. In the endgame, the missing Queens remove sudden checkmate danger—turning your King into a strong 4-point fighting piece that marches toward the center to win pawns and control key squares.',
    whyItMatters:
      'Grandmasters estimate an active King is stronger than a Bishop or Knight in simplified positions. Whoever centralizes their King first dictates where pawns advance and where opponent pieces are forced to retreat.',
    tryItPrompt: 'Try moving White’s King off the back rank toward the center on the board (Kf1).',
    acceptedTryMoves: ['Kf1'],
    trySuccessText: 'Strong centralizing step! Next your King marches to e2 and d3 while your Rook controls the open e-file.',
    introArrows: [
      { from: 'g1', to: 'f1', color: '#0ea5e9' },
      { from: 'f1', to: 'e2', color: '#0ea5e9' },
      { from: 'e2', to: 'd3', color: '#10b981' },
    ],
    introHighlights: ['e2', 'd3', 'e4'],
    steps: [
      {
        moveSan: 'Kf1',
        title: 'Release the Back-Rank King',
        commentary: 'Step 1: Before pushing flank pawns, bring the King toward the center via f1 instead of leaving it passive on g1.',
        arrows: [{ from: 'g1', to: 'f1', color: '#0ea5e9' }],
        highlightSquares: ['f1', 'e2'],
      },
      {
        moveSan: 'Kf8',
        title: 'Black Races to Centralize Too',
        commentary: 'Strong endgame opponents mirror your plan. Black hurries toward e7 to contest central entry squares.',
        arrows: [{ from: 'g8', to: 'f8', color: '#f59e0b' }],
        highlightSquares: ['f8'],
      },
      {
        moveSan: 'Ke2',
        title: 'Climb Toward the 4th Rank',
        commentary: 'Your King now guards the d3 and f3 squares, supports the e-file, and prepares to invade whichever side weakens.',
        arrows: [{ from: 'f1', to: 'e2', color: '#10b981' }],
        highlightSquares: ['e2', 'd3', 'f3'],
      },
      {
        moveSan: 'Ke7',
        title: 'Keep Pawn Tension Clean',
        commentary: 'Notice neither side has rushed weak pawn pushes like h3 or g4 yet—keep your pawns flexible until your King arrives.',
        highlightSquares: ['e7'],
      },
      {
        moveSan: 'Kd3',
        title: 'Central Command Established',
        commentary: 'From d3, White’s King stops Black from infiltrating on c4/e4 and is ready to escort future passed pawns or attack weaknesses.',
        arrows: [{ from: 'e2', to: 'd3', color: '#10b981' }],
        highlightSquares: ['d3', 'c4', 'e4'],
      },
    ],
    hintsAndTips: [
      {
        headline: 'Activate King first, push pawns second',
        detail: 'Before moving pawns in an endgame, ask: can my King step closer to the action first? Unmoved pawns stay safer and retain flexibility.',
      },
      {
        headline: 'Aim for central entry squares (d4, e4, d5, e5)',
        detail: 'A King in the center attacks both wings at once and needs only 2–3 moves to switch flanks.',
      },
      {
        headline: 'Don’t create unforced holes around your pawns',
        detail: 'Every pawn step leaves squares behind it forever unprotected—wait until you need a breakthrough or must challenge space.',
      },
      {
        headline: 'Apply the Principle of Two Weaknesses',
        detail: 'When defending 1 weakness is easy for your opponent, use your active King and pieces to stretch them across a second target on the opposite flank.',
      },
    ],
    mistakesToAvoid: [
      'Leaving your King parked on g1/h1 while pushing queenside or kingside pawns blindly.',
      'Making defensive luft moves like h3 too late—or rushing h4 when it creates permanent dark/light-square weaknesses.',
    ],
  },
  {
    id: 'opposition_key_squares',
    number: '02',
    shortTitle: 'Opposition',
    title: 'Opposition & Key Squares',
    conceptSubtitle: 'How one King outmaneuvers another in King-and-Pawn endings',
    orientation: 'w',
    fen: '8/5k2/8/8/3PK3/8/8/8 w - - 0 1',
    coreIdea:
      'When two Kings stand face-to-face separated by one empty square, the player who does NOT have to move holds Direct Opposition—forcing the other King to step aside. Combined with marching your King ahead of your passed pawn, opposition guarantees pawn promotion.',
    whyItMatters:
      'King-and-pawn endgames are binary: one exact King move wins completely, while pushing the pawn too soon allows a forced draw. Knowing Key Squares turns guesswork into instant certainty.',
    tryItPrompt: 'Advance White’s King in front of the d4 pawn on the board (try Kd5 or Ke5!).',
    acceptedTryMoves: ['Kd5', 'Ke5'],
    trySuccessText: 'Textbook technique! Keeping your King ahead of the d-pawn steals the key 6th-rank squares and forces Black’s King back.',
    introArrows: [
      { from: 'e4', to: 'd5', color: '#10b981' },
      { from: 'e4', to: 'e5', color: '#0ea5e9' },
    ],
    introHighlights: ['c6', 'd6', 'e6', 'd5'],
    steps: [
      {
        moveSan: 'Kd5',
        title: 'Lead With Your King',
        commentary: 'Never push 1. d5?? immediately—keep your King ahead of the pawn so it clears c6, d6, and e6.',
        arrows: [{ from: 'e4', to: 'd5', color: '#10b981' }],
        highlightSquares: ['c6', 'd6', 'e6'],
      },
      {
        moveSan: 'Ke7',
        title: 'Defender Blocks the 7th Rank',
        commentary: 'Black steps toward e7 hoping to step in front of the pawn and hold opposition.',
        highlightSquares: ['e7'],
      },
      {
        moveSan: 'Ke5',
        title: 'Claim Direct Opposition!',
        commentary: 'Kings face each other on e5 and e7 with one square (e6) between them—and it is Black’s turn! Black MUST give way.',
        arrows: [{ from: 'd5', to: 'e5', color: '#10b981' }],
        highlightSquares: ['e5', 'e6', 'e7'],
      },
      {
        moveSan: 'Kd7',
        title: 'Shoulder Left, Invade Right',
        commentary: 'Because Black stepped left to d7, White simply steps past Black’s shoulder onto the opposite 6th-rank key square f6!',
        highlightSquares: ['f6'],
      },
      {
        moveSan: 'Kf6',
        title: 'Key Square Captured—Easy Win',
        commentary: 'Once your King reaches the 6th rank in front of the pawn (or outflanks onto f6/d6), the d-pawn rolls straight to d8.',
        arrows: [{ from: 'e5', to: 'f6', color: '#10b981' }],
        highlightSquares: ['f6', 'd5', 'd6', 'd8'],
      },
    ],
    hintsAndTips: [
      {
        headline: 'Memorize the Key Squares rule',
        detail: 'If your pawn is on the 2nd–4th rank, its key squares are TWO ranks ahead (including diagonal neighbors). Reach any key square with your King and you win.',
      },
      {
        headline: 'Pawn on the 6th rank wins even WITHOUT opposition—usually',
        detail: 'Get your King to the 6th rank ahead of your pawn (c6/d6/e6 for a d-pawn) and the promotion is almost always unstoppable.',
      },
      {
        headline: 'Watch out for Rook pawns (a- and h-files)',
        detail: 'If the defending King reaches the corner (a8/h8 or a7/h7) ahead of an a- or h-pawn, it is an automatic draw by stalemate!',
      },
      {
        headline: 'Use Triangulation when direct opposition isn’t enough',
        detail: 'If you need to lose a tempo so your opponent must move from the same position, walk your King in a 3-square triangle while they only have 2 squares.',
      },
      {
        headline: 'Whoever forces the other King sideways wins',
        detail: 'Opposition isn’t about standing still—it is about shouldering your opponent left so you march forward on the right (or vice versa).',
      },
    ],
    mistakesToAvoid: [
      'Pushing your pawn ahead of your King—letting the defender sit in front of the pawn and hold opposition.',
      'Forgetting stalemate once your pawn promotes to a Queen (always give the cornered King at least one legal square until checkmate!).',
    ],
  },
  {
    id: 'rule_of_square',
    number: '03',
    shortTitle: 'Pawn Races',
    title: 'The Rule of the Square & Pawn Races',
    conceptSubtitle: 'Calculate pawn promotion races in two seconds flat',
    orientation: 'w',
    fen: '7k/8/8/p7/8/8/5K2/8 w - - 0 1',
    coreIdea:
      'Stop counting squares one by one in pawn races! Imagine a geometric square extending from the passed pawn to its promotion rank (here a5–a1–e1–e5). If the defending King can step inside that square on its turn, it catches the pawn.',
    whyItMatters:
      'Calculating pawn races accurately decides whether to trade pieces into a King-and-pawn endgame or keep pieces on the board to stop enemy passers.',
    tryItPrompt: 'Can White’s King catch the a5 pawn? Step inside the e5–e1–a1 square with Ke3!',
    acceptedTryMoves: ['Ke3', 'Ke2'],
    trySuccessText: 'Caught inside the square! Even though the pawn starts far ahead on a5, Ke3 enters the e-file edge of the square in time.',
    introArrows: [
      { from: 'a5', to: 'e5', color: '#f59e0b' },
      { from: 'e5', to: 'e1', color: '#f59e0b' },
      { from: 'f2', to: 'e3', color: '#10b981' },
    ],
    introHighlights: ['e5', 'e4', 'e3', 'e2', 'e1', 'a1'],
    steps: [
      {
        moveSan: 'Ke3',
        title: 'Step Into the Square',
        commentary: 'Black’s a5 pawn needs 4 moves to queen (a4–a3–a2–a1). The square’s right border is the e-file—so stepping to e3 catches it!',
        arrows: [{ from: 'f2', to: 'e3', color: '#10b981' }],
        highlightSquares: ['e3', 'e4', 'd4', 'a1'],
      },
      {
        moveSan: 'a4',
        title: 'The Square Shrinks by 1 Each Push',
        commentary: 'Now Black’s pawn is on a4 (3 moves from a1), so the new square shrinks to a4–d4–d1–a1.',
        highlightSquares: ['d4', 'd3', 'd2', 'd1'],
      },
      {
        moveSan: 'Kd3',
        title: 'Stay Inside the Shrinking Square',
        commentary: 'Kd3 enters the d-file edge cleanly. Never chase blindly behind the pawn—intercept diagonally toward its path.',
        arrows: [{ from: 'e3', to: 'd3', color: '#10b981' }],
        highlightSquares: ['d3'],
      },
      {
        moveSan: 'a3',
        title: 'One Square Closer',
        commentary: 'Black pushes to a3; the square is now a3–c3–c1–a1.',
        highlightSquares: ['c3', 'c2', 'c1'],
      },
      {
        moveSan: 'Kc2',
        title: 'Target Captured Soon',
        commentary: 'Kc2 steps straight onto the c-file edge; after 3... a2 White calmly plays Kb2 (or Ka1) and wins the pawn next move.',
        arrows: [{ from: 'd3', to: 'c2', color: '#10b981' }],
        highlightSquares: ['c2', 'b2', 'a2'],
      },
      {
        moveSan: 'a2',
        title: 'Final Attempt',
        commentary: 'Even reaching the 7th rank is too late once the King entered the square cleanly.',
        highlightSquares: ['a2'],
      },
      {
        moveSan: 'Kb2',
        title: 'Pawn Stopped Cold',
        commentary: 'Notice the geometric lesson: remember that an unmoved pawn on the 2nd/7th rank can jump TWO squares first, shrinking its square immediately!',
        arrows: [{ from: 'c2', to: 'b2', color: '#10b981' }],
        highlightSquares: ['b2', 'a2'],
      },
    ],
    hintsAndTips: [
      {
        headline: 'Watch the 2-square opening pawn jump exception!',
        detail: 'If an enemy pawn hasn’t moved from its starting 2nd/7th rank, draw the square as if it starts on the 3rd/6th rank because of its first double jump.',
      },
      {
        headline: 'Push your Outside Passed Pawn as a Decoy',
        detail: 'An edge passed pawn (a- or h-file) drags the enemy King far away—leaving the rest of your board wide open for your King to eat their pawns.',
      },
      {
        headline: 'Look for Pawn Breakthroughs when pawns are locked 3 vs 3',
        detail: 'Even with equal pawns, sacrificing 1 or 2 pawns at the tip (e.g., g6/f6/h6 motifs) can break open a path for the surviving pawn to queen unstoppably.',
      },
      {
        headline: 'Protected Passed Pawns freeze the defending King',
        detail: 'A passed pawn defended by another pawn forces the enemy King to stay near it forever—meaning your King walks away to conquer the opposite wing.',
      },
    ],
    mistakesToAvoid: [
      'Moving your King straight toward a1 instead of moving diagonally toward the pawn—giving up tempo unnecessarily.',
      'Checking or pushing pawns in a race without checking whether promotion happens with check!',
    ],
  },
  {
    id: 'rooks_lucena',
    number: '04',
    shortTitle: 'Rook Mastery',
    title: 'Rook Endgames & Building the Bridge',
    conceptSubtitle: 'Tarrasch’s Rule, cutting off the King, and the Lucena Bridge',
    orientation: 'w',
    fen: '1K1k4/1P6/8/8/8/8/4R3/2r5 w - - 0 1',
    coreIdea:
      'Rook endgames make up over half of all tournament endgames. Master three golden pillars: (1) Place rooks BEHIND passed pawns, (2) Cut off the defending King horizontally or vertically, and (3) Use the Lucena Bridge—lifting your Rook to the 4th rank to shield your King from perpetual checks.',
    whyItMatters:
      'Without knowing the Lucena Bridge, players endlessly dance their King around a 7th-rank pawn while the opponent checks forever until a 50-move draw.',
    tryItPrompt: 'White’s pawn is on b7, King stuck in front on b8! Drive Black’s King back first with Rd2+!',
    acceptedTryMoves: ['Rd2+'],
    trySuccessText: 'Yes! Driving Black’s King off the d-file makes room for your King to step out AND prepares Rd4 to build the Lucena Bridge.',
    introArrows: [
      { from: 'e2', to: 'd2', color: '#10b981' },
      { from: 'd2', to: 'd4', color: '#0ea5e9' },
    ],
    introHighlights: ['d2', 'd4', 'c7', 'b4'],
    steps: [
      {
        moveSan: 'Rd2+',
        title: '1. Push the Enemy King Away',
        commentary: 'Before moving your King from b8, give check on d2 so Black’s King gets cut off onto the c/e-files.',
        arrows: [{ from: 'e2', to: 'd2', color: '#10b981' }],
        highlightSquares: ['d2', 'd8'],
      },
      {
        moveSan: 'Ke7',
        title: 'King Driven Back',
        commentary: 'Black has no choice—leaving the d-file opens the path for White’s King to escape from in front of the b7 pawn.',
        highlightSquares: ['e7'],
      },
      {
        moveSan: 'Rd4!',
        title: '2. Lift Rook to the 4th Rank (The Bridge!)',
        commentary: 'This is the magic move! White lifts the Rook to the 4th rank so it will later step onto b4 and block Black’s vertical checks.',
        arrows: [{ from: 'd2', to: 'd4', color: '#0ea5e9' }],
        highlightSquares: ['d4', 'b4'],
      },
      {
        moveSan: 'Rb1',
        title: 'Black Guards b8',
        commentary: 'Black threatens to take the pawn or wait for White’s King to step out.',
        highlightSquares: ['b1'],
      },
      {
        moveSan: 'Kc7',
        title: '3. Emerge With the King',
        commentary: 'White steps toward the Rook shield—zigzagging down the c- and b-files toward the 4th rank.',
        arrows: [{ from: 'b8', to: 'c7', color: '#10b981' }],
        highlightSquares: ['c7'],
      },
      {
        moveSan: 'Rc1+',
        title: 'Harassing Checks Begin',
        commentary: 'Black tries vertical checks along the c-file—normally fatal if you had kept your rook on d2!',
        highlightSquares: ['c1'],
      },
      {
        moveSan: 'Kb6',
        title: 'March Closer to d4/b4',
        commentary: 'White walks steadily toward the 4th-rank umbrella.',
        arrows: [{ from: 'c7', to: 'b6', color: '#10b981' }],
      },
      {
        moveSan: 'Rb1+',
        title: 'Check on the b-File',
        commentary: 'One more check to test White’s patience.',
      },
      {
        moveSan: 'Kc6',
        title: 'Step Toward the Bridge',
        commentary: 'Avoid a5/a6 traps; step to c6 or a6 only when you stay close to your b4 bridge square.',
      },
      {
        moveSan: 'Rc1+',
        title: 'Final Harassment',
        commentary: 'Watch how White resolves the checks permanently in two moves.',
      },
      {
        moveSan: 'Kb5',
        title: 'Reach the 5th Rank',
        commentary: 'White’s King arrives on the 5th rank. Now the Rook is ready to slam the door.',
        arrows: [{ from: 'c6', to: 'b5', color: '#10b981' }],
        highlightSquares: ['b5', 'b4'],
      },
      {
        moveSan: 'Rb1+',
        title: 'Last Check Before Promotion',
        commentary: 'Black fires one final check along the b-file...',
      },
      {
        moveSan: 'Rb4!',
        title: '4. Bridge Built—Promotion Guaranteed!',
        commentary: 'Rb4 blocks the check, defends b5, and clears b8=Q next move! Lucena conquered.',
        arrows: [{ from: 'd4', to: 'b4', color: '#10b981' }],
        highlightSquares: ['b4', 'b7', 'b8'],
      },
    ],
    hintsAndTips: [
      {
        headline: 'Tarrasch’s Law: Rooks belong BEHIND passed pawns',
        detail: 'Behind YOUR passed pawn, the rook gains scope as the pawn marches. Behind ENEMY passed pawns, the rook safely slows them down from afar.',
      },
      {
        headline: 'Always prefer an Active Rook over 1 extra pawn',
        detail: 'A passive rook glued to defending a backward pawn (like a2 or g2) loses to a weaker opponent with an invading rook on the 7th rank!',
      },
      {
        headline: 'Cutting off the Enemy King wins cleanly',
        detail: 'Even 1 extra rank or file separating the enemy King from your passed pawn (like Rd4 cutting Black off) saves dozens of tempos.',
      },
      {
        headline: 'Check from AT LEAST 3 squares away (Checking Distance)',
        detail: 'When harassing an advancing King with your rook, stand far away so the King cannot step forward and attack your rook at the same time.',
      },
    ],
    mistakesToAvoid: [
      'Moving your King out in front of a 7th-rank pawn WITHOUT checking whether you can build the 4th-rank bridge.',
      'Putting your rook IN FRONT of your own passed pawn—it turns the rook into a self-imposed prison guard.',
    ],
  },
  {
    id: 'minor_pieces_conversion',
    number: '05',
    shortTitle: 'Minor Pieces',
    title: 'Knights, Bishops & Advantage Conversion',
    conceptSubtitle: 'Outposts, good vs. bad bishops, and simplifying cleanly',
    orientation: 'w',
    fen: '3b2k1/pp3p2/2p1p1p1/3pP1P1/3P1P2/2N5/PP4K1/8 w - - 0 1',
    coreIdea:
      'Bishops rule open boards with pawns on BOTH sides of the board, whereas Knights shine in closed centers and single-wing endgames where enemy pawns sit on the SAME color as their Bishop—turning that Bishop into a "tall pawn" while the Knight hops onto permanent outposts.',
    whyItMatters:
      'Recognizing whether you hold the Good Minor Piece tells you immediately whether to keep pieces on (exploit your Knight outpost) or trade down into a winning pawn ending.',
    tryItPrompt: 'Black’s pawns on d5, e6, c6 block their own dark-squared Bishop. Reroute your Knight toward c5 via Na4!',
    acceptedTryMoves: ['Na4', 'Kf2', 'Kf3'],
    trySuccessText: 'Great endgame planning! Whether hopping Na4–c5 or centralizing Kf2–e3, White exploits the fixed dark-square holes.',
    introArrows: [
      { from: 'c3', to: 'a4', color: '#10b981' },
      { from: 'a4', to: 'c5', color: '#10b981' },
    ],
    introHighlights: ['c5', 'd5', 'e6', 'c6'],
    steps: [
      {
        moveSan: 'Na4',
        title: 'Spot the Weak Color Complex',
        commentary: 'Look at Black’s d5, e6, c6, g6 pawns—all fixed on LIGHT/DARK color! Notice c6/d5 lock Black’s d8 Bishop onto passive dark squares while c5 becomes a monster outpost.',
        arrows: [{ from: 'c3', to: 'a4', color: '#10b981' }],
        highlightSquares: ['c5', 'a4'],
      },
      {
        moveSan: 'Kf8',
        title: 'Defender Hopes to Hold',
        commentary: 'Black steps toward the center, but the Bishop on d8 has zero open diagonals to threaten anything.',
        highlightSquares: ['d8'],
      },
      {
        moveSan: 'Nc5',
        title: 'Plant the Knight on an Outpost',
        commentary: 'From c5, White’s Knight attacks b7 AND e6 simultaneously, paralyzing Black’s defense.',
        arrows: [
          { from: 'a4', to: 'c5', color: '#10b981' },
          { from: 'c5', to: 'b7', color: '#f59e0b' },
          { from: 'c5', to: 'e6', color: '#f59e0b' },
        ],
        highlightSquares: ['c5', 'b7', 'e6'],
      },
      {
        moveSan: 'b6',
        title: 'Forced Structural Concession',
        commentary: 'To save b7, Black must kick the Knight—creating an even weaker backward pawn on c6!',
        highlightSquares: ['c6', 'b6'],
      },
      {
        moveSan: 'Nb7',
        title: 'Relentless Pressure Wins Material',
        commentary: 'Now Black’s Bishop is chased again and c6/d6 holes crack open for White’s King to walk right into the queenside.',
        arrows: [{ from: 'c5', to: 'b7', color: '#10b981' }],
        highlightSquares: ['b7', 'c6'],
      },
    ],
    hintsAndTips: [
      {
        headline: 'When AHEAD in material: Trade PIECES, keep PAWNS',
        detail: 'Every piece swap shrinks opponent counterplay while your extra pawn becomes a future Queen. Don’t swap away your last pawns!',
      },
      {
        headline: 'When DOWN material: Trade PAWNS, keep PIECES',
        detail: 'Eliminating pawns lowers your opponent’s winning chances because fewer pawns can promote. With zero pawns left, even Rook vs Rook+Minor Piece is often a draw!',
      },
      {
        headline: 'Bad Bishop rule: Put pawns on the OPPOSITE color of your bishop',
        detail: 'If your bishop is light-squared, fix pawns on dark squares so the bishop glides freely between them.',
      },
      {
        headline: 'Know Opposite-Colored Bishops',
        detail: 'Being 1 or even 2 pawns down with opposite-colored bishops is often a rock-solid draw if your King blockades on your bishop’s color.',
      },
      {
        headline: 'Do Not Hurry! ("Non-hurry" principle)',
        detail: 'In quiet superior endgames, improve your King and pieces to their best squares BEFORE resolving pawn tension.',
      },
    ],
    mistakesToAvoid: [
      'Trading your active piece for a passive "bad bishop" just because trades seem safe.',
      'Releasing tension prematurely with a careless pawn push before verifying the resulting pawn endgame wins.',
    ],
  },
  {
    id: 'defense_fortresses',
    number: '06',
    shortTitle: 'Defense & Rules',
    title: 'Defensive Mastery, Philidor & Fortresses',
    conceptSubtitle: 'How to save worse or down-pawn endgames against any opposition',
    orientation: 'b',
    fen: '4k3/8/4P3/4K3/8/8/7r/R7 b - - 0 1',
    coreIdea:
      'Great endgame players don’t just convert winning games—they turn lost positions into saves! Using the Philidor 3rd-Rank Defense, fortress blockades, perpetual checks, and stalemate traps, you can frustrate even Grandmaster attackers.',
    whyItMatters:
      'Endgame World Level 8 tests pure defensive technique where holding a Draw earns full victory! Knowing how to keep attackers out saves huge rating points.',
    tryItPrompt: 'Black is down a pawn in a Rook endgame. Hold the 6th rank (White’s 3rd rank from Black’s view!) with Rh6!',
    acceptedTryMoves: ['Rh6'],
    trySuccessText: 'Textbook Philidor! Leaving your rook on the 6th rank blocks White’s King from ever crossing in front of the pawn.',
    introArrows: [
      { from: 'h2', to: 'h6', color: '#0ea5e9' },
      { from: 'h6', to: 'e6', color: '#f59e0b' },
    ],
    introHighlights: ['h6', 'd6', 'f6', 'e8'],
    steps: [
      {
        moveSan: 'Rh6',
        title: '1. Guard Your 3rd Rank (h6–a6)',
        commentary: 'Rule #1 of the Philidor Defense: Keep Black’s King directly in front of the pawn (e8) and put your Rook along the 6th rank so White’s King CANNOT cross.',
        arrows: [{ from: 'h2', to: 'h6', color: '#0ea5e9' }],
        highlightSquares: ['d6', 'e6', 'f6', 'h6'],
      },
      {
        moveSan: 'e7',
        title: 'White Tries Pushing the Pawn',
        commentary: 'Since White’s King cannot step to d6 or f6, White pushes the pawn to e7—which gives up the shelter square in front of the pawn!',
        highlightSquares: ['e7'],
      },
      {
        moveSan: 'Rh1!',
        title: '2. Drop Instantly to the Back Rank!',
        commentary: 'The moment the pawn advances to the 6th/7th rank, swing your Rook ALL the way behind White’s King (h1)!',
        arrows: [{ from: 'h6', to: 'h1', color: '#10b981' }],
        highlightSquares: ['h1', 'e1'],
      },
      {
        moveSan: 'Ke6',
        title: 'White Threatens Mate Ideas',
        commentary: 'White steps up trying to shelter on f7/f8, but now White’s King has NO pawn umbrella from behind.',
        highlightSquares: ['e6'],
      },
      {
        moveSan: 'Re1+',
        title: '3. Perpetual Check From Afar',
        commentary: 'Keep your Rook at long distance (3+ ranks away from White’s King) so White can never attack both your Rook and maintain shelter.',
        arrows: [{ from: 'h1', to: 'e1', color: '#10b981' }],
        highlightSquares: ['e1', 'e6'],
      },
      {
        moveSan: 'Kf6',
        title: 'King Tries Escaping',
        commentary: 'White shifts to f6 hoping to get closer to the rook...',
      },
      {
        moveSan: 'Rf1+',
        title: 'Endless Checks = Easy Fortress Draw!',
        commentary: 'White has zero escape from perpetual vertical checks along the e/f/g files (and returning to e8 blocks the pawn). Position completely drawn!',
        arrows: [{ from: 'e1', to: 'f1', color: '#10b981' }],
        highlightSquares: ['f1', 'f6', 'e8'],
      },
    ],
    hintsAndTips: [
      {
        headline: 'Philidor Recipe: 3rd rank first -> Back rank once pawn pushes',
        detail: 'Stay passive ONLY along the 3rd rank until the enemy pawn advances beside their King; the instant it pushes, swing behind them for endless vertical checks!',
      },
      {
        headline: 'Defend WITH activity, not passivity',
        detail: 'In inferior rook or piece endings, trade pawns where possible and activate your remaining pieces toward enemy weaknesses rather than guarding a single pawn.',
      },
      {
        headline: 'Use Perpetual Check & Stalemate as shields',
        detail: 'When losing material, always inspect if your King has zero legal moves—a desperate Rook or Queen sacrifice can force instant stalemate!',
      },
      {
        headline: 'Build a Fortress around blocked pawns',
        detail: 'If your Rook + Bishop or Minor Piece + Pawns can lock all entry files so enemy pieces have no breakthrough square, material advantage stops mattering.',
      },
    ],
    mistakesToAvoid: [
      'Giving early pointless checks while White’s King still has a pawn shelter on e6!',
      'Stepping your defending King away from the pawn’s promotion square (let the enemy King sneak onto e7/d7!).',
    ],
  },
];

const COMPENDIUM_TIPS: CompendiumTip[] = [
  {
    id: 'tip_1',
    category: 'King & Pawn',
    title: 'Your King is a 4-point fighting piece',
    hint: 'Walk your King to the center as soon as Queens leave the board.',
    why: 'Central Kings support breakthroughs and raid enemy pawns simultaneously.',
  },
  {
    id: 'tip_2',
    category: 'King & Pawn',
    title: 'Lead with King, follow with passed pawn',
    hint: 'In King+Pawn vs King, keep your King ahead of your pawn.',
    why: 'Pushing a pawn ahead of its King surrenders opposition and turns wins into draws.',
  },
  {
    id: 'tip_3',
    category: 'King & Pawn',
    title: 'Hold Direct Opposition to force a path',
    hint: 'Face the enemy King with one empty square between—making THEM move.',
    why: 'Whoever steps aside first lets the opponent shoulder past onto key squares.',
  },
  {
    id: 'tip_4',
    category: 'King & Pawn',
    title: 'Beware a- and h-file Rook Pawns',
    hint: 'If the defender reaches the promotion corner ahead of a flank pawn, it is drawn.',
    why: 'Stalemate traps allow zero way to kick a defending King out of the corner.',
  },
  {
    id: 'tip_5',
    category: 'King & Pawn',
    title: 'Use the Rule of the Square instantly',
    hint: 'Draw a diagonal from the enemy pawn to rank 8/1 and check if your King steps inside.',
    why: 'Saves critical calculation time during complicated pawn races.',
  },
  {
    id: 'tip_6',
    category: 'King & Pawn',
    title: 'Triangulate to lose one tempo',
    hint: 'Walk your King in a 3-square loop when the defender has only 2 safe squares.',
    why: 'Returns to the exact same position with your opponent cursed by Zugzwang.',
  },
  {
    id: 'tip_7',
    category: 'King & Pawn',
    title: 'Create an Outside Passed Pawn decoy',
    hint: 'Trade or push edge pawns far from the main action.',
    why: 'Draws the enemy King away so your King feasts on the opposite side.',
  },
  {
    id: 'tip_8',
    category: 'Rooks',
    title: 'Rooks belong BEHIND passed pawns',
    hint: 'Place your rook behind your passer to push it, or behind enemy passers to freeze them.',
    why: 'Your rook gains squares every time the pawn steps forward.',
  },
  {
    id: 'tip_9',
    category: 'Rooks',
    title: 'Never glue a rook to passive pawn defense',
    hint: 'Sacrifice a weak pawn if it lets your rook invade the 7th/2nd rank.',
    why: 'Rook activity frequently outweighs a single material pawn.',
  },
  {
    id: 'tip_10',
    category: 'Rooks',
    title: 'Cut off the defending King along a file',
    hint: 'Place your rook between your passed pawn and the enemy King.',
    why: 'Even a 1-file cutoff buys multiple tempos while you walk your King up.',
  },
  {
    id: 'tip_11',
    category: 'Rooks',
    title: 'Build the Lucena 4th-rank Bridge',
    hint: 'With your King stuck on the 8th/1st rank in front of a 7th-rank pawn, lift your Rook to the 4th rank first.',
    why: 'Your rook blocks vertical checks from behind when your King steps out.',
  },
  {
    id: 'tip_12',
    category: 'Rooks',
    title: 'Philidor: Cut off 3rd rank -> Swing behind',
    hint: 'Hold the 3rd rank with your Rook until their pawn advances, then drop behind to check forever.',
    why: 'Without a pawn shield in front, the enemy King cannot avoid perpetual check.',
  },
  {
    id: 'tip_13',
    category: 'Rooks',
    title: 'Maintain Checking Distance (3+ squares)',
    hint: 'Deliver rook checks from afar rather than 1–2 squares from the enemy King.',
    why: 'Prevents the King from simultaneously shielding and attacking your rook.',
  },
  {
    id: 'tip_14',
    category: 'Minor Pieces',
    title: 'Put pawns on the opposite color of your Bishop',
    hint: 'Keep pawns off your Bishop’s diagonal so it never becomes blocked.',
    why: 'Good Bishops control both wings; bad Bishops are cramped by their own pawns.',
  },
  {
    id: 'tip_15',
    category: 'Minor Pieces',
    title: 'Plant Knights on unassailable outposts',
    hint: 'Look for forward squares (4th–6th rank) that no enemy pawn can ever kick away.',
    why: 'Knights on the 5th/6th rank restrict Kings and hit pawns on multiple flanks.',
  },
  {
    id: 'tip_16',
    category: 'Minor Pieces',
    title: 'Trade PIECES when up, PAWNS when down',
    hint: 'Ahead a pawn/piece: swap heavy pieces off. Down material: eliminate pawns!',
    why: 'Without pawns left to promote, attackers often lack mating force.',
  },
  {
    id: 'tip_17',
    category: 'Minor Pieces',
    title: 'Respect Opposite-Colored Bishops',
    hint: 'Defending 1–2 pawns down? Swap Rooks into an opposite-colored bishop ending.',
    why: 'A blockade on squares of one color can neutralize two extra connected pawns.',
  },
  {
    id: 'tip_18',
    category: 'Defense & Calculation',
    title: 'Always verify Pawn Ending transitions first',
    hint: 'Before trading the last pair of Rooks or Minor Pieces, calculate the pawn race to the end!',
    why: 'Rook/Bishop endings cannot be undone once simplified into a lost pawn race.',
  },
  {
    id: 'tip_19',
    category: 'Defense & Calculation',
    title: 'Don’t rush ("Do Not Hurry" principle)',
    hint: 'Improve King, Rook, and weak pawns before unleashing irreversible pawn breaks.',
    why: 'Patience strips defenders of counterplay and maximizes Zugzwang pressure.',
  },
  {
    id: 'tip_20',
    category: 'Defense & Calculation',
    title: 'Look for Stalemate & Fortress tricks when behind',
    hint: 'Look for desperado piece sacrifices or sealed blockades whenever losing material.',
    why: 'A single fortress or stalemate turns 0 points into an unforgettable save.',
  },
];

export const EndgameWorldTutorialModal: React.FC<EndgameWorldTutorialModalProps> = ({
  open,
  isUnlockCelebration = false,
  user,
  starRules,
  onClose,
  onStartEndgameWorld,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const prefs = user?.preferences || DEFAULT_PREFERENCES;

  const [chapterIdx, setChapterIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [viewMode, setViewMode] = useState<'chapters' | 'vault'>('chapters');
  const [vaultFilter, setVaultFilter] = useState<'All' | CompendiumTip['category']>('All');
  const [vaultSearch, setVaultSearch] = useState('');
  const [dontShowAgain, setDontShowAgain] = useState(true);

  // Try-It interactive board state
  const [customFen, setCustomFen] = useState<string | null>(null);
  const [tryFeedback, setTryFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastBoardMove, setLastBoardMove] = useState<{ from: string; to: string } | null>(null);

  const chapter = TUTORIAL_CHAPTERS[chapterIdx] || TUTORIAL_CHAPTERS[0];

  // Recompute displayed FEN + commentary from stepIdx (or customFen if user played an interactive try move)
  const boardState = useMemo(() => {
    const chess = new Chess(chapter.fen);
    let lastMove: { from: string; to: string } | null = null;
    let tracked: LastMovedPieces = EMPTY_LAST_MOVED_PIECES;
    const bounded = Math.min(stepIdx, chapter.steps.length);
    for (let i = 0; i < bounded; i++) {
      const m = chess.move(chapter.steps[i].moveSan);
      if (m) {
        lastMove = { from: m.from, to: m.to };
        tracked = syncLastMovedWithPosition(
          chess,
          applyMoveToLastMovedPieces(tracked, {
            color: m.color,
            from: m.from,
            to: m.to,
            flags: m.flags,
          })
        );
      }
    }
    const currentStep = bounded > 0 ? chapter.steps[bounded - 1] : null;
    return {
      fen: customFen || chess.fen(),
      lastMove: customFen ? lastBoardMove : lastMove,
      lastMovedPieces: customFen ? undefined : tracked,
      arrows: customFen ? [] : currentStep?.arrows || chapter.introArrows,
      highlights: customFen ? [] : currentStep?.highlightSquares || chapter.introHighlights,
      stepTitle: currentStep?.title || 'Starting Concept Position',
      commentary: currentStep?.commentary || chapter.tryItPrompt,
    };
  }, [chapter, stepIdx, customFen, lastBoardMove]);

  useEffect(() => {
    if (!open) {
      setAutoPlay(false);
      return;
    }
  }, [open]);

  // Auto-advance guided demo when autoPlay is active
  useEffect(() => {
    if (!autoPlay || !open) return;
    if (stepIdx >= chapter.steps.length) {
      setAutoPlay(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setCustomFen(null);
      setTryFeedback(null);
      setStepIdx((prev) => Math.min(chapter.steps.length, prev + 1));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [autoPlay, open, stepIdx, chapter.steps.length]);

  const selectChapter = (nextIdx: number) => {
    setAutoPlay(false);
    setChapterIdx(nextIdx);
    setStepIdx(0);
    setCustomFen(null);
    setTryFeedback(null);
    setLastBoardMove(null);
    setViewMode('chapters');
  };

  const resetBoardDemo = () => {
    setAutoPlay(false);
    setStepIdx(0);
    setCustomFen(null);
    setTryFeedback(null);
    setLastBoardMove(null);
  };

  const handleInteractiveMove = (from: string, to: string, promotion?: string): boolean => {
    setAutoPlay(false);
    const activeFen = customFen || boardState.fen;
    const chess = new Chess(activeFen);
    const move = chess.move({ from: from as Square, to: to as Square, promotion: promotion || 'q' });
    if (!move) {
      setTryFeedback({
        ok: false,
        text: 'That move is not legal here. Follow standard chess rules or reset the diagram to retry.',
      });
      return false;
    }

    setCustomFen(chess.fen());
    setLastBoardMove({ from: move.from, to: move.to });

    const norm = (s: string) => s.replace(/[+#!?]+$/g, '');
    const isPrincipleMove =
      stepIdx === 0 && chapter.acceptedTryMoves.some((acc) => norm(acc) === norm(move.san));

    if (isPrincipleMove) {
      setTryFeedback({ ok: true, text: `${move.san} — ${chapter.trySuccessText}` });
    } else if (stepIdx === 0) {
      setTryFeedback({
        ok: false,
        text: `You played ${move.san}. Legal move! Now test the key idea (${chapter.acceptedTryMoves.join(' / ')}) or click Next Step to watch the guided demonstration.`,
      });
    } else {
      setTryFeedback({
        ok: true,
        text: `Free exploration: ${move.san} played. Keep testing variations or click Reset Board to replay the guided steps.`,
      });
    }
    return true;
  };

  const filteredTips = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    return COMPENDIUM_TIPS.filter((tip) => {
      if (vaultFilter !== 'All' && tip.category !== vaultFilter) return false;
      if (!q) return true;
      return (
        tip.title.toLowerCase().includes(q) ||
        tip.hint.toLowerCase().includes(q) ||
        tip.why.toLowerCase().includes(q)
      );
    });
  }, [vaultFilter, vaultSearch]);

  if (!open) return null;

  const rulesSummary = starRules || {
    twoStarMaxHints: 1,
    threeStarMaxHints: 0,
    twoStarMinAccuracy: 65,
    threeStarMinAccuracy: 85,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-2.5 backdrop-blur-md sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="endgame-tutorial-title"
    >
      <div
        className={`relative flex max-h-[94dvh] w-full max-w-6xl flex-col overflow-hidden border shadow-2xl ${
          isCartoon ? 'rounded-3xl' : 'rounded-2xl'
        } border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100`}
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <span>{isUnlockCelebration ? 'Endgame World Unlocked' : 'Endgame Masterclass'}</span>
              <span aria-hidden="true">·</span>
              <span>6 Interactive Concepts</span>
              <span aria-hidden="true">·</span>
              <span>44+ Hints &amp; Tactical Rules</span>
            </div>
            <h2
              id="endgame-tutorial-title"
              className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl"
            >
              The Complete Guide to Chess Endgames
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setViewMode('chapters')}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewMode === 'chapters'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                Interactive Lessons (6)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setViewMode('vault');
                }}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewMode === 'vault'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                20 Golden Rules Vault
              </button>
            </div>

            <button
              type="button"
              onClick={() => onClose(dontShowAgain)}
              aria-label="Close Endgame Tutorial"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {viewMode === 'chapters' ? (
            <div className="space-y-5">
              {/* Chapter Tabs Bar */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {TUTORIAL_CHAPTERS.map((ch, idx) => {
                  const active = idx === chapterIdx;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => selectChapter(idx)}
                      className={`min-h-[42px] shrink-0 rounded-xl border px-3.5 py-2 text-left text-xs font-bold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-cyan-500 bg-cyan-600 text-white shadow-sm dark:border-cyan-400 dark:bg-cyan-500 dark:text-slate-950'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="tabular-nums opacity-75">{ch.number}. </span>
                      <span>{ch.shortTitle}</span>
                    </button>
                  );
                })}
              </div>

              {/* Two-Zone Interactive Masterclass Split */}
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                {/* Left Zone: Interactive Board + Step Controls */}
                <div className="space-y-4 lg:col-span-5">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="mb-2.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span>Interactive Board · Move pieces to test</span>
                      <span className="tabular-nums">
                        Step {Math.min(stepIdx, chapter.steps.length)} / {chapter.steps.length}
                      </span>
                    </div>

                    <div className="mx-auto w-full max-w-[380px]">
                      <ChessBoard
                        fen={boardState.fen}
                        orientation={chapter.orientation}
                        interactive={true}
                        onMove={handleInteractiveMove}
                        preferences={prefs}
                        lastMove={boardState.lastMove}
                        lastMovedPieces={boardState.lastMovedPieces}
                        highlightSquares={boardState.highlights}
                        recommendedArrows={boardState.arrows}
                      />
                    </div>

                    {/* Playback Toolbar */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAutoPlay(false);
                            setCustomFen(null);
                            setTryFeedback(null);
                            setStepIdx((prev) => Math.max(0, prev - 1));
                          }}
                          disabled={stepIdx === 0 && !customFen}
                          className="flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          <span>Prev</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (stepIdx >= chapter.steps.length) {
                              setCustomFen(null);
                              setTryFeedback(null);
                              setStepIdx(0);
                              setAutoPlay(true);
                            } else {
                              setAutoPlay((p) => !p);
                            }
                          }}
                          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
                        >
                          {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                          <span>{autoPlay ? 'Pause' : 'Play Demo'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAutoPlay(false);
                            setCustomFen(null);
                            setTryFeedback(null);
                            setStepIdx((prev) => Math.min(chapter.steps.length, prev + 1));
                          }}
                          disabled={stepIdx >= chapter.steps.length}
                          className="flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <span>Next</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={resetBoardDemo}
                        className="flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset</span>
                      </button>
                    </div>

                    {/* Step Commentary / Move Feedback */}
                    <div className="mt-3 rounded-xl bg-white p-3.5 text-xs leading-relaxed text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                      <p className="font-bold text-slate-900 dark:text-white">{boardState.stepTitle}</p>
                      <p className="mt-1">{boardState.commentary}</p>
                      {tryFeedback && (
                        <div
                          className={`mt-2.5 flex items-start gap-2 rounded-lg p-2.5 text-xs font-semibold ${
                            tryFeedback.ok
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                          }`}
                        >
                          {tryFeedback.ok ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                          ) : (
                            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
                          )}
                          <span>{tryFeedback.text}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Campaign Goal & Star Rubric Summary */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                    <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                      <span>Endgame World Structure</span>
                      <span className="tabular-nums text-amber-600 dark:text-amber-400">10 Levels · 30 Stars</span>
                    </div>
                    <p className="mt-1.5 text-slate-600 dark:text-slate-300">
                      Battle live AI opponents across 5 difficulty ranks: Beginner, Intermediate, Expert, Master, and Grandmaster.
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200 pt-3 text-center dark:border-slate-800">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">1 Star</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Win or Hold Draw</p>
                      </div>
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">2 Stars</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {rulesSummary.twoStarMinAccuracy}%+ Acc · ≤{rulesSummary.twoStarMaxHints} Hint
                        </p>
                      </div>
                      <div>
                        <p className="font-bold text-amber-600 dark:text-amber-400">3 Stars</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {rulesSummary.threeStarMinAccuracy}%+ Acc · {rulesSummary.threeStarMaxHints} Hints
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Zone: Rich Concept Deck, Hints, Tips & Mistakes */}
                <div className="space-y-5 lg:col-span-7">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Chapter {chapter.number} of 06</span>
                      <span aria-hidden="true">·</span>
                      <span>{chapter.conceptSubtitle}</span>
                    </div>
                    <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                      {chapter.title}
                    </h3>
                  </div>

                  {/* Core Concept & Why It Matters */}
                  <div className="space-y-3 border-b border-slate-200 pb-5 dark:border-slate-800">
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                      {chapter.coreIdea}
                    </p>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      <strong className="font-bold text-slate-900 dark:text-white">Why it decides games: </strong>
                      {chapter.whyItMatters}
                    </p>
                  </div>

                  {/* Try-It Interactive Callout */}
                  <div className="flex items-start gap-3 rounded-2xl bg-cyan-50 p-4 text-xs text-cyan-950 dark:bg-cyan-950/30 dark:text-cyan-100">
                    <Target className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
                    <div>
                      <p className="font-bold">Hands-On Board Drill</p>
                      <p className="mt-0.5 leading-relaxed">{chapter.tryItPrompt}</p>
                    </div>
                  </div>

                  {/* Practical Hints & Tips List */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                        <Lightbulb className="h-4 w-4 text-amber-500" />
                        <span>Essential Hints &amp; Strategic Tips ({chapter.hintsAndTips.length})</span>
                      </h4>
                      <button
                        type="button"
                        onClick={() => setViewMode('vault')}
                        className="text-xs font-bold text-cyan-600 hover:underline dark:text-cyan-400"
                      >
                        Browse all 20 golden rules →
                      </button>
                    </div>

                    <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-slate-50/70 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/40">
                      {chapter.hintsAndTips.map((item, i) => (
                        <div key={item.headline} className="p-3.5">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            <span className="mr-1.5 tabular-nums text-cyan-600 dark:text-cyan-400">
                              {i + 1}.
                            </span>
                            {item.headline}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {item.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Common Mistakes to Avoid */}
                  <div className="rounded-2xl bg-rose-50/80 p-4 dark:bg-rose-950/25">
                    <h4 className="flex items-center gap-2 text-xs font-extrabold text-rose-800 dark:text-rose-300">
                      <AlertTriangle className="h-4 w-4" />
                      <span>Common Mistakes to Avoid</span>
                    </h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-rose-900 dark:text-rose-100/90">
                      {chapter.mistakesToAvoid.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* 20 Golden Rules & Hints Compendium View */
            <div className="space-y-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    20 Golden Rules &amp; Tactical Endgame Hints
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Filter by endgame family or search any concept while preparing for your next rank.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    placeholder="Search hints (Lucena, opposition...)"
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', 'King & Pawn', 'Rooks', 'Minor Pieces', 'Defense & Calculation'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setVaultFilter(cat)}
                      className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                        vaultFilter === cat
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>

              {/* Tips Grid */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {filteredTips.map((tip, idx) => (
                  <div
                    key={tip.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <span>{tip.category}</span>
                      <span className="tabular-nums">Rule {idx + 1}</span>
                    </div>
                    <h4 className="mt-1 text-sm font-extrabold text-slate-900 dark:text-white">
                      {tip.title}
                    </h4>
                    <p className="mt-1.5 text-xs font-semibold text-cyan-700 dark:text-cyan-400">
                      Hint: {tip.hint}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {tip.why}
                    </p>
                  </div>
                ))}
              </div>

              {filteredTips.length === 0 && (
                <div className="rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No rules matched &ldquo;{vaultSearch}&rdquo;. Try clearing your search filter.
                </div>
              )}

              {/* Quick Legend for Winning vs Defensive Objectives */}
              <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
                <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Swords className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400" />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">Conversion Levels (1–7, 9–10): </span>
                    Use active King play, passed pawns, and piece coordination to force checkmate against the AI.
                  </div>
                </div>
                <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Shield className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">Defensive Mastery (Level 8): </span>
                    Hold a chess draw by repetition, stalemate, insufficient material, or the Fortress Draw claim!
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex flex-wrap items-center gap-4">
            {isUnlockCelebration ? (
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-cyan-600"
                />
                <span>Don&apos;t pop up automatically again</span>
              </label>
            ) : (
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Crown className="h-3.5 w-3.5 text-amber-500" />
                <span>Clear all 10 stages to earn the Endgame Grandmaster title</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'chapters' && (
              <>
                <button
                  type="button"
                  onClick={() => selectChapter(Math.max(0, chapterIdx - 1))}
                  disabled={chapterIdx === 0}
                  className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Previous Chapter
                </button>
                {chapterIdx < TUTORIAL_CHAPTERS.length - 1 && (
                  <button
                    type="button"
                    onClick={() => selectChapter(chapterIdx + 1)}
                    className="min-h-[42px] rounded-xl border border-cyan-500/40 bg-cyan-50 px-4 py-2 text-xs font-bold text-cyan-800 hover:bg-cyan-100 dark:bg-cyan-950/40 dark:text-cyan-200"
                  >
                    Next Chapter →
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => {
                onClose(dontShowAgain);
                onStartEndgameWorld?.();
              }}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-2 text-xs font-extrabold text-slate-950 shadow-md transition hover:opacity-95"
            >
              <Star className="h-4 w-4 fill-slate-950" />
              <span>{onStartEndgameWorld ? 'Enter Endgame World' : 'Got It, Let’s Play!'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
