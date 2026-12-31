import React, { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { BookOpen, CheckCircle2, Lightbulb, Palette, Play, Star, XCircle } from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { playChessSound } from '../../chess/ranks.ts';
import { buildMoveArrow } from '../../chess/trainingHelpers.ts';
import type { AcademyUser, Opening } from '../../chess/types.ts';

interface RepertoireTrainerProps {
  user: AcademyUser;
  openings: Opening[];
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
}

interface RepDrill {
  opening: Opening;
  fen: string;
  expectedSan: string;
  moveNum: number;
  why: string;
  accuracy: number;
}

export const RepertoireTrainer: React.FC<RepertoireTrainerProps> = ({
  user,
  openings,
  onUpdateUser,
}) => {
  const { appearanceMode, activeBoardTheme, openThemeModal } = useAppearance();
  const savedIds = user.repertoireIds || [];
  const [sparring, setSparring] = useState(false);
  const [drillIdx, setDrillIdx] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [score, setScore] = useState({ ok: 0, total: 0 });
  const [filterSide, setFilterSide] = useState<'all' | 'White' | 'Black'>('all');

  const toggleRepertoire = (id: string) => {
    onUpdateUser((prev) => {
      const cur = prev.repertoireIds || [];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      return { ...prev, repertoireIds: next };
    });
  };

  const activeIds = savedIds.length > 0 ? savedIds : openings.slice(0, 4).map((o) => o.id);

  // Build drills weighted by lowest mastery accuracy and longest time since practiced
  const drills = useMemo<RepDrill[]>(() => {
    const selected = openings.filter((o) => activeIds.includes(o.id));
    const list: RepDrill[] = [];

    for (const op of selected) {
      const m = user.mastery[op.id];
      const acc = m?.moveAccuracy ?? 0;
      const v = op.variations[0];
      if (!v) continue;
      const c = new Chess();
      for (let i = 0; i < Math.min(v.moves.length, 10); i++) {
        const fenBefore = c.fen();
        const annot = v.moves[i];
        const isMyTurn = (op.side === 'White' && i % 2 === 0) || (op.side === 'Black' && i % 2 === 1);
        if (isMyTurn && i >= 1) {
          list.push({
            opening: op,
            fen: fenBefore,
            expectedSan: annot.san,
            moveNum: Math.floor(i / 2) + 1,
            why: annot.whyThisMove || `Key move in ${op.name}.`,
            accuracy: acc,
          });
        }
        try {
          c.move(annot.san);
        } catch {
          break;
        }
      }
    }

    // Prioritize weakest openings first
    list.sort((a, b) => a.accuracy - b.accuracy);
    return list;
  }, [openings, activeIds, user.mastery]);

  const active = drills[drillIdx % Math.max(1, drills.length)] || null;
  const orientation = active?.opening.side === 'Black' ? 'b' : 'w';

  const hintArrows = useMemo(() => {
    if (!showHint || !active) return [];
    const arr = buildMoveArrow(active.fen, active.expectedSan, '#38BDF8');
    return arr ? [arr] : [];
  }, [showHint, active]);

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
        setScore((s) => ({ ok: s.ok + 1, total: s.total + 1 }));
        setFeedback({ ok: true, text: `${m.san}! ${active.why}` });
        onUpdateUser((prev) => ({ ...prev }), 25);
        window.setTimeout(() => {
          setDrillIdx((i) => i + 1);
          setShowHint(false);
          setFeedback(null);
        }, 1100);
        return true;
      }

      playChessSound('error', user.preferences.soundEnabled);
      setScore((s) => ({ ok: s.ok, total: s.total + 1 }));
      setFeedback({ ok: false, text: `Played ${m.san}. In your repertoire, prefer ${active.expectedSan}.` });
      return false;
    } catch {
      return false;
    }
  };

  if (sparring && active) {
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="mx-auto w-full min-w-0 trainer-stage-width lg:col-span-6 lg:mx-0">
          <ChessBoard
            fen={active.fen}
            orientation={orientation}
            interactive
            onMove={handleMove}
            preferences={user.preferences}
            recommendedArrows={hintArrows}
            showThemeShortcut={false}
          />
        </div>
        <div className="mx-auto w-full min-w-0 trainer-stage-width space-y-3 lg:col-span-6 lg:max-w-none">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-amber-700 dark:text-[#E5B85C]">
                Mixed Repertoire · {active.opening.side}
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                {score.ok}/{score.total} accurate
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
              {active.opening.name} · Move {active.moveNum}
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
              Prioritized by weakest accuracy ({active.accuracy}%). Play your prepared move!
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-[#AAB7C9]"
              >
                <Lightbulb className="h-3.5 w-3.5 text-[#E5B85C]" /> {showHint ? 'Hide Arrow' : 'Hint Arrow'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrillIdx((i) => i + 1);
                  setShowHint(false);
                  setFeedback(null);
                }}
                className="min-h-[40px] rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827]"
              >
                Skip / Next
              </button>
              <button
                type="button"
                onClick={() => setSparring(false)}
                className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]"
              >
                Edit List
              </button>
            </div>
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
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
              <Palette className="h-4 w-4 shrink-0 text-[#E5B85C]" />
              <span className="truncate">
                Board Theme:{' '}
                <strong className="text-slate-900 dark:text-[#F8FAFC]">
                  {appearanceMode === 'cartoon' ? `Cartoon · ${activeBoardTheme.name}` : `Classic · ${activeBoardTheme.name}`}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={openThemeModal}
              aria-label="Change chessboard theme"
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-semibold transition touch-manipulation ${
                appearanceMode === 'cartoon'
                  ? 'border-pink-300 bg-pink-500/12 text-pink-700 hover:bg-pink-500/20 dark:border-pink-400/45 dark:bg-pink-400/15 dark:text-pink-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#E5B85C] dark:border-slate-600 dark:bg-[#182235] dark:text-[#F8FAFC]'
              }`}
            >
              Change Theme
            </button>
          </div>
        </div>
      </div>
    );
  }

  const visibleOpenings = openings.filter((o) => filterSide === 'all' || o.side === filterSide);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#E5B85C]" /> My Repertoire ({savedIds.length} starred)
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#AAB7C9]">
            Star your go-to White &amp; Black openings to drill weakest lines together in one mixed session.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDrillIdx(0);
            setFeedback(null);
            setShowHint(false);
            setSparring(true);
          }}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 text-xs font-bold text-[#101827] hover:bg-[#d8ab4e]"
        >
          <Play className="h-3.5 w-3.5" /> Spar My Repertoire ({drills.length} moves)
        </button>
      </div>

      <div className="flex gap-1.5">
        {(['all', 'White', 'Black'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterSide(s)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
              filterSide === s
                ? 'bg-[#E5B85C] text-[#101827]'
                : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#182235] dark:text-[#AAB7C9]'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {visibleOpenings.map((op) => {
          const starred = savedIds.includes(op.id);
          const acc = user.mastery[op.id]?.moveAccuracy ?? 0;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => toggleRepertoire(op.id)}
              className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left text-xs transition ${
                starred
                  ? 'border-[#E5B85C] bg-[#E5B85C]/10'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700/60 dark:bg-[#202D42]'
              }`}
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">{op.name}</p>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  {op.eco} · {op.side} · {acc}% acc
                </p>
              </div>
              <Star
                className={`h-4 w-4 shrink-0 ${
                  starred ? 'fill-[#E5B85C] text-[#E5B85C]' : 'text-slate-300 dark:text-slate-600'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
