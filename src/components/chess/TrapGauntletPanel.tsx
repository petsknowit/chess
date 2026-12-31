import React, { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { AlertTriangle, CheckCircle2, Flame, Lightbulb, RotateCcw, SkipForward, XCircle } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { OPENING_BREAKDOWNS } from '../../chess/openingBreakdowns.ts';
import { playChessSound } from '../../chess/ranks.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface TrapItem {
  id: string;
  openingId: string;
  openingName: string;
  eco: string;
  title: string;
  whyBad: string;
  punishmentNote?: string;
  setupMoves: string[];
  solutionSan: string;
  setupFen: string;
  playerColor: 'w' | 'b';
  lastMove: { from: string; to: string } | null;
  lastBlunderSan: string;
}

const STORAGE_KEY = 'gambit_trap_gauntlet_v1';

interface GauntletProgress {
  solvedIds: string[];
  correct: number;
  attempts: number;
  streak: number;
  bestStreak: number;
}

function loadProgress(): GauntletProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { solvedIds: [], correct: 0, attempts: 0, streak: 0, bestStreak: 0 };
    const parsed = JSON.parse(raw) as Partial<GauntletProgress>;
    return {
      solvedIds: Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [],
      correct: typeof parsed.correct === 'number' ? parsed.correct : 0,
      attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
      streak: typeof parsed.streak === 'number' ? parsed.streak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
    };
  } catch {
    return { solvedIds: [], correct: 0, attempts: 0, streak: 0, bestStreak: 0 };
  }
}

interface TrapGauntletPanelProps {
  user: AcademyUser;
  openings: Opening[];
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

export const TrapGauntletPanel: React.FC<TrapGauntletPanelProps> = ({ user, openings, onUpdateUser }) => {
  const traps = useMemo<TrapItem[]>(() => {
    const opMap = new Map(openings.map((o) => [o.id, o]));
    const out: TrapItem[] = [];
    for (const [openingId, bd] of Object.entries(OPENING_BREAKDOWNS)) {
      const op = opMap.get(openingId);
      const openingName = op?.name || openingId.replace(/_/g, ' ');
      const eco = op?.eco || '—';
      (bd.mistakesToAvoid || []).forEach((m, idx) => {
        if (!m.demoMoves || m.demoMoves.length < 4) return;
        const setupMoves = m.demoMoves.slice(0, -1);
        const solutionSan = m.demoMoves[m.demoMoves.length - 1];
        const c = new Chess();
        let lastMove: { from: string; to: string } | null = null;
        let ok = true;
        for (const san of setupMoves) {
          try {
            const mv = c.move(san);
            if (!mv) {
              ok = false;
              break;
            }
            lastMove = { from: mv.from, to: mv.to };
          } catch {
            ok = false;
            break;
          }
        }
        if (!ok) return;
        const verify = new Chess(c.fen());
        try {
          if (!verify.move(solutionSan)) return;
        } catch {
          return;
        }
        out.push({
          id: `${openingId}__${idx}`,
          openingId,
          openingName,
          eco,
          title: m.title,
          whyBad: m.whyBad,
          punishmentNote: m.opponentPunishment,
          setupMoves,
          solutionSan,
          setupFen: c.fen(),
          playerColor: c.turn(),
          lastMove,
          lastBlunderSan: setupMoves[setupMoves.length - 1] || '',
        });
      });
    }
    return out;
  }, [openings]);

  const [progress, setProgress] = useState<GauntletProgress>(loadProgress);
  const [idx, setIdx] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [solvedCurrent, setSolvedCurrent] = useState(false);
  const [boardFen, setBoardFen] = useState<string | null>(null);

  const saveProgress = (next: GauntletProgress) => {
    setProgress(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const active = traps[idx % Math.max(1, traps.length)] || null;
  const accuracy = progress.attempts > 0 ? Math.round((progress.correct / progress.attempts) * 100) : 0;

  if (!active) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-700/60 dark:bg-[#202D42]">
        No verified opening traps found yet.
      </div>
    );
  }

  const handleMove = (from: string, to: string, promotion?: string): boolean => {
    if (solvedCurrent) return false;
    const c = new Chess(active.setupFen);
    try {
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const norm = (s: string) => s.replace(/[+#!?]/g, '');
      const ok = m.san === active.solutionSan || norm(m.san) === norm(active.solutionSan);

      if (ok) {
        playChessSound('success', user.preferences.soundEnabled);
        setBoardFen(c.fen());
        setSolvedCurrent(true);
        const already = progress.solvedIds.includes(active.id);
        const nextStreak = progress.streak + 1;
        saveProgress({
          solvedIds: already ? progress.solvedIds : [...progress.solvedIds, active.id],
          correct: progress.correct + 1,
          attempts: progress.attempts + 1,
          streak: nextStreak,
          bestStreak: Math.max(progress.bestStreak, nextStreak),
        });
        setFeedback({
          ok: true,
          text: `Spot on! ${m.san} punishes the trap. ${active.punishmentNote || active.whyBad}`,
        });
        if (!already) {
          onUpdateUser(
            (prev) => ({
              ...prev,
              challengeStats: {
                correct: prev.challengeStats.correct + 1,
                incorrect: prev.challengeStats.incorrect,
                totalMs: prev.challengeStats.totalMs + 4000,
              },
            }),
            25
          );
        }
        return true;
      }

      playChessSound('error', user.preferences.soundEnabled);
      saveProgress({
        ...progress,
        attempts: progress.attempts + 1,
        streak: 0,
      });
      setFeedback({
        ok: false,
        text: `${m.san} misses the sharpest reply. Try again or tap Hint for a clue.`,
      });
      return false;
    } catch {
      return false;
    }
  };

  const goNext = () => {
    setIdx((n) => (n + 1) % traps.length);
    setShowHint(false);
    setFeedback(null);
    setSolvedCurrent(false);
    setBoardFen(null);
  };

  const handleResetStats = () => {
    saveProgress({ solvedIds: [], correct: 0, attempts: 0, streak: 0, bestStreak: 0 });
    setFeedback(null);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <div className="mx-auto w-full min-w-0 trainer-stage-width lg:col-span-6 lg:mx-0">
        <ChessBoard
          fen={boardFen || active.setupFen}
          orientation={active.playerColor}
          interactive={!solvedCurrent}
          onMove={handleMove}
          lastMove={active.lastMove}
          preferences={user.preferences}
        />
      </div>

      <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-[#E5B85C]">
              <AlertTriangle className="h-3.5 w-3.5" />
              {active.openingName} ({active.eco})
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-[#AAB7C9]">
              Trap {(idx % traps.length) + 1} / {traps.length}
            </span>
          </div>

          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{active.title}</h2>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            {active.playerColor === 'w' ? 'White' : 'Black'} to move after{' '}
            <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">{active.lastBlunderSan}</strong>. Find the
            strongest punishment move on the board.
          </p>

          <div className="rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 dark:bg-[#182235] dark:text-[#CBD5E1]">
            {active.setupMoves.map((m, i) => (
              <span key={`${m}-${i}`} className="mr-1.5">
                {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}
                {m}
              </span>
            ))}
          </div>

          {showHint && (
            <p className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-2.5 text-xs text-slate-800 dark:text-[#F8FAFC]">
              <strong>Hint:</strong> {active.whyBad}
              {solvedCurrent || (
                <span className="ml-1 font-mono">
                  (Move starts with <strong>{active.solutionSan.slice(0, 2)}</strong>)
                </span>
              )}
            </p>
          )}

          {feedback && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                feedback.ok
                  ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-slate-900 dark:text-[#F8FAFC]'
                  : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-slate-900 dark:text-[#F8FAFC]'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowHint((h) => !h)}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]"
            >
              <Lightbulb className="h-3.5 w-3.5 text-[#E5B85C]" /> {showHint ? 'Hide Hint' : 'Hint'}
            </button>
            <button
              type="button"
              onClick={() => {
                setBoardFen(null);
                setSolvedCurrent(false);
                setFeedback(null);
              }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Retry
            </button>
            <button
              type="button"
              onClick={goNext}
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:bg-[#f0c975]"
            >
              <SkipForward className="h-3.5 w-3.5" /> {solvedCurrent ? 'Next Trap' : 'Skip'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Solved</p>
            <p className="font-mono text-lg font-bold text-[#22C55E] tabular-nums">
              {progress.solvedIds.length}/{traps.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Accuracy</p>
            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">{accuracy}%</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Streak</p>
              {progress.attempts > 0 && (
                <button
                  type="button"
                  onClick={handleResetStats}
                  className="text-[10px] font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  Reset
                </button>
              )}
            </div>
            <p className="inline-flex items-center gap-1 font-mono text-lg font-bold text-[#E5B85C] tabular-nums">
              <Flame className="h-4 w-4" />
              {progress.streak}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
