import React, { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { ArrowRight, Compass, RotateCcw, Undo2 } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { OPENING_BOOK_REPLIES } from '../../chess/openings.ts';
import { playChessSound } from '../../chess/ranks.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface ExplorerViewProps {
  user: AcademyUser;
  openings: Opening[];
  onOpenOpening: (openingId: string) => void;
}

export const ExplorerView: React.FC<ExplorerViewProps> = ({ user, openings, onOpenOpening }) => {
  const [moves, setMoves] = useState<string[]>([]);

  const chess = useMemo(() => {
    const c = new Chess();
    for (const san of moves) {
      try {
        c.move(san);
      } catch {
        break;
      }
    }
    return c;
  }, [moves]);

  const fenKey = chess.fen().split(' ').slice(0, 4).join(' ');
  const bookMoves = OPENING_BOOK_REPLIES[fenKey] || [];

  const matchingOpenings = useMemo(() => {
    return openings
      .map((op) => {
        const matchedVars = op.variations.filter((v) =>
          moves.every((mv, idx) => v.moves[idx]?.san === mv)
        );
        return { op, matchedVars };
      })
      .filter((x) => x.matchedVars.length > 0);
  }, [openings, moves]);

  const pushMove = (san: string) => {
    const next = new Chess(chess.fen());
    try {
      const m = next.move(san);
      if (!m) return;
      playChessSound(m.captured ? 'capture' : 'move', user.preferences.soundEnabled);
      setMoves((prev) => [...prev, m.san]);
    } catch {
      // ignore invalid
    }
  };

  const handleBoardMove = (from: string, to: string, promotion?: string): boolean => {
    const next = new Chess(chess.fen());
    try {
      const m = next.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      playChessSound(m.captured ? 'capture' : 'move', user.preferences.soundEnabled);
      setMoves((prev) => [...prev, m.san]);
      return true;
    } catch {
      return false;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Opening Explorer
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            Play moves freely to browse verified academy theory lines and ECO classifications.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={moves.length === 0}
            onClick={() => setMoves((m) => m.slice(0, -1))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <Undo2 className="h-3.5 w-3.5" /> Step Back
          </button>
          <button
            type="button"
            disabled={moves.length === 0}
            onClick={() => setMoves([])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-6">
          <ChessBoard
            fen={chess.fen()}
            interactive={true}
            onMove={handleBoardMove}
            preferences={user.preferences}
          />
          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs text-slate-700 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]">
            {moves.length === 0
              ? 'Starting position — click a piece or select a theory move.'
              : moves.map((m, i) => `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}${m}`).join(' ')}
          </div>
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-[#C6922B] dark:text-[#E5B85C]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Academy Book Continuations
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
              Moves shown strictly reflect verified variations stored in Gambit Academy.
            </p>

            {bookMoves.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {bookMoves.map((san) => (
                  <button
                    key={san}
                    type="button"
                    onClick={() => pushMove(san)}
                    className="rounded-xl border border-[#E5B85C]/50 bg-[#E5B85C]/10 px-4 py-2 font-mono text-sm font-bold text-slate-900 transition hover:bg-[#E5B85C] hover:text-[#101827] dark:text-[#E5B85C]"
                  >
                    {san}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-[#182235] dark:text-[#AAB7C9]">
                No further book continuations recorded from this position. Try stepping back or exploring legal play on the board.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Matching Repertoire Lines ({matchingOpenings.length})
            </h2>
            <div className="mt-3 space-y-2.5">
              {matchingOpenings.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                  This move order leaves the published academy repertoire.
                </p>
              ) : (
                matchingOpenings.map(({ op, matchedVars }) => (
                  <div
                    key={op.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700/60 dark:bg-[#182235]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{op.name}</p>
                        <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
                          {op.eco} · {op.side} · {matchedVars.map((v) => v.name).join(', ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenOpening(op.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E5B85C] px-3 py-1.5 text-xs font-semibold text-[#101827]"
                      >
                        Study <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
