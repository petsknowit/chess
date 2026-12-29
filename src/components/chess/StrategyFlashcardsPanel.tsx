import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Layers, RotateCw, Shuffle } from 'lucide-react';
import { OPENING_BREAKDOWNS } from '../../chess/openingBreakdowns.ts';
import type { Opening } from '../../chess/types.ts';

interface FlashcardItem {
  id: string;
  openingName: string;
  category: 'Plans' | 'Pawn Breaks' | 'Squares' | 'Mistakes';
  prompt: string;
  answer: string;
}

const STORAGE_KEY = 'gambit_strategy_flashcards_v1';

function loadKnownIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

interface StrategyFlashcardsPanelProps {
  openings: Opening[];
}

export const StrategyFlashcardsPanel: React.FC<StrategyFlashcardsPanelProps> = ({ openings }) => {
  const [category, setCategory] = useState<'All' | FlashcardItem['category']>('All');
  const [knownIds, setKnownIds] = useState<string[]>(loadKnownIds);
  const [seed, setSeed] = useState(0);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const deck = useMemo<FlashcardItem[]>(() => {
    const opMap = new Map(openings.map((o) => [o.id, o]));
    const cards: FlashcardItem[] = [];
    for (const [openingId, bd] of Object.entries(OPENING_BREAKDOWNS)) {
      const name = opMap.get(openingId)?.name || openingId.replace(/_/g, ' ');
      cards.push({
        id: `${openingId}_plan`,
        openingName: name,
        category: 'Plans',
        prompt: `What is White's primary strategic plan in the ${name}?`,
        answer: bd.strategy.whitePlan,
      });
      if (bd.middlegamePlans.pawnBreaks.length > 0) {
        cards.push({
          id: `${openingId}_breaks`,
          openingName: name,
          category: 'Pawn Breaks',
          prompt: `Which signature pawn breaks define the ${name}?`,
          answer: bd.middlegamePlans.pawnBreaks.join(' · '),
        });
      }
      if (bd.strategy.centralSquares.length > 0) {
        cards.push({
          id: `${openingId}_squares`,
          openingName: name,
          category: 'Squares',
          prompt: `Which central squares matter most in the ${name}?`,
          answer: bd.strategy.centralSquares.join(', '),
        });
      }
      if (bd.mistakesToAvoid[0]) {
        cards.push({
          id: `${openingId}_mistake`,
          openingName: name,
          category: 'Mistakes',
          prompt: `Top mistake to avoid in the ${name}: "${bd.mistakesToAvoid[0].title}". Why is it bad?`,
          answer: bd.mistakesToAvoid[0].whyBad,
        });
      }
    }
    const filtered = category === 'All' ? cards : cards.filter((c) => c.category === category);
    if (seed === 0) return filtered;
    const copy = [...filtered];
    let s = seed * 9301 + 49297;
    for (let i = copy.length - 1; i > 0; i--) {
      s = (s * 9301 + 49297) % 233280;
      const j = Math.floor((s / 233280) * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [openings, category, seed]);

  const card = deck[idx % Math.max(1, deck.length)] || null;
  const knownSet = useMemo(() => new Set(knownIds), [knownIds]);
  const knownCount = deck.filter((c) => knownSet.has(c.id)).length;

  const persistKnown = (next: string[]) => {
    setKnownIds(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const markStatus = (known: boolean) => {
    if (!card) return;
    const next = known
      ? Array.from(new Set([...knownIds, card.id]))
      : knownIds.filter((id) => id !== card.id);
    persistKnown(next);
    setFlipped(false);
    setIdx((n) => (n + 1) % Math.max(1, deck.length));
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#E5B85C]" />
          <span className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Strategy Flashcards</span>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-[#AAB7C9]">
            {knownCount}/{deck.length} mastered
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'Plans', 'Pawn Breaks', 'Squares', 'Mistakes'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                setIdx(0);
                setFlipped(false);
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                category === cat
                  ? 'bg-[#E5B85C] text-[#101827]'
                  : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-[#AAB7C9]'
              }`}
            >
              {cat}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setSeed((s) => s + 1);
              setIdx(0);
              setFlipped(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
          >
            <Shuffle className="h-3 w-3" /> Shuffle
          </button>
        </div>
      </div>

      {card && (
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="flex min-h-[220px] w-full flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-6 text-left transition hover:border-[#E5B85C] dark:border-slate-700/80 dark:bg-[#202D42]"
        >
          <div className="flex w-full items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-amber-700 dark:text-[#E5B85C]">
              {card.category} · {card.openingName}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-slate-500 tabular-nums dark:text-[#AAB7C9]">
              {knownSet.has(card.id) && <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />}
              {(idx % deck.length) + 1} / {deck.length}
            </span>
          </div>

          <div className="py-4">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {flipped ? 'Answer' : 'Question — Click card to flip'}
            </p>
            <p className="text-base font-semibold leading-relaxed text-slate-900 dark:text-[#F8FAFC]">
              {flipped ? card.answer : card.prompt}
            </p>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#AAB7C9]">
            <RotateCw className="h-3.5 w-3.5" />
            {flipped ? 'Click to see question' : 'Tap to reveal strategic answer'}
          </div>
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              setIdx((n) => (n - 1 + deck.length) % Math.max(1, deck.length));
            }}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <button
            type="button"
            onClick={() => {
              setFlipped(false);
              setIdx((n) => (n + 1) % Math.max(1, deck.length));
            }}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => markStatus(false)}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 text-xs font-semibold text-amber-700 dark:text-[#E5B85C]"
          >
            Still Learning
          </button>
          <button
            type="button"
            onClick={() => markStatus(true)}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#22C55E] px-4 text-xs font-bold text-[#101827]"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Got It
          </button>
        </div>
      </div>
    </div>
  );
};
