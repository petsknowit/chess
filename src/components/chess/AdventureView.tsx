import React, { useEffect, useState } from 'react';
import { Chess } from 'chess.js';
import {
  MapPin,
  Star,
  Lock,
  Check,
  ChevronLeft,
  ChevronRight,
  Play,
  Sparkles,
  HelpCircle,
  RotateCcw,
  Award,
  Crown,
  Coins,
  Shield,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { ChessBoard } from './ChessBoard.tsx';
import { AvatarDisplay } from './AvatarDisplay.tsx';
import type { AcademyUser, BoardPreferences } from '../../chess/types.ts';
import {
  loadGuestAdventureProgress,
  saveGuestAdventureLevel,
  loadAccountMirror,
  saveAccountAdventureLevel,
} from '../../chess/guestState.ts';
import { saveCloudAdventureLevels } from '../../lib/firestoreSync.ts';

interface AdventureViewProps {
  user: AcademyUser | null;
  isGuest: boolean;
  onRequireAuth: (reason: string) => void;
  onOpenCheckout: () => void;
  onPointsUpdated?: (newBalance: number) => void;
  onToast?: (msg: string) => void;
}

interface WorldData {
  id: string;
  worldNumber: number;
  title: string;
  subtitle: string;
  description: string;
  themeColor: string;
  bannerImage: string;
  requiredStars: number;
  isPremium: boolean;
  isPublished: boolean;
  sortOrder: number;
  levelsCount: number;
  userStars: number;
  userCompletedCount: number;
  isUnlocked: boolean;
}

interface LevelData {
  id: string;
  worldId: string;
  levelNumber: number;
  title: string;
  concept: string;
  lore: string;
  learningObjective: string;
  fenStart: string;
  playerColor: 'w' | 'b';
  solutionMoves: string[];
  acceptableLines?: string[][];
  hints: string[];
  explanation: string;
  xpReward: number;
  pointsReward: number;
  unlockItemId?: string | null;
  sortOrder: number;
  userStars: number;
  userScore: number;
  userCompleted: boolean;
}

const DEFAULT_PREFERENCES: BoardPreferences = {
  boardTheme: 'cartoon_candy',
  pieceStyle: 'cartoon',
  showCoordinates: true,
  showLegalMoves: true,
  showAttackedSquares: false,
  showDefendedPieces: false,
  showThreatenedPieces: true,
  showCenterControl: false,
  showRecommendedArrows: true,
  soundEnabled: true,
  animationSpeedMs: 250,
  themeMode: 'dark',
  appearanceMode: 'cartoon',
  cartoonPresetId: 'candy_pop',
  enableAnimations: true,
};

export const AdventureView: React.FC<AdventureViewProps> = ({
  user,
  isGuest,
  onRequireAuth,
  onOpenCheckout,
  onPointsUpdated,
  onToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [worlds, setWorlds] = useState<WorldData[]>([]);
  const [totalStars, setTotalStars] = useState(0);
  const [maxStars, setMaxStars] = useState(90);
  const [nextLevelInfo, setNextLevelInfo] = useState<{
    worldId: string;
    levelId: string;
    title: string;
    levelNumber: number;
    worldTitle: string;
  } | null>(null);

  // Navigation within Adventure
  const [selectedWorldId, setSelectedWorldId] = useState<string | null>(null);
  const [worldLevels, setWorldLevels] = useState<LevelData[]>([]);
  const [loadingLevels, setLoadingLevels] = useState(false);

  // Play Level State
  const [activeLevel, setActiveLevel] = useState<LevelData | null>(null);
  const [chessInstance, setChessInstance] = useState<Chess>(new Chess());
  const [currentFen, setCurrentFen] = useState<string>('');
  const [moveIndex, setMoveIndex] = useState<number>(0);
  const [hintsUsedCount, setHintsUsedCount] = useState<number>(0);
  const [currentHintText, setCurrentHintText] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [victoryData, setVictoryData] = useState<{
    starsEarned: number;
    xpAwarded: number;
    pointsAwarded: number;
    unlockedItemName: string | null;
    nextLevelId: string | null;
    nextWorld?: {
      id: string;
      worldNumber: number;
      title: string;
      subtitle: string;
      requiredStars: number;
      isPremium: boolean;
      isUnlocked: boolean;
      firstLevelId: string | null;
    } | null;
  } | null>(null);

  const fetchOverview = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await api.getAdventureOverview();
      let worldsList = res.worlds;
      let starsCount = res.totalStars;

      // Overlay guest or account mirror progress so progress is resilient to refreshes or server restarts
      const guestProgress = isGuest ? loadGuestAdventureProgress() : null;
      const accountMirror = !isGuest && user?.email ? loadAccountMirror(user.email) : null;
      const localOverlay = guestProgress || accountMirror?.adventureLevels;

      if (localOverlay && Object.keys(localOverlay).length > 0) {
        const starsByWorld: Record<string, number> = {};
        const completedByWorld: Record<string, number> = {};
        let localTotalStars = 0;

        for (const entry of Object.values(localOverlay)) {
          starsByWorld[entry.worldId] = (starsByWorld[entry.worldId] || 0) + entry.stars;
          completedByWorld[entry.worldId] = (completedByWorld[entry.worldId] || 0) + 1;
          localTotalStars += entry.stars;
        }

        starsCount = Math.max(starsCount, localTotalStars);
        const isPro = user?.subscription === 'premium';
        worldsList = worldsList.map((w) => {
          const wStars = Math.max(w.userStars || 0, starsByWorld[w.id] || 0);
          const wCompleted = Math.max(w.userCompletedCount || 0, completedByWorld[w.id] || 0);
          const meetsStars = starsCount >= w.requiredStars;
          const meetsPro = w.isUnlocked || !w.isPremium || isPro;
          return {
            ...w,
            userStars: wStars,
            userCompletedCount: wCompleted,
            isUnlocked: (w.worldNumber === 1 || meetsStars) && meetsPro,
          };
        });
      }

      setWorlds(worldsList);
      setTotalStars(starsCount);
      setMaxStars(res.maxStars || 90);
      setNextLevelInfo(res.nextLevel);
    } catch (err) {
      console.error('Failed to load adventure overview:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void fetchOverview();
  }, [user]);

  // Load levels when a world is selected
  const handleSelectWorld = async (worldId: string, launchFirstLevel = false) => {
    try {
      setLoadingLevels(true);
      setActiveLevel(null);
      setVictoryData(null);
      setSelectedWorldId(worldId);
      const res = await api.getAdventureWorld(worldId);
      let levels = res.levels;
      const guestProgress = isGuest ? loadGuestAdventureProgress() : null;
      const accountMirror = !isGuest && user?.email ? loadAccountMirror(user.email) : null;
      const localOverlay = guestProgress || accountMirror?.adventureLevels;
      if (localOverlay) {
        levels = levels.map((lvl) => {
          const entry = localOverlay[lvl.id];
          if (entry) {
            return {
              ...lvl,
              userCompleted: true,
              userStars: Math.max(lvl.userStars || 0, entry.stars || 0),
              userScore: Math.max(lvl.userScore || 0, entry.score || 0),
            };
          }
          return lvl;
        });
      }
      setWorldLevels(levels);
      if (res.world) {
        setWorlds((prev) =>
          prev.map((w) => (w.id === res.world.id ? { ...w, ...res.world } : w))
        );
      }
      if (launchFirstLevel && res.levels.length > 0) {
        handleStartLevel(levels[0]);
      }
    } catch (err) {
      console.error('Failed to load world levels:', err);
      onToast?.('Could not load world levels.');
    } finally {
      setLoadingLevels(false);
    }
  };

  // Launch a level
  const handleStartLevel = (level: LevelData) => {
    setActiveLevel(level);
    const c = new Chess(level.fenStart);
    setChessInstance(c);
    setCurrentFen(c.fen());
    setMoveIndex(0);
    setHintsUsedCount(0);
    setCurrentHintText(null);
    setFeedbackMessage({
      type: 'info',
      text: level.learningObjective,
    });
    setVictoryData(null);
  };

  // Reset current active level
  const handleResetLevel = () => {
    if (!activeLevel) return;
    const c = new Chess(activeLevel.fenStart);
    setChessInstance(c);
    setCurrentFen(c.fen());
    setMoveIndex(0);
    setFeedbackMessage({
      type: 'info',
      text: activeLevel.learningObjective,
    });
  };

  // Request progressive hint
  const handleRequestHint = () => {
    if (!activeLevel) return;
    const hints = activeLevel.hints || [];
    const nextCount = hintsUsedCount + 1;
    setHintsUsedCount(nextCount);

    if (nextCount === 1) {
      setCurrentHintText(hints[0] || 'Look for pieces that can attack or control the center.');
    } else if (nextCount === 2) {
      setCurrentHintText(hints[1] || `Focus on your ${activeLevel.playerColor === 'w' ? 'White' : 'Black'} pieces.`);
    } else {
      const targetMove = activeLevel.solutionMoves[moveIndex];
      setCurrentHintText(`Solution move: ${targetMove}`);
    }
  };

  // Handle player board move
  const handleBoardMove = (from: string, to: string, promotion?: string): boolean => {
    if (!activeLevel || victoryData) return false;

    const testMove = chessInstance.move({
      from,
      to,
      promotion: promotion || 'q',
    });

    if (!testMove) {
      setFeedbackMessage({
        type: 'error',
        text: 'Illegal move according to chess rules. Try again!',
      });
      return false;
    }

    const playedSan = testMove.san;
    const expectedSan = activeLevel.solutionMoves[moveIndex];
    const normSan = (s: string) => s.trim().replace(/[+#]+$/g, '');

    // Check if played move matches the expected solution step
    const matchesExpected =
      Boolean(expectedSan) && normSan(playedSan) === normSan(expectedSan);

    if (!matchesExpected) {
      // Revert illegal or non-solution move
      chessInstance.undo();
      setFeedbackMessage({
        type: 'error',
        text: `Move ${playedSan} is not the best tactical continuation. Look closely at the objective!`,
      });
      return false;
    }

    // Move is correct!
    const nextMoveIdx = moveIndex + 1;
    setMoveIndex(nextMoveIdx);
    setCurrentFen(chessInstance.fen());

    // Check if level has automated opponent reply
    if (nextMoveIdx < activeLevel.solutionMoves.length) {
      const oppMoveSan = activeLevel.solutionMoves[nextMoveIdx].trim();
      setFeedbackMessage({
        type: 'info',
        text: `Great move! Opponent is responding...`,
      });

      // Play opponent move after slight delay for visual clarity
      setTimeout(() => {
        chessInstance.move(oppMoveSan);
        setCurrentFen(chessInstance.fen());
        const afterOppIdx = nextMoveIdx + 1;
        setMoveIndex(afterOppIdx);

        if (afterOppIdx >= activeLevel.solutionMoves.length) {
          void triggerLevelVictory(afterOppIdx);
        } else {
          setFeedbackMessage({
            type: 'info',
            text: `Find the decisive follow-up move!`,
          });
        }
      }, 400);

      return true;
    }

    // No opponent reply remaining -> Level completed!
    void triggerLevelVictory(nextMoveIdx);
    return true;
  };

  // Complete level & record to backend
  const triggerLevelVictory = async (totalMovesCount?: number) => {
    if (!activeLevel) return;

    // Calculate stars: 0 hints = 3 stars, 1 hint = 2 stars, 2+ hints = 1 star
    const starsEarned = hintsUsedCount === 0 ? 3 : hintsUsedCount === 1 ? 2 : 1;
    const completedIdx = worldLevels.findIndex((l) => l.id === activeLevel.id);
    const localNextLevel =
      completedIdx >= 0 && completedIdx + 1 < worldLevels.length ? worldLevels[completedIdx + 1] : null;

    setFeedbackMessage({
      type: 'success',
      text: activeLevel.explanation,
    });

    // Optimistically update stars, level completion, and world unlock statuses immediately
    const prevLevelStars = activeLevel.userStars || 0;
    const starGain = Math.max(0, starsEarned - prevLevelStars);
    const optimisticTotalStars = totalStars + starGain;
    const isFirstClear = !activeLevel.userCompleted;
    const isProActive = user?.subscription === 'premium';

    const optimisticWorlds = worlds.map((w) => {
      const nextWorldStars =
        w.id === activeLevel.worldId ? w.userStars + starGain : w.userStars;
      const nextCompletedCount =
        w.id === activeLevel.worldId && isFirstClear
          ? (w.userCompletedCount || 0) + 1
          : w.userCompletedCount;
      const meetsStars = optimisticTotalStars >= w.requiredStars;
      const meetsPremium = w.isUnlocked || !w.isPremium || isProActive;
      return {
        ...w,
        userStars: nextWorldStars,
        userCompletedCount: nextCompletedCount,
        isUnlocked: (w.worldNumber === 1 || meetsStars) && meetsPremium,
      };
    });

    const currWorldIdx = optimisticWorlds.findIndex((w) => w.id === activeLevel.worldId);
    const localNextWorldRaw =
      currWorldIdx >= 0 && currWorldIdx + 1 < optimisticWorlds.length
        ? optimisticWorlds[currWorldIdx + 1]
        : null;
    const localNextWorld = localNextWorldRaw
      ? {
          id: localNextWorldRaw.id,
          worldNumber: localNextWorldRaw.worldNumber,
          title: localNextWorldRaw.title,
          subtitle: localNextWorldRaw.subtitle,
          requiredStars: localNextWorldRaw.requiredStars,
          isPremium: localNextWorldRaw.isPremium,
          isUnlocked: Boolean(localNextWorldRaw.isUnlocked),
          firstLevelId: null,
        }
      : null;

    setTotalStars(optimisticTotalStars);
    setWorlds(optimisticWorlds);
    setWorldLevels((prev) =>
      prev.map((lvl) =>
        lvl.id === activeLevel.id
          ? {
              ...lvl,
              userCompleted: true,
              userStars: Math.max(lvl.userStars || 0, starsEarned),
            }
          : lvl
      )
    );

    // Show Victory Card & Next Level / Next World CTA immediately without waiting on network latency
    setVictoryData({
      starsEarned,
      xpAwarded: activeLevel.xpReward,
      pointsAwarded: activeLevel.pointsReward,
      unlockedItemName: null,
      nextLevelId: localNextLevel?.id || null,
      nextWorld: localNextWorld,
    });

    if (isGuest) {
      saveGuestAdventureLevel({
        levelId: activeLevel.id,
        worldId: activeLevel.worldId,
        stars: starsEarned,
        score: Math.max(100, 1000 - hintsUsedCount * 150 - Math.max(0, (totalMovesCount ?? moveIndex + 1) - 5) * 50),
        hintsUsed: hintsUsedCount,
        movesTaken: Math.max(1, totalMovesCount ?? moveIndex + 1),
        completedAt: new Date().toISOString(),
      });
      return;
    }

    // Persist to local account mirror immediately
    saveAccountAdventureLevel(user, {
      levelId: activeLevel.id,
      worldId: activeLevel.worldId,
      stars: starsEarned,
      score: Math.max(100, 1000 - hintsUsedCount * 150 - Math.max(0, (totalMovesCount ?? moveIndex + 1) - 5) * 50),
      hintsUsed: hintsUsedCount,
      movesTaken: Math.max(1, totalMovesCount ?? moveIndex + 1),
      completedAt: new Date().toISOString(),
    });

    // Persist to Cloud Firestore in background
    if (user) {
      void saveCloudAdventureLevels(
        user,
        [
          {
            levelId: activeLevel.id,
            worldId: activeLevel.worldId,
            stars: starsEarned,
            score: Math.max(100, 1000 - hintsUsedCount * 150 - Math.max(0, (totalMovesCount ?? moveIndex + 1) - 5) * 50),
            hintsUsed: hintsUsedCount,
            movesTaken: Math.max(1, totalMovesCount ?? moveIndex + 1),
          },
        ],
        optimisticTotalStars
      );
    }

    try {
      const res = await api.completeAdventureLevel(activeLevel.id, {
        stars: starsEarned,
        hintsUsed: hintsUsedCount,
        movesTaken: Math.max(1, totalMovesCount ?? moveIndex + 1),
      });

      setVictoryData({
        starsEarned,
        xpAwarded: res.xpAwarded,
        pointsAwarded: res.pointsAwarded,
        unlockedItemName: res.unlockedItemName,
        nextLevelId: res.nextLevelId || localNextLevel?.id || null,
        nextWorld: res.nextWorld ?? localNextWorld,
      });

      setTotalStars(res.totalStars);
      if (res.updatedWorlds && res.updatedWorlds.length > 0) {
        setWorlds(res.updatedWorlds);
      }
      if (res.pointsAwarded > 0 && onPointsUpdated) {
        onPointsUpdated(res.pointsAwarded);
      }

      // Refresh current world levels & overview counts silently in background
      if (selectedWorldId) {
        void api.getAdventureWorld(selectedWorldId).then((r: { levels: LevelData[] }) => setWorldLevels(r.levels));
      }
      void fetchOverview(true);
    } catch (err) {
      console.error('Failed to submit level completion:', err);
      onToast?.('Progress saved locally, though server sync failed. You can still continue.');
    }
  };

  const currentWorldIndex = worlds.findIndex((w) => w.id === selectedWorldId);
  const currentWorldObj = currentWorldIndex >= 0 ? worlds[currentWorldIndex] : undefined;
  const nextWorldObj =
    currentWorldIndex >= 0 && currentWorldIndex + 1 < worlds.length
      ? worlds[currentWorldIndex + 1]
      : undefined;

  return (
    <div className="space-y-6">
      {/* ── Active Level Playable Modal / Overlay ── */}
      {activeLevel && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 p-3 backdrop-blur-md sm:items-center sm:p-6">
          <div className="relative my-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveLevel(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold tracking-wider text-pink-400 uppercase">
                      Level {activeLevel.levelNumber} · {activeLevel.concept}
                    </span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs font-semibold text-slate-300">{activeLevel.title}</span>
                  </div>
                </div>
              </div>

              {/* Reward preview tags */}
              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1 font-bold text-amber-400">
                  <Coins className="h-3.5 w-3.5" /> +{activeLevel.pointsReward} Pts
                </span>
                <span className="flex items-center gap-1 font-bold text-pink-400">
                  <Sparkles className="h-3.5 w-3.5" /> +{activeLevel.xpReward} XP
                </span>
              </div>
            </div>

            {/* Modal Body: Lore Banner + Board & Controls */}
            <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
              {/* Left Column: Interactive Chess Board */}
              <div className="flex flex-col items-center lg:col-span-7">
                <div className="relative aspect-square w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl">
                  <ChessBoard
                    fen={currentFen}
                    orientation={activeLevel.playerColor}
                    interactive={!victoryData}
                    onMove={handleBoardMove}
                    preferences={user?.preferences || DEFAULT_PREFERENCES}
                  />
                </div>

                {/* Move Hint Bar */}
                <div className="mt-3 flex w-full max-w-[420px] items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleRequestHint}
                    disabled={Boolean(victoryData)}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                  >
                    <HelpCircle className="h-4 w-4 text-amber-400" />
                    <span>Get Hint ({hintsUsedCount}/3)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetLevel}
                    disabled={Boolean(victoryData)}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                  >
                    <RotateCcw className="h-4 w-4 text-sky-400" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Lore Dialogue, Guidance & Victory Status */}
              <div className="flex flex-col justify-between space-y-4 lg:col-span-5">
                <div>
                  {/* Lore Dialogue Box */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-300">
                      <BookOpen className="h-4 w-4 text-pink-400" />
                      <span>Adventure Lore</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-300 italic">
                      "{activeLevel.lore}"
                    </p>
                  </div>

                  {/* Objective & Feedback Box */}
                  <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Objective
                    </p>
                    <p className="mt-1 text-sm font-semibold text-white">
                      {activeLevel.learningObjective}
                    </p>

                    {feedbackMessage && (
                      <div
                        className={`mt-3 rounded-xl p-3 text-xs font-medium leading-relaxed ${
                          feedbackMessage.type === 'error'
                            ? 'bg-rose-950/50 text-rose-200 border border-rose-800'
                            : feedbackMessage.type === 'success'
                            ? 'bg-emerald-950/50 text-emerald-200 border border-emerald-800'
                            : 'bg-indigo-950/50 text-indigo-200 border border-indigo-800'
                        }`}
                      >
                        {feedbackMessage.text}
                      </div>
                    )}

                    {currentHintText && (
                      <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                        <span className="font-bold">Hint: </span>
                        {currentHintText}
                      </div>
                    )}
                  </div>
                </div>

                {/* Victory Celebration Card if completed */}
                {victoryData ? (
                  <div className="order-first lg:order-last rounded-2xl border border-amber-400/50 bg-gradient-to-br from-amber-950/60 via-purple-950/60 to-slate-950 p-4 text-center">
                    <div className="flex items-center justify-center gap-1.5 text-2xl text-amber-400">
                      {[1, 2, 3].map((starIdx) => (
                        <Star
                          key={starIdx}
                          className={`h-7 w-7 ${
                            starIdx <= victoryData.starsEarned
                              ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.8)]'
                              : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                    <h3 className="mt-2 text-lg font-black text-white">
                      {victoryData.nextLevelId ? 'Level Conquered!' : 'World Cleared!'}
                    </h3>

                    <div className="mt-2 flex items-center justify-center gap-3 text-xs font-bold tabular-nums">
                      <span className="text-amber-400">+{victoryData.pointsAwarded} Points</span>
                      <span className="text-pink-400">+{victoryData.xpAwarded} XP</span>
                    </div>

                    {victoryData.unlockedItemName && (
                      <div className="mt-3 rounded-xl border border-pink-400/60 bg-pink-950/50 p-2.5 text-xs text-pink-200">
                        <p className="font-bold text-pink-300 uppercase text-[10px]">Reward Unlocked!</p>
                        <p className="font-extrabold">{victoryData.unlockedItemName}</p>
                      </div>
                    )}

                    {/* Next world status notice when clearing the final stage of a world */}
                    {!victoryData.nextLevelId && victoryData.nextWorld && !victoryData.nextWorld.isUnlocked && (
                      <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/40 p-2.5 text-xs text-amber-200">
                        {victoryData.nextWorld.isPremium && totalStars >= victoryData.nextWorld.requiredStars ? (
                          <span>
                            World {victoryData.nextWorld.worldNumber} ({victoryData.nextWorld.title}) requires Gambit Pro.
                          </span>
                        ) : (
                          <span>
                            Collect{' '}
                            <strong className="tabular-nums">
                              {Math.max(0, victoryData.nextWorld.requiredStars - totalStars)}
                            </strong>{' '}
                            more ⭐ to unlock {victoryData.nextWorld.title} ({totalStars}/
                            {victoryData.nextWorld.requiredStars} ⭐).
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveLevel(null)}
                        className="flex-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                      >
                        Back to Map
                      </button>
                      {victoryData.nextLevelId ? (
                        <button
                          type="button"
                          onClick={() => {
                            const next = worldLevels.find((l) => l.id === victoryData.nextLevelId);
                            if (next) handleStartLevel(next);
                            else setActiveLevel(null);
                          }}
                          className="flex-1 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 px-3 py-2.5 text-xs font-bold text-white shadow-md hover:opacity-95"
                        >
                          Next Level →
                        </button>
                      ) : victoryData.nextWorld?.isUnlocked ? (
                        <button
                          type="button"
                          onClick={() => void handleSelectWorld(victoryData.nextWorld!.id, false)}
                          className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3 py-2.5 text-xs font-bold text-white shadow-md hover:opacity-95"
                        >
                          Next World: {victoryData.nextWorld.title} →
                        </button>
                      ) : victoryData.nextWorld?.isPremium &&
                        totalStars >= victoryData.nextWorld.requiredStars ? (
                        <button
                          type="button"
                          onClick={onOpenCheckout}
                          className="flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-pink-600 px-3 py-2.5 text-xs font-bold text-white shadow-md hover:opacity-95"
                        >
                          Unlock {victoryData.nextWorld.title} →
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Solve in {activeLevel.solutionMoves.length} moves</span>
                    <span>3 Stars for 0 Hints</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Top Hero Banner ── */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 shadow-xl dark:border-slate-800">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40 mix-blend-luminosity filter blur-[1px]"
          style={{ backgroundImage: "url('/src/assets/images/adventure_overworld_map_1798515162404.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-900/80 to-purple-950/70" />

        <div className="relative z-10 flex flex-col justify-between gap-6 p-6 md:flex-row md:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-400 uppercase">
              <MapPin className="h-4 w-4" />
              <span>Chess Adventure Mode</span>
            </div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              The Chess Kingdoms
            </h1>
            <p className="mt-1.5 max-w-xl text-xs text-slate-300 sm:text-sm">
              Journey across six mystical chess worlds. Solve progressive interactive challenges, defeat guardian bosses, collect stars, and unlock legendary rewards.
            </p>
          </div>

          {/* Quick Stats & Next Level CTA */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-slate-950/60 px-4 py-2.5 text-amber-300 backdrop-blur">
              <Star className="h-6 w-6 fill-amber-400 text-amber-400" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400/80">Adventure Stars</p>
                <p className="text-base font-black tabular-nums">
                  {totalStars} / {maxStars}
                </p>
              </div>
            </div>

            {nextLevelInfo && (
              <button
                type="button"
                onClick={() => {
                  handleSelectWorld(nextLevelInfo.worldId);
                }}
                className="flex items-center gap-2 rounded-2xl border border-pink-400/60 bg-gradient-to-r from-pink-500 to-purple-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg transition hover:scale-105"
              >
                <Play className="h-4 w-4 fill-white" />
                <div className="text-left">
                  <p className="text-[10px] text-pink-200">Recommended Next</p>
                  <p className="truncate max-w-[140px] font-black">{nextLevelInfo.title}</p>
                </div>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ── If a World is Selected: World Level Map ── */}
      {selectedWorldId && currentWorldObj ? (
        <div className="space-y-6">
          {/* Breadcrumb Header */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSelectedWorldId(null)}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back to All Worlds</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>World {currentWorldObj.worldNumber}: {currentWorldObj.title}</span>
              <span className="text-amber-500">⭐ {currentWorldObj.userStars} / 15 Stars</span>
            </div>
          </div>

          {/* World Banner Card */}
          <div
            className="relative overflow-hidden rounded-3xl p-6 text-white shadow-lg"
            style={{
              background: `linear-gradient(135deg, ${currentWorldObj.themeColor} 0%, #0f172a 100%)`,
            }}
          >
            <div className="relative z-10 flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <span className="text-[10px] font-black uppercase tracking-widest text-white/80">
                  World {currentWorldObj.worldNumber} · {currentWorldObj.subtitle}
                </span>
                <h2 className="mt-1 text-2xl font-black sm:text-3xl">{currentWorldObj.title}</h2>
                <p className="mt-2 text-xs text-white/90 sm:text-sm">{currentWorldObj.description}</p>
              </div>

              {nextWorldObj && (
                <div className="shrink-0">
                  {nextWorldObj.isUnlocked ? (
                    <button
                      type="button"
                      onClick={() => void handleSelectWorld(nextWorldObj.id)}
                      className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-slate-900 shadow-lg transition hover:bg-slate-100"
                    >
                      <span>Next World: {nextWorldObj.title}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-2xl border border-white/25 bg-slate-950/50 px-3.5 py-2 text-xs font-bold text-white/90">
                      <Lock className="h-3.5 w-3.5 text-amber-300" />
                      {nextWorldObj.isPremium && totalStars >= nextWorldObj.requiredStars ? (
                        <span>{nextWorldObj.title} (Pro)</span>
                      ) : (
                        <span className="tabular-nums">
                          {totalStars}/{nextWorldObj.requiredStars} ⭐ for {nextWorldObj.title}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Levels Progression List */}
          {loadingLevels ? (
            <div className="flex justify-center py-12">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-pink-500 border-t-transparent" />
            </div>
          ) : (
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                World Levels ({worldLevels.length})
              </h3>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {worldLevels.map((lvl, idx) => {
                  // Level is unlocked if it's the first level or previous level was completed
                  const prevLvl = idx > 0 ? worldLevels[idx - 1] : null;
                  const isLevelUnlocked = idx === 0 || Boolean(prevLvl?.userCompleted);

                  return (
                    <div
                      key={lvl.id}
                      className={`relative flex flex-col justify-between rounded-2xl border p-5 transition-all ${
                        lvl.userCompleted
                          ? 'border-emerald-500/50 bg-emerald-50/20 dark:border-emerald-500/40 dark:bg-emerald-950/10'
                          : isLevelUnlocked
                          ? 'border-slate-200 bg-white hover:border-pink-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900'
                          : 'border-slate-200/50 bg-slate-50/50 opacity-60 dark:border-slate-800/50 dark:bg-slate-900/50'
                      }`}
                    >
                      <div>
                        {/* Top: Level Badge + Stars */}
                        <div className="flex items-center justify-between">
                          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-slate-900 text-xs font-black text-white dark:bg-white dark:text-slate-900">
                            {lvl.levelNumber}
                          </span>

                          <div className="flex items-center gap-1 text-amber-400">
                            {[1, 2, 3].map((starNum) => (
                              <Star
                                key={starNum}
                                className={`h-4 w-4 ${
                                  starNum <= lvl.userStars
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300 dark:text-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Title & Concept */}
                        <h4 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                          {lvl.title}
                        </h4>
                        <p className="text-xs font-semibold text-pink-600 dark:text-pink-400">
                          {lvl.concept}
                        </p>
                        <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                          {lvl.learningObjective}
                        </p>
                      </div>

                      {/* Bottom Rewards & CTA */}
                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            <span>+{lvl.pointsReward} Pts</span>
                            <span>·</span>
                            <span>+{lvl.xpReward} XP</span>
                          </div>

                          {isLevelUnlocked ? (
                            <button
                              type="button"
                              onClick={() => handleStartLevel(lvl)}
                              className="flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              <span>{lvl.userCompleted ? 'Replay' : 'Play'}</span>
                            </button>
                          ) : (
                            <span className="flex items-center gap-1 text-xs font-semibold text-slate-400">
                              <Lock className="h-3 w-3" /> Locked
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ── All 6 Worlds Gallery ── */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Select a World ({worlds.length})
            </h3>
            <span className="text-xs text-slate-500">Total Progress: {totalStars} / {maxStars} ⭐</span>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {worlds.map((w) => {
              const isLocked = !w.isUnlocked;
              return (
                <div
                  key={w.id}
                  className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border p-5 transition-all duration-200 ${
                    isLocked
                      ? 'border-slate-200 bg-slate-50/80 opacity-70 dark:border-slate-800 dark:bg-slate-900/60'
                      : 'border-slate-200 bg-white hover:-translate-y-1 hover:shadow-xl dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  {/* Decorative Color Accent Strip */}
                  <div
                    className="absolute top-0 left-0 right-0 h-2.5"
                    style={{ backgroundColor: w.themeColor }}
                  />

                  <div>
                    {/* Top Status */}
                    <div className="mt-1 flex items-center justify-between">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        World {w.worldNumber}
                      </span>

                      {isLocked ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-500">
                          <Lock className="h-3.5 w-3.5" />
                          {w.isPremium ? 'Pro World' : `Need ${w.requiredStars} ⭐`}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-amber-400" />
                          <span>{w.userStars} / 15</span>
                        </span>
                      )}
                    </div>

                    {/* Title & Subtitle */}
                    <h4 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
                      {w.title}
                    </h4>
                    <p className="text-xs font-bold text-pink-600 dark:text-pink-400">{w.subtitle}</p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 line-clamp-3">
                      {w.description}
                    </p>
                  </div>

                  {/* World Progress Bar */}
                  <div className="mt-5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                      <span>Completed: {w.userCompletedCount} / {w.levelsCount || 5} Levels</span>
                      <span>{Math.round(((w.userCompletedCount || 0) / (w.levelsCount || 5)) * 100)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${((w.userCompletedCount || 0) / (w.levelsCount || 5)) * 100}%`,
                          backgroundColor: w.themeColor,
                        }}
                      />
                    </div>

                    {/* Action Button */}
                    <div className="pt-2">
                      {isLocked ? (
                        w.isPremium ? (
                          <button
                            type="button"
                            onClick={onOpenCheckout}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
                          >
                            <Crown className="h-3.5 w-3.5 text-amber-300" />
                            <span>Unlock with Pro</span>
                          </button>
                        ) : (
                          <div className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-semibold text-slate-400 dark:bg-slate-800">
                            <Lock className="h-3.5 w-3.5" />
                            <span>Collect {w.requiredStars} Stars to Enter</span>
                          </div>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectWorld(w.id)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                        >
                          <span>Explore World</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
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
