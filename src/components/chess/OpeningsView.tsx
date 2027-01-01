import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Eye,
  FlipVertical,
  HelpCircle,
  Heart,
  History,
  Lightbulb,
  Lock,
  Palette,
  RotateCcw,
  Search,
  SkipBack,
  Sparkles,
  Trophy,
  Unlock,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard.tsx';
import { CoachPanel } from './CoachPanel.tsx';
import { MiniChessPreview } from './MiniChessPreview.tsx';
import { TutorialsSection } from './TutorialsSection.tsx';
import { OpeningBreakdownView } from './OpeningBreakdownView.tsx';
import { OpeningTopMovePanel, type OpeningHintDetails } from './OpeningTopMovePanel.tsx';
import { academyApi } from '../../lib/api.ts';
import { computeStyleMatch, getOpeningBreakdown } from '../../chess/openingBreakdowns.ts';
import {
  applyMoveToLastMovedPieces,
  EMPTY_LAST_MOVED_PIECES,
  syncLastMovedWithPosition,
  type LastMovedPieces,
} from '../../chess/lastMovedPieces.ts';
import { computeMasteryScore, playChessSound } from '../../chess/ranks.ts';
import {
  getAllowanceExhaustedMessage,
  getGuestAllowanceSummary,
  recordGuestReplay,
  selectGuestOpening,
} from '../../chess/guestState.ts';
import { useAppearance } from '../../context/AppearanceContext.tsx';
import { useFeatureUnlocks } from '../../context/FeatureUnlockContext.tsx';
import { useChessShortcuts } from '../../hooks/useChessShortcuts.ts';
import { isSpeechSupported, speakText, stopSpeech } from '../../lib/voiceCoach.ts';
import type {
  AcademyUser,
  BoardArrow,
  Opening,
  OpeningAllowanceSummary,
  OpeningContinuation,
  OpeningDifficulty,
  OpeningEntitlementStatus,
  PlayingStyleProfile,
  PointsSummary,
  ReviewItem,
  VariationLine,
} from '../../chess/types.ts';

interface OpeningsViewProps {
  user: AcademyUser;
  openings: Opening[];
  initialOpeningId?: string | null;
  pointsSummary?: PointsSummary | null;
  isGuest?: boolean;
  guestCompletedIds?: string[];
  guestLimit?: number;
  continuationEnabled?: boolean;
  onContinuePlaying?: (ctx: OpeningContinuation) => void;
  onRequireAuth?: (reason: string) => void;
  onPointsUpdated?: (summary: PointsSummary, message?: string) => void;
  onEarnPoints?: (ruleId: string, referenceKey?: string, description?: string) => void;
  onUpdateUser: (updater: (prev: AcademyUser) => AcademyUser, xpGain?: number) => void;
  onOpenSettings: () => void;
  onOpenCheckout?: (plan?: 'monthly' | 'annual') => void;
}

type LessonTab = 'learn' | 'memory' | 'quiz';

export const OpeningsView: React.FC<OpeningsViewProps> = ({
  user,
  openings,
  initialOpeningId,
  pointsSummary,
  isGuest = false,
  guestCompletedIds = [],
  guestLimit = 2,
  continuationEnabled = true,
  onContinuePlaying,
  onRequireAuth,
  onPointsUpdated,
  onEarnPoints,
  onUpdateUser,
  onOpenSettings,
  onOpenCheckout,
}) => {
  const [search, setSearch] = useState('');
  const [sideFilter, setSideFilter] = useState<'All' | 'Unlocked' | 'Locked' | 'Premium' | 'White' | 'Black' | 'Favorites'>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | 'Beginner' | 'Intermediate' | 'Advanced'>('All');
  const [libraryTab, setLibraryTab] = useState<'openings' | 'tutorials'>('openings');
  const [showLedger, setShowLedger] = useState(false);
  const [unlockModalOp, setUnlockModalOp] = useState<Opening | null>(null);
  const [allowanceModal, setAllowanceModal] = useState<{
    difficulty: OpeningDifficulty;
    message: string;
    openingName: string;
  } | null>(null);
  const [showBenefits, setShowBenefits] = useState(false);
  const [selectingOpeningId, setSelectingOpeningId] = useState<string | null>(null);
  const [allowanceSummary, setAllowanceSummary] = useState<OpeningAllowanceSummary | null>(
    pointsSummary?.openingAllowance || null
  );
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [previewModeId, setPreviewModeId] = useState<string | null>(null);

  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(initialOpeningId || null);
  const [breakdownOpeningId, setBreakdownOpeningId] = useState<string | null>(null);
  const [breakdownSummaries, setBreakdownSummaries] = useState<
    Record<
      string,
      {
        strategyPreview: string;
        playingStyle: string;
        difficultyRating: 1 | 2 | 3 | 4 | 5;
        estimatedLearningMinutes: number;
      }
    >
  >({});
  const [selectedVarId, setSelectedVarId] = useState<string | null>(null);
  const [lessonTab, setLessonTab] = useState<LessonTab>('learn');

  useEffect(() => {
    if (isGuest) {
      setAllowanceSummary(getGuestAllowanceSummary(user, openings));
      return;
    }
    if (pointsSummary?.openingAllowance) {
      setAllowanceSummary(pointsSummary.openingAllowance);
    }
    let active = true;
    academyApi
      .getOpeningEntitlements()
      .then((res) => {
        if (active && res?.summary) setAllowanceSummary(res.summary);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isGuest, user.id, user.subscription, pointsSummary?.openingAllowance, openings.length]);

  useEffect(() => {
    let active = true;
    academyApi
      .getOpeningBreakdownsSummary()
      .then((res) => {
        if (!active || !res?.summaries) return;
        const next: Record<
          string,
          {
            strategyPreview: string;
            playingStyle: string;
            difficultyRating: 1 | 2 | 3 | 4 | 5;
            estimatedLearningMinutes: number;
          }
        > = {};
        for (const s of res.summaries) {
          next[s.openingId] = {
            strategyPreview: s.strategyPreview,
            playingStyle: s.playingStyle,
            difficultyRating: s.difficultyRating,
            estimatedLearningMinutes: s.estimatedLearningMinutes,
          };
        }
        setBreakdownSummaries(next);
      })
      .catch(() => {
        // Fallback smoothly to bundled breakdown summaries
      });
    return () => {
      active = false;
    };
  }, []);

  // Lesson & Memory board state
  const { appearanceMode, activeBoardTheme, openThemeModal } = useAppearance();
  const [stepIdx, setStepIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [showExplanation, setShowExplanation] = useState(false);
  const showHint = hintLevel > 0;
  const setShowHint = (updater: boolean | ((prev: boolean) => boolean)) => {
    setHintLevel((prev) => {
      const nextBool = typeof updater === 'function' ? updater(prev > 0) : updater;
      if (!nextBool) return 0;
      return prev === 0 ? 1 : prev === 1 ? 2 : 0;
    });
  };
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [correctMoves, setCorrectMoves] = useState(0);
  const [wrongMoves, setWrongMoves] = useState(0);
  const [memoryComplete, setMemoryComplete] = useState(false);
  const [challengeStartMs, setChallengeStartMs] = useState<number>(Date.now());
  const [autoOpponentMove, setAutoOpponentMove] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('gambit_auto_opponent_move');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [opponentThinking, setOpponentThinking] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const { isUnlocked, getGate, requireAuth } = useFeatureUnlocks();
  const voiceUnlocked = isUnlocked('voice_coach');
  const shortcutsUnlocked = isUnlocked('keyboard_shortcuts');
  const lastStepActionRef = useRef<'init' | 'forward' | 'back' | 'manual'>('init');

  const toggleAutoOpponentMove = () => {
    setAutoOpponentMove((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('gambit_auto_opponent_move', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Quiz state
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizSelected, setQuizSelected] = useState<string | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  useEffect(() => {
    if (initialOpeningId) {
      setSelectedOpeningId(initialOpeningId);
    }
  }, [initialOpeningId]);

  const selectedOpening = useMemo(
    () => openings.find((o) => o.id === selectedOpeningId) || null,
    [openings, selectedOpeningId]
  );

  const selectedVariation: VariationLine | null = useMemo(() => {
    if (!selectedOpening) return null;
    return (
      selectedOpening.variations.find((v) => v.id === selectedVarId) ||
      selectedOpening.variations[0] ||
      null
    );
  }, [selectedOpening, selectedVarId]);

  useEffect(() => {
    if (!selectedOpening) return;
    setSelectedVarId(selectedOpening.variations[0]?.id || null);
    setFlipped(selectedOpening.side === 'Black');
    setStepIdx(0);
    setHintLevel(0);
    setShowExplanation(false);
    setFeedback(null);
    setCorrectMoves(0);
    setWrongMoves(0);
    setMemoryComplete(false);
    setQuizIdx(0);
    setQuizSelected(null);
    setQuizSubmitted(false);
    setQuizCorrectCount(0);
    setQuizFinished(false);
    setChallengeStartMs(Date.now());
  }, [selectedOpeningId, selectedOpening]);

  useEffect(() => {
    lastStepActionRef.current = 'init';
    setOpponentThinking(false);
    setStepIdx(0);
    setHintLevel(0);
    setShowExplanation(false);
    setFeedback(null);
    setCorrectMoves(0);
    setWrongMoves(0);
    setMemoryComplete(false);
    setChallengeStartMs(Date.now());
  }, [selectedVarId, lessonTab]);

  // Precompute FENs for the active variation line using chess.js
  const variationTimeline = useMemo(() => {
    if (!selectedVariation) {
      return {
        fens: [new Chess().fen()],
        lastMoves: [null] as ({ from: string; to: string } | null)[],
        lastMovedPieces: [EMPTY_LAST_MOVED_PIECES] as LastMovedPieces[],
      };
    }
    const chess = new Chess();
    const fens = [chess.fen()];
    const lastMoves: ({ from: string; to: string } | null)[] = [null];
    const lastMovedPieces: LastMovedPieces[] = [EMPTY_LAST_MOVED_PIECES];
    let tracked: LastMovedPieces = EMPTY_LAST_MOVED_PIECES;
    for (const m of selectedVariation.moves) {
      try {
        const res = chess.move(m.san);
        if (!res) break;
        tracked = syncLastMovedWithPosition(
          chess,
          applyMoveToLastMovedPieces(tracked, {
            color: res.color,
            from: res.from,
            to: res.to,
            flags: res.flags,
          })
        );
        fens.push(chess.fen());
        lastMoves.push({ from: res.from, to: res.to });
        lastMovedPieces.push(tracked);
      } catch {
        break;
      }
    }
    return { fens, lastMoves, lastMovedPieces };
  }, [selectedVariation]);

  const currentFen = variationTimeline.fens[Math.min(stepIdx, variationTimeline.fens.length - 1)];
  const currentLastMove = variationTimeline.lastMoves[Math.min(stepIdx, variationTimeline.lastMoves.length - 1)];
  const currentLastMovedPieces =
    variationTimeline.lastMovedPieces[Math.min(stepIdx, variationTimeline.lastMovedPieces.length - 1)];
  const activeAnnotation =
    selectedVariation && stepIdx > 0 ? selectedVariation.moves[stepIdx - 1] : null;
  const nextExpectedMove =
    selectedVariation && stepIdx < selectedVariation.moves.length
      ? selectedVariation.moves[stepIdx]
      : null;

  const userSideColor: 'w' | 'b' = selectedOpening?.side === 'Black' ? 'b' : 'w';
  const currentTurnColor: 'w' | 'b' = useMemo(() => {
    try {
      return new Chess(currentFen).turn();
    } catch {
      return 'w';
    }
  }, [currentFen]);
  const isOpponentTurn = Boolean(nextExpectedMove && currentTurnColor !== userSideColor);

  // Automatically play the opponent's move when enabled
  useEffect(() => {
    if (!selectedOpening || !selectedVariation) return;
    if (lessonTab === 'quiz') return;
    if (!autoOpponentMove || !nextExpectedMove || !isOpponentTurn) {
      setOpponentThinking(false);
      return;
    }
    if (lastStepActionRef.current === 'back' || lastStepActionRef.current === 'manual') {
      setOpponentThinking(false);
      return;
    }
    // Check if the active variation is locked behind premium
    if (selectedVariation.premium && user.subscription !== 'premium' && user.role !== 'admin') {
      setOpponentThinking(false);
      return;
    }

    setOpponentThinking(true);
    const delayMs = stepIdx === 0 ? 450 : 600;
    const timer = window.setTimeout(() => {
      const chess = new Chess(currentFen);
      let movedSan = nextExpectedMove.san;
      let isCapture = false;
      try {
        const res = chess.move(nextExpectedMove.san);
        if (res) {
          movedSan = res.san;
          isCapture = Boolean(res.captured);
        }
      } catch {
        setOpponentThinking(false);
        return;
      }

      playChessSound(isCapture ? 'capture' : 'move', user.preferences.soundEnabled);
      lastStepActionRef.current = 'forward';
      const newStep = stepIdx + 1;
      setStepIdx(newStep);
      setHintLevel(0);
      setOpponentThinking(false);
      setFeedback({
        kind: 'info',
        text:
          lessonTab === 'memory'
            ? `Opponent played ${movedSan}. Your turn!`
            : `Opponent played ${movedSan} — ${nextExpectedMove.whyThisMove}`,
      });

      // If the opponent's move finishes the variation line, complete it cleanly
      if (newStep >= selectedVariation.moves.length) {
        const acc = Math.round((correctMoves / Math.max(1, correctMoves + wrongMoves)) * 100);
        if (lessonTab === 'memory') setMemoryComplete(true);
        onUpdateUser((prev) => {
          const existing = prev.mastery[selectedOpening.id] || {
            openingId: selectedOpening.id,
            lessonCompleted: false,
            variationsCompleted: [],
            moveAccuracy: 0,
            memoryAccuracy: 0,
            quizScore: 0,
            practiceWins: 0,
            practiceGames: 0,
            reviewCount: 0,
            masteryScore: 0,
            lastPracticedAt: new Date().toISOString(),
          };
          const merged = {
            ...existing,
            lessonCompleted: true,
            variationsCompleted: Array.from(new Set([...(existing.variationsCompleted || []), selectedVariation.id])),
            moveAccuracy:
              lessonTab === 'learn'
                ? Math.max(existing.moveAccuracy ?? 0, acc)
                : existing.moveAccuracy ?? acc,
            memoryAccuracy:
              lessonTab === 'memory'
                ? Math.max(existing.memoryAccuracy ?? 0, acc)
                : existing.memoryAccuracy ?? 0,
            lastPracticedAt: new Date().toISOString(),
          };
          merged.masteryScore = computeMasteryScore(merged, selectedOpening.variations.length);
          return {
            ...prev,
            recentOpenings: [selectedOpening.id, ...prev.recentOpenings.filter((id) => id !== selectedOpening.id)].slice(0, 6),
            mastery: { ...prev.mastery, [selectedOpening.id]: merged },
          };
        }, lessonTab === 'memory' ? 90 : 60);
        if (lessonTab === 'learn') {
          onEarnPoints?.('complete_opening_lesson', selectedOpening.id, `Completed ${selectedOpening.name} lesson`);
        } else {
          onEarnPoints?.('complete_opening_challenge', `${selectedOpening.id}_${Date.now()}`, `Completed ${selectedOpening.name} memory challenge`);
        }
        if (isGuest) {
          recordGuestReplay(selectedOpening.id, lessonTab === 'learn');
          setAllowanceSummary(getGuestAllowanceSummary(user, openings));
        } else {
          academyApi.recordOpeningReplay(selectedOpening.id, lessonTab === 'learn').then((r) => setAllowanceSummary(r.summary)).catch(() => {});
        }
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      setOpponentThinking(false);
    };
  }, [
    autoOpponentMove,
    isOpponentTurn,
    nextExpectedMove,
    lessonTab,
    stepIdx,
    currentFen,
    selectedOpening,
    selectedVariation,
    user.subscription,
    user.role,
    user.preferences.soundEnabled,
  ]);

  const getOpeningStatus = (op: Opening): OpeningEntitlementStatus => {
    if (user.role === 'admin') return 'permanently_unlocked';
    const mapped = allowanceSummary?.statuses?.[op.id];
    if (mapped) return mapped;
    if (user.subscription === 'premium') return 'available_free';
    if (pointsSummary?.unlockedOpeningIds?.includes(op.id)) return 'permanently_unlocked';
    const ent = allowanceSummary?.entitlements?.[op.id];
    if (ent) return ent.accessSource === 'free_allowance' ? 'already_selected' : 'permanently_unlocked';
    const bucket = allowanceSummary?.byDifficulty?.[op.difficulty];
    if (bucket && bucket.remaining > 0) return 'available_free';
    return op.premium ? 'premium_only' : 'locked';
  };

  const isOpeningUnlocked = (op: Opening): boolean => {
    if (user.role === 'admin' || user.subscription === 'premium') return true;
    const status = getOpeningStatus(op);
    return status === 'already_selected' || status === 'permanently_unlocked';
  };

  const guestLimitReached =
    isGuest &&
    (allowanceSummary?.byDifficulty.Beginner.remaining ?? 0) === 0 &&
    (allowanceSummary?.byDifficulty.Intermediate.remaining ?? 0) === 0 &&
    (allowanceSummary?.byDifficulty.Advanced.remaining ?? 0) === 0;

  const openLessonFor = async (op: Opening, asPreview = false) => {
    if (asPreview) {
      setPreviewModeId(op.id);
      setSelectedOpeningId(op.id);
      return;
    }

    const status = getOpeningStatus(op);
    const alreadyOwned = status === 'already_selected' || status === 'permanently_unlocked';

    if (isGuest) {
      const result = selectGuestOpening(op, user, openings);
      setAllowanceSummary(result.summary);
      if (!result.ok) {
        setShowBenefits(false);
        setAllowanceModal({
          difficulty: op.difficulty,
          message: result.message,
          openingName: op.name,
        });
        return;
      }
      setPreviewModeId(null);
      setSelectedOpeningId(op.id);
      return;
    }

    // Authenticated user: atomically select or record unlimited replay on backend
    setSelectingOpeningId(op.id);
    try {
      const res = await academyApi.selectOpening(op.id, alreadyOwned);
      setAllowanceSummary(res.summary);
      setPreviewModeId(null);
      setSelectedOpeningId(op.id);
      academyApi.trackBreakdownPractice(op.id).catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : getAllowanceExhaustedMessage(op.difficulty);
      setShowBenefits(false);
      setAllowanceModal({
        difficulty: op.difficulty,
        message: msg,
        openingName: op.name,
      });
    } finally {
      setSelectingOpeningId(null);
    }
  };

  const handleConfirmUnlock = async () => {
    if (!unlockModalOp) return;
    if (isGuest) {
      setUnlockModalOp(null);
      onRequireAuth?.('Sign in with Google, iCloud, or email to unlock additional openings and save points.');
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      const res = await academyApi.unlockOpening(unlockModalOp.id);
      onPointsUpdated?.(res.summary, `Unlocked ${unlockModalOp.name} for ${res.spent} pts!`);
      setUnlockModalOp(null);
      setPreviewModeId(null);
      setSelectedOpeningId(unlockModalOp.id);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Unable to unlock opening.');
    } finally {
      setUnlocking(false);
    }
  };

  const filteredOpenings = useMemo(() => {
    return openings.filter((op) => {
      const unlocked = isOpeningUnlocked(op);
      if (op.hiddenUntilUnlocked && !unlocked && user.role !== 'admin') return false;
      if (sideFilter === 'Favorites' && !user.favorites.includes(op.id)) return false;
      if (sideFilter === 'Unlocked' && !unlocked) return false;
      if (sideFilter === 'Locked' && unlocked) return false;
      if (sideFilter === 'Premium' && !op.premium) return false;
      if ((sideFilter === 'White' || sideFilter === 'Black') && op.side !== sideFilter) return false;
      if (difficultyFilter !== 'All' && op.difficulty !== difficultyFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          op.name.toLowerCase().includes(q) ||
          op.eco.toLowerCase().includes(q) ||
          op.summary.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [openings, sideFilter, difficultyFilter, search, user.favorites, user.role, user.subscription, pointsSummary]);

  const toggleFavorite = (openingId: string) => {
    onUpdateUser((prev) => ({
      ...prev,
      favorites: prev.favorites.includes(openingId)
        ? prev.favorites.filter((id) => id !== openingId)
        : [...prev.favorites, openingId],
    }));
  };

  const upsertMastery = (
    prev: AcademyUser,
    opening: Opening,
    patch: Partial<AcademyUser['mastery'][string]>
  ): AcademyUser => {
    const existing = prev.mastery[opening.id] || {
      openingId: opening.id,
      lessonCompleted: false,
      variationsCompleted: [],
      moveAccuracy: 0,
      memoryAccuracy: 0,
      quizScore: 0,
      practiceWins: 0,
      practiceGames: 0,
      reviewCount: 0,
      masteryScore: 0,
      lastPracticedAt: new Date().toISOString(),
    };
    const merged = {
      ...existing,
      ...patch,
      variationsCompleted: Array.from(
        new Set([...(existing.variationsCompleted || []), ...(patch.variationsCompleted || [])])
      ),
      lastPracticedAt: new Date().toISOString(),
    };
    merged.masteryScore = computeMasteryScore(merged, opening.variations.length);
    return {
      ...prev,
      recentOpenings: [opening.id, ...prev.recentOpenings.filter((id) => id !== opening.id)].slice(0, 6),
      mastery: { ...prev.mastery, [opening.id]: merged },
    };
  };

  const addSpacedRepetitionItem = (prev: AcademyUser, opening: Opening, variation: VariationLine, expectedSan: string, prompt: string): AcademyUser => {
    const exists = prev.reviewQueue.some(
      (r) => r.openingId === opening.id && r.expectedSan === expectedSan && r.fen === currentFen
    );
    if (exists) return prev;
    const item: ReviewItem = {
      id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      openingId: opening.id,
      variationId: variation.id,
      fen: currentFen,
      expectedSan,
      prompt,
      intervalDays: 1,
      easeFactor: 2.5,
      repetitions: 0,
      dueAt: new Date().toISOString(),
      lapses: 1,
    };
    return { ...prev, reviewQueue: [item, ...prev.reviewQueue].slice(0, 30) };
  };

  const handleBoardMove = (from: string, to: string, promotion?: string): boolean => {
    if (!selectedOpening || !selectedVariation || !nextExpectedMove) return false;
    const chess = new Chess(currentFen);
    let moved;
    try {
      moved = chess.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;

    const elapsed = Date.now() - challengeStartMs;
    setChallengeStartMs(Date.now());

    if (moved.san === nextExpectedMove.san) {
      playChessSound(moved.captured ? 'capture' : 'success', user.preferences.soundEnabled);
      lastStepActionRef.current = 'forward';
      const newStep = stepIdx + 1;
      const newCorrect = correctMoves + 1;
      setCorrectMoves(newCorrect);
      setStepIdx(newStep);
      setHintLevel(0);
      setFeedback({
        kind: 'success',
        text: lessonTab === 'memory' ? `Accurate! ${moved.san} matches theory.` : `${moved.san}! ${nextExpectedMove.whyThisMove}`,
      });

      const finishedLine = newStep >= selectedVariation.moves.length;
      if (finishedLine) {
        const acc = Math.round((newCorrect / Math.max(1, newCorrect + wrongMoves)) * 100);
        if (lessonTab === 'memory') setMemoryComplete(true);
        onUpdateUser((prev) => {
          const updated = upsertMastery(prev, selectedOpening, {
            lessonCompleted: true,
            variationsCompleted: [selectedVariation.id],
            moveAccuracy: lessonTab === 'learn' ? Math.max(prev.mastery[selectedOpening.id]?.moveAccuracy ?? 0, acc) : prev.mastery[selectedOpening.id]?.moveAccuracy ?? acc,
            memoryAccuracy: lessonTab === 'memory' ? Math.max(prev.mastery[selectedOpening.id]?.memoryAccuracy ?? 0, acc) : prev.mastery[selectedOpening.id]?.memoryAccuracy ?? 0,
          });
          return {
            ...updated,
            challengeStats: {
              correct: updated.challengeStats.correct + 1,
              incorrect: updated.challengeStats.incorrect,
              totalMs: updated.challengeStats.totalMs + Math.min(elapsed, 25000),
            },
          };
        }, lessonTab === 'memory' ? 90 : 60);
        if (lessonTab === 'learn') {
          onEarnPoints?.('complete_opening_lesson', selectedOpening.id, `Completed ${selectedOpening.name} lesson`);
        } else {
          onEarnPoints?.('complete_opening_challenge', `${selectedOpening.id}_${Date.now()}`, `Completed ${selectedOpening.name} memory challenge`);
        }
        if (isGuest) {
          recordGuestReplay(selectedOpening.id, lessonTab === 'learn');
          setAllowanceSummary(getGuestAllowanceSummary(user, openings));
        } else {
          academyApi.recordOpeningReplay(selectedOpening.id, lessonTab === 'learn').then((r) => setAllowanceSummary(r.summary)).catch(() => {});
        }
      } else if (nextExpectedMove.isChallenge) {
        onUpdateUser((prev) => ({
          ...prev,
          challengeStats: {
            correct: prev.challengeStats.correct + 1,
            incorrect: prev.challengeStats.incorrect,
            totalMs: prev.challengeStats.totalMs + Math.min(elapsed, 25000),
          },
        }), 15);
      }
      return true;
    }

    // Wrong move handling
    playChessSound('error', user.preferences.soundEnabled);
    setWrongMoves((w) => w + 1);
    setFeedback({
      kind: 'error',
      text:
        lessonTab === 'memory'
          ? `Not quite (${moved.san}). Try again or tap Hint to recall the next move.`
          : `You played ${moved.san}, but the lesson line continues with a stronger developing move. Tap Hint for a clue.`,
    });
    if (lessonTab === 'memory') {
      onUpdateUser((prev) => {
        const queued = addSpacedRepetitionItem(
          prev,
          selectedOpening,
          selectedVariation,
          nextExpectedMove.san,
          `${selectedOpening.name} (${selectedVariation.name}): Recall the theory move at move ${Math.floor(stepIdx / 2) + 1}.`
        );
        return {
          ...queued,
          challengeStats: {
            correct: queued.challengeStats.correct,
            incorrect: queued.challengeStats.incorrect + 1,
            totalMs: queued.challengeStats.totalMs + Math.min(elapsed, 25000),
          },
        };
      });
    }
    return false;
  };

  // Compute progressive hint details (Level 1 = piece & area clue without exact SAN, Level 2 = full arrow & SAN reveal)
  const hintDetails: OpeningHintDetails | null = useMemo(() => {
    if (!nextExpectedMove) return null;
    try {
      const c = new Chess(currentFen);
      const verboseMove = c.moves({ verbose: true }).find((mv) => mv.san === nextExpectedMove.san);
      const pieceNames: Record<string, string> = {
        p: 'pawn',
        n: 'knight',
        b: 'bishop',
        r: 'rook',
        q: 'queen',
        k: 'king',
      };
      const pieceLabel = verboseMove ? pieceNames[verboseMove.piece] || 'piece' : 'piece';
      const isCastle = nextExpectedMove.san.startsWith('O-O');
      const focusLabel = isCastle
        ? 'king safety (castling)'
        : verboseMove
          ? `${pieceLabel} on ${verboseMove.from}`
          : 'center development';
      const areaHint =
        nextExpectedMove.squaresControlled.length > 0
          ? `Key squares: ${nextExpectedMove.squaresControlled.slice(0, 3).join(', ')}. `
          : '';
      const rawClue = nextExpectedMove.challengeHint || nextExpectedMove.strategicObjective || nextExpectedMove.beginnerTip;
      // Strip direct move notation if challengeHint contains the exact SAN for Level 1 safety
      const safeClue = rawClue.includes(nextExpectedMove.san)
        ? nextExpectedMove.strategicObjective || 'Look for the strongest developing move targeting central control.'
        : rawClue;
      return {
        focusLabel,
        sourceSquare: verboseMove?.from,
        targetSquare: verboseMove?.to,
        level1Text: isCastle
          ? 'Tuck your king to safety and connect your rook with castling.'
          : `${areaHint}${safeClue}`,
        level2Text: `${nextExpectedMove.whyThisMove}${nextExpectedMove.strategicObjective ? ` (${nextExpectedMove.strategicObjective})` : ''}`,
      };
    } catch {
      return {
        focusLabel: 'key squares',
        level1Text: nextExpectedMove.strategicObjective || 'Develop toward the center and protect your king.',
        level2Text: nextExpectedMove.whyThisMove,
      };
    }
  }, [currentFen, nextExpectedMove]);

  // Recommended arrows for Learn mode (Level 2 hint always shows arrow; Level 1 highlights only source square without spoiling)
  const arrowsToShow: BoardArrow[] = useMemo(() => {
    if (hintLevel === 2 && hintDetails?.sourceSquare && hintDetails?.targetSquare) {
      return [{ from: hintDetails.sourceSquare, to: hintDetails.targetSquare, color: '#38BDF8' }];
    }
    if (lessonTab === 'memory') {
      return [];
    }
    return activeAnnotation?.arrows || [];
  }, [lessonTab, hintLevel, hintDetails, activeAnnotation]);

  const highlightSquares = useMemo(() => {
    if (hintLevel === 1 && hintDetails?.sourceSquare) {
      return [hintDetails.sourceSquare];
    }
    if (hintLevel === 2 && hintDetails?.sourceSquare && hintDetails?.targetSquare) {
      return [hintDetails.sourceSquare, hintDetails.targetSquare];
    }
    return lessonTab === 'learn' ? activeAnnotation?.highlightSquares || [] : [];
  }, [hintLevel, hintDetails, lessonTab, activeAnnotation]);

  const handleQuizBoardMove = (from: string, to: string, promotion?: string): boolean => {
    if (!selectedOpening || quizSubmitted) return false;
    const q = selectedOpening.quizzes[quizIdx];
    if (!q || !q.fen || !q.correctSan) return false;
    const c = new Chess(q.fen);
    try {
      const m = c.move({ from, to, promotion: promotion || 'q' });
      if (!m) return false;
      setQuizSelected(m.san);
      const isRight = m.san === q.correctSan;
      setQuizSubmitted(true);
      if (isRight) {
        playChessSound('success', user.preferences.soundEnabled);
        setQuizCorrectCount((n) => n + 1);
      } else {
        playChessSound('error', user.preferences.soundEnabled);
      }
      return true;
    } catch {
      return false;
    }
  };

  const submitMcqQuiz = () => {
    if (!selectedOpening || !quizSelected) return;
    const q = selectedOpening.quizzes[quizIdx];
    const isRight = quizSelected === q.correctAnswer;
    setQuizSubmitted(true);
    if (isRight) {
      playChessSound('success', user.preferences.soundEnabled);
      setQuizCorrectCount((n) => n + 1);
    } else {
      playChessSound('error', user.preferences.soundEnabled);
    }
  };

  const nextQuizQuestion = () => {
    if (!selectedOpening) return;
    if (quizIdx + 1 >= selectedOpening.quizzes.length) {
      const total = selectedOpening.quizzes.length;
      const pct = Math.round((quizCorrectCount / Math.max(1, total)) * 100);
      setQuizFinished(true);
      onUpdateUser((prev) => {
        const updated = upsertMastery(prev, selectedOpening, {
          quizScore: Math.max(prev.mastery[selectedOpening.id]?.quizScore ?? 0, pct),
        });
        return {
          ...updated,
          quizHistory: [
            {
              id: `qz_${Date.now()}`,
              openingId: selectedOpening.id,
              scorePct: pct,
              correct: quizCorrectCount,
              total,
              createdAt: new Date().toISOString(),
            },
            ...updated.quizHistory,
          ].slice(0, 30),
        };
      }, pct === 100 ? 80 : 40);
      if (pct >= 60) {
        onEarnPoints?.('pass_quiz', `${selectedOpening.id}_${Date.now()}`, `Passed ${selectedOpening.name} quiz (${pct}%)`);
      }
    } else {
      setQuizIdx((i) => i + 1);
      setQuizSelected(null);
      setQuizSubmitted(false);
    }
  };

  // Auto-read move explanations when Voice Coach is unlocked and toggled on
  useEffect(() => {
    if (!voiceEnabled || !voiceUnlocked || !selectedOpening || !selectedVariation || lessonTab === 'quiz') {
      return;
    }
    const text = activeAnnotation
      ? `${activeAnnotation.san}. ${activeAnnotation.whyThisMove || ''}`
      : nextExpectedMove
        ? `Ready for ${selectedOpening.name}. Next move: ${nextExpectedMove.san}.`
        : '';
    if (text) speakText(text);
    return () => {
      stopSpeech();
    };
  }, [voiceEnabled, voiceUnlocked, stepIdx, selectedOpening, selectedVariation, lessonTab, activeAnnotation, nextExpectedMove]);

  useChessShortcuts({
    enabled: shortcutsUnlocked && Boolean(selectedOpening) && lessonTab !== 'quiz',
    onPrev: () => {
      if (stepIdx > 0) {
        lastStepActionRef.current = 'back';
        setStepIdx((s) => Math.max(0, s - 1));
        setHintLevel(0);
        setFeedback(null);
      }
    },
    onNext: () => {
      if (selectedVariation && lessonTab !== 'memory' && stepIdx < selectedVariation.moves.length) {
        lastStepActionRef.current = 'manual';
        setStepIdx((s) => Math.min(selectedVariation.moves.length, s + 1));
        setHintLevel(0);
        setFeedback(null);
      }
    },
    onFlip: () => setFlipped((f) => !f),
    onHint: () => setHintLevel((h) => (h === 0 ? 1 : h === 1 ? 2 : 0)),
  });

  const handleToggleVoice = () => {
    if (!voiceUnlocked) {
      const cost = getGate('voice_coach')?.requiredPoints ?? 250;
      if (isGuest) {
        requireAuth?.(`Sign in to unlock Voice Coach (${cost} pts or Gambit Pro).`);
        onRequireAuth?.(`Sign in to unlock Voice Coach (${cost} pts or Gambit Pro).`);
      } else {
        onOpenSettings();
      }
      return;
    }
    setVoiceEnabled((prev) => {
      if (prev) stopSpeech();
      return !prev;
    });
  };

  // Opening Library List View
  if (breakdownOpeningId) {
    const breakdownOp = openings.find((o) => o.id === breakdownOpeningId);
    if (breakdownOp) {
      const canPracticeOp = isOpeningUnlocked(breakdownOp);
      return (
        <OpeningBreakdownView
          opening={breakdownOp}
          allOpenings={openings}
          preferences={user.preferences}
          user={isGuest ? null : user}
          canPractice={canPracticeOp}
          onBack={() => setBreakdownOpeningId(null)}
          onOpenBreakdown={(targetId) => setBreakdownOpeningId(targetId)}
          onSavePlayingStyle={(profile: PlayingStyleProfile) => {
            onUpdateUser((prev) => ({ ...prev, playingStyle: profile }), 0);
          }}
          onStartMode={(targetId, mode) => {
            const targetOp = openings.find((o) => o.id === targetId);
            if (!targetOp) return;
            setBreakdownOpeningId(null);
            if (mode === 'play') {
              const ctxMoves = targetOp.variations[0]?.moves.slice(0, 8).map((m) => m.san) || [];
              const c = new Chess();
              const validMoves: string[] = [];
              for (const san of ctxMoves) {
                try {
                  if (c.move(san)) validMoves.push(san);
                } catch {
                  break;
                }
              }
              onContinuePlaying?.({
                fen: c.fen(),
                history: validMoves,
                openingId: targetOp.id,
                openingName: targetOp.name,
                variationName: targetOp.variations[0]?.name,
                playerColor: targetOp.side === 'Black' ? 'b' : 'w',
                autoStartMode: 'ai_play',
              });
              return;
            }
            const allowed = isOpeningUnlocked(targetOp);
            openLessonFor(targetOp, !allowed);
            setLessonTab(mode);
          }}
        />
      );
    }
  }

  if (!selectedOpening) {
    const balance = pointsSummary?.balance ?? 0;
    const earned = pointsSummary?.earned ?? 0;
    const spent = pointsSummary?.spent ?? 0;
    const nextUnlock = pointsSummary?.nextUnlock ?? null;
    const nextPct = nextUnlock && nextUnlock.requiredPoints > 0
      ? Math.min(100, Math.round((balance / nextUnlock.requiredPoints) * 100))
      : 100;

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
              Opening Library &amp; Progression
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#AAB7C9]">
              Earn academy points from lessons, tutorials, and matches to unlock new chess openings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
              <button
                type="button"
                onClick={() => setLibraryTab('openings')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  libraryTab === 'openings'
                    ? 'bg-[#E5B85C] text-[#101827]'
                    : 'text-slate-600 dark:text-[#AAB7C9]'
                }`}
              >
                Openings
              </button>
              <button
                type="button"
                onClick={() => setLibraryTab('tutorials')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  libraryTab === 'tutorials'
                    ? 'bg-[#E5B85C] text-[#101827]'
                    : 'text-slate-600 dark:text-[#AAB7C9]'
                }`}
              >
                Tutorials (+100 pts)
              </button>
            </div>
            {libraryTab === 'openings' && (
              <div className="relative w-full sm:w-60">
                <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search opening or ECO..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#E5B85C] focus:outline-none dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Guest Trial Banner or Difficulty-Based Free Opening Allowance Strip */}
        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5B85C]/40 bg-[#E5B85C]/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5 text-slate-800 dark:text-[#F8FAFC]">
              <Sparkles className="h-4 w-4 shrink-0 text-[#E5B85C]" />
              <span>
                <strong>Free Membership Preview:</strong> Select up to{' '}
                <strong>6 Beginner + 2 Intermediate + 2 Advanced</strong> openings with unlimited replays. Sign in anytime to sync across devices.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onRequireAuth?.('Sign in with Google, iCloud, or email to save your selected openings and sync progress.')
              }
              className="rounded-lg bg-[#E5B85C] px-3 py-1.5 font-semibold text-[#101827] hover:bg-[#d9ab4f]"
            >
              Sign In / Save Progress
            </button>
          </div>
        )}

        {/* Independent Difficulty-Based Free Opening Allowances */}
        {allowanceSummary && user.subscription !== 'premium' && user.role !== 'admin' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#202D42]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Your Free Opening Allowances
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                  Independent by difficulty · Selected openings include <strong>unlimited replays forever</strong>.
                </p>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#AAB7C9]">
                {allowanceSummary.totalUniqueAccessed} accessed · {allowanceSummary.totalReplays} replays
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {(['Beginner', 'Intermediate', 'Advanced'] as const).map((diff) => {
                const b = allowanceSummary.byDifficulty[diff];
                const pct = b.limit > 0 ? Math.min(100, Math.round((b.used / b.limit) * 100)) : 100;
                const full = b.remaining === 0;
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setDifficultyFilter(difficultyFilter === diff ? 'All' : diff)}
                    className={`rounded-xl border p-3 text-left transition ${
                      difficultyFilter === diff
                        ? 'border-[#E5B85C] bg-[#E5B85C]/10'
                        : 'border-slate-200 bg-slate-50/70 hover:border-[#E5B85C]/60 dark:border-slate-700/70 dark:bg-[#182235]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                      <span className="text-slate-700 dark:text-[#F8FAFC]">{diff} Openings</span>
                      <span className={`font-mono tabular-nums ${full ? 'text-amber-600 dark:text-[#E5B85C]' : 'text-emerald-600 dark:text-[#22C55E]'}`}>
                        {b.used} of {b.limit} selected
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#101827]">
                      <div
                        className={`h-full rounded-full transition-all ${full ? 'bg-[#E5B85C]' : 'bg-[#22C55E]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-600 dark:text-[#AAB7C9]">
                      {full
                        ? `All ${diff.toLowerCase()} openings selected.`
                        : `${b.remaining} free ${b.remaining === 1 ? 'selection' : 'selections'} remaining.`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Points Balance & Progression Strip */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#202D42]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                  Point Balance
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-2xl font-bold text-amber-600 tabular-nums dark:text-[#E5B85C]">
                  <Coins className="h-5 w-5" /> {balance.toLocaleString()}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Total Earned</p>
                <p className="text-sm font-semibold text-emerald-600 tabular-nums dark:text-[#22C55E]">
                  +{earned.toLocaleString()} pts
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Total Spent</p>
                <p className="text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                  {spent.toLocaleString()} pts
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">Unlocked</p>
                <p className="text-sm font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                  {pointsSummary?.unlockedOpeningIds?.length ?? 0} / {openings.length}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:min-w-[320px]">
              {nextUnlock ? (
                <div className="flex-1">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Next: {nextUnlock.name}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                      {nextUnlock.remaining > 0 ? `${nextUnlock.remaining} pts left` : 'Ready!'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#101827]">
                    <div
                      className={`h-full rounded-full transition-all ${nextUnlock.remaining === 0 ? 'bg-[#22C55E]' : 'bg-[#E5B85C]'}`}
                      style={{ width: `${nextPct}%` }}
                    />
                  </div>
                </div>
              ) : (
                <span className="text-xs font-medium text-emerald-600 dark:text-[#22C55E]">
                  All openings unlocked!
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowLedger((s) => !s)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
              >
                <History className="h-3.5 w-3.5" /> History
              </button>
            </div>
          </div>

          {showLedger && (
            <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700/60">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#AAB7C9]">
                  Recent Points Transactions
                </h4>
                <button type="button" onClick={() => setShowLedger(false)} className="text-slate-400 hover:text-slate-200">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {(pointsSummary?.transactions || []).length === 0 ? (
                  <p className="py-3 text-xs text-slate-500">No point activity yet.</p>
                ) : (
                  (pointsSummary?.transactions || []).slice(0, 15).map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between py-2 text-xs">
                      <div className="min-w-0 pr-3">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{tx.description}</p>
                        <p className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                          {new Date(tx.createdAt).toLocaleDateString()} · Balance: {tx.balanceAfter}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums shrink-0 ${
                          tx.amount >= 0 ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-500 dark:text-[#EF4444]'
                        }`}
                      >
                        {tx.amount >= 0 ? '+' : ''}
                        {tx.amount}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {libraryTab === 'tutorials' ? (
          <TutorialsSection
            boardTheme={user.preferences.boardTheme}
            pieceStyle={user.preferences.pieceStyle}
            userId={user.id}
            isAdmin={user.role === 'admin'}
            soundEnabled={user.preferences.soundEnabled}
            preferences={user.preferences}
            onPointsUpdated={(summary, msg) => onPointsUpdated?.(summary, msg)}
          />
        ) : (
          <>
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              {(['All', 'Unlocked', 'Locked', 'Premium', 'White', 'Black', 'Favorites'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSideFilter(s)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    sideFilter === s
                      ? 'bg-[#E5B85C] text-[#101827]'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                  }`}
                >
                  {s}
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
              {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficultyFilter(d)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    difficultyFilter === d
                      ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-[#101827]'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            {/* Cards */}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredOpenings.map((op) => {
                const m = user.mastery[op.id];
                const score = m?.masteryScore ?? 0;
                const isFav = user.favorites.includes(op.id);
                const unlocked = isOpeningUnlocked(op);
                const reqPts = op.requiredPoints ?? 0;
                const canAfford = balance >= reqPts;
                const prereqOp = op.prerequisiteOpeningId
                  ? openings.find((x) => x.id === op.prerequisiteOpeningId)
                  : null;
                const previewMoves = op.variations[0]?.moves.slice(0, 4).map((mv) => mv.san) || [];

                return (
                  <div
                    key={op.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#202D42]"
                  >
                    <div className="flex gap-3.5">
                      <MiniChessPreview
                        moves={previewMoves}
                        orientation={op.side === 'Black' ? 'b' : 'w'}
                        className="w-24 h-24 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-1">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold truncate">
                              <span className="text-slate-500 dark:text-[#AAB7C9]">{op.eco} · {op.side} · </span>
                              <span
                                className={
                                  op.difficulty === 'Beginner'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : op.difficulty === 'Intermediate'
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : 'text-violet-600 dark:text-violet-400'
                                }
                              >
                                {op.difficulty}
                              </span>
                            </p>
                            <h2 className="mt-0.5 text-base font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                              {op.name}
                            </h2>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleFavorite(op.id)}
                            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-[#EF4444] dark:hover:bg-[#182235]"
                            aria-label="Toggle favorite opening"
                          >
                            <Heart className={`h-4 w-4 ${isFav ? 'fill-[#EF4444] text-[#EF4444]' : ''}`} />
                          </button>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                          {breakdownSummaries[op.id]?.strategyPreview || getOpeningBreakdown(op.id)?.strategyPreview || op.summary}
                        </p>
                        {(() => {
                          const bdSummary = breakdownSummaries[op.id];
                          const localBd = getOpeningBreakdown(op.id);
                          const styleLabel = bdSummary?.playingStyle || localBd?.playingStyle;
                          const diffRating = bdSummary?.difficultyRating || localBd?.difficultyRating || 2;
                          const match = !isGuest && user.playingStyle && localBd ? computeStyleMatch(user.playingStyle, localBd) : null;
                          return (
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                              {styleLabel && <span className="truncate max-w-[165px]">{styleLabel}</span>}
                              <span className="inline-flex items-center gap-1 tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                                <span className="inline-flex gap-0.5">
                                  {[1, 2, 3, 4, 5].map((n) => (
                                    <span
                                      key={n}
                                      className={`w-1.5 h-1.5 rounded-[2px] ${
                                        n <= diffRating ? 'bg-[#E5B85C]' : 'bg-slate-200 dark:bg-slate-700'
                                      }`}
                                    />
                                  ))}
                                </span>
                                {diffRating}/5
                              </span>
                              {match && (
                                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  {match.score}% match
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-medium">
                          {(() => {
                            const st = getOpeningStatus(op);
                            if (st === 'already_selected') {
                              return (
                                <>
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#22C55E]">
                                    <CheckCircle2 className="w-3 h-3" /> Already Selected
                                  </span>
                                  <span className="text-slate-500 dark:text-[#AAB7C9]">Unlimited Replay</span>
                                </>
                              );
                            }
                            if (st === 'permanently_unlocked') {
                              return (
                                <>
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#22C55E]">
                                    <Unlock className="w-3 h-3" /> Permanently Unlocked
                                  </span>
                                  <span className="text-slate-500 dark:text-[#AAB7C9]">Unlimited Replay</span>
                                </>
                              );
                            }
                            if (st === 'available_free') {
                              return (
                                <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                                  <Sparkles className="w-3 h-3" /> Available Free Selection
                                </span>
                              );
                            }
                            if (st === 'premium_only') {
                              return (
                                <span className="text-violet-600 dark:text-violet-300">Premium Only</span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-[#AAB7C9]">
                                <Lock className="w-3 h-3" /> Locked
                              </span>
                            );
                          })()}
                          {!unlocked && reqPts > 0 && (
                            <span className="inline-flex items-center gap-1 text-slate-600 tabular-nums dark:text-[#AAB7C9]">
                              <Coins className="w-3 h-3 text-[#E5B85C]" /> {reqPts} pts
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2.5">
                      <div>
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-[#AAB7C9]">
                            {op.variations.length} {op.variations.length === 1 ? 'line' : 'lines'} · Mastery
                          </span>
                          <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-[#E5B85C]">
                            {score}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#101827]">
                          <div
                            className={`h-full rounded-full ${score >= 85 ? 'bg-[#22C55E]' : 'bg-[#E5B85C]'}`}
                            style={{ width: `${score}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setBreakdownOpeningId(op.id)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#E5B85C] hover:text-amber-600 dark:border-slate-700 dark:text-[#F8FAFC] dark:hover:text-[#E5B85C]"
                          title={`Read full strategy guide for ${op.name}`}
                        >
                          <BookOpen className="h-3.5 w-3.5" /> Guide
                        </button>
                        {(() => {
                          const st = getOpeningStatus(op);
                          const isBusy = selectingOpeningId === op.id;
                          if (st === 'already_selected' || st === 'permanently_unlocked') {
                            return (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void openLessonFor(op, false)}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#101827] px-3 py-2 text-xs font-semibold text-[#F8FAFC] transition hover:bg-slate-800 dark:bg-[#E5B85C] dark:text-[#101827] dark:hover:bg-[#f0c975] disabled:opacity-60"
                              >
                                {isBusy ? 'Opening…' : score > 0 ? 'Replay / Continue' : 'Start Replay'} <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            );
                          }
                          if (st === 'available_free') {
                            return (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void openLessonFor(op, false)}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#E5B85C] px-3 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:opacity-60"
                              >
                                {isBusy ? 'Selecting…' : user.subscription === 'premium' || user.role === 'admin' ? 'Start Lesson' : 'Select Free Opening'} <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            );
                          }
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowBenefits(false);
                                  setAllowanceModal({
                                    difficulty: op.difficulty,
                                    message: getAllowanceExhaustedMessage(op.difficulty),
                                    openingName: op.name,
                                  });
                                }}
                                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                  canAfford && reqPts > 0 && !isGuest
                                    ? 'bg-[#E5B85C] text-[#101827] hover:bg-[#d9ab4f]'
                                    : 'border border-[#E5B85C]/50 bg-[#E5B85C]/10 text-[#B7821B] dark:text-[#E5B85C]'
                                }`}
                              >
                                <Lock className="h-3.5 w-3.5" />
                                {st === 'premium_only' ? 'Upgrade to Premium' : reqPts > 0 ? `Unlock · ${reqPts} pts` : 'Limit Reached'}
                              </button>
                              {op.allowPreview !== false && (
                                <button
                                  type="button"
                                  onClick={() => void openLessonFor(op, true)}
                                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                                >
                                  <Eye className="h-3.5 w-3.5" /> Preview
                                </button>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Friendly Difficulty Allowance Exhausted Modal */}
        {allowanceModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
            <div className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-5 dark:border-[#2C3E57] dark:bg-[#182235]">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-[#E5B85C]">
                  {allowanceModal.difficulty} Free Allowance Reached
                </p>
                <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {allowanceModal.openingName}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#CBD5E1]">
                  {allowanceModal.message}
                </p>
              </div>

              {showBenefits && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5 dark:border-slate-700 dark:bg-[#101827]">
                  <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">Gambit Pro Benefits</p>
                  <ul className="space-y-1 text-slate-600 dark:text-[#CBD5E1]">
                    <li>• Full access to all 38 openings across Beginner, Intermediate &amp; Advanced</li>
                    <li>• Unlocks all 17 Pro training labs, Trap Gauntlet, Endgame Lab &amp; Matchmaker</li>
                    <li>• Printable Study Sheets, PGN Exports &amp; AI Opponent Personality Lab</li>
                    <li>• Keeps your 10 selected free openings forever even if you cancel</li>
                  </ul>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAllowanceModal(null);
                    onOpenCheckout?.('annual');
                  }}
                  className="w-full rounded-xl bg-[#E5B85C] py-2.5 text-xs font-bold text-[#101827] hover:bg-[#f0c975]"
                >
                  Upgrade to Premium
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBenefits((v) => !v)}
                    className="rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                  >
                    {showBenefits ? 'Hide Benefits' : 'View Membership Benefits'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAllowanceModal(null);
                      setSideFilter('Unlocked');
                    }}
                    className="rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:border-[#E5B85C] dark:border-slate-700 dark:text-[#F8FAFC]"
                  >
                    Return to My Openings
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Atomic Point Unlock Confirmation Modal */}
        {unlockModalOp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
            <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-5 dark:border-[#2C3E57] dark:bg-[#182235]">
              <div className="flex items-start gap-3.5">
                <MiniChessPreview
                  moves={unlockModalOp.variations[0]?.moves.slice(0, 4).map((m) => m.san) || []}
                  orientation={unlockModalOp.side === 'Black' ? 'b' : 'w'}
                  className="w-20 h-20"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-amber-600 dark:text-[#E5B85C]">
                    {unlockModalOp.eco} · {unlockModalOp.difficulty}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">{unlockModalOp.name}</h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#AAB7C9]">{unlockModalOp.summary}</p>
                </div>
              </div>

              {unlockModalOp.premium && (unlockModalOp.requiredPoints ?? 0) === 0 ? (
                <div className="mt-4 rounded-xl border border-violet-500/30 bg-violet-500/10 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-violet-700 dark:text-violet-300">Gambit Pro Exclusive</span>
                    {unlockModalOp.coursePriceCents ? (
                      <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        ${(unlockModalOp.coursePriceCents / 100).toFixed(2)} value
                      </span>
                    ) : null}
                  </div>
                  <p className="text-slate-600 dark:text-[#AAB7C9]">
                    Included with your Gambit Pro membership along with all locked Beginner, Intermediate, and Advanced repertoires.
                  </p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs space-y-1.5 dark:bg-[#101827]">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#AAB7C9]">Unlock cost</span>
                    <span className="font-mono font-semibold text-amber-600 tabular-nums dark:text-[#E5B85C]">
                      {unlockModalOp.requiredPoints ?? 0} pts
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-[#AAB7C9]">Your balance</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {balance} pts
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-[#AAB7C9]">Balance after unlock</span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        balance >= (unlockModalOp.requiredPoints ?? 0) ? 'text-emerald-600 dark:text-[#22C55E]' : 'text-red-500'
                      }`}
                    >
                      {balance - (unlockModalOp.requiredPoints ?? 0)} pts
                    </span>
                  </div>
                </div>
              )}

              {unlockError && (
                <p className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-xs font-medium text-red-600 dark:text-[#EF4444]">
                  {unlockError}
                </p>
              )}

              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOp(null)}
                  className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-[#AAB7C9] dark:hover:bg-[#202D42]"
                >
                  Cancel
                </button>
                {unlockModalOp.premium && (unlockModalOp.requiredPoints ?? 0) === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockModalOp(null);
                      if (onOpenCheckout) onOpenCheckout('annual');
                      else onOpenSettings();
                    }}
                    className="rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f]"
                  >
                    Upgrade to Pro
                  </button>
                ) : (
                  <>
                    {unlockModalOp.premium && (
                      <button
                        type="button"
                        onClick={() => {
                          setUnlockModalOp(null);
                          if (onOpenCheckout) onOpenCheckout('annual');
                          else onOpenSettings();
                        }}
                        className="rounded-lg border border-[#E5B85C]/60 px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-[#E5B85C]/10 dark:text-[#E5B85C]"
                      >
                        Upgrade to Pro
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={unlocking || balance < (unlockModalOp.requiredPoints ?? 0)}
                      onClick={() => void handleConfirmUnlock()}
                      className="rounded-lg bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827] hover:bg-[#d9ab4f] disabled:opacity-50"
                    >
                      {unlocking ? 'Unlocking...' : `Confirm Unlock (${unlockModalOp.requiredPoints ?? 0} pts)`}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Active Opening Workspace (Learn + Memory Trainer + Quiz)
  const isVariationLocked = Boolean(
    selectedVariation?.premium && user.subscription !== 'premium' && user.role !== 'admin'
  );
  const currentQuiz = selectedOpening.quizzes[quizIdx];
  const liveLegalMoves = new Chess(currentFen).moves();

  const isPreviewing = previewModeId === selectedOpening.id && !isOpeningUnlocked(selectedOpening);
  const totalSteps = selectedVariation?.moves.length || 0;
  const isLineComplete = Boolean(selectedVariation && stepIdx >= totalSteps);
  const currentMoveNumber = isLineComplete
    ? Math.max(1, Math.ceil(totalSteps / 2))
    : Math.floor(stepIdx / 2) + 1;
  const progressPct = totalSteps > 0 ? Math.min(100, Math.round((stepIdx / totalSteps) * 100)) : 0;

  let boardStatus: { label: string; tone: 'danger' | 'warning' | 'info' } | null = null;
  try {
    const statusChess = new Chess(currentFen);
    if (statusChess.isCheckmate()) boardStatus = { label: 'Checkmate', tone: 'danger' };
    else if (statusChess.isStalemate()) boardStatus = { label: 'Stalemate', tone: 'info' };
    else if (statusChess.isDraw()) boardStatus = { label: 'Draw', tone: 'info' };
    else if (statusChess.inCheck()) boardStatus = { label: 'Check', tone: 'warning' };
  } catch {
    boardStatus = null;
  }

  const completeOpeningProgress = (acc: number, mode: 'learn' | 'memory') => {
    if (!selectedOpening || !selectedVariation) return;
    if (mode === 'memory') setMemoryComplete(true);
    onUpdateUser(
      (prev) =>
        upsertMastery(prev, selectedOpening, {
          lessonCompleted: true,
          variationsCompleted: [selectedVariation.id],
          moveAccuracy:
            mode === 'learn'
              ? Math.max(prev.mastery[selectedOpening.id]?.moveAccuracy ?? 0, acc)
              : prev.mastery[selectedOpening.id]?.moveAccuracy ?? acc,
          memoryAccuracy:
            mode === 'memory'
              ? Math.max(prev.mastery[selectedOpening.id]?.memoryAccuracy ?? 0, acc)
              : prev.mastery[selectedOpening.id]?.memoryAccuracy ?? 0,
        }),
      mode === 'memory' ? 90 : 60
    );
    if (mode === 'learn') {
      onEarnPoints?.('complete_opening_lesson', selectedOpening.id, `Completed ${selectedOpening.name} lesson`);
    } else {
      onEarnPoints?.(
        'complete_opening_challenge',
        `${selectedOpening.id}_${Date.now()}`,
        `Completed ${selectedOpening.name} memory challenge`
      );
    }
    if (isGuest) {
      recordGuestReplay(selectedOpening.id, mode === 'learn');
      setAllowanceSummary(getGuestAllowanceSummary(user, openings));
    } else {
      academyApi.recordOpeningReplay(selectedOpening.id, mode === 'learn').then((r) => setAllowanceSummary(r.summary)).catch(() => {});
    }
  };

  const handleStepBack = () => {
    if (stepIdx === 0) return;
    lastStepActionRef.current = 'back';
    setOpponentThinking(false);
    setHintLevel(0);
    setFeedback(null);
    setMemoryComplete(false);
    setStepIdx((i) => Math.max(0, i - 1));
  };

  const handleStepNext = () => {
    if (lessonTab !== 'learn' || !selectedVariation || !nextExpectedMove) return;
    const chess = new Chess(currentFen);
    let isCapture = false;
    let movedSan = nextExpectedMove.san;
    try {
      const res = chess.move(nextExpectedMove.san);
      if (res) {
        isCapture = Boolean(res.captured);
        movedSan = res.san;
      }
    } catch {
      // fallback to timeline step advance
    }
    playChessSound(isCapture ? 'capture' : 'move', user.preferences.soundEnabled);
    lastStepActionRef.current = 'manual';
    const nextStep = Math.min(totalSteps, stepIdx + 1);
    setStepIdx(nextStep);
    setHintLevel(0);
    setFeedback({
      kind: 'info',
      text: `${movedSan} — ${nextExpectedMove.whyThisMove}`,
    });
    if (nextStep >= totalSteps) {
      const acc = Math.round((correctMoves / Math.max(1, correctMoves + wrongMoves)) * 100);
      completeOpeningProgress(acc > 0 ? acc : 100, 'learn');
    }
  };

  const handleSelectStep = (targetStepIdx: number) => {
    if (!selectedVariation) return;
    const clamped = Math.max(0, Math.min(totalSteps, targetStepIdx));
    lastStepActionRef.current = clamped === 0 ? 'back' : 'manual';
    setOpponentThinking(false);
    setHintLevel(0);
    setFeedback(null);
    setMemoryComplete(false);
    setStepIdx(clamped);
  };

  const handleReturnToStart = () => {
    lastStepActionRef.current = 'back';
    setOpponentThinking(false);
    setHintLevel(0);
    setFeedback(null);
    setMemoryComplete(false);
    setStepIdx(0);
  };

  const handleRestartTutorial = () => {
    lastStepActionRef.current = 'init';
    setOpponentThinking(false);
    setStepIdx(0);
    setCorrectMoves(0);
    setWrongMoves(0);
    setFeedback(null);
    setMemoryComplete(false);
    setHintLevel(0);
    setChallengeStartMs(Date.now());
    if (selectedOpening && !isPreviewing) {
      if (isGuest) {
        recordGuestReplay(selectedOpening.id, false);
        setAllowanceSummary(getGuestAllowanceSummary(user, openings));
      } else {
        academyApi.recordOpeningReplay(selectedOpening.id, false).then((r) => setAllowanceSummary(r.summary)).catch(() => {});
      }
    }
  };

  const handleRequestHint = () => {
    if (!nextExpectedMove) return;
    setHintLevel((prev) => (prev === 0 ? 1 : 2));
  };

  const activeMoveNotation = activeAnnotation
    ? `${Math.ceil(stepIdx / 2)}.${stepIdx % 2 === 0 ? '..' : ''} ${activeAnnotation.san}`
    : null;

  return (
    <div className="w-full min-w-0 overflow-x-clip pb-[max(4rem,env(safe-area-inset-bottom))] lg:pb-0">
      <div className="space-y-1.5 sm:space-y-3 lg:space-y-4">
        {isPreviewing && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5B85C]/50 bg-[#E5B85C]/10 px-2.5 py-1 text-[11px] sm:px-4 sm:py-2.5 sm:text-xs">
            <span className="truncate font-medium text-amber-800 dark:text-[#E5B85C]">
              Preview · {selectedOpening.name} ({selectedOpening.requiredPoints ?? 0} pts to unlock)
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedOpeningId(null);
                setUnlockError(null);
                setUnlockModalOp(selectedOpening);
              }}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[#E5B85C] px-2.5 py-1 text-[11px] font-semibold text-[#101827] hover:bg-[#d9ab4f]"
            >
              Unlock
            </button>
          </div>
        )}

        {/* Compact Mobile Top Bar / Full Desktop Header */}
        <div className="flex flex-col gap-1 sm:gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Row 1: Back + Title + Mobile Quick Controls */}
          <div className="flex items-center gap-1.5 min-w-0 sm:gap-2">
            <button
              type="button"
              onClick={() => setSelectedOpeningId(null)}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 transition hover:border-[#E5B85C] active:scale-[0.98] touch-manipulation sm:h-auto sm:px-3 sm:py-1.5 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
              aria-label="Back to opening library"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Library</span>
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-bold leading-tight text-slate-900 sm:text-xl dark:text-[#F8FAFC]">
                {selectedOpening.name}
              </h1>
              <p className="truncate text-[10px] leading-tight text-slate-500 sm:text-xs dark:text-[#AAB7C9]">
                {selectedOpening.eco} · {selectedOpening.side} ·{' '}
                <span className="font-mono font-semibold text-[#B7821B] tabular-nums dark:text-[#E5B85C]">
                  {user.mastery[selectedOpening.id]?.masteryScore ?? 0}%
                </span>
              </p>
            </div>

            {/* Mobile-only compact Auto-Reply & Flip controls so bottom thumb bar stays strictly 4 big buttons */}
            {lessonTab !== 'quiz' && !isVariationLocked && (
              <div className="flex shrink-0 items-center gap-1 lg:hidden">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoOpponentMove}
                  onClick={toggleAutoOpponentMove}
                  title="Automatically play the opponent's moves"
                  className={`inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-semibold transition active:scale-[0.98] touch-manipulation sm:h-9 ${
                    autoOpponentMove
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      autoOpponentMove
                        ? opponentThinking
                          ? 'animate-pulse bg-emerald-400'
                          : 'bg-emerald-500'
                        : 'bg-slate-400'
                    }`}
                  />
                  Auto
                </button>
                <button
                  type="button"
                  onClick={() => setFlipped((f) => !f)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-[#E5B85C] active:scale-[0.98] touch-manipulation sm:h-9 sm:w-9 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]"
                  aria-label="Flip board orientation"
                  title="Flip board"
                >
                  <FlipVertical className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
                {isSpeechSupported() && (
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition active:scale-[0.98] touch-manipulation sm:h-9 sm:w-9 ${
                      voiceEnabled && voiceUnlocked
                        ? 'border-[#E5B85C] bg-[#E5B85C]/20 text-amber-700 dark:text-[#E5B85C]'
                        : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                    }`}
                    aria-label="Toggle Voice Coach"
                    title={voiceUnlocked ? 'Read moves aloud' : 'Unlock Voice Coach'}
                  >
                    {voiceEnabled && voiceUnlocked ? (
                      <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Row 2 (mobile): Single-row Mode Tabs + compact Variation selector inline */}
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar sm:flex-wrap sm:gap-1.5 lg:gap-2">
            <div className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5 sm:rounded-xl sm:p-1 dark:border-slate-700/60 dark:bg-[#182235]">
              {(
                [
                  { id: 'learn', label: 'Learn', desktopLabel: 'Show Me Why', icon: BookOpen },
                  { id: 'memory', label: 'Memory', desktopLabel: 'Memory Trainer', icon: Brain },
                  { id: 'quiz', label: 'Quiz', desktopLabel: 'Quiz', icon: HelpCircle },
                ] as const
              ).map(({ id, label, desktopLabel, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLessonTab(id)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition touch-manipulation sm:gap-1.5 sm:rounded-lg sm:px-3 sm:py-1.5 sm:text-xs ${
                    lessonTab === id
                      ? 'bg-[#E5B85C] text-[#101827] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-[#AAB7C9] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  <span className="lg:hidden">{label}</span>
                  <span className="hidden lg:inline">{desktopLabel}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setBreakdownOpeningId(selectedOpening.id)}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 transition hover:text-[#E5B85C] touch-manipulation sm:gap-1.5 sm:rounded-lg sm:px-3 sm:py-1.5 sm:text-xs dark:text-[#AAB7C9] dark:hover:text-[#E5B85C]"
              >
                <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>Guide</span>
              </button>
            </div>

            {lessonTab !== 'quiz' && selectedOpening.variations.length > 1 && (
              <select
                aria-label="Select opening variation"
                value={selectedVariation?.id || ''}
                onChange={(e) => setSelectedVarId(e.target.value)}
                className="h-[26px] min-w-[96px] flex-1 truncate rounded-lg border border-slate-200 bg-white px-1.5 text-[11px] font-semibold text-slate-700 focus:border-[#E5B85C] focus:outline-none sm:h-[34px] sm:px-2 sm:text-xs lg:hidden dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#F8FAFC]"
              >
                {selectedOpening.variations.map((v) => {
                  const done = user.mastery[selectedOpening.id]?.variationsCompleted.includes(v.id);
                  const locked = v.premium && user.subscription !== 'premium' && user.role !== 'admin';
                  return (
                    <option key={v.id} value={v.id}>
                      {locked ? '[Pro] ' : done ? '✓ ' : ''}
                      {v.name} ({v.eco})
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        </div>

        {/* Variation Tree Strip — Desktop / Large Screens */}
        {lessonTab !== 'quiz' && (
          <div className="hidden gap-2 overflow-x-auto pb-1 no-scrollbar lg:flex">
            {selectedOpening.variations.map((v) => {
              const done = user.mastery[selectedOpening.id]?.variationsCompleted.includes(v.id);
              const active = selectedVariation?.id === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVarId(v.id)}
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                    active
                      ? 'border-[#E5B85C] bg-[#E5B85C]/15 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#E5B85C]/60 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                  }`}
                >
                  {done && <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />}
                  {v.premium && user.subscription !== 'premium' && user.role !== 'admin' && (
                    <Lock className="h-3.5 w-3.5 text-[#E5B85C]" />
                  )}
                  <span className="font-semibold">{v.name}</span>
                  <span className="font-mono text-[10px] opacity-70">{v.eco}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* QUIZ MODE */}
        {lessonTab === 'quiz' ? (
          <div className="grid grid-cols-1 gap-3 sm:gap-5 lg:grid-cols-12 lg:gap-6 lg:items-start">
            <div className="flex w-full min-w-0 justify-center lg:col-span-6 lg:block">
              <div className="opening-quiz-width mx-auto">
                {currentQuiz?.fen ? (
                  <ChessBoard
                    fen={currentQuiz.fen}
                    orientation={selectedOpening.side === 'Black' ? 'b' : 'w'}
                    interactive={currentQuiz.type === 'move_piece' && !quizSubmitted}
                    onMove={handleQuizBoardMove}
                    preferences={user.preferences}
                    showThemeShortcut={false}
                  />
                ) : (
                  <div className="flex aspect-square flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-700/60 dark:bg-[#202D42]">
                    <Trophy className="h-12 w-12 text-[#E5B85C]" />
                    <h3 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {selectedOpening.name} Theory Check
                    </h3>
                    <p className="mt-2 max-w-sm text-sm text-slate-600 dark:text-[#AAB7C9]">
                      Answer each question accurately to raise your weighted opening mastery score.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="w-full min-w-0 space-y-3 lg:col-span-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-700/60 dark:bg-[#202D42]">
                {quizFinished ? (
                  <div className="space-y-4 text-center">
                    <Trophy className="mx-auto h-12 w-12 text-[#E5B85C]" />
                    <h2 className="text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">Quiz Complete</h2>
                    <p className="font-mono text-3xl font-bold text-[#22C55E] tabular-nums">
                      {Math.round((quizCorrectCount / Math.max(1, selectedOpening.quizzes.length)) * 100)}%
                    </p>
                    <p className="text-sm text-slate-600 dark:text-[#AAB7C9]">
                      You answered {quizCorrectCount} of {selectedOpening.quizzes.length} correctly. Result saved to your profile history.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuizIdx(0);
                        setQuizSelected(null);
                        setQuizSubmitted(false);
                        setQuizCorrectCount(0);
                        setQuizFinished(false);
                      }}
                      className="min-h-[44px] rounded-xl bg-[#E5B85C] px-5 py-2.5 text-sm font-semibold text-[#101827] touch-manipulation"
                    >
                      Retake Quiz
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 sm:space-y-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#AAB7C9]">
                      <span className="tabular-nums">
                        Question {quizIdx + 1} of {selectedOpening.quizzes.length}
                      </span>
                      <span className="font-mono tabular-nums">Score: {quizCorrectCount}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-[#F8FAFC]">
                      {currentQuiz.question}
                    </h3>

                    {currentQuiz.type === 'move_piece' ? (
                      <p className="rounded-lg border border-dashed border-[#E5B85C]/60 bg-[#E5B85C]/10 p-3 text-xs text-slate-700 dark:text-[#F8FAFC]">
                        Make the winning theory move directly on the chessboard.
                        {quizSelected && (
                          <span className="ml-1 font-mono font-semibold">You played: {quizSelected}</span>
                        )}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {(currentQuiz.options || ['True', 'False']).map((opt) => {
                          const selected = quizSelected === opt;
                          const isAnswer = opt === currentQuiz.correctAnswer;
                          let cls =
                            'border-slate-200 bg-slate-50 text-slate-800 hover:border-[#E5B85C] dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#F8FAFC]';
                          if (quizSubmitted && isAnswer) {
                            cls = 'border-[#22C55E] bg-[#22C55E]/15 text-slate-900 dark:text-[#F8FAFC]';
                          } else if (quizSubmitted && selected && !isAnswer) {
                            cls = 'border-[#EF4444] bg-[#EF4444]/15 text-slate-900 dark:text-[#F8FAFC]';
                          } else if (selected) {
                            cls = 'border-[#E5B85C] bg-[#E5B85C]/15 text-slate-900 dark:text-[#F8FAFC]';
                          }
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={quizSubmitted}
                              onClick={() => setQuizSelected(opt)}
                              className={`min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition touch-manipulation sm:px-4 sm:py-3 sm:text-sm ${cls}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {quizSubmitted && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-700/60 dark:bg-[#182235] dark:text-[#AAB7C9]">
                        <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">Explanation: </span>
                        {currentQuiz.explanation}
                      </div>
                    )}

                    {!quizSubmitted ? (
                      currentQuiz.type !== 'move_piece' && (
                        <button
                          type="button"
                          disabled={!quizSelected}
                          onClick={submitMcqQuiz}
                          className="min-h-[44px] w-full rounded-xl bg-[#E5B85C] px-4 py-2.5 text-sm font-semibold text-[#101827] disabled:opacity-40 touch-manipulation"
                        >
                          Check Answer
                        </button>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={nextQuizQuestion}
                        className="min-h-[44px] w-full rounded-xl bg-[#22C55E] px-4 py-2.5 text-sm font-semibold text-[#101827] touch-manipulation"
                      >
                        {quizIdx + 1 >= selectedOpening.quizzes.length ? 'Finish Quiz' : 'Next Question'}
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={openThemeModal}
                  aria-label="Change chessboard theme"
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    appearanceMode === 'cartoon'
                      ? 'border-pink-300/80 bg-pink-500/10 text-pink-700 hover:bg-pink-500/20 dark:border-pink-400/40 dark:bg-pink-400/15 dark:text-pink-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#E5B85C] hover:text-slate-900 dark:border-slate-700/60 dark:bg-[#202D42] dark:text-[#AAB7C9]'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span>
                    Board Theme · {appearanceMode === 'cartoon' ? `Cartoon (${activeBoardTheme.name})` : `Classic (${activeBoardTheme.name})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* LEARN & MEMORY TRAINER WORKSPACE — Mobile-First Compact Viewport Layout */
          <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12 lg:items-start lg:gap-6 xl:gap-8">
            {/* Board + Compact Mobile Instruction Panel + Persistent Navigation Controls */}
            <div className="flex w-full min-w-0 flex-col items-center gap-1.5 sm:gap-2 lg:col-span-6 lg:items-stretch lg:sticky lg:top-[4.5rem] lg:gap-3">
              {isVariationLocked ? (
                <div className="opening-stage-width mx-auto flex aspect-square flex-col items-center justify-center rounded-2xl border border-[#E5B85C]/50 bg-white p-6 text-center dark:bg-[#202D42]">
                  <Lock className="h-12 w-12 text-[#E5B85C]" />
                  <h3 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Premium Variation
                  </h3>
                  <p className="mt-2 max-w-xs text-sm text-slate-600 dark:text-[#AAB7C9]">
                    Upgrade to unlock advanced repertoire sidelines, Royal Marble &amp; Midnight Blue boards, and unlimited drills.
                  </p>
                  <button
                    type="button"
                    onClick={() => (onOpenCheckout ? onOpenCheckout('annual') : onOpenSettings())}
                    className="mt-4 min-h-[44px] rounded-xl bg-[#E5B85C] px-5 py-2.5 text-sm font-semibold text-[#101827] touch-manipulation"
                  >
                    Upgrade to Pro
                  </button>
                </div>
              ) : (
                <>
                  {/* 1. Prominent Move & Hint Panel Positioned Directly ABOVE the Chessboard */}
                  <div className="opening-stage-width mx-auto">
                    <OpeningTopMovePanel
                      opening={selectedOpening}
                      variation={selectedVariation}
                      lessonTab={lessonTab === 'memory' ? 'memory' : 'learn'}
                      stepIdx={stepIdx}
                      totalSteps={totalSteps}
                      currentTurnColor={currentTurnColor}
                      opponentThinking={opponentThinking}
                      boardStatus={boardStatus}
                      activeAnnotation={activeAnnotation}
                      nextExpectedMove={nextExpectedMove}
                      hintLevel={hintLevel}
                      hintDetails={hintDetails}
                      showExplanation={showExplanation}
                      onToggleExplanation={() => setShowExplanation((s) => !s)}
                      onRequestHint={handleRequestHint}
                      onDismissHint={() => setHintLevel(0)}
                      onSelectStep={handleSelectStep}
                      onStepNext={handleStepNext}
                      onReturnToStart={handleReturnToStart}
                      onRestart={handleRestartTutorial}
                      feedback={feedback}
                      correctMoves={correctMoves}
                      wrongMoves={wrongMoves}
                      continuationEnabled={continuationEnabled && Boolean(onContinuePlaying)}
                      onPlayOn={() => {
                        if (!selectedVariation || !onContinuePlaying) return;
                        onContinuePlaying({
                          fen: currentFen,
                          history: selectedVariation.moves.slice(0, stepIdx).map((m) => m.san),
                          openingId: selectedOpening.id,
                          openingName: selectedOpening.name,
                          variationName: selectedVariation.name,
                          playerColor: selectedOpening.side === 'Black' ? 'b' : 'w',
                          autoStartMode: 'ai_play',
                        });
                      }}
                    />
                  </div>

                  {/* 2. Centered Responsive Chessboard directly beneath the Move & Hint Panel */}
                  <div className="opening-board-width mx-auto">
                    <ChessBoard
                      fen={currentFen}
                      orientation={flipped ? 'b' : 'w'}
                      interactive={Boolean(nextExpectedMove)}
                      onMove={handleBoardMove}
                      preferences={user.preferences}
                      lastMove={currentLastMove}
                      lastMovedPieces={currentLastMovedPieces}
                      highlightSquares={highlightSquares}
                      recommendedArrows={arrowsToShow}
                      showThemeShortcut={false}
                    />
                  </div>

                  {/* 3. Persistent Touch Navigation Controls directly beneath Chessboard */}
                  <div className="opening-stage-width mx-auto">
                    {/* Mobile & Tablet 4-button comfortable touch bar */}
                    <div className="grid grid-cols-4 gap-1.5 lg:hidden">
                      <button
                        type="button"
                        onClick={handleReturnToStart}
                        disabled={stepIdx === 0}
                        aria-label="Return to starting position"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-[#E5B85C] active:scale-[0.98] disabled:opacity-35 touch-manipulation sm:min-h-[44px] dark:border-slate-700/70 dark:bg-[#202D42] dark:text-[#F8FAFC]"
                      >
                        <SkipBack className="h-3.5 w-3.5 shrink-0" />
                        <span>Start</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleStepBack}
                        disabled={stepIdx === 0}
                        aria-label="Previous move"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-[#E5B85C] active:scale-[0.98] disabled:opacity-35 touch-manipulation sm:min-h-[44px] dark:border-slate-700/70 dark:bg-[#202D42] dark:text-[#F8FAFC]"
                      >
                        <ChevronLeft className="h-4 w-4 shrink-0" />
                        <span>Back</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleStepNext}
                        disabled={lessonTab === 'memory' || isLineComplete}
                        aria-label="Play recommended next move"
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-[#E5B85C] px-2 text-xs font-bold text-[#101827] shadow-xs transition hover:bg-[#f0c975] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:opacity-60 touch-manipulation sm:min-h-[44px] dark:disabled:bg-[#202D42] dark:disabled:text-[#AAB7C9]"
                      >
                        <span>Next</span>
                        <ChevronRight className="h-4 w-4 shrink-0" />
                      </button>

                      <button
                        type="button"
                        onClick={handleRequestHint}
                        disabled={!nextExpectedMove}
                        aria-label="Show hint for recommended move"
                        aria-pressed={showHint}
                        className={`inline-flex min-h-[40px] items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-2 text-xs font-semibold shadow-xs transition active:scale-[0.98] disabled:opacity-35 touch-manipulation sm:min-h-[44px] ${
                          showHint
                            ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:border-sky-400/70 dark:text-sky-300'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-[#E5B85C] dark:border-slate-700/70 dark:bg-[#202D42] dark:text-[#F8FAFC]'
                        }`}
                      >
                        <Lightbulb
                          className={`h-3.5 w-3.5 shrink-0 ${showHint ? 'text-sky-500' : 'text-[#E5B85C]'}`}
                        />
                        <span>{hintLevel === 1 ? 'Clue +' : 'Hint'}</span>
                      </button>
                    </div>

                    {/* Desktop Controls Bar */}
                    <div className="hidden flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm lg:flex dark:border-slate-700/60 dark:bg-[#202D42]">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleReturnToStart}
                          disabled={stepIdx === 0}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-700 transition hover:bg-slate-100 disabled:opacity-30 dark:text-[#F8FAFC] dark:hover:bg-[#182235]"
                          aria-label="Return to starting position"
                          title="Return to starting position"
                        >
                          <SkipBack className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleStepBack}
                          disabled={stepIdx === 0}
                          className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-30 dark:text-[#F8FAFC] dark:hover:bg-[#182235]"
                          aria-label="Previous move"
                        >
                          <ChevronLeft className="h-4 w-4" /> Back
                        </button>
                        <span className="px-1.5 font-mono text-xs text-slate-500 tabular-nums dark:text-[#AAB7C9]">
                          {stepIdx}/{totalSteps}
                        </span>
                        <button
                          type="button"
                          onClick={handleStepNext}
                          disabled={lessonTab === 'memory' || isLineComplete}
                          className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#E5B85C] px-2.5 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] disabled:bg-slate-200 disabled:text-slate-400 disabled:opacity-60 dark:disabled:bg-[#182235]"
                          aria-label="Next move"
                        >
                          Next <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoOpponentMove}
                          onClick={toggleAutoOpponentMove}
                          title="Automatically play the opponent's moves in this opening"
                          className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition ${
                            autoOpponentMove
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 bg-transparent text-slate-600 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full transition ${
                              autoOpponentMove
                                ? opponentThinking
                                  ? 'animate-pulse bg-emerald-400'
                                  : 'bg-emerald-500'
                                : 'bg-slate-400 dark:bg-slate-500'
                            }`}
                          />
                          Auto: {autoOpponentMove ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={handleRequestHint}
                          disabled={!nextExpectedMove}
                          aria-pressed={hintLevel > 0}
                          className={`inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition disabled:opacity-35 ${
                            hintLevel > 0
                              ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:border-sky-400/70 dark:text-sky-300'
                              : 'border-slate-200 text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]'
                          }`}
                        >
                          <Lightbulb className={`h-3.5 w-3.5 ${hintLevel > 0 ? 'text-sky-500' : 'text-[#E5B85C]'}`} />
                          <span>{hintLevel === 1 ? 'Clue +' : hintLevel === 2 ? 'Hint On' : 'Hint'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlipped((f) => !f)}
                          className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 transition hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                        >
                          <FlipVertical className="h-3.5 w-3.5" /> Flip
                        </button>
                        {isSpeechSupported() && (
                          <button
                            type="button"
                            onClick={handleToggleVoice}
                            aria-pressed={voiceEnabled && voiceUnlocked}
                            className={`inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition ${
                              voiceEnabled && voiceUnlocked
                                ? 'border-[#E5B85C] bg-[#E5B85C]/20 text-amber-700 dark:text-[#E5B85C]'
                                : 'border-slate-200 text-slate-700 hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]'
                            }`}
                            title={voiceUnlocked ? 'Read move explanations aloud' : 'Unlock Voice Coach (points or Pro)'}
                          >
                            {voiceEnabled && voiceUnlocked ? (
                              <Volume2 className="h-3.5 w-3.5" />
                            ) : (
                              <VolumeX className="h-3.5 w-3.5" />
                            )}
                            Voice
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleRestartTutorial}
                          className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-700 transition hover:border-[#E5B85C] dark:border-slate-600/60 dark:text-[#AAB7C9]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Restart
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Right Panel (Desktop) / Scroll-below Deep Dive (Mobile) */}
            <div className="w-full min-w-0 space-y-3 sm:space-y-4 lg:col-span-6">
              {feedback && (
                <div
                  className={`hidden items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed lg:flex ${
                    feedback.kind === 'success'
                      ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-slate-900 dark:text-[#F8FAFC]'
                      : feedback.kind === 'info'
                        ? 'border-sky-500/40 bg-sky-500/10 text-slate-900 dark:text-[#F8FAFC]'
                        : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-slate-900 dark:text-[#F8FAFC]'
                  }`}
                >
                  {feedback.kind === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                  ) : feedback.kind === 'info' ? (
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Full Show Me Why / Move Deep-Dive Panel */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-700/60 dark:bg-[#202D42]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="h-4 w-4 shrink-0 text-[#C6922B] dark:text-[#E5B85C]" />
                    <h2 className="truncate text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {lessonTab === 'memory' ? 'Memory Recall Details' : 'Move Breakdown'}
                    </h2>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs text-slate-500 dark:text-[#AAB7C9]">
                    <span className="font-mono tabular-nums">
                      Move {currentMoveNumber} · {currentTurnColor === 'w' ? 'White' : 'Black'}
                    </span>
                    {nextExpectedMove && lessonTab === 'learn' && (
                      <span className="rounded-md bg-[#E5B85C]/20 px-2 py-0.5 font-mono font-bold text-[#8A5D0A] dark:text-[#F5D27D]">
                        Next: {nextExpectedMove.san}
                      </span>
                    )}
                  </div>
                </div>

                {lessonTab === 'memory' ? (
                  <div className="mt-3 space-y-3 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                    {memoryComplete ? (
                      <div className="space-y-3 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-4 text-center">
                        <p className="text-sm font-bold text-[#22C55E]">Variation Complete (+90 XP)</p>
                        <p className="font-mono text-slate-800 tabular-nums dark:text-[#F8FAFC]">
                          Accuracy: {Math.round((correctMoves / Math.max(1, correctMoves + wrongMoves)) * 100)}% ({correctMoves} right · {wrongMoves} missed)
                        </p>
                        {continuationEnabled && onContinuePlaying && selectedVariation && (
                          <button
                            type="button"
                            onClick={() =>
                              onContinuePlaying({
                                fen: currentFen,
                                history: selectedVariation.moves.slice(0, stepIdx).map((m) => m.san),
                                openingId: selectedOpening.id,
                                openingName: selectedOpening.name,
                                variationName: selectedVariation.name,
                                playerColor: selectedOpening.side === 'Black' ? 'b' : 'w',
                                autoStartMode: 'ai_play',
                              })
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] touch-manipulation"
                          >
                            Continue Playing from This Position
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <p>
                          Instructions are hidden so you build real board memory. Play the next move of{' '}
                          <strong className="text-slate-900 dark:text-[#F8FAFC]">{selectedVariation?.name}</strong>.
                          Missed moves are automatically queued for spaced repetition review.
                        </p>
                        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 font-mono tabular-nums dark:bg-[#182235]">
                          <span>Correct: {correctMoves}</span>
                          <span>Mistakes: {wrongMoves}</span>
                          <span>
                            Move {currentMoveNumber} ({currentTurnColor === 'w' ? 'White' : 'Black'})
                          </span>
                        </div>
                        {hintLevel > 0 && nextExpectedMove && (
                          <p className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-2 text-slate-800 dark:text-[#F8FAFC]">
                            {hintLevel === 1 ? (
                              <>
                                <strong>Clue ({hintDetails?.focusLabel}):</strong> {hintDetails?.level1Text}
                              </>
                            ) : (
                              <>
                                <strong>Solution:</strong> Play <strong className="font-mono">{nextExpectedMove.san}</strong>
                                {hintDetails?.level2Text ? ` — ${hintDetails.level2Text}` : ''}
                              </>
                            )}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                ) : activeAnnotation ? (
                  <div className="mt-3 space-y-3 text-xs leading-relaxed">
                    <div className="flex items-baseline justify-between border-b border-slate-200 pb-2 dark:border-slate-700/60">
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-[#E5B85C]">
                        {activeMoveNotation}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 capitalize dark:text-[#AAB7C9]">
                        {activeAnnotation.category || 'theory'} move
                      </span>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">Why this move</p>
                      <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">{activeAnnotation.whyThisMove}</p>
                    </div>
                    {activeAnnotation.squaresControlled.length > 0 && (
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">Squares controlled</p>
                        <p className="mt-0.5 font-mono text-slate-600 dark:text-[#E5B85C]">
                          {activeAnnotation.squaresControlled.join(', ')}
                        </p>
                      </div>
                    )}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#182235]">
                        <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">Strategic objective</p>
                        <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">
                          {activeAnnotation.strategicObjective}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#182235]">
                        <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">Beginner tip</p>
                        <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">{activeAnnotation.beginnerTip}</p>
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#182235]">
                      <p className="font-semibold text-slate-800 dark:text-[#F8FAFC]">What to watch for</p>
                      <p className="mt-0.5 text-slate-600 dark:text-[#AAB7C9]">{activeAnnotation.watchFor}</p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-[#AAB7C9]">
                    <p>{selectedVariation?.description}</p>
                    <p className="font-medium text-slate-800 dark:text-[#F8FAFC]">
                      Goal: {selectedVariation?.objective}
                    </p>
                    <p className="rounded-lg border border-dashed border-[#E5B85C]/50 bg-[#E5B85C]/10 px-3 py-2 text-slate-800 dark:text-[#F8FAFC]">
                      Play <strong className="font-mono">{nextExpectedMove?.san}</strong> on the board (or tap Next) to inspect the explanation and arrows.
                    </p>
                  </div>
                )}

                {showHint && lessonTab === 'learn' && nextExpectedMove?.challengeHint && (
                  <div className="mt-3 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-2 text-xs text-slate-800 dark:text-[#F8FAFC]">
                    <strong>Hint:</strong> {nextExpectedMove.challengeHint}
                  </div>
                )}

                {continuationEnabled && onContinuePlaying && selectedVariation && lessonTab === 'learn' && isLineComplete && (
                  <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-bold text-[#22C55E]">Opening Line Complete</p>
                      <p className="text-[11px] text-slate-700 dark:text-[#DCFCE7]">
                        Keep playing from this exact position with full move history, castling, and turn rights preserved.
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onContinuePlaying({
                            fen: currentFen,
                            history: selectedVariation.moves.slice(0, stepIdx).map((m) => m.san),
                            openingId: selectedOpening.id,
                            openingName: selectedOpening.name,
                            variationName: selectedVariation.name,
                            playerColor: selectedOpening.side === 'Black' ? 'b' : 'w',
                            autoStartMode: 'ai_play',
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-bold text-[#101827] transition hover:bg-[#f0c975] touch-manipulation"
                      >
                        Continue Playing
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onContinuePlaying({
                            fen: currentFen,
                            history: selectedVariation.moves.slice(0, stepIdx).map((m) => m.san),
                            openingId: selectedOpening.id,
                            openingName: selectedOpening.name,
                            variationName: selectedVariation.name,
                            playerColor: selectedOpening.side === 'Black' ? 'b' : 'w',
                            autoStartMode: 'middlegame',
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5B85C]/60 bg-[#182235] px-3 py-2 text-xs font-semibold text-[#E5B85C] transition hover:bg-[#202D42] touch-manipulation"
                      >
                        Guided Middlegame
                      </button>
                    </div>
                  </div>
                )}

                {continuationEnabled && onContinuePlaying && selectedVariation && stepIdx > 0 && !isLineComplete && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-700/60">
                    <span className="text-[11px] text-slate-500 dark:text-[#AAB7C9]">
                      Want to explore deviations or play on from move {Math.ceil(stepIdx / 2)}?
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onContinuePlaying({
                          fen: currentFen,
                          history: selectedVariation.moves.slice(0, stepIdx).map((m) => m.san),
                          openingId: selectedOpening.id,
                          openingName: selectedOpening.name,
                          variationName: selectedVariation.name,
                          playerColor: selectedOpening.side === 'Black' ? 'b' : 'w',
                          autoStartMode: 'free_play',
                        })
                      }
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-[#B7821B] hover:underline dark:text-[#E5B85C]"
                    >
                      Explore from here <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* Algebraic Move History — Desktop Sidebar (Mobile uses interactive sequence above board) */}
              {selectedVariation && lessonTab === 'learn' && (
                <div className="hidden rounded-xl border border-slate-200 bg-white p-3 lg:block dark:border-slate-700/60 dark:bg-[#202D42]">
                  <div className="flex flex-wrap gap-1.5 font-mono text-xs">
                    {selectedVariation.moves.map((m, idx) => (
                      <button
                        key={`${m.san}-${idx}`}
                        type="button"
                        onClick={() => handleSelectStep(idx + 1)}
                        className={`rounded-md px-2 py-1 tabular-nums transition touch-manipulation ${
                          stepIdx === idx + 1
                            ? 'bg-[#E5B85C] font-bold text-[#101827]'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#182235] dark:text-[#AAB7C9]'
                        }`}
                      >
                        {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                        {m.san}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Embedded AI Coach */}
              <CoachPanel
                fen={currentFen}
                moves={selectedVariation ? selectedVariation.moves.slice(0, stepIdx).map((m) => m.san) : []}
                legalMoves={liveLegalMoves}
                openingName={`${selectedOpening.name}${selectedVariation ? ` — ${selectedVariation.name}` : ''}`}
                bestMove={nextExpectedMove?.san || null}
              />

              {/* Board Theme Selection moved below lesson controls & panels for cleaner mobile board proximity */}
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
        )}
      </div>
    </div>
  );
};
