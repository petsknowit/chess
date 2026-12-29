import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Clock, Coins, Lock, X } from 'lucide-react';
import { academyApi } from '../../lib/api.ts';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import type { BoardThemeId, PieceStyleId, PointsSummary, TutorialLesson } from '../../chess/types.ts';

interface TutorialsSectionProps {
  boardTheme: BoardThemeId;
  pieceStyle: PieceStyleId;
  onPointsUpdated: (summary: PointsSummary, message?: string) => void;
}

export const TutorialsSection: React.FC<TutorialsSectionProps> = ({
  boardTheme,
  pieceStyle,
  onPointsUpdated,
}) => {
  const [tutorials, setTutorials] = useState<TutorialLesson[]>([]);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<TutorialLesson | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await academyApi.getTutorials();
      setTutorials(res.tutorials);
      setCompletedIds(res.completedIds);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmitQuiz = async () => {
    if (!active || !selectedAnswer) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await academyApi.completeTutorial(active.id, selectedAnswer);
      setCompletedIds((prev) => (prev.includes(active.id) ? prev : [...prev, active.id]));
      onPointsUpdated(
        res.summary,
        res.awarded ? `Tutorial complete! +${res.pointsAwarded} pts earned.` : 'Tutorial reviewed.'
      );
      setFeedback({
        kind: 'ok',
        text: res.awarded
          ? `Correct! You earned +${res.pointsAwarded} academy points.`
          : 'Correct! You already claimed the one-time reward for this tutorial.',
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Incorrect answer.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-[#2C3E57] bg-white dark:bg-[#202D42] p-5 text-sm text-slate-500 dark:text-[#AAB7C9]">
        Loading academy tutorials...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Foundation Tutorials
          </h3>
          <p className="text-sm text-slate-600 dark:text-[#AAB7C9]">
            Complete guided chess tutorials and pass the quick check to earn unlock points.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-600 dark:text-[#AAB7C9] tabular-nums">
          {completedIds.length} / {tutorials.length} completed
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tutorials.map((t) => {
          const done = completedIds.includes(t.id);
          const prereqMissing = Boolean(t.prerequisiteId && !completedIds.includes(t.prerequisiteId));
          return (
            <div
              key={t.id}
              className="flex gap-4 p-4 rounded-xl border border-slate-200 dark:border-[#2C3E57] bg-white dark:bg-[#202D42]"
            >
              <MiniChessPreview
                fen={t.fen}
                className="w-24 h-24 shrink-0"
              />
              <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                    <span>{t.category}</span>
                    <span>•</span>
                    <span>{t.difficulty}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" /> {t.durationMinutes}m
                    </span>
                  </div>
                  <h4 className="font-semibold text-slate-900 dark:text-[#F8FAFC] mt-0.5 truncate">
                    {t.title}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-[#AAB7C9] line-clamp-2 mt-1">
                    {t.contentMd}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-[#E5B85C] tabular-nums">
                    <Coins className="w-3.5 h-3.5" /> +{t.rewardPoints} pts
                  </span>
                  {done ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActive(t);
                        setSelectedAnswer('');
                        setFeedback(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-[#22C55E] hover:underline"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                    </button>
                  ) : prereqMissing ? (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-[#AAB7C9]">
                      <Lock className="w-3.5 h-3.5" /> Finish prior lesson
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setActive(t);
                        setSelectedAnswer('');
                        setFeedback(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E5B85C] hover:bg-[#d9ab4f] text-[#101827] text-xs font-semibold transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> Start Tutorial
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {active && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-[#2C3E57] bg-white dark:bg-[#182235] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#2C3E57]">
              <div>
                <div className="text-xs font-medium text-amber-600 dark:text-[#E5B85C]">
                  {active.category} • {active.difficulty} • +{active.rewardPoints} pts
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">{active.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActive(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#202D42]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-5">
              <div className="flex flex-col items-center gap-2">
                <MiniChessPreview
                  fen={active.fen}
                  className="w-44 h-44"
                />
                <span className="text-[11px] text-slate-500 dark:text-[#AAB7C9] text-center">
                  Key position reference
                </span>
              </div>
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {active.contentMd}
                </p>
                <div className="pt-3 border-t border-slate-200 dark:border-[#2C3E57] space-y-2.5">
                  <div className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Quick Check: {active.quizQuestion}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {active.quizOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSelectedAnswer(opt)}
                        className={`text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
                          selectedAnswer === opt
                            ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-slate-900 dark:text-[#F8FAFC] font-medium'
                            : 'border-slate-200 dark:border-[#2C3E57] text-slate-700 dark:text-[#AAB7C9] hover:border-slate-400'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {feedback && (
                    <div
                      className={`text-xs font-medium px-3 py-2 rounded-lg ${
                        feedback.kind === 'ok'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#22C55E]'
                          : 'bg-red-500/15 text-red-700 dark:text-[#EF4444]'
                      }`}
                    >
                      {feedback.text}
                    </div>
                  )}
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActive(null)}
                      className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-[#AAB7C9] hover:bg-slate-100 dark:hover:bg-[#202D42]"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={!selectedAnswer || submitting}
                      onClick={() => void handleSubmitQuiz()}
                      className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E5B85C] hover:bg-[#d9ab4f] text-[#101827] disabled:opacity-50"
                    >
                      {submitting ? 'Checking...' : 'Check & Claim Points'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
