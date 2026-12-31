import type { MoveAnnotation, Opening, QuizQuestion, VariationLine } from './types.ts';

type CompactMove = [
  san: string,
  why: string,
  controlled: string[],
  objective?: string,
  tip?: string,
  watch?: string,
];

function mv(item: CompactMove): MoveAnnotation {
  const [san, whyThisMove, squaresControlled, strategicObjective, beginnerTip, watchFor] = item;
  return {
    san,
    whyThisMove,
    squaresControlled,
    strategicObjective: strategicObjective || whyThisMove,
    beginnerTip:
      beginnerTip ||
      'Calculate concrete forcing lines first—rare gambits punish passive or routine developing moves.',
    watchFor:
      watchFor || 'Verify every check, capture, and undefended square before committing to a sharp line.',
  };
}

interface CompactVariation {
  id: string;
  name: string;
  eco: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  kind: VariationLine['kind'];
  objective: string;
  description: string;
  premium?: boolean;
  moves: CompactMove[];
}

interface CompactOpening {
  id: string;
  name: string;
  eco: string;
  side: 'White' | 'Black';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  category: string;
  summary: string;
  keyIdeas: string[];
  tags: string[];
  premium: boolean;
  coursePriceCents: number;
  promoTag: string;
  popularityNote: string;
  variations: CompactVariation[];
  quizzes: QuizQuestion[];
}

function makeOpening(c: CompactOpening): Opening {
  return {
    id: c.id,
    name: c.name,
    eco: c.eco,
    side: c.side,
    difficulty: c.difficulty,
    category: c.category,
    summary: c.summary,
    keyIdeas: c.keyIdeas,
    tags: c.tags,
    premium: c.premium,
    published: true,
    popularityNote: c.popularityNote,
    requiredPoints: 0,
    availableToAll: !c.premium,
    hiddenUntilUnlocked: false,
    allowPreview: true,
    prerequisiteOpeningId: null,
    promoTag: c.promoTag,
    accessDurationDays: null,
    coursePriceCents: c.premium ? c.coursePriceCents : 0,
    variations: c.variations.map((v) => ({
      id: v.id,
      name: v.name,
      eco: v.eco,
      difficulty: v.difficulty,
      kind: v.kind,
      objective: v.objective,
      description: v.description,
      premium: v.premium ?? c.premium,
      moves: v.moves.map(mv),
    })),
    quizzes: c.quizzes,
  };
}

export const RARE_ADVANCED_OPENINGS: Opening[] = [
  makeOpening({
    id: 'latvian_gambit',
    name: 'Latvian Gambit',
    eco: 'C40',
    side: 'Black',
    difficulty: 'Advanced',
    category: 'Uncommon Gambits (1.e4 e5)',
    summary:
      'An ultra-rare, razor-sharp counter-gambit throwing 2...f5 straight at White’s center while exposing Black’s own king to lethal tactics.',
    keyIdeas: [
      'Counterattack the e4 pawn on move 2',
      'Open the f-file for rapid rook pressure',
      'Navigate extreme kingside fragility',
      'Demand concrete forcing calculation',
    ],
    tags: ['Rare', 'Gambit', 'Ultra-Sharp', 'Tactical'],
    premium: false,
    coursePriceCents: 0,
    promoTag: 'Rare • Advanced',
    popularityNote:
      'Extremely rare in classical play due to massive defensive risk; favored by daring tacticians and correspondence specialists.',
    variations: [
      {
        id: 'latvian_mainline',
        name: 'Mainline (3.Nxe5)',
        eco: 'C40',
        difficulty: 'Advanced',
        kind: 'Mainline',
        objective: 'Survive White’s ferocious e5-g4-Qh5+ threats and seize counterplay on the f-file.',
        description: 'The critical test where White grabs e5 and dares Black to prove compensation.',
        moves: [
          ['e4', 'Claims central space.', ['d5', 'f5']],
          ['e5', 'Mirrors the center.', ['d4', 'f4']],
          ['Nf3', 'Targets e5.', ['d4', 'e5']],
          ['f5', 'The fearless Latvian Gambit strike challenging e4 immediately.', ['e4', 'g4']],
          ['Nxe5', 'Accepts the tactical duel and threatens Qh5+.', ['d7', 'f7', 'g6']],
          ['Qf6', 'Shields the kingside while attacking the knight on e5.', ['e5', 'f5', 'f2']],
          ['d4', 'Anchors the knight and prepares rapid kingside development.', ['e5', 'c5']],
          ['d6', 'Immediately questions the advanced knight.', ['e5', 'c5']],
          ['Nc4', 'Repositions while eyeing d6.', ['b6', 'd6', 'e5']],
          ['fxe4', 'Reclaims central control and opens the f-file.', ['d3', 'f3']],
        ],
      },
      {
        id: 'latvian_corkscrew',
        name: '3.Bc4 Sharp Line',
        eco: 'C40',
        difficulty: 'Advanced',
        kind: 'Advanced Line',
        objective: 'Deflect White’s bishop threat against f7 with accurate counterplay.',
        description: 'A notoriously treacherous sideline punishing even tiny inaccuracies.',
        moves: [
          ['e4', 'Opens lines for queen and bishop.', ['d5', 'f5']],
          ['e5', 'Stakes a central claim.', ['d4', 'f4']],
          ['Nf3', 'Develops with tempo.', ['d4', 'e5']],
          ['f5', 'Ignites chaos along the e8–h5 diagonal.', ['e4', 'g4']],
          ['Bc4', 'Aims straight at f7 to exploit the missing f-pawn.', ['f7', 'd5']],
          ['fxe4', 'Grabs the center and attacks the f3 knight.', ['f3', 'd3']],
          ['Nxe5', 'Creates crushing threats of Bf7+ or Qh5+.', ['f7', 'g6']],
          ['Qg5', 'Wild double attack hitting both g2 and e5.', ['g2', 'e5']],
          ['d4', 'Opens the c1 bishop on Black’s queen.', ['e5', 'g5']],
          ['Qxg2', 'Chaos reaches boiling point as Black raids the rook.', ['h1', 'f2']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'lat_q1',
        type: 'mcq',
        question: 'Which move defines the Latvian Gambit after 1.e4 e5 2.Nf3?',
        options: ['2...f5', '2...d5', '2...Nc6', '2...Bc5'],
        correctAnswer: '2...f5',
        explanation: '2...f5 is essentially a King’s Gambit played by Black—extraordinarily risky and razor sharp.',
      },
      {
        id: 'lat_q2',
        type: 'true_false',
        question: 'After 1.e4 e5 2.Nf3 f5 3.Nxe5, 3...Qf6 defends against Qh5+ while attacking Ne5.',
        options: ['True', 'False'],
        correctAnswer: 'True',
        explanation: '3...Qf6 covers g6/f7 pressure and forces White to defend or retreat the knight.',
      },
    ],
  }),

  makeOpening({
    id: 'budapest_gambit',
    name: 'Budapest Gambit',
    eco: 'A52',
    side: 'Black',
    difficulty: 'Advanced',
    category: 'Uncommon Gambits (1.d4)',
    summary:
      'A sly, uncommon gambit against 1.d4 offering the e-pawn immediately to unleash lightning-fast knight and bishop attacks against White’s king.',
    keyIdeas: [
      'Sacrifice the e5 pawn for rapid tempo',
      'Maneuver ...Ng4 and ...Bc5 toward f2',
      'Exploit smothered-mate motifs on e3/d3',
      'Master razor-sharp piece activity over material',
    ],
    tags: ['Rare', 'Gambit', 'Tricky', 'Tactical'],
    premium: false,
    coursePriceCents: 0,
    promoTag: 'Rare • Advanced',
    popularityNote:
      'Seldom seen at super-GM level because White can hold solidly, yet lethal against unprepared 1.d4 players.',
    variations: [
      {
        id: 'budapest_adler',
        name: 'Adler Variation (4.Nf3)',
        eco: 'A52',
        difficulty: 'Advanced',
        kind: 'Mainline',
        objective: 'Pile up pressure against e5 and keep dynamic compensation with ...Bc5 and ...Nc6.',
        description: 'The classical mainline where White returns or holds e5 carefully.',
        moves: [
          ['d4', 'Controls e5 and c5.', ['e5', 'c5']],
          ['Nf6', 'Prevents 2.e4.', ['e4', 'd5']],
          ['c4', 'Expands queenside.', ['d5', 'b5']],
          ['e5', 'The bold Budapest Gambit sacrifice!', ['d4', 'f4']],
          ['dxe5', 'Accepts the pawn challenge.', ['f6', 'd6']],
          ['Ng4', 'Immediately targets e5 while eyeing f2.', ['e5', 'f2', 'h2']],
          ['Nf3', 'Develops and reinforces e5.', ['e5', 'd4']],
          ['Nc6', 'Adds a second attacker to e5.', ['e5', 'd4']],
          ['Bf4', 'Protects e5 stubbornly.', ['e5', 'g5']],
          ['Bb4+', 'Pins or forces awkward replies before ...Qe7 regains e5.', ['e1', 'c3']],
        ],
      },
      {
        id: 'budapest_kieninger_trap',
        name: 'Kieninger Smothered Mate Line',
        eco: 'A52',
        difficulty: 'Advanced',
        kind: 'Trap',
        objective: 'Spring the iconic ...Nd3# smothered mate trap if White slips.',
        description: 'One of chess’s deadliest opening traps hidden inside a rare gambit.',
        moves: [
          ['d4', 'Stakes central space.', ['e5', 'c5']],
          ['Nf6', 'Flexible Indian move.', ['e4', 'd5']],
          ['c4', 'Grabs queenside room.', ['d5', 'b5']],
          ['e5', 'Offers the e5 pawn.', ['d4', 'f4']],
          ['dxe5', 'Captures the gambit pawn.', ['f6', 'd6']],
          ['Ng4', 'Steps toward e5 and f2.', ['e5', 'f2']],
          ['Bf4', 'Tries to hold e5 solidly.', ['e5', 'c7']],
          ['Nc6', 'Increases pressure on e5.', ['e5', 'd4']],
          ['Nf3', 'Defends e5.', ['e5', 'd4']],
          ['Bb4+', 'Injects tempo against the king.', ['e1', 'c3']],
          ['Nbd2', 'Sets up a hidden self-pin around d3.', ['c4', 'e4']],
          ['Qe7', 'Targets e5 three times.', ['e5', 'e1']],
          ['a3', 'Kicks the bishop—walking right into tactical danger.', ['b4']],
          ['Ngxe5', 'Leaves the bishop hanging! Capturing axb4 loses to Nd3#!', ['d3', 'f3']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'bud_q1',
        type: 'mcq',
        question: 'In the Budapest Gambit, what happens if White plays axb4 after 1.d4 Nf6 2.c4 e5 3.dxe5 Ng4 4.Bf4 Nc6 5.Nf3 Bb4+ 6.Nbd2 Qe7 7.a3 Ngxe5?',
        options: ['...Nd3# smothered mate', '...Bxd2+ wins the queen', '...Qxe5+ forks king and bishop', 'White is completely winning'],
        correctAnswer: '...Nd3# smothered mate',
        explanation: 'The pinned e2 pawn cannot capture d3 because Qe7 pins it to White’s king on e1!',
      },
    ],
  }),

  makeOpening({
    id: 'albin_countergambit',
    name: 'Albin Countergambit',
    eco: 'D08–D09',
    side: 'Black',
    difficulty: 'Advanced',
    category: 'Uncommon Gambits (1.d4)',
    summary:
      'Refuse the Queen’s Gambit with a vicious wedge on e5—turning the board into an unforgettable tactical minefield featuring the famous Lasker Trap.',
    keyIdeas: [
      'Drive a wedge pawn into d4',
      'Paralyze White’s natural Nc3/Bf4 play',
      'Exploit diagonal checks on e1',
      'Calculate rare underpromotion tactics',
    ],
    tags: ['Rare', 'Gambit', 'Trap', 'Sharp'],
    premium: false,
    coursePriceCents: 0,
    promoTag: 'Rare • Advanced',
    popularityNote:
      'Uncommon at master level because White stays better with precise play, but feared for its deadly practical traps.',
    variations: [
      {
        id: 'albin_lasker_trap',
        name: 'The Lasker Trap',
        eco: 'D08',
        difficulty: 'Advanced',
        kind: 'Trap',
        objective: 'Remember the stunning ...fxg1=N+ underpromotion tactic against greedy White play.',
        description: 'The most famous knight underpromotion in chess opening history.',
        moves: [
          ['d4', 'Claims center.', ['e5', 'c5']],
          ['d5', 'Symmetrical central reply.', ['c4', 'e4']],
          ['c4', 'Queen’s Gambit.', ['d5', 'b5']],
          ['e5', 'The violent Albin Countergambit!', ['d4', 'f4']],
          ['dxe5', 'Accepts the pawn.', ['f6', 'd6']],
          ['d4', 'Shoves a monster wedge straight into White’s camp.', ['c3', 'e3']],
          ['e3', 'Attempts to undermine the d4 wedge immediately.', ['d4', 'f4']],
          ['Bb4+', 'Delivers a piercing check before capturing on e3.', ['e1', 'd2']],
          ['Bd2', 'Blocks—unaware of what waits on e3.', ['b4', 'e3']],
          ['dxe3', 'Ignores the pinned bishop completely!', ['d2', 'f2']],
          ['Bxb4', 'Grabs the free bishop—walking straight into history.', ['c5', 'd6']],
          ['exf2+', 'Explosive check! If Kxf2?? then ...Qxd1 wins the queen.', ['e1', 'g1']],
          ['Ke2', 'Avoids dropping the queen immediately.', ['f2', 'd2']],
          ['fxg1=N+', 'Brilliant knight underpromotion check! Black emerges victorious.', ['e2', 'h3']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'alb_q1',
        type: 'mcq',
        question: 'In the Lasker Trap of the Albin Countergambit, which piece does Black famously underpromote to on g1?',
        options: ['Knight (fxg1=N+)', 'Rook', 'Bishop', 'Queen'],
        correctAnswer: 'Knight (fxg1=N+)',
        explanation: 'Promoting to a knight delivers check while keeping White’s king fatally exposed.',
      },
    ],
  }),

  makeOpening({
    id: 'colorado_gambit',
    name: 'Colorado Gambit',
    eco: 'B00',
    side: 'Black',
    difficulty: 'Advanced',
    category: 'Rare Offbeat Lines',
    summary:
      'A wild, obscure Nimzowitsch Defense sideline sacrificing the f-pawn on move 2 to drag White off all familiar territory into chaotic calculation.',
    keyIdeas: [
      'Unbalance the game on move 2',
      'Pressure e5 and d4 with knight + pawns',
      'Create asymmetric f-file attack chances',
      'Punish overly cautious White play',
    ],
    tags: ['Ultra-Rare', 'Gambit', 'Offbeat', 'Complex'],
    premium: true,
    coursePriceCents: 399,
    promoTag: 'Rare • Pro',
    popularityNote:
      'Seen in fewer than 0.1% of tournament games; a favorite surprise weapon of fearless blitz and tactical specialists.',
    variations: [
      {
        id: 'colorado_accepted',
        name: 'Accepted Line (3.exf5)',
        eco: 'B00',
        difficulty: 'Advanced',
        kind: 'Mainline',
        objective: 'Build dynamic central compensation with ...d5, ...Nf6, and rapid pressure on f5.',
        description: 'White wins a pawn early; Black plays for rapid central takeover and tactical threats.',
        moves: [
          ['e4', 'Claims center.', ['d5', 'f5']],
          ['Nc6', 'Nimzowitsch Defense—rare knight-first fight for the center.', ['d4', 'e5']],
          ['Nf3', 'Standard developing reply.', ['d4', 'e5']],
          ['f5', 'The shocking Colorado Gambit sacrifice!', ['e4', 'g4']],
          ['exf5', 'Accepts the pawn.', ['g6', 'e6']],
          ['d5', 'Immediately seizes space and frees the c8 bishop.', ['c4', 'e4']],
          ['d4', 'Fights to keep central control.', ['c5', 'e5']],
          ['Bxf5', 'Develops with active diagonal pressure.', ['c2', 'e4', 'g4']],
          ['Bb5', 'Pins the c6 knight tightly.', ['c6', 'e8']],
          ['Qd6', 'Protects c6 while stepping into tactical coordination.', ['f5', 'c5', 'e5']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'col_q1',
        type: 'mcq',
        question: 'The Colorado Gambit is a hyper-rare sideline of which opening?',
        options: ['Nimzowitsch Defense (1.e4 Nc6)', 'French Defense', 'Caro-Kann Defense', 'Scandinavian Defense'],
        correctAnswer: 'Nimzowitsch Defense (1.e4 Nc6)',
        explanation: 'It arises after 1.e4 Nc6 2.Nf3 f5, throwing away the f-pawn to shatter White’s center.',
      },
    ],
  }),

  makeOpening({
    id: 'halloween_gambit',
    name: 'Halloween Gambit',
    eco: 'C47',
    side: 'White',
    difficulty: 'Advanced',
    category: 'Uncommon Gambits (1.e4 e5)',
    summary:
      'A terrifying full-knight sacrifice on move 4! White gives up a whole piece in the Four Knights Game just to launch a raging pawn avalanche across the center.',
    keyIdeas: [
      'Sacrifice the knight on e5 on move 4',
      'Roll d4-e5 pawns forward with tempo',
      'Drive Black’s knights back into passivity',
      'Sustain relentless piece-storm momentum',
    ],
    tags: ['Ultra-Rare', 'Sacrifice', 'Insane', 'Attacking'],
    premium: true,
    coursePriceCents: 399,
    promoTag: 'Rare • Pro',
    popularityNote:
      'Almost nonexistent in classical master play, yet feared in rapid/blitz as a shock weapon that punishes passive defense.',
    variations: [
      {
        id: 'halloween_main',
        name: 'Knight Storm Avalanche',
        eco: 'C47',
        difficulty: 'Advanced',
        kind: 'Advanced Line',
        objective: 'Overwhelm Black’s cramped knights with relentless central pawn pushes.',
        description: 'Pure Romantic-era chaos where every tempo is life or death.',
        moves: [
          ['e4', 'Opens center.', ['d5', 'f5']],
          ['e5', 'Symmetric reply.', ['d4', 'f4']],
          ['Nf3', 'Develops knight.', ['d4', 'e5']],
          ['Nc6', 'Defends e5.', ['d4', 'e5']],
          ['Nc3', 'Three Knights.', ['d4', 'e5']],
          ['Nf6', 'Four Knights Game—calm on the surface...', ['d4', 'e5']],
          ['Nxe5', 'BOOM! The Halloween Gambit sacrifices an entire knight!', ['c6', 'f7', 'd7']],
          ['Nxe5', 'Accepts the gift.', ['c4', 'd3', 'f3']],
          ['d4', 'Kicks the e5 knight immediately with tempo!', ['c5', 'e5']],
          ['Ng6', 'Retreats under fire—now White’s center rolls.', ['e5', 'f4']],
          ['e5', 'Hunts the second knight right away!', ['d6', 'f6']],
          ['Ng8', 'Forced all the way back to its starting square!', ['e7', 'f6']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'hal_q1',
        type: 'mcq',
        question: 'How much material does White sacrifice on move 4 of the Halloween Gambit (4.Nxe5)?',
        options: ['A knight for a pawn', 'Two pawns', 'A rook', 'A bishop for nothing'],
        correctAnswer: 'A knight for a pawn',
        explanation: 'White gives up a full knight on e5 to seize massive central space and push both Black knights back.',
      },
    ],
  }),

  makeOpening({
    id: 'grob_opening',
    name: 'Grob Opening',
    eco: 'A00',
    side: 'White',
    difficulty: 'Advanced',
    category: 'Rare Offbeat Lines',
    summary:
      'Chess’s most infamous eccentric opening: 1.g4! Violating classical principles deliberately to drag opponents into bizarre diagonal traps and unchartable chaos.',
    keyIdeas: [
      'Attack d5 from the g2 fianchetto',
      'Exploit tactical traps on c6 and b7',
      'Survive severe kingside exposure',
      'Master hyper-unbalanced tactical battles',
    ],
    tags: ['Ultra-Rare', 'Flank', 'Eccentric', 'Trap'],
    premium: true,
    coursePriceCents: 399,
    promoTag: 'Rare • Pro',
    popularityNote:
      'Statistically one of the rarest openings at Grandmaster level, famous for baffling unprepared opponents with razor-sharp traps.',
    variations: [
      {
        id: 'grob_spike',
        name: 'Grob Spike Attack (2.Bg2)',
        eco: 'A00',
        difficulty: 'Advanced',
        kind: 'Advanced Line',
        objective: 'Create ferocious long-diagonal fire against b7 and the queenside while avoiding collapse.',
        description: 'Maximum asymmetry straight from move 1.',
        moves: [
          ['g4', 'The infamous Grob! Seeks instant psychological and tactical shock.', ['f5', 'h5']],
          ['d5', 'The most principled classical refutation.', ['c4', 'e4', 'g4']],
          ['Bg2', 'Ignores g4 entirely—aiming a laser straight down h1–a8.', ['f3', 'e4', 'd5']],
          ['Bxg4', 'Takes the free pawn with attack.', ['f3', 'e2']],
          ['c4', 'Immediately strikes at d5 and b7!', ['d5', 'b5']],
          ['c6', 'Tries to brace the long diagonal.', ['d5', 'b5']],
          ['cxd5', 'Opens files around Black’s queenside.', ['c6', 'e6']],
          ['cxd5', 'Recaptures cleanly.', ['c4', 'e4']],
          ['Qb3', 'Simultaneously hits b7 and d5—chaos erupts!', ['b7', 'd5']],
          ['Nf6', 'Develops while tempting White to grab b7.', ['e4', 'd5']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'grob_q1',
        type: 'mcq',
        question: 'In the Grob Opening (1.g4 d5 2.Bg2 Bxg4), what is White’s thematic counterstrike?',
        options: ['3.c4 attacking d5 and b7', '3.h3', '3.f4', '3.Nf3'],
        correctAnswer: '3.c4 attacking d5 and b7',
        explanation: '3.c4 unleashes Bg2 along the long diagonal toward d5, b7, and the a8 rook.',
      },
    ],
  }),

  makeOpening({
    id: 'sokolsky_opening',
    name: 'Sokolsky Opening (Polish)',
    eco: 'A00',
    side: 'White',
    difficulty: 'Advanced',
    category: 'Rare Offbeat Lines',
    summary:
      'Known affectionately as the Orangutan, 1.b4 launches a rare queenside flank campaign that sidesteps every mainline theory book from move 1.',
    keyIdeas: [
      'Fianchetto Bb2 to target e5 and g7',
      'Expand quickly on the queenside with b4-b5',
      'Create unusual diagonal pins and crossfires',
      'Outplay opponents in uncharted territory',
    ],
    tags: ['Rare', 'Flank', 'Offbeat', 'Creative'],
    premium: false,
    coursePriceCents: 0,
    promoTag: 'Rare • Advanced',
    popularityNote:
      'Played sporadically by Tartakower and creative grandmasters to dodge mainstream preparation; very rare at club level.',
    variations: [
      {
        id: 'sokolsky_main',
        name: 'Orangutan Long Diagonal',
        eco: 'A00',
        difficulty: 'Advanced',
        kind: 'Mainline',
        objective: 'Pressure e5 and undermine Black’s central stability from the queenside flank.',
        description: 'Unusual piece harmony centered around b4 and Bb2.',
        moves: [
          ['b4', 'The Sokolsky / Orangutan flank push—immediately unusual!', ['a5', 'c5']],
          ['e5', 'Takes space and attacks b4 right away.', ['d4', 'f4', 'b4']],
          ['Bb2', 'Ignores b4 and counterattacks e5 on the long diagonal!', ['e5', 'f6', 'g7']],
          ['f6', 'Defends e5 rigidly at the cost of weakening the e8–h5 diagonal.', ['e5', 'g5']],
          ['b5', 'Locks space and prepares a4/c4 flank play.', ['a6', 'c6']],
          ['d5', 'Builds a classic central pawn duo.', ['c4', 'e4']],
          ['e3', 'Prepares c4 and Nf3 quietly.', ['d4', 'f4']],
          ['Be6', 'Develops the bishop while supporting d5.', ['c4', 'd5']],
          ['Nf3', 'Develops toward the e5 and d4 fight.', ['e5', 'd4']],
          ['Bd6', 'Aims toward White’s kingside.', ['e5', 'f4']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'sok_q1',
        type: 'mcq',
        question: 'What nickname is famously associated with the Sokolsky / Polish Opening (1.b4)?',
        options: ['The Orangutan', 'The Hippo', 'The Dragon', 'The Hedgehog'],
        correctAnswer: 'The Orangutan',
        explanation: 'Grandmaster Savielly Tartakower coined the name “Orangutan” after visiting a zoo before a 1924 tournament game.',
      },
    ],
  }),

  makeOpening({
    id: 'chigorin_defense',
    name: 'Chigorin Defense',
    eco: 'D07',
    side: 'Black',
    difficulty: 'Advanced',
    category: 'Uncommon Defenses (1.d4)',
    summary:
      'Break classical dogma against the Queen’s Gambit by blocking your own c-pawn with 2...Nc6—trading bishop-pair rights for ferocious dynamic piece play.',
    keyIdeas: [
      'Attack d4 directly with ...Nc6 and ...e5',
      'Trade bishops for active knight outposts',
      'Create wild imbalances right from move 2',
      'Demand concrete calculation over static rules',
    ],
    tags: ['Rare', 'Dynamic', 'Imbalanced', 'Unorthodox'],
    premium: false,
    coursePriceCents: 0,
    promoTag: 'Rare • Advanced',
    popularityNote:
      'Revived occasionally by Alexander Morozevich; rare in mainstream play because its unconventional rules demand deep mastery.',
    variations: [
      {
        id: 'chigorin_main',
        name: '3.Nf3 Mainline',
        eco: 'D07',
        difficulty: 'Advanced',
        kind: 'Mainline',
        objective: 'Activate ...Bg4 and ...e5 rapidly to challenge White’s classical center.',
        description: 'A sharp ideological battle: bishop pair vs explosive piece harmony.',
        moves: [
          ['d4', 'Controls e5.', ['e5', 'c5']],
          ['d5', 'Meets the center squarely.', ['c4', 'e4']],
          ['c4', 'Queen’s Gambit.', ['d5', 'b5']],
          ['Nc6', 'The defiant Chigorin Defense—putting knight before c-pawn!', ['d4', 'e5']],
          ['Nf3', 'Develops cleanly and guards d4.', ['d4', 'e5']],
          ['Bg4', 'Immediately pressures f3 and indirectly destabilizes d4.', ['f3', 'e2']],
          ['cxd5', 'Opens central tension.', ['d5']],
          ['Qxd5', 'Wait—if White plays Nc3, Black prepares ...e5 or ...Bxf3.', ['d4', 'c4', 'e4']],
          ['Nc3', 'Develops with direct tempo on Black’s queen.', ['d5', 'e4']],
          ['Qa5', 'Keeps intense pressure along the a5–e1 diagonal.', ['c3', 'e1']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'chi_q1',
        type: 'mcq',
        question: 'Which classical rule does the Chigorin Defense (1.d4 d5 2.c4 Nc6) intentionally break?',
        options: ['Blocking the c-pawn with a knight in Queen’s Pawn openings', 'Moving the king early', 'Fianchettoing both bishops', 'Castling queenside'],
        correctAnswer: 'Blocking the c-pawn with a knight in Queen’s Pawn openings',
        explanation: 'Chigorin prioritizes instant piece fire against d4 and e5 over moving the c-pawn first.',
      },
    ],
  }),

  makeOpening({
    id: 'englund_gambit',
    name: 'Englund Gambit',
    eco: 'A40',
    side: 'Black',
    difficulty: 'Advanced',
    category: 'Uncommon Gambits (1.d4)',
    summary:
      'An infamous, ultra-rare gambit meeting 1.d4 with 1...e5! Strategically dubious against perfection, yet packed with venomous mating nets that crush careless play.',
    keyIdeas: [
      'Sacrifice the e-pawn on move 1',
      'Weave ...Qe7, ...Qb4+, and ...Bb4 threats',
      'Exploit back-rank mate illusions on c1/b2',
      'Walk a razor-thin tightrope for initiative',
    ],
    tags: ['Ultra-Rare', 'Gambit', 'Trap', 'High-Risk'],
    premium: true,
    coursePriceCents: 399,
    promoTag: 'Rare • Pro',
    popularityNote:
      'Rarely played in classical tournaments because White gains a real edge with best defense, yet notorious in fast games for devastating traps.',
    variations: [
      {
        id: 'englund_main_trap',
        name: 'Classic Back-Rank Trap Line',
        eco: 'A40',
        difficulty: 'Advanced',
        kind: 'Trap',
        objective: 'Spot the exact tactical sequence threatening b2, e5, and back-rank mate on c1.',
        description: 'Pure tactical venom against automatic developing moves.',
        moves: [
          ['d4', 'Classical central advance.', ['e5', 'c5']],
          ['e5', 'The audacious Englund Gambit on move 1!', ['d4', 'f4']],
          ['dxe5', 'Accepts the gift.', ['f6', 'd6']],
          ['Nc6', 'Immediately targets e5.', ['e5', 'd4']],
          ['Nf3', 'Natural developing defense.', ['e5', 'd4']],
          ['Qe7', 'Increases pressure on e5.', ['e5', 'e1']],
          ['Bf4', 'Defends e5 naturally—falling toward the trap.', ['e5', 'c7']],
          ['Qb4+', 'Triple fork! Checks king, attacks Bf4, and hits b2!', ['e1', 'f4', 'b2']],
          ['Bd2', 'Blocks check and attacks queen.', ['b4', 'e3']],
          ['Qxb2', 'Swoops in on the rook on a1!', ['a1', 'c1']],
          ['Bc3', 'Seems to trap the queen cleanly...', ['b2', 'd4']],
          ['Bb4', 'Shocking pin! Threatens ...Qxc3+ or ...Bxc3+!', ['c3', 'e1']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'eng_q1',
        type: 'mcq',
        question: 'In the Englund Gambit trap (1.d4 e5 2.dxe5 Nc6 3.Nf3 Qe7 4.Bf4), what triple threat does 4...Qb4+ create?',
        options: ['Check, attack on f4 bishop, and attack on b2', 'Forking queen and rook', 'Pinning the knight', 'Threatening smothered mate'],
        correctAnswer: 'Check, attack on f4 bishop, and attack on b2',
        explanation: '4...Qb4+ immediately strains White’s queenside and prepares ...Qxb2 followed by ...Bb4!',
      },
    ],
  }),

  makeOpening({
    id: 'blackmar_diemer_gambit',
    name: 'Blackmar-Diemer Gambit',
    eco: 'D00',
    side: 'White',
    difficulty: 'Advanced',
    category: 'Uncommon Gambits (1.d4)',
    summary:
      'Turn quiet 1.d4 games into pure Romantic fireworks by throwing away the e4 and f3 pawns for blazing open files, rapid castling, and brutal kingside attacks.',
    keyIdeas: [
      'Open the f-file with f3 early',
      'Trade into overwhelming development leads',
      'Launch sacrifices against h7 and f7',
      'Calculate precise mating nets before recovery',
    ],
    tags: ['Rare', 'Gambit', 'Attacking', 'Romantic'],
    premium: true,
    coursePriceCents: 399,
    promoTag: 'Rare • Pro',
    popularityNote:
      'Cult-classic gambit adored by attacking club experts; extremely rare at elite level because Black’s extra pawn demands perfect calculation.',
    variations: [
      {
        id: 'bdg_accepted',
        name: 'BDG Accepted (4...exf3)',
        eco: 'D00',
        difficulty: 'Advanced',
        kind: 'Advanced Line',
        objective: 'Open the f-file completely and swarm Black’s king with Nxf3, Bd3, O-O, and Bg5.',
        description: 'Pure sacrificial initiative—every piece leaps straight into attack.',
        moves: [
          ['d4', 'Claims center.', ['e5', 'c5']],
          ['d5', 'Solid reply.', ['c4', 'e4']],
          ['e4', 'Immediate gambit strike!', ['d5', 'f5']],
          ['dxe4', 'Takes the pawn.', ['d3', 'f3']],
          ['Nc3', 'Develops while hitting e4.', ['e4', 'd5']],
          ['Nf6', 'Defends e4 naturally.', ['e4', 'd5']],
          ['f3', 'The signature Blackmar-Diemer Gambit move ripping open the f-file!', ['e4', 'g4']],
          ['exf3', 'Accepts the full gambit.', ['g2', 'e2']],
          ['Nxf3', 'Awesome lead in development and wide-open f-file!', ['e5', 'g5']],
          ['Bg4', 'Challenges the dangerous f3 knight.', ['f3', 'e2']],
          ['h3', 'Questions the bishop aggressively.', ['g4']],
          ['Bh5', 'Keeps the pin alive as White readies g4/Ne5 fireworks.', ['f3', 'e2']],
        ],
      },
    ],
    quizzes: [
      {
        id: 'bdg_q1',
        type: 'mcq',
        question: 'Which pawn break on move 4 defines the Blackmar-Diemer Gambit after 1.d4 d5 2.e4 dxe4 3.Nc3 Nf6?',
        options: ['4.f3', '4.c4', '4.Bg5', '4.Bc4'],
        correctAnswer: '4.f3',
        explanation: '4.f3 cracks open the f-file so White’s pieces swarm out with massive development lead.',
      },
    ],
  }),
];
