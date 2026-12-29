import type {
  EndgameAiDifficulty,
  EndgameBriefing,
  EndgameDifficultyRank,
  EndgamePostGameNotes,
  EndgameStarRules,
} from '../chess/types.ts';

export const ENDGAME_WORLD_ID = 'world_endgame_world';

export const ENDGAME_DEFAULT_STAR_RULES: EndgameStarRules = {
  twoStarMaxHints: 1,
  threeStarMaxHints: 0,
  twoStarMinAccuracy: 65,
  threeStarMinAccuracy: 85,
};

export const ENDGAME_TITLE_ITEM = {
  id: 'title_endgame_grandmaster',
  type: 'title' as const,
  name: 'Endgame Grandmaster',
  description: 'Prestigious grandmaster title earned by conquering all 10 challenges of Endgame World.',
  rarity: 'legendary' as const,
  category: 'titles',
  iconOrImage: 'title_icon',
  pointsCost: 0,
  isPremium: false,
  unlockType: 'adventure' as const,
  unlockThreshold: 10,
  sortOrder: 14,
};

export interface EndgameSeedLevel {
  id: string;
  worldId: string;
  levelNumber: number;
  title: string;
  concept: string;
  difficultyRank: EndgameDifficultyRank;
  aiDifficulty: EndgameAiDifficulty;
  objectiveType: 'win' | 'defend';
  lore: string;
  learningObjective: string;
  fenStart: string;
  playerColor: 'w' | 'b';
  solutionMoves: string[];
  hints: string[];
  explanation: string;
  xpReward: number;
  pointsReward: number;
  unlockItemId: string | null;
  briefing: EndgameBriefing;
  postgame: EndgamePostGameNotes;
}

export const ENDGAME_LEVELS_SEED: EndgameSeedLevel[] = [
  // ── RANK 1: BEGINNER ───────────────────────────────────────────────────────
  {
    id: 'eg_l1_king_pawn',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 1,
    title: 'The Basic King and Pawn Endgame',
    concept: 'King Activity, Opposition & Promotion',
    difficultyRank: 'Beginner',
    aiDifficulty: 'beginner',
    objectiveType: 'win',
    lore: 'Grandmaster Endor greets you at the Gates of Simplicity. When almost every piece has vanished from the board, your King stops hiding and becomes a conquering warrior.',
    learningObjective: 'Lead with your King, seize opposition ahead of your d-pawn, escort it safely to d8, and deliver checkmate.',
    fenStart: '8/5k2/8/8/3PK3/8/8/8 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Kd5', 'Ke7', 'Ke5'],
    hints: [
      'Always march your King in front of your passed pawn before pushing the pawn forward.',
      'Try stepping to d5 or e5 to claim key squares and take direct opposition against Black’s King.',
      'Once your King reaches the 6th rank in front of your pawn, the pawn’s promotion to a Queen is unstoppable.',
    ],
    explanation: 'Leading with the King and taking direct opposition forces the defending King aside so your pawn can promote to a Queen and deliver checkmate.',
    xpReward: 60,
    pointsReward: 30,
    unlockItemId: null,
    briefing: {
      endgameType: 'King and Pawn vs. King Endgame',
      concepts: ['King activity', 'Direct opposition', 'Key squares', 'Queen + King checkmate'],
      goal: 'Escort your d-pawn to promotion without allowing stalemate, then checkmate the Black King.',
      commonMistakes: [
        'Pushing the pawn blindly ahead of your own King instead of advancing the King first.',
        'Allowing stalemate when cornering the defending King with your newly promoted Queen.',
      ],
      tips: [
        'Keep your King one step ahead of your pawn to control the promotion path.',
        'When facing the enemy King directly with one empty square between you, the player NOT to move holds opposition.',
      ],
    },
    postgame: {
      goodPlayNote: 'Activating the King early and keeping it in front of the passed pawn guarantees promotion.',
      watchOutNote: 'Be careful not to trap the lone Black King with zero legal moves once you promote to a Queen.',
      nextLevelPrep: 'Next up: bringing Rooks into the endgame and placing them behind passed pawns.',
    },
  },
  {
    id: 'eg_l2_rook_intro',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 2,
    title: 'The Rook Endgame Introduction',
    concept: 'Active Rook Placement & Supporting Passed Pawns',
    difficultyRank: 'Beginner',
    aiDifficulty: 'beginner',
    objectiveType: 'win',
    lore: 'Rooks are the most common pieces in tournament endgames. Learn why Tarrasch declared that rooks belong behind passed pawns!',
    learningObjective: 'Place your rook behind your passed b-pawn, push it safely while activating your King, and watch out for Black’s advancing h-pawn.',
    fenStart: '8/6r1/7p/1P3k2/8/2K5/R7/8 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Rb2', 'Ke6', 'Kc4'],
    hints: [
      'Move your rook onto the b-file behind your passed b5 pawn (Rb2) so it supports every forward step.',
      'Bring your King toward b4/c5 to help escort the pawn and keep Black’s King out.',
      'If Black pushes the h-pawn, verify whether your b-pawn promotes first or use your rook along the 2nd rank to stop it.',
    ],
    explanation: 'Active rook placement behind your own passed pawn gains strength with every pawn advance while freeing your King to join the battle.',
    xpReward: 75,
    pointsReward: 35,
    unlockItemId: null,
    briefing: {
      endgameType: 'Rook and Pawn Endgame',
      concepts: ['Rook behind passed pawn', 'Active vs. passive rook', 'King support', 'Stopping enemy counterplay'],
      goal: 'Convert your advanced passed b-pawn into a decisive advantage while neutralizing Black’s h-pawn.',
      commonMistakes: [
        'Putting the rook in front of your own passed pawn, where it blocks promotion and loses range.',
        'Ignoring an enemy passed pawn race on the opposite wing.',
      ],
      tips: [
        'Place your rook behind passed pawns—both yours and your opponent’s.',
        'An active rook checking from the side or rear is far stronger than a passive rook tied to defense.',
      ],
    },
    postgame: {
      goodPlayNote: 'Coordinating your rook from behind the passed pawn and marching your King forward creates decisive momentum.',
      watchOutNote: 'Always stay alert to back-rank or side checks and Black’s h-pawn advancing toward promotion.',
      nextLevelPrep: 'In Intermediate rank, you will command Knights and Bishops together in nuanced minor-piece battles.',
    },
  },

  // ── RANK 2: INTERMEDIATE ───────────────────────────────────────────────────
  {
    id: 'eg_l3_knight_bishop',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 3,
    title: 'The Knight and Bishop Endgame',
    concept: 'Minor Piece Coordination & Good vs. Bad Bishop',
    difficultyRank: 'Intermediate',
    aiDifficulty: 'intermediate',
    objectiveType: 'win',
    lore: 'Notice how Black’s light-squared pawns on d5 and b5 trap their own bishop on c6. Meanwhile, your dark-squared bishop and knight roam freely!',
    learningObjective: 'Coordinate your good bishop, knight, and King to invade weak squares and win Black’s fixed pawns.',
    fenStart: '8/4nppk/p1b4p/1p1p4/1P1P1B2/P3PN2/5PPP/4K3 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Kd2', 'Ng6', 'Bg3'],
    hints: [
      'Activate your King toward the center (Kd2-c3 or e2-d3) since there are no queens or rooks left.',
      'Look to plant your knight on an active outpost like e5 or c5, and keep your good bishop on dark squares.',
      'Avoid trading your active dark-squared bishop unless it simplifies into a clearly winning pawn endgame.',
    ],
    explanation: 'When opponent pawns sit on the color of their bishop, that bishop becomes tall pawn-bound timber. Centralizing your King and knight exploits the color weakness.',
    xpReward: 100,
    pointsReward: 45,
    unlockItemId: null,
    briefing: {
      endgameType: 'Bishop & Knight + Pawns Endgame',
      concepts: ['Good vs. bad bishop', 'Knight outposts', 'Centralized King', 'Exploiting pawn color complexes'],
      goal: 'Outmaneuver Black’s cramped bad bishop with active King and minor-piece coordination to convert the endgame.',
      commonMistakes: [
        'Fixing your own pawns on the same color square as your remaining bishop.',
        'Leaving the King passive on the back rank during a minor-piece endgame.',
      ],
      tips: [
        'Bishops excel when pawns exist on both sides of the board; knights thrive on fixed central outposts.',
        'Target pawns locked on your opponent’s bishop color (d5 and b5 are permanently vulnerable targets).',
      ],
    },
    postgame: {
      goodPlayNote: 'Using your minor pieces harmoniously with an active King forces cracks in Black’s pawn chain.',
      watchOutNote: 'Avoid rushing into symmetrical pawn trades that reduce the battlefield where your extra maneuverability shines.',
      nextLevelPrep: 'Next: converting a clear material advantage cleanly without giving away drawing counterplay.',
    },
  },
  {
    id: 'eg_l4_material_advantage',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 4,
    title: 'Winning with a Material Advantage',
    concept: 'Clean Conversion, Simplification & King Restriction',
    difficultyRank: 'Intermediate',
    aiDifficulty: 'intermediate',
    objectiveType: 'win',
    lore: 'Having an extra piece does not automatically win the game—you must convert it with discipline. Simplify pieces while keeping pawns on the board!',
    learningObjective: 'Convert your extra bishop by activating your rook, restricting Black’s King, trading rooks when favorable, and avoiding needless pawn trades.',
    fenStart: '3rk3/pp3ppp/8/3p4/3P4/4B3/PP3PPP/2R3K1 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Rc7', 'Rd7', 'Rxd7'],
    hints: [
      'Invade the 7th rank with Rc7 immediately to attack Black’s b7 pawn and tie down Black’s pieces.',
      'When ahead a full piece, trading rooks (if offered) simplifies straight into a trivial winning minor-piece endgame.',
      'Keep your pawns healthy—trade pieces, not pawns, when ahead in material.',
    ],
    explanation: 'Active 7th-rank rook pressure combined with willing piece simplification removes all opponent counterplay and leaves Black defenseless against an extra bishop.',
    xpReward: 115,
    pointsReward: 50,
    unlockItemId: null,
    briefing: {
      endgameType: 'Rook & Extra Bishop Conversion Endgame',
      concepts: ['Piece-trade simplification', 'Pawn preservation', '7th-rank infiltration', 'King activation'],
      goal: 'Convert your extra bishop decisively while denying the Intermediate AI any tactical or stalemating tricks.',
      commonMistakes: [
        'Trading off all the pawns while ahead a minor piece, leaving insufficient mating material.',
        'Allowing the enemy rook to become hyperactive against your back-rank pawns.',
      ],
      tips: [
        'Rule of thumb when up material: trade pieces, keep pawns!',
        'Centralize your King so your extra piece and King overwhelm one target together.',
      ],
    },
    postgame: {
      goodPlayNote: 'Dominating the 7th rank and trading down pieces cleanly eliminates any hope of a comeback.',
      watchOutNote: 'Stay vigilant against opponent back-rank counter-threats before releasing tension.',
      nextLevelPrep: 'Prepare for Expert rank: subtle pawn breakthroughs, triangulation, and zugzwang!',
    },
  },

  // ── RANK 3: EXPERT ─────────────────────────────────────────────────────────
  {
    id: 'eg_l5_advanced_pawns',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 5,
    title: 'Advanced Pawn Structures',
    concept: 'Opposition, Triangulation, Outside Passer & Zugzwang',
    difficultyRank: 'Expert',
    aiDifficulty: 'expert',
    objectiveType: 'win',
    lore: 'Here every single tempo matters. Decoy Black’s King with your outside passed pawn—or lose a tempo via triangulation—to force your opponent into fatal zugzwang.',
    learningObjective: 'Outmaneuver Black’s King using distant opposition, triangulation, and your outside pawn to win the d5 pawn or invade.',
    fenStart: '8/8/2k5/3p4/3P4/2K5/P7/8 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Kb4', 'Kb6', 'a4'],
    hints: [
      'Use your extra a-pawn as a decoy: push it to force Black’s King away from defending the critical d5 pawn.',
      'Calculate king races carefully—sometimes marching Kb4-a4-a5 lures Black’s King wide so yours can capture d5.',
      'Remember zugzwang: forcing Black to move when every King move drops either b5 or d5 wins on the spot.',
    ],
    explanation: 'An outside passed pawn acts like a magnet for the enemy King. While Black’s King chases the a-pawn, White’s King infiltrates to capture d5 and win easily.',
    xpReward: 150,
    pointsReward: 65,
    unlockItemId: null,
    briefing: {
      endgameType: 'Pure Pawn Endgame with Outside Passed Pawn',
      concepts: ['Outside passed pawn decoy', 'Opposition & triangulation', 'Zugzwang', 'King breakthrough'],
      goal: 'Defeat the Expert AI by exploiting the extra a-pawn decoy and precise king opposition to invade.',
      commonMistakes: [
        'Advancing the a-pawn too fast before securing king coordination or letting Black trap your King.',
        'Miscounting square-rule pawn races when capturing on d5.',
      ],
      tips: [
        'Count tempi carefully before giving up a decoy pawn—make sure your King captures d5 while Black’s King is sidelined.',
        'If direct progress is blocked, check whether losing a move with your King puts your opponent in zugzwang.',
      ],
    },
    postgame: {
      goodPlayNote: 'Using pawn decoys and calculated king maneuvers turns small structural edges into clean wins.',
      watchOutNote: 'In pure pawn endgames, a single careless king step can turn a win into a draw.',
      nextLevelPrep: 'Next: Master the most famous theoretical Rook Endgame in chess—The Lucena Bridge!',
    },
  },
  {
    id: 'eg_l6_advanced_rooks',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 6,
    title: 'Advanced Rook Endgames',
    concept: 'The Lucena Position & Building a Bridge',
    difficultyRank: 'Expert',
    aiDifficulty: 'expert',
    objectiveType: 'win',
    lore: 'Your d-pawn stands one step from glory, yet your own King blocks the promotion square while Black’s rook waits to rain down checks. Build the legendary Lucena Bridge!',
    learningObjective: 'Push Black’s King away with Rf2+, lift your rook to the 4th rank (Rf4) to build a shield against rear checks, and promote.',
    fenStart: '3K4/3P1k2/8/8/8/8/4R3/r7 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Rf2+', 'Kg7', 'Rf4'],
    hints: [
      'First play 1. Rf2+ to push the Black King one file further away from your passed d7 pawn.',
      'Next, lift your rook to the 4th rank (Rf4) — "building a bridge" so it can block checks along the 4th rank when your King steps out.',
      'Walk your King toward the pawn checks (e7-d6-e6-d5) and interpose with Rd4!',
    ],
    explanation: 'The Lucena Bridge (cutting off the King, lifting the rook to the 4th rank, then shielding against checks) is the cornerstone technique of all rook endgames.',
    xpReward: 175,
    pointsReward: 75,
    unlockItemId: null,
    briefing: {
      endgameType: 'Lucena Rook Endgame Position',
      concepts: ['Building the bridge', 'Cutting off the enemy King', 'Checking distance', 'Shielding rear checks'],
      goal: 'Free your King from d8, shield it from Black’s rook checks using the 4th-rank bridge, and promote your pawn.',
      commonMistakes: [
        'Stepping your King out to e7 immediately without preparing a rook shield against endless rook checks.',
        'Forgetting to maintain the cut-off against the enemy King first.',
      ],
      tips: [
        'Sequence: 1) Push the enemy King back with check, 2) Lift your rook to the 4th rank, 3) March King out and block the final check.',
        'Keep the Black rook at long checking distance on the 1st rank while setting up the bridge.',
      ],
    },
    postgame: {
      goodPlayNote: 'Executing the 4th-rank rook bridge guarantees safe promotion even against active rook checks.',
      watchOutNote: 'Without a bridge on the 4th or 5th rank, Black’s rook can harass your King forever.',
      nextLevelPrep: 'Advancing to Master rank: multi-piece endgame coordination and ironclad fortress defense!',
    },
  },

  // ── RANK 4: MASTER ─────────────────────────────────────────────────────────
  {
    id: 'eg_l7_complex_pieces',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 7,
    title: 'Complex Piece Endgames',
    concept: 'Multi-Piece Coordination & Exploiting Weak Squares',
    difficultyRank: 'Master',
    aiDifficulty: 'master',
    objectiveType: 'win',
    lore: 'Rooks, Bishops, and Knights share a tense asymmetric battlefield. Black’s d6 pawn is backward on an open file, and the d5 square begs for occupation.',
    learningObjective: 'Coordinate your rook, bishop, knight, and King to pile pressure on d6, control d5, and convert against Master-level resistance.',
    fenStart: '2r3k1/1p1n1ppp/p2p1b2/8/P3P3/2N1BP2/1P4PP/3R2K1 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Rxd6', 'Ne5', 'Nd5'],
    hints: [
      'Black’s backward d6 pawn sits on an open d-file right in front of your d1 rook—check whether Rxd6 works tactically!',
      'Control the key central outpost on d5 with Nd5 or Bd4 while keeping your back-rank and queenside pawns safe.',
      'Bring your King toward f2-e2 in the transition so Black’s bishop and rook cannot infiltrate.',
    ],
    explanation: 'Coordinating open-file rook pressure with central knight outposts and bishop control overwhelms passive defenders in complex multi-piece endgames.',
    xpReward: 210,
    pointsReward: 95,
    unlockItemId: null,
    briefing: {
      endgameType: 'Rook + Bishop + Knight Endgame',
      concepts: ['Open file pressure', 'Weak backward pawns', 'Central outposts', 'King safety in piece endgames'],
      goal: 'Break open Black’s queenside and d-file weaknesses while safeguarding your own structure against Master AI counterplay.',
      commonMistakes: [
        'Leaving your queenside pawns (a4/b2) exposed to Black’s c8 rook and f6 bishop.',
        'Permitting Black’s knight to jump unhindered to c4.',
      ],
      tips: [
        'Evaluate piece trades carefully: your bishop and centralized knight outshine Black’s cramped pieces if the d-file opens.',
        'Create two simultaneous threats so the defender cannot cover both.',
      ],
    },
    postgame: {
      goodPlayNote: 'Combining tactical alertness on open files with steady King mobilization cracked a Master-level defense.',
      watchOutNote: 'Never overlook counter-attacks along the c-file or long dark diagonal when grabbing pawns.',
      nextLevelPrep: 'Next: Prove your defensive resilience by holding an inferior rook endgame!',
    },
  },
  {
    id: 'eg_l8_defensive_mastery',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 8,
    title: 'Defensive Endgame Mastery',
    concept: 'The Philidor 3rd-Rank Defense & Drawing Resources',
    difficultyRank: 'Master',
    aiDifficulty: 'master',
    objectiveType: 'defend',
    lore: 'Great champions are forged by saving difficult positions. Down a critical central pawn, hold the legendary Philidor Defense to deny the Master AI a breakthrough!',
    learningObjective: 'Hold Black’s King back on the 3rd rank (Ra3-b3-c3), drop behind the pawn once it advances to d3, and achieve a draw (or win)!',
    fenStart: '8/8/8/8/3pk3/R7/2r5/4K3 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Rb3', 'Rd2', 'Rh3'],
    hints: [
      'Keep your rook patiently on the 3rd rank (Rb3/Rh3) blocking Black’s King from reaching e3 or c3.',
      'As soon as Black advances the pawn to d3, drop your rook to the 8th rank (e.g., Ra8) to deliver endless checks from behind!',
      'Keep your King directly in front of Black’s pawn on e1/d1/e2 so it cannot promote without facing perpetual check.',
    ],
    explanation: 'The Philidor Defense keeps the defending rook on the 3rd rank until the enemy pawn advances, then switches to checking from the rear so the enemy King has zero shelter.',
    xpReward: 240,
    pointsReward: 110,
    unlockItemId: null,
    briefing: {
      endgameType: 'Philidor Defensive Rook Endgame (Hold Draw or Win)',
      concepts: ['3rd-rank blockade', 'Checking from behind', 'Forcing perpetual check', 'Active defensive accuracy'],
      goal: 'Defend cleanly to earn a legal Draw (repetition, stalemate, insufficient material, or claimable held fortress after 12 solid moves) or beat the AI.',
      commonMistakes: [
        'Dropping your rook to the back rank too early before Black pushes d3, allowing the Black King onto e3!',
        'Moving your King away from the promotion squares e1/d1.',
      ],
      tips: [
        'Patience is everything: patrol the 3rd rank side-to-side until Black commits with ...d3.',
        'Once ...d3 is played, check relentlessly from the 8th rank!',
      ],
    },
    postgame: {
      goodPlayNote: 'Holding the 3rd-rank line and switching cleanly to rear checks is textbook Grandmaster defensive technique.',
      watchOutNote: 'A single passive move letting the enemy King step onto the 3rd rank creates a fatal Lucena defeat.',
      nextLevelPrep: 'Only two Grandmaster trials remain—sharpen your deepest tactical calculation!',
    },
  },

  // ── RANK 5: GRANDMASTER ────────────────────────────────────────────────────
  {
    id: 'eg_l9_gm_calculation',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 9,
    title: 'Advanced Endgame Calculation',
    concept: 'Tactical Transitions, Initiative & Passed Pawn Races',
    difficultyRank: 'Grandmaster',
    aiDifficulty: 'grandmaster',
    objectiveType: 'win',
    lore: 'Against the Grandmaster engine, small hesitations evaporate your advantage. Your rook on e5 is under attack—calculate the sharp counter-blow that unleashes your passed d-pawn!',
    learningObjective: 'Calculate accurately under tactical tension, activate your rook to the 7th rank or centralize your bishop, and push your passed d-pawn to victory.',
    fenStart: '2r3k1/3n1ppp/p7/1p1PR3/1P6/P3B3/6PP/6K1 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Re7', 'Nf6', 'd6'],
    hints: [
      'Counter-attack instead of retreating passively: 1. Re7 attacks Black’s knight and threatens to support d5-d6!',
      'Look out for Black’s back-rank counterplay along the c-file—create luft (h3/Kf2) or stay active with tempo.',
      'Calculate when to trade into a Bishop vs. Knight endgame where pawns sit on both wings and your outside/passed pawn dominates.',
    ],
    explanation: 'Initiative rules sharp piece endgames. Seizing the 7th rank with tempo drives the passed d-pawn forward before Black can organize a blockade.',
    xpReward: 270,
    pointsReward: 130,
    unlockItemId: null,
    briefing: {
      endgameType: 'Rook + Minor Piece Tactical Endgame',
      concepts: ['Counter-attacking on the 7th rank', 'Pawn breakthrough timing', 'Bishop vs. Knight on two wings', 'Deep calculation'],
      goal: 'Calculate clean tactical lines against the Grandmaster AI to escort your passed pawn or win decisive material.',
      commonMistakes: [
        'Retreating passively (e.g., Re1) and handing the initiative and c-file to Black.',
        'Allowing back-rank checkmate tricks while pushing pawns.',
      ],
      tips: [
        'In bishop-vs-knight positions with pawns on both flanks, maintain long-range bishop pressure.',
        'Passed pawns must be pushed decisively—every tempo gained forces Black onto defense.',
      ],
    },
    postgame: {
      goodPlayNote: 'Calculating energetic 7th-rank counter-play kept Black’s knight tied down while your passed pawn decided the race.',
      watchOutNote: 'Always double-check back-rank tactics before moving heavy pieces away from the 1st rank.',
      nextLevelPrep: 'Final Exam ahead: Level 10 — The Ultimate Endgame Challenge!',
    },
  },
  {
    id: 'eg_l10_ultimate_challenge',
    worldId: ENDGAME_WORLD_ID,
    levelNumber: 10,
    title: 'The Ultimate Endgame Challenge',
    concept: 'Grandmaster Endgame Synthesis',
    difficultyRank: 'Grandmaster',
    aiDifficulty: 'grandmaster',
    objectiveType: 'win',
    lore: 'The summit of Endgame World. Equal material, asymmetrical pawn majorities, open files, and our strongest Grandmaster AI stand between you and the Endgame Grandmaster title.',
    learningObjective: 'Synthesize king activity, rook domination, minor-piece coordination, pawn-majority play, and accurate calculation to defeat the Grandmaster AI.',
    fenStart: '3r2k1/p2n1pbp/1p4p1/2p5/4P3/2N1BP2/PP4PP/3R2K1 w - - 0 1',
    playerColor: 'w',
    solutionMoves: ['Kf2', 'Kf8', 'Ke2'],
    hints: [
      'Bring your King toward the center (Kf2-e2) while opposing the d-file or probing with Bg5 / Rd6.',
      'Be mindful of Black’s dark-squared bishop on g7 and ...c4 ideas—use Ne4 or Bd4 strategically when favorable.',
      'Push your kingside 4-vs-3 majority (f4, g4, e5) with full piece coordination rather than weakening squares rashly.',
    ],
    explanation: 'True endgame mastery combines patient king mobilization, harmonious piece coordination, restraining enemy counterplay, and timely pawn breaks to convert an equal struggle into a Grandmaster triumph.',
    xpReward: 350,
    pointsReward: 175,
    unlockItemId: null,
    briefing: {
      endgameType: 'Grandmaster Multi-Piece Strategic & Tactical Endgame',
      concepts: ['King mobilization', 'Asymmetric pawn majorities', 'Piece transitions', 'Prophylaxis & calculation'],
      goal: 'Defeat the Grandmaster AI from an even battleground to conquer Endgame World and claim the Endgame Grandmaster title.',
      commonMistakes: [
        'Over-pushing the kingside pawns before centralizing your King and securing d5/c4.',
        'Trading into an unfavorable minor-piece endgame where Black’s queenside majority creates an outside passer.',
      ],
      tips: [
        'Apply prophylaxis: anticipate ...Ne5-c4 or ...c4 breaks before launching your kingside majority.',
        'Every trade changes the evaluation—check the resulting pawn or rook endgame before swapping pieces!',
      ],
    },
    postgame: {
      goodPlayNote: 'Masterful synthesis of prophylaxis, piece activity, and endgame transition conquered the ultimate trial.',
      watchOutNote: 'Against Grandmaster opposition, unforced pawn pushes create permanent weaknesses—keep your structure tight.',
      nextLevelPrep: 'Congratulations, Endgame Grandmaster! The Sovereign Gauntlet—the final 3-match full-game world—now awaits your command.',
    },
  },
];

// ── World 9: Final Full-Game Championship World (Unlocks after completing Endgame World) ──
export const SOVEREIGN_GAUNTLET_WORLD_ID = 'world_sovereign_gauntlet';

export const SOVEREIGN_TITLE_ITEM = {
  id: 'title_sovereign_champion',
  type: 'title' as const,
  name: 'Sovereign of the 64',
  description: 'Highest honor awarded for conquering all three full-game classical trials in The Sovereign Gauntlet.',
  rarity: 'legendary' as const,
  category: 'titles',
  iconOrImage: 'title_icon',
  pointsCost: 0,
  isPremium: false,
  unlockType: 'adventure' as const,
  unlockThreshold: 3,
  sortOrder: 15,
};

export const STANDARD_STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const SOVEREIGN_GAUNTLET_LEVELS_SEED: EndgameSeedLevel[] = [
  {
    id: 'sg_l1_squires_reckoning',
    worldId: SOVEREIGN_GAUNTLET_WORLD_ID,
    levelNumber: 1,
    title: "The Squire's Reckoning",
    concept: 'Classical Opening, Development & Full-Game Conversion',
    difficultyRank: 'Beginner',
    aiDifficulty: 'beginner',
    objectiveType: 'win',
    lore: 'Welcome to the Sovereign Gauntlet—where all training across openings, tactics, and endgames unites. Face the Gatekeeper Squire in a complete battle from Move 1 to Checkmate.',
    learningObjective: 'Play a complete chess game from the starting position: control the center, develop knights and bishops rapidly, castle early, and convert your advantage into checkmate.',
    fenStart: STANDARD_STARTING_FEN,
    playerColor: 'w',
    solutionMoves: ['e4', 'e5', 'Nf3'],
    hints: [
      'Open with central pawn control (1. e4 or 1. d4) and bring knights toward f3/c3 before pushing flank pawns.',
      'Castle your King to safety within the first 8–10 moves and link your rooks on open files.',
      'Once ahead in material, trade pieces carefully and guide the game into a clean winning endgame using your Endgame World skills!',
    ],
    explanation: 'Sound opening principles build a harmonious middlegame and effortless endgame conversion from the very first move.',
    xpReward: 150,
    pointsReward: 75,
    unlockItemId: null,
    briefing: {
      endgameType: 'Full Classical Match · Beginner Trial',
      concepts: ['Center control', 'Rapid development', 'Early castling', 'Clean checkmate conversion'],
      goal: 'Defeat the Beginner Sentinel in a complete chess game from Move 1 to Checkmate.',
      commonMistakes: [
        'Moving your Queen too early before minor pieces and castling are complete.',
        'Forgetting to check back-rank safety or stalemating your opponent when converting a massive advantage.',
      ],
      tips: [
        'Fight for d4/e4/d5/e5 immediately and develop every minor piece once before launching attacks.',
        'Always verify whether your opponent’s last move left an undefended piece or fork opportunity.',
      ],
    },
    postgame: {
      goodPlayNote: 'Steady opening principles, timely development, and clean finishing technique secured Trial I.',
      watchOutNote: 'Keep checking for loose pieces on both sides during middlegame skirmishes.',
      nextLevelPrep: 'Next trial escalates dramatically: Master-level opposition in The Arbiter’s Trial!',
    },
  },
  {
    id: 'sg_l2_arbiters_trial',
    worldId: SOVEREIGN_GAUNTLET_WORLD_ID,
    levelNumber: 2,
    title: "The Arbiter's Trial",
    concept: 'Master Strategy, Positional Squeeze & Endgame Transition',
    difficultyRank: 'Master',
    aiDifficulty: 'master',
    objectiveType: 'win',
    lore: 'No shortcuts remain inside the Inner Chamber. The Master Arbiter punishes careless pawn moves, fights for every outpost, and defends stubbornly until the final rank.',
    learningObjective: 'Outplay a Master-strength opponent in a full game from Move 1—balancing dynamic piece activity, pawn-structure health, and precise endgame conversion.',
    fenStart: STANDARD_STARTING_FEN,
    playerColor: 'w',
    solutionMoves: ['d4', 'd5', 'c4'],
    hints: [
      'Avoid creating unforced pawn weaknesses in front of your castled King—calculate opponent counterplay along open files.',
      'Place rooks on open or half-open files and fight for strong central outposts for your knights.',
      'Do not enter a simplified endgame unless you have verified opposition, passed-pawn speed, or structural targets!',
    ],
    explanation: 'Beating Master-level opposition from Move 1 requires cohesive planning across all three phases of chess: opening harmony, middlegame pressure, and technical endgame precision.',
    xpReward: 300,
    pointsReward: 150,
    unlockItemId: null,
    briefing: {
      endgameType: 'Full Classical Match · Master Trial',
      concepts: ['Prophylaxis', 'Outposts & open files', 'Phase transitions', 'Two-weakness conversion'],
      goal: 'Conquer the Master Arbiter in a full chess match from the starting position.',
      commonMistakes: [
        'Trading into an inferior endgame out of impatience when you still have middlegame initiative.',
        'Neglecting your opponent’s tactical replies while pushing wing pawns forward.',
      ],
      tips: [
        'Improve your worst-placed piece whenever tension stabilizes in the center.',
        'Apply the Principle of Two Weaknesses once you reach the endgame phase.',
      ],
    },
    postgame: {
      goodPlayNote: 'Disciplined positional planning and strong transition into the final phase conquered the Master Arbiter!',
      watchOutNote: 'Stay vigilant for opponent piece sacrifices and counter-attacks before simplifying.',
      nextLevelPrep: 'One final summit remains: Grandmaster full-game championship in The Sovereign’s Crown!',
    },
  },
  {
    id: 'sg_l3_sovereigns_crown',
    worldId: SOVEREIGN_GAUNTLET_WORLD_ID,
    levelNumber: 3,
    title: "The Sovereign's Crown",
    concept: 'Ultimate Grandmaster Full-Game Championship',
    difficultyRank: 'Grandmaster',
    aiDifficulty: 'grandmaster',
    objectiveType: 'win',
    lore: 'The Golden Throne of Gambit Academy. One last complete game from Move 1 against our strongest Grandmaster engine stands between you and the title Sovereign of the 64.',
    learningObjective: 'Play a complete championship game from the starting position against Grandmaster AI—synthesizing opening theory, deep calculation, prophylaxis, and flawless endgame execution.',
    fenStart: STANDARD_STARTING_FEN,
    playerColor: 'w',
    solutionMoves: ['e4', 'c5', 'Nf3'],
    hints: [
      'Maintain harmonic piece coordination and keep pawn levers ready in the center—Grandmaster AI punishes premature flank attacks.',
      'Before every exchange, inspect the resulting minor-piece, rook, or pawn structure to confirm you gain an edge.',
      'In the final endgame, mobilize your King aggressively, protect your pawns cleanly, and avoid any perpetual check or stalemate rescue.',
    ],
    explanation: 'Victory from Move 1 against Grandmaster strength proves total mastery of the royal game—from opening precision through middlegame calculation to endgame conversion.',
    xpReward: 500,
    pointsReward: 250,
    unlockItemId: null,
    briefing: {
      endgameType: 'Final Classical Championship · Grandmaster Trial',
      concepts: ['Complete game mastery', 'Deep tactical calculation', 'Prophylaxis', 'Championship endgame conversion'],
      goal: 'Defeat the Grandmaster Sovereign from Move 1 to Checkmate to claim the Sovereign of the 64 title.',
      commonMistakes: [
        'Accepting dubious pawn grabs that fall dangerously behind in development.',
        'Relaxing once up a pawn—Grandmaster defenders seize every hidden fortress and check trick.',
      ],
      tips: [
        'Think defensively AND offensively: ask what your opponent wants after each move.',
        'Combine your Lucena/Philidor/Opposition knowledge cleanly whenever pieces trade down.',
      ],
    },
    postgame: {
      goodPlayNote: 'Unbelievable championship performance from Move 1 to Checkmate against Grandmaster strength!',
      watchOutNote: 'Replay any stage to push your accuracy past 90% and collect every 3-star crown.',
      nextLevelPrep: 'You have conquered every world in Gambit Academy—Reign proudly as Sovereign of the 64!',
    },
  },
];

