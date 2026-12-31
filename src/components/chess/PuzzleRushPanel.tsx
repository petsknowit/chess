import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { CheckCircle2, Flame, Play, RotateCcw, Timer, Trophy, XCircle } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { playChessSound } from '../../chess/ranks.ts';
import { buildMoveArrow, buildPuzzleRushBank, type RushPuzzle } from '../../chess/trainingHelpers.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

type RushMode = '3m' | '5m' | 'survival';

interface PuzzleRushPanelProps {
  user: AcademyUser;
  openings: Opening[];
  exercises: {
    id: string;
    title: string;
    trainer_type: string;
    fen: string;
    solutionMoves: string[];
    hint: string;
    explanation: string;
  }[];
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

function readBestScore(mode: RushMode): number {
  try {
    return Number(localStorage.getItem(`gambit_rush_best_${mode}`) || 0);
  } catch {
    return 0;
  }
}

function saveBestScore(mode: RushMode, score: number): void {
  try {
    const prev = readBestScore(mode);
    if (score > prev) localStorage.setItem(`gambit_rush_best_${mode}`, String(score));
  } catch {
    // ignore storage errors
  }
}

export const PuzzleRushPanel: React.FC<PuzzleRushPanelProps> = ({
  user,
  openings,
  exercises,
  onUpdateUser,
}) => {
  const [mode, setMode] = useState<RushMode>('3m');
  const [phase, setPhase] = useState<'idle' | 'playing' | 'done'>('idle');
  const [pool, setPool] = useState<RushPuzzle[]>([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [strikes, setStrikes] = useState(0);
  const [streak, setStreak] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(180);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [hintArrowOn, setHintArrowOn] = useState(false);
  const [best, setBest] = useState<number>(() => readBestScore('3m'));
  const advanceTimer = useRef<number | null>(null);

  useEffect(() => {
    setBest(readBestScore(mode));
  }, [mode]);

  useEffect(() => {
    if (phase !== 'playing' || mode === 'survival') return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          setPhase('done');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, mode]);

  useEffect(() => {
    if (phase === 'done') {
      saveBestScore(mode, score);
      setBest(readBestScore(mode));
      if (score > 0) {
        onUpdateUser((prev) => prev, Math.min(200, score * 12));
      }
    }
    return () => {
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const startRun = (nextMode: RushMode = mode) => {
    const built = buildPuzzleRushBank(exercises, openings);
    setMode(nextMode);
    setPool(built);
    setIdx(0);
    setScore(0);
    setStrikes(0);
    setStreak(0);
    setFlash(null);
    setHintArrowOn(false);
    setSecondsLeft(nextMode === '3m' ? 180 : nextMode === '5m' ? 300 : 0);
    setPhase('playing');
  };

  const active = pool[idx % Math.max(1, pool.length)] || null;
  const orientation = useMemo(() => {
    if (!active) return 'w' as const;
    try {
      return new Chess(active.fen).turn();
    } catch {
      return 'w' as const;
    }
  }, [active]);

  const hintArrows = useMemo(() => {
    if (!hintArrowOn || !active) return [];
    const arr = buildMoveArrow(active.fen, active.expectedSan, '#38BDF8');
    return arr ? [arr] : [];
  }, [hintArrowOn, active]);

  const advance = () => {
    setIdx((i) => i + 1);
    setHintArrowOn(false);
    setFlash(null);
  };

  const handleMove = (from: string, to: string, promotion?: string): boolean => {
    if (phase !== 'playing' || !active) return false;
    try {
      const c = new Chess(active.fen);
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const norm = (s: string) => s.replace(/[+#!?]/g, '');
      const ok = m.san === active.expectedSan || norm(m.san) === norm(active.expectedSan);

      if (ok) {
        playChessSound('success', user.preferences.soundEnabled);
        setScore((s) => s + 1);
        setStreak((st) => st + 1);
        setFlash({ ok: true, text: `${m.san} — correct!` });
        onUpdateUser((prev) => ({
          ...prev,
          challengeStats: {
            correct: prev.challengeStats.correct + 1,
            incorrect: prev.challengeStats.incorrect,
            totalMs: prev.challengeStats.totalMs + 2500,
          },
        }));
        if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
        advanceTimer.current = window.setTimeout(advance, 550);
        return true;
      }

      playChessSound('error', user.preferences.soundEnabled);
      const nextStrikes = strikes + 1;
      setStrikes(nextStrikes);
      setStreak(0);
      setFlash({ ok: false, text: `Wrong (${m.san}). Best was ${active.expectedSan}.` });
      onUpdateUser((prev) => ({
        ...prev,
        challengeStats: {
          correct: prev.challengeStats.correct,
          incorrect: prev.challengeStats.incorrect + 1,
          totalMs: prev.challengeStats.totalMs + 3000,
        },
      }));
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
      if (nextStrikes >= 3) {
        advanceTimer.current = window.setTimeout(() => setPhase('done'), 900);
      } else {
        advanceTimer.current = window.setTimeout(advance, 1000);
      }
      return false;
    } catch {
      return false;
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  if (phase === 'idle') {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-5 dark:border-slate-700/60 dark:bg-[#202D42]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#E5B85C]/15 text-[#E5B85C]">
          <Flame className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">Puzzle Rush &amp; Survival</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">
            Solve rapid-fire tactics, checkmates, blunders, and opening motifs before time runs out or you hit 3 strikes.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: '3m', label: '3 Min Blitz', desc: 'Fast sprint' },
              { id: '5m', label: '5 Min Rush', desc: 'Steady pace' },
              { id: 'survival', label: '3-Strike Survival', desc: 'No clock' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={`rounded-xl border p-3 text-left transition ${
                mode === item.id
                  ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-slate-900 dark:text-[#F8FAFC]'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-[#AAB7C9]'
              }`}
            >
              <p className="text-xs font-bold">{item.label}</p>
              <p className="text-[11px] opacity-75">{item.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-[#AAB7C9]">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Trophy className="h-3.5 w-3.5 text-[#E5B85C]" /> Personal Best: <strong>{best}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => startRun(mode)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#E5B85C] px-6 py-3 text-sm font-bold text-[#101827] hover:bg-[#d8ab4e]"
        >
          <Play className="h-4 w-4" /> Start {mode === 'survival' ? 'Survival' : mode === '3m' ? '3-Min Rush' : '5-Min Rush'}
        </button>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-4 dark:border-slate-700/60 dark:bg-[#202D42]">
        <Trophy className="mx-auto h-10 w-10 text-[#E5B85C]" />
        <h2 className="text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">Run Complete!</h2>
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
            <p className="text-[11px] text-slate-500">Score</p>
            <p className="font-mono text-2xl font-bold text-[#22C55E] tabular-nums">{score}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
            <p className="text-[11px] text-slate-500">Best</p>
            <p className="font-mono text-2xl font-bold text-[#E5B85C] tabular-nums">{best}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#101827]">
            <p className="text-[11px] text-slate-500">XP</p>
            <p className="font-mono text-2xl font-bold text-sky-500 tabular-nums">+{Math.min(200, score * 12)}</p>
          </div>
        </div>
        <div className="flex justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => startRun(mode)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2.5 text-xs font-bold text-[#101827]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Play Again
          </button>
          <button
            type="button"
            onClick={() => setPhase('idle')}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-[#AAB7C9]"
          >
            Change Mode
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <div className="mx-auto w-full min-w-0 trainer-stage-width lg:col-span-6 lg:mx-0">
        {active && (
          <ChessBoard
            fen={active.fen}
            orientation={orientation}
            interactive
            onMove={handleMove}
            preferences={user.preferences}
            recommendedArrows={hintArrows}
          />
        )}
      </div>

      <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-mono text-lg font-bold text-[#22C55E] tabular-nums">
                {score} solved
              </span>
              {streak >= 2 && (
                <span className="text-[11px] font-semibold text-[#E5B85C] tabular-nums">
                  Streak ×{streak}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              {mode !== 'survival' && (
                <span
                  className={`inline-flex items-center gap-1 font-mono text-base font-bold tabular-nums ${
                    secondsLeft <= 20 ? 'text-[#EF4444]' : 'text-slate-900 dark:text-[#F8FAFC]'
                  }`}
                >
                  <Timer className="h-4 w-4" /> {formatTime(secondsLeft)}
                </span>
              )}
              <div className="flex items-center gap-1" aria-label={`Strikes: ${strikes} of 3`}>
                {[0, 1, 2].map((s) => (
                  <XCircle
                    key={s}
                    className={`h-4 w-4 ${s < strikes ? 'text-[#EF4444]' : 'text-slate-300 dark:text-slate-700'}`}
                  />
                ))}
              </div>
            </div>
          </div>

          {active && (
            <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <p className="text-[11px] font-semibold text-amber-700 capitalize dark:text-[#E5B85C]">
                {active.category} · {orientation === 'w' ? 'White' : 'Black'} to move
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{active.title}</p>
            </div>
          )}

          {flash && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                flash.ok
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]'
                  : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]'
              }`}
            >
              {flash.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
              <span>{flash.text}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHintArrowOn((v) => !v)}
              className="min-h-[40px] flex-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
            >
              {hintArrowOn ? 'Hide Arrow' : 'Hint Arrow'}
            </button>
            <button
              type="button"
              onClick={() => setPhase('done')}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
            >
              End Run
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
