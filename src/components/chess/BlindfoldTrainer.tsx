import React, { useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { CheckCircle2, Eye, EyeOff, RotateCcw, XCircle } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { playChessSound } from '../../chess/ranks.ts';
import { getKnightMovesFrom, isLightSquare } from '../../chess/trainingHelpers.ts';
import type { AcademyUser } from '../../chess/types.ts';

type BlindfoldMode = 'square_color' | 'knight_path' | 'memory';

interface BlindfoldTrainerProps {
  user: AcademyUser;
  exercises: {
    id: string;
    title: string;
    fen: string;
    solutionMoves: string[];
    explanation: string;
  }[];
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

const FILES = 'abcdefgh';
function randomSquare(): Square {
  const f = FILES[Math.floor(Math.random() * 8)];
  const r = Math.floor(Math.random() * 8) + 1;
  return `${f}${r}` as Square;
}

export const BlindfoldTrainer: React.FC<BlindfoldTrainerProps> = ({
  user,
  exercises,
  onUpdateUser,
}) => {
  const [sub, setSub] = useState<BlindfoldMode>('square_color');

  // 1. Square Color quiz
  const [targetSq, setTargetSq] = useState<Square>(() => randomSquare());
  const [colorScore, setColorScore] = useState(0);
  const [colorStreak, setColorStreak] = useState(0);
  const [colorFeedback, setColorFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [peekEmpty, setPeekEmpty] = useState(false);

  // 2. Knight Path drill
  const [knightPos, setKnightPos] = useState<Square>('b1');
  const [knightGoal, setKnightGoal] = useState<Square>('g6');
  const [knightSteps, setKnightSteps] = useState(0);
  const [knightMsg, setKnightMsg] = useState<string>('Tap a legal knight square to jump toward the green target.');

  // 3. Fading / Blindfold Memory drill
  const [memIdx, setMemIdx] = useState(0);
  const [memVisibility, setMemVisibility] = useState<'none' | 'fade' | 'all'>('none');
  const [memCountdown, setMemCountdown] = useState(5);
  const [memFeedback, setMemFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const memExercise = exercises[memIdx % Math.max(1, exercises.length)] || null;

  useEffect(() => {
    if (sub !== 'memory' || !memExercise) return;
    setMemVisibility('none');
    setMemCountdown(5);
    setMemFeedback(null);
    const id = window.setInterval(() => {
      setMemCountdown((c) => {
        if (c <= 1) {
          window.clearInterval(id);
          setMemVisibility('all');
          return 0;
        }
        if (c === 2) setMemVisibility('fade');
        return c - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sub, memIdx, memExercise?.id]);

  const answerColor = (guess: 'light' | 'dark') => {
    const actual = isLightSquare(targetSq) ? 'light' : 'dark';
    const ok = guess === actual;
    if (ok) {
      playChessSound('success', user.preferences.soundEnabled);
      setColorScore((s) => s + 1);
      setColorStreak((st) => st + 1);
      setColorFeedback({ ok: true, text: `${targetSq} is ${actual}!` });
      if ((colorScore + 1) % 5 === 0) onUpdateUser((p) => p, 25);
    } else {
      playChessSound('error', user.preferences.soundEnabled);
      setColorStreak(0);
      setColorFeedback({ ok: false, text: `${targetSq} is actually ${actual}.` });
    }
    setTargetSq(randomSquare());
  };

  const resetKnightPath = () => {
    const start = randomSquare();
    let goal = randomSquare();
    while (goal === start) goal = randomSquare();
    setKnightPos(start);
    setKnightGoal(goal);
    setKnightSteps(0);
    setKnightMsg(`Move the knight from ${start} to ${goal} using legal L-shapes.`);
  };

  const knightFen = useMemo(() => {
    const c = new Chess();
    c.clear();
    c.put({ type: 'n', color: 'w' }, knightPos);
    return c.fen();
  }, [knightPos]);

  const handleKnightSquare = (sq: string) => {
    const legal = getKnightMovesFrom(knightPos);
    if (!legal.includes(sq as Square)) {
      setKnightMsg(`${sq} is not a legal knight jump from ${knightPos}.`);
      return;
    }
    const nextSteps = knightSteps + 1;
    setKnightPos(sq as Square);
    setKnightSteps(nextSteps);
    if (sq === knightGoal) {
      playChessSound('success', user.preferences.soundEnabled);
      setKnightMsg(`Reached ${knightGoal} in ${nextSteps} move${nextSteps === 1 ? '' : 's'}! +30 XP`);
      onUpdateUser((p) => p, 30);
    } else {
      setKnightMsg(`Jumped to ${sq} (${nextSteps} move${nextSteps === 1 ? '' : 's'}). Keep going toward ${knightGoal}.`);
    }
  };

  const handleMemMove = (from: string, to: string, promotion?: string): boolean => {
    if (!memExercise) return false;
    const expected = memExercise.solutionMoves[0];
    if (!expected) return false;
    try {
      const c = new Chess(memExercise.fen);
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const norm = (s: string) => s.replace(/[+#!?]/g, '');
      const ok = m.san === expected || norm(m.san) === norm(expected);
      if (ok) {
        playChessSound('success', user.preferences.soundEnabled);
        setMemVisibility('none');
        setMemFeedback({ ok: true, text: `Blindfold solve with ${m.san}! +60 XP` });
        onUpdateUser((p) => p, 60);
        return true;
      }
      playChessSound('error', user.preferences.soundEnabled);
      setMemFeedback({ ok: false, text: `Played ${m.san}. Try again or peek briefly!` });
      return false;
    } catch {
      return false;
    }
  };

  return (
    <div className="space-y-4">
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {(
          [
            { id: 'square_color', label: 'Square Colors' },
            { id: 'knight_path', label: 'Knight Path' },
            { id: 'memory', label: 'Blindfold Memory' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSub(item.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              sub === item.id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {sub === 'square_color' && (
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <div className="mx-auto w-full trainer-stage-width rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-5 lg:col-span-6 lg:max-w-none dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
              Score <strong className="font-mono text-slate-900 dark:text-[#F8FAFC] tabular-nums">{colorScore}</strong> · Streak{' '}
              <strong className="font-mono text-[#E5B85C] tabular-nums">{colorStreak}</strong>
            </p>
            <div className="py-4">
              <p className="font-mono text-6xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                {targetSq}
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-[#AAB7C9]">Is this square light or dark?</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => answerColor('light')}
                className="min-h-[48px] rounded-xl border border-slate-300 bg-[#F0D9B5] text-sm font-bold text-[#101827] hover:brightness-95"
              >
                Light Square
              </button>
              <button
                type="button"
                onClick={() => answerColor('dark')}
                className="min-h-[48px] rounded-xl border border-slate-600 bg-[#4E5D73] text-sm font-bold text-white hover:brightness-110"
              >
                Dark Square
              </button>
            </div>
            {colorFeedback && (
              <p
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  colorFeedback.ok ? 'text-[#22C55E]' : 'text-[#EF4444]'
                }`}
              >
                {colorFeedback.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                {colorFeedback.text}
              </p>
            )}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setPeekEmpty((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-[#AAB7C9]"
              >
                {peekEmpty ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {peekEmpty ? 'Hide Reference Board' : 'Show Empty Reference Board'}
              </button>
            </div>
          </div>

          {peekEmpty && (
            <div className="mx-auto w-full trainer-stage-width lg:col-span-6 lg:mx-0">
              <ChessBoard
                fen="8/8/8/8/8/8/8/8 w - - 0 1"
                interactive={false}
                preferences={{ ...user.preferences, showCoordinates: true }}
              />
            </div>
          )}
        </div>
      )}

      {sub === 'knight_path' && (
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <div className="mx-auto w-full trainer-stage-width lg:col-span-6 lg:mx-0">
            <ChessBoard
              fen={knightFen}
              interactive={false}
              highlightSquares={[knightGoal]}
              selectedHintSquare={knightPos}
              onSquareSelect={handleKnightSquare}
              preferences={user.preferences}
            />
          </div>
          <div className="mx-auto w-full trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
              <p className="text-xs font-semibold text-amber-700 dark:text-[#E5B85C]">
                Knight Path Visualization · Moves: <span className="font-mono tabular-nums">{knightSteps}</span>
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                Jump from <span className="font-mono">{knightPos}</span> to <span className="font-mono text-[#22C55E]">{knightGoal}</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">{knightMsg}</p>
              <button
                type="button"
                onClick={resetKnightPath}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> New Target Square
              </button>
            </div>
          </div>
        </div>
      )}

      {sub === 'memory' && (
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          <div className="mx-auto w-full trainer-stage-width lg:col-span-6 lg:mx-0">
            {memExercise ? (
              <ChessBoard
                fen={memExercise.fen}
                interactive={memVisibility === 'all' || memVisibility === 'fade' || memVisibility === 'none'}
                hidePieces={memVisibility}
                onMove={handleMemMove}
                preferences={{ ...user.preferences, showLegalMoves: false }}
              />
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 dark:border-slate-700/60 dark:bg-[#202D42]">
                No exercises available yet.
              </div>
            )}
          </div>
          {memExercise && (
            <div className="mx-auto w-full trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-700 dark:text-[#E5B85C]">Blindfold Recall</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                    {memCountdown > 0 ? `Hiding in ${memCountdown}s` : 'Pieces Hidden'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{memExercise.title}</h3>
                <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
                  Memorize the position before the pieces fade, then drag or tap the winning move from memory!
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setMemVisibility((v) => (v === 'none' ? 'all' : 'none'))}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-[#AAB7C9]"
                  >
                    {memVisibility === 'none' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {memVisibility === 'none' ? 'Hide Pieces' : 'Peek'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemIdx((i) => i + 1)}
                    className="min-h-[40px] rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827]"
                  >
                    Next Position
                  </button>
                </div>
                {memFeedback && (
                  <p className={`text-xs font-semibold ${memFeedback.ok ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                    {memFeedback.text}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
