import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  GraduationCap,
  LayoutDashboard,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BEGINNER_LESSONS } from '../../chess/beginnerCurriculum.ts';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';
import { isSpeechSupported, speakText, stopSpeech } from '../../lib/voiceCoach.ts';
import type { AcademyUser, OnboardingState } from '../../chess/types.ts';
import {
  Lesson1Intro,
  Lesson2Pieces,
  Lesson3Movement,
  Lesson4Captures,
  Lesson5Check,
} from './beginnerLessonsA.tsx';
import {
  Lesson6Checkmate,
  Lesson7SpecialMoves,
  Lesson8Draws,
  Lesson9Strategy,
  Lesson10Notation,
} from './beginnerLessonsB.tsx';

interface BeginnerAcademyViewProps {
  user: AcademyUser;
  onUpdateOnboarding: (next: OnboardingState, xpGain?: number) => void;
  onRetakeAssessment: () => void;
  onNavigate: (tab: string) => void;
  onEarnPoints?: (ruleId: string, referenceKey?: string, description?: string) => void;
}

export const BeginnerAcademyView: React.FC<BeginnerAcademyViewProps> = ({
  user,
  onUpdateOnboarding,
  onRetakeAssessment,
  onNavigate,
  onEarnPoints,
}) => {
  const onboarding: OnboardingState = user.onboarding || {
    status: 'in_progress',
    recommendedLessonIds: BEGINNER_LESSONS.map((l) => l.id),
    completedLessonIds: [],
    skippedLessonIds: [],
    currentLessonId: 1,
    updatedAt: new Date().toISOString(),
  };

  const [lessonId, setLessonId] = useState<number>(
    onboarding.currentLessonId || onboarding.recommendedLessonIds[0] || 1
  );
  const [activityDoneMap, setActivityDoneMap] = useState<Record<number, boolean>>(() => {
    const map: Record<number, boolean> = {};
    for (const id of onboarding.completedLessonIds || []) map[id] = true;
    return map;
  });

  const { isUnlocked, getGate, requireAuth, isGuest } = useFeatureUnlocks();
  const [speaking, setSpeaking] = useState(false);
  const voiceUnlocked = isUnlocked('voice_coach');

  const activeLesson = BEGINNER_LESSONS.find((l) => l.id === lessonId) || BEGINNER_LESSONS[0];
  const isCompleted = onboarding.completedLessonIds.includes(activeLesson.id);
  const isSkipped = onboarding.skippedLessonIds.includes(activeLesson.id);
  const activityReady = Boolean(activityDoneMap[activeLesson.id] || isCompleted);
  const allComplete = onboarding.completedLessonIds.length >= BEGINNER_LESSONS.length;

  const progressPct = Math.round(
    (new Set([...onboarding.completedLessonIds, ...onboarding.skippedLessonIds]).size /
      BEGINNER_LESSONS.length) *
      100
  );

  const advance = (mode: 'complete' | 'skip') => {
    const now = new Date().toISOString();
    const completedSet = new Set(onboarding.completedLessonIds);
    const skippedSet = new Set(onboarding.skippedLessonIds);
    let xpGain = 0;

    if (mode === 'complete') {
      if (!completedSet.has(activeLesson.id)) {
        xpGain = activeLesson.xpReward;
        onEarnPoints?.(
          'complete_lesson',
          `beginner_lesson_${activeLesson.id}`,
          `Completed Beginner Lesson ${activeLesson.id}: ${activeLesson.title}`
        );
      }
      completedSet.add(activeLesson.id);
      skippedSet.delete(activeLesson.id);
    } else {
      if (!completedSet.has(activeLesson.id)) skippedSet.add(activeLesson.id);
    }

    const nextLesson = activeLesson.id < 10 ? activeLesson.id + 1 : 10;
    const isNowFinished = completedSet.size + skippedSet.size >= BEGINNER_LESSONS.length;

    onUpdateOnboarding(
      {
        ...onboarding,
        status: isNowFinished ? 'completed' : 'in_progress',
        completedLessonIds: Array.from(completedSet).sort((a, b) => a - b),
        skippedLessonIds: Array.from(skippedSet).sort((a, b) => a - b),
        currentLessonId: nextLesson,
        updatedAt: now,
        completedAt: isNowFinished ? now : onboarding.completedAt || null,
      },
      xpGain
    );

    if (activeLesson.id < 10) {
      setLessonId(nextLesson);
    }
  };

  const renderLessonBody = () => {
    const props = {
      preferences: user.preferences,
      onActivityReady: (ready: boolean) =>
        setActivityDoneMap((prev) => ({ ...prev, [activeLesson.id]: ready })),
    };

    switch (activeLesson.id) {
      case 1: return <Lesson1Intro {...props} />;
      case 2: return <Lesson2Pieces {...props} />;
      case 3: return <Lesson3Movement {...props} />;
      case 4: return <Lesson4Captures {...props} />;
      case 5: return <Lesson5Check {...props} />;
      case 6: return <Lesson6Checkmate {...props} />;
      case 7: return <Lesson7SpecialMoves {...props} />;
      case 8: return <Lesson8Draws {...props} />;
      case 9: return <Lesson9Strategy {...props} />;
      case 10: return <Lesson10Notation {...props} />;
      default: return <Lesson1Intro {...props} />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700/60 dark:bg-[#182235]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#B7821B] uppercase dark:text-[#E5B85C]">
            <GraduationCap className="h-4 w-4" />
            Interactive Beginner Academy
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Chess Fundamentals (10 Lessons)
          </h1>
          <p className="text-xs text-slate-600 dark:text-[#AAB7C9]">
            {onboarding.completedLessonIds.length} of 10 lessons completed · {progressPct}% roadmap progress
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              onUpdateOnboarding({
                ...onboarding,
                status: 'in_progress',
                completedLessonIds: [],
                skippedLessonIds: [],
                currentLessonId: 1,
                updatedAt: new Date().toISOString(),
                completedAt: null,
              });
              setActivityDoneMap({});
              setLessonId(1);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#E5B85C] dark:border-slate-600 dark:text-[#CBD5E1]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Restart
          </button>
          <button
            type="button"
            onClick={onRetakeAssessment}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#E5B85C] dark:border-slate-600 dark:text-[#CBD5E1]"
          >
            <Compass className="h-3.5 w-3.5" /> Retake Assessment
          </button>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#E5B85C] dark:border-slate-600 dark:text-[#CBD5E1]"
          >
            <LayoutDashboard className="h-3.5 w-3.5" /> Resume Later
          </button>
          <button
            type="button"
            onClick={() => onNavigate('openings')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975]"
          >
            <BookOpen className="h-3.5 w-3.5" /> Go to Openings
          </button>
        </div>
      </section>

      {/* Graduation Completion Card */}
      {allComplete && (
        <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-6 w-6 text-[#22C55E]" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Beginner Academy Graduate!
              </h2>
              <p className="text-xs text-slate-600 dark:text-[#DCFCE7]">
                You finished all 10 interactive lessons from the chessboard to your first complete game. Choose your next step:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('openings')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5B85C] px-3.5 py-2 text-xs font-bold text-[#101827]"
            >
              <BookOpen className="h-3.5 w-3.5" /> Explore Chess Openings
            </button>
            <button
              type="button"
              onClick={() => onNavigate('play')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C55E] px-3.5 py-2 text-xs font-bold text-[#101827]"
            >
              <Play className="h-3.5 w-3.5" /> Practice More
            </button>
            <button
              type="button"
              onClick={() => setLessonId(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/50 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-white"
            >
              Review Lessons
            </button>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-400/50 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-white"
            >
              Dashboard
            </button>
          </div>
        </section>
      )}

      {/* Main Split: Roadmap + Active Interactive Lesson */}
      <div className="grid gap-4 lg:grid-cols-12 lg:gap-6">
        <aside className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 lg:col-span-3 lg:flex-col lg:p-3 dark:border-slate-700/60 dark:bg-[#182235]">
          {BEGINNER_LESSONS.map((l) => {
            const active = l.id === activeLesson.id;
            const done = onboarding.completedLessonIds.includes(l.id);
            const skip = onboarding.skippedLessonIds.includes(l.id);
            const rec = onboarding.recommendedLessonIds.includes(l.id);
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => setLessonId(l.id)}
                className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-xs whitespace-nowrap transition lg:w-full lg:shrink lg:gap-2.5 lg:whitespace-normal ${
                  active
                    ? 'bg-[#E5B85C] font-bold text-[#101827]'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-[#CBD5E1] dark:hover:bg-[#202D42]'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold ${
                    active
                      ? 'bg-[#101827]/15 text-[#101827]'
                      : done
                        ? 'bg-[#22C55E]/20 text-[#22C55E]'
                        : 'bg-slate-200 text-slate-600 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                  }`}
                >
                  {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : l.id}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {l.shortTitle}
                  {rec && !done && !active && (
                    <span className="ml-1.5 text-[10px] font-semibold text-[#E5B85C]">•</span>
                  )}
                  {skip && !done && !active && (
                    <span className="ml-1 text-[10px] text-slate-400">(skipped)</span>
                  )}
                </span>
              </button>
            );
          })}
        </aside>

        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-9 dark:border-slate-700/60 dark:bg-[#182235]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-700/60">
            <div>
              <p className="text-xs font-semibold text-[#B7821B] uppercase dark:text-[#E5B85C]">
                Lesson {activeLesson.id} of 10 · ~{activeLesson.minutes} min · +{activeLesson.xpReward} XP
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {activeLesson.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-[#AAB7C9]">
                {activeLesson.summary}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isSpeechSupported() && (
                <button
                  type="button"
                  onClick={() => {
                    if (!voiceUnlocked) {
                      const cost = getGate('voice_coach')?.requiredPoints ?? 250;
                      if (isGuest) {
                        requireAuth(`Sign in to unlock Voice Coach (${cost} pts or Gambit Pro).`);
                      } else {
                        onNavigate('settings');
                      }
                      return;
                    }
                    if (speaking) {
                      stopSpeech();
                      setSpeaking(false);
                    } else {
                      speakText(`Lesson ${activeLesson.id}: ${activeLesson.title}. ${activeLesson.summary}`);
                      setSpeaking(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#AAB7C9]"
                  title={voiceUnlocked ? 'Read lesson aloud' : 'Unlock Voice Coach'}
                >
                  {speaking ? <VolumeX className="h-3.5 w-3.5 text-[#E5B85C]" /> : <Volume2 className="h-3.5 w-3.5 text-[#E5B85C]" />}
                  {voiceUnlocked ? (speaking ? 'Stop' : 'Listen') : 'Voice Coach'}
                </button>
              )}
              {isCompleted && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#22C55E]/15 px-3 py-1 text-xs font-semibold text-[#22C55E]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                </span>
              )}
              {isSkipped && !isCompleted && (
                <span className="rounded-full bg-slate-700/40 px-3 py-1 text-xs font-semibold text-[#AAB7C9]">
                  Skipped
                </span>
              )}
            </div>
          </div>

          {/* Interactive Lesson Body */}
          {renderLessonBody()}

          {/* Footer Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => advance('skip')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:text-slate-900 dark:border-slate-600 dark:text-[#AAB7C9] dark:hover:text-white"
            >
              <SkipForward className="h-3.5 w-3.5" />
              Skip Lesson
            </button>

            <div className="flex items-center gap-2">
              {activeLesson.id === 3 && !activityReady && (
                <span className="text-[11px] text-[#E5B85C]">
                  Complete all 6 piece moves or skip
                </span>
              )}
              <button
                type="button"
                disabled={activeLesson.id === 3 && !activityReady}
                onClick={() => advance('complete')}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E5B85C] px-5 py-2.5 text-sm font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-45"
              >
                {activeLesson.id < 10 ? 'Continue' : 'Finish Academy'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
