import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Crown,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import {
  ASSESSMENT_QUESTIONS,
  BEGINNER_LESSONS,
  FAMILIARITY_OPTIONS,
  computeLearningPath,
} from '../../chess/beginnerCurriculum.ts';
import type {
  BoardPreferences,
  OnboardingAssessmentAnswers,
  OnboardingFamiliarity,
  OnboardingState,
} from '../../chess/types.ts';
import { InteractiveLessonBoard, type BoardPieceMap } from './InteractiveLessonBoard.tsx';

interface OnboardingFlowProps {
  preferences: BoardPreferences;
  initialState?: OnboardingState;
  onStartTutorial: (nextOnboarding: OnboardingState) => void;
  onSkipToDashboard: (nextOnboarding: OnboardingState) => void;
}

const WELCOME_BOARD_PIECES: BoardPieceMap = {
  a1: { type: 'r', color: 'w' },
  b1: { type: 'n', color: 'w' },
  c1: { type: 'b', color: 'w' },
  d1: { type: 'q', color: 'w' },
  e1: { type: 'k', color: 'w' },
  f1: { type: 'b', color: 'w' },
  g1: { type: 'n', color: 'w' },
  h1: { type: 'r', color: 'w' },
  a2: { type: 'p', color: 'w' },
  b2: { type: 'p', color: 'w' },
  c2: { type: 'p', color: 'w' },
  d2: { type: 'p', color: 'w' },
  e4: { type: 'p', color: 'w' },
  f2: { type: 'p', color: 'w' },
  g2: { type: 'p', color: 'w' },
  h2: { type: 'p', color: 'w' },
  c4: { type: 'b', color: 'w' },
  f3: { type: 'n', color: 'w' },
  a8: { type: 'r', color: 'b' },
  b8: { type: 'n', color: 'b' },
  c8: { type: 'b', color: 'b' },
  d8: { type: 'q', color: 'b' },
  e8: { type: 'k', color: 'b' },
  f8: { type: 'b', color: 'b' },
  g8: { type: 'n', color: 'b' },
  h8: { type: 'r', color: 'b' },
  a7: { type: 'p', color: 'b' },
  b7: { type: 'p', color: 'b' },
  c7: { type: 'p', color: 'b' },
  d7: { type: 'p', color: 'b' },
  e5: { type: 'p', color: 'b' },
  f7: { type: 'p', color: 'b' },
  g7: { type: 'p', color: 'b' },
  h7: { type: 'p', color: 'b' },
  c6: { type: 'n', color: 'b' },
};

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  preferences,
  initialState,
  onStartTutorial,
  onSkipToDashboard,
}) => {
  const [stage, setStage] = useState<'welcome' | 'assessment' | 'result'>('welcome');
  const [familiarity, setFamiliarity] = useState<OnboardingFamiliarity>(
    initialState?.familiarity || 'completely_new'
  );
  const [qIndex, setQIndex] = useState(0);
  const [answers, setAnswers] = useState<OnboardingAssessmentAnswers>(
    initialState?.answers || {}
  );

  const pathResult = useMemo(
    () => computeLearningPath(familiarity, answers),
    [familiarity, answers]
  );

  const totalSteps = ASSESSMENT_QUESTIONS.length + 2; // welcome + 7 questions + path
  const currentStepNumber =
    stage === 'welcome' ? 1 : stage === 'assessment' ? 2 + qIndex : totalSteps;
  const progressPct = Math.round((currentStepNumber / totalSteps) * 100);

  const handleSkipAll = () => {
    const now = new Date().toISOString();
    onSkipToDashboard({
      status: 'skipped',
      familiarity,
      answers,
      knowledgeScore: pathResult.score,
      level: pathResult.level,
      recommendedLessonIds: pathResult.recommendedLessonIds,
      completedLessonIds: initialState?.completedLessonIds || [],
      skippedLessonIds: initialState?.skippedLessonIds || [],
      updatedAt: now,
      completedAt: null,
    });
  };

  const handleStartPersonalized = () => {
    const now = new Date().toISOString();
    const firstLesson = pathResult.recommendedLessonIds[0] || 1;
    onStartTutorial({
      status: 'in_progress',
      familiarity,
      answers,
      knowledgeScore: pathResult.score,
      level: pathResult.level,
      recommendedLessonIds: pathResult.recommendedLessonIds,
      completedLessonIds: initialState?.completedLessonIds || [],
      skippedLessonIds: initialState?.skippedLessonIds || [],
      currentLessonId: firstLesson,
      updatedAt: now,
      completedAt: null,
    });
  };

  const activeQuestion = ASSESSMENT_QUESTIONS[qIndex];
  const selectedValue = activeQuestion ? answers[activeQuestion.key] : undefined;

  return (
    <div className="min-h-screen bg-[#101827] text-[#F8FAFC]">
      {/* Top Progress Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#101827]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-[#E5B85C]" />
            <span className="text-sm font-bold tracking-tight">Chess Academy</span>
          </div>

          <div className="hidden flex-1 items-center gap-3 px-6 sm:flex">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-[#E5B85C] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="font-mono text-xs text-[#AAB7C9] tabular-nums">
              {progressPct}%
            </span>
          </div>

          <button
            type="button"
            onClick={handleSkipAll}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-[#AAB7C9] transition hover:border-[#E5B85C] hover:text-white"
          >
            Skip Tutorial
          </button>
        </div>
        <div className="h-1 w-full bg-slate-800 sm:hidden">
          <div
            className="h-full bg-[#E5B85C] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        {/* STAGE 1: WELCOME */}
        {stage === 'welcome' && (
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[#E5B85C] uppercase">
                  Personal Chess Instructor
                </p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Welcome to Chess Academy!
                </h1>
                <p className="mt-3 text-base leading-relaxed text-[#AAB7C9]">
                  Whether you&apos;ve never played chess before or already know the basics, we&apos;ll help you become a better chess player one move at a time.
                </p>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-semibold text-white">
                  How familiar are you with chess?
                </p>
                <div className="space-y-2">
                  {FAMILIARITY_OPTIONS.map((opt) => {
                    const active = familiarity === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFamiliarity(opt.id)}
                        className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                          active
                            ? 'border-[#E5B85C] bg-[#E5B85C]/12 text-white'
                            : 'border-slate-700/80 bg-[#182235] text-[#CBD5E1] hover:border-slate-500'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            active
                              ? 'border-[#E5B85C] bg-[#E5B85C] text-[#101827]'
                              : 'border-slate-600'
                          }`}
                        >
                          {active && <CheckCircle2 className="h-3.5 w-3.5" />}
                        </span>
                        <span>
                          <span className="block text-sm font-semibold">{opt.label}</span>
                          <span className="mt-0.5 block text-xs text-[#AAB7C9]">{opt.sub}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setQIndex(0);
                    setStage('assessment');
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#E5B85C] px-6 py-3 text-sm font-bold tracking-wide text-[#101827] uppercase transition hover:bg-[#f0c975]"
                >
                  Start Learning
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSkipAll}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-[#182235] px-5 py-3 text-sm font-semibold text-[#CBD5E1] uppercase transition hover:border-slate-400 hover:text-white"
                >
                  Skip Tutorial
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-700/70 bg-[#182235] p-4 shadow-2xl">
                <InteractiveLessonBoard
                  pieces={WELCOME_BOARD_PIECES}
                  preferences={preferences}
                  interactive={false}
                  highlightSquares={['e4', 'e5']}
                  arrows={[
                    { from: 'c1', to: 'c4', color: '#E5B85C' },
                    { from: 'g1', to: 'f3', color: '#22C55E' },
                  ]}
                  showCoords
                />
                <p className="mt-3 text-center text-xs text-[#AAB7C9]">
                  Learn interactively on a real board — move pieces, spot threats, and build confidence from day one.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 2: 7-QUESTION KNOWLEDGE ASSESSMENT */}
        {stage === 'assessment' && activeQuestion && (
          <div className="mx-auto max-w-3xl space-y-6">
            <div className="text-center">
              <p className="text-xs font-semibold tracking-wider text-[#E5B85C] uppercase">
                Quick Check · Question {qIndex + 1} of {ASSESSMENT_QUESTIONS.length}
              </p>
              <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
                Let&apos;s find out what you already know
              </h2>
              <p className="mt-1.5 text-sm text-[#AAB7C9]">
                Let&apos;s find out what you already know so we can teach you at the right level.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-700/70 bg-[#182235] p-6 shadow-xl sm:p-8">
              <div className="grid items-center gap-6 md:grid-cols-12">
                <div className={activeQuestion.previewPieces ? 'md:col-span-7' : 'md:col-span-12'}>
                  <h3 className="text-lg font-bold text-white">{activeQuestion.title}</h3>
                  <div className="mt-4 space-y-2.5">
                    {activeQuestion.options.map((opt) => {
                      const active = selectedValue === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [activeQuestion.key]: opt.value,
                            }))
                          }
                          className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition ${
                            active
                              ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-white'
                              : 'border-slate-700 bg-[#202D42] text-[#CBD5E1] hover:border-slate-500'
                          }`}
                        >
                          <span
                            className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                              active ? 'border-[#E5B85C] bg-[#E5B85C]' : 'border-slate-500'
                            }`}
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {selectedValue && activeQuestion.gentleFeedback?.[selectedValue] && (
                    <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5 text-xs leading-relaxed text-[#DCFCE7]">
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                      <span>{activeQuestion.gentleFeedback[selectedValue]}</span>
                    </div>
                  )}
                </div>

                {activeQuestion.previewPieces && (
                  <div className="mx-auto w-full max-w-[240px] md:col-span-5">
                    <InteractiveLessonBoard
                      pieces={activeQuestion.previewPieces}
                      preferences={preferences}
                      highlightSquares={activeQuestion.previewHighlights}
                      arrows={activeQuestion.previewArrows}
                      interactive={false}
                      showCoords
                    />
                  </div>
                )}
              </div>

              <div className="mt-7 flex items-center justify-between border-t border-slate-700/60 pt-5">
                <button
                  type="button"
                  onClick={() => {
                    if (qIndex === 0) setStage('welcome');
                    else setQIndex((i) => i - 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-[#CBD5E1] transition hover:border-slate-500 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </button>

                <button
                  type="button"
                  disabled={!selectedValue}
                  onClick={() => {
                    if (qIndex < ASSESSMENT_QUESTIONS.length - 1) {
                      setQIndex((i) => i + 1);
                    } else {
                      setStage('result');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-5 py-2.5 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-40"
                >
                  {qIndex < ASSESSMENT_QUESTIONS.length - 1 ? 'Next Question' : 'See My Learning Path'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 3: PERSONALIZED LEARNING PATH */}
        {stage === 'result' && (
          <div className="mx-auto max-w-4xl space-y-6">
            <section className="rounded-2xl border border-[#E5B85C]/40 bg-[#182235] p-7 shadow-2xl">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E5B85C]/15 px-3 py-1 text-xs font-semibold text-[#E5B85C]">
                    <Sparkles className="h-3.5 w-3.5" />
                    {pathResult.levelLabel}
                  </div>
                  <h2 className="text-2xl font-bold text-white sm:text-3xl">
                    {pathResult.heading}
                  </h2>
                  <p className="max-w-xl text-sm leading-relaxed text-[#AAB7C9]">
                    {pathResult.message}
                  </p>
                </div>

                <div className="shrink-0 rounded-2xl border border-slate-700 bg-[#202D42] px-6 py-4 text-center">
                  <div className="font-mono text-3xl font-bold text-[#E5B85C] tabular-nums">
                    {pathResult.score}%
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-[#AAB7C9] uppercase">
                    Knowledge Score
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleStartPersonalized}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#E5B85C] px-5 py-2.5 text-sm font-bold text-[#101827] transition hover:bg-[#f0c975]"
                >
                  <Compass className="h-4 w-4" />
                  Start My Personalized Tutorial
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQIndex(0);
                    setStage('assessment');
                  }}
                  className="rounded-xl border border-slate-600 bg-[#202D42] px-4 py-2.5 text-sm font-semibold text-[#CBD5E1] transition hover:border-slate-400 hover:text-white"
                >
                  Review Assessment
                </button>
                <button
                  type="button"
                  onClick={handleSkipAll}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-[#AAB7C9] transition hover:text-white"
                >
                  Skip to Dashboard
                </button>
              </div>
            </section>

            {/* Personalized Roadmap */}
            <section className="rounded-2xl border border-slate-700/70 bg-[#182235] p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  Your Personalized 10-Lesson Roadmap
                </h3>
                <span className="text-xs text-[#AAB7C9]">
                  {pathResult.recommendedLessonIds.length} recommended · all 10 unlocked
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {BEGINNER_LESSONS.map((lesson) => {
                  const rec = pathResult.recommendedLessonIds.includes(lesson.id);
                  return (
                    <div
                      key={lesson.id}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                        rec
                          ? 'border-[#E5B85C]/50 bg-[#202D42]'
                          : 'border-slate-800 bg-[#101827]/60 opacity-75'
                      }`}
                    >
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                          rec
                            ? 'bg-[#E5B85C] text-[#101827]'
                            : 'bg-slate-800 text-[#AAB7C9]'
                        }`}
                      >
                        {lesson.id}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-white">
                            {lesson.title}
                          </span>
                          <span
                            className={`shrink-0 text-[10px] font-semibold uppercase ${
                              rec ? 'text-[#22C55E]' : 'text-slate-400'
                            }`}
                          >
                            {rec ? 'Recommended' : 'Optional'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#AAB7C9]">{lesson.summary}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
