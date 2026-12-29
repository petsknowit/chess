import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move } from 'chess.js';
import {
  CheckCircle2,
  Crown,
  Lightbulb,
  MessageCircleQuestion,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { BoardPreferences } from '../../chess/types.ts';
import type { LessonComponentProps } from './beginnerLessonsA.tsx';
import { InteractiveLessonBoard, type BoardPieceMap } from './InteractiveLessonBoard.tsx';
import { ChessBoard } from './ChessBoard.tsx';

/* ================= LESSON 6: UNDERSTANDING CHECKMATE ================= */
export const Lesson6Checkmate: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});

  const cases: {
    name: string;
    answer: 'Safe' | 'Check' | 'Checkmate';
    explain: string;
    pieces: BoardPieceMap;
    danger: string[];
    arrows?: { from: string; to: string; color?: string }[];
  }[] = [
    {
      name: 'Position 1: Back-Rank Trap',
      answer: 'Checkmate',
      explain: 'Black King on g8 is attacked by the Rook on e8 and boxed in by its own pawns on f7, g7, h7. No legal escape!',
      pieces: { g8: { type: 'k', color: 'b' }, f7: { type: 'p', color: 'b' }, g7: { type: 'p', color: 'b' }, h7: { type: 'p', color: 'b' }, e8: { type: 'r', color: 'w' }, g1: { type: 'k', color: 'w' } },
      danger: ['g8', 'f8', 'h8'],
      arrows: [{ from: 'e8', to: 'g8', color: '#EF4444' }],
    },
    {
      name: 'Position 2: Open Escape',
      answer: 'Check',
      explain: 'The King on g8 is attacked by the Rook, BUT it can safely step down to f7 or h7 because no pawns block it!',
      pieces: { g8: { type: 'k', color: 'b' }, e8: { type: 'r', color: 'w' }, g1: { type: 'k', color: 'w' } },
      danger: ['g8'],
      arrows: [{ from: 'e8', to: 'g8', color: '#EF4444' }],
    },
    {
      name: 'Position 3: Calm King',
      answer: 'Safe',
      explain: 'No enemy piece is attacking the Black King on g8.',
      pieces: { g8: { type: 'k', color: 'b' }, f7: { type: 'p', color: 'b' }, g7: { type: 'p', color: 'b' }, h7: { type: 'p', color: 'b' }, d4: { type: 'b', color: 'w' }, g1: { type: 'k', color: 'w' } },
      danger: [],
    },
  ];

  const cur = cases[idx];
  const chosen = answers[idx];

  const handlePick = (val: string) => {
    const next = { ...answers, [idx]: val };
    setAnswers(next);
    const correctCount = cases.filter((c, i) => next[i] === c.answer).length;
    if (correctCount >= 2) onActivityReady(true);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-5 text-sm text-[#CBD5E1]">
          <p className="font-bold text-white">
            &ldquo;Checkmate happens when the king is under attack and there is no legal move that can save it.&rdquo;
          </p>
          <p className="mt-2 text-xs text-[#AAB7C9]">
            Checkmate ends the game immediately. Remember: <strong className="text-[#E5B85C]">the king is never actually captured</strong>.
          </p>
        </div>

        <div className="flex gap-2">
          {cases.map((c, i) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setIdx(i)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                i === idx
                  ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
                  : answers[i] === c.answer
                    ? 'border-[#22C55E]/50 bg-[#22C55E]/15 text-[#DCFCE7]'
                    : 'border-slate-700 bg-[#182235] text-[#CBD5E1]'
              }`}
            >
              Case {i + 1}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-4">
          <p className="text-sm font-bold text-white">{cur.name}</p>
          <p className="mt-1 text-xs text-[#AAB7C9]">Is the Black King Safe, in Check, or Checkmated?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['Safe', 'Check', 'Checkmate'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handlePick(opt)}
                className={`rounded-lg border px-4 py-2 text-xs font-bold ${
                  chosen === opt
                    ? opt === cur.answer
                      ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#DCFCE7]'
                      : 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                    : 'border-slate-600 text-[#CBD5E1] hover:border-[#E5B85C]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          {chosen && (
            <p className={`mt-3 text-xs ${chosen === cur.answer ? 'text-[#22C55E]' : 'text-[#FCA5A5]'}`}>
              {chosen === cur.answer ? 'Spot on! ' : 'Try again! '}
              {cur.explain}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
        <InteractiveLessonBoard
          pieces={cur.pieces}
          preferences={preferences}
          dangerSquares={cur.danger}
          arrows={cur.arrows}
          interactive={false}
          showCoords
        />
      </div>
    </div>
  );
};

/* ================= LESSON 7: SPECIAL CHESS MOVES ================= */
export const Lesson7SpecialMoves: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [sub, setSub] = useState<'castle' | 'enpassant' | 'promote'>('castle');
  const [castled, setCastled] = useState<'none' | 'kingside' | 'queenside'>('none');
  const [epStep, setEpStep] = useState(0);
  const [promoted, setPromoted] = useState<'q' | 'r' | 'b' | 'n' | null>(null);

  const castlePieces: BoardPieceMap =
    castled === 'kingside'
      ? { g1: { type: 'k', color: 'w' }, f1: { type: 'r', color: 'w' }, a1: { type: 'r', color: 'w' } }
      : castled === 'queenside'
        ? { c1: { type: 'k', color: 'w' }, d1: { type: 'r', color: 'w' }, h1: { type: 'r', color: 'w' } }
        : { e1: { type: 'k', color: 'w' }, h1: { type: 'r', color: 'w' }, a1: { type: 'r', color: 'w' } };

  const epPieces: BoardPieceMap =
    epStep === 0
      ? { e5: { type: 'p', color: 'w' }, d7: { type: 'p', color: 'b' } }
      : epStep === 1
        ? { e5: { type: 'p', color: 'w' }, d5: { type: 'p', color: 'b' } }
        : { d6: { type: 'p', color: 'w' } };

  const promotePieces: BoardPieceMap = promoted
    ? { e8: { type: promoted, color: 'w' } }
    : { e7: { type: 'p', color: 'w' } };

  const markReady = () => onActivityReady(true);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'castle' as const, label: '1. Castling (O-O / O-O-O)' },
          { id: 'enpassant' as const, label: '2. En Passant' },
          { id: 'promote' as const, label: '3. Pawn Promotion' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSub(item.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              sub === item.id
                ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
                : 'border-slate-700 bg-[#182235] text-[#CBD5E1]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          {sub === 'castle' && (
            <div className="space-y-3 rounded-xl border border-slate-700/60 bg-[#202D42] p-5 text-sm text-[#CBD5E1]">
              <h3 className="text-lg font-bold text-white">Castling: King + Rook Together</h3>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[#AAB7C9]">
                <li>Neither the king nor that rook has moved before.</li>
                <li>Squares between them must be empty.</li>
                <li>Your king cannot be in check right now.</li>
                <li>Your king cannot pass through or land on an attacked square.</li>
              </ul>
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCastled('kingside');
                    markReady();
                  }}
                  className="rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-bold text-[#101827]"
                >
                  Castle Kingside (O-O)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCastled('queenside');
                    markReady();
                  }}
                  className="rounded-lg border border-[#E5B85C]/60 px-3 py-1.5 text-xs font-bold text-[#E5B85C]"
                >
                  Castle Queenside (O-O-O)
                </button>
                <button
                  type="button"
                  onClick={() => setCastled('none')}
                  className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs text-[#CBD5E1]"
                >
                  Reset
                </button>
              </div>
            </div>
          )}

          {sub === 'enpassant' && (
            <div className="space-y-3 rounded-xl border border-slate-700/60 bg-[#202D42] p-5 text-sm text-[#CBD5E1]">
              <h3 className="text-lg font-bold text-white">En Passant (&ldquo;In Passing&rdquo;)</h3>
              <p className="text-xs text-[#AAB7C9]">
                When an enemy pawn jumps 2 squares from its start row and lands directly beside your pawn, you can capture it diagonally on your very next move as if it moved only 1 square!
              </p>
              <button
                type="button"
                onClick={() => {
                  setEpStep((s) => (s + 1) % 3);
                  markReady();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827]"
              >
                <Play className="h-3.5 w-3.5" />
                {epStep === 0
                  ? 'Step 1: Black Pawn Jumps 2 Squares'
                  : epStep === 1
                    ? 'Step 2: Capture En Passant (exd6)'
                    : 'Replay Animation'}
              </button>
            </div>
          )}

          {sub === 'promote' && (
            <div className="space-y-3 rounded-xl border border-slate-700/60 bg-[#202D42] p-5 text-sm text-[#CBD5E1]">
              <h3 className="text-lg font-bold text-white">Pawn Promotion</h3>
              <p className="text-xs text-[#AAB7C9]">
                When your pawn reaches the opposite end (rank 8 for White), it MUST promote to a Queen, Rook, Bishop, or Knight. Most players pick a Queen because it&apos;s the strongest piece!
              </p>
              <div className="flex flex-wrap gap-2">
                {([
                  ['q', 'Queen (9 pts)'],
                  ['r', 'Rook (5 pts)'],
                  ['b', 'Bishop (3 pts)'],
                  ['n', 'Knight (3 pts)'],
                ] as const).map(([t, label]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setPromoted(t);
                      markReady();
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      promoted === t
                        ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#DCFCE7]'
                        : 'border-[#E5B85C]/50 bg-[#182235] text-[#E5B85C]'
                    }`}
                  >
                    Promote to {label}
                  </button>
                ))}
              </div>
              {promoted && (
                <p className="text-xs font-semibold text-[#22C55E]">
                  Your pawn transformed into a {promoted === 'q' ? 'Queen' : promoted === 'r' ? 'Rook' : promoted === 'b' ? 'Bishop' : 'Knight'}!
                </p>
              )}
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
          <InteractiveLessonBoard
            pieces={sub === 'castle' ? castlePieces : sub === 'enpassant' ? epPieces : promotePieces}
            preferences={preferences}
            arrows={
              sub === 'castle' && castled === 'none'
                ? [
                    { from: 'e1', to: 'g1', color: '#E5B85C' },
                    { from: 'h1', to: 'f1', color: '#22C55E' },
                  ]
                : sub === 'enpassant' && epStep === 1
                  ? [{ from: 'e5', to: 'd6', color: '#22C55E' }]
                  : sub === 'promote' && !promoted
                    ? [{ from: 'e7', to: 'e8', color: '#22C55E' }]
                    : []
            }
            highlightSquares={sub === 'promote' ? ['e8'] : []}
            interactive={false}
            showCoords
          />
        </div>
      </div>
    </div>
  );
};

/* ================= LESSON 8: OTHER WAYS A GAME CAN END ================= */
export const Lesson8Draws: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [answer, setAnswer] = useState<string | null>(null);

  const stalematePieces: BoardPieceMap = {
    h8: { type: 'k', color: 'b' },
    g6: { type: 'q', color: 'w' },
    f7: { type: 'k', color: 'w' },
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-3 lg:col-span-6">
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ['Checkmate', 'One player wins immediately because the king is trapped in check.'],
            ['Stalemate', 'Draw! The king is NOT in check, but the player has zero legal moves.'],
            ['Draw by Agreement', 'Both players shake hands and agree to call the game a tie.'],
            ['Threefold Repetition', 'The exact same position appears 3 times — either player can claim a draw.'],
            ['Fifty-Move Rule', '50 consecutive moves with no pawn moves or captures = draw.'],
            ['Insufficient Material', 'Neither side has enough pieces to checkmate (e.g., King vs King).'],
          ].map(([title, desc]) => (
            <div key={title} className="rounded-xl border border-slate-700/60 bg-[#202D42] p-3">
              <p className="text-xs font-bold text-[#E5B85C]">{title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#AAB7C9]">{desc}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#182235] p-4">
          <p className="text-xs font-semibold text-white">
            Look at the board (Black to move). Black&apos;s King on h8 is NOT in check, yet cannot move anywhere safely. What is this?
          </p>
          <div className="mt-2.5 flex gap-2">
            {['Checkmate (White wins)', 'Stalemate (Draw)'].map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  setAnswer(opt);
                  if (opt.startsWith('Stalemate')) onActivityReady(true);
                }}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  answer === opt
                    ? opt.startsWith('Stalemate')
                      ? 'border-[#22C55E] bg-[#22C55E]/20 text-[#DCFCE7]'
                      : 'border-[#EF4444] bg-[#EF4444]/20 text-[#FCA5A5]'
                    : 'border-slate-600 text-[#CBD5E1]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          {answer && (
            <p className={`mt-2 text-xs ${answer.startsWith('Stalemate') ? 'text-[#22C55E]' : 'text-[#FCA5A5]'}`}>
              {answer.startsWith('Stalemate')
                ? 'Exactly! No check + no legal moves = Stalemate (a draw)!'
                : 'Careful! Since the King is NOT attacked right now, it is Stalemate — a draw, not a win.'}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[360px] lg:col-span-6">
        <InteractiveLessonBoard
          pieces={stalematePieces}
          preferences={preferences}
          highlightSquares={['g8', 'h7', 'g7']}
          interactive={false}
          showCoords
        />
      </div>
    </div>
  );
};

/* ================= LESSON 9: BASIC CHESS STRATEGY ================= */
export const Lesson9Strategy: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [tipIdx, setTipIdx] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(new Set([0]));

  const tips = [
    {
      title: 'Control the Center',
      text: 'Pawns and pieces in the middle (e4, d4, e5, d5) reach more squares and keep your opponent cramped.',
      highlights: ['d4', 'e4', 'd5', 'e5'],
      arrows: [{ from: 'e2', to: 'e4', color: '#E5B85C' }, { from: 'd2', to: 'd4', color: '#E5B85C' }],
    },
    {
      title: 'Develop Your Pieces',
      text: 'Bring your Knights and Bishops off the back row early so they can fight for the center.',
      highlights: ['c4', 'f3'],
      arrows: [{ from: 'g1', to: 'f3', color: '#22C55E' }, { from: 'f1', to: 'c4', color: '#22C55E' }],
    },
    {
      title: 'Protect Your King & Castle Early',
      text: 'Tuck your king safely behind pawns by castling — it connects your rooks at the same time!',
      highlights: ['g1', 'f1'],
      arrows: [{ from: 'e1', to: 'g1', color: '#E5B85C' }, { from: 'h1', to: 'f1', color: '#22C55E' }],
    },
    {
      title: 'Avoid Moving the Same Piece Twice',
      text: 'Give every piece a turn to join the game instead of wasting moves dancing with one piece.',
      highlights: ['b1', 'c1'],
      arrows: [{ from: 'b1', to: 'c3', color: '#22C55E' }],
    },
    {
      title: 'Don’t Bring Your Queen Out Too Early',
      text: 'An early Queen can get chased around by enemy knights and pawns, costing you precious time.',
      highlights: ['h5'],
      arrows: [{ from: 'd1', to: 'h5', color: '#EF4444' }],
    },
    {
      title: 'Don’t Give Away Pieces & Watch Threats',
      text: 'Before every move, ask: "Did my opponent threaten anything, and is the square I’m moving to safe?"',
      highlights: ['e5', 'c4'],
      arrows: [{ from: 'c4', to: 'f7', color: '#EF4444' }],
    },
  ];

  const basePieces: BoardPieceMap = {
    a1: { type: 'r', color: 'w' },
    b1: { type: 'n', color: 'w' },
    c1: { type: 'b', color: 'w' },
    d1: { type: 'q', color: 'w' },
    e1: { type: 'k', color: 'w' },
    f1: { type: 'b', color: 'w' },
    g1: { type: 'n', color: 'w' },
    h1: { type: 'r', color: 'w' },
    e4: { type: 'p', color: 'w' },
    d4: { type: 'p', color: 'w' },
    e5: { type: 'p', color: 'b' },
    f7: { type: 'p', color: 'b' },
    e8: { type: 'k', color: 'b' },
  };

  const t = tips[tipIdx];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="grid gap-2 sm:grid-cols-2">
          {tips.map((item, i) => (
            <button
              key={item.title}
              type="button"
              onClick={() => {
                setTipIdx(i);
                const next = new Set(seen);
                next.add(i);
                setSeen(next);
                if (next.size >= 3) onActivityReady(true);
              }}
              className={`rounded-xl border p-3 text-left transition ${
                i === tipIdx
                  ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-white'
                  : seen.has(i)
                    ? 'border-[#22C55E]/40 bg-[#202D42] text-[#CBD5E1]'
                    : 'border-slate-700 bg-[#182235] text-[#AAB7C9]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span>{item.title}</span>
                {seen.has(i) && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />}
              </div>
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-5">
          <h3 className="text-lg font-bold text-white">{t.title}</h3>
          <p className="mt-2 text-sm text-[#CBD5E1]">{t.text}</p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
        <InteractiveLessonBoard
          pieces={basePieces}
          preferences={preferences}
          highlightSquares={t.highlights}
          arrows={t.arrows}
          interactive={false}
          showCoords
        />
      </div>
    </div>
  );
};

function explainMovePlainly(m: Move, after: Chess): string {
  if (after.isCheckmate()) return `Checkmate! ${m.san} trapped your king so it has no legal escape.`;
  if (m.san === 'O-O' || m.san === 'O-O-O') return `${m.san} castles the king to safety and brings a rook into the game!`;
  if (after.inCheck()) return `${m.san} puts your king in check — you must move your king, block, or capture the attacker.`;
  if (m.captured) return `${m.san} captured a piece (${m.captured.toUpperCase()}) because it was attacked or undefended.`;
  if (['d4', 'e4', 'd5', 'e5'].includes(m.to)) return `${m.san} fights for the center — central squares give pieces the most power.`;
  if (m.piece === 'n' || m.piece === 'b') return `${m.san} develops a minor piece off the back row so it can join the battle.`;
  if (m.promotion) return `${m.san} promoted a pawn into a much stronger piece!`;
  return `${m.san} improves piece placement and prepares the next move safely.`;
}

/* ================= LESSON 10: NOTATION & YOUR FIRST COMPLETE GAME ================= */
export const Lesson10Notation: React.FC<LessonComponentProps> = ({ preferences, onActivityReady }) => {
  const [phase, setPhase] = useState<'game' | 'notation'>('game');
  // Notation warmup state
  const [clicked, setClicked] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [noteFeedback, setNoteFeedback] = useState<string | null>(null);

  // Full guided game state
  const [fen, setFen] = useState(new Chess().fen());
  const [moves, setMoves] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [lastAiMove, setLastAiMove] = useState<{ san: string; explain: string } | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [coachBanner, setCoachBanner] = useState<string>(
    'You are White! Try opening with a central pawn like e4 or d4.'
  );
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    const worker = new Worker(new URL('../../workers/engineWorker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const isOver = chess.isGameOver();

  const prompts = [
    { notation: 'e4', hint: 'A lowercase square alone means a Pawn moves there. Click e4!' },
    { notation: 'Nf3', hint: 'N = Knight. Click square f3 where the Knight lands!' },
    { notation: 'Bc4', hint: 'B = Bishop. Click square c4!' },
  ];

  const handleSqClick = (sq: string) => {
    if (step >= prompts.length) return;
    if (sq === prompts[step].notation.slice(-2)) {
      const next = [...clicked, sq];
      setClicked(next);
      setNoteFeedback(`Correct! "${prompts[step].notation}" lands on ${sq}.`);
      setStep((s) => s + 1);
      if (step + 1 === prompts.length) onActivityReady(true);
    } else {
      setNoteFeedback(`Not ${sq} — ${prompts[step].hint}`);
    }
  };

  const pickFriendlyAiMove = (currentFen: string): Promise<{ san: string; from: string; to: string } | null> => {
    return new Promise((resolve) => {
      const worker = workerRef.current;
      const fallback = () => {
        const c = new Chess(currentFen);
        const legals = c.moves({ verbose: true });
        if (!legals.length) return resolve(null);
        const preferred = legals.filter((m) => ['e5', 'd5', 'c5', 'e6', 'd6'].includes(m.to) || m.piece === 'n' || m.piece === 'b');
        const pool = preferred.length ? preferred : legals;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        resolve({ san: pick.san, from: pick.from, to: pick.to });
      };
      if (!worker) return fallback();
      const id = `beg_${Date.now()}`;
      const timer = window.setTimeout(() => fallback(), 1500);
      const handler = (ev: MessageEvent<{ id: string; bestMove: string | null; from?: string; to?: string }>) => {
        if (ev.data.id !== id) return;
        window.clearTimeout(timer);
        worker.removeEventListener('message', handler);
        if (ev.data.bestMove && ev.data.from && ev.data.to) {
          resolve({ san: ev.data.bestMove, from: ev.data.from, to: ev.data.to });
        } else {
          fallback();
        }
      };
      worker.addEventListener('message', handler);
      worker.postMessage({ id, fen: currentFen, difficulty: 'beginner' });
    });
  };

  const handlePlayerMove = (from: string, to: string, promotion?: string): boolean => {
    if (thinking || isOver || chess.turn() !== 'w') return false;
    const next = new Chess(fen);
    let moved: Move | null = null;
    try {
      moved = next.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;

    const updatedMoves = [...moves, moved.san];
    setFen(next.fen());
    setMoves(updatedMoves);
    setLastMove({ from: moved.from, to: moved.to });
    setHintText(null);
    setShowWhy(false);

    if (updatedMoves.length >= 6 || next.isGameOver()) {
      onActivityReady(true);
    }

    if (next.isGameOver()) {
      setCoachBanner(
        next.isCheckmate()
          ? 'Checkmate! You just won your first complete chess game!'
          : 'Great game! That ended in a draw — you played all the way to the end.'
      );
      return true;
    }

    setCoachBanner(
      moved.san === 'O-O' || moved.san === 'O-O-O'
        ? 'Awesome castling! Your king is tucked safely away.'
        : next.inCheck()
          ? `Check! ${moved.san} attacks the Black king!`
          : moved.captured
            ? `Nice capture! ${moved.san} took an enemy piece.`
            : `Good move: ${moved.san}. Waiting for the beginner AI...`
    );

    setThinking(true);
    void pickFriendlyAiMove(next.fen()).then((ai) => {
      if (ai) {
        const afterAi = new Chess(next.fen());
        const m = afterAi.move(ai.san);
        if (m) {
          setFen(afterAi.fen());
          setMoves([...updatedMoves, m.san]);
          setLastMove({ from: m.from, to: m.to });
          setLastAiMove({ san: m.san, explain: explainMovePlainly(m, afterAi) });
          if (afterAi.isGameOver()) {
            onActivityReady(true);
            setCoachBanner(
              afterAi.isCheckmate()
                ? 'Game over — Checkmate! Review the summary below and try again anytime.'
                : 'Game over — Draw! You reached the end of your first game.'
            );
          } else if (afterAi.inCheck()) {
            setCoachBanner(`Computer played ${m.san} — CHECK! Save your king by moving, blocking, or capturing.`);
          } else {
            setCoachBanner(`Computer played ${m.san}. Tap "Why that move?" if you'd like an explanation!`);
          }
        }
      }
      setThinking(false);
    });
    return true;
  };

  const handleBeginnerHint = () => {
    if (isOver || chess.turn() !== 'w') return;
    const legals = chess.moves({ verbose: true });
    const good =
      legals.find((m) => m.san === 'O-O') ||
      legals.find((m) => m.captured && m.san.includes('+')) ||
      legals.find((m) => ['e4', 'd4', 'f3', 'c4'].includes(m.to) && (m.piece === 'p' || m.piece === 'n' || m.piece === 'b')) ||
      legals[0];
    if (good) {
      setHintText(`Try ${good.san} (${good.from} → ${good.to}): it keeps you active and follows beginner principles!`);
    }
  };

  const resetPracticeGame = () => {
    setFen(new Chess().fen());
    setMoves([]);
    setLastMove(null);
    setLastAiMove(null);
    setShowWhy(false);
    setHintText(null);
    setCoachBanner('Fresh board! You are White — start with e4 or d4 to control the center.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setPhase('game')}
          className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${
            phase === 'game'
              ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
              : 'border-slate-700 bg-[#182235] text-[#CBD5E1]'
          }`}
        >
          1. Play Your First Game (vs Beginner AI)
        </button>
        <button
          type="button"
          onClick={() => setPhase('notation')}
          className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${
            phase === 'notation'
              ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
              : 'border-slate-700 bg-[#182235] text-[#CBD5E1]'
          }`}
        >
          2. Notation Warmup ({Math.min(step, prompts.length)}/{prompts.length})
        </button>
      </div>

      {phase === 'game' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <div className="rounded-xl border border-[#E5B85C]/40 bg-[#182235] p-4 text-xs text-[#E2E8F0]">
              <p className="font-bold text-[#E5B85C]">Personal Coach</p>
              <p className="mt-1 leading-relaxed">{coachBanner}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleBeginnerHint}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-[#E2E8F0] hover:border-[#E5B85C]"
              >
                <Lightbulb className="h-3.5 w-3.5 text-[#E5B85C]" /> Hint
              </button>
              <button
                type="button"
                disabled={!lastAiMove}
                onClick={() => setShowWhy((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-[#E2E8F0] hover:border-[#E5B85C] disabled:opacity-40"
              >
                <MessageCircleQuestion className="h-3.5 w-3.5 text-sky-400" /> Why did the computer make that move?
              </button>
              <button
                type="button"
                onClick={resetPracticeGame}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-[#E2E8F0] hover:border-[#E5B85C]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>

            {hintText && (
              <p className="rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-3 text-xs text-[#E2E8F0]">
                {hintText}
              </p>
            )}

            {showWhy && lastAiMove && (
              <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-[#E2E8F0]">
                <strong className="font-mono text-sky-300">{lastAiMove.san}:</strong> {lastAiMove.explain}
              </div>
            )}

            {/* Move list */}
            <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-3">
              <p className="mb-1.5 text-[11px] font-semibold uppercase text-[#AAB7C9]">
                Moves Played ({moves.length})
              </p>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto font-mono text-xs text-[#CBD5E1]">
                {moves.length === 0 ? (
                  <span className="text-slate-400">Move a White pawn or knight to begin!</span>
                ) : (
                  moves.map((m, idx) => (
                    <span key={`${m}-${idx}`} className="rounded bg-[#182235] px-1.5 py-0.5">
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                      {m}
                    </span>
                  ))
                )}
              </div>
            </div>

            {(isOver || moves.length >= 6) && (
              <div className="space-y-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-4 text-xs text-[#DCFCE7]">
                <p className="flex items-center gap-1.5 font-bold text-[#22C55E]">
                  <Sparkles className="h-4 w-4" />
                  {isOver ? 'Game Summary — You Finished!' : 'Nice Progress — Lesson Unlocked!'}
                </p>
                <p>3 Things You Practiced:</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  <li>Making legal moves and controlling central squares (e4, d4, e5, d5).</li>
                  <li>Responding to checks, captures, and opponent threats calmly.</li>
                  <li>Using algebraic move history and coach explanations to plan ahead.</li>
                </ul>
                <p className="text-[11px] text-[#BBF7D0]">
                  Click <strong>Finish Academy</strong> below anytime — or keep playing all the way to checkmate!
                </p>
              </div>
            )}
          </div>

          <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
            <ChessBoard
              fen={fen}
              orientation="w"
              interactive={!thinking && !isOver && chess.turn() === 'w'}
              onMove={handlePlayerMove}
              preferences={preferences}
              lastMove={lastMove}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div className="rounded-xl border border-slate-700/60 bg-[#202D42] p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Crown className="h-4 w-4 text-[#E5B85C]" /> Reading Chess Notation (SAN)
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#CBD5E1]">
                <div className="rounded-lg bg-[#182235] p-2"><strong className="text-[#E5B85C]">K</strong> = King · <strong className="text-[#E5B85C]">Q</strong> = Queen</div>
                <div className="rounded-lg bg-[#182235] p-2"><strong className="text-[#E5B85C]">R</strong> = Rook · <strong className="text-[#E5B85C]">B</strong> = Bishop · <strong className="text-[#E5B85C]">N</strong> = Knight</div>
                <div className="rounded-lg bg-[#182235] p-2"><strong className="text-[#22C55E]">x</strong> = capture · <strong className="text-[#EF4444]">+</strong> = check</div>
                <div className="rounded-lg bg-[#182235] p-2"><strong className="text-[#EF4444]">#</strong> = checkmate · <strong className="text-[#E5B85C]">O-O</strong> = castle</div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5B85C]/40 bg-[#182235] p-4">
              <p className="text-xs font-semibold tracking-wider text-[#E5B85C] uppercase">
                Interactive Activity ({Math.min(step, prompts.length)}/{prompts.length})
              </p>
              {step < prompts.length ? (
                <>
                  <p className="mt-1 text-sm font-bold text-white">
                    Click the destination square for: <span className="font-mono text-[#E5B85C]">{prompts[step].notation}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#AAB7C9]">{prompts[step].hint}</p>
                </>
              ) : (
                <p className="mt-1 text-sm font-bold text-[#22C55E]">
                  You read algebraic chess notation! You&apos;re ready for real chess openings.
                </p>
              )}
              {noteFeedback && <p className="mt-2 text-xs text-[#CBD5E1]">{noteFeedback}</p>}
            </div>
          </div>

          <div className="mx-auto w-full max-w-[380px] lg:col-span-6">
            <InteractiveLessonBoard
              pieces={{
                e2: { type: 'p', color: 'w' },
                g1: { type: 'n', color: 'w' },
                f1: { type: 'b', color: 'w' },
                e1: { type: 'k', color: 'w' },
                e8: { type: 'k', color: 'b' },
              }}
              preferences={preferences}
              successSquares={clicked}
              onSquareClick={handleSqClick}
              showCoords
            />
          </div>
        </div>
      )}
    </div>
  );
};
