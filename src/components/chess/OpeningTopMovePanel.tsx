import React, { useEffect, useMemo, useRef } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  RotateCcw,
  SkipBack,
  X,
  XCircle,
} from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import type { MoveAnnotation, Opening, VariationLine } from '../../chess/types.ts';

export interface OpeningHintDetails {
  focusLabel: string;
  level1Text: string;
  level2Text: string;
  sourceSquare?: string;
  targetSquare?: string;
}

interface OpeningTopMovePanelProps {
  opening: Opening;
  variation: VariationLine | null;
  lessonTab: 'learn' | 'memory';
  stepIdx: number;
  totalSteps: number;
  currentTurnColor: 'w' | 'b';
  opponentThinking: boolean;
  boardStatus: { label: string; tone: 'danger' | 'warning' | 'info' } | null;
  activeAnnotation: MoveAnnotation | null;
  nextExpectedMove: MoveAnnotation | null;
  hintLevel: 0 | 1 | 2;
  hintDetails: OpeningHintDetails | null;
  showExplanation: boolean;
  onToggleExplanation: () => void;
  onRequestHint: () => void;
  onDismissHint: () => void;
  onSelectStep: (targetStepIdx: number) => void;
  onStepNext: () => void;
  onReturnToStart: () => void;
  onRestart: () => void;
  feedback: { kind: 'success' | 'error' | 'info'; text: string } | null;
  correctMoves: number;
  wrongMoves: number;
  continuationEnabled?: boolean;
  onPlayOn?: () => void;
}

interface MovePair {
  moveNumber: number;
  white?: { idx: number; move: MoveAnnotation };
  black?: { idx: number; move: MoveAnnotation };
}

export const OpeningTopMovePanel: React.FC<OpeningTopMovePanelProps> = ({
  variation,
  lessonTab,
  stepIdx,
  totalSteps,
  currentTurnColor,
  opponentThinking,
  boardStatus,
  activeAnnotation,
  nextExpectedMove,
  hintLevel,
  hintDetails,
  showExplanation,
  onToggleExplanation,
  onRequestHint,
  onDismissHint,
  onSelectStep,
  onStepNext,
  onReturnToStart,
  onRestart,
  feedback,
  correctMoves,
  wrongMoves,
  continuationEnabled,
  onPlayOn,
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';
  const moveStripRef = useRef<HTMLDivElement | null>(null);
  const activeMoveBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextRecommendedBtnRef = useRef<HTMLButtonElement | null>(null);

  const isLineComplete = Boolean(variation && stepIdx >= totalSteps);
  const currentMoveNumber = isLineComplete
    ? Math.max(1, Math.ceil(totalSteps / 2))
    : Math.floor(stepIdx / 2) + 1;
  const progressPct = totalSteps > 0 ? Math.min(100, Math.round((stepIdx / totalSteps) * 100)) : 0;

  // Group moves into standard notation pairs: 1. e4 e5   2. Nf3 Nc6
  const movePairs = useMemo<MovePair[]>(() => {
    const moves = variation?.moves || [];
    const pairs: MovePair[] = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: { idx: i, move: moves[i] },
        black: moves[i + 1] ? { idx: i + 1, move: moves[i + 1] } : undefined,
      });
    }
    return pairs;
  }, [variation]);

  // Keep the current/recommended move centered horizontally without causing vertical page scroll
  useEffect(() => {
    const container = moveStripRef.current;
    const target = activeMoveBtnRef.current || nextRecommendedBtnRef.current;
    if (!container || !target) return;
    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const offsetLeft = targetRect.left - containerRect.left + container.scrollLeft;
    const nextScrollLeft = Math.max(0, offsetLeft - container.clientWidth / 2 + targetRect.width / 2);
    container.scrollTo({ left: nextScrollLeft, behavior: 'smooth' });
  }, [stepIdx, variation?.id]);

  // Current pair context (White move + Black response for the current move number)
  const activePair = useMemo(() => {
    const moves = variation?.moves || [];
    const pairIndex = stepIdx > 0 ? Math.floor((stepIdx - 1) / 2) : 0;
    const whiteMove = moves[pairIndex * 2];
    const blackMove = moves[pairIndex * 2 + 1];
    return {
      moveNumber: pairIndex + 1,
      whiteSan: whiteMove?.san || null,
      blackSan: blackMove?.san || null,
      whiteStep: pairIndex * 2 + 1,
      blackStep: pairIndex * 2 + 2,
    };
  }, [variation, stepIdx]);

  const turnLabel = isLineComplete
    ? 'Lesson complete'
    : opponentThinking
      ? 'Opponent moving...'
      : currentTurnColor === 'w'
        ? 'White to move'
        : 'Black to move';

  const explanationMove = activeAnnotation || nextExpectedMove;
  const isExplainingNext = !activeAnnotation && Boolean(nextExpectedMove);

  const canJumpToStep = (targetStep: number) => {
    if (lessonTab === 'learn') return true;
    // In Memory mode, allow revisiting starting position or already-completed moves only
    return targetStep <= stepIdx;
  };

  const accuracyPct = Math.round((correctMoves / Math.max(1, correctMoves + wrongMoves)) * 100);

  return (
    <div
      className={`w-full max-w-full min-w-0 overflow-hidden transition-colors duration-200 ${
        isCartoon
          ? 'rounded-2xl border-2 border-violet-200/90 bg-white shadow-[0_10px_28px_-14px_rgba(124,58,237,0.22)] dark:border-violet-500/40 dark:bg-[#1B193A]'
          : 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/70 dark:bg-[#182235]'
      }`}
    >
      {/* Top Integrated Progress Bar */}
      <div
        className={`h-[3px] w-full sm:h-1 ${
          isCartoon ? 'bg-violet-100 dark:bg-[#12102A]' : 'bg-slate-100 dark:bg-slate-800'
        }`}
      >
        <div
          className={`h-full transition-all duration-200 ${
            isLineComplete
              ? 'bg-[#22C55E]'
              : isCartoon
                ? 'bg-gradient-to-r from-sky-400 via-violet-500 to-pink-500'
                : 'bg-[#E5B85C]'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Section 1: Turn, Move #, Next Move & Progress */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-slate-100 px-2.5 py-1 sm:gap-x-3 sm:gap-y-1.5 sm:px-4 sm:py-2 dark:border-slate-700/50">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-600 sm:text-xs dark:text-[#AAB7C9]">
          <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            Move {currentMoveNumber}
          </span>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 font-medium sm:gap-1.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-sm border sm:h-2.5 sm:w-2.5 ${
                currentTurnColor === 'w'
                  ? 'border-slate-400 bg-white shadow-2xs'
                  : 'border-slate-500 bg-slate-900'
              }`}
              aria-hidden="true"
            />
            <span className="truncate text-slate-800 dark:text-slate-100">{turnLabel}</span>
          </span>
          {boardStatus && (
            <>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span
                className={`font-semibold ${
                  boardStatus.tone === 'danger'
                    ? 'text-red-600 dark:text-red-400'
                    : boardStatus.tone === 'warning'
                      ? 'text-amber-600 dark:text-[#E5B85C]'
                      : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {boardStatus.label}
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 text-[11px] sm:gap-2 sm:text-xs">
          {lessonTab === 'learn' && nextExpectedMove ? (
            <button
              type="button"
              onClick={onStepNext}
              title={`Play next recommended move ${nextExpectedMove.san}`}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition active:scale-[0.97] sm:rounded-lg sm:px-2 sm:text-[11px] ${
                isCartoon
                  ? 'bg-pink-500/15 text-pink-700 hover:bg-pink-500/25 dark:bg-pink-500/25 dark:text-pink-200'
                  : 'bg-[#E5B85C]/20 text-[#8A5D0A] hover:bg-[#E5B85C]/30 dark:text-[#F5D27D]'
              }`}
            >
              <span>Next: {nextExpectedMove.san}</span>
            </button>
          ) : lessonTab === 'memory' && !isLineComplete ? (
            <span className="font-mono text-[10px] font-semibold text-slate-600 tabular-nums sm:text-[11px] dark:text-[#AAB7C9]">
              {correctMoves}✓ {wrongMoves > 0 ? `· ${wrongMoves}✗` : ''}
            </span>
          ) : null}
          <span className="font-mono text-[10px] font-semibold text-slate-500 tabular-nums sm:text-[11px] dark:text-[#AAB7C9]">
            {stepIdx}/{totalSteps}
          </span>
        </div>
      </div>

      {/* Section 2: Horizontally Scrollable Standard Algebraic Move Sequence */}
      <div
        ref={moveStripRef}
        className={`flex w-0 min-w-full items-center gap-1 overflow-x-auto border-b px-2.5 py-1 no-scrollbar sm:gap-1.5 sm:px-4 sm:py-2 ${
          isCartoon
            ? 'border-violet-100 bg-violet-50/40 dark:border-violet-500/25 dark:bg-[#14122E]'
            : 'border-slate-100 bg-slate-50/70 dark:border-slate-700/50 dark:bg-[#121A2A]'
        }`}
        aria-label="Opening move sequence"
      >
        <button
          type="button"
          onClick={onReturnToStart}
          title="Return to starting position"
          aria-label="Return to starting position"
          className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 font-mono text-[10px] font-semibold transition touch-manipulation sm:h-8 sm:rounded-lg sm:px-2 sm:text-[11px] ${
            stepIdx === 0
              ? isCartoon
                ? 'bg-violet-600 text-white shadow-xs'
                : 'bg-[#E5B85C] text-[#101827] font-bold shadow-xs'
              : 'text-slate-600 hover:bg-slate-200/70 dark:text-[#AAB7C9] dark:hover:bg-slate-800'
          }`}
        >
          <SkipBack className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          <span>Start</span>
        </button>

        {movePairs.map((pair) => (
          <div key={pair.moveNumber} className="flex shrink-0 items-center gap-1">
            <span className="pl-0.5 font-mono text-[10px] font-medium text-slate-400 tabular-nums sm:pl-1 sm:text-[11px] dark:text-slate-500">
              {pair.moveNumber}.
            </span>
            {[pair.white, pair.black].map((entry) => {
              if (!entry) return null;
              const moveStep = entry.idx + 1;
              const isCurrent = stepIdx === moveStep;
              const isPrevious = stepIdx > moveStep;
              const isRecommended = lessonTab === 'learn' && stepIdx === entry.idx;
              const isMasked = lessonTab === 'memory' && stepIdx < moveStep;
              const clickable = canJumpToStep(moveStep);

              let chipClass = '';
              if (isCurrent) {
                chipClass = isCartoon
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white font-bold shadow-xs ring-2 ring-pink-300/60 dark:ring-pink-400/40'
                  : 'bg-[#E5B85C] text-[#101827] font-bold shadow-xs ring-2 ring-[#E5B85C]/35';
              } else if (isRecommended) {
                chipClass = isCartoon
                  ? 'border border-dashed border-pink-400 bg-pink-500/10 text-pink-700 font-semibold dark:border-pink-400/70 dark:text-pink-200'
                  : 'border border-dashed border-[#C89632] bg-[#E5B85C]/12 text-[#8A5D0A] font-semibold dark:border-[#E5B85C]/70 dark:text-[#F5D27D]';
              } else if (isPrevious) {
                chipClass =
                  'bg-white text-slate-700 border border-slate-200/80 hover:border-slate-300 dark:bg-[#1E293B] dark:border-slate-700 dark:text-slate-200';
              } else {
                chipClass =
                  'text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800/70 dark:hover:text-slate-300';
              }

              return (
                <button
                  key={`${entry.move.san}-${entry.idx}`}
                  ref={isCurrent ? activeMoveBtnRef : isRecommended ? nextRecommendedBtnRef : undefined}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onSelectStep(moveStep)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md px-1.5 font-mono text-[11px] tabular-nums transition touch-manipulation disabled:cursor-default sm:h-8 sm:rounded-lg sm:px-2 sm:text-xs ${chipClass}`}
                >
                  {isMasked ? '•••' : entry.move.san}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Section 3: Concise Active Move Explanation, Feedback & Progressive Hint */}
      <div className="px-2.5 py-1.5 sm:px-4 sm:py-3">
        {/* White & Black move context line for current pair (hidden on compact mobile since shown above) */}
        {stepIdx > 0 && (
          <div className="mb-1.5 hidden flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 sm:flex dark:text-[#AAB7C9]">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Move {activePair.moveNumber}:
            </span>
            {activePair.whiteSan && (
              <span>
                White{' '}
                <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">
                  {activePair.whiteSan}
                </strong>
              </span>
            )}
            {activePair.blackSan && stepIdx >= activePair.blackStep && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Black{' '}
                  <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {activePair.blackSan}
                  </strong>
                </span>
              </>
            )}
            {lessonTab === 'learn' && nextExpectedMove && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Recommended:{' '}
                  <strong
                    className={`font-mono ${
                      isCartoon ? 'text-pink-600 dark:text-pink-300' : 'text-[#8A5D0A] dark:text-[#E5B85C]'
                    }`}
                  >
                    {nextExpectedMove.san}
                  </strong>
                </span>
              </>
            )}
          </div>
        )}

        {/* Wrong move feedback alert (stays visible until resolved or stepped) */}
        {feedback?.kind === 'error' && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50/90 px-2.5 py-2 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100">
            <div className="flex min-w-0 items-start gap-1.5">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <span className="line-clamp-2">{feedback.text}</span>
            </div>
            {nextExpectedMove && hintLevel === 0 && (
              <button
                type="button"
                onClick={onRequestHint}
                className="shrink-0 whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-500"
              >
                Show Hint
              </button>
            )}
          </div>
        )}

        {/* Multi-level Progressive Hint Box */}
        {hintLevel > 0 && hintDetails && nextExpectedMove && (
          <div
            className={`mb-2 rounded-xl border px-3 py-2 text-xs ${
              isCartoon
                ? 'border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-400/45 dark:bg-sky-950/40 dark:text-sky-100'
                : 'border-sky-500/40 bg-sky-500/10 text-slate-800 dark:text-[#F8FAFC]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-sky-700 dark:text-sky-300">
                    {hintLevel === 1 ? `Hint · Focus on ${hintDetails.focusLabel}` : `Solution · Play ${nextExpectedMove.san}`}
                  </div>
                  <p className="leading-snug">
                    {hintLevel === 1 ? hintDetails.level1Text : hintDetails.level2Text}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {hintLevel === 1 && (
                  <button
                    type="button"
                    onClick={onRequestHint}
                    className="whitespace-nowrap rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-sky-500"
                  >
                    Another Hint
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDismissHint}
                  aria-label="Dismiss hint"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Lesson Message / Completion / Short Move Summary */}
        {isLineComplete ? (
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs sm:gap-2 sm:px-3 sm:py-2">
            <div className="flex min-w-0 items-center gap-1.5 font-semibold text-emerald-700 sm:gap-2 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate text-[11px] sm:text-xs">
                {lessonTab === 'memory'
                  ? `Recall complete (${accuracyPct}% accuracy)`
                  : `${variation?.name} complete!`}
              </span>
            </div>
            {continuationEnabled && onPlayOn && (
              <button
                type="button"
                onClick={onPlayOn}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-0.5 text-[11px] font-bold transition sm:px-3 sm:py-1 ${
                  isCartoon
                    ? 'bg-gradient-to-r from-amber-400 to-pink-500 text-white'
                    : 'bg-[#E5B85C] text-[#101827] hover:bg-[#f0c975]'
                }`}
              >
                Play On <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        ) : lessonTab === 'memory' ? (
          <div className="text-[11px] leading-snug text-slate-700 sm:text-xs dark:text-slate-200">
            {feedback?.kind === 'success' || feedback?.kind === 'info' ? (
              <p className="line-clamp-1 font-medium sm:line-clamp-2">{feedback.text}</p>
            ) : (
              <p className="line-clamp-1 text-slate-600 sm:line-clamp-2 dark:text-[#AAB7C9]">
                Play the next move of <strong className="text-slate-900 dark:text-white">{variation?.name}</strong> from memory.
              </p>
            )}
          </div>
        ) : activeAnnotation ? (
          <p className="line-clamp-1 text-[11px] leading-snug text-slate-700 sm:line-clamp-2 sm:text-[13px] sm:leading-relaxed dark:text-slate-200">
            <strong
              className={`mr-1 font-mono font-bold sm:mr-1.5 ${
                isCartoon ? 'text-violet-700 dark:text-pink-300' : 'text-[#8A5D0A] dark:text-[#E5B85C]'
              }`}
            >
              {Math.ceil(stepIdx / 2)}.{stepIdx % 2 === 0 ? '..' : ''} {activeAnnotation.san}
            </strong>
            <span>{activeAnnotation.whyThisMove}</span>
          </p>
        ) : (
          <p className="line-clamp-1 text-[11px] leading-snug text-slate-700 sm:line-clamp-2 sm:text-[13px] sm:leading-relaxed dark:text-slate-200">
            <strong className="text-slate-900 dark:text-[#F8FAFC]">Goal: </strong>
            <span>{variation?.objective || variation?.description}</span>
            {nextExpectedMove && (
              <span className="ml-1 text-slate-500 dark:text-[#AAB7C9]">
                — Play <strong className="font-mono text-slate-800 dark:text-[#E5B85C]">1. {nextExpectedMove.san}</strong>
              </span>
            )}
          </p>
        )}

        {/* Quick Inline Utility Row: Hint, Show/Hide Explanation, Return to Start & Restart */}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-1.5 sm:mt-2.5 sm:gap-2 sm:pt-2 dark:border-slate-700/50">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={onRequestHint}
              disabled={!nextExpectedMove}
              aria-pressed={hintLevel > 0}
              className={`inline-flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition active:scale-[0.98] disabled:opacity-35 touch-manipulation sm:min-h-[38px] sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-xs ${
                hintLevel > 0
                  ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:border-sky-400/70 dark:text-sky-300'
                  : isCartoon
                    ? 'border-violet-200 bg-violet-50/70 text-violet-900 hover:border-pink-300 dark:border-violet-500/40 dark:bg-[#262250] dark:text-violet-100'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]'
              }`}
            >
              <Lightbulb className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${hintLevel > 0 ? 'text-sky-500' : 'text-[#E5B85C]'}`} />
              <span>{hintLevel === 0 ? 'Hint' : hintLevel === 1 ? 'Clue +' : 'Hint On'}</span>
            </button>

            {lessonTab === 'learn' && explanationMove && (
              <button
                type="button"
                onClick={onToggleExplanation}
                aria-expanded={showExplanation}
                className={`inline-flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition active:scale-[0.98] touch-manipulation sm:min-h-[38px] sm:gap-1.5 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-xs ${
                  showExplanation
                    ? isCartoon
                      ? 'border-pink-400 bg-pink-500/15 text-pink-800 dark:text-pink-200'
                      : 'border-[#E5B85C] bg-[#E5B85C]/15 text-[#8A5D0A] dark:text-[#F5D27D]'
                    : isCartoon
                      ? 'border-violet-200 bg-white text-violet-900 hover:border-pink-300 dark:border-violet-500/40 dark:bg-[#262250] dark:text-violet-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:bg-[#202D42] dark:text-[#F8FAFC]'
                }`}
              >
                <BookOpen className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>{showExplanation ? 'Hide Details' : 'Explain'}</span>
                {showExplanation ? <ChevronUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onReturnToStart}
              disabled={stepIdx === 0}
              title="Return to starting position"
              aria-label="Return to starting position"
              className="hidden min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 touch-manipulation sm:inline-flex dark:text-[#AAB7C9] dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <SkipBack className="h-3.5 w-3.5" />
              <span>Start</span>
            </button>
            <button
              type="button"
              onClick={onRestart}
              title="Restart opening lesson"
              aria-label="Restart opening lesson"
              className="inline-flex min-h-[30px] items-center gap-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 touch-manipulation sm:min-h-[38px] sm:rounded-xl sm:py-1.5 sm:text-xs dark:text-[#AAB7C9] dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Restart</span>
            </button>
          </div>
        </div>

        {/* Expandable Strategic Explanation Drawer inside the Top Panel */}
        {showExplanation && lessonTab === 'learn' && explanationMove && (
          <div
            className={`mt-2.5 grid grid-cols-1 gap-2 rounded-xl border p-3 text-xs sm:grid-cols-2 ${
              isCartoon
                ? 'border-violet-200 bg-violet-50/50 dark:border-violet-500/35 dark:bg-[#14122E]'
                : 'border-slate-200 bg-slate-50 dark:border-slate-700/60 dark:bg-[#121A2A]'
            }`}
          >
            <div>
              <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {isExplainingNext ? `Why ${explanationMove.san} is next` : `Why ${explanationMove.san} works`}
              </div>
              <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">{explanationMove.whyThisMove}</p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">What it accomplishes</div>
              <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">
                {explanationMove.strategicObjective || explanationMove.beginnerTip}
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Opponent plan to watch</div>
              <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">{explanationMove.watchFor}</p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Strategic idea</div>
              <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">
                {explanationMove.beginnerTip}
                {explanationMove.squaresControlled.length > 0 && (
                  <span className="ml-1 font-mono font-semibold text-[#8A5D0A] dark:text-[#E5B85C]">
                    (Controls: {explanationMove.squaresControlled.join(', ')})
                  </span>
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
