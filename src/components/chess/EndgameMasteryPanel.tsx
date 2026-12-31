import React, { useState } from 'react';
import { Chess } from 'chess.js';
import { CheckCircle2, Crown, Flame, Lightbulb, RotateCcw, SkipForward, XCircle } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { ENDGAME_DRILLS } from '../../chess/endgameDrills.ts';
import { playChessSound } from '../../chess/ranks.ts';
import type { AcademyUser } from '../../chess/types.ts';

const STORAGE_KEY = 'gambit_endgame_mastery_v1';

interface EndgameProgress {
  solvedIds: string[];
  streak: number;
  bestStreak: number;
}

function loadProgress(): EndgameProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { solvedIds: [], streak: 0, bestStreak: 0 };
    const p = JSON.parse(raw) as Partial<EndgameProgress>;
    return {
      solvedIds: Array.isArray(p.solvedIds) ? p.solvedIds : [],
      streak: typeof p.streak === 'number' ? p.streak : 0,
      bestStreak: typeof p.bestStreak === 'number' ? p.bestStreak : 0,
    };
  } catch {
    return { solvedIds: [], streak: 0, bestStreak: 0 };
  }
}

interface EndgameMasteryPanelProps {
  user: AcademyUser;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

export const EndgameMasteryPanel: React.FC<EndgameMasteryPanelProps> = ({ user, onUpdateUser }) => {
  const [progress, setProgress] = useState<EndgameProgress>(loadProgress);
  const [idx, setIdx] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [solvedCurrent, setSolvedCurrent] = useState(false);
  const [boardFen, setBoardFen] = useState<string | null>(null);

  const drill = ENDGAME_DRILLS[idx % ENDGAME_DRILLS.length];

  const saveProgress = (next: EndgameProgress) => {
    setProgress(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleMove = (from: string, to: string, promotion?: string): boolean => {
    if (solvedCurrent) return false;
    const c = new Chess(drill.fen);
    try {
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const expected = drill.solutionSan[0];
      const norm = (s: string) => s.replace(/[+#!?]/g, '');
      const ok = m.san === expected || norm(m.san) === norm(expected);

      if (ok) {
        playChessSound('success', user.preferences.soundEnabled);
        setBoardFen(c.fen());
        setSolvedCurrent(true);
        const already = progress.solvedIds.includes(drill.id);
        const nextStreak = progress.streak + 1;
        saveProgress({
          solvedIds: already ? progress.solvedIds : [...progress.solvedIds, drill.id],
          streak: nextStreak,
          bestStreak: Math.max(progress.bestStreak, nextStreak),
        });
        setFeedback({ ok: true, text: `Solved with ${m.san}! ${drill.explanation}` });
        if (!already) {
          onUpdateUser(
            (prev) => {
              const st = prev.trainerStats || {
                attempted: 0,
                solved: 0,
                middlegameSolved: 0,
                endgameSolved: 0,
                checkmateSolved: 0,
                completedIds: [],
              };
              const nextDone = st.completedIds.includes(drill.id)
                ? st.completedIds
                : [...st.completedIds, drill.id];
              return {
                ...prev,
                trainerStats: {
                  ...st,
                  attempted: st.attempted + 1,
                  solved: st.solved + 1,
                  endgameSolved: st.endgameSolved + 1,
                  completedIds: nextDone,
                },
              };
            },
            50
          );
        }
        return true;
      }

      playChessSound('error', user.preferences.soundEnabled);
      saveProgress({ ...progress, streak: 0 });
      setFeedback({ ok: false, text: `${m.san} isn't the cleanest winning move here. Try again!` });
      return false;
    } catch {
      return false;
    }
  };

  const selectDrill = (nextIdx: number) => {
    setIdx(nextIdx);
    setShowHint(false);
    setFeedback(null);
    setSolvedCurrent(false);
    setBoardFen(null);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      <div className="mx-auto w-full min-w-0 trainer-stage-width lg:col-span-6 lg:mx-0">
        <ChessBoard
          fen={boardFen || drill.fen}
          orientation={drill.playerColor}
          interactive={!solvedCurrent}
          onMove={handleMove}
          preferences={user.preferences}
        />
      </div>

      <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-[#E5B85C]">
              <Crown className="h-3.5 w-3.5" />
              {drill.category} · {drill.difficulty}
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-[#AAB7C9]">
              {(idx % ENDGAME_DRILLS.length) + 1} / {ENDGAME_DRILLS.length}
            </span>
          </div>

          <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">{drill.title}</h2>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">{drill.goal}</p>

          {showHint && (
            <p className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-2.5 text-xs text-slate-800 dark:text-[#F8FAFC]">
              <strong>Hint:</strong> {drill.hint}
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
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={() => selectDrill((idx + 1) % ENDGAME_DRILLS.length)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:bg-[#f0c975]"
            >
              <SkipForward className="h-3.5 w-3.5" /> Next Drill
            </button>
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <p className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-[#AAB7C9]">
              Mastery Pack ({progress.solvedIds.length}/{ENDGAME_DRILLS.length} solved)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ENDGAME_DRILLS.map((d, i) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => selectDrill(i)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    i === idx % ENDGAME_DRILLS.length
                      ? 'border-[#E5B85C] bg-[#E5B85C]/20 text-slate-900 dark:text-[#F8FAFC]'
                      : progress.solvedIds.includes(d.id)
                        ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]'
                  }`}
                >
                  {d.title}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Drills Solved</p>
            <p className="font-mono text-lg font-bold text-[#22C55E] tabular-nums">
              {progress.solvedIds.length} / {ENDGAME_DRILLS.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Current Streak</p>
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
