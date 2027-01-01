import React, { useEffect, useMemo, useState } from 'react';
import { Bot, ChevronDown, ChevronRight, History, Sparkles, User } from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import {
  formatQuestionPreview,
  organizeCoachHistory,
  type CoachExchange,
} from '../../chess/coachHistory.ts';
import { CoachFormattedText } from './CoachFormattedText.tsx';

interface CoachHistoryDisplayProps {
  exchanges: CoachExchange[];
  pendingQuestion?: string | null;
  loadingLabel?: string;
  emptyState?: React.ReactNode;
  compact?: boolean;
  sessionKey?: string;
}

const MODE_LABELS: Record<string, string> = {
  explain_position: 'Explain Position',
  suggest_plan: 'Suggest Plan',
  review_mistake: 'Spot Traps',
  compare_moves: 'Compare Moves',
  endgame_plan: 'Endgame Plan',
  general: 'Open Q&A',
};

export const CoachHistoryDisplay: React.FC<CoachHistoryDisplayProps> = ({
  exchanges,
  pendingQuestion = null,
  loadingLabel = 'Evaluating legal variations and preparing coaching notes...',
  emptyState,
  compact = false,
  sessionKey = 'default',
}) => {
  const { appearanceMode } = useAppearance();
  const isCartoon = appearanceMode === 'cartoon';

  const { latest, archivedCount, groups } = useMemo(
    () => organizeCoachHistory(exchanges),
    [exchanges]
  );

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setExpandedGroups({});
  }, [sessionKey]);

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const renderExchange = (ex: CoachExchange, isLatestCard: boolean) => (
    <div
      className={`overflow-hidden transition-colors ${
        isLatestCard
          ? isCartoon
            ? 'rounded-2xl border-2 border-violet-200/90 bg-white shadow-[0_12px_32px_-16px_rgba(124,58,237,0.28)] dark:border-violet-500/40 dark:bg-[#1E1B42]'
            : 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700/75 dark:bg-[#182235]'
          : isCartoon
            ? 'rounded-xl border border-violet-200/70 bg-white/95 dark:border-violet-500/25 dark:bg-[#1B183B]'
            : 'rounded-xl border border-slate-200/80 bg-white dark:border-slate-700/60 dark:bg-[#182235]'
      }`}
    >
      {/* Paired Original User Question Header */}
      {ex.question && (
        <div
          className={`flex items-start gap-2.5 border-b px-3.5 py-2.5 ${
            isCartoon
              ? 'border-violet-100 bg-gradient-to-r from-violet-50/90 to-pink-50/50 text-violet-950 dark:border-violet-500/25 dark:from-[#262154] dark:to-[#221A48] dark:text-violet-50'
              : 'border-slate-100 bg-slate-50/90 text-slate-900 dark:border-slate-700/60 dark:bg-[#121A2A] dark:text-[#F8FAFC]'
          }`}
        >
          <span
            className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
              isCartoon
                ? 'bg-violet-500/15 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200'
                : 'bg-[#E5B85C]/20 text-[#8A5D0A] dark:bg-[#E5B85C]/15 dark:text-[#E5B85C]'
            }`}
          >
            <User className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-display text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-[#AAB7C9]">
                Your Question
              </span>
              {ex.mode && MODE_LABELS[ex.mode] && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                    isCartoon
                      ? 'bg-pink-500/15 text-pink-700 dark:text-pink-200'
                      : 'bg-[#E5B85C]/15 text-[#8A5D0A] dark:text-[#E5B85C]'
                  }`}
                >
                  {MODE_LABELS[ex.mode]}
                </span>
              )}
            </div>
            <p className="mt-0.5 break-words font-display text-[13px] font-semibold leading-snug text-slate-900 sm:text-sm dark:text-white">
              {ex.question}
            </p>
          </div>
        </div>
      )}

      {/* Rich Formatted AI Coach Response */}
      <div className={compact ? 'p-3 sm:p-3.5' : 'p-3.5 sm:p-4'}>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg shadow-2xs ${
                isCartoon
                  ? 'bg-gradient-to-br from-violet-500 to-pink-500 text-white'
                  : 'bg-[#E5B85C] text-[#101827]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
            </span>
            <span
              className={`inline-flex items-center gap-1 font-display text-xs font-bold tracking-tight ${
                isCartoon ? 'text-violet-800 dark:text-pink-200' : 'text-slate-900 dark:text-[#F5D27D]'
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              {isLatestCard ? 'Latest Coach Analysis' : 'Coach Analysis'}
            </span>
          </div>
          {isLatestCard && (
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isCartoon
                  ? 'bg-pink-500/12 text-pink-700 dark:bg-pink-500/20 dark:text-pink-200'
                  : 'bg-[#E5B85C]/15 text-[#8A5D0A] dark:bg-[#E5B85C]/15 dark:text-[#E5B85C]'
              }`}
            >
              Active
            </span>
          )}
        </div>

        <CoachFormattedText text={ex.answer} isCartoon={isCartoon} compact={compact} />
      </div>
    </div>
  );

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* Main Conversation Window: Only the single most recent completed AI response */}
      {latest ? (
        <div>{renderExchange(latest, true)}</div>
      ) : !pendingQuestion && emptyState ? (
        <div>{emptyState}</div>
      ) : null}

      {/* In-Progress Pending Question Indicator (never archived until completed) */}
      {pendingQuestion && (
        <div
          className={`space-y-2 rounded-2xl border border-dashed p-3.5 text-xs ${
            isCartoon
              ? 'border-pink-300 bg-pink-50/60 text-slate-800 dark:border-pink-400/40 dark:bg-[#241D48] dark:text-violet-100'
              : 'border-[#E5B85C]/60 bg-[#E5B85C]/10 text-slate-800 dark:bg-[#162033] dark:text-[#F8FAFC]'
          }`}
          aria-live="polite"
        >
          <div className="flex items-start gap-2 font-display text-[13px] font-semibold">
            <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-[#E5B85C]" />
            <span className="break-words">{pendingQuestion}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
            <span
              className={`h-2 w-2 animate-pulse rounded-full ${
                isCartoon ? 'bg-pink-500' : 'bg-[#E5B85C]'
              }`}
            />
            <span>{loadingLabel}</span>
          </div>
        </div>
      )}

      {/* Collapsible Archived History Dropdowns (Groups of 2, Newest Archived Group First) */}
      {archivedCount > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 dark:text-[#E2E8F0]">
              <History className="h-3.5 w-3.5 shrink-0 text-[#C6922B] dark:text-[#E5B85C]" />
              <span>Archived History</span>
            </div>
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                isCartoon
                  ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200'
                  : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-[#AAB7C9]'
              }`}
            >
              {archivedCount} archived
            </span>
          </div>

          <div className="space-y-1.5">
            {groups.map((group) => {
              const isOpen = Boolean(expandedGroups[group.key]);
              const previewText = formatQuestionPreview(
                group.items[group.items.length - 1]?.question || group.items[0]?.question || null,
                compact ? 42 : 58
              );

              return (
                <div
                  key={group.key}
                  className={`overflow-hidden transition-colors ${
                    isCartoon
                      ? 'rounded-xl border border-violet-200/80 bg-violet-50/40 dark:border-violet-500/30 dark:bg-[#171436]'
                      : 'rounded-xl border border-slate-200 bg-slate-50/80 dark:border-slate-700/60 dark:bg-[#141D2E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-slate-100/80 dark:hover:bg-white/5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#C6922B] dark:text-[#E5B85C]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-[#AAB7C9]" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-xs font-bold text-slate-800 dark:text-[#F8FAFC]">
                            {group.label}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                            ({group.items.length})
                          </span>
                        </div>
                        {!isOpen && (
                          <p className="truncate text-[11px] text-slate-500 dark:text-[#8E9DB5]">
                            {previewText}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-[#AAB7C9]">
                      {isOpen ? 'Hide' : 'Show'}
                    </span>
                  </button>

                  {/* Lightweight CSS Grid Height Animation */}
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                      isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="space-y-2.5 border-t border-slate-200/70 p-2.5 dark:border-slate-700/50">
                        {group.items.map((item) => (
                          <div key={item.id}>{renderExchange(item, false)}</div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
