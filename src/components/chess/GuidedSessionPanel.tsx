import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { CheckCircle2, Clock, Lightbulb, Play, Trophy, X, XCircle } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { playChessSound } from '../../chess/ranks.ts';
import { buildMoveArrow } from '../../chess/trainingHelpers.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface SessionItem {
  stage: 1 | 2 | 3;
  stageName: string;
  title: string;
  fen: string;
  expectedSan: string;
  hint: string;
  explanation: string;
}

interface GuidedSessionPanelProps {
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
  onClose: () => void;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

export const GuidedSessionPanel: React.FC<GuidedSessionPanelProps> = ({
  user,
  openings,
  exercises,
  onClose,
  onUpdateUser,
}) => {
  const items = useMemo<SessionItem[]>(() => {
    const out: SessionItem[] = [];

    // Stage 1: Due Reviews (up to 2)
    const due = user.reviewQueue
      .filter((r) => new Date(r.dueAt).getTime() <= Date.now())
      .slice(0, 2);
    for (const r of due) {
      out.push({
        stage: 1,
        stageName: 'Warm-up Review',
        title: r.prompt,
        fen: r.fen,
        expectedSan: r.expectedSan,
        hint: `Look for the key move you previously studied (${r.expectedSan[0]}...).`,
        explanation: `Great recall! ${r.expectedSan} keeps this position sharp.`,
      });
    }
    if (out.length === 0 && openings[0]?.variations[0]?.moves[2]) {
      const op = openings[0];
      const c = new Chess();
      c.move(op.variations[0].moves[0].san);
      c.move(op.variations[0].moves[1].san);
      out.push({
        stage: 1,
        stageName: 'Warm-up Review',
        title: `${op.name} — Key Development`,
        fen: c.fen(),
        expectedSan: op.variations[0].moves[2].san,
        hint: op.variations[0].moves[2].beginnerTip || 'Develop a piece toward the center.',
        explanation: op.variations[0].moves[2].whyThisMove,
      });
    }

    // Stage 2: Tactics & Mates (2)
    const tactics = exercises
      .filter((e) => e.trainer_type === 'checkmate' || e.trainer_type === 'blunder' || e.trainer_type === 'middlegame')
      .slice(0, 2);
    for (const ex of tactics) {
      if (!ex.solutionMoves[0]) continue;
      out.push({
        stage: 2,
        stageName: 'Tactics Sprint',
        title: ex.title,
        fen: ex.fen,
        expectedSan: ex.solutionMoves[0],
        hint: ex.hint,
        explanation: ex.explanation || `Winning move: ${ex.solutionMoves[0]}.`,
      });
    }

    // Stage 3: Endgame or Opening Line (2)
    const endgames = exercises.filter((e) => e.trainer_type === 'endgame').slice(0, 2);
    for (const ex of endgames) {
      if (!ex.solutionMoves[0]) continue;
      out.push({
        stage: 3,
        stageName: 'Endgame Mastery',
        title: ex.title,
        fen: ex.fen,
        expectedSan: ex.solutionMoves[0],
        hint: ex.hint,
        explanation: ex.explanation || `Strongest technique: ${ex.solutionMoves[0]}.`,
      });
    }
    if (out.filter((i) => i.stage === 3).length === 0 && openings[1]?.variations[0]) {
      const op = openings[1];
      const v = op.variations[0];
      const c = new Chess();
      const targetIdx = Math.min(2, v.moves.length - 1);
      for (let i = 0; i < targetIdx; i++) {
        try {
          c.move(v.moves[i].san);
        } catch {
          break;
        }
      }
      if (v.moves[targetIdx]) {
        out.push({
          stage: 3,
          stageName: 'Opening Precision',
          title: `${op.name} — Move ${Math.floor(targetIdx / 2) + 1}`,
          fen: c.fen(),
          expectedSan: v.moves[targetIdx].san,
          hint: v.moves[targetIdx].beginnerTip || 'Play the core opening move.',
          explanation: v.moves[targetIdx].whyThisMove,
        });
      }
    }

    return out;
  }, [user.reviewQueue, openings, exercises]);

  const [idx, setIdx] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (finished) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [finished]);

  const active = items[idx] || null;
  const orientation = useMemo(() => {
    if (!active) return 'w' as const;
    try {
      return new Chess(active.fen).turn();
    } catch {
      return 'w' as const;
    }
  }, [active]);

  const hintArrows = useMemo(() => {
    if (!showHint || !active) return [];
    const arr = buildMoveArrow(active.fen, active.expectedSan, '#38BDF8');
    return arr ? [arr] : [];
  }, [showHint, active]);

  const nextStep = () => {
    setShowHint(false);
    setFeedback(null);
    if (idx + 1 >= items.length) {
      setFinished(true);
      onUpdateUser((prev) => prev, 100);
    } else {
      setIdx((i) => i + 1);
    }
  };

  const handleMove = (from: string, to: string, promotion?: string): boolean => {
    if (!active) return false;
    try {
      const c = new Chess(active.fen);
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      const norm = (s: string) => s.replace(/[+#!?]/g, '');
      const ok = m.san === active.expectedSan || norm(m.san) === norm(active.expectedSan);
      if (ok) {
        playChessSound('success', user.preferences.soundEnabled);
        setCorrect((n) => n + 1);
        setFeedback({ ok: true, text: `${m.san}! ${active.explanation}` });
        return true;
      }
      playChessSound('error', user.preferences.soundEnabled);
      setFeedback({ ok: false, text: `Played ${m.san}. Try again or reveal the hint arrow.` });
      return false;
    } catch {
      return false;
    }
  };

  const pct = items.length > 0 ? Math.round(((finished ? items.length : idx) / items.length) * 100) : 0;
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  if (finished) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-[#E5B85C]/50 bg-white p-6 text-center space-y-4 dark:bg-[#202D42]">
        <Trophy className="mx-auto h-12 w-12 text-[#E5B85C]" />
        <h2 className="text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">Daily Session Complete!</h2>
        <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
          You finished all {items.length} guided drills with {correct} first-try solves and earned <strong>+100 XP</strong>.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#E5B85C] px-6 text-xs font-bold text-[#101827]"
        >
          Back to Trainer
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-[#E5B85C]/40 bg-white p-4 dark:bg-[#182235]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-amber-700 dark:text-[#E5B85C]">
            10-Minute Daily Session · Step {idx + 1} of {items.length}
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
            Stage {active?.stage}: {active?.stageName}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-[#AAB7C9]">
            <Clock className="h-3.5 w-3.5 text-[#E5B85C]" /> {mins}:{String(secs).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#202D42]"
            aria-label="Exit guided session"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div className="h-full bg-[#E5B85C] transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>

      {active && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="mx-auto w-full min-w-0 trainer-stage-width lg:col-span-6 lg:mx-0">
            <ChessBoard
              fen={active.fen}
              orientation={orientation}
              interactive
              onMove={handleMove}
              preferences={user.preferences}
              recommendedArrows={hintArrows}
            />
          </div>
          <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
            <p className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{active.title}</p>
            <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
              {orientation === 'w' ? 'White' : 'Black'} to move. Solve to advance to the next stage.
            </p>
            {showHint && (
              <p className="rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-3 text-xs text-slate-800 dark:text-[#F8FAFC]">
                <strong>Hint:</strong> {active.hint}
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
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-[#AAB7C9]"
              >
                <Lightbulb className="h-3.5 w-3.5 text-[#E5B85C]" /> {showHint ? 'Hide Hint' : 'Hint'}
              </button>
              <button
                type="button"
                onClick={nextStep}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E5B85C] text-xs font-bold text-[#101827]"
              >
                <Play className="h-3.5 w-3.5" /> {idx + 1 >= items.length ? 'Finish' : 'Next Drill'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
