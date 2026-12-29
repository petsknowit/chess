import React, { useMemo, useState } from 'react';
import { CheckCircle2, HelpCircle, Play, RotateCcw } from 'lucide-react';
import { PIECE_GUIDES, type PieceType } from '../../chess/beginnerCurriculum.ts';
import type { BoardPreferences } from '../../chess/types.ts';
import { InteractiveLessonBoard, type BoardPieceMap } from './InteractiveLessonBoard.tsx';

export interface LessonComponentProps {
  preferences: BoardPreferences;
  onActivityReady: (ready: boolean) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function isLightSquare(sq: string): boolean {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]);
  return (f + r) % 2 === 0;
}

const CORNERS = new Set(['a1', 'a8', 'h1', 'h8']);
const CENTER = new Set(['d4', 'd5', 'e4', 'e5']);

/* ================= LESSON 1: INTRODUCTION TO CHESS ================= */
export const Lesson1Intro: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [step, setStep] = useState(0);
  const [found, setFound] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [quizAnswer, setQuizAnswer] = useState<string | null>(null);

  const tasks = [
    { label: 'Click any LIGHT square', check: (sq: string) => isLightSquare(sq), hint: 'Light squares are the brighter cream/slate squares.' },
    { label: 'Click any DARK square', check: (sq: string) => !isLightSquare(sq), hint: 'Dark squares alternate with light squares.' },
    { label: 'Click any CORNER square', check: (sq: string) => CORNERS.has(sq), hint: 'Try a1, a8, h1, or h8!' },
    { label: 'Click one of the 4 CENTER squares', check: (sq: string) => CENTER.has(sq), hint: 'Look right in the middle: d4, d5, e4, or e5.' },
  ];

  const handleSquareClick = (sq: string) => {
    if (step >= tasks.length) return;
    if (tasks[step].check(sq)) {
      const nextFound = [...found, sq];
      setFound(nextFound);
      setFeedback(`Nice! ${sq} is correct.`);
      if (step + 1 === tasks.length) {
        onActivityReady(true);
      }
      setStep((s) => s + 1);
    } else {
      setFeedback(`Not quite — ${sq} didn't match. ${tasks[step].hint}`);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-4 text-sm leading-relaxed text-[#CBD5E1]">
          <p className="font-semibold text-white">Welcome to the 64-square battlefield!</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#AAB7C9]">
            <li>Two players take turns: <strong className="text-white">White always moves first</strong>.</li>
            <li>The board has <strong className="text-white">8 horizontal rows (ranks 1–8)</strong> and <strong className="text-white">8 vertical columns (files a–h)</strong>.</li>
            <li>That makes <strong className="text-white">64 alternating light and dark squares</strong>.</li>
            <li>The objective is to <strong className="text-[#E5B85C]">checkmate</strong> the opponent&apos;s king — never to capture it.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-[#E5B85C]/40 bg-[#182235] p-4">
          <p className="text-xs font-semibold tracking-wider text-[#E5B85C] uppercase">
            Interactive Activity ({Math.min(step, tasks.length)}/{tasks.length})
          </p>
          <p className="mt-1.5 text-sm font-bold text-white">
            {step < tasks.length ? tasks[step].label : 'Great job! You explored the whole board.'}
          </p>
          {feedback && (
            <p className="mt-2 text-xs text-[#22C55E]">{feedback}</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5B85C]">
            <HelpCircle className="h-3.5 w-3.5" /> Quick Check
          </div>
          <p className="mt-1 text-xs text-white">Who always makes the first move in chess?</p>
          <div className="mt-2 flex gap-2">
            {['White', 'Black', 'Coin flip'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setQuizAnswer(opt)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  quizAnswer === opt
                    ? opt === 'White'
                      ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#DCFCE7]'
                      : 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                    : 'border-slate-600 text-[#CBD5E1] hover:border-[#E5B85C]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          {quizAnswer && (
            <p className={`mt-2 text-xs ${quizAnswer === 'White' ? 'text-[#22C55E]' : 'text-[#FCA5A5]'}`}>
              {quizAnswer === 'White'
                ? 'Correct! White always moves first.'
                : 'Close! In standard chess, White always makes the very first move.'}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[400px] lg:col-span-6">
        <InteractiveLessonBoard
          pieces={{ e1: { type: 'k', color: 'w' }, e8: { type: 'k', color: 'b' } }}
          preferences={preferences}
          successSquares={found}
          highlightSquares={step === 3 ? ['d4', 'd5', 'e4', 'e5'] : step === 2 ? ['a1', 'a8', 'h1', 'h8'] : []}
          onSquareClick={handleSquareClick}
          showCoords
        />
      </div>
    </div>
  );
};

/* ================= LESSON 2: LEARN THE CHESS PIECES ================= */
export const Lesson2Pieces: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [selected, setSelected] = useState<PieceType>('k');
  const [visited, setVisited] = useState<Set<PieceType>>(new Set(['k']));
  const [quizAnswer, setQuizAnswer] = useState<string | null>(null);

  const piece = PIECE_GUIDES.find((p) => p.type === selected) || PIECE_GUIDES[0];

  const handleSelect = (t: PieceType) => {
    setSelected(t);
    const next = new Set(visited);
    next.add(t);
    setVisited(next);
    if (next.size >= 4) onActivityReady(true);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7">
        <p className="text-xs text-[#AAB7C9]">
          Click each of the six chess pieces below to inspect how many you start with, its point value, and how it helps you win ({visited.size}/6 viewed).
        </p>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PIECE_GUIDES.map((g) => {
            const active = g.type === selected;
            const seen = visited.has(g.type);
            return (
              <button
                key={g.type}
                type="button"
                onClick={() => handleSelect(g.type)}
                className={`rounded-xl border p-2.5 text-center transition ${
                  active
                    ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-white'
                    : seen
                      ? 'border-[#22C55E]/40 bg-[#202D42] text-[#CBD5E1]'
                      : 'border-slate-700 bg-[#182235] text-[#AAB7C9] hover:border-slate-500'
                }`}
              >
                <span className="block text-sm font-bold">{g.name}</span>
                <span className="mt-0.5 block text-[10px] text-[#E5B85C]">{g.points.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-bold text-white">{piece.name}</h3>
            <span className="rounded-lg bg-[#E5B85C]/15 px-2.5 py-1 font-mono text-xs font-semibold text-[#E5B85C]">
              {piece.points}
            </span>
          </div>
          <p className="mt-1 text-xs font-semibold text-[#22C55E]">Starting army: {piece.startCount}</p>
          <p className="mt-3 text-sm text-[#CBD5E1]">
            <strong className="text-white">How it moves:</strong> {piece.moveSummary}
          </p>
          <p className="mt-2 text-sm text-[#AAB7C9]">
            <strong className="text-white">Why it&apos;s useful:</strong> {piece.whyUseful}
          </p>
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-4">
          <p className="text-xs font-semibold text-[#E5B85C]">Quick Check</p>
          <p className="mt-1 text-xs text-white">Which piece starts with 8 copies on the board?</p>
          <div className="mt-2 flex gap-2">
            {['Knight', 'Pawn', 'Bishop'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setQuizAnswer(opt)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  quizAnswer === opt
                    ? opt === 'Pawn'
                      ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#DCFCE7]'
                      : 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                    : 'border-slate-600 text-[#CBD5E1]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[360px] lg:col-span-5">
        <InteractiveLessonBoard
          pieces={piece.demoFenPieces}
          preferences={preferences}
          legalTargets={piece.demoTargets}
          interactive={false}
          showCoords
        />
      </div>
    </div>
  );
};

/* ================= LESSON 3: HOW EACH PIECE MOVES ================= */
interface PieceMoveStage {
  type: PieceType;
  label: string;
  start: string;
  explanation: string;
  targets: string[];
  demoTo: string;
  hint: string;
}

const MOVE_STAGES: PieceMoveStage[] = [
  {
    type: 'q',
    label: 'Queen',
    start: 'd4',
    explanation: 'The Queen moves horizontally, vertically, and diagonally any number of squares.',
    targets: [
      'd5', 'd6', 'd7', 'd8', 'd3', 'd2', 'd1',
      'a4', 'b4', 'c4', 'e4', 'f4', 'g4', 'h4',
      'a7', 'b6', 'c5', 'e3', 'f2', 'g1',
      'a1', 'b2', 'c3', 'e5', 'f6', 'g7', 'h8',
    ],
    demoTo: 'h8',
    hint: 'Click or drag the Queen to any green-dotted square in a straight or diagonal line.',
  },
  {
    type: 'r',
    label: 'Rook',
    start: 'd4',
    explanation: 'The Rook moves horizontally and vertically in straight lines.',
    targets: ['d5', 'd6', 'd7', 'd8', 'd3', 'd2', 'd1', 'a4', 'b4', 'c4', 'e4', 'f4', 'g4', 'h4'],
    demoTo: 'd8',
    hint: 'Move the Rook straight along the 4th rank or the d-file (no diagonals!).',
  },
  {
    type: 'b',
    label: 'Bishop',
    start: 'd4',
    explanation: 'The Bishop moves diagonally and stays on the same color square all game.',
    targets: ['a7', 'b6', 'c5', 'e3', 'f2', 'g1', 'a1', 'b2', 'c3', 'e5', 'f6', 'g7', 'h8'],
    demoTo: 'g7',
    hint: 'Move the Bishop diagonally along either highlighted diagonal.',
  },
  {
    type: 'n',
    label: 'Knight',
    start: 'd4',
    explanation: 'The Knight moves in an L-shape (2 squares one way + 1 square sideways) and jumps right over other pieces!',
    targets: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'],
    demoTo: 'f5',
    hint: 'Jump 2 squares in one direction and 1 square to the side — e.g., d4 to f5 or e6.',
  },
  {
    type: 'p',
    label: 'Pawn',
    start: 'e2',
    explanation: 'A Pawn moves forward 1 square, can move 2 squares from its starting row, and captures diagonally.',
    targets: ['e3', 'e4'],
    demoTo: 'e4',
    hint: 'Move the pawn straight forward to e3 or e4!',
  },
  {
    type: 'k',
    label: 'King',
    start: 'e4',
    explanation: 'The King moves 1 square in any direction — as long as the square is not under attack.',
    targets: ['d5', 'e5', 'f5', 'd4', 'f4', 'd3', 'e3', 'f3'],
    demoTo: 'f5',
    hint: 'Move the King just one square next to e4.',
  },
];

export const Lesson3Movement: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [idx, setIdx] = useState(0);
  const [completed, setCompleted] = useState<Set<PieceType>>(new Set());
  const [piecePos, setPiecePos] = useState<string>(MOVE_STAGES[0].start);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const stage = MOVE_STAGES[idx];

  const selectStage = (nextIdx: number) => {
    setIdx(nextIdx);
    setPiecePos(MOVE_STAGES[nextIdx].start);
    setLastMove(null);
    setFeedback(null);
  };

  const pieces = useMemo<BoardPieceMap>(() => {
    const map: BoardPieceMap = {
      [piecePos]: { type: stage.type, color: 'w' },
    };
    // Add decorative blocker pawns for Knight demo to prove jumping!
    if (stage.type === 'n') {
      map['d5'] = { type: 'p', color: 'w' };
      map['e4'] = { type: 'p', color: 'w' };
      map['d3'] = { type: 'p', color: 'w' };
      map['c4'] = { type: 'p', color: 'w' };
    }
    return map;
  }, [piecePos, stage.type]);

  const handleMove = (from: string, to: string) => {
    if (from !== piecePos) return;
    if (stage.targets.includes(to)) {
      setPiecePos(to);
      setLastMove({ from, to });
      const next = new Set(completed);
      next.add(stage.type);
      setCompleted(next);
      setFeedback({ ok: true, text: `Awesome! Your ${stage.label} legally moved from ${from} to ${to}.` });
      if (next.size === MOVE_STAGES.length) {
        onActivityReady(true);
      }
    } else {
      setFeedback({ ok: false, text: `Oops — the ${stage.label} can't move to ${to}. ${stage.hint}` });
    }
  };

  const playDemo = () => {
    setPiecePos(stage.start);
    setLastMove(null);
    setTimeout(() => {
      setPiecePos(stage.demoTo);
      setLastMove({ from: stage.start, to: stage.demoTo });
      setFeedback({
        ok: true,
        text: `Example: ${stage.label} slides from ${stage.start} to ${stage.demoTo}. Now click Reset and try it yourself!`,
      });
    }, 350);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {MOVE_STAGES.map((s, i) => {
          const done = completed.has(s.type);
          const active = i === idx;
          return (
            <button
              key={s.type}
              type="button"
              onClick={() => selectStage(i)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
                  : done
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#DCFCE7]'
                    : 'border-slate-700 bg-[#182235] text-[#CBD5E1]'
              }`}
            >
              {done && <CheckCircle2 className="h-3.5 w-3.5" />}
              {s.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-5">
            <h3 className="text-lg font-bold text-white">
              Moving the {stage.label} ({completed.size}/{MOVE_STAGES.length} mastered)
            </h3>
            <p className="mt-2 text-sm text-[#CBD5E1]">{stage.explanation}</p>
            <p className="mt-2 text-xs text-[#E5B85C]">{stage.hint}</p>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={playDemo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5B85C]/50 bg-[#E5B85C]/15 px-3 py-1.5 text-xs font-semibold text-[#E5B85C]"
              >
                <Play className="h-3.5 w-3.5" /> Animate Example
              </button>
              <button
                type="button"
                onClick={() => {
                  setPiecePos(stage.start);
                  setLastMove(null);
                  setFeedback(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-[#CBD5E1]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Piece
              </button>
              {idx < MOVE_STAGES.length - 1 && completed.has(stage.type) && (
                <button
                  type="button"
                  onClick={() => selectStage(idx + 1)}
                  className="rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-[#101827]"
                >
                  Next Piece →
                </button>
              )}
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                feedback.ok
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/15 text-[#DCFCE7]'
                  : 'border-[#EF4444]/40 bg-[#EF4444]/15 text-[#FCA5A5]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {completed.size < MOVE_STAGES.length && (
            <p className="text-xs text-[#AAB7C9]">
              Move every piece at least once to unlock Continue — or click <strong className="text-white">Skip Lesson</strong> anytime.
            </p>
          )}
        </div>

        <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
          <InteractiveLessonBoard
            pieces={pieces}
            preferences={preferences}
            selectedSquare={piecePos}
            legalTargets={piecePos === stage.start ? stage.targets : []}
            lastMove={lastMove}
            onPieceMove={handleMove}
            onSquareClick={(sq) => {
              if (sq !== piecePos) handleMove(piecePos, sq);
            }}
            showCoords
          />
        </div>
      </div>
    </div>
  );
};

/* ================= LESSON 4: CAPTURING OPPONENT PIECES ================= */
export const Lesson4Captures: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [done, setDone] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const challenges = [
    {
      title: 'Rook Capture',
      desc: 'Click or drag the White Rook on d4 to capture the Black Knight in a straight line (it cannot jump through the pawn!).',
      pieces: { d4: { type: 'r', color: 'w' }, d7: { type: 'n', color: 'b' }, f4: { type: 'p', color: 'w' }, h4: { type: 'b', color: 'b' } } as BoardPieceMap,
      from: 'd4',
      legal: ['d5', 'd6', 'd7', 'd3', 'd2', 'd1', 'c4', 'b4', 'a4', 'e4'],
      target: 'd7',
    },
    {
      title: 'Knight Jumping Capture',
      desc: 'The Knight is the only piece that can jump over blockers! Capture the Black Queen on f5.',
      pieces: { d4: { type: 'n', color: 'w' }, e4: { type: 'p', color: 'w' }, d5: { type: 'p', color: 'b' }, f5: { type: 'q', color: 'b' } } as BoardPieceMap,
      from: 'd4',
      legal: ['c6', 'e6', 'f5', 'f3', 'e2', 'c2', 'b3', 'b5'],
      target: 'f5',
    },
    {
      title: 'Pawn Diagonal Capture',
      desc: 'Pawns march straight forward, but they capture ONE square diagonally! Capture the Black pawn on f5.',
      pieces: { e4: { type: 'p', color: 'w' }, e5: { type: 'p', color: 'b' }, f5: { type: 'p', color: 'b' } } as BoardPieceMap,
      from: 'e4',
      legal: ['f5'],
      target: 'f5',
    },
  ];

  const c = challenges[challengeIdx];

  const handleMove = (from: string, to: string) => {
    if (from === c.from && to === c.target) {
      const next = Array.from(new Set([...done, challengeIdx]));
      setDone(next);
      setFeedback(`Captured! Your piece landed right on ${to}.`);
      if (next.length === challenges.length) onActivityReady(true);
    } else if (to === 'h4' && challengeIdx === 0) {
      setFeedback('The White pawn on f4 blocks the Rook — rooks cannot jump over pieces!');
    } else {
      setFeedback('Not a legal capture here — aim for the red-ringed enemy piece.');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="flex gap-2">
          {challenges.map((ch, i) => (
            <button
              key={ch.title}
              type="button"
              onClick={() => {
                setChallengeIdx(i);
                setFeedback(null);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                i === challengeIdx
                  ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
                  : done.includes(i)
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#DCFCE7]'
                    : 'border-slate-700 bg-[#182235] text-[#CBD5E1]'
              }`}
            >
              {ch.title}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-5">
          <h3 className="text-lg font-bold text-white">{c.title}</h3>
          <p className="mt-2 text-sm text-[#CBD5E1]">{c.desc}</p>
          {feedback && (
            <p className={`mt-3 text-xs font-semibold ${feedback.startsWith('Captured') ? 'text-[#22C55E]' : 'text-[#FCA5A5]'}`}>
              {feedback}
            </p>
          )}
          {done.includes(challengeIdx) && challengeIdx < challenges.length - 1 && (
            <button
              type="button"
              onClick={() => {
                setChallengeIdx((i) => i + 1);
                setFeedback(null);
              }}
              className="mt-3 rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-bold text-[#101827]"
            >
              Next Capture →
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
        <InteractiveLessonBoard
          pieces={c.pieces}
          preferences={preferences}
          selectedSquare={c.from}
          legalTargets={c.legal}
          onPieceMove={handleMove}
          onSquareClick={(sq) => handleMove(c.from, sq)}
          showCoords
        />
      </div>
    </div>
  );
};

/* ================= LESSON 5: UNDERSTANDING CHECK ================= */
export const Lesson5Check: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [escaped, setEscaped] = useState(false);
  const [quiz, setQuiz] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pieces: BoardPieceMap = escaped
    ? { f1: { type: 'k', color: 'w' }, e7: { type: 'r', color: 'b' }, d2: { type: 'p', color: 'w' } }
    : { e1: { type: 'k', color: 'w' }, e7: { type: 'r', color: 'b' }, d2: { type: 'p', color: 'w' } };

  const handleMove = (from: string, to: string) => {
    if (from === 'e1' && ['d1', 'f1'].includes(to)) {
      setEscaped(true);
      setFeedback(`Safe! Stepping sideways to ${to} gets the King off the attacked e-file.`);
      onActivityReady(true);
    } else {
      setFeedback('Staying on the e-file keeps the King in check from the Black Rook!');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-5 text-sm text-[#CBD5E1]">
          <p className="font-bold text-white">
            &ldquo;Check happens when your king is under attack by an opponent&apos;s piece.&rdquo;
          </p>
          <p className="mt-2 text-xs text-[#AAB7C9]">You MUST immediately resolve check in one of three ways:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-[#CBD5E1]">
            <li><strong className="text-white">Move</strong> the king to a safe square.</li>
            <li><strong className="text-white">Capture</strong> the attacking piece.</li>
            <li><strong className="text-white">Block</strong> the attack with another piece (when possible).</li>
          </ol>
        </div>

        <div className="rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-xs text-[#FCA5A5]">
          {escaped
            ? 'Well done! Your King escaped check.'
            : 'Your King on e1 is IN CHECK from the Black Rook on e7! Move the King to d1 or f1 to escape.'}
        </div>

        {feedback && <p className="text-xs font-semibold text-[#22C55E]">{feedback}</p>}

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-4">
          <p className="text-xs font-semibold text-[#E5B85C]">Quick Check</p>
          <p className="mt-1 text-xs text-white">Can you ignore check and move a random pawn instead?</p>
          <div className="mt-2 flex gap-2">
            {['No, never', 'Yes, once'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setQuiz(opt)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  quiz === opt
                    ? opt === 'No, never'
                      ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#DCFCE7]'
                      : 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                    : 'border-slate-600 text-[#CBD5E1]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
        <InteractiveLessonBoard
          pieces={pieces}
          preferences={preferences}
          selectedSquare={escaped ? null : 'e1'}
          dangerSquares={escaped ? [] : ['e1', 'e2', 'e3', 'e4', 'e5', 'e6']}
          legalTargets={escaped ? [] : ['d1', 'f1']}
          arrows={escaped ? [] : [{ from: 'e7', to: 'e1', color: '#EF4444' }]}
          onPieceMove={handleMove}
          onSquareClick={(sq) => !escaped && handleMove('e1', sq)}
          showCoords
        />
      </div>
    </div>
  );
};

// Keep RANKS referenced cleanly
export const _RANKS_REF = RANKS;
